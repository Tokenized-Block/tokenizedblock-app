/* agent-vault.js -- the 24/7 agent's shared, PURE half (browser page AND server keeper): calldata, decoding, the session rebuilt from the
 *   vault's events, the page conditions P1, P2, P4, P5 of SPEC section 11.3 (D:\tmp\forge-agentvault\SPEC.md), the brain run on a vault, the
 *   decision record and its hash, and the copy the visitor reads.
 * The contract: AgentVault / AgentVaultFactory (D:\tmp\forge-agentvault\contracts, ABI in out/). Every signature below is checked against
 *   that ABI by test-agent-vault-20261122.mjs.
 * No DOM, no network, no key: callers read the chain and hand the raw answers in. */
import { selecteur, topic, keccak256, keccak256Hex } from './keccak.js';
import { ordreAgent } from './agent-bloc.js';

const ADR = /^0x[0-9a-f]{40}$/;
const bas = (x) => String(x == null ? '' : x).toLowerCase();
const strip = (h) => String(h || '').replace(/^0x/i, '');

/* ── the contract's fixed limits (AgentVault.sol Limits, lines 32-62) ── */
export const LIMITS = Object.freeze({
  MIN_COOLDOWN: 3600, MAX_COOLDOWN: 7 * 86400, MAX_TRADES_PER_DAY: 24, MAX_SLIPPAGE_BPS: 300, MIN_STOP_LOSS_BPS: 100, MAX_STOP_LOSS_BPS: 2000,
  MIN_REVERSE_DELAY: 6 * 3600, MAX_REVERSE_DELAY: 7 * 86400, MAX_ANCHOR_DRIFT_TICKS: 1000, MIN_TRADE_USDC: 1000000n, STOCK_DUST: 1000000n,
});
export const STATUS = Object.freeze(['Idle', 'Running', 'Paused', 'Stopped']);
export const STOP_REASON = Object.freeze(['OWNER', 'LOSS', 'UNPRICED_WITHDRAW']);
export const MAX_U64 = (1n << 64n) - 1n;
/* copied (the test checks they stay EQUAL to their sources): USDC = fly-guard.js:12; the Aerodrome CL factory = calldata-aerodrome.js:43
 *   (FACTORY_AERODROME_CL). Those modules are not imported here: the page would pull their whole import chain. */
export const USDC_VAULT = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
export const CL_FACTORY_AERODROME = '0xf8f2eb4940cfe7d13603dddd87f123820fc061ef';
export const DEC_USDC = 6, DEC_STOCK = 8;

/* ── signatures ── */
const CAPS_T = '(uint128,uint128,uint8,uint16,uint16,uint32,uint32)';
export const SIG = Object.freeze({
  trade: 'trade(bool,uint256,uint256,uint256,bytes32)', checkStop: 'checkStop()', state: 'state()',
  FACTORY: 'FACTORY()', OWNER: 'OWNER()', STOCK: 'STOCK()', USDC: 'USDC()', CL_FACTORY: 'CL_FACTORY()', POOL: 'POOL()', rootAnchor: 'rootAnchor()',
  predict: 'predict(address,address)', INIT_CODE_HASH: 'INIT_CODE_HASH()', KEEPER: 'KEEPER()', poolOf: 'poolOf(address)',
  create: 'create(address,int24,' + CAPS_T + ')', deposit: 'deposit(uint256)', start: 'start()', pause: 'pause()',
  withdraw: 'withdraw(address,uint256)', withdrawAll: 'withdrawAll()', setCaps: 'setCaps(' + CAPS_T + ')', setKeeper: 'setKeeper(address)',
  approve: 'approve(address,uint256)', allowance: 'allowance(address,address)', balanceOf: 'balanceOf(address)',
});
export const SEL = Object.freeze(Object.fromEntries(Object.entries(SIG).map(([k, s]) => [k, selecteur(s).toLowerCase()])));
export const EVENT_SIG = Object.freeze({
  VaultCreated: 'VaultCreated(address,address,address,address)', Deposited: 'Deposited(uint256,uint256)', Started: 'Started(uint256,int24)',
  Paused: 'Paused()', Stopped: 'Stopped(uint8,bool,uint256,uint256)', CapsSet: 'CapsSet(' + CAPS_T + ')', KeeperSet: 'KeeperSet(address,address)',
  Traded: 'Traded(bool,uint256,uint256,int24,int24,int24,int24,uint256,uint256,bytes32)', Withdrawn: 'Withdrawn(address,uint256,bool,uint256)',
});
export const TOPIC = Object.freeze(Object.fromEntries(Object.entries(EVENT_SIG).map(([k, s]) => [k, topic(s).toLowerCase()])));
const TOPIC_NOM = Object.fromEntries(Object.entries(TOPIC).map(([k, t]) => [t, k]));

