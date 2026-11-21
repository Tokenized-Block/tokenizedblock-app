/* stock-copy.js — WHAT THE SCREEN SAYS ABOUT ONE TOKENIZED STOCK, FROM THE DAILY CENSUS (stock-census.js), AND NOTHING ELSE (2026-11-19).
 *
 * Owner's go of 2026-11-19, item 1: honest per-stock copy, from MEASURED live depth.
 *   - supply read as 0          -> "0 units issued on Base";
 *   - best pool fails the rule  -> its measured USDC, what a $10 buy costs, what selling it back loses, and the verdict code
 *                                  (ECART, LIQUIDITE_SOUS_SEUIL, ALLER_RETOUR, ...), e.g. "Best pool ≈ $25 of USDC; a $10 buy costs
 *                                  2.4 % and cannot be sold back here (selling it back loses 97.4 %). No buy (ECART).";
 *   - anything not read          -> "not read". Never a number that is not in the record.
 * Pure: no import, no network. Served to the browser (static allowlist in serveur-web.js) and used by the server. */

export const NOT_READ = 'not read';
/** a measured sale back that loses at least this much is said "cannot be sold back here" */
export const CANNOT_SELL_BACK_BPS = 5000;
/** the rule's thresholds as the screen names them (the same numbers as REGLES in liquidite-actions.js; test-stock-census checks parity) */
export const RULE_WORDS = Object.freeze({ ecartMaxBps: 100, perteMaxBps: 200, usdcMin: 10000, usdcMinReturn: 9800 });

const INT = /^\d+$/;
const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const usd = (v) => (v < 10 ? '$' + v.toFixed(2) : '$' + Math.round(v).toLocaleString('en-US'));
/* under 1 %: two decimals (5 bps = 0.05 %, not a rounded 0.1 %) */
const pct = (bps) => (bps / 100).toFixed(Math.abs(bps) < 100 ? 2 : 1) + ' %';
/** a raw USDC amount (6 decimals, decimal string) as dollars, or null if not read */
function usdcRaw(x) {
  if (!INT.test(String(x ?? ''))) return null;
  return Number(BigInt(x)) / 1e6;
}

/** "N units issued on Base" from the raw totalSupply and decimals; null if either is not read */
export function unitsText(supply, decimals) {
  if (!INT.test(String(supply ?? ''))) return null;
  if (String(supply) === '0') return '0 units issued on Base';
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return null;
  const v = Number(BigInt(supply)) / 10 ** decimals;
  /* significant digits, not fraction digits: a tiny non-zero supply (100 raw at 8 decimals) is « 0.000001 », never « 0 » */
  return (v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toLocaleString('en-US', { maximumSignificantDigits: 4 })) + ' units issued on Base';
}

/** why a venue verdict says no, in words, from the verdict's own measured fields */
function refusalWords(v) {
  const perte = finite(v.perteBps) ? v.perteBps : null;
  switch (v.code) {
    case 'ECART': return null; /* said by the cost clause itself */
    case 'ECART_NEGATIF': return 'its quote is above its own pool price, so it is not trusted';
    case 'ALLER_RETOUR': return perte === null ? 'buying then selling back loses more than ' + pct(RULE_WORDS.perteMaxBps) : null;
    case 'LIQUIDITE_SOUS_SEUIL': {
      const u = usdcRaw(v.usdcUtilisable);
      return u === null ? 'its usable depth is under this app’s minimum'
        : 'selling $' + RULE_WORDS.usdcMin.toLocaleString('en-US') + ' worth here returns ≈ ' + usd(u) + ' (this app requires $' + RULE_WORDS.usdcMinReturn.toLocaleString('en-US') + ')';
    }
    case 'POOL_VIDE': return 'its pool has no active liquidity';
    case 'NON_COTEE': return 'its pool does not quote a $10 buy';
    case 'VENTE_NON_COTEE': return 'its pool does not quote selling back what $10 buys';
    case 'PROFONDEUR_NON_MESUREE': return 'its usable depth was ' + NOT_READ;
    case 'HORS_REGISTRE': return 'its pool passes, but this stock is not in this app’s stock list (a person decides)';
    default: return null;
  }
}

