/* REHEARSAL 2026-12-09, LOCAL Base fork only: "Bring its money back" of a REAL child whose two REAL parents moved on (spore-page.js
 *   childback). Same proof as rehearsal-spore-brake-batch-fork-20261209.mjs, from the same fork state:
 *     A. the steps the page signed until now: on each old parent body reclaim(child) then withdrawAll(), one transaction each (4);
 *     B. the SAME calls (planChildBack, the page's own builder) as ONE transaction from the owner's account (a Batch executor put on it
 *        with anvil_setCode: the stand-in for a wallet_sendCalls 2.0.0 atomic batch, which anvil cannot answer).
 *   What comes back to the owner (every Transfer to it, per token, from the receipts of OUR transactions) must be the same.
 *   Witnesses: withdrawAll before the reclaim on each body must NOT give the same; a failing middle call must revert everything.
 *   Run: FOUNDRY_BASE=true base-anvil --fork-url https://mainnet.base.org --port 9549   (no --base: the variable sets it)
 *        node rehearsal-spore-childback-batch-fork-20261209.mjs http://127.0.0.1:9549 <Batch runtime bytecode file> [child]
 *   DOES NOT PROVE: a real wallet's prompt, a real wallet_sendCalls batch on mainnet. Nothing is signed; mainnet is only read. */
import fs from 'node:fs';
import { planChildBack } from './spore-setup.js';
import { selecteur, topic } from './keccak.js';
const RPC = process.argv[2] || 'http://127.0.0.1:9549';
const CODE = fs.readFileSync(process.argv[3], 'utf8').trim();
/* copied from /api/spores on 09/12: a child of factory 0xdcdf6d66…069a whose two parents moved on; each link checked on chain below */
const CHILD = String(process.argv[4] || '0xe770997928b1dcd1413d67fbff1cb7296aeb590d').toLowerCase();
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', TRANSFER = topic('Transfer(address,address,uint256)');
let id = 0, ok = 0, ko = 0;
const rpcAt = async (url, method, params = []) => { const r = await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) })).json(); if (r.error) throw Object.assign(new Error(r.error.message), { data: r.error.data }); return r.result; };
const rpc = (m, p) => rpcAt(RPC, m, p);
try { await rpc('anvil_nodeInfo'); } catch (_) { console.log('not an anvil fork: refused'); process.exit(2); }
const t = (m, c, d = '') => { c ? ok++ : ko++; console.log((c ? '  ok  ' : 'KO    ') + m + (d ? '  -- ' + d : '')); };
const pad = (a) => String(a).toLowerCase().replace(/^0x/, '').padStart(64, '0'), f6 = (x) => (Number(x) / 1e6).toFixed(6);
const call = (to, s, a = '') => rpc('eth_call', [{ to, data: selecteur(s) + a }, 'latest']);
const A = async (...x) => '0x' + (await call(...x)).slice(26, 66), W = async (...x) => BigInt((await call(...x)).slice(0, 66));
const ADR = /^0x[0-9a-f]{40}$/, NUL = '0x' + '0'.repeat(40);

/* the child's two parents (its owners) and the wallet behind them, all read on chain */
const PARENTS = [await A(CHILD, 'owners(uint256)', pad('0')), await A(CHILD, 'owners(uint256)', pad('1'))];
const OWNER = await A(PARENTS[0], 'owners(uint256)', pad('0'));
t('the child\'s two parents read on chain, both owned by the same wallet', PARENTS.every((q) => ADR.test(q) && q !== NUL) && ADR.test(OWNER) && (await A(PARENTS[1], 'owners(uint256)', pad('0'))) === OWNER, PARENTS.join(' ') + ' / ' + OWNER);
const brakedBoth = async () => [await W(PARENTS[0], 'braked()'), await W(PARENTS[1], 'braked()')];
/* an old parent body was usually braked by its own upgrade: its state is recorded, not assumed */
const braked0 = (await brakedBoth()).join();
console.log('  old parent bodies braked before: ' + braked0);
const pl = planChildBack(CHILD, PARENTS);
t('planChildBack: [reclaim, withdrawAll] on parent 1, then [reclaim, withdrawAll] on parent 2', pl.ok && pl.calls.length === 4
  && pl.calls.map((c) => c.to).join() === [PARENTS[0], PARENTS[0], PARENTS[1], PARENTS[1]].join()
  && pl.calls[0].data === selecteur('reclaim(address)') + pad(CHILD) && pl.calls[2].data === pl.calls[0].data
  && pl.calls[1].data === selecteur('withdrawAll()') && pl.calls[3].data === selecteur('withdrawAll()'));
await rpc('anvil_impersonateAccount', [OWNER]); await rpc('anvil_setBalance', [OWNER, '0xde0b6b3a7640000']);
const childUsdc = await W(USDC, 'balanceOf(address)', pad(CHILD));
console.log('  the child holds ' + f6(childUsdc) + ' USDC in its own account (its vaults hold the rest)');
/* 09/12 measured: the six real orphan children give NOTHING back today (their money left in the 02/12 upgrades): comparing nothing
 *   to nothing proves nothing. SEEDED ON THE FORK ONLY: 10 USDC moved into the child from a USDC holder (the AAPLc Aerodrome pool of
 *   pools-actions-aerodrome.js, impersonated), so reclaim has something to split. Mainnet is not touched. */
