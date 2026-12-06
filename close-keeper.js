/* close-keeper.js -- the server keeper that CLOSES finished weeks and months (Phil 2026-11-14: "utilise deja le keeper qu'on a", item 3).
 *   closeEpoch(e) is PUBLIC on the holders vault V (weeks of the hearts' clock), the monthly lock rewards R and the weekly lock rewards R2.
 *   Until a period is closed nobody can claim it, and nobody else closes it. Closing moves no token: it fixes that period's pot.
 * 2026-11-19 (the holders vault V3 pack is live; lead order for 2026-11-25 and every week): on each week's FIRST DAY, in this order:
 *   (0) the hearts' price is refreshed first when it is older than `prixAgeMaxS` (rafraichirPrix = the hearts price keeper's own round:
 *       a refresh sent = this round stops, the next one reads the fresh price); (1) V2.closeEpoch(prev), only while V2 has a finished week
 *       open; (2) V3.closeEpoch(prev), from V3's START_EPOCH (read); (3) G.photo(cur) (G of V3: it refuses without V3's close of prev, so it
 *       waits for (2)), then the earlier guarantee's photo; (4) V3.feedContest(), only inside its first-day window, after (2). Then R and the
 *   weekly R2s (THE weekly lock rewards and the earlier ones). Then the hearts contest's public triggers for its FUNDED rounds:
 *   submit(block) in the day after the week (each registered, hearted, not submitted block whose creator is eligible, read), settleA(w)
 *   after it, armDraw(w), drawB(w) after its target block, close(w). Each one is read first and skipped when not due.
 * WHAT IT DOES, AND NOTHING ELSE:
 *   - WITHOUT a key, or with a key whose address is not the gas-only keeper named by the caller (the buyback keeper of its record):
 *     nothing (OFF, and why; the key value is never shown, logged or returned).
 *   - WITH it: every `intervalleMs` it reads, for each target, the period that may be closed (decider*, pure), waits `margeS` after the
 *     end the contract itself requires (so a late play or count is not cut), SIMULATES the call by eth_call from the key's address
 *     and sends ONE transaction per round at most, only if the simulation passes. A refused simulation means "not yet": never a failure.
 *   - ONLY EVER: closeEpoch(uint256) to V, V3, R or an R2; photo(uint256) to a guarantee; feedContest() to V3; mark(address) (a block
 *     registered this week, only when its hearts since registration grew: deciderMarques), submit(address),
 *     settleA(uint256), armDraw(uint256), drawB(uint256), close(uint256) to the contest — value 0, the given chain, gas <= gasMaxParTx,
 *     fee <= maxFeeWei; verifierEnvoi() throws BEFORE the signature otherwise. Every one is a PUBLIC trigger whose effects (what is paid,
 *     to whom) the contract fixes: it never sends ETH or a token, never calls claim / fund / markPlayed / anything else.
 *   - The same key runs the buyback and Spin keepers: every send goes through `exclusif` (one shared lock), so no nonce is taken twice.
 *   - STOP after `echecsMax` failures in a row (a mined revert, a send refused, a tx never included), until a restart. */
import { selecteur, topic } from './keccak.js';
import { adresseDe } from './signeur-secp256k1.js';
import { signerEip1559 } from './tx-eip1559.js';
import { lireInclusion } from './inclusion-tx.js';
import { simRefusee } from './simulation-lue.js';

export const SEL_CLOSE = selecteur('closeEpoch(uint256)').toLowerCase();
/* 2026-11-19: gas cap 1.2 M (drawB walks up to 64 entrants, each an eligibility read); fee cap unchanged */
export const BORNES_DEFAUT = Object.freeze({ intervalleMs: 600000, gasMaxParTx: 1200000n, maxFeeWei: 2000000000n, prioWeiMax: 1000000n,
  echecsMax: 3, inclusionMaxMs: 120000, margeS: 3600n, regardV: 4n, prixAgeMaxS: 18000n, regardContest: 4n, fenetreLogs: 9000, fenetresParTour: 20 });

