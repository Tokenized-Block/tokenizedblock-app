/* test-partager-block-20261119.mjs — the control panel's Share button (Phil 2026-11-19: "un bouton share … partage organique").
 * Executes bcPartagerBlock with fakes: the link is /?block=<lowercase>&chain=<chain>&ref=<block>; the share sheet when there is one,
 *   otherwise the clipboard; without a block, it says so and shares nothing. Mutant witnesses on each rule.
 * ⛔ DOES NOT PROVE a real phone share sheet or the link preview image. */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
import { readFileSync } from 'node:fs';
const APP = readFileSync(new URL('./app.html', import.meta.url), 'utf8');
function extraire(app) {
  const d = app.indexOf('function bcPartagerBlock() {'); const f = indexEol(app, '\nfunction bcOuvrirPop(', d);
  return app.slice(d, f);
}
async function verifier(app) {
  const ko = [];
  if (!/<button type="button" class="bouton sec" id="bcPartager" aria-label="Share this block">Share<\/button>/.test(app)) ko.push('no Share button in the panel header');
  if (!/\$\('#bcPartager'\)\.addEventListener\('click', bcPartagerBlock\);/.test(app)) ko.push('the button is not wired');
  const src = extraire(app);
  const run = async (adr, avecShare) => {
    const notes = [], partages = [], copies = [];
    const nav = avecShare ? { share: async (o) => { partages.push(o); } } : { clipboard: { writeText: async (t) => { copies.push(t); } } };
    const f = new Function('brainAdr', 'bcMessage', 'bcResoudre', 'court', 'ADRESSE', 'CHAINE', 'location', 'navigator', src + '\nreturn bcPartagerBlock;')(
      adr, (n, r, t) => notes.push(t), () => ({ sym: 'TBOT' }), (a) => a.slice(0, 6), /^0x[0-9a-fA-F]{40}$/, 8453, { origin: 'https://tokenizedblock.space' }, nav);
    f(); await new Promise((r) => setTimeout(r, 5));
    return { notes, partages, copies };
  };
  const A = '0xB200000000000000000000D6E675DCF9B44A5080';
  const url = 'https://tokenizedblock.space/?block=' + A.toLowerCase() + '&chain=8453&ref=' + A.toLowerCase();
  const s1 = await run(A, true);
  if (!(s1.partages.length === 1 && s1.partages[0].url === url && /TBOT/.test(s1.partages[0].title))) ko.push('share sheet: wrong link or title ' + JSON.stringify(s1.partages));
  const s2 = await run(A, false);
  if (!(s2.copies.length === 1 && s2.copies[0].endsWith(' ' + url) && s2.notes.some((n) => n.includes('Link copied')))) ko.push('no share sheet: the link is not copied / not said');
  const s3 = await run(null, true);
  if (s3.partages.length || !s3.notes.some((n) => /Pick a block first/.test(n))) ko.push('without a block it shares something');
  return ko;
}
const ko = await verifier(APP);
for (const k of ko) console.log('KO', k);
const MUT = [
  ["'&chain=' + CHAINE + '&ref=' + adr", "'&chain=' + CHAINE"],
  ['if (navigator.share) {', 'if (false) {'],
  ["if (!a || !ADRESSE.test(String(a).toLowerCase())) { note('Pick a block first, then Share.'); return; }", ''],
  ["$('#bcPartager').addEventListener('click', bcPartagerBlock);", ''],
];
let tues = 0;
for (const [a, b] of MUT) { if (!APP.includes(a)) { console.log('KO anchor', a.slice(0, 50)); continue; } let r; try { r = await verifier(APP.replace(a, b)); } catch (e) { r = ['threw']; } if (r.length) tues++; else console.log('KO survives', a.slice(0, 50)); }
console.log((ko.length === 0 && tues === MUT.length ? 'ok' : 'KO') + ' partager-block — 5 checks, ' + tues + '/' + MUT.length + ' mutants');
if (ko.length || tues !== MUT.length) process.exit(1);
