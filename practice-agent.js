/* practice-agent.js — the FREE practice roll for agents (2026-12-06, Phil: open the app to agents first).
 *   Same rules as the Game tab's practice roll (app.html roll()): a NEW random face per roll, the block 2 after the head decides,
 *   score = traits in common out of 5 (face-du-jour.js scoreFaces). Nothing to sign, no money, no prize.
 *   Two calls: start (the server draws the face and fixes the target block) then reveal (the target block's hash decides).
 *   The face is drawn by the SERVER and kept here, so a reveal can only score a face this server issued, once.
 *   PURE: no network. The caller passes the head and the block it read. */
import { tirerFaceDeRoll } from './rolls-jeu.js';
import { faceRevelee, scoreFaces } from './face-du-jour.js';

export const ECART_CIBLE = 2;

export function creerPractice({ max = 2000, ttlMs = 10 * 60 * 1000, maintenant = () => Date.now(), tirer = () => tirerFaceDeRoll(),
  id = () => crypto.randomUUID() } = {}) {
  const enVol = new Map();
  const purger = () => {
    const t = maintenant();
    for (const [k, v] of enVol) if (t - v.t > ttlMs) enVol.delete(k);
  };
  return {
    taille: () => enVol.size,
    /** tete: the latest Base block number -> { rollId, face, targetBlock } or a refusal */
    commencer(tete) {
      if (!Number.isSafeInteger(tete) || tete <= 0) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the latest Base block could not be read' };
      purger();
      if (enVol.size >= max) return { ok: false, etat: 'REFUSE', pourquoi: 'too many practice rolls waiting — reveal yours or retry in a few minutes' };
      const f = tirer();
      if (!f) return { ok: false, etat: 'NON_MESURE', pourquoi: 'no face could be drawn' };
      const rollId = id(), targetBlock = tete + ECART_CIBLE;
      enVol.set(rollId, { t: maintenant(), face: f.apparence, adresse: f.adresse, targetBlock });
      return { ok: true, etat: 'PRET', rollId, targetBlock, face: { address: f.adresse, traits: f.apparence },
        suite: 'call tblock_practice_roll again with this rollId once Base block ' + targetBlock + ' is mined (about 4 seconds)' };
    },
    /** what block a pending roll waits for, or null if unknown/expired */
    cible(rollId) { purger(); const v = enVol.get(String(rollId)); return v ? v.targetBlock : null; },
    /** bloc: { number, hash } as read on chain (null if not mined yet) -> the score; a roll scores ONCE */
    reveler(rollId, bloc) {
      purger();
      const k = String(rollId), v = enVol.get(k);
      if (!v) return { ok: false, etat: 'REFUSE', pourquoi: 'unknown or expired rollId (rolls live 10 minutes and score once) — start a new practice roll' };
      if (!bloc) return { ok: false, etat: 'EN_ATTENTE', targetBlock: v.targetBlock, pourquoi: 'block ' + v.targetBlock + ' is not mined yet — retry in a few seconds' };
      if (Number(bloc.number) !== v.targetBlock) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the block read is not the target block' };
      const revelee = faceRevelee(String(bloc.hash || '').toLowerCase());
      const s = scoreFaces(v.face, revelee);
      if (!s) return { ok: false, etat: 'NON_MESURE', pourquoi: 'block ' + v.targetBlock + ' could not be scored' };
      enVol.delete(k);
      return { ok: true, etat: 'PRET', targetBlock: v.targetBlock, blockHash: String(bloc.hash).toLowerCase(), score: s.score, sur: 5,
        traits: s.traits, ecartTeinte: s.ecartTeinte, practice: true,
        borne: 'practice: free, no prize, nothing signed. The paid roll (tblock_plan_roll) uses the same rule when a BlockRolls contract is served.',
        suite: 'next, on chain with your own wallet: tblock_game_state shows whether paid rolls are open (rolls.jeu = PAID), their price, prizes and pot; '
          + 'tblock_plan_roll returns the unsigned approve + roll for your wallet (the roll pays through the TBLOCK router). It can lose its stake.' };
    },
  };
}
