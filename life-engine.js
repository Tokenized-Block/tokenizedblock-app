// life-block/engine.js — "Game of Life Block": the world as a pure function of public data.
// ================================================================================================
// RULES (all of them, nothing else moves the world):
//  - Conway's rule B3/S23. The plane is 32,768 cells wide (unbounded in practice: colonies live within a few thousand cells);
//    a cell that reaches its outer band leaves the game.
//  - Every live cell belongs to a block (an index into the player list) or is NEUTRAL (-1). A surviving cell keeps its owner.
//    A newborn cell takes the owner held by at least 2 of its 3 parents, else it is born neutral (the multi-colour Life known as
//    "Immigration", generalised to many colours; three different parents give a neutral cell).
//  - ONE GENERATION = ONE BASE BLOCK (0.2 s). The world clock is the chain's clock.
//  - Every BEAT_BLOCKS blocks each player's brain (cerveau.js: 128 spiking neurons wired from its own address) takes one step,
//    fed with the facts of its OWN market read on chain during that beat (buys, sells, new receivers), each dated by its block.
//    Its mood decides ONE gesture at the edge of its territory (GESTURES). The brain REACTS with fixed rules, no strategy.
//  - A gesture only writes EMPTY cells: no block can paint over another block's territory.
//  - Budgets cap the gestures per block and per hour of chain; above CELL_CAP live cells, growth gestures pause.
//  - THE CROWN (replaced the fixed hills on 2026-11-16: fixed rings did not reach most colonies): each beat, the block with the
//    most live cells wears it; a tie leaves it where it was. EVENTS (the kill feed) are computed here, so they replay too.
//  - Starting places come from keccak(address) on a golden-angle spiral: nobody chooses where a block lands.
// VERIFIABLE: no Math.random, no clock. Same data in, same world out; `hash` fingerprints every cell and its owner, order-free.
import { etatInitial, pas } from './cerveau.js';
import { keccak256Hex } from './keccak.js';

/* the RULES' version: a season is replayed with the engine of its version only. 2 = the crown margin (2026-11-16). A server that loads
 *   a season of another version closes it and starts a new one (life-live.js), so "Verify" never compares two rule sets. */
export const ENGINE_VERSION = 17; /* 17 = a tighter final ring (2026-11-19) */ // /* 16 = hunt the king + reign fatigue (2026-11-18) */ /* 15 = the erasing edge far out */ // /* 15 = the erasing edge far out, the pull home unchanged (2026-11-17) */ /* 14 = guns and forts keep the colony's own outer side under homing (2026-11-17) */ // /* 14 = guns and forts keep the colony's own outer side under homing (2026-11-17) */ /* 13 = map edge in build time */ /* 13 = the map has an edge in build time (3 x the old ring): no more glider clouds (2026-11-17) */ /* 12 = open borders */ /* 12 = open borders in build time, the ring is born at the map's edge at the signal (2026-11-17, Phil) */ /* 11 = build time + signal */ /* 11 = the zone waits a third of the season, then a signal sends every colony to the centre (2026-11-17, Phil) */ /* 10 = a catalyst at the centre */ /* 10 = a catalyst at the centre (2026-11-17, Phil) */ /* 9 = 6 h seasons */ /* 9 = 6 h seasons (2026-11-17, Phil); 8 = real absorption, 40,000 cells, a closing zone, a heavy crown */ /* 8 = real absorption, room to 40,000 cells, a closing zone, a heavy crown (2026-11-17) */ /* 7 = a crown that is held: 5 % margin (at least 25 cells) and 150 generations (30 s) of reign before it can change hands (2026-11-17) */ /* 6 = structures that last (wear spares a living machine or fort), fleets, forts, up to 5 gliders (2026-11-17) */
export const STRUCT_ALIVE = Object.freeze({ gun: 20, fort: 6 }); /* a structure counts as alive while this many of its owner's cells remain in its box */ /* 3 = convert, revive, a seed per season; 4 = rain, wear, alliances, boss, catch-up (2026-11-16) */
/* Phil 2026-11-16 ("j'adore tes idees 1 2 3 4 5"): the game must never freeze.
 *   RAIN: every hour of chain, neutral seeds fall near the centre; colonies absorb them (a neutral cell can be eaten).
 *   WEAR: every WEAR_EVERY generations, one in WEAR_DIV of the cells that did not change (same place, same owner) since the last check dies.
 *   ALLIANCES: two blocks that share a holder (an address that received exactly these two blocks' tokens, never more: a router that
 *     receives many is not a person) do not eat or convert each other.
 *   BOSS: the largest colony of the season before starts with a glider gun already built.
 *   CATCH-UP: at mid-season, the 5 smallest colonies get a free revive. */
/* v5 (2026-11-16, Phil's screenshot: the map turned to dust): wear was 1 in 6 every 600 generations (9,000 gens: 25.7k -> 14k cells);
 *   1 in 8 every 1,800 keeps 20k cells and still melts frozen borders (1,806 cells worn). */
