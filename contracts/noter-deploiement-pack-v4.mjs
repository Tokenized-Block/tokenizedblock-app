/* contracts/noter-deploiement-pack-v4.mjs - AFTER the six pack deploys (deployer-pack-v4.html): writes economie-v4-pack-deploye.js,
 *   the record of where the holders vault V4 game pack lives (address + tx + block of each of K R S V Wk G), from the RECEIPTS, and
 *   only if EVERYTHING holds. Read-only: nothing is signed or sent.
 *   Usage: node contracts/noter-deploiement-pack-v4.mjs <txK> <txR> <txS> <txV> <txWk> <txG>
 *     env PACK_V4_DEPLOYE_OUT (default ../economie-v4-pack-deploye.js) - the tests point it at a temporary copy.
 * Reads every tx and receipt on TWO nodes (https://mainnet.base.org, https://base-rpc.publicnode.com) and REFUSES (writes nothing) if
 *   they disagree on any field kept; then the full pack verifier (pack-v4.js verifyPack: integrity, tx.from = the frozen deployer,
 *   nonces nonceN..nonceN+5, signed data = the frozen creation, status 1, contractAddress = the CREATE prediction, runtime = the frozen
 *   build with its immutables masked, every immutable read back through its getter, the two reserved places typed direct with their
 *   pinned code hashes, and before any funding: the vault's PREV() = the live V3, both twins' VAULT() = the vault) must hold on BOTH
 *   nodes; then notePack() re-checks each step (and the sha256 of each signed creation against the record) and builds the record.
 * NOTHING IS TYPED TWICE: the deployer, the products and every existing address stay in economie-v4-pack-deploiement.js and
 *   pack-v4.js; this record carries only what the chain added: per step the address, tx hash and block, each ONCE.
 * An existing record with a different text is never overwritten (a pack is noted once). The same text again = unchanged.
 * notePack(), recordText(), fingerprint() and decision() are pure (tested with stubs, and run on a fork by the rehearsal). */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LETTERS, PRODUCT, address, packAddresses, checkStep, integrity, verifyPack } from '../pack-v4.js';

export const NODES = Object.freeze(['https://mainnet.base.org', 'https://base-rpc.publicnode.com']);
const HASH = /^0x[0-9a-f]{64}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const sha = (s) => crypto.createHash('sha256').update(low(s)).digest('hex');
const n = LETTERS.length;

/** the fields two nodes must agree on, for one step */
export function fingerprint(tx, rc) {
  return JSON.stringify({
    hash: tx ? low(tx.hash) : null, from: tx ? low(tx.from) : null, to: tx && tx.to ? low(tx.to) : null,
    nonce: tx ? low(tx.nonce) : null, txBlock: tx ? low(tx.blockNumber) : null, input: tx ? sha(tx.input || tx.data) : null,
    rcHash: rc ? low(rc.transactionHash) : null, status: rc ? low(rc.status) : null,
    contractAddress: rc && rc.contractAddress ? low(rc.contractAddress) : null, block: rc ? low(rc.blockNumber) : null,
  });
}

/** pure: { ok:false, why } or { ok:true, record, text }. rec = the frozen pack record; txs/rcs in deploy order K..G;
 *  verdicts = the verifyPack results, one per node (each must be ok). `rehearsal: true` only marks the text (fork run). */
