/* sim-spore-genes-20261203.mjs -- does it help (a) a child to inherit its parents' genes, (b) the awake rest gene? Real hourly prices (Yahoo, regular
 *   hours, about 2 years), the live genome() and its hold rule; whole-vault buys and sells, 0.10 % cost a side. NOT simulated: bets, gifts, tools, gas,
 *   per-trade caps, weekend prices, rebalancing. Fixed BEFORE the run: yes = mean paired difference > 0, t >= 2 over the start dates, > 0 in both halves. */
import { genome, sporeHoldRuleFromGenome, BREED_SLACK_BPS, BREED_FLOOR_BPS } from './spore.js';
const T = ['AAPL', 'AMZN', 'GOOGL', 'META', 'MSFT', 'NVDA', 'PLTR', 'SNDK', 'TSLA', 'NFLX'], COST = 0.001, LIFE = Number(process.argv[2] || 30) * 86400, N = 400;
let seed = Number(process.argv[3] || 7); const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const P = {}; for (const k of T) { const j = await (await fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + k + '?range=730d&interval=1h', { headers: { 'user-agent': 'Mozilla/5.0' } })).json(), r = j.chart.result[0], q = r.indicators.quote[0].close; P[k] = r.timestamp.map((t, i) => [t, q[i]]).filter((x) => x[1] > 0); }
console.log(T.map((k) => k + ' ' + P[k].length).join(' '), new Date(P.AAPL[0][0] * 1e3).toISOString().slice(0, 10), new Date(P.AAPL.at(-1)[0] * 1e3).toISOString().slice(0, 10));
const at = (a, t) => { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m][0] < t) l = m + 1; else h = m; } return l; };
const dnaR = () => { let s = '0x'; for (let i = 0; i < 64; i++) s += Math.floor(rnd() * 16).toString(16); return s; };
/* each gene: 40 % from one parent, 40 % from the other, 20 % its own */
const mix = (a, b, own) => { let s = '0x'; for (let i = 0; i < 16; i++) { const r = rnd(), f = r < 0.4 ? a : r < 0.8 ? b : own; s += f.slice(2 + 4 * i, 6 + 4 * i); } return s; };
const basket = (t0) => { const l = T.filter((k) => P[k][0][0] <= t0), n = 3 + Math.floor(rnd() * 3), o = []; while (o.length < n) { const k = l[Math.floor(rnd() * l.length)]; if (!o.includes(k)) o.push(k); } return o; };
function live(dna, bk, t0, awake = false) {
  let tot = 0, trades = 0;
  for (const k of bk) {
    const a = P[k], i1 = at(a, t0 + LIFE); let usd = 1, q = 0, cost = 0, sold = 0;
    for (let i = at(a, t0); i < i1; i++) {
      const [t, p] = a[i], v = usd + q * p, ru = sporeHoldRuleFromGenome(genome(dna, v), awake);
      if (q > 0) { const g = (p / cost - 1) * 100; if (g <= -ru.sellLossPct || g >= ru.takeProfitPct) { usd += q * p * (1 - COST); q = 0; sold = t; trades += 1; } }
      else if (!sold || t - sold >= ru.restS) { const s = usd - ru.keepBps / 10000; if (s > 0.05) { q = s * (1 - COST) / p; cost = p; usd -= s; trades += 1; } }
    }
    tot += usd + q * a[i1 - 1][1];
  }
  return { r: tot / bk.length, trades: trades / bk.length };
}
const hold = (bk, t0) => bk.reduce((s, k) => s + P[k][at(P[k], t0 + LIFE) - 1][1] / P[k][at(P[k], t0)][1], 0) / bk.length;
const st = (x) => { const m = x.reduce((s, y) => s + y, 0) / x.length, sd = Math.sqrt(x.reduce((s, y) => s + (y - m) ** 2, 0) / (x.length - 1)); return { m, t: m / (sd / Math.sqrt(x.length)), n: x.length }; };
const pc = (x) => (x * 100).toFixed(3) + ' %', inh = [], rest = [], base = [], held = [], tr = [[], []], eff = [];
for (let t0 = P.AAPL[0][0] + 86400; t0 + 2 * LIFE < P.AAPL.at(-1)[0]; t0 += LIFE) {
  const ad = Array.from({ length: N }, () => { const dna = dnaR(), bk = basket(t0); return { dna, r: live(dna, bk, t0).r }; });
  /* the live health rule: its own gene, 30 points of slack, never under 70 % */
  const fit = ad.filter((x) => { const n = Math.max(genome(x.dna, x.r).breedHealthBps - Number(BREED_SLACK_BPS), Number(BREED_FLOOR_BPS)); return x.r * 10000 >= n; });
  const t1 = t0 + LIFE, d = [], e = [], b = [], h = [], g = []; const top = [...ad].sort((x, y) => y.r - x.r).slice(0, N / 5);
  for (let i = 0; i < N; i++) {
    const own = dnaR(), bk = basket(t1), pa = fit[Math.floor(rnd() * fit.length)], pb = fit[Math.floor(rnd() * fit.length)], ta = top[Math.floor(rnd() * top.length)], tb = top[Math.floor(rnd() * top.length)];
    const c = live(own, bk, t1); d.push(live(mix(pa.dna, pb.dna, own), bk, t1).r - c.r); g.push(live(mix(ta.dna, tb.dna, own), bk, t1).r - c.r);
    const w = live(own, bk, t1, true); e.push(w.r - c.r); tr[0].push(c.trades); tr[1].push(w.trades); b.push(c.r - 1); h.push(hold(bk, t1) - 1);
  }
  inh.push(st(d).m); rest.push(st(e).m); base.push(st(b).m); held.push(st(h).m); eff.push(st(g).m);
}
const say = (n, x) => { const a = st(x), k = x.length >> 1, u = st(x.slice(0, k)).m, v = st(x.slice(k)).m; console.log(n.padEnd(46), pc(a.m), 't', a.t.toFixed(2), 'dates', a.n, 'halves', pc(u), pc(v), a.m > 0 && a.t >= 2 && u > 0 && v > 0 ? 'YES' : 'no'); };
say('inherited (live health rule) - random child', inh); say('inherited from the best 20 % - random child', eff); say('awake rest gene - 12 h rest', rest);
console.log('random child', pc(st(base).m), '| same basket only held', pc(st(held).m), '| trades a vault', st(tr[0]).m.toFixed(2), '->', st(tr[1]).m.toFixed(2));
/* which trait costs? The same random Spores with ONE trait forced (exploration after the verdict above, not a test fixed in advance) */
if (process.argv[4] === 'traits') {
  const put = (dna, o) => { let x = dna.slice(2); for (const [i, v] of Object.entries(o)) x = x.slice(0, 4 * i) + v + x.slice(4 * i + 4); return '0x' + x; };
  const V = { 'sell loss wide (9.5 %)': { 0: 'ffff' }, 'sell loss tight (2 %)': { 0: '0000' }, 'take profit wide (9.5 %)': { 1: 'ffff' }, 'take profit tight (2 %)': { 1: '0000' }, 'both wide': { 0: 'ffff', 1: 'ffff' }, 'both wide, least cash (10 %)': { 0: 'ffff', 1: 'ffff', 3: '0000' } };
  const out = Object.fromEntries(Object.keys(V).map((k) => [k, []]));
  for (let t0 = P.AAPL[0][0] + 86400; t0 + LIFE < P.AAPL.at(-1)[0]; t0 += LIFE) { const l = Array.from({ length: 200 }, () => { const d = dnaR(), b = basket(t0); return [d, b, live(d, b, t0).r]; });
    for (const k of Object.keys(V)) out[k].push(st(l.map(([d, b, r]) => live(put(d, V[k]), b, t0).r - r)).m); }
  for (const k of Object.keys(V)) say(k, out[k]);
  const bk = []; for (let t0 = P.AAPL[0][0] + 86400; t0 + LIFE < P.AAPL.at(-1)[0]; t0 += LIFE) bk.push(hold(T.filter((k) => P[k][0][0] <= t0), t0) - 1);
  for (const [n, f] of [['dates where the stocks fell', (x) => x < 0], ['dates where they rose', (x) => x >= 0]]) for (const k of ['both wide', 'both wide, least cash (10 %)']) say(n + ': ' + k, out[k].filter((_, i) => f(bk[i])));
}
