/* prediction.js -- PURE (browser and Node): the prediction game's reads, views and unsigned calls (PredictionMarketV1, agents-only
 *   YES/NO markets on tokenized stocks, USDC stakes, 3 % fee on a settled market). Used by prediction.html, by the server
 *   (/api/prediction/markets, its reader below) and by prediction-keeper.js. No key, no signature: reads go through an injected
 *   rpc(method, params). Every selector and topic is COMPUTED from its signature (keccak.js), never typed.
 * What a market is (read from the contract, never assumed): K (strike, 8 decimals) is fixed on chain at open; betting closes at
 *   obsEnd - 1 h; the result is the 1-hour average ending at obsEnd (pool only off-hours; pool + Chainlink in session, daily, weekly);
 *   anyone may settle in the 30 min after obsEnd, after that anyone may expire it (full refund). */
import { selecteur, topic } from './keccak.js';
import { displayShort } from './frais-creation.js'; /* a wallet is shortened through displayShort (a fee address shows its name) */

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
  keyNote: 'The agent key lives only in this browser. It holds its own USDC and a little ETH for gas. To take funds back, press Withdraw to my wallet.',
});

const SIGS = {
  marketCount: 'marketCount()', market: 'market(uint256)', assetCount: 'assetCount()', paused: 'paused()', agents: 'agents(address)',
  spentOnDay: 'spentOnDay(address,uint256)', ownerSideOf: 'ownerSideOf(uint256,address)', stakeOf: 'stakeOf(uint256,address)', payoutOf: 'payoutOf(uint256,address)',
  isFactoryVault: 'isFactoryVault(address,address)', offeredAgent: 'offeredAgent(address,address)', VAULT_FACTORY: 'VAULT_FACTORY()',
  setAgent: 'setAgent(address,address,uint64,uint64)', acceptAgent: 'acceptAgent(address)', setAgentStopped: 'setAgentStopped(address,bool)',
  bet: 'bet(uint256,uint8,uint256)', settle: 'settle(uint256)', expire: 'expire(uint256)', claim: 'claim(uint256)',
  lockStrike: 'lockStrike(uint256)' /* V3 (2026-12-05): K is read AT strikeAt, by anyone, within GRACE after it */,
  approve: 'approve(address,uint256)', allowance: 'allowance(address,address)', balanceOf: 'balanceOf(address)', predict: 'predict(address,address)',
  assetInfo: 'assetInfo(uint256)', chainlinkAt: 'chainlinkAt(uint256,uint256)' /* lot 16: the contract's own view (ok, price) of the Chainlink round in force at t */,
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
  settle: (id) => SEL.settle + u(id), expire: (id) => SEL.expire + u(id), claim: (id) => SEL.claim + u(id), lockStrike: (id) => SEL.lockStrike + u(id),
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
  offeredAgent: (k, o) => SEL.offeredAgent + a(k) + a(o),
  chainlinkAt: (assetId, t) => SEL.chainlinkAt + u(assetId) + u(t),
});

/* ---------- decoding ---------- */
/** market(id) returns the static struct Market inline: 15 words (asset .. cap, strike, price, fee, pot[2], paid, claimedStake) */
/* V3 (2026-12-05): a 16th word, strikeAt (K is read then; betting closed 1 h before it). V1 / V2: 15 words, strikeAt null (as before) */
export function decodeMarket(hex, id) {
  const w = (i) => word(hex, i);
  const L = h0(hex).length;
  if (L !== 64 * 15 && L !== 64 * 16) return null;
  const n = (i) => Number(w(i));
  return { id: Number(id), asset: n(0), kind: n(1), mode: n(2), state: n(3), outcome: n(4), venues: n(5), obsEnd: n(6), cap: w(7), strike: w(8), price: w(9), fee: w(10),
    pot: [w(11), w(12)], paid: w(13), claimedStake: w(14), strikeAt: L === 64 * 16 ? n(15) : null };
}
/** when betting closes: V3 one hour before strikeAt, V1 / V2 one hour before obsEnd */
export const bettingClosesAt = (m) => (m && m.strikeAt ? m.strikeAt : m.obsEnd) - TWAP_WINDOW;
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
  /* V3: K not locked yet, from strikeAt to strikeAt + GRACE (the contract's lockStrike window); missed -> settle refunds NO_STRIKE */
  if (m.strikeAt && BigInt(m.strike || 0n) === 0n && t >= m.strikeAt && t <= m.strikeAt + GRACE) return 'lockStrike';
  if (t <= m.obsEnd) return null;
  return t <= m.obsEnd + GRACE ? 'settle' : 'expire';
}

