/* test-spore-v16-kit-20261201.mjs -- the Spore v1.6 deploy kit, offline: the pure checks the page runs on code read from the chain
 *   (spore-v16-checks.js), the kit's self-consistency (sha256, masked runtime keccak, constants = the app's files), and the page's
 *   order / signer rules as written in deployer-spore.js / .html. NE PROUVE PAS: a chain (rehearsal-spore-v16-kit-anvil-20261201.mjs
 *   runs the four steps on a local anvil), Base mainnet, a wallet. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { keccak256Hex } from './keccak.js';
import { SPORE_FACTORY_KIT as K } from './spore-factory-kit.js';
import { octets, masquer, keccakMasque, motAdresse, keccakCorps, donneesFactory } from './spore-v16-checks.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const hex = (b) => '0x' + Buffer.from(b).toString('hex');

/* (A) the pure checks */
{
  const code = '0x' + 'ab'.repeat(10) + '00'.repeat(12) + '11'.repeat(20) + 'cd'.repeat(10);
  t('masquer zeroes exactly the range', hex(masquer(code, [[10, 32]])) === '0x' + 'ab'.repeat(10) + '00'.repeat(32) + 'cd'.repeat(10));
  t('motAdresse reads a right-aligned address word', motAdresse(code, 10) === '0x' + '11'.repeat(20) && motAdresse('0x' + 'ff'.repeat(32), 0) === null);
  const h = keccakMasque(code, [[10, 32]]);
  t('keccakMasque: another immutable value, same hash', keccakMasque('0x' + 'ab'.repeat(10) + '00'.repeat(12) + '22'.repeat(20) + 'cd'.repeat(10), [[10, 32]]) === h);
  t('keccakMasque: one byte changed OUTSIDE the immutables, another hash', keccakMasque('0x' + 'ab'.repeat(9) + 'ac' + '00'.repeat(12) + '11'.repeat(20) + 'cd'.repeat(10), [[10, 32]]) !== h);
  t('keccakMasque: empty code (no contract) = null; a range past the code throws', keccakMasque('0x', []) === null && (() => { try { masquer(code, [[40, 32]]); return false; } catch (_) { return true; } })());
  t('octets refuses non-hex and odd length', (() => { try { octets('0xzz'); return false; } catch (_) { return true; } })() && (() => { try { octets('0xabc'); return false; } catch (_) { return true; } })());
  t('keccakCorps: two SSTORE2 chunks (0x00 ++ data) put back together', keccakCorps('0x00aabb', '0x00ccdd') === keccak256Hex(Uint8Array.from([0xaa, 0xbb, 0xcc, 0xdd])));
  t('keccakCorps: a chunk without its 0x00 prefix, or empty: null', keccakCorps('0xaabb', '0x00cc') === null && keccakCorps('0x', '0x00cc') === null);
}

