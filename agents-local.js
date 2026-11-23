/* agents-local.js — what THIS browser knows about its trading agents (2026-11-22). PURE: no import, no DOM, no clock of its own; the
 *   storage is passed in (the page gives localStorage, a test gives a fake one).
 * Three records per block, all under the same origin (app.html, agent.html, autonomous-dashboard.html):
 *   block-agent-v1-<block>       the agent's wallet, written ONLY by agent-page.js. It holds the secret key: this module READS it to
 *                                list the agents and never writes it, never removes it, never returns the key.
 *   block-agent-log-v1-<block>   { v:1, agent, decisions, trades, events } oldest first — nothing secret. Written here.
 *   block-agent-beat-v1-<block>  String(ms) written each minute by the open agent tab. Written here.
 * WHY (Phil's capture, 2026-11-22): the agent page kept its decisions in the DOM only; a reload showed an empty log, even after a trade.
 * Every write is try/catch and answers false on a failure (a full storage never breaks the agent, and never costs it its key). */
export const KEY_PREFIX = 'block-agent-v1-', LOG_PREFIX = 'block-agent-log-v1-', BEAT_PREFIX = 'block-agent-beat-v1-';
export const LOG_MAX = Object.freeze({ decisions: 48, trades: 48, events: 40 });
export const TAB_OPEN_MS = 150000;

const ADDR_RE = /^0x[0-9a-f]{40}$/, HASH_RE = /^0x[0-9a-f]{64}$/, SECRET_RE = /^0x[0-9a-f]{64}$/;
const RECORD_RE = /^block-agent-v1-(0x[0-9a-f]{40})$/;
const OUTCOMES = ['traded', 'no order', 'not signed', 'failed', 'stopped'];
const KINDS = ['created', 'funded', 'started', 'stopped', 'auto-stop', 'withdrawn', 'error'];
const ORDER = { trading: 0, paused: 1, stopped: 2, 'not funded': 3 };

const adr = (x) => (typeof x === 'string' && ADDR_RE.test(x.toLowerCase()) ? x.toLowerCase() : null);
const hash = (x) => (typeof x === 'string' && HASH_RE.test(x.toLowerCase()) ? x.toLowerCase() : null);
const ms = (x) => (Number.isFinite(x) && x > 0 ? x : null);
/* one line of plain text: control characters become spaces, capped */
const text = (x, max) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, max) : '');
const last = (list, max) => (list.length > max ? list.slice(list.length - max) : list);

function cleanDecision(d) {
  if (!d || typeof d !== 'object' || !Number.isSafeInteger(d.tick) || d.tick < 0 || ms(d.at) === null || !OUTCOMES.includes(d.outcome)) return null;
  const sym = text(d.sym, 16);
  return { tick: d.tick, at: d.at, action: text(d.action, 20) || 'hold', token: adr(d.token), sym: sym || null, why: text(d.why, 200), outcome: d.outcome, tx: hash(d.tx) };
}
function cleanTrade(x) {
  if (!x || typeof x !== 'object' || !hash(x.tx) || !adr(x.token) || ms(x.at) === null || (x.side !== 'buy' && x.side !== 'sell')) return null;
  const sym = text(x.sym, 16);
  return { tx: hash(x.tx), at: x.at, tick: Number.isSafeInteger(x.tick) && x.tick >= 0 ? x.tick : Math.floor(x.at / 3600000), side: x.side, token: adr(x.token), sym: sym || null,
    usdc: Number.isFinite(x.usdc) && x.usdc >= 0 ? x.usdc : null };
}
function cleanEvent(e) {
  if (!e || typeof e !== 'object' || ms(e.at) === null || !KINDS.includes(e.kind)) return null;
  return { at: e.at, kind: e.kind, text: text(e.text, 200), tx: hash(e.tx) };
}
const cleanList = (list, clean, max) => last((Array.isArray(list) ? list : []).map(clean).filter(Boolean), max);
const empty = (agent = null) => ({ v: 1, agent, decisions: [], trades: [], events: [] });

