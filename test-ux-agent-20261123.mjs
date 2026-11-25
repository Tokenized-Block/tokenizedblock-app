/* test-ux-agent-20261123.mjs — 2026-11-23 (Phil, mission UX #5: "users and I are lost; one clear experience"): the agent page's
 *   flow and dashboard (agent.html + agent-ux.js).
 *   (A) the 4 steps, in order, one card at a time; a step opens only when the previous one is done (etapeMax), Next / Back move;
 *   (B) only 3 limits in view by default (sell at -8 %, take profit at +9 %, stop at -11 %), everything else under ONE "Advanced";
 *       the live check of the three equals the signed rule (agent-vault.js checkStrategy) plus the vault's 20 % stop, on a grid;
 *   (C) the review sentence's numbers ARE the caps the wallet is asked to sign (capsFromPanel -> calldata.create words), and its
 *       worst case is the vault's own loss formula (cadenceP7);
 *   (D) the dashboard: which part shows (vueDe), the ONE status pill, the chart's two sell lines from the price paid;
 *   (E) no internal word on screen (keeper, vault V7, TWAP, anchor, real, v2), no fee wallet, no "Fees for Dev"; the legally required
 *       vault sentences are still reachable (Review or Details); 375 px rules (no fixed width over 375 px, 44 px tap targets, focus,
 *       skeletons); agent-ux.js signs nothing, sends nothing, writes text only;
 *   (F) the flow RUN on a small fake page (monterUx): steps, errors next to their field, the review text;
 *   then MUTANTS (agent-ux.js loaded from a temp copy, agent.html mutated in memory), each expected RED.
 * DOES NOT PROVE: the look in a real browser (see ux-shots/, taken with a fake wallet on a box mock server), a wallet, a chain. */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as U0 from './agent-ux.js';
import * as V from './agent-vault.js';
import * as D from './agent-vault-deploiement.js';
import { TOUR_AGENT } from './guide-tour.js';
import * as FR from './frais-creation.js';

