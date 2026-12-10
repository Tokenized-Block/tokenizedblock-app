/* test-child-finish-20261204.mjs -- a child whose Upgrade stopped before its last signature (live 04/12: Phil declined it, its 2.57 USDC was back
 *   in his wallet, the step record was gone, the card said it could no longer be upgraded) can finish from the wallet: the page writes a 'move'
 *   record with the typed amount, and the flow sends ONLY approve + migrateChild, capped at what the wallet holds. DOES NOT PROVE: a wallet prompt. */
import { readFileSync } from 'node:fs';
import { upgradeStepByStep, upgradeStore, UPGRADE_KEY } from './spore-setup.js';
let ok = 0, ko = 0; const t = (m, c, d = '') => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + d); } };
const P = readFileSync('spore-page.js', 'utf8');
t('page: an emptied child with no record gets a Finish button and an amount', P.includes("const finish = off && !pend;") && P.includes("b.textContent = 'Finish the upgrade';") && P.includes("resume = { v: 1, spore: me, owner, step: 'move'") && P.includes('UPGRADE_STORE.set(UPGRADE_KEY(me), resume);'));
t('page: the button is shown in every case now (never a dead end)', P.includes("{ const rw = el('div', null, 'row'); if (famt) rw.append(famt); rw.append(b); c.append(rw); }") && !P.includes("it can no longer be upgraded with what it held"));
const me = '0x264496cc303f8dbe49a241ea84cd42be8392bc80', kid = '0x41b88a74ed05ddae7539c77bc452e8d8f17215d1', F = '0xdcdf6d66d57c9d1e8a35c1a06913d3ff4c2e069a';
const child = { oldA: '0x' + '1'.repeat(40), oldB: '0x' + '2'.repeat(40), newA: '0x' + '3'.repeat(40), newB: '0x' + '4'.repeat(40) };
const run = async (typed, wallet, { noStorage = false, resumeOf = null } = {}) => {
  const mem = new Map(), store = noStorage ? upgradeStore({ getItem: () => null, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} })
    : upgradeStore({ getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) });
  const rec = { v: 1, spore: resumeOf || kid, owner: me, step: 'move', tokens: [], deltas: { usdc: String(typed), stocks: {} }, done: {} };
  store.set(UPGRADE_KEY(kid), rec); const resume = noStorage ? rec : null;
  const sent = [];
  const eth = async (m, p) => { if (m === 'eth_call') return '0x' + wallet.toString(16).padStart(64, '0'); if (m === 'eth_sendTransaction') { sent.push(p[0]); return '0x' + 'ab'.repeat(32); } if (m === 'eth_getTransactionReceipt') return { status: '0x1', blockNumber: '0x10' }; if (m === 'eth_chainId') return '0x2105'; return null; };
  let r = null, e = null; try { r = await upgradeStepByStep({ eth, read: eth, owner: me, sp: { address: kid, principal: '0' }, v16Factory: F, index: 0n, readSales: async () => ({}), child, store, resume, sleep: async () => {} }); } catch (x) { e = x; }
  return { r, e, sent, left: mem.size };
};
{ const x = await run(2571700n, 2710215n);
  t('finish: two calls only, approve then migrateChild to the v1.10 factory', x.sent.length === 2 && x.sent[0].to === '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' && x.sent[1].to === F, (x.e && x.e.message) || x.sent.length);
  t('finish: the amount typed, the child and its two NEW parents in the call', x.r && x.r.amount === 2571700n && x.sent[1].data.includes(kid.slice(2)) && x.sent[1].data.includes('3'.repeat(40)) && x.sent[1].data.includes('4'.repeat(40)) && x.sent[1].data.endsWith((2571700n).toString(16).padStart(64, '0')));
  t('finish: the record is cleared after', x.left === 0); }
{ const x = await run(5000000n, 2710215n); t('finish: never more than the wallet holds', x.r && x.r.amount === 2710215n); }
{ const x = await run(5000000n, 400000n); t('finish: under 1 USDC in the wallet: nothing sent, said why', !x.r && x.sent.length === 0 && /at least/.test(x.e && x.e.message)); }
/* live 04/12: Phil's wallet browser kept no localStorage: "no upgrade of this Spore was stopped halfway" */
{ const x = await run(2571700n, 2710215n, { noStorage: true }); t('no localStorage: the record handed in finishes it (approve + migrateChild)', x.sent.length === 2 && x.r && x.r.amount === 2571700n, (x.e && x.e.message) || ''); }
{ const x = await run(2571700n, 2710215n, { noStorage: true, resumeOf: '0x' + '9'.repeat(40) }); t('a record handed in for ANOTHER Spore is ignored: nothing sent', x.sent.length === 0 && /stopped halfway/.test(x.e && x.e.message)); }
/* 2026-12-10: the prefill read had called an encoder that does not exist (88bd5dd2, 04/12) and threw while the card was built: the call is
 *   now spRead.balanceOf, imported, and the encoder is RUN here (selector 0x70a08231 + the owner padded to 32 bytes) */
const SP = await import('./spore.js');
const bal = typeof SP.spRead.balanceOf === 'function' ? SP.spRead.balanceOf(me) : '';
t('page: hands its record to the flow, reads a comma as a decimal point, prefills from the wallet USDC', P.includes('store: UPGRADE_STORE, resume, say: tell') && P.includes("Number(String(famt.value).replace(',', '.'))")
  && P.includes("pubRpc('eth_call', [{ to: USDC, data: spRead.balanceOf(owner) }, 'latest'])") && /import \{[^}]*\bspRead\b[^}]*\} from '\.\/spore\.js';/.test(P)
  && bal === '0x70a08231' + '0'.repeat(24) + me.slice(2), bal);
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
