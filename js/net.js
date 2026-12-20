// The two optional connections: automatic backup to a private GitHub repo, and steps from Home Assistant.
// `fetch` is looked up at call time so tests can replace it.
import { cleanData, merge, key, parse, addD, today, LIMITS } from './core.js';

// ---------- GitHub backup ----------
export const BACKUP_FILE = 'world-of-workouts-backup.json';
const toB64 = s => { let b = ''; for (const c of new TextEncoder().encode(s)) b += String.fromCharCode(c); return btoa(b); };
const fromB64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
export const serialize = data => JSON.stringify({ app: 'world-of-workouts', version: 1, days: data.days, config: data.config }, null, 1);

async function gh(conf, path, opt = {}) {
  let r;
  try {
    r = await fetch('https://api.github.com/repos/' + conf.repo + path, {
      ...opt, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + conf.token }
    });
  } catch { throw new Error('Could not reach GitHub. It will try again when you are online.'); }
  return r;
}
function ghError(r) {
  if (r.status === 401) return new Error('GitHub rejected the token. It may have expired.');
  if (r.status === 403) return new Error('The token needs Contents: Read and write on this repo.');
  if (r.status === 404) return new Error('GitHub can\'t find that repo, or the token has no access to it.');
  return new Error('GitHub answered with error ' + r.status + '.');
}
export const cleanRepo = s => { const m = String(s).trim().replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/?$/, ''); return /^[\w.-]+\/[\w.-]+$/.test(m) ? m : null; };

// Pull, combine with what's on the phone, push if anything differs. Returns the combined data.
export async function sync(conf, getLocal) {
  // Checked every time: health data must never land in a repo that is, or later becomes, public.
  const info = await gh(conf, '');
  if (!info.ok) throw ghError(info);
  if ((await info.json()).private !== true) throw new Error('That repo is public. Use a private one, so your health data stays private.');
  for (let attempt = 0; ; attempt++) {
    const r = await gh(conf, '/contents/' + BACKUP_FILE);
    let sha, remote = { days: {}, config: null }, text = null;
    if (r.ok) {
      const f = await r.json();
      sha = f.sha;
      if (f.encoding !== 'base64') throw new Error('The backup file is too large to read.');
      text = fromB64(f.content);
      // An unreadable backup is an error, never something to overwrite.
      try { remote = cleanData(JSON.parse(text)); } catch { throw new Error('The backup file on GitHub is damaged. Restore an older version of it there.'); }
    } else if (r.status !== 404) throw ghError(r);
    const all = merge(getLocal(), remote), out = serialize(all);
    if (out === text) return all;
    const w = await gh(conf, '/contents/' + BACKUP_FILE, { method: 'PUT', body: JSON.stringify({ message: 'Backup ' + key(today()), content: toB64(out), sha }) });
    if (w.ok) return all;
    if ((w.status === 409 || w.status === 422) && attempt < 2) continue;   // someone else wrote first
    throw ghError(w);
  }
}

// ---------- Home Assistant steps ----------
export const cleanUrl = s => { try { const u = new URL(String(s).trim()); return u.protocol === 'https:' ? u.origin : null; } catch { return null; } };

// Last reading of each of the past few days, from a sensor that counts today's steps.
export async function haSteps(conf, back = 2) {
  const t = today(), from = addD(t, -back), end = addD(t, 1);
  const url = conf.url + '/api/history/period/' + encodeURIComponent(from.toISOString())
    + '?end_time=' + encodeURIComponent(end.toISOString()) + '&filter_entity_id=' + encodeURIComponent(conf.entity) + '&minimal_response&no_attributes';
  let r;
  try { r = await fetch(url, { cache: 'no-store', headers: { Authorization: 'Bearer ' + conf.token } }); }
  catch { throw new Error('Could not reach Home Assistant. Check the address and that it allows this app (cors_allowed_origins).'); }
  if (r.status === 401) throw new Error('Home Assistant rejected the token.');
  if (!r.ok) throw new Error('Home Assistant answered with error ' + r.status + '.');
  const rows = (await r.json())[0] || [];
  if (!rows.length) throw new Error('No history for ' + conf.entity + '. Check the sensor name.');
  const out = {};
  for (const e of rows) {
    const at = new Date(e.last_changed || e.last_updated), v = e.state === '' ? NaN : Number(e.state);
    // Home Assistant opens with the value carried in from before the period; that belongs to an earlier day.
    if (!(at > addD(from, 0)) || !Number.isFinite(v) || v < 0 || v > LIMITS.steps[1]) continue;
    out[key(at)] = Math.round(v);
  }
  return out;
}
