/* test-spore-gas-20261203.mjs -- the gas ledger every Spore keeper shares: pace by size, cap by family, total a day, the 'must' actions. Pure.
 *   DOES NOT PROVE: the chain's real fees (the receipt gives them live), a real round of the live keeper. */
import { readFileSync } from 'node:fs';
import { createSporeGas, familyOf, gasClass, gasPerDay, GAS_RULES as R, LIVE_RULES } from './spore-gas.js';
import { progress } from './spore-look.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + String(d ?? '')); } };
const A = (c) => '0x' + c.repeat(40), D = 86400000;
const mk = (o = {}) => { const c = { t: 20789 * D, disk: null }; const g = createSporeGas({ now: () => c.t, read: () => c.disk && JSON.parse(c.disk), write: (x) => { c.disk = JSON.stringify(x); }, ...o }); return { c, g }; };
const bet = (o = {}) => ({ body: A('1'), family: 'f1', value: 15000000n, kind: 'bet', wei: 1500000000000n, ...o });
const doIt = (g, a) => { const r = g.check(a); if (r === null) g.spend(a); return r; };

/* classes */
t('selling, closing, claiming, late money, reveal = must', ['soloSell', 'soloClose', 'soloBuy', 'claim', 'forwardLate', 'reveal', 'sleep', 'wake'].every((k) => gasClass(k) === 'must'));
/* 2026-12-05: a Spore back above its wake line is never held asleep by its pace (0xfa1b, 93 %, was held 2 days): an empty allowance stops a bet, not a wake */
{ const g = createSporeGas({ rules: LIVE_RULES, tank: () => 10n ** 15n }); const b = '0x' + 'fa'.repeat(20), fam = '0x' + '26'.repeat(20);
  g.spend({ body: b, family: fam, kind: 'soloSell', wei: 5n * 10n ** 13n });
  t('an empty allowance holds a bet', g.check({ body: b, family: fam, value: 5742982n, kind: 'bet', wei: 2n * 10n ** 12n }) !== null);
  t('but never its wake', g.check({ body: b, family: fam, value: 5742982n, kind: 'wake', wei: 2n * 10n ** 12n }) === null); }
t('grow, breed, the first purse = birth; a later fundPurse, a bet, a tool = life', gasClass('grow') === 'birth' && gasClass('breed') === 'birth' && gasClass('fundPurse', 'make purse 0x1') === 'birth'
  && ['fundPurse', 'bet', 'soloFund', 'approvePayment', 'feed', 'pull'].every((k) => gasClass(k) === 'life'));
/* family */
{ const by = new Map([[A('1'), { owners: [A('a')] }], [A('2'), { owners: [A('b')] }], [A('3'), { owners: [A('1'), A('2')] }], [A('4'), { owners: [A('1'), A('1')] }], [A('5'), { owners: [A('5')] }]]);
  t('a child belongs to the people behind its parents', familyOf(A('3'), by) === A('a') + '+' + A('b') && familyOf(A('4'), by) === A('a'));
  t('one person, one family for all its Spores', familyOf(A('1'), by) === familyOf(A('4'), by));
  t('a loop or an unknown body never hangs nor throws', familyOf(A('5'), by) === '' && familyOf(A('9'), by) === A('9') && familyOf(null, by) === ''); }
