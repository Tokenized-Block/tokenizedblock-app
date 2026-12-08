/* banc-terminal-outils-fork-20261209.mjs — the terminal path for the tools the first benches left out, on a LOCAL FORK only.
 *
 * Owner's ask (2026-12-08): "a real signer; a birth with enter_life; hatch, heart, skin, bank, prediction, BetVault, TAM — simulate".
 * 1. REAL SIGNER: a throwaway keystore made by `cast wallet new` for this run (fork only, no real value); the printed line runs in a
 *    real shell with TBLOCK_SIGNER="--keystore <file> --password <pw>", so `$TBLOCK_SIGNER` is expanded exactly as for a user.
 * 2. Every other tool: tblock-terminal.mjs asks THIS repo's MCP (server on the fork) for the plan; the printed lines run with the real
 *    `cast`, from an impersonated test account (--unlocked). A tool that is not PRET/APPROBATIONS is reported with its reason, as is.
 * 3. birth + enter_life: the fork server has no season engine (NON_MESURE), so the SAME planner the server calls (planBirthLife with
 *    the V3 entry contract) extends the fork's birth plan with the LIVE season read from production.
 * DOES NOT PROVE: a Ledger; mainnet; the atomicity of the birth + Life batch (an EOA on the fork sends the calls one by one: this shows
 *   the sequence passes, not that a wallet batches it); what a Spore, a bet or a loan does after the call lands.
 * Usage: base-anvil --fork-url https://mainnet.base.org --port 8549 ; node banc-terminal-outils-fork-20261209.mjs [fork url] */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lecteurFork, ouvrirFork, demarrerServeur, financer, compteNeuf, solde, USDC } from './outils-essai-fork.mjs';
import { principal, appelerOutil, appelsDuPlan, commandesCast } from './tblock-terminal.mjs';
import { planBirthLife } from './mcp-birth-life.js';
import * as EP_V3 from './economie-v3.js';
import { LIFE_ENTRY_DEPLOIEMENT } from './life-entry-deploiement.js';

const FORK = /^https?:/.test(process.argv[2] || '') ? process.argv[2] : 'http://127.0.0.1:8549';
const TBLOCK = '0xb200000000000000000000ba9bf8330307f8830e';
const PROD = 'https://tokenizedblock.space';
let n = 0, ko = 0;
const ok = (c, m) => { n += 1; if (!c) ko += 1; console.log((c ? 'ok  ' : 'KO  ') + m); return c; };
const note = (m) => console.log('    ' + m);
const rpc = lecteurFork(FORK);
const s = await ouvrirFork(rpc);
console.log('fork ' + FORK + ' · block ' + s.tete);
/* the Spore factory is a Railway env var: read the LIVE one from production's answer (never typed from memory) */
const FACTORY = (await fetch(PROD + '/api/spores', { headers: { 'x-ms-monitor': '1' } }).then((r) => r.json())).factory;
console.log('Spore factory read from production: ' + FACTORY);
/* the BetVault factory and its keeper are Railway env vars too: read the LIVE ones from production's /api/prediction/betvault */
const BV = await fetch(PROD + '/api/prediction/betvault', { headers: { 'x-ms-monitor': '1' } }).then((r) => r.json()).catch(() => ({}));
console.log('BetVault factory / keeper read from production: ' + BV.factory + ' / ' + BV.keeper);
const A40 = (x) => /^0x[0-9a-fA-F]{40}$/.test(String(x));
const srv = await demarrerServeur({ rpcEssai: FORK, env: { ...(A40(FACTORY) ? { SPORE_FACTORY: FACTORY } : {}), ...(A40(BV.factory) ? { BETVAULT_FACTORY: BV.factory } : {}), ...(A40(BV.keeper) ? { BETVAULT_ESSAI_KEEPER: BV.keeper } : {}),
  /* the prediction game production serves (v3) is chosen by Railway env too; its deploy block is not exposed, so the fork head is given:
   * the plans target the SAME contract as production, only the fork server's log history starts empty */
  ...(A40(BV.game) ? { PREDICTION_V3_ADDRESS: BV.game, PREDICTION_V3_BLOCK: String(s.tete) } : {}) } });