export async function notePack({ rec, hashes, txs, rcs, verdicts, rehearsal = false }) {
  const no = (p) => ({ ok: false, why: p });
  if (!rec) return no('no pack record');
  if (rec.fixture !== false) return no('the pack record is a test fixture');
  const bad = await integrity(rec);
  if (bad.length) return no('pack record integrity MISMATCH: ' + bad.join(', '));
  if (!Array.isArray(hashes) || hashes.length !== n || hashes.some((h) => !HASH.test(low(h)))) return no('six transaction hashes (' + LETTERS.join(' ') + ') are needed');
  if (new Set(hashes.map(low)).size !== n) return no('the same transaction hash is given twice');
  if (!Array.isArray(verdicts) || verdicts.length < 2 || verdicts.some((v) => !v || v.ok !== true)) return no('the pack verifier does not hold on every node');
  if (!Array.isArray(txs) || !Array.isArray(rcs) || txs.length !== n || rcs.length !== n) return no('six transactions and six receipts are needed');
  const wallet = address(rec.deployer);
  if (!txs[0] || low(txs[0].from) !== wallet) return no('step 1 was not signed by the pack deployer ' + wallet);
  if (BigInt(txs[0].nonce) !== BigInt(rec.nonceN)) return no('step 1 was signed at nonce ' + BigInt(txs[0].nonce) + ', the pack is frozen at ' + rec.nonceN);
  const pred = packAddresses(rec);
  const steps = [];
  let before = 0;
  for (let k = 0; k < n; k++) {
    const l = LETTERS[k], tx = txs[k], rc = rcs[k], h = low(hashes[k]);
    const ko = checkStep(rec, k, tx, rc);
    if (ko.length) return no('step ' + (k + 1) + ' ' + PRODUCT[l] + ': ' + ko.join(' · '));
    if (low(tx.hash) !== h || low(rc.transactionHash) !== h) return no('step ' + (k + 1) + ': the transaction or receipt is not the one of ' + h);
    if (crypto.createHash('sha256').update(String(tx.input || tx.data)).digest('hex') !== rec.steps[k].sha256Creation) return no('step ' + (k + 1) + ': the sha256 of the signed creation is not the frozen one');
    const blk = Number.parseInt(rc.blockNumber, 16);
    if (!Number.isSafeInteger(blk) || blk <= 0) return no('step ' + (k + 1) + ': the receipt has no block number');
    if (low(tx.blockNumber) !== low(rc.blockNumber)) return no('step ' + (k + 1) + ': transaction and receipt name different blocks');
    if (blk < before) return no('step ' + (k + 1) + ' was mined in block ' + blk + ', before step ' + k + ' (' + before + ')');
    before = blk;
    if (low(rc.contractAddress) !== pred[l]) return no('step ' + (k + 1) + ': not at its predicted address');
    steps.push(Object.freeze({ letter: l, address: low(rc.contractAddress), tx: h, block: blk }));
  }
  const record = Object.freeze({ chain: rec.chain, packSha256: rec.packSha256, nonceN: Number(rec.nonceN), steps: Object.freeze(steps) });
  return { ok: true, record, text: recordText(record, rehearsal) };
}

/** the ONE writer of economie-v4-pack-deploye.js (deterministic: the same record always gives the same text) */
export function recordText(f, rehearsal = false) {
  const line = (e) => "    Object.freeze({ letter: '" + e.letter + "', address: '" + e.address + "', tx: '" + e.tx + "', block: " + e.block + ' }),';
  return [
    '/* economie-v4-pack-deploye.js - GENERATED by contracts/noter-deploiement-pack-v4.mjs from the six receipts. DO NOT EDIT BY HAND.',
    ...(rehearsal ? [' * FORK REHEARSAL: these addresses exist only on a Base fork. Never served, never read by the app.'] : []),
    ' * Where the holders vault V4 game pack lives on Base: per step (K R S V Wk G, pack-v4.js LETTERS / PRODUCT) the contract address,',
    ' *   the creation tx and its block, each read from the receipt on two nodes, after verifyPack held on both. The deployer, the products',
    ' *   and every existing address stay in economie-v4-pack-deploiement.js (the frozen pack this record names by packSha256): never retyped.',
    ' * Step k was signed at nonce nonceN + k; address = the CREATE address of (deployer, nonceN + k). Nothing here signs or sends. */',
    'export const PACK_V4_DEPLOYE = Object.freeze({',
    '  chain: ' + f.chain + ',',
    "  packSha256: '" + f.packSha256 + "',",
    '  nonceN: ' + f.nonceN + ',',
    '  steps: Object.freeze([',
    ...f.steps.map(line),
    '  ]),',
    '});',
    '/* derived, not typed: letter -> address */',
    'export const ADDRESSES_PACK_V4 = Object.freeze(Object.fromEntries(PACK_V4_DEPLOYE.steps.map((e) => [e.letter, e.address])));',
    '',
  ].join('\n');
}

