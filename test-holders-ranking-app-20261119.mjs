/* test-holders-ranking-app-20261119.mjs — Wallet > Holders > Ranking, the page side (owner 2026-11-19). AFFIRME on the REAL app.html:
 *   - a "Ranking" Holders panel button right after Hearts, visible, styled like its siblings (lkPuce in #wVaultSeg, data-v="rang");
 *   - its panel #wRang lives in the Holders card, shown by CSS only when data-v="rang" (never by the hidden attribute the painter owns);
 *   - peindreClassementWallet (extracted, EXECUTED on a tiny fake DOM with a fake fetch): the two lists drawn from /api/holders-ranking
 *     through holders-ranking.js's words, a row's button opens its block in the Brain panel, the URL carries no wallet, a failed read says
 *     "not read just now", an index still reading says "still reading", never a 0;
 *   - it is painted with the holders vault card; mutants on each of these must turn this test red.
 * NE PROUVE PAS: the rendering at 375 px in a browser, nor the live answer. */
import { readFileSync } from 'node:fs';
import * as HR from './holders-ranking.js';
const APP0 = readFileSync(new URL('./app.html', import.meta.url), 'utf8');

function fauxDom() {
  const els = new Map();
  const mk = (tag) => {
    const e = { tag, children: [], h: {}, attrs: {}, hidden: true, className: '', type: '', _t: '',
      get textContent() { return this._t + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
      set textContent(v) { this._t = String(v); this.children = []; },
      append(...xs) { this.children.push(...xs); }, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, f) { this.h[k] = f; },
      click() { if (this.h.click) this.h.click(); } };
    return e;
  };
  const $ = (sel) => { if (!els.has(sel)) els.set(sel, mk('div')); return els.get(sel); };
  return { $, document: { createElement: mk } };
}
const B1 = '0x' + 'b1'.repeat(20), B2 = '0x' + 'b2'.repeat(20);
const REP = { ok: true, complete: true, reading: { hearts: false, lock: false, minHold: false }, minHold: '1000000000000000000000', epoch: 7, unindexedBlocks: 0,
  week: [{ rank: 1, block: B1, hearts: '3', burned: '300000000000000000000' }],
  allTime: [{ rank: 1, block: B2, hearts: '8', burned: '800000000000000000000' }, { rank: 2, block: B1, hearts: '5', burned: '500000000000000000000' }],
  lusJusqua: { hearts: 38500000, lock: 38500000 }, symboles: { [B2]: 'FOO' } };

