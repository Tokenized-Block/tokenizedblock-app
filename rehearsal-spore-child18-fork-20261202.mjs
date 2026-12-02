/* REHEARSAL 2026-12-02, LOCAL Base fork only: Phil's two REAL v1.7 Spores move to a v1.8 factory made on the fork by deployer-spore-v18.html, then
 *   their REAL v1.6 child follows (upgradeStepByStep with child, the wallet refusing once in the middle of the brake calls: it resumes).
 *   Run: node rehearsal-spore-child18-fork-20261202.mjs http://127.0.0.1:9645 <v1.8 factory on the fork>
 *   NE PROUVE PAS: real wallet prompts, mainnet prices, the live keeper. Nothing is signed. */
import { planUpgrade, oldIndexOf, readUpgradeSales, sendPlan, upgradeStepByStep, upgradeStore, pendingUpgrade, childMoveOf } from './spore-setup.js';
import { upgradeFlow } from './spore-look.js';
import { spData } from './spore.js';
import { selecteur } from './keccak.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9645', F18 = String(process.argv[3] || '').toLowerCase();
const OWNER = '0x264496cc303f8dbe49a241ea84cd42be8392bc80', F16 = '0x18b4bc6f721e5bb1656364885120bc1938f1d190', F17 = '0x5a1431055e3cf5bb80c2d3658efb0690bf3075dd', USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const V17 = ['0x0950ccc97de7708f236614f6ef2251dd44256ce9', '0x9ec8f38cb745940905e6445dce6b22260fd11976'], CHILD = '0xbfa39d647435463f9b2711c34cf0022e229ae4d4';
let id = 0, ok = 0, ko = 0;
const rpc = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.result; };
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d ? '  -- ' + d : '')); };
const pad = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0'), f6 = (x) => (Number(x) / 1e6).toFixed(6);
const call = (to, s, a = '') => rpc('eth_call', [{ to, data: selecteur(s) + a }, 'latest']);
const W = async (...x) => BigInt((await call(...x)).slice(0, 66)), A = async (...x) => '0x' + (await call(...x)).slice(26, 66), bal = (who, tk = USDC) => W(tk, 'balanceOf(address)', pad(who));
const tx = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, to, data, value: '0x0', gas: '0xb71b00' }]); let r = null; for (let i = 0; i < 30 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine', []); } return { h, r }; };
const KEEPER = await A(F18, 'KEEPER()');
for (const a of [OWNER, KEEPER]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
let n = 0, refuse = -1;
const eth = async (m, p) => { if (m === 'wallet_sendCalls') throw Object.assign(new Error('no'), { code: 4200 }); if (m === 'eth_sendTransaction') { if (n === refuse) { refuse = -1; throw Object.assign(new Error('User rejected the request.'), { code: 4001 }); } n++; const x = await tx(OWNER, p[0].to, p[0].data); if (x.r.status !== '0x1') console.log('  REVERT ' + p[0].to + ' ' + p[0].data.slice(0, 10)); return x.h; } return rpc(m, p); };
const m = new Map(), store = upgradeStore({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
const readSales = (o) => readUpgradeSales({ ...o, rpc }), news = [], usdc0 = await bal(OWNER);
const list = [];
for (let i = 0; i < Number(await W(F16, 'sporeCount()')); i++) { const a = await A(F16, 'spores(uint256)', pad(i.toString(16))); const o = [await A(a, 'owners(uint256)', pad('0')), await A(a, 'owners(uint256)', pad('1'))].filter((x) => !/^0x0{40}$/.test(x)); list.push({ address: a, owners: o, factory: F16, revealed: true, dna: await call(a, 'dna()'), principal: String(await W(a, 'principal()')) }); }
for (const OLD of V17) {
  const dna = await call(OLD, 'dna()'); let r = null, e = null; n = 0;
  try { r = await upgradeFlow({ eth, owner: OWNER, sp: { address: OLD, owners: [OWNER], revealed: true, dna, principal: String(await W(OLD, 'principal()')), cash: '0', vaults: [] }, text: '', v16Factory: F18, factory: F17, onBase: async () => true, planUpgrade, oldIndexOf, sendPlan, readSales,
    stepByStep: (o) => upgradeStepByStep({ ...o, read: rpc, store, sleep: async () => {} }), pendingOf: (s, o) => pendingUpgrade(store, s, o), say: () => {} }); } catch (x) { e = x; }
  t('v1.7 Spore ' + OLD.slice(0, 8) + ' moved to v1.8', !!r, r ? f6(r.amount) + ' USDC, ' + n + ' signatures' : e && e.message);
  if (!r) continue;
  const NEW = await A(F18, 'spores(uint256)', pad((await W(F18, 'sporeCount()') - 1n).toString(16))); await rpc('evm_mine', []); await tx(KEEPER, NEW, selecteur('reveal()'));
  news.push(NEW); list.push({ address: OLD, owners: [OWNER], factory: F17, revealed: true, dna, movedTo: NEW }, { address: NEW, owners: [OWNER], factory: F18, revealed: true, dna: await call(NEW, 'dna()') });
  const p = list.find((x) => x.factory === F16 && x.dna === dna); if (p) p.movedTo = OLD;
}
const sp = list.find((x) => x.address === CHILD), follow = childMoveOf(sp, list, OWNER, F18);
t('the page finds the child\'s four parent bodies (old and new, same order)', !!follow && follow.oldA === sp.owners[0] && news.includes(follow.newA) && news.includes(follow.newB), JSON.stringify(follow));
t('not offered to another wallet, nor while a parent is still behind', childMoveOf(sp, list, KEEPER, F18) === null && childMoveOf(sp, list.filter((x) => x.address !== news[1]), OWNER, F18) === null);
const share = await W(CHILD, 'shareBps(uint256)', pad('0')), before = await readSales({ sp, owner: OWNER });
console.log('  the child holds ' + f6(before.back) + ' USDC, stocks quoted ' + before.sales.map((q) => f6(q.quoted)).join(' + '));
const go = () => upgradeStepByStep({ eth, read: rpc, owner: OWNER, sp, v16Factory: F18, index: 0n, readSales, child: follow, store, say: () => {}, sleep: async () => {} });
n = 0; refuse = 1; let e1 = null; try { await go(); } catch (x) { e1 = x; }
t('refused at the 2nd of its 3 brake calls: stopped, remembered', !!e1 && !!pendingUpgrade(store, sp, OWNER), e1 && e1.message);
let r2 = null, e2 = null; sp.principal = String(await W(CHILD, 'principal()')); try { r2 = await go(); } catch (x) { e2 = x; }
t('pressed again: it goes on and joins its parents', !!r2, r2 ? f6(r2.amount) + ' USDC, ' + n + ' signatures in all, sold ' + r2.sold + ', in kind ' + r2.inKind : e2 && e2.message);
if (r2) {
  const N = await A(F18, 'spores(uint256)', pad((await W(F18, 'sporeCount()') - 1n).toString(16))); await rpc('evm_mine', []); await tx(KEEPER, N, selecteur('reveal()'));
  t('same DNA, owned by its two parents on v1.8, same shares', (await call(N, 'dna()')) === sp.dna && (await A(N, 'owners(uint256)', pad('0'))) === follow.newA && (await A(N, 'owners(uint256)', pad('1'))) === follow.newB && (await W(N, 'shareBps(uint256)', pad('0'))) === share);
  for (let i = 0; i < 5; i++) { const x = await tx(KEEPER, N, spData.grow()); if (x.r.status !== '0x1') break; }
  t('its vaults grow on v1.8', (await W(N, 'vaultCount()')) === 5n);
  t('nearly all the child held came with it (>= 97 %)', r2.amount * 100n >= (before.back + before.sales.reduce((s, q) => s + q.quoted, 0n)) * 97n);
}
console.log('  wallet USDC ' + f6(usdc0) + ' -> ' + f6(await bal(OWNER)));
console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
