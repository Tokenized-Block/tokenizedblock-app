/* mcp-claim.js -- 2026-12-07: the claim page (claim.html, claim-vue.js) as one MCP tool, tblock_plan_claim {wallet}.
 *   READS everything the page reads for that wallet (claim-vue lireTout: the holders vaults V2 and V3, the monthly lock rewards, THE weekly
 *   lock rewards and the earlier ones, the price guarantees), on the CHAIN's clock, decides with the page's own rules (etatSemaine,
 *   planClaim*), and adds the weekly "count my week" (markPlayed) the lock box offers. Every call offered is simulated alone from the wallet
 *   (eth_call): each is independent, a claim of one week never waits for another. Nothing here holds a key, signs or sends.
 *   A node that does not answer is NOT a refusal: that item is said "not simulated", never ready and never refused.
 *   NE PROUVE PAS: a payment -- a claim simulated now can be refused later (the window closes, the lock is withdrawn, the budget is paid out). */
import * as CV from './claim-vue.js';
import * as LW from './lock-weekly-app.js';
import * as EP from './economie-pack.js';

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const mot = (h) => { try { return EP.word(h, 0); } catch (_) { return null; } };
/** a revert is the chain's answer; anything else (429, timeout, empty) is a node that did not answer */
const estRevert = (x) => Boolean(CV.texteRevert((x && x.data) || '') || CV.texteRevert((x && x.message) || '') || /revert/i.test(String((x && x.message) || x)));

/** at most `n` calls in flight: the reads run at once (lireTout parallele: 87 rounds in a row were 26 s live on 2026-12-07), but 64 at
 *  once on the server's node pool would draw 429s, read as "not read" */
export const EN_VOL_MAX = 12;
export function borner(rpc, n = EN_VOL_MAX) {
  let vol = 0; const file = [];
  const suivant = () => { if (vol < n && file.length) { vol++; file.shift()(); } };
  return (m, p) => new Promise((ok, ko) => {
    file.push(() => Promise.resolve().then(() => rpc(m, p)).then(ok, ko).finally(() => { vol--; suivant(); }));
    suivant();
  });
}

