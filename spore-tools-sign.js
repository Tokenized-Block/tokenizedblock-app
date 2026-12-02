/* spore-tools-sign.js -- step 8 of the v1.7 kit on its own page (2026-12-02): the DEV wallet is a Base smart account, often not the wallet of
 *   the browser that ran steps 1-7. The calls are the kit's (appelsOutils), the list is checked by the kit's verifierRegistry, every call is
 *   simulated from the connected wallet first. One batch (wallet_sendCalls) when the wallet supports it. This page never signs. */
import { SPORE_V17_KIT as K } from './spore-v17-kit.js';
import { verifierRegistry, appelsOutils, lireOutil } from './spore-v17-checks.js';

/* created by tx 0x79adf4bc6743c654587efc7238cf80a1ac17b020c737ea7e36de498d5cf49437 */
export const REGISTRY = '0x65b956b88c97706fc65dc9448c972a4f7fbc585f';
const BASE_ACCOUNT_SRC = '/npm/@base-org/account@2.5.13/dist/base-account.min.js';
const low = (x) => String(x == null ? '' : x).toLowerCase();
/** true only when the wallet says it has no such method: nothing was sent, so one-by-one is safe. Anything else must NOT be retried. */
export const sansLot = (e) => [4200, -32601, 5700, 5750, 5760].includes(Number(e && e.code));

/** lists the missing tools from the connected account. say(text, ok) reports; wait(ms) between reads. Throws before sending when a check fails. */
export async function listerOutils({ req, say, wait, kit = K, reg = REGISTRY, tries = 90 }) {
  const [a] = await req({ method: 'eth_requestAccounts' }), me = low(a), dev = low(kit.args.DEV);
  if (Number(await req({ method: 'eth_chainId' })) !== kit.chaine) {
    try { await req({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2105' }] }); } catch (_) { /* read again below */ }
    if (Number(await req({ method: 'eth_chainId' })) !== kit.chaine) throw new Error('switch your wallet to Base: nothing was sent');
  }
  say('Connected ' + me, me === dev);
  if (me !== dev) throw new Error('this is not the DEV wallet ' + dev + ': nothing was sent');
  for (const [t, ok] of await verifierRegistry(req, reg, kit)) { say(t, ok); if (!ok) throw new Error('the tools list does not check out: nothing was sent'); }
  const listed = async (c) => { const o = await lireOutil(req, reg, c.payTo); return o.on && o.maxPerCall === BigInt(c.maxPerCall); };
  const todo = [];
  for (const c of appelsOutils(kit)) { if (await listed(c)) say(c.name + ': already listed', true); else todo.push(c); }
  if (!todo.length) return { sent: 0 };
  for (const c of todo) {
    try { await req({ method: 'eth_call', params: [{ from: me, to: reg, data: c.data }, 'latest'] }); say(c.name + ': simulation passes', true); }
    catch (_) { say(c.name + ': simulation refused', false); throw new Error('the simulation refused it: nothing was sent'); }
  }
  try {
    await req({ method: 'wallet_sendCalls', params: [{ version: '2.0.0', chainId: '0x2105', from: me, atomicRequired: true, calls: todo.map((c) => ({ to: reg, data: c.data, value: '0x0' })) }] });
  } catch (e) {
    if (!sansLot(e)) throw e;
    for (const c of todo) await req({ method: 'eth_sendTransaction', params: [{ from: me, to: reg, data: c.data, value: '0x0' }] });
  }
  say('Sent. Reading the chain...', true);
  for (let i = 0; i < tries; i++) {
    let n = 0;
    for (const c of todo) if (await listed(c).catch(() => false)) n++;
    if (n === todo.length) { for (const c of todo) say(c.name + ': listed on chain', true); return { sent: todo.length }; }
    await wait(2000);
  }
  throw new Error('not seen on chain yet: do NOT sign again, reload this page in a minute');
}

if (typeof document !== 'undefined') {
  const $ = (s) => document.querySelector(s);
  $('#dev').textContent = K.args.DEV; $('#reg').textContent = REGISTRY;
  for (const t of K.tools) { const e = document.createElement('li'); e.textContent = t.name + ': at most ' + (Number(t.maxPerCall) / 1e6).toFixed(3) + ' USDC a call, paid to ' + t.payTo; $('#tools').append(e); }
  const say = (t, ok) => { const e = document.createElement('li'); e.textContent = t; e.className = ok ? 'ok' : 'ko'; $('#checks').append(e); };
  const run = async (provider) => {
    $('#checks').replaceChildren(); $('#msg').textContent = 'Check your wallet.'; $('#here').disabled = $('#base').disabled = true;
    try {
      const p = await provider();
      const r = await listerOutils({ req: (x) => p.request(x), say, wait: (ms) => new Promise((o) => setTimeout(o, ms)) });
      $('#msg').textContent = r.sent ? 'Done: the tools are listed, usable in 7 days.' : 'Already done: nothing to sign.';
    } catch (e) {
      $('#msg').textContent = e && e.code === 4001 ? 'You declined in your wallet.' : 'Not done: ' + String((e && e.message) || e).slice(0, 220);
      $('#here').disabled = !window.ethereum; $('#base').disabled = false;
    }
  };
  $('#here').disabled = !window.ethereum;
  $('#here').onclick = () => run(async () => window.ethereum);
  let sdk = null;
  /* loaded before the tap, so the browser does not block the pop-up */
  const s = document.createElement('script'); s.src = BASE_ACCOUNT_SRC; document.head.append(s);
  $('#base').onclick = () => run(async () => {
    if (typeof window.createBaseAccountSDK !== 'function') throw new Error('Base Account is not loaded yet: try again');
    sdk = sdk || window.createBaseAccountSDK({ appName: 'TokenizedBlock', appLogoUrl: new URL('icon.png', location.origin).href, appChainIds: [8453] });
    return sdk.getProvider();
  });
}
