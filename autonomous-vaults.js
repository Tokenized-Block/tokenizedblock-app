/* autonomous-vaults.js — 2026-11-23 (mission #8, Phil: "the Autonomous dashboard shows 0 running and an old browser agent, not my SPCXc
 *   vault running 24/7"). The 24/7 vaults on the public Autonomous dashboard. READS ONLY, nothing signed, sent or stored:
 *   - GET /api/agent-vault/list: the vaults the server's index read from the factory's own VaultCreated events (vault, owner, stock), with
 *     the sell rules each owner SIGNED (the server checked that signature against the vault's OWNER() on chain);
 *   - for each vault, GET /api/agent-vault/read?owner=&stock=: the RAW answers of the chain (eth_call / eth_getCode / its event logs), the
 *     same read the agent page uses. Each vault is ACCEPTED here only under P4 (agent-vault.js checkP4: the factory's predicted CREATE2
 *     address, recomputed in this browser, and every immutable as expected) — a vault that fails it is not shown as a vault.
 *   Its status, value, position and stop come from its own state() word; its trades from its own Traded events (each with its Basescan
 *   transaction); its result since its last start = value now - its reference (state().base).
 * vaultView is pure (no DOM, no network): test-fix-live-20261123.mjs runs it on raw words. Every address shown goes through displayShort. */
import { checkP4, decodeState, rebuildSession, lossThreshold, STATUS, USDC_VAULT, CL_FACTORY_AERODROME, decodeInt } from './agent-vault.js';
import { displayShort } from './frais-creation.js';

export const VAULT_REFRESH_MS = 120000; /* each vault read every 2 minutes (the server's read budget is 30 a minute per visitor) */
export const VAULTS_MAX = 12;
const ADR = /^0x[0-9a-f]{40}$/, TX = /^0x[0-9a-f]{64}$/;
const usd = (raw) => Number(BigInt(raw)) / 1e6;
const parts = (raw) => (Number(BigInt(raw)) / 1e8).toLocaleString('en-US', { maximumFractionDigits: 6 });
const money = (x) => (Number.isFinite(x) ? '$' + x.toFixed(2) : '—');

/**
 * entry = { vault, owner, stock, rules } (from /api/agent-vault/list); raw = the /read answer; pools = Map(stock -> { symbole, pool });
 * factory = the app's factory. -> null (not acceptable: never shown as a vault) or the card's words and numbers.
 */
