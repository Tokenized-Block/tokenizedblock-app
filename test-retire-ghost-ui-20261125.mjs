/* test-retire-ghost-ui-20261125.mjs — Phil (2026-11-25): no paper/simulated ghost-mode board on the app.
 * The engine stays live as a tool (tourFantome, /api/fantome, mode-fantome.js, block brain).
 * This file only checks that the USER-VISIBLE frontend is gone, and that the engine is still wired.
 * DOES NOT PROVE: a browser render, or that fantome.json on the volume is untouched. */
import { readFileSync, existsSync } from 'node:fs';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const APP = lire('app.html');
const SRV = lire('serveur-web.js');
const DASH = lire('autonomous-dashboard.html');
const sansCommentairesHtml = (s) => s.replace(/<!--[\s\S]*?-->/g, '');
const appVisible = sansCommentairesHtml(APP);
const dashVisible = sansCommentairesHtml(DASH);

t('(1) no Market ghost card in app.html', !appVisible.includes('id="fantomeCarte"') && !APP.includes('<div class="carte" id="fantomeCarte">'));
t('(1) no control-panel ghost line', !appVisible.includes('id="bcFantome"') && !APP.includes('id="bcFantome"'));
t('(1) no leftover ghost hosts', !APP.includes('id="fantomeListe"') && !APP.includes('id="fantomeSous"') && !APP.includes('id="fantomeNote"'));
t('(1) no frontend fetch of /api/fantome', !APP.includes("fetch('/api/fantome'") && !APP.includes('fetch("/api/fantome"') && !APP.includes("fetch('/api/fantome/rejouer'"));
t('(1) no lireFantome / peindreFantome / peindreFantomePanneau', !APP.includes('function lireFantome') && !APP.includes('function peindreFantome') && !APP.includes('function peindreFantomePanneau') && !APP.includes('void peindreFantome') && !APP.includes('peindreFantomePanneau()'));
t('(1) no user-visible ghost-mode copy on the home page', !/Autonomous blocks\s*·\s*ghost mode/i.test(appVisible) && !/Reading the ghost ledgers/i.test(appVisible) && !/Ghost mode \(virtual\)/i.test(appVisible) && !/ghost ledgers/i.test(appVisible) && !/x402 earned/i.test(appVisible) && !/virtual treasury fed by its trading fees/i.test(appVisible));
t('(1) no user-visible ghost-mode copy on the Spore Block dashboard page', !/ghost mode/i.test(dashVisible) && !/mode fant[oô]me/i.test(dashVisible) && !/fantomeCarte/.test(DASH));
t('(1) the Wallet > Spore Block dashboard link remains once (not via the removed Market card)', (APP.match(/>Older agents dashboard<\/a>/g) || []).length === 1 && APP.includes('id="wAutoCarte"') && APP.includes('href="/autonomous-dashboard.html"'));

t('(2) the engine file is still there', existsSync(new URL('./mode-fantome.js', import.meta.url)));
t('(2) the server still imports the engine', /from '\.\/mode-fantome\.js'/.test(SRV));
t('(2) tourFantome is still defined', /async function tourFantome\s*\(/.test(SRV));
t('(2) the hourly job is still scheduled', /setTimeout\(\(\) => \{ void tourFantome\(\); \}, 240000\)/.test(SRV) && /setInterval\(\(\) => \{ void tourFantome\(\); \}, 5 \* 60 \* 1000\)/.test(SRV));
t('(2) /api/fantome and /api/fantome/rejouer are still served', /chemin === '\/api\/fantome' \|\| chemin === '\/api\/fantome\/rejouer'/.test(SRV));
t('(2) the server still answers the public ranking payload', /mode: 'ghost'/.test(SRV) && /classementFantome/.test(SRV) && /rejouer: \{ url: '\/api\/fantome\/rejouer'/.test(SRV));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);