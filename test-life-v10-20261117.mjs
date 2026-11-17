/* test-life-v10-20261117.mjs — engine v10, the catalyst at the centre (Phil 2026-11-17: "closing the circle disadvantages those who
 *   expand? add a catalyst at the centre for a cell boost").
 * PROVES: the block holding the most cells (>= CATALYST_MIN) inside the catalyst disk gets a burst of its colour at the 150-generation
 *   check; with fewer cells than the minimum nobody does (red witness); the crown wearer does not feed on it, and the next holder does;
 *   cells just outside the disk do not count.
 * DOES NOT PROVE: that it makes the game fairer for the outer colonies (measured apart: compare-v10.mjs on the real season). */
import { readFileSync } from 'node:fs';
import * as E from './life-engine.js';
let ok = 0, ko = 0;
const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const data = JSON.parse(readFileSync(new URL('./life-block/donnees.json', import.meta.url), 'utf8'));

t('C0 engine version 10 or later', E.ENGINE_VERSION >= 10);
t('C0b the catalyst is a disk of radius 24, checked every 150 generations', E.CATALYST_R === 24 && E.CATALYST_EVERY === 150);

/* a world of 3 blocks, emptied; still lifes (2x2) placed by hand; run to the first catalyst check and read who got it */
const run = (setup) => {
  const L = E.createLiveWorld(data.blocks.slice(0, 3), 5000, 'v10'); L.cells.clear();
  const sq = (x, y, o) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) L.cells.set(E.key(x + a, y + b), o); };
  setup(L, sq); E.appendFacts(L, [], 5000 + 200);
  while (L.gen < E.CATALYST_EVERY + 1) E.stepWorld(L);
  run.crown = L.crown; run.L = L; return L.events.filter((e) => e.type === 'catalyst').map((e) => e.i);
};
{ const got = run((L, sq) => { sq(-6, -6, 1); sq(0, -6, 1); sq(6, -6, 1); sq(-6, 6, 2); }); /* block 1: 12 cells inside, block 2: 4 */
  t('C1 the block with most cells in the disk (12) gets the burst', got.length === 1 && got[0] === 1, JSON.stringify(got)); }
{ const got = run((L, sq) => { sq(-6, -6, 1); }); /* 4 cells < CATALYST_MIN */
  t('C1w red witness: 4 cells (below the minimum of 6) -> nobody', got.length === 0, JSON.stringify(got)); }
{ /* block 1 wears the crown for real: 12 cells inside + 40 still-life cells outside the disk, a lead above the crown margin (25) */
  const got = run((L, sq) => { sq(-6, -6, 1); sq(0, -6, 1); sq(6, -6, 1); sq(-6, 6, 2); sq(0, 6, 2); for (let j = 0; j < 60; j++) sq(40 + (j % 20) * 4, 40 + Math.floor(j / 20) * 10, 1); });
  /* 240 cells outside: the other blocks' own gestures (their brains beat every 10 blocks) cannot take the crown before the check */
  t('C2 the crown wearer does not feed on it: the next holder (8 cells) does', got.length === 1 && got[0] === 2, JSON.stringify(got)); }
{ const got = run((L, sq) => { sq(30, 0, 1); sq(30, 4, 1); sq(30, 8, 1); }); /* 12 cells, all beyond radius 24 */
  t('C3 cells outside the disk do not count', got.length === 0, JSON.stringify(got)); }

{ /* review 2026-11-17: a holder whose cells sit all around the centre (mean at the origin) got its burst laid INSIDE its own core,
   * where it died of overcrowding. The burst now lands just past the disk: block 1 has live cells beyond radius 24 after the check */
  const got = run((L, sq) => { for (const [x, y] of [[-8, -8], [6, -8], [-8, 6], [6, 6]]) sq(x, y, 1); /* 16 cells, mean (0,0) */
    for (let j = 0; j < 60; j++) sq(-120 + (j % 20) * 4, -60 - Math.floor(j / 20) * 10, 0); }); /* block 0 wears the crown, far from the disk */
  const ev = run.L.events.find((e) => e.type === 'catalyst'), r = ev && ev.at ? Math.hypot(ev.at[0], ev.at[1]) : -1;
  t('C4 a holder centred on the origin gets its burst past the disk, not in its own core', got[0] === 1 && r > E.CATALYST_R && ev.added === 5, JSON.stringify({ got, r, added: ev && ev.added })); }

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
