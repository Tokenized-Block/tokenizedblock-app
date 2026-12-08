// test-inscription-appels-20261208.mjs -- the app's FileInscriber calldata, byte for byte against Foundry's `cast calldata` (independent ABI
// encoder), on the padding edges. Bound: small payloads only (Windows caps a command line near 32 K chars); the full-size calls are proven on
// a Base fork by banc-inscription-fork-20261208.mjs. Needs cast on PATH.
import { execFileSync } from 'node:child_process';
import { encodeWriteChunks, encodeInscribeFile, encodeInscribe, sequence, chunksDesRecus, SIG, refInscription, encodeExtraInscription, appelExtraInscription, chaineRetour } from './inscription-appels.js';
import { lireRef } from './inscription-lecture.js';
import { topic } from './keccak.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO ' + m + ' ' + String(d ?? '').slice(0, 300)); } };
const cast = (...a) => execFileSync('cast', ['calldata', ...a], { encoding: 'utf8' }).trim();
const B = (n, s = 7) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + s) & 255), H = (o) => '0x' + [...o].map((x) => x.toString(16).padStart(2, '0')).join('');
const arr = (l) => '[' + l.map(H).join(',') + ']';
for (const sizes of [[0], [1], [31], [32], [33], [1, 64, 65], [100, 0, 3]]) {
  const p = sizes.map((n, i) => B(n, i));
  t('writeChunks ' + sizes, encodeWriteChunks(p) === cast(SIG.writeChunks, arr(p)), encodeWriteChunks(p));
}
const TOK = '0xB200000000000000000000000000000000000001', FH = '0x' + 'ab'.repeat(32);
for (const [mime, rights] of [['image/webp', ''], ['audio/webm', 'I made this sound myself.'], ['video/mp4', 'é ü — 東京 ' + 'x'.repeat(40)]]) {
  const p = [B(5), B(33, 3)];
  t('inscribeFile ' + mime, encodeInscribeFile(p, mime, rights, TOK) === cast(SIG.inscribeFile, arr(p), mime, rights, TOK));
  const ch = ['0x' + '11'.repeat(20), '0x' + '22'.repeat(20), '0x' + '33'.repeat(20)];
  t('inscribe ' + mime, encodeInscribe(mime, FH, ch, rights, TOK) === cast(SIG.inscribe, mime, FH, '[' + ch.join(',') + ']', rights, TOK));
}
t('token defaults to zero', encodeInscribeFile([B(2)], 'image/png', 'r') === cast(SIG.inscribeFile, arr([B(2)]), 'image/png', 'r', '0x' + '0'.repeat(40)));
t('bad hash refused', (() => { try { encodeInscribe('a', '0x12', [], 'r'); return false; } catch (_) { return true; } })());
t('bad token refused', (() => { try { encodeInscribeFile([B(1)], 'a', 'r', '0x12'); return false; } catch (_) { return true; } })());
// the sequence
const small = sequence({ octets: B(40000), type: 'image/webp', rights: 'mine' }), big = sequence({ octets: B(102400), type: 'image/webp', rights: 'mine' });
t('small file: one inscribeFile', small.calls.length === 1 && small.calls[0].kind === 'inscribeFile');
t('100 KB: 3 writeChunks then inscribe that needs the chunks', big.calls.map((c) => c.kind).join() === 'writeChunks,writeChunks,writeChunks,inscribe' && big.calls[3].needs === 'chunks');
// receipts: only the pinned FI's logs, only this writer's, only mined ones
const FI = '0x' + 'f1'.repeat(20), W = '0x' + 'a1'.repeat(20), TC = topic('ChunkWritten(address,address,uint256)');
const lg = (address, w, p) => ({ address, topics: [TC, '0x' + '0'.repeat(24) + w.slice(2), '0x' + '0'.repeat(24) + p] });
const rc = [{ status: '0x1', logs: [lg(FI, W, '01'.repeat(20)), lg('0x' + 'ee'.repeat(20), W, '99'.repeat(20)), lg(FI, '0x' + 'bb'.repeat(20), '98'.repeat(20)), lg(FI, W, '02'.repeat(20))] }];
t('chunks read from own receipts only', JSON.stringify(chunksDesRecus(rc, FI, W, TC)) === JSON.stringify(['0x' + '01'.repeat(20), '0x' + '02'.repeat(20)]), JSON.stringify(chunksDesRecus(rc, FI, W, TC)));
t('a failed receipt stops it', chunksDesRecus([{ status: '0x0', logs: [] }], FI, W, TC) === null);
// the block's link
const FIa = '0xA0eD8fF04940BDd64Ba4010189FbEbDf82e2A6E4', HH = '0x' + '4c'.repeat(32);
t('ref is the exact form the reader takes', refInscription(FIa, HH) === 'eip155:8453:' + FIa.toLowerCase() + ':' + HH && JSON.stringify(lireRef(refInscription(FIa, HH), FIa.toLowerCase())) === JSON.stringify({ fi: FIa.toLowerCase(), hash: HH }));
t('extraMetadata initCall = cast', '0x' + encodeExtraInscription(FIa, HH) === cast('updateExtraMetadata(string,string)', 'inscription', refInscription(FIa, HH)));
t('extraMetadata read = cast', appelExtraInscription() === cast('extraMetadata(string)', 'inscription'));
const ret = execFileSync('cast', ['abi-encode', 'f(string)', refInscription(FIa, HH)], { encoding: 'utf8' }).trim();
t('string return decodes', chaineRetour(ret) === refInscription(FIa, HH), chaineRetour(ret));
t('empty or short return is null', chaineRetour('0x') === null && chaineRetour('0x' + '0'.repeat(60)) === null);
t('a lying length is null', chaineRetour('0x' + (32).toString(16).padStart(64, '0') + 'ff'.padStart(64, '0') + '00'.repeat(32)) === null);
console.log(`inscription-appels: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
