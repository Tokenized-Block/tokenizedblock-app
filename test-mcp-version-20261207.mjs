// 2026-12-07: a 2026-07-28 client that calls inline (no initialize) with its version in params._meta got a legacy-shaped 200.
// The spec (versioning, streamable-http): an unsupported version MUST get 400 + UnsupportedProtocolVersionError (-32022, data.supported,
// data.requested), so the client retries with a version we serve. Pins: only when the BODY _meta names a version we do not serve (a
// header alone never refuses: older clients that work today stay untouched); initialize and server/discover always answer.
// Bound: our reading of the 2026-07-28 pages on 07/12; no real 2026 client was run against it.
import { readFileSync } from 'node:fs';
import { traiterMcp, MCP_VERSIONS } from './mcp-tblock.js';
let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };
const K = 'io.modelcontextprotocol/protocolVersion';
const deps = { version: 't', outils: { tblock_pairs: async () => ({ ok: true, etat: 'PRET' }) } };
const m = (method, v, extra = {}) => traiterMcp({ jsonrpc: '2.0', id: 7, method, params: { ...extra, ...(v ? { _meta: { [K]: v } } : {}) } }, deps);

const r = await m('tools/list', '2026-07-28');
t('unsupported body version -> -32022', !!r.error && r.error.code === -32022 && r.error.message === 'Unsupported protocol version');
t('data lists what we serve and what was asked', JSON.stringify(r.error.data.supported) === JSON.stringify(MCP_VERSIONS) && r.error.data.requested === '2026-07-28');
t('tools/call refused the same way', (await m('tools/call', '2026-07-28', { name: 'tblock_pairs', arguments: {} })).error.code === -32022);
t('a version we serve in _meta passes', !!(await m('tools/list', '2025-06-18')).result);
t('no _meta version passes (legacy)', !!(await m('tools/list', null)).result);
t('server/discover always answers', !!(await m('server/discover', '2026-07-28')).result);
t('initialize always answers', !!(await m('initialize', '2026-07-28')).result);
const s = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('the server sends it as HTTP 400', s.includes('rendreN(rep && rep.error && rep.error.code === -32022 ? 400 : 200, rep);'));
console.log(`${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
