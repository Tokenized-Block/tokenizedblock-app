/* x402-purse-client.js -- 2026-12-01. A Spore v1.6 pays an x402 resource from its PURSE (forge-spore contracts/SporePurse.sol, commit
 *   566f43d), with no key: the keeper calls purse.approvePayment(to, value, validBefore, nonce), the purse records the EIP-712
 *   TransferWithAuthorization digest, and when the facilitator calls Base USDC's transferWithAuthorization(..., bytes signature) USDC asks
 *   the purse (ERC-1271 isValidSignature) instead of recovering a key.
 * Pure-ish: every network effect is injected (fetch, eth_call, the approval sender, the clock, the random source). No key here, nothing
 *   signed here, nothing sent on chain here.
 *
 * Wire format, read from the x402 v2 spec and the reference code (coinbase/x402 main @ 0e6e8c55, fetched 2026-12-01, copies in
 *   scratch/x402-spec/), never guessed:
 *   - specs/transports-v2/http.md: the 402 carries a base64 JSON `PaymentRequired` in the PAYMENT-REQUIRED header; the client retries
 *     with PAYMENT-SIGNATURE = base64(JSON PaymentPayload); the server answers PAYMENT-RESPONSE = base64(JSON SettlementResponse).
 *   - specs/x402-specification-v2.md §5.2: PaymentPayload = { x402Version, resource?, accepted (the chosen PaymentRequirements, as
 *     received), payload, extensions? }; §5.1 / §5.2 "clients echo [extensions] in PaymentPayload ... cannot delete or overwrite".
 *   - specs/schemes/exact/scheme_exact_evm.md §1 (eip3009, the default when extra.assetTransferMethod is absent): payload =
 *     { signature, authorization: { from, to, value, validAfter, validBefore, nonce } }, all numbers as decimal strings, nonce 32 bytes.
 *   - typescript/packages/core/src/client/x402Client.ts: the payload is { x402Version, payload, extensions, resource, accepted }.
 *   - typescript/packages/core/src/http/index.ts + utils: base64 of the UTF-8 JSON (btoa / Buffer).
 *   - typescript/packages/mechanisms/evm/src/exact/client/eip3009.ts: validAfter "0", validBefore = now + maxTimeoutSeconds.
 * A CONTRACT payer: the spec text says "65-byte signature ... recovers to authorization.from"; it says nothing about contracts. The
 *   REFERENCE facilitator (mechanisms/evm/src/shared/verifySignature.ts + exact/facilitator/eip3009*.ts) does: a payer WITH code is checked
 *   by strict ERC-1271 isValidSignature(digest, signature) (no ECDSA fallback), and a signature whose length is not 65 bytes is settled
 *   through the `bytes signature` overload of transferWithAuthorization. ERC-6492 is only for UNDEPLOYED wallets (the purse is deployed).
 *   So the purse sends signature = '0x' (empty: SporePurse.isValidSignature ignores the bytes). NOT PROVEN: that the facilitator THIS
 *   server uses (Python / uvicorn, facilitator unknown, maybe Coinbase CDP) runs that same logic. Only one real paid call can say. */
import { keccak256, keccak256Hex, selecteur } from './keccak.js';

export const X402 = Object.freeze({
  version: 2,
  network: 'eip155:8453',
  chainId: 8453n,
  usdc: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  headerRequired: 'payment-required',
  headerSignature: 'PAYMENT-SIGNATURE',
  headerResponse: 'payment-response',
  maxValidity: 600,          /* SporePurse.MAX_VALIDITY */
  validityMargin: 30,        /* validBefore <= approval block time + 600, with room for the head read to be a few blocks old */
  facilitatorBuffer: 6,      /* reference facilitator: validBefore must be >= now + 6 */
  defaultMaxAmount: 10000n,  /* 0.01 USDC: a hard per-call ceiling of THIS client, under whatever the purse allows */
});
export const ERC1271_MAGIC = '0x1626ba7e';

const SIGS = Object.freeze({
  approvePayment: 'approvePayment(address,uint256,uint256,bytes32)', payee: 'payee(address)', payable_: 'payable_(address,uint256)', perDay: 'perDay()', day: 'day()',
  spentToday: 'spentToday()', isValidSignature: 'isValidSignature(bytes32,bytes)', DOMAIN_SEPARATOR: 'DOMAIN_SEPARATOR()',
  balanceOf: 'balanceOf(address)', BODY: 'BODY()', USDC: 'USDC()',
});
export const XP_SEL = Object.freeze(Object.fromEntries(Object.entries(SIGS).map(([k, s]) => [k, selecteur(s).toLowerCase()])));

