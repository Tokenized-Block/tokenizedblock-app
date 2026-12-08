/* family.js -- family.html (2026-12-02): the living Spores for a visitor with no wallet. Reads /api/spores, /api/spores/story and /x402/spores, draws
 *   the same cubes as spore.html, and can REPLAY what they really did, one transaction at a time (the demo). Read only: no wallet, nothing signed. */
import { paintCube, lookOf, TOUR_FAMILY, KEY_TOUR_FAMILY } from './spore-look.js';
import { tourDePage } from './guide-tour.js';
import { TEMPERAMENTS } from './spore.js';
import { growth } from './spore-family.js';
import { moodOf } from './spore-mood.js';
import { whyOf } from './spore-why.js';
import { atlasBox } from './spore-atlas-view.js';
import { displayShort } from './frais-creation.js';

const $ = (s) => document.querySelector(s), low = (x) => String(x == null ? '' : x).toLowerCase(), short = (a) => displayShort(a); /* 2026-12-04: through the fee mask, like every shortener */
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = String(x); if (c) e.className = c; return e; };
const raw = (x) => Number(BigInt(x || 0)) / 1e6, usd = (n, d = 2) => Number(n).toFixed(d), money = (n) => usd(n, n !== 0 && Math.abs(n) < 0.1 ? 3 : 2);
const hhmm = (iso) => { const d = new Date(iso), t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString('en-GB', { month: 'short', day: 'numeric' }) + ' ' + t; };
let api = null, story = null, pairs = [], alive = [], playing = 0;
const by = () => new Map((api.spores || []).map((s) => [low(s.address), s]));
const tone = (sp) => TEMPERAMENTS[sp.temperament] || 'balanced';
const sign = (n, d = 2) => (n < 0 ? '−' : '+') + usd(Math.abs(n), d);
function face(sp) {
  const g = sp.revealed ? growth(sp, api.spores) : null, f = el('div', null, 'spore ' + (sp.revealed ? tone(sp) : 'egg') + (g && g.child && g.stage !== 'adult' ? ' ' + g.stage : '') + (sp.asleep ? ' asleep' : ''));
  f.setAttribute('aria-hidden', 'true'); return paintCube(f, sp.revealed ? lookOf(sp, by()) : null);
}
const worthOf = (sp) => (sp.ledger ? raw(sp.ledger.worth) : raw(sp.cash) + raw(sp.engaged) + raw(sp.purse && sp.purse.balance) + (sp.vaults || []).reduce((t, v) => t + raw(v.priced ? v.value : v.usdc), 0));
/* the children by birth: one is "child", more are "first child", "second child"… (living ones, so a name never points at an old body) */
const ORD = ['first ', 'second ', 'third ', 'fourth ', 'fifth ', 'sixth '];
export function kidName(sp, spores) {
  const k = (spores || []).filter((s) => !s.movedTo && (s.isChild || (growth(s, spores) || {}).child)).sort((a, b) => (a.bornAt || 0) - (b.bornAt || 0) || (low(a.address) < low(b.address) ? -1 : 1)), i = k.findIndex((s) => low(s.address) === low(sp.address));
  return (k.length > 1 && i >= 0 && ORD[i] ? ORD[i] : '') + 'child';
}
const nameOf = (a) => { const s = by().get(low(a)); if (!s) return short(a); const c = growth(s, api.spores); return (c && c.child ? 'the ' + kidName(s, api.spores) + ' ' : 'the ' + tone(s) + ' one ') + short(a); };
const stockOf = (e) => { const s = by().get(low(e.spore)); return (s && pairs[(s.picks || [])[e.i]]) || 'a stock'; };

