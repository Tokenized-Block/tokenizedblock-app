/* finale-resolver.js -- the croupier of FinaleMarket (Phil 2026-11-18: "un block qui fait le role du croupier"): the server's gas-only keeper
 *   OPENS each live season on the market and POSTS its finale (the largest colony at the season's last block, with the world's fingerprint).
 * WHAT IT DOES, AND NOTHING ELSE:
 *   - WITHOUT a key, or with a key that is not market.resolver() read on chain: nothing (OFF, and why; the key is never shown).
 *   - OPEN: when the running season (seasonNow() -> { de }) is not opened yet, its first block is in the past and less than OPEN_GRACE old,
 *     it SIMULATES openSeason(de) and sends it. A season it cannot open in time takes no bet: nobody loses anything.
 *   - POST: for each ended season (finales() -> [{ de, winner, hash }]) inside RESOLVE_DEADLINE, opened, with a pot, not posted yet, it
 *     SIMULATES post(de, winner, hash) and sends it. It posts what the live game computed (life-live.js finaleOf), never another winner;
 *     a season without a finale (cut short) is never posted: the contract refunds it.
 *   - ROLL (FinaleMarketV2 only, `report: true`): for each ended season (saisons() -> [de], newest first) whose rollable(de) > 0 on chain
 *     (nobody backed the winner and the challenge window is over, or a refunded round holding a carry), it SIMULATES roll(de) and sends it.
 *     roll is permissionless and moves money only inside the market (into the next pot): the croupier never receives anything.
 *   - ONLY EVER: openSeason(uint256) or post(uint256,address,bytes32) (or roll(uint256) when report is on) to the market, value 0, the chain given, gas and fee capped; checked
 *     BEFORE signing. One send at a time; STOP after `echecsMax` failures in a row, until a restart. */
import { selecteur } from './keccak.js';
import { adresseDe } from './signeur-secp256k1.js';
import { signerEip1559 } from './tx-eip1559.js';
import { hashEnBytes32 } from './crown-resolver.js';
import { lireInclusion } from './inclusion-tx.js';
import { simRefusee } from './simulation-lue.js';

export const SEL_OPEN = selecteur('openSeason(uint256)').toLowerCase();
export const SEL_POST = selecteur('post(uint256,address,bytes32)').toLowerCase();
export const SEL_ROLL = selecteur('roll(uint256)').toLowerCase();
export const BORNES_DEFAUT = Object.freeze({ intervalleMs: 30000, gasMaxParTx: 250000n, maxFeeWei: 2000000000n, prioWeiMax: 1000000n, echecsMax: 3, inclusionMaxMs: 120000 });
const ADR = /^0x[0-9a-f]{40}$/;
const bas = (x) => String(x == null ? '' : x).toLowerCase();
const adr = (x) => (ADR.test(bas(x)) ? bas(x) : null);
const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const mot = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
const msg = (e) => String((e && e.message) || e).slice(0, 240);
export const donneesOpen = (de) => SEL_OPEN + u(de);
export const donneesRoll = (de) => SEL_ROLL + u(de);
export const donneesPost = (de, winner, hash) => SEL_POST + u(de) + String(adr(winner) || '').replace(/^0x/, '').padStart(64, '0') + hashEnBytes32(hash);

export function verifierEnvoi(tx, { marche, chainId, bornes = BORNES_DEFAUT, report = false }) {
  if (bas(tx.to) !== adr(marche)) throw new Error('finale resolver: destination is not the market');
  if (BigInt(tx.value || 0) !== 0n) throw new Error('finale resolver: value must be 0');
  if (BigInt(tx.chainId) !== BigInt(chainId)) throw new Error('finale resolver: wrong chain');
  const d = bas(tx.data);
  const ok = (d.startsWith(SEL_OPEN) && d.length === 10 + 64) || (d.startsWith(SEL_POST) && d.length === 10 + 64 * 3) || (report === true && d.startsWith(SEL_ROLL) && d.length === 10 + 64);
  if (!ok) throw new Error('finale resolver: only openSeason(uint256) or post(uint256,address,bytes32)' + (report === true ? ' or roll(uint256)' : '') + ' is ever sent');
  if (BigInt(tx.gas) > BigInt(bornes.gasMaxParTx)) throw new Error('finale resolver: gas above the cap');
  if (BigInt(tx.maxFeePerGas) > BigInt(bornes.maxFeeWei)) throw new Error('finale resolver: fee above the cap');
  return true;
}

