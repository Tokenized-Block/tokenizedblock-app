// banc-inscription-lecture-bloc-20261208.mjs -- lireFichierDuBloc (inscription-lecture.js) against the REAL FileInscriber on an anvil fork.
// The block is a MockMeta (forge-inscriber/test/mocks) answering extraMetadata(string) with the link: a fork has no B20 precompile; the
// same read on a real B20 is proven by sonde-inscription-naissance-20261208.mjs (eth_simulateV1 on Base). No real key, no value.
import { readFileSync } from 'node:fs';
import { inscrireFichier } from './inscription-flux.js';
import { lireFichierDuBloc, decoderInscription } from './inscription-lecture.js';
import { refInscription, appelExtraInscription, chaineRetour } from './inscription-appels.js';
import { keccak256Hex } from './keccak.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9593';
let id = 0; const rpc = async (m, p = []) => { for (let k = 0; ; k++) { try { const j = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json(); if (j.error) throw new Error(m + ': ' + j.error.message); return j.result; } catch (e) { if (k > 20 || /: /.test(e.message)) throw e; await new Promise((r) => setTimeout(r, 1000)); } } };
let ok = 0, ko = 0; const t = (m, c, d) => { console.log((c ? 'ok ' : 'KO ') + m + (c ? '' : ' ' + String(d ?? '').slice(0, 300))); if (c) ok++; else ko++; };
const recu = async (h) => { for (let k = 0; k < 120; k++) { const r = await rpc('eth_getTransactionReceipt', [h]); if (r) return r; await new Promise((z) => setTimeout(z, 500)); } return null; };
const [A, B] = await rpc('eth_accounts');
const art = (p) => JSON.parse(readFileSync('D:/tmp/forge-inscriber/out/' + p, 'utf8'));
const deployer = async (from, data) => (await recu(await rpc('eth_sendTransaction', [{ from, data, gas: '0x1e8480' }]))).contractAddress.toLowerCase();
const FI = await deployer(A, art('FileInscriber.sol/FileInscriber.json').bytecode.object);
const mockCode = art('MockMeta.sol/MockMeta.json').bytecode.object;
const enc = (s) => { const b = new TextEncoder().encode(s), hx = [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); return (32).toString(16).padStart(64, '0') + b.length.toString(16).padStart(64, '0') + hx + '0'.repeat((64 - (hx.length % 64)) % 64); };
const bloc = (lien) => deployer(A, mockCode + enc(lien));
const wallet = (from) => async (a) => { const g = BigInt(await rpc('eth_estimateGas', [{ from, to: a.to, data: a.data }])); return { etat: 'CONFIRME', hash: await rpc('eth_sendTransaction', [{ from, to: a.to, data: a.data, gas: '0x' + (g + g / 5n).toString(16) }]) }; };
const appeler = (c) => rpc('eth_call', [c, 'latest']);
const fx = new Uint8Array(readFileSync('D:/tmp/forge-inscriber/test/fixtures/audio10-opus24.webm')), H = keccak256Hex(fx);
t('A inscribes a sound', (await inscrireFichier({ octets: fx, type: 'audio/webm', rights: 'mine', compte: A, fi: FI, envoyer: wallet(A), recu, appeler })).ok);
const L = { rpc, fi: FI, appelLien: appelExtraInscription(), chaineRetour };
const b1 = await bloc(refInscription(FI, H));
const r1 = await lireFichierDuBloc({ ...L, bloc: b1, createur: A });
t('the block of A plays the file, read live byte for byte', r1.ok && r1.type === 'audio/webm' && r1.octets.length === fx.length && keccak256Hex(r1.octets) === H, r1.pourquoi || "ok");
t('the same block claimed by B (not its inscriber): refused', !(await lireFichierDuBloc({ ...L, bloc: b1, createur: B })).ok);
const b2 = await bloc(refInscription('0x' + '9'.repeat(40), H));
const r2 = await lireFichierDuBloc({ ...L, bloc: b2, createur: A });
t('a link to another inscriber contract: refused, said', !r2.ok && /does not trust/.test(r2.pourquoi), r2.pourquoi);
const b3 = await bloc('https://example.com/x.webm');
t('a URL as link: refused', !(await lireFichierDuBloc({ ...L, bloc: b3, createur: A })).ok);
/* B copies A's file: B's own inscription of the same bytes. A block of B plays it, a block of A that points to it still plays A's */
t('B inscribes the same bytes (anyone can)', (await inscrireFichier({ octets: fx, type: 'audio/webm', rights: 'mine too', compte: B, fi: FI, envoyer: wallet(B), recu, appeler })).ok);
const rB = await lireFichierDuBloc({ ...L, bloc: b1, createur: B });
t('then a block of B with that link plays B\'s inscription (id 2), never A\'s', rB.ok && rB.id === 2n && rB.inscriber === B.toLowerCase());
const b4 = await deployer(A, mockCode + enc(''));
const r4 = await lireFichierDuBloc({ ...L, bloc: b4, createur: A });
t('a block with no link: says it carries no file', !r4.ok && r4.aucun === true);
t('decoder refuses junk', decoderInscription('0x' + '00'.repeat(100)) === null && decoderInscription('0xzz') === null);
console.log(`banc-inscription-lecture-bloc: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
