// Screens and events. Rules live in core.js, storage in store.js, connections in net.js.
import * as C from './core.js';
import * as store from './store.js';
import * as net from './net.js';

const { S, key, parse, addD, monday, today, get, week, isDeload, targets, DOW, MON, MEALS, TARGET_KEYS } = C;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Math.round(n).toLocaleString('en-US');
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

let cur = today(), lastToday = key(cur), draft = null, ready = false;
const link = { gh: null, ha: null };   // saved connections; they hold tokens, so they never go into a backup

// ---------- saving ----------
const note = m => { $('#savenote').textContent = m; };
async function persist(entries) {
  try { await store.put(entries); note(''); return true; }
  catch { note('Could not save your last change on this phone. Try it again in a moment.'); return false; }
}
function edit(fn, k = key(cur)) {
  if (!ready || k > key(today())) return;
  const x = C.clone(get(k)); x.k = k; x.q = x.q || {};
  fn(x); x.u = Date.now();
  S.days[k] = x;
  render(); celebrate();
  persist({ ['days/' + k]: x }); queueSync();
}

// ---------- header ----------
function header(T) {
  const L = C.lvlOf(T.xp), a = C.need(L), b = C.need(L + 1), pct = ((T.xp - a) / (b - a) * 100).toFixed(1) + '%';
  $('#lvl').textContent = L; $('#rank').textContent = C.rankOf(L);
  $('#xpfill').style.width = $('#mini').style.width = pct;
  $('#xpbar').setAttribute('aria-valuenow', T.xp - a); $('#xpbar').setAttribute('aria-valuemax', b - a);
  $('#xpt').textContent = fmt(T.xp - a) + ' / ' + fmt(b - a) + ' XP to level ' + (L + 1);
  $('#stStreak').textContent = T.raid.run;
  $('#stWeek').textContent = T.raid.week + '/' + T.raid.goal;
  const av = C.avgWeight(today()); $('#stAvg').textContent = av ? av.toFixed(1) : '–';
}

// ---------- quest cards ----------
function cardNum(qq, x) {
  const val = x[qq.num.k], v = +val, e = C.earned(qq, x), f = e >= qq.xp, part = e > 0 && !f;
  const fb = qq.fb && v > 0 ? `<em>${esc(qq.fb(v))}</em>` : '';
  const meter = qq.fb ? `<div class="meter"><i style="width:${Math.round(e / qq.xp * 100)}%"></i></div>` : '';
  const auto = qq.id === 'steps' && link.ha ? ' Fills in from Home Assistant; type a number to override it.' : '';
  return `<div class="q ${f ? 'done' : part ? 'part' : ''}"><div class="seal" aria-hidden="true">${f ? '✓' : part ? '½' : '!'}</div>
  <div class="qt">${esc(qq.t)}</div><div class="xp">${e}/${qq.xp} XP</div>
  <div class="qd">${esc(qq.d + auto)}</div>
  <div class="fld"><input type="number" inputmode="decimal" step="${qq.num.step}" min="0" data-f="${qq.num.k}" value="${esc(val)}" aria-label="${esc(qq.t)}"> ${esc(qq.num.lab)} ${fb}</div>${meter}</div>`;
}
function cardChain(x) {
  const q = x.q || {}, e = C.earned({ id: 'chain' }, x), f = C.chainDone(x), nx = MEALS.find(([m]) => !q[m]);
  const step = MEALS.filter(([m]) => q[m]).length;
  return `<div class="q ${f ? 'done' : step ? 'part' : ''}"><div class="seal" aria-hidden="true">${f ? '✓' : step + '/4'}</div>
  <div class="qt">Quest chain: The Day's Ledger</div><div class="xp">${e}/60 XP</div>
  <div class="qd">Log each meal in MyFitnessPal as you eat it. 10 XP per step, plus 20 bonus XP for finishing the chain.</div>
  <ul class="obj">${MEALS.map(([m, n, s], i) => `<li><label class="${nx && nx[0] === m ? 'nx' : ''}"><input type="checkbox" data-q="${m}" ${q[m] ? 'checked' : ''}><span class="${q[m] ? 'on' : ''}">${i + 1}. ${esc(n)}${s ? `<small>${esc(s)}</small>` : ''}</span><span class="sx">+10</span></label></li>`).join('')}
  <li><label style="cursor:default"><span>${f ? '✓' : '🔒'}</span><span class="${f ? 'on' : ''}">Chain complete<small>Every meal logged today</small></span><span class="sx">+20</span></label></li></ul></div>`;
}
function cardRaid(qq, x, d) {
  const R = qq.raid, e = x.ex || {}, done = C.woDone(x), all = R.ex.every(o => e[o.id]);
  return `<div class="q ${done ? 'done' : ''}"><button class="seal" data-wo="toggle" aria-label="Mark raid complete" aria-pressed="${done}">${done ? '✓' : '!'}</button>
  <div class="qt">${esc(R.name)} <span class="tag ${qq.sched ? '' : 'alt'}">${qq.sched ? 'Scheduled' : 'Make-up'}</span></div><div class="xp">+${x.min ? 50 : 100} XP</div>
  <div class="qd">About 45 min. Log weights and reps in Strong; tick each exercise here.${isDeload(week(d)) ? ' Deload week: 2 sets each.' : ''}</div>
  <ul class="obj">${R.ex.map(o => `<li><label><input type="checkbox" data-ex="${esc(o.id)}" ${e[o.id] ? 'checked' : ''}><span class="${e[o.id] ? 'on' : ''}">${esc(o.n)}<small>${esc(o.s)}</small></span><span></span></label></li>`).join('')}</ul>
  <div class="acts">${done && all ? '' : `<button class="pb alt" data-wo="min" aria-pressed="${!!x.min}">Minimum session (half XP)</button>`}${!qq.sched && !done ? '<button class="pb alt" data-wo="cancel">Not today</button>' : ''}</div></div>`;
}
function cardTap(qq, x) {
  const f = C.earned(qq, x) > 0;
  return `<div class="q ${f ? 'done' : ''}"><button class="seal" data-q="${qq.id}" aria-pressed="${f}" aria-label="Complete: ${esc(qq.t)}">${f ? '✓' : '!'}</button>
  <div class="qt">${esc(qq.t)}${qq.tag ? ` <span class="tag alt">${esc(qq.tag)}</span>` : ''}</div><div class="xp">+${qq.xp} XP</div>
  <div class="qd">${esc(qq.d)}</div></div>`;
}
const cardMakeup = qq => `<div class="mk"><span>No raid scheduled today. Behind this week? <b>${esc(qq.raid.name)}</b> is next.</span><button class="pb" data-wo="start">Start make-up raid</button></div>`;

