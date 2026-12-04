/* test-spore-v17-kit-20261202.mjs -- the Spore v1.7 deploy kit, offline (no network, no chain):
 *   (A) the generated kit (spore-v17-kit.js) against the compiled artifacts of forge-spore v17 out/ and the app's own files;
 *   (B) the pure builders of spore-v17-checks.js (ABI encoding compared with `cast abi-encode`, env lines, tools calls);
 *   (C) the page's chain checks on a SCRIPTED chain built from the compiled runtimes: they pass for the right contracts and REFUSE wrong
 *       chunks, wrong pairs, a tampered or inconsistent vault factory, a maker with another USDC or tools list, a list with another admin;
 *   (D) the page's rules as written in deployer-spore-v17.js / .html (no signing method, simulation and gas cap before every send,
 *       DEV-only step 8, env lines printed only).
 *   NE PROUVE PAS: a real chain (rehearsal-spore-v17-kit-anvil-20261202.mjs runs the kit on a base-anvil fork), Base mainnet, a wallet. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync, execFileSync } from 'node:child_process';
import { keccak256Hex, selecteur } from './keccak.js';
import { SPORE_V17_KIT as K } from './spore-v17-kit.js';
import { SPORE_TOOLS } from './spore-tools.js';
import {
  keccakMasque, verifierKitChunks, verifierChunk, verifierChunks, verifierImmuables, argsVaultFactory, donneesVaultFactory, donneesRegistry,
  donneesFactory17, donneesMaker17, appelsOutils, appelAdd, lignesEnv, verifierVaultFactory, verifierRegistry, verifierMaker17, runtimeChunk, mot,
} from './spore-v17-checks.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const all = (lines) => lines.length > 0 && lines.every(([, v]) => v);
const bad = (lines) => lines.filter(([, v]) => !v).map(([l]) => l).join(' | ');
/* 2026-12-04: forge-spore moved on (v1.8 .. v1.10): its CURRENT build is no longer v1.7. The kit is checked against the build of the commit
 *   it names, in an LF checkout (`git -c core.autocrlf=false worktree add --detach D:/tmp/forge-spore-<7> <commit>`, copy lib/, forge build):
 *   CRLF would change the metadata hash. The checkout is proved to be at that commit and LF before anything is compared. */
const FORGE = 'D:/tmp/forge-spore-' + K.source.contractsCommit.slice(0, 7) + '/';
t('the pinned build is at the kit\'s commit (git worktree of forge-spore, LF)', execSync('git rev-parse HEAD', { cwd: FORGE, encoding: 'utf8' }).trim() === K.source.contractsCommit
  && !readFileSync(FORGE + 'contracts/SporePurse.sol', 'utf8').includes('\r'));
const art = (p) => JSON.parse(readFileSync(FORGE + 'out/' + p, 'utf8'));
const sha = (s) => createHash('sha256').update(s).digest('hex');
const app = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const low = (x) => String(x).toLowerCase();

