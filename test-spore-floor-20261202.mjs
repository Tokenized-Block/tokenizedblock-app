/* test-spore-floor-20261202.mjs -- the 0.50 USDC trade floor of a v1.7 Spore's stock vaults, and the family after an Upgrade. Pure.
 * AFFIRME: with minTrade 500000 a vault of 0.60 buys, holds by value (a dear stock under 0.01 share is seen) and sells whole under 0.50;
 *   without it, the same inputs keep the 1 USDC behaviour and the same decision input; the body brain uses the same floor; a child stays in
 *   the family after its parents moved.  NE PROUVE PAS: a trade on mainnet (AgentVault v1.7 fork tests are in forge-spore). */
import { soldInCycle, holdInput, holdFromInput, tradeArgs, floorFromInput, decisionHash, verifyTrade } from './agent-vault.js';
import { breedReserve, decideSoloOpen, stakedOpen, REBUY_REST_S, floorOf, keptVaultMin, decideConcentrate, decideBody, MIN_TRADE_USDC, KEPT_MIN_BUY, genome } from './spore.js';
import { families } from './spore-look.js';
import { familyGraph, familyCards } from './spore-family.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + JSON.stringify(d ?? null, (k, v) => (typeof v === 'bigint' ? String(v) : v))); } };
const ST = '0x' + 'b2'.repeat(20), OW = '0x' + '11'.repeat(20), now = 1796212000;
const caps = { perTradeUsdc: 1000000000n, volume24hUsdc: 1000000000n, tradesPerDay: 24, cooldown: 3600, reverseDelay: 3600, stopLossBps: 2000, slippageBps: 50 };
const st = (usdc, stock, value) => ({ status: 1, usdcBalance: usdc, stockBalance: stock, priced: true, valueAtTwap: value, base: 600000n, caps, tradesToday: 0, volume24h: 0n, lastDir: 0, lastTradeAt: 0n, nextTradeAt: 0n, nextReverseAt: 0n });
const rule = (m) => ({ strategy: 'hold', sellLossPct: 5, takeProfitPct: 5, keepBps: 0, at: null, ...(m ? { minTrade: m } : {}) });
const run = (m, s, prix, cost = 0, sold = false) => {
  const x = holdInput({ tick: 1, owner: OW, stock: ST, row: { adr: ST, prix, ret24: 0, vol24: 1e6, tvl: 1e6, feePpm: 500, symbole: 'S' }, achetable: true, st: s, cost, nowSec: now, rule: rule(m), sold });
  const r = holdFromInput(x); return { x, r, ...tradeArgs(r, x, { nowSec: now }) };
};
const b17 = run(500000, st(600000n, 0n, 600000n), 700), b16 = run(null, st(600000n, 0n, 600000n), 700);
t('0.60 USDC: a v1.7 vault buys 0.60, an earlier one does not', b17.args && b17.args.buy && b17.args.amountIn === 600000n && !b16.args, [b17, b16]);
t('0.49 USDC: not even a v1.7 vault buys', !run(500000, st(490000n, 0n, 490000n), 700).args);
t('the input records the floor only on v1.7 (older records hash as before); another value is ignored', b17.x.minTrade === 500000 && !('minTrade' in b16.x) && floorFromInput(b16.x) === 1000000n && !('minTrade' in run(1, st(600000n, 0n, 600000n), 700).x));
const tr = { decisionHash: decisionHash(b17.x), buy: true, amountIn: 600000n };
t('verifyTrade replays the 0.60 buy from its record', verifyTrade(tr, { input: b17.x }).verdict === 'MATCH', verifyTrade(tr, { input: b17.x }));
/* 0.57 USDC of a 700 USDC stock = 81,428 units, under STOCK_DUST: cost 0.50, take-profit 5 % passed */
const s17 = run(500000, st(0n, 81428n, 570000n), 700, 0.5), s16 = run(null, st(0n, 81428n, 570000n), 700, 0.5);
t('a dear stock under 0.01 share: the v1.7 vault sells it whole, the earlier one does not see it', s17.args && !s17.args.buy && s17.args.amountIn === 81428n && !s16.args, [s17, s16]);
const low17 = run(500000, st(0n, 60000n, 420000n), 700, 0.5);
t('worth 0.42 after a loss: sold whole (the contract allows a whole sale under the floor)', low17.args && low17.args.amountIn >= 59999n /* 1 unit of float rounding: still whole for the contract */, low17);
t('a big earlier vault is unchanged: 5 USDC buys 5', run(null, st(5000000n, 0n, 5000000n), 100).args.amountIn === 5000000n);
/* the body */
const dna = BigInt('0x9142392b284a03e6fd5d503cfd5bb9f58652eb439adc47d870d1acd9e5e069c0');
t('floorOf: 1 USDC without minTrade, 0.50 with it; keptVaultMin halves with it', floorOf({}) === MIN_TRADE_USDC && floorOf({ minTrade: 500000n }) === 500000n && keptVaultMin(dna, 500000n) * 2n - keptVaultMin(dna) <= 1n && keptVaultMin(dna) > KEPT_MIN_BUY);
const V = (u) => ({ address: '0x' + 'cc'.repeat(20), status: 1, usdcBalance: u, stockBalance: 0n, priced: true, valueAtTwap: u, tradeCount: 0n, base: u, stopLossBps: 2000 });
const body = (o) => ({ address: '0x' + 'dd'.repeat(20), owners: [OW], dna, grownCount: 3, pickCount: 3, picks: [0, 1, 2], weightsBps: [4000, 3000, 3000], commitBlock: 1, principal: 1900000n, cash: 0n, breedLeft: 0, breedMaxUsdc: 0n,
  asleep: false, betAdmitted: true, betPerBet: 100000n, pullDay: 0n, pulledToday: 0n, vaults: [V(700000n), V(600000n), V(600000n)], stage: 'adult', ...o });
