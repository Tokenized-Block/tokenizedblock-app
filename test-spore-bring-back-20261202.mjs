/* test-spore-bring-back-20261202.mjs -- planBringBack: the money of earlier bodies goes to the family in one batch. Pure.
 *   NE PROUVE PAS: the chain accepts the batch (each withdrawAll is simulated live, apart). */
import { planBringBack } from './spore-setup.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + JSON.stringify(d ?? null, (k, v) => (typeof v === 'bigint' ? String(v) : v))); } };
const A = (c) => '0x' + c.repeat(40), ME = A('9'), O1 = { address: A('1'), owners: [ME], movedTo: A('a') }, O2 = { address: A('2'), owners: [ME], movedTo: A('b') };
const S = (c, owners, cash, o = {}) => ({ address: A(c), owners, cash: String(cash), revealed: true, asleep: false, principal: '1000000', vaults: [], ...o });
const big = S('a', [ME], 8000000), small = S('b', [ME], 2000000), kid = S('c', [A('a'), A('b')], 4000000), alien = S('d', [A('7'), A('8')], 1000), mixed = S('e', [A('a'), A('8')], 1000);
const old = [{ sp: O1, v: 394000n }, { sp: O2, v: 100000n }], all = [O1, O2, big, small, kid, alien, mixed];
{ const p = planBringBack({ owner: ME, old, spores: all }); t('to the child of this family, exact sum, withdrawals first, transfer last', p.target === A('c') && p.child && p.total === 494000n && p.calls.length === 3 && p.calls[0].to === A('1') && p.calls[2].data === '0xa9059cbb' + '0'.repeat(24) + 'c'.repeat(40) + (494000).toString(16).padStart(64, '0'), p); }
t('never to a child shared with somebody else', planBringBack({ owner: ME, old, spores: [big, small, alien, mixed] }).target === A('b'));
t('a sleeping or moved child is skipped', planBringBack({ owner: ME, old, spores: [big, small, { ...kid, asleep: true }] }).target === A('b'));
t('an earlier body shared with another person is left alone', planBringBack({ owner: ME, old: [{ sp: { ...O1, owners: [ME, A('8')] }, v: 394000n }], spores: all }) === null);
t('dust, or nobody alive: nothing offered', planBringBack({ owner: ME, old: [{ sp: O1, v: 9999n }], spores: all }) === null && planBringBack({ owner: ME, old, spores: [alien] }) === null);
{ const pg = (await import('node:fs')).readFileSync(new URL('./spore-page.js', import.meta.url), 'utf8'), i = pg.indexOf("'collect', async (t) =>"), k = pg.indexOf('SP_SEL.asleep', i), n = pg.indexOf('await sendPlan(', i); t('the page reads the target alive on chain before it opens the wallet', i > 0 && k > i && k < n); }
t('a living body is never emptied', planBringBack({ owner: ME, old: [{ sp: big, v: 8000000n }], spores: all }) === null);
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
