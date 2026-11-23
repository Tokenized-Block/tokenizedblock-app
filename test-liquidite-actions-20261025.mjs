/* test-liquidite-actions-20261025.mjs — LES LIEUX D UNE ACTION, LEURS REGLES, LE CHOIX, LE PLAN SUR LE ROUTEUR NEUF ET LA VENTE COMPAREE.
 *
 * Hors reseau : chaines fictives en memoire. ⚠️ NE PROUVE PAS mainnet : la mesure (mesures/liquidite-actions-20261025.json) et le banc
 * fork (banc-liquidite-actions-fork-20261025.mjs, mesures/liquidite-actions-fork-20261025.json) le font.
 * Tient : (1) le quoter n est patche que s il a la forme lue ; (2) une pool non lue n est jamais un refus ; (3) le meilleur lieu QUI PASSE
 * gagne, a egalite la route d avant ; (4) le plan neuf refuse un devis qui ne vient pas de sa pool (override ignore) ; (5) sans verdict
 * 'aero-new' meilleur, le planificateur fait EXACTEMENT les memes lectures et rend EXACTEMENT le meme plan qu avant ; (6) la vente loin
 * sous la reference ne s ouvre pas toute seule dans le wallet. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { codeQuoteurNouvelle, overrideQuoteur, jugerPool, verdictVenue, meilleureVenue, choisirVenue, phraseVente, calldataEchangeNouvelle,
  planVenueNeuve, venteParVenues, coterVenueCL, verdictServi, ROUTEUR_AERO_NOUVEAU, FACTORY_AERO_NOUVELLE, REGLES, SEUIL_VENTE_LOIN_BPS,
  SELECTEUR_MULTICALL, SELECTEUR_SWEEP_AVEC_FRAIS, ESPACEMENTS_NOUVELLE } from './liquidite-actions.js';
import { FACTORY_AERODROME_CL, SELECTEURS } from './calldata-aerodrome.js';
import { QUOTEUR_AERODROME_CL } from './rolls-en-action.js';
import { FEE_WALLET, USDC_BASE } from './frais-creation.js';
import { planRail } from './rails-api.js';
import { selecteur } from './keccak.js';

let n = 0;
const cas = async (t, f) => { n += 1; try { await f(); } catch (e) { console.error('✗ ' + t); throw e; } };
const bas = (x) => String(x).toLowerCase();
const U = bas(USDC_BASE), A = '0xb200000000000000000000fc737aea6196ab5a4c'; /* AVGOc, copiee de la mesure */
const COMPTE = '0x1000000000000000000000000000000000000c0c';
const POOL = '0x086a1447d0851f0aea9d09d6c547fec8e97be413';
const w = (x) => '0x' + BigInt(x).toString(16).padStart(64, '0');
const vieille = bas(FACTORY_AERODROME_CL).slice(2), neuve = FACTORY_AERO_NOUVELLE.slice(2);
const CODE_Q = '0x' + '60'.repeat(600) + vieille + '5b'.repeat(40) + vieille + '5b'.repeat(40) + vieille + '00'.repeat(40);

await cas('le quoter est patche seulement avec ses 3 occurrences exactes', () => {
  const p = codeQuoteurNouvelle(CODE_Q);
  assert.ok(p && p.split(neuve).length - 1 === 3 && !p.includes(vieille));
  assert.equal(codeQuoteurNouvelle(CODE_Q.replace(vieille, '11'.repeat(20))), null, '2 occurrences = un autre code');
  assert.equal(codeQuoteurNouvelle(p), null, 'deja patche');
  assert.equal(codeQuoteurNouvelle('0x'), null);
  assert.deepEqual(Object.keys(overrideQuoteur(p)), [QUOTEUR_AERODROME_CL]);
});

/* 2026-10-25 (revue de 3d81e06) : la profondeur est `usdcUtilisable` (vente de 10 000 USDC cotee), plus le solde — voir test-liquidite-correctifs */
const pool = (x) => ({ pool: POOL, tickSpacing: 10, usdcPool: 102_802_141_692n, usdcUtilisable: 9_990_000_000n, achat: 3_096_137n, ecartBps: 5, perteBps: 10, venteMemeEtat: 9_989_593n, ...x });
await cas('les trois regles, et un chiffre absent ne passe jamais', () => {
  assert.deepEqual(jugerPool(pool()), { passe: true, code: null });
  assert.equal(jugerPool(pool({ ecartBps: 101 })).code, 'ECART');
  assert.equal(jugerPool(pool({ ecartBps: 100 })).passe, true, '1 % pile passe');
  assert.equal(jugerPool(pool({ perteBps: 201 })).code, 'ALLER_RETOUR');
  assert.equal(jugerPool(pool({ usdcUtilisable: 9_799_999_999n })).code, 'LIQUIDITE_SOUS_SEUIL');
  assert.equal(jugerPool(pool({ usdcUtilisable: 9_800_000_000n })).passe, true, '10 000 USDC moins 2 % pile passe');
  assert.equal(REGLES.usdcMin, 10_000_000_000n);
  assert.equal(jugerPool(pool({ usdcUtilisable: null })).code, 'PROFONDEUR_NON_MESUREE', 'profondeur non cotee = jamais la regle de profondeur');
  assert.equal(jugerPool(pool({ ecartBps: NaN })).code, 'ECART');
  assert.equal(jugerPool(pool({ erreur: 'x' })).code, 'NON_MESURE');
});

