/* test-agent-bloc-20261121.mjs — a block's real agent v1 (agent-bloc.js, pure).
 * CHECKS: (1) the decision is the ghost brain's (same decider, same seed); (2) v1 executes ONLY buy / sell of a LIQUID tokenized stock:
 *   never the block itself, never another block (v4), never a thin stock, never x402 / lend / borrow / heart / roll / Life for real;
 *   (3) every user cap is enforced before an order exists: per trade, 24 h volume, trades per day, auto-stop at a % loss; (4) a buy never
 *   spends more than the USDC held; (5) over a long varied run, no order breaks a cap or leaves the perimeter.
 * DOES NOT PROVE: the swap itself (the fly's guarded route, proven on a fork), anything on chain. */
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { dayOf } from './fly-day.js';
/* `node test-agent-bloc-20261121.mjs <path to another agent-bloc.js>` runs this bench on a mutant */
const A = await import(process.argv[2] ? pathToFileURL(resolve(process.argv[2])).href : './agent-bloc.js');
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
/* 2026-11-22 — the agent's own EXIT rule (AGENT_EXIT: +3 % / -3 % / 24 hours), priced from ALL the market rows.
 *   Phil's capture: "still no sale". Measured before the rule: a held stock up 20 % but NOT buyable that hour was sold 0/400 hours. */
{
  const HORS = adr(13), HORS2 = adr(9); /* held tokens the Market cannot buy this hour: in the market rows, NOT in `stocks` */
  const rang = (k, px = {}) => [...lignes(k).map((l) => (px[l.adr] ? { ...l, prix: px[l.adr] } : l)),
    { adr: HORS, sym: 'OUT', prix: px[HORS] || 100, liq: 200, ch1: 0, ch24: 0, vol24: 10, agent: false },
    { adr: HORS2, sym: 'OUT2', prix: px[HORS2] || 100, liq: 200, ch1: 0, ch24: 0, vol24: 10, agent: false }];
  /* 0.05 units bought for $5 (price 100): the price given is the gain */
  const tenu = (k, tok, prix, x = {}) => A.ordreAgent({ ...base(k), lignes: rang(k, { [tok]: prix }), tenues: { [tok]: 0.05 }, couts: { [tok]: 5 }, ...x });
  const vend = (r, tok) => !!(r.ordre && r.ordre.side === 'sell' && r.ordre.token === tok);
  t('exit: the thresholds are named constants (+3 % / -3 % / 24 hours)', A.AGENT_EXIT.takeGainPct === 3 && A.AGENT_EXIT.cutLossPct === -3 && A.AGENT_EXIT.maxHoldHours === 24 && Object.isFrozen(A.AGENT_EXIT));
  const g = tenu(7, STK, 103.5);
  t('exit: up 3.5 % -> sold, the whole position, "takes its gain (+3.5 %)"', vend(g, STK) && g.ordre.qte === 0.05 && g.pourquoi === 'takes its gain (+3.5 %)' && g.decision.action === 'sell', JSON.stringify(g));
  const p = tenu(7, STK, 96.5);
  t('exit: down 3.5 % -> sold, "cuts its loss (-3.5 %)"', vend(p, STK) && p.pourquoi === 'cuts its loss (-3.5 %)', JSON.stringify(p));
  let parSortie = 0; for (let k = 1; k <= 400; k++) { const r = tenu(k, STK, 101, { depuis: { [STK]: k - 5 } }); if (/takes its gain|cuts its loss|back to USDC/.test(r.pourquoi)) parSortie++; }
  t('exit: up 1 % and held 5 hours -> never sold by the exit rule (0 of 400 hours)', parSortie === 0, parSortie + ' of 400');
  const h = tenu(100, STK, 101, { depuis: { [STK]: 76 } });
  t('exit: up 1 % and held 24 hours -> sold, "held 24 hours: back to USDC (+1.0 %)"', vend(h, STK) && h.pourquoi === 'held 24 hours: back to USDC (+1.0 %)', JSON.stringify(h));
  t('exit: held 23 hours is not yet 24; a hold time that is not recorded is never guessed', !/back to USDC/.test(tenu(100, STK, 101, { depuis: { [STK]: 77 } }).pourquoi) && !/back to USDC/.test(tenu(100, STK, 101, { depuis: {} }).pourquoi) && !/back to USDC/.test(tenu(100, STK, 101, { depuis: { [STK]: 'x' } }).pourquoi));
  let nHors = 0; for (let k = 1; k <= 400; k++) if (vend(tenu(k, HORS, 105), HORS)) nHors++;
  console.log('      held token NOT in `stocks`, up 5 %: sold ' + nHors + ' of 400 hours (0 of 400 before the rule, at +20 %)');
  t('exit: a held token the Market cannot buy this hour, up 5 % -> sold 400 of 400 hours', nHors === 400, nHors + ' of 400');
  let nSans = 0; for (let k = 1; k <= 400; k++) { const r = tenu(k, HORS, 150, { couts: {} }); if (r.ordre && r.ordre.side === 'sell') nSans++; }
  t('exit: no recorded cost -> never sold (0 of 400), even up 50 %', nSans === 0, nSans + ' of 400');
  const sansCoutTenu = tenu(100, HORS, 150, { couts: {}, depuis: { [HORS]: 10 } });
  t('exit: no recorded cost and held 90 hours -> still not sold (the hold rule needs a cost too)', !(sansCoutTenu.ordre && sansCoutTenu.ordre.side === 'sell') && !/back to USDC/.test(sansCoutTenu.pourquoi), JSON.stringify(sansCoutTenu));
  const sansPrix = A.ordreAgent({ ...base(7), lignes: lignes(7), tenues: { [HORS]: 0.05 }, couts: { [HORS]: 1 }, depuis: { [HORS]: 0 } });
  t('exit: no price in the market rows -> skipped (no invented price), the brain decides as usual', !(sansPrix.ordre && sansPrix.ordre.token === HORS) && !/takes its gain|cuts its loss|back to USDC/.test(sansPrix.pourquoi));
  const plein = tenu(7, HORS, 105, { jour: { day: dayOf(1e12 + 7 * 3.6e6), today: 3 } });
  t('exit: the trades-per-day limit blocks it (no order, and it says so)', plein.ordre === null && plein.pourquoi === 'your trades-per-day limit is reached' && plein.decision.cible === HORS);
  t('exit: replay — the same inputs give the same output, 3 cases', [g, p, h].every((r, i) => JSON.stringify(r) === JSON.stringify([tenu(7, STK, 103.5), tenu(7, STK, 96.5), tenu(100, STK, 101, { depuis: { [STK]: 76 } })][i])));
  const deux = (ordre) => A.ordreAgent({ ...base(7), lignes: rang(7, { [HORS]: 110, [HORS2]: 110 }), tenues: Object.fromEntries(ordre.map((a) => [a, 0.05])), couts: { [HORS]: 5, [HORS2]: 5 } });
  t('exit: two holdings to sell -> the lower address first, whatever their order in the wallet', vend(deux([HORS, HORS2]), HORS2) && vend(deux([HORS2, HORS]), HORS2));
  const stopD = tenu(7, STK, 110, { base: 100, valeur: 75 });
  t('exit: the loss auto-stop still comes first', stopD.stop === true && stopD.ordre === null);
}
/* ══ 2026-11-22 — (6) THE MARKET'S OWN VERDICT, THE OWNER'S PACE AND THE COST CAP (owner: "when I pick a stock like NIOc the agent doesn't
 *   trade it — limited choice"; "'One decision an hour' is not good, it's just a fixed hour"). Pure helpers, each RUN; then MUTANTS of
 *   agent-bloc.js itself, each loaded from a temp copy (its imports made absolute, so a mutant is never "killed" by a missing module)
 *   and shown red on the checks that need the line it lost. ══ */
