/* test-life-v8-20261117.mjs — engine v8 (Phil 2026-11-17: "cells kill each other instead of converting", "the game runs out of steam").
 * PROVES: an overcrowded cell surrounded by one rival (2-3 of its cells, more than its own) becomes that rival's cell, and the SAME
 *   cell with as many own neighbours as rival ones dies (red witness); 4 rival neighbours (above the 2-3 bound) still kill it; the
 *   zone erases cells outside its ring at its 30-generation check and spares those inside; a join drawn outside the zone lands inside.
 * DOES NOT PROVE: that the season is more fun (measured apart: compare-v8.mjs on the real season), nor the heavy crown's effect. */
import { readFileSync } from 'node:fs';
import * as E from './life-engine.js';
let ok = 0, ko = 0;
const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const data = JSON.parse(readFileSync(new URL('./life-block/donnees.json', import.meta.url), 'utf8'));

t('A0 engine version 8 or later', E.ENGINE_VERSION >= 8);
t('A0b room to 40,000 cells before growth gestures wait', E.CELL_CAP === 40000);

/* A1: a centre cell of block 0 with 4 neighbours; what it becomes next generation */
const centre = (own, rival) => { const m = new Map([[E.key(0, 0), 0]]); const ring = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  let j = 0; for (let n = 0; n < rival; n++) m.set(E.key(...ring[j++]), 1); for (let n = 0; n < own; n++) m.set(E.key(...ring[j++]), 0); return E.lifeStep(m).next.get(E.key(0, 0)); };
t('A1 overcrowded (3 rival + 1 own) -> taken by the rival', centre(1, 3) === 1, 'got ' + centre(1, 3));
t('A1w red witness: 2 rival + 2 own -> dies (rival does not outnumber)', centre(2, 2) === undefined, 'got ' + centre(2, 2));
t('A1b 4 rival neighbours (above the 2-3 bound) -> dies', centre(0, 4) === undefined, 'got ' + centre(0, 4));
t('A1c an ordinary survivor (2 own) stays itself', centre(2, 0) === 0, 'got ' + centre(2, 0));

/* A2: the zone, one block's world: a 2x2 still life inside, one far outside; after the first 30-generation check.
   v12 (open borders in build time) replaces it: test-life-v12 E1 (nothing erased early) and E3 (erased once the ring passes) */
if (E.ENGINE_VERSION < 12) { const L = E.createLiveWorld(data.blocks.slice(0, 1), 5000, 'v8'); L.cells.clear(); const R = E.zoneRadius(L);
  const put = (x, y) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) L.cells.set(E.key(x + a, y + b), 0); };
  put(0, Math.round(R * 0.5)); put(0, Math.round(R * 1.3));
  E.appendFacts(L, [], 5000 + 40); while (L.gen < 31) E.stepWorld(L);
  /* the block's own gestures may add cells elsewhere in 31 generations: count the still life's 4 cells exactly */
  const y0 = Math.round(R * 0.5), inside = [[0, 0], [1, 0], [0, 1], [1, 1]].filter(([a, b]) => L.cells.get(E.key(a, y0 + b)) === 0).length, outside = [...L.cells.keys()].filter((k) => E.ky(k) > R).length;
  t('A2 the zone erases the still life outside its ring and keeps the one inside', inside === 4 && outside === 0, JSON.stringify({ R: Math.round(R), inside, outside })); }

/* A3: a join is drawn on the spiral around the colonies; wherever it is drawn, it lands inside the zone */
{ const L = E.createLiveWorld(data.blocks.slice(0, 20), 5000, 'v8'); let worst = 0;
  for (let n = 0; n < 40; n++) { const adr = '0x' + (n + 1).toString(16).padStart(40, '7'); const i = E.joinPlayer(L, { adr, sym: 'T' + n, nom: '', action: false, pools: [] }); const h = L.blocks[i].home; worst = Math.max(worst, Math.hypot(h[0], h[1]) / E.zoneRadius(L)); }
  t('A3 40 drawn joins all land inside the zone (<= 80 % of its radius)', worst <= 0.8 + 1e-9, 'worst ' + worst.toFixed(3)); }

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
