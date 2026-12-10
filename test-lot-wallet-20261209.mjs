/* test-lot-wallet-20261209.mjs — ONE SIGNATURE FOR AN APPROVE + ITS ACTION ON THE PAGES OUTSIDE app.html (owner, 2026-12-09:
 *   "condense the signatures into one pack"). lot-wallet.js (sendPlan / sendOne moved out of spore-setup.js) + enUnOuEtapes.
 * AFFIRMS (the real module, with a wallet double that SENDS NOTHING and records what it is asked):
 *  1. a batching wallet: ONE wallet_sendCalls 2.0.0 atomicRequired, its status READ, confirmed; the page's steps never run
 *  2. a wallet without batches (method unknown): the page's own steps run, once; the module sends nothing itself
 *  3. declined in the wallet: thrown as it is, the steps do NOT run
 *  4. a reverted batch (500) / a partial one (600): thrown, the steps do NOT run
 *  5. a wallet that cannot tell the status: confirmed null (never "done")
 *  6. one call: the steps, no batch asked
 *  7. the 1.0 retry (no atomicity) is never tried by enUnOuEtapes
 *  8. wiring: the Spore bet pot, the BetVault deposit and the sandbox creation sign through enUnOuEtapes; spore-setup re-exports sendPlan
 *  9. mutants on a copy of lot-wallet.js: each must turn this file red; witness: the unmutated copy is green.
 * DOES NOT PROVE: a real wallet showing one prompt, a real batch on chain, the pages rendered in a browser. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const MOD = process.env.LW_MOD || path.join(ICI, 'lot-wallet.js');
let n = 0, ko = 0;
const vu = (c, m) => { n += 1; if (c) console.log('ok  ' + m); else { ko += 1; console.log('KO  ' + m); } };
const L = await import(pathToFileURL(MOD).href);
const ME = '0x' + 'ab'.repeat(20);
const A = { to: '0x' + '01'.repeat(20), data: '0x095ea7b3', value: '0x0' }, B = { to: '0x' + '02'.repeat(20), data: '0x12345678', value: '0x0' };
const sleep = async () => {};
function wallet({ send = () => 'id-1', status = () => ({ status: 200, receipts: [{ status: '0x1', transactionHash: '0x' + 'cd'.repeat(32) }] }) } = {}) {
  const log = [];
  const eth = async (m, p) => {
    log.push([m, p]);
    if (m === 'wallet_sendCalls') return send(p[0]);
    if (m === 'wallet_getCallsStatus') return status(p[0]);
    if (m === 'eth_sendTransaction') return '0xh';
    if (m === 'eth_getTransactionReceipt') return { status: '0x1' };
    throw new Error('unexpected ' + m);
  };
  return { eth, log, sent: () => log.filter((x) => x[0] === 'wallet_sendCalls'), tx: () => log.filter((x) => x[0] === 'eth_sendTransaction') };
}
const err = (code, message) => Object.assign(new Error(message), { code });
const run = async (w, calls, sl = sleep) => { let steps = 0, r = null, e = null;
  try { r = await L.enUnOuEtapes({ eth: w.eth, owner: ME, calls, sleep: sl, etapes: async () => { steps += 1; return { r: 'steps' }; } }); } catch (x) { e = x; }
  return { r, e, steps }; };

vu(typeof L.enUnOuEtapes === 'function' && typeof L.sendPlan === 'function' && typeof L.sendOne === 'function', '0 lot-wallet.js exports enUnOuEtapes, sendPlan, sendOne');
{ const w = wallet(); const x = await run(w, [A, B]);
  vu(x.r && x.r.batched === true && x.r.confirmed === true && x.steps === 0 && w.sent().length === 1, '1 batching wallet: one batch, confirmed by its status, no steps');
  const p = w.sent()[0] && w.sent()[0][1][0];
  vu(p && p.version === '2.0.0' && p.atomicRequired === true && p.chainId === '0x2105' && p.calls.length === 2 && p.calls[0].data === A.data, '1b the batch: 2.0.0, atomicRequired, Base, approve first');
  vu(w.log.some((x) => x[0] === 'wallet_getCallsStatus' && x[1][0] === 'id-1') && x.r.hash === '0x' + 'cd'.repeat(32), '1c the status of THAT batch id is read, its hash returned'); }
{ const w = wallet({ send: (p) => ({ id: 'obj-id' }) }); const x = await run(w, [A, B]);
  vu(x.r && x.r.confirmed === true && w.log.some((y) => y[0] === 'wallet_getCallsStatus' && y[1][0] === 'obj-id'), '1d a v2 answer { id } is read too'); }
{ const w = wallet({ send: () => { throw err(-32601, 'Method not found'); } }); const x = await run(w, [A, B]);
  vu(x.r && x.r.batched === false && x.r.r === 'steps' && x.steps === 1 && w.tx().length === 0, '2 no batches: the page\'s own steps, once; the module sends nothing itself'); }
{ const w = wallet({ send: () => { throw err(4001, 'User rejected the request.'); } }); const x = await run(w, [A, B]);
  vu(x.e && x.e.code === 4001 && x.steps === 0, '3 declined: thrown as it is, no steps'); }
for (const [st, code] of [[500, 'BATCH_FAILED'], [400, 'BATCH_FAILED'], [600, 'PARTIAL']]) {
  const w = wallet({ status: () => ({ status: st }) }); const x = await run(w, [A, B]);
  vu(x.e && x.e.code === code && x.steps === 0, '4 status ' + st + ': thrown (' + code + '), no steps'); }
{ const w = wallet({ status: () => ({ status: 200, receipts: [{ status: '0x0' }] }) }); const x = await run(w, [A, B]);
  vu(x.e && x.e.code === 'BATCH_FAILED' && x.steps === 0, '4b status 200 with a reverted receipt: thrown, no steps'); }
{ const w = wallet({ status: () => { throw err(-32601, 'Method not found'); } }); const x = await run(w, [A, B]);
  vu(x.r && x.r.batched === true && x.r.confirmed === null && x.steps === 0, '5 status unreadable: confirmed null, never "done", no steps'); }
{ const w = wallet({ status: () => ({ status: 100 }) }); const x = await run(w, [A, B]);
  vu(x.r && x.r.confirmed === null && w.log.filter((y) => y[0] === 'wallet_getCallsStatus').length === 60, '5b still pending after 60 reads: confirmed null, the wait is bounded'); }
{ const w = wallet(); const x = await run(w, [B]);
  vu(x.steps === 1 && w.sent().length === 0, '6 one call: the steps, no batch asked'); }
{ const w = wallet({ send: (p) => { if (p.version === '2.0.0') throw err(5700, 'atomicRequired unsupported'); return 'id-10'; } }); const x = await run(w, [A, B]);
  vu(x.steps === 1 && w.sent().length === 1, '7 the 1.0 retry (no atomicity) is never tried: steps instead'); }

/* 8. wiring */
const src = (f) => fs.readFileSync(path.join(ICI, f), 'utf8').replace(/\r\n/g, '\n');
const sp = src('spore-page.js'), bv = src('betvault-page.js'), sb = src('sandbox-page.js'), ss = src('spore-setup.js');
/** the first match of `re` at or after `de`, or -1 (CRLF-safe regex anchors: test-tests-portables) */
const finA = (s, re, de) => { if (de < 0) return -1; const k = s.slice(de).search(re); return k < 0 ? -1 : de + k; };
for (const [f, s] of [['spore-page.js', sp], ['betvault-page.js', bv], ['sandbox-page.js', sb]]) vu(/import \{ enUnOuEtapes \} from '\.\/lot-wallet\.js';/.test(s) && /await enUnOuEtapes\(\{/.test(s), '8 ' + f + ' signs its approve + action through enUnOuEtapes');
vu(/calls = \[\.\.\.\(besoin \? \[\{ to: USDC, data: spData\.approve\(sp\.address, raw\)[\s\S]{0,80}\{ to: sp\.address, data: spData\.topUp\(raw\)/.test(sp), '8b the bet pot batch: the exact approve, then topUp');
vu(/\{ to: vault, data: dDeposit, value: '0x0' \}/.test(bv) && /dApprove = need !== null \? data\.approve\(vault, need\)/.test(bv), '8c the BetVault batch: the exact approve, then deposit');
vu(/\{ to: cfg\.sandbox, data: dCreate, value: '0x0' \}/.test(sb), '8d the sandbox batch: the approve, then create');
vu(/confirmed !== true\) say\('Sent in one signature\. The chain has not confirmed it yet/.test(sp) && /confirmed !== true\) \{ say\('Sent in one signature/.test(bv) && /confirmed !== true \? 'Sent in one signature/.test(sb), '8e an unconfirmed batch is never told as done, on the three pages');
vu(/import \{ sendPlan, sendOne, unsupported \} from '\.\/lot-wallet\.js';\nexport \{ sendPlan, sendOne \};/.test(ss) && !/export async function sendPlan/.test(ss), '8f spore-setup.js re-exports sendPlan / sendOne from lot-wallet.js (one copy)');

/* 8h (TEXT only: the button lives in the page's closure, not run here; the same 3-call sequence ran on a fork through tblock_plan_betvault,
 *   banc-terminal-outils-fork-20261209.mjs): the 24/7 agent = [its agent vault when missing, the admission, the agent] in ONE batch */
{ const lotSrc = (/const lot = avLot \? \[[\s\S]*?\{ to: FACTORY, data: dCreate, value: '0x0' \}\] : \[\];/.exec(bv) || [''])[0];
  vu(lotSrc && lotSrc.indexOf('pl.factory') < lotSrc.indexOf('data.setAgent(pred, avLot') && lotSrc.indexOf('data.setAgent(pred, avLot') < lotSrc.indexOf('to: FACTORY'), '8h BetVault: vault create, then setAgent(pred, the predicted vault), then the agent — the MCP planner\'s order');
  vu(/enUnOuEtapes\(\{ eth, owner, calls: lot, say: \(t\) => say\(t\), etapes: async \(\) => null \}\)/.test(bv) && /if \(s\.batched\) \{\n\s+if \(s\.confirmed !== true\)/.test(bv), '8i BetVault: one batch, an unconfirmed batch is not told as created; no batch -> the old steps');
  vu(/av = await createAgentVault\(u, l, pl\);/.test(bv) && /catch \(e\) \{ if \(pl && pl\.cd\) try \{ localStorage\.removeItem\(pl\.mark\)/.test(bv), '8j BetVault: the one-creation mark is set for the batch and cleared if it is refused');
  const mcp = src('mcp-betvault.js');
  vu(/calls\.push\(\{ to: G, data: data\.setAgent\(pred, agentVault, c\.perBet, c\.perDay\)/.test(mcp), '8k the MCP planner admits the same predicted vault (the sequence proven on the fork)'); }

/* 8l (TEXT): the agent vault page (agent.html) — the exact USDC approval and the deposit in ONE batch, only when an approval is needed */
{ const av = src('agent-vault-page.js');
  const d0 = av.indexOf('async function deposer() {'), d1 = finA(av, /\r?\n {2}\}\r?\n/, d0), corps = d0 < 0 || d1 < 0 ? '' : av.slice(d0, d1);
  const iA = corps.indexOf("{ to: USDC_VAULT, data: calldata.approve(st.p4.vault, montant), value: '0x0' }"), iD = corps.indexOf("{ to: st.p4.vault, data: calldata.deposit(montant), value: '0x0' }");
  vu(corps.includes('if (!aApprouver) return etapes();') && iA > 0 && iA < iD, '8l agent vault: no approval needed -> the lone deposit; else [the exact approval, the deposit], in that order');
  vu(corps.includes('const r = await enUnOuEtapes({ eth: (m, p) => eth().request({ method: m, params: p }), owner: compte(), calls, say: (t) => note(t), etapes });')
    && corps.includes("if (r.confirmed !== true) throw new Error('sent in one signature, not confirmed yet"), '8m agent vault: one batch through enUnOuEtapes, the old steps as its fallback, an unconfirmed batch is never told as done');
  vu(/if \(chain !== '0x2105'\) throw new Error\('your wallet is not on Base: nothing sent'\);\r?\n {4}const calls/.test(corps), '8n agent vault: the batch is not sent off Base'); }

/* 8o-8r: the Spore hatch (spore.html) — the exact approval and the hatch in ONE batch, only once simulated together and accepted.
 *   8o-8q TEXT (the button lives in the page's closure); 8r RUNS the page's own sequenceAcceptee with a stubbed node. On mainnet 09/12
 *   (scratchpad sim-hatch.mjs): a pool holding USDC [0x1,0x1]; a random empty account [0x1,0x0]; the hatch alone, no approve, 0x0. */
{ const h0 = sp.indexOf("$('#hatch').onclick = async () => {"), h1 = finA(sp, /\r?\n\};\r?\n/, h0), corps = h0 < 0 || h1 < 0 ? '' : sp.slice(h0, h1);
  const iA = corps.indexOf("const calls = [{ to: USDC, data: spData.approve(FACTORY, amt), value: '0x0' }, { to: FACTORY, data: dHatch, value: '0x0' }];");
  vu(iA > 0 && corps.includes("dHatch = V14 ? spData.hatchAmount(amt) : spData.hatch();"), '8o hatch: the batch is [the exact approve to the factory, the hatch], in that order');
  vu(corps.includes('if (besoin && await sequenceAcceptee(calls)) {') && corps.includes('s = await enUnOuEtapes({ eth, owner, calls, say: (t) => {') && corps.includes('} else s = await etapes();'),
    '8p hatch: one batch only when an approve is needed AND the sequence was accepted; else the old steps');
  vu(/if \(s\.batched && s\.confirmed !== true\) \{ live\.note = 'Sent in one signature\. The chain has not confirmed it yet[^}]*return s; \}\n\s+Object\.assign\(live, \{ phase: 'mined'/.test(corps),
    '8q hatch: an unconfirmed batch is never shown as hatched');
  const f0 = sp.indexOf('async function sequenceAcceptee(calls) {'), f1 = finA(sp, /\r?\n\}\r?\n/, f0), fsrc = f0 < 0 || f1 < 0 ? '' : sp.slice(f0, f1 + 2);
  const mk = (rep) => new Function('pubRpc', 'owner', fsrc + '\nreturn sequenceAcceptee;')(async (m, p) => { if (typeof rep === 'function') return rep(m, p); return rep; }, ME);
  const two = [A, B]; let vuPar = null;
  const ok = await mk((m, p) => { vuPar = { m, p }; return [{ calls: [{ status: '0x1' }, { status: '0x1' }] }]; })(two);
  vu(ok === true && vuPar.m === 'eth_simulateV1' && vuPar.p[0].blockStateCalls[0].calls.length === 2 && vuPar.p[0].blockStateCalls[0].calls.every((c) => c.from === ME), '8r sequenceAcceptee: both accepted -> true, ONE simulation of the two calls from the owner');
  vu(await mk([{ calls: [{ status: '0x1' }, { status: '0x0' }] }])(two) === false, '8r sequenceAcceptee: the hatch refused -> false (the steps)');
  vu(await mk([{ calls: [{ status: '0x1' }] }])(two) === false, '8r sequenceAcceptee: a short answer -> false');
  vu(await mk(() => { throw new Error('busy'); })(two) === false && await mk(null)(two) === false, '8r sequenceAcceptee: no answer / node down -> false'); }

/* 8s-8u: the emergency brake — reclaim each child THEN withdrawAll, in ONE batch only once simulated together. 8s RUNS planBrake; the
 *   page wiring is TEXT. The same calls ran on a Base fork 09/12 (rehearsal-spore-brake-batch-fork-20261209.out.txt, 13/13): one
 *   transaction gave back exactly what the three steps gave; withdrawAll first gave less; a failing middle call reverted everything. */
{ const S = await import(pathToFileURL(path.join(ICI, 'spore-setup.js')).href);
  const P = '0x' + 'cd'.repeat(20), K1 = '0x' + 'e1'.repeat(20), K2 = '0x' + 'e2'.repeat(20);
  const pl = S.planBrake({ address: P }, [{ address: K1 }, { address: K2 }]);
  vu(pl.ok && pl.calls.length === 3 && pl.calls.every((c) => c.to === P && c.value === '0x0') && pl.calls[0].data.endsWith(K1.slice(2)) && pl.calls[1].data.endsWith(K2.slice(2))
    && pl.calls[2].data === pl.calls[2].data.slice(0, 10) && !pl.calls[2].data.endsWith(K2.slice(2)), '8s planBrake: reclaim each child in order, withdrawAll LAST');
  vu(S.planBrake({ address: P }, []).calls.length === 1 && S.planBrake({ address: 'x' }, []).ok === false && S.planBrake({ address: P }, [{ address: 'nope' }]).ok === false, '8s planBrake: no child -> the lone withdrawAll; an unread Spore or child -> refused');
  const b0 = sp.indexOf('async function brakeFlow(sp, kids) {'), b1 = finA(sp, /\r?\n\}\r?\n/, b0), corps = b0 < 0 || b1 < 0 ? '' : sp.slice(b0, b1);
  vu(corps.includes('const pl = planBrake(sp, kids);') && corps.includes('if (pl.ok && pl.calls.length > 1 && await sequenceAcceptee(pl.calls)) {')
    && corps.includes('s = await enUnOuEtapes({ eth, owner, calls: pl.calls, say, etapes });') && corps.includes("} else s = { batched: false, ...((await etapes()) || {}) };"),
    '8t brake: one batch only with children AND the sequence accepted; else the old steps');
  vu(/if \(s\.batched && s\.confirmed !== true\) \{ say\('Sent in one signature\.[^}]*return; \}\n\s+done\(sp, 'Everything is back in your wallet\.'/.test(corps), '8u brake: an unconfirmed batch is never told as done'); }

/* 8v-8x: "Bring its money back" of an orphan child — on EACH old parent body reclaim THEN withdrawAll, ONE batch only once simulated.
 *   8v RUNS planChildBack; the page wiring is TEXT. Fork 09/12 (rehearsal-spore-childback-batch-fork-20261209.out.txt, 13/13, the child
 *   seeded with 10 USDC on the fork: the six real orphans give nothing back today): one transaction = the four steps, at the same time. */
{ const S = await import(pathToFileURL(path.join(ICI, 'spore-setup.js')).href);
  const C = '0x' + 'c1'.repeat(20), Q1 = '0x' + 'a1'.repeat(20), Q2 = '0x' + 'a2'.repeat(20);
  const pl = S.planChildBack({ address: C }, [{ address: Q1 }, { address: Q2 }]), W0 = S.planBrake({ address: C }, []).calls[0].data;
  vu(pl.ok && pl.calls.map((c) => c.to).join() === [Q1, Q1, Q2, Q2].join() && pl.calls[0].data.endsWith(C.slice(2)) && pl.calls[2].data === pl.calls[0].data
    && pl.calls[1].data === W0 && pl.calls[3].data === W0, '8v planChildBack: per parent, reclaim(child) THEN withdrawAll, parent after parent');
  vu(S.planChildBack({ address: C }, []).ok === false && S.planChildBack('x', [Q1]).ok === false && S.planChildBack(C, ['nope']).ok === false, '8v planChildBack: no parent, an unread child or parent -> refused');
  const i0 = sp.indexOf("b.onclick = () => act(b, sp, 'childback'"), i1 = finA(sp, /\r?\n {8}\}\);\r?\n/, i0), corps = i0 < 0 || i1 < 0 ? '' : sp.slice(i0, i1);
  const iSim = corps.indexOf('const pl = planChildBack(sp, oldMine), lot = pl.ok && await sequenceAcceptee(pl.calls);'), iAsk = corps.indexOf('if (!confirm(');
  vu(iSim > 0 && iSim < iAsk && corps.includes("const s = lot ? await enUnOuEtapes({ eth, owner, calls: pl.calls, say: (t) => tell(t), etapes }) : { batched: false, ...((await etapes()) || {}) };"),
    '8w childback: simulated BEFORE the question (the count it says is real), one batch only if accepted; else the old steps');
  vu(/if \(s\.batched && s\.confirmed !== true\) return 'Sent in one signature\. The chain has not confirmed it yet/.test(corps), '8x childback: an unconfirmed batch is never told as done'); }

/* 8y-8z: fund-weekly.html deposit — the exact approve and the deposit in ONE batch only once simulated together (mainnet 09/12, scratchpad
 *   sim-fund.mjs: the R contract holding TBLOCK [0x1,0x1]; a random empty account [0x1,0x0]; the deposit alone 0x0). 8z RUNS the page's
 *   own sequenceAcceptee (fetch stubbed: first node down, second answers). */
{ const fw = src('fund-weekly.html');
  const d0 = fw.indexOf("$('#dep').onclick = async () => {"), d1 = finA(fw, /\r?\n\};\r?\n/, d0), corps = d0 < 0 || d1 < 0 ? '' : fw.slice(d0, d1);
  const iB = corps.indexOf('if (await sequenceAcceptee([ap, dep])) {'), iS = corps.indexOf('if (!(await envoyer(ap, st)))');
  vu(iB > 0 && iB < iS && corps.includes("const { enUnOuEtapes } = await import('./lot-wallet.js');") && corps.includes('etapes: async () => ({ steps: true })')
    && corps.includes('if (s.batched) {'), '8y fund-weekly: one batch only once accepted; no batch from the wallet -> the old two steps, after it');
  vu(/s\.confirmed === true \? '<span class="ok">Approved and deposited, in one signature[^\n]*\n\s+: warn\('Sent in one signature\. The chain has not confirmed it yet/.test(corps)
    && /catch \(e\) \{\n\s+st\.innerHTML = warn\([^\n]*\n\s+\$\('#dep'\)\.disabled = false; return;/.test(corps), '8y fund-weekly: unconfirmed never told as done; a decline or a failed batch is reported, never followed by the steps');
  const f0 = fw.indexOf('async function sequenceAcceptee(calls) {'), f1 = finA(fw, /\r?\n\}\r?\n/, f0), fsrc = f0 < 0 || f1 < 0 ? '' : fw.slice(f0, f1 + 2);
  const mk = (answers) => { let k = 0; const seen = []; const fetch = async (u, o) => { seen.push({ u, body: JSON.parse(o.body) }); const a = answers[k++]; if (a instanceof Error) throw a; return { json: async () => a }; };
    return { run: new Function('fetch', 'acct', fsrc + '\nreturn sequenceAcceptee;')(fetch, ME), seen }; };
  let m = mk([new Error('down'), { result: [{ calls: [{ status: '0x1' }, { status: '0x1' }] }] }]);
  vu(await m.run([A, B]) === true && m.seen.length === 2 && m.seen[1].body.method === 'eth_simulateV1' && m.seen[1].body.params[0].blockStateCalls[0].calls.every((c) => c.from === ME),
    '8z fund-weekly sequenceAcceptee: first node down -> the second, both accepted -> true, from the connected wallet');
  m = mk([{ result: [{ calls: [{ status: '0x1' }, { status: '0x0' }] }] }]); vu(await m.run([A, B]) === false, '8z fund-weekly sequenceAcceptee: the deposit refused -> false');
  m = mk([{ error: { message: 'x' } }, { result: [{ calls: [{ status: '0x1' }] }] }]); vu(await m.run([A, B]) === false, '8z fund-weekly sequenceAcceptee: a short answer -> false');
  m = mk([new Error('a'), new Error('b')]); vu(await m.run([A, B]) === false, '8z fund-weekly sequenceAcceptee: both nodes down -> false'); }

/* 8za: one brake per Spore at a time (fork check in a browser 09/12: three presses during the simulation sent THREE batches of the same
 *   brake; after the guard, three presses = one batch). Wiring only: the browser check itself lives in the scratchpad, not in this file. */
{ const pg = src('spore-page.js'), i = pg.indexOf('brake.onclick = async () => {'), h = i < 0 ? '' : pg.slice(i, i + 400);
  vu(/const braking = new Set\(\);/.test(pg) && /if \(braking\.has\(me\)\) brake\.disabled = true;/.test(pg),
    '8za brake: a set of running brakes, read when a card is painted (a repaint makes a new button)');
  vu(/^brake\.onclick = async \(\) => \{\s*if \(braking\.has\(me\)\) return;\s*braking\.add\(me\);/.test(h),
    '8za brake: a second press returns before anything, the Spore is marked before the first await');
  vu(/finally \{ braking\.delete\(me\); busy--;/.test(h) && !/brakeFlow\(sp, kids\)\.catch/.test(pg),
    '8za brake: the mark is always removed (finally), the unguarded handler is gone'); }

/* 8zb: the other signing buttons found unguarded on 09/12 (static read after the brake): the three Spore "Set" buttons and the sandbox
 *   create (an approve + create batch). Wiring only. */
{ const pg = src('spore-page.js'), sb = src('sandbox-page.js');
  const one = pg.slice(pg.indexOf('function oneAtATime('), pg.indexOf('function oneAtATime(') + 500);
  vu(/^function oneAtATime\(btn, fn\) \{\s*return async \(\) => \{\s*if \(btn\.disabled\) return;\s*btn\.disabled = true; busy\+\+;/.test(one)
    && /finally \{ btn\.disabled = false; busy--; \}\s*await load\(\);/.test(one), '8zb oneAtATime: returns on a second press, frees the button in finally, repaints after');
  vu((pg.match(/go\.onclick = oneAtATime\(go, async \(\) => \{/g) || []).length === 3 && !/go\.onclick = async \(\) => \{\s*try \{\s*const (s|st|k) = /.test(pg),
    '8zb Spore Set buttons: bets, solo and price questions all go through oneAtATime');
  vu(/go\.onclick = async \(\) => \{\s*if \(creating\) return;\s*creating = true; go\.disabled = true;/.test(sb) && /finally \{ creating = false;/.test(sb),
    '8zb sandbox create: a second press returns, the flag is cleared in finally'); }

/* 8zc: oneAtATime RUN (extracted from the served file): two presses while the wallet is open = ONE action; the button is free after; one
 *   repaint, after the button is free; a decline is said and frees the button too */
{ const pg = src('spore-page.js'), a = pg.indexOf('function oneAtATime('), b0 = finA(pg, /\r?\n\}\r?\n/, a), b = b0 < 0 ? a : b0 + 3 /* not found -> empty slice, the run throws */;
  const mk = () => { const seen = { load: 0, said: [], loadSawFree: null };
    const btn = { disabled: false };
    const load = async () => { seen.load++; seen.loadSawFree = btn.disabled === false; };
    const run = new Function('say', 'load', 'let busy = 0;\n' + pg.slice(a, b) + '\nreturn { oneAtATime, busy: () => busy };')((t) => seen.said.push(t), load);
    return { run, btn, seen }; };
  let t = mk(), calls = 0, open; const gate = new Promise((r) => { open = r; });
  const h = t.run.oneAtATime(t.btn, async () => { calls++; await gate; });
  const p1 = h(), p2 = h(); const midDisabled = t.btn.disabled; open(); await Promise.all([p1, p2]);
  vu(calls === 1 && midDisabled === true && t.btn.disabled === false && t.seen.load === 1 && t.seen.loadSawFree === true && t.run.busy() === 0,
    '8zc oneAtATime run: 2 presses -> 1 action, button held then freed, 1 repaint after it is free, busy back to 0');
  t = mk(); const h2 = t.run.oneAtATime(t.btn, async () => { throw Object.assign(new Error('no'), { code: 4001 }); }); await h2();
  vu(t.btn.disabled === false && t.seen.said.length === 1 && /declined/.test(t.seen.said[0]) && t.run.busy() === 0, '8zc oneAtATime run: a decline is said and frees the button'); }

/* 8g: the browser must be able to download it — the server serves only its whitelist (a missing module = the page dies on a 404) */
{ const sv = src('serveur-web.js');
  for (const start of ['betvault-page.js', 'sandbox-page.js', 'spore-page.js', 'agent-vault-page.js', 'fund-weekly.html']) {
    const seen = new Set(), todo = [start];
    while (todo.length) { const f = todo.pop(); if (seen.has(f)) continue; seen.add(f); let s; try { s = src(f); } catch { continue; } for (const m of s.matchAll(/(?:from\s+|import\()\s*'\.\/([\w.-]+\.js)'/g)) todo.push(m[1]); }
    const manque = [...seen].filter((f) => !sv.includes("'" + f + "'"));
    vu(seen.has('lot-wallet.js') && manque.length === 0, '8g ' + start + ': every module it reaches is served (' + (manque.join(', ') || 'none missing') + ')');
  } }

/* 9. mutants */
if (!process.env.LW_MOD) {
  const base = fs.readFileSync(MOD, 'utf8').replace(/\r\n/g, '\n'); /* multi-line anchors: a CRLF checkout must not blind the mutants */
  const MUT = [
    ['steps after any failure', "catch (e) { if (!e || e.code !== 'NO_ATOMIC') throw e; }", 'catch (e) { }'],
    ['the 1.0 retry allowed', "atomicOnly: true, ...(sleep", 'atomicOnly: false, ...(sleep'],
    ['the status not read', "    if (id) {\n      for (let k = 0;", "    if (false) {\n      for (let k = 0;"],
    ['an unreadable status counted as done', "    await sleep(6000); return { batched: true, confirmed: null };", "    await sleep(6000); return { batched: true, confirmed: true };"],
    ['a reverted batch ignored', "if (st.etat === 'ECHEC' || st.etat === 'PARTIEL') {", "if (st.etat === 'PARTIEL') {"],
    ['one call batched', 'if (!Array.isArray(calls) || calls.length < 2) return', 'if (!Array.isArray(calls) || calls.length < 1) return'],
    ['the wait unbounded (no count)', 'for (let k = 0; k < 60; k += 1) {', 'for (let k = 0; k < 61; k += 1) {'],
  ];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
  fs.copyFileSync(path.join(ICI, 'groupe-wallet.js'), path.join(dir, 'groupe-wallet.js'));
  const runM = (txt) => { const f = path.join(dir, 'lot-wallet.js'); fs.writeFileSync(f, txt); const p = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, LW_MOD: f }, encoding: 'utf8' }); return (p.stdout.match(/^KO/mg) || []).length + (p.status !== 0 && !/^KO/m.test(p.stdout) ? 1 : 0); };
  vu(runM(base) === 0, '9 witness: the unmutated copy runs green');
  let tues = 0;
  for (const [nom, a, b] of MUT) {
    const c = base.split(a).length - 1;
    if (c !== 1) { vu(false, '9 mutant "' + nom + '": its pattern was found ' + c + ' times'); continue; }
    const k = runM(base.replace(a, () => b)); if (k > 0) tues += 1;
    vu(k > 0, '9 mutant "' + nom + '": ' + (k > 0 ? 'killed (' + k + ' KO)' : 'SURVIVED'));
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('mutants killed: ' + tues + '/' + MUT.length);
}
console.log('test-lot-wallet-20261209: ' + (n - ko) + '/' + n + ' — ' + (ko ? 'RED' : 'green') + ' ; DOES NOT PROVE a real wallet showing one prompt, a real batch on chain');
process.exit(ko ? 1 : 0);
