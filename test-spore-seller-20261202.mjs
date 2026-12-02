/* test-spore-seller-20261202.mjs -- a Spore sells its read (spore-seller.js): a fake facilitator, a fake receipt, and OUR OWN buyer client
 *   (x402-purse-client.js) reading the 402. NE PROUVE PAS: a real settlement on Base (the first real sale will). */
import { creerVendeur, requirements, checkPayment, paidOnChain, readOf, READ_PRICE } from './spore-seller.js';
import { encodeB64Json, decodeB64Json, parsePaymentRequired, chooseBaseUsdcExact, creerJournalBorne, domainSeparator, X402 } from './x402-purse-client.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + JSON.stringify(d ?? null)); } };
const S = '0x' + '5a'.repeat(20), B = '0x' + '11'.repeat(20), NOW = 1796220000000, TX = '0x' + 'ee'.repeat(32), w = (a) => '0x' + a.slice(2).padStart(64, '0');
const sp = { address: S, revealed: true, principal: '2000000', cash: '100000', engaged: '300000', picks: [1], vaults: [{ address: '0x' + 'aa'.repeat(20), priced: true, value: '900000', usdc: '200000' }], temperamentName: 'calm', dna: '0x01' };
const choix = [{ at: 'x', spore: S, symbol: 'GOOGL', use: 'a bet down', decision: 'wait', why: 'News: 3 good (secret title)' }, { at: 'y', spore: B, symbol: 'Z', use: 'u', decision: 'go', why: 'w' }];
const opts = { choix, name: (a) => (a === 'st1' ? 'META' : null), stocks: ['st0', 'st1'], now: NOW };
const c = readOf(sp, opts);
t('the read: what it holds, its own decisions only, no text in brackets, says it is no advice', c.holds[0].symbol === 'META' && c.holds[0].inStockUsdc === 0.7 && c.decisions.length === 1 && !/secret/.test(JSON.stringify(c)) && /not advice/.test(c.note), c);
t('nothing to sell: an egg, a moved, a stopped Spore, or one with no vault', [{ revealed: false }, { movedTo: B }, { principal: '0' }, { vaults: [] }].every((o) => readOf({ ...sp, ...o }, opts) === null));
const rig = (o = {}) => {
  const calls = [], journal = creerJournalBorne({ max: 10 });
  const rec = { status: '0x1', logs: [{ address: X402.usdc, topics: ['0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', w(B), w(o.paidTo || S)], data: '0x' + (3000).toString(16) }] };
  const v = creerVendeur({ now: () => NOW, sleep: async () => {}, journal, spores: () => ({ spores: [sp] }), read: (x) => readOf(x, opts), rpc: async () => (o.noRec ? null : rec),
    fetch: async (u, i) => { const p = new URL(u).pathname; calls.push(p); if (o.down === p) throw new Error('down'); if (o.hold) await o.hold; return { text: async () => JSON.stringify(p === '/verify' ? (o.verify || { isValid: true }) : (o.settle || { success: true, transaction: TX })) }; } });
  return { v, calls, journal };
};
const pay = (o = {}, au = {}) => { const pr = requirements('https://tokenizedblock.space/x402/spore/' + S + '/read', S); return encodeB64Json({ x402Version: 2, accepted: { ...pr.accepts[0], ...o }, payload: { signature: '0x' + '01'.repeat(65), authorization: { from: B, to: S, value: '3000', validAfter: '0', validBefore: String(NOW / 1000 + 100), nonce: '0x' + '77'.repeat(32), ...au } } }); };
{ const { v, calls } = rig(), r = await v.lire(S, null), p = parsePaymentRequired({ status: r.status, headers: r.headers, bodyText: JSON.stringify(r.body) }), ch = chooseBaseUsdcExact(p.pr);
  t('no payment: 402, nothing given, and our own buyer client understands it: 3000 USDC units to the Spore itself', r.status === 402 && !('holds' in r.body) && p.ok && p.source === 'header' && ch.ok && ch.option.amount === '3000' && ch.option.payTo.toLowerCase() === S && calls.length === 0, ch);
  t('its EIP-712 domain is the one of USDC on Base (0x02fa7265…, as the purse client checks it)', domainSeparator(ch.option.extra.name, ch.option.extra.version, X402.chainId, X402.usdc).startsWith('0x02fa7265')); }
{ const { v, calls, journal } = rig(), r = await v.lire(S, pay());
  t('paid: verify, then settle, then the read and the settlement header; logged as verified from the receipt', r.status === 200 && r.body.spore === S && calls.join() === '/verify,/settle' && decodeB64Json(r.headers['PAYMENT-RESPONSE']).transaction === TX && journal.lignes()[0].verified === true);
  t('the list counts it: 1 sale, 0.003 USDC', v.liste().sales.count === 1 && v.liste().sales.usdc === 0.003 && v.liste().spores[0].sold === 1); }
for (const [m, h] of [['less', pay({}, { value: '2999' })], ['a cheaper option', pay({ amount: '1' }, { value: '1' })], ['to somebody else', pay({ payTo: B }, { to: B })], ['another chain', pay({ network: 'eip155:1' })], ['another token', pay({ asset: B })], ['expired', pay({}, { validBefore: String(NOW / 1000) })], ['the Spore itself', pay({}, { from: S })], ['not base64', '%%%'], ['huge', 'A'.repeat(17000)], ['version 1', encodeB64Json({ x402Version: 1 })]]) {
  const { v, calls } = rig(), r = await v.lire(S, h); t('refused before any facilitator call: ' + m, r.status === 402 && calls.length === 0 && !('holds' in r.body), r.status); }
{ const { v, calls, journal } = rig({ verify: { isValid: false, invalidReason: 'insufficient_funds' } }), r = await v.lire(S, pay()); t('verify says no: 402 with why, never settled, nothing given', r.status === 402 && /insufficient_funds/.test(r.body.error) && calls.join() === '/verify' && journal.lignes().length === 0); }
{ const { v } = rig({ settle: { success: false, errorReason: 'nonce_used' } }), r = await v.lire(S, pay()); t('settle fails: nothing given', r.status === 402 && !('holds' in r.body)); }
{ const a = await rig({ down: '/verify' }).v.lire(S, pay()), b = await rig({ down: '/settle' }).v.lire(S, pay()); t('facilitator down at verify: nothing charged is said; at settle: the buyer is told to check first', a.status === 502 && /nothing was charged/.test(a.body.why) && b.status === 502 && /check your USDC/.test(b.body.why)); }
{ const x = rig({ paidTo: B }); await x.v.lire(S, pay()); t('a receipt that paid somebody else is not counted as a sale', x.journal.lignes()[0].verified === false && x.v.liste().sales.count === 0); }
{ let go; const x = rig({ hold: new Promise((o) => { go = o; }) }), a = x.v.lire(S, pay()), b = await x.v.lire(S, pay()); go(); t('the same payment twice at once: the second waits outside (429)', b.status === 429 && (await a).status === 200); }
t('an unknown address: 404', (await rig().v.lire(B, pay())).status === 404 && (await rig().v.lire('../x', null)).status === 404);
t('paidOnChain: a reverted receipt or another amount is no payment', !paidOnChain({ status: '0x0', logs: [] }, { from: B, to: S, value: READ_PRICE }) && checkPayment(null, {}, 0) !== null);
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
