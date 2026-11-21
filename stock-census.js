/* stock-census.js — THE DAILY CENSUS OF EVERY TOKENIZED STOCK THE APP NAMES: UNITS ON BASE, AND ITS POOLS JUDGED BY THE APP'S RULE (2026-11-19).
 *
 * Owner's go of 2026-11-19, item 3. Once a day the server reads, for every stock of the registry (ACTIONS_COINBASE) and every
 *   display-only stock (DISPLAY_ONLY_STOCKS): totalSupply() and decimals(), then its USDC pools on BOTH Aerodrome CL factories and its
 *   measured Uniswap v4 keys (cles-v4-actions.js), each quoted and judged by THE SAME CODE as the Market's route pass:
 *   coterVenueCL / coterVenueV4 / verdictVenue (liquidite-actions.js, REGLES: 1 % at $10, 2 % round trip, $10,000 usable depth).
 * Measured facts this module was written against (2026-11-19, scratch venues.json, head 59 431 748): the 29 display-only stocks read
 *   supply 0 and no pool; RBLXc's best pool held ≈ $25 (ECART, a sale back losing 97 %); MCDc's 'aero-new' pool held ≈ $105k and passed.
 * ⛔ WHAT THE CENSUS NEVER DOES: enable a Buy. A display-only stock that now has units AND a pool that passes is FLAGGED
 *   (`newlyEligible`), and the copy says a person decides. The registry (paires.js) changes only by a human commit.
 * ⛔ THREE STATES, NEVER TWO: a venue not read makes the stock NON_MESURE unless another venue PASSES (a refusal is never concluded
 *   while a pool is unread: same rule as verdictVenue). A supply not read is `null`, never 0.
 * Pure: `appel` (eth_call at the caller's pinned block) and `appelDevis` (the same, with the quoter override for 'aero-new') are
 *   injected. No write, no signature. */
import { coterVenueCL, coterVenueV4, verdictVenue, verdictServi, meilleureVenue, REGLES, VENUES_CL, ETH_NATIF_V4 } from './liquidite-actions.js';
import { USDC_BASE } from './frais-creation.js';
import { LOGS_INITIALIZE_ACTIONS } from './cles-v4-actions.js';
import { decoderInitialize } from './pools-du-jeton.js';
import { ACTIONS_COINBASE, DISPLAY_ONLY_STOCKS } from './paires.js';
import { selecteur } from './keccak.js';
import { stockCensusSentence } from './stock-copy.js';

export const CENSUS_PERIOD_MS = 24 * 60 * 60 * 1000;
/** a census older than this is served with `stale: true` (a missed day is said, not hidden) */
export const CENSUS_STALE_MS = 36 * 60 * 60 * 1000;
export const CENSUS_VERSION = 1;
const SEL_TOTAL_SUPPLY = selecteur('totalSupply()');
const SEL_DECIMALS = selecteur('decimals()');
const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x || '').toLowerCase();
const firstWord = (hex) => { const h = String(hex || ''); if (!/^0x[0-9a-fA-F]{64,}$/.test(h)) throw new Error('short answer'); return BigInt('0x' + h.slice(2, 66)); };

/** the measured v4 keys of a stock against USDC or native ETH, by stock address (decoded from the RAW Initialize logs: the poolId is
 *  recomputed, an altered log gives nothing; a key against anything else — a block, another stock — is not a buy venue and is dropped;
 *  the same key twice is kept once) */
export function v4KeysByStock(logs = LOGS_INITIALIZE_ACTIONS) {
  const m = new Map(), seen = new Set();
  const quotes = new Set([low(USDC_BASE), ETH_NATIF_V4]);
  for (const l of logs) {
    let d = null;
    try { d = decoderInitialize(l); } catch (_) { d = null; }
    if (!d || !d.cle || !d.poolId || seen.has(d.poolId)) continue;
    const c0 = low(d.cle.currency0), c1 = low(d.cle.currency1);
    const stock = quotes.has(c0) && !quotes.has(c1) ? c1 : (quotes.has(c1) && !quotes.has(c0) ? c0 : null);
    if (!stock || !ADR.test(stock)) continue;
    seen.add(d.poolId);
    if (!m.has(stock)) m.set(stock, []);
    m.get(stock).push(d.cle);
  }
  return m;
}

/**
 * ⛔⛔ 2026-11-19 (owner: « a newly listed stock gets its key automatically instead of by hand ») — THE v4 KEYS, DISCOVERED: the
 *   PoolManager's Initialize logs naming one of `stocks` (topic 2 or topic 3), read window by window from `from` to `to`. Returns the
 *   RAW logs (decoderInitialize re-derives each key and refuses an altered one) and the windows not read — a window not read is said,
 *   and the caller resumes from the first one (never « no pool » for a window that was not read).
 * @param {(m:string,p:any[])=>Promise<any>} p.rpc
 */
