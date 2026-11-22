/* agent-registry.js — the public list of block agents (server side). PURE: no network, no file, no clock of its own (now is passed).
 *
 * An agent's browser signs a short text with the AGENT key (EIP-191 personal message: it cannot be replayed as a transaction and moves
 * nothing) and posts it. This module checks the signature, keeps what the agent REPORTS (status, decisions, trade hashes), and — through
 * work(), with an injected reader — what the chain SAYS: a trade counts only when its transaction was sent by the agent, succeeded, went to
 * a known router, and its receipt's USDC Transfer logs (emitted by the USDC contract itself) show the amount. A log is not a transaction:
 * the sender is read from the transaction, and a USDC-looking log emitted by another contract is ignored.
 *
 * NEVER stored: the wallet that funded the agent (it is not even sent), the visitor's IP (the rate maps live in memory only and are
 * not exported). A node that answers nothing is "checking", never "rejected".
 *
 * Deviation from the shared contract, on purpose and only more permissive: a heartbeat that CHANGES the status (running <-> stopped) is
 * accepted inside the 15 s interval, so a Stop pressed right after a decision is not lost. It stays under the per-IP budget. */
import { digestEip191 } from './tblock-hold.js';
import { recupererAdresse } from './signeur-secp256k1.js';
import { KNOWN } from './fly-guard.js';
import { topic } from './keccak.js';

export const REGISTRY_LIMITS = Object.freeze({ runningMs: 180000, skewMs: 300000, minIntervalMs: 15000, perIpPerMin: 30, newAgentsPerIpPerHour: 5,
  maxAgents: 2000, evictAfterMs: 2592000000, decisionsKept: 24, tradesKept: 60, whyMax: 200, verifyPerRound: 4, balancesPerRound: 3,
  balanceAgeMs: 600000, verifyRetries: 8 });
export const HEARTBEAT_PREFIX = 'TokenizedBlock agent heartbeat v1 (Base 8453)\n';
const PAYLOAD_MAX = 12000, HB_DECISIONS_MAX = 12, HB_TRADES_MAX = 12, TOKENS_KEPT = 12, TOKENS_READ = 6, TRADES_TODAY_MAX = 100000, BASE_USD_MAX = 1e6;
const RE_ADR = /^0x[0-9a-f]{40}$/, RE_TX = /^0x[0-9a-f]{64}$/, RE_SIG = /^0x[0-9a-f]{130}$/, RE_ACTION = /^[a-z_0-9]{1,20}$/, RE_UINT = /^[0-9]{1,78}$/;
/* printable ASCII plus the em dash, the right single quote and the ellipsis (built from code points: no non-ASCII byte in this file) */
const RE_WHY = new RegExp('^[\\x20-\\x7e' + String.fromCharCode(0x2014, 0x2019, 0x2026) + ']{0,200}$'), RE_LINK = /https?:|www\.|:\/\//i;
const OUTCOMES = Object.freeze(['traded', 'no order', 'not signed', 'failed', 'stopped']);
const STATES = Object.freeze(['checking', 'verified', 'other', 'rejected']);
const T_TRANSFER = topic('Transfer(address,address,uint256)');
const SEL_BALANCE = '0x70a08231'; /* balanceOf(address) */

/** the address that signed this heartbeat, lowercase. THROWS on a malformed signature (wrong length, high s, v outside 27/28). */
export function recoverHeartbeat(payload, signature) {
  return recupererAdresse(digestEip191(HEARTBEAT_PREFIX + payload), signature).toLowerCase();
}

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const safeInt = (x, min = 0) => Number.isSafeInteger(x) && x >= min;
const cents = (x) => Math.round(x * 100) / 100;
const usd6 = (s) => Number(BigInt(s)) / 1e6;
const cleanWhy = (w) => (RE_WHY.test(w) && !RE_LINK.test(w) ? w : '');

