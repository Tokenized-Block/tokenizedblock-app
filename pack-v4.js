/* pack-v4.js - the ONE place that turns the frozen holders vault V4 game pack record (economie-v4-pack-deploiement.js) into
 *   transactions and judges what the chain did with them. Pure: no DOM, no wallet; reads go through an injected rpc(method, params).
 *   Used by deployer-pack-v4.html (browser, rpc = the wallet provider), contracts/preparer-deploiement-pack-v4.mjs (its rules),
 *   contracts/noter-deploiement-pack-v4.mjs (node, rpc = two Base nodes) and contracts/repetition-pack-v4-fork.mjs (a Base fork).
 * NOTHING HERE SIGNS OR SENDS. The page asks the CONNECTED wallet to sign; this module only builds data and reads.
 * THE NONCE IS FROZEN (as in V3): the vault V4 pins the runtime code hash of its two reserved slot games (the Life entry and the
 *   Life revive, LifeEntryV3 source unchanged), and that code holds the vault's own address (immutable VAULT) = CREATE(deployer, N+3).
 *   So every pack address is predicted from (deployer, nonceN) at prepare time, every creation is frozen with its sha256, and a
 *   live nonce that is not nonceN refuses the pack (prepare again: new N, new vault address, new slot hashes).
 * The reserved slots' code hash is computed HERE from the frozen Life runtime template and its five immutables (pure, the page
 *   can recompute it); the fork rehearsal deploys the bytes and measures the same hash.
 * Rules of REVIEW-FINAL.md enforced here: P1 both slots direct; P2 twins' VAULT() == V4 and V4.PREV() == V3 before any fund
 *   (beforeFunding); P3 week guard (prepare: 6 h; sign: the week has not flipped and is not in its last 6 hours); N2 every byte
 *   from one frozen build (the record carries it, sealed by sha256); N4 the guarantee twin only once V4.minHoldAt(START - 1) != 0.
 * ADDRESSES ARE NEVER TYPED: existing ones come from the repo's deployment records (the preparer), the pack's own from CREATE. */
import { selecteur } from './keccak.js';
import { adresseCreate, adresse, sha256Hex, codeMasque } from './pack-economie-v2.js';
import { CREATE2_PROXY, CREATE2_PROXY_CODE, adresseCreate2, keccakHex, HASH_VIDE } from './pack-v3.js';

export { CREATE2_PROXY, CREATE2_PROXY_CODE, keccakHex, sha256Hex };
export const createAddress = adresseCreate;
export const address = adresse;
export const create2Address = adresseCreate2;
export const maskCode = codeMasque;
export const EMPTY_CODE_HASH = HASH_VIDE;

/** deploy order (one deployer, nonces N..N+5): the three games that name the PREDICTED vault, the vault, then its two twins */
export const LETTERS = Object.freeze(['K', 'R', 'S', 'V', 'Wk', 'G']);
/** UI copy rule: every line a visitor reads names the PRODUCT, never a contract version (the contract name stays in the record) */
export const PRODUCT = Object.freeze({ K: 'Skins', R: 'Rolls', S: 'Slots', V: 'Holders vault', Wk: 'Weekly lock rewards', G: 'Claim guarantee' });
export const SLOT_PRODUCT = Object.freeze(['Life entry', 'Life revive']);
/** owner decision 2026-11-23: the vault V4 starts in the CURRENT hearts week, week 1 (it ends at epochEnd(1), read on chain) */
export const START_EPOCH_DECIDED = 1n;
/** P3: the preparer refuses when the START week ends within this margin, and so does the page before EVERY step (the rule says
 *  6 h for preparing AND for signing: review 2026-11-23 P3; with week 1 ending 2026-11-25 00:00 UTC, the last step is offered
 *  until 2026-11-24 18:00:00 UTC) */
export const PREPARE_MARGIN_S = 6n * 3600n;
export const SIGN_MARGIN_S = 6n * 3600n;
/** the contract the reserved slots hold, and its five immutables in declaration order (= AST id order) */
export const LIFE_NAME = 'LifeEntryV3';
export const LIFE_IMMUTABLES = Object.freeze(['tblock', 'vault', 'likes', 'entryUsdE18', 'maxPriceAge']);

const product = (e) => (e && PRODUCT[e.letter]) || (e && e.name) || '?';
const w = (x) => { const v = BigInt(x); if (v < 0n || v >= 1n << 256n) throw new Error('word out of range'); return v.toString(16).padStart(64, '0'); };
const wa = (a) => adresse(a).slice(2).padStart(64, '0');
const attempt = (f) => { try { return f(); } catch (_) { return null; } };
const low = (x) => String(x == null ? '' : x).toLowerCase();

/** the six pack addresses for a deployer whose FIRST pack deploy uses nonce N */
export function predict(wallet, N) {
  const o = {};
  LETTERS.forEach((l, k) => { o[l] = adresseCreate(wallet, BigInt(N) + BigInt(k)); });
  return o;
}
/** the addresses every step's creation is built with: all predicted from the frozen deployer and nonceN */
export function packAddresses(rec) { return predict(rec.deployer, BigInt(rec.nonceN)); }

