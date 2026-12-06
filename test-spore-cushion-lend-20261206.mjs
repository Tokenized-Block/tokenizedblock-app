/* test-spore-cushion-lend-20261206.mjs -- Phil 06/12: "make the babies' cushion lend too". With the cushion rule on (o.cushion), decideLend
 *   (spore-lend.js) lends from 1 USDC, lets a growing child lend (no body buffer, no family budget held back), and has a body with no purse
 *   yet fund one (fundPurse makes it on chain). The keeper's fresh-purse facts carry the v1.11 fundCap (perDay + familyBudget + lendRoom).
 *   Figures (cash, principal) are the two babies as /api/spores showed them on 06/12; the rest is illustrative.
 *   DOES NOT PROVE: a real node, the contract (SporePurse.fundCap / Spore.fundPurse were READ, not run here), the savings vault's yield. */
import { readFileSync } from 'node:fs';
import { verifierEnvoiSpore } from './spore-keeper.js';
import { spData } from './spore.js';
import { decideLend, MIN_LEND, CUSHION_MIN_LEND, LEND_BODY_BUFFER, PURSE_GAS_KEEP } from './spore-lend.js';
import { BORNES_DEFAUT } from './prediction-keeper.js';

let ok = 0, ko = 0;
const J = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? String(v) : v));
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + J(d).slice(0, 300) : '')); } };
const A = '0x' + 'a'.repeat(40), PA = '0x' + 'ab'.repeat(20), K = '0x' + '1'.repeat(40);
const NOW = 20_000 * 86400 + 3600;

t('constants: cushion loans from 1 USDC, the old floor stays 5', CUSHION_MIN_LEND === 1_000_000n && MIN_LEND === 5_000_000n);

/* a baby as read on 06/12 (0x8ecf...): 2.028477 USDC cash, principal 4.67, no purse (address null; contract defaults) */
const fresh = { address: null, balance: 0n, familyBudget: 233_500n, fundCap: 0n, familyDay: 0n, familyToday: 0n, lent: 0n, lendLimit: 4_670_000n, maxRedeem: null };
const baby = { address: A, cash: 2_028_477n, principal: 4_670_000n, asleep: false, braked: false, stage: 'baby', keeper: K, dna: 1n, purse: fresh };
const D = (x, o = {}) => decideLend(x, { rule: true, keep: 0n, budgetLeft: 233_500n, nowS: NOW, cushion: true, ...o });

{ const d = D(baby); t('C1 a baby with no purse and 2.03 idle: fundPurse(all of it) -- it makes its purse', d.kind === 'fundPurse' && d.amount === 2_028_477n, d); }
t('C2 the same baby with the cushion rule OFF: nothing (no purse)', decideLend(baby, { rule: true, keep: 0n, nowS: NOW }).kind === 'none');
t('C3 cushion on but the lending rule off: nothing', D(baby, { rule: false }).kind === 'none');
t('C4 no purse, under 1 USDC idle (0.99): nothing', D({ ...baby, cash: 999_999n }).kind === 'none' && D({ ...baby, cash: 1_000_000n }).kind === 'fundPurse');
t('C5 no purse: its reserve (keep) stays in the body', D(baby, { keep: 500_000n }).amount === 1_528_477n);
t('C6 no purse, an ADULT: keeps its 1 USDC body buffer (2.03 -> 1.03)', D({ ...baby, stage: 'adult' }).amount === 2_028_477n - LEND_BODY_BUFFER);
t('C7 no purse: never more than its principal (its fresh purse fundCap holds at least that)', D({ ...baby, cash: 9_000_000n }).amount === 4_670_000n);
t('C8 no purse: asleep / braked / keeper revoked / no DNA / no time: nothing', [{ asleep: true }, { braked: true }, { keeper: '0x' + '0'.repeat(40) }, { dna: 0n }].every((o) => D({ ...baby, ...o }).kind === 'none') && D(baby, { nowS: null }).kind === 'none');

