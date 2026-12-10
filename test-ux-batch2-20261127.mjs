// test-ux-batch2-20261127.mjs -- UX batch 2 (visual only): the birth celebration, the Game tiles, the Slots Spin button as the wallet status.
// Proves: celebrate() is capped, theme-coloured, removed after 800 ms, nothing under reduced motion, called ONLY right after the two
// "it is alive" lines; the tiles wrap to 2 lines; the Spin label changes only around the wallet prompt and is restored in finally;
// the calldata path (envoyerAppels(plan.appels, c)) is untouched. DOES NOT PROVE the browser rendering (see the shots), a real wallet.
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const app = lire('app.html'), mo = lire('ux-motion.js');

/* (1) celebrate(): a fake window, no DOM library */
const M = await import(new URL('./ux-motion.js', import.meta.url));
t('ux-motion: celebrate, BURST_MAX = 42, BURST_MS = 800 exported', typeof M.celebrate === 'function' && M.BURST_MAX === 42 && M.BURST_MS === 800);
const fake = (reduce) => {
  const appended = [], frames = []; let now = 0, fills = [];
  const el = { classList: { add() {}, remove() {} }, offsetWidth: 1, getBoundingClientRect: () => ({ left: 10, top: 20, width: 300, height: 40, bottom: 60 }), scrollIntoView() {} };
  const canvas = { removed: false, setAttribute() {}, remove() { this.removed = true; },
    getContext: () => ({ setTransform() {}, clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {}, fillRect() {}, set fillStyle(v) { fills.push(v); }, globalAlpha: 1 }) };
  const w = { innerWidth: 390, innerHeight: 844, devicePixelRatio: 2, performance: { now: () => now },
    matchMedia: () => ({ matches: reduce }), requestAnimationFrame: (f) => frames.push(f),
    getComputedStyle: () => ({ getPropertyValue: (k) => (k === '--accent' ? '#35d3f0' : k === '--accent2' ? 'hsl(168 85% 76%)' : ''), color: '#fff' }),
    document: { createElement: () => canvas, documentElement: {}, body: { append: (c) => appended.push(c) } } };
  return { w, el, canvas, appended, frames, fills, tick: (ms) => { now = ms; const f = frames.shift(); if (f) f(ms); } };
};
{ const f = fake(true); const n = M.celebrate(f.el, f.w); t('celebrate: reduced motion draws nothing (0, no canvas)', n === 0 && f.appended.length === 0); }
{ const f = fake(false); const n = M.celebrate(f.el, f.w);
  t('celebrate: 42 particles, one canvas on the page', n === 42 && f.appended.length === 1);
  f.tick(16);
  t('celebrate: colours are the theme tokens only', f.fills.length > 0 && f.fills.every((c) => c === '#35d3f0' || c === 'hsl(168 85% 76%)'));
  t('celebrate: still drawing at 400 ms', (f.tick(400), !f.canvas.removed && f.frames.length === 1));
  f.tick(800); t('celebrate: the canvas is gone at 800 ms, no frame left', f.canvas.removed && f.frames.length === 0); }
t('celebrate: no element, nothing', M.celebrate(null, fake(false).w) === 0);
t('ux-motion: the burst canvas never takes a click', /\.uxBurst\{[^}]*pointer-events:none/.test(mo));
t('ux-motion: celebrate touches no transaction', !/eth_send|sendTransaction|request\(/.test(mo.slice(mo.indexOf('export function celebrate'))));

/* (2) app.html: imported and called only after the two "alive" lines */
t('app: celebrate imported from ux-motion.js', /import \{ installMotion, watchBusy, celebrate \} from '\.\/ux-motion\.js';/.test(app));
const calls = [...app.matchAll(/try \{ celebrate\(e\); \} catch \(_\)/g)].map((m) => m.index);
/* 2026-12-10: 3 since the birth in one signature (cfa80a50, 2026-12-09): its confirmed line says "is born: created, … in one signature" */
t('app: exactly 3 celebrate calls', calls.length === 3, String(calls.length));
for (const i of calls) { const before = app.slice(Math.max(0, i - 700), i);
  t('app: celebrate right after an "alive" / "born" success line (wOk)', /is alive|It is alive|is born: created/.test(before) && /className = 'note wOk'/.test(before)); }
t('app: no other celebrate( call', (app.match(/celebrate\(/g) || []).length === 3);

/* (3) Game tiles: the title and the line under it wrap to 2 lines instead of an ellipsis */
t('app: game tiles wrap on 2 lines', app.includes('.jeuJeu span,.jeuJeu em:not([hidden]){white-space:normal;overflow:hidden;text-overflow:clip;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-height:1.3}'));

/* (4) Slots: the Spin button says "Confirm in your wallet" while the wallet is open, restored in finally; calldata path untouched */
const a = app.indexOf('let bRail = null;'), b = app.indexOf('} finally {', a), sp = app.slice(a, b + 400);
t('slots: the Spin label is set just before the wallet call', /if \(quoi === 'spin'\) \{ dit\('Confirm in your wallet…'\); bRail = \$\('#slotsSpin'\);[^\n]*bRail\.dataset\.rail = 'sign';/.test(sp));
t('slots: restored in finally (text, rail flag)', /\} finally \{\s*if \(bRail && bRail\.dataset\) \{ if \(bRail\.dataset\.railIdle\) bRail\.textContent = bRail\.dataset\.railIdle; delete bRail\.dataset\.railIdle; delete bRail\.dataset\.rail; \}/.test(sp));
t('slots: bRail never reaches the calls', !/bRail[^\n]*appels|appels[^\n]*bRail/.test(sp));
/* 2026-12-10: 12 — three of the 11 now pass { exigeAtomique } (2026-12-04, a plan that promised one batch goes whole or not at all), plus the V4 roll's batch */
t('calldata path: the 12 envoyerAppels(plan.appels, c…) sites are all there', (app.match(/envoyerAppels\(plan\.appels, c[,)]/g) || []).length === 12);

/* (5) the stamp */
const m = app.match(/data-build="(\d{8})-game(\d+)"/);
t('stamp: game702 or later, also in <code>', !!m && +m[2] >= 702 && app.includes('<code>' + m[1] + '-game' + m[2] + '</code>'), m && m[0]);

console.log('\n' + ok + ' ok, ' + ko + ' ko');
process.exit(ko ? 1 : 0);