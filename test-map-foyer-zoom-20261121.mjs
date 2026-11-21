/* test-map-foyer-zoom-20261121.mjs — Phil 2026-11-21: "the centring works, but when you zoom it does not zoom onto the selected block,
 *   the camera leaves in another direction, as if always pulled by the central block".
 * RUNS THE REAL map3d.js (creerMoteur3D) on a minimal fake DOM, frame by frame, and reads where the selected block is drawn (h.sx, h.sy):
 *   (1) after centrerSur(A), A sits at the visible middle; (2) zooming in (wheel) keeps A there AND brings the camera closer (A drawn
 *   bigger: h.k grows); (3) rotating (drag) keeps A there; (4) A's own drift is followed; (5) a zoom-in never passes through A (it stays
 *   visible); (6) RED WITNESS: once released by a pan, the same zoom moves A off the middle (the bug the follow removes);
 *   (7) the overview (⤢) releases the follow.
 * DOES NOT PROVE: what a browser paints, the feel of the motion, touch pinch on a real phone. */
import { creerMoteur3D } from './map3d.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };

/* a fake element: every unknown property is a no-op function; the few read ones are real */
const ecouteurs = {};
function faux(extra = {}) {
  const base = { style: {}, dataset: {}, innerHTML: '', textContent: '', clientWidth: 1200, clientHeight: 800, children: [],
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, ...extra };
  return new Proxy(base, { get: (o, k) => (k in o ? o[k] : (typeof k === 'string' ? () => faux() : undefined)), set: (o, k, v) => { o[k] = v; return true; } });
}
globalThis.document = { createElementNS: () => faux(), createElement: () => faux() };
const map = faux({ addEventListener: (type, fn) => { ecouteurs[type] = fn; }, closest: () => null });

const A = { adr: '0xa' + '1'.repeat(39), t: 24, el: faux() }, B = { adr: '0xb' + '2'.repeat(39), t: 24, el: faux() };
const moteur = creerMoteur3D({ map, habitants: [A, B], enTexte: () => '', mouvementReduit: false });
let now = 1000;
const frames = (n) => { for (let i = 0; i < n; i++) { now += 16; moteur.image(now); } };
frames(3);
/* A away from the origin, B (the "central" one) at the origin */
A.wx = A.wx * 0 + 300; A.wy = -200; A.wz = 150; B.wx = 0; B.wy = 0; B.wz = 0;
const CX = (1200 - 380) / 2, CY = 400;
const loin = (h) => Math.hypot(h.sx - CX, h.sy - CY);

moteur.centrerSur(A);
frames(120);
t('(1) after centrerSur(A), A is drawn at the visible middle (< 3 px)', loin(A) < 3, 'off by ' + loin(A).toFixed(1));
t('(1) the camera follows A', moteur.foyerActuel() === A);

const evt = (x) => ({ preventDefault() {}, target: { closest: () => null }, pointerType: 'mouse', pointerId: 1, button: 0, shiftKey: false, ...x });
const k0 = A.k;
for (let i = 0; i < 6; i++) { ecouteurs.wheel(evt({ deltaY: -300 })); frames(4); }
t('(2) zooming in keeps A at the middle (< 3 px)', loin(A) < 3, 'off by ' + loin(A).toFixed(1));
t('(2) and brings A closer (drawn bigger)', A.k > k0 * 1.2, 'k ' + k0 + ' -> ' + A.k);

for (let i = 0; i < 20; i++) { ecouteurs.wheel(evt({ deltaY: -800 })); frames(2); }
t('(5) zooming in hard never passes through A: still visible and at the middle', A.visible !== false && loin(A) < 3, 'visible ' + A.visible + ', off ' + loin(A).toFixed(1));

ecouteurs.pointerdown(evt({ clientX: 500, clientY: 400 }));
for (let i = 1; i <= 10; i++) { ecouteurs.pointermove(evt({ clientX: 500 + i * 15, clientY: 400 + i * 4 })); frames(1); }
ecouteurs.pointerup(evt({}));
frames(2);
t('(3) a rotation (drag) turns around A: A stays at the middle (< 3 px)', loin(A) < 3, 'off by ' + loin(A).toFixed(1));

frames(200);
t('(4) A drifts in the world, the camera follows it (< 3 px after 200 frames)', loin(A) < 3, 'off by ' + loin(A).toFixed(1));

/* RED WITNESS: a pan releases the follow; the same zoom then slides A off the middle (the reported bug) */
ecouteurs.pointerdown(evt({ clientX: 500, clientY: 400, shiftKey: true }));
for (let i = 1; i <= 3; i++) { ecouteurs.pointermove(evt({ clientX: 500 + i * 3, clientY: 400, shiftKey: true })); frames(1); }
ecouteurs.pointerup(evt({}));
t('(6) a pan releases the follow', moteur.foyerActuel() === null);
const avant = loin(A);
for (let i = 0; i < 6; i++) { ecouteurs.wheel(evt({ deltaY: 300 })); frames(4); }
t('(6) RED WITNESS: without the follow, zooming moves A off the middle (> 20 px) — the bug is real', loin(A) - avant > 20, 'moved ' + (loin(A) - avant).toFixed(1));

/* (8) measured on the live site 2026-11-21 (173 blocks): a zoom DURING the flight went forward, and a slow frame rate dragged the
 *   flight (405 -> 258 px in 3 s). At 10 frames/s, zooming right after the click: A is at the middle within 1.5 s and drawn bigger. */
{
  A.wx = -350; A.wy = 250; A.wz = -100;
  moteur.centrerSur(A);
  const lent = (n) => { for (let i = 0; i < n; i++) { now += 100; moteur.image(now); } };
  lent(1);
  const kAvant = A.k, ecartDepart = loin(A);
  for (let i = 0; i < 5; i++) { ecouteurs.wheel(evt({ deltaY: -300 })); lent(1); }
  lent(9);
  t('(8) zoom during the flight, at 10 frames/s: A at the middle within 1.5 s (< 6 px)', loin(A) < 6, 'start ' + ecartDepart.toFixed(0) + ' px, now ' + loin(A).toFixed(1));
  t('(8) and the zoom went onto A (drawn bigger)', A.k > kAvant * 1.2, 'k ' + kAvant + ' -> ' + A.k);
}
moteur.centrerSur(A); frames(60);
t('(7) select again: followed', moteur.foyerActuel() === A);
moteur.vueDeDepart(true);
t('(7) the overview releases it', moteur.foyerActuel() === null);

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
