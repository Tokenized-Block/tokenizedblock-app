/* agent-bloc.js — a block's REAL agent, v1 (Phil 2026-11-21: "build the delegation; both, the browser first"). PURE.
 * The block's brain decides exactly as in ghost mode (mode-fantome.js decider, same seed, same rules); this module turns that decision
 *   into ONE real order a user's own agent wallet may sign — or into nothing. The wallet is the fly's (fly-wallet.js: the key is made and
 *   kept in the user's browser), funded by ONE transaction the user signs (CLAUDE.md exception of 2026-11-08: the fly model).
 * v1 PERIMETER (fail-closed): a real order is a BUY or a SELL of a LIQUID tokenized stock, paid in USDC, through the route fly-guard.js
 *   already checks (known routers, no v4 hook). Everything else the brain may decide — TBLOCK and blocks (v4 hooks), x402, lending,
 *   borrowing, hearts, rolls, Game of Life — stays a ghost decision here (said as such), until a reviewed path carries it.
 * CAPS (the user's, checked before anything is signed): per trade, per 24 h of volume, trades per day, auto-stop at a % loss — the same
 *   pure helpers as the fly (fly-day.js). The brain can neither read nor change them. */
import { decider, RULES_FANTOME } from './mode-fantome.js';
import { mayTrade, mayBuyVolume, verdictPerte } from './fly-day.js';

export const AGENT_V1_ACTIONS = Object.freeze(['buy', 'sell']);
export const LIQ_MIN_USD = RULES_FANTOME.liqMinCible;

/** pure. etat = { tick, lignes (snapshot rows: adr, sym, prix, liq, ch1, ch24, vol24, agent), bloc (the block's address),
 *    stocks: Set of tradable stock addresses (lowercase), tenues: { adr -> raw units held }, usdc: USDC held (dollars),
 *    jour: the fly-day state, maintenant, today, caps: { parTrade, volume24h, tradesParJour, stopPertePct }, base: value at Start,
 *    valeur: value now }
 *  -> { ordre: { side, token, usdc? , qte? } | null, decision, pourquoi } */
/* 2026-11-22 (Phil: "open TBLOCK to the agent; the neurons own TBLOCK; its value can buy TBLOCK"): half of every REALISED gain is set
 *   aside (`aConvertir`, kept by the page) and converted to TBLOCK first, within the same limits; TBLOCK is held, never sold in v1, and
 *   goes back to the owner on Withdraw. */
export const PART_GAIN_TBLOCK = 0.5;
/* 2026-11-22 — the agent's own EXIT rule (Phil: "still no sale"). Measured that day on this module (400 hours each): a held stock up
 *   20 % was sold 400/400 hours while it was buyable and 0/400 when the Market could not buy it that hour (prices came only from the
 *   buy targets, and a sell outside `stocks` was refused); up 5 % or down 8 %: 0/400 (the ghost rule is +15 % / -10 %); live, the 11
 *   buyable stocks had moved at most 4.07 % in 24 h. So: a held token WITH a recorded cost goes back to USDC when it is up
 *   takeGainPct, down cutLossPct, or held maxHoldHours — priced from ALL the market rows, whether or not it is buyable this hour.
 *   Pure and replayable (no randomness, no clock: `tick` and `depuis` are inputs). These three numbers are a PROPOSAL the owner tunes:
 *   whether they earn money was not measured. */
export const AGENT_EXIT = Object.freeze({ takeGainPct: 3, cutLossPct: -3, maxHoldHours: 24 });
const signe = (pct) => { const f = pct.toFixed(1); return (Number(f) < 0 ? '' : '+') + (Number(f) === 0 ? '0.0' : f) + ' %'; };

/* ══ 2026-11-22 — THE OWNER'S PACE AND COST CAP (owner: "'One decision an hour' is not good, it's just a fixed hour") ══════════════
 *   The page's agent decides once per SLOT of `pasMin` minutes, 1 to 60, set by its owner (default 60: one decision an hour, as before).
 *   Trades a day go up to 1000. Pure helpers: the page saves and shows what they return; nothing here reads a clock.
 *   COUT_MAX_DEFAUT_BPS (1 %) is a PROPOSAL the owner tunes, not a measured optimum: at a fast pace the round-trip cost is paid often,
 *   so the agent does not OPEN a position on a stock whose measured round trip (the Market's own $10 buy-then-sell figure for the pool
 *   it would trade on) is above the owner's cap — or was not measured. A sale is never blocked by it. */
