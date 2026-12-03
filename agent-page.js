/* agent-page.js — agent.html?block=<address>: a block's REAL agent (Phil 2026-11-21: "build the agent page and the Autonomy button").
 * The money mechanics are the fly's (fly-brain.js auto wallet, reviewed 2026-11-08 and proven on a fork): a key made and kept ONLY in
 *   this browser (fly-wallet.js, @noble), ONE funding transaction signed by the user's wallet, Start / Stop / Withdraw all to the wallet
 *   that funded it, the user's limits checked here before every signature, every call checked by fly-guard.js, the interface fee exactly
 *   "0", signed transactions relayed by the server's guarded relay (/api/fly/relay), one tab at a time.
 * What changes: WHO decides — the block's brain (agent-bloc.js ordreAgent, the ghost decider, seeded by block and by the slot of the
 *   owner's pace: one decision every 1 to 60 minutes, 2026-11-22); v1 executes only a buy / sell of a tokenized stock THE MARKET ITSELF
 *   CAN BUY NOW — on its table pool, or through the newer Aerodrome factory (2026-11-22: the Market's own verdict, agent-bloc.js
 *   achetablesMarche) — within the owner's cost cap; every other decision is logged as ghost.
 * SECURITY REVIEW 2026-11-22 (independent, read-only) — every finding addressed here, marked [H1] [M1]… at its place.
 *   Residual, said plainly: the page checks the planner's SUMMARY (amount, minimum received vs the market price, fee 0) and fly-guard
 *   checks every address in the calldata; it does not decode each router's calldata to prove the summary matches it [M6, partly].
 * Text from the server or a node is never written as HTML. */
import { checkPlanCalls, KNOWN, exactInputSingleDe, ROUTEUR_AERO_NEUF, exactInputDe, ROUTEUR_AERO_CL } from './fly-guard.js';
import { dayOf, reserveTrade, reserveVolume, countedToday } from './fly-day.js';
import { ordreAgent, PART_GAIN_TBLOCK, achetablesMarche, lignesProfondes, filtreCout, cadenceMin, creneau, texteCadence, CADENCE, COUT_MAX_DEFAUT_BPS, COUT_MAX_BORNES_BPS } from './agent-bloc.js';
import { USDC_BASE, displayShort } from './frais-creation.js';
import { selecteur } from './keccak.js';
/* 2026-11-22: its decisions, trades and events are KEPT in this browser (agents-local.js: a record apart from the wallet, nothing secret) */
import { readLog, recordDecision, recordTrade, recordEvent, writeBeat } from './agents-local.js';
/* 2026-11-23: the reference-gap brain (v2), in SHADOW only — see SHADOW_ONLY and ombre() below */
import { ordreAgentV2, ombreVide, etatOmbre, pasOmbre, phraseOmbre } from './agent-bloc.js';
import { readShadow, writeShadow } from './agents-local.js';
/* 2026-11-23 (owner's go on STUDY-agent-edge2/3-20261123.md): the strategy — Buy and hold (the default of a new agent) or Active — and
 *   the cost cap held against the venue the plan really takes */
import { strategieDe, STRATEGIE_DEFAUT, GARDE, gainPctDe, ciblesGarde, ordreGarde, refusCoutVenue, venteAPerteDe } from './agent-bloc.js';
/* 2026-11-23 (mission UX #5): the flow and the dashboard (agent-ux.js shows and moves between cards; it signs and decides nothing) */
import { monterUx, statutPill } from './agent-ux.js';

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
/* 2026-11-22: a stock of the app's stock list (st.registre, paires.js) is a stock too — 8 decimals read on chain for each of them that
 *   day (sonde in the handoff); valued at 18 it would look 10^10 times smaller and every minimum-received check would pass */
const decimalesDe = (tok) => (st.stocks.has(tok) || st.tous.includes(tok) || st.registre.has(tok) ? DEC_STOCK : DEC_B20);
/* the CLOSED list fly-guard may accept on top of its own, for the agent only: TBLOCK's route (BaseStonk hook, wtCOIN pivot) and our
 *   7030 hook (blocks); filled at start from hook-7030-descripteur.js */
let EXTRAS = [TBLOCK_HOOK_BASESTONK, WTCOIN];
const PERTE_MAX_PCT = 5; /* [M6] the minimum received must be worth at least 95 % of what is paid, at the market price */
/* [M2] a Stop pressed here is kept in memory too: a failed save can never bring the agent back to "running" */
const st = { account: null, s: null, W: null, busy: false, funding: false, withdrawing: false, stopMemoire: false, stocks: new Set(), syms: {}, symsTable: {}, tous: [], registre: new Set(), tickTable: {} };
let MODE_ACTION = false; /* true: a stock agent (it trades the stock in the URL); false: a block's agent */
/* 2026-11-22 (owner: "you propose 2 screens, the users and I are lost; one panel that does all the auto trade"): ONE panel, and WHERE it
 *   runs is a choice — 'browser' (an agent wallet made in this browser, trading while this page is open) or 'vault' (the owner's own
 *   vault on Base, 24/7; offered only when monterModes() could mount it: VAULT is then agent-vault-page.js's handle). The choice is
 *   remembered per stock. The ONE grid of limits, the ONE risk box and the ONE Start trading button serve the chosen mode. */
let MODE = 'browser', VAULT = null, nomAgent = '', UX = null;
const RISQUE_NAVIGATEUR = 'I understand: it trades with my money, which can be lost, the key lives only in this browser.';
const NOTE_NAVIGATEUR = 'Start makes its wallet in this browser if there is none and asks your wallet for ONE funding transaction (your amount in USDC + a little ETH for gas). Each step is checked before the next; if one fails, it stops there and says why, and nothing more is sent.';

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
 *   for the public Spore Block dashboard (agent-heartbeat.js: no key, no funding wallet, no balance in it). A failure is silent and never
 *   stops or delays the agent; one at a time; once stopped, ONE "stopped" then none. ── */
/* 2026-11-22 (the owner's pace, down to one decision a minute): the signed text goes out ONCE per minute turn (tour()), never once per
 *   decision — it carries the last decisions itself — and never twice within HB_MIN_MS unless the status changed (a Start or a Stop is
 *   said at once; the public list accepts one text per 15 s per agent, and a status change sooner). */
const HB_MIN_MS = 20000;
let HB = null, hbEnVol = false, hbArretDit = false, hbDernier = 0, hbDernierStatut = null;
async function battre() {
  if (!st.s) return;
  writeBeat(localStorage, BLOC, Date.now());
  const s = st.s;
  if (!s.owner || s.public === false || hbEnVol || (!s.running && hbArretDit)) return;
  if ((s.running ? 'running' : 'stopped') === hbDernierStatut && Date.now() - hbDernier < HB_MIN_MS) return;
  hbEnVol = true;
  try {
    if (!HB) HB = await import('./agent-heartbeat.js');
    const status = s.running ? 'running' : 'stopped';
    hbDernier = Date.now(); hbDernierStatut = status;
    const payload = HB.buildPayload({ agent: s.address, block: BLOC, status, at: Date.now(), baseUsd: s.baseUsd > 0 ? s.baseUsd : null, tradesToday: countedToday(s, dayOf()), log: readLog(localStorage, BLOC) });
    const signature = HB.signHeartbeat(payload, s.key);
    const r = await HB.sendHeartbeat(payload, signature);
    /* an answer came (accepted or refused): a "stopped" is not said twice; no answer at all: it is tried again next minute */
    if (!(r && r.network)) hbArretDit = status === 'stopped';
  } catch (_) { /* silent */ } finally { hbEnVol = false; }
}
const say = (id, t) => { $(id).textContent = t; };
/* the panel's status line: what an action last SAID (why a step was not done) stays until the next action — rendre() repaints the
 *   line on every change and would otherwise erase the reason at once (seen on the vault side, 2026-11-22 bench) */
const dire = (t) => { st.dit = t; say('state', t); };
const usd6 = (x) => (Number(BigInt(x)) / 1e6).toFixed(2);
function champ(id, min, max) { const el = $(id); let v = Number(el.value); if (!Number.isFinite(v)) v = min; v = Math.min(max, Math.max(min, Math.round(v))); el.value = String(v); return v; }
/* 2026-11-22 (owner: "'One decision an hour' is not good, it's just a fixed hour"): two more settings of the owner, saved with the others —
 *   `pasMin`, one decision every 1 to 60 minutes (default 60), and `coutMaxBps`, the highest measured round trip a stock may cost for the
 *   agent to BUY it (typed in %, kept in bps; default 1 %, a proposal). Trades a day go up to 1000 (the field stopped at 24). */
function champCout() {
  const el = $('cost'); let bps = Math.round(Number(el.value) * 100);
  if (!Number.isFinite(bps)) bps = COUT_MAX_DEFAUT_BPS;
  bps = Math.min(COUT_MAX_BORNES_BPS.max, Math.max(COUT_MAX_BORNES_BPS.min, bps)); el.value = String(bps / 100); return bps;
}
/* 2026-11-23: the optional take-profit of Buy and hold — empty (the default) or unreadable is NONE (null), never a guessed figure */
function champGain() { const el = $('gain'), g = gainPctDe(String(el.value).trim()); el.value = g === null ? '' : String(g); return g; }
/* the sell-loss of Buy and hold: never empty, and STRICTLY under the stop on the whole value (so the sale comes before the stop) — a
 *   figure at or above the stop, or unreadable, is refused: the field goes back to the default and the note says why */
function champVenteAPerte() {
  const el = $('sellLoss'), v = venteAPerteDe(String(el.value).trim(), champ('loss', 1, 50));
  el.value = String(v.pct);
  /* said when refused, and LEFT in view: the limits are read again right after (rendre), with the corrected figure — the reason must
   *   not vanish with that second read (seen in the browser, 2026-11-23); the next change of the field clears it */
  if (v.refuse && $('sellLossNote')) say('sellLossNote', 'Refused: the sell-loss must be at most 9.5 % and under your stop (' + $('loss').value + ' %), so the sale comes first. Set back to ' + v.pct + ' %.');
  return v.pct;
}
const limitesChamps = () => ({ parTrade: champ('cap', 1, 100), tradesParJour: champ('day', 1, CADENCE.tradesJourMax), volume24h: champ('vol', 1, 1000), stopPertePct: champ('loss', 1, 50),
  pasMin: champ('pace', CADENCE.minMin, CADENCE.maxMin), coutMaxBps: champCout(), gainPct: champGain(), sellLossPct: champVenteAPerte() });
/* ── HOW it trades (2026-11-23). The strategy that RUNS is the saved one: an agent made before this choice existed has no `strategie` in
 *   its record and stays Active (agent-bloc.js strategieDe); a NEW agent is Buy and hold. Phil 2026-11-23: "one choice, already
 *   recommended" — there is no choice on screen any more. ── */
