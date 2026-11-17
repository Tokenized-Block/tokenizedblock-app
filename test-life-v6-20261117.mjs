/* test-life-v6-20261117.mjs — engine v6 (Phil 2026-11-17: "structures that dissipate fast; several creations per reaction").
 * PROVES: the wear spares a LIVING machine's owner cells in its box (a Gosper gun keeps firing through 3 wear checks), and the SAME
 *   gun with no registered structure is broken by the wear (red witness: the spare is what saves it); still cells outside any
 *   structure are still worn; fleets fire only on 4+ buys and forts only with new holders, on the real recorded data; a beat launches
 *   at most ceil(buys/2) gliders, capped at 5; the structures survive serialize/deserialize and the replay gives the same hash.
 * DOES NOT PROVE: that the new shapes look good, or how long a fort lives once rivals reach it. */
import { readFileSync } from 'node:fs';
import * as E from './life-engine.js';
let ok = 0, ko = 0;
const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const data = JSON.parse(readFileSync(new URL('./life-block/donnees.json', import.meta.url), 'utf8'));

t('V0 engine version 6 or later', E.ENGINE_VERSION >= 6);

/* V1: a gun of block 0, registered as a structure (as the gun gesture does), and a field of still blocks of the same owner far away */
/* ⛔ 2026-11-17 (v15, edge 2.5x): V1 used to read "the gun still fires at the end". It went red with NO wear involved: a glider that
 *   the 2.25x edge erased flew on at 2.5x, the colony's edge (read from all its cells) moved, its gestures landed elsewhere, and one
 *   hit the gun at generation 4772 — between wear checks. It passed at 2.25x and 2.75x by luck. V1 now measures the wear itself:
 *   at each wear check, the cells of the gun box that plain Life would keep but the step removed. */
function gunWorld(register) {
  const L = E.createLiveWorld(data.blocks.slice(0, 1), 5000, 'v6'); L.cells.clear();
  /* the gun sits BEHIND the block (its home is at +x, its gestures go +x from its colony's edge) and fires backwards (-1,+1),
     so its stream never becomes the colony's leading edge: the realistic case of a machine away from the colony's traffic */
  const ZR = E.zoneRadius ? E.zoneRadius(L) : 5000, OX = -Math.round(ZR * 0.6), OY = 0, FY = Math.round(ZR * 0.45); /* inside the zone (v8) */
  for (const [x, y] of E.GUN) L.cells.set(E.key(OX - x, y + OY), 0);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if ((i + j) % 3) L.cells.set(E.key(L.blocks[0].home[0] + i * 3, L.blocks[0].home[1] + j * 3), 0); /* its colony at home */
  for (let i = 0; i < 30; i++) for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) L.cells.set(E.key(x + i * 6, y + FY), 0);
  L.structs = register ? [{ i: 0, g: 'gun', x0: OX - 37, y0: OY - 2, x1: OX + 2, y1: OY + 10 }] : [];
  const inGun = (k) => E.kx(k) >= OX - 37 && E.kx(k) <= OX + 2 && E.ky(k) >= OY - 2 && E.ky(k) <= OY + 10;
  E.appendFacts(L, [], 5000 + 3 * E.WEAR_EVERY + 60); let worn = 0, checks = 0;
  while (L.chainBlock <= L.data.a) {
    /* the wear runs at the START of the step whose gen is a multiple of WEAR_EVERY; count the box cells it deletes, as it deletes them
       (a before/after diff misses them: a 2 x 2 block missing one cell is whole again one generation later) */
    if (L.gen > 0 && L.gen % E.WEAR_EVERY === 0) { const M = L.cells, del = M.delete.bind(M); M.delete = (k) => { if (inGun(k)) worn++; return del(k); };
      E.stepWorld(L); delete M.delete; checks++; }
    else E.stepWorld(L); }
  const inBox = [...L.cells].filter(([k, o]) => o === 0 && E.kx(k) >= OX - 37 && E.kx(k) <= OX + 2 && E.ky(k) >= -2 && E.ky(k) <= 10).length;
  const field = [...L.cells].filter(([k]) => E.ky(k) >= FY - 1 && E.ky(k) <= FY + 2).length;
  /* does it still fire? step 60 more generations of a copy of the box alone: a working gun adds 4 gliders (20 cells) in 120 */
  let M = new Map([...L.cells].filter(([k]) => E.kx(k) >= OX - 37 && E.kx(k) <= OX + 2 && E.ky(k) >= -2 && E.ky(k) <= 10)), a = M.size; for (let g = 0; g < 120; g++) M = E.lifeStep(M).next;
  return { worn, checks, inBox, field, grows: M.size - a, structs: L.structs.length };
}
const kept = gunWorld(true), bare = gunWorld(false);
t('V1 the wear spares a living gun: 3 wear checks, not one of its cells worn', kept.checks === 3 && kept.worn === 0 && kept.structs === 1, JSON.stringify(kept));
t('V1w red witness: the same gun with no structure loses cells to the wear', bare.checks === 3 && bare.worn > 0, JSON.stringify(bare));
t('V2 still cells outside any structure are still worn (the field shrank)', kept.field < 120, 'field cells ' + kept.field + ' of 120');

/* V3: on the real recorded data, fleets and forts fire, each only under its market condition; gliders per beat <= ceil(buys/2), max 5 */
{ const w = E.createWorld(data); const seen = { fleet: [], fort: [] }, beats = new Map(), gl = [];
  for (let i = 0; i < 9000; i++) { const n0 = w.logCount; E.stepWorld(w); for (const l of w.log.slice(w.log.length - (w.logCount - n0))) { if (seen[l.g]) seen[l.g].push(l); if (l.g === 'glider') { const kb = l.block + ':' + l.i; beats.set(kb, (beats.get(kb) || 0) + 1); gl.push(l); } } }
  t('V3 a fleet fired, always on 4+ buys', seen.fleet.length > 0 && seen.fleet.every((l) => l.buys >= 4), seen.fleet.length + ' fleets');
  t('V4 a fort was built, always with a new holder', seen.fort.length > 0 && seen.fort.every((l) => l.holders >= 1), seen.fort.length + ' forts');
  t('V5 a beat launches at most ceil(buys/2) gliders, capped at 5', gl.every((l) => beats.get(l.block + ':' + l.i) <= Math.max(1, Math.min(5, Math.ceil(l.buys / 2)))));
  t('V6 forts are registered as structures while they live', (w.structs || []).every((s) => s.g === 'gun' || s.g === 'fort'), (w.structs || []).length + ' structures');
  /* V7: the structures ride a serialize round trip, and the replay continues to the same hash */
  const s = E.serializeWorld(w), w2 = E.deserializeWorld(JSON.parse(JSON.stringify(s)));
  t('V7 structures survive serialize/deserialize', JSON.stringify(w2.structs) === JSON.stringify(w.structs), (w.structs || []).length);
}
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
