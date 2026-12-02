/* test-spore-x402-20261201.mjs -- x402-purse-client.js (a Spore v1.6 pays an x402 resource from its purse, ERC-1271, no key) and its wiring
 *   in spore-keeper.js (SPORE_X402_NEWS, measurement only). Scripted fetch (402 then 200) built from the REAL 402 the live endpoint answered
 *   on 2026-12-01 (scratch/x402-news-402.json, one unpaid request, nothing paid) and a scripted chain. A throw-away key generated here.
 *   PROVES: the 402 is read (header and body), only Base / USDC / exact / eip3009 is paid, an unlisted payTo / an empty budget / a short
 *   purse / a foreign EIP-712 domain are refused BEFORE any approval, the PAYMENT-SIGNATURE header is the spec's PaymentPayload, the digest
 *   is the one SporePurse records (vector cross-checked with foundry `cast`), the keeper's guard refuses approvePayment anywhere else.
 *   NE PROUVE PAS: that a real facilitator accepts a contract payer with signature '0x' (needs one real paid call), the contract itself
 *   (forge-spore fork tests do), a real node. */
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { adresseDe } from './signeur-secp256k1.js';
import { verifierEnvoiSpore, creerKeeperSpore } from './spore-keeper.js';
import { SP_SEL, SP_TOPIC, newsSignal, newsGate, NEWS_FRESH_S } from './spore.js';
import { BORNES_DEFAUT } from './prediction-keeper.js';
import { toolById, SPORE_TOOLS, tickerOf, analystSignal, earningsSignal, toolsGate, macroSignal, macroRisk } from './spore-tools.js';
import { X402, XP_SEL, xpData, ERC1271_MAGIC, parsePaymentRequired, chooseBaseUsdcExact, planApproval, buildPaymentPayload, paymentHeaders,
  decodeB64Json, encodeB64Json, twaDigest, domainSeparator, serviceLeft, checksum, creerClientX402, headlinesOf, creerJournalBorne } from './x402-purse-client.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const FIX = JSON.parse(readFileSync(new URL('./scratch/x402-news-402.json', import.meta.url), 'utf8'));
const PR = JSON.parse(FIX.body);
const PAYTO = PR.accepts[0].payTo;   /* read from the recorded 402, never typed */
const USDC_DOMAIN = '0x02fa7265e7c5d81118673727957699e4d68f74cd74b7db77da710fe8a2c7834f';   /* Base USDC DOMAIN_SEPARATOR(), eth_call 2026-12-01 */
const word = (x) => BigInt(x).toString(16).padStart(64, '0');
const PURSE = '0x' + 'ab'.repeat(20);
const TS = 20_000 * 86400 + 3600, DAY = BigInt(Math.floor(TS / 86400));
const clone = (o) => JSON.parse(JSON.stringify(o));

/* (A) the recorded 402 */
{
  const h = parsePaymentRequired({ status: 402, headers: FIX.headers, bodyText: FIX.body });
  const b = parsePaymentRequired({ status: 402, headers: {}, bodyText: FIX.body });
  t('the live 402: PAYMENT-REQUIRED header read (canonical), x402Version 2', h.ok && h.source === 'header' && h.pr.x402Version === 2, JSON.stringify(h).slice(0, 200));
  t('the live 402: the JSON body says the same (fallback when the header is missing)', b.ok && b.source === 'body' && JSON.stringify(b.pr) === JSON.stringify(h.pr));
  t('a 200 or a v1 402 is not a PaymentRequired', !parsePaymentRequired({ status: 200, headers: {}, bodyText: '{}' }).ok
    && !parsePaymentRequired({ status: 402, headers: {}, bodyText: JSON.stringify({ ...PR, x402Version: 1 }) }).ok);
  const c = chooseBaseUsdcExact(h.pr);
  t('the payable option: exact, eip155:8453, Base USDC, 3000, payTo as the 402 says', c.ok && c.option.amount === '3000' && c.option.payTo === PAYTO && c.option.network === 'eip155:8453', JSON.stringify(c));
  const bad = (patch) => { const p = clone(PR); Object.assign(p.accepts[0], patch); return chooseBaseUsdcExact(p); };
  t('refused: another network (Base Sepolia, Ethereum)', !bad({ network: 'eip155:84532' }).ok && !bad({ network: 'eip155:1' }).ok);
  t('refused: an asset that is not Base USDC', !bad({ asset: '0x' + '12'.repeat(20) }).ok);
  t('refused: a scheme other than exact (upto)', !bad({ scheme: 'upto' }).ok);
  t('refused: Permit2 / ERC-7710 transfer methods, an upfront / escrow flow', !bad({ extra: { name: 'USD Coin', version: '2', assetTransferMethod: 'permit2' } }).ok
    && !bad({ extra: { name: 'USD Coin', version: '2', paymentFlow: 'upfront' } }).ok);
  t('refused: amount above the client ceiling (0.01), malformed, or no EIP-712 domain', !bad({ amount: '10001' }).ok && !bad({ amount: '1e3' }).ok && !bad({ extra: {} }).ok);
  t('the refusal says why', /network eip155:1/.test(bad({ network: 'eip155:1' }).why));
}

/* (B) the digest, byte for byte what SporePurse.approvePayment records */
{
  t('USDC domain from the 402 (USD Coin, v2, 8453) = DOMAIN_SEPARATOR() read on Base', domainSeparator('USD Coin', '2', 8453n, X402.usdc) === USDC_DOMAIN);
  /* vector computed independently with foundry: cast keccak(0x1901 || domain || keccak(cast abi-encode(TWA_TYPEHASH, from, to, 3000, 0, 1800000000, 0xab..ab))) */
  const d = twaDigest({ domain: USDC_DOMAIN, from: '0x' + '11'.repeat(20), to: PAYTO, value: 3000n, validBefore: 1800000000, nonce: '0x' + 'ab'.repeat(32) });
  t('twaDigest = the cast vector 0x8f4046aa...54b7', d === '0x8f4046aa69b162bc424552ed675036c3900976f0a7b510035f52edc026b054b7', d);
  t('selectors = the compiled SporePurse artifact (approvePayment e316d4e7, payee e80540ae, spentToday f059cf2b, isValidSignature 1626ba7e)',
    XP_SEL.approvePayment === '0xe316d4e7' && XP_SEL.payee === '0xe80540ae' && XP_SEL.spentToday === '0xf059cf2b' && XP_SEL.isValidSignature === ERC1271_MAGIC);
  t('EIP-55: the USDC address checksums as the 402 writes it', checksum(X402.usdc) === PR.accepts[0].asset && checksum(PAYTO.toLowerCase()) === PAYTO);
}

