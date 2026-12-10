/* spore-page.js -- 2026-11-29. spore.html: hatch a Spore, your living Spores, the colony. Every number shown is READ (the factory's PRICE
 *   and FEE, the keeper's last reading of each body, the R7 allowlist for the stock names); nothing is typed in. The page signs nothing:
 *   the visitor's wallet signs hatch (after an exact USDC approve), and the emergency brake (withdrawAll, reclaim).
 *   While the server names no Spore factory (/api/spores answers 404), the page explains and offers nothing to sign. */
import { SP_SEL, spData, spRead, TEMPERAMENTS, BET_MIN_VALUE } from './spore.js';
import { AGENT_VAULT_FACTORY } from './agent-vault-deploiement.js';
import { POOLS_ACTIONS_AERODROME } from './pools-actions-aerodrome.js';
import { displayShort } from './frais-creation.js'; /* a wallet is shortened through displayShort: a fee address shows its name (guard: test-no-fee-address-shown) */
/* 2026-11-30 (2nd pass): the look of a Spore (its face from its DNA, its DNA strip), its progress bar and the family tree */
/* 2026-12-01 (Phil, 3rd pass): its stocks as tiles, the live hatch steps, a "Next" line that does the next thing */
/* 2026-12-01 (Phil): its DNA strip is a turning double helix; a STOPPED Spore of this wallet has one action, Revive (reviveOffer / reviveFlow) */
import { cubeSvg, paintCube, lookOf, helix, progress, progressBar, tilesBox, hatchSteps, familyTree, reviveOffer, reviveFlow, REVIVE_LINE, TOUR_SPORE, KEY_TOUR_SPORE } from './spore-look.js';
/* 2026-12-01 (Phil: "the v1.5 Spores must follow v1.6"): Upgrade, a v1.5 Spore of this wallet moves to the v1.6 factory with its DNA; only
 *   when the page knows a v1.6 factory (window.SPORE_V16, or v16Factory in /api/spores): otherwise it is never shown */
import { v16FactoryOf, upgradeOffer, upgradeWait, upgradeBets, upgradeFlow, UPGRADE_LINE } from './spore-look.js';
/* 2026-12-01 (Phil: "see the family tree, whether they interact, and the transactions between them live"): the "Your family" panel */
import { familyGraph, kinLayout, familyFeed, marks, kinPanel, kinFeed } from './spore-family.js';
/* v1.8 (Phil: "a child grows up"): its stage and its bar toward adult; the cards of a wallet include its Spores' children */
import { growth, familyCards } from './spore-family.js';
import { selecteur } from './keccak.js';
import { SPORE_TOOLS } from './spore-tools.js'; /* v1.10: the x402 tools a Spore's purse may list */
import { nameHeirs, planStart, startSpore, planPause, planBrake, planChildBack, planTopUp, planRevive, sendPlan, START_POT, START_BETS, START_SOLO, REVIVE_DEFAULT } from './spore-setup.js';
import { enUnOuEtapes } from './lot-wallet.js'; /* an approve + its action in one signature when the wallet batches */
import { planUpgrade, oldIndexOf, upgradeDefault, readUpgradeSales, UPGRADE_MIN, childMoveOf } from './spore-setup.js';
import { upgradeStepByStep, upgradeStore, pendingUpgrade, upgradeStepsLeft, UPGRADE_KEY } from './spore-setup.js';
/* 01/12 (EOA wallets): the step-by-step Upgrade keeps where it stopped in localStorage (every access try/catch: a blocked storage only
 *   loses the resume, the stocks then stay in the wallet unsold) */
const UPGRADE_STORE = upgradeStore();
import * as SETUP from './spore-setup.js'; /* reviveMin(n): the least amount planRevive accepts for n stock vaults */
import { moodOf } from './spore-mood.js';
import { atlasBox } from './spore-atlas-view.js';
import { paintFamilyGas } from './family-gas-panel.js';
import { tourDePage } from './guide-tour.js'; /* the app's own tour (same look, same keys): shown once on a first visit, replayed by its button */

const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
const $ = (s) => document.querySelector(s);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = String(text); if (cls) e.className = cls; return e; };
const low = (x) => String(x == null ? '' : x).toLowerCase();
const ADR = /^0x[0-9a-f]{40}$/;
const word = (hex, i = 0) => { const m = low(hex).replace(/^0x/, '').slice(64 * i, 64 * (i + 1)); return m.length === 64 ? BigInt('0x' + m) : null; };
const usd = (raw) => (Number(BigInt(raw)) / 1e6).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** a rule line: a bold lead and its text, built as nodes (never innerHTML) */
const rule = (sel, lead, text) => { const b = document.createElement('b'); b.textContent = lead; $(sel).replaceChildren(b, ' ' + text); };
const short = (a) => displayShort(a);
/* 2026-12-01 (Phil: "the Done message is a small line at the bottom nobody sees"): what the page answers is a TOAST pinned at the top
 *   of the window (busy: a spinner, stays until the next word; ok: green, leaves after 9 s; ko: red, stays until closed), and the same
 *   sentence is left ON THE CARD, beside what was pressed (notices, kept across the refresh for a while). #say keeps only passive hints. */
let toastTimer = null;
function toast(t, kind = 'busy') {
  const o = $('#toast'); clearTimeout(toastTimer);
  if (!t) { o.hidden = true; return; }
  o.className = 'toast ' + kind; $('#toastTxt').textContent = t; o.hidden = false;
  if (kind === 'ok') toastTimer = setTimeout(() => { o.hidden = true; }, 9000);
}
$('#toastClose').onclick = () => toast('');
let hush = false; /* while a hatch is signed, its live status says each step: no busy toast over it */
const say = (t, warn) => { if (hush && !warn) return; toast(t, warn ? 'ko' : 'busy'); };
const sayOk = (t) => toast(t, 'ok');
const hint = (t) => { $('#say').textContent = t; };
const humanErr = (e) => ((e && (e.code === 4001 || /user (rejected|denied)|rejected the request/i.test(String(e.message)))) ? 'You declined in your wallet: nothing was sent.' : String((e && e.message) || e).slice(0, 220));
/* what was last answered about a Spore, shown on its card where the button was (at = start | play | brake) */
const notices = new Map();
let stamp = 0; /* bumped when a notice changes: the cards are repainted only when something they show changed */
function notice(sp, text, kind, at) {
  if (!sp) return;
  const a = low(sp.address), n = { text, kind, at, until: Date.now() + (kind === 'ok' ? 45000 : 90000) };
  notices.set(a, n); stamp++;
  setTimeout(() => { if (notices.get(a) === n) { notices.delete(a); stamp++; if (!busy) load(); } }, n.until - Date.now() + 50);
}
function noticeAt(sp, at) {
  const n = notices.get(low(sp.address));
  if (!n || n.at !== at || n.until < Date.now()) return null;
  const p = el('p', n.text, 'notice ' + n.kind); p.setAttribute('role', n.kind === 'ko' ? 'alert' : 'status');
  return p;
}
const done = (sp, text, at) => { toast(text, 'ok'); notice(sp, text, 'ok', at); };
const failed = (sp, e, at) => { const m = humanErr(e); toast(m, 'ko'); notice(sp, m, 'ko', at); return m; };
/* a wallet action started from a button: the button waits, a live line under it says each step (the same words as the toast), the
 *   cards are not repainted meanwhile (busy), then the answer stays on the card. fn(tell) returns the sentence of success. */
let busy = 0;
const braking = new Set(); /* Spores whose brake is running now (one at a time each, across repaints) */
/* 2026-12-09: a one-signature setting button (Set bets, Set solo, Set price questions): a second press while the first is in the wallet
 *   does nothing; the cards repaint once the button is free again (a load() inside a busy action would not repaint) */
