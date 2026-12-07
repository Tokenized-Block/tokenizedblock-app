// 2026-12-07: MCP Server Card (SEP-2127, Final) + AI Catalog, so an agent that only knows the domain finds the MCP endpoint.
// Live 07/12: /.well-known/ai-catalog.json and /mcp/server-card were 404. Pins: the card has the v1 schema and its 4 required fields,
// description <= 100, a reverse-DNS name with one slash, a streamable-http remote at /mcp listing the SAME versions server/discover
// lists, and the SAME version as serverInfo; the catalog points at the card with the card media type; the server routes both.
// Bound: shape against schema.json of modelcontextprotocol/experimental-ext-server-card read 07/12; does not prove a client uses it.
import { readFileSync } from 'node:fs';
import { carteServeur, catalogueIa, traiterMcp, MCP_VERSIONS } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };

const c = carteServeur('20261207-gameX');
t('v1 schema', c.$schema === 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json');
t('required fields', ['$schema', 'description', 'name', 'version'].every((k) => typeof c[k] === 'string' && c[k].length > 0));
t('description <= 100', c.description.length <= 100);
t('name reverse-DNS, one slash, = the registry name', /^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/.test(c.name) && c.name === 'io.github.philpof102-svg/tokenizedblock');
t('remote: streamable-http at /mcp', c.remotes.length === 1 && c.remotes[0].type === 'streamable-http' && c.remotes[0].url === 'https://tokenizedblock.space/mcp');
const d = await traiterMcp({ jsonrpc: '2.0', id: 1, method: 'server/discover' }, { version: '20261207-gameX' });
t('versions = server/discover', JSON.stringify(c.remotes[0].supportedProtocolVersions) === JSON.stringify(d.result.supportedVersions)
  && JSON.stringify(d.result.supportedVersions) === JSON.stringify(MCP_VERSIONS));
t('version = serverInfo version', c.version === d.result._meta['io.modelcontextprotocol/serverInfo'].version);
const k = catalogueIa();
t('catalog points at the card', k.specVersion === '1.0' && k.entries.length === 1 && k.entries[0].type === 'application/mcp-server-card+json'
  && k.entries[0].url === 'https://tokenizedblock.space/mcp/server-card' && /^urn:air:tokenizedblock\.space:mcp:/.test(k.entries[0].identifier));
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('server routes /mcp/server-card with the card media type', s.includes("if (chemin === '/mcp/server-card' && (req.method === 'GET' || req.method === 'HEAD'))")
  && s.includes("'content-type': 'application/mcp-server-card+json'"));
t('server routes /.well-known/ai-catalog.json with the catalog media type', s.includes("if (chemin === '/.well-known/ai-catalog.json' && (req.method === 'GET' || req.method === 'HEAD'))")
  && s.includes("'content-type': 'application/ai-catalog+json'"));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
