/* test-rolls-slots-v3-live-20261120.mjs — the router rolls and slots turned ON (2026-11-20).
 *   A. THE RECORDS vs THE CHAIN READS: contracts/noter-deploiement-jeux-v3.mjs construireFiches (pure) on reads built like the CLI's
 *      (two nodes): it writes exactly the committed records (rolls-v3-deploiement.js, slots-v3-deploiement.js, only the code hash
 *      substituted: a stub code cannot hash to the real one), and REFUSES a code hash, a deployer, an input, a status, a getter, a port
 *      or a node that disagrees;
 *   B. THE PROBE of the rolls (rolls-v3-pay.js verifierRollsV3Lu / sonderRollsV3) on a fake node: OK on the record's values; each rule
 *      that differs is refused as read; a value not read is "retry"; another code hash and wired() false are refused;
 *   C. THE SWITCH: v3-live.js ROLLS_SPINS_V3_LIVE = true with both records present; the server serves the router rolls only through
 *      rollsV3Servi (its probe OK), the keeper gets the rollsV3 config, the journal and the volume scan read the V3 game;
 *   D. THE PAY PATH (app.html envoyerAppelsSansCompte, executed): a plan with a router pay (margeGazBps) is NEVER sent as a wallet batch,
 *      it goes one call at a time with the margin; a plan without one keeps the atomic batch; bcSigner forwards the margin;
 *      the keeper guard (slots-regleur.js verifierEnvoi) admits only a canonical settleMany to the rolls V3 game;
 *   F. the fees page (frais-risques.js rendre, executed): the Roll row is the router roll, no Week pass or pass pot, the fixed shares, the
 *      pot in TBLOCK, the 8000-block window;
 *   E. mutants (in memory, on copies): each must turn the test red.
 * DOES NOT PROVE: the chain itself (banc-rolls-slots-v3-live-fork-20261120 reads the deployed games on a fork), a real wallet. */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { selecteur, keccak256Hex } from './keccak.js';
