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
  starterDay: 600000000000000n,        /* 0.0006 ETH a day: every starter credit together */
  mustFam: 60000000000000n,            /* 0.00006 ETH a family a day of 'must' once it has no credit left */
  totalDay: 3000000000000000n,         /* 0.003 ETH a day, every Spore together */
  mustDay: 5000000000000000n,          /* 0.005 ETH: the last bound of the 'must' actions */
  lowWei: 800000000000000n });         /* 0.0008 ETH left: only 'must' */
const MUST = new Set(['payGas', 'collect', 'convert', 'reveal', 'sleep', 'claim', 'forwardLate', 'soloBuy', 'soloSell', 'soloClose', 'flush']);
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

export function createSporeGas({ read = () => null, write = () => {}, now = () => Date.now(), rules = {} } = {}) {
  const R = { ...GAS_RULES, ...rules };
  let day = null, total = 0n;
  const owe = new Map(), free = new Map(), mustUse = new Map(); let pay = null, freeDay = 0n;
  const life = new Map(), birth = new Map(), jars = new Map(), waits = new Map();
  try {
    const s = read();
    if (s && Number.isInteger(s.day)) {
      day = s.day; total = BigInt(s.total || 0); freeDay = BigInt(s.freeDay || 0);
      for (const [m, o] of [[life, s.life], [birth, s.birth], [owe, s.owe], [free, s.free], [mustUse, s.mustUse]]) for (const [k, v] of Object.entries(o || {})) m.set(k, BigInt(v));
      pay = s.pay && typeof s.pay === 'object' ? s.pay : null;
      for (const [k, v] of Object.entries(s.jars || {})) jars.set(k, { left: BigInt(v.left), at: Number(v.at), perDay: BigInt(v.perDay) });
    }
  } catch (_) { day = null; total = 0n; life.clear(); birth.clear(); jars.clear(); owe.clear(); free.clear(); mustUse.clear(); freeDay = 0n; pay = null; }
  const obj = (m) => Object.fromEntries([...m].map(([k, v]) => [k, String(v)]));
  const save = () => {
    try {
      write({ day, total: String(total), life: obj(life), birth: obj(birth), owe: obj(owe), free: obj(free), mustUse: obj(mustUse), freeDay: String(freeDay), pay,
        jars: Object.fromEntries([...jars].map(([k, v]) => [k, { left: String(v.left), at: v.at, perDay: String(v.perDay) }])) });
    } catch (_) { /* the disk refused: next time */ }
  };
  const roll = () => { const d = Math.floor(now() / 86400000); if (d !== day) { day = d; total = 0n; freeDay = 0n; life.clear(); birth.clear(); mustUse.clear(); } };
  /* who pays this cost: the purses (bill: true, or one or both parents of a birth) and the share nobody pays back */
  const split = (b, bill, w) => { const l = Array.isArray(bill) ? bill.map(low) : bill ? [b] : [], payers = l.filter((x) => ADR.test(x)), each = l.length ? w / BigInt(l.length) : 0n; return { payers, each, unpaid: w - each * BigInt(payers.length) }; };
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
  function check({ body, family, value = null, kind, quoi = '', wei, balance = null, bill = false }) {
    roll();
    const c = gasClass(kind, quoi), w = BigInt(wei), b = low(body), { payers, each, unpaid } = split(b, bill, w);
    const late = payers.some((x) => (owe.get(x) || 0n) + each > R.owedMax), dry = unpaid > 0n && (free.get(family) || 0n) + unpaid > R.starter;
    const no = (why, ms = null) => { if (b) waits.set(b, { why, kind: c, until: ms === null ? (day + 1) * 86400000 : now() + ms }); return why; };
    if (c === 'must') {
      if (b && !PAYS.has(kind) && (late || dry) && (mustUse.get(family) || 0n) + w > R.mustFam) return no('its family has network fees to pay');
      return total + w > R.mustDay ? 'the gas of every Spore for today is used' : null;
    }
    if (balance !== null && BigInt(balance) < R.lowWei) return no('the keeper is low on gas', 600000);
    if (total + w > R.totalDay) return no('the gas of every Spore for today is used');
    if (b && !(c === 'birth' && kind === 'fundPurse')) {   /* its first purse is how it starts to pay: never held by the credit */
      if (late && kind !== 'fundPurse') return no('its purse has network fees to pay first', 3600000);
      if (dry) return no('its starter gas is used: let it pay its own network fees', 3600000);
      if (unpaid > 0n && freeDay + unpaid > R.starterDay) return no('the starter gas of every family for today is used');
    }
    const m = c === 'birth' ? birth : life, cap = c === 'birth' ? R.birthDay : R.lifeDay;
    if ((m.get(family) || 0n) + w > cap) return no(c === 'birth' ? 'its family used its gas for births today' : 'its family used its gas for today');
    if (c === 'life' && b) {
      const j = jar(b, value), need = w > j.cap ? j.cap : w;   /* a cost over a full allowance goes once the allowance is full */
      if (j.left < need) return no('it saves gas: a Spore acts at the pace of its size', Number((need - j.left) * 86400000n / j.perDay) + 1000);
    }
    if (b) waits.delete(b);
    return null;
  }
  /** count a cost (may be negative: the receipt corrects the estimate of a send made at `at`) */
  function spend({ body, family, kind, quoi = '', wei, at = null, bill = false }) {
    roll();
    const c = gasClass(kind, quoi), w = BigInt(wei), b = low(body);
    const add = (m, k) => { const v = (m.get(k) || 0n) + w; m.set(k, v < 0n ? 0n : v); };
    if (at === null || Math.floor(at / 86400000) === day) {   /* a correction of yesterday's send: that day is closed */
      total += w; if (total < 0n) total = 0n;
      if (c === 'birth' && family) add(birth, family); else if (c === 'life' && family) add(life, family);
    }
    if (b) {
      const { payers, each, unpaid } = split(b, bill, w), up = (m, k, v) => { const x = (m.get(k) || 0n) + v; m.set(k, x < 0n ? 0n : x); };
      if (family && unpaid !== 0n) { up(free, family, unpaid); if (at === null || Math.floor(at / 86400000) === day) { freeDay += unpaid; if (freeDay < 0n) freeDay = 0n; } }
      if (c === 'must' && family && !PAYS.has(kind) && ((free.get(family) || 0n) > R.starter || payers.some((x) => (owe.get(x) || 0n) + each > R.owedMax))) up(mustUse, family, w);
    }
    /* bill: true = this Spore owes it; [a, b] = shared (a birth: half to each parent) */
    for (const x of Array.isArray(bill) ? bill.map(low) : bill ? [b] : []) if (ADR.test(x)) { const o = (owe.get(x) || 0n) + w / BigInt(Array.isArray(bill) ? bill.length : 1); owe.set(x, o < 0n ? 0n : o > R.owedMax ? R.owedMax : o); }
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
  const paid = (body, wei, close = false) => { if (close) pay = null; const o = owed(body) - BigInt(wei); if (o > 0n) owe.set(low(body), o); else owe.delete(low(body)); save(); };
  const payment = (x) => { if (x !== undefined) { pay = x; save(); } return pay; };
  const state = () => { roll(); return { owedWei: String([...owe.values()].reduce((s, v) => s + v, 0n)), day, totalWei: String(total), capWei: String(R.totalDay), starterTodayWei: String(freeDay), starterOut: [...free.values()].filter((v) => v >= R.starter).length, families: new Set([...life.keys(), ...birth.keys()]).size, spores: jars.size, waiting: [...waits.keys()].filter((b) => waitOf(b)).length }; };
  return { check, spend, waitOf, state, owed, paid, payment };
}
