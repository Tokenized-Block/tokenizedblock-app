/* test-slots-v3-actif-20261119.mjs — spin-actif.js, the BlockSlotsV3 branch (2026-11-19, owner-approved design).
 *   A. 2026-11-20 (rewritten): slots-v3-deploiement.js is the DEPLOYED BlockSlotsV3 (generated from the chain): SPIN_V3 = that machine
 *      (the pack's slot-1 address and code hash, its deploy block), SPIN_ACTIF is still the live Spin (settled as `avant`), the dev keeper
 *      targets the live Spin, never V3;
 *   B. a valid record: SPIN_V3 = version 3, its address, block, router (the pack's), shares, expected share (25.601154 bps), and the live
 *      Spin as `avant` (its address, block, USDC table) — an incomplete record (no block, a truncated address, another chain, a bad table)
 *      gives null;
 *   C. the dev keeper NEVER gets a V3 address (no payDev there), and keeps the live Spin's;
 *   D. the probe: verifierV3Lu refuses no code, a code whose keccak is not the record's codehash, wired() false, another router, another TBLOCK, another price / dev part / pot share / table, and says
 *      "not read" for a missing value; sonderV3 on a fake node: OK for the right contract, REFUSE (lu) for a wrong one, NON_LU when the node fails;
 *   E. mutants (in memory, on a copy of spin-actif.js): each must turn the test red.
 * DOES NOT PROVE: the chain itself (fake nodes here; the live read is banc-rolls-slots-v3-live-fork-20261120), the server serving it (test-slots-v3-serveur-20261119.mjs reads its source). */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { selecteur } from './keccak.js';
import { ROUTER, TBLOCK } from './economie-pack.js';
import { keccak256Hex } from './keccak.js';
import { PACK_V3 } from './economie-v3-pack-deploiement.js';
const K = (h) => keccak256Hex(Uint8Array.from(String(h).slice(2).match(/../g).map((x) => parseInt(x, 16))));

const ICI = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = fs.readFileSync(path.join(ICI, 'spin-actif.js'), 'utf8').replace(/\r\n/g, '\n');
const TABLE = [0, 0, 0, 50, 150, 400, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 4000, 5000];
const REC = Object.freeze({ chaine: 8453, game: '0x' + '5a'.repeat(20), bloc: 39000000, spinPrice: '500000', devBps: 1000, potShareBps: 5000, shareBps: TABLE, settleWindow: 8000, sweepIdleS: 2592000 });
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => String(a).toLowerCase().slice(2).padStart(64, '0');

function noeud({ code = '0x6080', router = ROUTER, tblock = TBLOCK, prix = 500000n, dev = 1000n, pot = 5000n, table = TABLE, panne = false, fen = 8000n, idle = 2592000n, wired = 1n } = {}) {
  const S = (sig) => selecteur(sig).toLowerCase();
  return async (m, p) => {
    if (panne) throw new Error('node down');
    if (m === 'eth_getCode') return code;
    if (m !== 'eth_call') throw new Error('unexpected ' + m);
    const d = String(p[0].data).toLowerCase();
    if (d === S('ROUTER()')) return '0x' + wa(router);
    if (d === S('TBLOCK()')) return '0x' + wa(tblock);
    if (d === S('PRICE_USDC()')) return '0x' + w(prix);
    if (d === S('USDC_SPLIT()')) return '0x' + wa('0x' + 'de'.repeat(20)) + w(dev);
    if (d === S('POT_SHARE_BPS()')) return '0x' + w(pot);
    if (d === S('shareTable()')) return '0x' + table.map(w).join('');
    if (d === S('SETTLE_WINDOW()')) return '0x' + w(fen);
    if (d === S('SWEEP_IDLE()')) return '0x' + w(idle);
    if (d === S('wired()')) return '0x' + w(wired);
    throw new Error('unknown call ' + d);
  };
}

