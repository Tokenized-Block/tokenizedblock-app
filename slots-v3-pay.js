/* slots-v3-pay.js — the app side of BlockSlotsV3 (contracts/src/BlockSlotsV3.sol), WRITTEN BUT NOT WIRED (2026-11-19).
 *   The live Spin takes USDC directly: until a BlockSlotsV3 is deployed AND its record is filled in below, the slots card keeps its
 *   USDC spin and nothing here is imported by app.html (test-slots-v3-pay-20261119.mjs checks both).
 *   Pure: no DOM, no network. Builds UNSIGNED calls only; the player's own wallet signs everything.
 * HOW A ROUTER SPIN IS PAID: approve EXACTLY n x the price in USDC to the TblockPayRouter, then n x ROUTER.pay(game, price, minOut,
 *   deadline, "") — one spin per pay. The router sends the game's dev cut (10 %) in USDC to its dev wallet and BUYS TBLOCK with the
 *   rest: half of it stays in the slots pot (TBLOCK), half goes to the holders vault. minOut = a FRESH quote x 0.99, refused under the
 *   router's own floor (economie-pack.js minimumDepuisDevis, the rule of TAM art, the skins and the rolls).
 * WHAT CHANGES FOR THE SCREEN (vs slots-plan.js, the live Spin): a prize is a SHARE of the pot (gainMaintenant), in TBLOCK; the pot,
 *   payouts, wonOf and Funded are TBLOCK (18 decimals); there is no acceptCapped and no "short" spin (a share never exceeds the pot);
 *   fund() takes TBLOCK. The faces, points, settle window, settle / settleMany selectors and the Spun / Settled / Expired events are
 *   the live ones (slots-plan.js reads them unchanged), EXCEPT the window: SETTLE_WINDOW = 8000 blocks (EIP-2935 history), not 256.
 * UNITS (review, info): Spun.toPot is the USDC SWAPPED to TBLOCK (not what entered the pot) and Spun.toDev the dev's USDC cut; Funded,
 *   Settled (payout, potAfter), pot() and wonOf() are TBLOCK, 18 decimals. RouterPaid gives the TBLOCK split of each payment.
 * PAY ONLY FROM THE PLAYER'S OWN ACCOUNT (review, info): the router credits its msg.sender, so the batch below is sent by the player's
 *   own wallet (an EOA, or an EIP-5792 batch of his own smart account), never through a shared multicall contract (the spin, its
 *   prize and its play would belong to that contract).
 * SETTLE ORDER (review L-1): a prize is a share of the pot at settle; planSettleV3 settles in ASCENDING id from target + 3, the keeper's
 *   rule (slots-regleur.js). */
import { selecteur, topic } from './keccak.js';
import { ROUTER, USDC, TBLOCK, minimumDepuisDevis, usdcEchange, DELAI_PAIEMENT_S } from './economie-pack.js';
import { distributionExacte, SPINS_MAX } from './slots-plan.js';

/* ⛔ EMPTY until a BlockSlotsV3 is deployed: { game, spinPrice, devBps, potShareBps, shareBps: [16], bloc } from its receipt — the record
 *   lives in slots-v3-deploiement.js (2026-11-19: wired; the server serves it only once read on chain, spin-actif.js sonderV3) */
import { SLOTS_V3_DEPLOIEMENT } from './slots-v3-deploiement.js';
export { SLOTS_V3_DEPLOIEMENT };

export const PAY_WITH_TODAY = 'Pay with: USDC';
/* 2026-11-19: the line says where the USDC goes: it BUYS TBLOCK, part kept in the pot, the rest sent to the holders vault (POT_SHARE_BPS) */
export const PAY_WITH_ROUTER = 'Pay with: USDC → TBLOCK · your USDC buys TBLOCK for the pot and the holders';
/** the gas headroom of each router pay() (+30 %, bps): the V3 pack rehearsal saw pay() revert at the node's own eth_estimateGas
 *   (PlayGasTooLow: the game's record call needs its full gas after the swap); the app's senders read `margeGazBps` on a call */
