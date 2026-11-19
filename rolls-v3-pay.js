/* rolls-v3-pay.js — the app side of BlockRollsV3 (contracts/src/BlockRollsV3.sol), WRITTEN BUT NOT WIRED (2026-11-19).
 *   The deployed games take USDC directly: until a BlockRollsV3 is deployed AND its deployment record is filled in below, the Game tab
 *   keeps "Pay with: USDC" (app.html #payerSeul) and nothing here is imported by app.html (test-rolls-v3-pay-20261119.mjs checks both).
 *   Pure: no DOM, no network. Builds UNSIGNED calls only; the player's own wallet signs everything.
 * HOW A ROUTER ROLL IS PAID: approve EXACTLY the price in USDC to the TblockPayRouter, then ROUTER.pay(port, price, minOut, deadline,
 *   data). The port is the game's price port (ROLL_PORT 0.50 USDC, PASS_PORT 10 USDC). The router sends the game's dev cut (10 %) in
 *   USDC to its dev wallet and BUYS TBLOCK with the rest: half of it stays in the game's TBLOCK pot (prizes), half goes to the holders
 *   vault. minOut = a FRESH quote x 0.99, refused under the router's own floor (economie-pack.js minimumDepuisDevis, the same rule as
 *   TAM art and the skins).
 * ⛔ review F8: these calls go ONLY from the player's own account (an EOA, or an EIP-5792 wallet_sendCalls of his own smart account),
 *   NEVER through a shared multicall contract: the router pays its msg.sender, so the roll, the pass and the play would be the multicall's.
 * ⛔ review F7: once deployed, the journal reads the game's Settled.payout as TBLOCK (journal-jeu.js contrats.rollsV3), the agent plans
 *   through planRollAgent's v3 path (jeu-agent.js), and a roll settles within FENETRE_V3 = 8000 blocks (EIP-2935), not 256. */
import { selecteur } from './keccak.js';
import { ROUTER, USDC, minimumDepuisDevis, usdcEchange, DELAI_PAIEMENT_S } from './economie-pack.js';
import { planRollsRouteur, planPassRouteur } from './blockrolls-plan.js';

/** ⛔ EMPTY until a BlockRollsV3 is deployed: { game, rollPort, passPort, rollPrice, passPrice, devBps, bloc } from its receipt */
export const ROLLS_V3_DEPLOIEMENT = null;

/** the small line under the paid buttons */
export const PAY_WITH_TODAY = 'Pay with: USDC';
export const PAY_WITH_ROUTER = 'Pay with USDC · it buys TBLOCK for the holders';

const ADR = /^0x[0-9a-f]{40}$/;
const adr = (x) => { const s = String(x || '').toLowerCase(); return ADR.test(s) ? s : null; };
const strip = (h) => String(h).replace(/^0x/, '');
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => { const s = adr(a); if (!s) throw new Error('a whole address is required'); return s.slice(2).padStart(64, '0'); };
const SEL_APPROVE = strip(selecteur('approve(address,uint256)'));
const SEL_PAY = strip(selecteur('pay(address,uint256,uint256,uint256,bytes)'));

/** a deployment record is usable only when every address is whole and the prices are positive */
export function deploiementValide(d) {
  if (!d || typeof d !== 'object') return false;
  if (!adr(d.game) || !adr(d.rollPort) || !adr(d.passPort)) return false;
  try { return BigInt(d.rollPrice) > 0n && BigInt(d.passPrice) > 0n && BigInt(d.devBps) >= 0n && BigInt(d.devBps) <= 1000n; } catch (_) { return false; }
}

/** the line to show: the router copy ONLY when the game paid that way is deployed (its record is valid); otherwise today's line */
export function textePayerAvec(d = ROLLS_V3_DEPLOIEMENT) {
  return deploiementValide(d) ? PAY_WITH_ROUTER : PAY_WITH_TODAY;
}

/** abi.encode(uint8[5] guess) — the data BlockRollsV3 decodes for a paid roll; a pass sends no data */
export function dataGuess(guess) {
  const g = Array.isArray(guess) ? guess.map(Number) : [];
  const max = [6, 10, 19, 9, 8];
  if (g.length !== 5 || g.some((x, i) => !Number.isInteger(x) || x < 0 || x >= max[i])) throw new Error('a guess is 5 traits within their ranges');
  return g.map((x) => w(x)).join('');
}

