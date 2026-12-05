/* rehearse-prediction-v3-operator-anvil-20261205.mjs -- runs the EXACT <script> of deployer-prediction-v3-operator.html against a LOCAL
 *   base-anvil fork (RPC, default http://127.0.0.1:9579): the wallet forwards to anvil and signs as the impersonated owner. /sante is the LIVE
 *   one, read once (the served game + the keeper address), and can be altered for the negative witnesses. Nothing touches mainnet.
 *   node rehearse-prediction-v3-operator-anvil-20261205.mjs
 *   DOES NOT PROVE: Rabby itself, the mainnet transaction. */
import { readFileSync } from 'node:fs';
const RPC = process.env.RPC || 'http://127.0.0.1:9579';
const HTML = readFileSync('deployer-prediction-v3-operator.html', 'utf8');
const REC = JSON.parse(readFileSync('prediction-v3-deploy-record.json', 'utf8'));
const SCRIPT = HTML.slice(HTML.indexOf('<script type="module">') + 22, HTML.lastIndexOf('</script>'));
const BODY = SCRIPT.slice(SCRIPT.indexOf('(async () => {') + 14).replace(/\}\)\(\);\s*$/, '');
const SANTE = await fetch('https://tokenizedblock.space/sante', { headers: { 'x-ms-monitor': '1' } }).then((r) => r.json());
let id = 0;
const rpc = async (method, params) => { const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }).then((x) => x.json()); if (r.error) throw new Error(r.error.message || JSON.stringify(r.error)); return r.result; };
if ((await rpc('eth_chainId', [])) !== '0x2105') throw new Error('not a Base fork');

async function runPage({ account, sante = SANTE }) {
  const els = new Map(), logs = [];
  const el = (sel) => { if (!els.has(sel)) els.set(sel, { textContent: '', disabled: true, onclick: null, appendChild(c) { if (sel === '#log') logs.push(c); }, append() {} }); return els.get(sel); };
  const document = { querySelector: el, createElement: () => ({ textContent: '', className: '', appendChild() {}, append() {} }) };
  const ethereum = { request: async ({ method, params }) => {
    if (method === 'eth_requestAccounts') return [account];
    if (method === 'wallet_switchEthereumChain') return null;
    if (method === 'eth_sendTransaction') { await rpc('anvil_impersonateAccount', [params[0].from]); return rpc('eth_sendTransaction', params); }
    if (method === 'eth_getTransactionReceipt') { const r = await rpc(method, params); if (r) delete r.contractAddress; return r; }
    return rpc(method, params);
  } };
  const fetchShim = async (u) => ({ json: async () => JSON.parse(JSON.stringify(String(u).includes('/sante') ? sante : REC)) });
  const rt = setTimeout, fast = (f, ms) => rt(f, Math.min(ms, 300));
  await new Function('document', 'window', 'fetch', 'setTimeout', 'return (async () => {' + BODY + '})();')(document, { ethereum }, fetchShim, fast);
  const click = async (s) => { const b = el(s); if (b.disabled) return 'DISABLED'; await b.onclick(); return 'clicked'; };
  return { el, click, logs: () => logs.map((x) => (x.className ? '[' + x.className + '] ' : '') + x.textContent) };
}
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + String(d).slice(0, 700) : '')); } };
const GAME = SANTE.predictionJeu.jeu.toLowerCase(), KEEPER = SANTE.predictionKeeper.adresse.toLowerCase();
const word = (x) => '0x' + String(x).slice(-40).toLowerCase();
const op0 = word(await rpc('eth_call', [{ to: GAME, data: REC.selectors.operator }, 'latest']));
console.log('fork: game', GAME, 'operator now', op0, 'keeper', KEEPER);
await rpc('anvil_setBalance', [REC.owner, '0x' + (10n ** 16n).toString(16)]);   /* fork only: the fork gas price is ~1 gwei */
{ const p = await runPage({ account: '0x' + '9'.repeat(40) }); await p.click('#connect');
  t('N1 a wrong account is refused, the check stays disabled', p.logs().some((l) => l.includes('is not the owner')) && p.el('#chk').disabled, p.logs().join(String.fromCharCode(10))); }
{ const bad = JSON.parse(JSON.stringify(SANTE)); bad.predictionKeeper.adresse = REC.v2Live;   /* a CONTRACT (the V2 game), not the current operator */
  const p = await runPage({ account: REC.owner, sante: bad }); await p.click('#connect'); await p.click('#chk');
  t('N2 a keeper address that has code (a contract) is refused, nothing to send', p.logs().some((l) => l.includes('has code')) && p.el('#go').disabled, p.logs().join(String.fromCharCode(10))); }
{ const bad = JSON.parse(JSON.stringify(SANTE)); bad.predictionJeu.jeu = REC.v2Live;
  const p = await runPage({ account: REC.owner, sante: bad }); await p.click('#connect'); await p.click('#chk');
  t('N3 a served game that is not the recorded V3 code (V2) is refused', p.logs().some((l) => l.includes('not the recorded V3 code') || l.includes('does not serve a V3')) && p.el('#go').disabled, p.logs().join(String.fromCharCode(10))); }
{ const bad = JSON.parse(JSON.stringify(SANTE)); bad.predictionJeu.version = 'v2';
  const p = await runPage({ account: REC.owner, sante: bad });
  t('N4 a server not on V3: the page does nothing', p.logs().some((l) => l.includes('does not serve a V3')) && p.el('#connect').disabled); }