/* pace */
t('0.1 % of its value a day, never under 0.01 USDC', gasPerDay(100000000n) === 100000n * R.weiPerUsdcUnit && gasPerDay(2000000n) === 10000n * R.weiPerUsdcUnit && gasPerDay(null) === 10000n * R.weiPerUsdcUnit);
{ const { c, g } = mk({ rules: { lifeDay: 10n ** 18n } }); let n = 0; while (doIt(g, bet()) === null && n < 1000) n++;
  const full = Number(gasPerDay(15000000n) * R.keepDays / 1500000000000n);
  t('a new Spore starts with a full allowance, then waits', n === full && /pace of its size/.test(g.check(bet())), n + ' / ' + full);
  t('its card has the time it goes on', g.waitOf(A('1')) && new Date(g.waitOf(A('1')).until).getTime() > c.t);
  const u = new Date(g.waitOf(A('1')).until).getTime(); c.t = u - 5000; t('not before', g.check(bet()) !== null); c.t = u + 5000; t('at that time it goes', g.check(bet()) === null);
  let m = 0; c.t += 1 * D; while (doIt(g, bet()) === null && m < 1000) m++; t('then a day gives a day', m >= 5 && m <= 8, m);
  t('a sale never waits for its allowance', g.check(bet({ kind: 'soloSell' })) === null && g.check(bet({ kind: 'claim' })) === null);
  t('a birth does not use the allowance', g.check(bet({ kind: 'grow', wei: 28000000000000n })) === null); }
{ const { c, g } = mk(); g.spend(bet({ kind: 'soloSell', wei: 60000000000000n })); t('a must can overdraw it: the next life action waits', g.check(bet()) !== null); c.t += 60 * D; t('and it comes back', g.check(bet()) === null); }
{ const { c, g } = mk(); const big = bet({ value: 1000000n, wei: 100000000000000n }); t('a cost over a full allowance goes when it is full', doIt(g, big) === null && g.check(big) !== null); c.t += 40 * D; t('never stuck for ever', g.check(big) === null); }
/* nobody lives on the platform's gas */
{ const { c, g } = mk(), grow = bet({ kind: 'grow', wei: 28000000000000n }); let n = 0; while (doIt(g, grow) === null) n++;
  t('a family that does not pay: 0.0003 ETH, a whole birth fits', n === 10 && /starter gas is used/.test(g.check(grow)), n);
  g.spend(bet({ body: A('9'), kind: 'grow', wei: 20000000000000n }));   /* its very last wei */
  t('another Spore of that family neither; another family yes', g.check(bet({ body: A('2') })) !== null && g.check(bet({ body: A('3'), family: 'f2' })) === null);
  c.t += 400 * D; t('it never comes back with time, nor with a restart', g.check(grow) !== null && mk({ read: () => JSON.parse(c.disk) }).g.check(grow) !== null);
  t('its first purse is still made; a later refill waits', g.check(bet({ kind: 'fundPurse', quoi: 'make purse 0x1', wei: 5000000000000n })) === null && g.check(bet({ kind: 'fundPurse' })) !== null);
  t('once its purse pays it goes on', g.check({ ...grow, bill: true }) === null);
  let m = 0; while (doIt(g, bet({ kind: 'claim', wei: 6000000000000n })) === null && m < 99) m++; t('its must actions: 0.00006 ETH a day', m === 10, m);
  t('what pays the gas back is never held', g.check(bet({ kind: 'payGas', bill: true })) === null); c.t += D; t('the next day a must goes again', g.check(bet({ kind: 'claim' })) === null); }
{ const { g } = mk(); let n = 0; for (let f = 0; f < 1000; f++) { if (doIt(g, bet({ kind: 'grow', family: 'x' + f, wei: 28000000000000n })) !== null) break; n++; } t('1,000 wallets that do not pay: 0.0012 ETH a day in all', n === 42, n);
  t('a paying family still lives that day', g.check(bet({ body: A('7'), family: 'payer', bill: true })) === null); }
{ const { g } = mk({ rules: { birthDay: 10n ** 18n } }), grow = bet({ kind: 'grow', wei: 28000000000000n, bill: true }); let n = 0; while (doIt(g, grow) === null) n++;
  t('a paying Spore is advanced 0.0006 ETH at most, then waits', n === 21 && /fees to pay first/.test(g.check(grow)) && g.owed(A('1')) <= R.owedMax, n);
  g.spend({ ...grow, wei: R.owedMax - g.owed(A('1')) });   /* exactly at its limit */
  t('its purse may still be filled to pay', g.check(bet({ kind: 'bet', bill: true })) !== null && g.check(bet({ kind: 'fundPurse', bill: true })) === null);
  while (doIt(g, bet({ kind: 'claim', wei: 6000000000000n, bill: true })) === null); t('late, its must used: the payment itself still goes', g.check(bet({ kind: 'claim', wei: 6000000000000n, bill: true })) !== null && ['payGas', 'collect', 'convert'].every((kind) => g.check(bet({ kind, wei: 6000000000000n, bill: true })) === null));
  g.paid(A('1'), 300000000000000n); t('paid: it goes on', g.check(grow) === null); }
{ const { g } = mk(), b = bet({ kind: 'breed', wei: 100000000000000n }); g.spend({ ...b, bill: [A('1'), null] });
  t('a birth with one paying parent: half owed, half on the starter', g.owed(A('1')) === 50000000000000n && g.state().starterTodayWei === '50000000000000');
  g.spend({ ...b, bill: [A('1'), null], wei: -40000000000000n }); t('the receipt corrects both', g.owed(A('1')) === 30000000000000n && g.state().starterTodayWei === '30000000000000'); }
