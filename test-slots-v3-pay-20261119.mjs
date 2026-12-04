/* test-slots-v3-pay-20261119.mjs — slots-v3-pay.js, the app side of BlockSlotsV3, written but NOT wired (2026-11-19).
 *   A. 2026-11-20 (rewritten): SLOTS_V3_DEPLOIEMENT is the DEPLOYED machine (generated from the chain): pack slot 1's address and code
 *      hash, its CREATE2 tx and block, the pack's args; it is valid, so the line is the router copy and the rule is said.
 *      2026-11-19 (rewritten: the module is now WIRED): app.html imports it, and only ever calls it behind /api/slots version 3 (the
 *      router line is never typed in app.html: it comes from textePayerAvec); every pay() carries +30 % gas headroom (margeGazBps 13000);
 *   B. with a valid record the line is the router copy; an incomplete record (truncated address, price 0, dev cut above 10 %, pot share
 *      0 or above 50 %, a decreasing table, a top share above 50 %) keeps today's line;
 *   C. the batch: approve EXACTLY n x the price to the router (never unlimited), then n x pay(game, price, minOut, deadline, ""),
 *      decoded field by field; minOut = quote x 0.99, refused under the router floor; 0 or 11 spins, or no record: no batch;
 *   D. the odds: the expected share of the proposed table is the contract's (25.601154 bps of the pot per spin, the constant asserted
 *      by BlockSlotsV3Test test_expected_share_of_the_proposed_table), 21.06 % of spins win; the split and the prize are the contract's
 *      rounding; fund() approves exactly the TBLOCK amount to the game; RouterPaid is decoded;
 *   E. mutants (in memory, on a copy of the module): each must turn the test red.
 * DOES NOT PROVE: the chain itself (the probe and banc-rolls-slots-v3-live-fork-20261120 read it), the page painting anything, a real wallet. */
import { strict as assert } from 'node:assert';
import { PACK_V3 } from './economie-v3-pack-deploiement.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { selecteur, topic } from './keccak.js';
import { ROUTER, USDC, TBLOCK } from './economie-pack.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = fs.readFileSync(path.join(ICI, 'slots-v3-pay.js'), 'utf8').replace(/\r\n/g, '\n');
const APP = fs.readFileSync(path.join(ICI, 'app.html'), 'utf8');
const bas = (x) => String(x).toLowerCase();
const TABLE = [0, 0, 0, 50, 150, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 4000, 5000];
const REC = Object.freeze({ game: '0x' + '11'.repeat(20), spinPrice: '500000', devBps: 1000, potShareBps: 5000, shareBps: TABLE, bloc: 1 });
const mot = (hex, i) => BigInt('0x' + hex.slice(i * 64, (i + 1) * 64));