let ok = 0, ko = 0;
const t = (nom, cond, info) => { if (cond) { ok++; console.log('  ok  ' + nom); } else { ko++; console.log('KO  ' + nom + (info !== undefined ? '\n      ' + String(info).slice(0, 300) : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const HTML0 = lire('agent.html'), UXSRC = lire('agent-ux.js'), PAGE = lire('agent-page.js'), VPAGE = lire('agent-vault-page.js');
const STOCK = D.AGENT_VAULT_STOCKS[0];

/* helpers on the page's text */
const sansCode = (h) => h.replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
const texteVisible = (h) => { const s = sansCode(h); const attrs = [...s.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]*)"/g)].map((m) => m[1]);
  return (s.replace(/<[^>]+>/g, ' ') + ' ' + attrs.join(' ')).replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' '); };
const bloc = (h, debut, fin) => { const i = h.indexOf(debut); return i < 0 ? '' : h.slice(i, h.indexOf(fin, i + debut.length) < 0 ? undefined : h.indexOf(fin, i + debut.length)); };
const etape3 = (h) => bloc(h, '<div class="etape" id="etape3"', '<div class="etape" id="etape4"');
const css = (h) => (h.match(/<style>([\s\S]*?)<\/style>/) || ['', ''])[1];
const litteraux = (src) => [...src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map((m) => m[1]);
const NON_AFFICHES = new Set(['text-anchor']); /* an SVG attribute name, never shown */
const copies = () => { const out = []; (function w(o) { for (const v of Object.values(o)) { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') w(v); } })(V.COPY); return out; };

/* the 375 px rule: in the page's CSS and inline styles, no fixed width / min-width / flex-basis over 375 px (max-width is a ceiling, allowed),
 *   no media query needed to fit a phone (min-width queries only add), no fixed px grid track over 375 */
function largeursTropGrandes(h) {
  const out = [];
  const regles = css(h) + ' ' + [...h.matchAll(/style="([^"]*)"/g)].map((m) => m[1]).join(';');
  for (const m of regles.matchAll(/(^|[;{\s])(width|min-width|flex-basis)\s*:\s*(\d+(?:\.\d+)?)px/g)) if (Number(m[3]) > 375) out.push(m[2] + ':' + m[3] + 'px');
  for (const m of regles.matchAll(/grid-template-columns\s*:\s*([^;}]*)/g)) for (const n of m[1].matchAll(/(\d+(?:\.\d+)?)px/g)) if (Number(n[1]) > 375) out.push('grid ' + n[1] + 'px');
  for (const m of sansCode(h).matchAll(/<(?!svg)\w+[^>]*\swidth="(\d+)"/g)) if (Number(m[1]) > 375) out.push('width=' + m[1]);
  if (/@media\s*\(max-width/.test(css(h))) out.push('a max-width media query (the page must be phone-first)');
  return out;
}

function verifier(U, HTML, { muet = false } = {}) {
  const res = [];
  const T = (nom, cond, info) => { res.push([nom, !!cond]); if (!muet) t(nom, cond, info); };
  /* ── (A) the steps ── */
  const lis = [...HTML.matchAll(/<li data-etape="(\d)"[^>]*><b>\d<\/b>([^<]*)<\/li>/g)].map((m) => [Number(m[1]), m[2].replace(/&amp;/g, '&')]);
  T('(A) the progress shows the 4 steps in order: 1 Connect, 2 Amount, 3 Your limits, 4 Review & start',
    JSON.stringify(lis) === JSON.stringify(U.ETAPES.map((e, i) => [i + 1, e])) && JSON.stringify(U.ETAPES) === JSON.stringify(['Connect', 'Amount', 'Your limits', 'Review & start']), JSON.stringify(lis));
  const cartes = [...HTML.matchAll(/<div class="etape" id="(\w+)" data-etape="(\d)"( hidden)?>/g)].map((m) => [m[1], Number(m[2]), !!m[3]]);
  T('(A) one card per step, in the page in that order (etape1, etapeMontant, etape3, etape4); only step 1 is shown before the script runs',
    JSON.stringify(cartes) === JSON.stringify([['etape1', 1, false], ['etapeMontant', 2, true], ['etape3', 3, true], ['etape4', 4, true]]), JSON.stringify(cartes));
  T('(A) a step opens only once the previous one is done: not connected 1, connected 2, a valid amount 3, valid limits 4 (and never 4 with limits refused)',
    U.etapeMax({}) === 1 && U.etapeMax({ connecte: false, budgetOk: true, limitesOk: true }) === 1 && U.etapeMax({ connecte: true }) === 2
    && U.etapeMax({ connecte: true, budgetOk: true }) === 3 && U.etapeMax({ connecte: true, budgetOk: true, limitesOk: true }) === 4 && U.etapeMax({ connecte: true, budgetOk: false, limitesOk: true }) === 2);
  T('(A) the amount: whole USDC from 1 to 100, never above the wallet when read; chips $10 / $25 / $50 / Max and the wallet balance in view',
    U.jugerMontant('25').ok && U.jugerMontant('25', 42.5).ok && !U.jugerMontant('50', 42.5).ok && /Your wallet holds \$42\.50 USDC/.test(U.jugerMontant('50', 42.5).why) && !U.jugerMontant('0').ok
    && !U.jugerMontant('2.5').ok && !U.jugerMontant('101').ok && !U.jugerMontant('').ok
    && ['10', '25', '50', 'max'].every((m) => HTML.includes('data-montant="' + m + '"')) && /id="soldeWallet"/.test(bloc(HTML, 'id="etapeMontant"', 'id="etape3"'))
    && /<input[^>]*id="budget"[^>]*min="1"[^>]*max="100"/.test(HTML) && /id="budgetErreur"/.test(HTML));
  /* ── (B) the limits ── */
  const e3 = etape3(HTML), avant = e3.slice(0, e3.indexOf('<details id="avance">')), apres = e3.slice(e3.indexOf('<details id="avance">'));
  const vus = [...avant.matchAll(/<input type="number" id="(\w+)"/g)].map((m) => m[1]);
  T('(B) only 3 limits in view by default: sellLoss, gain, loss — before ONE closed "Advanced"', JSON.stringify(vus) === JSON.stringify(['sellLoss', 'gain', 'loss'])
    && (e3.match(/<details/g) || []).length === 1 && /<details id="avance">\s*<summary>Advanced<\/summary>/.test(e3), JSON.stringify(vus));
  T('(B) the rest is under Advanced: per trade, trades a day, 24 h volume, pace, round-trip cost, slippage, sell delay',
    ['cap', 'day', 'vol', 'pace', 'cost', 'vcSlip', 'vcInverse'].every((x) => apres.includes('id="' + x + '"')) && !['cap', 'day', 'vol', 'pace', 'cost'].some((x) => avant.includes('id="' + x + '"')));
  const v = (id) => Number((HTML.match(new RegExp('<input[^>]*id="' + id + '"[^>]*value="([^"]*)"')) || [])[1]);
  T('(B) the starting values are -8 %, +9 %, -11 % (DEFAUTS_UX) and they pass', v('sellLoss') === 8 && v('gain') === 9 && v('loss') === 11
    && U.DEFAUTS_UX.sellLoss === 8 && U.DEFAUTS_UX.gain === 9 && U.DEFAUTS_UX.stop === 11 && U.jugerLimites({ sellLoss: 8, gain: 9, stop: 11 }).ok);
  const j = U.jugerLimites({ sellLoss: 8, gain: 9, stop: 11 });
  T('(B) ONE line says the three: "Sells at -8 % or +9 % from the price paid; stops everything at -11 %."', j.ligne === 'Sells at -8 % or +9 % from the price paid; stops everything at -11 %.' && /id="regleLigne"/.test(avant), j.ligne);
  const g10 = U.jugerLimites({ sellLoss: 8, gain: 9, stop: 10 });
  T('(B) a stop less than 3 points over the sell is refused LIVE, the error next to the stop field: "At least 11 %"', !g10.ok && /^At least 11 %/.test(g10.erreurs.loss) && !g10.erreurs.sellLoss && !g10.erreurs.gain, JSON.stringify(g10));
  T('(B) a stop over 20 % is refused (the vault\'s ceiling), a sell over 9.5 % is refused, a take profit over 9.5 % is refused; empty = no take profit',
    !U.jugerLimites({ sellLoss: 8, gain: 9, stop: 21 }).ok && /At most 20 %/.test(U.jugerLimites({ sellLoss: 8, gain: 9, stop: 21 }).erreurs.loss)
    && !U.jugerLimites({ sellLoss: 10, gain: 9, stop: 15 }).ok && U.jugerLimites({ sellLoss: 10, gain: 9, stop: 15 }).erreurs.sellLoss !== ''
    && !U.jugerLimites({ sellLoss: 8, gain: 9.6, stop: 12 }).ok && U.jugerLimites({ sellLoss: 8, gain: 9.6, stop: 12 }).erreurs.gain !== ''
    && U.jugerLimites({ sellLoss: 8, gain: '', stop: 11 }).ok && U.jugerLimites({ sellLoss: 8, gain: '', stop: 11 }).ligne === 'Sells at -8 % from the price paid; stops everything at -11 %.');
  {
    let d = 0, n = 0, ex = '';
    for (let sl = 0.5; sl <= 10.5; sl += 0.5) for (const g of ['', 0.5, 1, 5, 9, 9.5, 10]) for (let s = 1; s <= 22; s += 0.5) {
      n++;
      const u = U.jugerLimites({ sellLoss: sl, gain: g, stop: s }).ok;
      const signe = V.checkStrategy({ strategy: 'hold', sellLossPct: sl, takeProfitPct: g === '' ? null : g }, Math.round(s * 100)).ok === true;
      const ref = signe && s <= 20;
      if (u !== ref) { d++; if (!ex) ex = sl + '/' + g + '/' + s + ': ux ' + u + ' signed ' + signe; }
    }
    T('(B) on a grid (' + n + ' cases), what the step accepts IS what the signed rule accepts (checkStrategy) within the vault\'s 20 % stop', d === 0 && n > 5000, d + ' differ, e.g. ' + ex);
  }
  T('(B) the honest lines: why at most +9.5 % (the vault refuses about 10.5 % from its start price), a fast fall can delay a sale for hours, 8 / 9 % not proven',
    /the vault refuses any trade once the price is about 10\.5 % from where it started/.test(e3) && /A fast fall can delay a sale for hours/.test(e3) && /not proven to win/.test(e3));
  /* ── (C) the review ── */
  {
    let d = 0, n = 0, ex = '';
    for (const budget of [1, 10, 25, 50, 100]) for (const cap of [1, 5, 10, 30]) for (const loss of [4, 11, 20]) for (const [sl, g] of [[1, ''], [8, 9], [9.5, 9.5]]) {
      if (sl + 3 > loss) continue;
      n++;
      const f = { budget, cap, day: 4, vol: 20, loss, pace: 60, vcSlip: 1, vcInverse: 300 };
      const cx = U.capsDesChamps(f), r = U.recapPhrase({ sym: 'AAPLc', caps: cx.caps, deposit: cx.deposit, sellLoss: sl, gain: g, mode: 'vault' });
      const data = V.calldata.create(STOCK, 10, cx.caps), w = (k) => BigInt('0x' + data.slice(10 + 128 + 64 * k, 10 + 128 + 64 * (k + 1)));
      const p = V.cadenceP7({ baseUsdc: BigInt(cx.deposit), caps: cx.caps }), pire = budget * Number(cx.caps.stopLossBps) / 10000 + Number(cx.caps.perTradeUsdc) / 1e6 * p.F;
      const bon = r && BigInt(Math.round(r.nombres.part * 1e6)) === w(0) && BigInt(Math.round(r.nombres.stop * 100)) === w(3) && BigInt(Math.round(r.nombres.budget * 1e6)) === BigInt(cx.deposit)
        && Math.abs(r.nombres.pire - pire) < 1e-9 && r.texte.includes('stops at -' + r.nombres.stop + ' %') && r.texte.includes('sells at -' + sl + ' %' + (g === '' ? ',' : ' or +' + g + ' %'))
        && r.texte.includes('$' + (Math.round(r.nombres.pire * 100) / 100).toFixed(2).replace(/\.00$/, '')) && r.texte.startsWith('Buys $' + budget + ' of AAPLc ')
        && (r.nombres.part >= budget ? r.texte.includes('in one buy') : r.texte.includes('in chunks of $' + (Number(w(0)) / 1e6)));
      if (!bon) { d++; if (!ex) ex = JSON.stringify(f) + ' -> ' + (r && r.texte) + ' | words ' + w(0) + ' ' + w(3); }
    }
    T('(C) on a grid (' + n + ' cases), the review sentence\'s amount, chunk, stop, sells and worst case ARE the create() words the wallet signs and the vault\'s loss formula', d === 0 && n > 50, d + ' differ, e.g. ' + ex);
  }
  {
    const cx = U.capsDesChamps({ budget: 25, cap: 5, day: 4, vol: 20, loss: 11, pace: 60, vcSlip: 1, vcInverse: 300 });
    const r = U.recapPhrase({ sym: 'AAPLc', caps: cx.caps, deposit: cx.deposit, sellLoss: 8, gain: 9, mode: 'vault' });
    T('(C) the example: "Buys $25 of AAPLc in chunks of $5, holds, sells at -8 % or +9 %, stops at -11 %. Worst case: about $X."',
      /^Buys \$25 of AAPLc in chunks of \$5, holds, sells at -8 % or \+9 %, stops at -11 %\. Worst case: about \$\d+(\.\d\d)?\. It runs 24\/7 from your own vault\.$/.test(r.texte), r.texte);
    const rb = U.recapPhrase({ sym: 'NVDAc', caps: cx.caps, deposit: cx.deposit, sellLoss: 8, gain: 9, mode: 'browser' });
    T('(C) in this browser\'s mode it says "while this page is open", never 24/7', /It runs while this page is open\.$/.test(rb.texte) && !/24\/7/.test(rb.texte));
  }
  const e4 = bloc(HTML, '<div class="etape" id="etape4"', '</section>');
  T('(C) Review holds the sentence, ONE risk box and ONE Start (the existing chain: the button keeps its id "start")',
    /id="recap"/.test(e4) && (e4.match(/type="checkbox"/g) || []).length === 1 && /id="risk"/.test(e4) && (HTML.match(/id="start"/g) || []).length === 1
    && /<button type="button" class="prim" id="start">Start<\/button>/.test(e4) && e4.indexOf('id="recap"') < e4.indexOf('id="risk"') && e4.indexOf('id="risk"') < e4.indexOf('id="start"'));
  /* ── (D) the dashboard ── */
  T('(D) which part shows: the flow until it runs, the dashboard once there is something to stop or withdraw (both when stopped), nothing of either on the picker',
    JSON.stringify(U.vueDe({})) === '{"flow":true,"tableau":false}' && JSON.stringify(U.vueDe({ existe: true, enCours: true })) === '{"flow":false,"tableau":true}'
    /* lot 12 (P0-3): an agent that exists shows the dashboard ONLY; the flow comes back on "Change settings and start again" */ && JSON.stringify(U.vueDe({ existe: true })) === '{"flow":false,"tableau":true}' && JSON.stringify(U.vueDe({ existe: true, reglage: true })) === '{"flow":true,"tableau":true}' && JSON.stringify(U.vueDe({ picker: true, existe: true, enCours: true })) === '{"flow":false,"tableau":false}');
  T('(D) ONE status pill: Not started / Running 24/7 / Paused / Stopped / Sold',
    U.statutPill({}).texte === 'Not started' && U.statutPill({ coffre: true, existe: true, enCours: true }).texte === 'Running 24/7' && U.statutPill({ coffre: true, existe: true, statut: 'Paused' }).texte === 'Paused'
    && U.statutPill({ coffre: true, existe: true, statut: 'Stopped' }).texte === 'Stopped' && U.statutPill({ existe: true, vendu: true, enCours: true }).texte === 'Sold'
    && U.statutPill({ existe: true, enCours: true }).texte === 'Running' && (HTML.match(/class="pill/g) || []).length === 1);
  {
    const prix = [100, 102, 99, 101].map((p, i) => ({ t: i * 60000, p }));
    const g = U.grapheModele({ prix, moyen: 100, slPct: 8, tpPct: 9 }), y = Object.fromEntries(g.lignes.map((l) => [l.cle, l]));
    T('(D) the chart: the two sell lines are -8 % and +9 % from the price paid, take profit above, sell-loss below, all inside the box; the dot is the last price',
      Math.abs(y.sl.prix - 92) < 1e-9 && Math.abs(y.tp.prix - 109) < 1e-9 && y.tp.y < y.moyen.y && y.moyen.y < y.sl.y && g.lignes.every((l) => l.y >= 12 && l.y <= 128)
      && g.point && g.point.x === 328 && g.chemin.startsWith('M12 ') && g.chemin.split('L').length === 4, JSON.stringify(g.lignes));
    T('(D) no price paid: no sell lines (nothing made up); no price at all: an empty chart', U.grapheModele({ prix, moyen: null, slPct: 8, tpPct: 9 }).lignes.length === 0 && U.grapheModele({ prix: [] }).chemin === '');
  }
  const tb = bloc(HTML, '<section class="carte" id="tableau"', '</section>');
  T('(D) the dashboard holds value, P&L, position, next check, the chart, the last 5 decisions; Pause / Stop and Withdraw all OUTSIDE "More", the rest inside',
    ['vValeur', 'vResultat', 'vPosition', 'vProchainCheck', 'graphe', 'log', 'vSession', 'logTout'].every((x) => tb.includes('id="' + x + '"'))
    && ['stop', 'withdraw', 'vPause', 'vRetirerTout'].every((x) => tb.includes('id="' + x + '"') && tb.indexOf('id="' + x + '"') < tb.indexOf('<details id="plus">'))
    && ['export', 'fund', 'vCreer', 'vDeposer', 'vRetirerUsdc', 'vRetirerStock'].every((x) => tb.indexOf('id="' + x + '"') > tb.indexOf('<details id="plus">'))
    && /#log\.cinq>div:nth-child\(n\+6\)[^{]*\{display:none\}/.test(css(HTML)) && /<details id="plus">\s*<summary>More<\/summary>/.test(tb));
  /* ── (E) words, required texts, 375 px, security ── */
  const vis = texteVisible(HTML);
  const sources = [['agent.html', vis], ['COPY', copies().join(' | ')], ['agent-ux.js', litteraux(U === U0 ? UXSRC : U.__src || UXSRC).filter((s) => !NON_AFFICHES.has(s)).join(' | ')],
    ['agent-page.js', litteraux(PAGE).join(' | ')], ['agent-vault-page.js', litteraux(VPAGE).join(' | ')], ['tour', TOUR_AGENT.map((c) => c.titre + ' ' + c.texte).join(' | ')]];
  const trouves = sources.map(([n, s]) => [n, (s.match(new RegExp(U.MOTS_INTERDITS.source, 'gi')) || [])]).filter(([, m]) => m.length);
  T('(E) no internal word on screen — keeper, vault V7, TWAP, anchor, real, v2 — in the page, the vault copy, the strings of agent-ux / agent-page / agent-vault-page, the tour',
    trouves.length === 0 && U.MOTS_INTERDITS.test('the Keeper') && U.MOTS_INTERDITS.test('vault V7') && U.MOTS_INTERDITS.test('TWAP') && U.MOTS_INTERDITS.test('anchor') && U.MOTS_INTERDITS.test('a real trade') && U.MOTS_INTERDITS.test('v2')
    && !U.MOTS_INTERDITS.test('really') && !U.MOTS_INTERDITS.test('vault'), JSON.stringify(trouves));
  const frais = Object.entries(FR).filter(([k, x]) => /^FEE_WALLET/.test(k) && typeof x === 'string').map(([, x]) => x.toLowerCase());
  T('(E) no fee wallet address and no "Fees for Dev" anywhere in the page or agent-ux.js', frais.length >= 1 && frais.every((a) => !HTML.toLowerCase().includes(a) && !UXSRC.toLowerCase().includes(a)) && !/Fees for Dev/i.test(HTML + UXSRC));
  T('(E) the required vault sentences are still written where they can be read: the loss and restart in Review, beside Start; ratchet, pace, limits, not covered, risk under Details or the risk box',
    ['COPY.loss', 'COPY.restart', 'COPY.ratchet', 'cadenceSentence(cad.p7)', 'COPY.limits', 'COPY.notCovered', 'COPY.risk'].every((k) => VPAGE.includes(k))
    && ['vPerte', 'vRestart'].every((x) => e4.includes('id="' + x + '"'))
    && ['vRatchet', 'vCadence', 'vLimites', 'vNonCouvert'].every((x) => bloc(HTML, '<details class="carte" id="details"', '<details class="carte" id="commentCaMarche"').includes('id="' + x + '"') || tb.includes('id="' + x + '"'))
    && /<details class="carte" id="details">\s*<summary>Details<\/summary>/.test(HTML));
  const trop = largeursTropGrandes(HTML);
  T('(E) 375 px: no fixed width over 375 px (CSS, inline styles, width attributes), phone-first media (min-width only), viewport set', trop.length === 0 && /name="viewport" content="width=device-width/.test(HTML) && /@media \(min-width:640px\)/.test(css(HTML)), trop.join(', '));
  T('(E) craft: a spacing scale, ONE accent colour, 44 px tap targets, a focus ring, skeletons instead of "Reading…"',
    /--s1:[^;]+;--s2:[^;]+;--s3:[^;]+;--s4:[^;]+;--s5:[^;]+;--s6:/.test(css(HTML)) && (css(HTML).match(/--accent:/g) || []).length === 1 && /--tap:44px/.test(css(HTML))
    && /button\{[^}]*min-height:var\(--tap\)/.test(css(HTML)) && /:focus-visible\{outline:2px solid var\(--accent\)/.test(css(HTML)) && /class="squelette"/.test(HTML) && !/Reading…|Reading\.\.\./.test(vis));
  const src = U === U0 ? UXSRC : (U.__src || UXSRC);
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '');
  T('(E) agent-ux.js signs nothing and sends nothing: its ONE wallet call is eth_call (a balance read); no innerHTML, no fetch, no key, no transaction',
    (code.match(/request\(/g) || []).length === 1 && /method: 'eth_call'/.test(code) && !/eth_sendTransaction|personal_sign|eth_sign|signTx|newKeyHex|innerHTML|outerHTML|insertAdjacentHTML|fetch\(|postJson/.test(code)
    && /textContent/.test(code) && /createElementNS/.test(code));
  T('(E) the page\'s checks before a signature are still there (fly-guard checkPlanCalls, refusPlan; vault P4 / P1 / caps / the owner-signed rules)',
    /checkPlanCalls\(/.test(PAGE) && /refusPlan/.test(PAGE) && /checkP4\(/.test(VPAGE) && /checkP1|verifierP1|P1/.test(VPAGE) && /strategyMessage\(/.test(VPAGE) && /personal_sign/.test(VPAGE));
  return res;
}

console.log('agent.html + agent-ux.js — the flow and the dashboard (mission UX #5)');
verifier(U0, HTML0);

/* ── (F) the flow RUN on a small fake page ── */
{
  const els = new Map();
  const mk = (id, attrs = {}) => { const el = { id, value: '', textContent: '', hidden: false, disabled: false, checked: false, dataset: {}, l: {}, cl: new Set(), attrs: {}, ...attrs,
    classList: { toggle(c, on) { (on === undefined ? !el.cl.has(c) : on) ? el.cl.add(c) : el.cl.delete(c); }, contains: (c) => el.cl.has(c) },
    setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return this.attrs[k]; }, focus() { foc = this; },
    addEventListener(ty, f) { (this.l[ty] = this.l[ty] || []).push(f); }, dispatchEvent(ev) { for (const f of this.l[ev.type] || []) f(ev); return true; },
    click() { for (const f of this.l.click || []) f({}); }, append() {}, removeChild() {}, get firstChild() { return null; } }; return el; };
  let foc = null;
  const $ = (id) => { if (!els.has(id)) els.set(id, mk(id)); return els.get(id); };
  for (const m of HTML0.matchAll(/<input type="number" id="(\w+)"[^>]*value="([^"]*)"/g)) $(m[1]).value = m[2];
  for (const m of HTML0.matchAll(/<input type="number" id="(\w+)"[^>]*>/g)) { const a = m[0]; $(m[1]).min = (a.match(/min="([^"]*)"/) || [])[1]; $(m[1]).max = (a.match(/max="([^"]*)"/) || [])[1]; $(m[1]).step = (a.match(/step="([^"]*)"/) || [])[1]; }
  const etapes = [...HTML0.matchAll(/<div class="etape" id="(\w+)" data-etape="(\d)"/g)].map((m) => { const e = $(m[1]); e.dataset.etape = m[2]; e.h2 = mk('h2-' + m[1]); return e; });
  const lis = [1, 2, 3, 4].map((k) => { const e = mk('li' + k); e.dataset.etape = String(k); return e; });
  const va = [...HTML0.matchAll(/<button type="button"(?: class="prim")?(?: id="(\w+)")? data-va="(\d)">/g)].map((m, i) => { const e = m[1] ? $(m[1]) : mk('va' + i); e.dataset.va = m[2]; return e; });
  const chips = [...HTML0.matchAll(/data-montant="(\w+)"/g)].map((m) => { const e = mk('chip' + m[1]); e.dataset.montant = m[1]; return e; });
  const pas = [...HTML0.matchAll(/data-pas="(\w+)" data-sens="(-?1)"/g)].map((m) => { const e = mk('pas' + m[1] + m[2]); e.dataset.pas = m[1]; e.dataset.sens = m[2]; return e; });
  globalThis.Event = class { constructor(type) { this.type = type; } };
  globalThis.document = { querySelectorAll: (s) => s === '#panneau .etape' ? etapes : s === '#etapes li' ? lis : s === '#panneau [data-va]' ? va : s === '#chips [data-montant]' ? chips : s === '[data-pas]' ? pas : [],
    querySelector: (s) => s === '#panneau .etape:not([hidden]) h2' ? (etapes.find((e) => !e.hidden) || {}).h2 : null, createElementNS: () => mk('svg-el') };
  const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  const appels = [];
  const eth = () => ({ request: async (q) => { appels.push(q.method); if (q.method === 'eth_call') return '0x' + (42500000).toString(16).padStart(64, '0'); throw new Error('refused'); } });
  const ux = U0.monterUx({ $, eth, cle: 'test' });
  const vue = () => etapes.filter((e) => !e.hidden).map((e) => e.id);
  t('(F) on load: only step 1 shows, Next is off (not connected), step 1 is the current one', JSON.stringify(vue()) === '["etape1"]' && $('suivant1').disabled === true && lis[0].attrs['aria-current'] === 'step');
  ux.peindre({ compte: '0x' + '1'.repeat(40), sym: 'AAPLc', coffre: true });
  await new Promise((o) => setTimeout(o, 10));
  t('(F) connected: it moves to Amount by itself, reads the wallet\'s USDC with eth_call only (42.50), the review is not open yet', JSON.stringify(vue()) === '["etapeMontant"]' && $('soldeWallet').textContent === '42.50'
    && appels.length === 1 && appels[0] === 'eth_call', vue() + ' ' + $('soldeWallet').textContent + ' ' + appels);
  chips.find((c) => c.dataset.montant === '50').click();
  t('(F) $50 with 42.50 in the wallet: the error is next to the amount and Next stays off', /Your wallet holds \$42\.50 USDC/.test($('budgetErreur').textContent) && $('suivant2').disabled === true);
  chips.find((c) => c.dataset.montant === 'max').click();
  t('(F) Max: 42 (whole USDC, never above the wallet), Next on', $('budget').value === '42' && $('budgetErreur').textContent === '' && $('suivant2').disabled === false);
  chips.find((c) => c.dataset.montant === '25').click(); $('suivant2').click();
  t('(F) Next: step 3, the title gets the focus (screen readers)', JSON.stringify(vue()) === '["etape3"]' && foc === etapes[2].h2);
  pas.find((p) => p.dataset.pas === 'loss' && p.dataset.sens === '-1').click();
  t('(F) the stop stepped down to 10 (8 + 3 = 11 needed): the error is next to the stop, the line says it, Next is off',
    $('loss').value === '10' && /^At least 11 %/.test($('lossErreur').textContent) && /“Stop everything”/.test($('regleLigne').textContent) && $('suivant3').disabled === true);
  $('suivant3').click();
  t('(F) Next while refused does not open Review', JSON.stringify(vue()) === '["etape3"]');
  pas.find((p) => p.dataset.pas === 'loss' && p.dataset.sens === '1').click(); $('suivant3').click();
  const cx = U0.capsDesChamps(Object.fromEntries(['budget', 'cap', 'day', 'vol', 'loss', 'pace', 'vcSlip', 'vcInverse'].map((k) => [k, $(k).value])));
  const r = U0.recapPhrase({ sym: 'AAPLc', caps: cx.caps, deposit: cx.deposit, sellLoss: $('sellLoss').value, gain: $('gain').value, mode: 'vault' });
  t('(F) back to 11, Next: Review shows the sentence computed from the fields (the same caps the wallet signs)', JSON.stringify(vue()) === '["etape4"]' && $('recap').textContent === r.texte
    && /^Buys \$25 of AAPLc in chunks of \$5, holds, sells at -8 % or \+9 %, stops at -11 %\. Worst case: about \$/.test($('recap').textContent), $('recap').textContent);
  va.find((b) => b.dataset.va === '1' && b.id.startsWith('va')).click();
  t('(F) Back moves back one card at a time (to step 1 from the Amount\'s Back); nothing was ever signed or sent', JSON.stringify(vue()) === '["etape1"]' && appels.every((m) => m === 'eth_call'), vue());
  ux.peindre({ compte: '0x' + '1'.repeat(40), existe: true, enCours: true, coffre: true, prix: 100, moyen: 100, sl: 8, tp: 9 });
  t('(F) running: the flow hides and the dashboard shows', $('panneau').hidden === true && $('tableau').hidden === false);
}

/* ── MUTANTS ── */
{
  const dir = mkdtempSync(join(tmpdir(), 'ux-agent-'));
  const base = new URL('./', import.meta.url).href;
  const charger = async (nom, de, vers) => {
    if (!UXSRC.includes(de)) return null;
    const s = UXSRC.replace(de, () => vers).replace(/from '\.\/([\w-]+\.js)'/g, (_, f) => "from '" + base + f + "'");
    const f = join(dir, nom + '.mjs'); writeFileSync(f, s); const m = await import(pathToFileURL(f).href); return { ...m, __src: s };
  };
  const mutants = [
    ['the stop gap dropped', 'Math.round(sl * 100) + B.ecart * 100 > Math.round(s * 100)', 'false', /\(B\) a stop less than 3 points/],
    ['the 20 % stop ceiling dropped', 's <= 0 || s > B.stopMax', 's <= 0', /\(B\) (a stop over 20|on a grid)/],
    ['the review uses the amount as the chunk', 'part = Number(BigInt(caps.perTradeUsdc)) / 1e6', 'part = Number(BigInt(deposit)) / 1e6', /\(C\) on a grid/],
    ['the worst case without the one-trade term', 'budget * stop / 100 + part * p.F', 'budget * stop / 100', /\(C\) on a grid/],
    ['step 4 opens with limits refused', "  if (!limitesOk) return 3;\n", '', /\(A\) a step opens/],
    ['the flow stays over the dashboard', 'return { flow: !enCours && (!existe || reglage), tableau: !!existe };', 'return { flow: true, tableau: !!existe };', /\(D\) which part shows/],
    ['the sell line from the wrong side', "prix: Number(moyen) * (1 - Number(slPct) / 100)", "prix: Number(moyen) * (1 + Number(slPct) / 100)", /\(D\) the chart/],
    ['a banned word in a visible string', "export const ETAPES = Object.freeze(['Connect',", "const _x = 'the keeper'; export const ETAPES = Object.freeze(['Connect',", /\(E\) no internal word/],
    ['agent-ux.js asks the wallet to send', "method: 'eth_call'", "method: 'eth_sendTransaction'", /\(E\) agent-ux\.js signs nothing/],
    ['innerHTML in agent-ux.js', ").textContent = '$' + n.prix.toFixed(2);", ").innerHTML = '$' + n.prix.toFixed(2);", /\(E\) agent-ux\.js signs nothing/],
  ];
  const html = [
    ['a 4th limit in view (per trade out of Advanced)', (h) => { const i = h.indexOf('<details id="avance">'); const cap = (h.match(/<label[^>]*>[^<]*<input type="number" id="cap"[^>]*>/) || h.match(/<input type="number" id="cap"[^>]*>/))[0]; return h.replace(cap, '').slice(0, i) + '<input type="number" id="cap" value="5">' + h.replace(cap, '').slice(i); }, /\(B\) only 3 limits/],
    ['a fixed 400 px width', (h) => h.replace('<style>', '<style>.x{width:400px}'), /\(E\) 375 px/],
    ['a banned word on screen', (h) => h.replace('<h2>Your limits</h2>', '<h2>Your limits (anchor)</h2>'), /\(E\) no internal word/],
    ['a second risk box', (h) => h.replace('id="start">Start</button>', 'id="start">Start</button><input type="checkbox" id="risk2">'), /\(C\) Review holds/],
    ['the restart warning moved out of Review', (h) => h.replace(/<p[^>]*id="vRestart"[^>]*>[\s\S]*?<\/p>/, ''), /\(E\) the required vault sentences/],
    ['Withdraw folded under More', (h) => h.replace(/<button[^>]*id="withdraw"[^>]*>[^<]*<\/button>/, '').replace('<details id="plus">', '<details id="plus"><button type="button" id="withdraw">Withdraw</button>'), /\(D\) the dashboard holds/],
  ];
  let tues = 0, total = 0;
  for (const [nom, de, vers, attendu] of mutants) {
    total++;
    const M = await charger('m' + total, de, vers);
    if (!M) { t('(M) mutant "' + nom + '": its line is in agent-ux.js', false, de); continue; }
    const res = verifier(M, HTML0, { muet: true }), rouges = res.filter(([n, c]) => !c && attendu.test(n));
    if (rouges.length) tues++;
    t('(M) mutant "' + nom + '" is caught RED', rouges.length > 0, res.filter(([, c]) => !c).map(([n]) => n).join(' / ') || 'all green');
  }
  for (const [nom, f, attendu] of html) {
    total++;
    const h = f(HTML0);
    const res = verifier(U0, h, { muet: true }), rouges = res.filter(([n, c]) => !c && attendu.test(n));
    if (rouges.length && h !== HTML0) tues++;
    t('(M) page mutant "' + nom + '" is caught RED', rouges.length > 0 && h !== HTML0, res.filter(([, c]) => !c).map(([n]) => n).join(' / ') || 'all green');
  }
  console.log('      mutants killed: ' + tues + '/' + total);
}

{ const ah = lire('agent.html'), ux = lire('agent-ux.js');
  t('lot 12 (P0-3/P0-4): a "Change settings and start again" button brings the flow back; a visible "Runs only while this tab is open" badge, hidden for a 24/7 vault',
    ah.includes('<button type="button" id="reglerAgent">Change settings and start again</button>') && ah.includes('<p class="tabOnly" id="tabOnly">Runs only while this tab is open</p>')
    && ux.includes("if ($('tabOnly')) $('tabOnly').hidden = !!etat.coffre;") && ux.includes("const v = vueDe({ ...etat, reglage: ux.reglage });")); }

{ const ah = lire('agent.html');
  t('lot 13 (P1-8): the measured research sits in a closed "Research" fold; one risk line stays in view',
    ah.includes('<p class="note" id="stratRisk">It can lose money: every trade pays the pool’s cost, and holding can fall too.</p>') && ah.includes('<details class="research" id="research"><summary>Research: what was measured</summary>')
    && ah.indexOf('<details class="research"') < ah.indexOf('id="stratNote"') && ah.indexOf('id="stratNote"') < ah.indexOf('</details>', ah.indexOf('<details class="research"'))); }

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
