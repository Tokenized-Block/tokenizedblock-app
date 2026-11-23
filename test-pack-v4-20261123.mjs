/* test-pack-v4-20261123.mjs - the holders vault V4 game pack logic (pack-v4.js) and its preparer's rules:
 *   - pack-v4.js on the REAL frozen record (economie-v4-pack-deploiement.js): predictions, integrity, the reserved Life code hashes
 *     recomputed from the frozen template, and RED on each wiring fault (P1 router-kind slot, unpinned hash, wrong vault in a slot,
 *     another top bonus number than V3's, another START, a tampered step);
 *   - the preparer rules as pure functions, negative cases first: P1 (ruleP1), P3 (weekGuard: week flipped, ended, inside the 6 h
 *     margin, the page's margin = the same 6 h), N2 (ruleN2: a source or the freeze changed), N4 (ruleN4: floor 0 or unread);
 *   - the preparer run end to end on its refusals (N2 with a tampered freeze copy, P3 with a 40 h margin, a wrong announced nonce):
 *     each must exit non-zero with its rule named and write nothing;
 *   - the page's pre-step checks (nextStep, checkStep, checkCode, beforeFunding, nextSlot) against a FAKE JSON-RPC chain;
 *   - the noter's pure part (notePack, decision);
 *   - then MUTANTS of pack-v4.js (copies in a temp dir): each must make this suite fail (killed).
 * What this does NOT prove: that the bytes deploy and play on Base (that is contracts/repetition-pack-v4-fork.mjs, whose log is
 *   read here when it exists, SKIPPED otherwise), nor anything on mainnet. Exit 0 only when every check holds and every mutant dies. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const clone = (o) => JSON.parse(JSON.stringify(o));
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const { selecteur } = await import(pathToFileURL(path.join(HERE, 'keccak.js')).href);
const { PACK_V4: REC } = await import(pathToFileURL(path.join(HERE, 'economie-v4-pack-deploiement.js')).href);
const NOTER = await import(pathToFileURL(path.join(HERE, 'contracts', 'noter-deploiement-pack-v4.mjs')).href);
const FREEZE_FILE = REC.freeze.file;
const FZ = JSON.parse(fs.readFileSync(FREEZE_FILE, 'utf8'));
const RUNTIME = Object.fromEntries(REC.steps.map((e) => [e.letter, JSON.parse(fs.readFileSync(path.join(REC.freeze.project, FZ.contracts[e.name].artifact), 'utf8')).deployedBytecode.object.slice(2).toLowerCase()]));

/** re-seals a mutated record the way the preparer does (so a wiring fault is judged by wiring, not by a stale sha) */
async function reseal(M, r) {
  const adr = M.packAddresses(r);
  r.steps.forEach((e) => { e.sha256Template = sha(e.init + '|' + e.args.join(',')); });
  r.steps.forEach((e, k) => { e.sha256Creation = sha(M.stepCreation(r, k, adr)); });
  r.slots.forEach((s) => { s.calldataSha256 = sha(M.slotData(s)); });
  r.packSha256 = sha(M.packFingerprint(r));
  return r;
}
/** a fake Base node: state the tests change; eth_call answers the few reads nextStep / beforeFunding / nextSlot make */
function chain(M, rec, o = {}) {
  const pred = M.packAddresses(rec);
  const st = { chain: '0x2105', latest: BigInt(rec.nonceN), pending: null, now: BigInt(rec.week.endUtc) - 86400n, cur: BigInt(rec.week.start), code: {}, txs: {}, rcs: {}, minHold: 5n,
    prev: rec.existing.prevVault, twinVault: pred.V, reserved: null, ...o };
  const hex = (n) => '0x' + BigInt(n).toString(16);
  const S = (sig) => selecteur(sig);
  const rpc = async (m, p) => {
    if (m === 'eth_chainId') return st.chain;
    if (m === 'eth_getTransactionCount') return hex(p[1] === 'pending' && st.pending !== null ? st.pending : st.latest);
    if (m === 'eth_getTransactionByHash') return st.txs[p[0]] || null;
    if (m === 'eth_getTransactionReceipt') return st.rcs[p[0]] || null;
    if (m === 'eth_getBlockByNumber') return { number: '0x1', timestamp: hex(st.now) };
    if (m === 'eth_getCode') { const a = String(p[0]).toLowerCase(); if (st.code[a] !== undefined) return st.code[a]; return a === M.CREATE2_PROXY ? M.CREATE2_PROXY_CODE : '0x'; }
    if (m === 'eth_call') {
      const { to, data } = p[0]; const t = String(to).toLowerCase(), sel = data.slice(0, 10);
      if (t === rec.existing.likes && sel === S('currentEpoch()')) return '0x' + w(st.cur);
      if (t === pred.V && sel === S('minHoldAt(uint256)')) return '0x' + w(st.minHold);
      if (t === pred.V && sel === S('PREV()')) return '0x' + st.prev.slice(2).padStart(64, '0');
      if ((t === pred.Wk || t === pred.G) && sel === S('VAULT()')) return '0x' + st.twinVault.slice(2).padStart(64, '0');
      if (t === pred.V && (sel === S('RESERVED_0()') || sel === S('RESERVED_1()'))) return '0x' + rec.slots[sel === S('RESERVED_0()') ? 0 : 1].address.slice(2).padStart(64, '0');
      if (t === pred.V && (sel === S('RESERVED_0_CODEHASH()') || sel === S('RESERVED_1_CODEHASH()'))) return rec.slots[sel === S('RESERVED_0_CODEHASH()') ? 0 : 1].codehash;
      if (t === pred.V && (sel === S('RESERVED_0_DIRECT()') || sel === S('RESERVED_1_DIRECT()'))) return '0x' + w(1);
      if (t === pred.V && (sel === S('killed(uint256)') || sel === S('armedAt(uint256)'))) return '0x' + w(0);
      return '0x';
    }
    throw new Error('fake node: ' + m);
  };
  /** step j as the chain would hold it after a good deploy: tx, receipt, and the frozen runtime with its immutables filled */
  const deploy = (j, bend = {}) => {
    const e = rec.steps[j], h = '0x' + sha('tx ' + j + JSON.stringify(bend)), a = pred[e.letter];
    st.txs[h] = { hash: h, from: rec.deployer, to: null, nonce: hex(BigInt(rec.nonceN) + BigInt(j)), input: M.stepCreation(rec, j, pred), blockNumber: hex(10 + j), ...bend.tx };
    st.rcs[h] = { transactionHash: h, status: '0x1', contractAddress: a, blockNumber: hex(10 + j), ...bend.rc };
    let code = RUNTIME[e.letter];
    for (const [s, l] of e.immutables) code = code.slice(0, 2 * s) + 'ab'.repeat(l) + code.slice(2 * (s + l));
    if (bend.code) code = bend.code(code);
    st.code[a] = '0x' + code;
    st.latest = BigInt(rec.nonceN) + BigInt(j) + 1n;
    return h;
  };
  return { st, rpc, deploy, pred };
}

