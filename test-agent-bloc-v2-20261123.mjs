/* test-agent-bloc-v2-20261123.mjs — the reference-gap brain (agent-bloc.js ordreAgentV2), its shadow ledger, and its wiring in SHADOW.
 * CHECKS: (A) the rule, each line RUN: the entry threshold at exactly round trip + 0.25 % (NON-STRICT: at the threshold it buys — pinned),
 *   the most negative gap and the tie rule, the convergence exit, today's exits kept, no buy without a feed or on a feed that is not
 *   read / frozen / stale, the pool price never replaced by a market row, every limit of the owner, replayability, the stock-agent case,
 *   the per-token comparison (SNDK); (B) the shadow ledger (pure) and its record in the browser; (C) the page asks v2 in shadow only;
 *   (D) REPLAY: the study's own historical series run through ordreAgentV2, compared with the study's result (c);
 *   (E) MUTANTS of ordreAgentV2 itself, each loaded from a temp copy (imports made absolute: never "killed" by a missing module) and
 *   shown red on the checks that need the line it lost — and, for three of them, on the replay.
 * DOES NOT PROVE: that the rule earns money live (the replay is the study's 38.6 days of third-party hourly closes, gas not counted),
 *   the swap path (unchanged, the current brain's), the page running in a browser (its shadow wiring is read in the source here). */
import { pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dayOf } from './fly-day.js';
import { fraicheurReference, FEEDS_CHAINLINK } from './reference-action.js';
import * as A from './agent-bloc.js';
import * as L from './agents-local.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');
const A1 = adr(0x10), A2 = adr(0x11), NF = adr(0x12), TB = '0xb200000000000000000000ba9bf8330307f8830e';
const NOW = Date.UTC(2026, 10, 23, 12, 0, 0), TODAY = dayOf(NOW), HR = Math.floor(NOW / 3600000);
const caps = { parTrade: 5, volume24h: 20, tradesParJour: 3, stopPertePct: 20, coutMaxBps: 100 };
const ref = (px, fraicheur = 'A_JOUR', etat = 'LU') => ({ etat, fraicheur, prixUsd: px });
const rows = (px = {}) => [{ adr: A1, sym: 'AAA', prix: px[A1] || 100, liq: 1e6, ch1: 0, ch24: 0 }, { adr: A2, sym: 'BBB', prix: px[A2] || 100, liq: 1e6, ch1: 0, ch24: 0 }, { adr: NF, sym: 'NOFEED', prix: px[NF] || 100, liq: 1e6, ch1: 9, ch24: 9 }];
/* one stock (A1) with a feed, round trip 10 bps: the threshold is -0.35 % */
const E = (x = {}) => ({ tick: HR, heure: HR, lignes: rows(), bloc: adr(1), stocks: new Set([A1]), tenues: {}, couts: {}, depuis: {}, usdc: 100, jour: {}, maintenant: NOW, today: TODAY, caps, base: 100, valeur: 100,
  pools: { [A1]: 99 }, refs: { [A1]: ref(100) }, allerRetour: { [A1]: 10 }, ...x });
const gel = (o) => JSON.stringify(o, (k, v) => (v instanceof Set ? [...v] : v));

