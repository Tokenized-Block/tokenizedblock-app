// test-inscription-lecture-20261208.mjs -- the reader of an inscribed file: strict ref, type agreement, assembly, hash, sandbox.
// Bound: pure checks plus the srcdoc text. It does NOT run the iframe in a browser (the sandbox behaviour is the browser's, checked
// in the preview after ship) and reads no chain: the FileInscriber is not deployed yet.
import { readFileSync } from 'node:fs';
import { lireRef, familleDesOctets, typeSur, balise, assembler, verifier, texteDroits, srcdocLecteur, lecteurIsole, INSCRIPTION_FI, TYPES_PERMIS } from './inscription-lecture.js';
import { keccak256Hex } from './keccak.js';

let ok = 0, ko = 0;
const t = (nom, c) => { if (c) ok++; else { ko++; console.log('FAIL', nom); } };
const FIX = 'D:/tmp/forge-inscriber/test/fixtures/';
const webp = new Uint8Array(readFileSync(FIX + 'pA-512-q75.webp'));
const opus = new Uint8Array(readFileSync(FIX + 'audio10-opus24.webm'));
const FI = '0x' + '1'.repeat(40), H = keccak256Hex(webp);

// 1. strict ref: feature off until pinned, exact form only
t('default pin is the deployed FI only: another FI is refused, the deployed one reads', INSCRIPTION_FI === '0x41c6abafa25e078d132ded2ae4770f6ba98da223' && lireRef(`eip155:8453:${FI}:${H}`) === null && lireRef(`eip155:8453:${INSCRIPTION_FI}:${H}`)?.fi === INSCRIPTION_FI);
t('pinned FI reads', JSON.stringify(lireRef(`eip155:8453:${FI}:${H}`, FI)) === JSON.stringify({ fi: FI, hash: H }));
t('checksum case accepted, lowered', lireRef(`eip155:8453:${FI.replace('0x', '0x').toUpperCase().replace('0X', '0x')}:${H.toUpperCase().replace('0X', '0x')}`, FI)?.hash === H);
t('other FI refused', lireRef(`eip155:8453:0x${'2'.repeat(40)}:${H}`, FI) === null);
t('other chain refused', lireRef(`eip155:1:${FI}:${H}`, FI) === null);
t('trailing junk refused', lireRef(`eip155:8453:${FI}:${H} `, FI) === null && lireRef(`eip155:8453:${FI}:${H}#x`, FI) === null);
t('short hash refused', lireRef(`eip155:8453:${FI}:${H.slice(0, 64)}`, FI) === null);
t('a URL is not a ref', lireRef('https://evil.example/x.webp', FI) === null && lireRef(null, FI) === null);

// 2. magic bytes vs declared type
t('webp fixture is webp', familleDesOctets(webp) === 'webp' && typeSur('image/webp', webp) === 'image/webp');
t('opus fixture is webm', familleDesOctets(opus) === 'webm' && typeSur('audio/webm', opus) === 'audio/webm');
t('declared png on webp bytes refused', typeSur('image/png', webp) === null);
t('svg never', typeSur('image/svg+xml', new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')) === null);
t('html never', typeSur('text/html', new TextEncoder().encode('<html><script>1</script>')) === null);
t('unknown bytes refused even with allowed type', typeSur('image/webp', new TextEncoder().encode('<html>xxxxxxxxxx')) === null);
t('png magic', familleDesOctets(new Uint8Array([0x89, 80, 78, 71, 13, 10, 26, 10, 0, 0])) === 'png');
t('jpeg magic', familleDesOctets(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])) === 'jpeg');
t('tags', balise('image/webp') === 'img' && balise('audio/ogg') === 'audio' && balise('video/mp4') === 'video' && balise('text/html') === null);

// 3. assembly from chunk codes (each runtime = 0x00 || bytes) and verification
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const cut = 24575, codes = [];
for (let i = 0; i < webp.length; i += cut) codes.push('0x00' + hex(webp.subarray(i, i + cut)));
const back = assembler(codes);
t('two chunks reassemble', codes.length === 2 && back && back.length === webp.length);
t('hash and size verify', verifier(back, { fileHash: H, size: webp.length }));
t('one flipped byte fails', (() => { const x = back.slice(); x[100] ^= 1; return !verifier(x, { fileHash: H, size: webp.length }); })());
t('wrong size fails', !verifier(back, { fileHash: H, size: webp.length + 1 }));
t('swapped chunks fail', !verifier(assembler([codes[1], codes[0]]), { fileHash: H, size: webp.length }));
t('non-chunk code refused', assembler(['0x6080' + hex(webp.subarray(0, 10))]) === null && assembler(['0x']) === null && assembler([]) === null);

// 4. rights text: bidi and controls removed
t('bidi stripped', texteDroits('I own\u202e gpj.exe') === 'I own gpj.exe');
t('controls stripped, newline kept', texteDroits('a\u0000b\nc') === 'ab\nc');
t('bad utf-8 tolerated', typeof texteDroits(new Uint8Array([0xff, 0xfe, 65])) === 'string');

// 5. the sandboxed player
const doc = srcdocLecteur();
t('csp: no network', /default-src 'none'/.test(doc) && !/connect-src/.test(doc) && /img-src blob:/.test(doc));
t('player checks its parent', doc.includes('e.source!==parent'));
t('player allowlist is the module one', doc.includes(JSON.stringify(TYPES_PERMIS)));
const attrs = {}, kids = [];
globalThis.document = { createElement: () => ({ setAttribute: (k, v) => { attrs[k] = v; }, addEventListener: () => {}, set srcdoc(v) { attrs.srcdoc = v; } }) };
const box = { append: (x) => kids.push(x) };
const f = lecteurIsole(box, back, 'image/webp');
t('iframe sandbox is allow-scripts ONLY', f && attrs.sandbox === 'allow-scripts' && !/same-origin/.test(attrs.sandbox));
t('unsafe type gives no iframe', lecteurIsole(box, back, 'image/svg+xml') === null && kids.length === 1);

console.log(`inscription-lecture: ${ok}/${ok + ko}`);
process.exit(ko ? 1 : 0);