export const V4_SCAN_WINDOW = 50_000;
export async function discoverV4Logs({ rpc, poolManager, topicInit, stocks, from, to, window = V4_SCAN_WINDOW, pause = 0 }) {
  const list = [...new Set((stocks || []).map(low).filter((a) => ADR.test(a)))].map((a) => '0x' + a.slice(2).padStart(64, '0'));
  const logs = [], unread = [];
  if (!list.length || !(to >= from)) return { logs, unread, to: Number.isSafeInteger(to) ? to : null };
  for (let x = from; x <= to; x += window) {
    const y = Math.min(to, x + window - 1);
    for (const topics of [[topicInit, null, list], [topicInit, null, null, list]]) {
      try {
        const r = await rpc('eth_getLogs', [{ address: poolManager, topics, fromBlock: '0x' + x.toString(16), toBlock: '0x' + y.toString(16) }]);
        if (!Array.isArray(r)) throw new Error('not a log list');
        logs.push(...r);
      } catch (e) { unread.push({ from: x, to: y, why: String((e && e.message) || e).slice(0, 120) }); }
    }
    if (pause) await new Promise((ok) => setTimeout(ok, pause));
  }
  return { logs, unread, to };
}

/**
 * ONE INCREMENTAL DISCOVERY PASS (the server's daily census): from the block after `state.to` (or after `baselineTo`, the head of the
 * shipped baseline file) up to `head`, at most `maxBlocks` per pass (a late server catches up over a few days). A window not read stops
 * the pass THERE: `to` is set just before it, so the next pass reads it again — a missed window is never skipped as « no pool ».
 * `backlog` = ranges the baseline could NOT read ({ from, to }): each pass first re-reads up to `maxBlocks` of them; a range read is
 * removed, one not read stays (state.backlog). Returns { state: { to, logs, backlog }, unread } (logs = RAW logs found beyond the baseline).
 */
export async function v4DiscoveryPass({ rpc, poolManager, topicInit, stocks, state = null, baselineTo, backlog = [], head, maxBlocks = 500_000, window = 10_000, pause = 0 }) {
  const prev = state && Number.isSafeInteger(state.to) && Array.isArray(state.logs)
    ? { ...state, backlog: Array.isArray(state.backlog) ? state.backlog : [] } : { to: baselineTo, logs: [], backlog: backlog.map((b) => ({ from: b.from, to: b.to })) };
  const seen = new Set(prev.logs.map((l) => l.transactionHash + ':' + l.logIndex));
  const logs = [...prev.logs];
  const ajouter = (list, stop) => { for (const l of list) { const k = l.transactionHash + ':' + l.logIndex; if (parseInt(l.blockNumber, 16) <= stop && !seen.has(k)) { seen.add(k); logs.push(l); } } };
  const unread = [];
  /* 1. the backlog the baseline left (oldest first), within this pass's budget */
  let budget = maxBlocks;
  const restant = [];
  for (const b of prev.backlog) {
    if (budget <= 0) { restant.push(b); continue; }
    const to = Math.min(b.to, b.from + budget - 1);
    const r = await discoverV4Logs({ rpc, poolManager, topicInit, stocks, from: b.from, to, window, pause });
    budget -= to - b.from + 1;
    const stop = r.unread.length ? Math.min(...r.unread.map((u) => u.from)) - 1 : to;
    ajouter(r.logs, stop);
    unread.push(...r.unread);
    if (stop < b.to) restant.push({ from: stop + 1, to: b.to });
  }
  /* 2. forward from the last block read — its own budget: a long backlog never delays a newly listed stock */
  let toFwd = prev.to;
  const from = Math.max(prev.to, baselineTo) + 1;
  const to = Math.min(head, from + maxBlocks - 1);
  if (to >= from) {
    const r = await discoverV4Logs({ rpc, poolManager, topicInit, stocks, from, to, window, pause });
    const stop = r.unread.length ? Math.min(...r.unread.map((u) => u.from)) - 1 : to;
    ajouter(r.logs, stop);
    unread.push(...r.unread);
    toFwd = Math.max(prev.to, stop);
  }
  return { state: { to: toFwd, logs, backlog: restant }, unread };
}

/** every stock the app names: the registry, then the display-only list (an address in both is the registry's), then `proven` — the
 *  stocks the server proved on chain (actions-chaine.js: [{ adr, symbol }]), so a newly listed stock is measured without a hand edit */
