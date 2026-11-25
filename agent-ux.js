/* agent-ux.js — the agent page's flow and dashboard (2026-11-23, Phil, mission UX #5: "users and I are lost; one clear experience").
 * The page is: a header (the stock, its price, ONE status), a 4-step flow shown one card at a time (1 Connect, 2 Amount, 3 Your limits,
 *   4 Review & start), and — once there is something to stop or to withdraw — a dashboard (value, result, position, a small chart with
 *   the two sell lines, the last 5 decisions, Pause / Stop and Withdraw all always in view).
 * This file only SHOWS and MOVES between cards. It signs nothing, sends nothing, and decides nothing: every check before a signature
 *   stays where it was (agent-page.js refusPlan / fly-guard, agent-vault-page.js P4 / P1 / caps / the owner-signed sell rules). The
 *   review sentence is computed from the SAME caps the wallet is asked to sign (agent-vault.js capsFromPanel), and its worst case from
 *   the vault's own loss formula (cadenceP7: your stop-loss plus about one trade).
 * Text only: every node it writes is textContent or an SVG element built from numbers (never HTML from a server or a node).
 * Pure parts (jugerLimites, recapPhrase, grapheModele, vueDe, statutPill, etapeMax, MOTS_INTERDITS) are tested by test-ux-agent-20261123.mjs. */
import { STRATEGY_BOUNDS, LIMITS, checkStrategy, capsFromPanel, cadenceP7, USDC_VAULT } from './agent-vault.js';

/** words that never show on this page (internal names): the test reads the page and the copy for them */
export const MOTS_INTERDITS = /\b(keeper|vault v7|twap|anchor|real|v2)\b/i;
export const ETAPES = Object.freeze(['Connect', 'Amount', 'Your limits', 'Review & start']);
/** the three limits on screen; their bounds are the signed rules' own (STRATEGY_BOUNDS) and the vault's stop ceiling (20 %) */
export const BORNES_UX = Object.freeze({ sellLossMin: STRATEGY_BOUNDS.sellLossMin, sellLossMax: STRATEGY_BOUNDS.sellLossMax, gainMin: STRATEGY_BOUNDS.takeProfitMin,
  gainMax: STRATEGY_BOUNDS.takeProfitMax, ecart: STRATEGY_BOUNDS.stopGapPts, stopMax: LIMITS.MAX_STOP_LOSS_BPS / 100 });
export const DEFAUTS_UX = Object.freeze({ sellLoss: 8, gain: 9, stop: 11 });

const nb = (x) => { const t = String(x === undefined || x === null ? '' : x).trim(); return t === '' ? NaN : Number(t); };
const pc = (x) => String(Math.round(Number(x) * 100) / 100);
const usd = (x) => '$' + (Math.round(Number(x) * 100) / 100).toFixed(2).replace(/\.00$/, '');

/**
 * The three limits, judged live — one error per field, next to it, and ONE short line. `ok` is exactly what the signed rule accepts
 *   (agent-vault.js checkStrategy against that stop) AND a stop within the vault's 20 %.
 * -> { ok, erreurs: { sellLoss, gain, loss } (strings, '' when fine), ligne }
 */
export function jugerLimites({ sellLoss, gain, stop }) {
  const B = BORNES_UX, sl = nb(sellLoss), g = nb(gain), s = nb(stop), sansGain = String(gain === undefined || gain === null ? '' : gain).trim() === '';
  const e = { sellLoss: '', gain: '', loss: '' };
  if (!Number.isFinite(sl) || sl < B.sellLossMin || sl > B.sellLossMax) e.sellLoss = 'Between ' + B.sellLossMin + ' and ' + B.sellLossMax + ' %.';
  if (!sansGain && (!Number.isFinite(g) || g < B.gainMin || g > B.gainMax)) e.gain = 'Between ' + B.gainMin + ' and ' + B.gainMax + ' %, or empty.';
  if (!Number.isFinite(s) || s <= 0 || s > B.stopMax) e.loss = 'At most ' + B.stopMax + ' %.';
  else if (Number.isFinite(sl) && Math.round(sl * 100) + B.ecart * 100 > Math.round(s * 100)) e.loss = 'At least ' + pc(sl + B.ecart) + ' %: 3 points more than “Sell if it drops”, so the sale ends before the stop.';
  const signe = checkStrategy({ strategy: 'hold', sellLossPct: Number.isFinite(sl) ? sl : null, takeProfitPct: sansGain ? null : (Number.isFinite(g) ? g : NaN) }, Number.isFinite(s) ? Math.round(s * 100) : 0);
  const ok = !e.sellLoss && !e.gain && !e.loss && signe.ok === true;
  if (ok) return { ok, erreurs: e, ligne: 'Sells at -' + pc(sl) + ' %' + (sansGain ? '' : ' or +' + pc(g) + ' %') + ' from the price paid; stops everything at -' + pc(s) + ' %.' };
  if (!e.sellLoss && !e.gain && !e.loss) e.loss = String(signe.why || 'these limits are refused');
  return { ok, erreurs: e, ligne: e.sellLoss ? '“Sell if it drops”: ' + e.sellLoss : e.gain ? '“Take profit at”: ' + e.gain : '“Stop everything”: ' + e.loss };
}

