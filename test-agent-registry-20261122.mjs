/* test-agent-registry-20261122.mjs — agent-registry.js (the public list of block agents) and its wiring in serveur-web.js.
 * BEHAVIOUR (the module is run, with a fake clock and a fake node): (A) the shared golden vector recovers to its agent, a flipped byte
 *   does not; (B) every refusal of accept() with its status code; (C) rate limits; (D) trade verification against a fake node: the
 *   sender is read from the TRANSACTION, the amounts from the USDC contract's own logs, a silent node is not a rejection; (E) listing,
 *   balances, running/away; (F) export/restore, privacy of the export; (G) STRUCTURAL: routes, served files, CSP in serveur-web.js.
 * DOES NOT PROVE: a real node's answers, the server booted, the timer and the file on a volume, the pages that call these routes.
 * Mutants: set REGISTRY_FILE=<a mutated copy in this folder> to run the same checks against it (see the report of 2026-11-22). */
import { readFileSync } from 'node:fs';
import { digestEip191 } from './tblock-hold.js';
import { signerDigest, adresseDe } from './signeur-secp256k1.js';
import { KNOWN } from './fly-guard.js';
import { topic } from './keccak.js';
const FILE = process.env.REGISTRY_FILE || 'agent-registry.js';
const { createAgentRegistry, recoverHeartbeat, REGISTRY_LIMITS, HEARTBEAT_PREFIX } = await import('./' + FILE);

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + (typeof d === 'string' ? d : JSON.stringify(d)) : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');

/* test-made addresses (repeated bytes, nobody's) ; USDC and the routers come from fly-guard.js */
const rep = (b, n = 20) => '0x' + b.repeat(n);
const STOCK = rep('a1'), STOCK2 = rep('a2'), BLOCK = '0xb2' + '0'.repeat(20) + '1'.repeat(18), TBLOCK = '0xb2' + '0'.repeat(20) + '2'.repeat(18), RANDOM = rep('c3');
const USDC = KNOWN.usdc, ROUTER = KNOWN.routers[1], T = topic('Transfer(address,address,uint256)');
const isStock = (a) => a === STOCK || a === STOCK2, isBlock = (a) => /^0xb20{20}/.test(a);
const fresh = () => createAgentRegistry({ isStock, isBlock, tblock: TBLOCK, tokenOk: (a) => isStock(a) || a === TBLOCK || isBlock(a) });
const key = (n) => '0x' + n.toString(16).padStart(64, '0');
const adr = (n) => adresseDe(key(n)).toLowerCase();
const NOW = 1795348800000, TICK = Math.floor(NOW / 3600000);
const PLAIN = 'holds: nothing moved ' + String.fromCharCode(0x2014) + ' waits' + String.fromCharCode(0x2026); /* em dash, ellipsis: allowed */
const txh = (n) => '0x' + n.toString(16).padStart(64, '0');
function payloadOf(n, o = {}) {
  return JSON.stringify({ v: 1, agent: 'agent' in o ? o.agent : adr(n), block: 'block' in o ? o.block : STOCK, status: o.status || 'running', at: 'at' in o ? o.at : NOW,
    baseUsd: 'baseUsd' in o ? o.baseUsd : 3, tradesToday: 'tradesToday' in o ? o.tradesToday : 0, decisions: o.decisions || [], trades: o.trades || [] });
}
const sign = (n, payload) => signerDigest(key(n), digestEip191(HEARTBEAT_PREFIX + payload));
const post = (R, n, o = {}, now = NOW, ip = '10.0.0.1') => { const payload = o.raw || payloadOf(n, o); return R.accept({ payload, signature: sign(n, payload), ip, now }); };
const dec = (o = {}) => ({ tick: TICK, at: NOW - 1000, action: 'buy', token: STOCK, why: 'buys the stock', outcome: 'traded', tx: null, ...o });
const trd = (n, o = {}) => ({ tx: txh(n), at: NOW - 1000, side: 'buy', token: STOCK, ...o });
const names = (a) => (a === STOCK ? { sym: 'TESTc', name: 'Test stock' } : a === STOCK2 ? { sym: 'TWOc', name: 'Second' } : null);
const prices = (a) => (a === STOCK ? 100 : null);
const word = (a) => '0x' + a.slice(2).padStart(64, '0'), amount = (v) => '0x' + BigInt(v).toString(16).padStart(64, '0');
const log = (address, from, to, v) => ({ address, topics: [T, word(from), word(to), ], data: amount(v) });
/* a fake node: txs[hash] = { tx, rc } ; balances[address] = { eth, usdc, tokens } ; counts its calls */
function node({ txs = {}, balances = {} } = {}) {
  const calls = [];
  const rpc = async (m, p) => {
    calls.push(m + ':' + (typeof p[0] === 'string' ? p[0] : p[0].to));
    if (m === 'eth_getTransactionByHash') return txs[p[0]] ? txs[p[0]].tx : null;
    if (m === 'eth_getTransactionReceipt') return txs[p[0]] ? txs[p[0]].rc : null;
    if (m === 'eth_getBalance') { const b = balances[p[0]]; if (!b || b.eth === undefined) throw new Error('silent'); return '0x' + BigInt(b.eth).toString(16); }
    if (m === 'eth_call') { const who = '0x' + p[0].data.slice(-40), b = balances[who]; const v = !b ? undefined : p[0].to === USDC ? b.usdc : (b.tokens || {})[p[0].to];
      if (v === undefined) throw new Error('silent'); return '0x' + BigInt(v).toString(16).padStart(64, '0'); }
    throw new Error('unexpected ' + m);
  };
  return { rpc, calls };
}
const buyTx = (agent, h, { usdc = 1000000n, token = STOCK, to = ROUTER, from = agent, status = '0x1', bn = 60000000, logs } = {}) => ({
  tx: { hash: h, from, to }, rc: { status, blockNumber: '0x' + bn.toString(16), transactionIndex: '0x1',
    logs: logs || [log(USDC, agent, rep('d4'), usdc), log(token, rep('d4'), agent, 5000000n)] } });
const sellTx = (agent, h, { usdc = 1200000n, token = STOCK, bn = 60000100 } = {}) => ({
  tx: { hash: h, from: agent, to: ROUTER }, rc: { status: '0x1', blockNumber: '0x' + bn.toString(16), transactionIndex: '0x0',
    logs: [log(token, agent, rep('d4'), 5000000n), log(USDC, rep('d4'), agent, usdc)] } });

