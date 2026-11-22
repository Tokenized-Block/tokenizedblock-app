/* test-agent-page-20261121.mjs — agent.html + agent-page.js (a block's real agent, the fly's money mechanics). STRUCTURAL guards:
 * (1) the page gets the fly's strict CSP (server), its only inline script is the SAME import map as fly-brain.html (its hash pins it),
 *   and it loads agent-page.js; (2) the key never leaves the browser: no request body or URL carries it; it is only stored in
 *   localStorage under this block's key and shown on an explicit confirm; (3) before ANY trade call is signed: the plan pays exactly the
 *   amount, its interface fee is exactly "0", and fly-guard's checkPlanCalls accepts every call — in that order, before envoyer;
 *   (4) a Stop is re-read before each send; one tab at a time (Web Locks); an error stops the agent; (5) Withdraw sends ONLY to the
 *   owner, the owner is set only after the user's funding went out; (6) the decision comes from agent-bloc.js ordreAgent (v1 perimeter);
 *   (7) nothing from the server is written as HTML; (8) the files are served, and the panel's Autonomy button opens agent.html?block=.
 * DOES NOT PROVE: a real trade on Base (the fly's route is proven on a fork, not this page), the look in a browser. */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const html = lire('agent.html'), js = lire('agent-page.js'), fly = lire('fly-brain.html'), srv = lire('serveur-web.js'), app = lire('app.html');