/** cfg = { rpc }; a = { wallet } */
export async function planClaims(cfg, a) {
  const rpc = borner(cfg.rpc), w = low(a && a.wallet);
  const non = (pourquoi, etat = 'REFUSE', x = {}) => ({ ok: false, etat, wallet: w, pourquoi, calls: [], ...x });
  if (!ADR.test(w)) return non('wallet must be a whole address');
  let now;
  try { const b = await rpc('eth_getBlockByNumber', ['latest', false]); now = Number(BigInt(b.timestamp)); } catch (_) { return non('the chain clock was not read', 'NON_MESURE'); }
  let L;
  try { L = await CV.lireTout(rpc, w, now, { parallele: true }); } catch (e) { return non('the claim state was not read (' + String((e && e.message) || e).slice(0, 80) + ')', 'NON_MESURE'); }

  const plans = [], states = [];
  let nonLu = 0;
  const etat = (st) => { if (st.cle === 'NON_LU') nonLu++; if (!['RECLAMEE', 'PAS_JOUE', 'RIEN'].includes(st.cle)) states.push(st.texte); return st; };
  /* the holders vaults: V3 (game play) then V2 (hearts), each week as the page decides it */
  for (const s of [...(L.v3 ? L.v3.semaines : []), ...L.v.semaines]) {
    if (etat(CV.etatSemaine(s, L)).cle !== 'A_RECLAMER') continue;
    const p = CV.planClaimSemaine(L, s.e, w, s.vault);
    if (p.ok) plans.push({ ...p, what: 'claim week ' + s.e + ' of the holders vault ' + s.vault + ': ' + CV.montant(p.attendu) });
  }
  /* the monthly lock rewards, then THE weekly lock rewards and the earlier ones: one claim each, the contract's claimable() */
  for (const m of L.r.mois) etat(CV.etatMois(m, L));
  const pm = CV.planClaimMois(L, w);
  if (pm.ok) plans.push({ ...pm, what: 'claim months ' + pm.mois.join(', ') + ' of the lock rewards: ' + CV.montant(pm.attendu.tblock) + ' + ' + CV.montant(pm.attendu.wtcoin, 'wtCOIN', 6) });
  for (const [H, RX] of [[L.h, CV.R2], [L.h2, CV.R2_V2]]) {
    if (!H || !RX) continue;
    if (!H.tokensOk) { nonLu++; continue; }
    const ph = CV.planClaimHebdo(L, w, RX);
    if (ph.ok) plans.push({ ...ph, what: 'claim weeks ' + ph.mois.join(', ') + ' of the weekly lock rewards ' + RX + ': ' + CV.montant(ph.attendu.tblock) + ' + ' + CV.montant(ph.attendu.wtcoin, 'wtCOIN', 6) });
  }
  /* the price guarantees: only weeks they photographed */
  for (const [g, GX] of [[L.g, CV.G], [L.g2, CV.G_V2]]) {
    if (!g || !GX || !g.ok) continue;
    for (const gs of g.semaines) {
      if (etat(CV.etatGarantie(gs, L)).cle !== 'A_RECLAMER') continue;
      const p = CV.planClaimGarantie(L, gs.e, w, GX);
      if (p.ok) plans.push({ ...p, what: 'claim the price guarantee of week ' + gs.e + ': ' + CV.montant(p.attendu) });
    }
  }
  /* THE weekly lock rewards: a week pays only holders MARKED as having played it; the mark is permissionless, the lock box offers it */
  const h = L.h;
  if (h && h.tokensOk && h.courant !== null && h.prochain !== null) {
    for (const k of LW.semainesMarquables({ courant: h.courant, prochainAFermer: h.prochain })) {
      const lit = async (v) => { try { return mot(await rpc('eth_call', [v, 'latest'])); } catch (_) { return null; } };
      const [poids, joue, marque] = await Promise.all([lit(LW.VIEW.weightOf(w, k)), lit(LW.VIEW.hasPlayed(w, k)), lit(LW.VIEW.marked(w, k))]);
      if (poids === null || joue === null || marque === null) { nonLu++; states.push('weekly lock rewards, week ' + k + ': not read'); continue; }
      const st = LW.etatSemaine({ poids, joue: joue !== 0n, marque: marque !== 0n });
      states.push('weekly lock rewards, week ' + k + ': ' + st.texte);
      if (st.action === 'mark') plans.push({ ok: true, type: 'marque', e: k, appel: LW.markPlayedCall(w, k), wallet: w, what: 'count week ' + k + ' of the weekly lock rewards for this wallet (markPlayed)' });
    }
  }

  /* each call simulated ALONE from the wallet */
  const prets = [], refuses = [], nonSimules = [];
  /* all at once (independent calls), then read in the plans' order */
  const reponses = await Promise.all(plans.map((p) => rpc('eth_call', [{ from: w, to: p.appel.to, data: p.appel.data, value: '0x0' }, 'latest'])
    .then((r) => ({ passe: true, r }), (x) => ({ passe: false, x }))));
  for (const [i, p] of plans.entries()) {
    const call = { to: p.appel.to, data: p.appel.data, value: '0x0', what: p.what };
    const { passe, r, x } = reponses[i];
    if (!passe) {
      if (estRevert(x)) refuses.push({ what: p.what, pourquoi: 'refused when simulated from this wallet: ' + (CV.texteRevert((x && x.data) || '') || CV.texteRevert((x && x.message) || '') || String((x && x.message) || x).slice(0, 120)) });
      else nonSimules.push({ ...call, pourquoi: 'the node did not answer the simulation' });
      continue;
    }
    let pays = null;
    try {
      if (p.type === 'semaine' || p.type === 'garantie') pays = { tblockRaw: String(EP.word(r, 0)) };
      if (p.type === 'mois' || p.type === 'hebdo') pays = { wtcoinRaw: String(EP.word(r, 0)), tblockRaw: String(EP.word(r, 1)) };
    } catch (_) { pays = null; }
    if (pays && Object.values(pays).every((v) => v === '0')) { refuses.push({ what: p.what, pourquoi: 'the simulation pays nothing' }); continue; }
    prets.push({ ...call, simulatedPays: pays });
  }
  const base = { wallet: w, chainTime: CV.minute(now), states: states.slice(0, 40), refused: refuses, notSimulated: nonSimules };
  if (prets.length) {
    return { ok: true, etat: 'PRET', simule: true, ...base, calls: prets,
      pourquoi: prets.length + ' call(s) simulated one by one from this wallet: each passes now and is independent (sign any, in any order)',
      note: 'A claim pays msg.sender only. Windows close: a week of a holders vault is claimable 14 days after its close. Nothing here is a promised rate.' };
  }
  if (nonSimules.length || (nonLu && !refuses.length)) return { ok: false, etat: 'NON_MESURE', ...base, calls: [], pourquoi: nonSimules.length ? 'a claim was found but the node did not answer its simulation' : 'part of the claim state was not read: nothing is said to be empty' };
  return { ok: false, etat: 'REFUSE', ...base, calls: [], pourquoi: refuses.length ? refuses[0].pourquoi : 'nothing to claim or count for this wallet now' };
}