/* the vault's custom errors, by what the keeper must do with them (SPEC 4.2: a revert = the hour is skipped, no funds move).
 *   FINAL: the same call can never pass until the vault itself changes (status, keeper, caps, balances): never retried on that state.
 *   MARKET: the pool's price or depth refused it this hour: retried next hour, never within the same hour. */
export const ERREURS_FINALES = Object.freeze(['NotKeeper()', 'NotRunning()', 'BadStatus()', 'InsufficientBalance()', 'PerTradeCap(uint256)', 'DustTrade(uint256)',
  'ZeroAmount()', 'ZeroMinOut()', 'BadCaps()', 'NotOwner()', 'BadPool()', 'BalanceDrift()', 'MulDivOverflow()', 'BadCallback()', 'Reentrancy()', 'TransferFailed()']);
export const ERREURS_ATTENTE = Object.freeze(['Cooldown(uint256)', 'ReverseTooSoon(uint256)', 'DailyTradesCap()', 'VolumeCap(uint256)', 'Expired()', 'LossLimit(uint256,uint256)']);
export const ERREURS_MARCHE = Object.freeze(['PriceDeviation(int24,int24)', 'TwapDivergence(int24,int24)', 'StalePool(uint256)', 'PoolTooThin(uint256)', 'PoolShareCap(uint256)',
  'TooLittleOut(uint256,uint256)', 'FeeTooHigh(uint256)', 'Unpriceable()', 'AnchorDrift(int24,int24,int24)', 'AnchorMoved(int24,int24)', 'PartialFill()', 'TickOutOfRange()']);
const CLASSE_ERREUR = Object.fromEntries([...ERREURS_FINALES.map((e) => [e, 'FINAL']), ...ERREURS_ATTENTE.map((e) => [e, 'WAIT']), ...ERREURS_MARCHE.map((e) => [e, 'MARKET'])]
  .map(([e, c]) => [selecteur(e).toLowerCase(), { nom: e.split('(')[0], classe: c }]));
/** the vault error a node's revert names (its data, or a message that holds the selector or the name); null when none is recognised */
export function erreurDuRevert(e) {
  const d = String((e && (e.data && (e.data.data || e.data))) || '') + ' ' + String((e && e.message) || e || '');
  for (const s of (d.toLowerCase().match(/0x[0-9a-f]{8}/g) || [])) if (CLASSE_ERREUR[s]) return CLASSE_ERREUR[s];
  for (const v of Object.values(CLASSE_ERREUR)) if (new RegExp('\\b' + v.nom + '\\b').test(d)) return v;
  return null;
}

/* ── ABI words ── */
const u256 = (n) => { const b = BigInt(n); if (b < 0n || b >= (1n << 256n)) throw new Error('uint out of range'); return b.toString(16).padStart(64, '0'); };
const i256 = (n) => { const b = BigInt(n); return (b < 0n ? (1n << 256n) + b : b).toString(16).padStart(64, '0'); };
const adrW = (a) => { const x = bas(a); if (!ADR.test(x)) throw new Error('bad address'); return x.slice(2).padStart(64, '0'); };
const motDe = (hex, i) => { const s = strip(hex); const m = s.slice(64 * i, 64 * (i + 1)); if (m.length !== 64 || !/^[0-9a-fA-F]+$/.test(m)) throw new Error('short answer'); return BigInt('0x' + m); };
const signe = (w) => (w >= (1n << 255n) ? w - (1n << 256n) : w);
const adrDe = (w) => '0x' + (w & ((1n << 160n) - 1n)).toString(16).padStart(40, '0');
export const word = { u256, i256, adr: adrW };
export function decodeAddress(hex) { return adrDe(motDe(hex, 0)); }
export function decodeUint(hex, i = 0) { return motDe(hex, i); }
export function decodeInt(hex, i = 0) { return signe(motDe(hex, i)); }

