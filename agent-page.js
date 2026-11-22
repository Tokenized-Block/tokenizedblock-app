/* agent-page.js — agent.html?block=<address>: a block's REAL agent (Phil 2026-11-21: "build the agent page and the Autonomy button").
 * The money mechanics are the fly's (fly-brain.js auto wallet, reviewed 2026-11-08 and proven on a fork): a key made and kept ONLY in
 *   this browser (fly-wallet.js, @noble), ONE funding transaction signed by the user's wallet, Start / Stop / Withdraw all to the wallet
 *   that funded it, the user's limits checked here before every signature, every call checked by fly-guard.js, the interface fee exactly
 *   "0", signed transactions relayed by the server's guarded relay (/api/fly/relay), one tab at a time.
 * What changes: WHO decides — the block's brain (agent-bloc.js ordreAgent, the ghost decider, seeded by block and hour); v1 executes
 *   only a buy / sell of a BUYABLE liquid tokenized stock of the measured pool table; every other decision is logged as ghost.
 * SECURITY REVIEW 2026-11-22 (independent, read-only) — every finding addressed here, marked [H1] [M1]… at its place.
 *   Residual, said plainly: the page checks the planner's SUMMARY (amount, minimum received vs the market price, fee 0) and fly-guard
 *   checks every address in the calldata; it does not decode each router's calldata to prove the summary matches it [M6, partly].
 * Text from the server or a node is never written as HTML. */
import { checkPlanCalls, KNOWN } from './fly-guard.js';
import { dayOf, reserveTrade, reserveVolume, countedToday } from './fly-day.js';
import { ordreAgent, PART_GAIN_TBLOCK } from './agent-bloc.js';
import { USDC_BASE, displayShort } from './frais-creation.js';
import { selecteur } from './keccak.js';
/* 2026-11-22: its decisions, trades and events are KEPT in this browser (agents-local.js: a record apart from the wallet, nothing secret) */
import { readLog, recordDecision, recordTrade, recordEvent, writeBeat } from './agents-local.js';

const $ = (id) => document.getElementById(id);
const ADDR_RE = /^0x[0-9a-f]{40}$/, HASH_RE = /^0x[0-9a-f]{64}$/;
const BLOC = String(new URLSearchParams(location.search).get('block') || '').toLowerCase();
const GAS_ETH = 200000000000000n /* 0.0002 ETH */, ETH_KEEP = 5000000000000n, LOG_MAX = 200, TICK_MS = 60000;
const KEY = 'block-agent-v1-' + BLOC;
const DEC_STOCK = 8; /* tokenized stocks: 8 decimals (memory note, measured); used to VALUE only, sells send the raw balance */
/* 2026-11-22 (Phil: "open TBLOCK and the blocks to the agent"). COPIED from tblock-hold.js (TBLOCK, TBLOCK_POOL: read on chain from the
 *   PoolManager Initialize log, block 55,156,509; that module is server-only) — test-agent-page checks they stay EQUAL to it. */
const TBLOCK = '0xb200000000000000000000ba9bf8330307f8830e';
const TBLOCK_HOOK_BASESTONK = '0x3e6b46810b1fd5085086fd1417e8adb02f34a044';
const WTCOIN = '0x5cda0e1ca4ce2af96315f7f8963c85399c172204';
const DEC_B20 = 18; /* TBLOCK and every block: B20 tokens, 18 decimals */
const decimalesDe = (tok) => (st.stocks.has(tok) || st.tous.includes(tok) ? DEC_STOCK : DEC_B20);
/* the CLOSED list fly-guard may accept on top of its own, for the agent only: TBLOCK's route (BaseStonk hook, wtCOIN pivot) and our
 *   7030 hook (blocks); filled at start from hook-7030-descripteur.js */
let EXTRAS = [TBLOCK_HOOK_BASESTONK, WTCOIN];
const PERTE_MAX_PCT = 5; /* [M6] the minimum received must be worth at least 95 % of what is paid, at the market price */
/* [M2] a Stop pressed here is kept in memory too: a failed save can never bring the agent back to "running" */
const st = { account: null, s: null, W: null, busy: false, funding: false, withdrawing: false, stopMemoire: false, stocks: new Set(), syms: {}, symsTable: {}, tous: [] };
let MODE_ACTION = false; /* true: a stock agent (it trades the stock in the URL); false: a block's agent */

/* ── text only ── */
const clock = () => new Date().toISOString().slice(11, 19) + ' UTC';
function ligne(quand, parts) {
  const p = document.createElement('div'); p.append(quand + ' · ');
  for (const x of parts) {
    if (x && x.tx && HASH_RE.test(String(x.tx).toLowerCase())) { const a = document.createElement('a'); a.href = 'https://basescan.org/tx/' + x.tx; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'tx ' + x.tx.slice(0, 10) + '…'; p.append(a); }
    else if (x && x.b != null) { const b = document.createElement('b'); b.textContent = String(x.b); p.append(b); }
    else p.append(String(x));
  }
  $('log').prepend(p);
  while ($('log').children.length > LOG_MAX) $('log').lastChild.remove();
}
function note(...parts) { ligne(clock(), parts); }
/* ── its saved log (2026-11-22, Phil's capture: after a reload the page showed "Its decisions show here" and nothing else, not even the
 *   buy it had made an hour before — every line lived in the DOM only). Decisions, trades and events are kept by agents-local.js and
 *   painted back on load, each with ITS OWN saved time. Text only. ── */
const horodate = (ms) => { const d = new Date(ms); return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '—'; };
const sansAttente = () => { const v = $('logVide'); if (v) v.remove(); };
function peindreJournal() {
  const log = readLog(localStorage, BLOC);
  if (!st.s || (log.agent && log.agent !== st.s.address)) return 0;
  const dits = new Set(log.decisions.map((d) => d.tx).filter(Boolean));
  const entrees = [
    ...log.events.map((e) => ({ at: e.at, parts: [e.kind === 'auto-stop' || e.kind === 'error' ? { b: e.kind } : '', (e.kind === 'auto-stop' || e.kind === 'error' ? ': ' : '') + e.text, ...(e.tx ? [' ', { tx: e.tx }] : [])] })),
    ...log.decisions.map((d) => ({ at: d.at, parts: [d.why || d.action, ' · ', { b: d.outcome }, ...(d.tx ? [' · ', { tx: d.tx }] : [])] })),
    /* a trade whose decision is no longer kept still shows, alone */
    ...log.trades.filter((x) => !dits.has(x.tx)).map((x) => ({ at: x.at, parts: [{ b: x.side.toUpperCase() + ' ' + (x.sym || st.syms[x.token] || displayShort(x.token)) }, x.usdc !== null ? ' · ' + x.usdc.toFixed(2) + ' USDC · ' : ' · ', { tx: x.tx }] })),
  ].sort((p, q) => p.at - q.at);
  if (entrees.length) sansAttente();
  for (const e of entrees) ligne(horodate(e.at), e.parts); /* oldest first: the newest ends on top */
  return entrees.length;
}
const evenement = (kind, text, tx = null) => { try { if (st.s) recordEvent(localStorage, BLOC, st.s.address, { at: Date.now(), kind, text: String(text).slice(0, 200), tx }); } catch (_) { /* a log that cannot be kept never stops the agent */ } };
/* ── "its page is open": a mark in this browser each minute and, when it is funded and listed, a short text signed by the agent's key
 *   for the public Autonomous dashboard (agent-heartbeat.js: no key, no funding wallet, no balance in it). A failure is silent and never
 *   stops or delays the agent; one at a time; once stopped, ONE "stopped" then none. ── */
let HB = null, hbEnVol = false, hbArretDit = false;
async function battre() {
  if (!st.s) return;
  writeBeat(localStorage, BLOC, Date.now());
  const s = st.s;
  if (!s.owner || s.public === false || hbEnVol || (!s.running && hbArretDit)) return;
  hbEnVol = true;
  try {
    if (!HB) HB = await import('./agent-heartbeat.js');
    const status = s.running ? 'running' : 'stopped';
    const payload = HB.buildPayload({ agent: s.address, block: BLOC, status, at: Date.now(), baseUsd: s.baseUsd > 0 ? s.baseUsd : null, tradesToday: countedToday(s, dayOf()), log: readLog(localStorage, BLOC) });
    const signature = HB.signHeartbeat(payload, s.key);
    const r = await HB.sendHeartbeat(payload, signature);
    /* an answer came (accepted or refused): a "stopped" is not said twice; no answer at all: it is tried again next minute */
    if (!(r && r.network)) hbArretDit = status === 'stopped';
  } catch (_) { /* silent */ } finally { hbEnVol = false; }
}
const say = (id, t) => { $(id).textContent = t; };
const usd6 = (x) => (Number(BigInt(x)) / 1e6).toFixed(2);
function champ(id, min, max) { const el = $(id); let v = Number(el.value); if (!Number.isFinite(v)) v = min; v = Math.min(max, Math.max(min, Math.round(v))); el.value = String(v); return v; }
const limitesChamps = () => ({ parTrade: champ('cap', 1, 100), tradesParJour: champ('day', 1, 24), volume24h: champ('vol', 1, 1000), stopPertePct: champ('loss', 1, 50) });
/* [M1] the limits that RUN are the saved ones (set at Start and on every change), never the page's defaults after a reload */
const limites = () => (st.s && st.s.caps ? st.s.caps : limitesChamps());

