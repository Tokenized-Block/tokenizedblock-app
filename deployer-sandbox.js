/* deployer-sandbox.js -- deployer-sandbox.html. Shows the PredictionSandbox constructor (sandbox-kit.js), recomputes the sha256 of the code
 *   it will send, lets a wallet sign ONE contract creation, then reads every argument back on chain; step 2 lets the GAME OWNER sign
 *   setOperator(sandbox). This file never signs.
 *   2026-11-29 (first live run): a wallet answered the receipt WITHOUT contractAddress ("at null", then StackUnderflow on a call to no
 *   address). The address is now taken from the receipt, else computed from the sender and nonce of the tx (CREATE rule), and kept only
 *   if code is there. */
import { SANDBOX_KIT as K } from './sandbox-kit.js';
import { selecteur, keccak256Hex } from './keccak.js';

/* CREATE address = last 20 bytes of keccak(rlp([sender, nonce])) */
export function adresseCreate(from, nonce) {
  const n = BigInt(nonce); const nb = []; for (let v = n; v > 0n; v >>= 8n) nb.unshift(Number(v & 0xffn));
  const nEnc = n === 0n ? [0x80] : (nb.length === 1 && nb[0] < 0x80 ? nb : [0x80 + nb.length, ...nb]);
  const a = String(from).toLowerCase().replace(/^0x/, '').match(/../g).map((x) => parseInt(x, 16));
  const payload = [0x94, ...a, ...nEnc];
  return ('0x' + keccak256Hex(new Uint8Array([0xc0 + payload.length, ...payload])).slice(-40)).toLowerCase();
}

const $ = (s) => document.querySelector(s);
const li = (t, ok) => { const e = document.createElement('li'); e.textContent = t; if (ok !== undefined) e.className = ok ? 'ok' : 'ko'; $('#checks').append(e); return ok; };
for (const [k, v] of Object.entries(K.args)) { const e = document.createElement('li'); const b = document.createElement('b'); b.textContent = k; const c = document.createElement('code'); c.textContent = ' ' + String(v); e.append(b, c); $('#args').append(e); }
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
      $('#go').textContent = 'Deploy the prediction sandbox on Base'; $('#go').disabled = false; return;
    }
    const id = parseInt(await eth.request({ method: 'eth_chainId' }), 16);
    if (id !== K.chaine) { $('#msg').textContent = 'Your wallet is not on Base (8453): nothing was sent.'; $('#go').disabled = false; return; }
    const gas = BigInt(await eth.request({ method: 'eth_estimateGas', params: [{ from: compte, data: K.data }] }));
    if (!li('Gas estimated: ' + gas, gas < 2000000n)) { $('#msg').textContent = 'Gas above 2,000,000: refused, nothing was sent.'; return; }
    $('#msg').textContent = 'Check your wallet: one contract creation, value 0.';
    const tx = await eth.request({ method: 'eth_sendTransaction', params: [{ from: compte, data: K.data, value: '0x0' }] });
    li('Sent: ' + tx, true); $('#msg').textContent = 'Waiting for the receipt…';
    let r = null; for (let i = 0; i < 90 && !r; i++) { await new Promise((o) => setTimeout(o, 2000)); r = await eth.request({ method: 'eth_getTransactionReceipt', params: [tx] }); }
    if (!r) { $('#msg').textContent = 'Not confirmed yet: do NOT send again. Tx ' + tx; return; }
    if (!li('Receipt status ' + r.status, r.status === '0x1')) { $('#msg').textContent = 'The creation reverted: tx ' + tx; return; }
    let a = r.contractAddress ? String(r.contractAddress).toLowerCase() : null;
    if (!a) { const t = await eth.request({ method: 'eth_getTransactionByHash', params: [tx] }); if (t && t.to == null && t.from) a = adresseCreate(t.from, t.nonce); }
    const cb = a ? await eth.request({ method: 'eth_getCode', params: [a, 'latest'] }) : '0x';
    if (!li('Contract code found at ' + a, !!cb && cb.length > 2)) { $('#msg').textContent = 'The receipt names no contract and none was found: tx ' + tx + ' (do NOT send again; tell us the tx).'; return; }
    $('#sbAddr').value = a; li('PredictionSandbox at ' + a + ', block ' + parseInt(r.blockNumber, 16), true);
    const read = async (sel) => eth.request({ method: 'eth_call', params: [{ to: a, data: sel }, 'latest'] });
    const adr = (x) => ('0x' + String(x).slice(26)).toLowerCase();
    for (const k of ['MARKET', 'TBLOCK', 'VAULT', 'LIKES', 'KEEPER']) { const v = adr(await read(selecteur(k + '()'))); li(k + '() = ' + v, v === K.args[k]); }
    for (const k of ['FEE_USD_E18', 'MAX_PRICE_AGE']) { const v = BigInt(await read(selecteur(k + '()'))); li(k + '() = ' + v, v === BigInt(K.args[k])); }
    $('#msg').textContent = 'Done. Now step 2 (the game owner). Tx: ' + tx;
  } catch (e) { $('#msg').textContent = (e && e.code === 4001) ? 'You declined in your wallet: nothing was sent.' : 'Not done: ' + String(e && e.message || e).slice(0, 160); $('#go').disabled = false; }
};

