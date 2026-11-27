// test-si-retired-20261127.mjs -- item 1 (Phil 2026-11-27: "retire le S.I"): the Manual | S.I toggle is gone from the panel Trade view,
// nothing can start S.I, a run saved in a browser is dropped, and the swap path (ticket -> brain gate -> plan -> wallet) is untouched.
// DOES NOT PROVE the browser rendering (see the box shots), a real wallet.
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const app = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
const trade = app.slice(app.indexOf('<div class="bcVue" id="bc-trade">'), app.indexOf('<div class="bcVue" id="bc-brain">'));
t('no Manual / S.I tab in the Trade view', !/data-mode=/.test(trade) && !/>S\.I</.test(trade) && !/>Manual</.test(trade));
t('no data-mode anywhere in app.html (no code repaints a toggle)', !/data-mode/.test(app));
t('no .bcMode CSS left', !/\.bcMode/.test(app));
t('the old limits block stays hidden (no code un-hides it)', /<div class="bcLimites" id="bcLimites" hidden>/.test(app) && !/\$\('#bcLimites'\)\.hidden\s*=\s*(false|!)/.test(app));
t('Start S.I is wired to nothing', !/\$\('#bcArmer'\)\.addEventListener/.test(app));
t('bcAifiDemarrer is never called (only its definition)', (app.match(/bcAifiDemarrer\(/g) || []).length === 1 && /async function bcAifiDemarrer\(\)/.test(app));
t('a saved S.I run is removed on load, never restored', !/\nbcAifiCharger\(\);/.test(app) && /\ntry \{ localStorage\.removeItem\(BC_CLE_AIFI\); \} catch \(_\)/.test(app));
t('bc.aifi is only ever set by bcAifiCharger / bcAifiDemarrer (both unreachable now)', (app.match(/bc\.aifi = \{/g) || []).length === 2);
t('the tour no longer says "switch S.I on"', !/switch S\.I on/.test(app));
t('the Chat "Trade for me" buy button names the real amount, not "S.I amount"', !/S\.I amount/.test(app) && /\['Buy ' \+ \(\(\(\$\('#bcLimTrade'\) \|\| \{\}\)\.value/.test(app));
t('no visible sentence points to "S.I settings"', !/S\.I settings/.test(app));
t('the Manual ticket is still there: Buy / Sell, amount, currency, Review', /data-cote="buy"/.test(trade) && /data-cote="sell"/.test(trade) && /id="bcMontant"/.test(trade) && /id="bcDevise"/.test(trade) && /id="bcTicketGo"/.test(trade));
/* the swap path is byte-for-byte the same functions: their bodies are pinned by hash against the game702 file */
import { createHash } from 'node:crypto';
const body = (src, head) => { const i = src.indexOf(head); if (i < 0) return null; let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) return src.slice(i, k + 1); } } return null; };
const H = (x) => (x ? createHash('sha256').update(x).digest('hex').slice(0, 16) : 'MISSING');
const PIN = JSON.parse(readFileSync(new URL('./test-si-retired-20261127.pins.json', import.meta.url), 'utf8'));
for (const [head, h] of Object.entries(PIN)) t('swap path unchanged: ' + head, H(body(app, head)) === h, H(body(app, head)) + ' vs ' + h);
console.log('\n' + ok + ' ok, ' + ko + ' ko');
process.exit(ko ? 1 : 0);