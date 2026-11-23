/* skins-tblock.js — 2026-11-22 (the owner: "Mint a skin · $1 payable in USDC makes no sense: skins must be bought with TBLOCK").
 *   The page side of BlockSkinsTB (D:\tmp\forge-skins-tblock\contracts\BlockSkinsTB.sol, calls in its APP-CHANGES.md): skins minted,
 *   sold and auctioned in TBLOCK only.
 * ⛔ ONE switch: SKINS_TBLOCK_ADDRESS. While it is null (the contract is not on chain yet) NOTHING in the app changes: every helper below
 *   answers "inactive" and every caller keeps today's path. It is set (with SKINS_TBLOCK_BLOCK, the creation block of its receipt) only
 *   after the owner's own wallet deployed the contract and its immutables were read back (DEPLOY.md of the contract project).
 * Pure: one import (the receipts record), no network, nothing signed. The page reads the chain and its wallet signs. Selectors are checked against the
 *   compiled ABI by test-skins-tblock-20261122.mjs. */

/* 2026-11-23 (MISSION FOR GROK #2): skins are SOLD on BlockSkinsTB2 (K of the holders vault V4 pack): the same calls and selectors as
 *   BlockSkinsTB (mint / list / buy / bid / startAuction / settle), $1 in TBLOCK at the hearts' stored price, 90 % of the mint to the
 *   holders vault V4, which records it as play: "A skin counts for the holders vault this week." Its address and block are IMPORTED from
 *   the receipts record (economie-v4-pack-deploye.js, 2 KB, pure), never typed. The BlockSkinsTB of 2026-11-22 is RETIRED FROM SALE but
 *   stays read (its skins, listings and auctions): SKINS_TBLOCK_RETIRE, read just before K. */
import { ADDRESSES_PACK_V4, PACK_V4_DEPLOYE } from './economie-v4-pack-deploye.js';

/** the TBLOCK skins contract ON SALE, lowercase, or null (null: the app keeps its earlier skins contracts unchanged) */
export const SKINS_TBLOCK_ADDRESS = ADDRESSES_PACK_V4.K;
/** the block of its creation receipt (the app-wide skin numbering counts the previous contracts' skins up to it), or null */
export const SKINS_TBLOCK_BLOCK = PACK_V4_DEPLOYE.steps.find((e) => e.letter === 'K').block;
/** BlockSkinsTB (2026-11-22, deployed by the owner, tx 0xd8c652196cb29c28d252897a34d88ceea0647cdc226cf9c0664098cf1728d214, address and
 *  block copied from its receipt then): retired from sale, still read */
export const SKINS_TBLOCK_RETIRE = '0xf98df878edadd5eaeb44fe1ac335fed75ed7bb20';
export const SKINS_TBLOCK_RETIRE_BLOCK = 60754899;
/** the cap of a mint: the quote read now + 2 % (the contract still pulls only what is due) */
export const MARGE_MINT_BPS = 200n;
/** TBLOCK has 18 decimals (the contract only takes TBLOCK) */
export const TBLOCK_DEC = 18;

const ADR = /^0x[0-9a-f]{40}$/;
const bas = (x) => String(x || '').toLowerCase();
const mot = (n) => BigInt(n).toString(16).padStart(64, '0');
const adrMot = (a) => { const b = bas(a); if (!ADR.test(b)) throw new Error('a whole address is required'); return b.slice(2).padStart(64, '0'); };
const positif = (v, nom) => { let x; try { x = BigInt(v); } catch (_) { throw new Error(nom + ' must be raw integer units'); } if (x <= 0n) throw new Error(nom + ' must be above zero'); return x; };
const U64 = (1n << 64n) - 1n;

