/* test-holders-ranking-app-20261119.mjs — Wallet > Holders > Ranking, the page side (owner 2026-11-19). AFFIRME on the REAL app.html:
 *   - a "Ranking" Holders panel button right after Hearts, visible, styled like its siblings (lkPuce in #wVaultSeg, data-v="rang");
 *   - its panel #wRang lives in the Holders card, shown by CSS only when data-v="rang" (never by the hidden attribute the painter owns);
 *   - peindreClassementWallet (extracted, EXECUTED on a tiny fake DOM with a fake fetch): the two lists drawn from /api/holders-ranking
 *     through holders-ranking.js's words, a row's button opens its block in the Brain panel, the URL carries no wallet, a failed read says
 *     "not read just now", an index still reading says "still reading", never a 0;
 *   - it is painted with the holders vault card; mutants on each of these must turn this test red.
 * NE PROUVE PAS: the rendering at 375 px in a browser, nor the live answer. */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
import { readFileSync } from 'node:fs';
import * as HR from './holders-ranking.js';
const APP0 = readFileSync(new URL('./app.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function fauxDom() {
  const els = new Map();
  const mk = (tag) => {
    const e = { tag, children: [], h: {}, attrs: {}, style: {}, innerHTML: '', hidden: true, className: '', type: '', _t: '',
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
  T('Ranking button right after Hearts, visible', incluEol(APP, '<button type="button" class="lkPuce" data-v="coeurs" aria-pressed="false">Hearts ♥</button>\n        <button type="button" class="lkPuce" data-v="rang" aria-pressed="false">Ranking</button>\n'));
  const seg = APP.slice(APP.indexOf('<div class="lkPuces wSeg" id="wVaultSeg"'), APP.indexOf('</div>', APP.indexOf('id="wVaultSeg"')));
  T('the Ranking button is in the Holders panels group', seg.includes('data-v="rang"'));
  const carte = APP.slice(APP.indexOf('<div class="carte" id="wVault"'), APP.indexOf('<div class="carte" id="wReceive"'));
  T('panel #wRang once, inside the Holders card, with its two tabs, two lists and rule', APP.split('id="wRang"').length === 2 && carte.includes('<div class="wCoeurs" id="wRang" hidden data-r="week">')
    && carte.includes('<button type="button" class="lkPuce on" data-r="week" aria-pressed="true">This week</button>') && carte.includes('<button type="button" class="lkPuce" data-r="all" aria-pressed="false">All time</button>')
    && carte.includes('id="wRangSemaine"') && carte.includes('id="wRangTout"') && carte.includes('id="wRangRegle"'));
  T('CSS shows #wRang only on data-v="rang"', /#wVault:not\(\[data-v="rang"\]\) #wRang[,{]/.test(APP.slice(APP.indexOf('/* game357: Wallet one section at a time'), APP.indexOf('/* game357: Wallet one section at a time') + 900)));
  T('ranking v2: the tabs switch the lists by CSS (data-r), wired by the same brancherSeg', APP.includes('#wRang:not([data-r="week"]) #wRangSemaine,#wRang:not([data-r="all"]) #wRangTout{display:none!important}')
    && APP.includes("brancherSeg($('#wRangSeg'), $('#wRang'), 'r');"));
  T('the module is imported', APP.includes("import * as HR from './holders-ranking.js';"));
  const pv = APP.slice(APP.indexOf('async function peindreVaultWallet() {'), APP.indexOf('async function peindrePointsWallet() {'));
  T('painted with the holders vault card', pv.includes('void peindreClassementWallet();'));
  const d = APP.indexOf('async function peindreClassementWallet() {'), f = APP.indexOf('setInterval(() => { try { wLockSuitCompte(); }', d);
  T('painter found', d > 0 && f > d);
  if (!(d > 0 && f > d)) return out;
  const src = APP.slice(d, f);
  T('no wallet in the ranking request', !/compte/.test(src.slice(0, src.indexOf('const nom'))));
  T('never "creator of" (owner: no favouritism)', !/creator of/i.test(src));
  const run = async (reponse) => {
    const { $, document } = fauxDom(); const urls = []; const ouverts = []; const faces = [];
    const fetch = async (u) => { urls.push(u); if (reponse instanceof Error) throw reponse; return { json: async () => reponse }; };
    const fn = new Function('$', 'document', 'fetch', 'HR', 'bcResoudre', 'court', 'allerA', 'choisirBrain', 'bcRepeindre', 'AbortSignal', 'bcOuvrirPop', 'dessin', src + '\nreturn peindreClassementWallet;')(
      $, document, fetch, HR, () => ({}), (a) => a.slice(0, 6) + '…', (x) => ouverts.push('aller:' + x), (b) => ouverts.push('brain:' + b), () => ouverts.push('repeint'), { timeout: () => null },
      (o) => ouverts.push('pop:' + JSON.stringify(o)), (adr, sym) => { faces.push(adr + '|' + sym); return '<svg data-face="' + adr + '"></svg>'; });
    await fn();
    return { $, urls, ouverts, faces };
  };
  {
    const { $, urls, ouverts, faces } = await run(REP);
    const sem = $('#wRangSemaine'), tout = $('#wRangTout');
    T('fetches /api/holders-ranking, nothing else', urls.length === 1 && urls[0] === '/api/holders-ranking');
    const [rang, face, corps, chiffres, bouton] = tout.children[0].children;
    T('all time: two rows; #1 has a medal', tout.children.length === 2 && rang.textContent === '🥇' && tout.children[1].children[0].textContent === '🥈' && tout.children[0].className === 'rgLigne rgPodium');
    T('the face: the app\'s own renderer, for that block', face.innerHTML === '<svg data-face="' + B2 + '"></svg>' && faces.includes(B2 + '|FOO') && face.attrs['aria-hidden'] === 'true');
    T('symbol from the answer, then a bar against the leader', corps.children[0].textContent === 'FOO' && corps.children[1].children[0].style.width === '100%' && tout.children[1].children[2].children[1].children[0].style.width === '62%');
    T('hearts big, TBLOCK burned small', chiffres.children[0].tag === 'b' && chiffres.children[0].textContent === '8 hearts' && chiffres.children[1].tag === 'small' && chiffres.children[1].textContent === '800 TBLOCK burned');
    T('this week: its own list (shortened block when no symbol)', sem.children.length === 1 && sem.children[0].children[2].children[0].textContent === '0xb1b1…');
    T('a row has an open button', bouton && bouton.tag === 'button' && bouton.textContent === 'open' && bouton.attrs['aria-label'] === 'Open FOO in its control panel');
    bouton.click();
    T('the button opens THAT block in its control panel (chat, unfolded, no switch)', ouverts.join() === ['brain:' + B2, 'pop:{"vue":"chat","deplier":true,"sansBasculer":true}', 'repeint'].join());
    T('says how far the hearts were read', $('#wRangToutTitre').textContent === 'Hearts read up to block 38,500,000.');
    T('the rule with the minimum read', $('#wRangRegle').textContent.startsWith('Blocks whose creator has at least 1,000 TBLOCK locked right now'));
    T('the panel is shown', $('#wRang').hidden === false);
    T('no wallet address in the panel', !/0x[0-9a-f]{40}/.test(sem.textContent + tout.textContent));
  }
  {
    const { $ } = await run(new Error('offline'));
    T('a failed read: "Not read just now.", no number', $('#wRangTout').textContent === 'Not read just now.' && $('#wRangToutTitre').textContent === '');
  }
  {
    const { $ } = await run({ ok: true, complete: false, reading: { hearts: true, lock: false, minHold: false }, minHold: '1', week: null, allTime: null });
    T('still reading: said in both lists, never a 0', $('#wRangSemaine').textContent === 'Still reading the chain — not ranked yet.' && $('#wRangTout').textContent === 'Still reading the chain — not ranked yet.');
  }
  {
    const { $ } = await run({ ...REP, week: [], unindexedBlocks: 4 });
    T('empty week + unresolved creators: both said, never a silent 0', $('#wRangSemaine').textContent === 'No heart on a holder’s block this week yet.4 hearted block(s) not ranked yet: their creator is still being read.');
  }
  return out;
}

let ok = 0, ko = 0;
const base = await verifier(APP0);
for (const m of base) { ko++; console.log('KO', m); }
if (!base.length) ok += base.checks;
const MUT = [
  ['#wVault:not([data-v="rang"]) #wRang,', ''],
  ['#wRang:not([data-r="week"]) #wRangSemaine,#wRang:not([data-r="all"]) #wRangTout{display:none!important}', ''],
  ['  void peindreClassementWallet(); /* 2026-11-19: Holders > Ranking */\n', ''],
  ["fetch('/api/holders-ranking', {", "fetch('/api/holders-ranking' + (compte ? '?compte=' + compte : ''), {"],
  ["try { choisirBrain(l.block); bcOuvrirPop(", "try { bcOuvrirPop("],
  ["peindre($('#wRangTout'), HR.rankingRows(r, 'allTime'));", "peindre($('#wRangTout'), HR.rankingRows(r, 'week'));"],
  ['const nom = (b) => (r && r.symboles && r.symboles[b]) || bcResoudre(b).sym || court(b);\n  const mk', 'const nom = (b) => bcResoudre(b).sym || court(b);\n  const mk'],
  ['<button type="button" class="lkPuce" data-v="rang" aria-pressed="false">Ranking</button>', '<button type="button" class="lkPuce" data-v="rang" aria-pressed="false" hidden>Ranking</button>'],
  ["face.innerHTML = dessin(l.block, sym) || '';", "face.innerHTML = '';"],
  ["plein.style.width = l.pct + '%';", "plein.style.width = '100%';"],
  ["if (vue.note) hote.append(mk('p', 'note', vue.note));", ''],
];
let tues = 0;
for (const [a, b] of MUT) {
  if (APP0.split(a).length !== 2) { ko++; console.log('KO mutant anchor missing or not unique', a.slice(0, 60)); continue; }
  let r; try { r = await verifier(APP0.replace(a, b)); } catch (e) { r = ['threw ' + e.message]; }
  if (r.length) tues++; else { ko++; console.log('KO mutant survives', a.slice(0, 60)); }
}
console.log(ok + '/' + (ok + ko) + ' — ' + tues + '/' + MUT.length + ' mutants killed' + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