t('a vault of no Spore: as before', mk().g.check({ body: null, family: 'o', kind: 'trade', wei: 6000000000000n }) === null);
/* family and total */
{ const { g } = mk(); let n = 0; for (let i = 0; i < 5000; i++) { if (doIt(g, bet({ body: '0x' + i.toString(16).padStart(40, '0') })) !== null) break; n++; }
  t('100s of Spores of one family stop at the family cap', BigInt(n) * 1500000000000n <= R.lifeDay && n >= 99, n);
  t('another family still acts', g.check(bet({ body: A('2'), family: 'f2' })) === null); }
const NOCREDIT = { rules: { starter: 10n ** 18n, starterDay: 10n ** 18n } };   /* the older bounds alone */
{ const { g } = mk(NOCREDIT); let n = 0; while (doIt(g, bet({ kind: 'grow', wei: 28000000000000n })) === null) n++; t('births: 0.001 ETH a family a day', n === 35, n); }
{ const { c, g } = mk(NOCREDIT); let n = 0; for (let f = 0; f < 10000; f++) { if (doIt(g, bet({ kind: 'grow', family: 'x' + f, wei: 28000000000000n })) !== null) break; n++; }
  t('any number of wallets: 0.003 ETH a day in all', BigInt(n) * 28000000000000n <= R.totalDay && n === 107, n);
  t('claims and sales go on after that', g.check(bet({ kind: 'claim' })) === null);
  t('up to their own last bound', g.check(bet({ kind: 'claim', wei: 2100000000000000n })) !== null);
  c.t += D; t('a new day starts at 0', g.check(bet({ kind: 'grow', family: 'y', wei: 28000000000000n })) === null); }
t('the keeper low on gas: only must', mk().g.check(bet({ balance: R.lowWei - 1n })) !== null && mk().g.check(bet({ kind: 'soloSell', balance: 1n })) === null && mk().g.check(bet({ balance: R.lowWei })) === null && mk().g.check(bet({ balance: null })) === null);
{ const { g } = mk(); while (doIt(g, bet({ kind: 'grow', wei: 28000000000000n })) === null); t('a birth that waits is said as a birth (it stops no bet, no tool)', g.waitOf(A('1')).kind === 'birth' && g.check(bet()) === null); }
{ const { g } = mk(), u = (o = {}) => ({ body: null, family: A('7'), kind: 'trade', wei: 6000000000000n, ...o }); let n = 0; while (doIt(g, u()) === null) n++;
  t('the own agent of a user: a daily cap by person, no pace by size', n === 25, n); t('its sales and stops go on', g.check(u({ kind: 'soloSell' })) === null); t('another user still buys', g.check(u({ family: A('8') })) === null); t('no jar is kept for it', g.state().spores === 0); }
