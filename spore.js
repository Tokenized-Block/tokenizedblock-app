/* spore.js -- 2026-11-29. The living block's body (contract D:\tmp\forge-spore, Spore.sol, NOT DEPLOYED): selectors, calldata, readers'
 *   decoders and the BODY BRAIN. Pure: no network, no key. The keeper (spore-keeper.js) and the page import it.
 * The brain never decides a stock trade: each stock vault (AgentVault R7) is traded by keeper-agentvault.js with the existing brain, at the
 *   vault's own cadence. The body brain decides ONE body action per round, in this order (the first that applies):
 *     reveal -> grow -> sleep / wake (hibernation) -> breed -> rebalance idle USDC between the body's own vaults -> nothing.
 *   Deterministic: the same chain state gives the same action, so anyone can replay it. Its inputs are the chain and the Spore's
 *   constitution (block.txt) settings, whose hash the body stores. */
import { selecteur, topic } from './keccak.js';

const SIGS = Object.freeze({
  reveal: 'reveal()', grow: 'grow()', feed: 'feed(uint256,uint256)', pull: 'pull(uint256,uint256)', sleep: 'sleep()', wake: 'wake()',
  note: 'note(bytes32,bytes32)', withdrawAll: 'withdrawAll()', reclaim: 'reclaim(address)', pairAt: 'pairAt(uint256)', allowance: 'allowance(address,address)', approve: 'approve(address,uint256)', breed: 'breed(address,address,uint256,uint256)', hatch: 'hatch()',
  /* reads */
  dna: 'dna()', commitBlock: 'commitBlock()', temperament: 'temperament()', picks: 'picks()', grownCount: 'grownCount()', vaultCount: 'vaultCount()',
  vaults: 'vaults(uint256)', principal: 'principal()', asleep: 'asleep()', keeper: 'keeper()', breedLeft: 'breedLeft()', breedMaxUsdc: 'breedMaxUsdc()',
  owners: 'owners(uint256)', weightsBps: 'weightsBps(uint256)', constitution: 'constitution()', PRICE: 'PRICE()', FEE: 'FEE()', KEEPER: 'KEEPER()', USDC: 'USDC()', R7: 'R7()', DEV: 'DEV()',
  sporeCount: 'sporeCount()', spores: 'spores(uint256)', state: 'state()', balanceOf: 'balanceOf(address)',
});
export const SP_SEL = Object.freeze(Object.fromEntries(Object.entries(SIGS).map(([k, s]) => [k, selecteur(s).toLowerCase()])));
export const SP_TOPIC = Object.freeze({
  Hatched: topic('Hatched(address,address,uint256)').toLowerCase(),
  Bred: topic('Bred(address,address,address,uint256,uint256)').toLowerCase(),
});

const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const a = (x) => String(x).toLowerCase().replace(/^0x/, '').padStart(64, '0');
export const spData = Object.freeze({
  reveal: () => SP_SEL.reveal, grow: () => SP_SEL.grow, sleep: () => SP_SEL.sleep, wake: () => SP_SEL.wake, hatch: () => SP_SEL.hatch,
  feed: (i, amt) => SP_SEL.feed + u(i) + u(amt), pull: (i, amt) => SP_SEL.pull + u(i) + u(amt),
  note: (kind, h) => SP_SEL.note + String(kind).replace(/^0x/, '').padStart(64, '0') + String(h).replace(/^0x/, '').padStart(64, '0'),
  breed: (pa, pb, fa, fb) => SP_SEL.breed + a(pa) + a(pb) + u(fa) + u(fb),
  withdrawAll: () => SP_SEL.withdrawAll, reclaim: (child) => SP_SEL.reclaim + a(child), pairAt: (i) => SP_SEL.pairAt + u(i),
  allowance: (o, s2) => SP_SEL.allowance + a(o) + a(s2), approve: (s2, amt) => SP_SEL.approve + a(s2) + u(amt),
});
export const spRead = Object.freeze({ ...Object.fromEntries(['dna', 'commitBlock', 'temperament', 'picks', 'grownCount', 'vaultCount', 'principal', 'asleep',
  'keeper', 'breedLeft', 'breedMaxUsdc', 'constitution', 'PRICE', 'FEE', 'KEEPER', 'sporeCount', 'state'].map((k) => [k, () => SP_SEL[k]])),
  vaults: (i) => SP_SEL.vaults + u(i), owners: (i) => SP_SEL.owners + u(i), weightsBps: (i) => SP_SEL.weightsBps + u(i), spores: (i) => SP_SEL.spores + u(i),
  balanceOf: (w) => SP_SEL.balanceOf + a(w) });

