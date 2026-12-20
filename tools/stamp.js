// Writes a hash of every cached file into sw.js, so phones notice a new version.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const sw = readFileSync('sw.js', 'utf8');
const files = [...sw.match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1] === './' ? 'index.html' : m[1]);
const h = createHash('sha256').update(sw.replace(/const VERSION = '.*?'/, ''));
for (const f of files) h.update(f).update(readFileSync(f));
const v = h.digest('hex').slice(0, 10);
writeFileSync('sw.js', sw.replace(/const VERSION = '.*?'/, `const VERSION = '${v}'`));
console.log('version', v);
