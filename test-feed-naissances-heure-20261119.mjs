/* test-feed-naissances-heure-20261119.mjs — the Feed's "Created" chip is no longer 0 on a fresh page (Phil 2026-11-19: "Created 0 …
 *   souvent remis a zero alors que les autres sont a jour").
 * MEASURED (19/11, base-rpc.publicnode.com, read-only): the first window is 999 blocks (~3.3 min); births: 0 in the last 999 blocks,
 *   9 in the last 18,000 (~1 h), 0 refused windows. Live page read: "885 = creation 0 + … sent 826", window 59,529,429–59,530,528.
 * Proves on the SOURCE: at the first read (not the "older" button, not later rounds) the births of the last CREATIONS_HISTO = 18,000
 *   blocks are read with the same reader, creations only (no pools, no transfers), refusals counted under "creations", once per page
 *   (reset with the feed), and the note says it. Each check has a mutant witness.
 * ⛔ DOES NOT PROVE the rendered chip in a browser (see the live check in the commit message). */
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
function verifier(app) {
  const ko = [];
  if (!/const CREATIONS_HISTO = 18000; let creationsHistoLues = false;/.test(app)) ko.push('the look-back is not 18,000 blocks (~1 h)');
  if (!/if \(sens !== 'ancien' && liveDernier === null && !creationsHistoLues && deBloc > 0\) \{/.test(app)) ko.push('not limited to the first read');
  if (!/evenementsLive\(\{ rpc, poolManager: V\.poolm, blocks: \[\], deBloc: Math\.max\(0, deBloc - CREATIONS_HISTO\), aBloc: deBloc - 1, pause: 250, lireTransferts: false \}\)/.test(app)) ko.push('not a creations-only read just before the first window');
  if (!/noterRateesLive\(h\.fenetresRatees, 'creations'\);/.test(app)) ko.push('refused windows of the look-back are not counted');
  if (!/if \(e\.type !== 'CREATION' \|\| dj\.has\(cleEvtLive\(e\)\)\) continue;/.test(app)) ko.push('something else than births, or duplicates, enter from the look-back');
  if (!/catch \(_\) \{ creationsHistoLues = false; \/\* read again next round \*\/ \}/.test(app)) ko.push('a failed look-back is never read again');
  if (!/\+ \(creationsHistoLues \? ' · births: the last hour too, not only these blocks' : ''\)/.test(app)) ko.push('the note does not say births cover the last hour');
  if (!/liveTrou = 0; creationsHistoLues = false;/.test(app)) ko.push('the look-back is not reset with the feed (chain change)');
  return ko;
}
const ko = verifier(APP);
for (const k of ko) console.log('KO', k);
const MUTANTS = [
  ['const CREATIONS_HISTO = 18000;', 'const CREATIONS_HISTO = 999;'],
  ["noterRateesLive(h.fenetresRatees, 'creations');", ''],
  ["lireTransferts: false })", 'lireTransferts: true })'],
  ["if (e.type !== 'CREATION' || dj.has(cleEvtLive(e))) continue;", 'if (dj.has(cleEvtLive(e))) continue;'],
  ["catch (_) { creationsHistoLues = false; /* read again next round */ }", 'catch (_) { /* nothing */ }'],
  ["liveTrou = 0; creationsHistoLues = false;", 'liveTrou = 0;'],
];
let tues = 0;
for (const [a, b] of MUTANTS) { if (!APP.includes(a)) { console.log('KO mutant anchor missing:', a.slice(0, 60)); continue; } if (verifier(APP.replace(a, b)).length) tues++; else console.log('KO mutant survives:', a.slice(0, 60)); }
console.log((ko.length === 0 && tues === MUTANTS.length ? 'ok' : 'KO') + ' feed-naissances-heure — 8 checks, ' + tues + '/' + MUTANTS.length + ' mutants killed');
if (ko.length || tues !== MUTANTS.length) process.exit(1);