/* (B) the kit */
{
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  t('kit: chain 8453, a 40-hex forge-spore commit', K.chaine === 8453 && /^[0-9a-f]{40}$/.test(K.source.commit));
  t('kit: sha256 of the factory and maker creation codes', sha(K.factory.code) === K.factory.sha256 && sha(K.maker.code) === K.maker.sha256);
  t('kit: the stored masked runtime hashes to runtimeKeccak, and is zero in every immutable range', keccak256Hex(octets(K.maker.runtimeMasked)) === K.maker.runtimeKeccak
    && K.maker.ranges.every(([s, n]) => octets(K.maker.runtimeMasked).subarray(s, s + n).every((x) => x === 0)));
  t('kit: 4 immutable words (DEPLOYER and USDC, each read twice), inside the runtime', K.maker.ranges.length === 4 && K.maker.ranges.every(([s, n]) => n === 32 && s + n <= K.maker.runtimeLength));
  const art = JSON.parse(readFileSync('D:/tmp/forge-spore/out/SporePurse.sol/SporePurseMaker.json', 'utf8'));
  t('kit: the maker matches forge-spore\'s current build of SporePurse.sol (unchanged file)', art.bytecode.object === K.maker.code && keccakMasque(art.deployedBytecode.object, K.maker.ranges) === K.maker.runtimeKeccak);
  const app = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').toLowerCase();
  t('kit constants copied from the app files: USDC, R7, KEEPER, DEV', app('fly-guard.js').includes(K.args.USDC) && app('r7-cl2-deploye.js').includes(K.args.R7)
    && app('agent-vault-deploiement.js').includes(K.args.KEEPER) && app('blockskins-deploiement.js').includes(K.args.DEV));
  t('kit: DEV is the dev wallet 0xa6cf...f5d4 (blockskins-deploiement.js), not the keeper', /^0xa6cf[0-9a-f]{32}f5d4$/.test(K.args.DEV) && K.args.DEV !== K.args.KEEPER);
  const z = '0x' + '0'.repeat(40), g = '0x' + '77'.repeat(20);
  const d = donneesFactory(K, { betR7: z, game: g, predict: z, feeGame: z });
  t('donneesFactory: code + 11 words, GAME in word 4, DEV in word 7, FEE_BPS last', d.length === K.factory.code.length + 11 * 64 && d.slice(K.factory.code.length + 3 * 64, K.factory.code.length + 4 * 64).endsWith('77'.repeat(20))
    && d.slice(K.factory.code.length + 6 * 64, K.factory.code.length + 7 * 64).endsWith(K.args.DEV.slice(2)) && BigInt('0x' + d.slice(-64)) === BigInt(K.args.FEE_BPS));
  t('gas caps: factory 16,700,000 (measured 15,987,807 on anvil; under the 16,777,216 per-tx cap), maker 3,000,000 (measured 2,298,911)',
    K.factory.gasCap === '16700000' && K.maker.gasCap === '3000000');
}

/* (C) the page: order, signers, the link refused on a code mismatch */
{
  const js = readFileSync(new URL('./deployer-spore.js', import.meta.url), 'utf8'), html = readFileSync(new URL('./deployer-spore.html', import.meta.url), 'utf8');
  const i1 = js.indexOf("$('#go1')"), i2 = js.indexOf("$('#go2')"), i3 = js.indexOf("$('#go3')"), i4 = js.indexOf("$('#go4')");
  t('page: four steps in order', i1 > 0 && i1 < i2 && i2 < i3 && i3 < i4);
  const s4 = js.slice(i4);
  t('page step 4: the maker code check comes BEFORE the DEV check and the send', s4.indexOf('verifierMaker') > 0 && s4.indexOf('verifierMaker') < s4.indexOf("'DEV()'") && s4.indexOf("'DEV()'") < s4.indexOf('appeler('));
  t('page step 4: a mismatch throws (link refused, nothing sent)', /verifierMaker\(req, m, K\)\)\) throw new Error\('the maker\\'s code on chain is NOT the compiled SporePurseMaker: link refused/.test(s4));
  t('page step 4: only the factory\'s DEV() may sign (read on chain, compared with the connected wallet)', /me === dev\)\) throw/.test(s4));
  const s3 = js.slice(i3, i4);
  t('page step 3: only the maker\'s DEPLOYER() may sign', /me === dep\)\) throw/.test(s3));
  t('page: each card names who signs (deploying wallet x2, step-2 wallet, DEV only)', (html.match(/class="qui">Signs:<\/span> the deploying wallet/g) || []).length === 1
    && /the same deploying wallet as step 1/.test(html) && /the wallet that deployed the maker in step 2/.test(html) && /Signs: the DEV wallet only/.test(html));
  t('page: never signs itself (no private key, no personal_sign / eth_sign)', !/privateKey|personal_sign|eth_sign\b|eth_signTransaction/.test(js));
  t('page: UI text in English (no French UI strings)', !/(Déployer|Signer|portefeuille|Étape)/.test(html + js));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