export const MARGE_GAZ_PAY_BPS = 13000;
export const MAX_POT_SHARE_BPS = 5000;
export const MAX_PRIZE_BPS = 5000;
/** review M-2: the contract's SETTLE_WINDOW (blocks after the target); the live Spin's 256 does not apply here */
export const FENETRE_V3 = 8000;
export const EV_ROUTER_PAID = 'RouterPaid(address,uint256,uint256,uint256,uint256,uint256,uint256,uint256)';

const ADR = /^0x[0-9a-f]{40}$/;
const adr = (x) => { const s = String(x || '').toLowerCase(); return ADR.test(s) ? s : null; };
const strip = (h) => String(h).replace(/^0x/, '');
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => { const s = adr(a); if (!s) throw new Error('a whole address is required'); return s.slice(2).padStart(64, '0'); };
const SEL_APPROVE = strip(selecteur('approve(address,uint256)'));
const SEL_PAY = strip(selecteur('pay(address,uint256,uint256,uint256,bytes)'));
const SEL_FUND = strip(selecteur('fund(uint256)'));

/** the constructor's table rule: 16 shares, non-decreasing, the top one 1 .. 50 % */
export function tableValide(t) {
  if (!Array.isArray(t) || t.length !== 16) return false;
  try {
    const b = t.map((x) => BigInt(x));
    if (b.some((x) => x < 0n || x > 0xffffn)) return false;
    for (let k = 1; k < 16; k++) if (b[k] < b[k - 1]) return false;
    return b[15] > 0n && b[15] <= BigInt(MAX_PRIZE_BPS);
  } catch (_) { return false; }
}

/** a record is usable only when the game address is whole, the price positive, the cuts within the contract's bounds, the table valid */
export function deploiementValide(d) {
  if (!d || typeof d !== 'object' || !adr(d.game)) return false;
  try {
    if (!(BigInt(d.spinPrice) > 0n)) return false;
    const dev = BigInt(d.devBps), pot = BigInt(d.potShareBps);
    if (dev < 0n || dev > 1000n || pot <= 0n || pot > BigInt(MAX_POT_SHARE_BPS)) return false;
  } catch (_) { return false; }
  return tableValide(d.shareBps);
}

/** the line under the Spin button: the router copy ONLY when the game paid that way is deployed (its record is valid) */
export function textePayerAvec(d = SLOTS_V3_DEPLOIEMENT) {
  return deploiementValide(d) ? PAY_WITH_ROUTER : PAY_WITH_TODAY;
}

/** what one spin's TBLOCK becomes, as the contract splits it (splitOf): toPot rounded down, toDest the rest */
export function partageSpin(tblockOut, potShareBps) {
  const o = BigInt(tblockOut), toPot = (o * BigInt(potShareBps)) / 10000n;
  return { toPot, toDest: o - toPot };
}

/** what `points` would win if settled now: pot x shareBps[points] / 10000 (TBLOCK raw); null when the pot is not read */
export function gainMaintenant(pot, points, shareBps) {
  if (pot === null || pot === undefined) return null;
  const k = Number(points);
  if (!Number.isInteger(k) || k < 0 || k > 15) return 0n;
  return (BigInt(pot) * BigInt(shareBps[k])) / 10000n;
}

/**
 * the exact expected share of the pot one spin wins (the contract's expectedShareNumerator, under the same assumption: keccak bytes
 * uniform): { num, den } with share = num / den in bps; partBpsMillioniemes = the share x 1e6 rounded down (25.601154 bps -> 25601154);
 * probGainBps = the spins that win something, rounded to the nearest; potEquilibre = 1 / share: at rest the pot holds that many times
 * what one spin puts in (the pot share of one spin's TBLOCK).
 */
export function esperancePart(shareBps) {
  const { num, den } = distributionExacte();
  const t = shareBps.map((x) => BigInt(x));
  const e = num.reduce((s, v, k) => s + v * t[k], 0n);
  const g = num.reduce((s, v, k) => s + (t[k] > 0n ? v : 0n), 0n);
  return { num: e, den, partBpsMillioniemes: (e * 1000000n) / den, probGainBps: Number((g * 20000n + den) / (2n * den)),
    potEquilibre: e === 0n ? null : Number((den * 10000n * 10n) / e) / 10 };
}

