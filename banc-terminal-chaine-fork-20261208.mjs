/* banc-terminal-chaine-fork-20261208.mjs — the terminal path beyond the swap: swap -> spin -> Game of Life -> lock, on a LOCAL FORK.
 *
 * Each step: tblock-terminal.mjs asks THIS repo's MCP (server on the fork) for the plan, prints `cast send` lines; the bench runs
 *   EXACTLY those lines with the real `cast`, the $TBLOCK_SIGNER placeholder replaced by `--unlocked` from an impersonated test
 *   account (no key, no real value).
 * ASSERTS per step: the plan is PRET with >= 1 line, every line lands 0x1, and the TBLOCK balance moves the way the step says
 *   (swap: up; spin, life, lock: down).
 * DOES NOT PROVE: a real signer, mainnet, the spin's prize or the Life outcome (only that the paid call lands), nor the other tools.
 * Usage: base-anvil --fork-url https://mainnet.base.org --port 8549 ; node banc-terminal-chaine-fork-20261208.mjs [fork url] */
import { execFileSync } from 'node:child_process';
import { lecteurFork, ouvrirFork, demarrerServeur, financer, compteNeuf, solde } from './outils-essai-fork.mjs';
import { principal, appelerOutil, appelsDuPlan, commandesCast } from './tblock-terminal.mjs';
import { planLife } from './mcp-life.js';
import * as EP_V3 from './economie-v3.js';
import { LIFE_ENTRY_DEPLOIEMENT } from './life-entry-deploiement.js';
import { LIFE_REVIVE_DEPLOIEMENT } from './life-revive-deploiement.js';

