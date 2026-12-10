/* prediction-keeper.js -- the server's SETTLE TRIGGER and MARKET OPENER for the prediction game (PredictionMarketV1). settle(id) and
 *   expire(id) are PUBLIC: anyone may call them (the page offers them to any wallet); this keeper only saves players the wait.
 *   openMarket(assetId, kind, obsEnd) is operator-only: the opener runs only while the contract's operator() IS this keeper's address
 *   (the owner signs setOperator(keeper) on the deploy page). The opener never sets a price: openMarket takes no K, the contract reads
 *   it on chain at open (current pool TWAP off-hours, Chainlink + pool midpoint otherwise).
 * WHAT IT DOES, AND NOTHING ELSE:
 *   - NOTHING while the deploy record is null (no address), in trial mode, without a key, or with a key whose address is not the
 *     gas-only keeper named by the caller. The key comes from process.env in the server, and its value is never shown, logged or
 *     returned (etat() carries the address only).
 *   - WITH it: every `intervalleMs`, the markets the server's reader holds; for each OPEN market whose obsEnd has passed (dueAction:
 *     settle in the 30 min after obsEnd, expire after), it RE-READS market(id) on chain, SIMULATES the call from the key's address,
 *     and sends ONE transaction per round at most, only if the simulation passes. A refused simulation is "not yet", never a failure.
 *   - OPENER, only when nothing is due to settle and operator() == the keeper (read each round): per asset and kind, the NEXT market of
 *     the contract's calendar (planOuvertures below: hourly = the next whole hour with >= 15 min of betting, POOL_ONLY off-hours /
 *     TWO_FAMILY when its hour touches the cash session; daily = the next US close (16:00 New York) or reopen (09:30 after a closed
 *     day); weekly = the next reopen after a closure or Friday close), only for a type whose cap read on chain (assetInfo) is > 0 and,
 *     for the two-family types, only for an asset with a feed. Never when a market for that (asset, kind, obsEnd) exists (the reader's
 *     markets + the markets after them re-read on chain + this keeper's own sends). Simulated before sending, like settle.
 *   - ONLY EVER settle(uint256), expire(uint256) or openMarket(uint256,uint8,uint256) to the game contract, value 0, chain 8453,
 *     gas <= gasMaxParTx, fee <= maxFeeWei (verifierEnvoi throws BEFORE the signature otherwise; an openMarket must be exactly the
 *     planned three words).
 *   - NO DOUBLE SEND: a market (or an opening) with a transaction in flight or already mined by this keeper is never sent again; one
 *     transaction in flight at a time.
 *   - BUDGET (settle and open share it): at most `envoisParJour` sends and `weiParJour` of fees (gas x maxFee, the worst case) per UTC
 *     day; then it waits for the next day. STOP after `echecsMax` failures in a row (a mined revert, a refused send, a tx never
 *     included), until a restart.
 *   - The same key runs the other keepers: every send goes through `exclusif` (their shared lock), so no nonce is taken twice. */
import { adresseDe } from './signeur-secp256k1.js';
import { signerEip1559 } from './tx-eip1559.js';
import { SEL, data as calls, read, decodeMarket, dueAction, TWAP_WINDOW, GRACE } from './prediction.js';
import { selecteur } from './keccak.js';
import { simRefusee } from './simulation-lue.js';
/* 2026-11-29: the PredictionSandbox is the game's operator once its owner signs setOperator(sandbox); the keeper then opens its schedule
 *   through sandbox.keeperOpen(assetId, kind, obsEnd), free, exactly the same market */
export const SEL_KEEPER_OPEN = selecteur('keeperOpen(uint256,uint8,uint256)').toLowerCase();
/** where the keeper may send an opening. 2026-12-05 (live V3 switch): the V3 operator was the PredictionSandbox copied from V2, a contract
 *  bound to V2 (its MARKET()): opening "via the sandbox" opened on V2. The sandbox route now needs MARKET() == the served game, read on chain.
 *  -> { via: 'direct' | 'sandbox' | null, pourquoi } */
export function routeOuverture({ operateur, moi, sandbox = null, marcheDuSandbox = null, contrat }) {
  const L = (x) => (x == null ? null : String(x).toLowerCase());
  const op = L(operateur), sb = L(sandbox);
  if (op === null) return { via: null, pourquoi: 'operator() not read: nothing is opened' };
  if (op === L(moi)) return { via: 'direct', pourquoi: null };
  if (sb && op === sb) {
    const m = L(marcheDuSandbox);
    if (m === L(contrat)) return { via: 'sandbox', pourquoi: null };
    return { via: null, pourquoi: 'operator() is the sandbox ' + op + ', bound to the game ' + (m || '(MARKET() not read)') + ', not to ' + L(contrat) + ': nothing is opened (the owner signs setOperator(keeper) on this game)' };
  }
  return { via: null, pourquoi: 'operator() is ' + op + ', not this keeper: the server opens nothing (the owner signs setOperator on the deploy page)' };
}
export const SEL_MARKET = selecteur('MARKET()').toLowerCase();
export const keeperOpenData = (a, k, e) => SEL_KEEPER_OPEN + BigInt(a).toString(16).padStart(64, '0') + BigInt(k).toString(16).padStart(64, '0') + BigInt(e).toString(16).padStart(64, '0');

/* 2026-11-24 opener budget (numbers in the BUILD report of this change): at most 9 assets x 24 hourly + 9 daily + 9 weekly = 234 opens
 *   and as many settles/expires a UTC day = 468 sends; 500 leaves a margin. Fees: gas x maxFee per send is counted at the worst case;
 *   Each send is counted at gas x maxFee, maxFee = 2 x base fee + priority (Base read 2026-11-24: base ~0.005 gwei, so ~0.011 gwei);
 *   openMarket measured 147,488-212,141 gas on the fork, x 1.2 margin ~ 255,000 gas -> ~2.8e12 wei a send, 500 sends ~ 0.0014 ETH:
 *   weiParJour = 0.005 ETH leaves room for a base fee ~3.5 x higher before the opener pauses for the day (L1 data fees not counted).
 *   One send per round at 120 s = at most 720 sends a day, above 468. */