await cas('une pool NON LUE interdit le refus (AVGOc, 2026-10-25)', () => {
  const v = verdictVenue({ etat: 'OK', venue: 'aero-new', pools: [pool({ erreur: 'state not read' }), pool({ pool: '0x' + '1'.repeat(40), usdcUtilisable: 2_802_000_000n })] });
  assert.equal(v.etat, 'NON_MESURE'); assert.equal(v.passe, false);
  const ok = verdictVenue({ etat: 'OK', venue: 'aero-new', pools: [pool({ erreur: 'x' }), pool({ pool: '0x' + '2'.repeat(40) })] });
  assert.equal(ok.passe, true, 'une pool qui passe reste prise meme si une autre n est pas lue');
  const deux = verdictVenue({ etat: 'OK', venue: 'aero-new', pools: [pool({ achat: 3_000_000n }), pool({ pool: '0x' + '3'.repeat(40), achat: 3_100_000n })] });
  assert.equal(deux.pool, '0x' + '3'.repeat(40), 'la plus grande sortie a 10 USDC');
  assert.equal(verdictVenue({ etat: 'OK', venue: 'aero-new', pools: [] }).code, 'SANS_POOL');
});

await cas('le meilleur lieu QUI PASSE gagne ; a egalite la route d avant', () => {
  const o = { venue: 'aero-old', passe: true, achat: 100n }, nw = { venue: 'aero-new', passe: true, achat: 100n };
  assert.equal(meilleureVenue([nw, o]).venue, 'aero-old');
  assert.equal(meilleureVenue([o, { ...nw, achat: 101n }]).venue, 'aero-new');
  assert.equal(meilleureVenue([{ ...o, passe: false, achat: 999n }, nw]).venue, 'aero-new');
  assert.equal(meilleureVenue([{ ...o, passe: false }, { ...nw, passe: false }]), null);
  assert.equal(choisirVenue({ route: { achetable: false }, neuve: { passe: true, achat: '5' } }), 'aero-new');
  assert.equal(choisirVenue({ route: { achetable: true, achat: '5' }, neuve: { passe: true, achat: '5' } }), 'aero-old');
  assert.equal(choisirVenue({ route: { achetable: true, achat: '5' }, neuve: { passe: true, achat: '6' } }), 'aero-new');
  assert.equal(choisirVenue({ route: { achetable: true }, neuve: { passe: true, achat: '6' } }), 'aero-old', 'notre achat non lu : la route d avant');
  assert.equal(choisirVenue({ route: { achetable: false }, neuve: { passe: false, achat: '6' } }), null);
  assert.equal(choisirVenue({ route: null, neuve: null }), null);
});

await cas('la phrase de vente : meilleur lieu, reference, et l alerte « loin »', () => {
  const p = phraseVente({ ventes: [{ venue: 'aero-old', prixUsd: 3.77 }, { venue: 'aero-new', prixUsd: 147.87 }, { venue: 'uniswap-v4', prixUsd: 143.81 }],
    reference: { prixUsd: 148.08, source: 'best-buy' } });
  assert.equal(p.meilleure.venue, 'aero-new'); assert.equal(p.loin, false);
  assert.equal(p.texte, 'Best sell: Aerodrome (newer pool factory), about $147.87 per token. Best buy price anywhere $148.08 (-0.14 %).');
  const loin = phraseVente({ ventes: [{ venue: 'aero-new', prixUsd: 190.95 }], reference: { prixUsd: 220.27, source: 'chainlink' } });
  assert.equal(loin.loin, true);
  assert.match(loin.texte, /Chainlink reference \$220\.27 \(-13\.31 %\)\. ⚠ Every venue pays at least 13\.3 % below it\./);
  assert.equal(phraseVente({ ventes: [{ venue: 'aero-new', prixUsd: 100 }], reference: { prixUsd: 100 / (1 - SEUIL_VENTE_LOIN_BPS / 10000), source: 'chainlink' } }).loin, false, '3 % pile : pas loin');
  assert.equal(phraseVente({ ventes: [] }).texte, 'No venue quotes a sale of this stock right now.');
  assert.match(phraseVente({ ventes: [{ venue: 'uniswap-v4', prixUsd: 2 }] }).texte, /No reference price to compare with\.$/);
});