console.log('prediction game served on the fork = production v3 ' + BV.game + ' (from block ' + s.tete + ', history empty)');
const mcp = srv.url + '/mcp';
const lancer = (ligne, compte) => {
  const mots = ligne.replace(/\s\$TBLOCK_SIGNER$/, '').trim().split(/\s+/).slice(2);
  if (mots.some((m) => m.includes('TBLOCK_SIGNER'))) throw new Error('the signer placeholder reached cast: ' + ligne);
  const args = []; for (let i = 0; i < mots.length; i += 1) { if (mots[i] === '--from') { i += 1; continue; } args.push(mots[i]); }
  try { return JSON.parse(execFileSync('cast', ['send', ...args, '--unlocked', '--from', compte, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })).status; }
  catch (e) { return 'refused: ' + String(e.stderr || e.message).split('\n').find((l) => l.trim()); }
};
const tout = (st) => st.length > 0 && st.every((x) => x === '0x1');
/* one tool through the CLI: plan, then every printed line; returns the plan for the caller's own checks */
const outil = async (nom, argv, w) => {
  let r = await principal([...argv, '--mcp', mcp, '--rpc', FORK], () => {});
  if (r.etat === 'NON_MESURE' && /busy|retry|timeout|aborted/i.test(String(r.pourquoi))) {
    note(nom + ': ' + r.pourquoi + ' — one retry in 60 s'); await new Promise((o) => setTimeout(o, 60000));
    r = await principal([...argv, '--mcp', mcp, '--rpc', FORK], () => {}); }
  const signable = (r.etat === 'PRET' || r.etat === 'APPROBATIONS') && r.cmds.length > 0;
  if (!ok(signable, nom + ': ' + r.etat + ', ' + r.cmds.length + ' line(s)' + (r.pourquoi ? ' — ' + String(r.pourquoi).slice(0, 200) : ''))) return { ...r, landed: false };
  const st = r.cmds.map((l) => lancer(l, w));
  ok(tout(st), nom + ': every line landed (' + st.join(', ').slice(0, 200) + ')');
  return { ...r, landed: tout(st) };
};
let dossier = null;
try {
  /* 1. a REAL signer: an encrypted keystore, the printed line run by a real shell that expands $TBLOCK_SIGNER */
  dossier = mkdtempSync(join(tmpdir(), 'tblock-ks-'));
  const pw = 'fork-only-' + Date.now();
  execFileSync('cast', ['wallet', 'new', dossier, '--unsafe-password', pw], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const fichier = join(dossier, readdirSync(dossier)[0]);
  const ks = execFileSync('cast', ['wallet', 'address', '--keystore', fichier, '--password', pw], { encoding: 'utf8' }).trim().toLowerCase();
  await financer(rpc, ks, { ethWei: 10n ** 17n, usdc: 5n * 10n ** 6n });
  const rk = await principal(['swap', 'USDC', 'TBLOCK', '1000000', '--account', ks, '--mcp', mcp, '--rpc', FORK], () => {});
  if (ok(rk.etat === 'PRET' && rk.cmds.length > 0, 'keystore signer: swap plan ' + rk.etat + ', ' + rk.cmds.length + ' line(s) for ' + ks)) {
    const av = await solde(rpc, TBLOCK, ks);
    const st = rk.cmds.map((l) => {
      try {
        const out = execFileSync('bash', ['-c', l + ' --json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, TBLOCK_SIGNER: '--keystore ' + fichier + ' --password ' + pw } });
        return JSON.parse(out).status;
      } catch (e) { return 'refused: ' + String(e.stderr || e.message).split('\n').find((x) => x.trim()); }
    });
    ok(tout(st), 'keystore signer: every printed line, run AS PRINTED in bash, landed (' + st.join(', ').slice(0, 200) + ')');
    ok((await solde(rpc, TBLOCK, ks)) > av, 'keystore signer: the keystore wallet received TBLOCK');
    let sans = 'not run';
    try { execFileSync('bash', ['-c', rk.cmds[0]], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, TBLOCK_SIGNER: '' } }); sans = 'sent'; }
    catch (e) { sans = 'refused'; }
    ok(sans === 'refused', 'NEGATIVE WITNESS: the same line with TBLOCK_SIGNER unset is refused by cast (' + sans + ')');
  }

  /* 2. the other tools, one test account */
  const w = compteNeuf('c150');
  await financer(rpc, w, { ethWei: 10n ** 18n, usdc: 200n * 10n ** 6n });
  await rpc('anvil_impersonateAccount', [w]);
  await outil('swap 40 USDC -> TBLOCK (to pay the TBLOCK tools)', ['swap', 'USDC', 'TBLOCK', '40000000', '--account', w], w);

  let u = await solde(rpc, USDC, w);
  const h = await outil('hatch a Spore with 15 USDC', ['plan', 'tblock_plan_hatch', 'wallet=' + w, 'amount=15000000'], w);
  if (h.landed) ok(u - (await solde(rpc, USDC, w)) === 15000000n, 'hatch: exactly 15 USDC left the wallet');

  process.env.TBLOCK_MONITOR = '1';
  const vie = await appelerOutil(PROD + '/mcp', 'tblock_life_state', {});
  const bloc = vie.blocks && vie.blocks.find((b) => b.stock) || (vie.blocks || [])[0];
  note('block used for heart / skin / TAM: ' + (bloc ? bloc.sym + ' ' + bloc.adr : 'none'));
  if (bloc) {
    const lk = await outil('lock TBLOCK 7 days (hearts need TBLOCK kept locked)', ['plan', 'tblock_plan_lock', 'action=lock', 'wallet=' + w,
      'amount=' + ((await solde(rpc, TBLOCK, w)) / 2n).toString(), 'days=7'], w);
    let t = await solde(rpc, TBLOCK, w);
    const he = await outil('heart x1 ' + bloc.sym, ['plan', 'tblock_plan_heart', 'block=' + bloc.adr, 'wallet=' + w, 'count=1'], w);
    if (he.landed) ok((await solde(rpc, TBLOCK, w)) < t, 'heart: TBLOCK went down');
    t = await solde(rpc, TBLOCK, w);
    const sk = await outil('skin for ' + bloc.sym, ['plan', 'tblock_plan_skin', 'block=' + bloc.adr, 'wallet=' + w, 'hues:=[10,60,120,180,240,300,350]'], w);
    if (sk.landed) ok((await solde(rpc, TBLOCK, w)) < t, 'skin: TBLOCK went down');
    u = await solde(rpc, USDC, w);
    const tam = await outil('TAM art drawn by ' + bloc.sym, ['plan', 'tblock_plan_tam', 'wallet=' + w, 'block=' + bloc.adr], w);
    if (tam.landed) ok(u - (await solde(rpc, USDC, w)) === 5000000n, 'TAM: exactly 5 USDC left the wallet');
    void lk;
  }

  /* bank: read the markets on the fork server, lend 1 unit-sized amount of the loan asset when it is USDC */
  /* the market list comes from the Morpho API, which the test network guard blocks on the fork server: read it from production
   * (read only); the plan itself is built on the fork server, which re-reads the market on chain */
  let bm = await appelerOutil(mcp, 'tblock_bank_markets', {});
  if (!(bm.markets || bm.marches || []).length) { note('fork server: ' + (bm.pourquoi || 'no market') + ' — market list read from production'); bm = await appelerOutil(PROD + '/mcp', 'tblock_bank_markets', {}); }
  const marches = bm.markets || bm.marches || [];
  /* market shape read from production 2026-12-09: { id, collateral: {address}, loan: {address, symbol}, availableRaw, ... } */
  const mUsdc = marches.find((m) => String(m.loan && m.loan.address || '').toLowerCase() === USDC);
  note('bank markets read: ' + marches.length + (bm.pourquoi ? ' — ' + bm.pourquoi : '') + (mUsdc ? ', USDC-loan market ' + String(mUsdc.id || mUsdc.marketId).slice(0, 12) + '…' : ', no USDC-loan market found (keys: ' + Object.keys(bm).join(',') + ')'));
  if (mUsdc) {
    u = await solde(rpc, USDC, w);
    const bk = await outil('bank: lend 2 USDC', ['plan', 'tblock_plan_bank', 'action=lend', 'wallet=' + w, 'market=' + (mUsdc.id || mUsdc.marketId), 'amount=2000000'], w);
    if (bk.landed) { const parti = u - (await solde(rpc, USDC, w)); const fee = BigInt(Math.round(Number((bm.serviceFeeBps && bm.serviceFeeBps.lend) || 0) * 2000000 / 10000));
      ok(parti === 2000000n + fee || parti === 2000000n, 'bank lend: ' + parti + ' USDC units left the wallet (2000000 lent + service fee ' + (bm.serviceFeeBps && bm.serviceFeeBps.lend) + ' bps = ' + fee + ')'); }
  }

  /* BetVault: create (agent vault + admission + the BetVault), then deposit 1 USDC */
  const bv = await outil('BetVault create (0.10 a bet, 1 USDC a day)', ['plan', 'tblock_plan_betvault', 'action=create', 'wallet=' + w, 'perBet=100000', 'perDay=1000000', 'style=none'], w);
  if (bv.landed) {
    const again = await principal(['plan', 'tblock_plan_betvault', 'action=create', 'wallet=' + w, 'perBet=100000', 'perDay=1000000', '--mcp', mcp, '--rpc', FORK], () => {});
    note('BetVault create asked again after it landed: ' + again.etat + (again.pourquoi ? ' — ' + String(again.pourquoi).slice(0, 160) : ''));
    u = await solde(rpc, USDC, w);
    const dp = await outil('BetVault deposit 1 USDC', ['plan', 'tblock_plan_betvault', 'action=deposit', 'wallet=' + w, 'amount=1000000'], w);
    if (dp.landed) ok(u - (await solde(rpc, USDC, w)) === 1000000n, 'BetVault deposit: exactly 1 USDC left the wallet');
  }

  /* prediction: a bet from the owner wallet (not an admitted agent key) must be refused with a reason; report the open markets */
  let pm = await appelerOutil(mcp, 'tblock_prediction_markets', {});
  if (!(pm.open || []).length) { note('fork server: no prediction market (' + (pm.pourquoi || pm.etat || '?') + ') — list read from production'); pm = await appelerOutil(PROD + '/mcp', 'tblock_prediction_markets', {}); }
  /* shape read from production: { open: [{ id, stock, betting, ... }], due } */
  const ouverts = pm.open || [];
  note('prediction markets read on the fork: ' + ouverts.length + (pm.pourquoi ? ' — ' + pm.pourquoi : ''));
  const m0 = ouverts.find((m) => m.betting === true);
  if (!m0) note('prediction: no market takes bets right now (' + ouverts.length + ' listed, betting=false on all) — bet not tested');
  if (m0) {
    const pb = await principal(['plan', 'tblock_plan_prediction', 'action=bet', 'wallet=' + w, 'market=' + String(m0.id), 'side=yes', 'amount=100000', '--mcp', mcp, '--rpc', FORK], () => {});
    /* the witness counts only if the refusal names the agent key: a refusal for another reason proves nothing here */
    ok(pb.etat === 'REFUSE' && pb.cmds.length === 0 && /not admitted/.test(String(pb.pourquoi)), 'NEGATIVE WITNESS: a bet from a wallet that is not an admitted agent key is refused for THAT reason: ' + pb.etat + ' — ' + String(pb.pourquoi || '').slice(0, 160));
  }

  /* 3. birth + enter_life: the fork's birth plan, extended by the server's own planner with the LIVE season */
  let nb = await appelerOutil(mcp, 'tblock_plan_birth', { name: 'Terminal Life', symbol: 'TLIFE', account: w, salt: 'banc-life-' + w.slice(2, 14) });
  if (nb.etat !== 'PRET') { note('birth plan: ' + nb.etat + ' — ' + nb.pourquoi + ' — one retry in 60 s'); await new Promise((o) => setTimeout(o, 60000));
    nb = await appelerOutil(mcp, 'tblock_plan_birth', { name: 'Terminal Life', symbol: 'TLIFE', account: w, salt: 'banc-life-' + w.slice(2, 14) }); }
  const live = await fetch(PROD + '/api/life/live', { headers: { 'x-ms-monitor': '1' } }).then((r) => r.text());
  const bl = await planBirthLife({ birth: nb, rpc, live, tblock: TBLOCK, wallet: w, le: EP_V3.choisir(EP_V3.LIFE_ENTRY_V3, LIFE_ENTRY_DEPLOIEMENT.adresse) });
  if (ok(bl.etat === 'PRET' && bl.atomicRequired === true, 'birth + enter_life (server planner, live season): ' + bl.etat + ', atomicRequired=' + bl.atomicRequired + ', ' + (bl.aSigner || []).length + ' calls' + (bl.pourquoi ? ' — ' + String(bl.pourquoi).slice(0, 160) : ''))) {
    const st = commandesCast(appelsDuPlan(bl), { rpc: FORK, compte: w }).map((l) => lancer(l, w));
    ok(tout(st), 'birth + enter_life: the whole sequence lands on the fork (' + st.join(', ') + ') — sequence, not atomicity');
    const adr = bl.block && (bl.block.adresse || bl.block.address || bl.block);
    const code = await rpc('eth_getCode', [adr, 'latest']);
    ok(code && code !== '0x', 'birth + enter_life: the new block has code (' + String(code).slice(0, 6) + ')');
  }
} finally {
  await srv.arreter();
  if (dossier) rmSync(dossier, { recursive: true, force: true });
}
console.log('\n' + (n - ko) + '/' + n + (ko ? ' — some steps did not pass (each says why above)' : ' — all green'));
process.exitCode = ko ? 1 : 0;