/** the fixed CREATE2 salt of reserved slot k (index 0 or 1): keccak256 of a plain label */
export function slotSalt(k) {
  return '0x' + keccakHex(Array.from(new TextEncoder().encode('TBLOCK holders vault V4 reserved slot ' + (k + 1) + ' ' + SLOT_PRODUCT[k]))
    .map((b) => b.toString(16).padStart(2, '0')).join(''));
}
/** the constructor words of a Life twin: (tblock, vault, likes, entryUsdE18, maxPriceAge) */
export function lifeArgs(a) { return [wa(a.tblock), wa(a.vault), wa(a.likes), w(a.entryUsdE18), w(a.maxPriceAge)].join(''); }
/** the runtime a Life twin deployed with `a` holds: the frozen template with its five immutables filled (pure; no 0x) */
export function lifeRuntime(life, a) {
  const ids = (life && Array.isArray(life.immutableIds)) ? life.immutableIds : [];
  if (ids.length !== LIFE_IMMUTABLES.length) throw new Error('the Life template must carry exactly five immutables');
  const words = LIFE_IMMUTABLES.map((k) => (k === 'tblock' || k === 'vault' || k === 'likes') ? wa(a[k]) : w(a[k]));
  let h = low(life.runtime).replace(/^0x/, '');
  if (!/^[0-9a-f]+$/.test(h) || h.length % 2) throw new Error('bad Life runtime template');
  ids.forEach((x, i) => {
    for (const [s, l] of x.refs) {
      if (l !== 32 || /[^0]/.test(h.slice(2 * s, 2 * (s + l)))) throw new Error('a Life immutable slot is not an empty 32-byte word');
      h = h.slice(0, 2 * s) + words[i] + h.slice(2 * (s + l));
    }
  });
  return h;
}
/** the runtime code hash (extcodehash) of a Life twin deployed with `a` */
export function lifeCodeHash(life, a) { return '0x' + keccakHex(lifeRuntime(life, a)); }
/** the calldata the deterministic deployer takes: salt (32 bytes) then the init code */
export function slotData(s) { return '0x' + low(s.salt).replace(/^0x/, '') + low(s.initcode).replace(/^0x/, ''); }

/** the creation data of step i with the pack addresses substituted; throws if one it needs is missing */
export function stepCreation(rec, i, adr) {
  const e = rec.steps[i];
  if (!e) throw new Error('no step ' + i);
  return e.init + e.args.map((x) => {
    if (x[0] !== '@') return x;
    const a = adr && adr[x.slice(1)];
    if (!a) throw new Error(product(e) + ' needs ' + x.slice(1));
    return wa(a);
  }).join('');
}

/* ---------------------------------------------------------------- preparer rules (pure, tested one by one) */

/** P1 (R2-F1): both reserved slots typed DIRECT; anything else can never arm in a vault with no router game. [] = right */
export function ruleP1(slots) {
  const ko = [];
  if (!Array.isArray(slots) || slots.length !== 2) return ['two reserved places are needed'];
  slots.forEach((s, k) => { if (!s || s.direct !== true) ko.push('reserved place ' + (k + 1) + ' is not typed as paid straight in TBLOCK (the other kind could never arm)'); });
  return ko;
}
/** P3 (R2 fork): the hearts week must be START (it has not flipped) and end at least `marginS` after `now`. null = go, else the reason */
export function weekGuard({ now, currentEpoch, start, end, marginS }) {
  if (now == null || currentEpoch == null || start == null || end == null) return 'the hearts week was not read: try again';
  const n = BigInt(now), cur = BigInt(currentEpoch), st = BigInt(start), fin = BigInt(end), m = BigInt(marginS);
  if (cur !== st) return 'the hearts week is ' + cur + ', the pack was prepared for week ' + st + ': the week has changed, sign nothing (prepare a new pack)';
  if (n >= fin) return 'week ' + st + ' has ended: sign nothing';
  if (fin - n < m) return 'week ' + st + ' ends in ' + (fin - n) + ' s, less than the ' + m + ' s margin: sign nothing';
  return null;
}
/** N2: every source the build used is the frozen one, and the record carries the freeze's sha256. [] = right
 *  freeze = FREEZE.json content; disk = { relPath: sha256 of the file now }; freezeSha = sha256 of FREEZE.json text */
export function ruleN2(freeze, disk, freezeSha, recordFreezeSha) {
  const ko = [];
  if (!freeze || !freeze.contracts) return ['no frozen build'];
  for (const [n, c] of Object.entries(freeze.contracts)) {
    for (const [rel, s] of Object.entries(c.sources || {})) if (disk[rel] !== s.sha256) ko.push(rel + ' (' + n + ') is not the frozen source');
  }
  if (recordFreezeSha !== undefined && recordFreezeSha !== freezeSha) ko.push('the record does not name this frozen build');
  return ko;
}
/** N4: the guarantee twin's constructor floors its first photo at V4.minHoldAt(START - 1); 0 reverts NoFloor. null = go */
export function ruleN4(minHoldBeforeStart) {
  if (minHoldBeforeStart == null) return 'the hold floor of the week before the start week was not read';
  return BigInt(minHoldBeforeStart) > 0n ? null : 'the hold floor of the week before the start week is 0: the claim guarantee would refuse to deploy';
}

/* ---------------------------------------------------------------- the wiring the record must carry */

/**
 * [] = right. Pure: it reads the record only (existing and params were read from the repo's records and the chain by the preparer).
 *   - the three games name @V, once, at their dest argument; their tokens, hearts, fee wallets, prices and rules are the record's;
 *   - the vault lists no router game and EXACTLY the direct games [@K, @R, @S], PREV = the live V3, START = the decided week, V3's
 *     numbers (top bonus rule unchanged), and the two reserved slots: CREATE2(deterministic deployer, salt, keccak(init code)), typed
 *     direct (P1), pinned at the code hash the frozen Life template gives with the PREDICTED vault;
 *   - the weekly twin and the guarantee twin point at @V.
 */
