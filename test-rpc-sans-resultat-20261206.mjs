/* test-rpc-sans-resultat-20261206.mjs -- game881. rpcServeurBrut (serveur-web.js) returned `undefined` when a node answered with neither
 *   `result` nor `error`; callers read it as a value (Spore ledger head NaN -> toBlock 0xNaN, game880; BigInt(undefined), game874).
 *   The function's own source is run here on two fake nodes: the first answers {} , the second a real result.
 *   RED on HEAD's serveur-web.js (passed as argv[2]). DOES NOT PROVE: which real node answers that way, or how often. */
import { readFileSync } from 'node:fs';
import { classeEnvoi } from './repli-logs.js';
import { simRefusee } from './simulation-lue.js';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + d : '')); } };
function fabrique(fichier, reponses) {
  const src = readFileSync(fichier, 'utf8').replace(/\r\n/g, '\n'), i = src.indexOf('async function rpcServeurBrut('), j = i < 0 ? -1 : i + src.slice(i).search(/\r?\n\}\r?\n/); /* CRLF-safe */
  if (i < 0 || j <= i) throw new Error('rpcServeurBrut not found in ' + fichier);
  const envoyes = [], comptes = [];
  const fetch = async (url) => { envoyes.push(url); const b = reponses[url]; return { status: 200, json: async () => (typeof b === 'function' ? b() : b) }; };
  const f = new Function('fetch', 'compterAppel', 'hotesLecteurGeneral', 'SANTE_LOGS', 'REPLIS_LOGS_SERVEUR', 'SANTE_RPC', 'libelleNoeud', 'compterEnvoi', 'classeEnvoi', 'simRefusee', 'setTimeout',
    'let rpcTour = 0, rpcId = 0;\n' + src.slice(i, j + 2) + '\nreturn rpcServeurBrut;')(
    fetch, () => {}, () => ['https://a.example', 'https://b.example'], null, [], { ordonner: (l) => l }, (u) => u, (u, c) => comptes.push([u, c]), classeEnvoi, simRefusee,
    (fn) => fn() /* no real pause in the test */);
  return { f, envoyes, comptes };
}
const R = { 'https://a.example': {}, 'https://b.example': { jsonrpc: '2.0', id: 1, result: '0x3fc757b' } };
const ancien = process.argv[2];
if (ancien) {
  const o = fabrique(ancien, R);
  const v = await o.f('eth_blockNumber', []);
  t('W RED on the old reader: node A answers {} -> it returned undefined, B never asked', v === undefined && o.envoyes.length === 1, JSON.stringify({ v, n: o.envoyes }));
}
const x = fabrique('./serveur-web.js', R);
const v = await x.f('eth_blockNumber', []);
t('S1 node A answers {} -> the next host is asked, its result returned', v === '0x3fc757b' && x.envoyes.join() === 'https://a.example,https://b.example', JSON.stringify({ v, n: x.envoyes }));
t('S2 the empty answer is counted as an error for A', x.comptes[0][0] === 'https://a.example' && x.comptes[0][1] === 'erreur', JSON.stringify(x.comptes));
const y = fabrique('./serveur-web.js', { 'https://a.example': { jsonrpc: '2.0', id: 1, result: null }, 'https://b.example': { result: '0x1' } });
t('S3 result: null is an answer (a tx not mined yet) and is returned as null, no second host', (await y.f('eth_getTransactionReceipt', ['0x' + '1'.repeat(64)])) === null && y.envoyes.length === 1);
const z = fabrique('./serveur-web.js', { 'https://a.example': {}, 'https://b.example': {} });
let e = null; try { await z.f('eth_blockNumber', []); } catch (x2) { e = x2.message; }
t('S4 every host answers {}: it THROWS "no result" (never undefined)', /no result/.test(e || ''), e);
const r = fabrique('./serveur-web.js', { 'https://a.example': { error: { code: 3, message: 'execution reverted', data: '0x12345678' } }, 'https://b.example': { result: '0x1' } });
let e2 = null; try { await r.f('eth_call', [{ to: '0x1' }, 'latest']); } catch (x3) { e2 = x3; }
t('S5 a revert is thrown at once, with its data: ONE send (it was every host, 3 s, before game881)', e2 && /reverted/.test(e2.message) && e2.data === '0x12345678' && r.envoyes.length === 1, JSON.stringify({ m: e2 && e2.message, n: r.envoyes.length }));
if (ancien) {
  const o = fabrique(ancien, { 'https://a.example': { error: { code: 3, message: 'execution reverted', data: '0x12345678' } }, 'https://b.example': { result: '0x1' } });
  let v2 = 'thrown'; try { v2 = await o.f('eth_call', [{ to: '0x1' }, 'latest']); } catch (_) { /* */ }
  t('W2 RED on the old reader: the revert on A went on to B (2 sends; B\'s answer returned as if A had not refused)', o.envoyes.length === 2 && v2 === '0x1', JSON.stringify({ v2, n: o.envoyes.length }));
}
const p = fabrique('./serveur-web.js', { 'https://a.example': { error: { code: -32000, message: 'missing trie node abc (path )' } }, 'https://b.example': { result: '0x2a' } });
t('S6 another node error (a pruned node) still goes on to the next host, as before', (await p.f('eth_call', [{ to: '0x1' }, 'latest'])) === '0x2a' && p.envoyes.length === 2);
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
