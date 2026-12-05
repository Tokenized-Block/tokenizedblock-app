/* rehearse-spore-v111-live-hatch-anvil-20261205.mjs -- the FIRST hatch on the LIVE v1.11 factory (the one /api/spores names), played on a
 *   LOCAL base-anvil fork of Base mainnet (default http://127.0.0.1:9577). A test owner gets USDC on the fork only (FiatToken slot 9),
 *   approves, hatches 15 USDC, a stranger reveals; the owner allows bets: V3 admits the body; the keeper (impersonated on the fork) makes
 *   the body bet 0.10 USDC on a V3 market taking bets; the owner brakes and collects. Nothing touches mainnet.
 *   node rehearse-spore-v111-live-hatch-anvil-20261205.mjs [rpc]
 *   DOES NOT PROVE: the hatch page's wallet UI, a live keeper round (its log after the first real hatch does), any return. */
import { selecteur, keccak256Hex } from './keccak.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9577';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', ZERO = '0x' + '0'.repeat(40);
let n = 0, ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const req = async (method, params = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) })).json(); if (r.error) throw new Error(r.error.message || JSON.stringify(r.error)); return r.result; };
if ((await req('eth_chainId')) !== '0x2105') throw new Error('not a Base fork');
const low = (x) => String(x).toLowerCase(), p32 = (v) => BigInt(v).toString(16).padStart(64, '0'), pa = (a) => low(a).slice(2).padStart(64, '0'), hx = (v) => '0x' + BigInt(v).toString(16);
const call = (from, to, data) => req('eth_call', [{ from, to, data }, 'latest']);
const rd = (to, s, args = '') => call(ZERO, to, selecteur(s) + args);
const ad = (w) => low('0x' + w.slice(-40));
const bal = async (a) => BigInt(await rd(USDC, 'balanceOf(address)', pa(a)));
async function tx(label, from, to, data, gas = 6_000_000) {
  const h = await req('eth_sendTransaction', [{ from, to, data, gas: hx(gas) }]);
  let r = null; for (let i = 0; i < 50 && !r; i++) { r = await req('eth_getTransactionReceipt', [h]); if (!r) await new Promise((z) => setTimeout(z, 200)); }
  t(label + ' (status 1, gas ' + BigInt(r.gasUsed) + ')', r && r.status === '0x1', h); return r;
}
const api = await (await fetch('https://tokenizedblock.space/api/spores', { headers: { 'x-ms-monitor': '1' } })).json();
const sante = await (await fetch('https://tokenizedblock.space/sante', { headers: { 'x-ms-monitor': '1' } })).json();
const F = low(api.factory), V3 = low(sante.predictionJeu.jeu);
t('the server hatches on its v1.11 factory ' + F + ', the game it serves is V3 ' + V3, F === low(api.v111Factory) && sante.predictionJeu.version === 'v3');
t('the live factory: GAME() = V3, PREDICT() = 0', ad(await rd(F, 'GAME()')) === V3 && ad(await rd(F, 'PREDICT()')) === ZERO);
const KEEPER = ad(await rd(F, 'KEEPER()')), OWNER = '0x' + '5a'.repeat(20), OTHER = '0x' + '6b'.repeat(20);
for (const a of [OWNER, OTHER, KEEPER]) { await req('anvil_setBalance', [a, hx(10n ** 19n)]); await req('anvil_impersonateAccount', [a]); }
await req('anvil_setStorageAt', [USDC, keccak256Hex(Buffer.from(pa(OWNER) + p32(9), 'hex')), '0x' + p32(100_000_000n)]);
t('test owner holds 100 USDC on the fork', (await bal(OWNER)) === 100_000_000n);
const min = BigInt(await rd(F, 'MIN_DEPOSIT()'));
await tx('approve 15 USDC', OWNER, USDC, selecteur('approve(address,uint256)') + pa(F) + p32(15_000_000n), 200000);
const c0 = BigInt(await rd(F, 'sporeCount()'));
await tx('hatch 15 USDC on the live v1.11 factory (minimum ' + min + ')', OWNER, F, selecteur('hatch(uint256)') + p32(15_000_000n), 8_000_000);
const BODY = ad(await rd(F, 'spores(uint256)', p32(c0)));
t('sporeCount +1, the body is a contract whose GAME() = V3 and PREDICT() = 0', BigInt(await rd(F, 'sporeCount()')) === c0 + 1n && (await req('eth_getCode', [BODY, 'latest'])).length > 2 && ad(await rd(BODY, 'GAME()')) === V3 && ad(await rd(BODY, 'PREDICT()')) === ZERO);
await req('anvil_mine', ['0x3']);
await tx('a stranger reveals the DNA', OTHER, BODY, selecteur('reveal()'), 3_000_000);
t('dna set', BigInt(await rd(BODY, 'dna()')) !== 0n);
await tx('owner allows bets (0.10 / 0.50 USDC)', OWNER, BODY, selecteur('setBetting(uint64,uint64)') + p32(100_000n) + p32(500_000n), 6_000_000);
const ag = (await rd(V3, 'agents(address)', pa(BODY))).slice(2).match(/.{64}/g);
t('V3 admits the body (owner set, vault = betVault(), caps 0.10 / 0.50, not stopped)', BigInt('0x' + ag[0]) !== 0n && ad(ag[1]) === ad(await rd(BODY, 'betVault()')) && BigInt('0x' + ag[2]) === 100_000n && BigInt('0x' + ag[3]) === 500_000n && BigInt('0x' + ag[4]) === 0n);
await tx('owner sends 1 spare USDC (the seed stays reserved)', OWNER, USDC, selecteur('transfer(address,uint256)') + pa(BODY) + p32(1_000_000n), 200000);
let id = null, why = 'none';
for (let i = BigInt(await rd(V3, 'marketCount()')) - 1n; i >= 0n && id === null; i--) { try { await call(KEEPER, BODY, selecteur('bet(uint256,uint8,uint256)') + p32(i) + p32(0n) + p32(100_000n)); id = i; } catch (e) { why = String(e.message).slice(0, 80); } }
if (id !== null) { await tx('keeper: the body bets 0.10 USDC on LIVE V3 market ' + id, KEEPER, BODY, selecteur('bet(uint256,uint8,uint256)') + p32(id) + p32(0n) + p32(100_000n), 2_000_000);
  t('V3 stakeOf(' + id + ', body) = 0.10 USDC YES', BigInt('0x' + (await rd(V3, 'stakeOf(uint256,address)', p32(id) + pa(BODY))).slice(2, 66)) === 100_000n); }
else console.log('  (no live V3 market takes bets at this fork block: ' + why + ' -- the fork rehearsal 73/73 opened one and bet)');
const before = await bal(OWNER);
await tx('owner brakes (withdrawAll)', OWNER, BODY, selecteur('withdrawAll()'), 6_000_000);
const got = (await bal(OWNER)) - before;
t('the owner collects ' + got + ' (15 hatched - fee + 1 spare - a 0.10 stake still in the game, never more than put in)', got > 0n && got <= 16_000_000n);
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
