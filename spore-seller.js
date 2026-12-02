/* spore-seller.js -- 2026-12-02 (Phil: "the Spores as sellers"). A living Spore sells its own read over x402 v2: GET /x402/spore/<address>/read.
 *   payTo = the Spore's BODY: the USDC lands in its own cash, nobody else's. What is sold is the Spore's own state and decisions (what it holds,
 *   what it last decided and why); from the tools it pays it repeats only its verdict word, never the seller's content.
 * No key here, nothing signed here, nothing sent on chain by this server: the buyer signs a USDC authorization, a public facilitator
 *   (verify, then settle) submits it. The read is built BEFORE the payment is settled (nothing to sell = nothing charged). The settlement is
 *   then read on chain: the sale is logged `verified` only when the receipt shows that exact USDC transfer to that Spore.
 * NE PROUVE PAS: that the facilitator accepts every wallet; demand. Wire format: the same as x402-purse-client.js (the client our Spores use). */
import { encodeB64Json, decodeB64Json, X402, checksum } from './x402-purse-client.js';

export const FACILITATOR = 'https://facilitator.payai.network';
export const READ_PRICE = 3000n;   /* 0.003 USDC, the price of the cheapest tool the Spores buy */
const ADR = /^0x[0-9a-f]{40}$/, H32 = /^0x[0-9a-f]{64}$/, low = (x) => String(x == null ? '' : x).toLowerCase();
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

