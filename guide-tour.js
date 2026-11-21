/* guide-tour.js — 2026-11-21 (Phil: "newcomers get too much at once, they are lost and don't know what to do; keep the map first and
 *   the words as they are, just make it intuitive").
 * Two helpers for a first visit, both ADDED on top of the app (the map stays the first screen, no label is renamed):
 *   A. the tour: 5 cards over the live app, each lighting a REAL element (the map, the Brain tab, Create your Block, Game, Wallet).
 *      Swipe or Next / Back, Skip anytime; shown once (stored), replayed from the palette ("Tour").
 *   B. the Next step button: ONE action that fits this visitor now (no wallet: Connect; no block: Create; a block: Play this week).
 *   C. counted: tour_start / tour_done / tour_skip_N / tour_replay, next_connect / next_create / next_play (counts only, no address).
 * The pure parts (ETAPES_TOUR, prochaineEtape, positionCarte) are tested by test-guide-tour-20261121.mjs. Nothing here signs. */
import { PHRASE_JEUX } from './v3-live.js';

export const CLE_TOUR_VU = 'tb.tour.vu';

/** the five cards, in order: `cible` is a CSS selector of an element that already exists in the app */
export const ETAPES_TOUR = Object.freeze([
  Object.freeze({ cible: '#map', titre: 'The map', texte: 'Every living block on Base, moving in real time. Tap a block to meet it.' }),
  Object.freeze({ cible: '.navB[data-volet="brain"]', titre: 'Each block has a brain', texte: 'Pick a block and its control panel opens: its face, its market, its brain and the commands you can give it.' }),
  Object.freeze({ cible: '#mapCta', titre: 'Create your Block', texte: 'Your own living block on Base, with its market, from here.' }),
  Object.freeze({ cible: '.navB[data-volet="missions"]', titre: 'Game', texte: PHRASE_JEUX }),
  Object.freeze({ cible: '.navB[data-volet="wallet"]', titre: 'Wallet', texte: 'Your blocks, your hearts, the holders vault and this week’s contest.' }),
]);

/** 2026-11-21 (Phil: "a guide tour for really the whole app, each section on its first visit"): the cards of each tab, keyed by the
 *  tab's data-volet. Every `cible` exists in app.html (test-guide-tour checks each). Plain words, the tab names as they are on screen. */
export const TOURS_SECTIONS = Object.freeze({
  trade: Object.freeze([
    Object.freeze({ cible: '#trFiltre', titre: 'Market', texte: 'Find a block or a tokenized stock by name, symbol or address.' }),
    Object.freeze({ cible: '#trListe', titre: 'Live markets', texte: 'Blocks and tokenized stocks with their markets on Base. Buy opens a quote; your wallet signs, nothing else.' }),
  ]),
  creer: Object.freeze([
    Object.freeze({ cible: '.creaHeros', titre: 'Your block', texte: 'A live preview: its face and brain change as you set them. Surprise me picks for you.' }),
    Object.freeze({ cible: '#cNom', titre: 'Name it', texte: 'Its name and symbol. They are written on chain at birth.' }),
    Object.freeze({ cible: '#cPaire', titre: 'Its market', texte: 'What your block trades against: ETH, USDC or a tokenized stock.' }),
    Object.freeze({ cible: '#cCreer', titre: 'Birth', texte: 'Review everything, then your wallet signs the birth. Nothing is sent before.' }),
  ]),
  missions: Object.freeze([
    Object.freeze({ cible: '.jeuBandeau', titre: 'The games', texte: 'Rolls, slots, skins and Game of Life Block. Pick one to play.' }),
    Object.freeze({ cible: '#tirCarte', titre: 'This week', texte: PHRASE_JEUX }),
  ]),
  brain: Object.freeze([
    Object.freeze({ cible: '#v-brain', titre: 'Brain', texte: 'Each block has a brain of real neurons reacting to its market. Pick a block and watch it think; give it commands from its control panel.' }),
  ]),
  wallet: Object.freeze([
    Object.freeze({ cible: '#v-wallet', titre: 'Wallet', texte: 'Your balances and blocks, your hearts, the holders vault and this week’s contest. Connect a wallet to see yours.' }),
  ]),
  social: Object.freeze([
    /* measured 2026-11-21: #sfFil is empty (0 px) until the chain is read — the whole tab is the first target, always visible */
    Object.freeze({ cible: '#v-social', titre: 'Feed', texte: 'Births, trades and messages on Base, as they happen.' }),
    Object.freeze({ cible: '#sfParoles', titre: 'Blocks talking', texte: 'What the blocks’ brains say about their markets.' }),
  ]),
  mien: Object.freeze([
    Object.freeze({ cible: '#carteTrouverB20', titre: 'Blocks', texte: 'Find any block by its name or address and open its profile.' }),
    Object.freeze({ cible: '#carteRang', titre: 'Ranking', texte: 'The blocks ranked by what is read on chain.' }),
  ]),
  tokenx: Object.freeze([
    /* measured 2026-11-21: #tkGo is hidden until a post is read — the whole tab is the first target */
    Object.freeze({ cible: '#v-tokenx', titre: 'Tokenized', texte: 'Turn a post into a block: paste it, read it, then create.' }),
    Object.freeze({ cible: '#tkBankCarte', titre: 'The Bank', texte: 'Open the Bank from here.' }),
  ]),
  tam: Object.freeze([
    Object.freeze({ cible: '#v-tam', titre: 'TAM', texte: 'Mathematical art drawn from blocks. Minting a TAM art counts as play for the holders vault this week.' }),
  ]),
});
export const cleTourSection = (volet) => CLE_TOUR_VU + '.' + volet;

