/* betvault-page.js -- prediction.html's "24/7 agent (BetVault)" card (D:\tmp\forge-betvault, NOT DEPLOYED). The card stays HIDDEN and this
 *   module makes no wallet call unless the server names a BetVault factory (/api/prediction/betvault answers only when BETVAULT_FACTORY is
 *   set). For the connected owner: create (offer the predicted vault as an agent with setAgent, then factory create; 2 signatures),
 *   deposit (USDC approve of the exact amount only when the allowance is short, then deposit), withdraw all, style, pause, stop / restore
 *   the server keeper. Every send is simulated first (eth_call from the owner). Text only: no HTML from data, no address written as text. */
import { data, read, SEL, approveNeeded, parseUsdc, fmtUsdc, decodeAgent, RECEIPT_WAIT_MS, RECEIPT_EVERY_MS } from './prediction.js';
import { PREDICTION_V1 } from './prediction-v1-deploiement.js';
import { enUnOuEtapes } from './lot-wallet.js'; /* an approve + its action in one signature when the wallet batches */
import { PREDICTION_V1_DEPLOYE } from './prediction-v1-deploye.js';
import { AGENT_VAULT_FACTORY, AGENT_VAULT_STOCKS } from './agent-vault-deploiement.js';
import { calldata as VC, vaultSurChaine, capsFromPanel, VAULT_PANEL_DEFAULTS } from './agent-vault.js';
import { POOLS_ACTIONS_AERODROME } from './pools-actions-aerodrome.js';
import { SETUP_STEPS, setupDone, isRejection, failText, txUrl, railView, buttonView } from './flow-rail.js';
import { installMotion, scrollStepIntoView, flashOnce, skeleton } from './ux-motion.js';
import { bvData, bvRead, factoryFromEnv, capsCheck, decodeWord, decodeAddress, HARD_DAY_CAP, bvErrorText, bvReadTag, bvSettled, bvVaultFromReceipt, bvVaultBets, bvHistory, bvHistoryText, bvOpenText, bvServerText, bvView, bvLimitsPlan } from './betvault.js';

const ADR = /^0x[0-9a-f]{40}$/;
const ZERO = '0x' + '0'.repeat(40);
const low = (x) => String(x == null ? '' : x).toLowerCase();
const $ = (s) => document.querySelector(s);

