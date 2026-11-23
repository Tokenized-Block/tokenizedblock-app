/* jeux-v4.js — 2026-11-23 (MISSION FOR GROK #2): the app side of the holders vault V4 game pack on Base: skins (K, BlockSkinsTB2),
 *   rolls (R, BlockRollsTB) and slots (S, BlockSlotsTB), all paid in TBLOCK by the PLAYER with ONE transferFrom (approve first), plus
 *   the vault V4 (V), its weekly lock rewards (Wk) and its price guarantee (G).
 * ⛔ NO ADDRESS IS TYPED HERE: every one comes from economie-v4-pack-deploye.js (the record of the six receipts, two nodes) or from
 *   economie-v3-pack-deploye.js / rolls-v3-deploiement.js / slots-v3-deploiement.js / skins-tblock.js (the retired games).
 * THE CONTRACTS' RULES (D:\tmp\forge-gamepack-v4\src, BUILD-A.md / BUILD-B.md):
 *   price (TBLOCK) = ceil(PRICE_USD_E18 * 1e18 / LIKES.price()), reverted when the stored price is 0 (NoPrice) or older than
 *   MAX_PRICE_AGE (StalePrice); the payer passes a cap (maxTblock): due > cap reverts AboveYourCap(due, cap); wired() must be true;
 *   rolls/slots: n x unit, 10 % fee in TBLOCK, the rest 50 % pot / 50 % vault; skins: 10 % fee, 90 % to the vault. A roll or a spin
 *   settles within SETTLE_WINDOW = 8000 blocks after its target (~27 min at 0.2 s): anyone may call settle / settleMany.
 * PAY WITH: TBLOCK (approve EXACTLY the cap to the game, then play) or USDC (ONE wallet batch: the app's own swap planner
 *   tblock-route.js planRouteTblock USDC -> TBLOCK with its minimum out, then approve EXACTLY the cap, then play — never a new
 *   contract; a wallet that cannot batch gets the same steps one by one, each re-checked before the next).
 * Pure: no DOM; network only through an injected rpc. Builds UNSIGNED calls only: the player's own wallet signs. */
import { selecteur, topic } from './keccak.js';
import { ADDRESSES_PACK_V4 as A4, PACK_V4_DEPLOYE as REC4 } from './economie-v4-pack-deploye.js';
import { ADRESSES_PACK_V3 as A3 } from './economie-v3-pack-deploye.js';
import { ROLLS_V3_DEPLOIEMENT } from './rolls-v3-deploiement.js';
import { SLOTS_V3_DEPLOIEMENT } from './slots-v3-deploiement.js';

const ADR = /^0x[0-9a-f]{40}$/;
const bas = (x) => String(x == null ? '' : x).toLowerCase();
const adr = (x) => { const s = bas(x); return ADR.test(s) ? s : null; };
const strip = (h) => String(h).replace(/^0x/, '');
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => { const s = adr(a); if (!s) throw new Error('a whole address is required'); return s.slice(2).padStart(64, '0'); };
const positif = (v, nom) => { let x; try { x = BigInt(v); } catch (_) { throw new Error(nom + ' must be raw integer units'); } if (x <= 0n) throw new Error(nom + ' must be above zero'); return x; };

/** ⛔ ONE switch: true in the release where the app sells skins, rolls and spins on the V4 games (the record above was read on two nodes) */
export const JEUX_V4_LIVE = true;

/* ── the addresses, from the receipts record (never typed) ── */
export const SKINS_V4 = adr(A4.K);
export const ROLLS_V4 = adr(A4.R);
export const SLOTS_V4 = adr(A4.S);
export const VAULT_V4 = adr(A4.V);
export const WEEKLY_V4 = adr(A4.Wk);
export const GUARANTEE_V4 = adr(A4.G);
/** the block of each creation receipt (the first block an index of that contract reads) */
export const BLOC_V4 = Object.freeze(Object.fromEntries(REC4.steps.map((e) => [e.letter, e.block])));
const fiche = (l) => { const e = REC4.steps.find((x) => x.letter === l); return Object.freeze({ chaine: REC4.chain, adresse: adr(e.address), tx: e.tx, bloc: e.block }); };
export const VAULT_V4_DEPLOIEMENT = fiche('V');
export const WEEKLY_V4_DEPLOIEMENT = fiche('Wk');
export const GUARANTEE_V4_DEPLOIEMENT = fiche('G');
export const SKINS_V4_DEPLOIEMENT = fiche('K');
export const ROLLS_V4_DEPLOIEMENT = fiche('R');
export const SLOTS_V4_DEPLOIEMENT = fiche('S');