/** what to do with the file already there: 'write' | 'unchanged' | refusal text */
export function decision(existing, fresh) {
  if (existing === null || existing === undefined) return 'write';
  if (existing === fresh) return 'unchanged';
  return 'a different pack record is already written: nothing overwritten';
}

/* ---------------------------------------------------------------- reading */
const READS = new Set(['eth_chainId', 'eth_getTransactionByHash', 'eth_getTransactionReceipt', 'eth_getCode', 'eth_call', 'eth_getTransactionCount', 'eth_getBlockByNumber']);
export function readOnlyRpc(url) {
  let id = 0;
  return async (method, params) => {
    if (!READS.has(method)) throw new Error('read-only: ' + method + ' refused');
    for (let k = 0; ; k++) {
      try {
        const j = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }).then((r) => r.json());
        if (j.error) throw new Error(method + ': ' + JSON.stringify(j.error));
        return j.result;
      } catch (x) { if (k >= 3) throw x; await new Promise((o) => setTimeout(o, 1200 * (k + 1))); }
    }
  };
}

/** reads the six steps on every node, compares them, runs the verifier on each; { reads, disagreement } (text or null) */
export async function readNodes(rec, hashes, rpcs) {
  const reads = [];
  for (const { url, rpc } of rpcs) {
    const txs = [], rcs = [];
    for (const h of hashes) { txs.push(await rpc('eth_getTransactionByHash', [h])); rcs.push(await rpc('eth_getTransactionReceipt', [h])); }
    const v = await verifyPack(rec, hashes, rpc);
    reads.push({ url, txs, rcs, v });
  }
  for (let k = 0; k < n; k++) {
    const a = fingerprint(reads[0].txs[k], reads[0].rcs[k]);
    for (const x of reads.slice(1)) {
      const b = fingerprint(x.txs[k], x.rcs[k]);
      if (a !== b) return { reads, disagreement: 'the nodes disagree on step ' + (k + 1) + '\n  ' + a + '\n  ' + b };
    }
  }
  return { reads, disagreement: null };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const hashes = process.argv.slice(2).map(low);
  if (hashes.length !== n || hashes.some((h) => !HASH.test(h))) { console.error('usage: node contracts/noter-deploiement-pack-v4.mjs <txK> <txR> <txS> <txV> <txWk> <txG>'); process.exit(2); }
  const HERE = path.dirname(fileURLToPath(import.meta.url));
  const out = process.env.PACK_V4_DEPLOYE_OUT ? path.resolve(process.env.PACK_V4_DEPLOYE_OUT) : path.join(HERE, '..', 'economie-v4-pack-deploye.js');
  const { PACK_V4: rec } = await import(pathToFileURL(path.join(HERE, '..', 'economie-v4-pack-deploiement.js')).href);
  const { reads, disagreement } = await readNodes(rec, hashes, NODES.map((url) => ({ url, rpc: readOnlyRpc(url) })));
  for (const x of reads) console.log(x.url + ': verifier ' + (x.v.ok ? 'ALL ' + x.v.lines.length + ' CHECKS HOLD' : x.v.lines.filter((l) => !l.ok).length + ' check(s) FAILED: ' + x.v.lines.filter((l) => !l.ok).map((l) => l.what).join(' | ')));
  if (disagreement) { console.error('REFUSED: ' + disagreement); process.exit(1); }
  const r = await notePack({ rec, hashes, txs: reads[0].txs, rcs: reads[0].rcs, verdicts: reads.map((x) => x.v) });
  if (!r.ok) { console.error('REFUSED: ' + r.why); process.exit(1); }
  const d = decision(fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null, r.text);
  if (d !== 'write' && d !== 'unchanged') { console.error('REFUSED: ' + d + ' (' + out + ')'); process.exit(1); }
  if (d === 'write') fs.writeFileSync(out, r.text);
  console.log((d === 'write' ? 'written ' : 'unchanged ') + out + ' · N ' + r.record.nonceN + ' · ' + r.record.steps.map((e) => e.letter + ' ' + e.address + ' @' + e.block).join(' · '));
}