/* ── storage: the key lives here only ── */
function charger() {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!x || !/^0x[0-9a-f]{64}$/.test(x.key) || !ADDR_RE.test(x.address)) return null;
    x.owner = ADDR_RE.test(String(x.owner)) ? x.owner : null;
    x.traded = Array.isArray(x.traded) ? x.traded.filter((a) => ADDR_RE.test(a)) : [];
    x.couts = x.couts && typeof x.couts === 'object' ? Object.fromEntries(Object.entries(x.couts).filter(([a, v]) => ADDR_RE.test(a) && Number(v) > 0)) : {};
    const c = x.caps && typeof x.caps === 'object' ? x.caps : null;
    x.caps = c && [c.parTrade, c.tradesParJour, c.volume24h, c.stopPertePct].every((n) => Number.isFinite(n) && n > 0) ? c : null;
    x.running = x.running === true;
    /* 2026-11-22: the hour of the first buy of each token it holds (its "held N hours" exit), and its choice to be listed or not */
    x.depuis = x.depuis && typeof x.depuis === 'object' ? Object.fromEntries(Object.entries(x.depuis).filter(([a, v]) => ADDR_RE.test(a) && Number.isSafeInteger(v) && v >= 0)) : {};
    if (typeof x.public !== 'boolean') delete x.public;
    return x;
  } catch (_) { return null; }
}
/* 2026-11-22 (Phil's capture: "This browser did not keep the key: no wallet was created"): this site's storage is shared with the whole
 *   app, whose caches can fill it. When a save fails, the app's REBUILDABLE caches are dropped (immutable chain reads, the block creators:
 *   the app reads them again) and the save is tried again. Never a wallet key, an agent, a memory or a setting. */
const CACHES_RECONSTRUCTIBLES = ['tb-rpc-immuable-v1', 'tb-createurs-v1'];
function ecrire() { localStorage.setItem(KEY, JSON.stringify(st.s)); return JSON.parse(localStorage.getItem(KEY)).key === st.s.key; }
function sauver() {
  try { return ecrire(); } catch (_) { /* full: free the rebuildable caches below */ }
  const liberes = [];
  try {
    const cles = []; for (let i = 0; i < localStorage.length; i++) cles.push(localStorage.key(i));
    for (const k of cles) if (CACHES_RECONSTRUCTIBLES.includes(k) || /^tb-rpc-essai-/.test(String(k))) { localStorage.removeItem(k); liberes.push(k); }
  } catch (_) { /* storage unreadable */ }
  try { const ok = ecrire(); if (ok && liberes.length) note('this site\'s storage was full: the app\'s rebuildable caches (' + liberes.join(', ') + ') were cleared to keep the agent\'s wallet'); return ok; }
  catch (e) { st.dernierRefus = String((e && e.name) || 'Error') + ': ' + String((e && e.message) || e).slice(0, 100) + occupation(); return false; }
}
/* 2026-11-22 (Phil: "what do we have too much of?"): a static audit could not explain a full storage (worst case ~0.8-1.5 M chars of
 *   ~5 MB); on a failure the page SAYS what takes the room, by key prefix (names and sizes only, never a value) */
function occupation() {
  try {
    const par = new Map(); let tout = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = String(localStorage.key(i)), n = k.length + String(localStorage.getItem(k) || '').length; tout += n;
      const pre = k.replace(/0x[0-9a-fA-F]{40}.*$/, '<adr>').replace(/-v?\d+$/, '').slice(0, 40);
      par.set(pre, (par.get(pre) || 0) + n);
    }
    const top = [...par].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, n]) => k + ' ' + Math.round(n / 1000) + 'k');
    return ' — this site stores ' + Math.round(tout / 1000) + 'k characters; most: ' + top.join(', ');
  } catch (_) { return ''; }
}
/* [M2] a Stop pressed in another tab is obeyed (the stored state is read again), but a Stop kept in memory here wins over storage */
function relire() { const x = charger(); if (x && st.s && x.key === st.s.key) st.s = x; if (st.s && st.stopMemoire) st.s.running = false; return st.s; }
/* [M2] fail closed: a state that cannot be saved before money moves stops the agent */
function sauverOuArreter(pourquoi) { if (sauver()) return true; st.stopMemoire = true; if (st.s) st.s.running = false; note({ b: 'stopped' }, ': this browser could not save the agent\'s state (' + pourquoi + ') — nothing more is sent'); return false; }
async function wallet() { if (!st.W) st.W = await import('./fly-wallet.js'); return st.W; }

function rendre() {
  const s = st.s;
  $('wallet').textContent = '';
  if (!s) $('wallet').textContent = 'No agent wallet for this in this browser yet.';
  else {
    $('wallet').append('Agent wallet ', Object.assign(document.createElement('b'), { textContent: displayShort(s.address) }), ' (');
    $('wallet').append(Object.assign(document.createElement('a'), { href: 'https://basescan.org/address/' + s.address, target: '_blank', rel: 'noopener', textContent: 'Basescan' }));
    $('wallet').append(') · funded by ' + (s.owner ? displayShort(s.owner) : 'nobody yet') + ' · ' + countedToday(s, dayOf()) + ' trade(s) today');
  }
  const bouge = st.funding || st.withdrawing;
  $('create').disabled = !!s || !ADDR_RE.test(BLOC) || !$('picker').hidden;
  $('fund').disabled = !s || bouge;
  $('start').disabled = !s || !s.owner || s.running || bouge;
  $('stop').disabled = !s || !s.running;
  $('withdraw').disabled = !s || !s.owner || bouge;
  $('export').disabled = !s;
  /* the glow-up (Phil 2026-11-22): the status pill, the steps done, the stats — text only */
  const on = !!(s && s.running);
  $('pill').classList.toggle('on', on);
  say('pillTxt', !s ? 'No wallet yet' : on ? 'Trading alone' : s.stopPerte ? 'Stopped by your loss limit' : !s.owner ? 'Not funded' : 'Stopped');
  $('etape1').classList.toggle('fait', !!st.account || !!(s && s.owner));
  $('etape2').classList.toggle('fait', !!s);
  $('etape3').classList.toggle('fait', !!(s && s.owner));
  $('etape4').classList.toggle('fait', on);
  say('vTrades', s ? String(countedToday(s, dayOf())) + ' / ' + String(limites().tradesParJour) : '—');
  /* its wallet, always in view (Phil 2026-11-22): the full address, Copy, Basescan, and its USDC / ETH read on chain */
  $('adrAgent').hidden = !s;
  if (s) {
    say('adrTxt', s.address); $('adrScan').href = 'https://basescan.org/address/' + s.address;
    say('adrSoldes', st.soldes ? usd6(st.soldes.usdc) + ' USDC · ' + (Number(BigInt(st.soldes.eth)) / 1e18).toFixed(5) + ' ETH' : 'reading its balance…');
  }
  if (!st.vue && st.soldes && s && !s.traded.length) say('vValeur', '$' + usd6(st.soldes.usdc));
  if (st.vue) {
    say('vValeur', Number.isFinite(st.vue.valeur) ? '$' + st.vue.valeur.toFixed(2) : 'not priced');
    const b = s && s.baseUsd > 0 ? s.baseUsd : null;
    say('vResultat', b && Number.isFinite(st.vue.valeur) ? (st.vue.valeur >= b ? '+' : '') + ((st.vue.valeur / b - 1) * 100).toFixed(1) + ' %' : '—');
    say('vTblock', st.vue.tblock > 0 ? st.vue.tblock.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '0');
  }
  say('state',!s ? 'No agent wallet yet.' : s.running ? 'TRADING ALONE — its brain decides each hour; Stop halts it.' : s.stopPerte ? 'Stopped by your loss limit: press Start to resume.' : 'Stopped.');
}

