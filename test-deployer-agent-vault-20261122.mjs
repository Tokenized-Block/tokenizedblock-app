/* test-deployer-agent-vault-20261122.mjs -- the page deployer-agent-vault.html, its record (agent-vault-factory-deploiement.js, generated
 *   by contracts/preparer-deploiement-agent-vault.mjs) and its pure checks (agent-vault-deployer.js), WITHOUT network, wallet or key.
 * A. the record: creation code = the forge artifact (sha256 AND keccak of the bytes); the reviewed sources (sha256 = deploy/reviewed-sources.json
 *    = scratch/round7/after-r7-SHA256.txt = REVIEW7.md's table), the artifacts built from them (metadata keccak), immutables named from the
 *    AST, masked runtime, vault init code; USDC, the CL factory and the 8 pairs RE-READ here at the file:line each cites and equal to
 *    deploy/admitted.json and to agent-vault.js / agent-vault-deploiement.js; the sentences re-read at their SPEC / REVIEW7 lines; the
 *    REFERENCE (ROUND 7): the round-5 dry run is for the round-5 bytecode and no longer applies, so the reference is a ROUND-7 dry run of
 *    script/DeployFactory.s.sol (forge script WITHOUT --broadcast, no wallet; scratch/review7-followup/): the dry-run keeper's input
 *    rebuilt here has keccak 0x4bedb265...bfdab, 31,276 bytes = forge's dry-run input = scripts/deploy-input.mjs; the generator regenerates
 *    the record byte for byte and REFUSES on a copy of the forge project with an unreviewed source, a stale artifact, a changed admitted
 *    set, a round-5 record of the dry run, a REVIEW7.md that does not list these bytes.
 * B. agent-vault-deployer.js (executed): encoding = deploy-input.mjs for other keepers, createAddress, controleKeeper (format, checksum,
 *    zero, connected wallet, listed contracts), controlesAvant (each failure), verifierRelecture (each value), lignesDeploiement applied to a
 *    COPY of agent-vault-deploiement.js, the read selectors = the compiled ABI.
 * C. the page EXECUTED in a fake DOM with a fake wallet counting eth_sendTransaction: no keeper / keeper = wallet / keeper with code / bad
 *    checksum refused; ONE send of exactly { from, data }, no `to`, no value; double press, late receipt, reload; bad read-back = KO and no
 *    lines; the three lines and the check-deploy command; no fee address rendered.
 * D. served (SERVIS, with every import), robots Disallow.
 * MUTANTS on copies of the module and of the page: each must turn at least one assertion red.
 * BOUNDS: no network, no wallet, no key. Does NOT prove: a real-world wallet, a deploy on Base. PORTABLE: process.exitCode. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url));
const abs = (m) => pathToFileURL(path.join(ICI, m)).href;
const lire = (f) => fs.readFileSync(path.isAbsolute(f) ? f : path.join(ICI, f), 'utf8').replace(/\r\n/g, '\n');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const pause = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const FORGE = process.env.FORGE_PROJET || 'D:/tmp/forge-agentvault';
const FF = (p) => path.join(FORGE, p);
/* the ROUND-7 dry-run input (scratch/review7-followup/verify-input-vs-dryrun-r7.txt:3, forge script without --broadcast, 2026-11-22).
 *   The round-5 one (0xebd82f56...8c192, 31,125 bytes, 8,624,352 gas) was for the round-5 bytecode. */
const REF_KECCAK = '0x4bedb2653b53e3d0bee886dab3c46bf623e74dd0c16651f07a74f387022bfdab', REF_OCTETS = 31276, REF_GAZ = 8667226;
const REF_KECCAK_R5 = '0xebd82f56f4da6e5149b79b4aa212a0cabbcb68caea1e9bb7f0d625cb2178c192';
const { AGENT_VAULT_FACTORY_DEPLOIEMENT: D } = await import(abs('agent-vault-factory-deploiement.js'));
const { keccak256Hex, selecteur } = await import(abs('keccak.js'));
const DI = await import(pathToFileURL(FF('scripts/deploy-input.mjs')).href);
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-agent-vault-'));
const kHex = (h) => keccak256Hex(new Uint8Array(Buffer.from(String(h).replace(/^0x/, ''), 'hex')));
const R = {};
const t = (c, m) => { R[m] = !!c; };

