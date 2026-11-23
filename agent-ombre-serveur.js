/* agent-ombre-serveur.js — THE CHAINLINK-GAP RULE, WATCHED FORWARD BY THE SERVER (2026-11-23). PURE: no fs, no fetch, no clock.
 * WHY. The reference-gap rule (agent-bloc.js ordreAgentV2) was measured on HISTORY only (STUDY-agent-anticipation-20261122.md:
 *   hourly third-party closes, 38.6 days) and its shadow ledger lives in a browser tab that must stay open. This module lets the
 *   server record it LIVE, 24/7: every minute, the pool price of the pool the agent trades on and the Chainlink reference of each
 *   stock that has a feed, and what three virtual stock agents per stock (one decision a minute, every 5 minutes, every hour)
 *   WOULD have done. Nothing is traded, signed or sent: virtual entries and exits at the prices read.
 * WHAT A RESULT HERE IS NOT: no gas, no slippage beyond each stock's measured round trip, an entry at the price read (a swap lands
 *   later), $10 a buy only. `netPct` adds up each closed trade's % — it is not a portfolio return.
 * THE READ BUDGET. One tick = ONE eth_call: a Multicall3 aggregate3 carrying, per stock, slot0 of its table pool, latestRoundData
 *   of its feed, getOracleParams of the issuer's registry (the pause) and the stock's effectiveAt(), plus the block number and time. The pools' fixed facts
 *   (token order, decimals) cost two more eth_call, once per process. The guard (budget*) caps the recorder's own sends per
 *   minute, backs off when a node rate-limits it (2 min doubling up to 1 hour), and yields when the site's own reads are being
 *   rate-limited. The caller sends each eth_call ONCE (no retry): what is counted here is what left the server.
 * WHAT THE CALLER GIVES (serveur-web.js): `call(to, data)` (one send; an error with `.limited === true` when the node
 *   rate-limited it), the measured round trips, the time, and where the state and the series are kept. */
import { selecteur } from './keccak.js';
import { priceFromSqrt } from './fly-price.js';
import { FEEDS_CHAINLINK, REGISTRE_ORACLE_COINBASE, SELECTEUR_GET_ORACLE_PARAMS, SELECTEUR_LATEST_ROUND_DATA, SELECTEUR_DECIMALS, SELECTEUR_EFFECTIVE_AT,
  decoderOracleParams, decoderRoundData, fraicheurReference } from './reference-action.js';
import { POOLS_ACTIONS_AERODROME, ALLER_RETOUR_REFUSES } from './pools-actions-aerodrome.js';
import { ordreAgentV2, ombreVide, etatOmbre, pasOmbre, ecartReferencePct, creneau, CADENCE, COUT_MAX_DEFAUT_BPS, REF_GAP } from './agent-bloc.js';
import { dayOf } from './fly-day.js';

/** Multicall3, copied from contracts/lib/forge-std/src/StdConstants.sol (MULTICALL3_ADDRESS) — the test reads that file again. */
export const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
/* selectors are computed, never typed (keccak.js) */
const SEL = Object.freeze({
  aggregate3: selecteur('aggregate3((address,bool,bytes)[])'),
  blockNumber: selecteur('getBlockNumber()'), blockTime: selecteur('getCurrentBlockTimestamp()'),
  slot0: selecteur('slot0()'), token0: selecteur('token0()'), token1: selecteur('token1()'),
});
export const SELECTORS = SEL;
/** the three paces watched, in minutes */
export const PACES = Object.freeze([1, 5, 60]);
/** each virtual buy, in dollars (the study's size; larger sizes were not measured) */
export const BUY_USD = 10;
const VIRTUAL_VALUE = 100; /* a virtual wallet large enough for one $10 position: the cash never limits a decision here */
export const LIMITS = Object.freeze({ closed: 1000, seriesDays: 30, decisions: 20 });
/** the gap distribution's bin edges, in % (pool / reference - 1): bin i holds edges[i-1] <= gap < edges[i] */
export const GAP_EDGES = Object.freeze([-2, -1, -0.75, -0.5, -0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.5, 1, 2]);

const low = (a) => String(a || '').toLowerCase();
const ADR = /^0x[0-9a-f]{40}$/;
const num = (x) => (x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null);

/** the stocks watched: a Chainlink feed AND a table pool the app does not refuse — the lowest address first (a fixed order) */
export function watchedStocks({ feeds = FEEDS_CHAINLINK, table = POOLS_ACTIONS_AERODROME, refused = ALLER_RETOUR_REFUSES } = {}) {
  const no = new Set([...refused.keys()].map(low)), out = [];
  for (const [adr, f] of feeds) {
    const a = low(adr), e = table.get(a);
    if (!e || no.has(a) || !ADR.test(a) || !ADR.test(low(e.pool)) || !ADR.test(low(f.feed))) continue;
    out.push({ adr: a, sym: f.symbole || e.symbole || null, pool: low(e.pool), feed: low(f.feed) });
  }
  return out.sort((x, y) => (x.adr < y.adr ? -1 : 1));
}

