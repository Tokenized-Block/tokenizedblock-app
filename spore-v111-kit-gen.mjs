/* spore-v111-kit-gen.mjs -- 2026-12-05 (Phil: "prepare the lending Spores, I sign"): the v1.10 kit with ONE change: the purse maker
 *   (forge-spore branch v111-lend) takes the savings vault SAVINGS (Morpho Gauntlet USDC Prime, copied from forge-spore
 *   test/LendPurse.fork.t.sol at the kit commit, never retyped): its purses may lend idle USDC there (SECURITY-REVIEW-V111.md).
 *   Below, the v1.10 generator. Was: spore-v110-kit-gen.mjs -- 2026-12-03 (Phil: "the gas desk usable now, I sign again"): the v1.9 kit, SAME contracts (forge-spore v19), with the
 *   gas desk (gasdesk-kit.js, copied) listed in the tools list's CONSTRUCTOR: usable at once by every purse of this factory, not 7 days after.
 *   Everything below is the v1.9 generator. Writes spore-v110-kit.js (the Spore v1.7 deploy kit) from the COMPILED artifacts of D:\tmp\forge-spore, branch v17
 *   (run `forge build` there first; the artifacts are proven to come from its HEAD commit: every contracts/ source solc recorded in an
 *   artifact's metadata must hash to the committed file) and constants COPIED from the app's own files, never retyped:
 *   USDC (fly-guard.js), the LIVE vault factory R7 (r7-cl2-deploye.js R7_CL2_FACTORY), the DEV wallet (blockskins-deploiement.js), the
 *   four x402 tools (spore-tools.js SPORE_TOOLS: payTo and price). Everything else (the v1.6 settings, the live R7's constructor
 *   arguments) is READ ON CHAIN by the page at deploy time.
 *   For each contract the page deploys, its runtime is stored with its immutables MASKED and grouped per immutable (from the compiler's
 *   immutableReferences), so the page compares what the chain holds with what was compiled, and checks each immutable against its getter.
 *   Refuses artifacts not compiled from HEAD, a vault whose source is not the 0.50 floor, and any gas cap above Base's per-tx cap.
 *   Run: node spore-v19-kit-gen.mjs     (SPORE_KIT_OUT=<dir> to read an out/ built elsewhere from the same commit) */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { keccak256Hex } from './keccak.js';
import { keccakMasque } from './spore-v16-checks.js';
import { SPORE_TOOLS } from './spore-tools.js';
import { GASDESK_KIT } from './gasdesk-kit.js';

const FORGE = 'D:/tmp/forge-spore/';
const app = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const grab = (file, re, what) => { const m = readFileSync(app + file, 'utf8').match(re); if (!m) throw new Error(what + ' not found in ' + file); return m[1].toLowerCase(); };
const USDC = grab('fly-guard.js', /(0x833589fcd6edb6e08f4c7c32d4f71b54bda02913)/i, 'USDC');
const LIVE_R7 = grab('r7-cl2-deploye.js', /R7_CL2_FACTORY = '(0x[0-9a-f]{40})'/i, 'the live vault factory');
const VF17 = grab('deployer-spore-v18.js', /vf: '(0x[0-9a-f]{40})'/i, 'the v1.7 vault factory');
const DEV = grab('blockskins-deploiement.js', /(0xa6cf99d35949c6cb911adb910078f4ca46f0f5d4)/i, 'dev wallet');

