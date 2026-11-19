/* holders-ranking.js — the most loved blocks among the holders' blocks (owner 2026-11-19: "dans le wallet onglet tu rajoutes un sous-onglet
 *   classement avec le block le plus aimé parmi les blocks du holders vault"). Pure functions: no network, no signing, no DOM. The server
 *   builds the ranking from what its indexes read (buildHoldersRanking); the page only words it (rankingLines). Served to the page as is.
 *
 * WHO COUNTS AS A HOLDER OF THE HOLDERS VAULT: the block's creator (tx.from of its birth, from the server's creator index) has, right now,
 *   an ACTIVE TBLOCK lock (TBlockLock.activeLockedOf rebuilt from the lock contract's own events: no exit requested, date ahead) that is
 *   above 0 and at least the hearts' minimum (Hearts.minHold, read on chain: the same minimum a heart and a vault claim ask).
 *   The team's wallets are never counted as creators here (the owner's rule: no wallet tied to a block).
 * WHAT IS COUNTED: hearts RECEIVED — every heart on the block (its creator's own too, owner 2026-11-19) — and the TBLOCK those hearts burned.
 *   "This week" = the hearts given on the live hearts contract in its current week (its currentEpoch, read on chain). "All time" = every
 *   heart of every hearts contract the server reads.
 * ⛔ PRIVACY: the answer names blocks only — never a creator, never a wallet next to a block.
 * ⛔ NEVER A FAKE ZERO: an index that has not read to the chain head, or a minimum not read, gives `complete: false` and no list at all. */

const low = (a) => String(a || '').toLowerCase();
const big = (x) => { try { return BigInt(x); } catch (_) { return 0n; } };
export const RANKING_MAX = 10;

/* one list: blocks of eligible creators, ranked by hearts received, then TBLOCK burned, then the block that got its first heart EARLIER
 *   (block number, then log index) — never the address */
function rank(hearts, creatorOf, eligible, max) {
  const per = new Map();
  for (const h of hearts) {
    const block = low(h.bloc), creator = creatorOf(block);
    /* 2026-11-19 (owner, same rule as the contest): every heart counts, a creator's own included — each heart needs the TBLOCK lock */
    if (!creator || !eligible(low(creator))) continue;
    const first = [Number(h.blockNumber) || 0, Number(h.index) || 0];
    const e = per.get(block) || { block, hearts: 0n, burned: 0n, first };
    e.hearts += big(h.likes); e.burned += big(h.burned);
    if (first[0] < e.first[0] || (first[0] === e.first[0] && first[1] < e.first[1])) e.first = first;
    per.set(block, e);
  }
  return [...per.values()].filter((e) => e.hearts > 0n)
    .sort((a, b) => (b.hearts > a.hearts ? 1 : b.hearts < a.hearts ? -1 : 0) || (b.burned > a.burned ? 1 : b.burned < a.burned ? -1 : 0)
      || a.first[0] - b.first[0] || a.first[1] - b.first[1])
    .slice(0, max)
    .map((e, i) => ({ rank: i + 1, block: e.block, hearts: e.hearts, burned: e.burned }));
}

/**
 * hearts:        every heart record { bloc, liker, likes, burned, epoch, contrat, blockNumber, index } (coeurs.js / coeurs-index.js)
 * creatorOf:     block -> creator address or null (unknown creator = the block is not ranked, counted in `unindexedBlocks`)
 * activeLockOf:  holder -> bigint, what TBlockLock.activeLockedOf answers now (points.js lockActifDe over the lock index)
 * minHold:       bigint read from Hearts.minHold(), or null when not read
 * currentEpoch:  the live hearts contract's currentEpoch() (number), or null when not read -> `week: null`, all time still served
 * liveHearts:    the live hearts contract's address (the week counts its hearts only)
 * privateWallets: a Set of lowercase addresses never counted as creators
 * heartsComplete / lockComplete: whether each index has read up to the chain head
 */
