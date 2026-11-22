/* test-bascule-skins-spin-20261112.mjs — THE APP FOLLOWS THE 1 USDC SKINS AND THE NEW SPIN ONLY BEHIND THEIR RECORD.
 * WHY: Phil 2026-11-12. With adresse null in skins-spin-deploiement.js nothing may change on screen or on the server. Once the noter wrote
 *   both addresses: the Skins tile and market mint on the 1 USDC Skins (the earlier collections stay read, so skin #1 stays visible and
 *   sellable), the Games spin uses the new Spin, the keeper settles the new Spin AND the earlier one, the fees page says 1 USDC, that a skin
 *   mint is not a play, and that the spin's dev share buys TBLOCK through the router.
 * A  EXECUTED  BEFORE the note (a COPY of the record with adresse / tx / bloc / nonceN reset to null): the active Skins is the pack's Skins at 10 USDC, SKINS_MINT = S, a skin counts as play, the served Spin
 *              is the live one (no router part, no earlier Spin), the XP sources are the two of before, the fees page says as before.
 * B  EXECUTED  a NOTED record (built by noterPaire from stub receipts on that null copy, in a COPY of the app modules, the tree untouched): every module
 *              above switches as said; the earlier skins contracts stay in BLOCKSKINS_LUS; a market call on the pack's Skins still builds;
 *              the router batch for the 1 USDC Skins = approve(P, 1 USDC) + pay(new Skins, 1 USDC, ...); the new sentences carry no jargon.
 * C  EXECUTED  a new Spin whose prize table differs from the live one is NOT served (the stated odds would be wrong): the live one stays.
 * E  EXECUTED  the REAL record, noted 2026-11-13 (nonceN 214): the app modules as they are in the tree follow the deployed pair: the 1 USDC
 *              Skins (CREATE(deployer, 214)) paid through P, not a play; the served Spin = CREATE(deployer, 215) with devRouteur, the earlier
 *              Spin (slots-deploiement.js, = the record's spinVivant) kept as avant; the fees page says 1 USDC. Addresses read, never typed.
 * D  SOURCE    serveur-web.js serves /api/slots from spin-actif.js with devRouteur, gives the keeper slotsAvant, uses sourcesSkins, serves
 *              the new files; app.html mints on EP.SKINS_MINT and says the router part of a spin; holders.html follows EP.SKINS_JOUE.
 * MUTANT_FICHIER + MUTANT_CHEMIN (muter-skins-spin.mjs): a mutated module is put in the module COPY under its own name. Counts itself. */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ICI = dirname(fileURLToPath(import.meta.url));
const imp = (dir, f) => import(pathToFileURL(join(dir, f)).href);
let n = 0, ko = 0;
const t = (label, cond) => { n += 1; if (cond === true) console.log('  ok   ' + label); else { ko += 1; console.log('  KO   ' + label); } };
const lire = (f) => readFileSync(join(ICI, f), 'utf8');
const texte = (h) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const JARGON = /not deployed|under review|fork test|\bv2\b|\bv3\b|\bV8\b/i;
/* 2026-11-22: the fees page sentences this bench pinned were rewritten on 2026-11-19 by the owner's decisions, and the six assertions
 *   that still quoted the old ones were red since then (the page was right, the bench was stale):
 *   - the Slots row is the router slots' row (slots-v3-deploiement.js) in EVERY state of the skins-spin record: the "paid out in batches"
 *     sentence and "the rest to TokenizedBlock. Prizes from" left the page; the row below is asserted whole, equal in A, B and E;
 *   - the monthly lock rewards are no longer shown: "…or the monthly lock rewards." and "(a heart, a TAM art mint or a skin mint)" are gone;
 *     a skin that is not a play reads "A skin mint does not count as play for the holders vault today."
 *   The copies run with the TBLOCK skins switch at null: CHIFFRES.skinsTb must be null there and the Skin row the USDC one. */
const LIGNE_SPIN = 'Slots spin 0.50 USDC Paid through the TBLOCK payment router: 10% (0.05 USDC) stays USDC for TokenizedBlock, the rest buys TBLOCK; 50% of that TBLOCK stays in the slots pot '
  + 'and the rest goes to the holders vault. A win is a share of the pot, paid in TBLOCK by the contract: from 0.5% to 50% of the pot, by points. A spin gets a share 21.06% of the time.';