const strategieChamp = () => STRATEGIE_DEFAUT;
/* 2026-11-23 (mission #8): in 24/7 mode what runs is the vault's Buy and hold — never the strategy of an old browser agent record */
const strategieCourante = () => (MODE !== 'vault' && st.s ? strategieDe(st.s) : strategieChamp());
/* a block's agent on Buy and hold: the stocks its owner ticked (at most GARDE.ciblesMax); none ticked = the cheapest to trade */
const choixGardeChamps = () => [...$('holdPicks').querySelectorAll('input[type=checkbox]')].filter((c) => c.checked).map((c) => String(c.value).toLowerCase()).filter((a) => ADDR_RE.test(a)).slice(0, GARDE.ciblesMax);
/* [M1] the limits that RUN are the saved ones (set at Start and on every change), never the page's defaults after a reload */
const limites = () => (st.s && st.s.caps ? st.s.caps : limitesChamps());
/* limits saved before these two settings existed carry neither: the pace is then one hour and the cost cap the default, as before */
const pasCourant = () => cadenceMin(limites().pasMin);
const coutMaxCourant = () => { const c = Number(limites().coutMaxBps); return Number.isFinite(c) && c >= COUT_MAX_BORNES_BPS.min && c <= COUT_MAX_BORNES_BPS.max ? c : COUT_MAX_DEFAUT_BPS; };
const pct = (bps) => (Number(bps) / 100).toFixed(2).replace(/\.?0+$/, '') + ' %';
/* 2026-11-23 (mission #8): what the panel SHOWS in 24/7 mode is read from its fields AS TYPED — never clamped or rewritten (an existing
 *   vault's 1440 trades a day must not become the browser's 1000) and never an old browser agent's saved caps (Phil's live test: 0 / 10,
 *   sell-loss 3 %). The browser agent's own runs keep limites(). */
const champLu = (id) => { const el = $(id); const t = el ? String(el.value).trim() : ''; return t === '' ? NaN : Number(t); };
const limitesVue = () => (MODE === 'vault'
  ? { parTrade: champLu('cap'), tradesParJour: champLu('day'), volume24h: champLu('vol'), stopPertePct: champLu('loss'), pasMin: champLu('pace'), gainPct: gainPctDe(String($('gain').value).trim()), sellLossPct: champLu('sellLoss') }
  : limites());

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
    /* 2026-11-23: the Chainlink-gap opt-in — only a boolean true is a tick (and it counts only when offered: regleEcartActive) */
    x.regleEcart = x.regleEcart === true;
    /* 2026-11-23: its strategy — kept ONLY when it is exactly 'hold' or 'active'; a record without it (an agent made before the choice
     *   existed) keeps none and runs Active (strategieDe). Its Buy-and-hold state: its targets, an exit begun, the owner's own picks. */
    if (x.strategie !== 'hold' && x.strategie !== 'active') delete x.strategie;
    const adrs = (l) => (Array.isArray(l) ? [...new Set(l.map((a) => String(a || '').toLowerCase()).filter((a) => ADDR_RE.test(a)))].slice(0, GARDE.ciblesMax) : []);
    x.gardeChoix = adrs(x.gardeChoix);
    x.garde = x.garde && typeof x.garde === 'object' ? { cibles: adrs(x.garde.cibles), source: typeof x.garde.source === 'string' ? x.garde.source.slice(0, 8) : null,
      sortie: x.garde.sortie === 'stop' ? 'stop' : null, finis: adrs(x.garde.finis) } : null;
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

/* mission #8: what an old browser agent wallet still holds, in words ($X), or null when it holds nothing (read on chain: lireSoldes / lireVue) */
function vieuxFonds(s) {
  const u = st.soldes ? Number(BigInt(st.soldes.usdc)) / 1e6 : 0;
  const v = st.vue && Number.isFinite(st.vue.valeur) ? st.vue.valeur : u;
  const x = Math.max(u, v);
  return x >= 0.01 ? '$' + x.toFixed(2) : null;
}
function rendre() {
  const s = st.s;
  $('wallet').textContent = '';
  if (!s) $('wallet').textContent = 'No agent wallet for this in this browser yet.';
  else {
    $('wallet').append('Agent wallet ', Object.assign(document.createElement('b'), { textContent: displayShort(s.address) }), ' (');
    $('wallet').append(Object.assign(document.createElement('a'), { href: 'https://basescan.org/address/' + s.address, target: '_blank', rel: 'noopener', textContent: 'Basescan' }));
    $('wallet').append(') · funded by ' + (s.owner ? displayShort(s.owner) : 'nobody yet') + ' · ' + countedToday(s, dayOf()) + ' trade(s) today');
  }
  const bouge = st.funding || st.withdrawing || st.chaine;
  /* ── the ONE panel: what shows follows WHERE it runs (MODE). `ve`: what the 24/7 vault says of itself, when it is mounted ── */
  const coffre = MODE === 'vault' && !!VAULT, ve = VAULT ? VAULT.etat() : null;
  $('connect').hidden = !!st.account; /* one button, only while no wallet is connected */
  $('vault').hidden = !coffre; $('vReglages').hidden = !coffre; $('vEtatLigne').hidden = !coffre; $('plusVault').hidden = !coffre;
  $('wallet').hidden = coffre; $('plusNav').hidden = coffre; $('stats').hidden = !$('picker').hidden;
  say('riskTxt', coffre ? VAULT.textes.risque : RISQUE_NAVIGATEUR);
  say('startNote', coffre ? VAULT.textes.note : NOTE_NAVIGATEUR);
  /* ONE Start trading: in this browser it runs create -> fund -> start (lancer()); 24/7, the vault's own chain says when it is offered */
  $('start').disabled = coffre ? !!ve.autoOff : (bouge || !!(s && s.running) || !ADDR_RE.test(BLOC) || !$('picker').hidden);
  $('fund').disabled = !s || bouge;
  $('export').disabled = !s;
  /* Stop and Withdraw all: in view whenever there is something to stop or to withdraw, in EITHER mode (an agent wallet in this browser,
   *   a vault on Base); when both exist, each row is named */
  /* 2026-11-23 (mission #8): 24/7 mode — the old browser agent's Stop / Withdraw are NOT shown (a disabled Stop was a dead button); ONE
   *   line says it only while that old agent wallet still holds funds, with its own Withdraw */
  $('actionsNav').hidden = !s || coffre; $('actionsVault').hidden = !(ve && ve.existe);
  $('actionsNavNom').hidden = true; $('actionsVaultNom').hidden = true;
  const vieux = coffre && s ? vieuxFonds(s) : null;
  $('vieuxNav').hidden = !vieux;
  if (vieux) { say('vieuxNavTxt', 'An older agent wallet in this browser still holds ' + vieux + ':'); $('vieuxRetirer').hidden = !s.owner; $('vieuxRetirer').disabled = !s.owner || st.funding || st.withdrawing; }
  $('log').hidden = coffre; $('shadowLine').hidden = coffre || $('shadowLine').hidden;
  $('stop').disabled = !s || !s.running;
  $('withdraw').disabled = !s || !s.owner || st.funding || st.withdrawing;
  /* the glow-up (Phil 2026-11-22): the status pill and the stats — text only */
  const on = coffre ? !!ve.enCours : !!(s && s.running);
  /* ONE status (mission UX #5): Not started / Running 24/7 / Running / Paused / Stopped / Sold (agent-ux.js statutPill) */
  const finisNav = !!(s && s.garde && Array.isArray(s.garde.finis) && s.garde.finis.length && st.vue && st.vue.tenues && !Object.keys(st.vue.tenues).length);
  const pil = statutPill(coffre ? { coffre: true, existe: !!ve.existe, enCours: !!ve.enCours && !ve.vendu, statut: ve.statut, vendu: !!ve.vendu }
    : { coffre: false, existe: !!(s && s.owner), enCours: on, vendu: !on && finisNav, arretPerte: !!(s && s.stopPerte) });
  $('pill').classList.toggle('on', pil.on);
  say('pillTxt', pil.texte);
  /* mission #8: 24/7, "Trades today" is the VAULT's (agent-vault-page.js peindreTableau) — never the old browser agent's 0 / 10 over it */
  if (MODE !== 'vault') say('vTrades', s ? String(countedToday(s, dayOf())) + ' / ' + String(limites().tradesParJour) : '—');
  else if (!VAULT) say('vTrades', '—');
  /* its wallet, always in view (Phil 2026-11-22): the full address, Copy, Basescan, and its USDC / ETH read on chain (not in 24/7 mode) */
  $('adrAgent').hidden = !s || coffre;
  if (s) {
    say('adrTxt', s.address); $('adrScan').href = 'https://basescan.org/address/' + s.address;
    say('adrSoldes', st.soldes ? usd6(st.soldes.usdc) + ' USDC · ' + (Number(BigInt(st.soldes.eth)) / 1e18).toFixed(5) + ' ETH' : 'reading its balance…');
  }
  /* the dashboard, this browser's agent (24/7: agent-vault-page.js paints the same cards from the vault's own state) */
  let moyenNav = null;
  if (!coffre) {
    if (!st.vue && st.soldes && s && !s.traded.length) say('vValeur', '$' + usd6(st.soldes.usdc));
    if (st.vue) {
      say('vValeur', Number.isFinite(st.vue.valeur) ? '$' + st.vue.valeur.toFixed(2) : 'not priced');
      const b = s && s.baseUsd > 0 ? s.baseUsd : null, d = b && Number.isFinite(st.vue.valeur) ? st.vue.valeur - b : null;
      say('vResultat', d === null ? '—' : (d >= 0 ? '+$' : '-$') + Math.abs(d).toFixed(2) + ' · ' + (d >= 0 ? '+' : '') + ((st.vue.valeur / b - 1) * 100).toFixed(1) + ' %');
      say('vTblock', st.vue.tblock > 0 ? st.vue.tblock.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '0');
      const ten = Object.entries(st.vue.tenues || {});
      if (!ten.length) say('vPosition', 'Only USDC');
      else if (ten.length === 1) {
        const [tok, q] = ten[0], c = s && s.couts ? Number(s.couts[tok]) || 0 : 0;
        moyenNav = c > 0 && q > 0 ? c / q : null;
        say('vPosition', q.toLocaleString('en-US', { maximumFractionDigits: 6 }) + ' ' + (st.syms[tok] || 'stock') + (moyenNav ? ' · paid $' + moyenNav.toFixed(2) : ''));
      } else say('vPosition', ten.length + ' stocks');
    }
    if (s && s.running) { const pas = pasCourant(), cr = creneau(Date.now(), pas); say('vProchainCheck', new Date((cr.slot + 1) * pas * 60000).toISOString().slice(11, 16) + ' UTC'); }
    else say('vProchainCheck', '—');
  }
  /* the status line: what the last action said (st.dit), or the agent's state; 24/7, the vault's own line (vEtat) is the status */
  $('state').hidden = coffre && !st.dit;
  say('state', st.dit || (!s ? 'Not started: Start makes its wallet.' : s.running ? 'TRADING ALONE — ' + texteCadence(pasCourant()) + '; Stop halts it.' : s.stopPerte ? 'Stopped by your loss limit: press Start to resume.' : !s.owner ? 'Not funded yet: Start funds it, then starts it.' : 'Stopped.'));
  peindreCadence();
  peindreRegle();
  peindreStrategie();
  /* the flow / the dashboard: which shows, the steps, the review sentence, the chart (agent-ux.js; text and numbers only) */
  if (UX) {
    const c = limitesVue();
    UX.peindre({ picker: !$('picker').hidden, coffre, existe: coffre ? !!ve.existe : !!s, enCours: on, statut: coffre ? ve.statut : null, compte: st.account, sym: nomAgent,
      prix: st.prixLive || null, moyen: coffre ? ve.moyen : moyenNav, sl: coffre && ve.sl ? ve.sl : venteAPerteDe(c.sellLossPct, c.stopPertePct).pct, tp: coffre && ve.sl ? ve.tp : gainPctDe(c.gainPct) });
  }
}
/* ── HOW it trades, painted from what RUNS (the saved strategy; no agent yet: Buy and hold). 24/7 (2026-11-23): Buy and hold too — the
 *   sell-loss and take-profit fields show, the owner's wallet signs them, and stratVault says what the server holds (agent-vault-page.js).
 *   An agent of this browser saved before Buy and hold existed keeps its earlier rule, and the panel says so (stratAncien). ── */
