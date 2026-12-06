/* test-spore-weekend-note-20261206.mjs -- a Spore's waiting tiles now say why on a US weekend (usWeekend, New York time).
 *   DOES NOT PROVE: holidays (the feed is also held then; the note is not shown -- it only claims what the weekday proves). */
import { usWeekend, WEEKEND_NOTE } from './spore-look.js';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + d : '')); } };
const at = (s) => Date.parse(s);
t('W Sunday 2026-12-06 14:51 UTC (the screenshot, feeds held since Friday): weekend', usWeekend(at('2026-12-06T14:51:00Z')));
t('Friday 2026-12-04 23:10 UTC = 18:10 in New York: not yet', !usWeekend(at('2026-12-04T23:10:00Z')));
t('Saturday 00:30 UTC = Friday 19:30 in New York: not yet (New York time, not UTC)', !usWeekend(at('2026-12-05T00:30:00Z')));
t('Saturday 05:00 UTC = Saturday 00:00 in New York: weekend', usWeekend(at('2026-12-05T05:00:00Z')));
t('Monday 2026-12-07 03:00 UTC = Sunday 22:00 in New York: still weekend', usWeekend(at('2026-12-07T03:00:00Z')));
t('Monday 2026-12-07 06:00 UTC = Monday 01:00 in New York: weekday', !usWeekend(at('2026-12-07T06:00:00Z')));
t('a bad clock does not throw and shows nothing', usWeekend(NaN) === false);
t('the note names the cause and when it ends, no figure', /closed for the weekend/.test(WEEKEND_NOTE) && /Monday/.test(WEEKEND_NOTE) && !/\d/.test(WEEKEND_NOTE));
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