import { PACK_V3 } from './economie-v3-pack-deploiement.js';
import * as V3L from './v3-live.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const lire = (f) => fs.readFileSync(path.join(ICI, f), 'utf8');
const w = (x) => '0x' + BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => '0x' + String(a).toLowerCase().slice(2).padStart(64, '0');
const K = (h) => keccak256Hex(Uint8Array.from(String(h).slice(2).match(/../g).map((x) => parseInt(x, 16))));
const CODE_R = '0x6080604052aa', CODE_S = '0x6080604052bb';
const PACK = JSON.parse(JSON.stringify(PACK_V3));
PACK.slots[0].codehash = K(CODE_R); PACK.slots[1].codehash = K(CODE_S);
const [sR, sS] = PACK.slots;
const TXR = '0x1cb280c388184d73080970ec087169dd9a4016438befd8a88fe5cca9f7941f7b', TXS = '0x8c1bcf9009420f1b5680116dd22256784e0a1d896d9eb75c9a4e70402f96cb75';
const ROLL_PORT = '0xf393d5c01bf0984675deea059769fba90fe09051', PASS_PORT = '0x49879f5f02cbff5c2342d1ae6a7423c3ca9df90a';
/* the reads one node gives, built from the pack's args (what the chain answered on 2026-11-20, see the fork bench) */
function lecture() {
  const a = sR.args, b = sS.args;
  const deploi = (s, tx, bloc) => ({ tx: { hash: tx, from: PACK.deployeur, to: '0x4e59b44847b379578588920ca78fbf26c0b4956c', input: s.salt + s.initcode.replace(/^0x/, ''), blockNumber: '0x' + bloc.toString(16) },
    recu: { status: '0x1', blockNumber: '0x' + bloc.toString(16) }, premierBloc: bloc });
  return {
    chaine: 8453,
    BlockRollsV3: { code: CODE_R, ...deploi(sR, TXR, 59681823), getters: { 'ROUTER()': wa(a.router), 'TBLOCK()': wa(a.expectedTblock), 'USDC()': wa(a.expectedUsdc), 'DEST()': wa(a.dest), 'VAULT()': wa(a.dest),
      'DEV_WALLET()': wa(a.devWallet), 'DEV_BPS()': w(a.devBps), 'POT_SHARE_BPS()': w(a.potShareBps), 'SETTLE_WINDOW()': w(8000), 'SWEEP_IDLE()': w(2592000), 'ROLL_PRICE()': w(a.rollPrice),
      'PASS_PRICE()': w(a.passPrice), 'PASS_ROLLS()': w(a.passRolls), 'PASS_WINDOW()': w(a.passWindow), 'PRIZE5_BPS()': w(a.prize5Bps), 'PRIZE4_BPS()': w(a.prize4Bps), 'PRIZE3_BPS()': w(a.prize3Bps),
      'PRIZE2_BPS()': w(a.prize2Bps), 'MIN_SCORE()': w(a.minScore), 'DRAW_BOUNTY_BPS()': w(50), 'ROLL_PORT()': wa(ROLL_PORT), 'PASS_PORT()': wa(PASS_PORT) },
      ports: { roll: { 'PRICE_USDC()': w(a.rollPrice), 'USDC_SPLIT()': wa(a.devWallet) + w(a.devBps).slice(2), 'CORE()': wa(sR.adresse), 'ROUTER()': wa(a.router) },
        pass: { 'PRICE_USDC()': w(a.passPrice), 'USDC_SPLIT()': wa(a.devWallet) + w(a.devBps).slice(2), 'CORE()': wa(sR.adresse), 'ROUTER()': wa(a.router) } } },
    BlockSlotsV3: { code: CODE_S, ...deploi(sS, TXS, 59682049), getters: { 'ROUTER()': wa(b.router), 'TBLOCK()': wa(b.expectedTblock), 'USDC()': wa(b.expectedUsdc), 'DEST()': wa(b.dest), 'VAULT()': wa(b.dest),
      'DEV_WALLET()': wa(b.devWallet), 'DEV_BPS()': w(b.devBps), 'POT_SHARE_BPS()': w(b.potShareBps), 'SETTLE_WINDOW()': w(8000), 'SWEEP_IDLE()': w(2592000), 'SPIN_PRICE()': w(b.spinPrice),
      'PRICE_USDC()': w(b.spinPrice), 'USDC_SPLIT()': wa(b.devWallet) + w(b.devBps).slice(2), 'shareTable()': '0x' + b.shareBps.map((x) => w(x).slice(2)).join('') } },
  };
}
const avec = (f) => { const l = lecture(); f(l); return l; };

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const charger = async (src, nom) => { const f = path.join(ICI, 'zz-mut-' + nom + '-' + process.pid + '-' + n + '.mjs'); fs.writeFileSync(f, src); try { return await import(pathToFileURL(f).href + '?t=' + Date.now()); } finally { fs.rmSync(f, { force: true }); } };

