/* test-skins-tblock-20261122.mjs — skins paid in TBLOCK (skins-tblock.js, the BlockSkinsTB contract of D:\tmp\forge-skins-tblock).
 * CHECKS: (A) with SKINS_TBLOCK_ADDRESS = null (this release): every helper is inert, the guide tour, the skins contract lists and the
 *   app's static sentences are exactly today's; (B) the same modules loaded from a temporary copy with a FAKE address: the guide cards
 *   say skins are paid in TBLOCK and "a skin" leaves what counts as play; the contract lists get it last; (C) the pins and the calldata
 *   (mint maxTblock, buy listingId + maxPrice, bid listingId) as APP-CHANGES.md section 2 computes them, byte for byte; (D) the copy
 *   ("$1 in TBLOCK (≈ N TBLOCK)", no "real money", no internal words); (E) every selector against the compiled ABI
 *   (out/BlockSkinsTB.sol/BlockSkinsTB.json) and the app's own keccak (encodeur.js); (F) app.html and serveur-web.js wire it, behind
 *   the switch.
 * DOES NOT PROVE: any call against the real contract (not deployed), the page's async flows in a browser (bcMintSkinTblock and the
 *   bcActionMarche branch are only read as source here), what a node's error message looks like (messageErreurTb scans text). */
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as STB from './skins-tblock.js';
import * as G from './guide-tour.js';
import { PHRASE_JEUX } from './v3-live.js';
import { BLOCKSKINS_LUS, BLOCKSKINS_SUITE, BLOCKSKINS } from './blockskins-actif.js';
import { selecteur } from './encodeur.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const app = lire('app.html'), srv = lire('serveur-web.js'), src = lire('skins-tblock.js');
const FAKE = '0x00000000000000000000000000000000000057b1';
const mot = (n) => BigInt(n).toString(16).padStart(64, '0');
const adrMot = (a) => a.slice(2).toLowerCase().padStart(64, '0');

/* ── (A) null: nothing changes ── */
console.log('(A) SKINS_TBLOCK_ADDRESS = null');
t('the switch is null in this release', STB.SKINS_TBLOCK_ADDRESS === null && STB.SKINS_TBLOCK_BLOCK === null);
t('inactive', STB.skinsTblockActif() === false && STB.estSkinsTblock(BLOCKSKINS) === false && STB.estSkinsTblock(FAKE) === false);
t('the play sentence is today\'s', STB.phraseJeuxAvecSkins(PHRASE_JEUX) === PHRASE_JEUX && STB.phrasePaiementSkin() === '');
const avant = { lus: ['0xa', '0xb'], suite: [{ contrat: '0xa', bloc: 1 }, { contrat: '0xb', bloc: 2 }] };
const nul = STB.listesAvecSkinsTblock(avant.lus, avant.suite);
t('the contract lists are unchanged', JSON.stringify(nul) === JSON.stringify(avant));
t('blockskins-actif reads no TBLOCK skins contract', !BLOCKSKINS_LUS.includes(FAKE) && BLOCKSKINS_LUS.length === BLOCKSKINS_SUITE.length && BLOCKSKINS_LUS[BLOCKSKINS_LUS.length - 1] === BLOCKSKINS,
  JSON.stringify(BLOCKSKINS_LUS));
const ORIG = {
  app5: 'In Skin, the + opens the skins: the look your block wears on the map. Mint one, wear it, resell it.',
  app9: 'Rolls, slots, skins and Game of Life Block. ' + PHRASE_JEUX,
  misSkins: 'First, dress your block: looks it wears on the map, for sale.',
  misSemaine: PHRASE_JEUX,
  panSkin: 'Its looks: the + opens the skins — dress your block, wear one, resell it.',
};
const textes = (M) => ({ app5: M.TOUR_APP[4].texte, app9: M.TOUR_APP[8].texte, misSkins: M.TOURS_SECTIONS.missions[1].texte,
  misSemaine: M.TOURS_SECTIONS.missions[5].texte, panSkin: M.TOUR_PANNEAU.find((c) => c.titre === 'Skin').texte });
