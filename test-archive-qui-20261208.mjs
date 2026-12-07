/* test-archive-qui-20261208.mjs -- game924: an unlabelled call to the archive node (its 10,000 calls a day) now keeps its caller.
 *   Prod 07/12: archive.parQui = { 'sans etiquette': 9856, ... }, refusBudget 974, and the Spore / BetVault keepers logged "Hatched / Bred
 *   not read: archive node daily budget reached" from 22:22 UTC. Nobody could say who spent it.
 * AFFIRME (EXECUTES the real slices of serveur-web.js: appelantDePile and quiArchive):
 *   - an unlabelled call made from a named function is counted as 'sans etiquette: <file>:<function>';
 *   - a labelled call keeps its label, untouched;
 *   - at most 40 named callers: the 41st distinct one is 'sans etiquette: other', a caller already seen keeps its name;
 *   - lecteurArchive uses quiArchive for BOTH parQui and refusParQui (the refusals after the budget are the demand not served).
 * MUTANT: quiArchive returning its argument -> RED.
 * NE PROUVE PAS: who it is in prod (read /sante.archive.parQui on 08/12, after 00:00 UTC, when the day's count restarts). */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + d : '')); } };
const SRV = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const bloc = (debut) => { const i = SRV.indexOf(debut); if (i < 0) throw new Error('not found: ' + debut); const f = /\n\}\n/.exec(SRV.slice(i)); return SRV.slice(i, i + f.index) + '\n}\n'; };
const code = bloc('function appelantDePile(') + bloc('function quiArchive(');
const { quiArchive, archiveCompte } = new Function('"use strict";\nconst archiveCompte = { parQui: {}, refusParQui: {} };\n' + code + '\nreturn { quiArchive, archiveCompte };')();

function sporeDecouvrir() { return quiArchive('sans etiquette'); }
const k = sporeDecouvrir();
t('an unlabelled call is named by its caller (file:function)', k === 'sans etiquette: test-archive-qui-20261208.mjs:sporeDecouvrir', k);
t('a labelled call keeps its label', quiArchive('fond life') === 'fond life');
/* the cap: 40 named callers already counted */
for (let i = 0; i < 40; i++) archiveCompte.parQui['sans etiquette: f' + i + '.js:x'] = 1;
t('a 41st distinct caller is "other"', sporeDecouvrir() === 'sans etiquette: other', sporeDecouvrir());
archiveCompte.parQui[k] = 5; delete archiveCompte.parQui['sans etiquette: f0.js:x'];
t('a caller already counted keeps its name past the cap', sporeDecouvrir() === k);
archiveCompte.refusParQui['sans etiquette: f40.js:x'] = 1; delete archiveCompte.parQui[k];
t('the refusals count toward the 40 too (one map does not grow past it through the other)', sporeDecouvrir() === 'sans etiquette: other');
const la = bloc('function lecteurArchive(');
t('lecteurArchive labels with quiArchive, the same qui for parQui and refusParQui', /const qui = quiArchive\(etiquetteArchive\(\)\);/.test(la) && /refusParQui\[qui\]/.test(la) && /parQui\[qui\]/.test(la));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exitCode = ko ? 1 : 0;
