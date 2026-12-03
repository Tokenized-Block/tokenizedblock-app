/* spore-mood.js -- the live mood of a Spore (2026-12-03, Phil: "the emotions, live"). Pure: every mood is a FACT read on Base (its sleep, an open bet, a birth,
 *   a gift, a decision, its result) put in one word, with that fact beside it. It never touches its face (its DNA and its family draw it) and no
 *   decision reads it. DOES NOT PROVE a feeling: it is a word for what just happened. */
const low = (x) => String(x == null ? '' : x).toLowerCase(), usd = (raw) => (Number(raw || 0) / 1e6).toFixed(2), DAY = 86400000;
/** births = one transaction in which two different Spores give to the same one -> [{ child, parents, at }] */
export function births(events) {
  const m = new Map();
  for (const e of events || []) if (e.kind === 'gift' && e.tx && e.with) { const k = low(e.tx) + low(e.with), b = m.get(k) || { child: low(e.with), parents: new Set(), at: e.at }; b.parents.add(low(e.spore)); m.set(k, b); }
  return [...m.values()].filter((b) => b.parents.size > 1);
}
/** -> { id, word, why } ; null when nothing is known */
export function moodOf(sp, { events = [], decisions = [], now = Date.now() } = {}) {
  if (!sp || !sp.revealed) return null;
  const a = low(sp.address), young = (at, ms) => { const t = now - Date.parse(at); return t >= -60000 && t < ms; }, l = sp.ledger;
  if (sp.asleep) return { id: 'asleep', word: 'Asleep', why: 'it rests for now' };
  const bs = births(events).filter((b) => young(b.at, DAY));
  if (bs.some((b) => b.child === a)) return { id: 'newborn', word: 'Discovering the world', why: 'born less than a day ago' };
  const d = decisions.filter((x) => low(x.spore) === a).sort((x, y) => String(y.at).localeCompare(String(x.at)))[0];
  if (d && d.decision === 'wait' && young(d.at, DAY / 4)) return { id: 'careful', word: 'Careful', why: 'it just held back on ' + (d.stock || 'a stock') };
  if (BigInt(sp.engaged || 0) > 0n) return { id: 'tense', word: 'Holding its breath', why: usd(sp.engaged) + ' USDC in open bets' };
  if (bs.some((b) => b.parents.has(a))) return { id: 'proud', word: 'Proud', why: 'its child was born less than a day ago' };
  const g = events.filter((e) => e.kind === 'gift' && low(e.with) === a && young(e.at, DAY)).sort((x, y) => String(y.at).localeCompare(String(x.at)))[0];
  if (g) return { id: 'grateful', word: 'Grateful', why: 'its family gave it ' + usd(Number(g.usdc) * 1e6) + ' USDC' };
  if (!l) return null;
  const r = Number(l.result || 0);
  if (r > 0) return { id: 'happy', word: 'Happy', why: 'it is up ' + usd(r) + ' USDC' };
  return r < 0 ? { id: 'down', word: 'A little down', why: 'it is down ' + usd(-r) + ' USDC' } : { id: 'calm', word: 'Quiet', why: 'nothing new' };
}