/* (C) the plan: every refusal BEFORE any approval */
{
  const option = PR.accepts[0];
  const reads = { payeeListed: true, perDay: 100_000n, day: DAY, spentToday: 0n, balance: 50_000n, domainSeparator: USDC_DOMAIN };
  const nonce = '0x' + 'cd'.repeat(32);
  const p = planApproval({ option, purse: PURSE, reads, nowS: TS, nonce });
  t('plan: listed payee, budget and balance enough: approve 3000 to payTo, validBefore = now + 300 (402 maxTimeoutSeconds, under 600)', p.ok && p.to === PAYTO.toLowerCase() && p.value === 3000n && p.validBefore === TS + 300, JSON.stringify(p, (k, v) => typeof v === 'bigint' ? String(v) : v));
  t('plan: the digest it will check is twaDigest(purse, payTo, 3000, 0, validBefore, nonce)', p.digest === twaDigest({ domain: USDC_DOMAIN, from: PURSE, to: PAYTO, value: 3000n, validBefore: TS + 300, nonce }));
  t('refused: payTo not listed on the purse', !planApproval({ option, purse: PURSE, reads: { ...reads, payeeListed: false }, nowS: TS, nonce }).ok);
  t('refused: over budget (spent 0.098 of 0.10 today)', !planApproval({ option, purse: PURSE, reads: { ...reads, spentToday: 98_000n }, nowS: TS, nonce }).ok);
  t('a new UTC day restarts the budget (spentToday of yesterday ignored)', planApproval({ option, purse: PURSE, reads: { ...reads, day: DAY - 1n, spentToday: 100_000n }, nowS: TS, nonce }).ok
    && serviceLeft({ perDay: 100_000n, day: DAY - 1n, spentToday: 100_000n }, TS) === 100_000n);
  t('refused: budget 0 (the owners turned it off)', !planApproval({ option, purse: PURSE, reads: { ...reads, perDay: 0n }, nowS: TS, nonce }).ok);
  t('refused: the purse holds less than the price', !planApproval({ option, purse: PURSE, reads: { ...reads, balance: 2_999n }, nowS: TS, nonce }).ok);
  t('refused: a 402 domain that is not USDC\'s on chain (name "USDC")', !planApproval({ option: { ...option, extra: { name: 'USDC', version: '2' } }, purse: PURSE, reads, nowS: TS, nonce }).ok);
  t('a long maxTimeoutSeconds is cut to 570 s (SporePurse MAX_VALIDITY 600, 30 s margin)', planApproval({ option: { ...option, maxTimeoutSeconds: 3600 }, purse: PURSE, reads, nowS: TS, nonce }).validBefore === TS + 570);

  /* (D) the header, exactly per spec §5.2 + scheme_exact_evm §1 */
  const pl = buildPaymentPayload({ pr: PR, option, purse: PURSE, plan: p });
  const back = decodeB64Json(paymentHeaders(pl)['PAYMENT-SIGNATURE']);
  t('PAYMENT-SIGNATURE = base64(JSON PaymentPayload), keys x402Version, resource, accepted, payload, extensions', JSON.stringify(Object.keys(back)) === JSON.stringify(['x402Version', 'resource', 'accepted', 'payload', 'extensions']));
  t('accepted = the chosen requirement exactly as received; resource and extensions echoed unchanged', JSON.stringify(back.accepted) === JSON.stringify(option)
    && JSON.stringify(back.resource) === JSON.stringify(PR.resource) && JSON.stringify(back.extensions) === JSON.stringify(PR.extensions));
  const au = back.payload.authorization;
  /* 01/12: '0x' got "invalid_payment" live; a 65-byte placeholder (v 27) is sent, the purse ignores the bytes (ERC-1271 by its approval) */
  t('payload: a 65-byte placeholder signature (v = 27), authorization keys from,to,value,validAfter,validBefore,nonce as strings',
    back.payload.signature.length === 2 + 130 && back.payload.signature.endsWith('1b') && JSON.stringify(Object.keys(au)) === JSON.stringify(['from', 'to', 'value', 'validAfter', 'validBefore', 'nonce']) && Object.values(au).every((v) => typeof v === 'string'));
  t('authorization.from = the PURSE (checksummed), to = payTo, value 3000, validAfter 0, validBefore and nonce as approved',
    au.from === checksum(PURSE) && au.to === PAYTO && au.value === '3000' && au.validAfter === '0' && au.validBefore === String(TS + 300) && au.nonce === nonce);
  t('header round trip is plain base64 of UTF-8 JSON', encodeB64Json(back) === paymentHeaders(pl)['PAYMENT-SIGNATURE']);
}