const FORK = /^https?:/.test(process.argv[2] || '') ? process.argv[2] : 'http://127.0.0.1:8549';
const TBLOCK = '0xb200000000000000000000ba9bf8330307f8830e';
let n = 0, ko = 0;
const ok = (c, m) => { n += 1; if (!c) ko += 1; console.log((c ? 'ok  ' : 'KO  ') + m); return c; };
const rpc = lecteurFork(FORK);
const s = await ouvrirFork(rpc);
console.log('fork ' + FORK + ' · block ' + s.tete);
const srv = await demarrerServeur({ rpcEssai: FORK });
const lancer = (ligne, compte) => {
  const mots = ligne.replace(/\s\$TBLOCK_SIGNER$/, '').trim().split(/\s+/).slice(2);
  if (mots.some((m) => m.includes('TBLOCK_SIGNER'))) throw new Error('the signer placeholder reached cast: ' + ligne);
  const args = []; for (let i = 0; i < mots.length; i += 1) { if (mots[i] === '--from') { i += 1; continue; } args.push(mots[i]); }
  try { return JSON.parse(execFileSync('cast', ['send', ...args, '--unlocked', '--from', compte, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })).status; }
  catch (e) { return 'refused: ' + String(e.stderr || e.message).split('\n').find((l) => l.trim()); }
};
try {
  const mcp = srv.url + '/mcp';
  const w = compteNeuf('c130');
  await financer(rpc, w, { ethWei: 10n ** 17n, usdc: 20n * 10n ** 6n });
  await rpc('anvil_impersonateAccount', [w]);
  const tb = () => solde(rpc, TBLOCK, w);
  const etape = async (nom, argv, sens) => {
    const r = await principal([...argv, '--mcp', mcp, '--rpc', FORK], () => {});
    if (!ok(r.etat === 'PRET' && r.cmds.length > 0, nom + ': plan ' + r.etat + ', ' + r.cmds.length + ' line(s)' + (r.pourquoi ? ' — ' + r.pourquoi : ''))) return null;
    const av = await tb();
    const st = r.cmds.map((l) => lancer(l, w));
    ok(st.every((x) => x === '0x1'), nom + ': every line landed (' + st.join(', ').slice(0, 160) + ')');
    const ap = await tb();
    ok(sens > 0 ? ap > av : ap < av, nom + ': TBLOCK ' + (ap >= av ? '+' : '') + (ap - av) + ' raw');
    return r;
  };
  /* a birth paired with ETH: the block's address is in the plan; after the lines run it must have code on chain (a B20 answers 0xef…) */
  const avEth = BigInt(await rpc('eth_getBalance', [w, 'latest']));
  const naissance = await principal(['plan', 'tblock_plan_birth', 'name=Terminal Bench', 'symbol=TBENCH', 'account=' + w, 'salt=banc-terminal-' + w.slice(2, 14), '--mcp', mcp, '--rpc', FORK], () => {});
  const adrBlock = naissance.plan && (naissance.plan.block && (naissance.plan.block.adresse || naissance.plan.block.address || naissance.plan.block));
  if (ok(naissance.etat === 'PRET' && naissance.cmds.length > 0 && /^0x[0-9a-fA-F]{40}$/.test(String(adrBlock)), 'birth (ETH pair): plan ' + naissance.etat + (naissance.pourquoi ? ' (' + naissance.pourquoi + ')' : '') + ', ' + naissance.cmds.length + ' line(s), block ' + adrBlock)) {
    const st = naissance.cmds.map((l) => lancer(l, w));
    ok(st.every((x) => x === '0x1'), 'birth: every line landed (' + st.join(', ') + ')');
    const code = await rpc('eth_getCode', [adrBlock, 'latest']);
    ok(code && code !== '0x', 'birth: the block has code on chain now (' + String(code).slice(0, 10) + ')');
    const paye = avEth - BigInt(await rpc('eth_getBalance', [w, 'latest']));
    const fee = BigInt((naissance.plan.cout && naissance.plan.cout.totalEthWei) || 0);
    ok(fee > 0n && paye >= fee, 'birth: the wallet paid ' + paye + ' wei (gas included) >= the plan\'s total ' + fee + ' wei');
  }
  await etape('swap 10 USDC -> TBLOCK', ['swap', 'USDC', 'TBLOCK', '10000000', '--account', w], +1);
  await etape('spin x1', ['plan', 'tblock_plan_spin', 'wallet=' + w, 'spins=1'], -1);

  /* the season runs in the LIVE server's engine, not on chain: the fork server answers NON_MESURE (seen 2026-12-08), so the
   * playing block is read from production (read only) and its entry is planned and signed on the fork */
  let vie = await appelerOutil(mcp, 'tblock_life_state', {});
  if (vie.etat === 'NON_MESURE') { console.log('     fork server: ' + vie.pourquoi + ' — reading the playing blocks from production');
    process.env.TBLOCK_MONITOR = '1'; vie = await appelerOutil('https://tokenizedblock.space/mcp', 'tblock_life_state', {}); }
  const joue = (vie.blocks || vie.joueurs || []).find((b) => b && /^0x[0-9a-fA-F]{40}$/.test(b.adr || b.address || ''));
  if (ok(!!joue, 'tblock_life_state names a playing block' + (joue ? ': ' + (joue.sym || joue.symbol) : ' — keys: ' + Object.keys(vie).join(',')))) {
    /* tblock_plan_life on the fork server also answers NON_MESURE (no season engine there). The SAME planner the MCP calls
     * (serveur-web.js: planLife with LIFE.state(), the V3 entry/revive contracts) is run here with the fork as rpc and the
     * LIVE season body from production; its calls go through the same commandesCast as the CLI. */
    const live = await fetch('https://tokenizedblock.space/api/life/live', { headers: { 'x-ms-monitor': '1' } }).then((r) => r.text());
    const p = await planLife({ rpc, live, tblock: TBLOCK, block: joue.adr || joue.address, wallet: w, mode: 'auto',
      le: EP_V3.choisir(EP_V3.LIFE_ENTRY_V3, LIFE_ENTRY_DEPLOIEMENT.adresse), lr: EP_V3.choisir(EP_V3.LIFE_REVIVE_V3, LIFE_REVIVE_DEPLOIEMENT.adresse) });
    const cmds = commandesCast(appelsDuPlan(p), { rpc: FORK, compte: w });
    if (ok(p.etat === 'PRET' && cmds.length > 0, 'Game of Life ' + p.mode + ' ' + (joue.sym || '') + ' (planner direct): ' + p.etat + ', ' + cmds.length + ' line(s)' + (p.pourquoi ? ' — ' + p.pourquoi : ''))) {
      const av = await tb(); const st = cmds.map((l) => lancer(l, w)); const ap = await tb();
      ok(st.every((x) => x === '0x1'), 'Game of Life: every line landed (' + st.join(', ') + ')');
      ok(av - ap === BigInt(p.priceTblockRaw), 'Game of Life: TBLOCK -' + (av - ap) + ' raw = exactly the price read on chain (' + p.priceTblockRaw + ')');
    }
  }
  const reste = await tb();
  await etape('lock half the TBLOCK for 7 days', ['plan', 'tblock_plan_lock', 'action=lock', 'wallet=' + w, 'amount=' + (reste / 2n).toString(), 'days=7'], -1);
} finally {
  await srv.arreter();
}
console.log('\n' + (n - ko) + '/' + n + (ko ? ' — FAILED' : ' — all green'));
process.exitCode = ko ? 1 : 0;