/**
 * THE POOL SENTENCE of one census record (stock-census.js `censusStock`). `rec.best` = the venue verdict the census retained (the best
 * one that passes, else the best quoted one), served form (verdictServi + `venue`); `rec.code` = the overall code.
 */
export function poolSentence(rec) {
  if (!rec || typeof rec !== 'object') return 'Pools: ' + NOT_READ + '.';
  if (rec.code === 'NON_MESURE') return 'Pools: ' + NOT_READ + '.';
  if (rec.code === 'SANS_POOL') return 'No USDC pool found on Base (both Aerodrome factories and the known Uniswap v4 keys).';
  const b = rec.best;
  if (!b || typeof b !== 'object') return 'Pools: ' + NOT_READ + '.';
  const depth = usdcRaw(b.usdcPool);
  let s = 'Best pool ≈ ' + (depth === null ? '(' + NOT_READ + ')' : usd(depth)) + ' of USDC';
  /* an empty or unquoted pool has no cost to say: its refusal words say why */
  if (finite(b.ecartBps)) s += '; a $10 buy costs ' + pct(Math.max(0, b.ecartBps));
  else if (b.code !== 'POOL_VIDE' && b.code !== 'NON_COTEE') s += '; the cost of a $10 buy: ' + NOT_READ;
  if (finite(b.perteBps) && b.perteBps > RULE_WORDS.perteMaxBps) {
    s += b.perteBps >= CANNOT_SELL_BACK_BPS ? ' and cannot be sold back here (selling it back loses ' + pct(b.perteBps) + ')'
      : ' and selling it back loses ' + pct(b.perteBps);
  }
  if (b.passe === true && rec.passes === true) return s + '. It passes this app’s liquidity rules.';
  const why = refusalWords(b);
  return s + (why ? '; ' + why : '') + '. No buy (' + String(b.code || rec.code || 'NON_MESURE').replace(/[^A-Z_]/g, '') + ').';
}

/** THE FULL LINE: units, then pools. A record with supply 0 says only that (no unit = nothing to buy, whatever a pool says). */
export function stockCensusSentence(rec) {
  if (!rec || typeof rec !== 'object') return 'Census: ' + NOT_READ + '.';
  const u = unitsText(rec.supply, rec.decimals);
  if (u === '0 units issued on Base') return u + '.';
  return (u ? u + '. ' : 'Units on Base: ' + NOT_READ + '. ') + poolSentence(rec);
}

/** a census record older than this does not open a v4 Buy (the same 36 h as CENSUS_STALE_MS in stock-census.js; the test checks parity) */
export const V4_BUY_MAX_AGE_MS = 36 * 60 * 60 * 1000;
/**
 * ⛔⛔ 2026-11-19 (owner's go, item 1: « the app never offers Buy on a stock that fails today »). Measured that day: 0 of the 20 v4 USDC
 *   pools of cles-v4-actions.js pass this app's rule, yet a registry stock whose market is one of them got a Buy from routage.js
 *   `achetableIci` alone (the key exists, nothing judged its depth). That Buy, and ONLY that one, now also needs the daily census to
 *   have judged the stock's Uniswap v4 venue as PASSING, in a record younger than V4_BUY_MAX_AGE_MS. No census, a stale one, a venue
 *   not read, no v4 venue: no such Buy (fail-closed). It never adds a Buy, and it does not touch the Buys that come from the server's
 *   live route verdict (Aerodrome, 'aero-new'), which are judged by the same rule every route pass.
 */
