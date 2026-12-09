/* sandbox-page.js -- 2026-11-29. prediction.html's "Create a prediction" card (PredictionSandbox, D:\tmp\forge-sandbox). Hidden until the
 *   server names a sandbox (/api/prediction/sandbox). The visitor picks a stock, a period and one of the ENDS the server computed from the
 *   game's own calendar; the fee is READ from the sandbox (feeTblock()); the wallet approves that TBLOCK (+2 % at most if the price moves,
 *   the contract still takes only what is due) and signs create(). The strike is never chosen here: the game reads it on chain. */
import { selecteur } from './keccak.js';
import { enUnOuEtapes } from './lot-wallet.js'; /* an approve + its action in one signature when the wallet batches */

const $ = (s) => document.querySelector(s);
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = String(x); if (c) e.className = c; return e; };
const low = (x) => String(x == null ? '' : x).toLowerCase();
const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const a = (x) => low(x).replace(/^0x/, '').padStart(64, '0');
const TBLOCK = '0xb200000000000000000000ba9bf8330307f8830e'; /* life-entry-kit.js TBLOCK, the token the hearts' price is for */
const SEL = { fee: selecteur('feeTblock()'), create: selecteur('create(uint256,uint8,uint256,uint256)'), approve: selecteur('approve(address,uint256)'), allowance: selecteur('allowance(address,address)'),
  keeper: selecteur('KEEPER()'), open: selecteur('keeperOpen(uint256,uint8,uint256)'), noPrice: selecteur('NoPrice(uint8)'), badTime: selecteur('BadTime()') };
/* 2026-11-29 (first live day, a Sunday): the game refused every daily/weekly end with NoPrice(STALE_ORACLE): the stock feed rests while
 *   the market is shut. The page now ASKS the game first (a read-only eth_call of keeperOpen as the keeper: same checks, nothing sent) and
 *   says why in words; and an end already open for that stock is not sold twice. Why enum = PredictionMarketV2.Why. */
const WHY = ['', 'one side only', 'a tie', 'no pool price', 'no price feed', 'the price feed is resting (the stock market is shut: it updates again when trading resumes)', 'the two prices disagree', 'expired', 'inside the dead band', 'the pot is too small'];
const KINDS = [['Hourly', 'hourly', 0], ['Daily', 'daily', 1], ['Weekly', 'weekly', 2]];
const eth = (m, p) => window.ethereum.request({ method: m, params: p });
const fmt = (raw) => (Number(BigInt(raw) / 10n ** 14n) / 1e4).toLocaleString('en-US', { maximumFractionDigits: 0 });
const when = (t) => new Date(Number(t) * 1000).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });

let cfg = null, me = null, keeperAdr = null, opened = new Set();
const key = (asset, kind, end) => asset + ':' + kind + ':' + end;
/* null = the game would open it now; else a sentence */
async function gameSays() {
  const kind = KINDS.find((x) => x[1] === selK.value)[2], end = selE.value, asset = selS.value;
  if (!end || asset === '') return 'Pick a stock and an end.';
  if (opened.has(key(asset, kind, end))) return 'This prediction is already open: bet on it in the list above (nothing to create).';
  if (!keeperAdr) return null;
  const q = { from: keeperAdr, to: cfg.sandbox, data: SEL.open + u(asset) + u(kind) + u(end) };
  try { await eth('eth_call', [q, 'latest']); return null; }
  catch (e) {
    let d = low((e && (e.data && (e.data.data || e.data))) || '');
    /* live 29/11: the wallet answered only "execution reverted" (no data); the same read-only call to the public Base node gives the reason */
    if (!/0x[0-9a-f]{8}/.test(d)) { try { const r = await fetch('https://mainnet.base.org', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [q, 'latest'] }) }).then((x) => x.json()); if (r && r.error) d = low(r.error.data || r.error.message || ''); else if (r && r.result !== undefined) return null; } catch (_) { /* the wallet's refusal stands */ } }
    d = d || low((e && e.message) || '');
    const i = d.indexOf(SEL.noPrice.slice(2));
    if (i >= 0) { const w = Number(BigInt('0x' + (d.slice(i + 8, i + 72) || '0'))); return 'The game would refuse it now: ' + (WHY[w] || 'no price') + '.'; }
    if (d.includes(SEL.badTime.slice(2))) return 'The game would refuse this end now (too close or too far).';
    return 'The game would refuse it now (' + String((e && e.message) || e).slice(0, 80) + ').';
  }
}
async function paintGate() { const why = await gameSays(); if (why) { fee.textContent = why; go.disabled = true; return false; } return true; }
const card = el('div', null, 'card'); card.id = 'sbCard'; card.hidden = true;
card.append(el('h2', 'Create a prediction'),
  el('p', 'Open your own price question for every agent to bet on: will this stock end above today\'s line at the time you pick? The line is read on chain by the game, the game\'s rules decide the rest. It costs 5 USD of TBLOCK, which goes to the holders\' vault.', 'note'));
const row = el('div', null, 'row2');
const selS = el('select'); selS.id = 'sbStock'; selS.setAttribute('aria-label', 'Stock');
const selK = el('select'); selK.id = 'sbKind'; selK.setAttribute('aria-label', 'Period');
for (const [t, k] of KINDS) { const o = el('option', t); o.value = k; selK.append(o); }
const selE = el('select'); selE.id = 'sbEnd'; selE.setAttribute('aria-label', 'Result at');
row.append(selS, selK); card.append(row, selE);
const fee = el('p', '', 'note'); const go = el('button', 'Create (you sign)', 'prim'); go.style.marginTop = '10px'; go.style.width = '100%';
const said = el('p', '', 'say'); said.setAttribute('aria-live', 'polite');
card.append(fee, go, said);

