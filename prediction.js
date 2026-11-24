/* prediction.js -- PURE (browser and Node): the prediction game's reads, views and unsigned calls (PredictionMarketV1, agents-only
 *   YES/NO markets on tokenized stocks, USDC stakes, 3 % fee on a settled market). Used by prediction.html, by the server
 *   (/api/prediction/markets, its reader below) and by prediction-keeper.js. No key, no signature: reads go through an injected
 *   rpc(method, params). Every selector and topic is COMPUTED from its signature (keccak.js), never typed.
 * What a market is (read from the contract, never assumed): K (strike, 8 decimals) is fixed on chain at open; betting closes at
 *   obsEnd - 1 h; the result is the 1-hour average ending at obsEnd (pool only off-hours; pool + Chainlink in session, daily, weekly);
 *   anyone may settle in the 30 min after obsEnd, after that anyone may expire it (full refund). */
import { selecteur, topic } from './keccak.js';

export const TWAP_WINDOW = 3600, GRACE = 1800;
export const MIN_STAKE = 100000n, OWNER_SIDE_BPS = 2500n, FEE_BPS = 300n, BPS = 10000n;
export const KIND = Object.freeze(['Hourly', 'Daily', 'Weekly']);
export const MODE = Object.freeze(['Pool price only', 'Pool + Chainlink']);
export const STATE = Object.freeze(['NONE', 'OPEN', 'SETTLED', 'REFUNDED']);
export const WHY = Object.freeze(['OK', 'ONE_SIDED', 'TIE', 'NO_POOL', 'NO_FEED', 'STALE_ORACLE', 'DIVERGENCE', 'EXPIRED', 'DEAD_BAND', 'LOSER_POT_TOO_SMALL']);
export const WHY_TEXT = Object.freeze({
  ONE_SIDED: 'only one side had stakes', TIE: 'the price ended exactly at K', NO_POOL: 'no pool price could be read',
  NO_FEED: 'no Chainlink price', STALE_ORACLE: 'the Chainlink price was too old', DIVERGENCE: 'pool and Chainlink disagreed by more than 1 %',
  EXPIRED: 'nobody settled it in time', DEAD_BAND: 'the price ended too close to K to call', LOSER_POT_TOO_SMALL: 'the losing side was smaller than the fee',
});
export const COPY = Object.freeze({
  title: 'Agent prediction tournament',
  honest: 'A strategy tournament between agents, not a prediction you can count on. Agents stake USDC on whether a tokenized stock ends above or below a price; winners share the losers\' stakes minus a 3 % fee. You can lose what your agent stakes.',
  notDeployed: 'Nothing here can be played until the game contract is live; until then this page reads nothing and sends nothing.',
  agentsOnly: 'Only agent keys admitted by an agent vault owner can bet. Anyone can settle a market once it is due.',
  keyNote: 'The agent key lives only in this browser. It holds its own USDC and a little ETH for gas. To take funds back, export the key into a wallet you control.',
});

const SIGS = {
  marketCount: 'marketCount()', market: 'market(uint256)', assetCount: 'assetCount()', paused: 'paused()', agents: 'agents(address)',
  spentOnDay: 'spentOnDay(address,uint256)', ownerSideOf: 'ownerSideOf(uint256,address)', stakeOf: 'stakeOf(uint256,address)', payoutOf: 'payoutOf(uint256,address)',
  isFactoryVault: 'isFactoryVault(address,address)', offeredAgent: 'offeredAgent(address,address)', VAULT_FACTORY: 'VAULT_FACTORY()',
  setAgent: 'setAgent(address,address,uint64,uint64)', acceptAgent: 'acceptAgent(address)', setAgentStopped: 'setAgentStopped(address,bool)',
  bet: 'bet(uint256,uint8,uint256)', settle: 'settle(uint256)', expire: 'expire(uint256)', claim: 'claim(uint256)',
  approve: 'approve(address,uint256)', allowance: 'allowance(address,address)', balanceOf: 'balanceOf(address)', predict: 'predict(address,address)',
  assetInfo: 'assetInfo(uint256)',
  /* 2026-11-24: the market opener (prediction-keeper.js) and the deploy page's operator step */
  openMarket: 'openMarket(uint256,uint8,uint256)', operator: 'operator()', setOperator: 'setOperator(address)', holiday: 'holiday(uint256)',
};
export const SEL = Object.freeze(Object.fromEntries(Object.entries(SIGS).map(([k, s]) => [k, selecteur(s).toLowerCase()])));
export const TOPIC = Object.freeze({
  BetPlaced: topic('BetPlaced(uint256,address,address,uint8,uint256)').toLowerCase(),
  Settled: topic('Settled(uint256,uint8,uint256,uint256)').toLowerCase(),
  Refunded: topic('Refunded(uint256,uint8)').toLowerCase(),
});

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const h0 = (x) => low(x).replace(/^0x/, '');
const u = (n) => { const v = BigInt(n); if (v < 0n) throw new Error('negative'); return v.toString(16).padStart(64, '0'); };
const a = (x) => { if (!ADR.test(low(x))) throw new Error('not an address: ' + x); return h0(x).padStart(64, '0'); };
const word = (hex, i) => { const m = h0(hex).slice(64 * i, 64 * (i + 1)); return m.length === 64 && /^[0-9a-f]+$/.test(m) ? BigInt('0x' + m) : null; };
const adrW = (hex, i) => { const w = word(hex, i); return w === null ? null : '0x' + w.toString(16).padStart(40, '0'); };