const g0 = textes(G);
for (const k of Object.keys(ORIG)) t('guide card ' + k + ' is today\'s text', g0[k] === ORIG[k], JSON.stringify(g0[k]));
t('no guide card says TBLOCK pays a skin', ![...G.TOUR_APP, ...G.TOUR_PANNEAU, ...Object.values(G.TOURS_SECTIONS).flat()].some((c) => /paid in TBLOCK/.test(c.texte)));
/* the static sentences render the same text as before (the span only wraps the same words) */
const strip = (h) => h.replace(/<[^>]+>/g, '');
const phr = app.match(/<p class="titre jeuTitre" style="font-size:15px;margin-top:2px">Mint a skin for .*?<\/p>/);
t('the Market sentence reads as before', phr && strip(phr[0]) === 'Mint a skin for  — it buys TBLOCK for the holders — dress your block, resell it at a fixed price or in an auction.', phr && strip(phr[0]));
const phr2 = app.match(/<p class="titre jeuTitre" style="font-size:16px">Mint a skin for .*?<\/p>/);
t('the Game sentence reads as before', phr2 && strip(phr2[0]) === 'Mint a skin for  — it buys TBLOCK for the holders — dress your block, resell it at a fixed price or in an auction.');

/* ── (B) a fake address: the same modules from a temporary copy ── */
console.log('(B) a fake SKINS_TBLOCK_ADDRESS');
const dir = mkdtempSync(join(tmpdir(), 'skins-tb-'));
let G1 = null, S1 = null;
try {
  const s1 = src.replace('export const SKINS_TBLOCK_ADDRESS = null;', "export const SKINS_TBLOCK_ADDRESS = '" + FAKE + "';").replace('export const SKINS_TBLOCK_BLOCK = null;', 'export const SKINS_TBLOCK_BLOCK = 60700000;');
  t('the copy really carries the fake address (the stimulus)', s1 !== src && s1.includes(FAKE) && s1.includes('= 60700000;'));
  writeFileSync(join(dir, 'skins-tblock.js'), s1);
  writeFileSync(join(dir, 'v3-live.js'), lire('v3-live.js'));
  writeFileSync(join(dir, 'guide-tour.js'), lire('guide-tour.js'));
  S1 = await import(pathToFileURL(join(dir, 'skins-tblock.js')).href);
  G1 = await import(pathToFileURL(join(dir, 'guide-tour.js')).href);
} finally { rmSync(dir, { recursive: true, force: true }); }
t('active with the fake address', S1.skinsTblockActif() === true && S1.estSkinsTblock(FAKE.toUpperCase().replace('0X', '0x')) === true && S1.estSkinsTblock(BLOCKSKINS) === false);
const g1 = textes(G1);
t('card 5 says skins are paid in TBLOCK', g1.app5 === ORIG.app5 + ' Skins are paid in TBLOCK; a resale or an auction is in TBLOCK too.', g1.app5);
t('the Skins card says it', g1.misSkins.endsWith('Skins are paid in TBLOCK; a resale or an auction is in TBLOCK too.'));
t('the panel Skin card says it', g1.panSkin.endsWith('Skins are paid in TBLOCK; a resale or an auction is in TBLOCK too.'));
t('card 9: a skin is no longer listed as play', !/a skin[,. ]/.test(g1.app9.replace('Rolls, slots, skins and', '')) && g1.app9.includes('Skins are paid in TBLOCK and do not count as play.'), g1.app9);
t('card 9 keeps every other game', ['a heart', 'a TAM art', 'a Game of Life Block entry'].every((x) => g1.app9.includes(x)), g1.app9);
t('This week card: same sentence', g1.misSemaine === S1.phraseJeuxAvecSkins(PHRASE_JEUX, true));
for (const p of ['Every game counts as play for the holders vault this week: a heart, a TAM art, a skin, a Game of Life Block entry, a roll or a spin.',
  'Every game counts as play for the holders vault this week: a heart, a TAM art, a skin or a Game of Life Block entry.']) {
  const q = S1.phraseJeuxAvecSkins(p, true);
  t('play sentence without "a skin": ' + q, !/\ba skin\b/.test(q) && q.includes('a Game of Life Block entry'));
}
const l1 = S1.listesAvecSkinsTblock(avant.lus, avant.suite);
t('the TBLOCK skins come last in both lists, with their block', l1.lus.join() === '0xa,0xb,' + FAKE && l1.suite[2].contrat === FAKE && l1.suite[2].bloc === 60700000);
t('never twice', S1.listesAvecSkinsTblock(l1.lus, l1.suite).lus.length === 3);
const lReel = S1.listesAvecSkinsTblock(BLOCKSKINS_LUS, BLOCKSKINS_SUITE);
t('on the real lists: earlier contracts kept in order, then the new one', lReel.lus.slice(0, -1).join() === BLOCKSKINS_LUS.join() && lReel.lus[lReel.lus.length - 1] === FAKE);

