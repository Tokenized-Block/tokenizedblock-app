/* test-rolls-v3-pay-20261119.mjs — rolls-v3-pay.js, the app side of BlockRollsV3, written but NOT wired (2026-11-19).
 *   A. 2026-11-20 (rewritten): ROLLS_V3_DEPLOIEMENT is the DEPLOYED BlockRollsV3 (generated from the chain: pack slot 0's address and
 *      code hash, its CREATE2 tx and block, ROLL_PORT / PASS_PORT read on the game): valid, so the line is the router copy; app.html
 *      imports the module and uses it only behind /api/tirage version 3; every router pay() carries margeGazBps 13000;
 *   B. with a valid record the line is "Pay with USDC · it buys TBLOCK for the holders"; an incomplete record keeps today's line;
 *   C. the batch: approve EXACTLY the price to the router (never unlimited), then pay(port, price, minOut, deadline, data), decoded
 *      field by field; minOut = quote x 0.99, refused under the router floor; a bad guess, an unknown kind or no record: no batch;
 *   D. mutants (in memory, on a copy of the module): each must turn the test red.
 * DOES NOT PROVE: the chain itself (the probe and the fork bench read it), the page painting, a real wallet. */
import { strict as assert } from 'node:assert';
import { PACK_V3 } from './economie-v3-pack-deploiement.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { selecteur } from './keccak.js';
import { ROUTER, USDC } from './economie-pack.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = fs.readFileSync(path.join(ICI, 'rolls-v3-pay.js'), 'utf8').replace(/\r\n/g, '\n');
const APP = fs.readFileSync(path.join(ICI, 'app.html'), 'utf8');
const bas = (x) => String(x).toLowerCase();
const REC = Object.freeze({ game: '0x' + '11'.repeat(20), rollPort: '0x' + '22'.repeat(20), passPort: '0x' + '33'.repeat(20),
  rollPrice: '500000', passPrice: '10000000', devBps: 1000, bloc: 1 });
const mot = (hex, i) => BigInt('0x' + hex.slice(i * 64, (i + 1) * 64));

