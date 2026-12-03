/* spore-gasdesk.js -- 2026-12-03 (Phil: "each family pays its own gas"): a Spore's purse gives back to the keeper the network fees it already
 *   paid for that Spore (its birth, its trades, its bets), through the gas desk (forge-spore SporeGasDesk.sol: what it receives can only end
 *   at the keeper, as ETH). One desk, one payment in progress, kept in the gas ledger's file so a restart never bills twice:
 *     payGas (the purse allows one exact payment) -> collect (it is taken) -> counted as paid only when the logs of USDC show
 *     that exact transfer for that nonce (a used nonce alone proves nothing: review D3).
 *   Bounds: only what the ledger says is owed (real receipts), at least min, at most max a payment and half of the purse's daily budget.
 *   No key, no signature here: it plans; the Spore keeper checks and sends (verifierEnvoiSpore).
 *   DOES NOT PROVE: that the purse accepts the desk for ever (read on chain each time); a Spore with no cash simply still owes. */
import { selecteur, topic } from './keccak.js';
import { X402, xpData, readPurse, serviceLeft } from './x402-purse-client.js';
const low = (x) => String(x == null ? '' : x).toLowerCase(), ADR = /^0x[0-9a-f]{40}$/, ZERO = /^0x0{40}$/;
const s8 = (s) => '0x' + low(selecteur(s)).replace(/^0x/, '').slice(0, 8);
const a = (x) => low(x).replace(/^0x/, '').padStart(64, '0'), u = (n) => BigInt(n).toString(16).padStart(64, '0');
export const DESK = Object.freeze({ min: 50000n /* 0.05 USDC: under that its own transactions would weigh on it */, least: 20000n /* one payment, when its tools already used part of the day */, max: 100000n, convertAt: 1000000n /* 1 USDC */, validS: 540 });
export const deskSel = Object.freeze({ collect: s8('collect(address,uint256,uint256,bytes32)'), convert: s8('convert()'), KEEPER: s8('KEEPER()'), POOL: s8('POOL()'),
  slot0: s8('slot0()'), rootsOf: s8('rootsOf(address)'), used: s8('authorizationState(address,bytes32)') });
export const deskData = Object.freeze({ collect: (purse, v, vb, nonce) => deskSel.collect + a(purse) + u(v) + u(vb) + low(nonce).replace(/^0x/, ''), convert: () => deskSel.convert });
/** SPORE_GAS_DESK = address, or address@unix seconds: that time is when the tools list opens the desk to every purse; the keeper passes Infinity, because a purse whose owner allowed the desk pays at once. An unreadable value = no desk. */
export const deskFromEnv = (v, nowS = Date.now() / 1000) => { const m = /^(0x[0-9a-f]{40})(?:@([0-9]{10}))?$/.exec(low(v).trim()); return m && !ZERO.test(m[1]) && (!m[2] || nowS >= Number(m[2])) ? m[1] : null; };
export const deskTopic = Object.freeze({ used: low(topic('AuthorizationUsed(address,bytes32)')), transfer: low(topic('Transfer(address,address,uint256)')) });
const word = (h, i = 0) => { const x = low(h).replace(/^0x/, '').slice(i * 64, i * 64 + 64); return /^[0-9a-f]{64}$/.test(x) ? BigInt('0x' + x) : null; };

