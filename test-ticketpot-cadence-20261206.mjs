/* test-ticketpot-cadence-20261206.mjs -- game885: the ticket pot timer (every 60 s, two pots) re-read the week's pot and the claimable past
 *   week's pot at EVERY tick (prod 06/12, /sante sansEtiquette: ticketpot-attestation lireJour ~500 calls / 10 min; both pots at 0 for 7 days).
 *   Runs the REAL lireTicketPotSrv cut from serveur-web.js (or the file in argv[2], RED witness on the old version), mounted like
 *   test-ticketpot-jours-passes-20261024.mjs, with lireJour counted per day.
 *   Proves: on a Wednesday the week's pot and last week's pot are read once a minute -> once per 5 min; the week's pot is still read EVERY
 *   minute on its own day (the day it can be funded); a failed read is retried at the next tick; yesterday (the Close button) every minute.
 *   DOES NOT PROVE: the prod count after the deploy (read /sante again). */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const ICI = path.dirname(fileURLToPath(import.meta.url));
let ok = 0, ko = 0;
const t = (m, c, d) => { if (c) { ok++; console.log('  ok  ' + m); } else { ko++; console.log('KO  ' + m + (d !== undefined ? ' -- ' + JSON.stringify(d) : '')); } };
const SRC = fs.readFileSync(process.argv[2] ? path.resolve(process.argv[2]) : path.join(ICI, 'serveur-web.js'), 'utf8').replace(/\r\n/g, '\n');
const P = await import(pathToFileURL(path.join(ICI, 'ticketpot-plan.js')).href);
const S = await import(pathToFileURL(path.join(ICI, 'tirage-saison.js')).href);
const CT = '0x' + 'c2'.repeat(20), OWN = '0x' + '0a'.repeat(20), VER = '0x' + '3'.repeat(40);
const T = Math.floor(Date.UTC(2026, 9, 28, 12) / 1000); /* Wednesday 28/10 12:00 UTC */
const AUJ = Math.floor(T / 86400), DIM = AUJ - 3; /* Sunday 25/10: last day of the previous week */

function monterSrv(horloge, chaine) {
  const a = SRC.indexOf('const ticketpotSrv = {'), b = SRC.lastIndexOf('/*', SRC.indexOf('LES DUELS LUS SUR LA CHAINE'));
  if (a < 0 || b < a) throw new Error('server cut not found');
  class D extends Date { constructor(...x) { if (x.length) super(...x); else super(horloge.t * 1000); } static now() { return horloge.t * 1000; } }
  const lireJour = async (io, day) => {
    chaine.lus[day] = (chaine.lus[day] || 0) + 1;
    if (chaine.panne.has(day)) throw new Error('rpc');
    return { verifier: VER, chaine: 8453, enPause: false, ferme: day === DIM, potAtClose: 0n, reste: 0n };
  };
  const deps = {
    TICKETPOT_DEPLOIEMENT: { adresse: CT, bloc: 1 }, cacheTemporise: () => ({}), jourDe: S.jourDe, JOUR_MS: S.JOUR_MS, dayDeJourIdPot: P.dayDeJourId, lireJourTicketPot: lireJour,
    rpcServeur: async (m) => { if (m === 'eth_call') return '0x' + '0'.repeat(24) + OWN.slice(2); throw new Error('rpc ' + m); }, selecteurSrv: () => '0x8da5cb5b',
    saisonDe: S.saisonDe, jourSemaineReclamable: P.jourSemaineReclamable, jourIdDeDayPot: P.jourIdDeDay, reclamablePotSrv: P.claimableUntil, revenu: { ticketpotSig: {} },
    Date: D, setTimeout: () => ({ unref() {} }), setInterval: () => ({ unref() {} }),
  };
  const noms = Object.keys(deps);
  return new Function(...noms, SRC.slice(a, b) + '\nreturn { lire: lireTicketPotSrv, json: ticketpotJson, srv: ticketpotSrv };')(...noms.map((k) => deps[k]));
}
const tours = async (m, h, t0, minutes) => { for (const k of minutes) { h.t = t0 + k * 60; await m.lire(); } };

{ /* Wednesday: 6 ticks, minutes 0..5 */
  const h = { t: T }, ch = { lus: {}, panne: new Set() }, m = monterSrv(h, ch);
  const daySem = P.dayDeJourId(S.jourDe(S.saisonDe(T * 1000).fin - S.JOUR_MS).id);
  await tours(m, h, T, [0, 1, 2, 3, 4]);
  t('Wednesday, 5 ticks in 4 min: the week\'s pot (' + daySem + ') read ONCE', ch.lus[daySem] === 1, ch.lus);
  t('Wednesday, 5 ticks: last week\'s pot (closed Sunday) read once by the claimable read, once by the past-days loop', ch.lus[DIM] === 2, ch.lus);
  t('yesterday (the Close button) is still read at every tick', ch.lus[AUJ - 1] === 5, ch.lus);
  await tours(m, h, T, [6]);
  t('after 5 min the week\'s pot is read again', ch.lus[daySem] === 2, ch.lus);
  const js = m.json();
  t('the served state still has the week and the claimable week', js && js.semaine && js.semaine.day === daySem && js.semaineReclamable && js.semaineReclamable.day === DIM && js.semaineReclamable.owner === OWN,
    js && { s: js.semaine, r: js.semaineReclamable });
}
{ /* the week's own day (Sunday): read at every tick, it can be funded today */
  const T2 = (DIM + 7) * 86400 + 12 * 3600, h = { t: T2 }, ch = { lus: {}, panne: new Set() }, m = monterSrv(h, ch);
  await tours(m, h, T2, [0, 1, 2]);
  t('on the week\'s own day its pot is read at EVERY tick (3 in 3)', ch.lus[DIM + 7] === 3, ch.lus);
}
{ /* a failed read is retried at the next tick, never kept */
  const h = { t: T }, ch = { lus: {}, panne: new Set() }, m = monterSrv(h, ch);
  const daySem = P.dayDeJourId(S.jourDe(S.saisonDe(T * 1000).fin - S.JOUR_MS).id);
  ch.panne.add(daySem); await tours(m, h, T, [0]); ch.panne.delete(daySem); await tours(m, h, T, [1]);
  t('a failed week read is retried the next minute', ch.lus[daySem] === 2 && m.srv.erreurSemaine === null && m.srv.semaine && m.srv.semaine.day === daySem, { lus: ch.lus, e: m.srv.erreurSemaine });
}
console.log(ok + '/' + (ok + ko) + (ko ? ' -- RED' : ' -- green')); process.exit(ko ? 1 : 0);