// Only cards that changed are replaced, so the field you just tapped keeps the keyboard open.
let shown = new Map(), shownDay = '';
const handle = el => { for (const a of ['data-f', 'data-q', 'data-ex', 'data-wo']) if (el.hasAttribute(a)) return `[${a}="${CSS.escape(el.getAttribute(a))}"]`; return null; };
function paint(cards, day) {
  const list = $('#qlist'), same = day === shownDay && cards.length === shown.size && cards.every(([id]) => shown.has(id));
  if (!same) {
    list.innerHTML = cards.map(([id, html]) => `<div class="slot" data-slot="${id}">${html}</div>`).join('');
  } else for (const [id, html] of cards) {
    if (shown.get(id) === html) continue;
    const slot = list.querySelector(`[data-slot="${id}"]`), f = document.activeElement;
    const back = slot.contains(f) ? handle(f) : null;
    slot.innerHTML = html;
    if (back) slot.querySelector(back)?.focus({ preventScroll: true });
  }
  shown = new Map(cards); shownDay = day;
}

function renderQuests(T) {
  const d = cur, k = key(d), x = get(k), diff = C.daysBetween(today(), d), future = diff > 0;
  const near = { 0: 'Today', '-1': 'Yesterday', 1: 'Tomorrow' }[diff];
  $('#dayname').textContent = (near || DOW[d.getDay()].slice(0, 3)) + ' · ' + (near ? DOW[d.getDay()].slice(0, 3) + ', ' : '') + MON[d.getMonth()] + ' ' + d.getDate();
  $('#todayBtn').hidden = diff === 0;
  const w = week(d), dl = S.cfg.deload;
  let b = w < 1 ? '<b>Before week 1.</b> Every quest still counts.' : isDeload(w) ? `<b>Week ${w} · Deload.</b> Same weights, 2 sets per exercise.` : `<b>Week ${w}.</b>${dl > 0 ? ' Next deload is week ' + Math.ceil(w / dl) * dl + '.' : ''}`;
  b += future ? ' This is a preview. You can complete these quests when the day comes.' : ` XP this day: <b>${C.dayXP(k)}</b>`;
  $('#banner').innerHTML = `<div class="banner">${b}</div>`;
  $('#buffs').hidden = diff !== 0;
  $('#buffs').innerHTML = T.buffs.map(f => `<div class="buff ${f.today ? 'on' : f.risk ? 'risk' : ''}"><b>${f.n}</b>${plural(f.run, 'day')}${f.risk ? '<br>Do it today to keep it' : ''}</div>`).join('');
  paint(C.quests(d).map(qq => [qq.id, qq.id === 'mk' ? cardMakeup(qq) : qq.id === 'wo' ? cardRaid(qq, x, d) : qq.id === 'chain' ? cardChain(x) : qq.num ? cardNum(qq, x) : cardTap(qq, x)]), k);
  $('#qlist').inert = future; $('#qlist').classList.toggle('qlist-locked', future);
}

