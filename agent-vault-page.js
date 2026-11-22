/* agent-vault-page.js -- the 24/7 vault mode of agent.html ("Keep trading when this page is closed"). Imported by agent-page.js ONLY when
 *   agent-vault-deploiement.js records the factory AND the page's stock is one of the 8 admitted; otherwise this file is never loaded.
 * What it does: reads the user's vault through the server's read route (raw answers), ACCEPTS it only under P4 (SPEC 11.3: address ==
 *   FACTORY.predict(user, stock), the CREATE2 address recomputed here, vault.FACTORY() == the factory, and every immutable as expected);
 *   rebuilds the session from the vault's own events; shows state() (next trade time, the measured flag); offers Create, Deposit, Start,
 *   Pause, Save limits, Withdraw USDC / stock / all — each one a transaction the USER's wallet signs (this page holds no key). Start is
 *   offered only after P1 (the pool's 6 h price against the outside Chainlink reference) and the start() guards (P2 AnchorMoved, LossLimit);
 *   the loss sentence of SPEC 11.1 and the restart warning (P5) are shown where the setting is.
 * ROUND 7 (SPEC 11.3 P7; REVIEW7 R7-1, R7-2, R7-3, R7-5): the pace is the owner's setting, read from the fields as typed. The fields
 *   START at one trade an hour, 6 hours between a buy and a sell (the page never proposes the contract's 60-second floors), and an
 *   existing vault's own cadence is shown and kept. Create and Save limits are REFUSED, with the reason, never clamped, when: a value is
 *   outside the contract's limits; the pace is faster than one trade an hour without the owner's explicit tick, or with a 24 h volume
 *   limit above what the loss limit is counted from; "Max per trade" is above 10 % of the pool's depth read now (or the depth was not
 *   read). Under the fields: the P7 sentence with the owner's numbers, computed with the pool fee read now or the 1 % ceiling. A flag
 *   is shown when a Running vault's pool price is more than about 5 % from its reference.
 * Text from the server or a node is never written as HTML. */
import { COPY, STATUS, MAX_U64, USDC_VAULT, CL_FACTORY_AERODROME, calldata, checkP4, checkP1, checkStart, decodeState, decodeInt, decodeUint,
  rebuildSession, verifyTrade, usdPerStockAtTick, lossThreshold, cadenceP7, cadenceSentence, checkCadence, poolDepthUsdc, anchorAlert } from './agent-vault.js';

