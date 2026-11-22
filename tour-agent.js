/* tour-agent.js — agent.html's guide tour (2026-11-22, owner: "add the guide tour for the autonomous agent, so newcomers learn it").
 *   An external file loaded by agent-page.js (never an inline script: the page's CSP is script-src 'self' + one hash). It lights and
 *   explains; it presses nothing and signs nothing. Its Guide tour button sits next to the page's top links (#guideAncre). */
import { tourDePage, TOUR_AGENT, CLE_TOUR_AGENT } from './guide-tour.js';
tourDePage({ etapes: TOUR_AGENT, cle: CLE_TOUR_AGENT, nom: 'tour_agent', ancre: '#guideAncre' });