const a16 = decideBody(body({}), 10, now), a17 = decideBody(body({ minTrade: 500000n }), 10, now);
t('1.90 USDC in vaults of 0.60-0.70: an earlier body empties them into its bet pot as dust, a v1.7 body does not call them dust', a16.kind === 'pull' && /trade floor/.test(a16.why) && !/trade floor/.test(a17.why), [a16, a17]);
const c16 = decideConcentrate(body({ stage: 'young', betAdmitted: false }), now), c17 = decideConcentrate(body({ stage: 'young', betAdmitted: false, minTrade: 500000n }), now);
t('a growing child of 1.90: one vault kept before, all three on v1.7', c16.kept.length === 1 && c17.kept.length === 3, [c16, c17]);
/* money in open bets */
{ const b = body({ minTrade: 500000n, cash: 0n, vaults: [V(400000n), V(400000n), V(400000n)] }), sl = (x) => decideBody(x, 10, now).kind;   /* 1.20 of 1.90 = 63 % */
  t('63 % with nothing in bets: it hibernates; with 0.50 in open bets (89 %): it does not', sl(b) === 'sleep' && sl({ ...b, engaged: 500000n }) !== 'sleep', [sl(b), sl({ ...b, engaged: 500000n })]);
  t('stakedOpen: its own stakes in the markets still open only', stakedOpen(OW, [{ id: '1', agent: OW, amount: '0.10' }, { id: '2', agent: OW, amount: '1.5' }, { id: '3', agent: OW, amount: '9.00' }, { id: '1', agent: ST, amount: '5.00' }], [{ id: 1 }, { id: 2 }]) === 1600000n); }
/* crumbs and solo picks (both seen live) */
{ const near = body({ stage: 'young', betAdmitted: false, cash: 1177654n, principal: 3377938n, vaults: [V(1330000n), V(1319000n), V(0n)] }), d = decideConcentrate(near, now);
  t('a vault a few thousandths under its target gets no crumb', !(d.kind === 'feed' && d.amount < 100000n), d);
  const S = { desk: '0x' + '9a'.repeat(20), perBet: 1300000n, perDay: 3900000n, day: 0n, today: 0n, busy: false }, T = [{ pair: 1, move: 60 }, { pair: 1, move: -60 }, { pair: 2, move: 20 }, { pair: 2, move: -20 }], b = body({ cash: 5000000n, picks: [2, 5, 0], solo: S });
  t('a solo bet only on one of its own stocks, even when another moves more; none of its own moving: no bet', decideSoloOpen(b, { nowS: now, trends: T }).pair === 2 && decideSoloOpen({ ...b, picks: [5, 0] }, { nowS: now, trends: T }).kind === 'none'); }
