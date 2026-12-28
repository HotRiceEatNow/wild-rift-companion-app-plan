// Draft scoring. Pure functions with no page access, so they can be tested on their own.
{
const LANES = ['top', 'jungle', 'mid', 'adc', 'support'];
const LANE_NAME = { top: 'Baron', jungle: 'Jungle', mid: 'Mid', adc: 'Dragon', support: 'Support' };
const plain = s => s.toLowerCase().normalize('NFC');
let C = {}, base = {}, PC = {};

function load(list) {
  C = Object.fromEntries(list.map(c => [c.id, c]));
  // How common each trait is overall, so that a trait counts only when a team has more of it than usual.
  base = {};
  for (const [t] of WORDS) base[t] = list.filter(c => holds(c.id, t)).length / list.length;
}
const has = (id, t) => !!C[id]?.tags.includes(t);
// Win rate over 50%, pulled toward 0 for champions few people play.
const strength = (id, lane) => {
  const s = C[id]?.lanes[lane]?.s;
  return s ? (s[2] - 50) * s[3] / (s[3] + 2) : 0;
};
const lanesOf = id => LANES.filter(l => C[id]?.lanes[l]);
const mainLane = id => lanesOf(id).sort((a, b) => (C[id].lanes[b].s?.[3] || 0) - (C[id].lanes[a].s?.[3] || 0))[0] || null;

// Put a team in its most likely lanes. A slot with a lane set by hand keeps it.
function assign(team) {
  const free = LANES.filter(l => !team.some(p => p.lane === l)), open = team.filter(p => !p.lane);
  let best = null, top = -Infinity;
  const walk = (i, left, sum, got) => {
    if (i === open.length) { if (sum > top) { top = sum; best = got; } return; }
    for (const l of left) {
      const s = C[open[i].id]?.lanes[l];
      walk(i + 1, left.filter(x => x !== l), sum + Math.log(s ? (s.s?.[3] || 0.5) : 0.02), { ...got, [open[i].id]: l });
    }
  };
  walk(0, free, 0, {});
  return Object.fromEntries(team.map(p => [p.id, p.lane || best?.[p.id] || null]));
}

const listed = (a, lane, kind, b) => {
  const at = l => C[a]?.lanes[l]?.m?.[kind]?.includes(b);
  return lane && C[a]?.lanes[lane]?.m ? !!at(lane) : lanesOf(a).some(at);
};
// Positive when a does well into b. Higher when both champions' lists agree.
function matchup(a, la, b, lb) {
  const good = listed(a, la, 'strong', b) + listed(b, lb, 'weak', a);
  const bad = listed(a, la, 'weak', b) + listed(b, lb, 'strong', a);
  const v = (good ? 2 + good : 0) - (bad ? 2 + bad : 0);
  return la && lb && la !== lb ? v / 2 : v;
}

// Counter data from PC League: PC[lane][champion][opponent] = [champion's win rate, games].
function loadCounters(rows) {
  PC = {};
  for (const r of rows) (PC[r.lane] ||= {})[r.id] = r.m;
}
// How many win-rate points a gains by facing b in this lane, pulled toward 0 when few games back it up.
// null when neither champion's page lists the other.
const STEADY = 500;
function edge(a, b, lane) {
  const own = PC[lane]?.[a]?.[b], theirs = PC[lane]?.[b]?.[a];
  let sum = 0, games = 0;
  if (own) { sum += (own[0] - 50) * own[1]; games += own[1]; }
  if (theirs) { sum += (50 - theirs[0]) * theirs[1]; games += theirs[1]; }
  return games ? { v: sum / (games + STEADY), rate: 50 + sum / games, games } : null;
}
// Everyone with a PC matchup against this champion in this lane, best counter first.
function counters(id, lane) {
  const ids = new Set(Object.keys(PC[lane]?.[id] || {}));
  for (const [a, m] of Object.entries(PC[lane] || {})) if (m[id]) ids.add(a);
  return [...ids].filter(a => a !== id && C[a]).map(a => ({ id: a, ...edge(a, id, lane) })).sort((x, y) => y.v - x.v);
}
// The lane whose PC data answers for this champion: yours if it has any, otherwise the one with the most.
const pcLane = (id, lane) => counters(id, lane).length ? lane : LANES.map(l => [l, counters(id, l).length]).sort((a, b) => b[1] - a[1]).find(x => x[1])?.[0] || null;

const noteFits = (n, id, enemy) => n.champ === id && (!n.vs || enemy.some(e => e.id === n.vs));
const used = S => new Set([...S.bans, ...S.enemy.map(p => p.id), ...S.ally.map(p => p.id), ...(S.me ? [S.me] : [])]);

// What the allies lack and what the enemies bring. Each entry says which champions answer it.
function teamRead(S) {
  const A = S.ally.map(p => p.id), E = S.enemy.map(p => p.id), n = t => A.filter(a => has(a, t)).length, e = t => E.filter(a => has(a, t)).length;
  const needs = [], add = (v, label, why, fits) => needs.push({ v, label, why, fits });
  if (A.length) {
    const sure = Math.min(1, 0.4 + A.length * 0.2);      // one ally says less than four
    if (!n('tank')) add(1.2 * sure, 'a tank', 'Adds a tank', id => has(id, 'tank'));
    if (n('cc') < (A.length > 2 ? 2 : 1)) add(1 * sure, 'crowd control', 'Adds crowd control', id => has(id, 'cc'));
    if (!n('engage')) add(0.6 * sure, 'engage', 'Can start fights', id => has(id, 'engage'));
    if (!n('ap')) add(1 * sure, 'magic damage', 'Adds magic damage', id => has(id, 'ap'));
    if (!n('ad')) add(1 * sure, 'physical damage', 'Adds physical damage', id => has(id, 'ad'));
  }
  const threats = [], foe = (v, label, why, fits) => threats.push({ v, label, why, fits });
  if (e('tank') >= 2) foe(0.9, `${e('tank')} tanks`, 'Kills tanks', id => has(id, 'shred'));
  if (e('assassin') >= 2) foe(0.7, `${e('assassin')} assassins`, 'Stops their assassins', id => has(id, 'cc') && has(id, 'tank'));
  if (E.length >= 3 && E.filter(isSquishy).length >= 3) foe(0.6, 'mostly low health', 'Dives their back line', id => has(id, 'engage') || has(id, 'assassin'));
  if (E.length >= 3 && e('ad') >= E.length - 1) foe(0.7, 'mostly physical damage', 'Strong against physical damage', id => has(id, 'antiad'));
  if (E.length >= 3 && e('ap') >= E.length - 1) foe(0.7, 'mostly magic damage', 'Strong against magic damage', id => has(id, 'antiap'));
  return { needs, threats };
}

// Picks: beating the lane opponent comes first, then what the team still needs. Overall win rate is not used.
const TEAM_CAP = 2.2;
const OFF_ROLE = 1.5;
function picks(S, n = 5) {
  const el = assign(S.enemy), opp = S.enemy.find(p => el[p.id] === S.lane)?.id || null, no = used(S), read = teamRead(S);
  const here = id => !!C[id].lanes[S.lane], free = Object.keys(C).filter(id => !no.has(id) && (!S.poolOnly || S.pool.has(id)));
  // Matchup evidence against the opponent: PC games in this lane, then their other PC lane, then Meta Radar's list.
  const odds = new Map(), put = (id, x) => { if (!odds.has(id)) odds.set(id, x); };
  if (opp) {
    for (const c of counters(opp, S.lane)) put(c.id, { ...c, src: 'pc' });
    const other = LANES.filter(l => l !== S.lane).sort((a, b) => counters(opp, b).length - counters(opp, a).length)[0];
    for (const c of counters(opp, other)) if (here(c.id)) put(c.id, { ...c, v: c.v * 0.7, src: other });
    for (const id of C[opp].lanes[S.lane]?.m?.weak || lanesOf(opp).flatMap(l => C[opp].lanes[l].m?.weak || [])) if (C[id] && here(id)) put(id, { v: 1.5, rate: null, games: 0, src: 'mr' });
  }
  // Before the opponent is known, prefer champions with few bad matchups among popular laners.
  const popular = opp ? [] : Object.keys(C).map(id => [id, C[id].lanes[S.lane]?.s?.[3] || 0]).filter(x => x[1] > 0 && !no.has(x[0]));
  const rows = free.filter(id => here(id) || odds.has(id)).map(id => {
    const why = [], c = odds.get(id), say = (k, v, t) => why.push({ k, v, t }); let score = 0, sure = false;
    if (c) {
      score += c.v; sure = c.v > 0.3;
      say('counter', c.v, `${c.v >= 3.5 ? 'Hard counter to' : c.v > 0.3 ? 'Counters' : c.v > -0.7 ? 'Even into' : 'Loses to'} ${C[opp].name}${c.src === 'mr' ? ' (Meta Radar)' : c.src !== 'pc' ? ` in ${LANE_NAME[c.src]}` : ''}`);
    } else if (popular.length) {
      let bad = 0, all = 0;
      for (const [o, w] of popular) if (o !== id) { const x = edge(id, o, S.lane); if (x) { all += w; if (x.v < -1) bad += w; } }
      if (all) { const safe = 1 - bad / all; score += safe * 2; if (safe > 0.8) say('safe', 0.5, 'Few bad matchups'); } else score -= 1;
    }
    if (!here(id)) { score -= OFF_ROLE; say('role', 0.4, `Rarely played ${LANE_NAME[S.lane]} in Wild Rift`); }
    let team = 0;
    for (const x of [...read.needs, ...read.threats]) if (x.fits(id)) { team += x.v; say('team', x.v, x.why); }
    score += Math.min(team, TEAM_CAP);
    if (S.pool.has(id)) { score += 0.8; say('pool', 0.3, 'In your pool'); }
    for (const x of S.notes) if (noteFits(x, id, S.enemy)) {
      const vs = x.vs ? ` into ${C[x.vs]?.name}` : '';
      if (x.mark === 'good') { score += 3; sure = true; say('note', 3, `You marked it good${vs}`); }
      if (x.mark === 'avoid') { score -= 4; sure = false; say('note', 4, `You marked it avoid${vs}`); }
    }
    return { id, score, sure, rate: c?.rate ?? null, games: c?.games ?? 0, src: c?.src || null, why: why.sort((a, b) => (b.k === 'counter') - (a.k === 'counter') || b.v - a.v) };
  }).sort((a, b) => b.score - a.score);
  // Real counters fill the list. Only when there are fewer than four do even matchups and good team fits join.
  let list = rows;
  if (opp && !S.poolOnly) { const real = rows.filter(r => r.sure); list = real.length >= 4 ? real : [...real, ...rows.filter(r => !r.sure && !(odds.get(r.id)?.v < -0.7)).slice(0, 4 - real.length)]; }
  return { opp, ...read, list: list.slice(0, n) };
}

function scoreBan(id, S) {
  const why = [], add = (v, t, k) => { if (v > 0.05) why.push({ v, t, k }); };
  const lane = lanesOf(id).sort((a, b) => strength(id, b) - strength(id, a))[0];
  const s = C[id].lanes[lane]?.s;
  if (s) {
    add(strength(id, lane) * 0.7, `${s[2].toFixed(1)}% win rate in ${LANE_NAME[lane]}`, 'meta');
    add(Math.min(s[4], 60) / 25, `Banned in ${s[4].toFixed(0)}% of games`, 'meta');
  }
  const mine = S.me ? [S.me] : [...S.pool].filter(p => C[p]?.lanes[S.lane]);
  const beats = (p, l) => { const x = edge(id, p, l); return x ? x.v >= 1.5 : matchup(id, null, p, l) > 0; };
  const hurt = mine.filter(p => beats(p, S.lane));
  if (hurt.length) add(1 + 3 * hurt.length / mine.length, `Beats your ${hurt.slice(0, 2).map(p => C[p].name).join(', ')}`, 'matchup');
  const ally = S.ally.filter(a => beats(a.id, a.lane || mainLane(a.id)));
  if (ally.length) add(1.5, `Beats ${ally.slice(0, 2).map(a => C[a.id].name).join(', ')} on your team`, 'matchup');
  if (S.notes.some(n => n.champ === id && n.mark === 'ban')) add(6, 'You marked it always ban', 'note');
  return { id, score: why.reduce((t, w) => t + w.v, 0), why: why.sort((a, b) => b.v - a.v) };
}
function bans(S, n = 6) {
  const no = used(S);
  return Object.keys(C).filter(id => !no.has(id)).map(id => scoreBan(id, S)).sort((a, b) => b.score - a.score).slice(0, n);
}

// Rune sets come with a written condition, such as "many tanks, high health". Read the traits it names.
const WORDS = [
  ['tank', /đỡ đòn|máu dày|nhiều máu|trâu|chống chịu|giáp|kháng phép/, 'tanks'],
  ['heal', /hồi máu|hút máu|hồi phục/, 'healing'],
  ['cc', /khống chế|móc|choáng|trói/, 'crowd control'],
  ['squishy', /mỏng|máu giấy|tuyến sau|mong manh/, 'low-health champions'],
  ['assassin', /sát thủ|lao vào|áp sát|dồn/, 'assassins and divers'],
  ['mage', /pháp sư/, 'mages'],
  ['ap', /sát thương phép|và phép|thủ phép|phép và|dồn phép/, 'magic damage'],
  ['marksman', /xạ thủ|đánh thường|chí mạng/, 'marksmen'],
  ['ad', /vật lý/, 'physical damage'],
  ['fighter', /đấu sĩ|giao tranh dài|kéo dài|đấu lâu/, 'fighters'],
  ['shield', /khiên|lá chắn/, 'shields'],
  ['mobile', /cơ động|lướt/, 'mobile champions'],
  ['range', /cấu|đánh xa|tầm xa|tay dài|từ xa|rỉa/, 'ranged poke'],
  ['melee', /cận chiến/, 'melee champions'],
  ['engage', /mở giao tranh|khơi mào/, 'engage'],
];
const isSquishy = id => !has(id, 'tank') && !has(id, 'fighter');
const isMelee = id => has(id, 'tank') || has(id, 'fighter') || has(id, 'assassin');
const holds = (id, t) => t === 'squishy' ? isSquishy(id) : t === 'melee' ? isMelee(id) : has(id, t);
const traits = text => WORDS.filter(w => w[1].test(plain(text)));

function runeSets(id, lane, S) {
  const L = C[id]?.lanes[lane]?.v ? lane : lanesOf(id).find(l => C[id].lanes[l].v);
  if (!L) return { lane: null, sets: [] };
  const enemy = S.enemy.map(p => p.id), ally = S.ally.map(p => p.id).filter(a => a !== id);
  const sets = C[id].lanes[L].v.map((v, n) => {
    const why = []; let score = -n * 0.05;            // the site's own order breaks ties
    const vs = traits(v.e);
    if (enemy.length) for (const [t, , label] of vs) {
      const who = enemy.filter(e => holds(e, t));
      // A small team is weak evidence, so scale by how many enemies are known.
      const lift = (who.length / enemy.length - base[t]) * Math.min(1, enemy.length / 3);
      score += lift / vs.length;
      if (who.length && lift > 0) why.push(`${label}: ${who.map(e => C[e].name).join(', ')}`);
    }
    if (ally.length >= 2 && /thiếu|cần|có/.test(plain(v.t))) {
      const want = traits(v.t), lack = /thiếu|cần/.test(plain(v.t));
      for (const [t] of want) {
        const share = ally.filter(a => holds(a, t)).length / ally.length;
        score += (lack ? base[t] - share : share - base[t]) * 0.4 / want.length;
      }
    }
    return { ...v, n, score, why };
  }).sort((a, b) => b.score - a.score);
  return { lane: L, date: C[id].lanes[L].d, sets };
}

globalThis.Draft = { LANES, LANE_NAME, load, loadCounters, edge, counters, pcLane, teamRead, assign, matchup, picks, bans, runeSets, strength, lanesOf, mainLane, traits, used, get: id => C[id], has };
}