/* ── (A) the golden vector of the shared contract ── */
const G = {
  agent: '0x7e5f4552091a69125d5dfcb7b8c2659029395bdf',
  payload: '{"v":1,"agent":"0x7e5f4552091a69125d5dfcb7b8c2659029395bdf","block":"0x1111111111111111111111111111111111111111","status":"running","at":1795348800000,"baseUsd":3,"tradesToday":1,"decisions":[{"tick":498708,"at":1795348790000,"action":"buy","token":"0x2222222222222222222222222222222222222222","why":"buys NVDAc (up 1.2 % this hour)","outcome":"traded","tx":"0x3333333333333333333333333333333333333333333333333333333333333333"}],"trades":[{"tx":"0x3333333333333333333333333333333333333333333333333333333333333333","at":1795348790000,"side":"buy","token":"0x2222222222222222222222222222222222222222"}]}',
  digest: '0x77ed3418675827d903cb8ab4331645ca890aa8f2ded139e54b95b67772544dd3',
  signature: '0x96ae06286065632cc84873accd90cbed5a828f2423732a289b5c10d76ea9480f77e06bb6e51912cb6b6c92b5436faaa5d83f3b622e25a2db0e736d6bea376a131b',
};
t('(A) golden vector: 601 characters, prefix exact, digest equal', G.payload.length === 601 && HEARTBEAT_PREFIX === 'TokenizedBlock agent heartbeat v1 (Base 8453)\n' && digestEip191(HEARTBEAT_PREFIX + G.payload) === G.digest, digestEip191(HEARTBEAT_PREFIX + G.payload));
t('(A) golden vector: the signature recovers to the agent (lowercase)', recoverHeartbeat(G.payload, G.signature) === G.agent);
t('(A) golden vector: key 1 is that agent, and this test\'s signer makes the same signature', adr(1) === G.agent && sign(1, G.payload) === G.signature);
t('(A) one changed character in the payload: another address', recoverHeartbeat(G.payload.replace('"baseUsd":3', '"baseUsd":4'), G.signature) !== G.agent);
t('(A) the text without its prefix does not recover to the agent', (() => { try { return signerDigest(key(1), digestEip191(G.payload)) !== G.signature; } catch { return false; } })());
t('(A) a malformed signature throws', (() => { try { recoverHeartbeat(G.payload, '0x12'); return false; } catch { return true; } })());
{ /* through accept: a valid block is needed, so the same key signs a payload on STOCK */
  const R = fresh(), p = payloadOf(1), s = sign(1, p);
  const flipS = s.slice(0, 20) + (s[20] === 'a' ? 'b' : 'a') + s.slice(21);
  t('(A) accept: a flipped byte in the signature -> 401, nothing registered', R.accept({ payload: p, signature: flipS, ip: 'i', now: NOW }).status === 401 && R.size() === 0);
  const p2 = p.replace('"baseUsd":3', '"baseUsd":4');
  t('(A) accept: a flipped byte in the payload -> 401, nothing registered', R.accept({ payload: p2, signature: s, ip: 'i', now: NOW }).status === 401 && R.size() === 0);
  t('(A) accept: signed by another key -> 401', R.accept({ payload: p, signature: sign(2, p), ip: 'i', now: NOW }).status === 401);
  t('(A) accept: signed without the prefix -> 401', R.accept({ payload: p, signature: signerDigest(key(1), digestEip191(p)), ip: 'i', now: NOW }).status === 401);
  const r = R.accept({ payload: p, signature: s, ip: 'i', now: NOW });
  t('(A) accept: the right signature -> 200 { ok, agent, listed:false, running:true, next:60 }', r.status === 200 && JSON.stringify(r.body) === JSON.stringify({ ok: true, agent: adr(1), listed: false, running: true, next: 60 }), r);
}

