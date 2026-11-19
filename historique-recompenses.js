/* historique-recompenses.js — the history of every reward period, READ on Base (Phil 2026-11-14, item 4). Pure: reads go through an
 *   injected rpc(method, params); nothing is signed or sent. Used by rewards-history.html.
 * WHAT IS READ, per contract (addresses from the records only: economie-pack.js for V and R, lock-weekly-app.js for R2):
 *   - holders vault V (weeks of the hearts' clock): epochs(e) = (budget, paid, closedAt, closed, released) and totalPlayIn(e);
 *   - monthly R and weekly R2 lock rewards: pot(e), left(e), cut(e) (each wtCOIN, TBLOCK), totalWeight(e), playedWeight(e), closedAt(e),
 *     nextEpochToClose, nextEpochToRelease, currentEpoch, epochEnd(e).
 * WHAT IS SAID: for a closed, unreleased period of R / R2, claimed = pot - left - cut (exact from the views). Once released, what was not
 *   claimed went back to the contract's stock: the views no longer separate it, so "claimed" is then said as not read here, never guessed.
 *   A value that could not be read is null and the page says "not read". */
import { selecteur } from './keccak.js';
import * as EP from './economie-pack.js';
import * as LW from './lock-weekly-app.js';
/* 2026-11-15: the LP lock (TBlockLPLock), address from its deploy record (only once the record is final) */
import { LP_LOCK_DEPLOIEMENT } from './lp-lock-deploiement.js';

const S_ = (sig) => String(selecteur(sig)).replace(/^0x/, '');
const u = (x) => BigInt(x).toString(16).padStart(64, '0');
const ADR = /^0x[0-9a-f]{40}$/;
const adr = (x) => (ADR.test(String(x || '').toLowerCase()) ? String(x).toLowerCase() : null);
/* 2026-11-19 (V3 live): this history keeps reading the vault V2 and the earlier weekly lock rewards (their past periods); the V3 vault and
 *   the new weekly rewards have no closed period yet (their first close is 2026-11-25) and are not listed here yet */
export const V = adr(EP.VAULT), HEARTS = adr(EP.HEARTS), R = adr(EP.REWARDS), R2 = adr(LW.WEEKLY_V2);
export const LPL = LP_LOCK_DEPLOIEMENT && LP_LOCK_DEPLOIEMENT.pret === true ? adr(LP_LOCK_DEPLOIEMENT.adresse) : null;
export const MAX_PERIODES = 26;
/* the LP lock's grace after a week ends (TBlockLPLock MARK_GRACE, 6 days; test-historique-recompenses reads it from the source) */
export const LPL_GRACE_S = 518400n;

const SEL = Object.freeze({
  epochs: S_('epochs(uint256)'), totalPlayIn: S_('totalPlayIn(uint256)'), currentEpoch: S_('currentEpoch()'), epochEnd: S_('epochEnd(uint256)'),
  pot: S_('pot(uint256)'), left: S_('left(uint256)'), cut: S_('cut(uint256)'), totalWeight: S_('totalWeight(uint256)'), playedWeight: S_('playedWeight(uint256)'),
  closedAt: S_('closedAt(uint256)'), nextEpochToClose: S_('nextEpochToClose()'), nextEpochToRelease: S_('nextEpochToRelease()'),
  paid: S_('paid(uint256)'), rolledOver: S_('rolledOver(uint256)'), swept: S_('swept(uint256)'),
});
export { SEL };

const mot = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };

function lecteur(rpc) {
  const brut = async (to, sel, args = '') => { try { return await rpc('eth_call', [{ to, data: '0x' + sel + args }, 'latest']); } catch (_) { return null; } };
  const un = async (to, sel, args = '', i = 0) => mot(await brut(to, sel, args), i);
  const deux = async (to, sel, args = '') => { const h = await brut(to, sel, args); const a = mot(h, 0), b = mot(h, 1); return a === null || b === null ? null : { wtcoin: a, tblock: b }; };
  return { brut, un, deux };
}

