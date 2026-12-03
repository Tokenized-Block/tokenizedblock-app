/* spore-atlas.js -- the DNA Atlas (2026-12-03, Phil; idea from AlphaGenome: the same sequence with and without one change). For one Spore: each gene is
 *   set alone to 0, 25, 50, 75 and 100 % and its stock life is replayed on past hourly prices, 30 days at a time, with the live genome() and hold rule.
 *   impact = the average size of the move of its 30-day result, in points, up or down. NOT simulated: bets, gifts, paid reads, network fees, per-trade caps,
 *   rebalancing, sleep, weekend prices. DOES NOT PROVE what comes next. Server only, read only: no decision reads it. */
import { genome, sporeHoldRuleFromGenome } from './spore.js';
export const ATLAS_GENES = Object.freeze(['sellLoss', 'takeProfit', 'drift', 'patience', 'sleepAt', 'wakeAt', 'breedHealth', 'breedEager', 'mateLike', 'weather', 'tech', 'consumer', 'media', 'chips', 'voiceTone', 'curiosity']);
/* the genes the replay covers: the others decide something it does not replay, or nothing */
export const REPLAYED = Object.freeze(['sellLoss', 'takeProfit', 'patience']);
export const LEVELS = Object.freeze(['0000', '4000', '8000', 'c000', 'ffff']);
const COST = 0.001, LIFE = 30 * 86400, mean = (x) => x.reduce((s, y) => s + y, 0) / x.length, r2 = (x) => Math.round(x * 100) / 100;
export function readPrices(j) {
  const P = {}; for (const [k, v] of Object.entries((j && j.stocks) || {})) { let t = v.t0; P[k] = v.p.map((c, i) => { t += v.dt[i]; return [t, c / 100]; }); } return P;
}
const at = (a, t) => { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m][0] < t) l = m + 1; else h = m; } return l; };
export const withGene = (dna, g, level) => '0x' + String(dna).slice(2, 2 + 4 * g) + level + String(dna).slice(6 + 4 * g);
/** one stock life of 30 days: value at the end for 1 put in each stock (its rule follows its result, read to 0.1 %) */
export function live(dna, basket, t0, P, memo = new Map()) {
  let tot = 0;
  const ruleAt = (v) => { const k = Math.round(v * 1000); let r = memo.get(k); if (!r) { r = sporeHoldRuleFromGenome(genome(dna, k / 1000)); memo.set(k, r); } return r; };
  for (const s of basket) {
    const a = P[s], i1 = at(a, t0 + LIFE); let usd = 1, q = 0, cost = 0, sold = 0;
    for (let i = at(a, t0); i < i1; i++) {
      const [t, p] = a[i], ru = ruleAt(usd + q * p);
      if (q > 0) { const g = (p / cost - 1) * 100; if (g <= -ru.sellLossPct || g >= ru.takeProfitPct) { usd += q * p * (1 - COST); q = 0; sold = t; } }
      else if (!sold || t - sold >= ru.restS) { const x = usd - ru.keepBps / 10000; if (x > 0.05) { q = x * (1 - COST) / p; cost = p; usd -= x; } }
    }
    tot += usd + q * a[i1 - 1][1];
  }
  return tot / basket.length;
}
/** its atlas; it lets the server breathe between two replays. null when none of its stocks has past prices. */
export async function atlasOf(dna, tickers, P, breathe = () => new Promise((ok) => setImmediate(ok))) {
  const all = Object.values(P); if (!/^0x[0-9a-f]{64}$/i.test(String(dna)) || !all.length) return null;
  const basket = tickers.filter((k) => P[k]); if (!basket.length) return null;
  const from = Math.min(...basket.map((k) => P[k][0][0])) + 86400, to = Math.min(...basket.map((k) => P[k][P[k].length - 1][0])), dates = [];
  for (let t = from; t + LIFE < to; t += LIFE) dates.push(t);
  const run = async (d) => { const memo = new Map(), out = []; for (const t of dates) { out.push(live(d, basket.filter((k) => P[k][0][0] <= t), t, P, memo)); await breathe(); } return out; };
  const base = await run(dna), genes = [];
  for (const key of REPLAYED) {
    const g = ATLAS_GENES.indexOf(key), moves = [];
    for (const lv of LEVELS) { const r = await run(withGene(dna, g, lv)); moves.push(r.map((y, i) => (y - base[i]) * 100)); }
    genes.push({ key, impact: r2(mean(moves.map((m) => mean(m.map(Math.abs))))), levels: moves.map((m) => r2(mean(m))) });
  }
  return { days: 30, lives: dates.length, from: new Date(from * 1000).toISOString().slice(0, 10), to: new Date(to * 1000).toISOString().slice(0, 10), stocks: basket, noPrices: tickers.filter((k) => !P[k]), genes };
}
/** one atlas at a time, kept in memory by DNA and stocks. get() -> { ready, atlas } and starts the work when needed */
export function createAtlas({ prices, log = () => {} }) {
  let P = null; const done = new Map(), queue = []; let busy = false;
  const pump = async () => { if (busy) return; busy = true; try { while (queue.length) { const q = queue[0]; let a = null; try { if (!P) P = readPrices(prices()); a = await atlasOf(q.dna, q.tickers, P); } catch (e) { log('[spore-atlas] ' + String(e && e.message).slice(0, 120)); }
    done.set(q.k, a); if (done.size > 300) done.delete(done.keys().next().value); queue.shift(); } } finally { busy = false; } };
  return { get(dna, tickers) { const k = String(dna).toLowerCase() + '|' + tickers.join(); if (done.has(k)) return { ready: true, atlas: done.get(k) };
    if (queue.length < 50 && !queue.some((q) => q.k === k)) { queue.push({ k, dna, tickers }); pump(); } return { ready: false, atlas: null }; } };
}
