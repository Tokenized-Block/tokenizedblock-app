/* test-guide-tour-20261121.mjs — the first-visit tour and the Next step button (guide-tour.js, Phil 2026-11-21).
 * CHECKS: (1) every card lights an element that EXISTS in app.html (a tour pointing at nothing is worse than none); (2) the Game card says
 *   the one sentence of v3-live.js (no second copy of "what counts"); (3) prochaineEtape: no wallet -> Connect, blocks not read -> nothing
 *   (never a wrong step), 0 -> Create, >0 -> Play; (4) positionCarte keeps the card on screen at 375 px and 1280 px, above a low target,
 *   below a high one, centred without a target; (5) every counted name is in the server's funnel whitelist (else it is dropped silently);
 *   (6) the app wires it: import, once on a first visit, the palette entry, the button's three actions; (7) the map stays the first tab.
 * DOES NOT PROVE: the look in a browser, a swipe on a real phone, that newcomers understand it (tour_skip_N will say where they leave). */
import { readFileSync } from 'node:fs';
import { ETAPES_TOUR, prochaineEtape, positionCarte, CLE_TOUR_VU, tourDejaVu, TOURS_SECTIONS, cleTourSection } from './guide-tour.js';
import { PHRASE_JEUX } from './v3-live.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const app = readFileSync(new URL('./app.html', import.meta.url), 'utf8'), srv = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');