/* one decision of a heartbeat -> the stored shape, or null when a field has the wrong type */
function readDecision(d) {
  if (!isObj(d) || !safeInt(d.tick) || !safeInt(d.at) || typeof d.action !== 'string' || !RE_ACTION.test(d.action)) return null;
  if (!(d.token === null || (typeof d.token === 'string' && RE_ADR.test(d.token)))) return null;
  if (!(d.tx === null || (typeof d.tx === 'string' && RE_TX.test(d.tx)))) return null;
  if (typeof d.why !== 'string' || d.why.length > REGISTRY_LIMITS.whyMax || !OUTCOMES.includes(d.outcome)) return null;
  return { tick: d.tick, at: d.at, action: d.action, token: d.token, why: cleanWhy(d.why), outcome: d.outcome, tx: d.tx };
}
function readTrade(x) {
  if (!isObj(x) || typeof x.tx !== 'string' || !RE_TX.test(x.tx) || !safeInt(x.at) || (x.side !== 'buy' && x.side !== 'sell')) return null;
  if (typeof x.token !== 'string' || !RE_ADR.test(x.token)) return null;
  return { tx: x.tx, at: x.at, side: x.side, token: x.token };
}
/* a stored trade (restore): the same field rules, plus the server's own fields */
function readStoredTrade(x) {
  const b = readTrade(x);
  if (!b || !STATES.includes(x.state) || !safeInt(x.tries)) return null;
  const o = { ...b, state: x.state, tries: x.tries };
  if (x.state === 'verified') {
    if (typeof x.usdc6 !== 'string' || !RE_UINT.test(x.usdc6) || !safeInt(x.ord)) return null;
    o.usdc6 = x.usdc6; o.ord = x.ord;
  }
  return o;
}
function readStoredAgent(r) {
  if (!isObj(r) || typeof r.agent !== 'string' || !RE_ADR.test(r.agent) || typeof r.block !== 'string' || !RE_ADR.test(r.block)) return null;
  if (r.mode !== 'stock' && r.mode !== 'block') return null;
  if (r.status !== 'running' && r.status !== 'stopped') return null;
  if (!safeInt(r.firstSeen) || !safeInt(r.lastSeen) || !safeInt(r.lastAt) || r.lastSeen < r.firstSeen) return null;
  const rep = r.reported;
  if (!isObj(rep) || !(rep.baseUsd === null || (Number.isFinite(rep.baseUsd) && rep.baseUsd >= 0 && rep.baseUsd <= BASE_USD_MAX)) || !safeInt(rep.tradesToday)) return null;
  if (!Array.isArray(r.decisions) || r.decisions.length > REGISTRY_LIMITS.decisionsKept || !Array.isArray(r.trades) || r.trades.length > REGISTRY_LIMITS.tradesKept) return null;
  const decisions = r.decisions.map(readDecision), trades = r.trades.map(readStoredTrade);
  if (decisions.includes(null) || trades.includes(null)) return null;
  const t = r.totals;
  if (!isObj(t) || !safeInt(t.buys) || !safeInt(t.sells) || typeof t.spent6 !== 'string' || !RE_UINT.test(t.spent6) || typeof t.received6 !== 'string' || !RE_UINT.test(t.received6)) return null;
  if (!Array.isArray(r.tokens) || r.tokens.length > TOKENS_KEPT || !r.tokens.every((a) => typeof a === 'string' && RE_ADR.test(a))) return null;
  let chain = null;
  if (r.chain !== null) {
    const c = r.chain;
    if (!isObj(c) || typeof c.usdc !== 'string' || !RE_UINT.test(c.usdc) || typeof c.eth !== 'string' || !RE_UINT.test(c.eth) || !safeInt(c.at) || !isObj(c.tokens)) return null;
    const tk = {};
    for (const [a, v] of Object.entries(c.tokens)) { if (!RE_ADR.test(a) || typeof v !== 'string' || !RE_UINT.test(v)) return null; tk[a] = v; }
    if (Object.keys(tk).length > TOKENS_KEPT + 1) return null;
    chain = { usdc: c.usdc, eth: c.eth, tokens: tk, at: c.at };
  }
  if (typeof r.listed !== 'boolean' || !safeInt(r.foldedOrd) || !safeInt(r.balanceTriedAt)) return null;
  return { agent: r.agent, block: r.block, mode: r.mode, status: r.status, firstSeen: r.firstSeen, lastSeen: r.lastSeen, lastAt: r.lastAt,
    reported: { baseUsd: rep.baseUsd, tradesToday: rep.tradesToday }, decisions, trades,
    totals: { buys: t.buys, sells: t.sells, spent6: t.spent6, received6: t.received6 }, tokens: [...r.tokens], chain, listed: r.listed,
    foldedOrd: r.foldedOrd, balanceTriedAt: r.balanceTriedAt };
}

