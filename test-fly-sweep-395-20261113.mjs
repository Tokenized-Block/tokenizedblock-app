/* test-fly-sweep-395-20261113.mjs — game395 (Phil 2026-11-13: "fix le stock pas surveillé"; "ecris pas ce genre de truc ca fait fuir les
 *   gens"; "ya les autres actions aussi"; "mets [l'activité] en haut"; "un set automatique pour que la mouche soit deja pre calibree").
 * AFFIRME on the REAL files: the fly SELLS a held stock it does not watch on that stock's OUT signal and never BUYS it (autoSweep, every
 *   minute after the watched stock); the server keeps the 12 first stocks warm and /api/fly/hold-all answers from what is built, with no RPC;
 *   the panel lists every stock; no performance figure and no "coin flip" line in the panel; "Activity right now" is in the top column;
 *   "Use recommended settings" sets 5 / 5 / 10 / 20 / 5; the "max per trade too low" line is said once per close.
 * EXECUTED in the page: banc-fly-sweep-qa-20261113.js (stubbed endpoints; 8/8 on localhost 2026-11-13, after two harness fixes).
 * NE PROUVE PAS: a real sell of an unwatched stock on Base (the sell path is the one proven on the fork by banc-fly-hold-fork). */
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const JS = rd('fly-brain.js'), HT = rd('fly-brain.html'), SRV = rd('serveur-web.js'), HOLD = rd('fly-hold.js');
let ok = 0, ko = 0;
const t = (m, c) => { if (c) ok++; else { ko++; console.log('KO', m); } };
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const trade = code(JS.slice(JS.indexOf('async function autoTrade(e, other = null) {'), JS.indexOf('/* the session is remembered')));

t('autoTrade takes the stock not watched, in sell-only mode', trade.includes('const sellOnly = !!other;') && trade.includes('const stock = other || current'));
t('sell-only: its signal read first, nothing else read unless OUT', trade.indexOf("if (sellOnly) { const sg = await readHold(stock.address); if (!(sg.ok && sg.target === 'out')) return; }") > 0
  && trade.indexOf("if (sellOnly) { const sg = await readHold") < trade.indexOf('const a = await autoAccount(stock.address)'));
t('sell-only: never a buy', trade.includes("action = sellOnly && action0 !== 'sell' ? null : action0;"));
t('sell-only: the auto-stop and the memory seal stay with the watched stock', trade.includes('const prix = !sellOnly && Number.isFinite(lastPrice)') && trade.includes('if (!sellOnly) try { await flySeal(stock, decided); }'));
t('the tries are kept per stock', trade.includes('ht[stock.address] = { key: tryKey, n: tr }; auto.s.holdTries = ht; autoSave();'));
const sweep = JS.slice(JS.indexOf('async function autoSweep() {'), JS.indexOf('async function autoSweep() {') + 500);
t('autoSweep: every stock it traded, except the watched one, at most 10, stops when Stop is pressed', sweep.includes('[...new Set(auto.s.traded || [])].filter((x) => x !== current.address)') && sweep.includes('.slice(0, 10)') && sweep.includes('if (!autoRefresh().running) return; await autoTrade({ type: \'tick\' }, st);'));
t('every minute: the watched stock, then the sweep, one after the other', JS.includes("setInterval(async () => { await autoTrade({ type: 'tick' }); await autoSweep(); }, 60000);"));
t('switching stock says it keeps watching the old one', JS.includes('it keeps watching ${prev.symbol} for a sharp drop and sells it then (it buys only the stock you watch)'));
t('the rule is said for every stock', /Its rule, for every stock:/.test(HOLD) && /even one you are not watching/.test(HOLD) && HOLD.includes("'x the usual 6-hour move"));

/* server */
/* 2026-12-04 (Phil: "NVDAc first, remove the dead pools"): the server's warm list IS the page's ORDER (read from both files, never typed
 *   here twice), NVDAc first, none of the pools measured dead that day */
