/* spore-tools.js — the x402 tools a Spore may pay for, and how it reads each answer. Pure (no network, no chain): shared by the keeper,
 *   the Start plan (which payees the owner lists), the page and the tests.
 *
 * 2026-12-01 (Phil: "time to add other services, make the right choices"). Rule for every tool: it is bought ONLY before an action on
 *   one stock (a bet, a solo bet, cash into a stock vault), and its answer can only make the Spore WAIT; it never makes it act. A read
 *   that fails, or an answer whose shape it does not know, changes nothing (it acts on prices alone). One read serves the colony for
 *   `freshS` (the answer is about the stock, not about the Spore).
 *
 * Chosen from the x402 Bazaar on 01/12, each probed unpaid (402 read, nothing paid), payTo copied from that 402 (never typed):
 *   - news (agentsearchhq, 0.003): headlines of the day (in use since 01/12).
 *   - analyst (x402financialdata.com, 0.005): recent upgrades / downgrades by firm, short interest change.
 *   - earnings (financialdatasets.ai, 0.02): the latest quarterly release, EPS beat / miss.
 * Not chosen: a stock quote (0.002; the Spores read their pool and Chainlink for free), a sentiment verdict (0.05, a black box),
 *   FINRA short volume (0.015, a weak daily signal).
 * The answers' shapes of analyst and earnings are the sellers' published examples: NOT seen paid yet. Parsing is defensive (unknown ->
 *   null signal) and the first real answers are logged with their keys to be checked. */

import { newsSignal } from './spore.js';

const low = (s) => String(s || '').toLowerCase();

/** "NVDAc" -> "NVDA" (the Base tokens end with a lowercase c); null when it does not look like a ticker */
export function tickerOf(symbole) {
  const s = String(symbole || '');
  const t = s.endsWith('c') ? s.slice(0, -1) : s;
  return /^[A-Z][A-Z.]{0,5}$/.test(t) ? t : null;
}

const DAY = 86400;
/** the date of an answer row -> unix seconds, or null */
function whenS(x) {
  if (x === null || x === undefined) return null;
  if (typeof x === 'number' && Number.isFinite(x)) return x > 1e12 ? Math.floor(x / 1000) : x;
  const t = Date.parse(String(x));
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
}

/** analyst answer -> { verdict, bad, good, n, why } | null. Counted over the last 7 days: a firm's downgrade is bad, an upgrade good
 *  (Yahoo actions 'down' / 'up'; 'main', 'reit', 'init' count for neither); short interest up 20 % or more in a month is one bad point.
 *  Clear = at least 1 on one side and more than the other. */
export function analystSignal(j, nowS) {
  if (!j || typeof j !== 'object') return null;
  const rows = Array.isArray(j.upgrades_downgrades) ? j.upgrades_downgrades : null;
  const si = j.short_interest && typeof j.short_interest === 'object' ? Number(j.short_interest.shares_short_change_pct) : NaN;
  if (!rows && !Number.isFinite(si)) return null;   /* not the shape we know: no signal */
  let bad = 0, good = 0;
  for (const r of rows || []) {
    const t = whenS(r && r.date); if (t === null || Number(nowS) - t > 7 * DAY || t - Number(nowS) > DAY) continue;
    const a = low(r.action);
    if (a === 'down') bad += 1; else if (a === 'up') good += 1;
  }
  const shortUp = Number.isFinite(si) && si >= 20;
  if (shortUp) bad += 1;
  const verdict = bad >= 1 && bad > good ? 'bad' : good >= 1 && good > bad ? 'good' : bad + good > 0 ? 'mixed' : 'quiet';
  const why = (bad ? bad + ' bad (downgrade' + (shortUp ? ' or short interest +' + si.toFixed(0) + ' %' : '') + ')' : '') + (bad && good ? ', ' : '') + (good ? good + ' upgrade(s)' : '');
  return { verdict, bad, good, n: (rows || []).length, why: why || 'no rating change this week' };
}

/** earnings answer -> { verdict, why } | null. Only a release filed in the last 3 days counts: an EPS miss is bad, a beat good. */
export function earningsSignal(j, nowS) {
  if (!j || typeof j !== 'object' || !Array.isArray(j.earnings)) return null;
  const e = j.earnings[0];
  if (!e) return { verdict: 'quiet', bad: 0, good: 0, n: 0, why: 'no release found' };
  const t = whenS(e.filing_date);
  if (t === null) return null;
  if (Number(nowS) - t > 3 * DAY || t - Number(nowS) > DAY) return { verdict: 'quiet', bad: 0, good: 0, n: 1, why: 'no release in the last 3 days' };
  const s = low(e.quarterly && e.quarterly.eps_surprise);
  if (s === 'miss') return { verdict: 'bad', bad: 1, good: 0, n: 1, why: 'its results of ' + String(e.filing_date).slice(0, 10) + ' missed the estimates' };
  if (s === 'beat') return { verdict: 'good', bad: 0, good: 1, n: 1, why: 'its results of ' + String(e.filing_date).slice(0, 10) + ' beat the estimates' };
  return { verdict: 'quiet', bad: 0, good: 0, n: 1, why: 'a release, no clear surprise' };
}

