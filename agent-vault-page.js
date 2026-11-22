/* agent-vault-page.js -- the 24/7 vault mode of agent.html ("Keep trading when this page is closed"). Imported by agent-page.js ONLY when
 *   agent-vault-deploiement.js records the factory AND the page's stock is one of the 8 admitted; otherwise this file is never loaded.
 * What it does: reads the user's vault through the server's read route (raw answers), ACCEPTS it only under P4 (SPEC 11.3: address ==
 *   FACTORY.predict(user, stock), the CREATE2 address recomputed here, vault.FACTORY() == the factory, and every immutable as expected);
 *   rebuilds the session from the vault's own events; shows state() (next trade time, the measured flag); offers Create, Deposit, Start,
 *   Pause, Save limits, Withdraw USDC / stock / all — each one a transaction the USER's wallet signs (this page holds no key). Start is
 *   offered only after P1 (the pool's 6 h price against the outside Chainlink reference) and the start() guards (P2 AnchorMoved, LossLimit);
 *   the loss sentence of SPEC 11.1 and the restart warning (P5) are shown where the setting is.
 * Text from the server or a node is never written as HTML. */
import { COPY, LIMITS, STATUS, MAX_U64, USDC_VAULT, CL_FACTORY_AERODROME, calldata, checkP4, checkP1, checkStart, decodeState, decodeInt,
  rebuildSession, verifyTrade, usdPerStockAtTick, lossThreshold } from './agent-vault.js';

const ADR = /^0x[0-9a-f]{40}$/;
const usd = (raw) => (Number(BigInt(raw)) / 1e6).toFixed(2);
const parts = (raw) => (Number(BigInt(raw)) / 1e8).toLocaleString('en-US', { maximumFractionDigits: 6 });
const quand = (sec) => (BigInt(sec) === MAX_U64 ? '—' : new Date(Number(sec) * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');

/**
 * deps: { $, stock, sym, pool, tickSpacing, factory, keeperAttendu, eth, connecter, compte (() => account or null), note }
 */
export function monterVault(deps) {
  const { $, stock, sym, pool, tickSpacing, factory, keeperAttendu, eth, connecter, compte, note } = deps;
  const st = { lu: null, s: null, p4: null, session: null, root: 0, p1: null, occupe: false, verifies: new Map() };
  const say = (id, t) => { $(id).textContent = t; };
  $('vault').hidden = false;
  say('vIntro', COPY.intro); say('vServeur', COPY.server); say('vPerte', COPY.loss); say('vLimites', COPY.limits); say('vProprio', COPY.ownerOnly); say('vRatchet', COPY.ratchet); say('vRetraitNote', COPY.withdrawNote);
  $('vNonCouvert').textContent = '';
  for (const l of COPY.notCovered) { const li = document.createElement('li'); li.textContent = l; $('vNonCouvert').append(li); }

  function caps() {
    const n = (id, min, max) => { const el = $(id); let v = Number(el.value); if (!Number.isFinite(v)) v = min; v = Math.min(max, Math.max(min, v)); el.value = String(v); return v; };
    const perTrade = Math.round(n('vcTrade', 1, 1000)), vol = Math.max(perTrade, Math.round(n('vcVol', 1, 10000)));
    $('vcVol').value = String(vol);
    return {
      perTradeUsdc: BigInt(perTrade) * 1000000n, volume24hUsdc: BigInt(vol) * 1000000n, tradesPerDay: Math.round(n('vcJour', 1, LIMITS.MAX_TRADES_PER_DAY)),
      stopLossBps: Math.round(n('vcPerte', LIMITS.MIN_STOP_LOSS_BPS / 100, LIMITS.MAX_STOP_LOSS_BPS / 100) * 100), slippageBps: Math.max(1, Math.round(n('vcSlip', 0.1, LIMITS.MAX_SLIPPAGE_BPS / 100) * 100)),
      cooldown: LIMITS.MIN_COOLDOWN, reverseDelay: Math.round(n('vcInverse', LIMITS.MIN_REVERSE_DELAY / 3600, LIMITS.MAX_REVERSE_DELAY / 3600)) * 3600,
    };
  }
  function capsDansChamps(c) {
    $('vcTrade').value = String(Number(c.perTradeUsdc) / 1e6); $('vcVol').value = String(Number(c.volume24hUsdc) / 1e6); $('vcJour').value = String(c.tradesPerDay);
    $('vcPerte').value = String(c.stopLossBps / 100); $('vcSlip').value = String(c.slippageBps / 100); $('vcInverse').value = String(c.reverseDelay / 3600);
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
    try { if (!compte()) await connecter(); if (compte()) await fn(); }
    catch (e) { say('vEtat', 'Not done: ' + String((e && e.message) || e).slice(0, 160)); }
    finally { st.occupe = false; await lire(); }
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
    for (const id of ['vCreer', 'vDeposer', 'vLimitesSauver', 'vStart', 'vPause', 'vRetirerUsdc', 'vRetirerStock', 'vRetirerTout']) $(id).disabled = true;
    $('vRestart').hidden = true; say('vStartPourquoi', '');
    if (!r) { rendreSession(); return; }
    if (!exist && !aucun) { say('vEtat', 'This vault is not accepted: ' + (p4 ? p4.why : 'not read') + '. Nothing is offered on it.'); rendreSession(); return; }
    say('vAdresse', 'Your vault: ' + (p4.vault || '') + (exist ? '' : ' (not created yet)'));
    if (aucun) {
      say('vEtat', 'No vault yet for ' + sym + '. Create it, then deposit USDC.');
      $('vCreer').disabled = st.occupe || !$('vRisque').checked;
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
      : ADR.test(String(keeperAttendu || '')) && s.keeper === String(keeperAttendu).toLowerCase() ? (serveur ? 'our server trades it each hour' : 'our server is not trading right now' + (st.keeper && st.keeper.gasBas ? ' (it is out of gas)' : '') + ': your money stays in your vault, and you can withdraw at any time')
      : 'another address is allowed to trade it';
    say('vEtat', statut + ' · ' + usd(s.usdcBalance) + ' USDC and ' + parts(s.stockBalance) + ' ' + sym + ' in it · loss limit at $' + usd(lossThreshold(s)) + ' (your reference $' + usd(s.base) + ') · ' + parQui
      + (s.priced ? '' : ' · its value is not measured right now (the pool\'s price did not read)'));
    const proprio = !!a; /* P4 already proved OWNER() == this wallet */
    $('vDeposer').disabled = st.occupe || !$('vRisque').checked;
    $('vLimitesSauver').disabled = st.occupe;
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
  $('vCreer').onclick = () => action(async () => {
    if (!(st.p4 && st.p4.none)) return;
    await signer(factory, calldata.create(stock, tickSpacing, caps()), 'Create vault');
  });
  $('vDeposer').onclick = () => action(async () => {
    if (!(st.p4 && st.p4.ok)) return;
    const montant = BigInt(Math.round(Number($('vMontant').value) || 0)) * 1000000n;
    if (montant <= 0n) throw new Error('enter an amount');
    if (BigInt(st.lu.ownerUsdc) < montant) throw new Error('your wallet holds less USDC than that');
    if (BigInt(st.lu.allowance) < montant) await signer(USDC_VAULT, calldata.approve(st.p4.vault, montant), 'USDC approval (exactly ' + usd(montant) + ')');
    await signer(st.p4.vault, calldata.deposit(montant), 'Deposit $' + usd(montant));
  });
  $('vLimitesSauver').onclick = () => action(async () => { if (st.p4 && st.p4.ok) await signer(st.p4.vault, calldata.setCaps(caps()), 'Save limits'); });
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