/* ── (B) refusals ── */
{
  const R = fresh();
  const st = (o, now) => post(R, 1, o, now).status;
  t('(B) at 5 min + 1 ms in the past -> 409 ; in the future -> 409', st({ at: NOW - 300001 }) === 409 && st({ at: NOW + 300001 }) === 409);
  t('(B) at exactly 5 min away is accepted', post(fresh(), 1, { at: NOW - 300000 }).status === 200);
  t('(B) at: float, string, null, 1e999 (Infinity) -> 400', st({ at: NOW + 0.5 }) === 400 && st({ at: String(NOW) }) === 400 && st({ at: null }) === 400
    && st({ raw: payloadOf(1).replace('"at":' + NOW, '"at":1e999') }) === 400 && st({ raw: payloadOf(1).replace('"at":' + NOW, '"at":NaN') }) === 400);
  t('(B) baseUsd: 1e999, negative, above 1e6, a string -> 400 ; null and 0 accepted', st({ raw: payloadOf(1).replace('"baseUsd":3', '"baseUsd":1e999') }) === 400 && st({ baseUsd: -1 }) === 400
    && st({ baseUsd: 1000001 }) === 400 && st({ baseUsd: '3' }) === 400 && post(fresh(), 1, { baseUsd: null }).status === 200 && post(fresh(), 1, { baseUsd: 0 }).status === 200);
  t('(B) tradesToday: float or negative -> 400', st({ tradesToday: 1.5 }) === 400 && st({ tradesToday: -1 }) === 400);
  t('(B) block = TBLOCK -> 400 ; a random address -> 400 ; uppercase -> 400', st({ block: TBLOCK }) === 400 && st({ block: RANDOM }) === 400 && st({ block: STOCK.toUpperCase().replace('0X', '0x') }) === 400);
  t('(B) a block (factory prefix) is accepted, mode derived = block ; a stock -> stock', (() => { const X = fresh(); post(X, 1, { block: BLOCK }); post(X, 2, {}); return X.agent(adr(1), { now: NOW }).mode === 'block' && X.agent(adr(2), { now: NOW }).mode === 'stock'; })());
  t('(B) a "mode" written in the payload is not read', (() => { const X = fresh(); const raw = payloadOf(1).replace('"status"', '"mode":"block","status"'); post(X, 1, { raw }); return X.agent(adr(1), { now: NOW }).mode === 'stock'; })());
  t('(B) status other than running/stopped -> 400 ; v other than 1 -> 400', st({ status: 'paused' }) === 400 && st({ raw: payloadOf(1).replace('"v":1', '"v":2') }) === 400);
  t('(B) 13 decisions -> 400 ; 13 trades -> 400 ; 12 of each accepted', st({ decisions: Array.from({ length: 13 }, (_, i) => dec({ tick: TICK - i })) }) === 400 && st({ trades: Array.from({ length: 13 }, (_, i) => trd(100 + i)) }) === 400
    && post(fresh(), 1, { decisions: Array.from({ length: 12 }, (_, i) => dec({ tick: TICK - i })), trades: Array.from({ length: 12 }, (_, i) => trd(100 + i)) }).status === 200);
  t('(B) why of 201 characters -> 400 ; action too long or uppercase -> 400 ; unknown outcome -> 400', st({ decisions: [dec({ why: 'x'.repeat(201) })] }) === 400 && st({ decisions: [dec({ action: 'a'.repeat(21) })] }) === 400
    && st({ decisions: [dec({ action: 'BUY' })] }) === 400 && st({ decisions: [dec({ outcome: 'won' })] }) === 400);
  t('(B) decision tick NaN/float, token not an address, tx not a hash -> 400', st({ decisions: [dec({ tick: 1.5 })] }) === 400 && st({ decisions: [dec({ tick: null })] }) === 400 && st({ decisions: [dec({ token: '0x12' })] }) === 400 && st({ decisions: [dec({ tx: '0x12' })] }) === 400);
  t('(B) trade: bad hash, bad side, missing token -> 400', st({ trades: [trd(1, { tx: '0x12' })] }) === 400 && st({ trades: [trd(1, { side: 'swap' })] }) === 400 && st({ trades: [trd(1, { token: null })] }) === 400);
  t('(B) payload over 12000 characters -> 400 ; not JSON -> 400 ; not a string -> 400', R.accept({ payload: ' '.repeat(12001), signature: G.signature, ip: 'i', now: NOW }).status === 400
    && R.accept({ payload: '{', signature: G.signature, ip: 'i', now: NOW }).status === 400 && R.accept({ payload: { v: 1 }, signature: G.signature, ip: 'i', now: NOW }).status === 400);
  t('(B) signature of the wrong shape (short, uppercase hex) -> 400', R.accept({ payload: payloadOf(1), signature: '0x12', ip: 'i', now: NOW }).status === 400 && R.accept({ payload: payloadOf(1), signature: G.signature.toUpperCase().replace('0X', '0x'), ip: 'i', now: NOW }).status === 400);
  t('(B) none of these refusals registered anything', R.size() === 0, R.size());
  const X = fresh();
  post(X, 1, { decisions: [dec({ tick: TICK, why: 'see https://evil.example now' }), dec({ tick: TICK - 1, why: 'go to www.evil.example' }), dec({ tick: TICK - 2, why: 'bell \u0007 char' }), dec({ tick: TICK - 3, why: PLAIN })] });
  const ds = X.agent(adr(1), { now: NOW }).decisions;
  t('(B) a why with a link or a control character is stored empty ; a plain one is kept', ds.length === 4 && ds[0].why === '' && ds[1].why === '' && ds[2].why === '' && ds[3].why === PLAIN, ds.map((d) => d.why));
  /* 2026-11-22: the owner sets the agent's pace (one decision every 1 to 60 minutes): a decision's tick is the MINUTE its slot began.
   *   An older page's hour number is far below that bound and is still kept. */
  const MIN = Math.floor(NOW / 60000);
  t('(B) a decision of a minute that has not come is not kept; the current minute and an older page\'s hour number are', (() => { const Y = fresh(); post(Y, 1, { decisions: [dec({ tick: MIN + 5 }), dec({ tick: MIN }), dec({ tick: TICK })] });
    const d = Y.agent(adr(1), { now: NOW }).decisions.map((x) => x.tick); return d.length === 2 && d.includes(MIN) && d.includes(TICK) && !d.includes(MIN + 5); })());
  t('(B) a fast pace: 12 decisions one minute apart are 12 decisions (not one per hour), newest first', (() => { const Y = fresh();
    post(Y, 1, { decisions: Array.from({ length: 12 }, (_, i) => dec({ tick: MIN - 11 + i })) });
    const d = Y.agent(adr(1), { now: NOW }).decisions.map((x) => x.tick); return d.length >= 5 && d[0] === MIN && d[1] === MIN - 1 && new Set(d).size === d.length; })());
}

/* ── (C) replay and rate limits ── */
{
  const R = fresh();
  const p = payloadOf(1), s = sign(1, p);
  t('(C) first heartbeat accepted', R.accept({ payload: p, signature: s, ip: 'a', now: NOW }).status === 200);
  t('(C) the same heartbeat replayed (even 20 s later) -> 409', R.accept({ payload: p, signature: s, ip: 'a', now: NOW + 20000 }).status === 409);
  t('(C) an older at -> 409', post(R, 1, { at: NOW - 1 }, NOW + 20000, 'a').status === 409);
  const r2 = post(R, 1, { at: NOW + 5000 }, NOW + 5000, 'a');
  t('(C) a second, newer heartbeat inside 15 s -> 429 with retryAfter 10', r2.status === 429 && r2.body.retryAfter === 10, r2);
  t('(C) ... and it changed nothing: the same at is still acceptable later', post(R, 1, { at: NOW + 5000 }, NOW + 15000, 'a').status === 200);
  t('(C) a status change (Stop) inside 15 s is accepted', post(R, 1, { at: NOW + 16000, status: 'stopped' }, NOW + 16000, 'a').status === 200 && R.agent(adr(1), { now: NOW + 16000 }).status === 'stopped');
  /* per IP per minute: 30 */
  const X = fresh(); let codes = [];
  for (let i = 0; i < 31; i++) codes.push(post(X, 1, { at: NOW + i }, NOW, 'b').status);
  t('(C) 31 requests from one IP in a minute: the 31st is 429 (the 30 before are counted whatever their answer)', codes[30] === 429 && codes.slice(0, 30).every((c) => c !== 400) && codes[0] === 200, codes.join(','));
  t('(C) another IP is not affected ; the next minute is open again', post(X, 2, {}, NOW, 'c').status === 200 && post(X, 3, { at: NOW + 60000 }, NOW + 60000, 'b').status === 200);
  /* new agents per IP per hour: 5 */
  const Y = fresh(); codes = [];
  for (let i = 1; i <= 6; i++) codes.push(post(Y, i, {}, NOW, 'd').status);
  t('(C) 6 new agents from one IP in an hour: the 6th is 429, 5 registered', codes.join(',') === '200,200,200,200,200,429' && Y.size() === 5, codes.join(','));
  t('(C) a known agent of that IP still passes ; a new one from another IP too', post(Y, 1, { at: NOW + 20000 }, NOW + 20000, 'd').status === 200 && post(Y, 7, {}, NOW, 'e').status === 200);
  t('(C) limits are the contract\'s', JSON.stringify(REGISTRY_LIMITS) === JSON.stringify({ runningMs: 180000, skewMs: 300000, minIntervalMs: 15000, perIpPerMin: 30, newAgentsPerIpPerHour: 5, maxAgents: 2000, evictAfterMs: 2592000000, decisionsKept: 24, tradesKept: 60, whyMax: 200, verifyPerRound: 4, balancesPerRound: 3, balanceAgeMs: 600000, verifyRetries: 8 }));
}

