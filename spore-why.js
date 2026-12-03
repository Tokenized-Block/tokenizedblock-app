/* spore-why.js -- "why I'm like this" (2026-12-03): the gene behind a move, from the genome the server read. Pure. Only the genes that really decide that
 *   kind of move are named (spore.js): a gift, a birth, a paid read and a payment have none here, and no line is shown. It is the Spore's
 *   rule TODAY: its sell loss and take profit drift a little with its results. DOES NOT PROVE which of two reasons made one given sale. */
const num = (x) => typeof x === 'number' && Number.isFinite(x);
/** x = an event of the story ({ kind }) or a decision ({ decision, about }); g = the genome of its Spore -> a sentence, or null */
export function whyOf(x, g) {
  if (!x || !g) return null;
  const mood = num(g.weather) ? (g.weather >= 0.5 ? 'it follows the market\'s mood' : 'it goes against the market\'s mood') : null;
  if (x.kind === 'buy') return num(g.cashReserveBps) ? 'In its DNA: it keeps about ' + Math.round(g.cashReserveBps / 100) + ' % in cash and buys with the rest.' : null;
  if (x.kind === 'sell') return num(g.sellLossPct) && num(g.takeProfitPct) ? 'In its DNA: it sells at −' + g.sellLossPct + ' % or +' + g.takeProfitPct + ' %. It can also sell when it or its family needs cash.' : null;
  if (mood && (x.kind === 'bet' || x.kind === 'soloBuy' || (!x.kind && /\bbet\b/.test(String(x.about || ''))))) return 'In its DNA: ' + mood + '.';
  return null;
}
