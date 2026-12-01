/* test-spore-grow-20261201.mjs -- v1.8 "a child grows up" (spore.js lifeStage / decideConcentrate / decideNurture, the breed and gift
 *   rules for a child, spore-family.js growth / familyCards / feedLine). Pure, no network. The first block replays the LIVE child
 *   0xbfa3...e4d4 as read on Base on 2026-12-01 (principal 3.377938, cash 0, 5 vaults of 0.49..0.86 USDC that never traded).
 *   NE PROUVE PAS: the chain (the fork rehearsal scratch/sim-spore-grow-fork-20261201.mjs does), the page drawing, the keeper's sends. */
import { lifeStage, isAdult, keptVaultMin, decideConcentrate, decideNurture, countNurture, personOf, decideBody, decideFamily, decideRevive,
  choosePartner, decideBreedHelp, cashWant, bodyValue, ADULT_VALUE, KEPT_MIN_BUY, NURTURE_CHILD_DAY_MAX, MIN_TRADE_USDC, POT_DUST, genome } from './spore.js';
import { growth, familyCards, feedLine, marks, spValue } from './spore-family.js';
import { stockTiles, TILE_WORDS } from './spore-look.js';

let ok = 0, ko = 0;
const j = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? String(v) : v instanceof Set ? [...v] : v));
const t = (n, c, d = '') => { if (c) { ok++; console.log('  ok  ' + n); } else { ko++; console.log('KO  ' + n + ' ' + (typeof d === 'string' ? d : j(d)).slice(0, 400)); } };

/* ---------------------------------------------------------------- the live child, as read on Base (2026-12-01) */
const PHIL = '0x264496cc303f8dbe49a241ea84cd42be8392bc80', P1 = '0x14237331f013fef193db43347a0e6cbf5af5e7a1', P2 = '0x6df74b2fae893b71c6c669cee5f14cc08cd82203';
const CHILD = '0xbfa39d647435463f9b2711c34cf0022e229ae4d4', KEEPER = '0x1f0eb43b99272e78de0077ff0e38787d6c2bd23c';
const CHILD_DNA = 0xfefe2dbe2b3974b9f6af029c456066c7a28d7dc7efd1e41448edbd8b7508e9e8n;
const NOW = 1796150000, DAY = Math.floor(NOW / 86400);
const vault = (usdc, o = {}) => ({ status: 1, usdcBalance: usdc, stockBalance: 0n, priced: true, valueAtTwap: usdc, base: usdc, stopLossBps: 1923, tradeCount: 0n, ...o });
const child0 = () => ({ address: CHILD, owners: [P1, P2], isChild: true, bornAt: null, dna: CHILD_DNA, pickCount: 5, grownCount: 5, principal: 3377938n, cash: 0n,
  asleep: false, braked: false, keeper: KEEPER, breedLeft: 1, breedMaxUsdc: 1688969n, weightsBps: [1453, 1603, 2532, 2191, 2221],
  vaults: [vault(490814n), vault(541483n), vault(855293n), vault(740106n), vault(750242n)], pullDay: 0n, pulledToday: 0n });

