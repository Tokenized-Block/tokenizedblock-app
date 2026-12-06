// 2026-12-06: tblock_practice_roll — the free practice roll for agents (practice-agent.js + its MCP wiring).
// Bound: proves the start/reveal rules and the wiring text; not that Base answers (read live).
import { readFileSync } from 'node:fs';
import { creerPractice, ECART_CIBLE } from './practice-agent.js';
import { faceRevelee, scoreFaces } from './face-du-jour.js';
import { faceDeRoll } from './rolls-jeu.js';
import { OUTILS, validerArguments, traiterMcp } from './mcp-tblock.js';

let ok = 0, ko = 0;
const t = (nom, cond) => { if (cond) ok++; else { ko++; console.log('FAIL', nom); } };

let horloge = 1_000_000;
const face = faceDeRoll(new Uint8Array(20).fill(7));
const p = creerPractice({ maintenant: () => horloge, tirer: () => face, id: () => '00000000-0000-4000-8000-00000000000' + (++n) });
let n = 0;

const d = p.commencer(100);
t('start: target = head + 2', d.ok && d.targetBlock === 100 + ECART_CIBLE && ECART_CIBLE === 2);
t('start: the face is the server-drawn one', d.face.address === face.adresse);
t('start refuses an unread head', p.commencer(NaN).etat === 'NON_MESURE' && p.commencer(0).etat === 'NON_MESURE');

t('not mined yet -> EN_ATTENTE, roll kept', p.reveler(d.rollId, null).etat === 'EN_ATTENTE' && p.cible(d.rollId) === 102);
const hash = '0x' + 'ab'.repeat(32);
t('wrong block -> NON_MESURE, roll kept', p.reveler(d.rollId, { number: 101, hash }).etat === 'NON_MESURE' && p.cible(d.rollId) === 102);
const r = p.reveler(d.rollId, { number: 102, hash });
const attendu = scoreFaces(face.apparence, faceRevelee(hash));
t('reveal = the Game tab rule (scoreFaces vs faceRevelee)', r.ok && r.score === attendu.score && r.sur === 5 && r.practice === true);
t('a scored roll points to the on-chain next step', /tblock_plan_roll/.test(r.suite) && /lose/.test(r.suite));
t('a roll scores ONCE', p.reveler(d.rollId, { number: 102, hash }).etat === 'REFUSE');
t('unknown rollId refused', p.reveler('nope', { number: 102, hash }).etat === 'REFUSE');

const e = p.commencer(200);
horloge += 10 * 60 * 1000 + 1;
t('expired after 10 min', p.reveler(e.rollId, { number: 202, hash }).etat === 'REFUSE' && p.taille() === 0);

const petit = creerPractice({ max: 1, maintenant: () => horloge, tirer: () => face });
petit.commencer(5);
t('cap on rolls waiting', petit.commencer(5).etat === 'REFUSE');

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
t('the MCP lists the tool', !!outil);
t('no argument is valid (start)', validerArguments(outil, {}) === null);
t('a UUID rollId is valid', validerArguments(outil, { rollId: '0b1c2d3e-4f50-4617-8899-aabbccddeeff' }) === null);
t('anything else is refused', validerArguments(outil, { rollId: 'x' }) !== null && validerArguments(outil, { wallet: '0x' + '1'.repeat(40) }) !== null);
const rep = await traiterMcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'tblock_practice_roll', arguments: {} } },
  { version: 't', outils: { tblock_practice_roll: async () => ({ ok: true, etat: 'PRET', rollId: 'r' }) } });
t('tools/call reaches the handler', rep && rep.result && rep.result.structuredContent && rep.result.structuredContent.rollId === 'r');

const src = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server wires it with its OWN budget, not the plan budget', /tblock_practice_roll: async \(a\) => \{/.test(src) && !/tblock_practice_roll: avecBudget/.test(src)
  && src.includes('if (nP > JEU_ROLLS_IP_MINUTE) return { ok: false, etat: \'REFUSE\''));
t('a scored roll goes to the Map feed', src.includes("if (r.ok) { jeuRolls.push({ t: Date.now(), bloc: r.targetBlock, score: r.score });"));

console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
