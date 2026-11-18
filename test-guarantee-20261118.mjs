/* test-guarantee-20261118.mjs -- guarantee.js (the deploy record of TBlockClaimGuarantee) against the record, the source and tampered copies.
 *   PROVES: the served record is intact and names V and the pack deployer; the verifier's constants are the source's; a tampered vault word,
 *   deployer, data or runtime is refused; a record not marked ready offers nothing to sign. Does NOT prove: the deploy itself (fork test). */
import { readFileSync } from 'node:fs';
import * as G from './guarantee.js';
import { GUARANTEE_DEPLOIEMENT as D } from './guarantee-deploiement.js';
import { ADRESSES_PACK_ECONOMIE_V2 } from './economie-v2-pack-deploye.js';
let ok = 0, ko = 0;
const t = (m, c, vu = '') => { if (c) ok++; else { ko++; console.log('KO', m, vu); } };
const faux0 = await G.integrite(D);
t('the served record is intact', faux0.length === 0, faux0.join(', '));
t('it names V', D.parametres.vault === String(ADRESSES_PACK_ECONOMIE_V2.V).toLowerCase());
t('pret is a boolean (true only after the go of Phil, given 2026-11-18)', typeof D.pret === 'boolean');
t('address and tx are both set or both null', (D.adresse === null) === (D.tx === null));
const src = readFileSync(new URL('./contracts/src/TBlockClaimGuarantee.sol', import.meta.url), 'utf8');
const k = (n) => { const m = src.match(new RegExp('constant ' + n + ' = ([0-9_]+)( days)?')); return m ? Number(m[1].replace(/_/g, '')) * (m[2] ? 86400 : 1) : null; };
t('PHOTO_WINDOW = source', k('PHOTO_WINDOW') === G.REGLE.photoWindowS, k('PHOTO_WINDOW'));
t('GUARANTEE_WINDOW = source', k('GUARANTEE_WINDOW') === G.REGLE.guaranteeWindowS, k('GUARANTEE_WINDOW'));
t('PHOTO_FLOOR_BPS = source', k('PHOTO_FLOOR_BPS') === G.REGLE.photoFloorBps, k('PHOTO_FLOOR_BPS'));
const autre = '0x' + '77'.repeat(20);
const altV = { ...D, parametres: { vault: autre }, creation: D.creation.slice(0, -64) + autre.slice(2).padStart(64, '0') };
t('another vault word is refused', (await G.integrite(altV)).length > 0);
t('a vault shown that is not the word signed is refused', (await G.integrite({ ...D, parametres: { vault: autre } })).some((x) => /constructor word/.test(x)));
t('another deployer is refused', (await G.integrite({ ...D, deployeur: autre })).some((x) => /deployer/.test(x)));
t('a changed byte of the data is refused', (await G.integrite({ ...D, creation: D.creation.slice(0, 100) + (D.creation[100] === 'a' ? 'b' : 'a') + D.creation.slice(101) })).some((x) => /sha256/.test(x)));
t('another chain is refused', (await G.integrite({ ...D, chaine: 1 })).some((x) => /Base/.test(x)));
const rpc = async () => { throw new Error('no read expected'); };
const p = await G.planDeploiement({ ...D, pret: false }, rpc, D.deployeur);
t('not ready: nothing to sign', p.pret === false && /not marked ready/.test(p.raison), p.raison);
const p2 = await G.planDeploiement({ ...D, pret: true, adresse: null, tx: null }, async (m) => (m === 'eth_chainId' ? '0x2105' : null), autre);
t('ready but another wallet: refused', p2.pret === false && /not the deployer/.test(p2.raison), p2.raison);
t('lines name V', G.lignes(D).some(([, v]) => v === D.parametres.vault));
console.log(ok + '/' + (ok + ko) + (ko ? ' — RED' : ' — green'));
process.exit(ko ? 1 : 0);
