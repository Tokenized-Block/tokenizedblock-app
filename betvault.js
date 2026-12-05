/* betvault.js -- PURE (browser and Node): the 24/7 BetVault (D:\tmp\forge-betvault, NOT DEPLOYED, NOT AUDITED) -- selectors computed from
 *   their signatures (keccak.js, never typed), unsigned calldata, the caps rules, the env gate and planBet (the side and amount the keeper
 *   may bet for one vault on one market). The vault IS the agent key in PredictionMarketV1: the owner offers it (setAgent), the factory
 *   creates it and it accepts; the keeper can only placeBet within the vault's caps (<= 100 USDC per UTC day); the owner withdraws anytime.
 *   Used by betvault-keeper.js (server) and betvault-page.js (prediction.html). No key, no signature here. */
import { selecteur, topic } from './keccak.js';
import { autoPick, TWAP_WINDOW, MIN_STAKE, OWNER_SIDE_BPS, BPS, fmtUsdc, bettingClosesAt } from './prediction.js';

const SIGS = {
  /* factory */
  create: 'create(address,uint64,uint64,uint8)', vaultOf: 'vaultOf(address)', predict: 'predict(address)',
  /* vault */
  placeBet: 'placeBet(uint256,uint8,uint256)', deposit: 'deposit(uint256)', withdraw: 'withdraw(uint256)', withdrawAll: 'withdrawAll()',
  setPaused: 'setPaused(bool)', setKeeper: 'setKeeper(address)', setCaps: 'setCaps(uint64,uint64,uint8)', acceptAgent: 'acceptAgent()',
  keeper: 'keeper()', paused: 'paused()', style: 'style()', perBet: 'perBet()', perDay: 'perDay()', leftToday: 'leftToday()', OWNER: 'OWNER()',
  /* game (not in prediction.js) */
  claimFor: 'claimFor(uint256,address)', poolPriceAt: 'poolPriceAt(uint256,uint256)', twoFamilyAt: 'twoFamilyAt(uint256,uint256)',
};
/** the vault's and factory's custom errors in words (selectors computed from the Solidity signatures; unknown -> null, the raw text stays) */
const ERR_WORDS = { 'NotOwner()': 'only the vault owner can do this', 'NotKeeper()': 'only the named server keeper can bet from this vault', 'IsPaused()': 'the vault is paused',
  'Reentrancy()': 'refused by the reentrancy guard', 'BadConfig()': 'caps or style refused: per bet <= per day <= 100 USDC, and a style', 'BadAmount()': 'nothing to move: the amount is zero or the vault is empty',
  'PerBetCap()': 'above the per-bet cap of this vault', 'PerDayCap()': 'the daily cap of this vault is reached', 'TransferFailed()': 'the USDC transfer failed (balance or allowance)',
  'AlreadyCreated()': 'this wallet already has its 24/7 agent' };
export const BV_ERRORS = Object.freeze(Object.fromEntries(Object.entries(ERR_WORDS).map(([s, t]) => [selecteur(s).toLowerCase(), t])));
export function bvErrorText(msg) {
  for (const m of String(msg == null ? '' : msg).toLowerCase().match(/0x[0-9a-f]{8}(?![0-9a-f])/g) || []) if (BV_ERRORS[m]) return BV_ERRORS[m];
  return null;
}
export const BV_SEL = Object.freeze(Object.fromEntries(Object.entries(SIGS).map(([k, s]) => [k, selecteur(s).toLowerCase()])));
export const BV_TOPIC = Object.freeze({ VaultCreated: topic('VaultCreated(address,address,address,uint64,uint64,uint8)').toLowerCase() });

export const HARD_DAY_CAP = 100000000n; /* BetVault.HARD_DAY_CAP: 100 USDC per UTC day (Phil 2026-11-25) */
export const STYLES = Object.freeze(['none', 'follow', 'fade', 'balance']);
export const MIN_LEFT_S = 120; /* like AUTO.minLeftS: no bet in the last 2 minutes before betting closes */

const ADR = /^0x[0-9a-f]{40}$/;
const ZERO = '0x' + '0'.repeat(40);
const low = (x) => String(x == null ? '' : x).toLowerCase();
const h0 = (x) => low(x).replace(/^0x/, '');
const u = (n) => { const v = BigInt(n); if (v < 0n) throw new Error('negative'); return v.toString(16).padStart(64, '0'); };
const a = (x) => { if (!ADR.test(low(x))) throw new Error('not an address: ' + x); return h0(x).padStart(64, '0'); };
const word = (hex, i) => { const m = h0(hex).slice(64 * i, 64 * (i + 1)); return m.length === 64 && /^[0-9a-f]+$/.test(m) ? BigInt('0x' + m) : null; };
const adrW = (hex, i) => { const v = word(hex, i); return v === null ? null : '0x' + v.toString(16).padStart(40, '0'); };
const min = (...xs) => xs.reduce((m, x) => (x < m ? x : m));

