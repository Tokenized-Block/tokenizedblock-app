/* test-panneau-boutons-20261119.mjs — EVERY GRID BUTTON WORKS OR SAYS WHY, AND THE WHY LEADS SOMEWHERE (owner, 2026-11-19, pasting the live
 *   control panel: « every button must be rechecked, some are grey and not clickable »; then: « when the panel's block has NO open market,
 *   e.g. HTZc, do not show a dead Buy HTZc — switch the Trade buttons to a block WITH an open market »).
 * The REAL code of app.html runs against a stub DOM, a fake wallet and the panel's index: the chip loop (PRECOMMANDES), the section « LE
 *   PANNEAU EN QUATRE GROUPES », the real dispatcher bcExecuterTexte, the real resolver bcResoudre, the real Talk buttons (bcPeindreActions)
 *   and the real bcTraderSurDemande. ASSERTS:
 *   A  every grid button, in both states (no wallet / wallet), in every Trade scenario: never disabled; its click has a visible effect
 *      (a command sent, a model written to the field, a wallet connection started, an answer in the thread); a written model, completed
 *      (« … » -> 1, the address pasted), reaches its handler without a refusal; without a wallet, Spin / Level / Wallet connect FIRST, then
 *      run; a wallet that stays closed leaves one line (« Nothing was asked »), and the button still clickable;
 *   B  the Trade row: HTZc (Market verdict fails) -> Buy / Sell name the most traded open-market block, a clickable line says why and opens
 *      HTZc's measured reason (then the Market); a block viewed earlier in this panel is preferred; no open-market block at all -> NO Buy,
 *      NO Sell, no stock example, an honest line to the Market; index not read -> no Buy either; the block shown open -> its own Buy;
 *      Buy sent -> the swap card's target is the open-market block, never HTZc; Trade for me on HTZc -> no card, its reason, the Market;
 *   C  PARITY: bcMarcheOuvert (the panel's verdict) = the REAL Market row (peindreTrending's button IIFE) on every row of four measured
 *      /api/trending photos and on synthetic rows for every branch — Buy or not, and the same reason text;
 *   D  mutants on copies: each must turn the bench red.
 * DOES NOT PROVE: a real wallet's connection or signature, browser rendering (layout, the 44 px line), that the planner accepts the card
 *   (the Market verdict is what the panel reads; the planner re-quotes at signing), the holdings of a wallet (not read client-side: the
 *   candidates are blocks viewed in this panel, then the index by 24 h volume). */
import { readFileSync } from 'node:fs';
import * as C from './commandes-panel.js';
import * as Slots from './slots-plan.js';
import { usdc as usdcTexte } from './rolls-jeu.js';
import { verdictRoutage, raisonSansBuy } from './routage.js';
import { avecPoolAction } from './pools-actions-aerodrome.js';
import { ACTIONS_COINBASE, DEVISES_BASE } from './paires.js';
import { TBLOCK } from './tokenomics.js';

let n = 0, ko = 0;
const vu = (c, m) => { n += 1; if (!c) { ko += 1; console.log('KO  ' + m); } else if (process.env.VERBEUX) console.log('ok  ' + m); };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const APP = lire('app.html');
const SRC_PC = lire('panneau-commandes.js');
const entre = (t, a, b) => { const i = t.indexOf(a), j = t.indexOf(b, i + 1); return i >= 0 && j > i ? t.slice(i, j) : ''; };
function fonction(t, nom) {
  const d = new RegExp('^(?:async )?function ' + nom + '\\(', 'm').exec(t);
  if (!d) return '';
  const f = /^\}$/m.exec(t.slice(d.index));
  return f ? t.slice(d.index, d.index + f.index + 1) + '\n' : '';
}
const vider = async () => { for (let k = 0; k < 60; k++) await new Promise((ok) => setImmediate(ok)); };

