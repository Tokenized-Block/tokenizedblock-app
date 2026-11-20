/* rolls-v3-pay.js — the app side of BlockRollsV3 (contracts/src/BlockRollsV3.sol), slot 0 of the holders vault V3.
 *   2026-11-20: DEPLOYED and armed; its record is rolls-v3-deploiement.js (generated from the chain, two nodes). The server serves it to
 *   the app only once sonderRollsV3 (below) read its code and fixed rules on chain, equal to the record; until then the live BlockRolls
 *   stays served. The week pass exists in the contract, but the app never offers it (no button, no copy): planPassV3 is not used by it.
 *   Pure: no DOM, no network (sonderRollsV3 reads through an injected rpc). Builds UNSIGNED calls only; the player's wallet signs.
 * HOW A ROUTER ROLL IS PAID: approve EXACTLY the price in USDC to the TblockPayRouter, then ROUTER.pay(port, price, minOut, deadline,
 *   data). The port is the game's price port (ROLL_PORT 0.50 USDC, PASS_PORT 10 USDC). The router sends the game's dev cut (10 %) in
 *   USDC to its dev wallet and BUYS TBLOCK with the rest: half of it stays in the game's TBLOCK pot (prizes), half goes to the holders
 *   vault. minOut = a FRESH quote x 0.99, refused under the router's own floor (economie-pack.js minimumDepuisDevis, the same rule as
 *   TAM art and the skins).
 * ⛔ review F8: these calls go ONLY from the player's own account (an EOA, or an EIP-5792 wallet_sendCalls of his own smart account),
 *   NEVER through a shared multicall contract: the router pays its msg.sender, so the roll, the pass and the play would be the multicall's.
 * ⛔ review F7: once deployed, the journal reads the game's Settled.payout as TBLOCK (journal-jeu.js contrats.rollsV3), the agent plans
 *   through planRollAgent's v3 path (jeu-agent.js), and a roll settles within FENETRE_V3 = 8000 blocks (EIP-2935), not 256. */
import { selecteur, keccak256Hex } from './keccak.js';
import { ROUTER, USDC, TBLOCK, minimumDepuisDevis, usdcEchange, DELAI_PAIEMENT_S } from './economie-pack.js';
import { planRollsRouteur, planPassRouteur } from './blockrolls-plan.js';
import { MARGE_GAZ_PAY_BPS } from './slots-v3-pay.js';

/** THE RECORD (generated from the chain): { chaine, game, bloc, tx, deployeur, codehash, rollPort, passPort, rollPrice, passPrice, devBps,
 *  potShareBps, prize5Bps..prize2Bps, minScore, settleWindow, sweepIdleS, ... } */
import { ROLLS_V3_DEPLOIEMENT } from './rolls-v3-deploiement.js';
export { ROLLS_V3_DEPLOIEMENT, MARGE_GAZ_PAY_BPS };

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
    Object.freeze({ to: ROUTER, data: '0x' + SEL_PAY + args, value: '0x0', margeGazBps: MARGE_GAZ_PAY_BPS }),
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
  return avecMarge(planRollsRouteur({ routeur: ROUTER, usdc: USDC, port: d.rollPort, prix: d.rollPrice, minOut: m.minOut, deadline: t + DELAI_PAIEMENT_S, guesses }));
}
export function planPassV3({ d = ROLLS_V3_DEPLOIEMENT, devis, plancher, pass = null, maintenantSec }) {
  if (!deploiementValide(d)) return { etat: 'REFUSE', pourquoi: 'the router rolls are not deployed yet: the pass is paid in USDC', appels: [] };
  const m = minimumDepuisDevis({ devis, plancher });
  if (!m.ok) return { etat: 'REFUSE', pourquoi: m.why, appels: [] };
  const t = Number(maintenantSec);
  if (!Number.isSafeInteger(t) || t <= 0) return { etat: 'REFUSE', pourquoi: 'the current time is required for the deadline', appels: [] };
  return avecMarge(planPassRouteur({ routeur: ROUTER, usdc: USDC, port: d.passPort, prix: d.passPrice, minOut: m.minOut, deadline: t + DELAI_PAIEMENT_S, pass, maintenant: t }));
}

/** every router pay() of a plan carries +30 % gas (MARGE_GAZ_PAY_BPS): the game's play record needs its full gas after the swap, and a
 *  pay() at the node's bare estimate was measured to revert. The app's senders read `margeGazBps` and NEVER put such a call in a wallet
 *  batch (wallet_sendCalls sets no per-call gas): the pay goes alone, from eth_sendTransaction with the margin (app.html envoyerAppels). */