/* ── Multicall3 aggregate3: encode the calls, decode the answers ─────────────────────────────────────────────────────────── */
const w = (n) => BigInt(n).toString(16).padStart(64, '0');
/** calls: [{ to, data }] -> the calldata of aggregate3, every call allowed to fail (a failed call is one unread value, not a lost tick) */
export function encodeAggregate3(calls) {
  const n = calls.length, offsets = [], bodies = [];
  let pos = n * 32;
  for (const c of calls) {
    const d = String(c.data).replace(/^0x/, '');
    if (!ADR.test(low(c.to)) || d.length % 2 || !/^[0-9a-fA-F]*$/.test(d)) throw new Error('aggregate3: a call is not an address and hex bytes');
    const len = d.length / 2, body = low(c.to).slice(2).padStart(64, '0') + w(1) + w(0x60) + w(len) + d.padEnd(Math.ceil(len / 32) * 64, '0');
    offsets.push(w(pos)); bodies.push(body); pos += body.length / 2;
  }
  return SEL.aggregate3 + w(0x20) + w(n) + offsets.join('') + bodies.join('');
}
/** the answer of aggregate3 for `n` calls -> [{ ok, data }], or null when it does not have that shape (never a guessed value) */
export function decodeAggregate3(hex, n) {
  const s = String(hex || '');
  if (!/^0x[0-9a-fA-F]*$/.test(s)) return null;
  const b = s.slice(2);
  const word = (byte) => (Number.isSafeInteger(byte) && byte >= 0 && byte * 2 + 64 <= b.length ? BigInt('0x' + b.slice(byte * 2, byte * 2 + 64)) : null);
  if (word(0) !== 32n) return null;
  const len = word(32);
  if (len === null || len !== BigInt(n)) return null;
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const off = word(64 + 32 * i);
    if (off === null || off > 10000000n) return null;
    const p = 64 + Number(off), ok = word(p), offBytes = word(p + 32), l = word(p + 64);
    if (ok === null || (ok !== 0n && ok !== 1n) || offBytes !== 64n || l === null || l > 1000000n) return null;
    const from = (p + 96) * 2, to = from + Number(l) * 2;
    if (to > b.length) return null;
    out.push({ ok: ok === 1n, data: '0x' + b.slice(from, to) });
  }
  return out;
}

/* ── what one tick reads ─────────────────────────────────────────────────────────────────────────────────────────────────── */
/** how many calls one stock adds to a tick */
export const CALLS_PER_STOCK = 4;
/** the calls of one tick: block number, block time, then per stock slot0(pool), latestRoundData(feed), getOracleParams(stock)
 *  and the stock's effectiveAt() (a multiplier update the issuer scheduled and has not applied yet) */
