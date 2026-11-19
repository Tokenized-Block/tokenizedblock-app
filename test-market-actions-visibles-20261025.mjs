/* test-market-actions-visibles-20261025.mjs - LE MARKET MONTRE CHAQUE ACTION TOKENISEE QUI A DES UNITES EN CIRCULATION : sa ligne (Buy ou
 *   sa raison), ou, sans ligne DexScreener, son nom et la raison lue sur la chaine. Jamais cachee derriere « Show more ».
 * Rapport du testeur live (2026-10-25, game44) : « TSLAc absent de la liste Market (trouvable seulement via la recherche Map) ».
 * CAUSE MESUREE sur /api/trending de prod (lu 2026-10-25T18:43:55Z, mesures/trending-prod-20261025-tslac.json) : TSLAc EST servi, avec
 *   une route achetable (pool Aerodrome de la table, 38 207 USDC) — mais DexScreener rend sa paire Uniswap v4 MINCE (liq 1 095 $, 10 $ de
 *   volume 24 h) ; triee « Last hour » puis par volume 24 h, elle tombe au rang 180 sur 194, et peindreTrending n affiche que les 50
 *   premieres (trAffiches). 19 des 42 lignes d action etaient sous la coupe. Et 23 actions a unites en circulation n ont AUCUNE ligne
 *   (DexScreener muet) : elles n etaient comptees nulle part a l ecran.
 * CE BANC : EXECUTE peindreTrending (extrait de app.html) sur la photo de prod, compte les actions a unites rendues dans la liste visible
 *   par defaut (tri h1, 50 lignes), verifie TSLAc (rendue, avec Buy), le rang vrai, le compte « Show more », la raison des actions sans
 *   ligne ; mutants sur des COPIES du texte. NE PROUVE PAS le rendu (mesure a part dans un navigateur, 375 / 320 px). */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url));
const imp = (f) => import(pathToFileURL(path.join(ICI, f)).href);
const { verdictRoutage, raisonSansBuy } = await imp('routage.js');
const { avecPoolAction } = await imp('pools-actions-aerodrome.js');
const { ACTIONS_COINBASE } = await imp('paires.js');
const { TBLOCK } = await imp('tokenomics.js');
/* 2026-11-19 (owner: « rewrite that whole list in plain user words »): the list's copy comes from stock-copy.js */
const { noBuyLine, NO_BUY_LIST_TITLE } = await imp('stock-copy.js');
const APP = fs.readFileSync(path.join(ICI, 'app.html'), 'utf8').replace(/\r\n/g, '\n');
const PROD = JSON.parse(fs.readFileSync(path.join(ICI, 'mesures', 'trending-prod-20261025-tslac.json'), 'utf8'));
/* ⛔⛔ REVUE ADVERSE (2026-10-25) : photo de prod lue a 19:21:48Z (x-ms-monitor: 1), juste apres un redemarrage — 142 actions a
 *   l offre NON LUE (unites null, unitesNonLues 142). Le filtre de 2f201c5 ne listait que les offres connues : RIVNc, CBRSc, RKLBc, APPc,
 *   UNHc (SANS_POOL_ROUTEUR) et HSAIc (ECART), routes lues sur la chaine, sans ligne DexScreener, DISPARAISSAIENT sans raison ; et la note
 *   disait « 41 with units in circulation, all shown », sans un mot des 142 non lues. */
const NONLUES = JSON.parse(fs.readFileSync(path.join(ICI, 'mesures', 'trending-prod-20261025-nonlues.json'), 'utf8'));
const enTexte = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ACTIONS_PAR_ADR = new Set(ACTIONS_COINBASE.map((a) => String(a.adr).toLowerCase()));
const TSLA = '0xb2000000000000000000001e800a7f5189430cd0';

