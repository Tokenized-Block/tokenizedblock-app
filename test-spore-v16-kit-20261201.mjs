/* test-spore-v16-kit-20261201.mjs -- the Spore v1.6 deploy kit, offline: the pure checks the page runs on code read from the chain
 *   (spore-v16-checks.js), the kit's self-consistency (sha256, masked runtime keccak, constants = the app's files), and the page's
 *   order / signer rules as written in deployer-spore.js / .html, and (01/12) step 5's check of the v1.5 factory (verifierOldFactory) on a
 *   scripted chain. NE PROUVE PAS: a chain (rehearsal-spore-v16-kit-anvil-20261201.mjs runs the five steps on a local anvil), Base
 *   mainnet, a wallet. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { keccak256Hex } from './keccak.js';
import { SPORE_FACTORY_KIT as K } from './spore-factory-kit.js';
import { octets, masquer, keccakMasque, motAdresse, keccakCorps, donneesFactory, verifierOldFactory, runtimeChunk, verifierKitChunks, verifierChunk, verifierChunks } from './spore-v16-checks.js';
import { selecteur } from './keccak.js';
import { execSync } from 'node:child_process';
/* the build of the kit's own commit: `git -c core.autocrlf=false worktree add --detach D:/tmp/forge-spore-<7> <commit>`, copy lib/, forge build */
const FORGE_V16 = 'D:/tmp/forge-spore-' + K.source.commit.slice(0, 7) + '/';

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
  /* 2026-12-04: forge-spore moved on (v1.7 .. v1.10, FamilyGas, GasDesk): its CURRENT build is no longer v1.6. The kit is checked against the
   *   build of the commit it names, in an LF checkout (core.autocrlf=false: CRLF changes the metadata hash) — see FORGE_V16 below */
  t('the pinned build is at the kit\'s commit (git worktree of forge-spore, LF)', execSync('git rev-parse HEAD', { cwd: FORGE_V16, encoding: 'utf8' }).trim() === K.source.commit
    && !readFileSync(FORGE_V16 + 'contracts/SporePurse.sol', 'utf8').includes('\r'));
  const art = JSON.parse(readFileSync(FORGE_V16 + 'out/SporePurse.sol/SporePurseMaker.json', 'utf8'));
  t('kit: the maker matches forge-spore\'s build of SporePurse.sol at the kit\'s commit', art.bytecode.object === K.maker.code && keccakMasque(art.deployedBytecode.object, K.maker.ranges) === K.maker.runtimeKeccak);
  const app = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').toLowerCase();
  t('kit constants copied from the app files: USDC, R7, KEEPER, DEV', app('fly-guard.js').includes(K.args.USDC) && app('r7-cl2-deploye.js').includes(K.args.R7)
    && app('agent-vault-deploiement.js').includes(K.args.KEEPER) && app('blockskins-deploiement.js').includes(K.args.DEV));
  t('kit: DEV is the dev wallet 0xa6cf...f5d4 (blockskins-deploiement.js), not the keeper', /^0xa6cf[0-9a-f]{32}f5d4$/.test(K.args.DEV) && K.args.DEV !== K.args.KEEPER);
  const z = '0x' + '0'.repeat(40), g = '0x' + '77'.repeat(20), C1 = '0x' + 'c1'.repeat(20), C2 = '0x' + 'c2'.repeat(20);
  const d = donneesFactory(K, { betR7: z, game: g, predict: z, feeGame: z }, C1, C2);
  const w = (i) => d.slice(K.factory.code.length + i * 64, K.factory.code.length + (i + 1) * 64);
  t('donneesFactory (fe9903d): code + 13 words, GAME in word 4, DEV in word 7, FEE_BPS word 11, then chunk 1, chunk 2', d.length === K.factory.code.length + 13 * 64 && w(3).endsWith('77'.repeat(20))
    && w(6).endsWith(K.args.DEV.slice(2)) && BigInt('0x' + w(10)) === BigInt(K.args.FEE_BPS) && w(11).endsWith('c1'.repeat(20)) && w(12).endsWith('c2'.repeat(20)));
  t('donneesFactory refuses without two chunk addresses', (() => { try { donneesFactory(K, { betR7: z, game: g, predict: z, feeGame: z }, C1); return false; } catch (_) { return true; } })());
  /* 01/12: at 70d9893 the one-tx creation was estimated 16,618,359 on anvil, but 16,777,216 (Base's per-tx cap) by Phil's wallet on Base.
   *   fe9903d, measured on anvil (rehearsal): 1a 2,818,567, 1b 2,823,763, 1c 4,300,588 (estimate = used). No cap may exceed 16,777,216. */
  t('gas caps: chunk 1 / chunk 2 3,500,000, factory 6,000,000, maker 3,000,000: every one <= Base\'s 16,777,216 per-tx cap',
    K.chunk1.gasCap === '3500000' && K.chunk2.gasCap === '3500000' && K.factory.gasCap === '6000000' && K.maker.gasCap === '3000000'
    && [K.chunk1, K.chunk2, K.factory, K.maker].every((x) => BigInt(x.gasCap) <= 16777216n));
  t('kit: sha256 of both chunk initcodes', sha(K.chunk1.initcode) === K.chunk1.sha256 && sha(K.chunk2.initcode) === K.chunk2.sha256);
  /* the chunks, rebuilt here INDEPENDENTLY from forge-spore's current SporeBody artifact, exactly as test/SporeKitT.sol stores them */
  const body = Buffer.from(JSON.parse(readFileSync(FORGE_V16 + 'out/Spore.sol/SporeBody.json', 'utf8')).bytecode.object.slice(2), 'hex');
  const half = Math.floor(body.length / 2);
  const init = (data) => { const rt = Buffer.concat([Buffer.from([0]), data]); return '0x61' + rt.length.toString(16).padStart(4, '0') + '80600a3d393df3' + rt.toString('hex'); };
  t('kit chunks = SporeKitT.sol storing of the current SporeBody build: chunk1 = first floor(len/2) bytes, chunk2 = the rest, initcode 61 ++ uint16 ++ 80600a3d393df3 ++ 00 ++ chunk',
    K.chunk1.initcode === init(body.subarray(0, half)) && K.chunk2.initcode === init(body.subarray(half)) && K.body.length === body.length && K.body.half === half);
  t('kit: keccak(chunk1 ++ chunk2) = the body keccak = keccak of the compiled SporeBody creation code', verifierKitChunks(K) && K.body.keccak === keccak256Hex(body) && K.factory.bodyKeccak === K.body.keccak);
  t('kit: each chunk runtime fits the 24,576-byte code limit', K.chunk1.runtimeLength <= 24576 && K.chunk2.runtimeLength <= 24576 && K.chunk1.runtimeLength === half + 1);
  t('runtimeChunk refuses a bad prefix, a wrong length, a missing 0x00', runtimeChunk('0x6000038' + '0600a3d393df3' + '00aabb') === null && runtimeChunk('0x61000480600a3d393df300aabb') === null
    && runtimeChunk('0x61000380600a3d393df301aabb') === null && runtimeChunk('0x61000380600a3d393df300aabb') === '0x00aabb');
  t('verifierKitChunks: a kit whose chunk 2 lost a byte: refused', !verifierKitChunks({ ...K, chunk2: { ...K.chunk2, initcode: init(body.subarray(half, body.length - 1)) } }));
}