/** macro calendar (vextorium) -> { verdict: 'quiet', events: [{ t, name }] } | null. The answer is kept as the list of high-impact
 *  events; the RISK is judged at decision time by macroRisk (the same read stays valid while the clock moves). */
export function macroSignal(j) {
  if (!j || typeof j !== 'object' || !Array.isArray(j.events)) return null;
  const events = [];
  for (const e of j.events.slice(0, 50)) {
    if (!e || e.high_impact === false) continue;
    const t = whenS(e.date_utc); if (t === null) continue;
    events.push({ t, name: String(e.event || 'a macro release').slice(0, 60) });
  }
  return { verdict: 'quiet', events, why: events.length + ' high-impact release(s) ahead' };
}
export const MACRO_BEFORE_S = 3 * 3600, MACRO_AFTER_S = 3600;
/** pure: a high-impact release in the next 3 h, or in the last hour -> { verdict: 'risk', why }; else the signal as read */
export function macroRisk(sig, nowS) {
  if (!sig || !Array.isArray(sig.events)) return sig;
  const e = sig.events.find((x) => x.t - Number(nowS) <= MACRO_BEFORE_S && Number(nowS) - x.t <= MACRO_AFTER_S);
  return e ? { ...sig, verdict: 'risk', why: e.name + (e.t > Number(nowS) ? ' in ' + Math.ceil((e.t - Number(nowS)) / 60) + ' min' : ' just out') } : { ...sig, verdict: 'quiet' };
}

/** headlines (agentsearchhq) -> the news signal, with a why */
export function newsToolSignal(j) {
  const rows = j && Array.isArray(j.results) ? j.results : null;
  if (!rows) return null;
  const s = newsSignal(rows.slice(0, 10).map((x) => ({ title: String((x && x.title) || '').slice(0, 200) })));
  return { ...s, why: s.verdict === 'bad' ? s.bad + ' bad headline(s) out of ' + s.n : s.verdict === 'good' ? s.good + ' good headline(s) out of ' + s.n : s.n + ' headline(s), ' + s.verdict };
}

/** the tools, cheapest first. `price` = the raw USDC each call costs (the client refuses anything above it); `payTo` from the probed 402. */
export const SPORE_TOOLS = Object.freeze([
  Object.freeze({ id: 'news', name: 'News search', price: 3000n, freshS: 7200, payTo: '0xc49b157887e51c21cb655f39cf65d6a4c2a4c337',
    needs: 'name', req: (s) => ({ url: 'https://api.agentsearchhq.com/x402/v1/news', method: 'POST', body: { query: s.name + ' stock', freshness: 'day', max_results: 5 } }),
    signal: (j) => newsToolSignal(j) }),
  Object.freeze({ id: 'analyst', name: 'Analyst ratings', price: 5000n, freshS: DAY, payTo: '0xe4181c7de066959bcca010525304ba68a84768e0',
    needs: 'ticker', req: (s) => ({ url: 'https://www.x402financialdata.com/analyst/' + s.ticker, method: 'GET' }),
    signal: (j, nowS) => analystSignal(j, nowS) }),
  Object.freeze({ id: 'earnings', name: 'Earnings results', price: 20000n, freshS: DAY, payTo: '0xc45e70793c01c6ae4336dd5a5503bac958d32403',
    needs: 'ticker', req: (s) => ({ url: 'https://api.financialdatasets.ai/earnings?ticker=' + s.ticker + '&limit=1', method: 'GET' }),
    signal: (j, nowS) => earningsSignal(j, nowS) }),
  /* 01/12 (Phil: "not only news"): event risk for EVERY stock at once (FOMC, CPI, jobs report...): one read serves the whole colony,
   *   keyed on the market, not on a stock. Probed unpaid 01/12: 3000 on Base, payTo below. */
  Object.freeze({ id: 'macro', name: 'Macro calendar', price: 3000n, freshS: 6 * 3600, payTo: '0xb9f06d2734b7e9d7b21b64c4d8b95bd774b71acf',
    needs: 'market', scope: 'market', req: () => ({ url: 'https://api.vextorium.com/v1/economic-calendar', method: 'POST', body: { days: 2, important: true } }),
    signal: (j) => macroSignal(j) }),
]);
/** technical indicators (x402financialdata, the seller of our analyst tool: same payTo, already on the tools list) -> a signal, or null */
export function technicalSignal(j) {
  const o = low(j && j.signal && j.signal.overall);
  if (!['bullish', 'bearish', 'neutral'].includes(o)) return null;
  const b = Number(j.signal.bullish_count) || 0, n = Number(j.signal.bearish_count) || 0;
  return { verdict: o === 'bullish' ? 'good' : o === 'bearish' ? 'bad' : 'quiet', bad: n, good: b, n: b + n, why: b + ' indicator(s) up, ' + n + ' down' };
}
/** 2026-12-02: OBSERVED tools: read and noted (spore-measure.js), they decide nothing until the measure says they help. Probed unpaid 02/12. */
export const SHADOW_TOOLS = Object.freeze([
  Object.freeze({ id: 'technical', name: 'Technical indicators', price: 5000n, freshS: DAY, shadow: true, payTo: '0xe4181c7de066959bcca010525304ba68a84768e0',
    needs: 'ticker', req: (s) => ({ url: 'https://www.x402financialdata.com/indicators/' + s.ticker, method: 'GET' }), signal: (j) => technicalSignal(j) }),
]);
export const KEEPER_TOOLS = Object.freeze([...SPORE_TOOLS, ...SHADOW_TOOLS]);
export const toolById = (id) => KEEPER_TOOLS.find((t) => t.id === id) || null;

