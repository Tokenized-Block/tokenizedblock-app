/* test-spore-heir-20261203.mjs -- USDC paid late to a moved v1.9 body follows its Spore: heirCalls (page) and forwardLate (keeper). Pure.
 *   NE PROUVE PAS: the chain itself (rehearsal-spore-v19-fork-20261202.mjs does), a real wallet's prompt, the keeper's round. */
import { readFileSync } from 'node:fs';
import { heirCalls, nameHeirs, SEL_SET_HEIR } from './spore-setup.js';
import { decideForwardLate, spData } from './spore.js';
import { verifierEnvoiSpore } from './spore-keeper.js';
import { selecteur } from './keccak.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + String(d ?? '')); } };
const A = (c) => '0x' + c.repeat(40), W = (x) => '0x' + String(x).replace(/^0x/, '').padStart(64, '0'), s8 = (s) => '0x' + selecteur(s).replace(/^0x/, '').slice(0, 8), Z = '0x' + '0'.repeat(40);
const F = A('f'), BODY = A('1'), KID = A('2'), NEW = A('3'), NEWK = A('4'), P = A('5');
/* a small chain: { 'address|calldata': word } ; anything else answers null like a node that did not read */
const chain = (o = {}) => { const m = new Map(Object.entries({
  [BODY + '|' + s8('purse()')]: W(P), [P + '|' + s8('heirFactory()')]: W(Z), [F + '|' + s8('movedTo(address)') + W(BODY).slice(2)]: W(NEW),
  [BODY + '|' + s8('childCount()')]: W('1'), [BODY + '|' + s8('children(uint256)') + W('0').slice(2)]: W(KID), [F + '|' + s8('movedTo(address)') + W(KID).slice(2)]: W(NEWK), ...o }));
  return async (_, [c]) => { const v = m.get(c.to + '|' + c.data); if (v === 'revert') throw new Error('execution reverted'); return v ?? null; }; };
const go = (o) => heirCalls({ read: chain(o), factory: F, bodies: [BODY, BODY], tries: 2, sleep: async () => {} });
{ const c = await go(); t('all moved: one call, to its own purse, naming the factory', c.length === 1 && c[0].to === P && c[0].data === SEL_SET_HEIR + W(F).slice(2) && c[0].value === '0x0', JSON.stringify(c)); }
const K = (a, s, x = '') => a + '|' + s8(s) + x;
t('F2: a child not moved yet: no call', (await go({ [K(F, 'movedTo(address)', W(KID).slice(2))]: W(Z) })).length === 0);
t('F2: a child unread: no call', (await go({ [K(F, 'movedTo(address)', W(KID).slice(2))]: null })).length === 0);
t('the body itself not moved: no call', (await go({ [K(F, 'movedTo(address)', W(BODY).slice(2))]: W(Z) })).length === 0);
t('children count unread: no call', (await go({ [K(BODY, 'childCount()')]: null })).length === 0);
t('a purse older than v1.9 (no heirFactory): no call', (await go({ [K(P, 'heirFactory()')]: 'revert' })).length === 0);
t('no purse: no call', (await go({ [K(BODY, 'purse()')]: W(Z) })).length === 0);
t('already named: no call', (await go({ [K(P, 'heirFactory()')]: W(F) })).length === 0);
{ let n = 0; const eth = async () => { n++; const e = new Error('User rejected'); e.code = 4001; throw e; };
  t('a refused last step never breaks the finished move', (await nameHeirs({ eth, read: chain(), owner: A('9'), factory: F, bodies: [BODY], sleep: async () => {} })) === 0 && n > 0); }
const E = { moved: true, braked: true, asleep: true, cash: 194000n, purse: { address: P, balance: 3000n } };
t('late USDC of a moved body goes on', decideForwardLate(E).kind === 'forwardLate' && decideForwardLate(E).amount === 197000n);
t('never a body that did not move, is not braked, or is awake', [{ moved: false }, { braked: false }, { asleep: false }].every((o) => decideForwardLate({ ...E, ...o }).kind === 'none'));
t('not for dust, not without a purse', decideForwardLate({ ...E, cash: 100n }).kind === 'none' && decideForwardLate({ ...E, purse: null }).kind === 'none' && decideForwardLate({ ...E, purse: { address: null, balance: 0n } }).kind === 'none');
/* the keeper's guard */
const bornes = { gasMaxParTx: 8000000, maxFeeWei: 10n ** 12n }, purses = { byBody: new Map([[BODY, { purse: P }]]) };
const guard = (tx = {}, prevu = {}) => { try { verifierEnvoiSpore({ chainId: 8453, gas: 200000n, maxFeePerGas: 1n, value: 0n, to: P, data: spData.forwardLate(), ...tx }, { spores: new Set([BODY]), factory: F, chainId: 8453, bornes, prevu: { kind: 'forwardLate', body: BODY, ...prevu }, purses }); return 'ok'; } catch (e) { return e.message; } };
t('guard: exactly forwardLate() on its own purse', guard() === 'ok', guard());
t('guard: another purse, another call, an unknown body or value refused', [guard({ to: A('6') }), guard({ data: spData.revive() }), guard({}, { body: KID }), guard({ value: 1n })].every((x) => x !== 'ok'));
const pg = readFileSync(new URL('./spore-page.js', import.meta.url), 'utf8');
t('page: after the move, never before', pg.split('await nameHeirs(').length === 3 && pg.indexOf('await upgradeFlow(') < pg.lastIndexOf('await nameHeirs(') && pg.indexOf('child: follow, store') < pg.indexOf('await nameHeirs('));
const kp = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8');
t('keeper: it reads heir() on chain before it sends', kp.indexOf('spRead.heir()') > 0 && kp.indexOf('spRead.heir()') < kp.indexOf('data: spData.forwardLate()'));
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
