// banc-inscription-flux-20261208.mjs -- inscription-flux.js on an anvil fork of Base, anvil's unlocked test account standing in for the
// user's wallet (no real key, no value). Proves: the flow inscribes a 34 KB and a 100 KB file, hands back a link read on chain, never
// sends a second time for a file this wallet already inscribed, and stops on a refused step. Bound: not a real wallet's UI.
import { readFileSync } from 'node:fs';
import { inscrireFichier, lienSurChaine } from './inscription-flux.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9593';
let id = 0; const rpc = async (m, p = []) => { for (let k = 0; ; k++) { try { const j = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json(); if (j.error) throw new Error(m + ': ' + j.error.message); return j.result; } catch (e) { if (k > 20 || /: /.test(e.message)) throw e; await new Promise((r) => setTimeout(r, 1000)); } } };
let ok = 0, ko = 0; const t = (m, c, d) => { console.log((c ? 'ok ' : 'KO ') + m + (c ? '' : ' ' + String(d ?? '').slice(0, 300))); if (c) ok++; else ko++; };
const recu = async (h) => { for (let k = 0; k < 120; k++) { const r = await rpc('eth_getTransactionReceipt', [h]); if (r) return r; await new Promise((z) => setTimeout(z, 500)); } return null; };
const [me] = await rpc('eth_accounts');
const art = JSON.parse(readFileSync('D:/tmp/forge-inscriber/out/FileInscriber.sol/FileInscriber.json', 'utf8'));
const FI = (await recu(await rpc('eth_sendTransaction', [{ from: me, data: art.bytecode.object, gas: '0x1e8480' }]))).contractAddress.toLowerCase();
let envois = 0;
/* the wallet: estimate, add the flow's margin, send (what envoyerDepuisWallet does with margeGazBps) */
const envoyer = async (a) => { envois++; const g = BigInt(await rpc('eth_estimateGas', [{ from: me, to: a.to, data: a.data }])); const gas = g + (g * BigInt(a.margeGazBps)) / 10000n;
  if (gas > 16777216n) return { etat: 'REFUSE', pourquoi: 'over the cap ' + gas };
  return { etat: 'CONFIRME', hash: await rpc('eth_sendTransaction', [{ from: me, to: a.to, data: a.data, gas: '0x' + gas.toString(16) }]) }; };
const appeler = (c) => rpc('eth_call', [c, 'latest']);
const fx = new Uint8Array(readFileSync('D:/tmp/forge-inscriber/test/fixtures/pA-512-q75.webp'));
const r1 = await inscrireFichier({ octets: fx, type: 'image/webp', rights: 'I made it.', compte: me, fi: FI, envoyer, recu, appeler });
t('34 KB: inscribed in one signature, link read on chain', r1.ok && !r1.deja && envois === 1 && r1.id === 1n, JSON.stringify(r1, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
envois = 0; const r2 = await inscrireFichier({ octets: fx, type: 'image/webp', rights: 'I made it.', compte: me, fi: FI, envoyer, recu, appeler });
t('same file again: nothing sent, the same inscription', r2.ok && r2.deja && envois === 0 && r2.id === 1n);
const big = new Uint8Array(102400); for (let i = 0; i < big.length; i++) big[i] = (i * 2654435761 >>> 11) & 255; big.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
envois = 0; const r3 = await inscrireFichier({ octets: big, type: 'image/webp', rights: 'I made it.', compte: me, fi: FI, envoyer, recu, appeler });
t('100 KB: 4 signatures, each under the cap with the margin, link read on chain', r3.ok && envois === 4 && r3.id === 2n, JSON.stringify(r3, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
const other = (await rpc('eth_accounts'))[1];
t('the link is the inscriber\'s only: another wallet has none for that hash', !(await lienSurChaine({ fi: FI, compte: other, hash: r3.hash, taille: big.length, appeler })).ok);
t('a wrong size never reads as the link', !(await lienSurChaine({ fi: FI, compte: me, hash: r3.hash, taille: big.length - 1, appeler })).ok);
let n = 0;
const big2 = big.slice(); big2[50000] ^= 1; envois = 0;
const r4 = await inscrireFichier({ octets: big2, type: 'image/webp', rights: 'I made it.', compte: me, fi: FI, envoyer: async (a) => (++n === 2 ? { etat: 'REFUSE', pourquoi: 'user rejected' } : envoyer(a)), recu, appeler });
t('a refused step stops it and says so, nothing after it', !r4.ok && /user rejected/.test(r4.pourquoi) && r4.hashes.length === 1 && envois === 1, JSON.stringify(r4));
console.log(`banc-inscription-flux: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