/* ---------------------------------------------------------------- A */
async function verifierA(N) {
  const e = []; const v = (c, m) => { if (!c) e.push(m); };
  const r = N.construireFiches({ pack: PACK, lus: [lecture(), lecture()] });
  v(r.ok === true, 'A: the reads of two agreeing nodes give the records (' + r.pourquoi + ')');
  if (r.ok) {
    const sub = (t, h) => t.replace(/codehash: '0x[0-9a-f]{64}'/, "codehash: '" + h + "'");
    v(sub(N.texteFiche('rolls', r.rolls), PACK_V3.slots[0].codehash) === lire('rolls-v3-deploiement.js'), 'A: rolls-v3-deploiement.js is exactly what the noter writes from those reads');
    v(sub(N.texteFiche('slots', r.slots), PACK_V3.slots[1].codehash) === lire('slots-v3-deploiement.js'), 'A: slots-v3-deploiement.js is exactly what the noter writes from those reads');
    v(r.rolls.rollPort === ROLL_PORT && r.rolls.passPort === PASS_PORT && r.rolls.bloc === 59681823 && r.rolls.tx === TXR && r.slots.bloc === 59682049 && r.slots.tx === TXS, 'A: ports, blocks and txs come from the reads');
  }
  const refus = [
    ['another runtime code', (l) => { l.BlockRollsV3.code = '0x6080604052cc'; }],
    ['no code', (l) => { l.BlockSlotsV3.code = '0x'; }],
    ['another deployer', (l) => { l.BlockRollsV3.tx.from = '0x' + '12'.repeat(20); }],
    ['not through the CREATE2 proxy', (l) => { l.BlockSlotsV3.tx.to = '0x' + '34'.repeat(20); }],
    ['another input', (l) => { l.BlockRollsV3.tx.input = l.BlockRollsV3.tx.input.slice(0, -2) + '00'; }],
    ['a failed receipt', (l) => { l.BlockSlotsV3.recu.status = '0x0'; }],
    ['a block that is not the first with code', (l) => { l.BlockRollsV3.premierBloc = 59681822; }],
    ['another router', (l) => { l.BlockRollsV3.getters['ROUTER()'] = wa('0x' + '56'.repeat(20)); }],
    ['another vault', (l) => { l.BlockSlotsV3.getters['VAULT()'] = wa('0x' + '57'.repeat(20)); }],
    ['another roll price', (l) => { l.BlockRollsV3.getters['ROLL_PRICE()'] = w(400000); }],
    ['another 5/5 share', (l) => { l.BlockRollsV3.getters['PRIZE5_BPS()'] = w(4000); }],
    ['another settle window', (l) => { l.BlockSlotsV3.getters['SETTLE_WINDOW()'] = w(256); }],
    ['a port whose core is another game', (l) => { l.BlockRollsV3.ports.roll['CORE()'] = wa('0x' + '58'.repeat(20)); }],
    ['a port with another price', (l) => { l.BlockRollsV3.ports.pass['PRICE_USDC()'] = w(1); }],
    ['another share table', (l) => { const t = l.BlockSlotsV3.getters['shareTable()']; l.BlockSlotsV3.getters['shareTable()'] = t.slice(0, -64) + w(4900).slice(2); }],
    ['another chain', (l) => { l.chaine = 1; }],
  ];
  for (const [nom, f] of refus) { const x = N.construireFiches({ pack: PACK, lus: [avec(f), avec(f)] }); v(x.ok === false, 'A: refused (both nodes): ' + nom); }
  const d = N.construireFiches({ pack: PACK, lus: [lecture(), avec((l) => { l.BlockRollsV3.tx.hash = '0x' + 'ab'.repeat(32); })] });
  v(d.ok === false && /two nodes/.test(d.pourquoi), 'A: two nodes that disagree: refused');
  v(N.construireFiches({ pack: PACK, lus: [lecture()] }).ok === false, 'A: one node only: refused');
  return e;
}
const NOTER = lire('contracts/noter-deploiement-jeux-v3.mjs');
const eA = await verifierA(await import('./contracts/noter-deploiement-jeux-v3.mjs'));
vu(eA.length === 0, 'A on the noter: ' + (eA.join(' | ') || 'all green'));

