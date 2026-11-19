/* sonde-skins-devises-supply-20261119.mjs — READ-ONLY probe of the rule behind SKIN_ACTIONS_CANDIDATES (blockskins.js): every registry
 * stock (paires.js ACTIONS_COINBASE) with totalSupply() > 0 on Base is a candidate, and no other. Prints each stock's supply and whether
 * the active skins contract allows it today. Public nodes only (eth_call), retried; a stock not read is said NOT READ, never assumed.
 * Exit 1 when the list and the chain disagree (a stock gained or lost its units) — the list is then changed by hand, never silently.
 * Usage: node sonde-skins-devises-supply-20261119.mjs */
import { ACTIONS_COINBASE, DISPLAY_ONLY_STOCKS } from './paires.js';
import { SKIN_ACTIONS_CANDIDATES, BLOCKSKINS } from './blockskins.js';
import { selecteur } from './encodeur.js';
const URLS = ['https://base-rpc.publicnode.com', 'https://mainnet.base.org', 'https://base.drpc.org'];
let id = 0;
async function appel(method, params) {
  for (let t = 0; t < 8; t += 1) {
    try {
      const r = await (await fetch(URLS[t % URLS.length], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json();
      if (typeof r.result === 'string') return r.result;
    } catch (_) { /* next node */ }
    await new Promise((o) => setTimeout(o, 300 * (t + 1)));
  }
  return null;
}
const mot = (x) => (typeof x === 'string' && /^0x[0-9a-f]{64}$/i.test(x) ? BigInt(x) : null);
const bloc = await appel('eth_blockNumber', []);
console.log('Base block ' + (bloc ? parseInt(bloc, 16) : 'NOT READ') + ' · registry ' + ACTIONS_COINBASE.length + ' · display-only ' + DISPLAY_ONLY_STOCKS.length + ' · candidates ' + SKIN_ACTIONS_CANDIDATES.length);
const cand = new Set(SKIN_ACTIONS_CANDIDATES.map((c) => c.adr));
let ecarts = 0, nonLus = 0;
for (const s of ACTIONS_COINBASE) {
  const a = s.adr.toLowerCase();
  const sup = mot(await appel('eth_call', [{ to: a, data: '0x' + selecteur('totalSupply()') }, 'latest']));
  const adm = mot(await appel('eth_call', [{ to: BLOCKSKINS, data: '0x' + selecteur('currencyAllowed(address)') + a.slice(2).padStart(64, '0') }, 'latest']));
  if (sup === null) nonLus += 1;
  const doit = sup !== null && sup > 0n, est = cand.has(a);
  if (sup !== null && doit !== est) ecarts += 1;
  console.log(s.symbole.padEnd(7) + ' ' + a + ' supply ' + (sup === null ? 'NOT READ' : sup.toString()).padStart(16) + ' · candidate ' + (est ? 'yes' : 'no ') + ' · allowed ' + (adm === null ? 'NOT READ' : adm === 1n ? 'yes' : 'no') + (sup !== null && doit !== est ? '   <- MISMATCH' : ''));
}
console.log(ecarts + ' mismatch(es), ' + nonLus + ' not read');
process.exitCode = ecarts ? 1 : 0;