/* ── A. the record ── */
const fac = JSON.parse(fs.readFileSync(FF('out/AgentVaultFactory.sol/AgentVaultFactory.json'), 'utf8'));
const vau = JSON.parse(fs.readFileSync(FF('out/AgentVault.sol/AgentVault.json'), 'utf8'));
const adm = JSON.parse(fs.readFileSync(FF('deploy/admitted.json'), 'utf8'));
const RUNTIME = String(fac.deployedBytecode.object).toLowerCase();
const VINIT = String(vau.bytecode.object).toLowerCase();
const DRY_KEEPER = (lire(FF('scratch/round2/dry-run-addresses.txt')).match(/keeper (0x[0-9a-fA-F]{40})/) || [])[1].toLowerCase();
{
  const o = Buffer.from(D.code.slice(2), 'hex');
  t(sha(o) === D.sha256Code && keccak256Hex(new Uint8Array(o)) === D.keccakCode && o.length === D.octetsCode, 'A1 sha256 and keccak of the record bytes recomputed (' + D.octetsCode + ' bytes, sha256 ' + D.sha256Code.slice(0, 12) + '...)');
  t(String(fac.bytecode.object).toLowerCase() === D.code, 'A2 the record code IS the factory artifact bytecode');
  const rev = JSON.parse(lire(FF('deploy/reviewed-sources.json')));
  const pin = (lire(FF('scripts/check-deploy.mjs')).match(/const REVIEWED_SOURCES_SHA256 = '([0-9a-f]{64})'/) || [])[1];
  const after = Object.fromEntries(lire(FF('scratch/round7/after-r7-SHA256.txt')).trim().split('\n').map((l) => l.trim().split(/\s+\*?/)).map(([h, f]) => [f.replace(/^\*/, ''), h]));
  const srcs = fs.readdirSync(FF('contracts')).filter((f) => f.endsWith('.sol')).sort().map((f) => 'contracts/' + f);
  const r7 = lire(FF('REVIEW7.md'));
  /* the JSON's own sha256 changed after REVIEW7 (its "status" text now says reviewed in REVIEW7): it is no longer the after-r7 value, and
   *   its three source hashes are unchanged (A4) */
  t(sha(fs.readFileSync(FF('deploy/reviewed-sources.json'))) === pin && pin === D.reviewedSourcesSha256 && pin === '69ccbc23c32fad5f5bdb70463e0f1be6124f244d1d5cd78fcd70511d39f5a3b0' && /reviewed in REVIEW7\.md/.test(rev.status) && !/NOT reviewed/.test(rev.status),
    'A3 deploy/reviewed-sources.json sha256 = check-deploy.mjs pin = record (69ccbc23...), and its status says reviewed in REVIEW7.md');
  t(srcs.join() === Object.keys(D.sha256Sources).join() && srcs.every((f) => sha(fs.readFileSync(FF(f))) === D.sha256Sources[f] && rev.files[f] === D.sha256Sources[f] && after[f] === D.sha256Sources[f] && r7.includes('| ' + f + ' | `' + D.sha256Sources[f] + '`'))
    && D.sha256Sources['contracts/AgentVault.sol'] === '9660156cf22cdabf31d4d320aa5b3ed0983984581441587ad836a484e2e02a8a',
    'A4 each contracts/*.sol sha256 = reviewed list = after-r7-SHA256.txt = REVIEW7.md\'s table = record (' + srcs.length + ' files; AgentVault.sol 9660156c..., the round-7 bytes)');
  { const hs = (o) => sha(String(o) + '\n').slice(0, 8);
    t([hs(vau.bytecode.object), hs(vau.deployedBytecode.object), hs(fac.bytecode.object), hs(fac.deployedBytecode.object)].join(' / ') === '90823bd0 / ed84424b / b6d01fad / 8e076511' && r7.includes('90823bd0 / ed84424b / b6d01fad / 8e076511')
      && (VINIT.length - 2) / 2 === 22497 && (String(vau.deployedBytecode.object).length - 2) / 2 === 19537 && D.octetsCode === 30188 && D.runtimeOctets === 4750,
      'A4b the bytecode in out/ is the one REVIEW7 compared with its own fresh build (its four sha256 prefixes, hashed as it did: the hex string and a newline) and has its sizes (vault 22,497 / 19,537 B, factory 30,188 / 4,750 B)'); }
  t([fac, vau].every((a) => { const m = typeof a.metadata === 'string' ? JSON.parse(a.metadata) : a.metadata; return Object.keys(m.sources).filter((s) => s.startsWith('contracts/')).every((s) => m.sources[s].keccak256 === keccak256Hex(new Uint8Array(fs.readFileSync(FF(s))))); }), 'A5 both artifacts were built from those files (metadata keccak)');
  const meta = typeof fac.metadata === 'string' ? JSON.parse(fac.metadata) : fac.metadata;
  t(meta.compiler.version === D.compilateur && meta.settings.optimizer.runs === 200 && meta.settings.evmVersion === 'cancun', 'A6 compiler 0.8.24, 200 runs, cancun');
  /* immutables named from the AST here, independently */
  const noms = {};
  const ids = Object.keys(fac.deployedBytecode.immutableReferences);
  (function w(x) { if (!x || typeof x !== 'object') return; if (x.nodeType === 'VariableDeclaration' && ids.includes(String(x.id))) noms[x.id] = x.name; for (const k in x) w(x[k]); })(fac.ast);
  const imm = ids.flatMap((id) => fac.deployedBytecode.immutableReferences[id].map((r) => [noms[id], r.start, r.length])).sort((a, b) => a[1] - b[1]);
  let m = RUNTIME.slice(2); for (const [, s, l] of imm) m = m.slice(0, 2 * s) + '0'.repeat(2 * l) + m.slice(2 * (s + l));
  t(JSON.stringify(imm) === JSON.stringify(D.immutables) && kHex(m) === D.runtimeKeccakMasque && (RUNTIME.length - 2) / 2 === D.runtimeOctets, 'A7 masked runtime and the 11 named immutable slots = the artifact');
  t(kHex(VINIT) === D.vaultInitKeccak && (VINIT.length - 2) / 2 === D.vaultInitOctets && kHex('0x00' + VINIT.slice(2)) === D.vaultBlobKeccak && D.stockCodehash === kHex('0xef'), 'A8 vault init code keccak / size / 0x00-prefixed blob, stock marker keccak(0xef)');
  t(fac.abi.find((x) => x.type === 'constructor').inputs.map((i) => i.type).join() === 'address,address,address,bytes32,address[],address[],int24[]', 'A9 constructor (usdc, clFactory, keeper, stockCodehash, stocks, pools, spacings)');
  /* every address re-read HERE at the line the record cites */
  const aLigne = (src) => { const [f, n] = src.split(':'); return (lire(f).split('\n')[Number(n) - 1] || '').toLowerCase(); };
  t(aLigne(D.usdc.source).includes(D.usdc.valeur) && D.usdc.source === 'fly-guard.js:12' && D.usdc.valeur === adm.usdc, 'A10 USDC ' + D.usdc.valeur + ' re-read at ' + D.usdc.source + ' = admitted.json');
  t(aLigne(D.clFactory.source).includes(D.clFactory.valeur) && D.clFactory.source === 'calldata-aerodrome.js:43' && D.clFactory.valeur === adm.clFactory, 'A11 CL factory ' + D.clFactory.valeur + ' re-read at ' + D.clFactory.source + ' = admitted.json');
  D.paires.forEach((p, i) => {
    const l = aLigne(p.source);
    t(l.includes("['" + p.stock + "'") && l.includes("pool: '" + p.pool + "'") && l.includes('tickspacing: ' + p.tickSpacing + ',') && l.includes("symbole: '" + p.symbole.toLowerCase() + "'")
      && adm.rows[i].stock === p.stock && adm.rows[i].pool === p.pool && adm.rows[i].tickSpacing === p.tickSpacing && p.source === 'pools-actions-aerodrome.js:' + adm.rows[i].sourceLine, 'A12.' + i + ' ' + p.symbole + ' re-read at ' + p.source + ' = admitted row ' + i);
  });
  const AV = await import(abs('agent-vault.js')), AD = await import(abs('agent-vault-deploiement.js'));
  t(AV.USDC_VAULT === D.usdc.valeur && AV.CL_FACTORY_AERODROME === D.clFactory.valeur && AD.AGENT_VAULT_STOCKS.join() === D.paires.map((p) => p.stock).join() && AD.AGENT_VAULT_FACTORY === '0xb54f07396ab9b54f3a527a5ead83ce3d4b4224ca', 'A13 agent-vault.js USDC / CL factory and agent-vault-deploiement.js stocks agree; the app factory is the deployed one');
  t(kHex('0x' + fs.readFileSync(FF('deploy/admitted.json')).toString('hex')) === D.admittedKeccak && lire(FF('script/DeployFactory.s.sol')).includes(D.admittedKeccak), 'A14 admitted.json keccak = record = DeployFactory.s.sol pin');
  const aLigneF = (src) => { const [f, n] = src.split(':'); return lire(FF(f)).split('\n'); };
  const bloc = (src) => { const L = aLigneF(src), n = Number(src.split(':')[1]); return L.slice(n - 1, n + 3).map((x) => x.trim().replace(/^>\s*/, '')).join(' ').replace(/\s+/g, ' '); };
  t(bloc(D.phrases.perte.source).includes(D.phrases.perte.texte) && bloc(D.phrases.redemarrage.source).includes(D.phrases.redemarrage.texte) && bloc(D.phrases.depot.source).includes(D.phrases.depot.texte), 'A15 the three sentences re-read at ' + [D.phrases.perte.source, D.phrases.redemarrage.source, D.phrases.depot.source].join(', '));
  t(bloc(D.revue.source).startsWith('## Verdict: READY-FOR-OWNER-DEPLOY-DECISION, with conditions') && D.revue.source.startsWith('REVIEW7.md:') && bloc(D.revue.optionSource).includes('option (b)') && D.revue.option === 'documentation', 'A16 the verdict re-read at ' + D.revue.source + ' (REVIEW7, with conditions), option (b) at ' + D.revue.optionSource);
  t(aLigneF(D.gazDryRun.source)[Number(D.gazDryRun.source.split(':')[1]) - 1] === 'Estimated total gas used for script: ' + D.gazDryRun.gaz && D.gazDryRun.gaz === REF_GAZ && D.gazDryRun.source.startsWith('scratch/review7-followup/deploy-dry-run-r7.txt:')
    && aLigneF(D.gazDryRun.source).includes('Script ran successfully.') && aLigneF(D.gazDryRun.source).some((l) => l.startsWith('SIMULATION COMPLETE. To broadcast these transactions, add --broadcast')), 'A17 round-7 dry-run gas 8,667,226 re-read at ' + D.gazDryRun.source + ', in a simulation that was not broadcast');
  /* the reference */
  const M0 = await import(abs('agent-vault-deployer.js'));
  const notre = M0.creationAvec(D, DRY_KEEPER);
  const run = JSON.parse(lire(FF('broadcast/DeployFactory.s.sol/8453/dry-run/run-latest.json')));
  const forgeIn = String(run.transactions.find((x) => x.transactionType === 'CREATE').transaction.input).toLowerCase();
  const leur = DI.factoryDeployInput(fac, { usdc: adm.usdc, clFactory: adm.clFactory, keeper: DRY_KEEPER, stockCodehash: kHex('0xef'), stocks: adm.stocks, pools: adm.pools, spacings: adm.tickSpacings });
  t(kHex(notre) === REF_KECCAK && notre === forgeIn && notre === leur && (notre.length - 2) / 2 === REF_OCTETS && REF_OCTETS === D.octetsCode + 34 * 32 && lire(FF(D.reference.source.split(':')[0])).split('\n')[2].includes(REF_KECCAK) && D.reference.inputKeccak === REF_KECCAK
    && D.reference.octets === REF_OCTETS && D.reference.keeper === DRY_KEEPER && D.reference.source.startsWith('scratch/review7-followup/verify-input-vs-dryrun-r7.txt:') && kHex(notre) !== REF_KECCAK_R5,
    'A18 REFERENCE (round 7): keeper ' + DRY_KEEPER + ' -> input keccak ' + kHex(notre).slice(0, 12) + '...' + kHex(notre).slice(-5) + ', ' + REF_OCTETS + ' bytes = forge dry-run input = deploy-input.mjs; it is NOT the round-5 input');
  const tmp = path.join(DOSSIER, 'fiche.js');
  try {
    execFileSync(process.execPath, ['preparer-deploiement-agent-vault.mjs'], { cwd: path.join(ICI, 'contracts'), env: { ...process.env, SORTIE: tmp, FORGE_PROJET: FORGE }, stdio: ['ignore', 'pipe', 'pipe'] });
    t(lire(tmp) === lire('agent-vault-factory-deploiement.js'), 'A19 the generator, run again, writes the record byte for byte');
  } catch (e) { t(false, 'A19 the generator: ' + String(e.stderr || e.message).slice(0, 160)); }
  /* the generator on a COPY of the forge project: each break must be REFUSED, nothing written */
  const COPIE = path.join(DOSSIER, 'forge');
  for (const p of ['contracts', 'deploy', 'scripts', 'script', 'out/AgentVaultFactory.sol', 'out/AgentVault.sol', 'scratch/round2/dry-run-addresses.txt', 'scratch/review7-followup/verify-input-vs-dryrun-r7.txt', 'scratch/review7-followup/deploy-dry-run-r7.txt', 'scratch/round5/verify-input-vs-dryrun.txt', 'broadcast/DeployFactory.s.sol/8453/dry-run/run-latest.json', 'SPEC.md', 'REVIEW7.md']) {
    fs.cpSync(FF(p), path.join(COPIE, p), { recursive: true, preserveTimestamps: true });
  }
  const gen = (nom) => { const s = path.join(DOSSIER, nom + '.js'); try { execFileSync(process.execPath, ['preparer-deploiement-agent-vault.mjs'], { cwd: path.join(ICI, 'contracts'), env: { ...process.env, SORTIE: s, FORGE_PROJET: COPIE }, stdio: ['ignore', 'pipe', 'pipe'] }); return { ok: true, ecrit: fs.existsSync(s) }; } catch (e) { return { ok: false, ecrit: fs.existsSync(s), err: String(e.stderr || '') }; } };
  const g0 = gen('intact');
  t(g0.ok && lire(path.join(DOSSIER, 'intact.js')) === lire('agent-vault-factory-deploiement.js'), 'A20 the generator on an intact copy: the same record (the witness)');
  const casser = (nom, f, apres) => { const avant = fs.readFileSync(f); const st = fs.statSync(f); apres(f); const g = gen(nom); fs.writeFileSync(f, avant); fs.utimesSync(f, st.atime, st.mtime); return g; };
  const src = path.join(COPIE, 'contracts/AgentVault.sol'), art = path.join(COPIE, 'out/AgentVaultFactory.sol/AgentVaultFactory.json');
  const g1 = casser('source', src, (f) => fs.appendFileSync(f, '\n'));
  t(!g1.ok && !g1.ecrit && /REFUSED: contracts\/AgentVault\.sol is not the reviewed file/.test(g1.err), 'A21 an unreviewed source: REFUSED, nothing written');
  const g2 = casser('perime', src, (f) => { const n = new Date(); fs.utimesSync(f, n, new Date(n.getTime() + 3600e3)); });
  t(!g2.ok && !g2.ecrit && /older than a contracts\/\*\.sol \(stale artifact\)/.test(g2.err), 'A22 a source newer than the artifacts: REFUSED (stale artifact)');
  const g3 = casser('meta', art, (f) => { const a = JSON.parse(fs.readFileSync(f, 'utf8')); a.metadata.sources['contracts/AgentVaultFactory.sol'].keccak256 = '0x' + '11'.repeat(32); fs.writeFileSync(f, JSON.stringify(a)); });
  t(!g3.ok && !g3.ecrit && /was not built from the file on disk/.test(g3.err), 'A23 an artifact built from another source (metadata keccak): REFUSED');
  const g4 = casser('admis', path.join(COPIE, 'deploy/admitted.json'), (f) => fs.appendFileSync(f, ' '));
  t(!g4.ok && !g4.ecrit && /admitted\.json keccak/.test(g4.err), 'A24 a changed admitted set: REFUSED');
  const g5 = casser('code', art, (f) => { const a = JSON.parse(fs.readFileSync(f, 'utf8')); a.bytecode.object = a.bytecode.object.slice(0, -2) + (a.bytecode.object.endsWith('00') ? '01' : '00'); fs.writeFileSync(f, JSON.stringify(a)); });
  t(!g5.ok && !g5.ecrit && /differs from forge's dry-run input|differs from scripts\/deploy-input/.test(g5.err), 'A25 a hand-edited creation code in out/: REFUSED by the dry-run reference');
  /* ROUND 7: the record of the dry run and the review must be the round-7 ones */
  const g6 = casser('ref5', path.join(COPIE, 'scratch/review7-followup/verify-input-vs-dryrun-r7.txt'), (f) => fs.copyFileSync(path.join(COPIE, 'scratch/round5/verify-input-vs-dryrun.txt'), f));
  t(!g6.ok && !g6.ecrit && /the rebuilt input keccak 0x4bedb265[0-9a-f]+ != 0xebd82f56/.test(g6.err), 'A25b the ROUND-5 dry-run record put in place of the round-7 one: REFUSED (the round-7 input is not the round-5 one)');
  const g7 = casser('revue', path.join(COPIE, 'REVIEW7.md'), (f) => fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('9660156cf22cdabf31d4d320aa5b3ed0983984581441587ad836a484e2e02a8a', '357c779b5fa2c47bd8e420375b047a0fbc3e2175509f7b8e338811ac25e03347')));
  t(!g7.ok && !g7.ecrit && /REVIEW7\.md does not list contracts\/AgentVault\.sol/.test(g7.err), 'A25c a review that lists another AgentVault.sol (the round-5 sha256): REFUSED');
  const g8 = casser('pin', path.join(COPIE, 'deploy/reviewed-sources.json'), (f) => fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('reviewed in REVIEW7.md', 'NOT reviewed')));
  t(!g8.ok && !g8.ecrit && /deploy\/reviewed-sources\.json sha256 [0-9a-f]{64} != pinned 69ccbc23/.test(g8.err), 'A25d deploy/reviewed-sources.json with another status text (its sha256 differs from both pins): REFUSED');
  const g9 = casser('diffusion', path.join(COPIE, 'scratch/review7-followup/deploy-dry-run-r7.txt'), (f) => fs.appendFileSync(f, '\nONCHAIN EXECUTION COMPLETE & SUCCESSFUL.\n'));
  t(!g9.ok && !g9.ecrit && /is not a simulation that ran successfully/.test(g9.err), 'A25e a dry-run record that carries a broadcast\'s line: REFUSED');
  {
    const K = D.keeperExistant, BV = (await import(abs('tblock-buyback-vault-deploiement.js'))).BUYBACK_VAULT_DEPLOIEMENT;
    t(K && K.getter === 'KEEPER()' && aLigne(K.source).includes("adresse: '" + K.contrat + "'") && BV.adresse === K.contrat && BV.pret === true && /^0x[0-9a-fA-F]{40}$/.test(BV.parametres.keeper)
      && /creerKeeperLpLock\(\{ cle: process\.env\.BUYBACK_KEEPER_KEY \|\| null,[^\n]*\n\s*keeperAttendu: BUYBACK_VAULT_DEPLOIEMENT\.parametres && BUYBACK_VAULT_DEPLOIEMENT\.parametres\.keeper,/.test(lire('serveur-web.js'))
      && lire('buyback-keeper.js').includes("appel(c, 'KEEPER()')") && !JSON.stringify(D).includes(BV.parametres.keeper.toLowerCase().slice(2)),
      'A27 the keeper prefill source: KEEPER() of ' + K.contrat + ' re-read at ' + K.source + ', the contract the LP lock keeper runs as; the keeper address itself is NOT in the record');
  }
  t(D.chaine === 8453 && D.contrat === 'AgentVaultFactory' && D.adresse === null && D.bloc === null && Object.isFrozen(D) && Object.isFrozen(D.paires) && D.octetsCode + 34 * 32 <= 49152, 'A26 Base, AgentVaultFactory, not deployed, frozen, creation under EIP-3860');
}

/* ── B. the pure module ── */
const ACCT = '0x' + 'de'.repeat(20), KEEP = '0x' + '4b'.repeat(20), AUTRE = '0x' + '77'.repeat(20), NONCE = 5n;
/* the keeper already running, as /sante lpLockKeeper.adresse read it on 2026-11-22 (eth_getCode 0x then); the fake chain answers it, no network */
const LIVE = '0x1f0eb43b99272e78de0077ff0e38787d6c2bd23c';
const NEUF = DI.createAddress(ACCT, NONCE);
const USDC = D.usdc.valeur, CLF = D.clFactory.valeur;
const w64 = (x) => (BigInt(x) < 0n ? (1n << 256n) + BigInt(x) : BigInt(x)).toString(16).padStart(64, '0');
const aw = (a) => '0x' + String(a).toLowerCase().slice(2).padStart(64, '0');
const ENC = (k) => DI.factoryDeployInput(fac, { usdc: adm.usdc, clFactory: adm.clFactory, keeper: k, stockCodehash: kHex('0xef'), stocks: adm.stocks, pools: adm.pools, spacings: adm.tickSpacings });
const S = (s) => selecteur(s);
/* the runtime a factory at `usine` built with `keeper` holds: the artifact with each immutable written (computed here) */
function rempli(keeper, usine, x = {}) {
  const v = { USDC: aw(USDC).slice(2), CL_FACTORY: aw(CLF).slice(2), KEEPER: aw(keeper).slice(2), STOCK_CODEHASH: kHex('0xef').slice(2), INIT_CODE_HASH: kHex(VINIT).slice(2), VAULT_CODE: aw(DI.createAddress(usine, 1n)).slice(2), ...x };
  let h = RUNTIME.slice(2);
  for (const [n, s, l] of D.immutables) h = h.slice(0, 2 * s) + v[n] + h.slice(2 * (s + l));
  return '0x' + h;
}
const keeperDe = (data) => '0x' + String(data).slice(2 + D.code.length - 2 + 128 + 24, 2 + D.code.length - 2 + 192);
/* a fake chain: answers by method / (to, selector); `x` overrides */
function chaine(x = {}) {
  const pools = Object.fromEntries(D.paires.map((p) => [p.pool, { token0: aw(USDC), token1: aw(p.stock), ts: '0x' + w64(p.tickSpacing) }]));
  const c = { chaine: '0x2105', codes: { [USDC]: '0x6001', [CLF]: '0x6002', ...Object.fromEntries(D.paires.flatMap((p) => [[p.pool, '0x6003'], [p.stock, '0xef']])) },
    pools, getPool: Object.fromEntries(D.paires.map((p) => [p.stock, aw(p.pool)])), nonce: '0x' + NONCE.toString(16), gasPrice: '0x' + (6001138n).toString(16), estimate: '0x' + (8624352n).toString(16),
    simErreur: null, simX: {}, estErreur: null, usine: null, existant: null, ...x };
  c.rpc = async (method, params) => {
    if (method === 'eth_chainId') return c.chaine;
    if (method === 'eth_getCode') { const a = String(params[0]).toLowerCase(); if (a in c.codes) return c.codes[a]; if (c.usine && a === c.usine.adresse) return c.usine.code; if (c.usine && a === DI.createAddress(c.usine.adresse, 1n)) return c.usine.blob; return '0x'; }
    if (method === 'eth_getBalance') return '0x' + (3n * 10n ** 15n).toString(16);
    if (method === 'eth_getTransactionCount') return c.nonce;
    if (method === 'eth_gasPrice') return c.gasPrice;
    if (method === 'eth_estimateGas') { if (c.estErreur) throw new Error(c.estErreur); return c.estimate; }
    if (method === 'eth_call') {
      const { to, data, from } = params[0];
      if (!to) { if (c.simErreur) throw new Error(c.simErreur); return rempli(keeperDe(data), DI.createAddress(from, BigInt(c.nonce)), c.simX); }
      const a = String(to).toLowerCase(), s = data.slice(0, 10);
      if (c.pools[a]) { const p = c.pools[a]; if (s === S('token0()')) return p.token0; if (s === S('token1()')) return p.token1; if (s === S('tickSpacing()')) return p.ts; }
      if (a === CLF && s === S('getPool(address,address,int24)')) { const st = '0x' + data.slice(10 + 64 + 24, 10 + 128); return c.getPool[st] || aw('0x' + '0'.repeat(40)); }
      if (c.usine && a === c.usine.adresse && data in c.usine.lu) return c.usine.lu[data];
      if (a === D.keeperExistant.contrat && s === S('KEEPER()') && c.existant) return c.existant.startsWith('0x') && c.existant.length === 66 ? c.existant : aw(c.existant);
      throw new Error('execution reverted');
    }
    throw new Error('unexpected ' + method);
  };
  return c;
}
/* what a factory at NEUF built with `k` answers (x overrides by signature) */
function lectures(k, x = {}) {
  const L = { 'USDC()': aw(USDC), 'CL_FACTORY()': aw(CLF), 'KEEPER()': aw(k), 'STOCK_CODEHASH()': kHex('0xef'), 'INIT_CODE_HASH()': kHex(VINIT), 'VAULT_CODE()': aw(DI.createAddress(NEUF, 1n)), 'pairCount()': '0x' + w64(8), ...x };
  const out = Object.fromEntries(Object.entries(L).filter(([s]) => !s.startsWith('pairAt')).map(([s, v]) => [S(s), v]));
  D.paires.forEach((p, i) => { out[S('pairAt(uint256)') + w64(i)] = x['pairAt(' + i + ')'] || '0x' + aw(p.stock).slice(2) + aw(p.pool).slice(2) + w64(p.tickSpacing); });
  return out;
}

let nCopies = 0;
async function chargerModule(src) {
  const f = path.join(DOSSIER, 'agent-vault-deployer-' + (nCopies += 1) + '.mjs');
  fs.writeFileSync(f, src.split("from './keccak.js'").join("from '" + abs('keccak.js') + "'"));
  return import(pathToFileURL(f).href);
}
async function scenariosB(src) {
  const Q = {};
  const q = (c, m) => { Q[m] = !!c; };
  try {
    const M = await chargerModule(src);
    q(M.creationAvec(D, KEEP) === ENC(KEEP) && M.creationAvec(D, AUTRE) === ENC(AUTRE) && M.creationAvec(D, KEEP) !== M.creationAvec(D, AUTRE), 'B1 creationAvec = deploy-input.mjs factoryDeployInput for two other keepers');
    q(M.keeperDeLInput(D, ENC(KEEP)) === KEEP && M.keeperDeLInput(D, '0x1234') === null, 'B2 keeperDeLInput reads the keeper word of a creation input');
    q([0n, 1n, 5n, 127n, 128n, 255n, 256n, 70000n].every((n) => M.createAddress(ACCT, n) === DI.createAddress(ACCT, n)), 'B3 createAddress = deploy-input.mjs createAddress (nonces 0..70000)');
    const ck = (s, o = {}) => M.controleKeeper(D, s, o);
    const cs = M.checksum(KEEP), casse = cs.replace(/[a-f]/, (c) => c.toUpperCase()) === cs ? cs.replace(/[A-F]/, (c) => c.toLowerCase()) : cs.replace(/[a-f]/, (c) => c.toUpperCase());
    q(M.checksum('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed') === '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed', 'B4 EIP-55 checksum of the EIP-55 example');
    q(ck(KEEP).ok && ck(cs).ok && ck(KEEP.toUpperCase().replace('0X', '0x')).ok && !ck(casse).ok && /checksum/.test(ck(casse).pourquoi.join()), 'B5 keeper: lowercase / checksummed / uppercase accepted; a wrong checksum refused');
    q(!ck('0x1234').ok && !ck('').ok && !ck('0x' + 'g'.repeat(40)).ok && !ck('0x' + '0'.repeat(40)).ok, 'B6 keeper: short, empty, non-hex, zero refused');
    q(!ck(ACCT, { compte: ACCT }).ok && /separate gas-only key/.test(ck(ACCT.toUpperCase().replace('0X', '0x'), { compte: ACCT }).pourquoi.join()), 'B7 keeper = the connected wallet (any case): refused');
    q([USDC, CLF, D.paires[0].stock, D.paires[7].pool].every((a) => !ck(a).ok), 'B8 keeper = USDC, the CL factory, a stock, a pool: refused');
    const av = async (x, o = { from: ACCT, keeper: KEEP }) => M.controlesAvant(D, chaine(x).rpc, o);
    const bon = await av();
    const NB = 1 + 2 + 8 * 5 + 2 + 2;
    q(bon.ok && bon.lignes.length === NB && bon.lignes.every((l) => l.ok) && bon.gaz && bon.gaz.estime === 8624352n && bon.gaz.coutWei === 8624352n * 6001138n && bon.keeperSolde === 3n * 10n ** 15n, 'B9 controlesAvant: all good -> ' + NB + ' lines OK, gas 8624352 x 6001138 wei, keeper balance read');
    const k = (r, mot) => !r.ok && r.lignes.some((l) => !l.ok && l.quoi.includes(mot));
    const hb = await av({ chaine: '0x1' });
    q(k(hb, 'Network') && hb.lignes.length === 2, 'B10 wrong chain: KO, the other reads are not run');
    q(k(await av({ codes: { ...chaine().codes, [USDC]: '0x' } }), 'USDC has code') && k(await av({ codes: { ...chaine().codes, [CLF]: '0x' } }), 'CL factory has code'), 'B11 no code at USDC / at the CL factory: KO');
    const p3 = D.paires[3];
    q(k(await av({ codes: { ...chaine().codes, [p3.pool]: '0x' } }), p3.symbole + ' pool has code'), 'B12 no code at a pool: KO');
    q(k(await av({ pools: { ...chaine().pools, [p3.pool]: { ...chaine().pools[p3.pool], token1: aw(D.paires[4].stock) } } }), 'trades USDC against'), 'B13 a pool trading another stock: KO');
    q(k(await av({ pools: { ...chaine().pools, [p3.pool]: { ...chaine().pools[p3.pool], ts: '0x' + w64(100) } } }), 'tick spacing'), 'B14 a pool with another tick spacing: KO');
    q(k(await av({ getPool: { ...chaine().getPool, [p3.stock]: aw(AUTRE) } }), "CL factory's own pool"), 'B15 getPool names another pool: KO');
    q(k(await av({ codes: { ...chaine().codes, [p3.stock]: '0x6000' } }), '0xef marker'), 'B16 a stock whose code is not 0xef: KO');
    q(k(await av({}, { from: ACCT, keeper: null }), 'Keeper address'), 'B17 no keeper: KO');
    q(k(await av({}, { from: ACCT, keeper: ACCT }), 'separate address'), 'B18 keeper = the wallet: KO');
    q(k(await av({ codes: { ...chaine().codes, [KEEP]: '0xef0100' + 'aa'.repeat(20) } }), 'no code'), 'B19 keeper with code (a contract or a delegated account): KO');
    q(k(await av({ simErreur: 'execution reverted: BadParams()' }), 'Simulated') && k(await av({ simX: { KEEPER: aw(AUTRE).slice(2) } }), 'Simulated') && k(await av({ simX: { USDC: aw(AUTRE).slice(2) } }), 'Simulated'), 'B20 simulation reverts, or its KEEPER / USDC word differs: KO');
    q(k(await av({ estErreur: 'gas required exceeds allowance' }), 'Gas estimate'), 'B21 gas not estimated: KO');
    q((await av({}, { keeper: KEEP })).lignes.length === NB - 2, 'B22 without a connected wallet: no simulation and gas lines');
    /* the read-back */
    const recu = { status: '0x1', contractAddress: NEUF, blockNumber: '0x39e0000' };
    const txOk = { from: ACCT, to: null, input: ENC(KEEP), nonce: '0x' + NONCE.toString(16) };
    const lus = (x = {}) => { const l = lectures(KEEP, x); return Object.fromEntries(M.LECTURES.map(([s, d]) => [s, l[d]])); };
    const prs = (x = {}) => { const l = lectures(KEEP, x); return D.paires.map((_, i) => l[M.lecturePaire(i)]); };
    const BLOB = '0x00' + VINIT.slice(2);
    const rel = (o = {}) => M.verifierRelecture(D, { recu, tx: txOk, code: rempli(KEEP, NEUF), lu: lus(), paires: prs(), codeVault: BLOB, keeper: KEEP, compte: ACCT, ...o });
    const rb = rel();
    q(rb.bon && rb.lignes.length === 8 + 7 + 8 + 1, 'B23 verifierRelecture: everything as signed -> 24 lines OK');
    q(!rel({ recu: { ...recu, status: '0x0' } }).bon && !rel({ tx: { ...txOk, from: AUTRE } }).bon && !rel({ tx: { ...txOk, to: NEUF } }).bon && !rel({ tx: { ...txOk, input: ENC(AUTRE) } }).bon && !rel({ tx: null }).bon && !rel({ tx: { ...txOk, nonce: '0x6' } }).bon, 'B24 status 0, another signer, a recipient, other data, no transaction, another nonce: KO');
    { const N2 = DI.createAddress(AUTRE, NONCE); const l2 = lectures(KEEP, { 'VAULT_CODE()': aw(DI.createAddress(N2, 1n)) });
      const r2 = (compte) => M.verifierRelecture(D, { recu: { ...recu, contractAddress: N2 }, tx: { ...txOk, from: AUTRE }, code: rempli(KEEP, N2), lu: Object.fromEntries(M.LECTURES.map(([s, d]) => [s, l2[d]])), paires: prs(), codeVault: BLOB, keeper: KEEP, compte });
      q(r2(AUTRE).bon && !r2(ACCT).bon && r2(ACCT).lignes.filter((l) => !l.ok).length === 1, 'B24b a deploy consistent in itself but signed by another wallet: exactly the signer line KO'); }
    q(!rel({ code: rempli(KEEP, NEUF, { KEEPER: aw(AUTRE).slice(2) }) }).bon && !rel({ code: rempli(KEEP, NEUF, { VAULT_CODE: aw(AUTRE).slice(2) }) }).bon && !rel({ code: '0x' }).bon && !rel({ code: rempli(KEEP, NEUF).slice(0, 300) + 'ff' + rempli(KEEP, NEUF).slice(302) }).bon, 'B25 runtime: a KEEPER / VAULT_CODE word differs, no code, one changed byte: KO');
    for (const s of ['USDC()', 'CL_FACTORY()', 'KEEPER()', 'VAULT_CODE()']) q(!rel({ lu: lus({ [s]: aw(AUTRE) }) }).bon && !rel({ lu: lus({ [s]: null }) }).bon, 'B26 ' + s + ' differs or not read: KO');
    for (const s of ['STOCK_CODEHASH()', 'INIT_CODE_HASH()']) q(!rel({ lu: lus({ [s]: '0x' + '12'.repeat(32) }) }).bon, 'B27 ' + s + ' differs: KO');
    q(!rel({ lu: lus({ 'pairCount()': '0x' + w64(9) }) }).bon && !rel({ paires: prs({ 'pairAt(3)': '0x' + aw(D.paires[3].stock).slice(2) + aw(AUTRE).slice(2) + w64(10) }) }).bon && !rel({ paires: prs({ 'pairAt(5)': '0x' + aw(D.paires[5].stock).slice(2) + aw(D.paires[5].pool).slice(2) + w64(100) }) }).bon, 'B28 pairCount 9, a pair with another pool, another tick spacing: KO');
    q(!rel({ codeVault: '0x' + VINIT.slice(2) }).bon && !rel({ codeVault: BLOB.slice(0, -2) + '00' === BLOB ? BLOB.slice(0, -2) + '01' : BLOB.slice(0, -2) + '00' }).bon && !rel({ codeVault: null }).bon, 'B29 VAULT_CODE code without the 0x00 prefix, one byte changed, not read: KO');
    q(!rel({ keeper: ACCT, tx: { ...txOk, input: ENC(ACCT) }, code: rempli(ACCT, NEUF), lu: Object.fromEntries(M.LECTURES.map(([s, d]) => [s, lectures(ACCT)[d]])) }).bon, 'B30 a deploy whose keeper is the signing wallet: KO');
    const L = M.lignesDeploiement(NEUF.toUpperCase().replace('0X', '0x'), '0x39e0000', KEEP);
    q(L.join('\n') === "export const AGENT_VAULT_FACTORY = '" + NEUF + "';\nexport const AGENT_VAULT_FACTORY_BLOCK = 60686336;\nexport const AGENT_VAULT_KEEPER = '" + KEEP + "';", 'B31 lignesDeploiement: lowercase addresses, decimal block');
    const sk = lire('agent-vault-deploiement.js');
    const f = path.join(DOSSIER, 'agent-vault-deploiement-' + nCopies + '.mjs');
    /* whatever the record holds (null before the deploy, the receipt's values after), each line must be found exactly once */
    const rx = [/^export const AGENT_VAULT_FACTORY = [^;]*;$/m, /^export const AGENT_VAULT_FACTORY_BLOCK = [^;]*;$/m, /^export const AGENT_VAULT_KEEPER = [^;]*;$/m];
    if (!rx.every((r) => (sk.match(new RegExp(r.source, 'gm')) || []).length === 1)) throw new Error('B32: a switch line of agent-vault-deploiement.js is not found exactly once');
    fs.writeFileSync(f, rx.reduce((s, r, i) => s.replace(r, () => L[i]), sk));
    const AD = await import(pathToFileURL(f).href);
    q(AD.AGENT_VAULT_FACTORY === NEUF && AD.AGENT_VAULT_FACTORY_BLOCK === 60686336 && AD.AGENT_VAULT_KEEPER === KEEP && AD.AGENT_VAULT_STOCKS.length === 8, 'B32 the three lines, put in a COPY of agent-vault-deploiement.js: the module answers them');
    q(await M.lireKeeperExistant(D, chaine({ existant: LIVE }).rpc) === LIVE && await M.lireKeeperExistant(D, chaine().rpc) === null
      && await M.lireKeeperExistant(D, chaine({ existant: '0x' + '0'.repeat(64) }).rpc) === null && await M.lireKeeperExistant(D, chaine({ existant: '0x' + 'ff'.repeat(32) }).rpc) === null
      && await M.lireKeeperExistant({ ...D, keeperExistant: null }, chaine({ existant: LIVE }).rpc) === null, 'B35 lireKeeperExistant: reads KEEPER() of the recorded contract; revert, zero, a non-address word, no source -> null');
    q(M.commandeVerification(NEUF, KEEP, '0x' + 'ab'.repeat(32)) === 'node scripts/check-deploy.mjs ' + NEUF + ' --keeper ' + KEEP + ' --deploy-tx 0x' + 'ab'.repeat(32), 'B33 the check-deploy command, exact');
    const mi = fac.methodIdentifiers;
    q(M.LECTURES.length === 7 && M.LECTURES.every(([s, d]) => '0x' + mi[s] === d) && M.lecturePaire(0).slice(0, 10) === '0x' + mi['pairAt(uint256)'], 'B34 the read-back selectors = the compiled factory ABI');
  } catch (e) { Q['B (exception) ' + String(e && e.stack).slice(0, 200)] = false; }
  return Q;
}

/* ── C. the page, executed ── */
function dom() {
  const els = new Map();
  const el = (sel) => {
    if (!els.has(sel)) {
      const x = { sel, textContent: '', innerHTML: '', hidden: false, disabled: false, className: '', value: '', l: {},
        addEventListener(ty, f) { (this.l[ty] = this.l[ty] || []).push(f); },
        async clic() { if (this.disabled || this.hidden) return false; await Promise.all((this.l.click || []).map((f) => f({ target: this }))); return true; } };
      els.set(sel, x);
    }
    return els.get(sel);
  };
  return { els, document: { querySelector: el } };
}
function etatInitial(page, Dm) {
  for (const m of page.matchAll(/<(?:button|dl|div|p|input)[^>]*id="(\w+)"[^>]*>/g)) { const e = Dm.document.querySelector('#' + m[1]); e.hidden = /\shidden[\s>]/.test(m[0]); e.disabled = /\sdisabled[\s>]/.test(m[0]); }
}
function wallet(x = {}) {
  const c = chaine(x.chaine || {});
  const w = { envois: [], polls: 0, recuApres: 0, statut: '0x1', refuse: null, luX: {}, ...x, c };
  w.ethereum = {
    on() {},
    async request({ method, params }) {
      if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [ACCT];
      if (method === 'wallet_switchEthereumChain') return null;
      if (method === 'eth_sendTransaction') {
        if (w.refuse) { const e = new Error('User rejected'); e.code = w.refuse; throw e; }
        w.envois.push(params[0]);
        const k = keeperDe(params[0].data);
        c.usine = { adresse: NEUF, code: rempli(k, NEUF), blob: '0x00' + VINIT.slice(2), lu: lectures(k, w.luX) };
        return '0x' + String(w.envois.length).padStart(2, '0').repeat(32);
      }
      if (method === 'eth_getTransactionReceipt') { w.polls += 1; return w.polls > w.recuApres ? { status: w.statut, contractAddress: w.statut === '0x1' ? NEUF : null, blockNumber: '0x39e0000', transactionHash: params[0] } : null; }
      if (method === 'eth_getTransactionByHash') { const e = w.envois[w.envois.length - 1]; return e ? { from: e.from, to: e.to || null, input: e.data, hash: params[0], nonce: '0x' + NONCE.toString(16) } : null; }
      return c.rpc(method, params);
    },
  };
  return w;
}
const temporaires = [];
let kp = 0;
async function monter(page, w, store) {
  const script = (page.match(/<script type="module">([\s\S]*?)<\/script>/) || ['', ''])[1];
  const s = script.replace(/creerEnvoiCreation\(\{/g, 'creerEnvoiCreation({ pasMs: 0, essais: 3, ');
  const f = path.join(ICI, '.tmp-agent-vault-' + process.pid + '-' + (kp += 1) + '.mjs');
  fs.writeFileSync(f, s); temporaires.push(f);
  const Dm = dom(); etatInitial(page, Dm);
  globalThis.document = Dm.document;
  globalThis.window = { ethereum: w.ethereum, localStorage: store, addEventListener() {} };
  await import(pathToFileURL(f).href);
  for (let i = 0; i < 100 && !/ok|ko/.test(Dm.document.querySelector('#dVerif').className); i++) await pause(2);
  return Dm;
}
const magasin = () => { const m = new Map(); return { getItem: (x) => (m.has(x) ? m.get(x) : null), setItem: (x, v) => { m.set(x, String(v)); }, removeItem: (x) => { m.delete(x); } }; };
const LEAK = /a6cf99|0xa6cf|f0f5d4|0x37eb|128580a/i;
async function scenariosC(page) {
  const Q = {};
  const q = (c, m) => { Q[m] = !!c; };
  const $ = (Dm, s) => Dm.document.querySelector(s);
  const etat = (Dm) => $(Dm, '#dEtat').textContent;
  const fuite = (Dm) => [...Dm.els.values()].some((e) => LEAK.test(e.textContent) || LEAK.test(e.innerHTML));
  const oks = (Dm, s) => ($(Dm, s).innerHTML.match(/class="ln ok"/g) || []).length;
  const keeper = async (Dm, v) => { $(Dm, '#iKeeper').value = v; await $(Dm, '#bKeeper').clic(); };
  const LIGNES = "export const AGENT_VAULT_FACTORY = '" + NEUF + "';\nexport const AGENT_VAULT_FACTORY_BLOCK = 60686336;\nexport const AGENT_VAULT_KEEPER = '" + KEEP + "';";
  const CMD = 'node scripts/check-deploy.mjs ' + NEUF + ' --keeper ' + KEEP + ' --deploy-tx 0x' + '01'.repeat(32);
  try {
    {
      const w = wallet(); const Dm = await monter(page, w, magasin());
      const P = $(Dm, '#dParams').innerHTML, RV = $(Dm, '#dRevue').innerHTML;
      q($(Dm, '#dVerif').className.includes('ok') && $(Dm, '#bDeployer').disabled === true, 'C1 fingerprint OK in the page; Deploy off before a wallet is connected');
      q(P.includes(USDC) && P.includes(CLF) && D.paires.every((p) => P.includes(p.stock) && P.includes(p.pool) && P.includes(p.source)) && P.includes(D.sha256Code) && P.includes(D.keccakCode) && P.includes('8,667,226') && !P.includes('8,624,352'), 'C2 the page shows USDC, the CL factory, the 8 pairs with their sources, both code hashes, the dry-run gas');
      q(/ready for the owner\\?'s deploy decision, with conditions\./.test(RV) && !/with one condition/.test(RV) && /must match these files before anyone can reach a vault/.test(RV) && RV.includes('handled by documentation') &&RV.includes(D.phrases.perte.texte) && RV.includes(D.phrases.redemarrage.texte.replace(/%/g, '%')) && RV.includes(D.phrases.depot.texte), 'C3 the review verdict, its condition (Deposit only) and the loss-bound sentences are shown');
      await $(Dm, '#bConnecter').clic();
      q(/class="ln ko"[^]*Keeper address/.test($(Dm, '#dAvant').innerHTML) && $(Dm, '#bDeployer').disabled === true, 'C4 connected, no keeper yet: the keeper line is KO, Deploy off');
      await keeper(Dm, ACCT);
      q(/separate gas-only key/.test($(Dm, '#dKeeper').textContent) && $(Dm, '#dEncode').hidden === true && $(Dm, '#bDeployer').disabled === true, 'C5 keeper = the connected wallet: refused, nothing encoded, Deploy off');
      await keeper(Dm, M_checksumCasse);
      q(/checksum/.test($(Dm, '#dKeeper').textContent) && $(Dm, '#bDeployer').disabled === true, 'C6 keeper with a wrong checksum: refused, Deploy off');
      await keeper(Dm, KEEP);
      const mots = $(Dm, '#rArgs').textContent.split('\n').map((l) => l.slice(4)).join('');
      q($(Dm, '#dEncode').hidden === false && '0x' + D.code.slice(2) + mots === ENC(KEEP) && $(Dm, '#rInput').innerHTML.includes(kHex(ENC(KEEP))), 'C7 good keeper: the encoded arguments and the keccak of the data to sign are shown, equal to deploy-input.mjs');
      const NB = 1 + 2 + 8 * 5 + 2 + 2;
      q(oks(Dm, '#dAvant') === NB && $(Dm, '#bDeployer').disabled === false && /Gas is high/.test($(Dm, '#dGaz').textContent) && $(Dm, '#dGaz').textContent.includes('about 0.000051 ETH') && $(Dm, '#dGaz').textContent.includes('8,624,352 gas') && $(Dm, '#dGaz').hidden === false, 'C8 every check OK (' + NB + '), the gas warning with gas x price in ETH, Deploy on');
      await $(Dm, '#bDeployer').clic();
      const e = w.envois[0] || {};
      q(w.envois.length === 1 && e.from === ACCT && e.data === ENC(KEEP) && !('to' in e) && !('value' in e) && Object.keys(e).sort().join() === 'data,from', 'C9 ONE send: exactly { from: the connected wallet, data: code ++ arguments }, no `to`, no value');
      q($(Dm, '#rAdr').textContent === NEUF && $(Dm, '#rBloc').textContent === '60686336' && oks(Dm, '#rLu') === 24 && !/class="ln ko"/.test($(Dm, '#rLu').innerHTML), 'C10 after the receipt: factory and block from the receipt, 24 read-back lines OK');
      q($(Dm, '#dApp').hidden === false && $(Dm, '#rApp').textContent === LIGNES && $(Dm, '#rCmd').textContent === CMD, 'C11 the three lines for agent-vault-deploiement.js and the check-deploy command, exactly');
      q($(Dm, '#bDeployer').disabled === true && /every value reads back as signed/.test(etat(Dm)) && $(Dm, '#iKeeper').disabled === true, 'C12 deployed: Deploy off, the keeper locked, the page says so');
      await $(Dm, '#bDeployer').clic(); await keeper(Dm, AUTRE); await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1, 'C13 Deploy pressed again, even after typing another keeper: still ONE send');
      q(!fuite(Dm), 'C14 no fee address is ever rendered');
    }
    {
      const w = wallet(); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic(); await keeper(Dm, KEEP);
      await Promise.all([$(Dm, '#bDeployer').clic(), $(Dm, '#bDeployer').clic()]);
      q(w.envois.length === 1, 'C15 two quick presses: ONE send');
    }
    {
      const w = wallet({ chaine: { codes: { ...chaine().codes, [KEEP]: '0x6080' } } }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic(); await keeper(Dm, KEEP);
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && $(Dm, '#bDeployer').disabled === true && /class="ln ko"[^>]*>KO · Keeper address has no code/.test($(Dm, '#dAvant').innerHTML), 'C16 keeper with code: the KO line shown, Deploy off, nothing sent');
    }
    {
      const w = wallet({ chaine: { chaine: '0x1' } }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic(); await keeper(Dm, KEEP);
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && $(Dm, '#bDeployer').disabled === true && /Network is Base/.test($(Dm, '#dAvant').innerHTML), 'C17 wallet on another chain: Deploy off, nothing sent');
    }
    {
      const w = wallet(); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic(); await keeper(Dm, KEEP);
      w.c.pools = { ...w.c.pools, [D.paires[2].pool]: { ...w.c.pools[D.paires[2].pool], ts: '0x' + w64(1) } }; /* a pool changes between the checks and the press */
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && /Nothing was sent/.test(etat(Dm)) && $(Dm, '#bDeployer').disabled === true, 'C18 a check fails right before the wallet opens: nothing sent');
    }
    const st = magasin();
    {
      const w = wallet({ recuApres: 1e9 }); const Dm = await monter(page, w, st); await $(Dm, '#bConnecter').clic(); await keeper(Dm, KEEP);
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && $(Dm, '#bDeployer').disabled === true && $(Dm, '#bRevoir').hidden === false && $(Dm, '#rTx').textContent === '0x' + '01'.repeat(32) && $(Dm, '#iKeeper').disabled === true, 'C19 late receipt: ONE send, the hash kept and shown, Deploy off, keeper locked, Check again offered');
      await keeper(Dm, AUTRE); await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && $(Dm, '#bKeeper').disabled === true && $(Dm, '#iKeeper').disabled === true, 'C20 while unconfirmed: the keeper cannot be changed (input and button off), nothing sent');
      await Promise.all($(Dm, '#bKeeper').l.click.map((f) => f({}))); await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && /cannot change/.test($(Dm, '#dKeeper').textContent), 'C20b the keeper handler itself refuses a change after a send (even if the button were on)');
      const D2 = await monter(page, w, st); await $(D2, '#bConnecter').clic(); await keeper(D2, AUTRE); await $(D2, '#bDeployer').clic();
      q(w.envois.length === 1 && $(D2, '#bDeployer').disabled === true && $(D2, '#bRevoir').hidden === false && $(D2, '#rTx').textContent === '0x' + '01'.repeat(32) && $(D2, '#iKeeper').disabled === true, 'C21 page reloaded after a send (same browser): Deploy off, keeper locked, the hash shown, nothing sent');
      w.recuApres = 0;
      await $(D2, '#bRevoir').clic();
      q(w.envois.length === 1 && /every value reads back as signed/.test(etat(D2)) && $(D2, '#rApp').textContent === LIGNES && $(D2, '#rCmd').textContent === CMD, 'C22 Check again after the reload: the keeper is taken from the signed data, the three lines and the command, still ONE send');
    }
    {
      const w = wallet({ refuse: 4001 }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic(); await keeper(Dm, KEEP);
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && /declined/.test(etat(Dm)) && $(Dm, '#bDeployer').disabled === false, 'C23 declined in the wallet: nothing sent, Deploy on again');
    }
    for (const [nom, luX] of [['KEEPER()', { 'KEEPER()': aw(AUTRE) }], ['pairCount()', { 'pairCount()': '0x' + w64(9) }], ['pairAt(6)', { 'pairAt(6)': '0x' + aw(D.paires[6].stock).slice(2) + aw(AUTRE).slice(2) + w64(10) }]]) {
      const w = wallet({ luX }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic(); await keeper(Dm, KEEP);
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && /Do not switch the app/.test(etat(Dm)) && $(Dm, '#dApp').hidden === true && $(Dm, '#rApp').textContent === '' && /class="ln ko"/.test($(Dm, '#rLu').innerHTML), 'C24 ' + nom + ' reads back wrong: KO shown, no lines, no command');
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1, 'C25 after a bad read-back (' + nom + '): no second send');
    }
    {
      const w = wallet({ statut: '0x0' }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic(); await keeper(Dm, KEEP);
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && /no factory was created/.test(etat(Dm)) && $(Dm, '#dApp').hidden === true, 'C26 receipt status 0: no factory created, no lines');
    }
    /* the prefill (owner decision 2026-11-22): the keeper already running, READ on chain */
    {
      const w = wallet({ chaine: { existant: LIVE } }); const Dm = await monter(page, w, magasin());
      q($(Dm, '#iKeeper').value === '' && $(Dm, '#dPrefill').hidden === true, 'P1 before a wallet is connected: no prefill');
      await $(Dm, '#bConnecter').clic();
      q($(Dm, '#iKeeper').value === LIVE && $(Dm, '#dPrefill').hidden === false && /Prefilled from the LP lock keeper \(already running\)/.test($(Dm, '#dPrefill').textContent) && $(Dm, '#iKeeper').disabled === false
        && $(Dm, '#rInput').innerHTML.includes(kHex(ENC(LIVE))) && $(Dm, '#bDeployer').disabled === false, 'P2 connected: the keeper read on chain is prefilled, said so, still editable, checked, its input keccak shown, Deploy on');
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && w.envois[0].data === ENC(LIVE) && $(Dm, '#rApp').textContent.includes("export const AGENT_VAULT_KEEPER = '" + LIVE + "';") && $(Dm, '#rCmd').textContent.includes('--keeper ' + LIVE), 'P3 deploy with the prefilled keeper: ONE send with it, the lines and the command name it');
    }
    {
      const w = wallet({ chaine: { existant: LIVE } }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      await keeper(Dm, KEEP);
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 1 && w.envois[0].data === ENC(KEEP), 'P4 the prefilled keeper edited to another address: the typed one is used');
    }
    {
      const w = wallet({ chaine: { existant: ACCT } }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && $(Dm, '#iKeeper').value === ACCT && /separate gas-only key/.test($(Dm, '#dKeeper').textContent) && $(Dm, '#bDeployer').disabled === true, 'P5 the keeper read on chain is the connected wallet: prefilled but refused, nothing sent');
    }
    {
      const w = wallet({ chaine: { existant: LIVE, codes: { ...chaine().codes, [LIVE]: '0xef0100' + 'aa'.repeat(20) } } }); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      await $(Dm, '#bDeployer').clic();
      q(w.envois.length === 0 && /KO · Keeper address has no code/.test($(Dm, '#dAvant').innerHTML) && $(Dm, '#bDeployer').disabled === true, 'P6 the keeper read on chain has code: KO, nothing sent');
    }
    {
      const w = wallet(); const Dm = await monter(page, w, magasin()); await $(Dm, '#bConnecter').clic();
      q($(Dm, '#iKeeper').value === '' && $(Dm, '#dPrefill').hidden === true && $(Dm, '#bDeployer').disabled === true, 'P7 KEEPER() not readable: no prefill, the input stays empty');
    }
    {
      const w = wallet({ chaine: { existant: LIVE } }); const Dm = await monter(page, w, magasin());
      $(Dm, '#iKeeper').value = KEEP; await $(Dm, '#bConnecter').clic();
      q($(Dm, '#iKeeper').value === KEEP && $(Dm, '#dPrefill').hidden === true, 'P8 an address already typed is never overwritten by the prefill');
    }
    const script = (page.match(/<script type="module">([\s\S]*?)<\/script>/) || ['', ''])[1];
    const visible = page.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
    q(!/eth_sendTransaction/.test(script) && /import \{ creerEnvoiCreation, phraseEnvoi \} from '\.\/envoi-creation\.js';/.test(script) && (script.match(/creerEnvoiCreation\(\{ eth, chaineHex: CHAINE_HEX, creation, cle: CLE, stockage \}\)/g) || []).length === 3, 'C27 the page sends only through envoi-creation.js (no eth_sendTransaction of its own)');
    q(!/private|mnemonic|signTypedData|personal_sign|eth_sign\b|\.env\b/i.test(script) && !/\breal\b/i.test(page) && !/\bR[3-6]-\d/.test(visible + ' ' + script.replace(/\/\*[\s\S]*?\*\//g, '')) && /<meta name="robots" content="noindex">/.test(page) && /<html lang="en">/.test(page), 'C28 no key, no message signature, no "real", no review codes on screen, noindex, English');
    q(!/writeFile|agent-vault-deploiement\.js'/.test(script) && /AGENT_KEEPER_KEY/.test(visible) && /Keeper address \(the gas-only key's address\)/.test(visible) && /only call <code>trade\(\)<\/code> and <code>checkStop\(\)<\/code>/.test(visible) && /never withdraw/.test(visible), 'C29 the page never imports or writes agent-vault-deploiement.js; it explains the keeper (trade/checkStop only, never withdraw, env AGENT_KEEPER_KEY)');
  } catch (e) { Q['C (exception) ' + String(e && e.stack).slice(0, 300)] = false; }
  return Q;
}
let M_checksumCasse = null;

