/* spore-gas.js -- who may use the keeper's gas, and how much (2026-12-03, Phil: "I thought of my tests, not of all the Spores to come").
 *   One ledger for EVERY Spore keeper (v1.5 to v1.9) on the one gas-only key. No key, no signature, no RPC here: pure accounting.
 *   - 'must': sell, close, claim, late money, sleep, reveal. Never held back by its family's caps, only by mustDay.
 *   - 'birth': grow, breed, the first purse. At most birthDay a family a UTC day.
 *   - 'life': everything else. Each Spore has a gas allowance that fills with time: rateBps of its value a day (at least floorUsdc), kept up
 *     to keepDays. So a small Spore acts less often. And at most lifeDay a family a UTC day.
 *   - everything counts in totalDay; life and births stop when the keeper's wallet is under lowWei.
 *   Costs are the real ones (receipt: L2 + L1 fee), estimated at the send, corrected at the receipt. A 'must' can make an allowance negative:
 *   the Spore then waits longer before its next life action.
 *   With a gas desk (spore-gasdesk.js), `bill: true` on a cost also writes it as owed by that Spore (at most owedMax), until its purse paid it.
 *   2026-12-03 (Phil: "each family feeds its own keeper, I can't fill it for everybody"): nobody lives on the platform's gas.
 *   - a Spore whose purse pays (bill) is advanced at most owedMax; then its life and births wait until its purse has paid.
 *   - a family that does not pay has ONE starter credit, for ever (starter: a whole birth was 0.000144 ETH, read 2026-12-03), and every such
 *     family together starterDay a day. After that it waits, except its first purse (how it starts to pay) and mustFam a day of 'must'.
 *   2026-12-03, the FAMILY GAS ACCOUNT (family-gas.js, forge-spore FamilyGas.sol): each person may hold their own ETH reserve for their Spores and
 *   their agents. What no purse pays goes there first (equal shares between the family's people who have some), then on the starter credit.
 *   Agents with no Spore follow the same rule: starter credit, then their person's reserve. A sale, a stop or a claim of theirs is never held.
 *   totalDay counts what the keeper advanced today and was not given back yet, so families that pay never use up each other's day.
 *   DOES NOT PROVE: that two families are two people (a wallet is free to make): totalDay and lowWei are the last bounds. */
const low = (x) => String(x == null ? '' : x).toLowerCase();
const ADR = /^0x[0-9a-f]{40}$/;
export const GAS_RULES = Object.freeze({
  weiPerUsdcUnit: 600000000n,          /* 1 raw USDC unit (1e-6) in wei, at about 1,650 USD an ETH (read 2026-12-03). A pacing figure, not a price feed */
  rateBps: 10n, floorUsdc: 10000n,     /* 0.1 % of its value a day, at least 0.01 USDC worth */
  keepDays: 7n,
  lifeDay: 150000000000000n,           /* 0.00015 ETH a family a day */
  birthDay: 1000000000000000n,         /* 0.001 ETH a family a day */
  owedMax: 600000000000000n,           /* 0.0006 ETH: what one Spore can owe at most */
  starter: 300000000000000n,           /* 0.0003 ETH a family, once: its hatch, its vaults, its first days */
  starterDay: 1200000000000000n,       /* 0.0012 ETH a day (0.0006 before game830): every starter credit together */
  mustFam: 60000000000000n,            /* 0.00006 ETH a family a day of 'must' once it has no credit left */
  totalDay: 3000000000000000n,         /* 0.003 ETH a day, every Spore together */
  mustDay: 5000000000000000n,          /* 0.005 ETH: the last bound of the 'must' actions */
  lowWei: 800000000000000n });         /* 0.0008 ETH left: only 'must' */
/* game831 (Phil, 2026-12-03: "users add it themselves, I give no gifts"): LIVE, no starter credit. A new family's Spores move once its
 * person adds gas or its purse pays; only its 'must' (reveal, sell, claim: mustFam a day) and its first purse stay on the keeper. */
export const LIVE_RULES = Object.freeze({ starter: 0n, starterDay: 0n });
/* 2026-12-05 (Phil: "one sleeps since yesterday, is that normal?"): wake was 'life', so a Spore back above its wake line stayed asleep for
 *   days (0xfa1b at 93 % of what was put in, its wakeAt 74.7 %, held until 07/12 by its allowance that its sells had emptied). Asleep it
 *   trades nothing and bets nothing: waking is the counterpart of sleep, one small call, already bounded by its wake line and its patience. */
