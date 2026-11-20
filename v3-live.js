/* v3-live.js — ONE switch and ONE sentence for "what counts as play for the holders vault" (Phil 2026-11-19: write it once, as if the
 *   new holders vault were already live; no second pass after the signature).
 * ⛔ V3_LIVE flips to true ONLY in the release that switches the games to the new holders vault, after Phil's signed pack was read back
 *   on two nodes (contracts/noter-deploiement-pack-v3.mjs). Before that, the true sentence is the one of the live vault (hearts, TAM art):
 *   a player paying the old Life / skin contracts today must not read that it counts.
 * 2026-11-19: the pack was signed and read back (economie-v3-pack-deploye.js, 95 checks on two nodes): V3_LIVE = true. */
export const V3_LIVE = true;
/** ⛔ ONE LINE: true ONLY in the release where the rolls V3 and the slots V3 are deployed (CREATE2), armed in the vault (armGame) and their
 *  records filled (the rolls record, slots-v3-deploiement.js). Until then a roll or a spin is NOT play for the vault: no sentence says so.
 *  2026-11-20: both deployed (CREATE2), armed (vault slotActive(0) and (1) = true, read on two nodes) and their records generated from the
 *  chain (contracts/noter-deploiement-jeux-v3.mjs): true. */
export const ROLLS_SPINS_V3_LIVE = true;

/** what counts this week, in one sentence (the Game strip, the help sheet, holders.html, the birth card's Lock step) */
export const PHRASE_JEUX = !V3_LIVE
  ? 'Today a heart or a TAM art counts as play for the holders vault.'
  : ROLLS_SPINS_V3_LIVE
    ? 'Every game counts as play for the holders vault this week: a heart, a TAM art, a skin, a Game of Life Block entry, a roll or a spin.'
    : 'Every game counts as play for the holders vault this week: a heart, a TAM art, a skin or a Game of Life Block entry.';

/* 2026-11-19 (owner: every "what counts as play" sentence follows this file and flips with V3). Three truths, by WHICH contract reads
 *   the play: JEU_UN = any play for the holders vaults (hearts on V2, games on V3); JEU_HEBDO = the weekly lock rewards (their vault: V3
 *   once live, which records game play only, hearts are V2's); JEU_V2 = what reads the EARLIER vault V2 (the monthly lock rewards and
 *   the LP lock): once V3 is live, TAM art is minted on V3's TAM art, which V2 does not list, so only a heart counts there. */
const AUTRES_V3 = ROLLS_SPINS_V3_LIVE ? ['a TAM art', 'a skin', 'a Game of Life Block entry', 'a roll', 'a spin'] : ['a TAM art', 'a skin', 'a Game of Life Block entry'];
const ou = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' or ' + xs[xs.length - 1]);
/** "a heart, a TAM art, a skin or a Game of Life Block entry": one play that counts for the holders vaults this week */
export const JEU_UN = V3_LIVE ? ou(['a heart', ...AUTRES_V3]) : 'a heart or a TAM art mint';
/** what the weekly lock rewards count as play (never a heart once V3 is live) */
export const JEU_HEBDO = V3_LIVE ? ou(AUTRES_V3) : 'a heart or a TAM art mint';
/** what the contracts that read the earlier vault V2 count as play (the monthly lock rewards, the LP lock) */
export const JEU_V2 = V3_LIVE ? 'a heart' : 'a heart or a TAM art mint';

/** the short form, inside a longer sentence (the birth card's Lock step) */
export const JEUX_COURT = !V3_LIVE ? 'hearts and TAM art today'
  : ROLLS_SPINS_V3_LIVE ? 'hearts, TAM art, skins, Game of Life Block, rolls and spins' : 'hearts, TAM art, skins and Game of Life Block';
