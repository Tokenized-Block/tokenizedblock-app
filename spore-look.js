/* spore-look.js -- 2026-11-30 (Phil, 2nd UX pass on spore.html). What a Spore LOOKS like and where it stands, from what /api/spores
 *   already says (no new read, no number typed in):
 *     lookOf()      its face, from its DNA. Same DNA -> same face, and the face never changes while it trades (the 32 bytes of its DNA
 *                   are used, never a trait that drifts with its results; without the raw DNA, only the genes that do not drift).
 *                   2026-12-01 (Phil: "faces and DNA strips look almost the same"): many more traits, so a Spore is told at a glance:
 *                   body colour on the whole wheel and its shade, eye shape / size / spacing, brows, mouth, cheeks, a mark on its
 *                   side (its strongest taste), a crest on its head, spots on its front. A CHILD wears its parents' looks (the two
 *                   Spores listed as its owners): the eyes of one, the mouth of the other, the side mark of one and the other's on its
 *                   top, the crest of one and the shade of the other, a colour between theirs; its own DNA says which parent gives
 *                   what, and draws its spots (two children of the same parents are not twins). That mix is a DRAWING rule of this page: on chain a child reads its own DNA from a block hash like any Spore.
 *     cubeSvg()     the ONE cube drawing of the page (hero, cards, family tree, the hatch status), with that face.
 *     geneCards() / genesOf() / helixOf() / helix()   its DNA strip: a turning double helix, one rung per gene, each named and read
 *                   on hover / tap; a child's two strands wear its parents' colours.
 *     progress()    the steps of an owned Spore and the one next thing to do (act: start / add / revive / wait / none), each state
 *                   derived from a field the keeper read.
 *     reviveOffer() / reviveFlow()   a STOPPED Spore of the connected wallet: whether Revive is offered, and the checks before it is
 *                   sent (amount, Base, USDC balance), then the plan of spore-setup.js handed to the wallet.
 *     v16FactoryOf() / upgradeOffer() / upgradeFlow()   Upgrade: a v1.5 Spore of the connected wallet (its one owner) moves to the v1.6
 *                   factory with its DNA, offered only when the page knows a v1.6 factory; the chain checks before it is sent.
 *     hatchSteps()  the live steps after pressing Hatch: wallet -> hatched -> DNA -> stock vaults k of n -> ready.
 *     stockTiles()  its stocks one by one: what is in the stock, what is cash in that vault, bought / waiting / stopped, the total.
 *     familyTree()  parents -> child, from `owners` (a child's owners are its two parent Spores).
 *     TOUR_SPORE    the first-visit tour cards (shown by guide-tour.js, the same tour as the app).
 *   Pure parts (tested by test-spore-look-20261201.mjs): dnaBytes, lookOf, geneCards, genesOf, helixOf, progress, reviveOffer,
 *   hatchSteps, stockTiles, families. Nothing here signs; only reviveFlow() reads the chain (one USDC balance, through the wallet
 *   the page gives it) and hands the page's own plan to the page's own sender. */
const SVG_NS = 'http://www.w3.org/2000/svg';
const low = (x) => String(x == null ? '' : x).toLowerCase();
const sv = (tag, cls, attrs) => { const e = document.createElementNS(SVG_NS, tag); if (cls) e.setAttribute('class', cls); for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]); return e; };
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; };
const num = (x, d = 0) => { const n = Number(x); return Number.isFinite(n) ? n : d; };
const r1 = (x) => Math.round(x * 10) / 10;

export const EYES = Object.freeze(['sleepy', 'round', 'tall', 'wide', 'square', 'lidded']);
export const BROWS = Object.freeze(['none', 'flat', 'stern', 'worried', 'arched']);
export const MOUTHS = Object.freeze(['flat', 'smile', 'open', 'wavy', 'grin', 'smirk', 'pout', 'cat']);
export const CHEEKS = Object.freeze(['none', 'blush', 'freckles', 'stripes']);
export const MARKS = Object.freeze(['tech', 'consumer', 'media', 'chips']); /* the four taste genes: the strongest one is the mark */
export const CRESTS = Object.freeze(['none', 'horns', 'crest', 'ears', 'sprout', 'fin']);
export const SPOTS = Object.freeze(['none', 'dots', 'patch', 'stripes']);
/* the 16 genes of a DNA, 2 bytes each, in the order spore.js reads them */
export const GENE_KEYS = Object.freeze(['sellLoss', 'takeProfit', 'drift', 'patience', 'sleepAt', 'wakeAt', 'breedHealth', 'breedEager', 'mateLike', 'weather',
  'tech', 'consumer', 'media', 'chips', 'voiceTone', 'curiosity']);
/* without the raw DNA: the genes of a genome that do not drift with its results */
const STABLE_KEYS = Object.freeze(['patience', 'sleepAt', 'wakeAt', 'breedEager', 'mateLike', 'weather', 'tech', 'consumer', 'media', 'chips', 'voiceTone', 'curiosity']);

const hexDna = (sp) => { const d = low(sp && sp.dna).replace(/^0x/, ''); return /^[0-9a-f]{64}$/.test(d) && !/^0+$/.test(d) ? d : null; };
const c01 = (x) => Math.max(0, Math.min(1, num(x)));
/** a stable gene of a genome as 0..1 (the same scale as its 2 bytes) */
function stableGene(g, key) {
  const t = g.tastes || {};
  if (key === 'patience') return c01(num(g.patienceRounds) / 30);
  if (key === 'sleepAt') return c01((num(g.sleepAtBps, 5000) - 5000) / 2000);
  if (key === 'wakeAt') return c01((num(g.wakeAtBps, 7000) - 7000) / 1500);
  if (key in t) return c01(t[key]);
  return c01(g[key]);
}
/** pure: 32 bytes that never change for this Spore. Its raw DNA when the server gives it; otherwise its stable genes, stretched by a
 *  small hash (so a Spore read without its DNA still has ONE face). null before its DNA is read. */
export function dnaBytes(sp) {
  if (!sp || !sp.revealed) return null;
  const d = hexDna(sp);
  if (d) return Array.from({ length: 32 }, (_, i) => parseInt(d.slice(2 * i, 2 * i + 2), 16));
  const g = sp.genome; if (!g) return null;
  const seed = STABLE_KEYS.map((k) => stableGene(g, k).toFixed(3)).join('|');
  let h = 2166136261; const out = [];
  for (let i = 0; i < 32; i++) { for (const ch of seed + ':' + i) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } out.push((h >>> 13) & 255); }
  return out;
}
/* trait k out of n choices: three bytes of the DNA mixed, so two traits never follow the same byte */
const pick = (b, k, n) => (b[k % 32] * 31 + b[(k * 7 + 3) % 32] * 17 + b[31 - (k % 32)] * 5 + k * 13) % n;

/** the look a Spore draws by itself; null before its DNA is read */
function ownLook(sp) {
  const b = dnaBytes(sp);
  if (!b) return null;
  const g = sp.genome || null;
  const taste = (i) => (g && g.tastes ? num(g.tastes[MARKS[i]]) : (b[20 + 2 * i] * 256 + b[21 + 2 * i]) / 65535);
  let mark = 0; for (let i = 1; i < MARKS.length; i++) if (taste(i) > taste(mark)) mark = i; /* a tie keeps the first */
  return { hue: (b[0] * 256 + b[1] + b[17] * 7) % 360, shade: pick(b, 2, 3), accent: pick(b, 3, 3),
    eyes: pick(b, 4, EYES.length), eyeSize: pick(b, 5, 3), gap: pick(b, 6, 3), brows: pick(b, 7, BROWS.length),
    mouth: pick(b, 8, MOUTHS.length), cheeks: pick(b, 9, CHEEKS.length),
    mark, markV: pick(b, 10, 2), mark2: null, mark2V: 0,
    crest: pick(b, 11, CRESTS.length), spots: pick(b, 12, SPOTS.length), spotAt: pick(b, 13, 4), from: null };
}
/** the Spores of `by` (Map of lower-case address -> spore) listed as owners of sp: its parents, in the order of their DNA (lower first; the
 *  address only when a DNA is not read). 2026-12-04 (Phil: "the kids look a lot alike"): they were ordered by address, and an Upgrade gives a
 *  parent a NEW address but the same DNA: the order flipped, and a child moved with its parents changed face (0x2750 took the other parent's
 *  eyes, mouth, brows, cheeks and crest). The DNA does not move, so the face does not either. */
export function parentsOf(sp, by) {
  if (!sp || !by) return [];
  const key = (p) => (/^0x[0-9a-f]{64}$/.test(low(p.dna)) && !/^0x0{64}$/.test(low(p.dna)) ? '0:' + low(p.dna) : '1:' + low(p.address));
  return [...new Set((sp.owners || []).map(low))].filter((a) => a !== low(sp.address) && by.has(a)).map((a) => by.get(a)).sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0));
}
/* the colour half way between two hues, the short way round the wheel */
const mixHue = (a, b, t = 0.5) => { const d = ((b - a + 540) % 360) - 180; return Math.round(a + d * t + 360) % 360; };
const midHue = (a, b) => mixHue(a, b, 0.5);
/** pure: the face of a Spore. by = every Spore read (to find its parents); a hatched Spore has none and wears its own DNA.
 *  `from` says where each trait of a child comes from (0 = first parent, 1 = second, 'both', 'own'); null for a hatched Spore. */
