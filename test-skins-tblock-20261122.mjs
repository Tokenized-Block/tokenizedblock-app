/* test-skins-tblock-20261122.mjs — skins paid in TBLOCK (skins-tblock.js, the BlockSkinsTB contract of D:\tmp\forge-skins-tblock).
 * CHECKS: (A) with SKINS_TBLOCK_ADDRESS = the deployed BlockSkinsTB (this release, address and block from its creation receipt): the
 *   helpers are active for it and only it, the guide cards say skins are paid in TBLOCK and "a skin" leaves what counts as play, the
 *   skins contract lists get it last with its block, the app's static sentences read as before; the helpers' `adr` parameter still gives
 *   the inert state; (B) the same modules loaded from temporary copies whose two switch lines are replaced whatever they hold: with null,
 *   every helper is inert and the guide cards are the earlier text; with a FAKE address, it alone is active; (C) the pins and the calldata
 *   (mint maxTblock, buy listingId + maxPrice, bid listingId) as APP-CHANGES.md section 2 computes them, byte for byte; (D) the copy
 *   ("$1 in TBLOCK (≈ N TBLOCK)", no "real money", no internal words); (E) every selector against the compiled ABI
 *   (out/BlockSkinsTB.sol/BlockSkinsTB.json) and the app's own keccak (encodeur.js); (F) app.html and serveur-web.js wire it, behind
 *   the switch; (G) the fees page Skin row ("$1 of TBLOCK", 10% / 90%, no USDC, the TBLOCK skins contract link; false figures are said;
 *   skinsTb null = the row of before), what counts as play (v3-live.js: no skin once live, a skin again in a null copy), the holders
 *   page line, the help sheet sentences of app.html.
 * DOES NOT PROVE: any call against the real contract (this file reads no chain), the page's async flows in a browser (bcMintSkinTblock and the
 *   bcActionMarche branch are only read as source here), what a node's error message looks like (messageErreurTb scans text). */
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as STB from './skins-tblock.js';
import * as G from './guide-tour.js';
/* PHRASE_JEUX here = the holders vault's own sentence, BEFORE the TBLOCK skins adjustment (v3-live.js now exports the adjusted one as
 *   PHRASE_JEUX: section G checks that one) */
import { PHRASE_JEUX_VAULT as PHRASE_JEUX } from './v3-live.js';
import * as V3L from './v3-live.js';
import * as FR from './frais-risques.js';
import { SKINS_TBLOCK_DEPLOIEMENT } from './skins-tblock-deploiement.js';
/* 2026-11-23 (switch V4): the skins on sale are BlockSkinsTB2 (K of the holders vault V4 pack), address and block from the receipts record */
import { ADDRESSES_PACK_V4, PACK_V4_DEPLOYE } from './economie-v4-pack-deploye.js';
import { readdirSync, copyFileSync } from 'node:fs';
import { BLOCKSKINS_LUS, BLOCKSKINS_SUITE, BLOCKSKINS } from './blockskins-actif.js';
import { selecteur } from './encodeur.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const app = lire('app.html'), srv = lire('serveur-web.js'), src = lire('skins-tblock.js');
const FAKE = '0x00000000000000000000000000000000000057b1';
const mot = (n) => BigInt(n).toString(16).padStart(64, '0');
const adrMot = (a) => a.slice(2).toLowerCase().padStart(64, '0');

/* ── (A) live: the switch set from the creation receipt ── */
console.log('(A) SKINS_TBLOCK_ADDRESS = the deployed BlockSkinsTB');
/* copied from the creation receipt of tx 0xd8c652196cb29c28d252897a34d88ceea0647cdc226cf9c0664098cf1728d214 (status 1) */
/* 2026-11-23: that BlockSkinsTB is RETIRED from sale (still read); the one on sale is K of the V4 pack, imported from its receipts record */
const RETIRE = '0xf98df878edadd5eaeb44fe1ac335fed75ed7bb20', RETIRE_BLOC = 60754899;
const LIVE = ADDRESSES_PACK_V4.K, LIVE_BLOC = PACK_V4_DEPLOYE.steps.find((e) => e.letter === 'K').block;
t('the retired contract and block are the ones skins-tblock.js keeps reading', STB.SKINS_TBLOCK_RETIRE === RETIRE && STB.SKINS_TBLOCK_RETIRE_BLOCK === RETIRE_BLOC
  && /^0x[0-9a-f]{40}$/.test(LIVE) && LIVE !== RETIRE && Number.isSafeInteger(LIVE_BLOC) && LIVE_BLOC > RETIRE_BLOC);
