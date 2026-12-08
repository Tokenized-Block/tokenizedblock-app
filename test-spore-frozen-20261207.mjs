/* test-spore-frozen-20261207.mjs -- game923 (Phil: "fais l'affichage du gel"): a Spore vault its contract refuses to trade (AnchorDrift) now says
 *   so on its tile and in tblock_spores, instead of "Waiting to buy" / "Bought" forever.
 *   The rule mirrors AgentVault.sol _anchorChecked (D:/tmp/forge-agentvault/contracts/AgentVault.sol): either TWAP (1800 s or 6 h) more than
 *   MAX_ANCHOR_DRIFT_TICKS (1000) from anchorTick reverts trade(). The witnesses are the two vaults read on chain on 2026-12-07.
 *   DOES NOT PROVE: the live keeper's read (checked on /api/spores after the deploy); the drawing (seen in a browser). An unread tick counts
 *   for nothing: a vault with neither TWAP read is never called frozen (it may still be refused, for another reason). */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + d : '')); } };
const node = () => { const n = { kids: [], style: {}, className: '', setAttribute() {}, append(...k) { n.kids.push(...k); } }; Object.defineProperty(n, 'text', { get: () => (n.textContent || '') + n.kids.map((k) => (typeof k === 'string' ? k : k.text)).join('') }); return n; };
globalThis.document = { createElement: node, createElementNS: node, createTextNode: (x) => x, querySelector: () => null, querySelectorAll: () => [] };
const V = await import('./agent-vault.js');
const L = await import('./spore-look.js');
const M = await import('./mcp-spores.js');

const st = (o) => ({ status: 1, anchored: true, priced: true, longPriced: true, anchorTick: -14091, twapTick: -14091, longTwapTick: -14091, ...o });
/* the contract's limit, read from the library constant the page already mirrors */
t('the limit is the contract\'s 1000 ticks', V.LIMITS.MAX_ANCHOR_DRIFT_TICKS === 1000);
/* W1: 0x44243b (Spore 0x8ecf), state() read 2026-12-07: anchor -14091, 30 min -13069, 6 h -12995 */
const w1 = V.anchorFreeze(st({ twapTick: -13069, longTwapTick: -12995 }));
t('W 0x44243b: frozen, 1096 ticks (its 6 h TWAP)', w1.frozen === true && w1.ticks === 1096, JSON.stringify(w1));
/* W2: 0xb8998c (Spore 0xebaf): anchor -21199, 30 min -19803, its 6 h TWAP NOT readable */
const w2 = V.anchorFreeze(st({ anchorTick: -21199, twapTick: -19803, longPriced: false, longTwapTick: 0 }));
t('W 0xb8998c: frozen on its 30 min TWAP alone (1396), the unread 6 h tick (0) is not used', w2.frozen === true && w2.ticks === 1396, JSON.stringify(w2));
/* W3: 0x0e9834 flagged by the keeper at 516: an alert, not a freeze */
t('W 0x0e9834 at 516 ticks: alerted, NOT frozen', V.anchorAlert(st({ twapTick: -14091 + 516 })).alert === true && V.anchorFreeze(st({ twapTick: -14091 + 516 })).frozen === false);
t('edge: 1000 ticks trades (the contract reverts only ABOVE)', V.anchorFreeze(st({ twapTick: -14091 + 1000, longTwapTick: -14091 - 1000 })).frozen === false);
t('edge: 1001 on the 30 min TWAP alone freezes', V.anchorFreeze(st({ twapTick: -14091 - 1001 })).frozen === true);
t('edge: 1001 on the 6 h TWAP alone freezes', V.anchorFreeze(st({ longTwapTick: -14091 + 1001 })).frozen === true);
t('a paused (2) or stopped (3) vault is not frozen: trade() is not its gate', V.anchorFreeze(st({ status: 2, twapTick: 0 })).frozen === false && V.anchorFreeze(st({ status: 3, twapTick: 0 })).frozen === false);
t('never started (no anchor): not frozen', V.anchorFreeze(st({ anchored: false, twapTick: 0 })).frozen === false);
t('neither TWAP read: not frozen, ticks null (nothing claimed)', (() => { const r = V.anchorFreeze(st({ priced: false, longPriced: false, twapTick: 0, longTwapTick: 0 })); return r.frozen === false && r.ticks === null; })());
t('null state does not throw', V.anchorFreeze(null).frozen === false);

/* the tile */
const sp = (v, extra = {}) => ({ address: '0x' + '1'.repeat(40), revealed: true, picks: [3], cash: '0', vaults: [{ address: '0x' + '4'.repeat(40), status: 1, priced: true, value: '662058', usdc: '141982', ...v }], ...extra });
const tile = (v, o) => L.stockTiles(sp(v), o).tiles[0].state;
t('W tile of 0x44243b (frozen, holds stock): "frozen", not "bought"', tile({ frozen: true }) === 'frozen');
t('the same vault unfrozen: "bought" (unchanged)', tile({ frozen: false }) === 'bought');
t('an old keeper row without the field: unchanged ("bought")', tile({}) === 'bought');
t('a frozen row on a stopped Spore: "stopped" wins', tile({ frozen: true }, { stopped: true }) === 'stopped');
t('a frozen flag on a status-3 vault: "stopped"', tile({ frozen: true, status: 3 }) === 'stopped');
t('its chip says Frozen', L.TILE_WORDS.frozen === 'Frozen');
const box = L.tilesBox(sp({ frozen: true }), ['NVDAc']).text, plain = L.tilesBox(sp({ frozen: false }), ['NVDAc']).text;
t('the card carries the note once a tile is frozen', box.includes(L.FROZEN_NOTE), box);
t('no note when nothing is frozen', !plain.includes('Frozen:'), plain);
t('the note says the cause, that it resumes by itself, that the loss limit still works', /moved more than about 10 %/.test(L.FROZEN_NOTE) && /again by itself/.test(L.FROZEN_NOTE) && /loss limit still works/.test(L.FROZEN_NOTE));
t('the page styles the frozen tile', /\.tile\.frozen/.test(readFileSync(new URL('./spore.html', import.meta.url), 'utf8')));

/* the MCP (tblock_spores) */
const r = M.resumeSpore({ address: '0x' + '8'.repeat(40), vaults: [{ address: '0x' + '4'.repeat(40), status: 1, value: '662058', usdc: '141982', frozen: true }, { address: '0x' + '5'.repeat(40), status: 1, value: '1', usdc: '1', frozen: false }, { address: '0x' + '6'.repeat(40), status: 1, value: '1', usdc: '1' }] });
t('MCP: a frozen vault says frozen + why', r.vaults[0].frozen === true && r.vaults[0].frozenWhy === L.FROZEN_NOTE);
t('MCP: an unfrozen one says false, no why', r.vaults[1].frozen === false && !('frozenWhy' in r.vaults[1]));
t('MCP: not read = null (not false)', r.vaults[2].frozen === null);

/* the keeper wiring: the row it serves carries the field, computed from the state it read */
const K = readFileSync(new URL('./spore-keeper.js', import.meta.url), 'utf8');
t('keeper: reads anchorFreeze(s) per vault and serves frozen + driftTicks', /freeze: anchorFreeze\(s\)/.test(K) && /frozen: !!\(v\.freeze && v\.freeze\.frozen\), driftTicks:/.test(K) && /import \{ decodeState, anchorFreeze[^}]*\} from '\.\/agent-vault\.js'/.test(K));

console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
