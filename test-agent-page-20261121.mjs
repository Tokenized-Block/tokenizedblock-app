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
t('(4) one decision per hour, kept across reloads (dernierTick saved before acting, or it stops)', /if \(st\.s\.dernierTick === tick\) return;/.test(h) && /st\.s\.dernierTick = tick; if \(!sauverOuArreter\('the hour'\)\) return;/.test(h));
/* (5) */
const w = js.slice(js.indexOf('async function retirer()'), js.indexOf('function montrerCle()'));
t('(5) Withdraw sends only to the owner (every transfer and the ETH sweep)', /to = st\.s\.owner;/.test(w) && (w.match(/word\(to\)/g) || []).length === 2 && /envoyer\(\{ to, data: '0x' \}, \{ sweep: true \}\)/.test(w) && !/word\(st\.account\)/.test(w));
const f = js.slice(js.indexOf('async function financer()'), js.indexOf('/* ── one call signed'));
t('(5) the owner is set only after the user\'s funding went out (the payer)', /relire\(\); st\.s\.owner = st\.account; sauver\(\);/.test(f) && f.lastIndexOf('st.s.owner = st.account') > f.indexOf('eth_sendTransaction'));
/* (6) */
t('(6) the decision is agent-bloc.js ordreAgent, fed with the SAVED limits and the recorded costs', /import \{ ordreAgent \} from '\.\/agent-bloc\.js';/.test(js) && /ordreAgent\(\{ tick, lignes, bloc: BLOC, stocks, tenues, couts: st\.s\.couts,[\s\S]{0,200}?caps: limites\(\)/.test(js));
t('(6) its tradable stocks are the measured pool table (the relay\'s own perimeter)', /POOLS_ACTIONS_AERODROME\.keys\(\)/.test(js));
/* ── the security review of 2026-11-22, one assertion per finding ── */
t('[H1] never the pools the app refuses (ALLER_RETOUR_REFUSES), and only what the Market can buy now (ACHETABLE on its table pool)',
  /st\.stocks = new Set\(st\.tous\.filter\(\(a\) => !refuses\.has\(a\)\)\)/.test(js) && /x\.route === 'ACHETABLE' && x\.table === true/.test(js) && /const stocks = new Set\(\[\.\.\.st\.stocks\]\.filter\(\(a\) => achetables\.has\(a\)\)\)/.test(js));
t('[M1] the limits that run are saved at Start and on change, restored on reload', /st\.s\.caps = limitesChamps\(\); st\.s\.running = true;/.test(js) && /const limites = \(\) => \(st\.s && st\.s\.caps \? st\.s\.caps : limitesChamps\(\)\);/.test(js) && /addEventListener\('change', limitesChangees\)/.test(js) && /\$\('cap'\)\.value = String\(st\.s\.caps\.parTrade\)/.test(js));
t('[M2] fail closed: a slot not saved sends nothing; a Stop kept in memory wins over storage', /if \(!sauverOuArreter\('the trade slot'\)\) return;/.test(js) && /if \(st\.s && st\.stopMemoire\) st\.s\.running = false;/.test(js) && /\|\| st\.stopMemoire\) \{ note\('stopped before sending/.test(js));
t('[M3] the cost is the USDC paid, recorded when the buy is mined, cleared on a sell', /st\.s\.couts\[r\.ordre\.token\] = \(Number\(st\.s\.couts\[r\.ordre\.token\]\) \|\| 0\) \+ r\.ordre\.usdc; else delete st\.s\.couts\[r\.ordre\.token\];/.test(js));
t('[M4] the token is listed before the swap; withdraw walks traded + every table stock, each on its own', js.indexOf('st.s.traded.push(r.ordre.token)') < js.indexOf('const e = await envoyer(c)') && /\[\.\.\.new Set\(\[\.\.\.st\.s\.traded, \.\.\.st\.tous\]\)\]/.test(js) && /try \{ a = await compte\(tok\); \} catch \(_\) \{ unread\.push/.test(js));
t('[M5] a held stock without a price: no loss verdict, no base from a partial value', /if \(sansPrix\) valeur = NaN;/.test(js) && /Number\.isFinite\(valeur\)\) \{ st\.s\.baseUsd = valeur;/.test(js));
t('[M6][L4] its own plan checks: no transfer, no fee wallet, minimum received >= 95 % at market price, price within 1 %', /function refusPlan\(p, \{ side, montant, prix \}\)/.test(js) && /startsWith\('0xa9059cbb'\)/.test(js) && /PERTE_MAX_PCT = 5/.test(js) && /ecart > 100/.test(js) && /const no = refusPlan\(/.test(js));
t('[L1] withdraw waits for the trade in flight or does not start, and runs under the blocking lock', /if \(st\.busy\) \{ note\('a trade is still in flight after 3 minutes: withdraw not started/.test(js) && /\}, true\);/.test(js));
t('[L2] fund asks the consent box and waits for each receipt on the non-batched path', /async function financer\(\) \{[\s\S]{0,200}if \(!\$\('risk'\)\.checked\)/.test(js) && /note\('sent ', \{ tx: h \}\); await attendreRecu\(h\);/.test(js));
t('[L3] a sell counts in the trades-per-day limit and in the 24 h volume', /\[L3\] sells count too/.test(js));
t('[L6] another tab\'s Stop / Start shows here', /window\.addEventListener\('storage'/.test(js));
/* (7) */
t('(7) nothing is written as HTML (no innerHTML / insertAdjacentHTML)', !/innerHTML|insertAdjacentHTML|outerHTML/.test(js));
/* (8) */
t('(8) agent.html, agent-page.js and agent-bloc.js are served', ["'agent.html'", "'agent-page.js'", "'agent-bloc.js'"].every((x) => srv.includes(x)));
t('(8) the panel\'s Autonomy button opens agent.html?block=<this block> in its own tab', /id="bcAutonomie"/.test(app) && /window\.open\('\/agent\.html\?block=' \+ a, '_blank', 'noopener'\)/.test(app));

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