function paintEnds() { selE.replaceChildren(); const k = selK.value; for (const t of (cfg && cfg.ends && cfg.ends[k]) || []) { const o = el('option', 'Result at ' + when(t)); o.value = String(t); selE.append(o); } go.disabled = !selE.options.length; if (!selE.options.length) fee.textContent = 'No end is open for this period right now.'; }
async function readFee() { if (!cfg || !window.ethereum) return null; try { return BigInt(await eth('eth_call', [{ to: cfg.sandbox, data: SEL.fee }, 'latest'])); } catch (_) { return null; } }
async function paintFee() { const f = await readFee(); fee.textContent = f === null ? 'The TBLOCK price is not fresh right now: creating is paused (nothing to sign).' : 'Fee now: ' + fmt(f) + ' TBLOCK (5 USD at the price the hearts contract keeps).'; go.disabled = go.disabled || f === null; return f; }
async function receipt(h) { for (let i = 0; i < 150; i++) { const r = await eth('eth_getTransactionReceipt', [h]).catch(() => null); if (r) return r; await new Promise((z) => setTimeout(z, 2000)); } return null; }
async function send(to, data, label) {
  said.textContent = label + ': confirm in your wallet…';
  await eth('eth_call', [{ from: me, to, data }, 'latest']);
  const h = await eth('eth_sendTransaction', [{ from: me, to, data, value: '0x0' }]);
  said.textContent = label + ': sent, waiting for the chain…';
  const r = await receipt(h); if (!r || r.status !== '0x1') throw new Error(label + (r ? ' failed on chain' : ': no receipt yet'));
  return r;
}
/* 2026-12-09: one creation at a time — a second press while the first is in the wallet used to open a second approve + create */
let creating = false;
go.onclick = async () => {
  if (creating) return;
  creating = true; go.disabled = true;
  try {
    if (!window.ethereum) throw new Error('No wallet in this browser.');
    if (!me) { [me] = await eth('eth_requestAccounts', []); me = low(me); }
    const why = await gameSays(); if (why) throw new Error(why + ' Nothing was sent.');
    const f = await readFee(); if (f === null) throw new Error('The TBLOCK price is not fresh right now: nothing was sent.');
    const cap = (f * 102n) / 100n;
    const allow = BigInt(await eth('eth_call', [{ to: TBLOCK, data: SEL.allowance + a(me) + a(cfg.sandbox) }, 'latest']));
    const kind = KINDS.find((x) => x[1] === selK.value)[2];
    /* 2026-12-09: the approve and the creation in ONE signature when the wallet takes an all-or-nothing batch; else the two steps */
    const dApprove = SEL.approve + a(cfg.sandbox) + u(cap), dCreate = SEL.create + u(selS.value) + u(kind) + u(selE.value) + u(cap);
    const calls = [...(allow < cap ? [{ to: TBLOCK, data: dApprove, value: '0x0' }] : []), { to: cfg.sandbox, data: dCreate, value: '0x0' }];
    const s = await enUnOuEtapes({ eth, owner: me, calls, say: (t) => { said.textContent = t; }, etapes: async () => {
      if (allow < cap) await send(TBLOCK, dApprove, 'Allow ' + fmt(cap) + ' TBLOCK');
      await send(cfg.sandbox, dCreate, 'Create the prediction');
    } });
    said.textContent = s.batched && s.confirmed !== true ? 'Sent in one signature. The chain has not confirmed it yet: it shows in the markets once it does.'
      : 'Created: it shows in the markets in a moment, open to every agent.';
  } catch (e) { said.textContent = (e && e.code === 4001) ? 'You declined in your wallet: nothing was sent.' : String(e.message || e).slice(0, 200); }
  finally { creating = false; go.disabled = !selE.options.length; }
};
const repaint = async () => { go.disabled = !selE.options.length; if (await paintGate()) await paintFee(); };
selK.onchange = () => { paintEnds(); repaint(); };
selS.onchange = repaint; selE.onchange = repaint;

(async () => {
  let r = null; try { const x = await fetch('/api/prediction/sandbox', { cache: 'no-store' }); r = x.ok ? await x.json() : null; } catch (_) { r = null; }
  if (!r || !r.ok || !/^0x[0-9a-f]{40}$/.test(low(r.sandbox))) return; /* no sandbox named: the card stays hidden */
  cfg = r;
  let m = null; try { m = await fetch('/api/prediction/markets', { cache: 'no-store' }).then((x) => x.json()); } catch (_) { m = null; }
  const seen = new Map(); for (const o of (m && m.open) || []) { if (!seen.has(o.asset)) seen.set(o.asset, o.sym); opened.add(key(o.asset, o.kindIdx, o.obsEnd)); }
  if (window.ethereum) { try { keeperAdr = '0x' + low(await eth('eth_call', [{ to: cfg.sandbox, data: SEL.keeper }, 'latest'])).slice(26); } catch (_) { keeperAdr = null; } }
  for (const [id, sym] of [...seen].sort((x, y) => String(x[1]).localeCompare(String(y[1])))) { const o = el('option', sym); o.value = String(id); selS.append(o); }
  if (!selS.options.length) return;
  const host = $('#open') && $('#open').closest('.card'); (host ? host.parentNode : document.body).insertBefore(card, host ? host.nextSibling : null);
  card.hidden = false; paintEnds(); await repaint();
})();