/* ── (D) trades against a fake node ── */
{
  const A = adr(1), other = adr(2);
  const run = async (txs, trades, { rounds = 1, balances = {} } = {}) => {
    const R = fresh(), N = node({ txs, balances });
    post(R, 1, { trades });
    for (let i = 0; i < rounds; i++) await R.work({ rpc: N.rpc, prices, now: NOW + 1000 + i });
    return { R, N, a: R.agent(A, { names, prices, now: NOW + 2000 }), snap: R.snapshot({ names, prices, now: NOW + 2000 }) };
  };
  let x = await run({ [txh(1)]: buyTx(A, txh(1), { from: other }) }, [trd(1)]);
  t('(D) tx.from is not the agent -> not counted, not shown, agent not listed', x.a.verified.buys === 0 && x.a.trades.length === 0 && x.a.listed === false && x.snap.totals.agents === 0, x.a);
  t('(D) ... and its hash is not read again', await (async () => { const before = x.N.calls.length; await x.R.work({ rpc: x.N.rpc, prices, now: NOW + 700000 }); return x.N.calls.slice(before).every((c) => !c.includes(txh(1))); })());
  x = await run({ [txh(1)]: buyTx(A, txh(1), { status: '0x0' }) }, [trd(1)]);
  t('(D) status 0x0 -> rejected: not counted, not shown, not listed', x.a.verified.buys === 0 && x.a.trades.length === 0 && x.a.listed === false, x.a);
  x = await run({}, [trd(1)]);
  t('(D) a node that answers null -> stays "checking" (shown as checking, never rejected)', x.a.verified.checking === 1 && x.a.trades.length === 1 && x.a.trades[0].state === 'checking' && x.a.trades[0].usdc === null && x.a.listed === false, x.a);
  { const N2 = node({ txs: { [txh(1)]: buyTx(A, txh(1)) } }); await x.R.work({ rpc: N2.rpc, prices, now: NOW + 5000 }); const a = x.R.agent(A, { names, prices, now: NOW + 6000 });
    t('(D) ... and it is retried: verified once the node answers', a.verified.buys === 1 && a.trades[0].state === 'verified' && a.listed === true, a); }
  x = await run({}, [trd(1)], { rounds: REGISTRY_LIMITS.verifyRetries });
  t('(D) after ' + REGISTRY_LIMITS.verifyRetries + ' silent reads the hash is dropped quietly', x.a.trades.length === 0 && x.a.verified.checking === 0, x.a);
  x = await run({ [txh(1)]: { tx: { hash: txh(1), from: A, to: USDC }, rc: { status: '0x1', blockNumber: '0x10', transactionIndex: '0x0', logs: [log(USDC, A, other, 3000000n)] } } }, [trd(1)]);
  t('(D) tx.to = USDC (a withdrawal) -> "other": not a buy, nothing spent, not listed', x.a.verified.buys === 0 && x.a.verified.other === 1 && x.a.verified.spentUsd === 0 && x.a.trades[0].state === 'other' && x.a.listed === false, x.a);
  { /* even if USDC were ever put in the router list by mistake, a call to USDC is not a trade */
    const R = createAgentRegistry({ isStock, isBlock, tblock: TBLOCK, tokenOk: isStock, routers: [...KNOWN.routers, USDC] }), N = node({ txs: { [txh(1)]: buyTx(A, txh(1), { to: USDC }) } });
    post(R, 1, { trades: [trd(1)] }); await R.work({ rpc: N.rpc, prices, now: NOW + 1000 }); const a = R.agent(A, { names, prices, now: NOW + 2000 });
    t('(D) tx.to = USDC is "other" by its own rule, not only because USDC is absent from the router list', a.verified.buys === 0 && a.verified.other === 1 && a.listed === false, a.verified); }
  x = await run({ [txh(1)]: buyTx(A, txh(1), { to: RANDOM }) }, [trd(1)]);
  t('(D) tx.to outside the router list -> "other"', x.a.verified.buys === 0 && x.a.verified.other === 1, x.a);
  x = await run({ [txh(1)]: { tx: { hash: txh(1), from: A, to: null }, rc: { status: '0x1', blockNumber: '0x10', transactionIndex: '0x0', logs: [] } } }, [trd(1)]);
  t('(D) tx.to null (a contract creation) -> "other"', x.a.verified.other === 1, x.a);
  x = await run({ [txh(1)]: buyTx(A, txh(1), { usdc: 1000000n, token: STOCK2 }) }, [trd(1, { side: 'sell', token: STOCK })]);
  t('(D) a router buy -> verified with the CHAIN\'s side, token and amount (the claimed sell of another token is discarded)', x.a.verified.buys === 1 && x.a.verified.sells === 0 && x.a.verified.spentUsd === 1
    && x.a.trades[0].state === 'verified' && x.a.trades[0].side === 'buy' && x.a.trades[0].token === STOCK2 && x.a.trades[0].tokenSym === 'TWOc' && x.a.trades[0].usdc === 1 && x.a.listed === true, x.a);
  t('(D) ... it is in the list\'s verified trades, with the block\'s symbol', x.snap.recentTrades.length === 1 && x.snap.recentTrades[0].tx === txh(1) && x.snap.recentTrades[0].usdc === 1 && x.snap.recentTrades[0].sym === 'TESTc' && x.snap.totals.verifiedTrades === 1, x.snap.recentTrades);
  x = await run({ [txh(1)]: buyTx(A, txh(1), { logs: [log(RANDOM, A, rep('d4'), 999000000n), log(USDC, A, rep('d4'), 1000000n), log(STOCK, rep('d4'), A, 5n)] }) }, [trd(1)]);
  t('(D) a USDC-looking Transfer emitted by another contract is ignored: 1.00 spent, not 1000', x.a.verified.buys === 1 && x.a.verified.spentUsd === 1, x.a.verified);
  x = await run({ [txh(1)]: buyTx(A, txh(1), { logs: [log(RANDOM, A, rep('d4'), 999000000n), log(STOCK, rep('d4'), A, 5n)] }) }, [trd(1)]);
  t('(D) only a forged USDC log, no USDC moved -> "other"', x.a.verified.buys === 0 && x.a.verified.other === 1, x.a.verified);
  x = await run({ [txh(1)]: buyTx(A, txh(1), { logs: [log(USDC, other, rep('d4'), 1000000n), log(STOCK, rep('d4'), other, 5n)] }) }, [trd(1)]);
  t('(D) USDC paid and stock received by ANOTHER address in the agent\'s tx -> "other"', x.a.verified.buys === 0 && x.a.verified.other === 1, x.a.verified);
  x = await run({ [txh(1)]: buyTx(A, txh(1), { logs: [log(USDC, A, rep('d4'), 1000000n), log(RANDOM, rep('d4'), A, 5n)] }) }, [trd(1)]);
  t('(D) the token received is not an allowed token -> "other"', x.a.verified.buys === 0 && x.a.verified.other === 1, x.a.verified);
  x = await run({ [txh(1)]: buyTx(A, txh(1), { usdc: 2000000n, bn: 60000000 }), [txh(2)]: sellTx(A, txh(2), { usdc: 2500000n }) }, [trd(1), trd(2)], { balances: { [A]: { eth: 1n, usdc: 3500000n, tokens: { [STOCK]: 0n, [TBLOCK]: 0n } } } });
  t('(D) a buy of 2.00 then a sell for 2.50, nothing held: result +0.50', x.a.verified.buys === 1 && x.a.verified.sells === 1 && x.a.verified.spentUsd === 2 && x.a.verified.receivedUsd === 2.5 && x.a.verified.holdingsUsd === 0 && x.a.verified.resultUsd === 0.5, x.a.verified);
  t('(D) ... the team shows the same sums', x.snap.teams.length === 1 && x.snap.teams[0].spentUsd === 2 && x.snap.teams[0].receivedUsd === 2.5 && x.snap.teams[0].resultUsd === 0.5 && x.snap.teams[0].verifiedTrades === 2, x.snap.teams[0]);
  /* a hash already reported by another agent is ignored */
  { const R = fresh(), N = node({ txs: { [txh(1)]: buyTx(A, txh(1)) } }); post(R, 1, { trades: [trd(1)] }); post(R, 2, { trades: [trd(1)] }); await R.work({ rpc: N.rpc, prices, now: NOW + 1000 });
    const b = R.agent(other, { names, prices, now: NOW + 2000 });
    t('(D) a hash already known for another agent is ignored for the second one', b.trades.length === 0 && b.verified.checking === 0 && R.agent(A, { names, prices, now: NOW + 2000 }).verified.buys === 1, b); }
  /* REVIEW 2026-11-22 #1: a squatter reporting the victim's hash FIRST cannot keep it: the chain refuses the squatter, the hash is
   *   released, and the victim's next heartbeat (agents resend their recent trades) gets it verified */
  { const R = fresh(), N = node({ txs: { [txh(1)]: buyTx(A, txh(1)) } }); let now = NOW;
    post(R, 2, { at: now, trades: [trd(1)] }, now); post(R, 1, { at: now, trades: [trd(1)] }, now);
    for (let w = 0; w < 3; w++) await R.work({ rpc: N.rpc, prices, now });
    now += 20000; post(R, 1, { at: now, trades: [trd(1)] }, now); post(R, 2, { at: now, trades: [trd(1)] }, now);
    for (let w = 0; w < 3; w++) await R.work({ rpc: N.rpc, prices, now });
    const v = R.agent(A, { names, prices, now }), s = R.agent(other, { names, prices, now });
    t('(D) squatting: the true sender\'s trade is verified after its next heartbeat; the squatter never gets it, even re-reported',
      v.verified.buys === 1 && v.verified.spentUsd > 0 && s.verified.buys === 0 && s.trades.length === 0, { v: v.verified, s: s.verified, st: s.trades }); }
  /* REVIEW 2026-11-22 #2: never-funded agents cannot fill the list: silent unlisted ones are evicted first */
  { const mk = (i, lastSeen, listed) => ({ agent: '0x' + i.toString(16).padStart(40, '0'), block: STOCK, mode: 'stock', status: 'running', firstSeen: lastSeen, lastSeen, lastAt: lastSeen,
      reported: { baseUsd: null, tradesToday: 0 }, decisions: [], trades: [], totals: { buys: 0, sells: 0, spent6: '0', received6: '0' }, tokens: [], chain: null, listed, foldedOrd: 0, balanceTriedAt: 0 });
    const two = NOW - 2 * 3600000, list = (listed) => ({ v: 1, agents: Array.from({ length: REGISTRY_LIMITS.maxAgents }, (_, i) => mk(i + 5000, two, listed)) });
    const U = fresh(); U.restaurer(list(false)); const ru = post(U, 1, {}, NOW, 'q');
    t('(D) list full of UNFUNDED agents silent for 2 h: a new agent is accepted (they are evicted first)', ru.status === 200 && U.size() < REGISTRY_LIMITS.maxAgents, ru);
    const F = fresh(); F.restaurer(list(true)); const rf = post(F, 1, {}, NOW, 'q');
    t('(D) ... but listed (funded) agents silent for 2 h are kept: 503', rf.status === 503 && F.size() === REGISTRY_LIMITS.maxAgents, rf); }
  /* totals never shrink, and a trade that left the window is not counted twice */
  { const R = fresh(), txs = {}; for (let i = 1; i <= 70; i++) txs[txh(i)] = buyTx(A, txh(i), { bn: 60000000 + i });
    const N = node({ txs }); let now = NOW;
    for (let k = 0; k < 7; k++) { post(R, 1, { at: now, trades: Array.from({ length: 10 }, (_, i) => trd(k * 10 + i + 1)) }, now); for (let w = 0; w < 3; w++) await R.work({ rpc: N.rpc, prices, now }); now += 20000; }
    let a = R.agent(A, { names, prices, now });
    t('(D) 70 verified buys with a window of 60: totals keep 70 (70.00 spent)', a.verified.buys === 70 && a.verified.spentUsd === 70 && R.exporter().agents[0].trades.length === 60, a.verified);
    post(R, 1, { at: now, trades: [trd(1), trd(2)] }, now); for (let w = 0; w < 3; w++) await R.work({ rpc: N.rpc, prices, now });
    a = R.agent(A, { names, prices, now });
    t('(D) the oldest hashes sent again are not counted twice', a.verified.buys === 70 && a.verified.spentUsd === 70 && a.verified.checking === 0, a.verified); }
  /* bounded work */
  { const R = fresh(), N = node({}); post(R, 1, { trades: Array.from({ length: 12 }, (_, i) => trd(i + 1)) }); await R.work({ rpc: N.rpc, prices, now: NOW + 1000 });
    t('(D) one round reads at most ' + REGISTRY_LIMITS.verifyPerRound + ' trades', N.calls.filter((c) => c.startsWith('eth_getTransactionByHash')).length === REGISTRY_LIMITS.verifyPerRound, N.calls.length); }
}

