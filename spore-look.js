/* spore-look.js -- 2026-11-30 (Phil, 2nd UX pass on spore.html). What a Spore LOOKS like and where it stands, from what /api/spores
 *   already says (no new read, no number typed in):
 *     lookOf()      its face, from its genome: eyes, mouth, a mark on its side, a hue inside the blue family. Same genome -> same face.
 *                   Only the genes that do NOT drift with its results are used (curiosity, voiceTone, tastes, weather, mateLike), so a
 *                   face never changes while it trades. A CHILD wears its parents' looks (the two Spores listed as its owners): eyes
 *                   of one, mouth of the other, both their marks, the hue between theirs. That mix is a DRAWING rule of this page: on
 *                   chain a child reads its own DNA from a block hash like any Spore.
 *     cubeSvg()     the ONE cube drawing of the page (hero, cards, family tree), with that face.
 *     genesOf() / helix()   its DNA strip: one rung per gene, looping (CSS in spore.html, paused under prefers-reduced-motion).
 *     progress()    the steps of an owned Spore and the one next thing to do, each state derived from a field the keeper read.
 *     familyTree()  parents -> child, from `owners` (a child's owners are its two parent Spores).
 *     TOUR_SPORE    the first-visit tour cards (shown by guide-tour.js, the same tour as the app).
 *   Pure parts: lookOf, genesOf, progress, families. Nothing here signs or reads the chain. */
const SVG_NS = 'http://www.w3.org/2000/svg';
const low = (x) => String(x == null ? '' : x).toLowerCase();
const sv = (tag, cls, attrs) => { const e = document.createElementNS(SVG_NS, tag); if (cls) e.setAttribute('class', cls); for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]); return e; };
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; };
const num = (x, d = 0) => { const n = Number(x); return Number.isFinite(n) ? n : d; };
const step4 = (x) => Math.max(0, Math.min(3, Math.floor(num(x, 0.5) * 4)));

export const EYES = Object.freeze(['sleepy', 'round', 'tall', 'wide']);
export const MOUTHS = Object.freeze(['flat', 'smile', 'open', 'wavy']);
export const MARKS = Object.freeze(['tech', 'consumer', 'media', 'chips']); /* the four taste genes: the strongest one is the mark */

/** the look a genome draws by itself; null without a genome (not revealed) */
function ownLook(g) {
  if (!g) return null;
  const t = g.tastes || {};
  let mark = 0; for (let i = 1; i < MARKS.length; i++) if (num(t[MARKS[i]]) > num(t[MARKS[mark]])) mark = i; /* a tie keeps the first */
  return { eyes: step4(g.curiosity), mouth: step4(g.voiceTone), mark, mark2: null, hue: 200 + Math.round(num(g.weather, 0.5) * 10) * 3 + (num(g.mateLike) >= 0.5 ? 6 : 0) };
}
/** the Spores of `by` (Map of lower-case address -> spore) listed as owners of sp: its parents, lower address first */
export function parentsOf(sp, by) {
  if (!sp || !by) return [];
  return [...new Set((sp.owners || []).map(low))].filter((a) => a !== low(sp.address) && by.has(a)).sort().map((a) => by.get(a));
}
/** pure: the face of a Spore. by = every Spore read (to find its parents); a hatched Spore has none and wears its own genome. */
export function lookOf(sp, by = null, seen = new Set()) {
  const own = ownLook(sp && sp.revealed ? sp.genome : null);
  if (!own) return null;
  const me = low(sp.address);
  if (seen.has(me) || seen.size > 8) return own;
  const next = new Set(seen).add(me);
  const ps = parentsOf(sp, by).map((p) => lookOf(p, by, next)).filter(Boolean);
  if (ps.length >= 2) return { eyes: ps[0].eyes, mouth: ps[1].mouth, mark: ps[0].mark, mark2: ps[1].mark, hue: Math.round((ps[0].hue + ps[1].hue) / 2) };
  if (ps.length === 1) return { ...own, eyes: ps[0].eyes, mark: ps[0].mark, mark2: own.mark };
  return own;
}

