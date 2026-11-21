// test-census-route-375-20261119.mjs — STOCKS NOT BUYABLE LIVE, AND THE PHONE WIDTH (lead's report of 2026-11-19, measured on prod).
// =====================================================================================================================================
// WHAT THIS TEST PROVES (fictive inputs unless named; mainnet is read by sonde-census-stocks-20261119.mjs and the fork bench
//   banc-census-rail-fork-20261119.mjs, not here):
//   A. censusRerunReason: no census -> MISSING; a census of an older CENSUS_CODE (the served one had none) -> CODE; a day old -> AGE;
//      a stock the app names with no record -> COVERAGE with exactly those; a complete, current census -> null. mergeCensus keeps the
//      census's date, replaces the merged records, recomputes the summary;
//   B. routeWithCensus: a registry stock with no route (or a route that does not say 'aero-new') whose fresh census record PASSES on
//      'aero-new' gets meilleure 'aero-new' with the census verdict; never out of the registry, never on a failing / stale / other-venue
//      record, never over a fresher route read of that venue, never over a usual route that passes; `route` is not mutated;
//   C. candidatsActions: KOc and ADBEc (no tx in the issuer list / not in it) are candidates WITH the creation tx of their two-node proof,
//      copied by the generator from mesures/stocks-semaine-20261119.json (regenerated here and compared);
//   D. the server wiring: the census is judged every CENSUS_CHECK_MS by censusRerunReason, a COVERAGE pass reads only the missed stocks
//      and merges them, the rail's venueActionServie and the Market rows / actionsChaine.liste go through routeAvecRecensement;
//   E. the Market's « Stocks you can't buy here yet » list (peindreTrending EXECUTED on the prod photo of 2026-10-25): every display-only
//      stock is listed with a plain reason (« 0 units issued on Base », the census's pool sentence, or what it is before any read), never
//      with a Buy, never twice; one whose market row has a Buy is not listed;
//   F. 375 px: the CSS rules that make each reported overlap impossible are present in the ≤ 420 px / ≤ 600 px media blocks (the boxes
//      are MEASURED in a browser, separately);
//   G. one mutant per guard (modules: a sibling copy written next to it, imported, deleted; app.html: in memory) — each must turn red.
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { verdictRoutage, raisonSansBuy } from './routage.js';
import { avecPoolAction } from './pools-actions-aerodrome.js';
import { ACTIONS_COINBASE, DISPLAY_ONLY_STOCKS } from './paires.js';
import { TBLOCK } from './tokenomics.js';
import { estDeviseConnue } from './pool-sans-hook.js';

const ICI = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(ICI, f), 'utf8').replace(/\r\n/g, '\n');
let ok = 0, ko = 0;
const cas = async (nom, fn) => { try { await fn(); ok += 1; console.log('  ok  ' + nom); } catch (e) { ko += 1; console.log('  KO  ' + nom + '\n        ' + String(e && e.message || e).slice(0, 400)); } };
const imp = (f) => import(pathToFileURL(join(ICI, f)).href + '?t=' + Date.now() + Math.random());

const KOC = '0xb200000000000000000000ffef181db6dc5ed6a3', ADBE = '0xb20000000000000000000034533ed3961f222cd4';
const LITE = '0xb200000000000000000000eda6c2c6f11e0f838f';
const POOL = '0x16b8228cd097865d8f5a534b95e42e17d84551b0';
const NOW = Date.UTC(2026, 10, 19, 23, 0, 0);
const passRec = (over = {}) => ({ adr: LITE, symbol: 'LITEc', t: NOW - 3600_000, inRegistry: true, displayOnly: false, supply: '20699769181', decimals: 8, passes: true, code: null,
  best: { venue: 'aero-new', passe: true, code: null, pool: POOL.toUpperCase().replace('0X', '0x'), tickSpacing: 10, usdcPool: '110003000000', usdcUtilisable: '9937000000', achat: '18760520', ecartBps: 17, perteBps: 49 }, ...over });

