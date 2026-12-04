/* test-slots-v3-serveur-20261119.mjs — serveur-web.js serves BlockSlotsV3 ONLY once read on chain (2026-11-19, owner-approved design).
 * On the REAL text of serveur-web.js, its V3 probe and its /api/slots route are EXECUTED (extracted, stubbed context):
 *   A. no V3 record: the probe is OFF, /api/slots answers the live Spin exactly as before (prizes, esperanceBrut, devRouteur);
 *   B. a record whose chain read is OK: /api/slots answers version 3 — contract, router, TBLOCK, price, cuts, 16 shares, esperancePart —
 *      and NO prizes / esperanceBrut / devRouteur (never a USDC prize); the earlier contract is the live Spin;
 *   C. a record read as REFUSE (the chain says otherwise) or NON_LU (node down): the live Spin is served; a first answer while NON_LU waits
 *      for the read in flight (it re-enters the request handler once), never twice;
 *   D. the probe: OK is kept for good, REFUSE / NON_LU are read again; the keeper gets V3 with partsDuPot and the live Spin as slotsAvant
 *      only through a spread AFTER the live config (the live config unchanged without a record); the dev keeper target is cibleDevKeeper();
 *      the two new modules are served;
 *   E. mutants (in memory, on a copy of serveur-web.js's text): each must turn the test red.
 * DOES NOT PROVE: the whole server booting (test-imports-servis.mjs loads its imports), a deployed BlockSlotsV3. */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spinV3, SPIN_ACTIF } from './spin-actif.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SRV = fs.readFileSync(path.join(ICI, 'serveur-web.js'), 'utf8').replace(/\r\n/g, '\n');
const TABLE = [0, 0, 0, 50, 150, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 4000, 5000];
const V3 = spinV3({ chaine: 8453, game: '0x' + '5a'.repeat(20), bloc: 39000000, spinPrice: '500000', devBps: 1000, potShareBps: 5000, shareBps: TABLE, settleWindow: 8000, sweepIdleS: 2592000 });
const entre = (t, a, b) => { const i = t.indexOf(a), j = t.indexOf(b, i + 1); return i >= 0 && j > i ? t.slice(i, j) : ''; };