export function wiring(rec) {
  const bad = [];
  const e = rec && Array.isArray(rec.steps) ? rec.steps : [];
  const X = (rec && rec.existing) || {}, Q = (rec && rec.params) || {}, Wk = (rec && rec.week) || {};
  const by = Object.fromEntries(e.map((s) => [s && s.letter, s]));
  const A = (l) => (by[l] && Array.isArray(by[l].args) ? by[l].args : []);
  const eq = (got, want) => got !== undefined && want !== null && want !== undefined && got === want;
  const ww = (x) => attempt(() => wa(x));
  const wn = (x) => attempt(() => w(x));
  if (e.length !== LETTERS.length || e.some((s, k) => !s || s.letter !== LETTERS[k])) bad.push('order');
  for (const s of e) {
    if (!s || !Array.isArray(s.args)) { bad.push('a step has no arguments'); continue; }
    const allowed = s.letter === 'V' ? ['@K', '@R', '@S'] : ['@V'];
    for (const x of s.args) if (String(x)[0] === '@' && !allowed.includes(x)) bad.push(product(s) + ' names ' + x);
    for (const x of s.args) if (String(x)[0] !== '@' && !/^[0-9a-f]{64}$/.test(String(x))) bad.push(product(s) + ': bad word');
  }
  const once = (l, k) => A(l)[k] === '@V' && A(l).filter((x) => x === '@V').length === 1;
  /* the games */
  const k = A('K'), r = A('R'), s = A('S');
  if (k.length !== 7 || !once('K', 3)) bad.push('Skins: 7 arguments, the vault once as dest');
  if (r.length !== 13 || !once('R', 3)) bad.push('Rolls: 13 arguments, the vault once as dest');
  if (s.length !== 24 || !once('S', 3)) bad.push('Slots: 24 arguments, the vault once as dest');
  for (const [l, a, wal] of [['K', k, Q.skinsFeeWallet], ['R', r, Q.rollsFeeWallet], ['S', s, Q.slotsFeeWallet]]) {
    if (!eq(a[0], ww(X.tblock)) || !eq(a[1], ww(X.likes)) || !eq(a[2], ww(wal))) bad.push(PRODUCT[l] + ': TBLOCK, hearts or fee wallet is not the record one');
    if (((by[l] || {}).config || {}).dest !== '@V') bad.push(PRODUCT[l] + ' config does not name the vault');
  }
  if (!eq(k[4], wn(Q.skinsMintUsdE18)) || !eq(k[5], wn(Q.gameMaxPriceAge)) || !eq(k[6], wn(Q.skinsFeeBps))) bad.push('Skins: price, max price age or fee is not the record one');
  for (const [l, a, usd] of [['R', r, Q.rollsPriceUsdE18], ['S', s, Q.slotsPriceUsdE18]]) {
    if (!eq(a[4], wn(usd)) || !eq(a[5], wn(Q.gameMaxPriceAge)) || !eq(a[6], wn(Q.gameFeeBps)) || !eq(a[7], wn(Q.potShareBps))) bad.push(PRODUCT[l] + ': price, max price age, fee or pot share is not the record one');
  }
  const prizes = [Q.prize5Bps, Q.prize4Bps, Q.prize3Bps, Q.prize2Bps, Q.minScore];
  if (prizes.some((x, i) => !eq(r[8 + i], wn(x)))) bad.push('Rolls: prizes or min score are not the record ones');
  if (!Array.isArray(Q.shareBps) || Q.shareBps.length !== 16 || Q.shareBps.some((x, i) => !eq(s[8 + i], wn(x)))) bad.push('Slots: share table is not the record one');
  /* the vault */
  const v = A('V');
  const cfgV = (by.V || {}).config || {};
  const head = [ww(X.tblock), ww(X.likes), ww(X.contest), ww(X.lock), wn(Q.rewardBps), wn(Q.topBps), wn(Q.rebateBps), wn(Q.maxEpochBudget), wn(Q.claimWindow),
    wn(Q.maxFeedPerCall), wn(Q.feedCooldown), ww(Q.dev), ww(Q.dev2), ww(X.prevVault)];
  if (head.some((x, i) => !eq(v[i], x))) bad.push('vault: tokens, hearts, contest, lock, numbers, devs or the previous vault are not the record ones');
  const v3 = Q.v3 || {};
  for (const key of ['rewardBps', 'topBps', 'rebateBps', 'maxEpochBudget', 'claimWindow', 'maxFeedPerCall', 'feedCooldown']) {
    if (v3[key] === undefined || String(v3[key]) !== String(Q[key])) bad.push('vault: ' + key + ' is not the current holders vault\'s value (the top player rule stays the same)');
  }
  const tail = [w(23 * 32), w(24 * 32), w(0), w(3), '@K', '@R', '@S'];
  if (v.length !== 28 || tail.some((x, i) => v[21 + i] !== x)) bad.push('vault does not list exactly no router game + direct games [K, R, S]');
  if (JSON.stringify(cfgV.routerGames) !== '[]' || JSON.stringify(cfgV.directGames) !== '["@K","@R","@S"]') bad.push('vault config does not list [] + [K, R, S]');
  /* START: the decided week, its end from the hearts' clock */
  const st = attempt(() => BigInt(Wk.start));
  if (st === null || st !== START_EPOCH_DECIDED || String(Q.startEpoch) !== String(st) || String(cfgV.startEpoch) !== String(st)) bad.push('START is not the decided week ' + START_EPOCH_DECIDED);
  else if (!eq(v[14], w(st))) bad.push('vault START word is not week ' + st);
  const g = attempt(() => BigInt(X.likesGenesis)), ep = attempt(() => BigInt(X.likesEpoch));
  if (g === null || ep !== 604800n || st === null || BigInt(Wk.endUtc || 0) !== g + (st + 1n) * ep || BigInt(Wk.startUtc || 0) !== g + st * ep) bad.push('the START week bounds do not follow the hearts\' GENESIS and EPOCH');
  /* the two reserved slots */
  const S = rec && Array.isArray(rec.slots) ? rec.slots : [];
  bad.push(...ruleP1(S));
  const L = (rec && rec.life) || {};
  const lifeInit = low(L.creation).replace(/^0x/, '');
  if (!/^[0-9a-f]+$/.test(lifeInit) || attempt(() => '0x' + keccakHex(lifeInit)) !== low(L.creationKeccak)) bad.push('Life template: creation code is not its frozen keccak');
  if (attempt(() => '0x' + keccakHex(low(L.runtime).replace(/^0x/, ''))) !== low(L.runtimeKeccak)) bad.push('Life template: runtime is not its frozen keccak');
  const pv = (attempt(() => packAddresses(rec)) || {}).V;
  const pack = Object.values(attempt(() => packAddresses(rec)) || {});
  if (S.length === 2) S.forEach((sl, i) => {
    const name = 'reserved slot ' + (i + 1) + ' (' + SLOT_PRODUCT[i] + ')';
    if (!sl || sl.mode !== 'create2' || attempt(() => adresse(sl.deployer)) !== CREATE2_PROXY) bad.push(name + ': not deployed through the CREATE2 deployer ' + CREATE2_PROXY);
    if (!sl || sl.index !== i || sl.name !== LIFE_NAME) bad.push(name + ': not the Life twin at index ' + i);
    if (low(sl && sl.salt) !== slotSalt(i)) bad.push(name + ': salt is not the fixed label salt');
    const usd = i === 0 ? Q.entryUsdE18 : Q.reviveUsdE18;
    const want = { tblock: X.tblock, vault: pv, likes: X.likes, entryUsdE18: usd, maxPriceAge: Q.lifeMaxPriceAge };
    const args = attempt(() => lifeArgs(want));
    if (!args || low(sl && sl.argsHex) !== args) bad.push(name + ': its arguments are not (TBLOCK, the PREDICTED vault, hearts, its price, max price age)');
    const init = low(sl && sl.initcode).replace(/^0x/, '');
    if (!args || init !== lifeInit + args) bad.push(name + ': init code is not the frozen Life creation code ++ its arguments');
    if (attempt(() => '0x' + keccakHex(init)) !== low(sl && sl.initcodeHash)) bad.push(name + ': init code hash is not keccak256 of its init code');
    const at = attempt(() => adresseCreate2(CREATE2_PROXY, sl.salt, sl.initcodeHash));
    if (!at || attempt(() => adresse(sl.address)) !== at) bad.push(name + ': address is not CREATE2(deployer, its salt, its init code)');
    if (at && pack.includes(at)) bad.push(name + ': address is a pack address');
    const h = attempt(() => lifeCodeHash(L, want));
    if (!h || low(sl && sl.codehash) !== h || h.slice(2) === HASH_VIDE) bad.push(name + ': code hash is not the one the frozen template gives');
    if (!eq(v[15 + 2 * i], at && wa(at))) bad.push('vault does not reserve ' + name + ' at its predicted address');
    if (v[16 + 2 * i] !== w(1)) bad.push('vault: ' + name + ' is not typed as paid straight in TBLOCK');
    if (!h || v[19 + i] !== h.slice(2)) bad.push('vault does not pin the code hash of ' + name);
    if (JSON.stringify((cfgV.reserved || [])[i] || null) !== JSON.stringify({ address: at, direct: true, codehash: h })) bad.push('vault config: ' + name + ' differs');
  });
  if (S.length === 2 && low(S[0].address) === low(S[1].address)) bad.push('the two slots share an address');
  if (String(Q.entryUsdE18) !== '2000000000000000000' || String(Q.reviveUsdE18) !== '1000000000000000000') bad.push('the Life entry is not $2 or the revive not $1');
  /* the twins */
  const wk = A('Wk');
  if (!once('Wk', 3) || wk.length !== 7 || !eq(wk[0], ww(X.tblock)) || !eq(wk[1], ww(X.wtcoin)) || !eq(wk[2], ww(X.lock))) bad.push('Weekly does not point at the vault (or names another TBLOCK, wtCOIN or lock)');
  if (!eq(wk[4], ww(Q.guardian)) || !eq(wk[5], wn(Q.maxPotWtcoin)) || !eq(wk[6], wn(Q.maxPotTblock))) bad.push('Weekly guardian or caps are not the record ones');
  if (A('G').length !== 1 || A('G')[0] !== '@V') bad.push('the Guarantee does not point at the vault');
  return bad;
}

