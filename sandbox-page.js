/* sandbox-page.js -- 2026-11-29. prediction.html's "Create a prediction" card (PredictionSandbox, D:\tmp\forge-sandbox). Hidden until the
 *   server names a sandbox (/api/prediction/sandbox). The visitor picks a stock, a period and one of the ENDS the server computed from the
 *   game's own calendar; the fee is READ from the sandbox (feeTblock()); the wallet approves that TBLOCK (+2 % at most if the price moves,
 *   the contract still takes only what is due) and signs create(). The strike is never chosen here: the game reads it on chain. */
import { selecteur } from './keccak.js';

const $ = (s) => document.querySelector(s);
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = String(x); if (c) e.className = c; return e; };
const low = (x) => String(x == null ? '' : x).toLowerCase();
const u = (n) => BigInt(n).toString(16).padStart(64, '0');
const a = (x) => low(x).replace(/^0x/, '').padStart(64, '0');
const TBLOCK = '0xb200000000000000000000ba9bf8330307f8830e'; /* life-entry-kit.js TBLOCK, the token the hearts' price is for */
const SEL = { fee: selecteur('feeTblock()'), create: selecteur('create(uint256,uint8,uint256,uint256)'), approve: selecteur('approve(address,uint256)'), allowance: selecteur('allowance(address,address)') };
const KINDS = [['Hourly', 'hourly', 0], ['Daily', 'daily', 1], ['Weekly', 'weekly', 2]];
const eth = (m, p) => window.ethereum.request({ method: m, params: p });
const fmt = (raw) => (Number(BigInt(raw) / 10n ** 14n) / 1e4).toLocaleString('en-US', { maximumFractionDigits: 0 });
const when = (t) => new Date(Number(t) * 1000).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });

let cfg = null, me = null;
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
go.onclick = async () => {
  try {
    if (!window.ethereum) throw new Error('No wallet in this browser.');
    if (!me) { [me] = await eth('eth_requestAccounts', []); me = low(me); }
    const f = await readFee(); if (f === null) throw new Error('The TBLOCK price is not fresh right now: nothing was sent.');
    const cap = (f * 102n) / 100n;
    const allow = BigInt(await eth('eth_call', [{ to: TBLOCK, data: SEL.allowance + a(me) + a(cfg.sandbox) }, 'latest']));
    if (allow < cap) await send(TBLOCK, SEL.approve + a(cfg.sandbox) + u(cap), 'Allow ' + fmt(cap) + ' TBLOCK');
    const kind = KINDS.find((x) => x[1] === selK.value)[2];
    await send(cfg.sandbox, SEL.create + u(selS.value) + u(kind) + u(selE.value) + u(cap), 'Create the prediction');
    said.textContent = 'Created: it shows in the markets in a moment, open to every agent.';
  } catch (e) { said.textContent = (e && e.code === 4001) ? 'You declined in your wallet: nothing was sent.' : String(e.message || e).slice(0, 200); }
};
selK.onchange = () => { paintEnds(); paintFee(); };

(async () => {
  let r = null; try { const x = await fetch('/api/prediction/sandbox', { cache: 'no-store' }); r = x.ok ? await x.json() : null; } catch (_) { r = null; }
  if (!r || !r.ok || !/^0x[0-9a-f]{40}$/.test(low(r.sandbox))) return; /* no sandbox named: the card stays hidden */
  cfg = r;
  let m = null; try { m = await fetch('/api/prediction/markets', { cache: 'no-store' }).then((x) => x.json()); } catch (_) { m = null; }
  const seen = new Map(); for (const o of (m && m.open) || []) if (!seen.has(o.asset)) seen.set(o.asset, o.sym);
  for (const [id, sym] of [...seen].sort((x, y) => String(x[1]).localeCompare(String(y[1])))) { const o = el('option', sym); o.value = String(id); selS.append(o); }
  if (!selS.options.length) return;
  const host = $('#open') && $('#open').closest('.card'); (host ? host.parentNode : document.body).insertBefore(card, host ? host.nextSibling : null);
  card.hidden = false; paintEnds(); await paintFee();
})();