export function censusTargets({ registry = ACTIONS_COINBASE, displayOnly = DISPLAY_ONLY_STOCKS, proven = [] } = {}) {
  const out = new Map();
  for (const s of registry) { const a = low(s.adr); if (ADR.test(a)) out.set(a, { adr: a, symbol: s.symbole, inRegistry: true, displayOnly: false }); }
  for (const s of displayOnly) { const a = low(s.adr); if (ADR.test(a) && !out.has(a)) out.set(a, { adr: a, symbol: s.symbol, inRegistry: false, displayOnly: true }); }
  for (const s of proven || []) { const a = low(s && s.adr); if (ADR.test(a) && !out.has(a)) out.set(a, { adr: a, symbol: (s.symbol || s.sym || null), inRegistry: false, displayOnly: false }); }
  return [...out.values()];
}

/**
 * ONE STOCK. Returns a JSON-safe record:
 *   { adr, symbol, inRegistry, displayOnly, supply: string|null, decimals: number|null, venues: { [id]: served verdict },
 *     code: null (passes) | 'SANS_POOL' | 'NON_MESURE' | a verdict code, passes, best: served verdict + venue | null,
 *     newlyEligible, sentence }
 */
export async function censusStock({ appel, appelDevis = appel, target, v4Keys = new Map(), cachePools = null, maintenant = Date.now(), regles = REGLES, ethUsdMicro = null }) {
  const t = target;
  /* `t` = when THIS stock was read (the copy dates each line with it; a v4 Buy needs it fresh: stock-copy.js v4BuyPassesCensus) */
  const rec = { adr: t.adr, symbol: t.symbol, t: maintenant, inRegistry: !!t.inRegistry, displayOnly: !!t.displayOnly, supply: null, decimals: null, venues: {}, code: 'NON_MESURE', passes: false, best: null, newlyEligible: false };
  try { rec.supply = String(firstWord(await appel(t.adr, SEL_TOTAL_SUPPLY))); } catch (_) { rec.supply = null; }
  try { const d = Number(firstWord(await appel(t.adr, SEL_DECIMALS))); rec.decimals = Number.isInteger(d) && d >= 0 && d <= 36 ? d : null; } catch (_) { rec.decimals = null; }
  const verdicts = [];
  for (const venue of VENUES_CL) {
    let c;
    try { c = await coterVenueCL({ appel, appelDevis: venue === 'aero-new' ? appelDevis : appel, venue, adr: t.adr, cachePools, maintenant, regles }); }
    catch (e) { c = { etat: 'NON_MESURE', venue, pourquoi: String((e && e.message) || e).slice(0, 120), pools: [] }; }
    verdicts.push(verdictVenue(c, regles));
  }
  const keys = v4Keys.get(t.adr) || [];
  if (keys.length) {
    let c;
    try { c = await coterVenueV4({ appel, cles: keys, adr: t.adr, regles, ethUsdMicro }); }
    catch (e) { c = { etat: 'NON_MESURE', venue: 'uniswap-v4', pourquoi: String((e && e.message) || e).slice(0, 120), pools: [] }; }
    verdicts.push(verdictVenue(c, regles));
  }
  for (const v of verdicts) rec.venues[v.venue] = { ...verdictServi(v), etat: v.etat };
  const passing = meilleureVenue(verdicts);
  if (passing) {
    rec.passes = true; rec.code = null; rec.best = { ...verdictServi(passing), venue: passing.venue };
  } else if (verdicts.some((v) => v.etat !== 'OK')) {
    rec.code = 'NON_MESURE';
  } else if (verdicts.every((v) => v.code === 'SANS_POOL')) {
    rec.code = 'SANS_POOL';
  } else {
    /* no venue passes, every venue read: the best QUOTED pool (largest output at $10), else the first venue with a pool */
    const withPool = verdicts.filter((v) => v.pool);
    const quoted = withPool.filter((v) => typeof v.achat === 'bigint' && v.achat > 0n);
    const pick = quoted.length ? quoted.reduce((x, y) => (y.achat > x.achat ? y : x)) : withPool[0];
    rec.code = pick.code; rec.best = { ...verdictServi(pick), venue: pick.venue };
  }
  /* ⛔ FLAGGED, NEVER ENABLED: units issued AND a pool that passes, on a stock the app only displays */
  rec.newlyEligible = rec.displayOnly && rec.passes && /^\d+$/.test(String(rec.supply)) && BigInt(rec.supply) > 0n;
  rec.sentence = stockCensusSentence(rec);
  return rec;
}

