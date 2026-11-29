/* test-agent-heartbeat-20261122.mjs — agent-heartbeat.js (the text an agent's page signs for the Spore Block dashboard), in node.
 * CHECKS: (1) the shared contract's golden vector, byte for byte: text -> digest -> signature -> recovered address; the digest equals the
 *   server's own (tblock-hold.js digestEip191); (2) 50 keys x payloads with non-ASCII reasons: the signature recovers to the agent with
 *   the server's verifier (signeur-secp256k1.js recupererAdresse), s is low, v is 27 or 28, and a changed text no longer recovers to it;
 *   (3) the payload: exact key order, last 12 decisions / 12 trades oldest first, why cut at 200, and NOTHING else from the log — no
 *   key, no owner, no balance, no symbol; (4) sendHeartbeat never throws.
 * `node test-agent-heartbeat-20261122.mjs <path to another agent-heartbeat.js>` runs this bench on a mutant.
 * DOES NOT PROVE: the server route (the server builder's test), a browser, the page that calls it (test-agent-page). */
import './noble-node-resolve.mjs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { digestEip191 } from './tblock-hold.js';
import { recupererAdresse, adresseDe, N } from './signeur-secp256k1.js';
import { hexOf } from './fly-tx.js';
const ICI = dirname(fileURLToPath(import.meta.url));
const cible = process.argv[2] ? resolve(process.argv[2]) : join(ICI, 'agent-heartbeat.js');
const H = await import(pathToFileURL(cible).href);

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');
const h64 = (i) => '0x' + BigInt(i).toString(16).padStart(64, '0');

/* (1) the golden vector of the shared contract (computed 2026-11-22; the server side pins the same) */
const G = {
  key: '0x0000000000000000000000000000000000000000000000000000000000000001', agent: '0x7e5f4552091a69125d5dfcb7b8c2659029395bdf',
  payload: '{"v":1,"agent":"0x7e5f4552091a69125d5dfcb7b8c2659029395bdf","block":"0x1111111111111111111111111111111111111111","status":"running","at":1795348800000,"baseUsd":3,"tradesToday":1,"decisions":[{"tick":498708,"at":1795348790000,"action":"buy","token":"0x2222222222222222222222222222222222222222","why":"buys NVDAc (up 1.2 % this hour)","outcome":"traded","tx":"0x3333333333333333333333333333333333333333333333333333333333333333"}],"trades":[{"tx":"0x3333333333333333333333333333333333333333333333333333333333333333","at":1795348790000,"side":"buy","token":"0x2222222222222222222222222222222222222222"}]}',
  digest: '0x77ed3418675827d903cb8ab4331645ca890aa8f2ded139e54b95b67772544dd3',
  signature: '0x96ae06286065632cc84873accd90cbed5a828f2423732a289b5c10d76ea9480f77e06bb6e51912cb6b6c92b5436faaa5d83f3b622e25a2db0e736d6bea376a131b',
};
t('(1) the prefix and the caps are the contract\'s', H.HEARTBEAT_PREFIX === 'TokenizedBlock agent heartbeat v1 (Base 8453)\n' && H.HEARTBEAT_MAX.decisions === 12 && H.HEARTBEAT_MAX.trades === 12 && H.HEARTBEAT_MAX.why === 200 && H.heartbeatText('x') === H.HEARTBEAT_PREFIX + 'x');
const logG = { decisions: [{ tick: 498708, at: 1795348790000, action: 'buy', token: '0x2222222222222222222222222222222222222222', sym: 'NVDAc', why: 'buys NVDAc (up 1.2 % this hour)', outcome: 'traded', tx: h64('0x' + '3'.repeat(64)) }],
  trades: [{ tx: h64('0x' + '3'.repeat(64)), at: 1795348790000, tick: 498708, side: 'buy', token: '0x2222222222222222222222222222222222222222', sym: 'NVDAc', usdc: 1 }], events: [{ at: 1, kind: 'started', text: 'x', tx: null }] };