const PAYE = 'Skins are paid in TBLOCK; a resale or an auction is in TBLOCK too.';
t('the switch is the receipt address and block', STB.SKINS_TBLOCK_ADDRESS === LIVE && STB.SKINS_TBLOCK_BLOCK === LIVE_BLOC,
  JSON.stringify([STB.SKINS_TBLOCK_ADDRESS, STB.SKINS_TBLOCK_BLOCK]));
t('active: the deployed contract (any case) is the TBLOCK skins, no other contract is', STB.skinsTblockActif() === true && STB.estSkinsTblock(LIVE) === true
  && STB.estSkinsTblock(LIVE.toUpperCase().replace('0X', '0x')) === true && STB.estSkinsTblock(BLOCKSKINS) === false && STB.estSkinsTblock(FAKE) === false && STB.estSkinsTblock(RETIRE) === false);
t('with adr = null every helper is inert (the earlier state, still reachable)', STB.skinsTblockActif(null) === false && STB.estSkinsTblock(LIVE, null) === false
  && STB.phraseJeuxAvecSkins(PHRASE_JEUX, false) === PHRASE_JEUX && STB.phrasePaiementSkin(false) === '');
const jeuLive = STB.phraseJeuxAvecSkins(PHRASE_JEUX);
t('the play sentence: "a skin" leaves the list, the TBLOCK sentence is added', jeuLive === STB.phraseJeuxAvecSkins(PHRASE_JEUX, true) && jeuLive !== PHRASE_JEUX
  && !/\ba skin\b/.test(jeuLive) && jeuLive.endsWith(' A skin counts for the holders vault this week.') && STB.phrasePaiementSkin() === PAYE, jeuLive);
const avant = { lus: ['0xa', '0xb'], suite: [{ contrat: '0xa', bloc: 1 }, { contrat: '0xb', bloc: 2 }] };
const vif = STB.listesAvecSkinsTblock(avant.lus, avant.suite);
t('the TBLOCK skins come last in both lists, with their receipt block, the retired one just before', vif.lus.join() === '0xa,0xb,' + RETIRE + ',' + LIVE && vif.suite.length === 4
  && JSON.stringify(vif.suite.slice(0, 2)) === JSON.stringify(avant.suite) && vif.suite[2].contrat === RETIRE && vif.suite[2].bloc === RETIRE_BLOC
  && vif.suite[3].contrat === LIVE && vif.suite[3].bloc === LIVE_BLOC, JSON.stringify(vif));
t('with adr = null the contract lists are unchanged', JSON.stringify(STB.listesAvecSkinsTblock(avant.lus, avant.suite, null, null)) === JSON.stringify(avant));
const nLive = BLOCKSKINS_LUS.filter((x) => x === LIVE).length;
t('blockskins-actif reads the TBLOCK skins LAST, once, with its block; the USDC active contract just before it, unchanged',
  nLive === 1 && BLOCKSKINS_LUS.length === BLOCKSKINS_SUITE.length && BLOCKSKINS_LUS[BLOCKSKINS_LUS.length - 1] === LIVE
  && BLOCKSKINS_SUITE[BLOCKSKINS_SUITE.length - 1].contrat === LIVE && BLOCKSKINS_SUITE[BLOCKSKINS_SUITE.length - 1].bloc === LIVE_BLOC
  && BLOCKSKINS_LUS[BLOCKSKINS_LUS.length - 2] === RETIRE && BLOCKSKINS_SUITE[BLOCKSKINS_SUITE.length - 2].bloc === RETIRE_BLOC
  && BLOCKSKINS_LUS[BLOCKSKINS_LUS.length - 3] === BLOCKSKINS && BLOCKSKINS !== LIVE, JSON.stringify(BLOCKSKINS_LUS));
const avantTb = { lus: BLOCKSKINS_LUS.slice(0, -1), suite: BLOCKSKINS_SUITE.slice(0, -1) };
t('blockskins-actif = the earlier lists + listesAvecSkinsTblock (no other change), and never twice', avantTb.lus.every((x, i) => BLOCKSKINS_SUITE[i].contrat === x)
  && JSON.stringify(STB.listesAvecSkinsTblock(avantTb.lus, avantTb.suite)) === JSON.stringify({ lus: BLOCKSKINS_LUS, suite: BLOCKSKINS_SUITE })
  && JSON.stringify(STB.listesAvecSkinsTblock(BLOCKSKINS_LUS, BLOCKSKINS_SUITE).lus) === JSON.stringify(BLOCKSKINS_LUS));