const ADR = /^0x[0-9a-f]{40}$/, H32 = /^0x[0-9a-f]{64}$/, DEC = /^[0-9]{1,30}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const a = (x) => low(x).replace(/^0x/, '').padStart(64, '0');
const hexBytes = (h) => Uint8Array.from(Buffer.from(low(h).replace(/^0x/, ''), 'hex'));
const word = (hex, i = 0) => { const m = low(hex).replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };

export const xpData = Object.freeze({
  approvePayment: (to, value, validBefore, nonce) => XP_SEL.approvePayment + a(to) + u(value) + u(validBefore) + low(nonce).replace(/^0x/, '').padStart(64, '0'),
  payee: (who) => XP_SEL.payee + a(who),
  /* contracts v1.7: listed by the owners OR a live tool of the tools list (value 0 = any amount; the ceiling is checked at approve) */
  payable_: (who) => XP_SEL.payable_ + a(who) + u(0),
  balanceOf: (who) => XP_SEL.balanceOf + a(who),
  isValidSignature: (digest) => XP_SEL.isValidSignature + low(digest).replace(/^0x/, '') + u(64) + u(0),
});

/** EIP-55 checksum (the reference client sends getAddress(payTo) / the signer's checksummed address) */
export function checksum(adr) {
  const x = low(adr).replace(/^0x/, '');
  if (!/^[0-9a-f]{40}$/.test(x)) throw new Error('x402: not an address');
  const h = keccak256Hex(new TextEncoder().encode(x)).slice(2);
  let out = '0x';
  for (let i = 0; i < 40; i++) out += parseInt(h[i], 16) >= 8 ? x[i].toUpperCase() : x[i];
  return out;
}

export const encodeB64Json = (o) => Buffer.from(JSON.stringify(o), 'utf8').toString('base64');
export function decodeB64Json(s) {
  const t = String(s || '').trim();
  if (!t || !/^[A-Za-z0-9+/=_-]+$/.test(t)) throw new Error('x402: header is not base64');
  return JSON.parse(Buffer.from(t, 'base64').toString('utf8'));
}

function header(res, name) {
  const h = res && res.headers;
  if (!h) return null;
  if (typeof h.get === 'function') return h.get(name);
  const k = Object.keys(h).find((x) => x.toLowerCase() === name.toLowerCase());
  return k ? h[k] : null;
}

/** the PaymentRequired of a 402: the PAYMENT-REQUIRED header (canonical, http.md), else the JSON body (this server sends both, same JSON) */
export function parsePaymentRequired({ status, headers, bodyText }) {
  if (Number(status) !== 402) return { ok: false, why: 'not a 402 (' + status + ')' };
  let pr = null, source = null;
  const hv = header({ headers }, X402.headerRequired);
  if (hv) { try { pr = decodeB64Json(hv); source = 'header'; } catch (_) { pr = null; } }
  if (!pr) { try { pr = JSON.parse(String(bodyText || '')); source = 'body'; } catch (_) { pr = null; } }
  if (!pr || typeof pr !== 'object') return { ok: false, why: 'no readable PaymentRequired' };
  if (Number(pr.x402Version) !== X402.version) return { ok: false, why: 'x402Version ' + pr.x402Version + ', only 2 is spoken' };
  if (!Array.isArray(pr.accepts) || !pr.accepts.length) return { ok: false, why: 'no accepts' };
  return { ok: true, pr, source };
}

/** the one option the purse can pay: exact / eip3009 / Base / USDC, authorization flow, a decimal amount within the client's ceiling */
export function chooseBaseUsdcExact(pr, { maxAmount = X402.defaultMaxAmount } = {}) {
  const why = [];
  for (const o of (pr && pr.accepts) || []) {
    if (!o || typeof o !== 'object') continue;
    if (o.scheme !== 'exact') { why.push('scheme ' + o.scheme); continue; }
    if (o.network !== X402.network) { why.push('network ' + o.network); continue; }
    if (low(o.asset) !== X402.usdc) { why.push('asset ' + o.asset); continue; }
    const ex = o.extra || {};
    if (ex.assetTransferMethod !== undefined && ex.assetTransferMethod !== 'eip3009') { why.push('transfer method ' + ex.assetTransferMethod); continue; }
    if (ex.paymentFlow !== undefined && ex.paymentFlow !== 'authorization') { why.push('payment flow ' + ex.paymentFlow); continue; }
    if (typeof ex.name !== 'string' || typeof ex.version !== 'string') { why.push('no EIP-712 domain'); continue; }
    if (!ADR.test(low(o.payTo))) { why.push('payTo malformed'); continue; }
    if (!DEC.test(String(o.amount)) || BigInt(o.amount) <= 0n) { why.push('amount malformed'); continue; }
    if (BigInt(o.amount) > BigInt(maxAmount)) { why.push('amount ' + o.amount + ' above the client ceiling ' + maxAmount); continue; }
    const t = Number(o.maxTimeoutSeconds);
    if (!Number.isInteger(t) || t < 30) { why.push('maxTimeoutSeconds ' + o.maxTimeoutSeconds); continue; }
    return { ok: true, option: o };
  }
  return { ok: false, why: 'no payable option: ' + (why.join('; ') || 'empty') };
}