export function creerResolverFinale({ cle = null, marche = null, chaine = null, rpc = null, seasonNow = null, finales = null, saisons = null, report = false, journal = () => {}, bornes: bIn = {},
  maintenant = () => Date.now(), exclusif = (fn) => fn(), desactive = null } = {}) {
  const bornes = { ...BORNES_DEFAUT, ...bIn };
  const off = (pourquoi) => ({ etat: () => ({ etat: 'OFF', pourquoi, adresse: null }), tour: async () => ({ fait: false, pourquoi }), demarrer: () => false, arreter: () => {}, config: () => null });
  if (desactive) return off(String(desactive));
  const M = adr(marche);
  if (!M) return off('no market is named (FinaleMarket not deployed yet)');
  if (!cle) return off('no keeper key is set: no season is opened or posted by the server');
  if (typeof rpc !== 'function' || typeof seasonNow !== 'function' || typeof finales !== 'function') return off('no RPC reader or no season source');
  let moi; try { moi = bas(adresseDe(cle)); } catch (_) { return off('the keeper key is malformed (its value is never shown)'); }
  const chainId = Number(chaine); const avecReport = report === true && typeof saisons === 'function';
  const st = { etat: 'ON', adresse: moi, vu: false, cfg: null, enVol: null, echecsSuite: 0, arret: null, attente: null, dernier: null, erreurs: [],
    compteurs: { tours: 0, ouvertures: 0, postes: 0, reports: 0, inclus: 0, reverts: 0, refusSimulation: 0, lecturesRatees: 0, envoisRefuses: 0, nonInclus: 0 } };
  let minuteur = null, enCours = false;
  const erreur = (t) => { st.erreurs.push({ a: new Date(maintenant()).toISOString(), t }); if (st.erreurs.length > 20) st.erreurs.shift(); journal('[finale-resolver] ' + t); };
  const arret = (p) => { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: p }; erreur(p); };
  const echec = (t) => { st.echecsSuite += 1; erreur(t); if (st.echecsSuite >= bornes.echecsMax) arret(st.echecsSuite + ' failures in a row: stopped until a restart'); };
  const appel = async (data) => rpc('eth_call', [{ to: M, data }, 'latest']);
  const lit = async (sig, args = '') => { const r = mot(await appel(selecteur(sig) + args)); if (r === null) throw new Error(sig + ' not read'); return r; };

  async function envoyer(data, quoi) {
    let estime;
    try { await rpc('eth_call', [{ from: moi, to: M, data }, 'latest']); estime = BigInt(await rpc('eth_estimateGas', [{ from: moi, to: M, data }])); }
    catch (e) {
      if (!simRefusee(e)) { st.compteurs.lecturesRatees += 1; st.attente = quoi.type + ' ' + quoi.de + ': simulation not run (node): ' + msg(e).slice(0, 60); return null; }   /* 06/12: a read failure is not a refusal */
      st.compteurs.refusSimulation += 1; st.attente = quoi.type + ' ' + quoi.de + ': simulation refused: ' + msg(e).slice(0, 80); return null; }
    const bloc = await rpc('eth_getBlockByNumber', ['latest', false]); const base = BigInt(bloc.baseFeePerGas);
    let prio = 0n; try { prio = BigInt(await rpc('eth_maxPriorityFeePerGas', [])); } catch (_) { prio = 0n; }
    if (prio > BigInt(bornes.prioWeiMax)) prio = BigInt(bornes.prioWeiMax);
    if (base + prio > BigInt(bornes.maxFeeWei)) { st.attente = 'gas price above the cap'; return null; }
    const maxFee = 2n * base + prio > BigInt(bornes.maxFeeWei) ? BigInt(bornes.maxFeeWei) : 2n * base + prio;
    return exclusif(async () => {
      const nonce = BigInt(await rpc('eth_getTransactionCount', [moi, 'pending']));
      const tx = { chainId, nonce, maxPriorityFeePerGas: prio, maxFeePerGas: maxFee, gas: (estime * 12n) / 10n, to: M, value: 0n, data };
      verifierEnvoi(tx, { marche: M, chainId, bornes, report: avecReport });
      const signe = signerEip1559(tx, cle);
      if (bas(signe.de) !== moi) throw new Error('finale resolver: the signature does not recover the keeper address');
      try { await rpc('eth_sendRawTransaction', [signe.brut]); }
      catch (e) { if (!/already known|known transaction/i.test(msg(e))) { st.compteurs.envoisRefuses += 1; echec('send refused: ' + msg(e)); return null; } }
      st.enVol = { hash: signe.hash, ...quoi, a: maintenant() };
      st.compteurs[quoi.type === 'open' ? 'ouvertures' : quoi.type === 'roll' ? 'reports' : 'postes'] += 1;
      return { fait: true, hash: signe.hash, ...quoi };
    });
  }

  async function tour() {
    if (st.etat !== 'ON') return { fait: false, pourquoi: st.arret ? st.arret.pourquoi : st.etat };
    if (enCours) return { fait: false, pourquoi: 'a round is running' };
    enCours = true; st.compteurs.tours += 1; st.attente = null;
    try {
      if (!st.vu) {
        if (BigInt(await rpc('eth_chainId', [])) !== BigInt(chainId)) { arret('wrong chain: stopped'); return { fait: false, pourquoi: st.arret.pourquoi }; }
        const res = '0x' + String(await appel(selecteur('resolver()'))).replace(/^0x/, '').slice(24, 64).toLowerCase();
        if (res !== moi) { arret('the keeper key is not the market resolver ' + res + ': nothing is sent'); return { fait: false, pourquoi: st.arret.pourquoi }; }
        st.cfg = { seasonBlocks: Number(await lit('SEASON_BLOCKS()')), grace: Number(await lit('OPEN_GRACE()')), deadline: Number(await lit('RESOLVE_DEADLINE()')) };
        st.vu = true;
      }
      if (st.enVol) {
        const li = await lireInclusion([rpc], st.enVol.hash, maintenant() - st.enVol.a, bornes.inclusionMaxMs); /* 2026-12-06: inclusion-tx.js */
        if (li.mine) { journal('[finale-resolver] mined, receipt not read: ' + st.enVol.hash); st.enVol = null; return { fait: false, pourquoi: 'mined, receipt not read' }; }
        const recu = li.recu || null;
        if (!recu) { if (li.nonInclus) { st.enVol = null; st.compteurs.nonInclus += 1; echec('tx not included'); } return { fait: false, pourquoi: 'waiting for the transaction in flight' }; }
        const v = st.enVol; st.enVol = null;
        if (String(recu.status) === '0x1') { st.compteurs.inclus += 1; st.echecsSuite = 0; st.dernier = { ...v, inclus: true }; journal('[finale-resolver] ' + v.type + ' season ' + v.de + ' included, tx ' + v.hash); }
        else { st.compteurs.reverts += 1; echec(v.type + ' tx ' + v.hash + ' reverted'); }
      }
      const tete = parseInt(await rpc('eth_blockNumber', []), 16);
      const { seasonBlocks, grace, deadline } = st.cfg;
      /* 1. open the running season */
      const s = seasonNow();
      const de = s && Number.isSafeInteger(Number(s.de)) ? Number(s.de) : null;
      if (de && de <= tete && tete - de <= grace && (await lit('opened(uint256)', u(de))) === 0n) {
        const r = await envoyer(donneesOpen(de), { type: 'open', de });
        if (r) return r;
      }
      /* 2. post the finales of ended seasons */
      for (const f of (finales() || []).slice(0, 6)) {
        const fde = Number(f && f.de); if (!Number.isSafeInteger(fde) || !f.winner || !f.hash) continue;
        const fin = fde + seasonBlocks - 1;
        if (tete <= fin || tete > fin + deadline) continue;
        if ((await lit('opened(uint256)', u(fde))) === 0n) continue;
        const brut = await appel(selecteur('rounds(uint256)') + u(fde));
        const pot = mot(brut, 0), postedAt = mot(brut, 4);
        if (pot === null || postedAt === null) { st.compteurs.lecturesRatees += 1; continue; }
        if (pot === 0n || postedAt !== 0n) continue;
        const r = await envoyer(donneesPost(fde, f.winner, f.hash), { type: 'post', de: fde, winner: f.winner });
        if (r) return r;
      }
      /* 3. FinaleMarketV2: roll a pot nobody won into the next season (permissionless; the contract decides what is rollable) */
      if (avecReport) for (const d0 of (saisons() || []).slice(0, 8)) {
        const rde = Number(d0); if (!Number.isSafeInteger(rde) || rde <= 0) continue;
        if ((await lit('rollable(uint256)', u(rde))) === 0n) continue;
        const r = await envoyer(donneesRoll(rde), { type: 'roll', de: rde });
        if (r) return r;
      }
      st.attente = st.attente || 'nothing to open or post'; return { fait: false, pourquoi: st.attente };
    } catch (e) { erreur('round failed: ' + msg(e)); return { fait: false, pourquoi: 'round failed' }; }
    finally { enCours = false; }
  }
  return {
    etat: () => ({ etat: st.etat, adresse: st.adresse, report: avecReport, cfg: st.cfg, enVol: st.enVol ? { ...st.enVol } : null, echecsSuite: st.echecsSuite, arret: st.arret, attente: st.attente,
      compteurs: { ...st.compteurs }, dernier: st.dernier ? { ...st.dernier } : null, erreurs: st.erreurs.slice() }),
    config: () => st.cfg, tour,
    demarrer() { const b = async () => { await tour(); if (st.etat === 'ON') { minuteur = setTimeout(b, bornes.intervalleMs); minuteur.unref?.(); } }; minuteur = setTimeout(b, 50000); minuteur.unref?.(); return true; },
    arreter() { clearTimeout(minuteur); minuteur = null; },
  };
}
