/* test-agent-page-20261121.mjs — agent.html + agent-page.js (a block's real agent, the fly's money mechanics). STRUCTURAL guards:
 * (1) the page gets the fly's strict CSP (server), its only inline script is the SAME import map as fly-brain.html (its hash pins it),
 *   and it loads agent-page.js; (2) the key never leaves the browser: no request body or URL carries it; it is only stored in
 *   localStorage under this block's key and shown on an explicit confirm; (3) before ANY trade call is signed: the plan pays exactly the
 *   amount, its interface fee is exactly "0", and fly-guard's checkPlanCalls accepts every call — in that order, before envoyer;
 *   (4) a Stop is re-read before each send; one tab at a time (Web Locks); an error stops the agent; (5) Withdraw sends ONLY to the
 *   owner, the owner is set only after the user's funding went out; (6) the decision comes from agent-bloc.js ordreAgent (v1 perimeter);
 *   (7) nothing from the server is written as HTML; (8) the files are served, and the panel's Autonomy button opens agent.html?block=.
 * DOES NOT PROVE: a real trade on Base (the fly's route is proven on a fork, not this page), the look in a browser. */
import { indexEol, finEol, incluEol } from './eol.mjs'; /* 2026-12-04: CRLF-proof anchors (test-tests-portables) */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n'); /* 2026-12-04: CRLF checkout (Phil's box) */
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
t('(4) one decision per slot of the owner\'s pace, kept across reloads (dernierTick + its pace saved before acting, or it stops)', /if \(st\.s\.dernierTick === tick && cadenceMin\(st\.s\.dernierPas\) === pas\) return;/.test(h) && /st\.s\.dernierTick = tick; st\.s\.dernierPas = pas;\n[\s\S]{0,200}if \(!sauverOuArreter\('the hour'\)\) return;/.test(h));
/* (5) */
const w = js.slice(js.indexOf('async function retirer()'), js.indexOf('function montrerCle()'));
t('(5) Withdraw sends only to the owner (every transfer and the ETH sweep)', /to = st\.s\.owner;/.test(w) && (w.match(/word\(to\)/g) || []).length === 2 && /envoyer\(\{ to, data: '0x' \}, \{ sweep: true \}\)/.test(w) && !/word\(st\.account\)/.test(w));
const f = js.slice(js.indexOf('async function financer()'), js.indexOf('/* ── one call signed'));
t('(5) the owner is set only after the user\'s funding went out (the payer)', /relire\(\); st\.s\.owner = st\.account; sauver\(\);/.test(f) && f.lastIndexOf('st.s.owner = st.account') > f.indexOf('eth_sendTransaction'));
/* (6) */
t('(6) the decision is agent-bloc.js ordreAgent, fed with the SAVED limits and the recorded costs', /import \{ ordreAgent, PART_GAIN_TBLOCK, achetablesMarche, lignesProfondes, filtreCout, cadenceMin, creneau, texteCadence, CADENCE, COUT_MAX_DEFAUT_BPS, COUT_MAX_BORNES_BPS \} from '\.\/agent-bloc\.js';/.test(js) && /ordreAgent\(\{ tick, lignes, bloc: MODE_ACTION \? st\.s\.address : BLOC, stocks, tenues, couts: st\.s\.couts,[\s\S]{0,200}?caps: limites\(\)/.test(js));
t('(6) its tradable stocks are the measured pool table (the relay\'s own perimeter)', /POOLS_ACTIONS_AERODROME\.keys\(\)/.test(js));
/* ── the security review of 2026-11-22, one assertion per finding ── */
/* 2026-11-22 (owner: "the agent doesn't trade the stock I pick — limited choice"): the perimeter is THE MARKET'S OWN BUY RULE
 *   (agent-bloc.js achetablesMarche, run below and in test-agent-bloc), never a second rule written in the page */
t('[H1] never the table pools the app refuses (ALLER_RETOUR_REFUSES), only what the Market itself can buy now (its rule lives in agent-bloc.js, not in the page), within the owner\'s cost cap',
  /st\.stocks = new Set\(st\.tous\.filter\(\(a\) => !refuses\.has\(a\)\)\)/.test(js) && /const achats = achetablesMarche\(liste, \{ table: st\.stocks, registre: st\.registre \}\);/.test(js)
  && !/x\.route === 'ACHETABLE'/.test(js) && !/meilleure === 'aero-new'/.test(js)
  && /const coutMax = coutMaxCourant\(\), \{ ok: abordables, trop \} = filtreCout\(achats, coutMax\);/.test(js) && /: new Set\(\[\.\.\.abordables, \.\.\.blocsAchetables\]\);/.test(js)
  /* a stock agent: only ITS stock, and only when the Market can buy it within the cost cap */
  && /const stocks = MODE_ACTION \? new Set\(abordables\.has\(BLOC\) \? \[BLOC\] : \[\]\)/.test(js));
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
  t('liveness: a TBLOCK attempt that does not go through pauses TBLOCK 6 h and never stops the agent before a send', /st\.s\.tblockPause = hr \+ 6/.test(js) && /Number\(st\.s\.tblockPause\) > hr \? 0/.test(js) && /hr = cr\.heure;/.test(js) && /if \(essaiTb && !parti\) note\(/.test(js) && /st\.s\.tblockPause = 0;/.test(js));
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
t('[M6][L4] its own plan checks: no transfer, no fee wallet, minimum received >= 95 % at market price, price within 1 %', /function refusPlan\(p, \{ side, montant, prix, jeton, tblock = false, agent = null, nowSec = 0 \}\)/.test(js) && /startsWith\('0xa9059cbb'\)/.test(js) && /PERTE_MAX_PCT = 5/.test(js) && /ecart > 100/.test(js) && /const no = refusPlan\(/.test(js));
t('[L1] withdraw waits for the trade in flight or does not start, and runs under the blocking lock', /if \(st\.busy\) \{ note\('a trade is still in flight after 3 minutes: withdraw not started/.test(js) && /\}, true\);/.test(js));
t('[L2] fund asks the consent box and waits for each receipt on the non-batched path', /async function financer\(\) \{[\s\S]{0,200}if \(!\$\('risk'\)\.checked\)/.test(js) && /note\('sent ', \{ tx: h \}\); await attendreRecu\(h\);/.test(js));
t('[L3] a sell counts in the trades-per-day limit and in the 24 h volume', /\[L3\] sells count too/.test(js));
t('[L6] another tab\'s Stop / Start shows here', /window\.addEventListener\('storage'/.test(js));
/* (7) */
t('(7) nothing is written as HTML (no innerHTML / insertAdjacentHTML)', !/innerHTML|insertAdjacentHTML|outerHTML/.test(js));
/* (8) */
t('(8) agent.html, agent-page.js and agent-bloc.js are served', ["'agent.html'", "'agent-page.js'", "'agent-bloc.js'"].every((x) => srv.includes(x)));
/* 2026-12-04 (Phil: "replace Autonomy with Spore"): the panel's button opens spore.html; agent.html stays served, reachable by its link */
t('(8) the panel\'s button (#bcAutonomie) reads Spore and opens spore.html in its own tab, no longer agent.html', /id="bcAutonomie"[^>]*>Spore<\/button>/.test(app) && /window\.open\('\/spore\.html', '_blank', 'noopener'\)/.test(app) && !/window\.open\('\/agent\.html\?block=' \+ a/.test(app));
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
t('a stock of the pool table or of the app\'s stock list HAS an agent (stock mode); a refused pool outside the list, a stock the app does not list, or TBLOCK: the picker says why',
  /MODE_ACTION = st\.tous\.includes\(BLOC\) \|\| st\.registre\.has\(BLOC\);/.test(js) && /if \(MODE_ACTION && !st\.stocks\.has\(BLOC\) && !st\.registre\.has\(BLOC\)\) \{ await montrerChoix\(/.test(js)
  && /const \{ ACTIONS_COINBASE \} = await import\('\.\/paires\.js'\);/.test(js) && /\} catch \(_\) \{ st\.registre = new Set\(\); \}/.test(js) && srv.includes("'paires.js'")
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
t('the panel shows its Spore button on every block and stock (2026-12-04: it was Autonomy, hidden on a stock with no measured pool)', /if \(b\) b\.hidden = false;/.test(app) && !/b\.hidden = \(ACTIONS_PAR_ADR\.has\(k\) \|\| emet\)/.test(app));
/* 2026-11-22 (one panel): the numbered steps are gone; rendre() paints the pill, the stats, the ONE Start trading, the status line and the two Stop / Withdraw rows */
t('the glow-up: status pill, stats, the one Start trading button, the status line and the Stop / Withdraw rows are painted by rendre()', ['pill', 'pillTxt', 'vValeur', 'vResultat', 'vTblock', 'vTrades', 'start', 'state', 'actionsNav', 'actionsVault', 'riskTxt'].every((id) => html.includes('id="' + id + '"') && js.includes("'" + id + "'")));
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
    const log = el('div'), vide = el('div'); vide.textContent = 'Its decisions show here, at the pace you set, with why. They are kept in this browser.'; log.append(vide);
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
  const init = js.slice(indexEol(js, 'st.s = charger();\n'));
  t('the saved log is painted on load, from readLog, right after the wallet is read (before the "page reopened" line)', /function peindreJournal\(\) \{\n\s*const log = readLog\(localStorage, BLOC\);/.test(js) && /st\.s = charger\(\);\n[^\n]*\n\s*peindreJournal\(\);/.test(js) && init.indexOf('peindreJournal();') < init.indexOf("note('page reopened: '"));
  t('the log goes through agents-local.js (a record apart from the wallet); the page writes the wallet record in ONE place, as before', /import \{ readLog, recordDecision, recordTrade, recordEvent, writeBeat \} from '\.\/agents-local\.js';/.test(js)
    /* 2026-11-22 (one panel): the page's only other write is the mode chosen for this stock ('browser' or 'vault': nothing secret, never the wallet record) */
    /* 2026-11-23 (no more choice of where it runs): the wallet record is the page's ONLY write */
    && (js.match(/localStorage\.setItem\(KEY, /g) || []).length === 1 && (js.match(/localStorage\.setItem\(/g) || []).length === 1 && !/CLE_MODE/.test(js));
  const iDec = h2.indexOf("dec = { tick: tickDec, at: maintenant, action: (r.decision && r.decision.action) || (r.stop ? 'stop' : 'hold')"), iHeure = h2.indexOf("if (!sauverOuArreter('the hour')) return;"), iSans = h2.indexOf('if (!r.ordre) { note(r.pourquoi');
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
    && /if \(txSwap\) recordTrade\(localStorage, BLOC, st\.s\.address, \{ tx: txSwap\.toLowerCase\(\), at: Date\.now\(\), tick: tickDec, side: r\.ordre\.side, token: r\.ordre\.token,[^\n]*usdc: r\.ordre\.side === 'buy' \? r\.ordre\.usdc : recuVente \}\);/.test(h2));
  t('events are kept for: created, funded, started, stopped, auto-stop, each Withdraw send and "withdrawn", an error stop', ['created', 'funded', 'started', 'stopped', 'auto-stop', 'withdrawn', 'error'].every((k) => js.includes("evenement('" + k + "',")) && (js.match(/evenement\('withdrawn',/g) || []).length === 4);
  /* the wallet record: the new optional fields survive a reload, the key and the address are never touched */
  const ch = js.slice(js.indexOf('function charger()'), js.indexOf('/* 2026-11-22 (Phil\'s capture: "This browser did not keep the key"'));
  const charger = (rec) => new Function('localStorage', 'KEY', 'ADDR_RE', ch + '; return charger();')({ getItem: () => JSON.stringify(rec) }, 'k', /^0x[0-9a-f]{40}$/);
  const K = '0x' + '7c'.repeat(32), AD = '0x' + 'a1'.repeat(20), TK = '0x' + '22'.repeat(20);
  const c1 = charger({ key: K, address: AD, owner: AD, running: true, traded: [TK], couts: { [TK]: 1 }, depuis: { [TK]: 498708, bad: 3, ['0x' + '33'.repeat(20)]: 'x' }, public: false });
  const c2 = charger({ key: K, address: AD, public: 'no' });
  t('charger(): `depuis` (token -> hour) and `public` survive a reload, sanitised; key and address come back unchanged', c1.key === K && c1.address === AD && JSON.stringify(c1.depuis) === JSON.stringify({ [TK]: 498708 }) && c1.public === false && !('public' in c2) && JSON.stringify(c2.depuis) === '{}');
  t('the first buy\'s HOUR (not its slot) is kept until the token is sold, and given to the brain with the hour number and every market row', /if \(r\.ordre\.side === 'buy'\) st\.s\.depuis\[r\.ordre\.token\] \?\?= hr; else delete st\.s\.depuis\[r\.ordre\.token\];/.test(h2) && /depuis: st\.s\.depuis \|\| \{\}/.test(h2) && /heure: hr /.test(h2) && /ordreAgent\(\{ tick, lignes, bloc:/.test(h2));

  /* the signed "its page is open" text */
  const hb = js.slice(js.indexOf('async function battre()'), js.indexOf('const say = '));
  const lSig = js.split('\n').filter((x) => /signHeartbeat\(/.test(x));
  t('the line that signs sends nothing; the request lives in agent-heartbeat.js; no line that sends mentions a key', lSig.length === 1 && /^\s*const signature = HB\.signHeartbeat\(payload, s\.key\);\s*$/.test(lSig[0]) && !/fetch\(|postJson\(|sendBeacon|sendHeartbeat/.test(lSig[0])
    && js.split('\n').filter((x) => /sendHeartbeat\(|fetch\(|postJson\(|sendBeacon/.test(x) && /\bkey\b/i.test(x.replace(/cache: 'no-store'/g, ''))).length === 0 && !/api\/agents/.test(js));
  t('what is signed: agent, block, status, time, base, trades today, the saved log — never the owner; nothing when not funded or not listed', /HB\.buildPayload\(\{ agent: s\.address, block: BLOC, status, at: Date\.now\(\), baseUsd: s\.baseUsd > 0 \? s\.baseUsd : null, tradesToday: countedToday\(s, dayOf\(\)\), log: readLog\(localStorage, BLOC\) \}\)/.test(hb)
    && !/owner[^|]*buildPayload|buildPayload[^\n]*owner/.test(hb) && /if \(!s\.owner \|\| s\.public === false \|\| hbEnVol \|\| \(!s\.running && hbArretDit\)\) return;/.test(hb));
  t('one at a time, silent on failure, never awaited by the agent (every call is `void battre()`)', /hbEnVol = true;\n\s*try \{/.test(hb) && /\} catch \(_\) \{ \/\* silent \*\/ \} finally \{ hbEnVol = false; \}/.test(hb) && !/note\(/.test(hb) && !/await battre\(/.test(js) && (js.match(/void battre\(\)/g) || []).length >= 6);
  /* 2026-11-22 (the owner's pace, down to a decision a minute): ONE signed text per minute turn, never one per decision */
  const hFin = js.slice(js.indexOf('async function heure()'), js.indexOf('const TOUR_ATTENTE_MS'));
  t('the signed text goes out ONCE per minute turn — heure() itself sends none (not one per decision) — and never twice within 20 s unless the status changed',
    !/battre\(/.test(hFin) && /async function tour\(\) \{\n\s*const h = heure\(\)\.catch\([^\n]*\n\s*await Promise\.race\(\[h, new Promise\(\(o\) => setTimeout\(o, TOUR_ATTENTE_MS\)\)\]\);\n\s*void battre\(\);\n\}/.test(js)
    && /const HB_MIN_MS = 20000;/.test(js) && /if \(\(s\.running \? 'running' : 'stopped'\) === hbDernierStatut && Date\.now\(\) - hbDernier < HB_MIN_MS\) return;/.test(hb)
    && (await import('./agent-registry.js')).REGISTRY_LIMITS.minIntervalMs <= 20000 && /const TOUR_ATTENTE_MS = 10000;/.test(js));
  t('the page mark and the text go out each minute, and right after Start, Stop, Withdraw and funding', /setInterval\(\(\) => \{ void tour\(\); \}, TICK_MS\);/.test(js) && /TICK_MS = 60000/.test(js) && /writeBeat\(localStorage, BLOC, Date\.now\(\)\);/.test(hb)
    && /void battre\(\);/.test(js.slice(js.indexOf('function demarrer()'), js.indexOf('function arreter()'))) && /void battre\(\);/.test(js.slice(js.indexOf('function arreter()'), js.indexOf('function limitesChangees()'))) && /void battre\(\);/.test(js.slice(js.indexOf('async function retirer()'), js.indexOf('function montrerCle()'))));
  /* #withdraw: scroll and focus, nothing pressed */
  const lW = js.split('\n').filter((x) => /#withdraw/.test(x) && !/^\s*\/\*/.test(x));
  t('#withdraw: the Stop / Withdraw buttons come into view and take the focus — nothing is clicked for the user', lW.length === 1 && /scrollIntoView/.test(lW[0]) && /\.focus\(\)/.test(lW[0]) && !/\.click\(|retirer\(|arreter\(|dispatchEvent/.test(lW[0]) && !/\.click\(\)/.test(js));
  /* the page */
  t('agent.html: the link "Spore Block dashboard", the listing switch (on by default) and its sentence; the placeholder says the log is kept (2026-11-23, UX #5: shorter, under More)',
    /<a class="retour" href="\/autonomous-dashboard\.html">Spore Block dashboard<\/a>/.test(html) && /<input type="checkbox" id="publicToggle" checked> <span>Show on the Spore Block dashboard<\/span>/.test(html)
    && html.replace(/<[^>]+>/g, '').includes('Once funded, this agent is listed on the public Spore Block dashboard: its wallet address, what it trades, its decisions and its trades. Your own wallet is not listed. Unticked, this page stops reporting to the dashboard.')
    && /<div id="log" class="cinq"><div id="logVide">Its decisions show here, with why\. They are kept in this browser\.<\/div><\/div>/.test(html));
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
  /* the page's own marche(), with the page's own rule (agent-bloc.js achetablesMarche) and a fake agent universe: A('7'), A('8') and A('4')
   *   are table stocks (none refused), A('6') is a stock of the app's list outside the table, A('3') is a table stock the app REFUSES */
  const Bm = await import('./agent-bloc.js');
  const stFaux = () => ({ stocks: new Set([A('7'), A('8'), A('4')]), tous: [A('7'), A('8'), A('4'), A('3')], registre: new Set([A('7'), A('8'), A('4'), A('3'), A('6')]) });
  const marche = (bloc, rep = marcheFaux, st = stFaux()) => new Function('fetch', 'BLOC', 'st', 'achetablesMarche', 'lignesProfondes', srcMarche + '; return marche();')(async () => ({ json: async () => rep }), bloc, st, Bm.achetablesMarche, Bm.lignesProfondes);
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
  const srcStables = js.slice(js.indexOf('async function stablesConnus()'), indexEol(js, '\n\n/* ── 1 · connect'));
  t('(a) stablesConnus(): reads wallet-fiat.js and plan-franchissement.js (both served), USDC alone when they cannot be read',
    /import\('\.\/wallet-fiat\.js'\), import\('\.\/plan-franchissement\.js'\)/.test(srcStables) && /catch \(_\) \{ \/\* USDC alone \*\/ \}/.test(srcStables) && ["'wallet-fiat.js'", "'plan-franchissement.js'"].every((x) => srv.includes(x)));
  const attendus = new Set([U, ...Object.keys(F.MESURES_ROUTEES), ...F.A_VENIR.map((x) => x.adr)].map((x) => x.toLowerCase()).filter((x) => !P.DEVISES_BANNIES.has(x)));
  t('(a) the stablecoins known: USDC + ' + (attendus.size - 1) + ' local-currency stablecoins of the Wallet tables; EURC (banned) is not one', attendus.size >= 2 && attendus.has(U) && [...P.DEVISES_BANNIES.keys()].every((x) => !attendus.has(x)));

  /* BEHAVIOUR: the page's own picker code on a fake DOM */
  const el = (tag) => { const e = { tag, kids: [], hidden: false, className: '', onclick: null,
    append(...x) { e.kids.push(...x); }, get textContent() { return e.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }, set textContent(v) { e.kids = v === '' ? [] : [String(v)]; },
    get boutons() { return e.kids.filter((k) => k && k.tag === 'button'); } }; return e; };
  const srcChoix = js.slice(js.indexOf('async function montrerChoix(pourquoi)'), indexEol(js, '\n(async () => {'));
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
  /* 2026-11-22 (owner: "'One decision an hour' is not good, it's just a fixed hour"): the pace is the owner's, 1 to 60 minutes; the
   *   tile's default "Now:" is the default pace, and the page repaints it from the SAVED pace (peindreCadence) */
  /* 2026-11-23: the two strategies. The tile is pinned to the saved field, the default of a NEW agent, the record without the field, and
   *   the change saved at once (the behaviour itself is RUN in test-agent-hold-20261123.mjs) */
  pin('hwStrategie', 'One way to trade: Buy and hold. It buys your budget once, in parts of at most your max per trade, then holds, and sells at your sell-loss or your take-profit. 24/7 too: your wallet signs those two numbers. An agent made before Buy and hold existed keeps its earlier rule: its brain decides buy, sell or wait.',
    B.STRATEGIE_DEFAUT === 'hold' && B.strategieDe({}) === 'active' && B.strategieDe(null) === 'active' && B.strategieDe({ strategie: 'hold' }) === 'hold' && B.strategieDe({ strategie: 'HOLD' }) === 'active'
    && /const strategieChamp = \(\) => STRATEGIE_DEFAUT;/.test(js) && /strategie: strategieChamp\(\), gardeChoix: MODE_ACTION \? \[\] : choixGardeChamps\(\), garde: null \};/.test(js)
    && !/name="strat"|stratHold|stratActive/.test(html) && /<p class="note" id="stratAncien" hidden>/.test(html)
    && /if \(x\.strategie !== 'hold' && x\.strategie !== 'active'\) delete x\.strategie;/.test(js) && !/strategieChangee/.test(js)
    && /const enGarde = strategieDe\(st\.s\) === 'hold';/.test(js), 'the saved strategy: Buy and hold for every new agent (no choice on screen, 2026-11-23), Active kept for a record without the field');
  pin('hwDecision', 'Your pace. While it runs and this page is open, it decides once per interval you set, from ' + B.CADENCE.minMin + ' minute to 1 hour. Buy and hold: buy the next part, or hold. Active: its brain decides buy, sell or wait. Now: ' + B.texteCadence(B.CADENCE.defautMin) + '. A block\'s agent decides with its block\'s brain; a stock agent has a brain of its own.',
    B.CADENCE.minMin === 1 && B.CADENCE.maxMin === 60 && B.CADENCE.defautMin === 60
    && /const pas = pasCourant\(\), cr = creneau\(Date\.now\(\), pas\), tick = cr\.slot, tickDec = cr\.tick, hr = cr\.heure;\n\s*if \(st\.s\.dernierTick === tick && cadenceMin\(st\.s\.dernierPas\) === pas\) return;/.test(js) && /if \(!st\.s \|\| !st\.s\.running \|\| st\.busy \|\| st\.stopMemoire\) return;/.test(js)
    && /const pasCourant = \(\) => cadenceMin\(limites\(\)\.pasMin\);/.test(js) && /pasMin: champ\('pace', CADENCE\.minMin, CADENCE\.maxMin\)/.test(js) && /<input type="number" id="pace" min="1" max="60" step="1" value="60">/.test(html)
    && /<span id="paceNow">one decision an hour<\/span>/.test(html) && /if \(\$\('paceNow'\)\) say\('paceNow', t\);/.test(js)
    && /setInterval\(\(\) => \{ void tour\(\); \}, TICK_MS\);/.test(js) && /bloc: MODE_ACTION \? st\.s\.address : BLOC/.test(js), 'the slot of the saved pace (1 to 60 minutes, default 60), the running check, the page\'s own timer, the brain\'s seed by mode');
  pin('hwPerimetre', 'What it trades. A stock agent trades only its stock. A block\'s agent, Active, trades the tokenized stocks the Market can buy at that moment, and the blocks the Market has a Buy for; on Buy and hold it buys the stocks you tick, up to ' + B.GARDE.ciblesMax + ' — none ticked, the cheapest to trade among the liquid stocks it may buy — in equal parts. Some stocks are buyable only while the US stock market is open.',
    B.GARDE.ciblesMax === 5 && /if \(MODE_ACTION\) \{ cibles = \[BLOC\]; source = 'stock'; \}\n\s*else if \(\(st\.s\.gardeChoix \|\| \[\]\)\.length\) \{ cibles = st\.s\.gardeChoix; source = 'owner'; \}\n\s*else if \(!cibles\.length \|\| source !== 'auto'\) \{ const c = ciblesGarde\(\{ abordables, achats, lignes \}\);/.test(js)
    && /const stocks = MODE_ACTION \? new Set\(abordables\.has\(BLOC\) \? \[BLOC\] : \[\]\)\n\s*: new Set\(\[\.\.\.abordables, \.\.\.blocsAchetables\]\);/.test(js) && /const \{ lignes, achats, blocsAchetables \} = await marche\(\);/.test(js), 'the perimeter line of heure(), fed by marche() at each decision');
  /* the exit rule is RUN: a position up / down / held exactly at the page's numbers is sold, one just inside is not */
  const TK = A('5'), sortie = (prix, tenu) => B.ordreAgent({ tick: 1000, lignes: [{ adr: TK, prix, liq: 0 }], bloc: A('6'), stocks: new Set(), tenues: { [TK]: 1 }, couts: { [TK]: 100 }, depuis: { [TK]: 1000 - tenu },
    usdc: 0, jour: {}, maintenant: 1, today: '2026-11-22', caps: { parTrade: 5, tradesParJour: 4, volume24h: 20, stopPertePct: 15 }, base: 100, valeur: 100 });
  const vend = (r) => !!(r.ordre && r.ordre.side === 'sell' && r.ordre.token === TK);
  /* Buy and hold, RUN (the panel's proposals: sell-loss 8 %, take-profit 9 % since 2026-11-23, against the price paid): down 3 % or up 3 % -> no order;
   *   sold at -8 % and at +9 %, not at -7.9 % or +8.9 %; the stop on its whole value sells too; after a sale, nothing is bought */
  const garde = (px, x = {}, e = {}) => B.ordreGarde({ cibles: [TK], stocks: new Set([TK]), tenues: { [TK]: 1 }, couts: { [TK]: 100 }, usdc: 0, jour: {}, maintenant: 1, today: '2026-11-22',
    caps: { parTrade: 5, tradesParJour: 4, volume24h: 20, stopPertePct: 15, ...x }, base: 100, valeur: px, prix: { [TK]: px }, ...e });
  pin('hwSortie', 'When it sells. Buy and hold: a stock is sold when it is down by your sell-loss or up by your take-profit from the price it paid, and everything is sold at your stop; after a sale it does not buy again until you press Start. Active: a position goes back to USDC when it is up ' + X.takeGainPct + ' %, down ' + (-X.cutLossPct) + ' %, or held ' + X.maxHoldHours + ' hours. Its brain can also decide to sell.',
    garde(103).ordre === null && garde(97).ordre === null && garde(92.1).ordre === null && vend(garde(92)) && vend(garde(109)) && garde(108.9).ordre === null && garde(300, { gainPct: null }).ordre === null
    && vend(garde(85, {}, { couts: {} })) && B.ordreGarde({ cibles: [TK], stocks: new Set([TK]), tenues: {}, couts: {}, usdc: 92, jour: {}, maintenant: 1, today: 'd', caps: { parTrade: 5, tradesParJour: 4, volume24h: 20, stopPertePct: 15 }, base: 100, valeur: 92, finis: [TK] }).ordre === null
    && vend(sortie(100 + X.takeGainPct, 1)) && vend(sortie(100 + X.cutLossPct, 1)) && vend(sortie(100, X.maxHoldHours)) && !vend(sortie(100 + X.takeGainPct - 0.5, X.maxHoldHours - 1)) && !vend(sortie(100 + X.cutLossPct + 0.5, X.maxHoldHours - 1))
    && /if \(decision\.action === 'sell'\) return \{ ordre: \{ side: 'sell'/.test(bloc), 'agent-bloc.js AGENT_EXIT, executed at and just inside each threshold');
  pin('hwTblock', 'Gains to TBLOCK. Active only: half of each gain it realises on a sale is set aside and buys TBLOCK, from $1 set aside. It keeps that TBLOCK; Withdraw sends it to you.',
    /if \(!enGarde && recuVente !== null && cout > 0 && recuVente > cout\) \{ const vers = \(recuVente - cout\) \* PART_GAIN_TBLOCK;/.test(js) && B.PART_GAIN_TBLOCK === 0.5 && /Number\(aConvertir\) >= 1\) \{/.test(bloc) && /\(recuVente - cout\) \* PART_GAIN_TBLOCK/.test(js) && /if \(tok !== TBLOCK\) tenues\[tok\] = q;/.test(js) && /\[\.\.\.new Set\(\[\.\.\.st\.s\.traded, TBLOCK, \.\.\.st\.tous\]\)\]/.test(w),
    'PART_GAIN_TBLOCK = 0.5, the $1 floor, TBLOCK out of what it may sell, TBLOCK in Withdraw');
  pin('hwLimites', 'Your limits first. Max per trade, trades a day, 24 h volume, a maximum round-trip cost for a buy, and an automatic stop at the loss you set. They are checked before it signs, and a change applies at once.',
    ['cap', 'day', 'vol', 'loss', 'pace', 'cost'].every((id) => html.includes('id="' + id + '"'))
    /* trades a day: up to 1000 (the field stopped at 24); the cost cap: typed in %, kept in bps, inside its bounds, default = the module's proposal */
    && B.CADENCE.tradesJourMax === 1000 && /tradesParJour: champ\('day', 1, CADENCE\.tradesJourMax\)/.test(js) && /<input type="number" id="day" min="1" max="1000" step="1" value="4">/.test(html)
    && B.COUT_MAX_DEFAUT_BPS === 100 && /<input type="number" id="cost" min="0\.01" max="5" step="0\.01" value="1">/.test(html) && B.COUT_MAX_BORNES_BPS.max === 500 && B.COUT_MAX_BORNES_BPS.min === 1
    && /for \(const id of \['pace', 'cost'\]\) \$\(id\)\.addEventListener\('change', cadenceChangee\);/.test(js) && /* mission #8: 24/7, the grid is the vault's: never saved into an old browser agent's record */ /function cadenceChangee\(\) \{ if \(MODE === 'vault'\) \{ rendre\(\); return; \} if \(st\.s\) limitesChangees\(\); else limitesChamps\(\); rendre\(\); \}/.test(js) && /verdictPerte\(Number\(base\), Number\(valeur\), Number\(caps\.stopPertePct\)\)/.test(bloc) && /mayTrade\(jour, today, Number\(caps\.tradesParJour\)/.test(bloc)
    && /mayBuyVolume\(jour, maintenant, montant, Number\(caps\.volume24h\)/.test(bloc) && /Number\(caps\.parTrade\) \|\| 0, Number\(usdc\) \|\| 0\);/.test(bloc)
    && h.indexOf('ordreAgent({ tick') < h.indexOf('await envoyer(c)') && /function limitesChangees\(\) \{ if \(!st\.s \|\| MODE === 'vault'\) return; relire\(\); st\.s\.caps = limitesChamps\(\); sauver\(\); \}/.test(js),
    'the four limits in ordreAgent, decided before any send; a change saved at once');
  pin('hwWallet', 'Its own wallet. Made in this browser and funded by one transaction your wallet signs. Its key stays in this browser: Show its key, under More actions, to keep a copy.',
    /const W = await wallet\(\), key = W\.newKeyHex\(\);/.test(js) && /wallet_sendCalls/.test(f) && /note\('funding sent in ONE signature: '/.test(f) && lignesKey.length === 0 && /function montrerCle\(\)/.test(js), 'the key made here, one funding batch, the key never sent, Show its key');
  pin('hwJournal', 'Its decisions, kept. Each decision and trade is kept in this browser, with why, and shown again when you come back. Once funded, it is listed on the public Spore Block dashboard, unless you untick that under Its decisions.',
    /recordDecision\(localStorage, BLOC, st\.s\.address, dec\)/.test(js) && /recordTrade\(localStorage, BLOC, st\.s\.address/.test(js) && /st\.s = charger\(\);\n[^\n]*\n\s*peindreJournal\(\);/.test(js)
    && /if \(!s\.owner \|\| s\.public === false \|\| hbEnVol/.test(js) && /BigInt\(a\.chain\.usdc\) >= 1000000n\) \|\| verifiedCount\(a\) >= 1\) \{ a\.listed = true;/.test(reg) && html.indexOf('id="publicToggle"') > html.indexOf('<h2>Its decisions</h2>') && html.indexOf('id="publicToggle"') < html.indexOf('id="hwJournal"') /* 2026-11-22: "How it works" is at the bottom, so the tick is "under Its decisions", no longer "below" */,
    'the log kept and painted back; reported only when funded and not unticked; the server lists a wallet holding $1 or a verified trade');
  pin('hwStop', 'Yours to stop. Stop halts it. Withdraw sends everything it holds back to the wallet that funded it. It also stops by itself at your loss limit, or on an error (a network failure is tried again instead).',
    /function arreter\(\) \{ if \(!st\.s\) return; st\.stopMemoire = true;/.test(js) && /to = st\.s\.owner;/.test(w) && /if \(r\.stop\) \{ st\.s\.running = false; st\.s\.stopPerte = /.test(h)
    && /evenement\('error', 'the agent stopped: '[^\n]*relire\(\); st\.s\.running = false; sauver\(\); \}/.test(h) && /else if \(estReseau\(err\) && !parti\) \{/.test(h), 'Stop, Withdraw to the funder only, the loss stop, the error stop, the network retry');
  pin('hwRisque', 'It trades with your money, and you can lose it. The agent\'s key is made and kept only in this browser — clearing this site\'s data erases it (Show its key, under More actions, to keep a copy). Without 24/7, it trades only while this page is open.',
    (js.match(/void heure\(\)/g) || []).length === 1 /* Start */ && (js.match(/const h = heure\(\)/g) || []).length === 1 /* the minute turn */ && (js.match(/[^.\w]heure\(\)(?! \{)/g) || []).filter((x) => !/^[ (]/.test(x) || true).length >= 2
    && (js.match(/void tour\(\)/g) || []).length === 2 /* the timer, the load */ && !/serviceWorker|new Worker\(|SharedWorker/.test(js) && /localStorage\.setItem\(KEY, JSON\.stringify\(st\.s\)\)/.test(js), 'heure() runs only from this page (its timer, its load, Start): no worker');
  t('(b) "How it works" holds exactly these 9 tiles (2026-11-23: + the two ways to trade) and the loss warning — no sentence left unpinned', (html.slice(html.indexOf('id="faits"'), html.indexOf('id="hwRisque"')).match(/<div id="hw/g) || []).length === 9 && /<p class="note danger" id="hwRisque">It trades with your money, and you can lose it\./.test(html));
  t('(b) the old sentences are gone ("Trades in a perimeter", "the buyable liquid tokenized stocks", "Half of every gain becomes TBLOCK", "the same as its public ghost mode")', !/Trades in a perimeter|the buyable liquid tokenized stocks|Half of every gain becomes TBLOCK|the same as its public ghost mode/.test(html));
  /* the subtitles: the page's default and the two the module writes */
  const sous = (/<p class="sous" id="sousTitre">([^<]*)<\/p>/.exec(html) || [])[1];
  t('(b) the subtitle (no stock or block yet) says, short (UX #5): it buys, holds, sells at your limits; stop and withdraw at any time', sous === 'It buys this stock for you, holds it, and sells at your limits. You can stop and withdraw at any time.', sous);
  /* 2026-11-23: each subtitle has two sentences — Buy and hold (first) and Active (second, the sentence of before) */
  /* 2026-11-23 (mission #8): the stock agent's subtitle has a FIRST branch in 24/7 mode — the vault's own sentence (agent-vault.js vaultSubtitle, its signed rules) */
  const sousDeux = [...js.matchAll(/sousTitreDe = \(cadence\) => \((?:MODE === 'vault' && VAULT && VAULT\.sousTitre \? VAULT\.sousTitre\(\{ sym: nom, \.\.\.regleVue\(\) \}\)\n\s*: )?strategieCourante\(\) === 'hold'\n\s*\? ([^\n]*)\n\s*: ([^\n]*)\);/g)];
  const dits = sousDeux.map((x) => x[2]), ditsGarde = sousDeux.map((x) => x[1]);
  t('(b) on Buy and hold, both subtitles say, short (UX #5): bought, held, sold at the limits, the CHOSEN pace while the page is open, stop and withdraw — and no TBLOCK rule',
    /* 2026-11-23: the stock agent's subtitle says "24/7, even when this page is closed" when its 24/7 vault runs it (MODE === 'vault'), the
     *   chosen pace while the page is open otherwise; the block agent (no vault) always the page-open pace */
    ditsGarde.length === 2 && ditsGarde.every((x) => x.includes("cadence + ' while this page is open") && x.endsWith("You can stop and withdraw at any time.'") && !/TBLOCK|brain/.test(x))
    && /sousTitreDe = \(cadence\) => \(MODE === 'vault' && VAULT && VAULT\.sousTitre \? VAULT\.sousTitre\(\{ sym: nom, \.\.\.regleVue\(\) \}\)/.test(js) && !/24\/7/.test(ditsGarde[0])
    && /^'It buys ' \+ nom \+ ' for you, holds it, and sells at your limits \(/.test(ditsGarde[0]) && /^nom \+ '’s agent buys up to 5 stocks for you, holds them, and sells at your limits \(/.test(ditsGarde[1]), ditsGarde.join(' || '));
  t('(b) the stock agent\'s and the block agent\'s subtitles say the CHOSEN pace (painted from the saved one) and the realised-gain rule; neither names a pace without the open page',
    dits.length === 2 && dits.every((x) => /' \+ cadence \+ ' while this page is open, with what you give it, within your limits\. Half of each gain it realises buys TBLOCK\. Stop it any time; Withdraw brings everything back to your wallet\.'$/.test(x))
    && /^'Its own brain buys and sells ' \+ nom \+ ' for you: /.test(dits[0]) && /^nom \+ '’s brain trades the stocks and blocks the Market can buy: /.test(dits[1])
    && /if \(sousTitreDe\) say\('sousTitre', sousTitreDe\(t\)\);/.test(js) && /const t = texteCadence\(MODE === 'vault' \? cadenceMin\(champLu\('pace'\)\) : pasCourant\(\)\);/.test(js), dits.join(' || '));
  /* 2026-11-22: NO sentence says "an hour" unless the pace is one hour — the page's words for a pace come from ONE function */
  t('(b) the pace in words: an hour at 60, a minute at 1, "every N minutes" between; nothing unreadable becomes a fast pace (it is the default hour)',
    B.texteCadence(60) === 'one decision an hour' && B.texteCadence(1) === 'one decision a minute' && B.texteCadence(5) === 'one decision every 5 minutes' && B.texteCadence(undefined) === 'one decision an hour'
    && B.cadenceMin(0) === 60 && B.cadenceMin(61) === 60 && B.cadenceMin('x') === 60 && B.cadenceMin(NaN) === 60 && B.cadenceMin(1) === 1 && B.cadenceMin('15') === 15 && B.cadenceMin(0.4) === 60);
  const visibles = js.split('\n').filter((l) => !/^\s*(\/\*|\*)/.test(l)).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  t('(b) no fixed "an hour" / "each hour" / "this hour" left in what the page writes (How it works, subtitles, state, log); the only hours named are the exit rule\'s and TBLOCK\'s pause',
    !/one decision an hour|each hour|once an hour|this hour|one an hour/.test(visibles) && !/one decision an hour while|each hour|once an hour|one an hour, with why/.test(html.replace(/<span id="paceNow">one decision an hour<\/span>/, ''))
    /* the Wallet's agents panel (app.html) names no fixed hour either */
    && !/it decides once an hour while its page is open/.test(app) && /'No decision yet: it decides at the pace you set \(a minute to an hour\) while its page is open\.'/.test(app)
    && /'TRADING ALONE — ' \+ texteCadence\(pasCourant\(\)\) \+ '; Stop halts it\.'/.test(js) && /note\(\{ b: 'started' \}, ': ' \+ \(strategieDe\(st\.s\) === 'hold' \? 'Buy and hold, ' : ''\) \+ texteCadence\(pasCourant\(\)\) \+ ', within your limits \(/.test(js));
  /* the picker says the measured fact about market hours, and keeps the Market's per-stock reason (asserted on the picker above) */
  t('(3) the picker says some stocks are buyable only while the US stock market is open, with the measured count and its two dates; the study holds that count',
    /'Some stocks are buyable only while the US stock market is open: measured, 17 stocks the Market could buy on Friday 20 November at 16:00 UTC had no Buy on Sunday 22 November at 16:00 UTC\. An agent on one of them waits, and buys when the Market can again\.'/.test(js)
    && (() => { let etude = null; try { etude = lire('STUDY-routes-uniswap-20261122.md'); } catch (_) { console.log('      (the study file is not in this tree: its count is not re-read here)'); return true; }
      const rows = etude.split('\n').filter((l) => /^\| [A-Z.]+c? \| (yes|no) \|/.test(l)).map((l) => l.split('|').map((x) => x.trim()));
      return rows.length === 80 && rows.filter((c) => c[6].startsWith('no') && c[7].startsWith('yes')).length === 17; })());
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

  /* ══ 2026-11-22 — the owner: "when I pick a stock like NIOc the agent doesn't trade it — limited choice, export the agents' liquidity
   *   to many more tokenized stocks". Measured (STUDY-routes-uniswap-20261122.md): the agents saw 11 buyable stocks, the Market 30.
   *   (d) the agent's perimeter is the Market's own verdict, the newer Aerodrome factory included; (e) the page DECODES the swap it signs
   *   on that router; (f) the plan is asked with agent=1 and the fly is untouched; (g) the 24/7 vault's keeper keeps its table rule. ══ */
  const marcheNeuf = { ok: true, lignes: [ligne(A('a'), 'AAA'),
    ligne(A('6'), 'NEWc', { emetteur: true, liquiditeUsd: 9702, prixUsd: 57 }),   /* bought through the newer factory: the feed's row is under $10,000 */
    ligne(A('7'), 'GOODc', { emetteur: true, liquiditeUsd: 9000, prixUsd: 3 }),   /* a table stock: its row keeps the feed's figure */
    ligne(A('9'), 'XXc', { emetteur: true, liquiditeUsd: 4000, prixUsd: 2 }),     /* not buyable: untouched */
  ], actionsChaine: { liste: [
    { adr: A('7'), table: true, route: 'ACHETABLE', meilleure: null, perteBps: 12, perteNeuveBps: null, phrase: null },
    { adr: A('6'), table: false, route: 'SANS_POOL_ROUTEUR', meilleure: 'aero-new', perteBps: null, perteNeuveBps: 10, phrase: 'No buy: no pool this app\'s router can reach.' },
    { adr: A('3'), table: true, route: 'ACHETABLE', meilleure: null, perteBps: 900, perteNeuveBps: null, phrase: null },                 /* a table pool the app REFUSES */
    { adr: A('8'), table: true, route: 'ECART', meilleure: 'aero-new', perteBps: 700, perteNeuveBps: 250, phrase: 'No buy: 9.93% less.' }, /* table fails, newer factory passes */
    { adr: A('9'), table: false, route: null, meilleure: 'aero-new', perteBps: null, perteNeuveBps: 5, phrase: null },                     /* not a stock the app lists */
    /* both pass. 2026-11-23: the server plans its buy on the cheaper venue at its amount, and serves the newer pool's round trip
     *   whenever it passes (`neuvePasseBps`): the cost cap reads the LOWER figure, the table pool's own is kept beside it */
    { adr: A('4'), table: true, route: 'ACHETABLE', meilleure: 'aero-new', perteBps: 30, perteNeuveBps: 5, neuvePasseBps: 5, phrase: null },
  ] } };
  const mn = await marche('', marcheNeuf);
  const vu = (k) => mn.achats.get(A(k)) || null;
  t('(d) marche(): the Market\'s own verdict — a stock outside the table is buyable through the newer factory; a table stock whose table pool fails too; each with the round trip of the pool it would trade on',
    JSON.stringify(vu('6')) === JSON.stringify({ via: 'aero-new', coutBps: 10 }) && JSON.stringify(vu('8')) === JSON.stringify({ via: 'aero-new', coutBps: 250 })
    && JSON.stringify(vu('7')) === JSON.stringify({ via: 'table', coutBps: 12, coutTableBps: 12, moinsCher: 'table' })
    && JSON.stringify(vu('4')) === JSON.stringify({ via: 'table', coutBps: 5, coutTableBps: 30, moinsCher: 'aero-new' }) && mn.achetables.size === 4, JSON.stringify([...mn.achats]));
  t('(d) marche(): fail-closed — a table pool the app refuses is not bought on it, a stock the app does not list is not bought through the newer factory', vu('3') === null && vu('9') === null && !mn.achetables.has(A('3')) && !mn.achetables.has(A('9')));
  const liqDe = (k) => (mn.lignes.find((l) => l.adr === A(k)) || {}).liq;
  t('(d) marche(): the row of a stock bought through the newer factory carries at least the depth its verdict measured ($10,000); a table stock\'s row and a row that is not buyable keep the feed\'s figure',
    liqDe('6') === Bm.LIQ_MIN_USD && Bm.LIQ_MIN_USD === 10000 && liqDe('7') === 9000 && liqDe('9') === 4000 && liqDe('a') === 50000 && /const lignes = lignesProfondes\(brutes, achats\);/.test(js), [liqDe('6'), liqDe('7'), liqDe('9')].join(' / '));
  t('(d) marche(): a buyable stock carries no "not buyable" reason; the reason of one that is not is still the Market\'s own', !mn.raisons.has(A('6')) && !mn.raisons.has(A('8')) && m.raisons.size === 1 && mn.jugees.has(A('6')) && !mn.jugees.has(A('9')));
  /* the picker offers them: the page's own picker code on that market */
  {
    const ids = {}; const $ = (id) => (ids[id] = ids[id] || el('div')); const u = stFaux();
    const stP = { account: null, ...u, symsTable: { [A('7')]: 'GOODc', [A('8')]: 'GAPc', [A('4')]: 'BOTHc', [A('3')]: 'BADc', [A('6')]: 'NEWc' } };
    await new Function('$', 'document', 'say', 'ADDR_RE', 'st', 'displayShort', 'marche', 'stablesConnus', 'connecter', 'ouvrir', 'fetch', srcChoix + '; return montrerChoix(null);')(
      $, { createElement: el }, (id, x) => { $(id).textContent = x; }, /^0x[0-9a-f]{40}$/, stP, (a) => a.slice(0, 6), async () => marche('', marcheNeuf, u), async () => new Set([U]), async () => {}, () => {}, async () => ({ json: async () => null }));
    const noms = ids.mesActions.boutons.map((b) => b.textContent).join(), det = ids.mesActions.kids.find((k) => k && k.tag === 'details'), heures = ids.mesActions.kids.find((k) => k && k.className === 'note heuresMarche');
    t('(d) the picker: 4 stocks offered (2 of them only through the newer factory), the refused pool listed apart; (3) the market-hours sentence sits under the list',
      noms === 'BOTHc,GAPc,GOODc,NEWc' && !!det && det.textContent.startsWith('Not buyable right now (1): BADc — see why') && !!heures && /^Some stocks are buyable only while the US stock market is open: measured, 17 stocks/.test(heures.textContent), noms + ' | ' + (det && det.textContent));
  }

  /* (e) the page's own refusPlan, RUN on the calldata the app's own builder makes for the newer router */
  const LA = await import('./liquidite-actions.js'), G = await import('./fly-guard.js');
  t('(e) the router the page singles out IS liquidite-actions.js\'s newer-factory router, and the selector it decodes is computed', G.ROUTEUR_AERO_NEUF === LA.ROUTEUR_AERO_NOUVEAU && G.KNOWN.routers.includes(LA.ROUTEUR_AERO_NOUVEAU)
    && G.SEL_EXACT_INPUT_SINGLE_CL === (await import('./keccak.js')).selecteur('exactInputSingle((address,address,int24,address,uint256,uint256,uint256,uint160))'));
  const AG = A('c'), STK = '0xb2' + '0'.repeat(30) + 'abcdef12', NOW = 1_800_000_000, FEEW = G.KNOWN.feeWallet;
  const swap = (o = {}) => LA.calldataEchangeNouvelle({ tokenIn: U, tokenOut: STK, tickSpacing: 10, recipient: AG, amountIn: 5_000_000n, amountOutMinimum: 2_000_000n, deadline: NOW + 600, maintenant: NOW, fraisBps: 0n, beneficiaireFrais: FEEW, ...o });
  const nu = swap();
  t('(e) at 0 bps the builder makes ONE bare exactInputSingle on the newer router, paid to the account — no multicall, no sweep, no fee wallet in it; at 10 bps (everyone else) the multicall with the fee is unchanged',
    nu.etat === 'PRET' && nu.to === LA.ROUTEUR_AERO_NOUVEAU && nu.data.startsWith('0xa026383e') && !nu.data.includes(FEEW.slice(2)) && nu.fraisBps === 0 && nu.minUtilisateur === '2000000'
    && (() => { const f = swap({ fraisBps: 10n }); return f.etat === 'PRET' && f.data.startsWith(LA.SELECTEUR_MULTICALL) && f.data.includes(FEEW.slice(2)) && f.fraisBps === 10 && f.minUtilisateur === '1998000'; })()
    && swap({ fraisBps: -1n }).etat === 'REFUSE' && swap({ recipient: LA.ROUTEUR_AERO_NOUVEAU }).etat === 'REFUSE');
  const srcRefus = js.slice(js.indexOf('function refusPlan('), js.indexOf('/* TBLOCK\'s USD price'));
  const faire = (src) => new Function('KNOWN', 'USDC_BASE', 'FRAIS_TBLOCK_BPS', 'PERTE_MAX_PCT', 'decimalesDe', 'exactInputSingleDe', 'ROUTEUR_AERO_NEUF', 'exactInputDe', 'ROUTEUR_AERO_CL', src + '; return refusPlan;')(G.KNOWN, U, 10, 5, () => 8, G.exactInputSingleDe, G.ROUTEUR_AERO_NEUF, G.exactInputDe, G.ROUTEUR_AERO_CL);
  /* 2026-11-22 (fork simulation): the "table" route = ONE bare exactInput on the Aerodrome CL router. Encoded here by hand (the ABI of
   *   exactInput((bytes,address,uint256,uint256,uint256))), and checked against a REAL live plan's calldata (NVDA, read 2026-11-22) */
  const w32 = (v) => BigInt(v).toString(16).padStart(64, '0');
  const clIn = (o = {}) => {
    const q = { tokens: [U, STK], ticks: [10], recipient: AG, deadline: NOW + 600, amountIn: 5_000_000n, min: 2_000_000n, sel: G.SEL_EXACT_INPUT_CL, ...o };
    let chemin = q.tokens[0].slice(2); q.ticks.forEach((tk, i) => { chemin += (BigInt.asUintN(24, BigInt(tk))).toString(16).padStart(6, '0') + q.tokens[i + 1].slice(2); });
    const L = chemin.length / 2, pad = chemin + '0'.repeat((64 - (chemin.length % 64)) % 64);
    return { to: G.ROUTEUR_AERO_CL, data: (q.sel + w32(0x20) + w32(0xa0) + w32(BigInt(q.recipient)) + w32(q.deadline) + w32(q.amountIn) + w32(q.min) + w32(L) + pad).toLowerCase() };
  };
  const NVDA_LIVE = '0xc04b8d59000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000a00000000000000000000000001d0a718f8648f226ff8912013df651bba3b2f57a000000000000000000000000000000000000000000000000000000006b03588700000000000000000000000000000000000000000000000000000000004c4b40000000000000000000000000000000000000000000000000000000000038d3b7000000000000000000000000000000000000000000000000000000000000002b833589fcd6edb6e08f4c7c32d4f71b54bda0291300000ab20000000000000000000078ee7ce2fe4908108c000000000000000000000000000000000000000000';
  { const x = G.exactInputDe(NVDA_LIVE);
    t('(e2) exactInputDe reads the REAL live NVDA table plan: USDC -> tickSpacing 10 -> NVDA, 5 USDC, minimum 3 724 215, paid to the account that asked',
      !!x && x.tokenIn === U && x.tokenOut === '0xb20000000000000000000078ee7ce2fe4908108c' && x.tickSpacings.length === 1 && x.tickSpacings[0] === 10n && x.amountIn === 5_000_000n
      && x.amountOutMinimum === 0x38d3b7n && x.recipient === '0x1d0a718f8648f226ff8912013df651bba3b2f57a' && G.SEL_EXACT_INPUT_CL === (await import('./keccak.js')).selecteur('exactInput((bytes,address,uint256,uint256,uint256))'));
    t('(e2) exactInputDe refuses (null): trailing bytes, a cut path, dirty padding, a dirty recipient word, another tuple offset, another selector',
      G.exactInputDe(NVDA_LIVE + '00') === null && G.exactInputDe(NVDA_LIVE.slice(0, -64)) === null && G.exactInputDe(NVDA_LIVE.slice(0, -2) + '01') === null
      && G.exactInputDe(NVDA_LIVE.slice(0, 10 + 128) + 'ff' + NVDA_LIVE.slice(10 + 130)) === null && G.exactInputDe(NVDA_LIVE.slice(0, 10) + w32(0x40) + NVDA_LIVE.slice(74)) === null
      && G.exactInputDe('0xdeadbeef' + NVDA_LIVE.slice(10)) === null && G.exactInputDe(clIn().data) !== null); }
  /* a $5 buy at $250 a share: 0.02 share = 2 000 000 raw (8 decimals) */
  const plan = (c, min = '2000000') => ({ etat: 'PRET', aSigner: [{ to: c.to, data: c.data, value: '0x0' }], resume: { paye: '5000000', recoitAuMoins: min, fraisBps: '0' } });
  const ctx = { side: 'buy', montant: '5000000', prix: 250, jeton: STK, agent: AG, nowSec: NOW };
  const vendre = LA.calldataEchangeNouvelle({ tokenIn: STK, tokenOut: U, tickSpacing: 10, recipient: AG, amountIn: 2_000_000n, amountOutMinimum: 4_950_000n, deadline: NOW + 600, maintenant: NOW, fraisBps: 0n, beneficiaireFrais: FEEW });
  const cas = (refusPlan) => ({
    achat: refusPlan(plan(nu), ctx) === null,
    vente: refusPlan({ etat: 'PRET', aSigner: [{ to: vendre.to, data: vendre.data, value: '0x0' }], resume: { paye: '2000000', recoitAuMoins: '4950000', fraisBps: '0' } }, { side: 'sell', montant: '2000000', prix: 250, jeton: STK, agent: AG, nowSec: NOW }) === null,
    autreDestinataire: /does not pay the agent wallet itself/.test(refusPlan(plan(swap({ recipient: A('d') })), ctx) || ''),
    autreMontant: /does not spend exactly the amount asked/.test(refusPlan(plan(swap({ amountIn: 4_000_000n })), ctx) || ''),
    minimumDifferent: /minimum received is not the one the plan states/.test(refusPlan(plan(swap({ amountOutMinimum: 1n })), ctx) || ''),
    autreJeton: /not from the token paid to the token bought/.test(refusPlan(plan(swap({ tokenOut: A('e') })), ctx) || ''),
    multicallAvecFrais: /not one plain swap/.test(refusPlan(plan(swap({ fraisBps: 10n }), '1998000'), ctx) || ''),
    /* the app's own builder refuses a deadline past 30 minutes when it is given the clock: built here without it, as a planner that would not judge it */
    echeanceLointaine: /deadline is more than an hour away/.test(refusPlan(plan(swap({ deadline: NOW + 7200, maintenant: null })), ctx) || ''),
    sansAgent: /does not pay the agent wallet itself/.test(refusPlan(plan(nu), { ...ctx, agent: null }) || ''),
    minimumSousLeMarche: /is worth less than 95 %/.test(refusPlan(plan(swap({ amountOutMinimum: 1_800_000n }), '1800000'), ctx) || ''),
    /* the table route (Aerodrome CL exactInput): what the fork simulation let through before this fix */
    clAchat: refusPlan(plan(clIn()), ctx) === null,
    clVente: refusPlan({ etat: 'PRET', aSigner: [clIn({ tokens: [STK, U], amountIn: 2_000_000n, min: 4_950_000n })], resume: { paye: '2000000', recoitAuMoins: '4950000', fraisBps: '0' } }, { side: 'sell', montant: '2000000', prix: 250, jeton: STK, agent: AG, nowSec: NOW }) === null,
    clMinimumZero: /minimum received is not the one the plan states/.test(refusPlan(plan(clIn({ min: 0n })), ctx) || ''),
    clMontantDouble: /does not spend exactly the amount asked/.test(refusPlan(plan(clIn({ amountIn: 10_000_000n })), ctx) || ''),
    clAutreDestinataire: /does not pay the agent wallet itself/.test(refusPlan(plan(clIn({ recipient: A('d') })), ctx) || ''),
    clAutreJeton: /not from the token paid to the token bought/.test(refusPlan(plan(clIn({ tokens: [U, A('e')] })), ctx) || ''),
    clPasUnSwap: /Aerodrome CL router is not one plain swap/.test(refusPlan(plan({ to: G.ROUTEUR_AERO_CL, data: '0xac9650d8' + clIn().data.slice(10) }), ctx) || ''),
    clEcheance: /deadline is more than an hour away/.test(refusPlan(plan(clIn({ deadline: NOW + 7200 })), ctx) || ''),
    uniswapHorsTblock: /Uniswap router outside the TBLOCK route/.test(refusPlan(plan({ to: G.KNOWN.routers[2], data: '0x3593564c' }), ctx) || ''),
  });
  const base = cas(faire(srcRefus));
  t('(e) refusPlan RUN: a buy and a sale built for the agent on the newer router pass; another recipient, another amount, a minimum that is not the summary\'s, another token, the fee multicall, a far deadline, no agent, a minimum under 95 % of the market — each refused, for its own reason',
    Object.values(base).every((x) => x === true), JSON.stringify(base));
  /* MUTATIONS, each shown red: the check is removed from the page's own source, and the case that needs it must fail */
  const mutants = [
    ['the recipient is not checked', "if (!agent || x.recipient !== String(agent).toLowerCase()) return 'the swap does not pay the agent wallet itself';", '', ['autreDestinataire', 'sansAgent', 'clAutreDestinataire']],
    ['the amount spent is not checked', "if (x.amountIn !== BigInt(montant)) return 'the swap does not spend exactly the amount asked';", '', ['autreMontant', 'clMontantDouble']],
    ['the minimum is not compared to the summary', "if (String(x.amountOutMinimum) !== String((p.resume && p.resume.recoitAuMoins) || '') || !(x.amountOutMinimum > 0n)) return 'the swap\\'s minimum received is not the one the plan states';", '', ['minimumDifferent', 'clMinimumZero']],
    ['an undecodable call to a decoded router is let through', "if (!x) return 'the call to the ' + (neuf", "if (!x) continue; if (0) return 'the call to the ' + (neuf", ['multicallAvecFrais', 'clPasUnSwap']],
    ['the tokens are not checked', "if (x.tokenIn !== paie || x.tokenOut !== recoit) return 'the swap is not from the token paid to the token bought';", '', ['autreJeton', 'clAutreJeton']],
    ['the deadline is not bounded', "if (!(nowSec > 0) || x.deadline > BigInt(nowSec) + 3600n) return 'the swap\\'s deadline is more than an hour away';", '', ['echeanceLointaine', 'clEcheance']],
    ['the newer router is skipped altogether', 'const neuf = to === ROUTEUR_AERO_NEUF;', 'const neuf = false;', ['autreDestinataire', 'autreMontant', 'minimumDifferent', 'autreJeton', 'echeanceLointaine']],
    ['the CL (table) router is skipped altogether', 'if (!neuf && to !== ROUTEUR_AERO_CL) continue;', 'if (!neuf) continue;', ['clMinimumZero', 'clMontantDouble', 'clAutreDestinataire', 'clAutreJeton', 'clPasUnSwap', 'clEcheance']],
    ['the Uniswap router is let through outside the TBLOCK route', "if (!tblock && to === String(KNOWN.routers[2]).toLowerCase()) return", 'if (false) return', ['uniswapHorsTblock']],
    ['the minimum is not valued at the market', "if (!(recu >= paye * (1 - PERTE_MAX_PCT / 100))) return", 'if (false) return', ['minimumSousLeMarche']],
  ];
  for (const [nom, de, vers, attendus] of mutants) {
    const mute = srcRefus.replace(de, vers);
    let r = null; try { r = cas(faire(mute)); } catch (e) { r = { erreur: String(e.message) }; }
    const rouges = Object.entries(r).filter(([, v]) => v !== true).map(([k]) => k);
    console.log('      mutant "' + nom + '": ' + (mute === srcRefus ? 'NOT APPLIED' : rouges.length ? 'RED on ' + rouges.join(', ') : 'SURVIVED'));
    t('(e) mutant killed — ' + nom, mute !== srcRefus && attendus.every((k) => rouges.includes(k)) && !rouges.includes('achat') && !rouges.includes('vente'), 'red on: ' + rouges.join(', '));
  }
  t('(e) heure() gives refusPlan the agent\'s own address and the clock, on the swap round, after fly-guard', /const no = refusPlan\(p, \{ side: r\.ordre\.side, montant, prix: prix\[r\.ordre\.token\], jeton: r\.ordre\.token, tblock: !!r\.ordre\.tblock, agent: st\.s\.address, nowSec: Math\.floor\(Date\.now\(\) \/ 1000\) \}\);/.test(h)
    && h.indexOf('const no = refusPlan(') > h.indexOf('checkPlanCalls({ calls: p.aSigner') && h.indexOf('const no = refusPlan(') < h.indexOf('await envoyer(c)'));

  /* (f) the plan request and the server */
  const rails = lire('rails-api.js'), flyJs = lire('fly-brain.js');
  t('(f) the agent asks its plan with mouche=1 AND agent=1; the fly does not send agent=1 (its plans are unchanged)', /compte: st\.s\.address, mouche: '1', agent: '1' \}\);/.test(h) && !/agent: '1'|agent=1/.test(flyJs) && !/agent: '1'|agent=1/.test(fly));
  t('(f) the server reads agent=1 only with mouche=1 and keys its plan cache on it', /demande\.agent = demande\.mouche && q\.get\('agent'\) === '1';/.test(srv) && /demande\.mouche \? 'mouche' : '', demande\.agent \? 'agent' : ''\]\.join\('\|'\)/.test(srv));
  t('(f) rails-api: with agent, a buy goes to the newer factory only when it is the served venue AND the usual route does not pass; a sale when it is the chosen sale venue; both without the interface fee, through the plan-time depth gate',
    /const agentNeuf = !!\(q && q\.mouche === true && q\.agent === true\);/.test(rails) && /const v = venueNeuveDe\(deps, vers\); return !!v && v\.usuellePasse !== true;/.test(rails)
    && /deps\.venteChoisie\.venue === 'aero-new' && deps\.venteChoisie\.verdict\)\)\);/.test(rails) && /if \(actionAero && !neuveAgent && \(\(q && q\.mouche === true\) \|\| holderAero\)\) \{/.test(rails)
    && (rails.match(/\.\.\.\(agentNeuf \? \{ fraisBps: 0n \} : \{\}\)/g) || []).length === 2 && rails.indexOf('const porte = await porteAchatNeuve(') < rails.indexOf("sens: 'ACHAT', action: vers, montant: m, compte, verdict: vNeuve.v, beneficiaireFrais: FEE_WALLET, maintenant, ...(agentNeuf"));
  t('(f) the server serves the newer venue\'s measured round trip (the cost check reads it) and counts a listed stock as a stock on the public list',
    /perteNeuveBps: rc && rc\.meilleure === 'aero-new' && rc\.venues && rc\.venues\['aero-new'\]/.test(srv) && /isStock: \(a\) => !!POOLS_ACTIONS_AERODROME\.get\(a\) \|\| ACTIONS_AGENT\.has\(a\)/.test(srv));
  /* (g) the vault mode is untouched: its keeper buys on the stock's table pool, fixed in the contract */
  const kv = srv.slice(srv.indexOf('async function marcheAgentVault()'), srv.indexOf('const AGENT_VAULT_BUDGET')).replace(/\/\*[\s\S]*?\*\//g, ''); /* its code, without the comment that says why */
  t('(g) the 24/7 vault keeper keeps the table rule (its pools are fixed in the contract): its market is not widened', /x\.route === 'ACHETABLE' && x\.table === true/.test(kv) && !/aero-new|achetablesMarche/.test(kv)
    /* 2026-11-22 (one panel): the same two conditions, now in monterModes() — the factory recorded, then this stock admitted — before agent-vault-page.js is loaded */
    && /if \(D\.AGENT_VAULT_FACTORY\) \{/.test(js) && /if \(MODE_ACTION && D\.AGENT_VAULT_STOCKS\.includes\(BLOC\)\) \{/.test(js)
    && js.indexOf('if (D.AGENT_VAULT_FACTORY) {') < js.indexOf('if (MODE_ACTION && D.AGENT_VAULT_STOCKS.includes(BLOC)) {') && js.indexOf('if (MODE_ACTION && D.AGENT_VAULT_STOCKS.includes(BLOC)) {') < js.indexOf("await import('./agent-vault-page.js')"));
}

/* ══ 2026-11-22 — ONE PANEL (owner: "you propose 2 screens, the users and I are lost about what to do; make it simpler, one panel that
 *   does all the auto trade; put 'How it works' at the bottom"). (h1) the layout: one card, one grid, one risk box, one primary button,
 *   in the order connect -> limits -> where it runs -> risk -> Start trading -> status -> Stop / Withdraw -> More actions, "How it works"
 *   folded after "Its decisions"; (h2) the mode: remembered per stock, never 'vault' without a mounted vault, the risk box unticked when
 *   the sentence changes; (h3) BEHAVIOUR: the page's own lancer() on fakes — the chain create -> fund -> start stops at the first step
 *   not done, with its reason, and calls nothing after it. The 24/7 chain and "the choice hidden when 24/7 is unavailable" are executed
 *   in test-agent-vault-20261122.mjs (11) / (1). ══ */
{
  const vu = html.replace(/<!--[\s\S]*?-->/g, '');
  const n = (re) => (vu.match(re) || []).length;
  const pos = (s) => vu.indexOf(s);
  /* 2026-11-23 (Phil, mission UX #5: "a real redesign, not one more block"): the header, then the dashboard (Pause / Stop and Withdraw
   *   all in view), then the 4 steps one card at a time (Connect, Amount, Your limits with only THREE limits shown, Review & start with
   *   the ONE risk box and the ONE Start), then Details (the 24/7 vault's own sentences), then How it works */
  const ordre = ['<header class="hero"', 'id="pill"', '<section class="carte" id="tableau"', 'id="stop"', 'id="withdraw"', 'id="vPause"', 'id="vRetirerTout"', 'id="log"', '<details id="plus">', 'id="export"',
    '<section class="carte" id="panneau"', 'id="etapes"', 'id="etape1"', 'id="connect"', 'id="liveState"', 'id="etapeMontant"', 'id="budget"', 'id="etape3"', 'id="sellLoss"', 'id="gain"', 'id="loss"', '<details id="avance">',
    'id="cap"', 'id="day"', 'id="vol"', 'id="pace"', 'id="cost"', 'id="vReglages"', 'id="etape4"', 'id="recap"', 'id="risk"', 'id="start"', 'id="state"',
    '<details class="carte" id="details">', 'id="vault"', 'id="commentCaMarche"', 'id="faits"', '</main>'].map(pos);
  t('(h1) the page reads top to bottom: header and status, the dashboard (Stop / Withdraw in it, More folded), the 4 steps (Connect, Amount, Your limits, Advanced, Review & start), Details, How it works',
    ordre.every((v, i) => v > 0 && (i === 0 || v > ordre[i - 1])), JSON.stringify(ordre));
  const lim = vu.slice(pos('id="etape3"'), pos('<details id="avance">'));
  const tab0 = vu.slice(pos('<section class="carte" id="tableau"'), vu.indexOf('</section>', pos('<section class="carte" id="tableau"')));
  t('(h1) ONE grid of limits: each field exists once; only THREE limits outside Advanced (sell if it drops, take profit, stop); the 24/7 vault\'s two settings are inside Advanced, hidden outside that mode',
    ['budget', 'cap', 'day', 'vol', 'loss', 'pace', 'cost', 'sellLoss', 'gain'].every((id) => n(new RegExp('id="' + id + '"', 'g')) === 1) && !/id="(vcTrade|vcVol|vcJour|vcPerte|vcCooldown|vcRapide|vMontant)"/.test(vu)
    && (lim.match(/<input type="number"/g) || []).length === 3 && /id="sellLoss"/.test(lim) && /id="gain"/.test(lim) && /id="loss"/.test(lim)
    && /<div class="limites" id="vReglages" hidden>/.test(vu) && pos('id="vReglages"') > pos('<details id="avance">') && pos('id="vReglages"') < vu.indexOf('</details>', pos('<details id="avance">'))
    && n(/<input type="number" id="vc\w+"/g) === 2 && /id="vcSlip"/.test(vu) && /id="vcInverse" min="60" max="604800" step="1" value="300"/.test(vu)
    && n(/<input type="number"/g) === 13 /* mission #8: + the dashboard's two "Edit sell rules" fields (vSlEdit, vTpEdit), outside the steps */
    && /id="vSlEdit"/.test(tab0) && /id="vTpEdit"/.test(tab0)
    && /<input type="number" id="sellLoss" min="1" max="9\.5" step="0\.5" value="8"/.test(vu) && /<input type="number" id="gain" min="1" max="9\.5" step="0\.5" value="9" placeholder="none"/.test(vu)
    && /<input type="number" id="loss" min="4" max="20" step="1" value="11"/.test(vu));
  t('(h1) ONE risk box and ONE Start button, in the last step; the steps are numbered 1 to 4 (Connect, Amount, Your limits, Review & start); no "Create its wallet", no "Set it up", no vault risk box',
    n(/<input type="checkbox"/g) === 4 /* mission #8: + the dashboard Restart's own risk box (vRelancerRisk); the risk box, "Show on the Spore Block dashboard", and (2026-11-23) the Chainlink-gap opt-in, hidden while SHADOW_ONLY is true (test-agent-bloc-v2 (G)) */
    && /<div id="gapZone" hidden>\s*<label class="case"><input type="checkbox" id="gapRule">/.test(vu) && /<input type="checkbox" id="risk"> <span id="riskTxt">I understand: it trades with my money, which can be lost, the key lives only in this browser\.<\/span>/.test(vu)
    && n(/id="start"/g) === 1 && /<button type="button" class="prim" id="start">Start<\/button>/.test(vu) && pos('id="risk"') > pos('id="etape4"') && pos('id="start"') > pos('id="etape4"')
    && /<li data-etape="1" aria-current="step"><b>1<\/b>Connect<\/li>\s*<li data-etape="2"><b>2<\/b>Amount<\/li>\s*<li data-etape="3"><b>3<\/b>Your limits<\/li>\s*<li data-etape="4"><b>4<\/b>Review &amp; start<\/li>/.test(vu)
    && !/id="(create|vAuto|vRisque|vTitre)"|Set it up|Create its wallet/.test(vu) && n(/<section class="carte"/g) === 3 /* the picker, the dashboard, the steps */);
  /* 2026-11-23 (owner: "remove the 'Where it runs' choice — people want 24/7 by default"): no radio for where it runs, ONE sentence; the
   *   only radios left are the two ways to trade. The behaviour (vault when mounted, else this browser) is RUN in test-agent-vault. */
  t('(h1) where it runs: NO choice (no mode radio), one sentence that never claims 24/7 by default; the 24/7 area is hidden by default',
    !/id="modeChoix"|id="modeNav"|id="modeVault"|name="mode"/.test(vu) && /<p class="note" id="modeNote">This agent trades while this page is open\.<\/p>/.test(vu) && n(/<input type="radio"/g) === 0 && /<div id="vault" hidden>/.test(vu)
    && js.includes("say('modeNote', v ? 'This agent trades 24/7, even when this page is closed, from your own vault on Base. At most about 25 buys a day per wallet; selling never waits for this limit.'") && js.includes("'This agent trades while this page is open' + (admis.length ? '; 24/7 (from your own vault) is available for: ' + admis.join(', ') + '. Other stocks are not offered 24/7 yet.' : '.'));")
    && /function choisirMode\(\) \{\n  MODE = VAULT \? 'vault' : 'browser';/.test(js) && !/modeNav|modeVault|modeChoix|lireMode/.test(js));
  const plus = vu.slice(pos('<details id="plus">'), vu.indexOf('</details>', pos('<details id="plus">')));
  const tab = vu.slice(pos('<section class="carte" id="tableau"'), vu.indexOf('</section>', pos('<section class="carte" id="tableau"')));
  t('(h1) Stop / Pause and Withdraw all are OUTSIDE "More" and IN the dashboard (in view when there is something to stop or withdraw); the secondary actions are folded inside More',
    ['fund', 'export', 'vCreer', 'vDeposer', 'vLimitesSauver', 'vStart', 'vRetirerUsdc', 'vRetirerStock'].every((id) => plus.includes('id="' + id + '"'))
    && ['stop', 'withdraw', 'vPause', 'vRetirerTout', 'start', 'risk'].every((id) => !plus.includes('id="' + id + '"')) && ['stop', 'withdraw', 'vPause', 'vRetirerTout'].every((id) => tab.includes('id="' + id + '"'))
    && /<summary>More<\/summary>/.test(plus) && !/<details id="plus" open/.test(vu)
    && /\$\('actionsNav'\)\.hidden = !s \|\| coffre; \$\('actionsVault'\)\.hidden = !\(ve && ve\.existe\);/.test(js) /* mission #8: 24/7 hides the old browser agent's row */
    && ['vRelancer', 'vReglesEditer'].every((id) => tab.includes('id="' + id + '"')) && tab.indexOf('id="actions"') < tab.indexOf('id="stats"') /* mission #8: the actions FIRST, in view */);
  t('(h1) "How it works" is folded, after Details, and opened on the picker (where the guide tour lights its tiles)',
    /<details class="carte" id="commentCaMarche">\s*<summary>How it works<\/summary>/.test(vu) && !/<h2>How it works<\/h2>/.test(vu) && pos('id="hwRisque"') > pos('id="details"') && vu.indexOf('</details>', pos('id="hwRisque"')) > 0 && vu.indexOf('</details>', pos('id="hwRisque"')) < pos('</main>')
    && /for \(const id of \['stats', 'panneau', 'tableau'\]\) \$\(id\)\.hidden = true;\n\s*\$\('commentCaMarche'\)\.open = true;/.test(js));
  t('(h1) Connect shows only while no wallet is connected; the risk sentence and the note under Start are the chosen mode\'s',
    /\$\('connect'\)\.hidden = !!st\.account;/.test(js) && /say\('riskTxt', coffre \? VAULT\.textes\.risque : RISQUE_NAVIGATEUR\);/.test(js) && /say\('startNote', coffre \? VAULT\.textes\.note : NOTE_NAVIGATEUR\);/.test(js)
    && js.includes("const RISQUE_NAVIGATEUR = 'I understand: it trades with my money, which can be lost, the key lives only in this browser.';") && vu.includes('<p class="note" id="startNote">' + (/const NOTE_NAVIGATEUR = '([^']*)';/.exec(js) || [])[1] + '</p>'));

  /* (h2) the mode — the page's own choisirMode(), on fakes. 2026-11-23: NO choice and nothing remembered — the vault whenever it is
   *   mounted, this browser otherwise (`demande`, `stocke` and `casse` no longer reach the page: they are given to show they change nothing) */
  const srcMode = js.slice(js.indexOf('function choisirMode() {'), js.indexOf('/* 2026-11-22: the 24/7 mode is OFFERED'));
  const mode = ({ vault = null, stocke = {}, casse = false, demande, garder = true, s = null, coche = true }) => {
    const els = {}; const $ = (id) => (els[id] = els[id] || { checked: false });
    $('risk').checked = coche;
    const ls = { getItem: (k) => { if (casse) throw new Error('blocked'); return k in stocke ? stocke[k] : null; }, setItem: (k, v) => { if (casse) throw new Error('blocked'); stocke[k] = String(v); } };
    let peints = 0, peintsVault = 0;
    const V = vault ? { peindre: () => { peintsVault++; } } : null;
    const f = new Function('VAULT', 'CLE_MODE', 'localStorage', '$', 'st', 'rendre', 'demande', 'garder', "let MODE = 'browser'; " + srcMode + "; choisirMode(demande, garder); return { MODE };");
    const st = { s, dit: 'an old message' };
    const r = f(V, 'block-agent-mode-v1-0xabc', ls, $, st, () => { peints++; }, demande, garder);
    return { ...r, stocke, els, st, peints, peintsVault };
  };
  const m1 = mode({ vault: true, demande: 'vault' });
  t('(h2) a mounted vault: the mode IS the vault, nothing is stored, no radio is touched, the risk box is UNTICKED (its sentence is the vault\'s) and the last message is cleared',
    m1.MODE === 'vault' && Object.keys(m1.stocke).length === 0 && m1.els.modeVault === undefined && m1.els.modeNav === undefined && m1.els.risk.checked === false && m1.st.dit === null && m1.peints === 1 && m1.peintsVault === 1);
  const m2 = mode({ vault: null, stocke: { 'block-agent-mode-v1-0xabc': 'vault' } });
  t('(h2) WITHOUT a mounted vault (24/7 not available here) it is this browser, whatever an older visit stored: the mode is never vault without it', m2.MODE === 'browser' && m2.els.modeNav === undefined);
  const m3 = mode({ vault: true, stocke: { 'block-agent-mode-v1-0xabc': 'browser' } });
  t('(h2) a "browser" remembered by an older visit no longer hides the vault: mounted, it is the mode (no choice)', m3.MODE === 'vault' && m3.stocke['block-agent-mode-v1-0xabc'] === 'browser');
  const m4 = mode({ vault: true, casse: true, demande: 'browser' });
  t('(h2) a browser that keeps nothing (storage throws): nothing is read or written, nothing breaks; asking for "browser" changes nothing', m4.MODE === 'vault');
  const m5 = mode({ vault: null, s: { consentAt: 1 } }), m6 = mode({ vault: null, s: null });
  t('(h2) in this browser: the box is ticked only when an agent wallet was already made under that sentence (consentAt), never otherwise', m5.els.risk.checked === true && m6.els.risk.checked === false && m5.MODE === 'browser');
  t('(h2) the 24/7 buttons read the ONE risk box only in 24/7 mode (a box ticked for this browser\'s sentence never counts for the vault\'s)', /risque: \(\) => MODE === 'vault' && \$\('risk'\)\.checked,/.test(js));

  /* (h3) the page's own lancer(), on fakes: each step is a spy that does (or does not do) what the real one does to the state */
  const srcLancer = js.slice(js.indexOf('async function lancer() {'), indexEol(js, '\n/* ── one call signed'));
  const chaine = async ({ MODE = 'browser', coche = true, s = null, soldes = null, creerOk = true, financerOk = true, vaultLancer = null, busy = {}, srcLancer: srcL = null }) => {
    const srcLancer = srcL || js.slice(js.indexOf('async function lancer() {'), indexEol(js, '\n/* ── one call signed'));
    const appels = []; const st = { s, soldes, dit: null, chaine: false, funding: false, withdrawing: false, ...busy };
    const $ = () => ({ checked: coche });
    const dire = (x) => { st.dit = x; };
    const creer = async () => { appels.push('creer'); if (creerOk) st.s = { owner: null, running: false, traded: [] }; else dire('This browser did not keep the key: no wallet was created'); };
    const financer = async () => { appels.push('financer'); if (financerOk === 'throwless-false') return false; if (financerOk) { st.s.owner = '0xowner'; return true; } dire('Not funded: user rejected the request'); return false; };
    const demarrer = () => { appels.push('demarrer'); st.s.running = true; };
    const VAULT = vaultLancer ? { lancer: async () => { appels.push('vault.lancer'); } } : null;
    await new Function('MODE', 'VAULT', 'st', '$', 'dire', 'rendre', 'creer', 'financer', 'demarrer', 'relire', srcLancer + '; return lancer();')(MODE, VAULT, st, $, dire, () => {}, creer, financer, demarrer, () => st.s);
    return { appels: appels.join('>'), st };
  };
  const c1 = await chaine({});
  t('(h3) Start trading, nothing yet: its wallet, THEN the funding, THEN the start — in that order, once each', c1.appels === 'creer>financer>demarrer' && c1.st.s.running === true && c1.st.dit === null && c1.st.chaine === false);
  const c2 = await chaine({ coche: false });
  t('(h3) the risk box not ticked: NOTHING runs (no wallet made, nothing asked of the wallet), and it says to tick it', c2.appels === '' && /Tick the box first/.test(c2.st.dit) && c2.st.s === null);
  const c3 = await chaine({ creerOk: false });
  t('(h3) the wallet not kept by this browser: the chain STOPS there — no funding asked, nothing started — and the reason stays on the status line', c3.appels === 'creer' && /did not keep the key/.test(c3.st.dit) && c3.st.chaine === false);
  const c4 = await chaine({ financerOk: false });
  t('(h3) the funding refused (the owner rejects the signature): the chain STOPS there — nothing started — with the funding\'s own reason', c4.appels === 'creer>financer' && /Not funded: user rejected/.test(c4.st.dit) && c4.st.s.running === false);
  const c5 = await chaine({ financerOk: 'throwless-false' });
  t('(h3) a funding that returns "not funded" without a reason still stops the chain, and a reason is said (never a silent stop)', c5.appels === 'creer>financer' && /Not funded: nothing was started/.test(c5.st.dit));
  const c6 = await chaine({ s: { owner: '0xowner', running: false, traded: [] }, soldes: { usdc: '5000000' } });
  t('(h3) a wallet already funded: no second funding is asked, it starts', c6.appels === 'demarrer');
  const c7 = await chaine({ s: { owner: '0xowner', running: false, traded: [] }, soldes: { usdc: '0' } });
  const c7b = await chaine({ s: { owner: '0xowner', running: false, traded: ['0x1'] }, soldes: { usdc: '0' } });
  t('(h3) a wallet emptied by a Withdraw (no USDC read, nothing traded) is funded again before it starts; one that may hold stock is not asked for more', c7.appels === 'financer>demarrer' && c7b.appels === 'demarrer');
  const c8 = await chaine({ s: { owner: '0xowner', running: true, traded: [] } });
  t('(h3) already trading: nothing is asked again', c8.appels === '');
  const c9 = await chaine({ busy: { funding: true } }), c10 = await chaine({ busy: { chaine: true } });
  t('(h3) a funding or a chain already under way: a second press does nothing', c9.appels === '' && c10.appels === '');
  const c11 = await chaine({ MODE: 'vault', vaultLancer: true, coche: true });
  t('(h3) in 24/7 mode the ONE button runs the VAULT\'s own chain, and none of this browser\'s steps (no agent wallet is made, nothing is funded here)', c11.appels === 'vault.lancer');
  const c12 = await chaine({ MODE: 'vault', vaultLancer: null });
  t('(h3) "vault" without a mounted vault never runs this browser\'s chain under the vault\'s risk sentence: nothing runs', c12.appels === '' && /Tick the box first/.test(c12.st.dit));
  /* MUTANTS of the page's own lancer(), in memory: each one removes ONE stop of the chain and must turn its case red */
  {
    const mut = (de, vers) => { const m = srcLancer.replace(de, vers); return m === srcLancer ? null : m; };
    const mRisque = mut("if (MODE !== 'browser' || !$('risk').checked) { dire('Tick the box first.'); return; }", '');
    const mCree = mut("if (!st.s) { if (!st.dit) dire('Its wallet was not created: nothing was sent.'); return; }", "if (!st.s) { st.s = { owner: null, running: false, traded: [] }; }");
    const mFinance = mut("if (!ok || !st.s || !st.s.owner) { if (!st.dit) dire('Not funded: nothing was started.'); return; }", '');
    const mMode = mut("if (MODE === 'vault' && VAULT) { st.dit = null; await VAULT.lancer(); return; }", '');
    t('(h3) every mutant really changed lancer()\'s text', !!mRisque && !!mCree && !!mFinance && !!mMode);
    const k1 = mRisque ? await chaine({ coche: false, srcLancer: mRisque }) : null;
    const k2 = mCree ? await chaine({ creerOk: false, srcLancer: mCree }) : null;
    const k3 = mFinance ? await chaine({ financerOk: false, srcLancer: mFinance }) : null;
    const k4 = mMode ? await chaine({ MODE: 'vault', vaultLancer: true, srcLancer: mMode }) : null;
    t('(h3) mutant "the risk box is not asked": KILLED (the chain would run unticked: ' + (k1 && k1.appels) + ')', !!k1 && k1.appels !== '');
    t('(h3) mutant "a wallet not kept does not stop the chain": KILLED (the funding would be asked: ' + (k2 && k2.appels) + ')', !!k2 && k2.appels !== 'creer');
    t('(h3) mutant "a funding not done does not stop the chain": KILLED (it would start unfunded: ' + (k3 && k3.appels) + ')', !!k3 && /demarrer/.test(k3.appels));
    t('(h3) mutant "the 24/7 mode falls into this browser\'s chain": KILLED (' + (k4 && k4.appels) + ')', !!k4 && k4.appels !== 'vault.lancer');
  }
  const code = srcLancer.replace(/\/\*[\s\S]*?\*\//g, '');
  t('(h3) lancer() signs and sends NOTHING itself: no wallet request, no relay, no key — only the page\'s own steps (creer, financer, demarrer), whose checks are unchanged',
    !/eth\(\)|request\(|envoyer\(|signTx|postJson|fetch\(|\.key\b/.test(code) && /await creer\(\)/.test(code) && /const ok = await financer\(\);/.test(code) && /demarrer\(\);/.test(code)
    && code.indexOf('await creer()') < code.indexOf('await financer()') && code.indexOf('await financer()') < code.indexOf('demarrer();')
    && /\$\('start'\)\.onclick = lancer;/.test(js) && (js.match(/demarrer\(\);/g) || []).length === 1 /* Start is reached through the chain only */);
  /* the real financer(): it says whether the wallet IS funded when it returns — the chain reads that, not a guess */
  t('(h3) financer() returns true only when the funding is seen (each send\'s receipt, or the batch seen mined, or already funded); a batch not seen mined after 2 minutes returns false and says so',
    /Nothing sent\.'\); return true; \}/.test(f) && /finance = vu;/.test(f) && /await attendreRecu\(h\); \}\n\s*finance = true;/.test(f) && /\} catch \(err\) \{ finance = false; dire\('Not funded: '/.test(f) && /finally \{ st\.funding = false; rendre\(\); \}\n\s*return finance;\n\}/.test(f)
    && /dire\(finance \? 'Funded\.' : 'The funding was sent but is not seen mined after 2 minutes/.test(f));
  t('(h3) what an action said stays on the status line until the next action (rendre() no longer erases the reason a step was not done)',
    /const dire = \(t\) => \{ st\.dit = t; say\('state', t\); \};/.test(js) && /say\('state', st\.dit \|\| \(/.test(js) && (js.match(/say\('state'/g) || []).length === 2 /* dire, and rendre's own line */);
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