const ADR = /^0x[0-9a-f]{40}$/;
const bas = (x) => String(x == null ? '' : x).toLowerCase();
const adr = (x) => (ADR.test(bas(x)) ? bas(x) : null);
const liste = (x) => [...new Set((Array.isArray(x) ? x : [x]).map(adr).filter(Boolean))];
const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const mot = (h, i = 0) => { const m = String(h || '').replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
const msg = (e) => String((e && e.message) || e).slice(0, 240);
export const donneesClose = (e) => SEL_CLOSE + u(e);
/* 2026-11-18 (Phil: the price guarantee): photo(uint256) on a guarantee G, in the first day of each week (the contract refuses it after).
   Moves no token: it fixes the week's $15 need in TBLOCK. */
export const SEL_PHOTO = selecteur('photo(uint256)').toLowerCase();
export const donneesPhoto = (e) => SEL_PHOTO + u(e);
/* 2026-11-19: V3's feedContest() (no argument) and the hearts contest's public triggers */
export const SEL_FEED = selecteur('feedContest()').toLowerCase();
/* 2026-12-01 (Phil: "if a holder does not claim, it goes back to the holders vault: check it works"): a week's unclaimed TBLOCK stays
 *   RESERVED until someone calls the vault's PUBLIC release(e) after closedAt + CLAIM_WINDOW; until then free() (the base of every next
 *   budget) leaves it out. Read on Base 01/12: the hearts vault 0x6c80…afc0 held 1,018,074 TBLOCK reserved for weeks 0 and 1, and no
 *   keeper called release. release moves no token: it only frees the leftover for the next weeks (TBlockVaultV2.sol release()). */
export const SEL_RELEASE = selecteur('release(uint256)').toLowerCase();
/** pure: the weeks of a holders vault whose leftover may be released now. epochs = [{ e, budget, paid, closedAt, closed, released }]
 *  (as read); claimWindowS read on the vault; a week is released once its window is over by margeS, only if something is left. */
export function deciderRelease({ epochs, claimWindowS, maintenantS, margeS = 0n }) {
  const out = [];
  for (const x of epochs || []) {
    if (!x || !x.closed || x.released || x.budget === null || x.paid === null || x.closedAt === null) continue;
    if (BigInt(x.budget) <= BigInt(x.paid)) continue;
    if (BigInt(maintenantS) < BigInt(x.closedAt) + BigInt(claimWindowS) + BigInt(margeS)) continue;
    out.push(x.e);
  }
  return out;
}
/* 2026-11-21: mark(address) too — the contest counts a registered block's hearts ONLY once mark() wrote them during its week
   (regs.hearts); without it every block had 0 hearts and submit refused NoHearts. Public, anyone, moves no token. */
export const SEL_CONTEST = Object.freeze({ mark: selecteur('mark(address)').toLowerCase(), submit: selecteur('submit(address)').toLowerCase(), settleA: selecteur('settleA(uint256)').toLowerCase(),
  armDraw: selecteur('armDraw(uint256)').toLowerCase(), drawB: selecteur('drawB(uint256)').toLowerCase(), close: selecteur('close(uint256)').toLowerCase() });
export const TOPIC_REGISTERED = bas(topic('Registered(uint256,address,address,uint256,uint256)'));
export const donneesContest = (quoi, x) => {
  if (!SEL_CONTEST[quoi]) throw new Error('not a contest trigger: ' + quoi);
  if (quoi === 'submit' || quoi === 'mark') { const a = adr(x); if (!a) throw new Error(quoi + ' takes a block address'); return SEL_CONTEST[quoi] + a.slice(2).padStart(64, '0'); }
  return SEL_CONTEST[quoi] + u(x);
};

/** Pure, prize A: the blocks registered THIS week whose hearts since registration (likesOf - base, read) exceed what the contest has
 *  written (regs.hearts). Only those get mark(block): a block with nothing new costs no gas. */
export function deciderMarques({ courant, inscrits = [] }) {
  const out = [];
  for (const r of inscrits) {
    if (BigInt(r.week) !== BigInt(courant)) continue;
    const vus = BigInt(r.likes) - BigInt(r.base);
    if (vus > BigInt(r.hearts)) out.push(r.b);
  }
  return out;
}

/** Pure, G: photograph the current week once, inside the contract's first-day window (minus a safety minute) */
export function deciderPhoto({ courant, debut, dejaPhoto, maintenantS, fenetreS = 86400n }) {
  if (dejaPhoto) return { appeler: false, pourquoi: 'week ' + courant + ' already photographed' };
  if (BigInt(maintenantS) < BigInt(debut)) return { appeler: false, pourquoi: 'week ' + courant + ' has not started' };
  if (BigInt(maintenantS) >= BigInt(debut) + BigInt(fenetreS) - 60n) return { appeler: false, pourquoi: 'week ' + courant + ': the photo window is over (no guarantee this week)' };
  return { appeler: true, periode: BigInt(courant) };
}

/** Pure, R and R2 (periods in order): close nextEpochToClose once it is over, plus the contract's grace, plus margeS. */
export function deciderEnOrdre({ prochain, courant, fin, graceS, maintenantS, margeS }) {
  const p = BigInt(prochain), c = BigInt(courant);
  if (p >= c) return { appeler: false, pourquoi: 'period ' + p + ' is the current one' };
  if (BigInt(maintenantS) < BigInt(fin) + BigInt(graceS) + BigInt(margeS)) return { appeler: false, pourquoi: 'period ' + p + ' ended, waiting for its grace and margin' };
  return { appeler: true, periode: p };
}

/** Pure, V (any order): the oldest of the last `regard` finished weeks not closed yet, once its end + margeS has passed.
 *   semaines = [{ e, ferme, fin }] for e = courant - regard .. courant - 1 (read on chain). */
export function deciderV({ semaines, maintenantS, margeS }) {
  for (const s of [...semaines].sort((a, b) => (BigInt(a.e) < BigInt(b.e) ? -1 : 1))) {
    if (s.ferme) continue;
    if (BigInt(maintenantS) < BigInt(s.fin) + BigInt(margeS)) return { appeler: false, pourquoi: 'week ' + s.e + ' ended, waiting for the margin' };
    return { appeler: true, periode: BigInt(s.e) };
  }
  return { appeler: false, pourquoi: 'no finished week left open' };
}

/** Pure, V3.feedContest(): only in the first FEED_WINDOW of the current week (minus a safety minute), after V3's close of the previous
 *  week (fermeturePendante = a V3 close still due this round), from START_EPOCH, once the contract's cooldown has passed. */
export function deciderFeed({ courant, start, debut, maintenantS, dernierFeed, cooldownS, fenetreS = 86400n, fermeturePendante = false }) {
  const t = BigInt(maintenantS);
  if (fermeturePendante) return { appeler: false, pourquoi: 'the vault closes the previous week first (players first)' };
  if (BigInt(courant) < BigInt(start)) return { appeler: false, pourquoi: 'week ' + courant + ' is before the vault start' };
  if (t < BigInt(debut)) return { appeler: false, pourquoi: 'week ' + courant + ' has not started' };
  if (t >= BigInt(debut) + BigInt(fenetreS) - 60n) return { appeler: false, pourquoi: 'week ' + courant + ': the feed window (first day) is over' };
  if (BigInt(dernierFeed) !== 0n && t < BigInt(dernierFeed) + BigInt(cooldownS)) return { appeler: false, pourquoi: 'fed already, cooldown running' };
  return { appeler: true };
}

/** Pure, the hearts contest, round w (rounds(w) read: funded, aDone, bDone, closed, drawTarget). The due triggers, in order; none for a
 *  round never funded (nothing to pay or return) or closed. aSoumettre = the registered blocks of week w with hearts, not submitted, whose
 *  creator is eligible now (read). */
export function deciderContest({ w, round, fin, maintenantS, bloc, claimPeriodS, returnAfterS, aSoumettre = [] }) {
  const t = BigInt(maintenantS), f = BigInt(fin), r = round;
  if (!r || BigInt(r.funded) === 0n) return [];
  if (r.closed) return [];
  const out = [];
  if (t >= f && t < f + BigInt(claimPeriodS)) for (const b of aSoumettre) out.push({ quoi: 'submit', x: b, w });
  if (t >= f + BigInt(claimPeriodS) && !r.aDone) out.push({ quoi: 'settleA', x: w, w });
  if (r.aDone && !r.bDone && BigInt(r.drawTarget) === 0n) out.push({ quoi: 'armDraw', x: w, w });
  if (!r.bDone && BigInt(r.drawTarget) !== 0n && BigInt(bloc) > BigInt(r.drawTarget)) out.push({ quoi: 'drawB', x: w, w });
  if ((r.aDone && r.bDone) || t >= f + BigInt(returnAfterS)) out.push({ quoi: 'close', x: w, w });
  return out;
}

/** throws BEFORE any signature unless tx is exactly one of the admitted public triggers to its admitted target:
 *  closeEpoch(uint256) to `cibles`; photo(uint256) to `garantie` (one address or a list); feedContest() to `vaultFeed`; the contest's
 *  submit(address) / settleA / armDraw / drawB / close(uint256) to `contest`. */
export function verifierEnvoi(tx, { cibles, chainId, bornes = BORNES_DEFAUT, garantie = null, vaultFeed = null, contest = null, vaults = null }) {
  const ok = liste(cibles), G = liste(garantie), VF = adr(vaultFeed), C = adr(contest), VS = liste(vaults);
  const d = bas(tx.data), to = bas(tx.to);
  if (VS.includes(to) && d.startsWith(SEL_RELEASE)) {
    /* 01/12: release(uint256) to a HOLDERS VAULT only (never to R, R2, a guarantee or the contest) */
    if (d.length !== 10 + 64) throw new Error('close keeper: release takes one week number');
  } else if (G.includes(to)) {
    /* a guarantee takes photo(uint256) and nothing else (never closeEpoch, never a claim / fund / returnToVault) */
    if (!d.startsWith(SEL_PHOTO) || d.length !== 10 + 64) throw new Error('close keeper: only photo(uint256) is ever sent to the guarantee');
  } else if (C && to === C) {
    const quoi = Object.keys(SEL_CONTEST).find((k) => d.startsWith(SEL_CONTEST[k]));
    if (!quoi || d.length !== 10 + 64) throw new Error('close keeper: only mark / submit / settleA / armDraw / drawB / close are ever sent to the contest');
    if ((quoi === 'submit' || quoi === 'mark') && !/^0{24}/.test(d.slice(10))) throw new Error('close keeper: ' + quoi + ' takes an address');
  } else {
    if (!ok.includes(to)) throw new Error('close keeper: destination is not V, R, R2, a guarantee or the contest');
    const feed = VF && to === VF && d === SEL_FEED;
    if (!feed && (!d.startsWith(SEL_CLOSE) || d.length !== 10 + 64)) throw new Error('close keeper: only closeEpoch(uint256) (and feedContest() to the vault V3) is ever sent');
  }
  if (BigInt(tx.value || 0) !== 0n) throw new Error('close keeper: value must be 0');
  if (BigInt(tx.chainId) !== BigInt(chainId)) throw new Error('close keeper: wrong chain');
  if (BigInt(tx.gas) > BigInt(bornes.gasMaxParTx)) throw new Error('close keeper: gas above the cap');
  if (BigInt(tx.maxFeePerGas) > BigInt(bornes.maxFeeWei)) throw new Error('close keeper: fee above the cap');
  return true;
}

/**
 * vault = V (V2, hearts), vaultV3 = V3 (games, its feedContest too), horloge = the hearts contract whose currentEpoch()/epochEnd(e) are
 * both vaults' weeks, mensuel = R, hebdo = R2 (one address or a list), garantie = the guarantee(s) (one or a list, G of V3 first),
 * contest = the hearts contest (contestBloc = its creation block, where its Registered logs start); each or null;
 * rafraichirPrix = async () => ({ fait }) the hearts price keeper's round (null: never refreshed from here);
 * chaine = chain id; keeperAttendu = the only address this keeper may run as; cle from process.env only; rpc reads; rpcEnvoi sends;
 * exclusif(fn) = the lock shared with the other keepers on the same key.
 */
export function creerKeeperClose({ cle = null, vault = null, vaultV3 = null, horloge = null, mensuel = null, hebdo = null, garantie = null, contest = null,
  contestBloc = 0, rafraichirPrix = null, chaine = null, keeperAttendu = null, rpc = null, rpcEnvoi = null, journal = () => {}, bornes: bIn = {},
  maintenant = () => Date.now(), exclusif = (fn) => fn(), desactive = null } = {}) {
  const bornes = { ...BORNES_DEFAUT, ...bIn };
  const off = (pourquoi) => ({ etat: () => ({ etat: 'OFF', pourquoi, adresse: null }), tour: async () => ({ fait: false, pourquoi }), demarrer: () => false, arreter: () => {} });
  if (desactive) return off(String(desactive));
  const V = adr(vault), V3 = adr(vaultV3), L = adr(horloge), R = adr(mensuel), R2s = liste(hebdo), Gs = L ? liste(garantie) : [], C = L && V3 ? adr(contest) : null;
  const cibles = [V && L ? V : null, V3 && L ? V3 : null, R, ...R2s].filter(Boolean);
  if (!cibles.length) return off('no rewards contract is named: nothing is closed');
  if (!cle) return off('no keeper key is set: the server closes nothing (anyone may close from the app)');
  if (!adr(keeperAttendu)) return off('no gas-only keeper address is named: nothing is closed');
  if (typeof rpc !== 'function') return off('no RPC reader');
  let moi;
  try { moi = bas(adresseDe(cle)); } catch (_) { return off('the keeper key is malformed (its value is never shown)'); }
  if (moi !== adr(keeperAttendu)) return off('the keeper key is not the gas-only keeper ' + adr(keeperAttendu) + ': nothing is closed');
  const envoi = typeof rpcEnvoi === 'function' ? rpcEnvoi : rpc;
  const chainId = Number(chaine);
  const VF = V3 && L ? V3 : null;
  const st = { etat: 'ON', adresse: moi, cibles, chaineVue: false, enVol: null, echecsSuite: 0, arret: null, graceR2: {}, v3: null, c: null,
    regs: new Map(), regCurseur: null,
    compteurs: { tours: 0, envois: 0, inclus: 0, reverts: 0, refusSimulation: 0, lecturesRatees: 0, envoisRefuses: 0, nonInclus: 0, prixRafraichi: 0 }, dernier: null, attente: {}, erreurs: [] };
  let minuteur = null, enCours = false;
  const erreur = (t) => { st.erreurs.push({ a: new Date(maintenant()).toISOString(), t }); if (st.erreurs.length > 20) st.erreurs.shift(); journal('[close-keeper] ' + t); };
  const echec = (t) => { st.echecsSuite += 1; erreur(t); if (st.echecsSuite >= bornes.echecsMax) { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi: st.echecsSuite + ' failures in a row: stopped until a restart' }; erreur(st.arret.pourquoi); } };
  const lit = async (to, sig, args = '', i = 0) => { const r = mot(await rpc('eth_call', [{ to, data: selecteur(sig) + args }, 'latest']), i); if (r === null) throw new Error(sig + ' not read'); return r; };
  const brut = async (to, sig, args = '') => rpc('eth_call', [{ to, data: selecteur(sig) + args }, 'latest']);

  /* the weeks of one vault: the last `regardV` finished ones, from its first (0 for V2, START_EPOCH for V3) */
  async function semainesVault(X, cur, debut) {
    const semaines = [];
    for (let e = cur > bornes.regardV ? cur - bornes.regardV : 0n; e < cur; e++) {
      if (e < debut) continue;
      const ferme = mot(await brut(X, 'epochs(uint256)', u(e)), 3); if (ferme === null) throw new Error('epochs not read');
      semaines.push({ e, ferme: ferme === 1n, fin: await lit(L, 'epochEnd(uint256)', u(e)) });
    }
    return semaines;
  }
  /* the Registered logs of the contest, read forward from its creation block, at most fenetresParTour windows per round (kept) */
  async function lireInscrits() {
    const tete = BigInt(await rpc('eth_blockNumber', []));
    if (st.regCurseur === null) st.regCurseur = BigInt(contestBloc || 0) > 0n ? BigInt(contestBloc) - 1n : tete - 1n;
    for (let k = 0; k < bornes.fenetresParTour && st.regCurseur < tete; k++) {
      const de = st.regCurseur + 1n, a = de + BigInt(bornes.fenetreLogs) - 1n < tete ? de + BigInt(bornes.fenetreLogs) - 1n : tete;
      const x = await rpc('eth_getLogs', [{ fromBlock: '0x' + de.toString(16), toBlock: '0x' + a.toString(16), address: C, topics: [TOPIC_REGISTERED] }]);
      if (!Array.isArray(x)) throw new Error('eth_getLogs (contest) did not answer a list');
      for (const l of x) {
        if (bas(l.address) !== C || !Array.isArray(l.topics) || bas(l.topics[0]) !== TOPIC_REGISTERED || l.topics.length < 4) continue;
        const b = '0x' + String(l.topics[2]).slice(26).toLowerCase();
        st.regs.set(b, BigInt(l.topics[1])); /* an event is not a fact: regs(block) is READ before any submit */
      }
      st.regCurseur = a;
    }
    return st.regCurseur >= tete;
  }

  /* the candidates, in the order of the lead's sequence */
  async function candidats(ts, bloc) {
    const out = [];
    let cur = null, debut = null;
    if (L) {
      cur = await lit(L, 'currentEpoch()');
      const fin = await lit(L, 'epochEnd(uint256)', u(cur)), finSuiv = await lit(L, 'epochEnd(uint256)', u(cur + 1n));
      debut = fin - (finSuiv - fin);
    }
    /* (1) V2 */
    if (V && L) {
      const d = deciderV({ semaines: await semainesVault(V, cur, 0n), maintenantS: ts, margeS: bornes.margeS });
      st.attente.vault = d.pourquoi || ('week ' + d.periode);
      if (d.appeler) out.push({ cible: V, nom: 'holders vault week', e: d.periode, data: donneesClose(d.periode), prix: true });
    }
    /* (2) V3, from its START_EPOCH (read once) */
    let fermetureV3 = false;
    if (V3 && L) {
      if (!st.v3) st.v3 = { start: await lit(V3, 'START_EPOCH()'), cooldown: await lit(V3, 'FEED_COOLDOWN()'), fenetre: await lit(V3, 'FEED_WINDOW()') };
      const d = deciderV({ semaines: await semainesVault(V3, cur, st.v3.start), maintenantS: ts, margeS: bornes.margeS });
      st.attente.vaultV3 = d.pourquoi || ('week ' + d.periode);
      if (d.appeler) { fermetureV3 = true; out.push({ cible: V3, nom: 'holders vault (games) week', e: d.periode, data: donneesClose(d.periode), prix: true }); }
      /* a finished V3 week not closed because its margin has not passed is ALSO a pending close: nothing after it this round */
      if (!d.appeler && /margin/.test(String(d.pourquoi || ''))) fermetureV3 = true;
    }
    /* (2b) 01/12: each holders vault's weeks whose claim window is over: release the leftover (unclaimed) back to the vault's free
     *   balance, so the next weeks' budgets include it. All weeks since the start are read (a handful), the claim window once. */
    if (L) {
      /* ⛔ 2026-12-04: A RELEASE READ THAT FAILS SKIPS THE RELEASE, NEVER THE ROUND. Before, one unread CLAIM_WINDOW() or epochs(e) threw out
       *   of candidats(): the round sent NOTHING, the week's closes and photos included (seen in test-v3-switch). Now that vault's release
       *   waits for the next round (counted, said), and every other target goes on. The window is cached only once it was read. */
      for (const X of [V, V3].filter(Boolean)) {
        try {
          if (!st.rel) st.rel = {};
          if (!st.rel[X]) st.rel[X] = { fenetre: await lit(X, 'CLAIM_WINDOW()'), faits: new Set() };
          const epochs = [];
          for (let e = 0n; e < cur; e++) {
            if (st.rel[X].faits.has(String(e))) continue;
            const h = await brut(X, 'epochs(uint256)', u(e));
            const x = { e, budget: mot(h, 0), paid: mot(h, 1), closedAt: mot(h, 2), closed: mot(h, 3) === 1n, released: mot(h, 4) === 1n };
            if (x.released) st.rel[X].faits.add(String(e));
            epochs.push(x);
          }
          const aLiberer = deciderRelease({ epochs, claimWindowS: st.rel[X].fenetre, maintenantS: ts, margeS: 60n });
          st.attente['release:' + X] = aLiberer.length ? 'release week ' + aLiberer.join(', ') : 'nothing to release';
          for (const e of aLiberer) out.push({ cible: X, nom: (X === V ? 'holders vault' : 'holders vault (games)') + ' release of week', e, data: SEL_RELEASE + u(e) });
        } catch (e) {
          st.compteurs.lecturesRatees += 1;
          erreur('release not read on ' + X + ': ' + msg(e) + ' (the release waits, the other targets go on)');
          st.attente['release:' + X] = 'release not read: retried next round';
        }
      }
    }
    /* (3) the guarantees' photos: G of V3 after V3's close (it refuses without it), the earlier one on its own */
    for (const [i, G] of Gs.entries()) {
      const dejaPhoto = (await lit(G, 'weekNeed(uint256)', u(cur))) !== 0n;
      const dp = deciderPhoto({ courant: cur, debut, dejaPhoto, maintenantS: ts });
      const cle = i === 0 ? 'garantie' : 'garantie' + (i + 1);
      if (dp.appeler && i === 0 && V3 && fermetureV3) { st.attente[cle] = 'photo of week ' + cur + ' waits for the vault close of the previous week'; continue; }
      st.attente[cle] = dp.pourquoi || ('photo of week ' + dp.periode);
      if (dp.appeler) out.push({ cible: G, nom: 'guarantee photo of week', e: dp.periode, data: donneesPhoto(dp.periode), photo: true, prix: true });
    }
    /* (4) V3.feedContest(), first day only, after the close */
    if (VF) {
      const df = deciderFeed({ courant: cur, start: st.v3.start, debut, maintenantS: ts, dernierFeed: await lit(V3, 'lastFeedAt()'), cooldownS: st.v3.cooldown,
        fenetreS: st.v3.fenetre, fermeturePendante: fermetureV3 });
      st.attente.feed = df.pourquoi || 'feed the contest of week ' + cur;
      if (df.appeler) out.push({ cible: V3, nom: 'contest feed of week', e: cur, data: SEL_FEED, prix: true });
    }
    /* R and the R2s, in order */
    for (const [cible, nom, grace] of [[R, 'monthly lock rewards month', 0n], ...R2s.map((x) => [x, 'weekly lock rewards week', null])]) {
      if (!cible) continue;
      let g = grace;
      if (g === null) { if (st.graceR2[cible] === undefined) st.graceR2[cible] = await lit(cible, 'MARK_GRACE()'); g = st.graceR2[cible]; }
      const [p, c] = [await lit(cible, 'nextEpochToClose()'), await lit(cible, 'currentEpoch()')];
      const d = deciderEnOrdre({ prochain: p, courant: c, fin: await lit(cible, 'epochEnd(uint256)', u(p)), graceS: g, maintenantS: ts, margeS: bornes.margeS });
      st.attente[cible === R ? 'mensuel' : 'hebdo:' + cible] = d.pourquoi || (nom + ' ' + d.periode);
      if (d.appeler) out.push({ cible, nom, e: d.periode, data: donneesClose(d.periode) });
    }
    /* the hearts contest: its funded rounds, the due triggers (each read) */
    if (C) {
      if ((await lit(C, 'wired()')) !== 1n) { st.attente.contest = 'the contest is not wired to the vault'; return out; }
      if (!st.c) st.c = { claim: await lit(C, 'CLAIM_PERIOD()'), retour: await lit(C, 'RETURN_AFTER()') };
      const debutC = st.v3 ? st.v3.start : 0n;
      const n = await lit(C, 'regCount()');
      let inscritsComplets = true;
      if (n > 0n) inscritsComplets = await lireInscrits();
      const notes = [];
      /* prize A of the running week: write the new hearts of each registered block (read: regs + likesOf), one mark per block */
      const inscrits = [];
      for (const [b, wk] of st.regs) {
        if (wk !== cur) continue;
        if (!st.c.likes) st.c.likes = bas('0x' + (await lit(C, 'LIKES()')).toString(16).padStart(40, '0'));
        const rg = await brut(C, 'regs(address)', b.slice(2).padStart(64, '0'));
        const [rw, base, hearts] = [mot(rg, 0), mot(rg, 3), mot(rg, 4)];
        if (rw === null || base === null || hearts === null) continue;
        inscrits.push({ b, week: rw, base, hearts, likes: await lit(st.c.likes, 'likesOf(address)', b.slice(2).padStart(64, '0')) });
      }
      const aMarquer = deciderMarques({ courant: cur, inscrits });
      for (const b of aMarquer) out.push({ cible: C, nom: 'contest mark of week', e: cur, data: donneesContest('mark', b) });
      if (aMarquer.length) notes.push('week ' + cur + ': mark ' + aMarquer.length);
      for (let w = cur > bornes.regardContest ? cur - bornes.regardContest : 0n; w < cur; w++) {
        if (w < debutC) continue;
        const h = await brut(C, 'rounds(uint256)', u(w));
        const ws = [0, 6, 7, 8, 9].map((i) => mot(h, i));
        if (ws.some((x) => x === null)) throw new Error('contest rounds not read');
        const round = { funded: ws[0], drawTarget: ws[1], aDone: ws[2] === 1n, bDone: ws[3] === 1n, closed: ws[4] === 1n };
        const fin = await lit(L, 'epochEnd(uint256)', u(w));
        const aSoumettre = [];
        if (round.funded > 0n && !round.closed && BigInt(ts) >= fin && BigInt(ts) < fin + st.c.claim) {
          if (!inscritsComplets) notes.push('week ' + w + ': registrations still being read');
          for (const [b, wk] of st.regs) {
            if (wk !== w) continue;
            const rg = await brut(C, 'regs(address)', b.slice(2).padStart(64, '0'));
            const [rw, creator, hearts, submitted] = [mot(rg, 0), mot(rg, 2), mot(rg, 4), mot(rg, 5)];
            if (rw === null || rw !== w || hearts === null || hearts === 0n || submitted !== 0n) continue;
            const cr = '0x' + creator.toString(16).padStart(40, '0');
            if ((await lit(C, 'eligible(uint256,address)', u(w) + cr.slice(2).padStart(64, '0'))) !== 1n) continue;
            aSoumettre.push(b);
          }
        }
        const dc = deciderContest({ w, round, fin, maintenantS: ts, bloc, claimPeriodS: st.c.claim, returnAfterS: st.c.retour, aSoumettre });
        for (const k of dc) out.push({ cible: C, nom: 'contest ' + k.quoi + ' of week', e: w, data: donneesContest(k.quoi, k.x), prix: k.quoi === 'settleA' || k.quoi === 'armDraw' });
        if (dc.length) notes.push('week ' + w + ': ' + dc.map((k) => k.quoi).join(', '));
      }
      st.attente.contest = notes.join('; ') || 'nothing due';
    }
    return out;
  }

  async function suivre() {
    const v = st.enVol;
    const li = await lireInclusion([rpc, envoi], v.hash, maintenant() - v.a, bornes.inclusionMaxMs); /* 2026-12-06: inclusion-tx.js */
    if (li.mine) { st.enVol = null; journal('[close-keeper] mined, receipt not read: ' + v.hash); return; }
    const recu = li.recu || null;
    if (!recu) { if (li.nonInclus) { st.enVol = null; st.compteurs.nonInclus += 1; echec('tx ' + v.hash + ' not included after ' + bornes.inclusionMaxMs + ' ms (' + v.quoi + ')'); } return; }
    st.enVol = null;
    if (String(recu.status) === '0x1') { st.compteurs.inclus += 1; st.echecsSuite = 0; st.dernier = { a: new Date(maintenant()).toISOString(), hash: v.hash, quoi: v.quoi }; journal('[close-keeper] done ' + v.quoi + ', tx ' + v.hash); }
    else { st.compteurs.reverts += 1; echec('tx ' + v.hash + ' reverted on chain (' + v.quoi + ')'); }
  }

  /* (0) the hearts' price: older than prixAgeMaxS while a call that reads it is due -> the price keeper's round first */
  async function prixFrais(ts) {
    if (!L || typeof rafraichirPrix !== 'function') return true;
    const at = await lit(L, 'priceSetAt()');
    if (BigInt(ts) <= at || BigInt(ts) - at <= BigInt(bornes.prixAgeMaxS)) { st.attente.prix = 'fresh'; return true; }
    let r = null; try { r = await rafraichirPrix(); } catch (e) { r = null; erreur('hearts price refresh failed: ' + msg(e)); }
    if (r && r.fait) { st.compteurs.prixRafraichi += 1; st.attente.prix = 'refreshed (tx ' + (r.hash || '?') + '): the next round reads it'; return false; }
    st.attente.prix = 'stale (' + (BigInt(ts) - at) + ' s) and not refreshed: ' + String((r && r.pourquoi) || 'no answer').slice(0, 80);
    return true; /* the closes go on: a price that cannot be refreshed never blocks a close (the contracts decide what a stale price refuses) */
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
      const ts = bloc && bloc.timestamp ? BigInt(bloc.timestamp) : null, base = bloc && bloc.baseFeePerGas ? BigInt(bloc.baseFeePerGas) : null;
      const numero = bloc && bloc.number ? BigInt(bloc.number) : 0n;
      if (ts === null || base === null) { st.compteurs.lecturesRatees += 1; erreur('head not read'); return { fait: false, pourquoi: 'head not read' }; }
      let liste_;
      try { liste_ = await candidats(ts, numero); } catch (e) { st.compteurs.lecturesRatees += 1; erreur('periods not read: ' + msg(e)); return { fait: false, pourquoi: 'periods not read' }; }
      if (liste_.some((k) => k.prix)) {
        let frais = true; try { frais = await prixFrais(ts); } catch (e) { erreur('hearts price not read: ' + msg(e)); }
        if (!frais) return { fait: false, pourquoi: 'hearts price refreshed first' };
      }
      for (const k of liste_) {
        const data = k.data;
        let estime;
        try { await rpc('eth_call', [{ from: moi, to: k.cible, data }, 'latest']); estime = BigInt(await rpc('eth_estimateGas', [{ from: moi, to: k.cible, data }])); }
        catch (e) {
          if (!simRefusee(e)) { st.compteurs.lecturesRatees += 1; st.attente[k.nom] = 'simulation not run (node): ' + msg(e).slice(0, 60); continue; }   /* 06/12: a read failure is not a refusal */
          st.compteurs.refusSimulation += 1; st.attente[k.nom] = 'simulation refused: ' + msg(e).slice(0, 80); continue; }
        let prio = 0n;
        try { prio = BigInt(await rpc('eth_maxPriorityFeePerGas', [])); } catch (_) { prio = 0n; }
        if (prio > BigInt(bornes.prioWeiMax)) prio = BigInt(bornes.prioWeiMax);
        if (base + prio > BigInt(bornes.maxFeeWei)) return { fait: false, pourquoi: 'gas price above the cap' };
        const maxFee = 2n * base + prio > BigInt(bornes.maxFeeWei) ? BigInt(bornes.maxFeeWei) : 2n * base + prio;
        const gas = (estime * 12n) / 10n;
        const quoi = k.nom + ' ' + k.e;
        return await exclusif(async () => {
          const nonce = BigInt(await rpc('eth_getTransactionCount', [moi, 'pending']));
          const tx = { chainId, nonce, maxPriorityFeePerGas: prio, maxFeePerGas: maxFee, gas, to: k.cible, value: 0n, data };
          verifierEnvoi(tx, { cibles, chainId, bornes, garantie: Gs, vaultFeed: VF, contest: C, vaults: [V, V3].filter(Boolean) });
          const signe = signerEip1559(tx, cle);
          if (bas(signe.de) !== moi) throw new Error('close keeper: the signature does not recover the keeper address');
          try { await envoi('eth_sendRawTransaction', [signe.brut]); }
          catch (e) { if (!/already known|known transaction/i.test(msg(e))) { st.compteurs.envoisRefuses += 1; echec('send refused: ' + msg(e)); return { fait: false, pourquoi: 'send refused' }; } }
          st.enVol = { hash: signe.hash, quoi, a: maintenant() };
          st.compteurs.envois += 1;
          return { fait: true, hash: signe.hash, quoi };
        });
      }
      return { fait: false, pourquoi: 'nothing to close' };
    } catch (e) { erreur('round failed: ' + msg(e)); return { fait: false, pourquoi: 'round failed' }; }
    finally { enCours = false; }
  }

  return {
    /** the state the server may publish (/sante): never the key */
    etat: () => ({ etat: st.etat, adresse: st.adresse, cibles: st.cibles.slice(), garanties: Gs.slice(), contest: C, enVol: st.enVol ? { ...st.enVol } : null, echecsSuite: st.echecsSuite,
      arret: st.arret, compteurs: { ...st.compteurs }, attente: { ...st.attente }, dernier: st.dernier ? { ...st.dernier } : null, erreurs: st.erreurs.slice() }),
    tour,
    demarrer() {
      const boucle = async () => { await tour(); if (st.etat === 'ON') { minuteur = setTimeout(boucle, bornes.intervalleMs); minuteur.unref?.(); } };
      minuteur = setTimeout(boucle, 30000); minuteur.unref?.();
      return true;
    },
    arreter() { clearTimeout(minuteur); minuteur = null; },
  };
}
