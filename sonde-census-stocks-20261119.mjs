/* sonde-census-stocks-20261119.mjs — READ-ONLY: the daily census code (stock-census.js runStockCensus, the server's own targets and
 * judging) run now on a public node at a block pinned 10 under the head, for the stocks of the lead's report, then what the Market serves
 * for each (routeWithCensus: Buy through the rail when the census says the newer Aerodrome factory passes). No write, no signature.
 * Usage: RPC=https://base-rpc.publicnode.com node sonde-census-stocks-20261119.mjs  (output mesures/census-stocks-20261119.json) */
import fs from 'node:fs';
import { runStockCensus, censusTargets, v4KeysByStock, routeWithCensus } from './stock-census.js';
import { lireCodeQuoteurNouvelle, overrideQuoteur } from './liquidite-actions.js';
import { QUOTEUR_AERODROME_CL } from './rolls-en-action.js';
import { estDeviseConnue } from './pool-sans-hook.js';
import { CREATIONS_REGISTRE } from './actions-chaine.js';

const RPC = process.env.RPC || 'https://base-rpc.publicnode.com';
const SYMS = (process.env.SYMS || 'WDCc,AAOIc,LITEc,HOODc,KOc,MCDc,ANTc,WMTc,NOWc,UBERc,SNOWc,ADBEc,BRK.Bc').split(',');
let id = 1;
async function rpc(method, params) {
  for (let t = 0; t < 5; t++) {
    try {
      const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: id++, method, params }), signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      if (j.error) { if (/rate|limit|busy|timeout/i.test(j.error.message || '') && t < 4) { await new Promise((s) => setTimeout(s, 1500 * (t + 1))); continue; } throw new Error(j.error.message); }
      return j.result;
    } catch (e) { if (t === 4 || /revert|execution/i.test(String(e.message))) throw e; await new Promise((s) => setTimeout(s, 1500 * (t + 1))); }
  }
}
const head = parseInt(await rpc('eth_blockNumber', []), 16);
const bloc = head - 10, tag = '0x' + bloc.toString(16);
const code = await lireCodeQuoteurNouvelle(rpc);
if (!code) throw new Error('patched quoter code not built');
const appel = (to, data) => rpc('eth_call', [{ to, data }, tag]);
const appelDevis = (to, data) => (String(to).toLowerCase() === String(QUOTEUR_AERODROME_CL).toLowerCase() ? rpc('eth_call', [{ to, data }, tag, overrideQuoteur(code)]) : appel(to, data));
/* the server's targets (registry + display-only) plus the proven creations of actions-creations-registre.js, filtered to SYMS */
const proven = [...CREATIONS_REGISTRE].map(([adr, g]) => ({ adr, symbol: g.symbole }));
const targets = censusTargets({ proven }).filter((t) => SYMS.includes(t.symbol));
const c = await runStockCensus({ appel, appelDevis, targets, v4Keys: v4KeysByStock(), bloc, pause: 100 });
const now = Date.now();
const rows = c.records.map((r) => {
  const served = routeWithCensus({ route: null, rec: r, admise: estDeviseConnue(r.adr), now });
  const b = r.best || {};
  return { symbol: r.symbol, adr: r.adr, inRegistry: r.inRegistry, displayOnly: r.displayOnly, supply: r.supply, decimals: r.decimals,
    passes: r.passes, code: r.code, best: b.venue || null, pool: b.pool || null, usdcPool: b.usdcPool || null, usdcUsable: b.usdcUtilisable || null,
    ecartBps: b.ecartBps ?? null, perteBps: b.perteBps ?? null, marketBuy: served && served.meilleure === 'aero-new' ? 'rail (aero-new)' : 'none', sentence: r.sentence };
});
const usd = (x) => (x === null ? '-' : '$' + Math.round(Number(x) / 1e6).toLocaleString('en-US'));
for (const x of rows) console.log(x.symbol.padEnd(7), (x.inRegistry ? 'registry' : x.displayOnly ? 'display ' : 'proven  '), 'supply', String(x.supply).padStart(14),
  '·', x.passes ? 'PASS' : (x.code || '-').padEnd(4), '·', (x.best || '-').padEnd(10), 'pool USDC', usd(x.usdcPool).padStart(9), '· usable $10k sale', usd(x.usdcUsable).padStart(8),
  '·', x.ecartBps ?? '-', '/', x.perteBps ?? '-', 'bps · Market Buy:', x.marketBuy);
fs.mkdirSync('mesures', { recursive: true });
fs.writeFileSync('mesures/census-stocks-20261119.json', JSON.stringify({ lu: new Date().toISOString(), rpc: RPC, head, bloc, rows, summary: c.summary }, null, 1));
console.log('block', bloc, '· written mesures/census-stocks-20261119.json');
