// Turns champions read from the screen into a draft and into the small card that floats over the game.
// Pure functions with no page access, so the iPhone app and the tests can run it on its own.
{
const D = globalThis.Draft, NEED = 2, FORGET = 4, GAP = 15e3;
let R = {}, page, seen, fix, last, over;
const reset = () => { seen = { ally: new Map(), enemy: new Map() }; fix = { out: new Set(), extra: { ally: [], enemy: [] }, lane: {} }; last = 0; over = false; };
const setup = (champs, runes, pc) => { D.load(champs); D.loadCounters(pc || []); R = Object.fromEntries(runes.map(r => [r.id, r])); page = { lane: 'top', bans: [], notes: [], pool: [], poolOnly: false, flip: false }; reset(); };
const sure = side => [...seen[side].entries()].filter(([, x]) => x.in).sort((a, b) => a[1].y - b[1].y).map(([id]) => id);

function draft() {
  const team = side => [...new Set([...sure(side).filter(id => !fix.out.has(id)), ...fix.extra[side]])].slice(0, 5).map(id => fix.lane[id] ? { id, lane: fix.lane[id] } : { id });
  const enemy = team('enemy'), all = team('ally').filter(p => !enemy.some(e => e.id === p.id)), lanes = D.assign(all);
  // Your own pick is the ally who fits the lane you chose.
  const me = all.find(p => lanes[p.id] === page.lane && (all.length > 1 || D.get(p.id).lanes[page.lane]))?.id || null;
  return { enemy, ally: all.filter(p => p.id !== me), me, bans: page.bans };
}

// One look at the screen. Each side is a list of { id, y } from top to bottom.
function see(look, now) {
  const L = page.flip ? { ally: look.right, enemy: look.left } : { ally: look.left, enemy: look.right }, before = JSON.stringify(draft());
  const known = new Set([...seen.ally.keys(), ...seen.enemy.keys()]), any = L.ally.length + L.enemy.length;
  // After a break, a champion that wasn't in the last draft means a new one has started.
  if (last && any && now - last > GAP && [...L.ally, ...L.enemy].some(x => !known.has(x.id))) { reset(); page.bans = []; }
  if (any && !(over && [...L.ally, ...L.enemy].every(x => known.has(x.id)))) for (const side of ['ally', 'enemy']) {
    if (!L[side].length) continue;
    const m = seen[side], here = new Set(L[side].map(x => x.id));
    for (const { id, y } of L[side]) { const x = m.get(id) || { n: 0, miss: 0, in: false }; x.n++; x.miss = 0; x.y = y; x.in ||= x.n >= NEED; m.set(id, x); }
    // Someone changed their mind: the old champion is gone while the rest of the column is still there.
    for (const [id, x] of m) if (!here.has(id)) { x.miss++; if (!x.in || x.miss >= FORGET) m.delete(id); }
  }
  if (any) last = now;
  const S = draft();
  over = S.enemy.length === 5 && S.ally.length + !!S.me === 5 || (over || S.enemy.length >= 4 && !!S.me && now - last > GAP);
  return { changed: JSON.stringify(S) !== before, over, draft: S, card: card() };
}

// What the person changed by hand on the page wins over what was read.
function edit(p) {
  Object.assign(page, { lane: p.lane, bans: p.S.bans, notes: p.notes, pool: p.pool, poolOnly: p.poolOnly });
  if (p.user) {
    const mine = { enemy: p.S.enemy.map(x => x.id), ally: [...p.S.ally.map(x => x.id), ...(p.S.me ? [p.S.me] : [])] };
    if (!mine.enemy.length && !mine.ally.length) { const keep = [...sure('ally'), ...sure('enemy')]; reset(); fix.out = new Set(keep); }
    for (const side of ['ally', 'enemy']) { const s = sure(side); for (const id of s) mine[side].includes(id) ? fix.out.delete(id) : fix.out.add(id); fix.extra[side] = mine[side].filter(id => !s.includes(id)); }
    fix.lane = Object.fromEntries([...p.S.enemy, ...p.S.ally].filter(x => x.lane).map(x => [x.id, x.lane])); if (p.S.me) fix.lane[p.S.me] = p.lane;
  }
  return { draft: draft(), card: card() };
}

// The floating window is small, so its labels are too.
const SHORT = { 'Adds a tank': '+tank', 'Adds crowd control': '+CC', 'Can start fights': '+engage', 'Adds magic damage': '+magic', 'Adds physical damage': '+AD', 'Kills tanks': 'anti-tank', 'Stops their assassins': 'anti-assassin', 'Dives their back line': 'dives carries', 'Strong against physical damage': 'anti-AD', 'Strong against magic damage': 'anti-magic' };
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
function card() {
  const d = draft(), S = { ...d, lane: page.lane, poolOnly: page.poolOnly, notes: page.notes, pool: new Set(page.pool) }, name = id => D.get(id).name, lane = D.LANE_NAME[page.lane];
  if (!d.enemy.length && !d.ally.length && !d.me) return { mode: 'wait', title: 'Good bans', note: 'Waiting for champion select', items: D.bans(S, 5).map(r => ({ img: D.get(r.id).img, name: name(r.id), big: '', tag: '' })) };
  const p = D.picks(S, 5), odds = d.me && p.opp ? D.edge(d.me, p.opp, page.lane) : null;
  if (over && d.me) {
    const s = D.runeSets(d.me, page.lane, S).sets[0];
    if (s) return { mode: 'runes', title: `Runes for ${name(d.me)}`, note: s.p.map(x => R[x].name).join(' + '), items: s.r.map(x => ({ img: R[x].img, name: R[x].name, big: '', tag: '' })) };
  }
  const need = p.needs.map(x => x.label);
  return {
    mode: 'picks', title: p.opp ? `Counters to ${name(p.opp)}` : `Picks for ${lane}`,
    note: odds ? `Your ${name(d.me)} wins ${odds.rate.toFixed(0)}% into ${name(p.opp)}` : need.length ? `Team needs ${list(need)}` : p.opp ? 'From PC matchups' : `Enemy ${lane} not shown yet`,
    items: p.list.map(r => ({ img: D.get(r.id).img, name: name(r.id), big: r.rate !== null ? r.rate.toFixed(0) + '%' : '', tag: SHORT[r.why.find(w => w.k === 'team')?.t] || '' })),
  };
}
globalThis.Live = { setup, see, edit, card, draft, flip: on => { page.flip = !!on; reset(); }, reset };
}
