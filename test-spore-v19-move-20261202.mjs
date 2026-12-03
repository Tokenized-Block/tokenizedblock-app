/* test-spore-v19-move-20261202.mjs -- a Spore with open bets moves at once and says where they are paid, a child waits for its own, and an earlier body is never revived nor refilled.
 *   NE PROUVE PAS: the keeper's round against a node (the rehearsal does), a real wallet. */
import { upgradeWait, upgradeBets, upgradeFlow } from './spore-look.js';
import { decideReviveSelf, decideRevive, decideBody } from './spore.js';
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + String(d ?? '')); } };
const A = (c) => '0x' + c.repeat(40), ME = A('9'), K = A('8'), S = (c, o = {}) => ({ address: A(c), owners: [ME], revealed: true, dna: '0x' + '7'.repeat(64), principal: 5000000n, keeper: K, cash: 2000000n, vaults: [], picks: [1], pickCount: 1, ...o });
t('0.40 in open bets: waits, says how much', /0.40 USDC is still in open bets/.test(upgradeWait(S('1', { betsOpen: '400000' }))));
t('no open bet: moves', upgradeWait(S('1', { betsOpen: '0' })) === null);
t('unread bets: waits, never taken for none', upgradeWait(S('1', { betsOpen: null })) !== null);
t('a braked Spore (stopped halfway) always goes on', upgradeWait(S('1', { principal: '0', betsOpen: '400000' })) === null);
let n = 0, e = null; try { await upgradeFlow({ eth: async () => { n++; }, owner: ME, sp: S('1', { betsOpen: '400000' }), text: '5', v16Factory: A('b'), factory: A('c'), planUpgrade: () => { n++; throw new Error('plan reached'); }, onBase: async () => { n++; return true; }, readSales: async () => { n++; } }); } catch (x) { e = x; }
t('the flow goes on with open bets', n > 0 && e && e.message === 'plan reached', e && e.message);
t('the card says where they are paid', /0.40 USDC is in open bets/.test(upgradeBets(S('1', { betsOpen: '400000' })) || ''));
t('no line without a bet, unread, or once braked', [{ betsOpen: '0' }, { betsOpen: null }, {}, { principal: '0', betsOpen: '400000' }].every((o) => upgradeBets(S('1', o)) === null));
const br = { braked: true, principal: 0n };
t('a braked body with 2 USDC is revived', decideReviveSelf(S('1', br)).kind === 'revive', decideReviveSelf(S('1', br)).why);
t('not once it lives in a new body', decideReviveSelf(S('1', { ...br, moved: true })).kind === 'none');
const me = S('2', { cash: 8000000n }), give = (o) => decideRevive(me, [me, S('1', { ...br, cash: 500000n, ...o })], { budgetLeft: 1000000n, room: 1000000n });
t('a braked sibling is refilled', give({}).kind === 'give', give({}).why); t('never its earlier body', give({ moved: true }).kind === 'none');
t('nothing is ever done to a moved body', decideBody(S('1', { moved: true, asleep: true }), 100, 1000).why === 'it lives in its new body');
const srv = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8'), kp = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8');
t('the v1.8 keeper stops its bets once v1.9 is served, the v1.9 one once v1.10 is (game832)', srv.split('plusDeParis: () =>').length === 3 && srv.includes('SPORE_FACTORY_V19_BLOCK || 0)), plusDeParis: () => { try { return !!keeperSpore110;') && srv.includes("SPORE_FACTORY_V18_BLOCK || 0)), plusDeParis") && kp.includes('parieurs.length && !plusDeParis()'));
console.log(ok + ' ok, ' + ko + ' KO'); process.exitCode = ko ? 1 : 0;
