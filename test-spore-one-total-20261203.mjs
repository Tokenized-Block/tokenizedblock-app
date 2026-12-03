/* test-spore-one-total-20261203.mjs -- game814: one number for one Spore, and children told apart. Pure parts of the pages, executed on /api/spores shapes.
 *   DOES NOT PROVE: the drawing (seen in a browser after the release). */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0; const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
const node = () => { const n = { kids: [], style: {}, className: '', setAttribute() {}, append(...k) { n.kids.push(...k); } }; Object.defineProperty(n, 'text', { get: () => (n.textContent || '') + n.kids.map((k) => (typeof k === 'string' ? k : k.text)).join('') }); return n; };
globalThis.document = { createElement: node, createElementNS: node, createTextNode: (x) => x, querySelector: () => null, querySelectorAll: () => [] };
const { tilesBox } = await import('./spore-look.js'); const { ledgerOf } = await import('./spore-ledger.js'); const { kidName } = await import('./family.js').catch((e) => { console.log('family.js', e.message); return {}; });
const sp = { address: '0x' + '1'.repeat(40), revealed: true, picks: [1], cash: '41716', engaged: '400000', purse: { address: '0x' + '2'.repeat(40), balance: '79000' }, vaults: [{ address: '0x' + '3'.repeat(40), usdc: '0', value: '1260000', priced: true, status: 1 }] };
const box = tilesBox(sp, ['METAc']).text, w = Number(ledgerOf(sp, []).worth) / 1e6;
t('the total on the card is the account\'s worth', box.includes('Total $' + w.toFixed(2)), box + ' / ' + w);
t('its open bets and its purse are named', /0\.40 in open bets/.test(box) && /0\.0?8 in its purse/.test(box), box);
t('nothing about bets or a purse it does not have', !/open bets|purse/.test(tilesBox({ ...sp, engaged: '0', purse: { address: null, balance: '0' } }, ['METAc']).text));
if (kidName) { const k = (a, b, o = {}) => ({ address: '0x' + a.repeat(40), isChild: true, bornAt: b, ...o }), L = [k('b', 20), k('a', 10), k('c', 5, { movedTo: '0x' + 'a'.repeat(40) })];
  t('two living children are told apart by birth', kidName(L[1], L) === 'first child' && kidName(L[0], L) === 'second child');
  t('one child is just the child', kidName(L[1], [L[1]]) === 'child'); } else t('kidName exported', false);
t('pill and graph read the same worth', (readFileSync('spore-page.js', 'utf8').match(/usd\(worth\(/g) || []).length === 2);
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
