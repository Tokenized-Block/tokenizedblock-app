/* test-fix-live-20261123.mjs — MISSION #8: the fixes from Phil's LIVE test of the new agent page (game640, SPCXc, 2026-11-23 18:45 UTC).
 * Each fix is EXECUTED where it can be (pure functions, agent-vault-page.js in a fake DOM with a fake wallet that counts what it is asked
 * to sign, agent-page.js's own lines evaluated), and pinned in the source where it is a page wiring. RED on 270c18c8, GREEN after.
 * (1) 24/7: no pre-fill from an old browser-agent record; the vault's on-chain caps + signed rules, else the defaults (8 / 9 / 11, 1000 a day)
 * (2) never two create(): the chain is read (predict + eth_getCode) before a create; a create sent is never sent again; single flight
 * (3) 24/7 hides the old browser agent's Stop / Withdraw; ONE line only while that old wallet holds funds
 * (4) Restart next to Pause (Paused / Stopped), with checkStart + P1 + its risk tick
 * (5) Start and the dashboard's actions in view (a sticky bar; the actions first in the dashboard)
 * (6) the 24/7 subtitle says what runs, never the browser's Active copy
 * (7) Edit sell rules from the dashboard: the saved values, signed again
 * (8) the guide tour follows the new page
 * (9) the public dashboard lists the 24/7 vaults, each one accepted under P4, with status, value, position, P&L, signed rules, trades
 * DOES NOT PROVE: a real wallet, a real vault on Base, the look in a browser (see the screenshots of REPORT-GROK-fix-live.md). */
import { readFileSync } from 'node:fs';
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d ? '\n      ' + d : '')); } };
const lire = (f) => readFileSync(new URL('./' + f, import.meta.url), 'utf8');
const html = lire('agent.html'), js = lire('agent-page.js'), pg = lire('agent-vault-page.js');
const V = await import('./agent-vault.js');
const { POOLS_ACTIONS_AERODROME } = await import('./pools-actions-aerodrome.js');
const D = await import('./agent-vault-deploiement.js');
const w = (n) => BigInt.asUintN(256, BigInt(n)).toString(16).padStart(64, '0');
const wa = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const adr = (i) => '0x' + i.toString(16).padStart(40, '0');
const NOW = Date.now(), MOI = adr(0x4b);
const STOCK = D.AGENT_VAULT_STOCKS[6] /* SPCXc */, P = POOLS_ACTIONS_AERODROME.get(STOCK), POOL = P.pool, F = adr(0xf1), USER = adr(0xaa), ICH = '0x' + '11'.repeat(32);
const VAULT = V.create2Address(F, V.saltOf(USER, STOCK), ICH);
const etatMot = (x = {}) => {
  const s = { status: 1, perTrade: 5e6, vol: 20e6, perDay: 1000, stop: 1100, slip: 100, cd: 3600, rev: 300, keeper: MOI, base: 4e6, usdc: 0, stock: 2952900, priced: 1, value: 4e6, twap: -12481,
    last: 0, lastDir: 0, today: 1, v24: 0, next: Math.floor(NOW / 1000) + 600, count: 1, nextRev: Math.floor(NOW / 1000) + 600, longPriced: 1, long: -12481, anchored: 1, anchor: -12481, ...x };
  return '0x' + [s.status, s.perTrade, s.vol, s.perDay, s.stop, s.slip, s.cd, s.rev].map(w).join('') + wa(s.keeper) + [s.base, s.usdc, s.stock, s.priced, s.value, s.twap, s.last, s.lastDir, s.today, s.v24, s.next, s.count, s.nextRev, s.longPriced, s.long, s.anchored, s.anchor].map(w).join('');
};
const brut = (x = {}) => ({ predict: '0x' + wa(VAULT), initCodeHash: ICH, code: '0x6080', FACTORY: '0x' + wa(F), OWNER: '0x' + wa(USER), STOCK: '0x' + wa(STOCK), USDC: '0x' + wa(V.USDC_VAULT), CL_FACTORY: '0x' + wa(V.CL_FACTORY_AERODROME), POOL: '0x' + wa(POOL), ...x });
const poolBrut = { pool: POOL, poolFee: '0x' + w(500), poolLiquidity: '0x' + w(31677226538n), poolSlot0: '0x' + w(1) + w(-12533) + w(0) + w(2400) };
const tx1 = '0x' + 'a1'.repeat(32);
const traded = { address: VAULT, topics: [V.TOPIC.Traded], data: '0x' + [1, 4e6, 2952900, -12481, -12481, -12481, -12481, 0, 0].map(w).join('') + '00'.repeat(32), blockNumber: '0x10', logIndex: '0x1', transactionHash: tx1, blockTimestamp: '0x' + Math.floor(NOW / 1000 - 3600).toString(16) };
const started = { address: VAULT, topics: [V.TOPIC.Started], data: '0x' + w(4e6) + w(-12481), blockNumber: '0x0f', logIndex: '0x0', transactionHash: '0x' + 'b2'.repeat(32) };
const existant = (x = {}, extra = {}) => ({ ok: true, ...brut(), ownerUsdc: '0x' + w(10e6), allowance: '0x' + w(0), logs: [started, traded], indexAjour: true, ...poolBrut, rootAnchor: '0x' + w(-12481), state: etatMot(x), ...extra });
const aucun = { ok: true, ...brut({ code: '0x' }), ownerUsdc: '0x' + w(1000e6), allowance: '0x' + w(0), logs: [], indexAjour: true, ...poolBrut };

