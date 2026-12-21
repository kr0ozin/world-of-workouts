import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
import { sync, haSteps, serialize } from '../js/net.js';
const { S, key, parse, addD } = C;
const at = k => { S.now = () => { const d = parse(k); d.setHours(12); return d; }; };
const full = { m_b: true, m_l: true, m_d: true, m_s: true };
const raid = k => { const d = parse(k), R = C.raidFor(d), x = { k, q: {}, ...C.get(k) }; C.toggleRaid(x, R); S.days[k] = x; return R.id; };
beforeEach(() => { S.days = {}; S.cfg = C.clone(C.DEFAULT); at('2027-12-31'); });

test('spec example: weight + 120 g protein + breakfast = 50 XP', () => {
  S.days['2026-12-15'] = { weight: 195, protein: 120, q: { m_b: true } };
  assert.equal(C.dayXP('2026-12-15'), 50);
});
test('a perfect week is 1750 XP', () => {
  for (let i = 0; i < 7; i++) { const d = addD(parse('2026-12-14'), i); S.days[key(d)] = { weight: 195, protein: 180, kcal: 2050, steps: 7000, waist: 38, q: { ...full, skill: ![1, 3, 5].includes(d.getDay()), sleep: true, bonus: true } }; }
  for (const k of ['2026-12-14', '2026-12-16', '2026-12-18']) raid(k);
  assert.equal(C.totals().xp, 1750);
});
test('quests by weekday', () => {
  const ids = k => C.quests(parse(k)).map(q => q.id);
  assert.ok(ids('2026-12-19').includes('bonus') && !ids('2026-12-19').includes('sleep'));
  assert.ok(ids('2026-12-20').includes('reckon') && !ids('2026-12-20').includes('wo'));
  assert.ok(ids('2026-12-15').includes('mk') && !ids('2026-12-15').includes('wo'));
  assert.ok(ids('2026-12-14').includes('wo'));
});
test('rotation carries across weeks and stops at the weekly goal', () => {
  assert.deepEqual(['2026-12-14', '2026-12-16', '2026-12-21', '2026-12-23', '2026-12-28'].map(raid), ['A', 'B', 'C', 'A', 'B']);
  raid('2026-12-30'); raid('2027-01-01');
  assert.equal(C.raidFor(parse('2027-01-02')), null);
  assert.equal(C.raidFor(parse('2027-01-04')).id, 'B');
});
test('rotation continues sensibly after the last raid done is deleted', () => {
  raid('2026-12-14'); raid('2026-12-16');
  S.cfg.raids.splice(1, 1);
  assert.equal(C.raidFor(parse('2026-12-18')).id, 'C');
  assert.equal(C.raidFor(parse('2026-12-16')).name, 'Raid B · The Pull-up Spire');
});
test('changing targets leaves past XP alone', () => {
  S.days['2026-12-15'] = { protein: 180, q: {} }; S.days['2026-12-21'] = { protein: 180, q: {} };
  S.cfg = C.withTargets(S.cfg, { ...C.BASE_TARGETS, pro: 200 }, '2026-12-20');
  assert.equal(C.dayXP('2026-12-15'), 30);
  assert.equal(C.dayXP('2026-12-21'), 27);
  S.cfg = C.withTargets(S.cfg, { ...C.BASE_TARGETS, pro: 190 }, '2026-12-20');
  assert.equal(S.cfg.th.length, 2);
});
test('deleting raids leaves past XP alone', () => {
  for (const k of ['2026-12-14', '2026-12-16', '2026-12-18']) raid(k);
  S.cfg.raids = [];
  assert.equal(C.totals().xp, 300);
});
test('week numbers survive daylight saving', () => {
  assert.equal(C.week(parse('2026-12-14')), 1);
  for (let w = 1; w <= 60; w++) for (const o of [0, 6]) assert.equal(C.week(addD(parse('2026-12-14'), (w - 1) * 7 + o)), w);
  assert.ok(C.isDeload(C.week(parse('2027-04-12'))));
});
test('raid is one tap: full, minimum, undo', () => {
  const R = S.cfg.raids[0], x = { q: {} }, wo = { id: 'wo' };
  C.toggleRaid(x, R); assert.equal(C.earned(wo, x), 100); assert.equal(x.wl, 'A');
  C.toggleMin(x, R); assert.equal(C.earned(wo, x), 50);
  C.toggleRaid(x, R); assert.equal(C.earned(wo, x), 0); assert.ok(!x.wl && !x.min);
  C.toggleMin(x, R); assert.equal(C.earned(wo, x), 50);
  C.toggleMin(x, R); assert.equal(C.earned(wo, x), 0);
  C.toggleRaid(x, R); C.cancelRaid(x); assert.ok(!x.q.wo && !x.wl && !x.r);
});
test('near misses never round up to full XP', () => {
  S.cfg = C.withTargets(S.cfg, { ...C.BASE_TARGETS, kLo: 1950, kHi: 2050 }, '2026-12-14');
  const xp = (f, v) => { const k = '2026-12-15'; S.days[k] = { [f]: v, q: {} }; return C.earned(C.quests(parse(k)).find(q => q.id === f), S.days[k]); };
  assert.deepEqual([1949, 1950, 1977, 2050, 2051].map(v => xp('kcal', v)), [29, 30, 30, 30, 29]);
  assert.deepEqual([179, 180].map(v => xp('protein', v)), [29, 30]);
  assert.deepEqual([6990, 7000].map(v => xp('steps', v)), [29, 30]);
});
test('saved raids with exercise lists become name + note, and old ticks keep their XP', () => {
  const c = C.cleanCfg({ ...S.cfg, raids: [{ id: 'A', name: 'Raid A', ex: [{ id: 'wu', n: 'Warm-up' }, { id: 'sq', n: 'Back squat', s: '3×8' }, { id: 'bp', n: 'Bench press' }] }] });
  assert.deepEqual(c.raids, [{ id: 'A', name: 'Raid A', note: 'Back squat · Bench press' }]);
  S.days['2026-12-14'] = C.cleanDay('2026-12-14', { q: { wo: true }, ex: { wu: true, sq: true }, wl: 'A', r: { id: 'A', name: 'Raid A', ex: [] } });
  assert.equal(C.dayXP('2026-12-14'), 100);
  assert.equal(C.raidFor(parse('2026-12-14')).note, '');
});
test('raid streak: 3 adds, 2 holds, 1 breaks, current week is never a miss', () => {
  const w = (m, n) => [0, 2, 4].slice(0, n).forEach(o => raid(key(addD(parse(m), o))));
  w('2026-12-14', 3); w('2026-12-21', 2); w('2026-12-28', 3);
  at('2027-01-05'); assert.equal(C.raidStreak().run, 2);
  w('2027-01-04', 1);
  at('2027-01-10'); assert.equal(C.raidStreak().run, 2);
  at('2027-01-11'); assert.deepEqual([C.raidStreak().run, C.raidStreak().best], [0, 2]);
});
test('daily streak forgives one miss, not two', () => {
  const on = ['2026-12-14', '2026-12-15', '2026-12-17'];
  on.forEach(k => S.days[k] = { q: { skill: true } });
  const f = k => !!(C.get(k).q || {}).skill;
  at('2026-12-17'); assert.equal(C.dailyStreak(f).run, 3);
  at('2026-12-18'); assert.equal(C.dailyStreak(f).risk, false);
  at('2026-12-19'); assert.deepEqual([C.dailyStreak(f).run, C.dailyStreak(f).risk], [3, true]);
  at('2026-12-20'); assert.equal(C.dailyStreak(f).run, 0);
});
test('home training: hidden on raid days, 15 XP on rest weekdays, 25 bonus on weekends', () => {
  const sk = k => C.quests(parse(k)).find(q => q.id === 'skill');
  assert.equal(sk('2026-12-21'), undefined);                  // Monday, scheduled raid
  assert.equal(sk('2026-12-22').xp, 15);                      // Tuesday
  assert.deepEqual([sk('2026-12-26').xp, sk('2026-12-26').tag], [25, 'Bonus']);
  raid('2026-12-22'); assert.equal(sk('2026-12-22'), undefined);   // make-up raid day
  S.days['2026-12-24'] = { q: { skill: true, wo: true }, wl: 'B' }; assert.equal(sk('2026-12-24').xp, 15);   // already ticked stays
});
test('Limber streak: weekends are bonus, raid days skipped', () => {
  const T = () => C.totals().buffs.find(b => b.id === 'limber');
  for (const k of ['2026-12-15', '2026-12-17', '2026-12-19']) S.days[k] = { q: { skill: true } };
  at('2026-12-21'); assert.equal(T().run, 3);           // Sun not done, Mon is a raid day: nothing missed
  at('2026-12-24'); assert.deepEqual([T().run, T().risk], [3, true]);   // Tue missed once: held
  at('2026-12-25'); assert.equal(T().run, 0);           // Tue and Thu missed: reset
});
test('weight achievements are kept after regaining', () => {
  for (let i = 0; i < 30; i++) S.days[key(addD(parse('2026-12-14'), i))] = { weight: i < 7 ? 195 : i < 20 ? 189 : 196, q: {} };
  assert.ok(C.totals().lost >= 5);
});
test('future days earn nothing', () => {
  at('2026-12-15'); S.days['2026-12-16'] = { weight: 190, q: {} };
  assert.equal(C.totals().xp, 0);
});
test('cleaning: prototype format accepted, junk dropped, round trip is stable', () => {
  const d = C.cleanData({ days: { '2026-12-19': { weight: '195.2', steps: 1e9, q: { m_b: 1 }, wl: 'A' }, '<img>': {}, '2026-02-31': {} }, config: { kLo: 1900, kHi: 2000, pro: 170, steps: 8000, start: '2026-12-14', deload: 6, days: [1, 9], raids: S.cfg.raids } });
  assert.deepEqual(Object.keys(d.days), ['2026-12-19']);
  assert.equal(d.days['2026-12-19'].weight, 195.2);
  assert.equal(d.days['2026-12-19'].steps, undefined);
  assert.equal(d.config.th[0].kLo, 1900); assert.deepEqual(d.config.days, [1]);
  const s = serialize(d); assert.equal(serialize(C.cleanData(JSON.parse(s))), s);
});