// ---------- progress ----------
const dayLabel = d => DOW[d.getDay()].slice(0, 3) + ' ' + MON[d.getMonth()] + ' ' + d.getDate();
const weighed = () => Object.keys(S.days).filter(k => +S.days[k].weight > 0).sort();
function renderProgress(T) {
  const cells = [['Level', C.lvlOf(T.xp)], ['Total XP', fmt(T.xp)], ['Raids done', T.wo], ['Best raid streak', plural(T.raid.best, 'wk')], ['Meal chains done', T.meals], ['Latest waist', T.waist ? T.waist + '"' : '–']];
  $('#sheet').innerHTML = cells.map(([a, b]) => `<div><b>${esc(b)}</b>${esc(a)}</div>`).join('');
  $('#streaks').innerHTML = '<thead><tr><th>Streak</th><th>Now</th><th>Best</th></tr></thead><tbody>' +
    [['Raids, weekly goal', plural(T.raid.run, 'week'), plural(T.raid.best, 'week')], ...T.buffs.map(f => [f.n + ', ' + f.what, plural(f.run, 'day'), plural(f.best, 'day')])]
      .map(r => '<tr>' + r.map(c => `<td>${esc(c)}</td>`).join('') + '</tr>').join('') + '</tbody>';
  $('#ach').innerHTML = C.achievements(T).map(([n, dsc, g]) => `<div class="a ${g ? 'got' : ''}"><b>${g ? '★ ' : ''}${esc(n)}</b>${esc(dsc)}</div>`).join('');
  const wk = weighed().reverse();
  $('#wlog').innerHTML = '<thead><tr><th>Date</th><th>Weight</th><th>Change</th><th>7-day avg</th></tr></thead><tbody>' + (wk.map((k, i) => {
    const d = parse(k), w = +S.days[k].weight, p = wk[i + 1] ? +S.days[wk[i + 1]].weight : null, c = p ? w - p : null, a = C.avgWeight(d);
    return `<tr><td>${dayLabel(d)}</td><td>${w.toFixed(1)}</td><td class="${c == null ? '' : c < 0 ? 'dn' : c > 0 ? 'up' : ''}">${c == null ? '–' : (c > 0 ? '+' : '') + c.toFixed(1)}</td><td>${a ? a.toFixed(1) : '–'}</td></tr>`;
  }).join('') || '<tr><td colspan="4">No weigh-ins yet.</td></tr>') + '</tbody>';
  const first = Object.keys(S.days).sort()[0], rows = [];
  if (first) for (let m = monday(today()); m >= monday(parse(first)) && rows.length < 12; m = addD(m, -7)) {
    let ml = 0, st = 0, sc = 0, wa = null, xp = 0;
    for (let i = 0; i < 7; i++) { const kk = key(addD(m, i)), x = get(kk); if (C.chainDone(x)) ml++; if (+x.steps > 0) { st += +x.steps; sc++; } if (+x.waist > 0) wa = +x.waist; xp += C.dayXP(kk); }
    const av = C.weekAvg(m);
    rows.push(`<tr><td>${MON[m.getMonth()]} ${m.getDate()}</td><td>${av ? av.toFixed(1) : '–'}</td><td>${C.raidsInWeek(m)}/${C.weekGoal(m)}</td><td>${ml}/7</td><td>${sc ? fmt(st / sc) : '–'}</td><td>${wa ? wa + '"' : '–'}</td><td>${fmt(xp)}</td></tr>`);
  }
  $('#weeks').innerHTML = '<thead><tr><th>Week of</th><th>Avg lb</th><th>Raids</th><th>Meal chains</th><th>Avg steps</th><th>Waist</th><th>XP</th></tr></thead><tbody>' + (rows.join('') || '<tr><td colspan="7">No entries yet.</td></tr>') + '</tbody>';
  drawChart();
}
function drawChart() {
  const svg = $('#chart'); if ($('#v-progress').hidden) return;
  const W = svg.clientWidth || 600, H = 220, p = { l: 40, r: 10, t: 10, b: 24 };
  const pts = weighed().map(k => ({ d: parse(k), w: +S.days[k].weight }));
  if (pts.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#bfa98c" font-size="15">Weigh in a few mornings to see the trend.</text>`; return; }
  const d0 = pts[0].d, d1 = pts[pts.length - 1].d, span = Math.max(1, C.daysBetween(d0, d1));
  const ws = pts.map(q => q.w), lo = Math.floor(Math.min(...ws) - 1), hi = Math.ceil(Math.max(...ws) + 1);
  const X = d => p.l + C.daysBetween(d0, d) / span * (W - p.l - p.r), Y = w => p.t + (hi - w) / (hi - lo) * (H - p.t - p.b);
  let g = '';
  for (let i = 0; i <= 3; i++) { const v = lo + (hi - lo) * i / 3, y = Y(v); g += `<line x1="${p.l}" x2="${W - p.r}" y1="${y}" y2="${y}" stroke="#4b2b30"/><text x="${p.l - 6}" y="${y + 4}" text-anchor="end" fill="#bfa98c" font-size="12">${v.toFixed(0)}</text>`; }
  g += `<text x="${p.l}" y="${H - 6}" fill="#bfa98c" font-size="12">${MON[d0.getMonth()]} ${d0.getDate()}</text><text x="${W - p.r}" y="${H - 6}" text-anchor="end" fill="#bfa98c" font-size="12">${MON[d1.getMonth()]} ${d1.getDate()}</text>`;
  g += pts.map(q => `<circle cx="${X(q.d)}" cy="${Y(q.w)}" r="3" fill="#bfa98c" opacity=".7"/>`).join('');
  g += `<polyline points="${pts.map(q => X(q.d) + ',' + Y(C.avgWeight(q.d))).join(' ')}" fill="none" stroke="#f0b429" stroke-width="3" stroke-linejoin="round"/>`;
  svg.innerHTML = g;
}
new ResizeObserver(drawChart).observe($('#chart'));

// ---------- spellbook ----------
function renderBook() {
  const t = targets(key(today()));
  $('#bookMac').innerHTML = [[fmt(t.kLo) + '–' + fmt(t.kHi), 'kcal / day'], [t.pro + ' g', 'protein'], ['60–70 g', 'fat'], ['30 g+', 'fiber'], [fmt(t.steps), 'steps / day']].map(([a, b]) => `<div><b>${esc(a)}</b>${esc(b)}</div>`).join('');
  $('#bookGoal').textContent = S.cfg.goalW ? ' toward ' + S.cfg.goalW : '';
  $('#raidref').innerHTML = S.cfg.raids.map(R => `<p><b>${esc(R.name)}</b>: ${R.ex.map(e => esc(e.n) + ' ' + esc(e.s)).join(' · ')}</p>`).join('') + '<p>Raid days: ' + ([1, 2, 3, 4, 5, 6, 0].filter(i => S.cfg.days.includes(i)).map(i => DOW[i].slice(0, 3)).join(', ') || 'none set') + '.</p>';
}

// ---------- forge ----------
const NUMS = { kLo: '#f-kLo', kHi: '#f-kHi', pro: '#f-pro', steps: '#f-steps', goal: '#f-goal' };
const forgeMsg = m => { $('#fMsg').textContent = m; };
function renderForge() {
  if (!draft) draft = { ...C.clone(S.cfg), ...C.clone(targets(key(today()))) };
  for (const f in NUMS) $(NUMS[f]).value = draft[f];
  $('#f-start').value = draft.start; $('#f-dl').value = draft.deload; $('#f-goalW').value = draft.goalW;
  $('#f-days').innerHTML = [1, 2, 3, 4, 5, 6, 0].map(i => `<button data-dow="${i}" aria-pressed="${draft.days.includes(i)}">${DOW[i].slice(0, 3)}</button>`).join('');
  $('#f-raids').innerHTML = draft.raids.map((R, ri) => `<div class="raid">
  <div class="rh"><b>${ri + 1}</b><input class="rn" data-rn="${ri}" value="${esc(R.name)}" aria-label="Raid name">
   <button class="sb" data-rmv="${ri}:-1" aria-label="Move raid up">↑</button><button class="sb" data-rmv="${ri}:1" aria-label="Move raid down">↓</button><button class="sb" data-rdel="${ri}" aria-label="Delete raid">✕</button></div>
  ${R.ex.map((o, ei) => `<div class="ex"><input data-en="${ri}:${ei}" value="${esc(o.n)}" placeholder="Exercise" aria-label="Exercise name"><input data-es="${ri}:${ei}" value="${esc(o.s)}" placeholder="Sets × reps" aria-label="Sets and reps"><div class="sm"><button class="sb" data-emv="${ri}:${ei}:-1" aria-label="Move up">↑</button><button class="sb" data-emv="${ri}:${ei}:1" aria-label="Move down">↓</button><button class="sb" data-edel="${ri}:${ei}" aria-label="Remove exercise">✕</button></div></div>`).join('')}
  <button class="gb" data-eadd="${ri}">+ Add exercise</button></div>`).join('') || '<p class="note">No raids. Add one below.</p>';
}
function readForge() {
  if (!draft) return;
  for (const f in NUMS) { const v = Math.round(+$(NUMS[f]).value); if (v > 0) draft[f] = v; }
  draft.goal = Math.min(7, draft.goal);
  draft.deload = Math.max(0, Math.round(+$('#f-dl').value) || 0);
  if ($('#f-start').value) draft.start = $('#f-start').value;
  draft.goalW = $('#f-goalW').value.trim();
  const at = s => s.split(':').map(Number);
  document.querySelectorAll('[data-rn]').forEach(i => { draft.raids[+i.dataset.rn].name = i.value.trim() || 'Unnamed raid'; });
  document.querySelectorAll('[data-en]').forEach(i => { const [r, e] = at(i.dataset.en); draft.raids[r].ex[e].n = i.value.trim(); });
  document.querySelectorAll('[data-es]').forEach(i => { const [r, e] = at(i.dataset.es); draft.raids[r].ex[e].s = i.value.trim(); });
}
const mv = (a, i, dir) => { const j = i + dir; if (j >= 0 && j < a.length) [a[i], a[j]] = [a[j], a[i]]; };
$('#v-forge').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !draft) return;
  const ds = b.dataset;
  if (!(ds.dow != null || ds.rmv || ds.rdel != null || ds.emv || ds.edel || ds.eadd != null || b.id === 'addRaid')) return;
  readForge();
  const at = s => s.split(':').map(Number);
  if (ds.dow != null) { const i = +ds.dow; draft.days = draft.days.includes(i) ? draft.days.filter(x => x !== i) : draft.days.concat(i); }
  else if (ds.rmv) { const [r, d] = at(ds.rmv); mv(draft.raids, r, d); }
  else if (ds.rdel != null) draft.raids.splice(+ds.rdel, 1);
  else if (ds.emv) { const [r, i, d] = at(ds.emv); mv(draft.raids[r].ex, i, d); }
  else if (ds.edel) { const [r, i] = at(ds.edel); draft.raids[r].ex.splice(i, 1); }
  else if (ds.eadd != null) draft.raids[+ds.eadd].ex.push({ id: C.uid(), n: '', s: '' });
  else draft.raids.push({ id: C.uid(), name: 'Raid ' + String.fromCharCode(65 + draft.raids.length % 26), ex: [{ id: 'wu', n: 'Warm-up', s: 'Ankle mobility + 2 wall walks' }] });
  forgeMsg('Unsaved changes'); renderForge();
});
$('#v-forge').addEventListener('input', e => { if (!e.target.closest('.conn')) forgeMsg('Unsaved changes'); });
$('#fSave').onclick = async () => {
  if (!ready) return;
  readForge();
  if (draft.kHi < draft.kLo) { forgeMsg('Calories, high must be at least calories, low.'); return; }
  draft.raids.forEach(R => { R.ex = R.ex.filter(o => o.n); });
  if (draft.raids.some(R => !R.ex.length)) { forgeMsg('Every raid needs at least one exercise.'); renderForge(); return; }
  const { start, deload, days, goalW, raids, th } = draft, t = {};
  for (const f of TARGET_KEYS) t[f] = draft[f];
  S.cfg = { ...C.withTargets({ start, deload, days, goalW, raids, th }, t, key(today())), u: Date.now() };
  draft = null; renderForge(); render(); renderBook();
  forgeMsg(await persist({ 'config/main': S.cfg }) ? 'Saved.' : 'Could not save just now. Try again in a moment.');
  queueSync();
};
$('#fReset').onclick = () => { draft = null; renderForge(); forgeMsg('Changes discarded.'); };