async function verifier(M) {
  const e = [];
  const v = (c, m) => { if (!c) e.push(m); };
  /* A */
  const P1 = PACK_V3.slots[1];
  v(!!M.SPIN_V3 && M.SPIN_V3.contrat === P1.adresse && M.SPIN_V3.codehash === P1.codehash && M.SPIN_V3.bloc === 59682049 && M.SPIN_V3.fenetre === 8000, 'A: SPIN_V3 = the deployed machine of pack slot 1 (address, code hash, block 59682049, window 8000)');
  v(!!M.SPIN_V3 && M.SPIN_V3.avant && M.SPIN_V3.avant.contrat === M.SPIN_ACTIF.contrat, 'A: the live Spin is its `avant` (still settled by the keeper)');
  v(M.SPIN_ACTIF && M.SPIN_ACTIF.contrat === '0x60aee70e95cea9493b1c7710e323e12ddfdcc664' && !!M.SPIN_ACTIF.devRouteur, 'A: SPIN_ACTIF is the live Spin, unchanged');
  v(M.cibleDevKeeper() === M.SPIN_ACTIF.contrat && M.cibleDevKeeper() !== M.SPIN_V3.contrat, 'A: the dev keeper targets the live Spin, never V3');
  /* B */
  const s = M.spinV3(REC);
  v(!!s && s.version === 3 && s.contrat === REC.game && s.bloc === REC.bloc && s.routeur === String(ROUTER).toLowerCase() && s.tblock === String(TBLOCK).toLowerCase(), 'B: version 3 with its address, block, the pack router and TBLOCK');
  v(!!s && s.shareBps.join(',') === TABLE.join(',') && s.spinPrice === '500000' && s.devBps === 1000 && s.potShareBps === 5000 && s.fenetre === 8000 && s.sweepIdleS === 2592000, 'B: price, cuts, shares, settle window and idle delay from the record');
  v(!!s && s.esperance.partBpsMillioniemes === '25601154' && s.esperance.probGainBps === 2106, 'B: expected share 25.601154 bps of the pot, 21.06 % win (' + (s && JSON.stringify(s.esperance)) + ')');
  v(!!s && s.avant && s.avant.contrat === M.SPIN_ACTIF.contrat && s.avant.bloc === M.SPIN_ACTIF.bloc && s.avant.table.join(',') === M.SPIN_ACTIF.config.prizes.join(','), 'B: the live Spin is the earlier one (keeper)');
  v(!!s && !('prizes' in s), 'B: V3 carries no USDC prize table');
  for (const [k, x] of [['bloc', 0], ['bloc', undefined], ['game', '0x12'], ['chaine', 1], ['spinPrice', '0'], ['potShareBps', 0], ['settleWindow', undefined], ['settleWindow', 9000], ['settleWindow', 2], ['sweepIdleS', undefined], ['sweepIdleS', 0]]) v(M.spinV3({ ...REC, [k]: x }) === null, 'B: ' + k + ' = ' + x + ' gives no V3');
  const dec = [...TABLE]; dec[4] = 10; v(M.spinV3({ ...REC, shareBps: dec }) === null, 'B: a decreasing table gives no V3');
  v(M.spinV3(null) === null, 'B: null record, null');
  /* C */
  v(M.cibleDevKeeper(M.SPIN_ACTIF, s) === M.SPIN_ACTIF.contrat, 'C: with V3 recorded, the dev keeper still targets the live Spin');
  v(M.cibleDevKeeper({ ...M.SPIN_ACTIF, contrat: REC.game }, s) === null, 'C: a dev target equal to the V3 machine is refused');
  v(M.cibleDevKeeper({ ...M.SPIN_ACTIF, devRouteur: null }, s) === null, 'C: no router dev part, no target');
  /* D */
  const ok = M.verifierV3Lu(s, { code: '0x60', router: ROUTER, tblock: TBLOCK, prix: 500000n, devBps: 1000n, potShareBps: 5000n, table: TABLE.map(BigInt), fenetre: 8000n, sweepIdle: 2592000n, wired: 1n });
  v(ok.ok === true, 'D: the right reads pass (' + ok.pourquoi + ')');
  const base = { code: '0x60', router: ROUTER, tblock: TBLOCK, prix: 500000n, devBps: 1000n, potShareBps: 5000n, table: TABLE.map(BigInt), fenetre: 8000n, sweepIdle: 2592000n, wired: 1n };
  { const r = M.verifierV3Lu(s, { ...base, wired: 0n }); v(r.ok === false && r.lu === true && /wired/.test(r.pourquoi), 'D: wired() false = refused (the vault does not list it)'); }
  { const r = M.verifierV3Lu(s, { ...base, wired: null }); v(r.ok === false && r.lu === false, 'D: wired() not read = retry'); }
  { const sh = M.spinV3({ ...REC, codehash: K('0x6080') }); v(!!sh && sh.codehash === K('0x6080'), 'D: the record codehash is carried');
    v(M.verifierV3Lu(sh, { ...base, code: '0x6080' }).ok === true, 'D: the code whose keccak is the codehash passes');
    const r = M.verifierV3Lu(sh, { ...base, code: '0x6081' }); v(r.ok === false && r.lu === true && /code hash/.test(r.pourquoi), 'D: another runtime code = refused (code hash)');
    v((await M.sonderV3({ rpc: noeud({ code: '0x6081' }), v3: sh })).ok === false && (await M.sonderV3({ rpc: noeud({ code: '0x6080' }), v3: sh })).ok === true, 'D: sonderV3 compares the code hash read on the node'); }
  v((await M.sonderV3({ rpc: noeud({ wired: 0n }), v3: s })).ok === false, 'D: sonderV3 refuses a machine the vault does not list');
  for (const [k, x] of [['code', '0x'], ['router', '0x' + '77'.repeat(20)], ['tblock', '0x' + '78'.repeat(20)], ['prix', 400000n], ['devBps', 900n], ['potShareBps', 4000n], ['fenetre', 256n], ['sweepIdle', 86400n], ['table', TABLE.map((t, i) => BigInt(i === 15 ? 4900 : t))]]) {
    const r = M.verifierV3Lu(s, { ...base, [k]: x });
    v(r.ok === false && r.lu === true, 'D: a different ' + k + ' is refused as read');
  }
  for (const k of ['router', 'prix', 'table', 'fenetre', 'sweepIdle']) { const r = M.verifierV3Lu(s, { ...base, [k]: null }); v(r.ok === false && r.lu === false, 'D: ' + k + ' not read = retry, not refused'); }
  v(M.verifierV3Lu(null, base).ok === false, 'D: no record, never OK');
  const r1 = await M.sonderV3({ rpc: noeud(), v3: s });
  v(r1.ok === true, 'D: sonderV3 OK on the right machine (' + r1.pourquoi + ')');
  const r2 = await M.sonderV3({ rpc: noeud({ code: '0x' }), v3: s });
  v(r2.ok === false && r2.lu === true, 'D: no code = refused');
  const r3 = await M.sonderV3({ rpc: noeud({ pot: 4000n }), v3: s });
  v(r3.ok === false && r3.lu === true, 'D: another pot share = refused');
  const r4 = await M.sonderV3({ rpc: noeud({ panne: true }), v3: s });
  v(r4.ok === false && r4.lu === false, 'D: node down = not read (retry)');
  const r6 = await M.sonderV3({ rpc: noeud({ fen: 256n }), v3: s });
  v(r6.ok === false && r6.lu === true && /SETTLE_WINDOW/.test(r6.pourquoi), 'D: a contract with the old 256-block window = refused');
  const r5 = await M.sonderV3({ rpc: noeud({ router: '0x' + '66'.repeat(20) }), v3: s });
  v(r5.ok === false && r5.lu === true, 'D: another router = refused');
  return e;
}

