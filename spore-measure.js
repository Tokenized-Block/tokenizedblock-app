/* spore-measure.js -- 2026-12-02. Do the paid tools help? Every decision a Spore took on a stock after its tools (go / wait) is noted with the
 *   stock's price then, 1 h and 24 h later. signed move = the price change in the direction the Spore wanted (up bet: +, down bet: -).
 *   A tool filter helps if what it let through (go) did better than what it held back (wait); each tool's own verdict is scored apart, also the
 *   ones only OBSERVED (they decide nothing). Misses count next to hits; a price that could not be read in time is `missed`, never guessed.
 * NE PROUVE PAS: a cause (few decisions, often the same stocks the same day), nor anything before dozens of them: `enough` says so. */
export const HORIZONS = Object.freeze({ h1: 3600, h24: 86400 });
export const ENOUGH = 30;
const low = (x) => String(x == null ? '' : x).toLowerCase(), LATE = 1800;
export function creerMesure({ max = 3000, lire = () => null, ecrire = () => {} } = {}) {
  let rows = []; try { const r = lire(); if (Array.isArray(r)) rows = r.slice(-max); } catch (_) { rows = []; }
  const save = () => { try { ecrire(rows); } catch (_) { /* memory */ } };
  /** c = { at (s), spore, stock, symbol, bullish, use, decision, tools: [{ id, verdict, shadow }] }; the same decision within the hour is one */
  function noter(c, price) {
    if (!c || !/^0x[0-9a-f]{40}$/.test(low(c.stock)) || !(Number(price) > 0) || !['go', 'wait'].includes(c.decision)) return false;
    const same = rows.some((r) => r.spore === low(c.spore) && r.stock === low(c.stock) && r.bullish === !!c.bullish && r.decision === c.decision && c.at - r.at < 3600);
    if (same) return false;
    rows.push({ at: Number(c.at), spore: low(c.spore), stock: low(c.stock), symbol: c.symbol || null, bullish: !!c.bullish, use: String(c.use || '').slice(0, 40), decision: c.decision, tools: (c.tools || []).slice(0, 8), p0: Number(price), h1: null, h24: null });
    if (rows.length > max) rows = rows.slice(-max);
    save(); return true;
  }
  /** fills what is due; price(stock) -> number | null */
  function suivre(price, nowS) {
    let n = 0;
    for (const r of rows) for (const [k, s] of Object.entries(HORIZONS)) {
      if (r[k] !== null || nowS < r.at + s) continue;
      if (nowS > r.at + s + LATE) { r[k] = 'missed'; n += 1; continue; }
      const p = Number(price(r.stock)); if (p > 0) { r[k] = p; n += 1; }
    }
    if (n) save(); return n;
  }
  const stat = (list, k, dir) => {
    const m = list.filter((r) => typeof r[k] === 'number').map((r) => (r[k] / r.p0 - 1) * 100 * dir(r));
    return { n: m.length, missed: list.filter((r) => r[k] === 'missed').length, right: m.filter((x) => x > 0).length, meanMovePct: m.length ? Math.round(m.reduce((a, b) => a + b, 0) / m.length * 1000) / 1000 : null };
  };
  function bilan() {
    const want = (r) => (r.bullish ? 1 : -1), out = { noted: rows.length, enough: false, note: 'meanMovePct = the price change in the direction the Spore wanted. The filter helps only if go > wait, and only once there are enough decisions.' };
    for (const k of Object.keys(HORIZONS)) out[k] = { go: stat(rows.filter((r) => r.decision === 'go'), k, want), wait: stat(rows.filter((r) => r.decision === 'wait'), k, want), tools: {} };
    const ids = [...new Set(rows.flatMap((r) => r.tools.map((t) => t.id)))];
    for (const id of ids) for (const k of Object.keys(HORIZONS)) {
      const v = (r) => (r.tools.find((t) => t.id === id) || {}).verdict, l = rows.filter((r) => ['good', 'bad'].includes(v(r)));
      out[k].tools[id] = { ...stat(l, k, (r) => (v(r) === 'good' ? 1 : -1)), observedOnly: rows.some((r) => r.tools.some((t) => t.id === id && t.shadow)) };
    }
    out.enough = Math.min(out.h24.go.n, out.h24.wait.n) >= ENOUGH;
    return out;
  }
  return { noter, suivre, bilan, lignes: () => rows };
}