/* ── server reads (the fly's routes) ── */
const postJson = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((x) => x.json());
async function compte(token) {
  const r = await fetch('/api/fly/account/' + st.s.address + (token ? '?token=' + token : ''), { cache: 'no-store' }).then((x) => x.json());
  if (!r || !r.ok) throw Object.assign(new Error('balances not read: ' + String((r && r.why) || 'no answer').slice(0, 120)), { transient: true });
  return r;
}
async function lireSoldes() { if (!st.s) return; try { const a = await compte(); st.soldes = { usdc: a.usdc, eth: a.eth }; } catch (_) { /* kept as last read */ } rendre(); }
async function marche() {
  const d = await fetch('/api/trending', { cache: 'no-store' }).then((x) => x.json());
  if (!d || d.ok !== true || !Array.isArray(d.lignes)) throw Object.assign(new Error('market not read'), { transient: true });
  /* the same mapping as the server's ghost tick (serveur-web.js tourFantome) */
  const lignes = d.lignes.filter((l) => l && /^0x[0-9a-fA-F]{40}$/.test(String(l.adr || '')) && Number(l.prixUsd) > 0)
    .map((l) => ({ adr: String(l.adr).toLowerCase(), sym: l.sym || null, prix: Number(l.prixUsd), vol24: Number(l.volume24hUsd) || 0, ch1: Number(l.change1h) || 0, ch24: Number(l.change24h) || 0,
      liq: l.liquiditePapier ? 0 : (Number(l.liquiditeUsd) || 0), agent: l.emetteur !== true }));
  /* [H1] buyable = the Market's own Buy rule on the measured table pool: the server's route judged ACHETABLE on its table pool */
  const achetables = new Set(((d.actionsChaine && d.actionsChaine.liste) || []).filter((x) => x && x.route === 'ACHETABLE' && x.table === true).map((x) => String(x.adr).toLowerCase()));
  /* 2026-11-22: a block (not a stock) the Market itself has a Buy for: its row carries a buy route and no refusal */
  const blocsAchetables = new Set(d.lignes.filter((l) => l && l.emetteur !== true && l.achat && !l.achatRefus && !l.liquiditePapier && Number(l.liquiditeUsd) >= 10000)
    .map((l) => String(l.adr).toLowerCase()).filter((a) => /^0x[0-9a-f]{40}$/.test(a) && a !== BLOC));
  /* 2026-11-22 (owner: "the stablecoin blocks are missing"): for the picker, the SAME buyable blocks with their name and the currency
   *   their Market row is paired with (the row's own quoteAdr / quoteSym), and how many block rows the Market holds — nothing invented */
  const blocsOfferts = d.lignes.filter((l) => l && blocsAchetables.has(String(l.adr || '').toLowerCase()))
    .map((l) => ({ adr: String(l.adr).toLowerCase(), sym: l.sym || null, paireAdr: /^0x[0-9a-fA-F]{40}$/.test(String(l.quoteAdr || '')) ? String(l.quoteAdr).toLowerCase() : null, paireSym: l.quoteSym || null }));
  const blocsAuMarche = d.lignes.filter((l) => l && l.emetteur !== true).length;
  /* why a table stock has no Buy this hour: the server's own sentence for that stock (its measured gap, round trip or pool size) */
  const raisons = new Map(((d.actionsChaine && d.actionsChaine.liste) || []).filter((x) => x && x.table === true && x.route !== 'ACHETABLE' && typeof x.phrase === 'string' && x.phrase)
    .map((x) => [String(x.adr).toLowerCase(), x.phrase.slice(0, 240)]));
  /* measured on a server just started (2026-11-22): { ok:true, lignes:[], no stock verdict yet } — "not read yet" must never be shown
   *   as "nothing is buyable": the picker asks these two before it says none */
  const actionsLues = ((d.actionsChaine && d.actionsChaine.liste) || []).some((x) => x && x.table === true);
  /* a table stock the server did not judge in this round is "not measured", never "refused" (seen locally: 13 of 21 judged) */
  const jugees = new Set(((d.actionsChaine && d.actionsChaine.liste) || []).filter((x) => x && x.table === true && x.route).map((x) => String(x.adr).toLowerCase()));
  return { lignes, achetables, blocsAchetables, blocsOfferts, blocsAuMarche, raisons, jugees, actionsLues, blocsLus: blocsAuMarche > 0 };
}
/* the stablecoins the app knows: USDC, and the local-currency stablecoins of the Wallet's Cash in tables (wallet-fiat.js: measured,
 *   never a banned one). Those tables unread: USDC alone. */
async function stablesConnus() {
  const s = new Set([USDC_BASE.toLowerCase()]);
  try {
    const [F, P] = await Promise.all([import('./wallet-fiat.js'), import('./plan-franchissement.js')]);
    for (const a of [...Object.keys(F.MESURES_ROUTEES), ...F.A_VENIR.map((x) => x.adr)]) { const k = String(a).toLowerCase(); if (ADDR_RE.test(k) && !P.DEVISES_BANNIES.has(k)) s.add(k); }
  } catch (_) { /* USDC alone */ }
  return s;
}

/* ── 1 · connect ── */
const eth = () => window.ethereum || null;
/* review: on the picker, step 1 is hidden — the connection's message goes to the picker's note instead */
const sayConnexion = (t) => say($('picker').hidden ? 'liveState' : 'pickerNote', t);
async function connecter() {
  if (!eth()) { sayConnexion('No browser wallet found on this page (install one, or open the page inside your wallet).'); return; }
  try {
    const accs = await eth().request({ method: 'eth_requestAccounts' });
    const chain = String(await eth().request({ method: 'eth_chainId' })).toLowerCase();
    if (chain !== '0x2105') { sayConnexion('Your wallet is not on Base (chain ' + chain + '). Switch to Base and connect again.'); return; }
    st.account = String(accs[0] || '').toLowerCase();
    sayConnexion('Connected: ' + displayShort(st.account) + ' on Base.');
  } catch (e) { sayConnexion('Connection refused: ' + String((e && e.message) || e).slice(0, 120)); }
}

/* ── 2 · create ── */
async function creer() {
  if (!$('risk').checked) { say('state', 'Tick the box first.'); return; }
  if (st.s || !ADDR_RE.test(BLOC)) return;
  try {
    const W = await wallet(), key = W.newKeyHex();
    st.s = { v: 1, block: BLOC, key, address: W.addressOf(key), owner: null, running: false, day: '', today: 0, traded: [], couts: {}, caps: limitesChamps(), created: Date.now(), consentAt: Date.now(), ...($('publicToggle').checked ? {} : { public: false }) };
    if (!sauver()) { st.s = null; say('state', 'This browser did not keep the key' + (st.dernierRefus ? ' (' + st.dernierRefus + ')' : '') + ': no wallet was created (a key not kept would lose the money sent to it). A private window, or this site\'s data blocked, keeps nothing.'); return; }
    note('agent wallet created in this browser: ' + displayShort(st.s.address) + '. Nothing is in it yet.');
    evenement('created', 'agent wallet created in this browser. Nothing is in it yet.');
  } catch (e) { say('state', 'Not created: ' + String((e && e.message) || e).slice(0, 120)); }
  rendre();
}

