/* repetition-pack-v4-fork.mjs - the FULL rehearsal of the holders vault V4 game pack on a Base fork (base anvil: TBLOCK is a B20 and
 *   needs Base's precompiles). Simulation only: the owner's address is impersonated ON THE FORK, inside an evm_snapshot that is
 *   reverted at the end; nothing is signed, nothing is sent to Base.
 *   A. the six steps: before each one the PAGE's own check (pack-v4.js nextStep, the deployer wallet, the fork as its provider) must
 *      offer exactly the frozen creation at nonceN + k; the EXACT frozen bytes are sent from the record's deployer; the page's
 *      after-step check (checkStep) must hold; the record's nonce is the fork's (raised only if the fork is behind, said);
 *   B. the noter logic on the fork (verifyPack, readNodes, notePack) and P2 before any fund (beforeFunding);
 *   C. the two reserved Life places: deployed through the REAL deterministic CREATE2 deployer with the frozen calldata (the page's
 *      nextSlot plan), measured code hash = the pinned one = the one pack-v4.js computes from the template; both armed;
 *   D. plays paid in TBLOCK by a test player (TBLOCK dealt from the v4 PoolManager on the fork, locked 2 x minHold): a skin mint, a
 *      roll, a spin, a Life entry and a Life revive, each credited in V4 exactly as the vault measured it, none in V3;
 *   E. the week-flip refusal, from the initial state again: the three games, then (1) the page offers the vault at exactly 6 h left
 *      and refuses it at 21,599 s, 3,600 s and 1,000 s left (last 6 hours), (2) past epochEnd the page refuses it (the week changed) and the vault creation reverts on chain.
 * The fork may be shared: everything runs inside snapshots; the vault's code is re-checked before each phase (INTERFERED = stop).
 * Usage (from contracts/): [PACK_RECORD=<economie-v4-pack-deploiement.js>] [FORK_RPC=http://127.0.0.1:9566] node repetition-pack-v4-fork.mjs */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(HERE, '..');
const imp = (f) => import(pathToFileURL(path.join(APP, f)).href);
const { selecteur } = await imp('keccak.js');
const P4 = await imp('pack-v4.js');
const NOTER = await import(pathToFileURL(path.join(HERE, 'noter-deploiement-pack-v4.mjs')).href);
const { ADRESSES } = await imp('multipool.js');

const env = (k) => String(process.env[k] || '').trim();
const FORK = env('FORK_RPC') || 'http://127.0.0.1:9566';
const { PACK_V4: rec } = await import(pathToFileURL(path.resolve(env('PACK_RECORD') || path.join(APP, 'economie-v4-pack-deploiement.js'))).href);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

let id = 0;
async function r(method, params = []) {
  const j = await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }).then((x) => x.json());
  if (j.error) throw new Error(method + ': ' + JSON.stringify(j.error).slice(0, 400));
  return j.result;
}
const forkRpc = (m, p) => r(m, p);
const w = (x) => BigInt(x).toString(16).padStart(64, '0');
const wa = (a) => P4.address(a).slice(2).padStart(64, '0');
const cd = (sig, ...words) => selecteur(sig) + words.join('');
const call = async (to, sig, ...words) => r('eth_call', [{ to, data: cd(sig, ...words) }, 'latest']);
const num = async (to, sig, ...words) => BigInt(await call(to, sig, ...words));
const adr = async (to, sig, ...words) => '0x' + String(await call(to, sig, ...words)).slice(26);
const imper = new Set();
async function send(from, to, data, { expectFail = false, gas } = {}) {
  if (!imper.has(from)) { await r('anvil_impersonateAccount', [from]); imper.add(from); }
  const tx = { from, data };
  if (to) tx.to = to;
  if (gas === 'margin') { const est = BigInt(await r('eth_estimateGas', [tx])); tx.gas = '0x' + (est * 13n / 10n).toString(16); }
  else if (gas) tx.gas = gas;
  let h;
  try { h = await r('eth_sendTransaction', [tx]); } catch (e) { if (expectFail) return { fail: String(e.message || e) }; throw e; }
  let rc = null;
  for (let i = 0; i < 100 && !rc; i++) { rc = await r('eth_getTransactionReceipt', [h]); if (!rc) await new Promise((o) => setTimeout(o, 100)); }
  if (!rc) throw new Error('no receipt for ' + h);
  if (rc.status !== '0x1' && !expectFail) {
    const why = await r('eth_call', [tx, 'latest']).then(() => 'no revert on replay', (e) => String(e.message || e));
    throw new Error('reverted: ' + (to || 'creation') + ' ' + data.slice(0, 10) + ' · ' + why);
  }
  return { h, rc, gas: parseInt(rc.gasUsed, 16) };
}
async function warp(t) { await r('evm_setNextBlockTimestamp', [Number(t)]); await r('evm_mine', []); }
const now = async () => BigInt(parseInt((await r('eth_getBlockByNumber', ['latest', false])).timestamp, 16));
const res = { fork: FORK, packSha256: rec.packSha256, lines: [] };
let ko = 0;
const t = (ok, what, seen = '') => { res.lines.push({ ok: !!ok, what, seen: String(seen) }); if (!ok) { ko++; console.log('KO', what, seen); } else console.log('ok', what, seen === '' ? '' : '· ' + seen); return ok; };

