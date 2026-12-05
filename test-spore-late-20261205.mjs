/* test-spore-late-20261205.mjs -- the late-leader bet rule (spore-late.js). Proves the pure rule: window, side, distance over the band,
 *   the other side's money. DOES NOT PROVE: the edge itself (STUDY-spore-paris-20261205.md R2-2 measured it on chain), the keeper wiring. */
import { lateLeader, inLateWindow, LATE_WINDOW_S, LATE_SAFETY_S, BAND_BPS, LATE_MARGIN_BPS } from './spore-late.js';
let ok = 0, ko = 0;
const t = (m, c) => { if (c) ok++; else { ko++; console.log('KO ', m); } };
const C = 1_800_000_000, K = 100_0000_0000n;   /* closesAt, strike 100.00 USD (8 decimals) */
const mk = (o = {}) => ({ id: 1, closesAt: C, modeIdx: 0, raw: { strike: String(K), potYes: '100000', potNo: '200000' }, ...o });
const at = (pct) => K + (K * BigInt(Math.round(pct * 100))) / 10000n;   /* price pct % from K */
const IN = C - 600;

t('window: 10 min before the cutoff is in', inLateWindow(mk(), IN));
t('window: 21 min before is out (too early: the price can still come back)', !inLateWindow(mk(), C - LATE_WINDOW_S - 60));
t('window: 1 min before is out (the tx could land after BettingClosed)', !inLateWindow(mk(), C - 60));
t('window: exactly at the bounds', inLateWindow(mk(), C - LATE_WINDOW_S) && inLateWindow(mk(), C - LATE_SAFETY_S) && !inLateWindow(mk(), C - LATE_SAFETY_S + 1));
t('above the line by 0.8 % -> YES (0)', (() => { const r = lateLeader(mk(), at(0.8), IN); return r.ok && r.side === 0; })());
t('under the line by 0.8 % -> NO (1)', (() => { const r = lateLeader(mk(), at(-0.8), IN); return r.ok && r.side === 1; })());
t('the side is the LEADER whatever the Spore\'s mood (no contrarian bet against a 98 % side)', lateLeader(mk(), at(-2), IN).side === 1 && lateLeader(mk(), at(2), IN).side === 0);
t('pool-only: needs band 25 + margin 25 = 50 bps; 0.49 % refused, 0.50 % taken', !lateLeader(mk(), at(0.49), IN).ok && lateLeader(mk(), at(0.5), IN).ok);
t('two-family: needs 51 + 25 = 76 bps; 0.70 % refused, 0.80 % taken', !lateLeader(mk({ modeIdx: 1 }), at(0.7), IN).ok && lateLeader(mk({ modeIdx: 1 }), at(0.8), IN).ok);
t('unknown mode takes the wider band (two-family)', lateLeader(mk({ modeIdx: 7 }), at(0.6), IN).needBps === BAND_BPS[1] + LATE_MARGIN_BPS);
t('nobody on the other side -> no bet (refund = gas lost)', !lateLeader(mk({ raw: { strike: String(K), potYes: '100000', potNo: '0' } }), at(1), IN).ok);
t('money on the other side read through the caller (family excluded upstream)', !lateLeader(mk(), at(1), IN, () => 0n).ok && lateLeader(mk(), at(1), IN, () => 5n).ok);
t('exactly on the line -> no bet', !lateLeader(mk(), K, IN).ok);
t('out of the window -> no bet even far from the line', !lateLeader(mk(), at(5), C - 3600).ok);
t('no price / bad strike -> no bet', !lateLeader(mk(), null, IN).ok && !lateLeader(mk({ raw: { strike: '0' } }), at(1), IN).ok && !lateLeader(null, at(1), IN).ok);
t('replayable: same inputs, same answer', JSON.stringify(lateLeader(mk(), at(1.3), IN), (k, v) => typeof v === 'bigint' ? String(v) : v) === JSON.stringify(lateLeader(mk(), at(1.3), IN), (k, v) => typeof v === 'bigint' ? String(v) : v));
console.log(ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