function peindreStrategie() {
  if (!$('etapeStrategie')) return;
  const coffre = MODE === 'vault' && !!VAULT, hold = strategieCourante() === 'hold';
  $('stratVault').hidden = !coffre; $('vRegleSauver').hidden = !coffre;
  $('stratAncien').hidden = coffre || hold;
  $('holdZone').hidden = !coffre && !hold;
  $('holdPicksZone').hidden = coffre || MODE_ACTION || !$('holdPicks').children.length;
}
/* a block's agent on Buy and hold: the stocks the Market can buy now, one tick each (at most GARDE.ciblesMax), with the measured round
 *   trip of the cheaper venue; the owner's saved picks stay listed even when not buyable right now. Text only. */
function remplirChoixGarde(achats) {
  const z = $('holdPicks'); if (!z || MODE_ACTION) return;
  const gardes = new Set((st.s && st.s.gardeChoix) || choixGardeChamps());
  z.textContent = '';
  const A = achats instanceof Map ? achats : new Map();
  const tous = [...new Set([...A.keys(), ...gardes])].filter((a) => ADDR_RE.test(a) && a !== TBLOCK).sort((x, y) => String(st.syms[x] || x).localeCompare(String(st.syms[y] || y)));
  for (const a of tous) {
    const l = document.createElement('label'); l.className = 'case';
    const c = document.createElement('input'); c.type = 'checkbox'; c.value = a; c.checked = gardes.has(a);
    const v = A.get(a), s = document.createElement('span');
    s.textContent = (st.syms[a] || displayShort(a)) + (v && v.coutBps !== null && v.coutBps !== undefined ? ' · round trip ' + pct(v.coutBps) : v ? ' · round trip not measured' : ' · not buyable right now');
    c.addEventListener('change', () => choixGardeChange(c));
    l.append(c, ' ', s); z.append(l);
  }
  peindreStrategie();
}
function choixGardeChange(c) {
  const n = [...$('holdPicks').querySelectorAll('input[type=checkbox]')].filter((x) => x.checked).length;
  if (n > GARDE.ciblesMax) { c.checked = false; say('holdPicksNote', 'At most ' + GARDE.ciblesMax + ' stocks: untick one first. None ticked: the cheapest to trade among the liquid stocks it may buy.'); return; }
  if (!st.s) return;
  /* saved at once; its targets are found again at its next decision (what it already holds stays held) */
  relire(); st.s.gardeChoix = choixGardeChamps(); st.s.garde = { cibles: [], source: null, sortie: st.s.garde ? st.s.garde.sortie : null, finis: st.s.garde ? st.s.garde.finis || [] : [] }; sauver();
}
/* the pace the page SAYS is the pace that runs (the saved one): "How it works", the subtitle and the empty log — never "an hour" unless
 *   the pace is one hour */
let sousTitreDe = null;
/* the sell rules the header says in 24/7 mode: the ones the server holds (signed), else the fields' (to be signed at Start) */
function regleVue() {
  const ve = VAULT ? VAULT.etat() : null;
  if (ve && ve.sl) return { sellLossPct: ve.sl, takeProfitPct: ve.tp };
  return { sellLossPct: champLu('sellLoss'), takeProfitPct: gainPctDe(String($('gain').value).trim()) };
}
function peindreCadence() {
  const t = texteCadence(MODE === 'vault' ? cadenceMin(champLu('pace')) : pasCourant());
  if ($('paceNow')) say('paceNow', t);
  if (sousTitreDe) say('sousTitre', sousTitreDe(t));
  const v = $('logVide'); if (v) v.textContent = 'Its decisions show here (' + t + '), with why. They are kept in this browser.';
}

/* ── server reads (the fly's routes) ── */
const postJson = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((x) => x.json());
async function compte(token) {
  const r = await fetch('/api/fly/account/' + st.s.address + (token ? '?token=' + token : ''), { cache: 'no-store' }).then((x) => x.json());
  if (!r || !r.ok) throw Object.assign(new Error('balances not read: ' + String((r && r.why) || 'no answer').slice(0, 120)), { transient: true });
  return r;
}
async function lireSoldes() { if (!st.s) return; try { const a = await compte(); st.soldes = { usdc: a.usdc, eth: a.eth }; } catch (_) { /* kept as last read */ } rendre(); }
/* the header's live price (mission UX #5): the Market's own row for this stock, text only */
function peindrePrix(lignes) {
  const l = (lignes || []).find((x) => x.adr === String(BLOC).toLowerCase());
  st.prixTous = Object.fromEntries((lignes || []).filter((x) => x && x.prix > 0).map((x) => [x.adr, x.prix]));
  if (!l || !(l.prix > 0)) return;
  st.prixLive = l.prix;
  say('prixLive', '$' + (l.prix >= 1 ? l.prix.toFixed(2) : l.prix.toPrecision(3)));
  say('prixVar', Number.isFinite(l.ch24) && l.ch24 !== null ? (l.ch24 >= 0 ? '+' : '') + Number(l.ch24).toFixed(2) + ' % today' : '');
}
/* the dashboard on a reopened page (mission UX #5): its value and position are READ now (balances + the Market's prices), not left at
 *   "—" until the next check. Display only: the same reads and the same valuation as the check (heure), never a decision, never a send;
 *   a check that ran meanwhile wins (its st.vue is kept). */
async function lireVue() {
  if (!st.s || st.vue || !st.prixTous || !st.s.traded.length) return;
  try {
    const a = await compte(), tenues = {}; let valeur = Number(BigInt(a.usdc)) / 1e6, sansPrix = false, qTb = 0;
    const pTb = st.s.traded.includes(TBLOCK) ? await prixTblock() : null;
    for (const tok of [...new Set(st.s.traded)].slice(0, 13)) {
      const t = await compte(tok); const q = t.stock ? Number(BigInt(t.stock)) / 10 ** decimalesDe(tok) : 0;
      if (tok === TBLOCK) qTb = q;
      if (q > 0) { if (tok !== TBLOCK) tenues[tok] = q; const p = tok === TBLOCK ? (pTb && pTb.usd) : st.prixTous[tok]; if (p > 0) valeur += q * p; else sansPrix = true; }
    }
    if (st.vue) return;
    st.vue = { valeur: sansPrix ? NaN : valeur, tblock: qTb, tenues };
  } catch (_) { return; /* kept at "—": the next check reads it */ }
  rendre();
}
async function marche() {
  const d = await fetch('/api/trending', { cache: 'no-store' }).then((x) => x.json());
  if (!d || d.ok !== true || !Array.isArray(d.lignes)) throw Object.assign(new Error('market not read'), { transient: true });
  /* the same mapping as the server's ghost tick (serveur-web.js tourFantome) */
  const brutes = d.lignes.filter((l) => l && /^0x[0-9a-fA-F]{40}$/.test(String(l.adr || '')) && Number(l.prixUsd) > 0)
    .map((l) => ({ adr: String(l.adr).toLowerCase(), sym: l.sym || null, prix: Number(l.prixUsd), vol24: Number(l.volume24hUsd) || 0, ch1: l.change1h == null || l.change1h === '' ? null : Number(l.change1h) || 0, ch24: l.change24h == null || l.change24h === '' ? null : Number(l.change24h) || 0,
      liq: l.liquiditePapier ? 0 : (Number(l.liquiditeUsd) || 0), agent: l.emetteur !== true }));
  /* [H1] buyable = THE MARKET'S OWN BUY RULE (2026-11-22, owner: "when I pick a stock the agent doesn't trade it — limited choice";
   *   measured that day: the agents saw 11 buyable stocks, the Market 30): its table pool judged ACHETABLE, or the newer Aerodrome
   *   factory judged its venue — agent-bloc.js achetablesMarche, which keeps out the table pools the app refuses and any stock outside
   *   the app's stock list. `achats`: adr -> { via, coutBps } (the measured round trip of the pool it would trade on). */
  const liste = (d.actionsChaine && d.actionsChaine.liste) || [];
  const achats = achetablesMarche(liste, { table: st.stocks, registre: st.registre });
  const achetables = new Set(achats.keys());
  /* the rows the brain reads: a stock the Market buys through the newer factory has the depth its verdict measured (agent-bloc.js
   *   lignesProfondes — the price feed's row can show another, thinner pair) */
  const lignes = lignesProfondes(brutes, achats);
  const connue =(x) => !!x && typeof x.adr === 'string' && (st.tous.includes(x.adr.toLowerCase()) || st.registre.has(x.adr.toLowerCase()));
  /* 2026-11-22: a block (not a stock) the Market itself has a Buy for: its row carries a buy route and no refusal */
  const blocsAchetables = new Set(d.lignes.filter((l) => l && l.emetteur !== true && l.achat && !l.achatRefus && !l.liquiditePapier && Number(l.liquiditeUsd) >= 10000)
    .map((l) => String(l.adr).toLowerCase()).filter((a) => /^0x[0-9a-f]{40}$/.test(a) && a !== BLOC));
  /* 2026-11-22 (owner: "the stablecoin blocks are missing"): for the picker, the SAME buyable blocks with their name and the currency
   *   their Market row is paired with (the row's own quoteAdr / quoteSym), and how many block rows the Market holds — nothing invented */
  const blocsOfferts = d.lignes.filter((l) => l && blocsAchetables.has(String(l.adr || '').toLowerCase()))
    .map((l) => ({ adr: String(l.adr).toLowerCase(), sym: l.sym || null, paireAdr: /^0x[0-9a-fA-F]{40}$/.test(String(l.quoteAdr || '')) ? String(l.quoteAdr).toLowerCase() : null, paireSym: l.quoteSym || null }));
  const blocsAuMarche = d.lignes.filter((l) => l && l.emetteur !== true).length;
  /* why a stock the agent knows has no Buy right now: the server's own sentence for that stock (its measured gap, round trip or pool size) */
  const raisons = new Map(liste.filter((x) => connue(x) && !achats.has(x.adr.toLowerCase()) && typeof x.phrase === 'string' && x.phrase)
    .map((x) => [String(x.adr).toLowerCase(), x.phrase.slice(0, 240)]));
  /* measured on a server just started (2026-11-22): { ok:true, lignes:[], no stock verdict yet } — "not read yet" must never be shown
   *   as "nothing is buyable": the picker asks these two before it says none */
  const actionsLues = liste.some((x) => connue(x));
  /* a stock the server did not judge in this round is "not measured", never "refused" (seen locally: 13 of 21 judged) */
  const jugees = new Set(liste.filter((x) => connue(x) && (x.route || x.meilleure)).map((x) => String(x.adr).toLowerCase()));
  return { lignes, achetables, achats, blocsAchetables, blocsOfferts, blocsAuMarche, raisons, jugees, actionsLues, blocsLus: blocsAuMarche > 0 };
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
    /* the Connect button leaves the panel, and the 24/7 vault of this wallet is read at once */
    if ($('picker').hidden) { rendre(); if (VAULT) void VAULT.lire(); }
  } catch (e) { sayConnexion('Connection refused: ' + String((e && e.message) || e).slice(0, 120)); }
}

