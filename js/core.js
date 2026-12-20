// Game rules: dates, targets, quests, XP, raid rotation, streaks, achievements.
// No DOM and no storage in here, so test/core.test.js can run it in Node.

export const pad = n => String(n).padStart(2, '0');
export const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const parse = k => { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d); };
export const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const monday = d => addD(d, -((d.getDay() + 6) % 7));
export const DAY = 864e5;
// Rounded, because a day is 23 or 25 hours long when the clocks change.
export const daysBetween = (a, b) => Math.round((b - a) / DAY);
export const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const uid = () => Math.random().toString(36).slice(2, 8);
export const clone = o => JSON.parse(JSON.stringify(o));

const WARM = { id: 'wu', n: 'Warm-up', s: 'Ankle mobility + 2 wall walks' };
const HAND = { id: 'hs', n: 'Chest-to-wall handstand hold', s: '4×20–30s' };
export const TARGET_KEYS = ['kLo', 'kHi', 'pro', 'steps', 'goal'];
export const BASE_TARGETS = { kLo: 2000, kHi: 2100, pro: 180, steps: 7000, goal: 3 };

export const DEFAULT = {
  start: '2026-12-14', deload: 6, days: [1, 3, 5], goalW: '',
  // Dated targets. The entry in force on a day scores that day, so changing a goal never rewrites the past.
  th: [{ from: '2026-12-14', ...BASE_TARGETS }],
  raids: [
    { id: 'A', name: 'Raid A · The Iron Vault', ex: [WARM, HAND,
      { id: 'sq', n: 'Back squat', s: '3×8' },
      { id: 'bp', n: 'Bench press', s: '3×6–8' },
      { id: 'row', n: 'Chest-supported row + hanging knee raises', s: 'Superset 3×8–10 / 3×8–12' }] },
    { id: 'B', name: 'Raid B · The Pull-up Spire', ex: [WARM, HAND,
      { id: 'rdl', n: 'Romanian deadlift', s: '3×8' },
      { id: 'pu', n: 'Pull-ups', s: '4×4–6' },
      { id: 'ohp', n: 'DB overhead press + dips', s: 'Superset 3×8–10 / 3×(max−1)' },
      { id: 'ls', n: 'Tuck L-sit on dip bars', s: '3×10–20s' }] },
    { id: 'C', name: 'Raid C · The Single-Leg Gauntlet', ex: [WARM, HAND,
      { id: 'bss', n: 'Bulgarian split squat + box pistol', s: 'Superset 3×8/leg / 3×4–6/leg' },
      { id: 'pk', n: 'Pike push-ups', s: '3×6–10' },
      { id: 'fp', n: 'Face pulls', s: '2×15' },
      { id: 'fin', n: '10-min finisher', s: 'Alternate weeks: EMOM (row cals / KB swings) or bike 30/30 ×10' }] }
  ]
};

// Shared state. The app replaces `days` and `cfg`; tests may also set `now`.
export const S = { days: {}, cfg: clone(DEFAULT), now: () => new Date() };

