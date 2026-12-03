/* spore-family.js -- 2026-12-01 (Phil: "add a visual part to show the family tree, see whether they interact inside the family, and see
 *   the transactions between them live, to follow the family"). The "Your family" panel of spore.html.
 *     familyGraph()  pure: the connected wallet's Spores and their relations, from what /api/spores says of each Spore:
 *                    sibling  = two Spores of the same SOLE owner (dotted), chained in the order read;
 *                    parent   = a Spore listed in a child's `owners` (a child's owners are its two parent Spores) (solid);
 *                    upgraded = an old body -> the body it moved to (`movedTo`) (faded).
 *     kinLayout()    pure: where each node sits for a given width (generations stacked top to bottom, a row wraps when it is too long,
 *                    an upgraded body sits right above the body it became): 375 px gets 3 per row, never a horizontal scroll.
 *     familyFeed()   pure: the lines of the server's `feed` (what the keepers got included since the last restart) that concern this family.
 *     feedLine()     pure: one line in plain words. The words say what the TRANSACTION did, never why.
 *     marks()        pure: what is FRESH (FRESH_MS) and so lit on the graph: a gift between two members, a revive, a birth, any move.
 *     kinPanel() / kinFeed()  the drawing (DOM); the page gives the face, the short name and the value line of a Spore.
 *   Nothing here reads the chain or a wallet; no host is named except the Basescan link of a transaction (a link, never fetched). */
const low = (x) => String(x == null ? '' : x).toLowerCase();
const ADR = /^0x[0-9a-f]{40}$/, HASH = /^0x[0-9a-f]{64}$/;
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; };
const sv = (tag, cls, attrs = {}) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); if (cls) e.setAttribute('class', cls); for (const k of Object.keys(attrs)) e.setAttribute(k, String(attrs[k])); return e; };

/** how long a transaction stays lit on the graph after its inclusion */
export const FRESH_MS = 120000;
/** how many lines the list shows */
export const FEED_SHOWN = 30;
export const edgeKey = (a, b) => [low(a), low(b)].sort().join('|');

/** pure: the family of `owner` among the Spores read.
 *  -> { nodes: [{ address, sp, role: 'mine' | 'old' | 'child' | 'partner', gen }], edges: [{ from, to, kind: 'sibling' | 'parent' | 'upgraded' }] }
 *  mine = a Spore this wallet owns; old = one it owns that moved to a new body; child = a descendant of one of them; partner = the other
 *  parent of such a child, when it is not already in the family (another person's Spore: shown, never counted as a sibling). */
export function familyGraph(spores, owner) {
  const all = (spores || []).filter((s) => s && ADR.test(low(s.address))), me = low(owner);
  /* 2026-12-02: a child's owners are its parents' bodies, also after a parent was upgraded: the parent's newest body stands for the old one,
   *   else the child left the family as soon as both parents moved */
  const moved = new Map(all.filter((s) => s.movedTo).map((s) => [low(s.address), low(s.movedTo)]));
  const heir = (a) => { let x = a; for (let i = 0; i < 8 && moved.has(x); i++) x = moved.get(x); return x; };
  const own = (s) => (s.owners || []).map((a) => heir(low(a)));
  const nodes = new Map(), edges = [];
  if (!ADR.test(me)) return { nodes: [], edges };
  /* 01/12 (Phil: "do not add the upgraded ones"): an old body that moved is not drawn; its new body stands for it */
  for (const sp of all) if (own(sp).includes(me) && !sp.movedTo) nodes.set(low(sp.address), { address: low(sp.address), sp, role: 'mine', gen: 0 });
  if (!nodes.size) return { nodes: [], edges };
  /* descendants, generation after generation (a child's owners are Spores); 8 passes bound a malformed loop */
  for (let pass = 0, grew = true; grew && pass < 8; pass++) {
    grew = false;
    for (const sp of all) {
      const a = low(sp.address); if (nodes.has(a) || sp.movedTo) continue;   /* 2026-12-02: an upgraded CHILD is drawn once too, by its new body */
      const ps = own(sp).filter((p) => nodes.has(p) && nodes.get(p).role !== 'partner');
      if (!ps.length) continue;
      nodes.set(a, { address: a, sp, role: 'child', gen: Math.max(...ps.map((p) => nodes.get(p).gen)) + 1 }); grew = true;
    }
  }
  const by = new Map(all.map((s) => [low(s.address), s]));
  for (const n of [...nodes.values()]) {
    if (n.role !== 'child') continue;
    for (const p of own(n.sp)) if (!nodes.has(p) && by.has(p)) nodes.set(p, { address: p, sp: by.get(p), role: 'partner', gen: Math.max(0, n.gen - 1) });
  }
  for (const n of nodes.values()) {
    if (n.role === 'old' && nodes.has(low(n.sp.movedTo))) edges.push({ from: n.address, to: low(n.sp.movedTo), kind: 'upgraded' });
    if (n.role === 'child') for (const p of own(n.sp)) if (nodes.has(p)) edges.push({ from: p, to: n.address, kind: 'parent' });
  }
  /* siblings: the living Spores this wallet owns ALONE (a co-owned Spore is not a sibling: the same rule as the keeper's decideFamily) */
  /* the order drawn: the wallet's Spores that have a child come last among its own, so on a narrow screen (a row wraps, its last row
   *   is the full one) two parents stand side by side, right above their child */
  const parent = new Set(edges.filter((e) => e.kind === 'parent').map((e) => e.from)), list = [...nodes.values()];
  const mine = list.filter((n) => n.role === 'mine'), ordered = [...list.filter((n) => n.role === 'old'), ...mine.filter((n) => !parent.has(n.address)), ...mine.filter((n) => parent.has(n.address)), ...list.filter((n) => n.role !== 'old' && n.role !== 'mine')];
  const sole = ordered.filter((n) => n.role === 'mine' && own(n.sp).length === 1);
  for (let i = 1; i < sole.length; i++) edges.push({ from: sole[i - 1].address, to: sole[i].address, kind: 'sibling' });
  return { nodes: ordered, edges };
}