const liste = (src, re) => { const m = re.exec(src); return m ? [...m[1].matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1]) : null; };
const ORDRE_PAGE = liste(JS, /const ORDER = \[([^\]]*)\];/), CHAUDS = liste(SRV, /const FLY_HOLD_CHAUDS = \[([^\]]*)\]/);
t('server warm list = the page ORDER, NVDAc first, no dead pool', !!ORDRE_PAGE && !!CHAUDS && ORDRE_PAGE.join() === CHAUDS.join() && ORDRE_PAGE[0] === 'NVDAc'
  && !['SNDKc', 'MUc', 'PLTRc'].some((s) => ORDRE_PAGE.includes(s)));
t('the picker lists ORDER only (no extra list from the old usdcMesure)', JS.includes('const STOCKS = ORDER.map((s) => ALL_STOCKS.find((x) => x.symbol === s)).filter(Boolean);') && !code(JS).includes('usdcMesure'));
t('a dropped stock still held stays sellable and withdrawable (sweep, saved traded list and withdraw read ALL_STOCKS)',
  sweep.includes('.map((x) => ALL_STOCKS.find((t) => t.address === x))') && JS.includes('x.traded.filter((a) => ALL_STOCKS.some((s) => s.address === a))')
  && JS.includes('for (const tok of [...new Set([...auto.s.traded, ...STOCKS.map((x) => x.address)])]'));
t('server: the listed stocks kept warm, one every 15 s, only once a new close can be read', !!CHAUDS
  && SRV.includes('await new Promise((o) => setTimeout(o, 15000));') && SRV.includes('if (m && m.r && m.r.ok && m.r.at === last && m.r.closes.every((c) => c.price > 0)) continue;')
  && SRV.includes("if (!(process.env.FLY_SERVER === 'off' || ESSAI_SRV.actif)) { setTimeout(() => { void chaufferSignauxMouche(); }, 60000);"));
const all = SRV.slice(SRV.indexOf("if (chemin === '/api/fly/hold-all') {"), SRV.indexOf("if (chemin === '/api/fly/hold-all') {") + 1000);
t('server: /api/fly/hold-all answers from what is built (no RPC), GET only, budgeted', all.includes("if (req.method !== 'GET')") && all.includes("if (!budgetMouche(req, 'hold'))") && all.includes('[...flyHold.entries()]') && !/rpc|lireSignalMouche\(/.test(all.slice(0, all.indexOf('return;'))));

/* panel and page */
const why = HT.slice(HT.indexOf('id="whyCard"'), HT.indexOf('<div class="card live">'));
t('panel: no performance figure, no coin-flip line', !/[−+-]\d+\.\d%/.test(why) && !/coin flip/i.test(why) && !code(JS.slice(JS.indexOf('function renderWhy()'), JS.indexOf('function renderWhy()') + 3000)).includes('coin flip'));
t('panel: says the risk in plain words', why.includes('You can lose money: prices move, and it can miss a rise.'));
t('panel: every stock listed (table, rows clickable by index)', why.includes('<tbody id="holdAll">') && JS.includes("i = STOCKS.findIndex((x) => x.address === st.address); if (p && i >= 0 && p.value !== String(i))") && JS.includes('void readHoldAll(); setInterval(() => { void readHoldAll(); }, 300000);'));
const hero = HT.slice(HT.indexOf('<div class="hero">'), HT.indexOf('<nav class="jump">'));
t('"Activity right now" is in the top column, once', hero.includes('<h2>Activity right now</h2>') && HT.split('<h2>Activity right now</h2>').length === 2 && hero.includes('id="gauges"'));
t('recommended settings: a button, the values, the wiring', HT.includes('<button id="autoReco" type="button">Use recommended settings</button>') && JS.includes('const AUTO_RECO = Object.freeze({ autoBudget: 5, autoCap: 5, autoDay: 10, autoVol: 20, autoLoss: 5 });')
  && JS.includes("$('autoReco').addEventListener('click', autoReco);"));
t('a saved max per trade under 2 USDC is said at load, with the fix', JS.includes("if (auto.s && field('autoCap', 0.1, 100, 0.1) < HOLD_MIN_BUY_USDC) autoNote('your saved Max per trade is "));
t('the minimum-buy line is said once per close', trade.includes('if (auto.saidMin === tryKey) return; auto.saidMin = tryKey;'));

/* game396: a deploy must not cost 30 minutes of cold builds */
const CL = rd('fly-hold-closes.js');
t('closes read 4 at once', CL.includes('export const CONCURRENCY = 4;') && CL.includes('for (let i = 0; i < readable.length; i += CONCURRENCY) await Promise.all(readable.slice(i, i + CONCURRENCY).map(one));'));
t('server: closes kept on the volume after each build, read back at boot', SRV.includes("join(process.env.RAILWAY_VOLUME_MOUNT_PATH || '/data', 'fly-hold-closes.json')") && /flyHold\.set\(token, \{ known, r, t: Date\.now\(\) \}\);\r?\n {4}sauverCloturesMouche\(\);/.test(SRV)
  && SRV.includes("writeFileSync(FICHIER_CLOTURES_MOUCHE + '.tmp', JSON.stringify(o)); renameSync(FICHIER_CLOTURES_MOUCHE + '.tmp', FICHIER_CLOTURES_MOUCHE);"));
t('server: only grid ends of the last 8 days with a positive finite price, for a stock of the table, are read back', SRV.includes("if (!POOLS_ACTIONS_AERODROME.get(tok) || !Array.isArray(rows)) continue;")
  && SRV.includes("Number.isInteger(x[0]) && x[0] % HOLD.WINDOW_MS === 0 && x[0] > depuis && typeof x[1] === 'number' && Number.isFinite(x[1]) && x[1] > 0"));
t('page: the 12 first stocks always listed, "reading…" until built', JS.includes('const rows = STOCKS.filter((st, i) => byTok.has(st.address) || i < ORDER.length)') && JS.includes("const now = !x ? 'reading…' :"));
/* 2026-12-04 glow-up: the app's colours on a page whose CSP allows ONE inline script (the import map, pinned by its hash) */
const inlines = [...HT.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)].map((m) => m[1]);
t('glow-up: the colours chosen in the app, set by an EXTERNAL script before the style; still one inline script only (the import map)',
  HT.indexOf('<script src="/teinte-page.js"></script>') > 0 && HT.indexOf('<script src="/teinte-page.js"></script>') < HT.indexOf('<style>')
  && SRV.includes("'teinte-page.js'") && rd('teinte-page.js').includes("localStorage.getItem('tb.teinte') || 'd'")
  && inlines.length === 1 && /type="importmap"/.test(inlines[0]));