async function verifier(M) {
  const e = [];
  const v = (c, m) => { if (!c) e.push(m); };
  /* A */
  const D = M.ROLLS_V3_DEPLOIEMENT, P0 = PACK_V3.slots[0];
  v(!!D && D.game === P0.adresse && D.codehash === P0.codehash && D.bloc === 59681823 && D.tx === '0x1cb280c388184d73080970ec087169dd9a4016438befd8a88fe5cca9f7941f7b'
    && D.rollPort === '0xf393d5c01bf0984675deea059769fba90fe09051' && D.passPort === '0x49879f5f02cbff5c2342d1ae6a7423c3ca9df90a' && D.rollPrice === P0.args.rollPrice && D.devBps === P0.args.devBps, 'A: the record = the deployed BlockRollsV3 (pack slot 0, its tx, block and ports)');
  v(M.textePayerAvec() === M.PAY_WITH_ROUTER, 'A: the record is valid: the router line (' + M.textePayerAvec() + ')');
  /* B */
  v(M.textePayerAvec(REC) === 'Pay with USDC · it buys TBLOCK for the holders', 'B: router copy with a valid record (' + M.textePayerAvec(REC) + ')');
  v(M.textePayerAvec({ ...REC, passPort: '0x12' }) === 'Pay with: USDC', 'B: a truncated port keeps today\'s line');
  v(M.textePayerAvec({ ...REC, rollPrice: '0' }) === 'Pay with: USDC', 'B: a zero price keeps today\'s line');
  v(M.textePayerAvec({ ...REC, devBps: 1001 }) === 'Pay with: USDC', 'B: a dev cut above the router cap keeps today\'s line');
  /* C */
  const devis = 80_000n * 10n ** 18n, plancher = 61_000n * 10n ** 18n;
  const r = M.payBatchRollsV3({ d: REC, quoi: 'roll', guess: [1, 2, 3, 4, 5], devis, plancher, maintenantSec: 1_800_000_000 });
  v(r.ok === true && r.appels.length === 2, 'C: a roll batch has 2 calls (' + (r.why || '') + ')');
  if (r.ok) {
    const [a, p] = r.appels;
    v(bas(a.to) === bas(USDC) && a.data.startsWith(selecteur('approve(address,uint256)')), 'C: first call = USDC.approve');
    const ah = a.data.slice(10);
    v(mot(ah, 0) === BigInt(ROUTER) && mot(ah, 1) === 500000n, 'C: approve EXACTLY 0.50 USDC to the router');
    v(bas(p.to) === bas(ROUTER) && p.data.startsWith(selecteur('pay(address,uint256,uint256,uint256,bytes)')), 'C: second call = ROUTER.pay');
    const ph = p.data.slice(10);
    v(mot(ph, 0) === BigInt(REC.rollPort), 'C: paid to the ROLL port');
    v(mot(ph, 1) === 500000n, 'C: usdcIn = the roll price');
    v(mot(ph, 2) === devis * 9900n / 10000n && r.minOut === devis * 9900n / 10000n, 'C: minOut = quote x 0.99');
    v(mot(ph, 3) === 1_800_000_600n, 'C: deadline = now + 600 s');
    v(mot(ph, 4) === 160n && mot(ph, 5) === 160n, 'C: data offset 160, 160 bytes (5 words)');
    v([0, 1, 2, 3, 4].map((i) => Number(mot(ph, 6 + i))).join() === '1,2,3,4,5', 'C: data = the guess');
    v(r.swapped === 450000n, 'C: 0.45 USDC swapped (10 % dev cut)');
    v(p.margeGazBps === 13000 && a.margeGazBps === undefined, 'C: the pay carries +30 % gas (margeGazBps 13000), the approve none');
    const pr = M.planRollsV3({ d: REC, guesses: [[1, 2, 3, 4, 5], [0, 0, 0, 0, 0]], devis, plancher, maintenantSec: 1_800_000_000 });
    v(pr.etat === 'PRET' && pr.appels.length === 3 && pr.appels[0].margeGazBps === undefined && pr.appels.slice(1).every((x) => x.margeGazBps === 13000), 'C: planRollsV3: every router pay carries the margin, the approve none');
  }
  const ps = M.payBatchRollsV3({ d: REC, quoi: 'pass', devis, plancher, maintenantSec: 1_800_000_000 });
  v(ps.ok && mot(ps.appels[1].data.slice(10), 0) === BigInt(REC.passPort) && mot(ps.appels[1].data.slice(10), 1) === 10_000_000n
    && mot(ps.appels[0].data.slice(10), 1) === 10_000_000n && mot(ps.appels[1].data.slice(10), 5) === 0n, 'C: a pass = the PASS port, 10 USDC approved exactly, no data');
  v(M.payBatchRollsV3({ d: null, quoi: 'roll', guess: [1, 2, 3, 4, 5], devis, plancher, maintenantSec: 1 }).ok === false, 'C: no record, no batch');
  v(M.payBatchRollsV3({ d: REC, quoi: 'spin', devis, plancher, maintenantSec: 1 }).ok === false, 'C: an unknown kind, no batch');
  v(M.payBatchRollsV3({ d: REC, quoi: 'roll', guess: [6, 0, 0, 0, 0], devis, plancher, maintenantSec: 1 }).ok === false, 'C: a band of 6 is refused');
  v(M.payBatchRollsV3({ d: REC, quoi: 'roll', guess: [0, 0, 0, 0, 8], devis, plancher, maintenantSec: 1 }).ok === false, 'C: an ornament of 8 is refused');
  v(M.payBatchRollsV3({ d: REC, quoi: 'roll', guess: [1, 2, 3, 4, 5], devis: plancher, plancher, maintenantSec: 1 }).ok === false, 'C: quote x 0.99 under the floor is refused');
  return e;
}

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const charger = async (src) => {
  const f = path.join(ICI, 'zz-mut-rolls-v3-pay-' + process.pid + '-' + n + '.mjs');
  fs.writeFileSync(f, src);
  try { return await import(pathToFileURL(f).href + '?t=' + Date.now()); } finally { fs.rmSync(f, { force: true }); }
};

