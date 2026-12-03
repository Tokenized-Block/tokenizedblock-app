/* spore-atlas-view.js -- the DNA Atlas of a Spore on a page (spore.html, family.html): a folded box, filled when it is opened. Read only. */
import { geneCards, lookOf, paintCube } from './spore-look.js';
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = String(x); if (c) e.className = c; return e; };
/* what the replay does not cover: what that gene does instead */
export const ELSEWHERE = Object.freeze({ drift: 'when it rebalances', sleepAt: 'when it falls asleep', wakeAt: 'when it wakes up', breedHealth: 'when it feels ready for a child', mateLike: 'which partner it likes', weather: 'the side of its bets',
  tech: 'its looks', consumer: 'its looks', media: 'its looks', chips: 'its looks' });
/* its temperament is the name the contract gives to its pace: the trades a day each of its vaults may make at most (Spore.sol reveal()) */
export const PACE = Object.freeze(['Calm: each of its vaults may trade up to 12 times a day.', 'Balanced: each of its vaults may trade 13 to 30 times a day at most.', 'Nervous: each of its vaults may trade more than 30 times a day.']);
const pts = (n) => (n < 0 ? '−' : '+') + Math.abs(n).toFixed(2);
/** pure: the rows, the strongest gene first -> [{ key, label, text, impact, share, levels }] */
export function atlasRows(atlas, cards) {
  const c = new Map(cards.map((x) => [x.key, x])), max = Math.max(0.01, ...atlas.genes.map((g) => g.impact));
  return [...atlas.genes].sort((a, b) => b.impact - a.impact).map((g) => ({ ...g, label: (c.get(g.key) || {}).label || g.key, text: g.key === 'patience' ? 'with Sell loss, sets the cash it keeps aside' : (c.get(g.key) || {}).text || '', share: g.impact / max }));
}
/* the three genes it replays, in the words of a person: the question, what 0 % and 100 % mean */
export const ASK = Object.freeze({ sellLoss: ['When does it accept a loss?', 'Cuts early', 'Holds on', '#f472b6', 'Loss'], takeProfit: ['When does it take a profit?', 'Small gains', 'Big gains', '#5eead4', 'Profit'], patience: ['How much cash does it keep?', 'Less cash', 'More cash', '#a78bfa', 'Patience'] });
/** pure: the points of a gene's curve: the five replays and, at its own DNA, 0 by definition. A replay under 4 % away from its DNA gives way to it. */
export function curveOf(levels, own) { return [...levels.map((y, i) => ({ x: i / (levels.length - 1), y })).filter((p) => Math.abs(p.x - own) >= 0.04), { x: own, y: 0, own: true }].sort((a, b) => a.x - b.x); }
/** pure: a smooth line through the points that never goes past them */
export const pathOf = (p) => p.map((q, i) => { if (!i) return 'M' + q[0] + ',' + q[1]; const a = p[i - 1], m = Math.round((a[0] + q[0]) * 5) / 10; return 'C' + m + ',' + a[1] + ' ' + m + ',' + q[1] + ' ' + q[0] + ',' + q[1]; }).join(' ');
const CSS = '.atlas{margin:6px 0 12px;text-align:left}.atlas>summary{cursor:pointer;min-height:44px;width:fit-content;margin:0 0 0 auto;padding:0 18px;display:flex;align-items:center;font-size:14px;font-weight:650;color:#35d3f0;border:1px solid #35d3f0;border-radius:999px;list-style:none}.atlas>summary::-webkit-details-marker{display:none}.atlas[open]>summary{background:#0f2632;margin-bottom:12px}.atlas summary:focus-visible,.atlas .ao button:focus-visible{outline:2px solid #35d3f0;outline-offset:2px}'
  + '.atlas p{font-size:13px;line-height:1.45;color:#9cc3cf;margin:4px 0 8px}.atlas .at{font-size:18px;font-weight:700;color:#f2fbff;line-height:1.25;margin:0 0 2px}'
  + '.atlas .ao{display:flex;justify-content:space-around;align-items:center;gap:6px;min-height:106px;margin:4px 0 8px}.atlas .ao button{flex:none;border:2px solid var(--c);border-radius:50%;color:#f2fbff;background:radial-gradient(circle at 35% 28%,color-mix(in srgb,var(--c) 55%,#0a1b22),color-mix(in srgb,var(--c) 12%,#0a1b22) 72%);font:inherit;padding:0;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:pointer;opacity:.62;transition:transform .2s,opacity .2s}.atlas .ao button b{font-size:13px;font-weight:700;line-height:1.2}.atlas .ao button span{font-size:12px;font-variant-numeric:tabular-nums}.atlas .ao button[aria-pressed=true]{opacity:1;box-shadow:0 0 26px color-mix(in srgb,var(--c) 55%,transparent);transform:scale(1.05)}'
  + '.atlas .ac{background:#071820;border:1px solid #16323c;border-radius:16px;padding:14px 12px 10px}.atlas .aq{font-size:16px;font-weight:700;color:#f2fbff;margin:0}.atlas .av{color:var(--c);font-weight:650;margin:2px 0 6px}.atlas .lg{display:flex;gap:14px;font-size:12px;margin:0 0 4px}.atlas .lg .u{color:#5eead4}.atlas .lg .d{color:#fb7185}.atlas .aw{position:relative}.atlas .aw>svg{display:block;width:100%;height:auto;overflow:visible}.atlas .aw text{font-size:12px;font-weight:700;paint-order:stroke;stroke:#071820;stroke-width:4px}.atlas .aw .me{position:absolute;width:46px;height:46px;transform:translate(-50%,-92%);filter:drop-shadow(0 4px 10px #000)}.atlas .aw .me .spore{position:relative;width:46px;height:46px;min-width:0;margin:0;padding:0}.atlas .aw .me .spore .cube{position:absolute;inset:0;width:46px;height:46px}.atlas .aw .me .g,.atlas .aw .me .sh{display:none}.atlas .ae{display:flex;justify-content:space-between;font-size:12px;color:#9cc3cf;margin-top:4px}'
  + '.atlas .ad{margin-top:10px}.atlas .ad summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-size:13px;color:#9cc3cf;text-decoration:underline;text-underline-offset:3px;list-style:none}.atlas .ad summary::-webkit-details-marker{display:none}';