/* ── the cases, run on the real modules and on each mutant ── */
const C = {
  async A({ census }) {
    const t = [{ adr: LITE, symbol: 'LITEc' }, { adr: KOC, symbol: 'KOc' }];
    assert.equal(census.censusRerunReason(null, t, { now: NOW }).reason, 'MISSING');
    const served = { v: 1, t: NOW - 12 * 3600_000, records: [{ adr: LITE }] };
    assert.equal(census.censusRerunReason(served, t, { now: NOW }).reason, 'CODE', 'a census without the current code (the one served on prod) is not re-run');
    const cur = { ...served, code: census.CENSUS_CODE };
    const cov = census.censusRerunReason(cur, t, { now: NOW });
    assert.equal(cov.reason, 'COVERAGE'); assert.deepEqual(cov.missing.map((x) => x.adr), [KOC]);
    assert.equal(census.censusRerunReason({ ...cur, records: [{ adr: LITE }, { adr: KOC.toUpperCase().replace('0X', '0x') }] }, t, { now: NOW }), null, 'a complete current census is re-run');
    assert.equal(census.censusRerunReason({ ...cur, t: NOW - census.CENSUS_PERIOD_MS }, t, { now: NOW }).reason, 'AGE');
    assert.equal(census.censusRerunReason({ ...cur, t: NOW - census.CENSUS_PERIOD_MS + 60_000 }, t, { now: NOW }).reason, 'COVERAGE');
    /* the server's own pass writes the code */
    const c = await census.runStockCensus({ appel: async () => { throw new Error('down'); }, targets: [{ adr: LITE, symbol: 'LITEc', inRegistry: true }], v4Keys: new Map(), maintenant: () => NOW });
    assert.equal(c.code, census.CENSUS_CODE, 'runStockCensus does not write the census code');
    /* merge */
    const base = { v: 1, code: census.CENSUS_CODE, t: NOW - 3600_000, records: [{ adr: LITE, symbol: 'LITEc', passes: false, code: 'ECART', inRegistry: true, supply: '1' }], summary: null };
    const m = census.mergeCensus(base, { t: NOW, records: [{ adr: KOC, symbol: 'KOc', passes: true, code: null, inRegistry: true, supply: '2' }, { adr: LITE, symbol: 'LITEc', passes: true, code: null, inRegistry: true, supply: '3' }] });
    assert.equal(m.t, base.t, 'a partial pass moved the census date (the daily cadence)');
    assert.equal(m.records.length, 2); assert.equal(m.records.find((r) => r.adr === LITE).supply, '3', 'a merged record did not replace the old one');
    assert.deepEqual(m.summary.passes.sort(), ['KOc', 'LITEc']);
    assert.equal(census.mergeCensus(null, { records: [] }).records.length, 0);
  },
  async B({ census }) {
    const W = census.routeWithCensus;
    const r1 = W({ route: null, rec: passRec(), admise: true, now: NOW });
    assert.equal(r1 && r1.meilleure, 'aero-new', 'a passing census record does not give the rail venue');
    assert.equal(r1.meilleureSource, 'census'); assert.equal(r1.achetable, false);
    assert.equal(r1.venues['aero-new'].pool, POOL); assert.equal(r1.venues['aero-new'].tickSpacing, 10); assert.equal(r1.venues['aero-new'].passe, true);
    assert.equal(W({ route: null, rec: passRec(), admise: false, now: NOW }), null, 'out of the registry (HORS_REGISTRE) the census gave a Buy');
    assert.equal(W({ route: null, rec: passRec({ passes: false, code: 'ALLER_RETOUR', best: { ...passRec().best, passe: false, code: 'ALLER_RETOUR' } }), admise: true, now: NOW }), null, 'a failing record gave a Buy');
    assert.equal(W({ route: null, rec: passRec({ passes: false, code: 'NON_MESURE' }), admise: true, now: NOW }), null, 'a record that does not pass (its best venue read passing) gave a Buy');
    assert.equal(W({ route: null, rec: passRec({ best: { ...passRec().best, venue: 'aero-old' } }), admise: true, now: NOW }), null, 'another venue became the rail venue');
    assert.equal(W({ route: null, rec: passRec({ best: { ...passRec().best, passe: false } }), admise: true, now: NOW }), null, 'a best venue that does not pass gave a Buy');
    assert.equal(W({ route: null, rec: passRec({ t: NOW - 37 * 3600_000 }), admise: true, now: NOW }), null, 'a stale record gave a Buy');
    assert.equal(W({ route: null, rec: passRec({ best: { ...passRec().best, pool: 'nope' } }), admise: true, now: NOW }), null, 'a record without a pool address gave a Buy');
    assert.equal(W({ route: null, rec: passRec({ best: { ...passRec().best, tickSpacing: null } }), admise: true, now: NOW }), null, 'a record without a tick spacing gave a Buy');
    /* a route verdict of that venue read AFTER the record wins (here: fails); read BEFORE, the census wins */
    const routeKo = { achetable: false, code: 'SANS_POOL_ROUTEUR', venues: { 'aero-new': { venue: 'aero-new', passe: false, code: 'LIQUIDITE_SOUS_SEUIL', pool: POOL, tickSpacing: 10 } }, meilleure: null };
    const snapshot = JSON.stringify(routeKo);
    assert.equal(W({ route: routeKo, routeT: NOW - 60_000, rec: passRec(), admise: true, now: NOW }), routeKo, 'an older census overrode a fresher route read');
    const r2 = W({ route: routeKo, routeT: NOW - 7200_000, rec: passRec(), admise: true, now: NOW });
    assert.equal(r2.meilleure, 'aero-new', 'a fresher census did not complete an older route');
    assert.equal(r2.code, 'SANS_POOL_ROUTEUR', 'the usual route\'s own code was lost');
    assert.equal(JSON.stringify(routeKo), snapshot, 'routeWithCensus mutated the served route');
    /* a usual route that passes, or one that already says 'aero-new', is returned as is */
    const okRoute = { achetable: true, pool: '0x' + '1'.repeat(40) };
    assert.equal(W({ route: okRoute, rec: passRec(), admise: true, now: NOW }), okRoute);
    const deja = { achetable: false, meilleure: 'aero-new', venues: {} };
    assert.equal(W({ route: deja, rec: null, admise: true, now: NOW }), deja);
  },
  async C({ chaine }) {
    const cand = chaine.candidatsActions({ emetteur: [KOC], graine: new Map() });
    const k = cand.find((x) => x.adr === KOC), a = cand.find((x) => x.adr === ADBE);
    const j = JSON.parse(read('mesures/stocks-semaine-20261119.json'));
    assert.ok(k && k.tx === j.stocks.KOc.proofs.publicnode.tx && k.tx === j.stocks.KOc.proofs.baseorg.tx, 'KOc is not a candidate with its proven creation tx');
    assert.ok(k.sources.includes('emetteur') && k.sources.includes('registre'));
    assert.ok(a && a.tx === j.stocks.ADBEc.proofs.publicnode.tx, 'ADBEc is not a candidate with its proven creation tx');
    /* an announced tx is kept first (a cached proof is not re-judged for nothing) */
    const g = chaine.candidatsActions({ graine: new Map([[KOC, { tx: '0x' + 'a'.repeat(64) }]]) });
    assert.equal(g.find((x) => x.adr === KOC).tx, '0x' + 'a'.repeat(64));
  },
};