/* (E) the client end to end: scripted fetch (the real 402, then 200) and scripted chain */
function scripted(o = {}) {
  const c = { listed: true, perDay: 100_000n, spent: 0n, balance: 50_000n, paidStatus: 200, settle: true, articles: 2, ...o };
  const reqs = [], approved = new Set(), calls = [];
  const fetch = async (url, init) => {
    reqs.push({ url, init });
    const paid = init && init.headers && init.headers['PAYMENT-SIGNATURE'];
    if (!paid) return { status: 402, headers: { 'payment-required': FIX.headers['payment-required'], 'content-type': 'application/json' }, text: async () => FIX.body };
    const pl = decodeB64Json(paid);
    const results = Array.from({ length: c.articles }, (_, i) => ({ title: 'Headline ' + i, url: 'https://news.example/' + i, domain: 'news.example', published_date: '1 hour ago' }));
    const h = { 'content-type': 'application/json' };
    if (c.settle && c.articles > 0) h['payment-response'] = encodeB64Json({ success: true, transaction: '0x' + 'ee'.repeat(32), network: 'eip155:8453', payer: pl.payload.authorization.from });
    return { status: c.paidStatus, headers: h, text: async () => JSON.stringify({ query: JSON.parse(init.body).query, result_count: results.length, results }) };
  };
  const call = async (to, data) => {
    const d = data.toLowerCase(), tl = to.toLowerCase(); calls.push(d.slice(0, 10));
    if (tl === X402.usdc && d === XP_SEL.DOMAIN_SEPARATOR) return '0x' + USDC_DOMAIN.slice(2);
    if (tl === X402.usdc && d.startsWith(XP_SEL.balanceOf)) return '0x' + word(d.endsWith(PURSE.slice(2)) ? c.balance : 0n);
    if (tl === PURSE && d.startsWith(XP_SEL.payee)) return '0x' + word(c.listed && d.endsWith(PAYTO.slice(2).toLowerCase()) ? 1 : 0);
    if (tl === PURSE && d === XP_SEL.perDay) return '0x' + word(c.perDay);
    if (tl === PURSE && d === XP_SEL.day) return '0x' + word(DAY);
    if (tl === PURSE && d === XP_SEL.spentToday) return '0x' + word(c.spent);
    if (tl === PURSE && d.startsWith(XP_SEL.isValidSignature)) return '0x' + (approved.has('0x' + d.slice(10, 74)) ? '1626ba7e' : 'ffffffff').padEnd(64, '0');
    throw new Error('unexpected call ' + tl + ' ' + d.slice(0, 10));
  };
  /* the "chain" records the digest of what was approved, computed from the approval's own arguments (as SporePurse does) */
  const approvals = [];
  const approve = async (x) => { approvals.push(x); if (c.approveFails) return { ok: false, why: 'reverted' };
    if (!c.forgetApproval) approved.add(twaDigest({ domain: USDC_DOMAIN, from: x.purse, to: x.to, value: x.value, validBefore: x.validBefore, nonce: x.nonce })); return { ok: true, hash: '0x' + 'aa'.repeat(32) }; };
  const client = creerClientX402({ fetch, call, randomBytes: (n) => Buffer.alloc(n, 0x5c) });
  return { c, reqs, approvals, calls, client, approve };
}
const REQ = { url: FIX.request.url, method: 'POST', body: { query: 'Apple stock', freshness: 'day', max_results: 5 } };
{
  const s = scripted();
  const r = await s.client.payAndFetch(REQ, { purse: PURSE, nowS: TS, approve: s.approve });
  t('pay: one approval (3000 to payTo, nonce 32 bytes), then the paid retry; JSON + settlement tx returned', r.ok && r.paid && s.approvals.length === 1 && s.approvals[0].value === 3000n
    && s.approvals[0].to === PAYTO.toLowerCase() && /^0x[0-9a-f]{64}$/.test(s.approvals[0].nonce) && s.reqs.length === 2 && r.tx === '0x' + 'ee'.repeat(32) && r.cost === 3000n
    && headlinesOf(r.json).length === 2, JSON.stringify(r, (k, v) => typeof v === 'bigint' ? String(v) : v).slice(0, 300));
  t('the approval calldata is approvePayment(payTo, 3000, validBefore, nonce)', s.approvals[0].data === xpData.approvePayment(PAYTO, 3000n, TS + 300, s.approvals[0].nonce));
  const pl = decodeB64Json(s.reqs[1].init.headers['PAYMENT-SIGNATURE']);
  t('the paid request carries the PaymentPayload for exactly what was approved (same nonce, validBefore, value, from = purse)',
    pl.payload.authorization.nonce === s.approvals[0].nonce && pl.payload.authorization.validBefore === String(s.approvals[0].validBefore) && pl.payload.authorization.from === checksum(PURSE)
    && s.reqs[1].init.body === s.reqs[0].init.body);
  t('the first request carried no payment header', !(s.reqs[0].init.headers['PAYMENT-SIGNATURE']));
}
{
  const s = scripted({ listed: false });
  const r = await s.client.payAndFetch(REQ, { purse: PURSE, nowS: TS, approve: s.approve });
  t('unlisted payTo: refused, NO approval, NO paid request', !r.ok && s.approvals.length === 0 && s.reqs.length === 1 && /not a payee/.test(r.why), r.why);
}
{
  const s = scripted({ spent: 99_000n });
  const r = await s.client.payAndFetch(REQ, { purse: PURSE, nowS: TS, approve: s.approve });
  t('over budget: refused, NO approval, NO paid request', !r.ok && s.approvals.length === 0 && s.reqs.length === 1 && /budget/.test(r.why), r.why);
}
{
  const s = scripted({ forgetApproval: true });
  const r = await s.client.payAndFetch(REQ, { purse: PURSE, nowS: TS, approve: s.approve });
  t('the purse does not vouch for the digest after approval: NO paid request (header never sent)', !r.ok && s.reqs.length === 1 && /vouch/.test(r.why), r.why);
}
{
  const s = scripted();
  const r = await s.client.payAndFetch(REQ, { purse: PURSE, nowS: TS, approve: s.approve, nowAfter: async () => TS + 296 });
  t('approval expiring (now + 6 >= validBefore) before the paid request: no paid request', !r.ok && s.reqs.length === 1 && /expired/.test(r.why), r.why);
}
{
  const s = scripted({ articles: 0 });
  const r = await s.client.payAndFetch(REQ, { purse: PURSE, nowS: TS, approve: s.approve });
  t('no articles, no PAYMENT-RESPONSE: ok, paid false, cost 0 (the approved budget is still spent on chain)', r.ok && !r.paid && r.cost === 0n && r.tx === null);
}
{
  const s = scripted({ paidStatus: 402, settle: false });
  const r = await s.client.payAndFetch(REQ, { purse: PURSE, nowS: TS, approve: s.approve });
  t('the facilitator refuses (402 again): ok false, why says so, no tx', !r.ok && !r.paid && /answered 402/.test(r.why) && !r.tx, r.why);
}
{
  const s = scripted();
  const r = await s.client.quote({ ...REQ, url: 'https://api.agentsearchhq.com/x402/v1/other' });
  t('a 402 naming another resource URL: refused', !r.ok && /another resource/.test(r.why), r.why);
}
t('newsSignal: 2 bad headlines, 0 good -> bad', newsSignal([{ title: 'Apple shares plunge' }, { title: 'Apple sued in EU probe' }, { title: 'Apple event today' }]).verdict === 'bad');
t('newsSignal: one bad one good -> mixed; none -> quiet; a headline with both kinds counts for neither', newsSignal([{ title: 'Apple falls' }, { title: 'Apple beats' }]).verdict === 'mixed'
  && newsSignal([{ title: 'Apple event' }]).verdict === 'quiet' && newsSignal([{ title: 'Apple falls then rallies' }, { title: 'Apple falls' }]).verdict === 'mixed' && newsSignal([]).verdict === 'quiet');
t('newsSignal: clear needs 2 AND a lead of 2 (3 bad vs 2 good: mixed)', newsSignal(['plunge', 'sinks', 'drops', 'surges', 'soars'].map((w) => ({ title: 'Apple ' + w }))).verdict === 'mixed');
t('newsSignal: words are whole words ("risk" is not "ris", "falls" in "waterfalls" not)', newsSignal([{ title: 'risk talk' }, { title: 'waterfalls' }]).verdict === 'quiet');
{
  const bad = { at: TS, signal: newsSignal([{ title: 'Apple plunges' }, { title: 'Apple probe' }]) }, good = { at: TS, signal: newsSignal([{ title: 'Apple soars' }, { title: 'Apple beats' }]) };
  t('newsGate: no read + a purse -> fetch; no read, no purse -> go (prices alone)', newsGate(undefined, TS, { canPay: true }).kind === 'fetch' && newsGate(undefined, TS, { canPay: false }).kind === 'go');
  t('newsGate: bad news -> a bullish action waits, a bearish one goes', newsGate(bad, TS + 60, { bullish: true }).kind === 'wait' && newsGate(bad, TS + 60, { bullish: false }).kind === 'go');
  t('newsGate: good news -> a bearish action waits, a bullish one goes', newsGate(good, TS, { bullish: false }).kind === 'wait' && newsGate(good, TS, { bullish: true }).kind === 'go');
  t('newsGate: a read that failed (signal null) -> go; a read older than NEWS_FRESH_S -> fetch again', newsGate({ at: TS, signal: null }, TS).kind === 'go'
    && newsGate(bad, TS + NEWS_FRESH_S, { canPay: true }).kind === 'fetch');
}
{
  const saved = []; const j = creerJournalBorne({ lire: () => [{ a: 1 }, { a: 2 }], ecrire: (r) => saved.push(r.length), max: 3 });
  j.ajouter({ a: 3 }); j.ajouter({ a: 4 });
  t('the news log is bounded (max 3: oldest dropped) and written after each add', j.lignes().length === 3 && j.lignes()[0].a === 2 && saved.join() === '3,3');
}

