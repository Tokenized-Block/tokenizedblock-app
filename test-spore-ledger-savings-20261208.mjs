// test-spore-ledger-savings-20261208.mjs -- a purse's loan to the savings vault stays the Spore's money.
// Seen live 08/12: tx 0x8749a5e3… sent 1.778477 USDC from Spore 0x8ecf…'s purse to SAVINGS (shares minted back, USDC on to Morpho Blue);
// the family page told it as an unexplained "out" and the account left it out of the Spore's worth (purse.lent 1.778845 not counted).
// Bound: the pure account and story; the purse.lent read itself is the keeper's.
import { ledgerOf, storyOf } from './spore-ledger.js';
import { SPORE_V111_KIT } from './spore-v111-kit.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO ' + m + ' ' + String(d ?? '')); } };
const SAV = SPORE_V111_KIT.args.SAVINGS.toLowerCase(), BLUE = '0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb';
const SP = '0x8ecfc4df526a959162df7f52fd57a5190b0132b6', PURSE = '0xf15c20fc0415ca9ce2f012d690fd7f7f0af31f04', OWNER = '0x' + 'a'.repeat(40);
const sp = { address: SP, owners: [OWNER], cash: '0', engaged: '0', purse: { address: PURSE, balance: '150000', lent: '1778845' }, vaults: [] };
const rows = [
  { tx: '0x01', li: '0x0', b: 1, from: OWNER, to: SP, v: '5000000' },                 // put in 5
  { tx: '0x02', li: '0x0', b: 2, from: SP, to: PURSE, v: '1928477' },                 // inner: body -> purse (not told)
  { tx: '0x8749', li: '0x1', b: 3, from: PURSE, to: SAV, v: '1778477' },              // lent
  { tx: '0x04', li: '0x2', b: 4, from: BLUE, to: PURSE, v: '100000' },                // a later withdrawal through Morpho Blue
];
const savings = new Set([SAV, BLUE]);
const L = ledgerOf(sp, rows, { savings }), L0 = ledgerOf(sp, rows, {});
t('lent is no other out', L.otherOut === '0', L.otherOut);
t('a withdrawal is not put in', L.putIn === '5000000', L.putIn);
t('worth counts purse.lent', L.worth === '1928845', L.worth);
t('without the savings set it was miscounted', L0.putIn === '5100000' && L0.otherOut === '1778477');
const S = storyOf([sp], rows, { savings });
t('story says lent', S.some((e) => e.tx === '0x8749' && e.kind === 'lent'), JSON.stringify(S));
t('story says unlent', S.some((e) => e.tx === '0x04' && e.kind === 'unlent'));
t('no out left', !S.some((e) => e.kind === 'out'));
t('the first money is still born', S.find((e) => e.tx === '0x01').kind === 'born');
console.log(`spore-ledger-savings: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
