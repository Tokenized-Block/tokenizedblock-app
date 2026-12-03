/* test-child-finish-20261204.mjs -- a child whose Upgrade stopped before its last signature (live 04/12: Phil declined it, its 2.57 USDC was back
 *   in his wallet, the step record was gone, the card said it could no longer be upgraded) can finish from the wallet: the page writes a 'move'
 *   record with the typed amount, and the flow sends ONLY approve + migrateChild, capped at what the wallet holds. DOES NOT PROVE: a wallet prompt. */
import { readFileSync } from 'node:fs';
import { upgradeStepByStep, upgradeStore, UPGRADE_KEY } from './spore-setup.js';
let ok = 0, ko = 0; const t = (m, c, d = '') => { if (c) ok++; else { ko++; console.log('KO  ' + m + ' ' + d); } };
const P = readFileSync('spore-page.js', 'utf8');
t('page: an emptied child with no record gets a Finish button and an amount', P.includes("const finish = off && !pend;") && P.includes("b.textContent = 'Finish the upgrade';") && P.includes("UPGRADE_STORE.set(UPGRADE_KEY(me), { v: 1, spore: me, owner, step: 'move'"));
t('page: the button is shown in every case now (never a dead end)', P.includes("{ const rw = el('div', null, 'row'); if (famt) rw.append(famt); rw.append(b); c.append(rw); }") && !P.includes("it can no longer be upgraded with what it held"));
const me = '0x264496cc303f8dbe49a241ea84cd42be8392bc80', kid = '0x41b88a74ed05ddae7539c77bc452e8d8f17215d1', F = '0xdcdf6d66d57c9d1e8a35c1a06913d3ff4c2e069a';
const child = { oldA: '0x' + '1'.repeat(40), oldB: '0x' + '2'.repeat(40), newA: '0x' + '3'.repeat(40), newB: '0x' + '4'.repeat(40) };
const run = async (typed, wallet) => {
  const mem = new Map(), store = upgradeStore({ getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) });
  store.set(UPGRADE_KEY(kid), { v: 1, spore: kid, owner: me, step: 'move', tokens: [], deltas: { usdc: String(typed), stocks: {} }, done: {} });
  const sent = [];
  const eth = async (m, p) => { if (m === 'eth_call') return '0x' + wallet.toString(16).padStart(64, '0'); if (m === 'eth_sendTransaction') { sent.push(p[0]); return '0x' + 'ab'.repeat(32); } if (m === 'eth_getTransactionReceipt') return { status: '0x1', blockNumber: '0x10' }; if (m === 'eth_chainId') return '0x2105'; return null; };
  let r = null, e = null; try { r = await upgradeStepByStep({ eth, read: eth, owner: me, sp: { address: kid, principal: '0' }, v16Factory: F, index: 0n, readSales: async () => ({}), child, store, sleep: async () => {} }); } catch (x) { e = x; }
  return { r, e, sent, left: mem.size };
};
{ const x = await run(2571700n, 2710215n);
  t('finish: two calls only, approve then migrateChild to the v1.10 factory', x.sent.length === 2 && x.sent[0].to === '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913' && x.sent[1].to === F, (x.e && x.e.message) || x.sent.length);
  t('finish: the amount typed, the child and its two NEW parents in the call', x.r && x.r.amount === 2571700n && x.sent[1].data.includes(kid.slice(2)) && x.sent[1].data.includes('3'.repeat(40)) && x.sent[1].data.includes('4'.repeat(40)) && x.sent[1].data.endsWith((2571700n).toString(16).padStart(64, '0')));
  t('finish: the record is cleared after', x.left === 0); }
{ const x = await run(5000000n, 2710215n); t('finish: never more than the wallet holds', x.r && x.r.amount === 2710215n); }
{ const x = await run(5000000n, 400000n); t('finish: under 1 USDC in the wallet: nothing sent, said why', !x.r && x.sent.length === 0 && /at least/.test(x.e && x.e.message)); }
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