/* agent-vault-page.js in a fake DOM (the harness of test-agent-vault-20261122.mjs, plus the chain reads of mission #8) */
const { monterVault } = await import('./agent-vault-page.js');
async function page(lu, { champs = {}, risque = true, regle = null, surEnvoi = null, chaine = null } = {}) {
  const etat = { lu, risque, regle, chaine: chaine || { code: lu.code || '0x' } };
  const els = new Map();
  const $ = (id) => { if (!els.has(id)) els.set(id, { id, value: '', textContent: '', hidden: false, disabled: false, checked: false, l: {}, onclick: null, addEventListener(ty, f) { (this.l[ty] = this.l[ty] || []).push(f); }, append() {}, focus() {} }); return els.get(id); };
  for (const m of html.matchAll(/<input type="number" id="(\w+)"[^>]*value="([^"]*)"/g)) $(m[1]).value = m[2];
  for (const m of html.matchAll(/<(?:p|div|button|label)[^>]*id="(\w+)"[^>]*\shidden>/g)) $(m[1]).hidden = true;
  for (const [k, v] of Object.entries(champs)) $(k).value = String(v);
  const envois = [], signes = [], ordre = [];
  const eth = { request: async ({ method, params }) => {
    if (method === 'eth_chainId') return '0x2105';
    if (method === 'personal_sign') { signes.push(params); ordre.push('sign'); return '0x' + '11'.repeat(64) + '1b'; }
    if (method === 'eth_sendTransaction') { envois.push(params[0]); ordre.push(params[0].data.slice(0, 10)); await new Promise((o) => setTimeout(o, 5)); if (surEnvoi) surEnvoi(params[0], etat, envois.length); return '0x' + 'ab'.repeat(32); }
    if (method === 'eth_getTransactionReceipt') return { status: '0x1' };
    if (method === 'eth_call' && params[0].to === F && params[0].data.startsWith(V.SEL.predict)) { ordre.push('predict'); return etat.lu.predict; }
    if (method === 'eth_getCode') { ordre.push('getCode'); return etat.chaine.code; }
    throw new Error('unexpected ' + method); } };
  const avant = { doc: globalThis.document, fetch: globalThis.fetch, si: globalThis.setInterval, ls: globalThis.localStorage };
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  globalThis.document = { createElement: () => ({ textContent: '', className: '', append() {} }), visibilityState: 'visible' };
  globalThis.setInterval = () => 0;
  globalThis.fetch = async (u, o) => ({ json: async () => (String(u) === '/api/agent-vault/strategy' && o && o.method === 'POST' ? (() => { const b = JSON.parse(o.body); const x = V.parseStrategyMessage(b.message); etat.regle = { ...x }; ordre.push('post'); return { ok: true, rules: etat.regle }; })()
    : String(u).startsWith('/api/agent-vault/strategy?vault=') ? { ok: true, rules: etat.regle || null }
    : String(u).startsWith('/api/agent-vault/read') ? etat.lu : String(u).startsWith('/api/agent-vault/status') ? { ok: true, keeper: { etat: 'ON', gasBas: false } }
    : String(u).startsWith('/api/actions/reference/') ? { reference: { etat: 'LU', prixUsd: 345.30, fraicheur: 'A_JOUR' } } : { ok: false }) });
  const v = monterVault({ $, stock: STOCK, sym: 'SPCXc', pool: POOL, tickSpacing: P.tickSpacing, factory: F, keeperAttendu: MOI, eth: () => eth, connecter: async () => {}, compte: () => USER, note: () => {},
    risque: () => etat.risque, repeindre: () => {}, attendre: async () => {} });
  await v.lire();
  const fin = () => { globalThis.document = avant.doc; globalThis.fetch = avant.fetch; globalThis.setInterval = avant.si; globalThis.localStorage = avant.ls; };
  return { $, v, etat, envois, signes, ordre, store, fin };
}
const regle39 = { strategy: 'hold', sellLossPct: 3, takeProfitPct: 9, at: NOW - 3600000 };

