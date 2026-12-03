/* spore-genes.js -- the genes that decided nothing until now (2026-12-03, Phil: "can we improve the DNA?"). Pure, replayable from the DNA:
 *   patience (its real rest between two stock cycles), weather as a degree, breedEager, curiosity, and its four tastes.
 *   Every one only makes a Spore pickier inside the limits it already has: a longer rest, a clearer trend, fewer paid reads, fewer birthdays.
 *   None raises an amount, a cap or a count. body.genes = { day } = awake; absent = exactly as before (the keeper then only notes what
 *   would have been different). voiceTone still decides nothing. No import: spore.js and spore-keeper.js read it. */
export const REST_MIN_S = 12 * 3600, REST_MAX_S = 24 * 3600;
const c01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));
/** how long a vault that sold everything rests before it buys again: 12 h (the rule of every Spore until now) to 24 h */
export const restOf = (gn) => Math.round(REST_MIN_S + c01(gn && gn.patienceRounds / 30) * (REST_MAX_S - REST_MIN_S));
/** the smallest trend it acts on in a solo bet: sure of its style (weather near 0 or 1) = `base`; undecided (0.5) = twice that */
export const trendFloor = (gn, base) => Math.round(base * (2 - Math.abs(c01(gn && gn.weather) - 0.5) * 2));
/** does it want a child on that UTC day? 40 % of the days (breedEager 0) to every day (1), drawn from its own DNA: nobody picks the day */
export function wishesOn(dna, eager, day) {
  const M = (1n << 64n) - 1n; let h = 0xcbf29ce484222325n;
  for (let x = (BigInt(dna || 0n) << 32n) | (BigInt(Math.floor(Number(day))) & 0xffffffffn); x > 0n; x >>= 8n) h = ((h ^ (x & 0xffn)) * 0x100000001b3n) & M;
  h = ((h ^ (h >> 33n)) * 0xff51afd7ed558ccdn) & M; h ^= h >> 33n;
  return Number(h % 10000n) < 4000 + 6000 * c01(eager);
}
/** the tools it pays for before acting: news and the economic calendar always; ratings from curiosity 0.3; company results from 0.6.
 *  An answer already read for the colony is used by every Spore, whatever its curiosity. */
export const paysFor = (gn, tool) => (tool === 'analyst' ? c01(gn && gn.curiosity) >= 0.3 : tool === 'earnings' ? c01(gn && gn.curiosity) >= 0.6 : true);
/* the family of each stock of the game, OUR sorting (a stock not listed: no taste for it) */
const SECTOR = Object.freeze({ AAPL: 'tech', MSFT: 'tech', GOOGL: 'tech', PLTR: 'tech', META: 'media', NFLX: 'media', AMZN: 'consumer', TSLA: 'consumer', NVDA: 'chips', SNDK: 'chips' });
export const sectorOf = (ticker) => SECTOR[String(ticker || '').replace(/c$/, '').toUpperCase()] || null;
/** its taste for a stock, 0..1; 0.5 when the stock has no family here */
export function tasteFor(gn, ticker) { const s = sectorOf(ticker); return s && gn && gn.tastes ? c01(gn.tastes[s]) : 0.5; }
/** what the page shows: the awake genes in plain numbers */
export const awakeGenes = (gn, base) => Object.freeze({ restH: Math.round(restOf(gn) / 360) / 10, trendBp: trendFloor(gn, base), wishPct: Math.round(40 + 60 * c01(gn.breedEager)), ratings: paysFor(gn, 'analyst'), results: paysFor(gn, 'earnings') });
