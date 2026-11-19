/* test-createur-prive-20261119.mjs — public boards say "creator of <block>", never for the team's wallets (Phil 2026-11-19: "tu peux la
 *   remettre, juste ne lie pas mon wallet en tant que creator").
 * Executes the server's two helper lines (WALLETS_PRIVES, blocksPublics) on the real EQUIPE list; checks the three public places use them
 *   (hearts board, points board, block signals) and that the holders.html note does not single out address-only rows.
 * ⛔ DOES NOT PROVE the live API answer (check /api/coeurs board after deploy). */
import { readFileSync } from 'node:fs';
import { EQUIPE } from './usage-onchain.js';
const SRV = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
const HOL = readFileSync(new URL('./holders.html', import.meta.url), 'utf8');
function verifier(srv, hol) {
  const ko = [];
  const l1 = (srv.match(/\nconst WALLETS_PRIVES = new Set\(EQUIPE_USAGE\.map\(\(e\) => String\(e\.adresse\)\.toLowerCase\(\)\)\);/) || [])[0];
  const l2 = (srv.match(/\nconst blocksPublics = \(inv, a\) => [^\n]+;/) || [])[0];
  if (!l1 || !l2) { ko.push('helpers missing'); return ko; }
  const f = new Function('EQUIPE_USAGE', l1 + l2 + '\nreturn blocksPublics;')(EQUIPE);
  const inv = new Map([['0x31e0dbc9038c82184b9fa6a90057a3ed500bde3b', ['0xb2aa']], ['0x1111111111111111111111111111111111111111', ['0xb2bb']]]);
  if (f(inv, '0x31e0dbc9038c82184b9fa6a90057a3ed500bde3b').length !== 0) ko.push('the owner wallet 0x31e0 is served as a creator');
  if (f(inv, '0x31E0DBC9038C82184B9FA6A90057A3ED500BDE3B').length !== 0) ko.push('case changes the answer');
  if (f(inv, '0x1111111111111111111111111111111111111111').join() !== '0xb2aa'.replace('aa', 'bb')) ko.push('an outside holder lost its "creator of"');
  if (!/board: tab\.lignes\.slice\(0, 20\)\.map\(\(x\) => \(\{ \.\.\.x, sesBlocks: blocksPublics\(inv, x\.holder\)/.test(srv)) ko.push('points board does not filter the team');
  if (!/const bs = blocksPublics\(inv, e\.liker\);/.test(srv)) ko.push('hearts board does not filter the team');
  if (!/\(\{ liker, likes: k, sesBlocks: blocksPublics\(inv, liker\)/.test(srv)) ko.push('signals do not filter the team');
  if (/team|address only/i.test(hol.split('\n')[91] || '')) ko.push('the holders note singles out the team rows');
  return ko;
}
const ko = verifier(SRV, HOL);
for (const k of ko) console.log('KO', k);
const MUT = [
  ['const blocksPublics = (inv, a) => (WALLETS_PRIVES.has(String(a || \'\').toLowerCase()) ? [] : (inv.get(a) || []));', 'const blocksPublics = (inv, a) => (inv.get(a) || []);'],
  ['sesBlocks: blocksPublics(inv, x.holder)', 'sesBlocks: (inv.get(x.holder) || [])'],
  ['const bs = blocksPublics(inv, e.liker);', 'const bs = (inv.get(e.liker) || []);'],
];
let tues = 0;
for (const [a, b] of MUT) { if (!SRV.includes(a)) { console.log('KO anchor', a.slice(0, 50)); continue; } if (verifier(SRV.replace(a, b), HOL).length) tues++; else console.log('KO survives', a.slice(0, 50)); }
console.log((ko.length === 0 && tues === MUT.length ? 'ok' : 'KO') + ' createur-prive — 7 checks, ' + tues + '/' + MUT.length + ' mutants');
if (ko.length || tues !== MUT.length) process.exit(1);
