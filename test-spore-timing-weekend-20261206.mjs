/* test-spore-timing-weekend-20261206.mjs -- game880. Sunday 2026-12-06, every stock feed held since Friday: Spore vaults still BOUGHT at
 *   10:55, 10:57, 14:11, 14:12 UTC, because the gate opened on a reference NOT READ (recorder's 4 min after a boot, or backing off).
 *   On a New York weekend the calendar alone says the reference is held: a missing read now holds the trade. A weekday is unchanged.
 *   RED on the version before (HEAD's spore-timing.js, copied to _tmp/spore-timing.old.mjs by this run's caller).
 *   DOES NOT PROVE: holidays (only a reading knows them) -- a weekday with no read still trades, as before. */
import * as T from './spore-timing.js';
import { usWeekend as lookWeekend } from './spore-look.js';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + d : '')); } };
const S = (iso) => Math.floor(Date.parse(iso) / 1000);
const SUN = S('2026-12-06T14:11:10Z'), SAT_EARLY = S('2026-12-05T00:30:00Z'), MON = S('2026-12-07T15:00:00Z');
const g = (G, o) => G.sporeTimingGate({ waitS: 3600, waitingSinceS: null, ...o });

let OLD = null; try { OLD = await import('./_tmp/spore-timing.old.mjs'); } catch (_) { OLD = null; }
if (OLD) {
  t('W RED on the old gate: Sunday 14:11 UTC (the real buy), reference not read -> it let the buy go', g(OLD, { buy: true, read: null, nowS: SUN }).go === true);
} else console.log('  --  old version not found (run: git show <before>:spore-timing.js > _tmp/spore-timing.old.mjs)');

const a = g(T, { buy: true, read: null, nowS: SUN });
t('S1 Sunday, reference not read: the buy is HELD, and says why', a.go === false && /weekend/.test(a.why), JSON.stringify(a));
const b = g(T, { buy: false, read: null, nowS: SUN });
t('S2 Sunday, not read: a hold-rule sale is held too (rule 2: no sale on a held price; the vault\'s own stop still acts on chain)', b.go === false);
const c = g(T, { buy: true, read: { fraicheur: 'A_JOUR', gapPct: 0.4, ageS: 900 }, nowS: SUN });
t('S3 Sunday, a STALE read (15 min): held as well', c.go === false);
t('S4 a buy already waiting keeps its start time while held', g(T, { buy: true, read: null, nowS: SUN, waitingSinceS: SUN - 100 }).waitingSinceS === SUN - 100);
t('S5 Friday 19:30 in New York (Saturday 00:30 UTC), not read: NOT a weekend yet -> goes as before', g(T, { buy: true, read: null, nowS: SAT_EARLY }).go === true);
t('S6 Monday, not read: goes as before (a read failure is not a refusal on a weekday)', g(T, { buy: true, read: null, nowS: MON }).go === true);
t('S7 Monday, read and live, pool under the reference: goes', g(T, { buy: true, read: { fraicheur: 'A_JOUR', gapPct: -0.1, ageS: 30 }, nowS: MON }).go === true);
t('S8 a bad clock (nowS NaN), not read: not a weekend -> unchanged behaviour', g(T, { buy: true, read: null, nowS: NaN }).go === true);
/* the page's copy (spore-look.js, served without importing this file) must say the same day as the gate */
let twin = true;
for (let h = 0; h < 24 * 14; h += 1) { const ms = Date.parse('2026-12-01T00:00:00Z') + h * 3600000; if (T.usWeekend(ms) !== lookWeekend(ms)) { twin = false; break; } }
t('T twin: spore-look.js usWeekend == spore-timing.js usWeekend, hour by hour over two weeks', twin);
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
