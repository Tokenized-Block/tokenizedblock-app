/* spore-mood.js -- the live mood of a Spore (2026-12-03, Phil: "the emotions, live"). Pure: every mood is a FACT read on Base (its sleep, an open bet, a birth,
 *   a gift, a decision, a tool it read, its result, its place in its family) put in one word, with that fact beside it. It never touches its face (its
 *   DNA and its family draw it) and no decision reads it. DOES NOT PROVE a feeling: it is a word for what just happened.
 * v2 (2026-12-03, Phil: "the emotions do not change often; take after the blocks, without copying: an emotion of its own, inside its family"):
 *   - like a block's brain, only what is FRESH moves it: each fact has a short life and fades over it (no more one-day windows: a 0.10 gift said
 *     "Grateful" for 24 h);
 *   - like a block's trade (metiers.js), its genes set how strongly a fact moves it: the same gift moves a Spore that likes its family (mateLike)
 *     more than a loner; a tool read moves a curious one; a loss weighs on one that follows the market's mood (weather);
 *   - its own: it compares itself with its family (parents, children, the other Spores of the same owner): leading it, worried for a child, jealous.
 *   The strongest fresh fact wins (score = strength x gene x freshness); ties go to the order below. Deterministic: same facts, same word. */
const low = (x) => String(x == null ? '' : x).toLowerCase(), usd = (raw) => (Number(raw || 0) / 1e6).toFixed(2), H = 3600000, DAY = 24 * H;
const pct = (bps) => (bps >= 0 ? '+' : '−') + (Math.abs(bps) / 100).toFixed(2) + ' %';
/** births = one transaction in which two different Spores give to the same one -> [{ child, parents, at, tx }] */
export function births(events) {
  const m = new Map();
  for (const e of events || []) if (e.kind === 'gift' && e.tx && e.with) { const k = low(e.tx) + low(e.with), b = m.get(k) || { child: low(e.with), parents: new Set(), at: e.at, tx: low(e.tx) }; b.parents.add(low(e.spore)); m.set(k, b); }
  return [...m.values()].filter((b) => b.parents.size > 1);
}
/** the family of a Spore, among the listed living ones: same owner wallet, its parents (its owners) and its children (owned by it).
 *  A parent that moved to a newer factory keeps its children: their owners still name its old body, read as its new one (movedTo). */