const addresses = (h) => { const n = word(h, 1); return n === null || n > 64n ? [] : Array.from({ length: Number(n) }, (_, i) => word(h, 2 + i)).filter((x) => x !== null).map((x) => '0x' + x.toString(16).padStart(40, '0')); };
/** wei -> raw USDC at the pool's price (token0 WETH, token1 USDC); null when the price is not read or absurd (under 100 or over 100,000 USDC an ETH) */
export function usdcOf(wei, sqrtP) {
  const s = BigInt(sqrtP || 0n), one = (10n ** 18n * s * s) >> 192n;
  return one < 100000000n || one > 100000000000n ? null : (BigInt(wei) * one) / 10n ** 18n;
}
/** what this purse pays now: 0n = nothing yet. Half of its daily budget stays for its tools; what is already spent today counts. */
export function amountDue({ owedUsdc, perDay, left, balance }) {
  const half = BigInt(perDay) / 2n, used = BigInt(perDay) - BigInt(left);
  let v = BigInt(owedUsdc);
  for (const m of [DESK.max, BigInt(left), BigInt(balance), half > used ? half - used : 0n]) if (m < v) v = m;
  return BigInt(owedUsdc) >= DESK.min && v >= DESK.least ? v : 0n;
}
/** did that payment reach the desk? true / false / null (not read). p.block = a block before the approval was sent; it lives 9 minutes. */
export async function deskPaid({ desk, p, logs, receipt, head }) {
  const t = (x) => '0x' + a(x), fromBlock = '0x' + Number(p.block).toString(16), toBlock = '0x' + Math.max(Number(p.block), Math.min(Number(p.block) + 6000, Number(head))).toString(16);
  const u1 = await logs({ address: X402.usdc, topics: [deskTopic.used, t(p.purse), low(p.nonce)], fromBlock, toBlock });
  if (!Array.isArray(u1) || !u1.length) return null;
  const r = await receipt(u1[0].transactionHash);   /* review K4: one receipt, so a node that is late never looks like a missing transfer */
  if (!r || !Array.isArray(r.logs) || String(r.status) !== '0x1') return null;
  return r.logs.some((l) => low(l.address) === low(X402.usdc) && low(l.topics[0]) === deskTopic.transfer && low(l.topics[1]) === t(p.purse) && low(l.topics[2]) === t(desk) && word(l.data) === BigInt(p.value));
}
/** the next step of the desk, or null. pause = body -> seconds until it is asked again; logs = eth_getLogs; spores = every known body; ledger = spore-gas.js; bodies = this round's reads; call = eth_call (to, data) */
export async function deskStep({ desk, keeper, ledger, bodies, call, logs, receipt, nowS, nonce, block, pause = new Map(), spores = new Set() }) {
  const usdc = X402.usdc, p = ledger.payment();
  if (p) {
    const used = word(await call(usdc, deskSel.used + a(p.purse) + low(p.nonce).replace(/^0x/, '')));
    if (used === null) return null;
    if (used === 1n) {
      const yes = await deskPaid({ desk: p.desk || desk /* review N2: the desk it was allowed for */, p, logs, receipt, head: block }).catch(() => null);   /* a failed read = not read: the one-day rule below still ends it */
      if (yes === null && nowS < Number(p.validBefore) + 86400) return null;   /* not read yet; after a day it counts as paid: never billed twice */
      if (yes === false) pause.set(low(p.body), nowS + 86400); else { ledger.paid(p.body, BigInt(p.wei), true); return null; }   /* counted and closed in ONE write: a crash never counts it twice */
      ledger.payment(null); return null;
    }
    if (nowS > Number(p.validBefore) + 60) { pause.set(low(p.body), nowS + 86400); ledger.payment(null); return null; }   /* never taken: still owed, asked again in a day */
    if (nowS >= Number(p.validBefore) || (p.desk && low(p.desk) !== low(desk))) return null;
    return { kind: 'collect', body: p.body, desk, purse: p.purse, value: BigInt(p.value), validBefore: Number(p.validBefore), nonce: p.nonce };
  }
  const held = word(await call(usdc, xpData.balanceOf(desk))), full = held !== null && held >= DESK.convertAt;
  if (!full && !bodies.some((e) => ledger.owed(e.address) > 0n)) return null;
  if ('0x' + low(await call(desk, deskSel.KEEPER)).slice(-40) !== low(keeper)) return null;   /* not a desk that pays this keeper: nothing is sent */
  if (full) return { kind: 'convert', desk };
  const pool = '0x' + low(await call(desk, deskSel.POOL)).slice(-40), sq = word(await call(pool, deskSel.slot0));
  const list = bodies.map((e) => ({ e, wei: ledger.owed(e.address) })).filter((x) => x.wei > 0n).sort((x, y) => (y.wei > x.wei ? 1 : y.wei < x.wei ? -1 : 0));
  for (const { e, wei } of list) {
    const due = usdcOf(wei, sq);
    if (due === null || due < DESK.min) break;
    if ((pause.get(low(e.address)) || 0) > nowS) continue;
    if (!e.purse || !ADR.test(low(e.purse.address)) || ZERO.test(low(e.purse.address)) || e.braked || e.moved || e.asleep) continue;
    const r = await readPurse({ call, purse: low(e.purse.address), payTo: desk });
    if (!r.payeeListed) continue;
    const roots = addresses(await call(low(e.purse.address), deskSel.rootsOf + a(e.address)));
    if (!roots.length || roots.some((x) => spores.has(x))) continue;   /* review D6: nobody could refuse for it: never billed */
    const left = serviceLeft(r, nowS); let want = amountDue({ owedUsdc: due, perDay: r.perDay, left, balance: due });
    if (want === 0n) continue;
    const v = amountDue({ owedUsdc: due, perDay: r.perDay, left, balance: r.balance });
    if (v === 0n) {   /* its purse is short: it refills it from its cash, keeping at least as much */
      const cap = e.purse.fundCap; if (cap !== undefined && cap !== null && want > BigInt(cap)) want = BigInt(cap);   /* never over what the purse may hold */
      if (want < DESK.least || want <= r.balance) continue;
      if (BigInt(e.cash || 0n) >= want * 2n) return { kind: 'fundPurse', body: low(e.address), amount: want - r.balance };
      continue;
    }
    return { kind: 'payGas', body: low(e.address), desk, purse: low(e.purse.address), value: v, left, validBefore: nowS + DESK.validS, nonce, block, wei: (wei * v) / due };
  }
  return null;
}
