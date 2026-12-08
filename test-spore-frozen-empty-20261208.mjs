/* 2026-12-08 (live, game929): Spore 0x6a7d's vault 0x5af7ae is frozen (6 h drift 1148 ticks) but EMPTY (value 0, usdc 0). Its tile said
 *   "Frozen" with a note promising it unfreezes by itself; the keeper deliberately never re-anchors an empty vault (spore.js vide()), so that
 *   promise was false for it, and nothing in it was stuck. An empty frozen vault now reads like its empty neighbours on the page, and the MCP
 *   keeps the fact (frozen: true) with a why that matches what the keeper does. Bound: pure functions only, no chain, no keeper round. */
const node = () => { const n = { kids: [], style: {}, className: '', setAttribute() {}, append(...k) { n.kids.push(...k); } }; Object.defineProperty(n, 'text', { get: () => (n.textContent || '') + n.kids.map((k) => (typeof k === 'string' ? k : k.text)).join('') }); return n; };
globalThis.document = { createElement: node, createElementNS: node, createTextNode: (x) => x, querySelector: () => null, querySelectorAll: () => [] };
const L = await import('./spore-look.js');
const M = await import('./mcp-spores.js');

let ok = 0, ko = 0;
const t = (name, cond, info) => { if (cond) ok++; else { ko++; console.log('RED  ' + name + (info === undefined ? '' : ' :: ' + String(info).slice(0, 300))); } };

const sp = (v) => ({ address: '0x' + '1'.repeat(40), revealed: true, picks: [3], cash: '1157852', vaults: [{ address: '0x' + '4'.repeat(40), status: 1, priced: true, ...v }] });
const tile = (v) => L.stockTiles(sp(v)).tiles[0].state;

/* the live row of 0x5af7ae, as /api/spores served it at 08:2x UTC */
const live = { value: '0', usdc: '0', frozen: true, driftTicks: 1148, longFrozen: true, restartOk: false };
t('live 0x5af7ae (frozen, empty): not "frozen"', tile(live) !== 'frozen', tile(live));
t('live 0x5af7ae: reads like its empty neighbours ("waiting")', tile(live) === tile({ value: '0', usdc: '0', frozen: false }), tile(live));
t('its card carries no frozen note', !L.tilesBox(sp(live), ['X']).text.includes(L.FROZEN_NOTE));

/* witnesses: a frozen vault that holds anything is still "frozen" */
t('frozen with stock: "frozen"', tile({ value: '662058', usdc: '141982', frozen: true }) === 'frozen');
t('frozen with cash only: "frozen"', tile({ value: '500000', usdc: '500000', frozen: true }) === 'frozen');
t('frozen with 1 raw unit of cash: "frozen" (no dust threshold claimed)', tile({ value: '1', usdc: '1', frozen: true }) === 'frozen');

/* the MCP */
const r = M.resumeSpore({ address: '0x' + '8'.repeat(40), vaults: [
  { address: '0x' + '4'.repeat(40), status: 1, value: '0', usdc: '0', frozen: true },
  { address: '0x' + '5'.repeat(40), status: 1, value: '662058', usdc: '141982', frozen: true }] });
t('MCP: the empty frozen vault keeps the fact frozen: true', r.vaults[0].frozen === true);
t('MCP: its why is not the "unfreezes by itself" note', r.vaults[0].frozenWhy !== L.FROZEN_NOTE, r.vaults[0].frozenWhy);
t('MCP: its why says it is empty and nothing is stuck', /empty/i.test(r.vaults[0].frozenWhy || '') && /nothing/i.test(r.vaults[0].frozenWhy || ''), r.vaults[0].frozenWhy);
t('MCP: a frozen vault holding money keeps the full note', r.vaults[1].frozenWhy === L.FROZEN_NOTE);

console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
