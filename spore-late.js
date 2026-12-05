/* spore-late.js -- the "late leader" bet (2026-12-05, Phil: "keep the bets on, find the winning strategy"; he chose "Spores late, close the
 *   hole after"). Pure: no key, no RPC.
 *   WHY IT WINS (STUDY-spore-paris-20261205.md, round 2, R2-2, on-chain swaps, 487 markets; contract checked by Claude):
 *   PredictionMarketV2 fixes the strike K at openMarket (l. 464), takes bets until obsEnd - 1 h (l. 475) and settles on the 1 h pool TWAP
 *   ending at obsEnd, with a dead band (25 bps pool-only, 51 bps two-family). Markets open days before obsEnd, so at the betting cutoff the
 *   price is already far from an old K and only the last hour can move it back. Measured: the side leading at the cutoff wins 239 of 258
 *   decided markets (92.6 %), 43/44 at 0.25-0.5 % from K, 51/52 at 0.5-1 %, 93/94 beyond 1 %; 11 of 11 matched the on-chain outcome.
 *   THE LIMITS, said where the rule lives: (1) it earns only when the other side holds money that is not the same person's (else it is a
 *   transfer between one person's pockets, minus the 3 % fee); (2) a one-sided market is refunded and the bet only pays its gas, so the
 *   other side must already hold money; (3) it is a hole of the game: early bettors lose to late ones. Closing it is planned (Phil).
 *   DOES NOT PROVE: a market regime other than the 42 days measured; how other bettors react once late betting is known. */

/* the game's own numbers (PredictionMarketV2: TWAP_WINDOW 3600, OFF_DEAD_BAND_BPS 25, TWO_DEAD_BAND_BPS 51; prediction.js DEAD_BAND_BPS) */
export const BAND_BPS = Object.freeze([25n, 51n]);       /* by mode index: 0 POOL_ONLY, 1 TWO_FAMILY */
/* the window before the cutoff (closesAt) in which a Spore bets: the keeper's round is 120 s and one round sends one transaction, so 20 min
 *   leave several rounds; never in the last 2 min (the transaction must land before the cutoff, or the game reverts BettingClosed) */
export const LATE_WINDOW_S = 1200;
export const LATE_SAFETY_S = 120;
/* how far beyond the dead band the price must be: 25 bps over the band (pool-only: >= 0.50 %, measured 98.1 % at 0.5-1 %) */
export const LATE_MARGIN_BPS = 25n;

/** is this market in its late window now? (closesAt = obsEnd - 1 h, as marketRow gives it) */
export function inLateWindow(m, nowS) {
  const c = Number(m && m.closesAt), t = Number(nowS);
  if (!Number.isFinite(c) || !Number.isFinite(t)) return false;
  return t >= c - LATE_WINDOW_S && t <= c - LATE_SAFETY_S;
}

/** the late-leader read of one market: { ok, side (0 YES above K, 1 NO under), distBps, needBps, why }. price and strike: the game's 8
 *  decimals (price = the game's own poolPriceAt). The other side (`otherPot`, raw USDC) must already hold money: a one-sided book refunds. */
export function lateLeader(m, price, nowS, otherPotOf = null) {
  if (!m || !m.raw || m.raw.strike == null) return { ok: false, why: 'not read' };
  if (!inLateWindow(m, nowS)) return { ok: false, why: 'not in its last ' + LATE_WINDOW_S / 60 + ' min before the bets close' };
  let p, k;
  try { p = BigInt(price); k = BigInt(m.raw.strike); } catch (_) { return { ok: false, why: 'no price' }; }
  if (k <= 0n || p <= 0n) return { ok: false, why: 'no price' };
  if (p === k) return { ok: false, why: 'exactly on the line' };
  const side = p > k ? 0 : 1, dist = p > k ? p - k : k - p, distBps = (dist * 10000n) / k;
  const band = BAND_BPS[Number(m.modeIdx)] ?? BAND_BPS[1];   /* an unknown mode takes the wider band */
  const needBps = band + LATE_MARGIN_BPS;
  if (distBps < needBps) return { ok: false, side, distBps, needBps, why: 'only ' + Number(distBps) / 100 + ' % from the line, it needs ' + Number(needBps) / 100 + ' %' };
  const other = otherPotOf ? otherPotOf(m, side) : BigInt((side === 0 ? m.raw.potNo : m.raw.potYes) || 0);
  if (BigInt(other || 0) <= 0n) return { ok: false, side, distBps, needBps, why: 'nobody on the other side: it would only be refunded' };
  return { ok: true, side, distBps, needBps, why: 'late leader: ' + (side === 0 ? 'above' : 'under') + ' the line by ' + Number(distBps) / 100 + ' % with the bets closing soon' };
}