export function v4BuyPassesCensus(rec, now = Date.now(), maxAgeMs = V4_BUY_MAX_AGE_MS) {
  if (!rec || typeof rec !== 'object' || !rec.venues || typeof rec.venues !== 'object') return false;
  const v = rec.venues['uniswap-v4'];
  if (!v || v.passe !== true) return false;
  const t = Number(rec.t);
  return Number.isFinite(t) && t > 0 && now - t <= maxAgeMs && t <= now + 60000;
}

/**
 * THE REASON under a registry stock that lost its v4 Buy to v4BuyPassesCensus (the generic « cannot be quoted » phrase of routage.js
 * would be false there: its pool quotes, it fails the rule). From the record only; no record = « not read ».
 */
export function v4NoBuyReason(rec, now = Date.now(), maxAgeMs = V4_BUY_MAX_AGE_MS) {
  const lu = censusReadAt(rec);
  if (!rec || typeof rec !== 'object' || !rec.venues || !rec.venues['uniswap-v4']) {
    return 'No buy: the depth of its Uniswap v4 pool is ' + NOT_READ + ' (daily census), and this app offers no Buy on a depth it has not measured.';
  }
  const t = Number(rec.t);
  if (!(Number.isFinite(t) && t > 0 && now - t <= maxAgeMs)) {
    return 'No buy: the last daily census of this stock' + (lu ? ' (' + lu + ')' : '') + ' is older than ' + Math.round(maxAgeMs / 3600000) + ' h; this app offers no Buy on an old measure.';
  }
  /* the stock passes elsewhere (Aerodrome) but this row's Buy was its v4 one: say the v4 pool's own verdict, not « it passes » */
  if (rec.passes === true) {
    const v4 = rec.venues['uniswap-v4'];
    return 'No buy on its Uniswap v4 pool. Daily census' + (lu ? ' (' + lu + ')' : '') + ': ' + poolSentence({ code: v4.code || 'NON_MESURE', passes: false, best: { ...v4, venue: 'uniswap-v4' } });
  }
  return 'No buy. Daily census' + (lu ? ' (' + lu + ')' : '') + ': ' + stockCensusSentence(rec);
}

/** "read <date>" for a census record, or null */
export function censusReadAt(rec) {
  const t = rec && Number(rec.t);
  return Number.isFinite(t) && t > 0 ? new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : null;
}

/* ══ 2026-11-19 (owner: « rewrite that whole list in plain user words ») — THE « STOCKS YOU CAN'T BUY HERE YET » LIST ══════════════════
 *   One line per stock, « SYM — reason », the venue by its real name, the measured number kept; no repeated noise. Every number comes
 *   from the census record (or, without one, the server's own measured phrase); a supply the census did not read is not mentioned. */