/** selectors of the calls and reads the page makes (forge inspect BlockSkinsTB methodIdentifiers) */
export const SEL_TB = Object.freeze({
  mint: '7fe7adfc', buy: 'b5d82c33', bid: 'd64e4611', listingOf: 'e3404981', mintPrice: '6817c76c', MINT_USD_E18: '7364fc5c',
  TBLOCK: '666eb02c', FEE_BPS: 'bf333f2c', DEST: '33808381', list: '28f251b3', startAuction: '331d9cd1', approve: '095ea7b3',
  allowance: 'dd62ed3e',
});
/** custom errors the page explains (APP-CHANGES.md section 4) */
export const ERR_TB = Object.freeze({
  ListingChanged: '996feec2', AboveYourCap: '39971d96', StalePrice: '2730eb48', NoPrice: 'c149905d', TransferFailed: '90b8ec18',
  NotListed: '665c1c57', IsAuction: '1b9360d9', NotAuction: '3fbfe96d', Ended: '477383f3', BidTooLow: 'a0d26eb6',
});

/** true when `adr` is a whole address: the TBLOCK skins are live in this release */
export function skinsTblockActif(adr = SKINS_TBLOCK_ADDRESS) { return ADR.test(bas(adr)); }
/** true when `contrat` is the TBLOCK skins contract (always false while it is not deployed) */
export function estSkinsTblock(contrat, adr = SKINS_TBLOCK_ADDRESS) { return skinsTblockActif(adr) && bas(contrat) === bas(adr); }

/** the skins contracts the app reads, oldest first: the earlier ones, then this one once deployed (never twice). `suite` gets the
 *  same entry with its creation block (null when not noted: the app then names the previous contract's skins by contract). */
export function listesAvecSkinsTblock(lus, suite, adr = SKINS_TBLOCK_ADDRESS, bloc = SKINS_TBLOCK_BLOCK) {
  const L = Array.from(lus || []), S = Array.from(suite || []);
  if (!skinsTblockActif(adr) || L.includes(bas(adr))) return { lus: L, suite: S };
  const b = Number.isSafeInteger(bloc) && bloc > 0 ? bloc : null;
  /* 2026-11-23: the retired BlockSkinsTB just before the one on sale (its skins keep their numbers and their market) */
  const r = bas(SKINS_TBLOCK_RETIRE), avecR = bas(adr) !== r && !L.includes(r);
  return { lus: [...L, ...(avecR ? [r] : []), bas(adr)],
    suite: [...S, ...(avecR ? [Object.freeze({ contrat: r, bloc: SKINS_TBLOCK_RETIRE_BLOCK })] : []), Object.freeze({ contrat: bas(adr), bloc: b })] };
}

/* ── amounts as the screen writes them ── */
const milliers = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** a raw TBLOCK amount (18 decimals) -> "163,586.97" (2 decimals, rounded down; under 1 TBLOCK: up to 6 decimals, never "0.00") */
export function tblockTexte(brut) {
  const v = BigInt(brut);
  if (v < 0n) throw new Error('an amount is never negative');
  const ent = v / 10n ** 18n, reste = v % 10n ** 18n;
  const nd = ent === 0n ? 6 : 2;
  const frac = reste.toString().padStart(18, '0').slice(0, nd).replace(/0+$/, '');
  if (ent === 0n && !frac && v > 0n) return '< 0.000001';
  return milliers(ent.toString()) + (frac ? '.' + frac : '');
}
/** MINT_USD_E18 (USD x 1e18) -> "1", "1.5", "0.25" (2 decimals at most, rounded down) */
export function usdTexteE18(e18) {
  const v = BigInt(e18);
  if (v <= 0n) throw new Error('a price is above zero');
  const ent = v / 10n ** 18n, frac = (v % 10n ** 18n).toString().padStart(18, '0').slice(0, 2).replace(/0+$/, '');
  return milliers(ent.toString()) + (frac ? '.' + frac : '');
}
/** THE mint price label every screen shows once the TBLOCK skins are live: "$1 in TBLOCK (≈ 163,586.97 TBLOCK)".
 *  usdE18 = MINT_USD_E18() read on chain, quote = mintPrice() read on chain (the hearts' stored price). Not read: the part that was
 *  not read is left out, never guessed ("$1 in TBLOCK", or just "TBLOCK" with neither: "Mint a skin for TBLOCK"). */