{
  const c = child0();
  const st = lifeStage(c, NOW);
  t('the live child is a BABY (none of its stocks traded yet), worth 3.377938, 22 % of the way to 15 USDC', st.stage === 'baby' && st.value === 3377938n && Math.round(st.frac * 100) === 23, st);
  const target = keptVaultMin(CHILD_DNA);
  t('its kept-vault target from its genome (cash reserve ' + genome(CHILD_DNA).cashReserveBps + ' bps): ceil(1.13 / (1 - 14.6 %)) = 1.323186 USDC', target === 1323186n, String(target));
  /* replay: one action a round, the effects applied as the contract does (pull: vault -> body, within 50 % of principal a UTC day;
   *   feed: body -> vault), until it has nothing left to do; the invariants are checked after EVERY action */
  let b = child0(), now = NOW, steps = [], bad = [];
  for (let r = 0; r < 40; r++) {
    const d = decideBody(b, 1, now);
    if (d.kind === 'none') { if (steps.length && /^none@/.test(steps[steps.length - 1])) break; steps.push('none@' + Math.floor(now / 86400) + ' (' + d.why + ')'); now += 86400; continue; }
    steps.push(d.kind + ' v' + d.i + ' ' + d.amount);
    const vs = b.vaults.map((x) => ({ ...x }));
    if (d.kind === 'pull') {
      const day = BigInt(Math.floor(now / 86400)), used = b.pullDay === day ? b.pulledToday : 0n;
      if (used + d.amount > (b.principal * 5000n) / 10000n) bad.push('pull above the daily cap at step ' + r);
      vs[d.i].usdcBalance -= d.amount; vs[d.i].valueAtTwap = vs[d.i].usdcBalance; vs[d.i].base = vs[d.i].usdcBalance;
      b = { ...b, vaults: vs, cash: b.cash + d.amount, pullDay: day, pulledToday: used + d.amount };
    } else if (d.kind === 'feed') {
      if (d.amount > b.cash) bad.push('feed above its cash');
      vs[d.i].usdcBalance += d.amount; vs[d.i].valueAtTwap = vs[d.i].usdcBalance; vs[d.i].base = vs[d.i].usdcBalance;
      b = { ...b, vaults: vs, cash: b.cash - d.amount };
    } else bad.push('unexpected action ' + d.kind);
    for (const [i, x] of b.vaults.entries()) if (x.usdcBalance > 0n && x.usdcBalance < MIN_TRADE_USDC && (d.i === i)) bad.push('vault ' + i + ' left at ' + x.usdcBalance + ' after ' + d.kind);
    if (bodyValue(b) !== 3377938n) bad.push('value changed');
  }
  const kept = decideConcentrate(b, now).kept;
  t('it keeps the 2 strongest DNA weights (vault 2: 25.32 %, vault 4: 22.21 %); 3.38 / 1.32 = 2 stocks', j(kept) === j([2, 4]), { kept, steps });
  t('every action respected the rules (pull cap, no vault left between 0 and 1 USDC by what touched it, value kept)', bad.length === 0, bad);
  t('both kept vaults end at the target (>= 1.32 USDC: their first buy, with their reserve kept, is >= 1.13 and can be sold back at -9.5 %)',
    b.vaults[2].usdcBalance >= target && b.vaults[4].usdcBalance >= target, j(b.vaults.map((x) => x.usdcBalance)));
  t('the three dust vaults end at 0 (nothing stranded under the 1 USDC floor)', [0, 1, 3].every((i) => b.vaults[i].usdcBalance === 0n), j(b.vaults.map((x) => x.usdcBalance)));
  t('the rest stays in its body as cash for its next stock (' + b.cash + ' raw)', b.cash === 3377938n - b.vaults[2].usdcBalance - b.vaults[4].usdcBalance, String(b.cash));
  t('day 1 pulls stop at the contract\'s cap (1.688969): the last dust vault waits for the next UTC day', steps.findIndex((s) => /^none@/.test(s)) === 5 && /next pull room/.test(steps[5]) && steps[6] === 'pull v0 490814', steps);
  console.log('     replay: ' + steps.join(' | '));
  /* re-spread: a 1.50 USDC gift lands (usable 4.88 -> k = 3): the next strongest (vault 3) is fed back to >= 1 USDC */
  const g = { ...b, cash: b.cash + 1500000n };
  const d = decideConcentrate(g, now + 86400);
  t('as it grows (+1.50 gift): it keeps 3 and feeds vault 3, the next DNA weight, to the target', d.kind === 'feed' && d.i === 3 && d.amount === target && j(d.kept) === j([2, 4, 3]), d);
}