const NS = 'http://www.w3.org/2000/svg', sv = (t, o) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(o)) e.setAttribute(k, v); return e; };
const open = new Set(), kept = new Map(), chosen = new Map(), how = new Set();
let serial = 0;
/* one gene: zero is its life with its own DNA, above it did better in that past, below worse; its cube sits at its own DNA */
function chart(r, own, top, sp, by) {
  const X0 = 24, X1 = 296, Y = 80, A = 50, id = 'atl' + (++serial), P = curveOf(r.levels, own).map((p) => ({ ...p, px: Math.round((X0 + p.x * (X1 - X0)) * 10) / 10, py: Math.round((Y - (p.y / top) * A) * 10) / 10 }));
  const w = el('div', null, 'aw'), s = sv('svg', { viewBox: '0 14 320 136', role: 'img', 'aria-label': r.label + ' set to 0, 25, 50, 75 and 100 %: ' + r.levels.map((v) => pts(v)).join(', ') + ' points on its 30-day result' }), line = pathOf(P.map((p) => [p.px, p.py]));
  const defs = sv('defs', {}); for (const [k, y, h] of [['u', 0, Y], ['d', Y, 160 - Y]]) { const cp = sv('clipPath', { id: id + k }); cp.append(sv('rect', { x: 0, y, width: 320, height: h })); defs.append(cp); }
  s.append(defs); const area = line + ' L' + P[P.length - 1].px + ',' + Y + ' L' + P[0].px + ',' + Y + ' Z';
  for (const [k, c] of [['u', '#5eead4'], ['d', '#fb7185']]) { s.append(sv('path', { d: area, fill: c, 'fill-opacity': 0.3, 'clip-path': 'url(#' + id + k + ')' }), sv('path', { d: line, fill: 'none', stroke: c, 'stroke-width': 4, 'stroke-linecap': 'round', 'clip-path': 'url(#' + id + k + ')' })); }
  s.append(sv('line', { x1: 8, x2: 312, y1: Y, y2: Y, stroke: '#9cc3cf', 'stroke-opacity': 0.5, 'stroke-dasharray': '3 5' }));
  const real = P.filter((p) => !p.own), hi = real.reduce((a, p) => (p.y > a.y ? p : a), real[0]), lo = real.reduce((a, p) => (p.y < a.y ? p : a), real[0]);
  for (const p of real) { const c = p.y > 0 ? '#5eead4' : p.y < 0 ? '#fb7185' : '#9cc3cf'; s.append(sv('circle', { cx: p.px, cy: p.py, r: 5, fill: '#071820', stroke: c, 'stroke-width': 3 }));
    if ((p === hi && p.y > 0) || (p === lo && p.y < 0)) { const t = sv('text', { x: p.px, y: p.py + (p.y > 0 ? -12 : 22), fill: c, 'text-anchor': 'middle' }); t.textContent = pts(p.y); s.append(t); } }
  const me = el('div', null, 'me'), f = el('div', null, 'spore'), m = P.find((p) => p.own); paintCube(f, lookOf(sp, by)); me.append(f); me.setAttribute('aria-hidden', 'true'); me.style.left = m.px / 3.2 + '%'; me.style.top = (Y - 14) / 1.36 + '%';
  w.append(s, me); return w;
}
function fill(box, sp, a, by) {
  const who = String(sp.address).toLowerCase(), cards = geneCards(sp), rows = atlasRows(a, cards), top = Math.max(0.01, ...rows.flatMap((r) => r.levels.map(Math.abs))), g = sp.genome || {};
  const now = { sellLoss: 'Today: sells at −' + g.sellLossPct + ' %', takeProfit: 'Today: sells at +' + g.takeProfitPct + ' %', patience: 'Today: ' + Math.round(g.cashReserveBps / 100) + ' % in cash' };
  const orbs = el('div', null, 'ao'), panel = el('div', null, 'ac');
  const show = (key) => {
    const r = rows.find((x) => x.key === key) || rows[0], [q, l, h, c] = ASK[r.key], ends = el('div', null, 'ae'); chosen.set(who, r.key);
    for (const b of orbs.children) b.setAttribute('aria-pressed', String(b.dataset.k === r.key));
    panel.style.setProperty('--c', c); const lg = el('p', null, 'lg'); lg.append(el('b', '▲ did better', 'u'), el('b', '▼ did worse', 'd')); ends.append(el('span', '← ' + l), el('span', h + ' →'));
    panel.replaceChildren(el('p', q, 'aq'), el('p', /undefined|NaN/.test(now[r.key]) ? r.text : now[r.key], 'av'), lg, chart(r, (cards.find((x) => x.key === r.key) || {}).value || 0, top, sp, by), ends);
  };
  for (const r of rows) { const b = el('button'), d = Math.round(66 + 28 * r.share); b.type = 'button'; b.dataset.k = r.key; b.style.cssText = 'width:' + d + 'px;height:' + d + 'px;--c:' + ASK[r.key][3]; b.append(el('b', ASK[r.key][4]), el('span', r.impact.toFixed(2))); b.setAttribute('aria-label', r.label + ', moves its result by ' + r.impact.toFixed(2) + ' points'); b.onclick = () => show(r.key); orbs.append(b); }
  const d = el('details', null, 'ad'), other = Object.entries(ELSEWHERE).filter(([k]) => cards.some((c) => c.key === k)).reduce((m, [k, v]) => m.set(v, [...(m.get(v) || []), cards.find((c) => c.key === k).label]), new Map());
  d.append(el('summary', 'How to read it'), el('p', 'The bigger the bubble, the more that gene moves its 30-day result, in points, up or down. The cube is this Spore with its own DNA. Each dot is the same life with that one gene set to 0, 25, 50, 75 or 100 %: above the line it did better, below it did worse.'),
    el('p', a.lives + ' past periods of 30 days of ' + a.stocks.join(', ') + ', hourly prices from ' + a.from + ' to ' + a.to + ', 0.1 % cost a trade; no bets, gifts, paid reads or network fees.' + (a.noPrices.length ? ' No past prices for ' + a.noPrices.join(', ') + '.' : '')),
    el('p', 'Its other genes set something else: ' + [...other].map(([v, l]) => l.join(', ') + ' (' + v + ')').join(' · ') + '.'), ...(PACE[sp.temperament] ? [el('p', PACE[sp.temperament] + ' That limit comes from its DNA too.')] : []));
  d.open = how.has(who); d.addEventListener('toggle', () => { if (d.open) how.add(who); else how.delete(who); });
  box.replaceChildren(el('p', 'What shapes its life?', 'at'), el('p', 'One gene changed, the same past replayed. Tap a gene.'), orbs, panel, el('p', 'The past, not a forecast.'), d);
  show(chosen.get(who) || rows[0].key);
}
/** the folded box of one Spore, or null before its DNA is read */
export function atlasBox(sp, by = null) {
  if (!sp || !sp.revealed || !sp.dna) return null;
  if (!document.getElementById('atlasCss')) { const s = el('style', CSS); s.id = 'atlasCss'; document.head.append(s); }
  const who = String(sp.address).toLowerCase(), d = el('details', null, 'atlas'), box = el('div'); d.append(el('summary', 'DNA Atlas'), box);
  const load = async (n = 0) => {
    if (kept.has(who)) { fill(box, sp, kept.get(who), by); return; }
    if (!n) box.replaceChildren(el('p', 'Replaying its life, gene by gene…'));
    try { const j = await fetch('/api/spores/atlas?who=' + who, { cache: 'no-store' }).then((r) => r.json());
      if (j.ok && j.ready && j.atlas) { kept.set(who, j.atlas); fill(box, sp, j.atlas, by); return; }
      if (j.ok && j.ready) { box.replaceChildren(el('p', 'No past prices for its stocks.')); return; } } catch (_) { /* asked again below */ }
    if (n < 30 && d.open) setTimeout(() => load(n + 1), 2000); else box.replaceChildren(el('p', 'Not read. Close and open it again.'));
  };
  d.addEventListener('toggle', () => { if (d.open) { open.add(who); load(); } else open.delete(who); });
  if (open.has(who)) d.open = true;
  return d;
}
