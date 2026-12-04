/* test-agent-ombre-serveur-20261123.mjs — the server-side forward shadow of the Chainlink-gap rule (agent-ombre-serveur.js) and its
 * wiring in serveur-web.js.
 * CHECKS, each RUN on the module (suite): (A) what is watched and the Multicall3 address read again from forge-std; (B) the
 *   aggregate3 calldata and its answer, against an encoder written here; (C) one tick's answers turned into prices and references
 *   (paused, failed sub-call, pool that does not hold the stock); (D) one decision per slot per pace (1, 5, 60 minutes), a slot
 *   missed at its first minute decided at the next; (E) the ledger net of the measured round trip, to the cent; no buy without a
 *   measured cost or above the maximum; (F) the read budget: its cap, the back-off on a rate limit (one send, no retry, then
 *   nothing sent), the pause after errors, yielding to the site; (G) the state kept as text and read back, a restart changing
 *   nothing; garbage starting empty; (H) pruning COUNTED (closed trades, series days), totals untouched.
 *   (M) MUTANTS of the module, each a temp copy in this folder (same imports: never "killed" by a missing module), each shown red
 *   on the check that needs the line it lost. (W) the wiring, read in serveur-web.js's source.
 * DOES NOT PROVE: the live chain answers (the local run reads them), that the rule earns money, the server's timers. */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as REAL from './agent-ombre-serveur.js';
import { FEEDS_CHAINLINK } from './reference-action.js';
import { POOLS_ACTIONS_AERODROME } from './pools-actions-aerodrome.js';
import { selecteur } from './keccak.js';

const ici = dirname(fileURLToPath(import.meta.url));
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + (typeof d === 'string' ? d : JSON.stringify(d)) : '')); } };

/* ── the test's own ABI helpers (written here, not taken from the module) ── */
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
const encodeResults = (list) => {
  const n = list.length, offs = [], bodies = []; let pos = n * 32;
  for (const r of list) { const d = r.data.replace(/^0x/, ''), len = d.length / 2, b = w(r.ok ? 1 : 0) + w(0x40) + w(len) + d.padEnd(Math.ceil(len / 32) * 64, '0'); offs.push(w(pos)); bodies.push(b); pos += b.length / 2; }
  return '0x' + w(0x20) + w(n) + offs.join('') + bodies.join('');
};
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');
const S1 = { adr: adr(0xa1), sym: 'AAA', pool: adr(0xb1), feed: adr(0xc1) }, S2 = { adr: adr(0xa2), sym: 'BBB', pool: adr(0xb2), feed: adr(0xc2) };
const STOCKS = [S1, S2], USDC = adr(0xdd);
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0); /* a Monday, on the hour: the three paces open a slot together */
const MIN = 60000;
/* sqrtPriceX96 of a pool whose token0 is the stock (18 decimals) against a 6-decimal dollar */
const sqrtFor = (usd) => BigInt(Math.floor(Math.sqrt(usd / 1e12) * 2 ** 96));
const round = (usd, at) => '0x' + w(7) + w(Math.round(usd * 1e8)) + w(Math.floor(at / 1000) - 600) + w(Math.floor(at / 1000) - 600) + w(7);
const params = (paused) => '0x' + w(10n ** 18n) + w(paused ? 1 : 0);
const slot0 = (usd) => '0x' + w(sqrtFor(usd)) + w(0) + w(0) + w(0) + w(0) + w(1);
const read = (p1, r1, p2 = p1, r2 = r1) => ({ block: 1, chainTime: 1, pools: { [S1.adr]: p1, [S2.adr]: p2 },
  refs: { [S1.adr]: { etat: 'LU', fraicheur: 'A_JOUR', prixUsd: r1 }, [S2.adr]: { etat: 'LU', fraicheur: 'A_JOUR', prixUsd: r2 } } });
const COSTS = { [S1.adr]: 10, [S2.adr]: 10 };
const close = (x, y, eps = 1e-9) => Math.abs(x - y) <= eps;