const verifs = (M) => {
  const T7 = adr(0x70), T8 = adr(0x80), T3 = adr(0x30), R6 = adr(0x60), X9 = adr(0x90), T4 = adr(0x40);
  const table = new Set([T7, T8, T4]) /* the pool table minus the refused pools (T3 is refused) */, registre = new Set([T7, T8, T3, T4, R6]);
  const liste = [
    { adr: T7, table: true, route: 'ACHETABLE', meilleure: null, perteBps: 12, perteNeuveBps: null },
    { adr: R6.toUpperCase().replace('0X', '0x'), table: false, route: 'SANS_POOL_ROUTEUR', meilleure: 'aero-new', perteBps: null, perteNeuveBps: 10 },
    { adr: T3, table: true, route: 'ACHETABLE', meilleure: 'aero-new', perteBps: 900, perteNeuveBps: 8 },
    { adr: T8, table: true, route: 'ECART', meilleure: 'aero-new', perteBps: 700, perteNeuveBps: 250 },
    { adr: X9, table: false, route: null, meilleure: 'aero-new', perteBps: null, perteNeuveBps: 5 },
    { adr: T4, table: true, route: 'ACHETABLE', meilleure: 'aero-new', perteBps: 30, perteNeuveBps: null },
    { adr: adr(0x55), table: true, route: 'ECART', meilleure: null, perteBps: 5, perteNeuveBps: 5 }, null, { adr: 'nope', route: 'ACHETABLE', table: true },
  ];
  const a = M.achetablesMarche(liste, { table, registre }), j = (x) => JSON.stringify(x === undefined ? null : x);
  const f = M.filtreCout(a, 100), f0 = M.filtreCout(new Map([[T7, { via: 'table', coutBps: null }], [T8, { via: 'aero-new', coutBps: 100 }], [T4, { via: 'table', coutBps: 101 }], [R6, { via: 'aero-new' }]]), 100);
  const c60 = M.creneau(Date.UTC(2026, 10, 22, 16, 30, 0), 60), c5 = M.creneau(Date.UTC(2026, 10, 22, 16, 33, 20), 5), c1 = M.creneau(Date.UTC(2026, 10, 22, 16, 33, 59), 1), c1b = M.creneau(Date.UTC(2026, 10, 22, 16, 34, 0), 1);
  /* held since hour 100, now hour 124: sold at EVERY pace (the slot number is in the tens of millions at a 1-minute pace) */
  const tenuA = (tick, heure) => M.ordreAgent({ tick, heure, lignes: [{ adr: STK, prix: 100, liq: 0 }], bloc: BLOC, stocks: new Set(), tenues: { [STK]: 1 }, couts: { [STK]: 100 }, depuis: { [STK]: 100 },
    usdc: 0, jour: {}, maintenant: 1, today: '2026-11-22', caps, base: 100, valeur: 100 });
  const vendu = (r) => !!(r.ordre && r.ordre.side === 'sell' && r.ordre.token === STK);
  /* 2026-11-23 — THE COST CAP READS THE CHEAPEST VENUE: a table stock whose newer-factory pool also passes (`neuvePasseBps`) */
  const U1 = adr(0xa1), U2 = adr(0xa2), U3 = adr(0xa3), U4 = adr(0xa4), U5 = adr(0xa5), U6 = adr(0xa6);
  const b = M.achetablesMarche([
    { adr: U1, table: true, route: 'ACHETABLE', perteBps: 29, neuvePasseBps: 4 },     /* the newer factory is cheaper */
    { adr: U2, table: true, route: 'ACHETABLE', perteBps: 6, neuvePasseBps: 8 },      /* the table is cheaper */
    { adr: U3, table: true, route: 'ACHETABLE', perteBps: 7, neuvePasseBps: 7 },      /* the same: the table */
    { adr: U4, table: true, route: 'ACHETABLE', perteBps: 29, neuvePasseBps: 4 },     /* not in the app's stock list: the table's own figure */
    { adr: U5, table: true, route: 'ACHETABLE', perteBps: null, neuvePasseBps: 4 },   /* the table not measured: not measured, never the other's */
    { adr: U6, table: true, route: 'ACHETABLE', perteBps: 29, neuvePasseBps: '' },    /* an empty figure is no figure */
  ], { table: new Set([U1, U2, U3, U4, U5, U6]), registre: new Set([U1, U2, U3, U5, U6]) });
  const fb = M.filtreCout(b, 10);
  return {
    viaTable: j(a.get(T7)) === j({ via: 'table', coutBps: 12, coutTableBps: 12, moinsCher: 'table' }) && j(a.get(T4)) === j({ via: 'table', coutBps: 30, coutTableBps: 30, moinsCher: 'table' }),
    moinsCherNeuve: j(b.get(U1)) === j({ via: 'table', coutBps: 4, coutTableBps: 29, moinsCher: 'aero-new' }),
    moinsCherTable: j(b.get(U2)) === j({ via: 'table', coutBps: 6, coutTableBps: 6, moinsCher: 'table' }) && j(b.get(U3)) === j({ via: 'table', coutBps: 7, coutTableBps: 7, moinsCher: 'table' }),
    moinsCherHorsListeJamais: j(b.get(U4)) === j({ via: 'table', coutBps: 29, coutTableBps: 29, moinsCher: 'table' }),
    moinsCherTableNonMesuree: j(b.get(U5)) === j({ via: 'table', coutBps: null, coutTableBps: null, moinsCher: 'table' }) && j(b.get(U6)) === j({ via: 'table', coutBps: 29, coutTableBps: 29, moinsCher: 'table' }),
    /* the cap (10 bps) lets U1 through thanks to its cheaper venue, and keeps out the 29 bps ones and the unmeasured one */
    plafondSurLeMoinsCher: fb.ok.has(U1) && fb.ok.has(U2) && fb.ok.has(U3) && fb.ok.size === 3 && fb.trop.get(U4) === 29 && fb.trop.get(U5) === null && fb.trop.get(U6) === 29,
    viaNeuve: j(a.get(R6)) === j({ via: 'aero-new', coutBps: 10 }) && j(a.get(T8)) === j({ via: 'aero-new', coutBps: 250 }),
    tableRefuseeJamais: !a.has(T3),
    horsListeJamais: !a.has(X9),
    quatreSeulement: a.size === 4 && !a.has(adr(0x55)),
    listeAbsente: M.achetablesMarche(null, { table, registre }).size === 0 && M.achetablesMarche(liste, {}).size === 0,
    coutSousLePlafond: f.ok.has(T7) && f.ok.has(R6) && f.ok.has(T4) && f.ok.size === 3 && f.trop.get(T8) === 250 && f.trop.size === 1,
    coutAuPlafondPasse: f0.ok.has(T8) && !f0.ok.has(T4) && f0.trop.get(T4) === 101,
    coutNonMesureJamais: !f0.ok.has(T7) && f0.trop.get(T7) === null && !f0.ok.has(R6) && f0.trop.get(R6) === null,
    plafondIllisibleRienNAchete: M.filtreCout(a, 0).ok.size === 0 && M.filtreCout(a, NaN).ok.size === 0 && M.filtreCout(a, undefined).ok.size === 0 && M.filtreCout(null, 100).ok.size === 0,
    cadenceBornes: M.cadenceMin(1) === 1 && M.cadenceMin(60) === 60 && M.cadenceMin(0) === 60 && M.cadenceMin(61) === 60 && M.cadenceMin(-5) === 60 && M.cadenceMin('abc') === 60 && M.cadenceMin(undefined) === 60 && M.cadenceMin(2.4) === 2,
    creneauHeure: c60.slot === c60.heure && c60.slot === Math.floor(Date.UTC(2026, 10, 22, 16, 30, 0) / 3600000) && c60.tick === c60.heure * 60 && c60.pas === 60,
    creneauCinqMinutes: c5.pas === 5 && c5.slot === Math.floor(Date.UTC(2026, 10, 22, 16, 30, 0) / 300000) && c5.tick === Date.UTC(2026, 10, 22, 16, 30, 0) / 60000 && c5.heure === c60.heure,
    creneauMinute: c1.tick === Date.UTC(2026, 10, 22, 16, 33, 0) / 60000 && c1b.slot === c1.slot + 1 && c1b.tick === c1.tick + 1,
    /* the saved decision's key keeps growing when the pace changes: hour -> 5 minutes -> 1 minute, each later one above the earlier */
    cleCroissante: c60.tick <= c5.tick && c5.tick < c1.tick && M.creneau(Date.UTC(2026, 10, 22, 17, 30, 0), 60).tick > c1.tick && M.creneau(Date.UTC(2026, 10, 22, 16, 40, 0), 5).tick > c1.tick,
    texte: M.texteCadence(60) === 'one decision an hour' && M.texteCadence(1) === 'one decision a minute' && M.texteCadence(15) === 'one decision every 15 minutes' && M.texteCadence(0) === 'one decision an hour',
    tenuEnHeuresAToutePace: vendu(tenuA(29_800_000, 124)) && /^held 24 hours: back to USDC/.test(tenuA(29_800_000, 124).pourquoi) && !vendu(tenuA(29_800_000, 123)) && vendu(tenuA(124, undefined)) && !vendu(tenuA(123, undefined)),
    /* the rows the brain reads: a stock bought through the newer factory has at least the depth its verdict measured; nothing else moves */
    lignesNeuveAuPlancher: (() => { const L0 = [{ adr: R6, liq: 9702, prix: 5 }, { adr: T7, liq: 9000, prix: 5 }, { adr: T8, liq: 250000, prix: 5 }, { adr: X9, liq: 10, prix: 5 }, { adr: T3, liq: 1, prix: 5 }];
      const gel = JSON.stringify(L0), L1 = M.lignesProfondes(L0, a), q = (x) => L1.find((l) => l.adr === x).liq;
      return q(R6) === M.LIQ_MIN_USD && q(T7) === 9000 && q(T8) === 250000 && q(X9) === 10 && q(T3) === 1 && JSON.stringify(L0) === gel && L1.length === 5 && M.lignesProfondes(null, a).length === 0 && M.lignesProfondes(L0, null)[0].liq === 9702; })(),
    /* …and that is what lets the brain pick it: with the feed's 9,702 it is never a target, with its measured depth it is bought */
    brainPickNeuve: (() => { const rows = (liq) => [{ adr: BLOC, sym: 'ME', prix: 1, liq: 50000, ch1: 0, ch24: 0, vol24: 1e5, agent: true }, { adr: R6, sym: 'NEWc', prix: 57, liq, ch1: 4, ch24: 3, vol24: 1e7, agent: false }];
      const achats = (L) => { let k = 0; for (let i = 1; i <= 400; i++) { const r = M.ordreAgent({ ...base(i), lignes: L, stocks: new Set([R6]) }); if (r.ordre && r.ordre.side === 'buy' && r.ordre.token === R6) k++; } return k; };
      const brut = rows(9702); return achats(brut) === 0 && achats(M.lignesProfondes(brut, a)) > 0; })(),
    defauts: M.CADENCE.minMin === 1 && M.CADENCE.maxMin === 60 && M.CADENCE.defautMin === 60 && M.CADENCE.tradesJourMax === 1000 && M.COUT_MAX_DEFAUT_BPS === 100,
  };
};
{
  const v0 = verifs(A);
  for (const [k, v] of Object.entries(v0)) t('(6) ' + k, v === true);
  if (!process.argv[2]) {
    const { readFileSync, writeFileSync, mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const ici = new URL('./', import.meta.url);
    const src = readFileSync(new URL('./agent-bloc.js', ici), 'utf8').replace(/from '\.\/([^']+)'/g, (_, f) => "from '" + new URL('./' + f, ici).href + "'");
    const dir = mkdtempSync(join(tmpdir(), 'agent-bloc-mut-'));
    const mutants = [
      ['a refused table pool is bought on', 'if (table && table.has(a)) {', 'if (true) {', ['tableRefuseeJamais']],
      /* 2026-11-23 — the cheapest venue in the cost cap */
      ['the cost cap ignores the cheaper venue (the figure of before)', 'coutBps: neuf ? n : t,', 'coutBps: t,', ['moinsCherNeuve', 'plafondSurLeMoinsCher']],
      ['the newer factory\'s figure is taken even when it is not lower', '&& t !== null && n < t;', '&& t !== null;', ['moinsCherTable']],
      ['a table cost not measured is replaced by the newer factory\'s', '&& t !== null && n < t;', '&& (t === null || n < t);', ['moinsCherTableNonMesuree', 'plafondSurLeMoinsCher']],
      ['a stock the app does not list takes the newer factory\'s figure', "registre && registre.has(a) && x.neuvePasseBps !== '' ? bps(x.neuvePasseBps) : null", "x.neuvePasseBps !== '' ? bps(x.neuvePasseBps) : null", ['moinsCherHorsListeJamais', 'plafondSurLeMoinsCher']],
      ['an empty figure counts as 0 bps', "registre && registre.has(a) && x.neuvePasseBps !== '' ? bps(x.neuvePasseBps) : null", 'registre && registre.has(a) ? bps(x.neuvePasseBps) : null', ['moinsCherTableNonMesuree']],
      ['a stock the app does not list is bought through the newer factory', "if (x.meilleure === 'aero-new' && registre && registre.has(a))", "if (x.meilleure === 'aero-new')", ['horsListeJamais']],
      ['the newer factory is not accepted (the old 11-stock list)', "if (x.meilleure === 'aero-new' && registre && registre.has(a)) out.set(", 'if (false) out.set(', ['viaNeuve']],
      ['the cost cap is not applied', '&& Number(c) <= cap) ok.add(a)', ') ok.add(a)', ['coutSousLePlafond', 'coutAuPlafondPasse']],
      ['a cost not measured counts as cheap', 'if (cap > 0 && c !== null && c !== undefined && Number.isFinite(Number(c))', 'if (cap > 0 && Number.isFinite(Number(c))', ['coutNonMesureJamais']],
      ['the cost at the cap is refused (< for <=)', '&& Number(c) <= cap) ok.add(a)', '&& Number(c) < cap) ok.add(a)', ['coutAuPlafondPasse']],
      ['a pace of 0 minutes is accepted', 'Math.round(n) >= CADENCE.minMin &&', 'Math.round(n) >= 0 &&', ['cadenceBornes']],
      ['a pace above 60 minutes is accepted', '&& Math.round(n) <= CADENCE.maxMin ?', '?', ['cadenceBornes']],
      ['the saved key is the slot number (it would shrink when the pace slows)', 'return { pas, slot, tick: slot * pas,', 'return { pas, slot, tick: slot,', ['creneauHeure', 'creneauCinqMinutes', 'cleCroissante']],
      ['"held N hours" counted in slots, not hours', '? heure - depuis[a] : null', '? tick - depuis[a] : null', ['tenuEnHeuresAToutePace']],
      ['the measured depth is not given to the rows (the brain never picks a stock whose feed row is thin)', "return v && v.via === 'aero-new' && !(Number(l.liq) >= LIQ_MIN_USD) ? { ...l, liq: LIQ_MIN_USD } : l;", 'return l;', ['lignesNeuveAuPlancher', 'brainPickNeuve']],
      ['EVERY buyable row is given the floor (a table stock too)', "return v && v.via === 'aero-new' && !(Number(l.liq) >= LIQ_MIN_USD)", 'return v && !(Number(l.liq) >= LIQ_MIN_USD)', ['lignesNeuveAuPlancher']],
      ['every pace is said "an hour"', "return pas === 60 ? 'one decision an hour'", "return pas >= 1 ? 'one decision an hour'", ['texte']],
    ].filter((m) => m[3].length);
    let n = 0;
    for (const [nom, de, vers, attendus] of mutants) {
      const mute = src.replace(de, vers), f = join(dir, 'm' + (n++) + '.mjs');
      let rouges = null, charge = true;
      if (mute !== src) { writeFileSync(f, mute); try { const M = await import(pathToFileURL(f).href); rouges = Object.entries(verifs(M)).filter(([, v]) => v !== true).map(([k]) => k); } catch (e) { charge = false; rouges = ['(the mutant did not load: ' + String(e.message).slice(0, 80) + ')']; } }
      console.log('      mutant "' + nom + '": ' + (mute === src ? 'NOT APPLIED' : !charge ? rouges[0] : rouges.length ? 'RED on ' + rouges.join(', ') : 'SURVIVED'));
      t('(6) mutant killed by its own checks — ' + nom, mute !== src && charge && attendus.every((k) => rouges.includes(k)), 'red on: ' + (rouges || []).join(', '));
    }
  }
}
/* (1) same decision as the ghost brain, replayable */
const r1 = A.ordreAgent(base(42)), r2 = A.ordreAgent(base(42));
t('(1) replayable: the same inputs give the same decision and order', JSON.stringify(r1) === JSON.stringify(r2));