/* (C) the page: order, signers, the link refused on a code mismatch */
{
  const js = readFileSync(new URL('./deployer-spore.js', import.meta.url), 'utf8'), html = readFileSync(new URL('./deployer-spore.html', import.meta.url), 'utf8');
  const i1 = js.indexOf("$('#go1c')"), i2 = js.indexOf("$('#go2')"), i3 = js.indexOf("$('#go3')"), i4 = js.indexOf("$('#go4')");
  const i1a = js.indexOf("$('#go1a')"), i1b = js.indexOf("$('#go1b')");
  t('page: steps 1a, 1b, 1c, 2, 3, 4 in order', i1a > 0 && i1a < i1b && i1b < i1 && i1 < i2 && i2 < i3 && i3 < i4);
  const s4 = js.slice(i4);
  t('page step 4: the maker code check comes BEFORE the signer check (LINKER or DEV) and the send', s4.indexOf('verifierMaker') > 0 && s4.indexOf('verifierMaker') < s4.indexOf("signeurLien(f, '#checks4')") && s4.indexOf("signeurLien(f, '#checks4')") < s4.indexOf('appeler('));
  t('page step 4: a mismatch throws (link refused, nothing sent)', /verifierMaker\(req, m, K\)\)\) throw new Error\('the maker\\'s code on chain is NOT the compiled SporePurseMaker: link refused/.test(s4));
  /* forge-spore 70d9893: LINKER() (the deploying wallet, the one that sent 1c) or DEV(), both read on chain */
  const sl = js.slice(js.indexOf('async function signeurLien('), js.indexOf('async function stocker('));
  t('page steps 4 and 5: only the factory\'s LINKER() or DEV() may sign (both read on chain, compared with the connected wallet; else throw)', /read\(f, 'DEV\(\)'\)/.test(sl) && /read\(f, 'LINKER\(\)'\)/.test(sl)
    && /me === lk \|\| me === dev\)\)\s*throw new Error/.test(sl));
  t('page step 1c: LINKER() is read back and must be the deploying wallet', /adr\(await read\(a, 'LINKER\(\)'\)\) === from/.test(js));
  const s1 = js.slice(i1, i2), st = js.slice(js.indexOf('async function stocker('), i1);
  t('page step 1c: both chunks re-checked on chain (verifierChunks, refusing on any failed line) BEFORE the creation; the factory then checked with [c1, c2] (CODE1/CODE2)',
    /if \(!tous\('#checks1c', await verifierChunks\(req, c1, c2, K\)\)\) throw/.test(s1) && s1.indexOf('verifierChunks') < s1.indexOf('creer(') && /verifierFactory\(req, a, K, c, \[c1, c2\]\)/.test(s1)
    && /donneesFactory\(K, c, c1, c2\)/.test(s1));
  t('page steps 1a / 1b: each creation is followed by the exact-code check; a pasted address is checked and nothing is sent; a wrong one throws',
    st.indexOf("creer(K['chunk' + i].initcode") > 0 && st.indexOf('verifierChunk(req, a, K, i)') > st.indexOf('creer(') && st.indexOf('verifierChunk(req, prev, K, i)') < st.indexOf('creer(')
    && /verifierChunk\(req, prev, K, i\)\)\) throw/.test(st) && /return;\s*\}/.test(st));
  const cr = js.slice(js.indexOf('async function creer('), js.indexOf('async function appeler('));
  t('page: every creation shows its gas estimate and cap, refuses above the cap (and any cap above 16,777,216), sends a limit never above the cap',
    /gas estimated ' \+ gas \+ ' \(cap ' \+ maxGas/.test(cr) && /gas <= maxGas && maxGas <= 16777216n\)\) throw/.test(cr) && /limit = gas \* 12n \/ 10n < maxGas \? gas \* 12n \/ 10n : maxGas/.test(cr) && /gas: '0x' \+ limit\.toString\(16\)/.test(cr));
  t('page: the kit self-check covers the chunks (sha256 of both initcodes, chunk1 ++ chunk2 = the body) and gates 1a/1b/1c', /sha\(K\.chunk1\.initcode\)/.test(js) && /sha\(K\.chunk2\.initcode\)/.test(js)
    && /chunksOk = verifierKitChunks\(K\)/.test(js) && /!shaOk \|\| !chunksOk/.test(st) && /!shaOk \|\| !selfOk \|\| !chunksOk/.test(s1));
  t('page: no text requires Grok\'s wallet (Phil\'s own EOA deploys: "the deploying wallet")', !/Grok/i.test(html + js));
  t('html: fields and buttons for 1a, 1b, 1c (chunk1, chunk2 resumable)', ['go1a', 'go1b', 'go1c', 'chunk1', 'chunk2', 'checks1a', 'checks1b', 'checks1c', 'msg1a', 'msg1b', 'msg1c'].every((id) => html.includes('id="' + id + '"')) && !/id="go1"/.test(html));
  const s3 = js.slice(i3, i4);
  t('page step 3: only the maker\'s DEPLOYER() may sign', /me === dep\)\) throw/.test(s3));
  t('page: each card names who signs (deploying wallet for 1a-1c and 2, step-2 wallet, LINKER or DEV)', (html.match(/class="qui">Signs:<\/span> the deploying wallet, for 1a, 1b and 1c/g) || []).length === 1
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
  t('page step 5: the v1.5 check (refuses on any failed line) comes BEFORE the signer check (LINKER or DEV), which comes before the send', /if \(!tous\('#checks5', await verifierOldFactory\(req, f, old, K, \{ apiFactory: api\.factory, sample: api\.sample \}\)\)\) throw/.test(s5)
    /* 01/12: this test used to pin `K, api` ({factory}), the check reads {apiFactory}: Phil's real step 5 was refused "not read" */
    && /\{ apiFactory = null, sample = null \}/.test(readFileSync(new URL('./spore-v16-checks.js', import.meta.url), 'utf8'))
    && s5.indexOf('await lireApi()') > 0 && s5.indexOf('await lireApi()') < s5.indexOf('verifierOldFactory')
    && s5.indexOf('verifierOldFactory') < s5.indexOf("signeurLien(f, '#checks5')") && s5.indexOf("signeurLien(f, '#checks5')") < s5.indexOf('appeler('));
  t('page step 5: it sends linkOldFactory(the checked address) and reads oldFactory() back after', /selecteur\('linkOldFactory\(address\)'\) \+ pad\(old\)/.test(s5) && s5.indexOf("'oldFactory()'") > s5.indexOf('appeler('));
  t('page step 5: the address is the one /api/spores serves (api.factory) and the Spore checked is one it lists (api.sample)', /const v15 = s && ADR\.test\(low\(s\.v15Factory\)\) \? s\.v15Factory : s && s\.factory;/.test(js) && /api\.factory = low\(v15\)/.test(js)
    && /api\.sample = low\(one\.address\)/.test(js) && /low\(x\.factory\) === api\.factory/.test(js));   /* 01/12: v1.6 served as `factory`: the OLD one is v15Factory */
  t('page: cards 4 and 5 name the same signers (the step-1 wallet as LINKER, or DEV) in the same highlighted box', (html.match(/<span class="signe devw"><span class="qui">Signs: the deploying wallet of step 1 \(LINKER\) or the DEV wallet<\/span>/g) || []).length === 2
    && html.indexOf('5. Link the v1.5 factory') > html.indexOf('4. Link the maker') && /id="go5"/.test(html) && /Seven transactions, in order/.test(html));
  const sel = JSON.parse(readFileSync(FORGE_V16 + 'out/Spore.sol/SporeFactory.json', 'utf8')).methodIdentifiers;
  t('selectors the page uses = the compiled SporeFactory (links, oldFactory, isSpore, USDC, sporeCount, LINKER, DEV)', ['linkOldFactory(address)', 'linkPurseMaker(address)', 'oldFactory()', 'isSpore(address)', 'USDC()', 'sporeCount()', 'LINKER()', 'DEV()'].every((k) => selecteur(k) === '0x' + sel[k]));
}

