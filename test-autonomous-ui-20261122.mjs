/* test-autonomous-ui-20261122.mjs — the Wallet > Autonomous section (app.html), the public page autonomous-dashboard.html and its
 *   module autonomous-dashboard.js.
 * (A) app.html, structure: the Autonomous button right after Bank, the card inside the Wallet section after the Bank card, the CSS rule
 *     that hides it, the links, the copy.
 * (B) the Wallet painter (between its two markers): never names an agent's saved record ('block-agent-v1-' appears nowhere in app.html),
 *     never writes or removes anything in localStorage, never writes HTML, never posts, never asks a wallet for anything.
 * (C) the Wallet painter EXECUTED on a small fake page with a fake agents-local.js and a fake network: what it shows before and after
 *     the balances are read, which URLs it reads (GET only), a fee wallet as funder comes out named, a broken module says so.
 * (D) the dashboard page: title and h1, no inline script, no inline handler; its module: no HTML writing, links built only after a regex.
 * (E) the dashboard's pure functions on a fixture shaped like the shared contract: null value -> "not read", null result -> "not priced",
 *     a fee wallet in a member list -> named by displayShort, a bad hash -> no link, search / running only / sort.
 * (F) the copy rules: forbidden words absent from the three surfaces.
 * (G) mutants, in memory: each one must turn its check red (the checks are functions of the text, run again on the mutated text).
 * DOES NOT PROVE: the look in a browser (no render at 375 px here), the /api/agents routes (another file), agents-local.js itself. */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
import { readFileSync } from 'node:fs';
import { FEE_ADDRESSES, displayShort, feeAddressLabel } from './frais-creation.js';
import * as D from './autonomous-dashboard.js';

let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const APP = lire('app.html'), HTML = lire('autonomous-dashboard.html'), JS = lire('autonomous-dashboard.js');

const DEBUT = '/* ── Wallet > Autonomous: begin', FIN = '/* ── Wallet > Autonomous: end ── */';
const painter = (app) => { const i = app.indexOf(DEBUT), j = app.indexOf(FIN); return i > 0 && j > i ? app.slice(i, j) : ''; };
const ECRIT_HTML = /\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write|createContextualFragment|DOMParser|\.srcdoc\b/;
const INTERDITS = /real money|\breal\b|\bV3\b|R6-1|keeper|heartbeat|registry/i;