/** every pure check, run on a module (the real one, or a mutant): returns the names of the checks that fail */
async function suite(M) {
  const bad = [], c = (name, cond) => { if (!cond) bad.push(name); };
  /* (B) aggregate3 */
  const calls = [{ to: adr(1), data: '0x12345678' }, { to: adr(2), data: '0xaabbccdd' + w(5) }];
  const enc = M.encodeAggregate3(calls);
  c('B1 calldata', enc === selecteur('aggregate3((address,bool,bytes)[])') + w(0x20) + w(2) + w(0x40) + w(0x40 + 0xa0)
    + adr(1).slice(2).padStart(64, '0') + w(1) + w(0x60) + w(4) + '12345678'.padEnd(64, '0')
    + adr(2).slice(2).padStart(64, '0') + w(1) + w(0x60) + w(36) + ('aabbccdd' + w(5)).padEnd(128, '0'));
  const res = [{ ok: true, data: '0x' + w(42) }, { ok: false, data: '0x' }, { ok: true, data: '0x' + w(1) + w(2) + 'ff' }];
  const dec = M.decodeAggregate3(encodeResults(res), 3);
  c('B2 answer decoded', JSON.stringify(dec) === JSON.stringify(res));
  c('B3 wrong count is no answer', M.decodeAggregate3(encodeResults(res), 2) === null && M.decodeAggregate3(encodeResults(res).slice(0, -70), 3) === null && M.decodeAggregate3('0x', 0) === null && M.decodeAggregate3('nope', 1) === null);
  /* (C) one tick's answers */
  const metaA = encodeResults(STOCKS.flatMap((s) => [{ ok: true, data: '0x' + s.adr.slice(2).padStart(64, '0') }, { ok: true, data: '0x' + USDC.slice(2).padStart(64, '0') }, { ok: true, data: '0x' + w(8) }]));
  const resA = M.decodeAggregate3(metaA, 6), tokens = M.metaTokens(STOCKS, resA);
  c('C1 the tokens whose decimals are asked', JSON.stringify(tokens) === JSON.stringify([S1.adr, S2.adr, USDC].sort()));
  const resB = tokens.map((x) => ({ ok: true, data: '0x' + w(x === USDC ? 6 : 18) }));
  const meta = M.buildMeta(STOCKS, resA, tokens, resB);
  c('C2 meta', meta[S1.adr] && meta[S1.adr].tokenIsToken0 === true && meta[S1.adr].decimals0 === 18 && meta[S1.adr].decimals1 === 6 && meta[S1.adr].feedDecimals === 8 && !!meta[S2.adr]);
  const tickRes = (o = {}) => [{ ok: true, data: '0x' + w(123456) }, { ok: true, data: '0x' + w(Math.floor(NOW / 1000)) },
    { ok: true, data: slot0(99) }, { ok: true, data: round(100, NOW) }, { ok: true, data: params(false) }, { ok: true, data: '0x' + w(0) },
    { ok: o.slotFails !== true, data: o.slotFails ? '0x' : slot0(250.5) }, { ok: true, data: round(251, NOW) }, { ok: true, data: params(o.paused === true) },
    o.scheduled === undefined ? { ok: false, data: '0x' } : { ok: true, data: '0x' + w(o.scheduled) }];
  const rd = M.readTick(STOCKS, meta, tickRes(), Math.floor(NOW / 1000));
  c('C3 prices and references', rd.block === 123456 && close(rd.pools[S1.adr], 99, 1e-6) && close(rd.pools[S2.adr], 250.5, 1e-6) && rd.refs[S1.adr].etat === 'LU' && rd.refs[S1.adr].prixUsd === 100 && rd.refs[S1.adr].fraicheur === 'A_JOUR' && rd.refs[S2.adr].prixUsd === 251);
  const rdP = M.readTick(STOCKS, meta, tickRes({ paused: true, slotFails: true }), Math.floor(NOW / 1000));
  c('C4 paused is said, a failed pool read is absent', rdP.refs[S2.adr].fraicheur === 'FIGE_PAUSE' && !(S2.adr in rdP.pools) && close(rdP.pools[S1.adr], 99, 1e-6));
  const noPause = tickRes(); noPause[4] = { ok: false, data: '0x' };
  c('C5 no reference without the pause read', M.readTick(STOCKS, meta, noPause, Math.floor(NOW / 1000)).refs[S1.adr].etat === 'NON_LU');
  const metaBad = M.buildMeta(STOCKS, resA.map((x, i) => (i === 0 ? { ok: true, data: '0x' + adr(0x99).slice(2).padStart(64, '0') } : x)), tokens, resB);
  c('C6 a pool that does not hold the stock has no meta, so no price', !metaBad[S1.adr] && !(S1.adr in M.readTick(STOCKS, metaBad, tickRes(), Math.floor(NOW / 1000)).pools));
  c('C7 an answer of another length reads nothing', Object.keys(M.readTick(STOCKS, meta, tickRes().slice(1), 0).pools).length === 0);
  c('C8 the tick asks 2 + 4 a stock', M.tickCalls(STOCKS).length === 10 && M.tickCalls(STOCKS)[2].to === S1.pool && M.tickCalls(STOCKS)[3].to === S1.feed && M.tickCalls(STOCKS)[4].data.endsWith(S1.adr.slice(2)) && M.tickCalls(STOCKS)[5].to === S1.adr && M.tickCalls(STOCKS)[5].data === selecteur('effectiveAt()'));
  const sched = (x) => M.readTick(STOCKS, meta, tickRes({ scheduled: x }), Math.floor(NOW / 1000)).refs[S2.adr].programme;
  c('C9 the age and a scheduled multiplier update are given with the reference', rd.refs[S1.adr].ageS === 600 && rd.refs[S1.adr].programme === 'AUCUN' && rd.refs[S2.adr].programme === 'NON_LU' && sched(Math.floor(NOW / 1000) + 3600) === 'EN_ATTENTE' && sched(Math.floor(NOW / 1000) - 3600) === 'AUCUN');

  /* (D) one decision per slot per pace: 120 minutes; the pool is 1 % under at minute 0, back above from minute 3 */
  let st = M.stateEmpty(NOW);
  const decided = { 1: 0, 5: 0, 60: 0 }, sold = {};
  for (let m = 0; m < 120; m += 1) {
    const at = NOW + m * MIN, r = M.stepTick(st, read(m < 3 ? 99 : 100.5, 100), { at, stocks: STOCKS, costs: COSTS });
    st = r.state;
    for (const p of M.PACES) { const a = st.agents[String(p)][S1.adr]; if (a.dernier.at === at) decided[p] += 1; if (a.n === 1 && sold[p] === undefined) sold[p] = m; }
    if (m === 0) c('D1 the three paces buy at their first slot', M.PACES.every((p) => st.agents[String(p)][S1.adr].ouvertes[S1.adr] && st.agents[String(p)][S1.adr].ouvertes[S1.adr].usd === M.BUY_USD && st.agents[String(p)][S1.adr].dernier.action === 'buy'));
  }
  c('D2 decisions per pace', decided[1] === 120 && decided[5] === 24 && decided[60] === 2);
  c('D3 each pace sells at ITS next slot', sold[1] === 3 && sold[5] === 5 && sold[60] === 60);
  c('D4 the series row of a minute', (() => { const r = M.stepTick(M.stateEmpty(NOW), read(99, 100), { at: NOW, stocks: STOCKS, costs: COSTS }).row; return r.m === Math.floor(NOW / MIN) && JSON.stringify(r.g.AAA) === JSON.stringify([99, 100, 'A']); })());
  /* (E) the ledger: bought at 99, sold at 100.5, round trip 10 bps */
  const net = (100.5 / 99 - 1) * 100 - 0.10, a1 = st.agents['1'][S1.adr];
  c('E1 net of the round trip', a1.n === 1 && a1.gagnants === 1 && close(a1.netPct, net) && close(a1.usdNet, 10 * net / 100));
  const j = st.closed.filter((x) => x.pace === 1 && x.adr === S1.adr);
  c('E2 the closed trade is in the journal', st.closed.length === 6 && j.length === 1 && j[0].entry === 99 && j[0].exit === 100.5 && j[0].costBps === 10 && close(j[0].netPct, net, 1e-4) && j[0].in === NOW && j[0].out === NOW + 3 * MIN && a1.clos.length === 0);
  const sm = M.summary(st, M.budgetEmpty(), NOW + 120 * MIN, { stocks: STOCKS, costs: COSTS });
  c('E3 the summary per pace', sm.paces.length === 3 && sm.paces.every((p) => p.trades === 2 && p.wins === 2 && p.hitRatePct === 100 && close(p.netPctPerTrade, net, 1e-4) && p.open.length === 0) && sm.ticks === 120 && sm.callsPerTick === 10);
  c('E4 the gap distribution', (() => { const g = sm.gaps[0]; return g.minutes === 120 && g.signalMinutes === 3 && close(g.minPct, -1, 1e-9) && close(g.maxPct, 0.5, 1e-9) && g.bins.reduce((x, y) => x + y, 0) === 120 && g.bins[1] + g.bins[2] === 3 && g.bins[12] + g.bins[13] === 117 &&g.entryThresholdPct === -0.35 && g.referenceStates.A_JOUR === 120; })());
  const noCost = M.stepTick(M.stateEmpty(NOW), read(90, 100), { at: NOW, stocks: STOCKS, costs: { [S2.adr]: 150 } }).state;
  c('E5 no buy without a measured round trip, nor above the maximum', M.PACES.every((p) => !Object.keys(noCost.agents[String(p)][S1.adr].ouvertes).length && !Object.keys(noCost.agents[String(p)][S2.adr].ouvertes).length) && noCost.gaps[S1.adr].costUnread === 1);
  const unread = M.stepTick(M.stateEmpty(NOW), { block: 1, chainTime: 1, pools: {}, refs: {} }, { at: NOW, stocks: STOCKS, costs: COSTS }).state;
  c('E6 nothing read, nothing bought, and it is counted unread', !Object.keys(unread.agents['1'][S1.adr].ouvertes).length && unread.gaps[S1.adr].unread === 1 && unread.gaps[S1.adr].n === 0);
  const late = M.stepTick(M.stateEmpty(NOW), read(99, 100), { at: NOW + 1 * MIN, stocks: STOCKS, costs: COSTS }).state;
  c('D5 a slot whose first minute was missed is decided at the next', !!late.agents['60'][S1.adr].ouvertes[S1.adr]);
  const st0 = M.stateEmpty(NOW), frozen = JSON.stringify(st0); M.stepTick(st0, read(99, 100), { at: NOW, stocks: STOCKS, costs: COSTS });
  c('D6 the state given is never changed', JSON.stringify(st0) === frozen);

  /* (F) the read budget */
  let g = M.budgetEmpty();
  for (let i = 0; i < M.BUDGET.maxPerMinute; i += 1) { c('F1 under its cap it may send', M.budgetMaySend(g, NOW + i).ok === true); g = M.budgetNote(g, NOW + i, 'ok'); }
  c('F1 its own cap a minute', M.budgetMaySend(g, NOW + 10).ok === false && M.budgetMaySend(g, NOW + 60001).ok === true);
  let b = M.budgetEmpty(); const pauses = [];
  for (let i = 0, at = NOW; i < 7; i += 1) { b = M.budgetNote(b, at, 'limited'); pauses.push((b.pausedUntil - at) / MIN); at = b.pausedUntil; }
  c('F2 back-off on a rate limit: 2 min doubling, 1 hour at most', JSON.stringify(pauses) === JSON.stringify([2, 4, 8, 16, 32, 60, 60]) && M.budgetMaySend(b, b.pausedUntil - 1).ok === false && /backing off/.test(M.budgetMaySend(b, b.pausedUntil - 1).why));
  const b2 = M.budgetNote(b, b.pausedUntil, 'ok');
  c('F3 a served read ends the run', b2.runLimited === 0 && M.budgetNote(b2, b2.pausedUntil + MIN, 'limited').pausedUntil - (b2.pausedUntil + MIN) === 2 * MIN);
  let e = M.budgetEmpty(); e = M.budgetNote(e, NOW, 'error'); e = M.budgetNote(e, NOW + MIN, 'error');
  c('F4 three errors in a row pause 5 min', e.pausedUntil === 0 && M.budgetNote(e, NOW + 2 * MIN, 'error').pausedUntil === NOW + 2 * MIN + 5 * MIN);
  const H = (aOk, aLim, bOk, bLim) => ({ a: { ok: aOk, limited: aLim }, b: { ok: bOk, limited: bLim } });
  c('F5 the site pressed: every host refuses more than it serves', M.sitePressed(H(100, 5, 50, 0), H(104, 15, 50, 0)) === true      /* a: +4 served / +10 refused, b silent */
    && M.sitePressed(H(100, 5, 50, 0), H(104, 4005, 90, 3)) === false                                                               /* a refuses 4,000 but b serves 40 / 3: a healthy host is at hand */
    && M.sitePressed(H(100, 5, 50, 0), H(130, 15, 50, 0)) === false && M.sitePressed(H(0, 0, 0, 0), H(0, 9, 0, 0)) === false         /* served more / under the floor */
    && M.sitePressed(null, H(1, 99, 0, 0)) === false && M.sitePressed({}, H(0, 6, 0, 6)) === true);
  /* runTick against a chain made here */
  const chain = (o = {}) => { const sent = []; const call = async (to, data) => {
    sent.push(data);
    if (o.limitedFrom !== undefined && sent.length > o.limitedFrom) { const x = new Error('rate limit'); x.limited = true; throw x; }
    if (to.toLowerCase() !== M.MULTICALL3.toLowerCase()) throw new Error('not the multicall');
    if (data === M.encodeAggregate3(M.metaCallsA(STOCKS))) return metaA;
    if (data === M.encodeAggregate3(M.metaCallsB(tokens))) return encodeResults(resB);
    if (data === M.encodeAggregate3(M.tickCalls(STOCKS))) return encodeResults(tickRes());
    throw new Error('unexpected call');
  }; return { sent, call }; };
  const ch = chain();
  let run = await M.runTick({ state: M.stateEmpty(NOW), budget: M.budgetEmpty(), meta: null, stocks: STOCKS, at: NOW, call: ch.call, costs: COSTS });
  c('F6 the first tick: 3 sends (the fixed facts twice, the tick once)', run.outcome === 'tick' && ch.sent.length === 3 && run.budget.total === 3 && run.state.ticks === 1 && !!run.row && !!run.state.agents['1'][S1.adr].ouvertes[S1.adr]);
  run = await M.runTick({ ...run, stocks: STOCKS, at: NOW + MIN, call: ch.call, costs: COSTS });
  c('F7 then ONE send a tick', run.outcome === 'tick' && ch.sent.length === 4 && run.state.ticks === 2 && M.budgetReads(run.budget, NOW + MIN + 1, NOW).lastMinute === 1);
  const lim = chain({ limitedFrom: 0 });
  let rl = await M.runTick({ state: run.state, budget: run.budget, meta: run.meta, stocks: STOCKS, at: NOW + 2 * MIN, call: lim.call, costs: COSTS });
  c('F8 rate-limited: one send, no retry, the tick is missed and said', rl.outcome === 'missed' && lim.sent.length === 1 && rl.state.missed === 1 && rl.state.ticks === 2 && rl.budget.limited === 1 && rl.budget.pausedUntil === NOW + 4 * MIN && rl.state.lastMiss.why === 'rate limit');
  rl = await M.runTick({ state: rl.state, budget: rl.budget, meta: rl.meta, stocks: STOCKS, at: NOW + 3 * MIN, call: lim.call, costs: COSTS });
  c('F9 while backing off NOTHING is sent', rl.outcome === 'skipped' && lim.sent.length === 1 && rl.state.skipped === 1 && /backing off/.test(rl.why));
  const pr = chain(), rp = await M.runTick({ state: run.state, budget: run.budget, meta: run.meta, stocks: STOCKS, at: NOW + 2 * MIN, call: pr.call, costs: COSTS, pressed: true });
  c('F10 the site pressed: nothing is sent', rp.outcome === 'skipped' && pr.sent.length === 0 && rp.state.skipped === 1 && rp.state.ticks === 2);
  const limMeta = chain({ limitedFrom: 1 }), rm = await M.runTick({ state: M.stateEmpty(NOW), budget: M.budgetEmpty(), meta: null, stocks: STOCKS, at: NOW, call: limMeta.call, costs: COSTS });
  c('F11 a rate limit in the middle of a tick stops it at once', rm.outcome === 'missed' && limMeta.sent.length === 2 && rm.state.ticks === 0);

  /* (G) kept as text, read back */
  let half = M.stateEmpty(NOW);
  for (let m = 0; m < 2; m += 1) half = M.stepTick(half, read(99, 100), { at: NOW + m * MIN, stocks: STOCKS, costs: COSTS }).state;
  const back = M.restore(M.serialize(half), NOW + 2 * MIN);
  const canon = (x) => JSON.stringify(x, (key, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((q) => [q, v[q]])) : v));
  c('G1 round trip', back.restored === true && back.dropped === 0 && canon(back.state) === canon(JSON.parse(M.serialize(half))) && back.state.ticks === 2 && !!back.state.agents['60'][S1.adr].ouvertes[S1.adr]);
  let cont = back.state, straight = half;
  for (let m = 2; m < 70; m += 1) { const rr = read(m < 3 ? 99 : 100.5, 100), o = { at: NOW + m * MIN, stocks: STOCKS, costs: COSTS }; cont = M.stepTick(cont, rr, o).state; straight = M.stepTick(straight, rr, o).state; }
  c('G2 a restart changes nothing', canon(JSON.parse(JSON.stringify(cont))) === canon(JSON.parse(JSON.stringify(straight))) && cont.closed.length === 6);
  c('G3 garbage starts empty, and says so', M.restore('{', NOW).restored === false && M.restore('{"v":2}', NOW).restored === false && M.restore('null', NOW).state.ticks === 0 && M.restore('[]', NOW).why === 'not a version 1 state');
  const broken = JSON.parse(M.serialize(half)); broken.agents['1'][S1.adr].ouvertes[S1.adr].prix = null; broken.agents['5'][S1.adr].netPct = 'NaN'; broken.ticks = -4;
  const br = M.restore(JSON.stringify(broken), NOW);
  c('G4 an open position without a price is dropped and counted; no number that is not finite comes back', br.dropped === 1 && !Object.keys(br.state.agents['1'][S1.adr].ouvertes).length && br.state.agents['5'][S1.adr].netPct === 0 && br.state.ticks === 0 && !!br.state.agents['5'][S1.adr].ouvertes[S1.adr]);

  /* (H) pruning counted */
  let big = M.stateEmpty(NOW), trades = 0;
  for (let m = 0; trades < M.LIMITS.closed + 10; m += 1) { big = M.stepTick(big, read(m % 2 ? 100.5 : 99, 100), { at: NOW + m * MIN, stocks: [S1], costs: COSTS }).state; trades = big.agents['1'][S1.adr].n + big.agents['5'][S1.adr].n + big.agents['60'][S1.adr].n; }
  c('H1 closed trades beyond the cap are counted, totals untouched', big.closed.length === M.LIMITS.closed && big.pruned.closed === trades - M.LIMITS.closed && big.pruned.closed >= 10 && M.summary(big, M.budgetEmpty(), NOW, { stocks: [S1] }).paces.reduce((x, p) => x + p.trades, 0) === trades);
  const days = {}; for (let d = 1; d <= M.LIMITS.seriesDays + 2; d += 1) days['2026-' + String(Math.ceil(d / 28)).padStart(2, '0') + '-' + String((d - 1) % 28 + 1).padStart(2, '0')] = 100 + d;
  const ps = M.pruneSeries({ ...M.stateEmpty(NOW), seriesDays: days });
  c('H2 series days beyond the cap: deleted oldest first, rows counted', JSON.stringify(ps.drop) === JSON.stringify(['2026-01-01', '2026-01-02']) && ps.state.pruned.seriesDays === 2 && ps.state.pruned.seriesRows === 101 + 102 && Object.keys(ps.state.seriesDays).length === M.LIMITS.seriesDays && M.pruneSeries(ps.state).drop.length === 0);
  c('H3 a tick counts its series row', st.seriesDays['2026-11-23'] === 120);
  return bad;
}