const git = (c) => execSync('git ' + c, { cwd: FORGE, encoding: 'utf8' }).trim();
/* v1.11: the vault, from the COMMITTED fork test that proved it (asset() = USDC on chain, Morpho API), never retyped */
const SAVINGS = (() => { const m = execSync('git show HEAD:test/LendPurse.fork.t.sol', { cwd: FORGE, encoding: 'utf8' }).match(/address constant VAULT = (0x[0-9a-fA-F]{40});/); if (!m) throw new Error('the savings vault not found in test/LendPurse.fork.t.sol'); return m[1].toLowerCase(); })();
/* v1.11 marker: the purse source carries the lending lines */
if (!/function lend\(uint256 amount\) external \{/.test(execSync('git show HEAD:contracts/SporePurse.sol', { cwd: FORGE, encoding: 'utf8', maxBuffer: 1 << 24 }))) throw new Error('SporePurse.sol at HEAD has no lend(): not v1.11');
const branch = git('rev-parse --abbrev-ref HEAD');
if (branch !== 'v111-lend') throw new Error('forge-spore is on branch ' + branch + ', not v111-lend');
const commit = git('rev-parse HEAD');
const contractsCommit = git('log -1 --format=%H -- contracts');
const OUT = String(process.env.SPORE_KIT_OUT || FORGE + 'out').split('\\').join('/').replace(/\/?$/, '/');
const art = (p) => JSON.parse(readFileSync(OUT + p, 'utf8'));
const NEEDED = { vaultFactory: 'AgentVaultFactory.sol/AgentVaultFactory.json', vault: 'AgentVault.sol/AgentVault.json', registry: 'SporePurse.sol/SporeToolRegistry.json',
  factory: 'Spore.sol/SporeFactory.json', body: 'Spore.sol/SporeBody.json', bodyDeployer: 'Spore.sol/SporeBodyDeployer.json', maker: 'SporePurse.sol/SporePurseMaker.json' };
const A = {};
for (const [k, p] of Object.entries(NEEDED)) {
  A[k] = art(p);
  const srcs = Object.entries(A[k].metadata.sources).filter(([s]) => s.startsWith('contracts/'));
  if (!srcs.length) throw new Error(p + ' names no contracts/ source');
  for (const [src, m] of srcs) {
    const ici = keccak256Hex(execSync('git show ' + commit + ':' + src, { cwd: FORGE, maxBuffer: 1 << 24 }));
    if (ici !== m.keccak256) throw new Error(p + ' was not compiled from ' + src + ' at ' + commit.slice(0, 7) + ' (forge build at that commit first)');
  }
}
/* v1.7 markers, read in the committed sources and the artifacts */
const vaultSrc = execSync('git show ' + commit + ':contracts/AgentVault.sol', { cwd: FORGE, encoding: 'utf8', maxBuffer: 1 << 24 });
if (!/uint256 internal constant MIN_TRADE_USDC = 5e5;/.test(vaultSrc)) throw new Error('AgentVault.sol at HEAD is not the 0.50 floor (MIN_TRADE_USDC = 5e5)');
for (const f of ['grownUp(address)', 'ADULT_AGE()', 'linkOldFactory(address)', 'linkPurseMaker(address)', 'LINKER()', 'migrateChild(address,address,address,uint256)', 'MAX_LINEAGE()', 'movedTo(address)', 'migrated(address)']) if (!A.factory.methodIdentifiers[f]) throw new Error('not a v1.7 factory artifact: no ' + f);
for (const f of ['inheritStart(uint64,uint64,uint64,uint64)', 'fundPurse(uint256)', 'revive()', 'late()']) if (!A.body.methodIdentifiers[f]) throw new Error('not a v1.7 body artifact: no ' + f);
for (const f of ['TOOLS()', 'init(address)', 'DEPLOYER()', 'SAVINGS()']) if (!A.maker.methodIdentifiers[f]) throw new Error('not a v1.7 maker artifact: no ' + f);
for (const f of ['ADMIN()', 'add(address,uint64)', 'usable(address,uint256)', 'sporeFactory()', 'MAX_PER_CALL()', 'initSellers(address,uint64)', 'DEPLOYER()']) if (!A.registry.methodIdentifiers[f]) throw new Error('not the SporeToolRegistry artifact: no ' + f);
/* v1.9 markers: late() wants a body braked AND asleep (review F1) */
if (!/function late\(\) external \{ if \(msg\.sender != address\(purse\) \|\| !braked \|\| !asleep\) revert IsAsleep\(\);/.test(execSync('git show ' + commit + ':contracts/Spore.sol', { cwd: FORGE, encoding: 'utf8', maxBuffer: 1 << 24 }))) throw new Error('Spore.sol at HEAD is not the reviewed v1.9 (late)');
const ctorOf = (a) => (a.abi.find((x) => x.type === 'constructor') || { inputs: [] }).inputs;
const sig = (a) => ctorOf(a).map((x) => x.type).join(',');
if (sig(A.vaultFactory) !== 'address,address,address,bytes32,address[],address[],int24[]') throw new Error('AgentVaultFactory constructor changed: ' + sig(A.vaultFactory));
if (sig(A.registry) !== 'address,address[],uint64[]') throw new Error('SporeToolRegistry constructor changed: ' + sig(A.registry));
if (sig(A.maker) !== 'address,address,address') throw new Error('SporePurseMaker constructor changed: ' + sig(A.maker));
const cfgNames = ctorOf(A.factory)[0].components.map((c) => c.name).join(',');
if (cfgNames !== 'usdc,r7,betR7,game,predict,feeGame,dev,keeper,minDeposit,maxDeposit,feeBps' || sig(A.factory) !== 'tuple,address,address') throw new Error('SporeFactory constructor changed: ' + cfgNames + ' / ' + sig(A.factory));
if (sig(A.bodyDeployer) !== 'address,address') throw new Error('SporeBodyDeployer is not constructor(address c1, address c2)');

/* each runtime: immutables grouped (one group per immutable, every byte offset where the code uses it), the count the page checks
 *   against its getters */
function runtimeSpec(a, nImm, nom) {
  const imm = a.deployedBytecode.immutableReferences || {};
  const groups = Object.values(imm).map((refs) => refs.map((x) => { if (x.length !== 32) throw new Error(nom + ': an immutable that is not one word'); return x.start; }).sort((p, q) => p - q));
  if (groups.length !== nImm) throw new Error(nom + ' immutables changed: ' + groups.length + ', expected ' + nImm);
  groups.sort((p, q) => p[0] - q[0]);
  const rt = a.deployedBytecode.object;
  return { runtimeLength: (rt.length - 2) / 2, groups, runtimeKeccak: keccakMasque(rt, groups.flat().map((s) => [s, 32])) };
}
/* the vault the v1.7 factory carries: its constructor writes keccak(type(AgentVault).creationCode) as INIT_CODE_HASH */
const vaultInit = A.vault.bytecode.object;
if (!/^0x[0-9a-f]+$/.test(vaultInit) || /__\$/.test(vaultInit)) throw new Error('AgentVault creation code is not linked hex');
const vaultInitKeccak = keccak256Hex(Buffer.from(vaultInit.slice(2), 'hex'));
if (!A.vaultFactory.bytecode.object.includes(vaultInit.slice(2))) throw new Error('the AgentVaultFactory creation code does not carry this AgentVault creation code');

/* the two body chunks, exactly as the v1.6 kit and forge-spore scratch/rehearsal-v17-full.mjs store them */
const bodyCode = Buffer.from(A.body.bytecode.object.slice(2), 'hex');
const half = Math.floor(bodyCode.length / 2);
const chunkInit = (data) => {
  const rt = Buffer.concat([Buffer.from([0]), data]);
  if (rt.length > 24576) throw new Error('a chunk runtime over the 24,576-byte code limit (EIP-170): ' + rt.length);
  return { initcode: '0x' + Buffer.concat([Buffer.from([0x61, rt.length >> 8, rt.length & 0xff]), Buffer.from('80600a3d393df3', 'hex'), rt]).toString('hex'), runtimeLength: rt.length };
};
const ch1 = chunkInit(bodyCode.subarray(0, half)), ch2 = chunkInit(bodyCode.subarray(half));

/* the tools: copied from spore-tools.js (payTo and price, never retyped); the registry refuses a ceiling over MAX_PER_CALL (1.00) */
const MAX_PER_CALL = 1000000n;
const tools = SPORE_TOOLS.map((t) => {
  if (!/^0x[0-9a-f]{40}$/.test(String(t.payTo)) || typeof t.price !== 'bigint' || t.price <= 0n || t.price > MAX_PER_CALL) throw new Error('tool ' + t.id + ' cannot be listed');
  return { id: t.id, name: t.name, payTo: t.payTo, maxPerCall: t.price.toString() };
});
/* v1.10: the gas desk, copied from gasdesk-kit.js (address and ceiling, never retyped): a purse pays it the network fees the keeper already paid */
if (!/^0x[0-9a-f]{40}$/.test(String(GASDESK_KIT.desk)) || !/^[0-9]+$/.test(String(GASDESK_KIT.maxPerCall)) || BigInt(GASDESK_KIT.maxPerCall) <= 0n || BigInt(GASDESK_KIT.maxPerCall) > MAX_PER_CALL) throw new Error('the gas desk cannot be listed');
tools.push({ id: 'gasdesk', name: 'Gas desk (network fees back to the keeper)', payTo: String(GASDESK_KIT.desk).toLowerCase(), maxPerCall: String(GASDESK_KIT.maxPerCall) });
if (new Set(tools.map((t) => t.payTo)).size !== tools.length) throw new Error('two tools share a payTo');

/* the page's gas caps: each <= Base's 16,777,216 per-tx cap (a tx over it can never be mined). Measured by forge-spore
 *   scratch/rehearsal-v17-full.mjs (01/12, base-anvil fork): vault factory 6.89 M, chunks 2.81 M each, Spore factory 4.69 M; and by
 *   rehearsal-spore-v17-kit-anvil-20261202.mjs (registry, maker, links, add). Each cap = measured + margin.
 *   v1.11: the lending maker measured 4,338,150 (rehearsal-spore-v111-kit-anvil-20261205.mjs): its cap goes 4.5 M -> 5.5 M (+27 %). */
const GAS = { vaultFactory: '9000000', registry: '1500000', chunk1: '3500000', chunk2: '3500000', factory: '6500000', maker: '5500000', call: '500000' };
for (const v of Object.values(GAS)) if (!/^\d+$/.test(v) || BigInt(v) > 16777216n) throw new Error('a gas cap above Base\'s per-tx cap 16,777,216: ' + v);
const sha = (s) => createHash('sha256').update(s).digest('hex');
const kit = {
  chaine: 8453,
  source: { repo: 'D:/tmp/forge-spore', branch, commit, contractsCommit, solc: '0.8.24, optimizer 200 runs, cancun (foundry.toml)', generated: new Date().toISOString().slice(0, 10) },
  args: { USDC, LIVE_R7, DEV, VF17, SAVINGS }, sellerMax: '10000',
  vaultFactory: { code: A.vaultFactory.bytecode.object, sha256: sha(A.vaultFactory.bytecode.object), ...runtimeSpec(A.vaultFactory, 6, 'AgentVaultFactory'), vaultInitKeccak, gasCap: GAS.vaultFactory },
  registry: { code: A.registry.bytecode.object, sha256: sha(A.registry.bytecode.object), ...runtimeSpec(A.registry, 2, 'SporeToolRegistry'), maxPerCallLimit: MAX_PER_CALL.toString(), delayS: 7 * 86400, gasCap: GAS.registry },
  body: { length: bodyCode.length, half, keccak: keccak256Hex(bodyCode) },
  chunk1: { initcode: ch1.initcode, sha256: sha(ch1.initcode), runtimeLength: ch1.runtimeLength, gasCap: GAS.chunk1 },
  chunk2: { initcode: ch2.initcode, sha256: sha(ch2.initcode), runtimeLength: ch2.runtimeLength, gasCap: GAS.chunk2 },
  factory: { code: A.factory.bytecode.object, sha256: sha(A.factory.bytecode.object), bodyKeccak: keccak256Hex(bodyCode), ...runtimeSpec(A.factory, 13, 'SporeFactory'), gasCap: GAS.factory },
  maker: { code: A.maker.bytecode.object, sha256: sha(A.maker.bytecode.object), ...runtimeSpec(A.maker, 4, 'SporePurseMaker'), gasCap: GAS.maker },
  callGasCap: GAS.call,
  tools,
};
const out = `/* spore-v111-kit.js -- GENERATED by spore-v111-kit-gen.mjs (${kit.source.generated}) from forge-spore ${branch} ${commit.slice(0, 7)} (contracts at ${contractsCommit.slice(0, 7)}). Do not edit by hand.
 *   Spore v1.7: 1. AgentVaultFactory v1.7 (live R7 arguments, read on chain), 2. SporeToolRegistry(DEV), 3a / 3b. the SporeBody creation code
 *   as two data contracts, 3c. SporeFactory(v1.6 settings with r7 = step 1, chunk1, chunk2), 4. SporePurseMaker(USDC, registry, SAVINGS),
 *   5. maker.init(factory), 6. factory.linkPurseMaker(maker), 7. factory.linkOldFactory(v1.6), 8. registry.add for each tool (DEV).
 *   deployer-spore-v111.html recomputes each sha256 and checks what the chain holds against it (spore-v19-checks.js). */
export const SPORE_V111_KIT = Object.freeze(${JSON.stringify(kit, null, 1).replace(/\n\s*/g, ' ')});
`;
writeFileSync(app + 'spore-v111-kit.js', out);
console.log('kit written: forge-spore ' + branch + ' ' + commit.slice(0, 7) + ' (contracts ' + contractsCommit.slice(0, 7) + ')');
console.log('  vault factory ' + (kit.vaultFactory.code.length - 2) / 2 + ' B (runtime ' + kit.vaultFactory.runtimeLength + ' B), vault init keccak ' + vaultInitKeccak);
console.log('  registry ' + (kit.registry.code.length - 2) / 2 + ' B, body ' + bodyCode.length + ' B = ' + half + ' + ' + (bodyCode.length - half) + ' B, factory ' + (kit.factory.code.length - 2) / 2 + ' B (runtime ' + kit.factory.runtimeLength + ' B), maker ' + (kit.maker.code.length - 2) / 2 + ' B');
console.log('  savings vault ' + SAVINGS);
console.log('  tools: ' + tools.map((t) => t.id + ' ' + t.payTo + ' ' + t.maxPerCall).join(' | '));
