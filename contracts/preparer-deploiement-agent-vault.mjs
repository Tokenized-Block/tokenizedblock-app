/* preparer-deploiement-agent-vault.mjs -- FREEZES the creation code of AgentVaultFactory (the 24/7 agent's vault factory) and its admitted
 *   constructor arguments, for deployer-agent-vault.html. The keeper (immutable, a gas-only key the owner creates) is NOT in the record:
 *   the owner types its address in the page.
 * THIS SCRIPT SIGNS NOTHING AND SENDS NOTHING. No network. It writes one record (SORTIE, default ../agent-vault-factory-deploiement.js).
 * ROUND 7 (2026-11-22, after REVIEW7): the record pins the ROUND-7 factory and vault code. The verdict is read in REVIEW7.md; the
 *   reference is a ROUND-7 dry run of script/DeployFactory.s.sol (forge script WITHOUT --broadcast, no wallet, the label-derived sender
 *   and keeper of scratch/round2/dry-run-addresses.txt), whose outputs are scratch/review7-followup/deploy-dry-run-r7.txt and
 *   verify-input-vs-dryrun-r7.txt. The round-5 dry run (scratch/round5/) is for the round-5 bytecode and no longer applies.
 * Source of truth: <FORGE_PROJET> (default D:\tmp\forge-agentvault): SPEC.md, REVIEW7.md, deploy/admitted.json, deploy/rows.json,
 *   deploy/reviewed-sources.json, scripts/check-deploy.mjs, scripts/deploy-input.mjs, out/. REFUSED (throws, writes nothing) unless:
 *   - R5-3, as scripts/check-deploy.mjs does it: deploy/reviewed-sources.json hashes (sha256) to the value pinned in check-deploy.mjs
 *     (and here); contracts/*.sol is exactly its file list and each file has its sha256; both artifacts are not older than any source and
 *     their metadata keccak256 of every contracts/ source equals the file on disk (a stale artifact or an unreviewed source is refused);
 *   - deploy/admitted.json hashes (keccak) to the value pinned in check-deploy.mjs AND script/DeployFactory.s.sol; deploy/rows.json equals it;
 *   - USDC and the CL factory are read on the repo lines admitted.json cites (fly-guard.js:12, calldata-aerodrome.js:43), each pair on its
 *     cited line of pools-actions-aerodrome.js (stock, pool, tickSpacing, symbol), and they equal admitted.json;
 *   - the constructor is exactly (address usdc, address clFactory, address keeper, bytes32 stockCodehash, address[] stocks, address[] pools,
 *     int24[] spacings);
 *   - the input agent-vault-deployer.js builds equals scripts/deploy-input.mjs factoryDeployInput AND forge's own dry-run transaction input
 *     (broadcast/DeployFactory.s.sol/8453/dry-run/run-latest.json), for the dry-run keeper of scratch/round2/dry-run-addresses.txt, and its
 *     keccak equals the one written in scratch/review7-followup/verify-input-vs-dryrun-r7.txt.
 * Optional: FRESH_OUT=<dir> (the out/ of a fresh `forge build` of the reviewed sources elsewhere): both bytecode.object and
 *   deployedBytecode.object must then equal out/ (REVIEW6 R6-3: out/ metadata is tied to the sources, its bytecode is not).
 * Usage (from contracts/): node preparer-deploiement-agent-vault.mjs   (env SORTIE=path, FORGE_PROJET=dir, FRESH_OUT=dir) */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, '..');
const FORGE = process.env.FORGE_PROJET || 'D:/tmp/forge-agentvault';
const K = await import(pathToFileURL(path.join(RACINE, 'keccak.js')).href);
const M = await import(pathToFileURL(path.join(RACINE, 'agent-vault-deployer.js')).href);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const kOct = (b) => K.keccak256Hex(new Uint8Array(b));
const kHex = (h) => kOct(Buffer.from(String(h).replace(/^0x/, ''), 'hex'));
const F = (p) => path.join(FORGE, p);
const lireF = (p) => fs.readFileSync(F(p), 'utf8');
const lignesDe = (txt) => txt.replace(/\r\n/g, '\n').split('\n');
const refuse = (m) => { throw new Error('REFUSED: ' + m); };

