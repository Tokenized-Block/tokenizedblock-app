/* REHEARSAL 2026-12-01 (Phil: "Upgrade needs only gas"): the Upgrade of Phil's REAL living v1.5 Spore 2 to a v1.6 factory, on a LOCAL
 *   Base fork (base-anvil), NEVER mainnet. Nothing is signed: the owner 0x2644…bc80 is impersonated by anvil on the fork only.
 *   1. A fresh v1.6 stack from the kit (spore-factory-kit.js = forge-spore 566f43d: migrate from 3 USDC, no fee): chunk 1, chunk 2, the
 *      factory with the LIVE v1.5 factory's config (configV15), then linkOldFactory(live v1.5 factory 0x64ce…4ef4) by its LINKER.
 *      (The LIVE v1.6 factory 0xd16e…cce2 still refuses under 10 USDC: not used.)
 *   2. The page's own path: oldIndexOf, readUpgradeSales (fork node: balances, routes, quotes with stateOverride), planUpgrade.
 *   3. The EXACT calls planUpgrade returns, in order, from the owner (one transaction each: anvil has no wallet batch).
 *   Checks: the new v1.6 Spore holds the USDC (= plan.amount) with principal = amount; its DNA = the old one; the owner's USDC did not go
 *   down (gas only: only ETH paid); the stocks that came back were all sold (owner's stock balances back to where they were); the old
 *   Spore braked (principal 0) and migrated(old) = true.
 *   Run: base-anvil --fork-url https://mainnet.base.org --port 9617 --gas-limit 300000000 ; node rehearsal-spore-upgrade-fork-20261201.mjs http://127.0.0.1:9617
 *   NE PROUVE PAS: a wallet showing / executing this as ONE atomic batch (EIP-5792; here 7 separate transactions); mainnet prices at the
 *   moment Phil signs (the quotes are of the fork block); the purse maker link (step 4 of the kit, not needed by migrate); the v1.6
 *   keeper then running the new Spore.
 * 2026-12-01 (Phil's wallet is a plain EOA: the atomic batch was refused): MODE `seq` (3rd argument) runs the STEP-BY-STEP Upgrade
 *   instead, through the page's own upgradeFlow + upgradeStepByStep, with a wallet that answers wallet_sendCalls "not supported" (4200)
 *   and signs one eth_sendTransaction at a time (the owner impersonated on the fork only), against the LIVE v1.6 factory 0x18b4…d190
 *   (already linked to the v1.5 factory). Before: the owner's wallet is given a pre-existing balance of one of the Spore's stocks (moved
 *   from its pool on the fork) that must NOT be sold. The first swap is refused by the wallet (a stop halfway): the Spore is braked, the
 *   record says 'sell'; Upgrade again on the braked Spore goes on with only the recorded deltas.
 *   Run: node rehearsal-spore-upgrade-fork-20261201.mjs http://127.0.0.1:<port> seq
 *   NE PROUVE PAS: a real wallet's prompts (here a scripted wallet over anvil), mainnet prices when Phil signs, localStorage itself
 *   (a Map stands in), the public Base node lagging the wallet's node (here one fork node answers both). */
import { SPORE_FACTORY_KIT as K } from './spore-factory-kit.js';
import { configV15, donneesFactory } from './spore-v16-checks.js';
import { planUpgrade, oldIndexOf, readUpgradeSales, sendPlan, upgradeStepByStep, upgradeStore, pendingUpgrade, UPGRADE_KEY } from './spore-setup.js';
import { upgradeFlow } from './spore-look.js';
import { selecteur } from './keccak.js';
const MODE = process.argv[3] || 'atomic';
const LIVE16 = '0x18b4bc6f721e5bb1656364885120bc1938f1d190';