/* ── (A) the rule: every check is a function of the module under test (the real one, then each mutant) ── */
const verifs = (M) => {
  const V = (x) => M.ordreAgentV2(E(x));
  const achete = (r, tok) => !!(r.ordre && r.ordre.side === 'buy' && r.ordre.token === tok);
  const vend = (r, tok) => !!(r.ordre && r.ordre.side === 'sell' && r.ordre.token === tok);
  const rien = (r) => r.ordre === null && !r.stop;
  const paye = (r) => (r.ordre ? r.ordre.usdc : null);
  const a1 = (pool, x = {}) => V({ pools: { [A1]: pool }, ...x });
  /* a holding: 0.05 units bought for $5 at 100 */
  const tenu = (pool, refPx, x = {}) => V({ tenues: { [A1]: 0.05 }, couts: { [A1]: 5 }, depuis: { [A1]: HR - 2 }, pools: { [A1]: pool }, refs: { [A1]: refPx === null ? { etat: 'NON_LU' } : ref(refPx) }, ...x });
  const deux = (g1, g2, ordre = [A1, A2]) => V({ stocks: new Set(ordre), pools: { [A1]: 100 + g1, [A2]: 100 + g2 }, refs: { [A1]: ref(100), [A2]: ref(100) }, allerRetour: { [A1]: 10, [A2]: 10 } });
  const plein = { day: TODAY, today: 3 };
  const v1 = (x) => M.ordreAgent(E(x));
  return {
    seuilExactAchete: achete(a1(99.65), A1) && achete(a1(99.64), A1),
    seuilJusteAuDessusAttend: rien(a1(99.66)) && rien(a1(99.7)),
    margeEnPlusDuCout: rien(a1(99.74, { allerRetour: { [A1]: 0 } })) === false && achete(a1(99.75, { allerRetour: { [A1]: 0 } }), A1) && rien(a1(99.76, { allerRetour: { [A1]: 0 } })),
    coutDansLeSeuil: rien(a1(99.4, { allerRetour: { [A1]: 40 } })) && achete(a1(99.35, { allerRetour: { [A1]: 40 } }), A1),
    signe: rien(a1(101)) && rien(a1(100.35)) && rien(a1(100)) && achete(a1(99), A1),
    plusNegatif: achete(deux(-0.5, -0.9), A2) && achete(deux(-0.9, -0.5), A1) && achete(deux(-0.9, -0.5, [A2, A1]), A1),
    egaliteAdresseBasse: achete(deux(-0.7, -0.7), A1) && achete(deux(-0.7, -0.7, [A2, A1]), A1),
    convergenceVend: vend(tenu(100.2, 100.1), A1) && tenu(100.2, 100.1).pourquoi === 'sells AAA: its pool caught up with the Chainlink price ($100.20 vs $100.10): +0.20 %' && (tenu(100.2, 100.1).ordre || {}).qte === 0.05,
    convergenceAZero: vend(tenu(100.2, 100.2), A1),
    convergenceMemeEnPerte: vend(tenu(99, 98.9), A1) && tenu(99, 98.9).pourquoi === 'sells AAA: its pool caught up with the Chainlink price ($99.00 vs $98.90): -1.00 %',
    sousLaReferenceGarde: rien(tenu(100.2, 100.3)) && rien(tenu(99, 100)),
    sortiesGardees: tenu(103.5, 110).pourquoi === 'takes its gain (+3.5 %)' && vend(tenu(103.5, 110), A1) && tenu(96.5, 110).pourquoi === 'cuts its loss (-3.5 %)' && vend(tenu(96.5, 110), A1)
      && tenu(101, 110, { depuis: { [A1]: HR - 24 } }).pourquoi === 'held 24 hours: back to USDC (+1.0 %)' && rien(tenu(101, 110, { depuis: { [A1]: HR - 23 } })),
    sortieSansReference: vend(tenu(103.5, null), A1) && vend(tenu(96.5, null), A1) && rien(tenu(101, null)),
    /* a holding without a feed, not in `stocks`, priced from its market row: today's exits */
    sortieSansFeed: (() => { const r = V({ lignes: rows({ [NF]: 103.5 }), tenues: { [NF]: 0.05 }, couts: { [NF]: 5 }, pools: {}, refs: {} }); return vend(r, NF) && r.pourquoi === 'takes its gain (+3.5 %)'; })(),
    sortieSansCoutJamais: rien(V({ tenues: { [A1]: 0.05 }, couts: {}, pools: { [A1]: 150 }, refs: { [A1]: ref(100) } })),
    sortieAvantEntree: vend(V({ stocks: new Set([A1, A2]), tenues: { [A2]: 0.05 }, couts: { [A2]: 5 }, pools: { [A1]: 99, [A2]: 100 }, refs: { [A1]: ref(100), [A2]: ref(100) }, allerRetour: { [A1]: 10, [A2]: 10 } }), A2),
    sortieAdresseBasse: (() => { const x = (ordre) => V({ tenues: Object.fromEntries(ordre.map((a) => [a, 0.05])), couts: { [A1]: 5, [A2]: 5 }, pools: { [A1]: 100, [A2]: 100 }, refs: { [A1]: ref(100), [A2]: ref(100) } }); return vend(x([A1, A2]), A1) && vend(x([A2, A1]), A1); })(),
    sansFeedJamais: rien(V({ stocks: new Set([NF]), pools: { [NF]: 50 }, refs: {}, allerRetour: { [NF]: 10 } })) && rien(V({ stocks: new Set([NF]), pools: { [NF]: 50 }, refs: { [NF]: { etat: 'NON_DISPONIBLE' } }, allerRetour: { [NF]: 10 } }))
      && /^waits: nothing to open/.test(V({ stocks: new Set([NF]), pools: { [NF]: 50 }, refs: {}, allerRetour: { [NF]: 10 } }).pourquoi),
    /* momentum is not a signal: a stock up 5 % this hour and over 24 h, at its reference, is not bought; down 5 %, 1 % under, it is */
    momentumRetire: rien(V({ lignes: rows().map((l) => ({ ...l, ch1: 5, ch24: 5 })), pools: { [A1]: 100 } })) && achete(V({ lignes: rows().map((l) => ({ ...l, ch1: -5, ch24: -5 })) }), A1),
    etatsAcceptes: achete(V({ refs: { [A1]: ref(100, 'A_JOUR') } }), A1) && achete(V({ refs: { [A1]: ref(100, 'DERNIERE_VALEUR') } }), A1) && M.REF_GAP.states.join() === 'A_JOUR,DERNIERE_VALEUR' && Object.isFrozen(M.REF_GAP) && Object.isFrozen(M.REF_GAP.states),
    etatGeleOuPerimeJamais: rien(V({ refs: { [A1]: ref(100, 'FIGE_PAUSE') } })) && rien(V({ refs: { [A1]: ref(100, 'PERIME') } })) && rien(V({ refs: { [A1]: ref(100, null) } })) && rien(V({ refs: { [A1]: { etat: 'LU', prixUsd: 100 } } }))
      && V({ refs: { [A1]: ref(100, 'FIGE_PAUSE') } }).pourquoi === 'waits: the Chainlink price of AAA is frozen or out of date (not used)',
    referenceNonLueJamais: rien(V({ refs: { [A1]: { etat: 'NON_LU' } } })) && rien(V({ refs: { [A1]: ref(100, 'A_JOUR', 'NON_LU') } })) && rien(V({ refs: { [A1]: ref(0) } })) && rien(V({ refs: { [A1]: ref(NaN) } }))
      && V({ refs: { [A1]: { etat: 'NON_LU' } } }).pourquoi === 'waits: the Chainlink price of AAA was not read this turn (no guess)',
    convergencePasSurFeedGele: rien(V({ tenues: { [A1]: 0.05 }, couts: { [A1]: 5 }, depuis: { [A1]: HR - 2 }, pools: { [A1]: 101 }, refs: { [A1]: ref(100, 'FIGE_PAUSE') } })),
    /* the pool price is the pool's: a market row far under the reference is never taken for it */
    poolNonLuJamais: rien(V({ lignes: rows({ [A1]: 90 }), pools: {} })) && V({ lignes: rows({ [A1]: 90 }), pools: {} }).pourquoi === 'waits: the pool price of AAA was not read this turn (no guess)' && rien(V({ lignes: rows({ [A1]: 90 }), pools: { [A1]: 0 } })),
    capParTrade: paye(V({})) === 5 && paye(V({ usdc: 8 })) === 2 && paye(V({ usdc: 2 })) === 1 && paye(V({ usdc: 4.2 })) === 1.05,
    sousUnDollarJamais: rien(V({ usdc: 0.5 })) && V({ usdc: 0.5 }).pourquoi === 'a buy under $1 is not worth its gas: skipped' && rien(V({ usdc: 0 })),
    capTradesJourAchat: rien(V({ jour: plein })) && V({ jour: plein }).pourquoi === 'your trades-per-day limit is reached' && achete(V({ jour: { day: TODAY, today: 2 } }), A1),
    capTradesJourVente: (() => { const r = tenu(100.2, 100.1, { jour: plein }); return r.ordre === null && r.pourquoi === 'your trades-per-day limit is reached' && r.decision.cible === A1 && r.decision.action === 'sell'; })(),
    capVolume: rien(V({ jour: { volumes: [{ t: NOW - 1000, usdc: 19 }] } })) && V({ jour: { volumes: [{ t: NOW - 1000, usdc: 19 }] } }).pourquoi === 'your 24 h volume limit is reached' && achete(V({ jour: { volumes: [{ t: NOW - 1000, usdc: 15 }] } }), A1),
    plafondCout: rien(a1(95, { allerRetour: { [A1]: 150 } })) && achete(a1(95, { allerRetour: { [A1]: 100 } }), A1) && rien(a1(95, { allerRetour: { [A1]: 101 } }))
      && rien(a1(95, { allerRetour: { [A1]: 60 }, caps: { ...caps, coutMaxBps: 50 } })) && achete(a1(95, { allerRetour: { [A1]: 50 }, caps: { ...caps, coutMaxBps: 50 } }), A1),
    plafondCoutParDefaut: (() => { const sans = { parTrade: 5, volume24h: 20, tradesParJour: 3, stopPertePct: 20 }; return achete(a1(95, { allerRetour: { [A1]: 100 }, caps: sans }), A1) && rien(a1(95, { allerRetour: { [A1]: 101 }, caps: sans })); })(),
    coutNonMesureJamais: rien(a1(95, { allerRetour: {} })) && rien(a1(95, { allerRetour: { [A1]: null } })) && rien(a1(95, { allerRetour: { [A1]: 'x' } })) && rien(a1(95, { allerRetour: { [A1]: -5 } })),
    arretPerte: V({ base: 100, valeur: 75 }).stop === true && V({ base: 100, valeur: 75 }).ordre === null && gel(V({ base: 100, valeur: 75 })) === gel(v1({ base: 100, valeur: 75 })),
    tblockDAbord: gel(V({ tblock: TB, aConvertir: 3 })) === gel(v1({ tblock: TB, aConvertir: 3 })) && achete(V({ tblock: TB, aConvertir: 3 }), TB) && paye(V({ tblock: TB, aConvertir: 40 })) === 5
      && gel(V({ tblock: TB, aConvertir: 40 })) === gel(v1({ tblock: TB, aConvertir: 40 })) && achete(V({ tblock: TB, aConvertir: 0.5 }), A1) && !achete(V({ tblock: TB, aConvertir: 3, jour: plein }), TB),
    dejaTenuPasRachete: (() => { const r = V({ stocks: new Set([A1, A2]), tenues: { [A1]: 0.05 }, couts: { [A1]: 5 }, depuis: { [A1]: HR - 1 }, pools: { [A1]: 99, [A2]: 99.5 }, refs: { [A1]: ref(100), [A2]: ref(100) }, allerRetour: { [A1]: 10, [A2]: 10 } }); return achete(r, A2); })()
      && rien(V({ tenues: { [A1]: 0.05 }, couts: { [A1]: 5 }, depuis: { [A1]: HR - 1 } })),
    rejouable: (() => { const e = E({ stocks: new Set([A2, A1]), pools: { [A1]: 99, [A2]: 98.5 }, refs: { [A1]: ref(100), [A2]: ref(100) }, allerRetour: { [A1]: 10, [A2]: 10 } }), avant = gel(e);
      const r1 = M.ordreAgentV2(e), r2 = M.ordreAgentV2(e), r3 = M.ordreAgentV2(JSON.parse(avant, (k, v) => (k === 'stocks' ? new Set(v) : v)));
      return gel(r1) === gel(r2) && gel(r1) === gel(r3) && gel(e) === avant && achete(r1, A2); })(),
    /* a stock agent: its one stock, the same rule; a better gap elsewhere is not its business; a stock without a feed is never opened */
    agentAction: achete(V({ stocks: new Set([A1]), pools: { [A1]: 99.6, [A2]: 90 }, refs: { [A1]: ref(100), [A2]: ref(100) }, allerRetour: { [A1]: 10, [A2]: 10 } }), A1)
      && rien(V({ stocks: new Set([A1]), pools: { [A1]: 99.7, [A2]: 90 }, refs: { [A1]: ref(100), [A2]: ref(100) }, allerRetour: { [A1]: 10, [A2]: 10 } }))
      && rien(V({ stocks: new Set([NF]), pools: { [NF]: 50, [A1]: 90 }, refs: { [A1]: ref(100) }, allerRetour: { [NF]: 10, [A1]: 10 } }))
      && V({ stocks: new Set() }).pourquoi === 'waits: no stock is buyable within your limits right now',
    /* SNDK: a multiplier of 8 on the token, the pool at the feed x 1 — compared per token, never multiplied */
    parJetonJamaisMultiplie: (() => { const r = V({ lignes: [{ adr: A1, sym: 'SNDKc', prix: 643 }], pools: { [A1]: 649.44 * 0.99 }, refs: { [A1]: { ...ref(649.44, 'DERNIERE_VALEUR'), multiplicateur: '8000000000000000000' } }, multiplicateur: { [A1]: 8 }, allerRetour: { [A1]: 13 } });
      return achete(r, A1) && r.pourquoi === 'buys SNDKc: its pool is 1.00 % under the Chainlink price ($642.95 vs $649.44), more than its 0.13 % round trip plus a 0.25 % margin' && Math.abs(M.ecartReferencePct(665.2441225073154, ref(649.44)) - 2.4335) < 0.001; })(),
    phraseAchat: (() => { const r = V({ lignes: [{ adr: A1, sym: 'NVDAc', prix: 130 }], pools: { [A1]: 129.82480034 * (1 - 0.0062) }, refs: { [A1]: ref(129.82480034) } }); return r.pourquoi === 'buys NVDAc: its pool is 0.62 % under the Chainlink price ($129.02 vs $129.82), more than its 0.10 % round trip plus a 0.25 % margin' && r.decision.raison === r.pourquoi; })(),
    phraseAttente: a1(99.79).pourquoi === 'waits: no stock\'s pool is under its Chainlink price by more than its round trip plus 0.25 % (closest: AAA -0.21 %)' && a1(100.5).pourquoi.endsWith('(closest: AAA +0.50 %)')
      && deux(-0.2, -0.3).pourquoi.endsWith('(closest: BBB -0.30 %)'),
    lecturesRendues: (() => { const d = a1(99).decision, w = a1(99.9).decision, s = tenu(100.2, 100.1).decision;
      return d.action === 'buy' && d.cible === A1 && d.pool === 99 && d.reference === 100 && d.coutBps === 10 && Math.abs(d.ecartPct + 1) < 1e-9 && d.montant === 5
        && w.action === 'hold' && w.pool === 99.9 && w.reference === 100 && s.action === 'sell' && s.pool === 100.2 && s.reference === 100.1 && s.ecartPct > 0; })(),
    /* ── the shadow ledger ── */
    ombreAchatPuisVente: (() => {
      let reg = M.ombreVide(NOW); const gele = gel(reg);
      const lu = { pools: { [A1]: 99 }, allerRetour: { [A1]: 10 }, noms: { [A1]: 'AAA' }, at: NOW, heure: HR, today: TODAY };
      const r = M.ordreAgentV2(M.etatOmbre(reg, E({ usdc: 0, valeur: 100 }))); /* the real wallet holds no USDC: the shadow decides on the wallet's value */
      const reg1 = M.pasOmbre(reg, r, lu);
      const o = reg1.ouvertes[A1], intact = gel(reg) === gele;
      const e2 = M.etatOmbre(reg1, E({ pools: { [A1]: 100 }, refs: { [A1]: ref(100) }, heure: HR + 1, tick: HR + 1 }));
      const r2 = M.ordreAgentV2(e2), reg2 = M.pasOmbre(reg1, r2, { ...lu, pools: { [A1]: 100 }, at: NOW + 3600000, heure: HR + 1 });
      const net = (100 / 99 - 1) * 100 - 0.10;
      return achete(r, A1) && intact && o && o.prix === 99 && o.usd === 5 && o.coutBps === 10 && o.heure === HR && reg1.n === 0 && reg1.jour.today === 1
        && Math.abs(e2.tenues[A1] - 5 / 99) < 1e-12 && e2.couts[A1] === 5 && e2.depuis[A1] === HR && e2.usdc === 95 && e2.tblock === null && e2.aConvertir === 0
        && vend(r2, A1) && reg2.n === 1 && reg2.gagnants === 1 && Math.abs(reg2.netPct - net) < 1e-9 && !reg2.ouvertes[A1] && reg2.clos.length === 1 && reg2.clos[0].heures === 1 && reg2.jour.today === 2
        && M.phraseOmbre(reg2).startsWith('Chainlink-gap rule, watched since 2026-11-23: 1 trade, net +' + net.toFixed(2) + ' %') && /not traded/.test(M.phraseOmbre(reg2))
        && M.phraseOmbre(reg1).startsWith('Chainlink-gap rule, watched since 2026-11-23: 0 trades, net +0.00 %, 1 open') && M.phraseOmbre(null) === '';
    })(),
    ombreSansPrixRien: (() => { const reg = M.ombreVide(NOW), r = { ordre: { side: 'buy', token: A1, usdc: 5 }, pourquoi: 'x' };
      const s = M.pasOmbre(reg, r, { pools: {}, at: NOW, heure: HR, today: TODAY }), u = M.pasOmbre(reg, { ordre: { side: 'sell', token: A1, qte: 1 }, pourquoi: 'y' }, { pools: { [A1]: 100 }, at: NOW, heure: HR, today: TODAY });
      const tb = M.pasOmbre(reg, { ordre: { side: 'buy', token: TB, usdc: 3, tblock: true }, pourquoi: 'z' }, { pools: { [TB]: 1 }, at: NOW, heure: HR, today: TODAY });
      return Object.keys(s.ouvertes).length === 0 && s.dernier.texte === 'x' && u.n === 0 && Object.keys(tb.ouvertes).length === 0 && M.pasOmbre(reg, { ordre: null, pourquoi: 'waits' }, {}).dernier.texte === 'waits'; })(),
    ombrePerteNette: (() => { const reg = M.pasOmbre(M.ombreVide(NOW), { ordre: { side: 'buy', token: A1, usdc: 5 }, pourquoi: 'b' }, { pools: { [A1]: 100 }, allerRetour: { [A1]: 30 }, at: NOW, heure: HR, today: TODAY });
      const s = M.pasOmbre(reg, { ordre: { side: 'sell', token: A1, qte: 0.05 }, pourquoi: 's' }, { pools: { [A1]: 100.2 }, at: NOW, heure: HR + 3, today: TODAY });
      return s.n === 1 && s.gagnants === 0 && Math.abs(s.netPct - (0.2 - 0.3)) < 1e-9 && /net -0\.10 %/.test(M.phraseOmbre(s)); })(),
  };
};
{
  const v0 = verifs(A);
  for (const [k, v] of Object.entries(v0)) t('(A) ' + k, v === true);
}
/* the names of the accepted states are the SERVER's own (reference-action.js fraicheurReference, what /api/actions/reference/ serves) */
{
  const lundi = Date.UTC(2026, 10, 23, 15, 0, 0) / 1000, samedi = Date.UTC(2026, 10, 21, 15, 0, 0) / 1000;
  const f = (x) => fraicheurReference(x).fraicheur;
  t('(A) the accepted states are the server\'s own names: a fresh weekday value and a weekend value are accepted, a paused or stale one is not',
    A.REF_GAP.states.includes(f({ majA: lundi - 3600, maintenantSec: lundi, pause: false })) && A.REF_GAP.states.includes(f({ majA: samedi - 90000, maintenantSec: samedi, pause: false }))
    && !A.REF_GAP.states.includes(f({ majA: lundi - 3600, maintenantSec: lundi, pause: true })) && !A.REF_GAP.states.includes(f({ majA: lundi - 200000, maintenantSec: lundi, pause: false }))
    && A.lectureReference({ etat: 'LU', fraicheur: f({ majA: lundi - 3600, maintenantSec: lundi, pause: false }), prixUsd: 10 }) === 'ok' && A.lectureReference({ etat: 'NON_DISPONIBLE' }) === 'none' && A.lectureReference(null) === 'none');
  const src = readFileSync(new URL('./agent-bloc.js', import.meta.url), 'utf8'), v2 = src.slice(src.indexOf('export function ordreAgentV2('), src.indexOf('/* ══ 2026-11-23 — V2\'s SHADOW LEDGER'));
  t('(A) ordreAgentV2 has no clock, no randomness, no network and never calls the ghost decider (momentum is not in it)', v2.length > 2000 && !/Date\.|Math\.random|fetch\(|decider\(|ch1|ch24/.test(v2));
  t('(A) the measured caveats are written next to the rule (fades with delay, weaker in US hours, 10 stocks, per token never multiplied)',
    /FADES WITH DELAY[^\n]*\+0\.19 %/.test(src) && /WEAKER WHILE THE US MARKET IS OPEN/.test(src) && /ONLY 10 STOCKS/.test(src) && /PER TOKEN, NEVER MULTIPLIED/.test(src) && /gas NOT counted/.test(src));
  t('(A) the current brain is untouched: ordreAgent still asks the ghost decider and v2 comes after it', src.indexOf('export function ordreAgent(etat)') < src.indexOf('const decision = decider(miroir') && src.indexOf('const decision = decider(miroir') < src.indexOf('export function ordreAgentV2('));
}

/* ── (F) SECURITY REVIEW 2026-11-23 — can a bad server answer make it BUY? Each check is a function of the module (the real one, then
 *   the mutants in (E)). Written BEFORE the fixes and run red on commit 7783d540: uniteFausseJamais, convergenceSurUniteFausse,
 *   ageRefuse, multiplicateurEnAttente (and ombreVolumeNegatif in (B)). The others were already green and pin what holds. ── */
const revue = (M) => {
  const V = (x) => M.ordreAgentV2(E(x));
  const achete = (r, tok) => !!(r.ordre && r.ordre.side === 'buy' && r.ordre.token === tok);
  const rien = (r) => r.ordre === null && !r.stop;
  const tenu = (pool, refObj) => V({ tenues: { [A1]: 0.05 }, couts: { [A1]: 5 }, depuis: { [A1]: HR - 2 }, pools: { [A1]: pool }, refs: { [A1]: refObj } });
  const J = 86400;
  return {
    /* a price in another unit (a pool read in cents, a reference multiplied by SNDKc's x8): a -99 % or -87.5 % "gap" is a reading error */
    uniteFausseJamais: rien(V({ pools: { [A1]: 0.99 } })) && rien(V({ refs: { [A1]: ref(800) } })) && rien(V({ pools: { [A1]: 649.44 }, refs: { [A1]: ref(649.44 * 8) } }))
      && /a reading error, not a signal/.test(V({ pools: { [A1]: 0.99 } }).pourquoi),
    /* ...while every gap the study's series measured is still a gap: its largest was -12.08 % (MSTRc, 2026-11-14 23:00 UTC) */
    ecartMesureGarde: achete(V({ pools: { [A1]: 87.92 } }), A1) && achete(V({ pools: { [A1]: 80.5 } }), A1) && rien(V({ pools: { [A1]: 79.5 } })),
    /* a holding is not sold as "caught up" on a reference read in another unit (here / 100): today's exits judge it */
    convergenceSurUniteFausse: rien(tenu(100.2, ref(1.002))) && /^sells /.test(tenu(100.2, ref(100.1)).pourquoi),
    /* a reference too old (a weekend value of a feed stopped mid-week), dated in the future, or of an age not read: not used */
    ageRefuse: rien(V({ refs: { [A1]: { ...ref(100, 'DERNIERE_VALEUR'), ageS: 5 * J } } })) && rien(V({ refs: { [A1]: { ...ref(100), ageS: -60 } } })) && rien(V({ refs: { [A1]: { ...ref(100), ageS: null } } }))
      && rien(V({ refs: { [A1]: { ...ref(100), ageS: 'x' } } })) && achete(V({ refs: { [A1]: { ...ref(100, 'DERNIERE_VALEUR'), ageS: 2.4 * J } } }), A1) && achete(V({ refs: { [A1]: ref(100) } }), A1)
      && V({ refs: { [A1]: { ...ref(100, 'DERNIERE_VALEUR'), ageS: 5 * J } } }).pourquoi === 'waits: the Chainlink price of AAA is frozen or out of date (not used)',
    /* a multiplier update scheduled by the issuer and not yet applied: the per-token price is about to change — not opened */
    multiplicateurEnAttente: rien(V({ refs: { [A1]: { ...ref(100), programme: 'EN_ATTENTE' } } })) && achete(V({ refs: { [A1]: { ...ref(100), programme: 'AUCUN' } } }), A1),
    /* already green: NaN, zero, negative, infinite or text prices; a cost not a number */
    prixSalesJamais: [-99, 'abc', Infinity, -Infinity, NaN, '', null, {}].every((p) => rien(V({ pools: { [A1]: p } }))) && [-100, Infinity, 'abc', '', null].every((p) => rien(V({ refs: { [A1]: ref(p) } })))
      && [Infinity, '1e400', NaN].every((c) => rien(V({ allerRetour: { [A1]: c } }))),
    /* already green: a limit or a cash that is not a number never buys; an infinite cash is still bounded by the per-trade limit */
    limitesSalesJamais: rien(V({ caps: { ...caps, parTrade: NaN } })) && rien(V({ caps: { ...caps, tradesParJour: NaN } })) && rien(V({ caps: { ...caps, volume24h: NaN } }))
      && rien(V({ caps: { ...caps, parTrade: -5 } })) && rien(V({ usdc: NaN })) && rien(V({ usdc: -5 })) && (V({ usdc: Infinity }).ordre || {}).usdc === 5 && rien(V({ caps: {} })),
  };
};
{
  for (const [k, v] of Object.entries(revue(A))) t('(F) ' + k, v === true);
}

/* ── (B) the shadow ledger's record in the browser (agents-local.js): its own key, sanitised, never the wallet record ── */
{
  const store = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; } }; };
  const s = store(), B = adr(0xb1), W = adr(0xa1), W2 = adr(0xa2);
  let reg = A.pasOmbre(A.ombreVide(NOW), { ordre: { side: 'buy', token: A1, usdc: 5 }, pourquoi: 'buys AAA' }, { pools: { [A1]: 99 }, allerRetour: { [A1]: 10 }, noms: { [A1]: 'AAA' }, at: NOW, heure: HR, today: TODAY });
  reg = A.pasOmbre(reg, { ordre: { side: 'sell', token: A1, qte: 1 }, pourquoi: 'sells AAA' }, { pools: { [A1]: 100 }, at: NOW + 3600000, heure: HR + 1, today: TODAY });
  reg = A.pasOmbre(reg, { ordre: { side: 'buy', token: A2, usdc: 4 }, pourquoi: 'buys BBB' }, { pools: { [A2]: 50 }, allerRetour: { [A2]: 12 }, noms: { [A2]: 'BBB' }, at: NOW + 7200000, heure: HR + 2, today: TODAY });
  const ecrit = L.writeShadow(s, B, W, reg), lu = L.readShadow(s, B, W);
  t('(B) the ledger is kept and read back whole: 1 closed trade, 1 open, its net, its day counters', ecrit === true && lu && lu.n === 1 && lu.gagnants === 1 && Math.abs(lu.netPct - reg.netPct) < 1e-12 && lu.ouvertes[A2].prix === 50 && lu.ouvertes[A2].coutBps === 12
    && lu.clos.length === 1 && lu.jour.today === 3 && lu.since === NOW && A.phraseOmbre(lu) === A.phraseOmbre(reg), JSON.stringify(lu));
  t('(B) what is read back feeds the next shadow decision (its virtual holding is given to v2)', A.etatOmbre(lu, E()).tenues[A2] === 4 / 50 && A.etatOmbre(lu, E()).couts[A2] === 4);
  t('(B) its own key: one record, named apart from the wallet and the log', s.m.size === 1 && [...s.m.keys()][0] === L.SHADOW_PREFIX + B && L.SHADOW_PREFIX !== L.KEY_PREFIX && L.SHADOW_PREFIX !== L.LOG_PREFIX && !L.SHADOW_PREFIX.startsWith(L.KEY_PREFIX));
  t('(B) another wallet on the same block does not read this ledger; a bad address reads nothing', L.readShadow(s, B, W2) === null && L.readShadow(s, 'nope', W) === null && L.readShadow(s, B, null) === null);
  s.setItem(L.SHADOW_PREFIX + B, '{not json'); const casse = L.readShadow(s, B, W);
  s.setItem(L.SHADOW_PREFIX + B, JSON.stringify({ agent: W, since: NOW, n: 'x', netPct: 'NaN', ouvertes: { [A1]: { prix: -1, usd: 5, heure: 1, coutBps: 1 }, nope: { prix: 1, usd: 1, heure: 1, coutBps: 1 }, [A2]: { prix: 2, usd: 3, heure: 7, coutBps: 9, sym: 'B\u0000B' } }, clos: [{ token: A1, netPct: 1, entree: 1, sortie: 2 }, { token: 'x' }, null], jour: { today: -4, volumes: 'x' }, dernier: { at: NOW, texte: 'ok' } }));
  const sale = L.readShadow(s, B, W);
  t('(B) an unreadable or dirty ledger is never trusted: nothing, or only its valid parts', casse === null && sale && sale.n === 0 && sale.netPct === 0 && Object.keys(sale.ouvertes).join() === A2 && sale.ouvertes[A2].sym === 'B B' && sale.clos.length === 1 && sale.jour.today === undefined && sale.jour.volumes.length === 0, JSON.stringify(sale));
  const plein = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
  /* (F) review: a negative volume in a dirty ledger would lower its 24 h sum (the shadow could then pass the owner's volume limit) */
  s.setItem(L.SHADOW_PREFIX + B, JSON.stringify({ agent: W, since: NOW, jour: { day: TODAY, today: 1, volumes: [{ t: NOW, usdc: -1000 }, { t: NOW, usdc: 4 }] } }));
  t('(F) ombreVolumeNegatif: a negative volume read back is dropped, a real one kept', (() => { const x = L.readShadow(s, B, W); return x && x.jour.volumes.length === 1 && x.jour.volumes[0].usdc === 4; })(), JSON.stringify(L.readShadow(s, B, W)));
  t('(B) a storage that refuses the write answers false and throws nothing', L.writeShadow(plein, B, W, reg) === false && L.writeShadow(s, B, W, null) === false && L.writeShadow(s, 'x', W, reg) === false);
  const s2 = store(); s2.setItem(L.KEY_PREFIX + B, JSON.stringify({ key: '0x' + '11'.repeat(32), address: W, owner: W2, running: true })); L.writeShadow(s2, B, W, reg);
  const liste = L.listLocalAgents(s2, NOW);
  t('(B) the wallet record is untouched by a shadow write, and the shadow record is not listed as an agent', liste.length === 1 && liste[0].address === W && JSON.parse(s2.getItem(L.KEY_PREFIX + B)).key === '0x' + '11'.repeat(32) && !JSON.stringify(s2.getItem(L.SHADOW_PREFIX + B)).includes('11'.repeat(32)));
}