function peindre(app, d, recensementLu = undefined) {
  const a = app.indexOf('function peindreTrending() {');
  const b = app.indexOf('let trAffiches = 50;', a);
  if (a < 0 || b < 0) throw new Error('peindreTrending introuvable');
  const corps = app.slice(a + 'function peindreTrending() {'.length, app.lastIndexOf('}', b));
  const ul = { innerHTML: '' }, note = { textContent: '' };
  const $ = (s) => (s === '#trListe' ? ul : s === '#trNote' ? note : null);
  const f = new Function('$', 'trDonnees', 'trTri', 'trAffiches', 'decouvrirPourTrending', 'enTexte', 'dessin', 'usdCourt', 'poolDecouvertPour', 'avecPoolAction',
    'verdictRoutage', 'ACTIONS_PAR_ADR', 'LIQ_MIN_BUY_USD', 'TBLOCK', 'raisonSansBuy', 'noBuyLine', 'NO_BUY_LIST_TITLE', 'recensementLu', corps);
  f($, d, 'h1', 50, () => {}, enTexte, () => '<svg></svg>', (v) => '$' + Number(v || 0).toFixed(0), () => null, avecPoolAction, verdictRoutage, ACTIONS_PAR_ADR, 500, TBLOCK, raisonSansBuy, noBuyLine, NO_BUY_LIST_TITLE, recensementLu);
  return { html: ul.innerHTML, note: note.textContent };
}
const lis = (html) => html.split('<li ').slice(1).map((x) => '<li ' + x);
const adrDe = (li) => (/data-block="(0x[0-9a-fA-F]{40})"/.exec(li) || [])[1];

function mesurer(app) {
  const { html, note } = peindre(app, PROD);
  const rangs = lis(html);
  const avecUnites = PROD.actionsChaine.liste.filter((x) => x.unites && x.unites !== '0');
  const rendues = new Set(rangs.map(adrDe).filter(Boolean).map((x) => x.toLowerCase()));
  return { html, note, rangs, avecUnites, vues: avecUnites.filter((x) => rendues.has(x.adr)).length };
}