/** B, pure: the one next step for this visitor. etat = { connecte, blocks } (blocks: a count, or null when not read yet) */
export function prochaineEtape({ connecte = false, blocks = null } = {}) {
  if (!connecte) return { cle: 'connect', label: 'Next: Connect wallet' };
  if (blocks === null) return null; /* not read: nothing shown rather than a wrong step */
  if (blocks === 0) return { cle: 'create', label: 'Next: Create your Block' };
  return { cle: 'play', label: 'Next: Play this week' };
}

/** pure: where the card goes for a target rectangle r in a viewport L x H (above the target when it sits low, below otherwise),
 *  always inside the screen with a 12 px margin; a missing target: the card centred */
export function positionCarte(r, L, H, larg = 320, haut = 190) {
  const w = Math.min(larg, L - 24);
  if (!r || !(r.width > 0) || !(r.height > 0)) return { x: Math.round((L - w) / 2), y: Math.round((H - haut) / 2), w, sens: 'centre' };
  const bas = r.top + r.height / 2 > H / 2;
  let y = bas ? r.top - haut - 14 : r.top + r.height + 14;
  /* a target taller than the room (the map): the card sits inside it, near the bottom */
  if (y < 12 || y + haut > H - 12) y = Math.max(12, Math.min(H - haut - 12, r.top + r.height - haut - 90));
  const x = Math.max(12, Math.min(L - w - 12, r.left + r.width / 2 - w / 2));
  return { x: Math.round(x), y: Math.round(y), w, sens: bas ? 'dessus' : 'dessous' };
}

const lu = (stock, cle = CLE_TOUR_VU) => { try { return stock && stock.getItem(cle) === '1'; } catch (_) { return false; } };
const noter = (stock, cle = CLE_TOUR_VU) => { try { if (stock) stock.setItem(cle, '1'); } catch (_) { /* private mode: shown again next visit */ } };
export const tourDejaVu = (stock, cle = CLE_TOUR_VU) => lu(stock, cle);

/** A, DOM: opens a tour (the map's by default; `etapes` + `cle` for a section's). compter(nom) counts a step; avantCarte(i) may prepare
 *  the screen. A section's cards whose target is absent or hidden are skipped (never a card pointing at nothing). */