// ---------- backup file ----------
const snapshot = () => ({ days: S.days, config: S.cfg });
const fileMsg = (m, bad) => { const e = $('#fileMsg'); e.textContent = m; e.className = 'status ' + (bad ? 'bad' : 'good'); };
$('#exp').onclick = async () => {
  const name = 'world-of-workouts-' + key(today()) + '.json', f = new File([net.serialize(snapshot())], name, { type: 'application/json' });
  try {
    // The share sheet is the reliable way to save a file from a Home Screen app.
    if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); fileMsg('Exported.'); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 6e4); fileMsg('Exported.');
};
$('#imp').onclick = () => $('#impFile').click();
$('#impFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let data; try { data = C.cleanData(JSON.parse(await f.text())); } catch { fileMsg('That file isn\'t a backup this app can read.', true); return; }
  const n = Object.keys(data.days).length;
  if (!n && !data.config) { fileMsg('That file has no days or settings in it.', true); return; }
  if (!confirm(`Import ${plural(n, 'day')}${data.config ? ' and your settings' : ''}? Matching days on this phone will be replaced.`)) return;
  const now = Date.now();
  for (const k in data.days) data.days[k].u = now;
  if (data.config) data.config.u = now;
  if (await adopt({ days: { ...S.days, ...data.days }, config: data.config || S.cfg })) fileMsg('Imported ' + plural(n, 'day') + '.');
  else fileMsg('Could not save the import on this phone.', true);
  queueSync();
};
// Take in a combined set of days and settings, saving only what changed.
async function adopt(all) {
  const put = {};
  for (const k in all.days) if (all.days[k] !== S.days[k]) put['days/' + k] = all.days[k];
  if (all.config && all.config !== S.cfg) put['config/main'] = all.config;
  if (!Object.keys(put).length) return true;
  S.days = all.days; if (all.config) S.cfg = all.config;
  if (put['config/main']) { draft = null; renderForge(); }
  render(); renderBook(); resetCelebrate();
  return persist(put);
}

