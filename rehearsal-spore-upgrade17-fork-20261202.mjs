/* REHEARSAL 2026-12-02, LOCAL Base fork only: the Upgrade of Phil's two REAL living v1.6 Spores to the LIVE v1.7 factory, through the page's own
 *   upgradeFlow (a wallet with no batch: one transaction at a time), then the keeper's reveal / grow, then the child's "Bring its money back".
 *   Run: base-anvil --fork-url https://mainnet.base.org --port 9645 --gas-limit 300000000 ; node rehearsal-spore-upgrade17-fork-20261202.mjs http://127.0.0.1:9645
 *   NE PROUVE PAS: a real wallet's prompts, mainnet prices when Phil signs, a vault's trade by the live keeper. Nothing is signed. */
import { planUpgrade, oldIndexOf, readUpgradeSales, sendPlan, upgradeStepByStep, upgradeStore, pendingUpgrade } from './spore-setup.js';
import { upgradeFlow } from './spore-look.js';
import { spData } from './spore.js';
import { selecteur } from './keccak.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9645';
const OWNER = '0x264496cc303f8dbe49a241ea84cd42be8392bc80', F16 = '0x18b4bc6f721e5bb1656364885120bc1938f1d190', F17 = '0x5a1431055e3cf5bb80c2d3658efb0690bf3075dd';
const OLDS = ['0x14237331f013fef193db43347a0e6cbf5af5e7a1', '0x6df74b2fae893b71c6c669cee5f14cc08cd82203'], CHILD = '0xbfa39d647435463f9b2711c34cf0022e229ae4d4', USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
let id = 0, ok = 0, ko = 0;
const rpc = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.result; };
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d ? '  -- ' + d : '')); };
const pad = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0'), f6 = (x) => (Number(x) / 1e6).toFixed(6);
const call = (to, s, a = '') => rpc('eth_call', [{ to, data: selecteur(s) + a }, 'latest']);
const W = async (...x) => BigInt((await call(...x)).slice(0, 66)), A = async (...x) => '0x' + (await call(...x)).slice(26, 66), bal = (who, tk = USDC) => W(tk, 'balanceOf(address)', pad(who));
const tx = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, to, data, value: '0x0', gas: '0xb71b00' }]); let r = null; for (let i = 0; i < 30 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine', []); } return { h, r }; };
const KEEPER = await A(F17, 'KEEPER()');
for (const a of [OWNER, KEEPER]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
const usdc0 = await bal(OWNER);
for (const OLD of OLDS) {
  console.log('\nSpore ' + OLD);
  let n = 0;
  const eth = async (m, p) => { if (m === 'wallet_sendCalls') throw Object.assign(new Error('no'), { code: 4200 }); if (m === 'eth_sendTransaction') { n++; const x = await tx(OWNER, p[0].to, p[0].data); if (x.r.status !== '0x1') console.log('  REVERT ' + p[0].to + ' ' + p[0].data.slice(0, 10)); return x.h; } return rpc(m, p); };
  const m = new Map(), store = upgradeStore({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
  const dna = await call(OLD, 'dna()'), principal = await W(OLD, 'principal()');
  const pre = await readUpgradeSales({ rpc, sp: { address: OLD }, owner: OWNER });
  console.log('  USDC in it ' + f6(pre.back) + ', sales quoted ' + pre.sales.map((q) => f6(q.quoted)).join(' + ') + ', in kind ' + pre.kind.length);
  let r = null, e = null;
  try {
    r = await upgradeFlow({ eth, owner: OWNER, sp: { address: OLD, owners: [OWNER], revealed: true, dna, principal: String(principal), cash: '0', vaults: [] }, text: '', v16Factory: F17, factory: F16, onBase: async () => true, planUpgrade, oldIndexOf, sendPlan,
      readSales: (o) => readUpgradeSales({ ...o, rpc }), stepByStep: (o) => upgradeStepByStep({ ...o, read: rpc, store, sleep: async () => {} }), pendingOf: (s, o) => pendingUpgrade(store, s, o), say: () => {} });
  } catch (x) { e = x; }
  t('upgraded to the LIVE v1.7 factory', !!r, r ? 'amount ' + f6(r.amount) + ' USDC, ' + n + ' signatures, sold ' + r.sold + ', in kind ' + r.inKind : e && e.message);
  if (!r) continue;
  const NEW = await A(F17, 'spores(uint256)', pad((await W(F17, 'sporeCount()') - 1n).toString(16)));
  t('new body ' + NEW + ' holds the amount, same owner; the old one is moved', (await bal(NEW)) === r.amount && (await A(NEW, 'owners(uint256)', pad('0'))) === OWNER && (await W(F17, 'migrated(address)', pad(OLD))) === 1n);
  await rpc('evm_mine', []); await tx(KEEPER, NEW, selecteur('reveal()'));
  t('same DNA', (await call(NEW, 'dna()')) === dna);
  for (let i = 0; i < 5; i++) { const x = await tx(KEEPER, NEW, spData.grow()); if (x.r.status !== '0x1') break; }
  const vc = Number(await W(NEW, 'vaultCount()')), hold = [];
  for (let i = 0; i < vc; i++) hold.push(await bal(await A(NEW, 'vaults(uint256)', pad(i.toString(16)))));
  t('its vaults grew from the v1.7 vault factory', vc >= 3 && (await A(NEW, 'R7()')) === '0x645f5495458cb4e46a1553894136dcf18bbbcbb3', hold.map(f6).join(' / ') + ' USDC, ' + hold.filter((x) => x >= 500000n).length + ' of ' + vc + ' can trade (0.50), ' + hold.filter((x) => x >= 1000000n).length + ' could at 1.00');
}
t('the wallet\'s USDC is where it was after both', (await bal(OWNER)) === usdc0, f6(usdc0) + ' -> ' + f6(await bal(OWNER)));
console.log('\nChild ' + CHILD);
const c0 = await W(CHILD, 'principal()');
const a = await tx(OWNER, OLDS[0], spData.reclaim(CHILD)), b = await tx(OWNER, OLDS[0], spData.withdrawAll()), c = await tx(OWNER, OLDS[1], spData.withdrawAll());
t('the child stays reachable through the old parents: reclaim + withdrawAll x 2', [a, b, c].every((x) => x.r.status === '0x1') && c0 > 0n && (await W(CHILD, 'principal()')) === 0n, 'USDC back ' + f6((await bal(OWNER)) - usdc0) + ' (its stocks come back in kind)');
console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