/** the whole suite against module M; returns the failed check names (empty = all hold) */
async function suite(M, log = false) {
  const fails = [];
  const ok = (cond, what) => { if (!cond) fails.push(what); if (log) console.log((cond ? 'ok ' : 'KO ') + what); };
  const rec = REC;
  const pred = M.packAddresses(rec);
  /* --- the real record --- */
  ok(JSON.stringify(M.predict(rec.deployer, rec.nonceN)) === JSON.stringify(pred) && pred.V === rec.slots[0].args.vault && pred.V === rec.slots[1].args.vault, 'predictions: the vault at N+3 is the vault both Life places name');
  ok((await M.integrity(rec)).length === 0, 'the real record is intact and wired');
  ok(rec.slots.every((s) => M.lifeCodeHash(rec.life, s.args) === s.codehash), 'the Life code hashes recomputed from the frozen template = the pinned ones');
  ok(rec.steps.every((e) => e.init === JSON.parse(fs.readFileSync(path.join(rec.freeze.project, FZ.contracts[e.name].artifact), 'utf8')).bytecode.object.toLowerCase()), 'N2: every step init code is the frozen artifact');
  ok(rec.freeze.sha256 === sha(fs.readFileSync(FREEZE_FILE)) && rec.life.creationKeccak === FZ.contracts.LifeEntryV3.creationKeccak, 'N2: the record names this freeze, its Life template is the frozen one');
  ok(BigInt(rec.week.start) === M.START_EPOCH_DECIDED && rec.week.endUtc === 1795564800, 'START = week 1, ending 2026-11-25 00:00 UTC (epochEnd(1) read on chain at prepare time)');
  /* --- wiring faults (each re-sealed, so only wiring can catch it) --- */
  const fault = async (what, f, re) => { const r = clone(rec); f(r); await reseal(M, r); const b = await M.integrity(r); ok(b.some((x) => re.test(x)), 'RED: ' + what); };
  await fault('P1: reserved place 1 typed router in the record', (r) => { r.slots[0].direct = false; }, /not typed as paid straight/);
  await fault('P1: reserved place 2 typed router in the vault arguments', (r) => { r.steps[3].args[18] = w(0); }, /not typed as paid straight/);
  await fault('a pinned code hash that is not the template\'s', (r) => { const h = '0x' + 'ab'.repeat(32); r.slots[1].codehash = h; r.steps[3].args[20] = h.slice(2); r.steps[3].config.reserved[1].codehash = h; }, /code hash/);
  await fault('a Life place built for another vault', (r) => { const s = r.slots[0]; s.args.vault = r.existing.prevVault; s.argsHex = M.lifeArgs(s.args); s.initcode = r.life.creation + s.argsHex; s.initcodeHash = '0x' + M.keccakHex(s.initcode.slice(2)); s.address = M.create2Address(M.CREATE2_PROXY, s.salt, s.initcodeHash); s.codehash = M.lifeCodeHash(r.life, s.args); }, /PREDICTED vault/);
  await fault('another top bonus number than V3\'s', (r) => { r.params.topBps = '1000'; r.steps[3].args[5] = w(1000); r.steps[3].config.topBps = '1000'; }, /topBps/);
  await fault('another START than week 1', (r) => { r.week.start = '2'; r.params.startEpoch = '2'; r.steps[3].config.startEpoch = '2'; r.steps[3].args[14] = w(2); }, /START/);
  await fault('a router game listed', (r) => { r.steps[3].args[23] = w(1); }, /no router game/);
  await fault('a game paying another vault', (r) => { r.steps[1].args[3] = w(1); }, /vault once as dest/);
  const tam = clone(rec); tam.steps[2].args[4] = w(1); ok((await M.integrity(tam)).some((x) => /Slots/.test(x)), 'RED: a step changed without re-sealing (sha256)');
  const fx = clone(rec); fx.fixture = true; ok((await M.integrity(fx)).some((x) => /fixture/.test(x)), 'RED: a test fixture record');
  /* --- preparer rules, pure --- */
  ok(M.ruleP1([{ direct: true }, { direct: true }]).length === 0, 'P1: two direct places pass');
  ok(M.ruleP1([{ direct: true }, { direct: false }]).length === 1 && M.ruleP1([{ direct: 'true' }, { direct: true }]).length === 1 && M.ruleP1([{ direct: true }]).length === 1 && M.ruleP1(null).length === 1, 'P1 RED: a router place, a non-boolean, one place, none');
  const end = BigInt(rec.week.endUtc), six = M.PREPARE_MARGIN_S, half = M.SIGN_MARGIN_S;
  const g = (now, cur, m) => M.weekGuard({ now, currentEpoch: cur, start: 1n, end, marginS: m });
  ok(g(end - six, 1n, six) === null && g(end - six - 1n, 1n, six) === null, 'P3: exactly 6 h left (or more) passes the preparer');
  ok(/less than/.test(g(end - six + 1n, 1n, six) || ''), 'P3 RED: 6 h minus 1 s left refuses the preparer');
  ok(/changed/.test(g(end - 86400n, 2n, six) || '') && /changed/.test(g(end - 86400n, 0n, six) || ''), 'P3 RED: the hearts week is not START (flipped, or before)');
  ok(/ended/.test(g(end, 1n, half) || '') && /ended/.test(g(end + 5n, 1n, half) || ''), 'P3 RED: the week has ended (clock at or past epochEnd with the old week still read)');
  ok(half === 21600n && half === six, 'P3 page: the page margin is the rule\'s 6 h (21,600 s), the same as the preparer\'s');
  ok(g(end - half, 1n, half) === null && /less than/.test(g(end - half + 1n, 1n, half) || ''), 'P3 page: 6 h left passes, 6 h minus 1 s refuses');
  ok(/not read/.test(M.weekGuard({ now: null, currentEpoch: 1n, start: 1n, end, marginS: half }) || ''), 'P3 RED: an unread week refuses');
  const disk = {};
  for (const c of Object.values(FZ.contracts)) for (const rel of Object.keys(c.sources)) disk[rel] = sha(fs.readFileSync(path.join(rec.freeze.project, rel)));
  ok(M.ruleN2(FZ, disk, rec.freeze.sha256, rec.freeze.sha256).length === 0, 'N2: the sources on disk are the frozen ones');
  ok(M.ruleN2(FZ, { ...disk, 'src/BlockSlotsTB.sol': sha('a comment changed') }, 'x', 'x').some((x) => /BlockSlotsTB/.test(x)), 'N2 RED: one source changed');
  ok(M.ruleN2(FZ, disk, 'aa', 'bb').some((x) => /frozen build/.test(x)) && M.ruleN2(null, disk).length === 1, 'N2 RED: the record names another freeze; no freeze');
  ok(M.ruleN4(1n) === null && /0/.test(M.ruleN4(0n) || '') && /not read/.test(M.ruleN4(null) || ''), 'N4: a floor passes; RED on 0 and on unread');
  /* --- the page's pre-step checks against a fake node --- */
  {
    let c = chain(M, rec);
    let p = await M.nextStep(rec, c.rpc, rec.deployer, { hashes: [] });
    ok(p.ready && p.k === 0 && p.data === M.stepCreation(rec, 0, pred) && BigInt(p.nonce) === BigInt(rec.nonceN), 'page: step 1 offered with the frozen creation at nonceN');
    ok(!(await M.nextStep(rec, chain(M, rec, { chain: '0x1' }).rpc, rec.deployer, { hashes: [] })).ready, 'page RED: another network');
    ok(/not the pack deployer/.test((await M.nextStep(rec, c.rpc, rec.existing.prevVault, { hashes: [] })).reason), 'page RED: another wallet');
    ok(/pending/.test((await M.nextStep(rec, chain(M, rec, { pending: BigInt(rec.nonceN) + 1n }).rpc, rec.deployer, { hashes: [] })).reason), 'page RED: a pending transaction');
    ok(/Prepare the pack again/.test((await M.nextStep(rec, chain(M, rec, { latest: BigInt(rec.nonceN) + 1n }).rpc, rec.deployer, { hashes: [] })).reason), 'page RED: the live nonce moved before step 1');
    const fl = await M.nextStep(rec, chain(M, rec, { cur: 2n }).rpc, rec.deployer, { hashes: [] });
    ok(!fl.ready && /changed/.test(fl.reason) && fl.stop === true, 'page RED: the week flipped (STOP)');
    for (const left of [21599n, 3600n, 1000n]) ok(/less than the 21600 s margin/.test((await M.nextStep(rec, chain(M, rec, { now: end - left }).rpc, rec.deployer, { hashes: [] })).reason || ''), 'page RED: ' + left + ' s before the week ends (inside the last 6 hours)');
    ok((await M.nextStep(rec, chain(M, rec, { now: end - 21600n }).rpc, rec.deployer, { hashes: [] })).ready, 'page: exactly 6 hours left still offers the step');
    c = chain(M, rec);
    const h0 = c.deploy(0);
    p = await M.nextStep(rec, c.rpc, rec.deployer, { hashes: [h0] });
    ok(p.ready && p.k === 1 && BigInt(p.nonce) === BigInt(rec.nonceN) + 1n, 'page: after a good step 1, step 2 at nonceN + 1');
    c = chain(M, rec);
    const hb = c.deploy(0, { code: (x) => x.slice(0, 200) + (x[200] === 'f' ? 'e' : 'f') + x.slice(201) });
    p = await M.nextStep(rec, c.rpc, rec.deployer, { hashes: [hb] });
    ok(!p.ready && p.stop && /not the frozen build/.test(p.reason), 'page RED: the code at step 1\'s address is not the frozen runtime (receipt fine)');
    c = chain(M, rec);
    const hn = c.deploy(0, { tx: { nonce: '0x' + (BigInt(rec.nonceN) + 7n).toString(16) } });
    ok(/STOP/.test((await M.nextStep(rec, c.rpc, rec.deployer, { hashes: [hn] })).reason), 'page RED: step 1 sent at another nonce');
    c = chain(M, rec);
    const h1 = c.deploy(0);
    c.st.latest = BigInt(rec.nonceN) + 2n;
    ok(/another transaction used a pack nonce/.test((await M.nextStep(rec, c.rpc, rec.deployer, { hashes: [h1] })).reason), 'page RED: a foreign transaction took nonce N+1');
    c = chain(M, rec, { minHold: 0n });
    const hs = [0, 1, 2, 3, 4].map((j) => c.deploy(j));
    ok(/hold floor/.test((await M.nextStep(rec, c.rpc, rec.deployer, { hashes: hs })).reason), 'page RED (N4): the guarantee step while the floor is 0');
    c.st.minHold = 9n;
    p = await M.nextStep(rec, c.rpc, rec.deployer, { hashes: hs });
    ok(p.ready && p.k === 5, 'page: the guarantee step once the floor is not 0');
    c.st.code[pred.G] = '0x60';
    ok(/already code/.test((await M.nextStep(rec, c.rpc, rec.deployer, { hashes: hs })).reason), 'page RED: code already at the next address');
    c = chain(M, rec); c.st.code[rec.slots[0].address] = '0x6001';
    ok(/another code is at the reserved address/.test((await M.nextStep(rec, c.rpc, rec.deployer, { hashes: [] })).reason), 'page RED: foreign code at a reserved address');
    ok(/TEST FIXTURE/.test((await M.nextStep(fx, chain(M, rec).rpc, rec.deployer, { hashes: [] })).reason), 'page RED: a test fixture record');
    /* checkStep / checkCode */
    c = chain(M, rec); const hg = c.deploy(0);
    const tx = c.st.txs[hg], rc = c.st.rcs[hg];
    ok(M.checkStep(rec, 0, tx, rc).length === 0, 'checkStep: a good step 1');
    ok(M.checkStep(rec, 0, { ...tx, from: rec.existing.prevVault }, rc).length > 0 && M.checkStep(rec, 0, { ...tx, input: tx.input + '00' }, rc).length > 0
      && M.checkStep(rec, 0, tx, { ...rc, status: '0x0' }).length > 0 && M.checkStep(rec, 0, tx, { ...rc, contractAddress: pred.R }).length > 0
      && M.checkStep(rec, 0, { ...tx, to: pred.V }, rc).length > 0 && M.checkStep(rec, 0, { ...tx, nonce: '0x0' }, rc).length > 0, 'checkStep RED: other signer, other data, failed, other address, a call, other nonce');
    ok((await M.checkCode(rec, 0, '0x')).length > 0 && (await M.checkCode(rec, 0, '0x' + RUNTIME.K + '00')).length > 0 && (await M.checkCode(rec, 0, '0x' + RUNTIME.K)).length === 0, 'checkCode: empty and longer code refused, the template accepted');
    /* P2 before funding */
    c = chain(M, rec); [0, 1, 2, 3, 4, 5].forEach((j) => c.deploy(j));
    ok((await M.beforeFunding(rec, c.rpc)).length === 0, 'P2: the vault names V3 as the one before it, both twins read the vault');
    c.st.prev = rec.existing.v3Weekly;
    ok((await M.beforeFunding(rec, c.rpc)).some((x) => /previous vault/.test(x)), 'P2 RED: the vault names another previous vault');
    c.st.prev = rec.existing.prevVault; c.st.twinVault = rec.existing.prevVault;
    ok((await M.beforeFunding(rec, c.rpc)).filter((x) => /fund nothing/.test(x)).length === 2, 'P2 RED: both twins read the current holders vault instead (R2-F3)');
    /* the reserved places */
    c = chain(M, rec); [0, 1, 2, 3].forEach((j) => c.deploy(j));
    ok(/AFTER step 6/.test((await M.nextSlot(rec, c.rpc, 0, rec.deployer)).reason), 'slots RED: the pack wallet before step 6');
    p = await M.nextSlot(rec, c.rpc, 0, '0x7e57000000000000000000000000000000000002');
    ok(p.ready && p.what === 'deploy' && p.to === M.CREATE2_PROXY && p.data === M.slotData(rec.slots[0]), 'slots: another wallet is offered the frozen Life entry deploy');
    c.st.code[rec.slots[1].address] = '0x6002';
    ok(/another code/.test((await M.nextSlot(rec, c.rpc, 1, '0x7e57000000000000000000000000000000000002')).reason), 'slots RED: foreign code at the Life revive address');
  }
  return fails;
}

