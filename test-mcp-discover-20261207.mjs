// 2026-12-07: server/discover (MCP spec 2026-07-28: servers MUST implement it). Live 07/12: 2 outside server/discover calls in 25 min,
// answered -32601 "method not found". Pins: it answers with the versions we REALLY serve (not 2026-07-28: our results were never
// checked against that revision, so a modern client falls back to initialize), our capabilities, serverInfo in _meta, the instructions.
// Bound: shape against the draft spec page as read 07/12; does not prove a given client then proceeds.
import { readFileSync } from 'node:fs';
import { traiterMcp, MCP_VERSIONS, MCP_INSTRUCTIONS, etapesMcp } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const r = await traiterMcp({ jsonrpc: '2.0', id: 'd1', method: 'server/discover', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' } } }, { version: 'game-t' });
const x = r && r.result;
t('server/discover answers a result, not an error', !!x && !r.error);
t('supportedVersions = the versions we serve, 2026-07-28 not claimed', !!x && JSON.stringify(x.supportedVersions) === JSON.stringify(MCP_VERSIONS) && !x.supportedVersions.includes('2026-07-28'));
t('capabilities = the ones initialize gives', !!x && !!x.capabilities.tools && !!x.capabilities.resources && !x.capabilities.prompts);
t('serverInfo in _meta with our version', !!x && x._meta['io.modelcontextprotocol/serverInfo'].version === 'game-t');
t('instructions included', !!x && x.instructions === MCP_INSTRUCTIONS);
t('resultType complete', !!x && x.resultType === 'complete');
t('funnel step mcp_discover', etapesMcp({ method: 'server/discover', id: 1 })[0] === 'mcp_discover');
const { OUTILS } = await import('./mcp-tblock.js');
t('tools/list starts with the free roll, then the no-argument reads', OUTILS.slice(0, 4).map((o) => o.name).join() === 'tblock_practice_roll,tblock_game_state,tblock_spores,tblock_pairs');
t('no tool lost or doubled by the reorder (29 on 08/12: + plan_octet; 28: + plan_skin, + plan_heart; 26 on 07/12: + 2 Life + TAM + plan_spore + 2 Bank + 2 Prediction + BetVault + life_bet, - plan_task, + plan_spin, + plan_lock, + plan_claim)', OUTILS.length === 29 && new Set(OUTILS.map((o) => o.name)).size === 29 && OUTILS.every(Boolean));
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('mcpInconnus keeps the ":" (method:x, tool:y)', s.includes(".replace(/[^a-z0-9._/: -]/g, '').slice(0, 40)"));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