/* ── 3 · fund: ONE transaction the user signs (USDC + gas ETH, batched when the wallet can) ── */
async function attendreRecu(h) {
  for (let k = 0; k < 60; k++) {
    const rc = await eth().request({ method: 'eth_getTransactionReceipt', params: [h] }).catch(() => null);
    if (rc) { if (rc.status !== '0x1') throw new Error('the funding failed on chain (' + h.slice(0, 10) + '…)'); return rc; }
    await new Promise((o) => setTimeout(o, 2000));
  }
  throw new Error('no receipt after 2 minutes (' + h.slice(0, 10) + '…): check it on Basescan before pressing Fund again');
}
async function financer() {
  if (st.funding || st.withdrawing || !st.s) return;
  /* [L2] the consent box, as the fly asks it */
  if (!$('risk').checked) { say('state', 'Tick the box first.'); return; }
  st.funding = true; rendre();
  try {
    if (!st.account) await connecter();
    if (!st.account) return;
    const chain = String(await eth().request({ method: 'eth_chainId' }).catch(() => '')).toLowerCase();
    if (chain !== '0x2105') { say('state', 'Your wallet is not on Base right now: nothing sent.'); return; }
    const usdc = BigInt(champ('budget', 1, 100)) * 1000000n;
    let held; try { held = await compte(); } catch (e) { say('state', 'The agent wallet could not be read, so nothing is sent (a retry could send twice): ' + e.message); return; }
    const needUsdc = usdc > BigInt(held.usdc) ? usdc - BigInt(held.usdc) : 0n, needEth = BigInt(held.eth) < GAS_ETH / 2n ? GAS_ETH : 0n;
    if (!needUsdc && !needEth) { relire(); if (!st.s.owner) { st.s.owner = st.account; sauver(); evenement('funded', 'already funded: ' + usd6(held.usdc) + ' USDC and gas'); void battre(); } say('state', 'Already funded: ' + usd6(held.usdc) + ' USDC and gas. Nothing sent.'); return; }
    const word = (a) => a.slice(2).toLowerCase().padStart(64, '0');
    const calls = [...(needUsdc ? [{ to: USDC_BASE, data: selecteur('transfer(address,uint256)') + word(st.s.address) + needUsdc.toString(16).padStart(64, '0'), value: '0x0' }] : []),
      ...(needEth ? [{ to: st.s.address, data: '0x', value: '0x' + needEth.toString(16) }] : [])];
    const unsupported = (err) => err && (err.code === 4200 || err.code === -32601 || err.code === -32602 || /not supported|does not exist|unsupported|version/i.test(String(err.message)));
    let batched = false;
    if (calls.length > 1) {
      for (const params of [{ version: '2.0.0', chainId: '0x2105', from: st.account, atomicRequired: true, calls }, { version: '1.0', chainId: '0x2105', from: st.account, calls }]) {
        if (batched) break;
        try { await eth().request({ method: 'wallet_sendCalls', params: [params] }); batched = true; note('funding sent in ONE signature: ' + usd6(needUsdc) + ' USDC + gas'); }
        catch (err) { if (!unsupported(err)) throw err; }
      }
    }
    if (batched) {
      say('state', 'Funding sent: waiting until it is mined (Fund stays off meanwhile)…');
      let vu = false;
      for (let k = 0; k < 60 && !vu; k++) { await new Promise((o) => setTimeout(o, 2000)); try { const a = await compte(); vu = BigInt(a.usdc) >= BigInt(held.usdc) + needUsdc && (!needEth || BigInt(a.eth) >= GAS_ETH / 2n); } catch (_) { /* again */ } }
      if (!vu) note('the funding is not seen mined after 2 minutes: check your wallet before pressing Fund again');
    } else {
      /* [L2] each send waits for its receipt before Fund can be pressed again (the fly does the same) */
      for (const c of calls) { const h = await eth().request({ method: 'eth_sendTransaction', params: [{ from: st.account, ...c }] }); note('sent ', { tx: h }); await attendreRecu(h); }
    }
    relire(); st.s.owner = st.account; sauver();
    evenement('funded', 'funded by your wallet: ' + usd6(needUsdc) + ' USDC' + (needEth ? ' and a little ETH for gas' : ''));
    void battre();
    say('state', 'Funded. Press Start to let it trade alone.');
    void lireSoldes();
  } catch (err) { say('state', 'Not funded: ' + String((err && err.message) || err).slice(0, 140)); }
  finally { st.funding = false; rendre(); }
}