/* (A) the kit vs the compiled artifacts and the app's files */
const VF = art('AgentVaultFactory.sol/AgentVaultFactory.json'), V = art('AgentVault.sol/AgentVault.json'), REG = art('SporePurse.sol/SporeToolRegistry.json');
const F = art('Spore.sol/SporeFactory.json'), B = art('Spore.sol/SporeBody.json'), M = art('SporePurse.sol/SporePurseMaker.json');
{
  const git = (c) => execSync('git ' + c, { cwd: FORGE, encoding: 'utf8' }).trim();
  t('kit source: forge-spore branch v17, contracts at the last commit touching contracts/ (' + K.source.contractsCommit.slice(0, 7) + ')', K.source.branch === 'v17' && K.source.contractsCommit === git('log -1 --format=%H v17 -- contracts'));
  t('creation codes = the artifacts (vault factory, tools list, factory, maker)', K.vaultFactory.code === VF.bytecode.object && K.registry.code === REG.bytecode.object && K.factory.code === F.bytecode.object && K.maker.code === M.bytecode.object);
  t('every sha256 in the kit recomputed', [['vaultFactory', 'code'], ['registry', 'code'], ['factory', 'code'], ['maker', 'code'], ['chunk1', 'initcode'], ['chunk2', 'initcode']].every(([k, f]) => sha(K[k][f]) === K[k].sha256));
  for (const [k, a, n] of [['vaultFactory', VF, 6], ['registry', REG, 1], ['factory', F, 13], ['maker', M, 3]]) {
    const groups = Object.values(a.deployedBytecode.immutableReferences).map((r) => r.map((x) => x.start).sort((p, q) => p - q)).sort((p, q) => p[0] - q[0]);
    t(k + ': ' + n + ' immutables grouped as the compiler says, runtime length and masked keccak = the artifact\'s', K[k].groups.length === n && JSON.stringify(K[k].groups) === JSON.stringify(groups)
      && K[k].runtimeLength === (a.deployedBytecode.object.length - 2) / 2 && K[k].runtimeKeccak === keccakMasque(a.deployedBytecode.object, groups.flat().map((s) => [s, 32])));
  }
  t('vault init keccak = keccak(compiled AgentVault creation code), carried inside the vault factory creation code', K.vaultFactory.vaultInitKeccak === keccak256Hex(Buffer.from(V.bytecode.object.slice(2), 'hex')) && VF.bytecode.object.includes(V.bytecode.object.slice(2)));
  t('the compiled AgentVault source is the 0.50 floor (MIN_TRADE_USDC = 5e5) at the kit commit', /MIN_TRADE_USDC = 5e5;/.test(execSync('git show ' + K.source.commit + ':contracts/AgentVault.sol', { cwd: FORGE, encoding: 'utf8' })));
  t('body keccak = keccak(compiled SporeBody creation code), chunks = its two halves', K.body.keccak === keccak256Hex(Buffer.from(B.bytecode.object.slice(2), 'hex')) && verifierKitChunks(K));
  t('USDC, live R7 and DEV copied from the app\'s files', app('fly-guard.js').toLowerCase().includes(K.args.USDC) && app('r7-cl2-deploye.js').toLowerCase().includes("r7_cl2_factory = '" + K.args.LIVE_R7) && app('blockskins-deploiement.js').toLowerCase().includes(K.args.DEV)
    && K.args.LIVE_R7 === '0x443c4486340d2025bdf4d00cf9866ae259126daa');
  t('tools = spore-tools.js SPORE_TOOLS (payTo, price as the ceiling), in order', K.tools.length === SPORE_TOOLS.length && K.tools.every((x, i) => x.id === SPORE_TOOLS[i].id && x.payTo === SPORE_TOOLS[i].payTo && BigInt(x.maxPerCall) === SPORE_TOOLS[i].price));
  /* measured on the base-anvil fork 02/12 (rehearsal-spore-v17-kit-anvil-20261202.mjs): 6,889,608 / 552,926 / 2,809,990 / 2,814,766 / 4,735,165 / 3,089,242 / calls <= 71,591 */
  const used = { vaultFactory: 6889608, registry: 552926, chunk1: 2809990, chunk2: 2814766, factory: 4735165, maker: 3089242 };
  t('each gas cap is above its measured gas and under Base\'s 16,777,216', Object.entries(used).every(([k, g]) => BigInt(K[k].gasCap) > BigInt(g) && BigInt(K[k].gasCap) <= 16777216n) && BigInt(K.callGasCap) > 71591n && BigInt(K.callGasCap) <= 16777216n);
}

