// inscription-appels.js -- the calldata the app hands the USER's wallet to inscribe a file (FileInscriber). Nothing is signed here.
// 2026-12-08. Selectors derived by keccak at run time (encodeur.selecteur), never typed; checked byte for byte against `cast calldata`
// in test-inscription-appels-20261208.mjs. Multi-tx files: the chunk addresses are read from the user's OWN writeChunks receipt
// (ChunkWritten logs emitted by the pinned FileInscriber); the contract itself refuses a chunk its caller did not write (NotYourChunk).
import { selecteur } from './encodeur.js';
import { decouper, planTx } from './inscription-preparation.js';
import { keccak256Hex } from './keccak.js';

const hex = (o) => [...o].map((b) => b.toString(16).padStart(2, '0')).join('');
const mot = (v) => BigInt(v).toString(16).padStart(64, '0');
const adr = (a) => { const h = String(a).toLowerCase().replace(/^0x/, ''); if (!/^[0-9a-f]{40}$/.test(h)) throw new Error('bad address'); return h.padStart(64, '0'); };
const pad32 = (h) => h + '0'.repeat((64 - (h.length % 64)) % 64);
const dyn = (octets) => mot(octets.length) + pad32(hex(octets));               // bytes / string
const str = (s) => dyn(new TextEncoder().encode(String(s)));
/** abi tuple: each part is { s: static word hex } or { d: dynamic tail hex } */
function tuple(parts) {
  let off = 32 * parts.length, head = '', tail = '';
  for (const p of parts) { if (p.s !== undefined) head += p.s; else { head += mot(off); tail += p.d; off += p.d.length / 2; } }
  return head + tail;
}
const bytesArr = (list) => mot(list.length) + tuple(list.map((o) => ({ d: dyn(o) })));
const adrArr = (list) => mot(list.length) + list.map(adr).join('');

export const SIG = Object.freeze({
  writeChunks: 'writeChunks(bytes[])',
  inscribeFile: 'inscribeFile(bytes[],string,string,address)',
  inscribe: 'inscribe(string,bytes32,address[],string,address)',
});
export const TOPIC_CHUNK = 'ChunkWritten(address,address,uint256)';
const Z = '0x' + '0'.repeat(40);

export const encodeWriteChunks = (parts) => '0x' + selecteur(SIG.writeChunks) + tuple([{ d: bytesArr(parts) }]);
export const encodeInscribeFile = (parts, mime, rights, token = Z) => '0x' + selecteur(SIG.inscribeFile) + tuple([{ d: bytesArr(parts) }, { d: str(mime) }, { d: str(rights) }, { s: adr(token) }]);
export function encodeInscribe(mime, fileHash, chunks, rights, token = Z) {
  const h = String(fileHash).toLowerCase(); if (!/^0x[0-9a-f]{64}$/.test(h)) throw new Error('bad hash');
  return '0x' + selecteur(SIG.inscribe) + tuple([{ d: str(mime) }, { s: h.slice(2) }, { d: adrArr(chunks) }, { d: str(rights) }, { s: adr(token) }]);
}

/** the whole sequence for one file: [{ step, data }] where a later step may need the chunk addresses (needs: 'chunks').
 *  { octets, type, rights, token } -> { hash, size, calls } */
export function sequence({ octets, type, rights, token = Z }) {
  const parts = decouper(octets), plan = planTx(octets.length), hash = keccak256Hex(octets);
  if (!plan.length) return { hash, size: octets.length, calls: [] };
  const calls = plan.map((p, i) => p.kind === 'inscribeFile' ? { step: i, kind: p.kind, data: encodeInscribeFile(parts, type, rights, token) }
    : p.kind === 'writeChunks' ? { step: i, kind: p.kind, chunks: p.chunks, data: encodeWriteChunks(p.chunks.map((k) => parts[k])) }
    : { step: i, kind: 'inscribe', needs: 'chunks', build: (chunks) => encodeInscribe(type, hash, chunks, rights, token) });
  return { hash, size: octets.length, calls };
}
/** chunk pointers from the user's own writeChunks receipts, in order, only logs emitted by the pinned FI and naming this writer */
export function chunksDesRecus(recus, fi, writer, topicChunk) {
  const out = [], F = String(fi).toLowerCase(), W = '0x' + adr(writer);
  for (const r of recus) {
    if (!r || r.status !== '0x1') return null;
    for (const l of r.logs || []) if (String(l.address).toLowerCase() === F && l.topics && l.topics[0] === topicChunk && String(l.topics[1]).toLowerCase() === W) out.push('0x' + String(l.topics[2]).slice(26).toLowerCase());
  }
  return out;
}