const results = [];
const R = (ok, what) => { results.push({ ok, what }); console.log((ok ? 'ok ' : 'KO ') + what); };
const P4 = await import(pathToFileURL(path.join(HERE, 'pack-v4.js')).href);
const f0 = await suite(P4, true);
R(f0.length === 0, 'pack-v4.js: the whole suite holds (' + f0.length + ' failed)');

/* --- the noter's pure part --- */
{
  const fx = clone(REC); fx.fixture = true;
  R(!(await NOTER.notePack({ rec: fx, hashes: [], txs: [], rcs: [], verdicts: [] })).ok, 'noter RED: a test fixture record');
  const c = chain(P4, REC); const hs = [0, 1, 2, 3, 4, 5].map((j) => c.deploy(j));
  const txs = hs.map((h) => ({ ...c.st.txs[h] })), rcs = hs.map((h) => c.st.rcs[h]);
  const good = await NOTER.notePack({ rec: REC, hashes: hs, txs, rcs, verdicts: [{ ok: true }, { ok: true }] });
  R(good.ok && good.record.steps.length === 6 && good.record.steps[3].address === P4.packAddresses(REC).V, 'noter: six good steps give the deployed record (vault at its predicted address)');
  R(!(await NOTER.notePack({ rec: REC, hashes: hs, txs, rcs, verdicts: [{ ok: true }, { ok: false }] })).ok, 'noter RED: the verifier fails on one node');
  R(!(await NOTER.notePack({ rec: REC, hashes: [hs[0], ...hs.slice(0, 5)], txs, rcs, verdicts: [{ ok: true }, { ok: true }] })).ok, 'noter RED: a hash given twice');
  R(NOTER.decision(null, 'a') === 'write' && NOTER.decision('a', 'a') === 'unchanged' && /nothing overwritten/.test(NOTER.decision('a', 'b')), 'noter: write once, never overwrite another record');
}

