// basestonk.js -- the read bridge to BaseStonk (basestonk.io): the B20 tokens launched there, summarized (2026-12-08, Phil: "put a
//   BaseStonk card back, B20 only, no label on the map"). Same doctrine as openlaunch.js: the server relays (/api/bs/list), one read a
//   minute, and returns ONLY this summary.
// Measured 08/12 (GET /api/v1/launchpad/tokens?chain=base&sort=age&dir=desc&generation=b20): 200, CORS *, 719 B20 in total; each row has
//   address, name, symbol, impersonating, creator, pairToken, createdBlock, marketcapUsd, volume24hUsd, holders, generation ('b20'|'v7').
//   Their newest B20 was at block 66871719 (about 18 days before): B20 launches there are rare.
// NOT OUR BLOCKS: we take nothing on their trades; the screen says so. Their site is an obfuscated app: no token page URL is guessed,
//   each row links to its contract on Basescan.
// EVERYTHING FROM THE API IS UNTRUSTED: addresses checked (B20 prefix), texts bounded and cleaned, non-finite numbers refused.
// PURE: no network, no DOM -- the server and the page import the same module.

export const BS_SITE = 'https://basestonk.io';
export const BS_LISTE_B20 = 'https://api.basestonk.io/api/v1/launchpad/tokens?chain=base&sort=age&dir=desc&limit=50&offset=0&generation=b20';
export const BS_MAX = 50;
/* a B20 address: 0xb2, then 20 zero hex digits, then 18 hex digits (Block 0 0xb20000000000000000000084d0953bad205d563f; factory 0xb20f…) */
export const B20_ADR = /^0xb20{20}[0-9a-f]{18}$/;
const ADRESSE = /^0x[0-9a-f]{40}$/;
const PAIRES = Object.freeze({ '0x4200000000000000000000000000000000000006': 'WETH', '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913': 'USDC' });

function texte(t, n) {
  return String(t ?? '').replace(/[\u0000-\u001f<>"'`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
}
function nombre(x) {
  /* Number(null) === 0: an ABSENT field would become "$0", an invented zero. Absent stays absent. */
  if (x === null || x === undefined || x === '') return null;
  const v = Number(x);
  return Number.isFinite(v) && v >= 0 ? v : null;
}

/**
 * The raw /launchpad/tokens answer -> valid B20 rows only, in the API's order (newest first), bounded.
 * A row is skipped if it is not on Base, not generation 'b20', not a B20 address, or flagged impersonating by BaseStonk itself.
 * @returns {{ lignes: object[], ecartees: number, total: number|null }}
 */
export function resumerLancementsBS(json, { max = BS_MAX } = {}) {
  const brutes = json && Array.isArray(json.tokens) ? json.tokens : json && Array.isArray(json.items) ? json.items : [];
  const lignes = [];
  let ecartees = 0;
  for (const x of brutes) {
    const token = String(x && x.address || '').toLowerCase();
    if (!x || x.chain !== 'base' || x.generation !== 'b20' || !B20_ADR.test(token) || x.impersonating === true) { ecartees++; continue; }
    if (lignes.length >= max) continue;
    const paire = String(x.pairToken || '').toLowerCase(), bloc = Number(x.createdBlock);
    lignes.push({
      token,
      symbole: texte(x.symbol, 14) || '?',
      nom: texte(x.name, 32),
      paire: PAIRES[paire] || (B20_ADR.test(paire) ? 'a B20' : ADRESSE.test(paire) ? 'a token' : '?'),
      bloc: Number.isInteger(bloc) && bloc > 0 ? bloc : null,
      capUsd: nombre(x.marketcapUsd),
      volume24hUsd: nombre(x.volume24hUsd),
      detenteurs: nombre(x.holders),
      lien: 'https://basescan.org/token/' + token,
    });
  }
  return { lignes, ecartees, total: nombre(json && json.total) };
}
