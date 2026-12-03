/* REHEARSAL 2026-12-03, LOCAL base-anvil fork only: STRANGERS hatch on the live v1.9 factory (15 USDC each), the real spore-keeper.js and the real
 *   gas ledger (spore-gas.js) look after them with the keeper's real ETH balance. Then Start, a second Spore, the brake, and a keeper restart.
 *   Only change to the chain: the KEEPER immutable of the factory is swapped for a throwaway key that exists only on this fork.
 *   Run: node rehearsal-stranger-family-fork-20261203.mjs http://127.0.0.1:9645 [strangers=6]
 *   DOES NOT PROVE: a wallet prompt, the live server's node budget, the x402 tools, days of life, a birth. */
import { randomBytes } from 'node:crypto';
import { creerKeeperSpore } from './spore-keeper.js';
import { createSporeGas } from './spore-gas.js';
import { adresseDe } from './signeur-secp256k1.js';
import { keccak256Hex } from './keccak.js';
import { spData, SP_SEL } from './spore.js';
import { startSpore } from './spore-setup.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9645', N = Number(process.argv[3] || 6), USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
let id = 0, ok = 0, ko = 0;
const rpc = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code, data: r.error.data }); return r.result; };
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d !== '' ? '  -- ' + d : '')); return c; };
const low = (x) => String(x).toLowerCase(), pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0'), hx = (n) => '0x' + BigInt(n).toString(16), f6 = (x) => (Number(x) / 1e6).toFixed(4);
const bal = async (who) => BigInt(await rpc('eth_call', [{ to: USDC, data: SP_SEL.balanceOf + pad(who) }, 'latest']));
const tx = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, to, data, value: '0x0', gas: hx(12000000) }]); let r = null; for (let i = 0; i < 40 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine', []); } return { h, r }; };

const api = await (await fetch('https://tokenizedblock.space/api/spores', { headers: { 'x-ms-monitor': '1' } })).json(), FAC = low(api.v19Factory), OLD = low(await rpc('eth_call', [{ to: FAC, data: SP_SEL.KEEPER }, 'latest'])).slice(-40);   /* the live key, or the one of an earlier run on this fork */
t('the page hatches on the v1.9 factory', low(api.factory) === FAC, FAC);
const KEY = '0x' + randomBytes(32).toString('hex'), KADR = low(adresseDe(KEY)), code = await rpc('eth_getCode', [FAC, 'latest']), occ = code.split(OLD).length - 1;
await rpc('anvil_setCode', [FAC, code.split(OLD).join(KADR.slice(2))]); t('KEEPER swapped on the fork', occ > 0 && low(await rpc('eth_call', [{ to: FAC, data: SP_SEL.KEEPER }, 'latest'])).slice(-40) === KADR.slice(2), occ + ' occurrences');
const real = BigInt(await rpc('eth_getBalance', [api.keeper, 'latest'])); await rpc('anvil_setBalance', [KADR, hx(real)]); console.log('  keeper ETH, as live: ' + Number(real) / 1e18);

const FROM = Number(await rpc('eth_blockNumber')) + 1, people = [];
async function hatch(o, amt = 15000000n) { const a = await tx(o, USDC, spData.approve(FAC, amt)), b = await tx(o, FAC, spData.hatchAmount(amt)), l = b.r && b.r.logs.find((x) => low(x.address) === FAC && x.topics.length === 2); return a.r.status === '0x1' && b.r.status === '0x1' && l ? '0x' + low(l.data).slice(26, 66) : null; }
for (let i = 0; i < N; i++) {
  const o = '0x' + randomBytes(20).toString('hex'); await rpc('anvil_impersonateAccount', [o]); await rpc('anvil_setBalance', [o, hx(10n ** 17n)]);
  await rpc('anvil_setStorageAt', [USDC, keccak256Hex(new Uint8Array(Buffer.from(pad(o) + '9'.padStart(64, '0'), 'hex'))), '0x' + pad(hx(40000000n))]);
  const bal0 = await bal(o), b = await hatch(o); people.push({ o, body: b }); t('stranger ' + (i + 1) + ' hatched', !!b && bal0 === 40000000n, b || 'balance ' + bal0);
}
await rpc('anvil_mine', [hx(3)]);
/* the fork forgets the live base fee: it is put back before every round, so the gas limits are met as they are live */
const LIVEFEE = BigInt((await (await fetch('https://mainnet.base.org', { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBlockByNumber', params: ['latest', false] }) })).json()).result.baseFeePerGas);
console.log('  live base fee ' + LIVEFEE + ' wei');
let nowMs = 0; const clock = async () => { const b = await rpc('eth_getBlockByNumber', ['latest', false]); nowMs = Number(BigInt(b.timestamp)) * 1000; };
await clock(); let disk = null;
const gaz = createSporeGas({ read: () => disk, write: (x) => { disk = JSON.parse(JSON.stringify(x)); }, now: () => nowMs });
const mk = (extra = {}) => creerKeeperSpore({ gaz, cle: KEY, factory: FAC, factoryBlock: FROM, usdc: USDC, keeperAttendu: KADR, chaine: 8453, rpc, genes: 'shadow', minTrade: 500000n, journal: (x) => { if (process.env.LOG) console.log('    ' + String(x).slice(0, 220)); }, maintenant: () => nowMs, ...extra });
let k = mk();
const row = (a) => (k.corps() || []).find((c) => low(c.address) === low(a)) || null;
async function rounds(n, stop = () => false) { let i = 0; for (; i < n && !stop(); i++) { await rpc('anvil_setNextBlockBaseFeePerGas', [hx(LIVEFEE)]); await rpc('anvil_mine', [hx(1)]); await clock(); await k.tour(); } await rpc('anvil_mine', [hx(1)]); await k.tour(); return i; }
const whole = (c) => c && c.revealed && Number(c.grown) >= (c.picks || []).length && (c.picks || []).length > 0;
const n1 = await rounds(120, () => people.every((p) => whole(row(p.body))));
const done = people.filter((p) => whole(row(p.body))), shown = people.filter((p) => row(p.body)), eyes = people.filter((p) => (row(p.body) || {}).revealed);
console.log('  after ' + n1 + ' rounds: ' + shown.length + ' seen, ' + eyes.length + ' revealed, ' + done.length + ' with all their vaults, of ' + N);
for (const p of people) { const c = row(p.body) || {}; console.log('   ' + p.body.slice(0, 10) + ' revealed ' + c.revealed + ', vaults ' + c.grown + '/' + (c.picks || []).length + ', purse ' + !!c.purse + (c.gasWait ? ', waits: ' + JSON.stringify(c.gasWait).slice(0, 200) : '')); }
t('every stranger is seen and revealed', eyes.length === N); t('every stranger has all the vaults', done.length === N, done.length + '/' + N);
console.log('  gas used: ' + Number(real - BigInt(await rpc('eth_getBalance', [KADR, 'latest']))) / 1e18 + ' ETH (L2 part only)');
const p = done[0]; if (p) {
  const eth = async (m, a) => { if (m === 'wallet_sendCalls') throw Object.assign(new Error('no'), { code: 4200 }); if (m === 'eth_sendTransaction') return (await tx(p.o, a[0].to, a[0].data)).h; return rpc(m, a); };
  let r = null, e = null; try { r = await startSpore({ eth, owner: p.o, sp: row(p.body), soloAvailable: true, sleep: async () => {} }); } catch (x) { e = x; }
  t('Start', !!r, r ? r.steps.join(' + ') : e && e.message);
  const s2 = await hatch(p.o); t('a second Spore of the same person', !!s2, s2 || '');
  await rounds(40, () => whole(row(s2))); t('it is revealed with its vaults', whole(row(s2)), JSON.stringify((row(s2) || {}).gasWait || null));
  console.log('  last: ' + JSON.stringify(k.etat().compteurs).slice(0, 400)); console.log('  moves: ' + JSON.stringify((k.etat().historique || []).reduce((m, x) => { m[x.kind] = (m[x.kind] || 0) + 1; return m; }, {})));
  const u0 = await bal(p.o), b = await tx(p.o, p.body, spData.withdrawAll()); t('the brake: one call', b.r.status === '0x1', f6((await bal(p.o)) - u0) + ' USDC back');
  t('a stranger cannot pull it', (await tx(people[1].o, s2, spData.withdrawAll())).r.status !== '0x1');
}
console.log('  starter credit used today ' + Number(disk.freeDay) / 1e18 + ' ETH, of ' + JSON.stringify(Object.values(disk.free).map((x) => Number(x) / 1e18)));
const noLogs = async (m, x) => { if (m === 'eth_getLogs') throw new Error('archive node daily budget reached'); return rpc(m, x); }, seenBy = (kk) => people.filter((q) => kk.corps().some((c) => low(c.address) === q.body)).length;
for (const factoryList of [false, true]) { const k2 = mk({ rpc: noLogs, factoryList }); for (let i = 0; i < 6; i++) { await clock(); await k2.tour(); } t('a restart while the old logs are refused, factory list ' + (factoryList ? 'read: every family seen' : 'not read (as before): none seen'), seenBy(k2) === (factoryList ? N : 0), seenBy(k2) + '/' + N); k2.arreter(); }
k.arreter && k.arreter(); console.log('  errors: ' + JSON.stringify((k.etat().erreurs || []).map((x) => x.t)).slice(0, 700)); console.log('  refusals: ' + JSON.stringify(k.etat().derniersRefus || []).slice(0, 600));
console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