const MUST = new Set(['payGas', 'collect', 'convert', 'reveal', 'sleep', 'wake', 'claim', 'forwardLate', 'soloBuy', 'soloSell', 'soloClose', 'flush']);
const BIRTH = new Set(['grow', 'breed', 'grownUp']);
const PAYS = new Set(['payGas', 'collect', 'convert']);   /* these bring the gas back: never held by a credit */
export function gasClass(kind, quoi = '') {
  if (MUST.has(kind)) return 'must';
  return BIRTH.has(kind) || (kind === 'fundPurse' && /^make purse /.test(String(quoi))) ? 'birth' : 'life';
}
/** the people behind a Spore, as one key: its owners, looking through owners that are Spores (byBody: address -> { owners }) */
export function familyOf(body, byBody) {
  const out = new Set(), seen = new Set();
  const go = (a, d) => {
    const x = low(a);
    if (!ADR.test(x) || seen.has(x)) return;
    seen.add(x);
    const o = d < 4 && byBody.get(x) ? (byBody.get(x).owners || []).map(low).filter((y) => ADR.test(y)) : [];
    if (o.length) o.forEach((y) => go(y, d + 1)); else out.add(x);
  };
  go(body, 0);
  return [...out].sort().join('+');
}
/** what a Spore's allowance gains a day, in wei */
export const gasPerDay = (valueUsdc, R = GAS_RULES) => {
  const v = BigInt(valueUsdc || 0n) * R.rateBps / 10000n;
  return (v > R.floorUsdc ? v : R.floorUsdc) * R.weiPerUsdcUnit;
};