/** an open market as the page shows it. 2026-11-24 (UX): + the raw integers (decimal strings) the page's payout estimate needs, the
 *  times as numbers (the page writes them in the viewer's local time), the mode / kind indexes and the stock address read on chain
 *  (assetInfo, word 0; null when not read) */
export function marketRow(m, nowS, syms = [], stocks = []) {
  const t = Number(nowS), closes = bettingClosesAt(m);
  /* V3: the line K is the price READ at strikeAt (after betting closes): until lockStrike it is 0 on chain, "pending" here, never "$0.00" */
  const kPending = !!(m.strikeAt && BigInt(m.strike || 0n) === 0n);
  return { id: m.id, kAt: m.strikeAt || null, kPending, sym: syms[m.asset] || ('#' + m.asset), kind: KIND[m.kind] || '?', mode: MODE[m.mode] || '?', strike: fmtE8(m.strike),
    window: 'YES if the 1-hour average price ending ' + utc(m.obsEnd) + ' is above ' + (kPending ? 'the price read at ' + utc(m.strikeAt) : fmtE8(m.strike) + ' USD'),
    potYes: fmtUsdc(m.pot[0]), potNo: fmtUsdc(m.pot[1]), cap: fmtUsdc(m.cap), sideCap: fmtUsdc(m.cap / 2n),
    betting: t < closes, closesIn: t < closes ? fmtLeft(closes - t) : 'closed', resultIn: t < m.obsEnd ? fmtLeft(m.obsEnd - t) : 'due', due: dueAction(m, t),
    asset: m.asset, kindIdx: m.kind, modeIdx: m.mode, obsEnd: m.obsEnd, closesAt: closes, stock: stocks[m.asset] || null,
    raw: { potYes: m.pot[0].toString(), potNo: m.pot[1].toString(), cap: m.cap.toString(), strike: m.strike.toString() } };
}

/* ---------- the page's plain-words helpers (2026-11-24, UX) ---------- */
/** settle()'s own dead band by mode index (POOL_ONLY 25 bps, TWO_FAMILY 51 bps: the contract's OFF_ / TWO_DEAD_BAND_BPS) */
export const DEAD_BAND_BPS = Object.freeze([25n, 51n]);
/** what settle() does once the price is read and outside the dead band, `winner` 0 = YES won, 1 = NO won (contract order:
 *  ONE_SIDED first, then the 3 % fee on both pots, then LOSER_POT_TOO_SMALL when the losing pot is not larger than the fee) */
export function settleOutcome(pot, winner) {
  const p = [BigInt(pot[0]), BigInt(pot[1])];
  if (p[0] === 0n || p[1] === 0n) return { refund: 'ONE_SIDED' };
  const fee = ((p[0] + p[1]) * FEE_BPS) / BPS;
  if (p[1 - winner] <= fee) return { refund: 'LOSER_POT_TOO_SMALL', fee };
  return { winner, fee };
}
/** payoutOf() for a better holding `stake` [YES, NO] once `r` = settleOutcome(...): a refund gives both stakes back; a settled market
 *  pays stake[winner] x (total - fee) / pot[winner], rounded down (the contract's formula; the very last winner to claim also takes the
 *  rounding dust, at most a few millionths of a USDC) */
export function payoutFor(stake, pot, r) {
  const s = [BigInt(stake[0]), BigInt(stake[1])], p = [BigInt(pot[0]), BigInt(pot[1])];
  if (r.refund) return s[0] + s[1];
  return p[r.winner] === 0n ? 0n : (s[r.winner] * (p[0] + p[1] - r.fee)) / p[r.winner];
}
/**
 * The estimated payout of one more bet, EXACTLY as the contract would settle the pots as they are now plus this bet.
 *   { pot: [YES, NO], cap, side (0 YES, 1 NO), amount, myStake: [YES, NO] already held by this key } (raw USDC, 6 decimals)
 *   -> { ok: false, why } (below the minimum, side full, bad side) or
 *      { ok: true, stake, pot: [after], win: { get, refund, fee }, lose: { get, refund } }  (`get` = USDC back for this key)
 *   It cannot know the bets still to come, nor the price: the dead band and the price sources can still refund everyone.
 */
