/* test-block-creator-20261119.mjs — ranking v2: the creator of a hearted block, resolved on demand (production: 4 hearted blocks had no
 *   creator in createurParBlock, the ranking was empty). AFFIRME, by EXECUTION on fixtures:
 *   - block-creator.js resolveBlockCreator: tx.from of the transaction that emitted the factory's B20Created for THIS block in its birth
 *     block; refused (creator null, a reason) when: the log comes from another address or names another block, the transaction is not
 *     found or is another one, the receipt reverted (status 0x0), the receipt does not hold that B20Created (an event without its
 *     transaction), a read fails; the REAL bisection (emission-b20.js trouverBlocCreation) finds the birth block on a fake chain;
 *   - the server's resoudreCreateursCoeurs (extracted from serveur-web.js, run with a fake hearts index and node): 2 blocks a pass at most,
 *     a resolved creator kept in createurParBlock and never read again, an unresolved block retried only after 5 minutes, never guessed;
 *   - mutants on both: each must turn this test red.
 * NE PROUVE PAS: the reads on Base itself (archive node needed for the bisection) — see the boot check in the report. */
import { readFileSync } from 'node:fs';
const SRC = readFileSync(new URL('./block-creator.js', import.meta.url), 'utf8');
const SRV = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
const EB = new URL('./emission-b20.js', import.meta.url).href;
const dataUrl = (src) => 'data:text/javascript;base64,' + Buffer.from(src.replace("from './emission-b20.js'", "from '" + EB + "'")).toString('base64');

const FACTORY = '0xb20f000000000000000000000000000000000000';
const TOPIC = '0xfd9bf2730513a1709722ff379a0844dfd8f997d600693c2bcc659e188bbdba0d';
const BLK = '0x' + 'b2'.repeat(20), AUTRE = '0x' + 'b3'.repeat(20), WHO = '0x' + 'c1'.repeat(20);
const H = '0x' + 'aa'.repeat(32), H2 = '0x' + 'bb'.repeat(32);
const mot = (a) => '0x' + a.slice(2).padStart(64, '0');
const LOG = { address: FACTORY, topics: [TOPIC, mot(BLK)], transactionHash: H, blockNumber: '0x1f4' };
const chaine = (over = {}) => {
  const c = { birth: 500, logs: [LOG], tx: { hash: H, from: WHO, blockNumber: '0x1f4' }, rc: { transactionHash: H, status: '0x1', logs: [LOG] }, panne: null, appels: [], ...over };
  c.rpc = async (m, p) => {
    c.appels.push(m);
    if (c.panne === m) throw new Error('429 rate limited');
    if (m === 'eth_getLogs') { const h = '0x' + c.birth.toString(16); return p[0].fromBlock === h && p[0].toBlock === h ? c.logs : []; }
    if (m === 'eth_getTransactionByHash') return c.tx;
    if (m === 'eth_getTransactionReceipt') return c.rc;
    if (m === 'eth_call') { const b = p[1] === 'latest' ? Infinity : parseInt(p[1], 16); if (b < c.birth) throw new Error('execution reverted'); return '0x' + '0'.repeat(63) + '1'; }
    if (m === 'eth_blockNumber') return '0x3e8';
    throw new Error('unexpected ' + m);
  };
  return c;
};

