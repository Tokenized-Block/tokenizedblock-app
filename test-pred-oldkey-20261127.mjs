/* test-pred-oldkey-20261127.mjs (Phil t1052u): prediction.html keeps ONLY the 24/7 agent; the old-key rescue is a small collapsed entry under
 *   it, shown only when a key of this browser still holds something; the keeper's "nothing to bet (…)" is said in plain words.
 *   PROVES: the words (executed), the markup and the gate's code shape. DOES NOT PROVE the browser render (box E2E does). */
import { readFileSync } from 'node:fs';
const B = await import('./betvault.js');
const H = readFileSync(new URL('./prediction.html', import.meta.url), 'utf8');
let ok = 0, ko = 0; const t = (n, c, x) => { if (c) { ok++; console.log('  ok  ' + n); } else { ko++; console.log('KO  ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const W = B.bvWaitingText;
t('the reason Phil saw, in plain words', W('nothing to bet (20 price not read, 16 Daily/Weekly with no opponent yet)') === 'waiting for markets: 20 prices not published yet, 16 Daily/Weekly markets with no opponent yet', W('nothing to bet (20 price not read, 16 Daily/Weekly with no opponent yet)'));
t('singular', W('nothing to bet (1 price not read)') === 'waiting for markets: 1 price not published yet');
t('no detail', W('nothing to bet') === 'waiting for markets');
t('an unknown reason keeps its server words and count', W('nothing to bet (3 something new)') === 'waiting for markets: 3 something new');
t('cut at 80 chars by the server: still readable', /^waiting for markets: 20 prices not published yet, 16 Daily/.test(W('nothing to bet (20 price not read, 16 Daily/Weekly with no opponent y')), W('nothing to bet (20 price not read, 16 Daily/Weekly with no opponent y'));
t('another reason passes as it is', W('simulation budget of this round used') === 'simulation budget of this round used');
t('empty -> empty', W('') === '' && W(null) === '');
t('the full server line', B.bvServerText({ keeperState: 'ON', waiting: 'nothing to bet (20 price not read, 16 Daily/Weekly with no opponent yet)' }) === 'Server: running · no action since its last restart · waiting for markets: 20 prices not published yet, 16 Daily/Weekly markets with no opponent yet.');
t('OFF unchanged', B.bvServerText({ keeperState: 'OFF' }) === 'Server: OFF.' && B.bvServerText(null) === '');
t('rescue: summary is "Old agent key (rescue)", collapsed (no open attribute)', /<details class="card" id="owner" hidden>\s*<summary>Old agent key \(rescue\)<\/summary>/.test(H));
t('rescue: placed under the 24/7 card', /bv\.after\(oc\)/.test(H) && /24\/7 agent above plays instead/.test(H));
t('rescue: hidden until the check says a key holds something', /\$\('#owner'\)\.hidden = true; void rescueCheck\(\);/.test(H) && /\$\('#owner'\)\.hidden = !any;/.test(H));
t('rescue: USDC, ETH above gas, or a payout counts; a failed read shows it', /BigInt\(a\.usdc\) > 0n\) return true/.test(H) && /BigInt\(a\.eth\) > 21000n \*/.test(H) && /read\.payoutOf\(x\.id, addr\)/.test(H) && /catch \(_\) \{ return true; \}/.test(H));
t('rescue: only the PUBLIC address is taken from storage', /x\.address\)\)\) out\.add/.test(H) && !/oldKeyAddrs[\s\S]{0,600}\.key\b(?!\()/.test(H.slice(H.indexOf('const oldKeyAddrs'), H.indexOf('async function oldKeyHolds'))));
t('the rescue keeps exactly Claim, Withdraw and Export', /id="claim"/.test(H) && /id="withdraw"/.test(H) && /id="exportKey"/.test(H));
for (const s of ['Create the key', 'Advanced caps', 'Update the caps', 'Use another stock', 'Your agent vault (by stock)', 'Pause the agent', 'Resume the agent', 'Activate 1/2', '+ New agent'])
  t('legacy setup absent: ' + s, !H.includes(s));
console.log(ok + ' ok, ' + ko + ' ko'); process.exit(ko ? 1 : 0);