export function tickCalls(stocks) {
  const calls = [{ to: MULTICALL3, data: SEL.blockNumber }, { to: MULTICALL3, data: SEL.blockTime }];
  for (const s of stocks) {
    calls.push({ to: s.pool, data: SEL.slot0 }, { to: s.feed, data: SELECTEUR_LATEST_ROUND_DATA },
      { to: REGISTRE_ORACLE_COINBASE, data: SELECTEUR_GET_ORACLE_PARAMS + s.adr.slice(2).padStart(64, '0') }, { to: s.adr, data: SELECTEUR_EFFECTIVE_AT });
  }
  return calls;
}
/** the pools' fixed facts, first read: per stock token0(pool), token1(pool), decimals(feed) */
export function metaCallsA(stocks) {
  return stocks.flatMap((s) => [{ to: s.pool, data: SEL.token0 }, { to: s.pool, data: SEL.token1 }, { to: s.feed, data: SELECTEUR_DECIMALS }]);
}
const wordOf = (hex, i) => { const s = String(hex || ''); return /^0x[0-9a-fA-F]*$/.test(s) && s.length >= 2 + 64 * (i + 1) ? BigInt('0x' + s.slice(2 + 64 * i, 2 + 64 * (i + 1))) : null; };
const asAddress = (hex) => { const v = wordOf(hex, 0); return v === null || v >> 160n !== 0n ? null : '0x' + v.toString(16).padStart(40, '0'); };
/** the tokens whose decimals the second read asks: every token0 / token1 seen, once each, the lowest address first */
export function metaTokens(stocks, resA) {
  const set = new Set();
  stocks.forEach((s, i) => { for (const k of [0, 1]) { const r = resA && resA[3 * i + k], a = r && r.ok ? asAddress(r.data) : null; if (a) set.add(a); } });
  return [...set].sort();
}
export function metaCallsB(tokens) { return tokens.map((t) => ({ to: t, data: SELECTEUR_DECIMALS })); }
/** adr -> { tokenIsToken0, decimals0, decimals1, feedDecimals }, only for a stock whose pool holds it and whose four facts were read */
export function buildMeta(stocks, resA, tokens, resB) {
  const dec = new Map();
  tokens.forEach((t, i) => { const r = resB && resB[i], d = r && r.ok ? wordOf(r.data, 0) : null; if (d !== null && d <= 36n) dec.set(t, Number(d)); });
  const meta = {};
  stocks.forEach((s, i) => {
    const t0 = resA[3 * i] && resA[3 * i].ok ? asAddress(resA[3 * i].data) : null, t1 = resA[3 * i + 1] && resA[3 * i + 1].ok ? asAddress(resA[3 * i + 1].data) : null;
    const fd = resA[3 * i + 2] && resA[3 * i + 2].ok ? wordOf(resA[3 * i + 2].data, 0) : null;
    if (!t0 || !t1 || (t0 !== s.adr && t1 !== s.adr) || !dec.has(t0) || !dec.has(t1) || fd === null || fd > 36n) return;
    meta[s.adr] = { tokenIsToken0: t0 === s.adr, decimals0: dec.get(t0), decimals1: dec.get(t1), feedDecimals: Number(fd) };
  });
  return meta;
}
/** one tick's answers -> { block, chainTime, pools: adr -> USD price of the table pool,
 *    refs: adr -> { etat, fraicheur, prixUsd, majA, ageS, programme } } — the fields agent-bloc.js lectureReference judges.
 *  A value not read is absent (pool) or { etat: 'NON_LU' } (reference): never a guess. The reference is the feed AS READ, per token,
 *  never multiplied; it is taken only when the registry's pause was read too (a frozen feed was not measured by the study).
 *  `programme`: 'EN_ATTENTE' when the stock's effectiveAt() is in the future, 'AUCUN' when it is not, 'NON_LU' when it was not read
 *  (as /api/actions/reference says it: a scheduled update that is not read does not refuse the reference). */
export function readTick(stocks, meta, res, nowSec) {
  const out = { block: null, chainTime: null, pools: {}, refs: {} };
  if (!Array.isArray(res) || res.length !== 2 + CALLS_PER_STOCK * stocks.length) return out;
  const bn = res[0].ok ? wordOf(res[0].data, 0) : null, bt = res[1].ok ? wordOf(res[1].data, 0) : null;
  out.block = bn !== null && bn < 1n << 53n ? Number(bn) : null;
  out.chainTime = bt !== null && bt < 1n << 53n ? Number(bt) : null;
  stocks.forEach((s, i) => {
    const q = 2 + CALLS_PER_STOCK * i, m = meta && meta[s.adr], r0 = res[q], rF = res[q + 1], rP = res[q + 2], rE = res[q + 3];
    out.refs[s.adr] = { etat: 'NON_LU' };
    if (!m) return;
    const sq = r0.ok ? wordOf(r0.data, 0) : null;
    if (sq !== null && sq > 0n) {
      const p = priceFromSqrt({ sqrtPriceX96: sq, tokenIsToken0: m.tokenIsToken0, decimals0: m.decimals0, decimals1: m.decimals1 });
      if (p !== null && Number.isFinite(p) && p > 0) out.pools[s.adr] = p;
    }
    const rd = rF.ok ? decoderRoundData(rF.data) : null, op = rP.ok ? decoderOracleParams(rP.data) : null;
    if (!rd || !op || rd.reponse <= 0n || rd.majA <= 0n) return;
    const fr = fraicheurReference({ majA: Number(rd.majA), maintenantSec: nowSec, pause: op.pause });
    const ef = rE.ok ? wordOf(rE.data, 0) : null;
    out.refs[s.adr] = { etat: 'LU', fraicheur: fr.fraicheur, prixUsd: Number(rd.reponse) / 10 ** m.feedDecimals, majA: Number(rd.majA), ageS: fr.ageS,
      programme: ef === null ? 'NON_LU' : ef > BigInt(nowSec) ? 'EN_ATTENTE' : 'AUCUN' };
  });
  return out;
}

/* ── the read budget ─────────────────────────────────────────────────────────────────────────────────────────────────────── */
/* maxPerMinute 4: the first tick of a process sends 3 (the fixed facts twice, the tick once), every other tick 1 */
export const BUDGET = Object.freeze({ maxPerMinute: 4, backoffBaseMs: 120000, backoffMaxMs: 3600000, errorsBeforePause: 3, errorPauseMs: 300000,
  /* the site's own reads: it yields when, since its last tick, at least `siteLimited` sends were rate-limited and no host served more than it refused */
  siteLimited: 10 });