/** EIP712Domain(string name,string version,uint256 chainId,address verifyingContract), as FiatToken builds it */
export function domainSeparator(name, version, chainId, verifying) {
  const th = keccak256(new TextEncoder().encode('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)'));
  const enc = Buffer.concat([Buffer.from(th), Buffer.from(keccak256(new TextEncoder().encode(name))), Buffer.from(keccak256(new TextEncoder().encode(version))),
    Buffer.from(u(chainId), 'hex'), Buffer.from(a(verifying), 'hex')]);
  return keccak256Hex(enc);
}
/** SporePurse.approvePayment's digest, byte for byte: 0x1901 || domain || keccak(abi.encode(TWA_TYPEHASH, purse, to, value, 0, validBefore, nonce)) */
export function twaDigest({ domain, from, to, value, validBefore, nonce }) {
  const th = keccak256(new TextEncoder().encode('TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)'));
  const s = keccak256(Buffer.concat([Buffer.from(th), Buffer.from(a(from) + a(to) + u(value) + u(0) + u(validBefore) + low(nonce).replace(/^0x/, ''), 'hex')]));
  return keccak256Hex(Buffer.concat([Buffer.from([0x19, 0x01]), hexBytes(domain), Buffer.from(s)]));
}

/** SporePurse: what is left of today's service budget (day / spentToday restart on a new UTC day) */
export function serviceLeft({ perDay, day, spentToday }, nowS) {
  const today = BigInt(Math.floor(Number(nowS) / 86400));
  const used = BigInt(day ?? 0n) === today ? BigInt(spentToday ?? 0n) : 0n;
  const p = BigInt(perDay ?? 0n);
  return p > used ? p - used : 0n;
}

/** every purse fact the plan needs, read on chain (eth_call only) */
export async function readPurse({ call, purse, payTo }) {
  const [py, pd, dy, st, bal, dom] = await Promise.all([call(purse, xpData.payee(payTo)), call(purse, XP_SEL.perDay), call(purse, XP_SEL.day),
    call(purse, XP_SEL.spentToday), call(X402.usdc, xpData.balanceOf(purse)), call(X402.usdc, XP_SEL.DOMAIN_SEPARATOR)]);
  /* contracts v1.7: a tool of the list is payable without being in payee[] (SporePurse.payable_); a v1.6 purse has no payable_: it reverts, payee alone counts */
  let tool = false; if (word(py) !== 1n) { try { tool = word(await call(purse, xpData.payable_(payTo))) === 1n; } catch (_) { tool = false; } }
  return { payeeListed: word(py) === 1n || tool, perDay: word(pd) ?? 0n, day: word(dy) ?? 0n, spentToday: word(st) ?? 0n, balance: word(bal) ?? 0n,
    domainSeparator: '0x' + low(dom).replace(/^0x/, '').slice(0, 64) };
}

