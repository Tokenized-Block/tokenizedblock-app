/* keeper-agentvault.js -- the server half of the 24/7 agent (AgentVault, SPEC D:\tmp\forge-agentvault\SPEC.md sections 4.2, 4.3, 7).
 * TWO PIECES, both inert while agent-vault-deploiement.js AGENT_VAULT_FACTORY is null (serveur-web.js then creates neither):
 *
 * 1. creerIndexAgentVault: READ ONLY. The vaults, from the factory's own VaultCreated events (from the factory's creation block, never 0),
 *    and every event of those vaults (the page rebuilds its session from them, the keeper its costs). One cursor, windows of `pas` blocks,
 *    at most `fenetresParTour` windows per call, each read counted in the caller's budget. Exported / restored as JSON (the server keeps
 *    it on its volume, like the LP lock index), so a restart does not read the history again.
 *
 * 2. creerKeeperAgentVault: the keeper. WHAT IT DOES, AND NOTHING ELSE:
 *   - WITHOUT AGENT_KEEPER_KEY: nothing (OFF, and why). serveur-web.js does not even create it.
 *   - First round: checks the chain id and that the key's address IS the factory's KEEPER(); otherwise it stops and says so. The key value
 *     is never shown, logged or returned: only the address it signs as.
 *   - Every `intervalleMs` (one minute): reads the key's ETH (below `ethMinWei`: nothing is sent and `gasBas` is raised until it is
 *     refilled); advances the index; then reads state() of at most `vaultsParTour` vaults that are DUE (round-robin; a vault that is not
 *     due costs no read). For a vault that is Running, whose keeper is this key, and whose next allowed trade time has passed, it runs
 *     the SAME brain the page uses (agent-vault.js brainFromInput -> agent-bloc.js ordreAgent, seeded by the vault OWNER) on the
 *     server's own market read, builds trade(buy, amountIn, keeperMinOut, deadline, decisionHash), SIMULATES it from the key's address
 *     and sends it only if the simulation passes. A vault whose loss rule is met gets checkStop() (it can only stop).
 *   - ROUND 7, the cadence is the VAULT's (its owner set caps.cooldown, 60 s to 7 days): AT MOST ONE DECISION PER VAULT PER COOLDOWN,
 *     whatever its outcome (sent, refused by the simulation, no order). The keeper never trades faster than the vault's own cooldown
 *     and never chooses a cadence. When a vault is read and is not due, the keeper remembers when to read it again: at its next allowed
 *     trade time (at most `relireMaxMs` later, so that a loss stop is still checked every hour), or `relireInactifMs` later when it is
 *     not Running / not ours / blocked on a FINAL revert. A new event of the vault in the index (Started, CapsSet, …) makes it due at
 *     once. One transaction is in flight at a time, so many fast vaults share one send per round: slower, never faster.
 *   - ONLY EVER trade(...) or checkStop() to a vault listed from the factory's own events, value 0, gas <= gasMaxParTx, fee <= maxFeeWei:
 *     verifierEnvoi() throws BEFORE any signature otherwise. Never any other method, never ETH, never a token, never another address.
 *   - A revert is never retried within the same cooldown. A FINAL revert (agent-vault.js ERREURS_FINALES) is not retried until that
 *     vault's state changes; an unknown failure backs that vault off (1 h, 2 h, 4 h … 24 h); a send refused / a mined revert / a tx
 *     never included backs everything off (1, 2, 4 … 60 min), and `echecsMax` of them in a row stop the keeper until a restart.
 *   - Every RPC read of a round comes out of `budgetParTour`; a spent budget ends the round before anything is sent.
 *   - REVIEW7 R7-3: a Running vault whose pool price sits more than ANCHOR_ALERT_TICKS from its anchor is listed in etat().alertesAncre
 *     (a status flag for /sante; it sends nothing and stops nothing).
 *   - The brain's inputs (hashed into decisionHash) are kept in memory, bounded, so the page can replay a trade.
 *   - 2026-11-23 (Phil: "every agent runs 24/7 with Buy and hold"): a vault whose OWNER signed sell rules (agent-vault-strategie.js,
 *     given here as `strategie(vault)`) with strategy "hold" does not run the brain: its decision is agent-vault.js holdFromInput (the
 *     browser's ordreGarde on the vault's one stock): it buys its USDC once, in chunks within the per-trade cap, then holds; it SELLS
 *     everything (one capped chunk per decision) at the signed sell-loss or take-profit against the price it paid (the session's cost),
 *     and after a sale it never buys again until a new Started event. The input it hashes is version 2 (the rules it used, and whether it
 *     already sold since the Start), so verifyTrade replays it. The sell still goes through the vault's own trade() and caps: nothing
 *     else is ever sent. A vault with no signed rules runs the brain, exactly as before. */
import { adresseDe } from './signeur-secp256k1.js';
import { sporeTimingGate } from './spore-timing.js';
/** a Spore's trade held back by its timing is asked again this often */
const MOMENT_RELIRE_MS = 5 * 60000;
import { signerEip1559 } from './tx-eip1559.js';
import { lireInclusion } from './inclusion-tx.js';
import { SEL, TOPIC, POOL_SEL, LIMITS, ANCHOR_ALERT_TICKS, calldata, assertKeeperCalldata, decodeState, decodeAddress, decodeLog, rebuildSession, lossHit, erreurDuRevert,
  decisionInput, decisionHash, brainFromInput, tradeArgs, anchorAlert, MAX_U64, holdInput, holdFromInput, soldSinceStart, soldInCycle, STRATEGY_BOUNDS, COPY,
  liquidityInput, liquidityFromInput, isLiquidityHash, DEC_STOCK } from './agent-vault.js';
/* v1.7 (2026-12-01): spore.js LIQ_MAX_BPS (a liquidity sale is worth at most max(need, 1 USDC) + 5 %), checked again here */
const LIQ_MAX_BPS = 10500n, MIN_TRADE_USDC_LIQ = 1000000n;
/* review F4: the market row may not differ from the vault's own TWAP price by more than this, for a sale for a Spore */
export const LIQ_PRICE_DEV_BPS = 300;
/* review (MEDIUM): no HOLD buy for 24 h after the vault's last trade was a sale for its Spore's cash (read from its own trades: survives a restart) */
export const LIQ_HOLD_PAUSE_S = 86400;
export const REFUS_MARCHE_MS = 15 * 60000;
/** the vault's own TWAP price per whole share (USDC), from state(): (value - idle USDC) / stock; null when unpriced or no stock */
export function prixTwap(s) { if (!s || !s.priced || !(s.stockBalance > 0n) || s.valueAtTwap <= s.usdcBalance) return null; return Number(s.valueAtTwap - s.usdcBalance) / 1e6 / (Number(s.stockBalance) / 10 ** DEC_STOCK); }