/* ---------- 0. the record and the fork ---------- */
const bad = await P4.integrity(rec);
if (bad.length) throw new Error('record integrity MISMATCH: ' + bad.join(', '));
if (BigInt(await r('eth_chainId')) !== 8453n) throw new Error('the fork is not Base');
const pred = P4.packAddresses(rec);
const OWNER = P4.address(rec.deployer), N = BigInt(rec.nonceN), X = rec.existing, Q = rec.params;
const PM = P4.address(ADRESSES.POOL_MANAGER);
const START = BigInt(rec.week.start), END = BigInt(rec.week.endUtc);
const V3 = X.prevVault;
res.forkBlock = parseInt(await r('eth_blockNumber'), 16);
res.t0 = Number(await now());
res.nonceForkBefore = BigInt(await r('eth_getTransactionCount', [OWNER, 'latest'])).toString();
const alive = async (what) => { const c = await r('eth_getCode', [pred.V, 'latest']); if (c === '0x') throw new Error('INTERFERED before ' + what + ': the vault code is gone (another client reverted the fork)'); };
const keeper = await adr(X.likes, 'keeper()');
const refreshPrice = async () => {
  const c = await send(keeper, X.likes, cd('setPrice(uint256)', w(await num(X.likes, 'price()'))), { expectFail: true });
  return !c.fail && c.rc.status === '0x1';
};
/** deploys step k exactly as the page would offer it; returns the tx hash */
async function pageStep(k, hashes, label = '') {
  const e = rec.steps[k];
  const data = P4.stepCreation(rec, k, pred);
  const p = await P4.nextStep(rec, forkRpc, OWNER, { hashes });
  t(p.ready && p.k === k && p.data === data && BigInt(p.nonce) === N + BigInt(k) && p.expected === pred[e.letter] && sha(data) === e.sha256Creation,
    label + 'page check before step ' + (k + 1) + ' ' + P4.PRODUCT[e.letter] + ': ready, the frozen creation (sha256 ' + e.sha256Creation.slice(0, 12) + '…) at nonce ' + (N + BigInt(k)), p.reason || '');
  const est = BigInt(await r('eth_estimateGas', [{ from: OWNER, data }]));
  const s = await send(OWNER, null, data);
  const tx = await r('eth_getTransactionByHash', [s.h]);
  const ctl = P4.checkStep(rec, k, tx, s.rc);
  t(ctl.length === 0, label + 'step ' + (k + 1) + ' ' + P4.PRODUCT[e.letter] + ' landed at ' + pred[e.letter] + ' (page check after the receipt)', ctl.join(' · ') || 'gas ' + s.gas + ' (estimate ' + est + ')');
  return { h: s.h, gas: s.gas, est: Number(est) };
}

