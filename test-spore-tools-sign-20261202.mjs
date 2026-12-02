/* listerOutils: reads on the LIVE Base chain (the real registry), a fake wallet for sends: nothing is signed or sent.
 * AFFIRME: another wallet, a refusal or an unknown failure never sends (again); the batch is the kit's calls; one by one only when the wallet
 *   has no batch method. NE PROUVE PAS: the real Base Account pop-up. Valid until step 8 is signed (then: nothing left to send). */
import { listerOutils, REGISTRY } from './spore-tools-sign.js';
import { SPORE_V17_KIT as K } from './spore-v17-kit.js';
import { appelsOutils } from './spore-v17-checks.js';
let ok = 0, ko = 0;
const t = (m, c) => { if (c) ok++; else { ko++; console.log('KO ' + m); } };
const node = async (x) => {
  for (let i = 0; i < 8; i++) {
    const j = await (await fetch('https://base-rpc.publicnode.com', { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...x }) })).json();
    if (!j.error) return j.result;
    if (/revert/i.test(j.error.message)) throw new Error(j.error.message);
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('node');
};
const go = async (me, batchErr) => {
  const sent = []; let e = null;
  const req = async (x) => {
    if (x.method === 'eth_requestAccounts') return [me];
    if (x.method === 'eth_chainId') return '0x2105';
    if (x.method === 'wallet_sendCalls') { if (batchErr) throw batchErr; sent.push(x); return { id: '1' }; }
    if (x.method === 'eth_sendTransaction') { sent.push(x); return '0x'; }
    return node(x);
  };
  try { await listerOutils({ req, say: () => {}, wait: async () => {}, tries: 1 }); } catch (x) { e = x; }
  return { sent, e };
};
const DEV = K.args.DEV, calls = appelsOutils(K), err = (code) => Object.assign(new Error('e'), { code });
let r = await go('0x805bceb4ded4f647161b000a82c8ae6f37f43880');
t('another wallet: refused, nothing sent', r.sent.length === 0 && /not the DEV/.test(r.e.message));
r = await go(DEV);
t('DEV: one batch, the 4 kit calls on the registry, value 0', r.sent.length === 1 && r.sent[0].params[0].calls.length === 4
  && r.sent[0].params[0].calls.every((c, i) => c.to === REGISTRY && c.data === calls[i].data && c.value === '0x0'));
t('not seen on chain: says do NOT sign again', !!r.e && /do NOT sign again/.test(r.e.message));
r = await go(DEV, err(4001)); t('declined: nothing sent one by one', r.sent.length === 0 && r.e.code === 4001);
r = await go(DEV, err(-32000)); t('unknown failure: never resent', r.sent.length === 0 && r.e.code === -32000);
r = await go(DEV, err(-32601)); t('no batch method: the 4 calls one by one', r.sent.length === 4);
console.log(ok + ' ok, ' + ko + ' KO');
process.exitCode = ko ? 1 : 0;