// ---------- automatic backup ----------
let syncTimer, syncing = null, again = false;
function queueSync() { if (link.gh) { clearTimeout(syncTimer); syncTimer = setTimeout(runSync, 5000); } }
function runSync() {
  clearTimeout(syncTimer);
  if (!link.gh) return Promise.resolve();
  if (syncing) { again = true; return syncing; }
  const conf = link.gh;
  return syncing = (async () => {
    try {
      const got = await net.sync(conf, snapshot);
      if (link.gh !== conf) return;
      // Edits made while that was running are newer, so merge once more before taking it in.
      await adopt(C.merge(snapshot(), got));
      conf.at = Date.now(); conf.err = '';
    } catch (e) { conf.err = e.message; }
    if (link.gh === conf) { persist({ 'sync/github': conf }); ghStatus(); }
  })().finally(() => { syncing = null; if (again) { again = false; queueSync(); } });
}
const when = t => new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function setStatus(id, c, ok) {
  const e = $(id); if (!e) return;
  e.className = 'status ' + (c.err ? 'bad' : 'good');
  e.textContent = c.err || (c.at ? ok + ' ' + when(c.at) + '.' : 'Connecting…');
}
const ghStatus = () => setStatus('#ghMsg', link.gh || {}, 'Last backed up');
const haStatus = () => setStatus('#haMsg', link.ha || {}, 'Last updated');
function renderConnections() {
  $('#ghBox').innerHTML = link.gh ? `<p class="note" style="margin:0">Backing up to <code>${esc(link.gh.repo)}</code> a few seconds after each change.</p><p class="status" id="ghMsg" role="status"></p>
   <div class="acts"><button class="pb" data-c="ghNow">Back up now</button><button class="pb alt" data-c="ghOff">Disconnect</button></div>`
    : `<p class="note" style="margin:0">Keeps a copy in a private GitHub repo. On a new phone, connect to the same repo and everything comes back.</p>
   <details><summary>How to set it up</summary><ol>
    <li>On GitHub, <a href="https://github.com/new" target="_blank" rel="noopener">create a new repo</a>, set to <b>Private</b>.</li>
    <li>Create a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a>. Under Repository access, choose <b>Only select repositories</b> and pick that repo.</li>
    <li>Under Permissions, set <b>Contents</b> to <b>Read and write</b>. Choose a long expiration.</li>
    <li>Copy the token and paste it here.</li></ol></details>
   <label class="lab">Private repo<input id="ghRepo" placeholder="you/workouts-data" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"></label>
   <label class="lab">Token<input id="ghTok" type="password" autocomplete="off"></label>
   <p class="status" id="ghMsg" role="status"></p><div class="acts"><button class="pb" data-c="ghOn">Connect backup</button></div>`;
  $('#haBox').innerHTML = link.ha ? `<p class="note" style="margin:0">Reading <code>${esc(link.ha.entity)}</code> whenever the app is open. Also fills in the last two days.</p><p class="status" id="haMsg" role="status"></p>
   <div class="acts"><button class="pb" data-c="haNow">Update steps now</button><button class="pb alt" data-c="haOff">Disconnect</button></div>`
    : `<p class="note" style="margin:0">Fills in the steps quest from your own sensor. The sensor should count today's steps and reset at midnight.</p>
   <details><summary>How to set it up</summary><ol>
    <li>Home Assistant needs an <b>https://</b> address your phone can reach. A plain http:// address won't work.</li>
    <li>Add this to <code>configuration.yaml</code>, inside your existing <code>http:</code> section if you have one, then restart Home Assistant:<br><code>http:<br>&nbsp;&nbsp;cors_allowed_origins:<br>&nbsp;&nbsp;&nbsp;&nbsp;- ${esc(location.origin)}</code></li>
    <li>In your Home Assistant profile, open <b>Security</b> and create a long-lived access token. It can do anything that user can, so a separate non-admin user is safer.</li></ol></details>
   <label class="lab">Home Assistant address<input id="haUrl" type="url" inputmode="url" placeholder="https://" autocapitalize="off" autocomplete="off"></label>
   <label class="lab">Steps sensor<input id="haEnt" placeholder="sensor.daily_steps" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"></label>
   <label class="lab">Access token<input id="haTok" type="password" autocomplete="off"></label>
   <p class="status" id="haMsg" role="status"></p><div class="acts"><button class="pb" data-c="haOn">Connect steps</button></div>`;
  if (link.gh) ghStatus(); if (link.ha) haStatus();
}
const formErr = (id, m) => { const e = $(id); e.className = 'status bad'; e.textContent = m; };
const ACTIONS = {
  async ghOn() {
    const repo = net.cleanRepo($('#ghRepo').value), token = $('#ghTok').value.trim();
    if (!repo) return formErr('#ghMsg', 'Enter the repo as owner/name.');
    if (!token) return formErr('#ghMsg', 'Paste the token.');
    link.gh = { repo, token }; await runSync();
    if (link.gh?.err && !link.gh.at) { const m = link.gh.err; link.gh = null; await persist({ 'sync/github': null }); return formErr('#ghMsg', m); }
    renderConnections();
  },
  ghNow: () => runSync(),
  async ghOff() { if (!confirm('Stop automatic backups? The copy on GitHub stays there.')) return; link.gh = null; await persist({ 'sync/github': null }); renderConnections(); },
  async haOn() {
    const url = net.cleanUrl($('#haUrl').value), entity = $('#haEnt').value.trim(), token = $('#haTok').value.trim();
    if (!url) return formErr('#haMsg', 'Enter an address that starts with https://');
    if (!/^[a-z_]+\.[a-z0-9_]+$/.test(entity)) return formErr('#haMsg', 'Enter the sensor as it appears in Home Assistant, like sensor.daily_steps.');
    if (!token) return formErr('#haMsg', 'Paste the access token.');
    link.ha = { url, entity, token }; await pullSteps();
    if (link.ha?.err && !link.ha.at) { const m = link.ha.err; link.ha = null; await persist({ 'sync/ha': null }); return formErr('#haMsg', m); }
    renderConnections(); render();
  },
  haNow: () => pullSteps(),
  async haOff() { if (!confirm('Stop filling in steps from Home Assistant?')) return; link.ha = null; await persist({ 'sync/ha': null }); renderConnections(); render(); }
};
document.querySelector('#v-forge').addEventListener('click', async e => {
  const b = e.target.closest('[data-c]'); if (!b) return;
  b.disabled = true; try { await ACTIONS[b.dataset.c](); } finally { b.disabled = false; }
});