export const WEAR_EVERY = 1801, WEAR_DIV = 8, RAIN_EVERY = 18000; /* v6: 1801 is prime. At 1800 (a multiple of 2, 3, 15, 30) a glider stream or an oscillator was in the SAME cells at both checks, so the wear ate moving machines and their streams. A cell lit in every phase of an oscillator can still look unchanged: the structure spare (STRUCT_ALIVE) covers machines and forts */
export const BEAT_BLOCKS = 10;          /* the brain beats every 10 chain blocks = 2 s */
export const BLOCKS_PER_HOUR = 18000;   /* 3600 s / 0.2 s */
export const CELL_CAP = 40000;          /* above this, growth gestures pause (defence still allowed) */
export const HARD_CAP = 400000;         /* the table size the engine accepts; past it the world stops and says so */
export const SPACING = 34;              /* spiral spacing: neighbours start ~60 cells apart */
export const FEAST = 12;
export const CHASE_REACH = 80;
export const GUN_BUYS = 8;              /* buys in one beat that make a brain build a glider gun */          /* a block goes for the crown when the leader has a cell within 80 cells of its edge */
export const SEASON_BLOCKS = 108000;    /* v9: a live season = 6 h of Base blocks (it was 24 h); the winner wore the crown for the most beats */
export const ZONE_SEASON = SEASON_BLOCKS, ZONE_EVERY = 30, ZONE_START = 1 / 3; /* v11: the zone holds still for a third of the season */
export const CATALYST_R = 24, CATALYST_EVERY = 150, CATALYST_MIN = 6; /* v10: the centre's catalyst, every 30 s */
export function zoneRadius(world) {
  let far = 60; for (const b of world.blocks) if (b.home) far = Math.max(far, Math.hypot(b.home[0], b.home[1]));
  /* v17 (Phil 2026-11-19, "the final ring is still big; in a real battle royale the barrier goes to the centre"): the final ring
   *   far x 0.4 + 80 (was 0.6 + 120): measured on the live map (far 227) 171 instead of 256 = about half the area. Never 0: the finale
   *   (FinaleMarket) needs a largest colony at the last block. */
  const r1 = far * 0.4 + 80, r0 = world.gen >= Math.ceil(ZONE_SEASON * ZONE_START) && world.zoneR0 ? Math.max(world.zoneR0, r1) : far * 1.6 + 200,
    t = Math.min(1, Math.max(0, (world.gen / ZONE_SEASON - ZONE_START) / (0.95 - ZONE_START)));
  return r0 + (r1 - r0) * t; /* v12: before the signal r0 only lands joins and frames the view: nothing is erased (closeZone) */
}
function intoZone(world, p) { const R = zoneRadius(world) * 0.8, d = Math.hypot(p[0], p[1]); return d <= R ? p : [Math.round(p[0] * R / d), Math.round(p[1] * R / d)]; } /* a join or a revive outside the zone lands inside it, same direction */
export { intoZone };
function catalyst(world) {
  if (world.capped) return; const R = CATALYST_R, R2 = R * R, n = new Map(), sx = new Map(), sy = new Map();
  for (let x = -R; x <= R; x++) for (let y = -R; y <= R; y++) { if (x * x + y * y > R2) continue; const o = world.cells.get(key(x, y)); if (o === undefined || o < 0 || o === world.crown) continue; n.set(o, (n.get(o) || 0) + 1); sx.set(o, (sx.get(o) || 0) + x); sy.set(o, (sy.get(o) || 0) + y); }
  let best = -1, bn = CATALYST_MIN - 1; for (const [o, c] of n) if (c > bn || (c === bn && o < best)) { best = o; bn = c; }
  if (best < 0) return;
  const mx = sx.get(best) / bn, my = sy.get(best) / bn, d = Math.hypot(mx, my), D = Math.max(d + 6, CATALYST_R + 3), ux = d > 0.5 ? mx / d : 1, uy = d > 0.5 ? my / d : 0, at = [Math.round(ux * D), Math.round(uy * D)]; /* just past the disk, on the holder's side: a burst into free room, not inside its own solid core (review 2026-11-17) */
  const added = place(world.cells, P.rpent, at, best); if (!added) return; world.players[best].births += added; world.catalystLast = best;
  event(world, { type: 'catalyst', i: best, n: bn, at, added });
}
export function zoneBorn(world) { /* v12: the ring is born at the edge of the map: 99th percentile of the cells' distance, + 20 */
  const d = []; for (const k of world.cells.keys()) d.push(Math.hypot(kx(k), ky(k))); d.sort((a, b) => a - b);
  world.zoneR0 = Math.min(Math.round(homeEdge(world)) + 20, Math.round((d.length ? d[Math.min(d.length - 1, Math.floor(d.length * 0.99))] : 0) + 20)); /* v15: never past the playing area: stray gliders far out must not make the ring wait before it reaches anyone */
}
export const REIGN_STEP = 300; /* v16: every REIGN_STEP generations of one reign, the crown's wear gets heavier (2x, 2.7x, 4x) */
export function crownDiv(world) { const r = world.gen - (world.crownAt || 0); return r < REIGN_STEP ? 4 : r < 2 * REIGN_STEP ? 3 : 2; }
export const MAP_EDGE = 2.5; /* v15: cells are erased only past MAP_EDGE x the old ring */ export const HOME_EDGE = 1.5; /* v15: colonies turn home past 0.7 x HOME_EDGE x the old ring */
export function homeEdge(world) { return mapEdge(world) * HOME_EDGE / MAP_EDGE; } // /* v13: in build time the map ends at MAP_EDGE x the old ring */
export function mapEdge(world) { let far = 60; for (const b of world.blocks) if (b.home) far = Math.max(far, Math.hypot(b.home[0], b.home[1])); return MAP_EDGE * (far * 1.6 + 200); }
function closeZone(world) { if (world.gen < Math.ceil(ZONE_SEASON * ZONE_START)) { /* v13: open near the colonies, an edge far out */
    const R2 = mapEdge(world) ** 2; let n = 0; for (const k of [...world.cells.keys()]) { const x = kx(k), y = ky(k); if (x * x + y * y > R2) { world.cells.delete(k); n++; } } world.zoneLast = n; return; } const R = zoneRadius(world), R2 = R * R; let n = 0; for (const k of [...world.cells.keys()]) { const x = kx(k), y = ky(k); if (x * x + y * y > R2) { world.cells.delete(k); n++; } } world.zoneLast = n; }    /* a live season = 24 h of Base blocks; the winner wore the crown for the most beats */                /* a block that eats at least this many cells of ONE rival in a beat makes the feed */
export const GESTURES = Object.freeze({
  glider: { mood: 'EXCITE', perHour: 60, grows: true, fromFacts: true, says: 'launches gliders' },
  rush: { mood: 'EXCITE', perHour: 12, grows: true, fromFacts: true, says: 'rushes a fast ship (buys far ahead of sells)' },
  colony: { mood: 'any', perHour: 20, grows: false, fromFacts: true, says: 'settles an outpost (new holders)' },
  bloom: { mood: 'EXCITE', perHour: 4, grows: true, fromFacts: true, says: 'blooms on a burst of buys' },
  scout: { mood: 'CURIEUX', perHour: 12, grows: true, fromFacts: false, says: 'sends a scout ship' },
  shield: { mood: 'INQUIET', perHour: 30, grows: false, fromFacts: true, says: 'sets a still shield' },
  wall: { mood: 'INQUIET', perHour: 6, grows: false, fromFacts: true, says: 'builds a wall on a burst of sells' },
  heartbeat: { mood: 'CALME', perHour: 20, grows: false, fromFacts: false, says: 'keeps a heartbeat' },
  /* COMBINATIONS: a mood crossed with what is around the colony (Phil 2026-11-16: "d'autres reactions pour plus de combinaisons") */
  hunt: { mood: 'EXCITE', perHour: 20, grows: true, fromFacts: true, says: 'hunts: a glider aimed at the nearest rival' },
  revenge: { mood: 'any', perHour: 10, grows: true, fromFacts: false, says: 'strikes back at the rival that ate its cells' },
  eater: { mood: 'CURIEUX', perHour: 8, grows: false, fromFacts: false, says: 'lays an eater in a rival path' },
  /* CONVERT (Phil 2026-11-16: "manger et convertir les cellules ... les bloque"): the ONE gesture that writes over a rival — at most a 3x3
   *   patch of the nearest rival cells touching the block's own colony, on a beat with 3+ buys. Oscillating borders froze two colonies
   *   face to face for hours; this lets the market push one of them through. */
  convert: { mood: 'EXCITE', perHour: 12, grows: false, fromFacts: true, says: 'converts rival cells at its border' },
  /* THE GOAL IS THE CROWN (Phil 2026-11-16: "le but est d'avoir la couronne, donc le plus de territoire possible") */
  /* MACHINES (Phil 2026-11-16: "elles peuvent faire des machines automatisees si les brains le veulent"): a glider gun keeps firing
   *   on its own, one glider every 30 generations, until something breaks it — the block's market built it, Life runs it */
  gun: { mood: 'EXCITE', perHour: 1, grows: true, fromFacts: true, says: 'builds a glider gun (a machine that fires on its own)' },
  chase: { mood: 'EXCITE', perHour: 12, grows: true, fromFacts: true, says: 'goes for the crown: a glider aimed at the leader' },
  spore: { mood: 'INQUIET', perHour: 8, grows: true, fromFacts: true, says: 'sends a spore away from danger (losing ground)' },
  /* MORE AT ONCE AND STRUCTURES THAT LAST (Phil 2026-11-17: "plus de possibilites de faire des structures, elles se dissipent vite, ou
   *   plusieurs creations en meme temps par reaction"): a fleet is two fast ships side by side; a fort is an oscillator (period 15) the
   *   wear spares while it lives, built where new holders arrive */
  fleet: { mood: 'EXCITE', perHour: 10, grows: true, fromFacts: true, says: 'sends a fleet: two fast ships side by side' },
  fort: { mood: 'any', perHour: 6, grows: false, fromFacts: true, says: 'builds a fort: a lighthouse that keeps blinking (new holders)' },
});
const BURST = 5;

/* ── cells: 30-bit integer keys (small integers stay fast in a Map) ── */
const HALF = 16384, EDGE = HALF - 8;
export const key = (x, y) => ((x + HALF) << 15) | (y + HALF);
export const kx = (k) => (k >> 15) - HALF;
export const ky = (k) => (k & 32767) - HALF;
const NOFF = [-32769, -32768, -32767, -1, 1, 32767, 32768, 32769];
const inside = (x, y) => x > -EDGE && x < EDGE && y > -EDGE && y < EDGE;

/* a reusable open-addressing table for neighbour counts (cleared by a generation stamp, not by writing zeros) */
const CAP = 1 << 21, MASK = CAP - 1;
const tKeys = new Int32Array(CAP), tCnt = new Uint8Array(CAP), tStamp = new Uint32Array(CAP), tUsed = new Int32Array(CAP);
let stamp = 0;