async function verifier(M) {
  const e = [];
  const v = (c, m) => { if (!c) e.push(m); };
  /* A */
  const D = M.SLOTS_V3_DEPLOIEMENT, P1 = PACK_V3.slots[1];
  v(!!D && D.game === P1.adresse && D.codehash === P1.codehash && D.bloc === 59682049 && D.tx === '0x8c1bcf9009420f1b5680116dd22256784e0a1d896d9eb75c9a4e70402f96cb75'
    && D.deployeur === PACK_V3.deployeur && D.spinPrice === P1.args.spinPrice && D.devBps === P1.args.devBps && D.potShareBps === P1.args.potShareBps && D.shareBps.join(',') === P1.args.shareBps.join(','), 'A: the record = the deployed machine (pack slot 1, its CREATE2 tx and block)');
  v(M.textePayerAvec() === M.PAY_WITH_ROUTER && typeof M.texteRegle() === 'string', 'A: the record is valid: the router line and the rule');
  /* B */
  v(M.textePayerAvec(REC) === 'Pay with: USDC → TBLOCK · your USDC buys TBLOCK for the pot and the holders', 'B: router copy with a valid record (says the USDC buys TBLOCK)');
  v(M.tblockTexte(1234567890000000000000n) === '1,234.56' && M.tblockTexte(123456789000000n) === '0.000123' && M.tblockTexte(5n) === 'under 0.000001' && M.tblockTexte(0n) === '0', 'B: TBLOCK text rounded down');
  v(M.usdEstime(10n ** 21n, 0.0001234) === '$0.12' && M.usdEstime(10n ** 21n, null) === null && M.usdEstime(10n ** 21n, 0) === null, 'B: a USD estimate only from a measured price');
  v(M.partTexte(150) === '1.5%' && M.partTexte(5000) === '50%', 'B: a share as a percent');
  const bad = [['game', '0x12'], ['spinPrice', '0'], ['devBps', 1001], ['potShareBps', 0], ['potShareBps', 5001]];
  for (const [k, x] of bad) v(M.textePayerAvec({ ...REC, [k]: x }) === 'Pay with: USDC', 'B: ' + k + ' = ' + x + ' keeps today\'s line');
  const dec = [...TABLE]; dec[4] = 10;
  v(M.textePayerAvec({ ...REC, shareBps: dec }) === 'Pay with: USDC', 'B: a decreasing table keeps today\'s line');
  const top = [...TABLE]; top[15] = 5001;
  v(M.textePayerAvec({ ...REC, shareBps: top }) === 'Pay with: USDC', 'B: a top share above 50 % keeps today\'s line');
  v(M.textePayerAvec({ ...REC, shareBps: TABLE.slice(0, 15) }) === 'Pay with: USDC', 'B: 15 shares keep today\'s line');
  v(/0\.05 USDC goes to TokenizedBlock and 0\.45 USDC buys TBLOCK\. 50% of that TBLOCK stays in the slots pot and 50% goes to the holders vault/.test(M.texteRegle(REC) || ''),
    'B: the rule says the exact split (' + M.texteRegle(REC) + ')');
  /* C */
  const devis = 80_000n * 10n ** 18n, plancher = 61_000n * 10n ** 18n;
  const r = M.payBatchSlotsV3({ d: REC, n: 3, devis, plancher, maintenantSec: 1_800_000_000 });
  v(r.ok === true && r.appels.length === 4, 'C: 3 spins = 1 approve + 3 pays (' + (r.why || '') + ')');
  if (r.ok) {
    const [a, ...pays] = r.appels;
    v(bas(a.to) === bas(USDC) && a.data.startsWith(selecteur('approve(address,uint256)')), 'C: first call = USDC.approve');
    const ah = a.data.slice(10);
    v(mot(ah, 0) === BigInt(ROUTER) && mot(ah, 1) === 1_500_000n, 'C: approve EXACTLY 3 x 0.50 USDC to the router');
    for (const p of pays) {
      v(bas(p.to) === bas(ROUTER) && p.data.startsWith(selecteur('pay(address,uint256,uint256,uint256,bytes)')), 'C: = ROUTER.pay');
      const ph = p.data.slice(10);
      v(mot(ph, 0) === BigInt(REC.game), 'C: paid to the game');
      v(mot(ph, 1) === 500000n, 'C: usdcIn = the spin price');
      v(mot(ph, 2) === devis * 9900n / 10000n && r.minOut === devis * 9900n / 10000n, 'C: minOut = quote x 0.99');
      v(mot(ph, 3) === 1_800_000_600n, 'C: deadline = now + 600 s');
      v(mot(ph, 4) === 160n && mot(ph, 5) === 0n && ph.length === 6 * 64, 'C: empty data (offset 160, length 0)');
      v(p.margeGazBps === 13000, 'C: the pay() asks +30 % gas headroom');
    }
    v(r.swapped === 450000n, 'C: 0.45 USDC swapped per spin (10 % dev cut)');
  }
  v(M.payBatchSlotsV3({ d: REC, n: 1, devis, plancher, maintenantSec: 1 }).appels?.length === 2, 'C: one spin = 2 calls');
  v(M.payBatchSlotsV3({ d: REC, n: 10, devis, plancher, maintenantSec: 1 }).ok === true, 'C: 10 spins pass');
  v(M.payBatchSlotsV3({ d: REC, n: 11, devis, plancher, maintenantSec: 1 }).ok === false, 'C: 11 spins refused');
  v(M.payBatchSlotsV3({ d: REC, n: 0, devis, plancher, maintenantSec: 1 }).ok === false, 'C: 0 spins refused');
  v(M.payBatchSlotsV3({ d: null, n: 1, devis, plancher, maintenantSec: 1 }).ok === false, 'C: no record, no batch');
  v(M.payBatchSlotsV3({ d: REC, n: 1, devis: plancher, plancher, maintenantSec: 1 }).ok === false, 'C: quote x 0.99 under the floor is refused');
  v(M.payBatchSlotsV3({ d: REC, n: 1, devis, plancher, maintenantSec: 0 }).ok === false, 'C: no time, no deadline, no batch');
  /* D */
  const ev = M.esperancePart(TABLE);
  v(ev.partBpsMillioniemes === 25_601_154n, 'D: 25.601154 bps of the pot per spin, as the contract (' + ev.partBpsMillioniemes + ')');
  v(ev.probGainBps === 2106, 'D: 21.06 % of spins win something (' + ev.probGainBps + ')');
  v(ev.potEquilibre === 390.6, 'D: at rest the pot holds 390.6 x one spin\'s pot share (' + ev.potEquilibre + ')');
  const s = M.partageSpin(7n, 5000);
  v(s.toPot === 3n && s.toDest === 4n, 'D: odd output: the pot rounds down, DEST gets the extra wei');
  v(M.gainMaintenant(1000n * 10n ** 18n, 4, TABLE) === 15n * 10n ** 18n, 'D: 4 points = 1.5 % of the pot');
  v(M.gainMaintenant(null, 4, TABLE) === null, 'D: pot not read, no figure');
  v(M.gainMaintenant(10n ** 18n, 16, TABLE) === 0n, 'D: 16 points does not exist: 0');
  const f = M.planFundTblock({ d: REC, montant: 5n * 10n ** 18n });
  v(f.ok && bas(f.appels[0].to) === bas(TBLOCK) && mot(f.appels[0].data.slice(10), 0) === BigInt(REC.game)
    && mot(f.appels[0].data.slice(10), 1) === 5n * 10n ** 18n && f.appels[1].data === '0x' + selecteur('fund(uint256)').slice(2) + (5n * 10n ** 18n).toString(16).padStart(64, '0'),
    'D: fund = approve EXACTLY the TBLOCK to the game, then fund(amount)');
  v(M.planFundTblock({ d: REC, montant: 0 }).ok === false, 'D: fund 0 refused');
  const log = { address: REC.game, topics: [topic('RouterPaid(address,uint256,uint256,uint256,uint256,uint256,uint256,uint256)'),
    '0x' + '0'.repeat(24) + 'ab'.repeat(20), '0x' + (7).toString(16).padStart(64, '0')],
  data: '0x' + [500000n, 50000n, 80n, 40n, 40n, 33n].map((x) => x.toString(16).padStart(64, '0')).join('') };
  const rp = M.lireRouterPaidTous([log, { ...log, address: '0x' + '99'.repeat(20) }], REC.game);
  v(rp.length === 1 && rp[0].spinId === 7n && rp[0].payer === '0x' + 'ab'.repeat(20) && rp[0].toDest === 40n && rp[0].playRecorded === 33n,
    'D: RouterPaid decoded, only from the game');
  /* L-1 / M-2: settle in ascending id, from target + 3 to target + 8000 */
  const sp = [{ id: 9, targetBlock: 100 }, { id: 2, targetBlock: 100 }, { id: 5, targetBlock: 99 }, { id: 7, targetBlock: 200 }];
  const st = M.planSettleV3({ d: REC, spins: sp, tete: 102 });
  v(st && st.ids.join() === '2,5,9' && st.data === '0x' + selecteur('settleMany(uint256[])').slice(2) + [32n, 3n, 2n, 5n, 9n].map((x) => x.toString(16).padStart(64, '0')).join(''),
    'L-1: settleMany in ascending id, the too-early spin left out (' + (st && st.ids.join()) + ')');
  v(M.planSettleV3({ d: REC, spins: [{ id: 1, targetBlock: 100 }], tete: 101 }) === null, 'M-2: head = target + 1: too early');
  v(M.planSettleV3({ d: REC, spins: [{ id: 1, targetBlock: 100 }], tete: 8099 })?.ids.join() === '1', 'M-2: lands at target + 8000: settled');
  v(M.planSettleV3({ d: REC, spins: [{ id: 1, targetBlock: 100 }], tete: 8100 }) === null, 'M-2: lands at target + 8001: lost');
  v(M.FENETRE_V3 === 8000, 'M-2: the window is 8000 blocks');
  return e;
}

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const charger = async (src) => {
  const f = path.join(ICI, 'zz-mut-slots-v3-pay-' + process.pid + '-' + n + '.mjs');
  fs.writeFileSync(f, src);
  try { return await import(pathToFileURL(f).href + '?t=' + Date.now()); } finally { fs.rmSync(f, { force: true }); }
};

