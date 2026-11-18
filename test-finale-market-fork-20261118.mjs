/* test-finale-market-fork-20261118.mjs — FinaleMarket on a Base FORK (base-anvil on :9549) against the REAL TBLOCK, holders' vault (V) and
 *   hearts price (L), driven by the real croupier (finale-resolver.js) with a random TEST key as resolver.
 * PROVES: deploy with the real addresses; the croupier opens the season; two bettors stake real TBLOCK (pull measured by the contract);
 *   bets refused once closed; after the last block the croupier posts the finale; after the challenge window the winner claims exactly
 *   (pot - 5 %) and the vault gets exactly the 5 % fee; the loser gets nothing; nothing stays stuck but rounding dust.
 * DOES NOT PROVE: the production key, the real 108,000-block timing (scaled down to 1,000), mainnet gas prices, a challenge on the fork. */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as K from './finale-resolver.js';
import { adresseDe } from './signeur-secp256k1.js';
import { selecteur } from './keccak.js';
let ok = 0, ko = 0; const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const RPC = 'http://127.0.0.1:9549';
let id = 0; const rpc = async (m, p = []) => { const r = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json(); if (r.error) throw new Error(r.error.message); return r.result; };
let fork = false; try { fork = parseInt(await rpc('eth_chainId'), 16) === 8453 && !!(await rpc('anvil_nodeInfo')); } catch { fork = false; }
if (!fork) { console.log('SKIPPED: no base-anvil fork on :9549 (nothing proven)'); process.exit(2); }
const snap = await rpc('evm_snapshot');
try {
  const TBLOCK = readFileSync(new URL('./economie.js', import.meta.url), 'utf8').match(/export const TBLOCK = '(0x[0-9a-f]{40})'/)[1];
  const PACK = readFileSync(new URL('./economie-v2-pack-deploye.js', import.meta.url), 'utf8');
  const V = PACK.match(/lettre: 'V', adresse: '(0x[0-9a-f]{40})'/)[1], L = PACK.match(/lettre: 'L', adresse: '(0x[0-9a-f]{40})'/)[1];
  const PM = readFileSync(new URL('./usage-onchain.js', import.meta.url), 'utf8').match(/POOL_MANAGER = '(0x[0-9a-f]{40})'/)[1];
  const art = JSON.parse(readFileSync(new URL('./contracts/out/FinaleMarket.sol/FinaleMarket.json', import.meta.url), 'utf8'));
  const pad = (x) => String(x).replace(/^0x/, '').toLowerCase().padStart(64, '0'), n = (x) => BigInt(x).toString(16).padStart(64, '0');
  const send = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, ...(to ? { to } : {}), data, gas: '0x' + (6000000).toString(16) }]); let r = null; for (let i = 0; i < 40 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine'); } return r; };
  const call = async (to, sig, args = '') => rpc('eth_call', [{ to, data: selecteur(sig) + args }, 'latest']);
  const bal = async (a) => BigInt(await call(TBLOCK, 'balanceOf(address)', pad(a)));
  const head = async () => parseInt(await rpc('eth_blockNumber'), 16);
  const mine = async (k) => rpc('anvil_mine', ['0x' + k.toString(16)]);
  /* a fresh hearts price on the fork (same trick as the CrownMarket fork test: the keeper slot is replaced, the SAME price is rewritten) */
  const acct = (await rpc('eth_accounts'))[0];
  await rpc('evm_increaseTime', [3700]); await rpc('evm_mine');
  await rpc('anvil_setStorageAt', [L, '0x2', '0x' + pad(acct)]);
  const p = BigInt(await call(L, 'price()'));
  await send(acct, L, selecteur('setPrice(uint256)') + n(p));
  const cle = '0x' + randomBytes(32).toString('hex'), moi = adresseDe(cle);
  await rpc('anvil_setBalance', [moi, '0x56BC75E2D63100000']);
  const SB = 1000, CB = 100, GR = 50, DL = 200, CH = 30;
  const cfg = pad(TBLOCK) + pad(V) + pad(L) + pad(moi) + pad('0x' + 'd1'.repeat(20)) + pad('0x' + 'd2'.repeat(20)) + n(SB) + n(CB) + n(GR) + n(DL) + n(CH) + n(500)
    + n(5n * 10n ** 17n) + n(5n * 10n ** 18n) + n(21600);
  const dep = await send(acct, null, art.bytecode.object + cfg); const MK = dep.contractAddress;
  t('F0 FinaleMarket deploys on the fork against the real TBLOCK, vault and hearts', dep.status === '0x1' && !!MK, MK);
  const de = await head(); let saison = { de }; const fins = [];
  const k = K.creerResolverFinale({ cle, marche: MK, chaine: 8453, rpc, seasonNow: () => saison, finales: () => fins });
  const r1 = await k.tour(); await rpc('evm_mine'); await k.tour();
  t('F1 the croupier opens the season on the fork', r1.fait === true && BigInt(await call(MK, 'opened(uint256)', n(de))) === 1n, JSON.stringify(r1));
  /* two bettors with real TBLOCK: the v4 PoolManager holds TBLOCK on the fork */
  await rpc('anvil_impersonateAccount', [PM]); await rpc('anvil_setBalance', [PM, '0x56BC75E2D63100000']);
  const min = BigInt(await call(MK, 'minBet()'));
  const A = PM, B = acct, WIN = '0x' + 'cd'.repeat(20), LOSE = '0x' + 'ef'.repeat(20);
  await send(PM, TBLOCK, selecteur('transfer(address,uint256)') + pad(B) + n(10n * min));
  for (const u of [A, B]) await send(u, TBLOCK, selecteur('approve(address,uint256)') + pad(MK) + n(10n ** 40n));
  const ra = await send(A, MK, selecteur('bet(uint256,address,uint256)') + n(de) + pad(WIN) + n(3n * min));
  const rb = await send(B, MK, selecteur('bet(uint256,address,uint256)') + n(de) + pad(LOSE) + n(2n * min));
  const pot = 5n * min;
  t('F2 two bets of real TBLOCK are taken, the market holds exactly the pot', ra.status === '0x1' && rb.status === '0x1' && (await bal(MK)) === pot, String(await bal(MK)));
  await mine(de + SB - CB - (await head()));
  const rc = await send(B, MK, selecteur('bet(uint256,address,uint256)') + n(de) + pad(LOSE) + n(min));
  t('F3 a bet in the last hour (scaled) is refused', rc.status === '0x0');
  await mine(de + SB - (await head()) + 1);
  fins.push({ de, winner: WIN, hash: '0123456789abcdef:777' });
  const r3 = await k.tour(); await rpc('evm_mine'); await k.tour();
  t('F4 after the last block the croupier posts the finale', r3.fait === true && r3.type === 'post', JSON.stringify(r3));
  await mine(CH + 2);
  const a0 = await bal(A), v0 = await bal(V);
  const rA = await send(A, MK, selecteur('claim(uint256)') + n(de));
  const fee = pot * 500n / 10000n;
  t('F5 the winner receives exactly pot - 5 %', rA.status === '0x1' && (await bal(A)) - a0 === pot - fee, String((await bal(A)) - a0));
  t('F6 the vault receives exactly the 5 % fee', (await bal(V)) - v0 === fee, String((await bal(V)) - v0));
  const rB = await send(B, MK, selecteur('claim(uint256)') + n(de));
  t('F7 the loser gets nothing', rB.status === '0x0');
  t('F8 nothing stays in the market', (await bal(MK)) === 0n, String(await bal(MK)));
} finally { await rpc('evm_revert', [snap]); }
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