export function createAgentRegistry(deps = {}) {
  const isStock = typeof deps.isStock === 'function' ? deps.isStock : () => false;
  const isBlock = typeof deps.isBlock === 'function' ? deps.isBlock : () => false;
  const tokenOk = typeof deps.tokenOk === 'function' ? deps.tokenOk : () => false;
  const tblock = deps.tblock ? String(deps.tblock).toLowerCase() : null;
  const usdc = String(deps.usdc || KNOWN.usdc).toLowerCase();
  const routers = new Set((deps.routers || KNOWN.routers).map((r) => String(r).toLowerCase()));
  const L = REGISTRY_LIMITS;

  const agents = new Map();          /* agent address -> record */
  const txOwner = new Map();         /* tx hash -> agent address (a hash belongs to the first agent that reported it) */
  /* (agent|tx) pairs the chain refused (tx.from is another address): never re-checked for that agent. In memory only, capped.
   *   REVIEW 2026-11-22 #1: a refused claim RELEASES the hash, so the true sender can still report it (no squatting). */
  const refusedPairs = new Set();
  const ipMinute = { m: -1, n: new Map() }, ipHour = { h: -1, n: new Map() }; /* memory only, never exported */
  let ver = 0;

  const refuse = (status, why, extra) => ({ status, body: { ok: false, why, ...(extra || {}) } });
  const isRunning = (a, now) => a.status === 'running' && now - a.lastSeen < L.runningMs;
  const priceOf = (prices, adr) => {
    const v = typeof prices === 'function' ? prices(adr) : prices instanceof Map ? prices.get(adr) : prices && typeof prices === 'object' ? prices[adr] : null;
    return Number.isFinite(v) && v >= 0 ? v : null;
  };
  const decOf = (tok) => (isStock(tok) ? 8 : 18);

  /* what the chain read is worth: { valueUsd, holdingsUsd }, null when not read or when a held token has no price (never 0 by default) */
  function worth(a, prices) {
    if (!a.chain) return { valueUsd: null, holdingsUsd: null };
    let hold = 0;
    /* a token it bought but whose balance was never read: the holdings are unknown, not zero */
    for (const tok of a.tokens.slice(-TOKENS_READ)) if (!(tok in a.chain.tokens)) return { valueUsd: null, holdingsUsd: null };
    for (const [tok, raw] of Object.entries(a.chain.tokens)) {
      if (raw === '0') continue;
      const p = priceOf(prices, tok);
      if (p === null) return { valueUsd: null, holdingsUsd: null };
      hold += (Number(BigInt(raw)) / 10 ** decOf(tok)) * p;
    }
    return { valueUsd: usd6(a.chain.usdc) + hold, holdingsUsd: hold };
  }
  const verifiedCount = (a) => a.totals.buys + a.totals.sells;
  function relist(a, prices) {
    if (a.listed) return;
    const w = worth(a, prices);
    if ((w.valueUsd !== null && w.valueUsd >= 1) || (a.chain && BigInt(a.chain.usdc) >= 1000000n) || verifiedCount(a) >= 1) { a.listed = true; ver += 1; }
  }

  /* keep the window at tradesKept: what was never counted goes first; a verified trade is already in the totals when it leaves, and its
   * order (block, index) is remembered so the same hash sent again is not counted twice */
  function trim(a) {
    while (a.trades.length > L.tradesKept) {
      let i = a.trades.findIndex((x) => x.state === 'rejected');
      if (i < 0) i = a.trades.findIndex((x) => x.state === 'other');
      if (i < 0) {
        /* the oldest verified one (lowest block, index) leaves before a trade still to check: a new trade must get its read */
        for (let k = 0; k < a.trades.length; k++) if (a.trades[k].state === 'verified' && (i < 0 || a.trades[k].ord < a.trades[i].ord)) i = k;
        if (i >= 0) a.foldedOrd = Math.max(a.foldedOrd, a.trades[i].ord);
      }
      if (i < 0) i = 0; /* only trades still to check: the oldest reported */
      txOwner.delete(a.trades[i].tx);
      a.trades.splice(i, 1);
    }
  }
  function dropTrade(a, t) { const i = a.trades.indexOf(t); if (i >= 0) a.trades.splice(i, 1); txOwner.delete(t.tx); }

  function accept({ payload, signature, ip, now } = {}) {
    if (typeof payload !== 'string' || payload.length > PAYLOAD_MAX) return refuse(400, 'payload: a string of at most ' + PAYLOAD_MAX + ' characters is expected');
    if (typeof signature !== 'string' || !RE_SIG.test(signature)) return refuse(400, 'signature: 0x + 130 lowercase hex characters are expected');
    if (!safeInt(now)) return refuse(400, 'server time not given');
    let p;
    try { p = JSON.parse(payload); } catch { return refuse(400, 'payload: not JSON'); }
    if (!isObj(p) || p.v !== 1) return refuse(400, 'payload: v must be 1');
    if (typeof p.agent !== 'string' || !RE_ADR.test(p.agent) || typeof p.block !== 'string' || !RE_ADR.test(p.block)) return refuse(400, 'agent and block: lowercase addresses are expected');
    if (p.block === tblock || !(isStock(p.block) || isBlock(p.block))) return refuse(400, 'block: not a stock of the pool table nor a block');
    if (p.status !== 'running' && p.status !== 'stopped') return refuse(400, 'status: running or stopped');
    if (!safeInt(p.at)) return refuse(400, 'at: an integer number of milliseconds is expected');
    if (!(p.baseUsd === null || (typeof p.baseUsd === 'number' && Number.isFinite(p.baseUsd) && p.baseUsd >= 0 && p.baseUsd <= BASE_USD_MAX))) return refuse(400, 'baseUsd: null or a number between 0 and ' + BASE_USD_MAX);
    if (!safeInt(p.tradesToday) || p.tradesToday > TRADES_TODAY_MAX) return refuse(400, 'tradesToday: a small integer is expected');
    if (!Array.isArray(p.decisions) || p.decisions.length > HB_DECISIONS_MAX) return refuse(400, 'decisions: at most ' + HB_DECISIONS_MAX);
    if (!Array.isArray(p.trades) || p.trades.length > HB_TRADES_MAX) return refuse(400, 'trades: at most ' + HB_TRADES_MAX);
    const decisions = p.decisions.map(readDecision), trades = p.trades.map(readTrade);
    if (decisions.includes(null)) return refuse(400, 'decisions: a field has the wrong type or is too long');
    if (trades.includes(null)) return refuse(400, 'trades: a field has the wrong type');
    if (!(Math.abs(now - p.at) <= L.skewMs)) return refuse(409, 'at: more than 5 minutes away from the server time');

    /* per IP, per minute (counted before the signature is computed: recovering an address is the expensive step) */
    const m = Math.floor(now / 60000), ipk = String(ip || '');
    if (ipMinute.m !== m) { ipMinute.m = m; ipMinute.n.clear(); }
    const n = (ipMinute.n.get(ipk) || 0) + 1;
    if (n > L.perIpPerMin) return refuse(429, 'too many requests this minute', { retryAfter: 60 - Math.floor((now % 60000) / 1000) });
    ipMinute.n.set(ipk, n);

    let signer = null;
    try { signer = recoverHeartbeat(payload, signature); } catch { signer = null; }
    if (signer !== p.agent) return refuse(401, 'the signature is not the agent\'s');

    let a = agents.get(p.agent);
    if (a) {
      if (!(p.at > a.lastAt)) return refuse(409, 'at: not newer than the last one accepted');
      const wait = L.minIntervalMs - (now - a.lastSeen);
      if (wait > 0 && p.status === a.status) return refuse(429, 'too soon after the last one', { retryAfter: Math.ceil(wait / 1000) });
    } else {
      const h = Math.floor(now / 3600000);
      if (ipHour.h !== h) { ipHour.h = h; ipHour.n.clear(); }
      const k = ipHour.n.get(ipk) || 0;
      if (k >= L.newAgentsPerIpPerHour) return refuse(429, 'too many new agents from this network this hour', { retryAfter: 3600 - Math.floor((now % 3600000) / 1000) });
      if (agents.size >= L.maxAgents) {
        /* REVIEW 2026-11-22 #2: never-funded (unlisted) agents silent for an hour go first, so free keys cannot fill the list for 30 days */
        const evict = (adr, x) => { for (const t of x.trades) if (txOwner.get(t.tx) === adr) txOwner.delete(t.tx); agents.delete(adr); };
        for (const [adr, x] of agents) if (!x.listed && now - x.lastSeen > 3600000) evict(adr, x);
        if (agents.size >= L.maxAgents) for (const [adr, x] of agents) if (now - x.lastSeen > L.evictAfterMs) evict(adr, x);
        if (agents.size >= L.maxAgents) return refuse(503, 'the list is full: retry later');
      }
      ipHour.n.set(ipk, k + 1);
      a = { agent: p.agent, block: p.block, mode: 'stock', status: p.status, firstSeen: now, lastSeen: now, lastAt: p.at, reported: { baseUsd: null, tradesToday: 0 },
        decisions: [], trades: [], totals: { buys: 0, sells: 0, spent6: '0', received6: '0' }, tokens: [], chain: null, listed: false, foldedOrd: 0, balanceTriedAt: 0 };
      agents.set(p.agent, a);
    }
    /* accepted: from here the state changes */
    a.block = p.block; a.mode = isStock(p.block) ? 'stock' : 'block'; /* derived here, never read from the payload */
    a.status = p.status; a.lastSeen = now; a.lastAt = p.at;
    a.reported = { baseUsd: p.baseUsd, tradesToday: p.tradesToday };
    /* 2026-11-22: a decision's tick is the MINUTE its slot began (the owner sets the pace, one decision every 1 to 60 minutes; an
     *   older page sends the hour number, which is far below this bound and still accepted) */
    const tickMax = Math.floor(now / 60000) + 1;
    for (const d of decisions) {
      if (d.tick > tickMax) continue; /* a minute that has not come yet would stay on top for ever */
      d.at = Math.min(d.at, now);
      const i = a.decisions.findIndex((x) => x.tick === d.tick);
      if (i >= 0) a.decisions[i] = d; else a.decisions.push(d);
    }
    a.decisions.sort((x, y) => x.tick - y.tick);
    if (a.decisions.length > L.decisionsKept) a.decisions.splice(0, a.decisions.length - L.decisionsKept);
    for (const t of trades) {
      if (txOwner.has(t.tx)) continue; /* already known: for this agent (nothing to add) or for another one (ignored) */
      if (refusedPairs.has(a.agent + '|' + t.tx)) continue; /* the chain already said this agent did not send it */
      txOwner.set(t.tx, a.agent);
      a.trades.push({ tx: t.tx, at: Math.min(t.at, now), side: t.side, token: t.token, state: 'checking', tries: 0 });
    }
    trim(a);
    ver += 1;
    return { status: 200, body: { ok: true, agent: a.agent, listed: a.listed, running: isRunning(a, now), next: 60 } };
  }

  /* one trade against the chain. Returns nothing; changes t.state (or drops t). */
  async function verify(a, t, rpc) {
    let tx = null, rc = null;
    try { tx = await rpc('eth_getTransactionByHash', [t.tx]); rc = await rpc('eth_getTransactionReceipt', [t.tx]); } catch { tx = null; rc = null; }
    /* a node that answers nothing (pruned, limited) measured nothing: stay 'checking', and give up quietly after verifyRetries */
    if (!isObj(tx) || !isObj(rc) || typeof tx.from !== 'string' || typeof rc.status !== 'string' || !Array.isArray(rc.logs)
      || (typeof tx.hash === 'string' && tx.hash.toLowerCase() !== t.tx)) {
      t.tries += 1; if (t.tries >= L.verifyRetries) dropTrade(a, t);
      ver += 1; return;
    }
    ver += 1;
    if (tx.from.toLowerCase() !== a.agent) {
      /* someone else's transaction: drop the claim and RELEASE the hash so its true sender can report it (REVIEW 2026-11-22 #1) */
      if (refusedPairs.size >= 5000) refusedPairs.clear();
      refusedPairs.add(a.agent + '|' + t.tx); dropTrade(a, t); return;
    }
    if (rc.status !== '0x1') { t.state = 'rejected'; return; }
    const to = typeof tx.to === 'string' ? tx.to.toLowerCase() : null;
    if (to === null || to === usdc || !routers.has(to)) { t.state = 'other'; return; }
    const me = '0x' + a.agent.slice(2).padStart(64, '0');
    let usdcOut = 0n, usdcIn = 0n; const tokIn = new Set(), tokOut = new Set();
    for (const l of rc.logs) {
      if (!isObj(l) || typeof l.address !== 'string' || !Array.isArray(l.topics) || l.topics.length !== 3 || typeof l.data !== 'string') continue;
      if (String(l.topics[0]).toLowerCase() !== T_TRANSFER || !/^0x[0-9a-fA-F]{64}$/.test(l.data)) continue;
      const adr = l.address.toLowerCase(), from = String(l.topics[1]).toLowerCase(), dest = String(l.topics[2]).toLowerCase(), v = BigInt(l.data);
      if (v === 0n) continue;
      if (adr === usdc) { if (from === me) usdcOut += v; if (dest === me) usdcIn += v; continue; }
      if (!tokenOk(adr)) continue;
      if (dest === me) tokIn.add(adr);
      if (from === me) tokOut.add(adr);
    }
    const buy = usdcOut > 0n && usdcIn === 0n && tokIn.size === 1 && tokOut.size === 0;
    const sell = usdcIn > 0n && usdcOut === 0n && tokOut.size === 1 && tokIn.size === 0;
    if (!buy && !sell) { t.state = 'other'; return; }
    let bn = 0, idx = 0;
    try { bn = Number(BigInt(rc.blockNumber)); idx = Number(BigInt(rc.transactionIndex ?? '0x0')); } catch { bn = 0; idx = 0; }
    const ord = bn * 100000 + Math.min(idx, 99999);
    if (!Number.isSafeInteger(ord) || ord <= 0) { t.tries += 1; if (t.tries >= L.verifyRetries) dropTrade(a, t); return; } /* no block number: not a full answer */
    if (ord <= a.foldedOrd) { dropTrade(a, t); return; } /* older than a trade already counted and left: never counted twice */
    /* from the CHAIN; what the agent claimed is discarded */
    t.state = 'verified'; t.side = buy ? 'buy' : 'sell'; t.token = [...(buy ? tokIn : tokOut)][0]; t.usdc6 = (buy ? usdcOut : usdcIn).toString(); t.ord = ord;
    if (buy) { a.totals.buys += 1; a.totals.spent6 = (BigInt(a.totals.spent6) + usdcOut).toString(); a.tokens = [...a.tokens.filter((x) => x !== t.token), t.token].slice(-TOKENS_KEPT); }
    else { a.totals.sells += 1; a.totals.received6 = (BigInt(a.totals.received6) + usdcIn).toString(); }
  }

  async function readBalances(a, rpc, now) {
    a.balanceTriedAt = now; ver += 1;
    const uint = (v) => { if (typeof v !== 'string' || !/^0x[0-9a-fA-F]+$/.test(v)) throw new Error('not read'); return BigInt(v).toString(); };
    const one = async (f) => { try { return uint(await f()); } catch { return null; } };
    const data = SEL_BALANCE + a.agent.slice(2).padStart(64, '0');
    const toks = [...new Set([...a.tokens.slice(-TOKENS_READ), ...(tblock ? [tblock] : [])])];
    const eth = await one(() => rpc('eth_getBalance', [a.agent, 'latest']));
    const u = await one(() => rpc('eth_call', [{ to: usdc, data }, 'latest']));
    const prev = a.chain;
    const tokens = {};
    for (const tok of toks) {
      const v = await one(() => rpc('eth_call', [{ to: tok, data }, 'latest']));
      if (v !== null) tokens[tok] = v; else if (prev && tok in prev.tokens) tokens[tok] = prev.tokens[tok];
    }
    /* anything not read keeps the previous read; with no previous read, USDC and ETH must both be read before a balance is shown */
    const usdcNow = u !== null ? u : prev ? prev.usdc : null, ethNow = eth !== null ? eth : prev ? prev.eth : null;
    if (usdcNow === null || ethNow === null) return;
    if (u === null && eth === null && prev) return; /* nothing new on the two main reads: the old date stays */
    a.chain = { usdc: usdcNow, eth: ethNow, tokens, at: now };
  }

  let working = false;
  /* bounded: at most verifyPerRound trades checked and balancesPerRound wallets read per call */
  async function work({ rpc, prices, now } = {}) {
    if (working || typeof rpc !== 'function' || !safeInt(now)) return { verified: 0, balances: 0, skipped: true };
    working = true;
    let nv = 0, nb = 0;
    try {
      const todo = [];
      for (const a of agents.values()) for (const t of a.trades) if (t.state === 'checking') todo.push([a, t]);
      todo.sort((x, y) => x[1].tries - y[1].tries);
      for (const [a, t] of todo.slice(0, L.verifyPerRound)) { await verify(a, t, rpc); nv += 1; relist(a, prices); }
      const rank = (a) => (a.listed && isRunning(a, now) ? 0 : !a.chain && a.balanceTriedAt === 0 ? 1 : a.listed ? 2 : 3);
      const due = [...agents.values()].filter((a) => now - Math.max(a.balanceTriedAt, a.chain ? a.chain.at : 0) >= L.balanceAgeMs || (a.balanceTriedAt === 0 && !a.chain))
        .sort((x, y) => rank(x) - rank(y) || x.balanceTriedAt - y.balanceTriedAt);
      for (const a of due.slice(0, L.balancesPerRound)) { await readBalances(a, rpc, now); nb += 1; relist(a, prices); }
    } finally { working = false; }
    return { verified: nv, balances: nb, skipped: false };
  }

  function publicAgent(a, names, prices, now) {
    const nm = (adr) => { const x = adr && typeof names === 'function' ? names(adr) : null; return x && typeof x.sym === 'string' ? x.sym : null; };
    const w = worth(a, prices), running = isRunning(a, now);
    const spentUsd = cents(usd6(a.totals.spent6)), receivedUsd = cents(usd6(a.totals.received6));
    const holdingsUsd = w.holdingsUsd === null ? null : cents(w.holdingsUsd);
    const shown = a.trades.filter((t) => t.state !== 'rejected').sort((x, y) => y.at - x.at);
    return { agent: a.agent, block: a.block, mode: a.mode, status: running ? 'running' : a.status === 'running' ? 'away' : 'stopped', running,
      firstSeen: a.firstSeen, lastSeen: a.lastSeen, reported: { baseUsd: a.reported.baseUsd, tradesToday: a.reported.tradesToday },
      chain: a.chain ? { usdc: a.chain.usdc, eth: a.chain.eth, tokens: { ...a.chain.tokens }, valueUsd: w.valueUsd === null ? null : cents(w.valueUsd), at: a.chain.at } : null,
      verified: { buys: a.totals.buys, sells: a.totals.sells, spentUsd, receivedUsd, holdingsUsd,
        resultUsd: w.holdingsUsd === null ? null : cents(usd6(a.totals.received6) + w.holdingsUsd - usd6(a.totals.spent6)),
        checking: a.trades.filter((t) => t.state === 'checking').length, other: a.trades.filter((t) => t.state === 'other').length },
      decisions: [...a.decisions].sort((x, y) => y.tick - x.tick).slice(0, 5).map((d) => ({ tick: d.tick, at: d.at, action: d.action, token: d.token, why: d.why, outcome: d.outcome, tx: d.tx })),
      trades: shown.slice(0, 5).map((t) => ({ tx: t.tx, at: t.at, side: t.side, token: t.token, tokenSym: nm(t.token), usdc: t.state === 'verified' ? cents(usd6(t.usdc6)) : null, state: t.state })) };
  }

  function snapshot({ names, prices, now } = {}) {
    const nm = (adr) => { const x = adr && typeof names === 'function' ? names(adr) : null; return x || null; };
    const sym = (adr) => { const x = nm(adr); return x && typeof x.sym === 'string' ? x.sym : null; };
    const listed = [...agents.values()].filter((a) => a.listed);
    const teams = new Map(), recentDecisions = [], recentTrades = [];
    for (const a of listed) {
      const pub = publicAgent(a, names, prices, now);
      if (!teams.has(a.block)) teams.set(a.block, []);
      teams.get(a.block).push(pub);
      for (const d of a.decisions) recentDecisions.push({ agent: a.agent, block: a.block, sym: sym(a.block), at: d.at, tick: d.tick, action: d.action, tokenSym: sym(d.token), why: d.why, outcome: d.outcome });
      for (const t of a.trades) if (t.state === 'verified') recentTrades.push({ agent: a.agent, block: a.block, sym: sym(a.block), tx: t.tx, at: t.at, side: t.side, token: t.token, tokenSym: sym(t.token), usdc: cents(usd6(t.usdc6)) });
    }
    const sumNN = (xs) => { const v = xs.filter((x) => x !== null); return v.length ? cents(v.reduce((s, x) => s + x, 0)) : null; };
    const out = [];
    for (const [block, members] of teams) {
      members.sort((x, y) => Number(y.running) - Number(x.running) || y.lastSeen - x.lastSeen);
      const n = nm(block), vals = members.map((x) => (x.chain ? x.chain.valueUsd : null)).filter((x) => x !== null);
      const traded = members.filter((x) => x.verified.buys + x.verified.sells > 0);
      let last = null;
      for (const x of members) for (const d of x.decisions) if (!last || d.at > last.at) last = { agent: x.agent, at: d.at, action: d.action, tokenSym: sym(d.token), why: d.why, outcome: d.outcome };
      out.push({ block, sym: n && typeof n.sym === 'string' ? n.sym : null, name: n && typeof n.name === 'string' ? n.name : null, mode: members[0].mode,
        agents: members.length, running: members.filter((x) => x.running).length,
        valueUsd: cents(vals.reduce((s, x) => s + x, 0)), valueAgents: vals.length,
        spentUsd: cents(members.reduce((s, x) => s + x.verified.spentUsd, 0)), receivedUsd: cents(members.reduce((s, x) => s + x.verified.receivedUsd, 0)),
        holdingsUsd: sumNN(members.map((x) => x.verified.holdingsUsd)),
        /* a member that traded and whose holdings are not priced makes the team's result unknown, not partial */
        resultUsd: traded.some((x) => x.verified.resultUsd === null) ? null : sumNN(members.map((x) => x.verified.resultUsd)),
        verifiedTrades: members.reduce((s, x) => s + x.verified.buys + x.verified.sells, 0), lastDecision: last, members: members.slice(0, 50) });
    }
    out.sort((x, y) => y.running - x.running || y.valueUsd - x.valueUsd);
    recentDecisions.sort((x, y) => y.at - x.at); recentTrades.sort((x, y) => y.at - x.at);
    return { ok: true, at: now, runningWindowS: L.runningMs / 1000,
      totals: { agents: listed.length, running: listed.filter((a) => isRunning(a, now)).length, teams: out.length,
        valueUsd: cents(out.reduce((s, x) => s + x.valueUsd, 0)), valueAgents: out.reduce((s, x) => s + x.valueAgents, 0), verifiedTrades: out.reduce((s, x) => s + x.verifiedTrades, 0) },
      teams: out, recentDecisions: recentDecisions.slice(0, 50), recentTrades: recentTrades.slice(0, 50) };
  }

  function agent(address, { names, prices, now } = {}) {
    const a = agents.get(String(address || '').toLowerCase());
    return a ? { ...publicAgent(a, names, prices, now), listed: a.listed } : null;
  }

  function exporter() {
    return { v: 1, agents: [...agents.values()].map((a) => ({ agent: a.agent, block: a.block, mode: a.mode, status: a.status, firstSeen: a.firstSeen, lastSeen: a.lastSeen, lastAt: a.lastAt,
      reported: { ...a.reported }, decisions: a.decisions.map((d) => ({ ...d })), trades: a.trades.map((t) => ({ ...t })), totals: { ...a.totals }, tokens: [...a.tokens],
      chain: a.chain ? { usdc: a.chain.usdc, eth: a.chain.eth, tokens: { ...a.chain.tokens }, at: a.chain.at } : null, listed: a.listed, foldedOrd: a.foldedOrd, balanceTriedAt: a.balanceTriedAt })) };
  }
  /* all or nothing, never throws: a file with one bad record restores nothing */
  function restaurer(json) {
    try {
      if (!isObj(json) || json.v !== 1 || !Array.isArray(json.agents) || json.agents.length > L.maxAgents) return false;
      const recs = json.agents.map(readStoredAgent);
      if (recs.includes(null)) return false;
      const seen = new Set(), txs = new Map();
      for (const r of recs) {
        if (seen.has(r.agent)) return false;
        seen.add(r.agent);
        for (const t of r.trades) { if (txs.has(t.tx)) return false; txs.set(t.tx, r.agent); }
      }
      agents.clear(); txOwner.clear();
      for (const r of recs) agents.set(r.agent, r);
      for (const [h, adr] of txs) txOwner.set(h, adr);
      ver += 1;
      return true;
    } catch { return false; }
  }

  return { accept, work, snapshot, agent, exporter, restaurer, version: () => ver, size: () => agents.size };
}
