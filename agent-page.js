/* agent-page.js — agent.html?block=<address>: a block's REAL agent (Phil 2026-11-21: "build the agent page and the Autonomy button").
 * The money mechanics are the fly's, unchanged (fly-brain.js auto wallet, reviewed 2026-11-08 and proven on a fork): a key made and kept
 *   ONLY in this browser (fly-wallet.js, @noble), ONE funding transaction signed by the user's wallet, Start / Stop / Withdraw all to
 *   the wallet that funded it, the user's limits checked here before every signature, every call checked by fly-guard.js (known
 *   routers, no v4 hook, pays the agent itself, no ETH attached), the interface fee exactly "0", signed transactions relayed by the
 *   server's guarded relay (/api/fly/relay), one tab at a time.
 * What changes: WHO decides. The block's brain — agent-bloc.js ordreAgent: the ghost-mode decider, seeded by (block, hour) — and v1
 *   executes only a buy / sell of a liquid tokenized stock of the measured pool table; every other decision is logged as ghost.
 * Text from the server or a node is never written as HTML. Nothing here is reachable without the user's own clicks. */
import { checkPlanCalls } from './fly-guard.js';
import { dayOf, reserveTrade, reserveVolume, countedToday } from './fly-day.js';
import { ordreAgent } from './agent-bloc.js';
import { USDC_BASE, displayShort } from './frais-creation.js';
import { selecteur } from './keccak.js';

const $ = (id) => document.getElementById(id);
const ADDR_RE = /^0x[0-9a-f]{40}$/, HASH_RE = /^0x[0-9a-f]{64}$/;
const BLOC = String(new URLSearchParams(location.search).get('block') || '').toLowerCase();
const GAS_ETH = 200000000000000n /* 0.0002 ETH */, ETH_KEEP = 5000000000000n, LOG_MAX = 200, TICK_MS = 60000;
const KEY = 'block-agent-v1-' + BLOC;
const st = { account: null, s: null, W: null, busy: false, funding: false, withdrawing: false, stocks: new Set(), syms: {} };

/* ── text only ── */
const clock = () => new Date().toISOString().slice(11, 19) + ' UTC';
function note(...parts) {
  const p = document.createElement('div'); p.append(clock() + ' · ');
  for (const x of parts) {
    if (x && x.tx && HASH_RE.test(String(x.tx).toLowerCase())) { const a = document.createElement('a'); a.href = 'https://basescan.org/tx/' + x.tx; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'tx ' + x.tx.slice(0, 10) + '…'; p.append(a); }
    else if (x && x.b != null) { const b = document.createElement('b'); b.textContent = String(x.b); p.append(b); }
    else p.append(String(x));
  }
  $('log').prepend(p);
  while ($('log').children.length > LOG_MAX) $('log').lastChild.remove();
}
const say = (id, t) => { $(id).textContent = t; };
const usd6 = (x) => (Number(BigInt(x)) / 1e6).toFixed(2);
function champ(id, min, max) { const el = $(id); let v = Number(el.value); if (!Number.isFinite(v)) v = min; v = Math.min(max, Math.max(min, Math.round(v))); el.value = String(v); return v; }
const limites = () => ({ parTrade: champ('cap', 1, 100), tradesParJour: champ('day', 1, 24), volume24h: champ('vol', 1, 1000), stopPertePct: champ('loss', 1, 50) });

/* ── storage: the key lives here only ── */
function charger() {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!x || !/^0x[0-9a-f]{64}$/.test(x.key) || !ADDR_RE.test(x.address)) return null;
    x.owner = ADDR_RE.test(String(x.owner)) ? x.owner : null;
    x.traded = Array.isArray(x.traded) ? x.traded.filter((a) => ADDR_RE.test(a)) : [];
    x.running = x.running === true;
    return x;
  } catch (_) { return null; }
}
function sauver() { try { localStorage.setItem(KEY, JSON.stringify(st.s)); return JSON.parse(localStorage.getItem(KEY)).key === st.s.key; } catch (_) { return false; } }
/* a Stop pressed in another tab is obeyed: the stored state is read again before acting */
function relire() { const x = charger(); if (x && st.s && x.key === st.s.key) st.s = x; return st.s; }
async function wallet() { if (!st.W) st.W = await import('./fly-wallet.js'); return st.W; }