/** the holders vault's weeks, newest first: { courant, semaines: [{ e, fin, joue, budget, paye, closedAt, ferme, libere, etat }] } */
export async function lireVault(rpc) {
  if (!V || !HEARTS) return { absent: true };
  const L = lecteur(rpc);
  const courant = await L.un(HEARTS, SEL.currentEpoch);
  if (courant === null) return { courant: null, semaines: [] };
  const semaines = [];
  for (let e = courant; e >= 0n && semaines.length < MAX_PERIODES; e--) {
    const [h, joue, fin] = await Promise.all([L.brut(V, SEL.epochs, u(e)), L.un(V, SEL.totalPlayIn, u(e)), L.un(HEARTS, SEL.epochEnd, u(e))]);
    const budget = mot(h, 0), paye = mot(h, 1), closedAt = mot(h, 2), ferme = mot(h, 3), libere = mot(h, 4);
    const lu = budget !== null && ferme !== null;
    semaines.push({ e, fin, joue, budget, paye, closedAt, ferme: lu ? ferme === 1n : null, libere: libere === null ? null : libere === 1n,
      etat: !lu ? 'NON_LU' : e === courant ? 'EN_COURS' : ferme === 1n ? (libere === 1n ? 'LIBEREE' : 'FERMEE') : 'A_FERMER' });
    if (e === 0n) break;
  }
  return { courant, semaines };
}

/** R or R2 periods, newest first: { courant, prochain, aLiberer, periodes: [{ k, fin, pot, reste, coupe, poidsTotal, poidsJoue, closedAt, reclame, etat }] } */
export async function lireLock(rpc, contrat) {
  const C = adr(contrat);
  if (!C) return { absent: true };
  const L = lecteur(rpc);
  const [courant, prochain, aLiberer] = await Promise.all([L.un(C, SEL.currentEpoch), L.un(C, SEL.nextEpochToClose), L.un(C, SEL.nextEpochToRelease)]);
  if (courant === null || prochain === null || aLiberer === null) return { courant, prochain, aLiberer, periodes: [] };
  const periodes = [];
  for (let k = courant; k >= 0n && periodes.length < MAX_PERIODES; k--) {
    const ferme = k < prochain, libere = k < aLiberer;
    const [fin, pot, reste, coupe, poidsTotal, poidsJoue, closedAt] = await Promise.all([L.un(C, SEL.epochEnd, u(k)), ferme ? L.deux(C, SEL.pot, u(k)) : null,
      ferme ? L.deux(C, SEL.left, u(k)) : null, ferme ? L.deux(C, SEL.cut, u(k)) : null, ferme ? L.un(C, SEL.totalWeight, u(k)) : null, L.un(C, SEL.playedWeight, u(k)),
      ferme ? L.un(C, SEL.closedAt, u(k)) : null]);
    let reclame = null;
    if (ferme && !libere && pot && reste && coupe) reclame = { wtcoin: pot.wtcoin - reste.wtcoin - coupe.wtcoin, tblock: pot.tblock - reste.tblock - coupe.tblock };
    periodes.push({ k, fin, pot, reste, coupe, poidsTotal, poidsJoue, closedAt, reclame,
      etat: k === courant ? 'EN_COURS' : !ferme ? 'A_FERMER' : libere ? 'LIBEREE' : 'FERMEE' });
    if (k === 0n) break;
  }
  return { courant, prochain, aLiberer, periodes };
}

/** the LP lock's weeks, newest first: { courant, semaines: [{ k, fin, pot, paye, poids, reporte, balaye, etat }] }.
 *   pot = harvested fees + deposits of week k (wtCOIN, TBLOCK); paye = what claims took out of it (paid(k)); poids = the weight that played
 *   and was counted (totalWeight(k): sum of sqrt(liquidity) x TBLOCK played). A pot rolled to a later week (nobody counted) reads 0 here and
 *   is said as rolled over. */
export async function lireLpLock(rpc) {
  if (!LPL) return { absent: true };
  const L = lecteur(rpc);
  const courant = await L.un(LPL, SEL.currentEpoch);
  if (courant === null) return { courant: null, semaines: [] };
  let maintenant = null;
  try { const b = await rpc('eth_getBlockByNumber', ['latest', false]); maintenant = b && b.timestamp ? BigInt(b.timestamp) : null; } catch (_) { maintenant = null; }
  const semaines = [];
  for (let k = courant; k >= 0n && semaines.length < MAX_PERIODES; k--) {
    const [fin, pot, paye, poids, ro, sw] = await Promise.all([L.un(LPL, SEL.epochEnd, u(k)), L.deux(LPL, SEL.pot, u(k)), L.deux(LPL, SEL.paid, u(k)), L.un(LPL, SEL.totalWeight, u(k)),
      L.un(LPL, SEL.rolledOver, u(k)), L.un(LPL, SEL.swept, u(k))]);
    const reporte = ro === null ? null : ro === 1n, balaye = sw === null ? null : sw === 1n;
    let etat;
    if (k === courant) etat = 'EN_COURS';
    else if (maintenant === null || fin === null || reporte === null || balaye === null) etat = 'NON_LU';
    else if (balaye) etat = 'BALAYEE';
    else if (reporte) etat = 'REPORTEE';
    else if (maintenant < fin + LPL_GRACE_S) etat = 'COMPTAGE';
    else etat = 'OUVERTE';
    semaines.push({ k, fin, pot, paye, poids, reporte, balaye, etat });
    if (k === 0n) break;
  }
  return { courant, semaines };
}