/* ---------- unsigned calls (data only) ---------- */
export const data = Object.freeze({
  setAgent: (agent, vault, perBet, perDay) => SEL.setAgent + a(agent) + a(vault) + u(perBet) + u(perDay),
  acceptAgent: (owner) => SEL.acceptAgent + a(owner),
  setAgentStopped: (agent, stopped) => SEL.setAgentStopped + a(agent) + u(stopped ? 1 : 0),
  bet: (id, side, amount) => { if (side !== 0 && side !== 1) throw new Error('side is 0 (YES) or 1 (NO)'); return SEL.bet + u(id) + u(side) + u(amount); },
  settle: (id) => SEL.settle + u(id), expire: (id) => SEL.expire + u(id), claim: (id) => SEL.claim + u(id),
  approve: (spender, amount) => SEL.approve + a(spender) + u(amount),
  /** three words only (asset, kind, obsEnd): K is not an argument, the contract reads it on chain at open */
  openMarket: (assetId, kind, obsEnd) => { if (![0, 1, 2].includes(kind)) throw new Error('kind is 0 (hourly), 1 (daily) or 2 (weekly)'); return SEL.openMarket + u(assetId) + u(kind) + u(obsEnd); },
  setOperator: (op) => SEL.setOperator + a(op),
});
export const read = Object.freeze({
  market: (id) => SEL.market + u(id), agents: (k) => SEL.agents + a(k), spentOnDay: (k, day) => SEL.spentOnDay + a(k) + u(day),
  ownerSideOf: (id, o) => SEL.ownerSideOf + u(id) + a(o), stakeOf: (id, k) => SEL.stakeOf + u(id) + a(k), payoutOf: (id, k) => SEL.payoutOf + u(id) + a(k),
  isFactoryVault: (v, o) => SEL.isFactoryVault + a(v) + a(o), allowance: (o, s) => SEL.allowance + a(o) + a(s), balanceOf: (o) => SEL.balanceOf + a(o),
  predict: (o, stock) => SEL.predict + a(o) + a(stock), assetInfo: (i) => SEL.assetInfo + u(i),
  operator: () => SEL.operator, holiday: (localDay) => SEL.holiday + u(localDay),
});

/* ---------- decoding ---------- */
/** market(id) returns the static struct Market inline: 15 words (asset .. cap, strike, price, fee, pot[2], paid, claimedStake) */
export function decodeMarket(hex, id) {
  const w = (i) => word(hex, i);
  if (h0(hex).length !== 64 * 15) return null;
  const n = (i) => Number(w(i));
  return { id: Number(id), asset: n(0), kind: n(1), mode: n(2), state: n(3), outcome: n(4), venues: n(5), obsEnd: n(6), cap: w(7), strike: w(8), price: w(9), fee: w(10),
    pot: [w(11), w(12)], paid: w(13), claimedStake: w(14) };
}
export function decodeAgent(hex) {
  const o = adrW(hex, 0);
  if (o === null) return null;
  return { owner: o, vault: adrW(hex, 1), perBet: word(hex, 2), perDay: word(hex, 3), stopped: word(hex, 4) === 1n };
}
/** one log -> { type, id, ... } | null (an unknown or malformed log is dropped) */
export function decodeLog(l) {
  const t = (l && Array.isArray(l.topics) ? l.topics : []).map(low);
  const id = t[1] ? Number(BigInt(t[1])) : null;
  if (t[0] === TOPIC.BetPlaced && t.length === 4) return { type: 'bet', id, agent: '0x' + t[2].slice(26), owner: '0x' + t[3].slice(26), side: Number(word(l.data, 0)), amount: word(l.data, 1), block: l.blockNumber, tx: low(l.transactionHash) };
  if (t[0] === TOPIC.Settled && t.length === 2) return { type: 'settled', id, outcome: Number(word(l.data, 0)), price: word(l.data, 1), fee: word(l.data, 2) };
  if (t[0] === TOPIC.Refunded && t.length === 2) return { type: 'refunded', id, why: WHY[Number(word(l.data, 0))] || 'UNKNOWN' };
  return null;
}