/* ---------------------------------------------------------------- B */
const RV = await import('./rolls-v3-pay.js');
function noeud(v3, { code = CODE_R, sauf = {}, panne = false } = {}) {
  const base = { 'ROUTER()': wa(v3.routeur), 'TBLOCK()': wa(v3.tblock), 'ROLL_PORT()': wa(v3.rollPort), 'PASS_PORT()': wa(v3.passPort), 'ROLL_PRICE()': w(v3.rollPrice), 'PASS_PRICE()': w(v3.passPrice),
    'DEV_BPS()': w(v3.devBps), 'POT_SHARE_BPS()': w(v3.potShareBps), 'PRIZE5_BPS()': w(v3.partsBps[5]), 'PRIZE4_BPS()': w(v3.partsBps[4]), 'PRIZE3_BPS()': w(v3.partsBps[3]), 'PRIZE2_BPS()': w(v3.partsBps[2]),
    'MIN_SCORE()': w(v3.minScore), 'SETTLE_WINDOW()': w(v3.fenetre), 'SWEEP_IDLE()': w(v3.sweepIdleS), 'wired()': w(1), ...sauf };
  const parSel = Object.fromEntries(Object.entries(base).map(([k, x]) => [selecteur(k).toLowerCase(), x]));
  return async (m, p) => { if (panne) throw new Error('down'); if (m === 'eth_getCode') return code; if (m !== 'eth_call') throw new Error(m); const x = parSel[String(p[0].data).toLowerCase()]; if (x === undefined) throw new Error('unknown'); if (x === null) throw new Error('not read'); return x; };
}
async function verifierB(M) {
  const e = []; const v = (c, m) => { if (!c) e.push(m); };
  v(!!M.ROLLS_V3 && M.ROLLS_V3.contrat === PACK_V3.slots[0].adresse && M.ROLLS_V3.fenetre === 8000 && M.ROLLS_V3.codehash === PACK_V3.slots[0].codehash, 'B: ROLLS_V3 = the record (address, window, code hash)');
  const v3 = M.rollsV3({ ...M.ROLLS_V3_DEPLOIEMENT, codehash: K(CODE_R) });
  v(!!v3 && v3.partsBps[5] === 5000 && v3.partsBps[2] === 20 && v3.minScore === 2, 'B: the descriptor carries the shares and the minimum score');
  v((await M.sonderRollsV3({ rpc: noeud(v3), v3 })).ok === true, 'B: the probe answers OK on the record values');
  for (const [k, x] of [['ROUTER()', wa('0x' + '61'.repeat(20))], ['TBLOCK()', wa('0x' + '62'.repeat(20))], ['ROLL_PORT()', wa(PASS_PORT)], ['PASS_PORT()', wa(ROLL_PORT)], ['ROLL_PRICE()', w(1)],
    ['DEV_BPS()', w(900)], ['POT_SHARE_BPS()', w(4000)], ['PRIZE5_BPS()', w(4999)], ['PRIZE2_BPS()', w(0)], ['MIN_SCORE()', w(3)], ['SETTLE_WINDOW()', w(256)], ['SWEEP_IDLE()', w(1)], ['wired()', w(0)]]) {
    const r = await M.sonderRollsV3({ rpc: noeud(v3, { sauf: { [k]: x } }), v3 });
    v(r.ok === false && r.lu === true, 'B: another ' + k + ' = refused as read');
  }
  { const r = await M.sonderRollsV3({ rpc: noeud(v3, { sauf: { 'PRIZE3_BPS()': null } }), v3 }); v(r.ok === false && r.lu === false, 'B: a value not read = retry'); }
  { const r = await M.sonderRollsV3({ rpc: noeud(v3, { code: '0x6080604052ab' }), v3 }); v(r.ok === false && r.lu === true && /code hash/.test(r.pourquoi), 'B: another runtime code = refused'); }
  { const r = await M.sonderRollsV3({ rpc: noeud(v3, { code: '0x' }), v3 }); v(r.ok === false && r.lu === true, 'B: no code = refused'); }
  { const r = await M.sonderRollsV3({ rpc: noeud(v3, { panne: true }), v3 }); v(r.ok === false && r.lu === false, 'B: node down = retry'); }
  for (const [k, x] of [['chaine', 1], ['bloc', 0], ['settleWindow', 9000], ['codehash', '0x12'], ['prize5Bps', 0], ['minScore', 1], ['rollPort', '0x12']]) v(M.rollsV3({ ...M.ROLLS_V3_DEPLOIEMENT, [k]: x }) === null, 'B: a record with ' + k + ' = ' + x + ' gives nothing');
  v(M.gainV3(v3, 10000n, 5) === 5000n && M.gainV3(v3, 10000n, 1) === 0n && M.gainV3(v3, null, 5) === null, 'B: a win = pot x share / 10000; under the minimum nothing; pot not read: no figure');
  return e;
}
const SRC_RV = lire('rolls-v3-pay.js');
const eB = await verifierB(RV);
vu(eB.length === 0, 'B on rolls-v3-pay.js: ' + (eB.join(' | ') || 'all green'));