/** 2026-12-02 (live: four tools, 0.031 USDC, read before a 0.10 bet): a tool is worth paying only when it costs at most this share of the
 *  action. 0.10: news and macro (0.003 each); 0.17 and more: analysts; 0.67 and more: earnings. An answer already read is used for free. */
export const TOOL_MAX_BPS = 300n;
export const worthPaying = (t, amount) => amount === null || amount === undefined || t.price * 10000n <= BigInt(amount) * TOOL_MAX_BPS;
/** pure: what the Spore does about an action on a stock, given what each of its tools said.
 *  reads = Map(toolId -> { at, signal | null }) for THIS stock; listed = Set(toolId) its purse may pay; canPay = a purse with money;
 *  usable = Set(toolId) the tool has what it needs for this stock (a name, a ticker). bullish = the action wins if the stock goes up.
 *  -> { kind: 'go' | 'wait' | 'fetch', tool?, why }. A tool is fetched only if listed, usable and stale; the first stale one is asked
 *  first (cheapest first); once every tool is fresh (or failed), one clear verdict against the action makes it wait. */
export function toolsGate(reads, nowS, { bullish = true, canPay = false, listed = new Set(), usable = new Set(), amount = null, pays = () => true /* which tools its curiosity gene pays for (spore-genes.js) */ } = {}) {
  const against = bullish ? 'bad' : 'good';
  const waits = [];
  for (const t of SPORE_TOOLS) {
    if (!listed.has(t.id) || !usable.has(t.id)) continue;
    const r = reads && reads.get(t.id);
    const fresh = r && Number.isFinite(Number(r.at)) && Number(nowS) - Number(r.at) < t.freshS;
    if (!fresh) { if (canPay && worthPaying(t, amount) && pays(t.id)) return { kind: 'fetch', tool: t.id, why: 'it reads ' + t.name.toLowerCase() + ' on this stock first' }; continue; }
    const s = t.id === 'macro' ? macroRisk(r.signal, nowS) : r.signal;
    /* event risk cuts both ways: it waits whatever the direction */
    if (s && (s.verdict === against || s.verdict === 'risk')) waits.push(t.name + ': ' + (s.why || s.verdict));
  }
  /* an observed tool is read once the deciding ones are, only when it is worth its price; what it says changes nothing below */
  for (const t of SHADOW_TOOLS) {
    const r = reads && reads.get(t.id);
    if (listed.has(t.id) && usable.has(t.id) && canPay && amount !== null && worthPaying(t, amount) && !(r && Number(nowS) - Number(r.at) < t.freshS)) return { kind: 'fetch', tool: t.id, why: 'it notes ' + t.name.toLowerCase() + ' (observed only)' };
  }
  if (waits.length) return { kind: 'wait', why: 'it waits instead of going ' + (bullish ? 'up' : 'down') + ': ' + waits.join('; ') };
  return { kind: 'go', why: 'its tools found nothing against it' };
}
