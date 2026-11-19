/* v3-live.js — ONE switch and ONE sentence for "what counts as play for the holders vault" (Phil 2026-11-19: write it once, as if the
 *   new holders vault were already live; no second pass after the signature).
 * ⛔ V3_LIVE flips to true ONLY in the release that switches the games to the new holders vault, after Phil's signed pack was read back
 *   on two nodes (contracts/noter-deploiement-pack-v3.mjs). Before that, the true sentence is the one of the live vault (hearts, TAM art):
 *   a player paying the old Life / skin contracts today must not read that it counts. */
export const V3_LIVE = false;

/** what counts this week, in one sentence (the Game strip, the help sheet, holders.html, the birth card's Lock step) */
export const PHRASE_JEUX = V3_LIVE
  ? 'Every game counts as play for the holders vault this week: a heart, a TAM art, a skin, a Game of Life Block entry, a roll or a spin.'
  : 'Today a heart or a TAM art counts as play for the holders vault.';

/** the short form, inside a longer sentence (the birth card's Lock step) */
export const JEUX_COURT = V3_LIVE ? 'hearts, TAM art, skins, Game of Life Block, rolls and spins' : 'hearts and TAM art today';