/* (F) the keeper's send guard: approvePayment only on a known Spore's purse, only to a payee read listed, within the budget read */
const F = '0x' + 'f'.repeat(40), A = '0x' + 'a'.repeat(40), S = '0x' + 'b'.repeat(40), X = '0x' + 'e'.repeat(40), PS = '0x' + 'cd'.repeat(20);
{
  const base = { chainId: 8453, value: 0n, gas: 300000n, maxFeePerGas: 1000000n };
  const pt = PAYTO.toLowerCase(), N = '0x' + '77'.repeat(32), VB = TS + 300;
  const mk = (o = {}) => ({ braked: new Set(), byBody: new Map([[A, { purse: PURSE, balance: 50_000n, fundCap: 0n, budgetLeft: 0n }], [S, { purse: PS, balance: 0n, fundCap: 0n, budgetLeft: 0n }]]),
    x402: new Map([[A, { purse: PURSE, payees: new Set([pt]), serviceLeft: 100_000n, ...o }]]) });
  const g = (tx, prevu, ps = mk()) => { try { verifierEnvoiSpore({ ...base, ...tx }, { spores: new Set([A, S]), factory: F, chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu, purses: ps }); return null; } catch (e) { return e.message; } };
  const pv = (o = {}) => ({ kind: 'approvePayment', body: A, to: pt, value: 3000n, validBefore: VB, nonce: N, ...o });
  const tx = (to = PURSE, payee = pt, v = 3000n) => ({ to, data: xpData.approvePayment(payee, v, VB, N) });
  t('guard: approvePayment on A\'s purse, to the payee read listed, within budget: allowed', g(tx(), pv()) === null, g(tx(), pv()));
  t('guard: on ANOTHER Spore\'s purse, on the body itself, on an unknown contract: refused', g(tx(PS), pv()) !== null && g(tx(A), pv()) !== null && g(tx(X), pv()) !== null);
  t('guard: to a payee NOT read as listed: refused', g(tx(PURSE, X), pv({ to: X })) !== null);
  t('guard: value above the service budget left read on chain: refused', g(tx(PURSE, pt, 100_001n), pv({ value: 100_001n })) !== null
    && g(tx(), pv(), mk({ serviceLeft: 2_999n })) !== null);
  t('guard: no x402 facts read this round (or a v1.5 factory): refused', g(tx(), pv(), { byBody: mk().byBody, braked: new Set() }) !== null && g(tx(), pv(), null) !== null);
  t('guard: facts read for another purse than the body\'s own: refused', g(tx(), pv(), mk({ purse: PS })) !== null);
  t('guard: an unknown body: refused', g(tx(), pv({ body: X })) !== null);
  t('guard: calldata not as planned (other value / nonce / payee): refused', g({ to: PURSE, data: xpData.approvePayment(pt, 3001n, VB, N) }, pv()) !== null
    && g({ to: PURSE, data: xpData.approvePayment(pt, 3000n, VB, '0x' + '78'.repeat(32)) }, pv()) !== null);
  t('guard: a USDC transfer from the purse dressed as an approval: refused', g({ to: PURSE, data: '0xa9059cbb' + word(BigInt(pt)) + word(3000n) }, pv()) !== null);
  t('guard: value / gas caps still apply', g({ ...tx(), value: 1n }, pv()) !== null && g({ ...tx(), gas: 9000000n }, pv()) !== null);
}