/** pure: may this purse pay this option now, and with what exact approval? Every refusal says why; nothing is approved on a refusal. */
export function planApproval({ option, purse, reads, nowS, nonce, maxAmount = X402.defaultMaxAmount }) {
  if (!ADR.test(low(purse))) return { ok: false, why: 'no purse' };
  if (!option) return { ok: false, why: 'no option' };
  const to = low(option.payTo), value = BigInt(option.amount);
  if (value <= 0n || value > BigInt(maxAmount)) return { ok: false, why: 'amount above the client ceiling' };
  if (!reads || !reads.payeeListed) return { ok: false, why: 'payTo ' + to + ' is not a payee listed on the purse' };
  const left = serviceLeft(reads, nowS);
  if (value > left) return { ok: false, why: 'over the purse budget left today (' + left + ' < ' + value + ')' };
  if (BigInt(reads.balance ?? 0n) < value) return { ok: false, why: 'the purse holds ' + reads.balance + ', less than ' + value };
  const ex = option.extra || {};
  const dom = domainSeparator(ex.name, ex.version, X402.chainId, X402.usdc);
  if (low(reads.domainSeparator) !== dom) return { ok: false, why: 'the 402 EIP-712 domain (' + ex.name + ' v' + ex.version + ') is not USDC\'s on chain: the facilitator would check another digest' };
  if (!H32.test(low(nonce))) return { ok: false, why: 'nonce must be 32 bytes' };
  const life = Math.min(Number(option.maxTimeoutSeconds), X402.maxValidity - X402.validityMargin);
  const validBefore = Number(nowS) + life;
  const digest = twaDigest({ domain: dom, from: purse, to, value, validBefore, nonce: low(nonce) });
  return { ok: true, to, value, validBefore, nonce: low(nonce), digest, budgetLeft: left };
}

/** the PaymentPayload, exactly per spec §5.2 + scheme_exact_evm §1 (from = the purse; signature '0x': ERC-1271 path) */
/* 01/12, first live attempt (Spore 1, approve tx 0x4152…e173 included): the service answered 402 "invalid_payment" to signature '0x'
 *   (no reason given). Some facilitators refuse an EMPTY signature before any ERC-1271 call. A 65-byte placeholder (v = 27) passes such
 *   format checks; the purse ignores the bytes (its approval IS the signature) and USDC v2.2 checks a contract through ERC-1271 on both
 *   overloads. NOT PROVEN until the next live attempt. */
export const PURSE_SIG_PLACEHOLDER = '0x' + '01'.repeat(32) + '02'.repeat(32) + '1b';
export function buildPaymentPayload({ pr, option, purse, plan, signature = PURSE_SIG_PLACEHOLDER }) {
  const p = { x402Version: X402.version };
  if (pr.resource !== undefined) p.resource = pr.resource;
  p.accepted = option;
  p.payload = {
    signature,
    authorization: { from: checksum(purse), to: checksum(plan.to), value: String(plan.value), validAfter: '0', validBefore: String(plan.validBefore), nonce: plan.nonce },
  };
  if (pr.extensions !== undefined) p.extensions = pr.extensions;
  return p;
}
export const paymentHeaders = (payload) => ({ [X402.headerSignature]: encodeB64Json(payload) });

/** the SettlementResponse (PAYMENT-RESPONSE), or null */
export function readSettlement(res) {
  const h = header(res, X402.headerResponse) || header(res, 'x-payment-response');
  if (!h) return null;
  try { return decodeB64Json(h); } catch (_) { return null; }
}

/** a resource whose 402 names another URL is refused (a redirect to something else must not be paid for) */
function sameResource(asked, named) {
  if (!named) return true;
  try { const x = new URL(asked), y = new URL(named); return x.origin === y.origin && x.pathname.replace(/\/$/, '') === y.pathname.replace(/\/$/, ''); } catch (_) { return false; }
}

