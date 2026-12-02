/* test-agent-hold-20261123.mjs — the owner's go of 2026-11-23 on STUDY-agent-edge2-20261123.md and STUDY-agent-edge3-20261123.md:
 *   (A) an agent's BUY takes the venue whose round trip is the LOWEST at its amount (liquidite-actions.js allerRetourCL /
 *       allerRetourVenues / choisirAchatAgent) — strictly lower, both measured, never on a guess;
 *   (B) the page's guard still DECODES the swap of whichever venue is taken, refuses a plan that says one venue and swaps on the other,
 *       a venue it does not know, and a swap on a router it cannot read (agent-page.js refusPlan, fly-guard.js checkPlanCalls);
 *   (C) the owner's cost cap is held against the venue the plan takes, at the amount (agent-bloc.js refusCoutVenue);
 *   (D) BUY AND HOLD (agent-bloc.js ordreGarde / ciblesGarde / phraseGarde), RUN slot by slot: it buys once within every limit, never
 *       sells but at the owner's loss limit or take-profit, survives a reload, and an agent saved before the choice existed stays Active;
 *   (E) the panel: Buy and hold is the default of a NEW agent, the sentence carries the studies' own figures, 24/7 says it uses Active.
 *   Then MUTANTS of the key lines, each loaded from a temp copy (imports made absolute: a mutant is never "killed" by a missing module)
 *   and shown red on the checks that need the line it lost.
 * DOES NOT PROVE: a real trade on Base, the live venue choice (measured apart, read-only, on mainnet), the look in a browser, nor that
 *   holding earns money (the studies measured a falling market). */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as B from './agent-bloc.js';
import * as LA from './liquidite-actions.js';
import * as G from './fly-guard.js';
import { reserveTrade, reserveVolume } from './fly-day.js';
import { USDC_BASE } from './frais-creation.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = lire('agent.html'), js = lire('agent-page.js');
const A = (c) => '0x' + String(c).repeat(40).slice(0, 40);
const U = USDC_BASE.toLowerCase();
const w = (x) => '0x' + BigInt(x).toString(16).padStart(64, '0');
const j = (x) => JSON.stringify(x === undefined ? null : x);

/* ═══ (A) THE CHEAPEST VENUE ═══ */
const verifsVenue = async (M) => {
  /* a fake quoter: `taux` per ten thousand each way; the amount is the third word of the quote's struct */
  const quoteur = (taux, o = {}) => async (to, data) => { if (o.revert) throw new Error('execution reverted'); if (o.panne) throw new Error('timeout'); const m = BigInt('0x' + data.slice(10 + 128, 10 + 192)); return w((m * BigInt(taux)) / 10000n); };
  const ar = (taux, m = 10_000_000n, o) => M.allerRetourCL({ appelDevis: quoteur(taux, o), action: A('b2'), montant: m, tickSpacing: 10 });
  const c = (x) => M.choisirAchatAgent(x);
  /* both venues through ONE rpc: the newer factory is the call that carries the state override */
  const vus = [];
  const rpc = (o = {}) => async (methode, params) => {
    if (methode === 'eth_getCode') { if (o.codeKo) throw new Error('timeout'); return o.code || CODE_Q; }
    const ov = !!params[2]; vus.push(ov ? 'neuve' : 'ancienne');
    const m = BigInt('0x' + params[0].data.slice(10 + 128, 10 + 192));
    return w((m * BigInt(ov ? 9998 : 9990)) / 10000n);
  };
  /* the quoter code that cannot be patched FIRST (the patched code is read once and kept by the module): the newer factory is then not measured */
  const sansCode = await M.allerRetourVenues({ rpc: rpc({ code: '0x' }), action: A('b2'), montant: 10n ** 7n, tsAncienne: 10, tsNeuve: 10 });
  vus.length = 0;
  const deux = await M.allerRetourVenues({ rpc: rpc(), action: A('b2'), montant: 100_000_000n, tsAncienne: 10, tsNeuve: 50 });
  return {
    choixMoinsCher: j(c({ ancienne: 11.81, neuve: 4.32 })) === j({ venue: 'aero-new', raison: 'MOINS_CHER' }),
    choixUsuelleMoinsChere: j(c({ ancienne: 4, neuve: 7 })) === j({ venue: 'aero-old', raison: 'USUELLE_PAS_PLUS_CHERE' }),
    choixEgaliteUsuelle: j(c({ ancienne: 7, neuve: 7 })) === j({ venue: 'aero-old', raison: 'USUELLE_PAS_PLUS_CHERE' }),
    choixNonCompare: [{ ancienne: null, neuve: 4 }, { ancienne: 12, neuve: null }, { ancienne: NaN, neuve: 4 }, { ancienne: 12, neuve: -1 }, { ancienne: '12', neuve: 4 }, {}, undefined]
      .every((x) => j(c(x)) === j({ venue: 'aero-old', raison: 'NON_COMPARE' })),
    /* 99.9 % each way on $10: 10 000 000 -> 9 990 000 -> 9 980 010 = 19.99 bps, two decimals */
    allerRetourMesure: j(await ar(9990)) === j({ bps: 19.99, achat: '9990000', retour: '9980010' }) && (await ar(9998, 1_000_000_000n)).bps === 3.99 && (await ar(10000)).bps === 0,
    allerRetourJamaisZeroParDefaut: (await ar(9990, 10_000_000n, { revert: true })).bps === null && (await ar(9990, 10_000_000n, { panne: true })).bps === null && (await ar(0)).bps === null
      && (await ar(9990, 0n)).bps === null && (await ar(9990, 'x')).bps === null && (await M.allerRetourCL({ appelDevis: quoteur(9990), action: A('b2'), montant: 10n, tickSpacing: 'x' })).bps === null,
    /* a "round trip" that returns more than it paid is a quote read on another state: not a measure */
    allerRetourPlusQuePaye: (await ar(12000)).bps === null,
    lesDeuxVenues: deux['aero-old'].bps === 19.99 && deux['aero-new'].bps === 3.99 && vus.filter((x) => x === 'neuve').length === 2 && vus.filter((x) => x === 'ancienne').length === 2,
    codeNonLuJamaisCompare: sansCode['aero-new'].bps === null && sansCode['aero-old'].bps === 19.99 && c({ ancienne: sansCode['aero-old'].bps, neuve: sansCode['aero-new'].bps }).venue === 'aero-old',
  };
};
const vieille = '5e7bb104d84c7cb9b682aac2f3d509f5f406809a';
const CODE_Q = (() => { const f = lire('calldata-aerodrome.js'); const m = /FACTORY_AERODROME_CL = '0x([0-9a-fA-F]{40})'/.exec(f); const v = (m ? m[1] : vieille).toLowerCase(); return '0x' + '60'.repeat(600) + v + '5b'.repeat(40) + v + '5b'.repeat(40) + v + '00'.repeat(40); })();
{
  t('(A) the fake quoter code is patchable (3 occurrences of the old factory, read from calldata-aerodrome.js)', !!LA.codeQuoteurNouvelle(CODE_Q));
  for (const [k, v] of Object.entries(await verifsVenue(LA))) t('(A) ' + k, v === true);
  const rails = lire('rails-api.js');
  t('(A) rails-api.js: only an AGENT buy of a TABLE stock whose two venues pass is compared; the cheaper venue keeps the fee 0; a gate or a plan that fails goes back to the table; the plan says what it measured',
    rails.includes("if (agentNeuf && !neuveAgent && nd === 'USDC' && nv === 'ACTION' && POOLS_ACTIONS_AERODROME.has(vers)) {") && rails.includes('if (np && np.usuellePasse === true) {')
    && rails.includes("const ch = choisirAchatAgent({ ancienne: c['aero-old'].bps, neuve: c['aero-new'].bps });") && rails.includes("const pn = porte.etat === 'OK' ? await planVenueNeuve(")
    && rails.includes('verdict: np.v, beneficiaireFrais: FEE_WALLET, maintenant, fraisBps: 0n }) : null;') && rails.includes("if (pn && (pn.etat === 'PRET' || pn.etat === 'APPROBATIONS')) {")
    && rails.includes('...(agentVenue ? { agentVenue } : {}) });') && rails.includes('const agentNeuf = !!(q && q.mouche === true && q.agent === true);'));
  t('(A) the served list carries the newer pool\'s round trip whenever it PASSES (the cost cap reads the cheaper venue)', /neuvePasseBps: rc && rc\.venues && rc\.venues\['aero-new'\] && rc\.venues\['aero-new'\]\.passe === true && /.test(lire('serveur-web.js')));
}

