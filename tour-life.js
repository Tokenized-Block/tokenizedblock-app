/* tour-life.js — life-block/'s guide tour (2026-11-21). An external file, not an inline script: the app's pages run under a CSP that
 *   blocks inline scripts (measured on fly-brain.html in the local browser). */
import { tourDePage, TOUR_LIFE, CLE_TOUR_LIFE } from './guide-tour.js';
/* 2026-11-21 (Phil: "put the guide tour in the ?"): the button lives in the ? box (#helpBox), not floating */
tourDePage({ etapes: TOUR_LIFE, cle: CLE_TOUR_LIFE, nom: 'tour_life', ancre: '#helpBox' });
