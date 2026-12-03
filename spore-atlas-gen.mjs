/* spore-atlas-gen.mjs -- writes spore-atlas-prices.json: the past hourly closes the DNA Atlas replays (server only, never served). Run by hand. */
import { writeFileSync } from 'node:fs';
const T = ['AAPL', 'AMZN', 'GOOGL', 'META', 'MSFT', 'NVDA', 'PLTR', 'SNDK', 'TSLA', 'NFLX'], out = { madeAt: new Date().toISOString(), stocks: {} };
for (const k of T) { const j = await (await fetch('https://query1.finance.yahoo.com/v8/finance/chart/' + k + '?range=730d&interval=1h', { headers: { 'user-agent': 'Mozilla/5.0' } })).json(), r = j.chart.result[0], q = r.indicators.quote[0].close;
  const l = r.timestamp.map((t, i) => [t, q[i]]).filter((x) => x[1] > 0); if (l.length < 1000) throw new Error(k + ': too few prices'); out.stocks[k] = { t0: l[0][0], dt: l.map((x, i) => (i ? x[0] - l[i - 1][0] : 0)), p: l.map((x) => Math.round(x[1] * 100)) }; }
writeFileSync('spore-atlas-prices.json', JSON.stringify(out)); console.log(Object.entries(out.stocks).map(([k, v]) => k + ' ' + v.p.length).join(' '));