/* a small Spore that received 1 USDC (seen live: value 2.39, principal 1.38, pot 1.45) */
{ const S = { desk: '0x' + '9a'.repeat(20), perBet: 1300000n, perDay: 3900000n, day: 0n, today: 0n, busy: false }, T = [{ pair: 3, move: 60 }, { pair: 3, move: -60 }];
  const b = body({ minTrade: 500000n, principal: 1378721n, cash: 1450016n, breedLeft: 1, breedMaxUsdc: 689360n, picks: [3, 7, 2], solo: S, vaults: [V(520000n), V(410000n), { ...V(0n), tradeCount: 0n }] }), d = decideBody(b, 10, now);
  t('no solo bet of 54 % of it; the same bet is fine on a Spore worth 8', decideSoloOpen(b, { nowS: now, trends: T }).kind === 'none' && decideSoloOpen({ ...b, vaults: [V(4000000n), V(2000000n), V(700000n)] }, { nowS: now, trends: T }).kind === 'soloFund', decideSoloOpen(b, { nowS: now, trends: T }));
  t('breedReserve: an allowance under 1 USDC can never breed, nothing is kept for it', breedReserve(b) === 0n && breedReserve({ breedLeft: 1, breedMaxUsdc: 1000000n }) === 1000000n && breedReserve({ breedLeft: 0, breedMaxUsdc: 5000000n }) === 0n);
  t('its surplus fills a stock vault, even while another one is dust; without surplus the dust still goes to the pot', d.kind === 'feed' && d.amount >= 500000n && decideBody({ ...b, cash: 300000n }, 10, now).kind === 'pull' && decideBody({ ...b, vaults: [V(520000n), { ...V(510000n) }, V(0n)] }, 10, now).kind === 'feed', d); }
/* the rest after a sale */
{ const T = (b, buy, li = 0) => ({ blockNumber: b, logIndex: li, buy, decisionHash: '0x' + 'ab'.repeat(32) }), ses = (...x) => ({ lastStart: { blockNumber: 10, logIndex: 0 }, trades: x });
  const q = (s, o) => soldInCycle(s, { nowSec: 100000, lastTradeAt: 90000, restS: REBUY_REST_S, holds: false, ...o });
  t('just sold out: resting; 12 h later: a new cycle; still holding: finishes its exit whatever the time', q(ses(T(20, true), T(30, false))) && !q(ses(T(20, true), T(30, false)), { nowSec: 90000 + REBUY_REST_S }) && q(ses(T(20, true), T(30, false)), { nowSec: 900000, holds: true }));
  t('it bought again after its rest: its last trade is a buy, so nothing is sold back', !q(ses(T(20, true), T(30, false), T(40, true)), { holds: true }));
  t('a sale before the last Start, no trade, or an unread time never restarts a buy early', !q(ses(T(5, false))) && !q(ses()) && q(ses(T(20, false)), { lastTradeAt: 0n, nowSec: 9e9 })); }
/* the family */
const A = (c) => '0x' + c.repeat(40), sp = (a, owners, movedTo) => ({ address: a, owners, revealed: true, principal: '1', cash: '1000000', vaults: [], ...(movedTo ? { movedTo } : {}) });
const ME = A('8');
const fam = [sp(A('1'), [ME], A('4')), sp(A('2'), [ME], A('5')), sp(A('3'), [A('1'), A('2')]), sp(A('4'), [ME]), sp(A('5'), [ME])];
t('both parents upgraded: the child is still a card, under the two new bodies', familyCards(fam, ME).map((s) => s.address).includes(A('3')) && familyGraph(fam, ME).edges.filter((e) => e.kind === 'parent' && e.to === A('3')).map((e) => e.from).sort().join() === [A('4'), A('5')].join(), familyGraph(fam, ME).edges);
t('an upgraded child is drawn once, by its new body', (() => { const f2 = [...fam.map((s) => (s.address === A('3') ? { ...s, movedTo: A('6') } : s)), sp(A('6'), [A('4'), A('5')])], c = familyCards(f2, ME).map((s) => s.address); return c.includes(A('6')) && !c.includes(A('3')) && familyGraph(f2, ME).nodes.length === 3 && families(f2).length === 1; })());
t('a stranger sees no family; a movedTo loop ends', familyGraph(fam, A('9')).nodes.length === 0 && Array.isArray(familyGraph([sp(A('1'), [ME], A('2')), sp(A('2'), [ME], A('1'))], OW).nodes));
void genome;
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
