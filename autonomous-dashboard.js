/* autonomous-dashboard.js — 2026-11-22. The public page "Autonomous dashboard": every agent that is listed, grouped by the block it
 *   trades for (its team). READS ONLY: GET /api/agents every 30 s (paused while the tab is hidden) and, for the "yours" badge, the list of
 *   this browser's agents through agents-local.js listLocalAgents (which never returns a key). Nothing is signed, sent or stored here
 *   except the view choice (search / running only / sort).
 * What each figure is, said on the page: trades are VERIFIED on chain by the server, values are READ on chain, decisions and status are
 *   REPORTED by each agent. A value that was not read is "not read", a result that cannot be priced is "not priced": never 0.
 * Every text that comes from the server is written with textContent. Every address shown goes through displayShort (frais-creation.js):
 *   a fee wallet is named, never shown. A link to a transaction or an address is built only after its regex passed.
 * The functions exported below are pure (no DOM, no network): test-autonomous-ui-20261122.mjs runs them on a fixture. */
import { displayShort } from './frais-creation.js';

export const ADDR_RE = /^0x[0-9a-f]{40}$/;
export const TX_RE = /^0x[0-9a-f]{64}$/;
export const REFRESH_MS = 30000;
export const VIEW_KEY = 'autonomous-dashboard-view';
export const SORTS = Object.freeze(['running', 'value', 'result']);
export const NOT_READ = 'not read';
export const NOT_PRICED = 'not priced';
const DASH = '—';

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const int = (x) => (Number.isInteger(x) && x >= 0 ? x : 0);
/** a text from the server, for the screen: one line, no control character, capped (the page writes it with textContent) */
export function cleanText(s, max = 200) {
  return String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
/** "$1,234.50", or null when the number was not read */
export function formatUsd(n) {
  const v = num(n);
  return v === null ? null : (v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function formatCount(n) { return Number.isInteger(n) && n >= 0 ? n.toLocaleString('en-US') : DASH; }
/** a value read on chain: "$12.00" or "not read" */
export function valueText(n) { return formatUsd(n) || NOT_READ; }
/** the trading result: the sign, the amount AND the word (never the color alone); null -> "not priced" */
export function resultView(n) {
  const v = num(n);
  if (v === null) return { text: NOT_PRICED, tone: 'none' };
  const cents = Math.round(v * 100);
  if (cents > 0) return { text: '+' + formatUsd(v) + ' gain', tone: 'up' };
  if (cents < 0) return { text: formatUsd(v) + ' loss', tone: 'down' };
  return { text: formatUsd(0) + ' flat', tone: 'flat' };
}
/** "12 min ago" from two clocks in ms; an em dash when the time is not a time */
export function ageText(at, now) {
  const a = num(at), n = num(now);
  if (a === null || n === null || a <= 0) return DASH;
  const s = Math.max(0, Math.floor((n - a) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return s + ' s ago';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return Math.floor(s / 86400) + ' d ago';
}
export function txUrl(tx) { const h = String(tx ?? ''); return TX_RE.test(h) ? 'https://basescan.org/tx/' + h : null; }
export function addressUrl(a) { const h = String(a ?? ''); return ADDR_RE.test(h) ? 'https://basescan.org/address/' + h : null; }
export function joinUrl(block) { const b = String(block ?? ''); return ADDR_RE.test(b) ? '/agent.html?block=' + b : null; }
/** an address for the screen: shortened by displayShort only (a fee wallet comes out as its name) */
export function shortAddress(a) { const s = String(a ?? ''); return ADDR_RE.test(s) ? displayShort(s) : DASH; }
const STATUS = Object.freeze({ running: 'Trading now', away: 'Away · its page is closed', stopped: 'Stopped' });
export function statusText(s) { return STATUS[s] || 'Away · its page is closed'; }
const SIDES = Object.freeze({ buy: 'Buy', sell: 'Sell' });

/** one reported decision, as two lines of text; null when there is none */
export function decisionView(d, now) {
  if (!d || typeof d !== 'object') return null;
  const why = cleanText(d.why), action = cleanText(d.action, 20), tok = cleanText(d.tokenSym, 16), outcome = cleanText(d.outcome, 20);
  if (!why && !action) return null;
  return { why: why || action, meta: [[action, tok].filter(Boolean).join(' '), outcome, ageText(d.at, now)].filter((x) => x && x !== DASH).join(' · '), at: num(d.at) };
}
/** one verified trade as text + its Basescan link; null unless its hash is a transaction hash */
export function tradeView(tr, now) {
  if (!tr || typeof tr !== 'object') return null;
  const href = txUrl(tr.tx);
  if (!href) return null;
  const tok = cleanText(tr.tokenSym, 16) || shortAddress(tr.token), usd = formatUsd(tr.usdc);
  return { href, side: SIDES[tr.side] || 'Trade', token: tok, amount: usd ? usd.slice(1) + ' USDC' : 'amount ' + NOT_READ, age: ageText(tr.at, now), at: num(tr.at) };
}
function memberView(m, mine) {
  if (!m || !ADDR_RE.test(String(m.agent))) return null;
  const chain = m.chain && typeof m.chain === 'object' ? m.chain : null;
  return { agent: m.agent, short: shortAddress(m.agent), href: addressUrl(m.agent), status: statusText(m.status), running: m.running === true,
    value: chain ? valueText(chain.valueUsd) : NOT_READ, yours: mine.has(m.agent), lastSeen: num(m.lastSeen) };
}
/** everything a team card shows, as plain text and links; null when the block is not an address (no card, no link) */
export function teamView(team, { now = Date.now(), mine = new Set() } = {}) {
  if (!team || !ADDR_RE.test(String(team.block))) return null;
  const sym = cleanText(team.sym, 16), name = cleanText(team.name, 60);
  const members = (Array.isArray(team.members) ? team.members : []).map((m) => memberView(m, mine)).filter(Boolean);
  const trades = [];
  const seen = new Set();
  for (const m of Array.isArray(team.members) ? team.members : []) {
    for (const tr of m && Array.isArray(m.trades) ? m.trades : []) {
      if (!tr || tr.state !== 'verified' || seen.has(tr.tx)) continue;
      const v = tradeView(tr, now);
      if (v) { seen.add(tr.tx); trades.push(v); }
    }
  }
  trades.sort((a, b) => (b.at || 0) - (a.at || 0));
  const agents = int(team.agents), running = int(team.running), valueAgents = int(team.valueAgents);
  const hasMine = members.some((m) => m.yours);
  return {
    block: team.block, title: sym || shortAddress(team.block), name: name && name !== sym ? name : '', face: '/face/' + team.block + '.png',
    mode: team.mode === 'stock' ? 'Stock' : 'Block',
    runningText: formatCount(running) + ' running of ' + formatCount(agents) + ' agent' + (agents === 1 ? '' : 's'), live: running > 0,
    value: valueAgents > 0 ? valueText(team.valueUsd) : NOT_READ,
    valueNote: 'read on chain, ' + formatCount(valueAgents) + ' of ' + formatCount(agents) + ' wallet' + (agents === 1 ? '' : 's'),
    result: resultView(team.resultUsd), verifiedTrades: int(team.verifiedTrades),
    decision: decisionView(team.lastDecision, now), trades: trades.slice(0, 3), members, hasMine,
    cta: { href: joinUrl(team.block), label: hasMine ? 'Open my agent' : 'Join this block’s team' },
  };
}
/** the four figures of the top strip */
export function totalsView(totals) {
  const t = totals && typeof totals === 'object' ? totals : {};
  const agents = int(t.agents), valueAgents = int(t.valueAgents);
  return [
    { label: 'Agents running now', value: formatCount(int(t.running)), sub: 'of ' + formatCount(agents) + ' listed' },
    { label: 'Teams', value: formatCount(int(t.teams)), sub: 'one per block' },
    { label: 'In agent wallets now', value: valueAgents > 0 ? valueText(t.valueUsd) : agents === 0 ? DASH : NOT_READ, sub: 'read on chain, ' + formatCount(valueAgents) + ' of ' + formatCount(agents) + ' wallets' },
    { label: 'Trades verified on chain', value: formatCount(int(t.verifiedTrades)), sub: 'sent by an agent’s wallet' },
  ];
}
const nullsLast = (a, b) => (a === null ? (b === null ? 0 : 1) : b === null ? -1 : b - a);
/** search (name, symbol, block or agent address), "Running only", and the sort; never changes the list it was given */
export function filterSortTeams(teams, { q = '', runningOnly = false, sort = 'running' } = {}) {
  const needle = cleanText(q, 80).toLowerCase();
  const list = (Array.isArray(teams) ? teams : []).filter((t) => t && ADDR_RE.test(String(t.block))).filter((t) => {
    if (runningOnly && !(int(t.running) > 0)) return false;
    if (!needle) return true;
    const hay = [t.sym, t.name, t.block].concat((Array.isArray(t.members) ? t.members : []).map((m) => m && m.agent)).filter(Boolean).join(' ').toLowerCase();
    return hay.includes(needle);
  });
  const byRunning = (a, b) => int(b.running) - int(a.running) || nullsLast(num(a.valueUsd), num(b.valueUsd));
  if (sort === 'value') list.sort((a, b) => nullsLast(num(a.valueUsd), num(b.valueUsd)) || byRunning(a, b));
  else if (sort === 'result') list.sort((a, b) => nullsLast(num(a.resultUsd), num(b.resultUsd)) || byRunning(a, b));
  else list.sort(byRunning);
  return list;
}
/** the saved view choice, sanitised */
export function readView(raw) {
  let v = null;
  try { v = JSON.parse(raw || 'null'); } catch (_) { v = null; }
  return { q: v && typeof v.q === 'string' ? v.q.slice(0, 80) : '', runningOnly: !!(v && v.runningOnly === true), sort: v && SORTS.includes(v.sort) ? v.sort : 'running' };
}

/* ───────────────────────────── the page (browser only) ───────────────────────────── */
if (typeof document !== 'undefined' && document.getElementById('board')) {
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, txt) => { const x = document.createElement(tag); if (cls) x.className = cls; if (txt != null) x.textContent = txt; return x; };
  const link = (href, txt, cls, outside) => { const a = el('a', cls, txt); a.href = href; if (outside) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
  const age = (at) => { const s = el('span', 'age', ageText(at, Date.now())); if (num(at) !== null) s.dataset.at = String(at); return s; };
  const state = { data: null, readAt: 0, failed: '', mine: new Set(), open: new Set(), view: readView(null), busy: false };
  try { state.view = readView(localStorage.getItem(VIEW_KEY)); } catch (_) { /* a private window keeps nothing: the default view */ }
  const saveView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify(state.view)); } catch (_) { /* not kept: nothing depends on it */ } };

  /* this browser's own agents, for the "yours" badge: through agents-local.js only (it never returns a key) */
  async function readMine() {
    try {
      const m = await import('./agents-local.js');
      const list = m.listLocalAgents(localStorage);
      state.mine = new Set((Array.isArray(list) ? list : []).map((a) => String(a && a.address)).filter((a) => ADDR_RE.test(a)));
    } catch (_) { state.mine = new Set(); }
  }

  function face(src, size) {
    const box = el('span', 'face' + (size ? ' ' + size : ''));
    const img = document.createElement('img');
    img.alt = ''; img.loading = 'lazy'; img.addEventListener('error', () => { img.remove(); box.append(el('span', 'glyph', '◈')); });
    img.src = src; box.append(img);
    return box;
  }
  function paintFigures() {
    const host = $('figures');
    const tiles = totalsView(state.data ? state.data.totals : null).map((f) => {
      const d = el('div', 'stat');
      d.append(el('small', null, f.label), el('b', null, state.data ? f.value : DASH), el('span', 'statSub', state.data ? f.sub : ''));
      return d;
    });
    host.replaceChildren(...tiles);
  }
  function teamCard(v) {
    const card = el('article', 'team' + (v.live ? ' live' : ''));
    const head = el('div', 'teamHead');
    const names = el('div', 'teamNames');
    const h = el('h3', null, v.title);
    names.append(h);
    if (v.name) names.append(el('p', 'teamSub', v.name));
    const chips = el('p', 'chips');
    chips.append(el('span', 'chip', v.mode));
    const run = el('span', 'chip run' + (v.live ? ' on' : ''));
    run.append(el('i'), el('span', null, v.runningText));
    chips.append(run);
    names.append(chips);
    head.append(face(v.face), names);
    card.append(head);

    const nums = el('div', 'teamNums');
    const a = el('div', 'kv'); a.append(el('small', null, 'In its agents’ wallets'), el('b', null, v.value), el('span', 'statSub', v.valueNote));
    const b = el('div', 'kv'); b.append(el('small', null, 'Trading result (verified trades)'), el('b', 'tone-' + v.result.tone, v.result.text), el('span', 'statSub', formatCount(v.verifiedTrades) + ' verified on chain'));
    nums.append(a, b);
    card.append(nums);

    const dec = el('div', 'block');
    dec.append(el('small', 'lab', 'Last decision · reported by the agent'));
    if (v.decision) {
      dec.append(el('p', 'why', v.decision.why));
      const meta = el('p', 'meta');
      const parts = v.decision.meta.split(' · ');
      /* the age is its own node: it is recomputed every second without a new read */
      const last = v.decision.at !== null ? parts.pop() : null;
      if (parts.length) meta.append(parts.join(' · ') + (last ? ' · ' : ''));
      if (last) meta.append(age(v.decision.at));
      dec.append(meta);
    } else dec.append(el('p', 'meta', 'No decision reported yet.'));
    card.append(dec);

    const tr = el('div', 'block');
    tr.append(el('small', 'lab', 'Latest trades · verified on chain'));
    if (v.trades.length) {
      const ul = el('ul', 'rows');
      for (const x of v.trades) {
        const li = el('li');
        li.append(el('span', 'side side-' + x.side.toLowerCase(), x.side), ' ' + x.token + ' · ' + x.amount + ' · ', age(x.at), ' ', link(x.href, 'Basescan ↗', 'ext', true));
        ul.append(li);
      }
      tr.append(ul);
    } else tr.append(el('p', 'meta', 'No trade verified yet.'));
    card.append(tr);

    const det = el('details', 'members');
    det.open = state.open.has(v.block);
    det.addEventListener('toggle', () => { if (det.open) state.open.add(v.block); else state.open.delete(v.block); });
    det.append(el('summary', null, 'Agents in this team (' + formatCount(v.members.length) + ')'));
    const ul = el('ul', 'rows');
    for (const m of v.members) {
      const li = el('li');
      li.append(link(m.href, m.short, 'ext', true), ' · ' + m.status + ' · ' + m.value);
      if (m.yours) li.append(' ', el('span', 'badge', 'yours'));
      ul.append(li);
    }
    if (!v.members.length) ul.append(el('li', null, 'No agent to list.'));
    det.append(ul);
    card.append(det);

    if (v.cta.href) card.append(link(v.cta.href, v.cta.label, 'btn prim'));
    return card;
  }
  function pickTile() {
    const card = el('article', 'team pick');
    card.append(el('h3', null, 'Pick another block'), el('p', 'teamSub', 'Any tokenized stock the Market can buy now, or one of your blocks'), link('/agent.html', 'Pick another block', 'btn'));
    return card;
  }
  function paintBoard() {
    const host = $('board'), note = $('boardNote');
    if (!state.data) {
      host.replaceChildren();
      note.textContent = state.failed || 'Reading the agents…';
      return;
    }
    const all = Array.isArray(state.data.teams) ? state.data.teams : [];
    if (all.length === 0) {
      const empty = el('div', 'empty');
      empty.append(el('p', null, 'No agent is running right now.'), link('/agent.html', 'Start an agent', 'btn prim'));
      host.replaceChildren(empty);
      note.textContent = '';
      return;
    }
    const now = Date.now();
    const cards = filterSortTeams(all, state.view).map((t) => teamView(t, { now, mine: state.mine })).filter(Boolean).map(teamCard);
    note.textContent = cards.length ? '' : 'No team matches this search.';
    host.replaceChildren(...cards, pickTile());
  }
  function paintFeeds() {
    const now = Date.now(), d = state.data;
    const decs = $('feedDecisions'), trs = $('feedTrades');
    const who = (x) => (cleanText(x.sym, 16) || shortAddress(x.block)) + ' · agent ' + shortAddress(x.agent);
    const rowsD = [];
    for (const x of d && Array.isArray(d.recentDecisions) ? d.recentDecisions.slice(0, 50) : []) {
      const v = decisionView(x, now);
      if (!v) continue;
      const li = el('li');
      li.append(el('p', 'why', v.why));
      const meta = el('p', 'meta');
      meta.append(who(x) + ' · ' + [cleanText(x.action, 20), cleanText(x.tokenSym, 16)].filter(Boolean).join(' ') + (x.outcome ? ' · ' + cleanText(x.outcome, 20) : '') + ' · ', age(x.at));
      li.append(meta);
      rowsD.push(li);
    }
    decs.replaceChildren(...(rowsD.length ? rowsD : [el('li', 'meta', d ? 'No decision reported yet.' : DASH)]));
    const rowsT = [];
    for (const x of d && Array.isArray(d.recentTrades) ? d.recentTrades.slice(0, 50) : []) {
      const v = tradeView(x, now);
      if (!v) continue;
      const li = el('li');
      const top = el('p', 'why');
      top.append(el('span', 'side side-' + v.side.toLowerCase(), v.side), ' ' + v.token + ' · ' + v.amount);
      const meta = el('p', 'meta');
      meta.append(who(x) + ' · ', age(x.at), ' · ', link(v.href, 'Basescan ↗', 'ext', true));
      li.append(top, meta);
      rowsT.push(li);
    }
    trs.replaceChildren(...(rowsT.length ? rowsT : [el('li', 'meta', d ? 'No trade verified yet.' : DASH)]));
  }
  function paintStatus() {
    const s = $('updated');
    s.replaceChildren();
    if (state.readAt) { s.append('updated ', age(state.readAt)); if (state.failed) s.append(' · ' + state.failed); }
    else s.textContent = state.failed ? 'not read yet' : 'reading…';
    const p = $('persisted');
    p.hidden = !(state.data && state.data.persisted === false);
  }
  function paintAll() { paintFigures(); paintBoard(); paintFeeds(); paintStatus(); }

  async function refresh() {
    if (state.busy || document.hidden) return;
    state.busy = true;
    try {
      const r = await fetch('/api/agents', { cache: 'no-store' });
      const j = r.ok ? await r.json().catch(() => null) : null;
      if (j && j.ok === true && Array.isArray(j.teams)) { state.data = j; state.readAt = Date.now(); state.failed = ''; }
      else state.failed = state.data ? 'the last refresh did not answer: showing the last read' : 'The dashboard is not available yet. It opens with the next update of the site; nothing is shown until it is read.';
    } catch (_) {
      state.failed = state.data ? 'the last refresh did not answer: showing the last read' : 'The dashboard could not be read. Check your connection; it tries again every 30 seconds.';
    }
    state.busy = false;
    await readMine();
    paintAll();
  }

  /* controls */
  const q = $('q'), ro = $('runningOnly'), so = $('sort');
  q.value = state.view.q; ro.checked = state.view.runningOnly; so.value = state.view.sort;
  q.addEventListener('input', () => { state.view.q = q.value.slice(0, 80); saveView(); paintBoard(); });
  ro.addEventListener('change', () => { state.view.runningOnly = ro.checked; saveView(); paintBoard(); });
  so.addEventListener('change', () => { state.view.sort = SORTS.includes(so.value) ? so.value : 'running'; saveView(); paintBoard(); });

  paintAll();
  void refresh();
  setInterval(() => { void refresh(); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - state.readAt >= REFRESH_MS) void refresh(); });
  /* ages: recomputed each second from the time kept on the node, without a new read */
  setInterval(() => { if (document.hidden) return; const now = Date.now(); for (const s of document.querySelectorAll('.age[data-at]')) s.textContent = ageText(Number(s.dataset.at), now); }, 1000);
  window.addEventListener('storage', (ev) => { if (ev.key && ev.key.startsWith('block-agent-')) void readMine().then(paintBoard); });
}
