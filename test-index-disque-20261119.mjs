/* test-index-disque-20261119.mjs — the hearts and lock indexes survive a deploy (Phil 2026-11-19: "il est pas a jour, ya eu de nouveaux
 *   entrants"). Before: memory only, every deploy re-read millions of blocks from the deploy block, the boards stayed days behind.
 * Proves, on a stub chain (no network): a pass, saved with versDisque, reloaded with depuisDisque into a FRESH index, gives the same cursor
 *   and the same hearts / lock records (bigints kept); the reloaded index is NOT complete until a real pass reads the head; a snapshot of
 *   another contract or with a cursor before the deploy block is refused; a reloaded index then reads only the NEW blocks.
 * Each check has a mutant witness (the module text is mutated, re-imported, and the check must turn red).
 * ⛔ DOES NOT PROVE: the Railway volume path at runtime, nor that a real node answers (see the [index] lines in the deploy logs). */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const LIKES = '0x' + 'ab'.repeat(20), LOCK = '0x' + 'cd'.repeat(20);
const TOPIC_LIKED_SRC = readFileSync(new URL('./coeurs.js', import.meta.url), 'utf8');
const pad = (h, n = 64) => h.replace(/^0x/, '').padStart(n, '0');

async function charger(dir) {
  const ci = await import(pathToFileURL(join(dir, 'coeurs-index.js')).href + '?' + Math.random());
  const il = await import(pathToFileURL(join(dir, 'index-logs.js')).href + '?' + Math.random());
  const co = await import(pathToFileURL(join(dir, 'coeurs.js')).href + '?' + Math.random());
  return { ci, il, co };
}

/* a stub chain: hearts at blocks 120 and 4100, lock events at 130 and 4200; the head moves */
function chaine(co, tete) {
  const heart = (b, tx) => ({ address: LIKES, blockNumber: '0x' + b.toString(16), transactionHash: '0x' + tx.repeat(64).slice(0, 64), logIndex: '0x0',
    topics: [co.TOPIC_LIKED, '0x' + pad('0'), '0x' + pad('11'.repeat(20)), '0x' + pad('22'.repeat(20))], data: '0x' + pad('1') + pad((10n ** 23n).toString(16)) });
  const hearts = [heart(120, 'a'), heart(4100, 'b')];
  const locks = [{ b: 130, tx: '0x' + 'c'.repeat(64) }, { b: 4200, tx: '0x' + 'd'.repeat(64) }];
  const etat = { tete, getLogs: 0 };
  const rpc = async (m, p) => {
    if (m === 'eth_blockNumber') return '0x' + etat.tete.toString(16);
    if (m === 'eth_getBlockByNumber') return { timestamp: '0x' + (1_800_000_000 + Number(BigInt(p[0]))).toString(16) };
    if (m === 'eth_getLogs') {
      etat.getLogs++;
      const a = Number(BigInt(p[0].fromBlock)), b = Number(BigInt(p[0].toBlock));
      if (p[0].address === LIKES) return hearts.filter((l) => { const n = Number(BigInt(l.blockNumber)); return n >= a && n <= b; });
      return locks.filter((l) => l.b >= a && l.b <= b).map((l) => ({ address: LOCK, blockNumber: '0x' + l.b.toString(16), transactionHash: l.tx, logIndex: '0x0', topics: ['0x01'], data: '0x' }));
    }
    throw new Error('stub: ' + m);
  };
  return { rpc, etat };
}
const decoderLock = (l) => ({ tx: l.transactionHash, i: 0, blockNumber: Number(BigInt(l.blockNumber)), montant: 5n * 10n ** 21n });

