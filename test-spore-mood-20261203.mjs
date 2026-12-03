/* test-spore-mood-20261203.mjs -- each mood comes from its fact, and from nothing else */
import { moodOf, births } from './spore-mood.js';
let ok = 0, ko = 0; const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
const now = Date.parse('2026-12-03T12:00:00Z'), at = (h) => new Date(now - h * 3600000).toISOString(), sp = (a, o = {}) => ({ address: a, revealed: true, engaged: '0', ledger: { result: '-100000' }, ...o });
const G = (s, w, tx, h, usdc = 1) => ({ kind: 'gift', spore: s, with: w, tx, at: at(h), usdc }), id = (s, o = {}) => (moodOf(s, { now, ...o }) || {}).id;
const birth = [G('0xA', '0xc', '0x1', 5), G('0xb', '0xC', '0x1', 5)];
t('a birth = two givers in one transaction', births(birth).length === 1 && births([G('0xa', '0xc', '0x1', 5), G('0xa', '0xc', '0x1', 5)]).length === 0 && births([G('0xa', '0xc', '0x1', 5), G('0xb', '0xc', '0x2', 5)]).length === 0);
t('the child, and both parents', id(sp('0xc'), { events: birth }) === 'newborn' && id(sp('0xa'), { events: birth }) === 'proud' && id(sp('0xb'), { events: birth }) === 'proud');
t('a day later it is over', id(sp('0xc'), { events: [G('0xa', '0xc', '0x1', 25), G('0xb', '0xc', '0x1', 25)] }) === 'down');
t('an open bet before pride, with its amount', moodOf(sp('0xa', { engaged: '400000' }), { now, events: birth }).why === '0.40 USDC in open bets');
t('a fresh wait first; 6 hours later no more', id(sp('0xa', { engaged: '1' }), { decisions: [{ spore: '0xA', decision: 'wait', stock: 'META', at: at(1) }] }) === 'careful' && id(sp('0xa'), { decisions: [{ spore: '0xA', decision: 'wait', at: at(7) }] }) === 'down');
t('only its LAST decision counts', id(sp('0xa'), { decisions: [{ spore: '0xa', decision: 'wait', at: at(2) }, { spore: '0xa', decision: 'go', at: at(1) }] }) === 'down');
t('one gift: grateful, with its amount', moodOf(sp('0xc'), { now, events: [G('0xa', '0xc', '0x1', 2, 0.1)] }).why === 'its family gave it 0.10 USDC');
t('asleep before all', id(sp('0xa', { asleep: true, engaged: '5' })) === 'asleep');
t('up, down, flat', id(sp('0xa', { ledger: { result: '200000' } })) === 'happy' && id(sp('0xa')) === 'down' && id(sp('0xa', { ledger: { result: '0' } })) === 'calm');
t('nothing known: nothing said', moodOf(sp('0xa', { ledger: null }), { now }) === null && moodOf({ revealed: false }) === null);
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