/* the cube: viewBox 0 0 100 100, front face 70 x 70 at (4,26), top and right side receding by 22. Front centre x = 39: eyes at 39 -/+ 12,
 *   y = 50; the mouth at y = 70; the "?" of an egg in the mouth's place. side() / top() place a shape ON the slanted faces. */
const side = (x1, y1, x2, y2) => [[x1, y1 - (x1 - 74)], [x2, y1 - (x2 - 74)], [x2, y2 - (x2 - 74)], [x1, y2 - (x1 - 74)]].map((p) => p.join(',')).join(' ');
const top = (u1, v1, u2, v2) => [[4 + u1 + v1, 26 - v1], [4 + u2 + v1, 26 - v1], [4 + u2 + v2, 26 - v2], [4 + u1 + v2, 26 - v2]].map((p) => p.join(',')).join(' ');
function eye(x, kind) {
  const g = sv('g', 'eye');
  const shape = kind === 0 ? sv('ellipse', 'p', { cx: x, cy: 51, rx: 6, ry: 3.3 })
    : kind === 2 ? sv('ellipse', 'p', { cx: x, cy: 50, rx: 4.3, ry: 6.9 })
      : sv('circle', 'p', { cx: x, cy: 50, r: kind === 3 ? 7.2 : 5.5 });
  g.append(shape, sv('circle', 'h', { cx: x + (kind === 3 ? 2.3 : 1.7), cy: kind === 0 ? 50.2 : kind === 3 ? 47.6 : 48.2, r: kind === 3 ? 2.3 : kind === 0 ? 1.2 : 1.7 }));
  return g;
}
function mouth(kind) {
  if (kind === 0) return sv('path', 'm', { d: 'M33,70 L45,70' });
  if (kind === 1) return sv('path', 'm', { d: 'M31.5,67.5 Q39,75.5 46.5,67.5' });
  if (kind === 2) return sv('ellipse', 'm o', { cx: 39, cy: 70, rx: 3.6, ry: 4.3 });
  return sv('path', 'm', { d: 'M30,70.5 L34.5,67.5 L39,70.5 L43.5,67.5 L48,70.5' });
}
function markSide(kind) {
  const g = sv('g', 'k');
  if (kind === 0) for (const y of [46, 60, 74]) g.append(sv('polygon', null, { points: side(82, y, 88, y + 6) }));           /* tech: three lights */
  else if (kind === 1) for (const y of [44, 62]) g.append(sv('polygon', null, { points: side(74, y, 96, y + 7) }));          /* consumer: two bands */
  else if (kind === 2) g.append(sv('polygon', 'ring', { points: side(79, 50, 91, 76) }));                                     /* media: a screen */
  else for (const [x, y] of [[78, 48], [86, 48], [78, 62], [86, 62]]) g.append(sv('polygon', null, { points: side(x, y, x + 6, y + 10) })); /* chips: a 2 x 2 grid */
  return g;
}
function markTop(kind) {
  const g = sv('g', 'k kt');
  if (kind === 0) for (const u of [18, 32, 46]) g.append(sv('polygon', null, { points: top(u, 8, u + 6, 14) }));
  else if (kind === 1) for (const u of [16, 40]) g.append(sv('polygon', null, { points: top(u, 0, u + 8, 22) }));
  else if (kind === 2) g.append(sv('polygon', 'ring', { points: top(22, 5, 48, 17) }));
  else for (const [u, v] of [[22, 4], [36, 4], [22, 13], [36, 13]]) g.append(sv('polygon', null, { points: top(u, v, u + 10, v + 5) }));
  return g;
}
/** the cube, with the face of `look` (null: the plain face, two round eyes: an egg, or a Spore whose genome is not read) */
export function cubeSvg(look = null) {
  const s = sv('svg', 'cube', { viewBox: '0 0 100 100', focusable: 'false' });
  const q = sv('text', 'q', { x: 39, y: 88, 'text-anchor': 'middle' }); q.textContent = '?';
  s.append(sv('polygon', 't', { points: '4,26 26,4 96,4 74,26' }), sv('polygon', 'r', { points: '74,26 96,4 96,74 74,96' }), sv('rect', 'f', { x: 4, y: 26, width: 70, height: 70 }));
  if (look) { s.append(markSide(look.mark)); if (look.mark2 != null) s.append(markTop(look.mark2)); }
  s.append(eye(27, look ? look.eyes : 1), eye(51, look ? look.eyes : 1));
  if (look) s.append(mouth(look.mouth));
  s.append(q,
    sv('polygon', 'crack', { points: '38.6,26 42.2,26 36.6,38.6 45.3,49.8 34.1,62.4 43.6,75 36.9,86.2 39,96 35.5,86.2 41.4,75 31.6,62.4 42.5,49.8 33.4,38.6' }),
    sv('polygon', 'fl', { points: '4,26 26,4 96,4 96,74 74,96 4,96' }));
  return s;
}
/** fills a .spore box: halo, ground shadow, the cube; a look sets its three blues (the same hue on the three faces) */
export function paintCube(box, look = null) {
  box.replaceChildren(el('span', null, 'g'), el('span', null, 'sh'), cubeSvg(look));
  if (look) { const h = look.hue; box.style.setProperty('--top', 'hsl(' + h + ' 100% 68%)'); box.style.setProperty('--front', 'hsl(' + h + ' 76% 50%)'); box.style.setProperty('--side', 'hsl(' + h + ' 88% 37%)'); }
  return box;
}