/* (G) the keeper: SPORE_X402_NEWS on a v1.6 factory, one Spore holding AAPL, nothing else to do */
const AAPL = '0xb200000000000000000000c2e324d24d7eecd1fb', V = '0x' + '5a'.repeat(20), M = '0x' + '4d'.repeat(20), P = '0x' + '11'.repeat(20);
const cle = '0x' + randomBytes(32).toString('hex'), moi = adresseDe(cle).toLowerCase();
function keeperChaine(o = {}) {
  const c = { listed: true, payees: [PAYTO], toolPayable: [], tickers: false, analyst: null, analyst402PayTo: null, spent: 0n, purseBal: 50_000n, news: true, bodyCash: 0n, refuseBody: false, sims: 0, titles: ['Apple one', 'Apple two'], ...o };
  const sent = [], approved = new Set(), reqs = [], rows = [];
  let blocs = 0;
  const state = () => '0x' + [1, 1_000_000, 0, 10, 600, 100, 0, 0, BigInt(moi), 10_000_000, 0, 5n * 10n ** 18n, 1, 10_000_000, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0].map(word).join('');
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return '0x2105';
    if (m === 'eth_getBlockByNumber') { blocs += 1; return { number: '0x64', timestamp: '0x' + (TS + blocs).toString(16), baseFeePerGas: '0x100000' }; }
    if (m === 'eth_getLogs') return p[0].fromBlock === '0xa' && p[0].address === F ? [{ topics: [SP_TOPIC.Hatched, '0x' + word(P)], data: '0x' + word(A) + word(10_000_000), blockNumber: '0xa' }] : [];
    if (m === 'eth_call') {
      const { to, data, from } = p[0], d = data.toLowerCase(), tl = to.toLowerCase();
      if (from) { if (tl === A) { c.sims += 1; if (c.refuseBody) throw new Error('execution reverted'); } return '0x'; }
      if (tl === F && d === SP_SEL.KEEPER) return '0x' + word(moi);
      if (tl === F && d === SP_SEL.purseMaker) return '0x' + word(M);
      if (tl === M && d === SP_SEL.FACTORY) return '0x' + word(F);
      if (tl === M && d.startsWith(SP_SEL.purseOf)) return '0x' + word(PURSE);
      if (tl === X402.usdc && d === XP_SEL.DOMAIN_SEPARATOR) return '0x' + USDC_DOMAIN.slice(2);
      if (tl === X402.usdc) return '0x' + word(d.endsWith(PURSE.slice(2)) ? c.purseBal : d.endsWith(A.slice(2)) ? c.bodyCash : 0n);
      if (tl === PURSE) {
        if (d.startsWith(XP_SEL.payee)) return '0x' + word(c.listed && c.payees.some((p) => d.endsWith(p.slice(2).toLowerCase())) ? 1 : 0);
        /* contracts v1.7: payable_(to, 0) = a live tool of the tools list (a v1.6 purse reverts: c.toolPayable null) */
        if (d.startsWith(XP_SEL.payable_)) { if (c.toolPayable === null) throw new Error('execution reverted'); return '0x' + word(c.toolPayable.some((p) => d.slice(10, 74).endsWith(p.slice(2).toLowerCase())) ? 1 : 0); }
        if (d === XP_SEL.perDay) return '0x' + word(100_000n);
        if (d === XP_SEL.day) return '0x' + word(DAY);
        if (d === XP_SEL.spentToday) return '0x' + word(c.spent);
        if (d.startsWith(XP_SEL.isValidSignature)) return '0x' + (approved.has('0x' + d.slice(10, 74)) ? '1626ba7e' : 'ffffffff').padEnd(64, '0');
        if (d === SP_SEL.familyBudget) return '0x' + word(500_000n);
        if (d === SP_SEL.fundCap) return '0x' + word(600_000n);
        if (d === SP_SEL.familyDay) return '0x' + word(DAY);
        return '0x' + word(0);
      }
      if (tl === V) { if (d === SP_SEL.state) return state(); if (d === SP_SEL.STOCK) return '0x' + word(AAPL); return '0x' + word(0); }
      if (tl === A) {
        if (d === SP_SEL.dna) return '0x' + word(7n ** 90n);
        if (d === SP_SEL.picks) return '0x' + word(32) + word(1) + word(3);
        if (d === SP_SEL.grownCount || d === SP_SEL.vaultCount) return '0x' + word(1);
        if (d === SP_SEL.vaults + word(0)) return '0x' + word(V);
        if (d === SP_SEL.weightsBps + word(0)) return '0x' + word(10000);
        if (d === SP_SEL.keeper) return '0x' + word(moi);
        if (d === SP_SEL.principal) return '0x' + word(10_000_000n);
        if (d === SP_SEL.owners + word(0)) return '0x' + word(P);
        if (d === SP_SEL.purse) return '0x' + word(PURSE);
        if (d === SP_SEL.PREDICT || d === SP_SEL.soloDesk) return '0x' + word(0);
        return '0x' + word(0);
      }
      return '0x' + word(0);
    }
    if (m === 'eth_estimateGas') return '0x30000';
    if (m === 'eth_maxPriorityFeePerGas') return '0x1';
    if (m === 'eth_getTransactionCount') return '0x0';
    if (m === 'eth_sendRawTransaction') {
      const raw = p[0].toLowerCase(); sent.push(raw);
      const i = raw.indexOf(XP_SEL.approvePayment.slice(2));
      if (i >= 0) { const w2 = (k) => BigInt('0x' + raw.slice(i + 8 + 64 * k, i + 8 + 64 * (k + 1)));
        approved.add(twaDigest({ domain: USDC_DOMAIN, from: PURSE, to: '0x' + raw.slice(i + 8 + 24, i + 8 + 64), value: w2(1), validBefore: Number(w2(2)), nonce: '0x' + raw.slice(i + 8 + 192, i + 8 + 256) })); }
      return '0x' + 'ab'.repeat(32);
    }
    if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error('unexpected ' + m);
  };
  /* v1.10: the analyst tool answers with the news 402 re-pointed at its own resource and payTo (c.analyst402PayTo: a seller that
   *   changed its payee) and, paid, with c.analyst (the seller's published example shape) */
  const ANALYST = toolById('analyst');
  const pr402 = (url, payTo, amount) => { const p = decodeB64Json(FIX.headers['payment-required']); p.resource = { ...(p.resource || {}), url };
    p.accepts = p.accepts.map((a) => ({ ...a, payTo, amount: String(amount) })); return encodeB64Json(p); };
  const fetch = async (url, init) => {
    reqs.push({ ...init, url });
    const analyst = String(url).startsWith('https://www.x402financialdata.com/analyst/');
    if (!init.headers['PAYMENT-SIGNATURE']) return analyst
      ? { status: 402, headers: { 'payment-required': pr402(url, c.analyst402PayTo || ANALYST.payTo, ANALYST.price) }, text: async () => '{}' }
      : { status: 402, headers: { 'payment-required': FIX.headers['payment-required'] }, text: async () => FIX.body };
    return { status: 200, headers: { 'payment-response': encodeB64Json({ success: true, transaction: '0x' + 'ee'.repeat(32), network: 'eip155:8453' }) },
      text: async () => JSON.stringify(analyst ? c.analyst : { result_count: c.titles.length, results: c.titles.map((title) => ({ title })) }) };
  };
  const journal = creerJournalBorne({ lire: () => c.avant || null, ecrire: (r) => { rows.length = 0; rows.push(...r); }, max: 50 });
  const k = creerKeeperSpore({ factory: F, factoryBlock: 10, usdc: X402.usdc, cle, keeperAttendu: moi, rpc,
    x402News: c.news ? { lu: c.lu, fetch, nomAction: (s) => (s.toLowerCase() === AAPL ? 'Apple' : null), tickerAction: (s) => (c.tickers && s.toLowerCase() === AAPL ? 'AAPL' : null), journal } : null });
  return { k, sent, reqs, rows, c };
}
{
  const { k, sent, reqs } = keeperChaine({ news: false });
  await k.tour(); await k.tour();
  t('keeper, flag OFF (no x402News): no HTTP request, nothing sent, etat().news null', reqs.length === 0 && sent.length === 0 && k.etat().news === null, JSON.stringify(k.etat().attente));
}
{
  /* v1.9 (Phil 01/12: "x402 as a tool, not just a test"): nothing to act on -> NO news bought (it used to buy every 15 min) */
  const { k, sent, reqs } = keeperChaine();
  await k.tour(); await k.tour();
  t('keeper, flag ON, a Spore with nothing to act on: no news request, nothing sent', reqs.length === 0 && sent.length === 0, JSON.stringify(k.etat().news));
}
const FEED = SP_SEL.feed ? SP_SEL.feed.slice(2) : null;
{
  const { k, sent, reqs, rows } = keeperChaine({ bodyCash: 5_000_000n });
  const r1 = await k.tour();
  t('a Spore about to put cash into its AAPL vault: round 1 asks the news first ("Apple stock"), approvePayment on its purse, NO feed yet',
    r1.fait === true && reqs.length === 1 && JSON.parse(reqs[0].body).query === 'Apple stock' && sent.length === 1 && sent[0].includes(XP_SEL.approvePayment.slice(2)) && sent[0].includes(PURSE.slice(2)), JSON.stringify(r1) + ' ' + reqs.length + ' ' + sent.length);
  const r2 = await k.tour();
  const row = rows[rows.length - 1] || {};
  t('round 2: paid retry, the log carries the signal (quiet) and what it was for', reqs.length === 2 && !!reqs[1].headers['PAYMENT-SIGNATURE'] && row.signal && row.signal.verdict === 'quiet'
    && /Apple, before buying it/.test(row.use) && row.cost === '3000' && row.stock === AAPL, JSON.stringify(row));
  t('round 2: nothing against it -> the feed goes in the same round', r2.fait === true && sent.length === 2 && !sent[1].includes(XP_SEL.approvePayment.slice(2)), JSON.stringify(r2));
  t('etat().news: 1 try, 1 paid, 1 go-ahead, 0 waits', k.etat().news.essais === 1 && k.etat().news.payes === 1 && k.etat().news.feuVert === 1 && k.etat().news.attentes === 0, JSON.stringify(k.etat().news));
  t('the feed history says why the news was bought', (k.historique ? k.historique() : []).some((h) => h.kind === 'approvePayment' && /Apple, before buying it/.test(h.why || '')), JSON.stringify(k.historique && k.historique()));
}
{
  const { k, sent, reqs } = keeperChaine({ bodyCash: 5_000_000n, titles: ['Apple shares plunge', 'Apple sued in EU probe', 'Apple keynote'] });
  await k.tour(); const r2 = await k.tour(); const r3 = await k.tour();
  t('bad news on AAPL: it WAITS (no feed in rounds 2 and 3), one news read only, the wait counted with its reason', sent.length === 1 && reqs.length === 2 && r2.fait === false && r3.fait === false
    && k.etat().news.attentes === 1 && /bad headline/.test(k.etat().news.choix[0].why), JSON.stringify(k.etat().news));
}
{
  const { k, sent, rows, reqs } = keeperChaine({ bodyCash: 5_000_000n, listed: false });
  const r1 = await k.tour();
  /* v1.10: the purse's payee list is read on chain first: a tool its owner did not list is never even asked (no HTTP, no log) */
  t('keeper: a tool NOT listed on the purse: no request at all, NO approval, and the buy goes ahead on prices alone in round 1', reqs.length === 0 && rows.length === 0
    && !sent.some((x) => x.includes(XP_SEL.approvePayment.slice(2))) && sent.length === 1 && r1.fait === true, JSON.stringify(rows) + ' ' + sent.length + ' ' + JSON.stringify(r1));
}
{
  const { k, sent, rows } = keeperChaine({ bodyCash: 5_000_000n, spent: 100_000n });
  await k.tour(); await k.tour();
  t('keeper: the day budget spent: logged refusal, NO approval sent', !sent.some((x) => x.includes(XP_SEL.approvePayment.slice(2))) && rows.length === 1 && /budget/.test(rows[0].why), JSON.stringify(rows));
}

