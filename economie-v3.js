/* economie-v3.js — where the holders vault V3 pack lives (Base, signed by the owner 2026-11-19, read back on two nodes by
 *   contracts/noter-deploiement-pack-v3.mjs) and the ONE switch the app reads to use it (v3-live.js V3_LIVE). Pure: no DOM, no network.
 * ⛔ NO ADDRESS IS TYPED HERE: the seven come from economie-v3-pack-deploye.js (the noter's record, from the receipts; 2 KB, so every page
 *   may import it). The frozen pack (economie-v3-pack-deploiement.js, 316 KB) and the contest record (hearts-contest-deploiement.js) are NOT
 *   imported here: the server reads the contest from its record, and the test checks it equals the pack's existants.contest and that the
 *   seven addresses are the pack's predicted ones. The first week V3 pays (START_EPOCH) is READ on chain where it matters.
 * WHAT SWITCHES (V3_LIVE true): TAM art (T) and Skins (K) are paid through the same TBLOCK payment router; Game of Life Block entries (E,
 *   $2) and revives (Rv, $1) are paid to the new entry contracts; the holders vault card and the claim page read the vault V (weeks >= its
 *   START_EPOCH), the price guarantee G and the weekly lock rewards Wk. The hearts stay on the earlier vault (V2): its weeks stay listed
 *   and claimable on claim.html, and the close keeper keeps closing them.
 * ⛔ ROLLS AND SPINS ARE NOT IN THIS PACK. Their V3 contracts are reserved slots of V, deployed later (CREATE2) and armed by armGame: they
 *   switch on through their OWN records (slots-v3-deploiement.js SLOTS_V3_DEPLOIEMENT, and the rolls record), never from here. */
import { ADRESSES_PACK_V3 as A3, PACK_V3_DEPLOYE as REC3 } from './economie-v3-pack-deploye.js';
import { V3_LIVE } from './v3-live.js';

export { V3_LIVE };
const ADR = /^0x[0-9a-f]{40}$/;
const adr = (x) => { const s = String(x || '').toLowerCase(); return ADR.test(s) ? s : null; };

export const TAM_V3 = adr(A3.T);
export const SKINS_V3 = adr(A3.K);
export const LIFE_ENTRY_V3 = adr(A3.E);
export const LIFE_REVIVE_V3 = adr(A3.Rv);
export const VAULT_V3 = adr(A3.V);
export const WEEKLY_V3 = adr(A3.Wk);
export const GUARANTEE_V3 = adr(A3.G);
/** the block of each creation receipt (the first block an index of that contract must read) */
export const BLOC_V3 = Object.freeze(Object.fromEntries(REC3.etapes.map((e) => [e.lettre, e.bloc])));
/** TAM art V3 and Skins V3 as deployment sheets { adresse, bloc }: the shape tam-plan.js adresseTam() and the indexes read */
export const TAM_V3_DEPLOIEMENT = Object.freeze({ adresse: TAM_V3, bloc: BLOC_V3.T });
export const SKINS_V3_DEPLOIEMENT = Object.freeze({ adresse: SKINS_V3, bloc: BLOC_V3.K });
/** the Life entry contracts as their deploy sheets ({ chaine, adresse, bloc, tx }), the shape life-entry-deploiement.js carries */
const fiche = (l) => { const e = REC3.etapes.find((x) => x.lettre === l); return Object.freeze({ chaine: REC3.chaine, adresse: adr(e.adresse), tx: e.tx, bloc: e.bloc }); };
export const LIFE_ENTRY_V3_DEPLOIEMENT = fiche('E');
export const LIFE_REVIVE_V3_DEPLOIEMENT = fiche('Rv');
export const GUARANTEE_V3_DEPLOIEMENT = fiche('G');
export const WEEKLY_V3_DEPLOIEMENT = fiche('Wk');

/** the record the app uses for a game: the V3 one when V3_LIVE, else the earlier one (live = false: nothing changes) */
export const choisir = (v3, avant, live = V3_LIVE) => (live && v3 ? v3 : avant);