const ADR = /^0x[0-9a-f]{40}$/;
const usd = (raw) => (Number(BigInt(raw)) / 1e6).toFixed(2);
const parts = (raw) => (Number(BigInt(raw)) / 1e8).toLocaleString('en-US', { maximumFractionDigits: 6 });
const quand = (sec) => (BigInt(sec) === MAX_U64 ? '—' : new Date(Number(sec) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');

/**
 * deps: { $, stock, sym, pool, tickSpacing, factory, keeperAttendu, eth, connecter, compte (() => account or null), note }
 */
export function monterVault(deps) {
  const { $, stock, sym, pool, tickSpacing, factory, keeperAttendu, eth, connecter, compte, note } = deps;
  const st = { lu: null, s: null, p4: null, session: null, root: 0, p1: null, occupe: false, verifies: new Map(), capsVus: null };
  const say = (id, t) => { $(id).textContent = t; };
  $('vault').hidden = false;
  say('vIntro', COPY.intro); say('vServeur', COPY.server); say('vPerte', COPY.loss); say('vLimites', COPY.limits); say('vProprio', COPY.ownerOnly); say('vRatchet', COPY.ratchet); say('vRetraitNote', COPY.withdrawNote);
  say('vCadenceDefaut', COPY.cadenceDefault); say('vcRapideTxt', COPY.fastLabel); say('vAutoNote', COPY.autoNote);
  $('vNonCouvert').textContent = '';
  for (const l of COPY.notCovered) { const li = document.createElement('li'); li.textContent = l; $('vNonCouvert').append(li); }

  /* the limits AS TYPED: nothing is clamped and no field is rewritten (a value the contract would refuse is refused here, with why).
   *   The cadence comes from its own fields; an empty or non-numeric field gives NaN, which checkCadence refuses. */
  function caps() {
    const v = (id) => { const t = String($(id).value).trim(); return t === '' ? NaN : Number(t); };
    const usdc = (x) => (Number.isFinite(x) && x >= 0 && x <= 1e12 ? BigInt(Math.round(x)) * 1000000n : null);
    const per = usdc(v('vcTrade')), vol = usdc(v('vcVol'));
    if (per === null || vol === null) return null;
    return { perTradeUsdc: per, volume24hUsdc: vol, tradesPerDay: v('vcJour'), stopLossBps: Math.round(v('vcPerte') * 100), slippageBps: Math.round(v('vcSlip') * 100), cooldown: v('vcCooldown'), reverseDelay: v('vcInverse') };
  }
  /* an existing vault's limits are put in the fields when they are first read and when they CHANGE on chain, never on every refresh
   *   (a refresh must not erase what the owner is typing). Its own cadence is shown as it is, with the faster-pace tick if it is fast. */
  function capsDansChamps(c) {
    const cle = [c.perTradeUsdc, c.volume24hUsdc, c.tradesPerDay, c.stopLossBps, c.slippageBps, c.cooldown, c.reverseDelay].join('|');
    if (st.capsVus === cle) return;
    st.capsVus = cle;
    $('vcTrade').value = String(Number(c.perTradeUsdc) / 1e6); $('vcVol').value = String(Number(c.volume24hUsdc) / 1e6); $('vcJour').value = String(c.tradesPerDay);
    $('vcPerte').value = String(c.stopLossBps / 100); $('vcSlip').value = String(c.slippageBps / 100); $('vcCooldown').value = String(c.cooldown); $('vcInverse').value = String(c.reverseDelay);
    $('vcRapide').checked = c.cooldown < 3600;
  }
  /* 2026-11-22 (Phil: "no second screen to fill, it should do the job"): until a vault exists, and until the owner types in these fields,
   *   its limits FOLLOW the ones set above (step 3 of the page: budget, per trade, trades a day, 24 h volume, stop, pace). Two contract
   *   rules are applied and SAID (COPY.fromAbove): the stop-loss is at most 20 %, and a pace under one hour needs a 24 h volume no larger
   *   than the deposit. The faster-pace tick follows the pace chosen above; the risk tick stays the owner's own. */
  st.tape = false;
  function depuisNavigateur() {
    if (st.capsVus !== null || st.tape) return false;
    const n = (id) => { const el = $(id); const x = el && el.value !== undefined && String(el.value).trim() !== '' ? Number(el.value) : NaN; return Number.isFinite(x) ? x : NaN; };
    const pace = n('pace'), budget = n('budget'), cap = n('cap'), jour = n('day'), vol = n('vol'), perte = n('loss');
    if (![pace, budget, cap, jour, vol, perte].every(Number.isFinite)) return false;
    const cool = Math.max(60, Math.round(pace) * 60), rapide = cool < 3600, volV = rapide ? Math.min(vol, budget) : vol, perteV = Math.min(perte, 20);
    $('vcTrade').value = String(cap); $('vcVol').value = String(volV); $('vcJour').value = String(Math.min(Math.round(jour), 1440));
    $('vcPerte').value = String(perteV); $('vcCooldown').value = String(cool); $('vcRapide').checked = rapide;
    /* the wait between a buy and a sell is NOT copied: the page's browser agent has no such setting, so the vault keeps its own prudent
     *   start (6 hours, REVIEW7 R7-1) unless the owner changes it here */
    $('vMontant').value = String(budget);
    const dits = [];
    if (perteV !== perte) dits.push(COPY.fromAboveStop);
    if (volV !== vol) dits.push(COPY.fromAboveVolume.replace('{usd}', String(volV)));
    say('vDepuis', COPY.fromAbove + (dits.length ? ' ' + dits.join(' ') : ''));
    return true;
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
  /* what the loss limit is counted from: the vault's own reference; before a first start, what it holds; before a deposit, the amount typed */
  function baseRef() {
    const s = st.s;
    if (s && s.base > 0n) return s.base;
    if (s && s.usdcBalance > 0n) return s.usdcBalance;
    const m = Number($('vMontant').value);
    return Number.isFinite(m) && m > 0 ? BigInt(Math.round(m)) * 1000000n : 0n;
  }
  /* the cadence as typed, judged: { caps, check: { ok, why, fast }, p7 } */
  function cadence() {
    const c = caps(), p = poolLu();
    if (!c) return { caps: null, check: { ok: false, why: ['enter a number in every limit'], fast: false }, p7: null };
    const check = checkCadence({ caps: c, baseUsdc: baseRef(), depthUsdc: p.depth, fastAllowed: !!$('vcRapide').checked });
    let p7 = null;
    try { if (Number.isInteger(c.cooldown) && c.cooldown > 0 && Number.isFinite(c.tradesPerDay) && Number.isFinite(c.slippageBps) && Number.isFinite(c.stopLossBps)) p7 = cadenceP7({ baseUsdc: baseRef(), caps: c, feePpm: p.feePpm }); } catch (_) { p7 = null; }
    return { caps: c, check, p7 };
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
    rendre();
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

  /* ── paint (text only) ── */
  function rendre() {
    const a = compte(), r = st.lu, s = st.s, p4 = st.p4;
    const exist = !!(p4 && p4.ok && s), aucun = !!(p4 && p4.none);
    for (const id of ['vAuto', 'vCreer', 'vDeposer', 'vLimitesSauver', 'vStart', 'vPause', 'vRetirerUsdc', 'vRetirerStock', 'vRetirerTout']) $(id).disabled = true;
    $('vRestart').hidden = true; say('vStartPourquoi', '');
    /* the pace as typed: the P7 sentence with these numbers, and why Create / Save limits is refused when it is */
    const cad = cadence();
    say('vCadence', cad.p7 ? cadenceSentence(cad.p7) : '');
    $('vCadencePourquoi').hidden = cad.check.ok;
    say('vCadencePourquoi', cad.check.ok ? '' : 'These limits cannot be saved: ' + cad.check.why.join('; ') + '.');
    /* R7-3: the pool price far from the reference of a vault that is trading */
    const al = anchorAlert(s);
    $('vAlerte').hidden = !al.alert;
    say('vAlerte', al.alert ? COPY.priceAlert.replace('{pct}', (Math.abs(Math.pow(1.0001, al.ticks) - 1) * 100).toFixed(1)).replace('{usd}', usdPerStockAtTick(s.anchorTick).toFixed(2)) : '');
    if (!r) { rendreSession(); return; }
    if (!exist && !aucun) { say('vEtat', 'This vault is not accepted: ' + (p4 ? p4.why : 'not read') + '. Nothing is offered on it.'); rendreSession(); return; }
    say('vAdresse', 'Your vault: ' + (p4.vault || '') + (exist ? '' : ' (not created yet)'));
    if (aucun) {
      say('vEtat', 'No vault yet for ' + sym + '. ' + COPY.autoHint);
      $('vCreer').disabled = st.occupe || !$('vRisque').checked || !cad.check.ok;
      $('vAuto').disabled = $('vCreer').disabled;
      say('vVal', '—'); say('vStatut', 'None'); say('vProchain', '—'); say('vJour', '—');
      rendreSession(); return;
    }
    /* the vault, accepted */
    const statut = STATUS[s.status] || '?';
    say('vStatut', statut === 'Running' ? 'Trading' : statut);
    say('vVal', s.priced ? '$' + usd(s.valueAtTwap) : 'not measured');
    say('vProchain', s.status === 1 ? quand(s.nextTradeAt < s.nextReverseAt ? s.nextTradeAt : s.nextReverseAt) : '—');
    say('vJour', String(s.tradesToday) + ' / ' + String(s.caps.tradesPerDay));
    const serveur = st.keeper && st.keeper.etat === 'ON' && !st.keeper.gasBas;
    const parQui = s.keeper === '0x0000000000000000000000000000000000000000' ? 'no server is allowed to trade it'
      : ADR.test(String(keeperAttendu || '')) && s.keeper === String(keeperAttendu).toLowerCase() ? (serveur ? 'our server trades it at the pace you set' :'our server is not trading right now' + (st.keeper && st.keeper.gasBas ? ' (it is out of gas)' : '') + ': your money stays in your vault, and you can withdraw at any time')
      : 'another address is allowed to trade it';
    say('vEtat', statut + ' · ' + usd(s.usdcBalance) + ' USDC and ' + parts(s.stockBalance) + ' ' + sym + ' in it · loss limit at $' + usd(lossThreshold(s)) + ' (your reference $' + usd(s.base) + ') · ' + parQui
      + (s.priced ? '' : ' · its value is not measured right now (the pool\'s price did not read)'));
    const proprio = !!a; /* P4 already proved OWNER() == this wallet */
    $('vDeposer').disabled = st.occupe || !$('vRisque').checked;
    $('vLimitesSauver').disabled = st.occupe || !cad.check.ok;
    $('vPause').disabled = st.occupe || s.status !== 1;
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
    $('vStart').disabled = st.occupe || !proprio || !g.ok || !(st.p1 && st.p1.ok) || !$('vRisque').checked;
    /* the one-button path: still offered on a vault that exists and is not trading (it deposits if empty, then starts) */
    $('vAuto').disabled = st.occupe || !proprio || s.status === 1 || !$('vRisque').checked || (s.usdcBalance === 0n && s.stockBalance === 0n ? false : !(g.ok && st.p1 && st.p1.ok));
    rendreSession();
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
  $('vRisque').addEventListener('change', rendre);
  /* typing a limit, ticking the faster pace or changing the deposit amount re-judges the pace at once; a REAL keystroke here (isTrusted)
   *   means the owner sets this vault apart: the fields stop following the limits above */
  const tape = (e) => { if (e && e.isTrusted) { st.tape = true; say('vDepuis', COPY.fromAboveStopped); } rendre(); };
  for (const id of ['vcTrade', 'vcVol', 'vcJour', 'vcPerte', 'vcSlip', 'vcCooldown', 'vcInverse', 'vMontant']) $(id).addEventListener('input', tape);
  $('vcRapide').addEventListener('change', tape);
  for (const id of ['budget', 'cap', 'day', 'vol', 'loss', 'pace']) { const el = $(id); if (el && typeof el.addEventListener === 'function') el.addEventListener('input', () => { if (depuisNavigateur()) rendre(); }); }
  depuisNavigateur();
  /* the limits to sign: judged again at the press (never the fields of a moment ago); refused = nothing is offered to the wallet */
  const capsASigner = () => { const cad = cadence(); if (!cad.check.ok || !cad.caps) throw new Error(cad.check.why[0] || 'these limits cannot be saved'); return cad.caps; };
  $('vCreer').onclick = () => action(async () => {
    if (!(st.p4 && st.p4.none)) return;
    await signer(factory, calldata.create(stock, tickSpacing, capsASigner()), 'Create vault');
  });
  /* a deposit only into a vault ACCEPTED by P4 (its code read at the predicted address): never USDC sent to an address with no code yet
   *   (fork simulation 2026-11-22: a deposit to the predicted address before create() was mined did not revert) */
  async function deposer() {
    if (!(st.p4 && st.p4.ok && st.s)) throw new Error('your vault is not read yet: nothing sent');
    const montant = BigInt(Math.round(Number($('vMontant').value) || 0)) * 1000000n;
    if (montant <= 0n) throw new Error('enter an amount');
    if (BigInt(st.lu.ownerUsdc) < montant) throw new Error('your wallet holds less USDC than that');
    if (BigInt(st.lu.allowance) < montant) await signer(USDC_VAULT, calldata.approve(st.p4.vault, montant), 'USDC approval (exactly ' + usd(montant) + ')');
    await signer(st.p4.vault, calldata.deposit(montant), 'Deposit $' + usd(montant));
  }
  $('vDeposer').onclick = () => action(async () => { if (st.p4 && st.p4.ok) await deposer(); });
  /* 2026-11-22 (Phil): ONE button — create (if none), deposit (if empty), start. Each step is still a transaction the owner's wallet signs,
   *   each one only after the vault was read again and accepted; any check that fails stops the chain with its reason, nothing further sent */
  $('vAuto').onclick = () => action(async () => {
    if (st.p4 && st.p4.none) { await signer(factory, calldata.create(stock, tickSpacing, capsASigner()), 'Create vault'); await lire(); }
    if (!(st.p4 && st.p4.ok && st.s)) throw new Error('the vault was not read after its creation: press again in a minute (nothing more was sent)');
    if (st.s.usdcBalance === 0n && st.s.stockBalance === 0n) { await deposer(); await lire(); }
    if (!(st.p4 && st.p4.ok && st.s)) throw new Error('the vault was not read after the deposit: press again in a minute');
    if (st.s.status === 1) return;
    const g = checkStart(st.s, st.root);
    if (!g.ok) throw new Error(g.why);
    if (!(st.p1 && st.p1.ok)) throw new Error((st.p1 && st.p1.why) || 'the price was not checked against the outside reference yet: press Start in a minute');
    await signer(st.p4.vault, calldata.start(), 'Start');
  });
  $('vLimitesSauver').onclick = () => action(async () => { if (st.p4 && st.p4.ok) await signer(st.p4.vault, calldata.setCaps(capsASigner()), 'Save limits'); });
  $('vStart').onclick = () => action(async () => {
    if (!(st.p4 && st.p4.ok && st.s && checkStart(st.s, st.root).ok && st.p1 && st.p1.ok)) return;
    await signer(st.p4.vault, calldata.start(), 'Start');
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
  return { lire };
}