const REAL = { census: await import('./stock-census.js'), chaine: await import('./actions-chaine.js') };
console.log('A-C. on the real modules');
for (const [k, f] of Object.entries(C)) await cas(k, () => f(REAL));

await cas('C. the generated module equals its source (every line two-node PROUVE, same tx), registry or display-only only', async () => {
  const { CREATIONS_REGISTRE_LIGNES } = await import('./actions-creations-registre.js');
  const j = JSON.parse(read('mesures/stocks-semaine-20261119.json'));
  const attendu = Object.entries(j.stocks).filter(([, s]) => { const p = Object.values(s.proofs || {}); return p.length >= 2 && p.every((x) => x.etat === 'PROUVE' && x.tx === p[0].tx && x.adr === s.adr); })
    .map(([sym, s]) => [s.adr, s.proofs.publicnode.tx, s.proofs.publicnode.bloc, s.proofs.publicnode.symbole || sym]).sort((x, y) => x[2] - y[2]);
  assert.deepEqual(CREATIONS_REGISTRE_LIGNES, attendu);
  const connus = new Set([...ACTIONS_COINBASE.map((s) => s.adr.toLowerCase()), ...DISPLAY_ONLY_STOCKS.map((s) => s.adr)]);
  for (const [adr, , , sym] of CREATIONS_REGISTRE_LIGNES) assert.ok(connus.has(adr), sym + ' is neither in the registry nor display-only');
  assert.equal(estDeviseConnue(KOC), true, 'KOc is not a known currency (no Buy could pass venuesServies)');
});