/* ── (C) pins and calldata ── */
console.log('(C) pins and calldata');
const K = FAKE, TB = '0xb200000000000000000000ba9bf8330307f8830e' /* economie.js:8 */, BLOCK = '0x1111111111111111111111111111111111111111';
const QUOTE = 163586974493800046583124n; /* SPEC.md 3, fork block 60634801 */
t('maxTblock = the quote shown (default)', STB.maxTblockMint(QUOTE) === QUOTE);
t('maxTblock with a stated +0.5 %', STB.maxTblockMint(QUOTE, 50n) === (QUOTE * 10050n) / 10000n);
let thr = false; try { STB.maxTblockMint(0n); } catch (_) { thr = true; } t('no quote = no mint', thr);
const RECETTE = 0x123456789n;
const pm = STB.appelsMintTb({ contrat: K, tblock: TB, block: BLOCK, recette: RECETTE, quote: QUOTE, autorise: 0n });
t('mint batch: exact approve then mint', pm.appels.length === 2 && pm.maxTblock === QUOTE);
t('approve(skins, maxTblock) on TBLOCK, exact', pm.appels[0].to === TB && pm.appels[0].data === '0x095ea7b3' + adrMot(K) + mot(QUOTE) && pm.appels[0].value === '0x0');
t('mint(block, recipe, maxTblock) raw data', pm.appels[1].to === K && pm.appels[1].data === '0x7fe7adfc' + adrMot(BLOCK) + mot(RECETTE) + mot(QUOTE), pm.appels[1].data);
t('allowance already covering: the mint alone', STB.appelsMintTb({ contrat: K, tblock: TB, block: BLOCK, recette: RECETTE, quote: QUOTE, autorise: QUOTE }).appels.length === 1);
const pz = STB.appelsMintTb({ contrat: K, tblock: TB, block: BLOCK, recette: RECETTE, quote: QUOTE, remiseAZero: true });
t('optional approve(0) after the mint', pz.appels.length === 3 && pz.appels[2].data === '0x095ea7b3' + adrMot(K) + mot(0n) && pz.appels[2].remiseA0 === true);
const SELLER = '0x2222222222222222222222222222222222222222', BIDDER = '0x3333333333333333333333333333333333333333';
const lst = ({ seller = SELLER, price = 0n, start = 0n, end = 0n, id = 0n, bidder = '0x' + '0'.repeat(40), bid = 0n }) =>
  '0x' + adrMot(seller) + mot(price) + mot(start) + mot(end) + mot(id) + adrMot(bidder) + mot(bid);
