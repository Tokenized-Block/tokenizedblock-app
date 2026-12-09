/* REHEARSAL 2026-12-09, LOCAL Base fork only (owner: "make the brake one signature, with a fork test").
 *   One REAL Spore with two REAL children (factory v1.11) is braked twice from the same fork state:
 *     A. the steps the page signed until now: reclaim(child) for each child, then withdrawAll(), one transaction each;
 *     B. the SAME calls (planBrake, the page's own builder) as ONE transaction from the owner's account, run in order, all or nothing
 *        (a 7702-style account: the Batch executor's code is put on the owner's address with anvil_setCode, the stand-in for a wallet's
 *        wallet_sendCalls 2.0.0 atomic batch, which anvil cannot answer).
 *   What comes back to the owner (every Transfer to it, per token, read from the receipts of OUR transactions) must be the same.
 *   Witnesses: the calls in the wrong order (withdrawAll first) must NOT give the same; a failing call in the middle must revert the
 *   whole batch (nothing moved, the Spore not braked). The page's own pre-check (one eth_simulateV1 of the sequence) is asked too.
 *   Run: node rehearsal-spore-brake-batch-fork-20261209.mjs http://127.0.0.1:9549 <Batch runtime bytecode file>
 *   DOES NOT PROVE: a real wallet's prompt, a real wallet_sendCalls batch on mainnet. Nothing is signed; mainnet is only read. */
import fs from 'node:fs';
import { planBrake } from './spore-setup.js';
import { selecteur, topic } from './keccak.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9549';
const CODE = fs.readFileSync(process.argv[3], 'utf8').trim();
/* copied from /api/spores on 09/12 (factory 0x0f882e1e…470e), then each link checked on chain below */
const P = '0xb5cc9c9962be73edfc9edd46a988df893cb94df3', KIDS = ['0x8ecfc4df526a959162df7f52fd57a5190b0132b6', '0xebaf235e69080c69b2220df04918eb7a1fb5a7b5'];
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', TRANSFER = topic('Transfer(address,address,uint256)');
let id = 0, ok = 0, ko = 0;
const rpcAt = async (url, method, params = []) => { const r = await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw Object.assign(new Error(r.error.message), { data: r.error.data }); return r.result; };
const rpc = (m, p) => rpcAt(RPC, m, p);
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d ? '  -- ' + d : '')); };
const pad = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0'), f6 = (x) => (Number(x) / 1e6).toFixed(6);
const call = (to, s, a = '') => rpc('eth_call', [{ to, data: selecteur(s) + a }, 'latest']);
const A = async (...x) => '0x' + (await call(...x)).slice(26, 66), W = async (...x) => BigInt((await call(...x)).slice(0, 66));

const OWNER = await A(P, 'owners(uint256)', pad('0'));
const kidOwns = async (k) => [await A(k, 'owners(uint256)', pad('0')), await A(k, 'owners(uint256)', pad('1')).catch(() => '0x')].includes(P);
t('the Spore\'s owner read on chain, both children count it as a parent', /^0x[0-9a-f]{40}$/.test(OWNER) && (await kidOwns(KIDS[0])) && (await kidOwns(KIDS[1])), OWNER);
t('the Spore is not braked yet on the fork', (await W(P, 'braked()')) === 0n);
const pl = planBrake({ address: P }, KIDS.map((address) => ({ address })));
t('planBrake: [reclaim child 1, reclaim child 2, withdrawAll], all to the Spore', pl.ok && pl.calls.length === 3 && pl.calls.every((c) => c.to === P)
  && pl.calls[0].data === selecteur('reclaim(address)') + pad(KIDS[0]) && pl.calls[2].data === selecteur('withdrawAll()'));
await rpc('anvil_impersonateAccount', [OWNER]); await rpc('anvil_setBalance', [OWNER, '0xde0b6b3a7640000']);

/* the page's pre-check, on mainnet (read only) and on the fork: ONE eth_simulateV1 of the whole sequence from the owner */
const simule = async (url, calls) => { const s = await rpcAt(url, 'eth_simulateV1', [{ blockStateCalls: [{ calls: calls.map((c) => ({ from: OWNER, ...c })) }], validation: false }, 'latest']); return s[0].calls.map((c) => c.status); };
try { const st = await simule('https://mainnet.base.org', pl.calls); t('mainnet (read only): the page\'s simulation accepts the 3 calls together', st.join() === '0x1,0x1,0x1', st.join()); }
catch (e) { t('mainnet simulation answered', false, e.message); }