/* ═════ (1) no pre-fill from an old browser agent ═════ */
t('(1) the 24/7 starting values: sell-loss 8, take-profit 9, stop 11, 1000 trades a day (the vault max is 1440), the page\'s other defaults',
  !!V.VAULT_PANEL_DEFAULTS && V.VAULT_PANEL_DEFAULTS.sellLoss === 8 && V.VAULT_PANEL_DEFAULTS.gain === 9 && V.VAULT_PANEL_DEFAULTS.loss === 11 && V.VAULT_PANEL_DEFAULTS.day === 1000
  && V.VAULT_PANEL_DEFAULTS.pace === 60 && V.VAULT_PANEL_DEFAULTS.vcInverse === 300 && Object.isFrozen(V.VAULT_PANEL_DEFAULTS));
{
  /* choisirMode, RUN from agent-page.js's own lines: the old record's caps (10 a day, sell-loss 3) were in the fields */
  const src = (/function choisirMode\(\) \{[\s\S]*?\n\}/.exec(js) || [''])[0];
  const els = { day: { value: '10' }, sellLoss: { value: '3' }, gain: { value: '9' }, loss: { value: '15' }, cap: { value: '5' }, vol: { value: '20' }, pace: { value: '60' }, cost: { value: '1' }, vcSlip: { value: '1' }, vcInverse: { value: '300' }, risk: { checked: false }, sellLossNote: { textContent: 'x' } };
  let remis = 0;
  const VAULT = { defauts: V.VAULT_PANEL_DEFAULTS, remettreChamps: () => { remis++; }, peindre: () => {} };
  try {
    new Function('VAULT', '$', 'say', 'rendre', 'peindreCadence', 'st', 'MODE_', src + '; choisirMode();')(VAULT, (id) => els[id] || (els[id] = {}), (id, x) => { (els[id] = els[id] || {}).textContent = x; }, () => {}, () => {}, { s: { consentAt: 1, caps: { tradesParJour: 10 } } });
  } catch (e) { els.err = String(e); }
  t('(1) RUN choisirMode in 24/7: an old browser record\'s 10 a day / sell-loss 3 / stop 15 are replaced by 1000 / 8 / 11, then the vault puts its own back (remettreChamps)',
    els.day.value === '1000' && els.sellLoss.value === '8' && els.loss.value === '11' && els.gain.value === '9' && remis === 1 && els.risk.checked === false, JSON.stringify({ day: els.day.value, sl: els.sellLoss.value, err: els.err }));
}
t('(1) 24/7: the panel shows the fields as typed (limitesVue), never the old record\'s caps; "Trades today" is painted by the vault only; a grid change is never saved into the old record',
  /const limitesVue = \(\) => \(MODE === 'vault'/.test(js) && /const c = limitesVue\(\);/.test(js) && /if \(MODE !== 'vault'\) say\('vTrades'/.test(js)
  && /function limitesChangees\(\) \{ if \(!st\.s \|\| MODE === 'vault'\) return;/.test(js) && /const strategieCourante = \(\) => \(MODE !== 'vault' && st\.s \?/.test(js));
{
  const X = await page(existant({ perDay: 1440, cd: 120, stop: 1200 }), { regle: regle39, champs: { day: 10, sellLoss: 3, loss: 15 } });
  t('(1) an existing vault: its OWN caps read on chain go into the grid (1440 a day, a 2-minute pace, stop 12 %) and its signed rules into the sell fields (3 / 9)',
    X.$('day').value === '1440' && X.$('pace').value === '2' && X.$('loss').value === '12' && X.$('cap').value === '5' && X.$('vol').value === '20' && X.$('sellLoss').value === '3' && X.$('gain').value === '9',
    ['day', 'pace', 'loss', 'sellLoss', 'gain'].map((k) => k + '=' + X.$(k).value).join(' '));
  X.$('day').value = '500'; await X.v.lire();
  t('(1) …a refresh does not erase what the owner is typing (the grid is rewritten only when the vault\'s caps change on chain)', X.$('day').value === '500');
  X.fin();
}

/* ═════ (2) never two create() ═════ */
{
  const r1 = await V.vaultSurChaine({ request: async (m) => (m === 'eth_call' ? '0x' + wa(VAULT) : '0x6080'), factory: F, owner: USER, stock: STOCK, attendu: VAULT });
  const r2 = await V.vaultSurChaine({ request: async (m) => (m === 'eth_call' ? '0x' + wa(VAULT) : '0x'), factory: F, owner: USER, stock: STOCK, attendu: VAULT });
  const r3 = await V.vaultSurChaine({ request: async (m) => (m === 'eth_call' ? '0x' + wa(adr(0xbad)) : '0x6080'), factory: F, owner: USER, stock: STOCK, attendu: VAULT });
  const r4 = await V.vaultSurChaine({ request: async () => { throw new Error('rpc down'); }, factory: F, owner: USER, stock: STOCK, attendu: VAULT });
  t('(2) vaultSurChaine: code at the predicted address = exists; no code = none; predict() not the page\'s address, or unreadable = NOT known (nothing sent)',
    r1.existe === true && r1.vault === VAULT && r2.existe === false && r3.existe === null && r4.existe === null);
}
{
  /* the server says "no vault yet" (index lag) but the chain HAS the code: Start trading sends NO create */
  const X = await page(aucun, { chaine: { code: '0x6080' } });
  await X.v.lancer();
  t('(2) Phil\'s case: the server still says "no vault" but the code is on chain — Start trading sends NO create (0 transactions); it read predict + eth_getCode first',
    X.envois.length === 0 && X.ordre.includes('predict') && X.ordre.includes('getCode'), X.ordre.join(','));
  X.fin();
}
{
  /* the create is mined but the server keeps answering "no vault" for a while: a second press never sends a second create */
  const X = await page(aucun, { surEnvoi: (tx, etat) => { if (tx.to === F) etat.chaine.code = '0x'; /* the node the wallet reads is behind, too */ } });
  await X.v.lancer(); const apres1 = X.envois.length;
  await X.v.lancer(); await X.v.lancer();
  t('(2) a create sent is remembered (localStorage, by vault address): pressed again while neither the server nor the node sees it yet, NO second create',
    apres1 === 1 && X.envois.length === 1 && X.envois[0].to === F && [...X.store.keys()].some((k) => k === 'agent-vault-create-v1-' + VAULT), X.envois.length + ' ' + [...X.store.keys()].join(','));
  X.fin();
}
{
  /* single flight: two presses at once */
  const X = await page(aucun, { surEnvoi: (tx, etat) => { if (tx.to === F) { etat.chaine.code = '0x6080'; } } });
  await Promise.all([X.v.lancer(), X.v.lancer(), X.v.lancer()]);
  t('(2) single flight: three presses at once send ONE create', X.envois.filter((e) => e.to === F).length === 1, String(X.envois.length));
  X.fin();
}
t('(2) ONE create site in the page (creerUneFois), behind the chain read; the deposit still waits for P4 on a read vault',
  (pg.match(/calldata\.create\(/g) || []).length === 1 && /async function creerUneFois\(\)/.test(pg) && /const c = await codeSurChaine\(\);\n\s*if \(c\.existe === null\) throw new Error\(c\.why\);/.test(pg)
  && /if \(st\.p4 && st\.p4\.none\) await creerUneFois\(\);/.test(pg) && /\$\('vCreer'\)\.onclick = \(\) => action\(async \(\) => \{ await creerUneFois\(\); \}\);/.test(pg));

/* ═════ (3) the old browser agent's controls ═════ */
t('(3) 24/7: the old browser agent\'s Stop / Withdraw row is hidden; ONE line with its own Withdraw only while it holds funds; its wallet line in the header too',
  /\$\('actionsNav'\)\.hidden = !s \|\| coffre;/.test(js) && /const vieux = coffre && s \? vieuxFonds\(s\) : null;/.test(js) && /\$\('vieuxNav'\)\.hidden = !vieux;/.test(js)
  && /'An older agent wallet in this browser still holds ' \+ vieux \+ ':'/.test(js) && /\$\('adrAgent'\)\.hidden = !s \|\| coffre;/.test(js)
  && /<p class="note" id="vieuxNav" hidden><span id="vieuxNavTxt"><\/span> <button type="button" class="mini" id="vieuxRetirer">Withdraw it<\/button><\/p>/.test(html) && /\$\('vieuxRetirer'\)\.onclick = retirer;/.test(js));
{
  const src = (/function vieuxFonds\(s\) \{[\s\S]*?\n\}/.exec(js) || [''])[0];
  const f = (st) => new Function('st', src + '; return vieuxFonds({});')(st);
  t('(3) RUN vieuxFonds: an emptied old wallet (Phil\'s, 2026-11-22) says nothing; $4.20 left is said', f({ soldes: { usdc: '0' }, vue: null }) === null && f({ soldes: { usdc: '4200000' }, vue: null }) === '$4.20' && f({ soldes: null, vue: { valeur: 0 } }) === null);
}

/* ═════ (4) Restart next to Pause ═════ */
{
  const s = (x) => V.decodeState(etatMot(x));
  const p1 = { ok: true };
  const a = V.dashboardButtons(s({ status: 1 }), -12481, p1), b = V.dashboardButtons(s({ status: 2 }), -12481, p1), c = V.dashboardButtons(s({ status: 3 }), -12481, null), d = V.dashboardButtons(s({ status: 0 }), -12481, p1);
  t('(4) dashboardButtons: Running = Pause only; Paused + checks = Restart offered; Stopped without P1 = Restart shown, not offered, with why; Idle = neither (that is Start)',
    a.pause && !a.restart && !b.pause && b.restart && b.restartOk && c.restart && !c.restartOk && !!c.why && !d.pause && !d.restart);
}
{
  const X = await page(existant({ status: 2 }), { regle: regle39 });
  const vu = !X.$('vRelancer').hidden && X.$('vPause').hidden && !X.$('vRelancerCase').hidden;
  const off = X.$('vRelancer').disabled === true;
  await X.$('vRelancer').onclick(); const sansCase = X.envois.length;
  X.$('vRelancerRisk').checked = true; X.v.peindre();
  await X.$('vRelancer').onclick();
  t('(4) a Paused vault: Restart shows next to Withdraw all and Pause is hidden; off until its risk box is ticked; pressed without it nothing is sent; with it: ONE start() to the vault',
    vu && off && sansCase === 0 && X.envois.length === 1 && X.envois[0].to === VAULT && X.envois[0].data === V.calldata.start(), X.envois.length + ' ' + X.$('vEtat').textContent);
  X.fin();
  const Y = await page(existant({ status: 1 }), { regle: regle39 });
  t('(4) a Running vault: Pause shows, Restart hidden', Y.$('vPause').hidden === false && Y.$('vRelancer').hidden === true);
  Y.fin();
}

/* ═════ (5) Start and the dashboard's actions in view ═════ */
{
  const e4 = html.slice(html.indexOf('<div class="etape" id="etape4"'), html.indexOf('</section>', html.indexOf('id="etape4"')));
  const tb = html.slice(html.indexOf('<section class="carte" id="tableau"'), html.indexOf('</section>', html.indexOf('id="tableau"')));
  t('(5) step 4: the risk box and Start in ONE bar that sticks to the bottom of the screen; the dashboard: Pause / Restart / Withdraw all FIRST, before the stats',
    /<div class="barreStart" id="barreStart">\s*<label class="case"><input type="checkbox" id="risk">[\s\S]*?<button type="button" class="prim" id="start">Start<\/button>\s*<\/div>/.test(e4)
    && /\.barreStart\{position:sticky;bottom:0;/.test(html) && tb.indexOf('id="actions"') > 0 && tb.indexOf('id="actions"') < tb.indexOf('id="stats"') && tb.indexOf('id="vRelancer"') < tb.indexOf('id="stats"')
    && /p\.scrollIntoView\(\{ block: 'start' \}\)/.test(lire('agent-ux.js')));
}

/* ═════ (6) the 24/7 subtitle ═════ */
t('(6) vaultSubtitle: "Buys SPCXc for you, holds it, and sells at -8 % or +9 % (your signed rules), 24/7." — no take-profit: one rule',
  V.vaultSubtitle({ sym: 'SPCXc', sellLossPct: 8, takeProfitPct: 9 }) === 'Buys SPCXc for you, holds it, and sells at -8 % or +9 % (your signed rules), 24/7.'
  && V.vaultSubtitle({ sym: 'SPCXc', sellLossPct: 3, takeProfitPct: null }) === 'Buys SPCXc for you, holds it, and sells at -3 % (your signed rule), 24/7.'
  && !/page is open|TBLOCK|minute/.test(V.vaultSubtitle({ sym: 'SPCXc', sellLossPct: 8, takeProfitPct: 9 })));
t('(6) agent-page.js: in 24/7 the subtitle is the vault\'s (signed rules from the server, else the fields), never the Active copy of an old record',
  /sousTitreDe = \(cadence\) => \(MODE === 'vault' && VAULT && VAULT\.sousTitre \? VAULT\.sousTitre\(\{ sym: nom, \.\.\.regleVue\(\) \}\)/.test(js) && /function regleVue\(\) \{/.test(js)
  && /sousTitre: vaultSubtitle/.test(pg));

/* ═════ (7) Edit sell rules from the dashboard ═════ */
{
  const X = await page(existant({ status: 1 }), { regle: regle39 });
  const dit = X.$('vReglesVues').textContent;
  X.$('vReglesEditer').onclick();
  const montre = X.$('vReglesEdition').hidden === false && X.$('vSlEdit').value === '3' && X.$('vTpEdit').value === '9';
  X.$('vSlEdit').value = '9'; X.$('vTpEdit').value = '9';
  await X.$('vReglesSigner').onclick(); const refuse = X.signes.length === 0;
  X.$('vSlEdit').value = '8'; X.$('vTpEdit').value = '9';
  await X.$('vReglesSigner').onclick();
  const r = X.etat.regle || {};
  t('(7) Edit sell rules: the SAVED values shown (3 / 9); a sell-loss not 3 points under the 11 % stop is refused (nothing signed); 8 / 9 signed ONCE (a message, no transaction), read back, the sell fields follow',
    /sell at -3 % or \+9 %/.test(dit) && montre && refuse && X.signes.length === 1 && X.envois.length === 0 && r.sellLossPct === 8 && r.takeProfitPct === 9 && X.$('sellLoss').value === '8' && X.$('vReglesEdition').hidden === true,
    dit + ' | ' + JSON.stringify(r));
  X.fin();
}

/* ═════ (8) the guide tour ═════ */
{
  const G = await import('./guide-tour.js');
  const ids = G.TOUR_AGENT.flatMap((e) => (Array.isArray(e.cible) ? e.cible : [e.cible])).filter((s) => s.startsWith('#'));
  const absents = ids.filter((s) => !html.includes('id="' + s.slice(1) + '"'));
  const tout = G.TOUR_AGENT.map((e) => e.titre + ' ' + e.texte).join(' ');
  t('(8) the agent tour: every target exists in agent.html; Start in its bar, the dashboard actions, Restart, Edit sell rules, one create', absents.length === 0
    && G.TOUR_AGENT.some((e) => e.cible[0] === '#barreStart') && G.TOUR_AGENT.some((e) => e.cible[0] === '#vRegles') && /Restart/.test(tout) && /Edit sell rules/.test(tout) && /only once/.test(tout), absents.join(','));
}

/* ═════ (10) Claude 2026-11-23: the top figures count the 24/7 vaults; a stopped agent's decision is never "current"; no ghost-mode text; Sold ═════ */
{
  const AV = await import('./autonomous-vaults.js'), DB = await import('./autonomous-dashboard.js');
  const pools = new Map([[STOCK, { symbole: 'SPCXc', pool: POOL }]]);
  const v = AV.vaultView({ entry: { vault: VAULT, owner: USER, stock: STOCK, rules: regle39 }, raw: existant({ status: 1, value: 4.2e6 }), pools, factory: F });
  const vt = AV.vaultTotals([v]);
  const f = DB.totalsView({ agents: 1, running: 0, teams: 1, valueAgents: 1, valueUsd: 0, verifiedTrades: 0 }, vt);
  t('(10) Agents running now / In agent wallets now / Trades verified on chain include the 24/7 vault (1 running, its pool value, its 1 keeper Traded event)',
    f[0].value === '1' && /1 24\/7 vault \+ 0 in a browser, of 2 listed/.test(f[0].sub) && f[2].value === '$4.22' && f[3].value === '1' && /24\/7 vault/.test(f[3].sub), JSON.stringify(f));
  const seul = DB.totalsView(null, vt);
  t('(10) the figures show the vaults even when the browser-agent list did not answer', seul[0].value === '1' && seul[2].value === '$4.22' && seul[3].value === '1');
  const sans = DB.totalsView({ agents: 2, running: 1, valueAgents: 2, valueUsd: 3, verifiedTrades: 4 });
  t('(10) without vaults the figures are the browser agents\' (unchanged)', sans[0].value === '1' && sans[2].value === '$3.00' && sans[3].value === '4');
  const B = '0x' + 'b1'.repeat(20), A = '0x' + 'a1'.repeat(20), A2 = '0x' + 'a2'.repeat(20);
  const ghost = { at: Date.now() - 86400000, why: 'played in ghost mode: held', action: 'hold' };
  const arrete = DB.teamView({ block: B, sym: 'SPCXc', running: 0, agents: 1, members: [{ agent: A, status: 'away' }], lastDecision: { at: Date.now() - 86400000, why: 'bought $5 of SPCXc', action: 'buy' } });
  const ghostT = DB.teamView({ block: B, sym: 'SPCXc', running: 1, agents: 1, members: [{ agent: A, status: 'running' }], lastDecision: ghost });
  t('(10) a stopped / empty browser agent\'s last decision is labelled "Old agent, stopped", never shown as current; the ghost-mode text is never shown',
    arrete.decision && arrete.decision.why === 'Old agent, stopped' && arrete.decision.old === true && !/bought/.test(JSON.stringify(arrete.decision)) && ghostT.decision === null && DB.decisionView(ghost, Date.now()) === null, JSON.stringify(arrete.decision));
  const feed = DB.currentDecisions({ teams: [{ members: [{ agent: A, status: 'running' }, { agent: A2, status: 'away' }] }], recentDecisions: [{ agent: A, why: 'held' }, { agent: A2, why: 'bought' }] });
  t('(10) the decisions feed keeps only agents running now', feed.length === 1 && feed[0].agent === A);
  const sold = AV.vaultView({ entry: { vault: VAULT, owner: USER, stock: STOCK, rules: regle39 }, raw: existant({ status: 3, stock: 0, usdc: 4.3e6, value: 4.3e6 }, { logs: [started, traded, { ...traded, logIndex: '0x2', blockNumber: '0x11', transactionHash: '0x' + 'c9'.repeat(32), data: '0x' + w(0) + traded.data.slice(66) }] }), pools, factory: F });
  const paused = AV.vaultView({ entry: { vault: VAULT, owner: USER, stock: STOCK, rules: regle39 }, raw: existant({ status: 2 }), pools, factory: F });
  t('(10) one status of Running 24/7 / Paused / Stopped / Sold', paused && paused.statut === 'Paused' && sold && sold.statut === 'Sold', (sold && sold.statut) + ' ' + (paused && paused.statut));
  const app = lire('autonomous-dashboard.js');
  t('(10) the page paints the figures with the vault totals and the feed from currentDecisions', /totalsView\(state\.data \? state\.data\.totals : null, vt\)/.test(app) && /currentDecisions\(d\)/.test(app) && app.indexOf('const vstate') < app.indexOf('function paintFigures'));
}

/* ═════ (9) the public dashboard: the 24/7 vaults ═════ */
{
  const AV = await import('./autonomous-vaults.js');
  const pools = new Map([[STOCK, { symbole: 'SPCXc', pool: POOL }]]);
  const entry = { vault: VAULT, owner: USER, stock: STOCK, rules: regle39 };
  const v = AV.vaultView({ entry, raw: existant({ status: 1, value: 4.2e6 }), pools, factory: F });
  t('(9) a running 24/7 vault (P4 accepted): status, value at the POOL price (TWAP 4.20 moved from tick -12481 to the pool\'s -12533), P&L since its start, position and price paid, signed rules, stop, trades today, its trade linked to Basescan',
    !!v && v.statut === 'Running 24/7' && v.enCours && v.valueText === '$4.22' && v.priceSource === 'pool' && /^\+\$0\.22 · \+5\.5 %$/.test(v.pnlText) && /0\.029529 SPCXc · paid \$135\.4\d/.test(v.position)
    && v.rules === 'Sells at -3 % or +9 % · signed by its owner' && /Stops at \$3\.56/.test(v.stop) && v.tradesToday === '1 / 1000' && v.trades.length === 1 && v.trades[0].side === 'Buy' && v.trades[0].href === 'https://basescan.org/tx/' + tx1,
    JSON.stringify(v));
  const faux = AV.vaultView({ entry, raw: existant({}, { FACTORY: '0x' + wa(adr(0xf2)) }), pools, factory: F });
  const autre = AV.vaultView({ entry: { ...entry, vault: adr(0xdead) }, raw: existant(), pools, factory: F });
  t('(9) a vault NOT made by the app\'s factory, or listed at another address than its P4 one, is not shown as a vault', faux === null && autre === null);
  let appels = [];
  const r = await AV.readVaults({ fetchJson: async (u) => { appels.push(u); return u === '/api/agent-vault/list' ? { ok: true, vaults: [entry] } : existant(); }, pools, factory: F });
  t('(9) readVaults: the list, then ONE raw read per vault (the agent page\'s own route); totals: 1 vault, 1 running', r.ok && r.views.length === 1 && appels.length === 2 && appels[1] === '/api/agent-vault/read?owner=' + USER + '&stock=' + STOCK
    && AV.vaultTotals(r.views).running === 1 && AV.VAULT_REFRESH_MS >= 60000);
  const srv = lire('serveur-web.js'), dj = lire('autonomous-dashboard.js'), dh = lire('autonomous-dashboard.html');
  t('(9) the server lists the index\'s vaults + the signed rules (GET only, no signature, no message body), and serves autonomous-vaults.js; the page paints them first, text only',
    /if \(chemin === '\/api\/agent-vault\/list'\) \{/.test(srv) && /\(\(\{ strategy, sellLossPct, takeProfitPct, at \}\) => \(\{ strategy, sellLossPct, takeProfitPct, at \}\)\)/.test(srv) && /'autonomous-vaults\.js',/.test(srv)
    && dh.indexOf('id="vaultsZone"') > 0 && dh.indexOf('id="vaultsZone"') < dh.indexOf('id="board"') && /import\('\.\/autonomous-vaults\.js'\)/.test(dj) && !/innerHTML/.test(dj + lire('autonomous-vaults.js')));
}

/* 2026-11-23 (Phil's capture after Pause + Restart while holding SPCXc: no price paid, no sell lines): the page's price paid is the cost of
 *   what the vault holds, computed like the 24/7 server (rebuildSession cost / held), never reset by a Started event */
{
  const vp = lire('agent-vault-page.js');
  const bloc = vp.slice(vp.indexOf('the price paid: the COST OF WHAT IT HOLDS'), vp.indexOf("say('vPosition'"));
  t('vault price paid = session.cost / session.held (as the server), not reset at Started; a past next-trade time says "any minute"',
    /const tenu = st\.session \? Number\(st\.session\.held\) \/ 1e8 : 0, coutTenu = st\.session \? Number\(st\.session\.cost\) : 0;/.test(bloc)
    && /const moyen = tenu > 0 && coutTenu > 0 \? coutTenu \/ tenu : null;/.test(bloc) && !/paye = 0; recu = 0/.test(vp)
    && /'any minute \(it checks about every minute\)'/.test(vp));
}

console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
