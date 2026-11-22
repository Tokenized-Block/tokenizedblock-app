/* preparer-deploiement-skins-tblock.mjs -- FREEZES the creation code of BlockSkinsTB (skins minted, sold and auctioned in TBLOCK) and its
 *   seven constructor arguments, for deployer-skins-tblock.html.
 * THIS SCRIPT SIGNS NOTHING AND SENDS NOTHING. It writes one record (SORTIE, default ../skins-tblock-deploiement.js); the page appends
 *   abi.encode(the seven arguments) (skins-tblock-deployer.js creationAvec) and offers it to the CONNECTED wallet (the owner's own).
 * Source of truth: <FORGE_PROJET>/DEPLOY.md (default D:\tmp\forge-skins-tblock). Guards:
 *   - contracts/BlockSkinsTB.sol must hash (sha256) to the value DEPLOY.md names (the reviewed file), and the forge artifact must have been
 *     built from it (metadata keccak of the source = keccak of the file): else REFUSED (stale artifact or unreviewed source);
 *   - the constructor must be exactly the seven fields of DEPLOY.md section 1, in that order;
 *   - EVERY argument is read from the file:line DEPLOY.md cites (never typed here); the cross-check files must agree.
 * Usage (from contracts/): node preparer-deploiement-skins-tblock.mjs   (env SORTIE=path, FORGE_PROJET=dir) */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, '..');
const FORGE = process.env.FORGE_PROJET || 'D:/tmp/forge-skins-tblock';
const K = await import(pathToFileURL(path.join(RACINE, 'keccak.js')).href);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const octets = (h) => Buffer.from(String(h).replace(/^0x/, ''), 'hex');

/* ── the reviewed source and the artifact built from it ── */
const deploy = fs.readFileSync(path.join(FORGE, 'DEPLOY.md'), 'utf8');
const revu = (deploy.match(/`contracts\/BlockSkinsTB\.sol`, sha256 `([0-9a-f]{64})`/) || [])[1];
if (!revu) throw new Error('DEPLOY.md names no sha256 for contracts/BlockSkinsTB.sol');
const src = fs.readFileSync(path.join(FORGE, 'contracts/BlockSkinsTB.sol'));
if (sha(src) !== revu) throw new Error('contracts/BlockSkinsTB.sol is not the reviewed file: sha256 ' + sha(src) + ' != ' + revu);
const art = JSON.parse(fs.readFileSync(path.join(FORGE, 'out/BlockSkinsTB.sol/BlockSkinsTB.json'), 'utf8'));
const meta = typeof art.metadata === 'string' ? JSON.parse(art.metadata) : (art.metadata || {});
const kMeta = ((meta.sources || {})['contracts/BlockSkinsTB.sol'] || {}).keccak256;
if (kMeta !== K.keccak256Hex(new Uint8Array(src))) throw new Error('the forge artifact was not built from this source (stale artifact): rebuild');
const code = String(art.bytecode.object).toLowerCase();
const runtime = String(art.deployedBytecode.object).toLowerCase();
if (!/^0x[0-9a-f]+$/.test(code) || !/^0x[0-9a-f]+$/.test(runtime)) throw new Error('bytecode missing in the forge artifact');
if (Object.keys(art.bytecode.linkReferences || {}).length) throw new Error('the bytecode needs linked libraries');
const ORDRE = ['tblock', 'likes', 'feeWallet', 'dest', 'mintUsdE18', 'maxPriceAge', 'feeBps'];
const TYPES = ['address', 'address', 'address', 'address', 'uint256', 'uint256', 'uint256'];
const ctor = (art.abi.find((x) => x.type === 'constructor') || {}).inputs || [];
if (ctor.map((i) => i.type + ' ' + i.name).join() !== ORDRE.map((n, i) => TYPES[i] + ' ' + n).join()) throw new Error('constructor differs: ' + ctor.map((i) => i.type + ' ' + i.name).join(','));
if (art.abi.some((x) => x.type === 'receive' || x.type === 'fallback' || x.stateMutability === 'payable')) throw new Error('unexpected payable surface');
const immutables = Object.values(art.deployedBytecode.immutableReferences || {}).flat().map((r) => [r.start, r.length]).sort((a, b) => a[0] - b[0]);
if (!immutables.length) throw new Error('no immutable references in the forge artifact');
let masque = runtime.slice(2);
for (const [s, l] of immutables) masque = masque.slice(0, 2 * s) + '0'.repeat(2 * l) + masque.slice(2 * (s + l));

