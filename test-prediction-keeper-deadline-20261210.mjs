/* test-prediction-keeper-deadline-20261210 — the prediction keeper serves the EARLIEST DEADLINE first, and comes back soon while more is due.
 *   Found on prod 10/12 (read on chain, PredictionMarketV3 0x2b6e…452c): markets 158, 161, 171, 174 (daily, strikeAt 09/12 21:00 UTC) and 64
 *   (weekly, strikeAt 08/12 21:00) never got their line: lockStrike is only possible for GRACE (30 min) after strikeAt, the keeper sends ONE
 *   tx per 120 s round, and it sorted the due work by obsEnd, so the settles and hourlies of 21:00 (early obsEnd) went first and the
 *   locks of markets ending tomorrow or next week (late obsEnd) came after their window closed. A missed line = the market refunds.
 *   Proves: the order (deadline first), and the quicker next round after a send while more is due. Does NOT prove the live keeper
 *   catches every lock of a crowded 21:00 (that is read on /sante and on chain after the deploy). */
import { deciderPrediction, creerKeeperPrediction, BORNES_DEFAUT } from './prediction-keeper.js';
import { GRACE } from './prediction.js';
let n = 0, ko = 0;
const vu = (c, m) => { n++; if (!c) ko++; console.log((c ? 'ok  ' : 'KO  ') + m); };

const T = 1796850000; /* a "21:00" */
const mk = (id, o) => ({ id, state: 1, strike: 0n, strikeAt: null, obsEnd: T, ...o });
/* the crowd at T+60: settles of markets that ended at T, an hourly lock, and locks of a daily (ends T+1 day) and a weekly (ends T+5 days) */
const markets = [
  mk(1, { obsEnd: T, strike: 100n }),                              /* settle: deadline T + GRACE */
  mk(2, { obsEnd: T, strike: 100n }),                              /* settle */
  mk(3, { obsEnd: T + 86400, strikeAt: T }),                       /* daily lock: deadline T + GRACE */
  mk(4, { obsEnd: T + 5 * 86400, strikeAt: T }),                   /* weekly lock: deadline T + GRACE */
  mk(5, { obsEnd: T + 3 * 3600, strikeAt: T - GRACE + 120 }),      /* hourly lock that closes in 2 min: the most urgent */
  mk(6, { obsEnd: T - 2 * GRACE, strike: 100n }),                  /* expire: no deadline, last */
];
const d = deciderPrediction({ markets, nowS: T + 60 });
console.log('     order: ' + d.map((x) => x.id + ':' + x.action).join(' '));
vu(d[0].id === 5, 'the lock that closes first goes first (deadline T+120 beats every T+GRACE)');
vu(d[d.length - 1].id === 6 && d[d.length - 1].action === 'expire', 'an expire (a refund, no deadline) goes last');
const pos = (id) => d.findIndex((x) => x.id === id);
vu(pos(4) < pos(6) && pos(3) < pos(6), 'the daily and weekly locks are not behind the expire');
/* same deadline (T + GRACE): a lock before a settle — a missed lock kills the market, a missed settle still refunds by expire */
vu(pos(3) < pos(1) && pos(4) < pos(1), 'at the same deadline, the locks go before the settles');
vu(d.length === 6, 'nothing dropped (6 due, 6 planned)');

/* the quicker next round */
vu(typeof BORNES_DEFAUT.relanceMs === 'number' && BORNES_DEFAUT.relanceMs > 0 && BORNES_DEFAUT.relanceMs < BORNES_DEFAUT.intervalleMs,
  'a quicker follow-up round exists (relanceMs ' + BORNES_DEFAUT.relanceMs + ' < intervalleMs ' + BORNES_DEFAUT.intervalleMs + ')');
{ const k = creerKeeperPrediction({ desactive: 'test' });
  vu(typeof k.prochainDelai === 'function', 'the keeper says how long until its next round (prochainDelai)');
  if (typeof k.prochainDelai === 'function') {
    vu(k.prochainDelai({ fait: true }, 3) === BORNES_DEFAUT.relanceMs, 'sent, and 3 more were due: next round after relanceMs');
    vu(k.prochainDelai({ fait: true }, 1) === BORNES_DEFAUT.intervalleMs, 'sent the only one due: the normal pace');
    vu(k.prochainDelai({ fait: false }, 5) === BORNES_DEFAUT.intervalleMs, 'nothing sent (refused, node down): the normal pace, never a fast loop');
  } }
console.log('test-prediction-keeper-deadline-20261210: ' + (n - ko) + '/' + n + ' -- ' + (ko ? 'RED' : 'green'));
process.exit(ko ? 1 : 0);