async function verifier(APP) {
  const out = []; out.checks = 0;
  const T = (m, c) => { out.checks++; if (!c) out.push(m); };
  T('Ranking button right after Hearts, visible', APP.includes('<button type="button" class="lkPuce" data-v="coeurs" aria-pressed="false">Hearts ♥</button>\n        <button type="button" class="lkPuce" data-v="rang" aria-pressed="false">Ranking</button>\n'));
  const seg = APP.slice(APP.indexOf('<div class="lkPuces wSeg" id="wVaultSeg"'), APP.indexOf('</div>', APP.indexOf('id="wVaultSeg"')));
  T('the Ranking button is in the Holders panels group', seg.includes('data-v="rang"'));
  const carte = APP.slice(APP.indexOf('<div class="carte" id="wVault"'), APP.indexOf('<div class="carte" id="wReceive"'));
  T('panel #wRang once, inside the Holders card, with its two lists and rule', APP.split('id="wRang"').length === 2 && carte.includes('<div class="wCoeurs" id="wRang" hidden>')
    && carte.includes('id="wRangSemaine"') && carte.includes('id="wRangTout"') && carte.includes('id="wRangRegle"'));
  T('CSS shows #wRang only on data-v="rang"', /#wVault:not\(\[data-v="rang"\]\) #wRang[,{]/.test(APP.slice(APP.indexOf('/* game357: Wallet one section at a time'), APP.indexOf('/* game357: Wallet one section at a time') + 900)));
  T('the module is imported', APP.includes("import * as HR from './holders-ranking.js';"));
  const pv = APP.slice(APP.indexOf('async function peindreVaultWallet() {'), APP.indexOf('async function peindrePointsWallet() {'));
  T('painted with the holders vault card', pv.includes('void peindreClassementWallet();'));
  const d = APP.indexOf('async function peindreClassementWallet() {'), f = APP.indexOf('setInterval(() => { try { wLockSuitCompte(); }', d);
  T('painter found', d > 0 && f > d);
  if (!(d > 0 && f > d)) return out;
  const src = APP.slice(d, f);
  T('no wallet in the ranking request', !/compte/.test(src.slice(0, src.indexOf('const nom'))));
  const run = async (reponse) => {
    const { $, document } = fauxDom(); const urls = []; const ouverts = [];
    const fetch = async (u) => { urls.push(u); if (reponse instanceof Error) throw reponse; return { json: async () => reponse }; };
    const fn = new Function('$', 'document', 'fetch', 'HR', 'bcResoudre', 'court', 'allerA', 'choisirBrain', 'bcRepeindre', 'AbortSignal', 'bcOuvrirPop', src + '\nreturn peindreClassementWallet;')(
      $, document, fetch, HR, () => ({}), (a) => a.slice(0, 6) + '…', (x) => ouverts.push('aller:' + x), (b) => ouverts.push('brain:' + b), () => ouverts.push('repeint'), { timeout: () => null }, () => ouverts.push('pop'));
    await fn();
    return { $, urls, ouverts };
  };
  {
    const { $, urls, ouverts } = await run(REP);
    const sem = $('#wRangSemaine'), tout = $('#wRangTout');
    T('fetches /api/holders-ranking, nothing else', urls.length === 1 && urls[0] === '/api/holders-ranking');
    T('this week: one row, named (shortened block when no symbol), hearts and TBLOCK burned', sem.children.length === 1 && sem.children[0].children[0].textContent === '#1 0xb1b1…' && sem.children[0].children[2].textContent === '3 hearts · 300 TBLOCK burned');
    T('all time: two rows, symbol from the answer', tout.children.length === 2 && tout.children[0].children[0].textContent === '#1 FOO' && tout.children[1].children[2].textContent === '5 hearts · 500 TBLOCK burned');
    const bouton = tout.children[0].children[4];
    T('a row has an open button', bouton && bouton.tag === 'button' && bouton.textContent === 'open' && bouton.attrs['aria-label'] === 'Open FOO in its control panel');
    bouton.click();
    T('the button opens THAT block in its control panel', ouverts.join() === ['brain:' + B2, 'pop', 'repeint'].join());
    T('all time title says how far the hearts were read', $('#wRangToutTitre').textContent === 'All time — read up to block 38,500,000');
    T('the rule with the minimum read', $('#wRangRegle').textContent.startsWith('Blocks whose creator has at least 1,000 TBLOCK locked right now'));
    T('the panel is shown', $('#wRang').hidden === false);
    T('no wallet address in the panel', !/0x[0-9a-f]{40}/.test(sem.textContent + tout.textContent));
  }
  {
    const { $ } = await run(new Error('offline'));
    T('a failed read: "not read just now", no number', $('#wRangTout').textContent === 'Ranking not read just now' && $('#wRangToutTitre').textContent === 'All time');
  }
  {
    const { $ } = await run({ ok: true, complete: false, reading: { hearts: true, lock: false, minHold: false }, minHold: '1', week: null, allTime: null });
    T('still reading: said in both lists, never a 0', $('#wRangSemaine').textContent === 'Ranking still reading the chain — not ranked yet' && $('#wRangTout').textContent === 'Ranking still reading the chain — not ranked yet');
  }
  return out;
}

let ok = 0, ko = 0;
const base = await verifier(APP0);
for (const m of base) { ko++; console.log('KO', m); }
if (!base.length) ok += base.checks;
const MUT = [
  ['#wVault:not([data-v="rang"]) #wRang,', ''],
  ['  void peindreClassementWallet(); /* 2026-11-19: Holders > Ranking */\n', ''],
  ["fetch('/api/holders-ranking', {", "fetch('/api/holders-ranking' + (compte ? '?compte=' + compte : ''), {"],
  ["k.addEventListener('click', () => { try { choisirBrain(l.bloc); bcOuvrirPop({ vue: 'chat', deplier: true, sansBasculer: true }); bcRepeindre(); } catch (_) {} });\n        d.append(' ', k);\n      }\n      hote.append(d);\n    }\n  };\n  peindre($('#wRangSemaine')", "k.addEventListener('click', () => { try { bcOuvrirPop({ vue: 'chat', deplier: true, sansBasculer: true }); bcRepeindre(); } catch (_) {} });\n        d.append(' ', k);\n      }\n      hote.append(d);\n    }\n  };\n  peindre($('#wRangSemaine')"],
  ["peindre($('#wRangTout'), HR.rankingLines(r, 'allTime', nom));", "peindre($('#wRangTout'), HR.rankingLines(r, 'week', nom));"],
  ['const nom = (b) => (r && r.symboles && r.symboles[b]) || bcResoudre(b).sym || court(b);\n  const peindre', 'const nom = (b) => bcResoudre(b).sym || court(b);\n  const peindre'],
  ['<button type="button" class="lkPuce" data-v="rang" aria-pressed="false">Ranking</button>', '<button type="button" class="lkPuce" data-v="rang" aria-pressed="false" hidden>Ranking</button>'],
];
let tues = 0;
for (const [a, b] of MUT) {
  if (APP0.split(a).length !== 2) { ko++; console.log('KO mutant anchor missing or not unique', a.slice(0, 60)); continue; }
  let r; try { r = await verifier(APP0.replace(a, b)); } catch (e) { r = ['threw ' + e.message]; }
  if (r.length) tues++; else { ko++; console.log('KO mutant survives', a.slice(0, 60)); }
}
console.log(ok + '/' + (ok + ko) + ' — ' + tues + '/' + MUT.length + ' mutants killed' + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