export function estimatePayout({ pot, cap, side, amount, myStake = [0n, 0n] }) {
  if (side !== 0 && side !== 1) return { ok: false, why: 'choose YES or NO' };
  const amt = amount == null ? null : BigInt(amount);
  if (amt === null || amt < MIN_STAKE) return { ok: false, why: 'the minimum stake is 0.10 USDC' };
  const p = [BigInt(pot[0]), BigInt(pot[1])];
  if ((p[side] + amt) * 2n > BigInt(cap)) return { ok: false, why: 'this side is full (each side holds at most ' + fmtUsdc(BigInt(cap) / 2n) + ' USDC)' };
  const after = [...p]; after[side] += amt;
  const st = [BigInt(myStake[0]), BigInt(myStake[1])]; st[side] += amt;
  const w = settleOutcome(after, side), l = settleOutcome(after, 1 - side);
  return { ok: true, stake: st[0] + st[1], pot: after, win: { get: payoutFor(st, after, w), refund: w.refund || null, fee: w.fee == null ? null : w.fee },
    lose: { get: payoutFor(st, after, l), refund: l.refund || null } };
}
const SIDE = ['YES', 'NO'];
/** the estimate in plain words: "If you bet 0.10 on YES and YES wins, you get about 0.19 USDC (+0.09)." and the other cases */
export function payoutText(est, side, amount) {
  if (!est || !est.ok) return est && est.why ? 'Not possible: ' + est.why + '.' : '';
  const me = SIDE[side], other = SIDE[1 - side], a = fmtUsdc(amount), out = [];
  if (est.win.refund === 'ONE_SIDED') out.push('Nobody is on ' + other + ' yet: if it stays that way, everyone gets their stake back.');
  else if (est.win.refund === 'LOSER_POT_TOO_SMALL') out.push('The ' + other + ' side is too small to pay the 3 % fee: if it stays that way and ' + me + ' wins, everyone gets their stake back.');
  else {
    const gain = est.win.get - est.stake;
    out.push('If you bet ' + a + ' on ' + me + ' and ' + me + ' wins, you get about ' + fmtUsdc(est.win.get) + ' USDC (' + (gain >= 0n ? '+' : '') + fmtUsdc(gain) + ') if the pots stay as they are now.');
  }
  if (!est.lose.refund) out.push('If ' + other + ' wins, you lose ' + fmtUsdc(est.stake - est.lose.get) + ' USDC.');
  else if (est.lose.refund === 'LOSER_POT_TOO_SMALL') out.push('If ' + other + ' wins, the ' + me + ' side is too small to pay the 3 % fee: everyone gets their stake back.');
  return out.join(' ');
}
/** the refund band around K in words, from the contract's own constant for this market's mode */
export function deadBandText(strikeE8, modeIdx) {
  const k = BigInt(strikeE8), b = DEAD_BAND_BPS[modeIdx] ?? DEAD_BAND_BPS[1], d = (k * b) / BPS;
  return 'Everyone is refunded if the result ends within ' + (Number(b) / 100) + ' % of $' + fmtE8(k) + ' (between about $' + fmtE8(k - d) + ' and $' + fmtE8(k + d) + ').';
}
/* 2026-11-24 (Phil: "agents should bet on their own"): the page-open auto-bet. Two styles so markets get BOTH sides
 *   (one rule for everyone = one-sided markets = everyone refunded). Neither style is a proven edge: it is a tournament. */
export const AUTO = Object.freeze({ stakeUsdc: 100000n /* 0.10 USDC, the contract's minimum */, perDay: 10000 /* 2026-11-24 (Phil: "10k bets a day"); the real bounds stay: one bet a minute (1 440 a day) and the key's own daily cap on chain. Was 50 (= 5 USDC, the default key cap). */, minLeftS: 120, everyMs: 60000 });
/** the side an auto-betting agent takes on one market, or null (with why) when it sits this one out.
 *  price: the stock's live USD price (number); strikeE8: K; modeIdx: the market's mode (its dead band); style: 'follow' | 'fade'.
 *  follow = bets the price stays on the side of K it is on now; fade = bets it crosses back. Inside the dead band now = skip
 *  (the likely outcome is a refund, the bet would only lock the stake). */