/* (E) steps 1a / 1b / 1c checks on a scripted chain (eth_getCode answered from a table; the anvil rehearsal runs them on a chain) */
{
  const A1 = '0x' + 'a1'.repeat(20), A2 = '0x' + 'a2'.repeat(20), BAD = '0x' + 'bb'.repeat(20);
  const r1 = runtimeChunk(K.chunk1.initcode), r2 = runtimeChunk(K.chunk2.initcode);
  const flip = r2.slice(0, -2) + (r2.slice(-2) === '00' ? '01' : '00');
  const codes = { [A1]: r1, [A2]: r2, [BAD]: flip };
  const eth = async ({ method, params }) => { if (method !== 'eth_getCode') throw new Error('unexpected ' + method); return codes[params[0]] || '0x'; };
  const pass = async (l) => l.every(([, v]) => v);
  t('verifierChunk: chunk 1 and chunk 2 exact: pass', await pass(await verifierChunk(eth, A1, K, 1)) && await pass(await verifierChunk(eth, A2, K, 2)));
  t('verifierChunk: one byte flipped, the other chunk, no code, not an address: refused', !(await pass(await verifierChunk(eth, BAD, K, 2))) && !(await pass(await verifierChunk(eth, A1, K, 2)))
    && !(await pass(await verifierChunk(eth, '0x' + '99'.repeat(20), K, 1))) && !(await pass(await verifierChunk(eth, '', K, 1))));
  t('verifierChunks (before 1c): the two exact chunks pass; swapped, one twice, one flipped byte: refused', await pass(await verifierChunks(eth, A1, A2, K))
    && !(await pass(await verifierChunks(eth, A2, A1, K))) && !(await pass(await verifierChunks(eth, A1, A1, K))) && !(await pass(await verifierChunks(eth, A1, BAD, K))));
}

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
