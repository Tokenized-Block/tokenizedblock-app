/* prediction-keeper.js -- the server's SETTLE TRIGGER for the prediction game (PredictionMarketV1). settle(id) and expire(id) are
 *   PUBLIC: anyone may call them (the page offers them to any wallet); this keeper only saves players the wait.
 * WHAT IT DOES, AND NOTHING ELSE:
 *   - NOTHING while the deploy record is null (no address), in trial mode, without a key, or with a key whose address is not the
 *     gas-only keeper named by the caller. The key comes from process.env in the server, and its value is never shown, logged or
 *     returned (etat() carries the address only).
 *   - WITH it: every `intervalleMs`, the markets the server's reader holds; for each OPEN market whose obsEnd has passed (dueAction:
 *     settle in the 30 min after obsEnd, expire after), it RE-READS market(id) on chain, SIMULATES the call from the key's address,
 *     and sends ONE transaction per round at most, only if the simulation passes. A refused simulation is "not yet", never a failure.
 *   - ONLY EVER settle(uint256) or expire(uint256) to the game contract, value 0, chain 8453, gas <= gasMaxParTx, fee <= maxFeeWei
 *     (verifierEnvoi throws BEFORE the signature otherwise).
 *   - NO DOUBLE SEND: a market with a transaction in flight or already mined by this keeper is never sent again; one in flight at a time.
 *   - BUDGET: at most `envoisParJour` sends and `weiParJour` of fees (gas x maxFee, the worst case) per UTC day; then it waits for the
 *     next day. STOP after `echecsMax` failures in a row (a mined revert, a refused send, a tx never included), until a restart.
 *   - The same key runs the other keepers: every send goes through `exclusif` (their shared lock), so no nonce is taken twice. */
import { adresseDe } from './signeur-secp256k1.js';
import { signerEip1559 } from './tx-eip1559.js';
import { SEL, data as calls, read, decodeMarket, dueAction } from './prediction.js';

export const BORNES_DEFAUT = Object.freeze({ intervalleMs: 120000, gasMaxParTx: 900000n, maxFeeWei: 2000000000n, prioWeiMax: 1000000n,
  echecsMax: 3, inclusionMaxMs: 120000, envoisParJour: 60, weiParJour: 2000000000000000n /* 0.002 ETH */ });

const ADR = /^0x[0-9a-f]{40}$/;
const low = (x) => String(x == null ? '' : x).toLowerCase();
const msg = (e) => String((e && e.message) || e).slice(0, 200);

/** pure: the due markets, oldest obsEnd first, minus the ones this keeper already sent (in flight or mined) */
export function deciderPrediction({ markets, nowS, envoyes = new Set() }) {
  return markets.filter((m) => dueAction(m, nowS) && !envoyes.has(m.id + ':' + dueAction(m, nowS))).sort((x, y) => x.obsEnd - y.obsEnd || x.id - y.id)
    .map((m) => ({ id: m.id, action: dueAction(m, nowS) }));
}

/** throws BEFORE any signature unless tx is exactly settle(uint256) / expire(uint256) to the game, value 0, within the caps */
export function verifierEnvoi(tx, { contrat, chainId, bornes = BORNES_DEFAUT }) {
  const d = low(tx.data);
  if (low(tx.to) !== low(contrat)) throw new Error('prediction keeper: destination is not the game contract');
  if (!((d.startsWith(SEL.settle) || d.startsWith(SEL.expire)) && d.length === 10 + 64)) throw new Error('prediction keeper: only settle(uint256) or expire(uint256) is ever sent');
  if (BigInt(tx.value || 0) !== 0n) throw new Error('prediction keeper: value must be 0');
  if (BigInt(tx.chainId) !== BigInt(chainId)) throw new Error('prediction keeper: wrong chain');
  if (BigInt(tx.gas) > BigInt(bornes.gasMaxParTx)) throw new Error('prediction keeper: gas above the cap');
  if (BigInt(tx.maxFeePerGas) > BigInt(bornes.maxFeeWei)) throw new Error('prediction keeper: fee above the cap');
  return true;
}