export const TEMPERAMENTS = Object.freeze(['calm', 'balanced', 'nervous']);
/* 2026-11-29 (Phil: "the 13.50 USDC buys tokenized stocks"): each vault of a Spore runs the HOLD rule (agent-vault.js holdFromInput: buy its
 *   stock, hold, sell at the rule), sized by temperament and inside STRATEGY_BOUNDS (both <= 9.5 %, the sell-loss >= 3 points under the
 *   vault's 20 % stop). After a sale the body's brain moves that idle USDC to another vault, which buys: the basket rotates by itself. */
export const HOLD_RULES = Object.freeze([{ sellLossPct: 8, takeProfitPct: 9 }, { sellLossPct: 6, takeProfitPct: 7 }, { sellLossPct: 4, takeProfitPct: 5 }]);
export function sporeHoldRule(temperament) { const r = HOLD_RULES[Number(temperament)] || HOLD_RULES[1]; return { strategy: 'hold', sellLossPct: r.sellLossPct, takeProfitPct: r.takeProfitPct, at: null, message: 'spore default', signature: null }; }
/** how far a vault may drift from its weight before the body moves idle USDC, by temperament (share of the basket, in bps) */
export const DRIFT_BPS = Object.freeze([1500, 1000, 500]);
export const SLEEP_BPS = 6000;      /* the body falls asleep when its value is under 60 % of what was put in */
export const WAKE_BPS = 7000;       /* and wakes once back at 70 % (a top-up raises the value at once) */
export const BREED_HEALTH_BPS = 10500; /* a Spore breeds only when worth at least 105 % of what was put in */
export const MIN_MOVE = 1000000n;   /* 1 USDC: R7's minimum trade; below it nothing is moved */
export const MIN_GIFT = 1000000n;
export const STOCK_DUST = 1000000n; /* AgentVault Limits.STOCK_DUST */

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();

/** the body's value: its cash + each vault's value at the vault's own (lowest) price; null when a vault holding stock is not priced */
export function bodyValue(body) {
  let v = BigInt(body.cash || 0n);
  for (const x of body.vaults || []) {
    if (!x.priced && BigInt(x.stockBalance || 0n) > 0n) return null;
    v += x.priced ? BigInt(x.valueAtTwap) : BigInt(x.usdcBalance || 0n);
  }
  return v;
}

/** the BODY BRAIN: one action for one Spore, or { kind: 'none', why }. `body` = the chain reads; `nowBlock` = the head block number.
 *  Never a stock trade (the vaults trade on their own). Every action it returns is one the contract allows the keeper. */
export function decideBody(body, nowBlock) {
  if (!body || !ADR.test(low(body.address))) return { kind: 'none', why: 'not read' };
  if (BigInt(body.dna || 0n) === 0n) {
    return Number(nowBlock) > Number(body.commitBlock) ? { kind: 'reveal', why: 'its DNA block is past: reveal' } : { kind: 'none', why: 'waiting for its DNA block' };
  }
  if (Number(body.grownCount) < Number(body.pickCount)) return { kind: 'grow', why: 'growing vault ' + (Number(body.grownCount) + 1) + ' of ' + body.pickCount };
  const value = bodyValue(body), principal = BigInt(body.principal || 0n);
  if (value === null) return { kind: 'none', why: 'a vault is not priced right now' };
  if (principal > 0n) {
    if (!body.asleep && value * 10000n < principal * BigInt(SLEEP_BPS)) return { kind: 'sleep', why: 'worth under 60 % of what was put in: hibernating' };
    if (body.asleep && value * 10000n >= principal * BigInt(WAKE_BPS)) return { kind: 'wake', why: 'back above 70 %: waking up' };
  }
  if (body.asleep) return { kind: 'none', why: 'asleep' };
  /* every vault traded since it grew and is back to USDC (its hold rule sold): the Spore rests one round, then wakes (wake() restarts each
   *   vault, a new Start, so the hold rule buys again): it re-enters the market by itself */
  const vsAll = body.vaults || [];
  if (vsAll.length && vsAll.every((x) => BigInt(x.tradeCount || 0n) > 0n && BigInt(x.stockBalance || 0n) < STOCK_DUST && BigInt(x.usdcBalance || 0n) >= MIN_MOVE))
    return { kind: 'sleep', why: 'every vault sold out: resting, then re-entering' };
  const vs = body.vaults || [];
  if (!vs.length) return { kind: 'none', why: 'no vault grew' };
  /* rebalance idle USDC toward the weights: the most overweight vault gives its idle USDC, the most underweight one receives */
  const total = value;
  if (total <= 0n) return { kind: 'none', why: 'empty' };
  const drift = BigInt(DRIFT_BPS[Number(body.temperament)] ?? 1000);
  let over = null, under = null;
  vs.forEach((x, i) => {
    const w = BigInt(body.weightsBps[i] ?? 0);
    const share = (BigInt(x.priced ? x.valueAtTwap : x.usdcBalance || 0n) * 10000n) / total;
    const d = share - w;
    if (d > drift && BigInt(x.usdcBalance || 0n) >= MIN_MOVE && (!over || d > over.d)) over = { i, d, idle: BigInt(x.usdcBalance) };
    /* a STOPPED vault (status 3: loss stop) is refilled only by an owner (Spore.sol feed, review 2 #3): never a target here */
    if (-d > drift && Number(x.status) !== 3 && (!under || -d > under.d)) under = { i, d: -d };
  });
  const cash = BigInt(body.cash || 0n);
  const reserve = Number(body.breedLeft) > 0 ? BigInt(body.breedMaxUsdc || 0n) : 0n;
  if (under && cash - reserve >= MIN_MOVE) {
    const want = (under.d * total) / 10000n, give = cash - reserve < want ? cash - reserve : want;
    if (give >= MIN_MOVE) return { kind: 'feed', i: under.i, amount: give, why: 'feeding vault ' + under.i + ' (under its weight)' };
  }
  if (over && under) {
    const want = (over.d * total) / 10000n, take = over.idle < want ? over.idle : want;
    if (take >= MIN_MOVE) return { kind: 'pull', i: over.i, amount: take, why: 'taking idle USDC from vault ' + over.i + ' (over its weight)' };
  }
  return { kind: 'none', why: 'balanced' };
}