/* --- the preparer, end to end on its refusals (nothing may be written) --- */
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-v4-prep-'));
  const run = (envx) => spawnSync(process.execPath, [path.join(HERE, 'contracts', 'preparer-deploiement-pack-v4.mjs')], { encoding: 'utf8', env: { ...process.env, PACK_OUT_DIR: tmp, ...envx }, timeout: 240000 });
  const fz = clone(FZ); const rel = Object.keys(fz.contracts.BlockSlotsTB.sources)[0]; fz.contracts.BlockSlotsTB.sources[rel].sha256 = sha('not the file');
  const fzDir = path.join(tmp, 'proj', 'freeze'); fs.mkdirSync(fzDir, { recursive: true });
  for (const c of Object.values(FZ.contracts)) for (const r of Object.keys(c.sources)) { fs.mkdirSync(path.dirname(path.join(tmp, 'proj', r)), { recursive: true }); fs.copyFileSync(path.join(REC.freeze.project, r), path.join(tmp, 'proj', r)); }
  fs.writeFileSync(path.join(fzDir, 'FREEZE.json'), JSON.stringify(fz));
  const a = run({ PACK_V4_FREEZE: path.join(fzDir, 'FREEZE.json') });
  R(a.status !== 0 && /REFUSED: N2: /.test(a.stderr) && !fs.existsSync(path.join(tmp, 'economie-v4-pack-deploiement.js')), 'preparer RED (N2): a freeze whose source hash is not the file on disk', (a.stderr.match(/REFUSED[^\n]*/) || [''])[0].slice(0, 140));
  const b = run({ PACK_MARGIN_H: '40' });
  R(b.status !== 0 && /REFUSED: P3: /.test(b.stderr) && !fs.existsSync(path.join(tmp, 'economie-v4-pack-deploiement.js')), 'preparer RED (P3): week 1 ends in less than a 40 h margin (live chain read)', (b.stderr.match(/REFUSED[^\n]*/) || [''])[0].slice(0, 140));
  const cN = run({ PACK_NONCE_EXPECTED: String(BigInt(REC.nonceN) + 1000n) });
  R(cN.status !== 0 && /not the announced/.test(cN.stderr) && !fs.existsSync(path.join(tmp, 'economie-v4-pack-deploiement.js')), 'preparer RED: the live nonce is not the announced one', (cN.stderr.match(/REFUSED[^\n]*/) || [''])[0].slice(0, 140));
  fs.rmSync(tmp, { recursive: true, force: true });
}