console.log('── (A) what is watched');
const W = REAL.watchedStocks();
t('10 stocks, each with a feed and its table pool, the lowest address first', W.length === 10 && W.every((k) => FEEDS_CHAINLINK.get(k.adr).feed.toLowerCase() === k.feed && POOLS_ACTIONS_AERODROME.get(k.adr).pool === k.pool && k.sym === FEEDS_CHAINLINK.get(k.adr).symbole) && W.every((k, i) => i === 0 || W[i - 1].adr < k.adr), W.map((k) => k.sym).join(' '));
t('a stock whose pool the app refuses is not watched', REAL.watchedStocks({ refused: new Map([[W[0].adr.toUpperCase().replace('0X', '0x'), {}]]) }).length === 9 && REAL.watchedStocks({ table: new Map() }).length === 0);
const forge = readFileSync(join(ici, 'contracts', 'lib', 'forge-std', 'src', 'StdConstants.sol'), 'utf8').match(/MULTICALL3_ADDRESS = IMulticall3\((0x[0-9a-fA-F]{40})\)/);
t('Multicall3 is the address forge-std carries', !!forge && forge[1] === REAL.MULTICALL3, forge && forge[1]);
t('one tick = 42 calls in ONE eth_call', REAL.tickCalls(W).length === 42 && REAL.PACES.join() === '1,5,60' && REAL.BUY_USD === 10);