function avecMarge(plan) {
  if (!plan || !Array.isArray(plan.appels)) return plan;
  return { ...plan, appels: plan.appels.map((a) => (adr(a.to) === adr(ROUTER) ? { ...a, margeGazBps: MARGE_GAZ_PAY_BPS } : a)) };
}

/* ══ 2026-11-20: the DEPLOYED BlockRollsV3, as the server serves it and the keeper settles it ══ */
const B = (x) => { try { return BigInt(x); } catch (_) { return null; } };
/** the record, checked whole, as one frozen descriptor; null = not usable (then the live BlockRolls stays served) */
export function rollsV3(rec = ROLLS_V3_DEPLOIEMENT) {
  if (!deploiementValide(rec) || !Number.isSafeInteger(rec.bloc) || rec.bloc <= 0) return null;
  if (Number(rec.chaine) !== 8453) return null;
  if (!Number.isSafeInteger(rec.settleWindow) || rec.settleWindow < 3 || rec.settleWindow > 8189) return null;
  if (!Number.isSafeInteger(rec.sweepIdleS) || rec.sweepIdleS <= 0) return null;
  if (!/^0x[0-9a-f]{64}$/.test(String(rec.codehash || ''))) return null;
  const parts = [rec.prize5Bps, rec.prize4Bps, rec.prize3Bps, rec.prize2Bps].map(Number);
  if (parts.some((x) => !Number.isInteger(x) || x < 0 || x > 5000) || !(parts[0] > 0)) return null;
  const pot = Number(rec.potShareBps);
  if (!Number.isInteger(pot) || pot <= 0 || pot > 5000) return null;
  if (!Number.isInteger(rec.minScore) || rec.minScore < 2 || rec.minScore > 5) return null;
  return Object.freeze({
    version: 3, contrat: adr(rec.game), bloc: rec.bloc, routeur: adr(ROUTER), tblock: adr(TBLOCK), rollPort: adr(rec.rollPort), passPort: adr(rec.passPort),
    rollPrice: String(B(rec.rollPrice)), passPrice: String(B(rec.passPrice)), devBps: Number(rec.devBps), potShareBps: pot,
    partsBps: Object.freeze({ 5: parts[0], 4: parts[1], 3: parts[2], 2: parts[3] }), minScore: rec.minScore,
    fenetre: rec.settleWindow, sweepIdleS: rec.sweepIdleS, codehash: rec.codehash,
  });
}
export const ROLLS_V3 = rollsV3();

/** the share of the pot (bps) a score wins, as the contract's prizeBpsFor */
export function partBps(v3, score) {
  const s = Number(score);
  if (!v3 || !Number.isInteger(s) || s < v3.minScore || s > 5) return 0;
  return Number(v3.partsBps[s] || 0);
}
/** what a score wins if settled now: pot x share / 10000 (TBLOCK raw), as payoutFor; null when the pot is not read */
export function gainV3(v3, pot, score) {
  if (pot === null || pot === undefined) return null;
  return (BigInt(pot) * BigInt(partBps(v3, score))) / 10000n;
}

const SIGS_SONDE = Object.freeze(['ROUTER()', 'TBLOCK()', 'ROLL_PRICE()', 'PASS_PRICE()', 'ROLL_PORT()', 'PASS_PORT()', 'DEV_BPS()', 'POT_SHARE_BPS()',
  'PRIZE5_BPS()', 'PRIZE4_BPS()', 'PRIZE3_BPS()', 'PRIZE2_BPS()', 'MIN_SCORE()', 'SETTLE_WINDOW()', 'SWEEP_IDLE()', 'wired()']);
export const APPELS_SONDE_ROLLS_V3 = Object.freeze(Object.fromEntries(SIGS_SONDE.map((s) => [s, selecteur(s)])));
const motDe = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return /^[0-9a-f]{64}$/i.test(m) ? BigInt('0x' + m) : null; };
const adrDe = (h) => { const m = motDe(h); return m === null ? null : '0x' + m.toString(16).padStart(40, '0'); };
export const hashDuCodeRolls = (code) => keccak256Hex(Uint8Array.from((String(code).slice(2).match(/../g) || []).map((x) => parseInt(x, 16))));

/**
 * Pure: do the values READ on chain match the record? lu = { code, 'SIG()': raw hex word, ... } (null = not read).
 * { ok: true } | { ok: false, lu: boolean, pourquoi } — lu false = a read failed (retry later), lu true = the chain says otherwise (refused).
 */
