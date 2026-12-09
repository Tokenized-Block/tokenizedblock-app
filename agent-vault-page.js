/* agent-vault-page.js -- the 24/7 mode of agent.html's ONE panel ("24/7, even when this page is closed"). Imported by agent-page.js ONLY when
 *   agent-vault-deploiement.js records the factory AND the page's stock is one of the 8 admitted; otherwise this file is never loaded.
 * What it does: reads the user's vault through the server's read route (raw answers), ACCEPTS it only under P4 (SPEC 11.3: address ==
 *   FACTORY.predict(user, stock), the CREATE2 address recomputed here, vault.FACTORY() == the factory, and every immutable as expected);
 *   rebuilds the session from the vault's own events; shows state() (next trade time, the measured flag); offers Create, Deposit, Start,
 *   Pause, Save limits, Withdraw USDC / stock / all — each one a transaction the USER's wallet signs (this page holds no key). Start is
 *   offered only after P1 (the pool's 6 h price against the outside Chainlink reference) and the start() guards (P2 AnchorMoved, LossLimit);
 *   the loss sentence of SPEC 11.1 and the restart warning (P5) are shown in the 24/7 area of the panel.
 * 2026-11-22 (owner: "you propose 2 screens, the users and I are lost; one panel that does all the auto trade"): this mode has NO grid of
 *   its own any more. Its limits are the page's ONE grid (budget, max per trade, trades a day, 24 h volume, stop %, one decision every
 *   N minutes) through agent-vault.js capsFromPanel, plus its two own settings under "Advanced (24/7 vault)" (slippage, seconds between
 *   a buy and a sell). The page's ONE "Start trading" button runs lancer() here (create -> deposit -> start, each step read back and
 *   checked before the next); the page's ONE risk box is read through deps.risque(). Pause and Withdraw all never ask for that box.
 * ROUND 7 (SPEC 11.3 P7; REVIEW7 R7-1, R7-2, R7-3, R7-5): the pace is the owner's setting, read from the fields as typed. The page
 *   STARTS at one trade an hour, 6 hours between a buy and a sell (it never proposes the contract's 60-second floors); a pace under one
 *   hour is the owner's own choice in the pace field, and it is said back (COPY.fastSaid). An existing vault's own limits are SHOWN
 *   (read on chain) and KEPT until its owner presses Save limits. Create and Save limits are REFUSED, with the reason, never clamped,
 *   when: a value is outside the contract's limits; the pace is faster than one trade an hour with a 24 h volume limit above what the
 *   loss limit is counted from; "Max per trade" is above 10 % of the pool's depth read now (or the depth was not read). The P7 sentence
 *   carries the owner's numbers, computed with the pool fee read now or the 1 % ceiling. A flag is shown when a Running vault's pool
 *   price is more than about 5 % from its reference.
 * Text from the server or a node is never written as HTML. */
import { COPY, STATUS, MAX_U64, USDC_VAULT, CL_FACTORY_AERODROME, calldata, checkP4, checkP1, checkStart, decodeState, decodeInt, decodeUint,
  rebuildSession, verifyTrade, usdPerStockAtTick, lossThreshold, cadenceP7, cadenceSentence, checkCadence, poolDepthUsdc, anchorAlert,
  capsFromPanel, capsSentence, sameCaps, strategyMessage, checkStrategy, holdExitTime, vaultSurChaine, panelFromCaps, dashboardButtons, VAULT_PANEL_DEFAULTS, vaultSubtitle } from './agent-vault.js';
import { enUnOuEtapes } from './lot-wallet.js';

