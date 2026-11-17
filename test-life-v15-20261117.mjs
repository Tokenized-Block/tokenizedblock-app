/* test-life-v15-20261117.mjs — engine v15 (Phil 2026-11-17: "the barrier is not really open, be between the last two versions").
 * PROVES: in build time a still life past v14's edge (1.5 x the old ring) but inside the new erasing edge survives the zone checks
 *   (red on v14, which erased it); a cell past the new edge is still lost; the pull home still reads the 1.5 x edge (HOME_EDGE).
 * DOES NOT PROVE: that the colonies stay grouped — that is the full-length measurement (bt4.mjs, nearShare at generation 12,000). */
import { readFileSync } from 'node:fs';
import * as E from './life-engine.js';
let ok = 0, ko = 0;
const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const data = JSON.parse(readFileSync(new URL('./life-block/donnees.json', import.meta.url), 'utf8'));
const sq = (L, x, y, o) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) L.cells.set(E.key(x + a, y + b), o); };
const has = (L, x, y, o) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([a, b]) => L.cells.get(E.key(x + a, y + b)) === o);
const world = () => { const L = E.createLiveWorld(data.blocks.slice(0, 1), 5000, 'v15'); L.cells.clear(); return L; };

t('F0 engine version 15 or later', E.ENGINE_VERSION >= 15);
{ const L = world(), edge = E.mapEdge(L), home = E.homeEdge ? E.homeEdge(L) : edge, far = Math.round(home * 1.15);
  sq(L, 0, far, -1); sq(L, 0, Math.round(edge + 50), -1);
  E.appendFacts(L, [], 5000 + 70); while (L.gen < 65) E.stepWorld(L);
  t('F1 a still life past the 1.5 x edge, inside the erasing edge, survives build time', far < edge - 10 && has(L, 0, far, -1), JSON.stringify({ far, home: Math.round(home), edge: Math.round(edge) }));
  t('F2 a cell past the erasing edge is still lost', !has(L, 0, Math.round(edge + 50), -1), 'edge ' + Math.round(edge));
  t('F3 the pull home still reads the 1.5 x edge', E.HOME_EDGE === 1.5 && E.MAP_EDGE > E.HOME_EDGE && Math.abs(home - edge * E.HOME_EDGE / E.MAP_EDGE) < 1e-6, JSON.stringify({ HOME_EDGE: E.HOME_EDGE, MAP_EDGE: E.MAP_EDGE })); }

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