/* receipt, restart */
{ const { c, g } = mk(); g.spend(bet({ wei: 5000n })); g.spend(bet({ wei: -2000n, at: c.t })); t('the receipt corrects the estimate', g.state().totalWei === '3000');
  const g2 = createSporeGas({ now: () => c.t, read: () => JSON.parse(c.disk) }); t('a restart forgets nothing', g2.state().totalWei === '3000' && g2.state().spores === 1);
  c.t += D; g.spend(bet({ wei: -1000n, at: c.t - D })); t('yesterday corrected today never gives credit', g.state().totalWei === '0'); }
t('an unreadable file starts clean', createSporeGas({ read: () => ({ day: 1, total: 'x' }) }).state().totalWei === '0' && createSporeGas({ read: () => { throw new Error('disk'); }, write: () => { throw new Error('disk'); } }).spend(bet()) === undefined);
/* the wiring */
const k = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8'), s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('keeper: asked before the nonce and the signature, counted after the send', k.indexOf('gaz.check({') > 0 && k.indexOf('gaz.check({') < k.indexOf('signerEip1559(tx, cle)') && k.indexOf('if (g) gaz.spend(g)') > k.indexOf("envoi('eth_sendRawTransaction'"));
t('server: one ledger for every Spore keeper and their vaults', s.split('createSporeGas({').length === 2 && s.includes('({ gaz: gazSpores, cle:') && s.split('...gazVaults,').length === 4);
{ const sp = { revealed: true, picks: [1], grown: 1, vaults: [], betAdmitted: true, betPerBet: '100000', cash: '5000000', gasWait: { why: 'x', until: '2026-12-03T10:00:00.000Z' } };
  t('card: it says when it goes on', /goes on around 2026-12-03 10:00 UTC/.test(progress(sp, { bets: true }).next)); t('card: no line without a wait', !/fees/.test(progress({ ...sp, gasWait: null }, { bets: true }).next)); }
/* game831: LIVE, no starter credit (Phil: "users add it themselves") */
{ const P = A('a'), tanks = new Map(), { c, g } = mk({ rules: LIVE_RULES, tank: (p) => tanks.get(p) || 0n }), grow = bet({ family: P, kind: 'grow', wei: 28000000000000n });
  t('live: no starter credit at all', LIVE_RULES.starter === 0n && LIVE_RULES.starterDay === 0n && g.starterLeft(P) === 0n);
  t('live: a new family with no gas: its grow waits, and says why', /has no gas yet: add gas for your family/.test(g.check(grow)) && g.state().starterTodayWei === '0');
  t('live: its reveal and its sale still go (must)', g.check(bet({ family: P, kind: 'reveal', wei: 2000000000000n })) === null && g.check(bet({ family: P, kind: 'soloSell', wei: 2000000000000n })) === null);
  t('live: its first purse is made', g.check(bet({ family: P, kind: 'fundPurse', quoi: 'make purse 0x1', wei: 5000000000000n })) === null);
  t('live: when its purse pays, it goes', g.check({ ...grow, bill: true }) === null);
  tanks.set(P, 200000000000000n); t('live: once its person adds gas, it goes, on their gas', doIt(g, grow) === null && g.tankOwed(P) === 28000000000000n && g.state().starterTodayWei === '0');
  t('live: another family is never carried by that reserve', /has no gas yet/.test(g.check(bet({ body: A('2'), family: A('b'), kind: 'grow', wei: 28000000000000n }))));
  t('live: the card says what to do', /no gas yet. Add some in your gas account/.test(progress({ revealed: true, picks: [1], grown: 1, vaults: [], cash: '5000000', gasWait: { why: 'its family has no gas yet: add gas for your family or let its purse pay', until: '2026-12-03T10:00:00.000Z' } }, {}).next)); }
{ const s2 = readFileSync('serveur-web.js', 'utf8'); t('live: the server uses LIVE_RULES', s2.includes('createSporeGas({ rules: SPORE_GAS_LIVE_RULES') && s2.includes("LIVE_RULES as SPORE_GAS_LIVE_RULES } from './spore-gas.js'"));
  t('live: the page no longer promises a starter credit', !/starter credit/i.test(readFileSync('spore.html', 'utf8'))); }
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