export function vaultView({ entry, raw, pools, factory, now = Date.now() }) {
  if (!entry || !ADR.test(String(entry.vault)) || !ADR.test(String(entry.owner)) || !ADR.test(String(entry.stock))) return null;
  const p = pools && pools.get ? pools.get(entry.stock) : null;
  if (!p || !raw || raw.ok !== true) return null;
  const p4 = checkP4(raw, { factory, user: entry.owner, stock: entry.stock, usdc: USDC_VAULT, clFactory: CL_FACTORY_AERODROME, pool: String(p.pool).toLowerCase() });
  if (!p4.ok || p4.vault !== String(entry.vault).toLowerCase()) return null;
  let s = null; try { s = decodeState(raw.state); } catch (_) { return null; }
  const ses = rebuildSession(raw.logs, { vault: p4.vault, stock: entry.stock, usdc: USDC_VAULT });
  /* Claude 2026-11-23: ONE of Running 24/7 / Paused / Stopped / Sold — "Sold" = not running, no stock left, after at least one sell */
  const vendu = s.status !== 1 && s.stockBalance === 0n && ses.trades.some((t) => !t.buy);
  const statut = vendu ? 'Sold' : (STATUS[s.status] === 'Idle' ? 'Not started' : STATUS[s.status] || '?');
  /* value at the POOL price now (slot0 tick: USDC + stock x pool price); the vault's own TWAP value only when slot0 is not read */
  let tickPool = null; try { tickPool = raw.poolSlot0 ? Number(decodeInt(raw.poolSlot0, 1)) : null; } catch (_) { tickPool = null; }
  /* the vault's own stock value (its TWAP valuation, its own units), moved to the pool's tick now: price ~ 1.0001^-tick */
  const enPool = s.priced && Number.isFinite(tickPool) && Number.isFinite(s.twapTick);
  const valeur = !s.priced ? null : enPool ? usd(s.usdcBalance) + (usd(s.valueAtTwap) - usd(s.usdcBalance)) * Math.pow(1.0001, s.twapTick - tickPool) : usd(s.valueAtTwap);
  /* P&L since Start: against the base the vault recorded at its last start() */
  const base = s.base > 0n ? usd(s.base) : null;
  const d = valeur !== null && base ? valeur - base : null;
  /* the price paid since the last Started, from its own events */
  let paye = 0, recu = 0;
  for (const e of ses.events) {
    if (e.name === 'Started') { paye = 0; recu = 0; }
    else if (e.name === 'Traded' && e.buy) { paye += Number(e.amountIn) / 1e6; recu += Number(e.amountOut) / 1e8; }
  }
  const moyen = paye > 0 && recu > 0 ? paye / recu : null;
  const r = entry.rules && entry.rules.strategy === 'hold' && Number.isFinite(Number(entry.rules.sellLossPct)) ? entry.rules : null;
  const trades = ses.trades.slice(-5).reverse().map((t) => ({
    side: t.buy ? 'Buy' : 'Sell',
    text: t.buy ? parts(t.amountOut) + ' ' + p.symbole + ' for ' + money(usd(t.amountIn)) : parts(t.amountIn) + ' ' + p.symbole + ' for ' + money(usd(t.amountOut)),
    at: t.time ? Number(t.time) * 1000 : null,
    href: TX.test(String(t.txHash)) ? 'https://basescan.org/tx/' + t.txHash : null,
  }));
  return {
    vault: p4.vault, sym: String(p.symbole || '').slice(0, 16), owner: displayShort(entry.owner), vaultShort: displayShort(p4.vault),
    vaultHref: 'https://basescan.org/address/' + p4.vault, joinHref: '/agent.html?block=' + entry.stock,
    statut: statut === 'Running' ? 'Running 24/7' : statut, enCours: s.status === 1,
    value: valeur, valueText: valeur === null ? 'not priced' : money(valeur), priceSource: enPool ? 'pool' : s.priced ? 'twap' : null,
    pnl: d, pnlText: d === null ? '—' : (d >= 0 ? '+$' : '-$') + Math.abs(d).toFixed(2) + ' · ' + (d >= 0 ? '+' : '') + ((valeur / base - 1) * 100).toFixed(1) + ' %',
    tone: d === null ? 'none' : d > 0 ? 'up' : d < 0 ? 'down' : 'flat',
    position: s.stockBalance > 0n ? parts(s.stockBalance) + ' ' + p.symbole + (moyen ? ' · paid $' + moyen.toFixed(2) : '') + (s.usdcBalance > 0n ? ' + ' + money(usd(s.usdcBalance)) : '') : money(usd(s.usdcBalance)) + ' USDC',
    rules: r ? 'Sells at -' + Number(r.sellLossPct) + ' %' + (r.takeProfitPct === null || r.takeProfitPct === undefined ? '' : ' or +' + Number(r.takeProfitPct) + ' %') + ' · signed by its owner' : 'No sell rules signed yet',
    stop: base ? 'Stops at ' + money(usd(lossThreshold(s))) + ' (-' + (s.caps.stopLossBps / 100) + ' %)' : '—',
    tradesToday: s.tradesToday + ' / ' + s.caps.tradesPerDay,
    tradeCount: ses.trades.length, trades,
    lag: raw.indexAjour === false,
    readAt: now,
  };
}
/** the totals strip of the 24/7 section. trades = the vault's own Traded events: trade() reverts NotKeeper() for any other sender
 *  (ERREURS_FINALES), and a log exists only in a successful (status 1) receipt — so each is a keeper trade that went through */
export function vaultTotals(views) {
  const v = views.filter(Boolean), run = v.filter((x) => x.enCours);
  const val = v.reduce((a, x) => a + (Number.isFinite(x.value) ? x.value : 0), 0);
  return { vaults: v.length, running: run.length, value: val, trades: v.reduce((a, x) => a + x.tradeCount, 0) };
}
/** reads (browser only): the list, then each vault's raw read; a vault not read is left out of this refresh (never shown as 0) */
export async function readVaults({ fetchJson, pools, factory, max = VAULTS_MAX }) {
  const l = await fetchJson('/api/agent-vault/list');
  if (!l || l.ok !== true || !Array.isArray(l.vaults)) return { ok: false, views: [], why: 'the 24/7 vaults could not be read right now' };
  const out = [];
  for (const e of l.vaults.slice(0, max)) {
    const raw = await fetchJson('/api/agent-vault/read?owner=' + e.owner + '&stock=' + e.stock).catch(() => null);
    const v = vaultView({ entry: e, raw, pools, factory });
    if (v) out.push(v);
  }
  return { ok: true, views: out, total: l.vaults.length, why: null };
}