export function lookOf(sp, by = null, seen = new Set()) {
  const own = ownLook(sp);
  if (!own) return null;
  const me = low(sp.address);
  if (seen.has(me) || seen.size > 8) return own;
  const next = new Set(seen).add(me);
  const ps = parentsOf(sp, by).map((p) => lookOf(p, by, next)).filter(Boolean);
  if (ps.length >= 2) {
    /* BOTH parents always show: the eyes of one and the mouth of the other, the side mark of one and the other's on its top, the crest
     *   of one and the shade of the other, a colour between theirs. WHICH parent gives what (and the brows, the cheeks, how far its
     *   colour leans) is read from the child's own DNA, so two children of the same parents are not twins. Its spots, the size of its
     *   eyes and its accent are its own. */
    const b = dnaBytes(sp), bit = (k) => pick(b, k, 2);
    const e = bit(14), m = bit(15), c = bit(16), w = bit(17), k = bit(18), lean = [1 / 3, 1 / 2, 2 / 3][pick(b, 19, 3)];
    /* 2026-12-04: a mutation. Two parents give few choices (the brows, cheeks and marks they share always pass), so the brows, the cheeks
     *   and the crest are each, one time in three, the child's OWN (from its DNA): brothers and sisters differ more. The eyes of one parent,
     *   the mouth of the other and the marks of both always show. */
    const mut = (i) => pick(b, 29 + i, 3) === 0, mb = mut(0), mk = mut(1), mc = mut(2);
    return { ...own, hue: mixHue(ps[0].hue, ps[1].hue, lean), shade: ps[1 - c].shade,
      eyes: ps[e].eyes, gap: ps[e].gap, mouth: ps[1 - e].mouth, brows: mb ? own.brows : ps[w].brows, cheeks: mk ? own.cheeks : ps[k].cheeks,
      mark: ps[m].mark, markV: ps[m].markV, mark2: ps[1 - m].mark, mark2V: ps[1 - m].markV, crest: mc ? own.crest : ps[c].crest,
      from: { eyes: e, mouth: 1 - e, brows: mb ? 'own' : w, cheeks: mk ? 'own' : k, mark: m, mark2: 1 - m, crest: mc ? 'own' : c, shade: 1 - c, hue: 'both', spots: 'own', eyeSize: 'own', accent: 'own' } };
  }
  if (ps.length === 1) return { ...own, eyes: ps[0].eyes, eyeSize: ps[0].eyeSize, gap: ps[0].gap, brows: ps[0].brows, mark: ps[0].mark, markV: ps[0].markV, mark2: own.mark, mark2V: own.markV,
    hue: midHue(ps[0].hue, own.hue), from: { eyes: 0, brows: 0, mark: 0, mark2: 'own', hue: 'both', mouth: 'own', cheeks: 'own', crest: 'own', shade: 'own', spots: 'own' } };
  return own;
}

/* the cube: viewBox 0 0 100 100, front face 70 x 70 at (4,26), top and right side receding by 22. Front centre x = 39: eyes at 39 -/+ gap,
 *   y = 50; the mouth at y = 72; the "?" of an egg under the eyes. side() / top() place a shape ON the slanted faces. */
