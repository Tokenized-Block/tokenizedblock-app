/* banc-guarantee-deploy-fork-20261118.mjs -- the deploy page's path on a FORK (base-anvil, FORK_RPC, default http://127.0.0.1:8612):
 *   guarantee.js planDeploiement (record marked ready IN MEMORY only) -> eth_sendTransaction from the impersonated deployer -> receipt ->
 *   controleEnvoi + controleRuntime -> verifierGarantie (every read-only line). Fork-rig rule: NO code at the predicted address BEFORE,
 *   status 0x1, code AFTER. Proves the frozen record deploys and reads back V's rules; does NOT prove the real wallet's UI. Sends nothing to Base. */
import * as G from './guarantee.js';
import { GUARANTEE_DEPLOIEMENT } from './guarantee-deploiement.js';
const URL_ = process.env.FORK_RPC || 'http://127.0.0.1:8612';
let id = 0;
const rpc = async (method, params) => {
  const r = await (await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json();
  if (r.error) throw new Error(r.error.message || JSON.stringify(r.error));
  return r.result;
};
let ok = 0, ko = 0;
const t = (m, c, vu = '') => { if (c) ok++; else { ko++; console.log('KO', m, vu); } };
const D = { ...GUARANTEE_DEPLOIEMENT, pret: true };   // in memory only: the served record stays pret=false
const W = D.deployeur;
t('the fork serves Base', BigInt(await rpc('eth_chainId', [])) === 8453n);
await rpc('anvil_impersonateAccount', [W]);
await rpc('anvil_setBalance', [W, '0x56BC75E2D63100000']);
const plan = await G.planDeploiement(D, rpc, W);
t('plan ready', plan.pret === true, plan.raison);
if (!plan.pret) { console.log(ok + '/' + (ok + ko) + ' — RED'); process.exit(1); }
console.log(plan.raison);
const avant = await rpc('eth_getCode', [plan.adressePrevue, 'latest']);
t('1/3 no code at the predicted address before', avant === '0x', avant.slice(0, 20));
const h = await rpc('eth_sendTransaction', [{ from: W, data: plan.data, gas: '0x' + plan.gasEnvoi.toString(16), value: '0x0' }]);
let recu = null;
for (let i = 0; i < 30 && !recu; i++) { recu = await rpc('eth_getTransactionReceipt', [h]); if (!recu) await new Promise((o) => setTimeout(o, 500)); }
t('2/3 status 0x1', recu && recu.status === '0x1', recu && recu.status);
const apres = await rpc('eth_getCode', [plan.adressePrevue, 'latest']);
t('3/3 code after', apres.length > 2);
t('deployed at the predicted address', recu && String(recu.contractAddress).toLowerCase() === plan.adressePrevue);
const res = await G.verifierGarantie(D, h, rpc);
for (const l of res.lignes) t('verifier: ' + l.quoi, l.ok, l.vu);
console.log('verifier lines', res.lignes.length, 'all ok', res.ok, 'at', res.adresse);
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
