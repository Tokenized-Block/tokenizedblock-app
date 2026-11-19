/* banc-v3-switch-fork-20261119.mjs — THE APP SWITCHED TO THE HOLDERS VAULT V3, ON A BASE FORK (2026-11-19). Nothing real is signed or sent.
 * Against a LOCAL base-anvil fork you run yourself (127.0.0.1 only; refused otherwise), with impersonation and unlocked dev accounts:
 *   1. the seven V3 contracts have code at the recorded addresses; V3 lists T, K, E and Rv (isGame); the app's records point at them;
 *   2. a player (a fork dev account) gets TBLOCK and USDC on the fork only, locks 1.5 × the hearts' minHold with the app's lockBatch;
 *   3. the app's batches, each receipt status 1: a TAM art mint (tam-plan.js planMintTamRouteur, pack = economie-pack.js, the server's
 *      quote), a skin (economie-pack.js payBatch on EP.SKINS_MINT, MINT_PRICE read), a Game of Life Block entry (the page's approve +
 *      enter on choisir(LIFE_ENTRY_V3)) — after EACH, V3.playOf(week, player) went up (V3 recorded the play), V2's did not;
 *   4. warped to 2026-11-25 02:00 UTC: the hearts price is set again by its own keeper (impersonated: what the price keeper does), then
 *      close-keeper.js (the server's keeper, its targets built as serveur-web.js builds them, signing with a fork dev key named as the
 *      keeper) runs its rounds: every tx it sends is listed with its receipt; V3 week 1 closed, G photographed week 2, V3 fed the contest
 *      (round 2 funded), V2 week 1 closed — and it sends nothing else.
 * Usage: FORK=http://127.0.0.1:9561 node banc-v3-switch-fork-20261119.mjs   Reverts the fork to its starting snapshot at the end. */
import { selecteur } from './keccak.js';
import * as EP from './economie-pack.js';
import * as E3 from './economie-v3.js';
import * as LK from './lock.js';
import * as K from './close-keeper.js';
import { planMintTamRouteur } from './tam-plan.js';
import { devisUsdcVersTblock } from './tblock-route.js';
import { adresseDe } from './signeur-secp256k1.js';
import { LIFE_ENTRY_DEPLOIEMENT } from './life-entry-deploiement.js';
import { GUARANTEE_DEPLOIEMENT } from './guarantee-deploiement.js';
import { LOCK_WEEKLY_DEPLOIEMENT } from './lock-weekly-deploiement.js';
import { HEARTS_CONTEST_DEPLOIEMENT } from './hearts-contest-deploiement.js';
import { ADRESSES_PACK_V3 as A3 } from './economie-v3-pack-deploye.js';
import * as CV from './claim-vue.js';

const FORK = process.env.FORK || 'http://127.0.0.1:9561';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(FORK)) throw new Error('local fork only');
let idn = 1;
const rpc = async (method, params = []) => {
  const r = await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: idn++, method, params }) }).then((x) => x.json());
  if (r.error) { const e = new Error(method + ': ' + JSON.stringify(r.error).slice(0, 300)); e.data = r.error.data; throw e; }
  return r.result;
};
let ok = 0, ko = 0;
const t = (m, c, vu = '') => { if (c) ok++; else ko++; console.log((c ? 'ok  ' : 'KO  ') + m + (vu !== '' ? ' — ' + vu : '')); };
const u = (x) => BigInt(x).toString(16).padStart(64, '0');
const ua = (a) => String(a).toLowerCase().slice(2).padStart(64, '0');
const mot = (h, i = 0) => BigInt('0x' + String(h).replace(/^0x/, '').slice(64 * i, 64 * (i + 1)));
const call = async (to, sig, args = '') => rpc('eth_call', [{ to, data: selecteur(sig) + args }, 'latest']);
const lire = async (to, sig, args = '', i = 0) => mot(await call(to, sig, args), i);
const lit = async (v) => EP.word(await rpc('eth_call', [{ to: v.to, data: v.data }, 'latest']));
const envoyer = async (from, c, gas = '0x2dc6c0') => {
  const h = await rpc('eth_sendTransaction', [{ from, to: c.to, data: c.data, value: c.value || '0x0', gas }]);
  let r = null; for (let i = 0; i < 60 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await new Promise((o) => setTimeout(o, 250)); }
  return r;
};
const imp = async (a) => { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, '0x' + (10n ** 18n).toString(16)]); };
const tete = async () => rpc('eth_getBlockByNumber', ['latest', false]);
const V3 = A3.V, V2 = EP.VAULT, L = EP.HEARTS, TB = EP.TBLOCK.toLowerCase();