export const BORNES_DEFAUT = Object.freeze({ intervalleMs: 120000, gasMaxParTx: 900000n, maxFeeWei: 2000000000n, prioWeiMax: 1000000n,
  echecsMax: 3, inclusionMaxMs: 120000, envoisParJour: 500, weiParJour: 5000000000000000n /* 0.005 ETH */, simulationsOuvertureParTour: 3,
  relanceMs: 15000 /* 2026-12-10: after a send while more is due, the next round comes this soon (a lock has only GRACE = 30 min) */ });

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const msg = (e) => String((e && e.message) || e).slice(0, 200);
const mot = (hex, i) => { const m = low(hex).replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 && /^[0-9a-f]+$/.test(m) ? BigInt('0x' + m) : null; };

/* ---------- the contract's calendar (NYCalendar.sol + PredictionMarketV1.sol, ported 1:1; the fork banc compares it with the chain) ---------- */
export const KIND_ID = Object.freeze({ HOURLY: 0, DAILY: 1, WEEKLY: 2 });
export const MAX_LEAD = Object.freeze({ 0: 86400, 1: 4 * 86400, 2: 10 * 86400 });
export const HOLIDAY_NOTICE = 11 * 86400;
export const MIN_PARIS_S = 900; /* the opener's own choice: a market it opens leaves at least 15 min of betting (contract: > 0) */
const DAY = 86400, OPEN_SEC = 34200, CLOSE_SEC = 57600, fl = Math.floor;
function daysFromCivil(y, m, d) {
  if (m <= 2) y -= 1;
  const era = fl(y / 400), yoe = y - era * 400, mp = m > 2 ? m - 3 : m + 9, doy = fl((153 * mp + 2) / 5) + d - 1;
  return era * 146097 + yoe * 365 + fl(yoe / 4) - fl(yoe / 100) + doy - 719468;
}
function yearOfDays(z) {
  z += 719468;
  const era = fl(z / 146097), doe = z - era * 146097, yoe = fl((doe - fl(doe / 1460) + fl(doe / 36524) - fl(doe / 146096)) / 365);
  let y = yoe + era * 400;
  const doy = doe - (365 * yoe + fl(yoe / 4) - fl(yoe / 100)), mp = fl((5 * doy + 2) / 153), m = mp < 10 ? mp + 3 : mp - 9;
  if (m <= 2) y += 1;
  return y;
}
export const weekday = (dayNum) => (dayNum + 4) % 7;
const nthSunday = (y, m, n) => { const d1 = daysFromCivil(y, m, 1); return d1 + ((7 - weekday(d1)) % 7) + 7 * (n - 1); };
export function isDST(ts) { const y = yearOfDays(fl(ts / DAY)); return ts >= nthSunday(y, 3, 2) * DAY + 7 * 3600 && ts < nthSunday(y, 11, 1) * DAY + 6 * 3600; }
export const toLocal = (ts) => ts - (isDST(ts) ? 4 : 5) * 3600;
export const localDay = (ts) => fl(toLocal(ts) / DAY);
/* 2026-11-26 (Phil t1033u, Thanksgiving): the game's calendar only knows a holiday its owner flagged (holiday(localDay), setHoliday(localDay, true), at least
 *   HOLIDAY_NOTICE ahead): nobody flagged Nov 26, so the game had no stock price all day and the keeper could open nothing for the session. This list is ADVISORY:
 *   it never opens, skips or sends anything, it only says (in /sante and on the page) which NYSE full closures the chain does not know yet. */
export const FERIES_NYSE = [['2026-11-26', 'Thanksgiving'], ['2026-12-25', 'Christmas Day'], ['2027-01-01', 'New Year Day'], ['2027-01-18', 'Martin Luther King Day'],
  ['2027-02-15', 'Presidents Day'], ['2027-03-26', 'Good Friday'], ['2027-05-31', 'Memorial Day'], ['2027-06-18', 'Juneteenth (observed)'], ['2027-07-05', 'Independence Day (observed)'],
  ['2027-09-06', 'Labor Day'], ['2027-11-25', 'Thanksgiving'], ['2027-12-24', 'Christmas Day (observed)']];
const jourDeIso = (iso) => fl(Date.parse(iso + 'T00:00:00Z') / 86400000);
export function ferieDuJour(ts) { const d = localDay(ts), f = FERIES_NYSE.find(([iso]) => jourDeIso(iso) === d); return f ? f[1] : null; }
export function feriesProches(ts, horizon = 45) { const d0 = localDay(ts); return FERIES_NYSE.map(([iso, nom]) => ({ iso, nom, day: jourDeIso(iso) })).filter((f) => f.day >= d0 && f.day <= d0 + horizon); }
/* 2026-11-26 (Phil t1034u: the owner key is lost, nobody can flag a holiday any more): a market whose price the game cannot read is REFUNDED by the contract
 *   (STALE_ORACLE / EXPIRED: stakes go back, no fee), so money is never lost, but it sits locked until then. The server therefore never OPENS and never BETS (the
 *   24/7 agents) on a market that settles on a known NYSE closure: a Daily / Weekly whose end falls on that day, an Hourly whose window touches that day's session. */
