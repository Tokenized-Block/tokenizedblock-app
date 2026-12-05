/* test-betvault-legacy-20261205.mjs -- after the V3 switch, the 24/7 card shows the owner's vault of the PREVIOUS game while it holds USDC
 *   (Phil 05/12: 0xb991 held 1.058 USDC of refunds and the page showed nothing). Runs the REAL betvault-page.js in node: the wallet is a
 *   read-only shim that forwards eth_call to Base mainnet and THROWS on any send; /api/prediction/betvault is the live shape + `legacy`.
 *   Proves: the box appears with the live balance for an owner who has an old vault, stays hidden for one who has none, and without
 *   `legacy` (old server); the withdraw targets withdrawAll() on the old vault. DOES NOT PROVE: the signature itself (Phil's wallet). */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? '\n      ' + String(d).slice(0, 300) : '')); } };
const RPC = 'https://mainnet.base.org';
const rpc = async (method, params) => { for (let k = 0; k < 6; k++) { const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).then((x) => x.json()).catch(() => ({})); if (r.result !== undefined) return r.result; if (r.error) throw new Error(r.error.message); await new Promise((z) => setTimeout(z, 1500)); } throw new Error('rpc'); };
const LIVE = await fetch('https://tokenizedblock.space/api/prediction/betvault', { headers: { 'x-ms-monitor': '1' } }).then((r) => r.json());
const LEGACY = { factory: '0xa1ec457eb5720c9efcc7eebc842034c22f08ddc6', game: '0x2d61d09e1ea8bf9892c3ea038892348ffb6cc989' };
async function run({ account, legacy = LEGACY }) {
  const els = new Map(), sends = [];
  const el = (s) => { if (!els.has(s)) els.set(s, { textContent: '', hidden: true, disabled: false, value: '', open: false, className: '', style: {}, dataset: {}, get ownerDocument() { return globalThis.document; }, children: [], href: '', classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {}, removeAttribute() {}, getAttribute: () => null, appendChild(c) { this.children.push(c); }, append() {}, replaceChildren() {}, prepend() {}, remove() {}, scrollIntoView() {}, closest: () => null, querySelector: () => null, focus() {}, querySelectorAll: () => [], addEventListener() {} }); return els.get(s); };
  globalThis.document = { querySelector: el, querySelectorAll: () => [], createElement: () => el('#x' + Math.random()), createTextNode: (s) => ({ textContent: s }), createElementNS: () => el('#ns' + Math.random()), visibilityState: 'visible', activeElement: null, addEventListener() {}, documentElement: el('html'), body: el('body') };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.window = globalThis; globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
  globalThis.requestAnimationFrame = (f) => setTimeout(f, 0);
  globalThis.ethereum = { request: async ({ method, params }) => {
    if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [account];
    if (method === 'eth_chainId') return '0x2105';
    if (method === 'eth_sendTransaction') { sends.push(params[0]); throw new Error('test: no send'); }
    return rpc(method, params);
  } };
  const realFetch = globalThis.__realFetch || (globalThis.__realFetch = globalThis.fetch);
  globalThis.fetch = async (u, o) => { const s = String(u);
    if (s.startsWith('/api/prediction/betvault')) return { ok: true, json: async () => ({ ...LIVE, legacy }) };
    if (s.startsWith('/')) return { ok: false, json: async () => null };
    return realFetch(u, o); };
  await import('./betvault-page.js?run=' + Math.random());
  for (let i = 0; i < 40 && (el('#bvOld').hidden && !el('#bvOldText').textContent) && !el('#bvState').textContent; i++) await new Promise((z) => setTimeout(z, 500));
  await new Promise((z) => setTimeout(z, 6000));
  return { el, sends };
}
const VAULT = '0xb991e2bc78bbb5a5105b522ef4aab69517b5b740';
const bal = Number(BigInt(await rpc('eth_call', [{ to: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', data: '0x70a08231' + VAULT.slice(2).padStart(64, '0') }, 'latest']))) / 1e6;
t('live: /api/prediction/betvault names the V3 factory (the card reads it)', /^0x[0-9a-f]{40}$/.test(String(LIVE.factory).toLowerCase()) && String(LIVE.factory).toLowerCase() !== LEGACY.factory);
{ const p = await run({ account: '0x264496cc303f8dbe49a241ea84cd42be8392bc80' });
  if (bal > 0) t('owner 0x2644 (old vault ' + VAULT + ', ' + bal + ' USDC): the box shows, with the balance', !p.el('#bvOld').hidden && p.el('#bvOldText').textContent.includes('holds ' + String(bal) + ' USDC'), p.el('#bvOldText').textContent + ' | state ' + p.el('#bvState').textContent + ' | say ' + p.el('#bvSay').textContent + ' | box hidden ' + p.el('#bvBox').hidden + ' | card hidden ' + p.el('#bvCard').hidden);
  else t('owner 0x2644: its old vault is empty now (withdrawn): the box stays hidden', p.el('#bvOld').hidden);
  if (bal > 0) { await p.el('#bvOldWithdraw').onclick(); await new Promise((z) => setTimeout(z, 3000));
    t('withdraw: simulated then sent to the OLD vault, withdrawAll() (the shim refuses the send)', p.sends.length === 1 && String(p.sends[0].to).toLowerCase() === VAULT && p.sends[0].data === '0x853828b6', JSON.stringify(p.sends)); } }
{ const p = await run({ account: '0x' + '7'.repeat(40) });
  t('a wallet with no old vault: the box stays hidden', p.el('#bvOld').hidden && !p.el('#bvOldText').textContent); }
{ const p = await run({ account: '0x264496cc303f8dbe49a241ea84cd42be8392bc80', legacy: null });
  t('a server that names no legacy factory: the box stays hidden', p.el('#bvOld').hidden); }
const S = readFileSync('serveur-web.js', 'utf8');
t('server: legacy = the previous factory and game, only after a switch', S.includes('legacy: JEU.factoryLegacy && JEU.legacy ? { factory: JEU.factoryLegacy.address, game: JEU.legacy.address } : null'));
/* the exact-amount formatter, on its own (pure copy of the page's two lines) */
{ const J = readFileSync('betvault-page.js', 'utf8');
  t('page: the amount is exact, never cut at 2 decimals', J.includes("exact = (s.slice(0, -6) + '.' + s.slice(-6)).replace(/0+$/, '').replace(/\\.$/, '')") && !J.includes("holds ' + fmtUsdc(bal)"));
  const ex = (bal) => { const s = bal.toString().padStart(7, '0'); return (s.slice(0, -6) + '.' + s.slice(-6)).replace(/0+$/, '').replace(/\.$/, ''); };
  t('exact: 1058000 -> 1.058, 1000000 -> 1, 50 -> 0.00005, 10500000 -> 10.5', ex(1058000n) === '1.058' && ex(1000000n) === '1' && ex(50n) === '0.00005' && ex(10500000n) === '10.5'); }
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