function oneAtATime(btn, fn) {
  return async () => {
    if (btn.disabled) return;
    btn.disabled = true; busy++;
    try { await fn(); } catch (e) { say((e && e.code === 4001) ? 'You declined in your wallet: nothing was sent.' : String(e.message || e).slice(0, 200), true); }
    finally { btn.disabled = false; busy--; }
    await load();
  };
}
async function act(btn, sp, at, fn) {
  const line = el('p', null, 'inline'); line.setAttribute('role', 'status');
  const txt = el('span', 'Confirm in your wallet…'); line.append(el('span', null, 'spin'), txt);
  (btn.closest('.row') || btn).after(line);
  btn.disabled = true; busy++;
  let ok = null, err = null;
  try { ok = await fn((t) => { say(t); txt.textContent = t; }); } catch (e) { err = e; }
  busy--;
  if (err) { const m = failed(sp, err, at); line.className = 'notice ko'; line.textContent = m; btn.disabled = false; return false; }
  done(sp, ok, at); await load(true);
  return true;
}
const eth = (m, p) => window.ethereum.request({ method: m, params: p });
const call = (to, data) => eth('eth_call', [{ to, data }, 'latest']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let FACTORY = null, owner = null, PRICE = null, FEE = null, data = null;
/* v1.4 (Phil 29/11): any deposit in [MIN_DEPOSIT, MAX_DEPOSIT], FEE_BPS of it buys TBLOCK for the holders' vault; V14 = this factory is v1.4
 *   (read once: a v1.2 factory has no MIN_DEPOSIT(), the read reverts and the page keeps the fixed price) */
let V14 = null, MIN = null, MAX = null, FEEBPS = null;
/* solo bets (SPEC-spore-solo-20261130): V15 = this factory makes solo desks (deskOf() answers; an older factory reverts) */
let V15 = null;
/* 2026-11-30 (Phil: no menus, "we have to choose"): price questions are no longer offered, so their rule is never shown either */
const NO_PRICE_QUESTIONS = true;
const soloOn = (sp) => !!(sp.solo && BigInt(sp.solo.perDay || 0) > 0n);
const amountRaw = () => { const v = String($('#amount').value || '').trim(); if (!/^\d+(\.\d{1,6})?$/.test(v)) return null; const [i, f = ''] = v.split('.'); return BigInt(i) * 1000000n + BigInt((f + '000000').slice(0, 6)); };
const names = new Map(); /* R7 allowlist index -> symbol (read once) */

async function receipt(h) { for (let i = 0; i < 150; i++) { const r = await eth('eth_getTransactionReceipt', [h]).catch(() => null); if (r) return r; await sleep(2000); } return null; }
/** is this wallet a person behind this Spore's purse: its owner, or for a child the person its purse itself counts (rootsOf); unread = no */
async function isPersonOf(sp) {
  if ((sp.owners || []).map(low).includes(owner)) return true;
  try { const h = low(await pubCall(low(sp.purse.address), selecteur('rootsOf(address)') + low(sp.address).slice(2).padStart(64, '0'))).slice(2), n = Number(BigInt('0x' + h.slice(64, 128)));
    for (let i = 0; i < n && i < 8; i++) if ('0x' + h.slice(128 + 64 * i + 24, 192 + 64 * i) === low(owner)) return true; } catch (_) { /* not read */ }
  return false;
}
async function send(to, d, label, onSent = null) {
  say(label + ': confirm in your wallet…');
  await eth('eth_call', [{ from: owner, to, data: d }, 'latest']); /* refused by the chain = never signed */
  const h = await eth('eth_sendTransaction', [{ from: owner, to, data: d, value: '0x0' }]);
  say(label + ': sent, waiting for the chain…'); if (onSent) onSent();
  const r = await receipt(h);
  if (!r || r.status !== '0x1') throw new Error(label + (r ? ' failed on chain' : ': no receipt yet (it may still go through)'));
  return r;
}
async function onBase() {
  const id = await eth('eth_chainId', []).catch(() => null);
  if (id && BigInt(id) === 8453n) return true;
  try { await eth('wallet_switchEthereumChain', [{ chainId: '0x2105' }]); }
  catch (e) { if (e && (e.code === 4902 || /unrecognized|not added|unknown chain/i.test(String(e.message)))) { try { await eth('wallet_addEthereumChain', [{ chainId: '0x2105', chainName: 'Base', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['https://mainnet.base.org'], blockExplorerUrls: ['https://basescan.org'] }]); } catch (_) { /* refused */ } } }
  const id2 = await eth('eth_chainId', []).catch(() => null);
  return !!id2 && BigInt(id2) === 8453n;
}

/* the AgentVault factory THIS Spore factory grows its vaults with (SporeFactory.R7(), read once): the names follow the factory in use */
let R7 = null;
async function r7Of() { if (!R7) { try { R7 = '0x' + String(await call(FACTORY, SP_SEL.R7)).slice(26); } catch (_) { R7 = AGENT_VAULT_FACTORY; } } return R7; }
/* 2026-11-29 (the page said "out of the 8 offered" while the R7 in use lists 11): the number of stocks offered is READ from the R7 of
 *   this factory (pairCount()), through the wallet or, without one, the public Base node (CORS open, read-only). Not read = no number. */
const pubCall = async (to, d) => { if (window.ethereum) return call(to, d);
  const r = await fetch('https://mainnet.base.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data: d }, 'latest'] }) }).then((x) => x.json());
  if (!r || r.error || typeof r.result !== 'string') throw new Error('not read'); return r.result; };
/* 2026-12-01 (Upgrade sells its stocks): the quotes need eth_call's stateOverride (the newer Aerodrome factory's quoter, patched), which
 *   wallets do not pass on: every read of readUpgradeSales goes to the public Base node (CORS open, read-only), never through the wallet */
/* 2026-12-02: a busy node (429, no answer) is asked again on the other one; a real answer of the chain (a revert) is never asked again */
const NODES = ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'];
const pubRpc = async (method, params) => {
  let last = null;
  for (let k = 0; k < 6; k++) {
    if (k) await sleep(400 * k);
    try {
      const x = await fetch(NODES[k % 2], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
      if (x.status === 429) { last = new Error('the node is busy'); continue; }
      const a = await x.json();
      if (a && !a.error) return a.result;
      last = new Error((a && a.error && a.error.message) || 'not read');
      if (/revert/i.test(last.message)) throw Object.assign(last, { chain: true });
    } catch (e) { if (e.chain) throw e; last = e; }
  }
  throw last;
};
/** 2026-12-09: these calls simulated as ONE sequence (eth_simulateV1, public node, probed 09/12 on both): true only when every step
 *  is accepted; a refusal, a node that does not answer or a short answer = false (the page then keeps its steps) */
async function sequenceAcceptee(calls) {
  try {
    const sim = await pubRpc('eth_simulateV1', [{ blockStateCalls: [{ calls: calls.map((c) => ({ from: owner, ...c })) }], validation: false }, 'latest']);
    const res = (sim && sim[0] && sim[0].calls) || [];
    return res.length === calls.length && res.every((c) => c.status === '0x1');
  } catch (_) { return false; }
}
let pairsShown = false;
async function paintPairCount() {
  if (pairsShown || !FACTORY) return;
  try { const r7 = '0x' + String(await pubCall(FACTORY, SP_SEL.R7)).slice(26); const n = word(await pubCall(r7, SP_SEL.pairCount));
    if (n !== null && n > 0n && n < 1000n) { $('#pairCount').textContent = String(n); pairsShown = true; } } catch (_) { /* stays "stocks offered" */ }
}
/** the symbol of R7 allowlist entry i (pairAt(i) word 0 = the stock), read once */
/** 2026-12-01: the server says "its stock 2"; the page knows the names: "GOOGLc" */
async function namedSays(last, sp) {
  const s = String(last.says || ''), i = last.i, picks = (sp && sp.picks) || [];
  if (!Number.isInteger(i) || picks[i] == null) return s;
  return s.replace('its stock ' + (i + 1), await nameOf(picks[i]));
}
async function nameOf(i) {
  if (names.has(i)) return names.get(i);
  let n = 'stock #' + i;
  try { const r = await call(await r7Of(), spData.pairAt(i)); const st = '0x' + word(r, 0).toString(16).padStart(40, '0'); const p = POOLS_ACTIONS_AERODROME.get(st); if (p) n = p.symbole; } catch (_) { /* keeps the index */ }
  names.set(i, n); return n;
}

/* 2026-11-30 (Phil: the cubes did not match, eyes off the front face): ONE cube drawing for the whole page, the hero and every card.
 *   viewBox 0 0 100 100: front face 70 x 70 at (4,26), top and right side receding by 22; the two eyes are centred on the front face
 *   (its centre is x = 39: eyes at 39 -/+ 12, y = 50); the "?" sits under the eyes, inside the front face (CSS shows it on .egg only);
 *   .crack = the crack of light and .fl = the white-out, both shown while .hatching. Colours come from spore.html (.spore variables).
 *   2026-11-30 (2nd pass): the drawing lives in spore-look.js (cubeSvg(look)); a revealed Spore wears the face its DNA draws (lookOf()),
 *   a child the looks of its parents; an egg (not revealed) keeps the plain face and its "?". */
export { cubeSvg };
/** every Spore read, by lower-case address: where a child's parents are found (its owners) */
const byAddress = () => new Map(((data && data.spores) || []).map((s) => [low(s.address), s]));
/* v1.8 (Phil: "a child grows up"): a baby child is drawn smaller, a young one a little smaller; adult (and every hatched Spore): full size */
const stageOf = (sp) => growth(sp, (data && data.spores) || []);
function face(sp, by = null) {
  const g = sp && sp.revealed ? stageOf(sp) : null, small = g && g.child && (g.stage === 'baby' || g.stage === 'young') ? ' ' + g.stage : '';
  const f = el('div', null, 'spore ' + (!sp || !sp.revealed ? 'egg' : (TEMPERAMENTS[sp.temperament] || 'balanced')) + small + (sp && stopped(sp) ? ' stopped' : sp && sp.asleep ? ' asleep' : ''));
  f.setAttribute('aria-hidden', 'true');
  return paintCube(f, sp && sp.revealed ? lookOf(sp, by) : null);
}
paintCube($('#heroSpore')); /* the big one of the hatch card: the same drawing, as an egg */
/* a folded explanation (Phil 30/11: too much text): the words stay, behind a summary. The 30 s refresh rebuilds the cards, so what the
 *   owner opened is remembered by key and reopened */
const openFolds = new Set();
function fold(key, title, ...kids) {
  const d = el('details', null, 'fold'); d.open = openFolds.has(key);
  d.append(el('summary', title), ...kids);
  d.addEventListener('toggle', () => { if (d.open) openFolds.add(key); else openFolds.delete(key); });
  return d;
}
function value(sp) {
  let v = BigInt(sp.cash || 0) + BigInt(sp.engaged || 0);   /* engaged: in bets still open */
  for (const x of sp.vaults || []) v += BigInt(x.priced ? x.value : x.usdc || 0);
  return v;
}
/* 2026-12-01: an emptied Spore (braked: nothing left in it or its vaults) shows STOPPED, not "alive, asleep", and its "same basket only
 *   held" line is not drawn: −100 % would read as a loss when the money went back to its owners */
/* 2026-12-03: one number for one Spore on every page (its account counts its purse too); value() stays what its growth and its brake count */
/* v1.11: what its purse lent is still its own (unread = not counted) */
const worth = (sp) => value(sp) + BigInt((sp.purse && sp.purse.balance) || 0) + BigInt((sp.purse && sp.purse.lent) || 0);
function stopped(sp) { return !!sp && !!sp.revealed && BigInt(sp.principal || 0) === 0n && value(sp) === 0n; }
const reviveAmt = new Map(); /* the amount typed in a Revive field, by Spore (the cards are rebuilt by each refresh) */
const upgradeAmt = new Map(); /* the same for an Upgrade field */

/* 2026-11-30 (2nd pass, Phil: too much text, and "what do I do next?"): a card reads top to bottom as: who it is (its face, its value),
 *   WHERE IT STANDS (the progress bar and the one next thing to do), then its controls, one short line each. Every explanation and every
 *   risk sentence is kept, folded under its own summary. */
/* 2026-12-03: its purse pays its network fees and tools; its owner can say no, and yes again (read on chain; unread: not offered); on its own card and on a child's */
async function purseSwitch(sp) {
  if (owner && window.ethereum && data && (((data.gasDesk === true || sp.paysGas === true) && low(sp.factory || '') === low(data.v19Factory || '')) || (!!data.v110Factory && low(sp.factory || '') === low(data.v110Factory)) || (!!data.v111Factory && low(sp.factory || '') === low(data.v111Factory))) && sp.purse && sp.purse.address && (await isPersonOf(sp))) {
    /* the desk may be allowed by the tools list (toolsOn) or by its owner alone (payee): off means both */
    const desk = low(data.gasDeskAddress || ''), purse = low(sp.purse.address), w1 = (n) => BigInt(n).toString(16).padStart(64, '0');
    let on = null, tools = null, listed = null; try { tools = word(await pubCall(purse, selecteur('toolsOn()'))); listed = desk ? word(await pubCall(purse, selecteur('payee(address)') + desk.slice(2).padStart(64, '0'))) : 0n; if (tools !== null && listed !== null) on = tools === 1n || listed === 1n ? 1n : 0n; } catch (_) { on = null; }
    if (on !== null) {
      const b = el('button', on === 1n ? 'Switch its purse payments off' : 'Switch its purse payments on'); b.type = 'button';
      b.onclick = async () => { b.disabled = true; busy++; try { if (on === 1n && listed === 1n) await send(purse, selecteur('setPayee(address,bool)') + desk.slice(2).padStart(64, '0') + w1(0), 'Network fees off'); if (on !== 1n || tools === 1n) await send(purse, selecteur('setToolsOn(bool)') + w1(on === 1n ? 0 : 1), on === 1n ? 'Purse payments off' : 'Purse payments on'); } catch (e) { say(humanErr(e), true); } finally { busy--; load(true); } };
      return [el('p', on === 1n ? 'Its purse pays its network fees and its paid tools.' : 'Its purse pays no network fees and no listed tool.', 'note'), b];
    }
  }
  return [];
}
/* 2026-12-03: its mood, from what it really did (spore-mood.js); no story read yet = no line */
let story = null;
async function loadStory() { try { const s = await fetch('/api/spores/story', { cache: 'no-store' }).then((r) => r.json()); if (s && s.ok && s.ready) story = s; } catch (_) { /* the last one stays */ } }
function moodLine(sp) {
  const m = story ? moodOf(sp, { ...story, spores: (data && data.spores) || [] }) : null; if (!m) return null;
  const p = el('p', null, 'mood'); p.dataset.mood = m.id; p.append(el('b', m.word), document.createTextNode(' ' + m.why)); return p;
}
async function card(sp, kids, by) {
  const c = el('div', null, 'card'), me = low(sp.address), off = stopped(sp);
  c.dataset.card = me; if (live.on && live.addr === me) c.classList.add('fresh'); /* the one just hatched: lit */
  const top = el('div', null, 'top'); top.append(face(sp, by));
  const t = el('div'); t.append(el('b', 'Spore ' + short(sp.address)));
  const p = el('div'); if (sp.revealed) p.append(el('span', TEMPERAMENTS[sp.temperament] || '?', 'pill'));
  /* 01/12 (Phil's moved Spore 2 still offered Revive and Upgrade): a Spore moved to the new factory shows where it lives now, no action */
  if (sp.movedTo) {
    p.append(el('span', 'Upgraded', 'pill')); t.append(p); top.append(t); c.append(top);
    c.append(el('p', 'It lives on as Spore ' + short(sp.movedTo) + ', same DNA, on the new factory. Nothing left here.', 'note'));
    return c;
  }
  p.append(el('span', stopped(sp) ? 'Stopped · empty' : '$' + usd(worth(sp)) + ' now', 'pill'));
  /* v1.8: a child says its stage (baby / young / adult) and, until adult, how far it is from 15 USDC */
  const gr = sp.revealed ? stageOf(sp) : null;
  if (gr && gr.child) p.append(el('span', gr.stage, 'pill stage ' + gr.stage));
  t.append(p); top.append(t); c.append(top);
  { const m = stopped(sp) ? null : moodLine(sp); if (m) c.append(m); }
  /* v1.8: a child's owners are its two parent Spores: the wallet cannot sign for it (no Start, Revive, Upgrade or brake on its card); it
   *   is shown because it is the family's */
  const ownsIt = (sp.owners || []).map(low).includes(owner);
  if (gr && gr.line) {
    const box = el('div', null, 'grow'); const bar = el('div', null, 'growBar'); const fill = el('i'); fill.style.width = gr.pct + '%'; bar.append(fill);
    bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100'); bar.setAttribute('aria-valuenow', String(gr.pct)); bar.setAttribute('aria-label', gr.line);
    /* 01/12 (Phil: "we do not see the child's progress"): the whole path, the step it is on marked; same rules as spore.js lifeStage() */
    const path = el('ol', null, 'growPath'); path.setAttribute('aria-label', 'How it grows up');
    for (const [k, name, what] of [
      ['baby', 'Baby', 'Its first 3 days, or until one of its stocks trades: it gathers its money into the stocks it can trade. Its parents feed it a little every day.'],
      ['young', 'Young', 'It trades, and spreads to its whole basket as it grows. Its parents still feed it.'],
      ['adult', 'Adult', 'At 15 USDC, or 30 days old and worth what was put in: it can have children and help its family.']]) {
      const li = el('li', null, k === gr.stage ? 'now' : ''); li.append(el('b', name + (k === gr.stage ? ' · now' : '')), el('span', what)); path.append(li);
    }
    box.append(el('p', gr.line, 'growLine'), bar, path);
    c.append(box);
  }
  if (!ownsIt) {
    /* 2026-12-02: its owners are its parents' OLD bodies once they are upgraded: they feed it no more, and its money comes back through them */
    const oldMine = (sp.owners || []).map((a) => by.get(low(a))).filter((q) => q && q.movedTo && (q.owners || []).map(low).includes(owner));
    /* v1.8: both parents are on the newest factory: the child can join them there, same DNA, same parents, same shares */
    const follow = data && data.childUpgrade && data.v16Factory ? childMoveOf(sp, [...by.values()], owner, data.v16Factory) : null;
    const kidWait = follow && window.ethereum ? upgradeWait(sp) : null;
    if (kidWait) c.append(el('p', kidWait, 'note'));
    if (follow && window.ethereum && !kidWait) {
      const pend = pendingUpgrade(UPGRADE_STORE, sp, owner), b = el('button', 'Upgrade', 'prim'); b.type = 'button'; b.dataset.act = 'childup';
      /* 2026-12-04 (Phil declined the last signature, live: its 2.57 USDC was back in his wallet, the step record was gone, and the card said
       *   "it can no longer be upgraded"): an emptied child whose parents moved can still finish, with USDC from the wallet (the amount it was
       *   worth, prefilled from its account, at most what the wallet holds: read again before the move) */
      const finish = off && !pend;
      c.append(el('p', finish ? 'Its upgrade stopped before the last step: what it held came back to your wallet. Press Finish the upgrade: it joins its parents with this USDC from your wallet, same DNA.'
        : pend ? 'Its upgrade stopped halfway: press Upgrade to go on, with only what it returned.'
        : 'Same DNA, same parents. It stops, sells its stocks for USDC (2 % slippage at most) and joins them on the new factory. You pay only gas, one signature per step.', 'note'));
      let famt = null;
      if (finish) {
        const l = sp.ledger || {}, was = Math.max(0, Number(BigInt(l.putIn || 0) + BigInt(l.giftsIn || 0) + BigInt(l.result || 0)) / 1e6);
        famt = el('input'); famt.type = 'number'; famt.min = String(Number(UPGRADE_MIN) / 1e6); famt.step = 'any'; famt.inputMode = 'decimal';
        famt.setAttribute('aria-label', 'USDC from your wallet to finish its upgrade, at least ' + Number(UPGRADE_MIN) / 1e6);
        famt.value = upgradeAmt.get(me) || (was > 0 ? was.toFixed(2) : ''); famt.oninput = () => upgradeAmt.set(me, famt.value);
        b.textContent = 'Finish the upgrade';
        /* emptied: its account reads 0, so the amount is what came back to the wallet; the USDC the wallet holds is shown (read once) */
        /* 2026-12-10: spRead.balanceOf — the write-encoder object has no balance reader (88bd5dd2 called one) and threw here while the card was built */
        if (!famt.value && owner) pubRpc('eth_call', [{ to: USDC, data: spRead.balanceOf(owner) }, 'latest']).then((h) => {
          const w = Number(BigInt(String(h).slice(0, 66))) / 1e6; if (!famt.value && w >= Number(UPGRADE_MIN) / 1e6) { famt.value = (Math.floor(w * 100) / 100).toFixed(2); upgradeAmt.set(me, famt.value); }
        }).catch(() => {});
      }
      { const rw = el('div', null, 'row'); if (famt) rw.append(famt); rw.append(b); c.append(rw); }
      b.onclick = () => act(b, sp, 'childup', async (tell) => {
        if (!(await onBase())) throw new Error('Switch your wallet to Base first: nothing was sent.');
        let resume = null;
        if (famt) {
          const v = Number(String(famt.value).replace(',', '.'));
          if (!(v * 1e6 >= Number(UPGRADE_MIN))) throw new Error('Type at least ' + Number(UPGRADE_MIN) / 1e6 + ' USDC: nothing was sent.');
          /* the last step only: approve, then migrateChild with that amount (the flow caps it at what the wallet holds) */
          resume = { v: 1, spore: me, owner, step: 'move', tokens: [], deltas: { usdc: String(BigInt(Math.round(v * 1e6))), stocks: {} }, done: {} };
          UPGRADE_STORE.set(UPGRADE_KEY(me), resume);
        }
        const readSales = (o) => readUpgradeSales({ ...o, rpc: pubRpc });
        const r = await upgradeStepByStep({ eth, read: pubRpc, owner, sp, v16Factory: data.v16Factory, index: 0n, readSales, child: follow, store: UPGRADE_STORE, resume, say: tell });
        movedHere.add(me);
        await nameHeirs({ eth, read: pubRpc, owner, factory: data.v16Factory, bodies: [me, follow.oldA, follow.oldB], say: tell });
        return 'Your child Spore joined its parents with ' + usd(r.amount) + ' USDC, same DNA.';
      });
      const nc = noticeAt(sp, 'childup'); if (nc) c.append(nc);
    }
    if (!oldMine.length) c.append(el('p', 'Its owners are its two parent Spores: it lives on its own and with what they give it. Nothing here for you to sign.', 'note'));
    else if (data && data.childUpgrade && !follow && low(sp.factory || '') !== low(data.v16Factory || '')) {
      c.append(el('p', 'To upgrade it too, upgrade its two parents first: its Upgrade button then appears here. Until then it goes on trading alone.', 'note'));
    }
    if (oldMine.length) {
      if (!(data && data.childUpgrade)) c.append(el('p', 'Its parents were upgraded: it stays on the earlier factory and goes on trading alone, with no more help from them. You can take its money back at any time.', 'note'));
      if (!off && window.ethereum) {
        const b = el('button', 'Bring its money back'); b.type = 'button'; b.dataset.act = 'childback';
        const rw = el('div', null, 'row'); rw.append(b); c.append(rw);
        b.onclick = () => act(b, sp, 'childback', async (tell) => {
          /* 2026-12-09: the same calls (planChildBack) as ONE all-or-nothing batch when the wallet takes one, only once simulated together
           *   and accepted (fork rehearsal 09/12); the simulation is read BEFORE the question, so the count it says is the real one */
          const pl = planChildBack(sp, oldMine), lot = pl.ok && await sequenceAcceptee(pl.calls);
          if (!confirm('Stop this child and send your share of what it holds (USDC and each stock) to your wallet? ' + (lot ? 'One signature, if your wallet can sign them together (else ' + (2 * oldMine.length) + ').' : (2 * oldMine.length) + ' signatures.'))) throw new Error('Cancelled: nothing was sent.');
          tell('It stops and sends everything to its parents\' old bodies. Confirm in your wallet…');
          /* each parent reclaims, then pays out: a body hands out only the stocks it learned on its own reclaim (fork rehearsal 02/12) */
          const etapes = async () => { for (const q of oldMine) { await send(q.address, spData.reclaim(sp.address), 'Reclaim child ' + short(sp.address)); await send(q.address, spData.withdrawAll(), 'From ' + short(q.address) + ' to your wallet'); } };
          const s = lot ? await enUnOuEtapes({ eth, owner, calls: pl.calls, say: (t) => tell(t), etapes }) : { batched: false, ...((await etapes()) || {}) };
          if (s.batched && s.confirmed !== true) return 'Sent in one signature. The chain has not confirmed it yet: check your wallet before pressing again.';
          return 'Its money is back in your wallet' + (oldMine.length < (sp.owners || []).length ? ' (the other parent kept its own share).' : '.');
        });
      }
      const nb = noticeAt(sp, 'childback'); if (nb) c.append(nb);
    }
    if (sp.revealed) { const nm = await Promise.all((sp.picks || []).map((i) => nameOf(i))); const tiles = tilesBox(sp, nm, { stopped: off, growing: !!(gr && gr.line) }); if (tiles) c.append(tiles); }
    if (sp.ledger) c.append(accountLine(sp.ledger));
    const strip0 = helix(sp, { by, name: (q) => short(q.address) }); if (strip0) c.append(strip0, ...[atlasBox(sp, by)].filter(Boolean));
    c.append(...await purseSwitch(sp));
    const a0 = el('a', 'Basescan ↗'); a0.href = 'https://basescan.org/address/' + sp.address; a0.target = '_blank'; a0.rel = 'noopener';
    const pa0 = el('p', null, 'note'); pa0.append(a0); c.append(pa0);
    return c;
  }
  /* where it stands: Hatched -> DNA read -> Stock vaults k of n -> Bets on -> Bet pot filled -> Playing (the bet steps on a v1.4 factory only) */
  /* 2026-12-01: a stopped Spore of this wallet can be revived: its "Next" line says so and presses Revive */
  const canRevive = !!window.ethereum && reviveOffer(sp, { owner, stopped: off }).show;
  const prog = progressBar(sp, { bets: !!V14, stopped: off, revive: canRevive, open: openFolds.has(me + ':wait') }); c.append(prog);
  /* the hook of the one-signature "Start it" button (filled by its own module; empty = takes no room) */
  const slot = el('div', null, 'setupSlot'); slot.dataset.spore = me; c.append(slot);
  /* 2026-11-30 (Phil: "everything pre-set so I only have to sign"): one signature sets the recommended caps and fills the pot (spore-setup.js) */
  if (canRevive) {
    /* Revive (spore-setup.js planRevive(): approve + topUp + wake + feed each vault + one child allowed), one signature. Start comes
     *   after: it is not offered on a stopped card. The default and the least amount are those of spore-setup.js (REVIVE_DEFAULT,
     *   reviveMin(its number of stock vaults)); the amount typed is kept across the refreshes of the cards. */
    const least = Math.ceil(Number(typeof SETUP.reviveMin === 'function' ? SETUP.reviveMin((sp.vaults || []).length) : 1000000n) / 1e4) / 100;
    const amt = el('input'); amt.type = 'number'; amt.min = String(least); amt.step = 'any'; amt.inputMode = 'decimal'; amt.setAttribute('aria-label', 'USDC to revive it with, at least ' + least);
    amt.value = reviveAmt.get(me) || String(Number(REVIVE_DEFAULT) / 1e6); amt.oninput = () => reviveAmt.set(me, amt.value);
    const b = el('button', 'Revive', 'prim'); b.type = 'button'; b.dataset.act = 'revive';
    const lab = el('label', null, 'reviveAmt'); lab.append(amt, el('span', 'USDC · ' + least.toFixed(2) + ' or more'));
    const r = el('div', null, 'row'); r.append(lab, b);
    slot.append(el('p', REVIVE_LINE, 'note'), r);
    b.onclick = () => act(b, sp, 'start', async (tell) => {
      const res = await reviveFlow({ eth, owner, sp, text: amt.value, onBase, planRevive, sendPlan, say: tell });
      reviveAmt.delete(me);
      return res.batched ? 'Sent: ' + usd(res.amount) + ' USDC to revive your Spore. It shows here once Base confirms.'
        : 'Your Spore is back to life with ' + usd(res.amount) + ' USDC. It buys its stocks again by itself.';
    });
  } else if (owner && V14 && window.ethereum && !off) {
    /* 01/12: a v1.6 Spore's purse (made by the keeper on its own): its one consent for its x402 tools rides in Start */
    let purse = null, payeeListed = true, purseBudget = null;
    if (data && data.v16Factory && low(sp.factory || '') === low(data.v16Factory)) {
      try { const pu = '0x' + String(await pubCall(sp.address, SETUP.SEL_PURSE)).slice(-40);
        if (!/^0x0{40}$/.test(pu)) { purse = pu; payeeListed = BigInt(String(await pubCall(pu, SETUP.SEL_PAYEE + SETUP.NEWS_SERVICE.payTo.slice(2).padStart(64, '0'))) || '0x0') === 1n;
          purseBudget = BigInt(String(await pubCall(pu, SETUP.SEL_PER_DAY)) || '0x0'); } } catch (_) { purse = null; }
    }
    /* v1.10: every tool of spore-tools.js its purse does not list yet (read on chain; unread: not offered) */
    let payeesMissing = [];
    if (purse) {
      for (const tl of SPORE_TOOLS) {
        try { if (BigInt(String(await pubCall(purse, SETUP.SEL_PAYEE + tl.payTo.slice(2).padStart(64, '0'))) || '0x0') !== 1n) payeesMissing.push(tl.payTo); } catch (_) { /* unread: not offered */ }
      }
    }
    /* 01/12 (Phil: "I must not sign with a button: the Spore does it itself"): the deployed purse lists a payee only on its owner's
     *   signature, so a Spore ALREADY playing is never offered a tools-only button: it keeps its news, and gets the other tools with the
     *   next contract version (a tools list its one Start consent covers). A Spore not started yet gets every tool in its Start. */
    const plan0 = planStart(sp, { soloAvailable: !!V15, purse, payeesMissing, purseBudget });
    const plan = plan0.ok && plan0.calls.every((c) => low(c.to) === low(purse || '')) ? { ok: false, why: 'already playing' } : plan0;
    if (plan.ok) {
      const b = el('button', 'Start', 'prim'); b.type = 'button';
      slot.append(el('p', 'Free, just network gas. Your Spore starts predicting and trading on its own, within small daily limits. It is an experiment: it can lose what it bets.', 'note'), b);
      /* 2026-12-01: the answer in a human sentence, from the caps this button sets (START_BETS / START_SOLO of spore-setup.js) */
      b.onclick = () => act(b, sp, 'start', async (tell) => {
        if (!(await onBase())) throw new Error('Switch your wallet to Base first: nothing was sent.');
        const r = await startSpore({ eth, owner, sp, soloAvailable: !!V15, purse, payeesMissing, purseBudget, say: tell });
        const parts = [];
        if (r.steps.some((s) => s.startsWith('bets on'))) parts.push('bets up to ' + usd(START_BETS.perBet) + ' USDC');
        if (r.steps.some((s) => s.startsWith('solo bets on'))) parts.push('solo up to ' + usd(START_SOLO.perBet) + ' USDC');
        if (live.addr === me) liveOff();
        return 'Your Spore is playing' + (parts.length ? ': ' + parts.join(', ') : '') + '.';
      });
    }
  }
  const nStart = noticeAt(sp, 'start'); if (nStart) slot.append(nStart);
  /* Upgrade (spore-setup.js planUpgrade(): withdrawAll first if it is not braked, then (living) the sale of each stock to USDC
   *   (readUpgradeSales), exact approve, v16Factory.migrate(its index in the v1.5 factory, amount)), one signature, ONLY when the page
   *   knows a v1.6 factory and the connected wallet is this Spore's one owner (upgradeOffer). Living: no amount to type, only gas. */
  const V16 = v16FactoryOf(data);
  /* 01/12: the server now serves v1.6 as `factory` and the old one as v15Factory; only a Spore OF the v1.5 factory can move */
  const OLD = low((data && data.v15Factory) || FACTORY);
  const canUpgrade = !!window.ethereum && (!sp.factory || low(sp.factory) === OLD) && upgradeOffer(sp, { owner, v16Factory: V16, factory: OLD }).show;
  if (canUpgrade) {
    const least = Number(UPGRADE_MIN) / 1e6, braked = BigInt(sp.principal || 0) === 0n;
    const pending = braked ? pendingUpgrade(UPGRADE_STORE, sp, owner) : null;   /* an Upgrade stopped halfway: goes on, no amount typed */
    const amt = el('input'); amt.type = 'number'; amt.min = String(least); amt.step = 'any'; amt.inputMode = 'decimal'; amt.setAttribute('aria-label', 'USDC to start the new Spore with, at least ' + least);
    amt.value = upgradeAmt.get(me) || String(Number(upgradeDefault(sp)) / 1e6); amt.oninput = () => upgradeAmt.set(me, amt.value);
    const b = el('button', 'Upgrade', off ? null : 'prim'); b.type = 'button'; b.dataset.act = 'upgrade';
    const lab = el('label', null, 'reviveAmt'); lab.append(amt, el('span', 'USDC · ' + least.toFixed(2) + ' or more'));
    const r = el('div', null, 'row'); if (braked && !pending) r.append(lab); r.append(b);
    const back = pending ? 'Its upgrade stopped halfway: press Upgrade to go on (' + upgradeStepsLeft(pending) + ' signatures left), with only what its brake returned.'
      : !braked ? 'The brake, its stocks sold for USDC (2 % slippage at most), and all of it starts the new Spore. You pay only gas: one signature, or one per step if your wallet cannot batch.' : null;
    slot.append(el('p', UPGRADE_LINE, 'note')); if (back) slot.append(el('p', back, 'note')); if (upgradeBets(sp)) slot.append(el('p', upgradeBets(sp), 'note')); slot.append(r);
    const readSales = (o) => readUpgradeSales({ ...o, rpc: pubRpc });
    const stepByStep = (o) => upgradeStepByStep({ ...o, read: pubRpc, store: UPGRADE_STORE });
    const pendingOf = (s, o) => pendingUpgrade(UPGRADE_STORE, s, o);
    b.onclick = () => act(b, sp, 'upgrade', async (tell) => {
      const res = await upgradeFlow({ eth, owner, sp, text: amt.value, v16Factory: V16, factory: OLD, onBase, planUpgrade, oldIndexOf, sendPlan, readSales, stepByStep, pendingOf, say: tell });
      upgradeAmt.delete(me);
      if (!res.batched) movedHere.add(me);   /* receipts read: it has moved; its card goes, the new one comes with the next reading */
      await nameHeirs({ eth, read: pubRpc, owner, factory: V16, bodies: [me], say: tell });
      const kept = res.inKind ? ' ' + res.inKind + (res.inKind > 1 ? ' stocks' : ' stock') + ' could not be sold and stayed in your wallet.' : '';
      return res.batched ? 'Sent: your Spore moves to the new factory with ' + usd(res.amount) + ' USDC. It shows there once Base confirms.'
        : 'Your Spore moved to the new factory with ' + usd(res.amount) + ' USDC, same DNA.' + kept;
    });
    const nUp = noticeAt(sp, 'upgrade'); if (nUp) slot.append(nUp);
  }
  /* 2026-12-01 (Phil: "Next: ..." did nothing): that line is a button. Start presses Start, Add presses "Add 5 USDC"; while the Spore
   *   works by itself it opens what is happening and checks again at once */
  const nx = prog.querySelector('button.stepNext');
  if (nx) nx.onclick = () => {
    const a = nx.dataset.act, b = a === 'start' ? slot.querySelector('button:not([data-act])') : a === 'add' || a === 'revive' ? c.querySelector('button[data-act="' + a + '"]:not(.stepNext)') : null;
    if (b) { b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); b.click(); return; }
    if (a === 'start' || a === 'add' || a === 'revive') { say('Connect your wallet on Base first, then tap again.', true); return; }
    const w = prog.querySelector('.waitBox'), open = w.hidden; w.hidden = !open; nx.setAttribute('aria-expanded', String(open));
    if (open) { openFolds.add(me + ':wait'); load(); } else openFolds.delete(me + ':wait');
  };
  /* 2026-12-01 (Phil: "I can't SEE that it bought its stocks"): one tile per stock: $ in the stock, $ cash in that vault, bought /
   *   waiting to buy / stopped, then the total (spore-look.js stockTiles(), from the vaults the keeper read) */
  if (sp.revealed) { const nm = await Promise.all((sp.picks || []).map((i) => nameOf(i))); const tiles = tilesBox(sp, nm, { stopped: off }); if (tiles) c.append(tiles); }
  if (sp.ledger) c.append(accountLine(sp.ledger));
  const strip = helix(sp, { by, name: (p) => short(p.address) }); if (strip) c.append(strip, ...[atlasBox(sp, by)].filter(Boolean));
  if (data && data.last && low(data.last.spore) === low(sp.address) && data.last.says) c.append(el('p', '“' + await namedSays(data.last, sp) + '”', 'voice'));
  /* 2026-11-30 (Phil: "the 3 choices don't work, we have to choose"): no menus. Start it sets the one recommended setting; once it plays,
   *   one line says how, and two buttons: add 5 USDC to its pot, pause. The caps' risk sentences stay, folded. */
  if (V14) c.append(playBox(sp));
  /* 01/12 (x402, first measurable service): on a v1.6 Spore of this wallet, one button lets its purse buy news (0.003 USDC a query,
   *   within its 0.10 a day). It hides once the purse lists the service (read on chain). */
  if (owner && window.ethereum && data && data.v16Factory && low(sp.factory || '') === low(data.v16Factory) && sp.revealed && !off
    && (sp.owners || []).map(low).includes(owner)) {
    const S = SETUP.NEWS_SERVICE;
    let listed = false;
    try { const pu = '0x' + String(await pubCall(sp.address, SETUP.SEL_PURSE)).slice(-40);
      if (!/^0x0{40}$/.test(pu)) listed = BigInt(String(await pubCall(pu, SETUP.SEL_PAYEE + S.payTo.slice(2).padStart(64, '0'))) || '0x0') === 1n; } catch (_) { /* shown */ }
    /* 01/12 (Phil: "no button: the Spore does it itself"): no separate button; the consent rides in Start (planStart), the rest is the
     *   keeper's (it makes the purse, buys, logs). Here only what it may do. */
    if (listed) c.append(el('p', 'Its x402 tools: it buys news on its stocks by itself (' + S.price + ', 10 USDC a day at most).', 'note'));
  }
  /* price questions are no longer offered; a Spore that already has a budget keeps its control, so its owner can turn it off */
  if (sp.predict && BigInt(sp.predictPrice || 0) > 0n && BigInt(sp.predictBudget || 0) > 0n) c.append(predictBox(sp));
  const row = el('div', null, 'row');
  const brake = el('button', 'Emergency brake: take everything back', 'stop');
  /* 2026-12-09 (fork check in a browser: three presses while the batch was simulated sent THREE brakes): one brake per Spore at a time,
   *   held across repaints (a repaint makes a new, enabled button), and the cards held still meanwhile (busy) */
  if (braking.has(me)) brake.disabled = true;
  brake.onclick = async () => {
    if (braking.has(me)) return;
    braking.add(me); brake.disabled = true; busy++;
    try { await brakeFlow(sp, kids); } catch (e) { failed(sp, e, 'brake'); }
    finally { braking.delete(me); busy--; brake.disabled = false; if (!busy) load(true); }
  };
  row.append(brake); c.append(row);
  /* v1.11: a braked Spore whose savings vault let out less than lent: the keeper brings the rest into its purse by itself; the brake
   *   (withdraw all) then sends it to the wallet. No other button. */
  { const held = BigInt((sp.purse && sp.purse.balance) || 0), still = BigInt((sp.purse && sp.purse.lent) || 0);
    if (BigInt(sp.principal || 0) === 0n && sp.purse && sp.purse.lent !== undefined && (held > 0n || still > 0n))
      c.append(el('p', (held > 0n ? '$' + usd(held) + ' came back from its savings and waits in its purse: the brake above sends it to your wallet.' : '')
        + (still > 0n ? (held > 0n ? ' ' : '') + '$' + usd(still) + ' is still lent: the vault lets it out bit by bit, and its keeper brings it back by itself.' : ''), 'note')); }
  const nBrake = noticeAt(sp, 'brake'); if (nBrake) c.append(nBrake);
  /* its character and the honest test, folded: nothing is dropped */
  const more = [];
  /* the honest test (Phil 29/11): its value next to the SAME starting basket only bought and held (read by the keeper from each vault's
   *   first start and the pool price now); shown only when every vault was read, never a guess */
  if (sp.held != null && !stopped(sp)) { const v = Number(value(sp)), h = Number(sp.held), d = h > 0 ? (v / h - 1) * 100 : 0;
    more.push(el('p', 'Same basket only held: $' + usd(sp.held) + ' · your Spore is ' + (d >= 0 ? '+' : '') + d.toFixed(1) + ' % against it (approximate: prices as 30-min and 6-h averages, fees left out).', 'note')); }
  /* its character, from its genome (read by the keeper from the DNA on chain, drifted by its own results): continuous traits, its own */
  if (sp.genome) { const g = sp.genome;
    more.push(el('p', 'Sells at −' + g.sellLossPct + ' % or +' + g.takeProfitPct + ' % · rebalances past ' + g.driftBps / 100 + ' % · rests ' + (g.awake ? g.awake.restH : 12) + ' h after selling a stock · likes '
      + (g.mateLike >= 0.5 ? 'similar' : 'different') + ' partners · ' + (g.weather >= 0.5 ? 'follows' : 'goes against') + ' the market mood', 'note')); }
  if (kids.length) more.push(el('p', kids.length + (kids.length > 1 ? ' children' : ' child') + ': ' + kids.map((k) => short(k.address)).join(', '), 'note'));
  more.push(...await purseSwitch(sp));
  const a = el('a', 'Basescan ↗'); a.href = 'https://basescan.org/address/' + sp.address; a.target = '_blank'; a.rel = 'noopener';
  const pa = el('p', null, 'note'); pa.append(a); more.push(pa);
  c.append(fold(low(sp.address) + ':more', 'Its character and numbers', ...more));
  return c;
}

/* v1.4 (Phil 29/11: the Spores replace the agent prediction): per-bet / per-day caps in USDC (6 decimals), the game enforces them */
export const BET_STEPS = Object.freeze([[0n, 0n, 'Off'], [100000n, 500000n, '0.10 a bet, 0.50 a day at most'], [500000n, 2000000n, '0.50 a bet, 2 a day at most'], [1000000n, 5000000n, '1 a bet, 5 a day at most']]);
function playBox(sp) {
  const box = el('div', null, 'ctl');
  const solo = sp.solo, sOn = soloOn(sp), playing = !!sp.betAdmitted || sOn;
  const risks = [...betBox(sp, true), ...(V15 ? soloBox(sp, true) : [])];
  if (!playing) {
    box.append(el('p', stopped(sp) ? 'Not betting: it is stopped. Revive it first, then Start.'
      : 'Not betting yet' + (Number(sp.grown || 0) < (sp.picks || []).length ? ': it finishes growing first.' : ': press Start above.'), 'note'));
    const nP = noticeAt(sp, 'play'); if (nP) box.append(nP);
    box.append(fold(low(sp.address) + ':play', 'How it bets, and the risks', ...risks));
    return box;
  }
  const parts = [];
  if (sp.betAdmitted) parts.push('bets up to ' + usd(BigInt(sp.betPerBet || 0)) + ' USDC');
  if (sOn) parts.push('solo up to ' + usd(BigInt(solo.perBet)) + ' USDC (' + usd(BigInt(solo.perDay)) + ' a day)' + (solo.busy ? ', a bet open now' : ''));
  box.append(el('p', 'Playing: ' + parts.join(', ') + '. Bet pot: ' + usd(sp.cash || 0) + ' USDC.', 'note'));
  /* 2026-12-04: the keeper's floor (spore.js BET_MIN_VALUE): under 5 USDC a Spore places no new bet, to save its network fees */
  { let worth = BigInt(sp.cash || 0) + BigInt(sp.engaged || 0); for (const v of sp.vaults || []) worth += BigInt(v.value || 0);
    if (worth < BET_MIN_VALUE) box.append(el('p', 'Under 5 USDC it places no new bet: each bet costs network fees, so it keeps its stocks until it is worth 5 USDC.', 'note')); }
  const r = el('div', null, 'row');
  /* 2026-12-02 (Phil had 1.95 USDC: "it does not count them"): any amount, filled with 5 USDC or all the wallet holds when it holds less */
  const amt = el('input'); amt.type = 'number'; amt.min = '0.1'; amt.step = 'any'; amt.inputMode = 'decimal'; amt.setAttribute('aria-label', 'USDC to add to its pot');
  const have = walletUsdc === null ? START_POT : walletUsdc < START_POT && walletUsdc >= 100000n ? walletUsdc - (walletUsdc % 10000n) : START_POT;
  amt.value = potAmt.get(low(sp.address)) || String(Number(have) / 1e6); amt.oninput = () => potAmt.set(low(sp.address), amt.value);
  const lab = el('label', null, 'reviveAmt'); lab.append(amt, el('span', 'USDC from your wallet'));
  const add = el('button', 'Add to its pot'), stop = el('button', 'Pause its bets');
  add.dataset.act = 'add'; /* the "Next" line presses it when the pot is short */
  const run = (b, mk, said) => () => act(b, sp, 'play', async (tell) => {
    if (!(await onBase())) throw new Error('Switch your wallet to Base first: nothing was sent.');
    const p = mk(); if (!p.ok) throw new Error(p.why);
    if (p.pot) await assezUsdc(p.pot);
    if (p.calls[0].to === sp.address) await eth('eth_call', [{ from: owner, to: p.calls[0].to, data: p.calls[0].data }, 'latest']); /* refused = never signed */
    tell('Confirm in your wallet…');
    await sendPlan({ eth, owner, calls: p.calls, say: tell });
    return said;
  });
  add.onclick = run(add, () => {
    const t = String(amt.value).trim().replace(',', '.'), m = /^(\d{1,6})(?:\.(\d{1,6}))?$/.exec(t), raw = m ? BigInt(m[1]) * 1000000n + BigInt((m[2] || '').padEnd(6, '0')) : 0n;
    if (raw < 100000n) return { ok: false, why: 'Type an amount of at least 0.10 USDC: nothing was sent.' };
    potAmt.delete(low(sp.address)); return planTopUp(sp, raw);
  }, 'Added to its bet pot.');
  stop.onclick = run(stop, () => planPause(sp), 'Paused: it bets nothing now. Its pot stays; the brake takes everything back.');
  r.append(lab, add, stop); box.append(r);
  const nP = noticeAt(sp, 'play'); if (nP) box.append(nP);
  box.append(fold(low(sp.address) + ':play', 'How it bets, and the risks', ...risks));
  return box;
}
function betBox(sp, risksOnly = false) {
  const box = el('div', null, 'ctl');
  const per = BigInt(sp.betPerBet || 0);
  /* Phil 30/11: bets on by default (the recommended step is preselected), the owner chooses what to put in: while it bets, the body's cash
   *   is its BET POT (the keeper never feeds it to the stock vaults, never pulls vault money into it) */
  box.append(el('p', sp.betAdmitted ? 'Bets: on, up to ' + usd(per) + ' USDC a bet. Bet pot: ' + usd(sp.cash || 0) + ' USDC.' : 'Bets: off. It can lose what it bets.', 'note'));
  /* 2026-12-01 (Phil: "product copy, not a technical risk report"): same facts, user words. Kept: what it bets with, the 30 % ceiling, the
   *   daily limits, that it is an experiment and can lose, the pause and the brake. The server-key and UTC-day details live in the SPEC. */
  const why = [el('p', 'Your Spore makes YES or NO calls on stock prices, its own stocks first, guided by its personality. It plays from its bet pot, a small part of its money kept apart from its stock vaults.', 'note'),
    el('p', 'When the pot runs low, your Spore refills it from its own funds, never more than 30 % of what you put in at a time, and daily limits keep each day small. Winnings go back to the pot.', 'note'),
    el('p', 'This is an experiment, not a proven strategy: you can lose the money it bets. Pause it anytime, or pull the brake to get everything back.', 'note')];
  if (risksOnly) return why;
  const r = el('div', null, 'row');
  const sel = el('select'); sel.setAttribute('aria-label', 'Bets');
  BET_STEPS.forEach(([b, , label], i) => { const o = el('option', label + (i === 1 ? ' (recommended)' : '')); o.value = String(i); if (sp.betAdmitted ? b === per : i === 1) o.selected = true; sel.append(o); });
  const go = el('button', 'Set');
  go.onclick = oneAtATime(go, async () => {
    const s = BET_STEPS[Number(sel.value)]; if (!s) throw new Error('pick a value');
    await send(sp.address, spData.setBetting(s[0], s[1]), s[0] === 0n ? 'Stop the bets' : 'Allow bets: ' + s[2]);
    sayOk(s[0] === 0n ? 'Done: your Spore bets nothing.' : 'Done: your Spore may bet ' + s[2] + '.');
  });
  r.append(sel, go); box.append(r);
  /* the bet pot: the owner adds USDC to the body (topUp, after an exact approve); it stays out of the stock vaults while bets are on */
  if (sp.betAdmitted || soloOn(sp)) {
    const r2 = el('div', null, 'row');
    const amt = el('input'); amt.type = 'number'; amt.min = '1'; amt.step = '1'; amt.value = '5'; amt.setAttribute('aria-label', 'USDC to add to the bet pot');
    const add = el('button', 'Add to the bet pot');
    /* 2026-12-09: one top-up at a time (a second press during the first used to open a second signature) */
    add.onclick = async () => {
      if (add.disabled) return;
      add.disabled = true; busy++;
      try {
        const v = String(amt.value || '').trim(); if (!/^\d+(\.\d{1,6})?$/.test(v)) throw new Error('type an amount in USDC');
        const [i, f = ''] = v.split('.'); const raw = BigInt(i) * 1000000n + BigInt((f + '000000').slice(0, 6)); if (raw <= 0n) throw new Error('type an amount in USDC');
        await assezUsdc(raw);
        const allow = word(await call(USDC, spData.allowance(owner, sp.address)));
        /* 2026-12-09: the exact approve and the top-up in ONE signature when the wallet takes an all-or-nothing batch; else the two steps */
        const besoin = allow === null || allow < raw;
        const calls = [...(besoin ? [{ to: USDC, data: spData.approve(sp.address, raw), value: '0x0' }] : []), { to: sp.address, data: spData.topUp(raw), value: '0x0' }];
        const s = await enUnOuEtapes({ eth, owner, calls, say, etapes: async () => {
          if (besoin) await send(USDC, spData.approve(sp.address, raw), 'Allow exactly ' + usd(raw) + ' USDC');
          await send(sp.address, spData.topUp(raw), 'Add ' + usd(raw) + ' USDC to the bet pot');
        } });
        if (s.batched && s.confirmed !== true) say('Sent in one signature. The chain has not confirmed it yet: it shows here once it does.');
        else sayOk('Done: ' + usd(raw) + ' USDC is in your Spore\'s bet pot.');
      } catch (e) { say((e && e.code === 4001) ? 'You declined in your wallet: nothing was sent.' : String(e.message || e).slice(0, 200), true); }
      finally { add.disabled = false; busy--; }
      await load();
    };
    r2.append(amt, add); box.append(r2);
  }
  box.append(fold(low(sp.address) + ':bets', 'How bets work, and the risks', ...why));
  return box;
}

/* solo bets (Phil 30/11): per-bet / per-day in USDC (6 decimals); 1.30 is the contract minimum (MIN_BET) */
export const SOLO_STEPS = Object.freeze([[0n, 0n, 'Off'], [1300000n, 3900000n, '1.30 a bet, 3.90 a day at most'], [2000000n, 6000000n, '2 a bet, 6 a day at most'], [5000000n, 15000000n, '5 a bet, 15 a day at most']]);
/* measured 30/11 on a Base fork (forge-spore test/SoloRoundTrip.fork.t.sol): buy then sell straight back, 10 USDC */
export const SOLO_COSTS = 'AAPL, PLTR 0.03 % · META, TSLA, GOOGL, MSFT 0.04 % · SPCX 0.05 % · AMZN, SNDK 0.07 % · NFLX 0.10 % · NVDA 0.13 %';
function soloBox(sp, risksOnly = false) {
  const box = el('div', null, 'ctl');
  const s = sp.solo, on = soloOn(sp);
  box.append(el('p', on ? 'Solo bets: on, ' + usd(BigInt(s.perBet)) + ' USDC a bet, ' + usd(BigInt(s.perDay)) + ' a day at most. Used today: ' + usd(BigInt(s.today || 0)) + '.'
    + (s.busy ? ' A bet is open now: ' + usd(BigInt(s.inBet || 0)) + ' USDC in it.' : '') : 'Solo bets: off. No opponent needed; it can lose.', 'note'));
  const why = [el('p', 'No opponent needed. When a stock starts to move, your Spore buys it from its bet pot and sells it one hour later, trying to catch the rise. Win or lose, the money goes back to the pot.', 'note'),
    el('p', 'Each buy-and-sell costs a small fee, from 0.03 % to 0.13 % depending on the stock. On a very sharp move it may hold the stock up to a day before selling; your brake still brings everything back.', 'note')];
  if (risksOnly) return why;
  const r = el('div', null, 'row');
  const sel = el('select'); sel.setAttribute('aria-label', 'Solo bets');
  const pb = s ? BigInt(s.perBet || 0) : 0n;
  SOLO_STEPS.forEach(([b, , label], i) => { const o = el('option', label + (i === 1 ? ' (recommended)' : '')); o.value = String(i); if (on ? b === pb : i === 1) o.selected = true; sel.append(o); });
  const go = el('button', 'Set');
  go.onclick = oneAtATime(go, async () => {
    const st = SOLO_STEPS[Number(sel.value)]; if (!st) throw new Error('pick a value');
    await send(sp.address, spData.setSolo(st[0], st[1]), st[0] === 0n ? 'Stop solo bets' : 'Allow solo bets: ' + st[2]);
    sayOk(st[0] === 0n ? 'Done: no more solo bets.' : 'Done: your Spore may bet solo, ' + st[2] + '. Fill its bet pot to start.');
  });
  r.append(sel, go); box.append(r);
  box.append(fold(low(sp.address) + ':solo', 'How solo bets work, costs and risks', ...why));
  return box;
}

export const PREDICT_STEPS = Object.freeze([0, 1, 2, 4]); /* predictions per 7 days the owner may allow (v1.4: was 30 days) */
function predictBox(sp) {
  /* review 29/11 L1: the contract spaces them (predictGap read on chain), so ANY 7 days hold at most the budget; L4: sleep is no brake */
  const price = BigInt(sp.predictPrice), budget = BigInt(sp.predictBudget || 0), n = Number(budget / price), gap = Number(sp.predictGap || 0), last = Number(sp.lastPredictAt || 0);
  const next = gap > 0 && last > 0 ? last + gap : 0, nowS = Math.floor(Date.now() / 1000);
  const box = el('div', null, 'ctl');
  const off = n === 0 || gap === 0;
  box.append(el('p', off ? 'Price questions: off. Your Spore opens none.' : 'Price questions: up to ' + n + ' in any 7 days (' + usd(price * BigInt(n)) + ' USDC at most).', 'note'));
  const why = [];
  if (!off) why.push(el('p', 'One every ' + Math.round(gap / 86400 * 10) / 10 + ' days at the soonest.'
    + (next > nowS ? ' Next one allowed from ' + new Date(next * 1000).toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '.' : ''), 'note'));
  why.push(el('p', 'If you allow it, your Spore opens an hourly price question on one of its own stocks. Each one costs '
    + usd(price) + ' USDC from your Spore: it buys TBLOCK for the holders\' vault, and your Spore gets nothing back from it. To stop it at once, set it to Off (or use the emergency brake).', 'note'));
  const r = el('div', null, 'row');
  const sel = el('select'); sel.setAttribute('aria-label', 'Price questions per 7 days');
  for (const k of PREDICT_STEPS) { const o = el('option', k === 0 ? 'Off' : k + ' per 7 days · ' + usd(price * BigInt(k)) + ' USDC'); o.value = String(k); if (k === n) o.selected = true; sel.append(o); }
  const go = el('button', 'Set');
  go.onclick = oneAtATime(go, async () => {
    const k = Number(sel.value); if (!PREDICT_STEPS.includes(k)) throw new Error('pick a value');
    await send(sp.address, spData.setPredictBudget(price * BigInt(k)), k === 0 ? 'Turn price questions off' : 'Allow ' + k + ' price questions per 7 days');
    sayOk(k === 0 ? 'Done: your Spore opens no price question.' : 'Done: your Spore may open up to ' + k + ' price questions per 7 days.');
  });
  r.append(sel, go); box.append(r);
  box.append(fold(low(sp.address) + ':predict', 'How price questions work, and what they cost', ...why));
  return box;
}

async function brakeFlow(sp, kids) {
  if (!confirm('Stop this Spore and send everything it holds (USDC and each stock) back to your wallet? Its children send your share back first.')) return;
  /* the steps as before: one signature per child, then one to take everything back */
  const etapes = async () => {
    for (const k of kids) await send(sp.address, spData.reclaim(k.address), 'Reclaim child ' + short(k.address));
    await send(sp.address, spData.withdrawAll(), 'Take everything back');
  };
  /* 2026-12-09: with children, the reclaims and the withdrawal go as ONE all-or-nothing batch when the wallet takes one, only once they
   *   were simulated together and accepted (same calls, same order: planBrake; fork rehearsal 09/12); else the steps */
  const pl = planBrake(sp, kids);
  let s;
  if (pl.ok && pl.calls.length > 1 && await sequenceAcceptee(pl.calls)) {
    say('Confirm in your wallet: ' + kids.length + (kids.length > 1 ? ' children send' : ' child sends') + ' your share back, then everything comes back to you, in one signature.');
    s = await enUnOuEtapes({ eth, owner, calls: pl.calls, say, etapes });
  } else s = { batched: false, ...((await etapes()) || {}) };
  if (s.batched && s.confirmed !== true) { say('Sent in one signature. The chain has not confirmed it yet: this Spore shows as stopped once it does.'); await load(true); return; }
  done(sp, 'Everything is back in your wallet.', 'brake');
  await load(true);
}

/* 2026-11-30 (Phil: "Your Spores" sat under the long hatch form): an owner sees their Spores FIRST (#mineCard is above the hatch card in
 *   spore.html and shown only then); the hatch form comes second, folded behind "Hatch another Spore". It is folded ONCE, when the first
 *   Spore of this wallet is seen: the 30 s refresh never folds a form the owner has opened. No wallet / no Spore: the form stays open. */
let second = false;
function hatchOpen(open) {
  $('#hatchBody').hidden = !open; $('#hatchMore').setAttribute('aria-expanded', String(open));
  if (open && second) { const h = $('#heroSpore'); if (!h.classList.contains('hatching')) h.classList.add('egg'); } /* a new one to hatch: unrevealed again */
}
function hatchSecond(on) {
  if (on === second) return;
  second = on; $('#hatchCard').classList.toggle('second', on); $('#hatchMore').hidden = !on; hatchOpen(!on);
}
$('#hatchMore').onclick = () => hatchOpen($('#hatchBody').hidden);
$('#hatchJump').onclick = () => hatchOpen(true); /* the link beside "Your Spores": it opens the form it jumps to */

/* 01/12 (Phil: the moved card still asked to revive, and the "Upgraded" card is clutter): a Spore moved to the new factory is not listed
 *   among yours (its new body is); one the page just upgraded is hidden at once, before the server sees the move */
const movedHere = new Set(), movedChain = new Map();   /* movedChain: old body -> migrated(old) read on the new factory */
const mineOf = () => (owner && data ? (data.spores || []).filter((s) => (s.owners || []).map(low).includes(owner) && !s.movedTo && !movedHere.has(low(s.address))) : []);
const cardOf = (a) => [...document.querySelectorAll('#mine .card')].find((c) => c.dataset.card === a) || null;
/* 2026-12-01: the cards are built first, then swapped in at once (a refresh never shows a half-built list, and two refreshes never
 *   double the cards) */
async function paintMine() {
  const box = $('#mine');
  paintFamilyGas($('#familyGas'), owner).catch(() => {});
  if (!owner || !data) { box.replaceChildren(); $('#mineCard').hidden = true; hatchSecond(false); return; }
  /* v1.8: the wallet's own Spores, then their children (a child's owners are its parent Spores: it is the family's) */
  const all = data.spores || [], by = byAddress(), cards = [];
  /* 01/12 (Phil: "why did it crash"): after a server restart the keeper re-reads the chain; until then the old bodies came back as
   *   "Stopped" with Revive/Upgrade. The page asks the new factory itself: migrated(old) = true -> not shown (cached) */
  const v16 = data.v16Factory, v15 = low(data.v15Factory || '');
  /* 2026-12-03: read together, never one by one (an owner waited 19 s for their cards); one the server already says moved is not asked again */
  await Promise.all(all.map(async (s) => {
    const a = low(s.address);
    if (!v16 || low(s.factory || '') !== v15 || movedChain.has(a)) return;
    if (s.movedTo) { movedChain.set(a, true); return; }
    try { movedChain.set(a, BigInt(String(await pubCall(v16, SETUP.SEL_MIGRATED + a.slice(2).padStart(64, '0'))) || '0x0') === 1n); } catch (_) { /* unread: shown */ }
  }));
  const mine = familyCards(all, owner).filter((s) => !movedHere.has(low(s.address)) && movedChain.get(low(s.address)) !== true);
  const oldBodies = window.ethereum ? all.filter((s) => s.movedTo && (s.owners || []).map(low).includes(owner)) : [];
  const [built, held] = await Promise.all([
    Promise.all(mine.map((sp) => card(sp, all.filter((k) => (k.owners || []).map(low).includes(low(sp.address))), by))),
    Promise.all(oldBodies.map((o) => pubCall(USDC, SP_SEL.balanceOf + low(o.address).slice(2).padStart(64, '0')).then(word, () => null)))]);
  cards.push(...built);
  /* 2026-12-02: a bet still open when a Spore was upgraded is paid to its OLD body, which is no longer a card: one line and one button per
   *   old body of this wallet that holds something (its balance read now, on chain) */
  if (window.ethereum) {
    const old = oldBodies.map((o, i) => ({ sp: o, v: held[i] })).filter((x) => x.v !== null && x.v >= 10000n);
    /* 2026-12-02 (Phil): one button, and the money goes on working in the family */
    const pl = old.length ? SETUP.planBringBack({ owner, old, spores: all.filter((s) => !movedHere.has(low(s.address)) && movedChain.get(low(s.address)) !== true) }) : null;
    if (pl) {
      const c = el('div', null, 'card'), rw = el('div', null, 'row'), b = el('button', 'Bring ' + usd(pl.total) + ' USDC back to the family', 'prim'), who = (pl.child ? 'your child Spore ' : 'your Spore ') + short(pl.target); b.type = 'button'; b.dataset.act = 'collect'; rw.append(b);
      c.append(el('b', 'Bets from earlier bodies came back'), el('p', usd(pl.total) + ' USDC goes to ' + who + (pl.child ? ', which puts it in its stocks.' : ', for its bets.'), 'note'), rw);
      b.onclick = () => act(b, old[0].sp, 'collect', async (t) => {
        /* 2026-12-03 (live: 0.694 USDC went to a body that had moved a minute before, the server had not seen it yet): alive on chain NOW, or nothing is sent */
        if (word(await pubCall(pl.target, SP_SEL.asleep).catch(() => null)) !== 0n) throw new Error('That Spore just moved or could not be read. Press again in a minute. Nothing was sent.');
        await sendPlan({ eth, owner, calls: pl.calls, say: t }); return usd(pl.total) + ' USDC is on its way to ' + who + '.'; });
      cards.push(c);
    }
  }
  box.replaceChildren(...cards);
  $('#mineCard').hidden = !mine.length; hatchSecond(mine.length > 0);
}

/* 2026-12-01 (Phil: "after Hatch, only a small line at the bottom: we don't know what is happening"): the LIVE STATUS of a hatch, at the
 *   top of the page: a cube that rattles like an egg about to open, and the steps ticking as they happen (spore-look.js hatchSteps():
 *   your wallet signs -> hatched -> reading its DNA -> growing its stock vaults k of n -> ready, press Start). Once hatched, the page asks
 *   the server every 5 s (FAST_MS at most, then the usual 30 s); the new Spore is the one this wallet did not own before; its card is
 *   scrolled into view and lit when it appears. */
const FAST_MS = 10 * 60 * 1000;
const live = { on: false, phase: null, note: '', err: '', before: new Set(), addr: null, since: 0, shown: false, drawn: '' };
const liveSpore = () => (live.addr && data ? (data.spores || []).find((s) => low(s.address) === live.addr) || null : null);
function liveOn() {
  Object.assign(live, { on: true, phase: 'sign', note: '', err: '', before: new Set(mineOf().map((s) => low(s.address))), addr: null, since: Date.now(), shown: false, drawn: '' });
  paintLive(); $('#hatchLive').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function liveOff() { live.on = false; live.addr = null; paintLive(); }
function paintLive() {
  const box = $('#hatchLive'); box.hidden = !live.on;
  if (!live.on) return;
  const sp = liveSpore(), h = hatchSteps(live.phase, sp, { bets: !!V14 });
  const late = live.phase === 'mined' && !h.ready && Date.now() - live.since > 3 * 60 * 1000;
  box.classList.toggle('ko', !!live.err); box.classList.toggle('ready', h.ready && !live.err);
  $('#liveTitle').textContent = live.err ? 'Not hatched' : h.title;
  $('#liveLine').textContent = live.err || live.note || h.line + (late ? ' Still working: this page keeps checking.' : '');
  $('#liveSteps').replaceChildren(...h.steps.map((s) => { const li = el('li', null, live.err && s.state === 'now' ? 'ko' : s.state === 'now' && s.key === 'ready' ? 'go' : s.state); li.append(el('span', null, 'dot'), el('span', s.label)); return li; }));
  const want = sp && sp.revealed ? 'face ' + low(sp.dna) + (sp.asleep ? ' z' : '') : 'egg' + (live.err ? ' ko' : '');
  if (want !== live.drawn) { /* the cube is redrawn only when it changes, so its animation never restarts on a refresh */
    live.drawn = want;
    const f = sp && sp.revealed ? face(sp, byAddress()) : face(null);
    f.classList.add(sp && sp.revealed ? 'born' : live.err ? 'still' : 'incubating');
    $('#liveCube').replaceChildren(f);
  }
  const c = live.addr ? cardOf(live.addr) : null, start = c ? c.querySelector('.setupSlot button') : null;
  $('#liveStart').hidden = !(h.ready && !live.err && start);
  $('#liveSee').hidden = !c;
  $('#liveClose').hidden = !(h.ready || live.err);
}
$('#liveClose').onclick = liveOff;
$('#liveSee').onclick = () => { const c = live.addr && cardOf(live.addr); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
$('#liveStart').onclick = () => { const c = live.addr && cardOf(live.addr), b = c && c.querySelector('.setupSlot button'); if (b) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); b.click(); } };
/* a Spore of this wallet that works by itself right now (DNA, vaults, pot): the page checks faster while it does, FAST_MS at most */
let waitFrom = 0;
const wantFast = () => { const now = Date.now(); return (live.on && live.phase === 'mined' && now - live.since < FAST_MS) || (waitFrom > 0 && now - waitFrom < FAST_MS); };
/* the family tree of the colony: parents -> child, read from each Spore's owners (a child's owners are its two parents); hidden while
 *   no child is read */
function paintFamily() {
  const by = byAddress();
  const tree = data ? familyTree(data.spores || [], { face: (sp) => face(sp, by), name: (sp) => short(sp.address) }) : null;
  $('#famCard').hidden = !tree; $('#fam').replaceChildren(...(tree ? [tree] : []));
}

/* 2026-12-01 "Your family": the graph of the connected wallet's Spores (siblings, parent -> child, upgraded) and, under it, what they
 *   did, from the feed of /api/spores (what the keepers got included since the server's last restart; no other host is asked). A fresh
 *   transaction (2 min) lights the graph: a family gift travels from the giver to the receiver with its amount, a revive rings, a child
 *   pops in. The graph is redrawn only when it changes (its animations never restart on a plain refresh); the times of the list are
 *   rewritten at each refresh. The server's clock (r.now) ages the lines, not the visitor's. */
let clockOff = 0, kinKey = '', kinTimer = null;
const nowMs = () => Date.now() + clockOff;
const noMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
function paintKin() {
  const g = owner && data ? familyGraph(data.spores || [], owner) : { nodes: [], edges: [] };
  const show = g.nodes.some((n) => n.role === 'mine');
  $('#kinCard').hidden = !show;
  if (!show) { kinKey = ''; $('#kin').replaceChildren(); return; }
  const by = byAddress(), evs = familyFeed(data.feed, g), now = nowMs(), mk = marks(evs, g, now);
  const width = Math.floor($('#kin').clientWidth), lay = kinLayout(g, width);
  const key = JSON.stringify([width, noMotion(), g.nodes.map((n) => [n.address, n.role, n.gen, n.sp.dna, n.sp.asleep, String(worth(n.sp)), n.sp.revealed, n.sp.stage || null]), g.edges,
    mk.gifts, [...mk.revived], [...mk.born], [...mk.acted]]);
  if (key !== kinKey && width > 0) {
    kinKey = key;
    $('#kin').replaceChildren(kinPanel(g, lay, mk, { face: (sp) => face(sp, by), name: short, reduced: noMotion(),
      label: (n) => { const g = n.sp.revealed ? stageOf(n.sp) : null; return !n.sp.revealed ? 'egg' : stopped(n.sp) ? 'stopped' : '$' + usd(worth(n.sp)) + (g && g.child ? ' · ' + g.stage : ''); },
      grow: (n) => (n.sp.revealed && !stopped(n.sp) ? stageOf(n.sp) : null),
      pick: (n) => { const c = cardOf(n.address); if (!c) return; c.scrollIntoView({ behavior: noMotion() ? 'auto' : 'smooth', block: 'start' });
        c.classList.remove('picked'); void c.offsetWidth; c.classList.add('picked'); } }));
    for (const li of document.querySelectorAll('#kinKey li')) li.hidden = !g.edges.some((e) => e.kind === li.dataset.kind);
  }
  $('#kinFeed').replaceChildren(...kinFeed(evs, { name: short, nowMs: now }));
  $('#kinFeed').hidden = !evs.length; $('#kinNone').hidden = evs.length > 0;
  clearTimeout(kinTimer); /* what is lit goes out by itself, without waiting for the next refresh */
  if (mk.until) kinTimer = setTimeout(paintKin, Math.max(1000, mk.until - now + 200));
}
if (window.ResizeObserver) new ResizeObserver(() => { if (!$('#kinCard').hidden && Math.floor($('#kin').clientWidth) > 0) paintKin(); }).observe($('#kin'));

/* one refresh at a time: a second call waits for the first (force = repaint the cards even if nothing changed) */
const potAmt = new Map(); let walletUsdc = null;
let chain = Promise.resolve(), queued = 0, lastKey = '', pageCode = null;
function load(force = false) {
  if (queued > 1 && !force) return chain; /* one is already waiting: it will read the same thing */
  queued++;
  return (chain = chain.then(() => loadOnce(force)).catch(() => { /* the next refresh tries again */ }).then(() => { queued--; }));
}
async function loadOnce(force) {
  let r = null;
  try { const x = await fetch('/api/spores', { cache: 'no-store' }); r = x.status === 404 ? 404 : await x.json(); } catch (_) { r = null; }
  $('#rules').hidden = false;
  if (r === 404 || !r || !r.ok) {
    $('#liveNote').textContent = r === 404 ? 'The first Spores are almost ready to hatch. Here is the life they will live.' : 'The colony is waking up: try again in a minute.';
    rule('#ruleFee', 'A fair start.', 'Hatching has a price in USDC, shown before you sign; a small part supports TokenizedBlock.');
    paintWho(); $('#hatch').hidden = true; $('#okBox').hidden = true;
    $('#colony').textContent = 'No Spore yet.';
    return;
  }
  /* 2026-12-02 (Phil's tab, opened before a deploy, still asked for 1.50 USDC): the server names the code of this page; when it changes, the
   *   page reloads itself, never while something is being signed */
  if (r.page) { if (!pageCode) pageCode = r.page; else if (pageCode !== r.page && !busy && !live.on) { location.reload(); return; } }
  await loadStory();
  data = r; FACTORY = low(r.factory); paintPairCount();
  if (r.now && Number.isFinite(Date.parse(r.now))) clockOff = Date.parse(r.now) - Date.now();
  const all = (r.spores || []).filter((s) => !s.movedTo && movedChain.get(low(s.address)) !== true) /* an upgraded Spore is counted once, by its new body */, off = all.filter(stopped).length, n = all.length - off, asleep = all.filter((s) => s.asleep && !stopped(s)).length;
  $('#colony').textContent = all.length ? n + ' Spore' + (n === 1 ? '' : 's') + ' alive' + (asleep ? ', ' + asleep + ' asleep' : '') + (off ? ', ' + off + ' stopped' : '') + ' · keeper ' + (r.keeper ? 'on' : 'off')
    /* 01/12: right after a restart the keeper has not read the chain yet (list empty, waiting null): never "be the first" then */
    : r.waiting === 'no Spore hatched yet' ? 'No Spore yet: be the first.' : 'Reading the colony…';
  if (!all.length && r.waiting !== 'no Spore hatched yet') setTimeout(() => load().catch(() => {}), 5000);
  const lv = $('#lastVoice'); lv.hidden = !(r.last && r.last.says); if (r.last && r.last.says) lv.textContent = short(r.last.spore) + ': “' + r.last.says + '”';
  if (window.ethereum && V14 === null) {
    try { MIN = word(await call(FACTORY, SP_SEL.MIN_DEPOSIT)); MAX = word(await call(FACTORY, SP_SEL.MAX_DEPOSIT)); FEEBPS = word(await call(FACTORY, SP_SEL.FEE_BPS)); V14 = MIN !== null && MAX !== null && FEEBPS !== null; }
    catch (_) { V14 = false; }
    $('#ruleBets').hidden = !V14;
    if (V14) { try { const g = word(await call(FACTORY, SP_SEL.PREDICT)); $('#rulePredict').hidden = NO_PRICE_QUESTIONS || !(g && g > 0n); } catch (_) { $('#rulePredict').hidden = true; } }
  }
  if (window.ethereum && V14 && V15 === null) {
    try { V15 = word(await call(FACTORY, spData.deskOf('0x' + '0'.repeat(40)))) !== null; } catch (_) { V15 = false; }
    if ($('#ruleSolo')) $('#ruleSolo').hidden = !V15;
  }
  /* 2026-11-30: no wallet = no chain read here: the server's reading of the same factory (immutables, read once on chain) shows the rules */
  const ft = r.features;
  if (!window.ethereum && V14 === null && ft && ft.bets && /^\d+$/.test(String(ft.minDeposit)) && /^\d+$/.test(String(ft.maxDeposit)) && /^\d+$/.test(String(ft.feeBps))) {
    MIN = BigInt(ft.minDeposit); MAX = BigInt(ft.maxDeposit); FEEBPS = BigInt(ft.feeBps); V14 = true; V15 = ft.solo === true;
    $('#ruleBets').hidden = false; $('#rulePredict').hidden = NO_PRICE_QUESTIONS || ft.predict !== true; if ($('#ruleSolo')) $('#ruleSolo').hidden = !V15;
  }
  if (window.ethereum && !V14 && PRICE === null) {
    try { PRICE = word(await call(FACTORY, SP_SEL.PRICE)); FEE = word(await call(FACTORY, SP_SEL.FEE)); } catch (_) { PRICE = null; }
    /* v1.3: the price-question rule is shown only when THIS factory has a prediction game (a v1.2 factory has no PREDICT(): the read reverts) */
    try { const g = word(await call(FACTORY, SP_SEL.PREDICT)); $('#rulePredict').hidden = NO_PRICE_QUESTIONS || !(g && g > 0n); } catch (_) { $('#rulePredict').hidden = true; }
  }
  if ($('#ruleGas')) $('#ruleGas').hidden = r.gasDesk !== true;
  if (V14) rule('#ruleFee', 'Your Spore, your size.', 'Start with ' + usd(MIN) + ' USDC or go up to ' + usd(MAX) + '. ' + Number(FEEBPS) / 100 + ' % buys TBLOCK for the holders\' vault; the rest is your Spore.');
  else if (PRICE !== null) rule('#ruleFee', usd(PRICE) + ' USDC to hatch.', usd(PRICE - FEE) + ' becomes your Spore, ' + usd(FEE) + ' supports TokenizedBlock.');
  else rule('#ruleFee', 'A fair start.', 'Hatching has a price in USDC, read from the contract once your wallet is connected.');
  $('#liveNote').textContent = 'Born from the hash of a future block: its DNA draws its face and picks its stocks.';
  $('#quickBets').hidden = !V14;
  /* 2026-12-01 night (Phil: "the user has as little as possible to do: just validate"): no separate Connect step. The amount (15 by
   *   default, one-tap amounts) and the risk box show at once; Hatch connects the wallet itself when needed, then goes on. */
  paintWho(); $('#okBox').hidden = !window.ethereum; $('#hatch').hidden = !window.ethereum;
  $('#amountBox').hidden = !(V14 && window.ethereum);
  if (V14 && window.ethereum && MIN !== null) paintChips();
  if (V14) { $('#amount').min = String(Number(MIN) / 1e6); $('#amount').max = String(Number(MAX) / 1e6); paintAmount(); }
  else { $('#hatch').textContent = PRICE !== null ? 'Hatch a Spore · ' + usd(PRICE) + ' USDC' : 'Hatch a Spore'; $('#hatch').disabled = !$('#okRisk').checked || PRICE === null; }
  hint(window.ethereum ? '' : 'Open this page in a browser with a wallet to hatch a Spore.');
  /* the new Spore of a hatch in progress: the one this wallet did not own before */
  if (live.on && live.phase === 'mined' && !live.addr) { const m = mineOf().find((s) => !live.before.has(low(s.address))); if (m) live.addr = low(m.address); }
  const waiting = mineOf().some((s) => progress(s, { bets: !!V14, stopped: stopped(s) }).act === 'wait');
  waitFrom = waiting ? (waitFrom || Date.now()) : 0;
  /* the cards are rebuilt only when what they show changed (or after an action: force), and never under a wallet action in progress:
   *   an open fold, a gene being read, a button being pressed stay as they are */
  walletUsdc = owner ? word(await call(USDC, SP_SEL.balanceOf + owner.slice(2).padStart(64, '0')).catch(() => null)) : null;
  const key = JSON.stringify([owner, V14, V15, stamp, live.on && live.addr, r.spores, r.last, String(walletUsdc)]);
  if (force || (!busy && key !== lastKey)) { lastKey = key; paintFamily(); await paintMine(); }
  paintKin(); /* its own key: never rebuilt for nothing, and it touches no card (so it may run under a wallet action) */
  paintLive();
  if (live.on && live.addr && !live.shown) { const c = cardOf(live.addr); if (c) { live.shown = true; c.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
}

/** 2026-12-02: its account since it was born on this factory, from the USDC logs of Base (spore-ledger.js): its result never counts money it was given */
function accountLine(l) {
  const n = (x) => BigInt(x || 0), r = n(l.result), p = el('p', null, 'note'), parts = ['put in ' + usd(n(l.putIn))];
  if (n(l.giftsIn)) parts.push('family gave it ' + usd(n(l.giftsIn))); if (n(l.giftsOut)) parts.push('it gave ' + usd(n(l.giftsOut))); if (n(l.takenOut)) parts.push('taken out ' + usd(n(l.takenOut)));
  if (n(l.tools)) parts.push('tools ' + (Number(n(l.tools)) / 1e6).toFixed(3)); if (n(l.fees)) parts.push('network fees ' + (Number(n(l.fees)) / 1e6).toFixed(3)); if (n(l.betsOut)) parts.push('bets ' + usd(n(l.betsOut)) + ', back ' + usd(n(l.betsBack))); if (n(l.sold)) parts.push('reads sold ' + (Number(n(l.sold)) / 1e6).toFixed(3));
  p.append(el('b', 'Result ' + (r < 0n ? '−' : '+') + usd(r < 0n ? -r : r) + ' USDC'), document.createTextNode(' · ' + parts.join(' · ')));
  return p;
}
/** 2026-12-02 (Phil: "why can't I connect my wallet?"): an owner must reach their Spores without hatching, so Connect is back at the top */
function paintWho() { $('#connect').hidden = !window.ethereum || !!owner; $('#who').hidden = !owner; $('#who').textContent = owner ? short(owner) : ''; }
/** the wallet, asked once: true when connected on Base (Hatch calls it by itself when no wallet is connected yet) */
async function connectWallet() {
  try {
    [owner] = await eth('eth_requestAccounts', []); owner = low(owner);
    if (!(await onBase())) { owner = null; say('Your wallet is not on Base: switch it to Base, then try again.', true); return false; }
    sayOk('Connected: ' + short(owner)); await load();
    return true;
  } catch (e) { say('Wallet refused: ' + String(e.message || e).slice(0, 120), true); return false; }
}
$('#connect').onclick = () => connectWallet();
/* one-tap amounts inside the factory's bounds (15 / 25 / 50 / 100 USDC when allowed); the field stays the truth */
function paintChips() {
  const box = $('#amountChips'), opts = [15, 25, 50, 100].filter((x) => BigInt(x) * 1000000n >= MIN && BigInt(x) * 1000000n <= MAX);
  const key = opts.join(','); if (box.dataset.k === key) return; box.dataset.k = key;
  box.replaceChildren(...opts.map((x) => { const b = el('button', x + ' USDC', 'amtChip'); b.type = 'button';
    b.onclick = () => { $('#amount').value = String(x); paintAmount(); for (const o of box.children) o.setAttribute('aria-pressed', String(o === b)); }; return b; }));
  box.hidden = !opts.length;
}
/* 2026-11-30 (seen with a test wallet holding 0.01 USDC): the USDC balance is read BEFORE any approve, so a wallet that cannot pay is
 *   told so and never pays gas for an approve followed by a hatch / top-up that reverts. An unreadable balance does not block. */
async function assezUsdc(raw) {
  const bal = word(await call(USDC, SP_SEL.balanceOf + owner.slice(2).toLowerCase().padStart(64, '0')));
  if (bal !== null && bal < raw) throw new Error('Your wallet holds ' + usd(bal) + ' USDC on Base and this needs ' + usd(raw) + ' USDC. Add USDC on Base first: nothing was sent.');
}
/* v1.4: the amount typed, checked against the factory's own bounds; the button says exactly what will be signed */
function paintAmount() {
  const a = amountRaw(), okA = a !== null && MIN !== null && a >= MIN && a <= MAX;
  const fee = okA ? (a * FEEBPS) / 10000n : 0n;
  $('#amountNote').textContent = okA ? usd(fee) + ' USDC buys TBLOCK for the holders\' vault, ' + usd(a - fee) + ' USDC becomes your Spore.' : 'Between ' + usd(MIN) + ' and ' + usd(MAX) + ' USDC.';
  $('#hatch').textContent = okA ? 'Hatch a Spore · ' + usd(a) + ' USDC' : 'Hatch a Spore';
  $('#hatch').disabled = !$('#okRisk').checked || !okA;
}
$('#amount').oninput = () => { if (V14) paintAmount(); };
$('#okRisk').onchange = () => { if (V14) paintAmount(); else $('#hatch').disabled = !$('#okRisk').checked || PRICE === null; };
$('#hatch').onclick = async () => {
  let held = false; /* a hatch in progress holds the cards still (busy) and shows its live status at the top */
  try {
    if (!FACTORY) throw new Error('the Spore factory is not read yet: try again in a moment');
    if (!owner && !(await connectWallet())) return;   /* one button: it connects first when needed, then hatches */
    const amt = V14 ? amountRaw() : PRICE;
    if (amt === null || (V14 && (amt < MIN || amt > MAX))) throw new Error(V14 ? 'type an amount between ' + usd(MIN) + ' and ' + usd(MAX) + ' USDC' : 'the price is not read yet');
    /* from here the live status speaks (the page scrolls to it): the toast stays quiet so it never covers it */
    held = true; busy++; hush = true; toast(''); $('#hatch').disabled = true; liveOn();
    await assezUsdc(amt);
    const allow = word(await call(USDC, spData.allowance(owner, FACTORY)));
    const besoin = allow === null || allow < amt, dHatch = V14 ? spData.hatchAmount(amt) : spData.hatch();
    /* the two steps as before: each simulated, signed, its receipt read */
    const etapes = async () => {
      if (besoin) {
        live.note = 'First confirmation: allow exactly ' + usd(amt) + ' USDC. The hatch comes right after.'; paintLive();
        await send(USDC, spData.approve(FACTORY, amt), 'Allow exactly ' + usd(amt) + ' USDC', () => { live.note = 'Allowance sent, waiting for Base. Then your wallet asks once more, for the hatch.'; paintLive(); });
      }
      live.note = 'Confirm the hatch in your wallet: ' + usd(amt) + ' USDC.'; paintLive();
      return { r: await send(FACTORY, dHatch, 'Hatch a Spore', () => { live.phase = 'sent'; live.note = ''; paintLive(); }) };
    };
    /* 2026-12-09: the exact approve and the hatch in ONE signature when the wallet takes an all-or-nothing batch, and only once the two
     *   were simulated together and accepted (a hatch the chain refuses is never signed); else the two steps */
    const calls = [{ to: USDC, data: spData.approve(FACTORY, amt), value: '0x0' }, { to: FACTORY, data: dHatch, value: '0x0' }];
    let s;
    if (besoin && await sequenceAcceptee(calls)) {
      live.note = 'Confirm in your wallet: allow exactly ' + usd(amt) + ' USDC and hatch, in one signature.'; paintLive();
      s = await enUnOuEtapes({ eth, owner, calls, say: (t) => { live.phase = 'sent'; live.note = t; paintLive(); }, etapes });
    } else s = await etapes();
    if (s.batched && s.confirmed !== true) { live.note = 'Sent in one signature. The chain has not confirmed it yet: your Spore shows here once it does.'; paintLive(); return s; }
    Object.assign(live, { phase: 'mined', note: '', since: Date.now() }); paintLive();
    $('#hatchLive').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const hero = $('#heroSpore'); hero.classList.add('hatching');
    setTimeout(() => { hero.classList.remove('hatching', 'egg'); load(true); }, 3000);
    return s;
  } catch (e) {
    const m = humanErr(e);
    if (live.on && live.phase !== 'mined') { live.err = m; paintLive(); $('#hatchLive').scrollIntoView({ behavior: 'smooth', block: 'start' }); } else say(m, true);
  }
  finally { hush = false; if (held) { busy--; if (V14) paintAmount(); else $('#hatch').disabled = !$('#okRisk').checked || PRICE === null; } }
};

/* a wallet that already allowed this site is read again with no pop-up (eth_accounts never asks); another account chosen in the wallet is followed */
async function follow(list) {
  const a = list && list[0] ? low(list[0]) : null;
  if (busy || a === owner) return;
  const id = a ? await eth('eth_chainId', []).catch(() => null) : null;
  owner = a && id && BigInt(id) === 8453n ? a : null;
  await load(true);
}
if (window.ethereum && window.ethereum.on) window.ethereum.on('accountsChanged', (l) => { follow(l).catch(() => {}); });
load().then(() => (window.ethereum ? eth('eth_accounts', []).then(follow) : null)).catch(() => {});
setInterval(load, 30000);
/* while a Spore of this wallet is hatching or working by itself, the page asks every 5 s (wantFast: FAST_MS at most); not in a hidden tab */
setInterval(() => { if (!document.hidden && wantFast()) load(); }, 5000);
/* the first-visit tour (5 cards, each lights the part it talks about); "seen" is remembered in localStorage by guide-tour.js (try/catch:
 *   a private window shows it again); its "Guide tour" button replays it */
tourDePage({ etapes: TOUR_SPORE, cle: KEY_TOUR_SPORE, nom: 'tour_spore', ancre: '#tourAnchor' });