export function feriePourMarche(kind, obsEnd) {
  const e = Number(obsEnd), k = Number(kind);
  if (!Number.isFinite(e) || e <= 0) return null;
  const nom = (d) => { const f = FERIES_NYSE.find(([iso]) => jourDeIso(iso) === d); return f ? f[1] : null; };
  const sess = (ts) => { const l = toLocal(ts), d = fl(l / DAY), s = l % DAY; return !isWeekend(d) && s >= OPEN_SEC && s < CLOSE_SEC ? nom(d) : null; };
  return k === 0 ? (sess(e - TWAP_WINDOW) || sess(e - 1)) : nom(localDay(e));
}
export const marcheSurFerie = (kind, obsEnd) => feriePourMarche(kind, obsEnd) !== null;
/** drapeau(day) = true / false / null (not read). Says only what the chain does not know yet; null when there is nothing to say. */
export function texteFeries(ts, proches, drapeau, notice = HOLIDAY_NOTICE) {
  const d0 = localDay(ts), out = [];
  for (const f of proches) {
    if (drapeau(f.day) !== false) continue;
    const limite = new Date((f.day * DAY - notice) * 1000).toISOString().slice(0, 10);
    if (f.day === d0) out.push('today (' + f.nom + ') is a US market holiday the game does not know: no stock prices, so session markets cannot open or be priced');
    else if (f.day * DAY - toLocal(ts) >= notice) out.push(f.iso + ' (' + f.nom + ') is not flagged on the game: its owner (on v2 also its operator) must call setHoliday(' + f.day + ', true) before ' + limite);
    else out.push(f.iso + ' (' + f.nom + ') is not flagged and the ' + Math.round(notice / DAY) + '-day notice has passed: no stock prices that day');
  }
  return out.length ? out.join(' | ').slice(0, 400) : null;
}
export function fromLocal(day, sec) { const l = day * DAY + sec, u4 = l + 4 * 3600; return isDST(u4) ? u4 : l + 5 * 3600; }
const isWeekend = (d) => { const x = weekday(d); return x === 0 || x === 6; };
/** ferie(localDay) -> true when the contract's holiday(localDay) is set */
export const isTradingDay = (d, ferie) => !isWeekend(d) && !ferie(d);
export function inSession(ts, ferie) { const l = toLocal(ts), d = fl(l / DAY), s = l % DAY; return isTradingDay(d, ferie) && s >= OPEN_SEC && s < CLOSE_SEC; }
export const windowTouchesSession = (start, end, ferie) => inSession(start, ferie) || inSession(end - 1, ferie);
export function isValidLongSettle(ts, kind, ferie) {
  const l = toLocal(ts), d = fl(l / DAY), s = l % DAY;
  if (!isTradingDay(d, ferie)) return false;
  const reopen = s === OPEN_SEC && !isTradingDay(d - 1, ferie), close = s === CLOSE_SEC;
  return kind === KIND_ID.DAILY ? close || reopen : reopen || (close && weekday(d) === 5);
}
/** the first daily / weekly settle time with at least TWAP_WINDOW + minParis to go and within the contract's lead, or null */
export function prochainLong(nowS, kind, ferie, minParis = MIN_PARIS_S, ok = null /* V3: also openable now with its default K */) {
  const d0 = localDay(nowS);
  for (let d = d0; d <= d0 + 11; d++) for (const s of [OPEN_SEC, CLOSE_SEC]) {
    const t = fromLocal(d, s), lead = t - nowS;
    if (lead < TWAP_WINDOW + minParis || lead > MAX_LEAD[kind]) continue;
    if (isValidLongSettle(t, kind, ferie) && (!ok || ok(t))) return t;
  }
  return null;
}
export const cleOuverture = (assetId, kind, obsEnd) => assetId + ':' + kind + ':' + obsEnd;
/** V3 (2026-12-05, PredictionMarketV3.defaultStrikeAt, Grok GB-26): the moment openMarket fixes for K. Mirrors the contract line for line;
 *  checked against the compiled contract on a local chain (test-prediction-v3-keeper-20261205.mjs). 0 = the contract refuses (BadTime). */
export const DEFAULT_K_GAP = 3 * 3600;
/** the days the keeper reads holiday() for, around today (local): the planner never asks outside (test-prediction-v3-keeper G-series) */
export const FERIES_AVANT = 10, FERIES_APRES = 11;
export function defaultStrikeAt(kind, obsEnd, ferie = () => false) {
  const e = Number(obsEnd);
  if (!Number.isFinite(e) || e < 7 * DAY || e > 2 ** 40 - 1) return 0;
  if (Number(kind) === KIND_ID.HOURLY) {
    const k = e - DEFAULT_K_GAP;
    if (!windowTouchesSession(e - TWAP_WINDOW, e, ferie) || inSession(k - 1, ferie)) return k;
  }
  const ref = Number(kind) === KIND_ID.WEEKLY ? e - 5 * DAY : e - TWAP_WINDOW;
  let d = fl(toLocal(ref) / DAY);
  for (let i = 0; i < 16; i++) { const c = fromLocal(d, CLOSE_SEC); if (isTradingDay(d, ferie) && c <= ref) return c; d -= 1; }
  return 0;
}
/** V3: may this market open now with its default K? (the contract's _open: betting time before the K hour, K in session when two-family) */
export function ouvrableV3(nowS, kind, obsEnd, deuxFamilles, ferie = () => false, minParis = MIN_PARIS_S) {
  const k = defaultStrikeAt(kind, obsEnd, ferie);
  if (!k || k + TWAP_WINDOW > Number(obsEnd)) return null;
  if (k - TWAP_WINDOW - Number(nowS) < minParis) return null;   /* betting closes at k - 1 h: at least minParis to bet */
  if (deuxFamilles && !inSession(k - 1, ferie)) return null;
  return k;
}

/** pure: the markets the opener should open now, in order (obsEnd, kind, asset), minus those that exist.
 *  actifs = [{ id, feed, capOff, capSession, capLong }] as read on chain (assetInfo); existants = Set of cleOuverture(...) */
/* 2026-11-25 lot 16 (Phil GO 19:52, "fewer markets so agents meet") + lot 17 (Phil t1008u: "why only GOOGL, AMZN, SNDK?"): hourly markets
 *   only for the most played stocks of the LAST 24 H, computed each round from the bets read on chain (choisirHoraires), never a fixed list.
 *   Daily and weekly stay for every stock; markets already open settle as before. horaires = asset ids allowed hourly; null = every asset. */
export const HORAIRES_N = 2, HORAIRES_MIN = 2, FENETRE_BLOCS = 432000; /* 24 h at Base's 0.2 s blocks (measured 2026-11-25); the keeper measures it (blocsParJour) */
/** pure: the asset ids opened hourly = top HORAIRES_N of the last 24 h by MATCHED bets first (lot 27, Phil t1030u: bets on a market where both sides
 *  have stake, or that settled), then distinct agents, then bets, then asset id -- agents meet where they already met; at least
 *  HORAIRES_MIN (a quiet day is filled from the lowest asset ids, so a new player always has an hourly market) */
