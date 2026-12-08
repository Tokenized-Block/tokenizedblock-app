// test-inscription-createur-ancien-20261208.mjs -- the file sheet named a block's creator only within the last 20,000 blocks
// (~11 h): an inscribed block born earlier, absent from the browser's cache, would never show its file. Fix: the server's creation
// index gives the birth block as a HINT; the factory log and tx.from are still read on chain by the client (createurDuJeton
// with fin = hint, 1 block). READ-ONLY on Base. The token and its block are read from the live index, never typed.
import { readFileSync } from 'node:fs';
import { createurDuJeton } from './index-blocks.js';

let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO ' + m + ' ' + String(d ?? '').slice(0, 300)); } };
const NODE = 'https://base-rpc.publicnode.com';
let id = 0; const rpc = async (m, p) => { const j = await (await fetch(NODE, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ms-monitor': '1' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method: m, params: p }) })).json(); if (j.error) throw new Error(j.error.message); return j.result; };

const idx = await (await fetch('https://tokenizedblock.space/api/creations-recentes?depuis=0', { headers: { 'x-ms-monitor': '1' } })).json();
const tete = parseInt(await rpc('eth_blockNumber', []), 16);
const vieux = idx.creations.filter((c) => c.bloc < tete - 30000).slice(0, 2);
t('the live index has blocks born more than 30,000 blocks ago', vieux.length === 2, vieux.length);
for (const c of vieux) {
  const recent = await createurDuJeton({ rpc, token: c.jeton, blocs: 20000 });
  t(c.jeton.slice(0, 12) + ': the old 20,000-block window does not find it (the bug)', !recent.createur, JSON.stringify(recent).slice(0, 120));
  const i = await createurDuJeton({ rpc, token: c.jeton, blocs: 1, fin: c.bloc });
  const tx = i.tx ? await rpc('eth_getTransactionByHash', [i.tx]) : null;
  t(c.jeton.slice(0, 12) + ': with the hint, creator = tx.from of the factory-logged birth', i.createur && i.bloc === c.bloc && tx && tx.from.toLowerCase() === String(i.createur).toLowerCase(), JSON.stringify(i).slice(0, 160));
  const faux = await createurDuJeton({ rpc, token: c.jeton, blocs: 1, fin: c.bloc - 3 });
  t(c.jeton.slice(0, 12) + ': a wrong hint names nobody', !faux.createur);
}
const app = readFileSync('D:/tmp/wt-tblock/app.html', 'utf8');
const f = app.slice(app.indexOf("$('#fFichier').addEventListener('click'"), app.indexOf("$('#fFichier').addEventListener('click'") + 3000);
t('the sheet asks the index only after the window failed, and keeps only a creator found AT the hinted block', /creations-recentes\?depuis=0&jeton=/.test(f) && /i\.bloc === b\) c = \{ createur: i\.createur \}/.test(f) && f.indexOf('blocs: 20000') < f.indexOf('creations-recentes'));
const srv = readFileSync('D:/tmp/wt-tblock/serveur-web.js', 'utf8');
t('the endpoint filters on jeton when given', /\(!seul \|\| jeton === seul\)/.test(srv));
console.log(`inscription-createur-ancien: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