const send = async (from, to, data) => { const h = await rpc('eth_sendTransaction', [{ from, to, data, value: '0x0', gas: '0x1c9c380' }]); let r = null; for (let i = 0; i < 30 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine', []); } return r; };
/* what came back to the owner, per token, from the receipts of OUR transactions (tx.from = the owner, checked) */
const back = (receipts) => { const m = {}; for (const r of receipts) for (const l of r.logs || []) if (l.topics[0] === TRANSFER && l.topics.length === 3 && '0x' + l.topics[2].slice(26) === OWNER) m[l.address.toLowerCase()] = (m[l.address.toLowerCase()] || 0n) + BigInt(l.data); return m; };
const show = (m) => Object.entries(m).map(([k, v]) => (k === USDC ? 'USDC ' + f6(v) : '…' + k.slice(-6) + ' ' + v)).join(', ') || 'nothing';
const same = (a, b) => JSON.stringify(Object.entries(a).sort().map(([k, v]) => [k, String(v)])) === JSON.stringify(Object.entries(b).sort().map(([k, v]) => [k, String(v)]));
/* the Batch call: execute((address,uint256,bytes)[]) */
const enc = (calls) => { const w = (x) => BigInt(x).toString(16).padStart(64, '0'); const parts = calls.map((c) => { const d = c.data.slice(2); return pad(c.to) + w(c.value || 0) + w(96) + w(d.length / 2) + d.padEnd(Math.ceil(d.length / 64) * 64, '0'); });
  let off = 32 * calls.length; const heads = parts.map((p) => { const h = w(off); off += p.length / 2; return h; }); return selecteur('execute((address,uint256,bytes)[])') + w(32) + w(calls.length) + heads.join('') + parts.join(''); };
const batch = async (calls) => { await rpc('anvil_setCode', [OWNER, CODE]); const r = await send(OWNER, OWNER, enc(calls)); await rpc('anvil_setCode', [OWNER, '0x']); return r; };

/* A and B must run at the SAME time: the Spore's lent savings earn by the second, so steps mined in later blocks than the batch give a
 *   few micro-USDC more (measured 09/12 on a fresh fork: 9.033972 vs 9.033971 USDC; the first run's exact match was the clock's luck).
 *   Both are mined in ONE block at the same fixed timestamp T: same time, so any difference left is the batch's own. */
const T = Number((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp) + 30;
const inOneBlock = async (txs) => { await rpc('evm_setAutomine', [false]); const hs = [];
  try { for (const x of txs) hs.push(await rpc('eth_sendTransaction', [{ value: '0x0', gas: '0xb71b00', ...x }])); await rpc('evm_setNextBlockTimestamp', [T]); await rpc('evm_mine', []); }
  finally { await rpc('evm_setAutomine', [true]); }
  const rs = []; for (const h of hs) rs.push(await rpc('eth_getTransactionReceipt', [h])); return rs; };
const batchAt = async (calls) => { await rpc('anvil_setCode', [OWNER, CODE]); const [r] = await inOneBlock([{ from: OWNER, to: OWNER, data: enc(calls) }]); await rpc('anvil_setCode', [OWNER, '0x']); return r; };
const s0 = await rpc('evm_snapshot');
t('the fork accepts the 3 calls together too (eth_simulateV1)', (await simule(RPC, pl.calls)).join() === '0x1,0x1,0x1');
/* A. the steps */
const ra = await inOneBlock(pl.calls.map((c) => ({ from: OWNER, to: c.to, data: c.data })));
t('A steps: 3 transactions, each status 1, each from the owner', ra.length === 3 && ra.every((r) => r && r.status === '0x1' && r.from.toLowerCase() === OWNER));
const backA = back(ra), brakedA = await W(P, 'braked()');
t('A: the Spore is braked', brakedA === 1n, 'back to the owner: ' + show(backA));
await rpc('evm_revert', [s0]);

/* B. ONE transaction, same calls, same order */
const s1 = await rpc('evm_snapshot');
const rb = await batchAt(pl.calls);
t('B one batch: ONE transaction from the owner, status 1', !!rb && rb.status === '0x1' && rb.from.toLowerCase() === OWNER, rb && 'gas ' + BigInt(rb.gasUsed));
const backB = back([rb]);
t('B: the Spore is braked', (await W(P, 'braked()')) === 1n, 'back to the owner: ' + show(backB));
t('B gives back EXACTLY what A gave, token by token', Object.keys(backA).length > 0 && same(backA, backB));
await rpc('evm_revert', [s1]);

/* witness 1: the wrong order (withdrawAll first) must not be the same */
const s2 = await rpc('evm_snapshot');
const rw = await batch([pl.calls[2], pl.calls[0], pl.calls[1]]);
const backW = rw && rw.status === '0x1' ? back([rw]) : null;
t('witness: withdrawAll before the reclaims does NOT give the same (reverts or less)', !backW || !same(backA, backW), backW ? 'gave ' + show(backW) : 'reverted');
await rpc('evm_revert', [s2]);

/* witness 2: one failing call in the middle -> the whole batch reverts, nothing moved */
const s3 = await rpc('evm_snapshot');
const u0 = await W(USDC, 'balanceOf(address)', pad(OWNER)), pu0 = await W(USDC, 'balanceOf(address)', pad(P));
/* 1 billion USDC: fails wherever it sits (balance + 1 can pass once earlier calls paid the owner: caught in the childback rehearsal) */
const bad = { to: USDC, data: selecteur('transfer(address,uint256)') + pad(P) + (10n ** 15n).toString(16).padStart(64, '0'), value: '0x0' };
const rf = await batch([pl.calls[0], bad, pl.calls[1], pl.calls[2]]);
t('witness: a failing call in the middle reverts the whole batch', !!rf && rf.status === '0x0');
t('  ... nothing moved: the Spore not braked, the owner\'s and the Spore\'s USDC unchanged', (await W(P, 'braked()')) === 0n
  && (await W(USDC, 'balanceOf(address)', pad(OWNER))) === u0 && (await W(USDC, 'balanceOf(address)', pad(P))) === pu0);
await rpc('evm_revert', [s3]);

console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