const ORIG = {
  app5: 'In Skin, the + opens the skins: the look your block wears on the map. Mint one, wear it, resell it.',
  app9: 'Rolls, slots, skins and Game of Life Block. ' + PHRASE_JEUX,
  misSkins: 'First, dress your block: looks it wears on the map, for sale.',
  misSemaine: PHRASE_JEUX,
  panSkin: 'Its looks: the + opens the skins — dress your block, wear one, resell it.',
};
/* 2026-11-22: the Play card is found by its title (the app tour gained an Autonomy card before it: it is card 10 now, not 9) */
const textes = (M) => ({ app5: M.TOUR_APP[4].texte, app9: M.TOUR_APP.find((c) => / · Play$/.test(c.titre)).texte, misSkins: M.TOURS_SECTIONS.missions[1].texte,
  misSemaine: M.TOURS_SECTIONS.missions[5].texte, panSkin: M.TOUR_PANNEAU.find((c) => c.titre === 'Skin').texte });
const cartes = (M) => [...M.TOUR_APP, ...M.TOUR_PANNEAU, ...Object.values(M.TOURS_SECTIONS).flat()];
const g1 = textes(G);
t('card 5 says skins are paid in TBLOCK', g1.app5 === ORIG.app5 + ' ' + PAYE, g1.app5);
t('the Skins card says it', g1.misSkins === ORIG.misSkins + ' ' + PAYE, g1.misSkins);
t('the panel Skin card says it', g1.panSkin === ORIG.panSkin + ' ' + PAYE, g1.panSkin);
t('card 9: a skin is no longer listed as play', g1.app9 === 'Rolls, slots, skins and Game of Life Block. ' + jeuLive && !/a skin[,. ]/.test(g1.app9.replace('Rolls, slots, skins and', '')), g1.app9);
t('card 9 keeps every other game', ['a heart', 'a TAM art', 'a Game of Life Block entry'].every((x) => g1.app9.includes(x)), g1.app9);
t('This week card: same sentence', g1.misSemaine === jeuLive, g1.misSemaine);
t('only the three skin cards carry the payment sentence', cartes(G).filter((c) => c.texte.includes(PAYE)).length === 3);
/* the static sentences render the same text as before (the span only wraps the same words) */
const strip = (h) => h.replace(/<[^>]+>/g, '');
const phr = app.match(/<p class="titre jeuTitre" style="font-size:15px;margin-top:2px">Mint a skin for .*?<\/p>/);
t('the Market sentence reads as before', phr && strip(phr[0]) === 'Mint a skin for  — it buys TBLOCK for the holders — dress your block, resell it at a fixed price or in an auction.', phr && strip(phr[0]));
const phr2 = app.match(/<p class="titre jeuTitre" style="font-size:16px">Mint a skin for .*?<\/p>/);
t('the Game sentence reads as before', phr2 && strip(phr2[0]) === 'Mint a skin for  — it buys TBLOCK for the holders — dress your block, resell it at a fixed price or in an auction.');