/* the checks that the mutants run again: each is a function of the text */
const cPainterNoRecord = (app) => !app.includes('block-agent-v1-') && painter(app).includes("import('./agents-local.js')") && /mod\.listLocalAgents\(localStorage\)/.test(painter(app));
const cPainterNoWrite = (app) => { const p = painter(app); return p.length > 0 && !/localStorage\s*\.\s*(setItem|removeItem|clear)|localStorage\s*\[/.test(p) && (p.match(/localStorage/g) || []).length === (p.match(/listLocalAgents\(localStorage\)/g) || []).length; };
const cPainterNoHtml = (app) => painter(app).length > 0 && !ECRIT_HTML.test(painter(app));
const cPainterNoMoney = (app) => { const p = painter(app); return p.length > 0 && !/method\s*:|envoyerAppels|eth_sendTransaction|wallet_sendCalls|personal_sign|signTx|\/api\/fly\/relay|\/api\/fly\/estimate|\.click\(\)/.test(p); };
const cJsNoHtml = (js) => !ECRIT_HTML.test(js);
const cJsTxLinks = (js) => (js.match(/basescan\.org\/tx\//g) || []).length === 1 && /export function txUrl\(tx\) \{ const h = String\(tx \?\? ''\); return TX_RE\.test\(h\) \? 'https:\/\/basescan\.org\/tx\/' \+ h : null; \}/.test(js)
  && (js.match(/basescan\.org\/address\//g) || []).length === 1 && /return ADDR_RE\.test\(h\) \? 'https:\/\/basescan\.org\/address\/' \+ h : null;/.test(js);
const cHtmlScripts = (html) => { const s = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]; return s.length === 1 && /type="module" src="autonomous-dashboard\.js"/.test(s[0][1]) && !s[0][2].trim() && !/\son[a-z]+\s*=/i.test(html.replace(/<style>[\s\S]*?<\/style>/, '')) && !/javascript:/i.test(html); };
const cMots = (txt) => !INTERDITS.test(txt);

/* (A) */
t('(A) the Autonomous button comes right after Bank', incluEol(APP, '<button type="button" class="lkPuce" data-w="bank" aria-pressed="false">Bank</button>\n      <button type="button" class="lkPuce" data-w="auto" aria-pressed="false">Spore Block</button>\n    </div>')); /* 2026-11-29 (Phil): "Autonomous" is now "Spore Block" */
const iSec = APP.indexOf('<section class="volet" id="v-wallet"'), iFinSec = APP.indexOf('</section>', iSec), iBank = APP.indexOf('id="wBankCarte"'), iAuto = APP.indexOf('<div class="carte" id="wAutoCarte" style="margin-top:14px">');
t('(A) the card #wAutoCarte exists once, inside the Wallet section, after the Bank card', APP.split('id="wAutoCarte"').length === 2 && iSec > 0 && iBank > iSec && iAuto > iBank && iAuto < iFinSec);
t('(A) the Bank card is closed before the Autonomous card opens', incluEol(APP.slice(iBank, iAuto), 'id="tbOuvrirBank">Open the Bank</button>\n    </div>'));
t('(A) CSS hides the card unless the section is chosen (and the four other rules are still there)', APP.includes('#v-wallet:not([data-w="auto"]) #wAutoCarte{display:none!important}')
  && ['#v-wallet:not([data-w="hold"]) #wVault', '#v-wallet:not([data-w="actifs"]) #wActifsCarte', '#v-wallet:not([data-w="fiat"]) #wFiat', '#v-wallet:not([data-w="bank"]) #wBankCarte'].every((x) => APP.includes(x)));
const carte = APP.slice(iAuto, APP.indexOf('</section>', iAuto));
t('(A) the card: its title, the list host, the two footer links', carte.includes('<p class="titre">Spore Block</p>') && carte.includes('<div id="wAutoListe"></div>')
  /* 01/12 night (Phil: "agent.html sends to an old one"): the older agent's links are named as such, inside the "Older agents" fold */
  && carte.includes('<a class="bouton sec" href="/agent.html" target="_blank" rel="noopener">Start an older agent</a>')
  && carte.includes('<a class="bouton sec" href="/autonomous-dashboard.html" target="_blank" rel="noopener">Older agents dashboard</a>')
  && carte.indexOf('Start an older agent') > carte.indexOf('<details id="wAutoAnciens"') && carte.indexOf('Start an older agent') < carte.indexOf('</details>'));
t('(A) the Market ghost card is gone (no paper ranking on the app)', !APP.includes('id="fantomeCarte"') && !APP.includes('id="bcFantome"') && !APP.includes('function lireFantome') && !APP.includes('function peindreFantome'));
t('(A) the Wallet help sentence names the Autonomous section', /d: 'Holders: lock TBLOCK[^\n]*Spore Block: the trading agents you started in this browser[^\n]*' \},/.test(APP));
const P = painter(APP);
t('(A) the painter is wired: click on the section, every 60 s, and the storage event for the agents\' saved state', P.includes(`$('#wSeg [data-w="auto"]')`) && /setInterval\(\(\) => \{ void peindreAutoWallet\(\); \}, 60000\);/.test(P) && P.includes("ev.key.startsWith('block-agent-')"));
t('(A) it paints only while the Wallet tab shows this section', /if \(!vol \|\| !liste \|\| vol\.dataset\.w !== 'auto' \|\| document\.hidden \|\| vol\.offsetParent === null\) return;/.test(P));
t('(A) the row\'s links: the agent page, and its #withdraw anchor (opened by the user, nothing clicked for them)', P.includes("waLien('/agent.html?block=' + ag.block, 'Open agent page', 'bouton sec')") && P.includes("waLien('/agent.html?block=' + ag.block + '#withdraw', 'Stop & withdraw', 'bouton sec')")
  && P.includes('Stop and Withdraw are on the agent’s own page: its wallet key stays there.'));
t('(A) balances: one request at a time 1.5 s apart, one refresh per agent per 5 minutes, at most 6 tokens', /WA_ECART_MS = 1500, WA_SOLDES_MS = 300000, WA_JETONS_MAX = 6/.test(P) && /Date\.now\(\) - avant\.essai < WA_SOLDES_MS/.test(P) && /WA\.dernier \+ WA_ECART_MS - Date\.now\(\)/.test(P));
/* (B) */
t('(B) app.html never names an agent\'s saved record; the painter goes through listLocalAgents of agents-local.js', cPainterNoRecord(APP));
t('(B) the painter never writes, removes or indexes localStorage: its only use is the argument of listLocalAgents', cPainterNoWrite(APP));
t('(B) the painter never writes HTML', cPainterNoHtml(APP));
t('(B) the painter posts nothing, asks no wallet, clicks nothing', cPainterNoMoney(APP));
t('(B) the painter shortens addresses with displayShort only', !/\.slice\(0, ?\d+\) \+ '…'|\.substring\(|\.substr\(/.test(P) && P.includes("'funded by ' + displayShort(ag.owner)"));

/* (C) the painter, executed */
const FEE = FEE_ADDRESSES[0];
const AG = '0x' + 'a1'.repeat(20), BLOCK = '0x' + 'b2'.repeat(20), TOK = '0x' + 'c3'.repeat(20);
function fakeNode(tag) {
  const n = { tag, children: [], className: '', dataset: {}, listeners: {}, _txt: '',
    append(...xs) { for (const x of xs) n.children.push(typeof x === 'string' ? { tag: '#text', children: [], _txt: x } : x); },
    replaceChildren(...xs) { n.children = []; n._txt = ''; n.append(...xs); },
    addEventListener(k, f) { (n.listeners[k] = n.listeners[k] || []).push(f); }, remove() {}, setAttribute() {} };
  Object.defineProperty(n, 'textContent', { get() { return n._txt + n.children.map((c) => (c.tag === '#text' ? c._txt : c.textContent)).join(' '); }, set(v) { n._txt = String(v); n.children = []; } });
  Object.defineProperty(n, 'innerHTML', { set() { throw new Error('innerHTML was assigned'); } });
  return n;
}
const walk = (n, f) => { f(n); for (const c of n.children || []) walk(c, f); };
async function runPainter({ agents, moduleFails = false, compte = null, net }) {
  const liste = fakeNode('div'), vol = fakeNode('section'), bouton = fakeNode('button');
  vol.dataset.w = 'auto'; vol.offsetParent = {};
  const urls = [], timers = [];
  const fetchFn = async (url, opt) => { urls.push({ url, method: (opt && opt.method) || 'GET', at: Date.now(), body: opt && opt.body }); const r = net(url); return { ok: r !== null, json: async () => r }; };
  const src = P.replace("import('./agents-local.js')", '__imp()');
  const fn = new Function('$', 'document', 'window', 'localStorage', 'fetch', 'setInterval', 'navigator', 'marcheParAdr', 'POOLS_ACTIONS_AERODROME', 'displayShort', 'compte', '__imp', 'AbortSignal',
    src + '\nreturn { peindreAutoWallet, WA };');
  const api = fn((sel) => (sel === '#v-wallet' ? vol : sel === '#wAutoListe' ? liste : sel === '#wSeg [data-w="auto"]' ? bouton : null),
    { createElement: fakeNode, hidden: false }, { addEventListener() {} }, { __fake: true }, fetchFn, (f, ms) => { timers.push(ms); return 0; }, { clipboard: { writeText: async () => {} } },
    new Map([[TOK, { sym: 'NVDAc', prixUsd: 200 }], [BLOCK, { sym: 'OUSD', prixUsd: 1 }]]), new Map([[TOK, { symbole: 'NVDAc' }]]), displayShort, compte,
    async () => { if (moduleFails) throw new Error('404'); return { listLocalAgents: (st) => { if (!st || st.__fake !== true) throw new Error('not the storage'); return agents.map((a) => ({ ...a })); } }; }, { timeout: () => undefined });
  await api.peindreAutoWallet();
  return { liste, urls, timers, api, bouton, vol };
}
const agentLocal = { block: BLOCK, address: AG, owner: FEE, funded: true, running: true, stoppedByLoss: false, tabOpen: false, status: 'paused', caps: { parTrade: 5, tradesParJour: 4, volume24h: 20, stopPertePct: 15 },
  baseUsd: 3, created: 1, tradesToday: 1, traded: [TOK], lastDecision: { tick: 1, at: Date.now() - 12 * 60000, action: 'buy', token: TOK, sym: 'NVDAc', why: 'buys NVDAc (up 1.2 % this hour)', outcome: 'traded', tx: null }, decisions: [], trades: [], events: [] };
const net = (url) => (url === '/api/fly/account/' + AG ? { ok: true, usdc: '2000000', eth: '150000000000000', stock: null }
  : url === '/api/fly/account/' + AG + '?token=' + TOK ? { ok: true, usdc: '2000000', eth: '150000000000000', stock: '500000' }
  : url === '/api/agents/agent/' + AG ? { ok: true, agent: { agent: AG, listed: true, verified: { buys: 1, sells: 0 } } } : null);
{
  const r = await runPainter({ agents: [agentLocal], net });
  const avant = r.liste.textContent;
  t('(C) executed, before any balance is read: the row says reading, never a zero', avant.includes('OUSD') && avant.includes('Paused · open its page to resume') && avant.includes('reading…') && !/\$0\.00/.test(avant), avant.slice(0, 300));
  t('(C) executed: the full agent address is shown, with Copy and Basescan', avant.includes(AG) && avant.includes('Copy') && avant.includes('Basescan'));
  t('(C) executed: a funder that is a fee wallet comes out NAMED, its address nowhere', avant.includes('funded by ' + feeAddressLabel(FEE)) && !avant.toLowerCase().includes(FEE.slice(2, 12)));
  t('(C) executed: last decision with why, outcome and age; trades today against the limit', avant.includes('Last decision: buys NVDAc (up 1.2 % this hour) · traded · 12 min ago') && /Trades today\s+1 \/ 4/.test(avant), avant.slice(-420));
  await new Promise((res) => setTimeout(res, 4200));
  const apres = r.liste.textContent;
  /* 2 USDC + 0.005 NVDAc (8 decimals) at $200 = $3.00 against a base of $3 -> flat */
  t('(C) executed, after the reads: USDC, ETH, the held stock priced, value, result since Start', /USDC\s+2\.00/.test(apres) && apres.includes('0.00015') && apres.includes('NVDAc $1.00') && apres.includes('$3.00') && apres.includes('0.0 % flat') && apres.includes('since its last Start, from this browser'), apres.slice(0, 600));
  t('(C) executed: verified trades and listing come from GET /api/agents/agent/<address>', apres.includes('1 trade verified on chain · Listed on the older agents dashboard'));
  t('(C) executed: exactly three reads for this agent, all GET with no body, in order', r.urls.length === 3 && r.urls.every((u) => u.method === 'GET' && u.body === undefined)
    && r.urls[0].url === '/api/fly/account/' + AG && r.urls[1].url === '/api/fly/account/' + AG + '?token=' + TOK && r.urls[2].url === '/api/agents/agent/' + AG, JSON.stringify(r.urls.map((u) => u.url)));
  t('(C) executed: the reads start at least 1.1 s apart', r.urls[1].at - r.urls[0].at >= 1100 && r.urls[2].at - r.urls[1].at >= 1100, r.urls.map((u) => u.at - r.urls[0].at).join(','));
  await r.api.peindreAutoWallet();
  t('(C) executed: a second paint inside 5 minutes reads nothing more', r.urls.length === 3);
  let liens = [];
  walk(r.liste, (n) => { if (n.tag === 'a') liens.push(n.href); });
  t('(C) executed: the links of the row', liens.includes('/?block=' + BLOCK + '&chain=8453') && liens.includes('https://basescan.org/address/' + AG) && liens.includes('/agent.html?block=' + BLOCK) && liens.includes('/agent.html?block=' + BLOCK + '#withdraw') && liens.length === 4, liens.join(' '));
  t('(C) executed: one 60 s timer', r.timers.length === 1 && r.timers[0] === 60000);
}
{
  const r = await runPainter({ agents: [{ ...agentLocal, traded: [TOK] }], net: (u) => (u.includes('?token=') ? null : net(u)) });
  await new Promise((res) => setTimeout(res, 4200));
  const x = r.liste.textContent;
  t('(C) executed: a token balance that was not read -> "not read", the result "not priced", no percentage', x.includes('NVDAc not read') && x.includes('+ what is not priced') && /Result\s+not priced/.test(x) && !/% (gain|loss|flat)/.test(x), x.slice(0, 500));
}
{
  const r = await runPainter({ agents: [], net: () => null });
  t('(C) executed: no agent -> the empty sentence, and no network read', r.liste.textContent === 'No agent in this browser yet. An agent trades for you from its own wallet, within your limits, while its page is open.' && r.urls.length === 0);
  const r2 = await runPainter({ agents: [agentLocal], moduleFails: true, net });
  t('(C) executed: the module missing -> a plain sentence, no row, no read', r2.liste.textContent.startsWith('Your agents cannot be listed here yet.') && r2.urls.length === 0);
  const r3 = await runPainter({ agents: [{ ...agentLocal, address: '0xnope' }, { ...agentLocal, status: 'stopped', running: false, stoppedByLoss: true, owner: null, funded: false, lastDecision: null, traded: ['javascript:alert(1)'] }], net: () => null });
  const x = r3.liste.textContent;
  t('(C) executed: a row with a bad address is skipped; a bad token is dropped; the loss stop is named', (x.match(/Agent wallet/g) || []).length === 1 && x.includes('Stopped by your loss limit') && x.includes('No decision yet') && !x.includes('javascript:') && r3.urls.every((u) => !u.url.includes('javascript')));
}

/* (D) */
t('(D) the page title is exactly "Older agents dashboard" (01/12: the Spores have their own page)', (HTML.match(/<title>([^<]*)<\/title>/) || [])[1] === 'Older agents dashboard');
t('(D) one h1, exactly "Older agents dashboard"', (HTML.match(/<h1\b/g) || []).length === 1 && /<h1>Older agents dashboard<\/h1>/.test(HTML));
t('(D) meta viewport, a back link "TokenizedBlock" to "/"', /<meta name="viewport" content="width=device-width, initial-scale=1">/.test(HTML) && /<a class="retour" href="\/">← TokenizedBlock<\/a>/.test(HTML));
t('(D) no inline script, no inline handler: one external module', cHtmlScripts(HTML));
t('(D) the figures strip is announced politely; the controls exist', /<section class="stats" id="figures" aria-live="polite"/.test(HTML) && /id="q"/.test(HTML) && /id="runningOnly"> Running only/.test(HTML) && ['running', 'value', 'result'].every((v) => HTML.includes('<option value="' + v + '">')));
t('(D) the two feeds carry their labels', /<h2>Latest decisions<\/h2>\s*<small class="lab">reported by the agent<\/small>/.test(HTML) && /<h2>Latest trades<\/h2>\s*<small class="lab">verified on chain<\/small>/.test(HTML));
/* 2026-11-24 (Phil): browser agents removed from this page (sections hidden, the footnote no longer describes them) */
t('(D) the footnote, word for word; the browser-agent sections hidden', /<section class="zone" aria-label="Teams" hidden>/.test(HTML) && /<section class="feeds" aria-label="Latest activity" hidden>/.test(HTML)
  && HTML.includes('A 24/7 vault trades from its owner\'s own vault on Base, within the limits written in it and the sell rules its owner signed; its status, value, position and trades are read from the chain, and this page accepts a vault only when it is the app\'s factory\'s own for that owner and stock. Values are read on chain and priced by the Market. Trading can lose money.'));
t('(D) mobile: one column under 480 px, tap targets of 44 px, a visible focus ring, no sideways scroll on the body', /@media \(max-width:480px\)\{\.board\{grid-template-columns:minmax\(0,1fr\)\}/.test(HTML) && /\.btn\{[^}]*min-height:46px/.test(HTML) && /:focus-visible\{outline:2px solid/.test(HTML) && /overflow-x:hidden/.test(HTML));
t('(D) the module never writes HTML', cJsNoHtml(JS));
t('(D) a transaction or address link is built in ONE place each, after its regex passed', cJsTxLinks(JS));
t('(D) the join link is /agent.html?block= after the address regex', /export function joinUrl\(block\) \{ const b = String\(block \?\? ''\); return ADDR_RE\.test\(b\) \? '\/agent\.html\?block=' \+ b : null; \}/.test(JS) && (JS.match(/agent\.html\?block=/g) || []).length === 1);
t('(D) reads /api/agents every 30 s, not while hidden; the empty state and its button', D.REFRESH_MS === 30000 && /if \(state\.busy \|\| document\.hidden\) return;/.test(JS) && /fetch\('\/api\/agents', \{ cache: 'no-store' \}\)/.test(JS) && JS.includes("'No agent is running right now.'") && JS.includes("link('/agent.html', 'Start an agent', 'btn prim')"));
t('(D) the module posts nothing and stores only the view choice', !/method\s*:|sendBeacon|XMLHttpRequest|WebSocket/.test(JS) && (JS.match(/localStorage\.setItem\(/g) || []).length === 1 && JS.includes('localStorage.setItem(VIEW_KEY, JSON.stringify(state.view))') && !JS.includes('block-agent-v1-') && D.VIEW_KEY === 'autonomous-dashboard-view');
t('(D) addresses are shortened by displayShort only', !/\.slice\(0, ?\d+\) \+ '…'|\.substring\(|\.substr\(/.test(JS) && JS.includes("import { displayShort } from './frais-creation.js';"));

/* (E) the pure functions, on a fixture shaped like the contract */
const NOW = 1795348800000, H1 = '0x' + '33'.repeat(32), H2 = '0x' + '44'.repeat(32);
const A1 = '0x7e5f4552091a69125d5dfcb7b8c2659029395bdf', B1 = '0x' + '11'.repeat(20), B2 = '0x' + '22'.repeat(20), B3 = '0x' + '55'.repeat(20);
const member = (agent, o = {}) => ({ agent, block: B1, mode: 'stock', status: 'running', running: true, firstSeen: NOW - 9e6, lastSeen: NOW - 20000, reported: { baseUsd: 3, tradesToday: 1 },
  chain: { usdc: '2000000', eth: '1', tokens: {}, valueUsd: 3.01, at: NOW - 60000 }, verified: { buys: 1, sells: 0, spentUsd: 1, receivedUsd: 0, holdingsUsd: 1.01, resultUsd: 0.01, checking: 0, other: 0 }, decisions: [],
  trades: [{ tx: H1, at: NOW - 3600000, side: 'buy', token: B2, tokenSym: 'NVDAc', usdc: 1, state: 'verified' }, { tx: H2, at: NOW - 100, side: 'sell', token: B2, tokenSym: 'NVDAc', usdc: 1.2, state: 'checking' },
    { tx: '0xnothex', at: NOW, side: 'buy', token: B2, tokenSym: 'X', usdc: 1, state: 'verified' }], ...o });
const TEAM = { block: B1, sym: 'NVDAc', name: 'NVIDIA Corp.', mode: 'stock', agents: 3, running: 1, valueUsd: 1234.5, valueAgents: 2, spentUsd: 1, receivedUsd: 0, holdingsUsd: 1.01, resultUsd: 0.01, verifiedTrades: 1,
  lastDecision: { agent: A1, at: NOW - 12 * 60000, action: 'buy', tokenSym: 'NVDAc', why: 'buys NVDAc (up 1.2 % this hour)', outcome: 'traded' },
  members: [member(A1), member(FEE, { status: 'away', running: false, chain: null }), member('0xbad'), member(B3, { status: 'stopped', running: false, chain: { usdc: '0', eth: '0', tokens: {}, valueUsd: null, at: NOW } })] };
t('(E) formatUsd: two decimals, en-US grouping; null, NaN and a string -> null (never "$0.00")', D.formatUsd(1234.5) === '$1,234.50' && D.formatUsd(0) === '$0.00' && D.formatUsd(null) === null && D.formatUsd(NaN) === null && D.formatUsd('3') === null && D.formatUsd(undefined) === null);
t('(E) valueText: a value not read says "not read"', D.valueText(null) === 'not read' && D.valueText(12) === '$12.00');
t('(E) resultView: the sign AND the word; null says "not priced"', D.resultView(1.5).text === '+$1.50 gain' && D.resultView(1.5).tone === 'up' && D.resultView(-2).text === '−$2.00 loss' && D.resultView(-2).tone === 'down' && D.resultView(0).text === '$0.00 flat' && D.resultView(null).text === 'not priced' && D.resultView(undefined).tone === 'none');
t('(E) ageText', D.ageText(NOW - 2000, NOW) === 'just now' && D.ageText(NOW - 42000, NOW) === '42 s ago' && D.ageText(NOW - 12 * 60000, NOW) === '12 min ago' && D.ageText(NOW - 3 * 3600000, NOW) === '3 h ago' && D.ageText(NOW - 2 * 86400000, NOW) === '2 d ago' && D.ageText(null, NOW) === '—' && D.ageText(NOW + 5000, NOW) === 'just now');
t('(E) txUrl / addressUrl / joinUrl: a link only for a well-formed lowercase hex value', D.txUrl(H1) === 'https://basescan.org/tx/' + H1 && D.txUrl(H1.toUpperCase()) === null && D.txUrl(H1 + '"><x') === null && D.txUrl('javascript:alert(1)') === null && D.txUrl(null) === null
  && D.addressUrl(A1) === 'https://basescan.org/address/' + A1 && D.addressUrl(H1) === null && D.joinUrl(B1) === '/agent.html?block=' + B1 && D.joinUrl(B1 + '&x=1') === null);
t('(E) cleanText: one line, control and direction characters out, capped', D.cleanText('a\nb‮c\u0000d', 200) === 'a b c d' && D.cleanText('x'.repeat(500)).length === 200 && D.cleanText(null) === '');
const V = D.teamView(TEAM, { now: NOW, mine: new Set([B3]) });
t('(E) teamView: title, mode chip, "N running of M agents", live', V.title === 'NVDAc' && V.name === 'NVIDIA Corp.' && V.mode === 'Stock' && V.runningText === '1 running of 3 agents' && V.live === true && V.face === '/face/' + B1 + '.png');
t('(E) teamView: value read on chain with its coverage; the trading result with its word', V.value === '$1,234.50' && V.valueNote === 'read on chain, 2 of 3 wallets' && V.result.text === '+$0.01 gain' && V.verifiedTrades === 1);
t('(E) teamView: last decision = why + action, outcome, age', V.decision.why === 'buys NVDAc (up 1.2 % this hour)' && V.decision.meta === 'buy NVDAc · traded · 12 min ago');
t('(E) teamView: only VERIFIED trades with a well-formed hash, once each, newest first, at most 3', V.trades.length === 1 && V.trades[0].href === 'https://basescan.org/tx/' + H1 && V.trades[0].side === 'Buy' && V.trades[0].token === 'NVDAc' && V.trades[0].amount === '1.00 USDC', JSON.stringify(V.trades));
t('(E) teamView: a member with a bad address is dropped', V.members.length === 3 && V.members.every((m) => /^0x[0-9a-f]{40}$/.test(m.agent)));
const mFee = V.members.find((m) => m.agent === FEE);
t('(E) teamView: a fee wallet in the member list is NAMED by displayShort, never shortened', mFee && mFee.short === feeAddressLabel(FEE) && mFee.short === displayShort(FEE) && !/0x/.test(mFee.short));
t('(E) teamView: a member whose wallet was not read says "not read" (chain null, or valueUsd null), never $0.00', mFee.value === 'not read' && V.members.find((m) => m.agent === B3).value === 'not read' && V.members.find((m) => m.agent === A1).value === '$3.01');
t('(E) teamView: status words; "yours" for an agent of this browser, and the button becomes "Open my agent"', V.members.find((m) => m.agent === A1).status === 'Trading now' && mFee.status === 'Away · its page is closed' && V.members.find((m) => m.agent === B3).status === 'Stopped'
  && V.members.find((m) => m.agent === B3).yours === true && V.members.find((m) => m.agent === A1).yours === false && V.cta.label === 'Open my agent' && V.cta.href === '/agent.html?block=' + B1);
t('(E) teamView: nobody of this browser -> "Join this block’s team"', D.teamView(TEAM, { now: NOW }).cta.label === 'Join this block’s team');
const VN = D.teamView({ ...TEAM, sym: null, name: null, mode: 'block', agents: 1, running: 0, valueUsd: 0, valueAgents: 0, resultUsd: null, lastDecision: null, members: [] }, { now: NOW });
t('(E) teamView: nothing read -> "not read" even when the sum says 0, result "not priced", no decision, title from displayShort', VN.value === 'not read' && VN.result.text === 'not priced' && VN.decision === null && VN.title === displayShort(B1) && VN.mode === 'Block' && VN.live === false && VN.runningText === '0 running of 1 agent' && VN.trades.length === 0);
t('(E) teamView: a block that is not an address gives no card', D.teamView({ ...TEAM, block: 'x" onerror=' }) === null && D.teamView(null) === null);
t('(E) teamView: a fee wallet as the block itself is named in the title', D.teamView({ ...TEAM, sym: null, block: FEE, members: [] }, { now: NOW }).title === feeAddressLabel(FEE));
const TT = D.totalsView({ agents: 5, running: 2, teams: 3, valueUsd: 1234.5, valueAgents: 4, verifiedTrades: 1200 });
t('(E) totalsView: the four figures and their labels', TT.map((x) => x.label).join('|') === 'Agents running now|Teams|In agent wallets now|Trades verified on chain' && TT[0].value === '2' && TT[1].value === '3' && TT[2].value === '$1,234.50' && TT[2].sub === 'read on chain, 4 of 5 wallets' && TT[3].value === '1,200');
t('(E) totalsView: no wallet read -> "not read", not $0.00; no agent at all -> an em dash', D.totalsView({ agents: 2, running: 0, teams: 1, valueUsd: 0, valueAgents: 0, verifiedTrades: 0 })[2].value === 'not read' && D.totalsView(null)[2].value === '—'
  && D.totalsView({ agents: 0, running: 0, teams: 0, valueUsd: 0, valueAgents: 0, verifiedTrades: 0 })[2].value === '—');
const T2 = { ...TEAM, block: B2, sym: 'OUSD', name: 'OpenUSD', mode: 'block', running: 0, valueUsd: 9000, resultUsd: null, members: [] }, T3 = { ...TEAM, block: B3, sym: 'AAPLc', name: 'Apple', running: 4, valueUsd: null, resultUsd: -5, members: [] };
const blocks = (o) => D.filterSortTeams([TEAM, T2, T3, { block: 'bad' }], o).map((x) => x.block).join(',');
t('(E) filterSortTeams: running first; by value (unread last); by result (unpriced last); teams without an address dropped', blocks({}) === [B3, B1, B2].join(',') && blocks({ sort: 'value' }) === [B2, B1, B3].join(',') && blocks({ sort: 'result' }) === [B1, B3, B2].join(','));
t('(E) filterSortTeams: "Running only"; search by symbol, name, block and agent address', blocks({ runningOnly: true }) === [B3, B1].join(',') && blocks({ q: 'ousd' }) === B2 && blocks({ q: 'apple' }) === B3 && blocks({ q: A1.slice(0, 12) }) === B1 && blocks({ q: B2 }) === B2 && blocks({ q: 'zzz' }) === '');
t('(E) readView: a saved choice is sanitised', JSON.stringify(D.readView('{"q":"a","runningOnly":true,"sort":"result"}')) === '{"q":"a","runningOnly":true,"sort":"result"}' && D.readView('{"sort":"drop table"}').sort === 'running' && D.readView('not json').q === '' && D.readView(null).runningOnly === false);
t('(E) decisionView / tradeView: nothing from nothing', D.decisionView(null, NOW) === null && D.decisionView({}, NOW) === null && D.tradeView({ tx: 'x' }, NOW) === null && D.tradeView({ tx: H1, side: 'buy', token: FEE, usdc: null, at: NOW }, NOW).token === feeAddressLabel(FEE) && D.tradeView({ tx: H1, side: 'buy', token: B2, usdc: null, at: NOW }, NOW).amount === 'amount not read');

/* (F) copy rules */
const copieHtml = HTML.replace(/<style>[\s\S]*?<\/style>/, '');
t('(F) forbidden words absent from the dashboard page and its module', cMots(copieHtml) && cMots(JS), (copieHtml + JS).match(INTERDITS) && (copieHtml + JS).match(INTERDITS)[0]);
t('(F) forbidden words absent from the Wallet card and its painter', cMots(carte) && cMots(P), (carte + P).match(INTERDITS) && (carte + P).match(INTERDITS)[0]);
t('(F) the three labels are the contract\'s words', JS.includes('verified on chain') && JS.includes('read on chain') && JS.includes('reported by the agent') && P.includes('verified on chain') && P.includes('read on chain'));
t('(F) the link text and the section label, exactly', (APP.match(/>Older agents dashboard<\/a>/g) || []).length === 1 && APP.includes('>Spore Block</button>') && P.includes("'Listed on the older agents dashboard'"));

/* (G) mutants: each must turn its check red */
const mutants = [
  ['the painter reads an agent record itself', () => cPainterNoRecord(APP.replace('mod.listLocalAgents(localStorage)', "JSON.parse(localStorage.getItem('block-agent-v1-' + b))"))],
  ['the painter removes something from localStorage', () => cPainterNoWrite(APP.replace('liste.replaceChildren(...agents.map(waLigneAgent));', "localStorage.removeItem('block-agent-log-v1-' + agents[0].block); liste.replaceChildren(...agents.map(waLigneAgent));"))],
  ['the painter writes a decision as HTML', () => cPainterNoHtml(APP.replace("carte.append(btns,", "carte.innerHTML += d.why; carte.append(btns,"))],
  ['the painter posts a relay', () => cPainterNoMoney(APP.replace("await waLire('/api/agents/agent/' + k)", "await fetch('/api/fly/relay', { method: 'POST' })"))],
  ['the dashboard writes a why as HTML', () => cJsNoHtml(JS.replace("dec.append(el('p', 'why', v.decision.why));", "dec.innerHTML = v.decision.why;"))],
  ['a transaction link without its regex', () => cJsTxLinks(JS.replace("return TX_RE.test(h) ? 'https://basescan.org/tx/' + h : null;", "return 'https://basescan.org/tx/' + h;"))],
  ['an inline script in the dashboard page', () => cHtmlScripts(HTML.replace('</main>', '<script>alert(1)</script></main>'))],
  ['an inline handler in the dashboard page', () => cHtmlScripts(HTML.replace('<input type="search"', '<input onfocus="x()" type="search"'))],
  ['a forbidden word in the copy', () => cMots(copieHtml.replace('Trading can lose money.', 'Trading with real money can lose it.'))],
];
for (const [nom, f] of mutants) {
  let rouge = false, change = true;
  try { rouge = f() === false; } catch (_) { rouge = true; }
  t('(G) mutant killed: ' + nom, rouge && change);
}
t('(G) every mutant really changed its text (a replace that matches nothing would be killed by nobody)', APP.includes('mod.listLocalAgents(localStorage)') && APP.includes('liste.replaceChildren(...agents.map(waLigneAgent));') && APP.includes('carte.append(btns,') && APP.includes("await waLire('/api/agents/agent/' + k)")
  && JS.includes("dec.append(el('p', 'why', v.decision.why));") && JS.includes("return TX_RE.test(h) ? 'https://basescan.org/tx/' + h : null;") && HTML.includes('</main>') && HTML.includes('<input type="search"') && copieHtml.includes('Trading can lose money.'));

console.log('\n' + ok + ' ok, ' + ko + ' KO');
process.exit(ko ? 1 : 0);