/* (B) the pure builders */
const A1 = '0x' + '11'.repeat(20), A2 = '0x' + '22'.repeat(20), A3 = '0x' + '33'.repeat(20);
const live = { address: K.args.LIVE_R7, usdc: K.args.USDC, clFactory: A1, keeper: A2, stockCodehash: '0x' + 'ab'.repeat(32), initCodeHash: '0x' + 'cd'.repeat(32),
  pairs: [{ stock: A1, pool: A2, spacing: 100 }, { stock: A3, pool: '0x' + '44'.repeat(20), spacing: -60 }] };
{
  let castOut = null;
  try {
    const CAST = 'C:/Users/VolKov/.foundry/bin/cast.exe';
    castOut = execFileSync(CAST, ['abi-encode', 'f(address,address,address,bytes32,address[],address[],int24[])', live.usdc, live.clFactory, live.keeper, live.stockCodehash,
      '[' + live.pairs.map((p) => p.stock).join(',') + ']', '[' + live.pairs.map((p) => p.pool).join(',') + ']', '[' + live.pairs.map((p) => p.spacing).join(',') + ']'], { encoding: 'utf8' }).trim();
  } catch (e) { castOut = 'cast failed: ' + e.message; }
  t('argsVaultFactory = cast abi-encode (dynamic arrays, a negative tick spacing)', '0x' + argsVaultFactory(live) === castOut, castOut);
  t('donneesVaultFactory refuses another USDC', (() => { try { donneesVaultFactory(K, { ...live, usdc: A1 }); return false; } catch (_) { return true; } })());
  const ctor = execFileSync('cast', ['abi-encode', 'constructor(address,address[],uint64[])', K.args.DEV, '[' + K.tools.map((x) => x.payTo).join(',') + ']', '[' + K.tools.map((x) => x.maxPerCall).join(',') + ']'], { encoding: 'utf8' }).trim();
  t('donneesRegistry = registry code ++ (DEV, the four payTo, the four prices) as cast encodes them', donneesRegistry(K) === K.registry.code + ctor.slice(2));
  const cfg = { usdc: K.args.USDC, betR7: A1, game: A2, predict: A3, feeGame: A1, dev: K.args.DEV, keeper: A2, minDeposit: '15000000', maxDeposit: '1000000000', feeBps: '1000' };
  const d = donneesFactory17(K, cfg, A3, A1, A2);
  const tail = d.slice(K.factory.code.length);
  t('donneesFactory17: 13 words, r7 = the step-1 vault factory (not the v1.6 one), chunks last', tail.length === 13 * 64 && tail.slice(64, 128) === A3.slice(2).padStart(64, '0') && tail.slice(11 * 64) === A1.slice(2).padStart(64, '0') + A2.slice(2).padStart(64, '0') && BigInt('0x' + tail.slice(10 * 64, 11 * 64)) === 1000n);
  t('donneesFactory17 refuses a missing vault factory / chunk, another DEV, a fee of 100 %', [() => donneesFactory17(K, cfg, '', A1, A2), () => donneesFactory17(K, cfg, A3, A1, 'x'), () => donneesFactory17(K, { ...cfg, dev: A1 }, A3, A1, A2), () => donneesFactory17(K, { ...cfg, feeBps: '10000' }, A3, A1, A2)]
    .every((f) => { try { f(); return false; } catch (_) { return true; } }));
  t('donneesMaker17 = maker code ++ USDC ++ registry; refuses no registry', donneesMaker17(K, A1) === K.maker.code + K.args.USDC.slice(2).padStart(64, '0') + A1.slice(2).padStart(64, '0') && (() => { try { donneesMaker17(K, ''); return false; } catch (_) { return true; } })());
  const calls = appelsOutils(K);
  t('tools calls: add(address,uint64) per tool, ceiling = its price', calls.length === 4 && calls.every((c) => c.data === selecteur('add(address,uint64)') + c.payTo.slice(2).padStart(64, '0') + BigInt(c.maxPerCall).toString(16).padStart(64, '0')) && appelAdd(A1, 3000).length === 10 + 128);
  t('tools calls refuse a ceiling over the list\'s MAX_PER_CALL', (() => { try { appelsOutils({ ...K, tools: [{ id: 'x', payTo: A1, maxPerCall: '1000001' }] }); return false; } catch (_) { return true; } })());
  const env = lignesEnv({ factory: A1, block: 123, registry: A2, vaultFactory: A3 });
  t('env lines: factory, its block, registry, vault factory', env.join('|') === 'SPORE_FACTORY_V17=' + A1 + '|SPORE_FACTORY_V17_BLOCK=123|SPORE_TOOL_REGISTRY_V17=' + A2 + '|SPORE_VAULT_FACTORY_V17=' + A3);
  t('env lines refuse a missing block or address', [{ factory: A1, block: 0, registry: A2, vaultFactory: A3 }, { factory: A1, block: 5, registry: '', vaultFactory: A3 }].every((x) => { try { lignesEnv(x); return false; } catch (_) { return true; } }));
  const code = '0x' + 'aa'.repeat(8) + '00'.repeat(12) + '11'.repeat(20) + 'bb'.repeat(4) + '00'.repeat(12) + '11'.repeat(20) + 'cc'.repeat(8);
  const g = [[8, 44]];   /* the word at byte 8 and the word at byte 44 */
  t('verifierImmuables: one value everywhere = its getter: passes', all(verifierImmuables(code, g, ['0x' + '00'.repeat(12) + '11'.repeat(20)])));
  t('verifierImmuables: a getter answering another value: refused', !all(verifierImmuables(code, g, ['0x' + '00'.repeat(12) + '22'.repeat(20)])));
  const split = code.slice(0, 2 + 44 * 2) + '00'.repeat(12) + '22'.repeat(20) + code.slice(2 + 76 * 2);
  t('verifierImmuables: one reference holding another value: refused', !all(verifierImmuables(split, g, ['0x' + '00'.repeat(12) + '11'.repeat(20)])) && mot(split, 44).endsWith('22'.repeat(20)));
}