/** the whole census: one stock after the other (`pause` ms between two), never throws for one stock */
export async function runStockCensus({ appel, appelDevis = appel, targets = censusTargets(), v4Keys = v4KeysByStock(), cachePools = null, bloc = null, pause = 0, maintenant = () => Date.now(), ethUsdMicro = null }) {
  const t0 = maintenant();
  const records = [];
  for (const target of targets) {
    let rec;
    try { rec = await censusStock({ appel, appelDevis, target, v4Keys, cachePools, maintenant: maintenant(), ethUsdMicro }); }
    catch (e) { rec = { adr: target.adr, symbol: target.symbol, t: maintenant(), inRegistry: !!target.inRegistry, displayOnly: !!target.displayOnly, supply: null, decimals: null, venues: {}, code: 'NON_MESURE', passes: false, best: null, newlyEligible: false, erreur: String((e && e.message) || e).slice(0, 120) }; rec.sentence = stockCensusSentence(rec); }
    records.push(rec);
    if (pause) await new Promise((r) => setTimeout(r, pause));
  }
  return { v: CENSUS_VERSION, code: CENSUS_CODE, t: t0, fini: maintenant(), bloc: Number.isSafeInteger(bloc) ? bloc : null, ethUsdMicro: ethUsdMicro === null ? null : String(ethUsdMicro), records, summary: censusSummary(records) };
}

/** the counts and the lists a person reads first */
export function censusSummary(records) {
  const r = Array.isArray(records) ? records : [];
  const sym = (x) => x.symbol || x.adr;
  return {
    total: r.length,
    registry: r.filter((x) => x.inRegistry).length,
    displayOnly: r.filter((x) => x.displayOnly).length,
    supplyNotRead: r.filter((x) => x.supply === null).length,
    zeroSupply: r.filter((x) => x.supply === '0').length,
    passes: r.filter((x) => x.passes).map(sym),
    /* in the registry, every venue read, none passes: what the app must not offer a Buy on today */
    registryFailsToday: r.filter((x) => x.inRegistry && !x.passes && x.code !== 'NON_MESURE').map(sym),
    notMeasured: r.filter((x) => x.code === 'NON_MESURE').map(sym),
    newlyEligible: r.filter((x) => x.newlyEligible).map(sym),
    rule: { ecartMaxBps: REGLES.ecartMaxBps, perteMaxBps: REGLES.perteMaxBps, usdcMin: String(REGLES.usdcMin), perteProfondeurMaxBps: REGLES.perteProfondeurMaxBps },
    note: 'Read-only. A display-only stock listed in newlyEligible has units and a pool that passes; Buy stays off until a person adds it to the stock list.',
  };
}

/* ══ 2026-11-19 (lead: « the served census predates the census code; nothing has the aero-new verdict yet ») ══════════════════════
 * CENSUS_CODE names the census CODE a stored census was written by (its targets and its judging). A census on disk written by an
 *   older code — or one that misses a stock the app names now (a registry addition, a new display-only batch, a newly proven stock) —
 *   is re-run at boot instead of waiting up to 24 h. Bump CENSUS_CODE whenever what a census measures changes. */
export const CENSUS_CODE = '2026-11-19b';
/** a census is re-run before its day is up after a failed or partial pass, but never more often than this */
export const CENSUS_RETRY_MS = 6 * 60 * 60 * 1000;

/**
 * WHY THE STORED CENSUS MUST BE RE-RUN NOW, or null. `targets` = censusTargets() of now.
 *   'MISSING'  no census at all;
 *   'CODE'     written by an older census code (CENSUS_CODE) — a full pass;
 *   'AGE'      a day old (the daily cadence) — a full pass;
 *   'COVERAGE' a stock the app names now has no record — only those (`missing`) are read and merged (mergeCensus).
 */
export function censusRerunReason(census, targets = [], { now = Date.now(), code = CENSUS_CODE, periodMs = CENSUS_PERIOD_MS } = {}) {
  if (!census || !Array.isArray(census.records)) return { reason: 'MISSING', missing: [] };
  if (census.code !== code) return { reason: 'CODE', missing: [] };
  if (!(now - Number(census.t) < periodMs)) return { reason: 'AGE', missing: [] };
  /* 2026-11-21 (ANTc moved from display-only to the registry, measured live after the deploy: its stored record still said displayOnly,
   *   so the Market kept « no Buy » until the next daily pass): a record whose registry / display-only status no longer matches its
   *   target is re-measured with the missing ones */
  const parAdr = new Map(census.records.filter(Boolean).map((r) => [low(r.adr), r]));
  const perime = (t, r) => (t.inRegistry !== undefined && !!r.inRegistry !== !!t.inRegistry) || (t.displayOnly !== undefined && !!r.displayOnly !== !!t.displayOnly);
  const missing = (targets || []).filter((t) => t && ADR.test(low(t.adr)) && (!parAdr.has(low(t.adr)) || perime(t, parAdr.get(low(t.adr)))));
  return missing.length ? { reason: 'COVERAGE', missing } : null;
}

