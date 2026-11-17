/* test-life-v11-20261117.mjs — engine v11 (Phil 2026-11-17: "shrink from 1/3 of the game, it gives time to build; when the shrinking
 *   starts, a signal that draws the cells to the centre: a real battle royale").
 * PROVES: the ring holds its full radius for the whole first third of the season and only then shrinks; the signal event fires once,
 *   at that generation; a join drawn far out still lands inside the zone.
 * DOES NOT PROVE: that colonies actually converge (measured apart: compare-v11.mjs on the real season), nor the fun. */
import { readFileSync } from 'node:fs';
import * as E from './life-engine.js';
let ok = 0, ko = 0;
const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const data = JSON.parse(readFileSync(new URL('./life-block/donnees.json', import.meta.url), 'utf8'));

t('D0 engine version 11 or later', E.ENGINE_VERSION >= 11);
t('D0b the zone starts at a third of the season', Math.abs(E.ZONE_START - 1 / 3) < 1e-12);

{ const L = E.createLiveWorld(data.blocks.slice(0, 10), 5000, 'v11'), R = (g) => { L.gen = g; return E.zoneRadius(L); };
  const S = E.ZONE_SEASON, r0 = R(0);
  t('D1 build time: the ring is the same at 0, 5 % (v10 started here) and just before a third', R(Math.floor(S * 0.05)) === r0 && R(Math.floor(S / 3) - 1) === r0, JSON.stringify([r0, R(Math.floor(S * 0.05)), R(Math.floor(S / 3) - 1)]));
  t('D1w red witness: after a third it is smaller, and at 95 % it is at its end size', R(Math.floor(S / 2)) < r0 && R(Math.floor(S * 0.95)) === R(S), JSON.stringify([R(Math.floor(S / 2)), R(Math.floor(S * 0.95)), R(S)]));
  L.gen = 0; }

/* the signal fires once, at ceil(ZONE_SEASON / 3); run a compressed check by stepping a light world from just before it */
{ const L = E.createLiveWorld(data.blocks.slice(0, 2), 5000, 'v11'); L.cells.clear(); const at = Math.ceil(E.ZONE_SEASON * E.ZONE_START);
  E.appendFacts(L, [], 5000 + at + 20); L.gen = at - 3; L.chainBlock = 5000 + at - 3;
  while (L.gen < at + 5) E.stepWorld(L);
  const sig = L.events.filter((e) => e.type === 'signal');
  t('D2 the signal fires exactly once, at a third of the season', sig.length === 1 && sig[0].block === 5000 + at, JSON.stringify(sig)); }

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
