/* decideFamily (v1.6 DRAFT, pure): a healthy Spore helps the weakest member of ITS family only, within every cap. NE PROUVE PAS: the contract (not written). */
import { decideFamily, genome, POT_DUST } from './spore.js';
let ok = 0, ko = 0;
const t = (n, c, d = '') => { if (c) { ok++; console.log('  ok  ' + n); } else { ko++; console.log('KO  ' + n + ' ' + d); } };
const A = '0x' + 'a1'.repeat(20), K = '0x' + 'c1'.repeat(20), K2 = '0x' + 'c2'.repeat(20), X = '0x' + 'ee'.repeat(20);
const DNA = 7n ** 90n;
const body = (o) => ({ dna: DNA, principal: 10_000_000n, cash: 0n, asleep: false, breedLeft: 0, vaults: [{ priced: true, valueAtTwap: 10_000_000n, usdcBalance: 0n }], ...o });
const val = (v, cash = 0n) => ({ vaults: [{ priced: true, valueAtTwap: v, usdcBalance: 0n }], cash });
const hb = genome(DNA, 1.2).breedHealthBps;
const me = body({ address: A, children: [K, K2], ...val(12_000_000n, 3_000_000n) });
const weak = body({ address: K, asleep: true, ...val(5_000_000n) }), weaker = body({ address: K2, asleep: true, ...val(4_000_000n) }), stranger = body({ address: X, asleep: true, ...val(1_000_000n) });
const d = decideFamily(me, [weak, weaker, stranger], { budgetLeft: 2_000_000n });
t('healthy (120 %, its health bar ' + hb / 100 + ' %) gives to the WEAKEST child (40 %), never to a stranger (10 %)', d.kind === 'give' && d.to === K2, JSON.stringify(d, (k, v) => typeof v === 'bigint' ? String(v) : v));
t('the gift is capped by 10 % of its value (12 in vaults + 3 cash = 15 -> 1.5) under the budget (2) and its spare cash (3)', d.amount === 1_500_000n, String(d.amount));
t('budget 0: nothing', decideFamily(me, [weak], { budgetLeft: 0n }).kind === 'none');
t('not healthy (7 + 3 cash = 100 %): nothing', decideFamily({ ...me, ...val(7_000_000n, 3_000_000n) }, [weak], { budgetLeft: 2_000_000n }).kind === 'none');
t('asleep giver: nothing', decideFamily({ ...me, asleep: true }, [weak], { budgetLeft: 2_000_000n }).kind === 'none');
t('no spare cash: nothing (it never pulls from its vaults to give)', decideFamily({ ...me, cash: 0n }, [weak], { budgetLeft: 2_000_000n }).kind === 'none');
t('cash kept for its next child is not spare', decideFamily({ ...me, breedLeft: 1, breedMaxUsdc: 3_000_000n }, [weak], { budgetLeft: 2_000_000n }).kind === 'none');
t('a healthy family: nothing', decideFamily(me, [body({ address: K, ...val(11_000_000n) })], { budgetLeft: 2_000_000n }).kind === 'none');
t('its parent (an owner body) can be helped too', decideFamily({ ...me, children: [], owners: [K] }, [weak], { budgetLeft: 2_000_000n }).to === K);
t('crumbs under POT_DUST: nothing', decideFamily({ ...me, cash: POT_DUST - 1n }, [weak], { budgetLeft: 2_000_000n }).kind === 'none');
/* 01/12 (Phil): Spore 2 helps Spore 1 of the same person, no child needed; never another person's; never a braked one */
{ const P = '0x' + '11'.repeat(20), Q = '0x' + '22'.repeat(20);
  const me2 = { ...me, children: [], owners: [P] };
  const sib = body({ address: X, owners: [P], asleep: true, ...val(1_000_000n) });
  t('a sibling of the same sole person is helped', decideFamily(me2, [sib], { budgetLeft: 2_000_000n }).to === X);
  t('another person\'s Spore is not', decideFamily(me2, [{ ...sib, owners: [Q] }], { budgetLeft: 2_000_000n }).kind === 'none');
  t('a co-owned Spore is not a sibling', decideFamily({ ...me2, owners: [P, Q] }, [{ ...sib, owners: [P, Q] }], { budgetLeft: 2_000_000n }).kind === 'none');
  t('a braked sibling (principal 0) is never revived', decideFamily(me2, [{ ...sib, principal: 0n, ...val(0n) }], { budgetLeft: 2_000_000n }).kind === 'none'); }
console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
