// 2026-12-07: the claim page as one MCP tool (mcp-claim.js, tblock_plan_claim).
// Pins: the page's own reads and rules (claim-vue lireTout / planClaim*) on the chain clock; every call simulated ALONE from the wallet and
// independent (one revert never drops the other claim); a revert is a REFUSE with the contract's sentence, a node that does not answer is
// NON_MESURE (never REFUSE, never PRET); a claim that would pay 0 is refused; the weekly "count my week" (markPlayed) offered only when the
// week has a weight, was played and is not marked.
// Bound: a REPLAY of Base answers recorded on 2026-12-07 15:44 UTC for a real wallet (its address replaced by 0x5555...5555 in the
// fixture); the live chain by the probe after the deploy. It cannot prove a payment: a claim simulated now can be refused later.
import { readFileSync } from 'node:fs';
import * as CV from './claim-vue.js';
import * as LW from './lock-weekly-app.js';
import { planClaims } from './mcp-claim.js';
import { OUTILS, validerArguments } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const W = '0x' + '5'.repeat(40);
const FIX = JSON.parse(readFileSync(new URL('./test-mcp-claim-20261207.fixture.json', import.meta.url), 'utf8'));
const mot = (v) => '0x' + BigInt(v).toString(16).padStart(64, '0');
/** replay: `over(method, params)` may answer first (a value, or throw); otherwise the recorded answer, or a node error if never recorded */
const replay = (over = () => undefined) => async (m, p) => {
  const o = await over(m, p);
  if (o !== undefined) return o;
  const r = FIX[(m + JSON.stringify(p)).toLowerCase()];
  if (!r) throw new Error('not recorded: ' + m);
  if (r.error) { const e = new Error(r.error.message); e.data = r.error.data; throw e; }
  return r.result;
};
const sim = (p) => p && p[0] && p[0].from; /* the simulation is the eth_call FROM the wallet */
/* a revert as a node gives it: the contract's custom error selector in error.data (claim-vue's own table, read backwards) */
const revert = (texte) => { const e = new Error('execution reverted'); e.data = '0x' + Object.keys(CV.ERREUR_PAR_SEL).find((k) => CV.ERREUR_PAR_SEL[k] === texte).replace(/^0x/, ''); return e; };
const plan = (over) => planClaims({ rpc: replay(over) }, { wallet: W });

let p = await plan();
const vClaim = CV.claimSemaineCall(1n, CV.V), hClaim = LW.vuesWeekly(CV.R2_V2).claimCall([1n]);
t('the recorded wallet: PRET, the holders vault week 1 and the earlier weekly rewards week 1, as the page builds them', p.etat === 'PRET' && p.calls.length === 2
  && p.calls[0].to === CV.V && p.calls[0].data === vClaim.data && p.calls[1].to === CV.R2_V2 && p.calls[1].data === hClaim.data);
t('what the simulation pays is said, raw (121,860.18 and 4,389 TBLOCK)', p.calls[0].simulatedPays.tblockRaw === '121860182434620381372071'
  && p.calls[1].simulatedPays.tblockRaw === '4389000000000000000000' && p.calls[1].simulatedPays.wtcoinRaw === '0');
t('the chain clock is the one read (2026-12-07 15:44 UTC), not the server\'s', p.chainTime === '2026-12-07 15:44 UTC');
t('the deadline of the vault claim is said', p.states.some((s) => s.includes('to claim before 2026-12-09 01:11 UTC')));

/* one claim reverts: REFUSE for it with the contract's sentence, the other one stays PRET (independent) */
p = await plan((m, q) => { if (m === 'eth_call' && sim(q) && q[0].to === CV.V) throw revert('this wallet already claimed this week'); });
t('a revert: that claim refused in words, the other still PRET', p.etat === 'PRET' && p.calls.length === 1 && p.calls[0].to === CV.R2_V2
  && p.refused.length === 1 && p.refused[0].pourquoi.includes('already claimed'));
/* the node does not answer the simulations: NON_MESURE, never a refusal */
p = await plan((m, q) => { if (m === 'eth_call' && sim(q)) throw new Error('429 Too Many Requests'); });
t('a node that does not answer the simulation -> NON_MESURE, the calls listed as not simulated, none refused', p.etat === 'NON_MESURE'
  && p.calls.length === 0 && p.notSimulated.length === 2 && p.refused.length === 0);
