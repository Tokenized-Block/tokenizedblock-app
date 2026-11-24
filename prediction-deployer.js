/* prediction-deployer.js -- PURE (browser and Node): what deployer-prediction-v1.html checks before each signature, and what
 *   contracts/noter-deploiement-prediction-v1.mjs checks after. No key, no network of its own (reads go through an injected
 *   rpc(method, params)). NOTHING HERE SIGNS OR SENDS.
 * Two phases, both signed by a human wallet in the page:
 *   (a) the 54 permissionless ring calls increaseObservationCardinalityNext(uint16), IN ORDER (6 steps of 600 slots per pool, the
 *       one-shot call exceeds Base's per-tx gas cap); any wallet may send them; slot0().observationCardinalityNext is re-read after each;
 *   (b) only when every ring reads >= 5401 (re-read live), the creation from the record, from the OWNER wallet, at its live nonce:
 *       chain 8453, wallet = owner, no code at the wallet, no pending transaction, sha256 of the bytes = the frozen one. */
import { selecteur } from './keccak.js';
import { createAddress } from './agent-vault-deployer.js';

export { createAddress };
/* REVIEW 2 (2026-11-24) re-prepared deploy, copied from D:\tmp\forge-prediction-v1\deploy\creation.sha256 (supersedes d625fc..., the
 * FIXER 2 build: the M-1 fix changed the code and the M-2 caps changed the arguments) */
export const FROZEN_CREATION_SHA256 = 'c0a147ba0edecfca76715261189be28cd99074206ce302c298480273d7aeb5d2';
export const CARDINALITY_SELECTOR = selecteur('increaseObservationCardinalityNext(uint16)').toLowerCase();
export const CARDINALITY_TARGET = 5401;
export const SLOT0 = selecteur('slot0()').toLowerCase();
export const CHAIN = 8453;

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const noCode = (c) => c === '0x' || c === '0x0' || c === '';