/* step 2: the game owner, and only it, names the sandbox as the game's operator */
const li2 = (t, ok) => { const e = document.createElement('li'); e.textContent = t; if (ok !== undefined) e.className = ok ? 'ok' : 'ko'; $('#checks2').append(e); return ok; };
let owner2 = null;
$('#go2').onclick = async () => {
  $('#go2').disabled = true;
  try {
    const sb = String($('#sbAddr').value || '').trim().toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(sb)) throw new Error('paste the sandbox address first');
    const own0 = ('0x' + String(await eth.request({ method: 'eth_call', params: [{ to: K.args.MARKET, data: selecteur('owner()') }, 'latest'] })).slice(26)).toLowerCase();
    if (sb === own0) throw new Error('this field takes the SANDBOX address (the contract made in step 1), not the owner wallet: the owner wallet is the one you connect');
    const code = await eth.request({ method: 'eth_getCode', params: [sb, 'latest'] });
    if (!li2('The sandbox has code', !!code && code.length > 2)) throw new Error('no contract at that address');
    const mk = ('0x' + String(await eth.request({ method: 'eth_call', params: [{ to: sb, data: selecteur('MARKET()') }, 'latest'] })).slice(26)).toLowerCase();
    if (!li2('Its MARKET() is the game ' + mk, mk === K.args.MARKET)) throw new Error('this sandbox is for another game');
    if (!owner2) { [owner2] = await eth.request({ method: 'eth_requestAccounts' }); owner2 = String(owner2).toLowerCase(); }
    const own = ('0x' + String(await eth.request({ method: 'eth_call', params: [{ to: K.args.MARKET, data: selecteur('owner()') }, 'latest'] })).slice(26)).toLowerCase();
    if (!li2('Connected ' + owner2 + (owner2 === own ? ' is the game owner' : ' is NOT the game owner (' + own + ')'), owner2 === own)) throw new Error('connect the game owner wallet: nothing was sent');
    const data = selecteur('setOperator(address)') + sb.replace(/^0x/, '').padStart(64, '0');
    await eth.request({ method: 'eth_call', params: [{ from: owner2, to: K.args.MARKET, data }, 'latest'] });
    $('#msg2').textContent = 'Check your wallet: setOperator(sandbox), value 0.';
    const tx = await eth.request({ method: 'eth_sendTransaction', params: [{ from: owner2, to: K.args.MARKET, data, value: '0x0' }] });
    let r = null; for (let i = 0; i < 90 && !r; i++) { await new Promise((o) => setTimeout(o, 2000)); r = await eth.request({ method: 'eth_getTransactionReceipt', params: [tx] }); }
    if (!r || r.status !== '0x1') throw new Error('not confirmed: tx ' + tx);
    const op = ('0x' + String(await eth.request({ method: 'eth_call', params: [{ to: K.args.MARKET, data: selecteur('operator()') }, 'latest'] })).slice(26)).toLowerCase();
    li2('operator() = ' + op, op === sb);
    $('#msg2').textContent = 'Done. Give Claude this tx (it sets PREDICTION_SANDBOX on the server): ' + tx;
  } catch (e) { $('#msg2').textContent = (e && e.code === 4001) ? 'You declined in your wallet: nothing was sent.' : 'Not done: ' + String(e && e.message || e).slice(0, 160); $('#go2').disabled = false; }
};