async function verifier(src) {
  const e = [];
  const v = (c, m) => { if (!c) e.push(m); };
  const sonde = entre(src, '/* 2026-11-19: the V3 probe.', '/* the keeper settles V3');
  const route = entre(src, "  if (chemin === '/api/slots') {", '  /* ══ LES DUELS (2026-10-18)');
  v(sonde.length > 500 && route.length > 500, 'the probe and the route are found');
  const monter = (SPIN_V3, lecture) => {
    const f = new Function('SPIN_V3', 'sonderV3', 'rpcServeur', 'setTimeout', 'setInterval', 'console', sonde + '\n;return { sondeSlotsV3, sonderSlotsV3, spinV3Servi };');
    let lus = 0;
    const m = f(SPIN_V3, async () => { lus += 1; return lecture(lus); }, null, () => ({ unref() {} }), () => ({ unref() {} }), { log() {} });
    return { ...m, lus: () => lus };
  };
  const appeler = async (S, SPIN_V3) => {
    const sortie = { corps: null, entrees: 0 };
    const res = { writeHead() {}, end(x) { sortie.corps = JSON.parse(x); } };
    const regleurSlots = { etat: () => ({ etat: 'OFF', adresse: null }) };
    /* 2026-11-23 (switch V4): the route first asks whether the V4 games are served; here they are OFF (this file checks the V3 path;
     *   the V4 branch is read by test-switch-v4-20261123.mjs) */
    const f = new Function('chemin', 'req', 'res', 'SPIN_V3', 'SPIN_ACTIF', 'sondeSlotsV3', 'sonderSlotsV3', 'spinV3Servi', 'regleurSlots', 'traiterRequete', 'setTimeout',
      'JV4', 'sondeJeuxV4', 'sonderJeuxV4Srv', 'jeuxV4Servis',
      'return (async () => {' + route + '})();');
    let fin; const fini = new Promise((ok) => { fin = ok; });
    const traiter = (req, r) => { sortie.entrees += 1; return f('/api/slots', req, r, SPIN_V3, SPIN_ACTIF, S.sondeSlotsV3, S.sonderSlotsV3, S.spinV3Servi, regleurSlots, traiter, setTimeout,
      { JEUX_V4_LIVE: false }, { etat: 'OFF' }, () => Promise.resolve(), () => false).then(() => { if (sortie.corps) fin(); }); };
    await traiter({ method: 'GET' }, res);
    await Promise.race([fini, new Promise((ok) => setTimeout(ok, 1500))]);
    return sortie;
  };
  /* A */
  const A = monter(null, () => ({ ok: true }));
  v(A.sondeSlotsV3.etat === 'OFF' && A.spinV3Servi() === null, 'A: no record: probe OFF, nothing served');
  const ra = await appeler(A, null);
  v(ra.corps && ra.corps.contrat === SPIN_ACTIF.contrat && Array.isArray(ra.corps.prizes) && ra.corps.esperanceBrut === String(SPIN_ACTIF.esperanceBrut) && ra.corps.version === undefined && !!ra.corps.devRouteur, 'A: /api/slots = the live Spin as before');
  await A.sonderSlotsV3();
  v(A.lus() === 0, 'A: no record, no chain read');
  /* B */
  const B = monter(V3, () => ({ ok: true }));
  await B.sonderSlotsV3();
  v(B.sondeSlotsV3.etat === 'OK' && B.spinV3Servi() === V3, 'B: read OK: V3 served');
  const rb = await appeler(B, V3);
  const c = rb.corps || {};
  v(c.ok === true && c.version === 3 && c.contrat === V3.contrat && c.routeur === V3.routeur && c.tblock === V3.tblock && c.prixSpin === '500000' && c.devBps === 1000 && c.potShareBps === 5000, 'B: version 3 with its contract, router, TBLOCK, price, cuts');
  v(Array.isArray(c.shareBps) && c.shareBps.join(',') === TABLE.join(',') && c.esperancePart && c.esperancePart.partBpsMillioniemes === '25601154' && c.esperancePart.probGainBps === 2106, 'B: 16 shares and the expected share of the pot');
  v(!('prizes' in c) && !('esperanceBrut' in c) && !('devRouteur' in c), 'B: never a USDC prize table, a USDC average or a payDev part');
  v(c.fenetre === 8000 && c.sweepIdleS === 2592000, 'B: the V3 settle window (8000) and idle delay, from the record read on chain, never 256');
  v(ra.corps && ra.corps.fenetre === 256, 'B: the live Spin keeps its 256-block window');
  v(c.contratAvant === SPIN_ACTIF.contrat, 'B: the live Spin is named as the earlier contract');
  await B.sonderSlotsV3();
  v(B.lus() === 1, 'B: OK is kept: never read again');
  /* C */
  const C1 = monter(V3, () => ({ ok: false, lu: true, pourquoi: 'shareTable() differs from the record' }));
  await C1.sonderSlotsV3();
  const rc1 = await appeler(C1, V3);
  v(C1.sondeSlotsV3.etat === 'REFUSE' && rc1.corps && rc1.corps.version === undefined && Array.isArray(rc1.corps.prizes), 'C: REFUSE: the live Spin is served');
  const C2 = monter(V3, (k) => (k === 1 ? { ok: false, lu: false, pourquoi: 'node down' } : { ok: true }));
  const rc2 = await appeler(C2, V3);
  v(rc2.entrees === 2 && C2.lus() === 1 && rc2.corps && rc2.corps.version === undefined, 'C: first answer while NON_LU waits for the read, re-enters once, then serves the live Spin (' + JSON.stringify({ entrees: rc2.entrees, lus: C2.lus() }) + ')');
  await C2.sonderSlotsV3();
  v(C2.sondeSlotsV3.etat === 'OK' && C2.lus() === 2, 'C: NON_LU is read again, then OK');
  const rc3 = await appeler(C2, V3);
  v(rc3.corps && rc3.corps.version === 3 && rc3.entrees === 1, 'C: once OK, served at once');
  /* D */
  const ctxR = entre(src, 'const regleurSlots = ESSAI_SRV.actif', "if (regleurSlots.demarrer())");
  /* 2026-11-20: the rolls V3 config (its own key, rollsV3) is spread after it — CHANGED ON PURPOSE */
  /* 2026-11-23 (switch V4): the V4 configs take the place of the V3 ones once the switch is on (the V3 ones stay, used without it) */
  v(/\n    \.\.\.\(REGLEUR_SLOTS_V4 \|\| REGLEUR_SLOTS_V3\), \.\.\.\(REGLEUR_ROLLS_V4 \|\| REGLEUR_ROLLS_V3\) \}\);\s*$/.test(ctxR), 'D: the keeper configs (V4 else V3; slots, then rolls) are spread LAST into creerRegleur');
  v(/const REGLEUR_SLOTS_V3 = SPIN_V3 \? \{ contrat: SPIN_V3\.contrat, table: \[\.\.\.SPIN_V3\.shareBps\], blocDeploiement: SPIN_V3\.bloc, partsDuPot: true, fenetreSlots: SPIN_V3\.fenetre,\n  slotsAvant: SPIN_V3\.avant \? \{ contrat: SPIN_V3\.avant\.contrat, table: \[\.\.\.SPIN_V3\.avant\.table\], bloc: SPIN_V3\.avant\.bloc \} : null \} : \{\};/.test(src), 'D: V3 keeper = its shares (partsDuPot), its block, the live Spin as slotsAvant; {} without a record');
  v(/spin: SPIN_ACTIF && SPIN_ACTIF\.devRouteur \? cibleDevKeeper\(\) : null,/.test(src) && !/spin: SPIN_V3/.test(src), 'D: the dev keeper target is cibleDevKeeper(), never V3');
  v(src.includes("'slots-v3-pay.js', 'slots-v3-deploiement.js',"), 'D: the app module and its record are served');
  v(/slotsV3: \{ etat: sondeSlotsV3\.etat, pourquoi: sondeSlotsV3\.pourquoi/.test(src), 'D: /sante says the probe');
  return e;
}

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const e0 = await verifier(SRV);
vu(e0.length === 0, 'A-D on serveur-web.js: ' + (e0.join(' | ') || 'all green'));
const MUT = [
  ['V3 served without a chain read', "const spinV3Servi = () => (SPIN_V3 && sondeSlotsV3.etat === 'OK' ? SPIN_V3 : null);", 'const spinV3Servi = () => (SPIN_V3 ? SPIN_V3 : null);'],
  ['REFUSE taken as OK', "etat: r.ok ? 'OK' : r.lu ? 'REFUSE' : 'NON_LU'", "etat: r.ok || r.lu ? 'OK' : 'NON_LU'"],
  ['OK not kept (read again)', "  if (!SPIN_V3 || sondeSlotsV3.etat === 'OK') return Promise.resolve();", '  if (!SPIN_V3) return Promise.resolve();'],
  ['V3 answer carries the USDC prizes', 'shareBps: [...v3S.shareBps], esperancePart: { ...v3S.esperance },', 'shareBps: [...v3S.shareBps], esperancePart: { ...v3S.esperance }, prizes: SPIN_ACTIF.config.prizes,'],
  ['V3 answer without version', "rendreS({ ok: true, etat: 'OUVERT', version: 3, contrat: v3S.contrat,", "rendreS({ ok: true, etat: 'OUVERT', contrat: v3S.contrat,"],
  ['no wait for the read in flight', "    if (SPIN_V3 && sondeSlotsV3.etat === 'NON_LU' && !req.slotsV3Attendu) {", '    if (false) {'],
  ['the wait loops', '      req.slotsV3Attendu = true;\n', ''],
  /* 2026-11-20: the anchor follows the new last line (the rolls V3 config spread after the slots one) */
  ['keeper slots config dropped', '    ...(REGLEUR_SLOTS_V4 || REGLEUR_SLOTS_V3), ...(REGLEUR_ROLLS_V4 || REGLEUR_ROLLS_V3) });', '    ...(REGLEUR_ROLLS_V4 || REGLEUR_ROLLS_V3) });'],
  ['keeper V3 without the parts rule', 'blocDeploiement: SPIN_V3.bloc, partsDuPot: true,', 'blocDeploiement: SPIN_V3.bloc,'],
  ['keeper V3 with the live window', ' fenetreSlots: SPIN_V3.fenetre,', ''],
  ['V3 answer with the live window', '        fenetre: v3S.fenetre, sweepIdleS:', '        fenetre: 256, sweepIdleS:'],
  ['dev keeper on V3', 'spin: SPIN_ACTIF && SPIN_ACTIF.devRouteur ? cibleDevKeeper() : null,', 'spin: SPIN_V3 ? SPIN_V3.contrat : null,'],
];
let tues = 0;
for (const [nom, de, vers] of MUT) {
  vu(SRV.split(de).length === 2, 'mutant "' + nom + '": unique anchor');
  let e; try { e = await verifier(SRV.replace(de, () => vers)); } catch (err) { e = ['thrown: ' + err.message]; }
  vu(e.length > 0, 'MUTANT "' + nom + '" turns red');
  if (e.length > 0) tues += 1;
}
console.log('ok slots-v3-serveur - ' + n + ' assertions, ' + tues + '/' + MUT.length + ' mutants killed; DOES NOT PROVE the whole server booting nor a deployed BlockSlotsV3');