export function budgetEmpty() { return { sends: [], total: 0, limited: 0, errors: 0, runLimited: 0, runErrors: 0, pausedUntil: 0, why: null }; }
/** may the recorder send one eth_call now? -> { ok, why } */
export function budgetMaySend(g, at) {
  if (at < g.pausedUntil) return { ok: false, why: 'backing off until ' + new Date(g.pausedUntil).toISOString() + ': ' + (g.why || 'a node refused') };
  if (g.sends.filter((t) => at - t < 60000).length >= BUDGET.maxPerMinute) return { ok: false, why: 'its own cap of ' + BUDGET.maxPerMinute + ' reads a minute is reached' };
  return { ok: true, why: null };
}
/** one eth_call sent at `at`, and how it ended: 'ok', 'limited' (the node rate-limited it) or 'error'. Never mutates g. */
export function budgetNote(g, at, outcome) {
  const n = { ...g, sends: [...g.sends.filter((t) => at - t < 3600000), at], total: g.total + 1 };
  if (outcome === 'ok') { n.runLimited = 0; n.runErrors = 0; n.why = null; return n; }
  if (outcome === 'limited') {
    n.limited += 1; n.runLimited += 1;
    const ms = Math.min(BUDGET.backoffBaseMs * 2 ** (n.runLimited - 1), BUDGET.backoffMaxMs);
    n.pausedUntil = at + ms; n.why = 'rate-limited by the node ' + n.runLimited + ' time' + (n.runLimited === 1 ? '' : 's') + ' in a row: no read for ' + Math.round(ms / 60000) + ' min';
    return n;
  }
  n.errors += 1; n.runErrors += 1;
  if (n.runErrors >= BUDGET.errorsBeforePause) { n.pausedUntil = at + BUDGET.errorPauseMs; n.why = n.runErrors + ' reads failed in a row: no read for ' + Math.round(BUDGET.errorPauseMs / 60000) + ' min'; }
  return n;
}
/** the reads the recorder really sent: in the last minute, a minute on average over the last hour it has run, and in all */
export function budgetReads(g, at, since) {
  const hour = g.sends.filter((t) => at - t < 3600000), span = Math.min(3600000, Math.max(60000, at - (Number(since) || at)));
  return { lastMinute: g.sends.filter((t) => at - t < 60000).length, perMinuteLastHour: Math.round(hour.length / (span / 60000) * 100) / 100, total: g.total,
    limited: g.limited, errors: g.errors, pausedUntil: at < g.pausedUntil ? new Date(g.pausedUntil).toISOString() : null, why: at < g.pausedUntil ? g.why : null, capPerMinute: BUDGET.maxPerMinute };
}
/** are the site's own pool reads being rate-limited EVERYWHERE? before / after = host -> { ok, limited } (sends since the server
 *  started) for the hosts the pool reads use. Pressed = since `before`, at least BUDGET.siteLimited sends were rate-limited AND no
 *  host served more than it refused. One host that refuses while another serves is not pressure: the caller sends to the host the
 *  health state ranks first (measured on the local trial of 2026-11-23: mainnet.base.org 605 served / 4,307 refused while
 *  publicnode served 4,821 / 97 — judged on the sum, the recorder had skipped 6 minutes of 13 with a healthy host at hand). */
export function sitePressed(before, after) {
  if (!before || !after || typeof before !== 'object' || typeof after !== 'object') return false;
  let limited = 0, serving = false;
  for (const [h, a] of Object.entries(after)) {
    const b = before[h] || { ok: 0, limited: 0 }, lim = Number(a.limited) - Number(b.limited), ok = Number(a.ok) - Number(b.ok);
    if (!Number.isFinite(lim) || !Number.isFinite(ok)) return false;
    limited += Math.max(0, lim);
    if (ok > lim) serving = true;
  }
  return limited >= BUDGET.siteLimited && !serving;
}