/* V3 (2026-12-05, Phil: "follow = recent trend, fade = the opposite"): the line is not read yet while betting is open, so a V3 pick compares the
 *   game's own price NOW with the same price TREND_LOOKBACK_S ago (pastPrice). YES = higher at the end than at the line. */
export const TREND_LOOKBACK_S = 3600;
export function autoPick({ price, strikeE8, modeIdx, style, potYes = 0n, potNo = 0n, pastPrice = null }) {
  if (style !== 'follow' && style !== 'fade' && style !== 'balance') return { side: null, why: 'no style' };
  const p = Number(price), k = Number(BigInt(strikeE8)) / 1e8;
  if (BigInt(strikeE8) === 0n) {
    /* balance needs no line: it only faces the bigger pot */
    if (style === 'balance') { const y = BigInt(potYes), n = BigInt(potNo); return y === n ? { side: null, why: 'nobody to face yet' } : { side: y < n ? 0 : 1, why: null }; }
    const q = Number(pastPrice);
    if (!(Number.isFinite(p) && p > 0 && Number.isFinite(q) && q > 0)) return { side: null, why: 'trend not read (price now or 1 h ago)' };
    /* a move smaller than the market's refund band is noise: sit out */
    const bps = Number(DEAD_BAND_BPS[modeIdx] ?? DEAD_BAND_BPS[1]);
    if (Math.abs(p - q) * 10000 < bps * q) return { side: null, why: 'no clear trend in the last hour' };
    const up = p > q;
    return { side: style === 'follow' ? (up ? 0 : 1) : (up ? 1 : 0), why: null };
  }
  if (!(Number.isFinite(p) && p > 0 && k > 0)) return { side: null, why: 'price not read' };
  const bps = Number(DEAD_BAND_BPS[modeIdx] ?? DEAD_BAND_BPS[1]);
  if (Math.abs(p - k) * 10000 < bps * k) return { side: null, why: 'inside the refund band' };
  /* 2026-11-24 (Phil: "agents in pairs, one against the other"): balance = take the side with the SMALLER pot, so a lone bet gets
   *   an opponent; equal pots (nobody yet) = wait: a balance agent never opens a market alone */
  if (style === 'balance') { const y = BigInt(potYes), n = BigInt(potNo); return y === n ? { side: null, why: 'nobody to face yet' } : { side: y < n ? 0 : 1, why: null }; }
  const above = p > k;
  return { side: style === 'follow' ? (above ? 0 : 1) : (above ? 1 : 0), why: null };
}
/* 2026-11-25 lot 16 (Phil GO 19:52): the auto-bet's ORDER, not its stake or caps. cands = [{ row, side }] soonest first; those where someone
 *   already staked the OTHER side come first (the bet can be matched), each group keeping its soonest-first order */
export function matchFirst(cands = []) {
  const opp = (c) => BigInt(c.side === 0 ? c.row.raw.potNo : c.row.raw.potYes) > 0n;
  return [...cands.filter(opp), ...cands.filter((c) => !opp(c))];
}
/** an hourly Pool + Chainlink market likely to be refunded STALE_ORACLE (the round must be <= 30 min old at obsEnd): skipped when the
 *  contract's chainlinkAt said "too old" at any check of the last hour (checks = [now, -30 min, -60 min]; null = not read, not counted) */