let n = 0;
const vu = (c, m) => { assert.ok(c, m); n += 1; };
const charger = async (src) => {
  const f = path.join(ICI, 'zz-mut-spin-actif-v3-' + process.pid + '-' + n + '.mjs');
  fs.writeFileSync(f, src);
  try { return await import(pathToFileURL(f).href + '?t=' + Date.now()); } finally { fs.rmSync(f, { force: true }); }
};
const e0 = await verifier(await import('./spin-actif.js'));
vu(e0.length === 0, 'A-D on spin-actif.js: ' + (e0.join(' | ') || 'all green'));

const MUT = [
  ['V3 without a deploy block', ' || !Number.isSafeInteger(rec.bloc) || rec.bloc <= 0) return null;', ') return null;'],
  ['V3 on any chain', "  if (rec.chaine !== undefined && Number(rec.chaine) !== 8453) return null;\n", ''],
  ['the live Spin forgotten at the switch', "    ? Object.freeze({ contrat: bas(v1.contrat), bloc: v1.bloc, table: Object.freeze(v1.config.prizes.map(String)) }) : null;", '    ? null : null;'],
  ['dev keeper may target V3', '  return c && !(v3 && bas(v3.contrat) === c) ? c : null;', '  return c;'],
  ['dev keeper without a router part', '  const c = v1 && v1.devRouteur ? bas(v1.contrat) : null;', '  const c = v1 ? bas(v1.contrat) : null;'],
  ['no code accepted', "  if (!/^0x[0-9a-f]+$/i.test(String(lu.code)) || String(lu.code).length <= 2) return { ok: false, lu: true, pourquoi: 'no code at '", "  if (false) return { ok: false, lu: true, pourquoi: 'no code at '"],
  ['another router accepted', "  if (bas(lu.router) !== v3.routeur) return", '  if (false) return'],
  ['another price accepted', '  if (BigInt(lu.prix) !== BigInt(v3.spinPrice)) return', '  if (false) return'],
  ['another pot share accepted', '  if (Number(lu.potShareBps) !== v3.potShareBps) return', '  if (false) return'],
  ['another table accepted', " || lu.table.some((x, k) => BigInt(x) !== BigInt(v3.shareBps[k]))) return", ') return'],
  ['a missing read taken as refused', "return { ok: false, lu: false, pourquoi: k + ' was not read' };", "return { ok: false, lu: true, pourquoi: k + ' was not read' };"],
  ['no settle window required', '  if (!Number.isSafeInteger(rec.settleWindow) || rec.settleWindow < 3 || rec.settleWindow > 8189) return null;', '  if (false) return null;'],
  ['another settle window accepted', '  if (Number(lu.fenetre) !== v3.fenetre) return', '  if (false) return'],
  ['another idle delay accepted', '  if (Number(lu.sweepIdle) !== v3.sweepIdleS) return', '  if (false) return'],
  ['another code hash accepted', '  if (v3.codehash && hashDuCode(lu.code) !== v3.codehash) return', '  if (false) return'],
  ['wired() false accepted', '  if (Number(lu.wired) !== 1) return', '  if (false) return'],
  ['expected share not from the record', "partBpsMillioniemes: String(ev.partBpsMillioniemes)", "partBpsMillioniemes: '0'"],
];
let tues = 0;
for (const [nom, de, vers] of MUT) {
  vu(SOURCE.split(de).length === 2, 'mutant "' + nom + '": unique anchor');
  let e; try { e = await verifier(await charger(SOURCE.replace(de, () => vers))); } catch (err) { e = ['thrown: ' + err.message]; }
  vu(e.length > 0, 'MUTANT "' + nom + '" turns red');
  if (e.length > 0) tues += 1;
}
console.log('ok slots-v3-actif - ' + n + ' assertions, ' + tues + '/' + MUT.length + ' mutants killed; DOES NOT PROVE the chain itself (fake nodes) nor the server serving it');