/* ---------------------------------------------------------------- C */
const SRV = lire('serveur-web.js');
vu(V3L.ROLLS_SPINS_V3_LIVE === true && RV.ROLLS_V3_DEPLOIEMENT !== null && (await import('./slots-v3-deploiement.js')).SLOTS_V3_DEPLOIEMENT !== null, 'C: the switch is ON and both records exist');
vu(SRV.includes('const rollsV3Servi = () => (ROLLS_V3 && sondeRollsV3.etat === \'OK\' ? ROLLS_V3 : null);') /* 2026-11-23 (switch V4): the V4 rolls come first once probed; else this V3 branch, unchanged */
  && SRV.includes("const rollsServi = jeuxV4Servis() ? { version: 4, contrat: JV4.ROLLS_V4,") && SRV.includes(': !v3R ? rolls : { version: 3, contrat: v3R.contrat,')
  && SRV.includes('seuilVolumeUsd: SEUIL_VOLUME_JOUR_USD, veille, rolls: rollsServi,'), 'C: /api/tirage serves the router rolls only once the probe read them OK, else the live BlockRolls');
vu(SRV.includes('prixRoll: v3R.rollPrice, prixPass: null, passRolls: null,'), 'C: the served router rolls carry no pass (never offered)');
/* 2026-11-23 (switch V4): the keeper's rolls slot follows the V4 rolls once the switch is on (the V3 config stays, used without it) */
vu(SRV.includes('...(REGLEUR_SLOTS_V4 || REGLEUR_SLOTS_V3), ...(REGLEUR_ROLLS_V4 || REGLEUR_ROLLS_V3) });') && SRV.includes('rollsV3: { contrat: ROLLS_V3.contrat, bloc: ROLLS_V3.bloc, fenetre: ROLLS_V3.fenetre,')
  && SRV.includes("rollsJoues: { contrat: contratRollsKeeper,"), 'C: the keeper settles the V3 rolls in their window AND the live BlockRolls leftovers');
vu(SRV.includes("rollsV3: ok(ROLLS_V3 && ROLLS_V3.contrat)") && SRV.includes("const adresses = [c.rolls, c.rollsV3, c.skins, c.duels, c.missions].filter(Boolean);"), 'C: the journal reads the V3 game (TBLOCK payouts)');
vu(SRV.includes("if (ROLLS_V3) await crediterVolumeRollsDe(ROLLS_V3.contrat, ROLLS_V3.bloc, 'rollsV3Scan');"), 'C: the day volume scan reads the V3 rolls too');
vu(SRV.includes("'rolls-v3-pay.js', 'rolls-v3-deploiement.js',"), 'C: the app modules are served');

