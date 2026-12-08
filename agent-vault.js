/* agent-vault.js -- the 24/7 agent's shared, PURE half (browser page AND server keeper): calldata, decoding, the session rebuilt from the
 *   vault's events, the page conditions P1, P2, P4, P5 of SPEC section 11.3 (D:\tmp\forge-agentvault\SPEC.md), the brain run on a vault, the
 *   decision record and its hash, and the copy the visitor reads.
 * The contract: AgentVault / AgentVaultFactory (D:\tmp\forge-agentvault\contracts, ABI in out/). Every signature below is checked against
 *   that ABI by test-agent-vault-20261122.mjs.
 * No DOM, no network, no key: callers read the chain and hand the raw answers in. */
import { selecteur, topic, keccak256, keccak256Hex } from './keccak.js';
import { ordreAgent, ordreGarde } from './agent-bloc.js';

const ADR = /^0x[0-9a-f]{40}$/;
const bas = (x) => String(x == null ? '' : x).toLowerCase();
const strip = (h) => String(h || '').replace(/^0x/i, '');

/* ── the contract's fixed limits (AgentVault.sol library Limits, ROUND 7: the cadence floors are 60 s / 60 s / 1440 a day; the test reads
 *   every value below back from the Solidity source) ── */
export const LIMITS = Object.freeze({
  MIN_COOLDOWN: 60, MAX_COOLDOWN: 7 * 86400, MAX_TRADES_PER_DAY: 1440, MAX_SLIPPAGE_BPS: 300, MIN_STOP_LOSS_BPS: 100, MAX_STOP_LOSS_BPS: 2000,
  MIN_REVERSE_DELAY: 60, MAX_REVERSE_DELAY: 7 * 86400, MAX_ANCHOR_DRIFT_TICKS: 1000, MIN_TRADE_USDC: 1000000n, STOCK_DUST: 1000000n,
  MAX_POOL_FEE_PPM: 10000, DEPTH_TICKS: 100, MIN_DEPTH_USDC: 100000000n, MAX_DEPTH_SHARE_BPS: 2500,
});
/* SPEC 11.3 P7: the page's DEFAULT cadence stays the pre-round-7 one. The contract's floors (60 s) are NEVER a default: a faster pace is
 *   the owner's explicit choice (REVIEW7 R7-1: building caps from LIMITS.MIN_COOLDOWN would put every vault at the fastest pace). */
export const CADENCE_DEFAULT = Object.freeze({ cooldown: 3600, reverseDelay: 21600, tradesPerDay: 24 });
/* REVIEW7 R7-5: the contract refuses a trade above 25 % of the pool's depth (PoolShareCap), and that depth moves with the price. The
 *   page keeps "Max per trade" at or under THIS share of the depth read now. 10 % is a page choice (2.5 times under the contract's
 *   25 %), not a measurement. */
export const PAGE_DEPTH_SHARE_BPS = 1000;
/* REVIEW7 R7-3: flag a Running vault whose pool price (either TWAP) is further than this from its anchor (about 5 %; the contract
 *   refuses trades beyond 1000). A status flag only: it stops nothing. */
export const ANCHOR_ALERT_TICKS = 500;
export const STATUS = Object.freeze(['Idle', 'Running', 'Paused', 'Stopped']);
export const STOP_REASON = Object.freeze(['OWNER', 'LOSS', 'UNPRICED_WITHDRAW']);
export const MAX_U64 = (1n << 64n) - 1n;
/* copied (the test checks they stay EQUAL to their sources): USDC = fly-guard.js:12; the Aerodrome CL factory = calldata-aerodrome.js:43
 *   (FACTORY_AERODROME_CL). Those modules are not imported here: the page would pull their whole import chain. */
export const USDC_VAULT = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
export const CL_FACTORY_AERODROME = '0xf8f2eb4940cfe7d13603dddd87f123820fc061ef';
export const DEC_USDC = 6, DEC_STOCK = 8;

/* ── signatures ── */
/* Caps = (perTradeUsdc, volume24hUsdc, tradesPerDay, stopLossBps, slippageBps, cooldown, reverseDelay). ROUND 7: tradesPerDay is a
 *   uint16 (was uint8), which changes the selectors of create() and setCaps() and the CapsSet topic. */
const CAPS_T = '(uint128,uint128,uint16,uint16,uint16,uint32,uint32)';
/* the pool's own reads the page needs for P7 (the fee) and R7-5 (the depth): the selectors AgentVault.sol itself calls */
export const POOL_SEL = Object.freeze({ slot0: selecteur('slot0()').toLowerCase(), fee: selecteur('fee()').toLowerCase(), liquidity: selecteur('liquidity()').toLowerCase() });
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