export function prixMintTexte({ usdE18 = null, quote = null } = {}) {
  let usd = null, n = null;
  try { if (usdE18 !== null && usdE18 !== undefined) usd = usdTexteE18(usdE18); } catch (_) { usd = null; }
  try { if (quote !== null && quote !== undefined && BigInt(quote) > 0n) n = tblockTexte(quote); } catch (_) { n = null; }
  if (!usd) return 'TBLOCK';
  return '$' + usd + ' in TBLOCK' + (n ? ' (≈ ' + n + ' TBLOCK)' : '');
}

/* ── the mint (APP-CHANGES.md 2, Mint) ── */
/** maxTblock = the quote shown (slackBps = 0, the default: never more than shown); a page that states "at most +s/100 %" may pass s */
export function maxTblockMint(quote, slackBps = 0n) {
  const q = positif(quote, 'the quote'), s = BigInt(slackBps);
  if (s < 0n || s > 1000n) throw new Error('the margin is 0 to 10 %');
  return (q * (10000n + s)) / 10000n;
}
const appelTb = (to, sel, args, nom) => ({ to: bas(to), data: '0x' + sel + args.join(''), value: '0x0', nom });
/** approve(skins, amount) EXACT on TBLOCK — never unlimited */
export function appelApprouverTb(tblock, contrat, montant, nom = 'Allow the skins market to take exactly this TBLOCK') {
  return appelTb(tblock, SEL_TB.approve, [adrMot(contrat), mot(positif(montant, 'the amount'))], nom);
}
/** mint(blockToken, recipe, maxTblock) — `recette` is the packed uint64 (blockskins.js packRecette) */
export function appelMintTb(contrat, block, recette, maxTblock, nom = 'Mint this skin for this block, paid in TBLOCK') {
  const r = BigInt(recette);
  if (r < 0n || r > U64) throw new Error('a skin recipe is one uint64');
  return appelTb(contrat, SEL_TB.mint, [adrMot(block), mot(r), mot(positif(maxTblock, 'the TBLOCK cap'))], nom);
}
/** the mint batch: an exact approve when the allowance does not cover maxTblock, then the mint. `remiseAZero` appends approve(0)
 *  (a price that rose leaves maxTblock - due approved; it cannot be pulled by anyone else, this only tidies it). */
export function appelsMintTb({ contrat, tblock, block, recette, quote, autorise = 0n, slackBps = MARGE_MINT_BPS, remiseAZero = false }) {
  const maxTblock = maxTblockMint(quote, slackBps);
  const out = [];
  if (BigInt(autorise) < maxTblock) out.push(appelApprouverTb(tblock, contrat, maxTblock, 'Allow the skins market to take at most ' + tblockTexte(maxTblock) + ' TBLOCK'));
  out.push(appelMintTb(contrat, block, recette, maxTblock, 'Mint this skin for this block: at most ' + tblockTexte(maxTblock) + ' TBLOCK'));
  if (remiseAZero && out.length === 2) out.push({ ...appelTb(tblock, SEL_TB.approve, [adrMot(contrat), mot(0n)], 'Set the skins market allowance back to 0'), remiseA0: true });
  return { maxTblock, appels: out };
}