/** pure: its genes as numbers 0..1. The raw DNA when the server gives it (`dna`, 32 bytes hex: 16 genes of 2 bytes, as spore.js reads
 *  them); otherwise the genes of its genome that do not drift with its results. [] before its DNA is read. */
export function genesOf(sp) {
  if (!sp || !sp.revealed) return [];
  const d = low(sp.dna).replace(/^0x/, '');
  if (/^[0-9a-f]{64}$/.test(d) && !/^0+$/.test(d)) return Array.from({ length: 16 }, (_, i) => parseInt(d.slice(4 * i, 4 * i + 4), 16) / 65535);
  const g = sp.genome; if (!g) return [];
  const t = g.tastes || {}, c = (x) => Math.max(0, Math.min(1, num(x)));
  return [c(num(g.patienceRounds) / 30), c((num(g.sleepAtBps, 5000) - 5000) / 2000), c((num(g.wakeAtBps, 7000) - 7000) / 1500), c(g.breedEager), c(g.mateLike), c(g.weather),
    c(t.tech), c(t.consumer), c(t.media), c(t.chips), c(g.voiceTone), c(g.curiosity)];
}
/** its DNA strip: a small double helix, one rung per gene (--g = the gene, --i = its place); null before its DNA is read */
export function helix(sp) {
  const genes = genesOf(sp);
  if (!genes.length) return null;
  const d = el('div', null, 'dna'); d.setAttribute('aria-hidden', 'true');
  genes.forEach((g, i) => { const r = el('i'); r.style.setProperty('--i', String(i)); r.style.setProperty('--g', g.toFixed(3)); d.append(r); });
  return d;
}

