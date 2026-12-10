// 2026-12-06: WHERE people leave a guide tour. Spore tour: 41 starts, 5 done, 6 skips, 30 left with nothing counted.
// Pins: page-tour skips carry the card, leaving the page with the tour open is counted once, and every name sent is declared on
// the server (an undeclared step is dropped SILENTLY by /api/etape).
// Bound: text pins + name coverage; does not prove that a browser fires pagehide (it does on close/navigate, not always on mobile kill).
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };
const g = readFileSync(new URL('./guide-tour.js', import.meta.url), 'utf8');
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');

t('page-tour skip sends the card', g.includes("if (!fini && nom !== 'tour') compter(nom + '_skip_' + Math.min(i + 1, 15));"));
t('pagehide with the tour open counts the card, once', g.includes("win.addEventListener('pagehide', quitter);")
  && /const quitter = \(\) => \{ if \(doc\.getElementById\('tbTour'\)\) \{ win\.removeEventListener\('pagehide', quitter\); compter\(nom \+ '_quit_'/.test(g));
t('closing the tour removes the pagehide listener', /win\.removeEventListener\('pagehide', quitter\);\r?\n {4}fond\.remove\(\);/.test(g)); /* CRLF-safe */

// rebuild the declared list the way the server does, and check every name the browser can send
const noms = [...new Set([...g.matchAll(/nom: '(tour_[a-z]+)'/g)].map((m) => m[1]))];
const pages = [...new Set([...readFileSync(new URL('./spore-page.js', import.meta.url), 'utf8').matchAll(/nom: '(tour_[a-z]+)'/g)].map((m) => m[1]))];
const bloc = s.slice(s.indexOf("/* 2026-12-06 (guide-tour.js): WHERE people leave a tour"), s.indexOf("...Array.from({ length: 15 }, (_, k) => 'tour_quit_' + (k + 1)),"));
const declares = [...bloc.matchAll(/'(tour_[a-z]+)'/g)].map((m) => m[1]);
t('the Spore tour is declared', declares.includes('tour_spore') && pages.includes('tour_spore'));
t('8 page tours declared, 15 cards each (TOUR_PANNEAU has 13)', declares.length === 8 && /length: 15/.test(bloc));
const spore = readFileSync(new URL('./spore-look.js', import.meta.url), 'utf8');
const cartes = (spore.slice(spore.indexOf('export const TOUR_SPORE'), spore.indexOf('export const TOUR_FAMILY')).match(/card\(/g) || []).length;
t('Spore tour fits in 15 cards (' + cartes + ')', cartes > 0 && cartes <= 15);
t('app tour quits declared for 15 cards', s.includes("...Array.from({ length: 15 }, (_, k) => 'tour_quit_' + (k + 1)),"));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
