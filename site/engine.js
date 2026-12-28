// Draft scoring. Pure functions with no page access, so they can be tested on their own.
{
const LANES = ['top', 'jungle', 'mid', 'adc', 'support'];
const LANE_NAME = { top: 'Baron', jungle: 'Jungle', mid: 'Mid', adc: 'Dragon', support: 'Support' };
const plain = s => s.toLowerCase().normalize('NFC');
let C = {}, base = {};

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

const noteFits = (n, id, enemy) => n.champ === id && (!n.vs || enemy.some(e => e.id === n.vs));
const used = S => new Set([...S.bans, ...S.enemy.map(p => p.id), ...S.ally.map(p => p.id), ...(S.me ? [S.me] : [])]);

function scorePick(id, S) {
  const lane = S.lane, why = [], add = (v, t, k) => { if (v) why.push({ v, t, k }); };
  const s = C[id].lanes[lane]?.s;
  add(strength(id, lane), s ? `${s[2].toFixed(1)}% win rate` : '', 'meta');
  const el = assign(S.enemy);
  for (const e of S.enemy) {
    const v = matchup(id, lane, e.id, el[e.id]);
    add(v, `${v > 0 ? 'Good into' : 'Weak into'} ${C[e.id].name}`, 'matchup');
  }
  let syn = 0;
  for (const a of S.ally) if (syn < 2 && (listed(id, lane, 'synergy', a.id) || listed(a.id, a.lane, 'synergy', id))) {
    syn++; add(1, `Works with ${C[a.id].name}`, 'synergy');
  }
  if (S.ally.length >= 2) {
    const ap = S.ally.filter(a => has(a.id, 'ap')).length, front = S.ally.some(a => has(a.id, 'tank'));
    if (!front && has(id, 'tank')) add(1.5, 'Adds a front line', 'team');
    if (!ap && has(id, 'ap')) add(1.5, 'Adds magic damage', 'team');
    if (ap === S.ally.length && has(id, 'ad')) add(1.5, 'Adds physical damage', 'team');
  }
  if (S.pool.has(id)) add(2, 'In your pool', 'pool');
  for (const n of S.notes) if (noteFits(n, id, S.enemy)) {
    const vs = n.vs ? ` into ${C[n.vs]?.name}` : '';
    if (n.mark === 'good') add(3, `You marked it good${vs}`, 'note');
    if (n.mark === 'avoid') add(-4, `You marked it avoid${vs}`, 'note');
  }
  return { id, score: why.reduce((t, w) => t + w.v, 0), why: why.sort((a, b) => Math.abs(b.v) - Math.abs(a.v)) };
}
function picks(S, n = 6) {
  const no = used(S);
  let ids = Object.keys(C).filter(id => !no.has(id) && C[id].lanes[S.lane]);
  if (S.poolOnly) ids = ids.filter(id => S.pool.has(id));
  return ids.map(id => scorePick(id, S)).sort((a, b) => b.score - a.score).slice(0, n);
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
  const hurt = mine.filter(p => matchup(id, null, p, S.lane) > 0);
  if (hurt.length) add(1 + 3 * hurt.length / mine.length, `Beats your ${hurt.slice(0, 2).map(p => C[p].name).join(', ')}`, 'matchup');
  const ally = S.ally.filter(a => matchup(id, null, a.id, null) > 0);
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

globalThis.Draft = { LANES, LANE_NAME, load, assign, matchup, picks, bans, scorePick, runeSets, strength, lanesOf, mainLane, traits, used, get: id => C[id], has };
}