const SEED = 10_000_000n, HOLDER = '0xa3b1e3f9747065e2073722ff4c9027d3ea4994f0';
await rpc('anvil_impersonateAccount', [HOLDER]); await rpc('anvil_setBalance', [HOLDER, '0xde0b6b3a7640000']);
{ const h = await rpc('eth_sendTransaction', [{ from: HOLDER, to: USDC, data: selecteur('transfer(address,uint256)') + pad(CHILD) + SEED.toString(16).padStart(64, '0'), value: '0x0', gas: '0x30d40' }]);
  let r = null; for (let i = 0; i < 30 && !r; i++) { r = await rpc('eth_getTransactionReceipt', [h]); if (!r) await rpc('evm_mine', []); }
  t('fork seed: 10 USDC now in the child', !!r && r.status === '0x1' && (await W(USDC, 'balanceOf(address)', pad(CHILD))) === childUsdc + SEED); }

/* the page's pre-check, on mainnet (read only) and on the fork: ONE eth_simulateV1 of the whole sequence from the owner */
const simule = async (url, calls) => { const s = await rpcAt(url, 'eth_simulateV1', [{ blockStateCalls: [{ calls: calls.map((c) => ({ from: OWNER, ...c })) }], validation: false }, 'latest']); return s[0].calls.map((c) => c.status); };
try { const st = await simule('https://mainnet.base.org', pl.calls); t('mainnet (read only): the page\'s simulation accepts the 4 calls together', st.join() === '0x1,0x1,0x1,0x1', st.join()); }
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

/* A and B at the SAME time (the brake rehearsal measured a 1 micro-USDC drift from block timing): each mined in ONE block at timestamp T */
const T = Number((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp) + 30;
const inOneBlock = async (txs) => { await rpc('evm_setAutomine', [false]); const hs = [];
  try { for (const x of txs) hs.push(await rpc('eth_sendTransaction', [{ value: '0x0', gas: '0xb71b00', ...x }])); await rpc('evm_setNextBlockTimestamp', [T]); await rpc('evm_mine', []); }
  finally { await rpc('evm_setAutomine', [true]); }
  const rs = []; for (const h of hs) rs.push(await rpc('eth_getTransactionReceipt', [h])); return rs; };
const batchAt = async (calls) => { await rpc('anvil_setCode', [OWNER, CODE]); const [r] = await inOneBlock([{ from: OWNER, to: OWNER, data: enc(calls) }]); await rpc('anvil_setCode', [OWNER, '0x']); return r; };
const s0 = await rpc('evm_snapshot');
t('the fork accepts the 4 calls together too (eth_simulateV1)', (await simule(RPC, pl.calls)).join() === '0x1,0x1,0x1,0x1');
/* A. the steps */
const ra = await inOneBlock(pl.calls.map((c) => ({ from: OWNER, to: c.to, data: c.data })));
t('A steps: 4 transactions, each status 1, each from the owner', ra.length === 4 && ra.every((r) => r && r.status === '0x1' && r.from.toLowerCase() === OWNER));
const backA = back(ra);
t('A: both parent bodies are braked', (await brakedBoth()).join() === '1,1', 'back to the owner: ' + show(backA));
await rpc('evm_revert', [s0]);

/* B. ONE transaction, same calls, same order */
const s1 = await rpc('evm_snapshot');
const rb = await batchAt(pl.calls);
t('B one batch: ONE transaction from the owner, status 1', !!rb && rb.status === '0x1' && rb.from.toLowerCase() === OWNER, rb && 'gas ' + BigInt(rb.gasUsed));
const backB = back([rb]);
t('B: both parent bodies are braked', (await brakedBoth()).join() === '1,1', 'back to the owner: ' + show(backB));
t('B gives back EXACTLY what A gave, token by token', Object.keys(backA).length > 0 && same(backA, backB));
await rpc('evm_revert', [s1]);

/* witness 1: withdrawAll before the reclaim on each body must not be the same */
const s2 = await rpc('evm_snapshot');
const rw = await batch([pl.calls[1], pl.calls[0], pl.calls[3], pl.calls[2]]);
const backW = rw && rw.status === '0x1' ? back([rw]) : null;
t('witness: withdrawAll before the reclaim on each body does NOT give the same (reverts or less)', !backW || !same(backA, backW), backW ? 'gave ' + show(backW) : 'reverted');
await rpc('evm_revert', [s2]);

/* witness 2: one failing call in the middle -> the whole batch reverts, nothing moved */
const s3 = await rpc('evm_snapshot');
const u0 = await W(USDC, 'balanceOf(address)', pad(OWNER)), c0 = await W(USDC, 'balanceOf(address)', pad(CHILD));
/* 1 billion USDC: fails wherever it sits (a first version sent the owner's balance + 1, which the calls BEFORE it had just topped up, so
 *   it went through: the witness was wrong, not the batch) */
const bad = { to: USDC, data: selecteur('transfer(address,uint256)') + pad(PARENTS[0]) + (10n ** 15n).toString(16).padStart(64, '0'), value: '0x0' };
const rf = await batch([pl.calls[0], pl.calls[1], bad, pl.calls[2], pl.calls[3]]);
t('witness: a failing call in the middle reverts the whole batch', !!rf && rf.status === '0x0', rf ? 'status ' + rf.status + ', owner USDC ' + f6(u0) + ' -> ' + f6(await W(USDC, 'balanceOf(address)', pad(OWNER))) : 'no receipt');
t('  ... nothing moved: the bodies\' braked state, the owner\'s and the child\'s USDC unchanged', (await brakedBoth()).join() === braked0
  && (await W(USDC, 'balanceOf(address)', pad(OWNER))) === u0 && (await W(USDC, 'balanceOf(address)', pad(CHILD))) === c0);
await rpc('evm_revert', [s3]);

console.log('\n' + ok + ' ok, ' + ko + ' KO'); process.exit(ko ? 1 : 0);