/** the games RETIRED FROM SALE: still read (history, pending settles, claims), never offered to pay. The TBLOCK skins contract of
 *  2026-11-22 is passed by the caller (skins-tblock.js names it; this module does not import that one to stay below it). */
export const RETIRES_V3 = Object.freeze([adr(ROLLS_V3_DEPLOIEMENT && ROLLS_V3_DEPLOIEMENT.game), adr(SLOTS_V3_DEPLOIEMENT && SLOTS_V3_DEPLOIEMENT.game), adr(A3.K)].filter(Boolean));
/** true only for a V4 game: the ONLY contracts the app asks a player to pay for a skin, a roll or a spin */
export function offertALaVente(contrat, autresRetires = []) {
  const c = adr(contrat);
  if (!c || !JEUX_V4_LIVE) return false;
  if (RETIRES_V3.includes(c) || (autresRetires || []).map(bas).includes(c)) return false;
  return c === SKINS_V4 || c === ROLLS_V4 || c === SLOTS_V4;
}

/* ── the contracts' rules, as numbers ── */
/** the constructor figures of K, R and S as the frozen pack has them (economie-v4-pack-deploiement.js PACK_V4.params, 246 KB, is not
 *  imported by pages): test-switch-v4-20261123.mjs checks every one equals the frozen record. No address here. */
export const PARAMS_V4 = Object.freeze({
  skinsMintUsdE18: 1_000_000_000_000_000_000n, skinsFeeBps: 1000n, rollsPriceUsdE18: 500_000_000_000_000_000n, slotsPriceUsdE18: 500_000_000_000_000_000n,
  gameFeeBps: 1000n, potShareBps: 5000n, gameMaxPriceAge: 21600, prize5Bps: 5000, prize4Bps: 1000, prize3Bps: 200, prize2Bps: 20, minScore: 2,
  shareBps: Object.freeze([0, 0, 0, 50, 150, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 4000, 5000]),
});
export const SETTLE_WINDOW_V4 = 8000;
export const TARGET_DELAY_V4 = 2;
export const MAX_BATCH_V4 = 10;
/** the cap the app passes: the price read now + 2 % (a price refresh between the read and the block never makes the play revert,
 *  and the contract still pulls only what is due) */
export const MARGE_CAP_BPS = 200n;

/** the contracts' own rounding: ceil(usdE18 * 1e18 / priceE18) — BlockRollsTB.rollPrice / BlockSlotsTB.spinPrice / BlockSkinsTB2.mintPrice */
export function prixTblock(usdE18, prixE18) {
  const u = positif(usdE18, 'the dollar price'), p = BigInt(prixE18);
  if (p <= 0n) throw new Error('no TBLOCK price: the contract refuses (NoPrice)');
  return (u * 10n ** 18n + p - 1n) / p;
}
/** the stored price is usable only when it is above 0 and not older than maxAgeS (the contract's StalePrice gate) */
export function prixFrais({ prixE18, priceSetAt, maintenantSec, maxAgeS }) {
  const p = BigInt(prixE18), at = BigInt(priceSetAt), t = BigInt(maintenantSec), m = BigInt(maxAgeS);
  if (p <= 0n) return { ok: false, code: 'NoPrice' };
  const age = t > at ? t - at : 0n;
  return age > m ? { ok: false, code: 'StalePrice', age } : { ok: true, age };
}
/** the cap for `due`: due + MARGE_CAP_BPS (rounded up, so never under due) */
export function capTblock(due, bps = MARGE_CAP_BPS) {
  const d = positif(due, 'the amount due'), b = BigInt(bps);
  if (b < 0n || b > 1000n) throw new Error('the margin is 0 to 10 %');
  return (d * (10000n + b) + 9999n) / 10000n;
}
/** what the contract does with a cap: AboveYourCap when due > cap */
export function capRespecte(due, cap) { return BigInt(due) <= BigInt(cap); }
/** rolls / slots: n x unit (the contract's _open / spin) */
export function duPour(unit, n) {
  const k = Number(n);
  if (!Number.isInteger(k) || k < 1 || k > MAX_BATCH_V4) throw new Error('1 to ' + MAX_BATCH_V4 + ' plays in one go');
  return positif(unit, 'the unit price') * BigInt(k);
}
/** the split of a payment (splitOf): fee, pot, vault — made on ONE play and multiplied, as the contract does */
export function partage(due, n = 1, { feeBps = 1000n, potShareBps = 5000n } = {}) {
  const k = BigInt(n), unit = BigInt(due) / k;
  const fee = (unit * BigInt(feeBps)) / 10000n, rest = unit - fee, pot = (rest * BigInt(potShareBps)) / 10000n;
  return { fee: fee * k, pot: pot * k, vault: (rest - pot) * k };
}

