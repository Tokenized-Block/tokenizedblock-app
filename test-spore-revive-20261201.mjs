/* test-spore-revive-20261201.mjs -- v1.6 (pure brain): a braked Spore brought back by a living sibling of the SAME person.
 *   decideRevive (who gives, how much), decideReviveSelf (revive() once >= 1 USDC), purseStep (fundPurse first, then familyGive),
 *   giftRoom / familyBudgetLeft / purseDefaults. NE PROUVE PAS: the contract (forge-spore tests do), the keeper's sends (test-spore-keeper-v16). */
import { decideRevive, decideReviveSelf, purseStep, giftRoom, familyBudgetLeft, purseDefaults, decideFamily, genome, REVIVE_MIN, POT_DUST,
  FAMILY_DEFAULT_BPS, PURSE_DEFAULT_PER_DAY } from './spore.js';
let ok = 0, ko = 0;
const t = (n, c, d = '') => { if (c) { ok++; console.log('  ok  ' + n); } else { ko++; console.log('KO  ' + n + ' ' + d); } };
const j = (x) => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? String(v) : v));
const P = '0x' + '11'.repeat(20), Q = '0x' + '22'.repeat(20), KP = '0x' + '99'.repeat(20);
const A = '0x' + 'a1'.repeat(20), S1 = '0x' + 'b1'.repeat(20), S2 = '0x' + 'b2'.repeat(20);
const DNA = 7n ** 90n;
const val = (v, cash = 0n) => ({ vaults: [{ priced: true, valueAtTwap: v, usdcBalance: 0n }], cash });
const body = (o) => ({ dna: DNA, principal: 10_000_000n, cash: 0n, asleep: false, breedLeft: 0, keeper: KP, owners: [P], picks: [1, 2], pickCount: 2, ...val(10_000_000n), ...o });
/* a healthy giver: 12 in vaults + 3 cash = 150 % of 10 */
const me = body({ address: A, ...val(12_000_000n, 3_000_000n) });
/* forge-spore 0f3be75: braked() is the test, not principal 0 */
const braked = (o) => body({ address: S1, principal: 0n, braked: true, asleep: true, vaults: [], cash: 0n, ...o });
const NOW = 20_000 * 86400 + 3600;