/* (1) the targets exist */
const existe = (sel) => {
  let m;
  if ((m = /^#([\w-]+)$/.exec(sel))) return new RegExp('id="' + m[1] + '"').test(app);
  if ((m = /^\.navB\[data-volet="(\w+)"\]$/.exec(sel))) return new RegExp('class="navB"[^>]*data-volet="' + m[1] + '"').test(app);
  if ((m = /^\.([\w-]+)$/.exec(sel))) return new RegExp('<[a-z]+[^>]*class="(?:[^"]* )?' + m[1] + '(?: [^"]*)?"').test(app);
  return false;
};
t('(1) five cards', ETAPES_TOUR.length === 5);
for (const e of ETAPES_TOUR) t('(1) card "' + e.titre + '" lights an element that exists: ' + e.cible, existe(e.cible));
t('(1) witness: a missing target is caught', existe('#nopeNothing') === false && existe('.navB[data-volet="nope"]') === false);
/* (2) */
t('(2) the Game card is v3-live.js\'s sentence', ETAPES_TOUR[3].texte === PHRASE_JEUX);
/* (3) */
const p = (x) => { const r = prochaineEtape(x); return r ? r.cle : null; };
t('(3) no wallet -> connect; not read -> nothing; 0 -> create; 2 -> play', p({}) === 'connect' && p({ connecte: true, blocks: null }) === null
  && p({ connecte: true, blocks: 0 }) === 'create' && p({ connecte: true, blocks: 2 }) === 'play');
/* (4) */
const dans = (q, L, H) => q.x >= 12 && q.x + q.w <= L - 12 + 0.5 && q.y >= 12 && q.y + 190 <= H - 12 + 0.5;
const nav = { left: 300, top: 760, width: 40, height: 50 }, haut = { left: 1100, top: 20, width: 140, height: 40 }, carte = { left: 0, top: 60, width: 1280, height: 700 };
const a = positionCarte(nav, 1280, 820), b = positionCarte(haut, 1280, 820), c = positionCarte(carte, 1280, 820);
t('(4) a low target (the tab bar): the card above it, on screen', a.sens === 'dessus' && a.y + 190 <= nav.top && dans(a, 1280, 820), JSON.stringify(a));
t('(4) a high target (Create): the card below it, on screen', b.sens === 'dessous' && b.y >= haut.top + haut.height && dans(b, 1280, 820), JSON.stringify(b));
t('(4) the whole map: the card inside, on screen', dans(c, 1280, 820), JSON.stringify(c));
const m = positionCarte({ left: 330, top: 750, width: 40, height: 50 }, 375, 812);
t('(4) at 375 px: never wider than the screen, never off it', m.w <= 375 - 24 && dans(m, 375, 812), JSON.stringify(m));
t('(4) no target: centred', positionCarte(null, 375, 812).sens === 'centre');
/* storage */
const stock = new Map(); const S = { getItem: (k) => (stock.has(k) ? stock.get(k) : null), setItem: (k, v) => stock.set(k, v) };
t('(storage) not seen at first; seen once stored; a throwing storage = not seen (shown again, never a crash)', !tourDejaVu(S) && (S.setItem(CLE_TOUR_VU, '1'), tourDejaVu(S))
  && tourDejaVu({ getItem() { throw new Error('private'); } }) === false);
/* (5) */
const liste = srv.slice(srv.indexOf('const ETAPES_ENTONNOIR = ['), srv.indexOf('];', srv.indexOf('const ETAPES_ENTONNOIR = [')));
const noms = ['tour_start', 'tour_done', 'tour_replay', 'tour_sec_start', 'tour_sec_done', 'tour_sec_skip', 'tour_sec_replay', ...ETAPES_TOUR.map((_, i) => 'tour_skip_' + (i + 1)), 'next_connect', 'next_create', 'next_play'];
const manquent = noms.filter((n) => !liste.includes("'" + n + "'"));
t('(5) every counted name is whitelisted by the server', manquent.length === 0, manquent.join(', '));
/* (6) */
t('(6) the app imports the tour', /import \{ ouvrirTour, tourDejaVu, prochaineEtape, TOURS_SECTIONS, cleTourSection \} from '\.\/guide-tour\.js'/.test(app));
/* (9) 2026-11-21: one tour per section */
const sections = Object.keys(TOURS_SECTIONS);
const voletsNav = [...app.matchAll(/class="navB"[^>]*data-volet="(\w+)"/g)].map((x) => x[1]);
t('(9) every bottom tab except the map has its own tour (' + sections.length + ')', voletsNav.filter((v) => v !== 'map').every((v) => sections.includes(v)), voletsNav.filter((v) => v !== 'map' && !sections.includes(v)).join(', '));
for (const v of sections) for (const e of TOURS_SECTIONS[v]) t('(9) ' + v + ' card "' + e.titre + '" lights an element that exists: ' + e.cible, existe(e.cible) || new RegExp('id="' + e.cible.slice(1) + '"').test(app));
t('(9) witness: a missing class is caught', existe('.nopeNothingHere') === false);
t('(9) each section has its own "seen" key, distinct from the map\'s', new Set(sections.map(cleTourSection)).size === sections.length && !sections.map(cleTourSection).includes(CLE_TOUR_VU));
t('(9) a section tour waits for the map tour and opens on the tab\'s first click', /if \(!rejoue && \(tourDejaVu\(palStock\(\), cle\) \|\| !tourDejaVu\(palStock\(\)\)\)\) return false;/.test(app) && /setTimeout\(\(\) => \{ try \{ tbTourSection\(v\); \} catch/.test(app));
t('(9) the ? sheet has the Guide tour button, which replays the current tab\'s tour (else the map\'s)', /<section class="volet" id="v-learn"[\s\S]{0,400}id="lGuideTour">Guide tour<\/button>/.test(app) && /if \(!tbTourSection\(v, true\)\) tbTour\(true\)/.test(app));
t('(6) shown once on a first visit, never over an open dialog', /if \(!tourDejaVu\(palStock\(\)\) && !document\.querySelector\('dialog\[open\]'\)\) tbTour\(false\)/.test(app));
t('(6) the palette replays it', /faire: 'tour'/.test(app) && /if \(e\.faire === 'tour'\) \{ setTimeout\(\(\) => tbTour\(true\)/.test(app) && /tour\.nomN = normaliser\(tour\.nom\)/.test(app));
t('(6) Next step: connect opens the existing Connect, create the existing Create your Block, play the Game tab',
  /if \(k === 'connect'\) \{ const c = document\.getElementById\('pCompte'\); if \(c\) c\.click\(\); \}/.test(app)
  && /else if \(k === 'create'\) \{ const c = document\.getElementById\('mapCta'\); if \(c\) c\.click\(\); \}/.test(app) && /else if \(k === 'play'\) allerA\('missions'\)/.test(app));
/* (8) measured 2026-11-21 on the local server: guide-tour.js answered 404 (not whitelisted) and the WHOLE app module stopped. Every
 *   module app.html imports must be in the server's static list. */
const imports = [...new Set([...app.matchAll(/from '\.\/([\w.-]+\.js)'/g)].map((x) => x[1]))];
const nonServis = imports.filter((f) => !srv.includes("'" + f + "'"));
t('(8) every module app.html imports (' + imports.length + ') is served by the server', nonServis.length === 0, nonServis.join(', '));
/* (7) */
t('(7) the map stays the first tab, selected', /<div class="navIn" role="tablist">\s*<button class="navB" role="tab" aria-selected="true"\s+data-volet="map">/.test(app));

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
