/* REHEARSAL 2026-12-02, LOCAL base-anvil fork only (real stock trades): A. the v1.9 kit in the page's order, with the page's own calldata and
 *   checks; B. the family's three REAL v1.8 Spores move to it (the page's upgradeFlow / upgradeStepByStep); C. the NEXT move (v1.9 to one more
 *   factory of the same kit): USDC that arrives late in the earlier body goes on to the new one, pushed by a stranger.
 *   Run: node rehearsal-spore-v19-fork-20261202.mjs http://127.0.0.1:9645
 *   NE PROUVE PAS: real wallet prompts, mainnet prices, the live keeper, a market settling late (the late USDC is sent to the body by hand), the
 *   wait for open bets (tested apart; here the open stakes of the Spores are left behind on purpose). Nothing is signed. */
import { SPORE_V19_KIT as K } from './spore-v19-kit.js';
import { selecteur } from './keccak.js';
import * as C from './spore-v19-checks.js';
import { planUpgrade, oldIndexOf, readUpgradeSales, sendPlan, upgradeStepByStep, upgradeStore, pendingUpgrade, childMoveOf } from './spore-setup.js';
import { upgradeFlow } from './spore-look.js';
import { spData } from './spore.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9645', OWNER = '0x264496cc303f8dbe49a241ea84cd42be8392bc80', USDC = K.args.USDC;
let id = 0, ok = 0, ko = 0;
const rpc = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.result; };
const req = ({ method, params = [] }) => rpc(method, params);
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d !== '' ? '  -- ' + d : '')); return c; };
const low = (x) => String(x).toLowerCase(), pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0'), n64 = (n) => BigInt(n).toString(16).padStart(64, '0'), f6 = (x) => (Number(x) / 1e6).toFixed(6);
const call = (to, s, a = '') => rpc('eth_call', [{ to, data: selecteur(s) + a }, 'latest']);
const W = async (...x) => BigInt((await call(...x)).slice(0, 66)), A = async (...x) => '0x' + (await call(...x)).slice(26, 66), bal = (who, tk = USDC) => W(tk, 'balanceOf(address)', pad(who));
const tx = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, ...(to ? { to } : {}), data, value: '0x0', gas: '0xe4e1c0' }]); let r = null; for (let i = 0; i < 40 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine', []); } return { h, r }; };
const ME = '0x00000000000000000000000000000000000d3a19', EVE = '0x00000000000000000000000000000000000b0b02';
const api = await (await fetch('https://tokenizedblock.space/api/spores', { headers: { 'x-ms-monitor': '1' } })).json(), F18 = low(api.v16Factory), KEEPER = await A(F18, 'KEEPER()');
for (const a of [OWNER, KEEPER, ME, EVE]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
const good = (l) => l.length > 0 && l.every(([, v]) => v), bad = (l) => l.filter(([, v]) => !v).map(([x]) => x).join(' | ');
const VF = '0x645f5495458cb4e46a1553894136dcf18bbbcbb3';   /* reused, as the page does (REUSE.vf) */
let maxGas = 0;
async function kit(old) {
  const step = async (to, data, cap, what) => { const x = await tx(ME, to, data), g = parseInt(x.r.gasUsed, 16); maxGas = Math.max(maxGas, g); if (x.r.status !== '0x1' || g > Number(cap)) t(what + ' mined under its cap', false, x.r.status + ' ' + g); return low(x.r.contractAddress); };
  const live = await C.lireVaultFactory(req, K.args.LIVE_R7), v1 = await C.verifierVaultFactory(req, VF, K, live); t('1. the reused vault factory passes every check', good(v1), bad(v1));
  const reg = await step(null, C.donneesRegistry(K), K.registry.gasCap, '2'), v2 = await C.verifierRegistry(req, reg, K); t('2. tools list', good(v2), bad(v2));
  const c1 = await step(null, K.chunk1.initcode, K.chunk1.gasCap, '3a'), c2 = await step(null, K.chunk2.initcode, K.chunk2.gasCap, '3b'), v3 = await C.verifierChunks(req, c1, c2, K); t('3a / 3b. the two halves = the compiled v1.9 body', good(v3), bad(v3));
  const cfg = await C.configV17(req, F18, K), f = await step(null, C.donneesFactory17(K, cfg, VF, c1, c2), K.factory.gasCap, '3c'), v4 = await C.verifierFactory17(req, f, K, { cfg, vf: VF, chunks: [c1, c2], linker: ME }); t('3c. the Spore factory ' + f, good(v4), bad(v4));
  const m = await step(null, C.donneesMaker17(K, reg), K.maker.gasCap, '4'), v5 = await C.verifierMaker17(req, m, K, reg); t('4. the purse maker', good(v5), bad(v5));
  await step(m, C.appelInit(f), K.callGasCap, '5'); await step(f, C.appelLinkMaker(m), K.callGasCap, '6'); t('5 / 6. maker and factory linked', (await A(m, 'FACTORY()')) === f && (await A(f, 'purseMaker()')) === m);
  if (old === F18) { const sample = low(api.spores.find((s) => low(s.factory) === F18).address), v7 = await C.verifierOldFactory17(req, f, old, K, { apiFactory: F18, sample }); t('7. the live v1.8 factory passes the link checks', good(v7), bad(v7)); t('   the v1.7 one is refused', !good(await C.verifierOldFactory17(req, f, low(api.v17Factory), K, { apiFactory: F18, sample }))); }
  await step(f, C.appelLinkOld(old), K.callGasCap, '7'); t('7. linked, every Spore counted', (await A(f, 'oldFactory()')) === old && (await W(f, 'oldCount()')) === (await W(old, 'sporeCount()')));
  await step(reg, C.appelInitSellers(f, K.sellerMax), K.callGasCap, '8'); const v8 = await C.verifierRegistry(req, reg, K, { sellers: f }); t('8. sellers wired', good(v8), bad(v8));
  return f;
}
console.log('A. the kit'); const F19 = await kit(F18);

let n = 0;
const eth = async (m, p) => { if (m === 'wallet_sendCalls') throw Object.assign(new Error('no'), { code: 4200 }); if (m === 'eth_sendTransaction') { n++; const x = await tx(OWNER, p[0].to, p[0].data); if (x.r.status !== '0x1') console.log('  REVERT ' + p[0].to + ' ' + p[0].data.slice(0, 10)); return x.h; } return rpc(m, p); };
const mem = new Map(), store = upgradeStore({ getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) });
const readSales = (o) => readUpgradeSales({ ...o, rpc }), list = [];
const row = async (a, f) => ({ address: a, owners: [await A(a, 'owners(uint256)', n64(0)), await A(a, 'owners(uint256)', n64(1))].filter((x) => !/^0x0{40}$/.test(x)), factory: f, revealed: true, dna: await call(a, 'dna()'), principal: String(await W(a, 'principal()')), cash: String(await bal(a)), vaults: [] });
const last = async (f) => A(f, 'spores(uint256)', n64((await W(f, 'sporeCount()')) - 1n));
async function move(sp, to, from) {
  n = 0; let r = null, e = null;
  try { r = await upgradeFlow({ eth, owner: OWNER, sp, text: '', v16Factory: to, factory: from, onBase: async () => true, planUpgrade, oldIndexOf, sendPlan, readSales, stepByStep: (o) => upgradeStepByStep({ ...o, read: rpc, store, sleep: async () => {} }), pendingOf: (s, o) => pendingUpgrade(store, s, o), say: () => {} }); } catch (x) { e = x; }
  if (!t(sp.address.slice(0, 8) + ' moved', !!r, r ? f6(r.amount) + ' USDC, ' + n + ' signatures, in kind ' + r.inKind : e && e.message)) return null;
  const N = await last(to); await rpc('evm_mine', []); await tx(KEEPER, N, selecteur('reveal()')); sp.movedTo = N; const x = await row(N, to); list.push(x);
  t('   same DNA, same owner; movedTo() names it', x.dna === sp.dna && x.owners.join() === OWNER && (await A(to, 'movedTo(address)', pad(sp.address))) === N && (await W(to, 'migrated(address)', pad(sp.address))) === 1n); return x;
}
console.log('B. the family'); const usdc0 = await bal(OWNER), fam = [];
for (let i = 0; i < Number(await W(F18, 'sporeCount()')); i++) { const x = await row(await A(F18, 'spores(uint256)', n64(i)), F18); list.push(x); if (BigInt(x.principal) > 0n) fam.push(x); }
const solo = fam.filter((x) => x.owners.join() === OWNER), kids = fam.filter((x) => x.owners.length === 2); t('two adults of the owner and their child live on v1.8', solo.length === 2 && kids.length === 1, solo.length + ' / ' + kids.length);
const news = []; for (const x of solo) news.push(await move(x, F19, F18));
for (const c of kids) {
  const follow = childMoveOf(c, list, OWNER, F19); if (!t('the child finds its parents on v1.9', !!follow)) continue;
  n = 0; let r = null, e = null; try { r = await upgradeStepByStep({ eth, read: rpc, owner: OWNER, sp: c, v16Factory: F19, index: 0n, readSales, child: follow, store, say: () => {}, sleep: async () => {} }); } catch (x) { e = x; }
  if (!t('the child moved', !!r, r ? f6(r.amount) + ' USDC, ' + n + ' signatures, in kind ' + r.inKind : e && e.message)) continue;
  const N = await last(F19); await rpc('evm_mine', []); await tx(KEEPER, N, selecteur('reveal()')); t('   same DNA, its two parents', (await call(N, 'dna()')) === c.dna && (await A(N, 'owners(uint256)', n64(0))) === follow.newA && (await A(N, 'owners(uint256)', n64(1))) === follow.newB);
}
console.log('  wallet USDC ' + f6(usdc0) + ' -> ' + f6(await bal(OWNER)));

console.log('C. the next move, with USDC paid late'); const a = news[0];
if (a) {
  for (let i = 0; i < 6; i++) { const x = await tx(KEEPER, a.address, spData.grow()); if (x.r.status !== '0x1') break; }
  t('it grew its vaults (real stocks)', (await W(a.address, 'vaultCount()')) > 0n, String(await W(a.address, 'vaultCount()')));
  await tx(OWNER, USDC, '0xa9059cbb' + pad(a.address) + n64(110000));   /* growing spent all its cash; live, the keeper waits for 0.10 to come back */
  const fp = await tx(KEEPER, a.address, spData.fundPurse(100000n)), P = await A(a.address, 'purse()'); t('the keeper made its purse', fp.r.status === '0x1' && !/^0x0{40}$/.test(P));
  const F20 = await kit(F19); a.principal = String(await W(a.address, 'principal()')); a.cash = String(await bal(a.address));
  const b = await move(a, F20, F19);
  if (b) {
    const send = async (to, v) => (await tx(OWNER, USDC, '0xa9059cbb' + pad(to) + n64(v))).r.status === '0x1';
    t('0.194 USDC arrives late in the earlier body', await send(a.address, 194000n) && (await bal(a.address)) >= 194000n); const late = await bal(a.address), FW = selecteur('forwardLate()').slice(0, 10);
    t('nobody can push it before the owner named the factory', (await tx(EVE, P, FW)).r.status !== '0x1' && (await bal(a.address)) === late);
    t('a stranger cannot name a factory', (await tx(EVE, P, selecteur('setHeirFactory(address)') + pad(F20))).r.status !== '0x1');
    t('the owner names it, once', (await tx(OWNER, P, selecteur('setHeirFactory(address)') + pad(F20))).r.status === '0x1' && (await A(P, 'heir()')) === b.address);
    const b0 = await bal(b.address), e0 = await bal(EVE), x = await tx(EVE, P, FW);
    t('a stranger pushes it: all of it in the new body, none elsewhere', x.r.status === '0x1' && (await bal(b.address)) - b0 === late && (await bal(a.address)) === 0n && (await bal(P)) === 0n && (await bal(EVE)) === e0, f6(late) + ' USDC, gas ' + parseInt(x.r.gasUsed, 16));
    t('again at the next late payment', await send(a.address, 100000n) && (await tx(EVE, P, FW)).r.status === '0x1' && (await bal(b.address)) - b0 === late + 100000n);
  }
}
console.log('  highest gas of a kit step: ' + maxGas); console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