/* ── selectors (forge inspect … methodIdentifiers: checked by test-switch-v4-20261123.mjs against the compiled ABIs) ── */
export const SEL_V4 = Object.freeze({
  approve: strip(selecteur('approve(address,uint256)')),
  allowance: strip(selecteur('allowance(address,address)')),
  balanceOf: strip(selecteur('balanceOf(address)')),
  roll: strip(selecteur('roll(uint8[5],uint256)')),
  rollMany: strip(selecteur('rollMany(uint8[5][],uint256)')),
  spin: strip(selecteur('spin(uint256,uint256)')),
  mint: strip(selecteur('mint(address,uint64,uint256)')),
  settle: strip(selecteur('settle(uint256)')),
  settleMany: strip(selecteur('settleMany(uint256[])')),
  rollPrice: strip(selecteur('rollPrice()')),
  spinPrice: strip(selecteur('spinPrice()')),
  mintPrice: strip(selecteur('mintPrice()')),
  wired: strip(selecteur('wired()')),
  pot: strip(selecteur('pot()')),
  TBLOCK: strip(selecteur('TBLOCK()')),
  SETTLE_WINDOW: strip(selecteur('SETTLE_WINDOW()')),
  playOf: strip(selecteur('playOf(uint256,address)')),
  currentEpoch: strip(selecteur('currentEpoch()')),
  claim: strip(selecteur('claim(uint256)')),
  owed: strip(selecteur('owed(uint256,address)')),
});
export const TOPIC_V4 = Object.freeze({
  Rolled: topic('Rolled(uint256,address,uint8[5],uint256,bool,uint256,uint256)'),
  RollSettled: topic('Settled(uint256,address,bytes32,uint8[5],uint8,uint256,uint256)'),
  Spun: topic('Spun(uint256,address,uint256,uint256,uint256)'),
  SpinSettled: topic('Settled(uint256,address,bytes32[3],uint8[5][3],uint8,uint256,uint256,uint256)'),
  TblockPaid: topic('TblockPaid(address,uint256,uint256,uint256,uint256,uint256)'),
  MintPaid: topic('MintPaid(uint256,address,uint256,uint256,uint256,uint256)'),
});

