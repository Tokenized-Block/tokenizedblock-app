/* rehearsal-spore-v16-kit-anvil-20261201.mjs -- the Spore v1.6 deploy kit's steps (1a, 1b, 1c, 2-5) and the page's checks (spore-v16-checks.js), on a
 *   LOCAL anvil only (refuses any chain id but 31337): anvil's own unlocked test account plays the deploying wallet, the DEV address is
 *   impersonated by anvil (no key). Run: anvil --port 9611 --gas-limit 300000000   then   node rehearsal-spore-v16-kit-anvil-20261201.mjs http://127.0.0.1:9611
 *   What it shows (forge-spore fe9903d): 1a / 1b store the two body chunks, each byte for byte 0x00 ++ chunk; each tx's gas estimate
 *   is under its page cap and Base's 16,777,216 per-tx cap; a wrong chunk / swapped chunks / one address twice fail the pre-1c check;
 *   1c names the chunks (DEPLOYER().CODE1/CODE2 read back); the factory's stored body code = the compiled SporeBody; the maker on chain passes the masked-runtime check; a maker
 *   with another USDC, and a different contract, FAIL it; init by a non-deployer reverts. forge-spore 70d9893: the links accept the
 *   factory's LINKER() (the wallet that sent 1c) or DEV; another wallet reverts; step 4 is made by LINKER, step 5 by DEV, each once.
 *   Step 5: verifierOldFactory refuses a v1.5 factory with no Spore (the chain too: linkOldFactory reverts), then passes for the stand-in
 *   named as /api/spores would name it, with a Spore it knows and lists (isSpore and spores[] set in its storage: anvil_setStorageAt,
 *   slots found by probing), and FAILS for another address than the server's, a Spore it does not know, the v1.6 factory itself, a factory
 *   with another USDC, and once linked; oldFactory() and oldCount() are read back.
 *   NE PROUVE PAS: Base mainnet (real USDC / R7 / v1.5 factory are not on this chain; a v1.6 factory with the kit's constants stands in for
 *   the live v1.5 one; a migrate() needs a real v1.5 Spore and USDC: not here), the wallet UI of deployer-spore.html. */
import { SPORE_FACTORY_KIT as K } from './spore-factory-kit.js';
import { selecteur, keccak256Hex } from './keccak.js';
import { configV15, donneesFactory, verifierFactory, verifierMaker, verifierOldFactory, verifierChunk, verifierChunks, verifierKitChunks } from './spore-v16-checks.js';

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

t('the kit\'s two chunk initcodes are well formed and put back together = the compiled body (no chain)', verifierKitChunks(K));
/* steps 1a, 1b: each chunk, its gas estimated first (as the page does) */
const gas = {};
async function storeChunk(i) {
  const data = K['chunk' + i].initcode;
  const est = BigInt(await req({ method: 'eth_estimateGas', params: [{ from: me, data }] }));
  t('step 1' + (i === 1 ? 'a' : 'b') + ' gas estimate ' + est + ' is under the page cap ' + K['chunk' + i].gasCap + ' and Base\'s 16,777,216', est <= BigInt(K['chunk' + i].gasCap) && BigInt(K['chunk' + i].gasCap) <= 16777216n);
  const r = await send({ from: me, data });
  gas['1' + (i === 1 ? 'a' : 'b')] = { est, used: BigInt(r.gasUsed) };
  const a = low(r.contractAddress), v = await verifierChunk(req, a, K, i);
  t('step 1' + (i === 1 ? 'a' : 'b') + ': the code at the created address is 0x00 ++ chunk ' + i + ' exactly', r.status === '0x1' && all(v), bad(v));
  return a;
}
const C1 = await storeChunk(1), C2 = await storeChunk(2);
t('the chunk check refuses chunk 1 offered as chunk 2, an EOA, and a non-address', !all(await verifierChunk(req, C1, K, 2)) && !all(await verifierChunk(req, other, K, 1)) && !all(await verifierChunk(req, 'nope', K, 1)));
const vc = await verifierChunks(req, C1, C2, K);
t('before 1c: both chunks re-read from chain, keccak(chunk1 ++ chunk2) = the compiled SporeBody', all(vc), bad(vc));
t('before 1c: swapped chunks, or one chunk twice: refused', !all(await verifierChunks(req, C2, C1, K)) && !all(await verifierChunks(req, C1, C1, K)));
t('donneesFactory refuses to build 1c without two chunk addresses', (() => { try { donneesFactory(K, {}, '', C2); return false; } catch (_) { return true; } })());