function rendre() {
  const s = st.s;
  $('wallet').textContent = '';
  if (!s) $('wallet').textContent = 'No agent wallet for this block in this browser yet.';
  else {
    $('wallet').append('Agent wallet ', Object.assign(document.createElement('b'), { textContent: displayShort(s.address) }), ' (');
    $('wallet').append(Object.assign(document.createElement('a'), { href: 'https://basescan.org/address/' + s.address, target: '_blank', rel: 'noopener', textContent: 'Basescan' }));
    $('wallet').append(') · funded by ' + (s.owner ? displayShort(s.owner) : 'nobody yet') + ' · ' + countedToday(s, dayOf()) + ' trade(s) today');
  }
  const bouge = st.funding || st.withdrawing;
  $('create').disabled = !!s || !ADDR_RE.test(BLOC);
  $('fund').disabled = !s || bouge;
  $('start').disabled = !s || !s.owner || s.running || bouge;
  $('stop').disabled = !s || !s.running;
  $('withdraw').disabled = !s || !s.owner || bouge;
  $('export').disabled = !s;
  say('state', !s ? 'No agent wallet yet.' : s.running ? 'TRADING ALONE — its brain decides each hour; Stop halts it.' : s.stopPerte ? 'Stopped by your loss limit: press Start to resume.' : 'Stopped.');
}

/* ── server reads (the fly's routes) ── */
const postJson = (u, b) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((x) => x.json());
async function compte(token) {
  const r = await fetch('/api/fly/account/' + st.s.address + (token ? '?token=' + token : ''), { cache: 'no-store' }).then((x) => x.json());
  if (!r || !r.ok) throw Object.assign(new Error('balances not read: ' + String((r && r.why) || 'no answer').slice(0, 120)), { transient: true });
  return r;
}
async function marche() {
  const d = await fetch('/api/trending', { cache: 'no-store' }).then((x) => x.json());
  if (!d || d.ok !== true || !Array.isArray(d.lignes)) throw Object.assign(new Error('market not read'), { transient: true });
  /* the same mapping as the server's ghost tick (serveur-web.js tourFantome) */
  return d.lignes.filter((l) => l && /^0x[0-9a-fA-F]{40}$/.test(String(l.adr || '')) && Number(l.prixUsd) > 0)
    .map((l) => ({ adr: String(l.adr).toLowerCase(), sym: l.sym || null, prix: Number(l.prixUsd), vol24: Number(l.volume24hUsd) || 0, ch1: Number(l.change1h) || 0, ch24: Number(l.change24h) || 0,
      liq: l.liquiditePapier ? 0 : (Number(l.liquiditeUsd) || 0), agent: l.emetteur !== true }));
}

/* ── 1 · connect ── */
const eth = () => window.ethereum || null;
async function connecter() {
  if (!eth()) { say('liveState', 'No browser wallet found on this page (install one, or open the page inside your wallet).'); return; }
  try {
    const accs = await eth().request({ method: 'eth_requestAccounts' });
    const chain = String(await eth().request({ method: 'eth_chainId' })).toLowerCase();
    if (chain !== '0x2105') { say('liveState', 'Your wallet is not on Base (chain ' + chain + '). Switch to Base and connect again.'); return; }
    st.account = String(accs[0] || '').toLowerCase();
    say('liveState', 'Connected: ' + displayShort(st.account) + ' on Base.');
  } catch (e) { say('liveState', 'Connection refused: ' + String((e && e.message) || e).slice(0, 120)); }
}

