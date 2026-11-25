/* test-jeu-holders-copy-20261125.mjs — Phil (2026-11-25): slots table and Game / holders copy.
 * Wins now was a column of "0 TBLOCK" while pot() and the contract's TBLOCK balance are 0 on chain;
 * points 14 is impossible (never scored) yet showed a 40% share. Week TicketPot USDC is also 0.
 * DOES NOT PROVE: a browser render, or a future non-zero pot (the helpers are checked with fixtures). */
import { readFileSync } from 'node:fs';
import { distributionExacte } from './slots-plan.js';
import { lignesTableSlotsV3, gainMaintenant, tblockTexte } from './slots-v3-pay.js';
import { phrasePotsSemaine } from './ticketpot-plan.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const APP = lire('app.html');
const shareBps = ['0','0','0','50','150','400','600','800','1000','1500','2000','2500','3000','4000','4000','5000'];
const { num } = distributionExacte();
const fmt = (x) => (Number(BigInt(x)) / 1e6).toFixed(2) + ' USDC';

t('(1) points 14 is impossible, 15 is not', num[14] === 0n && num[15] > 0n && num.length === 16);
const vide = lignesTableSlotsV3(0n, shareBps, num);
t('(1) empty pot: no impossible row, no "0 TBLOCK" wins, potVide set', vide.potVide === true && vide.rows.every((r) => r.points !== 14 && r.wins == null) && vide.rows.length === 15);
const plein = lignesTableSlotsV3(10n ** 18n, shareBps, num);
t('(1) pot of 1 TBLOCK: row 15 wins 0.5 TBLOCK, no row 14', !plein.potVide && plein.rows.every((r) => r.points !== 14) && plein.rows.some((r) => r.points === 15 && r.wins === '0.5 TBLOCK'));
t('(1) unread pot is not called empty', lignesTableSlotsV3(null, shareBps, num).potVide === false && lignesTableSlotsV3(null, shareBps, num).rows.every((r) => r.wins === 'not read'));
t('(1) painter uses the helper and the empty-pot line', /lignesTableSlotsV3\(/.test(APP) && /Pot is empty right now/.test(APP));

t('(2) both week pots at 0 -> one short line', phrasePotsSemaine({ semaine: { jourId: 'J2026-11-29', reste: '0', ferme: false }, semaineReclamable: { jourId: 'J2026-11-22', reste: '0', ferme: false } }, fmt) === "The week's pot is empty right now.");
t('(2) a non-zero week is still said in USDC', /12\.50 USDC/.test(phrasePotsSemaine({ semaine: { jourId: 'J2026-11-29', reste: '12500000', ferme: false } }, fmt)));
t('(2) the Game card uses the helper and does not print two 0.00 lines when empty', /phrasePotsSemaine\(/.test(APP));

t('(3) the fund label no longer concatenates with the button', /id="slotsFondsMontant">Add TBLOCK to the pot</.test(APP) === false && /id="slotsFondsBouton"[^>]*>Add to the pot</.test(APP));
t('(3) Add-to-pot without a wallet does not say "Nothing was asked"', !/Connect a wallet first\. Nothing was asked/.test(APP) && /Connect a wallet to add TBLOCK to the pot/.test(APP));

t('(4) "Every game counts" is painted once, on #jeuEligible', /querySelectorAll\('#jeuEligible, \.phraseJeux'\)/.test(APP) === false && /getElementById\('jeuEligible'\)/.test(APP) || /#jeuEligible'\)\.textContent = PHRASE_JEUX/.test(APP) || /jeuEligible[\s\S]{0,80}textContent = PHRASE_JEUX/.test(APP));
t('(4) How-it-works tiles do not repeat the play sentence', !/<b>01 · THE HOLDERS VAULT<\/b><p>Play is counted for a wallet with the TBLOCK lock a heart asks for\. <span class="phraseJeux"><\/span>/.test(APP));
t('(4) one connect sentence, earn list not repeating it', /Connect a wallet to see your play this week and what you earned/.test(APP) && !/Connect a wallet to see your play this week for the holders vault/.test(APP) && !/Connect a wallet to see what you earned/.test(APP));
t('(4) empty holders chrome is hidden (no stray gaps)', /id="tirBarre"[^>]*hidden|id="jvBarre"[\s\S]{0,80}tirBarre[^>]*hidden/.test(APP) || /class="tirBarre"[^>]*hidden/.test(APP));
t('(4) jvVerrou starts hidden', /id="jvVerrou"[^>]*hidden/.test(APP));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);