{
const D = globalThis.Draft, $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DATA_DATE = '26 December 2026';
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const MAX = { bans: 10, enemy: 5, ally: 4 };
const blank = () => ({ enemy: [], ally: [], bans: [], me: null });
let R = {}, ready = false, undo = [], find = '', open = null, editing = null;
let S = { ...blank(), ...ls.get('draft', {}) }, ui = { lane: 'top', tab: 'ban', to: 'bans', poolOnly: false, ...ls.get('ui', {}) };

/* Notes and pool: shown from a local copy at once, saved to the artifact's database when it answers. */
const store = { docs: { notes: {}, pool: {} }, wait: ls.get('wait', {}), db: null, state: 'connecting' };
{
  const copy = ls.get('copy', null); if (copy) store.docs = copy;
  const live = () => { ls.set('copy', store.docs); if (ready) draw(); };
  const put = async (path, data) => {
    const [c, id] = path.split('/'); store.docs[c] = { ...store.docs[c] };
    if (data) store.docs[c][id] = data; else delete store.docs[c][id];
    store.wait[path] = data; ls.set('wait', store.wait); live(); await flush();
  };
  let busy = false;
  const flush = async () => {
    if (!store.db || busy) return; busy = true;
    try {
      for (let p; (p = Object.keys(store.wait)[0]);) {
        const d = store.wait[p];
        if (d) await store.db.doc(p).set(d); else await store.db.doc(p).delete();
        if (store.wait[p] === d) delete store.wait[p];
        ls.set('wait', store.wait);
      }
      if (store.state === 'error') { store.state = 'saved'; live(); }
    } catch (e) { store.state = 'error'; live(); }
    busy = false;
  };
  Object.assign(store, { put, flush });
  const connect = async () => {
    const db = await window.claude?.use?.('db');
    if (!db) { store.state = 'local'; if (ready) draw(); return; }
    store.db = db;
    for (const c of ['notes', 'pool']) db.collection(c).onSnapshot(s => {
      if (s.metadata.fromCache && !s.docs.length) return;
      const next = Object.fromEntries(s.docs.map(d => [d.id, d.data()]));
      for (const [p, v] of Object.entries(store.wait)) { const [k, id] = p.split('/'); if (k === c) { if (v) next[id] = v; else delete next[id]; } }
      store.docs[c] = next; if (!s.metadata.fromCache && store.state !== 'error') store.state = 'saved'; live();
    }, () => { store.state = 'error'; if (ready) draw(); });
    flush();
  };
  connect().catch(() => { store.state = 'local'; if (ready) draw(); });
}
const notes = () => Object.entries(store.docs.notes).map(([id, n]) => ({ id, ...n })).filter(n => D.get(n.champ)).sort((a, b) => (b.at || 0) - (a.at || 0));
const pool = () => new Set(Object.keys(store.docs.pool).filter(D.get));
const state = () => ({ ...S, lane: ui.lane, poolOnly: ui.poolOnly, notes: notes(), pool: pool() });

/* Pieces */
const name = id => esc(D.get(id)?.name);
const face = id => { const n = D.get(id).img; return `<i class="ci" style="background-position:${n % 12 / 11 * 100}% ${(n / 12 | 0) / 11 * 100}%"></i>`; };
const runeIcon = id => { const n = R[id].img; return `<i class="ri" style="background-position:${n % 8 / 7 * 100}% ${(n / 8 | 0) / 7 * 100}%"></i>`; };
const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
const faces = ids => `<div class="faces">${ids.filter(D.get).map(id => `<button data-open="${id}" class="${D.used(state()).has(id) ? 'in' : ''}">${face(id)}<span>${name(id)}</span></button>`).join('')}</div>`;
const MARK = { good: 'Good pick', avoid: 'Avoid', ban: 'Always ban' };
const noteRow = n => `<div class="note">${face(n.champ)}<div><b>${name(n.champ)}</b>${n.vs && D.get(n.vs) ? ` into ${name(n.vs)}` : ''}${MARK[n.mark] ? ` <span class="small">${MARK[n.mark]}</span>` : ''}<p>${esc(n.text)}</p></div><button class="btn" data-edit="${esc(n.id)}">Edit</button></div>`;
const relevant = () => { const e = S.enemy.map(p => p.id); return notes().filter(n => (n.champ === S.me && (!n.vs || e.includes(n.vs))) || (e.includes(n.champ) && (!n.vs || n.vs === S.me))); };
const relevantHTML = () => { const r = relevant(); return r.length ? `<h3>Your notes for this draft</h3>${r.map(noteRow).join('')}` : ''; };

function runeHTML(id, lane) {
  const { lane: L, date, sets } = D.runeSets(id, lane, state());
  if (!sets.length) return `<p class="empty">Meta Radar has no rune set for ${name(id)} yet. Add your own as a note.</p>`;
  const card = (s, best) => `<div class="set${best ? ' best' : ''}"><div class="key">${runeIcon(s.r[0])}<div><b lang="vi">${esc(R[s.r[0]].name)}</b><span class="small" lang="vi">${esc(best ? R[s.r[0]].tagline : s.l)}</span></div></div>
<div class="minor" lang="vi">${s.r.slice(1).map(r => `<span>${runeIcon(r)}${esc(R[r].name)}</span>`).join('')}</div>
<p class="fit"><b>Spells:</b> <span lang="vi">${s.p.map(p => esc(R[p].name)).join(', ')}</span></p>
<p class="fit"><b>Use into:</b> <span lang="vi">${esc(s.e)}</span></p><p class="fit"><b>Use when:</b> <span lang="vi">${esc(s.t)}</span></p>
${s.why.length ? `<p class="fit up"><b>Matches</b> ${esc(s.why.join('; '))}</p>` : ''}</div>`;
  const known = S.enemy.length, sure = known && sets[0].why.length;
  return `<p class="small">${!known ? 'Default set. Add enemy picks to match it to their team.' : sure ? `Best fit for the ${known} enemy pick${known > 1 ? 's' : ''} so far.` : 'No set stands out against this team, so this is the closest one.'}${L !== lane ? ` These are ${D.LANE_NAME[L]} runes: none are listed for ${D.LANE_NAME[lane]}.` : ''}</p>
${card(sets[0], true)}<h3>Other sets</h3>${sets.slice(1).map(s => card(s)).join('')}<p class="small" style="margin-top:10px">Rune sets dated ${esc(date)}.</p>`;
}

/* Views */
function board() {
  const el = D.assign(S.enemy), al = D.assign([...S.ally, ...(S.me ? [{ id: S.me, lane: ui.lane }] : [])]);
  const slot = (p, to, next, lane) => p ? `<button class="slot" data-open="${p.id}" aria-label="${name(p.id)}">${face(p.id)}<span>${lane ? D.LANE_NAME[lane] : ''}</span></button>` : `<button class="slot${next ? ' next' : ''}" data-add="${to}" aria-label="Add ${to}"><em class="none">+</em><span>&nbsp;</span></button>`;
  const row = (to, m, lanes) => Array.from({ length: MAX[to] }, (_, i) => slot(S[to][i], to, ui.to === to && i === S[to].length, lanes[S[to][i]?.id])).join('');
  $('s-enemy').innerHTML = row('enemy', 5, el);
  $('s-ally').innerHTML = (S.me ? `<button class="slot me" data-open="${S.me}" aria-label="Your pick, ${name(S.me)}">${face(S.me)}<span>You</span></button>` : `<button class="slot me" data-tab="pick" aria-label="Choose your pick"><em class="none">?</em><span>You</span></button>`) + row('ally', 4, al);
  $('s-bans').innerHTML = Array.from({ length: 10 }, (_, i) => S.bans[i] ? `<button data-unban="${S.bans[i]}" aria-label="Remove ban on ${name(S.bans[i])}">${face(S.bans[i])}</button>` : `<button class="${ui.to === 'bans' && i === S.bans.length ? 'next' : ''}" data-add="bans" aria-label="Add ban"><em class="none">+</em></button>`).join('');
  $('lanes').innerHTML = D.LANES.map(l => `<button data-lane="${l}" aria-pressed="${l === ui.lane}">${D.LANE_NAME[l]}</button>`).join('');
  $('undo').disabled = !undo.length;
  for (const t of ['add', 'ban', 'pick', 'rune', 'note']) $('t-' + t).setAttribute('aria-selected', ui.tab === t);
  $('picker').classList.toggle('on', ui.tab === 'add'); $('main').classList.toggle('on', ui.tab !== 'add');
}
const list = (rows, none) => rows.length ? rows.map(r => `<button class="row" data-open="${r.id}">${face(r.id)}<span><b>${name(r.id)}</b><span class="why">${r.why.filter(w => w.t).slice(0, 3).map(w => esc(w.t)).join(' · ') || 'No strong signal'}</span></span><span class="score ${r.score < 0 ? 'down' : 'up'}">${signed(r.score)}</span></button>`).join('') : `<p class="empty">${none}</p>`;
function main() {
  // On a wide screen the picker is always visible, so its tab shows bans or picks instead.
  const tab = ui.tab === 'add' ? (ui.to === 'bans' ? 'ban' : 'pick') : ui.tab, s = state(), lane = D.LANE_NAME[ui.lane];
  if (ui.tab === 'add') $(tab === 'ban' ? 't-ban' : 't-pick').setAttribute('aria-selected', matchMedia('(min-width:700px)').matches);
  $('main').innerHTML = tab === 'ban' ? `<div class="head"><h2>Who to ban</h2></div>${list(D.bans(s))}${s.pool.size ? '' : '<p class="empty">Open a champion you play and tap “Add to my pool”. Bans will then target what beats you.</p>'}`
    : tab === 'pick' ? `<div class="head"><h2>Picks for ${lane}</h2><button class="btn" data-poolonly aria-pressed="${ui.poolOnly}">My pool only</button></div>${list(D.picks(s), ui.poolOnly ? `No champion in your pool is free for ${lane}. Open a champion and tap “Add to my pool”.` : '')}${relevantHTML()}`
    : tab === 'rune' ? (S.me ? `<div class="head"><h2>Runes for ${name(S.me)}</h2><button class="btn" data-open="${S.me}">Matchups</button></div>${runeHTML(S.me, ui.lane)}${relevantHTML()}` : `<div class="head"><h2>Runes</h2></div><p class="empty">Choose your pick first. The rune set then follows the enemy team as you add them.</p><p style="margin-top:12px"><button class="btn main" data-tab="pick">See picks for ${lane}</button></p>`)
    : `<div class="head"><h2>Your notes</h2><button class="btn main" data-note>New note</button></div><p class="small">${{ connecting: 'Connecting to your saved notes…', saved: 'Saved to your account, on every device.', local: 'Saved on this device only. Sign in to keep them everywhere.', error: 'Couldn’t reach your saved notes. Changes stay on this device until it reconnects.' }[store.state]}</p>${s.notes.map(noteRow).join('') || '<p class="empty">Write what you learn about a champion or a matchup. The note comes back by itself when that champion shows up in a draft.</p>'}${s.pool.size ? `<h3>Your pool</h3>${faces([...s.pool])}` : ''}`;
}
function grid() {
  const no = D.used(state()), q = find.trim().toLowerCase().replace(/[^a-z]/g, '');
  const laneOpen = ui.to === 'enemy' ? null : ui.lane;
  const pop = c => { const l = Object.values(c.lanes); return ui.to === 'bans' ? Math.max(0, ...l.map(x => x.s?.[4] || 0)) : Math.max(0, ...l.map(x => x.s?.[3] || 0)); };
  const all = champs.filter(c => !q || c.name.toLowerCase().replace(/[^a-z]/g, '').includes(q)).sort((a, b) => q ? (b.name.toLowerCase().startsWith(q[0]) - a.name.toLowerCase().startsWith(q[0])) || a.name.localeCompare(b.name) : pop(b) - pop(a));
  $('grid').innerHTML = all.map(c => `<button data-champ="${c.id}" ${no.has(c.id) ? 'disabled' : ''}>${face(c.id)}<span>${name(c.id)}</span></button>`).join('') || '<p class="small" style="grid-column:1/-1">No champion matches that search.</p>';
  for (const b of document.querySelectorAll('.seg button')) b.setAttribute('aria-pressed', b.dataset.to === ui.to);
}
function detail() {
  const box = $('detail'), id = open || (matchMedia('(min-width:1080px)').matches ? S.me || (ui.tab === 'ban' || (ui.tab === 'add' && ui.to === 'bans') ? D.bans(state(), 1) : D.picks(state(), 1))[0]?.id : null);
  box.hidden = !id; box.classList.toggle('idle', !id);
  if (!id) { box.innerHTML = '<h2>Champion details</h2><p class="empty">Tap a suggestion or a drafted champion to see its runes, matchups and your notes.</p>'; return; }
  const c = D.get(id), side = S.me === id ? 'me' : S.enemy.some(p => p.id === id) ? 'enemy' : S.ally.some(p => p.id === id) ? 'ally' : S.bans.includes(id) ? 'bans' : null;
  const slot = side === 'enemy' || side === 'ally' ? S[side].find(p => p.id === id) : null;
  const lane = slot ? D.assign(S[side])[id] : c.lanes[ui.lane] ? ui.lane : D.mainLane(id) || ui.lane, L = c.lanes[lane] || {}, m = L.m, inPool = pool().has(id), mine = notes().filter(n => n.champ === id || n.vs === id);
  box.innerHTML = `<div class="dh">${face(id)}<div><h2>${name(id)}</h2><p class="small">${D.LANE_NAME[lane]}${L.s ? ` · ${L.s[1]} · ${L.s[2].toFixed(1)}% win · ${L.s[3].toFixed(1)}% pick · ${L.s[4].toFixed(1)}% ban` : ' · no ranked stats'}</p></div><button class="btn close" data-close>Close</button></div>
<div class="acts">${side ? `<button class="btn" data-remove="${id}">${side === 'me' ? 'Change my pick' : side === 'bans' ? 'Remove ban' : 'Remove'}</button>` : `${ui.tab === 'ban' || (ui.tab === 'add' && ui.to === 'bans') ? `<button class="btn main" data-banit="${id}">Ban</button><button class="btn" data-me="${id}">Make this my pick</button>` : `<button class="btn main" data-me="${id}">Make this my pick</button><button class="btn" data-banit="${id}">Ban</button>`}`}<button class="btn" data-pool="${id}" aria-pressed="${inPool}">${inPool ? 'In my pool' : 'Add to my pool'}</button></div>
${slot ? `<h3>Lane</h3><div class="acts">${D.LANES.map(l => `<button class="btn" data-setlane="${l}" data-id="${id}" aria-pressed="${lane === l}">${D.LANE_NAME[l]}</button>`).join('')}</div>` : ''}
${m ? `<h3>Weak into</h3>${faces(m.weak)}<h3>Good into</h3>${faces(m.strong)}<h3>Works with</h3>${faces(m.synergy)}` : ''}
<div class="head" style="margin-top:18px"><h2>Your notes</h2><button class="btn" data-note="${id}">Add note</button></div>${mine.map(noteRow).join('') || '<p class="small">None yet.</p>'}
${side === 'enemy' ? '' : `<h2 style="margin-top:18px">Runes</h2>${runeHTML(id, lane)}`}`;
}
let champs = [];
function draw() { ls.set('draft', S); ls.set('ui', ui); board(); main(); grid(); detail(); }

/* Changes */
const change = f => { undo.push(JSON.stringify(S)); if (undo.length > 40) undo.shift(); S = JSON.parse(JSON.stringify(S)); f(); };
const strip = id => { S.enemy = S.enemy.filter(p => p.id !== id); S.ally = S.ally.filter(p => p.id !== id); S.bans = S.bans.filter(b => b !== id); if (S.me === id) S.me = null; };
function add(id, to) {
  if (S[to].length >= MAX[to]) return;
  change(() => S[to].push(to === 'bans' ? id : { id }));
  if (S[to].length >= MAX[to]) ui.to = to === 'bans' ? 'enemy' : to === 'enemy' && S.ally.length < 4 ? 'ally' : S.enemy.length < 5 ? 'enemy' : to;
}
function editNote(n) {
  editing = n.id || null; $('nf-t').textContent = editing ? 'Edit note' : 'New note'; $('nf-e').textContent = '';
  $('nf-c').value = n.champ || S.me || champs[0].id; $('nf-v').value = n.vs || ''; $('nf-m').value = n.mark || ''; $('nf-x').value = n.text || '';
  $('nf-q').textContent = editing ? 'Delete note' : 'Cancel'; $('box').hidden = false; $('nf-x').focus();
}
document.addEventListener('click', e => {
  if (e.target === $('box')) { $('box').hidden = true; return; }
  const b = e.target.closest('button'); if (!b || !ready) return; const d = b.dataset;
  if (b.id === 'undo') { if (undo.length) S = JSON.parse(undo.pop()); }
  else if (b.id === 'new') { change(() => { S = blank(); }); ui.to = 'bans'; ui.tab = 'ban'; open = null; }
  else if (b.id === 'nf-q') { if (editing) store.put('notes/' + editing, null); $('box').hidden = true; return; }
  else if (b.id.startsWith('t-')) ui.tab = b.id.slice(2);
  else if (d.tab) { ui.tab = d.tab; open = null; }
  else if (d.lane) ui.lane = d.lane;
  else if (d.to) ui.to = d.to;
  else if (d.add) { ui.to = d.add; ui.tab = 'add'; }
  else if (d.champ) { add(d.champ, ui.to); if (find) { find = $('find').value = ''; } }
  else if (d.unban) change(() => strip(d.unban));
  else if (d.open) { open = d.open; }
  else if ('close' in d) open = null;
  else if (d.remove) { change(() => strip(d.remove)); open = null; }
  else if (d.me) { change(() => { S.me = d.me; }); if (!D.get(d.me).lanes[ui.lane]) ui.lane = D.mainLane(d.me) || ui.lane; ui.tab = 'rune'; open = null; }
  else if (d.banit) { add(d.banit, 'bans'); open = null; }
  else if (d.pool) { store.put('pool/' + d.pool, pool().has(d.pool) ? null : { on: true }); return; }
  else if (d.setlane) change(() => { for (const p of [...S.enemy, ...S.ally]) { if (p.id === d.id) p.lane = d.setlane; else if (p.lane === d.setlane && S.enemy.some(x => x.id === p.id) === S.enemy.some(x => x.id === d.id)) delete p.lane; } });
  else if ('poolonly' in d) ui.poolOnly = !ui.poolOnly;
  else if ('note' in d) { editNote({ champ: d.note }); return; }
  else if (d.edit) { const n = notes().find(x => x.id === d.edit); if (n) editNote(n); return; }
  else return;
  draw(); if (d.open) $('detail').scrollTop = 0;
});
$('find').addEventListener('input', e => { find = e.target.value; grid(); });
$('find').addEventListener('keydown', e => { if (e.key === 'Enter') $('grid').querySelector('button:not(:disabled)')?.click(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('box').hidden) $('box').hidden = true; else if (open) { open = null; draw(); } } });
$('nf').addEventListener('submit', e => {
  e.preventDefault(); const text = $('nf-x').value.trim(), mark = $('nf-m').value, champ = $('nf-c').value, vs = $('nf-v').value;
  if (!text && !mark) { $('nf-e').textContent = 'Write something or choose an effect.'; return; }
  if (vs === champ) { $('nf-e').textContent = 'Choose a different champion under “Only against”.'; return; }
  store.put('notes/' + (editing || 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), { champ, vs: mark === 'ban' ? '' : vs, mark, text, at: Date.now() });
  $('box').hidden = true;
});
for (const q of ['(min-width:700px)', '(min-width:1080px)']) matchMedia(q).addEventListener('change', () => ready && draw());

