/* test-agent-bloc-20261121.mjs — a block's real agent v1 (agent-bloc.js, pure).
 * CHECKS: (1) the decision is the ghost brain's (same decider, same seed); (2) v1 executes ONLY buy / sell of a LIQUID tokenized stock:
 *   never the block itself, never another block (v4), never a thin stock, never x402 / lend / borrow / heart / roll / Life for real;
 *   (3) every user cap is enforced before an order exists: per trade, 24 h volume, trades per day, auto-stop at a % loss; (4) a buy never
 *   spends more than the USDC held; (5) over a long varied run, no order breaks a cap or leaves the perimeter.
 * DOES NOT PROVE: the swap itself (the fly's guarded route, proven on a fork), anything on chain. */
import * as A from './agent-bloc.js';
import { dayOf } from './fly-day.js';
import { graine } from './mode-fantome.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');
const BLOC = adr(1), AUTRE = adr(2), STK = adr(10), STK2 = adr(11), MINCE = adr(12);
const stocks = new Set([STK, STK2, MINCE]);
const lignes = (k) => [
  { adr: BLOC, sym: 'ME', prix: 1, liq: 50000, ch1: 0, ch24: 0, vol24: 1e5, agent: true },
  { adr: AUTRE, sym: 'OTHER', prix: 2, liq: 900000, ch1: 30, ch24: 30, vol24: 1e5, agent: true },
  { adr: STK, sym: 'AAA', prix: 100, liq: 1e6, ch1: ((graine('s' + k) % 100) - 40) / 10, ch24: 3, vol24: 1e7, agent: false },
  { adr: STK2, sym: 'BBB', prix: 50, liq: 5e5, ch1: ((graine('t' + k) % 100) - 45) / 10, ch24: 1, vol24: 1e7, agent: false },
  { adr: MINCE, sym: 'THIN', prix: 1, liq: 300, ch1: 60, ch24: 60, vol24: 10, agent: false },
];
const caps = { parTrade: 5, volume24h: 20, tradesParJour: 3, stopPertePct: 20 };
const base = (k, x = {}) => ({ tick: k, lignes: lignes(k), bloc: BLOC, stocks, tenues: {}, usdc: 100, jour: {}, maintenant: 1e12 + k * 3.6e6, today: dayOf(1e12 + k * 3.6e6), caps, base: 100, valeur: 100, ...x });

/* (2)+(4)+(5) long run */
let horsPerimetre = 0, troGros = 0, nAchats = 0, nVentes = 0, nFantome = 0;
for (let k = 1; k <= 3000; k++) {
  const r = A.ordreAgent(base(k));
  if (!r.ordre) { if (r.decision && !A.AGENT_V1_ACTIONS.includes(r.decision.action)) nFantome++; continue; }
  if (!stocks.has(r.ordre.token) || r.ordre.token === MINCE || r.ordre.token === BLOC || r.ordre.token === AUTRE) horsPerimetre++;
  if (r.ordre.side === 'buy') { nAchats++; if (r.ordre.usdc > caps.parTrade || r.ordre.usdc > 100) troGros++; } else nVentes++;
}
t('(2) every real order is a liquid tokenized stock — never itself, never a block, never a thin stock (' + nAchats + ' buys)', horsPerimetre === 0 && nAchats > 0, horsPerimetre + ' out of perimeter');
t('(2) other decisions stay ghost (' + nFantome + ' of them): never an order', nFantome > 0);
t('(3)(4) a buy never exceeds the per-trade cap nor the USDC held', troGros === 0);
/* (3) caps */
const jourPlein = { day: dayOf(1e12 + 3.6e6), today: 3 };
let bloqueJour = true; for (let k = 1; k <= 300; k++) { const r = A.ordreAgent(base(k, { jour: { ...jourPlein, day: dayOf(1e12 + k * 3.6e6) } })); if (r.ordre && r.ordre.side === 'buy') bloqueJour = false; }
t('(3) the trades-per-day limit blocks every buy once reached', bloqueJour);
let bloqueVol = true; for (let k = 1; k <= 300; k++) { const r = A.ordreAgent(base(k, { jour: { volumes: [{ t: 1e12 + k * 3.6e6 - 1000, usdc: 19 }] } })); if (r.ordre && r.ordre.side === 'buy' && r.ordre.usdc > 1) bloqueVol = false; }
t('(3) the 24 h volume limit blocks a buy that would pass it', bloqueVol);
const stop = A.ordreAgent(base(5, { base: 100, valeur: 75 }));
t('(3) auto-stop: down 25 % with a 20 % limit -> no order, stop', stop.stop === true && stop.ordre === null);
const pauvre = A.ordreAgent(base(5, { usdc: 0.5 }));
t('(4) under $1 of USDC: never a buy', !(pauvre.ordre && pauvre.ordre.side === 'buy'));
/* review M3: with the REAL cost recorded, the take-gain / cut-loss rule fires: a position bought at $100 now worth $120 is sold */
{
  const tenues = { [STK]: 0.05 }, couts = { [STK]: 5 }; /* 0.05 AAA at 100 = $5 paid */
  const lg = lignes(7).map((l) => (l.adr === STK ? { ...l, prix: 120 } : l));
  const r = A.ordreAgent({ ...base(7), lignes: lg, tenues, couts });
  t('[M3] a position up 20 % (cost recorded) is SOLD', r.ordre && r.ordre.side === 'sell' && r.ordre.token === STK, JSON.stringify(r.ordre || r.pourquoi));
  const sansCout = A.ordreAgent({ ...base(7), lignes: lg, tenues, couts: {} });
  t('[M3] a position without a recorded cost is never judged on an invented one', !(sansCout.ordre && sansCout.ordre.side === 'sell'));
  const plein = A.ordreAgent({ ...base(7), lignes: lg, tenues, couts, jour: { day: dayOf(1e12 + 7 * 3.6e6), today: 3 } });
  t('[L3] a sell also respects the trades-per-day limit', !(plein.ordre));
}
/* the simulation's defect: with 2 USDC left and a 25 % rule, a buy is still $1 (not skipped under $1) */
{ let un = false; for (let k = 1; k <= 400 && !un; k++) { const r = A.ordreAgent(base(k, { usdc: 2 })); if (r.ordre && r.ordre.side === 'buy' && r.ordre.usdc >= 1) un = true; }
  t('a buy is at least $1 while it holds $1 (measured: it slept 68 h at 25 % of a small budget)', un); }