/** the env gate: BETVAULT_FACTORY as a lowercase address, or null (absent, malformed or zero = the whole feature is off) */
export function factoryFromEnv(v) {
  const s = low(v).trim();
  return ADR.test(s) && s !== ZERO ? s : null;
}

/** null = acceptable caps, else why (the contract's own rules + the game's 0.10 USDC minimum stake) */
export function capsCheck({ perBet, perDay, style }) {
  const b = BigInt(perBet), d = BigInt(perDay);
  if (d > HARD_DAY_CAP) return 'the daily cap is at most 100 USDC';
  if (b > d) return 'one bet cannot exceed the daily cap';
  if (b < MIN_STAKE) return 'one bet is at least 0.10 USDC (the game minimum)';
  if (!Number.isInteger(Number(style)) || Number(style) < 0 || Number(style) > 3) return 'unknown style';
  return null;
}

/* ---------- unsigned calls ---------- */
export const bvData = Object.freeze({
  create: (keeper, perBet, perDay, style) => BV_SEL.create + a(keeper) + u(perBet) + u(perDay) + u(style),
  deposit: (amount) => BV_SEL.deposit + u(amount),
  withdraw: (amount) => BV_SEL.withdraw + u(amount),
  withdrawAll: () => BV_SEL.withdrawAll,
  setPaused: (p) => BV_SEL.setPaused + u(p ? 1 : 0),
  setKeeper: (k) => BV_SEL.setKeeper + a(k),
  setCaps: (perBet, perDay, style) => BV_SEL.setCaps + u(perBet) + u(perDay) + u(style),
  acceptAgent: () => BV_SEL.acceptAgent,
  placeBet: (id, side, amount) => {
    if (side !== 0 && side !== 1) throw new Error('side is 0 (YES) or 1 (NO)');
    if (BigInt(amount) <= 0n) throw new Error('amount must be > 0');
    return BV_SEL.placeBet + u(id) + u(side) + u(amount);
  },
  claimFor: (id, better) => BV_SEL.claimFor + u(id) + a(better),
});
export const bvRead = Object.freeze({
  vaultOf: (o) => BV_SEL.vaultOf + a(o), predict: (o) => BV_SEL.predict + a(o),
  keeper: () => BV_SEL.keeper, paused: () => BV_SEL.paused, style: () => BV_SEL.style, perBet: () => BV_SEL.perBet, perDay: () => BV_SEL.perDay,
  leftToday: () => BV_SEL.leftToday, owner: () => BV_SEL.OWNER,
  poolPriceAt: (assetId, t) => BV_SEL.poolPriceAt + u(assetId) + u(t), twoFamilyAt: (assetId, t) => BV_SEL.twoFamilyAt + u(assetId) + u(t),
});

/* ---------- decoding ---------- */
export const decodeWord = (hex) => word(hex, 0);
export const decodeAddress = (hex) => adrW(hex, 0);
/** poolPriceAt / twoFamilyAt -> price e8, or null when ok = false */
export function decodePrice(hex) { const ok = word(hex, 0), p = word(hex, 1); return ok === 1n && p !== null && p > 0n ? p : null; }
/** VaultCreated(owner indexed, vault indexed, keeper, perBet, perDay, style) -> object, or null */
export function decodeVaultCreated(l) {
  const t = (l && Array.isArray(l.topics) ? l.topics : []).map(low);
  if (t[0] !== BV_TOPIC.VaultCreated || t.length !== 3) return null;
  const k = adrW(l.data, 0), b = word(l.data, 1), d = word(l.data, 2), s = word(l.data, 3);
  if (k === null || b === null || d === null || s === null) return null;
  return { owner: '0x' + t[1].slice(26), vault: '0x' + t[2].slice(26), keeper: k, perBet: b, perDay: d, style: Number(s), block: l.blockNumber };
}

/** the keeper's decision for ONE vault on ONE market: { side, amount } or { skip: why }.
 *  vault: { keeper, paused, style, perBet, leftToday, admitted, stopped, agentPerBet, agentLeft } (read on chain right before);
 *  market: decoded market(id); priceE8: the game's own price now (poolPriceAt / twoFamilyAt), null when not read;
 *  stake: the vault's [YES, NO] stake on this market; ownerSide: its owner's [YES, NO] on this market.
 *  amount = min(vault perBet, vault left today, market agent perBet, market agent left today, side room (cap/2), owner room (25 % of cap)). */