const snap = await rpc('evm_snapshot');
try {
  /* 1. the contracts and the records */
  for (const l of ['T', 'K', 'E', 'Rv', 'V', 'Wk', 'G']) t(l + ' has code at ' + A3[l], (await rpc('eth_getCode', [A3[l], 'latest'])).length > 100);
  for (const l of ['T', 'K', 'E', 'Rv']) t('V3.isGame(' + l + ')', (await lire(V3, 'isGame(address)', ua(A3[l]))) === 1n);
  t('the app pays T and K and the Life page E / Rv', EP.TAM === A3.T && EP.SKINS_MINT === A3.K && E3.choisir(E3.LIFE_ENTRY_V3, null) === A3.E && E3.choisir(E3.LIFE_REVIVE_V3, null) === A3.Rv);
  t('the contest is wired to V3', (await lire(HEARTS_CONTEST_DEPLOIEMENT.adresse, 'wired()')) === 1n);
  /* the hearts price must be fresh for a play to be recorded (playCap): its own keeper writes the same value if it is older than 1 h */
  const prixFrais = async () => {
    const at = await lire(L, 'priceSetAt()'), ts = BigInt((await tete()).timestamp);
    if (ts - at < 3600n) return 'fresh (' + (ts - at) + ' s)';
    const kp = '0x' + String(await call(L, 'keeper()')).slice(-40), p = await lire(L, 'price()');
    await imp(kp); const r = await envoyer(kp, { to: L, data: selecteur('setPrice(uint256)') + u(p) }, '0x493e0');
    return 'set again by its keeper: status ' + (r && r.status);
  };
  console.log('info hearts price: ' + await prixFrais());
  /* 2. the player */
  const [, H] = await rpc('eth_accounts');
  const cur = await lit(EP.VIEW.currentEpoch()), mh = await lit(EP.VIEW.minHold());
  const lockVoulu = mh * 3n / 2n;
  for (const source of [V2, '0x498581ff718922c3f8e6a244956af099b2652b2b']) {
    if ((await lit(EP.VIEW.balanceOf(TB, H))) >= lockVoulu + 10n ** 24n) break;
    if ((await lit(EP.VIEW.balanceOf(TB, source))) < lockVoulu + 2n * 10n ** 24n) continue;
    await imp(source); await envoyer(source, { to: TB, data: selecteur('transfer(address,uint256)') + ua(H) + u(lockVoulu + 2n * 10n ** 24n) });
  }
  t('fork: the player holds TBLOCK for the lock and an entry', (await lit(EP.VIEW.balanceOf(TB, H))) >= lockVoulu + 10n ** 24n);
  const ts0 = Math.floor(Number(BigInt((await tete()).timestamp)));
  for (const c of LK.lockBatch({ amount: lockVoulu, jours: 30, maintenantSec: ts0 })) { const r = await envoyer(H, c); t('the app\'s lockBatch call: status 1', r && r.status === '0x1'); }
  t('the player\'s lock passes the hearts minimum', (await lit(LK.VIEW.activeLockedOf(H))) >= mh);
  const MM = '0x' + String(await call(EP.USDC, 'masterMinter()')).slice(-40), MINTER = '0x000000000000000000000000000000000000f00e';
  await imp(MM); await imp(MINTER);
  await envoyer(MM, { to: EP.USDC, data: selecteur('configureMinter(address,uint256)') + ua(MINTER) + u(100_000_000n) });
  t('fork: 20 USDC minted to the player', (await envoyer(MINTER, { to: EP.USDC, data: selecteur('mint(address,uint256)') + ua(H) + u(20_000_000n) })).status === '0x1');
  const jeuV3 = () => lit(EP.VIEW_JEUX.playOf(cur, H)), jeuV2 = () => lit(EP.VIEW_V2.playOf(cur, H));
  const total0 = await lit(EP.VIEW_JEUX.totalPlayIn(cur));
  /* 3a. TAM art, the app's plan */
  {
    const lu = { prix: await lire(EP.TAM, 'PRICE_USDC()'), devBps: await lire(EP.TAM, 'USDC_SPLIT()', '', 1), routeur: '0x' + String(await call(EP.TAM, 'ROUTER()')).slice(-40) };
    const spend = EP.usdcEchange(lu.prix, lu.devBps), q = await devisUsdcVersTblock({ rpc, montant: spend });
    const m = EP.minimumDepuisDevis({ devis: q.devis, plancher: await lit(EP.VIEW.minOutFloor(spend)) });
    t('TAM: the server quote and the router floor give a minimum', q.etat === 'OK' && m.ok, q.etat + ' ' + (m.why || ''));
    const ts = Number(BigInt((await tete()).timestamp));
    const plan = planMintTamRouteur({ pack: EP, lu, octets: new Uint8Array([0x54, 0x41, 0x4d, 1, 4, 0, 1, 2, 3, 4, 5]), graine: '0x' + '11'.repeat(32), paramsJson: '{}', minOut: m.minOut, deadline: ts + EP.DELAI_PAIEMENT_S });
    t('TAM: the app\'s plan is ready, paid to the router for T of V3', plan.etat === 'PRET' && plan.resume.contrat === A3.T, plan.pourquoi || '');
    const [a3, a2] = [await jeuV3(), await jeuV2()];
    for (const [i, c] of plan.appels.entries()) { const r = await envoyer(H, c); t('TAM call ' + i + ': status 1', r && r.status === '0x1', r && ('gas ' + parseInt(r.gasUsed, 16))); }
    const [b3, b2] = [await jeuV3(), await jeuV2()];
    t('TAM: V3 recorded the play (playOf ' + EP.fmt(a3) + ' -> ' + EP.fmt(b3) + ' TBLOCK), V2 did not', b3 > a3 && b2 === a2);
  }
  /* 3b. a skin, the app's batch */
  {
    const prix = await lit(EP.VIEW.mintPriceSkin()), dev = await lire(EP.SKINS_MINT, 'USDC_SPLIT()', '', 1);
    const spend = EP.usdcEchange(prix, dev), q = await devisUsdcVersTblock({ rpc, montant: spend });
    const m = EP.minimumDepuisDevis({ devis: q.devis, plancher: await lit(EP.VIEW.minOutFloor(spend)) });
    const ts = Number(BigInt((await tete()).timestamp));
    const lot = EP.payBatch({ game: EP.SKINS_MINT, usdcIn: prix, minOut: m.minOut, deadline: ts + EP.DELAI_PAIEMENT_S, data: EP.dataSkin({ block: '0xb2000000000000000000007afa7ed748b0874f27', recipe: 921392438632273567n }) });
    t('skin: 1 USDC read on K, the batch pays the router for K', prix === 1000000n && lot[1].to === EP.ROUTER && lot[1].data.includes(A3.K.slice(2)));
    const a3 = await jeuV3();
    for (const [i, c] of lot.entries()) { const r = await envoyer(H, c); t('skin call ' + i + ': status 1', r && r.status === '0x1'); }
    const b3 = await jeuV3();
    t('skin: V3 recorded the play (' + EP.fmt(a3) + ' -> ' + EP.fmt(b3) + ')', b3 > a3);
  }
  /* 3c. a Game of Life Block entry, the page's two calls on V3's E */
  {
    const LE = E3.choisir(E3.LIFE_ENTRY_V3, LIFE_ENTRY_DEPLOIEMENT.adresse);
    const due = BigInt(await call(LE, 'entryPrice()'));
    const calls = [{ to: TB, data: selecteur('approve(address,uint256)') + ua(LE) + u(due) }, { to: LE, data: selecteur('enter(address,uint256)') + ua('0xb2000000000000000000007afa7ed748b0874f27') + u(due) }];
    const a3 = await jeuV3();
    for (const [i, c] of calls.entries()) { const r = await envoyer(H, c); t('Life entry call ' + i + ' on ' + LE + ': status 1', r && r.status === '0x1'); }
    const b3 = await jeuV3();
    t('Life entry: V3 recorded the play (' + EP.fmt(a3) + ' -> ' + EP.fmt(b3) + ', entry ' + EP.fmt(due) + ' TBLOCK)', b3 > a3);
  }
  const total1 = await lit(EP.VIEW_JEUX.totalPlayIn(cur));
  console.log('info V3 week ' + cur + ' total play: ' + EP.fmt(total0) + ' -> ' + EP.fmt(total1) + ' TBLOCK');

  /* 4. the keeper sequence at 2026-11-25 02:00 UTC */
  const debut2 = await lit(EP.VIEW.epochEnd(cur));
  t('week ' + cur + ' ends 2026-11-25 00:00 UTC', new Date(Number(debut2) * 1000).toISOString() === '2026-11-25T00:00:00.000Z');
  await rpc('evm_setNextBlockTimestamp', ['0x' + (debut2 + 7200n).toString(16)]); await rpc('evm_mine', []);
  const [D] = await rpc('eth_accounts');
  const CLE = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'; /* anvil's first dev key (public test key, fork only) */
  t('the fork key is the fork\'s first dev account', adresseDe(CLE).toLowerCase() === D.toLowerCase());
  const envoyes = [];
  const rpcK = async (m, p) => { const r = await rpc(m, p); if (m === 'eth_sendRawTransaction') envoyes.push(r); return r; };
  let prixAppels = 0;
  const kp = K.creerKeeperClose({ cle: CLE, keeperAttendu: D, chaine: 8453, rpc: rpcK, vault: V2, vaultV3: E3.choisir(E3.VAULT_V3, null), horloge: L, mensuel: EP.REWARDS,
    hebdo: [E3.choisir(E3.WEEKLY_V3, null), LOCK_WEEKLY_DEPLOIEMENT.adresse].filter(Boolean), garantie: [E3.choisir(E3.GUARANTEE_V3, null), GUARANTEE_DEPLOIEMENT.adresse].filter(Boolean),
    contest: E3.choisir(HEARTS_CONTEST_DEPLOIEMENT.adresse, null), contestBloc: HEARTS_CONTEST_DEPLOIEMENT.bloc,
    rafraichirPrix: async () => { prixAppels++; const r = await prixFrais(); return { fait: /set again/.test(r), hash: 'fork', pourquoi: r }; } });
  const journal = [];
  for (let i = 0; i < 12; i++) {
    const r = await kp.tour();
    journal.push(r.fait ? r.quoi : '(' + r.pourquoi + ')');
    await rpc('evm_mine', []);
    if (!r.fait && /nothing to close/.test(r.pourquoi)) break;
  }
  console.log('info keeper rounds: ' + journal.join(' | '));
  console.log('info keeper waits: ' + JSON.stringify(kp.etat().attente));
  const recus = [];
  for (const h of envoyes) { const r = await rpc('eth_getTransactionReceipt', [h]); const tx = await rpc('eth_getTransactionByHash', [h]); recus.push({ to: tx.to.toLowerCase(), sel: tx.input.slice(0, 10), arg: tx.input.length >= 74 ? BigInt('0x' + tx.input.slice(10, 74)) : null, status: r.status }); }
  console.log('info keeper txs: ' + recus.map((x) => x.to + ' ' + x.sel + (x.arg === null ? '' : '(' + x.arg + ')') + ' ' + x.status).join(' ; '));
  t('the hearts price was refreshed first (' + prixAppels + ' call)', prixAppels >= 1 && /price/.test(journal[0]));
  t('every keeper tx mined with status 1', recus.length > 0 && recus.every((x) => x.status === '0x1'));
  const ordre = recus.map((x) => x.to + x.sel);
  const iV2 = ordre.indexOf(V2 + K.SEL_CLOSE), iV3 = ordre.indexOf(V3 + K.SEL_CLOSE), iG = ordre.indexOf(A3.G + K.SEL_PHOTO), iF = ordre.indexOf(V3 + K.SEL_FEED);
  t('order: V2 close, V3 close, G photo, feed', iV2 >= 0 && iV2 < iV3 && iV3 < iG && iG < iF, [iV2, iV3, iG, iF].join(','));
  t('V2 week ' + cur + ' closed', mot(await call(V2, 'epochs(uint256)', u(cur)), 3) === 1n);
  t('V3 week ' + cur + ' closed, its budget reserved', mot(await call(V3, 'epochs(uint256)', u(cur)), 3) === 1n, 'budget ' + EP.fmt(mot(await call(V3, 'epochs(uint256)', u(cur)), 0)));
  t('G photographed week ' + (cur + 1n), (await lire(A3.G, 'weekNeed(uint256)', u(cur + 1n))) > 0n);
  t('V3 fed the contest: round ' + (cur + 1n) + ' funded', (await lire(HEARTS_CONTEST_DEPLOIEMENT.adresse, 'rounds(uint256)', u(cur + 1n))) > 0n,
    EP.fmt(await lire(HEARTS_CONTEST_DEPLOIEMENT.adresse, 'rounds(uint256)', u(cur + 1n))) + ' TBLOCK');
  const admis = new Set([V2 + K.SEL_CLOSE, V3 + K.SEL_CLOSE, A3.G + K.SEL_PHOTO, GUARANTEE_DEPLOIEMENT.adresse + K.SEL_PHOTO, V3 + K.SEL_FEED]);
  t('the keeper sent nothing else', ordre.every((x) => admis.has(x)), ordre.join(','));
  t('the player\'s week ' + cur + ' is owed by V3 now (claim.html would list it)', (await lit(EP.VIEW_JEUX.owed(cur, H))) > 0n, EP.fmt(await lit(EP.VIEW_JEUX.owed(cur, H))) + ' TBLOCK');

  /* 4b. claim.html's own path for that week: read (claim-vue.js lireTout), planned on V3, simulated from the wallet, sent, judged */
  {
    const Lc = await CV.lireTout(rpc, H, Number(BigInt((await tete()).timestamp)));
    const s3 = Lc.v3 && Lc.v3.semaines.find((x) => x.e === cur), st = s3 ? CV.etatSemaine(s3, Lc) : null;
    t('claim.html reads the games\' week ' + cur + ' on V3: to claim', !!st && st.cle === 'A_RECLAMER', st && st.texte);
    t('claim.html still lists the hearts\' weeks (V2) and the guarantee G with the earlier one', Lc.v.semaines.length > 0 && Lc.g.garantie === A3.G && Lc.g.ok === true && Lc.g2 && Lc.g2.ok === true);
    const plan = CV.planClaimSemaine(Lc, cur, H, CV.V3);
    const sim = await CV.simuler(rpc, plan);
    t('the claim is planned on V3 and simulates from the wallet', plan.ok && plan.appel.to === V3 && sim.ok === true, sim.why || '');
    const r = await envoyer(H, plan.appel);
    const tx = await rpc('eth_getTransactionByHash', [r.transactionHash]);
    const v = CV.verifierRecu(plan, tx, r, sim.retour);
    t('the claim mined and claim-vue judged it: ' + EP.fmt(v.paye || 0n) + ' TBLOCK from V3', v.ok === true, (v.ko || []).join('; '));
  }

  /* 5. one week later, the day after week 2 (2026-12-03 02:00 UTC): the contest round 2 (funded above, nobody registered or entered) is
   *   settled (prize A: nobody), armed (prize B: no entrant = done) and closed — its TBLOCK goes back to V3 — by the same keeper */
  const C = HEARTS_CONTEST_DEPLOIEMENT.adresse.toLowerCase(), w2 = cur + 1n;
  const fin2 = await lit(EP.VIEW.epochEnd(w2));
  await rpc('evm_setNextBlockTimestamp', ['0x' + (fin2 + 86400n + 7200n).toString(16)]); await rpc('evm_mine', []);
  const v3Avant = await lit(EP.VIEW_JEUX.vaultBalance());
  const n0 = envoyes.length, journal2 = [];
  for (let i = 0; i < 16; i++) {
    const r = await kp.tour();
    journal2.push(r.fait ? r.quoi : '(' + r.pourquoi + ')');
    await rpc('evm_mine', []);
    if (!r.fait && /nothing to close/.test(r.pourquoi)) break;
  }
  console.log('info keeper rounds, 2026-12-03: ' + journal2.join(' | '));
  const recus2 = [];
  for (const h of envoyes.slice(n0)) { const r = await rpc('eth_getTransactionReceipt', [h]); const tx = await rpc('eth_getTransactionByHash', [h]); recus2.push({ to: tx.to.toLowerCase(), sel: tx.input.slice(0, 10), status: r.status }); }
  t('every keeper tx of 2026-12-03 mined with status 1', recus2.length > 0 && recus2.every((x) => x.status === '0x1'));
  const ordre2 = recus2.map((x) => x.to + x.sel);
  const iA = ordre2.indexOf(C + K.SEL_CONTEST.settleA), iB = ordre2.indexOf(C + K.SEL_CONTEST.armDraw), iC = ordre2.indexOf(C + K.SEL_CONTEST.close);
  t('contest round ' + w2 + ': settleA, then armDraw, then close, by the keeper', iA >= 0 && iA < iB && iB < iC, [iA, iB, iC].join(','));
  const rd = await call(C, 'rounds(uint256)', u(w2));
  t('contest round ' + w2 + ': A done, B done, closed', mot(rd, 7) === 1n && mot(rd, 8) === 1n && mot(rd, 9) === 1n);
  t('the round\'s unpaid TBLOCK went back to V3', (await lit(EP.VIEW_JEUX.vaultBalance())) > v3Avant);
  t('V3 week ' + w2 + ' closed too', mot(await call(V3, 'epochs(uint256)', u(w2)), 3) === 1n);
} finally {
  await rpc('evm_revert', [snap]);
}
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