function verifier(app) {
  const ko = [];
  let m;
  try { m = mesurer(app); } catch (e) { return ['peindreTrending : ' + e.message]; }
  if (m.vues !== m.avecUnites.length) ko.push('actions a unites rendues : ' + m.vues + ' sur ' + m.avecUnites.length);
  const t = m.rangs.find((li) => adrDe(li) === TSLA);
  if (!t) ko.push('TSLAc absente de la liste visible');
  else {
    if (!/>Buy</.test(t)) ko.push('TSLAc rendue sans Buy (route achetable servie)');
    if (!/<span class="trRang">180<\/span>/.test(t)) ko.push('TSLAc : le rang affiche n est pas son rang vrai (180) : ' + (/<span class="trRang">(\d+)/.exec(t) || [])[1]);
  }
  /* les 50 premieres restent les 50 premieres, dans l ordre */
  const premieres = m.rangs.filter((li) => /class="filL trLigne"/.test(li)).slice(0, 50).map((li) => +(/<span class="trRang">(\d+)/.exec(li) || [])[1]);
  if (premieres.some((r, k) => r !== k + 1)) ko.push('les 50 premieres lignes ne sont plus 1..50');
  const plus = /Show more \((\d+)\)/.exec(m.html);
  const lignesVues = m.rangs.filter((li) => /class="filL trLigne"/.test(li)).length;
  if (!plus || +plus[1] !== PROD.lignes.length - lignesVues) ko.push('« Show more » ne compte pas ce qui reste cache (' + (plus && plus[1]) + ' pour ' + (PROD.lignes.length - lignesVues) + ')');
  /* les actions sans ligne DexScreener : nom + raison, et le compte dans la note */
  const sans = m.avecUnites.filter((x) => !PROD.lignes.some((l) => l.adr.toLowerCase() === x.adr));
  for (const x of sans) {
    const li = m.rangs.find((r) => adrDe(r) === x.adr);
    if (!li) { ko.push((x.sym || x.adr) + ' (sans ligne) : absente'); continue; }
    if (!/<p class="note trRaison">[^<]{12,}<\/p><\/li>$/.test(li)) ko.push((x.sym || x.adr) + ' (sans ligne) : pas de raison en derniere ligne');
    if (/>Buy</.test(li)) ko.push((x.sym || x.adr) + ' (sans ligne) : un Buy sans ligne de marche');
    /* 2026-11-19 : one plain line « SYM — reason », none of the repeated noise */
    if (!new RegExp('<p class="note trRaison">' + (x.sym || x.adr).replace(/[^A-Za-z0-9]/g, '.') + ' — ').test(li)) ko.push((x.sym || x.adr) + ' (sans ligne) : the line is not « SYM — reason »');
    if (/no market figures|Supply not read|class="trRang"|<svg/.test(li)) ko.push((x.sym || x.adr) + ' (sans ligne) : repeated noise is back (rank dot, face, « no market figures », « Supply not read »)');
  }
  /* 2026-11-19 (Phil: "simplify, just what the trending blocks are"): the header no longer carries the issuer-stock counts; the rows
   *   (line or reason) are still all shown, checked above. The header must not come back with that census sentence. */
  if (/with units in circulation|without a market row|issuer stocks proven/.test(m.note)) ko.push('la note reprend le recensement des actions (' + m.note.slice(0, 300) + ')');
  void sans;
  if (sans.length && !m.html.includes('<b>' + enTexte(NO_BUY_LIST_TITLE) + '</b>')) ko.push('the list title is not « ' + NO_BUY_LIST_TITLE + ' »');
  if (/Tokenized stocks with no market row/.test(m.html)) ko.push('the long old title is back');
  /* 2026-11-19 (owner: « every stock that becomes buyable leaves this list and shows a Buy »): a stock with no market row whose server
   *   route judged the newer Aerodrome factory best gets a rail Buy ABOVE the title, and is not in the « can't buy » list */
  if (sans.length) {
    const d3 = JSON.parse(JSON.stringify(PROD));
    const y = d3.actionsChaine.liste.find((z) => z.adr === sans[0].adr);
    y.route = 'HORS_TABLE'; y.meilleure = 'aero-new';
    const h3 = peindre(app, d3).html;
    const li3 = lis(h3).find((li) => adrDe(li) === y.adr) || '';
    const iTitre = h3.indexOf(enTexte(NO_BUY_LIST_TITLE)), iLigne = h3.indexOf('data-block="' + y.adr + '"');
    if (!/data-acheter-rail="0x[0-9a-f]{40}">Buy</.test(li3)) ko.push((y.sym || y.adr) + ' : judged buyable on aero-new, but no rail Buy');
    if (lis(h3).filter((li) => adrDe(li) === y.adr).some((li) => /trRaison/.test(li)) || (iTitre >= 0 && iLigne > iTitre)) ko.push((y.sym || y.adr) + ' : a buyable stock is still in the « can\'t buy » list');
  }
  /* la raison MESUREE servie (serveur-web.js : `phrase` sur actionsChaine.liste, ajoutee ce jour) l emporte sur le repli generique */
  const d2 = JSON.parse(JSON.stringify(PROD));
  const x = d2.actionsChaine.liste.find((y) => y.adr === (sans[0] && sans[0].adr));
  if (x) {
    x.phrase = 'No buy: its pool this app\'s router can reach holds $4.94 of USDC (under $500).';
    x.route = 'LIQUIDITE_SOUS_SEUIL';
    const r = lis(peindre(app, d2).html).find((li) => adrDe(li) === x.adr) || '';
    if (!r.includes('$4.94 of USDC')) ko.push('la raison mesuree servie n est pas dite sous ' + x.sym);
    /* 2026-11-19 : with a census record, ITS numbers and venue name win (« only $25 of USDC in its best pool (Aerodrome) ») */
    const rec = { adr: x.adr, supply: '7340046308', decimals: 8, code: 'LIQUIDITE_SOUS_SEUIL', passes: false,
      best: { venue: 'aero-old', code: 'LIQUIDITE_SOUS_SEUIL', usdcPool: '25281685', usdcUtilisable: '272325', ecartBps: 40, perteBps: 90 } };
    const rc = lis(peindre(app, d2, new Map([[x.adr, rec]])).html).find((li) => adrDe(li) === x.adr) || '';
    if (!rc.includes('only $25 of USDC in its best pool (Aerodrome) · 73.4 units issued on Base')) ko.push('the census reason is not said under ' + x.sym + ' : ' + rc.slice(-200));
  }
  /* photo 18:43Z : aucune offre non lue -> « all shown » est vrai et dit */
  if (PROD.actionsChaine.liste.some((y) => y.unites === null)) ko.push('photo 18:43Z : une offre non lue (le banc suppose 0)');
  /* 2026-11-19 (Phil: simplify the header): « all shown » left the header with the whole stock census */
  else if (/all shown/.test(m.note)) ko.push('photo 18:43Z : la note reprend le recensement « all shown »');
  /* photo 19:21Z (apres redemarrage) : les actions a offre non lue mais a route lue, sans ligne de marche, sont listees avec leur etat vrai */
  let n2;
  try { n2 = peindre(app, NONLUES); } catch (e) { ko.push('photo 19:21Z : ' + e.message); return ko; }
  const rangs2 = lis(n2.html);
  const lignes2 = new Set(NONLUES.lignes.map((l) => l.adr.toLowerCase()));
  const nonLues = NONLUES.actionsChaine.liste.filter((y) => y.unites === null);
  const attendues = nonLues.filter((y) => y.route && !lignes2.has(y.adr));
  if (attendues.length !== 6) ko.push('photo 19:21Z : ' + attendues.length + ' actions a offre non lue et route lue sans ligne (6 attendues)');
  for (const y of attendues) {
    const li = rangs2.find((r) => adrDe(r) === y.adr);
    if (!li) { ko.push('19:21Z : ' + y.sym + ' (offre non lue, route ' + y.route + ') absente de la liste'); continue; }
    /* 2026-11-19 (owner): a supply the census did not read is NOT mentioned on each row (the note counts them) */
    if (!/<p class="note trRaison">[^<]{12,}<\/p><\/li>$/.test(li) || /not read/i.test(li)) ko.push('19:21Z : ' + y.sym + ' : no plain reason in last line, or « not read » said on the row');
    if (/>Buy</.test(li)) ko.push('19:21Z : ' + y.sym + ' : un Buy sans ligne de marche');
  }
  /* jamais « all shown » tant qu une offre n est pas lue ; le compte des non lues est dit */
  /* 2026-11-19: the header no longer counts stocks at all — never « all shown », never the unread count */
  if (/all shown|supply not read yet/.test(n2.note)) ko.push('19:21Z : la note reprend le recensement (' + n2.note.slice(0, 260) + ')');
  /* une action a offre non lue SANS route lue n est pas inventee en liste (rien de lu sur elle) */
  const muette = nonLues.find((y) => !y.route && !lignes2.has(y.adr));
  if (muette && rangs2.some((r) => adrDe(r) === muette.adr)) ko.push('19:21Z : ' + muette.sym + ' listee sans offre ni route lues');
  /* revue adverse : les faces gravees ne sont demandees (completerFaces) que pour trDonnees.lignes.slice(0, trAffiches) — les lignes
   *   d action sous le rang 50 (et les actions sans ligne) n ont jamais leur face. Le tour des faces doit demander CHAQUE ligne rendue. */
  for (const k of faces(app, m.html)) ko.push(k);
  return ko;
}