/* ═══ (B) THE GUARD STILL DECODES THE VENUE TAKEN ═══ */
const AG = A('c'), STK = '0xb2' + '0'.repeat(30) + 'abcdef12', NOW = 1_800_000_000;
const srcRefus = js.slice(js.indexOf('function refusPlan('), js.indexOf('/* TBLOCK\'s USD price'));
const faireRefus = (src) => new Function('KNOWN', 'USDC_BASE', 'FRAIS_TBLOCK_BPS', 'PERTE_MAX_PCT', 'decimalesDe', 'exactInputSingleDe', 'ROUTEUR_AERO_NEUF', 'exactInputDe', 'ROUTEUR_AERO_CL', src + '; return refusPlan;')(G.KNOWN, U, 10, 5, () => 8, G.exactInputSingleDe, G.ROUTEUR_AERO_NEUF, G.exactInputDe, G.ROUTEUR_AERO_CL);
const w32 = (v) => BigInt(v).toString(16).padStart(64, '0');
const neuf = LA.calldataEchangeNouvelle({ tokenIn: U, tokenOut: STK, tickSpacing: 10, recipient: AG, amountIn: 5_000_000n, amountOutMinimum: 2_000_000n, deadline: NOW + 600, maintenant: NOW, fraisBps: 0n, beneficiaireFrais: G.KNOWN.feeWallet });
const table = (() => { const chemin = U.slice(2) + '00000a' + STK.slice(2), L = chemin.length / 2, pad = chemin + '0'.repeat((64 - (chemin.length % 64)) % 64);
  return { to: G.ROUTEUR_AERO_CL, data: (G.SEL_EXACT_INPUT_CL + w32(0x20) + w32(0xa0) + w32(BigInt(AG)) + w32(NOW + 600) + w32(5_000_000n) + w32(2_000_000n) + w32(L) + pad).toLowerCase() }; })();
const planDe = (c, agentVenue) => ({ etat: 'PRET', aSigner: [{ to: c.to, data: c.data, value: '0x0' }], resume: { paye: '5000000', recoitAuMoins: '2000000', fraisBps: '0' }, ...(agentVenue !== undefined ? { agentVenue } : {}) });
const ctx = { side: 'buy', montant: '5000000', prix: 250, jeton: STK, agent: AG, nowSec: NOW };
const venue = (choisie) => ({ montant: '5000000', allerRetourBps: { 'aero-old': 12, 'aero-new': 4 }, choisie, raison: 'x' });
const INCONNU = A('9');
const verifsGarde = (refusPlan) => ({
  neuveDecodee: refusPlan(planDe(neuf, venue('aero-new')), ctx) === null && neuf.to === G.ROUTEUR_AERO_NEUF && !!G.exactInputSingleDe(neuf.data),
  tableDecodee: refusPlan(planDe(table, venue('aero-old')), ctx) === null && !!G.exactInputDe(table.data),
  /* decoded means CHECKED: the same swap paid to another wallet is refused on the venue it states */
  neuveAutreDestinataire: /does not pay the agent wallet itself/.test(refusPlan(planDe(LA.calldataEchangeNouvelle({ tokenIn: U, tokenOut: STK, tickSpacing: 10, recipient: A('d'), amountIn: 5_000_000n, amountOutMinimum: 2_000_000n,
    deadline: NOW + 600, maintenant: NOW, fraisBps: 0n, beneficiaireFrais: G.KNOWN.feeWallet }), venue('aero-new')), ctx) || ''),
  /* a plan that carries no measure (one venue only, or the fly's route): the two routers as before */
  sansMesureCommeAvant: refusPlan(planDe(neuf), ctx) === null && refusPlan(planDe(table), ctx) === null && refusPlan(planDe(table, null), ctx) === null,
  venueDiteNeuveSwapTable: /not on the venue the plan states/.test(refusPlan(planDe(table, venue('aero-new')), ctx) || ''),
  venueDiteTableSwapNeuve: /not on the venue the plan states/.test(refusPlan(planDe(neuf, venue('aero-old')), ctx) || ''),
  venueInconnue: ['uniswap-v4', 'aero-cl2', '', null, undefined, 7].every((x) => /names a venue the agent does not know/.test(refusPlan(planDe(neuf, { ...venue('aero-new'), choisie: x }), ctx) || ''))
    && /names a venue the agent does not know/.test(refusPlan(planDe(neuf, 'aero-new'), ctx) || ''),
  /* fail-closed: a swap on a router this page cannot read is never signed — by the page's own check… */
  routeurInconnuRefuse: /no swap on a router the agent decodes/.test(refusPlan(planDe({ to: INCONNU, data: neuf.data }, venue('aero-new')), ctx) || '')
    && /no swap on a router the agent decodes/.test(refusPlan({ etat: 'PRET', aSigner: [], resume: { paye: '5000000', recoitAuMoins: '2000000', fraisBps: '0' } }, ctx) || ''),
  uniswapRefuse: /Uniswap router outside the TBLOCK route/.test(refusPlan(planDe({ to: G.KNOWN.routers[2], data: '0x3593564c' }, venue('aero-new')), ctx) || ''),
});
{
  for (const [k, v] of Object.entries(verifsGarde(faireRefus(srcRefus)))) t('(B) ' + k, v === true);
  /* …and by fly-guard, which runs first in heure() */
  const garde = (to) => G.checkPlanCalls({ calls: [{ to, data: neuf.data, value: '0x0' }], fly: AG, pay: U, receive: STK, amount: '5000000', nowSec: NOW });
  t('(B) fly-guard: the two routers the agent trades on are known; a swap sent to an unknown router is refused before the page\'s own checks',
    garde(G.ROUTEUR_AERO_NEUF) === null && G.checkPlanCalls({ calls: [table], fly: AG, pay: U, receive: STK, amount: '5000000', nowSec: NOW }) === null && /unknown contract/.test((garde(INCONNU) || {}).why || '')
    && G.ROUTEUR_AERO_NEUF === LA.ROUTEUR_AERO_NOUVEAU && G.KNOWN.routers.includes(G.ROUTEUR_AERO_CL));
  const h = js.slice(js.indexOf('async function heure()'), js.indexOf('function demarrer()'));
  t('(B) heure(): fly-guard, then the cost cap of the venue taken (every round, the approvals included), then refusPlan on the swap round — all before the one send',
    h.indexOf('checkPlanCalls({ calls: p.aSigner') > 0 && h.indexOf('refusCoutVenue(p.agentVenue, coutMax)') > h.indexOf('checkPlanCalls({ calls: p.aSigner')
    && h.indexOf("if (p.etat !== 'APPROBATIONS') { const no = refusPlan(p,") > h.indexOf('refusCoutVenue(p.agentVenue, coutMax)') && h.indexOf('await envoyer(c)') > h.indexOf("const no = refusPlan(p,")
    && (h.match(/await envoyer\(c\)/g) || []).length === 1
    && h.includes("if (r.ordre.side === 'buy' && !r.ordre.tblock && p.agentVenue !== undefined && p.agentVenue !== null) { const no = refusCoutVenue(p.agentVenue, coutMax); if (no) { note('BUY ' + sym + ': not signed — ' + no); return; } }")
    && h.includes("new URLSearchParams({ de, vers, montant, compte: st.s.address, mouche: '1', agent: '1' })"));
}

/* ═══ (C) THE COST CAP ON THE VENUE TAKEN ═══ */
const verifsCout = (M) => {
  const v = (choisie, ancien, neuve) => ({ allerRetourBps: { 'aero-old': ancien, 'aero-new': neuve }, choisie });
  return {
    sousLePlafond: M.refusCoutVenue(v('aero-new', 28.08, 6.7), 100) === null && M.refusCoutVenue(v('aero-old', 9.99, 19.99), 10) === null && M.refusCoutVenue(v('aero-new', 500, 100), 100) === null,
    auDessus: /costs 2\.06 % on the cheapest venue it can take \(your maximum 1 %\)/.test(M.refusCoutVenue(v('aero-old', 206, null), 100) || '') && /your maximum 0\.05 %/.test(M.refusCoutVenue(v('aero-new', 28, 6.7), 5) || ''),
    /* the figure judged is the CHOSEN venue's, not the other one's */
    venueChoisieJugee: M.refusCoutVenue(v('aero-new', 300, 6), 100) === null && M.refusCoutVenue(v('aero-old', 300, 6), 100) !== null,
    nonMesureJamaisBonMarche: [null, undefined, NaN, '4', -1].every((c) => /was not measured/.test(M.refusCoutVenue(v('aero-new', 12, c), 100) || '')),
    venueInconnue: /does not know/.test(M.refusCoutVenue(v('uniswap-v4', 1, 1), 100) || '') && /does not say what its venue costs/.test(M.refusCoutVenue({ choisie: 'aero-new' }, 100) || '') && M.refusCoutVenue(null, 100) !== null,
    plafondIllisible: [0, NaN, undefined, -5].every((cap) => M.refusCoutVenue(v('aero-new', 12, 4), cap) !== null),
  };
};
for (const [k, v] of Object.entries(verifsCout(B))) t('(C) ' + k, v === true);

/* ═══ (D) BUY AND HOLD, RUN SLOT BY SLOT ═══ */
const NV = A('1'), AP = A('2'), T0 = Date.UTC(2026, 10, 23, 0, 0, 0), HEURE = 3600000;
/* the scenarios below set the two sell orders themselves: a sell-loss at 9.5 % (the most allowed since 2026-11-23) and NO take-profit — the
 *   panel's proposals (8 % and 15 %) are run apart, in `DEFAUTS` */