/* the reads fail: NON_MESURE, never "nothing to claim" */
p = await plan((m) => { if (m === 'eth_call') throw new Error('429 Too Many Requests'); });
t('the reads fail -> NON_MESURE, never "nothing to claim"', p.etat === 'NON_MESURE' && !/nothing to claim/.test(p.pourquoi));
t('the clock unread -> NON_MESURE', (await plan((m) => { if (m === 'eth_getBlockByNumber') throw new Error('down'); })).etat === 'NON_MESURE');
/* a simulation that pays nothing is refused */
p = await plan((m, q) => { if (m === 'eth_call' && sim(q) && q[0].to === CV.V) return mot(0); });
t('a claim whose simulation pays 0 -> refused, never offered', p.calls.length === 1 && p.refused.some((r) => /pays nothing/.test(r.pourquoi)));

/* the weekly "count my week": week 3 is the only markable one in the recording (current 3, next to close 3) */
const vue = (v) => (m, q) => m === 'eth_call' && !sim(q) && q[0].to === v.to && q[0].data === v.data;
const semaine3 = ({ poids, joue, marque }) => (m, q) => {
  if (vue(LW.VIEW.weightOf(W, 3n))(m, q)) return mot(poids);
  if (vue(LW.VIEW.hasPlayed(W, 3n))(m, q)) return mot(joue);
  if (vue(LW.VIEW.marked(W, 3n))(m, q)) return mot(marque);
  if (m === 'eth_call' && sim(q) && q[0].data === LW.markPlayedCall(W, 3n).data) return '0x';
};
p = await plan(semaine3({ poids: 10n ** 21n, joue: 1, marque: 0 }));
t('week 3 weighted, played, not marked -> markPlayed(wallet, 3) offered and simulated', p.etat === 'PRET' && p.calls.length === 3
  && p.calls.some((c) => c.to === LW.WEEKLY && c.data === LW.markPlayedCall(W, 3n).data));
t('already marked -> no mark', !(await plan(semaine3({ poids: 10n ** 21n, joue: 1, marque: 1 }))).calls.some((c) => c.data === LW.markPlayedCall(W, 3n).data));
t('not played -> no mark, the state says what counts as play', ((x) => !x.calls.some((c) => c.data.startsWith('0x' + LW.SEL.markPlayed)) && x.states.some((s) => /not played yet/.test(s)))(await plan(semaine3({ poids: 10n ** 21n, joue: 0, marque: 0 }))));

/* 2026-12-07 (26 s live): lireTout `parallele` -- same reads, same result; the page's sequential mode keeps its old order; bounded */
const bigs = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? 'n' + v : v));
const NOW = Number(BigInt(FIX['eth_getblockbynumber["latest",false]'].result.timestamp));
/* the page's pace, measured on the code BEFORE the change (2026-12-07, same replay): 175 calls, at most 8 in flight, and the same call
 *   order byte for byte (checked once by stash; the fixture cannot hold it: it was written in ANSWER order) */
let nSeq = 0, volSeq = 0, maxSeq = 0;
const seq = await CV.lireTout(async (m, q) => { nSeq++; volSeq++; maxSeq = Math.max(maxSeq, volSeq); await new Promise((r) => setTimeout(r, 2)); volSeq--; return replay()(m, q); }, W, NOW);
t('the page (sequential) keeps its pace: 175 reads, at most 8 in flight (' + nSeq + ', ' + maxSeq + ')', nSeq === 175 && maxSeq === 8);
t('parallel and sequential read the same state', bigs(await CV.lireTout(replay(), W, NOW, { parallele: true })) === bigs(seq));
{ let vol = 0, max = 0, n = 0;
  const lent = (m, q) => { n++; vol++; max = Math.max(max, vol); return new Promise((ok) => setTimeout(ok, 20)).then(() => { vol--; return replay()(m, q); }); };
  const t0 = Date.now(); const x = await planClaims({ rpc: lent }, { wallet: W }); const tours = (Date.now() - t0) / 20;
  t('the MCP plan: at most ' + 12 + ' calls in flight, about 22 rounds of latency instead of 87 (' + Math.round(tours) + ')', x.etat === 'PRET' && max === 12 && tours < 40); }

t('a broken wallet -> REFUSE', (await planClaims({ rpc: replay() }, { wallet: '0x12' })).etat === 'REFUSE');
const o = OUTILS.find((x) => x.name === 'tblock_plan_claim');
t('listed read-only; schema needs a wallet', o && o.annotations.readOnlyHint === true && validerArguments(o, {}) !== null && validerArguments(o, { wallet: W }) === null);
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