async function verifier(dir) {
  const { ci, il, co } = await charger(dir);
  const ko = [];
  /* 1. a first life: read up to 3000 */
  const c1 = chaine(co, 3000);
  const h1 = ci.creerIndexCoeursSuite({ rpc: c1.rpc, sources: [{ likes: LIKES, depuis: 100 }], fenetre: 1000, parPasse: 40 });
  const l1 = il.creerIndexLogs({ rpc: c1.rpc, adresse: LOCK, topics: ['0x01'], decoder: decoderLock, depuis: 100, fenetre: 1000, parPasse: 40 });
  await h1.avancer(); await l1.avancer();
  if (!h1.complet() || h1.coeurs().length !== 1) ko.push('first life did not read the 1 heart up to 3000');
  const dH = il.versDisque(h1.exporter()), dL = il.versDisque(l1.exporter());
  /* 2. a deploy: fresh indexes, reloaded from disk, the head has moved to 5000 */
  const c2 = chaine(co, 5000);
  const h2 = ci.creerIndexCoeursSuite({ rpc: c2.rpc, sources: [{ likes: LIKES, depuis: 100 }], fenetre: 1000, parPasse: 40 });
  const l2 = il.creerIndexLogs({ rpc: c2.rpc, adresse: LOCK, topics: ['0x01'], decoder: decoderLock, depuis: 100, fenetre: 1000, parPasse: 40 });
  if (h2.importer(il.depuisDisque(dH)) !== 1) ko.push('hearts snapshot not reloaded');
  if (l2.importer(il.depuisDisque(dL)) !== true) ko.push('lock snapshot not reloaded');
  if (h2.etat.prochain !== 3001 || l2.etat.prochain !== 3001) ko.push('cursor not restored (' + h2.etat.prochain + ', ' + l2.etat.prochain + ')');
  const c = h2.coeurs()[0];
  if (!c || typeof c.burned !== 'bigint' || c.burned !== 10n ** 23n) ko.push('the heart amount did not come back as the same bigint');
  if (!l2.recs()[0] || l2.recs()[0].montant !== 5n * 10n ** 21n || l2.recs()[0].t !== 1_800_000_130) ko.push('the lock record / its time did not come back');
  if (l2.etat.temps.get(130) !== 1_800_000_130) ko.push('the block times were not reloaded (they would be read again from the node)');
  if (h2.complet() || l2.complet()) ko.push('a reloaded index says complete before a real pass');
  await h2.avancer(); await l2.avancer();
  if (c2.etat.getLogs !== 4) ko.push('after reload it re-read old windows: ' + c2.etat.getLogs + ' getLogs for 2 new windows each');
  if (!h2.complet() || h2.coeurs().length !== 2 || l2.recs().length !== 2) ko.push('after reload the new entrants (blocks 4100 / 4200) are not read');
  /* 3. refusals */
  const h3 = ci.creerIndexCoeursSuite({ rpc: c2.rpc, sources: [{ likes: '0x' + 'ef'.repeat(20), depuis: 100 }] });
  if (h3.importer(il.depuisDisque(dH)) !== 0) ko.push('a snapshot of another hearts contract was accepted');
  const avant = il.depuisDisque(dH); avant.sources[0].prochain = 50; avant.sources[0].coeurs = []; /* only the cursor is wrong */
  const h4 = ci.creerIndexCoeursSuite({ rpc: c2.rpc, sources: [{ likes: LIKES, depuis: 100 }] });
  if (h4.importer(avant) !== 0) ko.push('a cursor before the deploy block was accepted');
  /* the single index refuses another contract by itself (the suite also filters, this is the second lock) */
  const s1 = ci.creerIndexCoeurs({ rpc: c2.rpc, likes: '0x' + 'ef'.repeat(20), depuis: 100 });
  if (s1.importer(il.depuisDisque(dH).sources[0]) !== false) ko.push('the single hearts index accepted another contract');
  const l3 = il.creerIndexLogs({ rpc: c2.rpc, adresse: '0x' + 'ef'.repeat(20), topics: ['0x01'], decoder: decoderLock, depuis: 100 });
  if (l3.importer(il.depuisDisque(dL)) !== false) ko.push('a lock snapshot of another contract was accepted');
  return ko;
}

const ICI = new URL('.', import.meta.url);
function copie(mut) {
  const d = mkdtempSync(join(tmpdir(), 'idx-'));
  for (const f of ['coeurs-index.js', 'index-logs.js', 'coeurs.js']) copyFileSync(new URL(f, ICI), join(d, f));
  for (const f of readFileSync(new URL('coeurs.js', ICI), 'utf8').matchAll(/from '\.\/([^']+)'/g)) copyFileSync(new URL(f[1], ICI), join(d, f[1]));
  if (mut) { const p = join(d, mut[0]); const s = readFileSync(p, 'utf8'); if (!s.includes(mut[1])) throw new Error('mutant anchor missing: ' + mut[1]); writeFileSync(p, s.replace(mut[1], mut[2])); }
  return d;
}
void TOPIC_LIKED_SRC;
const d0 = copie(null);
const ko = await verifier(d0); rmSync(d0, { recursive: true, force: true });
for (const k of ko) console.log('KO', k);
if (ko.length) { console.log('RED'); process.exit(1); }

const MUTANTS = [
  ['coeurs-index.js', 'etat.prochain = Math.max(etat.prochain, x.prochain); etat.coeurs', 'etat.coeurs'],
  ['coeurs-index.js', ' || x.prochain < depuis || !Array.isArray(x.coeurs)', ' || !Array.isArray(x.coeurs)'],
  ['coeurs-index.js', "String(x.likes || '').toLowerCase() !== likes || ", ''],
  ['index-logs.js', 'etat.prochain = Math.max(etat.prochain, x.prochain);\n    etat.sansTemps', 'etat.sansTemps'],
  ['index-logs.js', "typeof v === 'bigint' ? { $big: v.toString() } : v", "typeof v === 'bigint' ? Number(v) : v"],
  ['index-logs.js', 'for (const [b, t] of x.temps) if', 'for (const [b, t] of []) if'],
  ['index-logs.js', "String(x.adresse || '').toLowerCase() !== String(adresse).toLowerCase() || ", ''],
];
let tues = 0;
for (const m of MUTANTS) {
  const d = copie(m); let r;
  try { r = await verifier(d); } catch (e) { r = ['threw: ' + e.message]; }
  rmSync(d, { recursive: true, force: true });
  if (r.length && !r.every((x) => /^threw: (Cannot find|mutant anchor)/.test(x))) tues++; else console.log('KO mutant survives:', m[1].slice(0, 70));
}
console.log((tues === MUTANTS.length ? 'ok' : 'KO') + ' index-disque — 14 checks, ' + tues + '/' + MUTANTS.length + ' mutants killed ; NE PROUVE PAS le volume Railway ni un vrai noeud');
if (tues !== MUTANTS.length) process.exit(1);
