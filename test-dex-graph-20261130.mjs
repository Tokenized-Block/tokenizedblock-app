/* dex-graph.js: cache, stale on 429, budget, shared in-flight reads, bad input. Fake fetch, fake clock: no network. */
import { creerGrapheDex } from './dex-graph.js';
let ok = 0, ko = 0;
const vrai = (c, m) => { if (c) ok += 1; else { ko += 1; console.log('FAIL', m); } };
const TOK = '0xb200000000000000000000ba9bf8330307f8830e', POOL = '0x' + 'ab'.repeat(32);
const reponse = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
function faux() {
  const f = { appels: [], mode: 'ok' };
  f.fn = async (url) => {
    f.appels.push(url);
    if (f.mode === '429') return reponse(429, {});
    if (url.includes('/tokens/')) return reponse(200, { data: [{ attributes: { address: POOL } }] });
    return reponse(200, { data: { attributes: { ohlcv_list: [[200, 1, 2, 0.5, 1.5, 9], [100, 1, 1.2, 0.9, 1.1, 3], [300, 1, 0, 0, 1, 1]] } } });
  };
  return f;
}
let t = 1_000_000; const now = () => t;

{ const f = faux(), g = creerGrapheDex({ fetchFn: f.fn, now });
  const r = await g.lire(TOK, '1h');
  vrai(r.ok && !r.stale, 'first read ok');
  vrai(r.candles.length === 2 && r.candles[0][0] === 100, 'sorted, the zero-high candle dropped');
  vrai(f.appels.length === 2 && f.appels[1].includes(POOL) && f.appels[1].includes('hour?aggregate=1'), 'pool then ohlcv');
  await g.lire(TOK.toUpperCase().replace('0X', '0x'), '1h');
  vrai(f.appels.length === 2, 'cached: no second call (case-insensitive token)');
  t += 121_000; f.mode = '429';
  const s = await g.lire(TOK, '1h');
  vrai(s.ok && s.stale && s.candles.length === 2, '429 after expiry: the last good answer, marked stale');
  f.mode = 'ok'; t += 1000;
  const n = await g.lire(TOK, '1h');
  vrai(n.ok && !n.stale, 'recovers fresh');
  vrai(f.appels.filter((u) => u.includes('/tokens/')).length === 1, 'pool lookup cached for an hour');
}
{ const f = faux(); f.mode = '429'; const g = creerGrapheDex({ fetchFn: f.fn, now });
  const r = await g.lire(TOK, '4h');
  vrai(!r.ok && r.why === 'unreadable', 'never read + 429 = not ok (the page says so)'); }
{ const g = creerGrapheDex({ fetchFn: faux().fn, now });
  vrai((await g.lire('0x12', '1h')).why === 'bad request', 'bad token refused');
  vrai((await g.lire(TOK, '2h')).why === 'bad request', 'unknown timeframe refused'); }
{ const f = faux(), g = creerGrapheDex({ fetchFn: f.fn, now });
  const [a, b] = await Promise.all([g.lire(TOK, '15m'), g.lire(TOK, '15m')]);
  vrai(a.ok && b.ok && f.appels.length === 2, 'two simultaneous reads share one fetch'); }
{ const f = faux(), g = creerGrapheDex({ fetchFn: f.fn, now });
  const toks = Array.from({ length: 15 }, (_, i) => '0x' + String(i).padStart(40, '0'));
  const rs = []; for (const k of toks) rs.push(await g.lire(k, '1d'));
  vrai(f.appels.length === 20, 'budget: at most 20 GeckoTerminal calls a minute (' + f.appels.length + ')');
  vrai(rs.filter((r) => !r.ok).length === 5, 'the reads past the budget answer not ok, never hammer');
  t += 61_000; vrai((await g.lire(toks[14], '1d')).ok, 'the budget refills after a minute'); }
console.log('dex-graph: ' + ok + '/' + (ok + ko));
process.exitCode = ko ? 1 : 0;
