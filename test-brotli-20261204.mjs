// Runtime bench: the server serves brotli (when announced and ready), gzip, or the raw bytes, and all three
// decode to the SAME bytes as the file on disk. Usage: node test-brotli-20261204.mjs [baseUrl]
// Bound: proves the files listed in FICHIERS on the server at baseUrl; it cannot prove a file not requested here.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import http from 'node:http';
import https from 'node:https';

const base = process.argv[2] || 'http://localhost:9101';
const FICHIERS = [['/app.html', 'app.html'], ['/fly-brain.js', 'fly-brain.js'], ['/life-block/', 'life-block/index.html']];
let ok = 0, ko = 0;
const verifier = (c, m) => { if (c) ok++; else { ko++; console.log('KO', m); } };

// raw GET (fetch would decode for us and hide which encoding came back)
const get = (p, ae) => new Promise((res, rej) => {
  const u = new URL(p, base);
  (u.protocol === 'https:' ? https : http).get(u, { headers: { 'accept-encoding': ae, 'x-ms-monitor': '1' } }, (r) => {
    const morceaux = []; r.on('data', (d) => morceaux.push(d)); r.on('end', () => res({ st: r.statusCode, h: r.headers, corps: Buffer.concat(morceaux) }));
  }).on('error', rej);
});

// brotli is prepared after startup, in the background: wait until /sante says the pass is finished, max 300 s
const t0 = Date.now();
let pret = false;
let etat = null;
while (Date.now() - t0 < 300000) {
  try { etat = JSON.parse((await get('/sante', 'identity')).corps.toString('utf8')).brotli; } catch { etat = null; }
  if (etat && etat.total > 0 && etat.faits === etat.total) { pret = true; break; }
  await new Promise((r) => setTimeout(r, 3000));
}
console.log('brotli pass', JSON.stringify(etat), 'after', Math.round((Date.now() - t0) / 1000), 's');
verifier(pret, 'brotli pass not finished within 300 s: ' + JSON.stringify(etat));

for (const [p, f] of FICHIERS) {
  const disque = readFileSync(new URL(f, import.meta.url));
  let br = await get(p, 'gzip, deflate, br');
  for (let i = 0; pret && i < 45 && br.h['content-encoding'] !== 'br'; i++) { await new Promise((r) => setTimeout(r, 2000)); br = await get(p, 'gzip, deflate, br'); }
  verifier(br.st === 200 && br.h['content-encoding'] === 'br', p + ' br: encoding=' + br.h['content-encoding']);
  verifier(br.h['content-encoding'] === 'br' && brotliDecompressSync(br.corps).equals(disque), p + ' br body != file on disk');
  verifier(/accept-encoding/i.test(String(br.h.vary || '')), p + ' br: vary accept-encoding missing');
  const gz = await get(p, 'gzip');
  verifier(gz.h['content-encoding'] === 'gzip' && gunzipSync(gz.corps).equals(disque), p + ' gzip-only client did not get gzip of the file');
  // negative witness: "brx" or "abr" is not brotli
  const faux = await get(p, 'gzip, brx');
  verifier(faux.h['content-encoding'] === 'gzip', p + ' "brx" was taken for br: ' + faux.h['content-encoding']);
  const brut = await get(p, 'identity');
  verifier(!brut.h['content-encoding'] && brut.corps.equals(disque), p + ' identity client did not get the raw file');
  if (p === '/app.html') console.log('app.html bytes: br', br.corps.length, 'gzip', gz.corps.length, 'raw', brut.corps.length);
}
// images keep no compression
const img = await get('/icon.png', 'br, gzip');
verifier(img.st === 200 && !img.h['content-encoding'], 'icon.png got encoded: ' + img.h['content-encoding']);

console.log(ok + ' OK, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