function mix(k, o) { let h = (k ^ Math.imul(o + 2, 0x9e3779b1)) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; return (h ^ (h >>> 16)) >>> 0; }
const hex8 = (n) => ('00000000' + (n >>> 0).toString(16)).slice(-8);

/** one Life generation (B3/S23 with owners): { next, births, hash } */
export function lifeStep(cells, allies = null) {
  if (cells.size * 9 > CAP * 0.6) throw new Error('world too large for the table: ' + cells.size + ' cells');
  stamp = (stamp + 1) >>> 0 || 1; let used = 0;
  for (const k of cells.keys()) for (let j = 0; j < 8; j++) {
    const n = k + NOFF[j]; let s = Math.imul(n, 0x9e3779b1) >>> 11 & MASK;
    while (tStamp[s] === stamp && tKeys[s] !== n) s = (s + 1) & MASK;
    if (tStamp[s] !== stamp) { tStamp[s] = stamp; tKeys[s] = n; tCnt[s] = 1; tUsed[used++] = s; } else tCnt[s]++;
  }
  const next = new Map(), births = new Map(), eaten = new Map(), lost = new Map(), pairs = new Map(); /* pairs: victim*4096+eater -> cells */ let hs = 0, hx = 0;
  for (let u = 0; u < used; u++) {
    const s = tUsed[u], c = tCnt[s]; if (c < 2) continue;
    const k = tKeys[s], cur = cells.get(k); let o;
    if (c >= 4) {
      if (cur === undefined || cur < 0) continue; let own = 0, r = -2, rn = 0; const cnt = [];
      for (let j = 0; j < 8; j++) { const v = cells.get(k + NOFF[j]); if (v === undefined) continue; if (v === cur) own++; else if (v >= 0) { let f = false; for (const e of cnt) if (e[0] === v) { e[1]++; f = true; } if (!f) cnt.push([v, 1]); } }
      for (const [v, n] of cnt) if (n > rn || (n === rn && v < r)) { r = v; rn = n; }
      if (!(rn >= 2 && rn <= 3 && rn > own) || (allies && (allies.get(Math.min(cur, r) * 4096 + Math.max(cur, r)) || 0) > 0)) continue;
      eaten.set(r, (eaten.get(r) || 0) + 1); lost.set(cur, (lost.get(cur) || 0) + 1); pairs.set(cur * 4096 + r, (pairs.get(cur * 4096 + r) || 0) + 1);
      next.set(k, r); const m = mix(k, r); hs = (hs + m) >>> 0; hx = (hx ^ Math.imul(m, 2654435761)) >>> 0; continue;
    }
    if (cur !== undefined) {
      /* PREDATION (Phil 2026-11-16: "les cellules peuvent manger celles des autres"): a surviving cell with 2 or more neighbours
       *   of ONE rival block, and fewer of its own kind, is eaten: it changes colour. Life's population is unchanged (no cell
       *   appears or dies), only the owner moves, so B3/S23 stays exact. A survivor has at most 3 neighbours, so at most one rival
       *   can reach 2: the rule never has to break a tie. Neutral cells (-1) never eat, but can be eaten. */
      o = cur; let a = -2, b = -2, own = 0, r = -2, rn = 0; /* the (at most 3) rival neighbours: two of them equal = that rival has 2 */
      for (let j = 0; j < 8; j++) { const v = cells.get(k + NOFF[j]); if (v === undefined) continue; if (v === cur) own++; else if (v >= 0) { if (v === a || v === b) { r = v; rn = 2; } else if (a === -2) a = v; else b = v; } }
      if (rn >= 2 && rn > own && !(cur >= 0 && allies && (allies.get(Math.min(cur, r) * 4096 + Math.max(cur, r)) || 0) > 0)) { o = r; eaten.set(r, (eaten.get(r) || 0) + 1); if (cur >= 0) { lost.set(cur, (lost.get(cur) || 0) + 1); const pk = cur * 4096 + r; pairs.set(pk, (pairs.get(pk) || 0) + 1); } }
    } else {
      if (c !== 3) continue;
      const x = kx(k), y = ky(k); if (!inside(x, y)) continue;
      let a = null, b = null, d = null;
      for (let j = 0; j < 8; j++) { const v = cells.get(k + NOFF[j]); if (v !== undefined) { if (a === null) a = v; else if (b === null) b = v; else { d = v; break; } } }
      o = a === b || a === d ? a : b === d ? b : -1;
      if (o >= 0) births.set(o, (births.get(o) || 0) + 1);
    }
    next.set(k, o); const m = mix(k, o); hs = (hs + m) >>> 0; hx = (hx ^ Math.imul(m, 2654435761)) >>> 0;
  }
  return { next, births, eaten, lost, pairs, hash: hex8(hs) + hex8(hx) + ':' + next.size };
}
/** the same fingerprint, computed from scratch (to check a world built another way) */
export function worldHash(cells) { let hs = 0, hx = 0; for (const [k, o] of cells) { const m = mix(k, o); hs = (hs + m) >>> 0; hx = (hx ^ Math.imul(m, 2654435761)) >>> 0; } return hex8(hs) + hex8(hx) + ':' + cells.size; }

/* the patterns a gesture can place, as [x, y]; gliders and ships are turned toward the gesture's direction */
const P = {
  glider: [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]],                              /* moves (+1,+1) every 4 generations */
  lwss: [[1, 0], [4, 0], [0, 1], [0, 2], [4, 2], [0, 3], [1, 3], [2, 3], [3, 3]], /* moves (-1,0) every 2 generations */
  rpent: [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]],                                /* the R-pentomino: a long burst of growth */
  block: [[0, 0], [1, 0], [0, 1], [1, 1]],
  beehive: [[1, 0], [2, 0], [0, 1], [3, 1], [1, 2], [2, 2]],
  blinker: [[0, 0], [1, 0], [2, 0]],
  /* the pentadecathlon: an oscillator of period 15, the "lighthouse" of a fort */
  penta: [[2, 0], [7, 0], [0, 1], [1, 1], [3, 1], [4, 1], [5, 1], [6, 1], [8, 1], [9, 1], [2, 2], [7, 2]],
  eater: [[0, 0], [1, 0], [0, 1], [2, 1], [2, 2], [2, 3], [3, 3]],
  /* Gosper's glider gun (1970): period 30, fires toward (+1,+1); mirrored by orient() like a glider */
  gun: [[24, 0], [22, 1], [24, 1], [12, 2], [13, 2], [20, 2], [21, 2], [34, 2], [35, 2], [11, 3], [15, 3], [20, 3], [21, 3], [34, 3], [35, 3],
    [0, 4], [1, 4], [10, 4], [16, 4], [20, 4], [21, 4], [0, 5], [1, 5], [10, 5], [14, 5], [16, 5], [17, 5], [22, 5], [24, 5], [10, 6], [16, 6], [24, 6],
    [11, 7], [15, 7], [12, 8], [13, 8]],               /* eater 1: still, it swallows a glider that hits it */
};
function orient(cells, dir, kind) {
  const [dx, dy] = dir;
  if (kind === 'glider') { const sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1; return cells.map(([x, y]) => [x * sx, y * sy]); }
  if (Math.abs(dx) >= Math.abs(dy)) { const s = dx >= 0 ? -1 : 1; return cells.map(([x, y]) => [x * s, y]); }
  const s = dy >= 0 ? -1 : 1; return cells.map(([x, y]) => [y, x * s]);
}
/* ⛔ CAUSAL (2026-11-16): the beat at block de+10k reacts to the facts of the 10 blocks BEFORE it (de+10(k-1) .. de+10k-1).
 *   It used to read de+10k .. de+10k+9 — blocks not yet played. A replay has them all, so nothing showed; LIVE, a read that stopped
 *   inside a window let the beat run without its last facts, and the server drifted from its own journal (measured: buys 120 vs 125). */
