/* test-guide-tour-20261121.mjs — the guide tours and the Next step button (guide-tour.js, Phil 2026-11-21, rewritten the same day: "each
 *   card must GO where the thing is and SHOW it; cover the lock, the control panel, the fly page and Life Block; forget nothing").
 * CHECKS: (1) EVERY selector of EVERY card of EVERY tour (app, each tab, control panel, fly-brain.html, life-block/) exists in the page it
 *   is shown on — a fallback included (a tour pointing at nothing is worse than none); (2) every card's `preparer` is a gesture the app
 *   handles (tbPreparer), and the cards that talk about a place go there (TAM -> 'tam', the lock -> 'walletLock', the panel -> 'panneau');
 *   (3) prochaineEtape; (4) positionCarte on screen at 375 / 1280 px; premierVisible takes the first VISIBLE selector; (5) every counted
 *   name is in the server's funnel whitelist; (6) the app wires it (first visit, tabs, panel, ? sheet, palette, Next step); (7) the map stays
 *   the first tab; (8) every module app.html imports is served; (9) the two pages load the tour and add a Guide tour button.
 * DOES NOT PROVE: the look in a browser, a swipe on a real phone, that newcomers understand it (tour_skip_N will say where they leave). */
import { readFileSync } from 'node:fs';
import * as G from './guide-tour.js';
/* 2026-11-22: PHRASE_JEUX here = the holders vault's own sentence (v3-live.js PHRASE_JEUX_VAULT), before the TBLOCK skins adjustment;
 *   v3-live.js now exports the adjusted one as PHRASE_JEUX (the one every screen shows), and the card must hold exactly that one */
import { PHRASE_JEUX_VAULT as PHRASE_JEUX, PHRASE_JEUX as PHRASE_JEUX_ECRAN } from './v3-live.js';
import { phraseJeuxAvecSkins, skinsTblockActif } from './skins-tblock.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const app = lire('app.html'), srv = lire('serveur-web.js'), fly = lire('fly-brain.html'), life = lire('life-block/index.html');