/** pure: may this send fit today's budget? */
export function budgetOk(jour, coutWei, bornes = BORNES_DEFAUT) {
  if (jour.envois + 1 > bornes.envoisParJour) return 'daily send budget spent (' + bornes.envoisParJour + ')';
  if (jour.wei + BigInt(coutWei) > BigInt(bornes.weiParJour)) return 'daily fee budget spent';
  return null;
}

export function creerKeeperPrediction({ cle = null, contrat = null, chaine = 8453, keeperAttendu = null, lireMarches = null, rpc = null, rpcEnvoi = null,
  journal = () => {}, bornes: bIn = {}, maintenant = () => Date.now(), exclusif = (fn) => fn(), desactive = null } = {}) {
  const bornes = { ...BORNES_DEFAUT, ...bIn };
  const off = (pourquoi) => ({ etat: () => ({ etat: 'OFF', pourquoi, adresse: null }), tour: async () => ({ fait: false, pourquoi }), demarrer: () => false, arreter: () => {} });
  if (desactive) return off(String(desactive));
  const C = ADR.test(low(contrat)) ? low(contrat) : null;
  if (!C) return off('the prediction game is not deployed: nothing is settled');
  if (!cle) return off('no keeper key is set: the server settles nothing (anyone may settle from the page)');
  if (!ADR.test(low(keeperAttendu))) return off('no gas-only keeper address is named: nothing is settled');
  if (typeof rpc !== 'function' || typeof lireMarches !== 'function') return off('no RPC reader');
  let moi;
  try { moi = low(adresseDe(cle)); } catch (_) { return off('the keeper key is malformed (its value is never shown)'); }
  if (moi !== low(keeperAttendu)) return off('the keeper key is not the gas-only keeper ' + low(keeperAttendu) + ': nothing is settled');
  const envoi = typeof rpcEnvoi === 'function' ? rpcEnvoi : rpc;
  const chainId = Number(chaine);
  const st = { etat: 'ON', adresse: moi, contrat: C, chaineVue: false, enVol: null, echecsSuite: 0, arret: null, envoyes: new Set(), jour: { jour: null, envois: 0, wei: 0n },
    compteurs: { tours: 0, envois: 0, inclus: 0, reverts: 0, refusSimulation: 0, lecturesRatees: 0, envoisRefuses: 0, nonInclus: 0, budget: 0 }, attente: null, dernier: null, erreurs: [] };
  let minuteur = null, enCours = false;
  const erreur = (t) => { st.erreurs.push({ a: new Date(maintenant()).toISOString(), t }); if (st.erreurs.length > 20) st.erreurs.shift(); journal('[prediction-keeper] ' + t); };
  const echec = (t) => { st.echecsSuite += 1; erreur(t); if (st.echecsSuite >= bornes.echecsMax) { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: st.echecsSuite + ' failures in a row: stopped until a restart' }; erreur(st.arret.pourquoi); } };

  async function suivre() {
    const v = st.enVol;
    const recu = await rpc('eth_getTransactionReceipt', [v.hash]).catch(() => null);
    if (!recu) {
      if (maintenant() - v.a > bornes.inclusionMaxMs) { st.enVol = null; st.compteurs.nonInclus += 1; echec('tx ' + v.hash + ' not included (' + v.quoi + ')'); }
      return;
    }
    st.enVol = null;
    if (String(recu.status) === '0x1') { st.compteurs.inclus += 1; st.echecsSuite = 0; st.dernier = { a: new Date(maintenant()).toISOString(), hash: v.hash, quoi: v.quoi }; journal('[prediction-keeper] done ' + v.quoi + ', tx ' + v.hash); }
    else { st.compteurs.reverts += 1; echec('tx ' + v.hash + ' reverted on chain (' + v.quoi + ')'); }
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
      if (ts === null || base === null) { st.compteurs.lecturesRatees += 1; return { fait: false, pourquoi: 'head not read' }; }
      const jour = Math.floor(ts / 86400);
      if (st.jour.jour !== jour) st.jour = { jour, envois: 0, wei: 0n };
      let marches;
      try { marches = await lireMarches(); } catch (e) { st.compteurs.lecturesRatees += 1; erreur('markets not read: ' + msg(e)); return { fait: false, pourquoi: 'markets not read' }; }
      const dus = deciderPrediction({ markets: Array.isArray(marches) ? marches : [], nowS: ts, envoyes: st.envoyes });
      st.attente = dus.length ? dus.length + ' market(s) due' : 'nothing due';
      for (const k of dus) {
        /* the chain decides, not the cache: re-read market(id) right before */
        let m;
        try { m = decodeMarket(await rpc('eth_call', [{ to: C, data: read.market(k.id) }, 'latest']), k.id); } catch (_) { m = null; }
        if (!m) { st.compteurs.lecturesRatees += 1; continue; }
        const action = dueAction(m, ts);
        if (!action) continue; /* settled / refunded by someone else: the reader drops it on its next refresh */
        if (st.envoyes.has(k.id + ':' + action)) continue;
        const data = action === 'settle' ? calls.settle(k.id) : calls.expire(k.id);
        let estime;
        try { await rpc('eth_call', [{ from: moi, to: C, data }, 'latest']); estime = BigInt(await rpc('eth_estimateGas', [{ from: moi, to: C, data }])); }
        catch (e) { st.compteurs.refusSimulation += 1; st.attente = 'market ' + k.id + ': simulation refused: ' + msg(e).slice(0, 80); continue; }
        let prio = 0n;
        try { prio = BigInt(await rpc('eth_maxPriorityFeePerGas', [])); } catch (_) { prio = 0n; }
        if (prio > BigInt(bornes.prioWeiMax)) prio = BigInt(bornes.prioWeiMax);
        if (base + prio > BigInt(bornes.maxFeeWei)) return { fait: false, pourquoi: 'gas price above the cap' };
        const maxFee = 2n * base + prio > BigInt(bornes.maxFeeWei) ? BigInt(bornes.maxFeeWei) : 2n * base + prio;
        const gas = (estime * 12n) / 10n;
        const b = budgetOk(st.jour, gas * maxFee, bornes);
        if (b) { st.compteurs.budget += 1; st.attente = b; return { fait: false, pourquoi: b }; }
        const quoi = action + ' market ' + k.id;
        return await exclusif(async () => {
          const nonce = BigInt(await rpc('eth_getTransactionCount', [moi, 'pending']));
          const tx = { chainId, nonce, maxPriorityFeePerGas: prio, maxFeePerGas: maxFee, gas, to: C, value: 0n, data };
          verifierEnvoi(tx, { contrat: C, chainId, bornes });
          const signe = signerEip1559(tx, cle);
          if (low(signe.de) !== moi) throw new Error('prediction keeper: the signature does not recover the keeper address');
          try { await envoi('eth_sendRawTransaction', [signe.brut]); }
          catch (e) { if (!/already known|known transaction/i.test(msg(e))) { st.compteurs.envoisRefuses += 1; echec('send refused: ' + msg(e)); return { fait: false, pourquoi: 'send refused' }; } }
          st.envoyes.add(k.id + ':' + action);
          st.jour.envois += 1; st.jour.wei += gas * maxFee;
          st.enVol = { hash: signe.hash, quoi, a: maintenant() };
          st.compteurs.envois += 1;
          return { fait: true, hash: signe.hash, quoi };
        });
      }
      return { fait: false, pourquoi: 'nothing to settle' };
    } catch (e) { erreur('round failed: ' + msg(e)); return { fait: false, pourquoi: 'round failed' }; }
    finally { enCours = false; }
  }

  return {
    /** the state the server may publish: never the key */
    etat: () => ({ etat: st.etat, adresse: st.adresse, contrat: st.contrat, enVol: st.enVol ? { ...st.enVol } : null, echecsSuite: st.echecsSuite, arret: st.arret,
      jour: { ...st.jour, wei: st.jour.wei.toString() }, compteurs: { ...st.compteurs }, attente: st.attente, dernier: st.dernier ? { ...st.dernier } : null, erreurs: st.erreurs.slice() }),
    tour,
    demarrer() {
      const boucle = async () => { await tour(); if (st.etat === 'ON') { minuteur = setTimeout(boucle, bornes.intervalleMs); minuteur.unref?.(); } };
      minuteur = setTimeout(boucle, 45000); minuteur.unref?.();
      return true;
    },
    arreter() { clearTimeout(minuteur); minuteur = null; },
  };
}