const beatOf = (bloc, de) => Math.floor((bloc - de) / BEAT_BLOCKS) + 1;
function seedBits(addr, salt) { return keccak256Hex(new TextEncoder().encode(addr + ':' + salt)); }

/** The world at generation 0, from the recorded data { blocks, faits, de, a }. */
export function createWorld(data) {
  const blocks = data.blocks.map((b, i) => ({ ...b, i }));
  const salt = data.salt ? ':' + data.salt : ''; /* Phil 2026-11-16: "relancer une seed apres 24h": each live season draws its own map */
  const order = blocks.map((b) => ({ b, h: seedBits(b.adr, 'place' + salt) })).sort((p, q) => (p.h < q.h ? -1 : 1));
  const golden = Math.PI * (3 - Math.sqrt(5));
  order.forEach(({ b }, r) => { const rad = SPACING * Math.sqrt(r + 0.5), a = r * golden; b.home = [Math.round(Math.cos(a) * rad), Math.round(Math.sin(a) * rad)]; });
  const cells = new Map();
  for (const b of blocks) {
    const h = seedBits(b.adr, 'soup' + salt) + seedBits(b.adr, 'soup2' + salt).slice(2);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) {
      if (parseInt(h[2 + ((y * 6 + x) % 128)], 16) < 6) { cells.set(key(b.home[0] - 6 + x, b.home[1] - 6 + y), b.i); cells.set(key(b.home[0] + 5 - x, b.home[1] - 6 + y), b.i); }
    }
  }
  const beats = Math.ceil((data.a - data.de + 1) / BEAT_BLOCKS), perBeat = new Map();
  for (const f of data.faits) { const k = beatOf(f.bloc, data.de); if (k < 1 || k > beats) continue; if (!perBeat.has(k)) perBeat.set(k, []); perBeat.get(k).push(f); }
  const players = blocks.map((b) => newPlayer(b));
  const world0 = { data, blocks, players, cells, gen: 0, chainBlock: data.de, perBeat, beats, joins: new Map(), crown: -1, crownAt: 0, recv: new Map(), allies: new Map(), wearRef: null, structs: [], boss: -1, events: [], eventCount: 0, log: [], logCount: 0, hash: worldHash(cells), capped: false, stopped: null };
  /* BOSS: the largest colony of the season before (data.boss = its address) starts with a glider gun beside its home */
  if (data.boss) { const bi = blocks.findIndex((b) => b.adr === String(data.boss).toLowerCase()); if (bi >= 0) {
    const h = blocks[bi].home, d = [h[0] >= 0 ? 1 : -1, h[1] >= 0 ? 1 : -1];
    if (placeWhole(cells, orient(P.gun, d, 'glider'), [h[0] + d[0] * 10, h[1] + d[1] * 10], bi)) { world0.boss = bi; world0.hash = worldHash(cells); event(world0, { type: 'boss', i: bi }); } } }
  return world0;
}
/* an address that received the tokens of exactly two blocks allies them; a third block makes it a router: the alliance it made ends */
function noteReceiver(world, v, i) {
  const r = world.recv.get(v), pk = (a, b) => Math.min(a, b) * 4096 + Math.max(a, b);
  if (r === undefined) { world.recv.set(v, [i]); return; }
  if (r === 0 || r.includes(i)) return;
  if (r.length === 1) { r.push(i); const k = pk(r[0], i); world.allies.set(k, (world.allies.get(k) || 0) + 1); return; }
  const k = pk(r[0], r[1]), n = (world.allies.get(k) || 0) - 1; if (n > 0) world.allies.set(k, n); else world.allies.delete(k); world.recv.set(v, 0);
}
export const allied = (world, a, b) => a >= 0 && b >= 0 && a !== b && (world.allies.get(Math.min(a, b) * 4096 + Math.max(a, b)) || 0) > 0;
function newPlayer(b) {
  return { brain: etatInitial(b.adr), cum: { achats: 0, ventes: 0, detenteurs: 0 }, prev: null, seen: new Set(), mood: 'NON_LU', vu: null,
    tank: Object.fromEntries(Object.keys(GESTURES).map((g) => [g, tankOf(g)])), counts: Object.fromEntries(Object.keys(GESTURES).map((g) => [g, 0])), births: 0, crownBeats: 0, everAlive: false, eaten: 0, lost: 0, lostBy: new Map(), lastN: 0, last: null };
}

function feedBrain(world, i, beatFacts, block) {
  const p = world.players[i], b = world.blocks[i];
  for (const f of beatFacts) {
    if (f.kind === 'achat') p.cum.achats++; else if (f.kind === 'vente') p.cum.ventes++;
    if (!b.pools.includes(f.vers) && !p.seen.has(f.vers)) { p.seen.add(f.vers); p.cum.detenteurs++; noteReceiver(world, f.vers, i); }
  }
  const prev = p.prev, vie = b.liquiditeUsd > 0 ? b.liquiditeUsd : null;
  const r = pas(p.brain, { vie, vieAvant: vie, achats: p.cum.achats, ventes: p.cum.ventes, detenteurs: p.cum.detenteurs,
    achatsAvant: prev ? prev.achats : null, ventesAvant: prev ? prev.ventes : null, detenteursAvant: prev ? prev.detenteurs : null, bloc: block });
  p.brain = r.etat; p.vu = r.vu; p.mood = r.vu.phase; p.prev = { ...p.cum };
  return r.vu;
}
function territories(cells, n) {
  const t = Array.from({ length: n }, () => ({ n: 0, list: [] }));
  for (const [k, o] of cells) if (o >= 0) { const T = t[o]; T.n++; if (T.list.length < 3000) T.list.push(k); }
  return t;
}
function edgePoint(T, home, dir) { let best = -1, bv = -Infinity; for (const k of T.list) { const v = (kx(k) - home[0]) * dir[0] + (ky(k) - home[1]) * dir[1]; if (v > bv || (v === bv && k < best)) { bv = v; best = k; } } return best >= 0 ? [kx(best), ky(best)] : [home[0], home[1]]; }
function nearestEnemy(cells, from, me, R = 30) {
  for (let r = 1; r <= R; r++) for (let d = -r; d <= r; d++) for (const [x, y] of [[from[0] + d, from[1] - r], [from[0] + d, from[1] + r], [from[0] - r, from[1] + d], [from[0] + r, from[1] + d]]) {
    const o = cells.get(key(x, y)); if (o !== undefined && o !== me && o >= 0) return [x, y];
  }
  return null;
}
/* BUDGETS ARE A TANK THAT REFILLS: perHour spread over the hour (measured on the first build: with a plain "N per hour" the busy
 *   stocks spent their hour's gliders in about 80 s of chain, then the world went quiet). A block keeps at most TANK gestures ahead. */
export const tankOf = (g) => Math.max(2, Math.ceil(GESTURES[g].perHour / 10));
function refill(p) { for (const g of Object.keys(GESTURES)) p.tank[g] = Math.min(tankOf(g), p.tank[g] + GESTURES[g].perHour * BEAT_BLOCKS / BLOCKS_PER_HOUR); }
function canUse(p, g) { return p.tank[g] >= 1; }
/** the first rival cell touching this block's colony (its cell list order, so the same on every replay), or null */
function contactPoint(world, list, i) {
  for (const k of list) for (let j = 0; j < 8; j++) { const o = world.cells.get(k + NOFF[j]); if (o !== undefined && o >= 0 && o !== i) return [kx(k + NOFF[j]), ky(k + NOFF[j])]; }
  return null;
}
/** convert the rival cells of the 3x3 patch centred on `at` to `i` (never empty, never neutral, never its own); returns how many */
function convertPatch(world, at, i) {
  let n = 0;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const k = key(at[0] + dx, at[1] + dy), o = world.cells.get(k); if (o !== undefined && o >= 0 && o !== i && !allied(world, o, i)) { world.cells.set(k, i); n++; } }
  if (n) { const p = world.players[i]; p.eaten += n; }
  return n;
}
/* a machine only works whole: every cell of its footprint (and a 2-cell margin) must be empty, or nothing is written */
function placeWhole(cells, pts, at, owner) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (let x = x0 - 2; x <= x1 + 2; x++) for (let y = y0 - 2; y <= y1 + 2; y++) { if (!inside(at[0] + x, at[1] + y) || cells.has(key(at[0] + x, at[1] + y))) return 0; }
  return place(cells, pts, at, owner);
}
function place(cells, pts, at, owner) { let n = 0; for (const [x, y] of pts) { const X = at[0] + x, Y = at[1] + y; if (!inside(X, Y)) continue; const k = key(X, Y); if (!cells.has(k)) { cells.set(k, owner); n++; } } return n; }

