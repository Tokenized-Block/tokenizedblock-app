// 2026-12-06: what agents do with /mcp is counted in the persistent funnel (/api/entonnoir), not only in the volatile
// /sante.naissance.mcp. Pure mapping (etapesMcp) + the server wiring, pinned on the source text.
// Bound: proves the mapping and that the call sits in the /mcp handler; not that Railway's /data volume persists (read live).
import { readFileSync } from 'node:fs';
import { etapesMcp, ETAPES_MCP, OUTILS } from './mcp-tblock.js';

let ok = 0, ko = 0;
const t = (nom, cond) => { if (cond) { ok++; } else { ko++; console.log('FAIL', nom); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

t('initialize from Claude Code -> init + claude',
  eq(etapesMcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'claude-code', version: '2' } } }), ['mcp_init', 'mcp_client_claude']));
t('initialize with no clientInfo -> autre',
  eq(etapesMcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }), ['mcp_init', 'mcp_client_autre']));
t('a caller cannot pick its own step name',
  eq(etapesMcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'mcp_appel_tblock_spores' } } }), ['mcp_init', 'mcp_client_autre']));
t('tools/call on a real tool', eq(etapesMcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'tblock_spores' } }), ['mcp_appel_tblock_spores']));
t('tools/call on an unknown tool', eq(etapesMcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'x; drop' } }), ['mcp_appel_inconnu']));
t('notification counts nothing', eq(etapesMcp({ jsonrpc: '2.0', method: 'notifications/initialized' }), []));
t('garbage counts nothing', eq(etapesMcp(null), []) && eq(etapesMcp([1]), []) && eq(etapesMcp({ id: 1 }), []));
t('tools/list', eq(etapesMcp({ jsonrpc: '2.0', id: 3, method: 'tools/list' }), ['mcp_list']));

// every step the mapping can produce is a declared step (a missing one would be dropped SILENTLY by noterEtapeEntonnoir's caller)
const produits = new Set(['mcp_init', 'mcp_list', 'mcp_ressource', 'mcp_ping', 'mcp_autre', 'mcp_appel_inconnu', 'mcp_client_autre',
  ...OUTILS.map((o) => 'mcp_appel_' + o.name)]);
t('every produced step is declared', [...produits].every((e) => ETAPES_MCP.includes(e)));

const src = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
/* 07/12: the list grew past ETAPES_MCP (page tours, game893): pin it INSIDE the ETAPES_ENTONNOIR list, not as its last line */
const iE = src.indexOf('const ETAPES_ENTONNOIR = [');
const fE = iE < 0 ? -1 : iE + src.slice(iE).search(/\r?\n\];/); /* CRLF-safe (test-tests-portables) */
t('the funnel declares the MCP steps', iE > 0 && fE > iE && src.slice(iE, fE).includes('...ETAPES_MCP,'));
const mcp = src.slice(src.indexOf('naissanceCompteurs.mcp += 1;'), src.indexOf('naissanceCompteurs.mcp += 1;') + 400);
t('the /mcp handler counts each message, probes internal', mcp.includes('for (const e of etapesMcp(msg)) {') && mcp.includes('noterEtapeEntonnoir(e, sondeN);'));
t('/api/etape uses the same counter', src.includes('if (ETAPES_ENTONNOIR.includes(e)) noterEtapeEntonnoir(e, interne);'));

// which software connects: outside inits only, a reduced name, a cap, published in /sante
t('client names: outside only, reduced, capped', src.includes("if (!sondeN && msg && msg.method === 'initialize' && msg.params && msg.params.clientInfo)")
  && src.includes(".replace(/[^a-z0-9._ -]/g, '').slice(0, 40)") && src.includes('Object.keys(clientsMcp).length < 40'));
t('client names published in /sante', src.includes('naissance: { sonde: naissanceSonde, ...naissanceCompteurs, clientsMcp, mcpInconnus },'));
const { MCP_INSTRUCTIONS } = await import('./mcp-tblock.js');
t('instructions point agents to the free first move', MCP_INSTRUCTIONS.includes('START HERE: tblock_practice_roll'));

console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
