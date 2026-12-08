/* test-readme-mcp-outils-20261208.mjs — the README's MCP tool table follows the code, no network.
 * Proves: the announced count equals OUTILS.length (mcp-tblock.js), every tool has a row, no row names a tool that is gone.
 * Why: the README said "The 14 tools" while the server served 29 (found 2026-12-08). Does NOT check the row wording. */
import { readFileSync } from 'node:fs';
import { OUTILS } from './mcp-tblock.js';

let n = 0, ko = 0;
const ok = (c, m) => { n += 1; if (!c) ko += 1; console.log((c ? 'ok  ' : 'KO  ') + m); };
const readme = readFileSync(new URL('./README.md', import.meta.url), 'utf8');
const noms = OUTILS.map((o) => o.name);
const annonce = readme.match(/The (\d+) tools, as `tools\/list`/);
ok(annonce && Number(annonce[1]) === noms.length, 'the README announces ' + (annonce ? annonce[1] : '?') + ' tools; the code serves ' + noms.length);
const lignes = [...readme.matchAll(/^\| `(tblock_[a-z_]+)` \|/gm)].map((m) => m[1]);
const manquent = noms.filter((x) => !lignes.includes(x)), partis = lignes.filter((x) => !noms.includes(x));
ok(!manquent.length, 'every served tool has a row' + (manquent.length ? ' — missing: ' + manquent.join(', ') : ''));
ok(!partis.length, 'no row names a tool the code does not serve' + (partis.length ? ' — gone: ' + partis.join(', ') : ''));
ok(new Set(lignes).size === lignes.length, 'no tool has two rows');
console.log('\n' + (n - ko) + '/' + n + (ko ? ' — FAILED' : ' — all green'));
process.exitCode = ko ? 1 : 0;
