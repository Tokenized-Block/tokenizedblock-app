/* test-rolls-v3-f7-20261119.mjs — review F7 of BlockRollsV3 (2026-11-19): the app and server code that reads or builds the rolls, written
 * for the router game. 2026-11-20: the record is the DEPLOYED BlockRollsV3; the agent planners take it ONLY when the server passes it
 * (v3 = null by default: serveur-web.js passes ROLLS_V3_DEPLOIEMENT once rollsV3Servi(), its record read on chain).
 *   A. journal-jeu.js: a Settled of BlockRollsV3 (contrats.rollsV3) is written in TBLOCK (18 decimals); the classic BlockRolls stays USDC;
 *      without contrats.rollsV3 (today) a log of that address is not read at all; completerJournal keeps the TBLOCK unit;
 *   B. blockrolls-plan.js: planRollsRouteur / planPassRouteur = ONE approve of EXACTLY the total to the ROUTER, then ROUTER.pay(port,
 *      price, minOut, deadline, data) per roll; etatReglement takes the 8000-block window;
 *   C. jeu-agent.js (MCP tblock_plan_roll / tblock_plan_settle): with the record null, the classic path is unchanged (approve to the
 *      game); with a record, the router path (approve to the ROUTER, pay to ROLL_PORT, minOut = quote x 0.99), NON_MESURE when the quote
 *      is not read; the settle window is 8000 blocks;
 *   D. mutants (in memory): each must turn the test red.
 * DOES NOT PROVE: the chain itself (banc-rolls-slots-v3-live-fork-20261120), real logs, a real wallet, the MCP transport. */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { selecteur, topic } from './keccak.js';
import { ROUTER, USDC } from './economie-pack.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const bas = (x) => String(x).toLowerCase();
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => bas(a).slice(2).padStart(64, '0');
const mot = (hex, i) => BigInt('0x' + hex.slice(i * 64, (i + 1) * 64));
const V3 = '0x' + '11'.repeat(20), OLD = '0x' + '44'.repeat(20), JOUEUR = '0x' + 'a1'.repeat(20);
const REC = Object.freeze({ game: V3, rollPort: '0x' + '22'.repeat(20), passPort: '0x' + '33'.repeat(20), rollPrice: '500000', passPrice: '10000000', devBps: 1000, bloc: 1 });
const CTX = { horodatage: () => 1_800_000_000 };
const T_SETTLED = topic('Settled(uint256,address,bytes32,uint8[5],uint8,uint256,uint256)');
const settledLog = (adr, payout, bloc = 100) => ({ address: adr, blockNumber: '0x' + bloc.toString(16), logIndex: '0x1', transactionHash: '0x' + 'ab'.repeat(32),
  topics: [T_SETTLED, '0x' + w(7), '0x' + wa(JOUEUR)], data: '0x' + w(1) + [1, 2, 3, 4, 0].map(w).join('') + w(5) + w(payout) + w(0) });

async function charger(fichier, src) {
  if (src === undefined) return import(pathToFileURL(path.join(ICI, fichier)).href);
  const f = path.join(ICI, 'zz-mut-f7-' + process.pid + '-' + Math.random().toString(36).slice(2) + '-' + fichier);
  fs.writeFileSync(f, src);
  try { return await import(pathToFileURL(f).href); } finally { fs.rmSync(f, { force: true }); }
}

