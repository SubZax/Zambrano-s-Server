// ===== CONFIGURACIÓN: cambia esto =====
const DISCORD = 'https://discord.gg/ksaPrF2Un'; // enlace al servidor de Zambrano
// =====================================
const $ = s => document.querySelector(s), app = $('#app');
let me = null, levels = [], cfg = {};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = async (url, method = 'GET', body) => {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 25000);
  try {
    const r = await fetch('/api' + url, { method, signal: ac.signal, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => undefined);
    if (!r.ok) throw new Error(d?.error || (r.status === 404 ? 'El servidor no reconoce esta acción. Reinícialo con npm start para cargar la última versión.' : `Error del servidor (${r.status}). Mira la terminal de npm start.`));
    return d === undefined ? {} : d; // /api/me devuelve null si no hay sesión
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('El servidor tardó demasiado en responder. Revisa la terminal donde corre npm start.');
    if (e instanceof TypeError) throw new Error('No se pudo conectar con el servidor. ¿Sigue en marcha npm start?');
    throw e;
  } finally { clearTimeout(t); }
};
const ytId = u => (String(u).match(/(?:v=|youtu\.be\/|embed\/)([\w-]{11})/) || [])[1];
const thumb = l => ytId(l.video) ? `style="background-image:url(https://img.youtube.com/vi/${ytId(l.video)}/mqdefault.jpg)"` : '';
const status = { pending: 'Pendiente', approved: 'Aprobado', rejected: 'Rechazado' };

const avatar = (p, big) => p.avatar ? `<img class="av${big ? ' big' : ''}" src="${esc(p.avatar)}" alt="">` : `<div class="av${big ? ' big' : ''}">${esc((p.name || '?')[0].toUpperCase())}</div>`;
const prof = n => `#/player/${encodeURIComponent(n)}`;
const socials = { youtube: 'YouTube', twitter: 'X / Twitter', twitch: 'Twitch', tiktok: 'TikTok', instagram: 'Instagram' };
const resize = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'), s = Math.min(i.width, i.height); c.width = c.height = 200;
  c.getContext('2d').drawImage(i, (i.width - s) / 2, (i.height - s) / 2, s, s, 0, 0, 200, 200); ok(c.toDataURL('image/jpeg', .85)); }; i.onerror = no; i.src = URL.createObjectURL(f); });

function profileHTML(p) {
  const links = Object.entries(p.profile?.links || {}).map(([k, v]) => `<a class="tag" href="${esc(v)}" target="_blank" rel="noopener nofollow">${socials[k] || k}</a>`).join(' ');
  const lv = l => `<div><a href="#/level/${l.id}">#${l.position} ${esc(l.name)}</a> <span class="tag">${l.percent === 100 ? l.points + ' pts' : l.percent + '%'}</span> ${l.video ? `<a href="${esc(l.video)}" target="_blank" rel="noopener">vídeo</a>` : ''} ${me?.role === 'admin' && l.rid ? `<button class="sm alt" data-edv="${l.rid}">Editar</button>` : ''}</div>`;
  return `<div class="card prof">${avatar(p, 1)}<div><h1 style="margin:0">${esc(p.name)}</h1>
    <p class="sub" style="margin:2px 0 8px">${p.rank ? `Top #${p.rank} · ` : ''}${p.points} puntos ${p.title ? `<span class="tag approved">${esc(p.title)}</span>` : ''} ${p.owner ? '<span class="tag pending">Owner</span>' : p.role === 'admin' ? '<span class="tag pending">Admin</span>' : ''}</p>
    ${p.profile?.bio ? `<p style="margin:0 0 8px;white-space:pre-wrap">${esc(p.profile.bio)}</p>` : ''}${links}</div></div>
    <div class="card grid"><div class="stat"><span>Puntos por niveles</span><b>${p.levelPts}</b></div><div class="stat"><span>Puntos extra</span><b>${p.bonus}</b></div></div>
    <h2>Niveles completados (${p.levels.length})</h2><div class="card">${p.levels.map(lv).join('') || 'Todavía no ha completado ningún nivel de la lista.'}</div>
    ${p.progress.length ? `<h2>Progresos</h2><div class="card">${p.progress.map(lv).join('')}</div>` : ''}`;
}

function confirmBox(text, ok) {
  return new Promise(res => {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div class="card" role="dialog" aria-modal="true"><h2 style="margin-top:0">${esc(text)}</h2><button class="alt" id="cn">Cancelar</button> <button class="ghost" id="ok">${esc(ok)}</button></div>`;
    const key = e => e.key === 'Escape' && done(false);
    const done = v => { m.remove(); removeEventListener('keydown', key); res(v); };
    m.onclick = e => { if (e.target === m) done(false); };
    m.querySelector('#cn').onclick = () => done(false); m.querySelector('#ok').onclick = () => done(true);
    addEventListener('keydown', key); document.body.append(m); m.querySelector('#cn').focus();
  });
}

