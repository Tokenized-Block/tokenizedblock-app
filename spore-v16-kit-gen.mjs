/* spore-v16-kit-gen.mjs -- writes spore-factory-kit.js (the Spore v1.6 deploy kit) from the COMPILED artifacts of D:\tmp\forge-spore
 *   (run `forge build` there first; the artifacts are proven to come from its HEAD commit by their source hashes) and constants COPIED from the app's own files, as forge-spore/scripts/kit-v13.mjs does:
 *   USDC (fly-guard.js), R7 on the newer Aerodrome factory (r7-cl2-deploye.js), the R7 / Spore keeper (agent-vault-deploiement.js), the
 *   DEV wallet (blockskins-deploiement.js). MIN / MAX deposit and FEE_BPS: the v1.5 values (Phil 29/11); the page also requires the
 *   LIVE v1.5 factory to carry the same ones and copies its BET_R7 / GAME / PREDICT / FEE_GAME.
 *   The maker's runtime is stored with its immutables MASKED (ranges from the compiler's immutableReferences), so the
 *   page can compare what the chain holds with what was compiled. Refuses artifacts not compiled from the HEAD commit.
 *   Run: node spore-v16-kit-gen.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { keccak256Hex } from './keccak.js';
import { masquer, keccakMasque } from './spore-v16-checks.js';

const FORGE = 'D:/tmp/forge-spore/';
const app = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const grab = (file, re, what) => { const m = readFileSync(app + file, 'utf8').match(re); if (!m) throw new Error(what + ' not found in ' + file); return m[1].toLowerCase(); };
const USDC = grab('fly-guard.js', /(0x833589fcd6edb6e08f4c7c32d4f71b54bda02913)/i, 'USDC');
const R7 = grab('r7-cl2-deploye.js', /R7_CL2_FACTORY = '(0x[0-9a-f]{40})'/i, 'R7 on the newer factory');
const KEEPER = grab('agent-vault-deploiement.js', /AGENT_VAULT_KEEPER = '(0x[0-9a-f]{40})'/i, 'R7 keeper');
const DEV = grab('blockskins-deploiement.js', /(0xa6cf99d35949c6cb911adb910078f4ca46f0f5d4)/i, 'dev wallet');

const git = (c) => execSync('git ' + c, { cwd: FORGE, encoding: 'utf8' }).trim();
const commit = git('rev-parse HEAD');
/* SPORE_KIT_OUT: an out/ built elsewhere from the same commit (e.g. a git archive of HEAD, when the forge-spore tree is being edited) */
const OUT = String(process.env.SPORE_KIT_OUT || FORGE + 'out').split('\\').join('/').replace(/\/?$/, '/');
const art = (p) => JSON.parse(readFileSync(OUT + p, 'utf8'));
/* the artifacts must come from THIS commit: each source's keccak recorded by solc in the artifact's metadata = keccak of the committed
 *   file (git show), whatever the working tree holds right now (another session may be editing it) */
