/* deployer-spore.js -- deployer-spore.html. Shows the SporeFactory constructor (spore-factory-kit.js), recomputes the sha256 of the code it
 *   will send, lets the owner's wallet sign ONE contract creation, then reads every argument back on chain. This file never signs. */
import { R7_CL2_KIT as K } from './r7-cl2-kit.js';
import { selecteur } from './keccak.js';

const $ = (s) => document.querySelector(s);
const li = (t, ok) => { const e = document.createElement('li'); e.textContent = t; if (ok !== undefined) e.className = ok ? 'ok' : 'ko'; $('#checks').append(e); return ok; };
for (const [k, v] of [...Object.entries(K.args), ...K.pairs.map((p) => [p.sym, p.stock + ' · pool ' + p.pool])]) { const e = document.createElement('li'); const b = document.createElement('b'); b.textContent = k; const c = document.createElement('code'); c.textContent = ' ' + String(v); e.append(b, c); $('#args').append(e); }
$('#sha').textContent = K.sha256;
const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(K.data)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const shaOk = li('Code sha256 recomputed in this page: ' + h.slice(0, 16) + '…', h === K.sha256);
const eth = window.ethereum;
if (!eth) $('#msg').textContent = 'No wallet in this browser.';
else if (shaOk) $('#go').disabled = false;
let compte = null;
$('#go').onclick = async () => {
  $('#go').disabled = true;
  try {
    if (!compte) {
      [compte] = await eth.request({ method: 'eth_requestAccounts' });
      let id = parseInt(await eth.request({ method: 'eth_chainId' }), 16);
      if (id !== K.chaine) { try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] }); } catch (_) { /* said below */ } id = parseInt(await eth.request({ method: 'eth_chainId' }), 16); }
      li('Wallet ' + compte, true);
      if (!li('Chain ' + id + (id === K.chaine ? ' (Base)' : ' — switch your wallet to Base (8453)'), id === K.chaine)) { $('#go').disabled = false; compte = null; return; }
      $('#go').textContent = 'Deploy AgentVault R7 (newer Aerodrome) on Base'; $('#go').disabled = false; return;
    }
    const id = parseInt(await eth.request({ method: 'eth_chainId' }), 16);
    if (id !== K.chaine) { $('#msg').textContent = 'Your wallet is not on Base (8453): nothing was sent.'; $('#go').disabled = false; return; }
    const gas = BigInt(await eth.request({ method: 'eth_estimateGas', params: [{ from: compte, data: K.data }] }));
    if (!li('Gas estimated: ' + gas, gas < 12000000n)) { $('#msg').textContent = 'Gas above 12,000,000: refused, nothing was sent.'; return; }
    $('#msg').textContent = 'Check your wallet: one contract creation, value 0.';
    const tx = await eth.request({ method: 'eth_sendTransaction', params: [{ from: compte, data: K.data, value: '0x0' }] });
    li('Sent: ' + tx, true); $('#msg').textContent = 'Waiting for the receipt…';
    let r = null; for (let i = 0; i < 90 && !r; i++) { await new Promise((o) => setTimeout(o, 2000)); r = await eth.request({ method: 'eth_getTransactionReceipt', params: [tx] }); }
    if (!r) { $('#msg').textContent = 'Not confirmed yet: do NOT send again. Tx ' + tx; return; }
    if (!li('Receipt status ' + r.status, r.status === '0x1')) { $('#msg').textContent = 'The creation reverted: tx ' + tx; return; }
    const a = r.contractAddress; li('AgentVaultFactory at ' + a + ', block ' + parseInt(r.blockNumber, 16), true);
    const read = async (sel) => eth.request({ method: 'eth_call', params: [{ to: a, data: sel }, 'latest'] });
    const adr = (x) => ('0x' + String(x).slice(26)).toLowerCase();
    for (const k of ['USDC', 'CL_FACTORY', 'KEEPER']) { const v = adr(await read(selecteur(k + '()'))); li(k + '() = ' + v, v === K.args[k]); }
    const ch = String(await read(selecteur('STOCK_CODEHASH()'))).toLowerCase(); li('STOCK_CODEHASH() = ' + ch.slice(0, 12) + '…', ch === K.args.STOCK_CODEHASH.toLowerCase());
    const n = Number(BigInt(await read(selecteur('pairCount()')))); let good = 0;
    for (let i = 0; i < n; i++) { const w = String(await read(selecteur('pairAt(uint256)') + BigInt(i).toString(16).padStart(64, '0'))).slice(2);
      if (('0x' + w.slice(24, 64)).toLowerCase() === K.pairs[i].stock && ('0x' + w.slice(88, 128)).toLowerCase() === K.pairs[i].pool && parseInt(w.slice(128, 192), 16) === 10) good++; }
    li('pairs read back: ' + good + ' / ' + n, good === K.pairs.length && n === K.pairs.length);
    $('#msg').textContent = 'Done. Give Claude this tx (it sets AGENT_VAULT_FACTORY_2 and its block, then prepares the Spore factory on it): ' + tx;
  } catch (e) { $('#msg').textContent = (e && e.code === 4001) ? 'You declined in your wallet: nothing was sent.' : 'Not done: ' + String(e && e.message || e).slice(0, 160); $('#go').disabled = false; }
};