await cas('les octets du routeur neuf : multicall(exactInputSingle -> routeur, sweepTokenWithFee -> compte)', () => {
  const c = calldataEchangeNouvelle({ tokenIn: U, tokenOut: A, tickSpacing: 10, recipient: COMPTE, amountIn: 10_000_000n, amountOutMinimum: 3_000_000n,
    deadline: 1_000_600, maintenant: 1_000_000, beneficiaireFrais: FEE_WALLET });
  assert.equal(c.etat, 'PRET'); assert.equal(c.to, ROUTEUR_AERO_NOUVEAU);
  assert.ok(c.data.startsWith(SELECTEUR_MULTICALL));
  assert.equal(SELECTEUR_MULTICALL, selecteur('multicall(bytes[])'));
  assert.equal(SELECTEUR_SWEEP_AVEC_FRAIS, selecteur('sweepTokenWithFee(address,uint256,address,uint256,address)'));
  const d = c.data.slice(10);
  assert.equal(BigInt('0x' + d.slice(64, 128)), 2n);
  const swap = d.slice(64 * 5, 64 * 5 + 8);
  assert.equal('0x' + swap, SELECTEURS.exactInputSingle);
  assert.ok(c.data.includes(ROUTEUR_AERO_NOUVEAU.slice(2)), 'le swap rend au routeur, qui balaie');
  assert.ok(c.data.includes(SELECTEUR_SWEEP_AVEC_FRAIS.slice(2) + A.slice(2).padStart(64, '0') + (2_997_000n).toString(16).padStart(64, '0') + COMPTE.slice(2).padStart(64, '0')));
  assert.equal(c.minUtilisateur, '2997000');
  assert.equal(calldataEchangeNouvelle({ tokenIn: U, tokenOut: A, tickSpacing: 10, recipient: ROUTEUR_AERO_NOUVEAU, amountIn: 1n, amountOutMinimum: 1n, deadline: 2, beneficiaireFrais: FEE_WALLET }).etat, 'REFUSE');
  assert.equal(calldataEchangeNouvelle({ tokenIn: U, tokenOut: A, tickSpacing: 10, recipient: COMPTE, amountIn: 1n, amountOutMinimum: 1n, deadline: 2 }).etat, 'REFUSE', 'pas de beneficiaire par defaut');
});

/* une chaine fictive pour le plan : sqrtP = 2^96 (prix moyen 1:1 brut), devis = 99,9 % du moyen */
const Q96 = 1n << 96n;
function chaine({ devis = (m) => (m * 999n) / 1000n, ignoreOverride = false, allowance = 0n, solde = 10n ** 12n, simuleRevert = false, slot0Ko = false,
  /* 2026-11-23: what the quoter answers WITHOUT the override (the old factory's pool); the default is the one of before */
  devisAncien = (m) => (m * 12n) / 10n } = {}) {
  const log = [];
  const rpc = async (methode, params) => {
    log.push(methode + ':' + (params[0] && params[0].to ? bas(params[0].to) + ':' + String(params[0].data || '').slice(0, 10) : ''));
    if (methode === 'eth_getCode') return CODE_Q;
    if (methode !== 'eth_call') throw new Error('unexpected ' + methode);
    const { to, data, from } = params[0];
    if (bas(to) === QUOTEUR_AERODROME_CL) {
      const m = BigInt('0x' + data.slice(10 + 128, 10 + 192));
      const avecOv = !!(params[2] && params[2][QUOTEUR_AERODROME_CL]);
      return w(avecOv && !ignoreOverride ? devis(m) : devisAncien(m)); /* sans override : la pool de l ANCIENNE factory, autre prix */
    }
    if (bas(to) === POOL && data === selecteur('slot0()')) { if (slot0Ko) throw new Error('timeout'); return w(Q96) + '0'.repeat(64 * 6); }
    /* 2026-11-19 : the plan-time depth gate (porteAchatNeuve) re-reads the pool through the newer factory: the pool at tick spacing 10, live */
    if (bas(to) === FACTORY_AERO_NOUVELLE && data.startsWith(selecteur('getPool(address,address,int24)'))) return w(/0{63}a$/.test(data) ? BigInt(POOL) : 0n);
    if (bas(to) === POOL && data === selecteur('liquidity()')) return w(10n ** 18n);
    if (data.startsWith(selecteur('balanceOf(address)'))) return w(solde);
    if (data.startsWith(selecteur('allowance(address,address)'))) return w(allowance);
    if (data === selecteur('decimals()')) return w(8);
    if (from && bas(to) === ROUTEUR_AERO_NOUVEAU) { if (simuleRevert) throw new Error('execution reverted: Too little received'); return '0x'; }
    throw new Error('execution reverted');
  };
  return { rpc, log };
}
const VERDICT = { venue: 'aero-new', passe: true, pool: POOL, tickSpacing: 10, achat: '3096137' };
const plan = (c, x = {}) => planVenueNeuve({ rpc: c.rpc, sens: 'ACHAT', action: A, montant: 10_000_000n, compte: COMPTE, verdict: VERDICT, beneficiaireFrais: FEE_WALLET, maintenant: 1_000_000_000, ...x });

await cas('le plan neuf : approbation EXACTE d abord, puis le swap SIMULE depuis le compte', async () => {
  const a = await plan(chaine());
  assert.equal(a.etat, 'APPROBATIONS'); assert.equal(a.etapes.length, 1);
  assert.equal(a.etapes[0].to, U);
  assert.ok(a.etapes[0].data.endsWith(ROUTEUR_AERO_NOUVEAU.slice(2).padStart(64, '0') + (10_000_000n).toString(16).padStart(64, '0')));
  assert.equal(a.resume.quote, '9990000'); assert.equal(a.resume.impactBps, '10');
  const c = chaine({ allowance: 10_000_000n });
  const p = await plan(c);
  assert.equal(p.etat, 'PRET'); assert.equal(p.tx.to, ROUTEUR_AERO_NOUVEAU);
  assert.equal(p.resume.recoitAuMoins, String((((9_990_000n * 9900n) / 10000n) * 9990n) / 10000n));
  assert.ok(c.log.some((l) => l.startsWith('eth_call:' + ROUTEUR_AERO_NOUVEAU)), 'la transaction exacte est simulee');
  assert.equal((await plan(chaine({ allowance: 10_000_000n, simuleRevert: true }))).etat, 'REFUSE');
  assert.equal((await plan(chaine({ solde: 1n }))).etat, 'REFUSE');
  const v = await planVenueNeuve({ rpc: chaine({ allowance: 10n ** 12n }).rpc, sens: 'VENTE', action: A, montant: 2_000_000n, compte: COMPTE, verdict: VERDICT, beneficiaireFrais: FEE_WALLET, maintenant: 1_000_000_000 });
  assert.equal(v.etat, 'PRET'); assert.equal(v.resume.payeDevise, A); assert.equal(v.resume.recoitDevise, U);
});