async function verifier(src, srv) {
  const out = []; out.checks = 0;
  const T = (m, c) => { out.checks++; if (!c) out.push(m); };
  const BC = await import(dataUrl(src));
  const findBirth = async () => 500;
  const run = (over) => { const c = chaine(over); return BC.resolveBlockCreator({ rpc: c.rpc, block: BLK, head: 1000, findBirth }).then((r) => ({ r, c })); };
  { const { r, c } = await run();
    T('resolved: tx.from of the creation transaction', r.creator === WHO && r.birth === 500 && r.tx === H);
    T('reads the factory log at the birth block, then the tx and its receipt', c.appels.join() === 'eth_getLogs,eth_getTransactionByHash,eth_getTransactionReceipt'); }
  T('a log from another address is refused', (await run({ logs: [{ ...LOG, address: AUTRE }] })).r.creator === null);
  T('a log naming another block is refused', (await run({ logs: [{ ...LOG, topics: [TOPIC, mot(AUTRE)] }] })).r.creator === null);
  T('no log = not resolved, with a reason', /no B20Created/.test((await run({ logs: [] })).r.why));
  T('transaction not found = refused', (await run({ tx: null })).r.creator === null);
  T('another transaction answered = refused', (await run({ tx: { hash: H2, from: WHO } })).r.creator === null);
  { const { r } = await run({ rc: { transactionHash: H, status: '0x0', logs: [LOG] } }); T('reverted transaction = refused', r.creator === null && /reverted/.test(r.why)); }
  { const { r } = await run({ rc: { transactionHash: H, status: '0x1', logs: [] } }); T('an event its transaction does not hold = refused', r.creator === null && /does not hold/.test(r.why)); }
  T('receipt of another transaction = refused', (await run({ rc: { transactionHash: H2, status: '0x1', logs: [LOG] } })).r.creator === null);
  T('a failed read = null, never a creator', (await run({ panne: 'eth_getTransactionReceipt' })).r.creator === null);
  T('not an address = refused without a read', (await BC.resolveBlockCreator({ rpc: () => { throw new Error('read'); }, block: 'x', head: 1, findBirth })).why === 'not an address');
  { const c = chaine({ birth: 437 }); const r = await BC.resolveBlockCreator({ rpc: c.rpc, block: BLK, head: 1000 });
    T('the real bisection finds the birth block (437) and the log is read THERE', r.birth === 437 && r.creator === WHO); }

  /* the server's pass, extracted and run */
  const d = srv.indexOf('const CREATEURS_COEURS = '), f = srv.indexOf('const CLASSEMENT_HOLDERS = ', d);
  T('server resolver found', d > 0 && f > d);
  if (d > 0 && f > d) {
    const fab = new Function('ctx', 'const { COEURS, createurParBlock, resolveBlockCreator, rpcCoeurs } = ctx; const console = { log() {} };\n' + srv.slice(d, f) + '\nreturn resoudreCreateursCoeurs;');
    const b = (i) => '0x' + String(i).repeat(40).slice(0, 40);
    const coeurs = [1, 2, 3, 4].map((i) => ({ bloc: b(i) })).concat([{ bloc: b(1) }]);
    const map = new Map([[b(4), WHO]]);
    const lus = [];
    let ok3 = false;
    const resolveur = async ({ block }) => { lus.push(block); return block === b(1) || (block === b(3) && ok3) ? { creator: WHO } : { creator: null, why: 'no B20Created' }; };
    const pass = fab({ COEURS: { index: { coeurs: () => coeurs } }, createurParBlock: map, resolveBlockCreator: resolveur, rpcCoeurs: async () => '0x3e8' });
    const vrai = Date.now; let t0 = vrai();
    Date.now = () => t0;
    try {
      const n1 = await pass();
      T('pass 1: 2 blocks at most, the known one (b4) never read', lus.join() === [b(1), b(2)].join() && n1 === 1);
      T('a resolved creator is kept', map.get(b(1)) === WHO && !map.has(b(2)));
      lus.length = 0; await pass();
      T('pass 2: the resolved one not read again, the failed one not retried yet; the next one read', lus.join() === b(3));
      lus.length = 0; ok3 = true; t0 += 4 * 60000; await pass();
      T('before 5 minutes: nothing retried', lus.length === 0);
      t0 += 61000; await pass();
      T('after 5 minutes: the failed ones retried', lus.join() === [b(2), b(3)].join() && map.get(b(3)) === WHO && !map.has(b(2)));
    } finally { Date.now = vrai; }
  }
  return out;
}

let ok = 0, ko = 0;
const base = await verifier(SRC, SRV);
for (const m of base) { ko++; console.log('KO', m); }
if (!base.length) ok += base.checks;
const MUT = [
  ['src', "if (low(rc.status) !== '0x1') return", 'if (false) return'],
  ['src', "if (!(rc.logs || []).some((l) => estLeLog(l, b))) return", 'if (false) return'],
  ['src', "if (!tx || low(tx.hash) !== hash) return", 'if (!tx) return'],
  ['src', "if (!rc || low(rc.transactionHash) !== hash) return", 'if (!rc) return'],
  ['src', "const estLeLog = (l, block) => l && low(l.address) === FACTORY_B20 &&", 'const estLeLog = (l, block) => l &&'],
  ['src', "&& low(l.topics && l.topics[1]) === mot(block);", ';'],
  ['src', "fromBlock: hex(birth), toBlock: hex(birth)", "fromBlock: hex(birth), toBlock: hex(head)"],
  ['srv', '.slice(0, max);\n    if (!manquants.length) return 0;', ';\n    if (!manquants.length) return 0;'],
  ['srv', 'Date.now() + 5 * 60000', 'Date.now()'],
  ['srv', 'filter((b) => !createurParBlock.has(b) &&', 'filter((b) =>'],
  ['srv', 'if (r.creator) { createurParBlock.set(b, r.creator);', 'if (r.creator) {'],
];
let tues = 0;
for (const [w, a, b] of MUT) {
  const src = w === 'src' ? SRC : SRV;
  if (src.split(a).length !== 2) { ko++; console.log('KO mutant anchor missing or not unique', a.slice(0, 60)); continue; }
  let r; try { r = await verifier(w === 'src' ? src.replace(a, b) : SRC, w === 'srv' ? src.replace(a, b) : SRV); } catch (e) { r = ['threw ' + e.message]; }
  if (r.length) tues++; else { ko++; console.log('KO mutant survives', a.slice(0, 60)); }
}
t0wiring();
function t0wiring() {
  const w = [SRV.includes("import { resolveBlockCreator } from './block-creator.js';"),
    SRV.includes('try { await resoudreCreateursCoeurs(); } catch (_) { /* ranking v2: read again next pass */ } return e; };'),
    SRV.includes('void resoudreCreateursCoeurs().catch(() => {});')];
  for (const [i, c] of w.entries()) if (c) ok++; else { ko++; console.log('KO wiring ' + i); }
}
console.log(ok + '/' + (ok + ko) + ' — ' + tues + '/' + MUT.length + ' mutants killed' + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