/** a partial pass (the stocks a census missed) merged into it: its records replace any of the same address, the census keeps its
 *  own `t` (the daily cadence is the full pass's), the summary is recomputed over every record */
export function mergeCensus(census, partial) {
  if (!census || !Array.isArray(census.records)) return partial;
  if (!partial || !Array.isArray(partial.records) || !partial.records.length) return census;
  const neuf = new Set(partial.records.map((r) => low(r.adr)));
  const records = [...census.records.filter((r) => !neuf.has(low(r.adr))), ...partial.records];
  return { ...census, records, summary: censusSummary(records), complete: { t: partial.t, n: partial.records.length } };
}

/**
 * ⛔⛔ THE ROUTE OF A STOCK, COMPLETED BY ITS CENSUS RECORD (2026-11-19, lead: « the Market row / route uses the census's best passing
 *   venue for the Buy, through the existing rail code »). The server's route pass reads a stock's routes 30 at a time and only when
 *   its supply is read; the daily census reads every stock. When the census record says the stock PASSES on the newer Aerodrome
 *   factory ('aero-new') and the served route does not say better, the route gets `meilleure: 'aero-new'` with the census's verdict —
 *   the SAME fields the route pass serves (verdictServi), so the rail planner (rails-api.js venueNeuveDe) takes it unchanged and
 *   re-judges the pool's depth at plan time (porteAchatNeuve): a pool drained since the census is refused there, named.
 * The census never overrides:
 *   - a route that already serves 'aero-new' as best, or whose usual route passes (achetable: true);
 *   - a route verdict on 'aero-new' read AFTER the census record (`routeT` >= rec.t): the fresher read wins, pass or fail;
 *   - a stock this app does not admit (`admise` = estDeviseConnue: the registry) — HORS_REGISTRE stays off, like venuesServies;
 *   - a record older than `maxAgeMs`, or one whose best pool is not an address with a tick spacing.
 * Pure. Returns the route unchanged, or a NEW object (never mutates `route`).
 */
export function routeWithCensus({ route = null, routeT = null, rec = null, admise = false, now = Date.now(), maxAgeMs = CENSUS_STALE_MS }) {
  if (route && (route.meilleure === 'aero-new' || route.achetable === true)) return route;
  if (admise !== true || !rec || typeof rec !== 'object' || rec.passes !== true) return route;
  const b = rec.best;
  if (!b || b.venue !== 'aero-new' || b.passe !== true || !ADR.test(low(b.pool)) || b.tickSpacing === null || !Number.isInteger(Number(b.tickSpacing))) return route;
  const t = Number(rec.t);
  if (!(Number.isFinite(t) && t > 0 && now - t <= maxAgeMs && t <= now + 60000)) return route;
  if (route && route.venues && route.venues['aero-new'] && Number(routeT) >= t) return route;
  const venue = { ...b, pool: low(b.pool), tickSpacing: Number(b.tickSpacing) };
  return { ...(route || { achetable: false, code: null, phrase: null, pool: null, tickSpacing: null, usdcPool: null, ecartBps: null, perteBps: null }),
    venues: { ...((route && route.venues) || {}), 'aero-new': venue }, meilleure: 'aero-new', meilleureSource: 'census', meilleureLu: new Date(t).toISOString() };
}

/** what /api/actions/recensement serves: the stored census, `stale` past CENSUS_STALE_MS, or a NON_MESURE envelope before the first one */
export function censusServed(census, now = Date.now()) {
  if (!census || !Array.isArray(census.records)) return { etat: 'NON_MESURE', pourquoi: 'no census has run yet', records: [], summary: null };
  return { etat: 'OK', stale: now - Number(census.t) > CENSUS_STALE_MS, ...census };
}

/** a census read back from disk is kept only if it has the shape this module writes */
export function censusFromDisk(x) {
  if (!x || x.v !== CENSUS_VERSION || !Number.isFinite(x.t) || !Array.isArray(x.records)) return null;
  if (!x.records.every((r) => r && ADR.test(String(r.adr || '')) && (r.supply === null || (typeof r.supply === 'string' && /^\d+$/.test(r.supply))))) return null;
  return x;
}
