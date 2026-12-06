/* betvault-keeper.js -- the server's 24/7 BetVault keeper (D:\tmp\forge-betvault, NOT DEPLOYED). Env-gated: without BETVAULT_FACTORY
 *   (or with a malformed one) it is OFF and makes ZERO RPC calls. It reuses the prediction keeper's key, lock, gas bounds and daily budget
 *   rules (prediction-keeper.js BORNES_DEFAUT / budgetOk), and the page's auto-bet rule (prediction.js autoPick via betvault.js planBet).
 * What it ever sends (verifierEnvoiBetVault throws BEFORE the signature otherwise), value 0, chain 8453, gas/fee within the caps:
 *   - placeBet(id, side, amount) to a BetVault found in the factory's VaultCreated logs whose keeper() IS this key, exactly as planned;
 *   - claimFor(id, vault) to the game, for such a vault, when payoutOf(id, vault) > 0 (the game pays the vault, never this key).
 * It never moves a player's USDC anywhere else: the vault itself only lets the keeper bet within its caps (<= 100 USDC per UTC day).
 * Each send: the chain is re-read right before, simulated (eth_call + estimateGas from the keeper address), one send per round. */
import { adresseDe } from './signeur-secp256k1.js';
import { signerEip1559 } from './tx-eip1559.js';
import { TREND_LOOKBACK_S, SEL, read, decodeMarket, decodeAgent, MIN_STAKE } from './prediction.js';
import { BORNES_DEFAUT, budgetOk, marcheSurFerie } from './prediction-keeper.js';
import { BV_SEL, BV_TOPIC, bvData, bvRead, factoryFromEnv, decodeWord, decodeAddress, decodePrice, decodeVaultCreated, planBet } from './betvault.js';
import { lireInclusion } from './inclusion-tx.js';
import { simRefusee } from './simulation-lue.js';

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const msg = (e) => String((e && e.message) || e);
const w = (hex, i) => { const m = low(hex).replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };

/** throws BEFORE any signature unless tx is exactly the planned call: placeBet(prevu) to a known vault, or claimFor(id, known vault) to
 *  the game; value 0, the chain, gas and fee within the prediction keeper's caps */
export function verifierEnvoiBetVault(tx, { vaults, marche, chainId, bornes = BORNES_DEFAUT, prevu }) {
  const d = low(tx.data), to = low(tx.to);
  if (!prevu) throw new Error('betvault keeper: only a planned call is ever sent');
  if (d.startsWith(BV_SEL.placeBet)) {
    if (prevu.kind !== 'bet' || to !== low(prevu.vault) || !vaults.has(to)) throw new Error('betvault keeper: placeBet only to a known vault, as planned');
    if (d !== bvData.placeBet(prevu.id, prevu.side, prevu.amount)) throw new Error('betvault keeper: placeBet must be exactly (id, side, amount) as planned');
  } else if (d.startsWith(BV_SEL.claimFor)) {
    if (prevu.kind !== 'claim' || to !== low(marche) || !vaults.has(low(prevu.vault))) throw new Error('betvault keeper: claimFor only to the game, for a known vault');
    if (d !== bvData.claimFor(prevu.id, prevu.vault)) throw new Error('betvault keeper: claimFor must be exactly (id, vault) as planned');
  } else throw new Error('betvault keeper: only placeBet(uint256,uint8,uint256) or claimFor(uint256,address) is ever sent');
  if (BigInt(tx.value || 0) !== 0n) throw new Error('betvault keeper: value must be 0');
  if (BigInt(tx.chainId) !== BigInt(chainId)) throw new Error('betvault keeper: wrong chain');
  if (BigInt(tx.gas) > BigInt(bornes.gasMaxParTx)) throw new Error('betvault keeper: gas above the cap');
  if (BigInt(tx.maxFeePerGas) > BigInt(bornes.maxFeeWei)) throw new Error('betvault keeper: fee above the cap');
  return true;
}