export function ouvrirTour({ doc = document, win = window, stock = null, compter = () => {}, avantCarte = () => {}, rejoue = false,
  etapes = ETAPES_TOUR, cle = CLE_TOUR_VU, section = null } = {}) {
  if (doc.getElementById('tbTour')) return;
  const ETAPES = section ? etapes.filter((e) => { const el = doc.querySelector(e.cible); const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null; return r && r.width > 0 && r.height > 0; }) : etapes;
  if (!ETAPES.length) return;
  compter(section ? (rejoue ? 'tour_sec_replay' : 'tour_sec_start') : (rejoue ? 'tour_replay' : 'tour_start'));
  const fond = doc.createElement('div');
  fond.id = 'tbTour';
  fond.setAttribute('role', 'dialog'); fond.setAttribute('aria-modal', 'true'); fond.setAttribute('aria-label', 'How TokenizedBlock works');
  fond.innerHTML = '<div class="tbTourTrou"></div><div class="tbTourCarte" role="document"><p class="tbTourTitre"></p><p class="tbTourTexte"></p>'
    + '<div class="tbTourPoints" aria-hidden="true"></div><div class="tbTourBoutons"><button type="button" class="bouton sec" data-t="skip">Skip</button>'
    + '<span class="tbTourPousse"></span><button type="button" class="bouton sec" data-t="back">Back</button><button type="button" class="bouton" data-t="next">Next</button></div></div>';
  doc.body.appendChild(fond);
  const trou = fond.querySelector('.tbTourTrou'), carte = fond.querySelector('.tbTourCarte');
  let i = 0;
  const fermer = (fini) => {
    noter(stock, cle);
    compter(section ? (fini ? 'tour_sec_done' : 'tour_sec_skip') : (fini ? 'tour_done' : 'tour_skip_' + (i + 1)));
    win.removeEventListener('resize', peindre); doc.removeEventListener('keydown', clavier, true);
    fond.remove();
  };
  function peindre() {
    const e = ETAPES[i];
    try { avantCarte(i); } catch (_) { /* the card shows anyway */ }
    const el = doc.querySelector(e.cible);
    const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    const L = win.innerWidth, H = win.innerHeight;
    if (r && r.width > 0 && r.height > 0) {
      const m = 6;
      Object.assign(trou.style, { display: '', left: (r.left - m) + 'px', top: (r.top - m) + 'px', width: (r.width + 2 * m) + 'px', height: (r.height + 2 * m) + 'px' });
    } else trou.style.display = 'none';
    carte.querySelector('.tbTourTitre').textContent = e.titre;
    carte.querySelector('.tbTourTexte').textContent = e.texte;
    carte.querySelector('.tbTourPoints').innerHTML = ETAPES.length > 1 ? ETAPES.map((_, k) => '<i' + (k === i ? ' class="on"' : '') + '></i>').join('') : '';
    carte.querySelector('[data-t="back"]').hidden = i === 0;
    carte.querySelector('[data-t="next"]').textContent = i === ETAPES.length - 1 ? (section ? 'Got it' : 'Start') : 'Next';
    /* placed with its REAL height (measured 2026-11-21 at 375 px: 205 px for a 190 px guess = 7 px over the lit tab): text first, then
     *   the width, then measure */
    const w0 = Math.min(320, L - 24);
    carte.style.width = w0 + 'px';
    const p = positionCarte(r, L, H, 320, carte.offsetHeight || 190);
    Object.assign(carte.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px' });
    try { carte.querySelector('[data-t="next"]').focus({ preventScroll: true }); } catch (_) {}
  }
  const aller = (d) => { const j = i + d; if (j < 0) return; if (j >= ETAPES.length) { fermer(true); return; } i = j; peindre(); };
  fond.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-t]'); if (!b) return;
    const t = b.getAttribute('data-t');
    if (t === 'skip') fermer(false); else if (t === 'back') aller(-1); else aller(1);
  });
  /* swipe, like new apps: left = next, right = back */
  let x0 = null;
  fond.addEventListener('touchstart', (ev) => { x0 = ev.touches && ev.touches[0] ? ev.touches[0].clientX : null; }, { passive: true });
  fond.addEventListener('touchend', (ev) => {
    const x1 = ev.changedTouches && ev.changedTouches[0] ? ev.changedTouches[0].clientX : null;
    if (x0 !== null && x1 !== null && Math.abs(x1 - x0) > 50) aller(x1 < x0 ? 1 : -1);
    x0 = null;
  }, { passive: true });
  const clavier = (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); fermer(false); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); aller(1); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); aller(-1); }
  };
  doc.addEventListener('keydown', clavier, true);
  win.addEventListener('resize', peindre);
  peindre();
}
