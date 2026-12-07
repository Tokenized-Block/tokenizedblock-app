/* practice-agent.js — the FREE practice roll for agents (2026-12-06, Phil: open the app to agents first).
 *   Same rules as the Game tab's practice roll (app.html roll()): a NEW random face per roll, the block 2 after the head decides,
 *   score = traits in common out of 5 (face-du-jour.js scoreFaces). Nothing to sign, no money, no prize.
 *   Two calls: start (the server draws the face and fixes the target block) then reveal (the target block's hash decides).
 *   2026-12-07: STATELESS. The rollId is a signed token (face address + target block + expiry + HMAC-SHA256 with a server key), so the
 *   server keeps nothing and the tool is honestly read-only (outside agents had called only read-only tools: 0 practice rolls).
 *   Only this server can issue a face (the key); a reveal is a pure function of the token and the block, so revealing twice gives the
 *   same score. PURE: no network. The caller passes the head and the block it read. */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { tirerFaceDeRoll, faceDeRoll } from './rolls-jeu.js';
import { faceRevelee, scoreFaces } from './face-du-jour.js';

export const ECART_CIBLE = 2;
export const ROLL_ID_RE = /^[0-9a-f]{94}$/;   /* 40 address + 12 target + 10 expiry (s) + 32 mac */

export function creerPractice({ cle = randomBytes(32), ttlMs = 10 * 60 * 1000, maintenant = () => Date.now(), tirer = () => tirerFaceDeRoll() } = {}) {
  const mac = (corps) => createHmac('sha256', cle).update(corps).digest('hex').slice(0, 32);
  /** a valid, unexpired token -> { adresse, targetBlock }, else null */
  const lire = (rollId) => {
    const s = String(rollId || '');
    if (!ROLL_ID_RE.test(s)) return null;
    const corps = s.slice(0, 62), m = s.slice(62);
    if (!timingSafeEqual(Buffer.from(mac(corps), 'hex'), Buffer.from(m, 'hex'))) return null;
    const exp = parseInt(s.slice(52, 62), 16) * 1000;
    if (maintenant() > exp) return null;
    return { adresse: '0x' + s.slice(0, 40), targetBlock: parseInt(s.slice(40, 52), 16) };
  };
  return {
    /** tete: the latest Base block number -> { rollId, face, targetBlock } or a refusal */
    commencer(tete) {
      if (!Number.isSafeInteger(tete) || tete <= 0) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the latest Base block could not be read' };
      const f = tirer();
      if (!f) return { ok: false, etat: 'NON_MESURE', pourquoi: 'no face could be drawn' };
      const targetBlock = tete + ECART_CIBLE, exp = Math.ceil((maintenant() + ttlMs) / 1000);
      const corps = f.adresse.slice(2).toLowerCase() + targetBlock.toString(16).padStart(12, '0') + exp.toString(16).padStart(10, '0');
      return { ok: true, etat: 'PRET', rollId: corps + mac(corps), targetBlock, face: { address: f.adresse, traits: f.apparence },
        suite: 'call tblock_practice_roll again with this rollId once Base block ' + targetBlock + ' is mined (about 4 seconds)' };
    },
    /** what block a roll waits for, or null if the token is invalid or expired */
    cible(rollId) { const v = lire(rollId); return v ? v.targetBlock : null; },
    /** bloc: { number, hash } as read on chain (null if not mined yet) -> the score (the same score each time) */
    reveler(rollId, bloc) {
      const v = lire(rollId);
      if (!v) return { ok: false, etat: 'REFUSE', pourquoi: 'unknown or expired rollId (rolls live 10 minutes) — start a new practice roll' };
      if (!bloc) return { ok: false, etat: 'EN_ATTENTE', targetBlock: v.targetBlock, pourquoi: 'block ' + v.targetBlock + ' is not mined yet — retry in a few seconds' };
      if (Number(bloc.number) !== v.targetBlock) return { ok: false, etat: 'NON_MESURE', pourquoi: 'the block read is not the target block' };
      const octets = Uint8Array.from(Buffer.from(v.adresse.slice(2), 'hex'));
      const f = faceDeRoll(octets);
      const s = f ? scoreFaces(f.apparence, faceRevelee(String(bloc.hash || '').toLowerCase())) : null;
      if (!s) return { ok: false, etat: 'NON_MESURE', pourquoi: 'block ' + v.targetBlock + ' could not be scored' };
      return { ok: true, etat: 'PRET', targetBlock: v.targetBlock, blockHash: String(bloc.hash).toLowerCase(), score: s.score, sur: 5,
        traits: s.traits, ecartTeinte: s.ecartTeinte, practice: true,
        borne: 'practice: free, no prize, nothing signed. The paid roll (tblock_plan_roll) uses the same rule on chain.',
        suite: 'next, on chain with your own wallet: tblock_game_state shows whether paid rolls are open (rolls.jeu = PAID), their price, prize shares and pot; '
          + 'tblock_plan_roll returns the unsigned TBLOCK approve + roll for your wallet ($0.50 in TBLOCK), tblock_plan_spin the same for the slots. It can lose its stake.' };
    },
  };
}