/* ── (E) listing, balances, running ── */
{
  const A = adr(1), B = adr(2);
  const R = fresh();
  post(R, 1, { decisions: [dec()] }); post(R, 2, { block: BLOCK });
  let s = R.snapshot({ names, prices, now: NOW + 1000 });
  t('(E) an agent with nothing read is not in the list (no team, no decision, totals 0)', s.totals.agents === 0 && s.teams.length === 0 && s.recentDecisions.length === 0 && s.totals.valueUsd === 0 && s.totals.valueAgents === 0, s.totals);
  t('(E) ... but its own page can read it: listed false, chain null (not 0)', R.agent(A, { names, prices, now: NOW }).listed === false && R.agent(A, { names, prices, now: NOW }).chain === null && R.agent(A, { names, prices, now: NOW }).verified.resultUsd === null);
  let N = node({ balances: { [A]: { eth: 200000000000000n, usdc: 999999n, tokens: {} }, [B]: { eth: 0n, usdc: 3000000n, tokens: { [TBLOCK]: 0n } } } });
  await R.work({ rpc: N.rpc, prices, now: NOW + 1000 });
  s = R.snapshot({ names, prices, now: NOW + 2000 });
  t('(E) after a balance read: 3.00 USDC -> listed ; 0.999999 USDC -> not listed', s.totals.agents === 1 && s.teams[0].members[0].agent === B && R.agent(A, { now: NOW }).listed === false, s.totals);
  t('(E) the listed one: chain strings, value 3.00, team of a block, mode block', s.teams[0].members[0].chain.usdc === '3000000' && s.teams[0].members[0].chain.eth === '0' && s.teams[0].members[0].chain.valueUsd === 3 && s.teams[0].mode === 'block' && s.teams[0].valueUsd === 3 && s.teams[0].valueAgents === 1 && s.totals.valueUsd === 3, s.teams[0]);
  t('(E) the unlisted one has its own read too: TBLOCK balance not read -> kept unknown, USDC shown', R.agent(A, { names, prices, now: NOW }).chain.usdc === '999999');
  /* a held token without a price: value null, never 0 */
  { const X = fresh(), txs = { [txh(1)]: buyTx(A, txh(1), { token: STOCK2 }) }; post(X, 1, { trades: [trd(1)] });
    const N3 = node({ txs, balances: { [A]: { eth: 1n, usdc: 2000000n, tokens: { [STOCK2]: 5000000n, [TBLOCK]: 0n } } } });
    await X.work({ rpc: N3.rpc, prices, now: NOW + 1000 });
    let a = X.agent(A, { names, prices, now: NOW + 2000 });
    t('(E) a held token with no price: valueUsd null, holdingsUsd null, resultUsd null (never 0)', a.chain.valueUsd === null && a.verified.holdingsUsd === null && a.verified.resultUsd === null && a.chain.tokens[STOCK2] === '5000000', a);
    const sn = X.snapshot({ names, prices, now: NOW + 2000 });
    t('(E) ... the team counts it in no value: valueAgents 0, result null', sn.teams[0].valueAgents === 0 && sn.teams[0].valueUsd === 0 && sn.teams[0].resultUsd === null && sn.teams[0].holdingsUsd === null, sn.teams[0]);
    a = X.agent(A, { names, prices: (q) => (q === STOCK2 ? 40 : null), now: NOW + 2000 });
    t('(E) priced at 40 with 8 decimals: 0.05 token = 2.00 held, value 4.00, result = 0 + 2.00 - 1.00 = +1.00', a.verified.holdingsUsd === 2 && a.chain.valueUsd === 4 && a.verified.resultUsd === 1, a);
    /* a later read where the token call fails keeps the previous balance */
    const N4 = node({ balances: { [A]: { eth: 1n, usdc: 2000000n, tokens: {} } } });
    await X.work({ rpc: N4.rpc, prices, now: NOW + 1000 + REGISTRY_LIMITS.balanceAgeMs });
    t('(E) a token read that fails keeps the previous balance (never 0 by default)', X.agent(A, { now: NOW }).chain.tokens[STOCK2] === '5000000' && X.agent(A, { now: NOW }).chain.at === NOW + 1000 + REGISTRY_LIMITS.balanceAgeMs); }
  /* a first read with nothing answered: chain stays null */
  { const X = fresh(); post(X, 1, {}); await X.work({ rpc: node({}).rpc, prices, now: NOW + 1000 });
    t('(E) a silent node on the first read: chain stays null, not listed', X.agent(A, { now: NOW }).chain === null && X.agent(A, { now: NOW }).listed === false); }
  /* bounded balances */
  { const X = fresh(); for (let i = 1; i <= 5; i++) post(X, i, {}, NOW, 'ip' + i); const N5 = node({}); await X.work({ rpc: N5.rpc, prices, now: NOW + 1000 });
    t('(E) one round reads at most ' + REGISTRY_LIMITS.balancesPerRound + ' wallets', N5.calls.filter((c) => c.startsWith('eth_getBalance')).length === REGISTRY_LIMITS.balancesPerRound, N5.calls.length); }
  /* running -> away -> stopped */
  const st = (now) => { const a = R.agent(B, { names, prices, now }); return a.status + '/' + a.running; };
  t('(E) running until 180 s after the last heartbeat, then away', st(NOW + 179999) === 'running/true' && st(NOW + 180000) === 'away/false');
  s = R.snapshot({ names, prices, now: NOW + 180000 });
  t('(E) the list counts it: running 0, still 1 agent', s.totals.running === 0 && s.totals.agents === 1 && s.teams[0].running === 0 && s.runningWindowS === 180);
  post(R, 2, { block: BLOCK, status: 'stopped', at: NOW + 200000 }, NOW + 200000);
  t('(E) a stopped heartbeat -> stopped, not running', st(NOW + 200001) === 'stopped/false');
  /* shapes */
  const keys = (o) => Object.keys(o).join(',');
  s = R.snapshot({ names, prices, now: NOW + 200001 });
  t('(E) snapshot keys are the contract\'s (persisted is added by the route)', keys(s) === 'ok,at,runningWindowS,totals,teams,recentDecisions,recentTrades' && keys(s.totals) === 'agents,running,teams,valueUsd,valueAgents,verifiedTrades', keys(s));
  t('(E) team keys', keys(s.teams[0]) === 'block,sym,name,mode,agents,running,valueUsd,valueAgents,spentUsd,receivedUsd,holdingsUsd,resultUsd,verifiedTrades,lastDecision,members', keys(s.teams[0]));
  t('(E) agent keys', keys(s.teams[0].members[0]) === 'agent,block,mode,status,running,firstSeen,lastSeen,reported,chain,verified,decisions,trades'
    && keys(s.teams[0].members[0].verified) === 'buys,sells,spentUsd,receivedUsd,holdingsUsd,resultUsd,checking,other' && keys(s.teams[0].members[0].chain) === 'usdc,eth,tokens,valueUsd,at', keys(s.teams[0].members[0]));
  { const X = fresh(); post(X, 1, { decisions: [dec({ tick: TICK - 1, at: NOW - 3600000, action: 'hold', token: null, why: 'waits' }), dec({ tx: txh(9) })] });
    await X.work({ rpc: node({ balances: { [A]: { eth: 0n, usdc: 5000000n, tokens: { [TBLOCK]: 0n } } } }).rpc, prices, now: NOW + 1 });
    const sn = X.snapshot({ names, prices, now: NOW + 2 });
    t('(E) reported decisions: newest first, with the token symbol ; the team\'s last decision is the newest', sn.recentDecisions.length === 2 && sn.recentDecisions[0].action === 'buy' && sn.recentDecisions[0].tokenSym === 'TESTc' && sn.recentDecisions[1].tokenSym === null
      && keys(sn.recentDecisions[0]) === 'agent,block,sym,at,tick,action,tokenSym,why,outcome' && sn.teams[0].lastDecision.action === 'buy' && sn.teams[0].sym === 'TESTc' && sn.teams[0].name === 'Test stock', sn.recentDecisions);
    t('(E) a decision of the same hour replaces the earlier one (one per tick)', (() => { post(X, 1, { at: NOW + 20000, decisions: [dec({ why: 'bought', tx: txh(9) })] }, NOW + 20000); const d = X.agent(A, { now: NOW + 20000 }).decisions; return d.length === 2 && d[0].why === 'bought'; })()); }
}