for (const [src, out] of [['contracts/Spore.sol', 'Spore.sol/SporeFactory.json'], ['contracts/Spore.sol', 'Spore.sol/SporeBody.json'], ['contracts/Spore.sol', 'Spore.sol/SporeBodyDeployer.json'],['contracts/SporePurse.sol', 'SporePurse.sol/SporePurseMaker.json']]) {
  const ici = keccak256Hex(execSync('git show ' + commit + ':' + src, { cwd: FORGE, maxBuffer: 1 << 24 }));
  const la = art(out).metadata.sources[src] && art(out).metadata.sources[src].keccak256;
  if (ici !== la) throw new Error(out + ' was not compiled from ' + src + ' at ' + commit.slice(0, 7) + ' (forge build at that commit first)');
}
const factory = art('Spore.sol/SporeFactory.json'), body = art('Spore.sol/SporeBody.json'), maker = art('SporePurse.sol/SporePurseMaker.json');
if (!factory.methodIdentifiers['purseMaker()'] || !factory.methodIdentifiers['linkPurseMaker(address)']) throw new Error('not a v1.6 factory artifact');
if (!body.methodIdentifiers['braked()'] || !body.methodIdentifiers['revive()'] || !body.methodIdentifiers['fundPurse(uint256)']) throw new Error('not a v1.6 body artifact');
const ctor = factory.abi.find((x) => x.type === 'constructor').inputs;
const cfg = ctor[0].components.map((c) => c.name).join(',');
if (cfg !== 'usdc,r7,betR7,game,predict,feeGame,dev,keeper,minDeposit,maxDeposit,feeBps') throw new Error('FactoryConfig changed: ' + cfg);
/* fe9903d: SporeFactory(FactoryConfig c, address code1, address code2) -- the body's creation code is stored FIRST, in two data contracts */
if (ctor.length !== 3 || ctor[1].type !== 'address' || ctor[2].type !== 'address') throw new Error('not the fe9903d constructor (config, code1, code2): ' + ctor.map((x) => x.type).join(','));
const bdep = art('Spore.sol/SporeBodyDeployer.json').abi.find((x) => x.type === 'constructor');
if (!bdep || bdep.inputs.length !== 2 || bdep.inputs.some((x) => x.type !== 'address')) throw new Error('SporeBodyDeployer is not constructor(address c1, address c2)');

/* the two chunks, exactly as forge-spore test/SporeKitT.sol stores them: chunk1 = the first floor(len/2) bytes of the SporeBody creation
 *   code, chunk2 = the rest; each data contract's runtime = 0x00 ++ chunk, its initcode = 0x61 ++ uint16(runtime length) big-endian
 *   ++ 80600a3d393df3 ++ runtime (PUSH2 len, DUP1, PUSH1 0x0a, RETURNDATASIZE, CODECOPY, RETURNDATASIZE, RETURN: a 10-byte prefix) */
const bodyCode = Buffer.from(body.bytecode.object.slice(2), 'hex');
const half = Math.floor(bodyCode.length / 2);
const chunkInit = (data) => {
  const rt = Buffer.concat([Buffer.from([0]), data]);
  if (rt.length > 24576) throw new Error('a chunk runtime over the 24,576-byte code limit (EIP-170): ' + rt.length);
  return { initcode: '0x' + Buffer.concat([Buffer.from([0x61, rt.length >> 8, rt.length & 0xff]), Buffer.from('80600a3d393df3', 'hex'), rt]).toString('hex'), runtimeLength: rt.length };
};
const ch1 = chunkInit(bodyCode.subarray(0, half)), ch2 = chunkInit(bodyCode.subarray(half));

/* the maker's immutables: SporePurseMaker has exactly two (DEPLOYER, USDC, both addresses). The artifact carries no AST to name them, so the
 *   page checks every masked word ON CHAIN instead: each must be DEPLOYER() or USDC() as the maker answers, and both must appear. */
const imm = maker.deployedBytecode.immutableReferences || {};
const ranges = [];
for (const refs of Object.values(imm)) for (const x of refs) { if (x.length !== 32) throw new Error('an immutable that is not one word'); ranges.push([x.start, x.length]); }
if (Object.keys(imm).length !== 2) throw new Error('SporePurseMaker immutables changed: ' + Object.keys(imm).length + ', expected 2 (DEPLOYER, USDC)');
ranges.sort((a, b) => a[0] - b[0]);
const runtime = maker.deployedBytecode.object;
const masked = '0x' + Buffer.from(masquer(runtime, ranges)).toString('hex');

/* the page's gas caps: each <= Base's 16,777,216 per-tx cap (a tx over it can never be mined). Measured at fe9903d on a local anvil
 *   (rehearsal-spore-v16-kit-anvil-20261201.mjs, 01/12): 1a estimated = used 2,818,567; 1b 2,823,763; 1c (factory + its deployer) 4,300,588. */