/* ── D. served ── */
{
  const srv = lire('serveur-web.js');
  const bloc = srv.match(/const SERVIS\s*=\s*\[([\s\S]*?)\];/);
  const servis = new Set(bloc ? [...bloc[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : []);
  const importsDe = (x) => [...x.matchAll(/(?:^|\s)import\s+(?:[^'";]*?from\s*)?['"](\.\/[^'"]+)['"]/g)].map((m) => m[1].slice(2));
  const vus = new Set(), manquants = [];
  const suivre = (f, depuis) => { if (!servis.has(f)) { manquants.push(f + ' (imported by ' + depuis + ')'); return; } if (vus.has(f)) return; vus.add(f); for (const i of importsDe(lire(f))) suivre(i, f); };
  suivre('deployer-agent-vault.html', 'witness');
  t(manquants.length === 0 && ['agent-vault-factory-deploiement.js', 'agent-vault-deployer.js', 'envoi-creation.js', 'keccak.js', 'frais-creation.js'].every((f) => vus.has(f)), 'D1 deployer-agent-vault.html and its ' + (vus.size - 1) + ' modules are served' + (manquants.length ? ' -- MISSING: ' + manquants.join(', ') : ''));
  const avant = manquants.length; suivre('no-such-module.js', 'witness');
  t(manquants.length === avant + 1, 'D2 witness: a module missing from the list IS reported');
  t(/'Disallow: \/deployer-agent-vault\.html'/.test(srv), 'D3 robots.txt: Disallow /deployer-agent-vault.html');
}

let n = 0, ko = 0;
const SRC = lire('agent-vault-deployer.js'), PAGE = lire('deployer-agent-vault.html');
try {
  { const M = await chargerModule(SRC); const cs = M.checksum(KEEP); M_checksumCasse = cs.replace(/[A-F]/, (c) => c.toLowerCase()) !== cs ? cs.replace(/[A-F]/, (c) => c.toLowerCase()) : cs.replace(/[a-f]/, (c) => c.toUpperCase()); }
  Object.assign(R, await scenariosB(SRC), await scenariosC(PAGE));
  for (const [k, v] of Object.entries(R)) { n += 1; if (v) console.log('ok  ' + k); else { ko += 1; console.log('KO  ' + k); } }
  const remplacer = (s, a, b) => { if (!s.includes(a)) throw new Error('mutant without a target: ' + a.slice(0, 60)); return s.split(a).join(b); };
  const MUTANTS = [
    ['module', 'int24 not sign-extended / spacing word dropped', 'const tSpac = arr(spacings, (t) => word(t));', 'const tSpac = arr(spacings, () => word(0));'],
    ['module', 'keeper = wallet accepted', "if (compte && k === bas(compte)) pourquoi.push(", 'if (false) pourquoi.push('],
    ['module', 'checksum not checked', "if (casMixte && checksum(k) !== s) pourquoi.push(", 'if (false) pourquoi.push('],
    ['module', 'listed contracts accepted as keeper', 'if (adressesAdmises(D).includes(k)) pourquoi.push(', 'if (false) pourquoi.push('],
    ['module', 'keeper code not read', "t(kc != null && sansCode(kc), 'Keeper address has no code", "t(true, 'Keeper address has no code"],
    ['module', 'chain not checked', 'if (!t(base, ', 'if (!t(true, '],
    ['module', 'pool tokens not compared', 't(paire, p.symbole', 't(true, p.symbole'],
    ['module', 'tick spacing not compared', 'ts !== null && ts === p.tickSpacing, p.symbole', 'ts !== null, p.symbole'],
    ['module', 'getPool not compared', "gp !== null && gp === pool, p.symbole", "gp !== null, p.symbole"],
    ['module', 'immutable words not compared', "else if (w !== a) ko.push(", 'else if (false) ko.push('],
    ['module', 'masked runtime not compared', "if (kHex(m) !== D.runtimeKeccakMasque) ko.push('the code is not the reviewed build');", ''],
    ['module', 'signed data not compared', "bas(tx.input || tx.data) === creation, 'The signed data", "true, 'The signed data"],
    ['module', 'signer not compared', 'bas(tx.from) === bas(compte)', 'true'],
    ['module', 'recipient not compared', "!!tx && tx.to == null, 'A contract creation", "!!tx, 'A contract creation"],
    ['module', 'pairCount not compared', 'n !== null && n === BigInt(D.paires.length)', 'n !== null'],
    ['module', 'pairAt pool not compared', 's === bas(p.stock) && pl === bas(p.pool) && ts === p.tickSpacing', 's === bas(p.stock) && ts === p.tickSpacing'],
    ['module', 'vault code not compared', "&& kHex(cv) === D.vaultBlobKeccak,", ','],
    ['module', 'VAULT_CODE address not compared', "vAdr('VAULT_CODE()', blob || '(no factory)');", ''],
    ['page', 'Deploy not gated on the checks', "$('#bDeployer').disabled = !compte || !intacte || !avantOk ||", "$('#bDeployer').disabled = !compte || !intacte ||"],
    ['page', 'no re-check before the wallet opens', "if (!c.ok) { dire('A check does not hold any more (see above). Nothing was sent.', 'note ko'); return; }", ''],
    ['page', 'lines shown before a good read-back', 'if (bon) {\n    adresse = a;', '{\n    adresse = a;'],
    ['page', 'keeper not locked after a send', "if (verrouille()) { $('#dKeeper')", "if (false) { $('#dKeeper')"],
    ['page', 'keeper typed but not validated', 'const r = controleKeeper(D, $(\'#iKeeper\').value, { compte });', "const r = { ok: true, keeper: String($('#iKeeper').value).toLowerCase(), pourquoi: [] };"],
    ['page', 'keeper input not disabled after a send', "$('#iKeeper').disabled = verrouille(); $('#bKeeper').disabled = verrouille() || enControle;", "$('#iKeeper').disabled = false; $('#bKeeper').disabled = enControle;"],
    ['module', 'zero keeper read accepted', "return a === ZERO ? null : a;", 'return a;'],
    ['page', 'no prefill', "  if (!keeper && compte) await preremplir();\n", ''],
    ['page', 'block typed, not from the receipt', 'lignesDeploiement(a, r.recu.blockNumber, signe)', "lignesDeploiement(a, '0x1', signe)"],
  ];
  let tues = 0;
  for (const [ou, nom, a, b] of MUTANTS) {
    let rouges = [];
    try {
      const Rm = ou === 'module' ? await scenariosB(remplacer(SRC, a, b)) : await scenariosC(remplacer(PAGE, a, b));
      rouges = Object.entries(Rm).filter(([, v]) => !v).map(([k]) => k);
    } catch (e) { rouges = ['(load) ' + String(e && e.message).slice(0, 80)]; }
    n += 1;
    if (rouges.length) { tues += 1; console.log('ok  mutant killed: ' + nom + ' -> ' + rouges.slice(0, 2).join(', ').slice(0, 140)); } else { ko += 1; console.log('KO  mutant ALIVE: ' + nom); }
  }
  console.log((ko ? 'FAIL ' : 'OK ') + (n - ko) + '/' + n + ', mutants ' + tues + '/' + MUTANTS.length + ' killed - does NOT prove the page in a browser with a wallet, nor a deploy on Base');
} finally {
  for (const f of temporaires) fs.rmSync(f, { force: true });
  try { fs.rmSync(DOSSIER, { recursive: true, force: true }); } catch (_) { /* temp dir */ }
  delete globalThis.document; delete globalThis.window;
}
if (ko) process.exitCode = 1;