const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const victorCard = v => `<div class="victor"><a href="${prof(v.user)}">${avatar({ name: v.user, avatar: v.avatar })}</a>
  <div class="vinfo"><a class="vname" href="${prof(v.user)}">${esc(v.user)}</a><div><span class="tag ${v.percent === 100 ? 'approved' : 'pending'}">${v.percent}%</span></div></div>
  ${v.video ? `<a class="vlink" href="${esc(v.video)}" target="_blank" rel="noopener nofollow">▶ Completion${host(v.video) ? ` <small>${esc(host(v.video))}</small>` : ''}</a>` : '<span class="tag">Sin vídeo</span>'}
  ${me?.role === 'admin' ? `<button class="sm alt" data-edv="${v.id}">Editar</button>` : ''}</div>`;

// Ventana para que un admin edite una victor ya publicada
function editVictor(rid) {
  const v = levels.flatMap(l => l.victors.map(x => ({ ...x, levelId: l.id }))).find(x => x.id === rid);
  if (!v) return;
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<form class="card" style="text-align:left;max-width:440px"><h2 style="margin-top:0">Editar victor</h2>
    <label>Jugador</label><input name="user" required maxlength="30" value="${esc(v.user)}">
    <label>Nivel</label><select name="levelId">${levels.map(l => `<option value="${l.id}" ${l.id === v.levelId ? 'selected' : ''}>#${l.position} ${esc(l.name)}</option>`).join('')}</select>
    <label>Porcentaje</label><input name="percent" type="number" min="1" max="100" required value="${v.percent}">
    <label>Enlace de la completion</label><input name="video" placeholder="https://..." value="${esc(v.video)}">
    <button>Guardar cambios</button> <button type="button" class="alt" id="cx">Cancelar</button><div class="msg"></div></form>`;
  const close = () => m.remove();
  m.onclick = e => { if (e.target === m) close(); };
  m.querySelector('#cx').onclick = close;
  m.querySelector('form').onsubmit = async e => {
    e.preventDefault(); const f = e.target, y = scrollY;
    try { await api('/records/' + rid, 'PUT', { user: f.user.value, levelId: +f.levelId.value, percent: +f.percent.value, video: f.video.value }); close(); await route(); scrollTo(0, y); }
    catch (er) { f.querySelector('.msg').textContent = er.message; }
  };
  document.body.append(m); m.querySelector('input').focus();
}

function nav() {
  const h = location.hash || '#/';
  const l = [['#/', 'Lista'], ['#/leaderboard', 'Jugadores'], ['#/submit', 'Enviar récord'], ['#/rules', 'Normas']];
  if (me?.role === 'admin') l.push(['#/admin', 'Admin']);
  $('#nav').innerHTML = l.map(([u, t]) => `<a href="${u}" class="${h === u ? 'on' : ''}">${t}</a>`).join('')
    + `<a href="${DISCORD}" target="_blank" rel="noopener">Discord</a>`
    + (me ? `<a href="#/account" class="nav-user${h === '#/account' ? ' on' : ''}"><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z"/></svg>${esc(me.username)}</a>` : `<a href="#/login">Iniciar sesión</a>`);
}

