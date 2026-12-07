// 2026-12-06: tblock_practice_roll — the free practice roll for agents (practice-agent.js + its MCP wiring).
// 2026-12-07: stateless — the rollId is a signed token (HMAC), the server keeps nothing, the tool is read-only.
// Bound: proves the start/reveal rules, the token's resistance to forgery/tampering, and the wiring text; not that Base answers (read live).
import { readFileSync } from 'node:fs';
import { creerPractice, ECART_CIBLE, ROLL_ID_RE } from './practice-agent.js';
import { faceRevelee, scoreFaces } from './face-du-jour.js';
import { faceDeRoll } from './rolls-jeu.js';
import { OUTILS, validerArguments, traiterMcp } from './mcp-tblock.js';

let ok = 0, ko = 0;
const t = (nom, cond) => { if (cond) ok++; else { ko++; console.log('FAIL', nom); } };

let horloge = 1_000_000_000_000;
const face = faceDeRoll(new Uint8Array(20).fill(7));
const cle = Buffer.alloc(32, 1);
const p = creerPractice({ cle, maintenant: () => horloge, tirer: () => face });

const d = p.commencer(100);
t('start: target = head + 2', d.ok && d.targetBlock === 100 + ECART_CIBLE && ECART_CIBLE === 2);
t('start: the face is the server-drawn one', d.face.address === face.adresse);
t('start: rollId is a 94-hex token', ROLL_ID_RE.test(d.rollId));
t('start refuses an unread head', p.commencer(NaN).etat === 'NON_MESURE' && p.commencer(0).etat === 'NON_MESURE');

t('not mined yet -> EN_ATTENTE', p.reveler(d.rollId, null).etat === 'EN_ATTENTE' && p.cible(d.rollId) === 102);
const hash = '0x' + 'ab'.repeat(32);
t('wrong block -> NON_MESURE', p.reveler(d.rollId, { number: 101, hash }).etat === 'NON_MESURE');
const r = p.reveler(d.rollId, { number: 102, hash });
const attendu = scoreFaces(face.apparence, faceRevelee(hash));
t('reveal = the Game tab rule (scoreFaces vs faceRevelee)', r.ok && r.score === attendu.score && r.sur === 5 && r.practice === true);
t('a scored roll points to the on-chain next step', /tblock_plan_roll/.test(r.suite) && /lose/.test(r.suite));
const r2 = p.reveler(d.rollId, { number: 102, hash });
t('revealing again gives the SAME score (pure, nothing stored)', r2.ok && r2.score === r.score);

// forgery and tampering
const autreCle = creerPractice({ cle: Buffer.alloc(32, 2), maintenant: () => horloge, tirer: () => face });
t('a token from another key is refused', autreCle.reveler(d.rollId, { number: 102, hash }).etat === 'REFUSE');
const flip = (s, i) => s.slice(0, i) + (s[i] === '0' ? '1' : '0') + s.slice(i + 1);
t('a tampered face is refused', p.reveler(flip(d.rollId, 3), { number: 102, hash }).etat === 'REFUSE');
t('a tampered target is refused', p.reveler(flip(d.rollId, 51), { number: 102, hash }).etat === 'REFUSE' && p.cible(flip(d.rollId, 51)) === null);
t('a tampered expiry is refused', p.reveler(flip(d.rollId, 55), { number: 102, hash }).etat === 'REFUSE');
t('unknown rollId refused', p.reveler('nope', { number: 102, hash }).etat === 'REFUSE');

const e = p.commencer(200);
horloge += 10 * 60 * 1000 + 1001;
t('expired after 10 min', p.reveler(e.rollId, { number: 202, hash }).etat === 'REFUSE');

const outil = OUTILS.find((o) => o.name === 'tblock_practice_roll');
// the odds written in the description must match the code: re-measure (20k rolls, tolerance 1.5 points)
{
  const { tirerFaceDeRoll } = await import('./rolls-jeu.js');
  const { randomBytes } = await import('node:crypto');
  const h = [0, 0, 0, 0, 0, 0];
  for (let k = 0; k < 20000; k++) h[scoreFaces(tirerFaceDeRoll().apparence, faceRevelee('0x' + randomBytes(32).toString('hex'))).score]++;
  const pct = h.map((x) => x / 200);
  t('written odds match the code (0/5 ~55%, 2+ ~9.5%): ' + pct.map((x) => x.toFixed(1)).join(' '),
    Math.abs(pct[0] - 55) < 1.5 && Math.abs(pct[2] + pct[3] + pct[4] + pct[5] - 9.5) < 1.5 && outil.description.includes('0/5 55%') && outil.description.includes('about 9.5%'));
}
t('the MCP lists the tool, read-only', !!outil && outil.annotations.readOnlyHint === true);
t('no argument is valid (start)', validerArguments(outil, {}) === null);
t('a token rollId is valid', validerArguments(outil, { rollId: d.rollId }) === null);
t('anything else is refused', validerArguments(outil, { rollId: 'x' }) !== null && validerArguments(outil, { wallet: '0x' + '1'.repeat(40) }) !== null);
const rep = await traiterMcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'tblock_practice_roll', arguments: {} } },
  { version: 't', outils: { tblock_practice_roll: async () => ({ ok: true, etat: 'PRET', rollId: 'r' }) } });
t('tools/call reaches the handler', rep && rep.result && rep.result.structuredContent && rep.result.structuredContent.rollId === 'r');

const src = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server wires it with its OWN budget, not the plan budget', /tblock_practice_roll: async \(a\) => \{/.test(src) && !/tblock_practice_roll: avecBudget/.test(src)
  && src.includes('if (nP > JEU_ROLLS_IP_MINUTE) return { ok: false, etat: \'REFUSE\''));
const bloc = src.slice(src.indexOf('tblock_practice_roll: async (a) => {'), src.indexOf('tblock_plan_roll: avecBudget'));
t('read-only: a scored agent roll posts nothing to the Map feed', bloc.length > 0 && !bloc.includes('jeuRolls.push'));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
