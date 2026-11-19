/* banc-slots-v3-app-fork-20261119.mjs — THE APP'S BlockSlotsV3 PATH ON A BASE FORK (2026-11-19). Nothing real is signed or sent.
 * Against a LOCAL base-anvil fork you run yourself (127.0.0.1 only; refused otherwise), with its unlocked dev accounts and impersonation:
 *   1. deploys, as BlockSlotsV3.fork.t.sol does: a router-game stub, a PROBE BlockSlotsV3 (its runtime code hash = the pin), a
 *      TBlockVaultV3 copy (contracts/test/vaultv3) with slot 1 = the predicted slots address + that hash, then the BlockSlotsV3 itself,
 *      armGame(1); warps to the vault's START week and lets the hearts' own keeper refresh its stored price (same value);
 *   2. builds the V3 record from what was deployed and runs spin-actif.js sonderV3 on the fork: it must answer OK (code, ROUTER, TBLOCK,
 *      PRICE_USDC, USDC_SPLIT, POT_SHARE_BPS, SETTLE_WINDOW, SWEEP_IDLE, shareTable());
 *   3. THE APP'S BATCH: a fresh quote (tblock-route.js devisUsdcVersTblock, the server's quote) and the router floor, then
 *      slots-v3-pay.js payBatchSlotsV3 -> the two calls, sent from the player's account as the app's one-by-one sender sends them
 *      (gas = estimate x margeGazBps / 10000); the receipt: Spun + RouterPaid, the USDC paid, the pot and the holders vault credited;
 *      the same pay() sent with the node's own estimate (no headroom) is also tried on a snapshot and its outcome reported;
 *   4. waits 3 blocks, computes the plan exactly as the app (slots-plan.js planReglement parts, the served 8000-block window) and
 *      sends the app's settleMany; the Settled payout must equal the plan's;
 *   5. wired() reads true (fund is open), fund() of TBLOCK through planFundTblock lands in the pot.
 * Usage: FORK=http://127.0.0.1:9571 node banc-slots-v3-app-fork-20261119.mjs   (build first: contracts/ base-forge build)
 * Reverts the fork to its starting snapshot at the end. */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import { keccak256Hex, selecteur, topic } from './keccak.js';
import * as EP from './economie-pack.js';
import * as SV3 from './slots-v3-pay.js';
import * as Slots from './slots-plan.js';
import { spinV3, sonderV3 } from './spin-actif.js';
import { devisUsdcVersTblock } from './tblock-route.js';

const FORK = process.env.FORK || 'http://127.0.0.1:9571';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(FORK)) throw new Error('local fork only');
let idn = 1;
const rpc = async (method, params = []) => {
  const r = await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: idn++, method, params }) }).then((x) => x.json());
  if (r.error) { const e = new Error(method + ': ' + JSON.stringify(r.error).slice(0, 300)); e.data = r.error.data; throw e; }
  return r.result;
};
let n = 0;
const vu = (c, m) => { n += 1; assert.ok(c, m); console.log('  ok   ' + m); };
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0');
const mot = (h, i = 0) => BigInt('0x' + String(h).replace(/^0x/, '').slice(64 * i, 64 * (i + 1)));
const adrDe = (h) => '0x' + String(h).replace(/^0x/, '').slice(24, 64).toLowerCase();
const art = (p) => JSON.parse(fs.readFileSync(new URL('./contracts/out/' + p, import.meta.url), 'utf8')).bytecode.object;
const appel = (to, sig, args = '') => rpc('eth_call', [{ to, data: selecteur(sig) + args }, 'latest']);
const hexOctets = (h) => Uint8Array.from(String(h).replace(/^0x/, '').match(/.{2}/g).map((x) => parseInt(x, 16)));
function adresseCreate(de, nonce) {
  const nb = nonce === 0n ? [] : hexOctets(nonce.toString(16).padStart(nonce.toString(16).length + (nonce.toString(16).length % 2), '0'));
  const enc = nonce === 0n ? [0x80] : nb.length === 1 && nb[0] < 0x80 ? [nb[0]] : [0x80 + nb.length, ...nb];
  const corps = [0x94, ...hexOctets(de), ...enc];
  return '0x' + keccak256Hex(Uint8Array.from([0xc0 + corps.length, ...corps])).slice(26);
}
async function miner(hash) {
  for (let k = 0; k < 60; k++) { const r = await rpc('eth_getTransactionReceipt', [hash]); if (r) return r; await new Promise((o) => setTimeout(o, 250)); }
  throw new Error('no receipt ' + hash);
}
const envoyer = async (from, tx, ok = true) => { const r = await miner(await rpc('eth_sendTransaction', [{ from, value: '0x0', ...tx }])); if (ok && r.status !== '0x1') throw new Error('reverted: ' + (tx.to || 'create') + ' ' + String(tx.data).slice(0, 10)); return r; };
const imperso = async (a, f) => { await rpc('anvil_impersonateAccount', [a]); try { return await f(); } finally { await rpc('anvil_stopImpersonatingAccount', [a]); } };