/* ── the seven arguments, each read at the file:line DEPLOY.md section 1 cites ── */
function ligne(fichier, n, re) {
  const f = fichier.startsWith('forge:') ? path.join(FORGE, fichier.slice(6)) : path.join(RACINE, fichier);
  const l = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').split('\n')[n - 1] || '';
  const m = l.match(re);
  if (!m) throw new Error(fichier + ':' + n + ' does not hold the expected value: ' + l.slice(0, 120));
  return m[1].toLowerCase();
}
const ADR = '(0x[0-9a-fA-F]{40})';
const P = [
  ['tblock', 'economie-v3-pack-deploiement.js', 23, new RegExp('"tblock": "' + ADR + '"')],
  ['likes', 'economie-v3-pack-deploiement.js', 27, new RegExp('"likes": "' + ADR + '"')],
  ['feeWallet', 'economie-v3-pack-deploiement.js', 233, new RegExp('"feeWallet": "' + ADR + '"')],
  ['dest', 'economie-v3-pack-deploye.js', 15, new RegExp("lettre: 'V', adresse: '" + ADR + "'")],
  ['mintUsdE18', 'forge:SPEC.md', 53, /^\| mintUsdE18 \| `(\d+)`/],
  ['maxPriceAge', 'economie-v3-pack-deploiement.js', 354, /"maxPriceAge": (\d+)/],
  ['feeBps', 'forge:SPEC.md', 55, /^\| feeBps \| `(\d+)`/],
];
const parametres = P.map(([nom, f, n, re], i) => ({ nom, type: TYPES[i], valeur: ligne(f, n, re), source: f.replace(/^forge:/, 'forge-skins-tblock/') + ':' + n }));
const v = Object.fromEntries(parametres.map((p) => [p.nom, p.valeur]));
/* the cross-checks DEPLOY.md names ("same value ...") */
const croise = [
  ['tblock', ligne('economie.js', 8, new RegExp("export const TBLOCK = '" + ADR + "'"))],
  ['feeWallet', ligne('frais-creation.js', 27, new RegExp("export const FEE_WALLET = '" + ADR + "'"))],
  ['feeBps', ligne('blockskins.js', 26, /export const SKIN_FRAIS_BPS = (\d+)n;/)],
];
for (const [nom, x] of croise) if (x !== v[nom]) throw new Error(nom + ': the cross-check file says ' + x + ', the cited line ' + v[nom]);
{ const { ADRESSES_PACK_V3 } = await import(pathToFileURL(path.join(RACINE, 'economie-v3-pack-deploye.js')).href); if (String(ADRESSES_PACK_V3.V).toLowerCase() !== v.dest) throw new Error('dest is not the pack record letter V'); }

const o = octets(code);
const sortie = process.env.SORTIE || path.join(RACINE, 'skins-tblock-deploiement.js');
const J = (x) => JSON.stringify(x);
const texte = `/* skins-tblock-deploiement.js -- GENERATED by contracts/preparer-deploiement-skins-tblock.mjs. DO NOT EDIT BY HAND.
 * The UNSIGNED creation code of BlockSkinsTB (forge artifact, WITHOUT its arguments) and its seven constructor arguments, each read at the
 *   file:line its \`source\` names (DEPLOY.md section 1 of the contract project). deployer-skins-tblock.html appends abi.encode(arguments)
 *   (skins-tblock-deployer.js creationAvec) and offers it to the connected wallet. sha256Code / keccakCode = sha256 / keccak of the BYTES
 *   of \`code\`. The contract has no owner: any wallet may sign it; the owner signs with his own. Nothing here signs or sends. */
export const SKINS_TBLOCK_DEPLOIEMENT = Object.freeze({
  chaine: 8453,
  contrat: 'BlockSkinsTB',
  compilateur: ${J(String((meta.compiler || {}).version || ''))},
  optimiseur: Object.freeze(${J((meta.settings || {}).optimizer || null)}),
  evm: ${J(String((meta.settings || {}).evmVersion || ''))},
  constructeur: 'constructor(${TYPES.join(',')})',
  sha256Source: '${revu}',
  keccakSourceMeta: '${kMeta}',
  sha256Code: '${sha(o)}',
  keccakCode: '${K.keccak256Hex(new Uint8Array(o))}',
  octetsCode: ${o.length},
  runtimeOctets: ${(runtime.length - 2) / 2},
  runtimeKeccakMasque: '${K.keccak256Hex(new Uint8Array(octets(masque)))}',
  immutables: Object.freeze(${J(immutables)}),
  parametres: Object.freeze([
${parametres.map((p) => '    Object.freeze(' + J(p) + '),').join('\n')}
  ]),
  adresse: null,
  bloc: null,
  code: '${code}',
});
`;
fs.writeFileSync(sortie, texte);
console.log('wrote ' + sortie + ' : ' + o.length + ' bytes of creation code, sha256 ' + sha(o) + ', 7 arguments from their cited lines');
