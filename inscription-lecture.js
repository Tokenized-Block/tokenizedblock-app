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
export const INSCRIPTION_FI = '0x41c6abafa25e078d132ded2ae4770f6ba98da223'; // FileInscriber, deployed by tx 0xfaf87927fbfc463f489d7eba6b3185c57cbafe1f12d35774e3c4ca2a26a1034b (block 67703327), runtime checked against the forge artifact on 2 nodes
export const INSCRIPTION_CHAIN = 8453;
export const INSCRIPTION_KEY = 'inscription';
/* the contract's own allowlist (FileInscriber.isAllowedMime), the only types ever handed to a Blob */
export const TYPES_PERMIS = Object.freeze(['image/webp', 'image/jpeg', 'image/png', 'image/avif', 'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'video/mp4', 'video/webm']);
/* FileInscriber selectors, from forge's methodIdentifiers (out/FileInscriber.sol/FileInscriber.json), never typed from memory */
export const SEL_FI = Object.freeze({ chunks: '0x5a2bc22d', idOf: '0xc5104d25', inscription: '0x968c15de', rightsText: '0x26aa53de', fileOf: '0x14ab58fe', count: '0x06661abd' });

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

/** inscription(uint256) return (flat: inscriber, inscribedAt, size, fileHash, rightsHash, rights, token, string mime, address[] chunks)
 *  -> { inscriber, at, size, fileHash, rights, mime, chunks } or null when the shape is not that */
export function decoderInscription(ret) {
  const h = String(ret || '').replace(/^0x/, '').toLowerCase();
  if (!/^[0-9a-f]*$/.test(h) || h.length < 64 * 11) return null;
  const w = (k) => h.slice(64 * k, 64 * (k + 1)), n = (x) => parseInt(x, 16), at = (o) => o * 2;
  const oM = n(w(7)), oC = n(w(8));
  if (!(oM >= 288 && oC >= 288) || at(oM) + 64 > h.length || at(oC) + 64 > h.length) return null;
  const lm = n(h.slice(at(oM), at(oM) + 64)), lc = n(h.slice(at(oC), at(oC) + 64));
  if (lm > 64 || lc < 1 || lc > 43 || at(oM) + 64 + 2 * lm > h.length || at(oC) + 64 + 64 * lc > h.length) return null;
  const mime = new TextDecoder().decode(Uint8Array.from((h.slice(at(oM) + 64, at(oM) + 64 + 2 * lm).match(/../g) || []).map((b) => parseInt(b, 16))));
  const chunks = []; for (let i = 0; i < lc; i++) chunks.push('0x' + h.slice(at(oC) + 64 + 64 * i + 24, at(oC) + 128 + 64 * i));
  return { inscriber: '0x' + w(0).slice(24), at: n(w(1)), size: n(w(2)), fileHash: '0x' + w(3), rights: '0x' + w(5).slice(24), mime, chunks };
}

/** a block's creator found from the chain alone, for a block born too long ago for the recent scans: the inscriptions carrying
 *  `hash` (newest first, at most `maxIds` read) give candidate inscribers and their time; the block's factory birth log is looked for
 *  from that time on (`fenetre` blocks, Base = 2 s a block) and its tx.from (createurDuJeton) must BE that inscriber.
 *  Bound: a birth signed more than `fenetre` blocks (1 day) after its inscription is not found; the app births right after.
 *  -> { createur, id } or null (not found, said as such by the caller; a node that fails throws) */
export async function createurParInscription({ rpc, bloc, hash, fi = INSCRIPTION_FI, createurDuJeton, maxIds = 200, fenetre = 43200 }) {
  const w = (h) => String(h).toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const appel = (data) => rpc('eth_call', [{ to: fi, data }, 'latest']);
  const n = BigInt(await appel(SEL_FI.count));
  const tete = await rpc('eth_getBlockByNumber', ['latest', false]);
  const hNum = parseInt(tete.number, 16), hTs = parseInt(tete.timestamp, 16);
  const H = String(hash).toLowerCase();
  for (let id = n, lus = 0; id >= 1n && lus < maxIds; id--, lus++) {
    const r = String(await appel(SEL_FI.inscription + w('0x' + id.toString(16))) || '');
    const mot = (k) => r.slice(2 + 64 * k, 2 + 64 * (k + 1));
    if (('0x' + mot(3)) !== H) continue;
    const inscriber = '0x' + mot(0).slice(24), quand = parseInt(mot(1), 16);
    const debut = Math.max(0, hNum - Math.ceil(Math.max(0, hTs - quand) / 2) - 100);
    const fin = Math.min(hNum, debut + fenetre);
    const i = await createurDuJeton({ rpc, token: bloc, blocs: fin - debut, fin });
    if (i && i.createur && String(i.createur).toLowerCase() === inscriber) return { createur: inscriber, id };
  }
  return null;
}

/** a block's file, read live: its link (extraMetadata) -> the creator's inscription (idOf) -> the chunks (eth_getCode at latest) ->
 *  size + keccak -> a type the reader plays. `createur` = the block's creator from its BIRTH record, never the router or `token`.
 *  -> { ok: true, octets, type, ... } or { ok: false, pourquoi } (no link: aucun = true) */
export async function lireFichierDuBloc({ rpc, bloc, createur, fi = INSCRIPTION_FI, appelLien, chaineRetour }) {
  if (!fi) return { ok: false, aucun: true, pourquoi: 'File inscription is not open yet.' };
  const call = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
  let lien = null; try { lien = chaineRetour(await call(bloc, appelLien)); } catch (_) { return { ok: false, pourquoi: 'The block could not be read now.' }; }
  if (!lien) return { ok: false, aucun: true, pourquoi: 'This block carries no file.' };
  const ref = lireRef(lien, fi);
  if (!ref) return { ok: false, pourquoi: 'This block names a file somewhere this app does not trust.' };
  if (!ADR.test(String(createur || '').toLowerCase())) return { ok: false, pourquoi: 'The block\'s creator is not known yet.' };
  const word = (x) => String(x).toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const id = BigInt((await call(fi, SEL_FI.idOf + word(createur) + word(ref.hash))) || '0x0');
  if (id === 0n) return { ok: false, pourquoi: 'The block\'s creator never inscribed this file: it is not shown.' };
  const ins = decoderInscription(await call(fi, SEL_FI.inscription + word('0x' + id.toString(16))));
  if (!ins || ins.fileHash !== ref.hash || ins.inscriber !== String(createur).toLowerCase()) return { ok: false, pourquoi: 'The inscription does not match the block: it is not shown.' };
  const codes = []; for (const c of ins.chunks) codes.push(await rpc('eth_getCode', [c, 'latest']));
  const octets = assembler(codes);
  if (!octets || !verifier(octets, ins)) return { ok: false, pourquoi: 'The bytes read back are not the inscribed file: it is not shown.' };
  const type = typeSur(ins.mime, octets);
  if (!type) return { ok: false, pourquoi: 'This file\'s type is not one the app plays.' };
  return { ok: true, octets, type, mime: ins.mime, size: ins.size, id, inscriber: ins.inscriber };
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