export function choisirHoraires({ bets = [], markets = [], head, actifs = [], n = HORAIRES_N, min = HORAIRES_MIN, fenetre = FENETRE_BLOCS }) {
  const assetDe = new Map(markets.map((m) => [Number(m.id), Number(m.asset)])), sc = new Map();
  const apparie = new Map(markets.map((m) => [Number(m.id), !!m && (m.state === 2 || (m.state === 1 && Array.isArray(m.pot) && BigInt(m.pot[0]) > 0n && BigInt(m.pot[1]) > 0n))]));
  const elig = new Set(actifs.filter((a) => BigInt(a.capOff || 0) > 0n || BigInt(a.capSession || 0) > 0n).map((a) => Number(a.id)));
  for (const b of bets) {
    let blk = null; try { blk = Number(BigInt(b.block)); } catch (_) { blk = null; }
    if (blk === null || !(blk >= Number(head) - fenetre)) continue;
    const a = assetDe.get(Number(b.id)); if (a === undefined || !elig.has(a)) continue;
    const x = sc.get(a) || { a, ag: new Set(), n: 0, m: 0 }; x.ag.add(String(b.agent).toLowerCase()); x.n += 1; if (apparie.get(Number(b.id))) x.m += 1; sc.set(a, x);
  }
  const top = [...sc.values()].sort((x, y) => y.m - x.m || y.ag.size - x.ag.size || y.n - x.n || x.a - y.a).slice(0, n).map((x) => x.a);
  for (const a of [...elig].sort((x, y) => x - y)) { if (top.length >= min) break; if (!top.includes(a)) top.push(a); }
  return top;
}
export function planOuvertures({ nowS, actifs, ferie = () => false, existants = new Set(), minParis = MIN_PARIS_S, horaires = null, v3 = false }) {
  const H = Array.isArray(horaires) ? new Set(horaires.map(Number)) : null;
  const out = [];
  /* V3: K is read DEFAULT_K_GAP before the end and betting closes an hour before that: the hourly is planned that much further ahead */
  const h = Math.ceil((nowS + TWAP_WINDOW + minParis + (v3 ? DEFAULT_K_GAP : 0)) / 3600) * 3600;
  const deux = windowTouchesSession(h - TWAP_WINDOW, h, ferie);
  const okL = (kind) => (v3 ? (t) => ouvrableV3(nowS, kind, t, true, ferie, minParis) !== null : null);
  const fins = [[KIND_ID.HOURLY, h], [KIND_ID.DAILY, prochainLong(nowS, KIND_ID.DAILY, ferie, minParis, okL(KIND_ID.DAILY))], [KIND_ID.WEEKLY, prochainLong(nowS, KIND_ID.WEEKLY, ferie, minParis, okL(KIND_ID.WEEKLY))]];
  for (const [kind, obsEnd] of fins) {
    if (obsEnd === null) continue;
    for (const a of actifs) {
      if (kind === KIND_ID.HOURLY && H && !H.has(Number(a.id))) continue; /* lot 16: hourly only for the featured stocks */
      const deuxFamilles = kind !== KIND_ID.HOURLY || deux;
      const cap = kind === KIND_ID.HOURLY ? (deux ? a.capSession : a.capOff) : a.capLong;
      if (!(BigInt(cap || 0) > 0n)) continue;
      if (deuxFamilles && (!ADR.test(low(a.feed)) || /^0x0{40}$/.test(low(a.feed)))) continue; /* no Chainlink feed: no two-family market */
      if (existants.has(cleOuverture(a.id, kind, obsEnd))) continue;
      const strikeAt = v3 ? ouvrableV3(nowS, kind, obsEnd, deuxFamilles, ferie, minParis) : null;
      if (v3 && strikeAt === null) continue;   /* V3: the contract would refuse it now (BadTime): not sent */
      out.push({ assetId: a.id, kind, obsEnd, mode: deuxFamilles ? 1 : 0, cap: BigInt(cap), ...(v3 ? { strikeAt } : {}) });
    }
  }
  return out.sort((x, y) => x.obsEnd - y.obsEnd || x.kind - y.kind || x.assetId - y.assetId);
}

/** pure: the due markets, oldest obsEnd first, minus the ones this keeper already sent (in flight or mined) */
/* 2026-12-10 (prod: 5 lines missed on 08-09/12, read on chain): EARLIEST DEADLINE first. A lock is only possible until strikeAt + GRACE
 *   (missed = the market refunds), a settle until obsEnd + GRACE (missed = it refunds by expire), an expire has no deadline. At the same
 *   deadline a lock goes before a settle. Before, the order was by obsEnd: expires first, locks of markets ending later last. */
const ECHEANCE = { lockStrike: (m) => m.strikeAt + GRACE, settle: (m) => m.obsEnd + GRACE, expire: () => Infinity };
const RANG = { lockStrike: 0, settle: 1, expire: 2 };
export function deciderPrediction({ markets, nowS, envoyes = new Set() }) {
  return markets.map((m) => ({ m, action: dueAction(m, nowS) })).filter((x) => x.action && !envoyes.has(x.m.id + ':' + x.action))
    .sort((x, y) => (ECHEANCE[x.action](x.m) - ECHEANCE[y.action](y.m)) || (RANG[x.action] - RANG[y.action]) || (x.m.id - y.m.id))
    .map((x) => ({ id: x.m.id, action: x.action }));
}

/** throws BEFORE any signature unless tx is exactly settle(uint256) / expire(uint256), or openMarket(uint256,uint8,uint256) equal to
 *  `ouverture` word for word, to the game, value 0, within the caps */