{
  /* 01/12 live: a refused action was simulated again every round (Spore 0x1423's bet, PerDayCap, all evening) */

  const { k, sent, c } = keeperChaine({ bodyCash: 5_000_000n, news: false, refuseBody: true });
  await k.tour(); const n1 = c.sims; await k.tour(); await k.tour();
  t('a body action the chain refused is NOT simulated again in the next rounds (nothing sent)', n1 >= 1 && c.sims === n1 && sent.length === 0, n1 + ' ' + c.sims);
}

{
  const all4 = new Set(['news', 'analyst', 'earnings', 'macro']), asked = (amount) => { const reads = new Map(), out = []; for (let i = 0; i < 6; i++) { const g = toolsGate(reads, TS, { canPay: true, listed: all4, usable: all4, amount }); if (g.kind !== 'fetch') break; out.push(g.tool); reads.set(g.tool, { at: TS, signal: { verdict: 'quiet' } }); } return out.join(); };
  t('what it pays for an action: 0.10 -> news and macro only; 0.20 -> analysts too; 1.30 -> all four', asked(100_000n) === 'news,macro' && asked(200_000n) === 'news,analyst,macro' && asked(1_300_000n) === 'news,analyst,earnings,macro', asked(100_000n) + ' | ' + asked(200_000n));
  t('an answer already read counts even on a small bet (a fresh miss makes a 0.10 bet up wait)', toolsGate(new Map([['news', { at: TS, signal: null }], ['macro', { at: TS, signal: null }], ['earnings', { at: TS, signal: { verdict: 'bad', why: 'miss' } }]]), TS, { canPay: true, listed: all4, usable: all4, amount: 100_000n }).kind === 'wait');
}
/* 2026-12-02, seen live: news paid before a bet the game refuses (daily cap reached), and paid again after each server restart */
{
  const { k, sent, reqs, c } = keeperChaine({ bodyCash: 5_000_000n, refuseBody: true });
  await k.tour(); const n1 = c.sims; await k.tour(); await k.tour();
  t('an action the chain refuses buys NO tool: simulated once, no request, nothing sent, the refusal is kept', n1 === 1 && c.sims === 1 && reqs.length === 0 && sent.length === 0 && /simulation refused/.test(JSON.stringify(k.etat().refus)), n1 + ' ' + c.sims + ' ' + reqs.length);
}
{
  const row = (min, ok = true) => ({ at: new Date(Date.now() - min * 60000).toISOString(), tool: 'news', key: 'news|' + AAPL, stock: AAPL, ok, signal: ok ? { bad: 0, good: 0, n: 2, verdict: 'quiet', why: 'q' } : null });
  const d0 = TS - Math.floor(Date.now() / 1000), dec = (o) => ({ ...o, at: new Date(Date.parse(o.at) + d0 * 1000).toISOString() });
  const a = keeperChaine({ bodyCash: 5_000_000n, avant: [dec(row(30))] }); const ra = await a.k.tour();
  t('after a restart, a news read 30 min ago (journal on the volume) is not bought again: the feed goes at once', a.reqs.length === 0 && a.sent.length === 1 && ra.fait === true, a.reqs.length + ' ' + a.sent.length);
  const b = keeperChaine({ bodyCash: 5_000_000n, avant: [dec(row(130))] }); await b.k.tour();
  t('a read 130 min old (over its 2 h) is bought again', b.reqs.length === 1);
  const f = keeperChaine({ bodyCash: 5_000_000n, avant: [dec(row(10, false))] }); await f.k.tour();
  t('a FAILED read in the journal does not count as a read', f.reqs.length === 1);
  const lu = new Map(), x = keeperChaine({ bodyCash: 5_000_000n, lu }); await x.k.tour(); await x.k.tour();
  const y = keeperChaine({ bodyCash: 5_000_000n, lu }); await y.k.tour();
  t('two keepers share one table: the second one does not pay for what the first read', x.reqs.length === 2 && y.reqs.length === 0 && y.sent.length === 1, x.reqs.length + ' ' + y.reqs.length);
}