const GAS = { chunk1: '3500000', chunk2: '3500000', factory: '6000000' };
for (const v of Object.values(GAS)) if (!/^\d+$/.test(v) || BigInt(v) > 16777216n) throw new Error('a gas cap above Base\'s per-tx cap 16,777,216: ' + v);
const sha = (s) => createHash('sha256').update(s).digest('hex');
const kit = {
  chaine: 8453,
  source: { repo: 'D:/tmp/forge-spore', commit, solc: '0.8.24, optimizer 200 runs, cancun (foundry.toml)', generated: new Date().toISOString().slice(0, 10) },
  args: { USDC, R7, DEV, KEEPER, MIN_DEPOSIT: '15000000', MAX_DEPOSIT: '1000000000', FEE_BPS: '1000' },
  /* 01/12: at 70d9893 the ONE-tx creation (factory + deployer + both data contracts) was estimated 16,618,359 on anvil, but Phil's wallet
   *   on Base estimated 16,777,216 (= Base's per-tx cap) and the page refused it. fe9903d: 1a / 1b store the chunks, 1c creates the factory. */
  body: { length: bodyCode.length, half, keccak: keccak256Hex(bodyCode) },
  chunk1: { initcode: ch1.initcode, sha256: sha(ch1.initcode), runtimeLength: ch1.runtimeLength, gasCap: GAS.chunk1 },
  chunk2: { initcode: ch2.initcode, sha256: sha(ch2.initcode), runtimeLength: ch2.runtimeLength, gasCap: GAS.chunk2 },
  factory: { code: factory.bytecode.object, sha256: sha(factory.bytecode.object), bodyKeccak: keccak256Hex(bodyCode), gasCap: GAS.factory },
  maker: { code: maker.bytecode.object, sha256: sha(maker.bytecode.object), runtimeLength: (runtime.length - 2) / 2, ranges,
    runtimeMasked: masked, runtimeKeccak: keccakMasque(runtime, ranges), gasCap: '3000000' },
};
const out = `/* spore-factory-kit.js -- GENERATED by spore-v16-kit-gen.mjs (${kit.source.generated}) from forge-spore ${commit.slice(0, 7)}. Do not edit by hand.
 *   Spore v1.6: 1a / 1b. the SporeBody creation code stored as two data contracts (chunk1, chunk2), 1c. SporeFactory(config, chunk1, chunk2)
 *   (its constructor creates the SporeBodyDeployer naming the two chunks), 2. SporePurseMaker(USDC), 3. maker.init(factory) by the same
 *   wallet, 4. factory.linkPurseMaker(maker) and 5. factory.linkOldFactory(v1.5) by the factory's LINKER (the step-1c wallet) or DEV.
 *   deployer-spore.html recomputes each sha256, checks chunk1 ++ chunk2 = body.keccak on load and again ON CHAIN before 1c,
 *   reads every argument back, and before step 4 compares the maker's runtime (immutables masked) with runtimeKeccak. */
export const SPORE_FACTORY_KIT = Object.freeze(${JSON.stringify(kit, null, 1).replace(/\n\s*/g, ' ')});
`;
writeFileSync(app + 'spore-factory-kit.js', out);
console.log('kit written: forge-spore ' + commit.slice(0, 7) + ', body ' + bodyCode.length + ' B = chunks of ' + half + ' + ' + (bodyCode.length - half) + ' B (runtimes ' + ch1.runtimeLength + ', ' + ch2.runtimeLength + ' B), factory ' + (factory.bytecode.object.length - 2) / 2 + ' B, maker ' + (maker.bytecode.object.length - 2) / 2 + ' B (runtime ' + kit.maker.runtimeLength + ' B, immutable words at ' + JSON.stringify(ranges) + ')');
console.log('maker runtime keccak (masked) ' + kit.maker.runtimeKeccak + ', body creation keccak ' + kit.factory.bodyKeccak);