export function planBet({ vault: v, me, market: m, nowS, priceE8, stake = [0n, 0n], ownerSide = [0n, 0n], pastE8 = null }) {
  if (!v || low(v.keeper) !== low(me)) return { skip: 'not this keeper' };
  if (v.paused) return { skip: 'paused by its owner' };
  if (!v.admitted) return { skip: 'not admitted in the game' };
  if (v.stopped) return { skip: 'stopped in the game by its owner' };
  const style = STYLES[Number(v.style)];
  if (!style || style === 'none') return { skip: 'no style' };
  if (!m || m.state !== 1) return { skip: 'market not open' };
  if (Number(nowS) >= bettingClosesAt({ ...m, obsEnd: Number(m.obsEnd), strikeAt: m.strikeAt ? Number(m.strikeAt) : null }) - MIN_LEFT_S) return { skip: 'betting closed' };   /* V3: strikeAt - 1 h */
  if (BigInt(stake[0]) + BigInt(stake[1]) > 0n) return { skip: 'already bet on this market' };
  if (priceE8 === null || priceE8 === undefined) return { skip: 'price not read' };
  const pick = autoPick({ price: Number(BigInt(priceE8)) / 1e8, strikeE8: m.strike, modeIdx: m.mode, style, potYes: m.pot[0], potNo: m.pot[1],
    pastPrice: pastE8 === null || pastE8 === undefined ? null : Number(BigInt(pastE8)) / 1e8 /* V3: the same price TREND_LOOKBACK_S ago */ });
  if (pick.side === null) return { skip: pick.why };
  const s = pick.side, cap = BigInt(m.cap);
  const sideRoom = cap / 2n - BigInt(m.pot[s]);
  const ownerRoom = (cap * OWNER_SIDE_BPS) / BPS - BigInt(ownerSide[s]);
  const amount = min(BigInt(v.perBet), BigInt(v.leftToday), BigInt(v.agentPerBet ?? v.perBet), BigInt(v.agentLeft ?? v.leftToday), sideRoom, ownerRoom);
  if (amount < MIN_STAKE) return { skip: 'no room left (caps or pot)' };
  return { side: s, amount };
}

/* ---------- the page card's states (Phil's live test 2026-11-25, game685: after create the dashboard looked like the setup again, and
 *   after Pause no Resume showed: a re-read through the wallet right after the receipt can come from a node that has not seen that block) ---------- */
/** the block tag to read at: the wallet node's head once it has reached the last receipt's block (minBlock), else null = wait */
export function bvReadTag(headHex, minBlock = 0n) {
  if (!/^0x[0-9a-f]+$/i.test(String(headHex || ''))) return null;
  const h = BigInt(headHex);
  return h >= BigInt(minBlock) ? '0x' + h.toString(16) : null;
}
/** the read shows what the last transaction wrote: every key of expect equals cur's (no expect = settled) */
export function bvSettled(cur, expect) {
  if (!expect) return true;
  return Object.keys(expect).every((k) => (cur && typeof cur[k] === 'string' ? low(cur[k]) === low(expect[k]) : cur && cur[k] === expect[k]));
}
/** the vault this owner just created, from the create receipt's VaultCreated (emitted by the factory), or null */
export function bvVaultFromReceipt(r, factory, owner) {
  for (const l of (r && Array.isArray(r.logs) ? r.logs : [])) {
    if (low(l.address) !== low(factory)) continue;
    const e = decodeVaultCreated(l);
    if (e && low(e.owner) === low(owner) && ADR.test(low(e.vault))) return low(e.vault);
  }
  return null;
}
/** this vault's bets in the /api/prediction/markets feed: { count, last: newest first (at most 5) } */
export function bvVaultBets(bets, vault) {
  const mine = (Array.isArray(bets) ? bets : []).filter((b) => b && low(b.agent) === low(vault));
  return { count: mine.length, last: mine.slice(-5).reverse() };
}
/** the vault's compact history from the game's own feed (bets + open + history + leaderboard), real numbers only. Never a guess: a result the feed
 *  does not give counts as "open". refunded = the stake came back (one-sided / unreadable), won/lost from the market's result against the bet's side. */