/* (T) v1.10: the x402 tools registry (spore-tools.js) and the analyst tool in the keeper */
{
  const NOW = 1796150000, D = 86400, iso = (s) => new Date(s * 1000).toISOString().slice(0, 10);
  t('tools: 4 tools; each payTo is an address, each price its 402 amount (news 3000, analyst 5000, earnings 20000, macro 3000)',
    SPORE_TOOLS.map((x) => x.id).join() === 'news,analyst,earnings,macro' && SPORE_TOOLS.every((x) => /^0x[0-9a-f]{40}$/.test(x.payTo))
    && SPORE_TOOLS.map((x) => String(x.price)).join() === '3000,5000,20000,3000');
  t('tools: the payTo of each tool is the one its unpaid 402 named on 01/12', toolById('news').payTo === '0xc49b157887e51c21cb655f39cf65d6a4c2a4c337'
    && toolById('analyst').payTo === '0xe4181c7de066959bcca010525304ba68a84768e0' && toolById('earnings').payTo === '0xc45e70793c01c6ae4336dd5a5503bac958d32403'
    && toolById('macro').payTo === '0xb9f06d2734b7e9d7b21b64c4d8b95bd774b71acf');
  t('tickerOf: NVDAc -> NVDA, GOOGLc -> GOOGL; junk -> null', tickerOf('NVDAc') === 'NVDA' && tickerOf('GOOGLc') === 'GOOGL' && tickerOf('') === null && tickerOf('0xabc') === null);
  t('tools: the analyst request is GET /analyst/<ticker>; earnings asks one release of that ticker', toolById('analyst').req({ ticker: 'NVDA' }).url === 'https://www.x402financialdata.com/analyst/NVDA'
    && toolById('analyst').req({ ticker: 'NVDA' }).method === 'GET' && /earnings\?ticker=NVDA&limit=1$/.test(toolById('earnings').req({ ticker: 'NVDA' }).url));
  /* the seller's published example shape (upgrades_downgrades, short_interest) */
  const an = (rows, si = 2.8) => ({ ticker: 'NVDA', upgrades_downgrades: rows, short_interest: { shares_short_change_pct: si } });
  t('analyst: a downgrade this week -> bad', analystSignal(an([{ action: 'down', date: iso(NOW - 2 * D), firm: 'X' }]), NOW).verdict === 'bad');
  t('analyst: a downgrade 10 days ago does not count -> quiet', analystSignal(an([{ action: 'down', date: iso(NOW - 10 * D) }]), NOW).verdict === 'quiet');
  t('analyst: maintained / reiterated count for neither; an upgrade -> good', analystSignal(an([{ action: 'main', date: iso(NOW) }, { action: 'reit', date: iso(NOW) }]), NOW).verdict === 'quiet'
    && analystSignal(an([{ action: 'up', date: iso(NOW - D) }]), NOW).verdict === 'good');
  t('analyst: short interest +25 % in a month is one bad point', analystSignal(an([], 25), NOW).verdict === 'bad');
  t('analyst: an unknown shape -> null (no signal, never guessed)', analystSignal({ foo: 1 }, NOW) === null && analystSignal(null, NOW) === null);
  const ea = (date, s) => ({ earnings: [{ filing_date: date, quarterly: { eps_surprise: s } }] });
  t('earnings: a MISS filed yesterday -> bad; a BEAT -> good', earningsSignal(ea(iso(NOW - D), 'MISS'), NOW).verdict === 'bad' && earningsSignal(ea(iso(NOW - D), 'BEAT'), NOW).verdict === 'good');
  t('earnings: a MISS 20 days old -> quiet; no surprise field -> quiet; unknown shape -> null', earningsSignal(ea(iso(NOW - 20 * D), 'MISS'), NOW).verdict === 'quiet'
    && earningsSignal(ea(iso(NOW), undefined), NOW).verdict === 'quiet' && earningsSignal({ x: 1 }, NOW) === null);
  const all = new Set(['news', 'analyst', 'earnings']);
  const fresh = (v) => ({ at: NOW, signal: v ? { verdict: v, why: v } : null });
  t('toolsGate: nothing read, can pay -> fetch the cheapest listed tool first (news)', toolsGate(new Map(), NOW, { canPay: true, listed: all, usable: all }).tool === 'news');
  t('toolsGate: news read -> next fetch is analyst; a tool not listed or not usable is skipped', toolsGate(new Map([['news', fresh('quiet')]]), NOW, { canPay: true, listed: all, usable: all }).tool === 'analyst'
    && toolsGate(new Map([['news', fresh('quiet')]]), NOW, { canPay: true, listed: new Set(['news', 'earnings']), usable: all }).tool === 'earnings'
    && toolsGate(new Map([['news', fresh('quiet')]]), NOW, { canPay: true, listed: all, usable: new Set(['news']) }).kind === 'go');
  t('toolsGate: all read, one bad -> a bullish action waits (named), a bearish one goes', (() => { const r = new Map([['news', fresh('quiet')], ['analyst', fresh('bad')], ['earnings', fresh(null)]]);
    const g = toolsGate(r, NOW, { listed: all, usable: all }); return g.kind === 'wait' && /Analyst ratings/.test(g.why) && toolsGate(r, NOW, { bullish: false, listed: all, usable: all }).kind === 'go'; })());
  t('toolsGate: cannot pay -> never fetch; stale reads ignored -> go', toolsGate(new Map(), NOW, { canPay: false, listed: all, usable: all }).kind === 'go'
    && toolsGate(new Map([['analyst', { at: NOW - 2 * D, signal: { verdict: 'bad' } }]]), NOW, { canPay: false, listed: all, usable: all }).kind === 'go');
}
{
  /* the keeper: AAPL has a ticker, the purse lists news AND analyst; the analyst answer has a downgrade this week */
  const d1 = new Date((TS - 86400) * 1000).toISOString().slice(0, 10);   /* the keeper reads time from the blocks (TS) */
  const { k, sent, reqs, rows } = keeperChaine({ bodyCash: 5_000_000n, tickers: true, payees: [PAYTO, toolById('analyst').payTo],
    analyst: { ticker: 'AAPL', upgrades_downgrades: [{ action: 'down', date: d1, firm: 'Some Firm' }], short_interest: { shares_short_change_pct: 1 } } });
  for (let i = 0; i < 6; i++) await k.tour();
  const tools = rows.map((r) => r.tool + ':' + (r.signal ? r.signal.verdict : r.why));
  t('keeper: news read (quiet), then the analyst tool is bought and read (bad): two approvals, NO feed sent; then only the OBSERVED tool is asked (here its 402 is refused: nothing paid)', rows.length === 3 && rows[2].tool === 'technical' && rows[2].cost === '0' && rows[0].tool === 'news' && rows[1].tool === 'analyst'
    && rows[1].signal && rows[1].signal.verdict === 'bad' && sent.length === 2 && sent.every((x) => x.includes(XP_SEL.approvePayment.slice(2))), JSON.stringify(tools) + ' sent ' + sent.length);
  t('keeper: the analyst request is GET /analyst/AAPL and its approval paid 5000 to its listed payee', reqs.some((r) => r.url === 'https://www.x402financialdata.com/analyst/AAPL' && r.method === 'GET')
    && rows[1].cost === '5000' && rows[1].payTo.toLowerCase() === toolById('analyst').payTo, JSON.stringify(rows[1]));
  t('keeper: the wait is counted, with the tool named', k.etat().news.attentes === 1 && /Analyst ratings/.test(k.etat().news.choix[0].why), JSON.stringify(k.etat().news.choix));
}
{
  const { k, sent, rows } = keeperChaine({ bodyCash: 5_000_000n, tickers: true, payees: [PAYTO, toolById('analyst').payTo], analyst402PayTo: '0x' + '66'.repeat(20), analyst: {} });
  for (let i = 0; i < 4; i++) await k.tour();
  const a = rows.find((r) => r.tool === 'analyst');
  t('keeper: a seller whose 402 names ANOTHER payee is refused (logged), never paid; the buy then goes ahead', !!a && a.ok === false && /another payee/.test(a.why)
    && sent.filter((x) => x.includes(XP_SEL.approvePayment.slice(2))).length === 1 && sent.some((x) => !x.includes(XP_SEL.approvePayment.slice(2))), JSON.stringify(rows.map((r) => r.tool + ':' + (r.why || 'ok'))) + ' sent ' + sent.length);
}