console.log('── (B-H) the module, run');
const bad = await suite(REAL);
const NAMES = ['B1', 'B2', 'B3', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'G1', 'G2', 'G3', 'G4', 'H1', 'H2', 'H3'];
t('the suite is green on the module', bad.length === 0, bad);
/* the suite counts itself: a check silently lost (a renamed id, an early return) would otherwise leave "0 failed" true */
const SELF = readFileSync(fileURLToPath(import.meta.url), 'utf8'), idsInSuite = [...new Set([...SELF.slice(SELF.indexOf('async function suite('), SELF.indexOf('console.log(\'── (A)')).matchAll(/c\('([A-H]\d+) /g)].map((x) => x[1]))];
t('the suite holds the ' + NAMES.length + ' checks named here', idsInSuite.length === NAMES.length && NAMES.every((x) => idsInSuite.includes(x)), idsInSuite.filter((x) => !NAMES.includes(x)).concat(NAMES.filter((x) => !idsInSuite.includes(x))));

console.log('── (M) mutants');
const SRC = readFileSync(join(ici, 'agent-ombre-serveur.js'), 'utf8').replace(/\r\n/g, '\n');
const MUTANTS = [
  ['the slot gate removed (every pace decides every minute)', "      if (prev.slot === cr.slot) continue; /* one decision per slot */\n", '', ['D2', 'D3']],
  ['pruned closed trades not counted', 's.closed = s.closed.slice(cut); s.pruned.closed += cut;', 's.closed = s.closed.slice(cut);', ['H1']],
  ['pruned series rows not counted', "s.pruned.seriesRows += Number(s.seriesDays[d]) || 0; ", '', ['H2']],
  ['no back-off on a rate limit', 'n.pausedUntil = at + ms; n.why', 'n.why', ['F2', 'F8', 'F9']],
  ['the guard not asked before a send', "if (!may.ok) { const e = new Error(may.why); e.held = true; throw e; }", '', ['F9']],
  ['the site pressed ignored', "if (pressed) return skip(", "if (false) return skip(", ['F10']],
  ['the dollar result of a trade off by a hundred', 'usd * t.netPct / 100;', 'usd * t.netPct;', ['E1']],
  ['a closed trade not written to the journal', 's.closed.push({ pace, adr: k.adr,', 'void ({ pace, adr: k.adr,', ['E2']],
  ['a failed sub-call read as served', 'out.push({ ok: ok === 1n,', 'out.push({ ok: true,', ['B2']],
  ['the reference taken without the pause', 'op = rP.ok ? decoderOracleParams(rP.data) : null;', 'op = rP.ok ? decoderOracleParams(rP.data) : { pause: false };', ['C5']],
  ['a restored open position not checked', "if (ADR.test(a) && p && num(p.prix) > 0 && num(p.usd) > 0", "if (ADR.test(a) && p && num(p.usd) > 0", ['G4']],
];
let k = 0;
for (const [name, from, to, expected] of MUTANTS) {
  k += 1;
  if (SRC.split(from).length !== 2) { t('mutant "' + name + '": its line is in the module exactly once', false, SRC.split(from).length - 1); continue; }
  const f = join(ici, 'agent-ombre-serveur.mut-' + process.pid + '-' + k + '.js');
  writeFileSync(f, SRC.split(from).join(to));
  try {
    let red = null;
    try { red = await suite(await import(pathToFileURL(f).href)); } catch (e) { red = ['THREW ' + String(e && e.message).slice(0, 80)]; }
    /* killed by the checks that need the line — and by a check, never by a crash */
    const ids = red.map((x) => x.split(' ')[0]);
    t('mutant "' + name + '" is red on ' + expected.join(', '), expected.every((x) => ids.includes(x)) && !ids.includes('THREW'), red);
  } finally { rmSync(f, { force: true }); }
}

console.log('── (W) the wiring in serveur-web.js');
const SW = readFileSync(join(ici, 'serveur-web.js'), 'utf8').replace(/\r\n/g, '\n'); /* 2026-12-04: CRLF checkout */
t('the module is imported and the route is served, GET only', SW.includes("from './agent-ombre-serveur.js'") && SW.includes("chemin === '/api/agents/gap-forward'") && /gap-forward'[\s\S]{0,700}GET only/.test(SW));
t('it starts only when the real server listens, never in test mode, and can be switched off', /listen\(PORT[\s\S]{0,1500}demarrerOmbreServeur\(\)/.test(SW) && /function demarrerOmbreServeur\(\) \{[\s\S]{0,300}GAP_FORWARD === 'off'[\s\S]{0,200}ESSAI_SRV\.actif/.test(SW));
const corps = (SW.match(/async function appelOmbre\(to, data\) \{[\s\S]*?\n\}\n/) || [''])[0];
t('its reader sends ONCE (one fetch, no loop, no keyed node) and counts the send', corps.split('fetch(').length === 2 && !/\bfor\s*\(|\bwhile\s*\(|secoursCle|rpcRails\(|rpcServeur\(/.test(corps) && corps.includes('compterEnvoi(') && corps.includes("compterAppel('gap-forward'") && corps.includes("e.limited = classe === 'limite'"));
t('the state is written through a temp file and the series appended, on the volume', /writeFileSync\(GAP_FWD\.file \+ '\.tmp'[\s\S]{0,120}renameSync\(GAP_FWD\.file \+ '\.tmp', GAP_FWD\.file\)/.test(SW) && SW.includes('appendFileSync(') && SW.includes("'gap-forward.json'"));
t('nothing in the module or its wiring signs or sends a transaction', !/eth_sendRawTransaction|eth_sendTransaction|privateKey|signTransaction/.test(SRC) && !/eth_sendRawTransaction|eth_sendTransaction|privateKey|signTransaction/.test(corps));
/* 2026-12-04: what git STORES (the index: "i/lf"), not the checkout: on Phil's CRLF box (core.autocrlf=true) the working copy is CRLF by
 *   design while the stored file stays LF — and SRC above is normalized, so it can no longer see a \r at all */
const eolIndex = (f) => { try { return execFileSync('git', ['ls-files', '--eol', '--', f], { cwd: ici, encoding: 'utf8' }).trim().split(/\s+/)[0]; } catch (_) { return null; } };
t('the module and this test are stored LF in git (i/lf), whatever the checkout', eolIndex('agent-ombre-serveur.js') === 'i/lf' && eolIndex('test-agent-ombre-serveur-20261123.mjs') === 'i/lf',
  eolIndex('agent-ombre-serveur.js') + ' ' + eolIndex('test-agent-ombre-serveur-20261123.mjs'));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