// ---------- steps ----------
let pulling = false;
async function pullSteps() {
  const conf = link.ha; if (!conf || pulling) return;
  pulling = true;
  try {
    const got = await net.haSteps(conf);
    if (link.ha !== conf) return;
    // A number typed by hand (sm) always wins.
    for (const k in got) if (got[k] > 0 && !get(k).sm && get(k).steps !== got[k]) edit(x => { x.steps = got[k]; }, k);
    conf.at = Date.now(); conf.err = '';
  } catch (e) { conf.err = e.message; }
  finally { pulling = false; }
  if (link.ha === conf) { persist({ 'sync/ha': conf }); haStatus(); }
}

// ---------- events ----------
function render() { if (!ready) return; const T = C.totals(); header(T); renderQuests(T); renderProgress(T); }
let lastLvl = null, lastAch = null;
function resetCelebrate() { lastLvl = null; celebrate(); }
function celebrate() {
  const T = C.totals(), L = C.lvlOf(T.xp), A = C.achievements(T).filter(a => a[2]).map(a => a[0]);
  if (lastLvl != null) {
    const fresh = A.filter(a => !lastAch.includes(a)), msg = [];
    if (L > lastLvl) msg.push('Level up! You are now level ' + L + ' · ' + C.rankOf(L));
    if (fresh.length) msg.push('Achievement unlocked: ' + fresh.join(', '));
    if (msg.length) toast(msg.join(' · '));
  }
  lastLvl = L; lastAch = A;
}
let tt; function toast(m) { const e = $('#toast'); e.textContent = m; requestAnimationFrame(() => e.classList.add('show')); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('show'), 3500); }