/* ── the market (APP-CHANGES.md 2, Buy / Bid) ── */
export function appelListingTb(tokenId) { return '0x' + SEL_TB.listingOf + mot(positif(tokenId, 'the skin')); }
/** listingOf(tokenId) -> { seller, price, start, end, id, bidder, bid } (exactly 7 words, else it throws: never a half-read listing) */
export function decoderListingTb(hex) {
  const h = String(hex || '').replace(/^0x/i, '');
  if (h.length !== 7 * 64 || !/^[0-9a-f]*$/i.test(h)) throw new Error('unreadable listing');
  const w = (i) => h.slice(i * 64, i * 64 + 64), a = (i) => '0x' + w(i).slice(24).toLowerCase(), u = (i) => BigInt('0x' + w(i));
  const id = u(4);
  if (id > U64) throw new Error('unreadable listing');
  return { seller: a(0), price: u(1), start: u(2), end: u(3), id, bidder: a(5), bid: u(6) };
}
const ZERO = '0x0000000000000000000000000000000000000000';
/** the next bid the contract accepts: the opening price with no bid; else +5 % (rounded down) AND strictly above (BlockSkinsTB.bid) */
export function offreMinimaleTb(l) {
  const b = BigInt(l.bid || 0), p = BigInt(l.price || 0);
  if (b === 0n) return p;
  const f = b + (b * 500n) / 10000n;
  return f > b ? f : b + 1n;
}
/** the pins of a fixed-price buy, from ONE listingOf answer: listingId = its id, maxPrice = the price SHOWN (exact). The listing read
 *  must be a fixed-price listing at exactly the price shown, else nothing is proposed (the person looks again). */
export function pinsAchatTb(l, { prixMontre }) {
  if (!l) return { ok: false, code: 'NON_LU', raison: 'This listing could not be read on chain — nothing was asked.' };
  if (l.seller === ZERO) return { ok: false, code: 'PLUS_EN_VENTE', raison: 'This skin is no longer for sale — nothing was asked.' };
  if (l.start !== 0n) return { ok: false, code: 'ENCHERE', raison: 'This skin is now in an auction — nothing was asked.' };
  let p; try { p = positif(prixMontre, 'the price'); } catch (_) { return { ok: false, code: 'PRIX', raison: 'No price to accept — nothing was asked.' }; }
  if (l.price !== p) return { ok: false, code: 'PRIX', nouveau: l.price, raison: 'The seller changed this listing. Nothing was paid. Look at it again.' };
  return { ok: true, listingId: l.id, maxPrice: p };
}
/** the pins of a bid: listingId = the auction's id; the amount is the person's own, at least the contract's next minimum, before the end */
export function pinsEnchereTb(l, { montant, maintenant }) {
  if (!l) return { ok: false, code: 'NON_LU', raison: 'This auction could not be read on chain — nothing was asked.' };
  if (l.seller === ZERO || l.start === 0n) return { ok: false, code: 'PLUS_EN_ENCHERE', raison: 'This skin is no longer in an auction — nothing was asked.' };
  if (!(BigInt(Math.floor(Number(maintenant))) < l.end)) return { ok: false, code: 'FINIE', raison: 'This auction has ended — nothing was asked.' };
  let m; try { m = positif(montant, 'the bid'); } catch (_) { return { ok: false, code: 'OFFRE', raison: 'No bid amount — nothing was asked.' }; }
  const min = offreMinimaleTb(l);
  if (m < min) return { ok: false, code: 'OFFRE', nouveau: min, raison: 'The auction moved: a bid must now be at least ' + tblockTexte(min) + ' TBLOCK. Nothing was asked.' };
  return { ok: true, listingId: l.id, montant: m };
}
/** buy(tokenId, listingId, maxPrice): the contract pulls exactly the listing's price, never more than maxPrice */
export function appelAcheterTb(contrat, tokenId, listingId, maxPrice, nom = 'Buy this skin — 10 % of the price goes to TokenizedBlock') {
  const id = BigInt(listingId);
  if (id <= 0n || id > U64) throw new Error('a listing id is a positive uint64');
  return appelTb(contrat, SEL_TB.buy, [mot(positif(tokenId, 'the skin')), mot(id), mot(positif(maxPrice, 'the price'))], nom);
}
/** bid(tokenId, listingId, amount) */
export function appelEncherirTb(contrat, tokenId, listingId, montant, nom = 'Bid on this skin') {
  const id = BigInt(listingId);
  if (id <= 0n || id > U64) throw new Error('a listing id is a positive uint64');
  return appelTb(contrat, SEL_TB.bid, [mot(positif(tokenId, 'the skin')), mot(id), mot(positif(montant, 'the bid'))], nom);
}
/** list(tokenId, TBLOCK, price) and startAuction(tokenId, TBLOCK, minBid, duration): unchanged encodings, TBLOCK the only currency */
export function appelMettreEnVenteTb(contrat, tokenId, tblock, prix) {
  return appelTb(contrat, SEL_TB.list, [mot(positif(tokenId, 'the skin')), adrMot(tblock), mot(positif(prix, 'the price'))], 'List your skin at a fixed price in TBLOCK');
}
export function appelOuvrirEnchereTb(contrat, tokenId, tblock, offreMin, dureeS) {
  const d = positif(dureeS, 'the duration');
  if (d > 604800n) throw new Error('an auction lasts 7 days at most');
  return appelTb(contrat, SEL_TB.startAuction, [mot(positif(tokenId, 'the skin')), adrMot(tblock), mot(positif(offreMin, 'the minimum bid')), mot(d)], 'Open an auction for your skin in TBLOCK');
}

