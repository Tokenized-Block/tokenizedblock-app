/* test-brain-copy-20261125.mjs — Phil (2026-11-25): no internal dev note on the Brain AI card.
 * "TBLOCK is not forced" was leaking next to the 128-neuron blurb. The engine is unchanged.
 * DOES NOT PROVE: a browser render of the Brain tab. */
import { readFileSync, readdirSync } from 'node:fs';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const visible = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

const APP = lire('app.html');
const vis = visible(APP);
const htmlFiles = readdirSync(new URL('./', import.meta.url)).filter((f) => f.endsWith('.html'));

t('(1) the old dev note is gone from app.html', !/TBLOCK is not forced/i.test(APP) && !/Pick any listed block\s+[—-]\s+TBLOCK is not forced/i.test(vis));
t('(1) the Brain card keeps a clean user line', /128 spiking neurons per block, seeded by its address\./.test(vis) && /A real neuron brain/.test(vis) && !/Not an LLM/.test(vis) /* Phil 01/12: say what it is, not what it is not */ && /never signs anything/.test(vis) && /Pick any listed block\./.test(vis));
t('(1) the Brain card no longer trails into a forced-TBLOCK aside', !/Pick any listed block[^<]{0,80}TBLOCK/i.test(vis));

const leaks = [];
const leakRe = /TBLOCK is not forced|not hardcoded|not hard-coded|not hard coded|(?:^|[^a-z])not forced/gi;
for (const f of htmlFiles) {
  const v = visible(lire(f));
  let m;
  leakRe.lastIndex = 0;
  while ((m = leakRe.exec(v))) leaks.push(f + ': ' + v.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40).replace(/\s+/g, ' ').trim());
}
t('(2) no "not forced" / "not hardcoded" dev note in visible HTML', leaks.length === 0, leaks.slice(0, 8).join(' | '));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);