/** one event in words: [title, detail]. Every word comes from the chain's log of that transaction. */
export function words(e, { stock = stockOf, name = nameOf } = {}) {
  const u = money(e.usdc) + ' USDC';
  switch (e.kind) {
    case 'born': return ['Starts here', 'With ' + u + ' in this body.'];
    case 'putIn': return ['More put in', u + ' arrives. Never counted as a gain.'];
    case 'takenOut': return ['Taken out', u + ' goes back to its owner.'];
    case 'gift': return ['A family gift', u + ' for ' + name(e.with) + '.'];
    case 'fees': return ['Pays its network fees', u + ', from its own purse.'];
    case 'tool': return ['Pays for a read', e.tool + ', ' + u + ', from its own purse.'];
    case 'bet': return ['Makes a call', u + ' on a price question.'];
    case 'betBack': return ['A call comes back', u + ' returns to its pot.'];
    case 'lent': return ['Lends its savings', u + ' lent on Morpho. Still its money, earning interest.'];
    case 'unlent': return ['Takes its savings back', u + ' comes back from its Morpho loan.'];
    case 'buy': return ['Buys ' + stock(e), u + ' of it.'];
    case 'sell': return ['Sells ' + stock(e), u + ' back in cash.'];
    case 'soloBuy': return ['Opens a solo bet', u + ' on a stock, up.'];
    case 'soloSell': return ['Closes a solo bet', u + ' back.'];
    case 'sold': return ['Sells a read', u + ' paid by another agent.'];
    default: return ['Pays', u + '.'];
  }
}
const READS = { news: 'the news', analyst: 'analyst ratings', earnings: 'the latest results', macro: 'the economic calendar' };
/** a decision in words; pure */
export function thought(d) {
  const read = [...new Set((d.tools || []).map((t) => READS[t.id]).filter(Boolean))], against = (d.tools || []).filter((t) => ['bad', 'good', 'risk'].includes(t.verdict)).map((t) => READS[t.id] + ': ' + t.verdict).filter((x) => !/undefined/.test(x));
  return [(d.decision === 'wait' ? 'Waits' : 'Goes') + ' on ' + (d.stock || 'a stock'), 'Before ' + d.about + ', it read ' + (read.length ? read.join(', ') : 'prices only') + (against.length ? ' (' + against.join(', ') + ')' : '') + '.'];
}
/** the latest decision's age line: when, and that none came since when it is over a day old; pure */
export function sinceLine(at, now = Date.now()) {
  const t = Date.parse(at); if (!Number.isFinite(t)) return '';
  return hhmm(at) + (now - t > 864e5 ? ' · none logged since' : '');
}
const whyFor = (x) => whyOf(x, ((alive || []).find((s) => low(s.address) === low(x.spore)) || {}).genome);
function line(x) {
  const li = el('li'), [a, b] = x.kind ? words(x) : thought(x), t = el('time', hhmm(x.at)); t.dateTime = x.at;
  const box = el('div'); box.append(el('b', a), document.createTextNode(' · ' + nameOf(x.spore)), el('p', b, 'note'));
  const y = whyFor(x); if (y) box.append(el('p', y, 'note dna'));
  li.append(t, box); li.dataset.kind = x.kind || x.decision;
  if (x.tx) { const l = el('a', 'See it on Base ↗'); l.href = 'https://basescan.org/tx/' + x.tx; l.target = '_blank'; l.rel = 'noopener'; box.append(l); }
  return li;
}
function card(sp) {
  const c = el('article', null, 'one'); c.dataset.spore = low(sp.address);
  const g = growth(sp, api.spores), l = sp.ledger, t = el('div', null, 'who'); t.append(el('b', g && g.child ? 'The ' + kidName(sp, api.spores) : 'The ' + tone(sp) + ' one'), el('span', short(sp.address), 'mono'));
  const m = moodOf(sp, { ...story, spores: api.spores || [] }), mp = m ? el('p', null, 'mood') : null; if (m) { mp.dataset.mood = m.id; mp.append(el('b', m.word), document.createTextNode(' ' + m.why)); }
  c.append(face(sp), t, ...(mp ? [mp] : []), el('p', '$' + usd(worthOf(sp)), 'big'));
  if (l) { const r = raw(l.result), p = el('p', null, 'note'); p.append(el('b', 'Result ' + sign(r) + ' USDC', r < 0 ? 'down' : 'up'), document.createTextNode(' · put in ' + usd(raw(l.putIn)) + (raw(l.giftsIn) ? ' · family gave it ' + usd(raw(l.giftsIn)) : '') + (raw(l.giftsOut) ? ' · it gave ' + usd(raw(l.giftsOut)) : ''))); c.append(p); }
  const ul = el('ul', null, 'stocks');
  (sp.vaults || []).forEach((v, i) => { const inStock = v.priced ? raw(v.value) - raw(v.usdc) : 0, li = el('li', null, inStock >= 0.01 ? '' : 'idle'); li.append(el('span', pairs[(sp.picks || [])[i]] || 'stock'), el('span', inStock >= 0.01 ? '$' + usd(inStock) : 'waiting')); ul.append(li); });
  c.append(ul, ...[atlasBox(sp, by())].filter(Boolean)); const a = el('a', 'Its contract ↗', 'note'); a.href = 'https://basescan.org/address/' + sp.address; a.target = '_blank'; a.rel = 'noopener'; c.append(a);
  return c;
}
const moments = () => [...(story.events || []), ...(story.decisions || [])].sort((a, b) => String(b.at).localeCompare(String(a.at)));
function paint() {
  alive = (api.spores || []).filter((s) => !s.movedTo && s.revealed && BigInt(s.principal || 0) > 0n); pairs = story.pairs || [];
  const isKid = (s) => (growth(s, api.spores) || {}).child ? 1 : 0; alive.sort((a, b) => isKid(a) - isKid(b) || worthOf(b) - worthOf(a));
  $('#cards').replaceChildren(...alive.map(card));
  const L = alive.filter((s) => s.ledger).map((s) => s.ledger), put = L.reduce((t, l) => t + raw(l.putIn) - raw(l.takenOut), 0), res = L.reduce((t, l) => t + raw(l.result), 0), w = alive.reduce((t, s) => t + worthOf(s), 0);
  const tile = (v, t) => { const d = el('div'); d.append(el('b', v), el('span', t)); return d; };
  $('#sum').replaceChildren(tile(String(alive.length), alive.length === 1 ? 'Spore alive' : 'Spores alive'), tile('$' + usd(w), 'together'), ...(L.length === alive.length && L.length ? [tile(sign(res) + ' USDC', 'result on ' + usd(put) + ' put in')] : []),
    tile(String((story.events || []).length), 'moves on Base'));
  const all = moments(); $('#log').replaceChildren(...all.slice(0, 24).map(line)); $('#empty').hidden = all.length > 0; $('#play').disabled = !all.length;
  const d = (story.decisions || [])[0]; $('#lastThought').replaceChildren(...(d ? [el('b', thought(d)[0]), el('p', sinceLine(d.at) + ' · ' + nameOf(d.spore), 'note'), el('p', thought(d)[1], 'note')] : [el('p', 'Its next decision will show here.', 'note')]));
  const m = story.tools; $('#measure').textContent = m ? (m.enough ? 'Measured on ' + m.noted + ' decisions.' : 'We are measuring whether these reads help: ' + Math.min(m.go, m.wait) + ' of ' + m.need + ' compared so far on each side. No claim before that.') : '';
}
async function load() {
  try { const g = (u) => fetch(u, { cache: 'no-store' }).then((r) => r.json()), [a, s] = await Promise.all([g('/api/spores'), g('/api/spores/story')]); if (!a.ok || !s.ok) throw 0; if (playing) return; api = a; story = s; paint(); $('#state').textContent = s.ready ? 'Live, read ' + hhmm(new Date().toISOString()) : 'Reading their history on Base: a minute.'; }
  catch (_) { $('#state').textContent = 'The family is waking up: one minute.'; }
}
/* the replay: their own moves, oldest first. One move at a time, its Spore lit, its transaction one tap away. Escape or Stop ends it. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function scenes(list, max = 26) {
  const s = [...list].reverse(), key = (x) => (x.kind ? { born: 0, buy: 1, gift: 1, sold: 0, soloBuy: 1, betBack: 1, lent: 2, unlent: 2, sell: 1, tool: 2, bet: 2, putIn: 2, takenOut: 1 }[x.kind] ?? 3 : x.decision === 'wait' ? 0 : 2);
  if (s.length <= max) return s;
  const keep = new Set(s.map((x, i) => [key(x), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map((x) => x[1]));
  return s.filter((_, i) => keep.has(i));
}
async function play() {
  if (playing) { playing = 0; return; }
  const me = playing = Date.now(), list = scenes(moments()); $('#play').textContent = 'Stop'; $('#stage').hidden = false; $('#cards').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  for (let i = 0; i < list.length && playing === me; i++) {
    const x = list[i], [a, b] = x.kind ? words(x) : thought(x);
    $('#sTitle').textContent = a; const y = whyFor(x); $('#sText').textContent = b + (y ? ' ' + y : ''); $('#sWho').textContent = hhmm(x.at) + ' · ' + nameOf(x.spore); $('#sBar').style.width = ((i + 1) / list.length * 100) + '%';
    $('#sTx').hidden = !x.tx; if (x.tx) $('#sTx').href = 'https://basescan.org/tx/' + x.tx;
    for (const c of document.querySelectorAll('.one')) c.classList.toggle('lit', c.dataset.spore === low(x.spore) || c.dataset.spore === low(x.with));
    await sleep(x.kind ? 2300 : 3600);
  }
  for (const c of document.querySelectorAll('.one')) c.classList.remove('lit');
  if (playing === me) { $('#sTitle').textContent = 'And they keep going.'; $('#sText').textContent = 'Day and night, within their limits. Their owner keeps the brake.'; $('#sWho').textContent = 'Now'; $('#sTx').hidden = true; await sleep(3500); }
  playing = 0; $('#stage').hidden = true; $('#play').textContent = 'Replay their life'; load();
}
if (typeof document !== 'undefined' && $('#play')) {
  $('#play').onclick = play; $('#stop').onclick = () => { playing = 0; }; addEventListener('keydown', (e) => { if (e.key === 'Escape') playing = 0; });
  load().then(() => { if (/[?&]play=1/.test(location.search) && story && moments().length) play(); }); setInterval(() => { if (!document.hidden) load(); }, 30000);
  tourDePage({ etapes: TOUR_FAMILY, cle: KEY_TOUR_FAMILY, nom: 'tour_family', ancre: '#tourAnchor', auto: false });   /* never opens by itself: a reader came to look */
  fetch('/x402/spores', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!j || !j.ok) return; $('#reads').hidden = false; $('#readsN').textContent = usd(j.price.usdc, 3) + ' USDC a read, paid to the Spore itself.' + (j.sales.count ? ' ' + j.sales.count + ' sold so far.' : ' Be the first buyer.'); }).catch(() => {});
}