/* --- the fork rehearsal's log (read, never re-judged here) --- */
{
  const f = path.join(HERE, 'contracts', 'cache', 'repetition-pack-v4.json');
  if (!fs.existsSync(f)) console.log('SKIPPED the fork rehearsal log: ' + f + ' is not there');
  else {
    const j = JSON.parse(fs.readFileSync(f, 'utf8'));
    R(j.packSha256 === REC.packSha256 && j.lines.length > 0 && j.lines.every((l) => l.ok), 'the fork rehearsal of THIS record: ' + j.lines.filter((l) => l.ok).length + '/' + j.lines.length + ' checks held');
    R(Array.isArray(j.slots) && j.slots.every((s, k) => s.codehash === REC.slots[k].codehash), 'the code hashes MEASURED on the fork = the pinned ones');
  }
}

/* --- mutants of pack-v4.js: each must make the suite fail --- */
{
  const src = fs.readFileSync(path.join(HERE, 'pack-v4.js'), 'utf8');
  const MUT = [
    ['weekGuard: the week flip ignored', 'if (cur !== st) return', 'if (false) return'],
    ['weekGuard: the margin ignored', 'if (fin - n < m) return', 'if (false) return'],
    ['the page margin back to 30 minutes', 'export const SIGN_MARGIN_S = 6n * 3600n;', 'export const SIGN_MARGIN_S = 30n * 60n;'],
    ['the page margin back to 1 hour, the preparer\'s kept', 'export const SIGN_MARGIN_S = 6n * 3600n;', 'export const SIGN_MARGIN_S = 3600n;'],
    ['weekGuard: an ended week accepted', 'if (n >= fin) return', 'if (false) return'],
    ['ruleP1: a router place accepted', 'if (!s || s.direct !== true) ko.push', 'if (!s) ko.push'],
    ['wiring: the vault kind word not checked', "if (v[16 + 2 * i] !== w(1)) bad.push", 'if (false) bad.push'],
    ['ruleN4: floor 0 accepted', 'return BigInt(minHoldBeforeStart) > 0n ? null', 'return BigInt(minHoldBeforeStart) >= 0n ? null'],
    ['nextStep: the earlier code not compared', 'if (kc.length) return no(\'STOP at step', 'if (false) return no(\'STOP at step'],
    ['nextStep: the guarantee floor not read', "if (LETTERS[k] === 'G') {", 'if (false) {'],
    ['checkStep: the nonce not compared', 'if (BigInt(tx.nonce) !== N + BigInt(k)) ko.push', 'if (false) ko.push'],
    ['beforeFunding: a twin\'s vault not compared', 'if (v !== pred.V) ko.push', 'if (false) ko.push'],
    ['ruleN2: a changed source accepted', 'if (disk[rel] !== s.sha256) ko.push', 'if (false) ko.push'],
    ['lifeRuntime: the vault immutable left empty', "(k === 'tblock' || k === 'vault' || k === 'likes') ? wa(a[k])", "(k === 'tblock' || k === 'likes') ? wa(a[k]) : k === 'vault' ? w(0)"],
  ];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-v4-mut-'));
  for (const f of ['keccak.js', 'pack-economie-v2.js', 'pack-v3.js']) fs.copyFileSync(path.join(HERE, f), path.join(dir, f));
  let killed = 0;
  for (const [k, [title, from, to]] of MUT.entries()) {
    if (src.split(from).length !== 2) { R(false, 'mutant "' + title + '": its pattern is not found exactly once (not run)'); continue; }
    const f = path.join(dir, 'pack-v4-m' + k + '.js');
    fs.writeFileSync(f, src.replace(from, () => to));
    let fails;
    try { fails = await suite(await import(pathToFileURL(f).href)); } catch (e) { fails = ['threw: ' + String(e.message || e).slice(0, 80)]; }
    const dead = fails.length > 0;
    if (dead) killed++;
    R(dead, 'mutant "' + title + '" ' + (dead ? 'killed by ' + fails.length + ' check(s), first: ' + fails[0] : 'SURVIVED'));
  }
  R(killed === MUT.length, 'mutants: ' + killed + ' killed of ' + MUT.length);
  fs.rmSync(dir, { recursive: true, force: true });
}

const bad = results.filter((x) => !x.ok);
console.log('\n' + (bad.length ? bad.length + ' FAILED of ' + results.length : 'ALL ' + results.length + ' TOP-LEVEL CHECKS HOLD') + ' (the pack-v4.js suite itself: ' + 'see the ok/KO lines above)');
process.exit(bad.length ? 1 : 0);