const p = await runPage({ account: REC.owner });
await p.click('#connect'); await p.click('#chk');
t('1 check: game = recorded V3 code, keeper = a wallet, setOperator simulated from the owner', p.logs().some((l) => l.startsWith('[ok] Simulation OK')), p.logs().join(String.fromCharCode(10)));
await p.click('#go');
const op1 = word(await rpc('eth_call', [{ to: GAME, data: REC.selectors.operator }, 'latest']));
t('2 sent once: operator() is now the keeper, read independently', op1 === KEEPER && p.logs().some((l) => l.startsWith('[ok] Done: operator() is now the keeper')), p.logs().join(String.fromCharCode(10)));
t('3 the send button never comes back', (await p.click('#go')) === 'DISABLED');
/* and the keeper can now open on V3 directly (simulated as the keeper, a market the planner would open) */
const { selecteur } = await import('./keccak.js');
const { planOuvertures } = await import('./prediction-keeper.js');
const blk = await rpc('eth_getBlockByNumber', ['latest', false]), now = Number(BigInt(blk.timestamp));
const plan = planOuvertures({ nowS: now, actifs: Array.from({ length: 9 }, (_, i) => ({ id: i, feed: '0x' + '1'.repeat(40), capOff: 1n, capSession: 1n, capLong: 1n })), ferie: () => false, v3: true });
const u = (n) => BigInt(n).toString(16).padStart(64, '0');
let opened = 0, why = {};
for (const o of plan.slice(0, 12)) { try { await rpc('eth_call', [{ from: KEEPER, to: GAME, data: selecteur('openMarket(uint256,uint8,uint256)') + u(o.assetId) + u(o.kind) + u(o.obsEnd) }, 'latest']); opened++; } catch (e) { const k = String(e.message).slice(0, 60); why[k] = (why[k] || 0) + 1; } }
t('4 after it, the keeper itself can open V3 markets (simulated on the fork, not NotOperator)', opened > 0 && !Object.keys(why).some((k) => /NotOperator|0x7c214f04/.test(k)), 'opened ' + opened + ' of ' + Math.min(12, plan.length) + ' ' + JSON.stringify(why));
console.log('page log:\n  ' + p.logs().join('\n  ') + '\nopen simulation: ' + opened + ' of ' + Math.min(12, plan.length) + ' ' + JSON.stringify(why));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