/* ═══ the stub DOM (the same shape as test-panneau-groupes-20261025) ═══ */
function faireDocument() {
  class Noeud {
    constructor(tag) { this.tagName = String(tag).toUpperCase(); this.enfants = []; this.parentNode = null; this._t = ''; this.attrs = {}; this.dataset = {}; this.ecoute = []; this.hidden = false; this.disabled = false; this.title = ''; this.value = ''; this._cls = new Set(); const self = this;
      this.classList = { add: (...c) => c.forEach((x) => self._cls.add(x)), remove: (...c) => c.forEach((x) => self._cls.delete(x)), contains: (c) => self._cls.has(c), toggle: (c, v) => { if (v === undefined ? !self._cls.has(c) : v) self._cls.add(c); else self._cls.delete(c); } }; }
    get className() { return [...this._cls].join(' '); } set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
    get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = String(v); }
    get textContent() { return this.tagName === '#TEXT' ? this._t : this._t + this.enfants.map((e) => e.textContent).join(''); }
    set textContent(v) { for (const e of this.enfants) e.parentNode = null; this.enfants = []; this._t = String(v); }
    set innerHTML(v) { this.textContent = ''; this._html = String(v); }
    get children() { return this.enfants.filter((e) => e.tagName !== '#TEXT'); }
    get childNodes() { return [...this.enfants]; }
    get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
    append(...ns) { for (let x of ns) { if (typeof x === 'string') { const t = new Noeud('#text'); t._t = x; x = t; } if (x.parentNode) x.remove(); x.parentNode = this; this.enfants.push(x); } }
    insertBefore(x, ref) { if (x.parentNode) x.remove(); const i = this.enfants.indexOf(ref); x.parentNode = this; if (i < 0) this.enfants.push(x); else this.enfants.splice(i, 0, x); }
    remove() { if (this.parentNode) { this.parentNode.enfants = this.parentNode.enfants.filter((e) => e !== this); this.parentNode = null; } }
    setAttribute(k, v) { if (k === 'class') this.className = v; else if (k === 'id') this.id = v; else if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = String(v); else this.attrs[k] = String(v); }
    getAttribute(k) { if (k === 'id') return this.id; if (k.startsWith('data-')) { const v = this.dataset[k.slice(5)]; return v === undefined ? null : v; } return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(type, f, capture) { this.ecoute.push({ type, f, capture: !!capture }); }
    /* a disabled button swallows the click (as a browser does): the bench sees it as « no effect » */
    async click() { if (this.disabled) return; const ev = { target: this, preventDefault() {} }; const r = []; for (const l of this.ecoute.filter((x) => x.type === 'click' && x.capture)) r.push(l.f(ev)); for (const l of this.ecoute.filter((x) => x.type === 'click' && !x.capture)) r.push(l.f(ev)); await Promise.all(r.map((x) => Promise.resolve(x).catch(() => {}))); }
    scrollIntoView() {} focus() {} setSelectionRange() {}
    descendants() { const o = []; const pile = [...this.children]; while (pile.length) { const e = pile.shift(); o.push(e); pile.unshift(...e.children); } return o; }
    querySelectorAll(sel) { return trouver(this, sel); }
    querySelector(sel) { return trouver(this, sel)[0] || null; }
  }
  const simple = (e, s) => { const m = s.match(/^([a-zA-Z0-9]*)((?:[.#][\w-]+|\[[\w-]+(?:="[^"]*")?\])*)$/); if (!m) throw new Error('selector not handled: ' + s);
    if (m[1] && e.tagName !== m[1].toUpperCase()) return false;
    for (const p of m[2].match(/[.#][\w-]+|\[[\w-]+(?:="[^"]*")?\]/g) || []) {
      if (p[0] === '.') { if (!e.classList.contains(p.slice(1))) return false; } else if (p[0] === '#') { if (e.id !== p.slice(1)) return false; }
      else { const [, k, v] = p.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/); const a = e.getAttribute(k); if (a === null || (v !== undefined && a !== v)) return false; } }
    return true; };
  function trouver(base, sel) {
    sel = sel.trim();
    if (sel.startsWith(':scope >')) { const s = sel.slice(8).trim(); return base.children.filter((e) => simple(e, s)); }
    const parts = sel.split(/\s+/), der = parts.pop();
    return base.descendants().filter((e) => { if (!simple(e, der)) return false; let x = e.parentNode, k = parts.length - 1; while (k >= 0 && x && x !== base.parentNode) { if (simple(x, parts[k])) k -= 1; x = x.parentNode; } return k < 0; });
  }
  const racine = new Noeud('html');
  const document = { hidden: false, createElement: (t) => new Noeud(t), querySelector: (s) => racine.querySelector(s), querySelectorAll: (s) => racine.querySelectorAll(s), getElementById: (id) => racine.querySelector('#' + id) };
  const el = (tag, id, cls = '', parent = racine) => { const e = new Noeud(tag); if (id) e.id = id; if (cls) e.className = cls; parent.append(e); return e; };
  return { document, el };
}
const BALISAGE = entre(APP, '<div class="bcCmds" id="bcCmds">', '<form onsubmit="return false" id="bcForm"');
function monterBalisage(d) {
  const cmds = d.el('div', 'bcCmds', 'bcCmds');
  let k = 0;
  for (const m of BALISAGE.matchAll(/<section class="bcGroupe" data-groupe="(\w+)"[^>]*><h3 class="bcGroupeTitre" id="(\w+)">([^<]+)<\/h3>\s*<div class="([^"]+)" id="(\w+)"><\/div>\s*<p class="note bcRaisons" hidden><\/p><\/section>/g)) {
    const s = d.el('section', '', 'bcGroupe', cmds); s.dataset.groupe = m[1];
    d.el('h3', m[2], 'bcGroupeTitre', s).textContent = m[3];
    d.el('div', m[5], m[4], s);
    d.el('p', '', 'note bcRaisons', s).hidden = true; k += 1;
  }
  if (k !== 4) throw new Error('the four groups are not found in the markup (' + k + ')');
  d.el('div', 'bcFil', 'bcFil'); d.el('input', 'bcSaisie'); d.el('p', 'bcNote', 'note'); d.el('div', 'bcActions');
  d.el('dialog', 'bcPop').open = true;
  d.el('div', 'slotsEtat');
}

/* ═══ the index: measured registry addresses (paires.js), rows shaped as /api/trending sends them ═══ */
const ADR = (s) => String(ACTIONS_COINBASE.find((x) => x.symbole === s).adr).toLowerCase();
const HTZ = ADR('HTZc'), AAPL = ADR('AAPLc'), NVDA = ADR('NVDAc'), LLY = ADR('LLYc'), TSLA = ADR('TSLAc');
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const BLOC = '0x' + 'b1'.repeat(20); /* a block of ours (not a stock), our hook's pool */
const ligne = (sym, adr, liq, vol, plus = {}) => ({ sym, adr, liquiditeUsd: liq, volume24hUsd: vol, quoteAdr: USDC, routeAction: null, achat: null, ...plus });
/* HTZc: « its only reachable pool holds $0.81 of USDC » — below the Market's floor, no Buy */
const R_HTZ = ligne('HTZc', HTZ, 0.81, 3);
const SCENARIOS = {
  /* HTZc shown; AAPLc is the most traded open-market stock, NVDAc open too, LLYc closed */
  htz: { brain: HTZ, lignes: [R_HTZ, ligne('AAPLc', AAPL, 120000, 900000), ligne('NVDAc', NVDA, 800000, 500000), ligne('LLYc', LLY, 40000, 2000000)], attendu: { etat: 'BASCULE', cible: 'AAPLc' } },
  /* the same, NVDAc viewed earlier in this panel: preferred over the most traded */
  vu: { brain: HTZ, avant: [NVDA], lignes: [R_HTZ, ligne('AAPLc', AAPL, 120000, 900000), ligne('NVDAc', NVDA, 800000, 500000)], attendu: { etat: 'BASCULE', cible: 'NVDAc' } },
  /* nothing has an open market: thin AAPLc / NVDAc, closed LLYc */
  aucun: { brain: HTZ, lignes: [R_HTZ, ligne('AAPLc', AAPL, 12, 900000), ligne('NVDAc', NVDA, 40, 500000), ligne('LLYc', LLY, 40000, 2000000)], attendu: { etat: 'AUCUN', cible: null } },
  /* the index is not read yet */
  nonlu: { brain: HTZ, lignes: [], attendu: { etat: 'AUCUN', cible: null } },
  /* the block shown is open: its own Buy */
  ouvert: { brain: AAPL, lignes: [R_HTZ, ligne('AAPLc', AAPL, 120000, 900000), ligne('NVDAc', NVDA, 800000, 500000)], attendu: { etat: 'CE_BLOC', cible: 'AAPLc' } },
  /* a block of ours on our hook (feeOk) with depth: open, its own Buy; the stock examples follow the open stocks */
  bloc: { brain: BLOC, lignes: [ligne('MYB', BLOC, 5000, 100, { quoteAdr: '0x' + '00'.repeat(20) }), ligne('TSLAc', TSLA, 90000, 300000)], pools: [BLOC], attendu: { etat: 'CE_BLOC', cible: 'MYB' } },
  /* no block picked: the most traded open one */
  sansbloc: { brain: null, lignes: [ligne('AAPLc', AAPL, 120000, 900000)], attendu: { etat: 'BASCULE', cible: 'AAPLc' } },
};

const SECTION = entre(APP, '/* ══ LE PANNEAU EN QUATRE GROUPES', '/* ══ FIN DES GROUPES DU PANNEAU */');
const MOI = '0x' + 'a1'.repeat(20);
const COMPILES = new Map();
const CLICS = { n: 0, cles: new Set() };
function monter({ PC, section = SECTION, app = APP, sc, avecCompte, walletAccepte = true, census = undefined, raisonCensus = undefined }) {
  const d = faireDocument();
  monterBalisage(d);
  const $ = (s) => d.document.querySelector(s);
  const trace = { texte: [], commandes: [], swaps: [], envois: [], connecter: 0, allerA: [], trader: [] };
  const etat = { compte: avecCompte ? MOI : null };
  const marcheParAdr = new Map(sc.lignes.map((l) => [l.adr, avecPoolAction(l)]));
  const pools = new Map((sc.pools || []).map((a) => [a, { isTbFeeHook: true, confiance: 'NOTRE' }]));
  const FICHE = { ok: true, contrat: '0x' + 'cc'.repeat(20), prixSpin: '1000000', potShareBps: 7000 };
  const enregistrer = (nom) => async (...args) => { trace.commandes.push([nom, ...args]); };
  const ctx = {
    document: d.document, $, window: { __TB_BRAIN_SNAPSHOT__: null }, AbortSignal, Slots, usdcTexte, USDC_BASE: USDC,
    /* the Market's globals, the real modules */
    ACTIONS_PAR_ADR: new Set(ACTIONS_COINBASE.map((a) => String(a.adr).toLowerCase())), ACTIONS_COINBASE, DEVISES_BASE, marcheParAdr, trDonnees: null,
    poolDecouvertPour: (a) => pools.get(String(a).toLowerCase()) || null, LIQ_MIN_BUY_USD: 500, avecPoolAction, verdictRoutage, raisonSansBuy,
    estJetonMasque: () => false, bcNoms: new Map(), habitants: [], creationsLues: [], court: (x) => String(x).slice(0, 8), UNIT_APP: '0x' + 'c1'.repeat(20), TBLOCK_REEL: '0x' + 'c2'.repeat(20), WETH_BASE_ADR: '0x' + 'c3'.repeat(20), ETH_ADR: '0x' + '00'.repeat(20),
    analyserCommande: C.analyserCommande, AIDE_COMMANDES: C.AIDE_COMMANDES, enUnitesBrutes: C.enUnitesBrutes, PRECOMMANDES: C.PRECOMMANDES, PanneauCmd: PC,
    /* the fake wallet: connecter() opens it (accepted or not); `compte` is the page's variable */
    connecter: async () => { trace.connecter += 1; if (walletAccepte) api.compte = MOI; },
    allerA: (t) => { trace.allerA.push(t); },
    /* the slots served (a contract), the duels and rolls without a contract */
    /* the Draws card has read the slots at page load: the served contract is known when the panel paints */
    slotsCfg: { j: FICHE, reponse: null, enCours: false, peintA: 0 }, slotsContrat: (j) => (j && j.contrat) || null,
    lireSlotsServis: async () => { api.slotsCfg.j = FICHE; return FICHE; }, peindreSlots: async () => {}, slotsAgir: async () => {}, jetonChoisi: () => null, symbolePayer: (l) => l.symbole,
    duelsCfg: { j: null, lu: 0 }, duelContrat: () => null, Duels: { duelsOuverts: () => false }, lireDuelsServis: async () => null, rollsCfg: null,
    payerArrets: new Map(), agirArret: async () => {}, bcPhaseDe: () => 'CALME', conseilDe: () => ({ geste: 'buy', texte: 'buy' }),
    bcAvecDelai: (x) => x, bcDecimales: async (a) => (a === '0x' + '00'.repeat(20) ? 18 : 6), bcCotation: () => ({ ok: true, adr: USDC, sym: 'USDC' }), bcRaison: (x) => String(x),
    bcProposerSwap: async (_q, _c, o) => { trace.swaps.push({ de: o.de.adr, vers: o.vers.adr, montant: o.montant }); },
    bcProposerEnvoi: async (_q, _c, o) => { trace.envois.push(o); },
    choisirBrain: (a) => { api.brainAdr = a; }, bcRepeindre: () => { try { api.bcPeindreCommandes(); } catch (_) {} }, bcOuvrirPop: () => {},
    /* the Chat commands that are not in the section: recorded (their own benches run them) */
    ...Object.fromEntries(['bcCommandeGame', 'bcCommandeLog', 'bcCommandeLevel', 'bcCommandeRoll', 'bcCommandePostTask', 'bcCommandeDuel', 'bcCommandeSafety', 'bcCommandeExplain', 'bcCommandeWallet', 'bcCommandeGas', 'bcCommandeCoeur'].map((k) => [k, enregistrer(k)])),
    /* bcPeindreActions (the real Talk buttons) and bcTraderSurDemande (the real trade card): their reads, stubbed */
    repliqueDe: () => 'calm', humeurEtRessenti: () => 'calm', humeurAffichee: () => 'calm', adrBrainEq: (x, y) => String(x).toLowerCase() === String(y || '').toLowerCase(), brainHisto: null, bcRessenti: () => [],
    bcCercle: (a) => { trace.commandes.push(['bcCercle', a]); }, bcSaluer: () => {}, ouvrirProfil: () => {}, BC_AIFI_ETH: () => ({ adr: '0x' + '00'.repeat(20), sym: 'ETH', dec: 18 }),
    setTimeout: () => 0, clearTimeout: () => {}, bc: {},
    /* the daily census gate the Market reads by `typeof` (undefined = no census, as in the Market benches) */
    achatV4Recense: census, raisonV4Recensement: raisonCensus,
  };
  const morceaux = [
    entre(app, 'const bcEl = (tag, props = {}, enfants = []) => {', '\n};\n') + '\n};\n',
    fonction(app, 'bcMessage'), fonction(app, 'bcEtape'), fonction(app, 'bcBoutons'), 'function bcVue() {}\n', fonction(app, 'bcAvecWallet'),
    fonction(app, 'bcResoudre'), fonction(app, 'bcExecuterTexte'), fonction(app, 'bcEcrireModele'), fonction(app, 'bcPeindreActions'), fonction(app, 'bcTraderSurDemande'),
    entre(app, 'for (const p of PRECOMMANDES) {', '\n}\n') + '\n}\n',
    section,
  ];
  for (const [k, mo] of morceaux.entries()) if (mo.length < 12) throw new Error('piece ' + k + ' not found in app.html');
  ctx.brainAdr = sc.brain; ctx.compte = etat.compte;
  const noms = Object.keys(ctx);
  /* compiled ONCE per source (the mutants change the source, so the key): each mount calls it with a fresh scope */
  const cle = noms.join(',') + '\n' + morceaux.join('\n');
  const f = COMPILES.get(cle) || COMPILES.set(cle, new Function(...noms, morceaux.join('\n') + '\n;return { bcPeindreCommandes, bcPeindreActions, bcMarcheOuvert, envoyer: (t) => bcExecuterTexte(t), get bc() { return bc; }, '
    + 'get compte() { return compte; }, set compte(v) { compte = v; }, get brainAdr() { return brainAdr; }, set brainAdr(v) { brainAdr = v; }, get slotsCfg() { return slotsCfg; } };')).get(cle);
  const api = f(...noms.map((k) => ctx[k]));
  /* blocks viewed before (this panel), then the block shown */
  for (const a of sc.avant || []) { api.brainAdr = a; api.bcPeindreCommandes(); }
  api.brainAdr = sc.brain;
  if (sc.brain) { const r = sc.lignes.find((l) => l.adr === sc.brain); api.bcPeindreActions(sc.brain, r ? r.sym : 'HTZc'); }
  api.bcPeindreCommandes();
  return { api, d, $, trace, ctx };
}

/* ═══ A + B : every button, both states, every scenario ═══ */
const completer = (t) => t.replace('…', '1').replace(/to 0x$/, 'to 0x' + 'ab'.repeat(20)).replace(/^explain 0x$/, 'explain 0x' + 'cd'.repeat(32)).replace(/^safety $/, 'safety UNIT');
async function verifierTout(PC, { section = SECTION, app = APP } = {}) {
  const ko = [];
  for (const [nomSc, sc] of Object.entries(SCENARIOS)) for (const avecCompte of [false, true]) {
    const tag = nomSc + (avecCompte ? ' / wallet' : ' / no wallet');
    let m0;
    try { m0 = monter({ PC, section, app, sc, avecCompte }); } catch (e) { ko.push(tag + ' : mount ' + e.message); continue; }
    const grille = () => m0.d.document.querySelectorAll('#bcCmds button[data-cmd]');
    const cles = grille().map((b) => b.dataset.cmd);
    /* B : the Trade row */
    const t = m0.api.bc.tradeCible || null;
    if (!t || t.etat !== sc.attendu.etat || (t.cible ? t.cible.sym : null) !== sc.attendu.cible) ko.push(tag + ' : Trade target ' + JSON.stringify(t && { etat: t.etat, cible: t.cible && t.cible.sym }) + ' expected ' + JSON.stringify(sc.attendu));
    for (const b of grille()) {
      const k = b.dataset.cmd, lib = (b.querySelector('.bcLib') || b).textContent;
      if (b.disabled) ko.push(tag + ' : ' + k + ' is disabled');
      /* never a Buy / Sell on a block whose Market verdict does not pass */
      if ((k === 'buy_block' || k === 'sell_block') && !b.hidden) {
        const cible = b.dataset.cible || m0.api.brainAdr, v = m0.api.bcMarcheOuvert(cible);
        if (!v || v.ouvert !== true) ko.push(tag + ' : « ' + lib + ' » shown on a block whose Market verdict is ' + JSON.stringify(v && v.ouvert));
        if (/HTZc/.test(lib)) ko.push(tag + ' : « ' + lib + ' » offered');
      }
      if ((k === 'buy_stock' || k === 'sell_stock') && !b.hidden) {
        const ex = b.dataset.exemple || (k === 'buy_stock' ? 'NVDAc' : 'LLYc'), v = m0.api.bcMarcheOuvert(ADR(ex));
        if (!v || v.ouvert !== true) ko.push(tag + ' : « ' + lib + ' » example ' + ex + ' has no open market');
      }
    }
    if (sc.attendu.etat === 'AUCUN') for (const k of ['buy_block', 'sell_block', 'buy_stock', 'sell_stock']) { const b = grille().find((x) => x.dataset.cmd === k); if (b && !b.hidden) ko.push(tag + ' : ' + k + ' shown with no open market anywhere'); }
    /* the Trade line: present iff the row left the block shown; a button; its click leads somewhere */
    const pT = m0.d.document.querySelector('#bcPre').parentNode.querySelector('.bcRaisons'), lb = pT && pT.querySelector('button');
    if (sc.attendu.etat === 'CE_BLOC' && pT && !pT.hidden) ko.push(tag + ' : a Trade line on an open block (« ' + pT.textContent + ' »)');
    if (sc.attendu.etat !== 'CE_BLOC') {
      if (!lb || pT.hidden) ko.push(tag + ' : no clickable Trade line');
      else {
        if (nomSc === 'htz' && lb.textContent !== 'HTZc has no open market yet — trading AAPLc instead') ko.push(tag + ' : line « ' + lb.textContent + ' »');
        if (nomSc === 'aucun' && !/^HTZc has no open market yet, and no other block with an open market is read — see the Market$/.test(lb.textContent)) ko.push(tag + ' : line « ' + lb.textContent + ' »');
        const avant = m0.d.document.querySelector('#bcFil').children.length, aller = m0.trace.allerA.length;
        await lb.click(); await vider();
        const fil = m0.d.document.querySelector('#bcFil');
        if (lb.dataset.lien === 'raison') {
          const msg = fil.lastElementChild, ouvrir = msg && msg.querySelectorAll('button').find((x) => x.textContent === 'Open the Market');
          const raison = m0.api.bcMarcheOuvert(HTZ).raison;
          if (fil.children.length !== avant + 1 || !raison || !msg.textContent.includes(raison)) ko.push(tag + ' : the line does not show HTZc\'s measured reason (« ' + (msg ? msg.textContent.slice(0, 160) : '') + ' »)');
          if (!ouvrir) ko.push(tag + ' : the reason does not lead to the Market');
          else { await ouvrir.click(); if (m0.trace.allerA[m0.trace.allerA.length - 1] !== 'trade') ko.push(tag + ' : « Open the Market » opened ' + m0.trace.allerA.join(',')); }
        } else if (m0.trace.allerA.length !== aller + 1 || m0.trace.allerA[aller] !== 'trade') ko.push(tag + ' : the line does not open the Market');
      }
    }
    /* A : click each visible grid button on a FRESH mount (one effect per click, nothing carried over) */
    for (const k of cles) {
      const m = monter({ PC, section, app, sc, avecCompte });
      const b = m.d.document.querySelectorAll('#bcCmds button[data-cmd]').find((x) => x.dataset.cmd === k);
      if (!b || b.hidden) continue;
      CLICS.n += 1; CLICS.cles.add(k);
      const lib = (b.querySelector('.bcLib') || b).textContent;
      const fil = m.d.document.querySelector('#bcFil'), saisie = m.d.document.querySelector('#bcSaisie');
      const n0 = fil.children.length, c0 = m.trace.commandes.length;
      const connecte = b.dataset.connecter === '1';
      if (!avecCompte && ['spin', 'level', 'wallet'].includes(k) && !connecte) ko.push(tag + ' : ' + k + ' needs a wallet and does not connect first');
      if (avecCompte && connecte) ko.push(tag + ' : ' + k + ' asks to connect a wallet already connected');
      await b.click(); await vider();
      const ecrit = saisie.value, effet = ecrit || fil.children.length > n0 || m.trace.commandes.length > c0 || m.trace.swaps.length || m.trace.connecter;
      if (!effet) { ko.push(tag + ' : « ' + lib + ' » (' + k + ') clicked: no effect'); continue; }
      if (connecte && (!m.trace.connecter || !m.api.compte)) ko.push(tag + ' : ' + k + ' did not connect the wallet first');
      /* a written model, completed as a person would, must reach its handler (no refusal) */
      if (ecrit) {
        const note = m.d.document.querySelector('#bcNote');
        const f1 = fil.children.length, c1 = m.trace.commandes.length, s1 = m.trace.swaps.length;
        const okEnvoi = await m.api.envoyer(completer(ecrit));
        await vider();
        if (!okEnvoi || (fil.children.length === f1 && m.trace.commandes.length === c1 && m.trace.swaps.length === s1 && !m.trace.envois.length)) ko.push(tag + ' : « ' + lib + ' » wrote « ' + ecrit + ' », refused once completed (« ' + note.textContent + ' »)');
        if ((k === 'buy_block' || k === 'sell_block' || k === 'buy_stock' || k === 'swap') && m.trace.swaps.length) {
          const s = m.trace.swaps[m.trace.swaps.length - 1], tok = k === 'sell_block' ? s.de : s.vers;
          if (tok === HTZ) ko.push(tag + ' : « ' + lib + ' » prepared a card on HTZc');
          const v = m.api.bcMarcheOuvert(tok);
          if (tok !== '0x' + '00'.repeat(20) && (!v || v.ouvert !== true)) ko.push(tag + ' : « ' + lib + ' » prepared a card on a block with no open market (' + tok + ')');
          if ((k === 'buy_block' || k === 'sell_block') && sc.attendu.cible && v && v.sym !== sc.attendu.cible) ko.push(tag + ' : « ' + lib + ' » card on ' + v.sym + ', expected ' + sc.attendu.cible);
        }
      }
    }
    /* a wallet that stays closed: one line, nothing run, the button still clickable */
    if (!avecCompte) for (const k of ['spin', 'level', 'wallet']) {
      const m = monter({ PC, section, app, sc, avecCompte, walletAccepte: false });
      const b = m.d.document.querySelectorAll('#bcCmds button[data-cmd]').find((x) => x.dataset.cmd === k);
      if (!b) continue;
      await b.click(); await vider();
      const note = m.d.document.querySelector('#bcNote').textContent;
      if (m.trace.connecter !== 1 || !/needs a wallet: it was not connected\. Nothing was asked\./.test(note) || m.d.document.querySelector('#bcSaisie').value || b.disabled) ko.push(tag + ' : ' + k + ' with the wallet refused : « ' + note + ' » / ' + m.trace.connecter + ' / disabled ' + b.disabled);
    }
    /* Talk : Trade for me on HTZc (refused verdict) -> no card, its reason, the Market */
    if (sc.brain === HTZ && sc.lignes.length) {
      const m = monter({ PC, section, app, sc, avecCompte });
      const b = m.d.document.querySelector('#bcParlerChat').querySelectorAll('button').find((x) => /^Trade for me/.test((x.querySelector('.bcLib') || x).textContent));
      if (!b) ko.push(tag + ' : no Trade for me button');
      else {
        await b.click(); await vider();
        const msg = m.d.document.querySelector('#bcFil').lastElementChild;
        if (m.trace.swaps.length) ko.push(tag + ' : Trade for me prepared a card on HTZc');
        if (!msg || !/HTZc has no open market yet/.test(msg.textContent) || !msg.querySelectorAll('button').some((x) => x.textContent === 'Open the Market')) ko.push(tag + ' : Trade for me on HTZc : « ' + (msg ? msg.textContent.slice(0, 160) : '') + ' »');
      }
    }
  }
  return ko;
}

/* ═══ C : PARITY with the REAL Market row ═══ */
function ligneMarche(app) {
  const iP = app.indexOf('function peindreTrending() {'), iI = app.indexOf('<div class="trInfo">', iP), i0 = app.indexOf('(function () {', iI), i1 = app.indexOf("})() + '</li>'", i0);
  if (!(iP > 0 && iI > iP && i0 > iI && i1 > i0)) throw new Error('the Market row button IIFE is not found');
  return new Function('l', 'poolDecouvertPour', 'avecPoolAction', 'verdictRoutage', 'ACTIONS_PAR_ADR', 'LIQ_MIN_BUY_USD', 'enTexte', 'TBLOCK', 'raisonSansBuy', 'achatV4Recense', 'raisonV4Recensement', 'return ' + app.slice(i0, i1 + 4) + ';');
}
async function verifierParite(PC, { section = SECTION, app = APP } = {}) {
  const ko = [];
  const marche = ligneMarche(app);
  const photos = ['trending-raisons-longues-20261025.json', 'trending-prod-20261025-aaplc.json', 'trending-prod-20261025-tslac.json', 'trending-prod-20261025-nonlues.json'];
  const lignes = [];
  for (const p of photos) { const j = JSON.parse(lire('mesures/' + p)); for (const l of j.lignes || []) if (l && /^0x[0-9a-fA-F]{40}$/.test(String(l.adr))) lignes.push(l); }
  /* synthetic rows: one per branch of the chain */
  const S = (o) => ({ sym: 'SYN', liquiditeUsd: 10000, volume24hUsd: 1, quoteAdr: USDC, routeAction: null, achat: null, ...o });
  const synth = [
    S({ adr: '0x' + '51'.repeat(20) }), S({ adr: '0x' + '52'.repeat(20), liquiditeUsd: 100 }), S({ adr: '0x' + '53'.repeat(20), achat: { cle: { fee: 1 } } }), S({ adr: '0x' + '54'.repeat(20), achat: { cle: { fee: 1 } }, liquiditeUsd: 10 }),
    S({ adr: '0x' + '55'.repeat(20), routeAction: { achetable: false, meilleure: 'aero-new' } }), S({ adr: '0x' + '5b'.repeat(20), routeAction: { achetable: false, meilleure: 'aero-new' }, liquiditeUsd: 40 }), S({ adr: '0x' + '56'.repeat(20), achatRefus: { code: 'POOL_VIDE', phrase: 'empty pool' } }),
    S({ sym: 'AAPLc', adr: AAPL }), S({ sym: 'AAPLc', adr: AAPL, liquiditeUsd: 499 }), S({ sym: 'LLYc', adr: LLY, dex: 'uniswap', poolAdr: null }), S({ sym: 'LLYc', adr: LLY, dex: 'uniswap', poolAdr: null, liquiditeUsd: 3 }),
    S({ sym: 'HTZc', adr: HTZ, liquiditeUsd: 0.81 }), S({ adr: '0x' + '57'.repeat(20), dex: 'pancakeswap', poolAdr: '0x' + '58'.repeat(20) }), S({ adr: '0x' + '59'.repeat(20), dex: 'uniswap', poolAdr: '0x' + '5a'.repeat(20) }),
  ];
  const pools = new Map([['0x' + '51'.repeat(20), { isTbFeeHook: true }], ['0x' + '52'.repeat(20), { confiance: 'NOTRE' }]]);
  for (const recense of [false, true]) {
    const census = (a) => recense && String(a).toLowerCase() === LLY;
    const raisonCensus = (a) => 'census: ' + String(a).slice(0, 10) + ' fails the rule';
    const tous = [...lignes, ...synth].map((l) => ({ ...l, adr: String(l.adr).toLowerCase() }));
    /* the index holds ONE row per address (marcheParAdr): the rows are judged in lots where each address appears once */
    const lots = [];
    for (const l of tous) { let lot = lots.find((x) => !x.some((y) => y.adr === l.adr)); if (!lot) lots.push(lot = []); lot.push(l); }
    for (const lot of lots) {
    /* the census helpers the Market reads by `typeof`: given to both, the same */
    let m;
    try { m = monter({ PC, section, app, sc: { brain: null, lignes: lot, pools: [...pools.keys()] }, avecCompte: true, census, raisonCensus }); } catch (e) { ko.push('mount: ' + e.message); return ko; }
    const verdictPanneau = (a) => m.api.bcMarcheOuvert(a);
    for (const l0 of lot) {
      const l = { ...l0, adr: String(l0.adr).toLowerCase() };
      const html = marche(l, (a) => pools.get(String(a).toLowerCase()) || null, avecPoolAction, verdictRoutage, new Set(ACTIONS_COINBASE.map((a) => String(a.adr).toLowerCase())), 500, (t) => String(t), TBLOCK, raisonSansBuy, census, raisonCensus);
      const buy = /data-acheter(?:-rail|-fiche)?="/.test(html);
      const rm = /<p class="note trRaison">([\s\S]*?)<\/p>/.exec(html);
      const v = verdictPanneau(l.adr);
      const ouvert = !!(v && v.ouvert === true);
      if (l.routeAction && l.routeAction.code === 'ROUTE_EN_COURS') { if (buy || ouvert) ko.push('checking row ' + l.sym + ' : Market buy ' + buy + ', panel ' + JSON.stringify(v && v.ouvert)); continue; }
      if (buy !== ouvert) ko.push((recense ? '[census] ' : '') + l.sym + ' ' + l.adr.slice(0, 10) + ' : Market Buy ' + buy + ', panel ' + JSON.stringify(v && v.ouvert));
      if (!buy && rm && v && v.raison !== rm[1]) ko.push((recense ? '[census] ' : '') + l.sym + ' : reason differs\n    Market « ' + rm[1] + ' »\n    panel  « ' + v.raison + ' »');
    }
    }
    vu(tous.length > 40, 'parity runs on ' + tous.length + ' rows (' + lignes.length + ' measured)');
  }
  return ko;
}

/* ═══ the pure rule (panneau-commandes.js): every state of etatCommande is clickable; cibleTrade never targets a failing verdict ═══ */
function verifierRegle(PC) {
  const ko = [];
  const slots = [{}, { lu: true, rate: true }, { lu: true }, { lu: true, contrat: true }, { lu: true, contrat: true, enCours: true }];
  for (const g of PC.GROUPES) for (const cle of g.cmds) for (const compte of [false, true]) for (const bloc of [false, true]) for (const s of slots)
    for (const duels of [null, { contrat: false }, { contrat: true, ouverts: false }, { contrat: true, ouverts: true }]) {
      const e = PC.etatCommande(cle, { compte, bloc, slots: s, duels });
      if (!e.cache && e.actif !== true) ko.push(cle + ' inactive in ' + JSON.stringify({ compte, bloc, s, duels }));
      if (e.connecter && compte) ko.push(cle + ' asks to connect with a wallet');
    }
  const v = (m) => (a) => m[a] || null;
  const B = { adr: '0x' + '0b'.repeat(20), sym: 'B' }, X = { adr: '0x' + '0c'.repeat(20), sym: 'X' }, Y = { adr: '0x' + '0d'.repeat(20), sym: 'Y' };
  const cas = [
    [{ [B.adr]: { ouvert: true } }, [X], 'CE_BLOC', 'B'], [{ [B.adr]: { ouvert: false }, [X.adr]: { ouvert: false }, [Y.adr]: { ouvert: true } }, [X, Y], 'BASCULE', 'Y'],
    [{ [B.adr]: { ouvert: false }, [X.adr]: { ouvert: null } }, [X], 'AUCUN', null], [{}, [X, Y], 'AUCUN', null], [{ [B.adr]: { ouvert: false } }, [B], 'AUCUN', null],
  ];
  for (const [ver, cands, etat, sym] of cas) { const t = PC.cibleTrade({ bloc: B, verdict: v(ver), candidats: cands }); if (t.etat !== etat || (t.cible ? t.cible.sym : null) !== sym) ko.push('cibleTrade ' + JSON.stringify(ver) + ' -> ' + t.etat + '/' + (t.cible && t.cible.sym)); }
  return ko;
}

/* ═══ run: the real code, then the mutants ═══ */
const PC = await import('./panneau-commandes.js');
const dire = (k, m) => { if (k.length) console.log('KO ' + m + '\n  ' + k.slice(0, 12).join('\n  ') + (k.length > 12 ? '\n  … ' + (k.length - 12) + ' more' : '')); vu(k.length === 0, m); };
dire(verifierRegle(PC), 'R every command state is clickable (connect first, never disabled); cibleTrade never targets a failing or unread verdict');
CLICS.n = 0; CLICS.cles.clear();
dire(await verifierTout(PC), 'A+B every grid button, no wallet and wallet, 7 Trade scenarios: never disabled, a click effect, models reach their handler; HTZc -> open-market target; none -> no Buy');
/* the walk itself is counted: every grid command was clicked, in every state (a walk that clicked nothing would be green too) */
vu(CLICS.n >= 200 && PC.GROUPES.flatMap((g) => g.cmds).filter((k) => k !== 'settle_spin').every((k) => CLICS.cles.has(k)), 'A the walk clicked ' + CLICS.n + ' buttons, ' + CLICS.cles.size + ' distinct commands (settle_spin is hidden without a spin of yours)');
console.log('  walk: ' + CLICS.n + ' clicks, commands ' + [...CLICS.cles].join(' '));
dire(await verifierParite(PC), 'C the panel verdict = the REAL Market row (Buy and reason) on 4 measured photos + synthetic branches, with and without the census');

const MUTANTS = [
  ['R', 'module', 'a wallet-needing button greyed again (the code before)', "  if (cle === 'level' && !ctx.compte) return etat({ connecter: true,", "  if (cle === 'level' && !ctx.compte) return etat({ actif: false, connecter: true,"],
  ['R', 'module', 'cibleTrade takes a candidate not read', "(v(c.adr) || {}).ouvert === true) || null;", "(v(c.adr) || {}).ouvert !== false) || null;"],
  ['A', 'section', 'the button disabled again without a wallet', "  b.disabled = false;\n", "  b.disabled = !!e.connecter;\n"],
  ['A', 'section', 'no connection first: the wallet-needing click runs as before', "  if (!e.connecter) return true;\n", "  return true;\n"],
  ['A', 'app', 'the chip loop does not connect first', "    if (!(await bcConnecterAvant(p))) return;\n", "\n"],
  ['B', 'section', 'Buy stays on the block shown (no switch: the dead Buy HTZc)', "      b.dataset.cible = t.cible && autre ? t.cible.adr : '';", "      b.dataset.cible = '';"],
  ['B', 'section', 'Buy / Sell shown with no open market anywhere', "      b.hidden = !t.cible;\n", "      b.hidden = false;\n"],
  ['B', 'section', 'the Trade line is not clickable', "  if (!b) { p.textContent = ''; b = bcEl('button', { type: 'button', cls: 'lien bcTradeLigne' }); b.addEventListener('click', () => { void bcTradeLigneClic(); }); p.append(b); }", "  if (!b) { p.textContent = ''; b = bcEl('button', { type: 'button', cls: 'lien bcTradeLigne' }); p.append(b); }"],
  ['B', 'section', 'the reason click does not lead to the Market', "    bcBoutons(m, [['Open the Market', () => bcOuvrirMarche()]]);\n    return;\n  }\n  bcOuvrirMarche();", "    return;\n  }\n  bcOuvrirMarche();"],
  ['B', 'section', 'recently viewed not preferred', "  for (const a of bcVusRecents) ajouter(a, null);\n", "\n"],
  ['B', 'section', 'the stock example ignores the verdict', "  if (r && r.ok) { const v = bcMarcheOuvert(r.adr); if (v && v.ouvert === true) return sym; }", "  if (r && r.ok) return sym;"],
  ['B', 'app', 'Trade for me prepares a card on a refused block', "  if (vMarche && vMarche.ouvert === false) {\n", "  if (false) {\n"],
  ['C', 'section', 'the panel forgets the liquidity floor', "  const liqOk = (l.liquiditeUsd || 0) >= LIQ_MIN_BUY_USD;\n  const ouvert = (devise)", "  const liqOk = true;\n  const ouvert = (devise)"],
  ['C', 'section', 'the panel skips the census gate', "(vR.achetableIci && actionRegistre && typeof achatV4Recense === 'function' && achatV4Recense(l.adr)))) return ouvert(", "(vR.achetableIci && actionRegistre))) return ouvert("],
  ['C', 'section', 'the panel opens the aero-new rail without depth', "  if (liqOk && l.routeAction && l.routeAction.achetable === false && l.routeAction.meilleure === 'aero-new') return ouvert('USDC');", "  if (l.routeAction && l.routeAction.achetable === false && l.routeAction.meilleure === 'aero-new') return ouvert('USDC');"],
  ['C', 'section', 'the panel says another reason than the Market', "  return { ouvert: false, raison: String(raisonV4 || (raisonSb && raisonSb.phrase) || ''),", "  return { ouvert: false, raison: String((raisonSb && raisonSb.phrase) || ''),"],
  ['C', 'app', 'the Market row changes (no floor) and the panel does not follow', "        if (feeOk && liqOk) {\n          return avecPair(", "        if (feeOk) {\n          return avecPair("],
];
let tues = 0;
for (const [lot, ou, nom, de, a] of MUTANTS) {
  const src = ou === 'module' ? SRC_PC : ou === 'section' ? SECTION : APP;
  if (src.split(de).length !== 2) throw new Error('mutant « ' + nom + ' » : anchor missing or repeated');
  const mute = src.replace(de, () => a);
  let PCm = PC, sec = SECTION, appM = APP;
  if (ou === 'module') { const { writeFileSync, mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path'); const { pathToFileURL } = await import('node:url');
    const dir = mkdtempSync(join(tmpdir(), 'pb-')), f = join(dir, 'pc.mjs'); writeFileSync(f, mute); PCm = await import(pathToFileURL(f).href); }
  if (ou === 'section') sec = mute;
  if (ou === 'app') { appM = mute; sec = entre(appM, '/* ══ LE PANNEAU EN QUATRE GROUPES', '/* ══ FIN DES GROUPES DU PANNEAU */'); }
  let k = [];
  try {
    if (lot === 'R') k = verifierRegle(PCm).concat(await verifierTout(PCm, { section: sec, app: appM }));
    if (lot === 'A' || lot === 'B') k = await verifierTout(PCm, { section: sec, app: appM });
    if (lot === 'C') k = await verifierParite(PCm, { section: sec, app: appM });
  } catch (e) { k = ['exception: ' + e.message]; }
  if (process.env.VERBEUX) console.log('  [' + lot + '] ' + nom + ' -> ' + String(k[0]).slice(0, 160));
  vu(k.length > 0, 'mutant ' + lot + ' « ' + nom + ' » : RED');
  if (k.length > 0) tues += 1;
}
console.log((ko ? 'KO' : 'ok') + ' panneau-boutons - ' + n + ' assertions, ' + ko + ' KO, ' + tues + '/' + MUTANTS.length + ' mutants killed ; DOES NOT PROVE a real wallet, browser rendering, that the planner accepts the card');
process.exit(ko ? 1 : 0);