/* ---------------------------------------------------------------- the stages */
{
  const c = child0();
  t('egg: no DNA yet', lifeStage({ ...c, dna: 0n }, NOW).stage === 'egg');
  t('a HATCHED Spore (its owner is a person) is adult from the start, even at 2 USDC', lifeStage({ ...c, owners: [PHIL], isChild: undefined, vaults: [vault(2000000n)] }, NOW).stage === 'adult');
  const traded = c.vaults.map((x) => ({ ...x, tradeCount: 1n }));
  t('a child born under 3 days ago is a baby even after a trade', lifeStage({ ...c, vaults: traded, bornAt: NOW - 86400 }, NOW).stage === 'baby');
  t('a child that traded, older than 3 days, under 15 USDC: young', lifeStage({ ...c, vaults: traded, bornAt: NOW - 5 * 86400 }, NOW).stage === 'young');
  t('a child worth 15 USDC: adult (whatever its age)', lifeStage({ ...c, vaults: [vault(15000000n)], bornAt: NOW - 3600 }, NOW).stage === 'adult');
  t('30 days old and worth what was put in: adult; 30 days old but under it: young', lifeStage({ ...c, vaults: traded, bornAt: NOW - 31 * 86400, cash: 1n }, NOW).stage === 'adult'
    && lifeStage({ ...c, vaults: traded.map((x, i) => (i ? x : { ...x, valueAtTwap: 1n, usdcBalance: 1n })), bornAt: NOW - 31 * 86400 }, NOW).stage === 'young');
  t('no clock given (nowS null): the age rule is not used', lifeStage({ ...c, vaults: traded, bornAt: NOW - 31 * 86400, cash: 1n }, null).stage === 'young');
  t('a vault not priced: young (never assumed adult)', lifeStage({ ...c, vaults: [vault(1n, { priced: false, stockBalance: 5_000_000n, tradeCount: 1n })] }, NOW).stage === 'young');
  t('without isChild, a body whose owners are known Spores is a child', lifeStage({ ...c, isChild: undefined }, NOW, new Set([P1, P2])).stage === 'baby'
    && lifeStage({ ...c, isChild: undefined }, NOW).stage === 'adult');
  t('isAdult trusts the keeper\'s stage of the round', isAdult({ ...c, stage: 'adult' }) && !isAdult({ ...c, stage: 'young', owners: [PHIL], isChild: false }));
  t('ADULT_VALUE is 15 USDC, KEPT_MIN_BUY 1.13 USDC', ADULT_VALUE === 15000000n && KEPT_MIN_BUY === 1130000n);
}