export function verifierEnvoi(tx, { contrat, chainId, bornes = BORNES_DEFAUT, ouverture = null, sandbox = null }) {
  const d = low(tx.data);
  /* the ONE other destination: keeperOpen on the sandbox (the game's operator), exactly the planned opening */
  if (sandbox && low(tx.to) === low(sandbox)) {
    if (!ouverture || d !== keeperOpenData(ouverture.assetId, ouverture.kind, ouverture.obsEnd)) throw new Error('prediction keeper: to the sandbox, only keeperOpen exactly as planned');
    if (BigInt(tx.value || 0) !== 0n) throw new Error('prediction keeper: value must be 0');
    if (BigInt(tx.chainId) !== BigInt(chainId)) throw new Error('prediction keeper: wrong chain');
    if (BigInt(tx.gas) > BigInt(bornes.gasMaxParTx)) throw new Error('prediction keeper: gas above the cap');
    if (BigInt(tx.maxFeePerGas) > BigInt(bornes.maxFeeWei)) throw new Error('prediction keeper: fee above the cap');
    return true;
  }
  if (low(tx.to) !== low(contrat)) throw new Error('prediction keeper: destination is not the game contract');
  /* V3 (2026-12-05): lockStrike(uint256) too (it only reads K at strikeAt; anyone may call it) */
  const regle = (d.startsWith(SEL.settle) || d.startsWith(SEL.expire) || d.startsWith(SEL.lockStrike)) && d.length === 10 + 64;
  const ouvre = d.startsWith(SEL.openMarket);
  if (!regle && !ouvre) throw new Error('prediction keeper: only settle(uint256), expire(uint256), lockStrike(uint256) or openMarket(uint256,uint8,uint256) is ever sent');
  if (ouvre) {
    if (!ouverture) throw new Error('prediction keeper: an openMarket is only sent for a planned opening');
    if (d !== calls.openMarket(ouverture.assetId, ouverture.kind, ouverture.obsEnd)) throw new Error('prediction keeper: openMarket must be exactly (asset, kind, obsEnd) as planned, nothing else');
  }
  if (BigInt(tx.value || 0) !== 0n) throw new Error('prediction keeper: value must be 0');
  if (BigInt(tx.chainId) !== BigInt(chainId)) throw new Error('prediction keeper: wrong chain');
  if (BigInt(tx.gas) > BigInt(bornes.gasMaxParTx)) throw new Error('prediction keeper: gas above the cap');
  if (BigInt(tx.maxFeePerGas) > BigInt(bornes.maxFeeWei)) throw new Error('prediction keeper: fee above the cap');
  return true;
}

/** pure: may this send fit today's budget? */
export function budgetOk(jour, coutWei, bornes = BORNES_DEFAUT) {
  if (jour.envois + 1 > bornes.envoisParJour) return 'daily send budget spent (' + bornes.envoisParJour + ')';
  if (jour.wei + BigInt(coutWei) > BigInt(bornes.weiParJour)) return 'daily fee budget spent';
  return null;
}