async function verifier({ J, P, A, V }) {
  const e = [];
  const v = (c, m) => { if (!c) e.push(m); };
  /* A */
  const pay = 40276261966431375168203n;
  const r1 = J.lireEvenementsJeu([settledLog(V3, pay)], { rolls: OLD, rollsV3: V3 }, CTX);
  const s1 = r1.evenements[0];
  v(s1 && s1.text.endsWith(' · +' + J.montantTexte(pay, 18) + ' TBLOCK') && s1.payoutSym === 'TBLOCK' && s1.payoutDec === 18, 'A: a V3 Settled is written in TBLOCK, 18 decimals (' + (s1 && s1.text) + ')');
  const r2 = J.lireEvenementsJeu([settledLog(OLD, 5000000n)], { rolls: OLD, rollsV3: V3 }, CTX);
  v(r2.evenements[0] && r2.evenements[0].text.endsWith(' · +5.00 USDC'), 'A: the classic BlockRolls stays USDC (' + (r2.evenements[0] && r2.evenements[0].text) + ')');
  const r3 = J.lireEvenementsJeu([settledLog(V3, pay)], { rolls: OLD }, CTX);
  v(r3.evenements.length === 0, 'A: without contrats.rollsV3 (today) a V3 log is not read');
  const c = J.completerJournal([{ ...s1, cible: null }], { cibles: new Map([['7', 1234]]) });
  v(c[0].text.endsWith(' · +' + J.montantTexte(pay, 18) + ' TBLOCK') && c[0].text.includes('on block 1,234'), 'A: completerJournal keeps TBLOCK (' + c[0].text + ')');
  /* B */
  const g = [1, 2, 3, 4, 5];
  const pr = P.planRollsRouteur({ routeur: ROUTER, usdc: USDC, port: REC.rollPort, prix: 500000n, minOut: 7n, deadline: 99n, guesses: [g, g, g] });
  v(pr.etat === 'PRET' && pr.appels.length === 4, 'B: 3 router rolls = 1 approve + 3 pays');
  if (pr.etat === 'PRET') {
    const ap = pr.appels[0].data.slice(10);
    v(bas(pr.appels[0].to) === bas(USDC) && pr.appels[0].data.startsWith(selecteur('approve(address,uint256)')) && mot(ap, 0) === BigInt(ROUTER) && mot(ap, 1) === 1500000n, 'B: approve EXACTLY 1.50 USDC to the ROUTER');
    for (const x of pr.appels.slice(1)) {
      const h = x.data.slice(10);
      v(bas(x.to) === bas(ROUTER) && x.data.startsWith(selecteur('pay(address,uint256,uint256,uint256,bytes)')) && mot(h, 0) === BigInt(REC.rollPort)
        && mot(h, 1) === 500000n && mot(h, 2) === 7n && mot(h, 3) === 99n && mot(h, 4) === 160n && mot(h, 5) === 160n && [6, 7, 8, 9, 10].map((i) => Number(mot(h, i))).join() === '1,2,3,4,5', 'B: each pay = ROLL_PORT, 0.50 USDC, minOut, deadline, the guess');
    }
  }
  const pp = P.planPassRouteur({ routeur: ROUTER, usdc: USDC, port: REC.passPort, prix: 10000000n, minOut: 7n, deadline: 99n });
  v(pp.etat === 'PRET' && mot(pp.appels[0].data.slice(10), 1) === 10000000n && mot(pp.appels[1].data.slice(10), 0) === BigInt(REC.passPort) && mot(pp.appels[1].data.slice(10), 5) === 0n, 'B: a router pass = approve 10 USDC, pay(PASS_PORT, no data)');
  v(P.planRollsRouteur({ routeur: ROUTER, usdc: USDC, port: REC.rollPort, prix: 500000n, minOut: 0n, deadline: 99n, guesses: [g] }).etat === 'REFUSE', 'B: no minimum out, no plan');
  v(P.planRollsRouteur({ routeur: ROUTER, usdc: USDC, port: REC.rollPort, prix: 500000n, minOut: 7n, deadline: 99n, guesses: [[6, 0, 0, 0, 0]] }).etat === 'REFUSE', 'B: a bad guess, no plan');
  v(P.planPassRouteur({ routeur: ROUTER, usdc: USDC, port: REC.passPort, prix: 1n, minOut: 7n, deadline: 99n, pass: { rollsLeft: 3, expiresAt: 200 }, maintenant: 100 }).etat === 'REFUSE', 'B: an active pass, no second');
  v(P.etatReglement(100, 8100, 8000).etat === 'REGLABLE' && P.etatReglement(100, 8101, 8000).etat === 'PERDU' && P.etatReglement(100, 357).etat === 'PERDU', 'B: the window is a parameter (8000 for V3, 256 by default)');
  /* C */
  const fauxRpc = (passMot = 0n) => async (m, p) => {
    if (m === 'eth_blockNumber') return '0x2000';
    if (m === 'eth_call' && bas(p[0].to) === bas(ROUTER)) return '0x' + w(61000n * 10n ** 18n); // minOutFloor
    if (m === 'eth_call') return '0x' + w(0) + w(0); // passes(wallet): none
    throw new Error('unexpected ' + m);
  };
  const devisOk = async () => ({ etat: 'OK', devis: 80000n * 10n ** 18n });
  const a0 = await A.planRollAgent({ rpc: fauxRpc(), contrat: OLD, usdc: USDC, wallet: JOUEUR, guess: g, rolls: 2, jourId: 1, rollPrice: 500000n, passRolls: 30, devisUsdc: devisOk });
  v(a0.ok && a0.voie === 'PAID' && mot(a0.aSigner[0].data.slice(10), 0) === BigInt(OLD) && bas(a0.aSigner[1].to) === bas(OLD), 'C: no v3 passed (the default): the classic path, approve to the game, roll on the game');
  const a1 = await A.planRollAgent({ rpc: fauxRpc(), contrat: OLD, usdc: USDC, wallet: JOUEUR, guess: g, rolls: 2, jourId: 1, v3: REC, devisUsdc: devisOk, maintenant: 1000 });
  v(a1.ok && a1.aSigner.length === 3 && mot(a1.aSigner[0].data.slice(10), 0) === BigInt(ROUTER) && mot(a1.aSigner[0].data.slice(10), 1) === 1000000n
    && a1.aSigner.slice(1).every((x) => bas(x.to) === bas(ROUTER) && mot(x.data.slice(10), 0) === BigInt(REC.rollPort) && mot(x.data.slice(10), 2) === 80000n * 10n ** 18n * 9900n / 10000n && mot(x.data.slice(10), 3) === 1600n),
    'C: with a record: approve 1.00 USDC to the ROUTER, 2 pays to ROLL_PORT, minOut = quote x 0.99, deadline now + 600 (' + (a1.pourquoi || '') + ')');
  v(/8000 blocks/.test(a1.borne) && /TBLOCK pay router/.test(a1.borne) && /ONE BY ONE, never as a batch/.test(a1.borne), 'C: the agent is told the router path, the 8000-block window, and to send the pays one by one');
  v(a1.aSigner.slice(1).every((x) => x.margeGazBps === 13000), 'C: each router pay carries margeGazBps 13000 for the agent wallet');
  const a2 = await A.planRollAgent({ rpc: fauxRpc(), contrat: OLD, usdc: USDC, wallet: JOUEUR, guess: g, rolls: 1, jourId: 1, v3: REC, devisUsdc: async () => ({ etat: 'NON_MESURE' }), maintenant: 1000 });
  v(!a2.ok && a2.etat === 'NON_MESURE' && a2.aSigner.length === 0, 'C: quote not read: NON_MESURE, nothing to sign');
  const st = await A.planSettleAgent({ rpc: async (m) => (m === 'eth_blockNumber' ? '0x' + (100 + 5000).toString(16) : '0x' + w(100 + 8000)), contrat: OLD, rollIds: '7', v3: REC });
  v(st.rolls[0] && st.rolls[0].cible === 100 && st.rolls[0].etat === 'REGLABLE', 'C: settle on V3: target = settleableUntil - 8000, still settleable 5000 blocks later');
  v(!!V.ROLLS_V3_DEPLOIEMENT && V.ROLLS_V3_DEPLOIEMENT.game === '0x7e8e2d5f69a74b34be35a0a946c0cffc872a2f65', 'C: the record is the deployed BlockRollsV3');
  const SRVT = fs.readFileSync(path.join(ICI, 'serveur-web.js'), 'utf8');
  v(SRVT.includes('v3: rollsV3Servi() ? ROLLS_V3_DEPLOIEMENT : null }))') && SRVT.includes('rollIds: a.rollIds, v3: rollsV3Servi() ? ROLLS_V3_DEPLOIEMENT : null }))'), 'C: the server passes the record to both MCP planners only once served');
  return e;
}

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const SRC = Object.fromEntries(['journal-jeu.js', 'blockrolls-plan.js', 'jeu-agent.js', 'rolls-v3-pay.js'].map((f) => [f, fs.readFileSync(path.join(ICI, f), 'utf8')]));
const base = { J: await charger('journal-jeu.js'), P: await charger('blockrolls-plan.js'), A: await charger('jeu-agent.js'), V: await charger('rolls-v3-pay.js') };
const e0 = await verifier(base);
vu(e0.length === 0, 'A/B/C: ' + (e0.join(' | ') || 'all green'));