/* ── D. server wiring (static, on the text) ── */
function serverWiring(srv) {
  assert.match(srv, /setInterval\(\(\) => \{ verifierRecensement\(\); \}, CENSUS_CHECK_MS\)/, 'periodic check');
  assert.match(srv, /setTimeout\(\(\) => \{ verifierRecensement\(\); \}, 180000\)/, 'boot check');
  assert.match(srv, /const why = censusRerunReason\(recensementActions, ciblesRecensement\(\), \{ now \}\);\n\s+if \(!why \|\| now - recensementDernierEssai < CENSUS_RETRY_MS\) return null;/, 'reason + retry gap');
  assert.match(srv, /void recenserActions\(why\.reason === 'COVERAGE' \? \{ seulement: why\.missing \} : \{\}\);/, 'COVERAGE reads only the missed stocks');
  assert.match(srv, /recensementActions = seulement \? mergeCensus\(recensementActions, c\) : c;/, 'a partial pass is merged');
  assert.match(srv, /recensementDernierEssai = Date\.now\(\);/, 'the retry gap is never set');
  assert.match(srv, /function venueActionServie\(a\) \{[\s\S]{0,500}return routeAvecRecensement\(a, r \? v : null\);\n\}/, 'the rail does not read the census verdict');
  assert.match(srv, /return routeWithCensus\(\{ route: v && v\.r \? v\.r : null, routeT: v && Number\.isFinite\(v\.t\) \? v\.t : null, rec: recordRecensement\(a\), admise: estDeviseConnue\(String\(a \|\| ''\)\.toLowerCase\(\)\) \}\);/, 'admise = the registry');
  assert.match(srv, /l\.routeAction = rL \? routeAvecRecensement\(a, rL === vL\?\.r \? vL : \{ r: rL, t: null \}\) : null;/, 'Market rows');
  assert.match(srv, /meilleure: rc && rc\.meilleure === 'aero-new' \? 'aero-new' : null,/, 'actionsChaine.liste');
}
await cas('D. server wiring', () => serverWiring(read('serveur-web.js')));

