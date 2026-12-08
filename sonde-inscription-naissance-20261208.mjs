// sonde-inscription-naissance-20261208.mjs -- READ-ONLY eth_simulateV1 on Base mainnet: nothing signed, nothing sent.
// One simulated block, every call from the APP's encoders: deploy FileInscriber (forge artifact) -> inscribeFile(webp 34 KB) ->
// createPaid with initCalls [face URI, updateExtraMetadata("inscription", ref)] -> read the block's link with the app's reader,
// lireRef against the simulated FI, idOf(creator, hash), fileOf(id) = the file. A test address with an overridden balance and nonce 0.
// Why not anvil: a fork has no B20 precompile (0xb20f... answers 0x there). Bound: simulation of one block; not the hook/pool steps.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { encodeCreatePaid, paramsAsset, encodeUpdateContractURI } from './encodeur.js';
import { uriNaissance } from './naissance-api.js';
import { CREATE_ROUTER } from './frais-creation.js';
import { encodeInscribeFile, encodeExtraInscription, appelExtraInscription, chaineRetour } from './inscription-appels.js';
import { decouper } from './inscription-preparation.js';
import { lireRef, SEL_FI, INSCRIPTION_FI } from './inscription-lecture.js';
import { keccak256Hex } from './keccak.js';

// --reel: against the FileInscriber Phil deployed (INSCRIPTION_FI), no simulated deploy; its next id is read from count().
const REEL = process.argv.includes('--reel');
const URL = process.argv.slice(2).find((a) => a.startsWith('http')) || 'https://mainnet.base.org';
const USER = '0x7e57000000000000000000000000000000000a11';
let id = 0; const rpc = async (m, p) => (await (await fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json());
let ok = 0, ko = 0; const t = (m, c, d) => { console.log((c ? 'ok ' : 'KO ') + m + (c ? '' : ' ' + String(d ?? '').slice(0, 400))); if (c) ok++; else ko++; };
const art = JSON.parse(readFileSync('D:/tmp/forge-inscriber/out/FileInscriber.sol/FileInscriber.json', 'utf8'));
const plan = JSON.parse(readFileSync('D:/tmp/forge-inscriber/scripts/plan-naissance.json', 'utf8'));
const FI = REEL ? INSCRIPTION_FI : /0x[0-9a-fA-F]{40}/.exec(execFileSync('cast', ['compute-address', USER, '--nonce', '0'], { encoding: 'utf8' }))[0].toLowerCase();
const file = new Uint8Array(readFileSync('D:/tmp/forge-inscriber/test/fixtures/pA-512-q75.webp')), hash = keccak256Hex(file);
const word = (h) => String(h).toLowerCase().replace(/^0x/, '').padStart(64, '0');
const nom = 'Inscribed Test', symbole = 'INSC', sel = 'sonde-inscription-naissance-' + Date.now();
const build = (adresse) => encodeCreatePaid({ variant: 0, saltTexte: sel, creator: USER, params: paramsAsset({ nom, symbole, admin: USER, decimales: 18 }),
  initCalls: [encodeUpdateContractURI(uriNaissance({ nom, symbole, adresse, paire: { adr: '0x' + '0'.repeat(40), symbole: 'ETH' } })), encodeExtraInscription(FI, hash)] });
const over = { [USER]: { balance: '0x' + (10n ** 18n).toString(16), nonce: '0x0' } };
const sim = async (calls) => { const r = await rpc('eth_simulateV1', [{ blockStateCalls: [{ stateOverrides: over, calls: calls.map((c) => ({ from: USER, gas: '0xfffff0', ...c })) }], validation: false }, 'latest']); if (r.error) throw new Error(JSON.stringify(r.error)); return r.result[0].calls; };
const pre = REEL ? [] : [{ data: art.bytecode.object }], k = pre.length, ins = { to: FI, data: encodeInscribeFile(decouper(file), 'image/webp', 'Test: I made this image.', '0x' + '0'.repeat(40)) };

/* 1. the block's address, read from the precompile in the same simulated block */
const c1 = await sim([...pre, ins, { to: CREATE_ROUTER, data: build('0x' + '0'.repeat(40)), value: plan.createPaidValue }]);
if (REEL) t('the deployed FileInscriber has code', ((await rpc('eth_getCode', [FI, 'latest'])).result || '0x').length > 2);
else t('FileInscriber deploys at the computed address', c1[0].status === '0x1', JSON.stringify(c1[0]).slice(0, 300));
t('inscribeFile passes (34 KB, one tx)', c1[k].status === '0x1', JSON.stringify(c1[k].error || c1[k]).slice(0, 300));
t('createPaid with the link passes', c1[k + 1].status === '0x1', JSON.stringify(c1[k + 1].error || c1[k + 1]).slice(0, 300));
const bloc = '0x' + c1[k + 1].returnData.slice(-40);
/* 2. the real birth with its face, then the reads */
const c2 = await sim([...pre, ins, { to: CREATE_ROUTER, data: build(bloc), value: plan.createPaidValue },
  { to: bloc, data: appelExtraInscription() }, { to: FI, data: SEL_FI.idOf + word(USER) + word(hash) }]);
t('same block address with its real face', c2[k + 1].status === '0x1' && ('0x' + c2[k + 1].returnData.slice(-40)) === bloc, bloc);
const lien = chaineRetour(c2[k + 2].returnData), ref = lireRef(lien, FI);
t('the app reads the link and accepts it with the pinned FI', ref && ref.hash === hash, lien);
t('and refuses it against any other FI', lireRef(lien, '0x' + '9'.repeat(40)) === null);
const lu = REEL ? (await rpc('eth_call', [{ to: FI, data: '0x06661abd' }, 'latest'])).result : '0x0';
const avant = /^0x[0-9a-f]{64}$|^0x0$/i.test(lu || '') ? BigInt(lu) : null; // '0x' = no code: no count, the probe must fail, not read 0
const rn = c2[k + 3].returnData || '0x', n = rn.length > 2 ? BigInt(rn) : null;
t('two-way link: idOf(creator, hash) names the inscription', avant !== null && n === avant + 1n, c2[k + 3].returnData);
const c3 = await sim([...pre, ins, { to: FI, data: SEL_FI.fileOf + word('0x' + ((avant ?? 0n) + 1n).toString(16)) }]);
const f = chaineRetour(c3[k + 1].returnData) !== null ? c3[k + 1].returnData : null;
const hx = (f || '').slice(2), off = parseInt(hx.slice(0, 64), 16) * 2, len = parseInt(hx.slice(off, off + 64), 16);
const bytes = Uint8Array.from((hx.slice(off + 64, off + 64 + 2 * len).match(/../g) || []).map((b) => parseInt(b, 16)));
t('fileOf(next id) gives the file back, keccak equal', len === file.length && keccak256Hex(bytes) === hash, len);
console.log(JSON.stringify({ FI, bloc, gas: c2.map((c) => parseInt(c.gasUsed, 16)) }));
console.log(`sonde-inscription-naissance: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