const P = 5000n * 10n ** 18n;
const fixe = STB.decoderListingTb(lst({ price: P, id: 7n }));
t('listingOf decodes 7 words', fixe.seller === SELLER && fixe.price === P && fixe.start === 0n && fixe.id === 7n && fixe.bid === 0n);
let thr2 = false; try { STB.decoderListingTb(lst({ price: P, id: 7n }).slice(0, -64)); } catch (_) { thr2 = true; } t('a 6-word answer is refused', thr2);
let thr3 = false; try { STB.decoderListingTb('0x'); } catch (_) { thr3 = true; } t('an empty answer is refused', thr3);
t('listingOf calldata', STB.appelListingTb(42n) === '0xe3404981' + mot(42n));
const pa = STB.pinsAchatTb(fixe, { prixMontre: P });
t('buy pins: listingId = id, maxPrice = the price shown', pa.ok && pa.listingId === 7n && pa.maxPrice === P);
const ca = STB.appelAcheterTb(K, 42n, pa.listingId, pa.maxPrice);
t('buy(tokenId, listingId, maxPrice) raw data, value 0', ca.to === K && ca.data === '0xb5d82c33' + mot(42n) + mot(7n) + mot(P) && ca.value === '0x0', ca.data);
const relist = STB.pinsAchatTb(STB.decoderListingTb(lst({ price: P * 2n, id: 8n })), { prixMontre: P });
t('a relisted higher price: nothing proposed', !relist.ok && relist.code === 'PRIX' && relist.nouveau === P * 2n && /Nothing was paid/.test(relist.raison));
t('unlisted: nothing proposed', STB.pinsAchatTb(STB.decoderListingTb(lst({ seller: '0x' + '0'.repeat(40) })), { prixMontre: P }).code === 'PLUS_EN_VENTE');
t('turned into an auction: nothing proposed', STB.pinsAchatTb(STB.decoderListingTb(lst({ price: P, start: 100n, end: 200n, id: 9n })), { prixMontre: P }).code === 'ENCHERE');
t('not read: nothing proposed', STB.pinsAchatTb(null, { prixMontre: P }).code === 'NON_LU');
const T0 = 1795323832n;
const enc = STB.decoderListingTb(lst({ price: 1000n, start: T0, end: T0 + 86400n, id: 9n }));
const pe = STB.pinsEnchereTb(enc, { montant: 1000n, maintenant: Number(T0) + 10 });
t('bid pins: listingId = the auction id, amount = the person\'s', pe.ok && pe.listingId === 9n && pe.montant === 1000n);
const ce = STB.appelEncherirTb(K, 42n, pe.listingId, pe.montant);
t('bid(tokenId, listingId, amount) raw data, value 0', ce.data === '0xd64e4611' + mot(42n) + mot(9n) + mot(1000n) && ce.value === '0x0', ce.data);
t('first bid under the opening price: refused', STB.pinsEnchereTb(enc, { montant: 999n, maintenant: Number(T0) + 10 }).code === 'OFFRE');
const enc2 = STB.decoderListingTb(lst({ price: 1000n, start: T0, end: T0 + 86400n, id: 9n, bidder: BIDDER, bid: 1000n }));
t('next minimum = +5 %: 1050', STB.offreMinimaleTb(enc2) === 1050n);
t('1049 refused, 1050 accepted', STB.pinsEnchereTb(enc2, { montant: 1049n, maintenant: Number(T0) }).ok === false && STB.pinsEnchereTb(enc2, { montant: 1050n, maintenant: Number(T0) }).ok === true);
t('tiny bid: strictly above (10 -> 11)', STB.offreMinimaleTb({ price: 1n, bid: 10n }) === 11n);
t('after the end: refused', STB.pinsEnchereTb(enc, { montant: 5000n, maintenant: Number(T0 + 86400n) }).code === 'FINIE');
t('a fixed-price listing is not an auction', STB.pinsEnchereTb(fixe, { montant: P, maintenant: 1 }).code === 'PLUS_EN_ENCHERE');
let thr4 = false; try { STB.appelAcheterTb(K, 1n, 0n, P); } catch (_) { thr4 = true; } t('listing id 0 is never sent', thr4);
let thr5 = false; try { STB.appelAcheterTb(K, 1n, 1n << 64n, P); } catch (_) { thr5 = true; } t('a listing id above uint64 is never sent', thr5);
t('list(tokenId, TBLOCK, price)', STB.appelMettreEnVenteTb(K, 3n, TB, P).data === '0x28f251b3' + mot(3n) + adrMot(TB) + mot(P));
t('startAuction(tokenId, TBLOCK, minBid, 1 day)', STB.appelOuvrirEnchereTb(K, 3n, TB, P, 86400n).data === '0x331d9cd1' + mot(3n) + adrMot(TB) + mot(P) + mot(86400n));

/* ── (D) copy ── */
console.log('(D) copy');
t('"$1 in TBLOCK (≈ N TBLOCK)" from the stored price', STB.prixMintTexte({ usdE18: 10n ** 18n, quote: QUOTE }) === '$1 in TBLOCK (≈ 163,586.97 TBLOCK)', STB.prixMintTexte({ usdE18: 10n ** 18n, quote: QUOTE }));
t('quote not read: no figure', STB.prixMintTexte({ usdE18: 10n ** 18n, quote: null }) === '$1 in TBLOCK');
t('nothing read: no dollar figure either', STB.prixMintTexte({}) === 'TBLOCK');
t('$2.5', STB.prixMintTexte({ usdE18: 25n * 10n ** 17n, quote: 10n ** 18n }) === '$2.5 in TBLOCK (≈ 1 TBLOCK)');
t('small amounts', STB.tblockTexte(123456789000000n) === '0.000123' && STB.tblockTexte(1n) === '< 0.000001' && STB.tblockTexte(0n) === '0');
const ecrans = [STB.prixMintTexte({ usdE18: 10n ** 18n, quote: QUOTE }), STB.phrasePaiementSkin(true), STB.phraseJeuxAvecSkins(PHRASE_JEUX, true),
  ...['MINT', 'ACHETER', 'ENCHERIR'].flatMap((g) => Object.values(STB.ERR_TB).map((s) => STB.messageErreurTb('execution reverted 0x' + s + '00', g))),
  relist.raison, STB.pinsEnchereTb(enc2, { montant: 1n, maintenant: Number(T0) }).raison, ...pm.appels.map((c) => c.nom), ca.nom, ce.nom,
  ...Object.values(g1)];