export function buildHoldersRanking({ hearts, creatorOf, activeLockOf, minHold, currentEpoch, liveHearts, privateWallets = new Set(),
  heartsComplete, lockComplete, max = RANKING_MAX }) {
  const reading = { hearts: !heartsComplete, lock: !lockComplete, minHold: minHold === null || minHold === undefined };
  if (reading.hearts || reading.lock || reading.minHold) return { complete: false, reading, minHold: reading.minHold ? null : big(minHold), week: null, allTime: null };
  const need = big(minHold);
  const verdict = new Map();
  const eligible = (c) => {
    if (!verdict.has(c)) { const l = privateWallets.has(c) ? 0n : big(activeLockOf(c)); verdict.set(c, l > 0n && l >= need); }
    return verdict.get(c);
  };
  const all = hearts || [];
  const unindexed = new Set();
  for (const h of all) if (!creatorOf(low(h.bloc))) unindexed.add(low(h.bloc));
  const ep = Number.isSafeInteger(currentEpoch) ? currentEpoch : null;
  const live = low(liveHearts);
  return {
    complete: true, reading, minHold: need, epoch: ep, unindexedBlocks: unindexed.size,
    week: ep === null || !live ? null : rank(all.filter((h) => low(h.contrat) === live && Number(h.epoch) === ep), creatorOf, eligible, max),
    allTime: rank(all, creatorOf, eligible, max),
  };
}

/* ── the page's words (amounts arrive as decimal strings) ── */
const E18 = 10n ** 18n;
const tblock = (raw) => (big(raw) / E18).toLocaleString('en-US');
const heartsText = (n) => { const k = big(n); return k + (k === 1n ? ' heart' : ' hearts'); };

/** lines for one list: `which` = 'week' | 'allTime'; `name(block)` names a block (its symbol, or a shortened block address) */
export function rankingLines(r, which, name) {
  if (!r || !r.ok) return [{ k: 'Ranking', v: 'not read just now' }];
  if (!r.complete) return [{ k: 'Ranking', v: 'still reading the chain — not ranked yet' }];
  const list = r[which];
  if (!Array.isArray(list)) return [{ k: 'This week', v: 'the week was not read just now' }];
  const out = list.length ? list.map((e) => ({ k: '#' + e.rank + ' ' + name(e.block), v: heartsText(e.hearts) + ' · ' + tblock(e.burned) + ' TBLOCK burned', bloc: e.block }))
    : [{ k: 'Ranking', v: which === 'week' ? 'no heart on a holder’s block this week yet' : 'no heart on a holder’s block yet' }];
  /* a hearted block whose creator the server has not resolved yet is not ranked: said, never silently left out */
  if (which === 'allTime' && Number(r.unindexedBlocks) > 0) out.push({ k: 'Not ranked yet', v: r.unindexedBlocks + ' hearted block(s) whose creator is not indexed yet' });
  return out;
}

/** the rule in one sentence, with the minimum when it was read */
export function rankingRule(r) {
  const min = r && r.ok && r.minHold != null ? tblock(r.minHold) + ' TBLOCK' : 'the hearts’ minimum';
  return 'Blocks whose creator has at least ' + min + ' locked right now, ranked by hearts received.';
}

/* ── ranking v2 (owner 2026-11-19: "fais un meilleur ranking comme un petit leaderboard") ── */
const MEDALS = ['🥇', '🥈', '🥉'];
/** leaderboard rows for one list: { rows: [{ rank, medal, block, hearts, burned, pct }], note } — or { message } when there is no list.
 *  `pct` = this block's hearts against the leader's (the bar), 1..100. Same "still reading" / "not read" rules as rankingLines. */
export function rankingRows(r, which) {
  if (!r || !r.ok) return { message: 'Not read just now.' };
  if (!r.complete) return { message: 'Still reading the chain — not ranked yet.' };
  const list = r[which];
  if (!Array.isArray(list)) return { message: 'This week was not read just now.' };
  const note = Number(r.unindexedBlocks) > 0 ? r.unindexedBlocks + ' hearted block(s) not ranked yet: their creator is still being read.' : null;
  if (!list.length) return { message: which === 'week' ? 'No heart on a holder’s block this week yet.' : 'No heart on a holder’s block yet.', note };
  const top = big(list[0].hearts) > 0n ? big(list[0].hearts) : 1n;
  return {
    rows: list.map((e) => ({ rank: e.rank, medal: MEDALS[e.rank - 1] || null, block: e.block, hearts: heartsText(e.hearts), burned: tblock(e.burned) + ' TBLOCK burned',
      pct: Math.max(1, Math.min(100, Number(big(e.hearts) * 100n / top))) })),
    note,
  };
}
