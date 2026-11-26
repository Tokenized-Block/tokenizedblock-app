/* betvault-page.js -- prediction.html's "24/7 agent (BetVault)" card (D:\tmp\forge-betvault, NOT DEPLOYED). The card stays HIDDEN and this
 *   module makes no wallet call unless the server names a BetVault factory (/api/prediction/betvault answers only when BETVAULT_FACTORY is
 *   set). For the connected owner: create (offer the predicted vault as an agent with setAgent, then factory create; 2 signatures),
 *   deposit (USDC approve of the exact amount only when the allowance is short, then deposit), withdraw all, style, pause, stop / restore
 *   the server keeper. Every send is simulated first (eth_call from the owner). Text only: no HTML from data, no address written as text. */
import { data, read, approveNeeded, parseUsdc, fmtUsdc, decodeAgent, RECEIPT_WAIT_MS, RECEIPT_EVERY_MS } from './prediction.js';
import { PREDICTION_V1 } from './prediction-v1-deploiement.js';
import { PREDICTION_V1_DEPLOYE } from './prediction-v1-deploye.js';
import { AGENT_VAULT_FACTORY, AGENT_VAULT_STOCKS } from './agent-vault-deploiement.js';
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
  const say = (t, warn) => { const o = $('#bvSay'); o.textContent = t; o.className = 'say' + (warn ? ' ko' : ''); };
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
  async function send(to, d, label) {
    say(label + ': checking first…');
    await simulate(owner, to, d);
    say(label + ': sign in your wallet…');
    const h = await eth('eth_sendTransaction', [{ from: owner, to, data: d, value: '0x0' }]);
    say(label + ': sent, waiting for the chain…');
    const r = await receipt(h);
    say(label + ': done.');
    return r;
  }
  const act = (fn) => async () => {
    if (busy) return; busy = true;
    try { const expect = await fn(); await refresh(expect || null); } catch (e) { const raw = String((e && e.message) || e); say((bvErrorText(raw) || raw).slice(0, 160), true); } finally { busy = false; }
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
  async function refresh(expect) {
    let st = await readState();
    for (let i = 0; expect && !bvSettled(st, expect) && i < 10; i++) { await sleep(1500); st = await readState(); }
    const late = expect && !bvSettled(st, expect);
    vault = st.vault; cur = vault ? st : null;
    $('#bvCreate').hidden = !!vault; $('#bvManage').hidden = !vault;
    if (!vault) { $('#bvState').textContent = late ? 'Your wallet\'s node has not seen your new agent yet: reload in a few seconds (do not create it again).' : 'No 24/7 agent yet. Step 1: set its limits and style, then create it (2 signatures, no USDC moves).'; return; }
    const view = bvView(cur, KEEPER);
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
      Promise.all(hh.settledIds.slice(-40).map((id) => call(MARKET, read.payoutOf(id, vault)).then((x) => decodeWord(x) ?? 0n).catch(() => null))).then((ps) => {
        if (vault !== st.vault || ps.some((x) => x === null)) return;
        $('#bvHist').textContent = bvHistoryText(hh, ps.filter((x) => x > 0n).length);
      }).catch(() => {});
      $('#bvBets').textContent = (vb.count ? 'Bets so far: ' + vb.count + ' · last: ' + vb.last.slice(0, 3).map((x) => 'market ' + x.id + ' ' + (Number(x.side) === 0 ? 'YES' : 'NO') + ' ' + x.amount + ' USDC').join(', ') : 'Bets so far: none yet.') + ' · updated ' + at;
    }).catch(() => { $('#bvBets').textContent = 'Bets: not readable right now, retrying.'; });
  }

  async function connect(accs) {
    owner = low(accs && accs[0]);
    if (!ADR.test(owner)) throw new Error('No account in the wallet');
    const id = await eth('eth_chainId', []);
    if (BigInt(id) !== 8453n) throw new Error('Switch your wallet to Base');
    $('#bvConnect').hidden = true; $('#bvBox').hidden = false; say('');
  }
  $('#bvConnect').onclick = act(async () => { await connect(await eth('eth_requestAccounts', [])); });

  $('#bvMake').onclick = act(async () => {
    if (!KEEPER) throw new Error('The server keeper is not named: creation is not offered');
    const perBet = usdcIn('#bvPerBet'), perDay = usdcIn('#bvPerDay'), style = Number($('#bvStyleNew').value);
    const why = capsCheck({ perBet, perDay, style });
    if (why) throw new Error(why);
    const av = await agentVault();
    if (!av) throw new Error('Create your agent vault first (step 0 above): the game admits agents for an agent vault owner only');
    const pred = decodeAddress(await call(FACTORY, bvRead.predict(owner)));
    if (!pred) throw new Error('The factory did not answer');
    const offer = decodeAgent(await call(MARKET, read.offeredAgent(pred, owner)).catch(() => '0x'));
    if (!offer || low(offer.owner) !== owner) await send(MARKET, data.setAgent(pred, av, perBet, perDay), '1/2 Admit your 24/7 agent');
    const r = await send(FACTORY, bvData.create(KEEPER, perBet, perDay, style), '2/2 Create your 24/7 agent');
    const made = bvVaultFromReceipt(r, FACTORY, owner) || low(pred);
    say('Created. Step 2: deposit USDC to let it bet.');
    return { vault: made };
  });

  $('#bvDeposit').onclick = act(async () => {
    const amt = usdcIn('#bvAmt');
    const allowance = decodeWord(await call(USDC, read.allowance(owner, vault))) ?? 0n;
    const need = approveNeeded(allowance, amt);
    if (need !== null) await send(USDC, data.approve(vault, need), 'Allow exactly ' + fmtUsdc(need) + ' USDC');
    const before = cur.bal;
    await send(vault, bvData.deposit(amt), 'Deposit ' + fmtUsdc(amt) + ' USDC');
    say('Deposited.');
    return { bal: before + amt };
  });
  $('#bvWithdraw').onclick = act(async () => { await send(vault, bvData.withdrawAll(), 'Withdraw everything to your wallet'); say('Withdrawn to your wallet.'); return { bal: 0n }; });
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
    if (KEEPER && cur.keeper === KEEPER) { await send(vault, bvData.setKeeper(ZERO), 'Stop the server'); return { keeper: ZERO }; }
    if (KEEPER) { await send(vault, bvData.setKeeper(KEEPER), 'Let the server bet again'); return { keeper: KEEPER }; }
    return null;
  });
  $('#bvGameRestart').onclick = act(async () => { await send(MARKET, data.setAgentStopped(vault, false), 'Restart in the game'); return { stopped: false }; });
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