await cas('un devis qui ne vient pas de SA pool (override ignore) est REFUSE ; un prix non lu = NON_MESURE', async () => {
  const r = await plan(chaine({ ignoreOverride: true, allowance: 10n ** 12n }));
  assert.equal(r.etat, 'REFUSE'); assert.match(r.pourquoi, /does not come from this pool/);
  assert.equal((await plan(chaine({ slot0Ko: true }))).etat, 'NON_MESURE');
  assert.equal((await plan(chaine({ devis: (m) => m / 3n }))).etat, 'REFUSE', 'plus de 50 % sous le prix de la pool');
  assert.equal((await plan(chaine(), { verdict: null })).etat, 'NON_MESURE');
});

await cas('la vente comparee par lieu, au meme montant', async () => {
  const c = chaine();
  const route = { achetable: false, pool: '0x' + '4'.repeat(40), tickSpacing: 10, venues: { 'aero-new': VERDICT } };
  const v = await venteParVenues({ rpc: c.rpc, action: A, montant: 100_000_000n, route, refUsd: 330 });
  assert.equal(v.etat, 'OK');
  assert.deepEqual(v.ventes.map((x) => x.venue), ['aero-old', 'aero-new']);
  assert.equal(v.meilleure, 'aero-old', 'la fausse chaine cote l ancienne plus haut : le meilleur est dit tel quel');
  assert.equal(v.reference.source, 'chainlink');
  const sans = await venteParVenues({ rpc: c.rpc, action: A, montant: 100_000_000n, route });
  assert.equal(sans.reference.source, 'best-buy');
  assert.ok(Math.abs(sans.reference.prixUsd - 10 / (3_096_137 / 1e8)) < 1e-6, 'le repli vient du seul lieu qui passe (aero-new) ; notre route refuse');
});

/* (5) LA ROUTE D AVANT, OCTET POUR OCTET : sans verdict 'aero-new' meilleur, les memes lectures et le meme plan */
const fausseChaine = () => {
  const log = [];
  return { log, rpc: async (m, p) => { log.push(m + JSON.stringify(p)); if (m === 'eth_call' && p[0] && p[0].data === selecteur('decimals()')) return w(8); throw new Error('execution reverted'); } };
};
for (const [de, vers] of [[U, A], [A, U]]) {
  await cas('route d avant inchangee ' + (de === U ? 'USDC>action' : 'action>USDC'), async () => {
    const q = { de, vers, montant: '10000000', compte: COMPTE };
    const x = fausseChaine(), y = fausseChaine(), z = fausseChaine();
    const sans = await planRail(q, { rpc: x.rpc, chaine: 8453 });
    const avecVieille = await planRail(q, { rpc: y.rpc, chaine: 8453, venueAction: () => ({ achetable: true, meilleure: 'aero-old', venues: { 'aero-new': VERDICT } }) });
    const neufNonPasse = await planRail(q, { rpc: z.rpc, chaine: 8453, venueAction: () => ({ achetable: false, meilleure: 'aero-new', venues: { 'aero-new': { ...VERDICT, passe: false } } }) });
    /* 2026-10-25 (revue, defaut 1) : la VENTE ne suit plus `meilleure` (verdict d achat) — 'aero-new' qui passe est compare a la vente
     *   (test-liquidite-correctifs-20261025.mjs). L invariant « memes lectures, meme plan » tient pour l achat, et pour la vente quand
     *   'aero-new' ne passe pas (neufNonPasse, ci-dessous). */
    if (de === U) { assert.deepEqual(avecVieille, sans); assert.deepEqual(y.log, x.log); }
    assert.deepEqual(neufNonPasse, sans); assert.deepEqual(z.log, x.log);
    const neuf = await planRail(q, { rpc: chaine({ allowance: 10n ** 12n }).rpc, chaine: 8453, venueAction: () => ({ achetable: false, meilleure: 'aero-new', venues: { 'aero-new': VERDICT } }) });
    assert.equal(neuf.via, 'planVenueNeuve'); assert.equal(neuf.venue, 'aero-new'); assert.equal(neuf.etat, 'PRET');
    assert.equal(neuf.aSigner[0].to, ROUTEUR_AERO_NOUVEAU);
  });
}

/* ══ 2026-11-22 — THE AGENT'S PLAN FOLLOWS THE MARKET'S VENUE (owner: "export the agents' liquidity to many more tokenized stocks").
 *   planVenueNeuve takes the plan's interface fee (0n = a bare exactInputSingle paid to the account); planRail routes a request that
 *   carries mouche AND agent through the newer factory when the usual route does not pass — and ONLY then. The fly's request (mouche
 *   alone) is compared, plan and reads, to what it got before. Then MUTANTS of rails-api.js, each shown red by these same checks. ══ */