const snap = await rpc('evm_snapshot');
try {
  const [D, PAYEUR] = await rpc('eth_accounts');
  const V2 = EP.VAULT, LIKES = EP.HEARTS, ROUTER = EP.ROUTER, PM = '0x498581ff718922c3f8e6a244956af099b2652b2b';
  const TB = adrDe(await appel(V2, 'TBLOCK()')), LOCK = adrDe(await appel(V2, 'LOCK()')), USDC = adrDe(await appel(ROUTER, 'USDC()'));
  vu(TB === String(EP.TBLOCK).toLowerCase() && USDC === EP.USDC, 'the fork\'s router buys the canonical TBLOCK with USDC');
  const WED = 1_796_169_600n, GEN = mot(await appel(LIKES, 'GENESIS()')), EPOCH = mot(await appel(LIKES, 'EPOCH()')), START = (WED - GEN) / EPOCH;
  const DEV = '0x' + 'de7de7'.padStart(40, '0');
  const SHARES = [0, 0, 0, 50, 150, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 4000, 5000];
  const cfgSlots = (dest) => wa(ROUTER) + wa(DEV) + wa(dest) + wa(TB) + wa(USDC) + w(500000) + w(1000) + w(5000) + SHARES.map(w).join('');
  /* 1. the deploy order of the fork test */
  const n0 = BigInt(await rpc('eth_getTransactionCount', [D, 'latest']));
  const pv = adresseCreate(D, n0 + 2n), slot1 = adresseCreate(D, n0 + 3n);
  const stub = (await envoyer(D, { data: art('BlockSlotsV3.fork.t.sol/RouterGameStubSF.json') + wa(pv) + wa(TB) + wa(ROUTER), gas: '0x' + (3e6).toString(16) })).contractAddress;
  const probe = (await envoyer(D, { data: art('BlockSlotsV3.sol/BlockSlotsV3.json') + cfgSlots(pv), gas: '0x' + (8e6).toString(16) })).contractAddress;
  const pinned = keccak256Hex(hexOctets(await rpc('eth_getCode', [probe, 'latest'])));
  const v = async (sig) => mot(await appel(V2, sig));
  const cfgVault = wa(TB) + wa(LIKES) + wa(adrDe(await appel(V2, 'CONTEST()'))) + wa(LOCK) + w(await v('REWARD_BPS()')) + w(await v('TOP_BPS()')) + w(await v('REBATE_BPS()'))
    + w(await v('MAX_EPOCH_BUDGET()')) + w(await v('CLAIM_WINDOW()')) + w(await v('MAX_FEED_PER_CALL()')) + w(await v('FEED_COOLDOWN()'))
    + wa(adrDe(await appel(V2, 'DEV()'))) + wa(adrDe(await appel(V2, 'DEV2()'))) + wa(V2) + w(START)
    + wa('0x' + '51075107'.padStart(40, '0')) + w(1) + wa(slot1) + w(0) + keccak256Hex(new TextEncoder().encode('slot 0: another game')).slice(2) + pinned.slice(2);
  const vaultArgs = cfgVault + w(23 * 32) + w(25 * 32) + w(1) + wa(stub) + w(0);
  const VAULT3 = (await envoyer(D, { data: art('TBlockVaultV3.sol/TBlockVaultV3.json') + vaultArgs, gas: '0x' + (2e7).toString(16) })).contractAddress;
  vu(VAULT3 === pv, 'the vault copy landed at the predicted address');
  const rGame = await envoyer(D, { data: art('BlockSlotsV3.sol/BlockSlotsV3.json') + cfgSlots(VAULT3), gas: '0x' + (8e6).toString(16) });
  const GAME = rGame.contractAddress, BLOC = parseInt(rGame.blockNumber, 16);
  vu(GAME === slot1 && keccak256Hex(hexOctets(await rpc('eth_getCode', [GAME, 'latest']))) === pinned, 'BlockSlotsV3 at slot 1, with the pinned runtime code hash');
  await envoyer(D, { to: VAULT3, data: selecteur('armGame(uint256)') + w(1), gas: '0x' + (5e5).toString(16) });
  vu(mot(await appel(GAME, 'wired()')) === 0n, 'armed, not wired yet (before START): fund() refuses');
  await rpc('evm_setNextBlockTimestamp', ['0x' + (WED + 3600n).toString(16)]); await rpc('evm_mine');
  const K = adrDe(await appel(LIKES, 'keeper()')), PRIX = mot(await appel(LIKES, 'price()'));
  await rpc('anvil_setBalance', [K, '0x' + (10n ** 18n).toString(16)]);
  await imperso(K, () => envoyer(K, { to: LIKES, data: selecteur('setPrice(uint256)') + w(PRIX), gas: '0x' + (3e5).toString(16) }));
  vu(mot(await appel(GAME, 'wired()')) === 1n, 'from START the vault lists the game: wired()');
  /* 2. the record and the server's chain check */
  const REC = { chaine: 8453, game: GAME, bloc: BLOC, spinPrice: '500000', devBps: 1000, potShareBps: 5000, shareBps: SHARES, settleWindow: 8000, sweepIdleS: 2592000 };
  const S3 = spinV3(REC);
  const so = await sonderV3({ rpc, v3: S3 });
  vu(so.ok === true, 'spin-actif.js sonderV3 on the fork: OK (' + (so.pourquoi || 'code and rules equal to the record') + ')');
  vu((await sonderV3({ rpc, v3: { ...S3, fenetre: 256 } })).ok === false, 'sonderV3 refuses a record with the old 256-block window');
  /* 3. the app's batch */
  await imperso(PM, async () => { await rpc('anvil_setBalance', [PM, '0x' + (10n ** 18n).toString(16)]); await envoyer(PM, { to: USDC, data: selecteur('transfer(address,uint256)') + wa(PAYEUR) + w(20_000_000), gas: '0x' + (2e5).toString(16) }); });
  const spend = EP.usdcEchange(500000n, 1000);
  const q = await devisUsdcVersTblock({ rpc, montant: spend });
  vu(q.etat === 'OK' && BigInt(q.devis) > 0n, 'the server quote of ' + spend + ' raw USDC: ' + q.devis + ' raw TBLOCK');
  const plancher = EP.word(await rpc('eth_call', [EP.VIEW.minOutFloor(spend), 'latest']));
  const tsTete = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
  const lot = SV3.payBatchSlotsV3({ d: REC, n: 1, devis: BigInt(q.devis), plancher, maintenantSec: tsTete });
  vu(lot.ok === true && lot.appels.length === 2 && lot.appels[1].margeGazBps === 13000, 'payBatchSlotsV3: approve + pay, the pay with +30 % gas headroom');
  const usdc0 = mot(await appel(USDC, 'balanceOf(address)', wa(PAYEUR))), v0 = mot(await appel(TB, 'balanceOf(address)', wa(VAULT3)));
  await envoyer(PAYEUR, { to: lot.appels[0].to, data: lot.appels[0].data, gas: '0x' + (2e5).toString(16) });
  const estime = BigInt(await rpc('eth_estimateGas', [{ from: PAYEUR, to: lot.appels[1].to, data: lot.appels[1].data }]));
  /* the same pay() at the node's own estimate, on a snapshot (reported, not asserted) */
  const s2 = await rpc('evm_snapshot');
  let sansMarge = 'not tried';
  try { const r = await envoyer(PAYEUR, { to: lot.appels[1].to, data: lot.appels[1].data, gas: '0x' + estime.toString(16) }, false); sansMarge = r.status === '0x1' ? 'mined OK at the bare estimate' : 'REVERTED at the bare estimate (status ' + r.status + ', gas used ' + parseInt(r.gasUsed, 16) + ')'; }
  catch (e) { sansMarge = 'refused: ' + String(e.message).slice(0, 120); }
  await rpc('evm_revert', [s2]);
  console.log('  info pay() at the bare eth_estimateGas (' + estime + '): ' + sansMarge);
  const gas = (estime * BigInt(lot.appels[1].margeGazBps)) / 10000n;
  const rPay = await envoyer(PAYEUR, { to: lot.appels[1].to, data: lot.appels[1].data, gas: '0x' + gas.toString(16) });
  vu(rPay.status === '0x1', 'the app\'s pay() mined at estimate x 1.30 (' + gas + ' gas, used ' + parseInt(rPay.gasUsed, 16) + ')');
  const sp = Slots.lireSpunTous(rPay.logs, GAME), rp = SV3.lireRouterPaidTous(rPay.logs, GAME);
  vu(sp.length === 1 && sp[0].player === PAYEUR.toLowerCase() && rp.length === 1 && rp[0].spinId === sp[0].spinId, 'the receipt: one Spun and one RouterPaid for the player (spin #' + (sp[0] && sp[0].spinId) + ')');
  vu(usdc0 - mot(await appel(USDC, 'balanceOf(address)', wa(PAYEUR))) === 500000n, 'the player paid exactly 0.50 USDC');
  const pot1 = mot(await appel(GAME, 'pot()'));
  vu(pot1 === rp[0].toPot && mot(await appel(TB, 'balanceOf(address)', wa(VAULT3))) - v0 === rp[0].toDest && rp[0].tblockBought >= lot.minOut, 'pot += toPot, the vault += toDest, bought >= the app\'s minimum (' + SV3.tblockTexte(rp[0].tblockBought) + ' TBLOCK)');
  /* 5. fund through the app's plan, now that wired() is true */
  await imperso(PM, async () => { await envoyer(PM, { to: TB, data: selecteur('transfer(address,uint256)') + wa(PAYEUR) + w(1000n * 10n ** 18n), gas: '0x' + (3e5).toString(16) }); });
  const f = SV3.planFundTblock({ d: REC, montant: 1000n * 10n ** 18n });
  for (const c of f.appels) { const r = await envoyer(PAYEUR, { to: c.to, data: c.data, gas: '0x' + (4e5).toString(16) }); assert.equal(r.status, '0x1'); }
  const pot2 = mot(await appel(GAME, 'pot()'));
  vu(pot2 === pot1 + 1000n * 10n ** 18n, 'fund via planFundTblock: the pot +1,000 TBLOCK');
  /* 4. settle as the app plans it */
  for (let k = 0; k < 3; k++) await rpc('evm_mine');
  const t = Number(sp[0].targetBlock), tete = parseInt(await rpc('eth_blockNumber'), 16);
  const hashes = []; for (let r = 0; r < 3; r++) hashes.push((await rpc('eth_getBlockByNumber', ['0x' + (t + r).toString(16), false])).hash.toLowerCase());
  const plan = Slots.planReglement({ spins: [{ id: String(sp[0].spinId), t, faces: Slots.facesDuSpin(hashes, sp[0].spinId) }], pot: pot2, table: SHARES, tete, parts: true, fenetre: S3.fenetre });
  vu(plan.lignes[0].decision === 'LOT', 'the app\'s plan: LOT (' + plan.lignes[0].points + ' points, ' + SV3.tblockTexte(plan.lignes[0].paie) + ' TBLOCK)');
  const sm = Slots.planSettleMany({ contrat: GAME, spinIds: plan.lot }).appels[0];
  const rS = await envoyer(PAYEUR, { to: sm.to, data: sm.data, gas: '0x' + (1e6).toString(16) });
  const st = Slots.lireSettledTous(rS.logs, GAME);
  vu(rS.status === '0x1' && st.length === 1 && st[0].points === plan.lignes[0].points && st[0].payout === plan.lignes[0].paie, 'settleMany: Settled points and payout = the app\'s plan (' + (st[0] && st[0].payout) + ')');
  vu(mot(await appel(GAME, 'pot()')) === plan.potApres, 'the pot after = the plan\'s');
  /* 6. more spins through the same app path until one WINS (21 % of spins score 3+ points): its payout = pot x share, as planned */
  let gagne = null;
  for (let k = 0; k < 15 && !gagne; k++) {
    const qk = await devisUsdcVersTblock({ rpc, montant: spend });
    const pk = EP.word(await rpc('eth_call', [EP.VIEW.minOutFloor(spend), 'latest']));
    const tk = Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
    const lk = SV3.payBatchSlotsV3({ d: REC, n: 1, devis: BigInt(qk.devis), plancher: pk, maintenantSec: tk });
    await envoyer(PAYEUR, { to: lk.appels[0].to, data: lk.appels[0].data, gas: '0x' + (2e5).toString(16) });
    const ek = BigInt(await rpc('eth_estimateGas', [{ from: PAYEUR, to: lk.appels[1].to, data: lk.appels[1].data }]));
    const rk = await envoyer(PAYEUR, { to: lk.appels[1].to, data: lk.appels[1].data, gas: '0x' + ((ek * 13000n) / 10000n).toString(16) });
    const s1 = Slots.lireSpunTous(rk.logs, GAME)[0];
    const tt = Number(s1.targetBlock), hh = [];
    while (parseInt(await rpc('eth_blockNumber'), 16) < tt + 3) await rpc('evm_mine');
    for (let r = 0; r < 3; r++) hh.push((await rpc('eth_getBlockByNumber', ['0x' + (tt + r).toString(16), false])).hash.toLowerCase());
    const potK = mot(await appel(GAME, 'pot()'));
    const pl = Slots.planReglement({ spins: [{ id: String(s1.spinId), t: tt, faces: Slots.facesDuSpin(hh, s1.spinId) }], pot: potK, table: SHARES, tete: parseInt(await rpc('eth_blockNumber'), 16), parts: true, fenetre: S3.fenetre });
    const smk = Slots.planSettleMany({ contrat: GAME, spinIds: pl.lot }).appels[0];
    const rsk = await envoyer(PAYEUR, { to: smk.to, data: smk.data, gas: '0x' + (1e6).toString(16) });
    const stk = Slots.lireSettledTous(rsk.logs, GAME)[0];
    assert.ok(stk && stk.payout === pl.lignes[0].paie, 'spin #' + s1.spinId + ': payout = plan');
    if (pl.lignes[0].paie > 0n) gagne = { id: s1.spinId, points: stk.points, payout: stk.payout, pot: potK, part: pl.lignes[0].part };
  }
  vu(gagne !== null, 'a winning spin through the app path: #' + (gagne && gagne.id) + ', ' + (gagne && gagne.points) + ' points, ' + (gagne && SV3.tblockTexte(gagne.payout)) + ' TBLOCK = '
    + (gagne && SV3.partTexte(gagne.part)) + ' of a ' + (gagne && SV3.tblockTexte(gagne.pot)) + ' TBLOCK pot, as planned (every spin\'s payout = the plan\'s)');
} finally {
  await rpc('evm_revert', [snap]);
}
console.log(n + '/' + n + ' — green (fork ' + FORK + ', reverted to its starting snapshot)');
