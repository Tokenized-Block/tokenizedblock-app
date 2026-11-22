/* test-fly-reglages-20261122.mjs — the fly's saved limits survive a reload (agent review 2026-11-22, measured: a 2 % auto-stop and a
 * 100 USDC 24 h cap came back as the page defaults 5 % / 20). BEHAVIOUR: fly-brain.js's own autoLoad() run on a stored state; and its
 * storeSafely() on a full storage frees the app's rebuildable caches before any fly memory, never a key.
 * DOES NOT PROVE: the page wiring (fields filled from settings, fly-brain.js:535) in a browser. */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const src = readFileSync(new URL('./fly-brain.js', import.meta.url), 'utf8');
/* autoLoad */
{
  const body = src.slice(src.indexOf('function autoLoad() {'), src.indexOf('/* this site\'s storage is shared'));
  const store = {}, ls = { getItem: (k) => (k in store ? store[k] : null) };
  const autoLoad = new Function('localStorage', 'ADDR_RE', 'AUTO_KEY', 'STOCKS', body + '; return autoLoad;')(ls, /^0x[0-9a-f]{40}$/, 'K', []);
  store.K = JSON.stringify({ key: '0x' + '1'.repeat(64), address: '0x' + '2'.repeat(40), settings: { budget: 5, cap: 5, day: 10, vol: 100, loss: 2 } });
  const s = autoLoad().settings;
  t('the 24 h volume cap and the auto-stop % survive a reload (100 / 2)', s.vol === 100 && s.loss === 2, JSON.stringify(s));
  store.K = JSON.stringify({ key: '0x' + '1'.repeat(64), address: '0x' + '2'.repeat(40), settings: { vol: -1, loss: 'x' } });
  const b = autoLoad().settings;
  t('a bad stored value is dropped (the field keeps its own), never used', b.vol === undefined && b.loss === undefined);
}
/* storeSafely */
{
  const body = src.slice(src.indexOf('function storeSafely(key, value) {'), src.indexOf('function storageUsedKb()'));
  const mk = (keys, plein) => { const m = new Map(keys.map((k) => [k, '{"at":1}'])); return { m, get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => m.delete(k), setItem: (k, v) => { if (plein()) { const e = new Error('q'); e.name = 'QuotaExceededError'; throw e; } m.set(k, v); } }; };
  const run = (ls) => new Function('localStorage', 'memKey', 'current', body + '; return storeSafely;')(ls, (s) => 'fly-brain-memory-v1-' + s, { symbol: 'AAA' })('fly-auto-wallet-v1', '{"key":1}');
  const ls = mk(['fly-brain-memory-v1-BBB', 'tb-rpc-immuable-v1', 'block-agent-v1-x', 'tb-reglages'], () => ls.m.has('tb-rpc-immuable-v1'));
  const r = run(ls);
  t('full storage: the RPC cache goes first, the wallet is saved, the other fly memories and every key stay', r.ok && ls.m.has('fly-auto-wallet-v1') && ls.m.has('fly-brain-memory-v1-BBB') && ls.m.has('block-agent-v1-x') && ls.m.has('tb-reglages') && !ls.m.has('tb-rpc-immuable-v1'), JSON.stringify(r));
}
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
