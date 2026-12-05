/* spore-lend.js -- 2026-12-05. Spore v1.11: the purse lends idle USDC to ONE savings vault (forge-spore v111-lend, SECURITY-REVIEW-V111).
 *   Pure: no network, no key. The keeper (spore-keeper.js, a v1.11 factory only) reads the facts and sends at most ONE call a round.
 *
 *   1. A BRAKED Spore whose purse still holds vault shares (the vault let out less than lent when its owners braked): unlend(max) as soon as
 *      the vault lets anything out. The USDC stays IN THE PURSE: the owners' next "withdraw all" carries it home (purse.sweep -> body ->
 *      owners). Never toBody on a braked Spore: 1 USDC in a braked body is what the revive rule wakes it on.
 *   2. Only with the lending rule switched on (SPORE_LEND=on), an awake ADULT Spore:
 *      a. its body cash fell under what it keeps for its next prediction and bet: toBody what its purse holds spare, else unlend that much;
 *      b. else, at most once a UTC day, lend: what its purse holds spare (>= MIN_LEND), else fundPurse its body's spare cash first.
 *   Nothing is lent under MIN_LEND: at ~2.8 %/yr (fork measure, 05/12) 5 USDC earns ~0.14 USDC a year, a smaller loan earns less than its gas.
 *   DOES NOT DECIDE: the vault's risk (the owners' lendCap, 0 = off, disclosed before hatch). */
import { selecteur } from './keccak.js';

export const MIN_LEND = 5_000_000n;          /* 5 USDC */
export const LEND_BODY_BUFFER = 1_000_000n;  /* the body keeps 1 USDC over its prediction + bet reserve before anything is lent */
export const PURSE_GAS_KEEP = 200_000n;      /* the purse keeps 0.20 USDC for its network fees, on top of today's family budget */
export const UINT_MAX = (1n << 256n) - 1n;

const SIG = { lend: 'lend(uint256)', unlend: 'unlend(uint256)', toBody: 'toBody(uint256)', lendLimit: 'lendLimit()', SAVINGS: 'SAVINGS()', maxRedeem: 'maxRedeem(address)' };
export const LEND_SEL = Object.freeze(Object.fromEntries(Object.entries(SIG).map(([k, s]) => [k, selecteur(s).toLowerCase()])));
const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const a = (x) => String(x).toLowerCase().replace(/^0x/, '').padStart(64, '0');
export const lendData = Object.freeze({
  lend: (amt) => LEND_SEL.lend + u(amt), unlend: (amt) => LEND_SEL.unlend + u(amt), toBody: (amt) => LEND_SEL.toBody + u(amt),
  maxRedeem: (owner) => LEND_SEL.maxRedeem + a(owner),
});

const big = (x) => (x === null || x === undefined ? null : BigInt(x));
const minB = (x, y) => (x < y ? x : y);
const isZero = (x) => !x || /^0x0{40}$/i.test(String(x));

/** what the purse may hand over without touching today's family budget or its fee money */
export function purseSpare(purse, budgetLeft = 0n) {
  if (!purse || !purse.address) return 0n;
  const s = BigInt(purse.balance || 0n) - BigInt(budgetLeft || 0n) - PURSE_GAS_KEEP;
  return s > 0n ? s : 0n;
}

/**
 * @param e      the body as the keeper read it (cash, asleep, braked, stage, keeper, dna, purse { address, balance, fundCap, lent, lendLimit, maxRedeem })
 * @param o.rule the lending rule is on (SPORE_LEND=on); off = only the braked case (1) acts
 * @param o.keep what the body keeps in cash (spore.js planGiftKeep: next prediction + next bet)
 * @param o.budgetLeft today's family budget left in its purse
 * @param o.done { lend, unlend } the UTC day of its last lend / unlend (this keeper's memory)
 * @returns { kind: 'none' | 'unlend' | 'toBody' | 'lend' | 'fundPurse', amount, why }
 */
export function decideLend(e, { rule = false, keep = 0n, budgetLeft = 0n, nowS = null, done = null } = {}) {
  const none = (why) => ({ kind: 'none', why });
  const p = e && e.purse;
  if (!p || !p.address || isZero(p.address)) return none('no purse');
  const lent = big(p.lent);
  if (lent === null) return none('what it lent is not read');
  if (e.braked === true) {
    const mr = big(p.maxRedeem);
    if (lent > 0n && mr !== null && mr > 0n) return { kind: 'unlend', amount: UINT_MAX, why: 'braked: what the vault lets out of its ' + lent + ' lent comes back to its purse (its owners collect it with withdraw all)' };
    return none(lent > 0n ? 'braked: the vault lets nothing out yet' : 'braked');
  }
  if (!rule) return none('lending rule off');
  if (e.asleep || isZero(e.keeper) || BigInt(e.dna || 0n) === 0n || (e.stage && e.stage !== 'adult')) return none('not an awake adult');
  if (nowS === null || nowS === undefined) return none('no time');
  const today = Math.floor(Number(nowS) / 86400), d = done || {};
  const cash = BigInt(e.cash || 0n), kp = BigInt(keep || 0n), spare = purseSpare(p, budgetLeft);
  /* a. cash it needs: its purse's spare first (no vault call), then the vault, once a day */
  if (cash < kp) {
    const need = kp - cash;
    if (spare > 0n) return { kind: 'toBody', amount: minB(spare, need), why: 'its cash (' + cash + ') is under its reserve (' + kp + '): back from its purse' };
    if (lent > 0n && d.unlend !== today) return { kind: 'unlend', amount: minB(lent, need), why: 'its cash (' + cash + ') is under its reserve (' + kp + '): back from savings' };
    return none('cash under its reserve, nothing to bring back today');
  }
  /* b. lend, once a day */
  if (d.lend === today) return none('lent today already');
  const limit = big(p.lendLimit);
  if (limit === null) return none('its lend limit is not read');
  const room = limit > lent ? limit - lent : 0n;
  if (room < MIN_LEND) return none('its lend limit is reached (' + lent + ' of ' + limit + ')');
  if (spare >= MIN_LEND) return { kind: 'lend', amount: minB(spare, room), why: 'idle USDC in its purse: lent to savings' };
  const excess = cash - kp - LEND_BODY_BUFFER;
  if (excess < MIN_LEND) return none('under ' + MIN_LEND + ' idle: not worth its gas');
  const capRoom = p.fundCap === null || p.fundCap === undefined ? 0n : BigInt(p.fundCap) - BigInt(p.balance || 0n);
  const amt = minB(minB(excess, room), capRoom > 0n ? capRoom : 0n);
  if (amt < MIN_LEND) return none('its purse cannot take ' + MIN_LEND + ' today');
  return { kind: 'fundPurse', amount: amt, why: 'idle USDC in its body: into its purse, to lend next round' };
}