export function verifierRollsV3Lu(v3, lu) {
  if (!v3) return { ok: false, lu: true, pourquoi: 'no BlockRollsV3 record' };
  if (!lu || lu.code === null || lu.code === undefined) return { ok: false, lu: false, pourquoi: 'its code was not read' };
  if (!/^0x[0-9a-f]+$/i.test(String(lu.code)) || String(lu.code).length <= 2) return { ok: false, lu: true, pourquoi: 'no code at ' + v3.contrat };
  if (hashDuCodeRolls(lu.code) !== v3.codehash) return { ok: false, lu: true, pourquoi: 'the code at ' + v3.contrat + ' is not the code the record names (code hash)' };
  for (const s of SIGS_SONDE) if (motDe(lu[s]) === null) return { ok: false, lu: false, pourquoi: s + ' was not read' };
  const attendu = [['ROUTER()', 'a', v3.routeur], ['TBLOCK()', 'a', v3.tblock], ['ROLL_PORT()', 'a', v3.rollPort], ['PASS_PORT()', 'a', v3.passPort],
    ['ROLL_PRICE()', 'u', v3.rollPrice], ['PASS_PRICE()', 'u', v3.passPrice], ['DEV_BPS()', 'u', v3.devBps], ['POT_SHARE_BPS()', 'u', v3.potShareBps],
    ['PRIZE5_BPS()', 'u', v3.partsBps[5]], ['PRIZE4_BPS()', 'u', v3.partsBps[4]], ['PRIZE3_BPS()', 'u', v3.partsBps[3]], ['PRIZE2_BPS()', 'u', v3.partsBps[2]],
    ['MIN_SCORE()', 'u', v3.minScore], ['SETTLE_WINDOW()', 'u', v3.fenetre], ['SWEEP_IDLE()', 'u', v3.sweepIdleS], ['wired()', 'u', 1]];
  for (const [s, k, v] of attendu) {
    const x = k === 'a' ? adrDe(lu[s]) : motDe(lu[s]);
    if (k === 'a' ? x !== adr(v) : x !== BigInt(v)) return { ok: false, lu: true, pourquoi: s + ' is ' + String(x) + ', the record says ' + v
      + (s === 'wired()' ? ' (the holders vault does not list this game yet)' : '') };
  }
  return { ok: true };
}
/** reads the game through an injected `rpc(method, params)` and checks it (verifierRollsV3Lu); never throws */
export async function sonderRollsV3({ rpc, v3 = ROLLS_V3 }) {
  if (!v3) return { ok: false, lu: true, pourquoi: 'no BlockRollsV3 record' };
  let code = null; try { code = await rpc('eth_getCode', [v3.contrat, 'latest']); } catch (_) { code = null; }
  if (code === null || String(code).length <= 2) return verifierRollsV3Lu(v3, { code });
  const lu = { code };
  await Promise.all(SIGS_SONDE.map(async (s) => { try { lu[s] = await rpc('eth_call', [{ to: v3.contrat, data: APPELS_SONDE_ROLLS_V3[s] }, 'latest']); } catch (_) { lu[s] = null; } }));
  return verifierRollsV3Lu(v3, lu);
}

/* ── the words the app shows for the router rolls (the pass is never named: it is not offered) ── */
const pct = (bps) => String(Number(bps) / 100) + '%';
/** the rule of the router roll, said plainly */
export function texteRegleRollsV3(v3, usdcTexte) {
  if (!v3) return null;
  const p = BigInt(v3.rollPrice), dev = (p * BigInt(v3.devBps)) / 10000n;
  return 'Roll: each roll draws a new random face for you; the block after next draws its face; traits in common, out of 5. A roll costs '
    + usdcTexte(p) + ' USDC: ' + usdcTexte(dev) + ' USDC goes to TokenizedBlock and ' + usdcTexte(p - dev) + ' USDC buys TBLOCK; ' + pct(v3.potShareBps)
    + ' of that TBLOCK goes to the roll pot and the rest to the holders vault. A win is a share of the roll pot when it is settled, paid in TBLOCK: '
    + [5, 4, 3, 2].filter((s) => s >= v3.minScore).map((s) => s + '/5 wins ' + pct(v3.partsBps[s])).join(', ')
    + '. A roll not settled within ' + v3.fenetre + ' blocks is lost: nothing is returned. Without a wallet the roll is practice: no prize.';
}