/* ── (B) the same modules from temporary copies: the switch back at null (the earlier release), then a fake address ── */
console.log('(B) copies: SKINS_TBLOCK_ADDRESS = null, then a fake address');
/* the two lines are replaced whatever they hold today (never a match on one exact value that would silently stop matching) */
const RE_ADR = /^export const SKINS_TBLOCK_ADDRESS = [^;\n]*;$/m, RE_BLOC = /^export const SKINS_TBLOCK_BLOCK = [^;\n]*;$/m;
const copie = (adrLigne, blocLigne) => src.replace(RE_ADR, () => adrLigne).replace(RE_BLOC, () => blocLigne);
const charger = async (s) => {
  const dir = mkdtempSync(join(tmpdir(), 'skins-tb-'));
  try {
    writeFileSync(join(dir, 'skins-tblock.js'), s);
    writeFileSync(join(dir, 'v3-live.js'), lire('v3-live.js'));
    writeFileSync(join(dir, 'economie-v4-pack-deploye.js'), lire('economie-v4-pack-deploye.js'));
    writeFileSync(join(dir, 'guide-tour.js'), lire('guide-tour.js'));
    return { S: await import(pathToFileURL(join(dir, 'skins-tblock.js')).href), G: await import(pathToFileURL(join(dir, 'guide-tour.js')).href) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
};
t('both switch lines are found once in the source', (src.match(new RegExp(RE_ADR.source, 'gm')) || []).length === 1 && (src.match(new RegExp(RE_BLOC.source, 'gm')) || []).length === 1);
const s0 = copie('export const SKINS_TBLOCK_ADDRESS = null;', 'export const SKINS_TBLOCK_BLOCK = null;');
t('the null copy really carries null (the stimulus)', s0 !== src && s0.includes('export const SKINS_TBLOCK_ADDRESS = null;') && s0.includes('export const SKINS_TBLOCK_BLOCK = null;')
  && !s0.includes("SKINS_TBLOCK_ADDRESS = '" + LIVE + "'"));
const { S: S0, G: G0 } = await charger(s0);
t('null copy: inactive', S0.SKINS_TBLOCK_ADDRESS === null && S0.SKINS_TBLOCK_BLOCK === null && S0.skinsTblockActif() === false && S0.estSkinsTblock(LIVE) === false && S0.estSkinsTblock(FAKE) === false);
t('null copy: the play sentence is today\'s', S0.phraseJeuxAvecSkins(PHRASE_JEUX) === PHRASE_JEUX && S0.phrasePaiementSkin() === '');
t('null copy: the contract lists are unchanged', JSON.stringify(S0.listesAvecSkinsTblock(avant.lus, avant.suite)) === JSON.stringify(avant)
  && JSON.stringify(S0.listesAvecSkinsTblock(avantTb.lus, avantTb.suite)) === JSON.stringify(avantTb));
const g0 = textes(G0);
for (const k of Object.keys(ORIG)) t('null copy: guide card ' + k + ' is the earlier text', g0[k] === ORIG[k], JSON.stringify(g0[k]));
t('null copy: no guide card says TBLOCK pays a skin', !cartes(G0).some((c) => /paid in TBLOCK/.test(c.texte)));
const s1 = copie("export const SKINS_TBLOCK_ADDRESS = '" + FAKE + "';", 'export const SKINS_TBLOCK_BLOCK = 60700000;');
t('the fake copy really carries the fake address (the stimulus)', s1 !== src && s1.includes(FAKE) && s1.includes('= 60700000;') && !s1.includes("SKINS_TBLOCK_ADDRESS = '" + LIVE + "'"));
const { S: S1 } = await charger(s1);
t('active with the fake address, and only it', S1.skinsTblockActif() === true && S1.estSkinsTblock(FAKE.toUpperCase().replace('0X', '0x')) === true && S1.estSkinsTblock(BLOCKSKINS) === false && S1.estSkinsTblock(LIVE) === false);
for (const p of ['Every game counts as play for the holders vault this week: a heart, a TAM art, a skin, a Game of Life Block entry, a roll or a spin.',
  'Every game counts as play for the holders vault this week: a heart, a TAM art, a skin or a Game of Life Block entry.']) {
  const q = S1.phraseJeuxAvecSkins(p, true);
  t('play sentence without "a skin": ' + q, !/\ba skin\b/.test(q) && q.includes('a Game of Life Block entry'));
}
const l1 = S1.listesAvecSkinsTblock(avant.lus, avant.suite);
t('fake copy: the TBLOCK skins come last in both lists, with their block', l1.lus.join() === '0xa,0xb,' + RETIRE + ',' + FAKE && l1.suite[3].contrat === FAKE && l1.suite[3].bloc === 60700000);
t('never twice', S1.listesAvecSkinsTblock(l1.lus, l1.suite).lus.length === 4);
const lReel = S1.listesAvecSkinsTblock(avantTb.lus, avantTb.suite);
t('on the real earlier lists: earlier contracts kept in order, then the new one', lReel.lus.slice(0, -1).join() === avantTb.lus.join() && lReel.lus[lReel.lus.length - 1] === FAKE);

/* ── (C) pins and calldata ── */
console.log('(C) pins and calldata');
const K = FAKE, TB = '0xb200000000000000000000ba9bf8330307f8830e' /* economie.js:8 */, BLOCK = '0x1111111111111111111111111111111111111111';
const QUOTE = 163586974493800046583124n; /* SPEC.md 3, fork block 60634801 */
t('maxTblock = the quote shown (default)', STB.maxTblockMint(QUOTE) === QUOTE);
t('maxTblock with a stated +0.5 %', STB.maxTblockMint(QUOTE, 50n) === (QUOTE * 10050n) / 10000n);
let thr = false; try { STB.maxTblockMint(0n); } catch (_) { thr = true; } t('no quote = no mint', thr);
const RECETTE = 0x123456789n;
/* 2026-11-23 (switch V4): the app's mint batch caps at the quote + 2 % (MARGE_MINT_BPS); the contract still pulls only what is due */
const CAP = (QUOTE * 10200n) / 10000n;
t('the mint margin is 2 %', STB.MARGE_MINT_BPS === 200n && STB.maxTblockMint(QUOTE, STB.MARGE_MINT_BPS) === CAP);
const pm = STB.appelsMintTb({ contrat: K, tblock: TB, block: BLOCK, recette: RECETTE, quote: QUOTE, autorise: 0n });
t('mint batch: exact approve then mint, capped at the quote + 2 %', pm.appels.length === 2 && pm.maxTblock === CAP);
t('approve(skins, maxTblock) on TBLOCK, exact', pm.appels[0].to === TB && pm.appels[0].data === '0x095ea7b3' + adrMot(K) + mot(CAP) && pm.appels[0].value === '0x0');
t('mint(block, recipe, maxTblock) raw data', pm.appels[1].to === K && pm.appels[1].data === '0x7fe7adfc' + adrMot(BLOCK) + mot(RECETTE) + mot(CAP), pm.appels[1].data);
t('allowance already covering: the mint alone', STB.appelsMintTb({ contrat: K, tblock: TB, block: BLOCK, recette: RECETTE, quote: QUOTE, autorise: CAP }).appels.length === 1
  && STB.appelsMintTb({ contrat: K, tblock: TB, block: BLOCK, recette: RECETTE, quote: QUOTE, autorise: QUOTE }).appels.length === 2);
t('a stated margin of 0 still gives the quote itself', STB.appelsMintTb({ contrat: K, tblock: TB, block: BLOCK, recette: RECETTE, quote: QUOTE, slackBps: 0n }).maxTblock === QUOTE);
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
/* 2026-11-23: SKINS_TB_ABI may point at BlockSkinsTB2 (the V4 pack's skins: the same selectors) */
try { abi = JSON.parse(readFileSync(process.env.SKINS_TB_ABI || 'D:/tmp/forge-skins-tblock/out/BlockSkinsTB.sol/BlockSkinsTB.json', 'utf8')); } catch (e) { abi = null; }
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
/* 2026-11-23: it imports ONE pure module, the V4 receipts record (it loads on fly-brain.html and life-block/ through /tour-*.js, from the root) */
t('skins-tblock.js imports only the V4 receipts record, which imports nothing and is served', (src.match(/^\s*import\s/gm) || []).length === 1
  && src.includes("from './economie-v4-pack-deploye.js';") && !/^\s*import\s/m.test(lire('economie-v4-pack-deploye.js')) && srv.includes("'economie-v4-pack-deploye.js'"));

/* ── (G) 2026-11-22: every other screen that described a skin as paid in USDC, or as play for the holders vault ── */
console.log('(G) the fees page, what counts as play, the holders page, the help sheet');
const texte = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const param = (nom) => SKINS_TBLOCK_DEPLOIEMENT.parametres.find((p) => p.nom === nom).valeur;
const C = FR.CHIFFRES, tbC = C.skinsTb;
t('fees page figures: the live contract, $1, 10 %, 6 h, the 90 % destination is the holders vault (all from the record\'s arguments)',
  !!tbC && tbC.adresse === LIVE && tbC.usdE18 === BigInt(param('mintUsdE18')) && tbC.usdE18 === 10n ** 18n && tbC.feeBps === BigInt(param('feeBps')) && tbC.feeBps === 1000n
  && tbC.maxPriceAgeS === 21600 && tbC.versVault === true, JSON.stringify(tbC, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
const html = FR.rendre(C, null), page = texte(html);
const rang = (h) => (h.match(/<tr><th scope="row">Skin<\/th>[^]*?<\/tr>/) || [''])[0];
const row = texte(rang(html)).trim();
t('the Skin row was found (the probe reads something)', row.length > 200, row);
t('Skin row: "$1 of TBLOCK", paid in TBLOCK at the hearts\' price', row.startsWith('Skin $1 of TBLOCK Paid in TBLOCK from your wallet: $1 at the on-chain TBLOCK price.'), row);
t('Skin row: 10% to TokenizedBlock, 90% to the holders vault', row.includes(' 10% of the TBLOCK goes to TokenizedBlock, 90% to the holders vault. '), row);
t('Skin row: resale and auction in TBLOCK, 10% of each sale', row.includes('A resale (fixed price or auction) is in TBLOCK too: the contract takes 10% of each sale for TokenizedBlock; the seller gets the rest.'), row);
t('Skin row: no USDC, no router, nothing bought on a pool', !/USDC/i.test(row) && !/router/i.test(row) && !/buys TBLOCK/.test(row), row);
t('Skin row: nothing is burned, earlier skins stay owned, not a play', row.includes('Nothing is burned.') && row.includes('Skins minted earlier stay yours, each on its own contract and market.')
  && row.endsWith('A skin counts for the holders vault this week.'), row);
t('Skin row: the cap and the price age', row.includes('the contract never takes more than that amount; a mint is refused while that price is more than 6 hours old.'), row);
t('the page has no USDC skin row left', !/Skin 1 USDC/.test(page) && !/Skin 10 USDC/.test(page) && (html.match(/<th scope="row">Skin<\/th>/g) || []).length === 1);
const note = (h) => (h.match(/<p class="note source">[^]*?<\/p>/) || [''])[0];
t('the Skins link is the TBLOCK skins contract, not the earlier one', note(html).includes('Skins: <a href="https://basescan.org/address/' + LIVE + '"') && !note(html).includes(BLOCKSKINS), note(html));
t('the vault row and the router risk no longer name skins', page.includes('the TBLOCK their TAM art mints bought') && !page.includes('TAM art and skin mints bought')
  && page.includes('A router payment can be refused. TAM art payments buy TBLOCK in the same transaction; if the pools moved') && !page.includes('TAM art and skin payments'));
t('the fee wallet of the record is not on the page', !html.toLowerCase().includes(String(param('feeWallet')).toLowerCase()));
/* the fees page now imports the record and the vault address: both must be served (absent = 404 = the whole fees page dead) */
/* 2026-12-04: comments are cut out first: an apostrophe in one ("Upgrade's") shifted every pair of quotes and lost 107 names */
const SERVIS = new Set([...(srv.match(/const SERVIS\s*=\s*\[([\s\S]*?)\];/) || ['', ''])[1].replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'([^']+)'/g)].map((m) => m[1]));
const fraisSrc = lire('frais-risques.js');
t('what frais-risques.js imports for the TBLOCK skins is served', SERVIS.size > 100 && fraisSrc.includes("from './skins-tblock-deploiement.js';") && fraisSrc.includes("from './economie-v3.js';")
  && ['frais-risques.js', 'skins-tblock.js', 'skins-tblock-deploiement.js', 'economie-v3.js', 'v3-live.js'].every((f) => SERVIS.has(f)), String(SERVIS.size));
/* the figures follow their source: false ones must be said */
const faux = FR.rendre({ ...C, skinsTb: { adresse: FAKE, usdE18: 25n * 10n ** 17n, feeBps: 700n, maxPriceAgeS: 7200, versVault: false } }, null), rowF = texte(rang(faux)).trim();
t('false figures are said: $2.5, 7% / 93%, 2 hours, the destination not named a vault, the fake link', rowF.startsWith('Skin $2.5 of TBLOCK Paid in TBLOCK from your wallet: $2.5 at')
  && rowF.includes(' 7% of the TBLOCK goes to TokenizedBlock, 93% to the address fixed in the skins contract. ') && rowF.includes('the contract takes 7% of each sale')
  && rowF.includes('more than 2 hours old') && !rowF.includes('holders vault. Nothing') && note(faux).includes('/address/' + FAKE + '"'), rowF);
/* the inert path: the same module with no TBLOCK skins says what it said before */
const sans = FR.rendre({ ...C, skinsTb: null }, null), rowS = texte(rang(sans)).trim(), pageS = texte(sans);
t('skinsTb null: the Skin row of before (USDC through the router), its contract link, the sentences of before',
  rowS.startsWith('Skin 1 USDC Paid through the TBLOCK payment router, like TAM art: 10% (0.10 USDC) stays USDC for TokenizedBlock') && !/paid in TBLOCK/i.test(rowS)
  && note(sans).includes('/address/' + BLOCKSKINS + '"') && !note(sans).includes(LIVE) && pageS.includes('TAM art and skin payments buy TBLOCK in the same transaction') && pageS.includes('TAM art and skin mints bought'), rowS);
t('skinsTblockDepuis: null without an address; the record\'s own arguments with one; a record without an argument throws',
  FR.skinsTblockDepuis(null) === null && FR.skinsTblockDepuis(FAKE).adresse === FAKE && FR.skinsTblockDepuis(FAKE).feeBps === 1000n
  && FR.skinsTblockDepuis(RETIRE, undefined, FAKE).versVault === false && FR.skinsTblockDepuis(RETIRE, undefined, param('dest')).versVault === true
  && FR.skinsTblockDepuis(LIVE, undefined, FAKE).versVault === true && FR.skinsTblockDepuis(LIVE).adresse === LIVE
  && (() => { try { FR.skinsTblockDepuis(RETIRE, { parametres: SKINS_TBLOCK_DEPLOIEMENT.parametres.filter((p) => p.nom !== 'feeBps') }); return false; } catch (e) { return /feeBps/.test(e.message); } })());
t('texteSkinFrais refuses a share above 100 % and a price age that is not whole seconds', [{ usdE18: 1n, feeBps: 10001n }, { usdE18: 10n ** 18n, feeBps: 1000n, maxPriceAgeS: 0 }, { usdE18: 0n, feeBps: 1000n }]
  .every((a) => { try { STB.texteSkinFrais(a); return false; } catch (_) { return true; } }));
/* what counts as play: v3-live.js is the one source of app.html, holders.html, the claim and lock cards */
const SUF = 'A skin counts for the holders vault this week.';
t('PHRASE_JEUX (the one every screen shows) = the vault\'s sentence without "a skin" + the TBLOCK sentence, said once', V3L.PHRASE_JEUX === jeuLive && V3L.PHRASE_JEUX.endsWith(' ' + SUF)
  && V3L.PHRASE_JEUX.split(SUF).length === 2 && STB.phraseJeuxAvecSkins(V3L.PHRASE_JEUX, true) === V3L.PHRASE_JEUX && STB.SKINS_PAS_UN_JEU === SUF, V3L.PHRASE_JEUX);
t('the vault\'s own sentence still lists a skin (the probe of the line above)', /\ba skin\b/.test(V3L.PHRASE_JEUX_VAULT));
t('JEU_UN, JEU_HEBDO, JEUX_COURT: no skin, every other game kept', [V3L.JEU_UN, V3L.JEU_HEBDO, V3L.JEUX_COURT].every((x) => !/skin/i.test(x))
  && V3L.JEU_UN === 'a heart, a TAM art, a Game of Life Block entry, a roll or a spin' && V3L.JEU_HEBDO === 'a TAM art, a Game of Life Block entry, a roll or a spin'
  && V3L.JEUX_COURT === 'hearts, TAM art, Game of Life Block, rolls and spins', JSON.stringify([V3L.JEU_UN, V3L.JEU_HEBDO, V3L.JEUX_COURT]));
t('jeuxSansSkins: only the skin entry leaves, and only when active', STB.jeuxSansSkins(['a heart', 'a skin', 'a roll'], true).join() === 'a heart,a roll'
  && STB.jeuxSansSkins(['hearts', 'skins'], true).join() === 'hearts' && STB.jeuxSansSkins(['a heart', 'a skin'], false).join() === 'a heart,a skin');
t('card 9 of the guide still says it once (guide-tour.js adjusts an already adjusted sentence)', g1.app9.split(SUF).length === 2 && g1.misSemaine === V3L.PHRASE_JEUX);
/* a whole copy of the modules with the switch at null: every list names a skin again, the fees page is the one of before */
{
  const dir = mkdtempSync(join(tmpdir(), 'skins-tb-tout-'));
  try {
    const ICI = new URL('.', import.meta.url);
    for (const f of readdirSync(ICI)) if (/\.(js|json)$/.test(f) && !/\.mut/.test(f)) copyFileSync(new URL(f, ICI), join(dir, f));
    writeFileSync(join(dir, 'skins-tblock.js'), s0);
    const V0 = await import(pathToFileURL(join(dir, 'v3-live.js')).href), F0 = await import(pathToFileURL(join(dir, 'frais-risques.js')).href);
    t('null copy: PHRASE_JEUX is the vault\'s sentence, the lists name a skin', V0.PHRASE_JEUX === PHRASE_JEUX && V0.PHRASE_JEUX === V0.PHRASE_JEUX_VAULT
      && V0.JEU_UN === 'a heart, a TAM art, a skin, a Game of Life Block entry, a roll or a spin' && V0.JEU_HEBDO === 'a TAM art, a skin, a Game of Life Block entry, a roll or a spin'
      && V0.JEUX_COURT === 'hearts, TAM art, skins, Game of Life Block, rolls and spins', JSON.stringify([V0.PHRASE_JEUX, V0.JEU_UN, V0.JEU_HEBDO, V0.JEUX_COURT]));
    const h0 = F0.rendre(F0.CHIFFRES, null);
    t('null copy: the fees page has no TBLOCK skins figures and is exactly the page with skinsTb null', F0.CHIFFRES.skinsTb === null && h0 === sans && texte(rang(h0)).trim() === rowS);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
/* the holders page line */
const HL = STB.ligneSkinHolders({ usdE18: 10n ** 18n, feeBps: 1000n, vault: true });
const CPT = '; a skin counts for the holders vault this week';
t('holders line: $1, 10% / 90% to the holders vault, counts for the vault', HL === 'a skin is paid in TBLOCK: $1 at the on-chain TBLOCK price, 10% for TokenizedBlock and 90% for the holders vault' + CPT, HL);
t('holders line: figures not read are left out; a destination that is not the vault is not named one', STB.ligneSkinHolders() === 'a skin is paid in TBLOCK' + CPT
  && STB.ligneSkinHolders({ usdE18: 10n ** 18n }) === 'a skin is paid in TBLOCK: $1 at the on-chain TBLOCK price' + CPT
  && STB.ligneSkinHolders({ feeBps: 1000n, vault: false }) === 'a skin is paid in TBLOCK, 10% for TokenizedBlock and 90% for the address fixed in the skins contract' + CPT
  && STB.ligneSkinHolders({ usdE18: 0n, feeBps: 20000n }) === 'a skin is paid in TBLOCK' + CPT);
const hol = lire('holders.html');
t('holders.html: the line follows the switch, its figures are read on the skins contract, the line of before is kept', hol.includes("import * as STB from './skins-tblock.js';")
  && hol.includes('R && STB.skinsTblockActif() ?') && hol.includes('STB.ligneSkinHolders(R.skinTb || {})') && hol.includes('tbLit(STB.SEL_TB.MINT_USD_E18), tbLit(STB.SEL_TB.FEE_BPS), tbLit(STB.SEL_TB.DEST)')
  && hol.includes(": R ? ['🎨', 'TAM art and skins', 'a TAM art mint is ' + usdc(R.prixTam) + ', a skin ' + usdc(R.prixSkin) + ', paid through the TBLOCK payment router: '"));
/* the help sheet and the holders vault card of app.html: the words of before stay in the page, the TBLOCK ones are set only when SKIN_TB */
const poser = app.slice(app.indexOf('function skinTbPoserPrix() {'), app.indexOf('async function skinTbLirePrix() {'));
t('app.html: the sentences of before are still the static text', app.includes('<span class="skinPaieAide">When you pay for TAM art or a skin in USDC, most of it buys TBLOCK for the holders\' vault. Hearts are paid in TBLOCK.</span>')
  && app.includes('<li>Give it a skin ($1<span class="skinEnTb"></span>), or put it in the Game of Life Block ($2 in TBLOCK).</li>')
  && app.includes('<span class="skinVaultAide">Every TAM art and skin mint, and the Spin\'s dev share, send the TBLOCK they buy here.</span>'));
t('app.html: with the switch set they say a skin is paid in TBLOCK (set in skinTbPoserPrix, which returns at once when SKIN_TB is null)', poser.includes('if (!SKIN_TB) return;')
  && poser.indexOf('if (!SKIN_TB) return;') < poser.indexOf('.skinPaieAide')
  && poser.includes("'When you pay for TAM art in USDC, most of it buys TBLOCK for the holders\\' vault. Hearts and skins are paid in TBLOCK.'")
  && poser.includes("querySelectorAll('.skinEnTb')) e.textContent = ' in TBLOCK';")
  && poser.includes("'Every TAM art mint, and the Spin\\'s dev share, send the TBLOCK they buy here. Skins are paid in TBLOCK: the mint card shows the part that comes here.'"), poser);
t('app.html: the play sentence of the Game strip comes from v3-live.js, once, on #jeuEligible', app.includes("const jeuEl = document.getElementById('jeuEligible'); if (jeuEl) jeuEl.textContent = PHRASE_JEUX;")
  && app.includes("for (const je of document.querySelectorAll('.jeuUn')) je.textContent = JEU_UN;"));
const neufs = [row, HL, STB.ligneSkinHolders(), V3L.PHRASE_JEUX, V3L.JEU_UN, V3L.JEU_HEBDO, V3L.JEUX_COURT, ...quoted(poser)];
t('the new copy: no "real", no internal words, no fee address', neufs.length > 10 && neufs.every((x) => !INTERDITS.test(String(x)) && !/\breal\b|keeper|R6-1/i.test(String(x)) && !/0x[0-9a-f]{40}/i.test(String(x))),
  JSON.stringify(neufs.filter((x) => INTERDITS.test(String(x)) || /\breal\b|keeper|R6-1/i.test(String(x)))));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