/* ── the state: 30 virtual stock agents, the gap distribution, the closed trades ─────────────────────────────────────────── */
export function stateEmpty(at) {
  return { v: 1, since: Number(at) || 0, ticks: 0, missed: 0, skipped: 0, lastTick: null, lastMiss: null, agents: Object.fromEntries(PACES.map((p) => [String(p), {}])),
    closed: [], gaps: {}, seriesDays: {}, pruned: { closed: 0, seriesDays: 0, seriesRows: 0 } };
}
const gapEmpty = () => ({ n: 0, sum: 0, min: null, max: null, last: null, lastAt: null, bins: new Array(GAP_EDGES.length + 1).fill(0), signal: 0, costUnread: 0, states: {}, unread: 0 });
const binOf = (g) => { let i = 0; while (i < GAP_EDGES.length && g >= GAP_EDGES[i]) i += 1; return i; };
const CAPS = Object.freeze({ parTrade: BUY_USD, volume24h: 1e12, tradesParJour: CADENCE.tradesJourMax, stopPertePct: 0, coutMaxBps: COUT_MAX_DEFAUT_BPS });
const sig = (x, n = 8) => Number(Number(x).toPrecision(n));

/** the state after one tick READ at `at`. `read` = readTick's answer, `costs` = adr -> measured round trip in bps (absent = not
 *  measured: never bought). Each pace decides only in a slot it has not decided yet; each of its stock agents is asked
 *  ordreAgentV2 with ITS stock alone and its own virtual ledger. Returns { state, row } — `row` is the series line of this minute.
 *  Never mutates `state`. */
export function stepTick(state, read, { at, stocks, costs = {} }) {
  const s = { ...state, agents: { ...state.agents }, closed: [...state.closed], gaps: { ...state.gaps }, pruned: { ...state.pruned } };
  const minute = Math.floor(at / 60000), today = dayOf(at);
  s.ticks += 1; s.lastTick = { at, minute, block: read.block };
  /* the gap of each stock this minute: the series row, and the distribution */
  const row = { m: minute, b: read.block, g: {} };
  for (const k of stocks) {
    const d = { ...gapEmpty(), ...(s.gaps[k.adr] || {}) }; d.bins = [...d.bins]; d.states = { ...d.states };
    const p = num(read.pools[k.adr]), ref = read.refs[k.adr] || { etat: 'NON_LU' }, g = p > 0 ? ecartReferencePct(p, ref) : null;
    const code = ref.etat === 'LU' ? String(ref.fraicheur || '?').charAt(0) : null;
    row.g[k.sym || k.adr] = [p > 0 ? sig(p) : null, ref.etat === 'LU' && num(ref.prixUsd) > 0 ? sig(ref.prixUsd) : null, code];
    if (ref.etat === 'LU') d.states[ref.fraicheur] = (d.states[ref.fraicheur] || 0) + 1;
    if (g === null) d.unread += 1;
    else {
      d.n += 1; d.sum += g; d.min = d.min === null ? g : Math.min(d.min, g); d.max = d.max === null ? g : Math.max(d.max, g); d.last = g; d.lastAt = at; d.bins[binOf(g)] += 1;
      const c = num(costs[k.adr]);
      if (c === null) d.costUnread += 1; else if (g <= -(c / 100 + REF_GAP.entryMarginPct) + 1e-9) d.signal += 1;
    }
    s.gaps[k.adr] = d;
  }
  /* the three paces */
  for (const pace of PACES) {
    const cr = creneau(at, pace), key = String(pace), book = { ...(s.agents[key] || {}) };
    for (const k of stocks) {
      const prev = book[k.adr] || { ...ombreVide(at), slot: null, usdNet: 0 };
      if (prev.slot === cr.slot) continue; /* one decision per slot */
      const c = num(costs[k.adr]), open = prev.ouvertes && prev.ouvertes[k.adr];
      const buyable = c !== null && c >= 0 && c <= CAPS.coutMaxBps;
      const p = num(read.pools[k.adr]);
      const commun = { tick: cr.slot, heure: cr.heure, lignes: [{ adr: k.adr, sym: k.sym, ...(p > 0 ? { prix: p } : {}) }], stocks: new Set(buyable ? [k.adr] : []),
        maintenant: at, today, caps: CAPS, base: 0, valeur: VIRTUAL_VALUE, usdc: VIRTUAL_VALUE,
        pools: p > 0 ? { [k.adr]: p } : {}, refs: { [k.adr]: read.refs[k.adr] || { etat: 'NON_LU' } }, allerRetour: c !== null ? { [k.adr]: c } : {} };
      const r = ordreAgentV2(etatOmbre(prev, commun));
      const next = pasOmbre(prev, r, { pools: commun.pools, allerRetour: commun.allerRetour, noms: { [k.adr]: k.sym }, at, heure: cr.heure, today });
      next.slot = cr.slot;
      /* why it cannot open, said for THIS recorder (the rule's own sentence speaks of an owner's limits; there is none here) */
      const noOpen = r.ordre || open ? null : c === null ? 'waits: the round trip of ' + (k.sym || 'this stock') + '\'s pool is not measured yet (never bought without it)'
        : !buyable ? 'waits: the measured round trip of ' + (k.sym || 'this stock') + ' (' + (c / 100).toFixed(2) + ' %) is above the ' + (CAPS.coutMaxBps / 100).toFixed(2) + ' % maximum' : null;
      next.dernier = { at, action: r.ordre ? r.ordre.side : 'wait', texte: noOpen || (next.dernier ? next.dernier.texte : '') };
      /* the day counter keeps its trades; the 24 h volume list is not kept (its cap is out of reach here) */
      next.jour = next.jour && typeof next.jour.day === 'string' ? { day: next.jour.day, today: Number(next.jour.today) || 0 } : {};
      if (next.n > (Number(prev.n) || 0)) {
        /* a trade closed: it goes to the one journal, whose pruning is counted — the per-agent list (capped at 24 by pasOmbre) is emptied */
        const t = next.clos[next.clos.length - 1], usd = open ? Number(open.usd) : BUY_USD;
        next.usdNet = (Number(prev.usdNet) || 0) + usd * t.netPct / 100;
        s.closed.push({ pace, adr: k.adr, sym: k.sym, in: open ? open.at : null, out: at, entry: sig(t.entree), exit: sig(t.sortie), costBps: open ? open.coutBps : null,
          netPct: Math.round(t.netPct * 10000) / 10000, hours: t.heures, why: String(r.pourquoi || '').slice(0, 160) });
      }
      next.clos = [];
      book[k.adr] = next;
    }
    s.agents[key] = book;
  }
  if (s.closed.length > LIMITS.closed) { const cut = s.closed.length - LIMITS.closed; s.closed = s.closed.slice(cut); s.pruned.closed += cut; }
  s.seriesDays = { ...s.seriesDays, [today]: (Number(s.seriesDays[today]) || 0) + 1 };
  return { state: s, row };
}
/** the series days to delete (the oldest beyond LIMITS.seriesDays), and the state with what is pruned COUNTED. Never mutates. */
export function pruneSeries(state, keep = LIMITS.seriesDays) {
  const days = Object.keys(state.seriesDays || {}).sort(), drop = days.slice(0, Math.max(0, days.length - keep));
  if (!drop.length) return { state, drop };
  const s = { ...state, seriesDays: { ...state.seriesDays }, pruned: { ...state.pruned } };
  for (const d of drop) { s.pruned.seriesDays += 1; s.pruned.seriesRows += Number(s.seriesDays[d]) || 0; delete s.seriesDays[d]; }
  return { state: s, drop };
}