const ligneSpin = (page) => (page.match(/Slots spin 0\.50 USDC[^]*?of the time\./) || [''])[0];
const SKIN_PAS_JEU = 'A skin mint does not count as play for the holders vault today.';

/* a copy of the app modules (root .js/.json), optionally with a noted record and mutated modules */
function copie(record, mutants = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'skspin-app-'));
  for (const f of readdirSync(ICI)) if (/\.(js|json)$/.test(f) && !f.startsWith('.mutant')) copyFileSync(join(ICI, f), join(dir, f));
  if (record) writeFileSync(join(dir, 'skins-spin-deploiement.js'), record);
  /* 2026-11-19: this bench replays the skins-spin switch (A, B, E on a copy) as it was BEFORE the V3 switch: the copy runs with V3_LIVE false */
  writeFileSync(join(dir, 'v3-live.js'), readFileSync(join(ICI, 'v3-live.js'), 'utf8').replace('export const V3_LIVE = true;', 'export const V3_LIVE = false;'));
  /* 2026-11-22: ... and before the TBLOCK skins (skins-tblock.js): the copy's switch is null, whatever the tree's holds (the stimulus is
   *   checked: a replace that matched nothing would silently keep BlockSkinsTB in the lists this bench counts) */
  const stb = readFileSync(join(ICI, 'skins-tblock.js'), 'utf8');
  const stbNul = stb.replace(/^export const SKINS_TBLOCK_ADDRESS = [^;\n]*;$/m, () => 'export const SKINS_TBLOCK_ADDRESS = null;').replace(/^export const SKINS_TBLOCK_BLOCK = [^;\n]*;$/m, () => 'export const SKINS_TBLOCK_BLOCK = null;');
  if (!/^export const SKINS_TBLOCK_ADDRESS = null;$/m.test(stbNul) || !/^export const SKINS_TBLOCK_BLOCK = null;$/m.test(stbNul)) throw new Error('the skins-tblock.js switch was not set to null in the copy');
  writeFileSync(join(dir, 'skins-tblock.js'), stbNul);
  for (const [nom, chemin] of Object.entries(mutants)) if (chemin) copyFileSync(chemin, join(dir, nom));
  return dir;
}
/* MUTANT_FICHIER / MUTANT_CHEMIN (muter-skins-spin.mjs): the mutated module, copied into the module COPY under its own name */
const MUT = process.env.MUTANT_FICHIER && process.env.MUTANT_CHEMIN ? { [process.env.MUTANT_FICHIER]: process.env.MUTANT_CHEMIN } : {};
const SPIN_ACTIF_SRC = MUT['spin-actif.js'] || join(ICI, 'spin-actif.js');

const SS = await imp(ICI, 'skins-spin.js');
const { SKINS_SPIN_DEPLOIEMENT: R } = await imp(ICI, 'skins-spin-deploiement.js');
const { SLOTS_DEPLOIEMENT: SL } = await imp(ICI, 'slots-deploiement.js');
const { ADRESSES_PACK_ECONOMIE_V2: AP } = await imp(ICI, 'economie-v2-pack-deploye.js');
const { BLOCKSKINS_DEPLOIEMENT } = await imp(ICI, 'blockskins-deploiement.js');
const { adresseCreate } = await imp(ICI, 'pack-economie-v2.js');
/* the record BEFORE the note: the real one with adresse / tx / bloc / nonceN reset to null (the noter changed nothing else) */
const NUL = (() => { const x = JSON.parse(JSON.stringify(R)); x.nonceN = null; for (const e of x.etapes) { e.adresse = null; e.tx = null; e.bloc = null; } return x; })();