/* a stand-in for the live v1.5 factory: same kit constants, zero games (the anvil chain has none); it reuses the stored chunks */
const zero = { betR7: '0x' + '0'.repeat(40), game: '0x' + '0'.repeat(40), predict: '0x' + '0'.repeat(40), feeGame: '0x' + '0'.repeat(40) };
const v15 = await send({ from: me, data: donneesFactory(K, zero, C1, C2) });
const c = await configV15(req, v15.contractAddress, K);
t('configV15 reads the stand-in factory (constants match the kit)', c.game === zero.game);

/* step 1c */
const gas1 = BigInt(await req({ method: 'eth_estimateGas', params: [{ from: me, data: donneesFactory(K, c, C1, C2) }] }));
t('step 1c gas estimate ' + gas1 + ' is under the page cap ' + K.factory.gasCap + ' (and under 16,777,216)', gas1 <= BigInt(K.factory.gasCap) && BigInt(K.factory.gasCap) <= 16777216n);
const r1 = await send({ from: me, data: donneesFactory(K, c, C1, C2) });
gas['1c'] = { est: gas1, used: BigInt(r1.gasUsed) };
const F = low(r1.contractAddress);
const vf = await verifierFactory(req, F, K, c, [C1, C2]);
t('step 1c: the factory passes every page check (DEPLOYER().CODE1/CODE2 = the chunks of 1a/1b, CODE1 ++ CODE2 = the compiled SporeBody)', r1.status === '0x1' && all(vf), bad(vf));
t('step 1c check: a factory naming OTHER chunks than the ones given: refused', !all(await verifierFactory(req, F, K, c, [C2, C1])));
const rBadChunk = await send({ from: me, data: donneesFactory(K, c, other, C2) });
t('the contract itself refuses a chunk address with no code (an EOA): 1c reverts', rBadChunk.status === '0x0');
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

/* step 4 (70d9893): only the factory's LINKER() (the wallet that sent 1c) or DEV */
const rd = async (to, sig, arg = '') => req({ method: 'eth_call', params: [{ to, data: selecteur(sig) + arg }, 'latest'] });
const rdA = async (to, sig, arg = '') => low('0x' + (await rd(to, sig, arg)).slice(26));
t('LINKER() = the wallet that deployed the factory in step 1', (await rdA(F, 'LINKER()')) === me);
const r4bad = await send({ from: other, to: F, data: selecteur('linkPurseMaker(address)') + pad(M) });
t('step 4 by another wallet (neither LINKER nor DEV): reverts', r4bad.status === '0x0');
t('the masked-runtime check still passes after init (FACTORY is storage, not code)', all(await verifierMaker(req, M, K)));
const r4 = await send({ from: me, to: F, data: selecteur('linkPurseMaker(address)') + pad(M) });
const pm = await rdA(F, 'purseMaker()');
t('step 4 by the deploying wallet (LINKER): purseMaker() = the maker', r4.status === '0x1' && pm === M, pm);
const r4again = await send({ from: DEV, to: F, data: selecteur('linkPurseMaker(address)') + pad(M) });
t('a second linkPurseMaker, even by DEV: reverts (once only)', r4again.status === '0x0');

