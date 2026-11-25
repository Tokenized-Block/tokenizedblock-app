/* betvault-page.js -- prediction.html's "24/7 agent (BetVault)" card (D:\tmp\forge-betvault, NOT DEPLOYED). The card stays HIDDEN and this
 *   module makes no wallet call unless the server names a BetVault factory (/api/prediction/betvault answers only when BETVAULT_FACTORY is
 *   set). For the connected owner: create (offer the predicted vault as an agent with setAgent, then factory create; 2 signatures),
 *   deposit (USDC approve of the exact amount only when the allowance is short, then deposit), withdraw all, style, pause, stop / restore
 *   the server keeper. Every send is simulated first (eth_call from the owner). Text only: no HTML from data, no address written as text. */
import { data, read, approveNeeded, parseUsdc, fmtUsdc, decodeAgent, RECEIPT_WAIT_MS, RECEIPT_EVERY_MS } from './prediction.js';
import { PREDICTION_V1 } from './prediction-v1-deploiement.js';
import { PREDICTION_V1_DEPLOYE } from './prediction-v1-deploye.js';
import { AGENT_VAULT_FACTORY, AGENT_VAULT_STOCKS } from './agent-vault-deploiement.js';
import { bvData, bvRead, factoryFromEnv, capsCheck, decodeWord, decodeAddress, STYLES, HARD_DAY_CAP, bvErrorText } from './betvault.js';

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
  const call = (to, d) => eth('eth_call', [{ to, data: d }, 'latest']);
  const sleep = (ms) => new Promise((o) => setTimeout(o, ms));
  let owner = null, vault = null, cur = null, busy = false;

  async function simulate(from, to, d) { await eth('eth_call', [{ from, to, data: d, value: '0x0' }, 'latest']); }
  async function receipt(h) {
    for (const t0 = Date.now(); Date.now() - t0 < RECEIPT_WAIT_MS; await sleep(RECEIPT_EVERY_MS)) {
      const r = await eth('eth_getTransactionReceipt', [h]).catch(() => null);
      if (r) { if (String(r.status) !== '0x1') throw new Error('the transaction failed on chain'); return r; }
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
    await receipt(h);
    say(label + ': done.');
  }
  const act = (fn) => async () => {
    if (busy) return; busy = true;
    try { await fn(); await refresh(); } catch (e) { const raw = String((e && e.message) || e); say((bvErrorText(raw) || raw).slice(0, 160), true); } finally { busy = false; }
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

  async function refresh() {
    const v = decodeAddress(await call(FACTORY, bvRead.vaultOf(owner)));
    vault = v && v !== ZERO ? v : null;
    $('#bvCreate').hidden = !!vault; $('#bvManage').hidden = !vault;
    if (!vault) { $('#bvState').textContent = 'No 24/7 agent yet. Create it below: 2 signatures, no USDC moves until you deposit.'; return; }
    const [k, p, s, b, d, left, bal, ag] = await Promise.all([call(vault, bvRead.keeper()), call(vault, bvRead.paused()), call(vault, bvRead.style()),
      call(vault, bvRead.perBet()), call(vault, bvRead.perDay()), call(vault, bvRead.leftToday()), call(USDC, read.balanceOf(vault)), call(MARKET, read.agents(vault))]);
    const a = decodeAgent(ag);
    cur = { keeper: decodeAddress(k), paused: decodeWord(p) === 1n, style: Number(decodeWord(s) ?? 0n), perBet: decodeWord(b) ?? 0n, perDay: decodeWord(d) ?? 0n,
      left: decodeWord(left) ?? 0n, bal: decodeWord(bal) ?? 0n, admitted: !!a && low(a.owner) === owner, stopped: !!(a && a.stopped) };
    const run = !cur.admitted ? 'not admitted in the game yet' : cur.stopped ? 'stopped in the game' : cur.paused ? 'paused' : KEEPER && cur.keeper === KEEPER ? 'running 24/7' : 'server stopped (no keeper)';
    $('#bvState').textContent = 'Your 24/7 agent: ' + run + ' · ' + fmtUsdc(cur.bal) + ' USDC in the vault · style ' + (STYLES[cur.style] || '?') + ' · ' + fmtUsdc(cur.left)
      + ' of ' + fmtUsdc(cur.perDay) + ' USDC left today · at most ' + fmtUsdc(cur.perBet) + ' a bet';
    $('#bvStyle').value = String(cur.style || 1);
    $('#bvPause').textContent = cur.paused ? 'Resume' : 'Pause';
    $('#bvRevoke').textContent = KEEPER && cur.keeper === KEEPER ? 'Stop the server' : 'Let the server bet again';
    $('#bvRevoke').disabled = !KEEPER && cur.keeper === ZERO;
    const link = $('#bvLink'); link.href = 'https://basescan.org/address/' + vault; link.hidden = false;
  }

  $('#bvConnect').onclick = act(async () => {
    const accs = await eth('eth_requestAccounts', []);
    owner = low(accs && accs[0]);
    if (!ADR.test(owner)) throw new Error('No account in the wallet');
    const id = await eth('eth_chainId', []);
    if (BigInt(id) !== 8453n) throw new Error('Switch your wallet to Base');
    $('#bvConnect').hidden = true; $('#bvBox').hidden = false; say('');
  });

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
    await send(FACTORY, bvData.create(KEEPER, perBet, perDay, style), '2/2 Create your 24/7 agent');
    say('Created. Deposit USDC to let it bet.');
  });

  $('#bvDeposit').onclick = act(async () => {
    const amt = usdcIn('#bvAmt');
    const allowance = decodeWord(await call(USDC, read.allowance(owner, vault))) ?? 0n;
    const need = approveNeeded(allowance, amt);
    if (need !== null) await send(USDC, data.approve(vault, need), 'Allow exactly ' + fmtUsdc(need) + ' USDC');
    await send(vault, bvData.deposit(amt), 'Deposit ' + fmtUsdc(amt) + ' USDC');
    say('Deposited.');
  });
  $('#bvWithdraw').onclick = act(async () => { await send(vault, bvData.withdrawAll(), 'Withdraw everything to your wallet'); say('Withdrawn to your wallet.'); });
  $('#bvSetStyle').onclick = act(async () => {
    const style = Number($('#bvStyle').value);
    const why = capsCheck({ perBet: cur.perBet, perDay: cur.perDay, style });
    if (why) throw new Error(why);
    await send(vault, bvData.setCaps(cur.perBet, cur.perDay, style), 'Save the style');
  });
  $('#bvPause').onclick = act(async () => { await send(vault, bvData.setPaused(!cur.paused), cur.paused ? 'Resume' : 'Pause'); });
  $('#bvRevoke').onclick = act(async () => {
    if (KEEPER && cur.keeper === KEEPER) await send(vault, bvData.setKeeper(ZERO), 'Stop the server');
    else if (KEEPER) await send(vault, bvData.setKeeper(KEEPER), 'Let the server bet again');
  });
  $('#bvCapNote').textContent = 'At most ' + fmtUsdc(HARD_DAY_CAP) + ' USDC a day, written in the vault contract.';
}
main();