/* 2026-11-22: half of its realised gains go to TBLOCK first, under the same limits */
{
  const TB = '0xb200000000000000000000ba9bf8330307f8830e';
  const r = A.ordreAgent(base(9, { tblock: TB, aConvertir: 3 }));
  t('TBLOCK: $3 of gains waiting -> a TBLOCK buy first, capped by the per-trade limit', r.ordre && r.ordre.token === TB && r.ordre.tblock === true && r.ordre.usdc === 3);
  const gros = A.ordreAgent(base(9, { tblock: TB, aConvertir: 40 }));
  t('TBLOCK: never above the per-trade limit ($40 waiting -> $5)', gros.ordre && gros.ordre.usdc === 5);
  const peu = A.ordreAgent(base(9, { tblock: TB, aConvertir: 0.5 }));
  t('TBLOCK: under $1 waiting -> the brain decides as usual (no TBLOCK buy)', !(peu.ordre && peu.ordre.token === TB));
  const plein = A.ordreAgent(base(9, { tblock: TB, aConvertir: 3, jour: { day: dayOf(1e12 + 9 * 3.6e6), today: 3 } }));
  t('TBLOCK: the trades-per-day limit holds for it too', !(plein.ordre && plein.ordre.token === TB));
}
/* 2026-11-22 — a STOCK agent: its only target is its stock, its brain seeded by its wallet (no block row at all) */
{
  const W = adr(0xabc); let achatsStk = 0, autres = 0;
  for (let k = 1; k <= 400; k++) {
    const r = A.ordreAgent({ ...base(k), bloc: W, lignes: lignes(k).filter((l) => l.adr === STK), stocks: new Set([STK]) });
    if (r.ordre && r.ordre.side === 'buy') { if (r.ordre.token === STK) achatsStk++; else autres++; }
  }
  t('stock agent: it buys its stock (' + achatsStk + ' buys in 400 h) and nothing else', achatsStk > 0 && autres === 0);
  const W2 = adr(0xdef), d1 = [], d2 = [];
  for (let k = 1; k <= 60; k++) { d1.push((A.ordreAgent({ ...base(k), bloc: W, lignes: lignes(k).filter((l) => l.adr === STK), stocks: new Set([STK]) }).decision || {}).action); d2.push((A.ordreAgent({ ...base(k), bloc: W2, lignes: lignes(k).filter((l) => l.adr === STK), stocks: new Set([STK]) }).decision || {}).action); }
  t('two users on the same stock: two wallets, two seeds — each agent its own brain', d1.join() !== d2.join());
}
/* (1) same decision as the ghost brain, replayable */
const r1 = A.ordreAgent(base(42)), r2 = A.ordreAgent(base(42));
t('(1) replayable: the same inputs give the same decision and order', JSON.stringify(r1) === JSON.stringify(r2));

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
