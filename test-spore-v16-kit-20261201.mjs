/* test-spore-v16-kit-20261201.mjs -- the Spore v1.6 deploy kit, offline: the pure checks the page runs on code read from the chain
 *   (spore-v16-checks.js), the kit's self-consistency (sha256, masked runtime keccak, constants = the app's files), and the page's
 *   order / signer rules as written in deployer-spore.js / .html, and (01/12) step 5's check of the v1.5 factory (verifierOldFactory) on a
 *   scripted chain. NE PROUVE PAS: a chain (rehearsal-spore-v16-kit-anvil-20261201.mjs runs the five steps on a local anvil), Base
 *   mainnet, a wallet. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { keccak256Hex } from './keccak.js';
import { SPORE_FACTORY_KIT as K } from './spore-factory-kit.js';
import { octets, masquer, keccakMasque, motAdresse, keccakCorps, donneesFactory, verifierOldFactory } from './spore-v16-checks.js';
import { selecteur } from './keccak.js';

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
  /* 01/12, forge-spore 70d9893 (migrate by index, LINKER; initcode 47,163 B): step 1 is ESTIMATED at 16,618,359 on anvil (and used the
   *   same): 81,641 under the page cap, 158,857 under Base's 16,777,216 per-tx cap (0a5567c: 16,535,932). The page cap must never go above that per-tx cap (a creation over it can never be mined). */
  t('gas caps: factory 16,700,000 (step 1 estimated 16,618,359 on anvil at 70d9893), never above the 16,777,216 per-tx cap; maker 3,000,000 (measured 2,298,911)',
    K.factory.gasCap === '16700000' && BigInt(K.factory.gasCap) <= 16777216n && K.maker.gasCap === '3000000');
}

/* (C) the page: order, signers, the link refused on a code mismatch */
{
  const js = readFileSync(new URL('./deployer-spore.js', import.meta.url), 'utf8'), html = readFileSync(new URL('./deployer-spore.html', import.meta.url), 'utf8');
  const i1 = js.indexOf("$('#go1')"), i2 = js.indexOf("$('#go2')"), i3 = js.indexOf("$('#go3')"), i4 = js.indexOf("$('#go4')");
  t('page: four steps in order', i1 > 0 && i1 < i2 && i2 < i3 && i3 < i4);
  const s4 = js.slice(i4);
  t('page step 4: the maker code check comes BEFORE the signer check (LINKER or DEV) and the send', s4.indexOf('verifierMaker') > 0 && s4.indexOf('verifierMaker') < s4.indexOf("signeurLien(f, '#checks4')") && s4.indexOf("signeurLien(f, '#checks4')") < s4.indexOf('appeler('));
  t('page step 4: a mismatch throws (link refused, nothing sent)', /verifierMaker\(req, m, K\)\)\) throw new Error\('the maker\\'s code on chain is NOT the compiled SporePurseMaker: link refused/.test(s4));
  /* forge-spore 70d9893 (Phil 01/12: "Grok's wallet signs both links"): LINKER() (the step-1 wallet) or DEV(), both read on chain */
  const sl = js.slice(js.indexOf('async function signeurLien('), js.indexOf("$('#go1')"));
  t('page steps 4 and 5: only the factory\'s LINKER() or DEV() may sign (both read on chain, compared with the connected wallet; else throw)', /read\(f, 'DEV\(\)'\)/.test(sl) && /read\(f, 'LINKER\(\)'\)/.test(sl)
    && /me === lk \|\| me === dev\)\)\s*throw new Error/.test(sl));
  t('page step 1: LINKER() is read back and must be the deploying wallet', /adr\(await read\(a, 'LINKER\(\)'\)\) === from/.test(js));
  const s3 = js.slice(i3, i4);
  t('page step 3: only the maker\'s DEPLOYER() may sign', /me === dep\)\) throw/.test(s3));
  t('page: each card names who signs (deploying wallet x2, step-2 wallet, DEV only)', (html.match(/class="qui">Signs:<\/span> the deploying wallet/g) || []).length === 1
    && /the same deploying wallet as step 1/.test(html) && /the wallet that deployed the maker in step 2/.test(html) && /Signs: the deploying wallet of step 1 \(LINKER\) or the DEV wallet/.test(html));
  t('page: never signs itself (no private key, no personal_sign / eth_sign)', !/privateKey|personal_sign|eth_sign\b|eth_signTransaction/.test(js));
  t('page: UI text in English (no French UI strings)', !/(Déployer|Signer|portefeuille|Étape)/.test(html + js));
}

