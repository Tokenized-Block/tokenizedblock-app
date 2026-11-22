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
export function ordreAgent(etat) {
  const { tick, lignes, bloc, stocks, tenues = {}, couts = {}, depuis = {}, usdc = 0, jour = {}, maintenant = 0, today = '', caps = {}, base = 0, valeur = 0, tblock = null, aConvertir = 0 } = etat || {};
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
    const pct = (px * q / c - 1) * 100, tenu = Number.isInteger((depuis || {})[a]) ? tick - depuis[a] : null;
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
  if (!AGENT_V1_ACTIONS.includes(decision.action)) return { ordre: null, decision, pourquoi: 'its brain decided "' + decision.raison + '" — played in ghost mode; this agent trades buys and sells only, for now' };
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
