// On-device storage: a tiny key/value layer over IndexedDB.
// Keys: days/<YYYY-MM-DD>, config/main, sync/github, sync/ha.
const DB = 'world-of-workouts', TABLE = 'kv';
let opening;
function open() {
  return opening ||= new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLE);
    r.onsuccess = () => {
      // iOS can drop the connection while the app is in the background; reopen on next use.
      r.result.onclose = () => { opening = null; };
      r.result.onversionchange = () => { r.result.close(); opening = null; };
      ok(r.result);
    };
    r.onerror = () => { opening = null; no(r.error); };
  });
}
async function tx(mode, fn, retry = true) {
  const db = await open();
  let t;
  try { t = db.transaction(TABLE, mode); }
  catch (e) { opening = null; if (retry) return tx(mode, fn, false); throw e; }
  return new Promise((ok, no) => {
    const out = fn(t.objectStore(TABLE));
    t.oncomplete = () => ok(out);
    t.onerror = t.onabort = () => no(t.error);
  });
}
export const put = entries => tx('readwrite', s => { for (const [k, v] of Object.entries(entries)) v == null ? s.delete(k) : s.put(v, k); });
export async function loadAll() {
  const out = {};
  await tx('readonly', s => { const c = s.openCursor(); c.onsuccess = () => { const r = c.result; if (r) { out[r.key] = r.value; r.continue(); } }; });
  return out;
}