export function bvHistory(bets, open, history, board, vault) {
  const mine = (Array.isArray(bets) ? bets : []).filter((b) => b && low(b.agent) === low(vault));
  const hist = new Map((Array.isArray(history) ? history : []).map((h) => [String(h.id), h]));
  const openRows = new Map((Array.isArray(open) ? open : []).map((o) => [String(o.id), o]));
  let won = 0, lost = 0, refunded = 0, refundedMicro = 0n, staked = 0n, nOpen = 0, unread = 0, lockedMicro = 0n, matched = 0, next = null; const settled = [];
  for (const b of mine) {
    const micro = BigInt(Math.round(Number(b.amount) * 1e6)); staked += micro;
    const h = hist.get(String(b.id));
    if (!h) {
      const o = openRows.get(String(b.id));
      if (!o) { unread += 1; continue; }
      nOpen += 1; lockedMicro += micro;
      const opp = o.raw ? BigInt(Number(b.side) === 0 ? o.raw.potNo : o.raw.potYes) : 0n; /* matched = the OTHER side already has stake */
      if (opp > 0n) matched += 1;
      if (o.resultIn && (next === null || Number(o.obsEnd) < next.end)) next = { end: Number(o.obsEnd), in: String(o.resultIn) };
      continue;
    }
    const r = String(h.result || '');
    settled.push(String(b.id));
    if (/^refunded/i.test(r)) { refunded += 1; refundedMicro += micro; }
    else if (/^yes won/i.test(r)) { if (Number(b.side) === 0) won += 1; else lost += 1; }
    else if (/^no won/i.test(r)) { if (Number(b.side) === 1) won += 1; else lost += 1; }
  }
  const row = (Array.isArray(board) ? board : []).find((a) => a && low(a.agent) === low(vault));
  return { bets: mine.length, won, lost, refunded, refundedUsdc: fmtUsdc(refundedMicro), staked: fmtUsdc(staked), open: nOpen, unread, lockedUsdc: fmtUsdc(lockedMicro), matched, nextIn: next ? next.in : null,
    pnl: row && row.pnl != null ? String(row.pnl) : null, settledIds: settled };
}
/** the one line under the bets: counts and money, plus the payouts still waiting to be claimed back into the vault (read on chain by the page) */
export function bvHistoryText(h, waiting = null) {
  if (!h || !h.bets) return '';
  const parts = [h.bets + ' bets · ' + h.open + ' open · ' + h.won + ' won · ' + h.lost + ' lost · ' + h.refunded + ' refunded' + (h.refunded ? ' (' + h.refundedUsdc + ' USDC back)' : '')];
  if (h.pnl !== null && h.won + h.lost > 0) parts.push('profit on settled markets ' + (Number(h.pnl) > 0 ? '+' : '') + h.pnl + ' USDC');
  if (h.unread) parts.push(h.unread + ' not read yet');
  if (waiting === 0) parts.push('nothing waiting to be claimed: every settled payout is back in the vault');
  else if (waiting > 0) parts.push(waiting + ' payout' + (waiting > 1 ? 's' : '') + ' waiting: the server claims them into your vault within minutes');
  return 'History: ' + parts.join(' · ') + '.';
}
/** the open bets of the vault: what is locked, how many have an opponent, when the next result comes (real feed values; '' when none is open) */
export function bvOpenText(h) {
  if (!h || !h.open) return '';
  return 'Open bets: ' + h.open + ' · ' + h.lockedUsdc + ' USDC locked until their results' + (h.matched ? ' · ' + h.matched + ' matched (an opponent is on the other side)' : ' · none matched yet') + (h.nextIn ? ' · next result in ' + h.nextIn : '') + '.';
}
/* 2026-11-27 (Phil t1052u): the keeper's reason ("nothing to bet (20 price not read, 16 Daily/Weekly with no opponent yet)", betvault-keeper.js)
 *   is said in plain words on the card. Words only: the counts are the server's, and a reason this table does not know is shown as it is. */
