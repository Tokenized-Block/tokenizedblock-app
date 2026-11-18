/* test-life-replay-20261118.mjs — a paid entry lasts ONE season; a $1 replay brings it back (Phil 2026-11-18).
 * PROVES, against a fake node (Entered logs + receipts):
 *   R1 a block entered with a paid entry ($2, LifeEntry) plays its season, then does NOT start the next one, and is listed as waiting
 *      (with its payer) in the season the page reads;
 *   R2 OUSD (BASE_KEEP) entered the same way DOES start the next season;
 *   R3 a $1 payment (LifeRevive) for the waiting block in the next season is a REPLAY: it joins, and leaves the waiting list;
 *   R4 a $1 payment for an absent block that was NEVER entered is refused: no player, kept in season.refused;
 *   R5 a restart (same volume) still knows the paid block (paid.json / the journals).
 * DOES NOT PROVE: the real contracts (same LifeEntry code at $2 / $1), or the page's buttons. */
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLifeLive, TRANSFER, ENTERED } from './life-live.js';
let ok = 0, ko = 0; const t = (m, c, v = '') => { if (c) ok++; else { ko++; console.log('KO', m, v); } };
const data = JSON.parse(readFileSync(new URL('./life-block/donnees.json', import.meta.url), 'utf8'));
const pad = (a) => '0x' + '0'.repeat(24) + a.slice(2);
const lignes = () => data.blocks.map((b, i) => ({ adr: b.adr, sym: b.sym, nom: b.nom, emetteur: '0x1', liquiditeUsd: b.liquiditeUsd, trades24h: 1000 - i, poolAdr: b.pools[0], routeAction: b.pools[1] ? { pool: b.pools[1] } : null }));
const LOGS = data.faits.map((f) => { const b = data.blocks[f.b], from = f.kind === 'achat' ? b.pools[0] : '0x' + '11'.repeat(20);
  return { address: b.adr, blockNumber: '0x' + f.bloc.toString(16), transactionHash: f.tx, logIndex: '0x' + f.log.toString(16), topics: [TRANSFER, pad(from), pad(f.vers)] }; });
const LE = '0x' + 'e7'.repeat(20), LR = '0x' + 'f1'.repeat(20), NEW = '0x' + 'cd'.repeat(20), OUSD = '0xb2000000000000000000002feb517dfec7415344', NEVER = '0x' + 'ab'.repeat(20), PAYER = '0x' + 'aa'.repeat(20);
const ent = (src, blk, li, tok, n) => ({ address: src, blockNumber: '0x' + blk.toString(16), transactionHash: '0x' + String(n).padStart(64, '0'), logIndex: '0x' + li.toString(16), topics: [ENTERED, pad(PAYER), pad(tok)], data: '0x' });
const SB = 500, d = data.de;
const LOGS_E = [ent(LE, d + 100, 1, NEW, 1), ent(LE, d + 120, 2, OUSD, 2), ent(LR, d + 640, 3, NEW, 3), ent(LR, d + 650, 4, NEVER, 4)];
const node = { tip: d - 1 + 3 };
const rpc = async (m, p) => {
  if (m === 'eth_blockNumber') return '0x' + node.tip.toString(16);
  if (m === 'eth_getLogs') { const q = p[0], de = parseInt(q.fromBlock, 16), a = parseInt(q.toBlock, 16);
    if (q.topics && q.topics[0] === ENTERED) return LOGS_E.filter((l) => l.address === q.address && parseInt(l.blockNumber, 16) >= de && parseInt(l.blockNumber, 16) <= a);
    const A = new Set(q.address); return LOGS.filter((l) => A.has(l.address) && parseInt(l.blockNumber, 16) >= de && parseInt(l.blockNumber, 16) <= a); }
  if (m === 'eth_getTransactionReceipt') { const l = LOGS_E.find((x) => x.transactionHash === p[0]); return l ? { status: '0x1', logs: [l] } : null; }
  if (m === 'eth_call') return '0x';
  throw new Error('unexpected ' + m);
};
async function play(live, upTo) { while (live._S.readTo < upTo) { node.tip = Math.min(upTo + 3, node.tip + 293); await live.tick(); live.stepFor(1e9); } }
const dir = mkdtempSync(join(tmpdir(), 'life-replay-'));
try {
  const opt = { rpc, lignes, poolManager: '0x0', dir, seasonBlocks: SB, lifeEntry: LE, lifeRevive: LR };
  let live = createLifeLive(opt); await live.tick(); await play(live, d + 300);
  t('R0 the paid entries joined the first season', live._S.season.blocks.some((b) => b.adr === NEW) && live._S.season.blocks.some((b) => b.adr === OUSD));
  await play(live, d + SB - 1); node.tip = d + SB + 20; await live.tick(); live.stepFor(1e9);
  const s2 = live._S.season, st = JSON.parse(live.state()).season;
  t('R1 the paid block does not start the next season and waits, with its payer', s2.de > d + SB - 1 && !s2.blocks.some((b) => b.adr === NEW) && (st.waiting || []).some((w) => w.adr === NEW && w.payer === PAYER), JSON.stringify(st.waiting));
  t('R2 OUSD (kept as a base player) starts the next season', s2.blocks.some((b) => b.adr === OUSD && !b.joinedAt));
  /* R5 first: a restart now, before the replay, must still know NEW was paid */
  live = createLifeLive(opt); live.load(); live.stepFor(1e9);
  t('R5 a restart still knows the paid block', live._S.paid.has(NEW) && JSON.parse(live.state()).season.waiting.some((w) => w.adr === NEW));
  await play(live, d + 700);
  const W = live._S.world; live._S.stateCache = null; /* state() is cached 3 s for the viewers */
  t('R3 a $1 payment for the waiting block is a replay: it joins and leaves the waiting list', W.blocks.some((b) => b.adr === NEW) && !JSON.parse(live.state()).season.waiting.some((w) => w.adr === NEW));
  t('R4 a $1 payment for a block never entered is refused: no player, kept in season.refused', !W.blocks.some((b) => b.adr === NEVER) && (live._S.season.refused || []).some((r) => r.adr === NEVER), JSON.stringify(live._S.season.refused));
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
