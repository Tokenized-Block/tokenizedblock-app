/* appel-signe.js -- ONE rule for "the signed data is the offered call", shared by every page that judges a receipt (claim-vue.js,
 *   move-first-vault.js, payee-slot.js). Pure, no import.
 * Phil 2026-11-18: his wallet sent claim(0) + 3 bytes '62635f' (tx 0x926b3d98...ff45, status 1, Claimed in the receipt) and the claim page
 *   cried "the signed data is not the offered call. Do not sign again". Every byte of the offered call (selector and all its words) must be
 *   there, unchanged, FIRST; a wallet may append a short suffix (attribution data), at most SUFFIXE_MAX bytes. Each caller still checks the
 *   receipt's own events and transfers. */
export const SUFFIXE_MAX = 256;
const bas = (x) => String(x == null ? '' : x).toLowerCase();
export function memeAppel(signe, offert) {
  const s = bas(signe), o = bas(offert);
  if (!/^0x[0-9a-f]*$/.test(s) || !/^0x[0-9a-f]+$/.test(o) || (s.length % 2) !== 0) return false;
  return s === o || (s.startsWith(o) && (s.length - o.length) / 2 <= SUFFIXE_MAX);
}