/** what to say for a revert of this contract (APP-CHANGES.md 4), from any text that carries the revert data (a node's error message
 *  or its data field). `genre` = 'MINT' | 'ACHETER' | 'ENCHERIR' (AboveYourCap means two things). null = not one of these errors. */
export function messageErreurTb(texte, genre = '') {
  const t = String(texte || '').toLowerCase();
  const a = (k) => t.includes('0x' + ERR_TB[k]);
  if (a('ListingChanged')) return 'The seller changed this listing. Nothing was paid. Look at it again.';
  if (a('AboveYourCap')) return genre === 'MINT' ? 'The TBLOCK price moved since the quote. Nothing was paid. Ask for a new quote.' : 'The price is above what you accepted. Nothing was paid.';
  if (a('StalePrice') || a('NoPrice')) return 'Mints are paused: the TBLOCK price has not been refreshed. Nothing was asked.';
  if (a('TransferFailed')) return 'The TBLOCK transfer failed (allowance or balance). Nothing was paid.';
  if (a('NotListed')) return 'This skin is no longer for sale. Nothing was paid.';
  if (a('IsAuction') || a('NotAuction')) return 'This listing changed its kind (fixed price or auction). Nothing was paid. Look at it again.';
  if (a('Ended')) return 'This auction has ended. Nothing was paid.';
  if (a('BidTooLow')) return 'This bid is under the auction’s minimum now. Nothing was paid.';
  return null;
}

/* ── copy (guide tour, help) — true in both states ── */
/** the sentence about how a skin is paid, or '' while the TBLOCK skins are not live (today's copy says nothing about it) */
export function phrasePaiementSkin(actif = skinsTblockActif()) {
  return actif ? 'Skins are paid in TBLOCK; a resale or an auction is in TBLOCK too.' : '';
}
/** what counts as play, adjusted for skins: a skin minted on the TBLOCK skins is not a play of the holders vault (its game list is
 *  fixed: SPEC.md 6). Inactive: the sentence unchanged. Active: "a skin" leaves the list and the payment sentence is added. */
export function phraseJeuxAvecSkins(phrase, actif = skinsTblockActif()) {
  const p = String(phrase || '');
  if (!actif) return p;
  /* already adjusted (v3-live.js adjusts its sentence, guide-tour.js adjusts what it imports): said once, never twice */
  if (p.endsWith(SKINS_PAS_UN_JEU)) return p;
  let sans = p;
  if (sans.includes('a skin, ')) sans = sans.replace('a skin, ', '');
  else if (sans.includes(', a skin or ')) sans = sans.replace(', a skin or ', ' or ');
  else if (sans.includes(' or a skin.')) sans = sans.replace(' or a skin.', '.');
  return (sans + ' ' + SKINS_PAS_UN_JEU).trim();
}
/** the sentence added to "what counts as play" once the TBLOCK skins are live */
/*   2026-11-23: a skin minted on BlockSkinsTB2 counts for the holders vault V4 (it is still not a game of the games list) */
export const SKINS_PAS_UN_JEU = 'A skin counts for the holders vault this week.';
/** a list of plays ('a TAM art', 'a skin', … or 'TAM art', 'skins', …) without its skin entry once the TBLOCK skins are live (the
 *  holders vault does not count a skin minted there: SPEC.md 6). Inactive: the same list. */