/**
 * ONE batch for a router roll or pass: approve EXACTLY the price to the router, then ROUTER.pay(port, price, minOut, deadline, data).
 * `quoi` = 'roll' (data = the guess) or 'pass'. `devis` = a fresh TBLOCK quote of usdcEchange(price, devBps); `plancher` = the router's
 * minOutFloor of that amount, read now. Never an unlimited approval; never a port that is not the record's.
 */
export function payBatchRollsV3({ d = ROLLS_V3_DEPLOIEMENT, quoi, guess, devis, plancher, maintenantSec }) {
  if (!deploiementValide(d)) return { ok: false, why: 'the router rolls are not deployed yet: rolls are paid in USDC' };
  const port = quoi === 'roll' ? adr(d.rollPort) : quoi === 'pass' ? adr(d.passPort) : null;
  if (!port) return { ok: false, why: 'only a roll or a week pass is paid this way' };
  const prix = BigInt(quoi === 'roll' ? d.rollPrice : d.passPrice);
  const m = minimumDepuisDevis({ devis, plancher });
  if (!m.ok) return { ok: false, why: m.why };
  let data = '';
  try { data = quoi === 'roll' ? dataGuess(guess) : ''; } catch (e) { return { ok: false, why: e.message }; }
  const t = Number(maintenantSec);
  if (!Number.isSafeInteger(t) || t <= 0) return { ok: false, why: 'the current time is required for the deadline' };
  const deadline = BigInt(t + DELAI_PAIEMENT_S);
  const args = wa(port) + w(prix) + w(m.minOut) + w(deadline) + w(5 * 32) + w(data.length / 2) + data;
  return { ok: true, minOut: m.minOut, swapped: usdcEchange(prix, d.devBps), appels: Object.freeze([
    Object.freeze({ to: USDC, data: '0x' + SEL_APPROVE + wa(ROUTER) + w(prix), value: '0x0' }),
    Object.freeze({ to: ROUTER, data: '0x' + SEL_PAY + args, value: '0x0' }),
  ]) };
}

/**
 * N router rolls (1..10) on N guesses, or a pass, in blockrolls-plan's planner shape { etat, appels, prix, pourquoi }: approve EXACTLY the
 * total to the router, then one pay per roll. `devis` / `plancher` as payBatchRollsV3 (the quote and the router floor of ONE payment's
 * swapped USDC, read now); every roll carries the same minOut (quote x 0.99), so a later roll of the batch that buys less than that reverts
 * the whole batch, never a partial one.
 */
export function planRollsV3({ d = ROLLS_V3_DEPLOIEMENT, guesses, devis, plancher, maintenantSec }) {
  if (!deploiementValide(d)) return { etat: 'REFUSE', pourquoi: 'the router rolls are not deployed yet: rolls are paid in USDC', appels: [] };
  const m = minimumDepuisDevis({ devis, plancher });
  if (!m.ok) return { etat: 'REFUSE', pourquoi: m.why, appels: [] };
  const t = Number(maintenantSec);
  if (!Number.isSafeInteger(t) || t <= 0) return { etat: 'REFUSE', pourquoi: 'the current time is required for the deadline', appels: [] };
  return planRollsRouteur({ routeur: ROUTER, usdc: USDC, port: d.rollPort, prix: d.rollPrice, minOut: m.minOut, deadline: t + DELAI_PAIEMENT_S, guesses });
}
export function planPassV3({ d = ROLLS_V3_DEPLOIEMENT, devis, plancher, pass = null, maintenantSec }) {
  if (!deploiementValide(d)) return { etat: 'REFUSE', pourquoi: 'the router rolls are not deployed yet: the pass is paid in USDC', appels: [] };
  const m = minimumDepuisDevis({ devis, plancher });
  if (!m.ok) return { etat: 'REFUSE', pourquoi: m.why, appels: [] };
  const t = Number(maintenantSec);
  if (!Number.isSafeInteger(t) || t <= 0) return { etat: 'REFUSE', pourquoi: 'the current time is required for the deadline', appels: [] };
  return planPassRouteur({ routeur: ROUTER, usdc: USDC, port: d.passPort, prix: d.passPrice, minOut: m.minOut, deadline: t + DELAI_PAIEMENT_S, pass, maintenant: t });
}
