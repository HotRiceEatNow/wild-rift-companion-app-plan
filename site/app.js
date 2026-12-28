{
const D = globalThis.Draft, $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DATA_DATE = '26 December 2026', PC_DATE = '28 December 2026';
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const MAX = { bans: 10, enemy: 5, ally: 4, me: 1 }, STALE = 40 * 60e3;
const phone = window.webkit?.messageHandlers?.draft;           // set when running inside the iPhone and iPad app
const blank = () => ({ enemy: [], ally: [], bans: [], me: null });
let R = {}, ready = false, undo = [], find = '', lookq = '', open = null, side = false, browse = false, editing = null;
let S = { ...blank(), ...ls.get('draft', {}) }, ui = { lane: 'top', to: 'bans', poolOnly: false, az: false, ...ls.get('ui', {}) };
if (!['draft', 'rune', 'note'].includes(ui.tab)) ui.tab = 'draft';
if (!(ui.to in MAX)) ui.to = 'bans';
// A draft left over from an earlier game starts fresh in the ban phase. Undo brings it back.
if (!ui.at || Date.now() - ui.at > STALE) { if (S.enemy.length + S.ally.length + S.bans.length || S.me) undo.push(JSON.stringify(S)); S = blank(); ui.to = 'bans'; ui.tab = 'draft'; }
// The app fills picks in from the screen, so a restart keeps only bans tapped for a draft that isn't finished.
else if (phone) { S = { ...blank(), bans: S.enemy.length + S.ally.length + (S.me ? 1 : 0) < 9 ? S.bans : [] }; ui.to = S.bans.length < MAX.bans ? 'bans' : 'enemy'; ui.tab = 'draft'; }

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
/* Inside the iPhone app, picks read from the screen arrive here and changes made by hand go back. */
let told = '';
if (phone && window.appSaved && !ls.get('copy', null)) Object.assign(store.docs, window.appSaved);
const tell = user => { const m = JSON.stringify({ S, lane: ui.lane, poolOnly: ui.poolOnly, notes: notes(), pool: [...pool()], docs: store.docs, user }); if (m !== told) { told = m; phone.postMessage(m); } };
window.liveDraft = d => {
  if (!ready || !d) return;
  S = { ...S, enemy: d.enemy, ally: d.ally, me: d.me, bans: d.bans }; ui.at = Date.now();
  if (ui.to === 'bans' && (d.enemy.length || d.ally.length)) ui.to = 'enemy';
  draw();
};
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

function runeHTML(id, lane, brief) {
  const { lane: L, date, sets } = D.runeSets(id, lane, state());
  if (!sets.length) return `<p class="empty">Meta Radar has no rune set for ${name(id)} yet. Add your own as a note.</p>`;
  const card = (s, best) => `<div class="set${best ? ' best' : ''}"><div class="key">${runeIcon(s.r[0])}<div><b lang="vi">${esc(R[s.r[0]].name)}</b><span class="small" lang="vi">${esc(best ? R[s.r[0]].tagline : s.l)}</span></div></div>
<div class="minor" lang="vi">${s.r.slice(1).map(r => `<span>${runeIcon(r)}${esc(R[r].name)}</span>`).join('')}</div>
<p class="fit"><b>Spells:</b> <span lang="vi">${s.p.map(p => esc(R[p].name)).join(', ')}</span></p>
<p class="fit"><b>Use into:</b> <span lang="vi">${esc(s.e)}</span></p><p class="fit"><b>Use when:</b> <span lang="vi">${esc(s.t)}</span></p>
${s.why.length ? `<p class="fit up"><b>Matches</b> ${esc(s.why.join('; '))}</p>` : ''}</div>`;
  const known = S.enemy.length, sure = known && sets[0].why.length;
  return `<p class="small">${!known ? 'Default set. Add enemy picks to match it to their team.' : sure ? `Best fit for the ${known} enemy pick${known > 1 ? 's' : ''} so far.` : 'No set stands out against this team, so this is the closest one.'}${L !== lane ? ` These are ${D.LANE_NAME[L]} runes: none are listed for ${D.LANE_NAME[lane]}.` : ''}</p>
${card(sets[0], true)}` + (brief ? '' : `<h3>Other sets</h3>${sets.slice(1).map(s => card(s)).join('')}<p class="small" style="margin-top:10px">Rune sets dated ${esc(date)}.</p>`);
}

/* Views */
const wide = q => matchMedia(`(min-width:${q}px)`).matches;
const count = to => to === 'me' ? +!!S.me : S[to].length;
const some = to => S[to].map(p => D.get(p.id).name);
function board() {
  const el = D.assign(S.enemy), al = D.assign([...S.ally, ...(S.me ? [{ id: S.me, lane: ui.lane }] : [])]);
  const slot = (p, to, next, lane) => p ? `<button class="slot" data-open="${p.id}" aria-label="${name(p.id)}">${face(p.id)}<span>${lane ? D.LANE_NAME[lane] : ''}</span></button>` : `<button class="slot${next ? ' next' : ''}" data-add="${to}" aria-label="Add ${to}"><em class="none">+</em><span>&nbsp;</span></button>`;
  const row = (to, lanes) => Array.from({ length: MAX[to] }, (_, i) => slot(S[to][i], to, ui.to === to && i === S[to].length, lanes[S[to][i]?.id])).join('');
  $('s-enemy').innerHTML = row('enemy', el);
  $('s-ally').innerHTML = (S.me ? `<button class="slot me" data-open="${S.me}" aria-label="Your pick, ${name(S.me)}">${face(S.me)}<span>You</span></button>` : `<button class="slot me" data-add="me" aria-label="Choose your pick"><em class="none">?</em><span>You</span></button>`) + row('ally', al);
  $('s-bans').innerHTML = Array.from({ length: 10 }, (_, i) => S.bans[i] ? `<button data-unban="${S.bans[i]}" aria-label="Remove ban on ${name(S.bans[i])}">${face(S.bans[i])}</button>` : `<button class="${ui.to === 'bans' && i === S.bans.length ? 'next' : ''}" data-add="bans" aria-label="Add ban"><em class="none">+</em></button>`).join('');
  $('lanes').innerHTML = D.LANES.map(l => `<button data-lane="${l}" aria-pressed="${l === ui.lane}">${D.LANE_NAME[l]}</button>`).join('');
  $('undo').disabled = !undo.length;
  document.body.classList.toggle('banning', ui.to === 'bans' && !S.enemy.length && !S.ally.length && !S.me);
  const tab = wide(700) && ui.tab === 'draft' ? 'rune' : ui.tab;
  for (const t of ['draft', 'rune', 'note']) $('t-' + t).setAttribute('aria-selected', tab === t);
  $('work').classList.toggle('on', ui.tab === 'draft'); $('main').classList.toggle('on', ui.tab !== 'draft');
  $('ph').textContent = { bans: `Ban phase: ${S.bans.length} of 10`, enemy: `Enemy picks: ${S.enemy.length} of 5`, ally: `Ally picks: ${S.ally.length} of 4`, me: 'Your pick' }[ui.to];
  $('skip').textContent = ui.to === 'bans' ? 'Go to picks' : 'Back to bans'; $('skip').dataset.add = ui.to === 'bans' ? 'enemy' : 'bans';
  for (const b of $('seg').children) b.setAttribute('aria-pressed', b.dataset.to === ui.to);
}
const reasons = r => r.why.slice(0, 4).map(w => esc(w.t)).join(' · ');
function tips() {
  const s = state(), box = $('tips'); $('gh').hidden = false;
  if (find.trim()) { box.innerHTML = ''; return; }
  if (ui.to === 'bans') {
    box.innerHTML = `<h3 style="margin-top:0">Suggested bans</h3><div class="strip">${D.bans(s, 8).map(r => `<button data-champ="${r.id}">${face(r.id)}<span><b>${name(r.id)}</b>${esc([...r.why].sort((a, b) => (b.k !== 'meta') - (a.k !== 'meta'))[0]?.t || '')}</span></button>`).join('')}</div>`;
    return;
  }
  if (S.me) { box.innerHTML = `<div class="head"><h2>Your pick: ${name(S.me)}</h2><button class="btn" data-open="${S.me}">Details</button></div>${wide(700) ? '' : runeHTML(S.me, ui.lane, true)}${wide(700) ? '' : relevantHTML()}`; return; }
  const p = D.picks(s, 5), o = p.opp && name(p.opp), lane = D.LANE_NAME[ui.lane];
  const need = p.needs.map(x => esc(x.label)), foe = p.threats.map(x => esc(x.label));
  box.innerHTML = `<div class="head"><h2>${o ? `Counters to ${o}` : `Picks for ${lane}`}</h2><button class="btn" data-poolonly aria-pressed="${ui.poolOnly}">My pool only</button></div>
${S.enemy.length ? `<div class="opp"><span class="small">Your lane opponent</span>${S.enemy.map(e => `<button data-opp="${e.id}" aria-pressed="${e.id === p.opp}" aria-label="${name(e.id)}">${face(e.id)}</button>`).join('')}</div>` : `<p class="small">Add the enemy ${lane} champion to see who counters it.</p>`}
${need.length ? `<p class="read"><b>Your team needs:</b> ${need.join(', ')}</p>` : ''}${foe.length ? `<p class="read"><b>Enemy team:</b> ${foe.join(', ')}</p>` : ''}
${p.list.map(r => `<div class="pick"><button class="row" data-open="${r.id}">${face(r.id)}<span><b>${name(r.id)}</b><span class="why">${reasons(r) || 'No strong signal yet'}</span></span>${r.rate !== null ? `<span class="rate ${r.rate >= 50 ? 'up' : 'down'}">${r.rate.toFixed(1)}%<small>vs ${o}</small></span>` : ''}</button><button class="btn main" data-me="${r.id}">Pick</button></div>`).join('') || `<p class="empty">${ui.poolOnly ? `No champion in your pool is free for ${lane}. Add some from their details.` : 'No suggestion for this lane yet.'}</p>`}${relevantHTML()}`;
}
function main() {
  const tab = ui.tab === 'draft' ? 'rune' : ui.tab, s = state(), lane = D.LANE_NAME[ui.lane];
  $('main').innerHTML = tab === 'rune' ? (S.me ? `<div class="head"><h2>Runes for ${name(S.me)}</h2><button class="btn" data-open="${S.me}">Matchups</button></div>${runeHTML(S.me, ui.lane)}${relevantHTML()}` : `<div class="head"><h2>Runes</h2></div><p class="empty">Choose your pick and its runes show here. The set follows the enemy team as you add them.</p>`)
    : `<div class="head"><h2>Your notes</h2><button class="btn main" data-note>New note</button></div><p class="small">${{ connecting: 'Connecting to your saved notes…', saved: 'Saved to your account, on every device.', local: 'Saved on this device only. Sign in to keep them everywhere.', error: 'Couldn’t reach your saved notes. Changes stay on this device until it reconnects.' }[store.state]}</p>${s.notes.map(noteRow).join('') || '<p class="empty">Write what you learn about a champion or a matchup. The note comes back by itself when that champion shows up in a draft.</p>'}${s.pool.size ? `<h3>Your pool</h3>${faces([...s.pool])}` : ''}`;
}
let champs = [];
const letters = x => x.toLowerCase().replace(/[^a-z]/g, '');
function search(q) {
  q = letters(q); if (!q) return champs;
  const rank = c => { const n = letters(c.name); return n.startsWith(q) ? 0 : c.name.toLowerCase().split(/[^a-z]+/).some(w => w.startsWith(q)) ? 1 : n.includes(q) ? 2 : 9; };
  return champs.map(c => [rank(c), c]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map(x => x[1]);
}
function grid() {
  const no = D.used(state()), top = (c, k) => Math.max(0, ...Object.values(c.lanes).map(x => x.s?.[k] || 0));
  let all = search(find);
  if (!find.trim()) all = [...all].sort(ui.az ? (a, b) => a.name.localeCompare(b.name) : ui.to === 'bans' ? (a, b) => top(b, 4) - top(a, 4) : (a, b) => top(b, 3) - top(a, 3));
  $('gt').textContent = find.trim() ? `${all.length} found` : `All ${champs.length} champions`;
  $('sort').hidden = !!find.trim(); $('sort').textContent = ui.az ? 'Sort: A–Z' : ui.to === 'bans' ? 'Sort: most banned' : 'Sort: most picked';
  $('grid').innerHTML = all.map(c => `<button data-champ="${c.id}" ${no.has(c.id) ? 'disabled' : ''}>${face(c.id)}<span>${name(c.id)}</span></button>`).join('') || '<p class="small" style="grid-column:1/-1">No champion matches that search.</p>';
}
function lookup() {
  const box = $('detail'); $('side').classList.toggle('open', side);
  if (lookq.trim()) { box.innerHTML = `<div class="grid">${search(lookq).map(c => `<button data-open="${c.id}">${face(c.id)}<span>${name(c.id)}</span></button>`).join('')}</div>` || ''; return; }
  const id = open || (browse ? null : S.me);
  if (!id) { box.innerHTML = `<h2>Look up a champion</h2><p class="small" style="margin:6px 0 14px">See counters, runes and your notes without changing the draft.</p><div class="grid">${[...champs].sort((a, b) => a.name.localeCompare(b.name)).map(c => `<button data-open="${c.id}">${face(c.id)}<span>${name(c.id)}</span></button>`).join('')}</div>`; return; }
  const c = D.get(id), at = S.me === id ? 'me' : S.enemy.some(p => p.id === id) ? 'enemy' : S.ally.some(p => p.id === id) ? 'ally' : S.bans.includes(id) ? 'bans' : null;
  const slot = at === 'enemy' || at === 'ally' ? S[at].find(p => p.id === id) : null;
  const lane = slot ? D.assign(S[at])[id] : c.lanes[ui.lane] ? ui.lane : D.mainLane(id) || ui.lane, L = c.lanes[lane] || {}, inPool = pool().has(id), mine = notes().filter(n => n.champ === id || n.vs === id);
  const from = D.pcLane(id, lane), odds = from ? D.counters(id, from) : [], pct = (l, flip) => `<div class="faces">${l.map(x => `<button data-open="${x.id}" class="${D.used(state()).has(x.id) ? 'in' : ''}">${face(x.id)}<span>${name(x.id)}</span><span class="small">${(flip ? 100 - x.rate : x.rate).toFixed(1)}%</span></button>`).join('')}</div>`;
  const beaten = odds.filter(x => x.v > 0.3).slice(0, 5), beats = odds.filter(x => x.v < -0.3).reverse().slice(0, 5);
  box.innerHTML = `<div class="dh">${face(id)}<div><h2>${name(id)}</h2><p class="small">${D.LANE_NAME[lane]}${L.s ? ` · ${L.s[1]} · ${L.s[2].toFixed(1)}% win · ${L.s[3].toFixed(1)}% pick · ${L.s[4].toFixed(1)}% ban` : ' · no ranked stats'}</p></div></div>
<div class="acts">${at ? `<button class="btn" data-remove="${id}">${at === 'me' ? 'Change my pick' : at === 'bans' ? 'Remove ban' : 'Remove'}</button>` : `<button class="btn ${ui.to === 'bans' ? 'main' : ''}" data-put="bans" data-id="${id}">Ban</button><button class="btn" data-put="enemy" data-id="${id}">Enemy</button><button class="btn" data-put="ally" data-id="${id}">Ally</button><button class="btn ${ui.to === 'bans' ? '' : 'main'}" data-me="${id}">My pick</button>`}<button class="btn" data-pool="${id}" aria-pressed="${inPool}">${inPool ? 'In my pool' : 'Add to my pool'}</button><button class="btn" data-all>All champions</button></div>
${slot ? `<h3>Lane</h3><div class="acts">${D.LANES.map(l => `<button class="btn" data-setlane="${l}" data-id="${id}" aria-pressed="${lane === l}">${D.LANE_NAME[l]}</button>`).join('')}</div>` : ''}
${odds.length ? `<h3>Countered by${from !== lane ? ` (${D.LANE_NAME[from]})` : ''}</h3>${pct(beaten) }<h3>Good into</h3>${pct(beats, true)}<p class="small" style="margin-top:8px">Win rates against ${name(id)} and for ${name(id)}, from PC games on op.gg.</p>` : L.m ? `<h3>Countered by (Meta Radar)</h3>${faces(L.m.weak)}<h3>Good into (Meta Radar)</h3>${faces(L.m.strong)}` : ''}
${L.m ? `<h3>Works with</h3>${faces(L.m.synergy)}` : ''}
<div class="head" style="margin-top:18px"><h2>Your notes</h2><button class="btn" data-note="${id}">Add note</button></div>${mine.map(noteRow).join('') || '<p class="small">None yet.</p>'}
${at === 'enemy' ? '' : `<h2 style="margin-top:18px">Runes</h2>${runeHTML(id, lane)}`}`;
}
function draw(user = false) { ls.set('draft', S); ls.set('ui', ui); board(); tips(); main(); grid(); lookup(); if (phone) tell(user); }

/* Changes */
const change = f => { undo.push(JSON.stringify(S)); if (undo.length > 40) undo.shift(); S = JSON.parse(JSON.stringify(S)); f(); ui.at = Date.now(); };
const strip = id => { S.enemy = S.enemy.filter(p => p.id !== id); S.ally = S.ally.filter(p => p.id !== id); S.bans = S.bans.filter(b => b !== id); if (S.me === id) S.me = null; };
// Bans fill first, then the page moves on to enemy picks, then allies.
const advance = () => { if (count(ui.to) < MAX[ui.to]) return; ui.to = S.enemy.length < 5 ? 'enemy' : S.ally.length < 4 ? 'ally' : S.me ? 'enemy' : 'me'; };
function setMe(id) { change(() => { S.me = id; }); if (!D.get(id).lanes[ui.lane] && !D.counters(id, ui.lane).length) ui.lane = D.mainLane(id) || ui.lane; if (ui.to === 'me' || ui.to === 'bans') ui.to = 'me'; advance(); }
function add(id, to) {
  if (D.used(state()).has(id)) return;
  if (to === 'me') { setMe(id); return; }
  if (S[to].length >= MAX[to]) return;
  change(() => S[to].push(to === 'bans' ? id : { id })); if (to === ui.to) advance();
}
function editNote(n) {
  editing = n.id || null; $('nf-t').textContent = editing ? 'Edit note' : 'New note'; $('nf-e').textContent = '';
  $('nf-c').value = n.champ || S.me || champs[0].id; $('nf-v').value = n.vs || ''; $('nf-m').value = n.mark || ''; $('nf-x').value = n.text || '';
  $('nf-q').textContent = editing ? 'Delete note' : 'Cancel'; $('box').hidden = false; $('nf-x').focus();
}
document.addEventListener('click', e => {
  if (e.target === $('box')) { $('box').hidden = true; return; }
  const b = e.target.closest('button'); if (!b || !ready) return; const d = b.dataset;
  if (b.id === 'undo') { if (undo.length) { S = JSON.parse(undo.pop()); ui.at = Date.now(); if (S.bans.length < 10 && !S.enemy.length && !S.ally.length && !S.me) ui.to = 'bans'; } }
  else if (b.id === 'new') { change(() => { S = blank(); }); ui.to = 'bans'; ui.tab = 'draft'; open = null; side = false; find = $('find').value = ''; scrollTo(0, 0); }
  else if (b.id === 'nf-q') { if (editing) store.put('notes/' + editing, null); $('box').hidden = true; return; }
  else if (b.id === 'look') { side = browse = true; open = null; lookq = $('lookq').value = ''; }
  else if (b.id === 'sort') ui.az = !ui.az;
  else if (b.id.startsWith('t-')) ui.tab = b.id.slice(2);
  else if (d.lane) ui.lane = d.lane;
  else if (d.to) ui.to = d.to;
  else if (d.add) { ui.to = d.add; ui.tab = 'draft'; }
  else if (d.champ) { add(d.champ, ui.to); if (find) find = $('find').value = ''; }
  else if (d.unban) { change(() => strip(d.unban)); }
  else if (d.open) { open = d.open; side = true; lookq = $('lookq').value = ''; }
  else if ('all' in d) { open = null; browse = true; }
  else if ('close' in d) { side = browse = false; open = null; }
  else if (d.remove) { change(() => strip(d.remove)); open = null; side = false; }
  else if (d.put) { add(d.id, d.put); side = false; open = null; }
  else if (d.me) { if (!D.used(state()).has(d.me)) setMe(d.me); open = null; side = browse = false; }
  else if (d.pool) { store.put('pool/' + d.pool, pool().has(d.pool) ? null : { on: true }); return; }
  else if (d.opp || d.setlane) { const id = d.opp || d.id, lane = d.opp ? ui.lane : d.setlane, team = S.enemy.some(p => p.id === id) ? 'enemy' : 'ally'; change(() => { for (const p of S[team]) { if (p.id === id) p.lane = lane; else if (p.lane === lane) delete p.lane; } }); }
  else if ('poolonly' in d) ui.poolOnly = !ui.poolOnly;
  else if ('note' in d) { editNote({ champ: d.note }); return; }
  else if (d.edit) { const n = notes().find(x => x.id === d.edit); if (n) editNote(n); return; }
  else return;
  draw(true); if (d.open) $('side').scrollTop = 0;
});
$('find').addEventListener('input', e => { find = e.target.value; if (ready) { tips(); grid(); } });
$('lookq').addEventListener('input', e => { lookq = e.target.value; if (ready) lookup(); });
$('lookq').addEventListener('keydown', e => { if (e.key === 'Enter') $('detail').querySelector('.grid button')?.click(); });
$('find').addEventListener('keydown', e => { if (e.key === 'Enter') $('grid').querySelector('button:not(:disabled)')?.click(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('box').hidden) $('box').hidden = true; else if (open || side) { open = null; side = false; draw(); } } });
$('nf').addEventListener('submit', e => {
  e.preventDefault(); const text = $('nf-x').value.trim(), mark = $('nf-m').value, champ = $('nf-c').value, vs = $('nf-v').value;
  if (!text && !mark) { $('nf-e').textContent = 'Write something or choose an effect.'; return; }
  if (vs === champ) { $('nf-e').textContent = 'Choose a different champion under “Only against”.'; return; }
  store.put('notes/' + (editing || 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), { champ, vs: mark === 'ban' ? '' : vs, mark, text, at: Date.now() });
  $('box').hidden = true;
});
for (const q of ['(min-width:700px)', '(min-width:1080px)']) matchMedia(q).addEventListener('change', () => ready && draw());

/* Keep an unfinished note when the page updates itself. */
window.claude?.hot?.snapshot(() => ({ open, side, note: $('box').hidden ? null : { id: editing, champ: $('nf-c').value, vs: $('nf-v').value, mark: $('nf-m').value, text: $('nf-x').value } }));
const start = async prev => {
  try {
    const [c, r, m] = await Promise.all(['champions.json', 'runes.json', 'counters.json'].map(u => fetch(u).then(x => { if (!x.ok) throw Error(u + ' ' + x.status); return x.json(); }).catch(e => { if (u === 'counters.json') return []; throw e; })));
    champs = c; R = Object.fromEntries(r.map(x => [x.id, x])); D.load(c); D.loadCounters(m); ready = true;
    strip(null); S.enemy = S.enemy.filter(p => D.get(p.id)); S.ally = S.ally.filter(p => D.get(p.id)); S.bans = S.bans.filter(D.get); if (!D.get(S.me)) S.me = null;
    const opts = [...c].sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('');
    $('nf-c').innerHTML = opts; $('nf-v').innerHTML = '<option value="">Any champion</option>' + opts;
    $('src').append(` Legendary ranked stats, ${DATA_DATE}. PC counters, ${PC_DATE}.`);
    if (prev?.open && D.get(prev.open)) open = prev.open; side = !!prev?.side;
    draw(); if (prev?.note) editNote(prev.note);
  } catch (e) { $('tips').innerHTML = `<p class="empty">The champion data didn’t load. Check your connection, then reload the page.</p>`; console.error(e); }
};
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data ?? {});
}