/* (1) */
const im = (s) => (/<script type="importmap">([\s\S]*?)<\/script>/.exec(s) || [])[1];
t('(1) the same import map as fly-brain.html (pinned by the same CSP hash rule)', im(html) && im(html) === im(fly));
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
t('(1) its only scripts: the import map, and agent-page.js (external)', scripts.length === 2 && /type="importmap"/.test(scripts[0][1]) && /type="module" src="agent-page\.js"/.test(scripts[1][1]) && !scripts[1][2].trim());
t('(1) the server gives agent.html the fly\'s strict CSP', /for \(const page of \['\/fly-brain\.html', '\/agent\.html'\]\)/.test(srv) && /connect-src 'self'; object-src 'none'/.test(srv));
/* (2) */
const corps = [...js.matchAll(/postJson\([^)]*\)/g)].map((m) => m[0]);
const lignesKey = js.split('\n').filter((l) => /st\.s\.key|x\.key|\bkey\b/.test(l) && /fetch\(|postJson\(|sendBeacon|XMLHttpRequest|WebSocket/.test(l));
t('(2) the key is never sent: no line that sends a request mentions a key; signTx is its only use for signing', lignesKey.length === 0 && corps.every((c) => !/key/.test(c)) && /signTx\(\{[^}]*\}, st\.s\.key\)/.test(js), lignesKey.join(' | '));
t('(2) the key is stored only in this browser, under this block\'s own key; shown only after a confirm', /const KEY = 'block-agent-v1-' \+ BLOC;/.test(js) && /localStorage\.setItem\(KEY, JSON\.stringify\(st\.s\)\)/.test(js) && /confirm\('Show the agent wallet key\?/.test(js));
/* (3) */
const h = js.slice(js.indexOf('async function heure()'), js.indexOf('function demarrer()'));
const iPaye = h.indexOf("String(p.resume.paye) !== montant"), iFee = h.indexOf("String(bps) === '0'"), iGarde = h.indexOf('checkPlanCalls({ calls: p.aSigner'), iEnvoi = h.indexOf('await envoyer(c)');
t('(3) before any trade call is signed: amount paid, fee exactly "0", guard — in that order, all before envoyer', iPaye > 0 && iFee > iPaye && iGarde > iFee && iEnvoi > iGarde);
t('(3) a call the guard refuses stops the agent (throw, not skip)', /if \(refus\) throw new Error\('the agent refused to sign: ' \+ refus\.why\);/.test(h));
t('(3) the plan is asked with mouche=1 (no interface fee) and for the agent\'s own address', /compte: st\.s\.address, mouche: '1'/.test(h));
/* (4) */
t('(4) a Stop is re-read before each send (and a Stop kept in memory); one tab at a time; an error stops the agent', /if \(!relire\(\)\.running \|\| st\.stopMemoire\) \{ note\('stopped before sending/.test(h) && /navigator\.locks\.request\('block-agent-' \+ BLOC/.test(js) && /st\.s\.running = false; sauver\(\); \}\s*\} finally/.test(h));
t('(4) one decision per hour, kept across reloads (dernierTick saved before acting, or it stops)', /if \(st\.s\.dernierTick === tick\) return;/.test(h) && /st\.s\.dernierTick = tick;\n[\s\S]{0,200}if \(!sauverOuArreter\('the hour'\)\) return;/.test(h));
/* (5) */
const w = js.slice(js.indexOf('async function retirer()'), js.indexOf('function montrerCle()'));
t('(5) Withdraw sends only to the owner (every transfer and the ETH sweep)', /to = st\.s\.owner;/.test(w) && (w.match(/word\(to\)/g) || []).length === 2 && /envoyer\(\{ to, data: '0x' \}, \{ sweep: true \}\)/.test(w) && !/word\(st\.account\)/.test(w));
const f = js.slice(js.indexOf('async function financer()'), js.indexOf('/* ── one call signed'));
t('(5) the owner is set only after the user\'s funding went out (the payer)', /relire\(\); st\.s\.owner = st\.account; sauver\(\);/.test(f) && f.lastIndexOf('st.s.owner = st.account') > f.indexOf('eth_sendTransaction'));
/* (6) */
t('(6) the decision is agent-bloc.js ordreAgent, fed with the SAVED limits and the recorded costs', /import \{ ordreAgent, PART_GAIN_TBLOCK \} from '\.\/agent-bloc\.js';/.test(js) && /ordreAgent\(\{ tick, lignes, bloc: MODE_ACTION \? st\.s\.address : BLOC, stocks, tenues, couts: st\.s\.couts,[\s\S]{0,200}?caps: limites\(\)/.test(js));
t('(6) its tradable stocks are the measured pool table (the relay\'s own perimeter)', /POOLS_ACTIONS_AERODROME\.keys\(\)/.test(js));
/* ── the security review of 2026-11-22, one assertion per finding ── */
t('[H1] never the pools the app refuses (ALLER_RETOUR_REFUSES), and only what the Market can buy now (ACHETABLE on its table pool)',
  /st\.stocks = new Set\(st\.tous\.filter\(\(a\) => !refuses\.has\(a\)\)\)/.test(js) && /x\.route === 'ACHETABLE' && x\.table === true/.test(js) && /: new Set\(\[\.\.\.\[\.\.\.st\.stocks\]\.filter\(\(a\) => achetables\.has\(a\)\), \.\.\.blocsAchetables\]\)/.test(js)
  /* a stock agent: only ITS stock, and only when buyable on its table pool and not refused */
  && /const stocks = MODE_ACTION \? new Set\(st\.stocks\.has\(BLOC\) && achetables\.has\(BLOC\) \? \[BLOC\] : \[\]\)/.test(js));
t('[M1] the limits that run are saved at Start and on change, restored on reload', /st\.s\.caps = limitesChamps\(\); st\.s\.running = true;/.test(js) && /const limites = \(\) => \(st\.s && st\.s\.caps \? st\.s\.caps : limitesChamps\(\)\);/.test(js) && /addEventListener\('change', limitesChangees\)/.test(js) && /\$\('cap'\)\.value = String\(st\.s\.caps\.parTrade\)/.test(js));
t('[M2] fail closed: a slot not saved sends nothing; a Stop kept in memory wins over storage', /if \(!sauverOuArreter\('the trade slot'\)\) return;/.test(js) && /if \(st\.s && st\.stopMemoire\) st\.s\.running = false;/.test(js) && /\|\| st\.stopMemoire\) \{ note\('stopped before sending/.test(js));
t('[M3] the cost is the USDC paid, recorded when the buy is mined, cleared on a sell', /else if \(r\.ordre\.side === 'buy'\) st\.s\.couts\[r\.ordre\.token\] = \(Number\(st\.s\.couts\[r\.ordre\.token\]\) \|\| 0\) \+ r\.ordre\.usdc;/.test(js) && /delete st\.s\.couts\[r\.ordre\.token\];/.test(js));
t('[M4] the token is listed before the swap; withdraw walks traded + TBLOCK + every table stock, each on its own', js.indexOf('st.s.traded.push(r.ordre.token)') < js.indexOf('const e = await envoyer(c)') && /\[\.\.\.new Set\(\[\.\.\.st\.s\.traded, TBLOCK, \.\.\.st\.tous\]\)\]/.test(js) && /try \{ a = await compte\(tok\); \} catch \(_\) \{ unread\.push/.test(js));
/* 2026-11-22: TBLOCK and the blocks opened to the agent */
{
  const hold = lire('tblock-hold.js');
  const v = (re, s) => (re.exec(s) || [])[1];
  t('TBLOCK: the page\'s addresses EQUAL tblock-hold.js\'s (TBLOCK, the BaseStonk hook, wtCOIN)', v(/const TBLOCK = '(0x[0-9a-f]{40})'/, js) === v(/export const TBLOCK = '(0x[0-9a-f]{40})'/, hold)
    && v(/const TBLOCK_HOOK_BASESTONK = '(0x[0-9a-f]{40})'/, js) === v(/hooks: '(0x[0-9a-f]{40})'/, hold) && v(/const WTCOIN = '(0x[0-9a-f]{40})'/, js) === v(/export const WTCOIN = '(0x[0-9a-f]{40})'/, hold));
  t('TBLOCK: the guard gets a CLOSED list — the BaseStonk hook, wtCOIN, and our 7030 hook from its descriptor — nothing else', /let EXTRAS = \[TBLOCK_HOOK_BASESTONK, WTCOIN\];/.test(js) && /EXTRAS = \[\.\.\.EXTRAS, DESCRIPTEUR_7030\.adresse\.toLowerCase\(\)\]/.test(js) && /: \{ \.\.\.KNOWN, extras: EXTRAS \}\);/.test(js) && /known: garde\(r\.ordre, montant, pTb\)/.test(js) && (js.match(/EXTRAS = /g) || []).length === 2);
  /* review 2026-11-22: the TBLOCK route is signable — pivot bounded by the market, v4 TAKE_ALL only, its one 0.1 % app fee exactly */
  t('TBLOCK route: the pivot wtCOIN bounded at paid / wtCOIN price + 5 %, v4TakeAll only on a TBLOCK order', /pivots: \{ \[WTCOIN\]: BigInt\(Math\.ceil\(Number\(montant\) \/ 1e6 \/ pTb\.wtcoinUsd \* 1\.05 \* 1e18\)\)\.toString\(\) \}, v4TakeAll: true/.test(js) && /const garde = \(ordre, montant, pTb\) => \(ordre\.tblock && pTb/.test(js));
  t('TBLOCK route: one fee transfer, on USDC, to the fee wallet, <= 10 bps; any other transfer refused', /const FRAIS_TBLOCK_BPS = 10;/.test(js) && /\+\+frais === 1/.test(js) && /<= BigInt\(montant\) \* BigInt\(FRAIS_TBLOCK_BPS\)/.test(js));
  t('liveness: a TBLOCK attempt that does not go through pauses TBLOCK 6 h and never stops the agent before a send', /st\.s\.tblockPause = tick \+ 6/.test(js) && /Number\(st\.s\.tblockPause\) > tick \? 0/.test(js) && /if \(essaiTb && !parti\) note\(/.test(js) && /st\.s\.tblockPause = 0;/.test(js));
  t('a block sold counts its 24 h volume at its own decimals', /Number\(montant\) \/ 10 \*\* decimalesDe\(r\.ordre\.token\) \* \(prix\[r\.ordre\.token\] \|\| 0\)/.test(js));
  t('TBLOCK: no TBLOCK buy without a TBLOCK price read (its minimum received could not be checked)', /tblock: pTb \? TBLOCK : null/.test(js));
  t('TBLOCK: half of a REALISED gain (USDC read on chain minus cost) is set aside; a TBLOCK buy spends from it; TBLOCK is never sold (out of the decider\'s positions)',
    /\(recuVente - cout\) \* PART_GAIN_TBLOCK/.test(js) && /st\.s\.aConvertir = Math\.max\(0, \(Number\(st\.s\.aConvertir\) \|\| 0\) - r\.ordre\.usdc\)/.test(js) && /if \(tok !== TBLOCK\) tenues\[tok\] = q;/.test(js));
  t('TBLOCK and blocks are valued at 18 decimals, stocks at 8', /const DEC_B20 = 18;/.test(js) && /10 \*\* decimalesDe\(tok\)/.test(js));
  const guard = lire('fly-guard.js');
  t('the fly\'s guard is unchanged for the fly: extras are optional and the fly passes none', /\.\.\.\(Array\.isArray\(known\.extras\) \? known\.extras\.map\(lc\) : \[\]\)/.test(guard) && !/extras/.test(lire('fly-brain.js')));
  t('the server reads and returns (withdraw) TBLOCK and blocks: account route and relay transfer', /const jetonAgent = \(a\) => !!POOLS_ACTIONS_AERODROME\.get\(a\) \|\| a === TBLOCK_AGENT \|\| RE_B20_AGENT\.test\(String\(a\)\);/.test(srv) && /isStock: jetonAgent/.test(srv) && /if \(tok && !jetonAgent\(tok\)\)/.test(srv));
}
t('[M5] a held stock without a price: no loss verdict, no base from a partial value', /if \(sansPrix\) valeur = NaN;/.test(js) && /Number\.isFinite\(valeur\)\) \{ st\.s\.baseUsd = valeur;/.test(js));
t('[M6][L4] its own plan checks: no transfer, no fee wallet, minimum received >= 95 % at market price, price within 1 %', /function refusPlan\(p, \{ side, montant, prix, jeton, tblock = false \}\)/.test(js) && /startsWith\('0xa9059cbb'\)/.test(js) && /PERTE_MAX_PCT = 5/.test(js) && /ecart > 100/.test(js) && /const no = refusPlan\(/.test(js));
t('[L1] withdraw waits for the trade in flight or does not start, and runs under the blocking lock', /if \(st\.busy\) \{ note\('a trade is still in flight after 3 minutes: withdraw not started/.test(js) && /\}, true\);/.test(js));
t('[L2] fund asks the consent box and waits for each receipt on the non-batched path', /async function financer\(\) \{[\s\S]{0,200}if \(!\$\('risk'\)\.checked\)/.test(js) && /note\('sent ', \{ tx: h \}\); await attendreRecu\(h\);/.test(js));
t('[L3] a sell counts in the trades-per-day limit and in the 24 h volume', /\[L3\] sells count too/.test(js));
t('[L6] another tab\'s Stop / Start shows here', /window\.addEventListener\('storage'/.test(js));
/* (7) */
t('(7) nothing is written as HTML (no innerHTML / insertAdjacentHTML)', !/innerHTML|insertAdjacentHTML|outerHTML/.test(js));
/* (8) */
t('(8) agent.html, agent-page.js and agent-bloc.js are served', ["'agent.html'", "'agent-page.js'", "'agent-bloc.js'"].every((x) => srv.includes(x)));
t('(8) the panel\'s Autonomy button opens agent.html?block=<this block> in its own tab', /id="bcAutonomie"/.test(app) && /window\.open\('\/agent\.html\?block=' \+ a, '_blank', 'noopener'\)/.test(app));
/* 2026-11-22 — Phil's capture "This browser did not keep the key": BEHAVIOUR, run on a fake full storage (the page's own source) */
{
  const src = js.slice(js.indexOf('const CACHES_RECONSTRUCTIBLES'), js.indexOf('/* [M2] a Stop pressed in another tab'));
  const fauxStockage = (cles, plein) => { const m = new Map(cles.map((k) => [k, 'x'.repeat(10)])); return { m,
    get length() { return m.size; }, key: (i) => [...m.keys()][i], getItem: (k) => (m.has(k) ? m.get(k) : null), removeItem: (k) => m.delete(k),
    setItem: (k, v) => { if (plein() ) { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; } m.set(k, v); } }; };
  const lancer = (ls) => { const notes = []; const st = { s: { key: '0x' + 'a'.repeat(64) } };
    const f = new Function('localStorage', 'st', 'note', 'KEY', src + '; return sauver();'); return { ok: f(ls, st, (...x) => notes.push(x.join('')), 'block-agent-v1-x'), notes, st }; };
  const garde = ['tb-wallet-key', 'block-agent-v1-y', 'tb-reglages'];
  const ls1 = fauxStockage([...garde, 'tb-rpc-immuable-v1', 'tb-createurs-v1', 'tb-rpc-essai-3'], () => ls1.m.has('tb-rpc-immuable-v1'));
  const r1 = lancer(ls1);
  t('storage full of the app\'s rebuildable caches: they are cleared, the key IS kept, and it is said', r1.ok === true && ls1.m.has('block-agent-v1-x') && !ls1.m.has('tb-rpc-immuable-v1') && !ls1.m.has('tb-rpc-essai-3') && r1.notes.length === 1);
  t('…and never a wallet key, another agent or a setting', garde.every((k) => ls1.m.has(k)));
  const ls2 = fauxStockage([...garde], () => true);
  const r2 = lancer(ls2);
  t('storage full of nothing rebuildable: refused, nothing removed, the reason kept for the message', r2.ok === false && garde.every((k) => ls2.m.has(k)) && /QuotaExceededError/.test(r2.st.dernierRefus || ''));
}
/* 2026-11-22 — Phil: "you put NVDA agent, it must be general": the agent is a BLOCK's */
t('no block given: the page offers a picker (the wallet\'s blocks, or a pasted address), not a dead page', /if \(!ADDR_RE\.test\(BLOC\)\) \{ await montrerChoix\(null\); return; \}/.test(js) && /\/api\/blocks-de\?adr=' \+ st\.account/.test(js) && /id="picker"/.test(html) && /id="autreBloc"/.test(html));
/* Phil 2026-11-22, later: "every user picks the stock to trade, the agent trades it" — a STOCK agent */
t('a stock of the pool table HAS an agent (stock mode); a refused pool, a stock with no measured pool, or TBLOCK: the picker says why',
  /MODE_ACTION = st\.tous\.includes\(BLOC\);/.test(js) && /if \(MODE_ACTION && !st\.stocks\.has\(BLOC\)\) \{ await montrerChoix\(/.test(js)
  && /if \(estAction && !MODE_ACTION\) \{ await montrerChoix\(/.test(js) && /if \(BLOC === TBLOCK\)/.test(js) && /id="mesActions"/.test(html));
t('its wallet always in view: full address, Copy, Basescan, its USDC and ETH read on chain', ['adrAgent', 'adrTxt', 'adrCopier', 'adrScan', 'adrSoldes'].every((id) => html.includes('id="' + id + '"')) && /say\('adrTxt', s\.address\)/.test(js) && /async function lireSoldes\(\)/.test(js));
t('no "real" in what the visitor reads (Phil 2026-11-22)', !/\breal\b/i.test(html) && !/'[^']*\breal\b[^']*'/i.test(lire('agent-bloc.js').split('\n').filter((l) => !/^\s*(\/\*|\*)/.test(l)).join('\n')));
/* 2026-11-22 (capture de Phil : « error, the agent stops: Failed to fetch » pendant un redéploiement) — COMPORTEMENT */
{
  const src = js.slice(js.indexOf('const estReseau = '), js.indexOf('/* one tab at a time;'));
  const estReseau = new Function(src + '; return estReseau;')();
  const err = (name, message) => Object.assign(new Error(message), { name });
  t('panne réseau = réessai : Failed to fetch (Chrome), Load failed (Safari), page HTML au lieu de JSON, timeout',
    estReseau(err('TypeError', 'Failed to fetch')) && estReseau(err('TypeError', 'Load failed')) && estReseau(err('SyntaxError', 'Unexpected token <')) && estReseau(err('TimeoutError', 'x')));
  t('un bug de code ou un refus n est PAS une panne réseau : l agent s arrête', !estReseau(err('TypeError', 'Cannot read properties of undefined')) && !estReseau(new Error('the agent refused to sign: call 3')) && !estReseau(new Error('the plan does not pay the amount asked')));
  t('la panne avant tout envoi ne consomme pas l heure (dernierTick remis), et ne stoppe pas', /else if \(estReseau\(err\) && !parti\) \{\n\s*relire\(\); if \(st\.s && st\.s\.dernierTick === tick\) \{ st\.s\.dernierTick = tickAvant; sauver\(\); \}/.test(js));
}
t('le choix propose d abord ce que le Market peut acheter MAINTENANT, le reste à part et dit (NFLXc : 55 $ de pool mesurés)', /const maintenant = achetables \? tri\.filter\(\(a\) => achetables\.has\(a\)\) : tri/.test(js) && /'Not buyable right now \(' \+ pasMaintenant\.length \+ '\): '/.test(js) && /if \(achetableMaintenant === false\) note\(/.test(js));
t('the title is never "<stock> · agent" any more', !/' · agent'/.test(js));
t('the panel shows Autonomy on a pool-table stock, hides it only on a stock with no measured pool', /b\.hidden = \(ACTIONS_PAR_ADR\.has\(k\) \|\| emet\) && !POOLS_ACTIONS_AERODROME\.has\(k\)/.test(app));
t('the glow-up: status pill, steps done and stats are painted by rendre()', ['pill', 'pillTxt', 'etape1', 'etape4', 'vValeur', 'vResultat', 'vTblock', 'vTrades'].every((id) => html.includes('id="' + id + '"') && js.includes("'" + id + "'")));
/* ══ 2026-11-22 — Phil's capture: after a reload the log showed only "Its decisions show here…", not even the buy made an hour before.
 *   Root cause: note() wrote to the DOM only. Now decisions, trades and events are KEPT (agents-local.js) and painted back on load. ══ */
{
  const L = await import('./agents-local.js');
  /* BEHAVIOUR: the page's own painting code, run on a fake DOM and a fake storage holding yesterday's buy */
  const el = (tag) => { const e = { tag, kids: [], parent: null, href: null,
    append(...x) { for (const k of x) { if (k && typeof k === 'object') k.parent = e; e.kids.push(k); } }, prepend(k) { k.parent = e; e.kids.unshift(k); },
    get children() { return e.kids.filter((k) => k && typeof k === 'object'); }, get lastChild() { return e.kids[e.kids.length - 1]; },
    remove() { if (e.parent) e.parent.kids = e.parent.kids.filter((k) => k !== e); },
    set textContent(v) { e.kids = [String(v)]; }, get textContent() { return e.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); } }; return e; };
  const monter = (journal, agent) => {
    const m = new Map(); const ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
    const BLOC = '0x' + '11'.repeat(20), A = '0x' + 'a1'.repeat(20);
    journal(ls, BLOC, A);
    const log = el('div'), vide = el('div'); vide.textContent = 'Its decisions show here, one an hour, with why. They are kept in this browser.'; log.append(vide);
    const ids = { log, logVide: vide };
    const $ = (id) => (id === 'logVide' ? (log.kids.includes(vide) ? vide : null) : ids[id]);
    const src = js.slice(js.indexOf('function ligne(quand, parts)'), js.indexOf('const evenement = '));
    const f = new Function('$', 'document', 'HASH_RE', 'LOG_MAX', 'clock', 'readLog', 'localStorage', 'BLOC', 'st', 'displayShort', src + '; return { peindreJournal, note };');
    const api = f($, { createElement: el }, /^0x[0-9a-f]{64}$/, 200, () => '12:00:00 UTC', L.readLog, ls, BLOC, { s: agent === null ? null : { address: agent || A }, syms: {} }, (a) => 'short');
    return { n: api.peindreJournal(), log, vide, api, lignes: () => log.children.map((c) => c.textContent) };
  };
  const TX = '0x' + 'ab'.repeat(32), T0 = Date.UTC(2026, 10, 22, 8, 59, 30);
  const hier = (ls, b, a) => {
    L.recordEvent(ls, b, a, { at: T0 - 600000, kind: 'started', text: 'started: 5 USDC a trade', tx: null });
    L.recordDecision(ls, b, a, { tick: Math.floor(T0 / 3600000), at: T0, action: 'buy', token: '0x' + '22'.repeat(20), sym: 'NVDAc', why: 'buys NVDAc (up 1.2 % this hour)', outcome: 'traded', tx: TX });
    L.recordTrade(ls, b, a, { tx: TX, at: T0 + 5000, tick: Math.floor(T0 / 3600000), side: 'buy', token: '0x' + '22'.repeat(20), sym: 'NVDAc', usdc: 1 });
    L.recordDecision(ls, b, a, { tick: Math.floor(T0 / 3600000) + 1, at: T0 + 3600000, action: 'lend', token: null, sym: null, why: 'its brain decided "lends its idle cash"', outcome: 'no order', tx: null });
  };
  const r = monter(hier), l = r.lignes();
  t('reload: the saved decisions are painted back — the 08:59 buy shows with its why, its outcome and its Basescan link',
    r.n === 3 && l.some((x) => x === '2026-11-22 08:59 UTC · buys NVDAc (up 1.2 % this hour) · traded · tx ' + TX.slice(0, 10) + '…') && r.log.children.some((c) => c.children.some((a) => a.tag === 'a' && a.href === 'https://basescan.org/tx/' + TX)), JSON.stringify(l));
  t('reload: newest on top, each line with its OWN saved time (not the reload\'s), and no raw hour number', l[0].startsWith('2026-11-22 09:59 UTC · its brain decided "lends its idle cash" · no order') && l[2].startsWith('2026-11-22 08:49 UTC · started') && !l.some((x) => /hour \d{5,}/.test(x) || /12:00:00/.test(x)), JSON.stringify(l));
  t('reload: the "Its decisions show here" placeholder is removed once an entry exists; a trade already told by its decision is not told twice', !r.log.kids.includes(r.vide) && l.filter((x) => x.includes(TX.slice(0, 10))).length === 1);
  const v = monter(() => {});
  t('reload: nothing saved -> nothing painted, the placeholder stays', v.n === 0 && v.log.kids.includes(v.vide) && v.lignes().length === 1);
  t('reload: a log written by another wallet on this block is not painted under this agent; no wallet -> nothing', monter(hier, '0x' + 'ee'.repeat(20)).n === 0 && monter(hier, null).n === 0);
  r.api.note('page reopened');
  t('a live line still goes on top, with the clock', r.lignes()[0] === '12:00:00 UTC · page reopened');

  /* STRUCTURE: where the page records */
  const h2 = js.slice(js.indexOf('async function heure()'), js.indexOf('function demarrer()'));
  const init = js.slice(js.indexOf('st.s = charger();\n'));
  t('the saved log is painted on load, from readLog, right after the wallet is read (before the "page reopened" line)', /function peindreJournal\(\) \{\n\s*const log = readLog\(localStorage, BLOC\);/.test(js) && /st\.s = charger\(\);\n[^\n]*\n\s*peindreJournal\(\);/.test(js) && init.indexOf('peindreJournal();') < init.indexOf("note('page reopened: '"));
  t('the log goes through agents-local.js (a record apart from the wallet); the page writes the wallet record in ONE place, as before', /import \{ readLog, recordDecision, recordTrade, recordEvent, writeBeat \} from '\.\/agents-local\.js';/.test(js) && (js.match(/localStorage\.setItem\(/g) || []).length === 1);
  const iDec = h2.indexOf("dec = { tick, at: maintenant, action: (r.decision && r.decision.action) || (r.stop ? 'stop' : 'hold')"), iHeure = h2.indexOf("if (!sauverOuArreter('the hour')) return;"), iSans = h2.indexOf('if (!r.ordre) { note(r.pourquoi');
  t('heure(): ONE decision object per hour, built once the hour is saved, with the brain\'s why and "no order" until an order exists', iDec > iHeure && iHeure > 0 && iSans > iDec && /why: r\.pourquoi, outcome: 'no order', tx: null \};/.test(h2) && (h2.match(/dec = \{/g) || []).length === 1);
  t('heure(): the no-order path keeps that decision (no early write, no drop) and no longer prints the raw hour number', !/note\('hour ' \+ tick/.test(js) && !/dec = null/.test(h2.slice(iDec, h2.indexOf('} catch (err)'))) && /if \(!r\.ordre\) \{ note\(r\.pourquoi[^\n]*return; \}/.test(h2));
  t('heure(): every way out sets its outcome — auto-stop "stopped", an order not signed "not signed", a Stop "stopped", mined "traded" with its hash, a throw "failed"',
    /dec\.outcome = 'stopped'; evenement\('auto-stop', r\.pourquoi\); return; \}/.test(h2) && h2.indexOf("dec.outcome = 'not signed';") > h2.indexOf('nothing to \' + r.ordre.side') && h2.indexOf("dec.outcome = 'not signed';") < h2.indexOf("let p = await fetch('/api/rails/plan?'")
    && /note\('stopped before sending: nothing more goes out'\); dec\.outcome = 'stopped'; return; \}/.test(h2) && /if \(txSwap\) \{ dec\.outcome = 'traded'; dec\.tx = txSwap\.toLowerCase\(\); \}/.test(h2)
    && /if \(dec && dec\.outcome !== 'traded'\) dec\.outcome = essaiTb && !parti \? 'not signed' : 'failed';/.test(h2));
  t('heure(): the decision is written ONCE, in finally (upsert by hour); the hour given back to a network failure keeps no decision', (js.match(/recordDecision\(/g) || []).length === 1 && /\} finally \{\n\s*st\.busy = false;\n[^\n]*\n\s*if \(dec && st\.s\) \{ try \{ recordDecision\(localStorage, BLOC, st\.s\.address, dec\);/.test(h2)
    && /it tries again in a minute'\);\n\s*dec = null;/.test(h2));
  const iTrade = h2.indexOf('recordTrade('), iSwap = h2.indexOf("if (p.etat !== 'APPROBATIONS') txSwap = e.hash;");
  t('heure(): a trade is kept only AFTER its swap is mined — never for an approval round — with the USDC paid or read back', (js.match(/recordTrade\(/g) || []).length === 1 && iSwap > h2.indexOf('const e = await envoyer(c);') && iTrade > h2.indexOf('{ fini = true;') && iTrade > h2.indexOf("if (!fini) { note(")
    && /if \(txSwap\) recordTrade\(localStorage, BLOC, st\.s\.address, \{ tx: txSwap\.toLowerCase\(\), at: Date\.now\(\), tick, side: r\.ordre\.side, token: r\.ordre\.token,[^\n]*usdc: r\.ordre\.side === 'buy' \? r\.ordre\.usdc : recuVente \}\);/.test(h2));
  t('events are kept for: created, funded, started, stopped, auto-stop, each Withdraw send and "withdrawn", an error stop', ['created', 'funded', 'started', 'stopped', 'auto-stop', 'withdrawn', 'error'].every((k) => js.includes("evenement('" + k + "',")) && (js.match(/evenement\('withdrawn',/g) || []).length === 4);
  /* the wallet record: the new optional fields survive a reload, the key and the address are never touched */
  const ch = js.slice(js.indexOf('function charger()'), js.indexOf('/* 2026-11-22 (Phil\'s capture: "This browser did not keep the key"'));
  const charger = (rec) => new Function('localStorage', 'KEY', 'ADDR_RE', ch + '; return charger();')({ getItem: () => JSON.stringify(rec) }, 'k', /^0x[0-9a-f]{40}$/);
  const K = '0x' + '7c'.repeat(32), AD = '0x' + 'a1'.repeat(20), TK = '0x' + '22'.repeat(20);
  const c1 = charger({ key: K, address: AD, owner: AD, running: true, traded: [TK], couts: { [TK]: 1 }, depuis: { [TK]: 498708, bad: 3, ['0x' + '33'.repeat(20)]: 'x' }, public: false });
  const c2 = charger({ key: K, address: AD, public: 'no' });
  t('charger(): `depuis` (token -> hour) and `public` survive a reload, sanitised; key and address come back unchanged', c1.key === K && c1.address === AD && JSON.stringify(c1.depuis) === JSON.stringify({ [TK]: 498708 }) && c1.public === false && !('public' in c2) && JSON.stringify(c2.depuis) === '{}');
  t('the first buy\'s hour is kept until the token is sold, and given to the brain with every market row', /if \(r\.ordre\.side === 'buy'\) st\.s\.depuis\[r\.ordre\.token\] \?\?= tick; else delete st\.s\.depuis\[r\.ordre\.token\];/.test(h2) && /depuis: st\.s\.depuis \|\| \{\}/.test(h2) && /ordreAgent\(\{ tick, lignes, bloc:/.test(h2));

  /* the signed "its page is open" text */
  const hb = js.slice(js.indexOf('async function battre()'), js.indexOf('const say = '));
  const lSig = js.split('\n').filter((x) => /signHeartbeat\(/.test(x));
  t('the line that signs sends nothing; the request lives in agent-heartbeat.js; no line that sends mentions a key', lSig.length === 1 && /^\s*const signature = HB\.signHeartbeat\(payload, s\.key\);\s*$/.test(lSig[0]) && !/fetch\(|postJson\(|sendBeacon|sendHeartbeat/.test(lSig[0])
    && js.split('\n').filter((x) => /sendHeartbeat\(|fetch\(|postJson\(|sendBeacon/.test(x) && /\bkey\b/i.test(x.replace(/cache: 'no-store'/g, ''))).length === 0 && !/api\/agents/.test(js));
  t('what is signed: agent, block, status, time, base, trades today, the saved log — never the owner; nothing when not funded or not listed', /HB\.buildPayload\(\{ agent: s\.address, block: BLOC, status, at: Date\.now\(\), baseUsd: s\.baseUsd > 0 \? s\.baseUsd : null, tradesToday: countedToday\(s, dayOf\(\)\), log: readLog\(localStorage, BLOC\) \}\)/.test(hb)
    && !/owner[^|]*buildPayload|buildPayload[^\n]*owner/.test(hb) && /if \(!s\.owner \|\| s\.public === false \|\| hbEnVol \|\| \(!s\.running && hbArretDit\)\) return;/.test(hb));
  t('one at a time, silent on failure, never awaited by the agent (every call is `void battre()`)', /hbEnVol = true;\n\s*try \{/.test(hb) && /\} catch \(_\) \{ \/\* silent \*\/ \} finally \{ hbEnVol = false; \}/.test(hb) && !/note\(/.test(hb) && !/await battre\(/.test(js) && (js.match(/void battre\(\)/g) || []).length >= 7);
  t('the page mark and the text go out each minute, and right after Start, Stop, a decision, Withdraw and funding', /setInterval\(\(\) => \{ void battre\(\); void heure\(\); \}, TICK_MS\);/.test(js) && /writeBeat\(localStorage, BLOC, Date\.now\(\)\);/.test(hb)
    && /void battre\(\);/.test(js.slice(js.indexOf('function demarrer()'), js.indexOf('function arreter()'))) && /void battre\(\);/.test(js.slice(js.indexOf('function arreter()'), js.indexOf('function limitesChangees()'))) && /void battre\(\);/.test(js.slice(js.indexOf('async function retirer()'), js.indexOf('function montrerCle()'))));
  /* #withdraw: scroll and focus, nothing pressed */
  const lW = js.split('\n').filter((x) => /#withdraw/.test(x) && !/^\s*\/\*/.test(x));
  t('#withdraw: the Stop / Withdraw buttons come into view and take the focus — nothing is clicked for the user', lW.length === 1 && /scrollIntoView/.test(lW[0]) && /\.focus\(\)/.test(lW[0]) && !/\.click\(|retirer\(|arreter\(|dispatchEvent/.test(lW[0]) && !/\.click\(\)/.test(js));
  /* the page */
  t('agent.html: the link "Autonomous dashboard", the listing switch (on by default) and its sentence; the placeholder says the log is kept',
    /<a class="retour" href="\/autonomous-dashboard\.html">Autonomous dashboard<\/a>/.test(html) && /<input type="checkbox" id="publicToggle" checked> <span>Show on the Autonomous dashboard<\/span>/.test(html)
    && html.replace(/<[^>]+>/g, '').includes('Once funded, this agent is listed on the public Autonomous dashboard: its wallet address, what it trades, its decisions and its trades. It shows there as trading while this page is open, and as away once it is closed. Your own wallet is not listed. Unticked, this page stops reporting to the dashboard.')
    && /<div id="log"><div id="logVide">Its decisions show here, one an hour, with why\. They are kept in this browser\.<\/div><\/div>/.test(html));
  t('the listing switch is saved with the wallet record (relire / sauver) and read back on load', /\$\('publicToggle'\)\.checked = !\(st\.s && st\.s\.public === false\);/.test(js) && /relire\(\); st\.s\.public = \$\('publicToggle'\)\.checked; sauver\(\);/.test(js));
  t('no internal word on the page: no "heartbeat", "registry", "keeper", "V3" in what the visitor reads', !/heartbeat|registry|keeper|\bV3\b/i.test(html.replace(/<!--[\s\S]*?-->/g, '').replace(/<style>[\s\S]*?<\/style>/, '')) && !/'[^'\n]*(heartbeat|registry)[^'\n]*'/i.test(js.split('\n').filter((x) => !/import\(|^\s*(\/\*|\*)/.test(x)).join('\n')));
  t('the two new modules the page loads are served (agents-local.js, agent-heartbeat.js)', ["'agents-local.js'", "'agent-heartbeat.js'"].every((x) => srv.includes(x)));
}

/* ══ 2026-11-22 — the owner's three remarks on the live page: (a) "the stablecoin blocks are missing" — a list everyone sees, built from
 *   the Market's own rows; (b) "the text is no longer right" — every How-it-works sentence pinned to its code fact; (c) the page's tour. ══ */
{
  const U = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';
  const frais = lire('frais-creation.js');
  t('(witness) the USDC address used by this test is frais-creation.js\'s USDC_BASE', new RegExp("USDC_BASE\\s*=\\s*'" + U + "'", 'i').test(frais));
  const A = (n) => '0x' + String(n).repeat(40).slice(0, 40);
  const ligne = (adr, sym, extra = {}) => ({ adr, sym, prixUsd: 1, liquiditeUsd: 50000, liquiditePapier: false, emetteur: false, achat: { cle: {} }, achatRefus: null, quoteAdr: '0x' + '0'.repeat(40), quoteSym: 'ETH', ...extra });
  const marcheFaux = { ok: true, lignes: [
    ligne(A('a'), 'AAA'),                                                   /* buyable, paired with ETH */
    ligne(A('b'), 'BBB', { quoteAdr: U, quoteSym: 'USDC' }),                /* buyable, paired with USDC */
    ligne(A('c'), 'CCC', { quoteAdr: U, quoteSym: 'USDC', achat: null }),   /* no Buy on the Market */
    ligne(A('d'), 'DDD', { quoteAdr: U, quoteSym: 'USDC', achatRefus: { code: 'TAXE_REVENTE' } }),
    ligne(A('e'), 'EEE', { quoteAdr: U, quoteSym: 'USDC', liquiditeUsd: 9999 }),
    ligne(A('f'), 'FFF', { quoteAdr: U, quoteSym: 'USDC', liquiditePapier: true }),
    ligne(A('1'), 'STK', { emetteur: true, quoteAdr: U, quoteSym: 'USDC' }), /* a stock row: never a block */
  ], actionsChaine: { liste: [
    { adr: A('7'), table: true, route: 'ACHETABLE', phrase: null },
    { adr: A('8'), table: true, route: 'ECART', phrase: 'No buy: on the pool this app\'s router can reach, 10 USDC buys 9.93% less than at its mid price (over the 1% this app accepts).' },
    { adr: A('9'), table: false, route: 'ECART', phrase: 'not a table stock' },
  ] } };
  const srcMarche = js.slice(js.indexOf('async function marche()'), js.indexOf('/* the stablecoins the app knows'));
  const marche = (bloc, rep = marcheFaux) => new Function('fetch', 'BLOC', srcMarche + '; return marche();')(async () => ({ json: async () => rep }), bloc);
  const m = await marche('');
  t('(a) marche(): the blocks offered are EXACTLY the agent\'s own hourly buyable blocks (same rule, same rows), each with its name and the currency of its Market row',
    JSON.stringify(m.blocsOfferts) === JSON.stringify([{ adr: A('a'), sym: 'AAA', paireAdr: '0x' + '0'.repeat(40), paireSym: 'ETH' }, { adr: A('b'), sym: 'BBB', paireAdr: U, paireSym: 'USDC' }])
    && m.blocsOfferts.every((x) => m.blocsAchetables.has(x.adr)) && m.blocsOfferts.length === m.blocsAchetables.size && m.blocsAuMarche === 6, JSON.stringify(m.blocsOfferts));
  t('(a) marche(): no Buy, a refusal, a thin pool, a paper liquidity or a stock row is never offered as a block; the open block is not offered to itself',
    !['c', 'd', 'e', 'f', '1'].some((k) => m.blocsAchetables.has(A(k))) && !(await marche(A('b'))).blocsOfferts.some((x) => x.adr === A('b')));
  t('(a) marche(): a table stock without a Buy carries the Market\'s own sentence; a buyable one and a stock outside the table carry none',
    m.raisons.size === 1 && /9\.93% less/.test(m.raisons.get(A('8'))) && m.achetables.has(A('7')) && !m.achetables.has(A('8')));
  t('(a) nothing is listed by hand: the picker\'s blocks come from marche() only (no address literal besides TBLOCK, its hook and wtCOIN)',
    (js.match(/'0x[0-9a-f]{40}'/g) || []).length === 3 && /const offerts = \[\.\.\.m\.blocsOfferts\]\.sort\(/.test(js));
  /* the stablecoins the app knows: USDC + the Wallet's own measured tables, never a banned one — the page's own function, on the repo's modules */
  const F = await import('./wallet-fiat.js'), P = await import('./plan-franchissement.js');
  const srcStables = js.slice(js.indexOf('async function stablesConnus()'), js.indexOf('\n\n/* ── 1 · connect'));
  t('(a) stablesConnus(): reads wallet-fiat.js and plan-franchissement.js (both served), USDC alone when they cannot be read',
    /import\('\.\/wallet-fiat\.js'\), import\('\.\/plan-franchissement\.js'\)/.test(srcStables) && /catch \(_\) \{ \/\* USDC alone \*\/ \}/.test(srcStables) && ["'wallet-fiat.js'", "'plan-franchissement.js'"].every((x) => srv.includes(x)));
  const attendus = new Set([U, ...Object.keys(F.MESURES_ROUTEES), ...F.A_VENIR.map((x) => x.adr)].map((x) => x.toLowerCase()).filter((x) => !P.DEVISES_BANNIES.has(x)));
  t('(a) the stablecoins known: USDC + ' + (attendus.size - 1) + ' local-currency stablecoins of the Wallet tables; EURC (banned) is not one', attendus.size >= 2 && attendus.has(U) && [...P.DEVISES_BANNIES.keys()].every((x) => !attendus.has(x)));

  /* BEHAVIOUR: the page's own picker code on a fake DOM */
  const el = (tag) => { const e = { tag, kids: [], hidden: false, className: '', onclick: null,
    append(...x) { e.kids.push(...x); }, get textContent() { return e.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }, set textContent(v) { e.kids = v === '' ? [] : [String(v)]; },
    get boutons() { return e.kids.filter((k) => k && k.tag === 'button'); } }; return e; };
  const srcChoix = js.slice(js.indexOf('async function montrerChoix(pourquoi)'), js.indexOf('\n(async () => {'));
  /* three table stocks: GOODc buyable, GAPc judged and refused (with its sentence), NEWc absent from the server's list (not judged) */
  const monter = async ({ rep, stables = new Set([U]), stocks = [A('7'), A('8'), A('4')] }) => {
    const ids = {}; const $ = (id) => (ids[id] = ids[id] || el('div'));
    const ouverts = [];
    const st = { account: null, stocks: new Set(stocks), symsTable: { [A('7')]: 'GOODc', [A('8')]: 'GAPc', [A('4')]: 'NEWc' } };
    const f = new Function('$', 'document', 'say', 'ADDR_RE', 'st', 'displayShort', 'marche', 'stablesConnus', 'connecter', 'ouvrir', 'fetch',
      srcChoix + '; return montrerChoix(null);');
    await f($, { createElement: el }, (id, x) => { $(id).textContent = x; }, /^0x[0-9a-f]{40}$/, st, (a) => a.slice(0, 6), async () => { if (!rep) throw new Error('market not read'); return marche('', rep); },
      async () => stables, async () => {}, (a) => ouverts.push(a), async () => ({ json: async () => null }));
    return { ids, ouverts };
  };
  const p1 = await monter({ rep: marcheFaux });
  const bl = p1.ids.blocsMarche.boutons;
  t('(a) the picker shows the buyable blocks to EVERYONE (no wallet connected): the stablecoin-paired one first, each named with its pair',
    bl.length === 2 && bl[0].textContent === 'BBB · USDC pair' && bl[1].textContent === 'AAA · ETH pair', bl.map((b) => b.textContent).join(' | '));
  bl[0].onclick(); bl[1].onclick();
  t('(a) picking one opens THAT block\'s agent (block mode: its address is no table stock)', JSON.stringify(p1.ouverts) === JSON.stringify([A('b'), A('a')]));
  t('(a) the count under the list is computed from the rows read (2 of 6, 1 paired with a stablecoin) — no number typed in the page',
    p1.ids.blocsMarcheNote.textContent.startsWith('2 of the 6 blocks on the Market have a Buy right now; 1 paired with a stablecoin (USDC or another the app knows). ') && !/\d+ of the \d+ blocks/.test(html));
  const p0 = await monter({ rep: { ...marcheFaux, lignes: marcheFaux.lignes.slice(2) } });
  t('(a) no buyable block: no button, and it is said with the count read (never an empty list alone)', p0.ids.blocsMarche.boutons.length === 0 && p0.ids.blocsMarcheNote.textContent.startsWith('None of the 4 blocks on the Market has a Buy right now; 0 paired with a stablecoin'));
  const pX = await monter({ rep: null });
  t('(a) the Market not read: no block offered and it is SAID not read (not "none"); the stocks fall back to the whole table, as before',
    pX.ids.blocsMarche.boutons.length === 0 && /could not be read/.test(pX.ids.blocsMarcheNote.textContent) && pX.ids.mesActions.boutons.length === 3);
  /* measured in the local browser, 2026-11-22: a server just started answers { ok:true, lignes:[] } with no stock verdict — the page
   *   said "None of the 0 blocks…" and "Not buyable right now (21)". Not read yet is not "none". */
  const pV = await monter({ rep: { ok: true, lignes: [] } });
  t('(a) an EMPTY market (a server that has not read yet): never "None of the 0 blocks", never "Not buyable (all of them)" — both lists say not read, the stocks stay listed',
    (await marche('', { ok: true, lignes: [] })).actionsLues === false && m.actionsLues === true && m.blocsLus === true
    && /could not be read/.test(pV.ids.blocsMarcheNote.textContent) && !/None of the 0/.test(pV.ids.blocsMarcheNote.textContent) && pV.ids.mesActions.boutons.length === 3
    && !pV.ids.mesActions.kids.some((k) => k && k.tag === 'details') && /has not read the stock pools yet/.test(pV.ids.mesActions.textContent) && /has not read the stock pools yet/.test(pX.ids.mesActions.textContent)
    && !/has not read the stock pools yet/.test(p1.ids.mesActions.textContent));
  t('(a) a stock agent\'s page: the Market not read is NO verdict (null: nothing is said), and "not buyable" says the Market\'s own reason — never "pool too thin or idle" for all',
    /achetableMaintenant = actionsLues && \(achetables\.has\(BLOC\) \|\| jugees\.has\(BLOC\)\) \? achetables\.has\(BLOC\) : null; raisonAchat = raisons\.get\(BLOC\) \|\| null;/.test(js) && /if \(achetableMaintenant === false\) note\(\{ b: nom \+ ' is not buyable right now' \}, ': ' \+ \(raisonAchat \? raisonAchat\.replace\(\/\^No buy: \/, ''\)/.test(js) && !/too thin or idle/.test(js) && !/too thin or idle/.test(html));
  const det = p1.ids.mesActions.kids.find((k) => k && k.tag === 'details');
  t('(a) the stock list stays honest: GOODc has a button, GAPc is listed apart WITH the Market\'s own reason for it',
    p1.ids.mesActions.boutons.map((b) => b.textContent).join() === 'GOODc' && !!det && det.textContent.startsWith('Not buyable right now (2): GAPc, NEWc — see why') && /GAPc — No buy: .*9\.93% less/.test(det.textContent)
    /* a stock the server did not judge this round is said NOT MEASURED, never refused */
    && det.textContent.endsWith('NEWc — the Market has not measured its pool in this round.') && m.jugees.has(A('8')) && m.jugees.has(A('7')) && !m.jugees.has(A('4')) && !m.jugees.has(A('9')));
  t('(a) agent.html: the section sits between the stocks and "Your blocks", with a title that says what it is', /id="mesActions"><\/div>[\s\S]{0,400}<p class="note"><b>Blocks the Market can buy now<\/b><\/p>\s*<div class="choix" id="blocsMarche"><\/div>\s*<p class="note" id="blocsMarcheNote"[^>]*>Reading the Market…<\/p>\s*<p class="note"><b>Your blocks<\/b><\/p>/.test(html));

  /* (b) How it works: each sentence, word for word, next to the code fact that makes it true */
  const B = await import('./agent-bloc.js');
  const bloc = lire('agent-bloc.js'), reg = lire('agent-registry.js'), dash = lire('autonomous-dashboard.js');
  const tuile = (id) => { const x = new RegExp('<(?:div|p)[^>]*id="' + id + '"[^>]*>([\\s\\S]*?)</(?:div|p)>').exec(html); return x ? x[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : null; };
  const X = B.AGENT_EXIT;
  const pin = (id, texte, fait, quoi) => t('(b) ' + id + ' — "' + texte.slice(0, 60) + '…" is the page\'s sentence AND ' + quoi, tuile(id) === texte && fait === true, tuile(id) === texte ? 'code fact not found' : 'page says: ' + tuile(id));
  pin('hwDecision', 'One decision an hour. While it runs and this page is open, its brain decides once an hour: buy, sell or wait. A block\'s agent decides with its block\'s brain; a stock agent has a brain of its own.',
    /const tick = Math\.floor\(Date\.now\(\) \/ 3600000\);\n\s*if \(st\.s\.dernierTick === tick\) return;/.test(js) && /if \(!st\.s \|\| !st\.s\.running \|\| st\.busy \|\| st\.stopMemoire\) return;/.test(js)
    && /setInterval\(\(\) => \{ void battre\(\); void heure\(\); \}, TICK_MS\);/.test(js) && /bloc: MODE_ACTION \? st\.s\.address : BLOC/.test(js), 'the hour tick, the running check, the page\'s own timer, the brain\'s seed by mode');
  pin('hwPerimetre', 'What it trades. A stock agent trades only its stock. A block\'s agent trades the tokenized stocks the Market can buy that hour, and the blocks the Market has a Buy for.',
    /const stocks = MODE_ACTION \? new Set\(st\.stocks\.has\(BLOC\) && achetables\.has\(BLOC\) \? \[BLOC\] : \[\]\)\n\s*: new Set\(\[\.\.\.\[\.\.\.st\.stocks\]\.filter\(\(a\) => achetables\.has\(a\)\), \.\.\.blocsAchetables\]\);/.test(js), 'the perimeter line of heure()');
  /* the exit rule is RUN: a position up / down / held exactly at the page's numbers is sold, one just inside is not */
  const TK = A('5'), sortie = (prix, tenu) => B.ordreAgent({ tick: 1000, lignes: [{ adr: TK, prix, liq: 0 }], bloc: A('6'), stocks: new Set(), tenues: { [TK]: 1 }, couts: { [TK]: 100 }, depuis: { [TK]: 1000 - tenu },
    usdc: 0, jour: {}, maintenant: 1, today: '2026-11-22', caps: { parTrade: 5, tradesParJour: 4, volume24h: 20, stopPertePct: 15 }, base: 100, valeur: 100 });
  const vend = (r) => !!(r.ordre && r.ordre.side === 'sell' && r.ordre.token === TK);
  pin('hwSortie', 'When it sells. A position goes back to USDC when it is up ' + X.takeGainPct + ' %, down ' + (-X.cutLossPct) + ' %, or held ' + X.maxHoldHours + ' hours. Its brain can also decide to sell.',
    vend(sortie(100 + X.takeGainPct, 1)) && vend(sortie(100 + X.cutLossPct, 1)) && vend(sortie(100, X.maxHoldHours)) && !vend(sortie(100 + X.takeGainPct - 0.5, X.maxHoldHours - 1)) && !vend(sortie(100 + X.cutLossPct + 0.5, X.maxHoldHours - 1))
    && /if \(decision\.action === 'sell'\) return \{ ordre: \{ side: 'sell'/.test(bloc), 'agent-bloc.js AGENT_EXIT, executed at and just inside each threshold');
  pin('hwTblock', 'Gains to TBLOCK. Half of each gain it realises on a sale is set aside and buys TBLOCK, from $1 set aside. It keeps that TBLOCK; Withdraw sends it to you.',
    B.PART_GAIN_TBLOCK === 0.5 && /Number\(aConvertir\) >= 1\) \{/.test(bloc) && /\(recuVente - cout\) \* PART_GAIN_TBLOCK/.test(js) && /if \(tok !== TBLOCK\) tenues\[tok\] = q;/.test(js) && /\[\.\.\.new Set\(\[\.\.\.st\.s\.traded, TBLOCK, \.\.\.st\.tous\]\)\]/.test(w),
    'PART_GAIN_TBLOCK = 0.5, the $1 floor, TBLOCK out of what it may sell, TBLOCK in Withdraw');
  pin('hwLimites', 'Your limits first. Max per trade, trades a day, 24 h volume, and an automatic stop at the loss you set. They are checked before it signs, and a change applies at once.',
    ['cap', 'day', 'vol', 'loss'].every((id) => html.includes('id="' + id + '"')) && /verdictPerte\(Number\(base\), Number\(valeur\), Number\(caps\.stopPertePct\)\)/.test(bloc) && /mayTrade\(jour, today, Number\(caps\.tradesParJour\)/.test(bloc)
    && /mayBuyVolume\(jour, maintenant, montant, Number\(caps\.volume24h\)/.test(bloc) && /Number\(caps\.parTrade\) \|\| 0, Number\(usdc\) \|\| 0\);/.test(bloc)
    && h.indexOf('ordreAgent({ tick') < h.indexOf('await envoyer(c)') && /function limitesChangees\(\) \{ if \(!st\.s\) return; relire\(\); st\.s\.caps = limitesChamps\(\); sauver\(\); \}/.test(js),
    'the four limits in ordreAgent, decided before any send; a change saved at once');
  pin('hwWallet', 'Its own wallet. Made in this browser and funded by one transaction your wallet signs. Its key stays in this browser: Show its key to keep a copy.',
    /const W = await wallet\(\), key = W\.newKeyHex\(\);/.test(js) && /wallet_sendCalls/.test(f) && /note\('funding sent in ONE signature: '/.test(f) && lignesKey.length === 0 && /function montrerCle\(\)/.test(js), 'the key made here, one funding batch, the key never sent, Show its key');
  pin('hwJournal', 'Its decisions, kept. Each decision and trade is kept in this browser, with why, and shown again when you come back. Once funded, it is listed on the public Autonomous dashboard, unless you untick that below.',
    /recordDecision\(localStorage, BLOC, st\.s\.address, dec\)/.test(js) && /recordTrade\(localStorage, BLOC, st\.s\.address/.test(js) && /st\.s = charger\(\);\n[^\n]*\n\s*peindreJournal\(\);/.test(js)
    && /if \(!s\.owner \|\| s\.public === false \|\| hbEnVol/.test(js) && /BigInt\(a\.chain\.usdc\) >= 1000000n\) \|\| verifiedCount\(a\) >= 1\) \{ a\.listed = true;/.test(reg) && html.indexOf('id="publicToggle"') > html.indexOf('id="hwJournal"'),
    'the log kept and painted back; reported only when funded and not unticked; the server lists a wallet holding $1 or a verified trade');
  pin('hwStop', 'Yours to stop. Stop halts it. Withdraw sends everything it holds back to the wallet that funded it. It also stops by itself at your loss limit, or on an error (a network failure is tried again instead).',
    /function arreter\(\) \{ if \(!st\.s\) return; st\.stopMemoire = true;/.test(js) && /to = st\.s\.owner;/.test(w) && /if \(r\.stop\) \{ st\.s\.running = false; st\.s\.stopPerte = /.test(h)
    && /evenement\('error', 'the agent stopped: '[^\n]*relire\(\); st\.s\.running = false; sauver\(\); \}/.test(h) && /else if \(estReseau\(err\) && !parti\) \{/.test(h), 'Stop, Withdraw to the funder only, the loss stop, the error stop, the network retry');
  pin('hwRisque', 'It trades with your money, and you can lose it. The agent\'s key is made and kept only in this browser — clearing this site\'s data erases it (Show its key to keep a copy). It trades only while this page is open.',
    (js.match(/void heure\(\)/g) || []).length === 3 && !/serviceWorker|new Worker\(|SharedWorker/.test(js) && /localStorage\.setItem\(KEY, JSON\.stringify\(st\.s\)\)/.test(js), 'heure() runs only from this page (its timer, its load, Start): no worker');
  t('(b) "How it works" holds exactly these 8 tiles and the loss warning — no sentence left unpinned', (html.slice(html.indexOf('id="faits"'), html.indexOf('id="hwRisque"')).match(/<div id="hw/g) || []).length === 8 && /<p class="note danger" id="hwRisque">It trades with your money, and you can lose it\./.test(html));
  t('(b) the old sentences are gone ("Trades in a perimeter", "the buyable liquid tokenized stocks", "Half of every gain becomes TBLOCK", "the same as its public ghost mode")', !/Trades in a perimeter|the buyable liquid tokenized stocks|Half of every gain becomes TBLOCK|the same as its public ghost mode/.test(html));
  /* the subtitles: the page's default and the two the module writes */
  const sous = (/<p class="sous" id="sousTitre">([^<]*)<\/p>/.exec(html) || [])[1];
  t('(b) the subtitle (no stock or block yet) says: its own wallet, one decision an hour while the page is open, your limits, Stop, Withdraw', sous === 'An agent trades for you from its own wallet: one decision an hour while this page is open, with what you give it, within your limits. Stop it any time; Withdraw brings everything back to your wallet.', sous);
  const dits = [...js.matchAll(/say\('sousTitre', ([^\n]*)\);/g)].map((x) => x[1]);
  t('(b) the stock agent\'s and the block agent\'s subtitles say the same cadence and the realised-gain rule; neither says "each hour" without the open page',
    dits.length === 2 && dits.every((x) => /one decision an hour while this page is open, with what you give it, within your limits\. Half of each gain it realises buys TBLOCK\. Stop it any time; Withdraw brings everything back to your wallet\.'$/.test(x))
    && /^'Its own brain buys and sells ' \+ nom \+ ' for you: /.test(dits[0]) && /^nom \+ '’s brain trades the stocks and blocks the Market can buy: /.test(dits[1]), dits.join(' || '));
  t('(b) the dashboard sentence under the switch matches the dashboard: listed stays, "Trading now" needs the open page, "Away" once closed',
    /away: 'Away · its page is closed'/.test(dash) && /const isRunning = \(a, now\) => a\.status === 'running' && now - a\.lastSeen < L\.runningMs;/.test(reg));
  t('(b) the picker\'s first sentence says what each choice does', (/<p class="note" id="pickerNote"[^>]*>([^<]*)<\/p>/.exec(html) || [])[1] === 'Pick a tokenized stock: its agent buys and sells that stock for you. Or pick a block: its brain trades the buyable stocks and blocks for you.');

  /* (c) the page's own guide tour: loaded apart, never awaited, presses nothing */
  const tourAgent = lire('tour-agent.js');
  t('(c) agent-page.js loads tour-agent.js apart (never awaited, a failure is silent); the page keeps its two scripts', /\nvoid import\('\.\/tour-agent\.js'\)\.catch\(\(\) => \{ \/\* no tour: the page is unchanged \*\/ \}\);\n$/.test(js) && scripts.length === 2);
  t('(c) tour-agent.js runs TOUR_AGENT with its own "seen" key and puts its Guide tour button in #guideAncre; it touches no wallet, no storage key of the agent, no button',
    /^import \{ tourDePage, TOUR_AGENT, CLE_TOUR_AGENT \} from '\.\/guide-tour\.js';\ntourDePage\(\{ etapes: TOUR_AGENT, cle: CLE_TOUR_AGENT, nom: 'tour_agent', ancre: '#guideAncre' \}\);\s*$/m.test(tourAgent.replace(/\/\*[\s\S]*?\*\/\s*/, ''))
    && /<span id="guideAncre"><\/span>/.test(html) && !/click\(|block-agent|ethereum|signTx/.test(tourAgent));
  t('(c) tour-agent.js is served', srv.includes("'tour-agent.js'"));
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