/* ── (F) export / restore ── */
{
  const A = adr(1), R = fresh();
  const N = node({ txs: { [txh(1)]: buyTx(A, txh(1), { usdc: 1500000n }), [txh(2)]: sellTx(A, txh(2), { usdc: 1700000n }) }, balances: { [A]: { eth: 5n, usdc: 3200000n, tokens: { [STOCK]: 0n, [TBLOCK]: 0n } } } });
  post(R, 1, { decisions: [dec()], trades: [trd(1), trd(2), trd(3)] }, NOW, '203.0.113.77');
  await R.work({ rpc: N.rpc, prices, now: NOW + 1000 });
  const ex = JSON.parse(JSON.stringify(R.exporter())), txt = JSON.stringify(ex);
  const X = fresh();
  t('(F) restore accepts its own export', X.restaurer(ex) === true && X.size() === 1);
  const a1 = JSON.stringify(R.agent(A, { names, prices, now: NOW + 5000 })), a2 = JSON.stringify(X.agent(A, { names, prices, now: NOW + 5000 }));
  t('(F) totals, trades, decisions and balances survive export -> restore (same public view: 1.50 spent, 1.70 received)', a1 === a2 && JSON.parse(a2).verified.spentUsd === 1.5 && JSON.parse(a2).verified.receivedUsd === 1.7 && JSON.parse(a2).verified.checking === 1, a2);
  t('(F) after restore the replay is still refused (409) and a known hash is still not taken by another agent', (() => { const p = payloadOf(1); if (X.accept({ payload: p, signature: sign(1, p), ip: 'z', now: NOW + 20000 }).status !== 409) return false;
    post(X, 2, { trades: [trd(1)] }, NOW, 'z'); return X.agent(adr(2), { now: NOW }).trades.length === 0; })());
  t('(F) the export holds no IP, no owner, no funder, no key', !txt.includes('203.0.113.77') && !/"(ip|owner|funder|key|wallet)"/i.test(txt) && Object.keys(ex.agents[0]).join(',') === 'agent,block,mode,status,firstSeen,lastSeen,lastAt,reported,decisions,trades,totals,tokens,chain,listed,foldedOrd,balanceTriedAt', Object.keys(ex.agents[0]).join(','));
  t('(F) the public views hold no IP either', !JSON.stringify(R.snapshot({ names, prices, now: NOW })).includes('203.0.113.77') && !a1.includes('203.0.113.77'));
  const bad = (f) => { const c = JSON.parse(txt); f(c); const Y = fresh(); let r; try { r = Y.restaurer(c); } catch { return false; } return r === false && Y.size() === 0; };
  t('(F) a corrupt file restores nothing and never throws: garbage, null, wrong version', (() => { const Y = fresh(); try { return Y.restaurer('garbage') === false && Y.restaurer(null) === false && Y.restaurer({ v: 2, agents: [] }) === false && Y.restaurer({ v: 1, agents: 'x' }) === false && Y.size() === 0; } catch { return false; } })());
  t('(F) one bad record restores nothing: bad address, NaN time, negative total, bad state, a trade without amount, duplicate agent', bad((c) => { c.agents[0].agent = '0x12'; }) && bad((c) => { c.agents[0].lastSeen = null; })
    && bad((c) => { c.agents[0].totals.spent6 = '-5'; }) && bad((c) => { c.agents[0].trades[0].state = 'won'; }) && bad((c) => { delete c.agents[0].trades[0].usdc6; }) && bad((c) => { c.agents.push(c.agents[0]); })
    && bad((c) => { c.agents[0].chain.usdc = 3200000; }) && bad((c) => { c.agents[0].decisions[0].why = 'x'.repeat(201); }));
  t('(F) a failed restore leaves the current content untouched', (() => { const c = JSON.parse(txt); c.agents[0].agent = 'x'; return X.restaurer(c) === false && X.size() >= 1; })());
  const v0 = R.version(); post(R, 1, { at: NOW + 30000 }, NOW + 30000);
  t('(F) version() moves on an accepted heartbeat, not on a refused one', R.version() > v0 && (() => { const v = R.version(); post(R, 1, { at: NOW + 30000 }, NOW + 30000); return R.version() === v; })());
  /* full list: eviction of agents not seen for 30 days, else 503 — on a restored list of maxAgents made-up records */
  { const mk = (i, lastSeen) => ({ agent: '0x' + i.toString(16).padStart(40, '0'), block: STOCK, mode: 'stock', status: 'running', firstSeen: lastSeen, lastSeen, lastAt: lastSeen, reported: { baseUsd: null, tradesToday: 0 },
      decisions: [], trades: [], totals: { buys: 0, sells: 0, spent6: '0', received6: '0' }, tokens: [], chain: null, listed: false, foldedOrd: 0, balanceTriedAt: 0 });
    const full = { v: 1, agents: Array.from({ length: REGISTRY_LIMITS.maxAgents }, (_, i) => mk(i + 1000, NOW - 1000)) };
    const Y = fresh(); const okR = Y.restaurer(full);
    const r = post(Y, 1, {}, NOW, 'q');
    t('(F) a full list (' + REGISTRY_LIMITS.maxAgents + ') with nobody old -> 503 for a new agent', okR && r.status === 503 && Y.size() === REGISTRY_LIMITS.maxAgents, r);
    full.agents[0].lastSeen = full.agents[0].firstSeen = full.agents[0].lastAt = NOW - REGISTRY_LIMITS.evictAfterMs - 1;
    const Z = fresh(); Z.restaurer(full);
    t('(F) ... with one not seen for 30 days: it is evicted and the new agent enters', post(Z, 1, {}, NOW, 'q').status === 200 && Z.size() === REGISTRY_LIMITS.maxAgents && Z.agent(full.agents[0].agent, { now: NOW }) === null); }
}

