/* spore-atlas-view.js -- the DNA Atlas of a Spore on a page (spore.html, family.html): a folded box, filled when it is opened. Read only. */
import { geneCards } from './spore-look.js';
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
const CSS = '.atlas{margin:6px 0 12px;text-align:left}.atlas summary{cursor:pointer;min-height:44px;width:fit-content;margin:0 0 0 auto;padding:0 18px;display:flex;align-items:center;font-size:14px;font-weight:650;color:#35d3f0;border:1px solid #35d3f0;border-radius:999px;list-style:none}.atlas summary::-webkit-details-marker{display:none}.atlas[open] summary{background:#0f2632;margin-bottom:10px}.atlas summary:focus-visible{outline:2px solid #35d3f0;outline-offset:2px}.atlas .ag{margin:0 0 14px}.atlas .ah{display:flex;justify-content:space-between;gap:8px;font-size:14px}.atlas .ah span{font-variant-numeric:tabular-nums;white-space:nowrap}.atlas .ab{height:8px;border-radius:8px;background:#16323c;overflow:hidden;margin:5px 0}.atlas .ab i{display:block;height:100%;border-radius:8px;background:linear-gradient(90deg,#35d3f0,#f472b6)}.atlas .al{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px;margin-top:6px}.atlas .al div{background:#0f2632;border-radius:6px;padding:4px 0;text-align:center;font-size:11px;line-height:1.35;color:#9cc3cf;font-variant-numeric:tabular-nums}.atlas .al b{display:block;font-weight:600}.atlas .al .p{color:#5eead4}.atlas .al .m{color:#fca5a5}.atlas p{font-size:13px;line-height:1.45;color:#9cc3cf;margin:4px 0 8px}';
const open = new Set(), kept = new Map();
function fill(box, sp, a) {
  box.replaceChildren();
  const cards = geneCards(sp), head = el('p', 'Change one gene, replay its life, see what moves. Each gene alone, over ' + a.lives + ' past periods of 30 days of ' + a.stocks.join(', ') + '.'); box.append(head);
  for (const r of atlasRows(a, cards)) {
    const g = el('div', null, 'ag'), h = el('div', null, 'ah'), bar = el('div', null, 'ab'), i = el('i'), l = el('div', null, 'al');
    h.append(el('b', r.label), el('span', 'moves it by ' + r.impact.toFixed(2) + ' pts')); i.style.width = Math.round(r.share * 100) + '%'; bar.append(i); bar.setAttribute('aria-hidden', 'true');
    r.levels.forEach((v, k) => { const d = el('div', k * 25 + ' %'); d.append(el('b', pts(v), v < 0 ? 'm' : v > 0 ? 'p' : null)); l.append(d); });
    g.append(h, bar, el('p', r.text), l); box.append(g);
  }
  const other = Object.entries(ELSEWHERE).filter(([k]) => cards.some((c) => c.key === k)).reduce((m, [k, v]) => m.set(v, [...(m.get(v) || []), cards.find((c) => c.key === k).label]), new Map());
  box.append(el('p', 'Other genes set something this replay does not cover: ' + [...other].map(([v, l]) => l.join(', ') + ' (' + v + ')').join(' · ') + '.'));
  if (PACE[sp.temperament]) box.append(el('p', PACE[sp.temperament] + ' That limit comes from its DNA too.'));
  box.append(el('p', 'pts = points of its 30-day result, up or down on average; under it, that gene set at 0 to 100 %, against its own DNA. Past hourly prices, ' + a.from + ' to ' + a.to + ', 0.1 % cost a trade; no bets, gifts, paid reads or network fees. The past, not a forecast.' + (a.noPrices.length ? ' No past prices for ' + a.noPrices.join(', ') + '.' : '')));
}
/** the folded box of one Spore, or null before its DNA is read */
export function atlasBox(sp) {
  if (!sp || !sp.revealed || !sp.dna) return null;
  if (!document.getElementById('atlasCss')) { const s = el('style', CSS); s.id = 'atlasCss'; document.head.append(s); }
  const who = String(sp.address).toLowerCase(), d = el('details', null, 'atlas'), box = el('div'); d.append(el('summary', 'DNA Atlas'), box);
  const load = async (n = 0) => {
    if (kept.has(who)) { fill(box, sp, kept.get(who)); return; }
    if (!n) box.replaceChildren(el('p', 'Replaying its life, gene by gene…'));
    try { const j = await fetch('/api/spores/atlas?who=' + who, { cache: 'no-store' }).then((r) => r.json());
      if (j.ok && j.ready && j.atlas) { kept.set(who, j.atlas); fill(box, sp, j.atlas); return; }
      if (j.ok && j.ready) { box.replaceChildren(el('p', 'No past prices for its stocks.')); return; } } catch (_) { /* asked again below */ }
    if (n < 30 && d.open) setTimeout(() => load(n + 1), 2000); else box.replaceChildren(el('p', 'Not read. Close and open it again.'));
  };
  d.addEventListener('toggle', () => { if (d.open) { open.add(who); load(); } else open.delete(who); });
  if (open.has(who)) d.open = true;
  return d;
}