/* ── E. the Market list, peindreTrending EXECUTED ── */
const { noBuyLine, NO_BUY_LIST_TITLE, DISPLAY_ONLY_NOT_MEASURED } = await import('./stock-copy.js');
const PROD = JSON.parse(read('mesures/trending-prod-20261025-tslac.json'));
const enTexte = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ACTIONS_PAR_ADR = new Set(ACTIONS_COINBASE.map((a) => String(a.adr).toLowerCase()));
function peindre(app, d, recensementLu, nbl = noBuyLine) {
  const a = app.indexOf('function peindreTrending() {');
  const b = app.indexOf('let trAffiches = 50;', a);
  if (a < 0 || b < 0) throw new Error('peindreTrending not found');
  const corps = app.slice(a + 'function peindreTrending() {'.length, app.lastIndexOf('}', b));
  const ul = { innerHTML: '' }, note = { textContent: '' };
  const $ = (s) => (s === '#trListe' ? ul : s === '#trNote' ? note : null);
  const f = new Function('$', 'trDonnees', 'trTri', 'trAffiches', 'decouvrirPourTrending', 'enTexte', 'dessin', 'usdCourt', 'poolDecouvertPour', 'avecPoolAction',
    'verdictRoutage', 'ACTIONS_PAR_ADR', 'LIQ_MIN_BUY_USD', 'TBLOCK', 'raisonSansBuy', 'noBuyLine', 'NO_BUY_LIST_TITLE', 'recensementLu', 'DISPLAY_ONLY_STOCKS', corps);
  f($, d, 'h1', 50, () => {}, enTexte, () => '<svg></svg>', (v) => '$' + Number(v || 0).toFixed(0), () => null, avecPoolAction, verdictRoutage, ACTIONS_PAR_ADR, 500, TBLOCK, raisonSansBuy, nbl, NO_BUY_LIST_TITLE, recensementLu, DISPLAY_ONLY_STOCKS);
  return ul.innerHTML;
}
const lis = (html) => html.split('<li ').slice(1).map((x) => '<li ' + x);
const adrDe = (li) => ((/data-block="(0x[0-9a-fA-F]{40})"/.exec(li) || [])[1] || '').toLowerCase();
/* 2026-11-21: ANTc moved to the registry; the « display-only whose census passes » case is played by BRK.Bc (still display-only) */
const WMT = '0xb2000000000000000000008a7508619c717a7106', ANT = '0xb20000000000000000000024170488e788cbbcb4';
function marketList(app) {
  /* 1. no census yet: each display-only stock listed once, after the title, with a reason, no Buy */
  const h = peindre(app, PROD, undefined);
  const rows = lis(h), iTitre = h.indexOf('<b>' + enTexte(NO_BUY_LIST_TITLE) + '</b>');
  assert.ok(iTitre > 0, 'no « can\'t buy » title');
  for (const s of DISPLAY_ONLY_STOCKS) {
    const mine = rows.filter((li) => adrDe(li) === s.adr);
    assert.equal(mine.length, 1, s.symbol + ' listed ' + mine.length + ' time(s)');
    assert.ok(h.indexOf('data-block="' + s.adr + '"') > iTitre, s.symbol + ' is not in the « can\'t buy » list');
    assert.ok(!/data-acheter/.test(mine[0]), s.symbol + ' has a Buy');
    assert.ok(mine[0].includes('<p class="note trRaison">' + enTexte(s.symbol) + ' — '), s.symbol + ' line is not « SYM — reason »');
    assert.ok(!/route is not read yet|not checked yet/.test(mine[0]), s.symbol + ' says « not read / not checked » forever: ' + mine[0].slice(-160));
  }
  /* the 2026-10-25 photo: WMTc's supply was read 0 (liste unites '0'); ADBEc was in no list at all */
  assert.ok(rows.find((li) => adrDe(li) === WMT).includes('WMTc — 0 units issued on Base'), 'WMTc with 0 units read does not say so');
  assert.ok(rows.find((li) => adrDe(li) === ADBE).includes('ADBEc — ' + enTexte(DISPLAY_ONLY_NOT_MEASURED)), 'before any read, ADBEc does not say what it is');
  /* 2. with the server's supply read of 0 (liste unites '0'), and with census records */
  const d2 = JSON.parse(JSON.stringify(PROD));
  d2.actionsChaine.liste.push({ adr: WMT, sym: 'WMTc', unites: '0', table: false, route: null, meilleure: null, phrase: null });
  const h2 = peindre(app, d2, undefined);
  assert.ok(lis(h2).find((li) => adrDe(li) === WMT).includes('WMTc — 0 units issued on Base'), 'WMTc with 0 units read does not say so');
  const recAnt = { adr: ANT, symbol: 'BRK.Bc', t: NOW, displayOnly: true, supply: '830418190205', decimals: 8, passes: true, code: null, newlyEligible: true,
    best: { venue: 'aero-new', passe: true, code: null, pool: '0x' + '2'.repeat(40), tickSpacing: 10, usdcPool: '528968000000', usdcUtilisable: '9971000000' } };
  const h3 = peindre(app, PROD, new Map([[ANT, recAnt], [WMT, { adr: WMT, supply: '0', decimals: 8, code: 'POOL_VIDE', passes: false }]]));
  const lAnt = lis(h3).find((li) => adrDe(li) === ANT);
  /* 2026-11-21: the phrase says the truth (the census pool passes, the app's router does not reach it), not « not wired yet » */
  assert.ok(lAnt && /BRK\.Bc — its pool on Aerodrome passes the price test, but this app can’t route a buy to it · 8,304 units issued on Base/.test(lAnt) && !/not wired here yet/.test(lAnt), 'BRK.Bc (display-only, census passes) not said plainly: ' + (lAnt || '').slice(-200));
  assert.ok(!/data-acheter/.test(lAnt), 'a display-only stock got a Buy from its census');
  assert.ok(lis(h3).find((li) => adrDe(li) === WMT).includes('WMTc — 0 units issued on Base'));
  /* 3. a display-only stock whose market row HAS a Buy is not listed again as « can't buy » */
  const d4 = JSON.parse(JSON.stringify(PROD));
  d4.lignes.push({ adr: WMT, sym: 'WMTc', nom: 'Walmart', prixUsd: 1, liquiditeUsd: 50000, volume24hUsd: 1e9, volume1hUsd: 1e9, trades24h: 9, change1h: 0, change24h: 0, achat: { cle: { fee: 3000 } }, routeAction: null });
  const h4 = peindre(app, d4, undefined);
  const w4 = lis(h4).filter((li) => adrDe(li) === WMT);
  assert.equal(w4.length, 1, 'WMTc with a Buy on its row is listed again'); assert.ok(/data-acheter="/.test(w4[0]));
}
await cas('E. the « can\'t buy » list: every display-only stock, a plain reason, never a Buy', () => marketList(read('app.html')));

/* ── F. 375 px rules (static; the boxes are measured in a browser) ── */
function css375(app) {
  const i = app.indexOf('/* ⛔ 2026-11-19 — PHONE WIDTH 375 px');
  assert.ok(i > 0, '375 block missing');
  const blk = app.slice(i, app.indexOf('</style>', i));
  const m420 = blk.slice(blk.indexOf('@media (max-width:420px){'), blk.indexOf('@media (max-width:600px){'));
  const m600 = blk.slice(blk.indexOf('@media (max-width:600px){'));
  assert.match(m420, /\.navIn\{grid-template-columns:repeat\(10,minmax\(max-content,1fr\)\)\}/, 'nav tabs may shrink under their label');
  assert.match(m420, /\.navB\{white-space:nowrap;min-width:max-content\}/, 'nav label may wrap or overflow');
  assert.match(m420, /\.tete \.droite\{flex-wrap:wrap;overflow-x:visible;row-gap:6px\}/, 'header chips scroll off the edge');
  assert.match(m420, /#v-map \.mapBarre input\{min-width:0\}/, 'the search field pushes Find under Info');
  assert.match(m420, /\.wActions4\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/, 'four wallet actions in four columns');
  assert.match(m420, /\.wActions4 \.wAct\{overflow-wrap:normal;white-space:nowrap\}/, 'Receive may break as Receiv/e');
  assert.match(m600, /\.jeuBandeau,\.jeuBandeau\[data-n="7"\],\.jeuBandeau\[data-slots="1"\]\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\);overflow:visible/, 'game tiles scroll off the edge');
  /* the block comes AFTER the older rules it overrides (same specificity: the later one wins) */
  assert.ok(i > app.indexOf('.wActions4 .wAct{min-width:0;overflow-wrap:anywhere;text-align:center}'), 'the 375 block is before the wallet rule it overrides');
  assert.ok(i > app.indexOf('.jeuBandeau>.jeuJeu{flex:0 0 140px;'), 'the 375 block is before the game-strip rule it overrides');
  assert.ok(i > app.indexOf('.tete .droite{order:2;flex:1 1 100%;margin-left:0;flex-wrap:nowrap;overflow-x:auto;'), 'the 375 block is before the header rule it overrides');
}
await cas('F. 375 px: each reported overlap is made impossible by a rule placed after the rule it overrides', () => css375(read('app.html')));

/* ── G. mutants ── */
console.log('G. mutants');
let tues = 0, total = 0;
async function mutantModule(nom, file, from, to, key, run) {
  total += 1;
  const src = read(file);
  if (!src.includes(from) || src.indexOf(from) !== src.lastIndexOf(from)) { console.log('  KO  mutant « ' + nom + ' »: anchor missing or not unique'); ko += 1; return; }
  const mut = file.replace(/\.js$/, '.mut-' + total + '.js');
  writeFileSync(join(ICI, mut), src.replace(from, to));
  let rouge = false;
  try { await run({ ...REAL, [key]: await imp(mut) }); } catch (_) { rouge = true; } finally { if (existsSync(join(ICI, mut))) unlinkSync(join(ICI, mut)); }
  if (rouge) { tues += 1; console.log('  ok  mutant killed: ' + nom); } else { ko += 1; console.log('  KO  mutant SURVIVED: ' + nom); }
}
async function mutantTexte(nom, file, from, to, run) {
  total += 1;
  const src = read(file);
  if (!src.includes(from) || src.indexOf(from) !== src.lastIndexOf(from)) { console.log('  KO  mutant « ' + nom + ' »: anchor missing or not unique'); ko += 1; return; }
  let rouge = false;
  try { await run(src.replace(from, to)); } catch (_) { rouge = true; }
  if (rouge) { tues += 1; console.log('  ok  mutant killed: ' + nom); } else { ko += 1; console.log('  KO  mutant SURVIVED: ' + nom); }
}
await mutantModule('an older census code is not re-run', 'stock-census.js', "  if (census.code !== code) return { reason: 'CODE', missing: [] };\n", '', 'census', C.A);
await mutantModule('a missed stock is not re-read', 'stock-census.js', "return missing.length ? { reason: 'COVERAGE', missing } : null;", 'return null;', 'census', C.A);
await mutantModule('the pass does not write its code', 'stock-census.js', 'return { v: CENSUS_VERSION, code: CENSUS_CODE, t: t0,', 'return { v: CENSUS_VERSION, t: t0,', 'census', C.A);
await mutantModule('a partial pass moves the census date', 'stock-census.js', "complete: { t: partial.t, n: partial.records.length } };", "t: partial.t, complete: { t: partial.t, n: partial.records.length } };", 'census', C.A);
await mutantModule('the registry check is dropped (HORS_REGISTRE gets a Buy)', 'stock-census.js', "if (admise !== true || !rec || typeof rec !== 'object' || rec.passes !== true) return route;", "if (!rec || typeof rec !== 'object' || rec.passes !== true) return route;", 'census', C.B);
await mutantModule('a failing record gives a Buy', 'stock-census.js', "if (admise !== true || !rec || typeof rec !== 'object' || rec.passes !== true) return route;", "if (admise !== true || !rec || typeof rec !== 'object') return route;", 'census', C.B);
await mutantModule('a stale record gives a Buy', 'stock-census.js', 'now - t <= maxAgeMs && t <= now + 60000)) return route;', 't <= now + 60000)) return route;', 'census', C.B);
await mutantModule('an older census overrides a fresher route read', 'stock-census.js', "if (route && route.venues && route.venues['aero-new'] && Number(routeT) >= t) return route;", '', 'census', C.B);
await mutantModule('another venue becomes the rail venue', 'stock-census.js', "if (!b || b.venue !== 'aero-new' || b.passe !== true ||", "if (!b || b.passe !== true ||", 'census', C.B);
await mutantModule('a usual route that passes is overridden', 'stock-census.js', "if (route && (route.meilleure === 'aero-new' || route.achetable === true)) return route;", "if (route && route.meilleure === 'aero-new') return route;", 'census', C.B);
await mutantModule('the proven creations are not candidates', 'actions-chaine.js', "  for (const [a, g] of registre) mettre(a, 'registre', g.tx, g.symbole);\n", '', 'chaine', C.C);
await mutantModule('the registry tx replaces an announced one', 'actions-chaine.js', "  for (const [a, g] of registre) mettre(a, 'registre', g.tx, g.symbole);\n", "  for (const [a, g] of registre) { mettre(a, 'registre', g.tx, g.symbole); m.get(a).tx = g.tx; }\n", 'chaine', C.C);
await mutantTexte('the rail ignores the census', 'serveur-web.js', '  return routeAvecRecensement(a, r ? v : null);\n}', '  return r;\n}', serverWiring);
await mutantTexte('the boot check is gone (24 h wait)', 'serveur-web.js', "  setTimeout(() => { verifierRecensement(); }, 180000).unref?.();\n", '', serverWiring);
await mutantTexte('the Market rows ignore the census', 'serveur-web.js', 'l.routeAction = rL ? routeAvecRecensement(a, rL === vL?.r ? vL : { r: rL, t: null }) : null;', 'l.routeAction = rL;', serverWiring);
await mutantTexte('display-only stocks are not listed', 'app.html', 'const sansLigneVues = sansLigneVues0.concat(seulementAffichees);', 'const sansLigneVues = sansLigneVues0;', marketList);
await mutantTexte('a display-only stock with a Buy is listed again', 'app.html', ".filter((x) => !dejaListees.has(x.adr) && !new RegExp('data-acheter(-rail|-fiche)?=\"' + x.adr + '\"', 'i').test(lignesHtml))", '.filter((x) => !dejaListees.has(x.adr))', marketList);
await mutantTexte('a display-only stock is listed twice', 'app.html', ".filter((x) => !dejaListees.has(x.adr) && !new RegExp(", ".filter((x) => true && !new RegExp(", (t) => { const d = JSON.parse(JSON.stringify(PROD)); d.actionsChaine.liste.push({ adr: ANT, sym: 'ANTc', unites: '830418190205', table: false, route: 'SANS_POOL_ROUTEUR', meilleure: null, phrase: 'x' }); const n = lis(peindre(t, d, undefined)).filter((li) => adrDe(li) === ANT).length; assert.equal(n, 1); });
await mutantTexte('the display-only flag is not passed (« its route is not read yet »)', 'app.html', ', displayOnly: x.displayOnly === true, unites: x.unites ?? null });', ' });', marketList);
await mutantTexte('the header chips scroll off the edge again', 'app.html', '.tete .droite{flex-wrap:wrap;overflow-x:visible;row-gap:6px}', '.tete .droite{row-gap:6px}', css375);
await mutantTexte('Receive breaks again', 'app.html', '  .wActions4{grid-template-columns:repeat(2,minmax(0,1fr))}\n', '', css375);
await mutantTexte('the game tiles scroll off the edge again', 'app.html', '{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));overflow:visible;scroll-snap-type:none;padding:0}', '{display:flex}', css375);
await mutantTexte('Find pushed under Info again', 'app.html', '  #v-map .mapBarre input{min-width:0}\n', '', css375);
await mutantTexte('nav tabs shrink under their label again', 'app.html', '  .navIn{grid-template-columns:repeat(10,minmax(max-content,1fr))}\n', '', css375);
/* stock-copy: the display-only reason */
await (async () => {
  total += 1;
  const nb = (await import('./stock-copy.js')).noBuyLine;
  const run = (f) => {
    assert.equal(f({ sym: 'WMTc', displayOnly: true }), 'WMTc — ' + DISPLAY_ONLY_NOT_MEASURED);
    assert.equal(f({ sym: 'WMTc', displayOnly: true, unites: '0' }), 'WMTc — 0 units issued on Base');
    assert.equal(f({ sym: 'XYZc' }), 'XYZc — its route is not read yet', 'a registry stock changed wording');
  };
  await cas('H. noBuyLine for a display-only stock', () => run(nb));
  const src = read('stock-copy.js');
  const from = "(displayOnly && !code && !phrase ? DISPLAY_ONLY_NOT_MEASURED : plainServerReason(code, phrase))";
  assert.ok(src.includes(from));
  const mut = 'stock-copy.mut-h.js';
  writeFileSync(join(ICI, mut), src.replace(from, 'plainServerReason(code, phrase)'));
  let rouge = false;
  try { run((await imp(mut)).noBuyLine); } catch (_) { rouge = true; } finally { unlinkSync(join(ICI, mut)); }
  if (rouge) { tues += 1; console.log('  ok  mutant killed: display-only says « its route is not read yet »'); } else { ko += 1; console.log('  KO  mutant SURVIVED: display-only reason'); }
})();

console.log(ok + ' ok, ' + ko + ' KO · mutants ' + tues + '/' + total + ' killed');
console.log('NOT PROVEN HERE: mainnet depths (sonde-census-stocks-20261119.mjs), the fork buy (banc-census-rail-fork-20261119.mjs), the 375 px boxes (browser).');
if (ko) process.exit(1);