/* ── the calls (UNSIGNED) ── */
const appel = (to, sel, args, role) => ({ to: wa(to) && adr(to), data: '0x' + sel + args.join(''), value: '0x0', role });
/** approve(spender, amount) EXACT on TBLOCK — never unlimited, never 0 here */
export function appelApprouver(tblock, spender, montant, role = 'approve exactly this TBLOCK for the game') {
  const m = positif(montant, 'the amount');
  if (m >= (1n << 255n)) throw new Error('never an unlimited approval');
  return appel(tblock, SEL_V4.approve, [wa(spender), w(m)], role);
}
/** abi.encode(uint8[5]) — the guess traits within their ranges (BANDS 6, ORBITS 10, FACETS 19, MATERIALS 9, ORNAMENTS 8) */
export function motsGuess(guess) {
  const g = Array.isArray(guess) ? guess.map(Number) : [];
  const max = [6, 10, 19, 9, 8];
  if (g.length !== 5 || g.some((x, i) => !Number.isInteger(x) || x < 0 || x >= max[i])) throw new Error('a guess is 5 traits within their ranges');
  return g.map((x) => w(x)).join('');
}
export function appelRoll(jeu, guess, cap) { return appel(jeu, SEL_V4.roll, [motsGuess(guess), w(positif(cap, 'the TBLOCK cap'))], 'roll, paid in TBLOCK'); }
export function appelRollMany(jeu, guesses, cap) {
  const g = Array.from(guesses || []);
  if (g.length < 1 || g.length > MAX_BATCH_V4) throw new Error('1 to ' + MAX_BATCH_V4 + ' rolls in one go');
  /* (uint8[5][] guesses, uint256 maxTblock): head = offset 0x40, cap; tail = length, then 5 words per guess */
  return appel(jeu, SEL_V4.rollMany, [w(64), w(positif(cap, 'the TBLOCK cap')), w(g.length), ...g.map(motsGuess)], g.length + ' rolls, paid in TBLOCK');
}
export function appelSpin(jeu, n, cap) {
  const k = Number(n);
  if (!Number.isInteger(k) || k < 1 || k > MAX_BATCH_V4) throw new Error('1 to ' + MAX_BATCH_V4 + ' spins in one go');
  return appel(jeu, SEL_V4.spin, [w(k), w(positif(cap, 'the TBLOCK cap'))], (k > 1 ? k + ' spins' : 'spin') + ', paid in TBLOCK');
}
export function appelSettle(jeu, id) { return appel(jeu, SEL_V4.settle, [w(positif(id, 'the id'))], 'settle'); }
export function appelSettleMany(jeu, ids) {
  const l = Array.from(ids || []).map((x) => positif(x, 'an id'));
  if (!l.length || l.length > 50) throw new Error('1 to 50 ids');
  const tri = [...l].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return appel(jeu, SEL_V4.settleMany, [w(32), w(tri.length), ...tri.map(w)], 'settle ' + tri.length);
}

/**
 * THE TBLOCK PLAN of a roll batch, a spin batch or a skin mint: `unit` = rollPrice() / spinPrice() / mintPrice() READ now (the
 * contract's own rounding of the stored price), n plays, cap = due + 2 %. An exact approve of the cap when the allowance is short,
 * then the play. `genre` = 'roll' | 'spin'. Returns { etat, due, cap, appels } — PRET or REFUSE with a plain reason.
 */
export function planJeuTblock({ genre, jeu, tblock, unit, n = 1, guesses = null, autorise = 0n, solde = null, margeBps = MARGE_CAP_BPS }) {
  if (!offertALaVente(jeu)) return { etat: 'REFUSE', pourquoi: 'this game is not on sale' };
  let due, cap;
  try { due = duPour(unit, n); cap = capTblock(due, margeBps); } catch (e) { return { etat: 'REFUSE', pourquoi: String(e.message || e) }; }
  if (solde !== null && BigInt(solde) < cap) return { etat: 'REFUSE', sansFonds: true, due, cap, pourquoi: 'this wallet holds less TBLOCK than the price shown' };
  const appels = [];
  if (BigInt(autorise) < cap) appels.push(appelApprouver(tblock, jeu, cap, 'approve exactly ' + cap + ' TBLOCK units for the game'));
  if (genre === 'roll') {
    const g = Array.from(guesses || []);
    if (g.length !== Number(n)) return { etat: 'REFUSE', pourquoi: 'one guess per roll' };
    appels.push(g.length === 1 ? appelRoll(jeu, g[0], cap) : appelRollMany(jeu, g, cap));
  } else if (genre === 'spin') appels.push(appelSpin(jeu, n, cap));
  else return { etat: 'REFUSE', pourquoi: 'roll or spin only' };
  return { etat: 'PRET', due, cap, appels, exigeAtomique: false };
}