/* ── one tick, end to end (the caller gives the one-send `call`) ─────────────────────────────────────────────────────────── */
async function multicall(call, calls) {
  const res = decodeAggregate3(await call(MULTICALL3, encodeAggregate3(calls)), calls.length);
  if (!res) throw new Error('the multicall answer had an unexpected shape');
  return res;
}
/** ctx = { state, budget, meta (or null), stocks, at, call, costs, pressed } -> { state, budget, meta, row, outcome, why }
 *  outcome: 'tick' (read and decided), 'skipped' (the guard held the read back: nothing was sent), 'missed' (a read was sent and failed).
 *  Every send is checked by the guard first and noted after; a rate-limited answer stops the tick at once. */
export async function runTick(ctx) {
  let { state, budget, meta } = ctx;
  const { stocks, at, call, costs = {}, pressed = false } = ctx;
  const skip = (why) => ({ state: { ...state, skipped: state.skipped + 1, lastMiss: { at, why } }, budget, meta, row: null, outcome: 'skipped', why });
  if (pressed) return skip('the site\'s own reads are being rate-limited: the recorder yields this minute');
  const send = async (calls) => {
    const may = budgetMaySend(budget, at);
    if (!may.ok) { const e = new Error(may.why); e.held = true; throw e; }
    try { const r = await multicall(call, calls); budget = budgetNote(budget, at, 'ok'); return r; }
    catch (e) { budget = budgetNote(budget, at, e && e.limited ? 'limited' : 'error'); throw e; }
  };
  try {
    if (!meta || stocks.some((k) => !meta[k.adr])) {
      const resA = await send(metaCallsA(stocks)), tokens = metaTokens(stocks, resA);
      meta = buildMeta(stocks, resA, tokens, tokens.length ? await send(metaCallsB(tokens)) : []);
    }
    const read = readTick(stocks, meta, await send(tickCalls(stocks)), Math.floor(at / 1000));
    const { state: next, row } = stepTick(state, read, { at, stocks, costs });
    return { state: next, budget, meta, row, outcome: 'tick', why: null };
  } catch (e) {
    const why = String((e && e.message) || e).slice(0, 160);
    if (e && e.held) return skip(why);
    return { state: { ...state, missed: state.missed + 1, lastMiss: { at, why } }, budget, meta, row: null, outcome: 'missed', why };
  }
}