export function kinOf(sp, spores) {
  const to = new Map((spores || []).filter((s) => s && s.movedTo).map((s) => [low(s.address), low(s.movedTo)])), now = (x) => to.get(low(x)) || low(x);
  const a = low(sp.address), mine = new Set((sp.owners || []).map(now));
  return (spores || []).filter((s) => s && low(s.address) !== a && !s.movedTo && s.revealed && s.ledger).filter((s) => {
    const o = (s.owners || []).map(now);
    return o.includes(a) || mine.has(low(s.address)) || o.some((x) => mine.has(x));
  });
}
const gene = (g, k, d = 0.5) => { const v = Number(g && g[k]); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : d; };
const bpsOf = (s) => { const v = s && s.ledger ? Number(s.ledger.resultBps) : NaN; return s && s.ledger && s.ledger.resultBps != null && Number.isFinite(v) ? v : null; };
/** -> { id, word, why } ; null when nothing is known */
export function moodOf(sp, { events = [], decisions = [], spores = null, now = Date.now() } = {}) {
  if (!sp || !sp.revealed) return null;
  if (sp.asleep) return { id: 'asleep', word: 'Asleep', why: 'it rests for now' };
  const a = low(sp.address), g = sp.genome || {}, l = sp.ledger;
  /* freshness: 1 just now, 0 at the end of its life (a fact up to a minute in the future, a clock skew, counts as now) */
  const fresh = (at, life) => { const t = now - Date.parse(at); return t >= -60000 && t < life ? 1 - Math.max(0, t) / life : 0; };
  const ago = (at) => (now - Date.parse(at) < H ? 'less than an hour ago' : 'today');
  const newest = (xs) => xs.slice().sort((x, y) => String(y.at).localeCompare(String(x.at)))[0];
  const c = []; const add = (score, m) => { if (score > 0) c.push({ score, i: c.length, m }); };
  const bs = births(events), mine = (e) => low(e.spore) === a, birthGift = (e) => bs.some((b) => b.tx === low(e.tx) && b.child === low(e.with));
  const born = newest(bs.filter((b) => b.child === a));
  if (born) add(1.0 * fresh(born.at, DAY), { id: 'newborn', word: 'Discovering the world', why: 'born ' + ago(born.at) });
  if (BigInt(sp.engaged || 0) > 0n) {
    const patient = Number(g.patienceRounds || 0) >= 3;
    add(0.55, patient ? { id: 'tense', word: 'Waiting it out', why: usd(sp.engaged) + ' USDC in open bets, and it is patient' } : { id: 'tense', word: 'Holding its breath', why: usd(sp.engaged) + ' USDC in open bets' });
  }
  const d = newest(decisions.filter(mine));
  if (d && d.decision === 'wait') add(0.9 * fresh(d.at, 2 * H), { id: 'careful', word: 'Careful', why: 'it just held back on ' + (d.stock || 'a stock') });
  if (d && d.decision === 'go') add(0.8 * fresh(d.at, H), { id: 'bold', word: 'Bold', why: 'it just went for ' + (d.stock || 'a stock') + (d.about ? ' (' + d.about + ')' : '') });
  const tool = newest(events.filter((e) => e.kind === 'tool' && mine(e)));
  if (tool) add((0.3 + 0.6 * gene(g, 'curiosity')) * fresh(tool.at, H), { id: 'curious', word: 'Curious', why: 'it just paid to read ' + (tool.tool || 'a tool') });
  const proud = newest(bs.filter((b) => b.parents.has(a)));
  if (proud) add((0.5 + 0.5 * gene(g, 'mateLike')) * fresh(proud.at, 12 * H), { id: 'proud', word: 'Proud', why: 'its child was born ' + ago(proud.at) });
  const gIn = newest(events.filter((e) => e.kind === 'gift' && low(e.with) === a && !birthGift(e)));
  if (gIn) {
    const ml = gene(g, 'mateLike'), amt = usd(Number(gIn.usdc) * 1e6);
    add((0.4 + 0.5 * ml) * fresh(gIn.at, 6 * H), ml >= 0.5 ? { id: 'grateful', word: 'Grateful', why: 'its family gave it ' + amt + ' USDC' } : { id: 'grateful', word: 'Surprised', why: 'its family gave it ' + amt + ' USDC, and it likes to go alone' });
  }
  const gOut = newest(events.filter((e) => e.kind === 'gift' && mine(e) && !birthGift(e)));
  if (gOut) add((0.3 + 0.5 * gene(g, 'mateLike')) * fresh(gOut.at, 6 * H), { id: 'generous', word: 'Generous', why: 'it just gave ' + usd(Number(gOut.usdc) * 1e6) + ' USDC to its family' });
  /* its place in its family: a lasting state, weaker than any fresh fact */
  const me = bpsOf(sp), kin = spores ? kinOf(sp, spores).filter((s) => bpsOf(s) != null) : [], to = new Map((spores || []).filter((s) => s && s.movedTo).map((s) => [low(s.address), low(s.movedTo)]));
  if (me != null && kin.length) {
    const sad = kin.filter((s) => (s.owners || []).map((x) => to.get(low(x)) || low(x)).includes(a) && bpsOf(s) < 0).sort((x, y) => bpsOf(x) - bpsOf(y))[0];
    if (sad && me >= 0) add(0.45, { id: 'worried', word: 'Worried about its child', why: 'its child is at ' + pct(bpsOf(sad)) + ', itself at ' + pct(me) });
    const best = Math.max(...kin.map(bpsOf));
    if (me > 0 && me > best) add(0.4, { id: 'leading', word: 'Leading the family', why: 'the best result of its family: ' + pct(me) });
    else if (best > me && gene(g, 'mateLike') < 0.5) add(0.35, { id: 'jealous', word: 'Jealous', why: 'one of its family is at ' + pct(best) + ', itself at ' + pct(me) });
  }
  if (l) {
    const r = Number(l.result || 0);
    if (r > 0) add(0.3, { id: 'happy', word: 'Happy', why: 'it is up ' + usd(r) + ' USDC' });
    else if (r < 0) add(0.3, gene(g, 'weather') >= 0.5 ? { id: 'down', word: 'A little down', why: 'it is down ' + usd(-r) + ' USDC' } : { id: 'down', word: 'Unbothered', why: 'it is down ' + usd(-r) + ' USDC, and it goes against the mood' });
    else add(0.1, { id: 'calm', word: 'Quiet', why: 'nothing new' });
  }
  if (!c.length) return null;
  c.sort((x, y) => y.score - x.score || x.i - y.i);
  return c[0].m;
}