export const BORNES_DEFAUT = Object.freeze({
  intervalleMs: 60000, budgetParTour: 60, vaultsParTour: 20, gasMaxParTx: 900000n, maxFeeWei: 2000000000n, prioWeiMax: 1000000n,
  /* 01/12: 0.00005 ETH (was 0.0003). Measured on Base 01/12: a keeper tx costs 0.0000006-0.0000007 ETH, so the old floor stopped every
   *   trade (buys AND loss stops) with ~350 txs of gas left; this one still keeps ~70 txs back for the loss stops */
  ethMinWei: 50000000000000n /* 0.00005 ETH */, echecsMax: 5, inclusionMaxMs: 180000, retardIndexMax: 50,
  reculVaultMs: 3600000, reculVaultMaxMs: 86400000, reculGlobalMs: 60000, reculGlobalMaxMs: 3600000, decisionsGardees: 500,
  /* round 7: when a vault that is not due is read again (see the header) */
  relireInactifMs: 300000, relireMaxMs: 3600000,
});
/** the vault's own cooldown in ms, never under the contract's floor (a state that reads less is treated as the floor: slower, not faster) */
export const pasDuVault = (s) => Math.max(LIMITS.MIN_COOLDOWN, Number(s && s.caps && s.caps.cooldown) || LIMITS.MAX_COOLDOWN) * 1000;

const ADR = /^0x[0-9a-f]{40}$/;
const bas = (x) => String(x == null ? '' : x).toLowerCase();
const adr = (x) => (ADR.test(bas(x)) ? bas(x) : null);
const msg = (e) => String((e && e.message) || e).slice(0, 200);
const hex = (n) => '0x' + BigInt(n).toString(16);
const VAULT_TOPICS = [TOPIC.Deposited, TOPIC.Started, TOPIC.Paused, TOPIC.Stopped, TOPIC.CapsSet, TOPIC.KeeperSet, TOPIC.Traded, TOPIC.Withdrawn];

/* ════════ 1. the index (read only) ════════ */
export function creerIndexAgentVault({ factory = null, factoryBlock = null, pas = 2000, fenetresParTour = 5, logsMaxParVault = 5000, adressesParLecture = 50, journal = () => {} } = {}) {
  const F = adr(factory), B = Number(factoryBlock);
  const actif = !!F && Number.isSafeInteger(B) && B > 0;
  const st = { curseur: actif ? B : null, tete: null, vaults: new Map(), logs: new Map(), recus: new Map(), version: 0, fenetres: 0, erreur: null };
  let enCours = false;
  const ajouterLogs = (ls) => {
    for (const l of ls || []) {
      const a = bas(l && l.address);
      if (!st.vaults.has(a) || l.removed === true) continue;
      const liste = st.logs.get(a) || [];
      const cle = bas(l.transactionHash) + ':' + Number(BigInt(l.logIndex || 0));
      if (liste.some((x) => bas(x.transactionHash) + ':' + Number(BigInt(x.logIndex || 0)) === cle)) continue;
      liste.push({ address: a, topics: l.topics, data: l.data, blockNumber: l.blockNumber, logIndex: l.logIndex, transactionHash: l.transactionHash, ...(l.blockTimestamp != null ? { blockTimestamp: l.blockTimestamp } : {}) });
      if (liste.length > logsMaxParVault) liste.shift();
      st.logs.set(a, liste); st.version += 1;
      st.recus.set(a, (st.recus.get(a) || 0) + 1);
    }
  };
  /** advances up to `fenetresParTour` windows toward `tete`; `lire(method, params)` is the caller's budgeted reader */
  async function avancer(tete, lire) {
    if (!actif || enCours) return false;
    enCours = true;
    try {
      st.tete = Number(tete);
      for (let k = 0; k < fenetresParTour && st.curseur <= st.tete; k++) {
        const de = st.curseur, a = Math.min(st.tete, de + pas - 1);
        const crees = await lire('eth_getLogs', [{ address: F, topics: [TOPIC.VaultCreated], fromBlock: hex(de), toBlock: hex(a) }]);
        if (!Array.isArray(crees)) throw new Error('eth_getLogs answered no list');
        for (const l of crees) {
          if (bas(l.address) !== F || l.removed === true) continue;
          let e = null; try { e = decodeLog(l); } catch (_) { e = null; }
          if (!e || e.name !== 'VaultCreated' || st.vaults.has(e.vault)) continue;
          st.vaults.set(e.vault, { vault: e.vault, owner: e.owner, stock: e.stock, pool: e.pool, bloc: e.blockNumber });
          st.version += 1;
        }
        const liste = [...st.vaults.keys()];
        for (let i = 0; i < liste.length; i += adressesParLecture) {
          const ls = await lire('eth_getLogs', [{ address: liste.slice(i, i + adressesParLecture), topics: [VAULT_TOPICS], fromBlock: hex(de), toBlock: hex(a) }]);
          if (!Array.isArray(ls)) throw new Error('eth_getLogs answered no list');
          ajouterLogs(ls);
        }
        st.curseur = a + 1; st.fenetres += 1; st.version += 1;
      }
      st.erreur = null;
      return true;
    } catch (e) { st.erreur = msg(e); if (!(e && e.budget)) journal('[agentvault-index] ' + st.erreur); return false; }
    finally { enCours = false; }
  }
  return {
    actif,
    avancer,
    /** caught up: read up to `retard` blocks of the last head seen */
    ajour: (retard = 0) => actif && st.tete !== null && st.curseur > st.tete - Number(retard),
    vaults: () => [...st.vaults.values()],
    vault: (a) => st.vaults.get(bas(a)) || null,
    /** the vault of (owner, stock) seen in the factory's events, or null */
    vaultDe: (owner, stock) => [...st.vaults.values()].find((v) => v.owner === bas(owner) && v.stock === bas(stock)) || null,
    logsDe: (a) => (st.logs.get(bas(a)) || []).slice(),
    /** how many events of this vault were added since this process started (it only grows: the keeper reads a vault again when it moves) */
    recusDe: (a) => st.recus.get(bas(a)) || 0,
    version: () => st.version,
    etat: () => ({ actif, factory: F, curseur: st.curseur, tete: st.tete, vaults: st.vaults.size, fenetres: st.fenetres, erreur: st.erreur }),
    exporter: () => ({ v: 1, factory: F, curseur: st.curseur, vaults: [...st.vaults.values()], logs: Object.fromEntries(st.logs) }),
    restaurer(x) {
      if (!actif || !x || x.v !== 1 || x.factory !== F || !Number.isSafeInteger(x.curseur) || x.curseur < B) return false;
      for (const v of Array.isArray(x.vaults) ? x.vaults : []) if (adr(v.vault) && adr(v.owner) && adr(v.stock)) st.vaults.set(v.vault, v);
      for (const [a, ls] of Object.entries(x.logs || {})) if (st.vaults.has(a) && Array.isArray(ls)) st.logs.set(a, ls.slice(-logsMaxParVault));
      st.curseur = x.curseur; st.version += 1;
      return true;
    },
  };
}