/* ---------------------------------------------------------------- D */
const APP = lire('app.html');
const entre = (t, a, b) => { const i = t.indexOf(a), j = t.indexOf(b, i + 1); return i >= 0 && j > i ? t.slice(i, j) : ''; };
async function verifierD(app, regleur) {
  const e = []; const v = (c, m) => { if (!c) e.push(m); };
  const src = entre(app, 'async function envoyerAppelsSansCompte(appels, c) {', 'const recuDe = async');
  v(src.length > 200, 'D: the sender is found');
  const traces = [];
  const ctx = {
    envoyerLotAtomique: async (o) => { traces.push(['lot', o.calls.length]); return { etat: 'CONFIRME', hash: '0x1' }; },
    envoyerDepuisWallet: async (o) => { traces.push(['seul', o.margeGazBps]); return { etat: 'CONFIRME', hash: '0x' + traces.length }; },
    window: { ethereum: {} }, rpc: async () => null, CHAINE: 8453,
  };
  const f = new Function(...Object.keys(ctx), src + '\nreturn envoyerAppelsSansCompte;')(...Object.values(ctx));
  await f([{ to: '0x' + '01'.repeat(20), data: '0x' }, { to: '0x' + '02'.repeat(20), data: '0x', margeGazBps: 13000 }], '0x' + 'aa'.repeat(20));
  v(traces.length === 2 && traces[0][0] === 'seul' && traces[0][1] === null && traces[1][0] === 'seul' && traces[1][1] === 13000, 'D: a plan with a router pay: never a batch, each call alone, the pay with +30 % (' + JSON.stringify(traces) + ')');
  traces.length = 0;
  await f([{ to: '0x' + '01'.repeat(20), data: '0x' }, { to: '0x' + '02'.repeat(20), data: '0x' }], '0x' + 'aa'.repeat(20));
  v(traces.length === 1 && traces[0][0] === 'lot', 'D: a plan without a margin keeps the atomic batch');
  v(entre(app, 'async function bcSigner(m, appels', 'async function bcPeutGrouper(').includes('margeGazBps: c.margeGazBps ?? null'), 'D: the chat signer forwards the margin');
  const c3 = PACK_V3.slots[0].adresse, sm = selecteur('settleMany(uint256[])').toLowerCase().slice(2);
  const tx = (data) => ({ chainId: 8453n, value: 0n, to: c3, data });
  const ok = (() => { try { return regleur.verifierEnvoi(tx('0x' + sm + w(32).slice(2) + w(2).slice(2) + w(7).slice(2) + w(9).slice(2)), { contrat: null, chainId: 8453, rollsV3: c3 }); } catch (_) { return null; } })();
  v(ok === 2, 'D: the keeper guard admits a canonical settleMany of 2 rolls to BlockRollsV3');
  for (const [nom, d] of [['settle(uint256)', '0x' + selecteur('settle(uint256)').slice(2) + w(7).slice(2)], ['closeDay', '0x' + selecteur('closeDay(uint32)').slice(2) + w(1).slice(2)], ['sweep()', selecteur('sweep()')], ['11 rolls', '0x' + sm + w(32).slice(2) + w(11).slice(2) + Array.from({ length: 11 }, (_, i) => w(i).slice(2)).join('')]]) {
    let jete = false; try { regleur.verifierEnvoi(tx(d), { contrat: null, chainId: 8453, rollsV3: c3 }); } catch (_) { jete = true; }
    v(jete, 'D: the keeper guard refuses ' + nom + ' to BlockRollsV3');
  }
  return e;
}
const SRC_REG = lire('slots-regleur.js');
const eD = await verifierD(APP, await import('./slots-regleur.js'));
vu(eD.length === 0, 'D: ' + (eD.join(' | ') || 'all green'));

/* ---------------------------------------------------------------- F. the fees page with the router rolls (frais-risques.js) */
const SRC_FR = lire('frais-risques.js');
async function verifierF(FR) {
  const e = []; const v = (c, m) => { if (!c) e.push(m); };
  const t = FR.rendre(FR.CHIFFRES, { rolls: { version: 3, pot: '250000000000000000000000', potLu: '2026-11-20T00:00:00.000Z' } }).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  v(/Roll 0\.50 USDC Paid through the TBLOCK payment router: 10% \(0\.05 USDC\) stays USDC for TokenizedBlock, the rest buys TBLOCK; 50% of that TBLOCK goes to the roll pot, the rest to the holders vault\. It counts as play for the holders vault this week\./.test(t), 'F: the Roll row is the router roll');
  v(!/Week pass/.test(t) && !/Pass pot/.test(t) && !/day-pass draw/.test(t), 'F: no Week pass, no pass pot, no day-pass risk on the page');
  v(/5 → 50% of the roll pot, 4 → 10% of the roll pot, 3 → 2% of the roll pot, 2 → 0\.2% of the roll pot/.test(t) && /nobody can change them/.test(t), 'F: the prizes are the fixed shares');
  v(/Roll pot right now 250,000\.00 TBLOCK/.test(t), 'F: the pot read is said in TBLOCK');
  v(/within 8000 blocks of its target block/.test(t) && !/Who can change the roll prizes/.test(t), 'F: the 8000-block window; no UNIT-creator risk (the shares are immutable)');
  return e;
}
const eF = await verifierF(await import('./frais-risques.js'));
vu(eF.length === 0, 'F: ' + (eF.join(' | ') || 'all green'));