/* ---------------------------------------------------------------- v1.8 (2026-12-01, Phil: "a child grows up") */
/** the adult value a child grows toward (spore.js ADULT_VALUE: 15 USDC), raw USDC */
export const ADULT_USDC = 15000000n;
const big = (x) => { try { return BigInt(x == null ? 0 : x); } catch (_) { return 0n; } };
/** pure: a Spore's value as /api/spores gives it (its cash + each vault's value at its price, its USDC when unpriced) */
export function spValue(sp) {
  let v = big(sp && sp.cash);
  for (const x of (sp && sp.vaults) || []) v += big(x.priced ? x.value : x.usdc);
  return v;
}
/** pure: its stage as the page shows it: the keeper's (sp.stage), else egg / adult (hatched) / young (a child under 15 USDC) / adult.
 *  -> { stage, child, value, adultAt, pct (0..100, toward 15 USDC), line ('Growing up: $3.38 / 15 USDC'; '' once adult) } */
export function growth(sp, spores = []) {
  const known = new Set((spores || []).map((s) => low(s && s.address)));
  const child = !!sp && (sp.isChild === true || (sp.isChild !== false && (sp.owners || []).map(low).some((o) => known.has(o))));
  const value = spValue(sp || {}), adultAt = big(sp && sp.adultAt) > 0n ? big(sp.adultAt) : ADULT_USDC;
  let stage = sp && ['egg', 'baby', 'young', 'adult'].includes(sp.stage) ? sp.stage : null;
  if (!stage) stage = !sp || !sp.revealed ? 'egg' : !child ? 'adult' : value >= adultAt ? 'adult' : 'young';
  const pct = Math.max(0, Math.min(100, Math.floor(Number((value * 1000n) / adultAt) / 10)));
  const usd = (raw) => (Number(raw) / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const line = child && (stage === 'baby' || stage === 'young') ? 'Growing up: $' + usd(value) + ' / ' + Number(adultAt) / 1e6 + ' USDC' : '';
  return { stage, child, value, adultAt, pct, line };
}
/** pure: the Spores the cards of this wallet show: the ones it owns (not moved), then their descendants (a child's owners are its two
 *  parent Spores: it belongs to the family, though the wallet cannot sign for it), in the order of the family graph */
export function familyCards(spores, owner) {
  return familyGraph(spores, owner).nodes.filter((n) => n.role === 'mine' || n.role === 'child').map((n) => n.sp);
}

/** pure: where each node sits. -> { width, height, cols, pos: Map(address -> { x, y }) }, x / y = the centre of its face, in px.
 *  One band per generation, top to bottom; a band wraps after `cols` nodes; the first old body of a Spore sits right above it. */
export function kinLayout(graph, width, { cell = 100, rowH = 142, top = 40, foot = 84 } = {}) {
  const W = Math.max(cell, Math.floor(Number(width) || 0)), cols = Math.max(1, Math.floor(W / cell));
  const pos = new Map(), nodes = (graph && graph.nodes) || [], has = new Set(nodes.map((n) => n.address));
  const above = new Map(), loose = [];
  for (const n of nodes) { if (n.role !== 'old') continue; const t = low(n.sp.movedTo); if (has.has(t) && !above.has(t)) above.set(t, n); else loose.push(n); }
  const gens = [...new Set(nodes.map((n) => n.gen))].sort((a, b) => a - b);
  let y = top, first = true;
  for (const g of gens) {
    const inGen = nodes.filter((n) => n.gen === g && n.role !== 'old');
    const row = [...inGen.filter((n) => n.role !== 'partner'), ...inGen.filter((n) => n.role === 'partner'), ...(g === 0 ? loose : [])];
    /* a row too long wraps; its LAST row is the full one (the first takes what is left over) */
    for (let i = 0, n = row.length % cols || cols; i < row.length; i += n, n = cols) {
      let chunk = row.slice(i, i + n); const slot = Math.min(W / chunk.length, 200);
      let xs = chunk.map((_, j) => Math.round(W / 2 + (j - (chunk.length - 1) / 2) * slot));
      if (g > 0) {
        /* a child sits under the middle of its parents when they are placed; then the row is spread so no two nodes touch or leave the box */
        const want = chunk.map((n, j) => { const ps = (n.sp.owners || []).map(low).map((p) => pos.get(p)).filter(Boolean); return ps.length ? Math.round(ps.reduce((s, p) => s + p.x, 0) / ps.length) : xs[j]; });
        const order = chunk.map((_, j) => j).sort((p, q) => want[p] - want[q]), half = Math.ceil(cell / 2), out = [];
        order.forEach((j, k) => { out[k] = Math.max(want[j], k ? out[k - 1] + cell : half); });
        for (let k = out.length - 1, lim = W - half; k >= 0; k--, lim -= cell) out[k] = Math.min(out[k], lim);
        chunk = order.map((j) => chunk[j]); xs = out;
      }
      const olds = chunk.map((n) => above.get(n.address) || null);
      if (!first) y += rowH;
      if (olds.some(Boolean)) { olds.forEach((o, j) => { if (o) pos.set(o.address, { x: xs[j], y }); }); y += rowH; }
      chunk.forEach((n, j) => pos.set(n.address, { x: xs[j], y }));
      first = false;
    }
  }
  return { width: W, height: nodes.length ? y + foot : 0, cols, pos };
}

/** raw USDC (6 decimals) in words: 2 decimals, up to 4 under one cent; '' when not a number */
export function usdcWords(raw) {
  if (raw == null || !/^\d+$/.test(String(raw))) return '';
  const n = Number(BigInt(String(raw))) / 1e6;
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 0.01 ? 4 : 2 });
}

