// test-mcp-octet-20261208.mjs -- Tokenize an Octet for agents: the plan's rules (stub rpc), then READ-ONLY reads on Base:
// planOctet for a real EOA (eth_estimateGas, nothing sent), and planNaissance with the file link simulated whole (eth_simulateV1
// with a supposed ETH balance). Bound: the agent's signed path is not exercised; the birth+link on chain is proven by
// sonde-inscription-naissance --reel (same encoder).
import { readFileSync } from 'node:fs';
import { planOctet, lienDeCompte, OCTET_MAX_AGENT } from './mcp-octet.js';
import { planNaissance } from './naissance-api.js';
import { INSCRIPTION_FI } from './inscription-lecture.js';
import { keccak256Hex } from './keccak.js';

let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO ' + m + ' ' + String(d ?? '').slice(0, 300)); } };
const webp = readFileSync('D:/tmp/forge-inscriber/test/fixtures/pA-512-q75.webp');
const H = keccak256Hex(new Uint8Array(webp));
const EOA = '0x' + '7'.repeat(40);
const stub = ({ code = '0x', idOf = '0x' + '0'.repeat(64), insc = null, gas = '0x7a1200', estThrows = false } = {}) => async (m, p) => {
  if (m === 'eth_getCode') return code;
  if (m === 'eth_estimateGas') { if (estThrows) throw new Error('execution reverted: AlreadyInscribed'); return gas; }
  if (m === 'eth_call') { const d = p[0].data; if (d.startsWith('0xc5104d25')) return idOf; if (d.startsWith('0x968c15de')) return insc; }
  throw new Error('unexpected ' + m);
};
const base = { file_base64: webp.toString('base64'), mime: 'image/webp', rights: 'I made this image.', account: EOA };

t('agent cap is one transaction (2 chunks)', OCTET_MAX_AGENT === 49150);
/* game943 live: the /mcp body cap (16 KB) refused a 34 KB WebP. The cap must hold the largest allowed file in base64 + envelope. */
const srv = readFileSync('D:/tmp/wt-tblock/serveur-web.js', 'utf8');
const cap = srv.match(/const MCP_CORPS_MAX = (\d+) \* 1024;/);
const plusGrand = JSON.stringify({ jsonrpc: '2.0', id: 999999, method: 'tools/call', params: { name: 'tblock_plan_octet', arguments: { file_base64: Buffer.alloc(OCTET_MAX_AGENT, 255).toString('base64'), mime: 'image/webp', rights: 'x'.repeat(600), account: '0x' + 'f'.repeat(40) } } });
t('the /mcp body cap holds the largest allowed file call (' + plusGrand.length + ' chars)', cap && Number(cap[1]) * 1024 >= plusGrand.length && /brutM\.length > MCP_CORPS_MAX/.test(srv), cap && cap[1]);
let r = await planOctet(base, { rpc: stub() });
t('plan: one inscribeFile call to the pinned FI, value 0', r.etat === 'PRET' && r.calls.length === 1 && r.calls[0].to === INSCRIPTION_FI && r.calls[0].data.startsWith('0x7fcf7628') && r.calls[0].value === '0x0', JSON.stringify(r).slice(0, 300));
t('plan: the hash is the file keccak, and the next step names it', r.hash === H && r.suite.includes(H));
t('wrong type for the bytes refused', (await planOctet({ ...base, mime: 'audio/webm' }, { rpc: stub() })).etat === 'REFUSE');
t('svg refused', (await planOctet({ ...base, mime: 'image/svg+xml' }, { rpc: stub() })).etat === 'REFUSE');
t('no rights refused', (await planOctet({ ...base, rights: '  ' }, { rpc: stub() })).etat === 'REFUSE');
t('over 49,150 bytes refused', (await planOctet({ ...base, file_base64: Buffer.concat([webp, Buffer.alloc(49151 - webp.length)]).toString('base64') }, { rpc: stub() })).etat === 'REFUSE');
t('smart-contract wallet refused', (await planOctet(base, { rpc: stub({ code: '0x363d3d373d3d' }) })).etat === 'REFUSE');
t('unread wallet = NON_MESURE, not refused or ready', (await planOctet(base, { rpc: stub({ code: null }) })).etat === 'NON_MESURE');
t('not pinned = refused', (await planOctet(base, { rpc: stub(), fi: null })).etat === 'REFUSE');
const w = (h) => String(h).replace(/^0x/, '').padStart(64, '0');
const insc = '0x' + w(EOA) + w('0x1') + w('0x' + webp.length.toString(16)) + w(H) + w('0x0'.repeat(1)) + w('0x0') + w('0x0') + w('0x100') + w('0x140');
r = await planOctet(base, { rpc: stub({ idOf: '0x' + w('0x3'), insc }) });
t('already inscribed by this wallet: PRET, nothing to sign', r.etat === 'PRET' && r.deja === true && r.calls.length === 0, JSON.stringify(r).slice(0, 200));
const inscAutre = '0x' + w('0x' + '9'.repeat(40)) + insc.slice(66);
t('lienDeCompte refuses an inscription by another wallet', (await lienDeCompte({ fi: INSCRIPTION_FI, compte: EOA, hash: H, appeler: (c) => stub({ idOf: '0x' + w('0x3'), insc: inscAutre })('eth_call', [c]) })).ok === false);
let jeta = false; try { await lienDeCompte({ fi: INSCRIPTION_FI, compte: EOA, hash: H, appeler: async () => '0x' }); } catch (_) { jeta = true; }
t('lienDeCompte: an empty node answer throws (never read as "not inscribed")', jeta);

/* live, read-only */
const URL = 'https://mainnet.base.org';
let id = 0; const rpc = async (m, p) => { const j = await (await fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json(); if (j.error) throw new Error(j.error.message); return j.result; };
const PHIL = '0x805bceb4ded4f647161b000a82c8ae6f37f43880';   // the wallet that deployed FileInscriber (tx 0xfaf87927...), read from that receipt
r = await planOctet({ ...base, account: PHIL }, { rpc });
t('live: the plan is ready and estimated from a real EOA (nothing sent)', r.etat === 'PRET' && r.calls.length === 1 && BigInt(r.cout.gasEstimated) > 7000000n && BigInt(r.cout.gasEstimated) < 9000000n, JSON.stringify(r).slice(0, 300));
const prixUsd = async () => 3000;
const n = await planNaissance({ nom: 'Octet Test', symbole: 'OCT', compte: PHIL, sel: 'test-mcp-octet', lienFichier: { fi: INSCRIPTION_FI, hash: H } }, { rpc, prixUsd, chaine: 8453, soldeSuppose: 10n ** 17n });
const create = (n.aSigner || []).find((c) => c.role === 'create');
t('birth plan carries the link (updateExtraMetadata in createPaid)', create && create.data.includes('b2851ef5'), JSON.stringify(n).slice(0, 300));
t('birth plan with the link simulates whole', n.etat === 'PRET', n.etat + ' ' + (n.pourquoi || (n.simulation && n.simulation.pourquoi)));
const n0 = await planNaissance({ nom: 'Octet Test', symbole: 'OCT', compte: PHIL, sel: 'test-mcp-octet' }, { rpc, prixUsd, chaine: 8453, soldeSuppose: 10n ** 17n });
const c0 = (n0.aSigner || []).find((c) => c.role === 'create');
t('without the link: no extra call, same block address', c0 && !c0.data.includes('b2851ef5') && n0.block && n.block && JSON.stringify(n0.block.adresse || n0.block) === JSON.stringify(n.block.adresse || n.block));
console.log(`mcp-octet: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