console.log('— A. before the note (a null copy of the record): nothing changes');
{
  const dir = copie(SS.texteRecord(NUL), MUT);
  try {
    const AC = await imp(dir, 'blockskins-actif.js'), EP = await imp(dir, 'economie-pack.js'), SA = await imp(dir, 'spin-actif.js'), FR = await imp(dir, 'frais-risques.js');
    t('A the active Skins is the pack\'s Skins (S) at 10 USDC', AC.BLOCKSKINS === AP.S && AC.SKIN_MINT_TEXTE === '10 USDC' && AC.SKINS_UN === null);
    t('A the Skins the app mints on is S, and a skin counts as play', EP.SKINS_MINT === EP.SKINS && EP.SKINS === AP.S && EP.SKINS_JOUE === true);
    t('A the served Spin is the live one, no router part, no earlier Spin', SA.SPIN_ACTIF.contrat === SL.adresse && SA.SPIN_ACTIF.bloc === SL.bloc && SA.SPIN_ACTIF.devRouteur === null && SA.SPIN_ACTIF.avant === null);
    const anc = AC.contratActif(BLOCKSKINS_DEPLOIEMENT);
    t('A the XP sources are the two of before (skins = ' + anc.adresse.slice(0, 6) + '…, skinsPack = S)', JSON.stringify(AC.sourcesSkins()) === JSON.stringify([{ cle: 'skins', contrat: anc.adresse, bloc: anc.blocDeploiement }, { cle: 'skinsPack', contrat: AP.S, bloc: AC.SKINS_PACK.blocDeploiement }]));
    const page = texte(FR.rendre(FR.CHIFFRES, null));
    t('A fees page: the skin row as before (10 USDC, no "does not count as play")', /Skin 10 USDC/.test(page) && !/A skin mint does not count as play/.test(page));
    t('A fees page: the spin row is the router slots\' row, whole, with no router batches', ligneSpin(page) === LIGNE_SPIN && !/paid out in batches/.test(page));
    t('A fees page: the holders vault row still names skin mints; the monthly lock rewards are not on the page', page.includes('(hearts burned + the TBLOCK their TAM art and skin mints bought)') && !/TAM art mints bought/.test(page) && !/monthly lock rewards/.test(page));
    t('A fees page: no TBLOCK skins in this copy (its switch is null)', FR.CHIFFRES.skinsTb === null && !/of TBLOCK Paid in TBLOCK/.test(page));
    t('A holders vault rule text names skins', /\(hearts, TAM art, skins\)/.test(EP.texteRegleVault(Object.fromEntries(EP.REGLES_VAULT.map((k) => [k, 1n])))));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

console.log('— B. a noted record: everything follows it');
const N = 412, W = R.deployeur;
const H = ['0x' + 'a1'.repeat(32), '0x' + 'b2'.repeat(32)];
const hx = (x) => '0x' + BigInt(x).toString(16);
const note = await SS.noterPaire({ rec: NUL, hashes: H, verdicts: [{ ok: true }, { ok: true }],
  txs: [0, 1].map((k) => ({ hash: H[k], from: W, to: null, nonce: hx(N + k), input: SS.creationEtape(R, k), blockNumber: hx(56700000 + k) })),
  recus: [0, 1].map((k) => ({ transactionHash: H[k], status: '0x1', contractAddress: adresseCreate(W, N + k), blockNumber: hx(56700000 + k) })) });
t('B the stub note is accepted by noterPaire', note.ok === true);
const SK1 = adresseCreate(W, N).toLowerCase(), SP1 = adresseCreate(W, N + 1).toLowerCase();
{
  const dir = copie(note.texte, MUT);
  try {
    const AC = await imp(dir, 'blockskins-actif.js'), EP = await imp(dir, 'economie-pack.js'), SA = await imp(dir, 'spin-actif.js'), FR = await imp(dir, 'frais-risques.js'), BS = await imp(dir, 'blockskins.js');
    t('B the active Skins is the 1 USDC Skins, paid through the router P', AC.BLOCKSKINS === SK1 && AC.SKIN_MINT_TEXTE === '1 USDC' && AC.BLOCKSKINS_ACTIF.routeur === AP.P);
    t('B the earlier skins contracts stay read (skin #1 visible and sellable): the pack\'s Skins and the older ones, the new one last',
      AC.BLOCKSKINS_LUS[AC.BLOCKSKINS_LUS.length - 1] === SK1 && AC.BLOCKSKINS_LUS.includes(AP.S) && AC.BLOCKSKINS_LUS.length === 4);
    let marche = null; try { marche = BS.appelAcheter(1n, '0x0000000000000000000000000000000000000000', 1000000n, AP.S); } catch (e) { marche = e; }
    t('B a market call on the pack\'s Skins still builds, to that contract', marche && !(marche instanceof Error) && String(marche.to || '').toLowerCase() === AP.S);
    const corps = AC.skinsPrixCorps();
    t('B /api/skins/prix: router payment on the 1 USDC Skins, 1 USDC', corps.format === 'router' && corps.contract === SK1 && corps.priceUsdc === '1000000' && corps.router === AP.P);
    t('B the XP sources keep the two of before and add skinsUn from its own block', JSON.stringify(AC.sourcesSkins().map((s) => s.cle)) === '["skins","skinsPack","skinsUn"]' && AC.sourcesSkins()[2].contrat === SK1 && AC.sourcesSkins()[2].bloc === 56700000);
    t('B economie-pack: SKINS stays S (the vault and rewards game), SKINS_MINT = the 1 USDC Skins, not a play', EP.SKINS === AP.S && EP.SKINS_MINT === SK1 && EP.SKINS_JOUE === false);
    const [ap, pay] = EP.payBatch({ game: EP.SKINS_MINT, usdcIn: 1000000n, minOut: 1n, deadline: 2000000000n, data: EP.dataSkin({ block: '0xb2000000000000000000007afa7ed748b0874f27', recipe: 1n }) });
    t('B the batch: approve(P, exactly 1 USDC) on USDC, then pay(1 USDC Skins, 1 USDC, …) on P', ap.to === EP.USDC && ap.data === '0x095ea7b3' + EP.wAddr(AP.P) + EP.wUint(1000000n)
      && pay.to === AP.P && pay.data.slice(10, 74) === EP.wAddr(SK1) && pay.data.slice(74, 138) === EP.wUint(1000000n));
    t('B the mint price is read on the 1 USDC Skins', EP.VIEW.mintPriceSkin().to === SK1);
    t('B the holders vault rule text no longer names skins', /\(hearts, TAM art\)/.test(EP.texteRegleVault(Object.fromEntries(EP.REGLES_VAULT.map((k) => [k, 1n])))));
    const S = SA.SPIN_ACTIF;
    t('B the served Spin is the new one; its dev part goes through P to V, 10 %, 1 to 10 USDC a batch', S.contrat === SP1 && S.bloc === 56700001 && S.devRouteur && S.devRouteur.routeur === AP.P && S.devRouteur.vault === AP.V
      && S.devRouteur.devBps === 1000 && S.devRouteur.minBatch === '1000000' && S.devRouteur.maxBatch === '10000000');
    t('B the earlier Spin is kept for the keeper (its address, block and table)', S.avant && S.avant.contrat === SL.adresse && S.avant.bloc === SL.bloc && S.avant.table.join() === SL.constructeur.prizes.map(String).join());
    t('B the price, pot share and prizes served are the live Spin\'s', S.config.spinPrice === String(SL.constructeur.spinPrice) && S.config.potShareBps === SL.constructeur.potShareBps && S.config.prizes.join() === SL.constructeur.prizes.map(String).join());
    const page = texte(FR.rendre(FR.CHIFFRES, null));
    t('B fees page: Skin 1 USDC, through the router, and not a play', /Skin 1 USDC Paid through the TBLOCK payment router, like TAM art: 10% \(0\.10 USDC\) stays USDC for TokenizedBlock/.test(page) && page.includes(' ' + SKIN_PAS_JEU) && FR.CHIFFRES.skinsTb === null);
    const ligne = ligneSpin(page);
    t('B fees page: the spin row is the router slots\' row, the same as before the note (no router batches)', ligne === LIGNE_SPIN && !/paid out in batches/.test(page));
    t('B fees page: the holders vault row no longer names skin mints', page.includes('(hearts burned + the TBLOCK their TAM art mints bought)') && !/TAM art and skin mints bought/.test(page) && !/a TAM art mint or a skin mint/.test(page));
    const neuves = [SKIN_PAS_JEU, ligne, 'That part is paid out in batches through the TBLOCK payment router: 10% of each batch stays USDC, the rest buys TBLOCK for the holders vault.'];
    t('B the new sentences carry no internal jargon', neuves.every((s) => s && !JARGON.test(s)));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

console.log('— C. a new Spin with another table is not served');
{
  const autre = JSON.parse(JSON.stringify(note.rec));
  autre.etapes[1].config.prizes[15] = '4000000';
  const s = (await import(pathToFileURL(SPIN_ACTIF_SRC).href)).spinActif(SL, autre);
  t('C another prize table: the live Spin stays served, the reason said', s.contrat === SL.adresse && s.devRouteur === null && /does not keep the price, pot share and prizes/.test(s.refus));
  const s2 = (await import(pathToFileURL(SPIN_ACTIF_SRC).href)).spinActif(SL, note.rec);
  t('C the same table: the new Spin is served', s2.contrat === SP1 && s2.refus === null);
}

console.log('— E. the REAL record (noted 2026-11-13): the app as it is in the tree');
{
  const SKR = R.etapes[0].adresse, SPR = R.etapes[1].adresse;
  t('E the record is the note of nonce 214: Skins = CREATE(deployer, 214), Spin = CREATE(deployer, 215)', R.nonceN === 214 && SKR === adresseCreate(W, 214).toLowerCase() && SPR === adresseCreate(W, 215).toLowerCase());
  const dir = copie(null, MUT);
  try {
    const AC = await imp(dir, 'blockskins-actif.js'), EP = await imp(dir, 'economie-pack.js'), SA = await imp(dir, 'spin-actif.js'), FR = await imp(dir, 'frais-risques.js');
    t('E the active Skins is the deployed 1 USDC Skins, paid through the router P', AC.BLOCKSKINS === SKR && AC.SKIN_MINT_TEXTE === '1 USDC' && AC.BLOCKSKINS_ACTIF.routeur === AP.P && AC.SKINS_UN && AC.SKINS_UN.adresse === SKR && AC.SKINS_UN.mintPriceUsdc === '1000000');
    t('E the earlier skins contracts stay read, the deployed one last', AC.BLOCKSKINS_LUS[AC.BLOCKSKINS_LUS.length - 1] === SKR && AC.BLOCKSKINS_LUS.includes(AP.S) && AC.BLOCKSKINS_LUS.length === 4);
    t('E XP sources: skins, skinsPack, then skinsUn = the deployed Skins from its block 56675741', JSON.stringify(AC.sourcesSkins().map((s) => s.cle)) === '["skins","skinsPack","skinsUn"]' && AC.sourcesSkins()[2].contrat === SKR && AC.sourcesSkins()[2].bloc === 56675741);
    const corps = AC.skinsPrixCorps();
    t('E /api/skins/prix: router payment on the deployed Skins, 1 USDC', corps.format === 'router' && corps.contract === SKR && corps.priceUsdc === '1000000' && corps.router === AP.P);
    t('E economie-pack: SKINS stays S, SKINS_MINT = the deployed Skins, a skin does NOT count as play', EP.SKINS === AP.S && EP.SKINS_MINT === SKR && EP.SKINS_JOUE === false && EP.VIEW.mintPriceSkin().to === SKR);
    t('E the holders vault rule text no longer names skins', /\(hearts, TAM art\)/.test(EP.texteRegleVault(Object.fromEntries(EP.REGLES_VAULT.map((k) => [k, 1n])))));
    const S = SA.SPIN_ACTIF;
    t('E the served Spin is the deployed one (block 56675860), served without refusal', S.contrat === SPR && S.bloc === 56675860 && S.refus === null);
    t('E its devRouteur is set: P to V, 10 %, 1 to 10 USDC a batch', !!S.devRouteur && S.devRouteur.routeur === AP.P && S.devRouteur.vault === AP.V && S.devRouteur.devBps === 1000 && S.devRouteur.minBatch === '1000000' && S.devRouteur.maxBatch === '10000000');
    t('E avant = the earlier Spin (slots-deploiement.js, = the record\'s spinVivant), its block and table, for the keeper', !!S.avant && S.avant.contrat === SL.adresse && SL.adresse === R.sources.spinVivant && S.avant.bloc === SL.bloc
      && S.avant.table.join() === SL.constructeur.prizes.map(String).join() && S.avant.contrat !== SPR);
    t('E the price, pot share and prizes served are the earlier Spin\'s', S.config.spinPrice === String(SL.constructeur.spinPrice) && S.config.potShareBps === SL.constructeur.potShareBps && S.config.prizes.join() === SL.constructeur.prizes.map(String).join());
    const page = texte(FR.rendre(FR.CHIFFRES, null));
    t('E fees page: Skin 1 USDC through the router, not a play; the spin row is the router slots\' row', /Skin 1 USDC Paid through the TBLOCK payment router, like TAM art: 10% \(0\.10 USDC\) stays USDC for TokenizedBlock/.test(page) && page.includes(' ' + SKIN_PAS_JEU)
      && ligneSpin(page) === LIGNE_SPIN && !/paid out in batches/.test(page) && !/Skin 10 USDC/.test(page) && FR.CHIFFRES.skinsTb === null && !/of TBLOCK Paid in TBLOCK/.test(page));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  /* and the tree itself (not a copy): the same modules, imported where the server imports them */
  const AC0 = await imp(ICI, 'blockskins-actif.js'), EP0 = await imp(ICI, 'economie-pack.js'), SA0 = await imp(ICI, 'spin-actif.js');
  /* 2026-11-19 (V3 live): in the tree the active Skins are V3's K (a skin IS play); the deployed 1 USDC Skins stays read; the Spin is unchanged */
  t('E in the tree itself: active Skins = Skins V3 (play), the deployed 1 USDC Skins still read; served Spin = the deployed one', AC0.BLOCKSKINS === EP0.SKINS_MINT && !!AC0.SKINS_V3 && AC0.BLOCKSKINS === AC0.SKINS_V3.adresse && AC0.BLOCKSKINS_LUS.includes(SKR) && EP0.SKINS_JOUE === true
    && SA0.SPIN_ACTIF.contrat === SPR && !!SA0.SPIN_ACTIF.devRouteur && SA0.SPIN_ACTIF.avant && SA0.SPIN_ACTIF.avant.contrat === SL.adresse);
}

console.log('— D. the server, the app, the holders page (source)');
const SRV = lire('serveur-web.js'), APP = lire('app.html'), HOL = lire('holders.html');
const route = SRV.slice(SRV.indexOf("if (chemin === '/api/slots') {"), SRV.indexOf('/* ══ LES DUELS (2026-10-18)'));
t('D /api/slots serves SPIN_ACTIF (contract, block, config) and its devRouteur and earlier contract', /const contratSlots = SPIN_ACTIF \? SPIN_ACTIF\.contrat : null;/.test(route) && /const sc = SPIN_ACTIF\.config;/.test(route)
  && /devRouteur: SPIN_ACTIF\.devRouteur, contratAvant:/.test(route) && /bloc: SPIN_ACTIF\.bloc/.test(route));
t('D the keeper settles the served Spin and gets the earlier one as slotsAvant', /contrat: contratSlotsFiche, chainId: SLOTS_DEPLOIEMENT\.chaine, table: SPIN_ACTIF \? SPIN_ACTIF\.config\.prizes/.test(SRV)
  && /slotsAvant: SPIN_ACTIF && SPIN_ACTIF\.avant \? \{ contrat: SPIN_ACTIF\.avant\.contrat, table: SPIN_ACTIF\.avant\.table, bloc: SPIN_ACTIF\.avant\.bloc \} : null,/.test(SRV)
  && /const contratSlotsFiche = SPIN_ACTIF \? SPIN_ACTIF\.contrat : null;/.test(SRV));
t('D the XP sources come from sourcesSkins()', /\.\.\.sourcesSkins\(\)\.map\(\(s\) => \(\{ cle: s\.cle, genre: 'skins'/.test(SRV));
const servis = new Set([...(SRV.match(/const SERVIS\s*=\s*\[([\s\S]*?)\];/) || [, ''])[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
t('D the deploy page, the record, skins-spin.js and spin-actif.js are served', ['deployer-skins-spin.html', 'skins-spin-deploiement.js', 'skins-spin.js', 'spin-actif.js'].every((f) => servis.has(f)));
t('D app.html mints on EP.SKINS_MINT (the check and the batch), never on EP.SKINS', (APP.match(/EP\.SKINS_MINT/g) || []).length === 2 && !/EP\.SKINS\b(?!_)/.test(APP));
t('D app.html says the router part of a spin only when /api/slots serves devRouteur', /\+ \(j\.devRouteur && Number\(j\.devRouteur\.devBps\) > 0 \? ' That part is paid out in batches through the TBLOCK payment router: '/.test(APP));
/* 2026-11-19 (Phil): the games row and the monthly row no longer switch on SKINS_JOUE (the games row gives the 2 December date; the monthly
 *   row is gone) -> ONE play sentence follows EP.SKINS_JOUE: the TAM art and skins row */
t('D holders.html: the play sentence follows EP.SKINS_JOUE, the skin split is read on EP.SKINS_MINT', (HOL.match(/EP\.SKINS_JOUE \?/g) || []).length === 1 && /EP\.VIEW\.partJeu\(EP\.SKINS_MINT\)/.test(HOL));
for (const f of ['skins-spin.js', 'spin-actif.js', 'blockskins-actif.js', 'economie-pack.js', 'frais-risques.js', 'serveur-web.js', 'app.html', 'holders.html', 'slots-regleur.js', 'skins-spin-deploiement.js', 'deployer-skins-spin.html'])
  t('D ' + f + ' has no CR byte', !lire(f).includes('\r'));
console.log(n - ko + '/' + n + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