/* pinned here AND in scripts/check-deploy.mjs (both must agree, on purpose). Round 7: deploy/reviewed-sources.json lists the round-7
 *   AgentVault.sol (9660156c...) and says "reviewed in REVIEW7.md"; was e7659915...9bc167 (the round-5 bytes REVIEW6 read). */
const REVIEWED_SOURCES_SHA256 = '69ccbc23c32fad5f5bdb70463e0f1be6124f244d1d5cd78fcd70511d39f5a3b0';
const DRY_RUN_TXT = 'scratch/review7-followup/deploy-dry-run-r7.txt', DRY_RUN_VERIFY = 'scratch/review7-followup/verify-input-vs-dryrun-r7.txt';
const ADMITTED_KECCAK = '0x6273d71f411bc378af0eb5a9940808792bbacca30f62c49ffa616af4be74c6ed';
const check = lireF('scripts/check-deploy.mjs');
if ((check.match(/const REVIEWED_SOURCES_SHA256 = '([0-9a-f]{64})'/) || [])[1] !== REVIEWED_SOURCES_SHA256) refuse('check-deploy.mjs pins another reviewed-sources sha256');
if ((check.match(/const ADMITTED_KECCAK = '(0x[0-9a-f]{64})'/) || [])[1] !== ADMITTED_KECCAK) refuse('check-deploy.mjs pins another admitted.json keccak');
if (!lireF('script/DeployFactory.s.sol').includes('ADMITTED_KECCAK = ' + ADMITTED_KECCAK + ';')) refuse('script/DeployFactory.s.sol pins another admitted.json keccak');