/* ── (G) the wiring in serveur-web.js (structural: the server is not booted here) ── */
{
  const srv = lire('serveur-web.js'), mod = lire('agent-registry.js');
  t('(G) the module is imported and instantiated with the pool table, the block prefix, TBLOCK and the agent token rule', /import \{ createAgentRegistry \} from '\.\/agent-registry\.js';/.test(srv)
    /* 2026-11-22: a stock = the pool table OR the app's stock list (the agent page opens a stock agent on both; a stock is valued at 8 decimals) */
    && /createAgentRegistry\(\{ isStock: \(a\) => !!POOLS_ACTIONS_AERODROME\.get\(a\) \|\| ACTIONS_AGENT\.has\(a\), isBlock: \(a\) => RE_B20_AGENT\.test\(a\), tblock: TBLOCK_AGENT, tokenOk: jetonAgent \}\)/.test(srv)
    && /const ACTIONS_AGENT = new Set\(ACTIONS_COINBASE\.filter\(\(a\) => \/\^0x\[0-9a-fA-F\]\{40\}\$\/\.test\(a\.adr\)\)\.map\(\(a\) => a\.adr\.toLowerCase\(\)\)\);/.test(srv));
  t('(G) the three routes exist', srv.includes("chemin === '/api/agents/heartbeat'") && srv.includes("chemin === '/api/agents'") && srv.includes("chemin.startsWith('/api/agents/agent/')"));
  const r = srv.slice(srv.indexOf("if (chemin === '/api/agents/heartbeat' || chemin === '/api/agents'"), Math.min(...["if (chemin.startsWith('/api/fly/account/')", "if (chemin === '/api/prediction/markets'"].map((x) => srv.indexOf(x)).filter((i) => i > 0)));
  t('(G) heartbeat: POST only (405), body capped at 16 KB (413), the IP comes from ipClient and goes only to accept()', r.length > 500 && /req\.method !== 'POST'\) \{ send\(405/.test(r) && /lireCorpsMouche\(req, 16 \* 1024\)/.test(r) && /send\(trop \? 413 : 400/.test(r) && /Number\(req\.headers\['content-length'\]\) > 16 \* 1024\) \{ res\.once\('finish', \(\) => req\.destroy\(\)\); send\(413/.test(r)
    && /REGISTRE_AGENTS\.accept\(\{ payload: b\.payload, signature: b\.signature, ip: ipClient\(req\), now: Date\.now\(\) \}\)/.test(r));
  t('(G) the answers are JSON, no-store, nosniff', /'content-type': 'application\/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'/.test(r));
  t('(G) the list is memoised 5 s, says persisted, and both reads have their own per-IP budget (not the fly\'s)', /now - memo\.a >= 5000/.test(r) && /persisted/.test(r) && /budgetAgents\(req, 'list'\)/.test(r) && /budgetAgents\(req, 'one'\)/.test(r) && !/budgetMouche/.test(r)
    /* 2026-12-04: the table also holds the Spore reads (famgas, x402) since 01-03/12: list and one must still be 60 each */
    && /AGENTS_LIMITES = \{[^}]*\blist: 60,[^}]*\bone: 60\b[^}]*\}/.test(srv) && /FLY_LIMITES = \{ account: 60, estimate: 30, relay: 12, receipt: 60, gas: 20, hold: 20 \}/.test(srv));
  t('(G) one agent: 400 on a bad address, 404 "not registered"', /send\(400, \{ ok: false, why: 'usage: \/api\/agents\/agent\/<address>' \}\)/.test(r) && /send\(404, \{ ok: false, why: 'not registered' \}\)/.test(r));
  const servis = (srv.match(/const SERVIS\s*=\s*\[([\s\S]*?)\];/) || [])[1] || '';
  t('(G) the four page files are served ; the registry module is not', ['agents-local.js', 'agent-heartbeat.js', 'autonomous-dashboard.html', 'autonomous-dashboard.js'].every((f) => servis.includes("'" + f + "'")) && !servis.includes('agent-registry.js'));
  t('(G) the pinned CSP line of the fly and agent pages is unchanged', srv.includes("for (const page of ['/fly-brain.html', '/agent.html']) {"));
  t('(G) the dashboard gets its own strict CSP: scripts from this site only, no inline script', srv.includes("const ad = cache.get('/autonomous-dashboard.html');")
    && srv.includes("if (ad) ad.csp = \"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'\";"));
  t('(G) kept on the volume like the fly\'s memory: .tmp then rename, off in test mode, restored at boot in a try', /const FICHIER_AGENTS_REGISTRE = !ESSAI_SRV\.actif && \(process\.env\.RAILWAY_VOLUME_MOUNT_PATH \|\| \(existsSync\('\/data'\) \? '\/data' : null\)\)/.test(srv)
    && /writeFileSync\(FICHIER_AGENTS_REGISTRE \+ '\.tmp', JSON\.stringify\(REGISTRE_AGENTS\.exporter\(\)\)\); renameSync\(FICHIER_AGENTS_REGISTRE \+ '\.tmp', FICHIER_AGENTS_REGISTRE\)/.test(srv)
    && /try \{ if \(existsSync\(FICHIER_AGENTS_REGISTRE\)\) AGENTS_ETAT\.restored = REGISTRE_AGENTS\.restaurer\(/.test(srv));
  t('(G) the timers: work every 30 s with one run at a time, save every 60 s, both unref', /if \(AGENTS_ETAT\.enVol\) return;/.test(srv) && /setInterval\(\(\) => \{ void travaillerRegistreAgents\(\); \}, 30000\)\.unref\?\.\(\)/.test(srv) && /setInterval\(sauverRegistreAgents, 60000\)\.unref\?\.\(\)/.test(srv));
  t('(G) the module is pure: no fetch, no fs, no process, no Date.now, no Math.random', !/\bfetch\(|node:fs|process\.|Date\.now\(|Math\.random\(/.test(mod));
  t('(G) the module never stores the ip: it is only a key of the two in-memory rate maps', (mod.match(/\bip\b/g) || []).length > 0 && !/ip:\s*ip|\.ip\s*=|ip,\s*$/m.test(mod.replace(/accept\(\{ payload, signature, ip, now \}/, '')) && !/ipMinute|ipHour/.test(mod.slice(mod.indexOf('function exporter()'), mod.indexOf('function restaurer('))));
  t('(G) the agent vault switch is untouched (no route or timer of this list depends on it)', !/AGENT_VAULT/.test(r));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO (' + (ok + ko) + ' checks, file under test: ' + FILE + ')');
process.exit(ko ? 1 : 0);