export const today = () => { const t = S.now(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
export const get = k => S.days[k] || {};
const pastKeys = () => { const t = key(today()); return Object.keys(S.days).filter(k => k <= t).sort(); };

// ---------- targets ----------
export function targets(k) {
  const th = S.cfg.th;
  let hit = th[0];
  for (const t of th) if (t.from <= k) hit = t;
  return hit;
}
// Record new targets as starting on day `k`. Earlier days keep what they had.
export function withTargets(cfg, t, k) {
  const last = cfg.th[cfg.th.length - 1];
  if (TARGET_KEYS.every(f => last[f] === t[f])) return cfg;
  const entry = { from: k };
  for (const f of TARGET_KEYS) entry[f] = t[f];
  return { ...cfg, th: cfg.th.filter(x => x.from < k).concat(entry) };
}
// The raid goal is fixed on Monday, so changing it mid-week applies from the next week.
export const weekGoal = d => targets(key(monday(d))).goal;

// ---------- weeks and raids ----------
export const week = d => Math.floor(daysBetween(monday(parse(S.cfg.start)), monday(d)) / 7) + 1;
export const isDeload = w => w >= 1 && S.cfg.deload > 0 && w % S.cfg.deload === 0;
export const woDone = x => !!(x.q && x.q.wo);
export const raidsInWeek = m => { let n = 0; for (let i = 0; i < 7; i++) if (woDone(get(key(addD(m, i))))) n++; return n; };

// Next raid in the rotation: the one after the last raid finished before `d`, in any week.
function nextRaid(d) {
  const R = S.cfg.raids;
  if (!R.length) return null;
  const k = key(d);
  let last = null;
  for (const j in S.days) if (j < k && woDone(S.days[j]) && (!last || j > last)) last = j;
  if (!last) return R[0];
  const x = S.days[last], i = R.findIndex(r => r.id === x.wl);
  // If that raid was since deleted, whatever moved into its place is next.
  return R[(i >= 0 ? i + 1 : x.wi || 0) % R.length];
}
export function raidFor(d) {
  const k = key(d), x = get(k);
  if (x.wl) {
    const live = S.cfg.raids.find(r => r.id === x.wl);
    // Past days show the raid as it was; today follows Forge edits.
    const r = k < key(today()) ? x.r || live : live || x.r;
    if (r) return r;
  }
  let n = 0;
  for (let t = monday(d); t < d; t = addD(t, 1)) if (woDone(get(key(t)))) n++;
  return n < weekGoal(d) ? nextRaid(d) : null;
}

// ---------- raid edits (each changes the day record x) ----------
const anyTick = x => !!x.ex && Object.values(x.ex).some(Boolean);
function pin(x, R) {
  if (!x.wl || !x.r) x.r = clone(R);
  x.wl = R.id;
  const i = S.cfg.raids.findIndex(r => r.id === R.id);
  if (i >= 0) x.wi = i;
}
function unpin(x) { delete x.wl; delete x.wi; delete x.r; }
export function tickExercise(x, R, id, on) {
  x.ex = x.ex || {};
  x.ex[id] = on;
  if (R.ex.every(o => x.ex[o.id])) { x.q.wo = true; x.min = false; }   // finishing everything earns full XP
  else if (!on && !x.min) x.q.wo = false;
  if (x.q.wo || anyTick(x)) pin(x, R); else unpin(x);
}
export function toggleRaid(x, R) {
  x.q.wo = !x.q.wo;
  if (!x.q.wo) x.min = false;
  if (x.q.wo || anyTick(x)) pin(x, R); else unpin(x);
}
export function toggleMin(x, R) {
  x.min = !x.min;
  x.q.wo = x.min || R.ex.every(o => x.ex && x.ex[o.id]);
  if (x.q.wo || anyTick(x)) pin(x, R); else unpin(x);
}
export function cancelRaid(x) { delete x.mk; delete x.ex; unpin(x); x.min = false; x.q.wo = false; }

// ---------- quests and XP ----------
const ratio = (v, t) => v > 0 && t > 0 ? Math.min(1, v / t) : 0;
function kcalScore(v, t) {
  if (!(v > 0)) return 0;
  if (v >= t.kLo && v <= t.kHi) return 1;
  return Math.max(0, 1 - (v < t.kLo ? t.kLo - v : v - t.kHi) / 400);
}
export const MEALS = [['m_b', 'Breakfast logged'], ['m_l', 'Lunch logged'], ['m_d', 'Dinner logged'], ['m_s', 'Snacks & drinks logged', 'Alcohol counts here. Tick it if you had none.']];
// Anything outside these is a typo.
export const LIMITS = { weight: [50, 800], protein: [0, 1000], kcal: [0, 20000], steps: [0, 200000], waist: [15, 100] };
const entered = v => v > 0 ? 1 : 0;
const fmt = n => Math.round(n).toLocaleString('en-US');

export function quests(d) {
  const dow = d.getDay(), k = key(d), x = get(k), t = targets(k), L = [];
  L.push({ id: 'weigh', t: 'Weigh-in at dawn', d: 'First thing in the morning, after the bathroom, before food.', xp: 20, num: { k: 'weight', lab: 'lb', step: '0.1', score: entered } });
  const r = raidFor(d);
  if (r) {
    const sched = S.cfg.days.includes(dow);
    L.push(sched || x.mk || woDone(x) || anyTick(x) ? { id: 'wo', raid: r, sched, xp: 100 } : { id: 'mk', raid: r });
  }
  L.push({ id: 'chain', xp: 60 });
  L.push({ id: 'protein', t: 'Feast of ' + t.pro + ' g protein', d: "Enter your day's total. XP scales with how close you get.", xp: 30, num: { k: 'protein', lab: 'g', step: '1', score: v => ratio(v, t.pro) }, fb: v => v >= t.pro ? 'Target reached' : fmt(t.pro - v) + ' g to go' });
  L.push({ id: 'kcal', t: 'Hold the line: ' + fmt(t.kLo) + '–' + fmt(t.kHi) + ' kcal', d: "Enter your day's total. Full XP inside the range; it fades the further outside you land.", xp: 30, num: { k: 'kcal', lab: 'kcal', step: '1', score: v => kcalScore(v, t) }, fb: v => v < t.kLo ? fmt(t.kLo - v) + ' under' : v > t.kHi ? fmt(v - t.kHi) + ' over' : 'In range' });
  L.push({ id: 'steps', t: 'Wander ' + fmt(t.steps) + ' steps', d: 'Walking calls between meetings add up fast.', xp: 30, num: { k: 'steps', lab: 'steps', step: '1', score: v => ratio(v, t.steps) }, fb: v => v >= t.steps ? 'Target reached' : fmt(t.steps - v) + ' to go' });
  L.push({ id: 'skill', t: 'Home training, 10 min', d: 'Elevated pike hold 3×20–30s · pike compression lifts 2×8–10 · deep squat with heels on a book 2 min · hamstring stretch · floor L-sit attempts · couch pistols.', xp: 25 });
  if (dow === 6) L.push({ id: 'bonus', t: 'Bonus: HIIT or long walk', d: 'Optional. A full EMOM or bike 30/30 session, or a 45-minute walk.', xp: 40, tag: 'Bonus' });
  if (dow === 0) L.push({ id: 'reckon', t: 'Weekly reckoning', d: "Measure your waist at the navel, relaxed, then check this week's average in Progress.", xp: 40, num: { k: 'waist', lab: 'in waist', step: '0.1', score: entered } });
  if (dow <= 4) L.push({ id: 'sleep', t: 'Lights out by 11:30', d: 'Wrap up the evening and be in bed by 11:30 tonight.', xp: 20 });
  return L;
}
export const chainDone = x => MEALS.every(([m]) => x.q && x.q[m]);
export function earned(qq, x) {
  const q = x.q || {};
  if (qq.id === 'mk') return 0;
  if (qq.id === 'wo') return woDone(x) ? (x.min ? 50 : 100) : 0;
  if (qq.id === 'chain') return MEALS.filter(([m]) => q[m]).length * 10 + (chainDone(x) ? 20 : 0);
  if (qq.num) return Math.round(qq.xp * qq.num.score(+x[qq.num.k]));
  return q[qq.id] ? qq.xp : 0;
}
export const dayXP = k => { const x = get(k); return S.days[k] ? quests(parse(k)).reduce((s, qq) => s + earned(qq, x), 0) : 0; };

// ---------- levels ----------
export const lvlOf = xp => Math.floor((1 + Math.sqrt(1 + 0.08 * xp)) / 2);
export const need = L => 50 * L * (L - 1);
const RANKS = [[1, 'Desk-Bound Recruit'], [3, 'Squire of the Squat Rack'], [5, 'Iron Initiate'], [8, 'Wall-Walker'], [12, 'Champion of the Deficit'], [16, 'Handstand Adept'], [20, 'Warlord of Consistency'], [25, 'Legend of the Best Shape']];
export const rankOf = L => RANKS.filter(r => L >= r[0]).pop()[1];

// ---------- streaks ----------
export const stepsHit = k => +get(k).steps >= targets(k).steps;
export const BUFFS = [
  { id: 'fed', n: 'Well Fed', what: 'full meal chain', done: k => chainDone(get(k)) },
  { id: 'limber', n: 'Limber', what: 'home training', done: k => !!(get(k).q && get(k).q.skill) },
  { id: 'fleet', n: 'Fleet of Foot', what: 'step target', done: stepsHit }
];
// Daily habits: one missed day is forgiven, two in a row resets the count. Today never counts as missed.
export function dailyStreak(done) {
  const ks = pastKeys(), t = today(), out = { run: 0, best: 0, today: done(key(t)), risk: false };
  if (!ks.length) return out;
  let miss = 0;
  for (let d = parse(ks[0]); d <= t; d = addD(d, 1)) {
    if (done(key(d))) { out.run++; miss = 0; out.best = Math.max(out.best, out.run); }
    else if (d < t && ++miss >= 2) out.run = 0;
  }
  out.risk = out.run > 0 && miss === 1;
  return out;
}
// Raids: hitting the weekly goal adds a week, one raid short holds, anything less breaks it.
export function raidStreak() {
  const ks = pastKeys(), now = monday(today()), n = raidsInWeek(now), goal = weekGoal(now);
  const out = { run: 0, best: 0, week: n, goal };
  if (!ks.length) return out;
  for (let m = monday(parse(ks[0])); m <= now; m = addD(m, 7)) {
    const c = raidsInWeek(m), g = weekGoal(m);
    if (c >= g) { out.run++; out.best = Math.max(out.best, out.run); }
    else if (m < now && c < Math.max(1, g - 1)) out.run = 0;
  }
  return out;
}

// ---------- totals ----------
function avgOver(from, n) { let s = 0, c = 0; for (let i = 0; i < n; i++) { const w = +get(key(addD(from, i))).weight; if (w > 0) { s += w; c++; } } return { avg: c ? s / c : null, c }; }
export const avgWeight = end => avgOver(addD(end, -6), 7).avg;
export const weekAvg = m => avgOver(m, 7).avg;

export function totals() {
  const T = { xp: 0, wo: 0, meals: 0, maxSteps: 0, hs: 0, mins: 0, waist: null, fullWeeks: 0, proDays: 0, lost: 0 };
  const weeks = new Set();
  let first = null;
  for (const k of pastKeys()) {
    const x = S.days[k];
    T.xp += dayXP(k);
    if (woDone(x)) { T.wo++; if (x.min) T.mins++; weeks.add(key(monday(parse(k)))); if (x.ex && x.ex.hs) T.hs++; }
    if (chainDone(x)) T.meals++;
    if (+x.protein >= targets(k).pro) T.proDays++;
    if (+x.steps > T.maxSteps) T.maxSteps = +x.steps;
    if (+x.waist > 0) T.waist = +x.waist;
    if (+x.weight > 0) {
      // Best 7-day average so far, so a heavier week later can't take an achievement back.
      if (first === null) first = weekAvg(monday(parse(k)));
      const a = avgOver(addD(parse(k), -6), 7);
      if (a.c >= 3) T.lost = Math.max(T.lost, first - a.avg);
    }
  }
  for (const m of weeks) if (raidsInWeek(parse(m)) >= weekGoal(parse(m))) T.fullWeeks++;
  T.raid = raidStreak();
  T.buffs = BUFFS.map(b => ({ ...b, ...dailyStreak(b.done) }));
  return T;
}
export function achievements(T) {
  const fed = T.buffs[0].best;
  return [
    ['First blood', 'Complete your first raid', T.wo >= 1],
    ['Full clear', 'Hit your raid goal in one week', T.fullWeeks >= 1],
    ['Veteran', '10 raids complete', T.wo >= 10],
    ['Raid leader', '30 raids complete', T.wo >= 30],
    ['Unbroken month', '4-week raid streak', T.raid.best >= 4],
    ['Season champion', '12-week raid streak', T.raid.best >= 12],
    ['Showed up anyway', 'Finish a minimum session instead of skipping', T.mins >= 1],
    ['Seven suns', '7-day Well Fed streak', fed >= 7],
    ['Thirty suns', '30-day Well Fed streak', fed >= 30],
    ['The chronicler', 'Complete the meal chain on 14 days', T.meals >= 14],
    ['Protein knight', 'Hit your protein target on 10 days', T.proDays >= 10],
    ['Far wanderer', '10,000 steps in one day', T.maxSteps >= 10000],
    ['Upside-down apprentice', 'Handstand practice in 10 raids', T.hs >= 10],
    ['Five pounds lighter', '7-day average 5 lb under your first week', T.lost >= 5],
    ['Ten pounds lighter', '7-day average 10 lb under your first week', T.lost >= 10],
    ['Fifteen pounds lighter', 'Real "best shape" territory', T.lost >= 15]
  ];
}

// ---------- reading and merging saved data ----------
const isKey = k => /^\d{4}-\d\d-\d\d$/.test(k) && key(parse(k)) === k;
const str = (v, n = 200) => String(v ?? '').slice(0, n);
const bools = o => { const r = {}; if (o && typeof o === 'object') for (const k of Object.keys(o).slice(0, 100)) r[str(k, 40)] = !!o[k]; return r; };
const cleanRaid = r => r && typeof r === 'object' && Array.isArray(r.ex)
  ? { id: str(r.id, 40) || uid(), name: str(r.name) || 'Unnamed raid', ex: r.ex.filter(o => o && typeof o === 'object').map(o => ({ id: str(o.id, 40) || uid(), n: str(o.n), s: str(o.s) })) } : null;

export function cleanDay(k, o) {
  if (!isKey(k) || !o || typeof o !== 'object') return null;
  const x = { k, q: bools(o.q) };
  for (const f in LIMITS) { const v = o[f]; if (v != null && v !== '' && Number.isFinite(+v) && +v >= LIMITS[f][0] && +v <= LIMITS[f][1]) x[f] = +v; }
  if (o.ex) x.ex = bools(o.ex);
  for (const f of ['min', 'mk', 'sm']) if (o[f]) x[f] = true;
  if (o.wl) x.wl = str(o.wl, 40);
  if (Number.isInteger(o.wi) && o.wi >= 0) x.wi = o.wi;
  const r = cleanRaid(o.r); if (r) x.r = r;
  x.u = +o.u || 0;
  return x;
}
export function cleanCfg(c) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.raids)) return null;
  const start = isKey(c.start) ? c.start : DEFAULT.start;
  const num = (v, d) => { const n = Math.round(+v); return n > 0 ? n : d; };
  // A prototype-style config has its targets at the top level instead of in `th`.
  const src = Array.isArray(c.th) && c.th.length ? c.th : [{ ...c, from: start }];
  const th = src.filter(t => t && isKey(t.from)).map(t => { const e = { from: t.from }; for (const f of TARGET_KEYS) e[f] = num(t[f], BASE_TARGETS[f]); return e; }).sort((a, b) => a.from < b.from ? -1 : 1);
  return {
    start, deload: Math.max(0, Math.round(+c.deload) || 0), goalW: str(c.goalW, 40),
    days: Array.isArray(c.days) ? [...new Set(c.days.filter(i => Number.isInteger(i) && i >= 0 && i <= 6))] : [...DEFAULT.days],
    th: th.length ? th : clone(DEFAULT.th), raids: c.raids.map(cleanRaid).filter(Boolean), u: +c.u || 0
  };
}
export function cleanData(o) {
  const out = { days: {}, config: null };
  if (!o || typeof o !== 'object') return out;
  for (const k in o.days || {}) { const x = cleanDay(k, o.days[k]); if (x) out.days[k] = x; }
  out.config = cleanCfg(o.config);
  return out;
}
// Combine two copies. For each day, and for the settings, the most recently edited copy wins.
export function merge(a, b) {
  const days = {};
  for (const k of [...new Set([...Object.keys(a.days), ...Object.keys(b.days)])].sort()) {
    const p = a.days[k], q = b.days[k];
    days[k] = !q || (p && (p.u || 0) >= (q.u || 0)) ? p : q;
  }
  const ca = a.config, cb = b.config;
  return { days, config: !cb || (ca && (ca.u || 0) >= (cb.u || 0)) ? ca : cb };
}
