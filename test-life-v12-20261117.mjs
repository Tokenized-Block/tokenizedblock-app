/* test-life-v12-20261117.mjs — engine v12 (Phil 2026-11-17: "you only made the zone invisible, the cells still die at once: open
 *   borders, then a zone that comes from the edge of the map toward the centre, slowly").
 * PROVES: in build time a still life far beyond the old ring survives the 30-generation checks (red on v11, which erased it); at the
 *   signal the ring is born at the 99th percentile of the cells' distance + 20; later, once the ring has passed a far still life, the
 *   next check erases it and keeps a near one; zoneR0 survives serialize/deserialize.
 * The still lifes are NEUTRAL cells: a block's own gestures land on its own territory and would disturb them (seen: E1 was red for that).
 * DOES NOT PROVE: the pace feels right (that is the season length) nor the fun. */
import { readFileSync } from 'node:fs';
import * as E from './life-engine.js';
let ok = 0, ko = 0;
const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const data = JSON.parse(readFileSync(new URL('./life-block/donnees.json', import.meta.url), 'utf8'));
const sq = (L, x, y, o) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) L.cells.set(E.key(x + a, y + b), o); };
const has = (L, x, y, o) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([a, b]) => L.cells.get(E.key(x + a, y + b)) === o);
const at = Math.ceil(E.ZONE_SEASON * E.ZONE_START);
const world = (n = 1) => { const L = E.createLiveWorld(data.blocks.slice(0, n), 5000, 'v12'); L.cells.clear(); return L; };
const jump = (L, g, upTo) => { E.appendFacts(L, [], 5000 + upTo); L.gen = g; L.chainBlock = 5000 + g; };

t('E0 engine version 12 or later', E.ENGINE_VERSION >= 12);

{ const L = world(), edge = E.mapEdge ? E.mapEdge(L) : Infinity, mid = Math.round(Math.min(edge * 0.9, 1500)); sq(L, 0, mid, -1); sq(L, 0, 40, -1); if (E.mapEdge) sq(L, 0, Math.round(edge + 50), -1);
  E.appendFacts(L, [], 5000 + 70); while (L.gen < 65) E.stepWorld(L);
  t('E1 build time: a still life far beyond the old ring (inside the map edge) survives two zone checks', has(L, 0, mid, -1), 'old ring ' + Math.round(E.zoneRadius(L)) + ', mid ' + mid);
  /* v13 (seen live: a 2 h glider cloud out to 9,700 cells crowned whoever fired most into the void): the map has an edge in build time */
  t('E1b v13: a cell past the map edge (3 x the old ring) is lost in build time', !E.mapEdge || !has(L, 0, Math.round(edge + 50), -1), 'edge ' + Math.round(edge)); }

/* v15: the ring is born at most at the playing area's edge (homeEdge + 20), so the far still life sits inside it */
const FAR = E.homeEdge ? Math.min(600, Math.round(E.homeEdge(world()) * 0.9)) : 600;
if (E.homeEdge) { const L = world(), h = E.homeEdge(L), far = Math.round(h * 1.3); sq(L, 0, 40, -1); sq(L, 0, far, -1); jump(L, at - 3, at + 40); while (L.gen < at + 2) E.stepWorld(L);
  t('E2b v15: a stray far past the playing area does not push the ring out: it is born at homeEdge + 20', L.zoneR0 === Math.round(h) + 20 && far < E.mapEdge(L), JSON.stringify({ zoneR0: L.zoneR0, home: Math.round(h), far })); }
{ const L = world(); sq(L, 0, 40, -1); sq(L, 0, FAR, -1); jump(L, at - 3, at + 40); while (L.gen < at + 2) E.stepWorld(L);
  const ds = [...L.cells.keys()].map((k) => Math.hypot(E.kx(k), E.ky(k))).sort((a, b) => a - b), want = Math.round(ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.99))] + 20);
  t('E2 at the signal the ring is born at the map edge (99th percentile + 20) and keeps both still lifes', Math.abs(L.zoneR0 - want) <= 2 && has(L, 0, FAR, -1) && has(L, 0, 40, -1), JSON.stringify({ zoneR0: L.zoneR0, want }));
  const S = E.deserializeWorld(JSON.parse(JSON.stringify(E.serializeWorld(L))));
  t('E4 zoneR0 survives serialize / deserialize, and so does the ring', S.zoneR0 === L.zoneR0 && E.zoneRadius(S) === E.zoneRadius(L), JSON.stringify([S.zoneR0, L.zoneR0]));
  /* later in the season: find the first generation where the ring is inside the far still life, run past the next check */
  let g = at + 30; while (g < E.ZONE_SEASON && (L.gen = g, E.zoneRadius(L)) > FAR - 10) g += 30;
  jump(L, g, g + 40); while (L.gen < g + 31) E.stepWorld(L);
  t('E3 once the ring has passed it, the far still life is erased and the near one kept', !has(L, 0, FAR, -1) && has(L, 0, 40, -1), 'gen ' + g + ' R ' + Math.round(E.zoneRadius(L))); }

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
