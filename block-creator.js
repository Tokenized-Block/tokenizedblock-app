/* block-creator.js — the creator of ONE block, resolved on demand (2026-11-19: the holders ranking was empty in production — 4 hearted
 *   blocks, e.g. TBOT, had no creator in createurParBlock because they never went through the creations index).
 * How: the block's birth block by bisection (emission-b20.js trouverBlocCreation), then the factory's own B20Created log for THIS block in
 *   that birth block, then the TRANSACTION that emitted it: tx.from, with its receipt status 0x1 and the same B20Created log inside that
 *   receipt. The event alone never names a creator (it does not carry one, and logs are attacker-controlled); a reverted transaction, an
 *   event whose transaction does not hold it, or a read that failed gives `creator: null` with the reason — read again later, never guessed.
 * Read-only: eth_call / eth_getLogs / eth_getTransactionByHash / eth_getTransactionReceipt. A block's creator never changes: cache it. */
import { FACTORY_B20, TOPIC_B20_CREATED, trouverBlocCreation } from './emission-b20.js';

const ADR = /^0x[0-9a-f]{40}$/;
const low = (a) => String(a || '').toLowerCase();
const hex = (n) => '0x' + Number(n).toString(16);
const mot = (a) => '0x' + low(a).replace(/^0x/, '').padStart(64, '0');
const estLeLog = (l, block) => l && low(l.address) === FACTORY_B20 && low(l.topics && l.topics[0]) === TOPIC_B20_CREATED && low(l.topics && l.topics[1]) === mot(block);

export async function resolveBlockCreator({ rpc, block, head, findBirth = trouverBlocCreation }) {
  const b = low(block);
  if (!ADR.test(b)) return { creator: null, why: 'not an address' };
  try {
    const birth = await findBirth({ rpc, jeton: b, tete: head });
    const logs = await rpc('eth_getLogs', [{ address: FACTORY_B20, topics: [TOPIC_B20_CREATED, mot(b)], fromBlock: hex(birth), toBlock: hex(birth) }]);
    if (!Array.isArray(logs)) return { creator: null, why: 'creation logs: not a list' };
    const log = logs.find((l) => estLeLog(l, b));
    if (!log) return { creator: null, why: 'no B20Created for this block in block ' + birth };
    const hash = low(log.transactionHash);
    if (!/^0x[0-9a-f]{64}$/.test(hash)) return { creator: null, why: 'the creation log has no transaction hash' };
    const tx = await rpc('eth_getTransactionByHash', [hash]);
    if (!tx || low(tx.hash) !== hash) return { creator: null, why: 'the creation transaction was not found' };
    const rc = await rpc('eth_getTransactionReceipt', [hash]);
    if (!rc || low(rc.transactionHash) !== hash) return { creator: null, why: 'the creation receipt was not found' };
    if (low(rc.status) !== '0x1') return { creator: null, why: 'the creation transaction reverted' };
    if (!(rc.logs || []).some((l) => estLeLog(l, b))) return { creator: null, why: 'the creation transaction does not hold that B20Created' };
    const from = low(tx.from);
    if (!ADR.test(from)) return { creator: null, why: 'tx.from unreadable' };
    return { creator: from, birth, tx: hash };
  } catch (e) {
    return { creator: null, why: String((e && e.message) || e).slice(0, 120) };
  }
}