/** the client. fetch: WHATWG-like (status, headers, text()); call(to, data) -> eth_call hex; randomBytes(n) -> bytes */
export function creerClientX402({ fetch: f, call, randomBytes, maxAmount = X402.defaultMaxAmount, timeoutMs = 20000 } = {}) {
  if (typeof f !== 'function') throw new Error('x402: no fetch');
  if (typeof call !== 'function') throw new Error('x402: no eth_call');
  async function http(req, extra = {}) {
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    try {
      const res = await f(req.url, { method: req.method || 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', ...extra },
        body: req.body === undefined ? undefined : JSON.stringify(req.body), signal: ctl ? ctl.signal : undefined });
      const bodyText = await res.text();
      return { status: Number(res.status), headers: res.headers, bodyText, res };
    } finally { if (t) clearTimeout(t); }
  }
  const json = (s) => { try { return JSON.parse(s); } catch (_) { return null; } };

  /** 1. the unpaid request: either the resource is free (200), or a parsed 402 with the one payable option */
  async function quote(req) {
    const r = await http(req);
    if (r.status >= 200 && r.status < 300) return { ok: true, free: true, json: json(r.bodyText) };
    const p = parsePaymentRequired(r);
    if (!p.ok) return { ok: false, why: p.why };
    if (!sameResource(req.url, p.pr.resource && p.pr.resource.url)) return { ok: false, why: 'the 402 names another resource: ' + (p.pr.resource && p.pr.resource.url) };
    const c = chooseBaseUsdcExact(p.pr, { maxAmount });
    if (!c.ok) return { ok: false, why: c.why };
    return { ok: true, free: false, pr: p.pr, option: c.option, source: p.source };
  }
  /** 2. the purse, read on chain, then the exact approval (pure) */
  async function check(q, { purse, nowS }) {
    if (!q || !q.ok || q.free) return { ok: false, why: 'nothing to pay' };
    const reads = await readPurse({ call, purse: low(purse), payTo: low(q.option.payTo) });
    const nonce = '0x' + Buffer.from(randomBytes(32)).toString('hex');
    return { ...planApproval({ option: q.option, purse: low(purse), reads, nowS, nonce, maxAmount }), reads };
  }
  /** 3. after approvePayment is INCLUDED: the purse must answer the magic value for OUR digest, then the paid retry */
  async function finish(req, q, plan, { purse, nowS }) {
    if (Number(nowS) + X402.facilitatorBuffer >= plan.validBefore) return { ok: false, paid: false, why: 'the approval expired before the paid request' };
    const v = low(await call(low(purse), xpData.isValidSignature(plan.digest))).replace(/^0x/, '').slice(0, 8);
    if ('0x' + v !== ERC1271_MAGIC) return { ok: false, paid: false, why: 'the purse does not vouch for this digest (approval missing, expired or voided)' };
    const payload = buildPaymentPayload({ pr: q.pr, option: q.option, purse: low(purse), plan });
    const r = await http(req, paymentHeaders(payload));
    const settlement = readSettlement(r);
    const tx = settlement && settlement.success === true && H32.test(low(settlement.transaction)) ? low(settlement.transaction) : null;
    if (r.status >= 200 && r.status < 300) {
      /* "calls with no articles are not charged": no settlement tx = nothing moved (the approval's budget is spent on chain anyway) */
      return { ok: true, paid: !!tx, json: json(r.bodyText), settlement, tx, cost: tx ? BigInt((settlement && settlement.amount && DEC.test(String(settlement.amount))) ? settlement.amount : plan.value) : 0n };
    }
    return { ok: false, paid: false, status: r.status, settlement, why: 'paid request answered ' + r.status + (settlement && settlement.errorReason ? ' (' + settlement.errorReason + ')' : '') + (r.bodyText ? ': ' + String(r.bodyText).slice(0, 160) : '') };
  }
  /** all three, with an injected approve({ purse, to, value, validBefore, nonce }) that resolves once the approval is INCLUDED (status 1) */
  async function payAndFetch(req, { purse, nowS, approve, nowAfter = null }) {
    const q = await quote(req);
    if (!q.ok || q.free) return { ...q, paid: false };
    const plan = await check(q, { purse, nowS });
    if (!plan.ok) return { ok: false, paid: false, why: plan.why };
    const ap = await approve({ purse: low(purse), to: plan.to, value: plan.value, validBefore: plan.validBefore, nonce: plan.nonce, data: xpData.approvePayment(plan.to, plan.value, plan.validBefore, plan.nonce) });
    if (!ap || !ap.ok) return { ok: false, paid: false, why: 'approvePayment not included: ' + ((ap && ap.why) || 'no answer') };
    const fin = await finish(req, q, plan, { purse, nowS: typeof nowAfter === 'function' ? await nowAfter() : nowS });
    return { ...fin, approveTx: ap.hash || null, plan };
  }
  return { quote, check, finish, payAndFetch };
}

/** the news answer -> what the log keeps (titles only, bounded) */
export function headlinesOf(j) {
  const rows = j && Array.isArray(j.results) ? j.results : [];
  return rows.slice(0, 10).map((x) => ({ title: String((x && x.title) || '').slice(0, 200), domain: String((x && x.domain) || '').slice(0, 80), published: x && x.published_date != null ? String(x.published_date).slice(0, 40) : null }));
}

/** a bounded, persisted log (newest last). lire() -> array | null, ecrire(array) is called after each add (the caller debounces if it wants) */
export function creerJournalBorne({ lire = () => null, ecrire = () => {}, max = 500 } = {}) {
  let rows = [];
  try { const r = lire(); if (Array.isArray(r)) rows = r.slice(-max); } catch (_) { rows = []; }
  return {
    ajouter(row) { rows.push(row); if (rows.length > max) rows = rows.slice(-max); try { ecrire(rows); } catch (_) { /* the memory copy stays */ } return rows.length; },
    lignes: (n = max) => rows.slice(-n),
  };
}