export const CADENCE = Object.freeze({ minMin: 1, maxMin: 60, defautMin: 60, tradesJourMax: 1000 });
export const COUT_MAX_DEFAUT_BPS = 100;
export const COUT_MAX_BORNES_BPS = Object.freeze({ min: 1, max: 500 });
/** the pace in whole minutes, inside [1, 60]; anything unreadable is the default (one hour) */
export function cadenceMin(x) {
  const n = Number(x);
  return Number.isFinite(n) && Math.round(n) >= CADENCE.minMin && Math.round(n) <= CADENCE.maxMin ? Math.round(n) : CADENCE.defautMin;
}
/** the slot of a moment at a pace: `slot` (its number at THIS pace: the brain's seed, and "already decided in this slot"), `tick` (the
 *  MINUTE the slot began, since 1970: the key of the saved decision — it keeps growing when the pace changes), `heure` (the hour number:
 *  the exit rule's "held N hours" and the 6 h TBLOCK pause stay in hours at every pace). At 60 minutes, slot === heure. */
export function creneau(maintenantMs, pasMin) {
  const pas = cadenceMin(pasMin), slot = Math.floor(Number(maintenantMs) / (pas * 60000));
  return { pas, slot, tick: slot * pas, heure: Math.floor(Number(maintenantMs) / 3600000) };
}
/** the pace in the page's words: "one decision an hour", "one decision a minute", "one decision every 5 minutes" */
export function texteCadence(pasMin) {
  const pas = cadenceMin(pasMin);
  return pas === 60 ? 'one decision an hour' : pas === 1 ? 'one decision a minute' : 'one decision every ' + pas + ' minutes';
}
/** the stocks the Market itself can buy now, from /api/trending's `actionsChaine.liste` — THE MARKET'S OWN BUY RULE (app.html
 *  achatSansLigne): its table pool judged ACHETABLE (bought on the app's own router), or the newer Aerodrome factory judged its venue
 *  (`meilleure === 'aero-new'`, bought through the rail). Fail-closed on top, for the agent:
 *    - `table`: the pool table minus the pools the app itself refuses (ALLER_RETOUR_REFUSES) — only those are bought on the table pool;
 *    - `registre`: the app's stock list (paires.js) — only a listed stock is bought through the newer factory;
 *    - a stock that passes both ways is bought on its table pool (what the server's plan does: rails-api.js agentNeuf).
 *  -> Map adr -> { via: 'table' | 'aero-new', coutBps: the measured round trip of THAT pool, or null when not measured } */
export function achetablesMarche(liste, { table, registre } = {}) {
  const out = new Map();
  for (const x of Array.isArray(liste) ? liste : []) {
    if (!x || typeof x.adr !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(x.adr)) continue;
    const a = x.adr.toLowerCase(), bps = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);
    if (x.route === 'ACHETABLE' && x.table === true) { if (table && table.has(a)) out.set(a, { via: 'table', coutBps: bps(x.perteBps) }); continue; }
    if (x.meilleure === 'aero-new' && registre && registre.has(a)) out.set(a, { via: 'aero-new', coutBps: bps(x.perteNeuveBps) });
  }
  return out;
}
/** the market rows the brain reads, with the depth the Market's verdict has MEASURED. A row's `liq` is the price feed's figure for
 *  one pair, not always the pool the trade goes through: measured on the Market's snapshot of 2026-11-22 14:58 UTC, 5 stocks the Market
 *  could buy through the newer factory (its rule: selling $10,000 worth on THAT pool returns at least $9,800) had a row under the
 *  brain's $10,000 floor (NFLXc 9,702, PLTRc 9,566, LITEc 8,185, AAOIc 1,642, WDCc 503) and would never have been picked. For a stock
 *  bought through the newer factory the row's liquidity is therefore at least that floor. Nothing else changes: a table stock keeps the
 *  feed's figure (the table route's own rule asks for less), a stock without a priced row stays out, and the plan re-judges the pool's
 *  depth when it is built. Pure: new rows, the input untouched. */