const WAIT_WORDS = {
  'price not read': ['price not published yet', 'prices not published yet'],
  'Daily/Weekly with no opponent yet': ['Daily/Weekly market with no opponent yet', 'Daily/Weekly markets with no opponent yet'],
  'market not open': ['market not open yet', 'markets not open yet'],
  'betting closed': ['market closed for new bets', 'markets closed for new bets'],
  'daily cap reached': ['vault at today’s limit', 'vaults at today’s limit'],
  'US market holiday': ['market closed for a US holiday', 'markets closed for a US holiday'],
  'no room left (caps or pot)': ['market with no room within the limits', 'markets with no room within the limits'],
};
export function bvWaitingText(w) {
  const s = String(w || '').trim(); if (!s) return '';
  const m = /^nothing to bet(?: \((.*))?$/.exec(s);
  if (!m) return s;
  const parts = String(m[1] || '').replace(/\)$/, '').split(',').map((p) => {
    const q = /^(\d+) (.+)$/.exec(p.trim()); if (!q) return null;
    const n = Number(q[1]), wd = WAIT_WORDS[q[2]];
    return wd ? n + ' ' + wd[n === 1 ? 0 : 1] : n + ' ' + q[2];
  }).filter(Boolean);
  return 'waiting for markets' + (parts.length ? ': ' + parts.join(', ') : '');
}
/** the server's own heartbeat, from /api/prediction/betvault: real values only */
export function bvServerText(cfg) {
  if (!cfg || cfg.keeperState !== 'ON') return cfg && cfg.keeperState ? 'Server: ' + cfg.keeperState + '.' : '';
  return 'Server: running' + (cfg.lastAt ? ' · last action ' + String(cfg.lastAt).slice(11, 16) + ' UTC (' + cfg.lastKind + ')' : ' · no action since its last restart') + (cfg.waiting ? ' · ' + bvWaitingText(cfg.waiting) : '') + '.';
}
const STYLE_WORDS = ['none', 'Follow: the price stays on its side', 'Fade: the price crosses back', 'Balance: takes the emptier side'];
/** what the dashboard shows for a vault that exists: status, the rows, the next step, and each button's label and note */
export function bvView(cur, keeper) {
  const on = !!keeper && low(cur.keeper) === low(keeper);
  const status = !cur.admitted ? 'not admitted' : cur.stopped ? 'stopped in the game' : cur.paused ? 'paused' : on ? 'running' : 'server stopped';
  const statusText = {
    running: 'Running 24/7: the server bets for you within your caps, even with this page closed.',
    paused: 'Paused: no bet is placed. Press Resume betting to start again.',
    'server stopped': '24/7 is off: the server cannot bet from your vault. Press Turn 24/7 back on to restart.',
    'stopped in the game': 'Stopped in the game: the game refuses its bets. Press Resume in the game to allow them again.',
    'not admitted': 'Not admitted in the game yet: the game refuses its bets.',
  }[status];
  const needDeposit = BigInt(cur.bal || 0n) === 0n;
  const rows = [['Status', status], ['In the vault', fmtUsdc(cur.bal) + ' USDC'], ['Left today', fmtUsdc(cur.left) + ' of ' + fmtUsdc(cur.perDay) + ' USDC'],
    ['Max per bet', fmtUsdc(cur.perBet) + ' USDC'], ['Style', STYLE_WORDS[cur.style] || 'none']];
  return {
    status, statusText, rows, needDeposit,
    next: needDeposit ? 'Add USDC so your agent can bet (it bets nothing while the vault is empty).'
      : status === 'running' && BigInt(cur.bal || 0n) < MIN_STAKE ? 'Waiting for refunds or winnings; add USDC to keep betting. (The free balance is below the 0.10 USDC minimum bet.)' : '',
    pauseLabel: cur.paused ? 'Resume betting' : 'Pause betting',
    pauseNote: cur.paused ? 'Your agent is paused. Resume betting starts it again.' : 'Pause stops new bets; you can resume any time.',
    keeperLabel: on ? 'Turn off 24/7' : 'Turn 24/7 back on',
    keeperNote: on ? 'Turn off 24/7 removes the server\'s right to bet from your vault. You can undo it: Turn 24/7 back on.' : 'The server cannot bet from your vault now. Turn 24/7 back on gives it back that right.',
    gameRestart: !!cur.stopped,
  };
}

/** Change limits (Phil t1024u): the vault caps (setCaps, style kept; the contract refuses > 100 USDC a day) and the game's caps for this agent
 *  (setAgent by its owner, same agent vault) bound every bet together, so both move. -> { why } or { vault, market } = which to sign */
export function bvLimitsPlan(cur, perBet, perDay) {
  const b = BigInt(perBet), d = BigInt(perDay);
  const why = capsCheck({ perBet: b, perDay: d, style: cur.style });
  if (why) return { why };
  const market = cur.agentPerBet !== b || cur.agentPerDay !== d;
  const vault = cur.perBet !== b || cur.perDay !== d;
  if (!vault && !market) return { why: 'limits unchanged' };
  if (market && (!ADR.test(low(cur.agentVault)) || low(cur.agentVault) === ZERO)) return { why: 'the game caps cannot be changed: agent vault unknown' };
  return { vault, market };
}