/* ════════ 2. the keeper ════════ */
/** throws BEFORE any signature unless tx is exactly an admitted keeper call */
export function verifierEnvoi(tx, { vaults, chainId, bornes = BORNES_DEFAUT }) {
  if (!vaults.has(bas(tx.to))) throw new Error('keeper: destination is not a vault listed from the factory');
  if (BigInt(tx.value || 0) !== 0n) throw new Error('keeper: value must be 0');
  if (BigInt(tx.chainId) !== BigInt(chainId)) throw new Error('keeper: wrong chain');
  assertKeeperCalldata(tx.data);
  if (BigInt(tx.gas) > BigInt(bornes.gasMaxParTx)) throw new Error('keeper: gas above the cap');
  if (BigInt(tx.maxFeePerGas) > BigInt(bornes.maxFeeWei)) throw new Error('keeper: fee above the cap');
  return true;
}
/** the vault's state, as a fingerprint: a FINAL revert is not retried until this changes */
export const empreinte = (s) => [s.status, s.keeper, s.usdcBalance, s.stockBalance, s.base, s.tradeCount, s.caps.perTradeUsdc, s.caps.volume24hUsdc, s.caps.tradesPerDay, s.caps.slippageBps,
  s.caps.stopLossBps, s.caps.cooldown, s.caps.reverseDelay].join('|');
/** exponential backoff, capped */
export const recul = (n, pas, max) => Math.min(max, pas * 2 ** Math.max(0, n - 1));

/**
 * cle: the key (process.env.AGENT_KEEPER_KEY only, never logged); factory: agent-vault-deploiement.js; index: creerIndexAgentVault();
 *   rpc(method, params) reads (and sends unless rpcEnvoi is given); marche(): { lignes, achetables } — the server's own market read, the
 *   same mapping as the page's marche() (agent-page.js).
 */