$('#qlist').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.dataset.q, wo = b.dataset.wo;
  if (id) edit(x => { x.q[id] = !x.q[id]; });
  else if (wo === 'start') edit(x => { x.mk = true; });
  else if (wo === 'cancel') edit(C.cancelRaid);
  else if (wo) { const R = C.raidFor(cur); if (R) edit(x => (wo === 'min' ? C.toggleMin : C.toggleRaid)(x, R)); }
});
$('#qlist').addEventListener('change', e => {
  const t = e.target, { q, ex, f } = t.dataset;
  if (q) edit(x => { x.q[q] = t.checked; });
  else if (ex) { const R = C.raidFor(cur); if (R) edit(x => C.tickExercise(x, R, ex, t.checked)); }
  else if (f) {
    const v = t.value === '' ? null : Math.round(+t.value * 10) / 10, [lo, hi] = C.LIMITS[f];
    if (v != null && !(v >= lo && v <= hi)) { t.value = get(key(cur))[f] ?? ''; toast(`Enter a number from ${fmt(lo)} to ${fmt(hi)}.`); return; }
    edit(x => { if (v == null) delete x[f]; else x[f] = v; if (f === 'steps') { if (v == null) delete x.sm; else x.sm = true; } });
  }
});
$('#qlist').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.f) e.target.blur(); });
const go = d => { document.activeElement?.blur?.(); cur = d; render(); };
$('#prev').onclick = () => go(addD(cur, -1));
$('#next').onclick = () => go(addD(cur, 1));
$('#todayBtn').onclick = () => go(today());
document.querySelectorAll('nav button').forEach(b => {
  b.onclick = () => {
    if (!$('#v-forge').hidden) readForge();
    document.querySelectorAll('nav button').forEach(o => o.setAttribute('aria-selected', o === b));
    for (const v of ['quests', 'progress', 'forge', 'book']) $('#v-' + v).hidden = v !== b.dataset.v;
    if (b.dataset.v === 'progress') drawChart();
    if (b.dataset.v === 'forge') renderForge();
    const top = document.querySelector('.bar').previousElementSibling.offsetHeight;
    if (scrollY > top) scrollTo(0, top - parseFloat(getComputedStyle(document.querySelector('.bar')).top || 0));
  };
});

