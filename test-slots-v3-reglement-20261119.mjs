/* test-slots-v3-reglement-20261119.mjs — settling BlockSlotsV3 spins (2026-11-19): shares of a TBLOCK pot, in settle order, never short.
 *   A. slots-plan.js planReglement({ parts: true }): each settleable spin wins pot x share / 10000 of the pot LEFT by the spins before it
 *      (the contract's _settle, rounded down), the pot drops by that much; every settleable spin is LOT (no COURT, no Accept), even on an
 *      empty pot; ATTENDRE / PERDU / NON_LU as before; without parts the live Spin's plan is unchanged (a prize above the pot is COURT);
 *   B. bilanReglement({ parts }) says PAYE with what the Settled event paid (never PLAFONNE), and a still-pending spin is not "pot short";
 *      phraseAvant / phraseApres say the share, the amount and the unit given (TBLOCK), and the live lines keep "USDC";
 *   C. reponse-spin.js with unite 'TBLOCK': the result and the action say TBLOCK, never a USDC net;
 *   D. slots-regleur.js partsDuPot: on a fake chain with a pot of 10 raw, a 3-point spin (a 50 bps share) is SENT with the parts rule and
 *      left out with the prize rule (a 50 raw prize the pot cannot cover); the live Spin given as slotsAvant is still settled;
 *   E. mutants (in memory, on copies of slots-plan.js, reponse-spin.js, slots-regleur.js): each must turn the test red.
 * DOES NOT PROVE: a deployed BlockSlotsV3, a real settle on chain (banc-slots-v3-app-fork-20261119.mjs runs one on a fork). */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { keccak256Hex, topic } from './keccak.js';
import { planSettleV3 } from './slots-v3-pay.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SRC = { plan: fs.readFileSync(path.join(ICI, 'slots-plan.js'), 'utf8'), rep: fs.readFileSync(path.join(ICI, 'reponse-spin.js'), 'utf8'), reg: fs.readFileSync(path.join(ICI, 'slots-regleur.js'), 'utf8') };
const SHARES = [0, 0, 0, 50, 150, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 4000, 5000];
const PRIZES = ['0', '0', '0', '250000', '750000', '2000000', '3000000', '4000000', '5000000', '5000000', '5000000', '5000000', '5000000', '5000000', '5000000', '5000000'];
const u = (x) => BigInt(x).toString(16).padStart(64, '0');
const hx = (x) => '0x' + BigInt(x).toString(16);
const trois = (g) => [0, 1, 2].map((r) => keccak256Hex(new Uint8Array([...Buffer.from(g, 'utf8'), r])));
const tb = (x) => BigInt(x) * 10n ** 18n;
const fmtTb = (x) => (Number(BigInt(x) / 10n ** 14n) / 1e4).toFixed(4);