/* ── 2 · create ── */
async function creer() {
  if (!$('risk').checked) { say('state', 'Tick the box first.'); return; }
  if (st.s || !ADDR_RE.test(BLOC)) return;
  try {
    const W = await wallet(), key = W.newKeyHex();
    st.s = { v: 1, block: BLOC, key, address: W.addressOf(key), owner: null, running: false, day: '', today: 0, traded: [], created: Date.now(), consentAt: Date.now() };
    if (!sauver()) { st.s = null; say('state', 'This browser did not keep the key: no wallet was created (a key not kept would lose the money sent to it).'); return; }
    note('agent wallet created in this browser: ' + displayShort(st.s.address) + '. Nothing is in it yet.');
  } catch (e) { say('state', 'Not created: ' + String((e && e.message) || e).slice(0, 120)); }
  rendre();
}

/* ── 3 · fund: ONE transaction the user signs (USDC + gas ETH, batched when the wallet can) ── */
async function financer() {
  if (st.funding || st.withdrawing || !st.s) return;
  st.funding = true; rendre();
  try {
    if (!st.account) await connecter();
    if (!st.account) return;
    const chain = String(await eth().request({ method: 'eth_chainId' }).catch(() => '')).toLowerCase();
    if (chain !== '0x2105') { say('state', 'Your wallet is not on Base right now: nothing sent.'); return; }
    const usdc = BigInt(champ('budget', 1, 100)) * 1000000n;
    let held; try { held = await compte(); } catch (e) { say('state', 'The agent wallet could not be read, so nothing is sent (a retry could send twice): ' + e.message); return; }
    const needUsdc = usdc > BigInt(held.usdc) ? usdc - BigInt(held.usdc) : 0n, needEth = BigInt(held.eth) < GAS_ETH / 2n ? GAS_ETH : 0n;
    if (!needUsdc && !needEth) { relire(); if (!st.s.owner) { st.s.owner = st.account; sauver(); } say('state', 'Already funded: ' + usd6(held.usdc) + ' USDC and gas. Nothing sent.'); return; }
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
      say('state', 'Funding sent: waiting until it is mined…');
      let vu = false;
      for (let k = 0; k < 60 && !vu; k++) { await new Promise((o) => setTimeout(o, 2000)); try { const a = await compte(); vu = BigInt(a.usdc) >= BigInt(held.usdc) + needUsdc && (!needEth || BigInt(a.eth) >= GAS_ETH / 2n); } catch (_) { /* again */ } }
      if (!vu) note('the funding is not seen mined after 2 minutes: check your wallet before pressing Fund again');
    } else {
      for (const c of calls) { const h = await eth().request({ method: 'eth_sendTransaction', params: [{ from: st.account, ...c }] }); note('sent ', { tx: h }); }
    }
    relire(); st.s.owner = st.account; sauver();
    say('state', 'Funded. Press Start to let it trade alone.');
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
const avecVerrou = (fn) => (navigator.locks ? navigator.locks.request('block-agent-' + BLOC, { ifAvailable: true }, (l) => (l ? fn() : 'locked')) : fn());

/* ── 4 · one hour, one decision ── */
async function heure() {
  relire();
  if (!st.s || !st.s.running || st.busy) return;
  const tick = Math.floor(Date.now() / 3600000);
  if (st.s.dernierTick === tick) return; /* one decision per hour, kept across reloads */
  st.busy = true;
  let parti = false;
  try {
    const fait = await avecVerrou(async () => {
      const lignes = await marche();
      /* what it holds, read on chain: USDC, and each stock it traded */
      const a = await compte();
      const tenues = {}; let valeur = Number(BigInt(a.usdc)) / 1e6;
      for (const tok of st.s.traded.slice(0, 10)) {
        const t = await compte(tok); const q = t.stock ? Number(BigInt(t.stock)) / 1e8 : 0;
        if (q > 0) { tenues[tok] = q; const l = lignes.find((x) => x.adr === tok); valeur += q * (l ? l.prix : 0); }
      }
      relire(); if (!(st.s.baseUsd > 0)) { st.s.baseUsd = valeur; sauver(); }
      const today = dayOf(), maintenant = Date.now();
      const r = ordreAgent({ tick, lignes, bloc: BLOC, stocks: st.stocks, tenues, usdc: Number(BigInt(a.usdc)) / 1e6, jour: st.s, maintenant, today, caps: limites(), base: st.s.baseUsd, valeur });
      relire(); st.s.dernierTick = tick; sauver();
      if (r.stop) { st.s.running = false; st.s.stopPerte = { at: maintenant, valeur }; sauver(); note({ b: 'auto-stop' }, ': ' + r.pourquoi); return; }
      if (!r.ordre) { note('hour ' + tick + ': ' + r.pourquoi); return; }
      const sym = st.syms[r.ordre.token] || displayShort(r.ordre.token);
      const de = r.ordre.side === 'buy' ? USDC_BASE : r.ordre.token, vers = r.ordre.side === 'buy' ? r.ordre.token : USDC_BASE;
      const montant = r.ordre.side === 'buy' ? String(Math.round(r.ordre.usdc * 1e6)) : String((await compte(r.ordre.token)).stock || '0');
      if (!(BigInt(montant) > 0n)) { note('hour ' + tick + ': ' + r.pourquoi + ' — nothing to ' + r.ordre.side); return; }
      const q = new URLSearchParams({ de, vers, montant, compte: st.s.address, mouche: '1' });
      let p = await fetch('/api/rails/plan?' + q, { cache: 'no-store' }).then((x) => x.json()), fini = false, reserve = false;
      for (let round = 0; round < 3; round++) {
        if (!p || !p.ok) { note(r.ordre.side.toUpperCase() + ' ' + sym + ': no order (' + String((p && p.etat) || '?') + ')'); return; }
        if (!p.resume || String(p.resume.paye) !== montant) throw new Error('the plan does not pay the amount asked');
        const bps = p.resume.fraisBps;
        if (!((typeof bps === 'string' || typeof bps === 'number') && String(bps) === '0')) { note(sym + ': this route states an interface fee; the agent\'s trades carry none: nothing signed'); return; }
        const refus = checkPlanCalls({ calls: p.aSigner, fly: st.s.address, pay: de, receive: vers, amount: montant, nowSec: Math.floor(Date.now() / 1000) });
        if (refus) throw new Error('the agent refused to sign: ' + refus.why);
        for (const c of p.aSigner) {
          if (!relire().running) { note('stopped before sending: nothing more goes out'); return; }
          if (!reserve) { Object.assign(st.s, reserveTrade(st.s, today)); if (r.ordre.side === 'buy') Object.assign(st.s, reserveVolume(st.s, maintenant, r.ordre.usdc)); sauver(); reserve = true; parti = true; }
          const e = await envoyer(c);
          note(r.ordre.side.toUpperCase() + ' ' + sym + ' · ' + String(c.nom || c.role || 'call').slice(0, 60) + ' mined · ', { tx: e.hash });
        }
        if (p.etat !== 'APPROBATIONS') { fini = true; break; }
        p = await fetch('/api/rails/plan?' + q, { cache: 'no-store' }).then((x) => x.json());
      }
      if (!fini) { note(sym + ': still asking for approvals after 3 rounds: no swap'); return; }
      relire(); if (!st.s.traded.includes(r.ordre.token)) st.s.traded.push(r.ordre.token); sauver();
      note({ b: r.ordre.side.toUpperCase() + ' ' + sym + ' done' }, ' — ' + r.pourquoi);
    });
    if (fait === 'locked') note('another tab is running this agent: this tab does nothing');
  } catch (err) {
    if (err && err.transient && !parti) note('skipped this hour: ' + String(err.message).slice(0, 140) + ' — nothing sent, it tries again');
    else { note({ b: 'error, the agent stops' }, ': ' + String((err && err.message) || err).slice(0, 200)); relire(); st.s.running = false; sauver(); }
  } finally { st.busy = false; rendre(); }
}

function demarrer() { if (!st.s || !st.s.owner) return; relire(); st.s.running = true; st.s.stopPerte = null; st.s.baseUsd = null; st.s.dernierTick = null; sauver(); note({ b: 'started' }, ': its brain decides each hour, within your limits'); rendre(); void heure(); }
function arreter() { if (!st.s) return; relire(); st.s.running = false; sauver(); note({ b: 'stopped' }); rendre(); }
async function retirer() {
  if (!st.s || !st.s.owner || st.withdrawing || st.funding) return;
  arreter();
  if (!confirm('Send everything in the agent wallet back to ' + st.s.owner + ' (the wallet that funded it)?')) return;
  st.withdrawing = true; rendre();
  try {
    for (let k = 0; k < 90 && st.busy; k++) await new Promise((o) => setTimeout(o, 2000));
    const word = (a) => a.slice(2).toLowerCase().padStart(64, '0'), T = selecteur('transfer(address,uint256)'), to = st.s.owner;
    for (const tok of st.s.traded.slice(0, 20)) {
      const a = await compte(tok);
      if (a.stock && BigInt(a.stock) > 0n) note('stock back: ', { tx: (await envoyer({ to: tok, data: T + word(to) + BigInt(a.stock).toString(16).padStart(64, '0'), value: '0x0' })).hash });
      await new Promise((o) => setTimeout(o, 2100));
    }
    const u = await compte();
    if (BigInt(u.usdc) > 0n) note(usd6(u.usdc) + ' USDC back: ', { tx: (await envoyer({ to: USDC_BASE, data: T + word(to) + BigInt(u.usdc).toString(16).padStart(64, '0'), value: '0x0' })).hash });
    const r = await envoyer({ to, data: '0x' }, { sweep: true });
    if (r) note('ETH back: ', { tx: r.hash });
    note({ b: 'withdrawn' }, '. A dust of ETH stays for the network fee of that last send.');
  } catch (err) { note({ b: 'withdraw stopped' }, ': ' + String((err && err.message) || err).slice(0, 200) + ' — press again to retry.'); }
  finally { st.withdrawing = false; rendre(); }
}
function montrerCle() {
  if (!st.s || !confirm('Show the agent wallet key? Anyone who sees it can take the money in it.')) return;
  say('state', 'Key (keep it secret, hidden again in 60 s): ' + st.s.key);
  setTimeout(() => { if ($('state').textContent.includes(st.s.key)) rendre(); }, 60000);
}

/* ── start ── */
(async () => {
  if (!ADDR_RE.test(BLOC)) { say('sousTitre', 'Open this page from a block\'s control panel (Autonomy): no block was given.'); rendre(); return; }
  try { const { POOLS_ACTIONS_AERODROME } = await import('./pools-actions-aerodrome.js'); st.stocks = new Set([...POOLS_ACTIONS_AERODROME.keys()].map((x) => String(x).toLowerCase())); } catch (_) { st.stocks = new Set(); }
  try { const l = await marche(); for (const x of l) st.syms[x.adr] = x.sym; const moi = l.find((x) => x.adr === BLOC); say('titre', (moi && moi.sym ? moi.sym : displayShort(BLOC)) + ' · agent'); } catch (_) { say('titre', displayShort(BLOC) + ' · agent'); }
  st.s = charger();
  if (st.s && st.s.consentAt) $('risk').checked = true;
  if (st.s && st.s.running) note('page reopened: ', { b: 'still trading alone' }, '. Stop halts it.');
  $('connect').onclick = connecter; $('create').onclick = creer; $('fund').onclick = financer;
  $('start').onclick = demarrer; $('stop').onclick = arreter; $('withdraw').onclick = retirer; $('export').onclick = montrerCle;
  rendre();
  setInterval(() => { void heure(); }, TICK_MS);
  void heure();
})();