/**
 * The caps the wallet would be asked to sign, from the fields as typed (agent-vault.js capsFromPanel: the SAME function the 24/7 path
 *   signs with). f: { budget, cap, day, vol, loss, pace, vcSlip, vcInverse } (strings or numbers).
 */
export const capsDesChamps = (f) => capsFromPanel({ budget: nb(f.budget), perTrade: nb(f.cap), tradesPerDay: nb(f.day), volume24h: nb(f.vol), stopLossPct: nb(f.loss),
  paceMin: nb(f.pace), slippagePct: nb(f.vcSlip), reverseDelay: nb(f.vcInverse) });

/**
 * The review sentence and its numbers, from the caps to sign. -> { texte, pire, nombres: { budget, part, sellLoss, gain, stop, pire } } or null.
 *   Worst case = the vault's own loss formula: your stop-loss on the amount plus about one trade at its worst price (cadenceP7: base x stop
 *   + perTrade x F). It is an estimate ("about"), the same one the 24/7 loss sentence carries.
 */
export function recapPhrase({ sym, caps, deposit, sellLoss, gain, mode = 'browser' }) {
  if (!caps || deposit === null || deposit === undefined) return null;
  const budget = Number(BigInt(deposit)) / 1e6, part = Number(BigInt(caps.perTradeUsdc)) / 1e6, stop = Number(caps.stopLossBps) / 100;
  if (!(budget > 0) || !(part > 0) || !(stop > 0)) return null;
  const p = cadenceP7({ baseUsdc: BigInt(deposit), caps });
  const pire = p.known ? budget * stop / 100 + part * p.F : null;
  const sl = nb(sellLoss), g = String(gain === undefined || gain === null ? '' : gain).trim() === '' ? null : nb(gain);
  const parts = part >= budget ? 'in one buy' : 'in chunks of ' + usd(part);
  const texte = 'Buys ' + usd(budget) + ' of ' + (sym || 'this stock') + ' ' + parts + ', holds, sells at -' + pc(sl) + ' %' + (g === null ? '' : ' or +' + pc(g) + ' %')
    + ', stops at -' + pc(stop) + ' %.' + (pire === null ? '' : ' Worst case: about ' + usd(pire) + '.')
    + (mode === 'vault' ? ' It runs 24/7 from your own vault.' : ' It runs while this page is open.');
  return { texte, pire, nombres: { budget, part, sellLoss: sl, gain: g, stop, pire } };
}

