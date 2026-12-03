/* REHEARSAL 2026-12-03, LOCAL base-anvil fork only (real stock trades): Spore v1.10 = the v1.9 contracts with the gas desk in the tools list.
 *   A. the v1.10 kit in the page's order, with the page's own calldata and checks (old factory = the live v1.9); the desk usable AT ONCE.
 *   B. the owner's REAL v1.9 Spores move to it (the page's upgradeFlow, the children with childMoveOf).
 *   C. STRANGERS hatch on v1.10 with NO starter credit (spore-gas.js LIVE_RULES) and NO family gas reserve: the real spore-keeper.js, with the
 *      desk, looks after them; their purses pay back what the keeper advanced, in USDC, through the desk, day after day.
 *   Only changes to the chain besides the kit: the KEEPER immutable of the new factory and of the desk is swapped for a throwaway key.
 *   Run: node rehearsal-spore-v110-fork-20261203.mjs http://127.0.0.1:9645 [strangers=3]
 *   DOES NOT PROVE: real wallet prompts, the live server's node budget, the x402 tools, a birth, a market settling late. Nothing is signed. */
import { randomBytes } from 'node:crypto';
import { SPORE_V110_KIT as K } from './spore-v110-kit.js';
import { GASDESK_KIT } from './gasdesk-kit.js';
import { selecteur, keccak256Hex } from './keccak.js';
import * as C from './spore-v110-checks.js';
import { planUpgrade, oldIndexOf, readUpgradeSales, sendPlan, upgradeStepByStep, upgradeStore, pendingUpgrade, childMoveOf } from './spore-setup.js';
import { upgradeFlow } from './spore-look.js';
import { spData, SP_SEL } from './spore.js';
import { creerKeeperSpore } from './spore-keeper.js';
import { createSporeGas, LIVE_RULES } from './spore-gas.js';
import { adresseDe } from './signeur-secp256k1.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9645', N = Number(process.argv[3] || 3), OWNER = '0x264496cc303f8dbe49a241ea84cd42be8392bc80', USDC = K.args.USDC;
let id = 0, ok = 0, ko = 0;
const rpc = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.result; };
const req = ({ method, params = [] }) => rpc(method, params);
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d !== '' ? '  -- ' + d : '')); return c; };
const low = (x) => String(x).toLowerCase(), pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0'), n64 = (n) => BigInt(n).toString(16).padStart(64, '0'), f6 = (x) => (Number(x) / 1e6).toFixed(6), hx = (n) => '0x' + BigInt(n).toString(16);
const call = (to, s, a = '') => rpc('eth_call', [{ to, data: selecteur(s) + a }, 'latest']);
const W = async (...x) => BigInt((await call(...x)).slice(0, 66)), A = async (...x) => '0x' + (await call(...x)).slice(26, 66), bal = (who, tk = USDC) => W(tk, 'balanceOf(address)', pad(who));
const tx = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, ...(to ? { to } : {}), data, value: '0x0', gas: '0xe4e1c0' }]); let r = null; for (let i = 0; i < 40 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine', []); } return { h, r }; };
const ME = '0x00000000000000000000000000000000000d3a19';
const api = await (await fetch('https://tokenizedblock.space/api/spores', { headers: { 'x-ms-monitor': '1' } })).json(), F19 = low(api.v19Factory), LIVEKEEPER = await A(F19, 'KEEPER()');
t('the server serves v1.9 as its newest factory (step 7 links it)', !!F19 && low(api.v16Factory) === F19, F19);
for (const a of [OWNER, LIVEKEEPER, ME]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
const good = (l) => l.length > 0 && l.every(([, v]) => v), bad = (l) => l.filter(([, v]) => !v).map(([x]) => x).join(' | ');
const VF = '0x645f5495458cb4e46a1553894136dcf18bbbcbb3';   /* reused, as the page does (REUSE.vf) */

console.log('A. the v1.10 kit');
let maxGas = 0;
const step = async (to, data, cap, what) => { const x = await tx(ME, to, data), g = parseInt(x.r.gasUsed, 16); maxGas = Math.max(maxGas, g); if (x.r.status !== '0x1' || g > Number(cap)) t(what + ' mined under its cap', false, x.r.status + ' ' + g); return low(x.r.contractAddress); };
const live = await C.lireVaultFactory(req, K.args.LIVE_R7), v1 = await C.verifierVaultFactory(req, VF, K, live); t('1. the reused vault factory passes every check', good(v1), bad(v1));
const reg = await step(null, C.donneesRegistry(K), K.registry.gasCap, '2'), v2 = await C.verifierRegistry(req, reg, K); t('2. tools list: every tool usable now, the gas desk included', good(v2), bad(v2));
const DESK = low(GASDESK_KIT.desk);
t('   the desk: usable now up to 0.10 USDC a call, refused above', (await W(reg, 'usable(address,uint256)', pad(DESK) + n64(100000))) === 1n && (await W(reg, 'usable(address,uint256)', pad(DESK) + n64(100001))) === 0n);
const c1 = await step(null, K.chunk1.initcode, K.chunk1.gasCap, '3a'), c2 = await step(null, K.chunk2.initcode, K.chunk2.gasCap, '3b'), v3 = await C.verifierChunks(req, c1, c2, K); t('3a / 3b. the two halves = the compiled body', good(v3), bad(v3));
const cfg = await C.configV17(req, F19, K), F = await step(null, C.donneesFactory17(K, cfg, VF, c1, c2), K.factory.gasCap, '3c'), v4 = await C.verifierFactory17(req, F, K, { cfg, vf: VF, chunks: [c1, c2], linker: ME }); t('3c. the Spore factory v1.10 ' + F, good(v4), bad(v4));
const m = await step(null, C.donneesMaker17(K, reg), K.maker.gasCap, '4'), v5 = await C.verifierMaker17(req, m, K, reg); t('4. the purse maker', good(v5), bad(v5));
await step(m, C.appelInit(F), K.callGasCap, '5'); await step(F, C.appelLinkMaker(m), K.callGasCap, '6'); t('5 / 6. maker and factory linked', (await A(m, 'FACTORY()')) === F && (await A(F, 'purseMaker()')) === m);
const sample = low(api.spores.find((s) => low(s.factory) === F19).address), v7 = await C.verifierOldFactory17(req, F, F19, K, { apiFactory: F19, sample }); t('7. the live v1.9 factory passes the link checks', good(v7), bad(v7));
await step(F, C.appelLinkOld(F19), K.callGasCap, '7'); t('7. linked, every v1.9 Spore counted', (await A(F, 'oldFactory()')) === F19 && (await W(F, 'oldCount()')) === (await W(F19, 'sporeCount()')));
await step(reg, C.appelInitSellers(F, K.sellerMax), K.callGasCap, '8'); const v8 = await C.verifierRegistry(req, reg, K, { sellers: F }); t('8. sellers wired', good(v8), bad(v8));
t('same settings as v1.9 (keeper, fee, deposits, games)', JSON.stringify(await C.configV17(req, F, K)) === JSON.stringify({ ...cfg, r7: (await C.configV17(req, F, K)).r7 }));
console.log('  highest gas of a kit step: ' + maxGas);

console.log('B. the owner\'s v1.9 family moves');
let n = 0;
const eth = async (mm, p) => { if (mm === 'wallet_sendCalls') throw Object.assign(new Error('no'), { code: 4200 }); if (mm === 'eth_sendTransaction') { n++; const x = await tx(OWNER, p[0].to, p[0].data); if (x.r.status !== '0x1') console.log('  REVERT ' + p[0].to + ' ' + p[0].data.slice(0, 10)); return x.h; } return rpc(mm, p); };
const mem = new Map(), store = upgradeStore({ getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) });
const readSales = (o) => readUpgradeSales({ ...o, rpc }), list = [];
const row0 = async (a, f) => ({ address: a, owners: [await A(a, 'owners(uint256)', n64(0)), await A(a, 'owners(uint256)', n64(1))].filter((x) => !/^0x0{40}$/.test(x)), factory: f, revealed: true, dna: await call(a, 'dna()'), principal: String(await W(a, 'principal()')), cash: String(await bal(a)), vaults: [] });
const last = async (f) => A(f, 'spores(uint256)', n64((await W(f, 'sporeCount()')) - 1n));
const fam = [];
for (let i = 0; i < Number(await W(F19, 'sporeCount()')); i++) { const x = await row0(await A(F19, 'spores(uint256)', n64(i)), F19); list.push(x); if (BigInt(x.principal) > 0n) fam.push(x); }
const solo = fam.filter((x) => x.owners.join() === OWNER), kids = fam.filter((x) => x.owners.length === 2);
t('the owner\'s family on v1.9: adults and children', solo.length >= 1, solo.length + ' adults, ' + kids.length + ' children');
for (const x of solo) {
  n = 0; let r = null, e = null;
  try { r = await upgradeFlow({ eth, owner: OWNER, sp: x, text: '', v16Factory: F, factory: F19, onBase: async () => true, planUpgrade, oldIndexOf, sendPlan, readSales, stepByStep: (o) => upgradeStepByStep({ ...o, read: rpc, store, sleep: async () => {} }), pendingOf: (s, o) => pendingUpgrade(store, s, o), say: () => {} }); } catch (y) { e = y; }
  if (!t(x.address.slice(0, 8) + ' moved', !!r, r ? f6(r.amount) + ' USDC, ' + n + ' signatures' : e && e.message)) continue;
  const NB = await last(F); await rpc('evm_mine', []); await tx(LIVEKEEPER, NB, selecteur('reveal()')); x.movedTo = NB; const y = await row0(NB, F); list.push(y);
  t('   same DNA, same owner; movedTo() names it', y.dna === x.dna && y.owners.join() === OWNER && (await A(F, 'movedTo(address)', pad(x.address))) === NB);
}
for (const c of kids) {
  const follow = childMoveOf(c, list, OWNER, F); if (!t('the child ' + c.address.slice(0, 8) + ' finds its parents on v1.10', !!follow)) continue;
  n = 0; let r = null, e = null; try { r = await upgradeStepByStep({ eth, read: rpc, owner: OWNER, sp: c, v16Factory: F, index: 0n, readSales, child: follow, store, say: () => {}, sleep: async () => {} }); } catch (y) { e = y; }
  if (!t('   it moved', !!r, r ? f6(r.amount) + ' USDC, ' + n + ' signatures' : e && e.message)) continue;
  const NB = await last(F); await rpc('evm_mine', []); await tx(LIVEKEEPER, NB, selecteur('reveal()')); t('   same DNA, its two parents', (await call(NB, 'dna()')) === c.dna);
}

console.log('C. strangers on v1.10: no starter credit, no gas reserve, the desk');
const KEY = '0x' + randomBytes(32).toString('hex'), KADR = low(adresseDe(KEY)), OLDK = low(LIVEKEEPER).slice(2);
for (const [what, a] of [['factory', F], ['desk', DESK]]) { const code = await rpc('eth_getCode', [a, 'latest']), occ = code.split(OLDK).length - 1; await rpc('anvil_setCode', [a, code.split(OLDK).join(KADR.slice(2))]); t('KEEPER of the ' + what + ' swapped on the fork', occ > 0 && (await A(a, 'KEEPER()')) === KADR, occ + ' occurrences'); }
const real = BigInt(await rpc('eth_getBalance', [api.keeper, 'latest'])); await rpc('anvil_setBalance', [KADR, hx(real)]); console.log('  keeper ETH, as live: ' + Number(real) / 1e18);
const FROM = Number(await rpc('eth_blockNumber')) + 1, people = [];
async function hatch(o, amt = 15000000n) { const a = await tx(o, USDC, spData.approve(F, amt)), b = await tx(o, F, spData.hatchAmount(amt)), l = b.r && b.r.logs.find((x) => low(x.address) === F && x.topics.length === 2); return a.r.status === '0x1' && b.r.status === '0x1' && l ? '0x' + low(l.data).slice(26, 66) : null; }
for (let i = 0; i < N; i++) {
  const o = '0x' + randomBytes(20).toString('hex'); await rpc('anvil_impersonateAccount', [o]); await rpc('anvil_setBalance', [o, hx(10n ** 17n)]);
  await rpc('anvil_setStorageAt', [USDC, keccak256Hex(new Uint8Array(Buffer.from(pad(o) + '9'.padStart(64, '0'), 'hex'))), '0x' + pad(hx(40000000n))]);
  const b = await hatch(o); people.push({ o, body: b }); t('stranger ' + (i + 1) + ' hatched on v1.10', !!b, b || '');
}
await rpc('anvil_mine', [hx(3)]);
const LIVEFEE = BigInt((await (await fetch('https://mainnet.base.org', { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBlockByNumber', params: ['latest', false] }) })).json()).result.baseFeePerGas);
console.log('  live base fee ' + LIVEFEE + ' wei');
let nowMs = 0; const clock = async () => { const b = await rpc('eth_getBlockByNumber', ['latest', false]); nowMs = Number(BigInt(b.timestamp)) * 1000; };
await clock(); let disk = null;
const gaz = createSporeGas({ rules: LIVE_RULES, read: () => disk, write: (x) => { disk = JSON.parse(JSON.stringify(x)); }, now: () => nowMs });
const k = creerKeeperSpore({ gaz, cle: KEY, factory: F, factoryBlock: FROM, usdc: USDC, keeperAttendu: KADR, chaine: 8453, rpc, genes: 'shadow', minTrade: 500000n, factoryList: true, gasDesk: DESK, deskAtBirth: true,
  journal: (x) => { if (process.env.LOG) console.log('    ' + String(x).slice(0, 220)); }, maintenant: () => nowMs });
const row = (a) => (k.corps() || []).find((c) => low(c.address) === low(a)) || null;
async function rounds(nr, stop = () => false) { let i = 0; for (; i < nr && !stop(); i++) { await rpc('anvil_setNextBlockBaseFeePerGas', [hx(LIVEFEE)]); await rpc('anvil_mine', [hx(1)]); await clock(); await k.tour(); } return i; }
const whole = (c) => c && c.revealed && Number(c.grown) >= (c.picks || []).length && (c.picks || []).length > 0;
const n1 = await rounds(150, () => people.every((p) => whole(row(p.body))));
const show = () => { for (const p of people) { const c = row(p.body) || {}; console.log('   ' + String(p.body).slice(0, 10) + ' revealed ' + c.revealed + ', vaults ' + c.grown + '/' + (c.picks || []).length + ', purse ' + !!(c.purse && c.purse.address) + ', owes ' + Number(gaz.owed(p.body)) / 1e18 + ' ETH' + (c.gasWait ? ', waits: ' + c.gasWait.why : '')); } };
console.log('  after ' + n1 + ' rounds:'); show(); console.log('  keeper waits on: ' + String(k.etat().attente || '-').slice(0, 200) + '\n  counters: ' + JSON.stringify(k.etat().compteurs).slice(0, 400));
t('every stranger is revealed with all its vaults, with no credit and no reserve', people.every((p) => whole(row(p.body))));
t('nothing was taken from a starter credit', !disk || BigInt(disk.freeDay || 0) === 0n);
t('each one owes the keeper what it advanced, at most 0.0006 ETH', people.every((p) => gaz.owed(p.body) > 0n && gaz.owed(p.body) <= 600000000000000n), people.map((p) => Number(gaz.owed(p.body)) / 1e18).join(' / '));
const d0 = await bal(DESK), owed0 = people.reduce((s, p) => s + gaz.owed(p.body), 0n);
/* growing spent all its cash: its purse (0.10 of its cash) waits for cash to come back from its vaults. Here 0.30 USDC is sent by hand
 *   (as rehearsal-spore-v19 does): HOW FAST cash comes back live is NOT proven here, only that the purse is then made and pays back. */
const W0 = '0x00000000000000000000000000000000000c0c03'; await rpc('anvil_impersonateAccount', [W0]); await rpc('anvil_setBalance', [W0, '0xde0b6b3a7640000']);
await rpc('anvil_setStorageAt', [USDC, keccak256Hex(new Uint8Array(Buffer.from(pad(W0) + '9'.padStart(64, '0'), 'hex'))), '0x' + pad(hx(10000000n))]);
for (const p of people) await tx(W0, USDC, '0xa9059cbb' + pad(p.body) + n64(300000));
for (let day = 0; day < 4; day++) { await rpc('evm_increaseTime', [hx(86400)]); await rpc('anvil_mine', [hx(1)]); await rounds(12); }
const d1 = await bal(DESK), owed1 = people.reduce((s, p) => s + gaz.owed(p.body), 0n), kinds = (k.etat().historique || []).reduce((mm, x) => { mm[x.kind] = (mm[x.kind] || 0) + 1; return mm; }, {});
console.log('  after 4 days:'); show(); console.log('  moves: ' + JSON.stringify(kinds));
t('their purses paid the desk in USDC (nobody signed)', d1 > d0 || (kinds.convert || 0) > 0, f6(d1 - d0) + ' USDC at the desk, ' + (kinds.collect || 0) + ' collects, ' + (kinds.convert || 0) + ' converts');
t('what they owe went down', owed1 < owed0, Number(owed0) / 1e18 + ' -> ' + Number(owed1) / 1e18 + ' ETH');
k.arreter && k.arreter(); console.log('  errors: ' + JSON.stringify((k.etat().erreurs || []).map((x) => x.t)).slice(0, 700));
console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