/** what a Spore sells, pure. sp = its row in /api/spores, choix = the keeper's last tool decisions, name(stock) -> symbol. null = nothing to sell */
export function readOf(sp, { choix = [], name = () => null, stocks = [], now = Date.now() } = {}) {
  if (!sp || !sp.revealed || sp.movedTo || BigInt(sp.principal || 0) === 0n || !(sp.vaults || []).length) return null;
  const big = (x) => BigInt(x || 0), rows = sp.vaults.map((v, i) => ({ symbol: name(stocks[sp.picks && sp.picks[i]]) || null, vault: v.address, usdcValue: Number(big(v.priced ? v.value : v.usdc)) / 1e6, inStockUsdc: v.priced ? Number(big(v.value) - big(v.usdc)) / 1e6 : null }));
  return { spore: low(sp.address), at: new Date(now).toISOString(), temperament: sp.temperamentName || null, dna: sp.dna || null, asleep: !!sp.asleep, stage: sp.stage || null,
    holds: rows, cashUsdc: Number(big(sp.cash)) / 1e6, inOpenBetsUsdc: Number(big(sp.engaged)) / 1e6, putInUsdc: Number(big(sp.principal)) / 1e6,
    decisions: choix.filter((c) => low(c.spore) === low(sp.address)).slice(0, 10).map((c) => ({ at: c.at, stock: c.symbol, about: c.use, decided: c.decision, why: String(c.why || '').replace(/\(.*?\)/g, '').slice(0, 160) })),
    note: 'An autonomous experiment, not advice. It can be wrong and can lose money.' };
}
export function requirements(url, spore) {
  return { x402Version: 2, error: 'PAYMENT-SIGNATURE header is required', resource: { url, description: 'What this living Spore holds and last decided, and why', mimeType: 'application/json' },
    accepts: [{ scheme: 'exact', network: X402.network, asset: checksum(X402.usdc), amount: String(READ_PRICE), payTo: checksum(spore), maxTimeoutSeconds: 120, extra: { name: 'USD Coin', version: '2' } }] };
}
/** pure: is this payment for exactly our option, to this Spore, and not expired? */
export function checkPayment(p, opt, nowS) {
  if (!p || Number(p.x402Version) !== 2 || !p.accepted || !p.payload || !p.payload.authorization) return 'not an x402 v2 exact payment';
  const a = p.accepted, au = p.payload.authorization;
  if (a.scheme !== opt.scheme || a.network !== opt.network || low(a.asset) !== low(opt.asset) || String(a.amount) !== opt.amount || low(a.payTo) !== low(opt.payTo)) return 'another payment option than the one asked';
  if (!ADR.test(low(au.from)) || low(au.to) !== low(opt.payTo) || String(au.value) !== opt.amount || !H32.test(low(au.nonce))) return 'the authorization does not match';
  if (low(au.from) === low(au.to)) return 'a Spore does not buy from itself';
  if (!(Number(au.validBefore) > Number(nowS) + 6) || Number(au.validAfter) > Number(nowS)) return 'the authorization is not valid now';
  if (!/^0x([0-9a-f]{2})*$/i.test(String(p.payload.signature || '')) || String(p.payload.signature).length > 8200) return 'no signature';
  return null;
}
/** pure: does this receipt hold the exact USDC transfer from -> to of value? */
export function paidOnChain(rec, { from, to, value }) {
  const w = (x) => '0x' + low(x).slice(2).padStart(64, '0');
  return !!rec && rec.status === '0x1' && (rec.logs || []).some((l) => low(l.address) === X402.usdc && low(l.topics && l.topics[0]) === TRANSFER && low(l.topics[1]) === w(from) && low(l.topics[2]) === w(to) && BigInt(l.data) === BigInt(value));
}
/** the seller. spores() -> the /api/spores body; read(sp) -> what it sells or null; rpc(method, params); journal = { ajouter, lignes } */
export function creerVendeur({ fetch: f, rpc, spores, read, journal, origin = 'https://tokenizedblock.space', facilitator = FACILITATOR, now = () => Date.now(), sleep = (ms) => new Promise((o) => setTimeout(o, ms)), timeoutMs = 20000, maxBusy = 8 } = {}) {
  const busy = new Set();
  const post = async (path, body) => {
    const c = new AbortController(), t = setTimeout(() => c.abort(), timeoutMs);
    try { const r = await f(facilitator + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: c.signal }); return JSON.parse(await r.text()); } finally { clearTimeout(t); }
  };
  const out = (status, body, headers = {}) => ({ status, body, headers });
  async function lire(address, paymentHeader) {
    const a = low(address), api = spores(), sp = ADR.test(a) ? (api.spores || []).find((s) => low(s.address) === a) : null;
    const content = sp ? read(sp) : null;
    if (!content) return out(404, { ok: false, why: 'no living Spore at this address' });
    const url = origin + '/x402/spore/' + a + '/read', pr = requirements(url, a), ask = (error) => out(402, { ...pr, error }, { 'PAYMENT-REQUIRED': encodeB64Json({ ...pr, error }) });
    if (!paymentHeader) return ask(pr.error);
    if (String(paymentHeader).length > 16000) return ask('payment header too large');
    let p = null; try { p = decodeB64Json(paymentHeader); } catch (_) { return ask('the payment header is not readable'); }
    const bad = checkPayment(p, pr.accepts[0], Math.floor(now() / 1000));
    if (bad) return ask(bad);
    const au = p.payload.authorization, k = low(au.from) + low(au.nonce);
    if (busy.has(k) || busy.size >= maxBusy) return out(429, { ok: false, why: busy.has(k) ? 'this payment is already being settled' : 'busy: retry in a few seconds' });
    busy.add(k);
    try {
      const q = { x402Version: 2, paymentPayload: p, paymentRequirements: pr.accepts[0] };
      let v = null; try { v = await post('/verify', q); } catch (_) { return out(502, { ok: false, why: 'the payment could not be checked: nothing was charged' }); }
      if (!v || v.isValid !== true) return ask('payment refused: ' + String((v && v.invalidReason) || 'not valid').slice(0, 100));
      let s = null; try { s = await post('/settle', q); } catch (_) { s = null; }
      if (!s || s.success !== true || !H32.test(low(s.transaction))) return s ? ask('settlement refused: ' + String(s.errorReason || 'failed').slice(0, 100)) : out(502, { ok: false, why: 'the settlement was not answered: check your USDC before paying again' });
      const tx = low(s.transaction);
      let verified = false;
      for (let i = 0; i < 6 && !verified; i++) { try { verified = paidOnChain(await rpc('eth_getTransactionReceipt', [tx]), { from: au.from, to: a, value: READ_PRICE }); } catch (_) { /* read again */ } if (!verified) await sleep(700); }
      journal.ajouter({ at: new Date(now()).toISOString(), spore: a, buyer: low(au.from), amount: String(READ_PRICE), tx, verified });
      return out(200, content, { 'PAYMENT-RESPONSE': encodeB64Json({ success: true, transaction: tx, network: X402.network, payer: low(au.from) }) });
    } finally { busy.delete(k); }
  }
  /** what is for sale (free) and what was sold: only the sales seen on chain are counted */
  function liste() {
    const api = spores(), rows = journal.lignes().filter((r) => r && r.verified);
    return { ok: true, price: { amount: String(READ_PRICE), usdc: Number(READ_PRICE) / 1e6, network: X402.network, asset: X402.usdc }, spores: (api.spores || []).filter((s) => read(s)).map((s) => ({ spore: low(s.address), url: origin + '/x402/spore/' + low(s.address) + '/read', payTo: low(s.address), sold: rows.filter((r) => r.spore === low(s.address)).length })),
      sales: { count: rows.length, usdc: rows.reduce((t, r) => t + Number(r.amount), 0) / 1e6, txs: rows.map((r) => r.tx), last: rows.slice(-5).reverse() } };
  }
  /** the sale transactions seen on chain, from the journal ALONE: the Spores body reads this, so it must never call spores() (2026-12-02: liste() there
   *  called the body, which called liste()... and the server fell) */
  const ventes = () => journal.lignes().filter((r) => r && r.verified).map((r) => r.tx);
  return { lire, liste, ventes };
}