/* (1) a selector exists in a page's source: #id · .class · .navB[data-volet="x"] · a[href="/x/"] · #id [data-v="y"] */
const existeDans = (src) => (sel) => {
  let m;
  if ((m = /^#([\w-]+)$/.exec(sel))) return new RegExp('id="' + m[1] + '"').test(src);
  if ((m = /^\.navB\[data-volet="(\w+)"\]$/.exec(sel))) return new RegExp('class="navB"[^>]*data-volet="' + m[1] + '"').test(src);
  if ((m = /^\.([\w-]+)$/.exec(sel))) return new RegExp('<[a-z]+[^>]*class="(?:[^"]* )?' + m[1] + '(?: [^"]*)?"').test(src);
  if ((m = /^a\[href="([^"]+)"\]$/.exec(sel))) return src.includes('href="' + m[1] + '"');
  if ((m = /^\[data-([\w-]+)="([^"]+)"\]$/.exec(sel))) return src.includes('data-' + m[1] + '="' + m[2] + '"');
  if ((m = /^\.([\w-]+) \[data-([\w-]+)="([^"]+)"\]$/.exec(sel))) {
    const i = src.search(new RegExp('class="(?:[^"]* )?' + m[1] + '(?: [^"]*)?"')); if (i < 0) return false;
    return src.slice(i, src.indexOf('</div>', i)).includes('data-' + m[2] + '="' + m[3] + '"');
  }
  if ((m = /^#([\w-]+) \[data-(\w+)="(\w+)"\]$/.exec(sel))) {
    const i = src.indexOf('id="' + m[1] + '"'); if (i < 0) return false;
    return src.slice(i, src.indexOf('</div>', i)).includes('data-' + m[2] + '="' + m[3] + '"');
  }
  return false;
};
const liste = (c) => (Array.isArray(c) ? c : [c]);
const verifierTour = (nomTour, cartes, src) => {
  const ex = existeDans(src);
  for (const e of cartes) {
    const absents = liste(e.cible).filter((s) => !ex(s));
    t('(1) ' + nomTour + ' — "' + e.titre + '": every selector exists (' + liste(e.cible).join(' | ') + ')', absents.length === 0, 'absent: ' + absents.join(', '));
  }
};
verifierTour('app', G.TOUR_APP, app);
for (const [v, cartes] of Object.entries(G.TOURS_SECTIONS)) verifierTour('tab ' + v, cartes, app);
verifierTour('control panel', G.TOUR_PANNEAU, app);
verifierTour('fly-brain', G.TOUR_FLY, fly);
verifierTour('life-block', G.TOUR_LIFE, life);
const exApp = existeDans(app);
t('(1) witness: missing selectors are caught', !exApp('#nopeNothing') && !exApp('.nopeNothingHere') && !exApp('a[href="/nope/"]') && !exApp('#wVaultSeg [data-v="nope"]') && !exApp('[data-jeu="nope"]'));
t('(1) the app tour covers the journey (map, panel, heart, share, create, game, Life, TAM, lock, contest, start): ' + G.TOUR_APP.length + ' cards', G.TOUR_APP.length >= 11);

/* (2) the gestures */
const gestes = new Set([...G.TOUR_APP, ...Object.values(G.TOURS_SECTIONS).flat(), ...G.TOUR_PANNEAU].map((e) => e.preparer).filter(Boolean));
const prep = app.slice(app.indexOf('async function tbPreparer(k)'), app.indexOf('function tbTour(rejoue'));
const geres = (k) => new RegExp("k === '" + k + "'").test(prep) || new RegExp('\\b' + k + ": '").test(prep);
t('(2) every card gesture is handled by tbPreparer (' + [...gestes].join(', ') + ')', prep.length > 400 && [...gestes].every(geres), [...gestes].filter((k) => !geres(k)).join(', '));
const par = (fin) => G.TOUR_APP.find((e) => e.titre.endsWith(' · ' + fin)) || {};
t('(2) the cards GO where their thing is: TAM -> tam, Lock -> walletLock, contest -> walletRang, the block -> panneau, Dress -> the panel\'s Skin tab, Play -> missions',
  par('TAM').preparer === 'tam' && par('Lock TBLOCK').preparer === 'walletLock' && par('This week’s contest').preparer === 'walletRang'
  && par('Meet a block').preparer === 'panneau' && par('Dress your block').preparer === 'bcSkin' && liste(par('Dress your block').cible)[0] === '.bcSkin'
  && par('Play').preparer === 'missions');
/* 2026-11-21 (Phil: "no back and forth into the control panel"): every card that needs the panel comes in ONE run */
const panneau = G.TOUR_APP.map((e, i) => (/^(panneau|bc)/.test(e.preparer || '') ? i : -1)).filter((i) => i >= 0);
t('(2) the panel\'s cards come in one run (no going back to it later): ' + panneau.map((i) => i + 1).join(','), panneau.length >= 4 && panneau.every((v, k) => k === 0 || v === panneau[k - 1] + 1));
/* 2026-11-22: the TBLOCK skins are live (skins-tblock.js): the sentence of v3-live.js, through the ONE helper that drops "a skin" */
const jeuAttendu = phraseJeuxAvecSkins(PHRASE_JEUX, skinsTblockActif());
t('(2) the Play card holds v3-live.js\'s sentence, as skins-tblock.js adjusts it (one source of "what counts")', (par('Play').texte || '').includes(jeuAttendu)
  && jeuAttendu === PHRASE_JEUX_ECRAN && (par('Play').texte || '').split('do not count as play.').length === (skinsTblockActif() ? 2 : 1)
  && (!skinsTblockActif() || (jeuAttendu !== PHRASE_JEUX && !/\ba skin\b/.test(par('Play').texte || ''))), par('Play').texte);
/* 2026-11-21 (Phil: "first create the block, then the skin, not the slots — a chronological logic") */
const rang = (fin) => G.TOUR_APP.findIndex((e) => e.titre.endsWith(' · ' + fin));
t('(2) the app tour is in order: map < meet a block < dress (in its panel) < create < lock < play < contest, numbered 1..N',
  [rang('The map'), rang('Meet a block'), rang('Dress your block'), rang('Create your Block'), rang('Lock TBLOCK'), rang('Play'), rang('This week’s contest')].every((v, i, a) => v >= 0 && (i === 0 || v > a[i - 1]))
  && G.TOUR_APP.every((e, i) => e.titre.startsWith((i + 1) + ' · ')));
const gm = G.TOURS_SECTIONS.missions.map((e) => e.titre);
t('(2) the Game tab shows Skins before Roll and Slots', gm.indexOf('Skins') >= 0 && gm.indexOf('Skins') < gm.indexOf('Roll') && gm.indexOf('Roll') < gm.indexOf('Slots'));
t('(2) a gesture never signs: tbPreparer only clicks tabs, a block, the panel close, sub-tabs', !/envoyerAppels|envoyerDepuisWallet|eth_sendTransaction|wallet_sendCalls/.test(prep));

/* (3) */
const p = (x) => { const r = G.prochaineEtape(x); return r ? r.cle : null; };
t('(3) chronological: no wallet -> connect; 0 blocks -> create; a block without lock -> lock; lock without the skin step -> skin; then play',
  p({}) === 'connect' && p({ connecte: true, blocks: 0 }) === 'create' && p({ connecte: true, blocks: 2, lock: false }) === 'lock'
  && p({ connecte: true, blocks: 2, lock: true }) === 'skin' && p({ connecte: true, blocks: 2, lock: true, skinVu: true }) === 'play');
t('(3) something not read shows nothing (never a wrong step); no lock on the network skips the lock step',
  p({ connecte: true, blocks: null }) === null && p({ connecte: true, blocks: 2, lock: null }) === null && p({ connecte: true, blocks: 2, lock: undefined }) === 'skin');
/* (4) */
const dans = (q, L, H) => q.x >= 12 && q.x + q.w <= L - 12 + 0.5 && q.y >= 12 && q.y + 190 <= H - 12 + 0.5;
const nav = { left: 300, top: 760, width: 40, height: 50 }, haut = { left: 1100, top: 20, width: 140, height: 40 }, grand = { left: 0, top: 60, width: 1280, height: 700 };
const a = G.positionCarte(nav, 1280, 820), b = G.positionCarte(haut, 1280, 820), c = G.positionCarte(grand, 1280, 820);
t('(4) a low target: the card above it, on screen', a.sens === 'dessus' && a.y + 190 <= nav.top && dans(a, 1280, 820), JSON.stringify(a));
t('(4) a high target: the card below it, on screen', b.sens === 'dessous' && b.y >= haut.top + haut.height && dans(b, 1280, 820), JSON.stringify(b));
t('(4) the whole map: the card inside, on screen', dans(c, 1280, 820), JSON.stringify(c));
const m = G.positionCarte({ left: 330, top: 750, width: 40, height: 50 }, 375, 812);
t('(4) at 375 px: never wider than the screen, never off it', m.w <= 375 - 24 && dans(m, 375, 812), JSON.stringify(m));
t('(4) no target: centred', G.positionCarte(null, 375, 812).sens === 'centre');
const boite = (w, h) => ({ getBoundingClientRect: () => ({ width: w, height: h, top: 0, left: 0, bottom: h }) });
const els = { '#a': boite(0, 0), '#b': boite(10, 10), '#c': boite(20, 20) };
t('(4) premierVisible: the first VISIBLE selector (a hidden first one falls back), null when none is', G.premierVisible(['#a', '#b', '#c'], (s) => els[s]).sel === '#b'
  && G.premierVisible(['#zz', '#a'], (s) => els[s] || null) === null && G.premierVisible('#c', (s) => els[s]).sel === '#c');
const stock = new Map(); const S = { getItem: (k) => (stock.has(k) ? stock.get(k) : null), setItem: (k, v) => stock.set(k, v) };
t('(storage) not seen at first; seen once stored; a throwing storage = not seen', !G.tourDejaVu(S) && (S.setItem(G.CLE_TOUR_VU, '1'), G.tourDejaVu(S))
  && G.tourDejaVu({ getItem() { throw new Error('private'); } }) === false);
const cles = [G.CLE_TOUR_VU, G.CLE_TOUR_PANNEAU, G.CLE_TOUR_FLY, G.CLE_TOUR_LIFE, ...Object.keys(G.TOURS_SECTIONS).map(G.cleTourSection)];
t('(storage) every tour has its own "seen" key', new Set(cles).size === cles.length);

/* (5) */
const blanche = srv.slice(srv.indexOf('const ETAPES_ENTONNOIR = ['), srv.indexOf('];', srv.indexOf('const ETAPES_ENTONNOIR = [')));
const noms = ['tour_start', 'tour_done', 'tour_replay', ...G.TOUR_APP.map((_, i) => 'tour_skip_' + (i + 1)),
  ...['tour_sec', 'tour_pan', 'tour_fly', 'tour_life'].flatMap((n) => [n + '_start', n + '_done', n + '_skip', n + '_replay']), 'next_connect', 'next_create', 'next_play', 'next_lock', 'next_skin'];
const manquent = noms.filter((n) => !blanche.includes("'" + n + "'"));
t('(5) every counted name is whitelisted by the server (' + noms.length + ')', manquent.length === 0, manquent.join(', '));

/* (6) */
t('(6) the app imports the tours', /import \{ ouvrirTour, tourDejaVu, prochaineEtape, TOURS_SECTIONS, cleTourSection, TOUR_APP, TOUR_PANNEAU, CLE_TOUR_PANNEAU, CLE_SKIN_VU \} from '\.\/guide-tour\.js'/.test(app));
t('(6) Next: the lock is READ (activeLockedOf vs minHold), lock opens Wallet > Lock, skin opens the Skins tile and is remembered',
  /lit\(LK\.VIEW\.activeLockedOf\(moi\)\), lit\(EP\.VIEW\.minHold\(\)\)/.test(app) && /else if \(k === 'lock'\) void tbPreparer\('walletLock'\);/.test(app)
  && /const mien = \(tbNextEtat\.liste \|\| \[\]\)\[0\];\s+if \(mien\) \{ try \{ choisirBrain\(mien\); \} catch \(_\) \{\} \}\s+void tbPreparer\('bcSkin'\);/.test(app));
t('(6) the first visit opens the app tour for EVERY visitor: it retries every 2 s up to 2 min while a modal dialog or the ? sheet is open (the control panel never blocks), never gives up after one try',
  /if \(!occupe && !document\.hidden\) \{ tbTour\(false\); return; \}/.test(app) && /if \(\+\+essais < 60\) setTimeout\(tenter, 2000\);/.test(app)
  && /dialog\[open\]:not\(#bcPop\)/.test(app) && /etapes: TOUR_APP, nom: 'tour', preparer: tbPreparer/.test(app));
const sections = Object.keys(G.TOURS_SECTIONS);
const voletsNav = [...app.matchAll(/class="navB"[^>]*data-volet="(\w+)"/g)].map((x) => x[1]);
t('(6) every bottom tab except the map has its own tour', voletsNav.filter((v) => v !== 'map').every((v) => sections.includes(v)), voletsNav.filter((v) => v !== 'map' && !sections.includes(v)).join(', '));
t('(6) a tab tour waits for the app tour and opens on the tab\'s first click', /if \(!rejoue && \(tourDejaVu\(palStock\(\), cle\) \|\| !tourDejaVu\(palStock\(\)\)\)\) return false;/.test(app) && /setTimeout\(\(\) => \{ try \{ tbTourSection\(v\); \} catch/.test(app));
t('(6) the control panel\'s tour opens on its first opening (observer on #bcPop open)', /attributeFilter: \['open'\]/.test(app) && /if \(d\.open\) tbTourPanneau\(\)/.test(app));
t('(6) the ? sheet: Guide tour replays the open panel\'s tour, else the tab\'s, else the app\'s', /id="lGuideTour">Guide tour<\/button>/.test(app)
  && /if \(!\(tbPanneauOuvert\(\) && tbTourPanneau\(true\)\) && !tbTourSection\(v, true\)\) tbTour\(true\)/.test(app));
t('(6) the palette replays the app tour', /if \(e\.faire === 'tour'\) \{ setTimeout\(\(\) => tbTour\(true\)/.test(app));
t('(6) Next step: connect / create / play open the existing flows',
  /if \(k === 'connect'\) \{ const c = document\.getElementById\('pCompte'\); if \(c\) c\.click\(\); \}/.test(app)
  && /else if \(k === 'create'\) \{ const c = document\.getElementById\('mapCta'\); if \(c\) c\.click\(\); \}/.test(app) && /else if \(k === 'play'\) allerA\('missions'\)/.test(app));
/* (7) */
t('(7) the map stays the first tab, selected', /<div class="navIn" role="tablist">\s*<button class="navB" role="tab" aria-selected="true"\s+data-volet="map">/.test(app));
/* (8) */
const imports = [...new Set([...app.matchAll(/from '\.\/([\w.-]+\.js)'/g)].map((x) => x[1]))];
const nonServis = imports.filter((f) => !srv.includes("'" + f + "'"));
t('(8) every module app.html imports (' + imports.length + ') is served by the server', nonServis.length === 0, nonServis.join(', '));
/* (9) */
/* measured locally: an INLINE module was blocked by the pages' CSP (script-src 'self' + a hash) — an external file, served */
t('(9) fly-brain.html loads tour-fly.js (external, not inline), which runs TOUR_FLY', /<script type="module" src="\/tour-fly\.js"><\/script>/.test(fly)
  && /tourDePage\(\{ etapes: TOUR_FLY, cle: CLE_TOUR_FLY, nom: 'tour_fly' \}\)/.test(lire('tour-fly.js')) && !/<script type="module">import \{ tourDePage/.test(fly));
t('(9) life-block/ loads tour-life.js (external), which runs TOUR_LIFE', /<script type="module" src="\/tour-life\.js"><\/script>/.test(life)
  && /tourDePage\(\{ etapes: TOUR_LIFE, cle: CLE_TOUR_LIFE, nom: 'tour_life'(, ancre: '#helpBox')? \}\)/.test(lire('tour-life.js')) && !/<script type="module">import \{ tourDePage/.test(life));
t('(9) the server serves guide-tour.js, tour-fly.js and tour-life.js', ["'guide-tour.js'", "'tour-fly.js'", "'tour-life.js'"].every((f) => srv.includes(f)));
t('(9) Life Block\'s Guide tour button lives in its ? box (#helpBox)', /ancre: '#helpBox'/.test(lire('tour-life.js')) && /id="helpBox"/.test(life));
t('(9) the control panel tour opens each of its 5 categories (Skin lights its Original + card, its tab as fallback)', ['chat', 'market', 'trade', 'brain', 'bank'].every((v) => G.TOUR_PANNEAU.some((e) => liste(e.cible).includes('.bcOnglets [data-bc="' + v + '"]') && e.preparer))
  && liste(G.TOUR_PANNEAU.find((e) => e.titre === 'Skin').cible)[0] === '.bcSkin');
t('(9) the tour styles itself (the pages have no app CSS)', /function poserStyle\(doc\)/.test(lire('guide-tour.js')) && !/#tbTour \.tbTourCarte\{/.test(app));

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
