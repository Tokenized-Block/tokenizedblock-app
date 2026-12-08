// inscription-lecture.js -- reading back a file inscribed on Base (FileInscriber, D:\tmp\forge-inscriber) and playing it SAFELY.
// 2026-12-08 (Phil: a file births a block that carries it; "yes, iframe sandbox"). Security review of the same day (adversarial):
//   - the trusted link starts from the BLOCK: its extraMetadata("inscription") = "eip155:8453:<FI>:<fileHash>", FI pinned here, and the
//     inscription must be idOf(block creator, hash): an id's order and an inscription's `token` field prove nothing;
//   - the bytes are public and anyone can inscribe anything: they are played ONLY inside a sandboxed iframe WITHOUT allow-same-origin
//     (an opaque origin: no access to this app's storage, where agent keys live), from a Blob with an EXPLICIT allowlisted type, in
//     <img>/<audio>/<video> only. Never SVG/HTML/XML. Magic bytes must agree with the declared type (a quality guard: a polyglot can
//     pass it; the sandbox is the security boundary).
// PURE except lecteurIsole() (DOM). No network here: the caller reads the chain (eth_call / eth_getCode at latest, no archive).

import { keccak256Hex } from './keccak.js';

/* the FileInscriber this app trusts. null until Phil deploys it from his own wallet: no inscription is read before (feature off) */
export const INSCRIPTION_FI = null;
export const INSCRIPTION_CHAIN = 8453;
export const INSCRIPTION_KEY = 'inscription';
/* the contract's own allowlist (FileInscriber.isAllowedMime), the only types ever handed to a Blob */
export const TYPES_PERMIS = Object.freeze(['image/webp', 'image/jpeg', 'image/png', 'image/avif', 'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'video/mp4', 'video/webm']);
/* FileInscriber selectors, from forge's methodIdentifiers (out/FileInscriber.sol/FileInscriber.json), never typed from memory */
export const SEL_FI = Object.freeze({ chunks: '0x5a2bc22d', idOf: '0xc5104d25', inscription: '0x968c15de', rightsText: '0x26aa53de', fileOf: '0x14ab58fe' });

const ADR = /^0x[0-9a-f]{40}$/;

/** "eip155:8453:<FI>:<fileHash>" -> { fi, hash } only when it is EXACTLY that form, on Base, at the pinned FI; anything else -> null */
export function lireRef(meta, fiEpingle = INSCRIPTION_FI) {
  const m = /^eip155:(\d+):(0x[0-9a-fA-F]{40}):(0x[0-9a-fA-F]{64})$/.exec(String(meta == null ? '' : meta));
  if (!m || Number(m[1]) !== INSCRIPTION_CHAIN) return null;
  const fi = m[2].toLowerCase(), hash = m[3].toLowerCase();
  if (!fiEpingle || !ADR.test(String(fiEpingle).toLowerCase()) || fi !== String(fiEpingle).toLowerCase()) return null;
  return { fi, hash };
}

const a = (b, i, s) => s.split('').every((c, k) => b[i + k] === c.charCodeAt(0));
/** the container its first bytes show: 'png' | 'jpeg' | 'webp' | 'avif' | 'mp4' | 'webm' | 'ogg' | 'mp3' | null */
export function familleDesOctets(b) {
  if (!(b instanceof Uint8Array) || b.length < 4) return null;
  if (b[0] === 0x89 && a(b, 1, 'PNG') && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 12 && a(b, 0, 'RIFF') && a(b, 8, 'WEBP')) return 'webp';
  if (b.length >= 12 && a(b, 4, 'ftyp')) return a(b, 8, 'avif') || a(b, 8, 'avis') ? 'avif' : 'mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  if (a(b, 0, 'OggS')) return 'ogg';
  if (a(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'mp3';
  return null;
}
const FAMILLE = Object.freeze({ 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp', 'image/avif': 'avif', 'audio/mp4': 'mp4', 'video/mp4': 'mp4',
  'audio/webm': 'webm', 'video/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3' });
/** the type the Blob gets: the declared one, only if allowlisted AND its bytes show that container; else null (nothing is played) */
export function typeSur(declare, octets) {
  const t = String(declare || '');
  return TYPES_PERMIS.includes(t) && FAMILLE[t] === familleDesOctets(octets) ? t : null;
}
/** the element that plays it: 'img' | 'audio' | 'video' | null */
export const balise = (t) => (TYPES_PERMIS.includes(t) ? t.split('/')[0].replace('image', 'img') : null);

/** the chunks' runtime codes ('0x00' + bytes each, eth_getCode at latest) -> the file; null if one is not a FileInscriber chunk */
export function assembler(codes) {
  if (!Array.isArray(codes) || !codes.length) return null;
  const parts = [];
  for (const c of codes) {
    const h = String(c || '').toLowerCase();
    if (!/^0x00([0-9a-f]{2})*$/.test(h) || h.length < 6) return null;
    const p = new Uint8Array((h.length - 4) / 2);
    for (let i = 0; i < p.length; i++) p[i] = parseInt(h.slice(4 + 2 * i, 6 + 2 * i), 16);
    parts.push(p);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
/** the bytes are the inscribed file: exact size and keccak256 */
export function verifier(octets, { fileHash, size }) {
  return octets instanceof Uint8Array && Number(size) === octets.length && keccak256Hex(octets) === String(fileHash || '').toLowerCase();
}

/** the rights declaration as plain text: tolerant UTF-8, bidi overrides and control characters removed (shown with textContent) */
export function texteDroits(octetsOuTexte) {
  const s = typeof octetsOuTexte === 'string' ? octetsOuTexte : new TextDecoder('utf-8', { fatal: false }).decode(octetsOuTexte || new Uint8Array());
  return s.replace(/[\u202a-\u202e\u2066-\u2069\u200e\u200f\u061c]/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, 2048);
}

/* the player document: its own CSP (no network, blob: media only), it takes ONE message from its parent and plays it */
export const LECTEUR_CSP = "default-src 'none'; img-src blob:; media-src blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'";
export function srcdocLecteur() {
  return '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + LECTEUR_CSP + '">'
    + '<style>html,body{margin:0;background:#000;height:100vh;overflow:hidden;display:flex;align-items:center;justify-content:center}'
    + 'img,video{max-width:100vw;max-height:100vh;object-fit:contain}audio{width:calc(100vw - 16px)}</style>'
    + '<script>(function(){var T=' + JSON.stringify(TYPES_PERMIS) + ',done=0;addEventListener("message",function(e){'
    + 'if(done||e.source!==parent||!e.data||!(e.data.buf instanceof ArrayBuffer)||T.indexOf(e.data.type)<0)return;done=1;'
    + 'var u=URL.createObjectURL(new Blob([e.data.buf],{type:e.data.type})),k=e.data.type.split("/")[0],el=document.createElement(k==="image"?"img":k);'
    + 'if(k!=="image"){el.controls=true;el.preload="metadata";}el.src=u;if(k==="image")el.alt="";document.body.appendChild(el);});})();</scr' + 'ipt>';
}
/** DOM: an isolated player in `box` for verified bytes of an allowlisted type. sandbox="allow-scripts" only: opaque origin, no
 *  same-origin, no popups, no top navigation, no forms. Returns the iframe, or null when the type is not safe (nothing is played). */
export function lecteurIsole(box, octets, type) {
  if (!box || !(octets instanceof Uint8Array) || !TYPES_PERMIS.includes(type)) return null;
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts');
  f.setAttribute('referrerpolicy', 'no-referrer');
  f.setAttribute('title', 'Inscribed file');
  f.className = 'inscriptionLecteur';
  const buf = octets.slice().buffer;
  f.addEventListener('load', () => { try { f.contentWindow.postMessage({ buf, type }, '*', [buf]); } catch (_) { /* nothing is played */ } }, { once: true });
  f.srcdoc = srcdocLecteur();
  box.append(f);
  return f;
}
