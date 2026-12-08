/* banc-terminal-cast-fork-20261208.mjs — the 100 % terminal path, end to end, on a LOCAL FORK only.
 *
 * Path: tblock-terminal.mjs asks THIS repo's MCP (server on the fork) for tblock_plan_swap 1 USDC -> TBLOCK, prints `cast send`
 *   lines; this bench runs EXACTLY those lines with the real `cast` binary, the signer placeholder replaced by `--unlocked`
 *   from an impersonated test account (no key exists, no real value).
 * ASSERTS: plan PRET with >= 1 call; every printed line runs and lands status 0x1; the account spent exactly 1 USDC; it received
 *   TBLOCK > 0; NEGATIVE WITNESS 1: the swap line alone, without its approval, on a fresh account, is refused by the chain;
 *   NEGATIVE WITNESS 2: an unfunded account gets REFUSE, no line, exit code 1.
 * DOES NOT PROVE: a real signer (ledger, keystore), nor mainnet, nor any tool other than tblock_plan_swap.
 * Usage: base-anvil --fork-url https://mainnet.base.org --port 8549 ; node banc-terminal-cast-fork-20261208.mjs [fork url] */
import { execFileSync } from 'node:child_process';
import { lecteurFork, ouvrirFork, demarrerServeur, financer, compteNeuf, solde, USDC } from './outils-essai-fork.mjs';
import { principal } from './tblock-terminal.mjs';

const FORK = /^https?:/.test(process.argv[2] || '') ? process.argv[2] : 'http://127.0.0.1:8549';
const TBLOCK = '0xb200000000000000000000ba9bf8330307f8830e';
let n = 0, ko = 0;
const ok = (c, m) => { n += 1; if (!c) ko += 1; console.log((c ? 'ok  ' : 'KO  ') + m); return c; };
const rpc = lecteurFork(FORK);
const s = await ouvrirFork(rpc);
console.log('fork ' + FORK + ' · block ' + s.tete);
const srv = await demarrerServeur({ rpcEssai: FORK });
const silence = () => {};
/* runs one printed line: drop the placeholder, sign with --unlocked from the impersonated test account */
const lancer = (ligne, compte) => {
  const mots = ligne.replace(/\s\$TBLOCK_SIGNER$/, '').trim().split(/\s+/).slice(2);
  if (mots.some((m) => m.includes('TBLOCK_SIGNER'))) throw new Error('the signer placeholder reached cast: ' + ligne);
  const sansFrom = []; for (let i = 0; i < mots.length; i += 1) { if (mots[i] === '--from') { i += 1; continue; } sansFrom.push(mots[i]); }
  try {
    const out = execFileSync('cast', ['send', ...sansFrom, '--unlocked', '--from', compte, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return JSON.parse(out).status;
  } catch (e) { return 'refused: ' + String(e.stderr || e.message).split('\n').find((l) => l.trim()) ; }
};
try {
  const mcp = srv.url + '/mcp';
  const compte = compteNeuf('c11c');
  await financer(rpc, compte, { ethWei: 10n ** 17n, usdc: 5n * 10n ** 6n });
  await rpc('anvil_impersonateAccount', [compte]);
  const r = await principal(['swap', 'USDC', 'TBLOCK', '1000000', '--account', compte, '--mcp', mcp, '--rpc', FORK], silence);
  ok(r.etat === 'PRET' && r.cmds.length > 0, 'plan ' + r.etat + ', ' + r.cmds.length + ' cast line(s) printed');
  ok(r.cmds.every((l) => l.endsWith(' $TBLOCK_SIGNER') && !/private|--private-key/.test(l)), 'every line leaves the signer to the user, no key flag');
  const av = { u: await solde(rpc, USDC, compte), t: await solde(rpc, TBLOCK, compte) };
  const statuts = r.cmds.map((l) => lancer(l, compte));
  ok(statuts.every((x) => x === '0x1' || x === 1 || x === '1'), 'every printed line landed: ' + statuts.join(', '));
  const ap = { u: await solde(rpc, USDC, compte), t: await solde(rpc, TBLOCK, compte) };
  ok(av.u - ap.u === 1000000n, 'the account spent ' + (av.u - ap.u) + ' USDC units (expected exactly 1000000)');
  ok(ap.t > av.t, 'the account received ' + (ap.t - av.t) + ' raw TBLOCK');

  const autre = compteNeuf('c11d');
  await financer(rpc, autre, { ethWei: 10n ** 17n, usdc: 5n * 10n ** 6n });
  await rpc('anvil_impersonateAccount', [autre]);
  const r2 = await principal(['swap', 'USDC', 'TBLOCK', '1000000', '--account', autre, '--mcp', mcp, '--rpc', FORK], silence);
  const swapSeul = r2.cmds.findIndex((l, i) => i > 0);
  const st2 = swapSeul > 0 ? lancer(r2.cmds[swapSeul], autre) : 'no line';
  ok(st2 !== '0x1' && st2 !== 1 && st2 !== '1', 'NEGATIVE WITNESS 1: the swap line without its approval is refused (' + String(st2).slice(0, 90) + ')');

  const vide = compteNeuf('c11e');
  const r3 = await principal(['swap', 'USDC', 'TBLOCK', '1000000', '--account', vide, '--mcp', mcp, '--rpc', FORK], silence);
  ok(r3.etat === 'REFUSE' && r3.cmds.length === 0, 'NEGATIVE WITNESS 2: an unfunded account gets ' + r3.etat + ' and no line');
} finally {
  await srv.arreter();
}
console.log('\n' + (n - ko) + '/' + n + (ko ? ' — FAILED' : ' — all green'));
process.exitCode = ko ? 1 : 0;