function event(world, e) { world.events.push({ block: world.chainBlock, ...e }); world.eventCount++; if (world.events.length > 200) world.events.splice(0, world.events.length - 200); }
/* the kill feed, read at the start of a beat from what Life did since the last one (the loss ledger is reset by the beat after) */
function feedEvents(world, T) {
  for (let i = 0; i < world.players.length; i++) {
    const p = world.players[i], n = T[i].n;
    for (const [e, c] of p.lostBy) if (c >= FEAST) event(world, { type: 'feast', i: e, v: i, n: c });
    if (p.everAlive && p.lastN > 0 && n === 0) event(world, { type: 'wiped', i });
    if (p.everAlive && p.lastN === 0 && n > 0 && world.gen > 0) event(world, { type: 'back', i });
    if (n > 0) p.everAlive = true;
  }
}
/** who wears the crown: the most live cells; a tie (or an empty world) leaves it on the current head. Returns [head, cells]. */
export const GUN = P.gun;
/* A MARGIN (Phil 2026-11-16, the crown jumped MSFTc <-> GOOGLc every beat at near-equal sizes): a challenger takes the crown only when it
 *   has more than the head's cells + CROWN_MARGIN (1 %, at least 5 cells). With no head yet, the largest colony takes it. */
export const crownMargin = (n) => Math.max(25, Math.ceil(n * 5 / 100));
export const CROWN_HOLD = 150;
export function crownOf(cells, players, current) {
  const n = new Array(players).fill(0); for (const o of cells.values()) if (o >= 0) n[o]++;
  const cur = current >= 0 ? n[current] : 0, bar = current >= 0 && cur > 0 ? cur + crownMargin(cur) : 0; /* a wiped-out head defends nothing */
  let best = current, bn = cur;
  for (let i = 0; i < n.length; i++) if (i !== current && n[i] > bar && n[i] > (best === current ? 0 : bn)) { bn = n[i]; best = i; }
  if (best === current) bn = cur;
  return [best >= 0 && (best !== current || cur > 0) ? best : current, bn];
}
function holdCrown(world) {
  const [best, bn] = crownOf(world.cells, world.players.length, world.crown);
  if (best >= 0 && best !== world.crown) {
    if (world.crown >= 0 && world.gen - (world.crownAt || 0) < CROWN_HOLD) { let alive = false; for (const o of world.cells.values()) if (o === world.crown) { alive = true; break; } if (alive) return holdBeat(world); } /* a reign is held */
    event(world, { type: 'crown', i: best, from: world.crown, n: bn }); world.crown = best; world.crownAt = world.gen; }
  holdBeat(world);
}
function holdBeat(world) {
  if (world.crown >= 0) world.players[world.crown].crownBeats++;
}