/* ── one call signed by the agent's key, relayed by the guarded relay, waited for ── */
async function envoyer(c, { sweep = false } = {}) {
  const W = await wallet(), a = await compte();
  const g = await postJson('/api/fly/estimate', { from: st.s.address, to: c.to, data: c.data, value: sweep ? '0x1' : (c.value || '0x0') });
  if (!g || !g.ok) throw new Error((g && g.refused ? 'the chain refuses this call: ' : 'the gas estimate was not answered (nothing sent): ') + String((g && g.why) || 'no answer').slice(0, 120));
  const gas = BigInt(g.gas) * 13n / 10n, prio = 1000000n, maxFee = BigInt(a.baseFeePerGas) * 2n + prio;
  const value = sweep ? BigInt(a.eth) - gas * maxFee - ETH_KEEP : BigInt(c.value || '0x0');
  if (sweep && value <= 0n) return null;
  if (BigInt(a.eth) < gas * maxFee + value + (sweep ? 0n : ETH_KEEP)) throw new Error('out of ETH for gas: the agent stops (send it a little ETH, or withdraw)');
  const s = W.signTx({ chainId: 8453, nonce: BigInt(a.nonce), maxPriorityFeePerGas: prio, maxFeePerGas: maxFee, gas, to: c.to, value, data: c.data || '0x' }, st.s.key);
  const r = await postJson('/api/fly/relay', { raw: s.raw });
  if (!r || !r.ok) throw new Error('not sent: ' + String((r && r.why) || 'no answer').slice(0, 140));
  if (String(r.hash).toLowerCase() !== s.hash.toLowerCase()) throw new Error('the relay answered another transaction hash: stopped');
  for (let k = 0; k < 60; k++) {
    const q = await fetch('/api/fly/receipt/' + s.hash, { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
    if (q && q.ok && q.receipt) { if (q.receipt.status !== '0x1') throw new Error('failed on chain: ' + s.hash); return { hash: s.hash, value }; }
    await new Promise((o) => setTimeout(o, 2000));
  }
  throw new Error('no receipt after 2 minutes: check ' + s.hash + ' on Basescan before anything else');
}
/* a failure of the network or of the server's answer (not a refusal): fetch's TypeError ("Failed to fetch", "Load failed"), a timeout,
 *   an HTML error page where JSON was expected (SyntaxError), or a read marked transient */
const estReseau = (e) => !!e && (e.transient === true || e.name === 'AbortError' || e.name === 'TimeoutError' || e.name === 'SyntaxError'
  || /failed to fetch|networkerror|load failed|network request failed/i.test(String(e.message || '')));
/* one tab at a time; `bloquant`: wait for the lock (Withdraw) instead of skipping (an hour) */
const avecVerrou = (fn, bloquant = false) => (navigator.locks ? navigator.locks.request('block-agent-' + BLOC, bloquant ? {} : { ifAvailable: true }, (l) => (l ? fn() : 'locked')) : fn());

/* [L4] [M6] the agent's own checks on a plan, on top of fly-guard: fee exactly 0 means NO fee transfer and NO fee wallet anywhere;
 *   the minimum received must be worth at least (100 - PERTE_MAX_PCT) % of what is paid, at the market price read this hour */
function refusPlan(p, { side, montant, prix, jeton, tblock = false }) {
  const fee = String(KNOWN.feeWallet).toLowerCase().slice(2);
  let frais = 0;
  for (const c of p.aSigner || []) {
    const d = String(c.data || '').toLowerCase();
    if (d.startsWith('0xa9059cbb')) {
      /* the TBLOCK route only: its one interface-fee transfer, on USDC, to the fee wallet, at most FRAIS_TBLOCK_BPS */
      const ok = tblock && String(c.to).toLowerCase() === USDC_BASE.toLowerCase() && d.length === 138 && d.slice(34, 74) === fee
        && BigInt('0x' + d.slice(74)) * 10000n <= BigInt(montant) * BigInt(FRAIS_TBLOCK_BPS) && ++frais === 1;
      if (!ok) return 'a transfer in a trade plan (only the TBLOCK route\'s one 0.1 % app fee is accepted)';
      continue;
    }
    if (d.includes(fee)) return 'the app\'s fee wallet appears in a trade the agent pays no fee on';
  }
  const auMoins = String((p.resume && p.resume.recoitAuMoins) || '');
  if (!/^\d+$/.test(auMoins)) return 'the plan does not say its minimum received';
  if (!(prix > 0)) return 'no market price for this token this hour';
  const dec = decimalesDe(jeton);
  const paye = side === 'buy' ? Number(montant) / 1e6 : Number(montant) / 10 ** dec * prix;
  const recu = side === 'buy' ? Number(auMoins) / 10 ** dec * prix : Number(auMoins) / 1e6;
  if (!(recu >= paye * (1 - PERTE_MAX_PCT / 100))) return 'its minimum received ($' + recu.toFixed(2) + ') is worth less than ' + (100 - PERTE_MAX_PCT) + ' % of what it pays ($' + paye.toFixed(2) + ')';
  const ecart = p.resume && p.resume.reference && Number(p.resume.reference.ecartBps);
  if (Number.isFinite(ecart) && ecart > 100) return 'its price is ' + (ecart / 100).toFixed(1) + ' % off the pool\'s own price (the app allows 1 %)';
  return null;
}
/* TBLOCK's USD price, read by the server in its pool (the same source as the price top right of the app); null when not read */
async function prixTblock() {
  try {
    const h = await fetch('/api/tblock/hold', { cache: 'no-store', signal: AbortSignal.timeout(20000) }).then((x) => x.json());
    const u = h && h.ok ? Number(h.priceNow) : NaN, w = h && h.ok ? Number(h.wtcoinUsd) : NaN;
    /* both prices or none: the wtCOIN price bounds the pivot approval of the TBLOCK route */
    return Number.isFinite(u) && u > 0 && Number.isFinite(w) && w > 0 ? { usd: u, wtcoinUsd: w } : null;
  } catch (_) { return null; }
}
/* 2026-11-22 (review): the TBLOCK route (USDC -> wtCOIN on Aerodrome -> TBLOCK on Uniswap v4) needs, on top of the extras: an approval
 *   of the pivot wtCOIN bounded by the market (amount paid / wtCOIN price, +5 %), and a v4 swap that pays the signer (TAKE_ALL only,
 *   decoded by fly-guard v4PaieLAppelant). The app's 0.1 % interface fee stays on this route (the server keeps it for everyone below
 *   $15 of TBLOCK held; dropping it is a revenue decision, not the agent's): exactly ONE transfer, on USDC, to the fee wallet, at most
 *   FRAIS_TBLOCK_BPS of the amount paid. */
const FRAIS_TBLOCK_BPS = 10;
const garde = (ordre, montant, pTb) => (ordre.tblock && pTb
  ? { ...KNOWN, extras: EXTRAS, pivots: { [WTCOIN]: BigInt(Math.ceil(Number(montant) / 1e6 / pTb.wtcoinUsd * 1.05 * 1e18)).toString() }, v4TakeAll: true }
  : { ...KNOWN, extras: EXTRAS });

/* ── 4 · one hour, one decision ── */
async function heure() {
  relire();
  if (!st.s || !st.s.running || st.busy || st.stopMemoire) return;
  const tick = Math.floor(Date.now() / 3600000);
  if (st.s.dernierTick === tick) return; /* one decision per hour, kept across reloads */
  const tickAvant = st.s.dernierTick;
  st.busy = true;
  let parti = false, essaiTb = false;
  /* 2026-11-22: THE decision of this hour — what, why, and how it ended — kept in this browser (one per hour, written in `finally`) */
  let dec = null;
  try {
    const fait = await avecVerrou(async () => {
      const { lignes, achetables, blocsAchetables } = await marche();
      /* [H1] what it may buy this hour: the table, minus the pools the app refuses, and only what the Market itself can buy now; + the
       *   blocks the Market itself has a Buy for (2026-11-22: none passes today — measured, 1 buyable market row of 166 — they come as
       *   they do) */
      /* a stock agent: ONLY its stock, when the Market can buy it this hour (it can always sell what it holds) */
      const stocks = MODE_ACTION ? new Set(st.stocks.has(BLOC) && achetables.has(BLOC) ? [BLOC] : [])
        : new Set([...[...st.stocks].filter((a) => achetables.has(a)), ...blocsAchetables]);
      const prix = Object.fromEntries(lignes.map((l) => [l.adr, l.prix]));
      const pTb = await prixTblock(); if (pTb) prix[TBLOCK] = pTb.usd;
      /* what it holds, read on chain: USDC, and each token it traded (TBLOCK included: valued, never sold in v1) */
      const a = await compte();
      const tenues = {}; let valeur = Number(BigInt(a.usdc)) / 1e6, sansPrix = false, qTb = 0;
      /* review: TBLOCK is always read (first), then the traded tokens — a late TBLOCK never falls past the cap */
      for (const tok of [...new Set([...(st.s.traded.includes(TBLOCK) ? [TBLOCK] : []), ...st.s.traded])].slice(0, 13)) {
        const t = await compte(tok); const q = t.stock ? Number(BigInt(t.stock)) / 10 ** decimalesDe(tok) : 0;
        if (tok === TBLOCK) qTb = q;
        if (q > 0) { if (tok !== TBLOCK) tenues[tok] = q; if (prix[tok] > 0) valeur += q * prix[tok]; else sansPrix = true; }
      }
      /* [M5] a held stock without a price: no loss verdict this hour, and the base is never set from a partial value */
      if (sansPrix) valeur = NaN;
      st.vue = { valeur, tblock: qTb };
      relire();
      if (!(st.s.baseUsd > 0) && Number.isFinite(valeur)) { st.s.baseUsd = valeur; if (!sauverOuArreter('base value')) return; }
      const today = dayOf(), maintenant = Date.now();
      /* the brain: a block's own (seeded by the block); a stock agent's is seeded by its wallet — each agent its own, replayable */
      const r = ordreAgent({ tick, lignes, bloc: MODE_ACTION ? st.s.address : BLOC, stocks, tenues, couts: st.s.couts, usdc: Number(BigInt(a.usdc)) / 1e6, jour: st.s, maintenant, today, caps: limites(), base: st.s.baseUsd, valeur,
        depuis: st.s.depuis || {} /* the hour each held token was first bought: its exit rule (agent-bloc.js AGENT_EXIT), priced from every market row */,
        tblock: pTb ? TBLOCK : null /* no TBLOCK price read: no TBLOCK buy this hour (its minimum received could not be checked) */,
        /* review (liveness): a TBLOCK attempt that did not go through pauses TBLOCK for 6 hours — the brain decides meanwhile */
        aConvertir: Number(st.s.tblockPause) > tick ? 0 : Number(st.s.aConvertir) || 0 });
      st.s.dernierTick = tick;
      if (r.ordre && r.ordre.tblock) { essaiTb = true; st.s.tblockPause = tick + 6; /* cleared when the buy is done */ }
      if (!sauverOuArreter('the hour')) return;
      const jeton = (r.ordre && r.ordre.token) || (r.decision && r.decision.cible) || null;
      dec = { tick, at: maintenant, action: (r.decision && r.decision.action) || (r.stop ? 'stop' : 'hold'), token: jeton, sym: (jeton && st.syms[jeton]) || null, why: r.pourquoi, outcome: 'no order', tx: null };
      if (r.stop) { st.s.running = false; st.s.stopPerte = { at: maintenant, valeur }; sauver(); note({ b: 'auto-stop' }, ': ' + r.pourquoi); dec.outcome = 'stopped'; evenement('auto-stop', r.pourquoi); return; }
      if (!r.ordre) { note(r.pourquoi + (sansPrix ? ' (a held stock has no price this hour: no loss check)' : '')); return; }
      const sym = st.syms[r.ordre.token] || displayShort(r.ordre.token);
      const de = r.ordre.side === 'buy' ? USDC_BASE : r.ordre.token, vers = r.ordre.side === 'buy' ? r.ordre.token : USDC_BASE;
      const montant = r.ordre.side === 'buy' ? String(Math.round(r.ordre.usdc * 1e6)) : String((await compte(r.ordre.token)).stock || '0');
      if (!(BigInt(montant) > 0n)) { note(r.pourquoi + ' — nothing to ' + r.ordre.side); return; }
      /* from here an order exists: until its swap is mined, every way out is "not signed" (a throw: "failed", a Stop: "stopped") */
      dec.outcome = 'not signed';
      let txSwap = null;
      const q = new URLSearchParams({ de, vers, montant, compte: st.s.address, mouche: '1' });
      let p = await fetch('/api/rails/plan?' + q, { cache: 'no-store' }).then((x) => x.json()), fini = false, reserve = false;
      for (let round = 0; round < 3; round++) {
        if (!p || !p.ok) { note(r.ordre.side.toUpperCase() + ' ' + sym + ': no order (' + String((p && p.etat) || '?') + ')'); return; }
        if (!p.resume || String(p.resume.paye) !== montant) throw new Error('the plan does not pay the amount asked');
        const bps = p.resume.fraisBps;
        const fraisOk = (typeof bps === 'string' || typeof bps === 'number') && (String(bps) === '0' || (r.ordre.tblock && Number(bps) >= 0 && Number(bps) <= FRAIS_TBLOCK_BPS));
        if (!fraisOk) { note(sym + ': this route states an interface fee above what the agent accepts: nothing signed'); return; }
        /* the fly's guard, with the agent's CLOSED list on top (TBLOCK's hook and pivot, our 7030 hook) — nothing else */
        const refus = checkPlanCalls({ calls: p.aSigner, fly: st.s.address, pay: de, receive: vers, amount: montant, nowSec: Math.floor(Date.now() / 1000), known: garde(r.ordre, montant, pTb) });
        if (refus) throw new Error('the agent refused to sign: ' + refus.why);
        /* [L4] [M6] on the swap round (not the approvals), the agent's own checks */
        if (p.etat !== 'APPROBATIONS') { const no = refusPlan(p, { side: r.ordre.side, montant, prix: prix[r.ordre.token], jeton: r.ordre.token, tblock: !!r.ordre.tblock }); if (no) { note(r.ordre.side.toUpperCase() + ' ' + sym + ': not signed — ' + no); return; } }
        for (const c of p.aSigner) {
          if (!relire().running || st.stopMemoire) { note('stopped before sending: nothing more goes out'); dec.outcome = 'stopped'; return; }
          if (!reserve) {
            /* [M2] the slot, the volume and the token are SAVED before the first send — or nothing goes out */
            Object.assign(st.s, reserveTrade(st.s, today));
            const vol = r.ordre.side === 'buy' ? r.ordre.usdc : Number(montant) / 10 ** decimalesDe(r.ordre.token) * (prix[r.ordre.token] || 0); /* [L3] sells count too; review: a block sells at 18 decimals */
            Object.assign(st.s, reserveVolume(st.s, maintenant, vol));
            /* [M4] the token is listed BEFORE the swap: a swap that mines without its receipt seen is still withdrawn and valued */
            if (!st.s.traded.includes(r.ordre.token)) st.s.traded.push(r.ordre.token);
            if (!sauverOuArreter('the trade slot')) return;
            reserve = true; parti = true;
          }
          const e = await envoyer(c);
          note(r.ordre.side.toUpperCase() + ' ' + sym + ' · ' + String(c.nom || c.role || 'call').slice(0, 60) + ' mined · ', { tx: e.hash });
          if (p.etat !== 'APPROBATIONS') txSwap = e.hash; /* the swap round only (never an approval): its LAST mined call */
        }
        if (p.etat !== 'APPROBATIONS') { fini = true; if (txSwap) { dec.outcome = 'traded'; dec.tx = txSwap.toLowerCase(); } break; }
        p = await fetch('/api/rails/plan?' + q, { cache: 'no-store' }).then((x) => x.json());
      }
      if (!fini) { note(sym + ': still asking for approvals after 3 rounds: no swap'); return; }
      /* [M3] its cost: the USDC paid, kept for its take-gain / cut-loss rule; a sell clears it.
       *   2026-11-22: a sell's REALISED gain (USDC received, read on chain, minus its cost) sends half to `aConvertir` (TBLOCK next);
       *   a TBLOCK buy spends from it. A gain that cannot be read is not counted (nothing invented). */
      let recuVente = null;
      if (r.ordre.side === 'sell') { try { recuVente = Number(BigInt((await compte()).usdc) - BigInt(a.usdc)) / 1e6; } catch (_) { recuVente = null; } }
      /* the trade is KEPT (only after its swap is mined): its hash, side, token, and the USDC paid (a buy) or read back on chain (a sell) */
      if (txSwap) recordTrade(localStorage, BLOC, st.s.address, { tx: txSwap.toLowerCase(), at: Date.now(), tick, side: r.ordre.side, token: r.ordre.token, sym: st.syms[r.ordre.token] || null, usdc: r.ordre.side === 'buy' ? r.ordre.usdc : recuVente });
      relire();
      /* the hour of a token's FIRST buy is kept until it is sold: the exit rule's "held N hours" */
      if (!r.ordre.tblock) { st.s.depuis = st.s.depuis || {}; if (r.ordre.side === 'buy') st.s.depuis[r.ordre.token] ??= tick; else delete st.s.depuis[r.ordre.token]; }
      if (r.ordre.tblock) { st.s.aConvertir = Math.max(0, (Number(st.s.aConvertir) || 0) - r.ordre.usdc); st.s.tblockPause = 0; }
      else if (r.ordre.side === 'buy') st.s.couts[r.ordre.token] = (Number(st.s.couts[r.ordre.token]) || 0) + r.ordre.usdc;
      else {
        const cout = Number(st.s.couts[r.ordre.token]) || 0; delete st.s.couts[r.ordre.token];
        if (recuVente !== null && cout > 0 && recuVente > cout) { const vers = (recuVente - cout) * PART_GAIN_TBLOCK; st.s.aConvertir = (Number(st.s.aConvertir) || 0) + vers; note('gain $' + (recuVente - cout).toFixed(2) + ': $' + vers.toFixed(2) + ' set aside for TBLOCK'); }
      }
      sauver();
      note({ b: r.ordre.side.toUpperCase() + ' ' + sym + ' done' }, ' — ' + r.pourquoi);
    });
    if (fait === 'locked') note('another tab is running this agent: this tab does nothing');
  } catch (err) {
    /* review (liveness): a TBLOCK attempt refused BEFORE anything was sent does not stop the agent: TBLOCK pauses 6 h, the brain goes on */
    if (dec && dec.outcome !== 'traded') dec.outcome = essaiTb && !parti ? 'not signed' : 'failed';
    if (essaiTb && !parti) note('TBLOCK buy not signed: ' + String((err && err.message) || err).slice(0, 160) + ' — nothing sent; TBLOCK waits 6 h, the brain decides meanwhile');
    /* 2026-11-22 (Phil's capture: "error, the agent stops: Failed to fetch" — the server restarting during a deploy): a NETWORK failure
     *   before anything was sent never stops the agent; the hour is NOT spent, it tries again next minute */
    else if (estReseau(err) && !parti) {
      relire(); if (st.s && st.s.dernierTick === tick) { st.s.dernierTick = tickAvant; sauver(); }
      note('the network did not answer (' + String((err && err.message) || err).slice(0, 100) + ') — nothing sent, it tries again in a minute');
      dec = null; /* the hour is given back: no decision is kept for it */
    }
    else { note({ b: 'error, the agent stops' }, ': ' + String((err && err.message) || err).slice(0, 200)); evenement('error', 'the agent stopped: ' + String((err && err.message) || err).slice(0, 170)); relire(); st.s.running = false; sauver(); }
  } finally {
    st.busy = false;
    /* one decision per hour, with how it ended; then the page says so to the Autonomous dashboard (silent, never awaited) */
    if (dec && st.s) { try { recordDecision(localStorage, BLOC, st.s.address, dec); sansAttente(); } catch (_) { /* a log that cannot be kept never stops the agent */ } void battre(); }
    rendre();
  }
}

function demarrer() {
  if (!st.s || !st.s.owner) return;
  relire(); st.stopMemoire = false;
  /* [M1] the limits that will run are saved with the Start; [L7] the hour already decided stays decided */
  st.s.caps = limitesChamps(); st.s.running = true; st.s.stopPerte = null; st.s.baseUsd = null;
  if (!sauver()) { st.s.running = false; st.stopMemoire = true; say('state', 'This browser could not save the agent\'s state: not started.'); return; }
  note({ b: 'started' }, ': its brain decides each hour, within your limits (' + st.s.caps.parTrade + ' USDC a trade, ' + st.s.caps.tradesParJour + ' trades a day, ' + st.s.caps.volume24h + ' USDC in 24 h, stop at -' + st.s.caps.stopPertePct + ' %)');
  evenement('started', 'started: ' + st.s.caps.parTrade + ' USDC a trade, ' + st.s.caps.tradesParJour + ' trades a day, ' + st.s.caps.volume24h + ' USDC in 24 h, stop at -' + st.s.caps.stopPertePct + ' %');
  hbArretDit = false; void battre();
  rendre(); void heure();
}
/* [M2] a Stop holds in memory even if the save fails */
function arreter() { if (!st.s) return; st.stopMemoire = true; relire(); const tournait = st.s.running; st.s.running = false; if (!sauver()) note('this browser could not save the Stop: it holds in this tab; close the other tabs of this agent'); else st.stopMemoire = false; note({ b: 'stopped' }); if (tournait) evenement('stopped', 'stopped'); hbArretDit = false; void battre(); rendre(); }
/* [M1] a limit changed while it runs is saved at once */
function limitesChangees() { if (!st.s) return; relire(); st.s.caps = limitesChamps(); sauver(); }

async function retirer() {
  if (!st.s || !st.s.owner || st.withdrawing || st.funding) return;
  arreter();
  if (!confirm('Send everything in the agent wallet back to ' + st.s.owner + ' (the wallet that funded it)?')) return;
  st.withdrawing = true; rendre();
  try {
    /* [L1] a trade in flight finishes first, or the withdraw does not start; it runs under the agent's lock (other tabs too) */
    for (let k = 0; k < 90 && st.busy; k++) await new Promise((o) => setTimeout(o, 2000));
    if (st.busy) { note('a trade is still in flight after 3 minutes: withdraw not started, press again later'); return; }
    await avecVerrou(async () => {
      const word = (a) => a.slice(2).toLowerCase().padStart(64, '0'), T = selecteur('transfer(address,uint256)'), to = st.s.owner;
      /* [M4] every stock it traded AND every stock of the table, each on its own: one unreadable balance never blocks the others */
      const unread = [];
      for (const tok of [...new Set([...st.s.traded, TBLOCK, ...st.tous])].slice(0, 60)) {
        let a = null;
        try { a = await compte(tok); } catch (_) { unread.push(st.syms[tok] || displayShort(tok)); }
        if (a && a.stock && BigInt(a.stock) > 0n) { const h = (await envoyer({ to: tok, data: T + word(to) + BigInt(a.stock).toString(16).padStart(64, '0'), value: '0x0' })).hash; note('stock back: ', { tx: h }); evenement('withdrawn', (st.syms[tok] || 'stock') + ' back to your wallet', h); }
        await new Promise((o) => setTimeout(o, 2100)); /* the server's per-minute budget for balance reads */
      }
      if (unread.length) note({ b: 'not read' }, ': ' + unread.join(', ') + ' — press Withdraw again later for them.');
      const u = await compte();
      if (BigInt(u.usdc) > 0n) { const h = (await envoyer({ to: USDC_BASE, data: T + word(to) + BigInt(u.usdc).toString(16).padStart(64, '0'), value: '0x0' })).hash; note(usd6(u.usdc) + ' USDC back: ', { tx: h }); evenement('withdrawn', usd6(u.usdc) + ' USDC back to your wallet', h); }
      const r = await envoyer({ to, data: '0x' }, { sweep: true });
      if (r) { note('ETH back: ', { tx: r.hash }); evenement('withdrawn', 'ETH back to your wallet', r.hash); }
      note({ b: unread.length ? 'withdrawn, except ' + unread.join(', ') : 'withdrawn' }, '. A dust of ETH stays for the network fee of that last send.');
      evenement('withdrawn', (unread.length ? 'withdrawn, except ' + unread.join(', ') : 'withdrawn') + '. A dust of ETH stays for the network fee of that last send.');
    }, true);
    hbArretDit = false; void battre();
  } catch (err) { note({ b: 'withdraw stopped' }, ': ' + String((err && err.message) || err).slice(0, 200) + ' — press again to retry.'); }
  finally { st.withdrawing = false; rendre(); }
}
function montrerCle() {
  if (!st.s || !confirm('Show the agent wallet key? Anyone who sees it can take the money in it.')) return;
  say('state', 'Key (keep it secret, hidden again in 60 s): ' + st.s.key);
  setTimeout(() => { if ($('state').textContent.includes(st.s.key)) rendre(); }, 60000);
}

/* ── start ── */
/* the block picker (Phil 2026-11-22: "NVDA was the example, it must be general"): the connected wallet's blocks, or any pasted address */
function ouvrir(adr) { location.href = '/agent.html?block=' + adr; }
async function montrerChoix(pourquoi) {
  $('picker').hidden = false; say('pillTxt', 'Pick what it trades');
  for (const id of ['stats', 'etape1', 'etape2', 'etape3', 'etape4']) $(id).hidden = true;
  if (pourquoi) say('pickerNote', pourquoi);
  $('choisir').onclick = () => { const v = String($('autreBloc').value || '').trim().toLowerCase(); if (ADDR_RE.test(v)) ouvrir(v); else say('pickerNote', 'That is not an address (0x + 40 hex characters).'); };
  /* 2026-11-22 (Phil: "every user chooses the stock to trade, the agent trades it, the user takes it back — the fly's idea, 100x better"):
   *   the tradable stocks — the measured pool table minus the pools the app refuses — one tap each */
  const actions = $('mesActions'); actions.textContent = '';
  /* 2026-11-22 (vault threat model, measured: NFLXc's pool held $55 of USDC, 51 h without a trade): only what the Market can buy RIGHT
   *   NOW on its table pool is offered first; the others are listed apart, said not buyable now (an agent on them would only wait) */
  let m = null; try { m = await marche(); } catch (_) { /* unread: every table stock, as before */ }
  /* the stocks' verdicts not read yet (the Market unread, or a server that has not measured its pools yet): every table stock, and it is said */
  const achetables = m && m.actionsLues ? m.achetables : null;
  if (!achetables) { const p = document.createElement('p'); p.className = 'note pasMaintenant'; p.textContent = 'The Market has not read the stock pools yet: every stock is listed. An agent buys only once the Market can buy its stock.'; actions.append(p); }
  const tri = [...st.stocks].sort((x, y) => String(st.symsTable[x] || '').localeCompare(String(st.symsTable[y] || '')));
  const maintenant = achetables ? tri.filter((a) => achetables.has(a)) : tri, pasMaintenant = achetables ? tri.filter((a) => !achetables.has(a)) : [];
  for (const a of maintenant) { const b = document.createElement('button'); b.type = 'button'; b.textContent = st.symsTable[a] || displayShort(a); b.onclick = () => ouvrir(a); actions.append(b); }
  if (!maintenant.length) actions.append('No tokenized stock is buyable here right now (the Market reads the pools every few minutes).');
  /* 2026-11-22 (owner: "not many stocks available"): the list stays what the Market can buy; each stock left out says WHY, in the
   *   Market's own measured sentence for it (read this minute, never a general guess) */
  if (pasMaintenant.length) {
    const d = document.createElement('details'); d.className = 'note pasMaintenant';
    const s = document.createElement('summary'); s.textContent = 'Not buyable right now (' + pasMaintenant.length + '): ' + pasMaintenant.map((a) => st.symsTable[a] || displayShort(a)).join(', ') + ' — see why';
    d.append(s);
    for (const a of pasMaintenant) { const p = document.createElement('p'); p.textContent = (st.symsTable[a] || displayShort(a)) + ' — ' + (m.raisons.get(a) || (m.jugees.has(a) ? 'the Market has no buy route for it right now.' : 'the Market has not measured its pool in this round.')); d.append(p); }
    actions.append(d);
  }
  /* 2026-11-22 (owner: "the stablecoin blocks are missing, so one can trade everything"): a list EVERYONE sees, no wallet needed — the
   *   blocks the Market itself can buy now (marche(): the same rule as the agent's own hourly perimeter), each with the currency its
   *   Market row is paired with; those paired with a stablecoin the app knows come first and are counted. Picking one opens that
   *   block's agent, which trades every buyable stock above and the other buyable blocks. */
  const blocs = $('blocsMarche'); blocs.textContent = '';
  if (!m || !m.blocsLus) say('blocsMarcheNote', 'The Market could not be read just now: no block is offered here. Reload in a minute.');
  else {
    const stables = await stablesConnus();
    const stable = (x) => !!x.paireAdr && stables.has(x.paireAdr);
    const offerts = [...m.blocsOfferts].sort((x, y) => Number(stable(y)) - Number(stable(x)) || String(x.sym || '').localeCompare(String(y.sym || '')));
    for (const x of offerts) {
      const b = document.createElement('button'); b.type = 'button';
      const img = document.createElement('img'); img.src = '/face/' + x.adr + '.png'; img.alt = ''; img.width = 22; img.height = 24; img.onerror = () => img.remove();
      b.append(img, (x.sym || displayShort(x.adr)) + (x.paireSym ? ' · ' + x.paireSym + ' pair' : '')); b.onclick = () => ouvrir(x.adr); blocs.append(b);
    }
    const n = offerts.length, ns = offerts.filter(stable).length;
    say('blocsMarcheNote', (n ? n + ' of the ' + m.blocsAuMarche + ' blocks on the Market ' + (n === 1 ? 'has' : 'have') + ' a Buy right now'
      : 'None of the ' + m.blocsAuMarche + ' blocks on the Market has a Buy right now') + '; ' + ns + ' paired with a stablecoin (USDC or another the app knows). '
      + 'A block’s agent trades with its block’s brain: the stocks above and these blocks. The Market reads the pools every few minutes.');
  }
  const liste = $('mesBlocs');
  const remplir = async () => {
    liste.textContent = '';
    if (!st.account) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Connect to see my blocks'; b.onclick = async () => { await connecter(); if (st.account) void remplir(); }; liste.append(b); return; }
    const r = await fetch('/api/blocks-de?adr=' + st.account, { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
    const blocks = r && r.ok && Array.isArray(r.blocks) ? r.blocks.filter((a) => ADDR_RE.test(a)).slice(0, 24) : [];
    if (!blocks.length) { liste.append(r && r.ok ? (r.couvertureComplete ? 'No block created by this wallet yet.' : 'No block of this wallet indexed yet: paste its address below.') : 'Your blocks could not be read: paste an address below.'); return; }
    for (const a of blocks) {
      const b = document.createElement('button'); b.type = 'button';
      const img = document.createElement('img'); img.src = '/face/' + a + '.png'; img.alt = ''; img.width = 22; img.height = 24; img.onerror = () => img.remove();
      b.append(img, (r.faits && r.faits[a] && r.faits[a].symbole) || displayShort(a)); b.onclick = () => ouvrir(a); liste.append(b);
    }
  };
  await remplir();
}

(async () => {
  try {
    const { POOLS_ACTIONS_AERODROME, ALLER_RETOUR_REFUSES } = await import('./pools-actions-aerodrome.js');
    const refuses = new Set([...ALLER_RETOUR_REFUSES.keys()].map((x) => String(x).toLowerCase()));
    st.tous = [...POOLS_ACTIONS_AERODROME.keys()].map((x) => String(x).toLowerCase());
    for (const [k, v] of POOLS_ACTIONS_AERODROME) st.symsTable[String(k).toLowerCase()] = v && v.symbole;
    /* [H1] never the pools the app itself refuses (round trip 3.2 to 16.5 % measured): those are kept in the table for selling only */
    st.stocks = new Set(st.tous.filter((a) => !refuses.has(a)));
  } catch (_) { st.stocks = new Set(); st.tous = []; }
  Object.assign(st.syms, st.symsTable);
  if (!ADDR_RE.test(BLOC)) { await montrerChoix(null); return; }
  /* 2026-11-22 (Phil): a STOCK agent — the user picks a tokenized stock, the agent buys and sells THAT stock (its own brain, seeded by
   *   its wallet), and turns half of its gains into TBLOCK; a block agent is its block's brain. Same wallet, limits, guard, Withdraw. */
  MODE_ACTION = st.tous.includes(BLOC);
  if (MODE_ACTION && !st.stocks.has(BLOC)) { await montrerChoix((st.symsTable[BLOC] || 'This stock') + '’s pool here costs too much for a round trip (measured): an agent does not trade it. Pick another stock or a block.'); return; }
  if (!MODE_ACTION) { const f = document.createElement('img'); f.src = '/face/' + BLOC + '.png'; f.alt = ''; f.onload = () => { $('face').textContent = ''; $('face').append(f); }; }
  /* our 7030 hook joins the agent's closed list (the blocks' pools), read from its descriptor; unread: blocks stay out (fail-closed) */
  try { const { DESCRIPTEUR_7030 } = await import('./hook-7030-descripteur.js'); if (/^0x[0-9a-fA-F]{40}$/.test(DESCRIPTEUR_7030.adresse)) EXTRAS = [...EXTRAS, DESCRIPTEUR_7030.adresse.toLowerCase()]; } catch (_) { /* blocks: refused by the guard */ }
  st.syms[TBLOCK] = 'TBLOCK';
  let estAction = false, sym = st.symsTable[BLOC] || null;
  /* measured in the local browser 2026-11-22: a Market that had not read its pools yet was shown as "NVDAc is not buyable right now",
   *   with one general reason for every stock — not read is no verdict (null), and a verdict says the Market's OWN reason for this stock */
  let achetableMaintenant = null, raisonAchat = null;
  try { const { lignes, achetables, actionsLues, raisons, jugees } = await marche(); achetableMaintenant = actionsLues && (achetables.has(BLOC) || jugees.has(BLOC)) ? achetables.has(BLOC) : null; raisonAchat = raisons.get(BLOC) || null; for (const x of lignes) if (x.sym) st.syms[x.adr] = x.sym; const moi = lignes.find((x) => x.adr === BLOC); estAction = !!(moi && moi.agent === false); sym = sym || (moi && moi.sym) || null; } catch (_) { /* named below from the table, or its address */ }
  const nom = sym || displayShort(BLOC);
  if (MODE_ACTION) {
    say('titre', nom + ' agent — it trades ' + nom + ' for you');
    say('sousTitre', 'Its own brain buys and sells ' + nom + ' for you: one decision an hour while this page is open, with what you give it, within your limits. Half of each gain it realises buys TBLOCK. Stop it any time; Withdraw brings everything back to your wallet.');
    $('face').textContent = ''; $('face').append(Object.assign(document.createElement('span'), { textContent: '📈' }));
    if (achetableMaintenant === false) note({ b: nom + ' is not buyable right now' }, ': ' + (raisonAchat ? raisonAchat.replace(/^No buy: /, '') : 'the Market has no buy route for it this hour.') + ' The agent waits and buys when the Market can again; what it holds can still be sold.');
  } else {
    say('titre', nom + '’s brain, trading for you');
    say('sousTitre', nom + '’s brain trades the stocks and blocks the Market can buy: one decision an hour while this page is open, with what you give it, within your limits. Half of each gain it realises buys TBLOCK. Stop it any time; Withdraw brings everything back to your wallet.');
  }
  /* a stock outside the measured pool table (a Market issuer row): no route the agent's guard knows */
  if (estAction && !MODE_ACTION) { await montrerChoix(nom + ' has no measured pool here yet: an agent cannot trade it. Pick a stock below, or a block.'); return; }
  if (BLOC === TBLOCK) { await montrerChoix('TBLOCK is what every agent buys with half of its gains: it has no agent of its own. Pick a stock or a block.'); return; }
  st.s = charger();
  /* its saved decisions, trades and events first: a reload never shows an empty log again */
  peindreJournal();
  $('publicToggle').checked = !(st.s && st.s.public === false);
  $('publicToggle').addEventListener('change', () => { if (!st.s) return; relire(); st.s.public = $('publicToggle').checked; sauver(); if (st.s.public) { hbArretDit = false; void battre(); } });
  if (st.s && st.s.consentAt) $('risk').checked = true;
  /* [M1] the saved limits go back into the fields */
  if (st.s && st.s.caps) { $('cap').value = String(st.s.caps.parTrade); $('day').value = String(st.s.caps.tradesParJour); $('vol').value = String(st.s.caps.volume24h); $('loss').value = String(st.s.caps.stopPertePct); }
  if (st.s && st.s.running) note('page reopened: ', { b: 'still trading alone' }, ' with your saved limits. Stop halts it.');
  $('connect').onclick = connecter; $('create').onclick = creer; $('fund').onclick = financer;
  $('start').onclick = demarrer; $('stop').onclick = arreter; $('withdraw').onclick = retirer; $('export').onclick = montrerCle;
  for (const id of ['cap', 'day', 'vol', 'loss']) $(id).addEventListener('change', limitesChangees);
  /* [L6] another tab's Stop or Start shows here too */
  window.addEventListener('storage', (ev) => { if (ev.key === KEY) { relire(); rendre(); } });
  $('adrCopier').onclick = async () => { if (!st.s) return; try { await navigator.clipboard.writeText(st.s.address); say('adrCopier', 'Copied'); setTimeout(() => say('adrCopier', 'Copy'), 1500); } catch (_) { say('adrCopier', 'Select it'); } };
  /* its balances: read now and every 5 minutes (the server's balance-read budget is per minute) */
  void lireSoldes(); setInterval(() => { void lireSoldes(); }, 300000);
  rendre();
  /* opened from "Stop & withdraw" elsewhere: its Stop and Withdraw buttons come into view and take the focus — nothing is pressed for the user */
  if (location.hash === '#withdraw') { $('etape4').scrollIntoView({ block: 'center' }); (st.s && st.s.running ? $('stop') : $('withdraw')).focus(); }
  setInterval(() => { void battre(); void heure(); }, TICK_MS);
  void battre();
  void heure();
  /* 2026-11-22: the 24/7 vault mode ("Keep trading when this page is closed"), ONLY when agent-vault-deploiement.js records the factory AND
   *   this stock is one of its 8 admitted; AGENT_VAULT_FACTORY null = this block returns at once (agent-vault-page.js is never loaded) and
   *   the browser mode above is unchanged */
  if (MODE_ACTION) void (async () => {
    try {
      const D = await import('./agent-vault-deploiement.js');
      if (!D.AGENT_VAULT_FACTORY || !D.AGENT_VAULT_STOCKS.includes(BLOC)) return;
      const { POOLS_ACTIONS_AERODROME } = await import('./pools-actions-aerodrome.js');
      const p = POOLS_ACTIONS_AERODROME.get(BLOC);
      if (!p || !ADDR_RE.test(String(p.pool).toLowerCase())) return;
      const { monterVault } = await import('./agent-vault-page.js');
      const v = monterVault({ $, stock: BLOC, sym: nom, pool: String(p.pool).toLowerCase(), tickSpacing: p.tickSpacing, factory: String(D.AGENT_VAULT_FACTORY).toLowerCase(),
        keeperAttendu: D.AGENT_VAULT_KEEPER, eth, connecter, compte: () => st.account, note });
      $('connect').addEventListener('click', () => setTimeout(() => { void v.lire(); }, 1500));
    } catch (_) { /* vault mode stays off; the browser mode is unchanged */ }
  })();
})();
/* 2026-11-22 (owner: "add the guide tour for the autonomous agent, so newcomers learn it"): this page's own cards (guide-tour.js
 *   TOUR_AGENT), once on a first visit and replayed by the Guide tour button. Loaded apart and never awaited: a tour that fails to
 *   load changes nothing for the agent. It lights and explains; it presses nothing. */
void import('./tour-agent.js').catch(() => { /* no tour: the page is unchanged */ });