/** pure: one transaction in plain words. name(address) = the short name the page shows. The words say what the transaction did. */
export function feedLine(ev, name = (a) => a) {
  const who = 'Spore ' + name(low(ev && ev.body)), other = ev && ADR.test(low(ev.to)) ? 'Spore ' + name(low(ev.to)) : null;
  const amt = usdcWords(ev && ev.amount), usdc = amt ? amt + ' USDC' : '';
  switch (ev && ev.kind) {
    /* v1.8 (a child grows up): a parent's daily gift to its growing child, and the child gathering its money into the stocks it keeps */
    case 'nurture': return who + ' fed its child' + (other ? ' ' + other : '') + (usdc ? ' ' + usdc : '');
    case 'growPull': return who + (usdc ? ' took ' + usdc + ' out of a stock too small to trade' : ' took money out of a stock too small to trade');
    case 'growFeed': return who + (usdc ? ' put ' + usdc + ' into a stock it keeps, to grow up' : ' put money into a stock it keeps, to grow up');
    case 'familyGive': return who + ' gave ' + (usdc || 'USDC') + (other ? ' to ' + other : ' to a member of its family');
    case 'makePurse': return who + ' made its purse';
    case 'fundPurse': return who + (usdc ? ' put ' + usdc + ' in its purse' : ' filled its purse');
    /* v1.9: why it bought it ("META, before a bet up"), when the keeper said */
    case 'approvePayment': return who + (usdc ? ' paid ' + usdc + ' to read the news' : ' paid to read the news') + (ev.why ? ' on ' + String(ev.why).slice(0, 80) : '');
    case 'payGas': return who + (usdc ? ' set aside ' + usdc + ' for its network fees' : ' set money aside for its network fees');
    case 'collect': return who + (usdc ? ' paid ' + usdc + ' for its network fees' : ' paid its network fees');
    case 'revive': return who + ' revived';
    case 'breed': return who + ' had a child' + (other ? ' with ' + other : '');
    case 'reveal': return who + ' read its DNA';
    case 'grow': return who + ' grew a stock vault';
    case 'feed': return who + (usdc ? ' put ' + usdc + ' into a stock' : ' added to a stock');
    case 'pull': return who + (usdc ? ' took ' + usdc + ' out of a stock' : ' took money out of a stock');
    /* v1.7 (the Spore's own wallet): a sale for cash, the cash taken out for a family need, and the surplus put back to be bought again */
    case 'liquiditySell': return who + (usdc ? ' sold ' + usdc + ' of a stock to free cash' : ' sold part of a stock to free cash');
    case 'cashPull': return who + (usdc ? ' took ' + usdc + ' out of a stock to free cash' : ' took cash out of a stock');
    case 'buyBack': return who + (usdc ? ' put ' + usdc + ' back into a stock to buy back' : ' put money back into a stock to buy back');
    case 'sleep': return who + ' went to rest';
    case 'wake': return who + ' woke up';
    case 'bet': return who + (usdc ? ' placed a bet of ' + usdc : ' placed a bet');
    case 'claim': return who + ' collected a bet';
    case 'predict': return who + ' asked a price question';
    case 'soloFund': return who + (usdc ? ' set ' + usdc + ' aside for a trade' : ' set money aside for a trade');
    case 'soloBuy': return who + ' bought a stock';
    case 'soloSell': return who + ' sold a stock';
    case 'soloClose': return who + ' closed a trade';
    default: return who + ' made a move';
  }
}