/* step 5: link the v1.5 factory (the stand-in), only LINKER or DEV, once */
const V15 = low(v15.contractAddress), SAMPLE = '0x' + '5a'.repeat(20);
/* a Spore the stand-in knows: isSpore[SAMPLE] = true and spores = [SAMPLE], written in its storage (slots found by probing, then kept) */
const hexToBytes = (h) => Uint8Array.from(h.replace(/^0x/, '').match(/../g).map((x) => parseInt(x, 16)));
const W1 = '0x' + '1'.padStart(64, '0'), W0 = '0x' + '0'.repeat(64);
async function knowSpore(f, who) {
  for (let s = 0; s < 64; s++) {
    const key = keccak256Hex(hexToBytes(pad(who) + s.toString(16).padStart(64, '0')));
    await req({ method: 'anvil_setStorageAt', params: [f, key, W1] });
    if (BigInt(await rd(f, 'isSpore(address)', pad(who))) === 1n) return s;
    await req({ method: 'anvil_setStorageAt', params: [f, key, W0] });
  }
  return null;
}
async function listSpore(f, who) {
  for (let s = 0; s < 64; s++) {
    const slotHex = '0x' + s.toString(16).padStart(64, '0');
    const before = await req({ method: 'eth_getStorageAt', params: [f, slotHex, 'latest'] });
    if (BigInt(before) !== 0n) continue;   /* never overwrite a slot already in use */
    await req({ method: 'anvil_setStorageAt', params: [f, slotHex, W1] });
    if (BigInt(await rd(f, 'sporeCount()')) === 1n) { await req({ method: 'anvil_setStorageAt', params: [f, keccak256Hex(hexToBytes(slotHex.slice(2))), '0x' + pad(who)] }); if ((await rdA(f, 'spores(uint256)', pad('0x0'))) === low(who)) return s; }
    await req({ method: 'anvil_setStorageAt', params: [f, slotHex, W0] });
  }
  return null;
}
const vEmpty = await verifierOldFactory(req, F, V15, K, { apiFactory: V15, sample: SAMPLE });
t('step 5 check: a v1.5 factory with no Spore yet: refused (sporeCount() 0, isSpore false)', !all(vEmpty) && /sporeCount\(\) = 0/.test(bad(vEmpty)), bad(vEmpty));
const rEmpty = await send({ from: me, to: F, data: selecteur('linkOldFactory(address)') + pad(V15) });
t('and the chain agrees: linkOldFactory to a factory with no Spore reverts', rEmpty.status === '0x0');
const slot = await knowSpore(V15, SAMPLE), aslot = await listSpore(V15, SAMPLE);
t('the stand-in v1.5 factory knows a Spore (isSpore mapping at slot ' + slot + ', spores array at slot ' + aslot + ', sporeCount() = 1)', slot !== null && aslot !== null);
const vo = await verifierOldFactory(req, F, V15, K, { apiFactory: V15, sample: SAMPLE });
t('step 5 check: the stand-in v1.5 factory, as /api/spores names it, passes (code, isSpore, sporeCount > 0, same USDC, oldFactory() still 0)', all(vo), bad(vo));
t('step 5 check: an address other than the one /api/spores serves: refused', !all(await verifierOldFactory(req, F, V15, K, { apiFactory: '0x' + '77'.repeat(20), sample: SAMPLE })));
t('step 5 check: no server reading at all: refused', !all(await verifierOldFactory(req, F, V15, K, {})));
t('step 5 check: a Spore it does not know (isSpore false): refused', !all(await verifierOldFactory(req, F, V15, K, { apiFactory: V15, sample: '0x' + '6b'.repeat(20) })));
t('step 5 check: the v1.6 factory itself: refused', !all(await verifierOldFactory(req, F, F, K, { apiFactory: F, sample: SAMPLE })));
t('step 5 check: an EOA: refused', !all(await verifierOldFactory(req, F, other, K, { apiFactory: other, sample: SAMPLE })));
const K2 = { ...K, args: { ...K.args, USDC: '0x' + '12'.repeat(20) } };
const odd = low((await send({ from: me, data: donneesFactory(K2, zero, C1, C2) })).contractAddress);
await knowSpore(odd, SAMPLE); await listSpore(odd, SAMPLE);
const vodd = await verifierOldFactory(req, F, odd, K, { apiFactory: odd, sample: SAMPLE });
t('step 5 check: a factory that knows the Spore but has ANOTHER USDC: refused', !all(vodd) && vodd.filter(([, v]) => !v).length === 1 && /USDC/.test(bad(vodd)), bad(vodd));
const r5bad = await send({ from: other, to: F, data: selecteur('linkOldFactory(address)') + pad(V15) });
t('step 5 by another wallet (neither LINKER nor DEV): reverts', r5bad.status === '0x0');
const r5 = await send({ from: DEV, to: F, data: selecteur('linkOldFactory(address)') + pad(V15) });
const ofa = await rdA(F, 'oldFactory()');
t('step 5 by DEV (impersonated on anvil): oldFactory() = the v1.5 factory, oldCount() = 1 (its sporeCount at the link)', r5.status === '0x1' && ofa === V15 && BigInt(await rd(F, 'oldCount()')) === 1n, ofa);
t('step 5 check after the link: refused (oldFactory() is no longer 0)', !all(await verifierOldFactory(req, F, V15, K, { apiFactory: V15, sample: SAMPLE })));
const r5again = await send({ from: me, to: F, data: selecteur('linkOldFactory(address)') + pad(odd) });
t('a second linkOldFactory, even by LINKER: reverts (once only), oldFactory() unchanged', r5again.status === '0x0' && (await rdA(F, 'oldFactory()')) === V15);
/* migrate(i, amount) is refused for an index at or past oldCount (no USDC, no v1.5 body here: only the index guard is shown) */
const rM = await send({ from: me, to: F, data: selecteur('migrate(uint256,uint256)') + pad('0x1') + pad('0x' + (10000000).toString(16)) });
t('migrate(1, 10 USDC) with oldCount() = 1: reverts (index past the snapshot)', rM.status === '0x0');
for (const [k, cap] of [['1a', K.chunk1.gasCap], ['1b', K.chunk2.gasCap], ['1c', K.factory.gasCap]])
  console.log('step ' + k + ' gas: estimate ' + gas[k].est + ', used ' + gas[k].used + ' (page cap ' + cap + ', margin ' + (BigInt(cap) - gas[k].est) + '; ' + (16777216n - gas[k].est) + ' under Base\'s 16,777,216)');

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