const pG = H.buildPayload({ agent: G.agent, block: '0x1111111111111111111111111111111111111111', status: 'running', at: 1795348800000, baseUsd: 3, tradesToday: 1, log: logG });
t('(1) buildPayload gives the golden payload, character for character (601)', pG === G.payload && G.payload.length === 601, pG);
t('(1) the golden digest, and it is the server\'s own digestEip191 of the same text', hexOf(H.heartbeatDigest(G.payload)) === G.digest && digestEip191(H.heartbeatText(G.payload)) === G.digest, hexOf(H.heartbeatDigest(G.payload)));
t('(1) the golden signature, byte for byte', H.signHeartbeat(G.payload, G.key) === G.signature, H.signHeartbeat(G.payload, G.key));
t('(1) the golden signature recovers to the agent (the server\'s verifier)', recupererAdresse(G.digest, G.signature).toLowerCase() === G.agent && adresseDe(G.key).toLowerCase() === G.agent);

/* (2) 50 keys, reasons with non-ASCII text (the dash of agent-bloc.js, accents, an emoji: UTF-8 length differs from the string length) */
{
  const RAISONS = ['its brain decided "lends its idle cash" — played in ghost mode', 'takes its gain (+3.5 %) — NVDAc', 'réduit sa position · café', 'holds 📈 and waits', 'cuts its loss (-3.2 %) … back to USDC'];
  let bons = 0, sHaut = 0, vFaux = 0, altere = 0, multi = 0;
  for (let i = 1; i <= 50; i++) {
    const key = h64(BigInt(i) * 0x9e3779b97f4a7c15n + 0xa11cen), agent = adresseDe(key).toLowerCase();
    const why = RAISONS[i % RAISONS.length] + ' #' + i;
    if (new TextEncoder().encode(why).length !== why.length) multi++;
    const p = H.buildPayload({ agent, block: adr(0x1000 + i), status: i % 3 ? 'running' : 'stopped', at: 1795348800000 + i * 60000, baseUsd: i % 4 ? i / 3 : null, tradesToday: i % 5,
      log: { decisions: [{ tick: 498708 + i, at: 1795348790000 + i, action: 'sell', token: adr(0x2000 + i), why, outcome: 'no order', tx: null }], trades: [] } });
    const sig = H.signHeartbeat(p, key), d = digestEip191(H.heartbeatText(p));
    if (/^0x[0-9a-f]{130}$/.test(sig) && recupererAdresse(d, sig).toLowerCase() === agent) bons++;
    if (BigInt('0x' + sig.slice(66, 130)) > N / 2n) sHaut++;
    if (!['1b', '1c'].includes(sig.slice(130))) vFaux++;
    let autre = null; try { autre = recupererAdresse(digestEip191(H.heartbeatText(p.replace('"status":"', '"status":"x'))), sig).toLowerCase(); } catch (_) { autre = 'refused'; }
    if (autre !== agent) altere++;
  }
  t('(2) 50/50 signatures recover to their agent through the server\'s verifier (' + multi + ' payloads hold multi-byte text)', bons === 50 && multi === 50, bons + '/50');
  t('(2) s is low and v is 1b or 1c, 50/50', sHaut === 0 && vFaux === 0);
  t('(2) one character changed in the text: the signature no longer names the agent, 50/50', altere === 50, altere + '/50');
}
/* (3) the payload */
{
  const dec = (k) => ({ tick: 1000 + k, at: 5000 + k, action: 'hold', token: null, sym: 'SYM' + k, why: 'w' + k, outcome: 'no order', tx: null, key: 'SECRETKEY' + k, owner: adr(0xfeed) });
  const tr = (k) => ({ tx: h64(700 + k), at: 6000 + k, tick: 1, side: 'sell', token: adr(0x31), sym: 'ZZZc', usdc: 12.5, owner: adr(0xfeed) });
  const log = { v: 1, agent: adr(0xa1), key: 'SECRETKEYTOP', owner: adr(0xfeed), decisions: Array.from({ length: 30 }, (_, k) => dec(k)), trades: Array.from({ length: 30 }, (_, k) => tr(k)), events: [{ at: 1, kind: 'funded', text: 'funded by ' + adr(0xfeed), tx: null }] };
  log.decisions[29].why = 'é'.repeat(500);
  const p = H.buildPayload({ agent: adr(0xa1).toUpperCase().replace('0X', '0x'), block: adr(0xb1), status: 'anything else', at: 1795348800123.7, baseUsd: -4, tradesToday: 2.5, log, key: 'SECRETKEYARG', owner: adr(0xfeed) });
  const o = JSON.parse(p);
  t('(3) the keys, in the contract\'s order', Object.keys(o).join() === 'v,agent,block,status,at,baseUsd,tradesToday,decisions,trades' && Object.keys(o.decisions[0]).join() === 'tick,at,action,token,why,outcome,tx' && Object.keys(o.trades[0]).join() === 'tx,at,side,token', Object.keys(o).join());
  t('(3) the last 12 decisions and the last 12 trades, oldest first', o.decisions.length === 12 && o.decisions[0].tick === 1018 && o.decisions[11].tick === 1029 && o.trades.length === 12 && o.trades[0].tx === h64(718) && o.trades[11].tx === h64(729));
  t('(3) a why is cut at 200 characters', o.decisions[11].why.length === 200);
  t('(3) lowercase addresses; a status that is not "running" is "stopped"; a whole-ms time; no base under 0; no fractional trade count', o.agent === adr(0xa1) && o.status === 'stopped' && o.at === 1795348800123 && o.baseUsd === null && o.tradesToday === 0);
  t('(3) no key, no owner, no funding wallet, no symbol, no amount, no event: only the contract\'s fields leave the browser',
    !/key/i.test(p) && !/owner/.test(p) && !p.includes(adr(0xfeed)) && !/SYM|ZZZc|12\.5|funded/.test(p), p.slice(0, 200));
  const vide = JSON.parse(H.buildPayload({ agent: adr(1), block: adr(2), status: 'running', at: 5, baseUsd: null, tradesToday: 0, log: null }));
  t('(3) no log: empty lists, still a valid text', Array.isArray(vide.decisions) && vide.decisions.length === 0 && vide.trades.length === 0 && vide.status === 'running');
}
/* (4) sendHeartbeat */
{
  let vu = null;
  const r1 = await H.sendHeartbeat('P', '0xS', async (u, o) => { vu = { u, o }; return { json: async () => ({ ok: true, listed: false }) }; });
  t('(4) it POSTs { payload, signature } as JSON to /api/agents/heartbeat and returns the server\'s answer', r1.ok === true && vu.u === '/api/agents/heartbeat' && vu.o.method === 'POST' && vu.o.body === JSON.stringify({ payload: 'P', signature: '0xS' }) && /json/.test(vu.o.headers['content-type']));
  let jete = false, r2 = null, r3 = null;
  try { r2 = await H.sendHeartbeat('P', '0xS', async () => { throw new TypeError('Failed to fetch'); }); r3 = await H.sendHeartbeat('P', '0xS', async () => ({ json: async () => { throw new SyntaxError('Unexpected token <'); } })); } catch (_) { jete = true; }
  t('(4) a failing fetch or an HTML error page: { ok:false }, never a throw', !jete && r2 && r2.ok === false && typeof r2.why === 'string' && r2.network === true && r3 && r3.ok === false);
  const r4 = await H.sendHeartbeat('P', '0xS', async () => ({ json: async () => ({ ok: false, why: 'registry full' }) }));
  t('(4) a refusal from the server is returned as it is (not marked as a network failure)', r4.ok === false && r4.why === 'registry full' && !r4.network);
}
/* the key is used on ONE line of the module: the signature */
{
  const src = readFileSync(cible, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const lignes = src.split('\n').filter((l) => /keyHex/.test(l));
  t('the key touches one function only (signHeartbeat) and no line that sends', lignes.length === 2 && lignes.every((l) => !/fetch|JSON\.stringify/.test(l)) && /export function signHeartbeat\(payload, keyHex\)/.test(src), lignes.join(' | '));
}
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