/** the rule of the game, said plainly: what a spin costs, where each part goes, what a win is */
export function texteRegle(d = SLOTS_V3_DEPLOIEMENT) {
  if (!deploiementValide(d)) return null;
  const p = BigInt(d.spinPrice), dev = (p * BigInt(d.devBps)) / 10000n;
  const u = (x) => (Number(x) / 1e6).toFixed(2);
  const pot = Number(d.potShareBps) / 100;
  return 'A spin costs ' + u(p) + ' USDC: ' + u(dev) + ' USDC goes to TokenizedBlock and ' + u(p - dev) + ' USDC buys TBLOCK. '
    + pot + '% of that TBLOCK stays in the slots pot and ' + (100 - pot) + '% goes to the holders vault. '
    + 'A win is a share of the pot, paid in TBLOCK, never more than half of it. A spin not settled in time is lost: nothing is returned.';
}

/**
 * ONE batch for n spins (1..10): approve EXACTLY n x the price to the router, then n x ROUTER.pay(game, price, minOut, deadline, "").
 * `devis` = a fresh TBLOCK quote of usdcEchange(price, devBps) (ONE spin's swap); `plancher` = the router's minOutFloor of that amount,
 * read now. Every pay carries the same minOut (each spin's swap is 0.45 USDC: the later ones move the pool by a few ppm). Never an
 * unlimited approval; never another game than the record's.
 */
export function payBatchSlotsV3({ d = SLOTS_V3_DEPLOIEMENT, n = 1, devis, plancher, maintenantSec }) {
  if (!deploiementValide(d)) return { ok: false, why: 'the slots are paid in USDC on the current machine' };
  const k = Number(n);
  if (!Number.isInteger(k) || k < 1 || k > SPINS_MAX) return { ok: false, why: '1 to ' + SPINS_MAX + ' spins at a time' };
  const m = minimumDepuisDevis({ devis, plancher });
  if (!m.ok) return { ok: false, why: m.why };
  const t = Number(maintenantSec);
  if (!Number.isSafeInteger(t) || t <= 0) return { ok: false, why: 'the current time is required for the deadline' };
  const prix = BigInt(d.spinPrice), deadline = BigInt(t + DELAI_PAIEMENT_S), game = adr(d.game);
  const pay = Object.freeze({ to: ROUTER, data: '0x' + SEL_PAY + wa(game) + w(prix) + w(m.minOut) + w(deadline) + w(5 * 32) + w(0), value: '0x0',
    margeGazBps: MARGE_GAZ_PAY_BPS });
  return { ok: true, minOut: m.minOut, swapped: usdcEchange(prix, d.devBps), appels: Object.freeze([
    Object.freeze({ to: USDC, data: '0x' + SEL_APPROVE + wa(ROUTER) + w(prix * BigInt(k)), value: '0x0' }),
    ...new Array(k).fill(pay),
  ]) };
}

/** fund the pot with TBLOCK (anyone, no way back): approve EXACTLY the amount to the game, then fund(amount) */
export function planFundTblock({ d = SLOTS_V3_DEPLOIEMENT, montant }) {
  if (!deploiementValide(d)) return { ok: false, why: 'no router slots machine to fund' };
  let a; try { a = BigInt(montant); } catch (_) { return { ok: false, why: 'the amount is a raw TBLOCK integer' }; }
  if (a <= 0n) return { ok: false, why: 'the amount must be > 0' };
  const g = adr(d.game);
  return { ok: true, appels: Object.freeze([
    Object.freeze({ to: String(TBLOCK).toLowerCase(), data: '0x' + SEL_APPROVE + wa(g) + w(a), value: '0x0' }),
    Object.freeze({ to: g, data: '0x' + SEL_FUND + w(a), value: '0x0' }),
  ]) };
}