/** the BLOCKS choose their partner (not a human): among healthy Spores with a breeding left and free cash, the one whose basket overlaps the
 *  least with this one (a different sector / temperament mixes the DNA). Deterministic: ties go to the lower address. */
export function choosePartner(me, others) {
  const healthy = (b) => { const v = bodyValue(b); return v !== null && BigInt(b.principal || 0n) > 0n && v * 10000n >= BigInt(b.principal) * BigInt(BREED_HEALTH_BPS); };
  const gift = (b) => { const c = BigInt(b.cash || 0n), m = BigInt(b.breedMaxUsdc || 0n); return c < m ? c : m; };
  if (!me || me.asleep || Number(me.breedLeft) <= 0 || !healthy(me) || gift(me) < MIN_GIFT) return null;
  const mine = new Set((me.picks || []).map(Number));
  let best = null;
  for (const o of others || []) {
    if (!o || low(o.address) === low(me.address) || o.asleep || Number(o.breedLeft) <= 0 || !healthy(o) || gift(o) < MIN_GIFT) continue;
    const overlap = (o.picks || []).map(Number).filter((p) => mine.has(p)).length;
    const score = overlap * 10 + (Number(o.temperament) === Number(me.temperament) ? 1 : 0);
    if (!best || score < best.score || (score === best.score && low(o.address) < low(best.o.address))) best = { o, score };
  }
  return best ? { partner: best.o.address, fromMe: gift(me), fromPartner: gift(best.o), why: 'least shared stocks (' + best.score + ')' } : null;
}

/** the voice of a Spore in the feed: a short line from an event, in the tone of its temperament */
export function voice(temperament, kind, detail = '') {
  const t = Number(temperament);
  const lines = {
    reveal: ['I am awake. Quietly.', 'Here I am.', 'Born. Let us move!'],
    grow: ['A new limb, slowly: ' + detail + '.', 'I grow ' + detail + '.', 'New limb: ' + detail + ', fast!'],
    sleep: ['Too cold. I will sleep.', 'I am resting until things improve.', 'Hibernating. Wake me with food.'],
    wake: ['I wake, carefully.', 'Back on my feet.', 'Awake again!'],
    breed: ['A child, with ' + detail + '.', 'We made a child: ' + detail + '.', 'New blood with ' + detail + '!'],
    feed: ['Feeding ' + detail + ', gently.', 'Feeding ' + detail + '.', 'More for ' + detail + '!'],
    pull: ['Taking back from ' + detail + '.', 'Rebalancing away from ' + detail + '.', 'Pulling out of ' + detail + '.'],
  };
  const l = lines[kind];
  return l ? l[t] ?? l[1] : '';
}
