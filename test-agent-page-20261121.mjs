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

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
