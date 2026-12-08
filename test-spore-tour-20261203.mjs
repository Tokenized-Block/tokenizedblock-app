/* test-spore-tour-20261203.mjs -- game828: the Spore and family tours, and the shadow gene count kept across a restart. */
import { readFileSync } from 'node:fs';
import { adresseDe } from './signeur-secp256k1.js';
import { TOUR_SPORE, TOUR_FAMILY, KEY_TOUR_SPORE, KEY_TOUR_FAMILY } from './spore-look.js';
let ok = 0, ko = 0; const t = (m, c, x = '') => { if (c) ok++; else { ko++; console.log('KO', m, x); } };
const L = (f) => readFileSync(f, 'utf8'), all = [...TOUR_SPORE, ...TOUR_FAMILY], words = all.map((c) => c.titre + ' ' + c.texte).join(' ');
t('each card has a target, a title and a short text', all.every((c) => c.cible.length && c.titre && c.texte.length > 20 && c.texte.length < 190), all.filter((c) => c.texte.length >= 190).map((c) => c.titre).join());
t('two "seen" keys', KEY_TOUR_SPORE !== KEY_TOUR_FAMILY);
t('no blanket loss line (owner 2026-12-08; the hatch checkbox keeps it), the Atlas is there, no internal or forbidden word', !/can be lost|can lose money/.test(words) && TOUR_SPORE.some((c) => /Atlas/.test(c.titre)) && TOUR_FAMILY.some((c) => /Atlas/.test(c.titre)) && !/neuron|\breal\b|keeper|shadow|\bv1\b|LLM/i.test(words));
const page = L('family.html') + L('family.js'), ids = (f) => [...new Set(f.flatMap((c) => c.cible).join(' ').match(/#[A-Za-z]+/g))];
t('every family target exists', ids(TOUR_FAMILY).every((i) => page.includes('id="' + i.slice(1) + '"')), ids(TOUR_FAMILY).join());
const sp = L('spore.html') + L('spore-page.js'); t('every Spore target exists', ids(TOUR_SPORE).every((i) => sp.includes('id="' + i.slice(1) + '"')), ids(TOUR_SPORE).join());
t('the family tour never opens by itself', /nom: 'tour_family', ancre: '#tourAnchor', auto: false/.test(L('family.js')) && /if \(auto && !tourDejaVu/.test(L('guide-tour.js')));
const S = L('serveur-web.js'), at = (x) => S.indexOf(x); t('the volume is defined before the keepers read it', at('\nconst VOLUME_SPORE') < at('\nconst surVolume') && at('\nconst surVolume') < at('\nconst memoireGenes') && at('\nconst memoireGenes') < at('optionsKeeperSpore(SPORE_FACTORY_ADR'), at('optionsKeeperSpore(SPORE_FACTORY_ADR'));
t('the genes are still in shadow', /genes: 'shadow' \/\* spore-genes\.js \*\/, memoireGenes: memoireGenes\(factory\)/.test(S));
const { randomBytes } = await import('node:crypto'), CLE = '0x' + randomBytes(32).toString('hex'); /* a throwaway key of this test, never written */
const { creerKeeperSpore } = await import('./spore-keeper.js'); const mk = (m) => creerKeeperSpore({ cle: CLE, factory: '0x' + '1'.repeat(40), factoryBlock: 1, usdc: '0x' + '2'.repeat(40), keeperAttendu: adresseDe(CLE).toLowerCase(), rpc: async () => null, genes: 'shadow', memoireGenes: m }).etat().genes;
t('the count comes back after a restart', mk({ lire: () => ({ seen: 7, ecarts: { solo: 2 }, derniers: [{ kind: 'solo' }] }), ecrire() {} }).seen === 7);
t('an unreadable file starts at zero', mk({ lire: () => { throw new Error('disk'); }, ecrire() {} }).seen === 0 && mk(null).seen === 0 && mk({ lire: () => ({ seen: 'x' }), ecrire() {} }).seen === 0);
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