const RPC = process.argv[2] || 'http://127.0.0.1:9617';
const OLD = '0xffc76ab0dcebcae60f7428923809cb73e367ffe7';
const OWNER = '0x264496cc303f8dbe49a241ea84cd42be8392bc80';
const F15 = '0x64cef0ef5a500439ac59d99a04d14dbbc9db4ef4';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
let id = 0;
const rpc = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) { const e = new Error(r.error.message || JSON.stringify(r.error)); e.data = r.error.data; throw e; } return r.result; };
const req = ({ method, params }) => rpc(method, params);
const pad = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
const W = async (to, sig, arg = '') => BigInt((await call(to, selecteur(sig) + arg)).slice(0, 66));
const A = async (to, sig, arg = '') => '0x' + (await call(to, selecteur(sig) + arg)).slice(26, 66);
const bal = (t, who) => W(t, 'balanceOf(address)', pad(who));
const f6 = (x) => (Number(x) / 1e6).toFixed(6);
let ok = 0, ko = 0;
const t = (n, c, d = '') => { if (c) { ok++; console.log('  PASS ' + n + (d ? '  -- ' + d : '')); } else { ko++; console.log('  FAIL ' + n + (d ? '  -- ' + d : '')); } };
const send = async (from, c, label) => {
  const h = await rpc('eth_sendTransaction', [{ from, to: c.to || undefined, data: c.data, value: '0x0', gas: '0x' + (12_000_000).toString(16) }]);
  let r = null; for (let i = 0; i < 50 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) { await rpc('evm_mine', []); } }
  console.log('  tx ' + (r && r.status === '0x1' ? 'status 1' : 'status 0') + '  gas ' + String(r ? BigInt(r.gasUsed) : '-').padStart(8) + '  ' + label);
  return r;
};

const chainId = Number(await rpc('eth_chainId'));
const block = Number(await rpc('eth_blockNumber'));
const code0 = await rpc('eth_getCode', [OLD, 'latest']);
if (chainId !== 8453 || code0.length <= 2) { console.log('not a Base fork with the Spore: refused'); process.exit(2); }
/* never mainnet: a fork answers anvil_* ; the public node does not */
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
console.log('fork', RPC, 'chain', chainId, 'block', block, 'mode', MODE);