// iPhones keep the app frozen in the background, so on return move to the new day and catch up.
function rollover() {
  const t = key(today());
  if (t === lastToday) return;
  if (key(cur) === lastToday) cur = today();
  lastToday = t; render(); renderBook();
}
let reg;
function wake() { rollover(); runSync(); pullSteps(); reg?.update().catch(() => {}); }
document.addEventListener('visibilitychange', () => {
  if (!ready) return;
  if (document.visibilityState === 'visible') wake();
  else { if (document.activeElement?.dataset?.f) document.activeElement.blur(); if (link.gh) runSync(); }
});
addEventListener('online', () => ready && wake());
setInterval(() => { if (ready && document.visibilityState === 'visible') { rollover(); pullSteps(); } }, 5 * 6e4);

// ---------- start ----------
function installHint() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (ios && !app) $('#install').innerHTML = '<div class="banner"><b>Install this first.</b> In Safari, tap Share, then Add to Home Screen, and open it from there. The installed app keeps its own data, so anything you log here won\'t carry over.</div>';
}
(async () => {
  installHint();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => { reg = r; }).catch(() => {});
  let all;
  try { all = await store.loadAll(); }
  catch { $('#qlist').innerHTML = '<div class="loading">Could not open your saved data. Close the app and open it again.</div>'; return; }
  for (const k in all) if (k.startsWith('days/')) { const x = C.cleanDay(k.slice(5), all[k]); if (x) S.days[k.slice(5)] = x; }
  S.cfg = C.cleanCfg(all['config/main']) || S.cfg;
  link.gh = all['sync/github'] || null; link.ha = all['sync/ha'] || null;
  ready = true;
  render(); renderBook(); renderConnections(); celebrate();
  navigator.storage?.persist?.().catch(() => {});
  runSync(); pullSteps();
})();