/* (M) the macro calendar: event risk, judged at decision time, both directions */
{
  const NOW = 1796150000, H = 3600, iso = (t) => new Date(t * 1000).toISOString().replace('.000Z', '+00:00');
  const cal = macroSignal({ events: [{ event: 'Consumer Price Index', date_utc: iso(NOW + 2 * H), high_impact: true }, { event: 'Minor', date_utc: iso(NOW + H), high_impact: false }] });
  t('macro: the read keeps only the high-impact events, with their time', cal && cal.events.length === 1 && cal.events[0].name === 'Consumer Price Index');
  t('macro: CPI in 2 h -> risk now; 4 h before it -> quiet; 30 min after -> risk; 2 h after -> quiet', macroRisk(cal, NOW).verdict === 'risk'
    && macroRisk(cal, NOW - 2 * H).verdict === 'quiet' && macroRisk(cal, NOW + 2.5 * H).verdict === 'risk' && macroRisk(cal, NOW + 4 * H).verdict === 'quiet');
  t('macro: an unknown shape -> null', macroSignal({ x: 1 }) === null);
  const listed = new Set(['macro']), usable = new Set(['macro']), r = new Map([['macro', { at: NOW - H, signal: cal }]]);
  const up = toolsGate(r, NOW, { bullish: true, listed, usable }), down = toolsGate(r, NOW, { bullish: false, listed, usable });
  t('toolsGate: event risk makes a bet up AND a bet down wait, the release named', up.kind === 'wait' && down.kind === 'wait' && /Consumer Price Index in 120 min/.test(up.why), up.why);
  t('toolsGate: the same read, 5 h later (release past): go', toolsGate(r, NOW + 5 * H, { listed, usable }).kind === 'go');
}

/* v1.7: a birth (11.58 M gas measured on a fork) may use up to 14 M; every other call keeps the 8 M cap */
{
  const { spData } = await import('./spore.js');
  const Fa = '0x' + 'f'.repeat(40), Aa = '0x' + 'a'.repeat(40), Bb = '0x' + 'b'.repeat(40);
  const base = { chainId: 8453, value: 0n, maxFeePerGas: 1000000n };
  const pv = { kind: 'breed', a: Aa, b: Bb, fromA: 1000000n, fromB: 1000000n };
  const g = (gas, prevu, data) => { try { verifierEnvoiSpore({ ...base, gas, to: Fa, data }, { spores: new Set([Aa, Bb]), factory: Fa, chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu }); return null; } catch (e) { return e.message; } };
  const bd = spData.breed(Aa, Bb, 1000000n, 1000000n);
  t('guard: a breed at 13.9 M gas (the v1.7 birth x 1.2) is allowed', g(13_900_000n, pv, bd) === null, g(13_900_000n, pv, bd));
  t('guard: a breed above 14 M is refused', /gas above the cap/.test(String(g(14_000_001n, pv, bd))));
  const gp = (gas) => { try { verifierEnvoiSpore({ ...base, gas, to: Aa, data: spData.pull(0, 1n) }, { spores: new Set([Aa, Bb]), factory: Fa, chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu: { kind: 'pull', body: Aa, i: 0, amount: 1n } }); return null; } catch (e) { return e.message; } };
  t('guard: any other call keeps the 8 M cap: the same valid pull passes at 7.9 M and is refused at 9 M for its gas', gp(7_900_000n) === null && /gas above the cap/.test(String(gp(9_000_000n))), gp(7_900_000n) + ' | ' + gp(9_000_000n));
}

/* contracts v1.7: grownUp(child) — the keeper's decision mirrors SporeFactory.grownUp, and the guard admits it to the factory only */
{
  const { decideGrownUp, spData } = await import('./spore.js');
  const base = { bornAt: 1000n, started: 0n, principal: 3_000_000n, nowS: 1000n, adultPrincipal: 15_000_000n, adultAge: 30n * 86400n };
  t('grownUp: a fresh child (3 USDC, born now): not yet', decideGrownUp(base).kind === 'none');
  t('grownUp: 30 days after birth: yes (by age); 1 s before: no', decideGrownUp({ ...base, nowS: 1000n + 30n * 86400n }).kind === 'grownUp' && decideGrownUp({ ...base, nowS: 1000n + 30n * 86400n - 1n }).kind === 'none');
  t('grownUp: 15 USDC of principal: yes (by principal)', decideGrownUp({ ...base, principal: 15_000_000n }).kind === 'grownUp');
  t('grownUp: already started, not a child of this factory, or unread: never', decideGrownUp({ ...base, started: 1n, principal: 99_000_000n }).kind === 'none'
    && decideGrownUp({ ...base, bornAt: 0n, principal: 99_000_000n }).kind === 'none' && decideGrownUp({ ...base, bornAt: null }).kind === 'none');
  const Fa = '0x' + 'f'.repeat(40), C1 = '0x' + 'c'.repeat(40), X1 = '0x' + '9'.repeat(40);
  const g = (to, data, child) => { try { verifierEnvoiSpore({ chainId: 8453, value: 0n, gas: 5_000_000n, maxFeePerGas: 1000000n, to, data }, { spores: new Set([C1]), factory: Fa, chainId: 8453, bornes: { ...BORNES_DEFAUT, gasMaxParTx: 8000000 }, prevu: { kind: 'grownUp', child } }); return null; } catch (e) { return e.message; } };
  t('guard: grownUp(known child) to the factory: allowed', g(Fa, spData.grownUp(C1), C1) === null, g(Fa, spData.grownUp(C1), C1));
  t('guard: grownUp for an unknown address, to another contract, or with other calldata: refused', g(Fa, spData.grownUp(X1), X1) !== null && g(C1, spData.grownUp(C1), C1) !== null && g(Fa, spData.grownUp(X1), C1) !== null);
}

/* contracts v1.7: a tool the owners never listed but that is a LIVE tool of the tools list (payable_) is bought; a v1.6 purse (no payable_) is unchanged */
{
  const { k, sent, reqs, rows } = keeperChaine({ bodyCash: 5_000_000n, payees: [], toolPayable: [PAYTO] });
  await k.tour(); await k.tour();
  t('v1.7 purse: news not in payee[] but a live tool of the list -> bought before the buy (approval sent, read)', reqs.length === 2 && rows.length === 1 && rows[0].ok
    && sent.some((x) => x.includes(XP_SEL.approvePayment.slice(2))), JSON.stringify(rows) + ' reqs ' + reqs.length);
}
{
  const { k, sent, reqs } = keeperChaine({ bodyCash: 5_000_000n, payees: [], toolPayable: null });
  const r1 = await k.tour();
  t('v1.6 purse (payable_ reverts) with nothing listed: no tool asked, the buy goes ahead', reqs.length === 0 && r1.fait === true && !sent.some((x) => x.includes(XP_SEL.approvePayment.slice(2))));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
if (ko) process.exit(1);
