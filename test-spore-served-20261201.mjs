/* test-spore-served-20261201.mjs -- every module the Spore page and the Spore deployer reach (static AND dynamic imports, followed
 *   transitively) is in the server's static whitelist. 01/12: Upgrade failed on Phil's wallet with "Failed to fetch dynamically imported
 *   module liquidite-actions.js" (404): no test looked at what the browser actually has to download. NE PROUVE PAS: the live server
 *   (the deploy check curls it). */
import { readFileSync } from 'node:fs';
const W = new URL('./', import.meta.url);
const sv = readFileSync(new URL('serveur-web.js', W), 'utf8');
const seen = new Set(), todo = ['spore-page.js', 'deployer-spore.js'];
while (todo.length) {
  const f = todo.pop(); if (seen.has(f)) continue; seen.add(f);
  let s; try { s = readFileSync(new URL(f, W), 'utf8'); } catch { continue; }
  for (const m of s.matchAll(/(?:from\s+|import\()\s*'\.\/([\w.-]+\.js)'/g)) todo.push(m[1]);
}
const missing = [...seen].filter((f) => !sv.includes("'" + f + "'"));
console.log(seen.size + ' modules reached; not served: ' + (missing.join(', ') || 'none'));
const ok = seen.size > 10 && missing.length === 0;
console.log(ok ? '1 ok, 0 KO' : '0 ok, 1 KO');
process.exit(ok ? 0 : 1);