const snap = await r('evm_snapshot');
try {
  /* ---------- A. the six steps ---------- */
  if (BigInt(res.nonceForkBefore) > N) throw new Error('the fork nonce ' + res.nonceForkBefore + ' is above the record nonce ' + N + ': the record is stale (prepare again)');
  res.nonceRaised = BigInt(res.nonceForkBefore) !== N;
  if (res.nonceRaised) await r('anvil_setNonce', [OWNER, '0x' + N.toString(16)]);
  t(BigInt(await r('eth_getTransactionCount', [OWNER, 'latest'])) === N, 'fork nonce of the owner = the record nonceN ' + N + (res.nonceRaised ? ' (raised from ' + res.nonceForkBefore + ', fork only)' : ' (the fork\'s own, not changed)'));
  if (BigInt(await r('eth_getBalance', [OWNER, 'latest'])) < 10n ** 16n) { await r('anvil_setBalance', [OWNER, '0x' + (10n ** 17n).toString(16)]); res.ownerBalanceSet = true; }
  const p0 = await P4.nextStep(rec, forkRpc, '0x7e57000000000000000000000000000000000001', { hashes: [] });
  t(!p0.ready && /not the pack deployer/.test(p0.reason), 'page refuses another wallet than the deployer', p0.reason);
  const hashes = [];
  res.steps = [];
  for (let k = 0; k < rec.steps.length; k++) {
    const s = await pageStep(k, hashes);
    hashes.push(s.h);
    res.steps.push({ letter: rec.steps[k].letter, address: pred[rec.steps[k].letter], gasUsed: s.gas, gasEstimate: s.est, bytes: rec.steps[k].creationBytes });
  }
  res.gasTotal = res.steps.reduce((a, e) => a + e.gasUsed, 0);
  const pd = await P4.nextStep(rec, forkRpc, OWNER, { hashes });
  t(!pd.ready && pd.done === true, 'page after step 6: all six deployed (nothing more offered)', pd.reason);

  /* ---------- B. the noter and P2 ---------- */
  await alive('the noter');
  for (let k = 0; k < rec.steps.length; k++) {
    const kc = await P4.checkCode(rec, k, await r('eth_getCode', [pred[rec.steps[k].letter], 'latest']));
    t(kc.length === 0, P4.PRODUCT[rec.steps[k].letter] + ' at its predicted address holds the frozen runtime (' + rec.steps[k].runtimeBytes + ' bytes, immutables masked)', kc.join(' · '));
  }
  const { reads, disagreement } = await NOTER.readNodes(rec, hashes, [{ url: FORK, rpc: forkRpc }, { url: FORK + ' (read again)', rpc: forkRpc }]);
  const v = reads[0].v;
  const failed = v.lines.filter((l) => !l.ok);
  t(!disagreement, 'noter: the two reads agree on every step (both are the SAME fork: the two-node check is the CLI\'s)');
  t(failed.length === 0, 'noter: verifyPack ' + (v.lines.length - failed.length) + '/' + v.lines.length + ' lines hold', failed.map((l) => l.what + ' = ' + l.seen).join(' | '));
  const nr = await NOTER.notePack({ rec, hashes, txs: reads[0].txs, rcs: reads[0].rcs, verdicts: reads.map((x) => x.v), rehearsal: true });
  t(nr.ok, 'noter: notePack builds the deployed record', nr.ok ? 'N ' + nr.record.nonceN : nr.why);
  if (nr.ok) { fs.mkdirSync(path.join(HERE, 'cache'), { recursive: true }); const out = path.join(HERE, 'cache', 'repetition-economie-v4-pack-deploye.js'); fs.writeFileSync(out, nr.text); res.record = out; }
  res.verifier = { lines: v.lines.length, hold: v.lines.length - failed.length };
  const p2 = await P4.beforeFunding(rec, forkRpc);
  t(p2.length === 0, 'P2 before any fund: V4 holds the frozen code, V4.PREV() = V3 ' + V3 + ', Weekly and Guarantee VAULT() = V4 ' + pred.V, p2.join(' · '));
  t((await adr(pred.V, 'PREV()')) === V3 && (await adr(pred.Wk, 'VAULT()')) === pred.V && (await adr(pred.G, 'VAULT()')) === pred.V, 'read directly: V4.PREV() == V3, Weekly.VAULT() == V4, Guarantee.VAULT() == V4');
  for (const l of ['K', 'R', 'S']) t((await num(pred[l], 'wired()')) === 1n, P4.PRODUCT[l] + '.wired() = true (the vault lists it, START week ' + START + ' running)');
  t((await num(V3, 'isGame(address)', wa(pred.K))) === 0n && (await num(V3, 'isGame(address)', wa(pred.R))) === 0n && (await num(V3, 'isGame(address)', wa(pred.S))) === 0n, 'V3 lists none of the three new games');
  const floor = await num(pred.V, 'minHoldAt(uint256)', w(START - 1n));
  const wn = await num(pred.G, 'weekNeed(uint256)', w(START));
  t(floor > 0n && wn > 0n, 'N4: V4.minHoldAt(' + (START - 1n) + ') != 0 (V3\'s answer), the guarantee photographed week ' + START + ' at deploy', 'floor ' + floor + ' · weekNeed ' + wn);

  /* ---------- C. the two reserved Life places ---------- */
  const any = '0x7e5700000000000000000000000000000000c2e9';
  await r('anvil_setBalance', [any, '0xde0b6b3a7640000']);
  t(String(await r('eth_getCode', [P4.CREATE2_PROXY, 'latest'])).toLowerCase() === P4.CREATE2_PROXY_CODE, 'the fork has the CREATE2 deployer ' + P4.CREATE2_PROXY + ' with its known code');
  res.slots = [];
  for (const [k, s] of rec.slots.entries()) {
    const data = P4.slotData(s);
    const p = await P4.nextSlot(rec, forkRpc, k, any);
    t(p.ready && p.what === 'deploy' && p.data === data && p.to === P4.CREATE2_PROXY && sha(data) === s.calldataSha256, 'page plan for ' + s.product + ' = the frozen deploy (calldata sha256 ' + s.calldataSha256.slice(0, 12) + '…)', p.reason || '');
    const d = await send(any, P4.CREATE2_PROXY, data);
    const tx = await r('eth_getTransactionByHash', [d.h]);
    const code = await r('eth_getCode', [s.address, 'latest']);
    const measured = '0x' + P4.keccakHex(code.replace(/^0x/, ''));
    const kc = P4.checkSlot(rec, k, tx, d.rc, code);
    t(kc.length === 0 && measured === s.codehash && measured === P4.lifeCodeHash(rec.life, s.args), s.product + ' deployed through the CREATE2 deployer by an arbitrary wallet at its pinned address ' + s.address + '; measured code hash = pinned = computed from the template', measured + ' · gas ' + d.gas);
    res.slots.push({ product: s.product, address: s.address, codehash: measured, gas: d.gas });
  }
  for (const k of [0, 1]) {
    const p = await P4.nextSlot(rec, forkRpc, k, any);
    t(p.ready && p.what === 'arm' && p.to === pred.V, 'page plan for place ' + (k + 1) + ' is now armGame(' + k + ')', p.reason || '');
    const a = await send(any, pred.V, p.data);
    const at = await num(pred.V, 'armedAt(uint256)', w(k));
    t(at > 0n && (await num(pred.V, 'slotActive(uint256)', w(k))) === 1n && (await num(rec.slots[k].address, 'wired()')) === 1n, 'vault.armGame(' + k + ') accepted the ' + rec.slots[k].product + ' (pinned hash, direct-game checks): active and wired at once', 'armedAt ' + at + ' · gas ' + a.gas);
    t((await P4.nextSlot(rec, forkRpc, k, any)).done === true, 'the page then says ' + rec.slots[k].product + ' is armed');
  }
  const forged = rec.slots[0].initcode + '00';
  const fAt = P4.create2Address(P4.CREATE2_PROXY, rec.slots[0].salt, '0x' + P4.keccakHex(forged.slice(2)));
  t(fAt !== rec.slots[0].address && (await num(pred.V, 'isGame(address)', wa(fAt))) === 0n, 'any other init code (one byte more, same salt) lands elsewhere, at no game', fAt);

  /* ---------- D. plays paid in TBLOCK ---------- */
  await alive('the plays');
  const age0 = (await now()) - (await num(X.likes, 'priceSetAt()'));
  res.priceAgeAtStart = Number(age0);
  if (age0 > 3600n) res.priceRefreshed = await refreshPrice();
  const age = (await now()) - (await num(X.likes, 'priceSetAt()'));
  t(age <= BigInt(Q.gameMaxPriceAge), 'the hearts price is younger than the games\' max age ' + Q.gameMaxPriceAge + ' s', 'age ' + age + ' s' + (res.priceRefreshed !== undefined ? ' (same price written again by the hearts price setter on the fork: ' + res.priceRefreshed + ')' : ''));
  const player = '0x7e57000000000000000000000000000000045601';
  await r('anvil_setBalance', [player, '0xde0b6b3a7640000']);
  const need = await num(X.likes, 'minHold()');
  const unitR = await num(pred.R, 'rollPrice()'), unitS = await num(pred.S, 'spinPrice()'), unitK = await num(pred.K, 'mintPrice()');
  const dueE0 = await num(rec.slots[0].address, 'entryPrice()'), dueR0 = await num(rec.slots[1].address, 'entryPrice()');
  const give = need * 2n + unitR + unitS + unitK + dueE0 + dueR0 + 10n ** 18n;
  t((await num(X.tblock, 'balanceOf(address)', wa(PM))) > give, 'the v4 PoolManager holds enough TBLOCK to deal to the test player (fork only)');
  await send(PM, X.tblock, cd('transfer(address,uint256)', wa(player), w(give)));
  await send(player, X.tblock, cd('approve(address,uint256)', wa(X.lock), w(need * 2n)));
  await send(player, X.lock, cd('lock(uint256,uint256)', w(need * 2n), w((await now()) + 60n * 86400n)));
  for (const g of [pred.K, pred.R, pred.S, rec.slots[0].address, rec.slots[1].address]) await send(player, X.tblock, cd('approve(address,uint256)', wa(g), w((1n << 256n) - 1n)));
  t((await num(X.lock, 'activeLockedOf(address)', wa(player))) === need * 2n, 'test player dealt TBLOCK and locked 2 x minHold on the live lock', 'locked ' + need * 2n);
  const bal = async (a) => num(X.tblock, 'balanceOf(address)', wa(a));
  const credit = async () => num(pred.V, 'gamePlayIn(uint256,address)', w(START), wa(player));
  const v3credit0 = await num(V3, 'gamePlayIn(uint256,address)', w(START), wa(player));
  res.plays = [];
  const play = async (label, to, data, wantVault) => {
    const vb = await bal(pred.V), c0 = await credit(), pb = await bal(player);
    const s = await send(player, to, data, { gas: 'margin' });
    const got = (await bal(pred.V)) - vb, cr = (await credit()) - c0, paid = pb - (await bal(player));
    const unc = await num(pred.V, 'uncredited()');
    t(got === wantVault && cr === got && unc === 0n, label + ' paid in TBLOCK: V4 received exactly its share and credited exactly that as play (nothing left unlooked at)', 'paid ' + paid + ' · to the vault ' + got + ' · credited ' + cr + ' · gas ' + s.gas);
    res.plays.push({ label, paid: paid.toString(), toVault: got.toString(), credited: cr.toString(), gas: s.gas });
  };
  const hues = [10, 20, 30, 40, 50, 60, 70].map(w);
  const recipe = await num(pred.K, 'packRecipe(uint16[7])', ...hues);
  const spK = await call(pred.K, 'split(uint256)', w(unitK));
  await play('a skin mint', pred.K, cd('mint(address,uint64,uint256)', wa(X.tblock), w(recipe), w(unitK)), BigInt('0x' + spK.slice(66, 130)));
  const spR = await call(pred.R, 'splitOf(uint256)', w(unitR));
  await play('a roll', pred.R, cd('roll(uint8[5],uint256)', w(0), w(0), w(0), w(0), w(0), w(unitR)), BigInt('0x' + spR.slice(130, 194)));
  const spS = await call(pred.S, 'splitOf(uint256)', w(unitS));
  await play('a spin', pred.S, cd('spin(uint256,uint256)', w(1), w(unitS)), BigInt('0x' + spS.slice(130, 194)));
  const dueE = await num(rec.slots[0].address, 'entryPrice()');
  await play('a Life entry ($2) through reserved place 1', rec.slots[0].address, cd('enter(address,uint256)', wa(X.tblock), w(dueE)), dueE);
  const dueR = await num(rec.slots[1].address, 'entryPrice()');
  await play('a Life revive ($1) through reserved place 2', rec.slots[1].address, cd('enter(address,uint256)', wa(X.tblock), w(dueR)), dueR);
  const total = res.plays.reduce((a, p) => a + BigInt(p.credited), 0n);
  t((await credit()) === total && (await num(pred.V, 'gameTotalIn(uint256)', w(START))) === total, 'V4 week-' + START + ' play of the test player = the sum of the five measured vault shares, and the week total too', total);
  t((await num(V3, 'gamePlayIn(uint256,address)', w(START), wa(player))) === v3credit0, 'V3 saw none of it (its week-' + START + ' play of the player is unchanged)');
  t((await num(pred.R, 'pot()')) > 0n && (await num(pred.S, 'pot()')) > 0n, 'the rolls and slots pots hold their share');
} finally {
  for (const a of imper) await r('anvil_stopImpersonatingAccount', [a]).catch(() => null);
  imper.clear();
  res.revertA = await r('evm_revert', [snap]);
}
t(res.revertA === true && (await r('eth_getCode', [pred.V, 'latest'])) === '0x', 'main run reverted (no vault code on the fork)');