export const NO_BUY_LIST_TITLE = 'Stocks you can’t buy here yet';
/** the venue's real name, as a person reads it */
export function venueName(id) {
  if (id === 'uniswap-v4') return 'Uniswap v4';
  if (id === 'uniswap-v3') return 'Uniswap v3';
  if (id === 'aero-old' || id === 'aero-new' || id === 'aero-cl2') return 'Aerodrome';
  return null;
}
/** the reason in plain words, from a census record's best pool; null when the record has nothing measured to say */
export function plainReason(rec) {
  if (!rec || typeof rec !== 'object') return null;
  if (rec.code === 'SANS_POOL') return 'no pool with USDC on Base yet';
  if (rec.code === 'NON_MESURE' || !rec.best || typeof rec.best !== 'object') return null;
  const b = rec.best, where = venueName(b.venue);
  const at = where ? ' (' + where + ')' : '', on = where ? ' on ' + where : '';
  const depth = usdcRaw(b.usdcPool), usable = usdcRaw(b.usdcUtilisable);
  const onV4 = b.venue === 'uniswap-v4' || b.venue === 'uniswap-v3';
  switch (b.code || rec.code) {
    case null: case undefined:
      /* 2026-11-21 (Phil: "BRK.Bc — its pool passes, its Buy is not wired here yet: there's a problem"): the census pool passes the price
       *   test but the server's route (the router this app buys through) does not reach it — say THAT, not an unfinished promise */
      return rec.passes ? 'its pool' + on + ' passes the price test, but this app can’t route a buy to it' : null;
    case 'POOL_VIDE': return 'no active liquidity yet' + at;
    case 'ECART': return finite(b.ecartBps) ? 'a $10 buy would cost ' + pct(Math.max(0, b.ecartBps)) + on + ' (we allow ' + RULE_WORDS.ecartMaxBps / 100 + ' %)' : null;
    case 'ECART_NEGATIF': return 'its quote is above its own pool price, so it is not trusted' + at;
    case 'ALLER_RETOUR': return finite(b.perteBps) ? 'buying $10 and selling it back' + on + ' would lose ' + pct(b.perteBps) + ' (we allow ' + RULE_WORDS.perteMaxBps / 100 + ' %)' : null;
    case 'LIQUIDITE_SOUS_SEUIL':
      if (depth !== null) return (onV4 ? 'best pool is on ' + where + ' with ' : 'only ') + usd(depth) + ' of USDC' + (onV4 ? '' : ' in its best pool' + at);
      if (usable !== null) return 'best pool is on ' + (where || 'another venue') + ': selling $' + RULE_WORDS.usdcMin.toLocaleString('en-US') + ' worth returns only ' + usd(usable);
      return null;
    case 'NON_COTEE': return 'its pool gives no price for a $10 buy' + at;
    case 'VENTE_NON_COTEE': return 'its pool gives no price to sell it back' + at;
    case 'HORS_REGISTRE': return 'its pool passes' + at + ', but it is not in this app’s stock list yet';
    default: return null;
  }
}
/** the server's measured route phrase in plain words (without a census record): its numbers kept, the house wording dropped */
export function plainServerReason(code, phrase) {
  const p = typeof phrase === 'string' ? phrase : '';
  const m = /buys ([0-9.]+)% less/.exec(p);
  if (code === 'ECART' && m) return 'a $10 buy would cost ' + Number(m[1]).toFixed(1) + ' % (we allow 1 %)';
  if (code === 'SANS_POOL_ROUTEUR') return 'no pool on the Aerodrome factory this app routes through; its pools are elsewhere';
  if (code === 'POOL_VIDE') return 'no active liquidity yet';
  if (code === 'ACHETABLE') return 'its pool passes, but no market figures reach this page, so nothing is priced here';
  return p ? p.replace(/^No buy( here)?: /, '').replace(/\.$/, '') : (code ? 'its route does not pass this app’s checks' : 'its route is not read yet');
}
/** the reason of a display-only stock nothing has measured yet (the census re-runs at boot when it misses one) */
export const DISPLAY_ONLY_NOT_MEASURED = 'listed by Coinbase, not in this app’s stock list yet; its units and pools are read by the daily census';
/** ONE LINE: « SYM — reason », the census's supply first when it was read (« 0 units issued on Base » says it all).
 *  2026-11-19: `displayOnly` (paires.js DISPLAY_ONLY_STOCKS) with no census record: the server's supply read of 0 (`unites` '0') says
 *  « 0 units issued on Base »; with nothing read, DISPLAY_ONLY_NOT_MEASURED — never « its route is not read yet » on a stock with no route */
export function noBuyLine({ sym, rec = null, code = null, phrase = null, displayOnly = false, unites = null }) {
  const u = rec ? unitsText(rec.supply, rec.decimals) : (displayOnly && unites === '0' ? '0 units issued on Base' : null);
  const why = u === '0 units issued on Base' ? u
    : (plainReason(rec) || (displayOnly && !code && !phrase ? DISPLAY_ONLY_NOT_MEASURED : plainServerReason(code, phrase)));
  const units = u && u !== '0 units issued on Base' ? ' · ' + u : '';
  return String(sym || '') + ' — ' + why + units;
}