/* its purse made, the cushion in it: lend */
const P = { ...fresh, address: PA, balance: 2_028_477n, fundCap: 7_000_000n };
{ const d = D({ ...baby, cash: 0n, purse: P }); t('C9 a baby\'s purse holds its cushion: lend it, minus only 0.20 fee money (no family budget held for a child)', d.kind === 'lend' && d.amount === 2_028_477n - PURSE_GAS_KEEP, d); }
{ const d = D({ ...baby, stage: 'adult', cash: 0n, purse: P }); t('C10 the same purse of an ADULT keeps its family budget too (2.028 - 0.2335 - 0.20)', d.kind === 'lend' && d.amount === 2_028_477n - 233_500n - PURSE_GAS_KEEP, d); }
/* 9 USDC in its purse: over the 5 USDC floor, so only the adult rule can say no (a mutant found the 2.03 case passed on the floor) */
t('C11 a baby with 9 USDC in its purse and the cushion rule OFF still lends nothing (the old rule: adults only)', decideLend({ ...baby, cash: 0n, purse: { ...P, balance: 9_000_000n } }, { rule: true, keep: 0n, nowS: NOW }).why === 'not an awake adult'
  && decideLend({ ...baby, stage: 'adult', cash: 0n, purse: { ...P, balance: 9_000_000n, lendLimit: 20_000_000n } }, { rule: true, keep: 0n, nowS: NOW }).kind === 'lend');
t('C12 an adult with 1.5 spare in its purse: cushion on -> lend; off -> nothing (5 USDC floor)', D({ ...baby, stage: 'adult', cash: 0n, purse: { ...P, balance: 1_700_000n } }, { budgetLeft: 0n }).kind === 'lend'
  && decideLend({ ...baby, stage: 'adult', cash: 0n, purse: { ...P, balance: 1_700_000n } }, { rule: true, nowS: NOW }).kind === 'none');
t('C13 a purse whose cushion is lent: once a day still holds', D({ ...baby, cash: 0n, purse: P }, { done: { lend: TODAY() } }).kind === 'none');
function TODAY() { return Math.floor(NOW / 86400); }
{ const d = D({ ...baby, cash: 1_500_000n, purse: { ...P, balance: 0n } }); t('C14 purse made but empty, 1.5 in the body: fundPurse (child: no buffer)', d.kind === 'fundPurse' && d.amount === 1_500_000n, d); }

/* the guard: a fresh purse's facts must allow the fundPurse the rule plans */
{
  const base = { chainId: 8453, value: 0n, gas: 300000n, maxFeePerGas: 1000000n };
  const g = (amt, fundCap) => { try { verifierEnvoiSpore({ ...base, to: A, data: spData.fundPurse(amt) }, { spores: new Set([A]), factory: '0x' + 'f'.repeat(40), chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu: { kind: 'fundPurse', body: A, amount: amt }, purses: { byBody: new Map([[A, { purse: null, balance: 0n, fundCap, budgetLeft: 0n, lent: 0n, lendRoom: 4_670_000n }]]), braked: new Set() } }); return null; } catch (e) { return e.message; } };
  t('G1 a fresh purse with the v1.6 default cap only (0.2335 + perDay): the 2.03 fundPurse is refused -- the bug the keeper fix removes', g(2_028_477n, 233_500n + 1_000_000n) !== null);
  t('G2 with the v1.11 cap (+ principal as lend room): allowed; over it: refused', g(2_028_477n, 233_500n + 1_000_000n + 4_670_000n) === null && g(5_903_501n, 233_500n + 1_000_000n + 4_670_000n) !== null);
}

/* the keeper's wiring */
{
  const s = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  t('W1 a fresh v1.11 purse\'s fundCap adds the principal (lendRoom) and lendLimit = principal', /if \(ZERO\.test\(pa\)\) \{ const d = purseDefaults\(\{ principal \}\); return lends \? \{ \.\.\.d, fundCap: d\.fundCap \+ BigInt\(principal \|\| 0n\), lent: 0n, lendLimit: BigInt\(principal \|\| 0n\)/.test(s));
  t('W2 step 8 passes cushion: HOLD && cushion to decideLend', /decideLend\(e, \{ rule: lendRule, keep: planGiftKeep\(e, ts\), budgetLeft, nowS: ts, done, cushion: HOLD && cushion \}\)/.test(s));
  t('W3 step 8 lets a purse-less body through only with the cushion rule on, and only for a fundPurse', /if \(!e\.purse \|\| \(!e\.purse\.address && !\(HOLD && cushion\)\)\) continue;/.test(s) && /if \(d\.kind !== 'fundPurse' && !e\.purse\.address\) continue;/.test(s));
  t('W4 the guard always has the body\'s purse facts before a step-8 call', /\n\s+purseSets\.byBody\.set\(corps, entreePurse\(e, ts\)\);\n\s+const pa = e\.purse\.address \? low\(e\.purse\.address\) : null/.test(s));
}
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