/* ── 2 · create ── */
async function creer() {
  if (!$('risk').checked) { dire('Tick the box first.'); return; }
  if (st.s || !ADDR_RE.test(BLOC)) return;
  try {
    const W = await wallet(), key = W.newKeyHex();
    st.s = { v: 1, block: BLOC, key, address: W.addressOf(key), owner: null, running: false, day: '', today: 0, traded: [], couts: {}, caps: limitesChamps(), created: Date.now(), consentAt: Date.now(), ...($('publicToggle').checked ? {} : { public: false }),
      regleEcart: $('gapRule').checked === true && regleEcartOfferte(),
      /* 2026-11-23: a NEW agent's strategy is the panel's — Buy and hold unless its owner picked Active — and is saved with it */
      strategie: strategieChamp(), gardeChoix: MODE_ACTION ? [] : choixGardeChamps(), garde: null };
    if (!sauver()) { st.s = null; dire('This browser did not keep the key' + (st.dernierRefus ? ' (' + st.dernierRefus + ')' : '') + ': no wallet was created (a key not kept would lose the money sent to it). A private window, or this site\'s data blocked, keeps nothing.'); return; }
    note('agent wallet created in this browser: ' + displayShort(st.s.address) + '. Nothing is in it yet.');
    evenement('created', 'agent wallet created in this browser. Nothing is in it yet.');
  } catch (e) { dire('Not created: ' + String((e && e.message) || e).slice(0, 120)); }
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
/* -> true when the agent wallet IS funded when it returns (this funding mined, or it already held the budget and gas); false or nothing
 *   otherwise, with why on the status line (lancer() stops its chain there: nothing is started on a wallet that was not funded) */
async function financer() {
  if (st.funding || st.withdrawing || !st.s) return;
  /* [L2] the consent box, as the fly asks it */
  if (!$('risk').checked) { dire('Tick the box first.'); return; }
  st.funding = true; rendre();
  let finance = false;
  try {
    if (!st.account) await connecter();
    if (!st.account) { dire('Not funded: no wallet is connected (see the message under Connect). Nothing was sent.'); return; }
    const chain = String(await eth().request({ method: 'eth_chainId' }).catch(() => '')).toLowerCase();
    if (chain !== '0x2105') { dire('Your wallet is not on Base right now: nothing sent.'); return; }
    const usdc = BigInt(champ('budget', 1, 100)) * 1000000n;
    let held; try { held = await compte(); } catch (e) { dire('The agent wallet could not be read, so nothing is sent (a retry could send twice): ' + e.message); return; }
    const needUsdc = usdc > BigInt(held.usdc) ? usdc - BigInt(held.usdc) : 0n, needEth = BigInt(held.eth) < GAS_ETH / 2n ? GAS_ETH : 0n;
    if (!needUsdc && !needEth) { relire(); if (!st.s.owner) { st.s.owner = st.account; sauver(); evenement('funded', 'already funded: ' + usd6(held.usdc) + ' USDC and gas'); void battre(); } dire('Already funded: ' + usd6(held.usdc) + ' USDC and gas. Nothing sent.'); return true; }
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
      dire('Funding sent: waiting until it is mined (nothing else can be pressed meanwhile)…');
      let vu = false;
      for (let k = 0; k < 60 && !vu; k++) { await new Promise((o) => setTimeout(o, 2000)); try { const a = await compte(); vu = BigInt(a.usdc) >= BigInt(held.usdc) + needUsdc && (!needEth || BigInt(a.eth) >= GAS_ETH / 2n); } catch (_) { /* again */ } }
      if (!vu) note('the funding is not seen mined after 2 minutes: check your wallet before pressing Fund again');
      finance = vu;
    } else {
      /* [L2] each send waits for its receipt before Fund can be pressed again (the fly does the same) */
      for (const c of calls) { const h = await eth().request({ method: 'eth_sendTransaction', params: [{ from: st.account, ...c }] }); note('sent ', { tx: h }); await attendreRecu(h); }
      finance = true; /* every send has its receipt, status 1 (attendreRecu throws otherwise) */
    }
    relire(); st.s.owner = st.account; sauver();
    evenement('funded', 'funded by your wallet: ' + usd6(needUsdc) + ' USDC' + (needEth ? ' and a little ETH for gas' : ''));
    void battre();
    dire(finance ? 'Funded.' : 'The funding was sent but is not seen mined after 2 minutes: check your wallet, then press Start again. Nothing was started.');
    void lireSoldes();
  } catch (err) { finance = false; dire('Not funded: ' + String((err && err.message) || err).slice(0, 140)); }
  finally { st.funding = false; rendre(); }
  return finance;
}

/* ── ONE button: Start trading (2026-11-22, owner: "one panel that does all the auto trade") ──
 * In this browser: its wallet if there is none (creer) -> funded by ONE transaction the owner's wallet signs (financer) -> started
 *   (demarrer). Each step is the page's own function, with its own checks unchanged; the next one runs only when the state was READ
 *   BACK as done (the wallet kept in this browser, the funding seen mined); a step not done stops the chain with its reason on the
 *   status line, and nothing more is sent. 24/7: the vault's own chain (agent-vault-page.js lancer: create -> deposit -> start).
 * It signs nothing itself: every signature is asked of the owner's wallet, one by one. */