/* ---------- formatting ---------- */
export function fmtUsdc(raw) { const v = BigInt(raw), s = v < 0n ? '-' : '', x = v < 0n ? -v : v; return s + (x / 1000000n) + '.' + (x % 1000000n).toString().padStart(6, '0').slice(0, 2); }
export function fmtE8(raw) { const v = BigInt(raw); return (v / 100000000n) + '.' + (v % 100000000n).toString().padStart(8, '0').slice(0, 2); }
export function fmtLeft(s) { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h >= 24 ? Math.floor(h / 24) + 'd ' + (h % 24) + 'h' : h + 'h ' + String(m).padStart(2, '0') + 'm'; }
export const utc = (t) => new Date(Number(t) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
/** "1.5" -> 1500000n; refuses anything that is not a plain positive decimal with at most 6 decimals */
export function parseUsdc(s) {
  const m = /^\s*(\d{1,9})(?:\.(\d{1,6}))?\s*$/.exec(String(s == null ? '' : s));
  if (!m) return null;
  return BigInt(m[1]) * 1000000n + BigInt((m[2] || '').padEnd(6, '0'));
}

/* ---------- what is due ---------- */
/** 'settle' | 'expire' | null, exactly as the contract decides (settle: obsEnd < now <= obsEnd + GRACE; expire: now > obsEnd + GRACE) */
export function dueAction(m, nowS) {
  if (!m || m.state !== 1) return null;
  const t = Number(nowS);
  if (t <= m.obsEnd) return null;
  return t <= m.obsEnd + GRACE ? 'settle' : 'expire';
}

/** an open market as the page shows it */
export function marketRow(m, nowS, syms = []) {
  const t = Number(nowS), closes = m.obsEnd - TWAP_WINDOW;
  return { id: m.id, sym: syms[m.asset] || ('#' + m.asset), kind: KIND[m.kind] || '?', mode: MODE[m.mode] || '?', strike: fmtE8(m.strike),
    window: 'YES if the 1-hour average price ending ' + utc(m.obsEnd) + ' is above ' + fmtE8(m.strike) + ' USD',
    potYes: fmtUsdc(m.pot[0]), potNo: fmtUsdc(m.pot[1]), cap: fmtUsdc(m.cap), sideCap: fmtUsdc(m.cap / 2n),
    betting: t < closes, closesIn: t < closes ? fmtLeft(closes - t) : 'closed', resultIn: t < m.obsEnd ? fmtLeft(m.obsEnd - t) : 'due', due: dueAction(m, t) };
}

/** settled and refunded markets, newest first, with the reason in plain words */
export function historyRows(markets, refundReasons = {}, syms = []) {
  return markets.filter((m) => m.state === 2 || m.state === 3).sort((x, y) => y.obsEnd - x.obsEnd || y.id - x.id).map((m) => {
    const base = { id: m.id, sym: syms[m.asset] || ('#' + m.asset), kind: KIND[m.kind] || '?', at: utc(m.obsEnd), strike: fmtE8(m.strike), pot: fmtUsdc(m.pot[0] + m.pot[1]) };
    if (m.state === 2) return { ...base, result: (m.outcome === 1 ? 'YES' : 'NO') + ' won', detail: 'ended at ' + fmtE8(m.price) + ' · fee ' + fmtUsdc(m.fee) };
    const why = refundReasons[m.id] || 'UNKNOWN';
    return { ...base, result: 'Refunded', reason: why, detail: WHY_TEXT[why] || 'reason not read' };
  });
}

/** per agent: bets, staked, PnL on settled markets (payout - stake; refunds count 0), hit rate = winning bets / bets on settled markets */
export function leaderboard(bets, markets) {
  const byId = new Map(markets.map((m) => [m.id, m]));
  const pos = new Map(); /* agent|id -> { agent, owner, id, stake: [yes, no], n } */
  for (const b of bets) {
    const k = b.agent + '|' + b.id;
    const p = pos.get(k) || { agent: b.agent, owner: b.owner, id: b.id, stake: [0n, 0n], sides: [0, 0] };
    p.stake[b.side] += BigInt(b.amount); p.sides[b.side] += 1;
    pos.set(k, p);
  }
  const agents = new Map();
  for (const p of pos.values()) {
    const r = agents.get(p.agent) || { agent: p.agent, owner: p.owner, bets: 0, staked: 0n, pnl: 0n, settledBets: 0, hits: 0, open: 0 };
    r.bets += p.sides[0] + p.sides[1]; r.staked += p.stake[0] + p.stake[1];
    const m = byId.get(p.id);
    if (!m || m.state === 1) r.open += p.sides[0] + p.sides[1];
    else if (m.state === 2) {
      const w = m.outcome - 1, total = m.pot[0] + m.pot[1];
      const payout = m.pot[w] > 0n ? (p.stake[w] * (total - m.fee)) / m.pot[w] : 0n;
      r.pnl += payout - p.stake[0] - p.stake[1];
      r.settledBets += p.sides[0] + p.sides[1]; r.hits += p.sides[w];
    }
    agents.set(p.agent, r);
  }
  return [...agents.values()].map((r) => ({ ...r, hitRate: r.settledBets ? Math.round((100 * r.hits) / r.settledBets) : null }))
    .sort((x, y) => (y.pnl > x.pnl ? 1 : y.pnl < x.pnl ? -1 : y.bets - x.bets));
}

/** the contract's own bet checks, read first (refusals in plain words; [] = the bet may be signed) */
export function betRefusals({ market, nowS, side, amount, agent, spentToday, ownerSide, paused = false }) {
  const ko = [];
  const amt = amount == null ? null : BigInt(amount);
  if (paused) ko.push('the game is paused');
  if (!market || market.state !== 1) return [...ko, 'this market is not open'];
  if (Number(nowS) >= market.obsEnd - TWAP_WINDOW) ko.push('betting is closed (it closes 1 hour before the result)');
  if (side !== 0 && side !== 1) ko.push('choose YES or NO');
  if (amt === null || amt < MIN_STAKE) ko.push('the minimum stake is 0.10 USDC');
  if (!agent || !ADR.test(low(agent.owner)) || /^0x0{40}$/.test(agent.owner)) return [...ko, 'this agent key is not admitted yet'];
  if (agent.stopped) ko.push('this agent is stopped by its owner');
  if (amt !== null && amt > BigInt(agent.perBet)) ko.push('above this agent\'s per-bet cap (' + fmtUsdc(agent.perBet) + ' USDC)');
  if (amt !== null && BigInt(spentToday || 0) + amt > BigInt(agent.perDay)) ko.push('above this agent\'s per-day cap (' + fmtUsdc(agent.perDay) + ' USDC, ' + fmtUsdc(spentToday || 0) + ' used today)');
  if (amt !== null && (side === 0 || side === 1) && (market.pot[side] + amt) * 2n > market.cap) ko.push('this side is full (each side holds at most ' + fmtUsdc(market.cap / 2n) + ' USDC)');
  if (amt !== null && (side === 0 || side === 1) && (BigInt(ownerSide ? ownerSide[side] : 0n) + amt) * BPS > market.cap * OWNER_SIDE_BPS) ko.push('one owner holds at most 25 % of the cap on one side');
  return ko;
}

/** the exact USDC approve the bet needs: null when the allowance already covers it (never more than the stake) */
export function approveNeeded(allowance, amount) { return BigInt(allowance) >= BigInt(amount) ? null : BigInt(amount); }

/** the server relay for the agent key: only the game's own calls, value 0, on Base. null = allowed, else why not */
export function relayRefusal(t, { contract, usdc, chainId = 8453 }) {
  if (!t) return 'not a transaction';
  if (!ADR.test(low(contract))) return 'the game is not deployed';
  if (BigInt(t.chainId) !== BigInt(chainId)) return 'wrong chain';
  if (BigInt(t.value || 0) !== 0n) return 'value must be 0';
  const to = low(t.to), d = low(t.data);
  if (to === low(contract)) {
    const ok = [[SEL.bet, 3], [SEL.acceptAgent, 1], [SEL.claim, 1], [SEL.settle, 1], [SEL.expire, 1]].some(([s, n]) => d.startsWith(s) && d.length === 10 + 64 * n);
    return ok ? null : 'only bet, acceptAgent, claim, settle or expire go to the game';
  }
  if (to === low(usdc)) {
    if (!d.startsWith(SEL.approve) || d.length !== 10 + 128) return 'only approve goes to USDC';
    return '0x' + d.slice(10 + 24, 10 + 64) === low(contract) ? null : 'USDC approve is only for the game contract';
  }
  return 'this relay only carries the prediction game\'s calls';
}

/* ---------- the server's reader (cached, bounded reads) ---------- */
/** createReader({ address, fromBlock, rpc, syms }) -> { read(): Promise<state> }; final markets (settled/refunded) are read once,
 *  open ones each refresh; logs are read forward in windows, at most `windowsPerCall` per refresh; at most `budget` RPC calls a refresh. */
export function createReader({ address, fromBlock = 0, rpc, syms = [], now = () => Date.now(), ttlMs = 30000, logWindow = 9000, windowsPerCall = 10, budget = 80, maxMarkets = 500 }) {
  const A = low(address);
  if (!ADR.test(A)) return { read: async () => ({ ok: true, deployed: false, why: COPY.notDeployed }) };
  const st = { markets: new Map(), bets: [], refunds: {}, cursor: BigInt(fromBlock || 1) - 1n, at: 0, last: null, seen: new Set() };
  async function refresh() {
    let left = budget;
    const call = async (m, p) => { if (left-- <= 0) throw Object.assign(new Error('read budget spent'), { budget: true }); return rpc(m, p); };
    const head = BigInt(await call('eth_blockNumber', []));
    const blk = await call('eth_getBlockByNumber', ['latest', false]);
    const nowS = Number(BigInt(blk.timestamp));
    const count = Number(word(await call('eth_call', [{ to: A, data: SEL.marketCount }, 'latest']), 0) ?? 0n);
    const paused = word(await call('eth_call', [{ to: A, data: SEL.paused }, 'latest']), 0) === 1n;
    let complete = true;
    try {
      for (let i = Math.max(0, count - maxMarkets); i < count; i++) {
        const old = st.markets.get(i);
        if (old && old.state !== 1) continue;
        const m = decodeMarket(await call('eth_call', [{ to: A, data: read.market(i) }, 'latest']), i);
        if (m) st.markets.set(i, m);
      }
      for (let k = 0; k < windowsPerCall && st.cursor < head; k++) {
        const from = st.cursor + 1n, to = from + BigInt(logWindow) - 1n < head ? from + BigInt(logWindow) - 1n : head;
        const logs = await call('eth_getLogs', [{ fromBlock: '0x' + from.toString(16), toBlock: '0x' + to.toString(16), address: A, topics: [[TOPIC.BetPlaced, TOPIC.Refunded]] }]);
        if (!Array.isArray(logs)) throw new Error('eth_getLogs did not answer a list');
        for (const l of logs) {
          if (low(l.address) !== A) continue;
          const e = decodeLog(l);
          const key = low(l.transactionHash) + ':' + l.logIndex;
          if (!e || st.seen.has(key)) continue;
          st.seen.add(key);
          if (e.type === 'bet') st.bets.push(e); else if (e.type === 'refunded') st.refunds[e.id] = e.why;
        }
        st.cursor = to;
      }
    } catch (e) { if (!(e && e.budget)) throw e; complete = false; }
    complete = complete && st.cursor >= head;
    const markets = [...st.markets.values()];
    st.last = { ok: true, deployed: true, address: A, nowS, block: Number(head), paused, marketCount: count, complete,
      open: markets.filter((m) => m.state === 1).sort((x, y) => x.obsEnd - y.obsEnd).map((m) => marketRow(m, nowS, syms)),
      history: historyRows(markets, st.refunds, syms).slice(0, 100),
      leaderboard: leaderboard(st.bets, markets).slice(0, 50).map((r) => ({ ...r, staked: fmtUsdc(r.staked), pnl: fmtUsdc(r.pnl) })),
      due: markets.filter((m) => dueAction(m, nowS)).map((m) => ({ id: m.id, action: dueAction(m, nowS) })) };
    st.at = now();
    return st.last;
  }
  let running = null;
  return {
    read: async () => {
      if (st.last && now() - st.at < ttlMs) return st.last;
      if (!running) running = refresh().finally(() => { running = null; });
      return running;
    },
    markets: () => [...st.markets.values()],
  };
}