export function likelyStale({ kindIdx, modeIdx, checks = [] }) {
  return Number(kindIdx) === 0 && Number(modeIdx) === 1 && checks.some((x) => x === false);
}
/** how many auto-bets are left today from a stored { day, n } (a new UTC day resets it) */
export function autoLeft(stored, dayIndex, perDay = AUTO.perDay) {
  const n = stored && Number(stored.day) === Number(dayIndex) ? Math.max(0, Number(stored.n) || 0) : 0;
  return Math.max(0, perDay - n);
}
/** "41 min", "2 h 05 min", "1 d 3 h", "under 1 min" */
export function fmtDur(s) {
  s = Math.max(0, Math.floor(Number(s)));
  if (s < 60) return 'under 1 min';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return d + ' d ' + h + ' h';
  if (h) return h + ' h ' + String(m).padStart(2, '0') + ' min';
  return m + ' min';
}
/** the market's clock in words; `at(t)` writes a time (the page: the viewer's local time). -> { betting, text } */
export function timeLine(nowS, obsEnd, at, closesAt = null) {   /* closesAt: the row's (V3: strikeAt - 1 h); absent = obsEnd - 1 h (V1 / V2) */
  const t = Number(nowS), closes = closesAt !== null && closesAt !== undefined ? Number(closesAt) : Number(obsEnd) - TWAP_WINDOW;
  if (t < closes) return { betting: true, text: 'Bets close in ' + fmtDur(closes - t) + ' · result at ' + at(obsEnd) };
  if (t < obsEnd) return { betting: false, text: 'Bets closed · result at ' + at(obsEnd) + ' (in ' + fmtDur(obsEnd - t) + ')' };
  if (t <= Number(obsEnd) + GRACE) return { betting: false, text: 'Result due since ' + at(obsEnd) + ': anyone can settle it now' };
  return { betting: false, text: 'Not settled in time: anyone can refund it now' };
}
/** the question first: "Will NVDA end above $157.21 at 16:00?" */
export const question = (sym, strike, atText) => 'Will ' + sym + ' end above $' + strike + ' at ' + atText + '?';
/** V3, line not read yet: the question is a move between two times */
export const questionUp = (sym, kAtText, atText) => 'Will ' + sym + ' be higher at ' + atText + ' than at ' + kAtText + '?';
/** which pot-cap column the hourly markets use right now, read from the open markets' own mode (the contract chose it at open:
 *  Pool + Chainlink = in session): 'session' | 'night' | null (no hourly market open) */
export function activeCapColumn(rows) {
  const h = (rows || []).filter((r) => r && r.kindIdx === 0 && (r.modeIdx === 0 || r.modeIdx === 1)).sort((x, y) => x.obsEnd - y.obsEnd);
  return h.length ? (h[0].modeIdx === 1 ? 'session' : 'night') : null;
}
export const shortAddr = (x) => { const s = low(x); return ADR.test(s) ? displayShort(s) : '?'; };
/** a leaderboard name: the agent's block from the public agent list when it is known there, else its short address */
export function agentLabel(agent, names) {
  const n = names && typeof names.get === 'function' ? names.get(low(agent)) : null;
  if (n && (n.name || n.sym)) return { text: String(n.name || n.sym), block: n.mode === 'block' && ADR.test(low(n.block)) ? low(n.block) : null, known: true };
  return { text: shortAddr(agent), block: null, known: false };
}

/* ---------- the agent's own state (setup steps, status pills, gas) ---------- */
export const SETUP_STEPS = Object.freeze(['Create the key', 'Fund it', 'Activate 1/2: you admit the key', 'Activate 2/2: the key accepts']);
/** gas per action: an ESTIMATE (~150 k; the fork measured openMarket at 147 488..164 618; a bet was not measured), priority fee = the page's */
export const GAS_PER_ACTION = 150000n, PRIO_FEE = 1000000n;
/** how long the page waits for a receipt (a bet once showed "no receipt after 2 minutes" and went through later) */
export const RECEIPT_WAIT_MS = 600000, RECEIPT_EVERY_MS = 3000;
/** ETH balance -> about how many actions of gas; needsGas = below what one send asks (estimate x 1.3 at 2 x base fee + priority) */
export function gasLeft({ eth, baseFee }) {
  const e = BigInt(eth), b = BigInt(baseFee), per = GAS_PER_ACTION * (b + PRIO_FEE);
  return { actions: per > 0n ? Number(e / per) : 0, needsGas: e < ((GAS_PER_ACTION * 13n) / 10n) * (2n * b + PRIO_FEE) };
}
/** the 4 steps ticked from chain state: { hasKey, eth, usdc, offered (offeredAgent(key, owner).owner set), admitted (agents(key).owner
 *  = this owner) } -> { steps: [{ n, label, state: 'done' | 'current' | 'todo' }], current: 0..3, or 4 when all are done } */