if (MODE === 'seq') {
  const F16 = LIVE16;
  t('the LIVE v1.6 factory is there and linked to the live v1.5 factory; this Spore not moved yet', (await rpc('eth_getCode', [F16, 'latest'])).length > 2
    && (await A(F16, 'oldFactory()')) === F15 && (await W(F16, 'migrated(address)', pad(OLD))) === 0n, 'oldCount ' + await W(F16, 'oldCount()'));
  const dnaOld = await call(OLD, selecteur('dna()')), principal0 = await W(OLD, 'principal()');
  t('the old Spore is Phil\'s, living (principal > 0), one owner', (await A(OLD, 'owners(uint256)', pad(0))) === OWNER && principal0 > 0n, 'principal ' + f6(principal0));
  const pre = await readUpgradeSales({ rpc, sp: { address: OLD }, owner: OWNER });
  console.log('  read before: USDC in the Spore ' + f6(pre.back) + ', stocks ' + pre.tokens.length + ', sales ' + pre.sales.length + ', in kind ' + pre.kind.length);
  for (const q of pre.sales) console.log('  will sell ' + q.token + ' units ' + q.units + ' via ' + q.venue + ' pool ' + q.pool + ' quote ' + f6(q.quoted));
  for (const k of pre.kind) console.log('  IN KIND ' + k.token + ' units ' + k.units + ': ' + k.why);
  if (!pre.sales.length) { t('at least one stock to sell (else the deltas proof is empty)', false); console.log('\n' + ok + ' PASS, ' + ko + ' FAIL'); process.exit(1); }
  /* a pre-existing balance of the first sold stock in the owner's wallet (taken from its pool, on the fork only): it must NOT be sold */
  const T = pre.sales[0].token, POOL = pre.sales[0].pool, GIFT = pre.sales[0].units / 2n + 1n;
  await rpc('anvil_impersonateAccount', [POOL]); await rpc('anvil_setBalance', [POOL, '0xde0b6b3a7640000']);
  const g = await send(POOL, { to: T, data: selecteur('transfer(address,uint256)') + pad(OWNER) + GIFT.toString(16).padStart(64, '0') }, 'fork setup: ' + GIFT + ' units of ' + T + ' to the owner (pre-existing, not the Spore\'s)');
  await rpc('anvil_impersonateAccount', [OWNER]); await rpc('anvil_setBalance', [OWNER, '0xde0b6b3a7640000']);
  const usdc0 = await bal(USDC, OWNER), eth0 = BigInt(await rpc('eth_getBalance', [OWNER, 'latest']));
  const st0 = {}; for (const tk of pre.tokens) st0[tk] = await bal(tk, OWNER);
  t('the owner holds a pre-existing balance of ' + T, g.status === '0x1' && st0[T] >= GIFT, 'owner ' + st0[T] + ' units, USDC ' + f6(usdc0));
  /* the wallet: no batch (4200), one transaction at a time; the 3rd send (the first swap) refused by the user once */
  const sent = []; let refuseAt = 3, nSend = 0;
  const eth = async (m, p) => {
    if (m === 'wallet_sendCalls') { const e = new Error('Method not supported'); e.code = 4200; throw e; }
    if (m === 'eth_sendTransaction') { nSend++;
      if (nSend === refuseAt) { refuseAt = -1; const e = new Error('User rejected the request.'); e.code = 4001; throw e; }
      const h = await rpc('eth_sendTransaction', [{ ...p[0], from: OWNER, gas: '0x' + (12_000_000).toString(16) }]);
      let r = null; for (let i = 0; i < 20 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine', []); }
      sent.push({ to: p[0].to, sel: p[0].data.slice(0, 10), status: r && r.status, gas: r ? BigInt(r.gasUsed) : 0n });
      console.log('  tx ' + (r && r.status === '0x1' ? 'status 1' : 'status 0') + '  gas ' + String(r ? BigInt(r.gasUsed) : '-').padStart(8) + '  ' + p[0].to + ' ' + p[0].data.slice(0, 10));
      return h; }
    return rpc(m, p);
  };
  const m = new Map(), store = upgradeStore({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
  const readSales = (o) => readUpgradeSales({ ...o, rpc });
  const stepByStep = (o) => upgradeStepByStep({ ...o, read: rpc, store, sleep: async () => {} });
  const pendingOf = (s, o) => pendingUpgrade(store, s, o);
  const said = [];
  const flow = (sp) => upgradeFlow({ eth, owner: OWNER, sp, text: '', v16Factory: F16, factory: F15, onBase: async () => true, planUpgrade, oldIndexOf, sendPlan, readSales, stepByStep, pendingOf, say: (x) => { said.push(x); console.log('  say: ' + x); } });
  const sp = { address: OLD, owners: [OWNER], revealed: true, dna: dnaOld, principal: String(principal0), cash: '0', vaults: [] };
  let e1 = null; try { await flow(sp); } catch (e) { e1 = e; }
  const rec = pendingOf({ address: OLD }, OWNER), mid = await bal(T, OWNER);
  t('first press: stopped at the first swap (refused in the wallet), says the stock stays in the wallet', !!e1 && /did not go through/.test(e1.message) && /stays in your wallet/.test(e1.message), e1 && e1.message);
  t('after the stop: the Spore is braked (principal 0), not migrated; the record is at "sell" with the brake\'s deltas', (await W(OLD, 'principal()')) === 0n && (await W(F16, 'migrated(address)', pad(OLD))) === 0n
    && !!rec && rec.step === 'sell', rec ? 'deltas USDC ' + f6(BigInt(rec.deltas.usdc)) + ', ' + Object.entries(rec.deltas.stocks).map(([k, v]) => k.slice(0, 8) + ' ' + v).join(', ') : 'no record');
  t('the delta of ' + T.slice(0, 8) + ' is what the brake returned (= the units read in the Spore), not the wallet total', !!rec && BigInt(rec.deltas.stocks[T]) === pre.sales[0].units && mid === st0[T] + pre.sales[0].units,
    'delta ' + (rec && rec.deltas.stocks[T]) + ', read in the Spore ' + pre.sales[0].units + ', wallet now ' + mid);
  t('the first line said how many signatures and that a stop is safe', said.some((x) => /one step at a time: \d+ signatures\. Stopping halfway is safe/.test(x)));
  /* second press, on the BRAKED Spore: it goes on from the record */
  const n0 = await W(F16, 'sporeCount()');
  let r2 = null, e2 = null; try { r2 = await flow({ ...sp, principal: '0' }); } catch (e) { e2 = e; }
  t('second press on the braked Spore: goes on and moves it, step by step', !!r2 && r2.stepByStep === true && r2.braked === true, e2 ? e2.message : 'amount ' + f6(r2.amount) + ', sold ' + r2.sold + ', in kind ' + r2.inKind);
  if (!r2) { console.log('\n' + ok + ' PASS, ' + ko + ' FAIL'); process.exit(1); }
  const n1 = await W(F16, 'sporeCount()'), NEW = await A(F16, 'spores(uint256)', pad(n1 - 1n));
  const usdc1 = await bal(USDC, OWNER), eth1 = BigInt(await rpc('eth_getBalance', [OWNER, 'latest']));
  t('one new Spore on the LIVE v1.6 factory, holding the amount (balance and principal)', n1 === n0 + 1n && (await bal(USDC, NEW)) === r2.amount && (await W(NEW, 'principal()')) === r2.amount, NEW + ' USDC ' + f6(await bal(USDC, NEW)));
  t('the amount = the brake\'s USDC delta + the USDC measured from the sales', r2.amount === BigInt(rec.deltas.usdc) + Object.values(r2.done).reduce((a, x) => a + BigInt(x.received), 0n),
    'delta ' + f6(BigInt(rec.deltas.usdc)) + ' + sales ' + Object.values(r2.done).map((x) => f6(BigInt(x.received))).join(' + '));
  t('the owner\'s USDC is exactly where it was (all that came back went into the new Spore; nothing added)', usdc1 === usdc0, 'before ' + f6(usdc0) + ', after ' + f6(usdc1));
  let same = true; for (const tk of pre.tokens) { const b = await bal(tk, OWNER); if (b !== st0[tk]) same = false; console.log('  ' + tk + ' owner before ' + st0[tk] + ', after ' + b); }
  t('every stock balance of the owner is back to before: the pre-existing ' + GIFT + ' units of ' + T.slice(0, 8) + ' were NOT sold', same && (await bal(T, OWNER)) === st0[T]);
  t('only gas in ETH', eth0 - eth1 > 0n && eth0 - eth1 < 10n ** 16n, (Number(eth0 - eth1) / 1e18).toFixed(8) + ' ETH');
  t('every transaction sent succeeded (status 1); count = 1 brake + 2 per sale + 1 approve again after the refusal + 2 move', sent.every((x) => x.status === '0x1') && sent.length === 1 + 2 * pre.sales.length + 1 + 2,
    sent.length + ' tx, gas ' + sent.reduce((a, x) => a + x.gas, 0n));
  t('the old Spore marked migrated; the record cleared', (await W(F16, 'migrated(address)', pad(OLD))) === 1n && !m.has(UPGRADE_KEY(OLD)));
  const KEEPER = await A(F16, 'KEEPER()');
  await rpc('anvil_impersonateAccount', [KEEPER]); await rpc('anvil_setBalance', [KEEPER, '0xde0b6b3a7640000']); await rpc('evm_mine', []);
  const rv = await send(KEEPER, { to: NEW, data: selecteur('reveal()') }, 'keeper: reveal() of the new Spore');
  t('after reveal(), its DNA = the old Spore\'s DNA', rv.status === '0x1' && (await call(NEW, selecteur('dna()'))) === dnaOld);
  console.log('\n' + ok + ' PASS, ' + ko + ' FAIL');
  process.exit(ko ? 1 : 0);
}

/* ---- 1. a fresh v1.6 stack (kit 566f43d), linked to the live v1.5 factory ---- */
const [DEPLOYER] = (await rpc('eth_accounts')).map((x) => x.toLowerCase());
const cfg = await configV15(req, F15, K);
const c1 = await send(DEPLOYER, { data: K.chunk1.initcode }, 'kit step 1a: body chunk 1');
const c2 = await send(DEPLOYER, { data: K.chunk2.initcode }, 'kit step 1b: body chunk 2');
const fr = await send(DEPLOYER, { data: donneesFactory(K, cfg, c1.contractAddress, c2.contractAddress) }, 'kit step 1c: SporeFactory v1.6 (566f43d), live v1.5 config');
const F16 = fr.contractAddress.toLowerCase();
await send(DEPLOYER, { to: F16, data: selecteur('linkOldFactory(address)') + pad(F15) }, 'linkOldFactory(live v1.5 factory) by its LINKER');
t('v1.6 factory deployed and linked to the live v1.5 factory', c1.status === '0x1' && c2.status === '0x1' && fr.status === '0x1' && (await A(F16, 'oldFactory()')) === F15, 'factory ' + F16 + ', oldCount ' + await W(F16, 'oldCount()'));

/* ---- 2. the page's own path ---- */
const owners0 = await A(OLD, 'owners(uint256)', pad(0)), dnaOld = await call(OLD, selecteur('dna()'));
const principal0 = await W(OLD, 'principal()');
t('the old Spore is Phil\'s, living (principal > 0), one owner', owners0 === OWNER && principal0 > 0n && (await A(OLD, 'owners(uint256)', pad(1))) === '0x' + '0'.repeat(40), 'principal ' + f6(principal0));
const found = await oldIndexOf({ eth: rpc, v16Factory: F16, oldFactory: F15, old: OLD });
t('oldIndexOf on the fork', found.index !== null, 'index ' + found.index);
const now = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
const sales = await readUpgradeSales({ rpc, sp: { address: OLD }, owner: OWNER, now });
console.log('  USDC back (read): ' + f6(sales.back));
for (const q of sales.sales) console.log('  sell ' + q.token + ' units ' + q.units + ' via ' + q.venue + ' router ' + q.router + ' pool ' + q.pool + ' ts ' + q.tickSpacing + ' quote ' + f6(q.quoted) + ' min ' + f6(q.minOut));
for (const k of sales.kind) console.log('  IN KIND ' + k.token + ' units ' + k.units + ': ' + k.why);
const sp = { address: OLD, owners: [OWNER], revealed: true, dna: dnaOld, principal: String(principal0), cash: '0', vaults: [] };
const plan = planUpgrade(sp, { v16Factory: F16, index: found.index, sales });
t('planUpgrade with the sales', plan.ok, plan.ok ? plan.calls.length + ' calls, amount ' + f6(plan.amount) + ' = back ' + f6(plan.back) + ' + guaranteed ' + f6(plan.guaranteed) : plan.why);
if (!plan.ok) { console.log('\n' + ok + ' PASS, ' + ko + ' FAIL'); process.exit(1); }

/* ---- 3. the exact calls, from the owner (impersonated on the fork only) ---- */
await rpc('anvil_impersonateAccount', [OWNER]);
await rpc('anvil_setBalance', [OWNER, '0xde0b6b3a7640000']);
const tokens = [...sales.sales.map((q) => q.token), ...sales.kind.map((k) => k.token)];
const usdc0 = await bal(USDC, OWNER), eth0 = BigInt(await rpc('eth_getBalance', [OWNER, 'latest']));
const st0 = {}; for (const tk of tokens) st0[tk] = await bal(tk, OWNER);
console.log('  owner before: USDC ' + f6(usdc0) + ', ETH ' + Number(eth0) / 1e18);
const n0 = await W(F16, 'sporeCount()');
let allOk = true, gas = 0n;
for (const [k, c] of plan.calls.entries()) { const r = await send(OWNER, c, 'call ' + (k + 1) + '/' + plan.calls.length + ' to ' + c.to + ' ' + c.data.slice(0, 10)); allOk = allOk && r.status === '0x1'; gas += BigInt(r.gasUsed); }
t('every call of the plan succeeds, in order', allOk, 'gas total ' + gas);

const n1 = await W(F16, 'sporeCount()');
const NEW = await A(F16, 'spores(uint256)', pad(n1 - 1n));
const usdc1 = await bal(USDC, OWNER), eth1 = BigInt(await rpc('eth_getBalance', [OWNER, 'latest']));
t('one new Spore on the v1.6 factory', n1 === n0 + 1n, NEW);
t('the new v1.6 Spore holds the USDC: balance and principal = plan.amount', (await bal(USDC, NEW)) === plan.amount && (await W(NEW, 'principal()')) === plan.amount, 'USDC ' + f6(await bal(USDC, NEW)) + ', principal ' + f6(await W(NEW, 'principal()')));
/* the DNA is applied at reveal() (the factory presets it; the keeper reveals as for any hatch): played here by the factory's KEEPER */
t('before reveal its dna() is 0 (preset, not yet applied)', BigInt(await call(NEW, selecteur('dna()'))) === 0n);
const KEEPER = await A(F16, 'KEEPER()');
await rpc('anvil_impersonateAccount', [KEEPER]); await rpc('anvil_setBalance', [KEEPER, '0xde0b6b3a7640000']);
await rpc('evm_mine', []);
const rv = await send(KEEPER, { to: NEW, data: selecteur('reveal()') }, 'keeper: reveal() of the new Spore');
t('after reveal(), its DNA = the old Spore\'s DNA', rv.status === '0x1' && (await call(NEW, selecteur('dna()'))) === dnaOld, dnaOld);
t('its owner is Phil', (await A(NEW, 'owners(uint256)', pad(0))) === OWNER);
t('the owner\'s USDC did not go down (no USDC added; the sales\' surplus over their minimums stays in the wallet)', usdc1 >= usdc0, 'before ' + f6(usdc0) + ', after ' + f6(usdc1) + ', + ' + f6(usdc1 - usdc0));
t('only gas was paid in ETH', eth0 - eth1 > 0n && eth0 - eth1 < 10n ** 16n, (Number(eth0 - eth1) / 1e18).toFixed(8) + ' ETH');
let allSold = true; for (const q of sales.sales) { const b = await bal(q.token, OWNER); if (b !== st0[q.token]) allSold = false; console.log('  ' + q.token + ' owner before ' + st0[q.token] + ', after ' + b); }
t('every stock that came back was sold (owner\'s stock balances unchanged)', allSold);
t('the old Spore braked (principal 0) and marked migrated', (await W(OLD, 'principal()')) === 0n && (await W(F16, 'migrated(address)', pad(OLD))) === 1n);
let left = 0n; for (const tk of tokens) left += await bal(tk, OLD);
t('nothing of those stocks left in the old body', left === 0n);
/* a negative: the same Upgrade again is refused by the factory (already migrated) */
try { await rpc('eth_call', [{ from: OWNER, to: F16, data: plan.calls[plan.calls.length - 1].data }, 'latest']); t('a second migrate of the same Spore is refused', false); }
catch (e) { t('a second migrate of the same Spore is refused', /revert/i.test(String(e.message)), String(e.message).slice(0, 80)); }
console.log('\n' + ok + ' PASS, ' + ko + ' FAIL');
process.exit(ko ? 1 : 0);