/* the vault's custom errors, by what the keeper must do with them (SPEC 4.2: a revert = this attempt is skipped, no funds move).
 *   FINAL: the same call can never pass until the vault itself changes (status, keeper, caps, balances): never retried on that state.
 *   MARKET: the pool's price or depth refused it now: retried after the vault's own cooldown, never sooner. */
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
/* each word must fit its Solidity type (a wider value would be refused by the ABI decoder on chain: refused here first) */
const borne = (n, bits, quoi) => { const b = BigInt(n); if (b < 0n || b >= (1n << BigInt(bits))) throw new Error('caps: ' + quoi + ' does not fit uint' + bits); return u256(b); };
function capsWords(c) {
  return [borne(c.perTradeUsdc, 128, 'perTradeUsdc'), borne(c.volume24hUsdc, 128, 'volume24hUsdc'), borne(c.tradesPerDay, 16, 'tradesPerDay'), borne(c.stopLossBps, 16, 'stopLossBps'),
    borne(c.slippageBps, 16, 'slippageBps'), borne(c.cooldown, 32, 'cooldown'), borne(c.reverseDelay, 32, 'reverseDelay')].join('');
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
 *   anchorTick 25 (AgentVault.sol struct State; the order is checked against the ABI by the test). ROUND 7 changed no word's place:
 *   tradesPerDay (word 3) and tradesToday (word 17) became uint16, each still one 32-byte word. */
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

/* ── ROUND 7: the cadence (SPEC 11.3 P7, 11.4; REVIEW7 R7-1, R7-2, R7-3, R7-5). Pure: the page and the test share it. ── */
/**
 * F = 1.0001^1001 - (1 - fee)(1 - slippage): the most one trade can lose, as a share of its value, at the anchor price (SPEC 11.4).
 *   feePpm = the pool's fee() read NOW (it is dynamic on Base); not read, or above the contract's 1 % ceiling (a trade is then refused
 *   on chain): the 1 % ceiling is used and `feeRead` is false (REVIEW7 R7-2: never a remembered 0.05 %).
 */
export function lossFactor({ feePpm = null, slippageBps }) {
  const f = feePpm === null || feePpm === undefined || feePpm === '' ? NaN : Number(feePpm);
  const feeRead = Number.isFinite(f) && f >= 0 && f <= LIMITS.MAX_POOL_FEE_PPM;
  const fee = feeRead ? f : LIMITS.MAX_POOL_FEE_PPM;
  return { F: Math.pow(1.0001, 1001) - (1 - fee / 1e6) * (1 - Number(slippageBps) / 1e4), feePpm: fee, feeRead };
}
/**
 * The three numbers of the P7 sentence. baseUsdc: raw USDC the stop-loss is counted from (0n = not known yet).
 *   N = min(tradesPerDay, 86400 / cooldown); T = cooldown x (ceil(base x stop / (perTrade x F)) - 1) seconds, from the first trade;
 *   L = min(base x stop + perTrade x F, volume24h x F) USDC in any 24 hours.
 */
export function cadenceP7({ baseUsdc, caps, feePpm = null }) {
  const { F, feePpm: fee, feeRead } = lossFactor({ feePpm, slippageBps: caps.slippageBps });
  const base = Number(BigInt(baseUsdc || 0)) / 1e6, per = Number(BigInt(caps.perTradeUsdc)) / 1e6, vol = Number(BigInt(caps.volume24hUsdc)) / 1e6;
  const N = Math.min(Number(caps.tradesPerDay), Math.floor(86400 / Number(caps.cooldown)));
  const allowance = base * Number(caps.stopLossBps) / 1e4;
  const known = base > 0 && per > 0 && F > 0;
  const floorTrades = known ? Math.ceil(allowance / (per * F)) : null;
  return { N, F, feePpm: fee, feeRead, known, floorTrades, T: known ? Number(caps.cooldown) * Math.max(0, floorTrades - 1) : null, L: known ? Math.min(allowance + per * F, vol * F) : null };
}
const duree = (s) => {
  const n = Math.max(0, Math.floor(Number(s)));
  if (n === 0) return 'the first trade';
  if (n < 120) return n + ' seconds';
  if (n < 2 * 3600) return Math.floor(n / 60) + ' minutes';
  if (n < 2 * 86400) return Math.floor(n / 3600) + ' hours' + (Math.floor((n % 3600) / 60) ? ' ' + Math.floor((n % 3600) / 60) + ' minutes' : '');
  return Math.floor(n / 86400) + ' days' + (Math.floor((n % 86400) / 3600) ? ' ' + Math.floor((n % 86400) / 3600) + ' hours' : '');
};
/** the P7 sentence with the owner's own numbers (SPEC 11.3 P7, verbatim around them), then which pool fee it was computed with */
export function cadenceSentence(p) {
  const tete = 'Up to ' + p.N + ' trade' + (p.N === 1 ? '' : 's') + ' a day. Your loss limit does not change: your stop-loss plus about one trade.';
  if (!p.known) return tete + ' Enter the amount you will deposit to see how quickly that limit could be reached.';
  return tete + ' A faster pace only changes how quickly that limit can be reached if our server misbehaves: no sooner than ' + duree(p.T) + ', and no more than $' + p.L.toFixed(2) + ' in any 24 hours.'
    + (p.feeRead ? ' Computed with the pool fee read now (' + (p.feePpm / 1e4).toFixed(2) + ' %).' : ' The pool fee was not read: computed with the highest fee the vault accepts (1 %).');
}
/**
 * The pool's depth as the vault measures it (AgentVault.sol _depth): the USDC that moves the price 100 ticks down from `tick` at the
 *   in-range liquidity. Float arithmetic (the test compares it with the 8 pools REVIEW7 read on the fork). -> raw USDC (BigInt), null when not computable.
 */
export function poolDepthUsdc(liquidity, tick) {
  let L; try { L = BigInt(liquidity); } catch (_) { return null; }
  const t = Number(tick);
  if (L <= 0n || !Number.isFinite(t)) return null;
  const sHi = Math.pow(1.0001, t / 2), sLo = Math.pow(1.0001, (t - LIMITS.DEPTH_TICKS) / 2);
  const d = Number(L) * (sHi - sLo) / (sLo * sHi);
  return Number.isFinite(d) && d >= 0 ? BigInt(Math.floor(d)) : null;
}
/** the largest "Max per trade" the page offers on a pool of that depth (R7-5); null when the depth is not known */
export const maxPerTradeForDepth = (depthUsdc) => (depthUsdc === null || depthUsdc === undefined ? null : BigInt(depthUsdc) * BigInt(PAGE_DEPTH_SHARE_BPS) / 10000n);
/** faster than one trade an hour (SPEC P7) */
export const isFastCadence = (caps) => Number(caps.cooldown) < CADENCE_DEFAULT.cooldown;
/**
 * May the page offer these caps (create / save limits)? It REFUSES with the reasons, it never clamps (the contract reverts BadCaps
 *   outside its limits and never clamps either). On top of the contract's own limits:
 *   - P7: a pace faster than one trade an hour only when the owner allowed it explicitly (fastAllowed) AND the 24 h volume limit is no
 *     larger than what the stop-loss is counted from (baseUsdc, which must be known): with a fast pace the volume limit is the only
 *     rate limit left, so it is never left open;
 *   - R7-5: "Max per trade" at or under PAGE_DEPTH_SHARE_BPS of the pool's depth read now (depthUsdc; not read = refused).
 * -> { ok, why: [plain sentences], fast }
 */
export function checkCadence({ caps, baseUsdc = 0n, depthUsdc = null, fastAllowed = false }) {
  const why = [];
  const ent = (x) => Number.isInteger(Number(x));
  const dans = (x, a, b) => ent(x) && Number(x) >= a && Number(x) <= b;
  let per, vol;
  try { per = BigInt(caps.perTradeUsdc); vol = BigInt(caps.volume24hUsdc); } catch (_) { return { ok: false, why: ['enter whole numbers in every limit'], fast: false }; }
  if (per < LIMITS.MIN_TRADE_USDC) why.push('Max per trade must be at least 1 USDC');
  if (vol < per) why.push('The 24 h volume limit cannot be under Max per trade');
  if (!dans(caps.tradesPerDay, 1, LIMITS.MAX_TRADES_PER_DAY)) why.push('Trades a day must be between 1 and ' + LIMITS.MAX_TRADES_PER_DAY);
  if (!dans(caps.stopLossBps, LIMITS.MIN_STOP_LOSS_BPS, LIMITS.MAX_STOP_LOSS_BPS)) why.push('The stop-loss must be between ' + LIMITS.MIN_STOP_LOSS_BPS / 100 + ' % and ' + LIMITS.MAX_STOP_LOSS_BPS / 100 + ' %');
  if (!dans(caps.slippageBps, 1, LIMITS.MAX_SLIPPAGE_BPS)) why.push('The price slippage must be above 0 and at most ' + LIMITS.MAX_SLIPPAGE_BPS / 100 + ' %');
  if (!dans(caps.cooldown, LIMITS.MIN_COOLDOWN, LIMITS.MAX_COOLDOWN)) why.push('The wait between trades must be between ' + LIMITS.MIN_COOLDOWN + ' seconds and 7 days');
  if (!dans(caps.reverseDelay, LIMITS.MIN_REVERSE_DELAY, LIMITS.MAX_REVERSE_DELAY)) why.push('The wait between a buy and a sell must be between ' + LIMITS.MIN_REVERSE_DELAY + ' seconds and 7 days');
  const fast = ent(caps.cooldown) && isFastCadence(caps);
  if (fast) {
    const base = BigInt(baseUsdc || 0);
    if (!fastAllowed) why.push('A pace faster than one trade an hour is your explicit choice: tick "Allow a faster pace", or keep at least ' + CADENCE_DEFAULT.cooldown + ' seconds between trades');
    if (base <= 0n) why.push('A pace faster than one trade an hour needs a 24 h volume limit set against what the vault holds: enter your deposit first');
    else if (vol > base) why.push('With a pace faster than one trade an hour, the 24 h volume limit must be at most what your loss limit is counted from ($' + (Number(base) / 1e6).toFixed(2) + '): lower it, or slow the pace');
  }
  const max = maxPerTradeForDepth(depthUsdc);
  if (max === null) why.push('This pool\'s depth could not be read right now, so Max per trade cannot be checked against it: try again in a minute');
  else if (per > max) why.push('Max per trade is above ' + PAGE_DEPTH_SHARE_BPS / 100 + ' % of what this pool can absorb right now: lower it to $' + (Number(max) / 1e6).toFixed(2) + ' or less');
  return { ok: why.length === 0, why, fast };
}
/**
 * 2026-11-22 (owner: "one panel that does all the auto trade"): the vault's limits come from THE PAGE'S ONE GRID (budget, max per trade,
 *   trades a day, 24 h volume, stop %, one decision every N minutes) plus its two own settings (slippage %, seconds between a buy and a
 *   sell). Pure. Every value is taken AS TYPED (an empty or non-numeric field gives NaN, which checkCadence refuses: nothing is clamped
 *   to a contract floor), except the two contract rules, which are applied AND SAID (`said`, COPY.fromAboveStop / fromAboveVolume):
 *   - the stop-loss is at most 20 % (LIMITS.MAX_STOP_LOSS_BPS);
 *   - at a pace under one trade an hour, the 24 h volume is at most what the loss limit is counted from (`refUsdc`, raw USDC: the
 *     vault's own reference, or the budget about to be deposited). That pace is the owner's explicit choice: the pace field itself.
 * -> { caps (null when an amount is not a number), deposit (raw USDC, null when the budget is not a positive number), fast, said }
 */
export function capsFromPanel({ budget, perTrade, tradesPerDay, volume24h, stopLossPct, paceMin, slippagePct, reverseDelay, refUsdc = 0n } = {}) {
  const usdc = (x) => (Number.isFinite(x) && x >= 0 && x <= 1e12 ? BigInt(Math.round(x)) * 1000000n : null);
  const per = usdc(Number(perTrade)), b = Number(budget);
  let vol = usdc(Number(volume24h));
  const deposit = Number.isFinite(b) && b > 0 ? usdc(b) : null;
  if (per === null || vol === null) return { caps: null, deposit, fast: false, said: [] };
  const said = [], p = Number(paceMin);
  const cooldown = Number.isFinite(p) ? Math.round(p) * 60 : NaN;
  const fast = Number.isFinite(cooldown) && cooldown < CADENCE_DEFAULT.cooldown;
  let stop = Number(stopLossPct);
  if (Number.isFinite(stop) && stop * 100 > LIMITS.MAX_STOP_LOSS_BPS) { stop = LIMITS.MAX_STOP_LOSS_BPS / 100; said.push(COPY.fromAboveStop); }
  let ref = 0n; try { ref = BigInt(refUsdc || 0); } catch (_) { ref = 0n; }
  if (fast && ref > 0n && vol > ref) {
    vol = ref;
    const d = Number(ref) / 1e6;
    said.push(COPY.fromAboveVolume.replace('{usd}', Number.isInteger(d) ? String(d) : d.toFixed(2)));
  }
  return { caps: { perTradeUsdc: per, volume24hUsdc: vol, tradesPerDay: Number(tradesPerDay), stopLossBps: Math.round(stop * 100), slippageBps: Math.round(Number(slippagePct) * 100), cooldown, reverseDelay: Number(reverseDelay) },
    deposit, fast, said };
}
/** the seven limits in plain words (a vault's own, read on chain, or the ones the page would sign) */
export function capsSentence(c) {
  const d = (raw) => { const x = Number(BigInt(raw)) / 1e6; return '$' + (Number.isInteger(x) ? String(x) : x.toFixed(2)); };
  const n = Number(c.tradesPerDay);
  return d(c.perTradeUsdc) + ' a trade, ' + d(c.volume24hUsdc) + ' in 24 hours, ' + n + ' trade' + (n === 1 ? '' : 's') + ' a day, stop at a loss of ' + Number(c.stopLossBps) / 100
    + ' %, at least ' + duree(c.cooldown) + ' between two trades and ' + duree(c.reverseDelay) + ' between a buy and a sell, ' + Number(c.slippageBps) / 100 + ' % price slippage';
}
/** are two sets of limits the same seven numbers? */
export function sameCaps(a, b) {
  try {
    return BigInt(a.perTradeUsdc) === BigInt(b.perTradeUsdc) && BigInt(a.volume24hUsdc) === BigInt(b.volume24hUsdc)
      && ['tradesPerDay', 'stopLossBps', 'slippageBps', 'cooldown', 'reverseDelay'].every((k) => Number(a[k]) === Number(b[k]));
  } catch (_) { return false; }
}
/**
 * R7-3: a Running vault whose pool price sits far from its anchor. REVIEW7's edge attack needs the pool held about 10 % off the anchor
 *   for about 6 h before it can trade at the worst edge; this flags it half way. -> { alert, ticks (the larger measured distance, or null) }
 */
export function anchorAlert(st) {
  if (!st || st.status !== 1 || !st.anchored) return { alert: false, ticks: null };
  const d = [st.priced ? Math.abs(Number(st.twapTick) - Number(st.anchorTick)) : null, st.longPriced ? Math.abs(Number(st.longTwapTick) - Number(st.anchorTick)) : null].filter((x) => x !== null);
  if (!d.length) return { alert: false, ticks: null };
  const ticks = Math.max(...d);
  return { alert: ticks > ANCHOR_ALERT_TICKS, ticks };
}
/**
 * 2026-12-07 (Phil: "fais l'affichage du gel"): a Running vault that trade() refuses with AnchorDrift. AgentVault.sol _anchorChecked: either
 *   TWAP (1800 s or 6 h) more than MAX_ANCHOR_DRIFT_TICKS from anchorTick reverts. Only a tick that was READ counts: an unread one proves
 *   nothing either way. The loss check runs BEFORE it in trade(), so a frozen vault still stops at its loss limit. -> { frozen, ticks }
 */
export function anchorFreeze(st) {
  const a = anchorAlert(st);
  return { frozen: a.ticks !== null && a.ticks > LIMITS.MAX_ANCHOR_DRIFT_TICKS, ticks: a.ticks };
}
/**
 * 2026-12-08 (Phil: "the Spore must unfreeze by itself"): frozen by its 6 h price, the half a re-anchor fixes (start() sets anchorTick :=
 *   the 6 h TWAP, so right after it this distance is 0). Any status: a vault paused by its Spore's sleep keeps its old anchor until wake.
 *   A freeze by the 30 min price alone is NOT this (a re-anchor would not lift it, and the Spore would sleep again and again).
 */
export function longFrozen(st) {
  return !!st && !!st.anchored && !!st.longPriced && Math.abs(Number(st.longTwapTick) - Number(st.anchorTick)) > LIMITS.MAX_ANCHOR_DRIFT_TICKS;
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
/* 2026-12-01 (v1.7, a Spore frees cash): a LIQUIDITY sale's decision hash starts with LIQ_TAG ("LIQ1"), the other 28 bytes are the input's
 *   keccak, so its Traded event says on chain, after any restart, that it was a sale for the body's cash and not the HOLD rule's exit
 *   (soldSinceStart skips it: a partial sale for cash never starts a full exit). */
export const LIQ_TAG = '0x4c495131';
export const isLiquidityHash = (h) => typeof h === 'string' && h.toLowerCase().startsWith(LIQ_TAG);
export const decisionHash = (input) => { const h = keccak256Hex(utf8(JSON.stringify(input))).toLowerCase(); return isLiquidityInput(input) ? LIQ_TAG + h.slice(LIQ_TAG.length) : h; };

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

/* ── 2026-11-23 (Phil): BUY AND HOLD on a vault, 24/7. The owner's sell rules are OFF-CHAIN but SIGNED by the vault's OWNER (an
 *   EIP-191 personal message the page asks the wallet for: it moves no money and cannot be replayed as a transaction). The server keeps
 *   the last one (agent-vault-strategie.js) and its 24/7 decider then runs holdFromInput instead of the brain. No signed rules = the
 *   vault keeps the brain (brainFromInput), as before. The vault CONTRACT is unchanged: every order still goes through its trade() and
 *   its own caps. 8 % and 9 % are STARTING VALUES, not proven to win: no study measured them.
 *   2026-11-23 (Claude's review): take-profit 9 % by default (the contract refuses any trade once its TWAP is ~10.5 % from the anchor,
 *   so +15 % could never be sold); the vault's stop must be at least 3 points above the sell-loss (an exit in parts must end before the
 *   stop halts the vault); a sell refused by PerTradeCap is retried with a smaller part (holdInput `shrink`), then halted with why. ── */
export const STRATEGY_HEAD = 'TokenizedBlock 24/7 sell rules v1 (Base 8453)';
export const STRATEGY_BOUNDS = Object.freeze({ sellLossMin: 1, sellLossMax: 9.5, takeProfitMin: 1, takeProfitMax: 9.5, maxAgeMs: 600000, futureMs: 60000, stopGapPts: 3, shrinkMax: 8 });
/* 9.5 % at most, both ways (Claude's review, AgentVault.sol l.598-606): the vault refuses any trade once its 30-minute or 6-hour price is
 *   more than 1000 ticks (~10.5 %) from the anchor set at start(); a sale beyond ~9.5 % from the price paid could be refused. The part is
 *   halved on PerTradeCap / PoolShareCap down to the contract's $1 minimum (DustTrade), at most shrinkMax times (1/256). */
export const STRATEGY_DEFAULTS = Object.freeze({ sellLossPct: 8, takeProfitPct: 9 });
/* Buy and hold's own wait between a buy and a sell (the contract's floor is 60 s): it never trades back and forth, so the 6 h of the
 *   earlier rule would only hold a sale back (the first sell-loss sale could not come within 6 h of the last buy) */
export const HOLD_CADENCE = Object.freeze({ reverseDelay: 300 });
/** the time to sell EVERYTHING once a sale starts: parts of at most perTrade x 0.98 (tradeArgs), one per cooldown; the first part waits
 *  reverseDelay after the last buy. -> { parts, seconds, text } (null when a figure is missing) */
export function holdExitTime({ valueUsdc, perTradeUsdc, cooldown, reverseDelay }) {
  const v = Number(valueUsdc), p = Number(perTradeUsdc) * 0.98, c = Number(cooldown), r = Number(reverseDelay);
  if (!(v > 0) || !(p > 0) || !(c > 0) || !(r >= 0)) return null;
  const parts = Math.max(1, Math.ceil(v / p - 1e-9)), seconds = (parts - 1) * c;
  const d = (s) => (s < 120 ? s + ' s' : s < 7200 ? Math.round(s / 60) + ' min' : (Math.round(s / 360) / 10) + ' h');
  const mn = Math.round(seconds / 60);
  return { parts, seconds, text: (parts === 1 ? 'A full exit takes one sale.' : 'A full exit takes about ' + mn + ' min: ' + parts + ' sales, one every ' + d(c) + '.') + ' The first sale can come ' + d(r) + ' after the last buy.' };
}
const PCT_TXT = /^(?:0|[1-9][0-9]{0,2})(?:\.[0-9]{1,2})?$/;
const pctTxt = (x) => String(Math.round(Number(x) * 100) / 100);
/** the exact text the owner's wallet signs (plain, readable by a human). Throws on a field it cannot write. */
export function strategyMessage({ vault, strategy, sellLossPct = null, takeProfitPct = null, at }) {
  const v = bas(vault);
  if (!ADR.test(v)) throw new Error('rules: bad vault address');
  if (strategy !== 'hold' && strategy !== 'active') throw new Error('rules: strategy is hold or active');
  if (!Number.isSafeInteger(at) || at <= 0) throw new Error('rules: at is a time in milliseconds');
  const p = (x) => {
    if (x === null || x === undefined) return 'none';
    if (!Number.isFinite(Number(x)) || !PCT_TXT.test(pctTxt(x))) throw new Error('rules: a percentage is a number');
    return pctTxt(x) + ' %';
  };
  return [STRATEGY_HEAD, 'Vault: ' + v, 'Chain: 8453', 'Strategy: ' + (strategy === 'hold' ? 'buy and hold' : 'active'),
    'Sell at a loss of: ' + p(sellLossPct), 'Take-profit: ' + p(takeProfitPct), 'Signed at: ' + at + ' (' + new Date(at).toISOString() + ')',
    'This signature moves no money: it only tells our server when to sell for this vault.'].join('\n');
}
/** the fields of a signed text, or null. STRICT: the text must be EXACTLY what strategyMessage writes for them (no extra line, no
 *  other spacing), so what the owner read is what the server stores. */
export function parseStrategyMessage(text) {
  if (typeof text !== 'string' || text.length > 1000) return null;
  const l = text.split('\n');
  if (l.length !== 8 || l[0] !== STRATEGY_HEAD) return null;
  const m = (i, re) => { const x = re.exec(l[i]); return x ? x[1] : null; };
  const vault = m(1, /^Vault: (0x[0-9a-f]{40})$/), chain = m(2, /^Chain: ([0-9]+)$/), strat = m(3, /^Strategy: (buy and hold|active)$/);
  const sl = m(4, /^Sell at a loss of: (none|[0-9.]+ %)$/), tp = m(5, /^Take-profit: (none|[0-9.]+ %)$/), at = m(6, /^Signed at: ([0-9]{1,16}) \(/);
  if (!vault || chain !== '8453' || !strat || !sl || !tp || !at) return null;
  const num = (s) => (s === 'none' ? null : Number(s.slice(0, -2)));
  const x = { vault, strategy: strat === 'buy and hold' ? 'hold' : 'active', sellLossPct: num(sl), takeProfitPct: num(tp), at: Number(at) };
  if ((x.sellLossPct !== null && !Number.isFinite(x.sellLossPct)) || (x.takeProfitPct !== null && !Number.isFinite(x.takeProfitPct))) return null;
  let again = null; try { again = strategyMessage(x); } catch (_) { again = null; }
  return again === text ? x : null;
}
/** are these rules acceptable for a vault whose stop is stopLossBps? The stop must be at least STRATEGY_BOUNDS.stopGapPts (3) points
 *  above the sell-loss, so a sale in parts ends before the vault's own stop (which only halts). -> { ok, why } */
export function checkStrategy({ strategy, sellLossPct = null, takeProfitPct = null }, stopLossBps) {
  const B = STRATEGY_BOUNDS;
  if (strategy === 'active') return sellLossPct === null && takeProfitPct === null ? { ok: true, why: null } : { ok: false, why: 'the earlier rule takes no sell-loss or take-profit' };
  if (strategy !== 'hold') return { ok: false, why: 'unknown strategy' };
  const sl = Number(sellLossPct);
  if (sellLossPct === null || !Number.isFinite(sl) || sl < B.sellLossMin || sl > B.sellLossMax) return { ok: false, why: 'the sell-loss must be between ' + B.sellLossMin + ' and ' + B.sellLossMax + ' %' };
  const stop = Number(stopLossBps);
  if (!Number.isInteger(stop) || stop <= 0) return { ok: false, why: 'the vault\'s stop was not read' };
  if (!(Math.round(sl * 100) + B.stopGapPts * 100 <= stop)) return { ok: false, why: 'your stop (' + stop / 100 + ' %) must be at least ' + B.stopGapPts + ' points above the sell-loss (' + sl + ' %), so the sale ends before the stop: raise the stop to ' + (Math.round(sl * 100) / 100 + B.stopGapPts) + ' % or more, or lower the sell-loss' };
  if (takeProfitPct !== null) {
    const tp = Number(takeProfitPct);
    if (!Number.isFinite(tp) || tp < B.takeProfitMin || tp > B.takeProfitMax) return { ok: false, why: 'the take-profit must be between ' + B.takeProfitMin + ' and ' + B.takeProfitMax + ' %, or empty' };
  }
  return { ok: true, why: null };
}
/** a hold decision input (version 2): the version-1 fields, plus the signed rules it used and whether it already sold since the last Start */
/** 2026-12-02: the trade floor recorded in the input: 0.50 USDC on a v1.7 Spore's vault, 1 USDC everywhere else (and in every older record) */
export const floorFromInput = (x) => (x && x.v === 2 && Number(x.minTrade) === 500000 ? 500000n : LIMITS.MIN_TRADE_USDC);
export const isHoldInput = (x) => !!x && x.v === 2 && x.strategy === 'hold';
export function holdInput({ rule, sold, shrink = 0, ...rest }) {
  const tp = rule.takeProfitPct === null || rule.takeProfitPct === undefined ? null : pctTxt(rule.takeProfitPct);
  const k = Math.max(0, Math.min(STRATEGY_BOUNDS.shrinkMax, Math.floor(Number(shrink)) || 0));
  /* 2026-12-01: a Spore's vault keeps a cash reserve (its genome's cashReserveBps of the vault's base), never bought: its bet pot refills from it.
   *   Absent (every owner-signed rule) = 0 = unchanged behaviour. */
  const keep = Math.max(0, Math.min(5000, Math.floor(Number(rule.keepBps) || 0)));
  return { ...decisionInput(rest), v: 2, strategy: 'hold', sellLossPct: pctTxt(rule.sellLossPct), takeProfitPct: tp, ruleAt: Number(rule.at), sold: !!sold, shrink: k, ...(keep ? { keepBps: keep } : {}), ...(Number(rule.minTrade) === 500000 ? { minTrade: 500000 } : {}) };
}
/** did the vault sell anything since its last Started event? (the vault's own events: a new Start is a new run) */
export function soldSinceStart(session) {
  if (!session) return false;
  const s = session.lastStart, k = (e) => Number(e.blockNumber) * 1e6 + Number(e.logIndex);
  /* v1.7: a sale for the body's cash (LIQ_TAG decision hash) is not the rule's exit */
  return (session.trades || []).some((t) => !t.buy && !isLiquidityHash(t.decisionHash) && (!s || k(t) > k(s)));
}
/** 2026-12-02, Spore rules only (rule.restS): is this vault in its exit? Its last own trade since Start is a sale, and it still holds stock or
 *  its rest is not over. After the rest it is a new cycle: it may buy again; after that buy its last trade is a buy, so nothing is sold back.
 *  The answer is recorded in the input (sold), so the decision replays. */
export function soldInCycle(session, { nowSec, lastTradeAt, restS, holds }) {
  if (!session) return false;
  const s = session.lastStart, k = (e) => Number(e.blockNumber) * 1e6 + Number(e.logIndex);
  const last = (session.trades || []).filter((t) => !isLiquidityHash(t.decisionHash) && (!s || k(t) > k(s))).sort((a, b) => k(a) - k(b)).pop();
  if (!last || last.buy) return false;
  return !!holds || !(Number(lastTradeAt) > 0) || Number(nowSec) - Number(lastTradeAt) < Number(restS);
}
/* ── v1.7 (2026-12-01, Phil: "the Spores manage their own wallet"): a LIQUIDITY sale. The Spore keeper posts a bounded request (spore.js
 *   planCash / verifierDemandeLiquidite) and the vault keeper sells part of the vault's stock through the vault's own trade() and caps. The
 *   input (version 3) records the request, so verifyTrade replays it: sell usdc x LIQ_SELL_BPS of value at the row's price, at most what
 *   it holds (tradeArgs then applies the per-trade cap and the 1 USDC floor). ── */
export const LIQ_SELL_BPS_VAULT = 10150;   /* = spore.js LIQ_SELL_BPS (the test checks they stay equal) */
export const isLiquidityInput = (x) => !!x && x.v === 3 && x.strategy === 'liquidity';
export function liquidityInput({ usdc, body, ...rest }) {
  return { ...decisionInput(rest), v: 3, strategy: 'liquidity', liqUsdc: BigInt(usdc).toString(), body: bas(body) };
}
export function liquidityFromInput(x) {
  const prix = Number(x.row.prix), held = BigInt(x.held);
  if (!(prix > 0) || held < LIMITS.STOCK_DUST) return { ordre: null, pourquoi: 'nothing to sell for its Spore' };
  const val = Number(BigInt(x.liqUsdc)) / 1e6 * LIQ_SELL_BPS_VAULT / 10000;
  const qte = Math.min(Number(held) / 10 ** DEC_STOCK, val / prix);
  return { ordre: { side: 'sell', token: x.stock, qte }, decision: { action: 'sell', cible: x.stock, qte, raison: 'cash for its Spore' }, pourquoi: 'sells part of its stock: its Spore needs cash' };
}
/**
 * Buy and hold on a vault (pure, replayable): agent-bloc.js ordreGarde on the vault's ONE stock, plus one rule of the vault: once it sold
 *   since the last Start, it goes on selling what is left (the per-trade cap may split the exit) and never buys again until a new Start.
 *   -> ordreGarde's answer, plus `fini` (true: sold out after a sale, nothing more to do until a new Start).
 */
export function holdFromInput(x) {
  const today = new Date(x.now * 1000).toISOString().slice(0, 10), maintenant = x.now * 1000;
  const heldRaw = BigInt(x.held), fl = floorFromInput(x);
  const qte = Number(heldRaw) / 10 ** DEC_STOCK, cost = Number(BigInt(x.cost)) / 1e6, prix = Number(x.row.prix);
  /* a 0.50 USDC buy of a dear stock is under STOCK_DUST (0.01 share): a v1.7 vault says it holds by value, else it would never sell it */
  const tient = fl < LIMITS.MIN_TRADE_USDC ? qte * prix >= 0.1 : heldRaw >= LIMITS.STOCK_DUST;
  if (x.sold && tient) {
    return { ordre: { side: 'sell', token: x.stock, qte }, decision: { action: 'sell', cible: x.stock, qte, raison: 'finishes its sale' }, fini: false,
      pourquoi: 'finishes selling what it holds after its sell order: back to USDC, it does not buy again until you press Start' };
  }
  /* the stop may have been lowered after the rules were signed: the sell-loss used stays 3 points under it (never under 1 %) */
  const stopPct = x.caps.stopLossBps / 100, slSigne = Number(x.sellLossPct);
  const slEff = slSigne + STRATEGY_BOUNDS.stopGapPts <= stopPct + 1e-9 ? slSigne : Math.max(STRATEGY_BOUNDS.sellLossMin, Math.round((stopPct - STRATEGY_BOUNDS.stopGapPts) * 100) / 100);
  const r = ordreGarde({
    cibles: [x.stock], stocks: new Set(x.achetable ? [x.stock] : []), tenues: tient ? { [x.stock]: qte } : {}, couts: tient && cost > 0 ? { [x.stock]: cost } : {},
    /* 01/12 (Phil's 3 USDC Spore: META 1.12 USDC "waiting to buy" for hours): its cash reserve left 0.92 to spend, under the vault's 1 USDC
     *   trade floor, so it never bought. A vault holding at least 1 USDC now spends at least 1 USDC (its reserve shrinks to what is left). */
    prix: { [x.stock]: prix }, usdc: Number((() => { const u = BigInt(x.usdc), kp = x.keepBps ? (BigInt(x.base) * BigInt(x.keepBps)) / 10000n : 0n; const s = u > kp ? u - kp : 0n; return s < fl && u >= fl && u < 2n * fl ? fl : s; })()) / 1e6, minUsdc: Number(fl) / 1e6, /* only a SMALL vault (under 2 USDC): a big one keeps its reserve */
    jour: { day: today, today: x.tradesToday, volumes: [{ t: maintenant - 1, usdc: Number(BigInt(x.volume24h)) / 1e6 }] }, maintenant, today,
    caps: { parTrade: Number(BigInt(x.caps.perTradeUsdc)) / 1e6, volume24h: Number(BigInt(x.caps.volume24hUsdc)) / 1e6, tradesParJour: x.caps.tradesPerDay, stopPertePct: x.caps.stopLossBps / 100,
      sellLossPct: slEff, gainPct: x.takeProfitPct === null ? null : Number(x.takeProfitPct) },
    base: Number(BigInt(x.base)) / 1e6, valeur: x.value === null ? NaN : Number(BigInt(x.value)) / 1e6, finis: x.sold ? [x.stock] : [], sortie: null, noms: {},
  });
  return { ...r, fini: (!!x.sold && !tient) || r.stop === true };
}

/**
 * The order the brain gave, turned into trade() arguments, or null with why. keeperMinOut comes from the server's price minus the vault's
 *   own slippage and 1 % more (the contract takes the MAX of it and its own TWAP floor: it can only make the trade stricter).
 */
export function tradeArgs(r, x, { nowSec, deadlineS = 300 } = {}) {
  if (!r || !r.ordre) return { args: null, why: (r && r.pourquoi) || 'no order' };
  const prix = Number(x.row.prix), slip = (Number(x.caps.slippageBps) + 100) / 10000;
  if (!(prix > 0)) return { args: null, why: 'no price for this stock right now' };
  if (r.ordre.side === 'buy') {
    const amountIn = BigInt(Math.floor(Number(r.ordre.usdc) * 1e6));
    if (amountIn < floorFromInput(x) || amountIn > BigInt(x.usdc)) return { args: null, why: 'buy amount outside the vault\'s balance or under ' + Number(floorFromInput(x)) / 1e6 + ' USDC' };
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
  /* a hold sell refused by the vault's PerTradeCap is asked again with a part halved `shrink` times (recorded in the input: replayable) */
  const k = isHoldInput(x) ? Math.max(0, Math.min(STRATEGY_BOUNDS.shrinkMax, Math.floor(Number(x.shrink)) || 0)) : 0;
  if (k > 0 && amountIn > (capRaw >> BigInt(k))) amountIn = capRaw >> BigInt(k);
  const usdVal = Number(amountIn) / 10 ** DEC_STOCK * prix;
  /* the v1.7 vault sells under its floor only when it sells everything (it leaves under STOCK_DUST) */
  const fl = floorFromInput(x), small = fl < LIMITS.MIN_TRADE_USDC, whole = small && usdVal >= 0.1 && held - amountIn < LIMITS.STOCK_DUST;
  if (!(amountIn > 0n) || (usdVal < Number(fl) / 1e6 && !whole)) return { args: null, why: 'sell under ' + Number(fl) / 1e6 + ' USDC: skipped' };
  const out = Math.floor(usdVal * (1 - slip) * 1e6);
  if (!(out > 0)) return { args: null, why: 'minimum received rounds to zero' };
  return { args: { buy: false, amountIn, keeperMinOut: BigInt(out), deadline: BigInt(nowSec + deadlineS) }, why: null };
}

/** does a Traded event match the brain re-run on its record? -> 'MATCH' | 'MISMATCH' | 'UNCHECKED' (with why) */
export function verifyTrade(trade, record) {
  if (!record || !record.input) return { verdict: 'UNCHECKED', why: 'the decision record was not kept (server restarted, or older than its memory)' };
  if (decisionHash(record.input) !== bas(trade.decisionHash)) return { verdict: 'MISMATCH', why: 'the record does not hash to the trade\'s decision hash' };
  if (isLiquidityInput(record.input)) {
    const lq = tradeArgs(liquidityFromInput(record.input), record.input, { nowSec: record.input.now }).args;
    /* review F5: the minimum received is replayed too when the trade carries it (the keeper's own record / the calldata) */
    const mo = trade.keeperMinOut ?? trade.minOut;
    const minOk = mo === undefined || mo === null || (lq && BigInt(mo) === lq.keeperMinOut);
    return lq && lq.buy === trade.buy && lq.amountIn === trade.amountIn && minOk ? { verdict: 'MATCH', why: null } : { verdict: 'MISMATCH', why: 'its liquidity request ordered another trade at that time' };
  }
  /* 2026-11-23: a hold decision (version 2) is replayed with the hold rule it recorded; every other record with the brain, as before */
  const r = isHoldInput(record.input) ? holdFromInput(record.input) : brainFromInput(record.input);
  const { args } = tradeArgs(r, record.input, { nowSec: record.input.now });
  if (!args) return { verdict: 'MISMATCH', why: 'its brain ordered nothing at that time' };
  if (args.buy !== trade.buy || args.amountIn !== trade.amountIn) return { verdict: 'MISMATCH', why: 'its brain ordered another trade at that time' };
  return { verdict: 'MATCH', why: null };
}

/* ── the copy (English, plain; SPEC 11.1 / 11.3 P3, P5; REVIEW5 R5-2) ── */
export const COPY = Object.freeze({
  title: 'Keep trading when this page is closed',
  intro: 'Your money goes into your own vault on Base, not into this browser. Our server sends its trades at the pace you set; the vault itself refuses anything outside your limits.',
  loss: 'You can lose up to your stop-loss (at most 20 %) plus about one trade.',
  /* SPEC 11.3 P3, ROUND 7: the 6-hour reversal limit is gone from the contract (its floor is 60 s), so only "stop <= 20 %" is stated;
   *   the pace is said by the P7 sentence next to the cadence fields (cadenceSentence) */
  limits: 'Stop-loss: at most 20 %. The pace of trading is your setting; how quickly the limit could be reached is shown under it.',
  notCovered: Object.freeze([
    'A stop halts trading; it does not sell. Stock still held keeps moving with the market.',
    'The limit is measured from the reference price set when you press Start.',
    'A stop is recorded at the next check or trade, not the instant the price crosses it.',
    /* 2026-11-25 (lot 6): the vault's TWAP check, in player words (it refuses a trade while the pool price is far from its recent average) */
    'After a sharp move, a sale can wait a few hours (about 3 to 5.5 h) while the price settles: your vault trades only when the pool price is close to its recent average.',
  ]),
  /* ROUND 7 (SPEC P7; REVIEW7 R7-1, R7-3) */
  cadenceDefault: 'Its pace is the one you chose above. A pace faster than one trade an hour is allowed only with a 24 h volume limit no larger than your deposit.',
  /* 2026-11-22 (Phil: "one panel that does all the auto trade"): ONE grid of limits on the page; the vault takes its limits from it
   *   (capsFromPanel), and the two contract rules it applies are said */
  fromAbove: 'It uses the limits and the pace you set above, and your budget as its deposit.',
  fromAboveStop: 'Its stop-loss is 20 %, the most a vault allows.',
  fromAboveVolume: 'Its 24 h volume is ${usd}, your deposit: a pace under one hour needs it.',
  /* an existing vault keeps ITS limits (read on chain) until its owner saves others: both are said, never one for the other */
  vaultLimits: 'Your vault’s limits now: {now}.',
  vaultLimitsDiffer: ' The limits above are different ({panel}): your vault keeps its own until you press Save limits, under More actions.',
  autoHint: 'Start creates it, deposits your amount and starts it: your wallet signs each step.',
  autoNote: 'Start: your wallet signs the creation, the USDC approval, the deposit and the start, one after the other. Each step is checked before the next; if one is refused, nothing more is sent.',
  /* SPEC P7 / REVIEW7 R7-1: a pace under one trade an hour is the owner's explicit choice — the pace field itself — and it is said back */
  fastSaid: 'You chose a pace faster than one trade an hour (“One decision every”, above). Set 60 minutes there for one trade an hour at most.',
  /* the ONE risk box of the page, in 24/7 mode (SPEC 11.1) */
  risk: 'I understand: I can lose up to my stop-loss plus about one trade; only I can withdraw.',
  priceAlert: 'The pool\'s price is about {pct} % away from your reference price (${usd}). Your loss limit still holds. If you did not expect this move, press Pause: withdrawing always works.',
  ownerOnly: 'Only you can withdraw, at any time: even when it is paused or stopped, and even if our server is down.',
  /* SPEC 11.3 P5 (text replaced in ROUND 5) and P6 (ROUND 5, R5-2; corrected in ROUND 6, R6-1: a plain transfer is not in base), verbatim */
  restart: 'If you restart while holding stock, then counted from your last start without stock you can lose up to your stop-loss, plus about one trade, plus about 10.5 % of the value of the stock you hold.',
  ratchet: 'Money you add with Deposit counts toward your loss limit. Taking it back out takes the same amount off the limit, and if the vault is then below its stop-loss it stops again. Top up only with Deposit here. Funds sent straight to the vault address are not counted in your stop-loss, and withdrawing them weakens it.',
  /* REVIEW6 R6-1, repeated next to the withdraw buttons (Phil 2026-11-22): a partial priced withdraw cuts base; withdrawAll sets base to 0 */
  withdrawNote: 'Withdraw USDC or Withdraw stock takes the value you withdraw off your loss limit. If part of it was sent straight to the vault address instead of with Deposit, withdrawing it weakens your stop-loss. Withdraw all empties the vault, so it does not.',
  /* 2026-11-25 (lot 6): what the server may do, said plainly: trade() through the vault only (KEEPER_SELECTORS), never a withdraw */
  server: 'Our server can only trade through your vault, within its limits, following the rules your wallet signed. It can never withdraw, and no AI moves your vault\'s money. Pause stops it at once; Withdraw all brings everything back to your wallet.',
  /* 2026-11-23 (Phil): 24/7 is Buy and hold only; the sell rules the owner's wallet signed, read back from the server */
  holdRules: 'Running 24/7 with Buy and hold: it buys your budget once, then sells everything at -{loss} % (your sell-loss){gain} from the price it paid, and does not buy again until you press Start. Signed by your wallet on {when}.',
  holdGain: ' or +{gain} % (your take-profit)',
  holdUnsigned: 'Your wallet has not signed sell rules for this vault yet. Until it does, our server keeps the earlier rule for it (it trades on price moves). Press Start or Save sell rules: your wallet signs a message, no transaction, no fee.',
  holdUnread: 'The sell rules saved for this vault could not be read right now.',
  holdSign: 'Your wallet signs a message with these sell rules (no transaction, no fee). Our server sells only through your vault, within its limits.',
  holdDefaults: 'Starting values, not proven to win: change them to fit you.',
  holdStopGap: 'Your stop must be at least 3 points above the sell-loss (8 % needs a stop of 11 % or more), so a sale in parts ends before the stop halts the vault.',
  holdCapHalt: 'The sale was refused by your vault\'s max per trade or by the pool\'s depth, even in parts down to $1: selling is halted on this state. Raise the max per trade, or take the stock out (Withdraw stock).',
  holdMax: "At most 9.5 % for each: beyond that, your vault's own price protection blocks the sale (it refuses any trade once the price is about 10 % from where it started).",
});

/* ══ 2026-11-23 — MISSION #8 (Phil's live test, SPCXc: a SECOND create() was sent 24 s after the first, 0 logs, gas lost) ═════════════
 *   The server's read can lag (index, 15 s cache, a node behind): it is never trusted alone for "no vault yet". Before create(), the page
 *   reads the chain through the user's own wallet provider: the factory's predict(owner, stock) — it must be the address P4 computed —
 *   and eth_getCode at that address. Code there = the vault exists: create() is never offered again. Reads only, nothing is signed.
 *   request: (method, params) => Promise (the wallet provider's request, eth_call / eth_getCode only). -> { existe, vault, why } */
export async function vaultSurChaine({ request, factory, owner, stock, attendu = null }) {
  const f = bas(factory), o = bas(owner), s = bas(stock);
  if (!ADR.test(f) || !ADR.test(o) || !ADR.test(s)) return { existe: null, vault: null, why: 'an address is not valid: nothing sent' };
  let vault = null;
  try { vault = decodeAddress(await request('eth_call', [{ to: f, data: calldata.predict(o, s) }, 'latest'])); }
  catch (_) { return { existe: null, vault: null, why: 'the factory\'s predict() could not be read from the chain: nothing sent' }; }
  if (attendu && bas(attendu) !== vault) return { existe: null, vault, why: 'the factory\'s predicted address is not the one this page computed: nothing sent' };
  let code = null;
  try { code = String(await request('eth_getCode', [vault, 'latest'])); } catch (_) { return { existe: null, vault, why: 'the code at your vault\'s address could not be read from the chain: nothing sent' }; }
  if (!/^0x[0-9a-f]*$/i.test(code)) return { existe: null, vault, why: 'the code at your vault\'s address could not be read from the chain: nothing sent' };
  return { existe: code.length > 2, vault, why: null };
}
/* 2026-11-23 (mission #8): the panel's starting values in 24/7 mode — never an old browser agent's record. sellLoss 8 / take-profit 9 /
 *   stop 11 (game639), 1000 trades a day (the vault's own maximum is 1440), the rest the page's own starting values. */
export const VAULT_PANEL_DEFAULTS = Object.freeze({ sellLoss: 8, gain: 9, loss: 11, day: 1000, cap: 5, vol: 20, pace: 60, cost: 1, vcSlip: 1, vcInverse: 300 });
/* an existing vault's own limits (read on chain) as the panel's fields: the vault IS the source of truth in 24/7 mode */
export function panelFromCaps(c) {
  const u = (raw) => Number(BigInt(raw)) / 1e6;
  return { cap: u(c.perTradeUsdc), vol: u(c.volume24hUsdc), day: Number(c.tradesPerDay), loss: Number(c.stopLossBps) / 100,
    pace: Math.max(1, Math.round(Number(c.cooldown) / 60)), vcSlip: Number(c.slippageBps) / 100, vcInverse: Number(c.reverseDelay) };
}
/* 2026-11-23 (mission #8): the header line in 24/7 mode says what RUNS — the vault's Buy and hold with the signed (or about to be signed)
 *   rules, 24/7. Never the browser's Active copy (one decision a minute while this page is open, half of each gain buys TBLOCK). */
export function vaultSubtitle({ sym, sellLossPct, takeProfitPct }) {
  const n = (x) => { const v = Number(x); return Number.isFinite(v) && v > 0 ? String(Math.round(v * 100) / 100) : null; };
  const sl = n(sellLossPct), tp = takeProfitPct === null || takeProfitPct === undefined || takeProfitPct === '' ? null : n(takeProfitPct);
  const s = String(sym || 'this stock');
  if (!sl) return 'Buys ' + s + ' for you, holds it, and sells at your signed rules, 24/7.';
  return 'Buys ' + s + ' for you, holds it, and sells at -' + sl + ' %' + (tp ? ' or +' + tp + ' %' : '') + ' (your signed rule' + (tp ? 's' : '') + '), 24/7.';
}
/* 2026-11-23 (mission #8): Restart in the dashboard — offered on a Paused or Stopped vault (never Idle: that is Start), with the same
 *   checks as Start (checkStart: P2, loss limit, a deposit) and P1; Pause only while Running. -> { pause, restart, restartOk, why } */
export function dashboardButtons(s, rootAnchor, p1) {
  if (!s) return { pause: false, restart: false, restartOk: false, why: null };
  if (s.status === 1) return { pause: true, restart: false, restartOk: false, why: null };
  if (s.status !== 2 && s.status !== 3) return { pause: false, restart: false, restartOk: false, why: null };
  const g = checkStart(s, rootAnchor);
  if (!g.ok) return { pause: false, restart: true, restartOk: false, why: g.why };
  if (!(p1 && p1.ok)) return { pause: false, restart: true, restartOk: false, why: (p1 && p1.why) || 'checking the price against the outside reference…' };
  return { pause: false, restart: true, restartOk: true, why: null };
}