/* ── calldata ── */
function capsWords(c) {
  return [u256(c.perTradeUsdc), u256(c.volume24hUsdc), u256(c.tradesPerDay), u256(c.stopLossBps), u256(c.slippageBps), u256(c.cooldown), u256(c.reverseDelay)].join('');
}
export const calldata = Object.freeze({
  trade: ({ buy, amountIn, keeperMinOut, deadline, decisionHash }) => {
    const h = bas(decisionHash);
    if (!/^0x[0-9a-f]{64}$/.test(h)) throw new Error('decisionHash: 32 bytes');
    return SEL.trade + u256(buy ? 1 : 0) + u256(amountIn) + u256(keeperMinOut) + u256(deadline) + h.slice(2);
  },
  checkStop: () => SEL.checkStop,
  state: () => SEL.state,
  predict: (owner, stock) => SEL.predict + adrW(owner) + adrW(stock),
  create: (stock, tickSpacing, caps) => SEL.create + adrW(stock) + i256(tickSpacing) + capsWords(caps),
  deposit: (amount) => SEL.deposit + u256(amount),
  start: () => SEL.start, pause: () => SEL.pause, withdrawAll: () => SEL.withdrawAll,
  withdraw: (token, amount) => SEL.withdraw + adrW(token) + u256(amount),
  setCaps: (caps) => SEL.setCaps + capsWords(caps),
  approve: (spender, amount) => SEL.approve + adrW(spender) + u256(amount),
  allowance: (owner, spender) => SEL.allowance + adrW(owner) + adrW(spender),
  balanceOf: (a) => SEL.balanceOf + adrW(a),
});
/** the ONLY calls the keeper may ever send: trade(...) and checkStop(), with their exact lengths. Throws otherwise. */
export const KEEPER_SELECTORS = Object.freeze([SEL.trade, SEL.checkStop]);
export function assertKeeperCalldata(data) {
  const d = bas(data);
  if (d.startsWith(SEL.trade) && d.length === 10 + 64 * 5) {
    const b = BigInt('0x' + d.slice(10, 74));
    if (b > 1n) throw new Error('keeper: trade(bool…) with a bool that is not 0 or 1');
    return 'trade';
  }
  if (d === SEL.checkStop) return 'checkStop';
  throw new Error('keeper: only trade(bool,uint256,uint256,uint256,bytes32) and checkStop() are ever sent');
}

/* ── state() (AgentVault.State, 27 static words, returned inline) ── */
export function decodeState(hex) {
  const w = (i) => motDe(hex, i);
  const caps = { perTradeUsdc: w(1), volume24hUsdc: w(2), tradesPerDay: Number(w(3)), stopLossBps: Number(w(4)), slippageBps: Number(w(5)), cooldown: Number(w(6)), reverseDelay: Number(w(7)) };
  const status = Number(w(0));
  if (!(status >= 0 && status <= 3)) throw new Error('state: unknown status');
  return {
    status, statusName: STATUS[status], caps, keeper: adrDe(w(8)), base: w(9), usdcBalance: w(10), stockBalance: w(11), priced: w(12) === 1n,
    valueAtTwap: w(13), twapTick: Number(signe(w(14))), lastTradeAt: w(15), lastDir: Number(w(16)), tradesToday: Number(w(17)), volume24h: w(18),
    nextTradeAt: w(19), tradeCount: w(20), nextReverseAt: w(21), longPriced: w(22) === 1n, longTwapTick: Number(signe(w(23))), anchored: w(24) === 1n,
    anchorTick: Number(signe(w(25))),
  };
}
/* 26 words: status 0, caps 1-7, keeper 8, base 9, usdcBalance 10, stockBalance 11, priced 12, valueAtTwap 13, twapTick 14, lastTradeAt 15,
 *   lastDir 16, tradesToday 17, volume24h 18, nextTradeAt 19, tradeCount 20, nextReverseAt 21, longPriced 22, longTwapTick 23, anchored 24,
 *   anchorTick 25 (AgentVault.sol struct State, lines ~110-130; the order is checked against the ABI by the test) */
export const STATE_WORDS = 26;