async function lancer() {
  if (MODE === 'vault' && VAULT) { st.dit = null; await VAULT.lancer(); return; }
  if (st.chaine || st.funding || st.withdrawing) return;
  st.chaine = true; st.dit = null; rendre();
  try {
    /* the ONE risk box, asked for this mode's sentence, before anything */
    if (MODE !== 'browser' || !$('risk').checked) { dire('Tick the box first.'); return; }
    /* 1 · its wallet, made and KEPT in this browser */
    if (!st.s) { await creer(); if (!st.s) { if (!st.dit) dire('Its wallet was not created: nothing was sent.'); return; } }
    relire();
    if (st.s.running) return;
    /* 2 · funded: never funded yet, or emptied by a Withdraw (no USDC read, nothing traded left) */
    const vide = !!st.soldes && BigInt(st.soldes.usdc) === 0n && !st.s.traded.length;
    if (!st.s.owner || vide) {
      const ok = await financer();
      relire();
      if (!ok || !st.s || !st.s.owner) { if (!st.dit) dire('Not funded: nothing was started.'); return; }
    }
    /* 3 · started, with the limits of the grid */
    st.dit = null;
    demarrer();
  } finally { st.chaine = false; rendre(); }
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
function refusPlan(p, { side, montant, prix, jeton, tblock = false, agent = null, nowSec = 0 }) {
  const fee = String(KNOWN.feeWallet).toLowerCase().slice(2);
  /* 2026-11-22 — THE NEWER AERODROME FACTORY'S ROUTER (the Market's rail, opened to the agents that day). fly-guard already checks that
   *   every address in the call is known; here the call itself is DECODED, so the summary can no longer differ from what is signed
   *   [M6] on this route: ONE bare exactInputSingle — no multicall, no sweep — from the token paid to the token bought, paid to the
   *   AGENT's own wallet, spending EXACTLY the amount, with the minimum the summary states, no price limit, a deadline within the hour. */
  /* 2026-11-22 (fork simulation, 10 of 29 stocks): the Aerodrome CL router (the "table" route) is decoded too — one bare exactInput
   *   (or exactInputSingle), path from the token paid to the token bought, same checks; any other shape of call to it is refused.
   *   And outside the TBLOCK route, no call goes to the Uniswap Universal Router (its v4 calldata is not decoded here). */
  for (const c of p.aSigner || []) {
    const to = String(c.to).toLowerCase();
    if (!tblock && to === String(KNOWN.routers[2]).toLowerCase()) return 'a call to the Uniswap router outside the TBLOCK route (not decoded: refused)';
    const neuf = to === ROUTEUR_AERO_NEUF;
    if (!neuf && to !== ROUTEUR_AERO_CL) continue;
    const x = neuf ? exactInputSingleDe(c.data) : (exactInputDe(c.data) || exactInputSingleDe(c.data)), paie = side === 'buy' ? USDC_BASE.toLowerCase() : String(jeton).toLowerCase(), recoit = side === 'buy' ? String(jeton).toLowerCase() : USDC_BASE.toLowerCase();
    if (!x) return 'the call to the ' + (neuf ? 'newer Aerodrome' : 'Aerodrome CL') + ' router is not one plain swap';
    if (x.tokenIn !== paie || x.tokenOut !== recoit) return 'the swap is not from the token paid to the token bought';
    if (!agent || x.recipient !== String(agent).toLowerCase()) return 'the swap does not pay the agent wallet itself';
    if (x.amountIn !== BigInt(montant)) return 'the swap does not spend exactly the amount asked';
    if (String(x.amountOutMinimum) !== String((p.resume && p.resume.recoitAuMoins) || '') || !(x.amountOutMinimum > 0n)) return 'the swap\'s minimum received is not the one the plan states';
    if (x.sqrtPriceLimitX96 !== undefined && x.sqrtPriceLimitX96 !== 0n) return 'the swap carries a price limit the plan does not state';
    if (!(nowSec > 0) || x.deadline > BigInt(nowSec) + 3600n) return 'the swap\'s deadline is more than an hour away';
  }
  /* 2026-11-23 (the server now picks the cheapest of two venues for an agent's buy — rails-api.js agentVenue): outside the TBLOCK route
   *   the swap round must carry a swap on one of the TWO routers decoded above — a plan with none (a venue this page cannot read) is
   *   refused, fail-closed — and when the plan states the venue it chose, every swap must be on THAT venue's router: a plan that says
   *   one venue and swaps on the other, or names a venue this page does not know, is not signed. */
  if (!tblock) {
    const swaps = (p.aSigner || []).map((c) => String(c.to).toLowerCase()).filter((to) => to === ROUTEUR_AERO_NEUF || to === ROUTEUR_AERO_CL);
    if (!swaps.length) return 'the plan has no swap on a router the agent decodes';
    const v = p.agentVenue;
    if (v !== undefined && v !== null) {
      const attendu = v && v.choisie === 'aero-new' ? ROUTEUR_AERO_NEUF : v && v.choisie === 'aero-old' ? ROUTEUR_AERO_CL : null;
      if (!attendu) return 'the plan names a venue the agent does not know';
      if (swaps.some((to) => to !== attendu)) return 'the swap is not on the venue the plan states';
    }
  }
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
  if (!(prix > 0)) return 'no market price for this token right now';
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

/* ══ 2026-11-23 — BRAIN V2 (reference gap, agent-bloc.js ordreAgentV2) IN SHADOW ═══════════════════════════════════════════════════
 *   STUDY-agent-anticipation-20261122.md asks for a ghost period before real money. While SHADOW_ONLY is true, each decision slot ALSO
 *   asks the v2 brain, with the same market rows, buyable stocks, limits and cash as the real decision, plus what v2 reads live: the
 *   price of the pool the agent trades on (/api/fly/price/<stock>) and its Chainlink reference (/api/actions/reference/<stock>). Its
 *   sentence goes to the log as ONE line, "v2 (shadow, not traded): …", and its virtual entries and exits to a ledger of its own in
 *   this browser (agents-local.js readShadow / writeShadow), shown as "v2 shadow since <date>: N trades, net +x.xx %".
 *   THE REAL ORDERS STAY THOSE OF ordreAgent. ombre() is given plain values, is never awaited, returns nothing, and touches neither
 *   the wallet record (st.s is only READ for the agent's address) nor anything that signs or sends: a shadow that fails, is slow, or
 *   cannot be saved changes nothing for the agent. Trading v2 for real is a later, reviewed change (security review + fork test).
 *   Bounds: the 10 stocks with a feed at most, read one after the other (the server's reference reader allows 3 in flight for
 *   everyone), 15 s each at most, one shadow turn at a time. */
/* 2026-11-23 (review + opt-in prepared): the shadow now runs whatever SHADOW_ONLY says — its ledger is the live figure shown next to
 *   the opt-in. SHADOW_ONLY gates the OPT-IN: true, the tick "Trade with the Chainlink-gap rule" is hidden and never counts (below). */
const SHADOW_ONLY = true;
let FEEDS_OMBRE = null, ombreEnVol = false;
function peindreOmbre(reg) { const el = $('shadowLine'); if (!el) return; const t = phraseOmbre(reg); el.hidden = !t; el.textContent = t; peindreRegle(); }
async function lireOmbre(adrs) {
  const pools = {}, refs = {}, json = (u) => fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then((x) => x.json()), debut = Date.now();
  for (const a of adrs) {
    try { const p = await json('/api/fly/price/' + a); if (p && p.ok === true && Number(p.priceUsd) > 0) pools[a] = Number(p.priceUsd); } catch (_) { /* not read: no pool price, no guess */ }
    /* a reference not read (busy, failed, unexpected shape) is said NOT READ — never taken for "no feed" */
    refs[a] = { etat: 'NON_LU' };
    /* review 2026-11-23: its age (a missing one is null, never 0: agent-bloc.js then does not use it) and whether the issuer has a
     *   multiplier update scheduled (`programme`) go with it */
    try { const r = await json('/api/actions/reference/' + a), f = r && r.ok === true ? r.reference : null; if (f && typeof f.etat === 'string') refs[a] = { etat: f.etat, fraicheur: typeof f.fraicheur === 'string' ? f.fraicheur : null, prixUsd: Number(f.prixUsd),
      ageS: typeof f.ageS === 'number' ? f.ageS : null, programme: r.programme && typeof r.programme.etat === 'string' ? r.programme.etat : null }; } catch (_) { /* NON_LU */ }
  }
  /* how long the readings took: a BUY decided on readings older than LECTURE_ECART_MAX_MS is not executed (regleEcart below) */
  return { pools, refs, ms: Date.now() - debut };
}
/* `muet`: when the rule trades (the opt-in below), its own decision is already the log's line — the ledger is still kept, unsaid */
async function ombre({ agent, tick, hr, lignes, stocks, achats, usdc, maintenant, today, caps, base, valeur, muet = false }) {
  if (ombreEnVol) return;
  ombreEnVol = true;
  try {
    if (!FEEDS_OMBRE) FEEDS_OMBRE = new Set((await import('./reference-action.js')).FEEDS_CHAINLINK.keys());
    let reg = readShadow(localStorage, BLOC, agent) || ombreVide(maintenant);
    /* what is read: the stocks with a feed AND in the measured pool table (the only pools /api/fly/price reads) that it may buy now
     *   or holds in shadow. A stock the Market buys through the newer factory trades on ANOTHER pool than the one read: it is given
     *   no round trip here, so v2 never opens it on a price that is not its pool's. */
    const aLire = [...new Set([...stocks, ...Object.keys(reg.ouvertes)])].filter((a) => FEEDS_OMBRE.has(a) && st.tous.includes(a)).sort();
    const { pools, refs } = await lireOmbre(aLire);
    const allerRetour = {};
    /* the TABLE pool's own round trip (2026-11-23: `coutBps` can now be the newer factory's, when it is the cheaper venue) */
    for (const a of aLire) { const v = achats.get(a), c = v && v.via === 'table' ? (v.coutTableBps !== undefined ? v.coutTableBps : v.coutBps) : null; if (c !== null && c !== undefined) allerRetour[a] = c; }
    const noms = Object.fromEntries(aLire.map((a) => [a, st.syms[a] || null]));
    const r = ordreAgentV2(etatOmbre(reg, { tick, heure: hr, lignes, stocks, usdc, maintenant, today, caps, base, valeur, pools, refs, allerRetour }));
    reg = pasOmbre(reg, r, { pools, allerRetour, noms, at: maintenant, heure: hr, today });
    writeShadow(localStorage, BLOC, agent, reg); /* false when it could not be kept: the line below still shows, the agent is untouched */
    if (!muet) note('Chainlink-gap rule (watched, not traded): ' + r.pourquoi);
    peindreOmbre(reg);
  } catch (_) { /* silent: the shadow never stops, delays or changes the agent */ } finally { ombreEnVol = false; }
}

/* ══ 2026-11-23 — THE OPT-IN, PREPARED (not offered yet): "Trade with the Chainlink-gap rule" ════════════════════════════════════════
 *   OFF by default, per agent: `st.s.regleEcart === true`, saved in its wallet record, set only by its owner's tick. OFFERED only when
 *   SHADOW_ONLY is false (the lead flips it after review) — to a block's agent, or to a stock agent whose stock has a Chainlink feed AND
 *   a pool in the measured table (the only pool the rule's price is read on). A tick saved while SHADOW_ONLY is true never counts
 *   (fail-closed: a record edited by hand cannot turn it on).
 *   Ticked, ordreAgentV2's order is the one heure() executes, through the SAME path as its usual rule — the plan, the fee "0", fly-guard
 *   checkPlanCalls, refusPlan, every limit of the owner — plus two checks of its own: a BUY is not executed on readings older than
 *   LECTURE_ECART_MAX_MS (the measured edge fades with delay), and a BUY must swap on the table pool its price was read on
 *   (refusRouteEcart). Its log lines start "Chainlink-gap rule:". The shadow ledger goes on beside it: the live figure shown by the tick. */
const DEPUIS_OMBRE = '2026-11-23'; /* the day the rule began to be watched live (game634), said when this browser has no ledger yet */
const LECTURE_ECART_MAX_MS = 60000;
const regleEcartOfferte = () => !SHADOW_ONLY && ADDR_RE.test(BLOC) && (!MODE_ACTION || (!!FEEDS_OMBRE && FEEDS_OMBRE.has(BLOC) && st.tous.includes(BLOC)));
const regleEcartActive = () => regleEcartOfferte() && !!st.s && st.s.regleEcart === true;
/** the rule's readings for this slot: the stocks it may buy now and the ones it holds, with a feed and a table pool; a round trip only
 *  for a stock the Market buys on that table pool (as ombre()) */
async function lireEcart({ stocks, tenues, achats }) {
  const aLire = [...new Set([...stocks, ...Object.keys(tenues || {})])].filter((a) => FEEDS_OMBRE.has(a) && st.tous.includes(a)).sort();
  const lu = await lireOmbre(aLire), allerRetour = {};
  for (const a of aLire) { const v = achats.get(a), c = v && v.via === 'table' ? (v.coutTableBps !== undefined ? v.coutTableBps : v.coutBps) : null; if (c !== null && c !== undefined) allerRetour[a] = c; }
  return { ...lu, allerRetour };
}
/** ordreAgentV2's answer as heure() uses it: a BUY on readings that took more than LECTURE_ECART_MAX_MS is dropped (a sale never is);
 *  `regle: 'ecart'` and the sentence say which rule decided */
function regleEcart(r, lu) {
  const o = r && r.ordre;
  const x = o && o.side === 'buy' && !o.tblock && !(Number(lu && lu.ms) <= LECTURE_ECART_MAX_MS)
    ? { ordre: null, decision: r.decision, pourquoi: 'waits: its pool and Chainlink prices took ' + Math.round(Number(lu && lu.ms) / 1000) + ' s to read — too old to buy on (no guess)' } : r;
  return { ...x, regle: 'ecart', pourquoi: 'Chainlink-gap rule: ' + x.pourquoi };
}
/** a BUY decided on the gap of a stock's TABLE pool swaps on that pool: on the swap round exactly one swap, on the Aerodrome CL router,
 *  one hop USDC -> the stock at the table pool's tick spacing, nothing on the newer factory's router. -> null, or why not */
function refusRouteEcart(p, jeton) {
  const j = String(jeton).toLowerCase(), u = USDC_BASE.toLowerCase(), ts = st.tickTable[j];
  if (!Number.isInteger(ts)) return 'its table pool is not known here';
  const swaps = (p.aSigner || []).filter((c) => [ROUTEUR_AERO_CL, ROUTEUR_AERO_NEUF].includes(String(c.to).toLowerCase()));
  if (swaps.length !== 1 || String(swaps[0].to).toLowerCase() !== ROUTEUR_AERO_CL) return 'the swap is not on the pool its price was read on';
  const x = exactInputDe(swaps[0].data), y = x ? null : exactInputSingleDe(swaps[0].data);
  const ok = x ? x.tokens.length === 2 && x.tokens[0] === u && x.tokens[1] === j && x.tickSpacings[0] === BigInt(ts)
    : !!y && y.tokenIn === u && y.tokenOut === j && y.tickSpacing === BigInt(ts);
  return ok ? null : 'the swap is not on the pool its price was read on';
}
/* the tick, its risk sentence and the live figure — in view only when offered, in this browser's mode */
function peindreRegle() {
  const z = $('gapZone'); if (!z) return;
  z.hidden = !regleEcartOfferte() || MODE === 'vault';
  if (z.hidden) return;
  const reg = st.s ? readShadow(localStorage, BLOC, st.s.address) : null;
  say('gapSince', reg && reg.since > 0 ? new Date(reg.since).toISOString().slice(0, 10) : DEPUIS_OMBRE);
  say('gapLive', phraseOmbre(reg) || 'Watched in this browser: no decision yet — the figure starts with its first decision.');
  if (st.s) $('gapRule').checked = st.s.regleEcart === true;
}
/* the owner ticked or unticked it: saved at once (like a limit); the next decision follows */
function regleChangee() {
  if (!st.s) { peindreRegle(); return; }
  relire(); st.s.regleEcart = $('gapRule').checked === true && regleEcartOfferte();
  if (sauver()) note(st.s.regleEcart ? 'the Chainlink-gap rule decides from its next decision on (it can lose money)' : 'its usual rule decides again from its next decision on');
  peindreRegle();
}

/* ── 4 · one slot of the owner's pace, one decision ── */
async function heure() {
  relire();
  if (!st.s || !st.s.running || st.busy || st.stopMemoire) return;
  /* 2026-11-22: the owner's pace (agent-bloc.js creneau): `tick` = the slot's number at this pace (the brain's seed; at 60 minutes it IS
   *   the hour number, as before), `tickDec` = the minute the slot began (the key of the saved decision), `hr` = the hour number (the
   *   exit rule's "held N hours" and TBLOCK's 6 h pause stay in hours at every pace) */
  const pas = pasCourant(), cr = creneau(Date.now(), pas), tick = cr.slot, tickDec = cr.tick, hr = cr.heure;
  if (st.s.dernierTick === tick && cadenceMin(st.s.dernierPas) === pas) return; /* one decision per slot, kept across reloads */
  const tickAvant = st.s.dernierTick;
  st.busy = true;
  let parti = false, essaiTb = false;
  /* 2026-11-22: THE decision of this slot — what, why, and how it ended — kept in this browser (one per slot, written in `finally`) */
  let dec = null;
  try {
    const fait = await avecVerrou(async () => {
      const { lignes, achats, blocsAchetables } = await marche();
      peindrePrix(lignes);
      /* [H1] what it may buy now: what the Market itself can buy (its table pool, or the newer Aerodrome factory — marche() achats),
       *   and of those only the stocks whose measured round trip is within the owner's cost cap (filtreCout: not measured = not bought);
       *   + the blocks the Market itself has a Buy for (2026-11-22: none passes today — measured, 1 buyable market row of 166 — they
       *   come as they do; their round trip is not measured by the Market, the cost cap does not cover them) */
      const coutMax = coutMaxCourant(), { ok: abordables, trop } = filtreCout(achats, coutMax);
      /* a stock agent: ONLY its stock, when the Market can buy it now within the cost cap (it can always sell what it holds) */
      const stocks = MODE_ACTION ? new Set(abordables.has(BLOC) ? [BLOC] : [])
        : new Set([...abordables, ...blocsAchetables]);
      /* said with the decision when the cost cap is what keeps it from buying */
      const coutDit = MODE_ACTION && trop.has(BLOC) ? ' — no buy: its round trip ' + (trop.get(BLOC) === null ? 'is not measured' : 'costs ' + pct(trop.get(BLOC))) + ' (your maximum ' + pct(coutMax) + ')'
        : !MODE_ACTION && !abordables.size && trop.size ? ' — no stock to buy: ' + trop.size + ' buyable, each above your maximum round-trip cost (' + pct(coutMax) + ')' : '';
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
      st.vue = { valeur, tblock: qTb, tenues };
      relire();
      if (!(st.s.baseUsd > 0) && Number.isFinite(valeur)) { st.s.baseUsd = valeur; if (!sauverOuArreter('base value')) return; }
      const today = dayOf(), maintenant = Date.now();
      /* the brain: a block's own (seeded by the block); a stock agent's is seeded by its wallet — each agent its own, replayable.
       *   2026-11-23: when its owner ticked the Chainlink-gap rule (and it is offered: regleEcartActive), THAT rule decides, with the same
       *   values plus its own readings; what follows — plan, guard, limits, send — is the same path for both */
      /* 2026-11-23 — BUY AND HOLD (agent-bloc.js ordreGarde): the saved strategy decides which rule runs. On hold, no brain, no
       *   Chainlink-gap rule, no TBLOCK conversion: it buys its targets once (a stock agent: its stock; a block's agent: the stocks its
       *   owner ticked, else the cheapest to trade it may buy — fixed once found), then holds, and sells only at the owner's loss limit
       *   or take-profit. Its targets and an exit begun are saved with the slot, below. The order then takes the SAME path as Active. */
      /* 2026-11-23 (found by the end-to-end bench): this boolean was named `garde` and SHADOWED the function garde() below (the guard's
       *   known-address list), so every browser agent stopped at its first order with "garde is not a function" since game636 */
      const enGarde = strategieDe(st.s) === 'hold';
      let rGarde = null;
      if (enGarde) {
        const g = st.s.garde || { cibles: [], source: null, sortie: null, finis: [] };
        let cibles = g.cibles, source = g.source;
        if (MODE_ACTION) { cibles = [BLOC]; source = 'stock'; }
        else if ((st.s.gardeChoix || []).length) { cibles = st.s.gardeChoix; source = 'owner'; }
        else if (!cibles.length || source !== 'auto') { const c = ciblesGarde({ abordables, achats, lignes }); cibles = c.cibles; source = 'auto'; }
        rGarde = ordreGarde({ cibles, stocks: MODE_ACTION ? stocks : abordables, tenues, couts: st.s.couts, usdc: Number(BigInt(a.usdc)) / 1e6, jour: st.s, maintenant, today, caps: limites(),
          base: st.s.baseUsd, valeur, sortie: g.sortie, noms: st.syms, prix, finis: g.finis || [] });
        /* what it sells is marked BEFORE the sale goes out: whatever happens to that sale, it is not bought again in this run */
        st.s.garde = { cibles, source, sortie: rGarde.sortie || null, finis: rGarde.finis || g.finis || [] };
      }
      const ecart = !enGarde && regleEcartActive() ? await lireEcart({ stocks, tenues, achats }) : null;
      const r = enGarde ? rGarde : ecart ? regleEcart(ordreAgentV2({ tick, heure: hr, lignes, stocks, tenues, couts: st.s.couts, depuis: st.s.depuis || {}, usdc: Number(BigInt(a.usdc)) / 1e6, jour: st.s, maintenant, today, caps: limites(),
          base: st.s.baseUsd, valeur, tblock: pTb ? TBLOCK : null, aConvertir: Number(st.s.tblockPause) > hr ? 0 : Number(st.s.aConvertir) || 0, pools: ecart.pools, refs: ecart.refs, allerRetour: ecart.allerRetour }), ecart)
        : ordreAgent({ tick, lignes, bloc: MODE_ACTION ? st.s.address : BLOC, stocks, tenues, couts: st.s.couts, usdc: Number(BigInt(a.usdc)) / 1e6, jour: st.s, maintenant, today, caps: limites(), base: st.s.baseUsd, valeur,
        depuis: st.s.depuis || {} /* the hour each held token was first bought: its exit rule (agent-bloc.js AGENT_EXIT), priced from every market row */,
        heure: hr /* the hour number: "held N hours" is counted in hours at every pace */,
        tblock: pTb ? TBLOCK : null /* no TBLOCK price read: no TBLOCK buy now (its minimum received could not be checked) */,
        /* review (liveness): a TBLOCK attempt that did not go through pauses TBLOCK for 6 hours — the brain decides meanwhile */
        aConvertir: Number(st.s.tblockPause) > hr ? 0 : Number(st.s.aConvertir) || 0 });
      st.s.dernierTick = tick; st.s.dernierPas = pas;
      if (r.ordre && r.ordre.tblock) { essaiTb = true; st.s.tblockPause = hr + 6; /* cleared when the buy is done */ }
      if (!sauverOuArreter('the hour')) return;
      /* the rule in shadow: asked with this slot's own values, never awaited, never traded (ombre() above); unsaid when it trades */
      void ombre({ agent: st.s.address, tick, hr, lignes, stocks, achats, usdc: Number(BigInt(a.usdc)) / 1e6, maintenant, today, caps: { ...limites() }, base: st.s.baseUsd, valeur, muet: !!ecart });
      /* on hold, the cost cap is said only while it still has something to buy (once it holds, nothing is waiting on the cap) */
      if (!r.ordre && !r.stop && coutDit && (!enGarde || /^waits/.test(String(r.pourquoi)))) r.pourquoi = String(r.pourquoi) + coutDit;
      const jeton = (r.ordre && r.ordre.token) || (r.decision && r.decision.cible) || null;
      dec = { tick: tickDec, at: maintenant, action: (r.decision && r.decision.action) || (r.stop ? 'stop' : 'hold'), token: jeton, sym: (jeton && st.syms[jeton]) || null, why: r.pourquoi, outcome: 'no order', tx: null };
      /* (a Buy-and-hold agent that stops on its take-profit did not stop on a loss: `gain`) */
      if (r.stop) { st.s.running = false; st.s.stopPerte = enGarde && r.perte !== true ? null : { at: maintenant, valeur }; sauver(); note({ b: 'auto-stop' }, ': ' + r.pourquoi); dec.outcome = 'stopped'; evenement('auto-stop', r.pourquoi); return; }
      if (!r.ordre) { note(r.pourquoi + (sansPrix ? ' (a held stock has no price right now: no loss check)' : '')); return; }
      const sym = st.syms[r.ordre.token] || displayShort(r.ordre.token);
      const de = r.ordre.side === 'buy' ? USDC_BASE : r.ordre.token, vers = r.ordre.side === 'buy' ? r.ordre.token : USDC_BASE;
      const montant = r.ordre.side === 'buy' ? String(Math.round(r.ordre.usdc * 1e6)) : String((await compte(r.ordre.token)).stock || '0');
      if (!(BigInt(montant) > 0n)) { note(r.pourquoi + ' — nothing to ' + r.ordre.side); return; }
      /* from here an order exists: until its swap is mined, every way out is "not signed" (a throw: "failed", a Stop: "stopped") */
      dec.outcome = 'not signed';
      let txSwap = null;
      /* mouche=1: no interface fee; agent=1 (2026-11-22): the plan follows the Market's own venue, the newer Aerodrome factory included */
      const q = new URLSearchParams({ de, vers, montant, compte: st.s.address, mouche: '1', agent: '1' });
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
        /* 2026-11-23: the owner's cost cap, held against the venue THIS plan takes at THIS amount (the server measured both venues'
         *   round trips to choose: rails-api.js agentVenue) — before anything is signed, the approvals included. A plan that carries no
         *   such measure (one venue only) keeps the Market's $10 figure, already checked above (filtreCout). A sale is never blocked. */
        if (r.ordre.side === 'buy' && !r.ordre.tblock && p.agentVenue !== undefined && p.agentVenue !== null) { const no = refusCoutVenue(p.agentVenue, coutMax); if (no) { note('BUY ' + sym + ': not signed — ' + no); return; } }
        /* [L4] [M6] on the swap round (not the approvals), the agent's own checks */
        if (p.etat !== 'APPROBATIONS') { const no = refusPlan(p, { side: r.ordre.side, montant, prix: prix[r.ordre.token], jeton: r.ordre.token, tblock: !!r.ordre.tblock, agent: st.s.address, nowSec: Math.floor(Date.now() / 1000) }); if (no) { note(r.ordre.side.toUpperCase() + ' ' + sym + ': not signed — ' + no); return; } }
        /* the Chainlink-gap rule's buy: on the table pool its price was read on, or not signed */
        if (r.regle === 'ecart' && p.etat !== 'APPROBATIONS' && r.ordre.side === 'buy' && !r.ordre.tblock) { const no = refusRouteEcart(p, r.ordre.token); if (no) { note('BUY ' + sym + ': not signed — ' + no); return; } }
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
      if (txSwap) recordTrade(localStorage, BLOC, st.s.address, { tx: txSwap.toLowerCase(), at: Date.now(), tick: tickDec, side: r.ordre.side, token: r.ordre.token, sym: st.syms[r.ordre.token] || null, usdc: r.ordre.side === 'buy' ? r.ordre.usdc : recuVente });
      relire();
      /* the hour of a token's FIRST buy is kept until it is sold: the exit rule's "held N hours" */
      if (!r.ordre.tblock) { st.s.depuis = st.s.depuis || {}; if (r.ordre.side === 'buy') st.s.depuis[r.ordre.token] ??= hr; else delete st.s.depuis[r.ordre.token]; }
      if (r.ordre.tblock) { st.s.aConvertir = Math.max(0, (Number(st.s.aConvertir) || 0) - r.ordre.usdc); st.s.tblockPause = 0; }
      else if (r.ordre.side === 'buy') st.s.couts[r.ordre.token] = (Number(st.s.couts[r.ordre.token]) || 0) + r.ordre.usdc;
      else {
        const cout = Number(st.s.couts[r.ordre.token]) || 0; delete st.s.couts[r.ordre.token];
        /* Buy and hold sets nothing aside for TBLOCK: it makes no trade but its buys and its one exit */
        if (!enGarde && recuVente !== null && cout > 0 && recuVente > cout) { const vers = (recuVente - cout) * PART_GAIN_TBLOCK; st.s.aConvertir = (Number(st.s.aConvertir) || 0) + vers; note('gain $' + (recuVente - cout).toFixed(2) + ': $' + vers.toFixed(2) + ' set aside for TBLOCK'); }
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
    /* one decision per slot, with how it ended; the Spore Block dashboard learns it from the minute turn's signed text (tour(): once a minute, never once per decision) */
    if (dec && st.s) { try { recordDecision(localStorage, BLOC, st.s.address, dec); sansAttente(); } catch (_) { /* a log that cannot be kept never stops the agent */ } }
    rendre();
  }
}
/* ── the page's minute turn: the decision first (when its slot has come), then ONE signed text for the Spore Block dashboard, which then
 *   carries that decision. The text never waits more than 10 s for a decision still at work (a trade being mined): it goes out, and the
 *   next minute's carries the outcome. One text a minute at every pace — the public list accepts one per 15 s per agent. ── */
const TOUR_ATTENTE_MS = 10000;
async function tour() {
  const h = heure().catch(() => { /* heure() handles its own errors */ });
  await Promise.race([h, new Promise((o) => setTimeout(o, TOUR_ATTENTE_MS))]);
  void battre();
}

function demarrer() {
  if (!st.s || !st.s.owner) return;
  relire(); st.stopMemoire = false;
  /* [M1] the limits that will run are saved with the Start; [L7] the hour already decided stays decided */
  st.s.caps = limitesChamps(); st.s.running = true; st.s.stopPerte = null; st.s.baseUsd = null;
  /* a new Start is a new run: an exit begun before (its loss limit, its take-profit) does not carry over; its strategy is NOT touched
   *   here — an agent saved without one stays Active */
  if (st.s.garde) { st.s.garde.sortie = null; st.s.garde.finis = []; }
  if (!sauver()) { st.s.running = false; st.stopMemoire = true; dire('This browser could not save the agent\'s state: not started.'); return; }
  note({ b: 'started' }, ': ' + (strategieDe(st.s) === 'hold' ? 'Buy and hold, ' : '') + texteCadence(pasCourant()) + ', within your limits (' + st.s.caps.parTrade + ' USDC a trade, ' + st.s.caps.tradesParJour + ' trades a day, ' + st.s.caps.volume24h + ' USDC in 24 h, no buy above a ' + pct(coutMaxCourant()) + ' round trip, stop at -' + st.s.caps.stopPertePct + ' %)');
  evenement('started', 'started: ' + texteCadence(pasCourant()) + ', ' + st.s.caps.parTrade + ' USDC a trade, ' + st.s.caps.tradesParJour + ' trades a day, ' + st.s.caps.volume24h + ' USDC in 24 h, stop at -' + st.s.caps.stopPertePct + ' %');
  hbArretDit = false; void battre();
  rendre(); void heure();
}
/* [M2] a Stop holds in memory even if the save fails */
function arreter() { if (!st.s) return; st.stopMemoire = true; st.dit = null; relire(); const tournait = st.s.running; st.s.running = false; if (!sauver()) note('this browser could not save the Stop: it holds in this tab; close the other tabs of this agent'); else st.stopMemoire = false; note({ b: 'stopped' }); if (tournait) evenement('stopped', 'stopped'); hbArretDit = false; void battre(); rendre(); }
/* [M1] a limit changed while it runs is saved at once */
/* mission #8: in 24/7 mode the grid is the vault's: a change is never saved into an old browser agent's record */
function limitesChangees() { if (!st.s || MODE === 'vault') return; relire(); st.s.caps = limitesChamps(); sauver(); }
/* the pace or the cost cap changed: saved like every limit, and the page's sentences follow at once */
function cadenceChangee() { if (MODE === 'vault') { rendre(); return; } if (st.s) limitesChangees(); else limitesChamps(); rendre(); }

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
  dire('Key (keep it secret, hidden again in 60 s): ' + st.s.key);
  setTimeout(() => { if ($('state').textContent.includes(st.s.key)) { st.dit = null; rendre(); } }, 60000);
}

/* ── where it runs: this browser, or the owner's 24/7 vault ── */
/* 2026-11-23 (owner: "remove the 'Where it runs' choice — people want 24/7 by default and do not care about the browser"): NO choice.
 *   When the 24/7 vault could be mounted for this stock (monterModes), the panel IS the 24/7 agent: Start trading runs the vault's chain.
 *   Otherwise the agent wallet of this browser is used, and ONE sentence says so (never claiming 24/7). An agent wallet already made
 *   in this browser keeps its Stop and Withdraw in view in both cases (rendre: actionsNav).
 *   The ONE risk box follows the sentence in view: ticked only for an agent wallet already made under this browser's sentence. */
function choisirMode() {
  MODE = VAULT ? 'vault' : 'browser';
  /* 2026-11-23 (mission #8, Phil's live test): 24/7 — the panel never keeps what an old browser agent record put in it. Its starting
   *   values (agent-vault.js VAULT_PANEL_DEFAULTS), then an existing vault's own limits read on chain and its signed sell rules
   *   (agent-vault-page.js remettreChamps) */
  if (VAULT && VAULT.defauts) {
    for (const [id, x] of Object.entries(VAULT.defauts)) if ($(id)) $(id).value = String(x);
    if ($('sellLossNote')) say('sellLossNote', '');
    if (typeof VAULT.remettreChamps === 'function') VAULT.remettreChamps();
  }
  if (typeof peindreCadence === 'function') peindreCadence(); /* 2026-11-23: the subtitle says where it runs (24/7 or this page) once the mode is known */
  $('risk').checked = MODE === 'browser' && !!(st.s && st.s.consentAt);
  st.dit = null;
  rendre();
  if (VAULT) VAULT.peindre();
}
/* 2026-11-22: the 24/7 mode is OFFERED only when agent-vault-deploiement.js records the factory AND this stock is one of its admitted
 *   AND its pool is in the table: agent-vault-page.js is then loaded and mounted, and its handle returned. Otherwise — factory null
 *   (only the record is read, agent-vault-page.js is never loaded), a block's agent, another stock — the choice stays hidden, with one
 *   sentence: where it runs, and the stocks 24/7 is available for. */
async function monterModes() {
  let v = null, admis = [];
  try {
    const D = await import('./agent-vault-deploiement.js');
    if (D.AGENT_VAULT_FACTORY) {
      admis = D.AGENT_VAULT_STOCKS.map((a) => st.symsTable[a] || displayShort(a));
      if (MODE_ACTION && D.AGENT_VAULT_STOCKS.includes(BLOC)) {
        const { POOLS_ACTIONS_AERODROME } = await import('./pools-actions-aerodrome.js');
        const p = POOLS_ACTIONS_AERODROME.get(BLOC);
        if (p && ADDR_RE.test(String(p.pool).toLowerCase())) {
          const { monterVault } = await import('./agent-vault-page.js');
          v = monterVault({ $, stock: BLOC, sym: nomAgent, pool: String(p.pool).toLowerCase(), tickSpacing: p.tickSpacing, factory: String(D.AGENT_VAULT_FACTORY).toLowerCase(),
            keeperAttendu: D.AGENT_VAULT_KEEPER, eth, connecter, compte: () => st.account, note,
            risque: () => MODE === 'vault' && $('risk').checked, repeindre: () => rendre() });
        }
      }
    }
  } catch (_) { v = null; /* 24/7 stays off; this browser's mode is unchanged */ }
  say('modeNote', v ? 'This agent trades 24/7, even when this page is closed, from your own vault on Base. At most about 25 buys a day per wallet; selling never waits for this limit.'
    : 'This agent trades while this page is open' + (admis.length ? '; 24/7 (from your own vault) is available for: ' + admis.join(', ') + '. Other stocks are not offered 24/7 yet.' : '.'));
  return v;
}

/* ── start ── */
/* the block picker (Phil 2026-11-22: "NVDA was the example, it must be general"): the connected wallet's blocks, or any pasted address */
function ouvrir(adr) { location.href = '/agent.html?block=' + adr; }
async function montrerChoix(pourquoi) {
  $('picker').hidden = false; say('pillTxt', 'Pick what it trades');
  /* nothing to trade chosen yet: the panel is not shown, and "How it works" (folded at the bottom) is opened */
  for (const id of ['stats', 'panneau', 'tableau']) $(id).hidden = true;
  $('commentCaMarche').open = true;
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
  /* 2026-11-22: every stock the agent knows: the pool table and the stock list of the app (the Market buys those through the newer factory) */
  const tri = [...new Set([...st.stocks, ...(st.tous || []), ...(st.registre || [])])].sort((x, y) => String(st.symsTable[x] || '').localeCompare(String(st.symsTable[y] || '')));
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
  /* 2026-11-22 (measured: the same stocks judged on Friday 2026-11-20 16:00 UTC, US market open, and on Sunday 2026-11-22 16:00 UTC —
   *   STUDY-routes-uniswap-20261122.md, table 9: 42 buyable then 30; 17 passed on Friday and failed on Sunday). Said once, under the list. */
  { const p = document.createElement('p'); p.className = 'note heuresMarche';
    p.textContent = 'Some stocks are buyable only while the US stock market is open: measured, 17 stocks the Market could buy on Friday 20 November at 16:00 UTC had no Buy on Sunday 22 November at 16:00 UTC. An agent on one of them waits, and buys when the Market can again.';
    actions.append(p); }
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
    for (const [k, v] of POOLS_ACTIONS_AERODROME) { st.symsTable[String(k).toLowerCase()] = v && v.symbole; if (v && Number.isInteger(v.tickSpacing)) st.tickTable[String(k).toLowerCase()] = v.tickSpacing; }
    /* [H1] never the pools the app itself refuses (round trip 3.2 to 16.5 % measured): those are kept in the table for selling only */
    st.stocks = new Set(st.tous.filter((a) => !refuses.has(a)));
  } catch (_) { st.stocks = new Set(); st.tous = []; }
  /* 2026-11-22: the app's stock list (paires.js ACTIONS_COINBASE — the registry the Market's rail accepts): a listed stock the Market can
   *   buy through the newer Aerodrome factory has an agent too. Unread: the pool table alone, as before (fail-closed). */
  try {
    const { ACTIONS_COINBASE } = await import('./paires.js');
    for (const x of ACTIONS_COINBASE) { const k = String((x && x.adr) || '').toLowerCase(); if (ADDR_RE.test(k)) { st.registre.add(k); if (!st.symsTable[k] && x.symbole) st.symsTable[k] = String(x.symbole).slice(0, 16); } }
  } catch (_) { st.registre = new Set(); }
  Object.assign(st.syms, st.symsTable);
  if (!ADDR_RE.test(BLOC)) { await montrerChoix(null); return; }
  /* 2026-11-22 (Phil): a STOCK agent — the user picks a tokenized stock, the agent buys and sells THAT stock (its own brain, seeded by
   *   its wallet), and turns half of its gains into TBLOCK; a block agent is its block's brain. Same wallet, limits, guard, Withdraw. */
  MODE_ACTION = st.tous.includes(BLOC) || st.registre.has(BLOC);
  /* a table pool the app refuses (round trip measured too costly) and outside the stock list: no route the agent may take */
  if (MODE_ACTION && !st.stocks.has(BLOC) && !st.registre.has(BLOC)) { await montrerChoix((st.symsTable[BLOC] || 'This stock') + '’s pool here costs too much for a round trip (measured): an agent does not trade it. Pick another stock or a block.'); return; }
  if (!MODE_ACTION) { const f = document.createElement('img'); f.src = '/face/' + BLOC + '.png'; f.alt = ''; f.onload = () => { $('face').textContent = ''; $('face').append(f); }; }
  /* our 7030 hook joins the agent's closed list (the blocks' pools), read from its descriptor; unread: blocks stay out (fail-closed) */
  try { const { DESCRIPTEUR_7030 } = await import('./hook-7030-descripteur.js'); if (/^0x[0-9a-fA-F]{40}$/.test(DESCRIPTEUR_7030.adresse)) EXTRAS = [...EXTRAS, DESCRIPTEUR_7030.adresse.toLowerCase()]; } catch (_) { /* blocks: refused by the guard */ }
  st.syms[TBLOCK] = 'TBLOCK';
  let estAction = false, sym = st.symsTable[BLOC] || null;
  /* measured in the local browser 2026-11-22: a Market that had not read its pools yet was shown as "NVDAc is not buyable right now",
   *   with one general reason for every stock — not read is no verdict (null), and a verdict says the Market's OWN reason for this stock */
  let achetableMaintenant = null, raisonAchat = null, achatsLus = null;
  try { const { lignes, achetables, actionsLues, raisons, jugees, achats } = await marche(); achatsLus = achats; peindrePrix(lignes); achetableMaintenant = actionsLues && (achetables.has(BLOC) || jugees.has(BLOC)) ? achetables.has(BLOC) : null; raisonAchat = raisons.get(BLOC) || null; for (const x of lignes) if (x.sym) st.syms[x.adr] = x.sym; const moi = lignes.find((x) => x.adr === BLOC); estAction = !!(moi && moi.agent === false); sym = sym || (moi && moi.sym) || null; } catch (_) { /* named below from the table, or its address */ }
  const nom = sym || displayShort(BLOC);
  nomAgent = nom;
  if (MODE_ACTION) {
    say('titre', nom + ' agent — it trades ' + nom + ' for you');
    /* mission #8: 24/7 says what runs — the vault's Buy and hold at the signed rules (or the ones about to be signed), 24/7 */
    sousTitreDe = (cadence) => (MODE === 'vault' && VAULT && VAULT.sousTitre ? VAULT.sousTitre({ sym: nom, ...regleVue() })
      : strategieCourante() === 'hold'
      ? 'It buys ' + nom + ' for you, holds it, and sells at your limits (' + cadence + ' while this page is open). You can stop and withdraw at any time.'
      : 'Its own brain buys and sells ' + nom + ' for you: ' + cadence + ' while this page is open, with what you give it, within your limits. Half of each gain it realises buys TBLOCK. Stop it any time; Withdraw brings everything back to your wallet.');
    $('face').textContent = ''; $('face').append(Object.assign(document.createElement('span'), { textContent: '📈' }));
    if (achetableMaintenant === false) note({ b: nom + ' is not buyable right now' }, ': ' + (raisonAchat ? raisonAchat.replace(/^No buy: /, '') : 'the Market has no buy route for it right now.') + ' The agent waits and buys when the Market can again (some stocks are buyable only while the US stock market is open); what it holds can still be sold.');
  } else {
    say('titre', nom + '’s brain, trading for you');
    sousTitreDe = (cadence) => (strategieCourante() === 'hold'
      ? nom + '’s agent buys up to 5 stocks for you, holds them, and sells at your limits (' + cadence + ' while this page is open). You can stop and withdraw at any time.'
      : nom + '’s brain trades the stocks and blocks the Market can buy: ' + cadence + ' while this page is open, with what you give it, within your limits. Half of each gain it realises buys TBLOCK. Stop it any time; Withdraw brings everything back to your wallet.');
  }
  /* a stock outside the measured pool table (a Market issuer row): no route the agent's guard knows */
  if (estAction && !MODE_ACTION) { await montrerChoix(nom + ' has no measured pool here yet: an agent cannot trade it. Pick a stock below, or a block.'); return; }
  if (BLOC === TBLOCK) { await montrerChoix('TBLOCK is what every agent buys with half of its gains: it has no agent of its own. Pick a stock or a block.'); return; }
  st.s = charger();
  /* its saved decisions, trades and events first: a reload never shows an empty log again */
  peindreJournal();
  /* the stocks with a Chainlink feed (the opt-in is offered to a stock agent only on one of them); unread: not offered (fail-closed) */
  try { FEEDS_OMBRE = new Set((await import('./reference-action.js')).FEEDS_CHAINLINK.keys()); } catch (_) { /* the shadow retries; no opt-in */ }
  $('gapRule').addEventListener('change', regleChangee);
  /* the v2 shadow line, from its own saved ledger (nothing when there is none) */
  if (st.s) peindreOmbre(readShadow(localStorage, BLOC, st.s.address));
  $('publicToggle').checked = !(st.s && st.s.public === false);
  $('publicToggle').addEventListener('change', () => { if (!st.s) return; relire(); st.s.public = $('publicToggle').checked; sauver(); if (st.s.public) { hbArretDit = false; void battre(); } });
  if (st.s && st.s.consentAt) $('risk').checked = true;
  /* [M1] the saved limits go back into the fields */
  if (st.s && st.s.caps) { $('cap').value = String(st.s.caps.parTrade); $('day').value = String(st.s.caps.tradesParJour); $('vol').value = String(st.s.caps.volume24h); $('loss').value = String(st.s.caps.stopPertePct);
    /* the pace and the cost cap: the saved ones, or — for limits saved before they existed — one hour and the default */
    $('pace').value = String(pasCourant()); $('cost').value = String(coutMaxCourant() / 100);
    /* the take-profit of Buy and hold: the saved one, or none */
    /* Buy and hold's two sell orders: the saved ones; limits saved before they existed keep the panel's proposals (8 % and 15 %) */
    if (st.s.caps.gainPct !== undefined) { const g = gainPctDe(st.s.caps.gainPct); $('gain').value = g === null ? '' : String(g); }
    $('sellLoss').value = String(venteAPerteDe(st.s.caps.sellLossPct, st.s.caps.stopPertePct).pct); }
  /* 2026-11-23 — HOW it trades: no choice on screen (peindreStrategie says which rule runs). A block's agent gets the list of stocks it may hold. */
  remplirChoixGarde(achatsLus);
  for (const id of ['gain', 'sellLoss']) $(id).addEventListener('change', () => { say('sellLossNote', ''); cadenceChangee(); });
  if (st.s && st.s.running) note('page reopened: ', { b: 'still trading alone' }, ' with your saved limits. Stop halts it.');
  /* ONE primary button: Start trading runs the whole chain of the chosen mode (lancer). Fund (a top-up to the budget) and Show its key
   *   are under More actions. */
  $('connect').onclick = connecter; $('fund').onclick = () => { st.dit = null; return financer(); };
  $('start').onclick = lancer; $('stop').onclick = arreter; $('withdraw').onclick = retirer; $('export').onclick = montrerCle;
  $('vieuxRetirer').onclick = retirer; /* mission #8: the old browser agent's withdraw, to the wallet that funded it (same path) */
  /* the ONE risk box: ticking it clears what the last action said ("Tick the box first.") and the 24/7 buttons follow it */
  $('risk').addEventListener('change', () => { st.dit = null; rendre(); if (VAULT) VAULT.peindre(); });
  for (const id of ['cap', 'day', 'vol', 'loss']) $(id).addEventListener('change', limitesChangees);
  for (const id of ['pace', 'cost']) $(id).addEventListener('change', cadenceChangee);
  /* [L6] another tab's Stop or Start shows here too */
  window.addEventListener('storage', (ev) => { if (ev.key === KEY) { relire(); rendre(); } });
  $('adrCopier').onclick = async () => { if (!st.s) return; try { await navigator.clipboard.writeText(st.s.address); say('adrCopier', 'Copied'); setTimeout(() => say('adrCopier', 'Copy'), 1500); } catch (_) { say('adrCopier', 'Select it'); } };
  /* its balances: read now and every 5 minutes (the server's balance-read budget is per minute) */
  void lireSoldes(); setInterval(() => { void lireSoldes(); }, 300000);
  void lireVue();
  /* the flow and the dashboard (agent-ux.js), then the price again every 2 minutes while the page is in view (one Market read) */
  try { UX = monterUx({ $, eth, cle: BLOC }); } catch (_) { UX = null; for (const el of document.querySelectorAll('#panneau .etape')) el.hidden = false; /* the page still works, every step shown */ }
  setInterval(() => { if (document.visibilityState !== 'hidden') marche().then((m) => { peindrePrix(m.lignes); rendre(); }).catch(() => { /* kept */ }); }, 120000);
  rendre();
  /* opened from "Stop & withdraw" elsewhere: its Stop and Withdraw buttons come into view and take the focus — nothing is pressed for the user */
  if (location.hash === '#withdraw') { $('tableau').scrollIntoView({ block: 'center' }); (st.s && st.s.running ? $('stop') : $('withdraw')).focus(); }
  /* each minute: the decision when its slot has come (the owner's pace), then the signed text — tour() */
  setInterval(() => { void tour(); }, TICK_MS);
  void tour();
  /* 2026-11-22: where it runs. The 24/7 mode joins the panel ONLY when monterModes() could mount it (factory recorded AND this stock
   *   admitted); the mode last chosen for this stock is then put back. Until then, and otherwise, the panel is this browser's agent. */
  void monterModes().then((v) => { VAULT = v; choisirMode(); }).catch(() => { /* this browser's mode, unchanged */ });
})();
/* 2026-11-22 (owner: "add the guide tour for the autonomous agent, so newcomers learn it"): this page's own cards (guide-tour.js
 *   TOUR_AGENT), once on a first visit and replayed by the Guide tour button. Loaded apart and never awaited: a tour that fails to
 *   load changes nothing for the agent. It lights and explains; it presses nothing. */
void import('./tour-agent.js').catch(() => { /* no tour: the page is unchanged */ });