/* ── R5-3: the sources are the reviewed bytes, the artifacts were built from them ── */
const revTxt = fs.readFileSync(F('deploy/reviewed-sources.json'));
if (sha(revTxt) !== REVIEWED_SOURCES_SHA256) refuse('deploy/reviewed-sources.json sha256 ' + sha(revTxt) + ' != pinned ' + REVIEWED_SOURCES_SHA256);
const rev = JSON.parse(revTxt.toString('utf8'));
const srcFiles = fs.readdirSync(F('contracts')).filter((f) => f.endsWith('.sol')).sort().map((f) => 'contracts/' + f);
if (srcFiles.join(' ') !== Object.keys(rev.files).sort().join(' ')) refuse('contracts/*.sol is not the reviewed file list: ' + srcFiles.join(' '));
const sha256Sources = {};
for (const f of srcFiles) { const h = sha(fs.readFileSync(F(f))); if (h !== rev.files[f]) refuse(f + ' is not the reviewed file: sha256 ' + h); sha256Sources[f] = h; }
const newest = Math.max(...srcFiles.map((f) => fs.statSync(F(f)).mtimeMs));
const FAC_ART = 'out/AgentVaultFactory.sol/AgentVaultFactory.json', VAULT_ART = 'out/AgentVault.sol/AgentVault.json';
const arts = {};
for (const p of [FAC_ART, VAULT_ART]) {
  if (fs.statSync(F(p)).mtimeMs < newest) refuse(p + ' is older than a contracts/*.sol (stale artifact): rebuild');
  const a = JSON.parse(lireF(p));
  const meta = typeof a.metadata === 'string' ? JSON.parse(a.metadata) : a.metadata;
  const listed = Object.keys((meta && meta.sources) || {}).filter((s) => s.startsWith('contracts/'));
  if (!listed.length) refuse(p + ' metadata lists no contracts/ source');
  for (const s of listed) {
    if (!srcFiles.includes(s)) refuse(p + ' was built from ' + s + ', which is not a reviewed file');
    if (meta.sources[s].keccak256 !== kOct(fs.readFileSync(F(s)))) refuse(p + ' was not built from the file on disk ' + s + ' (stale artifact): rebuild');
  }
  if (Object.keys(a.bytecode.linkReferences || {}).length) refuse(p + ' needs linked libraries');
  arts[p] = { a, meta };
}
const fac = arts[FAC_ART].a, meta = arts[FAC_ART].meta, vault = arts[VAULT_ART].a;
if (process.env.FRESH_OUT) {
  for (const [p, a] of [[FAC_ART, fac], [VAULT_ART, vault]]) {
    const b = JSON.parse(fs.readFileSync(path.join(process.env.FRESH_OUT, p.replace(/^out\//, '')), 'utf8'));
    if (b.bytecode.object !== a.bytecode.object || b.deployedBytecode.object !== a.deployedBytecode.object) refuse(p + ': bytecode differs from the fresh build in FRESH_OUT');
  }
  console.log('FRESH_OUT: both artifacts equal the fresh build, byte for byte');
}

/* ── the constructor and the immutables (names from the AST, as check-deploy.mjs immutableNames) ── */
const ctor = ((fac.abi.find((x) => x.type === 'constructor') || {}).inputs || []).map((i) => i.type + ' ' + i.name).join();
if (ctor !== 'address usdc,address clFactory,address keeper,bytes32 stockCodehash,address[] stocks,address[] pools,int24[] spacings') refuse('constructor differs: ' + ctor);
if (fac.abi.some((x) => x.type === 'receive' || x.type === 'fallback' || (x.type === 'constructor' && x.stateMutability === 'payable'))) refuse('unexpected payable surface');
if (!fac.ast) refuse('artifact has no AST (foundry.toml ast = true)');
const ids = new Set(Object.keys(fac.deployedBytecode.immutableReferences || {}));
const noms = {};
(function walk(o) { if (!o || typeof o !== 'object') return; if (o.nodeType === 'VariableDeclaration' && ids.has(String(o.id)) && o.mutability === 'immutable') noms[o.id] = o.name; for (const k in o) walk(o[k]); })(fac.ast);
for (const i of ids) if (!noms[i]) refuse('immutable id ' + i + ' has no name in the AST');
const immutables = Object.entries(fac.deployedBytecode.immutableReferences).flatMap(([id, rs]) => rs.map((r) => [noms[id], r.start, r.length])).sort((x, y) => x[1] - y[1]);
if ([...new Set(immutables.map((x) => x[0]))].sort().join() !== 'CL_FACTORY,INIT_CODE_HASH,KEEPER,STOCK_CODEHASH,USDC,VAULT_CODE') refuse('immutables are not the six of the factory');
const code = String(fac.bytecode.object).toLowerCase(), runtime = String(fac.deployedBytecode.object).toLowerCase();
let masque = runtime.slice(2);
for (const [, s, l] of immutables) masque = masque.slice(0, 2 * s) + '0'.repeat(2 * l) + masque.slice(2 * (s + l));
const vInit = String(vault.bytecode.object).toLowerCase();

/* ── the admitted set and the repo lines it cites ── */
const admTxt = fs.readFileSync(F('deploy/admitted.json'));
if (kOct(admTxt) !== ADMITTED_KECCAK) refuse('deploy/admitted.json keccak ' + kOct(admTxt) + ' != pinned');
const adm = JSON.parse(admTxt.toString('utf8'));
const rows = JSON.parse(lireF('deploy/rows.json'));
const ligneRepo = (f, n) => lignesDe(fs.readFileSync(path.join(RACINE, f), 'utf8'))[n - 1] || '';
const seuleAdresse = (f, n) => { const m = ligneRepo(f, n).toLowerCase().match(/0x[0-9a-f]{40}/g); if (!m || m.length !== 1) refuse('no single address on ' + f + ':' + n); return m[0]; };
const usdc = { valeur: seuleAdresse(adm.usdcFile, adm.usdcLine), source: adm.usdcFile + ':' + adm.usdcLine };
const clFactory = { valeur: seuleAdresse(adm.clFactoryFile, adm.clFactoryLine), source: adm.clFactoryFile + ':' + adm.clFactoryLine };
if (usdc.valeur !== adm.usdc || clFactory.valeur !== adm.clFactory) refuse('USDC / CL factory on the cited lines differ from admitted.json');
if (rows.usdc !== adm.usdc || rows.clFactory !== adm.clFactory || rows.rows.length !== adm.rows.length) refuse('deploy/rows.json differs from admitted.json');
const paires = adm.rows.map((a, i) => {
  const l = ligneRepo(adm.poolsFile, a.sourceLine).toLowerCase();
  const m = l.match(/\['(0x[0-9a-f]{40})', \{ symbole: '(\w+)', pool: '(0x[0-9a-f]{40})', tickspacing: (\d+),/);
  if (!m || m[1] !== a.stock || m[2] !== a.symbol.toLowerCase() || m[3] !== a.pool || Number(m[4]) !== a.tickSpacing) refuse(adm.poolsFile + ':' + a.sourceLine + ' does not hold admitted row ' + i + ' (' + a.symbol + ')');
  const r = rows.rows[i];
  if (!r || r.stock !== a.stock || r.pool !== a.pool || r.tickSpacing !== a.tickSpacing) refuse('deploy/rows.json row ' + i + ' differs from admitted.json');
  if (adm.stocks[i] !== a.stock || adm.pools[i] !== a.pool || adm.tickSpacings[i] !== a.tickSpacing) refuse('admitted.json arrays differ from its rows at ' + i);
  return { symbole: a.symbol, stock: m[1], pool: m[3], tickSpacing: Number(m[4]), source: adm.poolsFile + ':' + a.sourceLine };
});
const stockCodehash = kHex('0xef');

/* ── the plain sentences the page shows, each read at its line ── */
function cherche(fichier, re, quoi) {
  const L = lignesDe(lireF(fichier));
  for (let i = 0; i < L.length; i++) {
    const bloc = L.slice(i, i + 4).map((x) => x.trim().replace(/^>\s*/, '')).join(' ').replace(/\s+/g, ' ');
    const m = bloc.match(re);
    if (m && L[i].trim().replace(/^>\s*/, '').length && bloc.indexOf(m[0]) < L[i].trim().replace(/^>\s*/, '').length) return { texte: m[1], source: fichier + ':' + (i + 1) };
  }
  return refuse(fichier + ': ' + quoi + ' not found');
}
const verdict = cherche('REVIEW7.md', /^## Verdict: (READY-FOR-OWNER-DEPLOY-DECISION), with conditions/, 'the verdict');
/* the bytes REVIEW7 read are the bytes pinned here: its own table must carry each source's sha256 */
{ const r7 = lireF('REVIEW7.md'); for (const f of srcFiles) if (!r7.includes('| ' + f + ' | `' + sha256Sources[f] + '`')) refuse('REVIEW7.md does not list ' + f + ' with sha256 ' + sha256Sources[f]); }
const option = cherche('SPEC.md', /(Owner-only; not fixed in code \(option \(b\)\); the page offers top-ups only via deposit\(\))/, 'the R6-1 option (b)');
const perte = cherche('SPEC.md', /^\*\*(You can lose up to your stop-loss \(at most 20 %\) plus about one trade\.)\*\*/, 'the 11.1 statement');
const redemarrage = cherche('SPEC.md', /^P5\. .*?the sentence of 11\.1 ROUND 5: "(If you restart while holding stock, .*? of the value of the stock you hold\.)"/, 'the P5 sentence');
const p6 = cherche('SPEC.md', /^P6\. .*?say next to it: "(Money you add with Deposit counts toward your loss limit\. .*?withdrawing them weakens it\.)"/, 'the P6 sentence');
const gazDry = (() => {
  const L = lignesDe(lireF(DRY_RUN_TXT));
  const i = L.findIndex((x) => /^Estimated total gas used for script: \d+$/.test(x));
  if (i < 0) refuse(DRY_RUN_TXT + ': no gas estimate');
  if (!L.includes('Script ran successfully.') || L.some((x) => /ONCHAIN EXECUTION COMPLETE|Waiting for receipts/i.test(x))) refuse(DRY_RUN_TXT + ' is not a simulation that ran successfully');
  return { gaz: Number(L[i].match(/(\d+)$/)[1]), source: DRY_RUN_TXT + ':' + (i + 1) };
})();

/* ── where the page reads the keeper already running (owner decision 2026-11-22: reuse it). The LP lock contract has no keeper getter
 *   (its harvest is open to anyone); the server's LP lock keeper runs as the buyback vault's keeper (serveur-web.js creerKeeperLpLock,
 *   keeperAttendu: BUYBACK_VAULT_DEPLOIEMENT.parametres.keeper), and that contract answers KEEPER(). Only its ADDRESS is copied here: the
 *   keeper itself is read on chain by the page, never written in this record. ── */
const keeperExistant = (() => {
  const f = 'tblock-buyback-vault-deploiement.js';
  const L = lignesDe(fs.readFileSync(path.join(RACINE, f), 'utf8'));
  const i = L.findIndex((x) => /^ {2}adresse: '0x[0-9a-f]{40}',$/.test(x));
  if (i < 0) refuse(f + ': no deployed address line');
  const srv = fs.readFileSync(path.join(RACINE, 'serveur-web.js'), 'utf8');
  if (!/creerKeeperLpLock\(\{ cle: process\.env\.BUYBACK_KEEPER_KEY \|\| null,[^\n]*\n\s*keeperAttendu: BUYBACK_VAULT_DEPLOIEMENT\.parametres && BUYBACK_VAULT_DEPLOIEMENT\.parametres\.keeper,/.test(srv)) refuse('serveur-web.js: the LP lock keeper is no longer the buyback vault keeper');
  if (!/^\s*pret: true,$/m.test(L.join('\n'))) refuse(f + ' is not a deployed record');
  return { contrat: L[i].match(/0x[0-9a-f]{40}/)[0], source: f + ':' + (i + 1), getter: 'KEEPER()' };
})();

/* ── the reference: forge's dry-run input, rebuilt three ways ── */
const D0 = { code, usdc, clFactory, stockCodehash, paires };
const dryKeeper = (lireF('scratch/round2/dry-run-addresses.txt').match(/keeper (0x[0-9a-fA-F]{40})/) || [])[1];
if (!dryKeeper) refuse('scratch/round2/dry-run-addresses.txt names no keeper');
const notreInput = M.creationAvec(D0, dryKeeper.toLowerCase());
const DI = await import(pathToFileURL(F('scripts/deploy-input.mjs')).href);
const leurInput = DI.factoryDeployInput(fac, { usdc: adm.usdc, clFactory: adm.clFactory, keeper: dryKeeper.toLowerCase(), stockCodehash, stocks: adm.stocks, pools: adm.pools, spacings: adm.tickSpacings });
if (notreInput !== leurInput) refuse('agent-vault-deployer.js creationAvec differs from scripts/deploy-input.mjs factoryDeployInput');
const run = JSON.parse(lireF('broadcast/DeployFactory.s.sol/8453/dry-run/run-latest.json'));
const creates = run.transactions.filter((x) => x.transactionType === 'CREATE');
if (creates.length !== 1 || String(creates[0].transaction.input).toLowerCase() !== notreInput) refuse('the rebuilt input differs from forge\'s dry-run input');
const vLigne = lignesDe(lireF(DRY_RUN_VERIFY));
const iv = vLigne.findIndex((x) => /^forge input: \d+ bytes, keccak 0x[0-9a-f]{64}$/.test(x));
if (iv < 0) refuse('verify-input-vs-dryrun.txt: no forge input line');
const refKeccak = vLigne[iv].match(/(0x[0-9a-f]{64})$/)[1], refOctets = Number(vLigne[iv].match(/(\d+) bytes/)[1]);
if (kHex(notreInput) !== refKeccak || (notreInput.length - 2) / 2 !== refOctets) refuse('the rebuilt input keccak ' + kHex(notreInput) + ' != ' + refKeccak);

const o = Buffer.from(code.slice(2), 'hex');
const J = (x) => JSON.stringify(x);
const sortie = process.env.SORTIE || path.join(RACINE, 'agent-vault-factory-deploiement.js');
const texte = `/* agent-vault-factory-deploiement.js -- GENERATED by contracts/preparer-deploiement-agent-vault.mjs. DO NOT EDIT BY HAND.
 * The UNSIGNED creation code of AgentVaultFactory (forge artifact of the reviewed sources, WITHOUT its arguments), its fingerprints, and the
 *   admitted constructor arguments, each read at the file:line its \`source\` names (D:\\tmp\\forge-agentvault deploy/admitted.json and the
 *   repo lines it cites). The keeper is NOT here: deployer-agent-vault.html prefills it by reading \`keeperExistant\` (the gas-only keeper
 *   already running, owner decision 2026-11-22) on chain, the owner may edit it, and the page appends abi.encode(arguments)
 *   (agent-vault-deployer.js creationAvec) and offers it to the connected wallet. sha256Code / keccakCode = sha256 / keccak of the BYTES of
 *   \`code\`. \`reference\`: forge's dry-run input, rebuilt by the generator with that keeper (keccak and size equal). Nothing here signs or
 *   sends. This record never sets the app's factory: agent-vault-deploiement.js does, by hand, after the checks. */
export const AGENT_VAULT_FACTORY_DEPLOIEMENT = Object.freeze({
  chaine: 8453,
  contrat: 'AgentVaultFactory',
  compilateur: ${J(String((meta.compiler || {}).version || ''))},
  optimiseur: Object.freeze(${J((meta.settings || {}).optimizer || null)}),
  evm: ${J(String((meta.settings || {}).evmVersion || ''))},
  constructeur: 'constructor(address,address,address,bytes32,address[],address[],int24[])',
  sha256Sources: Object.freeze(${J(sha256Sources)}),
  reviewedSourcesSha256: '${REVIEWED_SOURCES_SHA256}',
  admittedKeccak: '${ADMITTED_KECCAK}',
  sha256Code: '${sha(o)}',
  keccakCode: '${kOct(o)}',
  octetsCode: ${o.length},
  runtimeOctets: ${(runtime.length - 2) / 2},
  runtimeKeccakMasque: '${kHex('0x' + masque)}',
  immutables: Object.freeze(${J(immutables)}),
  vaultInitOctets: ${(vInit.length - 2) / 2},
  vaultInitKeccak: '${kHex(vInit)}',
  vaultInitSha256: '${sha(Buffer.from(vInit.slice(2), 'hex'))}',
  vaultBlobKeccak: '${kHex('0x00' + vInit.slice(2))}',
  stockCodehash: '${stockCodehash}',
  usdc: Object.freeze(${J(usdc)}),
  clFactory: Object.freeze(${J(clFactory)}),
  paires: Object.freeze([
${paires.map((p) => '    Object.freeze(' + J(p) + '),').join('\n')}
  ]),
  reference: Object.freeze(${J({ keeper: dryKeeper.toLowerCase(), inputKeccak: refKeccak, octets: refOctets, source: DRY_RUN_VERIFY + ':' + (iv + 1) })}),
  gazDryRun: Object.freeze(${J(gazDry)}),
  keeperExistant: Object.freeze(${J(keeperExistant)}),
  revue: Object.freeze(${J({ verdict: verdict.texte, source: verdict.source, option: 'documentation', optionSource: option.source })}),
  phrases: Object.freeze(${J({ perte, redemarrage, depot: p6 })}),
  adresse: null,
  bloc: null,
  code: '${code}',
});
`;
fs.writeFileSync(sortie, texte);
console.log('wrote ' + sortie + ' : ' + o.length + ' bytes of creation code, sha256 ' + sha(o) + ', keccak ' + kOct(o) + '; 8 pairs from their cited lines; dry-run input reproduced, keccak ' + refKeccak);