/* EXECUTE le morceau « Market » du tour des faces (setInterval de app.html) sur la liste rendue, completerFaces espionne */
function faces(app, html) {
  const ko = [];
  const tete = "if ($('#v-trade') && $('#v-trade').classList.contains('on') && trDonnees) {";
  const a = app.indexOf(tete);
  if (a < 0 || app.indexOf(tete, a + 1) >= 0) return ['tour des faces du Market : bloc introuvable ou multiple'];
  let p = 0, b = a + tete.length - 1;
  for (; b < app.length; b++) { if (app[b] === '{') p += 1; else if (app[b] === '}') { p -= 1; if (p === 0) break; } }
  const corps = app.slice(a + tete.length, b);
  const rendues = lis(html).filter((li) => /class="filL trLigne/.test(li)).map(adrDe).filter(Boolean).map((x) => x.toLowerCase());
  const demandees = new Set();
  const document = { querySelectorAll: (sel) => (/^#trListe (li\.trLigne|li|)\[data-block\]$/.test(sel) || sel === '#trListe li.trLigne'
    ? rendues.map((adr) => ({ getAttribute: (n) => (n === 'data-block' ? adr : null), dataset: { block: adr } })) : []) };
  try {
    new Function('$', 'trDonnees', 'trAffiches', 'completerFaces', 'document', 'peindreTrending', corps)(
      () => null, PROD, 50, (adrs) => { for (const x of adrs) demandees.add(String(x).toLowerCase()); }, document, () => {});
  } catch (e) { return ['tour des faces du Market : ' + e.message]; }
  const oubliees = rendues.filter((x) => !demandees.has(x));
  if (oubliees.length) ko.push('tour des faces : ' + oubliees.length + ' lignes rendues sur ' + rendues.length + ' jamais demandees (dont TSLAc : ' + oubliees.includes(TSLA) + ')');
  return ko;
}

let n = 0;
const vu = (c, msg) => { if (!c) { console.log('KO ' + msg); process.exitCode = 1; } n += 1; };
vu(PROD.lignes.some((l) => l.adr.toLowerCase() === TSLA && l.routeAction && l.routeAction.achetable), 'la photo de prod sert TSLAc avec une route achetable');
const ko = verifier(APP);
if (ko.length) console.log('  ' + ko.join('\n  '));
try { const m = mesurer(APP); console.log('  mesure : ' + m.vues + '/' + m.avecUnites.length + ' actions a unites visibles par defaut ; ' + m.rangs.filter((li) => /class="filL trLigne/.test(li)).length + ' lignes rendues'); } catch (_) {}
vu(ko.length === 0, 'chaque action a unites est visible par defaut (ligne ou raison), TSLAc avec Buy et son rang vrai, « Show more » juste, la note compte');

const MUTANTS = [
  ['les actions sont de nouveau coupees a 50', 'toutes.filter((l, k) => k < trAffiches || l.routeAction)', 'toutes.slice(0, trAffiches)'],
  ['le rang redevient la position a l ecran', "'<span class=\"trRang\">' + (rang.get(l) + 1) + '</span>'", "'<span class=\"trRang\">' + (i + 1) + '</span>'"],
  ['les actions sans ligne ne sont plus rendues', 'const sansLigne = listeAc.filter(', 'const sansLigne = [].filter('],
  ['la raison servie est ignoree', 'code: x.route, phrase: x.phrase, displayOnly:', 'code: null, phrase: null, displayOnly:'],
  ['« Show more » recompte sur la coupe', 'const cachees = toutes.length - lignes.length;', 'const cachees = toutes.length - trAffiches;'],
  /* revue adverse : offre non lue */
  ['les offres non lues a route lue disparaissent (2f201c5)', '(aUnites(x) || (offreNonLue(x) && x.route))', 'aUnites(x)'],
  ['les offres non lues sans route sont listees aussi', '(aUnites(x) || (offreNonLue(x) && x.route))', '(aUnites(x) || offreNonLue(x))'],
  /* 2026-11-19 : the census record is read for each line, and the noise does not come back */
  ['a buyable stock stays in the « can\'t buy » list', "const sansLigneVues0 = sansLigneToutes.filter((x) => !achatSansLigne(x));", 'const sansLigneVues0 = sansLigneToutes;'],
  ['the census record is ignored', "rec: typeof recensementLu !== 'undefined' && recensementLu ? recensementLu.get(x.adr) || null : null,", 'rec: null,'],
  ['the « no market figures » noise is back', "+ sansLigneVues.map((x) => '<li class=\"filL trLigne trSansLigne\" data-block=\"' + enTexte(x.adr) + '\" data-sym=\"' + enTexte(x.sym || '') + '\">'",
    "+ sansLigneVues.map((x) => '<li class=\"filL trLigne trSansLigne\" data-block=\"' + enTexte(x.adr) + '\" data-sym=\"' + enTexte(x.sym || '') + '\">' + '<p class=\"filS\">Tokenized stock · no market figures</p>'"],
  /* « all shown » mutant dropped 2026-11-19: the header no longer says it (Phil: trending header simplified), so it cannot turn red */
  ['les faces redemandees sur la coupe brute (2f201c5)', "completerFaces([...document.querySelectorAll('#trListe li.trLigne[data-block]')].map((li) => li.getAttribute('data-block'))", 'completerFaces(trDonnees.lignes.slice(0, trAffiches).map((l) => l.adr)'],
  /* 2026-11-19: the header census is gone; a mutant that puts it back must turn red */
  ['le recensement revient dans l en-tete', "' traded across these markets in 24h · figures from DexScreener'", "' traded across these markets in 24h · figures from DexScreener · ' + avecUnites + ' with units in circulation'"],
];
let tues = 0;
for (const [nom, de, a] of MUTANTS) {
  if (APP.split(de).length !== 2) { vu(false, 'mutant « ' + nom + ' » : ancre absente ou multiple'); continue; }
  const k = verifier(APP.replace(de, a));
  if (process.env.VERBEUX) console.log('  [mutant] ' + nom + ' -> ' + String(k[0]).slice(0, 160));
  vu(k.length > 0, 'mutant « ' + nom + ' » : ROUGE');
  if (k.length) tues += 1;
}
if (process.exitCode) { console.log('KO market-actions-visibles'); process.exit(1); }
console.log('ok market-actions-visibles - ' + n + ' assertions, ' + tues + '/' + MUTANTS.length + ' mutants tues ; NE PROUVE PAS le rendu (navigateur a part)');