/* (A) decideRevive: who and how much */
{
  const d = decideRevive(me, [me, braked()], { budgetLeft: 500_000n, nowS: NOW });
  t('a healthy sibling gives to its braked sibling (same sole person, keeper set), capped by today\'s family budget', d.kind === 'give' && d.to === S1 && d.amount === 500_000n && d.revive === true, j(d));
  const d2 = decideRevive(me, [braked({ cash: 800_000n })], { budgetLeft: 500_000n, nowS: NOW });
  t('it gives only what lifts it to 1 USDC (0.80 held -> 0.20)', d2.kind === 'give' && d2.amount === 200_000n, j(d2));
  t('budget 0 today: nothing', decideRevive(me, [braked()], { budgetLeft: 0n, nowS: NOW }).kind === 'none');
  t('another person\'s braked Spore: nothing', decideRevive(me, [braked({ owners: [Q] })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('a co-owned giver (two people): nothing', decideRevive({ ...me, owners: [P, Q] }, [braked()], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('a co-owned braked Spore: nothing', decideRevive(me, [braked({ owners: [P, Q] })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('a braked Spore whose keeper was revoked (setKeeper(0), the kill switch): never refilled', decideRevive(me, [braked({ keeper: '0x' + '0'.repeat(40) })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none'
    && decideRevive(me, [braked({ keeper: null })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('a braked Spore with no DNA: nothing', decideRevive(me, [braked({ dna: 0n })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('a braked Spore that already holds 1 USDC: no gift (it revives itself)', decideRevive(me, [braked({ cash: REVIVE_MIN })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('a living sibling (principal > 0) is not "braked"', decideRevive(me, [body({ address: S1, asleep: true, ...val(1_000_000n) })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('an unhealthy giver (7 + 3 = 100 %): nothing', decideRevive({ ...me, ...val(7_000_000n, 3_000_000n) }, [braked()], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('an asleep giver: nothing', decideRevive({ ...me, asleep: true }, [braked()], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('a braked giver (principal 0, or braked() true): nothing', decideRevive({ ...me, principal: 0n }, [braked()], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none'
    && decideRevive({ ...me, braked: true }, [braked()], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('principal 0 but NOT braked (emptied by its child, review R4-3): never refilled', decideRevive(me, [braked({ braked: false })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none'
    && decideRevive(me, [braked({ braked: undefined })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  const dust = decideRevive(me, [braked({ principal: 1n, cash: 1n })], { budgetLeft: 500_000n, nowS: NOW });
  t('braked with a 1-unit topUp (principal 1, review R4-2): still refilled', dust.kind === 'give' && dust.amount === 500_000n, j(dust));
  t('a giver whose keeper was revoked: nothing', decideRevive({ ...me, keeper: '0x' + '0'.repeat(40) }, [braked()], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('a giver whose owner is itself a Spore of the list (a child): no sole person', decideRevive({ ...me, owners: [S2] }, [braked({ owners: [S2] }), body({ address: S2 })], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('no spare cash (all kept for its next child): nothing', decideRevive({ ...me, breedLeft: 1, breedMaxUsdc: 3_000_000n }, [braked()], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  t('crumbs: a gift under POT_DUST that does not finish the job is not sent', decideRevive({ ...me, cash: POT_DUST - 1n }, [braked()], { budgetLeft: 500_000n, nowS: NOW }).kind === 'none');
  const last = decideRevive({ ...me, cash: 50_000n }, [braked({ cash: 950_000n })], { budgetLeft: 500_000n, nowS: NOW });
  t('...but a small last step that reaches 1 USDC exactly is sent (0.95 + 0.05)', last.kind === 'give' && last.amount === 50_000n, j(last));
  const two = decideRevive(me, [braked({ address: S2, cash: 100_000n }), braked({ address: S1, cash: 300_000n })], { budgetLeft: 500_000n, nowS: NOW });
  t('two braked siblings: the one closest to 1 USDC first (replayable)', two.to === S1, j(two));
  const tie = decideRevive(me, [braked({ address: S2 }), braked({ address: S1 })], { budgetLeft: 500_000n, nowS: NOW });
  t('a tie: the lowest address', tie.to === S1, j(tie));
  /* over days: 15 USDC Spore, 5 % a day = 0.75: the braked sibling reaches 1 USDC on day 2 */
  let held = 0n, days = 0;
  const giver = body({ address: A, principal: 15_000_000n, ...val(15_000_000n, 5_000_000n) });
  const budget = purseDefaults(giver).familyBudget;
  while (held < REVIVE_MIN && days < 10) { const g = decideRevive(giver, [braked({ cash: held })], { budgetLeft: budget, nowS: NOW + days * 86400 }); if (g.kind !== 'give') break; held += g.amount; days += 1; }
  t('over days: a 15 USDC sibling (budget ' + budget + ' a day by default) brings it to exactly 1 USDC in 2 days', held === REVIVE_MIN && days === 2, held + ' in ' + days);
}

/* (B) decideReviveSelf */
{
  t('braked, holds >= 1 USDC, keeper set, DNA: revive', decideReviveSelf(braked({ cash: REVIVE_MIN })).kind === 'revive');
  t('under 1 USDC: not yet', decideReviveSelf(braked({ cash: REVIVE_MIN - 1n })).kind === 'none');
  t('keeper revoked (setKeeper(0)): never', decideReviveSelf(braked({ cash: 5n * REVIVE_MIN, keeper: '0x' + '0'.repeat(40) })).kind === 'none');
  t('alive (not braked): never', decideReviveSelf(body({ address: S1, cash: 5n * REVIVE_MIN })).kind === 'none');
  t('principal 0 but not braked (emptied by its child): never', decideReviveSelf(braked({ cash: REVIVE_MIN, braked: false })).kind === 'none');
  t('braked with principal > 0 (a 1-unit topUp after the brake): revive', decideReviveSelf(braked({ cash: REVIVE_MIN, principal: 1n })).kind === 'revive');
  t('no DNA / no picks: never', decideReviveSelf(braked({ cash: REVIVE_MIN, dna: 0n })).kind === 'none' && decideReviveSelf(braked({ cash: REVIVE_MIN, picks: [], pickCount: 0 })).kind === 'none');
  t('not read: never', decideReviveSelf(null).kind === 'none' && decideReviveSelf({ address: 'nope', principal: 0n, cash: REVIVE_MIN }).kind === 'none');
}

/* (C) the purse: defaults, budget left, room, the one step */
{
  const d = purseDefaults({ principal: 15_000_000n });
  t('no purse yet: family budget = 5 % of principal, fundCap = 0.10 services + that', FAMILY_DEFAULT_BPS === 500n && d.familyBudget === 750_000n && d.fundCap === PURSE_DEFAULT_PER_DAY + 750_000n && d.address === null, j(d));
  const today = BigInt(Math.floor(NOW / 86400));
  t('budget left: today\'s spending counts', familyBudgetLeft({ familyBudget: 750_000n, familyDay: today, familyToday: 500_000n }, NOW) === 250_000n);
  t('budget left: yesterday\'s spending does not', familyBudgetLeft({ familyBudget: 750_000n, familyDay: today - 1n, familyToday: 750_000n }, NOW) === 750_000n);
  t('budget left: never negative (the owners lowered it after spending)', familyBudgetLeft({ familyBudget: 100_000n, familyDay: today, familyToday: 500_000n }, NOW) === 0n);
  t('no purse / no time: 0', familyBudgetLeft(null, NOW) === 0n && familyBudgetLeft({ familyBudget: 1n }, null) === 0n);
  const g = body({ address: A, cash: 2_000_000n });
  t('room: purse balance + spare cash within fundCap', giftRoom(g, { balance: 300_000n, fundCap: 850_000n }) === 850_000n && giftRoom(g, { balance: 0n, fundCap: 10_000_000n }) === 2_000_000n);
  t('room: no purse given = spare cash; reserves are not spare; never negative', giftRoom(g) === 2_000_000n && giftRoom({ ...g, breedLeft: 1, breedMaxUsdc: 1_500_000n }) === 500_000n
    && giftRoom({ ...g, breedLeft: 1, breedMaxUsdc: 9_000_000n }) === 0n);
  const pu = { address: '0x' + 'cc'.repeat(20), balance: 300_000n, fundCap: 850_000n };
  t('step: the purse holds enough -> familyGive', j(purseStep(pu, S1, 300_000n)) === j({ kind: 'familyGive', to: S1, amount: 300_000n, why: 'its purse holds it' }));
  const f = purseStep(pu, S1, 500_000n);
  t('step: short -> fundPurse of the missing part only', f.kind === 'fundPurse' && f.amount === 200_000n, j(f));
  const f2 = purseStep({ ...pu, balance: 800_000n }, S1, 900_000n);
  t('step: fundPurse never above fundCap - balance', f2.kind === 'fundPurse' && f2.amount === 50_000n, j(f2));
  t('step: purse full for today -> nothing', purseStep({ ...pu, balance: 850_000n }, S1, 900_000n).kind === 'none');
  const f3 = purseStep({ ...purseDefaults({ principal: 15_000_000n }) }, S1, 500_000n);
  t('step: no purse yet -> fundPurse (the body makes its purse on the first one), never familyGive', f3.kind === 'fundPurse' && f3.amount === 500_000n, j(f3));
  t('step: amount 0 / no purse info -> nothing', purseStep(pu, S1, 0n).kind === 'none' && purseStep(null, S1, 5n).kind === 'none');
}

/* (D) decideFamily now counts what the purse holds (the old tests stay in test-spore-family-20261201.mjs) */
{
  const weak = body({ address: S1, asleep: true, ...val(4_000_000n) });
  const poor = { ...me, cash: 0n };
  t('decideFamily without a purse: no spare cash, nothing (unchanged)', decideFamily(poor, [weak], { budgetLeft: 2_000_000n }).kind === 'none');
  const d = decideFamily(poor, [weak], { budgetLeft: 2_000_000n, purse: { address: '0x' + 'cc'.repeat(20), balance: 600_000n, fundCap: 850_000n } });
  t('decideFamily with a purse holding 0.60: gives from it', d.kind === 'give' && d.to === S1 && d.amount === 600_000n, j(d));
  t('a braked sibling is still never chosen by decideFamily (decideRevive handles it), even with principal > 0', decideFamily(me, [braked()], { budgetLeft: 2_000_000n }).kind === 'none'
    && decideFamily({ ...me, children: [], owners: [P] }, [braked({ principal: 10_000_000n, ...val(1_000_000n) })], { budgetLeft: 2_000_000n }).kind === 'none');
  t('a braked giver never helps in decideFamily', decideFamily({ ...me, braked: true }, [weak], { budgetLeft: 2_000_000n }).kind === 'none');
}

console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
