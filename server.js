// ZambranoGD's Community List - servidor (Express + archivo JSON)
const express = require('express'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const app = express();
app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Carga las variables de .env (sin dependencias extra)
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach(l => {
    const m = l.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch {}

// DATA_DIR permite guardar la base de datos en un disco persistente al publicar online
const DB = path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'db.json');
if (!fs.existsSync(DB)) { fs.mkdirSync(path.dirname(DB), { recursive: true }); fs.copyFileSync(path.join(__dirname, 'data', 'db.json'), DB); }
// Propietario: puede dar y quitar el rango de admin a otros perfiles
const OWNER = process.env.OWNER_USERNAME || 'SubZax 2', OWNER_DISCORD_ID = process.env.OWNER_DISCORD_ID || '';
const isOwner = u => !!OWNER_DISCORD_ID && u.discordId === OWNER_DISCORD_ID; // el propietario se reconoce solo por su ID de Discord
if (!OWNER_DISCORD_ID) console.warn('AVISO: define OWNER_DISCORD_ID en .env para activar el rango de propietario.');
const SEC = process.env.NODE_ENV === 'production' ? '; Secure' : ''; // cookies solo por HTTPS en producción
const SECRET = process.env.SECRET || 'cambia-este-secreto-antes-de-publicar';
const load = () => JSON.parse(fs.readFileSync(DB, 'utf8'));
const save = d => fs.writeFileSync(DB, JSON.stringify(d, null, 2));
const hash = (p, s) => crypto.scryptSync(p, s, 32).toString('hex');
const sign = v => v + '.' + crypto.createHmac('sha256', SECRET).update(String(v)).digest('hex');
const points = pos => Math.round(100 * Math.pow(0.94, pos - 1) * 100) / 100;
const norm = x => String(x ?? '').trim().toLowerCase();
const rl = (r, db) => norm(r.level ?? db.levels.find(l => l.id === r.levelId)?.name); // nombre normalizado del nivel de un récord

function auth(req, _res, next) {
  const m = (req.headers.cookie || '').match(/(?:^|; )t=([^;]+)/);
  req.db = load(); req.user = null;
  if (m) {
    const raw = decodeURIComponent(m[1]), id = raw.split('.')[0];
    if (sign(id) === raw) req.user = req.db.users.find(u => String(u.id) === id) || null;
  }
  if (req.user && isOwner(req.user)) req.user.role = 'admin';
  next();
}
const needUser = (req, res, next) => req.user ? next() : res.status(401).json({ error: 'Inicia sesión primero.' });
const needAdmin = (req, res, next) => req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Solo administradores.' });
const setCookie = (res, id) => res.setHeader('Set-Cookie', `t=${encodeURIComponent(sign(id))}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${SEC}`);
const pub = u => u && { id: u.id, username: u.username, role: u.role, owner: isOwner(u) };
app.use('/api', (req, _res, next) => { if (req.method !== 'GET') console.log(new Date().toLocaleTimeString(), req.method, req.originalUrl); next(); });
app.use('/api', auth);

app.post('/api/logout', (_req, res) => { res.setHeader('Set-Cookie', 't=; Path=/; Max-Age=0'); res.json({ ok: true }); });
app.get('/api/me', (req, res) => res.json(pub(req.user)));

app.get('/api/levels', (req, res) => {
  const { levels, records } = req.db;
  res.json(levels.map((l, i) => ({
    ...l, position: i + 1, points: points(i + 1),
    victors: records.filter(r => r.status === 'approved' && rl(r, req.db) === norm(l.name)).map(r => ({ id: r.id, user: r.user, video: r.video, percent: r.percent ?? 100, avatar: req.db.users.find(u => norm(u.username) === norm(r.user))?.avatar || '' })).sort((a, b) => b.percent - a.percent)
  })));
});

// ===== Perfiles y clasificación =====
const LINKS = ['youtube', 'twitter', 'twitch', 'tiktok', 'instagram'];
function board(db) {
  const t = {}, get = n => (t[norm(n)] ||= { name: n, levelPts: 0, levels: [], progress: [] });
  db.levels.forEach((l, i) => db.records.filter(r => r.status === 'approved' && rl(r, db) === norm(l.name)).forEach(r => {
    const p = get(r.user), pc = r.percent ?? 100, e = { id: l.id, name: l.name, position: i + 1, percent: pc, points: pc === 100 ? points(i + 1) : 0, video: r.video, rid: r.id };
    if (pc === 100) { p.levels.push(e); p.levelPts += e.points; } else p.progress.push(e); // solo el 100% da puntos
  }));
  Object.entries(db.meta || {}).forEach(([k, m]) => { if (m.bonus) get(m.name || k); });
  return Object.entries(t).map(([k, p]) => {
    const u = db.users.find(x => norm(x.username) === k), m = (db.meta || {})[k] || {};
    const levelPts = Math.round(p.levelPts * 100) / 100, bonus = m.bonus || 0;
    return { ...p, name: u?.username || p.name, avatar: u?.avatar || '', levelPts, bonus, title: m.title || '', points: Math.round((levelPts + bonus) * 100) / 100 };
  }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)).map((p, i) => ({ ...p, rank: i + 1 }));
}
app.get('/api/leaderboard', (req, res) => res.json(board(req.db).map(({ progress, ...p }) => ({ ...p, levels: p.levels.length }))));

app.get('/api/players/:name', (req, res) => {
  const db = req.db, b = board(db), key = norm(req.params.name);
  const i = b.findIndex(p => norm(p.name) === key), u = db.users.find(x => norm(x.username) === key);
  if (i < 0 && !u) return res.status(404).json({ error: 'Jugador no encontrado.' });
  const p = b[i] || { name: u.username, avatar: u.avatar || '', levelPts: 0, bonus: 0, title: (db.meta || {})[key]?.title || '', points: 0, levels: [], progress: [] };
  res.json({ ...p, rank: i < 0 ? null : i + 1, role: u ? (isOwner(u) ? 'admin' : u.role) : null, owner: !!u && isOwner(u), profile: u && { bio: u.bio || '', links: u.links || {} } });
});

app.put('/api/profile', needUser, (req, res) => {
  const user = req.db.users.find(x => x.id === req.user.id), b = req.body;
  if (typeof b.bio === 'string') user.bio = b.bio.slice(0, 300);
  if (b.links && typeof b.links === 'object') {
    user.links = {};
    for (const k of LINKS) {
      const v = String(b.links[k] || '').trim();
      if (!v) continue;
      if (!/^https:\/\/\S{3,200}$/.test(v)) return res.status(400).json({ error: `El enlace de ${k} debe empezar por https://` });
      user.links[k] = v;
    }
  }
  if (b.avatar !== undefined) {
    if (b.avatar === '') user.avatar = '';
    else if (typeof b.avatar === 'string' && b.avatar.length < 70000 && /^data:image\/jpeg;base64,[\w+/=]+$/.test(b.avatar)) user.avatar = b.avatar;
    else return res.status(400).json({ error: 'Imagen no válida.' });
  }
  save(req.db); res.json({ ok: true });
});

// Dar o quitar el rango de admin (solo el propietario)
app.put('/api/players/:name/role', needUser, (req, res) => {
  if (!isOwner(req.user)) return res.status(403).json({ error: 'Solo el propietario puede cambiar rangos.' });
  const u = req.db.users.find(x => norm(x.username) === norm(req.params.name));
  if (!u) return res.status(404).json({ error: 'Ese jugador no tiene cuenta.' });
  if (isOwner(u)) return res.status(400).json({ error: 'No puedes cambiar el rango del propietario.' });
  u.role = req.body.admin ? 'admin' : 'user'; save(req.db); res.json({ ok: true });
});

// Puntos extra y título de un jugador (solo admins)
app.put('/api/players/:name/admin', needAdmin, (req, res) => {
  const db = req.db, bonus = Math.round((+req.body.bonus || 0) * 100) / 100;
  if (Math.abs(bonus) > 100000) return res.status(400).json({ error: 'Puntos fuera de rango.' });
  (db.meta ||= {})[norm(req.params.name)] = { name: req.params.name, bonus, title: String(req.body.title || '').trim().slice(0, 30) };
  save(db); res.json({ ok: true });
});

app.post('/api/records', needUser, (req, res) => {
  const level = String(req.body.level || '').trim().slice(0, 60), video = String(req.body.video || '').trim(),
    notes = String(req.body.notes || '').slice(0, 300), db = req.db;
  if (!level) return res.status(400).json({ error: 'Escribe el nombre del nivel.' });
  if (!/^https?:\/\//.test(video)) return res.status(400).json({ error: 'Añade un enlace de vídeo válido (https://...).' });
  if (db.records.some(r => r.user === req.user.username && rl(r, db) === norm(level) && r.status !== 'rejected'))
    return res.status(400).json({ error: 'Ya enviaste este nivel.' });
  db.records.push({ id: Date.now(), user: req.user.username, level, percent: 100, video, notes, status: 'pending' });
  save(db); res.json({ ok: true });
});
app.get('/api/records/mine', needUser, (req, res) => res.json(req.db.records.filter(r => r.user === req.user.username)));
app.get('/api/records/pending', needAdmin, (req, res) => res.json(req.db.records.filter(r => r.status === 'pending')));
app.post('/api/records/:id/:action', needAdmin, (req, res) => {
  const r = req.db.records.find(x => String(x.id) === req.params.id);
  if (!r || !['approved', 'rejected'].includes(req.params.action)) return res.status(404).json({ error: 'No encontrado.' });
  r.status = req.params.action; save(req.db); res.json({ ok: true });
});

app.post('/api/levels/:id/victors', needAdmin, (req, res) => {
  const db = req.db, l = db.levels.find(x => String(x.id) === req.params.id);
  const user = String(req.body.user || '').trim().slice(0, 30), percent = Math.round(+req.body.percent), video = String(req.body.video || '').trim().slice(0, 300);
  if (!l) return res.status(404).json({ error: 'Nivel no encontrado.' });
  if (!user) return res.status(400).json({ error: 'Escribe el nombre del jugador.' });
  if (!(percent >= 1 && percent <= 100)) return res.status(400).json({ error: 'El porcentaje debe estar entre 1 y 100.' });
  if (video && !/^https?:\/\//.test(video)) return res.status(400).json({ error: 'El vídeo debe empezar por https://' });
  db.records = db.records.filter(r => !(r.status === 'approved' && norm(r.user) === norm(user) && rl(r, db) === norm(l.name)));
  db.records.push({ id: Date.now(), user, level: l.name, percent, video, status: 'approved' });
  save(db); res.json({ ok: true });
});
// Editar una victor ya publicada (jugador, nivel, porcentaje y enlace); puntos y clasificación se recalculan solos
app.put('/api/records/:id', needAdmin, (req, res) => {
  const db = req.db, b = req.body, r = db.records.find(x => String(x.id) === req.params.id);
  if (!r) return res.status(404).json({ error: 'Victor no encontrada.' });
  const l = b.levelId !== undefined ? db.levels.find(x => x.id === +b.levelId) : db.levels.find(x => norm(x.name) === rl(r, db));
  const user = String(b.user ?? r.user).trim().slice(0, 30), percent = Math.round(+(b.percent ?? r.percent ?? 100)), video = String(b.video ?? r.video ?? '').trim().slice(0, 300);
  if (!l) return res.status(400).json({ error: 'Nivel no válido.' });
  if (!user) return res.status(400).json({ error: 'Escribe el nombre del jugador.' });
  if (!(percent >= 1 && percent <= 100)) return res.status(400).json({ error: 'El porcentaje debe estar entre 1 y 100.' });
  if (video && !/^https?:\/\//.test(video)) return res.status(400).json({ error: 'El enlace debe empezar por https://' });
  if (db.records.some(x => x !== r && x.status === 'approved' && norm(x.user) === norm(user) && rl(x, db) === norm(l.name)))
    return res.status(400).json({ error: 'Ese jugador ya tiene este nivel registrado.' });
  Object.assign(r, { user, percent, video, level: l.name }); delete r.levelId;
  save(db); res.json({ ok: true });
});
app.delete('/api/records/:id', needAdmin, (req, res) => { req.db.records = req.db.records.filter(r => String(r.id) !== req.params.id); save(req.db); res.json({ ok: true }); });

app.post('/api/levels', needAdmin, (req, res) => {
  const { name, creator = '', gdId = '', video = '', position } = req.body, db = req.db;
  if (!name) return res.status(400).json({ error: 'El nombre es obligatorio.' });
  const l = { id: Date.now(), name, creator, gdId, video };
  const idx = Math.min(Math.max((parseInt(position) || db.levels.length + 1) - 1, 0), db.levels.length);
  db.levels.splice(idx, 0, l); save(db); res.json(l);
});
app.put('/api/levels/:id/move', needAdmin, (req, res) => {
  const db = req.db, i = db.levels.findIndex(l => String(l.id) === req.params.id);
  if (i < 0) return res.status(404).json({ error: 'No encontrado.' });
  const [l] = db.levels.splice(i, 1);
  db.levels.splice(Math.min(Math.max((parseInt(req.body.position) || 1) - 1, 0), db.levels.length), 0, l);
  save(db); res.json({ ok: true });
});
app.delete('/api/levels/:id', needAdmin, (req, res) => {
  req.db.levels = req.db.levels.filter(l => String(l.id) !== req.params.id);
  save(req.db); res.json({ ok: true });
});

// ===== Inicio de sesión con Discord (OAuth2) =====
const D = {
  id: process.env.DISCORD_CLIENT_ID, secret: process.env.DISCORD_CLIENT_SECRET,
  redirect: process.env.DISCORD_REDIRECT_URI || `http://localhost:${process.env.PORT || 3000}/auth/discord/callback`
};
app.get('/api/config', (_req, res) => res.json({ discordLogin: !!(D.id && D.secret) }));

app.get('/auth/discord', (_req, res) => {
  if (!D.id || !D.secret) return res.redirect('/?error=discord#/login');
  const state = crypto.randomBytes(16).toString('hex');
  res.setHeader('Set-Cookie', `ds=${state}; HttpOnly; SameSite=Lax; Path=/; Max-Age=600`);
  res.redirect('https://discord.com/oauth2/authorize?' + new URLSearchParams({
    client_id: D.id, response_type: 'code', redirect_uri: D.redirect, scope: 'identify', state }));
});

app.get('/auth/discord/callback', async (req, res) => {
  const fail = () => res.redirect('/?error=discord#/login');
  try {
    const m = (req.headers.cookie || '').match(/(?:^|; )ds=([^;]+)/);
    if (!m || m[1] !== req.query.state || !req.query.code) return fail();
    const tr = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: D.id, client_secret: D.secret, grant_type: 'authorization_code', code: req.query.code, redirect_uri: D.redirect })
    });
    const tok = await tr.json(); if (!tok.access_token) return fail();
    const dr = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${tok.access_token}` } });
    const du = await dr.json(); if (!du.id) return fail();

    const db = load();
    let u = db.users.find(x => x.discordId === du.id);
    if (!u && OWNER_DISCORD_ID && du.id === OWNER_DISCORD_ID) { // el propietario recupera su cuenta antigua con el mismo nombre
      u = db.users.find(x => !x.discordId && x.username.toLowerCase() === OWNER.toLowerCase());
      if (u) { u.discordId = du.id; delete u.hash; delete u.salt; delete u.email; save(db); }
    }
    if (!u) { // primera vez: se crea la cuenta con su nombre de Discord
      let base = String(du.global_name || du.username || 'jugador').replace(/[^\w .-]/g, '').trim().slice(0, 17);
      if (base.length < 3) base = 'jugador';
      if (OWNER_DISCORD_ID) { // el nombre del propietario está reservado para su cuenta de Discord
        if (du.id === OWNER_DISCORD_ID) base = OWNER; else if (base.toLowerCase() === OWNER.toLowerCase()) base = base.slice(0, 16) + '_';
      }
      let name = base, n = 1;
      while (db.users.some(x => x.username.toLowerCase() === name.toLowerCase())) name = base + (++n);
      u = { id: Date.now(), username: name, discordId: du.id, role: !OWNER_DISCORD_ID && !db.users.length ? 'admin' : 'user', avatar: du.avatar ? `https://cdn.discordapp.com/avatars/${du.id}/${du.avatar}.png?size=128` : '' };
      db.users.push(u); save(db);
    }
    res.setHeader('Set-Cookie', [`t=${encodeURIComponent(sign(u.id))}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000${SEC}`, 'ds=; Path=/; Max-Age=0']);
    res.redirect('/#/account');
  } catch { fail(); }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`ZambranoGD's Community List -> http://localhost:${PORT}`));