const CAPS = { parTrade: 4, tradesParJour: 3, volume24h: 100, stopPertePct: 15, sellLossPct: 9.5, gainPct: null };
const DEFAUTS = { parTrade: 4, tradesParJour: 50, volume24h: 100, stopPertePct: 15 };
/* one agent, played like the page plays it: the decision, then — for an order — the slot and the volume reserved, the wallet moved */
function jouer(M, { cibles, prix, slots, caps = CAPS, usdc = 10, achetable = () => true, etat = null, noms = { [NV]: 'NVDAc', [AP]: 'AAPLc' } }) {
  const s = etat ? JSON.parse(JSON.stringify(etat)) : { usdc, tenues: {}, couts: {}, jour: {}, sortie: null, base: null, k: 0, trades: [], dits: [], arret: null };
  for (let n = 0; n < slots && !s.arret; n++, s.k++) {
    const now = T0 + s.k * HEURE, today = new Date(now).toISOString().slice(0, 10), px = (a) => prix(s.k, a);
    const valeur = s.usdc + Object.entries(s.tenues).reduce((x, [a, q]) => x + q * px(a), 0);
    if (!(s.base > 0)) s.base = valeur;
    const r = M.ordreGarde({ cibles, stocks: new Set(cibles.filter((a) => achetable(s.k, a))), tenues: s.tenues, couts: s.couts, usdc: s.usdc, jour: s.jour, maintenant: now, today, caps, base: s.base, valeur, sortie: s.sortie, noms,
      prix: Object.fromEntries(cibles.map((a) => [a, px(a)])), finis: s.finis || [] });
    s.sortie = r.sortie || null; s.finis = r.finis || s.finis || []; s.dits.push(r.pourquoi);
    if (r.stop) { s.arret = { k: s.k, perte: r.perte === true, pourquoi: r.pourquoi }; break; }
    if (!r.ordre) continue;
    const a = r.ordre.token;
    s.jour = reserveVolume(reserveTrade(s.jour, today), now, r.ordre.side === 'buy' ? r.ordre.usdc : s.tenues[a] * px(a));
    if (r.ordre.side === 'buy') { s.usdc -= r.ordre.usdc; s.tenues[a] = (s.tenues[a] || 0) + r.ordre.usdc / px(a); s.couts[a] = (s.couts[a] || 0) + r.ordre.usdc; }
    else { s.usdc += s.tenues[a] * px(a); delete s.tenues[a]; delete s.couts[a]; }
    s.trades.push({ k: s.k, side: r.ordre.side, a, usdc: r.ordre.side === 'buy' ? r.ordre.usdc : null, jour: today });
  }
  return s;
}
const verifsGardeHold = (M) => {
  const plat = () => 134.39;
  /* (1) a stock agent, $10, $4 a trade, 3 trades a day: 4 + 4 + 2, then nothing — whatever the price does short of the stop */
  const folle = (k) => (k < 3 ? 134.39 : 134.39 * [1.5, 0.91, 3, 0.906, 1.031, 0.969, 6][k % 7]); /* +50 %, -9 %, x3, -9.4 %, +3.1 %, -3.1 %, x6: never past its 9.5 % sell-loss */
  const un = jouer(M, { cibles: [NV], prix: folle, slots: 24 * 40 });
  const achats = un.trades.filter((x) => x.side === 'buy');
  /* (2) the limits: one trade a day -> one buy a day; a 24 h volume of 6 -> never more than 6 in any 24 h */
  const unParJour = jouer(M, { cibles: [NV], prix: plat, slots: 24 * 5, caps: { ...CAPS, tradesParJour: 1 } });
  const volume = jouer(M, { cibles: [NV], prix: plat, slots: 24 * 5, caps: { ...CAPS, volume24h: 6, tradesParJour: 50 } });
  const parJour = (s) => Object.values(s.trades.reduce((m, x) => ({ ...m, [x.jour]: (m[x.jour] || 0) + 1 }), {}));
  const vol24 = (s) => Math.max(...s.trades.map((x) => s.trades.filter((y) => y.k <= x.k && x.k - y.k < 24).reduce((z, y) => z + y.usdc, 0)));
  /* (3) the stop: down 15 % on its whole value -> everything sold, then stopped; never before */
  const LARGE = { ...CAPS, tradesParJour: 50 };
  const chute = (k) => (k < 5 ? 100 : k < 8 ? 91 : 90.4); /* -9 %, then -9.6 %: past its 9.5 % sell-loss, short of the 15 % stop */
  const stop = jouer(M, { cibles: [NV], prix: chute, slots: 60, caps: LARGE });
  /* (4) the optional take-profit */
  const hausse = (k) => (k < 5 ? 100 : k < 8 ? 109.4 : 109.6);
  const sansGain = jouer(M, { cibles: [NV], prix: hausse, slots: 60, caps: LARGE }), avecGain = jouer(M, { cibles: [NV], prix: hausse, slots: 60, caps: { ...LARGE, gainPct: 9.5 } });
  const vente = (s) => s.trades.find((x) => x.side === 'sell') || { k: -1 };
  /* (5) an exit begun goes on when the price comes back before the last sale (two stocks, one sale per decision) */
  const rebond = (k, a) => (k < 6 ? 100 : k === 6 ? (a === NV ? 80 : 100) : 130);
  const deux = jouer(M, { cibles: [NV, AP], prix: rebond, slots: 40, caps: { ...CAPS, tradesParJour: 50 } });
  /* (6) reload: the state saved after 2 slots, read back, played on = the run that never stopped */
  const debut = jouer(M, { cibles: [NV], prix: folle, slots: 2 }), suite = jouer(M, { cibles: [NV], prix: folle, slots: 24 * 40 - 2, etat: JSON.parse(JSON.stringify(debut)) });
  /* (7) a block's agent: five targets, equal parts, the furthest from its part first */
  const cinq = [A('1'), A('2'), A('3'), A('4'), A('5')];
  const bloc = jouer(M, { cibles: cinq, prix: () => 50, slots: 24 * 3, usdc: 50, caps: { parTrade: 10, tradesParJour: 50, volume24h: 1000, stopPertePct: 15 } });
  /* (8) a target the Market cannot buy now waits; the others are bought; it is bought when it can be */
  const ferme = jouer(M, { cibles: [NV, AP], prix: plat, slots: 30, achetable: (k, a) => a !== AP || k >= 20, caps: { ...CAPS, tradesParJour: 50 } });
  const etat0 = (x = {}) => ({ cibles: [NV], stocks: new Set([NV]), tenues: {}, couts: {}, usdc: 10, jour: {}, maintenant: T0, today: 'd', caps: CAPS, base: 10, valeur: 10, noms: { [NV]: 'NVDAc' }, ...x });
  const tenu = etat0({ usdc: 0, tenues: { [NV]: 10 / 134.39 }, couts: { [NV]: 10 } });
  const L = (a, liq, prix = 5) => ({ adr: a, liq, prix });
  const achats7 = new Map([[A('1'), { coutBps: 7 }], [A('2'), { coutBps: 4 }], [A('3'), { coutBps: 21 }], [A('4'), { coutBps: 4 }], [A('5'), { coutBps: 5 }], [A('6'), { coutBps: 3 }], [A('7'), { coutBps: null }], [A('8'), { coutBps: 1 }]]);
  const lignes7 = [L(A('1'), 2e5), L(A('2'), 2e5), L(A('3'), 2e5), L(A('4'), 2e5), L(A('5'), 2e5), L(A('6'), 2e5), L(A('7'), 2e5), L(A('8'), 9000), L(A('9'), 2e5)];
  const auto = M.ciblesGarde({ abordables: new Set([A('1'), A('2'), A('3'), A('4'), A('5'), A('6'), A('7'), A('8'), A('9')]), achats: achats7, lignes: lignes7 });
  return {
    acheteUneFoisDansLesLimites: j(achats.map((x) => x.usdc)) === j([4, 4, 2]) && achats.every((x) => x.usdc <= CAPS.parTrade) && Math.abs(achats.reduce((z, x) => z + x.usdc, 0) - 10) < 1e-9 && un.usdc < 1e-9,
    neVendJamaisHorsStop: un.trades.every((x) => x.side === 'buy') && un.trades.length === 3 && un.arret === null && un.k === 24 * 40,
    unAchatParJour: j(parJour(unParJour)) === j([1, 1, 1]) && unParJour.trades.length === 3 && unParJour.dits.some((d) => /^your trades-per-day limit is reached: it buys the rest of NVDAc when the day turns/.test(d)),
    volume24hTenu: vol24(volume) <= 6 + 1e-9 && volume.trades.length >= 3 && Math.abs(volume.trades.reduce((z, x) => z + x.usdc, 0) - 10) < 1e-9 && volume.dits.some((d) => /^your 24 h volume limit is reached/.test(d)),
    stopVendPuisArrete: stop.trades.filter((x) => x.side === 'sell').length === 1 && vente(stop).k === 8 && !!stop.arret && stop.arret.perte === false && Object.keys(stop.tenues).length === 0
      && stop.arret.pourquoi === 'stopped: everything it bought was sold and is back in USDC; it does not buy again until you press Start'
      && stop.dits.some((d) => d === 'sold NVDAc at -9.6 % (your sell-loss): back to USDC, it does not buy again until you press Start') && stop.trades.length === 4 && stop.k < 60,
    stopPasAvant: stop.trades.filter((x) => x.k < 8).every((x) => x.side === 'buy'),
    gainOptionnelVideParDefaut: sansGain.trades.every((x) => x.side === 'buy') && sansGain.arret === null,
    gainVendPuisArrete: avecGain.trades.filter((x) => x.side === 'sell').length === 1 && vente(avecGain).k === 8 && !!avecGain.arret && avecGain.arret.perte === false
      && avecGain.dits.some((d) => d === 'sold NVDAc at +9.6 % (your take-profit): back to USDC, it does not buy again until you press Start'),
    /* two stocks: one falls past the sell-loss and is sold; the cash that comes back is NOT put into the other one, which stays held
     *   (the price came back: no second sale), and nothing is bought again in 30 more decisions */
    sortieCommenceeContinue: j(deux.trades.map((x) => x.side)) === j(['buy', 'buy', 'buy', 'buy', 'sell']) && deux.trades[4].a === NV && deux.arret === null && j(Object.keys(deux.tenues)) === j([AP]) && j(deux.finis) === j([NV]) && deux.usdc > 3
      /* the stop on the WHOLE value (a position with no recorded cost is not judged alone): it sells, and goes on selling once begun even when the value is back */
      && (() => { const sansCout = { ...tenu, couts: {}, prix: { [NV]: 1 } }; const a = M.ordreGarde({ ...sansCout, valeur: 8.5 }), b = M.ordreGarde({ ...sansCout, valeur: 8.51 }), c = M.ordreGarde({ ...sansCout, valeur: 13, sortie: 'stop' });
        return !!a.ordre && a.ordre?.side === 'sell' && a.sortie === 'stop' && a.pourquoi === 'sold NVDAc (your stop -15 % on its whole value): back to USDC, it does not buy again until you press Start' && b.ordre === null && !!c.ordre && c.ordre?.side === 'sell'
          && M.ordreGarde({ ...etat0({ usdc: 8 }), sortie: 'stop' }).stop === true && M.ordreGarde({ ...etat0({ usdc: 8 }), sortie: 'stop' }).perte === true; })(),
    /* ── THE PANEL'S PROPOSALS, RUN: sell-loss 8 % under the price paid, take-profit 9 % above (15 % until Claude's review 2026-11-23), one cycle ── */
    venteAPerteA8PasA79: (() => { const p = (px, x = {}) => M.ordreGarde({ ...etat0({ usdc: 0, tenues: { [NV]: 1 }, couts: { [NV]: 100 }, caps: DEFAUTS, base: 100, valeur: px, prix: { [NV]: px } }), ...x });
      return p(92.1).ordre === null && j(p(92).ordre) === j({ side: 'sell', token: NV, qte: 1 }) && p(92).pourquoi === 'sold NVDAc at -8.0 % (your sell-loss): back to USDC, it does not buy again until you press Start'
        && p(91.9).pourquoi === 'sold NVDAc at -8.1 % (your sell-loss): back to USDC, it does not buy again until you press Start' && j(p(92).finis) === j([NV]) && p(92).sortie === null
        /* the owner's own figure, and no price read = no verdict */
        && p(95, { caps: { ...DEFAUTS, sellLossPct: 5 } }).ordre?.side === 'sell' && p(95.1, { caps: { ...DEFAUTS, sellLossPct: 5 } }).ordre === null && p(50, { prix: {}, valeur: 100 }).ordre === null && p(50, { couts: {}, valeur: 100 }).ordre === null; })(),
    gainA9PasA89: (() => { const p = (px, caps = DEFAUTS) => M.ordreGarde(etat0({ usdc: 0, tenues: { [NV]: 1 }, couts: { [NV]: 100 }, caps, base: 100, valeur: px, prix: { [NV]: px } }));
      return p(108.9).ordre === null && p(109).ordre?.side === 'sell' && p(109).pourquoi === 'sold NVDAc at +9.0 % (your take-profit): back to USDC, it does not buy again until you press Start'
        /* emptied by the owner: none; the owner's own figure */
        && p(500, { ...DEFAUTS, gainPct: null }).ordre === null && p(500, { ...DEFAUTS, gainPct: '' }).ordre === null && p(105.9, { ...DEFAUTS, gainPct: 6 }).ordre === null && p(106, { ...DEFAUTS, gainPct: 6 }).ordre?.side === 'sell'
        /* above 9.5 % it is brought back to 9.5 % (the vault's own protection would block the sale beyond): 30 sells at +9.5 % */
        && p(109.4, { ...DEFAUTS, gainPct: 30 }).ordre === null && p(109.5, { ...DEFAUTS, gainPct: 30 }).ordre?.side === 'sell'; })(),
    pasDeRachatApresVente: (() => { const g = jouer(M, { cibles: [NV], prix: (k) => (k === 5 ? 91 : 100), slots: 200, caps: DEFAUTS });
      /* 3 buys, the sale at -9 %, then it stops: the price is back at 100 for 194 more slots and nothing is bought */
      return j(g.trades.map((x) => x.side)) === j(['buy', 'buy', 'buy', 'sell']) && !!g.arret && g.arret.k === 6 && Math.abs(g.usdc - 9.1) < 1e-9
        && M.ordreGarde(etat0({ usdc: 9.1, finis: [NV], prix: { [NV]: 50 } })).ordre === null && M.ordreGarde(etat0({ usdc: 9.1, finis: [NV] })).stop === true
        /* a sale that did not go through (still held, already marked): held, judged again, never topped up */
        && M.ordreGarde(etat0({ usdc: 5, tenues: { [NV]: 0.05 }, couts: { [NV]: 5 }, finis: [NV], prix: { [NV]: 100 } })).ordre === null; })(),
    venteAPerteSousLeStop: j(M.venteAPerteDe(8, 10)) === j({ pct: 8, refuse: false }) && j(M.venteAPerteDe(10, 10)) === j({ pct: 8, refuse: true }) && j(M.venteAPerteDe(12, 10)) === j({ pct: 8, refuse: true })
      && j(M.venteAPerteDe(9.5, 10)) === j({ pct: 9.5, refuse: false }) && j(M.venteAPerteDe(9.6, 15)) === j({ pct: 8, refuse: true }) && M.GARDE.venteAPerteMaxPct === 9.5 && M.GARDE.gainMaxPct === 9.5 && j(M.venteAPerteDe('', 15)) === j({ pct: 8, refuse: false }) && j(M.venteAPerteDe(undefined, 5)) === j({ pct: 4, refuse: false }) && j(M.venteAPerteDe(8, 8)) === j({ pct: 6.4, refuse: true })
      && j(M.venteAPerteDe('abc', 15)) === j({ pct: 8, refuse: true }) && j(M.venteAPerteDe(0.4, 15)) === j({ pct: 8, refuse: true }) && j(M.venteAPerteDe(0, 15)) === j({ pct: 8, refuse: true })
      /* a figure at or above the stop saved in the limits is not run either: the rule itself falls back under the stop */
      && M.ordreGarde(etat0({ usdc: 0, tenues: { [NV]: 1 }, couts: { [NV]: 100 }, caps: { ...DEFAUTS, stopPertePct: 10, sellLossPct: 12 }, base: 100, valeur: 92, prix: { [NV]: 92 } })).ordre?.side === 'sell',
    defautsProposes: M.GARDE.venteAPerteDefautPct === 8 && M.GARDE.gainDefautPct === 9 && M.gainGardeDe({}) === 9 && M.gainGardeDe({ gainPct: null }) === null && M.gainGardeDe({ gainPct: 7 }) === 7 && M.gainGardeDe({ gainPct: 20 }) === 9.5,
    survitAuRechargement: j(suite.trades) === j(un.trades) && j(suite.dits) === j(un.dits) && suite.usdc === un.usdc && j(suite.tenues) === j(un.tenues),
    blocCinqPartsEgales: cinq.every((a) => Math.abs(bloc.couts[a] - 10) < 1e-9) && bloc.trades.length === 5 && bloc.trades.every((x) => x.side === 'buy') && j(bloc.trades.map((x) => x.a)) === j(cinq)
      /* a per-trade limit as large as the whole budget does not put it all in the first stock */
      && (() => { const g = jouer(M, { cibles: cinq, prix: () => 50, slots: 24, usdc: 50, caps: { parTrade: 50, tradesParJour: 50, volume24h: 1000, stopPertePct: 15 } }); return j(g.trades.map((x) => x.usdc)) === j([10, 10, 10, 10, 10]); })(),
    cibleFermeeAttend: ferme.trades.filter((x) => x.a === AP).every((x) => x.k >= 20) && Math.abs(ferme.couts[AP] - 5) < 1e-9 && Math.abs(ferme.couts[NV] - 5) < 1e-9 && ferme.dits.some((d) => /^waits to buy AAPLc: not buyable right now within your cost limit; holds NVDAc/.test(d)),
    /* the sentences */
    phraseTenue: M.ordreGarde(tenu).pourquoi === 'holds NVDAc (bought $10 at $134.39); it sells at -9.5 % (your sell-loss), then does not buy again' && M.ordreGarde(tenu).ordre === null
      && M.ordreGarde({ ...tenu, caps: DEFAUTS }).pourquoi === 'holds NVDAc (bought $10 at $134.39); it sells at -8 % (your sell-loss) or +9 % (your take-profit), then does not buy again',
    phraseAvecGain: M.ordreGarde({ ...tenu, caps: { ...CAPS, gainPct: 7 } }).pourquoi === 'holds NVDAc (bought $10 at $134.39); it sells at -9.5 % (your sell-loss) or +7 % (your take-profit), then does not buy again',
    /* five holdings: the short form, whole within the 200 characters the saved log and the dashboard keep, its exits still said */
    phraseCinqTientEn200: (() => { const noms = Object.fromEntries(cinq.map((a, i) => [a, ['GOOGLc', 'NVDAc', 'AMZNc', 'MSFTc', 'METAc'][i]]));
      const p = M.phraseGarde({ tenues: Object.fromEntries(cinq.map((a) => [a, 0.1234])), couts: Object.fromEntries(cinq.map((a) => [a, 19.99])), noms, caps: { ...CAPS, gainPct: 9 } });
      return p === 'holds 5 stocks (GOOGLc $19.99, NVDAc $19.99, AMZNc $19.99, MSFTc $19.99, METAc $19.99); it sells at -9.5 % (your sell-loss) or +9 % (your take-profit), then does not buy again' && p.length <= 200; })(),
    phraseAchat: M.ordreGarde(etat0()).pourquoi === 'buys NVDAc to hold ($4 of the $10 left to buy)' && j(M.ordreGarde(etat0()).ordre) === j({ side: 'buy', token: NV, usdc: 4 }),
    sousUnDollarRienASigner: M.ordreGarde(etat0({ usdc: 0.99 })).ordre === null && j(M.ordreGarde(etat0({ usdc: 1 })).ordre) === j({ side: 'buy', token: NV, usdc: 1 })
      && M.ordreGarde(etat0({ caps: { ...CAPS, parTrade: 0.5 } })).ordre === null && M.ordreGarde(etat0({ cibles: [NV, AP], usdc: 0.99, tenues: { [AP]: 1 }, couts: { [AP]: 10 } })).ordre === null,
    valeurNonCoteeAucunVerdict: M.ordreGarde({ ...tenu, valeur: NaN }).ordre === null && M.ordreGarde({ ...tenu, valeur: NaN }).sortie === null,
    sansCibleAttend: M.ordreGarde(etat0({ cibles: [] })).ordre === null && /^waits: no stock to buy and hold right now within your cost limit/.test(M.ordreGarde(etat0({ cibles: [] })).pourquoi),
    venteStopLimiteeParJour: (() => { const r = M.ordreGarde({ ...tenu, valeur: 8, jour: { day: 'd', today: 3 } }); return r.ordre === null && r.sortie === 'stop' && /trades-per-day limit is reached/.test(r.pourquoi); })(),
    /* the targets */
    ciblesAutoMoinsCheresLiquides: j(auto) === j({ cibles: [A('6'), A('2'), A('4'), A('5'), A('1')], source: 'auto' }),
    ciblesDuProprietaire: j(M.ciblesGarde({ choisies: [A('3').toUpperCase().replace('0X', '0x'), A('3'), 'nope', A('9')], abordables: new Set([A('1')]), achats: achats7, lignes: lignes7 })) === j({ cibles: [A('3'), A('9')], source: 'owner' })
      && M.ciblesGarde({ choisies: [A('1'), A('2'), A('3'), A('4'), A('5'), A('6')] }).cibles.length === 5,
    ciblesRienAAcheter: j(M.ciblesGarde({ abordables: new Set(), achats: achats7, lignes: lignes7 })) === j({ cibles: [], source: 'auto' }) && M.ciblesGarde().cibles.length === 0,
    /* the strategy of a record */
    anciensRestentActifs: M.strategieDe({}) === 'active' && M.strategieDe({ strategie: undefined }) === 'active' && M.strategieDe(null) === 'active' && M.strategieDe({ strategie: 'Hold' }) === 'active' && M.strategieDe({ strategie: 'active' }) === 'active',
    nouveauxEnGarde: M.STRATEGIE_DEFAUT === 'hold' && M.strategieDe({ strategie: M.STRATEGIE_DEFAUT }) === 'hold' && j(M.STRATEGIES) === j(['hold', 'active']),
    gainBornes: M.gainPctDe('') === null && M.gainPctDe(null) === null && M.gainPctDe(undefined) === null && M.gainPctDe('abc') === null && M.gainPctDe(0) === null && M.gainPctDe(0.5) === null && M.gainPctDe(1001) === 9.5 && M.gainPctDe('20') === 9.5 && M.gainPctDe('7') === 7 && M.gainPctDe(1) === 1,
  };
};
for (const [k, v] of Object.entries(verifsGardeHold(B))) t('(D) ' + k, v === true);
/* Active is untouched: the same inputs, the +3 % exit still sells (the hold rule does not) */
{
  const e = { tick: 1000, heure: 1000, lignes: [{ adr: NV, prix: 103, liq: 0 }], bloc: A('6'), stocks: new Set(), tenues: { [NV]: 1 }, couts: { [NV]: 100 }, depuis: { [NV]: 999 }, usdc: 0, jour: {}, maintenant: 1, today: 'd', caps: CAPS, base: 100, valeur: 103 };
  const actif = B.ordreAgent(e), garde = B.ordreGarde({ cibles: [NV], stocks: new Set([NV]), tenues: e.tenues, couts: e.couts, usdc: 0, jour: {}, maintenant: 1, today: 'd', caps: CAPS, base: 100, valeur: 103 });
  t('(D) the same position up 3 %: Active sells it (its rule, unchanged), Buy and hold does not', !!actif.ordre && actif.ordre?.side === 'sell' && garde.ordre === null);
}
/* the page's own record reader, RUN: what a reload gives back */
{
  const srcCharger = js.slice(js.indexOf('function charger() {'), js.indexOf('/* 2026-11-22 (Phil\'s capture: "This browser did not keep the key'));
  const charger = (rec) => new Function('localStorage', 'KEY', 'ADDR_RE', 'GARDE', srcCharger + '; return charger();')({ getItem: () => JSON.stringify(rec) }, 'k', /^0x[0-9a-f]{40}$/, B.GARDE);
  const rec = (x = {}) => ({ v: 1, key: '0x' + 'ab'.repeat(32), address: A('c'), owner: A('d'), running: true, traded: [NV], couts: { [NV]: 10 }, caps: { parTrade: 4, tradesParJour: 3, volume24h: 100, stopPertePct: 15, pasMin: 60, coutMaxBps: 100 }, ...x });
  const ancien = charger(rec()), garde = charger(rec({ strategie: 'hold', garde: { cibles: [NV, 'nope', NV.toUpperCase().replace('0X', '0x')], source: 'auto', sortie: 'stop', finis: [AP, 'nope'] }, gardeChoix: [AP], caps: { ...rec().caps, gainPct: 20 } }));
  t('(D) reload: an agent saved BEFORE the choice existed comes back with no strategy and runs Active — nothing in its record is rewritten to Hold',
    !!ancien && !('strategie' in ancien) && B.strategieDe(ancien) === 'active' && ancien.running === true && ancien.garde === null && j(ancien.gardeChoix) === j([]) && j(ancien.couts) === j({ [NV]: 10 }));
  t('(D) reload: a Buy-and-hold agent comes back on hold, with its targets, an exit begun, its owner\'s picks, its costs and its take-profit',
    !!garde && garde.strategie === 'hold' && B.strategieDe(garde) === 'hold' && j(garde.garde) === j({ cibles: [NV], source: 'auto', sortie: 'stop', finis: [AP] }) && j(garde.gardeChoix) === j([AP]) && garde.caps.gainPct === 20 && j(garde.couts) === j({ [NV]: 10 }));
  t('(D) reload: a strategy that is neither "hold" nor "active" is dropped (Active), an exit that is neither "stop" nor "gain" is none',
    !('strategie' in charger(rec({ strategie: 'HOLD' }))) && !('strategie' in charger(rec({ strategie: true }))) && charger(rec({ strategie: 'active' })).strategie === 'active' && charger(rec({ garde: { cibles: [], sortie: 'x' } })).garde.sortie === null);
  const h = js.slice(js.indexOf('async function heure()'), js.indexOf('function demarrer()')), d = js.slice(js.indexOf('function demarrer()'), js.indexOf('/* [M2] a Stop holds in memory'));
  t('(D) heure(): the SAVED strategy picks the rule — ordreGarde on hold (no brain, no Chainlink-gap rule, no TBLOCK set aside), ordreAgent otherwise; its targets and an exit begun are saved with the slot, before any send',
    h.includes("const enGarde = strategieDe(st.s) === 'hold';") && h.includes('rGarde = ordreGarde({ cibles, stocks: MODE_ACTION ? stocks : abordables, tenues, couts: st.s.couts,') && h.includes('st.s.garde = { cibles, source, sortie: rGarde.sortie || null, finis: rGarde.finis || g.finis || [] };') && h.includes('valeur, sortie: g.sortie, noms: st.syms, prix, finis: g.finis || [] });')
    && h.indexOf('st.s.garde = { cibles, source,') < h.indexOf("if (!sauverOuArreter('the hour')) return;") && h.indexOf("if (!sauverOuArreter('the hour')) return;") < h.indexOf('await envoyer(c)')
    && h.includes('const ecart = !enGarde && regleEcartActive()') && h.includes('const r = enGarde ? rGarde : ecart ? regleEcart(') && h.includes('if (!enGarde && recuVente !== null && cout > 0 && recuVente > cout)')
    /* 2026-11-23: the end-to-end bench found the boolean named `garde` shadowing the function garde() (every browser agent stopped at its
     *   first order): the function must stay the only `garde` in heure() */
    && !/const garde = strategieDe/.test(h) && h.includes('known: garde(r.ordre, montant, pTb)')
    && (h.match(/ordreGarde\(/g) || []).length === 1 && (h.match(/: ordreAgent\(\{ tick/g) || []).length === 1);
  t('(D) Start: a new run forgets an exit begun before, and never touches the strategy (an agent without one stays Active)', d.includes('if (st.s.garde) { st.s.garde.sortie = null; st.s.garde.finis = []; }') && !/st\.s\.strategie\s*=/.test(d));
  t('(D) a Buy-and-hold agent that stops after its own sales is not shown as stopped by the loss limit (only the stop on its whole value is)', h.includes('st.s.stopPerte = enGarde && r.perte !== true ? null : { at: maintenant, valeur };'));
}

/* ═══ (E) THE PANEL ═══ */
{
  /* 2026-11-23 (mission UX #5): "How it trades" is said once, under Details; the three limits are step 3 ("Your limits") */
  const zone = html.slice(html.indexOf('<div id="etapeStrategie">'), html.indexOf('<div id="etape2">'));
  const lim = html.slice(html.indexOf('<div class="etape" id="etape3"'), html.indexOf('<details id="avance">'));
  const texte = (id) => { const x = new RegExp('<p[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</p>').exec(html); return x ? x[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : null; };
  t('(E) "How it trades" is said under Details (UX #5): Buy and hold ONLY, no strategy choice on screen (Phil 2026-11-23: "one choice, already recommended")',
    zone.length > 0 && html.indexOf('id="etapeStrategie"') > html.indexOf('<details class="carte" id="details">') && html.indexOf('id="etapeStrategie"') < html.indexOf('id="commentCaMarche"')
    && !/type="radio"|stratHold|stratActive/.test(zone) && texte('stratUne') === 'Buy and hold (fewest trades, lowest cost).'
    && texte('stratAncien') === 'This agent was made before Buy and hold and keeps its earlier rule (it trades on price moves). A new agent uses Buy and hold.');
  /* the default of a NEW agent, RUN from the page's own lines */
  const srcChamp = (/const strategieChamp = [^\n]*\n/.exec(js) || [''])[0];
  const champ = (actifCoche) => new Function('$', 'STRATEGIE_DEFAUT', srcChamp + 'return strategieChamp();')(() => ({ checked: actifCoche }), B.STRATEGIE_DEFAUT);
  t('(E) a NEW agent is ALWAYS saved on Buy and hold (no choice to read any more: the record gets the default at creation)',
    champ(false) === 'hold' && champ(true) === 'hold' && srcChamp.trim() === 'const strategieChamp = () => STRATEGIE_DEFAUT;' && js.includes('strategie: strategieChamp(), gardeChoix: MODE_ACTION ? [] : choixGardeChamps(), garde: null };')
    && js.includes("const strategieCourante = () => (MODE !== 'vault' && st.s ? strategieDe(st.s) : strategieChamp());") /* mission #8: 24/7 never takes an old browser record's strategy */);
  t('(E) an existing agent keeps ITS strategy (none saved: Active, said by stratAncien); the page never touches a radio any more', !/stratHold|stratActive|strategieChangee/.test(js + html));
  /* the sentence under the choice, word for word, next to the studies' own figures */
  const e2 = lire('STUDY-agent-edge2-20261123.md'), e3 = lire('STUDY-agent-edge3-20261123.md');
  t('(E) the honest sentence: measured figures only — momentum -0.889 % and -1.410 % a trade (study 2, § 7), no rule surviving (study 3), buy-and-hold -5.2 to -8.7 % (study 3, § 6)',
    texte('stratNote') === 'On the pools’ own trades in October and November 2026, trading on signals lost more than holding: each trade pays the pool’s cost. No signal tested beat that cost, and the rule that buys a rising stock lost 0.89 % and 1.41 % a trade over the two periods measured. Holding can lose money too: over the same weeks the 10 stocks measured fell about 5 to 9 %.'
    && /\*\*momentum d'aujourd'hui\*\* \(ch1 > 1, ch24 > 0\) \| \*\*−0,889 %\*\* \(n 53\) \| \*\*−1,410 %\*\* \(n 52\)/.test(e2) && /\*\*Aucune règle ne survit\.\*\*/.test(e3) && /acheter-garder sur l'aero-new \| −5,2 à −8,7 % \| −7,7 %/.test(e3)
    /* "lost more than holding": the simulated agent of study 2, § 7 — the gap rule each minute ends under buy-and-hold on both windows */
    && /\| A \(23,5 j\) \| 97,34 \$ \(131 trades\) \| \*\*71,41 \$\*\*[^\n]*\| 89,37 \$ \|/.test(e2) && /\| B \(17,1 j\) \| 99,80 \$ \(115\) \| \*\*77,26 \$\*\*[^\n]*\| 90,74 \$ \|/.test(e2));
  t('(E) Buy and hold says what it does and its only exits; the take-profit is optional and EMPTY by default',
    texte('holdNote') === 'It buys your amount once, in parts of at most your max per trade, then holds. It sells a stock when it is down by “Sell if it drops” or up by “Take profit at”, from the price it paid. After a sale it does not buy again until you press Start.'
    && /<label for="sellLoss">Sell if it drops<\/label>/.test(lim) && /<input type="number" id="sellLoss" min="1" max="9\.5" step="0\.5" value="8"/.test(lim)
    && /<label for="gain">Take profit at<\/label><small>From the price it paid, in %\. Empty: no take profit<\/small>/.test(lim) && /<input type="number" id="gain" min="1" max="9\.5" step="0\.5" value="9" placeholder="none"/.test(lim)
    && texte('holdDefauts') === '8 % and 9 % are starting values, not proven to win: change them to fit you.'
    && texte('limitesPourquoi') === 'Why at most +9.5 %: the vault refuses any trade once the price is about 10.5 % from where it started. A fast fall can delay a sale for hours: it sells once the price settles.'
    && /<small>On the whole amount, in %\. At least 3 points more than “Sell if it drops”<\/small>/.test(lim)
    && js.includes("function champGain() { const el = $('gain'), g = gainPctDe(String(el.value).trim()); el.value = g === null ? '' : String(g); return g; }") && js.includes('coutMaxBps: champCout(), gainPct: champGain(), sellLossPct: champVenteAPerte() });'));
  /* the sell-loss field, RUN from the page's own function: a figure at or above the stop is refused, put back to the default, and said */
  { const src = js.slice(js.indexOf('function champVenteAPerte() {'), js.indexOf('const limitesChamps = '));
    const jouerChamp = (saisi, stop) => { const els = { sellLoss: { value: saisi }, loss: { value: String(stop) }, sellLossNote: { textContent: '' } };
      const pct = new Function('$', 'say', 'champ', 'venteAPerteDe', src + '; return champVenteAPerte();')((id) => els[id], (id, x) => { els[id].textContent = x; }, () => stop, B.venteAPerteDe); return { pct, champ: els.sellLoss.value, dit: els.sellLossNote.textContent }; };
    t('(E) the sell-loss field: 8 under a 10 % stop is kept; 10 or 12 under a 10 % stop is REFUSED (back to 8, and the page says why); empty is the default',
      j(jouerChamp('8', 10)) === j({ pct: 8, champ: '8', dit: '' }) && j(jouerChamp('10', 10)) === j({ pct: 8, champ: '8', dit: 'Refused: the sell-loss must be at most 9.5 % and under your stop (10 %), so the sale comes first. Set back to 8 %.' })
      /* the reason stays when the limits are read again with the corrected figure (the page does so right after: rendre) */
      && (() => { const els = { sellLoss: { value: '12' }, loss: { value: '10' }, sellLossNote: { textContent: '' } }; const f = () => new Function('$', 'say', 'champ', 'venteAPerteDe', src + '; return champVenteAPerte();')((id) => els[id], (id, x) => { els[id].textContent = x; }, () => 10, B.venteAPerteDe);
        return f() === 8 && f() === 8 && els.sellLossNote.textContent.startsWith('Refused: the sell-loss must be at most 9.5 % and under your stop (10 %)'); })()
      && jouerChamp('12', 10).pct === 8 && jouerChamp('12', 10).dit.startsWith('Refused') && j(jouerChamp('', 15)) === j({ pct: 8, champ: '8', dit: '' }) && jouerChamp('6', 15).pct === 6); }
  /* 24/7: the keeper is not changed and runs the Active rule — the panel says so */
  const keeper = lire('keeper-agentvault.js'), av = lire('agent-vault.js');
  const srcPeindre = js.slice(js.indexOf('function peindreStrategie() {'), js.indexOf('/* the owner picked the other strategy'));
  const peindre = ({ mode, vault, strat, action = true, picks = 0 }) => { const els = {}; const $ = (id) => (els[id] ||= { hidden: false, checked: false, disabled: false, children: { length: id === 'holdPicks' ? picks : 0 } });
    new Function('$', 'MODE', 'VAULT', 'strategieCourante', 'MODE_ACTION', srcPeindre + '; peindreStrategie();')($, mode, vault, () => strat, action); return els; };
  const nav = peindre({ mode: 'browser', vault: null, strat: 'hold' }), coffre = peindre({ mode: 'vault', vault: {}, strat: 'hold' }), actif = peindre({ mode: 'browser', vault: {}, strat: 'active' }), blocP = peindre({ mode: 'browser', vault: null, strat: 'hold', action: false, picks: 3 });
  t('(E) 24/7 (2026-11-23): Buy and hold too — the decider runs the hold rule for a vault whose owner signed sell rules (agent-vault.js holdFromInput -> ordreGarde), the brain otherwise; the panel shows the sell fields, the Save sell rules button and the server\'s read-back line, never a choice',
    /import \{ ordreAgent, ordreGarde \} from '\.\/agent-bloc\.js';/.test(av) && /const r = hold \? holdFromInput\(input\) : brainFromInput\(input\);/.test(keeper) && /export function holdFromInput\(x\)/.test(av)
    && /<p class="note" id="stratVault" hidden><\/p>/.test(zone) && /<button type="button" id="vRegleSauver" hidden>Save sell rules<\/button>/.test(html.slice(html.indexOf('<details id="plus">'), html.indexOf('</details>', html.indexOf('<details id="plus">'))))
    && coffre.stratVault.hidden === false && coffre.vRegleSauver.hidden === false && coffre.holdZone.hidden === false && coffre.stratAncien.hidden === true
    && nav.stratVault.hidden === true && nav.vRegleSauver.hidden === true && nav.holdZone.hidden === false && nav.stratAncien.hidden === true
    && actif.holdZone.hidden === true && actif.stratAncien.hidden === false && actif.stratVault.hidden === true);
  t('(E) the list of stocks to hold shows for a block\'s agent only (a stock agent holds its stock)', nav.holdPicksZone.hidden === true && blocP.holdPicksZone.hidden === false && peindre({ mode: 'browser', vault: null, strat: 'hold', action: false, picks: 0 }).holdPicksZone.hidden === true
    && js.includes("if (n > GARDE.ciblesMax) { c.checked = false;") && B.GARDE.ciblesMax === 5);
  /* nothing internal on screen: the new zone, the new tiles and the sentences the hold rule writes */
  const ecran = zone.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ') + ' ' + ['hwStrategie', 'hwDecision', 'hwPerimetre', 'hwSortie', 'hwTblock'].map((id) => (new RegExp('<div id="' + id + '">([\\s\\S]*?)</div>').exec(html) || ['', ''])[1]).join(' ');
  const blocSrc = lire('agent-bloc.js'), dits = blocSrc.slice(blocSrc.indexOf('export function phraseGarde'), blocSrc.indexOf('/* ══ 2026-11-23 — BRAIN V2'));
  const sansCom = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
  /* every string literal of the hold rule and of the cost refusal, minus the two venue KEYS the code compares (never shown) */
  const litteraux = (s) => [...sansCom(s).matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((x) => x[1]).filter((x) => x !== 'aero-old' && x !== 'aero-new');
  const chaines = litteraux(dits).join(' ') + ' ' + litteraux(blocSrc.slice(blocSrc.indexOf('export function refusCoutVenue'), blocSrc.indexOf('export function ordreAgent'))).join(' ');
  const interdit = /\breal\b|\bv2\b|\bV2\b|aero-new|aero-old|ordreGarde|\bgarde\b|agentVenue|not deployed|under review/;
  t('(E) no "real", "v2" or internal name in what the new parts put on screen (the panel\'s zone, the five tiles, the hold rule\'s sentences, the cost refusal)',
    !interdit.test(ecran) && !interdit.test(chaines) && ecran.length > 800 && chaines.length > 600 && /it does not buy again until you press Start/.test(chaines) && /on the cheapest venue it can take/.test(chaines), (interdit.exec(ecran) || interdit.exec(chaines) || []).join(''));
  t('(E) the take-profit and the sell-loss are saved when changed, like a limit (no strategy listener is left)', js.includes("for (const id of ['gain', 'sellLoss']) $(id).addEventListener('change', () => { say('sellLossNote', ''); cadenceChangee(); });")
    && !/addEventListener\('change', strategieChangee\)/.test(js));
}

/* ═══ MUTANTS ═══ */
if (!process.argv[2]) {
  const ici = new URL('./', import.meta.url), dir = mkdtempSync(join(tmpdir(), 'agent-hold-mut-'));
  const absolu = (s) => s.replace(/(from\s+|import\()'\.\/([^']+)'/g, (_, a, f) => a + "'" + new URL('./' + f, ici).href + "'");
  let n = 0;
  const lot = async (fichier, verifs, mutants, etiquette) => {
    const src = absolu(lire(fichier));
    for (const [nom, de, vers, attendus] of mutants) {
      const mute = src.replace(de, vers), f = join(dir, 'm' + (n++) + '.mjs');
      let rouges = null, charge = true;
      if (mute !== src) { writeFileSync(f, mute); try { const M = await import(pathToFileURL(f).href); rouges = Object.entries(await verifs(M)).filter(([, v]) => v !== true).map(([k]) => k); } catch (e) { charge = false; rouges = ['(the mutant did not load: ' + String(e.message).slice(0, 80) + ')']; } }
      console.log('      mutant "' + nom + '": ' + (mute === src ? 'NOT APPLIED' : !charge ? rouges[0] : rouges.length ? 'RED on ' + rouges.join(', ') : 'SURVIVED'));
      t('(M) ' + etiquette + ' — mutant killed by its own checks — ' + nom, mute !== src && charge && attendus.every((k) => rouges.includes(k)), 'red on: ' + (rouges || []).join(', '));
    }
  };
  await lot('liquidite-actions.js', verifsVenue, [
    ['the newer factory wins a tie', "return neuve < ancienne ? { venue: 'aero-new', raison: 'MOINS_CHER' }", "return neuve <= ancienne ? { venue: 'aero-new', raison: 'MOINS_CHER' }", ['choixEgaliteUsuelle']],
    ['the dearer venue is taken', "return neuve < ancienne ? { venue: 'aero-new', raison: 'MOINS_CHER' }", "return neuve > ancienne ? { venue: 'aero-new', raison: 'MOINS_CHER' }", ['choixMoinsCher', 'choixUsuelleMoinsChere']],
    ['a venue not measured is compared as if it were', "if (!lu(ancienne) || !lu(neuve)) return { venue: 'aero-old', raison: 'NON_COMPARE' };", '', ['choixNonCompare']],
    ['a round trip that returns more than it pays counts as free', "if (retour > m) return { bps: null, pourquoi: 'the round trip returns more than it pays: not a measure' };", '', ['allerRetourPlusQuePaye']],
    ['a quote that failed counts as 0 bps', "} catch (e) { return { bps: null, pourquoi: court(e) }; }\n}\n/**\n * Both venues", "} catch (e) { return { bps: 0, pourquoi: court(e) }; }\n}\n/**\n * Both venues", ['allerRetourJamaisZeroParDefaut']],
    ['the newer factory is quoted without its state override (the old pool\'s price)', "return allerRetourCL({ appelDevis: (to, data) => rpc('eth_call', [{ to, data }, 'latest', overrideQuoteur(code)]), action, montant, tickSpacing: tsNeuve, usdc });", "return allerRetourCL({ appelDevis: appel, action, montant, tickSpacing: tsNeuve, usdc });", ['lesDeuxVenues']],
    ['the one-way cost is measured instead of the round trip', 'return { bps: Number(((m - retour) * 1000000n) / m) / 100,', 'return { bps: Number(((m - achat) * 1000000n) / m) / 100,', ['allerRetourMesure', 'lesDeuxVenues']],
  ], 'venue');
  await lot('agent-bloc.js', (M) => ({ ...verifsCout(M), ...verifsGardeHold(M) }), [
    ['the cost cap is not held against the venue taken', "if (!(cap > 0) || c > cap) return 'its round trip at this amount costs '", "if (false) return 'its round trip at this amount costs '", ['auDessus', 'venueChoisieJugee', 'plafondIllisible']],
    ['a round trip not measured passes the cap', "if (typeof c !== 'number' || !Number.isFinite(c) || c < 0) return 'its round trip at this amount was not measured (no guess)';", '', ['nonMesureJamaisBonMarche']],
    ['an unknown venue passes the cap', "if (v.choisie !== 'aero-old' && v.choisie !== 'aero-new') return 'the plan names a venue the agent does not know';", '', ['venueInconnue']],
    ['the stop on the whole value no longer sells', "if (v && v.arret) sortie = 'stop'; }", "if (false) sortie = 'stop'; }", ['sortieCommenceeContinue']],
    ['a stop begun is forgotten when the value comes back', "let sortie = etat && etat.sortie === 'stop' ? 'stop' : null;", 'let sortie = null;', ['sortieCommenceeContinue']],
    ['the sell-loss does not sell (it only holds)', "if (pct <= -perteMax + 1e-9) return vendre(a, 'at ' + signe(pct) + ' (your sell-loss)', null);", '', ['venteAPerteA8PasA79', 'pasDeRachatApresVente', 'stopVendPuisArrete']],
    ['the sell-loss fires before its limit (at -7.9 %)', 'if (pct <= -perteMax + 1e-9) return vendre(', 'if (pct <= -perteMax + 0.11) return vendre(', ['venteAPerteA8PasA79']],
    ['the sell-loss misses a price exactly at its limit', 'if (pct <= -perteMax + 1e-9) return vendre(', 'if (pct < -perteMax - 1e-9) return vendre(', ['venteAPerteA8PasA79']],
    ['a sell-loss at or above the stop is accepted', '&& (!(stop > 0) || n < stop)) return { pct: n, refuse: false };', '&& (!(stop > 0) || n <= stop + 100)) return { pct: n, refuse: false };', ['venteAPerteSousLeStop']],
    ['the take-profit applies when the owner emptied it', "if (gain !== null && pct >= gain - 1e-9) return vendre(", 'if (pct >= gain - 1e-9) return vendre(', ['gainA9PasA89', 'gainOptionnelVideParDefaut']],
    ['the take-profit never sells', "if (gain !== null && pct >= gain - 1e-9) return vendre(", 'if (false) return vendre(', ['gainA9PasA89', 'gainVendPuisArrete']],
    ['the take-profit fires early (at +8.9 %)', "if (gain !== null && pct >= gain - 1e-9) return vendre(", 'if (gain !== null && pct >= gain - 0.11) return vendre(', ['gainA9PasA89']],
    ['no take-profit unless the owner typed one (the default is none)', "return caps && caps.gainPct === undefined ? GARDE.gainDefautPct : gainPctDe(caps && caps.gainPct);", 'return gainPctDe(caps && caps.gainPct);', ['gainA9PasA89', 'defautsProposes']],
    ['it buys again after a sale', 'if (finis.length) {\n    if (!tenus.length) return', 'if (false) {\n    if (!tenus.length) return', ['pasDeRachatApresVente', 'sortieCommenceeContinue']],
    ['a sale is not remembered (the stock is bought again)', "sortie, finis: [...new Set([...finis, a])], pourquoi: 'sold '", "sortie, finis, pourquoi: 'sold '", ['pasDeRachatApresVente', 'venteAPerteA8PasA79']],
    ['the per-trade limit is ignored', 'const montant = Math.floor(Math.min(x.m, Number(caps.parTrade) || 0, cash) * 100) / 100;', 'const montant = Math.floor(Math.min(x.m, cash) * 100) / 100;', ['acheteUneFoisDansLesLimites', 'phraseAchat']],
    ['the trades-a-day limit is ignored for its buys', "if (!mayTrade(jour, today, Number(caps.tradesParJour) || 0)) return { ordre: null, decision, sortie: null, pourquoi: 'your trades-per-day limit is reached: it buys the rest of '", "if (false) return { ordre: null, decision, sortie: null, pourquoi: 'your trades-per-day limit is reached: it buys the rest of '", ['unAchatParJour']],
    ['the 24 h volume limit is ignored', "if (!mayBuyVolume(jour, maintenant, montant, Number(caps.volume24h) || 0)) return { ordre: null, decision, sortie: null, pourquoi: 'your 24 h volume limit is reached: it buys the rest of '", "if (false) return { ordre: null, decision, sortie: null, pourquoi: 'your 24 h volume limit is reached: it buys the rest of '", ['volume24hTenu']],
    ['a target the Market cannot buy now is bought anyway', 'const x = manque.find((y) => stocks && stocks.has(y.a));', 'const x = manque[0];', ['cibleFermeeAttend']],
    ['the budget is not split in equal parts', 'const part = (cash + C.reduce((s, a) => s + paye(a), 0)) / C.length;', 'const part = (cash + C.reduce((s, a) => s + paye(a), 0));', ['blocCinqPartsEgales', 'cibleFermeeAttend']],
    ['a buy under $1 is signed', 'if (montant >= minUsdc) {\n      if (!mayBuyVolume(', 'if (montant > 0) {\n      if (!mayBuyVolume(', ['sousUnDollarRienASigner']],
    ['an agent saved before the choice becomes Buy and hold', "export function strategieDe(s) { return s && s.strategie === 'hold' ? 'hold' : 'active'; }", "export function strategieDe(s) { return s && s.strategie === 'active' ? 'active' : 'hold'; }", ['anciensRestentActifs']],
    ['the default of a new agent is Active', "export const STRATEGIE_DEFAUT = 'hold';", "export const STRATEGIE_DEFAUT = 'active';", ['nouveauxEnGarde']],
    ['more than 5 stocks are held', ".sort((x, y) => cout(x) - cout(y) || (x < y ? -1 : 1)).slice(0, n);", ".sort((x, y) => cout(x) - cout(y) || (x < y ? -1 : 1));", ['ciblesAutoMoinsCheresLiquides']],
    ['the dearest stocks are picked', ".sort((x, y) => cout(x) - cout(y) || (x < y ? -1 : 1)).slice(0, n);", ".sort((x, y) => cout(y) - cout(x) || (x < y ? -1 : 1)).slice(0, n);", ['ciblesAutoMoinsCheresLiquides']],
    ['a stock with no measured cost or a thin row is held', ".filter((a) => ADR_G.test(a) && cout(a) !== null && liq.get(a) >= LIQ_MIN_USD)", ".filter((a) => ADR_G.test(a))", ['ciblesAutoMoinsCheresLiquides']],
    ['the owner\'s own picks are ignored', "if (propres.length) return { cibles: propres.slice(0, n), source: 'owner' };", '', ['ciblesDuProprietaire']],
    ['several holdings are said in the long form (cut at 200 characters, its exits lost)', 'if (tenus.length > 1) {\n    const court', 'if (tenus.length > 99) {\n    const court', ['phraseCinqTientEn200']],
    ['an empty take-profit becomes one', "if (x === null || x === undefined || x === '') return null;\n  const n = Number(x);\n  return Number.isFinite(n) && n >= GARDE.gainMinPct", "const n = Number(x);\n  return Number.isFinite(n) && n >= 0", ['gainBornes']],
    ['a take-profit above 9.5 % is kept as typed', 'Math.min(n, GARDE.gainMaxPct) : null;', 'n : null;', ['gainBornes', 'gainA9PasA89']],
    ['a sell-loss above 9.5 % is accepted', '&& n <= GARDE.venteAPerteMaxPct &&', '&&', ['venteAPerteSousLeStop']],
  ], 'hold');
  /* the page's own refusPlan */
  const mutPage = [
    ['a plan with no decoded swap is let through', "if (!swaps.length) return 'the plan has no swap on a router the agent decodes';", '', ['routeurInconnuRefuse']],
    ['the venue stated is not held against the swap', "if (swaps.some((to) => to !== attendu)) return 'the swap is not on the venue the plan states';", '', ['venueDiteNeuveSwapTable', 'venueDiteTableSwapNeuve']],
    ['a venue the page does not know is accepted', "if (!attendu) return 'the plan names a venue the agent does not know';", 'if (!attendu) return null;', ['venueInconnue']],
    ['the newer router is no longer decoded', 'const neuf = to === ROUTEUR_AERO_NEUF;', 'const neuf = false;', ['neuveAutreDestinataire']],
  ];
  for (const [nom, de, vers, attendus] of mutPage) {
    const mute = srcRefus.replace(de, vers); let rouges = [];
    if (mute !== srcRefus) rouges = Object.entries(verifsGarde(faireRefus(mute))).filter(([, v]) => v !== true).map(([k]) => k);
    console.log('      mutant "' + nom + '": ' + (mute === srcRefus ? 'NOT APPLIED' : rouges.length ? 'RED on ' + rouges.join(', ') : 'SURVIVED'));
    t('(M) guard — mutant killed by its own checks — ' + nom, mute !== srcRefus && attendus.every((k) => rouges.includes(k)), 'red on: ' + rouges.join(', '));
  }
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