async function verifier({ Slots, R, Reg }) {
  const e = [];
  const v = (c, m) => { if (!c) e.push(m); };
  const graine = (id, ok) => { for (let i = 0; i < 20000; i++) { const h = trois('v3-' + id + '-' + i); if (ok(Slots.points(Slots.facesDuSpin(h, BigInt(id))))) return h; } throw new Error('no seed'); };
  const tete = 1000;
  const spin = (id, t, pts) => { const h = graine(id, (p) => p === pts); return { id: String(id), t, faces: Slots.facesDuSpin(h, BigInt(id)) }; };
  /* A */
  const s5 = spin(5, 900, 5), s3 = spin(3, 900, 3), s4 = spin(4, 900, 4), s0 = spin(2, 900, 0);
  const P = Slots.planReglement({ spins: [s5, s3, s4, s0], pot: tb(1000), table: SHARES, tete, parts: true });
  const [l2, l3, l4, l5] = P.lignes;
  v(P.lignes.map((l) => l.id).join() === '2,3,4,5', 'A: settle order = id order');
  v(P.lignes.every((l) => l.decision === 'LOT') && P.courts.length === 0 && P.lot.join() === '2,3,4,5', 'A: every settleable spin is LOT, none COURT');
  v(l2.paie === 0n && l2.part === 0n, 'A: 0 points: share 0, pays 0');
  const g3 = (tb(1000) * 50n) / 10000n, g4 = ((tb(1000) - g3) * 150n) / 10000n, g5 = ((tb(1000) - g3 - g4) * 400n) / 10000n;
  v(l3.paie === g3 && l4.paie === g4 && l5.paie === g5, 'A: each wins its share of the pot LEFT before it (' + [l3.paie, l4.paie, l5.paie].map(fmtTb).join(', ') + ')');
  v(P.potApres === tb(1000) - g3 - g4 - g5 && l5.potAvant === tb(1000) - g3 - g4, 'A: the pot drops spin after spin');
  v(l3.prix === l3.paie && l3.manque === 0n && P.parts === true, 'A: prix = paie, nothing short');
  const odd = Slots.planReglement({ spins: [spin(9, 900, 3)], pot: 199n, table: SHARES, tete, parts: true });
  v(odd.lignes[0].paie === 0n && odd.potApres === 199n, 'A: rounded down like the contract (199 x 50 / 10000 = 0)');
  const vide = Slots.planReglement({ spins: [spin(6, 900, 5)], pot: 0n, table: SHARES, tete, parts: true });
  v(vide.lignes[0].decision === 'LOT' && vide.lignes[0].paie === 0n && vide.courts.length === 0, 'A: an empty pot: still LOT (records the points), never COURT');
  const mix = Slots.planReglement({ spins: [{ id: '1', t: 999, faces: null }, { id: '7', t: 100, faces: s3.faces }, { id: '8', t: 900, faces: null }], pot: tb(1), table: SHARES, tete, parts: true });
  v(mix.lignes.map((l) => l.decision).join() === 'ATTENDRE,PERDU,NON_LU', 'A: waiting, lost, not read as before (' + mix.lignes.map((l) => l.decision).join() + ')');
  const vieux = Slots.planReglement({ spins: [spin(21, 900 - 1000, 3)], pot: tb(1000), table: SHARES, tete, parts: true, fenetre: 8000 });
  v(vieux.lignes[0].decision === 'LOT' && vieux.lignes[0].dernierBloc === 900 - 1000 + 8000 && vieux.lignes[0].fenetre === 8000, 'A: an 8000-block window: a spin 1000 blocks old is still LOT, its last block target + 8000');
  const vieux256 = Slots.planReglement({ spins: [spin(21, 900 - 1000, 3)], pot: tb(1000), table: SHARES, tete, parts: true });
  v(vieux256.lignes[0].decision === 'PERDU' && vieux256.lignes[0].fenetre === undefined, 'A: the default 256-block window keeps it lost');
  v(/its 8000-block window/.test(Slots.phraseAvant({ ...vieux.lignes[0], decision: 'PERDU', fermeDans: 0 }, fmtTb, 'TBLOCK')), 'A: a lost V3 line says its 8000-block window');
  const nonLu = Slots.planReglement({ spins: [s3], pot: null, table: SHARES, tete, parts: true });
  v(nonLu.lignes[0].decision === 'NON_LU', 'A: pot not read: nothing sent');
  const v1 = Slots.planReglement({ spins: [s3], pot: 10n, table: SHARES, tete });
  v(v1.lignes[0].decision === 'COURT' && v1.parts === undefined, 'A: without parts, the prize rule as before (50 > pot 10: COURT)');
  /* B */
  const settled = [{ spinId: 3n, points: 3, payout: g3 }];
  const b = Slots.bilanReglement({ envoyes: [l3, l4], settled, statuts: new Map([['4', 1]]), tete: 1001, table: SHARES, blocRecu: 1001, parts: true });
  v(b[0].issue === 'PAYE' && b[0].paie === g3 && b[0].manque === 0n && b[0].part === 50n, 'B: PAYE with the event payout, never PLAFONNE');
  v(b[1].issue === 'SAUTE' && b[1].parts === true, 'B: a still-pending spin carries parts');
  const pA = Slots.phraseApres(b[1], fmtTb, 'TBLOCK');
  v(/not settled by your transaction\. It is still yours to settle until block 1156/.test(pA) && !/pot could not pay/.test(pA), 'B: a pending V3 spin is never "pot short" (' + pA + ')');
  const pP = Slots.phraseApres(b[0], fmtTb, 'TBLOCK');
  v(pP.includes('0.5% of the pot: ' + fmtTb(g3) + ' TBLOCK paid to your wallet') && !pP.includes('USDC') && !pP.includes('in full'), 'B: paid line in TBLOCK with its share (' + pP + ')');
  const av = Slots.phraseAvant(l4, fmtTb, 'TBLOCK');
  v(av.includes('1.5% of the pot, ' + fmtTb(g4) + ' TBLOCK at the pot read now') && !av.includes('USDC'), 'B: before-line says the share and TBLOCK (' + av + ')');
  v(/pays nothing at the pot read now/.test(Slots.phraseAvant(vide.lignes[0], fmtTb, 'TBLOCK')), 'B: a share of an empty pot says it pays nothing');
  const live = Slots.planReglement({ spins: [s3], pot: 10n ** 9n, table: PRIZES, tete });
  v(Slots.phraseAvant(live.lignes[0]) === 'Spin #3: 3 points → 0.25 USDC, paid in full by Settle.', 'B: the live line is unchanged (' + Slots.phraseAvant(live.lignes[0]) + ')');
  const bv1 = Slots.bilanReglement({ envoyes: live.lignes, settled: [{ spinId: 3n, points: 3, payout: 100000n }], statuts: new Map(), tete: 1001, table: PRIZES });
  v(bv1[0].issue === 'PLAFONNE' && bv1[0].parts === undefined, 'B: the live bilan keeps PLAFONNE');
  /* C */
  const r = R.reponseSpin({ moi: true, suivi: { id: '4', t: 900 }, plan: P, tete, posees: true, regleurOn: false, msParBloc: 200, fmt: fmtTb, unite: 'TBLOCK', prixSpin: 500000n });
  const res = r.etapes.find((x) => x.cle === 'resultat');
  v(res && res.texte.includes('1.5% of the pot: ' + fmtTb(g4) + ' TBLOCK at the pot read now') && !res.texte.includes('net'), 'C: the result says the share and TBLOCK, no USDC net (' + (res && res.texte) + ')');
  v(r.action && r.action.bouton === 'regler' && r.action.texte.endsWith(fmtTb(g3 + g4 + g5) + ' TBLOCK.') && !/USDC/.test(r.action.texte), 'C: Settle action in TBLOCK (' + (r.action && r.action.texte) + ')');
  const rp = R.reponseSpin({ moi: true, suivi: { id: '3', t: null }, plan: { lignes: [] }, tete, posees: true, bilan: b[0], fmt: fmtTb, unite: 'TBLOCK', prixSpin: 500000n });
  v(rp.action && rp.action.texte.includes(fmtTb(g3) + ' TBLOCK is in your wallet') && !rp.etapes.some((x) => /USDC/.test(x.texte)), 'C: paid in TBLOCK, no USDC anywhere (' + rp.action.texte + ')');
  const rl = R.reponseSpin({ moi: true, suivi: { id: '3', t: 900 }, plan: live, tete, posees: true, prixSpin: 500000n });
  v(rl.etapes.some((x) => /0\.25 USDC \(the contract's table\) — the spin cost 0\.50 USDC/.test(x.texte)), 'C: the live panel keeps its USDC prize and net');
  /* D */
  const CLE = '0x' + '0'.repeat(63) + '1', V3 = '0x' + 'c3'.repeat(20), VIEUX = '0x' + 'c1'.repeat(20), JOUEUR = '0x' + 'a1'.repeat(20);
  const faire = (pots) => {
    const ch = { tete: 200000, plages: [], spun: [], blocs: new Map(), statut: new Map(), estimes: [], envoyes: [], pots };
    ch.spin = (c, id, t, hashes) => { ch.spun.push({ address: c, blockNumber: hx(t - 2), topics: [Slots.TOPIC_SPUN, '0x' + u(id), '0x' + '0'.repeat(24) + JOUEUR.slice(2)], data: '0x' + u(t) + u(450000) + u(50000) }); ch.statut.set(c + ':' + id, 1); hashes.forEach((h, k) => ch.blocs.set(t + k, h)); };
    ch.rpc = async (m, p) => {
      switch (m) {
        case 'eth_chainId': return hx(8453);
        case 'eth_blockNumber': return hx(ch.tete);
        case 'eth_getBlockByNumber': { const bn = p[0] === 'latest' ? ch.tete : parseInt(p[0], 16); return { number: hx(bn), hash: ch.blocs.get(bn) || ('0x' + u(BigInt(bn) * 7919n + 1n)), timestamp: hx(1_700_000_000 + Math.floor(bn / 5)), baseFeePerGas: hx(1_000_000n) }; }
        case 'eth_getLogs': { const f = p[0], de = parseInt(f.fromBlock, 16), a = parseInt(f.toBlock, 16); ch.plages.push(a - de + 1); if (a - de + 1 > 999) throw new Error('range above 999 blocks'); return ch.spun.filter((l) => { const bn = parseInt(l.blockNumber, 16); return bn >= de && bn <= a && l.address === f.address && l.topics[0] === f.topics[0]; }); }
        case 'eth_call': { const { to, data: d } = p[0]; if (!ch.pots.has(to)) throw new Error('unknown ' + to); if (d === Slots.appelPot()) return '0x' + u(ch.pots.get(to)); if (d.startsWith(Slots.appelSpin(0).slice(0, 10))) { const id = String(BigInt('0x' + d.slice(10))); return '0x' + u(JOUEUR) + u(0) + u(ch.statut.get(to + ':' + id) ?? 0); } throw new Error('unexpected eth_call'); }
        case 'eth_maxPriorityFeePerGas': return hx(1000n);
        case 'eth_estimateGas': ch.estimes.push({ to: p[0].to, data: p[0].data }); return hx(200000);
        case 'eth_getTransactionCount': return hx(9);
        case 'eth_sendRawTransaction': ch.envoyes.push(p[0]); return null;
        case 'eth_getTransactionReceipt': return null;
        case 'eth_getTransactionByHash': return null;
        default: throw new Error('unexpected method ' + m);
      }
    };
    return ch;
  };
  const avecParts = async (parts) => {
    const ch = faire(new Map([[V3, 10n], [VIEUX, 10n ** 9n]]));
    ch.spin(V3, 4, ch.tete - 30, graine(4, (p) => p === 3));
    const rr = Reg.creerRegleur({ cle: CLE, contrat: V3, chainId: 8453, table: SHARES.map(String), blocDeploiement: 199000, rpc: ch.rpc, maintenant: () => 1_000_000, msParBloc: 2000,
      slotsAvant: { contrat: VIEUX, table: PRIZES, bloc: 150000 }, partsDuPot: parts });
    const x = await rr.tour();
    return { x, ch, etat: rr.etat() };
  };
  const a = await avecParts(true);
  v(a.x.fait === true && a.x.ids && a.x.ids.join() === '4' && a.ch.estimes.some((x) => x.to === V3 && x.data === Reg.donneesSettleMany(['4'])), 'D: parts: the 3-point spin on a 10-raw pot is sent (' + JSON.stringify({ fait: a.x.fait, ids: a.x.ids, pourquoi: a.x.pourquoi }) + ')');
  v(a.etat.contrats.slots.partsDuPot === true && a.etat.contrats.slotsAvant && a.etat.contrats.slotsAvant.contrat === VIEUX, 'D: etat() says the parts rule and the live Spin as the earlier one');
  const p0 = await avecParts(false);
  v(!(p0.x.fait === true && p0.x.ids && p0.x.ids.includes('4') && p0.ch.estimes.some((x) => x.to === V3)), 'D: prize rule: the same spin is left out (50 > pot 10)');
  const ch2 = faire(new Map([[V3, tb(1)], [VIEUX, 10n ** 9n]]));
  ch2.spin(VIEUX, 7, ch2.tete - 40, graine(7, (p) => p >= 3));
  const r2 = Reg.creerRegleur({ cle: CLE, contrat: V3, chainId: 8453, table: SHARES.map(String), blocDeploiement: 199000, rpc: ch2.rpc, maintenant: () => 1_000_000, msParBloc: 2000,
    slotsAvant: { contrat: VIEUX, table: PRIZES, bloc: 150000 }, partsDuPot: true });
  const x2 = await r2.tour();
  v(x2.fait === true && ch2.estimes.some((x) => x.to === VIEUX && x.data === Reg.donneesSettleMany(['7'])), 'D: a spin left on the live Spin is still settled there');
  /* D2 (review M-2): the V3 window (8000 blocks) — a spin 5000 blocks old, found after a restart by slices of at most 999 blocks, is settled;
   *   with the live 256-block window the same spin is lost; the live Spin given as slotsAvant keeps 256 */
  const long = async (fen) => {
    const ch = faire(new Map([[V3, tb(1)], [VIEUX, 10n ** 9n]]));
    ch.spin(V3, 11, ch.tete - 5000, graine(11, (p) => p === 3));
    ch.spin(V3, 12, ch.tete - 4000, graine(12, (p) => p === 0));
    const rr = Reg.creerRegleur({ cle: CLE, contrat: V3, chainId: 8453, table: SHARES.map(String), blocDeploiement: 150000, rpc: ch.rpc, maintenant: () => 1_000_000, msParBloc: 200,
      slotsAvant: { contrat: VIEUX, table: PRIZES, bloc: 150000 }, partsDuPot: true, ...(fen ? { fenetreSlots: fen } : {}) });
    const x = await rr.tour();
    return { x, ch, etat: rr.etat() };
  };
  const L8 = await long(8000);
  /* the contract author's rule (slots-v3-pay.js planSettleV3: ascending id, target + 3 .. target + 8000) gives the SAME settleMany */
  const REC3 = { game: V3, spinPrice: '500000', devBps: 1000, potShareBps: 5000, shareBps: SHARES, bloc: 1 };
  const ps = planSettleV3({ d: REC3, spins: [{ id: 12, targetBlock: 200000 - 4000 }, { id: 11, targetBlock: 200000 - 5000 }], tete: 200000 });
  v(ps && L8.ch.estimes.some((x) => x.to === V3 && x.data === ps.data), 'D2: the keeper sends exactly planSettleV3\'s settleMany (' + (ps && ps.ids.join(',')) + ')');
  v(L8.x.fait === true && L8.ch.estimes.some((x) => x.to === V3 && x.data === Reg.donneesSettleMany(['11', '12'])), 'D2: an 8000-block window: spins 5000 and 4000 blocks old settled in ascending id (' + JSON.stringify({ fait: L8.x.fait, ids: L8.x.ids, pourquoi: L8.x.pourquoi }) + ')');
  v(L8.ch.plages.length >= 8 && Math.max(...L8.ch.plages) <= 999, 'D2: the window is read back by slices of at most 999 blocks (' + L8.ch.plages.length + ' slices)');
  v(L8.etat.contrats.slots.fenetre === 8000, 'D2: etat() says the window');
  const L2 = await long(null);
  v(!(L2.x.fait === true && L2.ch.estimes.some((x) => x.to === V3)), 'D2: with the live 256-block window the same spins are lost (not sent)');
  return e;
}

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const charger = async (nom, src) => {
  const f = path.join(ICI, 'zz-mut-v3-regl-' + nom + '-' + process.pid + '-' + n + '.mjs');
  fs.writeFileSync(f, src);
  return { f, m: await import(pathToFileURL(f).href + '?t=' + Date.now()) };
};
const vrais = { Slots: await import('./slots-plan.js'), R: await import('./reponse-spin.js'), Reg: await import('./slots-regleur.js') };
const e0 = await verifier(vrais);
vu(e0.length === 0, 'A-D: ' + (e0.join(' | ') || 'all green'));

const MUT = [
  ['plan', 'parts: each share counted on the whole pot', '      reste -= gain;\n', ''],
  ['plan', 'parts: share rounded up', 'gain = (reste * part) / 10000n;', 'gain = (reste * part + 9999n) / 10000n;'],
  ['plan', 'parts: an empty pot becomes COURT', "      return { ...base, points, part, prix: gain, decision: 'LOT',", "      if (gain === 0n && part > 0n) return { ...base, points, part, prix: part, decision: 'COURT', paie: 0n, manque: part };\n      return { ...base, points, part, prix: gain, decision: 'LOT',"],
  ['plan', 'parts ignored', '  if (parts) {\n    const lignesP', '  if (false) {\n    const lignesP'],
  ['plan', 'bilan parts: PLAFONNE again', '    if (d && parts) return', '    if (false) return'],
  ['plan', 'phraseApres: a pending V3 spin said pot short', "  if (b.parts && (b.issue === 'SAUTE'", "  if (false && (b.issue === 'SAUTE'"],
  ['plan', 'phraseAvant: unit ignored', "' ' + unite + ' at the pot read now, paid by Settle.'", "' USDC at the pot read now, paid by Settle.'"],
  ['rep', 'reponse: USDC net said on a TBLOCK prize', "prix === null || unite !== 'USDC' || typeof recu", 'prix === null || typeof recu'],
  ['rep', 'reponse: the action in USDC', "left: ' + fmt(somme) + U", "left: ' + fmt(somme) + ' USDC'"],
  ['rep', 'reponse: the share line skipped', '&& posees && ligne.part !== undefined) res =', '&& posees && false) res ='],
  ['reg', 'keeper: parts flag dropped', 'const plan = Slots.planReglement({ spins, pot, table: tb, tete, parts, fenetre: fen });', 'const plan = Slots.planReglement({ spins, pot, table: tb, tete, fenetre: fen });'],
  ['reg', 'keeper: the V3 window ignored', "fen = x.fenetre || FENETRE;", 'fen = FENETRE;'],
  ['reg', 'keeper: one getLogs over the whole window', 'const b = Math.min(tete, a + Slots.PLAGE_LOGS - 1);', 'const b = tete;'],
  ['reg', 'keeper: the restart scan stays 300 blocks', 'const recul = Math.max(bornes.reculLogs, fen > FENETRE ? fen + Slots.DELAI_CIBLE + 40 : 0);', 'const recul = bornes.reculLogs;'],
  ['plan', 'plan: the window param ignored', 'fin = t + BigInt(fenetre);', 'fin = t + BigInt(FENETRE);'],
  ['reg', 'keeper: parts always on', 'parts: partsDuPot === true, fenetre: fenP };', 'parts: true, fenetre: fenP };'],
];
let tues = 0;
for (const [cle, nom, de, vers] of MUT) {
  const src = SRC[cle];
  vu(src.split(de).length === 2, 'mutant "' + nom + '": unique anchor');
  let e, f = null;
  try {
    const fichier = { plan: 'slots-plan', rep: 'reponse-spin', reg: 'slots-regleur' }[cle];
    const c = await charger(fichier, src.replace(de, () => vers)); f = c.f;
    /* a mutated slots-plan.js is also the one reponse-spin.js and slots-regleur.js would use: rebuild those two on it */
    let mods = { ...vrais, [cle === 'plan' ? 'Slots' : cle === 'rep' ? 'R' : 'Reg']: c.m };
    const extra = [];
    if (cle === 'plan') {
      const base = path.basename(f);
      for (const [k, nomF] of [['R', 'reponse-spin.js'], ['Reg', 'slots-regleur.js']]) {
        const s2 = fs.readFileSync(path.join(ICI, nomF), 'utf8').replace(/from '\.\/slots-plan\.js'/g, "from './" + base + "'");
        const c2 = await charger(nomF.replace('.js', '') + '-sur', s2); extra.push(c2.f); mods[k] = c2.m;
      }
    }
    try { e = await verifier(mods); } finally { for (const x of extra) fs.rmSync(x, { force: true }); }
  } catch (err) { e = ['thrown: ' + err.message]; } finally { if (f) fs.rmSync(f, { force: true }); }
  vu(e.length > 0, 'MUTANT "' + nom + '" turns red');
  if (e.length > 0) tues += 1;
}
console.log('ok slots-v3-reglement - ' + n + ' assertions, ' + tues + '/' + MUT.length + ' mutants killed; DOES NOT PROVE a deployed BlockSlotsV3 nor a real settle');