/** the text the pack sha256 is taken on: every step (template / creation), every slot deploy, the Life template and the freeze */
export function packFingerprint(rec) {
  return rec.steps.map((e) => e.sha256Template + '/' + e.sha256Creation).join(',') + '|' + (rec.slots || []).map((s) => s && s.calldataSha256).join(',')
    + '|life:' + ((rec.life || {}).creationKeccak) + '/' + ((rec.life || {}).runtimeKeccak) + '|freeze:' + ((rec.freeze || {}).sha256);
}

/** the record matches its own sha256 (each step's template and full creation, each slot deploy, the pack) and carries the wiring */
export async function integrity(rec) {
  const bad = [];
  if (!rec || !Array.isArray(rec.steps)) return ['no record'];
  if (Number(rec.chain) !== 8453) bad.push('not a Base record');
  let adr = null;
  try { adr = packAddresses(rec); } catch (_) { bad.push('deployer or nonceN'); }
  for (let k = 0; k < rec.steps.length; k++) {
    const e = rec.steps[k];
    if ((await sha256Hex(e.init + '|' + e.args.join(','))) !== e.sha256Template) { bad.push(product(e)); continue; }
    let c = null;
    try { c = adr && stepCreation(rec, k, adr); } catch (_) { c = null; }
    if (!c || (await sha256Hex(c)) !== e.sha256Creation) bad.push(product(e) + ' creation');
  }
  for (const s of (Array.isArray(rec.slots) ? rec.slots : [])) {
    let d = null;
    try { d = slotData(s); } catch (_) { d = null; }
    if (!d || !s.initcode || (await sha256Hex(d)) !== s.calldataSha256) bad.push(((s && SLOT_PRODUCT[s.index]) || 'slot') + ' deploy calldata');
  }
  if ((await sha256Hex(packFingerprint(rec))) !== rec.packSha256) bad.push('pack');
  if (rec.fixture !== false) bad.push('a test fixture record');
  bad.push(...wiring(rec));
  return bad;
}

/** what the page checks on step k's transaction and receipt before it may go on; [] = all good */
export function checkStep(rec, k, tx, receipt) {
  const ko = [];
  const e = rec.steps[k];
  const N = BigInt(rec.nonceN), wallet = adresse(rec.deployer), pred = packAddresses(rec);
  if (!tx) ko.push('transaction not found');
  if (!receipt) ko.push('receipt not found');
  if (!tx || !receipt) return ko;
  if (String(receipt.status) !== '0x1') ko.push(product(e) + ' FAILED on chain (status ' + receipt.status + ')');
  if (attempt(() => adresse(tx.from)) !== wallet) ko.push('signed by ' + tx.from + ', not by ' + wallet);
  if (tx.to) ko.push('not a contract creation (to = ' + tx.to + ')');
  if (BigInt(tx.nonce) !== N + BigInt(k)) ko.push('nonce ' + BigInt(tx.nonce) + ' instead of ' + (N + BigInt(k)) + ': another transaction used a pack nonce');
  const ca = receipt.contractAddress ? low(receipt.contractAddress) : null;
  if (ca !== pred[e.letter]) ko.push(product(e) + ' deployed at ' + ca + ', predicted ' + pred[e.letter] + ': STOP');
  let want = null;
  try { want = stepCreation(rec, k, pred); } catch (x) { ko.push(String(x.message || x)); }
  if (want && low(tx.input || tx.data) !== want.toLowerCase()) ko.push('the signed data is not the frozen ' + product(e) + ' creation');
  return ko;
}
/** the code read at step k's address is the frozen build (immutable slots masked); [] = all good */
export async function checkCode(rec, k, code) {
  const e = rec.steps[k];
  const raw = low(code).replace(/^0x/, '');
  if (!raw) return [product(e) + ': no code at its predicted address'];
  if (raw.length / 2 !== e.runtimeBytes) return [product(e) + ': runtime is ' + raw.length / 2 + ' bytes, the frozen build has ' + e.runtimeBytes];
  if ((await sha256Hex(codeMasque(raw, e.immutables))) !== e.runtimeSha256Masked) return [product(e) + ': the code at its address is not the frozen build'];
  return [];
}