/** the USDC to swap so that the swap's MINIMUM OUT covers the cap: from a probe quote (probeUsdc -> probeTblock, the planner's own
 *  devisUsdcVersTblock), the tolerance of the swap and a margin (1 %), rounded up, never under 0.01 USDC */
export function usdcPourCap({ cap, probeUsdc, probeTblock, toleranceBps = 100n, margeBps = 100n }) {
  const c = positif(cap, 'the cap'), pu = positif(probeUsdc, 'the probe'), pt = positif(probeTblock, 'the probe quote');
  const t = BigInt(toleranceBps), m = BigInt(margeBps);
  if (t < 0n || t >= 10000n || m < 0n || m > 2000n) throw new Error('tolerance out of range');
  const brut = (c * pu * 10000n * (10000n + m) + pt * (10000n - t) * 10000n - 1n) / (pt * (10000n - t) * 10000n);
  return brut < 10000n ? 10000n : brut;
}

/**
 * THE USDC PLAN: the swap plan of the app's planner (planRouteTblock USDC -> TBLOCK, its calls + its resume.recoitAuMoins), then
 * approve EXACTLY the cap to the game, then the play — ONE wallet batch (exigeAtomique). The batch is refused unless the swap's
 * GUARANTEED minimum out covers the cap. `sequentiel` = the same steps one by one for a wallet that cannot batch: before the approve
 * and the play the page re-reads the TBLOCK balance (verifier.soldeTblockAuMoins = cap) and stops if it is short.
 */
export function planJeuUsdc({ planSwap, planJeu, tblock }) {
  if (!planSwap || planSwap.etat !== 'PRET' || !Array.isArray(planSwap.appels) || !planSwap.appels.length) return { etat: 'REFUSE', pourquoi: (planSwap && planSwap.pourquoi) || 'the USDC to TBLOCK swap is not ready' };
  if (!planJeu || planJeu.etat !== 'PRET') return { etat: 'REFUSE', pourquoi: (planJeu && planJeu.pourquoi) || 'the play is not ready' };
  const r = planSwap.resume || {};
  if (bas(r.recoitDevise) !== bas(tblock)) return { etat: 'REFUSE', pourquoi: 'the swap does not buy TBLOCK' };
  let min; try { min = BigInt(r.recoitAuMoins); } catch (_) { min = 0n; }
  if (!(min > 0n)) return { etat: 'REFUSE', pourquoi: 'the swap has no minimum out' };
  if (min < planJeu.cap) return { etat: 'REFUSE', pourquoi: 'the swap minimum (' + min + ') does not cover the price cap (' + planJeu.cap + ')' };
  /* the play's approve is ALWAYS present on this path and exact (the swap gives fresh TBLOCK; an earlier allowance is not relied on) */
  const jeu = planJeu.appels[planJeu.appels.length - 1];
  const appro = appelApprouver(tblock, jeu.to, planJeu.cap, 'approve exactly ' + planJeu.cap + ' TBLOCK units for the game');
  const swap = planSwap.appels.map((a) => ({ to: bas(a.to), data: a.data, value: a.value || '0x0', role: a.role || 'swap USDC to TBLOCK' }));
  const appels = [...swap, appro, jeu];
  const sequentiel = [
    ...swap.map((a) => ({ appel: a, verifier: null })),
    { appel: appro, verifier: { soldeTblockAuMoins: planJeu.cap } },
    { appel: jeu, verifier: { soldeTblockAuMoins: planJeu.cap, autoriseAuMoins: planJeu.cap } },
  ];
  return { etat: 'PRET', exigeAtomique: true, due: planJeu.due, cap: planJeu.cap, swapAuMoins: min, usdc: r.paye != null ? BigInt(r.paye) : null,
    resteTblock: min - planJeu.due, appels, sequentiel };
}