export function creerKeeperBetVault({ factory = null, factoryBlock = null, cle = null, keeperAttendu = null, marche = null, chaine = 8453, rpc = null, rpcEnvoi = null,
  lireMarches = null, lireParis = async () => [], journal = () => {}, bornes: bIn = {}, maintenant = () => Date.now(), exclusif = (fn) => fn(), desactive = null,
  pasLogs = 9000, fenetresParTour = 10, simulationsParTour = 6, maxVaults = 200,
  gaz = null /* 2026-12-03 { check, spend } of spore-gas.js: a bet counts to its vault's owner (starter credit, then their own reserve); a claim is never held */,
  sansParis = false /* 2026-11-26: claim-only pass for a LEGACY game (never a placeBet) */ } = {}) {
  const bornes = { ...BORNES_DEFAUT, ...bIn };
  const off = (pourquoi) => ({ etat: () => ({ etat: 'OFF', pourquoi, adresse: null }), tour: async () => ({ fait: false, pourquoi }), demarrer: () => false, arreter: () => {} });
  if (desactive) return off(String(desactive));
  const FAC = factoryFromEnv(factory);
  if (!FAC) return off('BETVAULT_FACTORY is not set: the 24/7 BetVault keeper is off (no-op)');
  const C = ADR.test(low(marche)) ? low(marche) : null;
  if (!C) return off('the prediction game is not deployed: no BetVault is served');
  if (!Number.isInteger(Number(factoryBlock)) || Number(factoryBlock) <= 0) return off('BETVAULT_FACTORY_BLOCK is not set: VaultCreated is never read from block 0');
  if (!cle) return off('no keeper key is set: no BetVault bet is placed');
  if (!ADR.test(low(keeperAttendu))) return off('no gas-only keeper address is named');
  if (typeof rpc !== 'function' || typeof lireMarches !== 'function') return off('no RPC reader');
  let moi;
  try { moi = low(adresseDe(cle)); } catch (_) { return off('the keeper key is malformed (its value is never shown)'); }
  if (moi !== low(keeperAttendu)) return off('the keeper key is not the gas-only keeper ' + low(keeperAttendu));
  const envoi = typeof rpcEnvoi === 'function' ? rpcEnvoi : rpc;
  const chainId = Number(chaine);
  const vaults = new Map(); /* vault -> owner (only vaults created with THIS keeper; keeper() is re-read before each bet) */
  const st = { etat: 'ON', adresse: moi, factory: FAC, curseur: Number(factoryBlock), chaineVue: false, enVol: null, echecsSuite: 0, arret: null,
    envoyes: new Set(), quarantaine: new Map(), jour: { jour: null, envois: 0, wei: 0n }, attente: null, dernier: null, erreurs: [],
    compteurs: { tours: 0, envois: 0, inclus: 0, reverts: 0, refusSimulation: 0, lecturesRatees: 0, envoisRefuses: 0, nonInclus: 0, budget: 0, paris: 0, claims: 0, parisApparies: 0 } };
  let minuteur = null, enCours = false;
  const rienDu = new Set(); /* game884: 'id:vault' whose payoutOf was READ as 0 on a finished market (never changes again) */
  const erreur = (t) => { st.erreurs.push({ a: new Date(maintenant()).toISOString(), t }); if (st.erreurs.length > 20) st.erreurs.shift(); journal('[betvault-keeper] ' + t); };
  const echec = (t) => { st.echecsSuite += 1; erreur(t); if (st.echecsSuite >= (bornes.echecsMax || 5)) { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: st.echecsSuite + ' failures in a row: stopped until a restart' }; erreur(st.arret.pourquoi); } };
  const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);

  async function suivre() {
    const v = st.enVol;
    const li = await lireInclusion([rpc, envoi], v.hash, maintenant() - v.a, bornes.inclusionMaxMs); /* 2026-12-06: inclusion-tx.js */
    if (li.mine) { st.enVol = null; journal('[betvault-keeper] mined, receipt not read: ' + v.hash); return; }
    const recu = li.recu || null;
    if (!recu) { if (li.nonInclus) { st.enVol = null; st.compteurs.nonInclus += 1; echec('tx ' + v.hash + ' not included (' + v.quoi + ')'); } return; }
    st.enVol = null;
    if (gaz && v.gaz) { try { gaz.spend({ ...v.gaz, wei: BigInt(recu.gasUsed) * BigInt(recu.effectiveGasPrice) + BigInt(recu.l1Fee || 0) - v.gaz.wei, at: v.a }); } catch (_) { /* the estimate stays */ } }
    if (String(recu.status) === '0x1') { st.compteurs.inclus += 1; st.echecsSuite = 0; st.dernier = { a: new Date(maintenant()).toISOString(), hash: v.hash, quoi: v.quoi }; journal('[betvault-keeper] done ' + v.quoi + ', tx ' + v.hash); }
    /* a reverted BET is that vault's doing (its owner paused / withdrew / revoked after our simulation): that vault waits for the next UTC
     *   day and the streak is untouched, so one owner cannot stop the keeper for every vault (second-pass review 2026-11-25) */
    else if (v.vault) { st.compteurs.reverts += 1; st.quarantaine.set(v.vault, st.jour.jour); erreur('tx ' + v.hash + ' reverted on chain (' + v.quoi + '): vault ' + v.vault + ' skipped until the next UTC day'); }
    else { st.compteurs.reverts += 1; echec('tx ' + v.hash + ' reverted on chain (' + v.quoi + ')'); }
  }

  async function envoyerUn({ to, data, quoi, cleEnvoi, base, prevu }) {
    let estime;
    try { await rpc('eth_call', [{ from: moi, to, data }, 'latest']); estime = BigInt(await rpc('eth_estimateGas', [{ from: moi, to, data }])); }
    catch (e) {
      if (!simRefusee(e)) { st.compteurs.lecturesRatees += 1; st.attente = quoi + ': simulation not run (node): ' + msg(e).slice(0, 60); return null; }   /* 06/12: a read failure is not a refusal */
      st.compteurs.refusSimulation += 1; st.attente = quoi + ': simulation refused: ' + msg(e).slice(0, 80); return null; }
    let prio = 0n;
    try { prio = BigInt(await rpc('eth_maxPriorityFeePerGas', [])); } catch (_) { prio = 0n; }
    if (prio > BigInt(bornes.prioWeiMax)) prio = BigInt(bornes.prioWeiMax);
    if (base + prio > BigInt(bornes.maxFeeWei)) return { fait: false, pourquoi: 'gas price above the cap' };
    const maxFee = 2n * base + prio > BigInt(bornes.maxFeeWei) ? BigInt(bornes.maxFeeWei) : 2n * base + prio;
    const gas = (estime * 12n) / 10n;
    const b = budgetOk(st.jour, gas * maxFee, bornes);
    if (b) { st.compteurs.budget += 1; st.attente = b; return { fait: false, pourquoi: b }; }
    const g = gaz && vaults.get(low(prevu.vault)) ? { body: null, family: vaults.get(low(prevu.vault)), kind: prevu.kind === 'bet' ? 'vaultBet' : 'claim', wei: estime * (base + prio) } : null;
    if (g && prevu.kind === 'bet') { const non = gaz.check(g); if (non) { st.compteurs.gaz = (st.compteurs.gaz || 0) + 1; st.attente = quoi + ': ' + non; return null; } }
    return await exclusif(async () => {
      const nonce = BigInt(await rpc('eth_getTransactionCount', [moi, 'pending']));
      const tx = { chainId, nonce, maxPriorityFeePerGas: prio, maxFeePerGas: maxFee, gas, to, value: 0n, data };
      verifierEnvoiBetVault(tx, { vaults: new Set(vaults.keys()), marche: C, chainId, bornes, prevu });
      const signe = signerEip1559(tx, cle);
      if (low(signe.de) !== moi) throw new Error('betvault keeper: the signature does not recover the keeper address');
      try { await envoi('eth_sendRawTransaction', [signe.brut]); }
      catch (e) { if (!/already known|known transaction/i.test(msg(e))) { st.compteurs.envoisRefuses += 1; echec('send refused: ' + msg(e)); return { fait: false, pourquoi: 'send refused' }; } }
      st.envoyes.add(cleEnvoi);
      if (g) { try { gaz.spend(g); } catch (_) { /* a count never stops a send */ } }
      st.jour.envois += 1; st.jour.wei += gas * maxFee;
      st.enVol = { hash: signe.hash, quoi, a: maintenant(), gaz: g, vault: prevu.kind === 'bet' ? low(prevu.vault) : null };
      st.compteurs.envois += 1;
      if (prevu.kind === 'bet') st.compteurs.paris += 1; else st.compteurs.claims += 1;
      return { fait: true, hash: signe.hash, quoi };
    });
  }

  /** VaultCreated from the cursor, bounded windows per round; only vaults naming THIS keeper are kept */
  async function decouvrir(head) {
    for (let n = 0; n < fenetresParTour && st.curseur <= head; n++) {
      const to = Math.min(head, st.curseur + pasLogs - 1);
      const logs = await rpc('eth_getLogs', [{ address: FAC, topics: [BV_TOPIC.VaultCreated], fromBlock: '0x' + st.curseur.toString(16), toBlock: '0x' + to.toString(16) }]);
      for (const l of Array.isArray(logs) ? logs : []) {
        const v = decodeVaultCreated(l);
        if (v && low(v.keeper) === moi && vaults.size < maxVaults) vaults.set(low(v.vault), low(v.owner));
      }
      st.curseur = to + 1;
    }
  }

  async function lireVault(v, owner, ts) {
    const [k, p, s, b, d, left, ag, spent] = await Promise.all([call(v, bvRead.keeper()), call(v, bvRead.paused()), call(v, bvRead.style()), call(v, bvRead.perBet()),
      call(v, bvRead.perDay()), call(v, bvRead.leftToday()), call(C, read.agents(v)), call(C, read.spentOnDay(v, Math.floor(ts / 86400)))]);
    const a = decodeAgent(ag);
    const admitted = !!a && low(a.owner) === owner;
    const sp = decodeWord(spent) ?? 0n;
    return { address: v, owner, keeper: decodeAddress(k), paused: decodeWord(p) === 1n, style: Number(decodeWord(s) ?? 0n), perBet: decodeWord(b) ?? 0n,
      perDay: decodeWord(d) ?? 0n, leftToday: decodeWord(left) ?? 0n, admitted, stopped: !!(a && a.stopped),
      agentPerBet: a ? a.perBet : 0n, agentLeft: a && a.perDay > sp ? a.perDay - sp : 0n };
  }

  /** a payout waiting for one of our vaults on a settled / refunded market -> claimFor (never twice) */
  async function reclamer(base, marches) {
    const fini = new Set(marches.filter((m) => m && (m.state === 2 || m.state === 3)).map((m) => Number(m.id)));
    let paris = [];
    try { paris = await lireParis(); } catch (_) { paris = []; }
    const vus = new Set();
    for (const p of Array.isArray(paris) ? paris : []) {
      const v = low(p.agent), id = Number(p.id);
      if (!vaults.has(v) || !fini.has(id) || vus.has(id + ':' + v) || st.envoyes.has('claim:' + id + ':' + v) || rienDu.has(id + ':' + v)) continue;
      vus.add(id + ':' + v);
      const due = w(await call(C, read.payoutOf(id, v)).catch(() => '0x'), 0);
      /* game884 (prod 06/12, /sante sansEtiquette: ~500 eth_call / 10 min from here, re-read every round): on a settled / refunded market the
       *   stake, the pots and the outcome are fixed and a claim is final, so a payoutOf READ as 0 stays 0. Kept for the process; an unread
       *   value (null) is never kept and is read again next round. */
      if (due === 0n) { if (rienDu.size >= 100000) rienDu.clear(); rienDu.add(id + ':' + v); }
      if (!due || due <= 0n) continue;
      const r = await envoyerUn({ to: C, data: bvData.claimFor(id, v), quoi: 'claim market ' + id + ' for vault ' + v, cleEnvoi: 'claim:' + id + ':' + v, base, prevu: { kind: 'claim', id, vault: v } });
      if (r) return r;
    }
    return null;
  }

  async function parier(ts, base, marches) {
    const ouverts = marches.filter((m) => m && m.state === 1).sort((x, y) => Number(x.obsEnd) - Number(y.obsEnd) || Number(x.id) - Number(y.id));
    const etats = new Map();
    let essais = 0, repli = null;
    const raisons = new Map(); /* 2026-11-26 (Phil t1032u): why nothing was bet, in words, for the card (message only) */
    const noter = (r) => raisons.set(r, (raisons.get(r) || 0) + 1);
    for (const m0 of ouverts) {
      /* 2026-11-26 (Phil t1034u): no bet on a market that settles on a US market closure the game does not know: it would be refunded, locked for nothing */
      if (marcheSurFerie(m0.kind, m0.obsEnd)) { noter('US market holiday'); continue; }
      for (const [v, owner] of vaults) {
        if (st.envoyes.has('bet:' + m0.id + ':' + v) || st.quarantaine.get(v) === st.jour.jour) continue;
        if (!etats.has(v)) { try { etats.set(v, await lireVault(v, owner, ts)); } catch (_) { st.compteurs.lecturesRatees += 1; etats.set(v, null); } }
        const vs = etats.get(v);
        if (!vs || vs.keeper !== moi || vs.paused || !vs.admitted || vs.stopped || vs.style === 0 || vs.leftToday < MIN_STAKE) { if (vs && vs.leftToday < MIN_STAKE) noter('daily cap reached'); continue; }
        /* the chain decides, not the cache: re-read market(id), the vault's stake, its owner's side and the game's own price */
        let m, stake, os, price, past = null;
        try {
          m = decodeMarket(await call(C, read.market(m0.id)), m0.id);
          if (!m) throw new Error('market');
          const [sk, o, pr] = await Promise.all([call(C, read.stakeOf(m.id, v)), call(C, read.ownerSideOf(m.id, owner)),
            call(C, m.mode === 0 ? bvRead.poolPriceAt(m.asset, ts) : bvRead.twoFamilyAt(m.asset, ts))]);
          stake = [w(sk, 0) ?? 0n, w(sk, 1) ?? 0n]; os = [w(o, 0) ?? 0n, w(o, 1) ?? 0n]; price = decodePrice(pr);
          /* V3, line not read yet: the trend = the same game price TREND_LOOKBACK_S ago (one more read, only for those markets) */
          if (m.strikeAt && BigInt(m.strike) === 0n) past = decodePrice(await call(C, m.mode === 0 ? bvRead.poolPriceAt(m.asset, ts - TREND_LOOKBACK_S) : bvRead.twoFamilyAt(m.asset, ts - TREND_LOOKBACK_S)));
        } catch (_) { st.compteurs.lecturesRatees += 1; continue; }
        const plan = planBet({ vault: vs, me: moi, market: m, nowS: ts, priceE8: price, stake, ownerSide: os, pastE8: past });
        if (plan.skip) { if (plan.skip !== 'already bet on this market') noter(plan.skip); continue; }
        const cand = { v, m, plan, prevu: { kind: 'bet', vault: v, id: m.id, side: plan.side, amount: plan.amount } };
        /* 2026-11-26 (Phil: "prends le lead des choix pour ameliorer"): a bet is MATCHED when the other side of that market already has stake;
         *   an unmatched one is refunded when nobody comes. ORDER ONLY: the side and the amount are still planBet's (the owner's style and caps),
         *   the first matched candidate goes first, the first unmatched one is sent only when no matched one is left (the current behaviour). */
        if (BigInt(m.pot[1 - plan.side]) > 0n) { const r = await miser(cand, base, true); if (r === 'budget') return { fait: false, pourquoi: 'simulation budget of this round used' }; if (r) return r; }
        /* 2026-11-26 (Phil t1028u): an UNMATCHED bet on a Daily / Weekly market locks the stake for 10 h to 1 d 10 h and is usually refunded: it is skipped.
         *   Hourly (kind 0) keeps the old fallback (short lock). A skip only means "no bet": the side, the amount and every cap are unchanged. */
        else if (Number(m.kind) === 0) { if (!repli) repli = cand; } else noter('Daily/Weekly with no opponent yet');
      }
    }
    if (repli) { const r = await miser(repli, base, false); if (r === 'budget') return { fait: false, pourquoi: 'simulation budget of this round used' }; if (r) return r; }
    const top = [...raisons].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([r, n]) => n + ' ' + r).join(', ');
    return { fait: false, pourquoi: 'nothing to bet' + (top ? ' (' + top + ')' : '') };

    async function miser({ v, m, plan, prevu }, base2, apparie) {
      if (essais++ >= simulationsParTour) return 'budget';
      const r = await envoyerUn({ to: v, data: bvData.placeBet(m.id, plan.side, plan.amount), quoi: 'bet market ' + m.id + ' ' + (plan.side === 0 ? 'YES' : 'NO') + ' ' + plan.amount + ' from vault ' + v,
        cleEnvoi: 'bet:' + m.id + ':' + v, base: base2, prevu });
      if (r && r.fait && apparie) st.compteurs.parisApparies += 1;
      return r;
    }
  }

  async function tour() {
    if (st.etat !== 'ON') return { fait: false, pourquoi: st.arret ? st.arret.pourquoi : st.etat };
    if (enCours) return { fait: false, pourquoi: 'a round is running' };
    enCours = true; st.compteurs.tours += 1;
    try {
      if (!st.chaineVue) {
        const id = await rpc('eth_chainId', []);
        if (BigInt(id) !== BigInt(chainId)) { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: 'the node serves chain ' + BigInt(id) + ', expected ' + chainId + ': stopped' }; erreur(st.arret.pourquoi); return { fait: false, pourquoi: st.arret.pourquoi }; }
        st.chaineVue = true;
      }
      if (st.enVol) { await suivre(); if (st.enVol || st.etat !== 'ON') return { fait: false, pourquoi: st.enVol ? 'waiting for the transaction in flight' : st.etat }; }
      const bloc = await rpc('eth_getBlockByNumber', ['latest', false]);
      const ts = bloc && bloc.timestamp ? Number(BigInt(bloc.timestamp)) : null, base = bloc && bloc.baseFeePerGas ? BigInt(bloc.baseFeePerGas) : null;
      const head = bloc && bloc.number ? Number(BigInt(bloc.number)) : null;
      if (ts === null || base === null || head === null) { st.compteurs.lecturesRatees += 1; return { fait: false, pourquoi: 'head not read' }; }
      const jour = Math.floor(ts / 86400);
      if (st.jour.jour !== jour) st.jour = { jour, envois: 0, wei: 0n };
      try { await decouvrir(head); } catch (e) { st.compteurs.lecturesRatees += 1; erreur('VaultCreated not read: ' + msg(e).slice(0, 80)); }
      if (!vaults.size) { st.attente = 'no BetVault names this keeper yet'; return { fait: false, pourquoi: st.attente }; }
      let marches;
      try { marches = await lireMarches(); } catch (e) { st.compteurs.lecturesRatees += 1; return { fait: false, pourquoi: 'markets not read' }; }
      marches = Array.isArray(marches) ? marches : [];
      const c = await reclamer(base, marches);
      if (c) return c;
      if (sansParis) { st.attente = 'claim-only (legacy game): no bet is ever placed'; return { fait: false, pourquoi: st.attente }; }
      const r = await parier(ts, base, marches);
      st.attente = r.pourquoi || null;
      return r;
    } catch (e) {
      echec('round failed: ' + msg(e).slice(0, 120));
      return { fait: false, pourquoi: 'round failed' };
    } finally { enCours = false; }
  }

  return {
    etat: () => ({ etat: st.etat, adresse: moi, factory: FAC, vaults: vaults.size, curseur: st.curseur, enVol: st.enVol ? { hash: st.enVol.hash, quoi: st.enVol.quoi } : null,
      arret: st.arret, echecsSuite: st.echecsSuite, quarantaine: [...st.quarantaine.values()].filter((j) => j === st.jour.jour).length, attente: st.attente, dernier: st.dernier, jour: { jour: st.jour.jour, envois: st.jour.envois, wei: String(st.jour.wei) },
      compteurs: { ...st.compteurs }, erreurs: st.erreurs.slice(-5) }),
    tour,
    demarrer: () => { if (minuteur) return true; minuteur = setInterval(() => { tour().catch(() => {}); }, bornes.intervalleMs); if (minuteur.unref) minuteur.unref(); return true; },
    arreter: () => { if (minuteur) clearInterval(minuteur); minuteur = null; },
  };
}
