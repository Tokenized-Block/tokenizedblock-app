/* REHEARSAL 2026-12-01: Spore v1.6 "revival" path, end to end, on a LOCAL Base fork (base-anvil; forge's EVM cannot run the B20 stocks).
 *   A FRESH v1.6 stack (D:\tmp\forge-spore out/ artifacts, built from contracts/Spore.sol + SporePurse.sol) is deployed on the fork, on the
 *   LIVE R7 vault factory 0x443c...6daa and real Base USDC. Every actor (deployer, DEV, keeper, alice, eve) is an impersonated address that
 *   exists only on this fork; USDC is given by writing FiatToken's balance slot (9). Vault trades are the R7 vault's own trade(), called by
 *   the Spore keeper (the vault keeper the body names at grow()), exactly the call keeper-agentvault.js sends.
 *   Run: FORK=http://127.0.0.1:PORT node rehearsal-spore-revive-fork-20261201.mjs
 *   NE PROUVE PAS: mainnet gas/timing; the off-chain keeper brain (who it chooses to gift/breed/revive); a real day of price action
 *   (time is warped once, past the vaults' cooldowns, inside the pools' 6 h observation age). */
import { readFileSync } from 'node:fs';
const W = new URL('./', import.meta.url).href;
const { selecteur, keccak256Hex } = await import(W + 'keccak.js');

const RPC = process.env.FORK || 'http://127.0.0.1:8641';
const OUT = 'D:/tmp/forge-spore/out/';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const R7 = '0x443c4486340d2025bdf4d00cf9866ae259126daa';
const DEV = '0xa6cf99d35949c6cb911adb910078f4ca46f0f5d4';
const art = (f, c) => JSON.parse(readFileSync(OUT + f + '/' + c + '.json', 'utf8'));
const FACT = art('Spore.sol', 'SporeFactory'), MAKER = art('SporePurse.sol', 'SporePurseMaker');

/* ---------- errors of every contract on the path, for honest revert reasons ---------- */
const ERR = {};
for (const [f, c] of [['Spore.sol', 'SporeBody'], ['Spore.sol', 'SporeFactory'], ['Spore.sol', 'SporeBodyDeployer'], ['SporePurse.sol', 'SporePurse'], ['SporePurse.sol', 'SporePurseMaker'], ['AgentVault.sol', 'AgentVault']]) {
  for (const e of art(f, c).abi.filter((x) => x.type === 'error')) { const s = e.name + '(' + e.inputs.map((i) => i.type).join(',') + ')'; ERR[selecteur(s).toLowerCase()] = s; }
}
ERR['0x08c379a0'] = 'Error(string)'; ERR['0x4e487b71'] = 'Panic(uint256)';
const decodeErr = (data) => {
  if (!data || data === '0x') return 'empty revert';
  const s = data.slice(0, 10).toLowerCase(), name = ERR[s] || ('unknown ' + s);
  if (s === '0x08c379a0') { try { const len = Number(BigInt('0x' + data.slice(74, 138))); return 'Error("' + Buffer.from(data.slice(138, 138 + len * 2), 'hex').toString() + '")'; } catch (_) { return name; } }
  const types = (name.match(/\((.*)\)/) || [null, ''])[1].split(',').filter(Boolean);
  const args = []; for (let i = 10, k = 0; i + 64 <= data.length; i += 64, k++) { let v = BigInt('0x' + data.slice(i, i + 64)); if (/^int/.test(types[k] || '') && v >= 2n ** 255n) v -= 2n ** 256n; args.push(v.toString()); }
  return name + (args.length ? ' [' + args.join(', ') + ']' : '');
};

