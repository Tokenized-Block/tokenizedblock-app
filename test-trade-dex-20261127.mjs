/* test-trade-dex-20261127.mjs (Phil t1051u: "un petit dex comme sur hyperliquid dans Trade du panel"): the mini market above the Trade form.
 *   PROVES (static + executed pure parts): it is read-only (no wallet call, no plan, no swap builder inside it), its data sources (the Market
 *   index row, GeckoTerminal's public API), the honest empty states, the calm brain line (executed), the stay-on-Trade hold yields to a tab
 *   click, the ticket's submit handler is not touched (its bytes are pinned by test-si-retired). DOES NOT PROVE the render (box E2E + shots)
 *   nor the calldata (the dynamic old-vs-new proof, swap-run.mjs: every byte sent to the wallet identical). */
import { readFileSync } from 'node:fs';
const H = readFileSync(new URL('./app.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let ok = 0, ko = 0; const t = (n, c, x) => { if (c) { ok++; console.log('  ok  ' + n); } else { ko++; console.log('KO  ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 200) : '')); } };
const i0 = H.indexOf('/* ══ THE TRADE VIEW\'S MINI MARKET'), i1 = H.indexOf('function bcPeindreTicket(a, sym, mk, snap) {');
const bloc = i0 > 0 && i1 > i0 ? H.slice(i0, i1) : '', code = bloc.replace(/\/\*[\s\S]*?\*\//g, ''); /* code = without its comments (they name the swap path to say it is NOT here) */
t('the mini market block exists, before the ticket painter', bloc.length > 2000);
t('markup: price / 24 h / liquidity / chart / empty state / source', ['id="bcDex"', 'id="bcDexPrix"', 'id="bcDexVar"', 'id="bcDexLiq"', 'id="bcDexToile"', 'id="bcDexVide"', 'id="bcDexSrc"', 'id="bcTicketEst"', 'id="bcTicketSuivi"'].every((s) => H.includes(s)));
t('markup: the mini market sits above the form', H.indexOf('id="bcDex"') < H.indexOf('id="bcTicket"') && H.indexOf('id="bcDex"') > H.indexOf('id="bc-trade"'));
for (const bad of ['eth_sendTransaction', 'wallet_sendCalls', 'bcSigner', 'bcProposerSwap(', 'bcExecuterTexte(', '/api/rails/plan', 'envoyerDepuisWallet', 'ethereum.request', 'privateKey'])
  t('read-only: no ' + bad + ' inside the mini market code', !code.includes(bad));
/* 2026-12-04: since 2026-11-30 the page reads ONE route of this server (/api/dex-graph, one cache for every visitor: GeckoTerminal's per-IP
 *   429 carries no CORS header); the server's dex-graph.js reads GeckoTerminal's public API (pools of the token, then its candles in USD) */
const DG = readFileSync(new URL('./dex-graph.js', import.meta.url), 'utf8'), SRVD = readFileSync(new URL('./serveur-web.js', import.meta.url), 'utf8');
t('data: the page reads only /api/dex-graph; the server reads GeckoTerminal\'s public API only (pools of the token, then its candles)',
  (bloc.match(/fetch\(/g) || []).length === 1 && /fetch\('\/api\/dex-graph\?token=' \+ encodeURIComponent\(k\)/.test(bloc) && !/geckoterminal/.test(code)
  && /const BASE = 'https:\/\/api\.geckoterminal\.com\/api\/v2\/networks\/base\/';/.test(DG) && /BASE \+ 'tokens\/' \+ token \+ '\/pools/.test(DG) && /\/ohlcv\//.test(DG) && /&token=' \+ token/.test(DG)
  && (DG.match(/https?:\/\//g) || []).length === 1 && /if \(chemin === '\/api\/dex-graph'\) \{/.test(SRVD) && /grapheDex\.lire\(q\.get\('token'\), q\.get\('tf'\)\)/.test(SRVD));
t('data: header numbers are the Market index row (prixUsd, change24h) and the header liquidity text', /mk\.prixUsd/.test(bloc) && /mk\.change24h/.test(bloc) && /\$\('#bcLiq'\)/.test(H.slice(H.indexOf('function bcPeindreDex('), H.indexOf('function bcDexEstimer('))));
t('honest empty states: none / one window / unreadable / reading', ['No price history yet', 'with trades so far', 'The chart could not be read right now', 'Reading the chart…'].every((s) => bloc.includes(s)));
t('no drawn data: candles only from the API list (finite, high/low > 0)', /x\.every\(\(y\) => Number\.isFinite\(y\)\) && x\[2\] > 0 && x\[3\] > 0/.test(bloc) && !/Math\.random/.test(bloc));
t('estimate says "at the last price" and the fee line names no address', /at the last price/.test(bloc) && /Fees are inside the swap/.test(bloc) && !/0x[0-9a-f]{4,}/i.test(bloc.replace(/\/\^0x\[0-9a-fA-F\]\{40\}[^/]*\//g, '')));
t('never the a6cf wallet', !/a6cf/i.test(bloc));
// the calm brain line, executed
const bcRaison = (p) => ({ x: 'its market must be read and the block awake first' }[p] || String(p || 'not now'));
const src = bloc.slice(bloc.indexOf('function bcBrainCalme('), bloc.indexOf('/* the swap\'s progress'));
const bcBrainCalme = new Function('bcRaison', src + '; return bcBrainCalme;')(bcRaison);
t('brain: accepts -> nothing shown', bcBrainCalme({ ok: true }, true, false, false) === '');
t('brain: a stock -> nothing shown (no gate)', bcBrainCalme({ ok: false, pourquoi: 'x' }, true, true, false) === '');
t('brain: not beaten / waiting -> calm "Getting ready"', /^Getting ready/.test(bcBrainCalme({ ok: false }, false, false, false)) && /^Getting ready/.test(bcBrainCalme({ ok: true }, true, false, true)));
t('brain: refused -> calm words, no "refuses", no "Brain:"', bcBrainCalme({ ok: false, pourquoi: 'x' }, true, false, false) === 'Not open for trading yet: its market must be read and the block awake first.', bcBrainCalme({ ok: false, pourquoi: 'x' }, true, false, false));
const lt = H.split('\n').find((l) => l.includes("const tb = $('#bcTicketBrain');")) || '';
t('brain line is never painted red (no wKo), hidden when empty', !/wKo/.test(lt) && /tb\.hidden = !tVue/.test(lt) && /bcCalme/.test(lt));
t('ticket: green Buy / red Sell from the side (CSS), button says Buy / Sell', /#bcTicket\[data-cote="buy"\] #bcTicketGo/.test(H) && /#bcTicket\[data-cote="sell"\] #bcTicketGo/.test(H) && H.includes("$('#bcTicketGo').textContent = achat ? 'Buy ' + nomB : 'Sell ' + nomB;"));
t('ticket: Sell offers 25 / 50 / 75 / 100 % of a READ balance', H.includes('for (const p of [25n, 50n, 75n, 100n]) puce'));
t('stay on Trade: bcVue holds Chat only while the ticket swap runs and the Trade view is on', /if \(nom === 'chat' && bcSuiviRetient\(\)\) \{ bcSuiviPeindre\(\); return; \}/.test(H) && /classList\.contains\('on'\)\) return false;/.test(bloc));
t('stay on Trade: a tab click clears the hold first (capture listener)', /\.bcOnglets'\)\.addEventListener\('click', \(e\) => \{ if \(e\.target\.closest\('\[data-bc\]'\)\) bcSuivi\.depuis = 0; \}, true\);/.test(H));
t('progress mirror: its buttons click the card\'s own buttons (no second action path)', /p\.addEventListener\('click', \(\) => \{ if \(!b\.disabled\) b\.click\(\); \}\);/.test(bloc));
t('progress mirror: starts only after the handler\'s checks passed (microtask, no wKo, a wallet)', /addEventListener\('submit', \(\) => queueMicrotask\(\(\) => \{/.test(H) && /if \(note && \/\\bwKo\\b\/\.test\(note\.className\)\) return;/.test(H));
t('the listeners sit outside the ticket listener block the ticket tests run', H.indexOf("addEventListener('submit', () => queueMicrotask") < H.indexOf('/* ── le ticket de l onglet Trade ── */'));
t('step 2 sentence no longer sends the person to Chat first', /const BC_TICKET_STEP2 = 'Step 2 — your wallet opens next/.test(H));
console.log(ok + ' ok, ' + ko + ' ko'); process.exit(ko ? 1 : 0);