function beat(world) {
  const k = Math.floor((world.chainBlock - world.data.de) / BEAT_BLOCKS), facts = world.perBeat.get(k) || [];
  const byBlock = new Map(); for (const f of facts) { if (!byBlock.has(f.b)) byBlock.set(f.b, []); byBlock.get(f.b).push(f); }
  const T = territories(world.cells, world.blocks.length);
  feedEvents(world, T);
  world.capped = world.cells.size >= CELL_CAP;
  const building = world.gen < Math.ceil(ZONE_SEASON * ZONE_START), ZR = building ? homeEdge(world) : zoneRadius(world), homing = true; /* v13: in build time the map edge plays the ring */ /* v11: the zone is shrinking, the signal has sounded */
  let KC = null; if (true && world.crown >= 0 && T[world.crown] && T[world.crown].list.length) { let sx = 0, sy = 0; for (const k of T[world.crown].list) { sx += kx(k); sy += ky(k); } KC = [sx / T[world.crown].list.length, sy / T[world.crown].list.length]; } /* v16: where the king is */
  for (let i = 0; i < world.blocks.length; i++) {
    const b = world.blocks[i], p = world.players[i], mine = byBlock.get(i) || [];
    const holdersBefore = p.cum.detenteurs;
    const vu = feedBrain(world, i, mine, world.chainBlock);
    refill(p);
    const buys = mine.filter((f) => f.kind === 'achat').length, sells = mine.filter((f) => f.kind === 'vente').length, newHolders = p.cum.detenteurs - holdersBefore;
    const dirAt = (a) => [Math.cos(a), Math.sin(a)]; let base = Math.atan2(b.home[1], b.home[0]) + vu.virage * Math.PI / 2, dir = dirAt(base);
    /* v6: the edge gestures start from is the COLONY's, not its own living structures' (a gun is territory; launching from it broke it) */
    const own = (world.structs || []).filter((t) => t.i === i), inOwn = (k) => { const x = kx(k), y = ky(k); return own.some((t) => x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1); };
    const Ti = T[i], Tc = own.length ? { ...Ti, list: Ti.list.filter((k) => !inOwn(k)) } : Ti; let edge = edgePoint(Tc, b.home, dir);
    const base0 = base, dir0 = dir, edge0 = edge, out0 = (d, n = 3) => [Math.round(edge0[0] + d[0] * n), Math.round(edge0[1] + d[1] * n)]; /* v14: guns and forts */
    if (homing && Math.hypot(edge[0], edge[1]) > ZR * 0.7) { base = Math.atan2(-edge[1], -edge[0]) + vu.virage * Math.PI / 4; dir = dirAt(base); edge = edgePoint(Tc, b.home, dir); } /* v10 homing */
    const out = (d, n = 3) => [Math.round(edge[0] + d[0] * n), Math.round(edge[1] + d[1] * n)];
    /* THE MARKET MOVES THE COLONY (Phil 2026-11-16: "des regles qui lient le marche avec leur mouvement"): a beat can carry several
     *   gestures, each paid from its own tank — the mood picks the family, the numbers of the beat pick how much and how fast. */
    const plan = [];
    if (p.mood === 'EXCITE') {
      if (buys >= BURST) plan.push(['bloom', P.rpent, out(dir)]);
      /* a big burst of buys (GUN_BUYS in one beat): the brain builds a machine, well outside its edge */
      if (buys >= GUN_BUYS) { const side = dirAt(base0 + (k % 2 ? 1 : -1) * Math.PI / 2); plan.push(['gun', orient(P.gun, dir0, 'glider'), out0(side, 16)]); } /* v6: across the heading, out of the traffic lane */
      /* buys far ahead of sells: a fast ship (c/2) instead of gliders (c/4) — the colony moves at the speed of its market */
      if (buys >= 3 && buys >= 2 * sells) plan.push(['rush', orient(P.lwss, dir, 'lwss'), out(dir, 4)]);
      /* one glider per 2 buys (at least one, at most 5), fanned 25 degrees apart (v6: up to 5; it was 1 per 3, at most 3) */
      const n = Math.max(1, Math.min(5, Math.ceil(buys / 2)));
      for (let j = 0; j < n; j++) { const d = dirAt(base + (j - (n - 1) / 2) * 0.44); if (j === 0 && KC && i !== world.crown) { const vx = KC[0] - edge[0], vy = KC[1] - edge[1], L = Math.hypot(vx, vy); if (L > 12) { const dk = [vx / L, vy / L], ek = edgePoint(Tc, b.home, dk); plan.push(['glider', orient(P.glider, dk, 'glider'), [Math.round(ek[0] + dk[0] * 3), Math.round(ek[1] + dk[1] * 3)]]); continue; } } plan.push(['glider', orient(P.glider, d, 'glider'), out(d, 3 + j)]); } /* v16: the first glider hunts the king */
      /* a fleet: on 4+ buys, two fast ships side by side, 6 cells apart across the heading */
      if (buys >= 4) { const px = -dir[1], py = dir[0], L = orient(P.lwss, dir, 'lwss'); plan.push(['fleet', [...L.map(([x, y]) => [x + Math.round(px * 3), y + Math.round(py * 3)]), ...L.map(([x, y]) => [x - Math.round(px * 3), y - Math.round(py * 3)])], out(dir, 7)]); }
    } else if (p.mood === 'CURIEUX') plan.push(['scout', orient(P.lwss, dir, 'lwss'), out(dir)]);
    else if (p.mood === 'INQUIET') {
      const foe = nearestEnemy(world.cells, edge, i) || [edge[0] + dir[0] * 6, edge[1] + dir[1] * 6];
      const at = [Math.round((edge[0] * 2 + foe[0]) / 3), Math.round((edge[1] * 2 + foe[1]) / 3)];
      if (sells >= BURST) { const px = -dir[1], py = dir[0]; plan.push(['wall', [-5, 0, 5].flatMap((s) => P.block.map(([x, y]) => [x + Math.round(px * s), y + Math.round(py * s)])), at]); }
      else plan.push(['shield', k % 2 ? P.beehive : P.block, at]);
    } else if (p.mood === 'CALME' && Ti.n < 60) plan.push(['heartbeat', P.blinker, [b.home[0] + 2, b.home[1] + 2]]);
    /* COMBINATIONS — the mood crossed with the neighbourhood and the war:
     *   EXCITE + a rival within 30 cells of the edge: a hunting glider aimed at it (predation then eats what it hits).
     *   CURIEUX + a rival near: an eater laid one third of the way to it, across its path.
     *   INQUIET + the colony shrank by a fifth since the last beat: a spore (glider) sent AWAY from the rival, to restart elsewhere.
     *   any mood but asleep + cells eaten since the last beat: revenge, a glider aimed at the block that ate the most. */
    const foeNear = p.mood === 'DORMANT' ? null : nearestEnemy(world.cells, edge, i);
    const toward = (to) => { const dx = to[0] - edge[0], dy = to[1] - edge[1], L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
    /* convert: a rival cell within 2 of the edge, 3+ buys: its 3x3 patch turns to this block (rival cells only, never empty or neutral) */
    if (p.mood === 'EXCITE' && buys >= 3 && p.tank.convert >= 1) { const cp = contactPoint(world, Ti.list, i); if (cp) plan.push(['convert', null, cp]); }
    if (foeNear && p.mood === 'EXCITE') { const d = toward(foeNear); plan.push(['hunt', orient(P.glider, d, 'glider'), out(d, 3)]); }
    /* CHASE: an excited block that does not wear the crown aims one more glider at the leader's nearest cell, if the leader is
     *   within CHASE_REACH cells of its edge — everybody plays for the crown, so the leader is everybody's target */
    if (p.mood === 'EXCITE' && world.crown >= 0 && world.crown !== i && T[world.crown]) {
      let best = -1, bd = CHASE_REACH * CHASE_REACH;
      for (const kk of T[world.crown].list) { const dx = kx(kk) - edge[0], dy = ky(kk) - edge[1], d = dx * dx + dy * dy; if (d < bd || (d === bd && kk < best)) { bd = d; best = kk; } }
      if (best >= 0) { const d = toward([kx(best), ky(best)]); plan.push(['chase', orient(P.glider, d, 'glider'), out(d, 5)]); }
    }
    if (foeNear && p.mood === 'CURIEUX') plan.push(['eater', P.eater, [Math.round((edge[0] * 2 + foeNear[0]) / 3), Math.round((edge[1] * 2 + foeNear[1]) / 3)]]);
    if (foeNear && p.mood === 'INQUIET' && p.lastN > 0 && Ti.n < p.lastN * 0.8) { const d = toward(foeNear); const away = [-d[0], -d[1]]; plan.push(['spore', orient(P.glider, away, 'glider'), out(away, 4)]); }
    if (p.mood !== 'DORMANT' && p.lostBy.size) {
      let foe = -1, fn = 0; for (const [o, n] of p.lostBy) if (n > fn || (n === fn && o < foe)) { foe = o; fn = n; }
      const tgt = T[foe] && T[foe].list.length ? T[foe].list.reduce((best, kk) => { const d = Math.hypot(kx(kk) - edge[0], ky(kk) - edge[1]); return d < best[0] ? [d, kk] : best; }, [Infinity, -1])[1] : -1;
      if (tgt >= 0) { const d = toward([kx(tgt), ky(tgt)]); plan.push(['revenge', orient(P.glider, d, 'glider'), out(d, 3)]); }
    }
    p.lostBy = new Map(); p.lastN = Ti.n;
    /* new holders, whatever the mood: an outpost (a beehive) settled 9 to 14 cells beyond the edge, one per new receiver (max 2) */
    for (let j = 0; j < Math.min(2, newHolders); j++) { const d = dirAt(base + (j ? -0.9 : 0.9)); plan.push(['colony', P.beehive, out(d, 9 + j * 5)]); }
    /* a fort where holders arrive: a pentadecathlon across the heading, 8 cells beyond the edge, laid whole or not at all */
    if (newHolders >= 1 && p.mood !== 'DORMANT') { const across = Math.abs(dir0[0]) >= Math.abs(dir0[1]) ? P.penta.map(([x, y]) => [y, x]) : P.penta; plan.push(['fort', across, out0(dir0, 8)]); }
    for (let [g, pts, at] of plan) {
      if (!canUse(p, g) || (GESTURES[g].grows && world.capped)) continue;
      if (homing && g !== 'convert') { const d = Math.hypot(at[0], at[1]); /* a convert's point is the CONTACT with a rival, not a laying point: never moved */ if (d > ZR * 0.9) at = [Math.round(at[0] * ZR * 0.9 / d), Math.round(at[1] * ZR * 0.9 / d)]; } /* v10: never laid beyond 90 % of the ring */
      /* a brain never builds onto its OWN living structure: its gestures start at the territory's edge, and a gun is territory, so a
       *   scout or a glider laid next to the gun broke it within minutes (test V1, 2026-11-17) */
      if (pts && g !== 'gun' && g !== 'fort' && (world.structs || []).length) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        x0 += at[0] - 2; x1 += at[0] + 2; y0 += at[1] - 2; y1 += at[1] + 2;
        if (world.structs.some((t) => t.i === i && x0 <= t.x1 && x1 >= t.x0 && y0 <= t.y1 && y1 >= t.y0)) continue; }
      if (g === 'convert') { if (!convertPatch(world, at, i)) continue; }
      else if (!(g === 'gun' || g === 'fort' ? placeWhole : place)(world.cells, pts, at, i)) continue;
      if (g === 'gun' || g === 'fort') { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        world.structs.push({ i, g, x0: at[0] + x0 - 2, y0: at[1] + y0 - 2, x1: at[0] + x1 + 2, y1: at[1] + y1 + 2 }); }
      p.tank[g] -= 1; p.counts[g]++; p.last = { g, block: world.chainBlock, at };
      if (g === 'gun') event(world, { type: 'machine', i, at });
      world.log.push({ block: world.chainBlock, i, g, buys, sells, holders: newHolders, mood: p.mood, at }); world.logCount++; /* the log keeps 400; the count never stops */
      if (world.log.length > 400) world.log.splice(0, world.log.length - 400);
    }
  }
  holdCrown(world);
}

