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
import { displayShort } from './frais-creation.js'; /* a wallet is shortened through displayShort: a fee address shows its name (guard: test-no-fee-address-shown) */
import { mayTrade, mayBuyVolume, verdictPerte } from './fly-day.js';
import { reserveTrade, reserveVolume } from './fly-day.js';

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
 *  -> Map adr -> { via: 'table' | 'aero-new', coutBps: the measured round trip it would pay, or null when not measured }
 *  2026-11-23 (owner's go on STUDY-agent-edge2/3-20261123.md): the server now plans an agent's buy of a table stock on the venue whose
 *    round trip is the lowest at its amount (rails-api.js agentVenue). So for a table stock whose newer-factory pool ALSO passes (the
 *    list's `neuvePasseBps`, a listed stock only), `coutBps` is the LOWER of the two measured figures — the cost cap judges the venue the
 *    trade can take; `coutTableBps` keeps the table pool's own figure (the Chainlink-gap shadow prices that pool) and `moinsCher` names
 *    the cheaper venue at $10. `via` stays 'table': the stock has a table pool. */
export function achetablesMarche(liste, { table, registre } = {}) {
  const out = new Map();
  for (const x of Array.isArray(liste) ? liste : []) {
    if (!x || typeof x.adr !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(x.adr)) continue;
    const a = x.adr.toLowerCase(), bps = (v) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);
    if (x.route === 'ACHETABLE' && x.table === true) {
      if (table && table.has(a)) {
        const t = bps(x.perteBps), n = registre && registre.has(a) && x.neuvePasseBps !== '' ? bps(x.neuvePasseBps) : null;
        /* both measured, the newer factory strictly lower — the server's own rule (liquidite-actions.js choisirAchatAgent) */
        const neuf = n !== null && n >= 0 && t !== null && n < t;
        out.set(a, { via: 'table', coutBps: neuf ? n : t, coutTableBps: t, moinsCher: neuf ? 'aero-new' : 'table' });
      }
      continue;
    }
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
/** 2026-11-23 — the owner's cost cap held against THE VENUE THE PLAN TAKES, at the amount of the buy. `agentVenue` is what the server's
 *  plan says it measured (rails-api.js): { allerRetourBps: { 'aero-old', 'aero-new' }, choisie }. -> null (within the cap), or why the
 *  buy is not signed. Fail-closed: a venue the page does not know, or a round trip not measured at this amount, is never "cheap". */
export function refusCoutVenue(agentVenue, capBps) {
  const v = agentVenue, cap = Number(capBps);
  if (!v || typeof v !== 'object' || !v.allerRetourBps || typeof v.allerRetourBps !== 'object') return 'the plan does not say what its venue costs';
  if (v.choisie !== 'aero-old' && v.choisie !== 'aero-new') return 'the plan names a venue the agent does not know';
  const c = v.allerRetourBps[v.choisie];
  if (typeof c !== 'number' || !Number.isFinite(c) || c < 0) return 'its round trip at this amount was not measured (no guess)';
  if (!(cap > 0) || c > cap) return 'its round trip at this amount costs ' + (c / 100).toFixed(2) + ' % on the cheapest venue it can take (your maximum ' + (cap / 100).toFixed(2).replace(/\.?0+$/, '') + ' %)';
  return null;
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

/* ══ 2026-11-23 — BUY AND HOLD, THE DEFAULT OF A NEW AGENT (owner's go on STUDY-agent-edge2-20261123.md and -edge3-) ═══════════════════
 *   MEASURED there, on the pools' own on-chain swaps (October and November 2026): no trading signal beats its cost. The momentum rule
 *   that passes today's orders lost 0.89 % and 1.41 % a trade (study 2, § 7, the two windows); the Chainlink-gap rule lost 0.06 to
 *   0.25 % a trade; about 4,900 rule settings tested in study 3, none survives. What a trade always pays is the pool's round trip.
 *   So an agent's owner chooses a STRATEGY, saved in its record (`strategie`):
 *     'hold'   — it buys its budget once, in chunks of at most the owner's per-trade limit and within every other limit, into ITS
 *                TARGETS (a stock agent: its stock; a block's agent: the stocks its owner chose, or — no choice — the cheapest-to-trade
 *                liquid stocks it may buy, at most GARDE.ciblesMax, in equal parts), then HOLDS. It sells ONLY when the owner's loss
 *                limit is reached (everything back to USDC, then it stops) or, when the owner set one, the owner's take-profit. No
 *                +3 % / -3 % / 24 h exit, no brain trade, no TBLOCK conversion.
 *     'active' — today's behaviour, unchanged (ordreAgent above).
 *   A record WITHOUT the field is an agent made before this choice existed: it stays Active (strategieDe). Pure: no clock, no network,
 *   no randomness — the page gives the values and executes the ONE order through the same plan, guard and limits as before.
 *   NOT MEASURED: that holding earns money. Over the same windows buy-and-hold of the 10 stocks lost 5.2 to 8.7 % and 7.7 % (study 3,
 *   § 6, a falling market); holding only pays the round trip once instead of at every trade. */
export const STRATEGIES = Object.freeze(['hold', 'active']);
export const STRATEGIE_DEFAUT = 'hold';
export const GARDE = Object.freeze({ ciblesMax: 5, gainMinPct: 1, gainMaxPct: 9.5, venteAPerteDefautPct: 8, venteAPerteMinPct: 0.5, venteAPerteMaxPct: 9.5, gainDefautPct: 9 });
/* 9.5 % at most for both (2026-11-23, Claude's review): a 24/7 vault refuses any trade ~10.5 % from where it started, so one rule for both
 *   modes; a take-profit typed above it is brought back to 9.5 % (never silently emptied) */
/** the strategy of a saved agent: 'hold' only when its record says exactly that; anything else — no field (an agent made before
 *  2026-11-23), another value — is 'active', the behaviour it had */
export function strategieDe(s) { return s && s.strategie === 'hold' ? 'hold' : 'active'; }
/** the owner's optional take-profit in %, or null (empty, unreadable, out of bounds: none — never a guessed one) */
/* ⛔ 2026-11-23, CORRECTED THE SAME DAY (owner): "Buy and hold must NOT be hold-without-selling by default — that is dangerous: today's
 *   stop only HALTS". So Buy and hold has TWO SELL ORDERS of its own, on each position, against the price it PAID:
 *     - the SELL-LOSS: default GARDE.venteAPerteDefautPct (8 %) under the buy price — an actual sale, never only a halt. It is never
 *       empty and must stay UNDER the owner's stop % (the stop on the whole value), so the sale comes first: a value at or above the
 *       stop, or unreadable, is refused and the default (lowered under the stop when needed) applies — venteAPerteDe says which;
 *     - the TAKE-PROFIT: default GARDE.gainDefautPct (9 %; 15 % until 2026-11-23: a 24/7 vault refuses any trade ~10.5 % from its
 *       reference, so +15 % could not be sold there) above the buy price; the owner may change it or EMPTY it (null = none).
 *   After a sale it does NOT buy again by itself (one cycle): nothing is bought once anything was sold, until the owner presses Start.
 *   8 % and 9 % are STARTING PROPOSALS, not tested optima: no study measured them. */
/** the sell-loss in %: { pct, refuse } — `x` when it is a number from GARDE.venteAPerteMinPct up to STRICTLY under `stopPct`; otherwise
 *  the default (8 %, or 80 % of the stop when the stop is at or under 8 %), with `refuse: true` when `x` was given and not accepted */
export function venteAPerteDe(x, stopPct) {
  const stop = Number(stopPct), n = Number(x), donne = !(x === null || x === undefined || x === '');
  const defaut = stop > GARDE.venteAPerteDefautPct || !(stop > 0) ? GARDE.venteAPerteDefautPct : Math.round(stop * 8) / 10;
  if (donne && Number.isFinite(n) && n >= GARDE.venteAPerteMinPct && n <= GARDE.venteAPerteMaxPct && (!(stop > 0) || n < stop)) return { pct: n, refuse: false };
  return { pct: defaut, refuse: donne };
}
/** the take-profit of a Buy-and-hold agent: its limits carry none at all (undefined: an agent whose limits were saved before it
 *  existed) -> the default; the owner emptied it (null, '') -> none; else the owner's figure */
export function gainGardeDe(caps) { return caps && caps.gainPct === undefined ? GARDE.gainDefautPct : gainPctDe(caps && caps.gainPct); }
export function gainPctDe(x) {
  if (x === null || x === undefined || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) && n >= GARDE.gainMinPct ? Math.min(n, GARDE.gainMaxPct) : null;
}
const ADR_G = /^0x[0-9a-f]{40}$/;
/** what a Hold agent buys. `choisies`: the owner's own list (kept as given, lowercase, no doubles, at most `max`) — else the stocks of
 *  `abordables` (buyable now within the owner's cost cap) that `achats` knows as stocks, have a priced row with at least LIQ_MIN_USD of
 *  liquidity, the lowest measured round trip first (ties: the lowest address), at most `max`. -> { cibles, source: 'owner' | 'auto' } */
export function ciblesGarde({ choisies = [], abordables, achats, lignes, max = GARDE.ciblesMax } = {}) {
  const n = Math.max(1, Math.min(GARDE.ciblesMax, Math.floor(Number(max)) || GARDE.ciblesMax));
  const propres = [...new Set((Array.isArray(choisies) ? choisies : []).map((a) => String(a || '').toLowerCase()).filter((a) => ADR_G.test(a)))];
  if (propres.length) return { cibles: propres.slice(0, n), source: 'owner' };
  const A = achats instanceof Map ? achats : new Map(), liq = new Map();
  for (const l of Array.isArray(lignes) ? lignes : []) if (l && Number(l.prix) > 0) liq.set(String(l.adr).toLowerCase(), Number(l.liq) || 0);
  const cout = (a) => { const v = A.get(a); return v && v.coutBps !== null && v.coutBps !== undefined && Number.isFinite(Number(v.coutBps)) ? Number(v.coutBps) : null; };
  const cibles = [...(abordables instanceof Set ? abordables : [])].map((a) => String(a).toLowerCase())
    .filter((a) => ADR_G.test(a) && cout(a) !== null && liq.get(a) >= LIQ_MIN_USD)
    .sort((x, y) => cout(x) - cout(y) || (x < y ? -1 : 1)).slice(0, n);
  return { cibles, source: 'auto' };
}
const dollars = (x) => '$' + (Number.isInteger(Math.round(x * 100) / 100) ? String(Math.round(x)) : (Math.round(x * 100) / 100).toFixed(2));
/** "holds NVDAc (bought $10 at $134.39); it sells only at your stop (-15 %)" — what it holds, at what it paid, and the ONLY exits */
export function phraseGarde({ tenues = {}, couts = {}, noms = {}, caps = {} } = {}) {
  const gain = gainGardeDe(caps), perte = venteAPerteDe(caps.sellLossPct, caps.stopPertePct).pct;
  const sorties = 'it sells at -' + perte + ' % (your sell-loss)' + (gain !== null ? ' or +' + gain + ' % (your take-profit)' : '') + ', then does not buy again';
  const tenus = Object.keys(tenues || {}).filter((a) => Number(tenues[a]) > 0).sort();
  if (!tenus.length) return 'holds no stock yet; ' + sorties;
  const un = (a) => {
    const q = Number(tenues[a]), c = Number((couts || {})[a]), nom = (noms && noms[a]) || displayShort(a);
    return c > 0 && q > 0 ? nom + ' (bought ' + dollars(c) + ' at $' + (c / q).toFixed(2) + ')' : nom;
  };
  /* several holdings: the short form, so the whole sentence — its exits included — fits the 200 characters the saved log and the
   *   public dashboard keep of a decision (agents-local.js, agent-heartbeat.js) */
  if (tenus.length > 1) {
    const court = (a) => { const c = Number((couts || {})[a]), nom = (noms && noms[a]) || displayShort(a); return c > 0 ? nom + ' ' + dollars(c) : nom; };
    return 'holds ' + tenus.length + ' stocks (' + tenus.map(court).join(', ') + '); ' + sorties;
  }
  return 'holds ' + un(tenus[0]) + '; ' + sorties;
}
/** pure. etat = { cibles: its targets (ciblesGarde), stocks: Set of what it may BUY now (within the owner's cost cap), tenues: adr ->
 *    quantity held, couts: adr -> USDC paid, usdc, jour, maintenant, today, caps: { parTrade, tradesParJour, volume24h, stopPertePct,
 *    gainPct? }, base: value at Start, valeur: value now (NaN when a held stock has no price: no verdict), sortie: null | 'stop' |
 *    'gain' (an exit already begun, kept by the page), noms }
 *  -> { ordre | null, decision, pourquoi, sortie, stop?, gain? } — `stop: true` when the exit is finished (nothing left to sell). */
export function ordreGarde(etat) {
  const { cibles = [], stocks, tenues = {}, couts = {}, usdc = 0, jour = {}, maintenant = 0, today = '', caps = {}, base = 0, valeur = 0, noms = {}, minUsdc = 1 /* 0.5 on a v1.7 Spore's vault */ } = etat || {};
  const nom = (a) => (noms && noms[a]) || displayShort(a);
  const gain = gainGardeDe(caps), stopPct = Number(caps.stopPertePct), perteMax = venteAPerteDe(caps.sellLossPct, stopPct).pct;
  const tenus = Object.keys(tenues || {}).filter((a) => Number(tenues[a]) > 0).sort();
  /* `finis`: what it already sold in this run (kept by the page, emptied by Start) — once anything was sold, NOTHING is bought again */
  const finis = [...new Set((Array.isArray(etat && etat.finis) ? etat.finis : []).map((a) => String(a || '').toLowerCase()).filter((a) => ADR_G.test(a)))];
  const encore = ': back to USDC, it does not buy again until you press Start';
  const vendre = (a, quoi, sortie) => {
    const q = Number(tenues[a]), decision = { action: 'sell', cible: a, qte: q, raison: quoi };
    if (!mayTrade(jour, today, Number(caps.tradesParJour) || 0)) return { ordre: null, decision, sortie, finis, pourquoi: 'must sell ' + nom(a) + ' (' + quoi + '), but your trades-per-day limit is reached — it sells when the day turns' };
    return { ordre: { side: 'sell', token: a, qte: q }, decision, sortie, finis: [...new Set([...finis, a])], pourquoi: 'sold ' + nom(a) + ' ' + quoi + encore };
  };
  /* 1 · the owner's stop on its WHOLE value since Start: everything is sold (an actual sale, not only a halt), one position per decision,
   *   and it goes on until nothing is left (the page keeps `sortie`) even when the price comes back in between */
  let sortie = etat && etat.sortie === 'stop' ? 'stop' : null;
  if (!sortie) { const v = verdictPerte(Number(base), Number(valeur), stopPct); if (v && v.arret) sortie = 'stop'; }
  if (sortie) {
    if (!tenus.length) return { ordre: null, decision: null, stop: true, perte: true, sortie, finis, pourquoi: 'stopped: your stop (-' + stopPct + ' %) was reached and everything is back in USDC; it does not buy again until you press Start' };
    return vendre(tenus[0], '(your stop -' + stopPct + ' % on its whole value)', sortie);
  }
  /* 2 · ITS OWN SELL ORDERS, on each position against the price it paid (the lowest address first): the sell-loss, then the
   *   take-profit. No recorded cost or no price read: not judged (no invented figure). */
  const prix = (etat && etat.prix) || {};
  for (const a of tenus) {
    const q = Number(tenues[a]), c = Number((couts || {})[a]), px = Number(prix[a]);
    if (!(c > 0) || !(px > 0)) continue;
    const pct = (px * q / c - 1) * 100;
    /* 1e-9: a price exactly 8 % under the cost is -7.999999999999996 in floating point — AT the limit is a sale */
    if (pct <= -perteMax + 1e-9) return vendre(a, 'at ' + signe(pct) + ' (your sell-loss)', null);
    if (gain !== null && pct >= gain - 1e-9) return vendre(a, 'at ' + signe(pct) + ' (your take-profit)', null);
  }
  /* 3 · after a sale: one cycle. It holds what is left and stops when nothing is */
  if (finis.length) {
    if (!tenus.length) return { ordre: null, decision: null, stop: true, sortie: null, finis, pourquoi: 'stopped: everything it bought was sold and is back in USDC; it does not buy again until you press Start' };
    return { ordre: null, decision: { action: 'hold', raison: 'buy and hold' }, sortie: null, finis, pourquoi: phraseGarde({ tenues, couts, noms, caps }) };
  }
  /* 4 · it buys its budget ONCE: what it has (its USDC + what it already paid for its targets) in equal parts, the target the furthest
   *   from its part first (ties: the lowest address), one chunk per decision, never above a limit, never under $1 */
  const C = [...new Set((Array.isArray(cibles) ? cibles : []).map((a) => String(a || '').toLowerCase()).filter((a) => ADR_G.test(a)))];
  const garde = phraseGarde({ tenues, couts, noms, caps }), attend = { action: 'hold', raison: 'buy and hold' };
  if (!C.length) return { ordre: null, decision: attend, sortie: null, pourquoi: tenus.length ? garde : 'waits: no stock to buy and hold right now within your cost limit; ' + garde };
  const cash = Number(usdc) || 0, paye = (a) => Number((couts || {})[a]) || 0;
  const part = (cash + C.reduce((s, a) => s + paye(a), 0)) / C.length;
  const manque = C.map((a) => ({ a, m: part - paye(a) })).filter((x) => x.m >= minUsdc).sort((x, y) => y.m - x.m || (x.a < y.a ? -1 : 1));
  if (cash >= minUsdc && manque.length) {
    const x = manque.find((y) => stocks && stocks.has(y.a));
    if (!x) return { ordre: null, decision: attend, sortie: null, pourquoi: 'waits to buy ' + manque.map((y) => nom(y.a)).join(', ') + ': not buyable right now within your cost limit; ' + garde };
    const decision = { action: 'buy', cible: x.a, raison: 'buys to hold' };
    if (!mayTrade(jour, today, Number(caps.tradesParJour) || 0)) return { ordre: null, decision, sortie: null, pourquoi: 'your trades-per-day limit is reached: it buys the rest of ' + nom(x.a) + ' when the day turns; ' + garde };
    const montant = Math.floor(Math.min(x.m, Number(caps.parTrade) || 0, cash) * 100) / 100;
    if (montant >= minUsdc) {
      if (!mayBuyVolume(jour, maintenant, montant, Number(caps.volume24h) || 0)) return { ordre: null, decision, sortie: null, pourquoi: 'your 24 h volume limit is reached: it buys the rest of ' + nom(x.a) + ' later; ' + garde };
      return { ordre: { side: 'buy', token: x.a, usdc: montant }, decision: { ...decision, montant }, sortie: null, pourquoi: 'buys ' + nom(x.a) + ' to hold (' + dollars(montant) + (x.m - montant >= 1 ? ' of the ' + dollars(x.m) + ' left to buy' : '') + ')' };
    }
  }
  return { ordre: null, decision: attend, sortie: null, pourquoi: garde };
}

/* ══ 2026-11-23 — BRAIN V2, "REFERENCE GAP" (STUDY-agent-anticipation-20261122.md; owner: "the agent must anticipate, not follow") ══════
 *   THE RULE. For a stock that has a Chainlink feed, gap = pool price / reference price - 1. It BUYS when the gap is at or under
 *   -(that stock's measured round trip + entryMarginPct), the most negative gap first, ties to the lowest address. It SELLS as soon as
 *   the gap is back to exitGapPct or above (convergence); otherwise the exits of today stay (AGENT_EXIT: +3 % / -3 % / 24 hours).
 *   No position is ever opened on a stock without a feed; momentum is not a buy signal here. Every limit of the owner still holds.
 *   ⛔ CORRECTED 2026-11-23 (STUDY-agent-edge2-20261123.md): the figures below (945 trades, +0.40 % a trade) came from GeckoTerminal
 *   closes, which are NOT the pool's price: GT values USDC at its own USD quote (1.0039 read on 2026-11-23, the NVDA pool read
 *   134.87 on GT vs 134.39 on chain), an error common to every stock that comes back to zero — a fake edge. On real on-chain Swap
 *   prices (1.84 M swaps, the 10 table pools) this rule LOSES: -0.06 to -0.25 % a trade, 0 positive week out of 7, worse at a faster
 *   pace. It is kept only as a SHADOW (watched, never traded) and its opt-in stays hidden (SHADOW_ONLY = true).
 *   STUDY 1 (on GT closes, NOT valid): 945 trades, 76.6 % winners, +0.40 % a trade; momentum -1.12 % a trade.
 *   WHAT LIMITS IT (measured too, to be read with the figures above):
 *     - the edge FADES WITH DELAY: entering one hour late gives +0.19 % a trade, two hours late +0.13 %;
 *     - it is WEAKER WHILE THE US MARKET IS OPEN (+0.23 %, second half +0.10 %) than at night (+0.39 %) or at the weekend (+0.60 %);
 *     - ONLY 10 STOCKS have a feed; for the others no edge was measured, so nothing is opened on them;
 *     - one market regime (falling), 6 weekends, third-party hourly closes, gas NOT counted, sizes above $10 not tested.
 *   PER TOKEN, NEVER MULTIPLIED: the feed is priced per token. SNDKc carries a multiplier of 8 and its pool still trades at the feed x 1
 *     (multiplying would show a constant -87.5 % gap): the pool price is compared with the feed as read, and no multiplier enters here.
 *   WHAT IT READS (given by the caller, read live; this function reads nothing and has no clock and no randomness):
 *     pools:       adr -> the USD price of the pool THE AGENT TRADES ON (/api/fly/price/<stock>: its table pool's slot0), never another pair;
 *     refs:        adr -> the `reference` part of /api/actions/reference/<stock>: { etat, fraicheur, prixUsd }. Used only when etat is
 *                  'LU' and fraicheur is one of REF_GAP.states; FIGE_PAUSE (frozen by the issuer) and PERIME (stale) were not measured;
 *     allerRetour: adr -> the measured round trip of that pool, in bps (the Market's own figure); not measured = never bought.
 *   The readings it used are returned in `decision` (ecartPct, pool, reference, coutBps), so the same decision can be replayed. */
export const REF_GAP = Object.freeze({
  entryMarginPct: 0.25, /* on top of the round trip: +0.47 / +0.34 % a trade (n 945); a margin of 0: +0.34 / +0.27 with 60 % more trades (gas) */
  exitGapPct: 0,        /* convergence: 888 of the 945 exits; without it -0.18 % a trade */
  states: Object.freeze(['A_JOUR', 'DERNIERE_VALEUR']), /* current, or the last value held at the weekend (+0.60 % on 6 weekends) */
  /* SECURITY REVIEW 2026-11-23 (test-agent-bloc-v2 (F)): a bad answer must never look like the best signal — the most negative gap is
   *   bought first. A pool price in another unit, or SNDKc's x8 multiplier applied by mistake, shows -99 % or -87.5 %. Measured on the
   *   study's own series (9,298 hours, 10 stocks): the largest gap was -12.08 % (MSTRc, 2026-11-14 23:00 UTC), the largest above +5.17 %.
   *   Beyond maxGapPct the two prices are taken as NOT comparable: no buy, no convergence sale (today's exits still judge a holding). */
  maxGapPct: 20,
  /* a reference whose age is given must be at most this old and not in the future (measured on the same series: a weekend value at
   *   most 2.4 days old); a weekend value of a feed stopped mid-week is otherwise still "DERNIERE_VALEUR" */
  maxAgeS: 4 * 86400,
});
/* a gap computed from two decimal prices carries rounding noise far below this: a pool EXACTLY at the threshold is bought */
const EPS_ECART_PCT = 1e-9;
const nombre = (x) => (x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null);
/** what a reference reading is worth to the brain: 'ok' (read, in an accepted state, priced), 'none' (no feed for this stock),
 *  'unread' (not read this turn), 'unaccepted' (read, but frozen or stale) */
export function lectureReference(ref) {
  if (!ref || typeof ref !== 'object' || ref.etat === 'NON_DISPONIBLE') return 'none';
  if (ref.etat !== 'LU') return 'unread';
  if (!REF_GAP.states.includes(ref.fraicheur)) return 'unaccepted';
  /* review 2026-11-23: an age, when the caller gives one (the page always does: the server's `ageS`), is a number in [0, maxAgeS];
   *   a multiplier update scheduled by the issuer and not yet applied (`programme` EN_ATTENTE) is not used either */
  if (ref.ageS !== undefined && !(typeof ref.ageS === 'number' && ref.ageS >= 0 && ref.ageS <= REF_GAP.maxAgeS)) return 'unaccepted';
  if (ref.programme === 'EN_ATTENTE') return 'unaccepted';
  return nombre(ref.prixUsd) > 0 ? 'ok' : 'unread';
}
/** the gap in % (pool / reference - 1), per token, or null when either side is not usable — or when the two are more than
 *  REF_GAP.maxGapPct apart (not the same unit: a reading error, never a signal). Never multiplied by anything. */
export function ecartReferencePct(prixPool, ref) {
  const p = nombre(prixPool);
  if (!(p > 0) || lectureReference(ref) !== 'ok') return null;
  const g = (p / Number(ref.prixUsd) - 1) * 100;
  return Math.abs(g) <= REF_GAP.maxGapPct ? g : null;
}
const pc2 = (x) => Math.abs(Number(x)).toFixed(2) + ' %';
const usd2 = (x) => '$' + Number(x).toFixed(2);
/* THE SENTENCES are the study's (§ 3), one per decision, plain English. "Chainlink price", never "real…": the page's own rule
 *   (test-agent-page: no "real" in what the visitor reads). */

/** pure, deterministic, replayable. etat = ordreAgent's own fields (tick, heure, lignes, stocks, tenues, couts, depuis, usdc, jour,
 *    maintenant, today, caps, base, valeur, tblock, aConvertir) + pools, refs, allerRetour (above). `stocks`: what it may buy now —
 *    for a stock agent its one stock, for a block's agent every buyable stock (only those with a feed are ever opened).
 *  -> { ordre: { side, token, usdc? | qte? } | null, decision, pourquoi, stop? } — the shape of ordreAgent */
export function ordreAgentV2(etat) {
  const { tick, lignes, stocks, tenues = {}, couts = {}, depuis = {}, usdc = 0, jour = {}, maintenant = 0, today = '', caps = {}, base = 0, valeur = 0, tblock = null, aConvertir = 0,
    pools = {}, refs = {}, allerRetour = {} } = etat || {};
  const heureV2 = Number.isInteger(etat && etat.heure) ? etat.heure : tick;
  /* 1 · the owner's auto-stop, first — as in ordreAgent (test: the two brains answer the same here) */
  const perte = verdictPerte(Number(base), Number(valeur), Number(caps.stopPertePct));
  if (perte && perte.arret) return { ordre: null, decision: null, stop: true, pourquoi: 'stopped: down ' + perte.perte.toFixed(1) + ' % since Start (your limit ' + caps.stopPertePct + ' %)' };
  /* 2 · half of its realised gains to TBLOCK, under every limit — as in ordreAgent (same test) */
  if (/^0x[0-9a-f]{40}$/.test(String(tblock || '')) && Number(aConvertir) >= 1) {
    const m = Math.min(Number(aConvertir), Number(caps.parTrade) || 0, Number(usdc) || 0);
    if (m >= 1 && mayTrade(jour, today, Number(caps.tradesParJour) || 0) && mayBuyVolume(jour, maintenant, m, Number(caps.volume24h) || 0)) {
      return { ordre: { side: 'buy', token: String(tblock).toLowerCase(), usdc: Math.floor(m * 100) / 100, tblock: true }, decision: { action: 'buy', raison: 'turns half of its gains into TBLOCK' }, pourquoi: 'turns half of its gains into TBLOCK ($' + m.toFixed(2) + ')' };
    }
  }
  const prixLignes = {}, noms = {};
  for (const l of lignes || []) {
    if (!l) continue;
    const a = String(l.adr).toLowerCase();
    if (Number(l.prix) > 0) prixLignes[a] = Number(l.prix);
    if (l.sym) noms[a] = String(l.sym);
  }
  const nom = (a) => noms[a] || 'a stock';
  const prixPool = (a) => { const p = nombre((pools || {})[a]); return p > 0 ? p : null; };
  /* 3 · the exits, the lowest address first (a fixed order). A holding needs a recorded cost and a price: the pool it trades on when
   *   that was read, else its market row (a stock without a feed, or a pool not read this turn). Convergence is judged only on a pool
   *   price AND an accepted reference; a reference that cannot be read never blocks the +3 % / -3 % / 24 h exits. A sale is never
   *   blocked by the cost cap. */
  for (const a of Object.keys(tenues || {}).sort()) {
    const q = Number(tenues[a]), c = Number((couts || {})[a]), pp = prixPool(a), px = pp !== null ? pp : prixLignes[a];
    if (!(q > 0) || !(c > 0) || !(px > 0)) continue;
    const pct = (px * q / c - 1) * 100, tenu = Number.isInteger((depuis || {})[a]) ? heureV2 - depuis[a] : null;
    const g = pp === null ? null : ecartReferencePct(pp, (refs || {})[a]);
    const raison = g !== null && g >= REF_GAP.exitGapPct ? 'sells ' + nom(a) + ': its pool caught up with the Chainlink price (' + usd2(pp) + ' vs ' + usd2(refs[a].prixUsd) + '): ' + (pct < 0 ? '-' : '+') + pc2(pct)
      : pct >= AGENT_EXIT.takeGainPct ? 'takes its gain (' + signe(pct) + ')'
      : pct <= AGENT_EXIT.cutLossPct ? 'cuts its loss (' + signe(pct) + ')'
      : tenu !== null && tenu >= AGENT_EXIT.maxHoldHours ? 'held ' + tenu + ' hours: back to USDC (' + signe(pct) + ')' : null;
    if (!raison) continue;
    const lu = { ecartPct: g, pool: pp, reference: g === null ? null : Number(refs[a].prixUsd) };
    if (!mayTrade(jour, today, Number(caps.tradesParJour) || 0)) return { ordre: null, decision: { action: 'sell', cible: a, raison, ...lu }, pourquoi: 'your trades-per-day limit is reached' };
    return { ordre: { side: 'sell', token: a, qte: q }, decision: { action: 'sell', cible: a, qte: q, raison, ...lu }, pourquoi: raison };
  }
  /* 4 · the entry. Candidates: what it may buy now (`stocks`), not held, with a feed, with a MEASURED round trip within the owner's
   *   maximum (checked here too, whatever the caller filtered), a pool price read and a reference in an accepted state. */
  const cm = nombre(caps.coutMaxBps), capCout = cm !== null && cm >= COUT_MAX_BORNES_BPS.min && cm <= COUT_MAX_BORNES_BPS.max ? cm : COUT_MAX_DEFAUT_BPS;
  const vus = [], nonLues = [], poolsNonLus = [], refusees = [], horsUnite = [];
  for (const a of [...(stocks || [])].map((x) => String(x).toLowerCase()).sort()) {
    if (Number((tenues || {})[a]) > 0) continue;
    const ref = (refs || {})[a], etatRef = lectureReference(ref);
    if (etatRef === 'none') continue; /* no feed: no edge was measured, nothing is opened */
    const cb = nombre((allerRetour || {})[a]);
    if (cb === null || cb < 0 || cb > capCout) continue; /* not measured is never cheap */
    if (etatRef === 'unread') { nonLues.push(a); continue; }
    if (etatRef === 'unaccepted') { refusees.push(a); continue; }
    const p = prixPool(a);
    if (p === null) { poolsNonLus.push(a); continue; }
    const g = ecartReferencePct(p, ref);
    if (g === null) { horsUnite.push(a); continue; } /* review 2026-11-23: more than maxGapPct apart — not the same unit */
    vus.push({ a, cb, p, ref: Number(ref.prixUsd), g, seuil: -(cb / 100 + REF_GAP.entryMarginPct) });
  }
  const bons = vus.filter((x) => x.g <= x.seuil + EPS_ECART_PCT).sort((x, y) => x.g - y.g || (x.a < y.a ? -1 : 1));
  if (!bons.length) {
    const proche = [...vus].sort((x, y) => (x.g - x.seuil) - (y.g - y.seuil) || (x.a < y.a ? -1 : 1))[0];
    const pourquoi = proche ? 'waits: no stock\'s pool is under its Chainlink price by more than its round trip plus ' + pc2(REF_GAP.entryMarginPct) + ' (closest: ' + nom(proche.a) + ' ' + (proche.g < 0 ? '-' : '+') + pc2(proche.g) + ')'
      : nonLues.length ? 'waits: the Chainlink price of ' + nom(nonLues[0]) + ' was not read this turn (no guess)'
      : poolsNonLus.length ? 'waits: the pool price of ' + nom(poolsNonLus[0]) + ' was not read this turn (no guess)'
      : refusees.length ? 'waits: the Chainlink price of ' + nom(refusees[0]) + ' is frozen or out of date (not used)'
      : horsUnite.length ? 'waits: the pool price of ' + nom(horsUnite[0]) + ' is more than ' + REF_GAP.maxGapPct + ' % away from its Chainlink price — a reading error, not a signal (not used)'
      : ![...(stocks || [])].length ? 'waits: no stock is buyable within your limits right now'
      : 'waits: nothing to open — no stock it may buy now has both a Chainlink price and a measured round trip within your maximum';
    return { ordre: null, decision: { action: 'hold', raison: pourquoi, ...(proche ? { cible: proche.a, ecartPct: proche.g, pool: proche.p, reference: proche.ref, coutBps: proche.cb } : {}) }, pourquoi };
  }
  const x = bons[0];
  const raison = 'buys ' + nom(x.a) + ': its pool is ' + pc2(x.g) + ' under the Chainlink price (' + usd2(x.p) + ' vs ' + usd2(x.ref) + '), more than its ' + pc2(x.cb / 100) + ' round trip plus a ' + pc2(REF_GAP.entryMarginPct) + ' margin';
  const decision = { action: 'buy', cible: x.a, raison, ecartPct: x.g, pool: x.p, reference: x.ref, coutBps: x.cb };
  /* the owner's limits, all of them, before an order exists — the amount is today's rule: 25 % of its cash, at least $1 */
  if (!mayTrade(jour, today, Number(caps.tradesParJour) || 0)) return { ordre: null, decision, pourquoi: 'your trades-per-day limit is reached' };
  const montant = Math.min(Math.max((Number(usdc) || 0) * RULES_FANTOME.partAchat, 1), Number(caps.parTrade) || 0, Number(usdc) || 0);
  if (!(montant >= 1)) return { ordre: null, decision, pourquoi: 'a buy under $1 is not worth its gas: skipped' };
  if (!mayBuyVolume(jour, maintenant, montant, Number(caps.volume24h) || 0)) return { ordre: null, decision, pourquoi: 'your 24 h volume limit is reached' };
  decision.montant = Math.floor(montant * 100) / 100;
  return { ordre: { side: 'buy', token: x.a, usdc: decision.montant }, decision, pourquoi: raison };
}

/* ══ 2026-11-23 — V2's SHADOW LEDGER (the study: "a ghost period before real money"). PURE. While the real orders stay those of
 *   ordreAgent, the page also asks ordreAgentV2 each slot and keeps what it WOULD have done: virtual entries and exits at the pool
 *   prices read, each closed trade net of the round trip measured when it was opened. Nothing here is traded, signed or sent.
 *   What a shadow result is NOT: no gas, no slippage beyond the measured round trip, an entry at the price read (a real swap lands
 *   later), and a virtual cash (etatOmbre). `netPct` adds up each closed trade's % — it is not a portfolio return. */
export const OMBRE_MAX = Object.freeze({ clos: 24, ouvertes: 12 });
export function ombreVide(at) { return { v: 1, since: Number(at) || 0, n: 0, gagnants: 0, netPct: 0, ouvertes: {}, clos: [], jour: {}, dernier: null }; }
/** the state ordreAgentV2 is asked with, in shadow: the slot's own readings (`commun`) and the ledger's VIRTUAL holdings, costs,
 *  hours held and day counters — never the real wallet's positions (those are the current brain's); no TBLOCK step */
export function etatOmbre(reg, commun) {
  const tenues = {}, couts = {}, depuis = {};
  for (const [a, o] of Object.entries((reg && reg.ouvertes) || {})) { tenues[a] = o.usd / o.prix; couts[a] = o.usd; depuis[a] = o.heure; }
  /* its virtual cash: the wallet's whole value (as if v2 ran it alone), or its USDC when the value cannot be priced, minus what the
   *   shadow already holds — else a wallet the current brain has fully invested would leave the shadow nothing to decide with */
  const tout = Number.isFinite(Number(commun && commun.valeur)) && Number(commun.valeur) > 0 ? Number(commun.valeur) : Number(commun && commun.usdc) || 0;
  const usdc = Math.max(0, tout - Object.values(couts).reduce((s, x) => s + x, 0));
  return { ...commun, usdc, tenues, couts, depuis, jour: (reg && reg.jour) || {}, tblock: null, aConvertir: 0 };
}
/** the ledger after one slot's shadow decision `r`. A buy opens a virtual position at the pool price read; a sell closes it at the
 *  pool price read, net of the round trip measured at its entry. Without a pool price nothing is opened or closed (no invented
 *  price). Never mutates `reg`. */
export function pasOmbre(reg, r, { pools = {}, allerRetour = {}, noms = {}, at = 0, heure = 0, today = '' } = {}) {
  const s = { ...ombreVide(at), ...(reg || {}) };
  s.ouvertes = { ...s.ouvertes }; s.clos = [...s.clos];
  s.dernier = { at, texte: String((r && r.pourquoi) || '').slice(0, 200) };
  const o = r && r.ordre, tok = o && String(o.token).toLowerCase(), p = o ? nombre(pools[tok]) : null;
  if (!o || o.tblock || !(p > 0)) return s;
  if (o.side === 'buy' && !s.ouvertes[tok] && Number(o.usdc) > 0 && Object.keys(s.ouvertes).length < OMBRE_MAX.ouvertes) {
    s.ouvertes[tok] = { at, heure, prix: p, usd: Number(o.usdc), coutBps: nombre(allerRetour[tok]) || 0, sym: noms[tok] || null };
    s.jour = reserveVolume(reserveTrade(s.jour, today), at, Number(o.usdc));
  } else if (o.side === 'sell' && s.ouvertes[tok]) {
    const e = s.ouvertes[tok], net = (p / e.prix - 1) * 100 - e.coutBps / 100;
    delete s.ouvertes[tok];
    s.n += 1; s.gagnants += net > 0 ? 1 : 0; s.netPct += net;
    s.clos = [...s.clos, { at, token: tok, sym: e.sym, entree: e.prix, sortie: p, netPct: net, heures: heure - e.heure }].slice(-OMBRE_MAX.clos);
    s.jour = reserveTrade(s.jour, today);
  }
  return s;
}
/** the page's line: "v2 shadow since 2026-11-23: 3 trades, net +0.84 %" and what that figure is */
export function phraseOmbre(reg) {
  if (!reg || !(Number(reg.since) > 0)) return '';
  const n = Number(reg.n) || 0, net = Number(reg.netPct) || 0, ouv = Object.keys(reg.ouvertes || {}).length;
  return 'Chainlink-gap rule, watched since ' + new Date(reg.since).toISOString().slice(0, 10) + ': ' + n + ' trade' + (n === 1 ? '' : 's') + ', net ' + (net < 0 ? '-' : '+') + Math.abs(net).toFixed(2) + ' %'
    + (ouv ? ', ' + ouv + ' open' : '') + ' — not traded: what the reference-gap rule would have done, each closed trade after its measured round trip, added up'
    + (reg.dernier && reg.dernier.texte ? '. Last: ' + reg.dernier.texte : '');
}