/* (D) step 5: verifierOldFactory on a scripted chain (eth_call / eth_getCode answered from a table; the anvil rehearsal runs it on a chain) */
{
  const F = '0x' + 'f1'.repeat(20), OLD = '0x' + '64'.repeat(20), SP = '0x' + '23'.repeat(20), W = (a) => '0x' + String(a).replace(/^0x/, '').padStart(64, '0');
  const chain = ({ code = true, known = true, count = 2, usdc = K.args.USDC, usdc16 = K.args.USDC, linked = '0x0' } = {}) => async ({ method, params }) => {
    const [a0] = params;
    if (method === 'eth_getCode') return a0 === OLD ? (code ? '0x6001' : '0x') : '0x6001';
    const { to, data } = a0;
    if (to === OLD && data.startsWith(selecteur('isSpore(address)'))) return W(known && data.endsWith(SP.slice(2)) ? 1 : 0);
    if (to === OLD && data === selecteur('USDC()')) return W(usdc);
    if (to === OLD && data === selecteur('sporeCount()')) return W(count.toString(16));
    if (to === F && data === selecteur('USDC()')) return W(usdc16);
    if (to === F && data === selecteur('oldFactory()')) return W(linked);
    throw new Error('execution reverted');
  };
  const pass = async (o, opts = {}, old = OLD) => (await verifierOldFactory(chain(o), F, old, K, { apiFactory: OLD, sample: SP, ...opts })).every(([, v]) => v);
  t('step 5 check: the factory /api/spores serves, with code, isSpore(a listed Spore), the kit USDC, v1.6 not linked yet: passes', await pass({}));
  t('step 5 check refuses: another address than the server one, no server reading, no code, an unknown Spore, no Spore listed',
    !(await pass({}, { apiFactory: '0x' + '99'.repeat(20) })) && !(await pass({}, { apiFactory: null })) && !(await pass({ code: false })) && !(await pass({ known: false })) && !(await pass({}, { sample: null })) && !(await pass({ count: 0 })));
  t('step 5 check refuses: another USDC on the v1.5 factory, or on the v1.6 one; the v1.6 factory itself; already linked',
    !(await pass({ usdc: '0x' + '12'.repeat(20) })) && !(await pass({ usdc16: '0x' + '12'.repeat(20) })) && !(await pass({}, { apiFactory: F }, F)) && !(await pass({ linked: OLD })));
  const js = readFileSync(new URL('./deployer-spore.js', import.meta.url), 'utf8'), html = readFileSync(new URL('./deployer-spore.html', import.meta.url), 'utf8');
  const i4 = js.indexOf("$('#go4')"), i5 = js.indexOf("$('#go5')"), s5 = js.slice(i5);
  t('page: step 5 comes after step 4', i4 > 0 && i5 > i4);
  t('page step 5: the v1.5 check (refuses on any failed line) comes BEFORE the signer check (LINKER or DEV), which comes before the send', /if \(!tous\('#checks5', await verifierOldFactory\(req, f, old, K, api\)\)\) throw/.test(s5)
    && s5.indexOf('verifierOldFactory') < s5.indexOf("signeurLien(f, '#checks5')") && s5.indexOf("signeurLien(f, '#checks5')") < s5.indexOf('appeler('));
  t('page step 5: it sends linkOldFactory(the checked address) and reads oldFactory() back after', /selecteur\('linkOldFactory\(address\)'\) \+ pad\(old\)/.test(s5) && s5.indexOf("'oldFactory()'") > s5.indexOf('appeler('));
  t('page step 5: the address is the one /api/spores serves (api.factory) and the Spore checked is one it lists (api.sample)', /api\.factory = low\(s\.factory\)/.test(js) && /api\.sample = low\(one\.address\)/.test(js));
  t('page: cards 4 and 5 name the same signers (the step-1 wallet as LINKER, or DEV) in the same highlighted box', (html.match(/<span class="signe devw"><span class="qui">Signs: the deploying wallet of step 1 \(LINKER\) or the DEV wallet<\/span>/g) || []).length === 2
    && html.indexOf('5. Link the v1.5 factory') > html.indexOf('4. Link the maker') && /id="go5"/.test(html) && /Five transactions, in order/.test(html));
  const sel = JSON.parse(readFileSync('D:/tmp/forge-spore/out/Spore.sol/SporeFactory.json', 'utf8')).methodIdentifiers;
  t('selectors the page uses = the compiled SporeFactory (links, oldFactory, isSpore, USDC, sporeCount, LINKER, DEV)', ['linkOldFactory(address)', 'linkPurseMaker(address)', 'oldFactory()', 'isSpore(address)', 'USDC()', 'sporeCount()', 'LINKER()', 'DEV()'].every((k) => selecteur(k) === '0x' + sel[k]));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