/** the loss rule's threshold (USDC raw) and whether it is hit now (only when the value is measured) */
export function lossThreshold(st) { return st.base * BigInt(10000 - st.caps.stopLossBps) / 10000n; }
export function lossHit(st) { return st.status === 1 && st.priced && st.base > 0n && st.valueAtTwap <= lossThreshold(st); }

/* ── events ── */
export function decodeLog(log) {
  const t0 = bas(log && log.topics && log.topics[0]);
  const nom = TOPIC_NOM[t0];
  if (!nom) return null;
  const d = log.data || '0x', w = (i) => motDe(d, i), ti = (i) => adrDe(BigInt(log.topics[i]));
  const base = { name: nom, address: bas(log.address), blockNumber: Number(BigInt(log.blockNumber || 0)), logIndex: Number(BigInt(log.logIndex || 0)), txHash: bas(log.transactionHash),
    time: log.blockTimestamp != null ? Number(BigInt(log.blockTimestamp)) : null };
  switch (nom) {
    case 'VaultCreated': return { ...base, owner: ti(1), stock: ti(2), vault: adrDe(w(0)), pool: adrDe(w(1)) };
    case 'Deposited': return { ...base, amount: w(0), baseAfter: w(1) };
    case 'Started': return { ...base, base: w(0), anchorTick: Number(signe(w(1))) };
    case 'Paused': return base;
    case 'Stopped': return { ...base, reason: STOP_REASON[Number(w(0))] || 'UNKNOWN', measured: w(1) === 1n, value: w(2), base: w(3) };
    case 'CapsSet': return { ...base, caps: { perTradeUsdc: w(0), volume24hUsdc: w(1), tradesPerDay: Number(w(2)), stopLossBps: Number(w(3)), slippageBps: Number(w(4)), cooldown: Number(w(5)), reverseDelay: Number(w(6)) } };
    case 'KeeperSet': return { ...base, oldKeeper: ti(1), newKeeper: ti(2) };
    case 'Traded': return { ...base, buy: w(0) === 1n, amountIn: w(1), amountOut: w(2), twapTick: Number(signe(w(3))), longTwapTick: Number(signe(w(4))), spotTick: Number(signe(w(5))),
      floorTick: Number(signe(w(6))), fee: w(7), valueAfter: w(8), decisionHash: '0x' + strip(d).slice(64 * 9, 64 * 10).toLowerCase() };
    case 'Withdrawn': return { ...base, token: ti(1), amount: w(0), ok: w(1) === 1n, baseAfter: w(2) };
    default: return null;
  }
}

/**
 * The session, rebuilt from the vault's own events (SPEC 4.4), oldest first. Pure.
 * logs: raw eth_getLogs entries of the vault (any order); vault, stock, usdc: lowercase addresses.
 * -> { events (decoded, sorted), trades, deposited (USDC raw), withdrawnUsdc, withdrawnStock, held (stock raw by events), cost (USDC
 *      dollars paid for what is still held, for the brain's take-gain / cut-loss rule), lastStop, running (by events), rejected (logs
 *      not from this vault or not decoded) }
 */
export function rebuildSession(logs, { vault, stock, usdc } = {}) {
  const v = bas(vault), s = bas(stock), u = bas(usdc);
  const events = [], rejected = [];
  for (const l of Array.isArray(logs) ? logs : []) {
    let e = null;
    try { e = decodeLog(l); } catch (_) { e = null; }
    if (!e || (v && e.address !== v) || e.name === 'VaultCreated') { rejected.push(l); continue; }
    events.push(e);
  }
  events.sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
  const seen = new Set(), uniq = [];
  for (const e of events) { const k = e.txHash + ':' + e.logIndex; if (!seen.has(k)) { seen.add(k); uniq.push(e); } }
  let held = 0n, cost = 0, deposited = 0n, withdrawnUsdc = 0n, withdrawnStock = 0n, lastStop = null, status = 'Idle', lastStart = null;
  const trades = [];
  const reduce = (out) => { if (held <= 0n) { held = 0n; cost = 0; return; } const f = Number(out > held ? held : out) / Number(held); cost = cost * (1 - f); held -= out > held ? held : out; if (held === 0n) cost = 0; };
  for (const e of uniq) {
    if (e.name === 'Deposited') deposited += e.amount;
    else if (e.name === 'Started') { status = 'Running'; lastStart = e; }
    else if (e.name === 'Paused') status = 'Paused';
    else if (e.name === 'Stopped') { status = 'Stopped'; lastStop = e; }
    else if (e.name === 'Traded') {
      trades.push(e);
      if (e.buy) { held += e.amountOut; cost += Number(e.amountIn) / 1e6; } else reduce(e.amountIn);
    } else if (e.name === 'Withdrawn') {
      if (e.token === u) withdrawnUsdc += e.amount;
      else if (e.token === s) { withdrawnStock += e.amount; reduce(e.amount); }
    }
  }
  return { events: uniq, trades, deposited, withdrawnUsdc, withdrawnStock, held, cost, lastStop, lastStart, status, rejected };
}