export function creerKeeperAgentVault({ cle = null, factory = null, index = null, chainId = 8453, rpc = null, rpcEnvoi = null, marche = null,
  journal = () => {}, bornes: bIn = {}, maintenant = () => Date.now(), exclusif = (fn) => fn(), desactive = null, strategie = null, liquidite = null, apresEnvoi = null /* 2026-12-03: ({ vault, owner, buy }, estimated wei) after a send: counted to its person (spore-gas.js) */, avantAchat = null /* ({ vault, owner }) -> null, or why this BUY waits (its person used its gas for today); a sale or a stop never waits */, moment = null /* 2026-12-04: ({ vault, stock }) -> the stock's last reference read { fraicheur, gapPct, ageS } or null (spore-timing.js) */, regleObligatoire = false /* a Spore factory: no rule read = nothing decided */ } = {}) {
  const bornes = { ...BORNES_DEFAUT, ...bIn };
  const off = (pourquoi) => ({ etat: () => ({ etat: 'OFF', pourquoi, adresse: null }), tour: async () => ({ fait: false, pourquoi }), demarrer: () => false, arreter: () => {}, decision: () => null });
  if (desactive) return off(String(desactive));
  const F = adr(factory);
  if (!F) return off('the AgentVault factory is not deployed (AGENT_VAULT_FACTORY is null): nothing is called');
  if (!index || !index.actif) return off('the vault index is not active (no factory creation block): nothing is read or called');
  if (!cle) return off('no keeper key (AGENT_KEEPER_KEY, else BUYBACK_KEEPER_KEY) is set: the server trades for no vault');
  if (typeof rpc !== 'function' || typeof marche !== 'function') return off('no chain reader or market reader');
  let moi;
  try { moi = bas(adresseDe(cle)); } catch (_) { return off('the keeper key (AGENT_KEEPER_KEY, else BUYBACK_KEEPER_KEY) is malformed (its value is never shown)'); }
  const envoi = typeof rpcEnvoi === 'function' ? rpcEnvoi : rpc;
  const st = { etat: 'ON', adresse: moi, verifie: false, gasBas: false, ethWei: null, rr: 0, enVol: null, echecsSuite: 0, reculGlobalJusqua: 0, arret: null,
    parVault: new Map(), compteurs: { tours: 0, lus: 0, decisions: 0, ordres: 0, simulations: 0, refusFinaux: 0, refusMarche: 0, envois: 0, inclus: 0, reverts: 0, envoisRefuses: 0, nonInclus: 0, budgetEpuise: 0, retraitsTranche: 0, ventesArretees: 0, ventesLiquidite: 0, liquiditeRefusee: 0 },
    erreurs: [], dernier: null };
  const decisions = new Map(), alertes = new Map();
  let minuteur = null, enCours = false, apresRecu = null;   /* apresRecu: called with the real cost of the transaction in flight */
  const log = (t) => journal('[agentvault-keeper] ' + t);
  const erreur = (t) => { st.erreurs.push({ a: new Date(maintenant()).toISOString(), t }); if (st.erreurs.length > 20) st.erreurs.shift(); log(t); };
  const arreter = (pourquoi) => { st.etat = 'ARRETE'; st.arret = { a: new Date(maintenant()).toISOString(), pourquoi }; erreur(pourquoi); };
  const echecGlobal = (t) => {
    st.echecsSuite += 1; erreur(t);
    st.reculGlobalJusqua = maintenant() + recul(st.echecsSuite, bornes.reculGlobalMs, bornes.reculGlobalMaxMs);
    if (st.echecsSuite >= bornes.echecsMax) arreter(st.echecsSuite + ' send failures in a row: stopped until a restart');
  };
  /* per vault: relire = not read before this time (ms); decideA = when its last decision was taken; recus = the index's event count seen */
  const pv = (a) => { if (!st.parVault.has(a)) st.parVault.set(a, { relire: 0, decideA: null, recus: 0, bloqueSur: null, echecs: 0, jusqua: 0, dernierRefus: null }); return st.parVault.get(a); };
  /* REVIEW7 R7-3: the pool price far from the anchor of a Running vault (a flag; said once in the journal when it rises) */
  const noterAlerte = (a, s) => {
    const al = anchorAlert(s);
    if (!al.alert) { alertes.delete(a); return; }
    if (!alertes.has(a)) log(a + ': pool price ' + al.ticks + ' ticks from its anchor (flag above ' + ANCHOR_ALERT_TICKS + '; trades are refused on chain above 1000)');
    alertes.set(a, { ticks: al.ticks, depuis: (alertes.get(a) || {}).depuis || new Date(maintenant()).toISOString() });
  };
  const echecVault = (a, t) => { const v = pv(a); v.echecs += 1; v.jusqua = maintenant() + recul(v.echecs, bornes.reculVaultMs, bornes.reculVaultMaxMs); erreur(a + ': ' + t + ' (backs off ' + Math.round((v.jusqua - maintenant()) / 60000) + ' min)'); };
  const garder = (h, input, extra = null) => { decisions.set(h, { input, a: new Date(maintenant()).toISOString(), ...(extra || {}) }); while (decisions.size > bornes.decisionsGardees) decisions.delete(decisions.keys().next().value); };
  const listees = () => new Set(index.vaults().map((v) => v.vault));

  let enTraitement = null;   /* the vault the round is on (for its failure message) */
  async function tour() {
    if (st.etat !== 'ON') return { fait: false, pourquoi: st.arret ? st.arret.pourquoi : st.etat };
    if (enCours) return { fait: false, pourquoi: 'a round is running' };
    enCours = true; st.compteurs.tours += 1;
    let budget = bornes.budgetParTour;
    const lire = async (m, p) => { if (budget <= 0) { st.compteurs.budgetEpuise += 1; throw Object.assign(new Error('read budget of this round spent'), { budget: true }); } budget -= 1; return rpc(m, p); };
    try {
      if (!st.verifie) {
        const id = await lire('eth_chainId', []);
        if (BigInt(id) !== BigInt(chainId)) { arreter('the node serves chain ' + BigInt(id) + ', expected ' + chainId + ': stopped'); return { fait: false, pourquoi: st.arret.pourquoi }; }
        const k = decodeAddress(await lire('eth_call', [{ to: F, data: SEL.KEEPER }, 'latest']));
        if (k !== moi) { arreter('the keeper key signs as ' + moi + ', the factory\'s KEEPER() is ' + k + ': nothing is called'); return { fait: false, pourquoi: st.arret.pourquoi }; }
        st.verifie = true;
        log('on: keeper ' + moi + ', factory ' + F);
      }
      /* (1) the transaction in flight */
      if (st.enVol) {
        const v = st.enVol;
        /* 2026-12-06 (inclusion-tx.js): a failed read is not an absent receipt; past the window the tx itself decides */
        const li = await lireInclusion([lire], v.hash, maintenant() - v.a, bornes.inclusionMaxMs);
        if (li.mine) { st.enVol = null; apresRecu = null; log(v.methode + ' mined on ' + v.to + ', receipt not read: tx ' + v.hash); return { fait: false, pourquoi: 'mined, receipt not read' }; }
        const recu = li.recu || null;
        if (!recu) {
          if (!li.nonInclus) return { fait: false, pourquoi: 'waiting for the transaction in flight' };
          if (v.liq && liquidite && typeof liquidite.rouvrir === 'function') { try { liquidite.rouvrir(v.to, { id: v.liq.id }); } catch (_) { /* memory only */ } }
          st.enVol = null; st.compteurs.nonInclus += 1; echecGlobal(v.methode + ' on ' + v.to + ' tx ' + v.hash + ' not included after ' + bornes.inclusionMaxMs + ' ms');
        } else {
          st.enVol = null;
          if (apresRecu) { try { apresRecu(BigInt(recu.gasUsed) * BigInt(recu.effectiveGasPrice) + BigInt(recu.l1Fee || 0)); } catch (_) { /* the estimate stays */ } apresRecu = null; }
          if (String(recu.status) === '0x1') { st.compteurs.inclus += 1; st.echecsSuite = 0; st.dernier = { ...v, mine: true }; log(v.methode + ' mined on ' + v.to + ' tx ' + v.hash);
            /* v1.7: a liquidity sale included: the board holds that vault's USDC for its Spore until the body pulls it */
            if (v.liq && liquidite && typeof liquidite.vendu === 'function') { try { liquidite.vendu(v.to, { id: v.liq.id, hash: v.hash, amountIn: v.liq.amountIn, usdc: v.liq.usdc }); } catch (_) { /* the board is memory only */ } } }
          else if (v.liq && liquidite && typeof liquidite.rouvrir === 'function') { try { liquidite.rouvrir(v.to, { id: v.liq.id }); } catch (_) { /* memory only */ } }
          else { st.compteurs.reverts += 1; echecVault(v.to, 'mined revert tx ' + v.hash); echecGlobal(v.methode + ' tx ' + v.hash + ' reverted on chain'); }
        }
        if (st.etat !== 'ON') return { fait: false, pourquoi: st.etat };
      }
      if (maintenant() < st.reculGlobalJusqua) return { fait: false, pourquoi: 'backing off after a failure until ' + new Date(st.reculGlobalJusqua).toISOString() };
      /* (2) the key's gas: low = nothing sent, the flag raised (it resumes once refilled) */
      st.ethWei = BigInt(await lire('eth_getBalance', [moi, 'latest']));
      const avant = st.gasBas;
      st.gasBas = st.ethWei < BigInt(bornes.ethMinWei);
      if (st.gasBas) { if (!avant) erreur('the keeper key holds ' + st.ethWei + ' wei, under ' + bornes.ethMinWei + ': nothing is sent until it is refilled'); return { fait: false, pourquoi: 'keeper ETH low' }; }
      if (avant) log('keeper ETH refilled: trading resumes');
      /* (3) the vaults, from the factory's own events */
      const tete = Number(BigInt(await lire('eth_blockNumber', [])));
      await index.avancer(tete, lire);
      if (!index.ajour(bornes.retardIndexMax)) return { fait: false, pourquoi: 'the vault index is catching up (' + JSON.stringify(index.etat()) + ')' };
      /* (4) the vaults that are DUE, round-robin: at most vaultsParTour state() reads a round; a vault that is not due costs none */
      const nowMs = maintenant(), nowSec = Math.floor(nowMs / 1000);
      const liste = index.vaults(), autorisees = listees();
      let marcheLu = null, lusCeTour = 0, i = 0;
      const raisons = [];
      for (; i < liste.length && lusCeTour < bornes.vaultsParTour; i++) {
        const V = liste[(st.rr + i) % liste.length], v = pv(V.vault);
        if (nowMs < v.jusqua) continue;
        /* a new event of this vault (Started, CapsSet, Traded, …) makes it due at once; its decision is still held to one per cooldown below */
        const recus = typeof index.recusDe === 'function' ? index.recusDe(V.vault) : 0;
        if (recus !== v.recus) { v.recus = recus; v.relire = 0; }
        /* v1.7: a NEW liquidity request on this vault (from its own Spore body) makes it due at once; the vault's own cadence still applies */
        let dem = null;
        try { dem = liquidite && typeof liquidite.pour === 'function' ? liquidite.pour(V.vault) : null; } catch (_) { dem = null; }
        if (dem && dem.etat === 'open' && v.demVue !== dem.id) { v.demVue = dem.id; v.relire = 0; }
        if (nowMs < v.relire) continue;
        enTraitement = V.vault;
        /* 2026-12-06 (live: "round failed: short answer" 3 times in 8 min on the v3 factory): one vault whose state() comes back short or
         *   unread is skipped for a minute; the round goes on to the next vault instead of failing for all of them */
        let s;
        try { s = decodeState(await lire('eth_call', [{ to: V.vault, data: SEL.state }, 'latest'])); }
        catch (e) {
          if (e && e.budget) throw e;
          lusCeTour += 1; st.compteurs.etatsNonLus = (st.compteurs.etatsNonLus || 0) + 1; v.relire = nowMs + 60000;
          st.dernierNonLu = { a: new Date(nowMs).toISOString(), vault: V.vault, why: msg(e).slice(0, 80) };
          continue;
        }
        lusCeTour += 1; st.compteurs.lus += 1;
        noterAlerte(V.vault, s);
        if (s.status !== 1 || s.keeper !== moi) { v.relire = nowMs + bornes.relireInactifMs; continue; }
        if (v.bloqueSur !== null && v.bloqueSur === empreinte(s)) { v.relire = nowMs + bornes.relireInactifMs; continue; }
        v.bloqueSur = null;
        const pas = pasDuVault(s); /* the VAULT's own cooldown (its owner's setting), in ms */
        /* the loss rule met between trades: record the stop (checkStop can only stop) */
        if (lossHit(s)) {
          v.relire = nowMs + pas;
          const r = await envoyer(V.vault, calldata.checkStop(), 'checkStop', lire, s, autorisees);
          if (r) { st.rr = (st.rr + i + 1) % liste.length; return r; }
          continue;
        }
        /* v1.7 (Phil: "if needed sell stocks for cash"): its OWN Spore body asked for cash. A real sell through trade() and the vault's caps,
         *   sized by liquidityFromInput (request + 1.5 %), refused above max(need, 1 USDC) + 5 %, only when the vault allows a sell now. */
        if (dem && dem.etat === 'open') {
          const capOk = BigInt(dem.cap) <= ((BigInt(dem.need) > MIN_TRADE_USDC_LIQ ? BigInt(dem.need) : MIN_TRADE_USDC_LIQ) * LIQ_MAX_BPS) / 10000n;
          if (bas(dem.body) !== V.owner || !capOk || BigInt(dem.usdc) < MIN_TRADE_USDC_LIQ) { st.compteurs.liquiditeRefusee += 1; raisons.push(V.vault + ': liquidity request refused (not from its owner, or unbounded)'); }
          else {
            const attL = s.lastDir !== 0 && s.lastDir !== 2 ? s.nextReverseAt : s.nextTradeAt;
            if (BigInt(nowSec) < attL) { v.relire = Math.min(Number(attL) * 1000, nowMs + bornes.relireMaxMs); raisons.push(V.vault + ': a sale for its Spore is allowed at ' + attL); continue; }
            if (!marcheLu) {
              try { marcheLu = await marche(); } catch (e) { raisons.push('market not read: ' + msg(e)); break; }
              if (!marcheLu || !Array.isArray(marcheLu.lignes)) { marcheLu = null; raisons.push('market not read'); break; }
            }
            const rowL = marcheLu.lignes.find((l) => l.adr === V.stock) || null;
            if (!rowL || !(rowL.prix > 0)) { raisons.push(V.vault + ': no market price right now'); continue; }
            /* review F4: the row sizes the sale; a row far from the vault's own TWAP price (a bad feed) sells nothing */
            const pT = prixTwap(s);
            if (pT === null || Math.abs(Number(rowL.prix) - pT) * 10000 > pT * LIQ_PRICE_DEV_BPS) { st.compteurs.liquiditeRefusee += 1; v.relire = nowMs + bornes.relireInactifMs; raisons.push(V.vault + ': no sale for its Spore: the market price ' + rowL.prix + ' is more than 3 % from the vault\'s own price ' + pT); continue; }
            const pasL = pasDuVault(s), cranL = Math.floor(nowSec / (pasL / 1000));
            const sessionL = rebuildSession(index.logsDe(V.vault), { vault: V.vault, stock: V.stock, usdc: null });
            /* re-review (01/12): sized at the HIGHER of the row and the TWAP price, so a market a little under the TWAP still sells (the band
             *   was -0.45 % .. +3 %); never more units than the cap at either price */
            const rowS = { ...rowL, prix: Math.max(Number(rowL.prix), pT) };
            const inputL = liquidityInput({ tick: cranL, owner: V.owner, stock: V.stock, row: rowS, achetable: false, st: s, cost: sessionL.cost, nowSec, usdc: BigInt(dem.usdc), body: dem.body });
            const { args: aL, why: wL } = tradeArgs(liquidityFromInput(inputL), inputL, { nowSec });
            if (!aL || aL.buy) { v.relire = nowMs + bornes.relireInactifMs; raisons.push(V.vault + ': no sale for its Spore: ' + wL); continue; }
            const valeurL = BigInt(Math.floor(Number(aL.amountIn) / 1e8 * Number(rowL.prix) * 1e6));
            /* review F4: the bound is checked at the vault's own TWAP value too, and the vault keeps >= 1 USDC of stock after the sale */
            const stockVal = s.valueAtTwap - s.usdcBalance, valTwap = (aL.amountIn * stockVal) / s.stockBalance;
            if (valTwap > BigInt(dem.cap) || stockVal - valTwap < MIN_TRADE_USDC_LIQ) { st.compteurs.liquiditeRefusee += 1; raisons.push(V.vault + ': a sale for its Spore would be worth ' + valTwap + ' at its TWAP (cap ' + dem.cap + ') or leave under 1 USDC of stock'); continue; }
            if (valeurL > BigInt(dem.cap)) { st.compteurs.liquiditeRefusee += 1; raisons.push(V.vault + ': a sale for its Spore would be worth ' + valeurL + ', above its cap ' + dem.cap); continue; }
            v.decideA = nowMs; v.relire = nowMs + pasL; st.compteurs.decisions += 1;
            const hL = decisionHash(inputL);
            garder(hL, inputL, { liquidite: dem.id });
            st.compteurs.ordres += 1;
            const resL = await envoyer(V.vault, calldata.trade({ ...aL, decisionHash: hL }), 'trade', lire, s, autorisees);
            /* review LOW: a sale its simulation refused counts as a failure on the board (the 2nd one drops the request); the vault waits its cooldown */
            /* re-review (01/12): only a real refusal by the chain counts (dernierRefus set), not an RPC hiccup ("simulation not run") */
            if (!resL && pv(V.vault).dernierRefus && typeof liquidite.echec === 'function') { try { liquidite.echec(V.vault, { id: dem.id }); } catch (_) { /* memory only */ } }
            if (resL) { if (st.enVol) st.enVol.liq = { id: dem.id, amountIn: String(aL.amountIn), usdc: String(valTwap) }; st.compteurs.ventesLiquidite += 1;
              if (typeof liquidite.envoye === 'function') { try { liquidite.envoye(V.vault, { id: dem.id, hash: resL.hash }); } catch (_) { /* memory only */ } } st.rr = (st.rr + i + 1) % liste.length; return resL; }
            continue;
          }
        }
        const prochain = s.nextTradeAt < s.nextReverseAt ? s.nextTradeAt : s.nextReverseAt;
        if (prochain === MAX_U64) { v.relire = nowMs + bornes.relireInactifMs; continue; }
        /* not yet allowed by the vault: read again when it is (within relireMaxMs, so that a loss stop is still checked) */
        if (BigInt(nowSec) < prochain) { v.relire = Math.min(Number(prochain) * 1000, nowMs + bornes.relireMaxMs); continue; }
        /* one decision per vault per cooldown, even if a new event made it due sooner */
        if (v.decideA !== null && nowMs < v.decideA + pas) { v.relire = v.decideA + pas; continue; }
        if (!marcheLu) {
          try { marcheLu = await marche(); } catch (e) { raisons.push('market not read: ' + msg(e)); break; }
          if (!marcheLu || !Array.isArray(marcheLu.lignes)) { marcheLu = null; raisons.push('market not read'); break; }
        }
        /* the decision is counted BEFORE anything is sent: never taken again within this vault's cooldown, whatever happens next */
        v.decideA = nowMs; v.relire = nowMs + pas; st.compteurs.decisions += 1;
        const cran = Math.floor(nowSec / (pas / 1000)); /* the decision slot: the hour index at a 3600 s cooldown, as before round 7 */
        const row = marcheLu.lignes.find((l) => l.adr === V.stock) || null;
        if (!row || !(row.prix > 0)) { raisons.push(V.vault + ': no market price right now'); continue; }
        const session = rebuildSession(index.logsDe(V.vault), { vault: V.vault, stock: V.stock, usdc: null });
        /* the owner's signed sell rules, when there are any: "hold" runs the hold rule, anything else (none, "active") the brain */
        let regle = null;
        try { regle = typeof strategie === 'function' ? strategie(V.vault) : null; } catch (_) { regle = null; }
        const hold = !!regle && regle.strategy === 'hold';
        /* 2026-12-02: a Spore's vault is tended only with its Spore's rule: while the body is not read yet, no decision is taken or counted */
        if (regleObligatoire && !hold) { v.decideA = null; v.relire = nowMs + bornes.intervalleMs; st.compteurs.decisions -= 1; raisons.push(V.vault + ': its Spore is not read yet'); continue; }
        const vendu = () => (hold && Number(regle.restS) > 0
          ? soldInCycle(session, { nowSec, lastTradeAt: s.lastTradeAt, restS: regle.restS, holds: s.stockBalance > 0n && (!s.priced || s.valueAtTwap - s.usdcBalance >= 100000n) }) : soldSinceStart(session));
        const champs = { tick: cran, owner: V.owner, stock: V.stock, row, achetable: !!(marcheLu.achetables && marcheLu.achetables.has(V.stock)), st: s, cost: session.cost, nowSec };
        let input = hold ? holdInput({ ...champs, rule: regle, sold: vendu() }) : decisionInput(champs);
        const r = hold ? holdFromInput(input) : brainFromInput(input);
        let { args, why } = tradeArgs(r, input, { nowSec });
        if (!args) {
          /* sold out after a sale: nothing to do until a new Start (a new event of the vault makes it due again at once) */
          if (hold && r && r.fini) v.relire = Math.max(v.relire, nowMs + bornes.relireMaxMs);
          raisons.push(V.vault + ': ' + why); continue;
        }
        /* v1.7: the USDC a liquidity sale freed is its Spore's until the body pulls it: no buy with it meanwhile */
        if (args.buy && dem && (dem.etat === 'sold' || dem.etat === 'sent')) { raisons.push(V.vault + ': its USDC is held for its Spore (sold for cash, not pulled yet)'); continue; }
        /* review (MEDIUM): after a restart the board is empty: the vault's OWN last trade says it (a LIQ1 sale less than 24 h ago: no buy) */
        if (args.buy && s.lastDir === 2 && BigInt(nowSec) < s.lastTradeAt + BigInt(LIQ_HOLD_PAUSE_S)) {
          const last = (session.trades || []).slice().sort((x, y) => (x.blockNumber - y.blockNumber) || (x.logIndex - y.logIndex)).pop();
          if (last && !last.buy && isLiquidityHash(last.decisionHash)) { raisons.push(V.vault + ': its last trade was a sale for its Spore\'s cash: no buy for 24 h'); continue; }
        }
        const dir = args.buy ? 1 : 2, attente = s.lastDir !== 0 && dir !== s.lastDir ? s.nextReverseAt : s.nextTradeAt;
        if (BigInt(nowSec) < attente) { raisons.push(V.vault + ': its next ' + (args.buy ? 'buy' : 'sell') + ' is allowed at ' + attente); continue; }
        /* 2026-12-03: one wallet pays the fees of every user: a BUY waits when its person used its share of the day */
        /* 2026-12-04 (spore-timing.js): a Spore's rule is timed: no trade while its stock's reference is frozen, a buy waits for a cheaper entry */
        if (hold && regle.timing === true && typeof moment === 'function') {
          let lu = null; try { lu = moment({ vault: V.vault, stock: V.stock }); } catch (_) { lu = null; }
          const t = sporeTimingGate({ buy: !!args.buy, read: lu, waitS: Number(regle.entryWaitS) || 0, waitingSinceS: v.attenteAchat === undefined ? null : v.attenteAchat, nowS: nowSec });
          v.attenteAchat = t.waitingSinceS;
          if (!t.go) { st.compteurs.attentesMoment = (st.compteurs.attentesMoment || 0) + 1; st.compteurs.decisions -= 1; v.decideA = null; v.relire = nowMs + MOMENT_RELIRE_MS; raisons.push(V.vault + ': ' + t.why); continue; }
        }
        if (args.buy && avantAchat) { let non = null; try { non = avantAchat({ vault: V.vault, owner: V.owner }); } catch (_) { non = null; } if (non) { st.compteurs.achatsGaz = (st.compteurs.achatsGaz || 0) + 1; raisons.push(V.vault + ': buy waits: ' + non); continue; } }
        /* 2026-11-23 (Claude's review): a hold SELL refused by the vault's PerTradeCap (its part, sized at the server's price, is worth more
         *   than the cap at the vault's own price), or by PoolShareCap, is asked again at once with a part halved, down to the $1 minimum; each
         *   try is its own decision (shrink is in its input: replayable). Still refused at the smallest part: halted on this state, with why. */
        let res = null;
        for (let k = 0; ; k++) {
          const h = decisionHash(input);
          garder(h, input, hold ? { regle: { message: regle.message, signature: regle.signature } } : null);
          st.compteurs.ordres += 1;
          res = await envoyer(V.vault, calldata.trade({ ...args, decisionHash: h }), 'trade', lire, s, autorisees);
          if (res || !(hold && !args.buy && (v.dernierRefus === 'PerTradeCap' || v.dernierRefus === 'PoolShareCap'))) break;
          if (k >= STRATEGY_BOUNDS.shrinkMax) { st.compteurs.ventesArretees += 1; log(V.vault + ': ' + COPY.holdCapHalt); raisons.push(V.vault + ': ' + COPY.holdCapHalt); break; }
          v.bloqueSur = null; st.compteurs.retraitsTranche += 1;
          input = holdInput({ ...champs, rule: regle, sold: vendu(), shrink: k + 1 });
          const a2 = tradeArgs(holdFromInput(input), input, { nowSec });
          if (!a2.args) { st.compteurs.ventesArretees += 1; log(V.vault + ': ' + COPY.holdCapHalt + ' (' + a2.why + ')'); raisons.push(V.vault + ': ' + COPY.holdCapHalt); break; }
          args = a2.args;
          log(V.vault + ': sell refused by ' + v.dernierRefus + ': asked again with a part ' + (2 ** (k + 1)) + ' times smaller');
        }
        if (res) { st.rr = (st.rr + i + 1) % liste.length; return res; }
        /* 2026-12-02 (live: a Spore's first buy of GOOGLc and NVDAc refused by TwapDivergence, then 5 h of waiting): nothing was traded, so the
         *   vault's own cooldown did not start: a Spore's vault refused by the MARKET is asked again after REFUS_MARCHE_MS */
        if (hold && Number(regle.restS) > 0 && v.dernierRefus && v.dernierRefus !== 'revert' && v.bloqueSur === null) { v.decideA = null; v.relire = nowMs + REFUS_MARCHE_MS; }
      }
      if (liste.length) st.rr = (st.rr + i) % liste.length;
      return { fait: false, pourquoi: raisons.join(' | ') || 'nothing to do' };
    } catch (e) {
      if (e && e.budget) return { fait: false, pourquoi: 'read budget of this round spent' };
      /* 06/12: which vault it was on (a "short answer" alone did not say where) */
      erreur('round failed: ' + msg(e) + (enTraitement ? ' (on ' + enTraitement + ')' : '')); return { fait: false, pourquoi: 'round failed' };
    } finally { enCours = false; enTraitement = null; }
  }

  /* simulate, then sign and send ONE call; null when nothing was sent (the reason is recorded) */
  async function envoyer(vault, data, methode, lire, s, autorisees) {
    assertKeeperCalldata(data);
    pv(vault).dernierRefus = null;
    st.compteurs.simulations += 1;
    let estime;
    try { await lire('eth_call', [{ from: moi, to: vault, data }, 'latest']); estime = BigInt(await lire('eth_estimateGas', [{ from: moi, to: vault, data }])); }
    catch (e) {
      if (e && e.budget) throw e;
      const g = erreurDuRevert(e);
      if (g && g.classe === 'FINAL') { st.compteurs.refusFinaux += 1; pv(vault).dernierRefus = g.nom; pv(vault).bloqueSur = empreinte(s); log(vault + ': ' + methode + ' refused by ' + g.nom + ' (final on this state: not retried until the vault changes)'); return null; }
      if (g) { st.compteurs.refusMarche += 1; pv(vault).dernierRefus = g.nom; log(vault + ': ' + methode + ' refused by ' + g.nom + ' (tried again after its cooldown)'); return null; }
      /* re-review (01/12): an unnamed revert is still the chain refusing (counts for a liquidity sale); a transport error is not */
      if (/revert/i.test(msg(e))) pv(vault).dernierRefus = 'revert';
      /* 2026-12-02 (live: one empty answer of the node put a Spore's first buy off for 60 min): a Spore's vault is asked again in 2 min */
      if (regleObligatoire && !/revert/i.test(msg(e))) { pv(vault).decideA = null; pv(vault).relire = maintenant() + 120000; erreur(vault + ': ' + methode + ' simulation not run: ' + msg(e) + ' (asked again in 2 min)'); return null; }
      echecVault(vault, methode + ' simulation not run: ' + msg(e)); return null;
    }
    const bloc = await lire('eth_getBlockByNumber', ['latest', false]);
    const base = bloc && bloc.baseFeePerGas ? BigInt(bloc.baseFeePerGas) : null;
    if (base === null) { erreur('head not read'); return null; }
    let prio = 0n;
    try { prio = BigInt(await lire('eth_maxPriorityFeePerGas', [])); } catch (e) { if (e && e.budget) throw e; prio = 0n; }
    if (prio > BigInt(bornes.prioWeiMax)) prio = BigInt(bornes.prioWeiMax);
    if (base + prio > BigInt(bornes.maxFeeWei)) { log('gas price above the cap: nothing sent'); return null; }
    const maxFee = 2n * base + prio > BigInt(bornes.maxFeeWei) ? BigInt(bornes.maxFeeWei) : 2n * base + prio;
    const gas = (estime * 12n) / 10n;
    return exclusif(async () => {
      const nonce = BigInt(await lire('eth_getTransactionCount', [moi, 'pending']));
      const tx = { chainId, nonce, maxPriorityFeePerGas: prio, maxFeePerGas: maxFee, gas, to: vault, value: 0n, data };
      verifierEnvoi(tx, { vaults: autorisees, chainId, bornes });
      const signe = signerEip1559(tx, cle);
      if (bas(signe.de) !== moi) throw new Error('keeper: the signature does not recover the keeper address');
      try { await envoi('eth_sendRawTransaction', [signe.brut]); }
      catch (e) {
        if (!/already known|known transaction|nonce too low/i.test(msg(e))) { st.compteurs.envoisRefuses += 1; echecGlobal('send refused: ' + msg(e)); return null; }
      }
      st.enVol = { hash: signe.hash, to: vault, methode, a: maintenant() };
      st.compteurs.envois += 1;
      apresRecu = null;
      if (apresEnvoi) { try { apresRecu = apresEnvoi({ vault, owner: (index.vaults().find((x) => x.vault === vault) || {}).owner || null, buy: methode === 'trade' && BigInt('0x' + String(data).replace(/^0x/, '').slice(8, 72)) === 1n }, estime * (base + prio)) || null; } catch (_) { /* a count never stops a trade */ } }
      log(methode + ' sent to ' + vault + ' tx ' + signe.hash);
      return { fait: true, hash: signe.hash, to: vault, methode };
    });
  }

  return {
    /** what the server may publish (/sante, the page's status flag): never the key */
    etat: () => ({ etat: st.etat, adresse: st.adresse, factory: F, gasBas: st.gasBas, ethWei: st.ethWei === null ? null : st.ethWei.toString(),
      enVol: st.enVol ? { ...st.enVol } : null, echecsSuite: st.echecsSuite, arret: st.arret,
      reculGlobalJusqua: st.reculGlobalJusqua ? new Date(st.reculGlobalJusqua).toISOString() : null, compteurs: { ...st.compteurs }, dernier: st.dernier, erreurs: st.erreurs.slice(), index: index.etat(),
      /* REVIEW7 R7-3: Running vaults whose pool price is more than ANCHOR_ALERT_TICKS from their anchor, as last read */
      alertesAncre: [...alertes].map(([vault, x]) => ({ vault, ...x })), dernierNonLu: st.dernierNonLu || null }),
    tour,
    /** the brain's input behind a decisionHash, for the page to replay (null when not kept) */
    decision: (h) => decisions.get(bas(h)) || null,
    demarrer() {
      const boucle = async () => { await tour(); if (st.etat === 'ON') { minuteur = setTimeout(boucle, bornes.intervalleMs); minuteur.unref?.(); } };
      minuteur = setTimeout(boucle, 5000); minuteur.unref?.();
      return true;
    },
    arreter() { clearTimeout(minuteur); minuteur = null; },
  };
}