const side = (x1, y1, x2, y2) => [[x1, y1 - (x1 - 74)], [x2, y1 - (x2 - 74)], [x2, y2 - (x2 - 74)], [x1, y2 - (x1 - 74)]].map((p) => p.join(',')).join(' ');
const top = (u1, v1, u2, v2) => [[4 + u1 + v1, 26 - v1], [4 + u2 + v1, 26 - v1], [4 + u2 + v2, 26 - v2], [4 + u1 + v2, 26 - v2]].map((p) => p.join(',')).join(' ');
const EYE_SIZE = [0.82, 1, 1.18], EYE_GAP = [10.5, 12, 14];
/* how far an eye of this kind rises above y = 50 (where its brow sits) */
const eyeTop = (kind, s) => (kind === 0 ? 2.3 * s : kind === 1 ? 5.5 * s : kind === 2 ? 6.9 * s : kind === 3 ? 7 * s : kind === 4 ? 5 * s : 1.5);
function eye(x, kind, s = 1) {
  const g = sv('g', 'eye');
  const shape = kind === 0 ? sv('ellipse', 'p', { cx: x, cy: 51, rx: r1(6 * s), ry: r1(3.3 * s) })
    : kind === 2 ? sv('ellipse', 'p', { cx: x, cy: 50, rx: r1(4.3 * s), ry: r1(6.9 * s) })
      : kind === 4 ? sv('rect', 'p', { x: r1(x - 5 * s), y: r1(50 - 5 * s), width: r1(10 * s), height: r1(10 * s), rx: 2 })
        : kind === 5 ? sv('path', 'p', { d: 'M' + r1(x - 6.4 * s) + ',48.5 A' + r1(6.4 * s) + ',' + r1(6.4 * s) + ' 0 0 0 ' + r1(x + 6.4 * s) + ',48.5 Z' })
          : sv('circle', 'p', { cx: x, cy: 50, r: r1((kind === 3 ? 7 : 5.5) * s) });
  g.append(shape, sv('circle', 'h', { cx: r1(x + (kind === 3 ? 2.3 : 1.7) * s), cy: kind === 0 ? 50.2 : kind === 5 ? 50.6 : r1(50 - (kind === 3 ? 2.4 : 1.8) * s), r: r1((kind === 3 ? 2.3 : kind === 0 ? 1.2 : 1.7) * s) }));
  return g;
}
/* one brow above the eye at x; dir = -1 for the left eye, +1 for the right (stern / worried are mirrored) */
function brow(x, kind, y, dir) {
  if (kind === 1) return sv('path', 'b', { d: 'M' + (x - 5) + ',' + y + ' L' + (x + 5) + ',' + y });
  if (kind === 2) return sv('path', 'b', { d: 'M' + (x - 5 * dir) + ',' + r1(y + 1.6) + ' L' + (x + 5 * dir) + ',' + r1(y - 1.8) });
  if (kind === 3) return sv('path', 'b', { d: 'M' + (x - 5 * dir) + ',' + r1(y - 1.8) + ' L' + (x + 5 * dir) + ',' + r1(y + 1.6) });
  return sv('path', 'b', { d: 'M' + (x - 5) + ',' + r1(y + 1) + ' Q' + x + ',' + r1(y - 3.6) + ' ' + (x + 5) + ',' + r1(y + 1) });
}
function mouth(kind) {
  if (kind === 0) return [sv('path', 'm', { d: 'M33,72 L45,72' })];
  if (kind === 1) return [sv('path', 'm', { d: 'M31.5,69.5 Q39,77.5 46.5,69.5' })];
  if (kind === 2) return [sv('ellipse', 'm o', { cx: 39, cy: 72, rx: 3.6, ry: 4.3 })];
  if (kind === 3) return [sv('path', 'm', { d: 'M30,72.5 L34.5,69.5 L39,72.5 L43.5,69.5 L48,72.5' })];
  if (kind === 4) return [sv('path', 'm o', { d: 'M29.5,68.5 L48.5,68.5 Q39,82 29.5,68.5 Z' }), sv('rect', 'tooth', { x: 36.6, y: 68.5, width: 4.8, height: 3.4 })];
  if (kind === 5) return [sv('path', 'm', { d: 'M32,72.5 Q41,74 46.5,67.5' })];
  if (kind === 6) return [sv('path', 'm', { d: 'M34,74.5 Q39,69 44,74.5' })];
  return [sv('path', 'm', { d: 'M30.5,69.5 Q34.8,75.5 39,70.5 Q43.2,75.5 47.5,69.5' })];
}
function cheeks(kind, gap) {
  const g = sv('g', 'ck');
  for (const d of [-1, 1]) {
    const x = 39 + d * (gap + 8.5);
    if (kind === 1) g.append(sv('ellipse', null, { cx: x, cy: 62, rx: 4, ry: 2.3 }));
    else if (kind === 2) for (const [dx, dy] of [[-2.4, -1], [0, 1.4], [2.4, -1]]) g.append(sv('circle', null, { cx: r1(x + dx), cy: 62 + dy, r: 1 }));
    else for (const dx of [-1.6, 1.6]) g.append(sv('path', 'ln', { d: 'M' + r1(x + dx - 1) + ',64.4 L' + r1(x + dx + 1) + ',59.6' }));
  }
  return g;
}
function markSide(kind, v) {
  const g = sv('g', 'k' + (v ? ' ka' : ''));
  if (kind === 0) for (const y of [46, 60, 74]) g.append(sv('polygon', null, { points: side(82, y, 88, y + 6) }));           /* tech: three lights */
  else if (kind === 1) for (const y of [44, 62]) g.append(sv('polygon', null, { points: side(74, y, 96, y + 7) }));          /* consumer: two bands */
  else if (kind === 2) g.append(sv('polygon', 'ring', { points: side(79, 50, 91, 76) }));                                     /* media: a screen */
  else for (const [x, y] of [[78, 48], [86, 48], [78, 62], [86, 62]]) g.append(sv('polygon', null, { points: side(x, y, x + 6, y + 10) })); /* chips: a 2 x 2 grid */
  return g;
}
function markTop(kind, v) {
  const g = sv('g', 'k kt' + (v ? ' ka' : ''));
  if (kind === 0) for (const u of [18, 32, 46]) g.append(sv('polygon', null, { points: top(u, 8, u + 6, 14) }));
  else if (kind === 1) for (const u of [16, 40]) g.append(sv('polygon', null, { points: top(u, 0, u + 8, 22) }));
  else if (kind === 2) g.append(sv('polygon', 'ring', { points: top(22, 5, 48, 17) }));
  else for (const [u, v2] of [[22, 4], [36, 4], [22, 13], [36, 13]]) g.append(sv('polygon', null, { points: top(u, v2, u + 10, v2 + 5) }));
  return g;
}
/* what it wears on its head, standing on the top face (its middle line is y = 15) */
function crest(kind) {
  const g = sv('g', 'cr');
  if (kind === 1) g.append(sv('polygon', null, { points: '27,16 37,16 29,-1' }), sv('polygon', null, { points: '63,16 73,16 74,-1' }));
  else if (kind === 2) for (const [x, y] of [[36, 4], [47, -1], [58, 4]]) g.append(sv('polygon', null, { points: (x - 5) + ',16 ' + (x + 6) + ',16 ' + (x + 3) + ',' + y }));
  else if (kind === 3) g.append(sv('rect', 'ear', { x: 25, y: 3, width: 11, height: 14, rx: 3 }), sv('rect', 'ear', { x: 62, y: 3, width: 11, height: 14, rx: 3 }));
  else if (kind === 4) g.append(sv('path', 'stem', { d: 'M50,16 Q49,9 51,3' }), sv('path', 'leaf', { d: 'M51,4 Q59,-3 64,3 Q57,8 51,4 Z' }), sv('path', 'leaf', { d: 'M50,8 Q42,3 38,8 Q44,13 50,8 Z' }));
  else g.append(sv('polygon', 'fin', { points: '38,16 64,16 61,-2' }));
  return g;
}
/* spots on its front face, in one corner (clear of the eyes and the mouth) */
const SPOT_AT = [[12, 34], [66, 34], [12, 88], [66, 88]];
function spots(kind, at) {
  const g = sv('g', 'sp'), [x, y] = SPOT_AT[at] || SPOT_AT[0], ix = x < 39 ? 1 : -1, iy = y < 61 ? 1 : -1;
  if (kind === 1) g.append(sv('circle', null, { cx: x, cy: y, r: 3.2 }), sv('circle', null, { cx: x + 7.5 * ix, cy: y - 1.5 * iy, r: 2 }), sv('circle', null, { cx: x + 2 * ix, cy: y + 6.5 * iy, r: 1.6 }));
  else if (kind === 2) g.append(sv('rect', null, { x: x - 5.5, y: y - 5.5, width: 12, height: 12, rx: 3.5 }));
  else for (const k of [0, 1, 2]) g.append(sv('path', 'ln', { d: 'M' + (x - 5) + ',' + (y - 4 + 4 * k) + ' L' + (x + 7 - 3 * k) + ',' + (y - 4 + 4 * k) }));
  return g;
}
/** the cube, with the face of `look` (null: the plain face, two round eyes: an egg, or a Spore whose DNA is not read) */
export function cubeSvg(look = null) {
  const s = sv('svg', 'cube', { viewBox: '0 0 100 100', focusable: 'false' });
  const q = sv('text', 'q', { x: 39, y: 88, 'text-anchor': 'middle' }); q.textContent = '?';
  s.append(sv('polygon', 't', { points: '4,26 26,4 96,4 74,26' }), sv('polygon', 'r', { points: '74,26 96,4 96,74 74,96' }), sv('rect', 'f', { x: 4, y: 26, width: 70, height: 70 }));
  if (!look) { s.append(eye(27, 1), eye(51, 1)); }
  else {
    const sz = EYE_SIZE[look.eyeSize] || 1, gap = EYE_GAP[look.gap] || 12;
    s.append(markSide(look.mark, look.markV));
    if (look.mark2 != null) s.append(markTop(look.mark2, look.mark2V));
    if (look.crest) s.append(crest(look.crest));
    if (look.spots) s.append(spots(look.spots, look.spotAt));
    if (look.cheeks) s.append(cheeks(look.cheeks, gap));
    s.append(eye(39 - gap, look.eyes, sz), eye(39 + gap, look.eyes, sz));
    if (look.brows) { const y = r1(50 - eyeTop(look.eyes, sz) - 3); const bw = sv('g', 'bw'); bw.append(brow(39 - gap, look.brows, y, -1), brow(39 + gap, look.brows, y, 1)); s.append(bw); }
    s.append(...mouth(look.mouth));
  }
  s.append(q,
    sv('polygon', 'crack', { points: '38.6,26 42.2,26 36.6,38.6 45.3,49.8 34.1,62.4 43.6,75 36.9,86.2 39,96 35.5,86.2 41.4,75 31.6,62.4 42.5,49.8 33.4,38.6' }),
    sv('polygon', 'fl', { points: '4,26 26,4 96,4 96,74 74,96 4,96' }));
  return s;
}
/* three shades of one hue: [top, front, side] as [saturation, lightness] */
const SHADES = [[[100, 68], [76, 50], [88, 37]], [[88, 58], [70, 41], [80, 29]], [[86, 78], [62, 61], [58, 46]]];
const ACCENT = [150, 180, 60];
/** pure: the colours of a look: its three faces and its accent (cheeks, some marks, the fin) */
export function coloursOf(look) {
  const h = look.hue, s = SHADES[look.shade] || SHADES[0], c = (i) => 'hsl(' + h + ' ' + s[i][0] + '% ' + s[i][1] + '%)';
  return { top: c(0), front: c(1), side: c(2), accent: 'hsl(' + ((h + (ACCENT[look.accent] || 150)) % 360) + ' 92% 70%)' };
}
/** fills a .spore box: halo, ground shadow, the cube; a look sets its colours (the same hue on the three faces, its accent) */
export function paintCube(box, look = null) {
  box.replaceChildren(el('span', null, 'g'), el('span', null, 'sh'), cubeSvg(look));
  if (look) { const c = coloursOf(look); box.style.setProperty('--top', c.top); box.style.setProperty('--front', c.front); box.style.setProperty('--side', c.side); box.style.setProperty('--acc2', c.accent); }
  return box;
}

/* each gene in words: its name, and what it means for THIS Spore (from its genome when the keeper read it) */
const lvl = (v) => Math.round(v * 100) + ' / 100';
const GENE_TEXT = Object.freeze({
  sellLoss: ['Sell loss', (g) => 'sells a falling stock at −' + g.sellLossPct + ' %'],
  takeProfit: ['Take profit', (g) => 'takes its gain at +' + g.takeProfitPct + ' %'],
  drift: ['Rebalance', (g) => 'rebalances past ' + g.driftBps / 100 + ' %'],
  patience: ['Patience', (g) => (g.awake ? 'rests ' + g.awake.restH + ' h after selling a stock' : 'after a sleep, rests ' + g.patienceRounds + ' rounds before waking')],
  sleepAt: ['Sleep', (g) => 'falls asleep under ' + g.sleepAtBps / 100 + ' % of its start'],
  wakeAt: ['Wake', (g) => 'wakes back at ' + g.wakeAtBps / 100 + ' %'],
  breedHealth: ['Family health', (g) => 'may have a child once at ' + g.breedHealthBps / 100 + ' %'],
  breedEager: ['Family wish', (g) => (g.awake ? 'wants a child on ' + g.awake.wishPct + ' % of the days' : lvl(g.breedEager))],
  mateLike: ['Partner', (g) => (g.mateLike >= 0.5 ? 'likes similar partners' : 'likes different partners')],
  weather: ['Market mood', (g) => (g.weather >= 0.5 ? 'follows the mood' : 'goes against the mood') + (g.awake ? ', acts from a ' + g.awake.trendBp / 100 + ' % move' : '')],
  tech: ['Taste for tech', null], consumer: ['Taste for consumer', null], media: ['Taste for media', null], chips: ['Taste for chips', null],
  voiceTone: ['Voice', null], curiosity: ['Curiosity', (g) => (g.awake ? 'pays for news and the calendar' + (g.awake.ratings ? ', ratings' : '') + (g.awake.results ? ', results' : '') : lvl(g.curiosity))],
});
/** pure: its genes, named: [{ key, label, value 0..1, text }]. The raw DNA when the server gives it (32 bytes hex: 16 genes of 2 bytes,
 *  as spore.js reads them); otherwise the genes of its genome that do not drift with its results. [] before its DNA is read. */
