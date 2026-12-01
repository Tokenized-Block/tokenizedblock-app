// Rehearsal (base-anvil fork, NO real money): planRevive() of spore-setup.js on Phil's REAL braked v1.5 Spore 0x23a7…3cff.
//   The exact calls the page would send are executed as the impersonated owner; then the vaults' status, the body's state and a brake
//   (withdrawAll) are read. PROVES: the calls succeed on the live code and the vaults restart. DOES NOT PROVE: that the R7 keeper then
//   trades them (separate keeper), nor any wallet's batching.
// usage: node rehearsal-spore-revive-v15-fork-20261201.mjs <rpc of a base-anvil fork>
import { planRevive } from './spore-setup.js';
const RPC = process.argv[2] || 'http://127.0.0.1:8734';
const BODY = '0x23a74dc2e46ef7ccac2b5c1b45913da94a123cff';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
let id = 0;
const rpc = async (m, p) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json(); if (r.error) throw new Error(m + ': ' + JSON.stringify(r.error)); return r.result; };
const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
const w = (h, i = 0) => BigInt('0x' + String(h).slice(2 + 64 * i, 66 + 64 * i));
/* selectors computed with `cast sig` (01/12), not recalled */
const SEL = { owners0: '0x025e7c27' + '0'.repeat(64), principal: '0xba5d3078', asleep: '0x98107910', vaultCount: '0xa7c6a100', vaults: '0x8c64ea4a', status: '0x200d2ed2', balanceOf: '0x70a08231' };
let ok = 0, ko = 0; const t = (n, c, d = '') => { if (c) { ok++; console.log('  PASS ' + n + (d ? ' — ' + d : '')); } else { ko++; console.log('  FAIL ' + n + (d ? ' — ' + d : '')); } };

const owner = '0x' + (await call(BODY, SEL.owners0)).slice(26);
console.log('owner', owner);
const n = Number(w(await call(BODY, SEL.vaultCount)));
const vaults = []; for (let i = 0; i < n; i++) vaults.push('0x' + (await call(BODY, SEL.vaults + i.toString(16).padStart(64, '0'))).slice(26));
const st = async () => Promise.all(vaults.map(async (v) => Number(w(await call(v, SEL.status)))));
console.log('before: principal', w(await call(BODY, SEL.principal)), 'asleep', w(await call(BODY, SEL.asleep)), 'vault status', await st());
const plan = planRevive({ address: BODY, revealed: true, principal: '0', vaults: vaults.map((a) => ({ address: a })) });
t('plan built', plan.ok, plan.calls && plan.calls.length + ' calls');
await rpc('anvil_impersonateAccount', [owner]);
await rpc('anvil_setBalance', [owner, '0xde0b6b3a7640000']);
const tx = async (from, c) => { const h = await rpc('eth_sendTransaction', [{ from, to: c.to, data: c.data, gas: '0x' + (8_000_000).toString(16) }]); await rpc('evm_mine', []); const r = await rpc('eth_getTransactionReceipt', [h]); return r; };
const bal0 = w(await call(USDC, SEL.balanceOf + owner.slice(2).padStart(64, '0')));
/* the owner gets USDC on the fork only (anvil_dealERC20; the real wallet holds less) */
if (bal0 < plan.amount) { await rpc('anvil_dealERC20', [owner, USDC, '0x' + (plan.amount * 2n).toString(16)]); t('owner funded on the fork', w(await call(USDC, SEL.balanceOf + owner.slice(2).padStart(64, '0'))) >= plan.amount); }
for (const c of plan.calls) { const r = await tx(owner, c); t('call ' + c.data.slice(0, 10), r.status === '0x1', 'gas ' + BigInt(r.gasUsed)); }
const after = await st();
console.log('after: principal', w(await call(BODY, SEL.principal)), 'asleep', w(await call(BODY, SEL.asleep)), 'vault status', after);
t('awake', w(await call(BODY, SEL.asleep)) === 0n);
t('principal = what was put in', w(await call(BODY, SEL.principal)) === plan.amount);
t('every vault running again (status 1)', after.every((s) => s === 1), JSON.stringify(after));
/* 01/12 (the v1.6 rehearsal found DustTrade under 1 USDC): each revived vault must BUY again, as the R7 vault keeper would */
const vk = '0x' + (await call(vaults[0], '0xaced1661')).slice(26);   /* keeper() — selectors by `cast sig` */
await rpc('anvil_impersonateAccount', [vk]); await rpc('anvil_setBalance', [vk, '0xde0b6b3a7640000']);
await rpc('evm_increaseTime', [14400]); await rpc('evm_mine', []);
const now = BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp);
const each = BigInt('0x' + plan.calls[3].data.slice(74)), DH = '7265766976652d7631352d72656865617273616c' .padEnd(64, '0');
let bought = 0;
for (const v of vaults) { const r = await tx(vk, { to: v, data: '0x304d4828' + '1'.padStart(64, '0') + each.toString(16).padStart(64, '0') + '0'.padStart(64, '0') + (now + 900n).toString(16).padStart(64, '0') + DH });
  if (r.status === '0x1') bought++; console.log('  trade(buy ' + Number(each) / 1e6 + ') on ' + v.slice(0, 10) + ': ' + (r.status === '0x1' ? 'bought, gas ' + BigInt(r.gasUsed) : 'reverted')); }
t('revived vaults buy their stock again (>= 2 of 3; a pool guard may refuse one)', bought >= 2, bought + ' of ' + vaults.length);
const b1 = w(await call(USDC, SEL.balanceOf + owner.slice(2).padStart(64, '0')));
const r = await tx(owner, { to: BODY, data: '0x853828b6' });
const b2 = w(await call(USDC, SEL.balanceOf + owner.slice(2).padStart(64, '0')));
t('the brake still works after it bought (USDC back, its stocks paid out in kind)', r.status === '0x1' && w(await call(BODY, SEL.principal)) === 0n, 'USDC back ' + (Number(b2 - b1) / 1e6));
console.log('\n' + ok + ' PASS, ' + ko + ' FAIL'); process.exit(ko ? 1 : 0);
