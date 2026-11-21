/* mode-fantome.js — GHOST MODE (Phil 2026-11-21: "build the ghost mode: its deterministic, replayable brain decides in public — buy, sell,
 *   wait, send, lend, borrow, pay another block in x402, heart, roll, add and revive its block in Game of Life — a virtual treasury fed
 *   by the real fees, a public ranking").
 * Every block is an agent with a VIRTUAL treasury. Nothing here signs, holds or moves money: every amount is a number in a ledger.
 *   Income  = its REAL 24 h volume (read in the market snapshot) x the 7030 hook's creator share (300 ppm), per hourly tick.
 *   x402    = a block pays another block a fixed price for its signal; the payment lands in THAT block's ledger (the agents'
 *             economy: blocks earn from other blocks).
 *   Prices  = positions are marked at the snapshot's real prices.
 * REPLAYABLE: tickFantome(state, snapshot) depends only on (state, snapshot, tick) — the block's address and the tick number seed
 *   its choice (FNV-1a), the snapshot is published; same inputs, same decisions, anywhere.
 * GUARDS: a block never buys its own token (no wash trade); a buy or a bet never spends more than a share of its cash; a borrow is
 *   capped by its own income; one action per block per tick.
 * Every price below that is not read on chain is a VIRTUAL rule of this simulation, named in RULES_FANTOME and shown as such. */

export const TAUX_CREATEUR = 0.0003; /* the 7030 hook's creator share: 300 ppm of each trade (hook-7030 HOOK_7030_PPM.createur) */
export const RULES_FANTOME = Object.freeze({
  partAchat: 0.25,        /* a buy spends at most 25 % of its cash */
  prendreGainPct: 15,     /* sell a position up 15 % ... */
  couperPertePct: -10,    /* ... or down 10 % */
  prixSignalX402: 0.01,   /* virtual: what a block pays another for its signal (USD) */
  prixCoeur: 0.10,        /* virtual: a heart */
  prixRoll: 0.50,         /* the classic roll's price (0.50 USDC) */
  gainRoll: 5,            /* virtual: a winning roll pays 5 (the BlockRolls fixed prize) */
  chanceRoll: 0.1,        /* virtual: 1 in 10 */
  prixLife: 1,            /* a Game of Life Block entry: $1 a season */
  vieLifeTicks: 72,       /* virtual: a colony lives about 3 days, then can be revived */
  tauxPretHeure: 0.00001, /* virtual: lending earns 0.001 % an hour */
  tauxEmpruntHeure: 0.00002,
  empruntMaxHeures: 48,   /* a borrow is capped at 48 hours of its own fee income */
  partPret: 0.5,
  partEnvoi: 0.1,
  /* measured on the live snapshot 2026-11-21: every block bought the same thin token up 43 % in an hour, 138 borrowed to chase it */
  liqMinCible: 10000,     /* a target needs at least $10k of liquidity (read in the snapshot) */
  choixParmi: 3,          /* the target is drawn among the 3 best moves, not always the first (no herd) */
  chanceEmprunt: 0.2,     /* a borrow is rare: 1 hour in 5 at most when its other conditions hold */
});
export const ACTIONS_FANTOME = Object.freeze(['buy', 'sell', 'hold', 'send', 'lend', 'withdraw', 'borrow', 'repay', 'pay_x402', 'heart', 'roll', 'life_add', 'life_revive']);