/* ── LIVE: the same engine, fed while the chain moves ── */
/** add facts read from the chain, up to chain block `upTo` (inclusive). The world never steps past what was read. A fact with
 *  `join` is a new player entering at that block. Facts must come in block order and never below what was already appended. */
export function appendFacts(world, faits, upTo) {
  if (!Number.isSafeInteger(upTo) || upTo < world.data.a) throw new Error('appendFacts: upTo must not go back (' + upTo + ' < ' + world.data.a + ')');
  for (const f of faits) {
    if (f.bloc <= world.data.a || f.bloc > upTo) throw new Error('appendFacts: fact at block ' + f.bloc + ' outside (' + world.data.a + ', ' + upTo + ']');
    if (f.join) { if (!world.joins.has(f.bloc)) world.joins.set(f.bloc, []); world.joins.get(f.bloc).push({ ...f.join, _tx: f.tx || null, _payer: f.payer || null }); continue; }
    if (f.revive) { if (!world.joins.has(f.bloc)) world.joins.set(f.bloc, []); world.joins.get(f.bloc).push({ ...f.revive, revive: true, _tx: f.tx || null, _payer: f.payer || null }); continue; }
    const k = beatOf(f.bloc, world.data.de); if (!world.perBeat.has(k)) world.perBeat.set(k, []); world.perBeat.get(k).push(f);
  }
  world.data.a = upTo; world.beats = Math.ceil((upTo - world.data.de + 1) / BEAT_BLOCKS);
  return world;
}
/** a new player drops into the game: a place drawn from keccak(address + the block it enters), anywhere on the map out to its
 *  current edge (not the centre: nobody chooses, and nobody is handed the middle), its starting soup written on EMPTY cells only */
export function joinPlayer(world, b0) {
  const { _tx = null, _payer = null, ...b } = b0; const paid = _tx ? { tx: _tx, payer: _payer } : {};
  const adr0 = String(b.adr).toLowerCase(), h = seedBits(adr0, 'join:' + world.chainBlock);
  let R = SPACING; for (const x of world.blocks) R = Math.max(R, Math.hypot(x.home[0], x.home[1]));
  const ang = parseInt(h.slice(2, 10), 16) / 2 ** 32 * 2 * Math.PI, rad = (0.35 + 0.65 * Math.sqrt(parseInt(h.slice(10, 18), 16) / 2 ** 32)) * (R + SPACING / 2);
  const spot = intoZone(world, [Math.round(Math.cos(ang) * rad), Math.round(Math.sin(ang) * rad)]);
  const s = seedBits(adr0, 'soup') + seedBits(adr0, 'soup2').slice(2);
  /* A BLOCK ALREADY IN THE SEASON is not a second player: its entry REINFORCES it — a fresh soup of its own cells at a new drawn spot
   *   (empty cells only), announced in the feed. One address = one colour, whatever the number of entries. */
  const ex = world.blocks.findIndex((x) => x.adr === adr0);
  if (ex >= 0) {
    for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) if (parseInt(s[2 + ((y * 6 + x) % 128)], 16) < 6) for (const X of [spot[0] - 6 + x, spot[0] + 5 - x]) { const k = key(X, spot[1] - 6 + y); if (!world.cells.has(k)) world.cells.set(k, ex); }
    event(world, { type: 'reinforce', i: ex, at: spot, ...paid });
    return ex;
  }
  const i = world.blocks.length;
  const nb = { ...b, adr: adr0, i, joinedAt: world.chainBlock, home: spot };
  world.blocks.push(nb); world.players.push(newPlayer(nb));
  for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) if (parseInt(s[2 + ((y * 6 + x) % 128)], 16) < 6) for (const X of [nb.home[0] - 6 + x, nb.home[0] + 5 - x]) { const k = key(X, nb.home[1] - 6 + y); if (!world.cells.has(k)) world.cells.set(k, i); }
  event(world, { type: 'join', i, ...paid });
  return i;
}

/** REVIVE (Phil 2026-11-16: "$1 de TBLOCK pour donner une nouvelle impulsion aux cellules qui stagnent"): a paid fact. The block gets a fresh
 *  soup of its own cells at a spot drawn from keccak(address + block) within 24 cells of its colony's centre (its home if it has no cell),
 *  empty cells only, and every gesture tank refilled. A block not in the game is let in (as a join). */
export function revivePlayer(world, b0) {
  const { _tx = null, _payer = null, ...b } = b0; const paid = _tx ? { tx: _tx, payer: _payer } : {};
  const adr0 = String(b.adr).toLowerCase(), i = world.blocks.findIndex((x) => x.adr === adr0);
  if (i < 0) { const { revive, ...jb } = b; return joinPlayer(world, { ...jb, _tx, _payer }); }
  let sx = 0, sy = 0, sn = 0; for (const [k, o] of world.cells) if (o === i) { sx += kx(k); sy += ky(k); sn++; }
  const c = sn ? [Math.round(sx / sn), Math.round(sy / sn)] : world.blocks[i].home, h = seedBits(adr0, 'revive:' + world.chainBlock);
  const spot = intoZone(world, [c[0] + (parseInt(h.slice(2, 6), 16) % 49) - 24, c[1] + (parseInt(h.slice(6, 10), 16) % 49) - 24]);
  const s = seedBits(adr0, 'soup:revive:' + world.chainBlock) + seedBits(adr0, 'soup2:revive:' + world.chainBlock).slice(2);
  for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) if (parseInt(s[2 + ((y * 6 + x) % 128)], 16) < 6) for (const X of [spot[0] - 6 + x, spot[0] + 5 - x]) { const k = key(X, spot[1] - 6 + y); if (!world.cells.has(k)) world.cells.set(k, i); }
  const p = world.players[i]; for (const g of Object.keys(GESTURES)) p.tank[g] = tankOf(g);
  event(world, { type: 'revive', i, at: spot, ...paid });
  return i;
}

function rain(world) {
  const h = seedBits('rain', String(world.chainBlock));
  for (let j = 0; j < 3; j++) { const x = (parseInt(h.slice(2 + j * 8, 6 + j * 8), 16) % 61) - 30, y = (parseInt(h.slice(6 + j * 8, 10 + j * 8), 16) % 61) - 30; place(world.cells, P.rpent, [x, y], -1); }
  event(world, { type: 'rain', i: -1 });
}
function wear(world) {
  const S = world.structs || [];
  world.structs = S.filter((t) => { let n = 0; for (let x = t.x0; x <= t.x1 && n < STRUCT_ALIVE[t.g]; x++) for (let y = t.y0; y <= t.y1; y++) if (world.cells.get(key(x, y)) === t.i) n++; return n >= STRUCT_ALIVE[t.g]; });
  const spared = (k, o) => { const x = kx(k), y = ky(k); return world.structs.some((t) => t.i === o && x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1); };
  if (world.wearRef) { let n = 0; for (const [k, o] of world.wearRef) if (world.cells.get(k) === o && mix(k, world.gen) % (o === world.crown ? crownDiv(world) : WEAR_DIV) === 0 && !(o >= 0 && spared(k, o))) { world.cells.delete(k); n++; } world.wornLast = n; }
  world.wearRef = new Map(world.cells);
}
export function catchUp(world) {
  const n = new Array(world.blocks.length).fill(0); for (const o of world.cells.values()) if (o >= 0) n[o]++;
  const order = [...n.keys()].sort((a, b) => n[a] - n[b] || a - b).slice(0, 5);
  for (const i of order) { revivePlayer(world, { adr: world.blocks[i].adr }); event(world, { type: 'bonus', i }); }
}