const e0 = await verifier(await import('./rolls-v3-pay.js'));
vu(e0.length === 0, 'A/B/C on rolls-v3-pay.js: ' + (e0.join(' | ') || 'all green'));
/* A: the page (2026-11-20: wired behind /api/tirage version 3) */
vu(/<span class="note" id="payerSeul">Pay with: USDC<\/span>/.test(APP), 'A: app.html still shows "Pay with: USDC" in #payerSeul (a roll is paid in USDC)');
vu(/import \* as RV3 from '\.\/rolls-v3-pay\.js';/.test(APP), 'A: app.html imports rolls-v3-pay.js');
/* 2026-11-23 (switch V4): the router path also carries version 4 (the V4 rolls), which planRollsV3App hands to the V4 planner */
vu(APP.includes('const rollsV3 = () => !!(rollsCfg && (rollsCfg.version === 3 || rollsCfg.version === 4));') && APP.includes('const rollsV4 = () => !!(rollsCfg && rollsCfg.version === 4);') && APP.includes('const plan = RV3.planRollsV3({ d: rec, guesses, devis: q.devis, plancher, maintenantSec: t0 });'), 'A: the app plans router rolls only on a served version 3');

const MUT = [
  ['router copy shown without a deploy', 'return deploiementValide(d) ? PAY_WITH_ROUTER : PAY_WITH_TODAY;', 'return PAY_WITH_ROUTER;'],
  ['unlimited approval', "'0x' + SEL_APPROVE + wa(ROUTER) + w(prix)", "'0x' + SEL_APPROVE + wa(ROUTER) + 'f'.repeat(64)"],
  ['pass paid to the roll port', "const port = quoi === 'roll' ? adr(d.rollPort) : quoi === 'pass' ? adr(d.passPort) : null;", "const port = quoi === 'roll' ? adr(d.rollPort) : quoi === 'pass' ? adr(d.rollPort) : null;"],
  ['no minimum out', 'const args = wa(port) + w(prix) + w(m.minOut)', 'const args = wa(port) + w(prix) + w(1n)'],
  ['router floor ignored', '  if (!m.ok) return { ok: false, why: m.why };\n', ''],
  ['guess range unchecked', "if (g.length !== 5 || g.some((x, i) => !Number.isInteger(x) || x < 0 || x >= max[i]))", 'if (g.length !== 5)'],
  ['dev cut above the router cap accepted', '&& BigInt(d.devBps) <= 1000n', ''],
  ['no gas margin on the pay', "value: '0x0', margeGazBps: MARGE_GAZ_PAY_BPS }),", "value: '0x0' }),"],
  ['no gas margin on planned rolls', "(adr(a.to) === adr(ROUTER) ? { ...a, margeGazBps: MARGE_GAZ_PAY_BPS } : a)", '(a)'],
  ['truncated address accepted', "  if (!adr(d.game) || !adr(d.rollPort) || !adr(d.passPort)) return false;\n", ''],
];
let tues = 0;
for (const [nom, de, vers] of MUT) {
  vu(SOURCE.split(de).length === 2, 'mutant "' + nom + '": unique anchor');
  let e; try { e = await verifier(await charger(SOURCE.replace(de, () => vers))); } catch (err) { e = ['thrown: ' + err.message]; }
  vu(e.length > 0, 'MUTANT "' + nom + '" turns red');
  if (e.length > 0) tues += 1;
}
console.log('ok rolls-v3-pay - ' + n + ' assertions, ' + tues + '/' + MUT.length + ' mutants killed; DOES NOT PROVE the chain itself (banc-rolls-slots-v3-live-fork-20261120 reads it), the page painting, a real wallet');