/* (C) a scripted chain: compiled runtimes with their immutables filled, getters answering */
const w = (v) => '0x' + (typeof v === 'bigint' ? v.toString(16) : low(v).replace(/^0x/, '')).padStart(64, '0');
function fill(runtime, groups, words) { let h = runtime.slice(2); groups.forEach((g, i) => { for (const s of g) h = h.slice(0, 2 * s) + low(words[i]).replace(/^0x/, '').padStart(64, '0') + h.slice(2 * s + 64); }); return '0x' + h; }
function chain() {
  const codes = new Map(), calls = new Map();
  const eth = async ({ method, params }) => {
    if (method === 'eth_getCode') return codes.get(low(params[0])) || '0x';
    if (method === 'eth_call') { const k = low(params[0].to) + ':' + low(params[0].data); if (calls.has(k)) return calls.get(k); throw new Error('execution reverted'); }
    throw new Error('unexpected ' + method);
  };
  const on = (a, sig, arg, v) => calls.set(low(a) + ':' + low(selecteur(sig) + (arg || '')), v);
  return { codes, calls, eth, on };
}
const NEWVF = '0x' + 'f1'.repeat(20), VCODE = '0x' + 'f2'.repeat(20), REGA = '0x' + 'f3'.repeat(20), MAKER = '0x' + 'f4'.repeat(20), ME = '0x' + 'f5'.repeat(20);
function vaultFactoryOn(c, at, { pairs = live.pairs, initHash = K.vaultFactory.vaultInitKeccak, tamper = false, splitImm = false } = {}) {
  const vals = [live.usdc, live.clFactory, live.keeper, live.stockCodehash, initHash, VCODE];
  let rt = fill(VF.deployedBytecode.object, K.vaultFactory.groups, vals);
  if (tamper) rt = rt.slice(0, 100) + (rt.slice(100, 102) === 'ff' ? '00' : 'ff') + rt.slice(102);
  if (splitImm) { const s = K.vaultFactory.groups.find((g) => g.length > 1)[1]; rt = rt.slice(0, 2 + 2 * s) + w(A3).slice(2) + rt.slice(2 + 2 * s + 64); }
  c.codes.set(low(at), rt);
  c.codes.set(low(VCODE), '0x00' + V.bytecode.object.slice(2));
  for (const [sig, v] of [['USDC()', live.usdc], ['CL_FACTORY()', live.clFactory], ['KEEPER()', live.keeper], ['STOCK_CODEHASH()', live.stockCodehash], ['INIT_CODE_HASH()', initHash], ['VAULT_CODE()', VCODE]]) c.on(at, sig, '', w(v));
  c.on(at, 'pairCount()', '', w(BigInt(pairs.length)));
  pairs.forEach((p, i) => c.on(at, 'pairAt(uint256)', w(BigInt(i)).slice(2), w(p.stock) + w(p.pool).slice(2) + BigInt.asUintN(256, BigInt(p.spacing)).toString(16).padStart(64, '0')));
}
{
  const c = chain(); vaultFactoryOn(c, NEWVF);
  const v = await verifierVaultFactory(c.eth, NEWVF, K, live);
  t('vault factory: the compiled v1.7 runtime with the live arguments passes every check', all(v), bad(v));
  const c2 = chain(); vaultFactoryOn(c2, NEWVF, { pairs: [live.pairs[1], live.pairs[0]] });
  t('vault factory: its pairs in another order than the live one\'s: refused', !all(await verifierVaultFactory(c2.eth, NEWVF, K, live)));
  const c3 = chain(); vaultFactoryOn(c3, NEWVF, { pairs: live.pairs.slice(1) });
  t('vault factory: one pair missing: refused', !all(await verifierVaultFactory(c3.eth, NEWVF, K, live)));
  const c3b = chain(); vaultFactoryOn(c3b, NEWVF, { pairs: [live.pairs[0], { ...live.pairs[1], spacing: 60 }] });
  t('vault factory: a pair with another tick spacing: refused', !all(await verifierVaultFactory(c3b.eth, NEWVF, K, live)));
  const c4 = chain(); vaultFactoryOn(c4, NEWVF, { initHash: '0x' + '99'.repeat(32) });
  t('vault factory: another vault code hash (the older 1.00 vault): refused', !all(await verifierVaultFactory(c4.eth, NEWVF, K, live)));
  const c5 = chain(); vaultFactoryOn(c5, NEWVF, { tamper: true });
  t('vault factory: one byte of code changed: refused', !all(await verifierVaultFactory(c5.eth, NEWVF, K, live)));
  const c6 = chain(); vaultFactoryOn(c6, NEWVF, { splitImm: true });
  const v6 = await verifierVaultFactory(c6.eth, NEWVF, K, live);
  t('vault factory: one immutable reference holding another value than its getter: refused', !all(v6) && v6.some(([l, x]) => /one value at every place/.test(l) && !x));
  const c7 = chain(); vaultFactoryOn(c7, K.args.LIVE_R7);
  t('vault factory: the live R7 address itself: refused (F4)', !all(await verifierVaultFactory(c7.eth, K.args.LIVE_R7, K, live)));
  const c8 = chain(); vaultFactoryOn(c8, NEWVF); c8.codes.set(low(VCODE), '0x00' + V.bytecode.object.slice(2, -2) + 'ff');
  t('vault factory: VAULT_CODE holding another vault code: refused', !all(await verifierVaultFactory(c8.eth, NEWVF, K, live)));
}
function registryOn(c, at, admin) {
  c.codes.set(low(at), fill(REG.deployedBytecode.object, K.registry.groups, [admin]));
  c.on(at, 'ADMIN()', '', w(admin)); c.on(at, 'frozen()', '', w(0n)); c.on(at, 'sporeFactory()', '', w(0n));
  for (const x of K.tools) for (const d of [0n, 1n]) { const v = BigInt(x.maxPerCall) + d; c.on(at, 'usable(address,uint256)', x.payTo.slice(2).padStart(64, '0') + v.toString(16).padStart(64, '0'), w(d ? 0n : 1n)); }
}
{
  const c = chain(); registryOn(c, REGA, K.args.DEV);
  const v = await verifierRegistry(c.eth, REGA, K);
  t('tools list: admin DEV, compiled runtime: passes', all(v), bad(v));
  const c2 = chain(); registryOn(c2, REGA, ME);
  t('tools list with another admin: refused', !all(await verifierRegistry(c2.eth, REGA, K)));
  const c3 = chain(); registryOn(c3, REGA, K.args.DEV); c3.on(REGA, 'sporeFactory()', '', w(A1));
  t('tools list with sellers on: refused', !all(await verifierRegistry(c3.eth, REGA, K)));
  const c4 = chain(); registryOn(c4, REGA, K.args.DEV); c4.on(REGA, 'usable(address,uint256)', K.tools[2].payTo.slice(2).padStart(64, '0') + BigInt(K.tools[2].maxPerCall).toString(16).padStart(64, '0'), w(0n));
  t('tools list with one tool not usable today: refused', !all(await verifierRegistry(c4.eth, REGA, K)));
}
function makerOn(c, at, usdc, tools) {
  const vals = [ME, usdc, tools];
  c.codes.set(low(at), fill(M.deployedBytecode.object, K.maker.groups, vals));
  c.on(at, 'DEPLOYER()', '', w(ME)); c.on(at, 'USDC()', '', w(usdc)); c.on(at, 'TOOLS()', '', w(tools));
}
{
  const c = chain(); makerOn(c, MAKER, K.args.USDC, REGA);
  const v = await verifierMaker17(c.eth, MAKER, K, REGA);
  t('maker: compiled runtime, kit USDC, tools list of step 2: passes', all(v), bad(v));
  const c2 = chain(); makerOn(c2, MAKER, A1, REGA);
  t('maker with another USDC: refused', !all(await verifierMaker17(c2.eth, MAKER, K, REGA)));
  const c3 = chain(); makerOn(c3, MAKER, K.args.USDC, A2);
  t('maker reading another tools list: refused', !all(await verifierMaker17(c3.eth, MAKER, K, REGA)));
  const c4 = chain(); makerOn(c4, MAKER, K.args.USDC, REGA); c4.on(MAKER, 'USDC()', '', w(A1));
  t('maker whose USDC() getter disagrees with its code: refused', !all(await verifierMaker17(c4.eth, MAKER, K, REGA)));
}
{
  const c = chain(), C1 = '0x' + 'c1'.repeat(20), C2 = '0x' + 'c2'.repeat(20);
  c.codes.set(C1, runtimeChunk(K.chunk1.initcode)); c.codes.set(C2, runtimeChunk(K.chunk2.initcode));
  t('chunks: both exact, put together = the compiled body: passes', all(await verifierChunks(c.eth, C1, C2, K)));
  t('chunks swapped, or one twice: refused', !all(await verifierChunks(c.eth, C2, C1, K)) && !all(await verifierChunks(c.eth, C1, C1, K)));
  const r2 = runtimeChunk(K.chunk2.initcode); c.codes.set(C2, r2.slice(0, -2) + (r2.endsWith('00') ? '01' : '00'));
  t('chunk 2 with its last byte changed: refused (alone and put together)', !all(await verifierChunk(c.eth, C2, K, 2)) && !all(await verifierChunks(c.eth, C1, C2, K)));
}