/** advance one generation (= one Base block); brains beat at the start of each beat */
export function stepWorld(world) {
  if (world.stopped || world.chainBlock > world.data.a) return world;
  const J = world.joins.get(world.chainBlock); if (J) { for (const b of [...J].sort((p, q) => (p.adr < q.adr ? -1 : p.adr > q.adr ? 1 : (p.revive ? 1 : 0) - (q.revive ? 1 : 0)))) (b.revive ? revivePlayer : joinPlayer)(world, b); world.joins.delete(world.chainBlock); }
  if ((world.chainBlock - world.data.de) % BEAT_BLOCKS === 0) beat(world);
  if (world.gen > 0 && world.gen % RAIN_EVERY === 0) rain(world);
  if (world.gen > 0 && world.gen % WEAR_EVERY === 0) wear(world);
  if (world.gen === Math.ceil(ZONE_SEASON * ZONE_START)) zoneBorn(world); /* v12: before closeZone reads it */
  if (world.gen > 0 && world.gen % ZONE_EVERY === 0) closeZone(world);
  if (world.gen === Math.ceil(ZONE_SEASON * ZONE_START)) event(world, { type: 'signal', i: -1 }); /* v11: the zone starts closing, every colony heads for the centre */
  if (world.gen > 0 && world.gen % CATALYST_EVERY === 0) catalyst(world);
  if (world.gen === SEASON_BLOCKS / 2) catchUp(world);
  if (world.cells.size > HARD_CAP) { world.stopped = 'the world grew past ' + HARD_CAP + ' cells'; return world; }
  const { next, births, eaten, lost, pairs, hash } = lifeStep(world.cells, world.allies);
  for (const [o, n] of births) world.players[o].births += n;
  for (const [o, n] of eaten) world.players[o].eaten += n;
  for (const [o, n] of lost) world.players[o].lost += n;
  /* who ate whom since the last beat: read by "revenge" (the eater of most cells is the target) */
  for (const [pk, n] of pairs) { const m = world.players[Math.floor(pk / 4096)].lostBy, e = pk % 4096; m.set(e, (m.get(e) || 0) + n); }
  world.cells = next; world.gen++; world.chainBlock++; world.hash = hash;
  return world;
}

/** the whole state as JSON-safe data (a brain's wiring is NOT sent: it is rebuilt from the address, it never changes) */
export function serializeWorld(w) {
  const cells = new Array(w.cells.size * 2); let j = 0; for (const [k, o] of w.cells) { cells[j++] = k; cells[j++] = o; }
  const perBeat = []; for (const [k, v] of w.perBeat) if (k * BEAT_BLOCKS + w.data.de >= w.chainBlock - BEAT_BLOCKS) perBeat.push([k, v]);
  return { v: 1, de: w.data.de, a: w.data.a, gen: w.gen, chainBlock: w.chainBlock, crown: w.crown, crownAt: w.crownAt || 0, zoneR0: w.zoneR0 || 0, hash: w.hash, capped: w.capped, stopped: w.stopped,
    eventCount: w.eventCount, logCount: w.logCount, events: w.events.slice(-40), log: w.log.slice(-60), cells, perBeat, joins: [...w.joins],
    recv: [...w.recv], allies: [...w.allies], wearRef: w.wearRef ? [...w.wearRef].flat() : null, structs: (w.structs || []).map((t) => ({ ...t })), boss: w.boss,
    blocks: w.blocks, players: w.players.map((p) => { const { c, ...brain } = p.brain; return { ...p, brain, seen: [...p.seen], lostBy: [...p.lostBy] }; }) };
}
export function deserializeWorld(s) {
  if (!s || s.v !== 1) throw new Error('deserializeWorld: unknown state version');
  const cells = new Map(); for (let j = 0; j < s.cells.length; j += 2) cells.set(s.cells[j], s.cells[j + 1]);
  const blocks = s.blocks.map((b) => ({ ...b }));
  const players = s.players.map((p, i) => ({ ...p, brain: { ...p.brain, c: etatInitial(blocks[i].adr).c }, seen: new Set(p.seen), lostBy: new Map(p.lostBy), tank: { ...p.tank }, counts: { ...p.counts }, cum: { ...p.cum } }));
  return { data: { de: s.de, a: s.a, blocks, faits: [] }, blocks, players, cells, gen: s.gen, chainBlock: s.chainBlock, perBeat: new Map(s.perBeat), beats: Math.ceil((s.a - s.de + 1) / BEAT_BLOCKS),
    joins: new Map(s.joins), recv: new Map(s.recv || []), allies: new Map(s.allies || []), structs: (s.structs || []).map((t) => ({ ...t })), boss: s.boss === undefined ? -1 : s.boss,
    wearRef: s.wearRef ? (() => { const m = new Map(); for (let j = 0; j < s.wearRef.length; j += 2) m.set(s.wearRef[j], s.wearRef[j + 1]); return m; })() : null, crown: s.crown, crownAt: s.crownAt || 0, zoneR0: s.zoneR0 || 0, events: s.events.slice(), eventCount: s.eventCount, log: s.log.slice(), logCount: s.logCount, hash: s.hash, capped: s.capped, stopped: s.stopped };
}
/** a live world with no fact yet: the season starts at chain block `de` */
export function createLiveWorld(blocks, de, salt = '', boss = null) { return createWorld({ blocks, faits: [], de, a: de - 1, salt, boss }); }

export function ranking(world) {
  const n = new Array(world.blocks.length).fill(0); let neutral = 0;
  for (const o of world.cells.values()) { if (o >= 0) n[o]++; else neutral++; }
  return { neutral, rows: world.blocks.map((b, i) => ({ i, sym: b.sym, cells: n[i], mood: world.players[i].mood, births: world.players[i].births, eaten: world.players[i].eaten, lost: world.players[i].lost, crowns: world.players[i].crownBeats, counts: world.players[i].counts }))
    .sort((p, q) => q.cells - p.cells || q.crowns - p.crowns || (p.sym < q.sym ? -1 : 1)) };
}

const copyPlayer = (p) => ({ brain: structuredClone(p.brain), cum: { ...p.cum }, prev: p.prev && { ...p.prev }, seen: new Set(p.seen), mood: p.mood, vu: p.vu,
  tank: { ...p.tank }, counts: { ...p.counts }, births: p.births, crownBeats: p.crownBeats, everAlive: p.everAlive, eaten: p.eaten, lost: p.lost, lostBy: new Map(p.lostBy), lastN: p.lastN, last: p.last });
export function snapshot(world) {
  return { gen: world.gen, chainBlock: world.chainBlock, cells: new Map(world.cells), hash: world.hash, capped: world.capped, stopped: world.stopped, logLen: world.log.length, logCount: world.logCount,
    recv: new Map([...world.recv].map(([k, v]) => [k, Array.isArray(v) ? v.slice() : v])), allies: new Map(world.allies), wearRef: world.wearRef ? new Map(world.wearRef) : null, structs: (world.structs || []).map((t) => ({ ...t })),
    blocksLen: world.blocks.length, joins: [...world.joins].map(([k, v]) => [k, v.slice()]), crown: world.crown, crownAt: world.crownAt || 0, zoneR0: world.zoneR0 || 0, eventsLen: world.events.length, eventCount: world.eventCount, players: world.players.map(copyPlayer) };
}
export function restore(world, s) {
  world.gen = s.gen; world.chainBlock = s.chainBlock; world.cells = new Map(s.cells); world.hash = s.hash; world.capped = s.capped; world.stopped = s.stopped;
  world.log.length = Math.min(world.log.length, s.logLen); world.logCount = s.logCount; world.blocks.length = s.blocksLen; world.recv = new Map([...s.recv].map(([k, v]) => [k, Array.isArray(v) ? v.slice() : v])); world.allies = new Map(s.allies); world.wearRef = s.wearRef ? new Map(s.wearRef) : null; world.structs = (s.structs || []).map((t) => ({ ...t })); world.joins = new Map(s.joins.map(([k, v]) => [k, v.slice()])); world.crown = s.crown; world.crownAt = s.crownAt || 0; world.zoneR0 = s.zoneR0 || 0; world.events.length = Math.min(world.events.length, s.eventsLen); world.eventCount = s.eventCount; world.players = s.players.map(copyPlayer);
  return world;
}