/* ---------- E. the week-flip refusal, from the initial state ---------- */
const snapE = await r('evm_snapshot');
try {
  if (res.nonceRaised) await r('anvil_setNonce', [OWNER, '0x' + N.toString(16)]);
  if (BigInt(await r('eth_getBalance', [OWNER, 'latest'])) < 10n ** 16n) await r('anvil_setBalance', [OWNER, '0x' + (10n ** 17n).toString(16)]);
  const hashes = [];
  for (let k = 0; k < 3; k++) hashes.push((await pageStep(k, hashes, 'flip run: ')).h);
  const vData = P4.stepCreation(rec, 3, pred);
  /* (1) the last 6 hours of the week (P3: the page's margin = the preparer's 6 h): offered at exactly 21,600 s left, refused at
   *     21,599 s, 3,600 s and 1,000 s left */
  t(P4.SIGN_MARGIN_S === 21600n, 'flip run: the page margin is 6 h (21,600 s)', P4.SIGN_MARGIN_S);
  const tNow = await now();
  if (!t(tNow < END - 21600n, 'flip run: the fork clock is before the last 6 hours (so each point below is a forward warp)', tNow)) throw new Error('fork clock already inside the last 6 hours');
  await warp(END - 21600n);
  const p6 = await P4.nextStep(rec, forkRpc, OWNER, { hashes });
  t(p6.ready && p6.k === 3, 'flip run: exactly 21600 s before the week ends, the page still offers the vault step', p6.reason || '');
  for (const left of [21599n, 3600n, 1000n]) {
    await warp(END - left);
    const p1 = await P4.nextStep(rec, forkRpc, OWNER, { hashes });
    t(!p1.ready && /less than the 21600 s margin/.test(p1.reason), 'flip run: ' + left + ' s before the week ends, the page refuses the vault step (last 6 hours)', p1.reason);
  }
  /* (2) past epochEnd: refused by the page, and the vault reverts on chain */
  await warp(END + 60n);
  t((await num(X.likes, 'currentEpoch()')) === START + 1n, 'flip run: warped past epochEnd(' + START + ') = ' + END + ': hearts week ' + (START + 1n));
  const p2 = await P4.nextStep(rec, forkRpc, OWNER, { hashes });
  t(!p2.ready && /the week has changed/.test(p2.reason) && p2.stop === true, 'flip run: the page refuses the vault step (week changed, STOP)', p2.reason);
  const sim = await r('eth_call', [{ from: OWNER, data: vData }, 'latest']).then(() => 'no revert', (e) => String(e.message || e));
  const sent = await send(OWNER, null, vData, { expectFail: true, gas: '0x' + (8_000_000).toString(16) });
  res.flip = { simulation: sim.slice(0, 200), status: sent.rc ? sent.rc.status : sent.fail };
  t(/019af637|BadParams|revert/i.test(sim) && sent.rc && sent.rc.status === '0x0' && (await r('eth_getCode', [pred.V, 'latest'])) === '0x', 'flip run: the vault creation reverts on chain after the flip (BadParams 0x019af637), no code at the vault address; the three games stay unwired', sim.slice(0, 120) + ' · status ' + (sent.rc ? sent.rc.status : sent.fail));
  for (const l of ['K', 'R', 'S']) t((await num(pred[l], 'wired()')) === 0n, 'flip run: ' + P4.PRODUCT[l] + '.wired() = false (it takes no payment)');
} finally {
  for (const a of imper) await r('anvil_stopImpersonatingAccount', [a]).catch(() => null);
  res.revertE = await r('evm_revert', [snapE]);
  res.nonceForkAfter = BigInt(await r('eth_getTransactionCount', [OWNER, 'latest'])).toString();
  res.codeVAfter = await r('eth_getCode', [pred.V, 'latest']);
  res.tAfter = Number(await now());
}
t(res.revertE === true && res.nonceForkAfter === res.nonceForkBefore && res.codeVAfter === '0x', 'fork state reverted (owner nonce ' + res.nonceForkAfter + ', no vault code)', 'time after ' + res.tAfter + ' (before ' + res.t0 + ')');
const out = path.join(HERE, 'cache', 'repetition-pack-v4.json');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(res, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 1));
console.log('\n' + (ko ? ko + ' FAILED' : 'ALL ' + res.lines.length + ' CHECKS HOLD') + ' · gas of the six steps ' + res.gasTotal + ' · ' + out);
process.exit(ko ? 1 : 0);