/* ---------------------------------------------------------------- on-chain reads */
const word = (h, i = 0) => String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1));
const asAddress = (h) => { const m = word(h); return m.length === 64 ? '0x' + m.slice(24) : null; };
const asInt = (h) => { const m = word(h); return m.length === 64 ? BigInt('0x' + m).toString() : null; };
const asBool = (h) => { const m = word(h); return m.length === 64 ? (BigInt('0x' + m) === 1n ? true : BigInt('0x' + m) === 0n ? false : null) : null; };
async function read(rpc, to, sig, argAddress, argInt) {
  const data = selecteur(sig) + (argAddress ? adresse(argAddress).slice(2).padStart(64, '0') : '') + (argInt !== undefined && argInt !== null ? BigInt(argInt).toString(16).padStart(64, '0') : '');
  try { return await rpc('eth_call', [{ to, data }, 'latest']); } catch (_) { return null; }
}
/** the week inputs of weekGuard, read on chain: { now, currentEpoch } (null fields when a read failed) */
export async function readWeek(rpc, rec) {
  const b = await rpc('eth_getBlockByNumber', ['latest', false]).catch(() => null);
  const cur = asInt(await read(rpc, rec.existing.likes, 'currentEpoch()'));
  return { now: b && b.timestamp ? BigInt(b.timestamp).toString() : null, currentEpoch: cur };
}

/**
 * What the page may do next, decided ONLY from the chain and the hashes of the steps already sent (state = { hashes }).
 * Returns { ready: true, k, data, nonce, expected, sha256, product } when step k may be signed now, else { ready: false, reason, stop?, done? }.
 * Before EACH step: an intact non-fixture record; Base; the connected wallet = the record's deployer; no pending transaction; every
 * earlier step's receipt matches its prediction AND the code at its address is the frozen runtime; the live nonce = nonceN + k;
 * the hearts week is still START and not in its last 6 hours (P3); for the guarantee, V4.minHoldAt(START - 1) != 0 (N4); the
 * CREATE2 deployer has its known code; the reserved addresses are empty or hold the pinned code; no code at the next address.
 */
export async function nextStep(rec, rpc, wallet, state) {
  const no = (reason, more = {}) => ({ ready: false, reason, ...more });
  if (!rec || rec.fixture !== false) return no('this record is a TEST FIXTURE: it must never be signed');
  const bad = await integrity(rec);
  if (bad.length) return no('record integrity MISMATCH: ' + bad.join(', '));
  let wlt;
  try { wlt = adresse(wallet); } catch (_) { return no('no wallet'); }
  const chain = await rpc('eth_chainId', []).catch(() => null);
  if (chain === null || BigInt(chain) !== BigInt(rec.chain)) return no('switch the wallet to Base (' + rec.chain + ')');
  if (wlt !== adresse(rec.deployer)) return no('connected wallet ' + wlt + ' is not the pack deployer ' + rec.deployer);
  const hashes = (state && Array.isArray(state.hashes)) ? state.hashes : [];
  const k = hashes.length;
  const N = BigInt(rec.nonceN), pred = packAddresses(rec);
  const latest = await rpc('eth_getTransactionCount', [wlt, 'latest']).catch(() => null);
  const pending = await rpc('eth_getTransactionCount', [wlt, 'pending']).catch(() => null);
  if (latest === null || pending === null) return no('nonce not read: try again');
  if (BigInt(latest) !== BigInt(pending)) return no('the wallet has a pending transaction: wait until it is mined (or dropped), send nothing else');
  for (let j = 0; j < k; j++) {
    const tx = await rpc('eth_getTransactionByHash', [hashes[j]]).catch(() => null);
    const rc = await rpc('eth_getTransactionReceipt', [hashes[j]]).catch(() => null);
    if (!rc) return no('step ' + (j + 1) + ' has no receipt yet: wait');
    const ko = checkStep(rec, j, tx, rc);
    if (ko.length) return no('STOP at step ' + (j + 1) + ': ' + ko.join(' · '), { stop: true });
    const code = await rpc('eth_getCode', [pred[LETTERS[j]], 'latest']).catch(() => null);
    if (code === null) return no('code not read: try again');
    const kc = await checkCode(rec, j, code);
    if (kc.length) return no('STOP at step ' + (j + 1) + ': ' + kc.join(' · '), { stop: true });
  }
  if (k >= LETTERS.length) return no('all six steps are deployed: run the checks below, then the noter', { done: true });
  if (BigInt(latest) !== N + BigInt(k)) {
    return no(k === 0
      ? 'the wallet nonce is ' + BigInt(latest) + ', this pack is frozen at nonce ' + N + ': the vault address and the reserved code hashes depend on it. Prepare the pack again at the live nonce; sign nothing.'
      : 'the wallet nonce is ' + BigInt(latest) + ', step ' + (k + 1) + ' needs ' + (N + BigInt(k)) + ': another transaction used a pack nonce. STOP.', { stop: k > 0 });
  }
  const wk = await readWeek(rpc, rec);
  const wg = weekGuard({ ...wk, start: rec.week.start, end: rec.week.endUtc, marginS: SIGN_MARGIN_S });
  if (wg) return no(wg, { stop: wk.currentEpoch !== null && BigInt(wk.currentEpoch) !== BigInt(rec.week.start), week: true });
  if (LETTERS[k] === 'G') {
    const m = asInt(await read(rpc, pred.V, 'minHoldAt(uint256)', null, BigInt(rec.week.start) - 1n));
    const n4 = ruleN4(m);
    if (n4) return no(n4 + ': wait (the previous vault must close week ' + (BigInt(rec.week.start) - 1n) + ')');
  }
  const px = await rpc('eth_getCode', [CREATE2_PROXY, 'latest']).catch(() => null);
  if (px === null) return no('code not read: try again');
  if (low(px) !== CREATE2_PROXY_CODE) return no('the CREATE2 deployer ' + CREATE2_PROXY + ' does not have its known code on this network: STOP', { stop: true });
  for (const s of rec.slots) {
    const c = await rpc('eth_getCode', [adresse(s.address), 'latest']).catch(() => null);
    if (c === null) return no('code not read: try again');
    if (c !== '0x' && c !== '0x0' && '0x' + keccakHex(c.replace(/^0x/, '')) !== low(s.codehash)) return no('another code is at the reserved address of ' + SLOT_PRODUCT[s.index] + ': STOP', { stop: true });
  }
  const code = await rpc('eth_getCode', [pred[LETTERS[k]], 'latest']).catch(() => null);
  if (code === null) return no('code not read: try again');
  if (code !== '0x' && code !== '0x0') return no('there is already code at ' + pred[LETTERS[k]] + ': STOP', { stop: true });
  const data = stepCreation(rec, k, pred);
  const sha = await sha256Hex(data);
  if (sha !== rec.steps[k].sha256Creation) return no('step ' + (k + 1) + ': the creation recomputed here does not match its frozen sha256', { stop: true });
  return { ready: true, k, nonce: '0x' + (N + BigInt(k)).toString(16), expected: pred[LETTERS[k]], data, sha256: sha, product: PRODUCT[LETTERS[k]] };
}

