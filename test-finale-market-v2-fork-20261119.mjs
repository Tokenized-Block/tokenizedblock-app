/* test-finale-market-v2-fork-20261119.mjs — FinaleMarketV2 (carry-over) on a Base FORK (base-anvil on :9549) against the REAL TBLOCK, holders' vault (V) and
 *   hearts price (L), driven by the real croupier (finale-resolver.js) with a random TEST key as resolver.
 * PROVES: season 1 has stakes only on a LOSER; the croupier posts the finale; nobody can claim (no refund in v2); after the challenge
 *   window the CROUPIER rolls the whole pot into the carry; the carry joins season 3 when the croupier opens it (public before any bet);
 *   in season 3 the winner claims exactly (own bets + a 25 % tranche of the carry - 5 %), the rest of the carry rolls on, the vault gets exactly that fee, the loser nothing, nothing stays stuck but rounding dust. A roll is refused
 *   before signing by a croupier without `report`.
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
  const art = JSON.parse(readFileSync(new URL('./contracts/out/FinaleMarketV2.sol/FinaleMarketV2.json', import.meta.url), 'utf8'));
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
  t('F0 FinaleMarketV2 deploys on the fork against the real TBLOCK, vault and hearts', dep.status === '0x1' && !!MK, MK);
  let saison = { de: await head() }; const de1 = saison.de; const fins = [], ended = [];
  const k = K.creerResolverFinale({ cle, marche: MK, chaine: 8453, rpc, seasonNow: () => saison, finales: () => fins, saisons: () => ended, report: true });
  const inclusion = async () => { const n0 = k.etat().compteurs.inclus; for (let i = 0; i < 40 && k.etat().compteurs.inclus === n0; i++) { await rpc('evm_mine'); await k.tour(); } };
  const r1 = await k.tour(); await inclusion();
  t('F1 the croupier opens season 1', r1.fait === true && BigInt(await call(MK, 'opened(uint256)', n(de1))) === 1n, JSON.stringify(r1));
  await rpc('anvil_impersonateAccount', [PM]); await rpc('anvil_setBalance', [PM, '0x56BC75E2D63100000']);
  const min = BigInt(await call(MK, 'minBet()'));
  const A = PM, B = acct, WIN = '0x' + 'cd'.repeat(20), LOSE = '0x' + 'ef'.repeat(20);
  await send(PM, TBLOCK, selecteur('transfer(address,uint256)') + pad(B) + n(10n * min));
  for (const u of [A, B]) await send(u, TBLOCK, selecteur('approve(address,uint256)') + pad(MK) + n(10n ** 40n));
  const rb = await send(B, MK, selecteur('bet(uint256,address,uint256)') + n(de1) + pad(LOSE) + n(3n * min));
  t('F2 season 1: one bet of real TBLOCK, only on a colony that will lose', rb.status === '0x1' && (await bal(MK)) === 3n * min, String(await bal(MK)));
  await mine(de1 + SB - (await head()) + 1);
  fins.push({ de: de1, winner: WIN, hash: '0123456789abcdef:777' }); ended.push(de1);
  saison = { de: (await head()) + 2 }; await mine(3); const de2 = saison.de;   /* season 2 starts right after */
  /* rounds until both are done: open season 2, post season 1 (order chosen by the croupier) */
  for (let i = 0; i < 6 && (k.etat().compteurs.ouvertures < 2 || k.etat().compteurs.postes < 1); i++) { await k.tour(); await inclusion(); }
  const pay1 = await call(MK, 'payable_(uint256,address)', n(de1) + pad(B));
  t('F3 season 2 opened and season 1 posted; the loser has nothing to claim (no refund in v2)',
    BigInt(await call(MK, 'opened(uint256)', n(de2))) === 1n && k.etat().compteurs.postes === 1 && BigInt('0x' + pay1.slice(2, 66)) === 0n, JSON.stringify(k.etat().compteurs));
  const rr0 = await k.tour();
  t('F4 no roll during the challenge window', !(rr0.fait && rr0.type === 'roll') && BigInt(await call(MK, 'rollable(uint256)', n(de1))) === 0n, JSON.stringify(rr0));
  await mine(CH + 2);
  const rr = await k.tour(); await inclusion();
  t('F5 after the challenge window the croupier rolls the whole pot into the carry', rr.fait === true && rr.type === 'roll' && BigInt(await call(MK, 'carry()')) === 3n * min, JSON.stringify(rr));
  await mine(de2 + SB - (await head()) + 1); ended.unshift(de2);            /* season 2 ends with no bet: nothing to post */
  saison = { de: (await head()) + 2 }; await mine(3); const de3 = saison.de;
  for (let i = 0; i < 6 && k.etat().compteurs.ouvertures < 3; i++) { await k.tour(); await inclusion(); }
  t('F6 the croupier opens season 3 and the carry joins it at opening', BigInt(await call(MK, 'carryIn(uint256)', n(de3))) === 3n * min && BigInt(await call(MK, 'carry()')) === 0n, JSON.stringify(k.etat().compteurs));
  const ra = await send(A, MK, selecteur('bet(uint256,address,uint256)') + n(de3) + pad(WIN) + n(1n * min));
  const rb2 = await send(B, MK, selecteur('bet(uint256,address,uint256)') + n(de3) + pad(LOSE) + n(1n * min));
  await mine(de3 + SB - (await head()) + 1);
  fins.push({ de: de3, winner: WIN, hash: 'fedcba9876543210:42' }); ended.unshift(de3);
  const rp = await k.tour(); await inclusion();
  t('F7 season 3 takes bets on top of the carry, and the croupier posts it', ra.status === '0x1' && rb2.status === '0x1' && rp.fait === true && rp.type === 'post', JSON.stringify(rp));
  await mine(CH + 2);
  const pp = 2n * min + (3n * min) / 4n, fee = pp * 500n / 10000n; /* own bets + a 25 % tranche of the carry */
  const a0 = await bal(A), v0 = await bal(V);
  const rA = await send(A, MK, selecteur('claim(uint256)') + n(de3));
  t('F8 the season-3 winner receives exactly (own bets + a quarter of the carry) - 5 %', rA.status === '0x1' && (await bal(A)) - a0 === pp - fee, String((await bal(A)) - a0));
  t('F9 the vault receives exactly 5 % of what the season paid out of', (await bal(V)) - v0 === fee, String((await bal(V)) - v0));
  await mine(CH + 2); const rr2 = await k.tour(); await inclusion();
  t('F10 the croupier rolls the three quarters of the carry left over', rr2.fait === true && rr2.type === 'roll' && BigInt(await call(MK, 'carry()')) === 5n * min - pp, JSON.stringify(rr2));
  t('F11 the market holds exactly the carry, plus rounding dust', (await bal(MK)) - (5n * min - pp) <= 1n, String(await bal(MK)));
  let refus = false; try { K.verifierEnvoi({ to: MK, value: 0n, chainId: 8453, data: K.donneesRoll(de1), gas: 100000n, maxFeePerGas: 10n ** 8n }, { marche: MK, chainId: 8453 }); } catch (_) { refus = true; }
  t('F12 a croupier without report refuses roll before signing', refus);
} finally { await rpc('evm_revert', [snap]); }
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