const { POOLS_ACTIONS_AERODROME } = await import('./pools-actions-aerodrome.js');
const TABLE = bas([...POOLS_ACTIONS_AERODROME.keys()][0]); /* a stock of the pool table (A, AVGOc, is not one) */
const NEUVE_SEULE = () => ({ achetable: false, meilleure: 'aero-new', venues: { 'aero-new': VERDICT } });
const LES_DEUX = () => ({ achetable: true, meilleure: 'aero-new', achat: '1', venues: { 'aero-new': VERDICT } });
const verifsAgent = async (planRailX) => {
  const c = () => chaine({ allowance: 10n ** 12n });
  const q = (vers, x = {}) => ({ de: U, vers, montant: '10000000', compte: COMPTE, ...x });
  const nu = (p) => !!(p && p.etat === 'PRET' && p.via === 'planVenueNeuve' && p.aSigner.length === 1 && bas(p.aSigner[0].to) === ROUTEUR_AERO_NOUVEAU && p.aSigner[0].data.startsWith(SELECTEURS.exactInputSingle)
    && !p.aSigner[0].data.includes(bas(FEE_WALLET).slice(2)) && String(p.resume.fraisBps) === '0' && p.sansFraisInterface === true && p.resume.recoitAuMoins === String((9_990_000n * 9900n) / 10000n));
  const avecFrais = (p) => !!(p && p.etat === 'PRET' && p.via === 'planVenueNeuve' && p.aSigner[0].data.startsWith(SELECTEUR_MULTICALL) && p.aSigner[0].data.includes(bas(FEE_WALLET).slice(2)) && String(p.resume.fraisBps) === '10');
  /* outside the table */
  const agentHors = await planRailX(q(A, { mouche: true, agent: true }), { rpc: c().rpc, chaine: 8453, venueAction: NEUVE_SEULE });
  const x1 = c(), x2 = c();
  const moucheHors = await planRailX(q(A, { mouche: true }), { rpc: x1.rpc, chaine: 8453, venueAction: NEUVE_SEULE });
  const nuHors = await planRailX(q(A), { rpc: x2.rpc, chaine: 8453, venueAction: NEUVE_SEULE });
  const agentSansMouche = await planRailX(q(A, { agent: true }), { rpc: c().rpc, chaine: 8453, venueAction: NEUVE_SEULE });
  /* a stock of the table */
  const agentTable = await planRailX(q(TABLE, { mouche: true, agent: true }), { rpc: c().rpc, chaine: 8453, venueAction: NEUVE_SEULE });
  const y1 = c(), y2 = c(), y3 = c();
  const moucheTable = await planRailX(q(TABLE, { mouche: true }), { rpc: y1.rpc, chaine: 8453, venueAction: NEUVE_SEULE });
  const moucheTableSansVerdict = await planRailX(q(TABLE, { mouche: true }), { rpc: y2.rpc, chaine: 8453 });
  const agentTableLesDeux = await planRailX(q(TABLE, { mouche: true, agent: true }), { rpc: y3.rpc, chaine: 8453, venueAction: LES_DEUX });
  /* ── 2026-11-23: BOTH venues pass — the agent's buy takes the one whose round trip is the lowest AT ITS AMOUNT. The fake chain's newer
   *   pool quotes 99.9 % each way (round trip 19.99 bps); the table pool's quote is set by `devisAncien`. ── */
  const cher = { allowance: 10n ** 12n, devisAncien: (m) => (m * 997n) / 1000n };      /* table: 59.91 bps -> the newer factory is cheaper */
  const pasCher = { allowance: 10n ** 12n, devisAncien: (m) => (m * 9995n) / 10000n }; /* table:  9.99 bps -> the table stays */
  const egal = { allowance: 10n ** 12n, devisAncien: (m) => (m * 999n) / 1000n };      /* the same 19.99 bps -> the table stays */
  const agent2 = (o, dv = LES_DEUX) => planRailX(q(TABLE, { mouche: true, agent: true }), { rpc: chaine(o).rpc, chaine: 8453, venueAction: dv });
  const neuveMoinsChere = await agent2(cher), usuelleMoinsChere = await agent2(pasCher), egalite = await agent2(egal);
  /* the newer pool is cheaper but FAILS its depth gate right now (selling $10,000 worth returns half): the table, as before */
  const porteRefusee = await agent2({ ...cher, devis: (m) => (m >= 10n ** 9n ? m / 2n : (m * 999n) / 1000n) });
  /* the newer pool is cheaper, its gate passes, but its exact swap reverts in simulation: the table, never a refusal */
  const nonPlanifiee = await agent2({ ...cher, simuleRevert: true });
  /* the newer factory's verdict does NOT pass: no comparison at all (the plan carries no measure) */
  const neuveNePassePas = await agent2(cher, () => ({ achetable: true, meilleure: 'aero-old', achat: '1', venues: { 'aero-new': { ...VERDICT, passe: false } } }));
  /* the fly on the same chain and verdict: the table pool, and not one read more than without any verdict */
  const z1 = chaine(cher), z2 = chaine(cher);
  const moucheLesDeux = await planRailX(q(TABLE, { mouche: true }), { rpc: z1.rpc, chaine: 8453, venueAction: LES_DEUX });
  const moucheSansVerdict2 = await planRailX(q(TABLE, { mouche: true }), { rpc: z2.rpc, chaine: 8453 });
  const sansVenue = (p) => { const x = { ...p }; delete x.agentVenue; return JSON.stringify(x); };
  const surLaTable = (p, raison) => !!p && p.via === 'planAerodromeSegment' && !!p.agentVenue && p.agentVenue.choisie === 'aero-old' && p.agentVenue.raison === raison && p.sansFraisInterface === true;
  /* a sale: the newer factory when it is the chosen sale venue, without the fee */
  const venteAgent = await planRailX({ de: TABLE, vers: U, montant: '2000000', compte: COMPTE, mouche: true, agent: true }, { rpc: c().rpc, chaine: 8453, venueAction: NEUVE_SEULE });
  const venteMouche = await planRailX({ de: TABLE, vers: U, montant: '2000000', compte: COMPTE, mouche: true }, { rpc: c().rpc, chaine: 8453, venueAction: NEUVE_SEULE });
  return {
    agentHorsTableSansFrais: nu(agentHors),
    agentTableQuiEchoueSansFrais: nu(agentTable),
    /* the fly, outside the table: exactly the plan and the reads of a request with no flag (the 0.10 % rail, as before) */
    moucheHorsTableInchangee: avecFrais(moucheHors) && JSON.stringify(moucheHors) === JSON.stringify(nuHors) && JSON.stringify(x1.log) === JSON.stringify(x2.log),
    /* the fly, on a table stock: the table pool, the same plan and the same reads with or without a newer-factory verdict */
    moucheTableInchangee: moucheTable.via === 'planAerodromeSegment' && JSON.stringify(moucheTable) === JSON.stringify(moucheTableSansVerdict) && JSON.stringify(y1.log) === JSON.stringify(y2.log),
    /* 2026-11-23 — both venues pass. Not compared (the table quote of the default fake chain returns more than it pays: not a measure):
     *   the table pool, the fly's own plan plus what was measured */
    agentTableNonCompareResteSurLaTable: surLaTable(agentTableLesDeux, 'NON_COMPARE') && sansVenue(agentTableLesDeux) === JSON.stringify(moucheTable)
      && agentTableLesDeux.agentVenue.allerRetourBps['aero-old'] === null && agentTableLesDeux.agentVenue.allerRetourBps['aero-new'] === 19.99,
    /* the newer factory strictly cheaper at this amount: ONE bare exactInputSingle on its router, no fee, and the plan says what it measured */
    agentTableNeuveMoinsChere: nu(neuveMoinsChere) && JSON.stringify(neuveMoinsChere.agentVenue) === JSON.stringify({ montant: '10000000', allerRetourBps: { 'aero-old': 59.91, 'aero-new': 19.99 }, choisie: 'aero-new', raison: 'MOINS_CHER' }),
    /* the table cheaper, or as cheap: the table pool (the fly's plan), and the plan says so */
    agentTableUsuelleMoinsChere: surLaTable(usuelleMoinsChere, 'USUELLE_PAS_PLUS_CHERE') && usuelleMoinsChere.agentVenue.allerRetourBps['aero-old'] === 9.99 && usuelleMoinsChere.agentVenue.allerRetourBps['aero-new'] === 19.99,
    agentTableEgaliteResteSurLaTable: surLaTable(egalite, 'USUELLE_PAS_PLUS_CHERE') && egalite.agentVenue.allerRetourBps['aero-old'] === 19.99,
    /* cheaper but its depth gate fails now, or its swap does not simulate: the table pool, never a refusal of the buy */
    agentTableNeuveRefuseeMaintenant: surLaTable(porteRefusee, 'NEUVE_REFUSEE_MAINTENANT'),
    agentTableNeuveNonPlanifiee: surLaTable(nonPlanifiee, 'NEUVE_NON_PLANIFIEE'),
    /* a newer-factory verdict that does not pass is never compared: the fly's plan, nothing added */
    agentTableNeuveNePassePasJamaisComparee: neuveNePassePas.via === 'planAerodromeSegment' && neuveNePassePas.agentVenue === undefined,
    /* the fly never compares: same plan, same reads, with or without the verdict */
    moucheLesDeuxInchangee: moucheLesDeux.via === 'planAerodromeSegment' && moucheLesDeux.agentVenue === undefined && JSON.stringify(moucheLesDeux) === JSON.stringify(moucheSansVerdict2) && JSON.stringify(z1.log) === JSON.stringify(z2.log),
    agentSansMoucheNObtientRien: avecFrais(agentSansMouche),
    venteAgentSansFrais: venteAgent.via === 'planVenueNeuve' && venteAgent.etat === 'PRET' && String(venteAgent.resume.fraisBps) === '0' && venteAgent.aSigner[0].data.startsWith(SELECTEURS.exactInputSingle) && !venteAgent.aSigner[0].data.includes(bas(FEE_WALLET).slice(2)),
    venteMoucheSurLaTable: venteMouche.via === 'planAerodromeSegment',
  };
};
await cas('planVenueNeuve : le frais du plan (0 = un exactInputSingle nu vers le compte ; defaut 10 bps inchange)', async () => {
  const p0 = await plan(chaine({ allowance: 10_000_000n }), { fraisBps: 0n }), p10 = await plan(chaine({ allowance: 10_000_000n }));
  assert.equal(p0.etat, 'PRET'); assert.equal(p0.resume.fraisBps, '0'); assert.ok(p0.tx.data.startsWith(SELECTEURS.exactInputSingle)); assert.ok(!p0.tx.data.includes(bas(FEE_WALLET).slice(2)));
  assert.equal(p0.resume.recoitAuMoins, String((9_990_000n * 9900n) / 10000n), 'no fee cut in the minimum');
  assert.ok(p0.tx.data.includes(COMPTE.slice(2).padStart(64, '0')), 'paid to the account itself');
  assert.equal(p10.resume.fraisBps, '10'); assert.ok(p10.tx.data.startsWith(SELECTEUR_MULTICALL)); assert.ok(p10.tx.data.includes(bas(FEE_WALLET).slice(2)));
  assert.equal((await plan(chaine(), { fraisBps: 0n })).resume.fraisBps, '0', 'the approval round says the same fee');
  assert.equal((await plan(chaine(), { fraisBps: -1n })).etat, 'REFUSE'); assert.equal((await plan(chaine(), { fraisBps: 'x' })).etat, 'REFUSE');
});
await cas('planRail : l agent (mouche + agent) suit le lieu du Market ; la mouche (mouche seule) est inchangee', async () => {
  const v = await verifsAgent(planRail);
  for (const [k, ok] of Object.entries(v)) assert.equal(ok, true, 'agent plan — ' + k + ' : ' + JSON.stringify(v));
  /* mutants of rails-api.js: a temp copy with its imports made absolute (never "killed" by a missing module), run through the same checks */
  const { writeFileSync, mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const { pathToFileURL } = await import('node:url');
  const ici = new URL('./', import.meta.url);
  const src = readFileSync(new URL('./rails-api.js', ici), 'utf8').replace(/\r\n/g, '\n').replace(/(from\s+|import\()'\.\/([^']+)'/g, (_, a, f) => a + "'" + new URL('./' + f, ici).href + "'");
  const dir = mkdtempSync(join(tmpdir(), 'rails-mut-'));
  const mutants = [
    ['the agent leaves the table pool even when the usual route passes', 'return !!v && v.usuellePasse !== true;', 'return !!v;', ['agentTableNonCompareResteSurLaTable', 'agentTableUsuelleMoinsChere']],
    /* 2026-11-23 — the cheapest venue at the amount */
    ['the newer factory is taken without comparing', "if (ch.venue === 'aero-new') {", 'if (true) {', ['agentTableUsuelleMoinsChere', 'agentTableEgaliteResteSurLaTable', 'agentTableNonCompareResteSurLaTable']],
    ['the two venues are never compared (the behaviour of before)', 'if (np && np.usuellePasse === true) {', 'if (false) {', ['agentTableNeuveMoinsChere', 'agentTableUsuelleMoinsChere']],
    ['a newer-factory verdict that does not pass is compared too', "return v && v.passe === true && ADR.test(String(v.pool || '')) && Number.isInteger(Number(v.tickSpacing)) ? { v, usuellePasse: r.achetable === true } : null;",
      "return v && ADR.test(String(v.pool || '')) && Number.isInteger(Number(v.tickSpacing)) ? { v, usuellePasse: r.achetable === true } : null;", ['agentTableNeuveNePassePasJamaisComparee']],
    ['the depth gate of the cheaper venue is skipped', "const pn = porte.etat === 'OK' ? await planVenueNeuve(", 'const pn = true ? await planVenueNeuve(', ['agentTableNeuveRefuseeMaintenant']],
    ['a newer-factory plan that is refused is returned instead of the table', "if (pn && (pn.etat === 'PRET' || pn.etat === 'APPROBATIONS')) {", 'if (pn) {', ['agentTableNeuveNonPlanifiee']],
    ['the cheaper venue keeps the 0.10 % fee', 'verdict: np.v, beneficiaireFrais: FEE_WALLET, maintenant, fraisBps: 0n }) : null;', 'verdict: np.v, beneficiaireFrais: FEE_WALLET, maintenant }) : null;', ['agentTableNeuveMoinsChere']],
    ['the fly compares the venues too', 'if (agentNeuf && !neuveAgent && nd === \'USDC\' && nv === \'ACTION\' && POOLS_ACTIONS_AERODROME.has(vers)) {', 'if (q && q.mouche === true && !neuveAgent && nd === \'USDC\' && nv === \'ACTION\' && POOLS_ACTIONS_AERODROME.has(vers)) {', ['moucheLesDeuxInchangee']],
    ['the plan does not say what it measured', "...(holderAero ? { holderTblock: true } : {}), ...(agentVenue ? { agentVenue } : {}) });", '...(holderAero ? { holderTblock: true } : {}) });', ['agentTableUsuelleMoinsChere', 'agentTableNonCompareResteSurLaTable']],
    ['agent=1 works without mouche=1', 'const agentNeuf = !!(q && q.mouche === true && q.agent === true);', 'const agentNeuf = !!(q && q.agent === true);', ['agentSansMoucheNObtientRien']],
    ['the table shortcut wins over the newer factory (the old 11-stock behaviour)', 'if (actionAero && !neuveAgent && ((q && q.mouche === true) || holderAero)) {', 'if (actionAero && ((q && q.mouche === true) || holderAero)) {', ['agentTableQuiEchoueSansFrais', 'venteAgentSansFrais']],
    ['the agent\'s buy keeps the 0.10 % fee', "verdict: vNeuve.v, beneficiaireFrais: FEE_WALLET, maintenant, ...(agentNeuf ? { fraisBps: 0n } : {}) }),", 'verdict: vNeuve.v, beneficiaireFrais: FEE_WALLET, maintenant }),', ['agentHorsTableSansFrais', 'agentTableQuiEchoueSansFrais']],
    ['the agent\'s sale keeps the 0.10 % fee', "verdict: vc.verdict, beneficiaireFrais: FEE_WALLET, maintenant, ...(agentNeuf ? { fraisBps: 0n } : {}) }),", 'verdict: vc.verdict, beneficiaireFrais: FEE_WALLET, maintenant }),', ['venteAgentSansFrais']],
    ['the fly (mouche alone) is routed through the newer factory too', 'const agentNeuf = !!(q && q.mouche === true && q.agent === true);', 'const agentNeuf = !!(q && q.mouche === true);', ['moucheHorsTableInchangee', 'moucheTableInchangee']],
  ];
  let k = 0;
  for (const [nom, de, vers, attendus] of mutants) {
    const mute = src.replace(de, vers); assert.notEqual(mute, src, 'mutant not applied: ' + nom);
    const f = join(dir, 'm' + (k++) + '.mjs'); writeFileSync(f, mute);
    const M = await import(pathToFileURL(f).href); /* a mutant that does not load throws here: the case fails, it is not counted as killed */
    const r = await verifsAgent(M.planRail), rouges = Object.entries(r).filter(([, x]) => x !== true).map(([x]) => x);
    console.log('   mutant "' + nom + '": ' + (rouges.length ? 'RED on ' + rouges.join(', ') : 'SURVIVED'));
    assert.ok(attendus.every((x) => rouges.includes(x)), 'mutant not killed by its own checks — ' + nom + ' (red on: ' + rouges.join(', ') + ')');
  }
});

await cas('coterVenueCL : la cle de cache est celle de routeAction, une pool trouvee n est plus relue', async () => {
  const cache = new Map(); const appels = [];
  const appel = async (to, data) => { appels.push(bas(to) + data.slice(0, 10)); if (bas(to) === FACTORY_AERO_NOUVELLE) return /0{63}a$/.test(data) ? w(BigInt(POOL)) : w(0n); throw new Error('execution reverted'); };
  await coterVenueCL({ appel, venue: 'aero-new', adr: A, cachePools: cache, maintenant: 1 });
  assert.equal(cache.get(FACTORY_AERO_NOUVELLE + '|' + A + '|10').pool, POOL);
  assert.equal(cache.size, ESPACEMENTS_NOUVELLE.length);
  const avant = appels.filter((x) => x.startsWith(FACTORY_AERO_NOUVELLE)).length;
  await coterVenueCL({ appel, venue: 'aero-new', adr: A, cachePools: cache, maintenant: 2 });
  assert.equal(appels.filter((x) => x.startsWith(FACTORY_AERO_NOUVELLE)).length, avant, 'aucun getPool relu');
  assert.deepEqual(Object.keys(verdictServi({ venue: 'aero-new', passe: true, achat: 1n })).sort(), ['achat', 'cle', 'code', 'ecartBps', 'fee', 'hooks', 'passe', 'perteBps', 'pool', 'quote', 'tickSpacing', 'usdcPool', 'usdcUtilisable', 'venteMemeEtat', 'venue']); /* 2026-11-19: + fee, hooks, quote, cle (v4/v3 venues name their pool) */
});

await cas('le serveur, le Market et le panneau sont branches', () => {
  const srv = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal((srv.match(/reference: lireReferenceServeur, venueAction: venueActionServie, venueStable: venueStableServie \}/g) || []).length, 2, /* 2026-10-27 : + venueStable (stables-neuve.js) */ 'les deux appels du planificateur');
  /* 2026-10-25 : registre + strictement meilleur = venuesServies, la MEME fonction que la mesure (test-liquidite-correctifs, D4) */
  assert.match(srv, /if \(cN\.etat === 'OK'\) Object\.assign\(servi, venuesServies\(\{ route: servi, coteNeuve: cN, admise: estDeviseConnue\(p\.adr\) \}\)\);/);
  const app = readFileSync(new URL('./app.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(app, /if \(liqOk && l\.routeAction && l\.routeAction\.achetable === false && l\.routeAction\.meilleure === 'aero-new'\) \{\n\s+return avecPair\('<button type="button" class="bouton trAcheter" data-acheter-rail="'/);
  assert.match(app, /if \(assezLiquide && l\.routeAction && l\.routeAction\.achetable === false && l\.routeAction\.meilleure === 'aero-new'\) return 'rail';/);
  assert.match(app, /const venteLoin = !!\(p\.vente && p\.vente\.loin === true\);/);
  assert.match(app, /if \(direct && !franchissement && !venteLoin\) return signer\(\);/, 'une vente loin sous la reference n ouvre pas le wallet toute seule');
  assert.match(app, /venteLoin \? 'Sell anyway'/);
});

console.log('✓ test-liquidite-actions-20261025 : ' + n + ' cas');
console.log('   regles 1 % / 2 % / 10 000 USDC, pool non lue = NON_MESURE, meilleur lieu qui passe (egalite : route d avant),');
console.log('   plan neuf (approbation exacte, simulation, devis confronte a sa pool), route d avant identique (memes lectures, meme plan).');
console.log('   ⚠️ chaine fictive : mainnet = la mesure, l execution = le banc fork.');
