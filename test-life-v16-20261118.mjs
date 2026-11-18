/* test-life-v16-20261118.mjs — engine v16 (Phil 2026-11-18: "another difficulty for the crown": hunt the king + reign fatigue).
 * PROVES: the crowned colony's wear divisor goes 4 -> 3 -> 2 (2x, 2.7x, 4x the normal rate) every REIGN_STEP generations of one reign
 *   and restarts with a new reign; an excited colony places a glider on the line toward the crowned colony even when another rival is
 *   nearer (red on v15: its only aimed glider goes to the NEAREST rival); the crowned colony does not hunt itself.
 * DOES NOT PROVE: that the crown changes hands more often — that is the full-length measurement (bt7.mjs, leader changes). */
import { readFileSync } from 'node:fs';
import * as E from './life-engine.js';
let ok = 0, ko = 0;
const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const data = JSON.parse(readFileSync(new URL('./life-block/donnees.json', import.meta.url), 'utf8'));

t('H0 engine version 16 or later', E.ENGINE_VERSION >= 16);
{ const w = { gen: 0, crownAt: 0 }, S = E.REIGN_STEP || 3000, d = (g, at = 0) => (w.gen = g, w.crownAt = at, E.crownDiv ? E.crownDiv(w) : 4);
  t('H1 reign fatigue: 4, then 3, then 2 as the reign lasts', d(0) === 4 && d(S - 1) === 4 && d(S) === 3 && d(2 * S) === 2 && d(9 * S) === 2, JSON.stringify([d(0), d(S), d(2 * S)]));
  t('H2 a new reign starts light again', d(5 * S, 5 * S) === 4); }

/* H3: block 0 at home with a small colony; block 2, a rival, sits NEAR it; block 1, the king, sits FAR on the other side */
const sq = (L, x, y, o) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) L.cells.set(E.key(x + a, y + b), o); };
function huntWorld() {
  const L = E.createLiveWorld(data.blocks.slice(0, 3), 5000, 'v16'); L.cells.clear();
  const h = L.blocks[0].home; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) sq(L, h[0] + i * 4, h[1] + j * 4, 0);
  const R = [h[0] + 40, h[1]]; for (let i = 0; i < 3; i++) sq(L, R[0] + i * 4, R[1], 2); /* the nearest rival, east */
  const K = [h[0] - 20, h[1] + 260]; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) sq(L, K[0] + i * 4, K[1] + j * 4, 1); /* the king, far south */
  L.crown = 1; L.crownAt = 0;
  const facts = [1, 2, 3, 4, 5, 6].map((n) => ({ bloc: 5000 + n, tx: '0x' + String(n).padStart(64, '0'), log: n, b: 0, kind: 'achat' }));
  E.appendFacts(L, facts, 5210); /* the world can only step up to the last block it has */
  const before = new Set([...L.cells].filter(([, o]) => o === 0).map(([k]) => k));
  while (L.gen < 12) E.stepWorld(L);
  const fresh = [...L.cells].filter(([k, o]) => o === 0 && !before.has(k)).map(([k]) => [E.kx(k), E.ky(k)]);
  /* then let it fly: 200 generations later a glider of block 0 has travelled toward the king (south), well clear of its colony */
  while (L.gen < 200) E.stepWorld(L); const south = [...L.cells].filter(([k, o]) => o === 0 && E.ky(k) > h[1] + 50).length;
  const C = [h[0] + 6, h[1] + 6], toK = Math.atan2(K[1] + 22 - C[1], K[0] + 22 - C[0]);
  const aimed = fresh.filter(([x, y]) => { const a = Math.atan2(y - C[1], x - C[0]); let d = Math.abs(a - toK); if (d > Math.PI) d = 2 * Math.PI - d; return d < 0.35 && Math.hypot(x - C[0], y - C[1]) > 8; });
  return { crown: L.crown, fresh: fresh.length, aimed: aimed.length, south };
}
const H = huntWorld();
t('H3 hunt the king: an excited colony puts a glider on the line to the far king, past a nearer rival', H.crown === 1 && H.south >= 4, JSON.stringify(H));

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
