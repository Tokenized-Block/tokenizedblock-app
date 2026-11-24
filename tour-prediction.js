/* tour-prediction.js — prediction.html's guide tour (2026-11-24, Phil: "update the guide for the prediction page"). Loaded apart and never
 *   awaited by the page: a tour that fails leaves the page unchanged. It lights and explains; it presses nothing and signs nothing. */
import { tourDePage, TOUR_PREDICTION, CLE_TOUR_PREDICTION } from './guide-tour.js';
tourDePage({ etapes: TOUR_PREDICTION, cle: CLE_TOUR_PREDICTION, nom: 'tour_prediction', ancre: '#guideAncre', delaiMs: 4000 });