export function jeuxSansSkins(liste, actif = skinsTblockActif()) {
  const l = Array.from(liste || []);
  return actif ? l.filter((x) => x !== 'a skin' && x !== 'skins') : l;
}

/* ── copy (the fees page, the help sheet, holders.html) — the rules of BlockSkinsTB (SPEC.md 1, 3, 4), figures passed by the caller ── */
const pctBpsTb = (bps) => { const b = BigInt(bps); if (b < 0n || b > 10000n) throw new Error('a share is 0 to 100 %'); return (b % 100n === 0n ? (b / 100n).toString() : (Number(b) / 100).toString()) + '%'; };
/** the price cell of a skin mint: "$1 of TBLOCK" (usdE18 = MINT_USD_E18 of the contract) */
export function prixSkinFrais(usdE18) { return '$' + usdTexteE18(usdE18) + ' of TBLOCK'; }
/** the skin half of the "TAM art and skins" line of holders.html. usdE18 = MINT_USD_E18() and feeBps = FEE_BPS() READ on the skins
 *  contract by the page (null = not read: that figure is left out, never guessed); vault = its DEST() read is the holders vault. */
export function ligneSkinHolders({ usdE18 = null, feeBps = null, vault = false } = {}) {
  let usd = null, f = null;
  try { if (usdE18 !== null && usdE18 !== undefined) usd = usdTexteE18(usdE18); } catch (_) { usd = null; }
  try { if (feeBps !== null && feeBps !== undefined) { f = BigInt(feeBps); pctBpsTb(f); } } catch (_) { f = null; }
  return 'a skin is paid in TBLOCK' + (usd ? ': $' + usd + ' at the price the hearts contract keeps' : '')
    + (f !== null ? ', ' + pctBpsTb(f) + ' for TokenizedBlock and ' + pctBpsTb(10000n - f) + ' for ' + (vault ? 'the holders vault' : 'the address fixed in the skins contract') : '')
    + '; a skin counts for the holders vault this week';
}
/** how a skin mint and a skin sale are paid on the TBLOCK skins, for the fees page. feeBps = FEE_BPS of the contract (the same share
 *  of a mint and of a sale); `vault` = true when the contract's destination is the holders vault (else it is not named as such);
 *  maxPriceAgeS = MAX_PRICE_AGE. No other currency, nothing is burned, nothing is bought on a pool. */
export function texteSkinFrais({ usdE18, feeBps, vault = true, maxPriceAgeS = null }) {
  const f = BigInt(feeBps), usd = '$' + usdTexteE18(usdE18);
  const age = maxPriceAgeS === null || maxPriceAgeS === undefined ? null : Number(maxPriceAgeS);
  if (age !== null && !(Number.isSafeInteger(age) && age > 0)) throw new Error('the price age is whole seconds above zero');
  const ageTxt = age === null ? '' : age % 3600 === 0 ? (age / 3600) + ' hour' + (age === 3600 ? '' : 's') : age + ' seconds';
  return 'Paid in TBLOCK from your wallet: ' + usd + ' at the price the hearts contract keeps. The app shows the TBLOCK amount before you sign, and the contract never takes more than that amount'
    + (ageTxt ? '; a mint is refused while that price is more than ' + ageTxt + ' old' : '') + '. '
    + pctBpsTb(f) + ' of the TBLOCK goes to TokenizedBlock, ' + pctBpsTb(10000n - f) + ' to ' + (vault ? 'the holders vault' : 'the address fixed in the skins contract') + '. Nothing is burned. '
    + 'A resale (fixed price or auction) is in TBLOCK too: the contract takes ' + pctBpsTb(f) + ' of each sale for TokenizedBlock; the seller gets the rest. '
    + 'Skins minted earlier stay yours, each on its own contract and market. A skin counts for the holders vault this week.';
}