/** pure: the lines of `feed` that concern this family (its body or its recipient is a node), newest first, FEED_SHOWN at most.
 *  A line without a well-formed hash, date or body is dropped (its link is built from the hash). */
export function familyFeed(feed, graph, max = FEED_SHOWN) {
  const has = new Set(((graph && graph.nodes) || []).map((n) => n.address));
  return (Array.isArray(feed) ? feed : [])
    .filter((e) => e && HASH.test(low(e.hash)) && Number.isFinite(Date.parse(e.at)) && ADR.test(low(e.body)) && (has.has(low(e.body)) || has.has(low(e.to))))
    .map((e) => ({ ...e, hash: low(e.hash), body: low(e.body), to: ADR.test(low(e.to)) ? low(e.to) : null, inside: has.has(low(e.body)) && has.has(low(e.to)) }))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, max);
}

/** pure: how long ago, in words */
export function ago(atMs, nowMs) {
  const s = Math.max(0, Math.round((nowMs - atMs) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago';
  if (s < 86400) return Math.round(s / 3600) + ' h ago';
  return Math.round(s / 86400) + ' d ago';
}

/** pure: what is fresh (included less than FRESH_MS ago) and so lit on the graph.
 *  -> { gifts: [{ from, to, amount, hash }], revived: Set, born: Set (the child of a fresh breed), acted: Set, until (ms: the first expiry, or 0) } */
export function marks(events, graph, nowMs) {
  const nodes = (graph && graph.nodes) || [], has = new Set(nodes.map((n) => n.address));
  const out = { gifts: [], revived: new Set(), born: new Set(), acted: new Set(), until: 0 };
  for (const e of events || []) {
    const at = Date.parse(e.at), age = nowMs - at;
    if (!(age < FRESH_MS) || age < -FRESH_MS) continue;
    out.until = out.until ? Math.min(out.until, at + FRESH_MS) : at + FRESH_MS;
    if (has.has(e.body)) out.acted.add(e.body);
    if ((e.kind === 'familyGive' || e.kind === 'nurture') && has.has(e.body) && has.has(e.to) && !out.gifts.some((g) => g.from === e.body && g.to === e.to)) out.gifts.push({ from: e.body, to: e.to, amount: e.amount ?? null, hash: e.hash });
    if (e.kind === 'revive' && has.has(e.body)) out.revived.add(e.body);
    if (e.kind === 'breed') for (const n of nodes) { const o = (n.sp.owners || []).map(low); if (n.role === 'child' && o.includes(e.body) && (!e.to || o.includes(e.to))) out.born.add(n.address); }
  }
  return out;
}

/** the graph, drawn: an SVG of the links under the nodes (each node: the Spore's face, its short name, its value line).
 *  opts: face(sp) -> element, name(address) -> text, label(node) -> text, reduced (no particle), pick(node) (a node was pressed). */
export function kinPanel(graph, layout, mk, { face, name, label, reduced = false, pick = null, grow = null }) {
  const box = el('div', null, 'kinGraph'); box.style.height = layout.height + 'px';
  const svg = sv('svg', 'kinLinks', { viewBox: '0 0 ' + layout.width + ' ' + layout.height, width: layout.width, height: layout.height, 'aria-hidden': 'true', focusable: 'false' });
  const lit = new Set(mk.gifts.map((g) => edgeKey(g.from, g.to)));
  for (const b of mk.born) for (const e of graph.edges) if (e.kind === 'parent' && e.to === b) lit.add(edgeKey(e.from, e.to));
  /* 2026-12-04 (Phil: "simpler links to read"): parents and children drawn like a family tree, not as curves: the two parents joined by a
   *   line between their faces, one line down from its middle to a bar over their children, and one short line down to each child. A
   *   line to a child lights up when it was just born or helped. Siblings and upgrades are drawn as before. */
  const kidsOf = new Map();
  for (const e of graph.edges) if (e.kind === 'parent') { const k = kidsOf.get(e.to) || []; k.push(e.from); kidsOf.set(e.to, k); }
  const couples = new Map();
  for (const [kid, ps] of kidsOf) { const key = [...new Set(ps)].sort().join('|'); const c = couples.get(key) || { ps: [...new Set(ps)].sort(), kids: [] }; c.kids.push(kid); couples.set(key, c); }
  const joined = new Set();
  for (const c of couples.values()) {
    const P = c.ps.map((p) => layout.pos.get(p)).filter(Boolean), K = c.kids.map((k) => [k, layout.pos.get(k)]).filter(([, p]) => p);
    if (!P.length || !K.length) continue;
    const top = Math.max(...P.map((p) => p.y)), low_ = Math.min(...K.map(([, p]) => p.y));
    if (low_ - top <= 8) { for (const [k, q] of K) for (const p of c.ps) { const a2 = layout.pos.get(p); if (a2) { const sg = a2.x <= q.x ? 1 : -1; svg.append(sv('line', 'kE parent' + (lit.has(edgeKey(p, k)) ? ' lit' : ''), { x1: a2.x + sg * 36, y1: a2.y, x2: q.x - sg * 36, y2: q.y })); } } continue; }
    let sx, sy;
    if (P.length === 2 && Math.abs(P[0].y - P[1].y) < 8) {
      const [l, r] = P[0].x <= P[1].x ? P : [P[1], P[0]];
      svg.append(sv('line', 'kE couple', { x1: l.x + 36, y1: l.y, x2: r.x - 36, y2: r.y })); joined.add(edgeKey(c.ps[0], c.ps[1]));
      sx = (l.x + r.x) / 2; sy = l.y;
    } else { sx = P[0].x; sy = P[0].y + 78; }
    const bar = low_ - 36 - 16, xs = K.map(([, q]) => q.x), anyLit = K.some(([k]) => c.ps.some((p) => lit.has(edgeKey(p, k))));
    svg.append(sv('line', 'kE parent' + (anyLit ? ' lit' : ''), { x1: sx, y1: sy, x2: sx, y2: bar }));
    const x0 = Math.min(sx, ...xs), x1 = Math.max(sx, ...xs);
    if (x1 - x0 > 1) svg.append(sv('line', 'kE parent', { x1: x0, y1: bar, x2: x1, y2: bar }));
    for (const [k, q] of K) {
      const on = c.ps.some((p) => lit.has(edgeKey(p, k)));
      if (on && Math.abs(q.x - sx) > 1) svg.append(sv('line', 'kE parent lit', { x1: sx, y1: bar, x2: q.x, y2: bar }));
      svg.append(sv('line', 'kE parent' + (on ? ' lit' : ''), { x1: q.x, y1: bar, x2: q.x, y2: q.y - 36 }));
    }
  }
  for (const e of graph.edges) {
    if (e.kind === 'parent' || (e.kind === 'sibling' && joined.has(edgeKey(e.from, e.to)))) continue;
    const a = layout.pos.get(e.from), b = layout.pos.get(e.to); if (!a || !b) continue;
    const cls = 'kE ' + e.kind + (lit.has(edgeKey(e.from, e.to)) ? ' lit' : '');
    /* a link never crosses a name: between two rows it leaves under the upper node's lines and lands above the lower one's face; on one
     *   row it runs from face to face */
    const [u, d] = a.y <= b.y ? [a, b] : [b, a];
    if (d.y - u.y > 8) { const y1 = u.y + 78, y2 = d.y - 36, m = (y1 + y2) / 2; svg.append(sv('path', cls, { d: 'M' + u.x + ' ' + y1 + ' C' + u.x + ' ' + m + ' ' + d.x + ' ' + m + ' ' + d.x + ' ' + y2 })); }
    else { const s = a.x <= b.x ? 1 : -1; svg.append(sv('line', cls, { x1: a.x + s * 36, y1: a.y, x2: b.x - s * 36, y2: b.y })); }
  }
  /* a fresh gift (2026-12-04, Phil: "someone who does not know cannot read it"): no more arc with a small amount on it, crossing the links.
   *   The line between them lights up (above), a dot runs straight from the giver's face to the receiver's (unless reduced motion), and the
   *   receiver wears a bubble "+$0.10" on its face's corner: who got what, readable at a glance */
  const got = new Map();
  for (const g of mk.gifts) {
    const a = layout.pos.get(g.from), b = layout.pos.get(g.to); if (!a || !b) continue;
    if (!reduced) { const d = 'M' + a.x + ' ' + a.y + ' L' + b.x + ' ' + b.y, dot = sv('circle', 'kDot', { r: 5 }); dot.append(sv('animateMotion', null, { dur: '1.6s', repeatCount: 'indefinite', path: d, calcMode: 'spline', keyTimes: '0;1', keySplines: '0.4 0 0.6 1' })); svg.append(dot); }
    const amt = usdcWords(g.amount); if (amt) got.set(g.to, (got.get(g.to) || []).concat(amt));
  }
  for (const [to, amts] of got) {
    /* a notification bubble on the top-right corner of its face: clear of the line that comes down to it and of the names */
    const b = layout.pos.get(to), txt = '+$' + amts.join(' +$'), w = 14 + txt.length * 7, x = Math.min(b.x + 8 + w / 2, layout.width - w / 2 - 2), y = b.y - 34;
    svg.append(sv('rect', 'kBadge', { x: x - w / 2, y: y - 11, width: w, height: 20, rx: 10 }));
    const tx = sv('text', 'kAmt', { x, y: y + 4, 'text-anchor': 'middle' }); tx.textContent = txt; svg.append(tx);
  }
  box.append(svg);
  for (const n of graph.nodes) {
    const p = layout.pos.get(n.address); if (!p) continue;
    const b = el('button', null, 'kNode ' + n.role + (mk.revived.has(n.address) ? ' revived' : '') + (mk.born.has(n.address) ? ' born' : '') + (mk.acted.has(n.address) ? ' acted' : ''));
    b.type = 'button'; b.style.left = p.x + 'px'; b.style.top = p.y + 'px'; b.dataset.spore = n.address;
    const role = n.role === 'old' ? 'upgraded' : n.role === 'partner' ? 'partner' : n.role === 'child' ? 'child' : '';
    const line = label(n);
    b.setAttribute('aria-label', 'Spore ' + name(n.address) + (role ? ', ' + role : '') + (line ? ', ' + line : ''));
    b.append(face(n.sp), el('span', name(n.address), 'kName'), el('span', role && n.role !== 'child' ? role : line, 'kVal'));
    /* v1.8: a growing child carries its bar toward adult (15 USDC) under its value */
    const gr = typeof grow === 'function' ? grow(n) : null;
    if (gr && gr.line) { const bar = el('span', null, 'kGrow'); bar.title = gr.line; const fill = el('i'); fill.style.width = gr.pct + '%'; bar.append(fill); b.append(bar); b.setAttribute('aria-label', b.getAttribute('aria-label') + ', ' + gr.line); }
    if (pick) b.onclick = () => pick(n);
    box.append(b);
  }
  return box;
}

/** the list under the graph: newest first, each line with its time and its Basescan link; [] when nothing is read yet */
export function kinFeed(events, { name, nowMs }) {
  return (events || []).map((e) => {
    const li = el('li', null, e.inside ? 'inside' : ''), at = Date.parse(e.at);
    const t = el('time', ago(at, nowMs), 'kWhen'); t.dateTime = new Date(at).toISOString(); t.title = new Date(at).toLocaleString();
    const a = el('a', 'Basescan', 'kTx'); a.href = 'https://basescan.org/tx/' + e.hash; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', 'See this transaction on Basescan');
    li.append(t, el('span', feedLine(e, name), 'kWhat'), a);
    return li;
  });
}
