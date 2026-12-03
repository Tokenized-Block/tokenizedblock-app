/* REHEARSAL 2026-12-03, LOCAL base-anvil fork only: the kit of deployer-gasdesk.html on the LIVE tools list, then live v1.9 purses pay their network
 *   fees as the keeper plans it (spore-gasdesk.js), every call through the keeper's own guard (verifierEnvoiSpore).
 *   Run: node rehearsal-gasdesk-fork-20261203.mjs http://127.0.0.1:9645
 *   DOES NOT PROVE: a wallet prompt, the keeper's own signature and round, mainnet prices on the day. */
import { GASDESK_KIT as K } from './gasdesk-kit.js';
import { selecteur, keccak256Hex } from './keccak.js';
import { createSporeGas } from './spore-gas.js';
import { deskStep, deskData, usdcOf } from './spore-gasdesk.js';
import { xpData } from './x402-purse-client.js';
import { spData } from './spore.js';
import { verifierEnvoiSpore } from './spore-keeper.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9645'; let id = 0, ok = 0, ko = 0;
const rpc = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw new Error(r.error.message); return r.result; };
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d !== '' ? '  -- ' + d : '')); };
const low = (x) => String(x).toLowerCase(), pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0'), U = K.args.USDC, KEEPER = K.args.KEEPER, ME = '0x00000000000000000000000000000000000d3a19';
const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']), bal = async (a) => BigInt(await call(U, xpData.balanceOf(a)));
const tx = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, ...(to ? { to } : {}), data, value: '0x0', gas: '0x1e8480' }]); let r = null; for (let i = 0; i < 40 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine'); } return r; };
for (const a of [ME, K.dev, KEEPER]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
const D = K.desk, r1 = await tx(ME, K.deployer, K.createData);
t('1. created under the gas cap', r1.status === '0x1' && BigInt(r1.gasUsed) < BigInt(K.gasCap), Number(r1.gasUsed) + ' gas');
t('   its whole code is the one the page expects', low(await rpc('eth_getCode', [D, 'latest'])) === low(K.runtime));
const add = selecteur('add(address,uint64)') + pad(D) + BigInt(K.maxPerCall).toString(16).padStart(64, '0');
t('2. another wallet cannot add it', await rpc('eth_call', [{ from: ME, to: K.registry, data: add }, 'latest']).then(() => false, () => true));
t('   the DEV wallet adds it', (await tx(K.dev, K.registry, add)).status === '0x1');
const api = await (await fetch('https://tokenizedblock.space/api/spores', { headers: { 'x-ms-monitor': '1' } })).json();
const bodies = []; for (const s of api.spores.filter((x) => low(x.factory) === K.factory && x.purse && x.purse.address)) bodies.push({ address: low(s.address), cash: await bal(s.address), purse: { address: low(s.purse.address) } });
t('the live v1.9 Spores with a purse', bodies.length >= 2, bodies.map((b) => b.address.slice(0, 8) + ' cash ' + b.cash).join(', '));
const spores = new Set(api.spores.map((s) => low(s.address))), now = async () => Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
let disk = null; const ledger = createSporeGas({ read: () => disk, write: (x) => { disk = JSON.parse(JSON.stringify(x)); } });
for (const b of bodies) ledger.spend({ body: b.address, family: 'f', kind: 'grow', wei: 10n ** 14n, bill: true });
const pause = new Map(), step = async () => { for (const b of bodies) b.cash = await bal(b.address); const block = Number(BigInt(await rpc('eth_blockNumber')));
  return deskStep({ desk: D, keeper: KEEPER, ledger, bodies, call, logs: (f) => rpc('eth_getLogs', [f]), receipt: (h) => rpc('eth_getTransactionReceipt', [h]), nowS: await now(), nonce: '0x' + (++id).toString(16).padStart(64, '7'), block, pause, spores }); };
t('before 7 days: nothing is asked', (await step()) === null);
await rpc('evm_increaseTime', [7 * 86400 + 60]); await rpc('evm_mine');
const bornes = { gasMaxParTx: 8000000, maxFeeWei: 10n ** 12n };
async function go(s) {
  const pb = new Map(bodies.map((b) => [b.address, { purse: b.purse.address, balance: 0n, fundCap: 10n ** 9n, budgetLeft: 0n }])); let to = D, data, prevu = s;
  if (s.kind === 'fundPurse') { to = s.body; data = spData.fundPurse(s.amount); } else if (s.kind === 'convert') data = deskData.convert(); else if (s.kind === 'collect') data = deskData.collect(s.purse, s.value, s.validBefore, s.nonce);
  else { to = s.purse; data = xpData.approvePayment(D, s.value, s.validBefore, s.nonce); prevu = { ...s, to: D }; ledger.payment({ body: s.body, purse: s.purse, value: String(s.value), validBefore: s.validBefore, nonce: s.nonce, block: s.block, wei: String(s.wei) }); }
  verifierEnvoiSpore({ to, data, value: 0n, chainId: 8453, gas: 600000n, maxFeePerGas: 1n }, { spores, factory: K.factory, chainId: 8453, bornes, prevu, desk: D, purses: { byBody: pb, x402: new Map([[s.body, { purse: s.purse, payees: new Set([D]), serviceLeft: s.left }]]) } });
  return tx(KEEPER, to, data);
}
let paid = 0n; const seen = [];
for (let i = 0; i < 24; i++) { const s = await step(); if (!s) { if (ledger.payment()) continue; const again = await step(); if (!again) break; continue; } const r = await go(s); seen.push(s.kind + (r.status === '0x1' ? '' : ' REVERTED')); if (s.kind === 'collect' && r.status === '0x1') paid += s.value; if (r.status !== '0x1') break; }
t('every planned call passed the guard and went through', seen.length > 0 && seen.every((x) => !/REVERTED/.test(x)), seen.join(', '));
t('the desk holds exactly what was taken', paid > 0n && (await bal(D)) === paid, String(paid));
const left = bodies.reduce((s, b) => s + ledger.owed(b.address), 0n), all = BigInt(bodies.length) * 10n ** 14n;
t('what is owed went down by what was paid', left < all && ledger.payment() === null, 'owed ' + all + ' -> ' + left + ' wei');
const sq = BigInt((await call(K.args.POOL, selecteur('slot0()'))).slice(0, 66)), worth = usdcOf(all - left, sq), gap = worth > paid ? worth - paid : paid - worth;
t('at the price of the pool', gap < 100n, paid + ' USDC units for ' + worth);
/* the keeper gets its gas: 1 USDC in the desk */
{ await rpc('anvil_setStorageAt', [U, keccak256Hex(Buffer.from(pad(D) + pad('0x9'), 'hex')), '0x' + pad('0xf4240')]);   /* USDC balances: slot 9; proved by the balance read next */
  t('1 USDC in the desk', (await bal(D)) === 1000000n);
  const s = await step(), k = BigInt(await rpc('eth_getBalance', [KEEPER, 'latest'])), r = s && s.kind === 'convert' ? await go(s) : { status: s && s.kind };
  /* 7 days later on a still fork the pool has no newer trade: its average is its price */
  const d = BigInt(await rpc('eth_getBalance', [KEEPER, 'latest'])) - k; t('converted: the keeper got ETH for it', r.status === '0x1' && d > 0n && (await bal(D)) === 0n, r.status + ' +' + d + ' wei net of its own gas'); }
t('the DEV wallet removes it at once', (await tx(K.dev, K.registry, selecteur('remove(address)') + pad(D))).status === '0x1' && (await step()) === null);
console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