const big = (x) => { try { return BigInt(x || 0); } catch (_) { return 0n; } };
const usdc = (raw) => (Number(raw) / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** pure: where an owned Spore stands. bets = this factory offers bets (v1.4+). Returns { steps: [{ key, label, state }], now, next }:
 *  state is 'done' | 'now' | 'todo'; `now` is the index of the current step; `next` the one thing to do (or that there is nothing to do).
 *  Every state comes from a field the keeper read (revealed, grown, picks, betAdmitted, betPerBet, solo, cash, asleep). */
export function progress(sp, { bets = false } = {}) {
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
  let next = key === 'dna' ? 'Next: nothing to do. It reads its DNA a few seconds after hatching.'
    : key === 'vaults' ? 'Next: nothing to do. It is creating its stock vaults (' + Math.min(k, n) + ' of ' + n + ').'
      : key === 'bets' ? 'Next: press Start it (one signature).'
        : key === 'pot' ? 'Next: nothing to do. It fills its bet pot from its own vaults' + (need > 0n ? ' (one bet: ' + usdc(need) + ').' : '.')
          : key === 'play' ? (sp.solo && sp.solo.busy ? 'Nothing to do: a solo bet is open now.' : 'Nothing to do: it bets by itself, within your caps.')
            : 'Nothing to do: it trades by itself.';
  if (sp.asleep) next = 'Asleep: it rests while it is down and wakes by itself.';
  return { steps, now, next };
}
/** the progress bar of a card: one segment per step, the name of the current one, the next thing to do */
export function progressBar(sp, opts) {
  const p = progress(sp, opts);
  const box = el('div', null, 'prog');
  const bar = el('ol', null, 'steps');
  for (const s of p.steps) { const li = el('li', null, s.state); li.title = s.label; li.append(el('span', s.label + (s.state === 'done' ? ' (done)' : s.state === 'now' ? ' (current step)' : ''), 'vh')); bar.append(li); }
  const cur = p.steps[p.now];
  const cap = el('p', null, 'stepNow'); cap.append(el('b', cur.label), el('span', ' · step ' + (p.now + 1) + ' of ' + p.steps.length));
  box.append(bar, cap, el('p', p.next, 'stepNext'));
  return box;
}

/** pure: the families read: every Spore with at least one parent among the Spores read -> { child, parents: [1 or 2] } */
export function families(spores) {
  const by = new Map((spores || []).map((s) => [low(s.address), s]));
  return (spores || []).map((child) => ({ child, parents: parentsOf(child, by) })).filter((f) => f.parents.length > 0);
}
/** the family tree: one row per child, its parents on the left, an arrow, the child. face(sp) draws a cube; name(sp) its short name.
 *  null when no child is read. */
export function familyTree(spores, { face, name }) {
  const fams = families(spores);
  if (!fams.length) return null;
  const node = (sp, role) => { const n = el('div', null, 'famNode'); n.append(face(sp), el('span', name(sp)), el('span', role, 'note')); return n; };
  const box = el('div', null, 'famList');
  for (const f of fams) {
    const row = el('div', null, 'fam'); row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Parents ' + f.parents.map(name).join(' and ') + ', child ' + name(f.child));
    const ps = el('div', null, 'famParents');
    f.parents.forEach((p, i) => { if (i) ps.append(el('span', '+', 'famSign')); ps.append(node(p, 'parent')); });
    row.append(ps, el('span', '→', 'famSign'), node(f.child, 'child'));
    box.append(row);
  }
  return box;
}

/** the first-visit tour (guide-tour.js cards: cible = the first VISIBLE selector is lit; none visible = the card is shown centred) */
const card = (cible, titre, texte) => Object.freeze({ cible, titre, texte });
export const TOUR_SPORE = Object.freeze([
  card(['#heroSpore', '#mine .spore', 'h1'], 'A Spore', 'A living block that invests on its own. Its face and its stocks come from its DNA, read from a future Base block.'),
  card(['#quick', '#how', '#hatchMore'], 'What it does', 'It picks its own stocks and trades around the clock. The full rules and every risk are under “How it works”.'),
  card(['#hatch', '#connect', '#hatchMore', '#hatchCard'], 'Hatch', 'Connect your wallet, choose an amount, tick the box, hatch. Your wallet signs; the money can be lost.'),
  card(['#mine .prog', '#mineCard', '#colonyCard'], 'Always the next step', 'Each of your Spores shows a progress bar and one line: what to do next, or that there is nothing to do.'),
  card(['#mine .stop', '#how', '#hatchCard'], 'The brake', 'One button on each Spore takes everything back to your wallet.'),
]);
export const KEY_TOUR_SPORE = 'tb.tour.vu.spore';