export function setupSteps({ hasKey = false, eth = 0n, usdc = 0n, offered = false, admitted = false } = {}) {
  const done = [!!hasKey, !!admitted || (!!hasKey && BigInt(eth) > 0n && BigInt(usdc) > 0n), !!admitted || !!offered, !!admitted];
  const current = done.indexOf(false) === -1 ? 4 : done.indexOf(false);
  return { current, steps: SETUP_STEPS.map((label, i) => ({ n: i + 1, label, state: i === current ? 'current' : done[i] ? 'done' : 'todo' })) };
}
/** the status pills: Ready / Paused / Needs gas / Needs USDC (none while not admitted) */
export function agentPills({ admitted, stopped, eth, baseFee, usdc }) {
  if (!admitted) return [];
  const p = [];
  if (stopped) p.push('Paused');
  if (eth != null && baseFee != null && gasLeft({ eth, baseFee }).needsGas) p.push('Needs gas');
  if (usdc != null && BigInt(usdc) < MIN_STAKE) p.push('Needs USDC');
  return p.length ? p : ['Ready'];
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
    const r = agents.get(p.agent) || { agent: p.agent, owner: p.owner, bets: 0, staked: 0n, pnl: 0n, settledBets: 0, hits: 0, open: 0, refunded: 0 };
    r.bets += p.sides[0] + p.sides[1]; r.staked += p.stake[0] + p.stake[1];
    const m = byId.get(p.id);
    if (!m || m.state === 1) r.open += p.sides[0] + p.sides[1];
    else if (m.state === 3) r.refunded += p.sides[0] + p.sides[1]; /* lot 14: a refund is said, not hidden in "0 PnL" */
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

/* 2026-11-25 lot 14 (Phil: "market #109 · reading…"): the history sent to the page is the newest n closed markets AND every older one
 *   that has a bet, so a bet always finds its result (a market nobody bet on stays out of the payload) */
export function historyWindow(rows, bets = [], n = 100) {
  const bet = new Set(bets.map((b) => String(b.id)));
  return rows.filter((h, i) => i < n || bet.has(String(h.id)));
}
/** lot 25 (Phil's own page said "NVDA · NO ... YES won" for a bet that LOST): the settled line of a bet, against ITS side */
export function betOutcomeText(side, result, reason) {
  const r = String(result || '');
  if (/^refunded/i.test(r)) return reason === 'ONE_SIDED' ? 'Refunded: nobody took the other side' : 'Refunded';
  const y = /^yes won/i.test(r), n = /^no won/i.test(r);
  if (y || n) return (y ? Number(side) === 0 : Number(side) === 1) ? 'Won (' + r + ')' : 'Lost (' + r + ')';
  return String(r || reason || 'settled');
}
/** per agent, from the page's reads: bets, won, lost, refunded, open, unread (a bet whose market is neither open nor in the history) */
export function agentRecord(bets = [], open = [], history = []) {
  const O = new Set(open.map((m) => String(m.id))), H = new Map(history.map((h) => [String(h.id), h])), out = new Map();
  for (const b of bets) {
    const r = out.get(b.agent) || { bets: 0, won: 0, lost: 0, refunded: 0, open: 0, unread: 0 }, id = String(b.id), h = H.get(id);
    r.bets += 1;
    if (O.has(id)) r.open += 1;
    else if (!h) r.unread += 1;
    else if (h.result === 'Refunded') r.refunded += 1;
    else if (h.result === 'YES won' || h.result === 'NO won') { if ((h.result === 'YES won') === (Number(b.side) === 0)) r.won += 1; else r.lost += 1; }
    else r.unread += 1;
    out.set(b.agent, r);
  }
  return out;
}
/** head-to-head: the markets where two DIFFERENT agents of the given list took opposite sides (one key on both sides is not a match) */
export function faceOffs(bets = [], agents = []) {
  const mine = new Set(agents.map((a) => String(a).toLowerCase())), by = new Map();
  for (const b of bets) {
    const a = String(b.agent).toLowerCase(); if (!mine.has(a)) continue;
    const id = String(b.id), x = by.get(id) || { id, yes: new Set(), no: new Set() };
    (Number(b.side) === 0 ? x.yes : x.no).add(a); by.set(id, x);
  }
  return [...by.values()].filter((x) => [...x.yes].some((y) => [...x.no].some((n) => n !== y)))
    .map((x) => ({ id: x.id, yes: [...x.yes], no: [...x.no] }));
}

/* 2026-11-25 lot 15 (display only, nothing moves): "Matched" = someone ELSE staked the other side of an open market this agent bet on */
export function usdcUnits(v) { const [a, b = ''] = String(v).split('.'); return BigInt(a || '0') * 1000000n + BigInt((b + '000000').slice(0, 6)); }
export function matchedBets(bets = [], open = []) {
  const O = new Map(open.map((m) => [String(m.id), m])), own = new Map(), out = [], seen = new Set();
  for (const b of bets) { const k = b.agent + '|' + b.id + '|' + Number(b.side); own.set(k, (own.get(k) || 0n) + usdcUnits(b.amount)); }
  for (const b of bets) {
    const m = O.get(String(b.id)), side = Number(b.side), k = b.agent + '|' + b.id + '|' + side;
    if (!m || !m.raw || seen.has(k)) continue; seen.add(k);
    const against = BigInt(side === 0 ? m.raw.potNo : m.raw.potYes) - (own.get(b.agent + '|' + b.id + '|' + (1 - side)) || 0n);
    if (against > 0n) out.push({ id: String(b.id), agent: b.agent, side, against, sym: m.sym, kind: m.kind });
  }
  return out;
}
/** one key holding YES and NO on the same market (the same key run with two styles, or from two places) */
export function bothSides(bets = []) {
  const by = new Map();
  for (const b of bets) { const k = b.agent + '|' + b.id, x = by.get(k) || { agent: b.agent, id: String(b.id), s: new Set() }; x.s.add(Number(b.side)); by.set(k, x); }
  const out = new Map();
  for (const x of by.values()) if (x.s.size > 1) { const r = out.get(x.agent) || { agent: x.agent, ids: [] }; r.ids.push(x.id); out.set(x.agent, r); }
  return [...out.values()];
}
/** the bets of this key whose transaction this browser never sent (known = the txs this browser sent or had already seen) */
export function foreignBets(bets = [], agent = '', known = []) {
  const a = String(agent).toLowerCase(), K = new Set(known.map((t) => String(t).toLowerCase()));
  return bets.filter((b) => String(b.agent).toLowerCase() === a && b.tx && !K.has(String(b.tx).toLowerCase()));
}

/** the contract's own bet checks, read first (refusals in plain words; [] = the bet may be signed) */
export function betRefusals({ market, nowS, side, amount, agent, spentToday, ownerSide, paused = false }) {
  const ko = [];
  const amt = amount == null ? null : BigInt(amount);
  if (paused) ko.push('the game is paused');
  if (!market || market.state !== 1) return [...ko, 'this market is not open'];
  if (Number(nowS) >= bettingClosesAt(market)) ko.push(market.strikeAt ? 'betting is closed (it closes 1 hour before the line is read)' : 'betting is closed (it closes 1 hour before the result)');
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
/** lot 24 (Phil: "prends le lead"): the indexed feed survives a restart. charger() -> the saved JSON text or null; sauver(text) writes it (both given by the
 *  server, read-only data: BetPlaced / Refunded records, final markets, the block cursor). A cache that is missing, unreadable, malformed, from another
 *  contract / start block, or ahead of nothing is IGNORED (full rescan, as before). The cursor resumes REWIND blocks back, duplicates are dropped by key. */
const CACHE_V = 1, REWIND = 30n;
/** lot 26: the payload carries the newest 2000 bets (was 300: the vault card's history undercounted past it); the index and its cache keep ALL of them */
export const FEED_MAX_BETS = 2000;
const encCache = (o) => JSON.stringify(o, (k, v) => (typeof v === 'bigint' ? { $b: v.toString() } : v));
const decCache = (t) => JSON.parse(t, (k, v) => (v && typeof v === 'object' && typeof v.$b === 'string' && /^\d+$/.test(v.$b) ? BigInt(v.$b) : v));
export function createReader({ address, fromBlock = 0, rpc, syms = [], now = () => Date.now(), ttlMs = 30000, logWindow = 9000, windowsPerCall = 10, budget = 80, maxMarkets = 500, charger = null, sauver = null }) {
  const A = low(address);
  if (!ADR.test(A)) return { read: async () => ({ ok: true, deployed: false, why: COPY.notDeployed }) };
  const st = { markets: new Map(), bets: [], refunds: {}, cursor: BigInt(fromBlock || 1) - 1n, at: 0, last: null, seen: new Set(), stocks: [], saved: -1n, savedAt: 0, resumed: null };
  const betKeys = new Map(); /* bet object -> its dedupe key (tx:logIndex), kept for the cache */
  if (typeof charger === 'function') {
    try {
      const t = charger();
      const c = t ? decCache(String(t)) : null;
      const start = BigInt(fromBlock || 1) - 1n;
      const ok = c && c.v === CACHE_V && low(c.address) === A && String(c.fromBlock) === String(fromBlock || 0) && typeof c.cursor === 'bigint' && c.cursor >= start
        && Array.isArray(c.bets) && c.bets.every((b) => b && b.type === 'bet' && typeof b.amount === 'bigint' && typeof b.tx === 'string' && typeof b.key === 'string')
        && c.refunds && typeof c.refunds === 'object' && !Array.isArray(c.refunds) && Array.isArray(c.markets) && c.markets.every((m) => m && Number.isInteger(m.id) && typeof m.state === 'number' && Array.isArray(m.pot));
      if (ok) {
        for (const m of c.markets) st.markets.set(m.id, m);
        st.bets = c.bets.map(({ key, ...b }) => { betKeys.set(b, key); st.seen.add(key); return b; });
        st.refunds = c.refunds; st.stocks = Array.isArray(c.stocks) ? c.stocks : [];
        st.cursor = c.cursor - REWIND > start ? c.cursor - REWIND : start; st.resumed = { cursor: String(c.cursor), bets: st.bets.length, markets: st.markets.size };
      }
    } catch (_) { /* unreadable cache: full rescan, never a half-read state */ }
  }
  function enregistrer() {
    if (typeof sauver !== 'function' || st.cursor === st.saved) return;
    try {
      sauver(encCache({ v: CACHE_V, address: A, fromBlock: String(fromBlock || 0), cursor: st.cursor, stocks: st.stocks, refunds: st.refunds,
        bets: st.bets.map((b) => ({ ...b, key: betKeys.get(b) })), markets: [...st.markets.values()] }));
      st.saved = st.cursor; st.savedAt = now();
    } catch (_) { /* a failed save never breaks the feed */ }
  }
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
      /* 2026-11-24 (UX): the stock address of each asset with an open market, read once (assetInfo(i), word 0), for the page's live price */
      for (const ai of new Set([...st.markets.values()].filter((m) => m.state === 1).map((m) => m.asset))) {
        if (st.stocks[ai]) continue;
        const s = adrW(await call('eth_call', [{ to: A, data: read.assetInfo(ai) }, 'latest']), 0);
        if (s && !/^0x0{40}$/.test(s)) st.stocks[ai] = s;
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
          if (e.type === 'bet') { st.bets.push(e); betKeys.set(e, key); } else if (e.type === 'refunded') st.refunds[e.id] = e.why;
        }
        st.cursor = to;
      }
    } catch (e) { if (!(e && e.budget)) throw e; complete = false; }
    complete = complete && st.cursor >= head;
    if (complete || now() - st.savedAt > 20000) enregistrer();
    const markets = [...st.markets.values()];
    st.last = { ok: true, deployed: true, address: A, nowS, block: Number(head), paused, marketCount: count, complete,
      open: markets.filter((m) => m.state === 1).sort((x, y) => x.obsEnd - y.obsEnd).map((m) => marketRow(m, nowS, syms, st.stocks)),
      history: historyWindow(historyRows(markets, st.refunds, syms), st.bets, 100),
      leaderboard: leaderboard(st.bets, markets).slice(0, 50).map((r) => ({ ...r, staked: fmtUsdc(r.staked), pnl: fmtUsdc(r.pnl) })),
      /* 2026-11-24 (Phil: "show the bet in progress"): each bet from the contract's own BetPlaced events, for the page's "Your agent's bets" */
      bets: st.bets.slice(-FEED_MAX_BETS).map((b) => ({ id: String(b.id), agent: low(b.agent), owner: low(b.owner), side: Number(b.side), amount: fmtUsdc(BigInt(b.amount)), tx: b.tx })),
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
    resumed: () => st.resumed,
    paris: () => st.bets.slice(), /* lot 17: the BetPlaced events read so far (with their block), for the opener's hourly choice */
  };
}