/** the saved log of a block's agent, sanitised; never throws; empty arrays when absent or unreadable */
export function readLog(storage, block) {
  const b = adr(block);
  if (!b) return empty();
  try {
    const x = JSON.parse(storage.getItem(LOG_PREFIX + b) || 'null');
    if (!x || typeof x !== 'object') return empty();
    return { v: 1, agent: adr(x.agent), decisions: cleanList(x.decisions, cleanDecision, LOG_MAX.decisions),
      trades: cleanList(x.trades, cleanTrade, LOG_MAX.trades), events: cleanList(x.events, cleanEvent, LOG_MAX.events) };
  } catch (_) { return empty(); }
}
/* the log to add to: this agent's own (another wallet's log on the same block is not continued under this agent's name) */
function ouvrir(storage, block, agent) {
  const b = adr(block), a = adr(agent);
  if (!b || !a) return null;
  const log = readLog(storage, b);
  return { b, log: log.agent && log.agent !== a ? empty(a) : { ...log, agent: a } };
}
function ecrire(storage, b, log) {
  try { storage.setItem(LOG_PREFIX + b, JSON.stringify(log)); return true; } catch (_) { return false; }
}
/** one decision per hour tick: a second write for the same tick REPLACES the first (its outcome is known later than its why) */
export function recordDecision(storage, block, agent, decision) {
  const o = ouvrir(storage, block, agent), d = cleanDecision(decision);
  if (!o || !d) return false;
  const autres = o.log.decisions.filter((x) => x.tick !== d.tick);
  o.log.decisions = last([...autres, d].sort((p, q) => p.tick - q.tick), LOG_MAX.decisions);
  return ecrire(storage, o.b, o.log);
}
/** one trade per transaction hash: a hash already there is left as it is */
export function recordTrade(storage, block, agent, trade) {
  const o = ouvrir(storage, block, agent), x = cleanTrade(trade);
  if (!o || !x) return false;
  if (o.log.trades.some((y) => y.tx === x.tx)) return false;
  o.log.trades = last([...o.log.trades, x], LOG_MAX.trades);
  return ecrire(storage, o.b, o.log);
}
export function recordEvent(storage, block, agent, event) {
  const o = ouvrir(storage, block, agent), e = cleanEvent(event);
  if (!o || !e) return false;
  o.log.events = last([...o.log.events, e], LOG_MAX.events);
  return ecrire(storage, o.b, o.log);
}
/* ── 2026-11-23 — the SHADOW ledger of the reference-gap brain (agent-bloc.js ordreAgentV2, pasOmbre): what that brain WOULD have done,
 *   never traded. A record of its own (block-agent-shadow-v2-<block>), apart from the wallet record and from the log: a shadow write
 *   that fails (a full storage) can never cost the agent its key, its state or a decision. Nothing secret. ── */
export const SHADOW_PREFIX = 'block-agent-shadow-v2-';
export const SHADOW_MAX = Object.freeze({ open: 12, closed: 24, volumes: 200 });
const fini = (x) => typeof x === 'number' && Number.isFinite(x);
function cleanShadow(x) {
  if (!x || typeof x !== 'object' || ms(x.since) === null) return null;
  const ouvertes = {};
  for (const [k, o] of Object.entries(x.ouvertes && typeof x.ouvertes === 'object' ? x.ouvertes : {}).slice(0, SHADOW_MAX.open)) {
    const a = adr(k);
    if (!a || !o || typeof o !== 'object' || !(fini(o.prix) && o.prix > 0) || !(fini(o.usd) && o.usd > 0) || !Number.isSafeInteger(o.heure) || !(fini(o.coutBps) && o.coutBps >= 0)) continue;
    ouvertes[a] = { at: ms(o.at) || 0, heure: o.heure, prix: o.prix, usd: o.usd, coutBps: o.coutBps, sym: text(o.sym, 16) || null };
  }
  const clos = last((Array.isArray(x.clos) ? x.clos : []).filter((c) => c && typeof c === 'object' && adr(c.token) && fini(c.netPct) && fini(c.entree) && fini(c.sortie))
    .map((c) => ({ at: ms(c.at) || 0, token: adr(c.token), sym: text(c.sym, 16) || null, entree: c.entree, sortie: c.sortie, netPct: c.netPct, heures: fini(c.heures) ? c.heures : null })), SHADOW_MAX.closed);
  const j = x.jour && typeof x.jour === 'object' ? x.jour : {};
  const jour = { ...(typeof j.day === 'string' ? { day: j.day.slice(0, 10) } : {}), ...(Number.isSafeInteger(j.today) && j.today >= 0 ? { today: j.today } : {}),
    /* review 2026-11-23: a negative volume would lower the 24 h sum — dropped */
    volumes: last((Array.isArray(j.volumes) ? j.volumes : []).filter((v) => v && fini(v.t) && fini(v.usdc) && v.usdc >= 0).map((v) => ({ t: v.t, usdc: v.usdc })), SHADOW_MAX.volumes) };
  const d = x.dernier && typeof x.dernier === 'object' && ms(x.dernier.at) !== null ? { at: x.dernier.at, texte: text(x.dernier.texte, 200) } : null;
  return { v: 1, agent: adr(x.agent), since: x.since, n: Number.isSafeInteger(x.n) && x.n >= 0 ? x.n : 0, gagnants: Number.isSafeInteger(x.gagnants) && x.gagnants >= 0 ? x.gagnants : 0,
    netPct: fini(x.netPct) ? x.netPct : 0, ouvertes, clos, jour, dernier: d };
}
/** the shadow ledger of THIS agent on this block, sanitised; null when absent, unreadable, or another wallet's */
export function readShadow(storage, block, agent) {
  const b = adr(block), a = adr(agent);
  if (!b || !a) return null;
  try { const x = cleanShadow(JSON.parse(storage.getItem(SHADOW_PREFIX + b) || 'null')); return x && x.agent === a ? x : null; } catch (_) { return null; }
}
/** false on any failure; never throws */
export function writeShadow(storage, block, agent, ledger) {
  const b = adr(block), a = adr(agent), x = cleanShadow({ ...(ledger || {}), agent: a });
  if (!b || !a || !x) return false;
  try { storage.setItem(SHADOW_PREFIX + b, JSON.stringify(x)); return true; } catch (_) { return false; }
}
/** "this agent's page is open": written each minute by the open tab */
export function writeBeat(storage, block, now) {
  const b = adr(block);
  if (!b || !Number.isFinite(now)) return false;
  try { storage.setItem(BEAT_PREFIX + b, String(Math.floor(now))); return true; } catch (_) { return false; }
}

