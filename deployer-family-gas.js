/* deployer-family-gas.js -- deployer-family-gas.html: create the FamilyGas contract, once, from any wallet. Its address follows from its code (CREATE2).
 *   Simulated first; judged by the code the chain holds after, never by a receipt alone. This file never signs and holds no key. */
import { FAMILY_GAS_KIT as K } from './family-gas-kit.js';
const $ = (s) => document.querySelector(s), low = (x) => String(x == null ? '' : x).toLowerCase(), eth = window.ethereum, req = (method, params = []) => eth.request({ method, params });
const say = (t, ok) => { const e = $('#msg1'); e.textContent = t; e.className = ok === undefined ? '' : ok ? 'ok' : 'ko'; };
for (const [k, v] of Object.entries({ 'CONTRACT (its address follows from its code)': K.address, KEEPER: K.keeper })) { const li = document.createElement('li'), c = document.createElement('code'); li.textContent = k + ' '; c.textContent = v; li.append(c); $('#args').append(li); }
async function created() { const c = low(await req('eth_getCode', [K.address, 'latest'])); if (c === '0x') return false; if (c !== low(K.runtime)) throw new Error('unexpected code at ' + K.address + ': stop here'); return true; }
const base = async () => parseInt(await req('eth_chainId'), 16) === 8453;
async function state() { if (eth && (await base()) && (await created())) { say('It is on Base: ' + K.address + '. Its whole code matches. The site starts using it within a few minutes.', true); $('#go1').disabled = true; return true; } return false; }
$('#go1').onclick = async () => {
  const b = $('#go1'); b.disabled = true; let done = false;
  try {
    if (!eth) throw new Error('open this page in a browser with a wallet');
    const [me] = await req('eth_requestAccounts');
    if (!(await base())) { try { await req('wallet_switchEthereumChain', [{ chainId: '0x2105' }]); } catch (_) { /* said below */ } }
    if (!(await base())) throw new Error('switch your wallet to Base: nothing was sent');
    if (await state()) return;
    const tx = { from: low(me), to: K.deployer, data: K.createData }, gas = BigInt(await req('eth_estimateGas', [tx])) * 12n / 10n;
    if (gas > BigInt(K.gasCap)) throw new Error('more gas than expected: nothing was sent');
    say('Confirm in your wallet.');
    const h = await req('eth_sendTransaction', [{ ...tx, gas: '0x' + gas.toString(16), value: '0x0' }]); say('Sent, waiting for Base: ' + h);
    for (let i = 0; i < 90 && !done; i++) { done = await state().catch(() => false); if (!done) await new Promise((ok) => setTimeout(ok, 2000)); }
    if (!done) throw new Error('not on Base yet (' + h + '). Look at it in your wallet before you press again.');
  } catch (e) { say(String((e && e.message) || e).slice(0, 240), false); b.disabled = false; }
};
if (!eth) say('No wallet in this browser.', false); else state().catch((e) => say(e.message, false));