export function geneCards(sp) {
  if (!sp || !sp.revealed) return [];
  const d = hexDna(sp), g = sp.genome || null;
  if (!d && !g) return [];
  const keys = d ? GENE_KEYS : STABLE_KEYS;
  return keys.map((key, i) => {
    const value = d ? parseInt(d.slice(4 * i, 4 * i + 4), 16) / 65535 : stableGene(g, key);
    const [label, say] = GENE_TEXT[key];
    let text = lvl(value);
    if (g && say) { try { const s = say(g); if (!/undefined|NaN/.test(s)) text = s; } catch (_) { /* keeps the level */ } }
    return { key, label, value, text };
  });
}
/** pure: its genes as numbers 0..1 (see geneCards) */
export function genesOf(sp) { return geneCards(sp).map((c) => c.value); }
/** pure: a short name for its DNA, copied from its two ends ("3fa2…9c1b"); null without the raw DNA */
export function dnaTag(sp) { const d = sp && sp.revealed ? hexDna(sp) : null; return d ? d.slice(0, 4) + '…' + d.slice(-4) : null; }
/* its DNA strip (2026-12-01, Phil: "16 bars do not look like DNA"): a DOUBLE HELIX. Two backbone strands (two sine waves in opposite
 *   phase), one rung per gene between them. viewBox HELIX.W x HELIX.H; a rung at x stands at the angle theta = k x + phase, and its length
 *   is the gap between the two strands there: 2 AMP cos(theta). It turns: the strands slide by one wave length per period while each rung
 *   follows cos(theta + 2 pi t / period) (CSS, spore.html .helix; nothing is computed per frame). */
export const HELIX = Object.freeze({ W: 320, H: 64, CY: 32, AMP: 21, PAD: 15, GAP: 0.5 });
const GENE_GAPS = Object.freeze(['patience', 'breedHealth', 'tech', 'voiceTone']); /* trade | life | family | tastes | voice */
const r3 = (x) => Math.round(x * 1000) / 1000;
const strandCol = (hue) => 'hsl(' + hue + ' 88% 66%)';
/** pure: the double helix of a Spore, from its DNA alone (the same DNA gives the same helix; its results never change it).
 *  { turns, phase, period (s), lambda (one wave length, in viewBox units), strands: [colour, colour], from, rungs }.
 *  turns / phase / period come from three bytes of its DNA; a rung = one gene: { key, label, text, value, x, theta, cos, hue, width,
 *  gap (opens a family of genes), near }. A hatched Spore: one strand in its own colour, the other in its accent. A CHILD whose parents
 *  are read (by = every Spore read): strand 0 wears the colour of its first parent, strand 1 of its second (from = their addresses), and
 *  near = which parent's gene is the closest to its own (0 | 1, null on a tie): a resemblance drawn by this page; on chain a child reads
 *  its own DNA from a block hash. null before its DNA is read. */
export function helixOf(sp, by = null) {
  const cards = geneCards(sp), b = dnaBytes(sp);
  if (!cards.length || !b) return null;
  const turns = 1.5 + (b[5] % 5) * 0.25, phase = r3((b[9] / 256) * 2 * Math.PI), period = 6 + (b[21] % 5);
  const k = (2 * Math.PI * turns) / HELIX.W;
  const gaps = cards.filter((c, i) => i > 0 && GENE_GAPS.includes(c.key)).length;
  const unit = (HELIX.W - 2 * HELIX.PAD) / Math.max(1, cards.length - 1 + gaps * HELIX.GAP);
  const look = lookOf(sp, by), ps = parentsOf(sp, by).filter((p) => lookOf(p, by));
  const strands = ps.length >= 2 ? [strandCol(lookOf(ps[0], by).hue), strandCol(lookOf(ps[1], by).hue)]
    : ps.length === 1 ? [strandCol(lookOf(ps[0], by).hue), strandCol(look.hue)]
      : [strandCol(look.hue), coloursOf(look).accent];
  const theirs = ps.length >= 2 ? ps.slice(0, 2).map((p) => new Map(geneCards(p).map((c) => [c.key, c.value]))) : null;
  let u = 0;
  const rungs = cards.map((c, i) => {
    const gap = i > 0 && GENE_GAPS.includes(c.key);
    if (i > 0) u += 1 + (gap ? HELIX.GAP : 0);
    const x = r3(HELIX.PAD + u * unit), theta = r3(k * x + phase);
    let near = null;
    if (theirs && theirs[0].has(c.key) && theirs[1].has(c.key)) { const d0 = Math.abs(theirs[0].get(c.key) - c.value), d1 = Math.abs(theirs[1].get(c.key) - c.value); near = d0 < d1 ? 0 : d1 < d0 ? 1 : null; }
    return { key: c.key, label: c.label, text: c.text, value: c.value, x, theta, cos: r3(Math.cos(theta)), hue: Math.round(10 + c.value * 300), width: r3(2 + c.value * 4), gap, near };
  });
  return { turns, phase, period, lambda: r3(HELIX.W / turns), strands, from: ps.length >= 2 ? ps.slice(0, 2).map((p) => low(p.address)) : null, rungs };
}
/** pure: the path of one backbone strand (0 or 1: opposite phases), drawn one wave length past its end so that it can slide */
export function strandPath(h, which) {
  const k = (2 * Math.PI * h.turns) / HELIX.W, sign = which ? 1 : -1, pts = [];
  for (let x = -4; x <= HELIX.W + h.lambda + 4; x += 4) pts.push(r1(x) + ',' + r1(HELIX.CY + sign * HELIX.AMP * Math.cos(k * x + h.phase)));
  return 'M' + pts.join(' L');
}
/* strips out of the window do not turn (one observer for all of them); a hidden tab stops CSS animations by itself */
const seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver((es) => { for (const e of es) e.target.classList.toggle('off', !e.isIntersecting); }) : null;
/** its DNA strip: the double helix of helixOf(), turning. Hover, focus or tap a rung and the line under the strip names the gene and
 *  what it means. opts.by = every Spore read (a child wears its parents' colours), opts.name(sp) = a parent's short name. null before
 *  its DNA is read */
export function helix(sp, opts = {}) {
  const h = helixOf(sp, opts.by || null);
  if (!h) return null;
  const box = el('div', null, 'dnaBox');
  const s = sv('svg', 'helix', { viewBox: '0 0 ' + HELIX.W + ' ' + HELIX.H, role: 'list', 'aria-label': 'Its DNA, gene by gene', focusable: 'false' });
  /* every strip reads the same clock: a card rebuilt by a refresh keeps turning from where it was */
  const T = h.period, now = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000;
  s.style.setProperty('--T', String(T)); s.style.setProperty('--lam', String(h.lambda)); s.style.setProperty('--t0', (now % T).toFixed(3));
  const tag = dnaTag(sp), kin = h.from && opts.by ? h.from.map((a) => opts.by.get(a)).filter(Boolean) : [];
  const nameOf = (p) => (opts.name ? opts.name(p) : 'parent');
  const rest = 'Its DNA' + (tag ? ' ' + tag : '') + ' · ' + h.rungs.length + ' genes · tap one';
  const cap = el('p', rest, 'dnaCap');
  let on = null;
  const rungs = sv('g', 'hxRungs');
  const half = (HELIX.W - 2 * HELIX.PAD) / (h.rungs.length + 1) / 2;
  for (const r of h.rungs) {
    const g = sv('g', 'hxR' + (r.gap ? ' gap' : ''), { transform: 'translate(' + r.x + ' ' + HELIX.CY + ')', role: 'listitem', tabindex: '0', 'aria-label': r.label + ': ' + r.text });
    const tip = sv('title'); tip.textContent = r.label + ': ' + r.text;
    const turn = sv('g', 'hxT');
    turn.style.setProperty('--c', String(r.cos)); turn.style.setProperty('--d', ((now + (r.theta / (2 * Math.PI)) * T) % T).toFixed(3));
    const col = 'hsl(' + r.hue + ' 90% 62%)';
    turn.append(sv('line', null, { x1: 0, y1: -HELIX.AMP, x2: 0, y2: HELIX.AMP, stroke: col, 'stroke-width': r.width, 'stroke-linecap': 'round' }));
    /* its two bases; on a child, the big one sits on the strand of the parent this gene is the closest to, in that parent's colour */
    for (const end of [0, 1]) turn.append(sv('circle', r.near === end ? 'kin' : null, { cx: 0, cy: end ? HELIX.AMP : -HELIX.AMP, r: r.near === end ? 3.6 : r.near == null ? r1(1.6 + r.value * 1.4) : 1.6, fill: r.near === end ? h.strands[end] : col }));
    g.append(tip, sv('rect', 'hit', { x: r1(-half), y: -HELIX.CY, width: r1(2 * half), height: HELIX.H, rx: 4 }), turn);
    const show = () => { if (on) on.classList.remove('on'); on = g; g.classList.add('on'); cap.textContent = ''; cap.append(el('b', r.label), ' · ' + r.text + (r.near != null && kin[r.near] ? ' · closest to parent ' + nameOf(kin[r.near]) : '')); };
    g.addEventListener('pointerenter', show); g.addEventListener('focus', show); g.addEventListener('click', show);
    rungs.append(g);
  }
  const strands = sv('g', 'hxS');
  strands.append(sv('path', 'b', { d: strandPath(h, 1), stroke: h.strands[1] }), sv('path', 'a', { d: strandPath(h, 0), stroke: h.strands[0] }));
  s.append(rungs, strands);
  s.addEventListener('pointerleave', () => { if (on) on.classList.remove('on'); on = null; cap.textContent = rest; });
  if (seen) seen.observe(s);
  box.append(s, cap);
  if (kin.length === 2) {
    const p = el('p', null, 'dnaKin'), a = el('i'), b2 = el('i'); a.style.background = h.strands[0]; b2.style.background = h.strands[1];
    p.append(a, 'parent ' + nameOf(kin[0]) + ' ', b2, 'parent ' + nameOf(kin[1])); box.append(p);
  }
  return box;
}