/* ---------------------------------------------------------------- the two reserved Life slots (any wallet, after the pack) */

export const SLOT_RULE = 'The reserved games (deploy and arm) must be sent from ANOTHER wallet than the pack wallet, or from the pack wallet only AFTER step 6';
async function packWalletRefused(rec, rpc, wallet) {
  if (!wallet || attempt(() => adresse(wallet)) !== attempt(() => adresse(rec.deployer))) return null;
  const g = await rpc('eth_getCode', [packAddresses(rec).G, 'latest']).catch(() => null);
  if (g === null) return { ready: false, reason: 'code not read: try again' };
  if (g === '0x' || g === '0x0') return { ready: false, stop: true, reason: SLOT_RULE + '. This wallet IS the pack wallet and step 6 is not mined yet: sending now would take a pack nonce and break the pack. Use another wallet.' };
  return null;
}
/**
 * What may be done for reserved slot k now (any wallet). { ready: true, what: 'deploy', to: CREATE2_PROXY, data, expected, sha256 }
 * -> send the Life twin's frozen deploy (value 0); { ready: true, what: 'arm', to: V, data } -> armGame(k); { ready: false, done: true }
 * -> armed; else { ready: false, reason, stop? }.
 */
export async function nextSlot(rec, rpc, k, wallet = null) {
  const no = (reason, more = {}) => ({ ready: false, reason, ...more });
  if (!rec || rec.fixture !== false) return no('this record is a TEST FIXTURE: nothing is offered');
  const bad = await integrity(rec);
  if (bad.length) return no('record integrity MISMATCH: ' + bad.join(', '));
  const pw = await packWalletRefused(rec, rpc, wallet);
  if (pw) return pw;
  const s = rec.slots[k];
  if (!s) return no('no slot ' + (k + 1));
  const chain = await rpc('eth_chainId', []).catch(() => null);
  if (chain === null || BigInt(chain) !== BigInt(rec.chain)) return no('switch the wallet to Base (' + rec.chain + ')');
  const V = packAddresses(rec).V;
  const px = await rpc('eth_getCode', [CREATE2_PROXY, 'latest']).catch(() => null);
  if (px === null) return no('code not read: try again');
  if (low(px) !== CREATE2_PROXY_CODE) return no('the CREATE2 deployer does not have its known code: STOP', { stop: true });
  const cv = await rpc('eth_getCode', [V, 'latest']).catch(() => null);
  if (cv === null) return no('code not read: try again');
  if (cv === '0x' || cv === '0x0') return no('the holders vault is not deployed yet: deploy the pack first');
  const r0 = asAddress(await read(rpc, V, k === 0 ? 'RESERVED_0()' : 'RESERVED_1()'));
  const h0 = word(await read(rpc, V, k === 0 ? 'RESERVED_0_CODEHASH()' : 'RESERVED_1_CODEHASH()'));
  const d0 = asBool(await read(rpc, V, k === 0 ? 'RESERVED_0_DIRECT()' : 'RESERVED_1_DIRECT()'));
  if (r0 !== adresse(s.address) || '0x' + h0 !== low(s.codehash) || d0 !== true) return no('the vault does not reserve this address, code hash and direct kind for slot ' + (k + 1) + ': STOP', { stop: true });
  if (asBool(await read(rpc, V, 'killed(uint256)', null, k)) === true) return no('slot ' + (k + 1) + ' was killed: it can never count', { stop: true });
  const code = await rpc('eth_getCode', [adresse(s.address), 'latest']).catch(() => null);
  if (code === null) return no('code not read: try again');
  if (code === '0x' || code === '0x0') {
    const data = slotData(s);
    const sha = await sha256Hex(data);
    if (sha !== s.calldataSha256) return no('the slot deploy recomputed here does not match its frozen sha256', { stop: true });
    return { ready: true, what: 'deploy', to: CREATE2_PROXY, data, expected: adresse(s.address), sha256: sha };
  }
  if ('0x' + keccakHex(code.replace(/^0x/, '')) !== low(s.codehash)) return no('another code is at the reserved address of ' + SLOT_PRODUCT[k] + ': STOP', { stop: true });
  const at = asInt(await read(rpc, V, 'armedAt(uint256)', null, k));
  if (at === null) return no('armedAt not read: try again');
  if (BigInt(at) !== 0n) return no(SLOT_PRODUCT[k] + ' is armed: it counts in the holders vault', { done: true });
  return { ready: true, what: 'arm', to: V, data: selecteur('armGame(uint256)') + w(k) };
}
/** what the page checks on a slot deploy's transaction, receipt and the code then at the slot address; [] = all good */
export function checkSlot(rec, k, tx, receipt, code) {
  const ko = [], s = rec.slots[k];
  if (!tx || !receipt) return ['transaction or receipt not found'];
  if (String(receipt.status) !== '0x1') ko.push(SLOT_PRODUCT[k] + ' deploy FAILED on chain (status ' + receipt.status + ')');
  if (attempt(() => adresse(tx.to)) !== CREATE2_PROXY) ko.push('not sent to the CREATE2 deployer');
  if (low(tx.input || tx.data) !== slotData(s)) ko.push('the sent data is not the frozen ' + SLOT_PRODUCT[k] + ' deploy');
  if (!code || code === '0x' || '0x' + keccakHex(code.replace(/^0x/, '')) !== low(s.codehash)) ko.push('the code at ' + s.address + ' is not the pinned ' + SLOT_PRODUCT[k] + ' code');
  return ko;
}