export function lignesProfondes(lignes, achetables) {
  const a = achetables instanceof Map ? achetables : new Map();
  return (Array.isArray(lignes) ? lignes : []).map((l) => {
    const v = l && a.get(String(l.adr).toLowerCase());
    return v && v.via === 'aero-new' && !(Number(l.liq) >= LIQ_MIN_USD) ? { ...l, liq: LIQ_MIN_USD } : l;
  });
}
/** the cost check: of the buyable stocks, those whose measured round trip is at most `capBps` (ok), and the others with their figure
 *  (trop: adr -> bps, or null when the Market measured none — not measured is never "cheap") */
export function filtreCout(achetables, capBps) {
  const cap = Number(capBps), ok = new Set(), trop = new Map();
  for (const [a, v] of achetables instanceof Map ? achetables : []) {
    const c = v && v.coutBps;
    if (cap > 0 && c !== null && c !== undefined && Number.isFinite(Number(c)) && Number(c) <= cap) ok.add(a); else trop.set(a, c === undefined ? null : c);
  }
  return { ok, trop };
}

export function ordreAgent(etat) {
  const { tick, lignes, bloc, stocks, tenues = {}, couts = {}, depuis = {}, usdc = 0, jour = {}, maintenant = 0, today = '', caps = {}, base = 0, valeur = 0, tblock = null, aConvertir = 0 } = etat || {};
  /* 2026-11-22: `heure` — the hour number, when the caller's tick is no longer the hour (a pace under 60 minutes); absent: the tick */
  const heure = Number.isInteger(etat && etat.heure) ? etat.heure : tick;
  const b = String(bloc || '').toLowerCase();
  /* the auto-stop comes first: a loss beyond the user's % stops everything until a human presses Start again
   *   (a value that cannot be priced — `valeur` not finite — is no verdict: verdictPerte returns null, nothing stops, nothing is said) */
  const v = verdictPerte(Number(base), Number(valeur), Number(caps.stopPertePct));
  if (v && v.arret) return { ordre: null, decision: null, stop: true, pourquoi: 'stopped: down ' + v.perte.toFixed(1) + ' % since Start (your limit ' + caps.stopPertePct + ' %)' };
  /* its gains to TBLOCK first (at least $1 waiting), under every limit */
  if (/^0x[0-9a-f]{40}$/.test(String(tblock || '')) && Number(aConvertir) >= 1) {
    const m = Math.min(Number(aConvertir), Number(caps.parTrade) || 0, Number(usdc) || 0);
    if (m >= 1 && mayTrade(jour, today, Number(caps.tradesParJour) || 0) && mayBuyVolume(jour, maintenant, m, Number(caps.volume24h) || 0)) {
      return { ordre: { side: 'buy', token: String(tblock).toLowerCase(), usdc: Math.floor(m * 100) / 100, tblock: true }, decision: { action: 'buy', raison: 'turns half of its gains into TBLOCK' }, pourquoi: 'turns half of its gains into TBLOCK ($' + m.toFixed(2) + ')' };
    }
  }
  /* the exit rule, before the brain: the lowest address first (a fixed order: replayable). No recorded cost: never judged (M3). No
   *   price in the market rows: skipped (no invented price). The page still routes the sell through the plan, fly-guard and its own
   *   checks: a pool that pays too little is not signed. */
  const prixTous = {};
  for (const l of lignes || []) if (l && Number(l.prix) > 0) prixTous[String(l.adr).toLowerCase()] = Number(l.prix);
  for (const a of Object.keys(tenues || {}).sort()) {
    const q = Number(tenues[a]), c = Number((couts || {})[a]), px = prixTous[a];
    if (!(q > 0) || !(c > 0) || !(px > 0)) continue;
    const pct = (px * q / c - 1) * 100, tenu = Number.isInteger((depuis || {})[a]) ? heure - depuis[a] : null;
    const raison = pct >= AGENT_EXIT.takeGainPct ? 'takes its gain (' + signe(pct) + ')'
      : pct <= AGENT_EXIT.cutLossPct ? 'cuts its loss (' + signe(pct) + ')'
      : tenu !== null && tenu >= AGENT_EXIT.maxHoldHours ? 'held ' + tenu + ' hours: back to USDC (' + signe(pct) + ')' : null;
    if (!raison) continue;
    if (!mayTrade(jour, today, Number(caps.tradesParJour) || 0)) return { ordre: null, decision: { action: 'sell', cible: a, raison }, pourquoi: 'your trades-per-day limit is reached' };
    return { ordre: { side: 'sell', token: a, qte: q }, decision: { action: 'sell', cible: a, qte: q, raison }, pourquoi: raison };
  }
  /* the brain's decision, on a ledger that mirrors the real wallet (cash = its USDC; positions = the stocks it holds, at what it PAID)
   *   security review 2026-11-22 M3: the cost was rebuilt at TODAY's price, so its take-gain / cut-loss rule (+15 % / -10 %) could never
   *   fire and the agent never sold. The cost is the USDC the page recorded when each buy was mined; a position without a recorded cost
   *   is held but not judged (no invented cost). */
  const positions = {};
  for (const [adr, q] of Object.entries(tenues)) {
    const c = Number(couts[adr]);
    if (Number(q) > 0 && c > 0) positions[adr] = { qte: Number(q), cout: c };
  }
  const miroir = { adr: b, cash: Number(usdc) || 0, positions, prete: 0, emprunte: 0, life: { dedans: true, vie: 1 } };
  /* only what v1 may execute is offered as a target: buyable, liquid tokenized stocks (`stocks` = the page's checked set; the decider
   *   itself never picks its own block) */
  const cibles = (lignes || []).filter((l) => l.adr === b || (stocks && stocks.has(l.adr) && Number(l.liq) >= LIQ_MIN_USD));
  const decision = decider(miroir, { tick, lignes: cibles, prix: Object.fromEntries(cibles.map((l) => [l.adr, l.prix])) });
  /* 2026-11-22 (Phil saw "lends its idle cash", sent to the ghost mode, every minute): a real agent only buys and sells, so a brain decision
   *   it cannot execute is said as what it is — no buy signal — with the best move it saw, instead of a ghost-mode line. The buy rule is
   *   the brain's own (mode-fantome.js step 5: a stock up more than 1 % this hour and up over 24 h), unchanged. */
  if (!AGENT_V1_ACTIONS.includes(decision.action)) {
    const lu = (x) => x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x)), pc = (x) => (Number(x) >= 0 ? '+' : '') + Number(x).toFixed(1) + ' %';
    const top = cibles.filter((l) => l.adr !== b && lu(l.ch1)).sort((x, y) => Number(y.ch1) - Number(x.ch1) || (x.adr < y.adr ? -1 : 1))[0];
    const qualifie = top && Number(top.ch1) > 1 && lu(top.ch24) && Number(top.ch24) > 0;
    return { ordre: null, decision, pourquoi: (qualifie ? 'waits this turn: its brain draws its target among its 3 best moves, and the one drawn is not up enough'
      : 'waits: no stock it may buy is up more than 1 % this hour and up over 24 h')
      + (top ? ' (best now: ' + (top.sym || 'a stock') + ' ' + pc(top.ch1) + ' this hour, ' + (lu(top.ch24) ? pc(top.ch24) : 'n/a') + ' over 24 h)' : ' (no price move read for its stocks)') };
  }
  if (!stocks || !stocks.has(decision.cible)) return { ordre: null, decision, pourquoi: 'its target is not a buyable liquid tokenized stock: not traded' };
  /* review L3: a sell counts in the trades-per-day limit too (the fly gates both) */
  if (!mayTrade(jour, today, Number(caps.tradesParJour) || 0)) return { ordre: null, decision, pourquoi: 'your trades-per-day limit is reached' };
  if (decision.action === 'sell') return { ordre: { side: 'sell', token: decision.cible, qte: decision.qte }, decision, pourquoi: decision.raison };
  /* a buy: the user's caps, all of them, before anything is signed. Measured in the local simulation 2026-11-22: 25 % of a 10 USDC budget
   *   fell under $1 after 4 buys and the agent slept for 68 hours — a buy is at least $1 while it holds $1 */
  const montant = Math.min(Math.max(Number(decision.montant) || 0, 1), Number(caps.parTrade) || 0, Number(usdc) || 0);
  if (!(montant >= 1)) return { ordre: null, decision, pourquoi: 'a buy under $1 is not worth its gas: skipped' };
  if (!mayBuyVolume(jour, maintenant, montant, Number(caps.volume24h) || 0)) return { ordre: null, decision, pourquoi: 'your 24 h volume limit is reached' };
  return { ordre: { side: 'buy', token: decision.cible, usdc: Math.floor(montant * 100) / 100 }, decision, pourquoi: decision.raison };
}