/* Keep an unfinished note when the page updates itself. */
window.claude?.hot?.snapshot(() => ({ open, note: $('box').hidden ? null : { id: editing, champ: $('nf-c').value, vs: $('nf-v').value, mark: $('nf-m').value, text: $('nf-x').value } }));
const start = async prev => {
  try {
    const [c, r] = await Promise.all(['champions.json', 'runes.json'].map(u => fetch(u).then(x => { if (!x.ok) throw Error(u + ' ' + x.status); return x.json(); })));
    champs = c; R = Object.fromEntries(r.map(x => [x.id, x])); D.load(c); ready = true;
    strip(null); S.enemy = S.enemy.filter(p => D.get(p.id)); S.ally = S.ally.filter(p => D.get(p.id)); S.bans = S.bans.filter(D.get); if (!D.get(S.me)) S.me = null;
    const opts = [...c].sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
    $('nf-c').innerHTML = opts; $('nf-v').innerHTML = '<option value="">Any champion</option>' + opts;
    $('src').append(` Legendary ranked stats, ${DATA_DATE}.`);
    if (prev?.open && D.get(prev.open)) open = prev.open;
    draw(); if (prev?.note) editNote(prev.note);
  } catch (e) { $('main').classList.add('on'); $('main').innerHTML = `<p class="empty">The champion data didn’t load. Check your connection, then reload the page.</p>`; console.error(e); }
};
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
}