/* ---------------------------------------------------------------- concentration: the negatives */
{
  const c = child0();
  /* vault 2 (the strongest weight) STOPPED: never kept for a feed; its dust is pulled (the keeper may pull, never feed it) */
  const s = { ...c, vaults: c.vaults.map((x, i) => (i === 2 ? { ...x, status: 3 } : x)), cash: 900000n };
  const d = decideConcentrate(s, NOW);
  t('a STOPPED vault is never fed (the keeper may not): the next weights are kept instead', d.kind === 'feed' && d.i !== 2 && !d.kept.includes(2), d);
  const sp = decideConcentrate({ ...s, cash: 0n }, NOW);
  t('a STOPPED dust vault is emptied to the body (pull), the largest dust first', sp.kind === 'pull' && sp.i === 2 && sp.amount === 855293n, sp);
  const stopStock = { ...c, cash: 500000n, vaults: [vault(0n, { status: 3, stockBalance: 2_000_000n, valueAtTwap: 1_200_000n, tradeCount: 1n }), vault(0n), vault(0n), vault(0n), vault(0n)] };
  const dss = decideConcentrate(stopStock, NOW);
  t('a STOPPED vault holding stock under target is still never fed (the cash waits)', dss.kind !== 'feed', dss);
  const allStop = decideBody({ ...c, cash: 2000000n, vaults: c.vaults.map((x) => ({ ...x, status: 3 })) }, 1, NOW);
  t('every vault stopped: nothing is ever fed', allStop.kind !== 'feed', allStop);
  t('the day cash was freed for a family need: no feed', decideConcentrate({ ...c, cash: 900000n, cashFreedToday: true }, NOW).kind !== 'feed');
  t('its daily pull counter unread: no pull (never guessed)', decideConcentrate({ ...c, pullDay: null }, NOW).kind === 'none');
  t('today\'s pull room spent: no pull', decideConcentrate({ ...c, pullDay: BigInt(DAY), pulledToday: 1688969n }, NOW).kind === 'none');
  const partial = decideConcentrate({ ...c, pullDay: BigInt(DAY), pulledToday: 1688969n - 600000n }, NOW);
  t('pull room 0.60: only a dust vault that fits WHOLE (0.541 of vault 1, not 0.74 of vault 3: it would leave 0.14)', partial.kind === 'pull' && partial.i === 1 && partial.amount === 541483n, partial);
  const tiny = decideConcentrate({ ...c, cash: 100000n }, NOW);
  t('0.10 of cash cannot lift a kept vault (0.855) to 1 USDC: no feed, it pulls first', tiny.kind === 'pull', tiny);
  /* a kept vault holding stock is never pulled, nor a vault >= 1 USDC */
  const st = { ...c, vaults: [vault(0n, { stockBalance: 2_000_000n, valueAtTwap: 1_200_000n, tradeCount: 1n }), vault(1_100_000n, { tradeCount: 1n }), vault(300000n), vault(200000n), vault(100000n)] };
  const ds = [], viol = [];
  let b = st; for (let r = 0; r < 12; r++) { const d2 = decideConcentrate(b, NOW); if (d2.kind === 'none') break; ds.push(d2);
    const vs = b.vaults.map((x) => ({ ...x }));
    if (d2.kind === 'pull') { vs[d2.i].usdcBalance -= d2.amount; vs[d2.i].valueAtTwap -= d2.amount; b = { ...b, vaults: vs, cash: b.cash + d2.amount, pullDay: BigInt(DAY), pulledToday: (b.pullDay === BigInt(DAY) ? b.pulledToday : 0n) + d2.amount }; }
    else { vs[d2.i].usdcBalance += d2.amount; vs[d2.i].valueAtTwap += d2.amount; b = { ...b, vaults: vs, cash: b.cash - d2.amount }; }
    const left = b.vaults[d2.i].usdcBalance, val = b.vaults[d2.i].valueAtTwap; if (d2.kind === 'pull' ? left !== 0n : val < MIN_TRADE_USDC) viol.push(d2.kind + ' v' + d2.i + ' left ' + left); }
  t('a vault holding stock, or >= 1 USDC, is never pulled (no churn)', ds.every((d2) => !(d2.kind === 'pull' && (d2.i === 0 || d2.i === 1))), ds);
  t('a feed never leaves a vault under 1 USDC, a pull always leaves 0 (checked after each action; ' + ds.length + ' actions)', ds.length >= 3 && viol.length === 0 && b.vaults.every((x) => x.usdcBalance === 0n || x.usdcBalance >= MIN_TRADE_USDC || x.stockBalance > 0n), j(b.vaults.map((x) => x.usdcBalance)));
  /* no vault is ever both pulled and fed in a replay */
  const pulled = new Set(ds.filter((x) => x.kind === 'pull').map((x) => x.i)), fed = new Set(ds.filter((x) => x.kind === 'feed').map((x) => x.i));
  t('no vault is both pulled and fed', [...pulled].every((i) => !fed.has(i)), { pulled, fed });
  /* the cash a Spore holds for a family need (cashHold) is never fed */
  t('cash held for a family need (cashHold) is not fed', decideConcentrate({ ...c, cash: 900000n, cashHold: 900000n }, NOW).kind !== 'feed');
}

/* ---------------------------------------------------------------- the body brain: a child, an adult child, a hatched small Spore */
{
  const c = child0();
  const d = decideBody(c, 1, NOW);
  t('decideBody: a baby child concentrates (here: pulls its largest dust vault it does not keep)', d.kind === 'pull' && d.i === 3 && d.amount === 740106n && d.concentrate === true, d);
  const hatched = { ...c, owners: [PHIL], isChild: false };
  const dh = decideBody(hatched, 1, NOW);
  t('decideBody: a hatched Spore of the same size does NOT concentrate (its old rules: nothing to do here)', dh.kind === 'none' && !dh.concentrate, dh);
  const adultChild = { ...c, vaults: c.vaults.map((x) => ({ ...x, usdcBalance: 4_000_000n, valueAtTwap: 4_000_000n })) };
  t('decideBody: an adult child (20 USDC) goes on as an adult (no concentration)', !decideBody(adultChild, 1, NOW).concentrate);
  t('decideBody: asleep child: nothing', decideBody({ ...c, asleep: true, asleepRounds: 0 }, 1, NOW).kind !== 'pull');
}