const ADR = /^0x[0-9a-f]{40}$/;
const usd = (raw) => (Number(BigInt(raw)) / 1e6).toFixed(2);
const parts = (raw) => (Number(BigInt(raw)) / 1e8).toLocaleString('en-US', { maximumFractionDigits: 6 });
const quand = (sec) => (BigInt(sec) === MAX_U64 ? '—' : new Date(Number(sec) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');
/* the page's ONE grid (agent.html "Its limits") and the two settings of "Advanced (24/7 vault)" */
const CHAMPS_PANNEAU = ['budget', 'cap', 'day', 'vol', 'loss', 'pace'];
const CHAMPS_VAULT = ['vcSlip', 'vcInverse'];

/**
 * deps: { $, stock, sym, pool, tickSpacing, factory, keeperAttendu, eth, connecter, compte (() => account or null), note,
 *         risque (() => true when the page's ONE risk box is ticked for the 24/7 sentence), repeindre (called after each paint: the
 *         page's own buttons follow) }
 * -> { lire, lancer (the page's "Start trading" in 24/7 mode), peindre, etat (() => what the page's buttons need), textes }
 */
export function monterVault(deps) {
  const { $, stock, sym, pool, tickSpacing, factory, keeperAttendu, eth, connecter, compte, note } = deps;
  const risque = typeof deps.risque === 'function' ? deps.risque : () => false;
  const repeindre = typeof deps.repeindre === 'function' ? deps.repeindre : () => {};
  /* the waits between two chain reads (a test passes an instant one) */
  const attendre = typeof deps.attendre === 'function' ? deps.attendre : (ms) => new Promise((o) => setTimeout(o, ms));
  const st = { lu: null, s: null, p4: null, session: null, root: 0, p1: null, occupe: false, verifies: new Map(), capsVus: null,
    vue: { existe: false, enCours: false, statut: null, autoOff: true, occupe: false } };
  const say = (id, t) => { $(id).textContent = t; };
  say('vIntro', COPY.intro); say('vServeur', COPY.server); say('vPerte', COPY.loss); say('vLimites', COPY.limits); say('vProprio', COPY.ownerOnly); say('vRatchet', COPY.ratchet); say('vRetraitNote', COPY.withdrawNote);
  say('vCadenceDefaut', COPY.cadenceDefault); say('vRapideDit', COPY.fastSaid);
  if ($('vRegleSigne')) say('vRegleSigne', COPY.holdSign);
  if ($('vRelancerRiskTxt')) say('vRelancerRiskTxt', COPY.risk);
  if ($('vRelancerRisk') && typeof $('vRelancerRisk').addEventListener === 'function') $('vRelancerRisk').addEventListener('change', () => rendre());
  $('vNonCouvert').textContent = '';
  for (const l of COPY.notCovered) { const li = document.createElement('li'); li.textContent = l; $('vNonCouvert').append(li); }

  /* a field AS TYPED: an empty or non-numeric field gives NaN, which checkCadence refuses (nothing is clamped, no field is rewritten) */
  const champ = (id) => { const el = $(id); const t = el && el.value !== undefined ? String(el.value).trim() : ''; return t === '' ? NaN : Number(t); };
  /* what the loss limit is counted from: the vault's own reference; before a first start, what it holds; before a deposit, the budget typed */
  function baseRef() {
    const s = st.s;
    if (s && s.base > 0n) return s.base;
    if (s && s.usdcBalance > 0n) return s.usdcBalance;
    const m = champ('budget');
    return Number.isFinite(m) && m > 0 ? BigInt(Math.round(m)) * 1000000n : 0n;
  }
  /* the limits this mode would sign: the page's ONE grid + the two advanced settings (agent-vault.js capsFromPanel: as typed, with the two
   *   contract rules applied and said). -> { caps, deposit, fast, said } */
  function panneau() {
    return capsFromPanel({ budget: champ('budget'), perTrade: champ('cap'), tradesPerDay: champ('day'), volume24h: champ('vol'), stopLossPct: champ('loss'), paceMin: champ('pace'),
      slippagePct: champ('vcSlip'), reverseDelay: champ('vcInverse'), refUsdc: baseRef() });
  }
  /* an existing vault's two OWN settings (slippage, wait between a buy and a sell) are put in the advanced fields when they are first
   *   read and when they CHANGE on chain, never on every refresh (a refresh must not erase what the owner is typing). Its other limits
   *   are never written into the page's grid (it is also the browser agent's): they are SAID next to it (COPY.vaultLimits). */
  /* 2026-11-23 (mission #8, Phil's live test: the panel showed an OLD browser agent's 10 trades a day and 3 % sell-loss): in 24/7 mode the
   *   panel IS the vault's. An existing vault's OWN limits, read on chain, go into the whole grid (per trade, trades a day, 24 h volume, stop,
   *   pace, slippage, wait) — still only when first read and when they change on chain, never on every refresh. */
  function capsDansChamps(c) {
    const cle = [c.perTradeUsdc, c.volume24hUsdc, c.tradesPerDay, c.stopLossBps, c.cooldown, c.slippageBps, c.reverseDelay].map(String).join('|');
    if (st.capsVus === cle) return;
    st.capsVus = cle;
    const v = panelFromCaps(c);
    for (const [id, x] of Object.entries(v)) if ($(id) && Number.isFinite(x)) $(id).value = String(x);
  }
  /* the sell rules the server holds for this vault (signed by its owner) go into "Sell if it drops" / "Take profit at", once per change */
  function regleDansChamps(r) {
    if (!r || r.strategy !== 'hold') return;
    const cle = [r.sellLossPct, r.takeProfitPct, r.at].map(String).join('|');
    if (st.reglesVues === cle) return;
    st.reglesVues = cle;
    if ($('sellLoss')) $('sellLoss').value = String(r.sellLossPct);
    if ($('gain')) $('gain').value = r.takeProfitPct === null ? '' : String(r.takeProfitPct);
  }
  /* the pool's fee and depth from the read route (raw words), ONLY when that route names the pool this page was mounted for */
  function poolLu() {
    const r = st.lu, out = { feePpm: null, depth: null };
    if (!r) return out;
    if (String(r.pool || '').toLowerCase() !== String(pool).toLowerCase()) return out;
    try { out.feePpm = Number(decodeUint(r.poolFee)); } catch (_) { out.feePpm = null; }
    try {
      const tick = st.s && st.s.longPriced ? st.s.longTwapTick : Number(decodeInt(r.poolSlot0, 1));
      out.depth = poolDepthUsdc(decodeUint(r.poolLiquidity), tick);
    } catch (_) { out.depth = null; }
    return out;
  }
  /* the limits as typed, judged: { caps, check: { ok, why, fast }, p7, said, deposit }. A pace under one hour is allowed because the
   *   owner typed it in the pace field (it is said back, COPY.fastSaid); the volume rule that goes with it is still checked. */
  function cadence() {
    const x = panneau(), c = x.caps, p = poolLu();
    if (!c) return { caps: null, check: { ok: false, why: ['enter a number in every limit'], fast: false }, p7: null, said: [], deposit: x.deposit };
    let check = checkCadence({ caps: c, baseUsdc: baseRef(), depthUsdc: p.depth, fastAllowed: x.fast });
    /* 2026-11-23 (Claude's review): Create and Save limits are refused too while the stop is not 3 points over the sell-loss typed */
    const g = checkStrategy(regleChamps(), Number(c.stopLossBps));
    if (!g.ok) check = { ...check, ok: false, why: [...(check.why || []), g.why] };
    let p7 = null;
    try { if (Number.isInteger(c.cooldown) && c.cooldown > 0 && Number.isFinite(c.tradesPerDay) && Number.isFinite(c.slippageBps) && Number.isFinite(c.stopLossBps)) p7 = cadenceP7({ baseUsdc: baseRef(), caps: c, feePpm: p.feePpm }); } catch (_) { p7 = null; }
    return { caps: c, check, p7, said: x.said, deposit: x.deposit };
  }

  /* ── one transaction the user's wallet signs, waited for ── */
  async function signer(to, data, quoi) {
    if (!eth()) throw new Error('no browser wallet');
    const chain = String(await eth().request({ method: 'eth_chainId' })).toLowerCase();
    if (chain !== '0x2105') throw new Error('your wallet is not on Base: nothing sent');
    const h = await eth().request({ method: 'eth_sendTransaction', params: [{ from: compte(), to, data, value: '0x0' }] });
    note(quoi + ' sent ', { tx: h });
    for (let k = 0; k < 90; k++) {
      const rc = await eth().request({ method: 'eth_getTransactionReceipt', params: [h] }).catch(() => null);
      if (rc) { if (rc.status !== '0x1') throw new Error(quoi + ' failed on chain'); note({ b: quoi + ' done' }); return rc; }
      await new Promise((o) => setTimeout(o, 2000));
    }
    throw new Error('no receipt after 3 minutes: check it on Basescan before pressing again');
  }
  async function action(fn) {
    if (st.occupe) return;
    st.occupe = true; rendre();
    let erreur = null;
    try { if (!compte()) await connecter(); if (compte()) await fn(); }
    catch (e) { erreur = 'Not done: ' + String((e && e.message) || e).slice(0, 160); say('vEtat', erreur); }
    /* 2026-11-22 (bench): the read after the action repainted vEtat and ERASED the reason a step was not done; it is said again after it */
    finally { st.occupe = false; await lire(); if (erreur) say('vEtat', erreur); }
  }

  /* ── reads ── */
  async function lire() {
    const a = compte();
    if (!a) { st.lu = null; say('vEtat', 'Connect your wallet to see your vault.'); rendre(); return; }
    let r = null;
    try { r = await fetch('/api/agent-vault/read?owner=' + a + '&stock=' + stock, { cache: 'no-store' }).then((x) => x.json()); } catch (_) { r = null; }
    if (!r || !r.ok) { say('vEtat', 'Your vault could not be read right now' + (r && r.why ? ' (' + String(r.why).slice(0, 100) + ')' : '') + '. Nothing was sent.'); rendre(); return; }
    st.lu = r;
    st.p4 = checkP4(r, { factory, user: a, stock, usdc: USDC_VAULT, clFactory: CL_FACTORY_AERODROME, pool });
    st.s = null; st.session = null;
    if (st.p4.ok) {
      try { st.s = decodeState(r.state); st.root = decodeInt(r.rootAnchor); } catch (_) { st.s = null; }
      st.session = rebuildSession(r.logs, { vault: st.p4.vault, stock, usdc: USDC_VAULT });
      if (st.s) capsDansChamps(st.s.caps);
      /* P1: the outside reference, read only when a Start could be offered */
      if (st.s && st.s.status !== 1) {
        try { const ref = await fetch('/api/actions/reference/' + stock, { cache: 'no-store' }).then((x) => x.json()); st.p1 = checkP1({ longPriced: st.s.longPriced, longTwapTick: st.s.longTwapTick, reference: ref }); }
        catch (_) { st.p1 = { ok: false, why: 'the outside reference price was not read: Start is not offered now' }; }
      }
      void verifier();
    }
    let k = null; try { k = await fetch('/api/agent-vault/status', { cache: 'no-store' }).then((x) => x.json()); } catch (_) { k = null; }
    st.keeper = k && k.ok ? k.keeper : null;
    /* 2026-12-03: its buys wait for gas: said, with where to add it (a sale or a stop never waits) */
    let f = null; try { f = await fetch('/api/family-gas?who=' + a, { cache: 'no-store' }).then((x) => x.json()); } catch (_) { f = null; }
    st.gaz = f && f.ok && f.live && f.wait ? ' Its next buys wait: ' + f.wait.why + '. Add gas on the Spore page, under Family gas.' : '';
    await lireRegle();
    rendre();
  }
  /* ── 2026-11-23 (Phil): the sell rules (Buy and hold) the owner's wallet signed, as the SERVER holds them (read back, never assumed) ── */
  async function lireRegle() {
    st.regle = undefined;
    if (!(st.p4 && st.p4.ok)) return;
    let x = null; try { x = await fetch('/api/agent-vault/strategy?vault=' + st.p4.vault, { cache: 'no-store' }).then((y) => y.json()); } catch (_) { x = null; }
    st.regle = x && x.ok ? (x.rules || null) : undefined;
    regleDansChamps(st.regle);
  }
  /* the sell-loss and take-profit fields of the panel, as typed (empty take-profit = none) */
  function regleChamps() {
    const t = (id) => ($(id) ? String($(id).value).trim() : '');
    return { strategy: 'hold', sellLossPct: t('sellLoss') === '' ? null : Number(t('sellLoss')), takeProfitPct: t('gain') === '' ? null : Number(t('gain')) };
  }
  const memeRegle = (a, b) => !!a && !!b && a.strategy === b.strategy && Number(a.sellLossPct) === Number(b.sellLossPct) && (a.takeProfitPct === null ? b.takeProfitPct === null : Number(a.takeProfitPct) === Number(b.takeProfitPct));
  /* the owner's wallet signs the rules (personal_sign: a message, no transaction), the page posts them, and reads them back. `siChange`:
   *   nothing is asked when the server already holds exactly these rules. Refused by the wallet or the server = nothing more is sent. */
  async function signerRegle({ siChange = false, regle = null } = {}) {
    if (!(st.p4 && st.p4.ok && st.s)) throw new Error('your vault is not read yet: nothing signed');
    const r = regle || regleChamps();
    const c = checkStrategy(r, st.s.caps.stopLossBps);
    if (!c.ok) throw new Error('sell rules not saved: ' + c.why);
    if (siChange && memeRegle(st.regle, r)) return false;
    const message = strategyMessage({ vault: st.p4.vault, strategy: 'hold', sellLossPct: r.sellLossPct, takeProfitPct: r.takeProfitPct, at: Date.now() });
    const hex = '0x' + [...new TextEncoder().encode(message)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const signature = await eth().request({ method: 'personal_sign', params: [hex, compte()] });
    const x = await fetch('/api/agent-vault/strategy', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, signature }) }).then((y) => y.json()).catch(() => null);
    if (!x || !x.ok) throw new Error('our server did not save the sell rules' + (x && x.why ? ' (' + String(x.why).slice(0, 120) + ')' : '') + ': nothing more was sent');
    note({ b: 'Sell rules saved' });
    await lireRegle();
    return true;
  }
  /* what the server holds, in words (COPY.holdRules / holdUnsigned / holdUnread) */
  function texteRegle() {
    const r = st.regle;
    if (r === undefined) return COPY.holdUnread;
    if (!r || r.strategy !== 'hold') return COPY.holdUnsigned;
    return COPY.holdRules.replace('{loss}', String(r.sellLossPct)).replace('{gain}', r.takeProfitPct === null ? '' : COPY.holdGain.replace('{gain}', String(r.takeProfitPct)))
      .replace('{when}', new Date(Number(r.at)).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');
  }
  /* each trade against its brain, replayed on the record the server kept (never shown as proof when it was not kept) */
  async function verifier() {
    for (const t of (st.session ? st.session.trades : []).slice(-20)) {
      if (st.verifies.has(t.decisionHash)) continue;
      let rec = null; try { const x = await fetch('/api/agent-vault/decision/' + t.decisionHash, { cache: 'no-store' }).then((y) => y.json()); rec = x && x.ok ? x : null; } catch (_) { rec = null; }
      st.verifies.set(t.decisionHash, verifyTrade(t, rec));
    }
    rendre();
  }

  /* ── paint (text only). After each paint the page's own buttons follow (deps.repeindre): its ONE Start trading, its Pause / Withdraw row ── */
  function rendre() { try { peindre(); } finally { try { repeindre(); } catch (_) { /* the page's own paint never breaks this one */ } } }
  function peindre() {
    const a = compte(), r = st.lu, s = st.s, p4 = st.p4;
    const exist = !!(p4 && p4.ok && s), aucun = !!(p4 && p4.none);
    /* what the page's ONE Start trading button reads: off while busy or until the risk box is ticked; not connected, or not read yet,
     *   a press connects and reads first (lancer() refuses, with why, when the vault cannot be read) */
    st.vue = { existe: exist, enCours: false, statut: null, occupe: st.occupe, autoOff: st.occupe || !risque() };
    if ($('stratVault')) say('stratVault', exist ? texteRegle() : 'Buy and hold, 24/7: your wallet signs your sell rules when the vault starts. ' + COPY.holdDefaults);
    if ($('vRegleSauver')) $('vRegleSauver').disabled = !exist || st.occupe;
    for (const id of ['vCreer', 'vDeposer', 'vLimitesSauver', 'vStart', 'vPause', 'vRetirerUsdc', 'vRetirerStock', 'vRetirerTout']) $(id).disabled = true;
    if ($('vRelancer')) { $('vRelancer').hidden = true; $('vRelancerCase').hidden = true; }
    $('vRestart').hidden = true; say('vStartPourquoi', ''); say('vLimitesVault', '');
    /* the pace as typed: the P7 sentence with these numbers, and why Create / Save limits is refused when it is */
    const cad = cadence();
    say('vDepuis', COPY.fromAbove + (cad.said.length ? ' ' + cad.said.join(' ') : ''));
    say('vCadence', cad.p7 ? cadenceSentence(cad.p7) : '');
    /* 2026-11-23 (Claude's review): how long selling everything takes at these limits, and the stop's 3-point gap over the sell-loss */
    if ($('vSortie')) {
      let pc = null; try { pc = panneau(); } catch (_) { pc = null; }
      const c = s && s.caps ? s.caps : (pc && pc.caps ? pc.caps : null); /* a vault that exists: ITS limits; before it: the panel's */
      const val = s && s.base > 0n ? Number(s.base) / 1e6 : champ('budget');
      const ex = c ? holdExitTime({ valueUsdc: val, perTradeUsdc: Number(c.perTradeUsdc) / 1e6, cooldown: c.cooldown, reverseDelay: c.reverseDelay }) : null;
      const g = c ? checkStrategy(regleChamps(), Number(c.stopLossBps)) : { ok: true };
      say('vSortie', (ex ? ex.text : '') + (g.ok ? '' : ' ' + COPY.holdStopGap + ' Now: ' + g.why + '.'));
    }
    $('vRapideDit').hidden = !cad.check.fast;
    /* before the vault and its pool are read (no wallet connected yet), "the pool's depth could not be read" would be said of a read
     *   that was not made: the refusal still holds (nothing is offered), its sentence waits for the read */
    $('vCadencePourquoi').hidden = cad.check.ok || !r;
    say('vCadencePourquoi', cad.check.ok ? '' : 'These limits cannot be saved: ' + cad.check.why.join('; ') + '.');
    /* R7-3: the pool price far from the reference of a vault that is trading */
    const al = anchorAlert(s);
    $('vAlerte').hidden = !al.alert;
    say('vAlerte', al.alert ? COPY.priceAlert.replace('{pct}', (Math.abs(Math.pow(1.0001, al.ticks) - 1) * 100).toFixed(1)).replace('{usd}', usdPerStockAtTick(s.anchorTick).toFixed(2)) : '');
    if (!r) { rendreSession(); return; }
    if (!exist && !aucun) { st.vue.autoOff = true; say('vEtat', 'This vault is not accepted: ' + (p4 ? p4.why : 'not read') + '. Nothing is offered on it.'); rendreSession(); return; }
    say('vAdresse', 'Your vault: ' + (p4.vault || '') + (exist ? '' : ' (not created yet)'));
    if (aucun) {
      say('vEtat', 'No vault yet for ' + sym + '. ' + COPY.autoHint);
      $('vCreer').disabled = st.occupe || !risque() || !cad.check.ok;
      st.vue.autoOff = $('vCreer').disabled;
      say('vVal', '—'); say('vStatut', 'None'); say('vProchain', '—'); say('vJour', '—');
      rendreSession(); return;
    }
    /* the vault, accepted */
    const statut = STATUS[s.status] || '?';
    st.vue.enCours = s.status === 1; st.vue.statut = statut === 'Running' ? 'Trading' : statut;
    say('vStatut', statut === 'Running' ? 'Trading' : statut);
    say('vVal', s.priced ? '$' + usd(s.valueAtTwap) : 'not measured');
    say('vProchain', s.status === 1 ? quand(s.nextTradeAt < s.nextReverseAt ? s.nextTradeAt : s.nextReverseAt) : '—');
    say('vJour', String(s.tradesToday) + ' / ' + String(s.caps.tradesPerDay));
    peindreTableau(s, statut);
    /* its OWN limits, read on chain — and, when the page's grid says something else, that it keeps its own until Save limits */
    say('vLimitesVault', COPY.vaultLimits.replace('{now}', capsSentence(s.caps)) + (cad.caps && cad.check.ok && !sameCaps(cad.caps, s.caps) ? COPY.vaultLimitsDiffer.replace('{panel}', capsSentence(cad.caps)) : ''));
    const serveur = st.keeper && st.keeper.etat === 'ON' && !st.keeper.gasBas;
    const parQui = s.keeper === '0x0000000000000000000000000000000000000000' ? 'no server is allowed to trade it'
      : ADR.test(String(keeperAttendu || '')) && s.keeper === String(keeperAttendu).toLowerCase() ? (serveur ? 'our server applies your signed rules at the pace you set (it can never withdraw)' :'our server is not trading right now' + (st.keeper && st.keeper.gasBas ? ' (it is out of gas)' : '') + ': your money stays in your vault, and you can withdraw at any time')
      : 'another address is allowed to trade it';
    say('vEtat', statut + (st.gaz || '') + ' · ' + usd(s.usdcBalance) + ' USDC and ' + parts(s.stockBalance) + ' ' + sym + ' in it · loss limit at $' + usd(lossThreshold(s)) + ' (your reference $' + usd(s.base) + ') · ' + parQui
      + (s.priced ? '' : ' · its value is not measured right now (the pool\'s price did not read)'));
    const proprio = !!a; /* P4 already proved OWNER() == this wallet */
    $('vDeposer').disabled = st.occupe || !risque();
    $('vLimitesSauver').disabled = st.occupe || !cad.check.ok;
    $('vPause').disabled = st.occupe || s.status !== 1;
    /* mission #8: Pause while Running, Restart (with its own risk tick) when Paused / Stopped — never a dead button */
    const bt = dashboardButtons(s, st.root, st.p1);
    $('vPause').hidden = !bt.pause;
    if ($('vRelancer')) {
      $('vRelancer').hidden = !bt.restart; $('vRelancerCase').hidden = !bt.restart;
      $('vRelancer').disabled = st.occupe || !bt.restartOk || !($('vRelancerRisk') && $('vRelancerRisk').checked);
      say('vRelancerPourquoi', bt.restart ? (bt.why || '') + (checkStart(s, st.root).holdsStock ? (bt.why ? ' ' : '') + COPY.restart : '') : '');
    }
    if ($('vReglesVues')) {
      const rr = st.regle && st.regle.strategy === 'hold' ? st.regle : null;
      say('vReglesVues', rr ? 'Your signed sell rules: sell at -' + rr.sellLossPct + ' %' + (rr.takeProfitPct === null ? '' : ' or +' + rr.takeProfitPct + ' %') + ' from the price paid.' : st.regle === undefined ? COPY.holdUnread : COPY.holdUnsigned);
      $('vReglesEditer').disabled = st.occupe;
      if ($('vReglesSigner')) $('vReglesSigner').disabled = st.occupe;
    }
    /* withdraw: ALWAYS offered on an accepted vault (any status, with or without our server) */
    $('vRetirerUsdc').disabled = st.occupe || s.usdcBalance === 0n;
    $('vRetirerStock').disabled = st.occupe || s.stockBalance === 0n;
    $('vRetirerTout').disabled = st.occupe || (s.usdcBalance === 0n && s.stockBalance === 0n);
    /* start: the start() guards (P2, loss limit), then P1 */
    const g = checkStart(s, st.root);
    if (g.holdsStock && s.status !== 1) {
      $('vRestart').hidden = false;
      say('vRestart', COPY.restart + (s.anchored ? ' Your last start without stock was at about $' + usdPerStockAtTick(st.root).toFixed(2) + ' per ' + sym + '.' : ''));
    }
    if (!g.ok) say('vStartPourquoi', g.why);
    else if (!st.p1 || !st.p1.ok) say('vStartPourquoi', (st.p1 && st.p1.why) || 'checking the price against the outside reference…');
    else say('vStartPourquoi', 'The pool\'s price ($' + st.p1.poolUsd.toFixed(2) + ') is within ' + (Math.abs(st.p1.ecartBps) / 100).toFixed(2) + ' % of the outside reference ($' + st.p1.refUsd.toFixed(2) + ').');
    $('vStart').disabled = st.occupe || !proprio || !g.ok || !(st.p1 && st.p1.ok) || !risque();
    /* the one-button path: still offered on a vault that exists and is not trading (it deposits if empty, then starts) */
    st.vue.autoOff = st.occupe || !proprio || s.status === 1 || !risque() || (s.usdcBalance === 0n && s.stockBalance === 0n ? false : !(g.ok && st.p1 && st.p1.ok));
    rendreSession();
  }
  /* the page's dashboard (mission UX #5): value, result since the last start, position and price paid, next check — from the vault's own
   *   state and record (text only). What the page's chart needs goes into st.vue (moyen, sl, tp: the sell rules the SERVER holds). */
  function peindreTableau(s, statut) {
    if (!$('vPosition')) return;
    const val = s.priced ? Number(s.valueAtTwap) / 1e6 : null, base = s.base > 0n ? Number(s.base) / 1e6 : null;
    say('vValeur', val === null ? 'not measured' : '$' + val.toFixed(2));
    const d = val !== null && base ? val - base : null;
    say('vResultat', d === null ? '—' : (d >= 0 ? '+$' : '-$') + Math.abs(d).toFixed(2) + ' · ' + (d >= 0 ? '+' : '') + ((val / base - 1) * 100).toFixed(1) + ' %');
    /* the price paid: the COST OF WHAT IT HOLDS, exactly as the 24/7 server computes it (rebuildSession: buys add their USDC, sells and
     *   stock withdrawals take their share off) — 2026-11-23 (Phil's capture): it was reset at every Started, so a Pause + Restart while
     *   holding stock lost the price paid and the sell lines; the server never reset it */
    let vendu = false;
    for (const e of (st.session ? st.session.events : [])) {
      if (e.name === 'Started') vendu = false;
      else if (e.name === 'Traded' && !e.buy) vendu = true;
    }
    const tenu = st.session ? Number(st.session.held) / 1e8 : 0, coutTenu = st.session ? Number(st.session.cost) : 0;
    const moyen = tenu > 0 && coutTenu > 0 ? coutTenu / tenu : null;
    say('vPosition', s.stockBalance > 0n ? parts(s.stockBalance) + ' ' + sym + (moyen ? ' · paid $' + moyen.toFixed(2) : '') : 'Only USDC');
    /* the next moment a trade is allowed; already past = it may trade at the next check (the server looks about every minute) */
    { const t = s.nextTradeAt < s.nextReverseAt ? s.nextTradeAt : s.nextReverseAt;
      say('vProchainCheck', s.status !== 1 ? '—' : Number(t) * 1000 <= Date.now() ? 'any minute (it checks about every minute)' : quand(t)); }
    say('vTrades', String(s.tradesToday) + ' / ' + String(s.caps.tradesPerDay));
    const r = st.regle && st.regle.strategy === 'hold' ? st.regle : null;
    st.vue = { ...st.vue, moyen, sl: r ? Number(r.sellLossPct) : null, tp: r && r.takeProfitPct !== null ? Number(r.takeProfitPct) : null,
      vendu: statut === 'Running' && vendu && s.stockBalance === 0n };
  }
  function rendreSession() {
    const box = $('vSession'); box.textContent = '';
    const ses = st.session;
    if (!ses) return;
    const titre = document.createElement('p'); titre.className = 'note';
    titre.textContent = 'From your vault\'s own record: deposited $' + usd(ses.deposited) + ', withdrawn $' + usd(ses.withdrawnUsdc) + ' and ' + parts(ses.withdrawnStock) + ' ' + sym + ', ' + ses.trades.length + ' trade(s).'
      + (st.lu && st.lu.indexAjour === false ? ' (the server is still reading its history: recent events may be missing)' : '');
    box.append(titre);
    for (const e of ses.events.slice(-30).reverse()) {
      const d = document.createElement('div'); d.className = 'note';
      const quoi = e.name === 'Traded' ? (e.buy ? 'Bought ' + parts(e.amountOut) + ' ' + sym + ' for $' + usd(e.amountIn) : 'Sold ' + parts(e.amountIn) + ' ' + sym + ' for $' + usd(e.amountOut))
        : e.name === 'Deposited' ? 'Deposited $' + usd(e.amount) : e.name === 'Started' ? 'Started (reference $' + usd(e.base) + ')' : e.name === 'Paused' ? 'Paused'
        : e.name === 'Stopped' ? 'Stopped' + (e.reason === 'LOSS' ? ' by your loss limit (value $' + usd(e.value) + ')' : e.reason === 'OWNER' ? ' (everything withdrawn)' : ' (a withdrawal while its price did not read)')
        : e.name === 'Withdrawn' ? 'Withdrawn ' + (e.token === USDC_VAULT ? '$' + usd(e.amount) : parts(e.amount) + ' ' + sym) + (e.ok ? '' : ' — REFUSED by the token')
        : e.name === 'CapsSet' ? 'Limits saved' : e.name === 'KeeperSet' ? 'Trading permission changed' : e.name;
      const v = e.name === 'Traded' ? st.verifies.get(e.decisionHash) : null;
      d.textContent = (e.time ? new Date(e.time * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'block ' + e.blockNumber) + ' · ' + quoi
        + (v ? (v.verdict === 'MATCH' ? ' · matches its brain' : v.verdict === 'MISMATCH' ? ' · does NOT match its brain: ' + v.why : ' · not checkable: ' + v.why) : '');
      if (/^0x[0-9a-f]{64}$/.test(e.txHash)) { const l = document.createElement('a'); l.href = 'https://basescan.org/tx/' + e.txHash; l.target = '_blank'; l.rel = 'noopener'; l.textContent = ' ↗'; d.append(l); }
      box.append(d);
    }
  }

  /* ── the user's actions: every one a transaction their wallet signs ── */
  /* typing a limit in the page's grid, or one of the two advanced settings, re-judges the pace at once (the risk box and the mode are the
   *   page's: it calls peindre() when they change) */
  for (const id of [...CHAMPS_PANNEAU, ...CHAMPS_VAULT]) { const el = $(id); if (el && typeof el.addEventListener === 'function') el.addEventListener('input', rendre); }
  /* the limits to sign: judged again at the press (never the fields of a moment ago); refused = nothing is offered to the wallet */
  const capsASigner = () => { const cad = cadence(); if (!cad.check.ok || !cad.caps) throw new Error(cad.check.why[0] || 'these limits cannot be saved'); return cad.caps; };
  /* 2026-11-23 (mission #8, Phil's live test: a SECOND create() 24 s after the first, mined, 0 logs, gas lost): create() is sent at most
   *   ONCE per vault address. The server said "no vault yet" — never trusted alone: the chain is read first through the user's wallet
   *   (the factory's predict() and eth_getCode at that address: vaultSurChaine). Code there = no create. A create already sent from this
   *   browser (kept in localStorage with its address) is never sent again. After the create, the CHAIN is read until the code is there,
   *   then the server read, before any deposit. Returns true when the vault exists on chain. */
  const CLE_CREATE = 'agent-vault-create-v1-';
  const createDejaEnvoye = (v) => { try { return !!localStorage.getItem(CLE_CREATE + v); } catch (_) { return false; } };
  async function codeSurChaine() {
    const req = (method, params) => eth().request({ method, params });
    return vaultSurChaine({ request: req, factory, owner: compte(), stock, attendu: st.p4 && st.p4.vault });
  }
  async function attendreServeur(n = 6) {
    for (let k = 0; k < n && !(st.p4 && st.p4.ok && st.s); k++) { await attendre(5000); await lire(); }
  }
  async function creerUneFois() {
    if (!(st.p4 && st.p4.none && st.p4.vault)) return false;
    const v = String(st.p4.vault).toLowerCase();
    const c = await codeSurChaine();
    if (c.existe === null) throw new Error(c.why);
    if (c.existe || createDejaEnvoye(v) || st.createEnvoye === v) {
      note({ b: 'Your vault already exists on chain' }, ': no second create is sent. Waiting for our server to read it…');
      await attendreServeur();
      if (!(st.p4 && st.p4.ok && st.s)) throw new Error('your vault exists on chain but our server has not read it yet: press Start again in a minute (nothing more was sent)');
      return true;
    }
    const caps = capsASigner();
    st.createEnvoye = v;
    try { localStorage.setItem(CLE_CREATE + v, String(Date.now())); } catch (_) { /* the memory above still holds for this page */ }
    try { await signer(factory, calldata.create(stock, tickSpacing, caps), 'Create vault'); }
    catch (e) {
      /* refused by the wallet, or reverted: no vault was made, a create may be offered again. No receipt yet: it may still be mined — kept. */
      if (!/no receipt/.test(String((e && e.message) || e))) { st.createEnvoye = null; try { localStorage.removeItem(CLE_CREATE + v); } catch (_) { /* nothing kept */ } }
      throw e;
    }
    for (let k = 0; k < 5; k++) { const x = await codeSurChaine(); if (x.existe) break; await attendre(2000); }
    await lire();
    await attendreServeur();
    return true;
  }
  $('vCreer').onclick = () => action(async () => { await creerUneFois(); });
  /* a deposit only into a vault ACCEPTED by P4 (its code read at the predicted address): never USDC sent to an address with no code yet
   *   (fork simulation 2026-11-22: a deposit to the predicted address before create() was mined did not revert). The amount is the
   *   page's Budget field. */
  async function deposer() {
    if (!(st.p4 && st.p4.ok && st.s)) throw new Error('your vault is not read yet: nothing sent');
    const montant = BigInt(Math.round(Number($('budget').value) || 0)) * 1000000n;
    if (montant <= 0n) throw new Error('enter an amount');
    if (BigInt(st.lu.ownerUsdc) < montant) throw new Error('your wallet holds less USDC than that');
    const aApprouver = BigInt(st.lu.allowance) < montant;
    const etapes = async () => {
      if (aApprouver) await signer(USDC_VAULT, calldata.approve(st.p4.vault, montant), 'USDC approval (exactly ' + usd(montant) + ')');
      await signer(st.p4.vault, calldata.deposit(montant), 'Deposit $' + usd(montant));
    };
    if (!aApprouver) return etapes();
    /* 2026-12-09 (owner: "one signature that does it all"): the exact USDC approval and the deposit as ONE all-or-nothing batch when the
     *   wallet takes one (enUnOuEtapes); otherwise the two steps above, unchanged. A batch sent but not confirmed is never re-proposed. */
    if (!eth()) throw new Error('no browser wallet');
    const chain = String(await eth().request({ method: 'eth_chainId' })).toLowerCase();
    if (chain !== '0x2105') throw new Error('your wallet is not on Base: nothing sent');
    const calls = [{ to: USDC_VAULT, data: calldata.approve(st.p4.vault, montant), value: '0x0' }, { to: st.p4.vault, data: calldata.deposit(montant), value: '0x0' }];
    const r = await enUnOuEtapes({ eth: (m, p) => eth().request({ method: m, params: p }), owner: compte(), calls, say: (t) => note(t), etapes });
    if (!r.batched) return;
    if (r.confirmed !== true) throw new Error('sent in one signature, not confirmed yet: check it on Basescan before pressing again');
    note({ b: 'USDC approval and deposit of $' + usd(montant) + ' done, in one signature' });
  }
  $('vDeposer').onclick = () => action(async () => { if (st.p4 && st.p4.ok) await deposer(); });
  /* 2026-11-22 (Phil): ONE button — the page's "Start trading" in 24/7 mode: create (if none), deposit (if empty), start. Each step is
   *   still a transaction the owner's wallet signs, each one only after the vault was read again and accepted; any check that fails stops
   *   the chain with its reason, nothing further sent. The risk box is asked again here (never only by a disabled button). */
  const lancer = () => action(async () => {
    if (!risque()) throw new Error('tick the box first (nothing was sent)');
    if (!st.lu) await lire();
    if (!st.lu) throw new Error('your vault could not be read: nothing sent');
    if (st.p4 && st.p4.none) await creerUneFois();
    if (!(st.p4 && st.p4.ok && st.s)) throw new Error('the vault was not read after its creation: press again in a minute (nothing more was sent)');
    if (st.s.usdcBalance === 0n && st.s.stockBalance === 0n) { await deposer(); await lire(); }
    if (!(st.p4 && st.p4.ok && st.s)) throw new Error('the vault was not read after the deposit: press again in a minute');
    /* 2026-11-23: Buy and hold's sell rules, signed by the owner's wallet BEFORE the start (asked only when the server does not hold these) */
    if (st.s.status === 1) { await signerRegle({ siChange: true }); return; }
    const g = checkStart(st.s, st.root);
    if (!g.ok) throw new Error(g.why);
    if (!(st.p1 && st.p1.ok)) throw new Error((st.p1 && st.p1.why) || 'the price was not checked against the outside reference yet: press Start in a minute');
    await signerRegle({ siChange: true });
    await signer(st.p4.vault, calldata.start(), 'Start');
  });
  $('vLimitesSauver').onclick = () => action(async () => { if (st.p4 && st.p4.ok) await signer(st.p4.vault, calldata.setCaps(capsASigner()), 'Save limits'); });
  $('vStart').onclick = () => action(async () => {
    if (!(st.p4 && st.p4.ok && st.s && checkStart(st.s, st.root).ok && st.p1 && st.p1.ok)) return;
    await signerRegle({ siChange: true });
    await signer(st.p4.vault, calldata.start(), 'Start');
  });
  if ($('vRegleSauver')) $('vRegleSauver').onclick = () => action(async () => { await signerRegle(); });
  /* 2026-11-23 (mission #8): Restart, next to Pause in the dashboard — start() again on a Paused / Stopped vault, with the SAME checks as
   *   Start (checkStart, P1, judged again at the press) and its own risk tick; the restart warning (P5) is said next to it */
  if ($('vRelancer')) $('vRelancer').onclick = () => action(async () => {
    if (!($('vRelancerRisk') && $('vRelancerRisk').checked)) throw new Error('tick the box first (nothing was sent)');
    const b = dashboardButtons(st.s, st.root, st.p1);
    if (!(st.p4 && st.p4.ok && b.restart && b.restartOk)) throw new Error(b.why || 'it cannot restart right now: nothing sent');
    await signerRegle({ siChange: true });
    await signer(st.p4.vault, calldata.start(), 'Restart');
  });
  /* 2026-11-23 (mission #8): Edit sell rules from the dashboard — the saved values shown, changed, signed again (a message, no transaction) */
  const regleEdition = () => {
    const t = (id) => ($(id) ? String($(id).value).trim() : '');
    return { strategy: 'hold', sellLossPct: t('vSlEdit') === '' ? null : Number(t('vSlEdit')), takeProfitPct: t('vTpEdit') === '' ? null : Number(t('vTpEdit')) };
  };
  if ($('vReglesEditer')) $('vReglesEditer').onclick = () => {
    const r = st.regle && st.regle.strategy === 'hold' ? st.regle : regleChamps();
    $('vSlEdit').value = r.sellLossPct === null ? '' : String(r.sellLossPct); $('vTpEdit').value = r.takeProfitPct === null ? '' : String(r.takeProfitPct);
    $('vReglesEdition').hidden = false; say('vReglesErreur', ''); $('vSlEdit').focus({ preventScroll: true });
    /* mission #8: Sign is in view at 375 px too */
    if ($('vReglesSigner').scrollIntoView) $('vReglesSigner').scrollIntoView({ block: 'center' });
  };
  if ($('vReglesAnnuler')) $('vReglesAnnuler').onclick = () => { $('vReglesEdition').hidden = true; };
  if ($('vReglesSigner')) $('vReglesSigner').onclick = () => action(async () => {
    const r = regleEdition();
    const c = checkStrategy(r, st.s ? st.s.caps.stopLossBps : NaN);
    if (!c.ok) { say('vReglesErreur', 'Not saved: ' + c.why); throw new Error('sell rules not saved: ' + c.why); }
    await signerRegle({ regle: r });
    st.reglesVues = null; regleDansChamps(st.regle);
    $('vReglesEdition').hidden = true;
  });
  $('vPause').onclick = () => action(async () => { if (st.p4 && st.p4.ok) await signer(st.p4.vault, calldata.pause(), 'Pause'); });
  $('vRetirerUsdc').onclick = () => action(async () => { if (st.p4 && st.p4.ok && st.s && st.s.usdcBalance > 0n) await signer(st.p4.vault, calldata.withdraw(USDC_VAULT, st.s.usdcBalance), 'Withdraw $' + usd(st.s.usdcBalance)); });
  /* P2: taking the stock out is how a start re-anchors; it is a transfer to the user's wallet, never a sale */
  $('vRetirerStock').onclick = () => action(async () => { if (st.p4 && st.p4.ok && st.s && st.s.stockBalance > 0n) await signer(st.p4.vault, calldata.withdraw(stock, st.s.stockBalance), 'Withdraw ' + parts(st.s.stockBalance) + ' ' + sym + ' (to your wallet, nothing sold)'); });
  $('vRetirerTout').onclick = () => action(async () => {
    if (!(st.p4 && st.p4.ok)) return;
    if (!confirm('Send everything in your vault (USDC and ' + sym + ') back to your wallet? The vault stops.')) return;
    await signer(st.p4.vault, calldata.withdrawAll(), 'Withdraw all');
  });
  void lire();
  setInterval(() => { if (!st.occupe && document.visibilityState !== 'hidden') void lire(); }, 60000);
  /* mission #8: the page put its 24/7 starting values in the grid: an existing vault's own limits and its signed rules go back over them */
  const remettreChamps = () => { st.capsVus = null; st.reglesVues = null; if (st.s) capsDansChamps(st.s.caps); regleDansChamps(st.regle); rendre(); };
  return { lire, lancer, peindre: rendre, remettreChamps, defauts: VAULT_PANEL_DEFAULTS, sousTitre: vaultSubtitle, etat: () => st.vue, textes: { risque: COPY.risk, note: COPY.autoNote } };
}