/* the new app copy: quoted strings of bcMintSkinTblock and of the TBLOCK branch, comments left out */
const fn = app.slice(app.indexOf('async function bcMintSkinTblock'), app.indexOf('async function bcAcheterSkin'));
const quoted = (code) => (code.split('\n').filter((l) => !/^\s*(\/\*|\*)/.test(l)).join('\n').match(/'[^'\n]*'/g) || []);
const ecransApp = [...quoted(fn), ...quoted(app.slice(app.indexOf('const SKIN_TB = STB.'), app.indexOf("if (SKIN_TB) { skinTbPoserPrix();")))];
t('the new app copy was found (the probe reads something)', fn.length > 1000 && ecransApp.length > 20, String(ecransApp.length));
const INTERDITS = /real money|\bV3\b|deployed|under review|not deployed|\bv2\b|\bNFT\b/i;
const fautifs = [...ecrans, ...ecransApp].filter((x) => INTERDITS.test(String(x)));
t('no "real money", no internal words on screen', fautifs.length === 0, JSON.stringify(fautifs));
t('every revert of section 4 has its sentence', Object.keys(STB.ERR_TB).every((k) => STB.messageErreurTb('0x' + STB.ERR_TB[k], 'MINT')) && STB.messageErreurTb('nothing known') === null);
t('AboveYourCap is read by call', /price moved/.test(STB.messageErreurTb('0x39971d96', 'MINT')) && /above what you accepted/.test(STB.messageErreurTb('0x39971d96', 'ACHETER')));

/* ── (E) selectors ── */
console.log('(E) selectors against the compiled ABI');
let abi = null;
try { abi = JSON.parse(readFileSync('D:/tmp/forge-skins-tblock/out/BlockSkinsTB.sol/BlockSkinsTB.json', 'utf8')); } catch (e) { abi = null; }
t('the compiled ABI was read', !!(abi && abi.methodIdentifiers));
if (abi) {
  const sigs = { mint: 'mint(address,uint64,uint256)', buy: 'buy(uint256,uint64,uint256)', bid: 'bid(uint256,uint64,uint256)', listingOf: 'listingOf(uint256)',
    mintPrice: 'mintPrice()', MINT_USD_E18: 'MINT_USD_E18()', TBLOCK: 'TBLOCK()', FEE_BPS: 'FEE_BPS()', DEST: 'DEST()', list: 'list(uint256,address,uint256)',
    startAuction: 'startAuction(uint256,address,uint256,uint256)', approve: 'approve(address,uint256)' };
  for (const [k, s] of Object.entries(sigs)) t(k + ' = ' + s + ' (' + STB.SEL_TB[k] + ')', abi.methodIdentifiers[s] === STB.SEL_TB[k], abi.methodIdentifiers[s]);
  t('allowance = the ERC-20 one', selecteur('allowance(address,address)') === STB.SEL_TB.allowance);
  const errs = (abi.abi || []).filter((x) => x.type === 'error').map((x) => x.name + '(' + x.inputs.map((i) => i.type).join(',') + ')');
  for (const [k, s] of Object.entries(STB.ERR_TB)) {
    const sig = errs.find((e) => e.startsWith(k + '('));
    t('error ' + (sig || k) + ' = ' + s, !!sig && selecteur(sig) === s, sig && selecteur(sig));
  }
}

/* ── (F) the wiring ── */
console.log('(F) app.html and serveur-web.js');
t('served (absent = 404 = the app module dead)', srv.includes("'skins-tblock.js',"));
t('app imports it', app.includes("import * as STB from './skins-tblock.js';") && app.includes("import { VAULT_V3 as STB_VAULT_V3 } from './economie-v3.js';"));
t('VAULT_V3 is exported where it is imported from', /export const VAULT_V3 = /.test(lire('economie-v3.js')));
t('SKIN_TB exists only when the switch is set', app.includes('const SKIN_TB = STB.skinsTblockActif() ? {'));
t('the mint branches to TBLOCK only when set, the USDC path below unchanged', app.includes("if (typeof SKIN_TB !== 'undefined' && SKIN_TB) return bcMintSkinTblock(s);") && app.includes("selecteur('MINT_PRICE()')"));
t('the TBLOCK mint builds its calls with appelsMintTb and reads TBLOCK() first', fn.includes('STB.appelsMintTb(') && fn.indexOf('SEL_TB.TBLOCK') < fn.indexOf('SEL_TB.mintPrice') && fn.includes('tbC !== tb'));
const br = app.slice(app.indexOf("if (typeof STB !== 'undefined' && STB.estSkinsTblock(K)) {"), app.indexOf('const p = partage(montant);'));
t('the buy/bid branch was found (the probe reads something)', br.length > 500, String(br.length));
t('buy/bid: ONE listingOf read, pins, then the new calls; else the old calls', br.includes('STB.appelListingTb(s.tokenId)') && br.includes('STB.pinsAchatTb(lst, { prixMontre: montant })')
  && br.includes('STB.appelAcheterTb(K, s.tokenId, pin.listingId, pin.maxPrice)') && br.includes('STB.appelEncherirTb(K, s.tokenId, pin.listingId, pin.montant)')
  && br.includes('} else appels.push(genre === \'ACHETER\' ? appelAcheter(s.tokenId, s.devise, montant, K) : appelEncherir(s.tokenId, s.devise, montant, K));'));
t('a listing that changed is never retried automatically', !/pin\.nouveau/.test(br));
t('the sell form offers TBLOCK only for a TBLOCK skin', app.includes('const offertes = enTb ? bcDeviseTb() : bcDevisesOffertes();'));
t('the help text and the panel label follow the switch', app.includes("d: SKIN_TB ? 'In the control panel") && app.includes("'trying it on · ' + skinPrixTexte()"));
t('amounts in TBLOCK are written as TBLOCK (bcMontantSkin), with no stock estimate', app.includes("(typeof SKIN_TB !== 'undefined' && SKIN_TB ? bcDeviseTb()[String(devise).toLowerCase()] : undefined)")
  && app.includes("if (typeof SKIN_TB !== 'undefined' && SKIN_TB && bcDeviseTb()[k]) return '';"));
t('skinPrixTexte is today\'s SKIN_MINT_TEXTE when null', app.includes('const skinPrixTexte = () => (SKIN_TB ? STB.prixMintTexte(SKIN_TB) : SKIN_MINT_TEXTE);'));
/* the top-level uses (the help list is built when the module runs); the others sit in functions called later, or behind typeof */
const iDecl = app.indexOf('const SKIN_TB = STB.'), iUse = [app.indexOf("d: SKIN_TB ? 'In the control panel"), app.indexOf("if (SKIN_TB) { skinTbPoserPrix();")];
t('the guarded uses in functions benches run alone', app.includes("const enTb = typeof SKIN_TB !== 'undefined' && !!SKIN_TB && STB.estSkinsTblock(s.contrat);")
  && app.includes("(typeof SKIN_TB !== 'undefined' && SKIN_TB) ? 'trying it on · ' + skinPrixTexte() : 'trying it on · ' + SKIN_MINT_TEXTE")
  && app.includes('const bcDevisesSkin = () => bc.devisesSkin || DEVISES_SKIN;'));
t('SKIN_TB is declared before its top-level uses (no TDZ)', iDecl > 0 && iUse.every((i) => i > iDecl), JSON.stringify([iDecl, ...iUse]));
t('the actif module adds the TBLOCK skins to the read lists', lire('blockskins-actif.js').includes('listesAvecSkinsTblock(LUS_AVANT_TB, SUITE_AVANT_TB)'));
t('skins-tblock.js imports nothing (it loads on fly-brain.html and life-block/ through guide-tour.js)', !/^\s*import\s/m.test(src));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