/* ---------------------------------------------------------------- nurture */
const DNA_P = 7n ** 90n;
const parent = (o = {}) => ({ address: P1, owners: [PHIL], isChild: false, dna: DNA_P, principal: 10_000_000n, cash: 2_000_000n, asleep: false, braked: false, keeper: KEEPER,
  breedLeft: 0, breedMaxUsdc: 0n, children: [CHILD], vaults: [vault(9_000_000n, { tradeCount: 1n })], ...o });
const P2b = parent({ address: P2, children: [CHILD], cash: 0n, vaults: [vault(2_000_000n, { tradeCount: 1n })], principal: 2_000_000n });
{
  const me = parent(), c = child0();
  const d = decideNurture(me, [c, P2b], { budgetLeft: 600_000n, nowS: NOW });
  t('a healthy parent (11 of 10 put in) feeds its baby child: 2 % of its value (11 -> 0.22)', d.kind === 'give' && d.to === CHILD && d.amount === 220000n && d.nurture === true, d);
  t('within its family budget left today (0.15)', decideNurture(me, [c, P2b], { budgetLeft: 150_000n, nowS: NOW }).amount === 150000n);
  t('within what it can hand over (its cash 0.12, no purse)', decideNurture(parent({ cash: 120_000n }), [c, P2b], { budgetLeft: 600_000n, nowS: NOW }).amount === 120000n);
  t('NOT across people: a child co-owned with ANOTHER person\'s Spore gets nothing', decideNurture(me, [c, { ...P2b, owners: ['0x' + '99'.repeat(20)] }], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none');
  t('NOT across people: a parent owned by someone else feeds nothing', decideNurture(parent({ owners: ['0x' + '99'.repeat(20)] }), [c, P2b], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none');
  t('a parent Spore not read (its person unknown): nothing', decideNurture(me, [c], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none');
  t('not healthy (6 of 10 put in): nothing', decideNurture(parent({ vaults: [vault(4_000_000n, { tradeCount: 1n })] }), [c, P2b], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none');
  t('an adult child gets nothing more', decideNurture(me, [{ ...c, vaults: [vault(15_000_000n)] }, P2b], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none');
  t('asleep / braked / no keeper parent: nothing', ['asleep', 'braked'].every((k) => decideNurture(parent({ [k]: true }), [c, P2b], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none')
    && decideNurture(parent({ keeper: '0x' + '0'.repeat(40) }), [c, P2b], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none');
  t('a braked child, or an egg child: nothing', decideNurture(me, [{ ...c, braked: true }, P2b], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none' && decideNurture(me, [{ ...c, dna: 0n }, P2b], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none');
  t('a stranger\'s growing child (not its own): nothing', decideNurture(parent({ children: [] }), [{ ...c, owners: [P2, '0x' + '77'.repeat(20)] }, P2b, { ...P2b, address: '0x' + '77'.repeat(20) }], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none');
  /* the day caps */
  let n = countNurture(null, { nowS: NOW, from: P1, to: CHILD, amount: 220000n });
  t('the giver\'s 2 % a day is spent: nothing more today', decideNurture(me, [c, P2b], { budgetLeft: 600_000n, nowS: NOW, nurtured: n }).kind === 'none');
  n = countNurture(null, { nowS: NOW, from: P2, to: CHILD, amount: NURTURE_CHILD_DAY_MAX - 100000n });
  t('the child\'s 0.50 a day from all its parents together: the second parent gives only what is left (0.10)', decideNurture(me, [c, P2b], { budgetLeft: 600_000n, nowS: NOW, nurtured: n }).amount === 100000n);
  n = countNurture(n, { nowS: NOW, from: P1, to: CHILD, amount: 100000n });
  t('the child got its 0.50 today: nothing', decideNurture(parent({ address: '0x' + '55'.repeat(20) }), [{ ...c, owners: [P1, '0x' + '55'.repeat(20)] }, me], { budgetLeft: 600_000n, nowS: NOW, nurtured: n }).kind === 'none');
  t('a new UTC day starts from zero', decideNurture(me, [c, P2b], { budgetLeft: 600_000n, nowS: NOW + 86400, nurtured: n }).kind === 'give'
    && countNurture(n, { nowS: NOW + 86400, from: P1, to: CHILD, amount: 1n }).received.get(CHILD) === 1n);
  t('a young child does not nurture (nor give to family / revive)', decideNurture({ ...c, children: [] }, [P2b, me], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none'
    && decideFamily({ ...c, cash: 2_000_000n }, [me, P2b], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none'
    && decideRevive({ ...c, cash: 2_000_000n }, [me, P2b], { budgetLeft: 600_000n, nowS: NOW }).kind === 'none');
  t('personOf looks through the parent Spores (one person behind the child), and gives null for two people', personOf(c, new Map([[P1, me], [P2, P2b]])) === PHIL
    && personOf(c, new Map([[P1, me], [P2, { ...P2b, owners: ['0x' + '99'.repeat(20)] }]])) === null);
  /* the cash plan for the giver: no cash, idle USDC in a vault -> it plans to pull (never to sell: noSale) */
  const poor = parent({ cash: 0n, vaults: [vault(9_000_000n, { tradeCount: 1n })], pullDay: 0n, pulledToday: 0n });
  const w = cashWant(poor, [c, P2b], { budgetLeft: 600_000n, nowS: NOW, purse: { address: '0x' + '3c'.repeat(20), balance: 0n, fundCap: 5_000_000n, familyBudget: 600_000n } });
  t('cashWant: a parent with no cash plans the nurture gift (reason nurture, never by a stock sale)', w && w.reason === 'nurture' && w.to === CHILD && w.noSale === true && w.planned === true, w);
  t('cashWant: no nurture plan for another person\'s child', cashWant(poor, [{ ...c, owners: [P1, '0x' + '77'.repeat(20)] }, P2b, { ...P2b, address: '0x' + '77'.repeat(20), owners: ['0x' + '99'.repeat(20)] }], { budgetLeft: 600_000n, nowS: NOW, purse: { address: '0x' + '3c'.repeat(20), balance: 0n, fundCap: 5_000_000n } }) === null);
}

/* ---------------------------------------------------------------- no breeding before adult */
{
  const c = { ...child0(), cash: 2_000_000n, vaults: child0().vaults.map((x) => ({ ...x, tradeCount: 1n })), bornAt: NOW - 10 * 86400 };
  const adultSib = parent({ address: '0x' + '66'.repeat(20), breedLeft: 1, breedMaxUsdc: 2_000_000n, cash: 2_000_000n, children: [] });
  t('choosePartner: a young child never chooses a partner', choosePartner(c, [adultSib, parent(), P2b]) === null);
  t('choosePartner: an adult never picks a young child', (() => { const p = choosePartner(adultSib, [c, parent(), P2b]); return !p || p.partner !== CHILD; })());
  const grown = { ...c, vaults: c.vaults.map((x) => ({ ...x, usdcBalance: 4_000_000n, valueAtTwap: 4_000_000n })), principal: 20_000_000n };
  t('choosePartner: the same child once adult (20 USDC) may breed', (() => { const p = choosePartner(grown, [adultSib, parent(), P2b]); return !!p && p.partner === adultSib.address; })());
  t('decideBreedHelp: a young child is never topped up for a child, nor tops one up', decideBreedHelp(adultSib, [{ ...c, cash: 0n, owners: [PHIL], isChild: true }]) === null
    && decideBreedHelp({ ...c, owners: [PHIL] }, [{ ...adultSib, cash: 0n }]) === null);
  t('the keeper\'s stage wins: stage young -> no partner even at 20 USDC', choosePartner({ ...grown, stage: 'young' }, [adultSib, parent(), P2b]) === null);
}

/* ---------------------------------------------------------------- the page helpers (spore-family.js) */
{
  const sp = (o) => ({ revealed: true, cash: '0', vaults: [], ...o });
  const parents = [sp({ address: P1, owners: [PHIL] }), sp({ address: P2, owners: [PHIL] })];
  const kid = sp({ address: CHILD, owners: [P1, P2], stage: 'baby', isChild: true, vaults: [{ priced: true, value: '3377938', usdc: '3377938' }] });
  const g = growth(kid, [...parents, kid]);
  t('growth(): a baby child, 22 % toward 15 USDC, "Growing up: $3.38 / 15 USDC"', g.stage === 'baby' && g.child && g.pct === 22 && g.line === 'Growing up: $3.38 / 15 USDC', g);
  t('growth(): a hatched Spore: adult, no bar', growth(parents[0], parents).stage === 'adult' && growth(parents[0], parents).line === '');
  t('growth(): without the keeper\'s stage, a child under 15 is young, at 15 adult (no bar)', growth({ ...kid, stage: undefined, isChild: undefined }, [...parents, kid]).stage === 'young'
    && growth({ ...kid, stage: undefined, vaults: [{ priced: true, value: '15000000' }] }, [...parents, kid]).line === '');
  t('spValue reads cash + vault values', spValue(kid) === 3377938n);
  const cards = familyCards([...parents, kid], PHIL);
  t('familyCards(): the wallet\'s two Spores AND their child (its owners are the two parent Spores)', cards.length === 3 && cards.some((s) => s.address === CHILD), cards.map((s) => s.address));
  t('familyCards(): another wallet sees none of them', familyCards([...parents, kid], '0x' + '99'.repeat(20)).length === 0);
  const name = (a) => a.slice(0, 6);
  t('feedLine nurture: "Spore 0x1423 fed its child Spore 0xbfa3 0.20 USDC"', feedLine({ kind: 'nurture', body: P1, to: CHILD, amount: '200000' }, name) === 'Spore 0x1423 fed its child Spore 0xbfa3 0.20 USDC',
    feedLine({ kind: 'nurture', body: P1, to: CHILD, amount: '200000' }, name));
  t('feedLine growPull / growFeed say what the transaction did', /out of a stock too small to trade/.test(feedLine({ kind: 'growPull', body: CHILD, amount: '740106' }, name))
    && /into a stock it keeps, to grow up/.test(feedLine({ kind: 'growFeed', body: CHILD, amount: '467892' }, name)));
  const tl = stockTiles({ ...kid, picks: [0, 1, 2], cash: '731566', vaults: [{ status: 1, priced: true, value: '1323186', usdc: '1323186' }, { status: 1, priced: true, value: '0', usdc: '0' }, { status: 1, priced: true, value: '1323186', usdc: '1323186' }] }, { growing: true });
  t('a growing child\'s emptied vault reads "Set aside for now", not "Waiting to buy" (an adult\'s empty vault is unchanged)', tl.tiles[1].state === 'saving' && TILE_WORDS.saving === 'Set aside for now' && tl.tiles[0].state === 'waiting'
    && stockTiles({ picks: [0], vaults: [{ status: 1, priced: true, value: '0', usdc: '0' }] }).tiles[0].state === 'waiting');
  const graph = { nodes: [...parents, kid].map((s) => ({ address: s.address, sp: s, role: s.address === CHILD ? 'child' : 'mine' })), edges: [] };
  const mk = marks([{ kind: 'nurture', body: P1, to: CHILD, amount: '200000', at: new Date(1000).toISOString(), hash: '0x' + '1'.repeat(64) }], graph, 2000);
  t('a fresh nurture gift is lit on the family graph like a gift', mk.gifts.length === 1 && mk.gifts[0].to === CHILD);
}

console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
