/* 2026-11-30: the mini dex chart, read through THIS server (GeckoTerminal), never from the visitor's browser.
 *   Why: GeckoTerminal answers 429 per IP, and its 429 carries no CORS header, so a browser saw "blocked by CORS" and the chart said
 *   "could not be read" (measured 30/11 in the app: 3 x 429, then CORS errors). Here: one cache for every visitor, requests in
 *   flight shared, a global budget under the free quota (30 / min), and the last good answer served (marked stale) on any failure.
 *   Read-only: GET to a public API, no key, nothing signed. */
const BASE = 'https://api.geckoterminal.com/api/v2/networks/base/';
export const DEX_TF = { '15m': 'minute?aggregate=15&limit=300', '1h': 'hour?aggregate=1&limit=300', '4h': 'hour?aggregate=4&limit=300', '1d': 'day?aggregate=1&limit=300' };
const TTL_OHLCV_MS = 120_000, TTL_POOL_MS = 3_600_000, TTL_NO_POOL_MS = 600_000, BUDGET_PER_MIN = 20;

export function creerGrapheDex({ fetchFn = fetch, now = () => Date.now() } = {}) {
  const pools = new Map(), graphs = new Map(), enVol = new Map();
  let fenetre = 0, appels = 0;
  const budget = () => { const t = now(); if (t - fenetre >= 60_000) { fenetre = t; appels = 0; } if (appels >= BUDGET_PER_MIN) return false; appels += 1; return true; };
  const lireJson = async (url) => {
    if (!budget()) throw new Error('budget');
    const r = await fetchFn(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error('http ' + r.status);
    return r.json();
  };
  async function pool(token) {
    const c = pools.get(token);
    if (c && now() - c.t < (c.pool ? TTL_POOL_MS : TTL_NO_POOL_MS)) return c.pool;
    const j = await lireJson(BASE + 'tokens/' + token + '/pools?page=1');
    const d0 = j && Array.isArray(j.data) ? j.data[0] : null, a = d0 && d0.attributes ? String(d0.attributes.address) : '';
    const p = /^0x[0-9a-fA-F]{40}([0-9a-fA-F]{24})?$/.test(a) ? a : null;
    pools.set(token, { pool: p, t: now() });
    return p;
  }
  async function frais(token, tf) {
    const p = await pool(token);
    if (!p) return [];
    const j = await lireJson(BASE + 'pools/' + p + '/ohlcv/' + DEX_TF[tf] + '&currency=usd&token=' + token);
    const l = (j && j.data && j.data.attributes && j.data.attributes.ohlcv_list) || [];
    return l.map((x) => (Array.isArray(x) ? x.slice(0, 5).map(Number) : []))
      .filter((x) => x.length === 5 && x.every((y) => Number.isFinite(y)) && x[2] > 0 && x[3] > 0).sort((x, y) => x[0] - y[0]);
  }
  /** { ok, candles, stale, at } — ok false only when nothing was ever read for this token / timeframe */
  async function lire(tokenBrut, tf) {
    const token = String(tokenBrut || '').toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(token) || !DEX_TF[tf]) return { ok: false, why: 'bad request' };
    const k = token + '|' + tf, g = graphs.get(k);
    if (g && now() - g.t < TTL_OHLCV_MS) return { ok: true, candles: g.candles, stale: false, at: g.t };
    if (!enVol.has(k)) enVol.set(k, frais(token, tf).then((candles) => { graphs.set(k, { candles, t: now() }); return null; }, (e) => e).finally(() => enVol.delete(k)));
    const err = await enVol.get(k), g2 = graphs.get(k);
    if (!err && g2) return { ok: true, candles: g2.candles, stale: false, at: g2.t };
    if (g2) return { ok: true, candles: g2.candles, stale: true, at: g2.t };
    return { ok: false, why: 'unreadable' };
  }
  return { lire };
}