/** before a sequential step: the balance / allowance re-read now must cover it (null = not read = stop) */
export function etapeAutorisee(verifier, { solde = null, autorise = null } = {}) {
  if (!verifier) return { ok: true };
  if (verifier.soldeTblockAuMoins != null && (solde === null || BigInt(solde) < BigInt(verifier.soldeTblockAuMoins))) return { ok: false, pourquoi: 'your TBLOCK balance does not cover the price yet: nothing more was sent' };
  if (verifier.autoriseAuMoins != null && (autorise === null || BigInt(autorise) < BigInt(verifier.autoriseAuMoins))) return { ok: false, pourquoi: 'the game allowance is not in place: nothing more was sent' };
  return { ok: true };
}

/** async: the whole USDC path with the app's planner (tblock-route.js planRouteTblock / devisUsdcVersTblock are passed in: this
 *  module stays below them). No interface fee on this swap: the game's own 10 % is the one fee of the batch. */
export async function planJeuPayeUsdc({ rpc, compte, planRoute, devis, planJeu, tblock, usdc, toleranceBps = 100n, maintenant = Date.now() }) {
  if (!adr(usdc) || !adr(tblock)) return { etat: 'REFUSE', pourquoi: 'the USDC and TBLOCK addresses are required' };
  if (!planJeu || planJeu.etat !== 'PRET') return { etat: 'REFUSE', pourquoi: (planJeu && planJeu.pourquoi) || 'the play is not ready' };
  const probe = 1_000_000n;
  const q = await devis({ rpc, montant: probe });
  if (!q || q.etat !== 'OK') return { etat: q && q.etat === 'NON_MESURE' ? 'NON_MESURE' : 'REFUSE', pourquoi: (q && q.pourquoi) || 'no USDC to TBLOCK quote' };
  const montant = usdcPourCap({ cap: planJeu.cap, probeUsdc: probe, probeTblock: BigInt(q.devis), toleranceBps });
  const planSwap = await planRoute({ rpc, compte, de: adr(usdc), vers: adr(tblock), montant, fraisBps: 0n, toleranceBps, maintenant });
  return planJeuUsdc({ planSwap, planJeu, tblock });
}

/* ── settle: the keeper settles; the player may settle himself once the keeper is late ── */
/** 'ATTENTE' (target not mined yet), 'REGLABLE' (settle now), 'EN_RETARD' (settleable and the keeper is late: show "Settle it
 *  yourself"), 'PERDU' (out of the window). retardBlocs = how long after the target the keeper is given (default 150 ≈ 30 s). */
export function etatReglementV4(targetBlock, tete, { fenetre = SETTLE_WINDOW_V4, retardBlocs = 150 } = {}) {
  const t = Number(targetBlock), h = Number(tete);
  if (!(h > t)) return 'ATTENTE';
  if (h > t + fenetre) return 'PERDU';
  return h > t + retardBlocs ? 'EN_RETARD' : 'REGLABLE';
}

/* ── journals: the new events (amounts are TBLOCK, 18 decimals) ── */
const mots = (d) => (strip(d).match(/.{64}/g) || []).map((x) => BigInt('0x' + x));
export function lireTblockPaid(logs, contrat) {
  const c = adr(contrat);
  return (logs || []).filter((l) => bas(l.address) === c && bas(l.topics && l.topics[0]) === TOPIC_V4.TblockPaid).map((l) => {
    const m = mots(l.data);
    return { payeur: '0x' + strip(l.topics[1]).slice(24).toLowerCase(), n: Number(m[0]), tblock: m[1], fee: m[2], pot: m[3], vault: m[4] };
  });
}
export function lireRolledV4(logs, contrat) {
  const c = adr(contrat);
  return (logs || []).filter((l) => bas(l.address) === c && bas(l.topics && l.topics[0]) === TOPIC_V4.Rolled).map((l) => {
    const m = mots(l.data);
    return { rollId: BigInt(l.topics[1]), joueur: '0x' + strip(l.topics[2]).slice(24).toLowerCase(), guess: m.slice(0, 5).map(Number), targetBlock: Number(m[5]), toPot: m[7], toDev: m[8] };
  });
}
export function lireSpunV4(logs, contrat) {
  const c = adr(contrat);
  return (logs || []).filter((l) => bas(l.address) === c && bas(l.topics && l.topics[0]) === TOPIC_V4.Spun).map((l) => {
    const m = mots(l.data);
    return { spinId: BigInt(l.topics[1]), joueur: '0x' + strip(l.topics[2]).slice(24).toLowerCase(), targetBlock: Number(m[0]), toPot: m[1], toDev: m[2] };
  });
}
export function lireSettledV4(logs, contrat) {
  const c = adr(contrat);
  return (logs || []).filter((l) => bas(l.address) === c && (bas(l.topics[0]) === TOPIC_V4.RollSettled || bas(l.topics[0]) === TOPIC_V4.SpinSettled)).map((l) => {
    const m = mots(l.data), roll = bas(l.topics[0]) === TOPIC_V4.RollSettled;
    return roll ? { genre: 'roll', id: BigInt(l.topics[1]), score: Number(m[6]), gainTblock: m[7], potApres: m[8] }
      : { genre: 'spin', id: BigInt(l.topics[1]), points: Number(m[18]), gainTblock: m[19], potApres: m[20] };
  });
}