export async function lireTout(rpc) {
  const [v, r, h, lp] = await Promise.all([lireVault(rpc), lireLock(rpc, R), lireLock(rpc, R2), lireLpLock(rpc)]);
  return { v, r, h, lp };
}

export const NON_LU = 'not read';
export const ETATS = Object.freeze({ EN_COURS: 'running', A_FERMER: 'ended, not closed yet', FERMEE: 'closed', LIBEREE: 'closed, unclaimed part back in the stock', NON_LU: 'not read',
  /* the LP lock's weeks */
  COMPTAGE: 'ended, counting players (6 days)', OUVERTE: 'claims open', REPORTEE: 'nobody counted: moved to a later week', BALAYEE: 'closed, unclaimed part sent on' });
/** whether anyone was counted in an LP lock week (totalWeight > 0), or "not read". The raw weight (sqrt(liquidity) x TBLOCK played) means
 *   nothing to a reader, so it is not shown (review 2026-11-15). A week still in its 6 counting days says "nobody yet", never "nobody". */
export const poidsLp = (x, etat = null) => (x === null || x === undefined ? NON_LU : x > 0n ? 'yes' : etat === 'COMPTAGE' ? 'nobody yet' : 'nobody');
export const jour = (s) => (s === null || s === undefined ? NON_LU : new Date(Number(s) * 1000).toISOString().slice(0, 10));
export const tb = (x, d = 0) => (x === null || x === undefined ? NON_LU : EP.fmt(x, d) + ' TBLOCK');
export const wt = (x) => (x === null || x === undefined ? NON_LU : EP.fmt(x, 6) + ' wtCOIN');
/** a share of the locks' weight that played, in % (one decimal), or null */
export function partJoue(p) { if (p.poidsJoue === null || p.poidsTotal === null || p.poidsTotal === 0n) return null; return Number((p.poidsJoue * 1000n) / p.poidsTotal) / 10; }

/* 2026-11-15 (Phil: "on sait pas faire de APY reel"): the REALIZED yearly rate of a CLOSED period, for a lock counted at band 1x.
 *   The market already exists: TBLOCK trades against wtCOIN on its Uniswap v4 pool, wtCOIN against USDC on Aerodrome; the server
 *   reads both (tblock-hold.js tblockUsdAt, median of the wtCOIN/USDC pools) at GET /api/tblock/hold. No pool to create.
 *   rate = (pot in USD) / (played weight, in TBLOCK, in USD) x (365 / days of the period). Weight = locked x band, so a lock at band b
 *   earned b times this. Prices are TODAY's (the period's own prices would need an archive read): said on the page.
 *   PAST, never a promise. null when anything is missing, the period is not closed, or nobody played (no division by zero). */
export const JOURS_PERIODE = Object.freeze({ hebdo: 7, mensuel: 30 });
export function aprRealise(p, { jours, tblockUsd, wtcoinUsd }) {
  if (!p || !(p.etat === 'FERMEE' || p.etat === 'LIBEREE') || !p.pot || p.poidsJoue === null || p.poidsJoue === undefined || p.poidsJoue <= 0n) return null;
  if (!(tblockUsd > 0) || !(wtcoinUsd > 0) || !(jours > 0)) return null;
  const e18 = (x) => Number(x) / 1e18;
  const potUsd = e18(p.pot.tblock) * tblockUsd + e18(p.pot.wtcoin) * wtcoinUsd;
  const baseUsd = e18(p.poidsJoue) * tblockUsd;
  if (!(baseUsd > 0)) return null;
  return Math.round((potUsd / baseUsd) * (365 / jours) * 10000) / 100;
}
