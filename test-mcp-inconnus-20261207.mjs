// 2026-12-07: WHAT outside MCP clients ask for that we do not serve. 07/12 read: 54 'mcp_autre' methods and 2 unknown tool calls,
// names unknown. Pins: outside (not x-ms-monitor) unknown tool names and 'autre' method names are kept in memory, reduced to
// [a-z0-9._/ -], 40 chars, at most 40 kinds, served at /sante.naissance.mcpInconnus.
// Bound: text pins on serveur-web.js; does not prove a live request lands there (read live after deploy).
import { readFileSync } from 'node:fs';
import { etapesMcp } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');

t('etapesMcp still maps an unknown tool to mcp_appel_inconnu',
  etapesMcp({ method: 'tools/call', id: 1, params: { name: 'nope' } })[0] === 'mcp_appel_inconnu');
t('etapesMcp still maps prompts/list to mcp_autre', etapesMcp({ method: 'prompts/list', id: 1 })[0] === 'mcp_autre');
t('a memory map is declared', s.includes('const mcpInconnus = {};'));
t('/sante serves it', s.includes('naissance: { sonde: naissanceSonde, ...naissanceCompteurs, clientsMcp, mcpInconnus },'));
t('outside only, from the funnel step', /if \(!sondeN && \(e === 'mcp_appel_inconnu' \|\| e === 'mcp_autre'\)\)/.test(s));
t('names reduced and capped', s.includes(".replace(/[^a-z0-9._/: -]/g, '').slice(0, 40)") && s.includes('Object.keys(mcpInconnus).length < 40'));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