/* ════════ 3. the page's read (read only; raw answers, the PAGE checks P4 itself) ════════ */
/**
 * owner, stock: lowercase addresses (stock already checked against AGENT_VAULT_STOCKS by the caller). Returns the raw eth_call answers
 *   the page decodes (agent-vault.js checkP4, decodeState) plus the vault's events from the index.
 */
export async function lirePourPage({ rpc, factory, index, owner, stock, usdc }) {
  const F = adr(factory);
  const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
  const [predict, initCodeHash, keeper] = await Promise.all([call(F, calldata.predict(owner, stock)), call(F, SEL.INIT_CODE_HASH), call(F, SEL.KEEPER)]);
  const vault = decodeAddress(predict);
  const [code, ownerUsdc, allowance] = await Promise.all([rpc('eth_getCode', [vault, 'latest']), call(usdc, calldata.balanceOf(owner)), call(usdc, calldata.allowance(owner, vault))]);
  const out = { ok: true, factory: F, predict, initCodeHash, factoryKeeper: keeper, vault, code: typeof code === 'string' && code !== '0x' ? 'present' : '0x', ownerUsdc, allowance };
  /* ROUND 7 (SPEC P7, REVIEW7 R7-2 / R7-5): the admitted pool's fee and depth, raw, for the page's cadence sentence and its
   *   "Max per trade" check. A read that fails leaves a null: the page then uses the 1 % fee ceiling and offers no new limits. */
  out.pool = null; out.poolFee = null; out.poolLiquidity = null; out.poolSlot0 = null;
  try {
    const pool = decodeAddress(await call(F, SEL.poolOf + bas(stock).slice(2).padStart(64, '0')));
    if (adr(pool) && !/^0x0{40}$/.test(pool)) {
      out.pool = pool;
      const [fee, liq, slot0] = await Promise.all([POOL_SEL.fee, POOL_SEL.liquidity, POOL_SEL.slot0].map((d) => call(pool, d).catch(() => null)));
      out.poolFee = fee; out.poolLiquidity = liq; out.poolSlot0 = slot0;
    }
  } catch (_) { /* nulls: said by the page */ }
  if (out.code === '0x') return { ...out, logs: [], indexAjour: index ? index.ajour(50) : false };
  const noms = ['FACTORY', 'OWNER', 'STOCK', 'USDC', 'CL_FACTORY', 'POOL', 'state', 'rootAnchor'];
  const r = await Promise.all(noms.map((k) => call(vault, SEL[k])));
  noms.forEach((k, i) => { out[k] = r[i]; });
  out.logs = index ? index.logsDe(vault) : [];
  out.indexAjour = index ? index.ajour(50) : false;
  out.indexEtat = index ? index.etat() : null;
  return out;
}