/** every agent this browser holds, one per block. READ-ONLY, and no returned object carries the key: each one is built field by field. */
export function listLocalAgents(storage, now = Date.now()) {
  const names = [];
  try { for (let i = 0; i < storage.length; i++) names.push(String(storage.key(i))); } catch (_) { return []; }
  const today = new Date(now).toISOString().slice(0, 10), out = [];
  for (const name of names) {
    const m = RECORD_RE.exec(name);
    if (!m) continue;
    let x = null;
    try { x = JSON.parse(storage.getItem(name) || 'null'); } catch (_) { x = null; }
    /* the same two checks as the agent page: a record that is not a wallet is not an agent */
    if (!x || typeof x !== 'object' || typeof x.key !== 'string' || !SECRET_RE.test(x.key) || typeof x.address !== 'string' || !ADDR_RE.test(x.address)) continue;
    const block = m[1], address = x.address, owner = adr(x.owner), running = x.running === true;
    let beat = NaN;
    try { beat = Number(storage.getItem(BEAT_PREFIX + block)); } catch (_) { beat = NaN; }
    const tabOpen = Number.isFinite(beat) && beat > 0 && Math.abs(now - beat) < TAB_OPEN_MS;
    const c = x.caps && typeof x.caps === 'object' ? x.caps : null;
    const caps = c && [c.parTrade, c.tradesParJour, c.volume24h, c.stopPertePct].every((n) => Number.isFinite(n) && n > 0)
      ? { parTrade: c.parTrade, tradesParJour: c.tradesParJour, volume24h: c.volume24h, stopPertePct: c.stopPertePct } : null;
    const saved = readLog(storage, block), log = saved.agent && saved.agent !== address ? empty(address) : saved;
    out.push({
      block, address, owner, funded: !!owner, running, stoppedByLoss: !running && !!x.stopPerte, tabOpen,
      status: !owner ? 'not funded' : running ? (tabOpen ? 'trading' : 'paused') : 'stopped',
      caps, baseUsd: Number.isFinite(x.baseUsd) && x.baseUsd > 0 ? x.baseUsd : null, created: ms(x.created),
      tradesToday: x.day === today && Number.isInteger(x.today) && x.today > 0 ? x.today : 0,
      traded: (Array.isArray(x.traded) ? x.traded : []).map(adr).filter(Boolean),
      lastDecision: log.decisions.length ? log.decisions[log.decisions.length - 1] : null,
      decisions: log.decisions, trades: log.trades, events: log.events,
    });
  }
  return out.sort((p, q) => ORDER[p.status] - ORDER[q.status] || (q.created || 0) - (p.created || 0) || (p.block < q.block ? -1 : 1));
}