// ---------- connections ----------
function fakeGitHub({ priv = true, raceOnce = false } = {}) {
  const g = { file: null, sha: 0, puts: 0 };
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
  globalThis.fetch = async (url, o = {}) => {
    if (!url.includes('/contents/')) return res(200, { private: priv });
    if (o.method !== 'PUT') return g.file === null ? res(404) : res(200, { sha: String(g.sha), encoding: 'base64', content: g.file });
    const b = JSON.parse(o.body);
    if (raceOnce) { raceOnce = false; return res(409); }
    if (g.file !== null && b.sha !== String(g.sha)) return res(409);
    g.file = b.content; g.sha++; g.puts++; return res(200, {});
  };
  return g;
}
const conf = { repo: 'a/b', token: 't' };
const local = () => ({ days: S.days, config: C.cleanCfg(S.cfg) });
test('backup: pushes, skips when unchanged, restores an empty phone', async () => {
  const g = fakeGitHub({ raceOnce: true });
  S.days = { '2026-12-19': C.cleanDay('2026-12-19', { weight: 195, q: {}, u: 5 }) }; S.cfg.u = 5; S.cfg.goalW = 'café – goal';
  await sync(conf, local); await sync(conf, local);
  assert.equal(g.puts, 1);
  S.days = {}; S.cfg = C.clone(C.DEFAULT);
  const back = await sync(conf, local);
  assert.equal(back.days['2026-12-19'].weight, 195); assert.equal(back.config.goalW, 'café – goal'); assert.equal(g.puts, 1);
});
test('backup: refuses a public repo and never overwrites a damaged file', async () => {
  let g = fakeGitHub({ priv: false });
  await assert.rejects(sync(conf, local), /public/); assert.equal(g.puts, 0);
  g = fakeGitHub(); g.file = btoa('not json');
  await assert.rejects(sync(conf, local), /damaged/); assert.equal(g.puts, 0);
});
test('steps: last reading per day, ignoring the carried-in value', async () => {
  at('2026-12-19');
  const iso = (k, h) => { const d = parse(k); d.setHours(h); return d.toISOString(); };
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => [[
    { state: '9999', last_changed: iso('2026-12-17', 0) }, { state: '4000', last_changed: iso('2026-12-17', 20) },
    { state: '0', last_changed: iso('2026-12-18', 0) }, { state: 'unavailable', last_changed: iso('2026-12-18', 5) }, { state: '7342.0', last_changed: iso('2026-12-18', 22) },
    { state: '1200', last_changed: iso('2026-12-19', 9) }]] });
  assert.deepEqual(await haSteps({ url: 'https://x', entity: 'sensor.s', token: 't' }), { '2026-12-17': 4000, '2026-12-18': 7342, '2026-12-19': 1200 });
});