const e0 = await verifier(await import('./slots-v3-pay.js'));
vu(e0.length === 0, 'A-D on slots-v3-pay.js: ' + (e0.join(' | ') || 'all green'));
/* 2026-11-19 (rewritten, was "app.html does not import slots-v3-pay.js"): the module is wired behind /api/slots version 3 */
vu(/import \* as SV3 from '\.\/slots-v3-pay\.js';/.test(APP), 'A: app.html imports slots-v3-pay.js (wired)');
/* 2026-11-23 (switch V4): the shares path also carries version 4 (the V4 slots, same 16 shares); slotsV4 tells them apart */
vu(APP.includes('const slotsV3 = (j = slotsCfg.j) => !!(j && j.ok && (j.version === 3 || j.version === 4) && Array.isArray(j.shareBps) && j.shareBps.length === 16);')
  && APP.includes('const slotsV4 = (j = slotsCfg.j) => !!(j && j.ok && j.version === 4);'), 'A: the app switches to the shares path only on a served version 3 or 4 with 16 shares');
vu(!APP.includes('Pay with: USDC → TBLOCK'), 'A: the router line is never typed in app.html (textePayerAvec says it)');

const MUT = [
  ['router copy shown without a deploy', 'return deploiementValide(d) ? PAY_WITH_ROUTER : PAY_WITH_TODAY;', 'return PAY_WITH_ROUTER;'],
  ['no gas headroom on pay()', "    margeGazBps: MARGE_GAZ_PAY_BPS });", '    });'],
  ['unlimited approval', "'0x' + SEL_APPROVE + wa(ROUTER) + w(prix * BigInt(k))", "'0x' + SEL_APPROVE + wa(ROUTER) + 'f'.repeat(64)"],
  ['approval of one price for n spins', "'0x' + SEL_APPROVE + wa(ROUTER) + w(prix * BigInt(k))", "'0x' + SEL_APPROVE + wa(ROUTER) + w(prix)"],
  ['no minimum out', 'w(prix) + w(m.minOut) + w(deadline)', 'w(prix) + w(1n) + w(deadline)'],
  ['router floor ignored', '  if (!m.ok) return { ok: false, why: m.why };\n', ''],
  ['more than 10 spins', 'k < 1 || k > SPINS_MAX', 'k < 1'],
  ['dev cut above the router cap accepted', 'dev < 0n || dev > 1000n || ', 'dev < 0n || '],
  ['pot share above 50 % accepted', ' || pot > BigInt(MAX_POT_SHARE_BPS)', ''],
  ['decreasing table accepted', '    for (let k = 1; k < 16; k++) if (b[k] < b[k - 1]) return false;\n', ''],
  ['top share above 50 % accepted', 'return b[15] > 0n && b[15] <= BigInt(MAX_PRIZE_BPS);', 'return b[15] > 0n;'],
  ['truncated game accepted', "if (!d || typeof d !== 'object' || !adr(d.game)) return false;", "if (!d || typeof d !== 'object') return false;"],
  ['pot rounds up', 'toPot = (o * BigInt(potShareBps)) / 10000n;', 'toPot = (o * BigInt(potShareBps) + 9999n) / 10000n;'],
  ['prize = the whole pot', 'return (BigInt(pot) * BigInt(shareBps[k])) / 10000n;', 'return BigInt(shareBps[k]) > 0n ? BigInt(pot) : 0n;'],
  ['fund approves the router', "data: '0x' + SEL_APPROVE + wa(g) + w(a)", "data: '0x' + SEL_APPROVE + wa(ROUTER) + w(a)"],
  ['settle order not ascending', '.map((x) => BigInt(x.id)).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));', '.map((x) => BigInt(x.id));'],
  ['window of the live Spin', 'export const FENETRE_V3 = 8000;', 'export const FENETRE_V3 = 256;'],
  ['settled one block early', 'return h >= t + 2n && h + 1n', 'return h >= t + 1n && h + 1n'],
  ['RouterPaid from any contract', 'filter((l) => adr(l.address) === c && ', 'filter((l) => '],
];
let tues = 0;
for (const [nom, de, vers] of MUT) {
  vu(SOURCE.split(de).length === 2, 'mutant "' + nom + '": unique anchor');
  let e; try { e = await verifier(await charger(SOURCE.replace(de, () => vers))); } catch (err) { e = ['thrown: ' + err.message]; }
  vu(e.length > 0, 'MUTANT "' + nom + '" turns red');
  if (e.length > 0) tues += 1;
}
console.log('ok slots-v3-pay - ' + n + ' assertions, ' + tues + '/' + MUT.length + ' mutants killed; DOES NOT PROVE the chain itself, the page painting anything (test-slots-v3-app-20261119.mjs), a real wallet');