/** sha256 of the BYTES of a hex string (not of its text) */
export async function sha256Bytes(hex) {
  const h = low(hex).replace(/^0x/, '');
  const b = Uint8Array.from((h.match(/../g) || []).map((x) => parseInt(x, 16)));
  const d = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', b));
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** the record's own shape: [] = intact */
export function recordIntegrity(rec) {
  const ko = [];
  if (!rec || rec.chain !== CHAIN) ko.push('not Base');
  if (!rec || rec.fixture !== false) ko.push('a test copy');
  if (!rec || rec.contract !== 'PredictionMarketV1') ko.push('not PredictionMarketV1');
  if (!rec) return ko;
  if (!ADR.test(low(rec.owner)) || low(rec.owner) !== low(rec.feeRecipient)) ko.push('owner / fee recipient');
  if (rec.creationSha256 !== FROZEN_CREATION_SHA256) ko.push('creation sha256 is not the frozen one');
  if (!/^0x[0-9a-f]+$/.test(String(rec.creation)) || (rec.creation.length - 2) / 2 !== rec.creationBytes) ko.push('creation bytes');
  const assets = Array.isArray(rec.assets) ? rec.assets : [];
  if (assets.length !== 9) ko.push('not 9 assets');
  const c = rec.cardinality || {};
  if (c.selector !== CARDINALITY_SELECTOR || c.target !== CARDINALITY_TARGET) ko.push('ring selector / target');
  const calls = Array.isArray(c.calls) ? c.calls : [];
  if (calls.length !== 54) ko.push('not 54 ring calls');
  const pools = new Set(assets.map((a) => a.pool));
  const last = {};
  for (const x of calls) {
    if (!pools.has(x.pool)) ko.push('a ring call targets a pool not in the contract');
    if (x.data !== CARDINALITY_SELECTOR + Number(x.newCardinalityNext).toString(16).padStart(64, '0')) ko.push('a ring call data is not selector + target');
    if (!(x.newCardinalityNext > (last[x.pool] || 0))) ko.push('ring calls of ' + x.sym + ' are not in increasing order');
    last[x.pool] = x.newCardinalityNext;
  }
  if (assets.some((a) => last[a.pool] !== CARDINALITY_TARGET)) ko.push('a pool does not end at ' + CARDINALITY_TARGET);
  return [...new Set(ko)];
}

/** slot0() of an Aerodrome CL pool: word 3 = observationCardinality, word 4 = observationCardinalityNext */
export function decodeSlot0(hex) {
  const h = low(hex).replace(/^0x/, '');
  if (h.length < 64 * 5 || !/^[0-9a-f]+$/.test(h)) return null;
  const w = (i) => Number(BigInt('0x' + h.slice(64 * i, 64 * (i + 1))));
  return { cardinality: w(3), next: w(4) };
}

/** the 9 rings, read now: { [pool]: { cardinality, next } | null } */
export async function readRings(rec, rpc) {
  const out = {};
  for (const a of rec.assets) {
    let r = null;
    try { r = decodeSlot0(await rpc('eth_call', [{ to: a.pool, data: SLOT0 }, 'latest'])); } catch (_) { r = null; }
    out[a.pool] = r;
  }
  return out;
}

/** the next ring call, in the record's order: the first call whose target is above its pool's live cardinalityNext.
 *  { done: true } when every ring is at the target; { unread: sym } when a ring was not read (nothing offered). */
export function nextRingCall(rec, rings) {
  for (const a of rec.assets) if (!rings[a.pool]) return { done: false, unread: a.sym };
  const calls = rec.cardinality.calls;
  for (let k = 0; k < calls.length; k++) {
    const x = calls[k];
    if (rings[x.pool].next < x.newCardinalityNext) return { done: false, k, call: x, current: rings[x.pool].next };
  }
  return { done: true };
}

/** progress: how many of the 54 steps are already reached on chain */
export function ringProgress(rec, rings) {
  return rec.cardinality.calls.filter((x) => rings[x.pool] && rings[x.pool].next >= x.newCardinalityNext).length;
}

/** before a ring call is offered: [] = may be signed */
export function ringCallChecks(rec, { chainId, rings, k }) {
  const ko = [];
  let base = false; try { base = BigInt(chainId) === BigInt(CHAIN); } catch (_) { base = false; }
  if (!base) ko.push('the wallet is not on Base (8453)');
  const x = rec.cardinality.calls[k];
  if (!x) return [...ko, 'no such ring call'];
  const r = rings[x.pool];
  if (!r) ko.push(x.sym + ': ring not read');
  else if (r.next >= x.newCardinalityNext) ko.push(x.sym + ': already at ' + r.next + ' (someone else sent it)');
  else {
    const n = nextRingCall(rec, rings);
    if (n.k !== k) ko.push('not the next call in order');
  }
  return ko;
}

/** before the creation (all live reads given): { ok, lines: [{ ok, what, seen }], nonce, predicted } */
export function creationChecks(rec, { chainId, account, accountCode, nonceLatest, noncePending, sha, rings, predictedCode }) {
  const lines = [];
  const t = (ok, what, seen = '') => { lines.push({ ok: !!ok, what, seen: String(seen) }); return !!ok; };
  let base = false; try { base = BigInt(chainId) === BigInt(CHAIN); } catch (_) { base = false; }
  t(base, 'Network is Base (8453)', chainId == null ? 'not read' : String(chainId));
  t(low(account) === low(rec.owner), 'Connected wallet is the owner ' + rec.owner, account || 'not connected');
  t(accountCode != null && noCode(accountCode), 'The wallet is a plain key (no contract code)', accountCode == null ? 'not read' : noCode(accountCode) ? 'no code' : 'has code');
  const nOk = nonceLatest != null && noncePending != null && BigInt(nonceLatest) === BigInt(noncePending);
  t(nOk, 'No pending transaction from this wallet (live nonce = pending nonce)', nonceLatest == null || noncePending == null ? 'not read' : nonceLatest + ' / ' + noncePending);
  t(sha === FROZEN_CREATION_SHA256 && rec.creationSha256 === FROZEN_CREATION_SHA256, 'sha256 of the bytes to sign = the frozen ' + FROZEN_CREATION_SHA256, sha || 'not computed');
  const low5401 = rec.assets.filter((a) => !rings[a.pool] || rings[a.pool].next < CARDINALITY_TARGET);
  t(low5401.length === 0, 'Every ring reads ' + CARDINALITY_TARGET + ' (re-read now)', low5401.length ? low5401.map((a) => a.sym + ' ' + (rings[a.pool] ? rings[a.pool].next : 'not read')).join(', ') : '9/9');
  let predicted = null;
  if (nOk) { try { predicted = createAddress(rec.owner, BigInt(nonceLatest)); } catch (_) { predicted = null; } }
  t(predicted && predictedCode != null && noCode(predictedCode), 'The contract address CREATE(owner, nonce) is empty', predicted ? predicted + (predictedCode == null ? ' (not read)' : noCode(predictedCode) ? '' : ' HAS CODE') : 'not computed');
  return { ok: lines.every((l) => l.ok), lines, nonce: nOk ? BigInt(nonceLatest) : null, predicted };
}

/* ---------- phase 3 (2026-11-24): the owner lets the server's gas-only keeper open the markets: setOperator(keeper) ---------- */
export const SET_OPERATOR = selecteur('setOperator(address)').toLowerCase();
export const OPERATOR = selecteur('operator()').toLowerCase();
export const OWNER = selecteur('owner()').toLowerCase();
/** the keeper address, READ from the repo's own keeper record (tblock-buyback-vault-deploiement.js, parametres.keeper: the same
 *  gas-only key the server's keepers use), never typed. null when the record does not name a plain address. */
export function keeperFromRecord(keeperRec) {
  const k = low(keeperRec && keeperRec.parametres && keeperRec.parametres.keeper);
  return ADR.test(k) && !/^0x0{40}$/.test(k) ? k : null;
}
export const setOperatorData = (keeper) => { if (!ADR.test(low(keeper))) throw new Error('not an address'); return SET_OPERATOR + low(keeper).slice(2).padStart(64, '0'); };
/** one 32-byte address word -> address | null */
export function decodeAddressWord(hex) { const h = low(hex).replace(/^0x/, ''); return h.length === 64 && /^[0-9a-f]+$/.test(h) && /^0{24}/.test(h) ? '0x' + h.slice(24) : null; }
/** before setOperator (all live reads given): { ok, lines, done } — done = operator() already IS the keeper (nothing to sign) */
export function operatorChecks(rec, { deployed, keeper, chainId, account, ownerRead, operatorRead }) {
  const lines = [];
  const t = (ok, what, seen = '') => { lines.push({ ok: !!ok, what, seen: String(seen) }); return !!ok; };
  let base = false; try { base = BigInt(chainId) === BigInt(CHAIN); } catch (_) { base = false; }
  t(deployed && ADR.test(low(deployed.address)) && deployed.chain === CHAIN, 'The game is deployed (prediction-v1-deploye.js)', deployed ? deployed.address : 'not deployed');
  t(!!keeper, 'The keeper address comes from the keeper record (not typed)', keeper || 'not in the record');
  t(base, 'Network is Base (8453)', chainId == null ? 'not read' : String(chainId));
  t(low(account) === low(rec.owner), 'Connected wallet is the owner ' + rec.owner, account || 'not connected');
  t(ownerRead && low(ownerRead) === low(rec.owner), 'owner() read on the contract is that wallet', ownerRead || 'not read');
  const done = !!(keeper && operatorRead && low(operatorRead) === keeper);
  t(operatorRead != null, 'operator() read on the contract', operatorRead || 'not read');
  return { ok: lines.every((l) => l.ok) && !done, lines, done };
}

/** after the creation: [] = the chain holds exactly what was shown */
export function checkCreationTx(rec, tx, rc, expectedNonce) {
  const ko = [];
  if (!tx) return ['transaction not read'];
  if (!rc) return ['receipt not read'];
  if (low(tx.from) !== low(rec.owner)) ko.push('not signed by the owner');
  if (tx.to) ko.push('not a contract creation');
  if (low(tx.input || tx.data) !== low(rec.creation)) ko.push('the signed data is not the frozen creation');
  if (expectedNonce != null && BigInt(tx.nonce) !== BigInt(expectedNonce)) ko.push('signed at nonce ' + BigInt(tx.nonce) + ', expected ' + expectedNonce);
  if (low(rc.status) !== '0x1') ko.push('the creation failed on chain');
  let p = null; try { p = createAddress(tx.from, BigInt(tx.nonce)); } catch (_) { p = null; }
  if (!p || low(rc.contractAddress) !== p) ko.push('the contract is not at CREATE(owner, nonce)');
  return ko;
}