/**
 * P2 (R2-F3), before ANY fund of a twin: V4 holds the frozen code, V4.PREV() == the live V3, and each twin holds its frozen code and
 * answers VAULT() == V4. Fund only these twins (one guarantee per vault). [] = go.
 */
export async function beforeFunding(rec, rpc) {
  const ko = [];
  const pred = packAddresses(rec);
  for (const l of ['V', 'Wk', 'G']) {
    const k = LETTERS.indexOf(l);
    const code = await rpc('eth_getCode', [pred[l], 'latest']).catch(() => null);
    ko.push(...(await checkCode(rec, k, code)));
  }
  const prev = asAddress(await read(rpc, pred.V, 'PREV()'));
  if (prev !== adresse(rec.existing.prevVault)) ko.push('the vault\'s previous vault is ' + prev + ', not the current holders vault ' + rec.existing.prevVault + ': fund nothing');
  for (const l of ['Wk', 'G']) {
    const v = asAddress(await read(rpc, pred[l], 'VAULT()'));
    if (v !== pred.V) ko.push(PRODUCT[l] + ' reads the vault ' + v + ', not this vault ' + pred.V + ': fund nothing');
  }
  return ko;
}

/** every check of the pack, read on chain from the six transaction hashes; returns { ok, lines: [{ ok, what, seen }], adr } */
export async function verifyPack(rec, hashes, rpc) {
  const lines = [];
  const t = (ok, what, seen = '') => { lines.push({ ok: !!ok, what, seen: String(seen) }); return !!ok; };
  const bad = await integrity(rec);
  t(bad.length === 0, 'record integrity (sha256 of every step, every creation, every slot deploy and the pack; the wiring)', bad.join(', ') || rec.packSha256);
  const n = LETTERS.length;
  t(Array.isArray(hashes) && hashes.length === n, 'six transaction hashes (' + LETTERS.join(', ') + ' in order)', (hashes || []).length);
  if (!(Array.isArray(hashes) && hashes.length === n)) return { ok: false, lines, adr: {} };
  const chain = await rpc('eth_chainId', []).catch(() => null);
  t(chain !== null && BigInt(chain) === BigInt(rec.chain), 'network is Base (' + rec.chain + ')', chain);
  const pred = packAddresses(rec);
  for (let k = 0; k < n; k++) {
    const tx = await rpc('eth_getTransactionByHash', [hashes[k]]).catch(() => null);
    const rc = await rpc('eth_getTransactionReceipt', [hashes[k]]).catch(() => null);
    const e = rec.steps[k];
    const ko = checkStep(rec, k, tx, rc);
    t(ko.length === 0, 'step ' + (k + 1) + ' ' + product(e) + ': signed by the deployer at nonce N+' + k + ', the frozen creation data, status 1, at ' + pred[e.letter], ko.join(' · ') || hashes[k]);
  }
  for (let k = 0; k < n; k++) {
    const e = rec.steps[k];
    const code = await rpc('eth_getCode', [pred[e.letter], 'latest']).catch(() => null);
    const kc = await checkCode(rec, k, code);
    t(kc.length === 0, product(e) + ' runtime = the frozen build (' + e.runtimeBytes + ' bytes, immutable slots masked)', kc.join(' · ') || pred[e.letter]);
  }
  const X = rec.existing, Q = rec.params, { K, R, S, V, Wk, G } = pred;
  const eqA = async (to, sig, want, what, arg) => { const v = asAddress(await read(rpc, to, sig, arg)); return t(v === adresse(want), what, v); };
  const eqN = async (to, sig, want, what, argInt) => { const v = asInt(await read(rpc, to, sig, null, argInt)); return t(v === String(want), what, v); };
  const eqB = async (to, sig, want, what, arg) => { const v = asBool(await read(rpc, to, sig, arg)); return t(v === want, what, v); };
  const eqH = async (to, sig, want, what) => { const v = word(await read(rpc, to, sig)); return t(v === low(want).replace(/^0x/, ''), what, '0x' + v); };
  const cur = asInt(await read(rpc, X.likes, 'currentEpoch()'));
  t(cur !== null && BigInt(cur) >= BigInt(rec.week.start), 'the hearts week (' + cur + ') has reached START (' + rec.week.start + ')', cur);
  for (const [G0, nom, usd, wal] of [[K, 'Skins', Q.skinsMintUsdE18, Q.skinsFeeWallet], [R, 'Rolls', Q.rollsPriceUsdE18, Q.rollsFeeWallet], [S, 'Slots', Q.slotsPriceUsdE18, Q.slotsFeeWallet]]) {
    await eqA(G0, 'TBLOCK()', X.tblock, nom + '.TBLOCK() = canonical TBLOCK');
    await eqA(G0, 'LIKES()', X.likes, nom + '.LIKES() = the hearts (its price)');
    await eqA(G0, 'FEE_WALLET()', wal, nom + '.FEE_WALLET() = the record wallet');
    await eqA(G0, 'DEST()', V, nom + '.DEST() = the vault');
    await eqA(G0, 'VAULT()', V, nom + '.VAULT() = the vault');
    await eqN(G0, G0 === K ? 'MINT_USD_E18()' : 'PRICE_USD_E18()', usd, nom + ' price = ' + usd + ' (USD x 1e18)');
    await eqN(G0, 'MAX_PRICE_AGE()', Q.gameMaxPriceAge, nom + '.MAX_PRICE_AGE()');
    await eqN(G0, 'FEE_BPS()', G0 === K ? Q.skinsFeeBps : Q.gameFeeBps, nom + '.FEE_BPS()');
    if (G0 !== K) await eqN(G0, 'POT_SHARE_BPS()', Q.potShareBps, nom + '.POT_SHARE_BPS()');
    await eqB(G0, 'wired()', true, nom + '.wired(): the vault lists it and START has begun');
    await eqB(V, 'isGame(address)', true, 'vault.isGame(' + nom + ')', G0);
  }
  for (const [sig, val] of [['PRIZE5_BPS()', Q.prize5Bps], ['PRIZE4_BPS()', Q.prize4Bps], ['PRIZE3_BPS()', Q.prize3Bps], ['PRIZE2_BPS()', Q.prize2Bps], ['MIN_SCORE()', Q.minScore]]) await eqN(R, sig, val, 'Rolls.' + sig.replace('()', ''));
  const tab = await read(rpc, S, 'shareTable()');
  const tabV = tab ? Array.from({ length: 16 }, (_, i) => asInt('0x' + word(tab, i))) : [];
  t(tabV.length === 16 && tabV.every((x, i) => x === String(Q.shareBps[i])), 'Slots.shareTable() = the record table', tabV.join(','));
  const C = rec.steps[3].config;
  for (const [sig, val] of [['TBLOCK()', X.tblock], ['LIKES()', X.likes], ['CONTEST()', X.contest], ['LOCK()', X.lock], ['ROUTER()', '0x0000000000000000000000000000000000000000'], ['PREV()', X.prevVault],
    ['DEV()', Q.dev], ['DEV2()', Q.dev2], ['GAME_0()', K], ['GAME_1()', R], ['GAME_2()', S], ['GAME_3()', '0x0000000000000000000000000000000000000000'],
    ['RESERVED_0()', rec.slots[0].address], ['RESERVED_1()', rec.slots[1].address]]) await eqA(V, sig, val, 'vault.' + sig.replace('()', '') + ' = ' + val);
  for (const [sig, val] of [['GAME_COUNT()', 3], ['START_EPOCH()', rec.week.start], ['REWARD_BPS()', C.rewardBps], ['TOP_BPS()', C.topBps], ['REBATE_BPS()', C.rebateBps],
    ['MAX_EPOCH_BUDGET()', C.maxEpochBudget], ['CLAIM_WINDOW()', C.claimWindow], ['MAX_FEED_PER_CALL()', C.maxFeedPerCall], ['FEED_COOLDOWN()', C.feedCooldown]]) await eqN(V, sig, val, 'vault.' + sig.replace('()', '') + ' = ' + val);
  await eqB(V, 'RESERVED_0_DIRECT()', true, 'vault reserved place 1 is typed as paid straight in TBLOCK');
  await eqB(V, 'RESERVED_1_DIRECT()', true, 'vault reserved place 2 is typed as paid straight in TBLOCK');
  await eqH(V, 'RESERVED_0_CODEHASH()', rec.slots[0].codehash, 'vault slot 1 pinned code hash = the ' + SLOT_PRODUCT[0] + ' twin');
  await eqH(V, 'RESERVED_1_CODEHASH()', rec.slots[1].codehash, 'vault slot 2 pinned code hash = the ' + SLOT_PRODUCT[1] + ' twin');
  await eqB(V, 'rescueRenounced()', false, 'vault rescue not renounced at deploy (DEV / DEV2 keep the 7-day public rescue)');
  await eqA(Wk, 'VAULT()', V, 'Weekly.VAULT() = the vault');
  await eqA(Wk, 'TBLOCK()', X.tblock, 'Weekly.TBLOCK()');
  await eqA(Wk, 'WTCOIN()', X.wtcoin, 'Weekly.WTCOIN()');
  await eqA(Wk, 'LOCK()', X.lock, 'Weekly.LOCK()');
  await eqA(Wk, 'LIKES()', X.likes, 'Weekly.LIKES() = the hearts (read from the vault)');
  await eqA(Wk, 'guardian()', Q.guardian, 'Weekly.guardian() = the record guardian');
  await eqN(Wk, 'T0()', X.likesGenesis, 'Weekly.T0() = the hearts GENESIS');
  await eqN(Wk, 'EPOCH()', 604800, 'Weekly.EPOCH() = 7 days');
  await eqN(Wk, 'MAX_POT_WTCOIN()', Q.maxPotWtcoin, 'Weekly.MAX_POT_WTCOIN()');
  await eqN(Wk, 'MAX_POT_TBLOCK()', Q.maxPotTblock, 'Weekly.MAX_POT_TBLOCK()');
  await eqA(G, 'VAULT()', V, 'Guarantee.VAULT() = the vault');
  await eqA(G, 'LIKES()', X.likes, 'Guarantee.LIKES()');
  await eqA(G, 'LOCK()', X.lock, 'Guarantee.LOCK()');
  await eqA(G, 'TBLOCK()', X.tblock, 'Guarantee.TBLOCK()');
  const wn = asInt(await read(rpc, G, 'weekNeed(uint256)', null, rec.week.start));
  t(wn !== null && BigInt(wn) > 0n, 'Guarantee.weekNeed(START) > 0: the deploy week is guaranteed from the deploy on', wn);
  const p2 = await beforeFunding(rec, rpc);
  t(p2.length === 0, 'before any funding: the vault names the current holders vault as the one before it, and the weekly rewards and the guarantee both read this vault and hold the frozen code', p2.join(' · '));
  return { ok: lines.every((x) => x.ok), lines, adr: pred };
}
