/* family-gas-panel.js -- the "Family gas" card of spore.html (2026-12-03): a person's own ETH reserve for their Spores' and agents' network fees.
 *   Reads /api/family-gas?who=; the wallet signs fund / withdraw on the contract the server names ONLY when it is the kit's own address.
 *   Every call is simulated first. Nothing is signed by this file. */
import { FAMILY_GAS_KIT as K } from './family-gas-kit.js';
import { selecteur } from './keccak.js';
const low = (x) => String(x == null ? '' : x).toLowerCase(), pad = (a) => low(a).replace(/^0x/, '').padStart(64, '0'), u = (n) => BigInt(n).toString(16).padStart(64, '0');
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = String(x); if (c) e.className = c; return e; };
export const ethText = (wei) => { const v = BigInt(wei), s = (v < 0n ? 0n : v).toString().padStart(19, '0'), f = s.slice(-18, -12).replace(/0+$/, ''); return s.slice(0, -18) + (f ? '.' + f : ''); };
/** "0.001" -> wei; null when it is not an amount between 0.0001 and 0.05 ETH */
export const weiOf = (t) => { const m = /^([0-9]{1,2})(?:[.,]([0-9]{1,18}))?$/.exec(String(t).trim()); if (!m) return null; const w = BigInt(m[1]) * 10n ** 18n + BigInt((m[2] || '').padEnd(18, '0')); return w >= 10n ** 14n && w <= 5n * 10n ** 16n ? w : null; };
export const fundCall = (person, wei) => ({ to: K.address, data: selecteur('fund(address)') + pad(person), value: '0x' + BigInt(wei).toString(16) });
export const ALL = (1n << 256n) - 1n;   /* everything left, even if a charge lands just before */
export const withdrawCall = (person, wei) => ({ to: K.address, data: selecteur('withdraw(uint256,address)') + u(wei) + pad(person), value: '0x0' });
/** what this wallet can add: 0.001, or less when it has less; a little stays in the wallet for its own network fee. null = too little for 0.0001 */
export const suggest = (have) => { const free = BigInt(have) - 2n * 10n ** 13n; for (const t of ['0.001', '0.0005', '0.0002', '0.0001']) if (weiOf(t) <= free) return t; return null; };
/** box = the card; owner = the connected wallet (null hides it) */
export async function paintFamilyGas(box, owner, { req = (method, params) => window.ethereum.request({ method, params }), get = (x) => fetch(x, { cache: 'no-store' }).then((r) => r.json()) } = {}) {
  if (!owner || box.dataset.busy) { if (!owner) box.hidden = true; return; }
  const a = await get('/api/family-gas?who=' + owner).catch(() => null);
  let have = null; try { have = BigInt(await req('eth_getBalance', [owner, 'latest'])); } catch (_) { have = null; }
  if (box.dataset.busy || (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) return;
  if (!a || !a.ok || !a.live || low(a.contract) !== K.address) { box.hidden = true; return; }
  const bal = BigInt(a.balanceWei), owed = BigInt(a.owedWei), say = el('p', '', 'note'), row = el('div', null, 'row'), inp = el('input'), add = el('button', 'Add gas', 'prim'), out = el('button', 'Take it back');
  say.setAttribute('aria-live', 'polite'); inp.value = (have === null ? null : suggest(have)) || '0.001'; inp.inputMode = 'decimal'; inp.setAttribute('aria-label', 'ETH to add'); add.type = out.type = 'button'; out.hidden = bal === 0n;
  const run = (b, plan, done) => { b.onclick = async () => {
    box.dataset.busy = '1'; add.disabled = out.disabled = true;
    try {
      const tx = { from: owner, ...plan() };
      if (low((await req('eth_accounts', []))[0]) !== low(owner)) throw new Error('This wallet changed: reload the page. Nothing was sent.');
      if (BigInt(await req('eth_chainId', [])) !== 8453n) throw new Error('Switch your wallet to Base. Nothing was sent.');
      if (low(await req('eth_getCode', [K.address, 'latest'])) !== low(K.runtime)) throw new Error('The gas account could not be checked. Nothing was sent.');
      if (BigInt(tx.value) > 0n) { const b = BigInt(await req('eth_getBalance', [owner, 'latest'])); if (b <= BigInt(tx.value)) throw new Error('This wallet has ' + ethText(b) + ' ETH on Base: choose less, or add ETH to it first. Nothing was sent.'); }
      await req('eth_call', [tx, 'latest']); say.textContent = 'Confirm in your wallet…';
      const h = await req('eth_sendTransaction', [tx]); say.textContent = 'Sent, waiting for Base…';
      for (let i = 0; i < 45; i++) { await new Promise((k) => setTimeout(k, 2000)); const n = await get('/api/family-gas?who=' + owner + '&fresh=1').catch(() => null); if (n && n.live && BigInt(n.balanceWei) !== bal) { delete box.dataset.busy; inp.blur(); await paintFamilyGas(box, owner, { req, get }); const p = box.querySelector('[aria-live]'); if (p) p.textContent = done; return; } }
      throw new Error('Not seen on Base yet (' + String(h).slice(0, 12) + '…). Look at it in your wallet before you press again.');
    } catch (e) { say.textContent = e && (e.code === 4001 || /user (rejected|denied)|rejected the request/i.test(String(e.message))) ? 'You declined in your wallet: nothing was sent.' : String((e && e.message) || e).slice(0, 220); }
    delete box.dataset.busy; add.disabled = out.disabled = false; }; };
  run(add, () => { const w = weiOf(inp.value); if (w === null) throw new Error('Choose between 0.0001 and 0.05 ETH. Nothing was sent.'); return fundCall(owner, w); }, 'Gas added. Your family goes on.');
  run(out, () => withdrawCall(owner, ALL), 'It is back in your wallet.');
  row.append(inp, add, out);
  box.replaceChildren(el('h2', 'Family gas'), el('p', ethText(bal) + ' ETH', 'gasNow'),
    el('p', 'It pays the network fees of your Spores and your agents, and nobody else’s. At most ' + ethText(a.capWei) + ' ETH a day. Take the rest back whenever you want.', 'note'),
    ...(owed > 0n ? [el('p', ethText(owed) + ' ETH of fees to settle from it.', 'note')] : []),
    ...(a.wait ? [el('p', 'Waiting: ' + a.wait.why + '.', 'note')] : bal === 0n && BigInt(a.starterLeftWei) > 0n ? [el('p', 'Starter credit left: ' + ethText(a.starterLeftWei) + ' ETH.', 'note')] : []), row, say);
  box.hidden = false;
}