/* ── the holders vaults to claim on: V4 (skins, rolls, spins this week on) and V3 (TAM art, Life), each with its weekly lock rewards
 *    and its price guarantee (V3 addresses come from economie-v3-pack-deploye.js) ── */
export const VAULTS_CLAIM = Object.freeze([
  Object.freeze({ cle: 'v4', vault: VAULT_V4, hebdo: WEEKLY_V4, garantie: GUARANTEE_V4, bloc: BLOC_V4.V, jeux: 'skins, rolls and spins' }),
  Object.freeze({ cle: 'v3', vault: adr(A3.V), hebdo: adr(A3.Wk), garantie: adr(A3.G), bloc: null, jeux: 'TAM art and Game of Life Block entries' }),
]);
export function appelPlayOf(vault, epoch, joueur) { return { to: adr(vault), data: '0x' + SEL_V4.playOf + w(epoch) + wa(joueur) }; }
export function appelClaimVault(vault, epoch) { return appel(vault, SEL_V4.claim, [w(positif(epoch, 'the week'))], 'claim this week'); }

/* ── copy (plain English, real numbers only) ── */
export const PHRASE_SKIN_COMPTE = 'A skin counts for the holders vault this week.';
export const PAY_WITH_TBLOCK = 'TBLOCK';
export const PAY_WITH_USDC = 'USDC';
export const PAY_WITH_OPTIONS = Object.freeze([PAY_WITH_TBLOCK, PAY_WITH_USDC]);
export function textePayerAvecV4(choix = PAY_WITH_TBLOCK) {
  return choix === PAY_WITH_USDC ? 'Pay with USDC · one batch: your USDC buys TBLOCK, then the game takes exactly its price in TBLOCK'
    : 'Pay with TBLOCK · from your wallet, at the price the hearts contract keeps';
}

/** the server / page probe: the game must answer wired() = true, TBLOCK() = the pack's TBLOCK, SETTLE_WINDOW() = 8000 (skins: no window) */
export async function sonderJeuV4({ rpc, jeu, tblock }) {
  const un = async (sel) => { const r = String(await rpc('eth_call', [{ to: jeu, data: '0x' + sel }, 'latest'])); if (!/^0x[0-9a-f]{64}$/i.test(r)) throw new Error('not one word'); return BigInt(r); };
  try {
    if (await un(SEL_V4.wired) !== 1n) return { ok: false, lu: true, pourquoi: 'the game is not wired to the holders vault' };
    const tb = '0x' + (await un(SEL_V4.TBLOCK)).toString(16).padStart(40, '0');
    if (tb !== bas(tblock)) return { ok: false, lu: true, pourquoi: 'the game does not take this TBLOCK' };
    if (jeu !== SKINS_V4) { const f = await un(SEL_V4.SETTLE_WINDOW); if (f !== BigInt(SETTLE_WINDOW_V4)) return { ok: false, lu: true, pourquoi: 'the settle window is not ' + SETTLE_WINDOW_V4 }; }
    return { ok: true, lu: true };
  } catch (e) { return { ok: false, lu: false, pourquoi: String((e && e.message) || e).slice(0, 160) }; }
}