/* ── kept across deploys: the state as text, read back checked ───────────────────────────────────────────────────────────── */
export function serialize(state) { return JSON.stringify(state); }
const cleanInt = (x) => (Number.isSafeInteger(Number(x)) && Number(x) >= 0 ? Number(x) : 0);
/** text -> { state, restored, why }. Anything that is not a state of this version starts empty (said in `why`); a number that is
 *  not finite never comes back (an open position without a positive price and amount is dropped and counted in `dropped`). */
export function restore(text, at) {
  let o = null;
  try { o = JSON.parse(String(text)); } catch { return { state: stateEmpty(at), restored: false, why: 'not JSON', dropped: 0 }; }
  if (!o || typeof o !== 'object' || o.v !== 1 || !(Number(o.since) > 0) || !o.agents || typeof o.agents !== 'object') return { state: stateEmpty(at), restored: false, why: 'not a version 1 state', dropped: 0 };
  const s = stateEmpty(o.since);
  let dropped = 0;
  s.ticks = cleanInt(o.ticks); s.missed = cleanInt(o.missed); s.skipped = cleanInt(o.skipped);
  s.lastTick = o.lastTick && Number.isFinite(Number(o.lastTick.at)) ? { at: Number(o.lastTick.at), minute: cleanInt(o.lastTick.minute), block: num(o.lastTick.block) } : null;
  s.lastMiss = o.lastMiss && Number.isFinite(Number(o.lastMiss.at)) ? { at: Number(o.lastMiss.at), why: String(o.lastMiss.why || '').slice(0, 160) } : null;
  for (const pace of PACES) {
    const src = o.agents[String(pace)], book = {};
    for (const [adr, r] of Object.entries(src && typeof src === 'object' ? src : {})) {
      if (!ADR.test(adr) || !r || typeof r !== 'object') { dropped += 1; continue; }
      const ouvertes = {};
      for (const [a, p] of Object.entries(r.ouvertes && typeof r.ouvertes === 'object' ? r.ouvertes : {})) {
        if (ADR.test(a) && p && num(p.prix) > 0 && num(p.usd) > 0 && num(p.at) !== null && Number.isInteger(p.heure)) ouvertes[a] = { at: Number(p.at), heure: p.heure, prix: Number(p.prix), usd: Number(p.usd), coutBps: num(p.coutBps) || 0, sym: p.sym ? String(p.sym).slice(0, 16) : null };
        else dropped += 1;
      }
      book[adr] = { ...ombreVide(num(r.since) || o.since), n: cleanInt(r.n), gagnants: cleanInt(r.gagnants), netPct: num(r.netPct) || 0, usdNet: num(r.usdNet) || 0, ouvertes, clos: [],
        jour: r.jour && typeof r.jour === 'object' && typeof r.jour.day === 'string' ? { day: r.jour.day.slice(0, 10), today: cleanInt(r.jour.today) } : {},
        dernier: r.dernier && num(r.dernier.at) !== null ? { at: Number(r.dernier.at), action: String(r.dernier.action || 'wait').slice(0, 8), texte: String(r.dernier.texte || '').slice(0, 200) } : null,
        slot: Number.isSafeInteger(r.slot) ? r.slot : null };
    }
    s.agents[String(pace)] = book;
  }
  for (const t of Array.isArray(o.closed) ? o.closed : []) {
    if (t && PACES.includes(t.pace) && ADR.test(String(t.adr)) && num(t.netPct) !== null && num(t.out) !== null) s.closed.push(t); else dropped += 1;
  }
  for (const [adr, d] of Object.entries(o.gaps && typeof o.gaps === 'object' ? o.gaps : {})) {
    if (!ADR.test(adr) || !d || !Array.isArray(d.bins) || d.bins.length !== GAP_EDGES.length + 1) { dropped += 1; continue; }
    s.gaps[adr] = { ...gapEmpty(), n: cleanInt(d.n), sum: num(d.sum) || 0, min: num(d.min), max: num(d.max), last: num(d.last), lastAt: num(d.lastAt), bins: d.bins.map(cleanInt),
      signal: cleanInt(d.signal), costUnread: cleanInt(d.costUnread), unread: cleanInt(d.unread),
      states: Object.fromEntries(Object.entries(d.states && typeof d.states === 'object' ? d.states : {}).filter(([k]) => /^[A-Z_]{1,20}$/.test(k)).map(([k, v]) => [k, cleanInt(v)])) };
  }
  for (const [day, n] of Object.entries(o.seriesDays && typeof o.seriesDays === 'object' ? o.seriesDays : {})) if (/^\d{4}-\d{2}-\d{2}$/.test(day)) s.seriesDays[day] = cleanInt(n);
  const pr = o.pruned && typeof o.pruned === 'object' ? o.pruned : {};
  s.pruned = { closed: cleanInt(pr.closed), seriesDays: cleanInt(pr.seriesDays), seriesRows: cleanInt(pr.seriesRows) };
  return { state: s, restored: true, why: null, dropped };
}

