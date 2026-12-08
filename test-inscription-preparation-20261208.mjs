// test-inscription-preparation-20261208.mjs -- chunks, transaction plan and gas estimate against the Base fork bench.
// Bound: the estimate is checked against 4 measured runs (banc-fork.out.json); the browser compression is checked in the preview, not here.
import { readFileSync } from 'node:fs';
import { decouper, planTx, gasEstime, prix, essais, fichierDeSon, CHUNK, LIMITE_V1, LIMITE_DURE } from './inscription-preparation.js';
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO ' + m + ' ' + String(d ?? '')); } };
const banc = JSON.parse(readFileSync('D:/tmp/forge-inscriber/scripts/banc-fork.out.json', 'utf8'));
for (const r of banc.runs) {
  const mesure = r.txGas ? r.txGas.reduce((a, b) => a + b, 0) : r.totalGas, e = gasEstime(r.bytes), ecart = Math.abs(e - mesure) / mesure;
  t('estimate within 0.5 % of the bench (fit on these same 4 runs: in-sample, not a prediction): ' + r.file, ecart < 0.005, e + ' vs ' + mesure + ' (' + (ecart * 100).toFixed(2) + ' %)');
  t('tx count matches the bench: ' + r.file, planTx(r.bytes).length === (r.txs || r.txGas.length), planTx(r.bytes).length);
  t('chunk count matches: ' + r.file, Math.ceil(r.bytes / CHUNK) === r.chunks);
}
const webp = new Uint8Array(readFileSync('D:/tmp/forge-inscriber/test/fixtures/pA-512-q75.webp'));
const parts = decouper(webp);
t('cut keeps every byte in order', parts.length === 2 && parts[0].length === CHUNK && parts.reduce((n, p) => n + p.length, 0) === webp.length && parts[1][0] === webp[CHUNK]);
t('2 chunks = one inscribeFile', JSON.stringify(planTx(2 * CHUNK)) === JSON.stringify([{ kind: 'inscribeFile', chunks: [0, 1] }]));
t('3 chunks = 2 writeChunks + inscribe', JSON.stringify(planTx(2 * CHUNK + 1).map((x) => x.kind)) === '["writeChunks","writeChunks","inscribe"]');
t('every chunk written once', planTx(LIMITE_DURE).flatMap((x) => x.chunks).join() === [...Array(Math.ceil(LIMITE_DURE / CHUNK)).keys()].join());
t('over the hard cap: nothing', planTx(LIMITE_DURE + 1).length === 0 && gasEstime(LIMITE_DURE + 1) === 0 && planTx(0).length === 0);
const p = prix(34026, '6000594', 1447);
t('34 KB price is about 7 cents at the measured gas price', p && p.usd > 0.06 && p.usd < 0.08 && p.txs === 1, JSON.stringify(p));
t('unknown gas price: no price', prix(34026, 0, 1447) === null && prix(34026, '6000594', 0).usd === null);
t('attempts go biggest first', essais()[0].px === 1024 && essais()[0].q === 0.8 && essais().at(-1).px === 256);
const blob = (b, type) => ({ type, arrayBuffer: async () => b.slice().buffer });
const opus = new Uint8Array(readFileSync('D:/tmp/forge-inscriber/test/fixtures/audio10-opus24.webm'));
t('opus fixture accepted as is', (await fichierDeSon(blob(opus, 'audio/webm;codecs=opus'))).type === 'audio/webm');
t('a sound over the limit refused with its size', /KB; the limit is 100 KB/.test((await fichierDeSon(blob(new Uint8Array(LIMITE_V1 + 1).fill(0).map((_, i) => (i < 4 ? [0x1a, 0x45, 0xdf, 0xa3][i] : 0)), 'audio/webm'))).erreur || ''));
t('a wav is refused', /cannot be inscribed/.test((await fichierDeSon(blob(new TextEncoder().encode('RIFF....WAVEfmt '), 'audio/wav'))).erreur || ''));
t('an image is not a sound', /Not a sound/.test((await fichierDeSon(blob(webp, 'image/webp'))).erreur || ''));
console.log(`inscription-preparation: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
