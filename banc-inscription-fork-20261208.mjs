// banc-inscription-fork-20261208.mjs -- the APP's inscription path end to end on a Base fork (anvil, mainnet code-size limit):
// deploy FileInscriber (forge artifact), send the app's own calldata from an unlocked anvil test account, read the file back with the
// app's reader (eth_getCode at latest), check size + keccak, and the two-way link idOf(sender, hash) -> inscription.fileHash.
// Bound: a local fork; no real key, no real value. It does NOT prove the birth (createPaid + metadata), proven separately by
// D:\tmp\forge-inscriber\scripts\sonde-naissance-inscription.mjs, nor the wallet UX. Usage: node banc-inscription-fork-20261208.mjs [rpc]
import { readFileSync } from 'node:fs';
import { sequence, chunksDesRecus, TOPIC_CHUNK } from './inscription-appels.js';
import { assembler, verifier, SEL_FI } from './inscription-lecture.js';
import { topic } from './keccak.js';

const RPC = process.argv[2] || 'http://127.0.0.1:9593';
let id = 0; const rpc = async (method, params = []) => {
  for (let k = 0; ; k++) {
    try { const j = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (j.error) throw new Error(method + ': ' + j.error.message); return j.result; }
    catch (e) { if (k > 20 || /: /.test(e.message)) throw e; await new Promise((r) => setTimeout(r, 1000)); }
  }
};
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO ' + m + ' ' + String(d ?? '').slice(0, 300)); } console.log((c ? 'ok ' : 'KO ') + m); };
const art = JSON.parse(readFileSync('D:/tmp/forge-inscriber/out/FileInscriber.sol/FileInscriber.json', 'utf8'));
const [me] = await rpc('eth_accounts');
const send = async (data, to) => {
  const h = await rpc('eth_sendTransaction', [{ from: me, to, data, gas: '0xfffff0' }]);
  for (let k = 0; k < 120; k++) { const r = await rpc('eth_getTransactionReceipt', [h]); if (r) return r; await new Promise((z) => setTimeout(z, 500)); }
  throw new Error('no receipt for ' + h);
};
const dep = await send(art.bytecode.object);
const FI = dep.contractAddress.toLowerCase(); t('FileInscriber deployed on the fork', dep.status === '0x1' && FI, FI);
const TC = topic(TOPIC_CHUNK), word = (h) => h.toLowerCase().replace(/^0x/, '').padStart(64, '0');
const resultats = [];

async function inscrire(nom, octets, type) {
  const s = sequence({ octets, type, rights: 'Test inscription on a fork: I made this file.' }), recus = [];
  let gas = 0, max = 0;
  for (const c of s.calls) {
    const data = c.needs === 'chunks' ? c.build(chunksDesRecus(recus.filter((r) => r.kind === 'w').map((r) => r.r), FI, me, TC)) : c.data;
    const r = await send(data, FI); const g = parseInt(r.gasUsed, 16); gas += g; max = Math.max(max, g);
    recus.push({ kind: c.kind === 'writeChunks' ? 'w' : c.kind, r });
    if (r.status !== '0x1') { t(nom + ': ' + c.kind + ' mined', false, JSON.stringify(r).slice(0, 200)); return; }
  }
  const chunks = chunksDesRecus(recus.map((x) => x.r), FI, me, TC);
  const codes = []; for (const a of chunks) codes.push(await rpc('eth_getCode', [a, 'latest']));
  const back = assembler(codes);
  t(nom + ': read back byte for byte (size + keccak)', back && verifier(back, { fileHash: s.hash, size: octets.length }));
  const idHex = await rpc('eth_call', [{ to: FI, data: SEL_FI.idOf + word(me) + word(s.hash) }, 'latest']), n = BigInt(idHex);
  t(nom + ': idOf(sender, hash) names it', n > 0n, idHex);
  const ins = await rpc('eth_call', [{ to: FI, data: SEL_FI.inscription + word('0x' + n.toString(16)) }, 'latest']);
  /* inscription(uint256) returns flat values (FileInscriber.sol:111): word 0 inscriber, 1 inscribedAt, 2 size, 3 fileHash, ... */
  const w = (k) => ins.slice(2 + 64 * k, 2 + 64 * (k + 1));
  t(nom + ': inscription(id) carries this hash, size and sender', '0x' + w(3) === s.hash && BigInt('0x' + w(2)) === BigInt(octets.length) && '0x' + w(0).slice(24) === me.toLowerCase(), ins.slice(0, 400));
  t(nom + ': every tx under 2^24 with margin', max < 0.7 * 2 ** 24, max);
  resultats.push({ nom, bytes: octets.length, txs: s.calls.length, gas, maxTxGas: max });
}
const fx = (f) => new Uint8Array(readFileSync('D:/tmp/forge-inscriber/test/fixtures/' + f));
await inscrire('webp 34 KB', fx('pA-512-q75.webp'), 'image/webp');
await inscrire('opus 10 s', fx('audio10-opus24.webm'), 'audio/webm');
const rnd = new Uint8Array(102400); for (let i = 0; i < rnd.length; i++) rnd[i] = (i * 2654435761 >>> 13) & 255;
rnd.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);   // a WebP header so the contract's type check is what the app sends
await inscrire('100 KB in 4 txs', rnd, 'image/webp');
/* the birth is NOT proven here: anvil has no B20 precompile (0xb20f... answers 0x on a fork, reverts on Base). It is proven by
 * eth_simulateV1 on Base itself: sonde-inscription-naissance-20261208.mjs. */
console.log(JSON.stringify(resultats));
console.log(`banc-inscription-fork: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