/* ---------------------------------------------------------------- E. mutants */
const MUT = [
  ['A', 'noter', 'code hash not compared', "      if (ch !== bas(s.codehash)) return p(", "      if (false) return p("],
  ['A', 'noter', 'deployer not compared', " || bas(tx.from) !== bas(pack.deployeur)) return p(", ") return p("],
  ['A', 'noter', 'input not compared', "      if (bas(tx.input) !== bas('0x' + String(s.salt)", "      if (false && bas(tx.input) !== bas('0x' + String(s.salt)"],
  ['A', 'noter', 'status not compared', "      if (rc.status !== '0x1') return p(", "      if (false) return p("],
  ['A', 'noter', 'port core not compared', "if (motAdr(P['CORE()']) !== bas(s.adresse)) return p(", "if (false) return p("],
  ['A', 'noter', 'nodes not compared', "for (const f of fiches.slice(1)) if (", "for (const f of []) if ("],
  ['A', 'noter', 'one node enough', "if (!Array.isArray(lus) || lus.length < 2) return refus(", "if (!Array.isArray(lus) || lus.length < 1) return refus("],
  ['B', 'rv', 'code hash not compared', "  if (hashDuCodeRolls(lu.code) !== v3.codehash) return", "  if (false) return"],
  ['B', 'rv', 'wired not read', "'SETTLE_WINDOW()', 'SWEEP_IDLE()', 'wired()']);", "'SETTLE_WINDOW()', 'SWEEP_IDLE()']);"],
  ['B', 'rv', 'a missing read taken as refused', "if (motDe(lu[s]) === null) return { ok: false, lu: false, pourquoi: s + ' was not read' };", "if (motDe(lu[s]) === null) return { ok: false, lu: true, pourquoi: s + ' was not read' };"],
  ['B', 'rv', 'the 2/5 share not compared', " ['PRIZE2_BPS()', 'u', v3.partsBps[2]],\n", '\n'],
  ['B', 'rv', 'record on any chain', "  if (Number(rec.chaine) !== 8453) return null;\n", ''],
  ['D', 'app', 'router pay in a wallet batch', "  if (Array.isArray(appels) && appels.some((a) => a && a.margeGazBps)) return envoyerUnParUn(appels, c);\n", ''],
  ['D', 'app', 'margin dropped one by one', "margeGazBps: a.margeGazBps ?? null }); }", "margeGazBps: null }); }"],
  ['F', 'fr', 'the router rolls record ignored by the page', '  const r3 = C.rollsV3 || null;', '  const r3 = null;'],
  ['F', 'fr', 'the classic pass row kept with the router rolls', "  const jeux = carte('Game', 'Prizes, and what is real today', table(r3 ? [", "  const jeux = carte('Game', 'Prizes, and what is real today', table(false ? ["],
  ['D', 'reg', 'keeper sends anything to the rolls V3', "    if (d.startsWith(SEL_SETTLE_MANY)) return lotCanonique(d, Number(bornes.rollsParTx) > 0 ? Number(bornes.rollsParTx) : 10);\n    throw new Error('keeper: refused, only settleMany is ever sent to the router rolls contract');", "    return 1;"],
];
let tues = 0;
for (const [p, cible, nom, de, vers] of MUT) {
  const src = cible === 'noter' ? NOTER : cible === 'rv' ? SRC_RV : cible === 'app' ? APP : cible === 'fr' ? SRC_FR : SRC_REG;
  vu(src.split(de).length === 2, 'mutant "' + nom + '": unique anchor');
  const m = src.replace(de, () => vers);
  let e;
  try {
    if (cible === 'noter') e = await verifierA(await charger(m.replace(/'\.\.\/keccak\.js'/g, "'./keccak.js'").replace("'../economie-v3-pack-deploiement.js'", "'./economie-v3-pack-deploiement.js'"), 'noter-v3'));
    else if (cible === 'rv') e = await verifierB(await charger(m, 'rolls-v3-pay'));
    else if (cible === 'app') e = await verifierD(m, await import('./slots-regleur.js'));
    else if (cible === 'fr') e = await verifierF(await charger(m, 'frais-risques'));
    else e = await verifierD(APP, await charger(m, 'slots-regleur'));
  } catch (err) { e = ['thrown: ' + err.message]; }
  vu(e.length > 0, 'MUTANT ' + p + ' "' + nom + '" turns red');
  if (e.length > 0) tues += 1;
}
console.log('ok rolls-slots-v3-live - ' + n + ' assertions, ' + tues + '/' + MUT.length + ' mutants killed; DOES NOT PROVE the chain itself (the fork bench reads it), a real wallet');