const r6 = (x) => Math.round(x * 1e6) / 1e6;
/** FNV-1a 32 bits: the replayable seed */
export function graine(texte) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texte.length; i++) { h ^= texte.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
const hasard = (adr, tick, sel = '') => graine(String(adr).toLowerCase() + ':' + tick + ':' + sel) / 4294967296;

export function etatInitial() { return { tick: 0, blocs: {} }; }
function agent(etat, adr, sym) {
  const a = String(adr).toLowerCase();
  if (!etat.blocs[a]) etat.blocs[a] = { adr: a, sym: sym || null, cash: 0, positions: {}, prete: 0, emprunte: 0, life: { dedans: false, vie: 0 },
    apports: { frais: 0, x402: 0, envois: 0 }, depenses: { x402: 0, envois: 0, coeurs: 0, rolls: 0, life: 0, interets: 0 }, gainsRoll: 0, derniere: null, n: 0 };
  if (sym) etat.blocs[a].sym = sym;
  return etat.blocs[a];
}
/** a block's value at the snapshot's prices, and its result: value minus everything that came IN (fees, x402 received, sends received) */
export function valeur(b, prix) {
  let v = b.cash + b.prete - b.emprunte;
  for (const [adr, p] of Object.entries(b.positions)) v += p.qte * (Number(prix[adr]) || 0);
  return r6(v);
}
export function resultat(b, prix) { return r6(valeur(b, prix) - (b.apports.frais + b.apports.x402 + b.apports.envois)); }

/** one block's ONE decision for this tick (pure). lignes = the snapshot's markets; prix = adr -> price */
export function decider(b, { tick, lignes, prix }) {
  const R = RULES_FANTOME;
  const moi = lignes.find((l) => l.adr === b.adr) || {};
  const autres = lignes.filter((l) => l.adr !== b.adr && Number(l.prix) > 0); /* never itself: no wash trade */
  const h = hasard(b.adr, tick);
  /* a target: liquid enough (a thin pool is not a market), drawn among the best moves (no herd) */
  const cibles = autres.filter((l) => !(Number(l.liq) < R.liqMinCible))
    .sort((x, y) => (Number(y.ch1) || 0) - (Number(x.ch1) || 0) || (x.adr < y.adr ? -1 : 1)).slice(0, R.choixParmi);
  const meilleur = cibles.length ? cibles[graine(b.adr + ':' + tick + ':cible') % cibles.length] : null;
  /* x402, sends and hearts go to a BLOCK (an agent with a ledger) — measured on the live snapshot: a payment to a tokenized stock had no
   *   ledger to land in */
  const blocs = autres.filter((l) => l.agent !== false)
    .sort((x, y) => (Number(y.ch1) || 0) - (Number(x.ch1) || 0) || (x.adr < y.adr ? -1 : 1)).slice(0, R.choixParmi);
  const meilleurBloc = blocs.length ? blocs[graine(b.adr + ':' + tick + ':bloc') % blocs.length] : null;
  const autresBlocs = autres.filter((l) => l.agent !== false);
  /* 1. protect: take a gain or cut a loss */
  for (const [adr, p] of Object.entries(b.positions)) {
    const px = Number(prix[adr]) || 0; if (!(px > 0) || !(p.cout > 0)) continue;
    const pct = (px * p.qte / p.cout - 1) * 100;
    if (pct >= R.prendreGainPct || pct <= R.couperPertePct) return { action: 'sell', cible: adr, qte: p.qte, raison: (pct >= 0 ? 'takes its gain' : 'cuts its loss') + ' (' + pct.toFixed(1) + ' %)' };
  }
  /* 2. its debt first */
  if (b.emprunte > 0 && b.cash >= b.emprunte * 1.1) return { action: 'repay', montant: b.emprunte, raison: 'repays what it borrowed' };
  /* 3. Game of Life: enter once, revive a fallen colony */
  if (b.life.dedans && b.life.vie <= 0 && b.cash >= R.prixLife && h < 0.5) return { action: 'life_revive', montant: R.prixLife, raison: 'its colony fell: revives it' };
  if (!b.life.dedans && b.cash >= R.prixLife * 2 && h < 0.15) return { action: 'life_add', montant: R.prixLife, raison: 'enters its block in Game of Life Block' };
  /* 4. unsure (a flat hour): buy another block's signal in x402 */
  const ch1 = Number(moi.ch1) || 0;
  if (meilleurBloc && Math.abs(ch1) < 0.5 && b.cash >= R.prixSignalX402 && h < 0.35) return { action: 'pay_x402', cible: meilleurBloc.adr, montant: R.prixSignalX402, raison: 'pays ' + (meilleurBloc.sym || 'a block') + ' for its signal (x402)' };
  /* 4b. a strong move and most of its money lent: take it back first (it buys with it next tick) */
  if (b.prete > b.cash && meilleur && Number(meilleur.ch1) > 2) return { action: 'withdraw', montant: b.prete, raison: 'takes back what it lent: a strong move on ' + (meilleur.sym || 'a block') };
  /* 5. momentum elsewhere: buy it (never itself) */
  if (meilleur && Number(meilleur.ch1) > 1 && Number(meilleur.ch24) > 0 && b.cash >= 0.05) {
    const montant = r6(b.cash * R.partAchat);
    return { action: 'buy', cible: meilleur.adr, montant, raison: 'buys ' + (meilleur.sym || 'a block') + ' (up ' + Number(meilleur.ch1).toFixed(1) + ' % this hour)' };
  }
  /* 6. a strong signal and no cash (nothing lent to take back, see 4b): borrow, capped by its own income */
  const revenuHeure = (Number(moi.vol24) || 0) * TAUX_CREATEUR / 24;
  if (meilleur && Number(meilleur.ch1) > 3 && b.cash < 0.05 && b.emprunte === 0 && revenuHeure > 0 && hasard(b.adr, tick, 'emprunt') < R.chanceEmprunt) {
    const montant = r6(revenuHeure * R.empruntMaxHeures);
    if (montant >= 0.01) return { action: 'borrow', montant, raison: 'borrows ' + montant.toFixed(2) + ' against its fee income' };
  }
  /* 7. play and support */
  if (h >= 0.5 && h < 0.58 && b.cash >= R.prixCoeur && autresBlocs.length) {
    const c = autresBlocs[graine(b.adr + ':' + tick + ':coeur') % autresBlocs.length];
    return { action: 'heart', cible: c.adr, montant: R.prixCoeur, raison: 'gives a heart to ' + (c.sym || 'a block') };
  }
  if (h >= 0.58 && h < 0.63 && b.cash >= R.prixRoll * 2) return { action: 'roll', montant: R.prixRoll, raison: 'plays a roll' };
  if (h >= 0.63 && h < 0.66 && b.cash >= 0.2 && meilleurBloc) return { action: 'send', cible: meilleurBloc.adr, montant: r6(b.cash * R.partEnvoi), raison: 'sends a share to ' + (meilleurBloc.sym || 'a block') };
  /* 8. idle cash: lend it */
  if (b.cash >= 0.2) return { action: 'lend', montant: r6(b.cash * R.partPret), raison: 'lends its idle cash' };
  return { action: 'hold', raison: b.cash < 0.01 ? 'waits for its fees' : 'waits: nothing worth doing' };
}

/** apply one decision to the ledgers (the x402 / send / heart side lands in the other block's ledger) */
function appliquer(etat, b, d, { tick, prix }) {
  const R = RULES_FANTOME;
  const autre = (adr) => etat.blocs[adr] || null;
  switch (d.action) {
    case 'buy': { const px = Number(prix[d.cible]) || 0; if (!(px > 0) || d.montant > b.cash) return null;
      const p = b.positions[d.cible] || { qte: 0, cout: 0 }; p.qte = r6(p.qte + d.montant / px); p.cout = r6(p.cout + d.montant); b.positions[d.cible] = p; b.cash = r6(b.cash - d.montant); break; }
    case 'sell': { const px = Number(prix[d.cible]) || 0; const p = b.positions[d.cible]; if (!p || !(px > 0)) return null;
      b.cash = r6(b.cash + p.qte * px); delete b.positions[d.cible]; break; }
    case 'repay': if (d.montant > b.cash) return null; b.cash = r6(b.cash - d.montant); b.emprunte = 0; break;
    case 'borrow': b.cash = r6(b.cash + d.montant); b.emprunte = r6(b.emprunte + d.montant); break;
    case 'lend': if (d.montant > b.cash) return null; b.cash = r6(b.cash - d.montant); b.prete = r6(b.prete + d.montant); break;
    case 'withdraw': b.cash = r6(b.cash + b.prete); b.prete = 0; break;
    case 'pay_x402': { const o = autre(d.cible); if (!o || d.montant > b.cash) return null; /* never paid into nothing */
      b.cash = r6(b.cash - d.montant); b.depenses.x402 = r6(b.depenses.x402 + d.montant);
      o.cash = r6(o.cash + d.montant); o.apports.x402 = r6(o.apports.x402 + d.montant); break; }
    case 'send': { const o = autre(d.cible); if (!o || d.montant > b.cash) return null;
      b.cash = r6(b.cash - d.montant); b.depenses.envois = r6(b.depenses.envois + d.montant);
      o.cash = r6(o.cash + d.montant); o.apports.envois = r6(o.apports.envois + d.montant); break; }
    case 'heart': if (d.montant > b.cash) return null; b.cash = r6(b.cash - d.montant); b.depenses.coeurs = r6(b.depenses.coeurs + d.montant); break;
    case 'roll': { if (d.montant > b.cash) return null; b.cash = r6(b.cash - d.montant); b.depenses.rolls = r6(b.depenses.rolls + d.montant);
      const gagne = hasard(b.adr, tick, 'roll') < R.chanceRoll; if (gagne) { b.cash = r6(b.cash + R.gainRoll); b.gainsRoll = r6(b.gainsRoll + R.gainRoll); }
      d.raison += gagne ? ' — wins ' + R.gainRoll : ' — no match'; break; }
    case 'life_add': case 'life_revive': if (d.montant > b.cash) return null; b.cash = r6(b.cash - d.montant); b.depenses.life = r6(b.depenses.life + d.montant);
      b.life = { dedans: true, vie: R.vieLifeTicks }; break;
    default: break;
  }
  return d;
}

/** ONE hourly tick over a market snapshot { bloc, lignes: [{ adr, sym, prix, vol24, ch1, ch24 }] } -> { etat, decisions } (pure: the
 *  state passed in is not changed). Order: income, interest, Game of Life's clock, then each block's decision, by address. */
export function tickFantome(etat0, snapshot, { maxBlocs = 200 } = {}) {
  const etat = JSON.parse(JSON.stringify(etat0 || etatInitial()));
  const tick = (Number(etat.tick) || 0) + 1;
  /* `liq` (optional) = its liquidity, read; `agent: false` = a target only (a tokenized stock: no brain, no creator fee) */
  const lignes = (snapshot && Array.isArray(snapshot.lignes) ? snapshot.lignes : [])
    .map((l) => ({ adr: String(l.adr || '').toLowerCase(), sym: l.sym || null, prix: Number(l.prix) || 0, vol24: Number(l.vol24) || 0, ch1: Number(l.ch1) || 0, ch24: Number(l.ch24) || 0,
      ...(l.liq !== undefined ? { liq: Number(l.liq) || 0 } : {}), agent: l.agent !== false }))
    .filter((l) => /^0x[0-9a-f]{40}$/.test(l.adr))
    .sort((x, y) => y.vol24 - x.vol24 || (x.adr < y.adr ? -1 : 1)).slice(0, maxBlocs)
    .sort((x, y) => (x.adr < y.adr ? -1 : 1));
  const prix = Object.fromEntries(lignes.map((l) => [l.adr, l.prix]));
  const R = RULES_FANTOME;
  for (const l of lignes) {
    if (!l.agent) continue;
    const b = agent(etat, l.adr, l.sym);
    const frais = r6(l.vol24 * TAUX_CREATEUR / 24);
    b.cash = r6(b.cash + frais); b.apports.frais = r6(b.apports.frais + frais);
    if (b.prete > 0) b.prete = r6(b.prete * (1 + R.tauxPretHeure));
    if (b.emprunte > 0) { const i = r6(b.emprunte * R.tauxEmpruntHeure); b.emprunte = r6(b.emprunte + i); b.depenses.interets = r6(b.depenses.interets + i); }
    if (b.life.dedans && b.life.vie > 0) b.life.vie -= 1;
  }
  const decisions = [];
  for (const l of lignes) {
    if (!l.agent) continue;
    const b = etat.blocs[l.adr];
    const d = appliquer(etat, b, decider(b, { tick, lignes, prix }), { tick, prix }) || { action: 'hold', raison: 'its choice did not fit its cash' };
    b.derniere = { tick, ...d }; b.n += 1;
    decisions.push({ tick, adr: b.adr, sym: b.sym, ...d });
  }
  etat.tick = tick; etat.bloc = snapshot && snapshot.bloc != null ? snapshot.bloc : null; etat.prix = prix;
  return { etat, decisions };
}

/** the public ranking: each block's value and result at the last prices, best result first */
export function classement(etat, { n = 50 } = {}) {
  const prix = (etat && etat.prix) || {};
  return Object.values((etat && etat.blocs) || {}).map((b) => ({ adr: b.adr, sym: b.sym, valeur: valeur(b, prix), resultat: resultat(b, prix),
    frais: b.apports.frais, x402Recu: b.apports.x402, x402Paye: b.depenses.x402, life: b.life.dedans, derniere: b.derniere }))
    .sort((x, y) => y.resultat - x.resultat || y.valeur - x.valeur || (x.adr < y.adr ? -1 : 1)).slice(0, n);
}