/* ---------- raw JSON-RPC ---------- */
let id = 0;
async function rpc(method, params = []) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  const j = await r.json(); if (j.error) { const e = new Error(j.error.message || 'rpc error'); e.data = j.error.data; throw e; } return j.result;
}
const hx = (n) => '0x' + BigInt(n).toString(16);
const pad = (a) => String(a).replace(/^0x/, '').toLowerCase().padStart(64, '0');
const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const enc = (sig, ...args) => selecteur(sig) + args.map((a) => typeof a === 'boolean' ? u(a ? 1 : 0) : (typeof a === 'string' && a.startsWith('0x') && a.length === 42) ? pad(a) : (typeof a === 'string' && a.length === 66) ? a.slice(2) : u(a)).join('');
const word = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
const call = async (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
const rU = async (to, sig, ...a) => word(await call(to, enc(sig, ...a)));
const rA = async (to, sig, ...a) => '0x' + (await call(to, enc(sig, ...a))).slice(26, 66);
const usdcOf = (w) => rU(USDC, 'balanceOf(address)', w);
const tokOf = (t, w) => rU(t, 'balanceOf(address)', w);
const f6 = (x) => (Number(x) / 1e6).toFixed(6);
const chainNow = async () => Number(BigInt((await rpc('eth_getBlockByNumber', ['latest', false])).timestamp));
const mine = (n = 1) => rpc('anvil_mine', [hx(n)]);

/* ---------- ledger: every tx, every check ---------- */
const TXS = [], CHECKS = [];
/* mode '' = must succeed (abort otherwise); 'soft' = may fail, recorded; 'neg' = a negative test, expected to fail */
async function tx(label, from, to, data, mode = '') {
  const expectFail = mode === 'neg', soft = mode === 'soft' || expectFail;
  let sim = null;
  try { await rpc('eth_call', [{ from, to, data, gas: hx(30_000_000) }, 'latest']); } catch (e) { sim = decodeErr(e.data); }
  const p = { from, data, gas: hx(30_000_000) }; if (to) p.to = to;
  const h = await rpc('eth_sendTransaction', [p]);
  let rc = null; for (let i = 0; i < 30 && !rc; i++) { rc = await rpc('eth_getTransactionReceipt', [h]); if (!rc) { await mine(1); await new Promise((o) => setTimeout(o, 200)); } }
  const ok = rc && rc.status === '0x1';
  const gas = rc ? Number(BigInt(rc.gasUsed)) : null;
  TXS.push({ label, ok, gas, revert: ok ? null : sim, expectFail });
  console.log(`  tx  ${ok ? 'status 1' : 'status 0'}  gas ${String(gas).padStart(9)}  ${label}${ok ? '' : '  REVERT: ' + sim}${expectFail ? '  (expected to fail)' : ''}`);
  if (!ok && !soft) { const e = new Error(label + ' reverted: ' + sim); e.revert = sim; throw e; }
  return { rc, ok, revert: sim };
}
function check(step, what, cond, detail = '') {
  CHECKS.push({ step, what, ok: !!cond, detail });
  console.log(`  ${cond ? 'PASS' : 'FAIL'}  [${step}] ${what}${detail ? '  -- ' + detail : ''}`);
  return !!cond;
}
const STEP = {}; const stepRes = (s, ok, why = '') => { STEP[s] = STEP[s] === false ? false : !!ok; if (why) STEP[s + ':why'] = (STEP[s + ':why'] ? STEP[s + ':why'] + ' | ' : '') + why; };

/* ---------- actors (fork-only addresses, impersonated) ---------- */
const mk = (tag) => '0x' + keccak256Hex(new TextEncoder().encode('rehearsal-revive-20261201-' + tag + '-' + Date.now())).slice(26);
const DEPLOYER = mk('deployer'), KEEPER = mk('keeper'), ALICE = mk('alice'), EVE = mk('eve');
async function fundUsdc(who, amount) {
  const slot = keccak256Hex(Buffer.from(pad(who) + u(9), 'hex'));
  await rpc('anvil_setStorageAt', [USDC, slot, '0x' + u(amount)]);
}
for (const a of [DEPLOYER, KEEPER, ALICE, EVE, DEV]) { await rpc('anvil_impersonateAccount', [a]); await rpc('anvil_setBalance', [a, hx(10n ** 19n)]); }
await fundUsdc(ALICE, 100_000_000n); await fundUsdc(EVE, 100_000_000n);
console.log('fork', RPC, 'block', Number(await rpc('eth_blockNumber')), '| keeper', KEEPER, '| alice', ALICE, '| eve', EVE);
console.log('alice USDC', f6(await usdcOf(ALICE)), '| eve USDC', f6(await usdcOf(EVE)));

const body = { };
const vaultsOf = async (b) => { const n = Number(await rU(b, 'vaultCount()')); const v = []; for (let i = 0; i < n; i++) v.push(await rA(b, 'vaults(uint256)', i)); return v; };
const vinfo = async (v) => {
  const st = await rA(v, 'STOCK()');
  const c = await call(v, enc('caps()'));
  return { v, stock: st, status: Number(await rU(v, 'status()')), usdc: await usdcOf(v), stockBal: await tokOf(st, v), cooldown: Number(word(c, 5)), lastTradeAt: Number(await rU(v, 'lastTradeAt()')) };
};
const show = async (name, b) => {
  const vs = await vaultsOf(b); const out = [];
  for (const v of vs) { const i = await vinfo(v); out.push(i); console.log(`    ${name} vault ${v.slice(0, 10)} stock ${i.stock.slice(0, 10)} status ${i.status} USDC ${f6(i.usdc)} stockBal ${i.stockBal} cooldown ${i.cooldown}s`); }
  console.log(`    ${name} body USDC ${f6(await usdcOf(b))} principal ${f6(await rU(b, 'principal()'))} asleep ${await rU(b, 'asleep()')} breedLeft ${await rU(b, 'breedLeft()')} breedMax ${f6(await rU(b, 'breedMaxUsdc()'))}`);
  return out;
};
const DH = keccak256Hex(new TextEncoder().encode('rehearsal-revive-20261201'));
async function buyAll(name, b, expectFail = false) {
  const now = await chainNow(); const res = [];
  for (const v of await vaultsOf(b)) {
    const amt = await usdcOf(v);
    const r = await tx(`${name} vault ${v.slice(0, 10)} trade(buy, ${f6(amt)} USDC)`, KEEPER, v, enc('trade(bool,uint256,uint256,uint256,bytes32)', true, amt, 0, now + 900, DH), 'soft');
    res.push({ v, ok: r.ok, revert: r.revert, stock: await tokOf(await rA(v, 'STOCK()'), v) });
  }
  return res;
}

let FAC, MKR;
try {
  /* ================= 1. deploy a fresh v1.6 stack ================= */
  console.log('\n== 1. deploy SporeFactory (live R7) + SporePurseMaker, link ==');
  const cfg = [USDC, R7, '0x' + '0'.repeat(40), '0x' + '0'.repeat(40), '0x' + '0'.repeat(40), '0x' + '0'.repeat(40), DEV, KEEPER].map(pad).join('') + u(15_000_000n) + u(15_000_000n) + u(1000);
  const d1 = await tx('deploy SporeFactory', DEPLOYER, null, FACT.bytecode.object + cfg);
  FAC = d1.rc.contractAddress.toLowerCase();
  const d2 = await tx('deploy SporePurseMaker(USDC)', DEPLOYER, null, MAKER.bytecode.object + pad(USDC));
  MKR = d2.rc.contractAddress.toLowerCase();
  await tx('maker.init(factory)', DEPLOYER, MKR, enc('init(address)', FAC));
  await tx('factory.linkPurseMaker(maker) from DEV', DEV, FAC, enc('linkPurseMaker(address)', MKR));
  const pm = await rA(FAC, 'purseMaker()');
  const fk = await rA(FAC, 'KEEPER()'), fr = await rA(FAC, 'R7()');
  const dep = await rA(FAC, 'DEPLOYER()'), code1 = await rA(dep, 'CODE1()');
  console.log('  factory', FAC, '| maker', MKR, '| deployer', dep, '| CODE1 size', ((await rpc('eth_getCode', [code1, 'latest'])).length - 2) / 2);
  stepRes(1, check(1, 'factory linked to maker, KEEPER and R7 as configured', pm === MKR && fk === KEEPER.toLowerCase() && fr === R7, `purseMaker ${pm} keeper ${fk} r7 ${fr}`));

  /* ================= 2. alice hatches A and S (+ B, the supplementary control), reveal, grow, buy ================= */
  console.log('\n== 2. alice hatches A and S (15 USDC each) + control B; reveal; grow; vaults buy ==');
  async function hatch(who, name) {
    await tx(`${name}: approve 15 USDC`, who, USDC, enc('approve(address,uint256)', FAC, 15_000_000n));
    await tx(`${name}: factory.hatch(15 USDC)`, who, FAC, enc('hatch(uint256)', 15_000_000n));
    const n = await rU(FAC, 'sporeCount()'); const b = await rA(FAC, 'spores(uint256)', n - 1n);
    console.log(`  ${name} =`, b);
    return b;
  }
  async function reveal(name, b) { await mine(2); await tx(`${name}: reveal()`, KEEPER, b, enc('reveal()')); }
  async function growAll(name, b) {
    const picks = (await call(b, enc('picks()'))); const k = Number(word(picks, 1));
    for (let i = 0; i < k; i++) await tx(`${name}: grow() #${i + 1}/${k}`, KEEPER, b, enc('grow()'));
    return k;
  }
  body.A = await hatch(ALICE, 'A'); body.S = await hatch(ALICE, 'S'); body.B = await hatch(ALICE, 'B (control)');
  for (const n of ['A', 'S', 'B']) await reveal(n, body[n]);
  const kA = await growAll('A', body.A), kS = await growAll('S', body.S), kB = await growAll('B', body.B);
  console.log(`  DNA picks: A ${kA}, S ${kS}, B ${kB} (the contract picks 3..5 stocks; every pick is grown, so no seed stays reserved)`);
  const g = {};
  for (const n of ['A', 'S', 'B']) g[n] = await show(n, body[n]);
  stepRes(2, check(2, 'A, S, B: every vault created and Running with USDC', ['A', 'S', 'B'].every((n) => g[n].length >= 3 && g[n].every((x) => x.status === 1 && x.usdc > 0n)),
    ['A', 'S', 'B'].map((n) => `${n}: ${g[n].length} vaults, status ${g[n].map((x) => x.status).join('/')}`).join('; ')));
  const buys = {};
  for (const n of ['A', 'S', 'B']) buys[n] = await buyAll(n, body[n]);
  for (const n of ['A', 'S', 'B']) (n === 'A' ? (c) => stepRes(2, c) : (c) => c)(check(n === 'A' ? 2 : '2-info', `${n}: every vault BOUGHT its stock (trade by the keeper)`, buys[n].every((x) => x.ok && x.stock > 0n), buys[n].map((x) => x.ok ? 'stock ' + x.stock : 'REVERT ' + x.revert).join('; ')));
  const gA2 = await show('A', body.A);

  /* ================= 3. alice brakes A ================= */
  console.log('\n== 3. alice brakes A (withdrawAll) ==');
  const stocksA = [...new Set(gA2.map((x) => x.stock))];
  const u0 = await usdcOf(ALICE); const s0 = {}; for (const s of stocksA) s0[s] = await tokOf(s, ALICE);
  const heldA = {}; for (const x of gA2) heldA[x.stock] = (heldA[x.stock] || 0n) + x.stockBal;
  await tx('A: withdrawAll() by alice', ALICE, body.A, enc('withdrawAll()'));
  const u1 = await usdcOf(ALICE);
  const gA3 = await show('A', body.A);
  stepRes(3, check(3, 'A principal 0', (await rU(body.A, 'principal()')) === 0n));
  stepRes(3, check(3, 'A braked = true (forge-spore 0f3be75 flag)', (await rU(body.A, 'braked()')) === 1n));
  stepRes(3, check(3, 'A vaults status 3 (Stopped), empty', gA3.every((x) => x.status === 3 && x.usdc === 0n && x.stockBal === 0n), gA3.map((x) => x.status).join('/')));
  let stocksBack = true;
  for (const s of stocksA) { const d = (await tokOf(s, ALICE)) - s0[s]; console.log(`    alice got stock ${s.slice(0, 10)}: ${d} (vaults held ${heldA[s]})`); if (d !== heldA[s]) stocksBack = false; }
  stepRes(3, check(3, 'alice got her stocks back (exact units the vaults held)', stocksBack));
  stepRes(3, check(3, 'alice got USDC back (dust left unbought)', u1 >= u0, `+${f6(u1 - u0)} USDC`));
  stepRes(3, check(3, 'A body holds 0 USDC after the brake', (await usdcOf(body.A)) === 0n));
  /* the control B is braked the same way */
  await tx('B (control): withdrawAll() by alice', ALICE, body.B, enc('withdrawAll()'));

  /* ================= 4. S funds its purse, alice raises the family budget, keeper gifts A 2 USDC ================= */
  console.log('\n== 4. S purse: fund, family budget 2 USDC, familyGive(A, 2 USDC) ==');
  console.log('  S body USDC before', f6(await usdcOf(body.S)), '(all seed is in its vaults: no spare cash; alice tops it up 5 USDC, an owner action)');
  await tx('S: alice approve 5 USDC', ALICE, USDC, enc('approve(address,uint256)', body.S, 5_000_000n));
  await tx('S: topUp(5 USDC) by alice', ALICE, body.S, enc('topUp(uint256)', 5_000_000n));
  await tx('S: keeper fundPurse(0.10 USDC) (makes the purse)', KEEPER, body.S, enc('fundPurse(uint256)', 100_000n));
  const PS = await rA(body.S, 'purse()');
  console.log('  S purse', PS, '| familyBudget default', f6(await rU(PS, 'familyBudget()')), '| fundCap', f6(await rU(PS, 'fundCap()')));
  await tx('S purse: alice setFamilyBudget(2 USDC)', ALICE, PS, enc('setFamilyBudget(uint64)', 2_000_000n));
  console.log('  familyBudget now', f6(await rU(PS, 'familyBudget()')), '| fundCap', f6(await rU(PS, 'fundCap()')));
  await tx('S: keeper fundPurse(2 USDC)', KEEPER, body.S, enc('fundPurse(uint256)', 2_000_000n));
  console.log('  purse USDC', f6(await usdcOf(PS)), '| isFamily(A)', await rU(PS, 'isFamily(address)', body.A));
  const a0 = await usdcOf(body.A);
  await tx('S purse: keeper familyGive(A, 2 USDC)', KEEPER, PS, enc('familyGive(address,uint256)', body.A, 2_000_000n));
  const a1 = await usdcOf(body.A);
  stepRes(4, check(4, 'S purse family budget raised to 2 USDC', (await rU(PS, 'familyBudget()')) === 2_000_000n));
  stepRes(4, check(4, 'A received exactly 2 USDC from S purse', a1 - a0 === 2_000_000n, `A USDC ${f6(a0)} -> ${f6(a1)}`));

  /* ================= 5. keeper revives A (and the control B with a direct 8 USDC gift) ================= */
  console.log('\n== 5. keeper A.revive() ==');
  const rv = await tx('A: keeper revive()', KEEPER, body.A, enc('revive()'));
  const gA5 = await show('A', body.A);
  stepRes(5, check(5, 'A principal = 2 USDC', (await rU(body.A, 'principal()')) === 2_000_000n));
  stepRes(5, check(5, 'A asleep false', (await rU(body.A, 'asleep()')) === 0n));
  stepRes(5, check(5, 'A braked = false after revive', (await rU(body.A, 'braked()')) === 0n));
  stepRes(5, check(5, 'A breedLeft 1, breedMaxUsdc 1 USDC', (await rU(body.A, 'breedLeft()')) === 1n && (await rU(body.A, 'breedMaxUsdc()')) === 1_000_000n));
  stepRes(5, check(5, "A's vaults Running again with USDC in them", gA5.every((x) => x.status === 1 && x.usdc > 0n), gA5.map((x) => `status ${x.status} USDC ${f6(x.usdc)}`).join('; ')));
  console.log('  control B: alice sends B 8 USDC directly (revive accepts "anyone\'s" USDC), keeper revives');
  await tx('B: alice transfer 8 USDC to B', ALICE, USDC, enc('transfer(address,uint256)', body.B, 8_000_000n));
  await tx('B: keeper revive()', KEEPER, body.B, enc('revive()'));
  const gB5 = await show('B', body.B);
  check('5-control', "B's vaults Running again with USDC", gB5.every((x) => x.status === 1 && x.usdc > 0n));
  /* past every vault's cooldown (the first buy set lastTradeAt), inside the pools' 6 h observation age */
  const cd = Math.max(...gA5.map((x) => x.cooldown), ...gB5.map((x) => x.cooldown));
  console.log(`  warp ${cd + 5}s (the longest cooldown of A's and B's vaults) then re-buy`);
  await rpc('evm_increaseTime', [cd + 5]); await mine(1);
  const rebA = await buyAll('A (revived)', body.A);
  stepRes(5, check(5, "A's revived vaults BUY their stock again", rebA.every((x) => x.ok && x.stock > 0n), rebA.map((x) => x.ok ? 'stock ' + x.stock : 'REVERT ' + x.revert).join('; ')));
  const rebB = await buyAll('B (revived control)', body.B);
  check('5-control', "B's revived vaults (>= 1 USDC each) BUY their stock again", rebB.every((x) => x.ok && x.stock > 0n), rebB.map((x) => x.ok ? 'stock ' + x.stock : 'REVERT ' + x.revert).join('; '));

  /* ================= 6. keeper breeds S x A ================= */
  console.log('\n== 6. keeper factory.breed(S, A, 1 USDC, 1 USDC) ==');
  console.log('  A body USDC', f6(await usdcOf(body.A)), '| S body USDC', f6(await usdcOf(body.S)));
  const n0 = await rU(FAC, 'sporeCount()');
  let br = await tx('factory.breed(S, A, 1e6, 1e6) by keeper', KEEPER, FAC, enc('breed(address,address,uint256,uint256)', body.S, body.A, 1_000_000n, 1_000_000n), 'soft');
  if (!br.ok) {
    stepRes(6, false, 'breed as specified reverted: ' + br.revert + ' (A body cash ' + f6(await usdcOf(body.A)) + ' < 1 USDC: revive put 70 % into the vaults)');
    check(6, 'breed(S, A, 1e6, 1e6) right after revive', false, br.revert);
    console.log('  6b. diagnostic (NOT the scenario as specified): the keeper pulls the missing USDC back from A vaults to the body (pull cap 50 % of principal a day = 1 USDC), then breeds again');
    const need = 1_000_000n - (await usdcOf(body.A)); let left = need;
    for (const [i, v] of (await vaultsOf(body.A)).entries()) { if (left <= 0n) break; const b = await usdcOf(v); const take = b < left ? b : left; if (take > 0n) { await tx(`A: keeper pull(${i}, ${f6(take)} USDC)`, KEEPER, body.A, enc('pull(uint256,uint256)', i, take), 'soft'); left -= take; } }
    console.log('  A body USDC', f6(await usdcOf(body.A)));
    br = await tx('factory.breed(S, A, 1e6, 1e6) by keeper (after the pull)', KEEPER, FAC, enc('breed(address,address,uint256,uint256)', body.S, body.A, 1_000_000n, 1_000_000n), 'soft');
    if (br.ok) STEP['6:why'] += ' | 6b diagnostic: after the keeper pulled ' + f6(need) + ' USDC back to the body, the same breed went through';
  }
  if (br.ok) {
    const C = await rA(FAC, 'spores(uint256)', n0);
    body.C = C;
    const o0 = await rA(C, 'owners(uint256)', 0), o1 = await rA(C, 'owners(uint256)', 1);
    console.log('  child', C, 'owners', o0, o1, '| principal', f6(await rU(C, 'principal()')));
    const okOwners = o0 === body.S.toLowerCase() && o1 === body.A.toLowerCase();
    if (STEP[6] !== false) stepRes(6, true);
    check(6, 'child created, owners = [S, A]', okOwners);
    await mine(2);
    const rr = await tx('child: reveal()', KEEPER, C, enc('reveal()'), 'soft');
    check(6, 'child revealed (dna != 0)', rr.ok && (await rU(C, 'dna()')) !== 0n);
    if (!okOwners || !rr.ok) stepRes(6, false, 'owners/reveal');
  } else { stepRes(6, false, 'breed failed even after the pull: ' + br.revert); }

  /* ================= 7. negatives ================= */
  console.log('\n== 7. negatives ==');
  const E = await hatch(EVE, 'E (eve)'); await reveal('E', E);
  console.log('  S purse isFamily(E)', await rU(PS, 'isFamily(address)', E));
  const ng1 = await tx('S purse: keeper familyGive(eve\'s Spore, 0.01 USDC)', KEEPER, PS, enc('familyGive(address,uint256)', E, 10_000n), 'neg');
  stepRes(7, check(7, "eve's Spore cannot be gifted from S (NotFamily)", !ng1.ok && /^NotFamily/.test(ng1.revert || ''), ng1.revert || 'it went through'));
  const ng1b = await tx('S purse: alice familyGive(eve\'s Spore, 0.01 USDC)', ALICE, PS, enc('familyGive(address,uint256)', E, 10_000n), 'neg');
  stepRes(7, check(7, "...not even by alice (NotFamily)", !ng1b.ok && /^NotFamily/.test(ng1b.revert || ''), ng1b.revert || 'it went through'));
  await tx('A: alice setKeeper(0)', ALICE, body.A, enc('setKeeper(address)', '0x' + '0'.repeat(40)));
  await tx('A: alice withdrawAll() (brake again)', ALICE, body.A, enc('withdrawAll()'));
  await tx('A: alice transfer 2 USDC to A (so only the kill switch stands in the way)', ALICE, USDC, enc('transfer(address,uint256)', body.A, 2_000_000n));
  console.log('  A principal', f6(await rU(body.A, 'principal()')), '| keeper', await rA(body.A, 'keeper()'), '| body USDC', f6(await usdcOf(body.A)));
  const ng2 = await tx('A: old keeper revive()', KEEPER, body.A, enc('revive()'), 'neg');
  stepRes(7, check(7, 'revoked keeper: revive refused (NotKeeper)', !ng2.ok && /^NotKeeper/.test(ng2.revert || ''), ng2.revert || 'it went through'));
  const ng3 = await tx('A: alice revive()', ALICE, body.A, enc('revive()'), 'neg');
  stepRes(7, check(7, 'revoked keeper: even alice cannot revive (Zero)', !ng3.ok && /^Zero/.test(ng3.revert || ''), ng3.revert || 'it went through'));
  const vf = await vaultsOf(body.A); const stf = []; for (const v of vf) stf.push(Number(await rU(v, 'status()')));
  check(7, 'A vaults stay Stopped', stf.every((s) => s === 3), stf.join('/'));
} catch (e) {
  console.log('\nABORTED:', e.message);
  CHECKS.push({ step: 'abort', what: e.message, ok: false });
}

/* ================= summary ================= */
console.log('\n== gas (gasUsed) ==');
for (const t of TXS) console.log(`  ${t.ok ? 'ok  ' : 'FAIL'} ${String(t.gas).padStart(9)}  ${t.label}${t.revert ? '  [' + t.revert + ']' : ''}${t.expectFail ? '' : ''}`);
console.log('\n== final balances ==');
for (const [n, a] of Object.entries({ alice: ALICE, eve: EVE, ...body })) if (a) console.log(`  ${n.padEnd(6)} ${a}  USDC ${f6(await usdcOf(a))}`);
console.log('\n== PASS / FAIL per step ==');
for (const s of [1, 2, 3, 4, 5, 6, 7]) console.log(`  step ${s}: ${STEP[s] === true ? 'PASS' : STEP[s] === false ? 'FAIL' : 'NOT RUN'}${STEP[s + ':why'] ? '  (' + STEP[s + ':why'] + ')' : ''}`);
const fails = CHECKS.filter((c) => !c.ok);
console.log(`  checks: ${CHECKS.length - fails.length}/${CHECKS.length} pass` + (fails.length ? '\n  failed checks:\n' + fails.map((c) => `    [${c.step}] ${c.what}${c.detail ? ' -- ' + c.detail : ''}`).join('\n') : ''));
process.exit(fails.length ? 1 : 0);