/* ── what GET /api/agents/gap-forward answers ────────────────────────────────────────────────────────────────────────────── */
const r2 = (x) => Math.round(Number(x) * 100) / 100, r4 = (x) => Math.round(Number(x) * 10000) / 10000;
export function summary(state, budget, at, { stocks, costs = {}, persisted = false, status = 'on', statusWhy = null, runningSince = null } = {}) {
  const sym = Object.fromEntries(stocks.map((k) => [k.adr, k.sym]));
  const paces = PACES.map((pace) => {
    const book = state.agents[String(pace)] || {};
    let trades = 0, wins = 0, netPct = 0, usdNet = 0;
    const open = [], last = [], perStock = [];
    for (const k of stocks) {
      const r = book[k.adr];
      if (!r) continue;
      trades += r.n; wins += r.gagnants; netPct += r.netPct; usdNet += Number(r.usdNet) || 0;
      perStock.push({ stock: k.sym, trades: r.n, wins: r.gagnants, netPct: r4(r.netPct) });
      for (const [a, p] of Object.entries(r.ouvertes || {})) {
        const g = state.gaps[a];
        open.push({ stock: sym[a] || a, since: new Date(p.at).toISOString(), entry: p.prix, usd: p.usd, roundTripBps: p.coutBps, gapNowPct: g && g.last !== null ? r4(g.last) : null });
      }
      if (r.dernier) last.push({ stock: k.sym, at: new Date(r.dernier.at).toISOString(), action: r.dernier.action, text: r.dernier.texte });
    }
    return { paceMin: pace, trades, wins, hitRatePct: trades ? r2(wins / trades * 100) : null, netPct: r4(netPct), netPctPerTrade: trades ? r4(netPct / trades) : null,
      netUsd: r4(usdNet), open, perStock, lastDecisions: last.sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, LIMITS.decisions),
      lastTrades: state.closed.filter((t) => t.pace === pace).slice(-10).reverse().map((t) => ({ ...t, in: t.in ? new Date(t.in).toISOString() : null, out: new Date(t.out).toISOString() })) };
  });
  const gaps = stocks.map((k) => {
    const d = state.gaps[k.adr] || gapEmpty(), c = num(costs[k.adr]);
    return { stock: k.sym, token: k.adr, minutes: d.n, unreadMinutes: d.unread, meanPct: d.n ? r4(d.sum / d.n) : null, minPct: d.min === null ? null : r4(d.min), maxPct: d.max === null ? null : r4(d.max),
      lastPct: d.last === null ? null : r4(d.last), lastAt: d.lastAt ? new Date(d.lastAt).toISOString() : null, roundTripBps: c,
      entryThresholdPct: c === null ? null : r4(-(c / 100 + REF_GAP.entryMarginPct)), signalMinutes: d.signal, costUnreadMinutes: d.costUnread, referenceStates: d.states, bins: d.bins };
  });
  return { ok: true, status, statusWhy, since: state.since ? new Date(state.since).toISOString() : null, at: new Date(at).toISOString(), persisted,
    ticks: state.ticks, missed: state.missed, skipped: state.skipped, lastTick: state.lastTick ? { at: new Date(state.lastTick.at).toISOString(), block: state.lastTick.block } : null,
    lastMiss: state.lastMiss ? { at: new Date(state.lastMiss.at).toISOString(), why: state.lastMiss.why } : null,
    /* the reads are counted since THIS process started (`runningSince`): the counters are not kept across a deploy */
    runningSince: runningSince ? new Date(runningSince).toISOString() : null,
    reads: budgetReads(budget, at, runningSince || state.since), callsPerTick: 2 + CALLS_PER_STOCK * stocks.length,
    rule: { entryMarginPct: REF_GAP.entryMarginPct, exitGapPct: REF_GAP.exitGapPct, buyUsd: BUY_USD, maxRoundTripBps: CAPS.coutMaxBps },
    paces, gapEdgesPct: GAP_EDGES, gaps, pruned: state.pruned, kept: { closedTrades: state.closed.length, closedTradesMax: LIMITS.closed, seriesDays: Object.keys(state.seriesDays).length, seriesDaysMax: LIMITS.seriesDays },
    notCounted: 'no gas, no slippage beyond each stock\'s measured round trip, entry at the price read, $' + BUY_USD + ' a buy; netPct adds up each closed trade\'s %, it is not a portfolio return' };
}