async function main() {
  const cfg = await fetch('/api/prediction/betvault', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!cfg || !cfg.factory) return;
  const FACTORY = factoryFromEnv(cfg.factory), KEEPER = ADR.test(low(cfg.keeper)) ? low(cfg.keeper) : null;
  const MARKET = PREDICTION_V1_DEPLOYE && PREDICTION_V1_DEPLOYE.chain === 8453 && ADR.test(low(PREDICTION_V1_DEPLOYE.address)) ? low(PREDICTION_V1_DEPLOYE.address) : null;
  const USDC = low(PREDICTION_V1.usdc);
  if (!FACTORY || !MARKET || !ADR.test(USDC)) return;
  $('#bvCard').hidden = false;
  installMotion(document);
  const say = (t, warn, hash) => {
    const o = $('#bvSay'); o.textContent = t; o.className = 'say uxRailMsg' + (warn ? ' ko' : '');
    const u = txUrl(hash); if (u) { o.append(' '); const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'View transaction'; o.append(a); }
  };
  if (!window.ethereum) { $('#bvConnect').disabled = true; say('No wallet found in this browser.', true); return; }
  const eth = (m, p) => window.ethereum.request({ method: m, params: p });
  /* reads happen AT a block number the wallet node has reached (tag), never before the block of our last receipt (minBlock):
   *   a wallet may answer 'latest' from a node a few blocks behind the one that gave the receipt (Phil's live test, game685) */
  let tag = 'latest', minBlock = 0n;
  const call = (to, d) => eth('eth_call', [{ to, data: d }, tag]);
  const sleep = (ms) => new Promise((o) => setTimeout(o, ms));
  let owner = null, vault = null, cur = null, busy = false;

  /* simulated at a block the wallet node has reached after our last receipt: an approve just mined must be seen by the deposit's check */
  async function simulate(from, to, d) { const t = await freshTag(); await eth('eth_call', [{ from, to, data: d, value: '0x0' }, t]); }
  async function receipt(h) {
    for (const t0 = Date.now(); Date.now() - t0 < RECEIPT_WAIT_MS; await sleep(RECEIPT_EVERY_MS)) {
      const r = await eth('eth_getTransactionReceipt', [h]).catch(() => null);
      if (r) {
        if (String(r.status) !== '0x1') throw new Error('the transaction failed on chain');
        if (r.blockNumber) { const b = BigInt(r.blockNumber); if (b > minBlock) minBlock = b; }
        return r;
      }
    }
    throw new Error('not confirmed yet: check your wallet, then reload');
  }
  /** one owner transaction: simulated first (a refusal is shown, nothing is signed), then signed in the wallet, then confirmed */
  async function send(to, d, label, ui = null) {
    const ph = (p, h) => { if (ui) ui(p, h); };
    try {
      say(label + ': checking first…'); ph('check');
      await simulate(owner, to, d);
      say(label + ': sign in your wallet…'); ph('sign');
      const h = await eth('eth_sendTransaction', [{ from: owner, to, data: d, value: '0x0' }]);
      say(label + ': sent, waiting for the chain…', false, h); ph('wait', h);
      const r = await receipt(h);
      say(label + ': done.', false, h); ph('done', h);
      return r;
    } catch (e) { ph('fail'); throw e; }
  }
  /* the Flow Rail's one button: its phase text and state (data-rail) come from flow-rail.js; the transaction builders are untouched */
  const idleText = new Map();
  const paintBtn = (btn, v) => { btn.textContent = v.text; btn.disabled = v.disabled; if (v.state === 'idle') btn.removeAttribute('data-rail'); else btn.setAttribute('data-rail', v.state); };
  const btnUi = (btn, group = null) => { if (!idleText.has(btn)) idleText.set(btn, btn.textContent); return (phase) => paintBtn(btn, buttonView({ phase: phase === 'done' ? 'idle' : phase, idle: idleText.get(btn), group })); };
  const resetBtns = () => { for (const [b, t] of idleText) paintBtn(b, buttonView({ idle: t })); };
  const act = (fn) => async () => {
    if (busy) return; busy = true; railPhase = 'idle';
    try { const expect = await fn(); await refresh(expect || null); }
    catch (e) {
      /* a refused signature is the player's choice: back to the button, nothing said */
      if (isRejection(e)) { say(''); railPhase = 'idle'; }
      else { const raw = String((e && e.message) || e); say((bvErrorText(raw) || failText(e)).slice(0, 160), true); }
    } finally { busy = false; resetBtns(); railPaint(); }
  };
  const usdcIn = (sel) => { const v = parseUsdc($(sel).value); if (v === null || v <= 0n) throw new Error('Enter an amount in USDC, like 10.00'); return v; };

  /** the owner's agent vault (the game admits an agent only for a vault of the AgentVault factory) */
  async function agentVault() {
    if (!ADR.test(low(AGENT_VAULT_FACTORY))) return null;
    for (const stock of AGENT_VAULT_STOCKS) {
      const v = decodeAddress(await call(AGENT_VAULT_FACTORY, read.predict(owner, stock)).catch(() => '0x'));
      if (v && decodeWord(await call(MARKET, read.isFactoryVault(v, owner)).catch(() => '0x')) === 1n) return v;
    }
    return null;
  }

  /** the wallet node's head once it reached minBlock (waits up to ~20 s), as the tag to read at */
  async function freshTag() {
    for (let i = 0; i < 20; i++) {
      const t = bvReadTag(await eth('eth_blockNumber', []).catch(() => null), minBlock);
      if (t) return t;
      await sleep(1000);
    }
    return '0x' + minBlock.toString(16);
  }
  /* ── the Flow Rail: chips from the CHAIN (a step the chain shows done is ticked: a refresh in the middle of the flow says "waiting") ── */
  let railDone = setupDone({}), railPhase = 'idle', railFail = null, railSession = false, afterCreateFx = false;
  function railPaint() {
    const ol = $('#bvRail'), cap = $('#bvRailCap'), show = !!owner && !railDone.deposit;
    ol.hidden = !show; cap.hidden = !show;
    if (!show) return;
    const v = railView({ done: railDone, phase: railPhase, fail: railFail, session: railSession });
    ol.replaceChildren();
    for (const c of v.chips) {
      const li = document.createElement('li'); li.dataset.s = c.state; const b = document.createElement('b');
      if (c.state === 'done') { const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', 'M5 12.5l4.5 4.5L19 7.5'); svg.append(p); b.append(svg); }
      else b.textContent = String(c.n);
      li.append(b, document.createTextNode(c.label)); if (c.state === 'done') li.setAttribute('aria-label', c.label + ', done'); ol.append(li);
    }
    cap.textContent = v.caption;
  }
  async function railChain() {
    const av = await agentVault().catch(() => null);
    let offered = false;
    try { const pred = decodeAddress(await call(FACTORY, bvRead.predict(owner))); if (pred) { const o = decodeAgent(await call(MARKET, read.offeredAgent(pred, owner)).catch(() => '0x')); offered = !!o && low(o.owner) === owner; } } catch (_) { offered = false; }
    return setupDone({ hasAgentVault: !!av, offered });
  }
  const WORDS = ['No', 'One', 'Two', 'Three'];
  async function readState() {
    tag = await freshTag();
    try {
      const v = decodeAddress(await call(FACTORY, bvRead.vaultOf(owner)));
      const found = v && v !== ZERO ? low(v) : null;
      if (!found) return { vault: null };
      const [k, p, s, b, d, left, bal, ag] = await Promise.all([call(found, bvRead.keeper()), call(found, bvRead.paused()), call(found, bvRead.style()),
        call(found, bvRead.perBet()), call(found, bvRead.perDay()), call(found, bvRead.leftToday()), call(USDC, read.balanceOf(found)), call(MARKET, read.agents(found))]);
      const a = decodeAgent(ag);
      return { vault: found, keeper: low(decodeAddress(k)), paused: decodeWord(p) === 1n, style: Number(decodeWord(s) ?? 0n), perBet: decodeWord(b) ?? 0n, perDay: decodeWord(d) ?? 0n,
        left: decodeWord(left) ?? 0n, bal: decodeWord(bal) ?? 0n, admitted: !!a && low(a.owner) === owner, stopped: !!(a && a.stopped),
        agentVault: a && a.vault ? low(a.vault) : null, agentPerBet: a ? a.perBet : null, agentPerDay: a ? a.perDay : null };
    } finally { tag = 'latest'; }
  }
  /** read the chain and show the right state: no vault -> setup (step 1); vault -> dashboard. expect = what our last transaction wrote:
   *  re-read (up to ~15 s) until the chain shows it, so the card never shows the old state again after a signature */
  /* 2026-12-05 (Phil: "pourquoi il faut pas auto?"): after the switch to V3 this card read the V3 factory only, so a vault of the PREVIOUS
   *   game vanished from the page while it still held USDC (0xb991...: 1.058 USDC of refunds the server keeper had claimed into it).
   *   Taking it out is the owner's alone (BetVault.withdrawAll is onlyOwner: the keeper can never move a player's USDC), so it is shown here. */
  const OLD = cfg.legacy && ADR.test(low(cfg.legacy.factory)) && low(cfg.legacy.factory) !== low(FACTORY) ? low(cfg.legacy.factory) : null;
  let oldVault = null;
  async function paintOld() {
    const box = $('#bvOld'); if (!OLD || !owner || !box) return;
    const v = decodeAddress(await call(OLD, bvRead.vaultOf(owner)).catch(() => '0x'));
    oldVault = v && v !== ZERO ? low(v) : null;
    const bal = oldVault ? decodeWord(await call(USDC, read.balanceOf(oldVault)).catch(() => '0x')) : null;
    box.hidden = !oldVault || !bal; if (box.hidden) return;
    /* the exact amount (fmtUsdc cuts at 2 decimals: 1.058 showed as 1.05) */
    const s = bal.toString().padStart(7, '0'), exact = (s.slice(0, -6) + '.' + s.slice(-6)).replace(/0+$/, '').replace(/\.$/, '');
    $('#bvOldText').textContent = 'Your agent from the previous game holds ' + exact + ' USDC. That game opens no new markets: the server still collects its payouts and refunds into it, and only you can take them out.';
  }
  $('#bvOldWithdraw').onclick = act(async () => {
    if (!oldVault) return null;
    const r = await send(oldVault, bvData.withdrawAll(), 'Withdraw your previous agent to your wallet', btnUi($('#bvOldWithdraw')));
    say('Withdrawn to your wallet.', false, r && r.transactionHash); return null;
  });
  async function refresh(expect) {
    paintOld().catch(() => {});
    let st = await readState();
    for (let i = 0; expect && !bvSettled(st, expect) && i < 10; i++) { await sleep(1500); st = await readState(); }
    const late = expect && !bvSettled(st, expect);
    vault = st.vault; cur = vault ? st : null;
    $('#bvCreate').hidden = !!vault; $('#bvManage').hidden = !vault;
    $('#bvState').removeAttribute('aria-busy');
    if (!vault) {
      railDone = await railChain();
      const n = (railDone.vault ? 0 : 1) + (railDone.admit ? 0 : 1) + 1;
      $('#bvMakeNote').textContent = WORDS[n] + (n === 1 ? ' confirmation' : ' confirmations') + ', no USDC moves yet.';
      $('#bvState').textContent = late ? 'Your wallet\'s node has not seen your new agent yet: reload in a few seconds (do not create it again).' : '';
      railPaint(); return;
    }
    const view = bvView(cur, KEEPER);
    railDone = setupDone({ hasVault: true, bal: cur.bal }); railPhase = 'idle'; railFail = null; railPaint();
    if (afterCreateFx) { afterCreateFx = false; if (!railDone.deposit) { const box = $('#bvDepositBox'); box.classList.add('uxRise'); flashOnce(box); scrollStepIntoView(box); try { $('#bvAmt').focus({ preventScroll: true }); } catch (_) { /* no focus */ } } }
    $('#bvState').textContent = 'Your 24/7 agent exists. ' + view.statusText + (late ? ' (your wallet\'s node is still catching up: reload in a few seconds)' : '');
    const rows = $('#bvRows'); rows.textContent = '';
    for (const [k, v] of view.rows) { const tr = document.createElement('tr'); const a = document.createElement('td'); a.textContent = k; a.className = 'note'; const b = document.createElement('td'); b.textContent = v; b.style.textAlign = 'right'; tr.append(a, b); rows.append(tr); }
    const nx = $('#bvNext'); nx.textContent = view.next; nx.hidden = !view.next;
    if (document.activeElement !== $('#bvStyle')) $('#bvStyle').value = String(cur.style || 1); /* never under the owner's hand while the 30 s refresh runs */
    if (!$('#bvLimitsBox').open) { $('#bvNewPerBet').value = fmtUsdc(cur.perBet); $('#bvNewPerDay').value = fmtUsdc(cur.perDay); }
    $('#bvPause').textContent = view.pauseLabel; $('#bvPause').className = cur.paused ? 'prim' : '';
    $('#bvPauseNote').textContent = view.pauseNote;
    $('#bvRevoke').textContent = view.keeperLabel; $('#bvRevokeNote').textContent = view.keeperNote;
    $('#bvRevoke').disabled = !KEEPER && cur.keeper === ZERO;
    $('#bvGameRestart').hidden = !view.gameRestart;
    const link = $('#bvLink'); link.href = 'https://basescan.org/address/' + vault; link.hidden = false;
    fetch('/api/prediction/markets', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((m) => {
      if (vault !== st.vault) return;
      /* an answer without a bets list (the server still reading) is NOT "no bets": say so instead of "none yet" */
      if (!m || !Array.isArray(m.bets) || m.complete !== true) { $('#bvBets').textContent = 'Bets: the game feed is still loading (partial), retrying.'; $('#bvHist').textContent = ''; $('#bvOpen').textContent = ''; return; } /* a partial read is never shown as a count */
      const vb = bvVaultBets(m.bets, vault);
      const at = new Date().toISOString().slice(11, 16) + ' UTC';
      /* the history line: counts from the game's own feed; "waiting" = settled markets where the game still owes this vault (payoutOf > 0), read on chain */
      const hh = bvHistory(m.bets, m.open, m.history, m.leaderboard, vault);
      $('#bvHist').textContent = bvHistoryText(hh, null); $('#bvOpen').textContent = bvOpenText(hh);
      fetch('/api/prediction/betvault', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((c) => { if (vault === st.vault) $('#bvServer').textContent = bvServerText(c); }).catch(() => {});
      const ids = hh.settledIds.slice(-40);
      Promise.all(ids.map((id) => call(MARKET, read.payoutOf(id, vault)).then((x) => decodeWord(x) ?? 0n).catch(() => null))).then((ps) => {
        if (vault !== st.vault || ps.some((x) => x === null)) return;
        $('#bvHist').textContent = bvHistoryText(hh, ps.filter((x) => x > 0n).length);
        /* 2026-11-29 (Phil: "the vault lacks a manual claim"): the payouts still waiting can be pulled back by the owner now, without waiting for
         *   the keeper. market.claimFor(id, vault) is permissionless and always pays the VAULT, never the caller. */
        waitingIds = ids.filter((_, k) => ps[k] > 0n);
        const b = $('#bvClaim'); b.hidden = waitingIds.length === 0; b.textContent = 'Claim payouts now (' + waitingIds.length + ')';
      }).catch(() => {});
      $('#bvBets').textContent = (vb.count ? 'Bets so far: ' + vb.count + ' · last: ' + vb.last.slice(0, 3).map((x) => 'market ' + x.id + ' ' + (Number(x.side) === 0 ? 'YES' : 'NO') + ' ' + x.amount + ' USDC').join(', ') : 'Bets so far: none yet.') + ' · updated ' + at;
    }).catch(() => { $('#bvBets').textContent = 'Bets: not readable right now, retrying.'; });
  }

  async function connect(accs) {
    owner = low(accs && accs[0]);
    if (!ADR.test(owner)) throw new Error('No account in the wallet');
    let id = await eth('eth_chainId', []);
    if (BigInt(id) !== 8453n) {
      try { await eth('wallet_switchEthereumChain', [{ chainId: '0x2105' }]); }
      catch (e) { if (e && (e.code === 4902 || /unrecognized|not added|unknown chain/i.test(String(e.message)))) { try { await eth('wallet_addEthereumChain', [{ chainId: '0x2105', chainName: 'Base', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: ['https://mainnet.base.org'], blockExplorerUrls: ['https://basescan.org'] }]); } catch (_) { /* refused */ } } }
      id = await eth('eth_chainId', []);
      if (BigInt(id) !== 8453n) throw new Error('Switch your wallet to Base');
    }
    $('#bvConnect').hidden = true; $('#bvBox').hidden = false; say(''); skeleton($('#bvState'), 1);
  }
  $('#bvConnect').onclick = act(async () => { await connect(await eth('eth_requestAccounts', [])); });

  /** the agent vault the game admits agents for (one time). It used to be "step 0" of the old key flow above; it is now the first step of the
   *  one button: same calldata (agent-vault.js create, first admitted stock, the panel's default caps), same one-creation mark in localStorage. */
  /** 2026-12-09: the build half of createAgentVault, so the one-signature path can put the same creation call in its batch.
   *  -> { existe, vault (its address, predicted by the factory), factory, cd (the create calldata, null when it exists), mark } */
  async function planAgentVault() {
    const s = AGENT_VAULT_STOCKS.map(low).find((a) => POOLS_ACTIONS_AERODROME.has(a));
    const p = s ? POOLS_ACTIONS_AERODROME.get(s) : null;
    if (!p) throw new Error('No stock is open for an agent vault right now');
    const factory = decodeAddress(await call(MARKET, SEL.VAULT_FACTORY));
    if (!factory || low(factory) !== low(AGENT_VAULT_FACTORY)) throw new Error('the game reads another vault factory than the app: nothing sent');
    const c = await vaultSurChaine({ request: eth, factory, owner, stock: s });
    if (c.existe === null) throw new Error(c.why);
    const mark = 'agent-vault-create-v1-' + c.vault;
    let sent = false; try { const at = Number(localStorage.getItem(mark)); sent = at > 0 && Date.now() - at < 600000; } catch (_) { sent = false; } /* a mark older than 10 min (no receipt, no code on chain) is let go */
    if (!c.existe && sent) throw new Error('a creation was already sent from this browser: wait up to 10 minutes, then press again (nothing more sent)');
    let cd = null;
    if (!c.existe) {
      const D0 = VAULT_PANEL_DEFAULTS;
      const { caps } = capsFromPanel({ perTrade: D0.cap, tradesPerDay: D0.day, volume24h: D0.vol, stopLossPct: D0.loss, paceMin: D0.pace, slippagePct: D0.vcSlip, reverseDelay: D0.vcInverse });
      if (!caps) throw new Error('no starting limits: nothing sent');
      cd = VC.create(s, p.tickSpacing, caps);
    }
    return { existe: c.existe, vault: ADR.test(low(c.vault)) ? low(c.vault) : null, factory, cd, mark };
  }
  async function createAgentVault(ui, label, pl = null) {
    const { factory, cd, mark } = pl || await planAgentVault();
    if (cd) {
      try { localStorage.setItem(mark, String(Date.now())); } catch (_) { /* this page still sends it once */ }
      try { await send(factory, cd, label, ui); } catch (e) { try { localStorage.removeItem(mark); } catch (_) { /* nothing kept */ } throw e; }
    }
    for (let k = 0; k < 15; k++) { const v = await agentVault(); if (v) return v; await sleep(1500); }
    throw new Error('your vault is not read yet: wait a minute, then press again (no second creation is sent)');
  }
  $('#bvMake').onclick = act(async () => {
    if (!KEEPER) throw new Error('The server keeper is not named: creation is not offered');
    const perBet = usdcIn('#bvPerBet'), perDay = usdcIn('#bvPerDay'), style = Number($('#bvStyleNew').value);
    const why = capsCheck({ perBet, perDay, style });
    if (why) throw new Error(why);
    railSession = true; railFail = null;
    let av = await agentVault();
    const pred = decodeAddress(await call(FACTORY, bvRead.predict(owner)));
    if (!pred) throw new Error('The factory did not answer');
    const offer = decodeAgent(await call(MARKET, read.offeredAgent(pred, owner)).catch(() => '0x'));
    const needAdmit = !offer || low(offer.owner) !== owner;
    /* 2026-12-09 (owner: one signature for everything): every address is known before anything is sent — the agent vault's (predicted
     *   by its factory) and the 24/7 agent's (pred) — so the vault, the admission and the agent go as ONE all-or-nothing batch when the
     *   wallet takes one (enUnOuEtapes); otherwise the steps below, unchanged, one confirmation each. */
    const pl = av ? null : await planAgentVault();
    const avLot = av || (pl && pl.vault);
    const dCreate = bvData.create(KEEPER, perBet, perDay, style);
    const lot = avLot ? [...(pl && pl.cd ? [{ to: pl.factory, data: pl.cd, value: '0x0' }] : []),
      ...(needAdmit ? [{ to: MARKET, data: data.setAgent(pred, avLot, perBet, perDay), value: '0x0' }] : []), { to: FACTORY, data: dCreate, value: '0x0' }] : [];
    if (lot.length > 1) {
      if (pl && pl.cd) try { localStorage.setItem(pl.mark, String(Date.now())); } catch (_) { /* this page still sends it once */ }
      say('One signature for the ' + lot.length + ' steps (' + [pl && pl.cd ? 'your agent vault' : null, needAdmit ? 'the admission' : null, 'your 24/7 agent'].filter(Boolean).join(', ') + '): all of them go through, or none. Sign in your wallet…');
      let s;
      try { s = await enUnOuEtapes({ eth, owner, calls: lot, say: (t) => say(t), etapes: async () => null }); }
      catch (e) { if (pl && pl.cd) try { localStorage.removeItem(pl.mark); } catch (_) { /* nothing kept */ } throw e; }
      if (s.batched) {
        if (s.confirmed !== true) { say('Sent in one signature. The chain has not confirmed it yet: your agent shows here once it does.'); return null; }
        say('Created in one signature. Next: add USDC to let it bet.', false, s.hash);
        afterCreateFx = true;
        return { vault: low(pred) };
      }
      if (pl && pl.cd) try { localStorage.removeItem(pl.mark); } catch (_) { /* the steps below set it again */ }
    }
    const n = (av ? 0 : 1) + (needAdmit ? 1 : 0) + 1; let i = 0;
    /* one button, n wallet confirmations in a row: each receipt ticks its chip and the next confirmation opens by itself */
    const step = (id) => { i += 1; const u = btnUi($('#bvMake'), { i, n }); return (phase) => { u(phase); railPhase = phase === 'done' ? 'idle' : phase; if (phase === 'done') railDone = { ...railDone, [id]: true }; railPaint(); }; };
    const go = (id, t) => { const ui = step(id); return [(n > 1 ? i + '/' + n + ' ' : '') + t, ui]; };
    if (!av) { const [l, u] = go('vault', 'Create your agent vault'); av = await createAgentVault(u, l, pl); }
    if (needAdmit) { const [l, u] = go('admit', 'Admit your 24/7 agent'); await send(MARKET, data.setAgent(pred, av, perBet, perDay), l, u); }
    const [lc, uc] = go('create', 'Create your 24/7 agent');
    const r = await send(FACTORY, dCreate, lc, uc);
    const made = bvVaultFromReceipt(r, FACTORY, owner) || low(pred);
    say('Created. Next: add USDC to let it bet.', false, r && r.transactionHash);
    afterCreateFx = true;
    return { vault: made };
  });

  $('#bvDeposit').onclick = act(async () => {
    const amt = usdcIn('#bvAmt');
    const allowance = decodeWord(await call(USDC, read.allowance(owner, vault))) ?? 0n;
    const need = approveNeeded(allowance, amt);
    const n = need !== null ? 2 : 1; let i = 0;
    const ui = () => { i += 1; return btnUi($('#bvDeposit'), { i, n }); };
    const before = cur.bal;
    /* 2026-12-09: the exact approve and the deposit in ONE signature when the wallet takes an all-or-nothing batch; else the two steps */
    const dApprove = need !== null ? data.approve(vault, need) : null, dDeposit = bvData.deposit(amt);
    const calls = [...(dApprove ? [{ to: USDC, data: dApprove, value: '0x0' }] : []), { to: vault, data: dDeposit, value: '0x0' }];
    if (calls.length > 1) say('Allow exactly ' + fmtUsdc(need) + ' USDC and deposit ' + fmtUsdc(amt) + ' USDC: sign in your wallet…');
    const s = await enUnOuEtapes({ eth, owner, calls, say: (t) => say(t), etapes: async () => {
      if (dApprove) await send(USDC, dApprove, 'Allow exactly ' + fmtUsdc(need) + ' USDC', ui());
      return { r: await send(vault, dDeposit, 'Deposit ' + fmtUsdc(amt) + ' USDC', ui()) };
    } });
    if (s.batched && s.confirmed !== true) { say('Sent in one signature. The chain has not confirmed it yet: your balance shows it once it does.'); return null; }
    say('Deposited ' + fmtUsdc(amt) + ' USDC' + (s.batched ? ' — one signature for the approval and the deposit.' : '.'), false, s.batched ? s.hash : s.r && s.r.transactionHash);
    return { bal: before + amt };
  });
  let waitingIds = [];
  $('#bvClaim').onclick = act(async () => {
    const list = waitingIds.slice(0, 10); if (!list.length) throw new Error('nothing waiting to be claimed');
    let i = 0;
    for (const id of list) { i += 1; await send(MARKET, bvData.claimFor(id, vault), (list.length > 1 ? i + '/' + list.length + ' ' : '') + 'Claim market ' + id + ' into your vault', btnUi($('#bvClaim'), { i, n: list.length })); }
    say(list.length + ' payout' + (list.length > 1 ? 's' : '') + ' back in your vault.');
  });
  $('#bvWithdraw').onclick = act(async () => { const r = await send(vault, bvData.withdrawAll(), 'Withdraw everything to your wallet', btnUi($('#bvWithdraw'))); say('Withdrawn to your wallet.', false, r && r.transactionHash); return { bal: 0n }; });
  $('#bvSetLimits').onclick = act(async () => {
    const perBet = usdcIn('#bvNewPerBet'), perDay = usdcIn('#bvNewPerDay');
    const plan = bvLimitsPlan(cur, perBet, perDay);
    if (plan.why) throw new Error(plan.why);
    const n = (plan.vault ? 1 : 0) + (plan.market ? 1 : 0); let i = 0;
    if (plan.vault) await send(vault, bvData.setCaps(perBet, perDay, cur.style), (n > 1 ? ++i + '/' + n + ' ' : '') + 'Vault limits');
    if (plan.market) await send(MARKET, data.setAgent(vault, cur.agentVault, perBet, perDay), (n > 1 ? ++i + '/' + n + ' ' : '') + 'Game limits for your agent');
    $('#bvLimitsBox').open = false;
    say('Limits saved: at most ' + fmtUsdc(perBet) + ' USDC a bet, ' + fmtUsdc(perDay) + ' a day.');
    return { perBet, perDay };
  });
  $('#bvSetStyle').onclick = act(async () => {
    const style = Number($('#bvStyle').value);
    const why = capsCheck({ perBet: cur.perBet, perDay: cur.perDay, style });
    if (why) throw new Error(why);
    await send(vault, bvData.setCaps(cur.perBet, cur.perDay, style), 'Save the style');
    return { style };
  });
  $('#bvPause').onclick = act(async () => {
    const was = cur.paused;
    await send(vault, bvData.setPaused(!was), was ? 'Resume betting' : 'Pause betting');
    return { paused: !was };
  });
  $('#bvRevoke').onclick = act(async () => {
    if (KEEPER && cur.keeper === KEEPER) { await send(vault, bvData.setKeeper(ZERO), 'Turn off 24/7'); return { keeper: ZERO }; }
    if (KEEPER) { await send(vault, bvData.setKeeper(KEEPER), 'Turn 24/7 back on'); return { keeper: KEEPER }; }
    return null;
  });
  $('#bvGameRestart').onclick = act(async () => { await send(MARKET, data.setAgentStopped(vault, false), 'Resume in the game'); return { stopped: false }; });
  $('#bvCapNote').textContent = 'At most ' + fmtUsdc(HARD_DAY_CAP) + ' USDC a day, written in the vault contract.';
  /* the card follows the chain by itself (2026-11-26: an open tab showed the vault as it was hours ago): every 30 s, only while the tab is
   *   visible, no signature is pending and the limits form is not being edited. Read-only: never a signature. */
  setInterval(() => {
    if (!vault || busy || document.visibilityState !== 'visible' || $('#bvLimitsBox').open) return;
    refresh(null).catch(() => {});
  }, 30000);
  /* a reload keeps the dashboard: an already connected wallet answers eth_accounts without a popup */
  const known = await eth('eth_accounts', []).catch(() => []);
  if (Array.isArray(known) && known.length) act(async () => { await connect(known); })();
}
main();
