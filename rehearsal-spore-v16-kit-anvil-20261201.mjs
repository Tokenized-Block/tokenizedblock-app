/* rehearsal-spore-v16-kit-anvil-20261201.mjs -- the Spore v1.6 deploy kit's four steps and the page's checks (spore-v16-checks.js), on a
 *   LOCAL anvil only (refuses any chain id but 31337): anvil's own unlocked test account plays the deploying wallet, the DEV address is
 *   impersonated by anvil (no key). Run: anvil --port 9611   then   node rehearsal-spore-v16-kit-anvil-20261201.mjs http://127.0.0.1:9611
 *   What it shows: the factory's stored body code = the compiled SporeBody; the maker on chain passes the masked-runtime check; a maker
 *   with another USDC, and a different contract, FAIL it; init by a non-deployer and link by a non-DEV revert; link by DEV works.
 *   NE PROUVE PAS: Base mainnet (real USDC / R7 / v1.5 factory are not on this chain; a v1.6 factory with the kit's constants stands in for
 *   the live v1.5 one), the wallet UI of deployer-spore.html. */
import { SPORE_FACTORY_KIT as K } from './spore-factory-kit.js';
import { selecteur } from './keccak.js';
import { configV15, donneesFactory, verifierFactory, verifierMaker } from './spore-v16-checks.js';

const URL_RPC = process.argv[2] || 'http://127.0.0.1:9611';
let n = 0, ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const req = async ({ method, params }) => { const r = await (await fetch(URL_RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) })).json(); if (r.error) throw new Error(r.error.message || JSON.stringify(r.error)); return r.result; };
if (Number(await req({ method: 'eth_chainId', params: [] })) !== 31337) { console.log('not a local anvil (chain 31337): refused'); process.exit(2); }
const low = (x) => String(x).toLowerCase();
const pad = (x) => low(x).replace(/^0x/, '').padStart(64, '0');
const [me, other] = (await req({ method: 'eth_accounts', params: [] })).map(low);
const DEV = low(K.args.DEV);
await req({ method: 'anvil_impersonateAccount', params: [DEV] });
await req({ method: 'anvil_setBalance', params: [DEV, '0x8ac7230489e80000'] });
const send = async (tx) => {
  const h = await req({ method: 'eth_sendTransaction', params: [{ value: '0x0', gas: '0x1000000', ...tx }] });
  let r = null; for (let i = 0; i < 50 && !r; i++) { r = await req({ method: 'eth_getTransactionReceipt', params: [h] }); if (!r) await new Promise((o) => setTimeout(o, 100)); }
  return r;
};
const all = (lines) => lines.every(([, v]) => v);
const bad = (lines) => lines.filter(([, v]) => !v).map(([l]) => l).join(' | ');

/* a stand-in for the live v1.5 factory: same kit constants, zero games (the anvil chain has none) */
const zero = { betR7: '0x' + '0'.repeat(40), game: '0x' + '0'.repeat(40), predict: '0x' + '0'.repeat(40), feeGame: '0x' + '0'.repeat(40) };
const v15 = await send({ from: me, data: donneesFactory(K, zero) });
const c = await configV15(req, v15.contractAddress, K);
t('configV15 reads the stand-in factory (constants match the kit)', c.game === zero.game);

/* step 1 */
const gas1 = BigInt(await req({ method: 'eth_estimateGas', params: [{ from: me, data: donneesFactory(K, c) }] }));
t('step 1 gas estimate ' + gas1 + ' is under the page cap ' + K.factory.gasCap + ' (and under 16,777,216)', gas1 <= BigInt(K.factory.gasCap) && gas1 < 16777216n);
const r1 = await send({ from: me, data: donneesFactory(K, c) });
const F = low(r1.contractAddress);
const vf = await verifierFactory(req, F, K, c);
t('step 1: the factory passes every page check (body code CODE1 ++ CODE2 = the compiled SporeBody)', r1.status === '0x1' && all(vf), bad(vf));
t('an EOA is not taken for the factory', !all(await verifierFactory(req, other, K)));

/* step 2 */
const r2 = await send({ from: me, data: K.maker.code + pad(K.args.USDC) });
const M = low(r2.contractAddress);
const vm = await verifierMaker(req, M, K);
t('step 2: the maker on chain passes the masked-runtime check (DEPLOYER and USDC words checked)', r2.status === '0x1' && all(vm), bad(vm));
const fake1 = low((await send({ from: me, data: K.maker.code + pad('0x' + '12'.repeat(20)) })).contractAddress);
const vf1 = await verifierMaker(req, fake1, K);
t('a maker built with ANOTHER USDC: refused (same masked code, wrong immutable)', !all(vf1), bad(vf1));
const vf2 = await verifierMaker(req, F, K);
t('another contract (the factory) offered as the maker: refused', !all(vf2), bad(vf2));

/* step 3: only the maker's DEPLOYER */
const r3bad = await send({ from: other, to: M, data: selecteur('init(address)') + pad(F) });
t('step 3 by another wallet: reverts (the page also refuses it before sending)', r3bad.status === '0x0');
const r3 = await send({ from: me, to: M, data: selecteur('init(address)') + pad(F) });
t('step 3 by the deploying wallet: FACTORY() = the factory', r3.status === '0x1' && low('0x' + (await req({ method: 'eth_call', params: [{ to: M, data: selecteur('FACTORY()') }, 'latest'] })).slice(26)) === F);

/* step 4: only DEV */
const r4bad = await send({ from: me, to: F, data: selecteur('linkPurseMaker(address)') + pad(M) });
t('step 4 by the deploying wallet (not DEV): reverts', r4bad.status === '0x0');
t('the masked-runtime check still passes after init (FACTORY is storage, not code)', all(await verifierMaker(req, M, K)));
const r4 = await send({ from: DEV, to: F, data: selecteur('linkPurseMaker(address)') + pad(M) });
const pm = low('0x' + (await req({ method: 'eth_call', params: [{ to: F, data: selecteur('purseMaker()') }, 'latest'] })).slice(26));
t('step 4 by DEV (impersonated on anvil): purseMaker() = the maker', r4.status === '0x1' && pm === M, pm);

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