const big = (x) => { try { return BigInt(x || 0); } catch (_) { return 0n; } };
const usdc = (raw) => (Number(raw) / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DUST = 10000n; /* 0.01 USDC: under it, a vault holds no stock worth showing */
/** pure: its stocks, vault by vault (vault j holds pick j). Each tile: { j, pick, state, stock, cash, value, priced } in raw USDC;
 *  `value - usdc` of a vault is what it holds in its stock. state: 'growing' (no vault yet) | 'stopped' | 'paused' | 'bought' |
 *  'waiting' (cash only, nothing bought yet). Totals: stock, cash (in the vaults), pot (the body's own USDC), total. */
/*  v1.8 (a child grows up): growing = a baby / young child: an EMPTY vault is one it set aside while it gathers its money ('saving'),
 *   and its body cash is saved for its next stock (it does not bet) */
export function stockTiles(sp, { stopped = false, growing = false } = {}) {
  const picks = Array.isArray(sp && sp.picks) ? sp.picks : [], vs = (sp && sp.vaults) || [];
  let stock = 0n, cash = 0n;
  const tiles = picks.map((pick, j) => {
    const v = vs[j];
    if (!v) return { j, pick, state: stopped ? 'stopped' : 'growing', stock: 0n, cash: 0n, value: 0n, priced: false };
    const c = big(v.usdc), val = v.priced ? big(v.value) : c, s = val > c ? val - c : 0n;
    stock += s; cash += c;
    const st = Number(v.status);
    /* 08/12 (live 0x5af7ae): an EMPTY frozen vault holds nothing stuck and its Spore never re-anchors it (spore.js vide()): it reads as empty */
    return { j, pick, state: stopped || st === 3 ? 'stopped' : v.frozen === true && st === 1 && s + c > 0n ? 'frozen' :s > DUST ? 'bought' : st === 2 ? 'paused' : growing && c === 0n ? 'saving' : 'waiting', stock: s, cash: c, value: s + c, priced: !!v.priced };
  });
  const pot = big(sp && sp.cash);
  return { tiles, stock, cash, pot, total: stock + cash + pot };
}
/** 2026-12-06 (Phil, Sunday: "they are still waiting to buy, are you sure you improved the Spores?"): a waiting tile did not say why. On a
 *  New York weekend every stock's reference price is held (reference-action.js: Sat/Sun -> DERNIERE_VALEUR) and a Spore's vault does not
 *  buy then (spore-timing.js rule 2, measured: the pool drifts 2.4x more from it). Pure: true on Saturday and Sunday, New York time. */
export function usWeekend(nowMs) {
  try { const d = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(new Date(nowMs)); return d === 'Sat' || d === 'Sun'; }
  catch (_) { return false; }
}
export const WEEKEND_NOTE = 'US stock markets are closed for the weekend: stock prices are frozen, so its vaults wait and buy once they move again, from Monday.';
export const TILE_WORDS = Object.freeze({ growing: 'Vault opening…', stopped: 'Stopped', paused: 'Paused', bought: 'Bought', waiting: 'Waiting to buy', saving: 'Set aside for now', frozen: 'Frozen' });
/** 2026-12-07 (Phil: "fais l'affichage du gel"): a vault the keeper read as refused by its contract's anchor gate (agent-vault.js anchorFreeze,
 *  AgentVault.sol _anchorChecked). One sentence, the page's and the MCP's (mcp-spores.js). */
export const FROZEN_NOTE = 'Frozen: this stock\'s price moved more than about 10 % since its vault started, and the vault\'s contract only trades near its starting price. '
  + 'It trades again by itself if the price comes back, or when its Spore rests one round and restarts it at today\'s price, which it does '
  + 'on its own when every one of its vaults can restart; its loss limit still works while it waits.';
/** 08/12: the same gate on an EMPTY vault (tblock_spores keeps the fact frozen: true): nothing is stuck, and its Spore restarts it only once
 *  money is in it again (spore.js decideBody skips empty vaults) */
export const FROZEN_EMPTY_NOTE = 'Frozen but empty: this stock\'s price moved more than about 10 % since its vault started, so its contract would not trade, '
  + 'but the vault holds nothing, so nothing is stuck. Its Spore restarts it at today\'s price only if money comes back to it.';
/** its stocks as small tiles: name, $ in the stock vs $ cash in that vault, bought / waiting to buy / stopped, then the total.
 *  names[j] = the name of pick j (read by the page). null before its DNA is read. */
export function tilesBox(sp, names = [], opts = {}) {
  if (!sp || !sp.revealed) return null;
  const t = stockTiles(sp, opts);
  if (!t.tiles.length) return null;
  const box = el('div', null, 'stocks');
  const grid = el('div', null, 'tiles');
  for (const x of t.tiles) {
    const tile = el('div', null, 'tile ' + x.state);
    const head = el('div', null, 'tileHead'); head.append(el('b', names[x.j] || 'Stock ' + (x.j + 1)), el('span', TILE_WORDS[x.state], 'chip'));
    tile.append(head);
    if (x.state !== 'growing') {
      const bar = el('div', null, 'tileBar'); const fill = el('i'); fill.style.width = (x.value > 0n ? Math.round(Number(x.stock) * 100 / Number(x.value)) : 0) + '%'; bar.append(fill);
      bar.setAttribute('aria-hidden', 'true');
      const nums = el('div', null, 'tileNums');
      nums.append(el('span', x.priced ? '$' + usdc(x.stock) + ' in stock' : 'stock price not read', 'inStock'), el('span', '$' + usdc(x.cash) + ' cash', 'inCash'));
      tile.append(bar, nums);
    } else tile.append(el('div', 'It opens one vault per stock, by itself.', 'tileNums'));
    grid.append(tile);
  }
  const tot = el('p', null, 'tot'), bets = big(sp.engaged), purse = big(sp.purse && sp.purse.balance);
  tot.append(el('b', 'Total $' + usdc(t.total + bets + purse)), ' · $' + usdc(t.stock) + ' in stocks · $' + usdc(t.cash) + ' cash in its vaults' + (t.pot > 0n ? ' · $' + usdc(t.pot) + (opts.growing ? ' saved for its next stock' : ' bet pot') : '') + (bets > 0n ? ' · $' + usdc(bets) + ' in open bets' : '') + (purse > 0n ? ' · $' + usdc(purse) + ' in its purse' : ''));
  box.append(grid);
  if (t.tiles.some((x) => x.state === 'waiting') && usWeekend(opts.nowMs ?? Date.now())) box.append(el('p', WEEKEND_NOTE, 'tileNums weekendNote'));
  if (t.tiles.some((x) => x.state === 'frozen')) box.append(el('p', FROZEN_NOTE, 'tileNums frozenNote'));
  box.append(tot);
  return box;
}

/** pure: where an owned Spore stands. bets = this factory offers bets (v1.4+). Returns { steps: [{ key, label, state }], now, next,
 *  act, why }: state is 'done' | 'now' | 'todo'; `now` is the index of the current step; `next` the one thing to do (or that there is
 *  nothing to do); `act` what a tap on that line does: 'start' (the Start button), 'add' (add 5 USDC to its pot), 'revive' (the Revive
 *  button of a stopped Spore; opts.revive = Revive is offered on its card), 'wait' (it works by itself: `why` says what is happening),
 *  'none'. Every state comes from a field the keeper read (revealed, grown, picks, betAdmitted,
 *  betPerBet, solo, cash, vaults, asleep). */
export function progress(sp, { bets = false, stopped = false, revive = false } = {}) {
  const n = Array.isArray(sp.picks) ? sp.picks.length : 0, k = Number(sp.grown || 0);
  const grown = !!sp.revealed && n > 0 && k >= n;
  const soloOn = !!(sp.solo && big(sp.solo.perDay) > 0n);
  const on = !!sp.betAdmitted || soloOn;
  const caps = [sp.betAdmitted ? big(sp.betPerBet) : 0n, soloOn ? big(sp.solo.perBet) : 0n].filter((x) => x > 0n);
  const need = caps.length ? caps.reduce((a, b) => (a < b ? a : b)) : 0n; /* one bet of the smallest cap that is on */
  const pot = on && need > 0n && big(sp.cash) >= need;
  const list = [['hatched', 'Hatched', true], ['dna', 'DNA read', !!sp.revealed], ['vaults', sp.revealed && n > 0 ? 'Stock vaults ' + Math.min(k, n) + ' of ' + n : 'Stock vaults', grown]];
  if (bets) list.push(['bets', 'Bets on', on], ['pot', 'Bet pot filled', pot], ['play', 'Playing', false]);
  else list.push(['alive', 'Alive', false]);
  const now = list.findIndex((s) => !s[2]);
  const steps = list.map(([key, label, done], i) => ({ key, label, state: done ? 'done' : i === now ? 'now' : 'todo' }));
  const key = list[now][0];
  /* the spare USDC its running vaults hold: what it can move into its bet pot by itself */
  let spare = 0n; for (const v of sp.vaults || []) if (Number(v.status) !== 3) spare += big(v.usdc);
  const selfFill = need === 0n || big(sp.cash) + spare >= need;
  let act = 'none', why = '';
  let next = 'Nothing to do: it trades by itself.';
  if (key === 'dna') { act = 'wait'; next = 'Next: nothing to do. It reads its DNA a few seconds after hatching.'; why = 'Its DNA comes from a Base block mined just after it hatched. Its face and its stocks appear here by themselves.'; }
  else if (key === 'vaults') { act = 'wait'; next = 'Next: nothing to do. It is creating its stock vaults (' + Math.min(k, n) + ' of ' + n + ').'; why = 'It opens one vault per stock, one after the other, then buys. Nothing to sign.'; }
  else if (key === 'bets') { act = 'start'; next = 'Next: press Start (one signature).'; }
  /* 01/12 (Phil: Spore 0x6df7 spun on "it fills its bet pot" all evening): its daily limit on moving money out of its vaults (half of
   *   what was put in, a UTC day) was used; the card now says so and when it goes on (pullLeft from /api/spores; under 0.10 = used) */
  else if (key === 'pot' && selfFill && sp.pullLeft !== null && sp.pullLeft !== undefined && big(sp.pullLeft) < 100000n && big(sp.cash) < need) { act = 'wait'; next = 'Next: nothing to do. Its daily limit on moving money out of its vaults is used: it fills its bet pot after 00:00 UTC.'; why = 'A Spore may move at most half of what was put in out of its vaults each UTC day (a rule of its contract). Today\'s share is spent; tomorrow it moves the ' + usdc(need) + ' of its first bet by itself. Nothing to sign.'; }
  else if (key === 'pot' && selfFill) { act = 'wait'; next = 'Next: nothing to do. It fills its bet pot from its own vaults' + (need > 0n ? ' (one bet: ' + usdc(need) + ').' : '.'); why = 'It moves a little spare USDC from its vaults into its bet pot, then places its first bet. Nothing to sign.'; }
  else if (key === 'pot') { act = 'add'; next = 'Next: its bet pot is short of one bet (' + usdc(need) + '). Add some USDC to its pot.'; }
  else if (key === 'play') next = sp.solo && sp.solo.busy ? 'Nothing to do: a solo bet is open now.' : 'Nothing to do: it bets by itself, within your caps.';
  /* 2026-12-03: a Spore acts at the pace of its size (spore-gas.js): its card says when it goes on */
  if (sp.gasWait && act !== 'start' && act !== 'add') { const u = new Date(sp.gasWait.until); act = 'wait'; next = 'Nothing to do: it saves on network fees and goes on' + (Number.isFinite(u.getTime()) ? ' around ' + u.toISOString().slice(0, 16).replace('T', ' ') + ' UTC.' : ' soon.'); why = 'A Spore acts at the pace of its size, so fees never eat it. Selling, closing a bet and bringing winnings back never wait for this.';
    if (/fees to pay|starter gas is used|has no gas yet/.test(sp.gasWait.why || '')) { next = /has no gas yet/.test(sp.gasWait.why) ? 'Its family has no gas yet. Add some in your gas account, or let its purse pay its own network fees, and it goes on.' : /starter/.test(sp.gasWait.why) ? 'Its starter gas is used. Let its purse pay its own network fees and it goes on.' : 'Its purse pays its network fees first, then it goes on. Adding USDC to it helps.'; why = 'Each family pays its own network fees on Base. The emergency brake always works.'; } }
  if (sp.asleep) { act = 'none'; why = ''; next = 'Asleep: it rests while it is down and wakes by itself.'; }
  if (stopped) { act = revive ? 'revive' : 'none'; why = ''; next = 'Stopped: what it held went back to its owners.' + (revive ? ' Next: revive it.' : ''); }
  return { steps, now, next, act, why };
}
/** the progress bar of a card: one segment per step, the name of the current one, then the next thing to do. When there is something
 *  to do or to watch, that line is a BUTTON (data-act = start | add | revive | wait): the page makes it do it. A waiting step also carries its
 *  explanation (.waitBox, opened by the button; opts.open keeps it open across refreshes). */
export function progressBar(sp, opts = {}) {
  const p = progress(sp, opts);
  const box = el('div', null, 'prog');
  const bar = el('ol', null, 'steps');
  for (const s of p.steps) { const li = el('li', null, s.state); li.title = s.label; li.append(el('span', s.label + (s.state === 'done' ? ' (done)' : s.state === 'now' ? ' (current step)' : ''), 'vh')); bar.append(li); }
  const cur = p.steps[p.now];
  const cap = el('p', null, 'stepNow'); cap.append(el('b', cur.label), el('span', ' · step ' + (p.now + 1) + ' of ' + p.steps.length));
  box.append(bar, cap);
  if (p.act === 'none') { box.append(el('p', p.next, 'stepNext')); return box; }
  const b = el('button', null, 'stepNext ' + p.act); b.type = 'button'; b.dataset.act = p.act;
  if (p.act === 'wait') b.append(el('span', null, 'spin'));
  b.append(el('span', p.next, 'stepTxt'), el('span', p.act === 'start' ? 'Start' : p.act === 'add' ? 'Add' : p.act === 'revive' ? 'Revive' : 'What is happening?', 'stepGo'));
  box.append(b);
  if (p.act === 'wait') {
    const w = el('div', null, 'waitBox'); w.hidden = !opts.open; b.setAttribute('aria-expanded', String(!!opts.open));
    w.append(el('p', p.why), el('p', 'This page refreshes by itself: no need to reload.', 'note'));
    box.append(w);
  }
  return box;
}

/* 2026-12-01 (Phil: "I can't hatch dozens of Spores"): a STOPPED Spore is brought back by its owner, one action on its card */
export const REVIVE_LINE = 'It comes back to life: 70 % goes back into its stocks (at least 1 USDC each), it can have a child. The brake still returns everything.';
const SEL_BALANCE_OF = '0x70a08231';     /* balanceOf(address) (= SP_SEL.balanceOf, checked by the test) */
const USDC_BASE = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
/** pure: an amount typed in USDC ("3", "2.5") as raw units (6 decimals); null when it is not one */
export function usdcRaw(text) {
  const v = String(text == null ? '' : text).trim().replace(',', '.');
  if (!/^\d+(\.\d{1,6})?$/.test(v)) return null;
  const [i, f = ''] = v.split('.');
  return BigInt(i) * 1000000n + BigInt((f + '000000').slice(0, 6));
}
/** pure: is Revive offered on this card? Only on a STOPPED Spore (stopped = the page's own test: nothing left in it or its vaults)
 *  whose DNA is read, that has its stock vaults, and that lists the connected wallet among its owners. */
export function reviveOffer(sp, { owner = null, stopped = false } = {}) {
  const mine = !!owner && !!sp && (sp.owners || []).map(low).includes(low(owner));
  return { show: !!stopped && mine && !!sp.revealed && big(sp.principal) === 0n && (sp.vaults || []).length > 0 };
}
/** Revive, before anything is sent: the amount typed, the plan (planRevive of spore-setup.js, given by the page: IT says the least
 *  amount, which follows the number of stock vaults), the wallet on Base (onBase of the page), then the wallet's USDC balance (too low
 *  or not read: refused, nothing sent). Then the plan's calls go to sendPlan of spore-setup.js, unchanged. eth = (method, params) of
 *  the page. Returns { amount, batched }. */
export async function reviveFlow({ eth, owner, sp, text, onBase, planRevive, sendPlan, say = () => {} }) {
  const raw = usdcRaw(text);
  if (raw === null || raw <= 0n) throw new Error('Type an amount in USDC: nothing was sent.');
  const plan = planRevive(sp, raw);
  if (!plan.ok) throw new Error('Not revived: ' + plan.why + '. Nothing was sent.');
  if (!(await onBase())) throw new Error('Switch your wallet to Base first: nothing was sent.');
  const hexBal = await eth('eth_call', [{ to: USDC_BASE, data: SEL_BALANCE_OF + low(owner).replace(/^0x/, '').padStart(64, '0') }, 'latest']).catch(() => null);
  const m = String(hexBal || '').replace(/^0x/, '').slice(0, 64), bal = m.length === 64 ? BigInt('0x' + m) : null;
  if (bal === null) throw new Error('Your USDC balance could not be read: nothing was sent.');
  if (bal < raw) throw new Error('Your wallet holds ' + usdc(bal) + ' USDC on Base and reviving it needs ' + usdc(raw) + ' USDC. Add USDC on Base first: nothing was sent.');
  say('Revive with ' + usdc(raw) + ' USDC: confirm in your wallet…');
  const sent = await sendPlan({ eth, owner, calls: plan.calls, say });
  return { amount: raw, batched: !!(sent && sent.batched) };
}

/* 2026-12-01 (Phil: "the v1.5 Spores must follow v1.6"): Upgrade moves a v1.5 Spore of this wallet to the v1.6 factory, same DNA
 *   (SporeFactory.migrate(i, amount), forge-spore 566f43d: i = its index in the v1.5 factory, from 3 USDC). Offered ONLY when a v1.6 factory is known to the page (window.SPORE_V16 or the
 *   v16Factory field of /api/spores) and differs from the factory the server serves; no v1.6 factory = no Upgrade anywhere. */
export const UPGRADE_LINE = 'Same Spore, same DNA, new powers: it can help its family and pay for services. It sells its stocks and starts again from USDC.';
const SEL_OLD_FACTORY = '0x1bd6dfe1', SEL_MIGRATED = '0x4ba0a5ee';   /* oldFactory(), migrated(address): = spore-setup.js, checked by the test */
const ADR40 = /^0x[0-9a-f]{40}$/;
/** pure: the v1.6 factory the page knows: window.SPORE_V16 (a config value) first, else the v16Factory field of /api/spores; null if neither */
export function v16FactoryOf(data, win = (typeof window !== 'undefined' ? window : null)) {
  const c = low(win && win.SPORE_V16), d = low(data && data.v16Factory);
  return ADR40.test(c) ? c : ADR40.test(d) ? d : null;
}
/** pure: is Upgrade offered on this card? Only with a v1.6 factory other than the one the server serves, on a Spore whose DNA is read
 *  and whose ONE owner is the connected wallet (migrate() refuses a Spore with two owners). Living or stopped: both can move. */
export function upgradeOffer(sp, { owner = null, v16Factory = null, factory = null } = {}) {
  const v = low(v16Factory), f = low(factory), o = (sp && sp.owners) || [];
  return { show: !!sp && ADR40.test(v) && ADR40.test(f) && v !== f && !!owner && o.length === 1 && low(o[0]) === low(owner) && !!sp.revealed };
}
/** 2026-12-02 (Phil: no waiting): a Spore with open bets moves at once. They are paid to the body it leaves (the keeper still claims them there)
 *  and its owner brings them back with one button (planBringBack). The line to show, or null. */
export function upgradeBets(sp) {
  const v = sp && BigInt(sp.principal || 0) > 0n ? BigInt(sp.betsOpen || 0) : 0n;
  return v === 0n ? null : usdc(v) + ' USDC is in open bets. What they pay comes back to this earlier body, and one button here brings it to the family.';
}
/** a CHILD moves only once its market bets are settled: its earlier body pays only its parents' earlier bodies, no button brings that back. null = it can move now, else the line to show. A braked Spore (its upgrade stopped halfway) always goes on. betsOpen: /api/spores. */
export function upgradeWait(sp) {
  if (!sp || BigInt(sp.principal || 0) === 0n || sp.betsOpen === undefined) return null;
  if (sp.betsOpen === null) return 'Its open bets are being read. Upgrade opens right after.';
  const v = BigInt(sp.betsOpen); return v === 0n ? null : usdc(v) + ' USDC is still in open bets. Upgrade opens once they settle; it places no new one.';
}
/** Upgrade, before anything is sent: the amount typed, the plan (planUpgrade of spore-setup.js, given by the page), the wallet on Base,
 *  then the chain: the v1.6 factory must name the server's v1.5 factory as its oldFactory() and must not have moved this Spore yet
 *  (migrated(old)); its index in the v1.5 factory is read (oldIndexOf of spore-setup.js, given by the page: only a Spore among the
 *  oldCount() of the snapshot can move); then the wallet's USDC: when the Spore is already braked the wallet must hold the amount; when it is not, the brake
 *  in the same batch brings back `plan.back` first, so balance + back must cover it. Refused (nothing sent) otherwise. */
/* 2026-12-01 (Phil: "Upgrade needs only gas"): a LIVING Spore (principal > 0) with `readSales` (readUpgradeSales of spore-setup.js, given
 *   by the page) types no amount: the batch brakes it, sells its stocks to USDC (at most SALE_SLIPPAGE 2 % under a fresh quote) and moves
 *   with all of it; the wallet's own USDC is not touched. A stock with no route comes back in kind (said in one line). A braked Spore keeps
 *   the typed amount, paid from the wallet. */
/* 2026-12-01 (Phil's wallet is a plain EOA: the atomic batch was refused, he could not upgrade): `stepByStep` (upgradeStepByStep of
 *   spore-setup.js, given by the page with its store and its read node) runs the Upgrade of a living Spore one signature at a time when
 *   the wallet answers it cannot batch atomically (sendPlan's NO_ATOMIC); `pendingOf(sp, owner)` (pendingUpgrade over the page's store)
 *   names an Upgrade stopped halfway: on a BRAKED Spore with such a record, Upgrade goes on from the recorded step with only what the
 *   brake returned (no amount typed). Without a record the braked path is unchanged (a typed amount from the wallet; its stocks untouched). */
export async function upgradeFlow({ eth, owner, sp, text, v16Factory, factory, onBase, planUpgrade, oldIndexOf, sendPlan, readSales = null, stepByStep = null, pendingOf = null, say = () => {} }) {
  const living = !!sp && BigInt(sp.principal || 0) !== 0n, selling = living && typeof readSales === 'function';
  const resuming = !living && typeof readSales === 'function' && typeof stepByStep === 'function' && typeof pendingOf === 'function' && !!pendingOf(sp, owner);
  const raw = selling || resuming ? null : usdcRaw(text);
  if (!selling && !resuming && (raw === null || raw <= 0n)) throw new Error('Type an amount in USDC: nothing was sent.');
  if (!upgradeOffer(sp, { owner, v16Factory, factory }).show) throw new Error('Only the one owner of this Spore can move it, once a new Spore factory is open: nothing was sent.');
  /* the amount and the Spore are checked before the wallet is asked anything (index 0 stands in: the real one is read below) */
  const pre = planUpgrade(sp, { v16Factory, amountRaw: selling || resuming ? null : raw, index: 0n });
  if (!pre.ok) throw new Error('Not moved: ' + pre.why + '. Nothing was sent.');
  if (!(await onBase())) throw new Error('Switch your wallet to Base first: nothing was sent.');
  const w = (h) => { const m = String(h || '').replace(/^0x/, '').slice(0, 64); return m.length === 64 ? BigInt('0x' + m) : null; };
  const rd = (to, data) => eth('eth_call', [{ to, data }, 'latest']).then(w, () => null);
  const linked = await rd(low(v16Factory), SEL_OLD_FACTORY);
  if (linked === null || linked !== BigInt(low(factory))) throw new Error('The new Spore factory does not take v1.5 Spores yet: nothing was sent.');
  const moved = await rd(low(v16Factory), SEL_MIGRATED + low(sp.address).replace(/^0x/, '').padStart(64, '0'));
  if (moved === null) throw new Error('The new Spore factory could not be read: nothing was sent.');
  if (moved !== 0n) throw new Error('This Spore has already moved: nothing was sent.');
  /* forge-spore 70d9893: migrate(i, amount) names the old Spore by its index in the v1.5 factory, among the oldCount() it had when linked */
  const found = await oldIndexOf({ eth, v16Factory: low(v16Factory), oldFactory: low(factory), old: low(sp.address) });
  if (!found || found.index === null || found.index === undefined) throw new Error('Not moved: ' + ((found && found.why) || 'its place in the old factory could not be read') + '. Nothing was sent.');
  if (resuming) {
    say('The upgrade of this Spore stopped halfway: it goes on from there, with only what its brake returned.');
    const r = await stepByStep({ eth, owner: low(owner), sp, v16Factory: low(v16Factory), index: found.index, readSales, say });
    return { amount: r.amount, braked: true, sold: r.sold, inKind: r.inKind, batched: false, stepByStep: true, deltas: r.deltas, done: r.done };
  }
  if (selling) {
    let sales = null;
    try { sales = await readSales({ sp, owner: low(owner) }); } catch (e) { throw new Error('Not moved: ' + String((e && e.message) || e) + '. Nothing was sent.'); }
    const plan = planUpgrade(sp, { v16Factory, index: found.index, sales });
    if (!plan.ok) throw new Error('Not moved: ' + plan.why + '. Nothing was sent.');
    if (plan.inKind.length) say(plan.inKind.length + ' stock' + (plan.inKind.length > 1 ? 's have' : ' has') + ' no sale route: ' + (plan.inKind.length > 1 ? 'they come' : 'it comes') + ' back to your wallet as ' + (plan.inKind.length > 1 ? 'they are' : 'it is') + '.');
    say('Brake, sell its stocks (2 % slippage at most), upgrade with ' + usdc(plan.amount) + ' USDC. You pay only gas: confirm in your wallet…');
    let sent = null;
    try { sent = await sendPlan({ eth, owner, calls: plan.calls, say, atomicOnly: true }); }
    catch (e) {
      /* the wallet cannot batch atomically (nothing was sent): one signature at a time, only with what the brake returns */
      if (!(e && e.code === 'NO_ATOMIC') || typeof stepByStep !== 'function') throw e;
      const r = await stepByStep({ eth, owner: low(owner), sp, v16Factory: low(v16Factory), index: found.index, readSales, pre: sales, say });
      return { amount: r.amount, braked: false, sold: r.sold, inKind: r.inKind, batched: false, stepByStep: true, deltas: r.deltas, done: r.done };
    }
    return { amount: plan.amount, braked: false, sold: plan.sold.length, inKind: plan.inKind.length, batched: !!(sent && sent.batched) };
  }
  const plan = planUpgrade(sp, { v16Factory, amountRaw: raw, index: found.index });
  if (!plan.ok) throw new Error('Not moved: ' + plan.why + '. Nothing was sent.');
  const bal = await rd(USDC_BASE, SEL_BALANCE_OF + low(owner).replace(/^0x/, '').padStart(64, '0'));
  if (bal === null) throw new Error('Your USDC balance could not be read: nothing was sent.');
  const back = plan.braked ? 0n : plan.back;
  if (bal + back < raw) throw new Error('Your wallet holds ' + usdc(bal) + ' USDC on Base' + (back > 0n ? ' and the brake brings back about ' + usdc(back) : '') + '; moving it needs ' + usdc(raw) + ' USDC. Nothing was sent.');
  say((plan.braked ? '' : 'Brake, then ') + 'upgrade with ' + usdc(raw) + ' USDC: confirm in your wallet…');
  const sent = await sendPlan({ eth, owner, calls: plan.calls, say });
  return { amount: raw, braked: plan.braked, batched: !!(sent && sent.batched) };
}

/** pure: the live steps after pressing Hatch. phase: 'sign' (the wallet asks) | 'sent' (waiting for Base) | 'mined' (hatched); sp = the
 *  new Spore once the keeper lists it (null before). Returns { steps: [{ key, label, state }], now, key, title, line, ready }. */
export function hatchSteps(phase, sp = null, { bets = false } = {}) {
  const mined = phase === 'mined';
  const n = sp && Array.isArray(sp.picks) ? sp.picks.length : 0, k = Math.min(Number((sp && sp.grown) || 0), n);
  const dna = mined && !!sp && !!sp.revealed, grown = dna && n > 0 && k >= n;
  const list = [['sign', 'Your wallet signs', phase === 'sent' || mined], ['hatched', 'Hatched on Base', mined], ['dna', 'Reading its DNA', dna],
    ['vaults', 'Growing its stock vaults' + (dna && n > 0 ? ' · ' + k + ' of ' + n : ''), grown], ['ready', bets ? 'Ready: press Start' : 'Alive', false]];
  const now = list.findIndex((s) => !s[2]);
  const steps = list.map(([key, label, done], i) => ({ key, label, state: done ? 'done' : i === now ? 'now' : 'todo' }));
  const key = list[now][0];
  const [title, line] = key === 'sign' ? ['Confirm in your wallet', 'Your wallet shows what you sign. Nothing moves before you confirm.']
    : key === 'hatched' ? ['Hatching…', 'Sent. Waiting for Base to confirm it.']
      : key === 'dna' ? ['Hatched! It is reading its DNA', 'A few seconds: its face and its stocks come from a Base block.']
        : key === 'vaults' ? ['It is growing its stock vaults' + (n > 0 ? ': ' + k + ' of ' + n : ''), 'One vault per stock, one after the other. Nothing to sign.']
          : bets ? ['Your Spore is ready', 'Press Start: one signature, and it plays by itself within small daily limits.'] : ['Your Spore is alive', 'It trades by itself. You keep the brake.'];
  return { steps, now, key, title, line, ready: key === 'ready' };
}

/** pure: the families read: every Spore with at least one parent among the Spores read -> { child, parents: [1 or 2] } */
export function families(spores) {
  const by = new Map((spores || []).map((s) => [low(s.address), s]));
  return (spores || []).filter((s) => !s.movedTo).map((child) => ({ child, parents: parentsOf(child, by) })).filter((f) => f.parents.length > 0);   /* an upgraded child: its new body only */
}
/** pure: what a child's look takes from each parent, in words: ['eyes, crest', 'mouth, brows'] (['', ''] for a hatched Spore) */
export function givenBy(look) {
  const out = [[], []], f = look && look.from;
  if (f) for (const k of ['eyes', 'mouth', 'brows', 'cheeks', 'crest']) if (f[k] === 0 || f[k] === 1) out[f[k]].push(k);
  return out.map((x) => x.join(', '));
}
/** the family tree: one row per child, its parents on the left, an arrow, the child. face(sp) draws a cube; name(sp) its short name.
 *  null when no child is read. */
export function familyTree(spores, { face, name }) {
  const fams = families(spores);
  if (!fams.length) return null;
  const node = (sp, role) => { const n = el('div', null, 'famNode'); n.append(face(sp), el('span', name(sp)), el('span', role, 'note')); return n; };
  const box = el('div', null, 'famList');
  const by = new Map((spores || []).map((s) => [low(s.address), s]));
  for (const f of fams) {
    const row = el('div', null, 'fam'); row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Parents ' + f.parents.map(name).join(' and ') + ', child ' + name(f.child));
    const ps = el('div', null, 'famParents');
    const gave = givenBy(lookOf(f.child, by)); /* under each parent: what the child got from it */
    f.parents.forEach((p, i) => { if (i) ps.append(el('span', '+', 'famSign')); ps.append(node(p, gave[i] ? 'gave its ' + gave[i] : 'parent')); });
    row.append(ps, el('span', '→', 'famSign'), node(f.child, 'child'));
    box.append(row);
  }
  return box;
}

/** the first-visit tour (guide-tour.js cards: cible = the first VISIBLE selector is lit; none visible = the card is shown centred) */
const card = (cible, titre, texte) => Object.freeze({ cible, titre, texte });
export const TOUR_SPORE = Object.freeze([
  card(['#mine .spore', '#heroSpore', 'h1'], 'Meet a Spore Block', 'A living block that invests on its own. Its DNA comes from a Base block that doesn’t exist yet when you hatch it: nobody can choose it.'),
  card(['#hatch', '#connect', '#hatchMore', '#hatchCard'], 'Hatch yours', 'Connect your wallet, choose an amount, tick the box and hatch. It is an experiment: the money can be lost.'),
  card(['#mine .prog', '#mineCard', '#quick', '#how'], 'Press Start', 'One signature sets its small daily caps for bets and paid reads. After that, this line always says what comes next.'),
  card(['#mine .tiles', '#quick', '#how'], 'Its stocks', 'One tile per tokenized stock its DNA picked: what it holds, and the cash still waiting. It trades day and night, by itself.'),
  card(['#mine .helix', '#heroSpore', '#how'], 'Its DNA', 'Each rung is a gene: when it accepts a loss, when it takes a profit, when it falls asleep, which partner it likes. Tap one to read it.'),
  card(['#mine .atlas > summary', '#mine .helix', '#how', '#heroSpore'], 'The DNA Atlas', 'Under its DNA. It changes one gene at a time and replays its life on past prices, so you see what shapes it. The past, not a forecast.'),
  card(['#kinTitle', '#kin', '#famCard', '#colonyCard'], 'Your family', 'Your Spores help each other, and two healthy ones can have a child on their own. Every move is listed with its transaction on Base.'),
  card(['#familyGas', '#mineCard', '#how', '#hatchCard'], 'Network fees', 'Your family has its own gas account. What you add pays for your Spores only, and you can take the rest back whenever you want.'),
  card(['#mine .stop', '#how', '#hatchCard'], 'You keep the brake', 'One button on each Spore brings back what it holds. Money in an open bet can be brought back once that bet is settled.'),
]);
/** family.html, on its Guide tour button */
export const TOUR_FAMILY = Object.freeze([
  card(['#cards article', 'h1'], 'Meet the family', 'Each card is a living Spore Block: its face, its mood and the reason for it, what it is worth and its result.'),
  card(['#cards .atlas > summary', '#cards'], 'The DNA Atlas', 'Open it to see which genes shape its life. Each one is changed alone and replayed on past prices. The past, not a forecast.'),
  card(['#play'], 'Replay their life', 'Watch what they really did, move by move, like a film.'),
  card(['#log li', '#empty'], 'What they did', 'Each buy, read, bet and gift, with the part of its DNA behind it when there is one, and its transaction on Base.'),
  card(['#lastThought', '#measure'], 'How one decides', 'It reads first. What it reads can hold it back, never push it.'),
  card(['.acts a.btn', '#play'], 'Hatch yours', 'Nobody chooses its face, its stocks or its character. You discover them. It can lose money.'),
]);
export const KEY_TOUR_SPORE = 'tb.tour.vu.spore', KEY_TOUR_FAMILY = 'tb.tour.vu.family';