/* ── (C) the page: v2 is asked in SHADOW ONLY; the real orders stay the current brain's ── */
{
  const js = readFileSync(new URL('./agent-page.js', import.meta.url), 'utf8'), html = readFileSync(new URL('./agent.html', import.meta.url), 'utf8');
  const srv = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
  const iO = js.indexOf('async function ombre('), fO = js.indexOf('/* ── 4 · one slot of the owner\'s pace, one decision ── */');
  /* 2026-11-23: the opt-in's section follows ombre() — ombre()'s own body ends where it begins */
  const iOpt = js.indexOf('/* ══ 2026-11-23 — THE OPT-IN, PREPARED'), corps = js.slice(iO, iOpt > iO ? iOpt : fO), optin = js.slice(iOpt, fO);
  const lire = js.slice(js.indexOf('async function lireOmbre('), iO);
  const hre = js.slice(js.indexOf('async function heure() {'), js.indexOf('const TOUR_ATTENTE_MS'));
  t('(C) SHADOW_ONLY is a constant, true, and the page offers no way to change it', /\nconst SHADOW_ONLY = true;\n/.test(js) && (js.match(/SHADOW_ONLY\s*=[^=]/g) || []).length === 1);
  /* 2026-11-23 (opt-in prepared): ordreAgentV2 is called in TWO places — the shadow (always), and heure() only when the opt-in is
   *   active, which needs SHADOW_ONLY false (checked by RUN in (G)) */
  t('(C) ordreAgentV2 is called in TWO places: inside ombre() (one shadow turn at a time), and in heure() only behind regleEcartActive()',
    (js.match(/ordreAgentV2\(/g) || []).length === 2 && iO > 0 && iOpt > iO && fO > iOpt && corps.includes('ordreAgentV2(etatOmbre(reg, {') && /if \(ombreEnVol\) return;/.test(corps)
    /* 2026-11-23: a Buy-and-hold agent never runs the rule (`!garde`), and its own order (rGarde) comes first */
    && /const ecart = !enGarde && regleEcartActive\(\) \? await lireEcart\(\{ stocks, tenues, achats \}\) : null;\n\s*const r = enGarde \? rGarde : ecart \? regleEcart\(ordreAgentV2\(\{ tick,/.test(js)
    && /const regleEcartOfferte = \(\) => !SHADOW_ONLY && /.test(optin) && /const regleEcartActive = \(\) => regleEcartOfferte\(\) && !!st\.s && st\.s\.regleEcart === true;/.test(optin));
  t('(C) ombre() signs nothing, sends nothing, asks no plan, and never writes the wallet record', !/envoyer\(|signTx|\/api\/fly\/relay|\/api\/rails\/plan|\/api\/fly\/estimate|sauver|relire\(|st\.s\b|localStorage\.setItem|recordDecision|recordTrade|reserveTrade|eth\(\)/.test(corps + lire));
  t('(C) what v2 reads live: the pool the agent trades on and its reference, the reference part only; a failed read is NON_LU, never "no feed"',
    lire.includes("'/api/fly/price/' + a") && lire.includes("'/api/actions/reference/' + a") && lire.includes("refs[a] = { etat: 'NON_LU' };") && /p\.ok === true && Number\(p\.priceUsd\) > 0/.test(lire) && /r\.ok === true \? r\.reference : null/.test(lire) && !/multiplicateur/.test(lire + corps));
  t('(C) those two routes are served, and the reference carries the freshness field v2 filters on', srv.includes("chemin.startsWith('/api/fly/price/')") && srv.includes("chemin.startsWith('/api/actions/reference/')") && /priceUsd/.test(readFileSync(new URL('./fly-price.js', import.meta.url), 'utf8')) && /fraicheur: 'DERNIERE_VALEUR'/.test(readFileSync(new URL('./reference-action.js', import.meta.url), 'utf8')));
  t('(C) only a stock with a feed AND in the measured pool table is read; a stock bought through the newer factory gets no round trip (never opened on another pool\'s price)',
    corps.includes('.filter((a) => FEEDS_OMBRE.has(a) && st.tous.includes(a)).sort()') && /* 2026-11-23: the round trip given to the rule is the TABLE pool's own (coutTableBps), never the newer factory's cheaper figure */
    corps.includes("const v = achats.get(a), c = v && v.via === 'table' ? (v.coutTableBps !== undefined ? v.coutTableBps : v.coutBps) : null; if (c !== null && c !== undefined) allerRetour[a] = c;") && corps.includes("FEEDS_CHAINLINK.keys()") && FEEDS_CHAINLINK.size === 10);
  t('(C) ONE extra log line, "Chainlink-gap rule (watched, not traded): …" (never "v2" on screen), and the ledger line on the page', (js.match(/note\('Chainlink-gap rule \(watched, not traded\): /g) || []).length === 1 && corps.includes("note('Chainlink-gap rule (watched, not traded): ' + r.pourquoi);") && !/note\('v2/.test(js) && /<p class="note" id="shadowLine" hidden><\/p>/.test(html) && js.includes("const el = $('shadowLine');") && corps.includes('writeShadow(localStorage, BLOC, agent, reg)'));
  t('(C) heure(): the decision is ordreAgent\'s unless the opt-in is active; the shadow is launched after it, with plain values, never awaited, before any send — unsaid when the rule trades',
    (hre.match(/ordreAgent\(\{ tick/g) || []).length === 1 && hre.indexOf('const r = enGarde ? rGarde : ecart ? regleEcart(ordreAgentV2({') > 0 && hre.indexOf(': ordreAgent({ tick') > hre.indexOf('const r = enGarde ? rGarde : ecart ? regleEcart(ordreAgentV2({') && hre.indexOf(': ordreAgent({ tick') < hre.indexOf('void ombre({ agent: st.s.address,') && hre.indexOf('void ombre(') < hre.indexOf('await envoyer(c)')
    && !/await ombre\(/.test(js) && (js.match(/\bombre\(\{/g) || []).length === 2 && (hre.match(/ordreAgentV2/g) || []).length === 1 && /caps: \{ \.\.\.limites\(\) \}, base: st\.s\.baseUsd, valeur, muet: !!ecart \}\);/.test(hre));
  t('(C) the saved shadow line is painted on load, from its own record', /if \(st\.s\) peindreOmbre\(readShadow\(localStorage, BLOC, st\.s\.address\)\);/.test(js));
  /* ── the shadow turn RUN: the page's own lireOmbre() and ombre(), taken from agent-page.js, with a fake server answering in the two
   *   routes' REAL shapes (read on the live server 2026-11-22 23:11 UTC: NVDAc pool 133.53964024893827, reference 129.82480034
   *   DERNIERE_VALEUR), a fake storage and a fake log. Nothing else of the page is loaded. ── */
  {
    const NV = '0xb20000000000000000000078ee7ce2fe4908108c', AUTRE = adr(0x77), AG = adr(0xa9), BL = adr(0xb9);
    const src = js.slice(js.indexOf('const SHADOW_ONLY = true;'), fO).replace("(await import('./reference-action.js'))", '(await importRef())');
    const monter = ({ pool, reference, panne = false, programme = undefined }) => {
      const m = new Map(), notes = [], appels = [], el = { hidden: true, textContent: '' };
      const localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); } };
      const fetchFaux = async (u) => { appels.push(u); if (panne) throw new TypeError('Failed to fetch');
        const corps = u.startsWith('/api/fly/price/') ? { ok: true, token: NV, symbol: 'NVDAc', priceUsd: pool, tick: -2893, source: 'Aerodrome CL slot0' }
          : { ok: true, jeton: NV, multiplicateur: { etat: 'LU', valeur: '1000537939576369481', pause: false }, ...(programme ? { programme } : {}), reference };
        return { json: async () => corps }; };
      const st = { tous: [NV], syms: { [NV]: 'NVDAc' }, s: { key: 'never read here' } };
      const f = new Function('$', 'fetch', 'AbortSignal', 'localStorage', 'BLOC', 'st', 'note', 'ordreAgentV2', 'ombreVide', 'etatOmbre', 'pasOmbre', 'phraseOmbre', 'readShadow', 'writeShadow', 'importRef', src + '; return { ombre, lireOmbre };');
      const api = f((id) => (id === 'shadowLine' ? el : null), fetchFaux, { timeout: () => undefined }, localStorage, BL, st, (x) => notes.push(x), A.ordreAgentV2, A.ombreVide, A.etatOmbre, A.pasOmbre, A.phraseOmbre, L.readShadow, L.writeShadow, async () => ({ FEEDS_CHAINLINK }));
      const tour = (hr, x = {}) => api.ombre({ agent: AG, tick: hr, hr, lignes: [{ adr: NV, sym: 'NVDAc', prix: 140 }, { adr: AUTRE, sym: 'OTHERc', prix: 5, ch1: 9, ch24: 9 }], stocks: new Set([NV, AUTRE]),
        achats: new Map([[NV, { via: 'table', coutBps: 30 }], [AUTRE, { via: 'aero-new', coutBps: 5 }]]), usdc: 0, maintenant: NOW + (hr - HR) * 3600000, today: TODAY, caps, base: 100, valeur: 100, ...x });
      return { m, notes, appels, el, st, tour, lire: () => L.readShadow(localStorage, BL, AG) };
    };
    const refLue = (prixUsd, fraicheur = 'DERNIERE_VALEUR') => ({ etat: 'LU', feed: '0x04689a41629776563E6822F76f2e57D148d28513', prixUsd, fraicheur, ageS: 170917 });
    const haut = monter({ pool: 133.53964024893827, reference: refLue(129.82480034) });
    await haut.tour(HR);
    t('(C) RUN — the live reading of 2026-11-22 (NVDAc pool 2.86 % ABOVE its reference): one line, a wait, no virtual trade, the ledger kept under its own key',
      haut.notes.length === 1 && haut.notes[0] === 'Chainlink-gap rule (watched, not traded): waits: no stock\'s pool is under its Chainlink price by more than its round trip plus 0.25 % (closest: NVDAc +2.86 %)'
      && haut.lire() && haut.lire().n === 0 && Object.keys(haut.lire().ouvertes).length === 0 && [...haut.m.keys()].join() === L.SHADOW_PREFIX + BL && haut.el.hidden === false && haut.el.textContent.startsWith('Chainlink-gap rule, watched since 2026-11-23: 0 trades, net +0.00 %'), JSON.stringify([haut.notes, haut.el.textContent]));
    t('(C) RUN — only the stock with a feed in the pool table was read (2 reads: its pool, its reference); the other stock, none', haut.appels.join() === '/api/fly/price/' + NV + ',/api/actions/reference/' + NV);
    const bas = monter({ pool: 128.9, reference: refLue(129.82480034) });
    await bas.tour(HR);
    const ouvert = bas.lire();
    bas.appels.length = 0;
    /* next slot: the fake server now answers a pool back at the reference */
    const bas2 = monter({ pool: 129.9, reference: refLue(129.82480034) }); for (const [k, v] of bas.m) bas2.m.set(k, v);
    await bas2.tour(HR + 1, { stocks: new Set() /* no longer buyable: its shadow holding is still read, and sold */ });
    const clos = bas2.lire(), net = (129.9 / 128.9 - 1) * 100 - 0.30;
    t('(C) RUN — a pool 0.71 % under its reference (round trip 0.30 %): a virtual BUY at the pool price read; next slot, back at the reference: a virtual SELL, net of the round trip',
      bas.notes[0] === 'Chainlink-gap rule (watched, not traded): buys NVDAc: its pool is 0.71 % under the Chainlink price ($128.90 vs $129.82), more than its 0.30 % round trip plus a 0.25 % margin'
      && ouvert && ouvert.ouvertes[NV] && ouvert.ouvertes[NV].prix === 128.9 && ouvert.ouvertes[NV].coutBps === 30 && ouvert.ouvertes[NV].usd === 5 && ouvert.n === 0
      && /^Chainlink-gap rule \(watched, not traded\): sells NVDAc: its pool caught up with the Chainlink price \(\$129\.90 vs \$129\.82\): \+0\.78 %$/.test(bas2.notes[0])
      && clos.n === 1 && clos.gagnants === 1 && Math.abs(clos.netPct - net) < 1e-9 && Object.keys(clos.ouvertes).length === 0 && bas2.el.textContent.startsWith('Chainlink-gap rule, watched since 2026-11-23: 1 trade, net +' + net.toFixed(2) + ' %'), JSON.stringify([bas.notes, bas2.notes, clos]));
    const gele = monter({ pool: 120, reference: refLue(129.82480034, 'FIGE_PAUSE') }), perime = monter({ pool: 120, reference: refLue(129.82480034, 'PERIME') }), nonLu = monter({ pool: 120, reference: { etat: 'NON_LU', pourquoi: 'the Chainlink feed did not answer' } });
    await gele.tour(HR); await perime.tour(HR); await nonLu.tour(HR);
    t('(C) RUN — a pool 7.6 % under a FROZEN, a STALE or an UNREAD reference: never a virtual buy, and it says which', /is frozen or out of date \(not used\)$/.test(gele.notes[0]) && /is frozen or out of date \(not used\)$/.test(perime.notes[0]) && /was not read this turn \(no guess\)$/.test(nonLu.notes[0])
      && [gele, perime, nonLu].every((x) => Object.keys(x.lire().ouvertes).length === 0), JSON.stringify([gele.notes, perime.notes, nonLu.notes]));
    /* (F) review, RUN through the page's reader: the server's own fields carry the age and the scheduled update to the rule */
    const vieux = monter({ pool: 128.9, reference: { ...refLue(129.82480034), ageS: 5 * 86400 } }), sansAge = monter({ pool: 128.9, reference: { ...refLue(129.82480034), ageS: null } });
    const prevu = monter({ pool: 128.9, reference: refLue(129.82480034), programme: { etat: 'EN_ATTENTE', nouveau: '2000000000000000000', effectifA: '2026-11-24T14:30:00.000Z' } });
    const aucun = monter({ pool: 128.9, reference: refLue(129.82480034), programme: { etat: 'AUCUN', pourquoi: 'no scheduled update was ever recorded' } });
    const unite = monter({ pool: 1.289, reference: refLue(129.82480034) });
    for (const x of [vieux, sansAge, prevu, aucun, unite]) await x.tour(HR);
    t('(F) RUN — through the page\'s reader: a reference 5 days old, one of unknown age, one with a multiplier update scheduled, a pool price in another unit: no virtual buy; the same 0.71 % gap with no update scheduled: bought',
      [vieux, sansAge, prevu].every((x) => /is frozen or out of date \(not used\)$/.test(x.notes[0]) && Object.keys(x.lire().ouvertes).length === 0) && /a reading error, not a signal \(not used\)$/.test(unite.notes[0]) && Object.keys(unite.lire().ouvertes).length === 0
      && /: buys NVDAc: its pool is 0\.71 % under/.test(aucun.notes[0]) && !!aucun.lire().ouvertes[NV], JSON.stringify([vieux.notes, sansAge.notes, prevu.notes, aucun.notes, unite.notes]));
    const neuve = monter({ pool: 120, reference: refLue(129.82480034) });
    await neuve.tour(HR, { achats: new Map([[NV, { via: 'aero-new', coutBps: 3 }]]) });
    t('(C) RUN — the same stock when the Market buys it through the newer factory (another pool than the one read): not opened', neuve.notes.length === 1 && /^Chainlink-gap rule \(watched, not traded\): waits: nothing to open/.test(neuve.notes[0]) && Object.keys(neuve.lire().ouvertes).length === 0, neuve.notes[0]);
    const panne = monter({ pool: 120, reference: refLue(129.82480034), panne: true });
    let jete = false; try { await panne.tour(HR); } catch (_) { jete = true; }
    t('(C) RUN — the server does not answer: ombre() throws nothing, says the reference was not read, opens nothing', !jete && panne.notes.length === 1 && /was not read this turn \(no guess\)$/.test(panne.notes[0]) && Object.keys(panne.lire().ouvertes).length === 0, JSON.stringify(panne.notes));
    t('(C) RUN — the wallet record was never read for its key nor written by any of these turns', [haut, bas, bas2, gele, panne].every((x) => x.st.s.key === 'never read here' && ![...x.m.keys()].some((k) => k.startsWith(L.KEY_PREFIX))));
  }
  /* ── (G) THE OPT-IN, PREPARED: "Trade with the Chainlink-gap rule" — its gate, its own checks and its wiring, RUN from the page's
   *   own source (the section after ombre(), with SHADOW_ONLY as written, then flipped to false in a copy) ── */
  {
    const G = await import('./fly-guard.js');
    const U = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', NV = '0xb20000000000000000000078ee7ce2fe4908108c', SANS = adr(0x55), HORS = adr(0x56), AG = adr(0xa9);
    const base = js.slice(js.indexOf('const SHADOW_ONLY = true;'), fO);
    const monter = (flag, { bloc = NV, modeAction = true, mode = 'browser', s = { address: AG, regleEcart: true }, b = base } = {}) => {
      const src = b.replace('const SHADOW_ONLY = true;', 'const SHADOW_ONLY = ' + flag + ';');
      const notes = [], els = { gapZone: { hidden: true }, gapRule: { checked: false }, gapSince: { textContent: '' }, gapLive: { textContent: '' } };
      const st = { s, tous: [NV, HORS], tickTable: { [NV]: 10, [HORS]: 1 } };
      const f = new Function('$', 'say', 'fetch', 'AbortSignal', 'localStorage', 'BLOC', 'st', 'note', 'MODE_ACTION', 'MODE', 'ADDR_RE', 'USDC_BASE', 'ROUTEUR_AERO_CL', 'ROUTEUR_AERO_NEUF', 'exactInputDe', 'exactInputSingleDe',
        'readShadow', 'phraseOmbre', 'relire', 'sauver', 'ordreAgentV2', 'ombreVide', 'etatOmbre', 'pasOmbre', 'writeShadow',
        src + '; return { regleEcartOfferte, regleEcartActive, regleEcart, refusRouteEcart, peindreRegle, regleChangee, SHADOW_ONLY, LECTURE_ECART_MAX_MS, setFeeds: (x) => { FEEDS_OMBRE = x; } };');
      const api = f((id) => els[id] || null, (id, t) => { els[id].textContent = t; }, async () => { throw new Error('no network here'); }, { timeout: () => undefined }, { getItem: () => null, setItem: () => {} }, bloc, st, (x) => notes.push(x),
        modeAction, mode, /^0x[0-9a-f]{40}$/, U, G.ROUTEUR_AERO_CL, G.ROUTEUR_AERO_NEUF, G.exactInputDe, G.exactInputSingleDe, () => null, A.phraseOmbre, () => st.s, () => true, A.ordreAgentV2, A.ombreVide, A.etatOmbre, A.pasOmbre, L.writeShadow);
      api.setFeeds(new Set([NV, SANS, ...[...FEEDS_CHAINLINK.keys()]]));
      return { api, els, notes, st };
    };
    /* as written: SHADOW_ONLY true — never offered, never active, a saved tick does not count, the tick stays hidden */
    const vrai = [monter('true'), monter('true', { bloc: adr(0xb9), modeAction: false })];
    vrai.forEach((x) => x.api.peindreRegle());
    t('(G) as shipped (SHADOW_ONLY = true): the opt-in is offered to nobody — a stock agent with a feed, a block\'s agent — and a tick saved by hand never counts; the tick stays hidden',
      vrai.every((x) => x.api.SHADOW_ONLY === true && x.api.regleEcartOfferte() === false && x.api.regleEcartActive() === false && x.els.gapZone.hidden === true));
    /* flipped (the lead's step after review) */
    const fx = (o) => monter('false', o);
    t('(G) flipped: offered to a block\'s agent and to a stock agent whose stock has a feed AND a table pool; not to a stock without a feed, nor one outside the table, nor a bad address',
      fx().api.regleEcartOfferte() === true && fx({ bloc: adr(0xb9), modeAction: false }).api.regleEcartOfferte() === true && fx({ bloc: SANS }).api.regleEcartOfferte() === false
      && fx({ bloc: HORS }).api.regleEcartOfferte() === false && fx({ bloc: 'nope', modeAction: false }).api.regleEcartOfferte() === false);
    t('(G) flipped: OFF by default — active only on a boolean true saved for this agent (not "true", not 1, not without a wallet)',
      fx().api.regleEcartActive() === true && fx({ s: { address: AG } }).api.regleEcartActive() === false && fx({ s: { address: AG, regleEcart: 'true' } }).api.regleEcartActive() === false
      && fx({ s: { address: AG, regleEcart: 1 } }).api.regleEcartActive() === false && fx({ s: null }).api.regleEcartActive() === false);
    const vue = fx(); vue.api.peindreRegle(); const vueV = fx({ mode: 'vault' }); vueV.api.peindreRegle();
    t('(G) flipped: the tick shows in this browser\'s mode with the live figure and the watch date (hidden in the 24/7 mode)', vue.els.gapZone.hidden === false && vue.els.gapSince.textContent === '2026-11-23' && /no decision yet/.test(vue.els.gapLive.textContent) && vue.els.gapRule.checked === true && vueV.els.gapZone.hidden === true);
    const off = fx({ s: { address: AG, regleEcart: false } }); off.els.gapRule.checked = true; off.api.regleChangee();
    const offV = monter('true', { s: { address: AG, regleEcart: false } }); offV.els.gapRule.checked = true; offV.api.regleChangee();
    t('(G) the owner\'s tick is saved at once and said; with SHADOW_ONLY true a tick (forced in the page) saves false', off.st.s.regleEcart === true && /Chainlink-gap rule decides from its next decision on$/.test(off.notes[0]) /* owner 2026-12-08: no 'it can lose money' */ && offV.st.s.regleEcart === false);
    /* regleEcart: which rule decided, and a BUY on readings older than 60 s is dropped — a sale never is */
    const achat = { ordre: { side: 'buy', token: NV, usdc: 5 }, decision: { action: 'buy' }, pourquoi: 'buys NVDAc: x' }, vente = { ordre: { side: 'sell', token: NV, qte: 1 }, decision: { action: 'sell' }, pourquoi: 'sells NVDAc: y' };
    const R = fx().api;
    t('(G) regleEcart: the log says the rule ("Chainlink-gap rule: …"); a buy on readings that took 61 s (or an unknown time) is not executed, a sale on the same readings is',
      R.LECTURE_ECART_MAX_MS === 60000 && R.regleEcart(achat, { ms: 5000 }).ordre.usdc === 5 && R.regleEcart(achat, { ms: 5000 }).pourquoi === 'Chainlink-gap rule: buys NVDAc: x' && R.regleEcart(achat, { ms: 5000 }).regle === 'ecart'
      && R.regleEcart(achat, { ms: 61000 }).ordre === null && R.regleEcart(achat, { ms: 61000 }).pourquoi === 'Chainlink-gap rule: waits: its pool and Chainlink prices took 61 s to read — too old to buy on (no guess)'
      && R.regleEcart(achat, {}).ordre === null && R.regleEcart(vente, { ms: 90000 }).ordre.side === 'sell' && R.regleEcart({ ordre: null, pourquoi: 'waits: z' }, { ms: 1 }).pourquoi === 'Chainlink-gap rule: waits: z');
    /* refusRouteEcart on calldata built here word by word (the shape fly-guard exactInputDe decodes) */
    const w = (x) => BigInt(x).toString(16).padStart(64, '0');
    const clIn = ({ tokens = [U, NV], ts = [10], recipient = AG, amountIn = 5000000n, min = 3700000n } = {}) => {
      let path = tokens[0].slice(2); ts.forEach((s, i) => { path += BigInt.asUintN(24, BigInt(s)).toString(16).padStart(6, '0') + tokens[i + 1].slice(2); });
      const L = path.length / 2, pad = path.padEnd(Math.ceil(L / 32) * 64, '0');
      return { to: G.ROUTEUR_AERO_CL, data: '0xc04b8d59' + w(0x20) + w(0xa0) + w(recipient) + w(1e10) + w(amountIn) + w(min) + w(L) + pad, value: '0x0' };
    };
    const plan = (...calls) => ({ etat: 'PRET', aSigner: [{ to: U, data: '0x095ea7b3', value: '0x0' }, ...calls] });
    t('(G) refusRouteEcart: one hop USDC -> the stock at the table pool\'s tick spacing passes (the decoder reads it back)', G.exactInputDe(clIn().data) && G.exactInputDe(clIn().data).tickSpacings[0] === 10n && R.refusRouteEcart(plan(clIn()), NV) === null);
    t('(G) refusRouteEcart: another tick spacing (another pool), two hops, the newer factory\'s router, two swaps, a stock outside the table — each refused',
      /not on the pool its price was read on/.test(R.refusRouteEcart(plan(clIn({ ts: [100] })), NV) || '') && /not on the pool/.test(R.refusRouteEcart(plan(clIn({ tokens: [U, '0x4200000000000000000000000000000000000006', NV], ts: [100, 10] })), NV) || '')
      && /not on the pool/.test(R.refusRouteEcart(plan({ to: G.ROUTEUR_AERO_NEUF, data: '0xa026383e' }), NV) || '') && /not on the pool/.test(R.refusRouteEcart(plan(clIn(), clIn()), NV) || '')
      && /not on the pool/.test(R.refusRouteEcart(plan(clIn({ tokens: [U, HORS] })), NV) || '') && /table pool is not known/.test(R.refusRouteEcart(plan(clIn({ tokens: [U, SANS] })), SANS) || ''));
    /* heure(): the order of the rule goes through the SAME path — one plan request, one fly-guard, one refusPlan, one send loop — plus its route check before the first send */
    t('(G) heure(): the rule\'s order takes the same path as today\'s (one plan request, one checkPlanCalls, one refusPlan, one send loop, the same limit reservation) and its route check sits after refusPlan, before any send',
      (hre.match(/checkPlanCalls\(/g) || []).length === 1 && (hre.match(/const no = refusPlan\(/g) || []).length === 1 && (hre.match(/await envoyer\(c\)/g) || []).length === 1 && (hre.match(/fetch\('\/api\/rails\/plan\?'/g) || []).length === 2
      && hre.indexOf("if (r.regle === 'ecart' && p.etat !== 'APPROBATIONS' && r.ordre.side === 'buy' && !r.ordre.tblock) { const no = refusRouteEcart(p, r.ordre.token);") > hre.indexOf('const no = refusPlan(')
      && hre.indexOf('refusRouteEcart(p, r.ordre.token)') < hre.indexOf('reserveTrade(st.s, today)') && hre.indexOf('refusRouteEcart(p, r.ordre.token)') < hre.indexOf('await envoyer(c)')
      && /ordreAgentV2\(\{ tick, heure: hr, lignes, stocks, tenues, couts: st\.s\.couts, depuis: st\.s\.depuis \|\| \{\}, usdc: Number\(BigInt\(a\.usdc\)\) \/ 1e6, jour: st\.s, maintenant, today, caps: limites\(\),/.test(hre));
    /* MUTANTS of the opt-in's own guards, each applied to the page's section and shown red on the check that needs it */
    const ckG = (b) => {
      const sh = monter('true', { b }), on = (o = {}) => monter('false', { b, ...o }).api;
      return {
        cache: sh.api.regleEcartOfferte() === false && sh.api.regleEcartActive() === false,
        booleen: on({ s: { address: AG, regleEcart: 'true' } }).regleEcartActive() === false && on({ s: { address: AG } }).regleEcartActive() === false,
        lecture: on().regleEcart(achat, { ms: 61000 }).ordre === null && on().regleEcart(achat, {}).ordre === null,
        route: /not on the pool/.test(on().refusRouteEcart(plan(clIn({ ts: [100] })), NV) || '') && /not on the pool/.test(on().refusRouteEcart(plan({ to: G.ROUTEUR_AERO_NEUF, data: '0xa026383e' }), NV) || '')
          && /not on the pool/.test(on().refusRouteEcart(plan(clIn(), { to: G.ROUTEUR_AERO_NEUF, data: '0xa026383e' }), NV) || '') /* the right swap AND one on the newer router */,
        sansFeed: on({ bloc: HORS }).regleEcartOfferte() === false,
      };
    };
    const ck0 = ckG(base);
    const mutsG = [
      ['the SHADOW_ONLY gate is dropped', 'const regleEcartOfferte = () => !SHADOW_ONLY && ', 'const regleEcartOfferte = () => ', 'cache'],
      ['a truthy tick counts', 'st.s.regleEcart === true;', '!!st.s.regleEcart;', 'booleen'],
      ['readings of any age may buy', '!(Number(lu && lu.ms) <= LECTURE_ECART_MAX_MS)', 'false', 'lecture'],
      ['the tick spacing is not checked', '&& x.tickSpacings[0] === BigInt(ts)', '', 'route'],
      ['the newer factory\'s router is not looked at', '[ROUTEUR_AERO_CL, ROUTEUR_AERO_NEUF].includes(', '[ROUTEUR_AERO_CL].includes(', 'route'],
      ['a stock agent without a feed is offered it', '(!MODE_ACTION || (!!FEEDS_OMBRE && FEEDS_OMBRE.has(BLOC) && st.tous.includes(BLOC)))', 'true', 'sansFeed'],
    ];
    let tuesG = 0;
    for (const [nom, de, vers, k] of mutsG) {
      const b = base.replace(de, () => vers); let rouge = false;
      if (b !== base) { try { rouge = ckG(b)[k] !== true; } catch (_) { rouge = false; } }
      if (b !== base && rouge) tuesG++;
      console.log('      opt-in mutant "' + nom + '": ' + (b === base ? 'NOT APPLIED' : rouge ? 'RED on ' + k : 'SURVIVED'));
    }
    t('(G) the opt-in\'s guards: every check green on the page as written, and each of ' + mutsG.length + ' mutants red on its own check', Object.values(ck0).every((v) => v === true) && tuesG === mutsG.length, JSON.stringify(ck0) + ' killed ' + tuesG);
    const ch = js.slice(js.indexOf('function charger()'), js.indexOf('/* 2026-11-22 (Phil\'s capture: "This browser did not keep the key"'));
    const zone = html.slice(html.indexOf('<div id="gapZone"'), html.indexOf('</div>', html.indexOf('<div id="gapZone"')));
    t('(G) the record keeps only a boolean true; a new wallet takes the tick only when offered; the page wires the tick',
      /x\.regleEcart = x\.regleEcart === true;/.test(ch) && /regleEcart: \$\('gapRule'\)\.checked === true && regleEcartOfferte\(\)/.test(js) && /\$\('gapRule'\)\.addEventListener\('change', regleChangee\);/.test(js));
    t('(G) agent.html: the tick is hidden and unticked by default, in "Trade automatically", says it can lose money, names what was measured and what was not; no "v2", no "real"',
      /<div id="gapZone" hidden>/.test(html) && /<input type="checkbox" id="gapRule">/.test(zone) && !/id="gapRule"[^>]*checked/.test(zone) && html.indexOf('id="gapZone"') > html.indexOf('<h2>Trade automatically</h2>') && html.indexOf('id="gapZone"') < html.indexOf('id="risk"')
      && zone.includes('Trade with the Chainlink-gap rule (measured on history, watched live since <b id="gapSince">') && !/It can lose money/.test(zone) /* owner 2026-12-08 */ && /this rule lost money after the round trip: about −0\.06 % to −0\.25 % a trade/.test(zone) && !/\+0\.40|76\.6|945/.test(zone) /* 2026-11-23: the GT-measured gain was an artifact (edge2): never shown */ && /id="gapLive"/.test(zone)
      && !/\bv2\b|\breal\b/i.test(zone.replace(/<[^>]+>/g, '')), zone.slice(0, 300));
  }
  t('(C) the three files stay LF (no CR)', ![js, html, readFileSync(new URL('./agent-bloc.js', import.meta.url), 'utf8'), readFileSync(new URL('./agents-local.js', import.meta.url), 'utf8')].some((x) => x.includes('\r')));
}

/* ── (D) REPLAY: the study's series through ordreAgentV2 ──────────────────────────────────────────────────────────────────────────
 *   The study's convention (gap-run.mjs btGap): one position a stock, decided on the close of hour i against the Chainlink round in
 *   force at the END of that hour, entered at that close, exits judged on the next closes, the first 72 hours of each pool skipped, a
 *   position still open at the end not counted, net = gross - the stock's round trip. Here each hour is ONE call to ordreAgentV2 as a
 *   stock agent (its limits set wide: the replay measures the rule, the limits are checked in (A)). */
const FIX = new URL('./test-data-agent-v2-study-20261122.json', import.meta.url);
const MID = Date.UTC(2026, 9, 31, 23) / 1000; /* the study's two halves: before / after 2026-10-31 23:00 UTC */
const DATA = existsSync(FIX) ? JSON.parse(readFileSync(FIX, 'utf8')) : null;
const rejeu = (M, { etats = false } = {}) => {
  const tr = [], large = { parTrade: 10, volume24h: 1e12, tradesParJour: 1e9, stopPertePct: 99, coutMaxBps: 100 };
  for (const s of DATA.stocks) {
    let j = 0, pos = null; const n = s.c.length;
    for (let i = 72; i < n; i++) {
      const te = s.t0 + i * 3600 + 3600;
      while (j + 1 < s.rounds.length && s.rounds[j + 1][0] <= te) j++;
      const rd = s.rounds[j][0] <= te ? s.rounds[j] : null;
      /* etats: the freshness the app would give that round at that time (weekend, older than 25 h on a weekday…); else as the study: every round in force counts */
      const r = rd ? { etat: 'LU', fraicheur: etats ? fraicheurReference({ majA: rd[0], maintenantSec: te, pause: false }).fraicheur : 'A_JOUR', prixUsd: rd[1] } : { etat: 'NON_LU' };
      if (!pos && i >= n - 1) break;
      const o = M.ordreAgentV2({ tick: i, heure: i, lignes: [{ adr: s.adr, sym: s.sym, prix: s.c[i] }], stocks: new Set([s.adr]), tenues: pos ? { [s.adr]: pos.q } : {}, couts: pos ? { [s.adr]: 10 } : {}, depuis: pos ? { [s.adr]: pos.i } : {},
        usdc: 40, jour: {}, maintenant: te * 1000, today: dayOf(te * 1000), caps: large, base: 0, valeur: 0, pools: { [s.adr]: s.c[i] }, refs: { [s.adr]: r }, allerRetour: { [s.adr]: s.coutBps } });
      if (!o.ordre) continue;
      if (o.ordre.side === 'buy' && !pos) pos = { i, e: s.c[i], q: o.ordre.usdc / s.c[i] };
      else if (o.ordre.side === 'sell' && pos) { tr.push({ sym: s.sym, t: s.t0 + pos.i * 3600, h: i - pos.i, net: (s.c[i] / pos.e - 1) * 100 - s.coutBps / 100, why: /^sells /.test(o.pourquoi) ? 'conv' : /^takes/.test(o.pourquoi) ? 'tp' : /^cuts/.test(o.pourquoi) ? 'sl' : 'time' }); pos = null; }
    }
  }
  const st = (x) => { const n = x.length, m = x.reduce((a, y) => a + y.net, 0) / Math.max(1, n); return { n, hit: +(100 * x.filter((y) => y.net > 0).length / Math.max(1, n)).toFixed(1), mean: +m.toFixed(3), worst: n ? +Math.min(...x.map((y) => y.net)).toFixed(2) : null, total: +x.reduce((a, y) => a + y.net, 0).toFixed(1) }; };
  const par = (k) => tr.filter((x) => x.why === k).length;
  return { ...st(tr), h1: st(tr.filter((x) => x.t < MID)), h2: st(tr.filter((x) => x.t >= MID)), sorties: { conv: par('conv'), tp: par('tp'), sl: par('sl'), time: par('time') }, actions: new Set(tr.map((x) => x.sym)).size };
};
const dit = (r) => 'n ' + r.n + ', winners ' + r.hit + ' %, mean ' + (r.mean >= 0 ? '+' : '') + r.mean + ' % a trade, worst ' + r.worst + ' %, total ' + r.total + ' | first half n ' + r.h1.n + ' ' + r.h1.mean + ' | second half n ' + r.h2.n + ' ' + r.h2.mean + ' | exits: ' + r.sorties.conv + ' convergence, ' + r.sorties.tp + ' gain, ' + r.sorties.sl + ' loss, ' + r.sorties.time + ' at 24 h';
let R0 = null;
if (!DATA) t('(D) the study\'s series are there (test-data-agent-v2-study-20261122.json)', false, 'fixture missing: the replay was NOT run');
else {
  t('(D) the fixture is the study\'s: the 10 stocks with a feed, each an address the app lists with a Chainlink feed, about 1000 hourly closes each', DATA.stocks.length === 10 && DATA.stocks.every((s) => FEEDS_CHAINLINK.has(s.adr) && s.via === 'table' && s.c.length >= 1000 && s.c.every((x) => x > 0) && s.rounds.length > 200 && s.coutBps > 0));
  R0 = rejeu(A);
  console.log('      replay, the study\'s convention: ' + dit(R0));
  console.log('      the study, result (c) margin 0.25 %: n 945, winners 76.6 %, mean +0.40 % ± 0.04 (its script prints 0.399), worst -5.2 %, total +377 | first half +0.47 (n 414) | second half +0.34 (n 531) | exits: 888 convergence, 25 gain, 22 loss, 10 at 24 h');
  /* tolerance: n within 1 %, the hit rate within 0.5 point, each mean within 0.01 point of the study's own script */
  t('(D) the replay reproduces the study\'s (c): n 945 ± 1 %, winners 76.6 % ± 0.5, mean +0.399 % ± 0.01', Math.abs(R0.n - 945) <= 9 && Math.abs(R0.hit - 76.6) <= 0.5 && Math.abs(R0.mean - 0.399) <= 0.01, dit(R0));
  t('(D) …on both halves (+0.474 % / +0.341 % ± 0.01, n 414 / 531 ± 1 %) and on the 10 stocks', Math.abs(R0.h1.mean - 0.474) <= 0.01 && Math.abs(R0.h2.mean - 0.341) <= 0.01 && Math.abs(R0.h1.n - 414) <= 4 && Math.abs(R0.h2.n - 531) <= 5 && R0.actions === 10, dit(R0));
  /* the same trades at the same prices, NAMED differently: v2 judges convergence first (the study's script looked at +3 % / -3 % first),
   *   so an exit that is both is said "convergence" here — at least the study's 888, the 24 h exits exactly its 10 */
  t('(D) the exits are the study\'s: convergence carries it (at least its 888; here it is judged first), exactly its 10 exits at 24 h, the rest +3 % / -3 %', R0.sorties.conv >= 888 && R0.sorties.conv <= 935 && R0.sorties.time === 10 && R0.sorties.conv + R0.sorties.tp + R0.sorties.sl + R0.sorties.time === R0.n, JSON.stringify(R0.sorties));
  t('(D) the replay is replayable: a second run gives the same trades', JSON.stringify(rejeu(A)) === JSON.stringify(R0));
  /* NOT in the study: the same series with the freshness the APP gives each round (a weekday value older than 25 h is PERIME: not used) */
  const R1 = rejeu(A, { etats: true });
  console.log('      replay with the app\'s own freshness states (a weekday value older than 25 h is not used — not in the study): ' + dit(R1));
  t('(D) with the app\'s freshness states the rule never trades MORE than in the study\'s convention, and stays positive on both halves', R1.n <= R0.n && R1.n > 0 && R1.h1.mean > 0 && R1.h2.mean > 0, dit(R1));
}

/* ── (E) MUTANTS of ordreAgentV2 / the shadow ledger (the part of agent-bloc.js after `export const REF_GAP`), each killed by its own checks ── */
{
  const ici = new URL('./', import.meta.url);
  const src = readFileSync(new URL('./agent-bloc.js', ici), 'utf8').replace(/from '\.\/([^']+)'/g, (_, f) => "from '" + new URL('./' + f, ici).href + "'");
  const coupe = src.indexOf('export const REF_GAP = Object.freeze({'), tete = src.slice(0, coupe), queue = src.slice(coupe);
  const dir = mkdtempSync(join(tmpdir(), 'agent-bloc-v2-mut-'));
  const SEUIL = 'const bons = vus.filter((x) => x.g <= x.seuil + EPS_ECART_PCT)';
  const mutants = [
    ['THRESHOLD: the 0.25 % margin is dropped', 'seuil: -(cb / 100 + REF_GAP.entryMarginPct) }', 'seuil: -(cb / 100) }', ['seuilJusteAuDessusAttend', 'margeEnPlusDuCout'], true],
    ['THRESHOLD: the round trip is dropped from it', 'seuil: -(cb / 100 + REF_GAP.entryMarginPct) }', 'seuil: -(REF_GAP.entryMarginPct) }', ['seuilJusteAuDessusAttend', 'coutDansLeSeuil'], false],
    ['THRESHOLD: strict (at exactly round trip + 0.25 % it does not buy)', SEUIL, 'const bons = vus.filter((x) => x.g < x.seuil - EPS_ECART_PCT)', ['seuilExactAchete'], false],
    ['THRESHOLD: the margin constant is 0.5 %', 'entryMarginPct: 0.25,', 'entryMarginPct: 0.5,', ['seuilExactAchete', 'phraseAttente'], false],
    ['SIGN: it buys a pool ABOVE the reference', SEUIL, 'const bons = vus.filter((x) => x.g >= -x.seuil - EPS_ECART_PCT)', ['signe', 'seuilExactAchete'], true],
    ['SIGN: the gap is reference / pool', 'const g = (p / Number(ref.prixUsd) - 1) * 100;', 'const g = (Number(ref.prixUsd) / p - 1) * 100;', ['signe', 'convergenceVend'], false],
    /* the review's guards (F), each removed or loosened */
    ['REVIEW: the unit bound is removed (a -99 % gap is the best signal)', 'return Math.abs(g) <= REF_GAP.maxGapPct ? g : null;', 'return g;', ['uniteFausseJamais', 'convergenceSurUniteFausse', 'ecartMesureGarde'], false],
    ['REVIEW: the unit bound is 5 % (a measured gap is refused)', 'maxGapPct: 20,', 'maxGapPct: 5,', ['ecartMesureGarde'], false],
    ['REVIEW: the age bound is removed', "if (ref.ageS !== undefined && !(typeof ref.ageS === 'number' && ref.ageS >= 0 && ref.ageS <= REF_GAP.maxAgeS)) return 'unaccepted';", '', ['ageRefuse'], false],
    ['REVIEW: an age in the future is accepted', 'ref.ageS >= 0 && ref.ageS <= REF_GAP.maxAgeS', 'ref.ageS <= REF_GAP.maxAgeS', ['ageRefuse'], false],
    ['REVIEW: a pending multiplier update is used', "if (ref.programme === 'EN_ATTENTE') return 'unaccepted';", '', ['multiplicateurEnAttente'], false],
    ['PICK: the least negative gap first', '.sort((x, y) => x.g - y.g || (x.a < y.a ? -1 : 1));\n  if (!bons.length)', '.sort((x, y) => y.g - x.g || (x.a < y.a ? -1 : 1));\n  if (!bons.length)', ['plusNegatif'], false],
    ['PICK: ties go to the highest address', '.sort((x, y) => x.g - y.g || (x.a < y.a ? -1 : 1));\n  if (!bons.length)', '.sort((x, y) => x.g - y.g || (x.a < y.a ? 1 : -1));\n  if (!bons.length)', ['egaliteAdresseBasse'], false],
    ['PICK: no sort at all (the order of the wallet\'s list)', '.sort((x, y) => x.g - y.g || (x.a < y.a ? -1 : 1));\n  if (!bons.length)', ';\n  if (!bons.length)', ['plusNegatif'], false],
    ['CONVERGENCE: the exit is removed', "const raison = g !== null && g >= REF_GAP.exitGapPct ? 'sells '", "const raison = false ? 'sells '", ['convergenceVend', 'convergenceAZero', 'convergenceMemeEnPerte'], true],
    ['CONVERGENCE: it sells while UNDER the reference', 'g !== null && g >= REF_GAP.exitGapPct ?', 'g !== null && g <= REF_GAP.exitGapPct ?', ['convergenceVend', 'sousLaReferenceGarde'], false],
    ['CONVERGENCE: strict (a pool exactly at the reference is kept)', 'g !== null && g >= REF_GAP.exitGapPct ?', 'g !== null && g > REF_GAP.exitGapPct ?', ['convergenceAZero'], false],
    ['CONVERGENCE: judged on a market row when the pool was not read', 'const g = pp === null ? null : ecartReferencePct(pp, (refs || {})[a]);', 'const g = ecartReferencePct(px, (refs || {})[a]);', ['poolRowConvergence'], false],
    ['FEED STATE: the freshness filter is removed', "if (!REF_GAP.states.includes(ref.fraicheur)) return 'unaccepted';", '', ['etatGeleOuPerimeJamais', 'convergencePasSurFeedGele'], false],
    ['FEED STATE: a frozen feed is accepted', "states: Object.freeze(['A_JOUR', 'DERNIERE_VALEUR']),", "states: Object.freeze(['A_JOUR', 'DERNIERE_VALEUR', 'FIGE_PAUSE']),", ['etatGeleOuPerimeJamais', 'etatsAcceptes', 'convergencePasSurFeedGele'], false],
    ['FEED STATE: a reference NOT READ is used when it still carries a price', "if (ref.etat !== 'LU') return 'unread';", '', ['referenceNonLueJamais'], false],
    ['FEED STATE: the weekend value is refused', "states: Object.freeze(['A_JOUR', 'DERNIERE_VALEUR']),", "states: Object.freeze(['A_JOUR']),", ['etatsAcceptes'], false],
    ['POOL PRICE: a market row stands in for a pool price not read', 'const prixPool = (a) => { const p = nombre((pools || {})[a]); return p > 0 ? p : null; };', 'const prixPool = (a) => { const p = nombre((pools || {})[a]); return p > 0 ? p : (prixLignes[a] || null); };', ['poolNonLuJamais'], false],
    ['CAP: the owner\'s maximum round trip is not applied', 'if (cb === null || cb < 0 || cb > capCout) continue;', 'if (cb === null || cb < 0) continue;', ['plafondCout', 'plafondCoutParDefaut'], false],
    ['CAP: a round trip not measured counts as free', 'if (cb === null || cb < 0 || cb > capCout) continue;', 'if (cb !== null && (cb < 0 || cb > capCout)) continue;', ['coutNonMesureJamais'], false],
    ['CAP: the per-trade limit is dropped', '* RULES_FANTOME.partAchat, 1), Number(caps.parTrade) || 0, Number(usdc) || 0);', '* RULES_FANTOME.partAchat, 1), Number(usdc) || 0);', ['capParTrade'], false],
    ['CAP: a buy may exceed the USDC held', '* RULES_FANTOME.partAchat, 1), Number(caps.parTrade) || 0, Number(usdc) || 0);', '* RULES_FANTOME.partAchat, 1), Number(caps.parTrade) || 0);', ['sousUnDollarJamais'], false],
    ['CAP: the trades-per-day limit is dropped for a buy', "if (!mayTrade(jour, today, Number(caps.tradesParJour) || 0)) return { ordre: null, decision, pourquoi: 'your trades-per-day limit is reached' };", '', ['capTradesJourAchat'], false],
    ['CAP: the trades-per-day limit is dropped for a sell', "if (!mayTrade(jour, today, Number(caps.tradesParJour) || 0)) return { ordre: null, decision: { action: 'sell', cible: a, raison, ...lu }, pourquoi: 'your trades-per-day limit is reached' };", '', ['capTradesJourVente'], false],
    ['CAP: the 24 h volume limit is dropped', "if (!mayBuyVolume(jour, maintenant, montant, Number(caps.volume24h) || 0)) return { ordre: null, decision, pourquoi: 'your 24 h volume limit is reached' };", '', ['capVolume'], false],
    ['CAP: the loss auto-stop is dropped', 'if (perte && perte.arret) return {', 'if (false) return {', ['arretPerte'], false],
    ['CAP: the gains-to-TBLOCK step is dropped', "if (/^0x[0-9a-f]{40}$/.test(String(tblock || '')) && Number(aConvertir) >= 1) {", 'if (false) {', ['tblockDAbord'], false],
    ['a stock already held is bought again', 'if (Number((tenues || {})[a]) > 0) continue;', '', ['dejaTenuPasRachete'], false],
    ['EXIT: the +3 % take-gain is lost in v2', ": pct >= AGENT_EXIT.takeGainPct ? 'takes its gain (' + signe(pct) + ')'\n      : pct <= AGENT_EXIT.cutLossPct", ': pct <= AGENT_EXIT.cutLossPct', ['sortiesGardees', 'sortieSansFeed'], false],
    ['EXIT: the 24-hour exit is lost in v2', ": tenu !== null && tenu >= AGENT_EXIT.maxHoldHours ? 'held ' + tenu + ' hours: back to USDC (' + signe(pct) + ')' : null;\n    if (!raison) continue;\n    const lu", ': null;\n    if (!raison) continue;\n    const lu', ['sortiesGardees'], false],
    ['EXIT: a holding without a recorded cost is sold on an invented one', 'if (!(q > 0) || !(c > 0) || !(px > 0)) continue;\n    const pct = (px * q / c - 1) * 100, tenu = Number.isInteger((depuis || {})[a]) ? heureV2', 'if (!(q > 0) || !(px > 0)) continue;\n    const pct = (px * q / (c || 1) - 1) * 100, tenu = Number.isInteger((depuis || {})[a]) ? heureV2', ['sortieSansCoutJamais'], false],
    ['SHADOW: a closed trade is not net of its round trip', 'net = (p / e.prix - 1) * 100 - e.coutBps / 100;', 'net = (p / e.prix - 1) * 100;', ['ombreAchatPuisVente', 'ombrePerteNette'], false],
    ['SHADOW: a position is opened without a pool price read', 'if (!o || o.tblock || !(p > 0)) return s;', 'if (!o || o.tblock) return s;', ['ombreSansPrixRien'], false],
    ['SHADOW: the virtual holdings are not given back to v2 (it would never sell)', 'return { ...commun, usdc, tenues, couts, depuis,', 'return { ...commun, usdc, tenues: {}, couts, depuis,', ['ombreAchatPuisVente'], false],
  ];
  /* one more check for the "market row for convergence" mutant: a holding whose pool was NOT read, its row above the reference -> kept */
  const verifsPlus = (M) => ({ ...verifs(M), ...revue(M), poolRowConvergence: (() => { const r = M.ordreAgentV2(E({ lignes: rows({ [A1]: 101 }), tenues: { [A1]: 0.05 }, couts: { [A1]: 5 }, depuis: { [A1]: HR - 2 }, pools: {}, refs: { [A1]: ref(100) } })); return r.ordre === null; })() });
  t('(E) poolRowConvergence holds on the real module (a holding whose pool was not read is not sold on its market row\'s gap)', verifsPlus(A).poolRowConvergence === true);
  let n = 0, tues = 0;
  for (const [nom, de, vers, attendus, rejouer] of mutants) {
    const q = queue.replace(de, () => vers), mute = tete + q, f = join(dir, 'm' + (n++) + '.mjs');
    let rouges = null, charge = true, rj = null;
    if (q !== queue) {
      writeFileSync(f, mute);
      try { const M = await import(pathToFileURL(f).href); rouges = Object.entries(verifsPlus(M)).filter(([, v]) => v !== true).map(([k]) => k); if (rejouer && DATA) rj = rejeu(M); }
      catch (e) { charge = false; rouges = ['(the mutant did not load or threw: ' + String(e.message).slice(0, 80) + ')']; }
    }
    const tue = q !== queue && charge && attendus.every((k) => rouges.includes(k)) && (!rj || JSON.stringify(rj) !== JSON.stringify(R0));
    if (tue) tues++;
    console.log('      mutant "' + nom + '": ' + (q === queue ? 'NOT APPLIED' : !charge ? rouges[0] : rouges.length ? 'RED on ' + rouges.join(', ') : 'SURVIVED') + (rj ? '\n        its replay: ' + dit(rj) : ''));
    t('(E) mutant killed by its own checks — ' + nom, tue, 'red on: ' + (rouges || []).join(', '));
  }
  console.log('      mutants killed: ' + tues + '/' + mutants.length);
  try { rmSync(dir, { recursive: true, force: true }); } catch (_) { /* a temp folder left behind changes nothing */ }
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