t('glow-up: the brain is painted on the theme background, not a fixed near-black', JS.includes("ctx.fillStyle = t - cam.moving < 400 ? 'rgb(' + fondScene() + ')'") && !JS.includes("'rgb(5,7,13)'")
  && HT.includes(':root[data-teinte="d"]{') && HT.includes('rgb(var(--etoileRgb) / .55)'));
/* 2026-12-04 (Phil: "the fly runs the simulations itself"): no hand-injected move; the rehearsal runs on the SHADOW (the core test proves
 *   the real fly untouched); nothing in the page teaches the real fly but real windows */
t('rehearsal: automatic, on the shadow, with the thoughts; the inject button and its slider are gone, the page never calls session.learn',
  JS.includes("const r = foresee(shadow, fly, { ...nx, moves: [2 * t, t, 0, -t, -2 * t], threshold: session.threshold });") && /\$\('thoughts'\)\.innerHTML = html;\n  renderRehearsal\(\);/.test(JS)
  && HT.includes('<div id="rehearse">') && !HT.includes('id="inject"') && !HT.includes('id="size"') && !code(JS).includes('session.learn('));
t('memory card: saved and sealed automatically, the sound is the one tap left', HT.includes('<b>Saved automatically</b>') && HT.includes('<b>Sealed automatically</b>') && HT.includes('<button id="listen">'));
t('shared fly on NVDAc; a save of another stock is archived once, never overwritten', SRV.includes("const MOUCHE = { symbol: 'NVDAc',")
  && SRV.includes("const archive = join(dirname(FICHIER_MOUCHE), 'mouche-partagee-' + x.symbol + '.json');") && SRV.includes('if (!existsSync(archive)) writeFileSync(archive, readFileSync(FICHIER_MOUCHE));'));
const UH = HT.replace(/<!--[sS]*?-->/g, '');
t('page copy: no internal test history', !/Proven on a copy|on a fork|precompiles|8 Nov|9 Nov|synthetic market/i.test(UH));
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
