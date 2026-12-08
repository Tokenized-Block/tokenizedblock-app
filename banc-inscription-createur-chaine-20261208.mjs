// banc-inscription-createur-chaine-20261208.mjs -- createurParInscription on an anvil fork of Base, against the DEPLOYED FileInscriber
// (INSCRIPTION_FI): a real inscribeFile from an anvil account, then the search. The birth itself cannot run on a fork (no B20
// precompile), so createurDuJeton is a stub that answers only when its window holds the inscription's block, as the real scan would.
// Proves: the inscription is found by its hash, the window starts at the inscription's time, a different creator or an unknown hash
// gives null. Bound: the real factory-log scan is createurDuJeton's own (tested elsewhere); 2 s a block assumed, as on Base.
import { readFileSync } from 'node:fs';
import { createurParInscription, INSCRIPTION_FI } from './inscription-lecture.js';
import { encodeInscribeFile } from './inscription-appels.js';
import { decouper } from './inscription-preparation.js';
import { keccak256Hex } from './keccak.js';

const URL = process.argv[2] || 'http://127.0.0.1:9594';
let id = 0; const rpc = async (m, p) => { const j = await (await fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j.result; };
let ok = 0, ko = 0; const t = (m, c, d) => { console.log((c ? 'ok ' : 'KO ') + m + (c ? '' : ' ' + String(d ?? '').slice(0, 300))); if (c) ok++; else ko++; };

const snap = await rpc('evm_snapshot', []);   // replayable: the fork goes back after the bench (a 2nd inscribe would revert AlreadyInscribed)
const [moi] = await rpc('eth_accounts', []);
const file = new Uint8Array(readFileSync('D:/tmp/forge-inscriber/test/fixtures/pA-512-q75.webp')), hash = keccak256Hex(file);
const tx = await rpc('eth_sendTransaction', [{ from: moi, to: INSCRIPTION_FI, data: encodeInscribeFile(decouper(file), 'image/webp', 'Test: I made this image.', '0x' + '0'.repeat(40)), gas: '0xE4E1C0' }]);
let rc = null; for (let i = 0; i < 30 && !rc; i++) { rc = await rpc('eth_getTransactionReceipt', [tx]); if (!rc) await new Promise((o) => setTimeout(o, 500)); }
t('inscribeFile mined on the fork, on the deployed FI', rc && rc.status === '0x1', JSON.stringify(rc).slice(0, 200));
const bInsc = parseInt(rc.blockNumber, 16);
/* mining thousands of blocks on a fork is too slow to bench; the window is computed from the head's number and time either way */
await rpc('anvil_mine', ['0xa', '0x2']);   // 10 blocks: the birth (inscription + 5) is behind the head, as it would be
const appels = [];
const stub = (createur) => async ({ blocs, fin }) => { appels.push({ debut: fin - blocs, fin }); return (fin - blocs <= bInsc + 5 && bInsc + 5 <= fin) ? { createur, bloc: bInsc + 5 } : { createur: null }; };
const bloc = '0xb2' + '0'.repeat(20) + '1'.repeat(18);
let r = await createurParInscription({ rpc, bloc, hash, createurDuJeton: stub(moi) });
t('the inscriber is found as the creator when the birth follows the inscription', r && r.createur === moi.toLowerCase() && r.id >= 1n, JSON.stringify(r, (k, v) => typeof v === 'bigint' ? String(v) : v));
t('the birth window starts at the inscription time (within 110 blocks before it)', appels.length === 1 && appels[0].debut <= bInsc && appels[0].debut >= bInsc - 110, JSON.stringify(appels) + ' insc ' + bInsc);
appels.length = 0;
r = await createurParInscription({ rpc, bloc, hash, createurDuJeton: stub('0x' + '9'.repeat(40)) });
t('a birth by another wallet names nobody', r === null);
r = await createurParInscription({ rpc, bloc, hash: '0x' + 'ab'.repeat(32), createurDuJeton: stub(moi) });
t('an unknown hash names nobody, and no birth is searched', r === null && appels.length === 1);
await rpc('evm_revert', [snap]);
console.log(`banc-inscription-createur-chaine: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