/** which part of the page shows: the flow until it trades, the dashboard once there is something to stop or to withdraw */
export function vueDe({ picker = false, existe = false, enCours = false, reglage = false }) {
  if (picker) return { flow: false, tableau: false };
  /* lot 12 (audit P0-3): an agent that exists shows its dashboard only; the flow again on "Change settings and start again" */
  return { flow: !enCours && (!existe || reglage), tableau: !!existe };
}
/** the ONE status pill: Not started / Running 24/7 / Running / Paused / Stopped / Sold */
export function statutPill({ coffre = false, existe = false, enCours = false, statut = null, vendu = false, arretPerte = false }) {
  if (!existe) return { texte: 'Not started', on: false };
  if (vendu) return { texte: 'Sold', on: false };
  if (enCours) return { texte: coffre ? 'Running 24/7' : 'Running', on: true };
  if (statut === 'Paused') return { texte: 'Paused', on: false };
  if (arretPerte) return { texte: 'Stopped at your loss limit', on: false };
  return { texte: 'Stopped', on: false };
}
/** the furthest step the visitor may open: 2 once connected, 3 once the amount is valid, 4 once the three limits are */
export function etapeMax({ connecte = false, budgetOk = false, limitesOk = false }) {
  if (!connecte) return 1;
  if (!budgetOk) return 2;
  if (!limitesOk) return 3;
  return 4;
}
/** the amount: a whole number of USDC, 1 to 100 (the field's bounds), and not more than the wallet holds when that is known */
export function jugerMontant(budget, solde = null) {
  const b = nb(budget);
  if (!Number.isFinite(b) || b < 1 || Math.round(b) !== b) return { ok: false, why: 'Enter a whole amount of at least $1.' };
  if (b > 100) return { ok: false, why: 'At most $100 for now.' };
  if (solde !== null && Number.isFinite(solde) && b > solde) return { ok: false, why: 'Your wallet holds ' + usd(solde) + ' USDC.' };
  return { ok: true, why: '' };
}

/**
 * The chart, as numbers: the price line, the price paid, and the two sell lines (-sell-loss, +take-profit from the price paid).
 *   prix: [{ t, p }] oldest first. -> { chemin (an SVG path), lignes: [{ cle, y, prix }], point: { x, y } | null, min, max }
 */
export function grapheModele({ prix = [], moyen = null, slPct = null, tpPct = null, w = 340, h = 140, pad = 12 }) {
  const pts = prix.filter((x) => x && Number(x.p) > 0 && Number.isFinite(Number(x.t)));
  const niveaux = [];
  if (Number(moyen) > 0) {
    niveaux.push({ cle: 'moyen', prix: Number(moyen) });
    if (Number(slPct) > 0) niveaux.push({ cle: 'sl', prix: Number(moyen) * (1 - Number(slPct) / 100) });
    if (Number(tpPct) > 0) niveaux.push({ cle: 'tp', prix: Number(moyen) * (1 + Number(tpPct) / 100) });
  }
  const tous = [...pts.map((x) => Number(x.p)), ...niveaux.map((x) => x.prix)];
  if (!tous.length) return { chemin: '', lignes: [], point: null, min: null, max: null };
  let min = Math.min(...tous), max = Math.max(...tous);
  if (max - min < max * 0.002) { min *= 0.995; max *= 1.005; }
  const y = (p) => Math.round((pad + (h - 2 * pad) * (1 - (p - min) / (max - min))) * 10) / 10;
  const t0 = pts.length ? Number(pts[0].t) : 0, t1 = pts.length ? Number(pts[pts.length - 1].t) : 1;
  const x = (t) => Math.round((pad + (w - 2 * pad) * (t1 > t0 ? (t - t0) / (t1 - t0) : 1)) * 10) / 10;
  const chemin = pts.map((q, i) => (i ? 'L' : 'M') + x(Number(q.t)) + ' ' + y(Number(q.p))).join(' ');
  const dernier = pts.length ? pts[pts.length - 1] : null;
  return { chemin, lignes: niveaux.map((n) => ({ ...n, y: y(n.prix) })), point: dernier ? { x: x(Number(dernier.t)), y: y(Number(dernier.p)) } : null, min, max };
}

/* ═══ the page (browser only) ═══ */
const SVG = 'http://www.w3.org/2000/svg';
const COULEURS = { moyen: 'var(--doux)', sl: 'var(--danger)', tp: 'var(--ok)' };
const CHAMPS = ['budget', 'cap', 'day', 'vol', 'loss', 'pace', 'vcSlip', 'vcInverse', 'sellLoss', 'gain'];

/**
 * deps: { $, eth (() => the browser wallet or null), cle (a string naming this agent, for the price samples kept in this browser) }
 * -> { peindre(etat) } — the page calls peindre after each of its own paints, with
 *    etat: { picker, coffre, existe, enCours, statut, vendu, arretPerte, compte, sym, prix, moyen, sl, tp }
 */
