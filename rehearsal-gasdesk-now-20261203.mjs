/* REHEARSAL 2026-12-03, LOCAL base-anvil fork only: the owner allows the desk on each live v1.9 purse (setPayee, as deployer-gasdesk.html step 3) and the
 *   purses pay it AT ONCE, with no 7 days: approval and collect as the keeper plans them, through the keeper's guard.
 *   Run: node rehearsal-gasdesk-now-20261203.mjs http://127.0.0.1:9645   DOES NOT PROVE: a wallet prompt, the keeper's own round. */
import { GASDESK_KIT as K } from './gasdesk-kit.js';
import { selecteur } from './keccak.js';
import { createSporeGas } from './spore-gas.js';
import { deskStep, deskData } from './spore-gasdesk.js';
import { xpData } from './x402-purse-client.js';
import { verifierEnvoiSpore } from './spore-keeper.js';
import { spData } from './spore.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9645'; let id = 0, ok = 0, ko = 0;
const rpc = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw new Error(r.error.message); return r.result; };
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d !== '' ? '  -- ' + d : '')); };
const low = (x) => String(x).toLowerCase(), pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0'), D = K.desk, KEEPER = K.args.KEEPER;
const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']), bal = async (a) => BigInt(await call(K.args.USDC, xpData.balanceOf(a)));
const tx = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, to, data, value: '0x0', gas: '0x1e8480' }]); let r = null; for (let i = 0; i < 40 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine'); } return r; };
t('the live desk is on this fork', low(await rpc('eth_getCode', [D, 'latest'])) === low(K.runtime));
const api = await (await fetch('https://tokenizedblock.space/api/spores', { headers: { 'x-ms-monitor': '1' } })).json(), spores = new Set(api.spores.map((s) => low(s.address)));
const bodies = []; for (const s of api.spores.filter((x) => low(x.factory) === K.factory && x.purse && x.purse.address)) bodies.push({ address: low(s.address), purse: { address: low(s.purse.address) } });
const owner = low(api.spores.find((s) => low(s.address) === bodies[0].address).owners[0]);
for (const a of [owner, KEEPER]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0xde0b6b3a7640000']); }
let disk = null; const ledger = createSporeGas({ read: () => disk, write: (x) => { disk = JSON.parse(JSON.stringify(x)); } }), pause = new Map();
for (const b of bodies) ledger.spend({ body: b.address, family: 'f', kind: 'grow', wei: 5n * 10n ** 13n, bill: true });
const step = async () => { for (const b of bodies) b.cash = await bal(b.address); const block = Number(BigInt(await rpc('eth_blockNumber')));
  return deskStep({ desk: D, keeper: KEEPER, ledger, bodies, call, logs: (f) => rpc('eth_getLogs', [f]), receipt: (h) => rpc('eth_getTransactionReceipt', [h]), nowS: Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp)), nonce: '0x' + (++id).toString(16).padStart(64, '7'), block, pause, spores }); };
const can = async (p) => BigInt(await call(p, xpData.payable_(D))) === 1n;
t('before: no purse accepts the desk, nothing is asked', !(await Promise.all(bodies.map((b) => can(b.purse.address)))).some(Boolean) && (await step()) === null);
for (const b of bodies) { const r = await tx(owner, b.purse.address, selecteur('setPayee(address,bool)') + pad(D) + pad('0x1')); t('the owner allows it on ' + b.address.slice(0, 8), r.status === '0x1' && await can(b.purse.address), Number(r.gasUsed) + ' gas'); }
const seen = []; let paid = 0n; const bornes = { gasMaxParTx: 8000000, maxFeeWei: 10n ** 12n }, d0 = await bal(D);
for (let i = 0; i < 24; i++) { const s = await step(); if (!s) { if (ledger.payment()) continue; const again = await step(); if (!again) break; continue; }
  const pb = new Map(bodies.map((b) => [b.address, { purse: b.purse.address, balance: 0n, fundCap: 10n ** 9n, budgetLeft: 0n }])); let to = D, data, prevu = s;
  if (s.kind === 'collect') data = deskData.collect(s.purse, s.value, s.validBefore, s.nonce); else if (s.kind === 'fundPurse') { to = s.body; data = spData.fundPurse(s.amount); } else if (s.kind === 'payGas') { to = s.purse; data = xpData.approvePayment(D, s.value, s.validBefore, s.nonce); prevu = { ...s, to: D }; ledger.payment({ desk: D, body: s.body, purse: s.purse, value: String(s.value), validBefore: s.validBefore, nonce: s.nonce, block: s.block, wei: String(s.wei) }); } else break;
  verifierEnvoiSpore({ to, data, value: 0n, chainId: 8453, gas: 600000n, maxFeePerGas: 1n }, { spores, factory: K.factory, chainId: 8453, bornes, prevu, desk: D, purses: { byBody: pb, x402: new Map([[s.body, { purse: s.purse, payees: new Set([D]), serviceLeft: s.left }]]) } });
  const r = await tx(KEEPER, to, data); seen.push(s.kind + ' ' + s.body.slice(0, 8) + (r.status === '0x1' ? '' : ' REVERTED')); if (s.kind === 'collect' && r.status === '0x1') paid += s.value; if (r.status !== '0x1') break; }
t('paid at once, no 7 days', paid > 0n && (await bal(D)) === d0 + paid && !seen.some((x) => /REVERTED/.test(x)), paid + ' USDC units: ' + seen.join(', '));
const off = bodies[1]; await tx(owner, off.purse.address, selecteur('setPayee(address,bool)') + pad(D) + pad('0x0')); t('the owner takes it back: refused again', !(await can(off.purse.address)));
console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
