/* spore-timing.js — WHEN a Spore's stock vault may buy or sell (2026-12-04, Phil: "a timing point in the genes, for buy / sell / hold").
 * PURE: no fetch, no clock, no fs. The keeper (keeper-agentvault.js) asks it before sending a Spore's hold-rule trade.
 * MEASURED BEFORE BUILT (04/12, 12 days of the server's per-minute pool + Chainlink series, 10 stocks, and the colony's 42 trades read
 *   from their receipts, 02/12 -> 04/12):
 *   - weekday nights are NOT the problem: the reference stays live (state A_JOUR 95 % of those minutes), the pool tracks it as well as
 *     in the US session (mean |gap| 0.23 % vs 0.28 %), and the night buys cost 0.00 % over the reference (24 buys) vs +0.20 % in the
 *     session (10 buys). The night NVDA stop (fa1b, 09:19 UTC) sold 0.16 % from the reference: a real fall, not noise.
 *   - WEEKENDS / HOLIDAYS are: the feed holds its last value and the pool drifts from it 2.4 times more (mean 0.55 %, p90 1.23 %).
 *     -> rule 2: while a stock's reference is frozen, a Spore's vault neither buys nor sells by its hold rule. The vault's own on-chain
 *        stop is not ours to hold: it still acts.
 *   - THE ENTRY: buys made with the pool above the reference paid +0.21 % over it (21 buys), at or under it -0.19 % (13 buys).
 *     -> rule 1 (a gene, derived from `patience`): a Spore waits for the pool to come to or under the reference, up to its own wait,
 *        then buys anyway. An impatient one (wait 0) buys at once, as before.
 *   WHAT IT IS NOT: the gap is not a profit signal (the server's shadow agent trading the gap in and out: 1008 trades, 28 % won,
 *   -0.14 % a trade). It only times a buy the Spore would make anyway. Two days of trades: a small sample.
 * A READ FAILURE IS NOT A REFUSAL: when the reference was not read (recorder off, backing off, stale tick), nothing is held back. */

/** the longest a Spore waits for a cheaper entry (the most patient genome) */
export const ENTRY_WAIT_MAX_S = 12 * 3600;
/** buy at once when the pool is at most this far ABOVE the reference, in % */
export const ENTRY_MARGIN_PCT = 0;
/** a reference row older than this is "not read" (the recorder ticks every minute) */
export const TIMING_READ_MAX_AGE_S = 300;
/** the reference states (reference-action.js fraicheurReference) that mean "frozen": weekend, stale on a weekday (holiday, halt), paused */
export const FROZEN = Object.freeze(['DERNIERE_VALEUR', 'PERIME', 'FIGE_PAUSE']);

/** game880 -- MEASURED 2026-12-06 (a Sunday, every feed held since Friday): Spore vaults BOUGHT at 10:55, 10:57, 14:11 and 14:12 UTC (tx from the
 *  keeper, vault trade()). The gate opens when the reference is not read, and it was not: the recorder takes its first reading 4 min after each
 *  boot (14:11 = 1.5 min after a deploy), and it backs off when its node rate-limits it (lastMiss 14:12:05; 146 missed + 201 skipped minutes
 *  since 23/11). A WEEKEND NEEDS NO READING: on Saturday and Sunday, New York time, every stock reference is held (reference-action.js
 *  fraicheurReference, the same rule). So a missing read on a weekend holds the trade; on a weekday it still holds nothing (a holiday or a
 *  halt is only known by a reading). Pure: true on Saturday and Sunday in New York; false on a bad clock. */
export function usWeekend(nowMs) {
  try { const d = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(new Date(nowMs)); return d === 'Sat' || d === 'Sun'; }
  catch (_) { return false; }
}

/** its wait for a cheaper entry, in seconds, from the genome's patience (patienceRounds 0..30): 0 to 12 h */
export function entryWaitS(gn) {
  const p = Number(gn && gn.patienceRounds);
  if (!Number.isFinite(p)) return 0;
  return Math.round((Math.max(0, Math.min(30, p)) / 30) * ENTRY_WAIT_MAX_S);
}

/**
 * may this hold-rule trade go now?
 * @param {{ buy: boolean, read: null | { fraicheur: string, gapPct: number|null, ageS: number }, waitS: number, waitingSinceS: number|null, nowS: number }} x
 *   read = the last reference row for the stock (null = not read); gapPct = pool / reference - 1, in %.
 * @returns {{ go: boolean, why: string, waitingSinceS: number|null }} waitingSinceS = what the caller keeps for the next ask
 */
export function sporeTimingGate({ buy, read, waitS, waitingSinceS = null, nowS }) {
  const fresh = !!read && Number.isFinite(Number(read.ageS)) && Number(read.ageS) <= TIMING_READ_MAX_AGE_S && typeof read.fraicheur === 'string';
  if (!fresh && usWeekend(Number(nowS) * 1000)) {
    return { go: false, why: 'US markets are closed for the weekend (its reference price was not read; the calendar is enough): no ' + (buy ? 'buy' : 'sale') + ' until Monday', waitingSinceS: buy ? waitingSinceS : null };
  }
  if (!fresh) return { go: true, why: 'its reference price was not read: no timing applied', waitingSinceS: null };
  if (FROZEN.includes(read.fraicheur)) {
    return { go: false, why: 'its stock\'s reference price is frozen (market closed): no ' + (buy ? 'buy' : 'sale') + ' until it moves again', waitingSinceS: buy ? waitingSinceS : null };
  }
  if (!buy) return { go: true, why: 'market open', waitingSinceS: null };
  const gap = Number(read.gapPct);
  if (read.gapPct === null || read.gapPct === undefined || !Number.isFinite(gap)) return { go: true, why: 'its gap to the reference was not read: no timing applied', waitingSinceS: null };
  if (gap <= ENTRY_MARGIN_PCT) return { go: true, why: 'the pool is at or under its reference (' + gap.toFixed(2) + ' %)', waitingSinceS: null };
  const w = Math.max(0, Math.floor(Number(waitS) || 0));
  if (w === 0) return { go: true, why: 'impatient: it buys at once', waitingSinceS: null };
  const since = Number.isFinite(Number(waitingSinceS)) && waitingSinceS !== null ? Number(waitingSinceS) : Number(nowS);
  if (Number(nowS) - since >= w) return { go: true, why: 'it waited its ' + Math.round(w / 360) / 10 + ' h for a cheaper entry: buying anyway', waitingSinceS: null };
  return { go: false, why: 'the pool is ' + gap.toFixed(2) + ' % above its reference: it waits for a cheaper entry (up to ' + Math.round(w / 360) / 10 + ' h)', waitingSinceS: since };
}