/* 2026-11-22 (Phil: "lends its idle cash — played in ghost mode" every minute): a decision a real agent cannot execute is said as a wait,
 *   with its true reason and the best move seen — never "ghost mode" */
{
  const S = (n) => '0x' + String(n).repeat(40).slice(0, 40);
  const lg = (ch1, ch24) => [{ adr: S(1), sym: 'NVDAc', prix: 180, liq: 50000, ch1, ch24, agent: false }, { adr: S(2), sym: 'AAPLc', prix: 230, liq: 50000, ch1: null, ch24: null, agent: false }, { adr: S(9), sym: 'BLK', prix: 1, liq: 50000, ch1: 5, ch24: 5 }];
  const run = (ch1, ch24, tick = 7) => A.ordreAgent({ tick, lignes: lg(ch1, ch24), bloc: S(9), stocks: new Set([S(1), S(2)]), usdc: 10, caps: { parTrade: 1, tradesParJour: 10, volume24h: 100, stopPertePct: 15 }, today: 'd', jour: {} });
  const calme = run(0.3, -0.5);
  t('(w) a flat market: no order, "waits: no stock … up more than 1 %", the best move named with both changes, never "ghost mode"',
    calme.ordre === null && /^waits: no stock it may buy is up more than 1 % this hour and up over 24 h \(best now: NVDAc \+0\.3 % this hour, -0\.5 % over 24 h\)$/.test(calme.pourquoi), calme.pourquoi);
  let tire = null, achat = null; for (let k = 1; k <= 60 && !(tire && achat); k++) { const r = run(1.6, 0.4, k); if (r.ordre && r.ordre.side === 'buy') achat = r; else if (/^waits this turn: its brain draws/.test(r.pourquoi || '')) tire = r; }
  t('(w) NVDAc up 1.6 % / 24 h up: some turns it buys NVDAc, the others say the drawn target was not up enough — not "no stock is up"', !!achat && achat.ordre.token === S(1) && !!tire, JSON.stringify([achat && achat.pourquoi, tire && tire.pourquoi]));
  t('(w) a stock with no 1 h change read is not named as the best move', /best now: NVDAc/.test(calme.pourquoi) && !/AAPLc/.test(calme.pourquoi));
  const src = (await import('node:fs')).readFileSync(new URL('./agent-bloc.js', import.meta.url), 'utf8');
  t('(w) no "played in ghost mode" sentence is left in what the agent writes', !/played in ghost mode/.test(src));
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