/* (D) the page's rules, as written */
{
  const js = app('deployer-spore-v17.js'), html = app('deployer-spore-v17.html');
  t('the page loads deployer-spore-v17.js, which uses spore-v17-kit.js and spore-v17-checks.js', html.includes('src="deployer-spore-v17.js"') && js.includes("from './spore-v17-kit.js'") && js.includes("from './spore-v17-checks.js'"));
  t('no signing method, no raw transaction, no key in the page', !/eth_sign\b|personal_sign|signTypedData|eth_sendRawTransaction|privateKey|private_key|mnemonic/i.test(js + html));
  const sends = js.split("method: 'eth_sendTransaction'").length - 1;
  t('one eth_sendTransaction (envoyer), remembered at once; creer and appeler reach it only after gaz()', sends === 1 && /else \{ envoyes\[k\] = await req\(\{ method: 'eth_sendTransaction'[^\n]*garder\(\); \}/.test(js)
    && (js.match(/const limit = await gaz\(.*\);\s*\$\(box[^\n]*\n\s*(?:const \{ tx, r \} =|return \() ?await envoyer\(/g) || []).length === 2);
  t('appeler simulates by eth_call from the signer before the gas estimate', /async function appeler[\s\S]{0,260}method: 'eth_call', params: \[\{ from, to, data \}/.test(js));
  t('the only fetch is the GET of /api/spores (env lines are printed, never sent)', (js.match(/fetch\(/g) || []).length === 1 && js.includes("fetch('/api/spores', { cache: 'no-store' })") && /\$\('#env'\)\.textContent = lignesEnv/.test(js));
  t('step 8 sends nothing (no registry.add in the page)', !/appelAdd|appelsOutils\(K\)\) \{/.test(js) && !/appeler\([^)]*reg/.test(js));
  t('steps 6 and 7 accept only the factory\'s LINKER or DEV', /me === lk \|\| me === dev/.test(js) && (js.match(/await signeurLien\(f,/g) || []).length === 2);
  t('step 7 links only the server\'s v16Factory (api.v16), read again at the click', /await lireApi\(\);\s*const old = api\.v16;/.test(js) && /low\(s\.v16Factory\)/.test(js));
  t('3c re-checks the step-1 vault factory (F4) before sending', /go3c[\s\S]{0,300}verifierVaultFactory\(req, vf, K, await live\(\)\)/.test(js));
  t('every step id in the html has its button, checks and message', ['1', '2', '3a', '3b', '3c', '4', '5', '6', '7', '8', '9'].every((b) => html.includes('id="go' + b + '"') && html.includes('id="checks' + b + '"') && html.includes('id="msg' + b + '"')));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