/* ── CREATE2 and the page condition P4 (SPEC 3.2-bis, 11.3; REVIEW5 R5-1) ── */
const octets = (h) => { const s = strip(h); if (s.length % 2) throw new Error('odd hex'); return Uint8Array.from(s.match(/../g) || [], (x) => parseInt(x, 16)); };
export function saltOf(owner, stock) { return keccak256Hex(octets(adrW(owner) + adrW(stock))); }
export function create2Address(factory, salt, initCodeHash) {
  const h = keccak256(octets('ff' + strip(bas(factory)) + strip(salt) + strip(initCodeHash)));
  return '0x' + [...h.subarray(12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/**
 * P4: the page accepts a vault ONLY when it is the canonical factory's own (SPEC 11.3 P4) and every immutable is the expected one
 *   (REVIEW5: "check-deploy --vault in page form"). r = raw answers: { predict, initCodeHash, code, FACTORY, OWNER, STOCK, USDC, CL_FACTORY, POOL }
 *   (hex words / code). want = { factory, user, stock, usdc, clFactory, pool }. -> { ok, vault, why }
 */
export function checkP4(r, want) {
  const f = bas(want.factory), user = bas(want.user), stock = bas(want.stock);
  if (!ADR.test(f)) return { ok: false, vault: null, why: 'no canonical factory' };
  let predict;
  try { predict = decodeAddress(r.predict); } catch (_) { return { ok: false, vault: null, why: 'the factory did not answer predict()' }; }
  let local = null;
  try { local = create2Address(f, saltOf(user, stock), '0x' + strip(r.initCodeHash).slice(0, 64)); } catch (_) { local = null; }
  if (!local || local !== predict) return { ok: false, vault: predict, why: 'the factory\'s predicted address is not the CREATE2 address of (you, this stock)' };
  if (bas(r.vaultAddress || predict) !== predict) return { ok: false, vault: predict, why: 'the vault shown is not the factory\'s predicted address for you' };
  if (!r.code || r.code === '0x') return { ok: false, vault: predict, why: 'no vault yet at your address', none: true };
  const imm = {};
  for (const k of ['FACTORY', 'OWNER', 'STOCK', 'USDC', 'CL_FACTORY', 'POOL']) {
    try { imm[k] = decodeAddress(r[k]); } catch (_) { return { ok: false, vault: predict, why: k + '() was not read' }; }
  }
  if (imm.FACTORY !== f) return { ok: false, vault: predict, why: 'this vault was not made by the app\'s factory' };
  if (imm.OWNER !== user) return { ok: false, vault: predict, why: 'this vault\'s owner is not your wallet' };
  if (imm.STOCK !== stock) return { ok: false, vault: predict, why: 'this vault trades another token' };
  if (imm.USDC !== bas(want.usdc)) return { ok: false, vault: predict, why: 'this vault\'s USDC is not USDC' };
  if (imm.CL_FACTORY !== bas(want.clFactory)) return { ok: false, vault: predict, why: 'this vault\'s pool factory is not Aerodrome\'s' };
  if (imm.POOL !== bas(want.pool)) return { ok: false, vault: predict, why: 'this vault\'s pool is not the admitted pool of this stock' };
  return { ok: true, vault: predict, why: null };
}

/* ── prices (pool token0 = USDC, 6 decimals; token1 = the stock, 8 decimals: 1.0001^tick = stock raw per USDC raw) ── */
export const usdPerStockAtTick = (tick) => 100 / Math.pow(1.0001, Number(tick));

/**
 * P1 (SPEC 11.3): before Start / re-anchor, the pool's 6 h TWAP against a price that is not this pool: the issuer's Chainlink reference
 *   the app already reads (/api/actions/reference/<stock>, reference-action.js). THRESHOLD: 300 bps, reference-action.js:60
 *   SEUIL_ECART_REFERENCE_BPS — written there as a PROPOSAL to confirm with the owner, not a measurement. A frozen (corporate action) or
 *   stale reference, or one not read: Start is not offered (fail closed).
 */
export const P1_THRESHOLD_BPS = 300;
export function checkP1({ longPriced, longTwapTick, reference, thresholdBps = P1_THRESHOLD_BPS }) {
  if (!longPriced || !Number.isFinite(Number(longTwapTick))) return { ok: false, why: 'the pool\'s 6-hour price could not be read: Start is not offered now' };
  const ref = reference && reference.reference;
  if (!ref || ref.etat !== 'LU' || !(Number(ref.prixUsd) > 0)) return { ok: false, why: 'the outside reference price (Chainlink) was not read: Start is not offered now' };
  if (!(ref.fraicheur === 'A_JOUR' || ref.fraicheur === 'DERNIERE_VALEUR')) return { ok: false, why: 'the outside reference price is ' + (ref.fraicheur === 'FIGE_PAUSE' ? 'frozen by the issuer' : 'out of date') + ': Start is not offered now' };
  const pool = usdPerStockAtTick(longTwapTick), r = Number(ref.prixUsd);
  const ecartBps = Math.round((pool - r) / r * 10000);
  if (Math.abs(ecartBps) > thresholdBps) return { ok: false, poolUsd: pool, refUsd: r, ecartBps, why: 'the pool\'s price ($' + pool.toFixed(2) + ') is ' + (Math.abs(ecartBps) / 100).toFixed(2) + ' % away from the outside reference ($' + r.toFixed(2) + '), more than ' + (thresholdBps / 100) + ' %: Start is not offered now' };
  return { ok: true, poolUsd: pool, refUsd: r, ecartBps, why: null };
}

/**
 * P2 / P5 and the start() guards, predicted from state() and rootAnchor() (AgentVault.sol start(): AnchorMoved while holding stock beyond
 *   MAX_ANCHOR_DRIFT_TICKS of rootAnchor; LossLimit while the value is at or under the threshold). -> { ok, why, anchorMoved, holdsStock, lossLimit }
 */
export function checkStart(st, rootAnchor) {
  const holdsStock = st.stockBalance >= LIMITS.STOCK_DUST;
  if (st.status === 1) return { ok: false, holdsStock, why: 'it is already running' };
  if (!st.longPriced) return { ok: false, holdsStock, why: 'the pool\'s 6-hour price cannot be read right now, so it cannot start (withdrawing still works)' };
  const anchorMoved = st.anchored && holdsStock && Math.abs(Number(st.longTwapTick) - Number(rootAnchor)) > LIMITS.MAX_ANCHOR_DRIFT_TICKS;
  if (anchorMoved) return { ok: false, holdsStock, anchorMoved: true, why: 'the price moved more than about 10 % from your last start without stock. To start again, take the stock out first (Withdraw stock): nothing is sold, it goes to your wallet.' };
  const lossLimit = st.priced && st.base > 0n && st.valueAtTwap <= lossThreshold(st);
  if (lossLimit) return { ok: false, holdsStock, lossLimit: true, why: 'its value is still at or under your loss limit: it can start again once the value is back above it' };
  if (st.usdcBalance === 0n && st.stockBalance === 0n) return { ok: false, holdsStock, why: 'deposit USDC first' };
  return { ok: true, holdsStock, why: null };
}

/* ── the brain on a vault: the browser stock agent's own decider (agent-bloc.js ordreAgent), seeded by the vault OWNER ── */
/**
 * The canonical decision input (SPEC 4.4 / 8.6: frozen here, version 1). Every number is a string or an integer, keys in a fixed order,
 *   so JSON.stringify is canonical. decisionHash = keccak256 of its UTF-8 JSON.
 */
export function decisionInput({ tick, owner, stock, row, achetable, st, cost, nowSec }) {
  const r = row || {};
  return {
    v: 1, tick: Number(tick), owner: bas(owner), stock: bas(stock),
    row: { prix: String(Number(r.prix) || 0), liq: String(Number(r.liq) || 0), ch1: String(Number(r.ch1) || 0), ch24: String(Number(r.ch24) || 0), vol24: String(Number(r.vol24) || 0) },
    achetable: !!achetable,
    usdc: st.usdcBalance.toString(), held: st.stockBalance.toString(), cost: String(Math.round((Number(cost) || 0) * 1e6)),
    caps: { perTradeUsdc: st.caps.perTradeUsdc.toString(), volume24hUsdc: st.caps.volume24hUsdc.toString(), tradesPerDay: st.caps.tradesPerDay, stopLossBps: st.caps.stopLossBps, slippageBps: st.caps.slippageBps },
    base: st.base.toString(), value: st.priced ? st.valueAtTwap.toString() : null, tradesToday: st.tradesToday, volume24h: st.volume24h.toString(), now: Number(nowSec),
  };
}
const utf8 = (s) => new TextEncoder().encode(s);
export const decisionHash = (input) => keccak256Hex(utf8(JSON.stringify(input))).toLowerCase();

/** the decider run on a decision input (pure, replayable: the page re-runs it on the record the server kept) -> ordreAgent's answer */
export function brainFromInput(x) {
  const today = new Date(x.now * 1000).toISOString().slice(0, 10), maintenant = x.now * 1000;
  const held = Number(BigInt(x.held)) / 10 ** DEC_STOCK, cost = Number(BigInt(x.cost)) / 1e6;
  const row = { adr: x.stock, sym: null, prix: Number(x.row.prix), liq: Number(x.row.liq), ch1: Number(x.row.ch1), ch24: Number(x.row.ch24), vol24: Number(x.row.vol24), agent: false };
  return ordreAgent({
    tick: x.tick, lignes: [row], bloc: x.owner, stocks: new Set(x.achetable ? [x.stock] : []),
    tenues: held > 0 ? { [x.stock]: held } : {}, couts: held > 0 && cost > 0 ? { [x.stock]: cost } : {},
    usdc: Number(BigInt(x.usdc)) / 1e6,
    /* the vault's own counters (state()): trades today and the rolling 24 h volume (buys AND sells, as the contract counts them) */
    jour: { day: today, today: x.tradesToday, volumes: [{ t: maintenant - 1, usdc: Number(BigInt(x.volume24h)) / 1e6 }] },
    maintenant, today,
    caps: { parTrade: Number(BigInt(x.caps.perTradeUsdc)) / 1e6, volume24h: Number(BigInt(x.caps.volume24hUsdc)) / 1e6, tradesParJour: x.caps.tradesPerDay, stopPertePct: x.caps.stopLossBps / 100 },
    base: Number(BigInt(x.base)) / 1e6, valeur: x.value === null ? NaN : Number(BigInt(x.value)) / 1e6,
    tblock: null, aConvertir: 0, /* SPEC 1: the TBLOCK leg is out of v1 */
  });
}

/**
 * The order the brain gave, turned into trade() arguments, or null with why. keeperMinOut comes from the server's price minus the vault's
 *   own slippage and 1 % more (the contract takes the MAX of it and its own TWAP floor: it can only make the trade stricter).
 */
export function tradeArgs(r, x, { nowSec, deadlineS = 300 } = {}) {
  if (!r || !r.ordre) return { args: null, why: (r && r.pourquoi) || 'no order' };
  const prix = Number(x.row.prix), slip = (Number(x.caps.slippageBps) + 100) / 10000;
  if (!(prix > 0)) return { args: null, why: 'no price for this stock this hour' };
  if (r.ordre.side === 'buy') {
    const amountIn = BigInt(Math.floor(Number(r.ordre.usdc) * 1e6));
    if (amountIn < LIMITS.MIN_TRADE_USDC || amountIn > BigInt(x.usdc)) return { args: null, why: 'buy amount outside the vault\'s balance or under 1 USDC' };
    const out = Math.floor(Number(amountIn) / 1e6 / prix * (1 - slip) * 10 ** DEC_STOCK);
    if (!(out > 0)) return { args: null, why: 'minimum received rounds to zero' };
    return { args: { buy: true, amountIn, keeperMinOut: BigInt(out), deadline: BigInt(nowSec + deadlineS) }, why: null };
  }
  /* a sell: what the brain sells, at most the vault's balance and its per-trade cap (valued at this hour's price, 2 % margin) */
  const held = BigInt(x.held);
  let amountIn = BigInt(Math.floor(Number(r.ordre.qte) * 10 ** DEC_STOCK));
  if (amountIn > held) amountIn = held;
  const capRaw = BigInt(Math.floor(Number(BigInt(x.caps.perTradeUsdc)) / 1e6 / prix * 0.98 * 10 ** DEC_STOCK));
  if (amountIn > capRaw) amountIn = capRaw;
  const usdVal = Number(amountIn) / 10 ** DEC_STOCK * prix;
  if (!(amountIn > 0n) || usdVal < 1) return { args: null, why: 'sell under 1 USDC: skipped' };
  const out = Math.floor(usdVal * (1 - slip) * 1e6);
  if (!(out > 0)) return { args: null, why: 'minimum received rounds to zero' };
  return { args: { buy: false, amountIn, keeperMinOut: BigInt(out), deadline: BigInt(nowSec + deadlineS) }, why: null };
}

/** does a Traded event match the brain re-run on its record? -> 'MATCH' | 'MISMATCH' | 'UNCHECKED' (with why) */
export function verifyTrade(trade, record) {
  if (!record || !record.input) return { verdict: 'UNCHECKED', why: 'the decision record was not kept (server restarted, or older than its memory)' };
  if (decisionHash(record.input) !== bas(trade.decisionHash)) return { verdict: 'MISMATCH', why: 'the record does not hash to the trade\'s decision hash' };
  const r = brainFromInput(record.input);
  const { args } = tradeArgs(r, record.input, { nowSec: record.input.now });
  if (!args) return { verdict: 'MISMATCH', why: 'its brain ordered nothing at that hour' };
  if (args.buy !== trade.buy || args.amountIn !== trade.amountIn) return { verdict: 'MISMATCH', why: 'its brain ordered another trade at that hour' };
  return { verdict: 'MATCH', why: null };
}

/* ── the copy (English, plain; SPEC 11.1 / 11.3 P3, P5; REVIEW5 R5-2) ── */
export const COPY = Object.freeze({
  title: 'Keep trading when this page is closed',
  intro: 'Your money goes into your own vault on Base, not into this browser. Our server sends its hourly trade; the vault itself refuses anything outside your limits.',
  loss: 'You can lose up to your stop-loss (at most 20 %) plus about one trade.',
  limits: 'Stop-loss: at most 20 %. A buy and a sell are always at least 6 hours apart.',
  notCovered: Object.freeze([
    'A stop halts trading; it does not sell. Stock still held keeps moving with the market.',
    'The limit is measured from the reference price set when you press Start.',
    'A stop is recorded at its next hourly check or trade, not the instant the price crosses it.',
  ]),
  ownerOnly: 'Only you can withdraw, at any time: even when it is paused or stopped, and even if our server is down.',
  /* SPEC 11.3 P5 (text replaced in ROUND 5) and P6 (ROUND 5, R5-2; corrected in ROUND 6, R6-1: a plain transfer is not in base), verbatim */
  restart: 'If you restart while holding stock, then counted from your last start without stock you can lose up to your stop-loss, plus about one trade, plus about 10.5 % of the value of the stock you hold.',
  ratchet: 'Money you add with Deposit counts toward your loss limit. Taking it back out takes the same amount off the limit, and if the vault is then below its stop-loss it stops again. Top up only with Deposit here. Funds sent straight to the vault address are not counted in your stop-loss, and withdrawing them weakens it.',
  /* REVIEW6 R6-1, repeated next to the withdraw buttons (Phil 2026-11-22): a partial priced withdraw cuts base; withdrawAll sets base to 0 */
  withdrawNote: 'Withdraw USDC or Withdraw stock takes the value you withdraw off your loss limit. If part of it was sent straight to the vault address instead of with Deposit, withdrawing it weakens your stop-loss. Withdraw all empties the vault, so it does not.',
  server: 'Our server picks when and how much to trade, within your limits. Pause stops it at once; Withdraw all brings everything back to your wallet.',
});