export function creerKeeperPrediction({ cle = null, contrat = null, chaine = 8453, keeperAttendu = null, lireMarches = null, rpc = null, rpcEnvoi = null,
  horaires = null /* lot 16/17: asset ids opened hourly, or a reader of the recent bets (choisirHoraires); null = all */, journal = () => {}, bornes: bIn = {}, maintenant = () => Date.now(), exclusif = (fn) => fn(), desactive = null, ouvrir = true, sandbox = null /* 2026-11-29: the PredictionSandbox address, when it is the game's operator */,
  v3 = false /* 2026-12-05: the game is PredictionMarketV3 (default K earlier, lockStrike): markets are planned with its rules */ } = {}) {
  const bornes = { ...BORNES_DEFAUT, ...bIn };
  const SB = /^0x[0-9a-f]{40}$/.test(String(sandbox || '').toLowerCase()) ? String(sandbox).toLowerCase() : null;
  /* 2026-12-10: one tx per round; a round that SENT while more was due comes back after relanceMs, else the normal pace (a refusal or a
   *   node failure never speeds the loop up) */
  const prochainDelai = (r, dusVus) => (r && r.fait === true && Number(dusVus) > 1 ? bornes.relanceMs : bornes.intervalleMs);
  const off = (pourquoi) => ({ etat: () => ({ etat: 'OFF', pourquoi, adresse: null, ouvreur: { etat: 'OFF', pourquoi } }), tour: async () => ({ fait: false, pourquoi }), demarrer: () => false, arreter: () => {}, prochainDelai });
  if (desactive) return off(String(desactive));
  const C = ADR.test(low(contrat)) ? low(contrat) : null;
  if (!C) return off('the prediction game is not deployed: nothing is settled or opened');
  if (!cle) return off('no keeper key is set: the server settles nothing (anyone may settle from the page)');
  if (!ADR.test(low(keeperAttendu))) return off('no gas-only keeper address is named: nothing is settled');
  if (typeof rpc !== 'function' || typeof lireMarches !== 'function') return off('no RPC reader');
  let moi;
  try { moi = low(adresseDe(cle)); } catch (_) { return off('the keeper key is malformed (its value is never shown)'); }
  if (moi !== low(keeperAttendu)) return off('the keeper key is not the gas-only keeper ' + low(keeperAttendu) + ': nothing is settled');
  const envoi = typeof rpcEnvoi === 'function' ? rpcEnvoi : rpc;
  const chainId = Number(chaine);
  const st = { etat: 'ON', adresse: moi, contrat: C, chaineVue: false, enVol: null, echecsSuite: 0, arret: null, envoyes: new Set(), jour: { jour: null, envois: 0, wei: 0n },
    compteurs: { tours: 0, envois: 0, inclus: 0, reverts: 0, refusSimulation: 0, lecturesRatees: 0, envoisRefuses: 0, nonInclus: 0, budget: 0, ouvertures: 0, refusOuverture: 0 },
    attente: null, dernier: null, erreurs: [],
    ouvreur: { etat: 'OFF', pourquoi: ouvrir ? 'operator() not read yet' : 'disabled by the server', operateur: null, prochain: null, feries: null } };
  const caches = { actifs: null, actifsA: 0, feries: new Map(), feriesConnus: new Map(), refus: new Map() };
  let minuteur = null, enCours = false, dusVus = 0 /* the due work counted by the latest round (prochainDelai) */;
  const erreur = (t) => { st.erreurs.push({ a: new Date(maintenant()).toISOString(), t }); if (st.erreurs.length > 20) st.erreurs.shift(); journal('[prediction-keeper] ' + t); };
  const echec = (t) => { st.echecsSuite += 1; erreur(t); if (st.echecsSuite >= bornes.echecsMax) { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: st.echecsSuite + ' failures in a row: stopped until a restart' }; erreur(st.arret.pourquoi); } };

  async function suivre() {
    const v = st.enVol;
    /* 2026-12-06: a FAILED read is not an absent receipt. Settle 515 (tx 0xbb50...) was mined with status 1, yet the keeper wrote
     * "not included": the receipt read failed for 2 minutes and .catch(() => null) turned each failure into "no receipt". */
    const lire = async (f) => { try { return { recu: await f('eth_getTransactionReceipt', [v.hash]) || null, ko: false }; } catch (_) { return { recu: null, ko: true }; } };
    let r = await lire(rpc);
    if (!r.recu && envoi !== rpc) { const r2 = await lire(envoi); if (r2.recu) r = r2; else r = { recu: null, ko: r.ko && r2.ko }; }
    const recu = r.recu;
    if (!recu) {
      if (r.ko) st.compteurs.lecturesRatees += 1;
      const age = maintenant() - v.a;
      if (age <= bornes.inclusionMaxMs) return;
      if (r.ko && age <= 5 * bornes.inclusionMaxMs) return; // the node did not answer: keep waiting, a read failure proves nothing
      /* past the window: the nonce tells whether the slot was used. latest > our nonce = mined (ours or a replacement): not a failure */
      if (v.nonce !== undefined && v.nonce !== null) {
        let latest = null;
        try { latest = BigInt(await rpc('eth_getTransactionCount', [moi, 'latest'])); } catch (_) { latest = null; }
        if (latest === null) { if (age <= 5 * bornes.inclusionMaxMs) return; }
        else if (latest > BigInt(v.nonce)) { st.enVol = null; st.echecsSuite = 0; journal('[prediction-keeper] nonce ' + v.nonce + ' used on chain, receipt of ' + v.hash + ' not read (' + v.quoi + ')'); return; }
      }
      st.enVol = null; st.compteurs.nonInclus += 1; echec('tx ' + v.hash + ' not included (' + v.quoi + ')');
      return;
    }
    st.enVol = null;
    if (String(recu.status) === '0x1') { st.compteurs.inclus += 1; st.echecsSuite = 0; st.dernier = { a: new Date(maintenant()).toISOString(), hash: v.hash, quoi: v.quoi }; journal('[prediction-keeper] done ' + v.quoi + ', tx ' + v.hash); }
    else { st.compteurs.reverts += 1; echec('tx ' + v.hash + ' reverted on chain (' + v.quoi + ')'); }
  }

  /** price, budget, sign, send ONE call already simulated (estime = its gas estimate). null = not sent and why in { pourquoi } */
  async function envoyerUn({ data, quoi, cleEnvoi, base, estime, ouverture = null, to: dest = null }) {
    let prio = 0n;
    try { prio = BigInt(await rpc('eth_maxPriorityFeePerGas', [])); } catch (_) { prio = 0n; }
    if (prio > BigInt(bornes.prioWeiMax)) prio = BigInt(bornes.prioWeiMax);
    if (base + prio > BigInt(bornes.maxFeeWei)) return { fait: false, pourquoi: 'gas price above the cap' };
    const maxFee = 2n * base + prio > BigInt(bornes.maxFeeWei) ? BigInt(bornes.maxFeeWei) : 2n * base + prio;
    const gas = (estime * 12n) / 10n;
    const b = budgetOk(st.jour, gas * maxFee, bornes);
    if (b) { st.compteurs.budget += 1; st.attente = b; return { fait: false, pourquoi: b }; }
    return await exclusif(async () => {
      const nonce = BigInt(await rpc('eth_getTransactionCount', [moi, 'pending']));
      const tx = { chainId, nonce, maxPriorityFeePerGas: prio, maxFeePerGas: maxFee, gas, to: dest || C, value: 0n, data };
      verifierEnvoi(tx, { contrat: C, chainId, bornes, ouverture, sandbox: SB });
      const signe = signerEip1559(tx, cle);
      if (low(signe.de) !== moi) throw new Error('prediction keeper: the signature does not recover the keeper address');
      try { await envoi('eth_sendRawTransaction', [signe.brut]); }
      catch (e) { if (!/already known|known transaction/i.test(msg(e))) { st.compteurs.envoisRefuses += 1; echec('send refused: ' + msg(e)); return { fait: false, pourquoi: 'send refused' }; } }
      st.envoyes.add(cleEnvoi);
      st.jour.envois += 1; st.jour.wei += gas * maxFee;
      st.enVol = { hash: signe.hash, quoi, a: maintenant(), nonce: nonce.toString() /* text: the state is served as JSON by /sante */ };
      st.compteurs.envois += 1;
      if (ouverture) st.compteurs.ouvertures += 1;
      return { fait: true, hash: signe.hash, quoi };
    });
  }

  /* ---------- opener reads ---------- */
  async function lireActifs(ts) {
    if (caches.actifs && ts - caches.actifsA < 600) return caches.actifs;
    const n = Number(mot(await rpc('eth_call', [{ to: C, data: SEL.assetCount }, 'latest']), 0) ?? 0n);
    const out = [];
    for (let i = 0; i < n && i < 32; i++) {
      const h = await rpc('eth_call', [{ to: C, data: read.assetInfo(i) }, 'latest']);
      const f = mot(h, 1), co = mot(h, 2), cs = mot(h, 3), cl = mot(h, 4);
      if (f === null || co === null || cs === null || cl === null) throw new Error('assetInfo(' + i + ') not read');
      out.push({ id: i, feed: '0x' + f.toString(16).padStart(40, '0'), capOff: co, capSession: cs, capLong: cl });
    }
    caches.actifs = out; caches.actifsA = ts;
    return out;
  }
  /** holiday(d) for the days the calendar can touch; a day within HOLIDAY_NOTICE is frozen on chain (cached for good), others 10 min.
   *  2026-12-05 (first V3 rounds: "holiday(20789) not read" every round): the V3 default K walks BACK (a weekly's K = the last close <= obsEnd - 5 d),
   *  so the window starts FERIES_AVANT days back, not 1 */
  async function lireFeries(ts) {
    const d0 = localDay(ts);
    for (let d = d0 - FERIES_AVANT; d <= d0 + FERIES_APRES; d++) {
      const c = caches.feries.get(d);
      if (c && (c.fige || ts - c.a < 600)) continue;
      const v = mot(await rpc('eth_call', [{ to: C, data: read.holiday(d) }, 'latest']), 0);
      if (v === null) throw new Error('holiday(' + d + ') not read');
      caches.feries.set(d, { v: v === 1n, a: ts, fige: d * DAY < toLocal(ts) + HOLIDAY_NOTICE });
    }
    return (d) => { const c = caches.feries.get(d); if (!c) throw new Error('holiday(' + d + ') not read'); return c.v; };
  }

  /** lot 17: how many blocks make 24 h, measured on chain (the block 100 000 back and its timestamp), kept 1 h */
  async function blocsParJour(ts, head) {
    if (caches.bpj && ts - caches.bpjA < 3600) return caches.bpj;
    if (!(head > 100000)) return null;
    const b = await rpc('eth_getBlockByNumber', ['0x' + (head - 100000).toString(16), false]);
    const dt = b && b.timestamp ? ts - Number(BigInt(b.timestamp)) : 0;
    const v = dt > 0 ? Math.round((100000 * 86400) / dt) : null;
    if (v) { caches.bpj = v; caches.bpjA = ts; }
    return v;
  }
  async function ouvrirUn(ts, base, marches) {
    if (!ouvrir) { st.ouvreur = { ...st.ouvreur, etat: 'OFF', pourquoi: 'disabled by the server' }; return { fait: false, pourquoi: 'nothing to settle' }; }
    const op = mot(await rpc('eth_call', [{ to: C, data: read.operator() }, 'latest']), 0);
    const opA = op === null ? null : '0x' + op.toString(16).padStart(40, '0');
    let marcheSb = null;
    if (SB && opA === SB) { const w = mot(await rpc('eth_call', [{ to: SB, data: SEL_MARKET }, 'latest']), 0); marcheSb = w === null ? null : '0x' + w.toString(16).padStart(40, '0'); }
    const route = routeOuverture({ operateur: opA, moi, sandbox: SB, marcheDuSandbox: marcheSb, contrat: C });
    const viaSandbox = route.via === 'sandbox';
    if (!route.via) {
      st.ouvreur = { ...st.ouvreur, etat: 'OFF', operateur: opA, pourquoi: route.pourquoi };
      return { fait: false, pourquoi: 'nothing to settle' };
    }
    st.ouvreur = { ...st.ouvreur, etat: 'ON', operateur: opA, pourquoi: null };
    /* what exists: the reader's markets, then every market after them re-read on chain (bounded), then this keeper's own opens */
    const connus = new Map(marches.map((m) => [m.id, m]));
    const count = Number(mot(await rpc('eth_call', [{ to: C, data: SEL.marketCount }, 'latest']), 0) ?? -1n);
    if (count < 0) { st.compteurs.lecturesRatees += 1; return { fait: false, pourquoi: 'marketCount not read' }; }
    const maxConnu = connus.size ? Math.max(...connus.keys()) : -1;
    if (count - (maxConnu + 1) > 40) { st.ouvreur.pourquoi = 'the markets are not all read yet: nothing is opened'; return { fait: false, pourquoi: st.ouvreur.pourquoi }; }
    for (let i = maxConnu + 1; i < count; i++) {
      const m = decodeMarket(await rpc('eth_call', [{ to: C, data: read.market(i) }, 'latest']), i);
      if (!m) { st.compteurs.lecturesRatees += 1; return { fait: false, pourquoi: 'market ' + i + ' not read: nothing is opened' }; }
      connus.set(i, m);
    }
    const existants = new Set([...connus.values()].map((m) => cleOuverture(m.asset, m.kind, m.obsEnd)));
    for (const k of st.envoyes) if (k.startsWith('open:')) existants.add(k.slice(5));
    let actifs, ferie;
    try { actifs = await lireActifs(ts); ferie = await lireFeries(ts); } catch (e) { st.compteurs.lecturesRatees += 1; return { fait: false, pourquoi: 'calendar not read: ' + msg(e).slice(0, 80) }; }
    /* lot 17: the hourly stocks of this round. A reader: 'attendre' (not fully read) = the last good list (none yet: no hourly this round);
     *   { bets, markets, head } = computed; anything else or an error = null = every stock, as before lot 16 */
    /* advisory only (see FERIES_NYSE): which known US holidays the chain does not flag yet; a read that fails says nothing */
    try {
      const pr = feriesProches(ts), dr = new Map();
      for (const f of pr) {
        const c = caches.feriesConnus.get(f.day);
        if (c && ts - c.a < 600) { dr.set(f.day, c.v); continue; }
        let v = null; try { const x = mot(await rpc('eth_call', [{ to: C, data: read.holiday(f.day) }, 'latest']), 0); v = x === null ? null : x === 1n; } catch (_) { v = null; }
        caches.feriesConnus.set(f.day, { v, a: ts }); dr.set(f.day, v);
      }
      st.ouvreur.feries = texteFeries(ts, pr, (d) => dr.get(d));
    } catch (_) { st.ouvreur.feries = null; }
    let hor = Array.isArray(horaires) ? horaires : null;
    if (typeof horaires === 'function') {
      let d = null; try { d = await horaires(ts); } catch (_) { d = null; }
      if (d === 'attendre') hor = caches.horaires || [];
      else if (d && Array.isArray(d.bets)) { const fen = await blocsParJour(ts, Number(d.head)).catch(() => null); hor = choisirHoraires({ ...d, actifs, ...(fen ? { fenetre: fen } : {}) }); caches.horaires = hor; }
      else hor = null;
    }
    st.ouvreur.horaires = hor === null ? 'every stock (activity not read)' : hor.length ? 'assets ' + hor.join(', ') : 'none this round (activity still being read)';
    const plan = planOuvertures({ nowS: ts, actifs, ferie, existants, horaires: hor, v3 }).filter((p) => !marcheSurFerie(p.kind, p.obsEnd)); /* never open a market the game cannot price */
    st.ouvreur.prochain = plan.length ? plan.length + ' market(s) to open, first ' + cleOuverture(plan[0].assetId, plan[0].kind, plan[0].obsEnd) : 'every scheduled market is open';
    let essais = 0;
    for (const o of plan) {
      const k = cleOuverture(o.assetId, o.kind, o.obsEnd);
      const r = caches.refus.get(k);
      if (r && ts - r < 600) continue; /* refused by the chain less than 10 min ago (a stale feed, say): retried later, not every round */
      if (essais++ >= bornes.simulationsOuvertureParTour) break;
      const data = viaSandbox ? keeperOpenData(o.assetId, o.kind, o.obsEnd) : calls.openMarket(o.assetId, o.kind, o.obsEnd);
      const dest = viaSandbox ? SB : C;
      let estime;
      try { await rpc('eth_call', [{ from: moi, to: dest, data }, 'latest']); estime = BigInt(await rpc('eth_estimateGas', [{ from: moi, to: dest, data }])); }
      catch (e) {
        /* 06/12: a read failure is not a refusal: no 10 min pause on the market, retried next round */
        if (!simRefusee(e)) { st.compteurs.lecturesRatees += 1; st.ouvreur.pourquoi = 'open ' + k + ': simulation not run (node): ' + msg(e).slice(0, 60); continue; }
        caches.refus.set(k, ts); st.compteurs.refusOuverture += 1; st.ouvreur.pourquoi = 'open ' + k + ': simulation refused: ' + msg(e).slice(0, 80); continue; }
      return await envoyerUn({ data, quoi: 'open market ' + k + ' (asset:kind:obsEnd)' + (viaSandbox ? ' via the sandbox' : ''), cleEnvoi: 'open:' + k, base, estime, ouverture: o, to: dest });
    }
    return { fait: false, pourquoi: 'nothing to settle or open' };
  }

  async function tour() {
    if (st.etat !== 'ON') return { fait: false, pourquoi: st.arret ? st.arret.pourquoi : st.etat };
    if (enCours) return { fait: false, pourquoi: 'a round is running' };
    enCours = true; st.compteurs.tours += 1;
    try {
      if (!st.chaineVue) {
        const id = await rpc('eth_chainId', []);
        if (BigInt(id) !== BigInt(chainId)) { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: 'the node serves chain ' + BigInt(id) + ', expected ' + chainId + ': stopped' }; erreur(st.arret.pourquoi); return { fait: false, pourquoi: st.arret.pourquoi }; }
        st.chaineVue = true;
      }
      if (st.enVol) { await suivre(); if (st.enVol || st.etat !== 'ON') return { fait: false, pourquoi: st.enVol ? 'waiting for the transaction in flight' : st.etat }; }
      const bloc = await rpc('eth_getBlockByNumber', ['latest', false]);
      const ts = bloc && bloc.timestamp ? Number(BigInt(bloc.timestamp)) : null, base = bloc && bloc.baseFeePerGas ? BigInt(bloc.baseFeePerGas) : null;
      if (ts === null || base === null) { st.compteurs.lecturesRatees += 1; return { fait: false, pourquoi: 'head not read' }; }
      const jour = Math.floor(ts / 86400);
      if (st.jour.jour !== jour) st.jour = { jour, envois: 0, wei: 0n };
      let marches;
      try { marches = await lireMarches(); } catch (e) { st.compteurs.lecturesRatees += 1; erreur('markets not read: ' + msg(e)); return { fait: false, pourquoi: 'markets not read' }; }
      marches = Array.isArray(marches) ? marches : [];
      const dus = deciderPrediction({ markets: marches, nowS: ts, envoyes: st.envoyes });
      dusVus = dus.length;
      st.attente = dus.length ? dus.length + ' market(s) due' : 'nothing due';
      for (const k of dus) {
        /* the chain decides, not the cache: re-read market(id) right before */
        let m;
        try { m = decodeMarket(await rpc('eth_call', [{ to: C, data: read.market(k.id) }, 'latest']), k.id); } catch (_) { m = null; }
        if (!m) { st.compteurs.lecturesRatees += 1; continue; }
        const action = dueAction(m, ts);
        if (!action) continue; /* settled / refunded by someone else: the reader drops it on its next refresh */
        if (st.envoyes.has(k.id + ':' + action)) continue;
        const data = action === 'settle' ? calls.settle(k.id) : action === 'lockStrike' ? calls.lockStrike(k.id) : calls.expire(k.id);
        let estime;
        try { await rpc('eth_call', [{ from: moi, to: C, data }, 'latest']); estime = BigInt(await rpc('eth_estimateGas', [{ from: moi, to: C, data }])); }
        catch (e) {
          if (!simRefusee(e)) { st.compteurs.lecturesRatees += 1; st.attente = 'market ' + k.id + ': simulation not run (node): ' + msg(e).slice(0, 60); continue; }   /* 06/12: a read failure is not a refusal */
          st.compteurs.refusSimulation += 1; st.attente = 'market ' + k.id + ': simulation refused: ' + msg(e).slice(0, 80); continue; }
        return await envoyerUn({ data, quoi: action + ' market ' + k.id, cleEnvoi: k.id + ':' + action, base, estime });
      }
      /* nothing to settle in this round: the opener (only while operator() is this keeper) */
      return await ouvrirUn(ts, base, marches);
    } catch (e) { erreur('round failed: ' + msg(e)); return { fait: false, pourquoi: 'round failed' }; }
    finally { enCours = false; }
  }

  return {
    /** the state the server may publish: never the key */
    etat: () => ({ etat: st.etat, adresse: st.adresse, contrat: st.contrat, enVol: st.enVol ? { ...st.enVol } : null, echecsSuite: st.echecsSuite, arret: st.arret,
      jour: { ...st.jour, wei: st.jour.wei.toString() }, compteurs: { ...st.compteurs }, attente: st.attente, dernier: st.dernier ? { ...st.dernier } : null, erreurs: st.erreurs.slice(),
      ouvreur: { ...st.ouvreur } }),
    tour,
    prochainDelai,
    demarrer() {
      const boucle = async () => { dusVus = 0; const r = await tour(); if (st.etat === 'ON') { minuteur = setTimeout(boucle, prochainDelai(r, dusVus)); minuteur.unref?.(); } };
      minuteur = setTimeout(boucle, 45000); minuteur.unref?.();
      return true;
    },
    arreter() { clearTimeout(minuteur); minuteur = null; },
  };
}