export function createSporeGas({ read = () => null, write = () => {}, now = () => Date.now(), rules = {}, tank = () => 0n /* person -> wei the keeper may take from their reserve now */ } = {}) {
  const R = { ...GAS_RULES, ...rules };
  let day = null, total = 0n;
  const owe = new Map(), free = new Map(), mustUse = new Map(), tankOwe = new Map(), routes = new Map(); let pay = null, tankPay = null, freeDay = 0n;
  const life = new Map(), birth = new Map(), jars = new Map(), waits = new Map();
  try {
    const s = read();
    if (s && Number.isInteger(s.day)) {
      day = s.day; total = BigInt(s.total || 0); freeDay = BigInt(s.freeDay || 0);
      for (const [m, o] of [[life, s.life], [birth, s.birth], [owe, s.owe], [free, s.free], [mustUse, s.mustUse], [tankOwe, s.tankOwe]]) for (const [k, v] of Object.entries(o || {})) m.set(k, BigInt(v));
      pay = s.pay && typeof s.pay === 'object' ? s.pay : null; tankPay = s.tankPay && typeof s.tankPay === 'object' ? s.tankPay : null;
      for (const [k, v] of Object.entries(s.jars || {})) jars.set(k, { left: BigInt(v.left), at: Number(v.at), perDay: BigInt(v.perDay) });
    }
  } catch (_) { day = null; total = 0n; life.clear(); birth.clear(); jars.clear(); owe.clear(); free.clear(); mustUse.clear(); tankOwe.clear(); freeDay = 0n; pay = null; tankPay = null; }
  const obj = (m) => Object.fromEntries([...m].map(([k, v]) => [k, String(v)]));
  const save = () => {
    try {
      write({ day, total: String(total), life: obj(life), birth: obj(birth), owe: obj(owe), free: obj(free), mustUse: obj(mustUse), freeDay: String(freeDay), pay, tankOwe: obj(tankOwe), tankPay,
        jars: Object.fromEntries([...jars].map(([k, v]) => [k, { left: String(v.left), at: v.at, perDay: String(v.perDay) }])) });
    } catch (_) { /* the disk refused: next time */ }
  };
  const roll = () => { const d = Math.floor(now() / 86400000); if (d !== day) { day = d; total = 0n; freeDay = 0n; life.clear(); birth.clear(); mustUse.clear(); } };
  /* who pays this cost: the purses (bill: true, or one or both parents of a birth) and the share nobody pays back */
  const split = (b, bill, w) => { const l = Array.isArray(bill) ? bill.map(low) : bill ? [b] : [], payers = l.filter((x) => ADR.test(x)), each = l.length ? w / BigInt(l.length) : 0n; return { payers, each, unpaid: w - each * BigInt(payers.length) }; };
  /* the people of this family whose reserves carry w, in equal shares ([] = they do not) */
  const room = (p) => { let v = 0n; try { v = BigInt(tank(p) || 0n); } catch (_) { v = 0n; } return v - (tankOwe.get(p) || 0n); };
  function carriers(family, w) {
    let l = [...new Set(low(family).split('+'))].filter((p) => ADR.test(p) && room(p) > 0n);
    for (;;) { if (!l.length) return []; const k = l.filter((p) => room(p) >= w / BigInt(l.length) + 1n); if (k.length === l.length) return l; l = k; }
  }
  /* where a cost goes: owe = the purses that still may owe, tankL = the people whose reserves take the rest, rest = what nobody carries */
  function route(b, family, bill, w) {
    const { payers, each, unpaid } = split(b, bill, w), over = payers.filter((x) => (owe.get(x) || 0n) + each > R.owedMax), need = unpaid + each * BigInt(over.length);
    const tankL = need > 0n ? carriers(family, need) : [];
    return tankL.length ? { owe: payers.filter((x) => !over.includes(x)), each, tankL, need, late: false, unpaid: 0n } : { owe: payers, each, tankL, need: 0n, late: over.length > 0, unpaid };
  }
  /* the allowance now; a Spore seen for the first time starts with a full one */
  function jar(body, value) {
    const b = low(body), t = now(), known = value !== null && value !== undefined, j = jars.get(b);
    const perDay = known ? gasPerDay(value, R) : j ? j.perDay : gasPerDay(0n, R), cap = perDay * R.keepDays;
    let left = j ? j.left + j.perDay * BigInt(Math.max(0, t - j.at)) / 86400000n : cap;
    if (left > cap) left = cap;
    jars.set(b, { left, at: t, perDay });
    if (jars.size > 20000) jars.delete(jars.keys().next().value);
    return { left, perDay, cap };
  }
  /** may this action be sent now? wei = its estimated real cost. -> null (yes) or why not */
  function check({ body, family, value = null, kind, quoi = '', wei, balance = null, bill = false, sharers = null /* the people of both parents of a birth: their reserves share it */ }) {
    roll();
    const c = gasClass(kind, quoi), w = BigInt(wei), b = low(body), { late, unpaid } = route(b, sharers || family, bill, w), one = b || (family && family !== 'platform');
    const dry = unpaid > 0n && (free.get(family) || 0n) + unpaid > R.starter;
    const no = (why, ms = null) => { if (one) waits.set(b || low(family), { why, kind: c, until: ms === null ? (day + 1) * 86400000 : now() + ms }); return why; };
    if (c === 'must') {
      if (b && !PAYS.has(kind) && (late || dry) && (mustUse.get(family) || 0n) + w > R.mustFam) return no('its family has network fees to pay');
      return total + w > R.mustDay ? 'the gas of every Spore for today is used' : null;
    }
    if (balance !== null && BigInt(balance) < R.lowWei) return no('the keeper is low on gas', 600000);
    if (total + w > R.totalDay) return no('the gas of every Spore for today is used');
    if (one && !(c === 'birth' && kind === 'fundPurse')) {   /* its first purse is how it starts to pay: never held by the credit */
      if (late && kind !== 'fundPurse') return no('its purse has network fees to pay first', 3600000);
      if (dry) return no(R.starter > 0n ? 'its starter gas is used: add gas for your family or let its purse pay' : 'its family has no gas yet: add gas for your family or let its purse pay', 3600000);
      if (unpaid > 0n && freeDay + unpaid > R.starterDay) return no('the starter gas of every family for today is used');
    }
    const m = c === 'birth' ? birth : life, cap = c === 'birth' ? R.birthDay : R.lifeDay;
    if ((m.get(family) || 0n) + w > cap) return no(c === 'birth' ? 'its family used its gas for births today' : 'its family used its gas for today');
    if (c === 'life' && b) {
      const j = jar(b, value), need = w > j.cap ? j.cap : w;   /* a cost over a full allowance goes once the allowance is full */
      if (j.left < need) return no('it saves gas: a Spore acts at the pace of its size', Number((need - j.left) * 86400000n / j.perDay) + 1000);
    }
    if (one) waits.delete(b || low(family));
    return null;
  }
  /** count a cost (may be negative: the receipt corrects the estimate of a send made at `at`) */
  function spend({ body, family, kind, quoi = '', wei, at = null, bill = false, sharers = null }) {
    roll();
    const c = gasClass(kind, quoi), w = BigInt(wei), b = low(body);
    const add = (m, k) => { const v = (m.get(k) || 0n) + w; m.set(k, v < 0n ? 0n : v); };
    if (at === null || Math.floor(at / 86400000) === day) {   /* a correction of yesterday's send: that day is closed */
      total += w; if (total < 0n) total = 0n;
      if (c === 'birth' && family) add(birth, family); else if (c === 'life' && family) add(life, family);
    }
    const one = b || (family && family !== 'platform'), key = b + '|' + family + '|' + kind;
    /* a receipt corrects the same pockets as its send (the route is remembered; after a restart it is worked out again) */
    const live = at === null ? route(b, sharers || family, bill, w) : null, kept = at === null ? null : routes.get(key);
    if (live) { routes.delete(key); routes.set(key, live); if (routes.size > 5000) routes.delete(routes.keys().next().value); }
    const way = live || kept || route(b, sharers || family, bill, w), S = split(b, bill, w), tw = way.tankL.length ? S.unpaid + S.each * BigInt(S.payers.length - way.owe.length) : 0n;
    for (const p of way.tankL) { const o = (tankOwe.get(p) || 0n) + tw / BigInt(way.tankL.length); if (o > 0n) tankOwe.set(p, o); else tankOwe.delete(p); }
    if (one) {
      const { payers, each } = S, unpaid = way.tankL.length ? 0n : S.unpaid, up = (m, k, v) => { const x = (m.get(k) || 0n) + v; m.set(k, x < 0n ? 0n : x); };
      if (family && unpaid !== 0n) { up(free, family, unpaid); if (at === null || Math.floor(at / 86400000) === day) { freeDay += unpaid; if (freeDay < 0n) freeDay = 0n; } }
      if (c === 'must' && family && !PAYS.has(kind) && !way.tankL.length && ((free.get(family) || 0n) > R.starter || payers.some((x) => (owe.get(x) || 0n) + each > R.owedMax))) up(mustUse, family, w);
    }
    /* bill: true = this Spore owes it; [a, b] = shared (a birth: half to each parent) */
    for (const x of way.owe) { const o = (owe.get(x) || 0n) + S.each; owe.set(x, o < 0n ? 0n : o > R.owedMax ? R.owedMax : o); }
    if (c !== 'birth' && ADR.test(b)) { jar(b, null); jars.get(b).left -= w; }
    save();
  }
  /** why a Spore waits for gas now, or null (for its card) */
  const waitOf = (body) => {
    const x = waits.get(low(body));
    if (!x) return null;
    if (x.until <= now()) { waits.delete(low(body)); return null; }
    return { why: x.why, kind: x.kind, until: new Date(x.until).toISOString() };
  };
  /** what a Spore owes for its network fees (wei); what its purse paid; the one payment in progress (no argument = read it) */
  const owed = (body) => owe.get(low(body)) || 0n;
  const back = (wei) => { roll(); total -= BigInt(wei); if (total < 0n) total = 0n; };   /* given back: no longer advanced */
  const paid = (body, wei, close = false) => { if (close) pay = null; back(wei); const o = owed(body) - BigInt(wei); if (o > 0n) owe.set(low(body), o); else owe.delete(low(body)); save(); };
  const payment = (x) => { if (x !== undefined) { pay = x; save(); } return pay; };
  /** the family gas accounts: what each person's reserve owes; what the chain says was taken; the one charge in progress */
  const tankOwed = (p) => (p === undefined ? [...tankOwe].filter(([, v]) => v > 0n) : tankOwe.get(low(p)) || 0n);
  const tankPaid = (list, close = false) => { if (close) tankPay = null; for (const [p, wei] of list) { back(wei); const o = tankOwed(p) - BigInt(wei); if (o > 0n) tankOwe.set(low(p), o); else tankOwe.delete(low(p)); } save(); };
  const tankCharge = (x) => { if (x !== undefined) { tankPay = x; save(); } return tankPay; };
  /** every person this ledger knows (to read their reserves), and what is left of one family's starter credit */
  const people = () => [...new Set([...life.keys(), ...birth.keys(), ...free.keys(), ...tankOwe.keys()].flatMap((f) => low(f).split('+')).filter((p) => ADR.test(p)))];
  const starterLeft = (family) => { const v = R.starter - (free.get(low(family)) || 0n); return v > 0n ? v : 0n; };
  const state = () => { roll(); return { tankOwedWei: String([...tankOwe.values()].reduce((s, v) => s + v, 0n)), owedWei: String([...owe.values()].reduce((s, v) => s + v, 0n)), day, totalWei: String(total), capWei: String(R.totalDay), starterTodayWei: String(freeDay), starterOut: [...free.values()].filter((v) => v >= R.starter).length, families: new Set([...life.keys(), ...birth.keys()]).size, spores: jars.size, waiting: [...waits.keys()].filter((b) => waitOf(b)).length }; };
  return { check, spend, waitOf, state, owed, paid, payment, tankOwed, tankPaid, tankCharge, people, starterLeft };
}