export function monterUx(deps) {
  const { $ } = deps;
  const eth = typeof deps.eth === 'function' ? deps.eth : () => null;
  const ux = { cur: 1, max: 1, solde: null, soldeDe: null, etat: {}, tout: false };
  const val = (id) => ($(id) ? String($(id).value) : '');
  const champs = () => Object.fromEntries(CHAMPS.map((k) => [k, val(k)]));
  const say = (id, t) => { if ($(id)) $(id).textContent = t; };
  const pousser = (el) => { for (const ty of ['input', 'change']) el.dispatchEvent(new Event(ty, { bubbles: true })); };

  function aller(n) {
    ux.cur = Math.max(1, Math.min(ux.max, n));
    for (const el of document.querySelectorAll('#panneau .etape')) el.hidden = Number(el.dataset.etape) !== ux.cur;
    for (const li of document.querySelectorAll('#etapes li')) {
      const k = Number(li.dataset.etape);
      if (k === ux.cur) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      li.classList.toggle('fait', k < ux.cur);
    }
  }
  /* the wallet's own USDC, read (eth_call balanceOf, a read: nothing is signed) when the connected account changes */
  async function lireSolde(compte) {
    if (!compte || ux.soldeDe === compte || !eth()) return;
    ux.soldeDe = compte;
    try {
      const data = '0x70a08231' + String(compte).toLowerCase().replace(/^0x/, '').padStart(64, '0');
      const r = await eth().request({ method: 'eth_call', params: [{ to: USDC_VAULT, data }, 'latest'] });
      ux.solde = Number(BigInt(r)) / 1e6;
    } catch (_) { ux.solde = null; }
    peindreFlux();
  }
  function peindreFlux() {
    const e = ux.etat, f = champs();
    say('soldeWallet', ux.solde === null ? '—' : (Math.floor(ux.solde * 100) / 100).toFixed(2));
    const m = jugerMontant(f.budget, ux.solde);
    say('budgetErreur', m.ok ? '' : m.why);
    const l = jugerLimites({ sellLoss: f.sellLoss, gain: f.gain, stop: f.loss });
    say('lossErreur', l.erreurs.loss); say('gainErreur', l.erreurs.gain);
    if ($('sellLossNote') && !String($('sellLossNote').textContent || '').startsWith('Refused')) say('sellLossNote', l.erreurs.sellLoss);
    say('regleLigne', l.ligne); if ($('regleLigne')) $('regleLigne').classList.toggle('ko', !l.ok);
    ux.max = etapeMax({ connecte: !!e.compte, budgetOk: m.ok, limitesOk: l.ok });
    if ($('suivant1')) $('suivant1').disabled = ux.max < 2;
    if ($('suivant2')) $('suivant2').disabled = ux.max < 3;
    if ($('suivant3')) $('suivant3').disabled = ux.max < 4;
    if (ux.cur > ux.max) aller(ux.max);
    const cx = capsDesChamps(f);
    const r = recapPhrase({ sym: e.sym, caps: cx.caps, deposit: cx.deposit, sellLoss: f.sellLoss, gain: f.gain, mode: e.coffre ? 'vault' : 'browser' });
    say('recap', r ? r.texte : 'Enter an amount and your limits to see what it will do.');
    say('pire', r && r.pire !== null ? 'The worst case is your stop on the amount plus about one trade at its worst price: an estimate, not a promise.' : '');
  }
  function echantillons(e) {
    const cle = 'agentUx:prix:' + String(deps.cle || '');
    let l = []; try { l = JSON.parse(localStorage.getItem(cle) || '[]'); } catch (_) { l = []; }
    if (!Array.isArray(l)) l = [];
    const p = Number(e.prix);
    if (p > 0) {
      const d = l[l.length - 1], now = Date.now();
      if (!d || now - d.t >= 60000 || d.p !== p) { l.push({ t: now, p }); l = l.slice(-500); try { localStorage.setItem(cle, JSON.stringify(l)); } catch (_) { /* not kept: the chart shows this visit only */ } }
    }
    return l;
  }
  function peindreGraphe(e) {
    const svg = $('graphe'); if (!svg) return;
    const g = grapheModele({ prix: echantillons(e), moyen: e.moyen, slPct: e.sl, tpPct: e.tp });
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const el = (n, a) => { const x = document.createElementNS(SVG, n); for (const [k, v] of Object.entries(a)) x.setAttribute(k, String(v)); svg.append(x); return x; };
    for (const n of g.lignes) {
      el('line', { x1: 12, x2: 328, y1: n.y, y2: n.y, stroke: COULEURS[n.cle], 'stroke-width': 1.5, 'stroke-dasharray': n.cle === 'moyen' ? '2 4' : '6 4' });
      el('text', { x: 326, y: n.y - 4, 'text-anchor': 'end', 'font-size': 10, fill: COULEURS[n.cle] }).textContent = '$' + n.prix.toFixed(2);
    }
    if (g.chemin) el('path', { d: g.chemin, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2, 'stroke-linejoin': 'round' });
    if (g.point) el('circle', { cx: g.point.x, cy: g.point.y, r: 4, fill: 'var(--accent)' });
    if (!g.chemin && !g.lignes.length) el('text', { x: 170, y: 74, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--doux)' }).textContent = 'The price shows here once it is read.';
  }
  function peindre(etat = {}) {
    ux.etat = etat;
    const v = vueDe({ ...etat, reglage: ux.reglage });
    if ($('tabOnly')) $('tabOnly').hidden = !!etat.coffre;
    if ($('panneau')) $('panneau').hidden = !v.flow;
    if ($('tableau')) $('tableau').hidden = !v.tableau;
    if (etat.compte) void lireSolde(etat.compte);
    peindreFlux();
    /* connected on step 1: it moves to the amount by itself, once (ux.max is computed with this account just above) */
    if (ux.cur === 1 && etat.compte && ux.max >= 2 && !ux.vu) { ux.vu = true; aller(2); }
    if (v.tableau) peindreGraphe(etat);
  }

  /* the moves: Next / Back, the chips, the steppers, Show all */
  if ($('reglerAgent')) $('reglerAgent').addEventListener('click', () => { ux.reglage = true; peindre(ux.etat || {}); const p = $('panneau'); if (p && typeof p.scrollIntoView === 'function') p.scrollIntoView({ block: 'start' }); });
  for (const b of document.querySelectorAll('#panneau [data-va]')) b.addEventListener('click', () => { peindreFlux(); aller(Number(b.dataset.va)); const h = document.querySelector('#panneau .etape:not([hidden]) h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    /* mission #8: the new step's card comes into view from its top (its Start / Next then in view; Start also sticks: .barreStart) */
    const p = $('panneau'); if (p && typeof p.scrollIntoView === 'function') p.scrollIntoView({ block: 'start' }); });
  for (const b of document.querySelectorAll('#chips [data-montant]')) b.addEventListener('click', () => {
    const el = $('budget'); if (!el) return;
    const m = b.dataset.montant === 'max' ? (ux.solde === null ? null : Math.max(0, Math.min(100, Math.floor(ux.solde)))) : Number(b.dataset.montant);
    if (m === null) { say('budgetErreur', 'Your wallet’s USDC is not read yet: connect it first.'); return; }
    el.value = String(m); pousser(el); peindreFlux();
  });
  for (const b of document.querySelectorAll('[data-pas]')) b.addEventListener('click', () => {
    const el = $(b.dataset.pas); if (!el) return;
    const pas = Number(el.step) || 1, min = Number(el.min), max = Number(el.max);
    let x = Number(String(el.value).trim() === '' ? (b.dataset.pas === 'gain' ? DEFAUTS_UX.gain - pas * Number(b.dataset.sens) : 0) : el.value) + pas * Number(b.dataset.sens);
    if (Number.isFinite(min)) x = Math.max(min, x); if (Number.isFinite(max)) x = Math.min(max, x);
    el.value = String(Math.round(x * 100) / 100); pousser(el); peindreFlux();
  });
  for (const k of CHAMPS) { const el = $(k); if (el) el.addEventListener('input', peindreFlux); }
  if ($('logTout')) $('logTout').addEventListener('click', () => {
    ux.tout = !ux.tout;
    for (const id of ['log', 'vSession']) if ($(id)) $(id).classList.toggle('cinq', !ux.tout);
    $('logTout').textContent = ux.tout ? 'Show the last 5' : 'Show all'; $('logTout').setAttribute('aria-expanded', String(ux.tout));
  });
  aller(1); peindreFlux();
  return { peindre, aller, etat: () => ({ ...ux }) };
}
