// Rebuilds sw.js so phones pick up new files. Run after every change: node tools/pack.mjs
import fs from 'fs'; import path from 'path'; import crypto from 'crypto'; const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..'), out = []; const walk = d => { for (const f of fs.readdirSync(path.join(root, d))) { const p = path.join(d, f), s = fs.statSync(path.join(root, p)); if (s.isDirectory()) { if (!['tools', '.git', 'licences', 'node_modules'].includes(f)) walk(p); } else if (!/^(sw\.js|README\.md|package\.json|\..*)$/.test(f) && !/splash-/.test(f)) out.push(p); } }; walk('.'); out.sort(); const h = crypto.createHash('sha1'); for (const f of out) h.update(fs.readFileSync(path.join(root, f)));
const v = h.digest('hex').slice(0, 10); fs.writeFileSync(path.join(root, 'sw.js'), `// Keeps a full offline copy. Made by tools/pack.mjs; run that after changing any file.
const VERSION='${v}';
const FILES=${JSON.stringify(['./', ...out], null, 0)};
self.addEventListener('install',e=>e.waitUntil(caches.open('goslow-'+VERSION).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('goslow-')&&n!=='goslow-'+VERSION).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)))});
`); console.log(v, out.length, 'files', (out.reduce((a, f) => a + fs.statSync(path.join(root, f)).size, 0) / 1e6).toFixed(1), 'MB');