/** every RouterPaid of a receipt: [{ payer, spinId, usdcIn, devUsdc, tblockBought, toPot, toDest, playRecorded }] */
export function lireRouterPaidTous(logs, contrat) {
  const t0 = topic(EV_ROUTER_PAID), c = adr(contrat);
  return (logs || []).filter((l) => adr(l.address) === c && String(l.topics?.[0] || '').toLowerCase() === t0).map((l) => {
    const m = (strip(l.data || '').match(/.{64}/g) || []).map((x) => BigInt('0x' + x));
    if (m.length !== 6 || !l.topics[2]) return null;
    return { payer: '0x' + String(l.topics[1]).slice(-40).toLowerCase(), spinId: BigInt(l.topics[2]), usdcIn: m[0], devUsdc: m[1],
      tblockBought: m[2], toPot: m[3], toDest: m[4], playRecorded: m[5] };
  }).filter(Boolean);
}

/** a raw TBLOCK amount (18 decimals) as text, ROUNDED DOWN (never more than held): 1234567890000000000000n -> '1,234.56';
 *   under 1 TBLOCK, up to 6 decimals ('0.000123'); a positive amount under 0.000001 -> 'under 0.000001'; 0n -> '0' */
export function tblockTexte(raw) {
  const v = BigInt(raw);
  if (v < 0n) throw new Error('a TBLOCK amount is never negative');
  if (v === 0n) return '0';
  const ent = v / 10n ** 18n, frac = (v % 10n ** 18n).toString().padStart(18, '0');
  if (ent > 0n) { const f = frac.slice(0, 2).replace(/0+$/, ''); return ent.toLocaleString('en-US') + (f ? '.' + f : ''); }
  const f = frac.slice(0, 6).replace(/0+$/, '');
  return f ? '0.' + f : 'under 0.000001';
}
/** a share in bps as a percent: 5000 -> '50%', 150 -> '1.5%', 50 -> '0.5%' */
export const partTexte = (bps) => String(Number(bps) / 100) + '%';
/** a USD estimate of a TBLOCK amount at a MEASURED price (USD per TBLOCK, a positive finite number); null without one (never a guess) */
export function usdEstime(raw, usdParTblock) {
  const p = Number(usdParTblock);
  if (!(p > 0) || !Number.isFinite(p)) return null;
  const x = (Number(BigInt(raw) / 10n ** 12n) / 1e6) * p;
  return x >= 0.01 ? '$' + x.toFixed(2) : 'under $0.01';
}
/**
 * review L-1: the settleMany of the spins settleable at head `tete` (target + 3 <= tete + 1 <= target + FENETRE_V3, the tx lands at
 * tete + 1 at the earliest), in ASCENDING id. `spins` = [{ id, targetBlock }] (pending ones, read from the chain). null when none.
 */
export function planSettleV3({ d = SLOTS_V3_DEPLOIEMENT, spins, tete }) {
  if (!deploiementValide(d)) return null;
  const h = BigInt(tete);
  const ids = (spins || []).filter((x) => { const t = BigInt(x.targetBlock); return h >= t + 2n && h + 1n <= t + BigInt(FENETRE_V3); })
    .map((x) => BigInt(x.id)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (!ids.length) return null;
  const sel = strip(selecteur('settleMany(uint256[])'));
  return Object.freeze({ to: adr(d.game), data: '0x' + sel + w(32) + w(ids.length) + ids.map((x) => w(x)).join(''), value: '0x0', ids });
}
/** the selectors the app reads on a BlockSlotsV3 (review M-1 / M-1b): wired() gates fund(), lastPaidAt() starts the sweep's idle delay */
export const SELECTEURS_V3 = Object.freeze({ 'wired()': strip(selecteur('wired()')), 'lastPaidAt()': strip(selecteur('lastPaidAt()')) });

/** rows of the V3/V4 prize table: skip impossible point totals; wins are omitted when the pot is empty (the page says so once). */
export function lignesTableSlotsV3(pot, shareBps, num) {
  const lu = pot !== null && pot !== undefined;
  const vide = lu && BigInt(pot) === 0n;
  const rows = [];
  for (let k = 0; k < num.length; k++) {
    if (num[k] === 0n) continue;
    const g = gainMaintenant(pot, k, shareBps);
    const wins = !lu ? 'not read' : (vide ? null : (g === null ? 'not read' : tblockTexte(g) + ' TBLOCK'));
    rows.push({ points: k, shareBps: shareBps[k], part: partTexte(shareBps[k]), gain: g, wins });
  }
  return { rows, potVide: vide, potLu: lu };
}