const views = {
  async list() {
    app.innerHTML = `<h1>Community Demonlist</h1><p class="sub">Niveles completados por miembros del servidor</p>
      <div class="toolbar"><input id="q" placeholder="Buscar nivel" aria-label="Buscar"><a class="btn discord" style="margin:0" href="${DISCORD}" target="_blank" rel="noopener">Unirse al Discord</a></div><div id="rows"></div>`;
    const draw = () => {
      const q = $('#q').value.toLowerCase();
      $('#rows').innerHTML = levels.filter(l => l.name.toLowerCase().includes(q)).map(l =>
        `<a class="row" href="#/level/${l.id}"><div class="rank">#${l.position}</div><div class="thumb" ${thumb(l)}>${ytId(l.video) ? '' : 'Sin vídeo'}</div>
         <div><h3>${esc(l.name)}</h3><small>por ${esc(l.creator)}</small></div><div class="pts">${l.points} pts</div></a>`).join('') || '<p class="sub">No hay resultados.</p>';
    };
    $('#q').oninput = draw; draw();
  },
  async level(id) {
    const l = levels.find(x => String(x.id) === id);
    if (!l) return app.innerHTML = '<h1>Nivel no encontrado</h1><a href="#/">Volver a la lista</a>';
    const full = l.victors.filter(v => v.percent === 100).length;
    app.innerHTML = `<a href="#/">← Lista</a><h1>#${l.position} ${esc(l.name)}</h1><p class="sub">${l.points} puntos</p>
      ${ytId(l.video) ? `<iframe src="https://www.youtube.com/embed/${ytId(l.video)}" allowfullscreen title="Vídeo del nivel"></iframe>` : ''}
      <div class="card grid"><div class="stat"><span>Creador</span><b>${esc(l.creator)}</b></div><div class="stat"><span>ID del nivel</span><b>${esc(l.gdId) || '—'}</b></div>
      <div class="stat"><span>Completado por</span><b>${full} jugadores</b></div></div>
      <h2>Victors (${l.victors.length})</h2>${l.victors.length ? `<div class="victors">${l.victors.map(victorCard).join('')}</div>` : '<div class="card">Todavía nadie de la comunidad ha completado este nivel.</div>'}`;
  },
  async leaderboard() {
    const p = await api('/leaderboard');
    app.innerHTML = `<h1>Leaderboard</h1><p class="sub">Los jugadores con mejores estadísticas</p>
      <div class="toolbar"><input id="q" placeholder="Buscar jugador" aria-label="Buscar jugador" autocomplete="off"></div>
      <div class="card"><table><tr><th>#</th><th>Jugador</th><th>Niveles</th><th>Puntos</th></tr><tbody id="tb"></tbody></table></div>`;
    const draw = () => {
      const q = $('#q').value.toLowerCase(), rows = p.filter(x => x.name.toLowerCase().includes(q));
      $('#tb').innerHTML = rows.map(x => `<tr><td>${x.rank}</td><td><a class="pl" href="${prof(x.name)}">${avatar(x)}${esc(x.name)}</a> ${x.title ? `<span class="tag approved">${esc(x.title)}</span>` : ''}</td><td>${x.levels}</td><td>${x.points}</td></tr>`).join('')
        || '<tr><td colspan="4">No se encontró ningún jugador.</td></tr>';
      return rows;
    };
    $('#q').oninput = draw;
    $('#q').onkeydown = e => { if (e.key === 'Enter') { const r = draw(); if (r[0]) location.hash = prof(r[0].name); } };
    draw();
  },
  async player(name) {
    let p;
    try { p = await api('/players/' + encodeURIComponent(name)); } catch { return app.innerHTML = '<h1>Jugador no encontrado</h1><a href="#/leaderboard">Ver jugadores</a>'; }
    app.innerHTML = `<a href="#/leaderboard">← Jugadores</a>` + profileHTML(p) + (me?.role !== 'admin' ? '' : `<h2>Administrar jugador</h2><form class="card" id="ap"><div class="grid">
      <div><label>Puntos extra (pueden ser negativos)</label><input name="bonus" type="number" step="0.01" value="${p.bonus}"></div>
      <div><label>Título o rango</label><input name="title" maxlength="30" value="${esc(p.title)}" placeholder="Ej: Moderador, Leyenda"></div></div><button>Guardar</button><div class="msg" id="am"></div></form>`)
      + (me?.owner && p.role && !p.owner ? `<h2>Rango</h2><div class="card">Rango actual: <b>${p.role === 'admin' ? 'Admin' : 'Miembro'}</b><br><button id="rolebtn">${p.role === 'admin' ? 'Quitar rango admin' : 'Dar rango admin'}</button></div>` : '');
    $('#rolebtn')?.addEventListener('click', async () => { try { await api(`/players/${encodeURIComponent(p.name)}/role`, 'PUT', { admin: p.role !== 'admin' }); views.player(p.name); } catch (er) { alert(er.message); } });
    $('#ap')?.addEventListener('submit', async e => {
      e.preventDefault(); const f = e.target;
      try { await api(`/players/${encodeURIComponent(p.name)}/admin`, 'PUT', { bonus: +f.bonus.value, title: f.title.value }); views.player(p.name); } catch (er) { $('#am').textContent = er.message; }
    });
  },
  async submit() {
    if (!me) return app.innerHTML = '<h1>Enviar récord</h1><p class="sub">Necesitas una cuenta para enviar un récord.</p><a class="btn" href="#/login">Iniciar sesión</a>';
    app.innerHTML = `<h1>Enviar récord</h1><p class="sub">Un moderador lo revisará antes de añadirlo a la lista.</p><form class="card" id="f">
      <label>Nombre del nivel</label><input id="lv" maxlength="60" required list="lvs" placeholder="Escribe el nombre del nivel"><datalist id="lvs">${levels.map(l => `<option value="${esc(l.name)}">`).join('')}</datalist>
      <label>Enlace del vídeo</label><input id="vd" placeholder="https://youtube.com/..." required>
      <label>Notas (opcional)</label><textarea id="nt" rows="3" maxlength="300"></textarea><button>Enviar récord</button><div class="msg" id="m"></div></form>`;
    $('#f').onsubmit = async e => {
      e.preventDefault();
      try { await api('/records', 'POST', { level: $('#lv').value, video: $('#vd').value, notes: $('#nt').value }); $('#m').className = 'msg ok'; $('#m').textContent = 'Récord enviado. Queda pendiente de revisión.'; $('#lv').value = $('#vd').value = $('#nt').value = ''; }
      catch (er) { $('#m').className = 'msg'; $('#m').textContent = er.message; }
    };
  },
  async rules() {
    app.innerHTML = `<h1>Normas</h1><div class="card"><ul>
      <li>Solo se aceptan niveles completados por miembros del servidor de Discord.</li>
      <li>El vídeo debe mostrar el nivel completo, con la pantalla de completion.</li>
      <li>No se permiten hacks, bots ni cheats.</li>
      <li>Si un moderador lo pide, el jugador debe enviar evidencia extra de la completition.</li>
      <li>Debes de tener el Cheat Indicator siempre activado, en caso de que no, tu completition será ignorada.</li></ul>
      <a class="btn discord" href="${DISCORD}" target="_blank" rel="noopener">Hablar con un moderador en Discord</a></div>`;
  },
  async login() {
    if (me) return location.hash = '#/account';
    app.innerHTML = `<h1>Iniciar sesión</h1><p class="sub">Entra con tu cuenta de Discord para enviar récords y tener tu perfil.</p>
      ${location.search.includes('error=discord') ? '<p class="msg">No se pudo iniciar sesión con Discord. Inténtalo de nuevo.</p>' : ''}
      <div class="card">${cfg.discordLogin ? '<a class="btn discord" style="margin:0" href="/auth/discord">Continuar con Discord</a>' : '<p class="msg" style="margin:0">El inicio de sesión con Discord todavía no está configurado en el servidor.</p>'}</div>`;
  },
  async account() {
    if (!me) return location.hash = '#/login';
    const [p, recs] = await Promise.all([api('/players/' + encodeURIComponent(me.username)), api('/records/mine')]);
    const pr = p.profile || {}; let newAv;
    app.innerHTML = profileHTML(p) + `<h2>Editar perfil</h2><form class="card" id="ep"><label>Foto de perfil</label>
      <div class="prof" id="avrow">${avatar(p)}<input type="file" id="fi" accept="image/*" style="width:auto"><button type="button" class="ghost sm" id="rmav" style="margin:0">Quitar foto</button></div>
      <label>Nota del perfil</label><textarea name="bio" rows="3" maxlength="300">${esc(pr.bio)}</textarea>
      ${Object.entries(socials).map(([k, n]) => `<label>${n}</label><input name="${k}" placeholder="https://..." value="${esc(pr.links?.[k])}">`).join('')}
      <button>Guardar perfil</button><div class="msg" id="pm2"></div></form>
      <h2>Mis récords enviados</h2><div class="card">${recs.map(r => `<div>${esc(r.level || levels.find(x => x.id === r.levelId)?.name || 'Nivel eliminado')} <span class="tag ${r.status}">${status[r.status]}</span></div>`).join('') || 'Todavía no enviaste ningún récord.'}</div>
      <button id="out" class="ghost">Cerrar sesión</button>`;
    const prev = () => $('#avrow').firstElementChild.outerHTML = newAv ? `<img class="av" src="${newAv}" alt="">` : avatar({ name: me.username });
    $('#fi').onchange = async e => { if (e.target.files[0]) { try { newAv = await resize(e.target.files[0]); prev(); } catch { $('#pm2').textContent = 'No se pudo leer la imagen.'; } } };
    $('#rmav').onclick = () => { newAv = ''; prev(); };
    $('#ep').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      try {
        await api('/profile', 'PUT', { bio: f.bio.value, avatar: newAv, links: Object.fromEntries(Object.keys(socials).map(k => [k, f[k].value])) });
        await views.account(); $('#pm2').className = 'msg ok'; $('#pm2').textContent = 'Perfil guardado.';
      } catch (er) { $('#pm2').textContent = er.message; }
    };
    $('#out').onclick = async () => { if (!await confirmBox('¿Quieres cerrar sesión?', 'Cerrar sesión')) return; await api('/logout', 'POST'); me = null; location.hash = '#/'; nav(); };
  },
  async admin() {
    if (me?.role !== 'admin') return app.innerHTML = '<h1>Acceso denegado</h1>';
    const pend = await api('/records/pending');
    const lname = r => r.level || levels.find(x => x.id === r.levelId)?.name || '?';
    app.innerHTML = `<h1>Panel de administración</h1><h2>Récords pendientes</h2><div class="card">${pend.map(r =>
      `<div>${esc(r.user)} → ${esc(lname(r))} · <a href="${esc(r.video)}" target="_blank" rel="noopener">vídeo</a> ${esc(r.notes)}
      <button class="sm" data-a="approved" data-id="${r.id}">Aprobar</button><button class="sm ghost" data-a="rejected" data-id="${r.id}">Rechazar</button></div>`).join('') || 'No hay récords pendientes.'}</div>
      <h2>Añadir jugador a un nivel</h2><form class="card" id="pl"><div class="grid"><div><label>Nivel</label><select name="levelId">${levels.map(l => `<option value="${l.id}">#${l.position} ${esc(l.name)}</option>`).join('')}</select></div>
      <div><label>Jugador</label><input name="user" required maxlength="30"></div><div><label>Porcentaje</label><input name="percent" type="number" min="1" max="100" value="100" required></div>
      <div><label>Vídeo (opcional)</label><input name="video" placeholder="https://..."></div></div><button>Añadir jugador</button><div class="msg" id="pm"></div></form>
      <h2>Añadir nivel</h2><form class="card" id="nl"><div class="grid"><div><label>Nombre</label><input name="name" required></div><div><label>Posición (vacío = al final)</label><input name="position" type="number" min="1"></div>
      <div><label>Creador</label><input name="creator"></div><div><label>ID en Geometry Dash</label><input name="gdId"></div><div><label>Vídeo (YouTube)</label><input name="video"></div></div><button>Añadir a la lista</button></form>
      <h2>Gestionar lista (${levels.length} niveles)</h2>${levels.map(l => `<section class="lvl-admin">
        <div class="lvl-thumb" ${thumb(l)}>${ytId(l.video) ? '' : 'Sin vídeo'}<span class="lvl-pos">#${l.position}</span></div>
        <div class="lvl-body"><div class="lvl-head"><div><h3><a href="#/level/${l.id}">${esc(l.name)}</a></h3><small>por ${esc(l.creator) || '—'} · ID ${esc(l.gdId) || '—'} · ${l.points} pts</small></div>
          <div><button class="sm" data-mv="${l.id}">Mover</button><button class="sm ghost" data-del="${l.id}">Eliminar</button></div></div>
          <div class="lvl-vic">${l.victors.map(v => `<div class="chip"><a href="${prof(v.user)}">${esc(v.user)}</a> <span class="tag ${v.percent === 100 ? 'approved' : 'pending'}">${v.percent}%</span><button class="sm alt" data-edv="${v.id}">Editar</button><button class="sm ghost" data-rm="${v.id}">Quitar</button></div>`).join('') || '<span class="sub" style="margin:0">Todavía sin victors</span>'}</div></div></section>`).join('') || '<div class="card">Todavía no hay niveles en la lista.</div>'}`;
    const reload = async () => { levels = await api('/levels'); views.admin(); };
    app.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { await api(`/records/${b.dataset.id}/${b.dataset.a}`, 'POST'); reload(); });
    app.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await api('/records/' + b.dataset.rm, 'DELETE'); reload(); });
    app.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (confirm('¿Eliminar este nivel de la lista?')) { await api('/levels/' + b.dataset.del, 'DELETE'); reload(); } });
    app.querySelectorAll('[data-mv]').forEach(b => b.onclick = async () => { const p = prompt('Nueva posición:'); if (p) { await api(`/levels/${b.dataset.mv}/move`, 'PUT', { position: +p }); reload(); } });
    $('#pl').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await api(`/levels/${f.levelId.value}/victors`, 'POST', { user: f.user.value, percent: +f.percent.value, video: f.video.value }); reload(); } catch (er) { $('#pm').textContent = er.message; } };
    $('#nl').onsubmit = async e => { e.preventDefault(); const f = e.target; await api('/levels', 'POST', Object.fromEntries(['name', 'position', 'creator', 'gdId', 'video'].map(k => [k, f[k].value]))); reload(); };
  }
};

async function route() {
  const [, r, rawId] = (location.hash || '#/').slice(1).split('/'), id = decodeURIComponent(rawId || '');
  const view = { '': 'list', level: 'level', leaderboard: 'leaderboard', submit: 'submit', rules: 'rules', login: 'login', player: 'player', account: 'account', admin: 'admin' }[r || ''] || 'list';
  try { levels = await api('/levels'); await views[view](id); } catch (e) { if (/Inicia sesión/.test(e.message)) { me = null; nav(); return location.hash = '#/login'; } app.innerHTML = `<p class="msg">${esc(e.message)}</p>`; }
  app.classList.remove('in'); void app.offsetWidth; app.classList.add('in'); nav(); window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
(async () => { try { me = await api('/me'); cfg = await api('/config'); } catch {} route(); })();

// Efecto de parallax del fondo con el ratón
const art = document.querySelector('.bg-art');
if (art && !matchMedia('(prefers-reduced-motion: reduce)').matches)
  addEventListener('pointermove', e => { art.style.setProperty('--px', ((e.clientX / innerWidth - .5) * -26) + 'px'); art.style.setProperty('--py', ((e.clientY / innerHeight - .5) * -26) + 'px'); });

app.addEventListener('click', e => { const b = e.target.closest('[data-edv]'); if (b) editVictor(+b.dataset.edv); });
