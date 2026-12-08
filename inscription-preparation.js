// inscription-preparation.js -- preparing a file for FileInscriber: compress in the browser, cut in chunks, plan the transactions, estimate gas.
// 2026-12-08. Numbers from the Base fork bench (D:\tmp\forge-inscriber\scripts\banc-fork.out.json, block 67668209): one full 24575-byte
// chunk = 5,408,569 gas (220.1 gas/byte); WebP 34,026 B in ONE inscribeFile = 7,891,460; 102,400 B = 4 txs, 23,093,540 in all; 1 MiB =
// 23 txs, 234,653,688. Two chunks per tx sit at 64 % of the 2^24 per-tx cap. The estimate here is for SHOWING a price before signing:
// the wallet's own eth_estimateGas is what is paid.
// PURE except preparerImage / fichierDeSon (browser APIs).

import { typeSur } from './inscription-lecture.js';

export const CHUNK = 24575;            // FileInscriber MAX_CHUNK (EIP-170 minus the 0x00 prefix)
export const PAR_TX = 2;               // chunks per transaction (3 measured to fit, 2 keeps a 36 % margin under the cap)
export const LIMITE_V1 = 100 * 1024;   // Phil 08/12: 100 KB in v1
export const LIMITE_DURE = 1024 * 1024; // the contract's hard cap

/** the file cut as the contract stores it */
export function decouper(octets) {
  const out = [];
  for (let i = 0; i < octets.length; i += CHUNK) out.push(octets.subarray(i, i + CHUNK));
  return out;
}
/** the transactions, in order: one inscribeFile when it fits in one tx, else writeChunks by pairs then one inscribe */
export function planTx(taille) {
  const n = Math.ceil(Number(taille) / CHUNK);
  if (!(n > 0) || Number(taille) > LIMITE_DURE) return [];
  if (n <= PAR_TX) return [{ kind: 'inscribeFile', chunks: [...Array(n).keys()] }];
  const out = [];
  for (let i = 0; i < n; i += PAR_TX) out.push({ kind: 'writeChunks', chunks: [...Array(Math.min(PAR_TX, n - i)).keys()].map((k) => i + k) });
  out.push({ kind: 'inscribe', chunks: [] });
  return out;
}
/** gas to show before signing, fit on the bench's 4 runs: 220.1/byte stored, plus ~395k on the one-tx path, or ~120k + ~87k per chunk
 *  (inscribe records every chunk's address) when it takes several txs */
export function gasEstime(taille) {
  const p = planTx(taille); if (!p.length) return 0;
  return Math.ceil(220.1 * taille) + (p.length === 1 ? 395000 : 120000 + 87000 * Math.ceil(taille / CHUNK));
}
/** a price line: gas x the network's price, in ETH and USD; null when a price is unknown (nothing invented) */
export function prix(taille, gasPriceWei, ethUsd) {
  const g = gasEstime(taille); if (!g || !(Number(gasPriceWei) > 0)) return null;
  const eth = (g * Number(gasPriceWei)) / 1e18;
  return { gas: g, txs: planTx(taille).length, eth, usd: Number(ethUsd) > 0 ? eth * Number(ethUsd) : null };
}

/* ---- browser: an image made small enough, then checked like the reader checks it ---- */
const ECHELLES = [1024, 768, 512, 384, 256], QUALITES = [0.8, 0.65, 0.5, 0.35];
/** the attempts, biggest first; pure */
export const essais = () => ECHELLES.flatMap((px) => QUALITES.map((q) => ({ px, q })));
/** File/Blob of an image -> { octets, type, px, q } at most `limite` bytes, WebP when the browser can make it, else JPEG; or { erreur } */
export async function preparerImage(fichier, { limite = LIMITE_V1 } = {}) {
  let bmp; try { bmp = await createImageBitmap(fichier); } catch (_) { return { erreur: 'This file is not an image the browser can open.' }; }
  for (const type of ['image/webp', 'image/jpeg']) {
    for (const { px, q } of essais()) {
      const k = Math.min(1, px / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
      const c = new OffscreenCanvas(w, h); c.getContext('2d').drawImage(bmp, 0, 0, w, h);
      const b = await c.convertToBlob({ type, quality: q });
      if (b.type !== type) break;      // this browser cannot encode it (Safari and WebP): try the next type
      if (b.size > limite) continue;
      const octets = new Uint8Array(await b.arrayBuffer());
      if (typeSur(type, octets) !== type) break;
      return { octets, type, px: Math.max(w, h), q };
    }
  }
  return { erreur: 'Even small, this image stays over ' + Math.round(limite / 1024) + ' KB.' };
}
/** a sound is taken as it is, already compressed: an allowed type whose bytes agree, at most `limite`. No re-encoding in v1. */
export async function fichierDeSon(fichier, { limite = LIMITE_V1 } = {}) {
  const octets = new Uint8Array(await fichier.arrayBuffer()), type = String(fichier.type || '').split(';')[0];
  if (!type.startsWith('audio/') && !type.startsWith('video/')) return { erreur: 'Not a sound or video file.' };
  if (typeSur(type, octets) !== type) return { erreur: 'This file type cannot be inscribed. Use Opus (.webm/.ogg), MP3 or MP4.' };
  if (octets.length > limite) return { erreur: 'This file is ' + Math.ceil(octets.length / 1024) + ' KB; the limit is ' + Math.round(limite / 1024) + ' KB. A short Opus clip fits: 10 s at 24 kbps is about 32 KB.' };
  return { octets, type };
}
