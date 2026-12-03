/* deployer-gasdesk.js -- deployer-gasdesk.html: 1. create the gas desk (any wallet), 2. add it to the live tools list (its admin only).
 *   The desk's address follows from its code (CREATE2), so there is no address to paste and nothing else can sit there. Every step is simulated
 *   from the connected wallet first and judged by what the chain holds after, never by a receipt alone (a smart wallet's receipt can say
 *   success when its inner call failed). This file never signs and holds no key. */
import { GASDESK_KIT as K } from './gasdesk-kit.js';
import { selecteur } from './keccak.js';
const $ = (s) => document.querySelector(s), low = (x) => String(x == null ? '' : x).toLowerCase(), pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0');
const eth = window.ethereum, req = (method, params = []) => eth.request({ method, params });
const word = (h, i = 0) => { const x = low(h).replace(/^0x/, '').slice(i * 64, i * 64 + 64); return x.length === 64 ? BigInt('0x' + x) : null; };
const say = (n, t, ok) => { const e = $('#msg' + n); e.textContent = t; e.className = ok === undefined ? '' : ok ? 'ok' : 'ko'; };
const when = (s) => new Date(Number(s) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
for (const [k, v] of Object.entries({ 'GAS DESK (its address follows from its code)': K.desk, ...K.args, 'TOOLS LIST': K.registry })) { const li = document.createElement('li'), c = document.createElement('code'); li.textContent = k + ' '; c.textContent = v; li.append(c); $('#args').append(li); }
for (const e of document.querySelectorAll('.dev')) e.textContent = K.dev;

async function account() {
  if (!eth) throw new Error('open this page in a browser with a wallet');
  const [me] = await req('eth_requestAccounts');
  if (parseInt(await req('eth_chainId'), 16) !== 8453) { try { await req('wallet_switchEthereumChain', [{ chainId: '0x2105' }]); } catch (_) { /* said below */ } }
  if (parseInt(await req('eth_chainId'), 16) !== 8453) throw new Error('switch your wallet to Base: nothing was sent');
  return low(me);
}
const onBase = async () => parseInt(await req('eth_chainId'), 16) === 8453;
/** the desk as this kit compiled it, at its one address: true / false (nothing there). Anything else throws. */
async function created() {
  const c = low(await req('eth_getCode', [K.desk, 'latest']));
  if (c === '0x') return false;
  if (c !== low(K.runtime)) throw new Error('unexpected code at ' + K.desk + ': stop here');
  return true;
}
const listed = async () => { const d = await req('eth_call', [{ to: K.registry, data: selecteur('tools(address)') + pad(K.desk) }, 'latest']); return word(d, 2) === 1n ? { from: word(d, 0) + 604800n, max: Number(word(d, 1)) / 1e6 } : null; };
async function send(tx, n, done) {
  const gas = BigInt(await req('eth_estimateGas', [tx])) * 12n / 10n;   /* refuses here what would revert */
  if (gas > BigInt(K.gasCap)) throw new Error('more gas than expected: nothing was sent');
  say(n, 'Confirm in your wallet.');
  const h = await req('eth_sendTransaction', [{ ...tx, gas: '0x' + gas.toString(16), value: '0x0' }]);
  say(n, 'Sent, waiting for Base: ' + h);
  for (let i = 0; i < 90; i++) { if (await done().catch(() => null)) return; await new Promise((ok) => setTimeout(ok, 2000)); }
  throw new Error('not on Base yet (' + h + '). Look at it in your wallet before you press again.');
}
async function state() {
  if (!eth || !(await onBase())) return;
  if (!(await created())) { say(1, 'Not created yet.'); $('#go2').disabled = true; return; }
  say(1, 'The gas desk is on Base: ' + K.desk + '. Its whole code matches.', true); $('#go1').disabled = true;
  const d = await listed();
  if (d) { say(2, 'Added. Purses can pay it from ' + when(d.from) + '. At most ' + d.max + ' USDC a payment.', true); $('#go2').disabled = true; } else $('#go2').disabled = false;
}
const run = (b, n, f) => { b.onclick = async () => { b.disabled = true; let e = null; try { await f(); } catch (x) { e = x; } b.disabled = false; await state().catch(() => {}); if (e) say(n, (e.message || String(e)).slice(0, 240), false); }; };
run($('#go1'), 1, async () => { const me = await account(); if (await created()) return; await send({ from: me, to: K.deployer, data: K.createData }, 1, created); });
run($('#go2'), 2, async () => {
  const me = await account();
  if (!(await created())) throw new Error('step 1 first: the desk is not created');
  if (await listed()) return;   /* adding it again would restart the 7 days */
  if (me !== K.dev) throw new Error('connect the DEV wallet ' + K.dev + ' (connected: ' + me + '). Nothing was sent.');
  await send({ from: me, to: K.registry, data: selecteur('add(address,uint64)') + pad(K.desk) + BigInt(K.maxPerCall).toString(16).padStart(64, '0') }, 2, listed);
});
if (!eth) say(1, 'No wallet in this browser.', false); else state().catch((e) => say(1, e.message, false));