const MUT = [
  ['journal-jeu.js', 'J', 'V3 payout written as USDC', "const [pDec, pSym] = deRollsV3 ? [18, 'TBLOCK'] : [6, 'USDC'];", "const [pDec, pSym] = [6, 'USDC'];"],
  ['journal-jeu.js', 'J', 'completer forgets the unit', "const pDec = e.payoutDec === 18 ? 18 : 6, pSym = e.payoutSym === 'TBLOCK' ? 'TBLOCK' : 'USDC';", "const pDec = 6, pSym = 'USDC';"],
  ['blockrolls-plan.js', 'P', 'router rolls approve the port', "approuver(usdc, routeur, total, 'approve exactly '", "approuver(usdc, port, total, 'approve exactly '"],
  ['blockrolls-plan.js', 'P', 'router rolls approve one roll only', "approuver(usdc, routeur, total, 'approve exactly '", "approuver(usdc, routeur, p, 'approve exactly '"],
  ['blockrolls-plan.js', 'P', 'window parameter ignored', 'if (b <= t + w) return', 'if (b <= t + BigInt(FENETRE)) return'],
  ['jeu-agent.js', 'A', 'agent ignores the record', '  const routeur = deploiementValide(v3);\n  if (routeur) { contrat', '  const routeur = false;\n  if (routeur) { contrat'],
  ['jeu-agent.js', 'A', 'agent settle window 256', "  const W = routeur ? FENETRE_V3 : FENETRE;", "  const W = FENETRE;"],
];
let tues = 0;
for (const [fichier, cle, nom, de, vers] of MUT) {
  vu(SRC[fichier].split(de).length === 2, 'mutant "' + nom + '": unique anchor');
  let e;
  try {
    /* the mutated copy keeps its relative imports: it is written next to the originals */
    const M = await charger(fichier, SRC[fichier].replace(de, () => vers));
    e = await verifier({ ...base, [cle]: M });
  } catch (err) { e = ['thrown: ' + err.message]; }
  vu(e.length > 0, 'MUTANT "' + nom + '" turns red');
  if (e.length > 0) tues += 1;
}
console.log('ok rolls-v3-f7 - ' + n + ' assertions, ' + tues + '/' + MUT.length + ' mutants killed; DOES NOT PROVE the chain itself, real logs, a real wallet, the MCP transport');
