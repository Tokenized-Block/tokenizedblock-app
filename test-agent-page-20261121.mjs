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
t('le choix propose d abord ce que le Market peut acheter MAINTENANT, le reste à part et dit (NFLXc : 55 $ de pool mesurés)', /const maintenant = achetables \? tri\.filter\(\(a\) => achetables\.has\(a\)\) : tri/.test(js) && /Not buyable right now \(pool too thin or idle\)/.test(js) && /if \(achetableMaintenant === false\) note\(/.test(js));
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
    && html.replace(/<[^>]+>/g, '').includes('While this page is open, this agent is listed on the public Autonomous dashboard: its wallet address, what it trades, its decisions and its trades. Your own wallet is not listed.')
    && /<div id="log"><div id="logVide">Its decisions show here, one an hour, with why\. They are kept in this browser\.<\/div><\/div>/.test(html));
  t('the listing switch is saved with the wallet record (relire / sauver) and read back on load', /\$\('publicToggle'\)\.checked = !\(st\.s && st\.s\.public === false\);/.test(js) && /relire\(\); st\.s\.public = \$\('publicToggle'\)\.checked; sauver\(\);/.test(js));
  t('no internal word on the page: no "heartbeat", "registry", "keeper", "V3" in what the visitor reads', !/heartbeat|registry|keeper|\bV3\b/i.test(html.replace(/<!--[\s\S]*?-->/g, '').replace(/<style>[\s\S]*?<\/style>/, '')) && !/'[^'\n]*(heartbeat|registry)[^'\n]*'/i.test(js.split('\n').filter((x) => !/import\(|^\s*(\/\*|\*)/.test(x)).join('\n')));
  t('the two new modules the page loads are served (agents-local.js, agent-heartbeat.js)', ["'agents-local.js'", "'agent-heartbeat.js'"].every((x) => srv.includes(x)));
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
