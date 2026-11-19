/* test-feed-cote-a-cote-20261119.mjs — Feed tab, Live and Blocks talking SIDE BY SIDE (Phil 2026-11-19, with a sketch).
 * AFFIRMS (by RUNNING app.html's own chip code — from `const PLI_CLE` to `basculerCarte` — on a small fake DOM):
 *  W1 wide (>= 1100 px), nothing kept: "Both" is on, Live AND Blocks talking are open, chips read Both · Live · Blocks talking,
 *     the columns' height is MEASURED (viewport - columns' top - bottom bar - 14), not a constant.
 *  W2 picking Live shows Live alone and keeps { ouverte: 'Live', deux: false } in this browser.
 *  W3 that choice is read back on the next visit (one card, not Both).
 *  W4 Both kept, then a NARROW screen: one card (Live), the Both chip hidden.
 *  W5 narrow, nothing kept: Live alone, as before.
 *  W6 side by side, the header of Blocks talking closes it and leaves Live (never an empty screen).
 *  W7 storage that THROWS (private window): Both still shows on wide, nothing crashes.
 *  W8 crossing 1100 px on resize: Both -> one card, without writing a choice.
 *  W9 every id still reachable (#sfLive, #sfParoles, #sfLiveNote, #sfFil…) and the hidden cards get no chip.
 *  C1 the CSS: the two-column grid, the measured height and overflow-y:auto live ONLY inside @media (min-width:1100px);
 *     Live is column 1, Blocks talking column 2.
 *  MUTANT WITNESSES: each mutant below must turn at least one check red, or the check proves nothing.
 * DOES NOT PROVE: the real browser layout (measured by hand in the browser pane at 1440x900 and 375x812, see the commit),
 *   nor that Live's "load older" fires inside its column with real chain data (no data in the local harness).
 */
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('./app.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

let n = 0, ko = 0;
const ok = (c, m) => { n += 1; if (!c) { ko += 1; console.log('KO  ' + m); } else console.log('ok  ' + m); };

/* ── the code under test, cut from app.html ── */
const debut = html.indexOf('const PLI_CLE = ');
const fin = html.indexOf('/* ⛔ LA COLONNE DE ZOOM NE DOIT PAS DISPARAITRE');
ok(debut > 0 && fin > debut, 'the Feed chip code is found in app.html');
const SRC = html.slice(debut, fin);

/* ── a fake DOM, just what that code touches ── */
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.parent = null; this._t = ''; this.id = '';
    this._cls = new Set(); this.dataset = {}; this._attr = new Map(); this._ev = {}; this.hidden = false; this.title = ''; this.type = '';
    const self = this;
    this.classList = { add: (...c) => c.forEach((x) => self._cls.add(x)), remove: (...c) => c.forEach((x) => self._cls.delete(x)),
      contains: (c) => self._cls.has(c), toggle: (c, f) => { const on = f === undefined ? !self._cls.has(c) : !!f; on ? self._cls.add(c) : self._cls.delete(c); return on; } };
    const props = new Map();
    this.style = { setProperty: (k, v) => props.set(k, v), getPropertyValue: (k) => props.get(k) || '' };
  }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this._cls].join(' '); }
  set textContent(v) { this._t = String(v); this.children = []; }
  get textContent() { return this._t + this.children.map((c) => c.textContent).join(''); }
  setAttribute(k, v) { this._attr.set(k, String(v)); }
  getAttribute(k) { return this._attr.has(k) ? this._attr.get(k) : null; }
  get firstElementChild() { return this.children[0] || null; }
  _detach() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } }
  appendChild(c) { c._detach(); c.parent = this; this.children.push(c); return c; }
  insertBefore(c, ref) { if (c === ref) return c; c._detach(); c.parent = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
  replaceWith(nv) { const p = this.parent; const i = p.children.indexOf(this); nv._detach(); p.children[i] = nv; nv.parent = p; this.parent = null; }
  remove() { this._detach(); }
  addEventListener(t, f) { (this._ev[t] = this._ev[t] || []).push(f); }
  click() { for (const f of this._ev.click || []) f({ preventDefault() {} }); }
  scrollIntoView() {}
  getBoundingClientRect() { return { top: this._top ?? 100, height: this._h ?? 70, left: 0, width: 100, bottom: (this._top ?? 100) + (this._h ?? 70) }; }
  _matches(sel) {
    const re = /#([\w-]+)|\.([\w-]+)|\[data-([\w-]+)="([^"]*)"\]|^([a-z]+)/gi; let m, any = false;
    while ((m = re.exec(sel))) { any = true;
      if (m[1] && this.id !== m[1]) return false;
      if (m[2] && !this._cls.has(m[2])) return false;
      if (m[3] && this.dataset[m[3].replace(/-(\w)/g, (_, x) => x.toUpperCase())] !== m[4]) return false;
      if (m[5] && this.tagName !== m[5].toUpperCase()) return false; }
    return any;
  }
  _all() { return this.children.flatMap((c) => [c, ...c._all()]); }
  querySelectorAll(sel) { const s = sel.trim();
    if (s.startsWith(':scope >')) { const x = s.slice(8).trim(); return this.children.filter((c) => c._matches(x)); }
    return this._all().filter((c) => c._matches(s)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
const mk = (tag, { id, cls, txt } = {}) => { const e = new El(tag); if (id) e.id = id; if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
function carte(titre, sous, ids, attrs = {}) {
  const c = mk('div', { cls: 'carte', id: attrs.id });
  if (attrs.hidden) c.hidden = true;
  c.appendChild(mk('p', { cls: 'titre', txt: titre }));
  c.appendChild(mk('p', { cls: 'sous', txt: sous }));
  for (const id of ids) c.appendChild(mk(id.startsWith('ul') ? 'ul' : 'p', { id: id.split(':')[1], cls: id.startsWith('ul') ? 'fil' : 'note' }));
  return c;
}
function monde({ large, stockage = null, jette = false }) {
  const racine = mk('html');
  const volet = mk('section', { id: 'v-social', cls: 'volet on' });
  racine.appendChild(volet);
  volet.appendChild(carte('The feed', 'Real transfers', ['ul:sfFil', 'p:sfNote']));
  volet.appendChild(carte('Blocks talking', 'What each block’s brain notices', ['ul:sfParoles', 'p:sfParolesNote']));
  volet.appendChild(carte('Live', 'Everything happening to blocks on Base, live.', ['p:sfLiveFiltres', 'ul:sfLive', 'p:sfLiveNote']));
  volet.appendChild(carte('OpenLaunch · live on Base', 'Tokens from openlaunch', ['ul:sfOl'], { id: 'sfOlCarte', hidden: true }));
  volet.appendChild(carte('Private messages', 'Encrypted wallet chats', ['p:xmEtat'], { id: 'xmCarte', hidden: true }));
  volet.appendChild(mk('p', { id: 'sfAchats', cls: 'note' }));
  const nav = mk('nav', { cls: 'nav' }); nav._h = 70; racine.appendChild(nav);
  const store = new Map(stockage === null ? [] : [['tb-feed-bulle-v1', JSON.stringify(stockage)]]);
  const localStorage = jette
    ? { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } }
    : { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  const ev = {};
  const window = { innerWidth: large ? 1440 : 375, innerHeight: large ? 900 : 812, scrollY: 0,
    matchMedia: (q) => ({ matches: /min-width:\s*1100px/.test(q) ? window.innerWidth >= 1100 : false }),
    addEventListener: (t, f) => { (ev[t] = ev[t] || []).push(f); }, _fire: (t) => (ev[t] || []).forEach((f) => f({})) };
  const document = { querySelector: (s) => racine.querySelector(s), querySelectorAll: (s) => racine.querySelectorAll(s), createElement: (t) => new El(t) };
  return { racine, volet, window, document, localStorage, store };
}
function charger(src, w) {
  const f = new Function('document', 'window', 'localStorage', 'setTimeout', 'clearTimeout', 'mouvementReduit', 'verifierBasLive', 'liveAuto', 'liveDefile',
    src + '\n;return { plierLesCartes, ouvrirSeule, ouvrirLesDeux, appliquerVueFeed };');
  return f(w.document, w.window, w.localStorage, () => 0, () => {}, true, () => {}, 0, null);
}
const ouvertes = (w) => w.volet.querySelectorAll('.carte.plie').filter((c) => c._cls.has('ouverte')).map((c) => c.dataset.pli).sort();
const puces = (w) => w.volet.querySelectorAll('.bulle').map((b) => b.textContent);
const puce = (w, t) => w.volet.querySelectorAll('.bulle').find((b) => b.textContent === t);
const garde = (w) => { const v = w.store.get('tb-feed-bulle-v1'); return v ? JSON.parse(v) : null; };

/* every behaviour check, on a given source; returns the names of the checks that failed */
function verifier(src) {
  const rate = [];
  const t = (c, nom) => { if (!c) rate.push(nom); };
  const run = (nom, fn) => { try { fn(); } catch (e) { rate.push(nom + ' (threw: ' + e.message + ')'); } };
  run('W1', () => {
    const w = monde({ large: true }); charger(src, w).plierLesCartes();
    t(w.volet._cls.has('feedDeux'), 'W1 Both is on by default on wide');
    t(JSON.stringify(ouvertes(w)) === JSON.stringify(['Blocks talking', 'Live']), 'W1 Live and Blocks talking both open');
    t(JSON.stringify(puces(w)) === JSON.stringify(['Both', 'Live', 'Blocks talking']), 'W1 chips: Both, Live, Blocks talking');
    const b = puce(w, 'Both'); t(b && !b.hidden && b._cls.has('on'), 'W1 the Both chip shows and is on');
    t(w.volet.style.getPropertyValue('--feedH') === (900 - 100 - 70 - 14) + 'px', 'W1 column height measured: 900 - 100 - 70 - 14');
    t(garde(w) === null, 'W1 arriving writes no choice');
  });
  run('W2-W3', () => {
    const w = monde({ large: true }); charger(src, w).plierLesCartes();
    puce(w, 'Live').click();
    t(!w.volet._cls.has('feedDeux') && JSON.stringify(ouvertes(w)) === '["Live"]', 'W2 picking Live shows Live alone');
    t(JSON.stringify(garde(w)) === JSON.stringify({ ouverte: 'Live', deux: false }), 'W2 the choice is kept');
    const w2 = monde({ large: true, stockage: garde(w) }); charger(src, w2).plierLesCartes();
    t(!w2.volet._cls.has('feedDeux') && JSON.stringify(ouvertes(w2)) === '["Live"]', 'W3 the kept choice is read back');
  });
  run('W4', () => {
    const w = monde({ large: true, stockage: { ouverte: 'Live', deux: false } }); charger(src, w).plierLesCartes();
    puce(w, 'Both').click();
    t(w.volet._cls.has('feedDeux') && garde(w) && garde(w).deux === true, 'W4 picking Both shows both and keeps it');
    const w2 = monde({ large: false, stockage: garde(w) }); charger(src, w2).plierLesCartes();
    t(!w2.volet._cls.has('feedDeux') && JSON.stringify(ouvertes(w2)) === '["Live"]', 'W4 narrow: one card even with Both kept');
    t(puce(w2, 'Both') && puce(w2, 'Both').hidden === true, 'W4 narrow: the Both chip is hidden');
  });
  run('W5', () => {
    const w = monde({ large: false }); charger(src, w).plierLesCartes();
    t(!w.volet._cls.has('feedDeux') && JSON.stringify(ouvertes(w)) === '["Live"]', 'W5 narrow default: Live alone');
  });
  run('W6', () => {
    const w = monde({ large: true }); charger(src, w).plierLesCartes();
    w.volet.querySelector('.carte.plie[data-pli="Blocks talking"]').querySelector(':scope > .plieTete').click();
    t(!w.volet._cls.has('feedDeux') && JSON.stringify(ouvertes(w)) === '["Live"]', 'W6 closing one column leaves the other');
  });
  run('W7', () => {
    const w = monde({ large: true, jette: true }); const f = charger(src, w); f.plierLesCartes();
    t(w.volet._cls.has('feedDeux'), 'W7 throwing storage: Both still shows');
    puce(w, 'Live').click();
    t(JSON.stringify(ouvertes(w)) === '["Live"]', 'W7 throwing storage: a chip still works');
  });
  run('W8', () => {
    const w = monde({ large: true }); charger(src, w).plierLesCartes();
    w.window.innerWidth = 900; w.window._fire('resize');
    t(!w.volet._cls.has('feedDeux') && JSON.stringify(ouvertes(w)) === '["Live"]', 'W8 crossing below 1100 px: one card');
    t(garde(w) === null, 'W8 the crossing writes no choice');
    w.window.innerWidth = 1440; w.window._fire('resize');
    t(w.volet._cls.has('feedDeux'), 'W8 back above 1100 px: Both again');
  });
  run('W9', () => {
    const w = monde({ large: true }); charger(src, w).plierLesCartes();
    t(['sfLive', 'sfParoles', 'sfLiveNote', 'sfParolesNote', 'sfFil', 'sfOl', 'xmEtat', 'sfAchats'].every((id) => w.racine.querySelector('#' + id)), 'W9 every id still reachable');
    t(!puces(w).some((p) => /OpenLaunch|Private|The feed/.test(p)), 'W9 no chip for the hidden cards');
  });
  return rate;
}

/* ── C1: the CSS ── */
function blocMedia(texte, marque) {
  const i = texte.indexOf(marque); if (i < 0) return null;
  const m = texte.lastIndexOf('@media', i); if (m < 0) return null;
  const tete = texte.slice(m, texte.indexOf('{', m));
  let p = 0, j = texte.indexOf('{', m);
  for (; j < texte.length; j++) { if (texte[j] === '{') p++; else if (texte[j] === '}' && --p === 0) break; }
  return { tete, corps: texte.slice(m, j + 1), debut: m, fin: j + 1 };
}
function verifierCss(texte) {
  const rate = [];
  const b = blocMedia(texte, '#v-social.on.feedDeux{');
  if (!b) return ['C1 the two-column rule exists'];
  if (!/@media \(min-width:1100px\)/.test(b.tete)) rate.push('C1 the grid lives inside @media (min-width:1100px)');
  if (!/#v-social\.on\.feedDeux\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1fr\)/.test(b.corps)) rate.push('C1 two equal columns');
  if (!/\.carte\.ouverte\[data-pli="Live"\]\{grid-column:1;grid-row:2\}/.test(b.corps)) rate.push('C1 Live on the left');
  if (!/\.carte\.ouverte\[data-pli="Blocks talking"\]\{grid-column:2;grid-row:2\}/.test(b.corps)) rate.push('C1 Blocks talking on the right');
  if (!/#v-social\.feedDeux > \.carte\.ouverte\{height:var\(--feedH[^}]*overflow-y:auto/.test(b.corps)) rate.push('C1 each column: measured height + its own scroll');
  const dehors = texte.slice(0, b.debut) + texte.slice(b.fin);
  if (/#v-social[.\w]*\.feedDeux[^{]*\{[^}]*(display:grid|overflow-y:auto)/.test(dehors)) rate.push('C1 no two-column rule outside the media query');
  return rate;
}

const rate = verifier(SRC);
for (const r of rate) ok(false, r);
ok(rate.length === 0, 'W1-W9 all behaviour checks green on app.html (' + rate.length + ' red)');
const rateCss = verifierCss(html);
for (const r of rateCss) ok(false, r);
ok(rateCss.length === 0, 'C1 CSS checks green on app.html');
ok(/ouvrirSeule\(nom, true\);/.test(SRC), 'the chip still always OPENS (test-qa-grok-2 P0 pin kept)');
ok(/function mesurerFeedDeux\(\)[\s\S]{0,700}getBoundingClientRect\(\)\.top[\s\S]{0,200}document\.querySelector\('\.nav'\)/.test(SRC), 'the column height is read from the page (columns top, bottom bar)');

/* ── MUTANT WITNESSES: each must make a check red ── */
const mutantsJs = [
  ['Both never sets the class', "volet.classList.add('feedDeux');", ''],
  ['default flips to one-at-a-time', "!(garde && garde.deux === false)", "(garde && garde.deux === true)"],
  ['Both chip never hidden on narrow', 'if (deux) deux.hidden = !large;', ''],
  ['Both choice not kept', "if (garder) plisEcrits({ ouverte: PLI_PAR_DEFAUT, deux: true });", ''],
  ['picking one not kept as one', "if (garder) plisEcrits({ ouverte: nom, deux: false });", "if (garder) plisEcrits({ ouverte: nom });"],
  ['ouvrirSeule leaves Both on', "volet.classList.remove('feedDeux');", ''],
  ['height guessed, not measured', "const h = Math.max(320, Math.floor(window.innerHeight - haut - bas - 14));", 'const h = 700;'],
  ['narrow allowed Both', 'const large = feedLarge();\n  if (deux)', 'const large = true;\n  if (deux)'],
  ['header closes all in Both', "if (volet.classList.contains('feedDeux')) { ouvrirSeule(FEED_PAIRE.find((n) => n !== nom) || null, true); return; }", ''],
  ['resize ignored', 'if (large !== largeVu) { largeVu = large; appliquerVueFeed(plisLus()); return; }', ''],
  ['chips in DOM order', 'for (const b of [...paire].reverse()) barre.insertBefore(b, barre.firstElementChild);', ''],
];
/* a mutant counts as caught only by a check that is GREEN on the real code (a check already red proves nothing) */
const neuf = (r, base) => r.filter((x) => !base.includes(x));
for (const [nom, de, vers] of mutantsJs) {
  if (!SRC.includes(de)) { ok(false, 'MUTANT "' + nom + '": its target is not in the code any more (update the witness)'); continue; }
  const r = neuf(verifier(SRC.replace(de, () => vers)), rate);
  ok(r.length > 0, 'MUTANT "' + nom + '" is caught by: ' + (r[0] || 'NOTHING'));
}
const mutantsCss = [
  ['grid outside the media query', '@media (min-width:1100px){\n  /* two columns', '@media (min-width:1px){\n  /* two columns'],
  ['columns do not scroll', 'overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin}', 'overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin}'],
  ['Live on the right', '.carte.ouverte[data-pli="Live"]{grid-column:1;', '.carte.ouverte[data-pli="Live"]{grid-column:2;'],
  ['fixed height dropped', '.carte.ouverte{height:var(--feedH,70vh);', '.carte.ouverte{'],
];
for (const [nom, de, vers] of mutantsCss) {
  if (!html.includes(de)) { ok(false, 'CSS MUTANT "' + nom + '": its target is not in app.html any more'); continue; }
  const r = neuf(verifierCss(html.replace(de, () => vers)), rateCss);
  ok(r.length > 0, 'CSS MUTANT "' + nom + '" is caught by: ' + (r[0] || 'NOTHING'));
}

console.log(`\n${n - ko} ok / ${ko} KO (${n} assertions, ${mutantsJs.length + mutantsCss.length} mutant witnesses)`);
console.log('⚠️ DOES NOT PROVE the browser layout (measured by hand at 1440x900 and 375x812) nor Live loading older rows inside its column.');
process.exit(ko ? 1 : 0);
