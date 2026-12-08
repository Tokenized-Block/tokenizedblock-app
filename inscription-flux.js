// inscription-flux.js -- the inscription a user signs before the birth of the block that carries it. Nothing is signed here: `envoyer`
// hands ONE call to the user's own wallet and returns { etat, hash }; `recu` reads a receipt; `appeler` is an eth_call.
// 2026-12-08. Order: (1) idOf(compte, hash) first: a file this wallet already inscribed is never paid twice; (2) each call alone, with a
// gas margin (the birth beside it would pass 90 % of the per-tx cap: kept in their own txs); (3) chunk addresses from the user's own
// receipts; (4) the link handed to the birth ONLY once read on chain: idOf(compte, hash) = id and inscription(id) carries hash and size.
import { sequence, chunksDesRecus, TOPIC_CHUNK } from './inscription-appels.js';
import { SEL_FI } from './inscription-lecture.js';
import { topic } from './keccak.js';

const word = (h) => String(h).toLowerCase().replace(/^0x/, '').padStart(64, '0');
export const MARGE_GAZ_BPS = 2000;   // +20 %: 2 full chunks measured at 10.8 M -> 13.0 M, under the 16.78 M cap

/** what the chain says about (compte, hash): { id, ok } where ok = the inscription carries this hash and size */
export async function lienSurChaine({ fi, compte, hash, taille, appeler }) {
  const id = BigInt((await appeler({ to: fi, data: SEL_FI.idOf + word(compte) + word(hash) })) || '0x0');
  if (id === 0n) return { id: 0n, ok: false };
  const r = String(await appeler({ to: fi, data: SEL_FI.inscription + word('0x' + id.toString(16)) }) || '');
  const w = (k) => r.slice(2 + 64 * k, 2 + 64 * (k + 1));   // flat returns: 0 inscriber, 1 inscribedAt, 2 size, 3 fileHash
  const ok = ('0x' + w(0).slice(24)) === String(compte).toLowerCase() && BigInt('0x' + (w(2) || '0')) === BigInt(taille) && ('0x' + w(3)) === String(hash).toLowerCase();
  return { id, ok };
}

/** inscribe `octets` from `compte`; dit(text) reports each step. -> { ok, hash, id, deja } or { ok: false, pourquoi, hashes } */
export async function inscrireFichier({ octets, type, rights, compte, fi, envoyer, recu, appeler, dit = () => {} }) {
  const s = sequence({ octets, type, rights });
  if (!s.calls.length) return { ok: false, pourquoi: 'This file is over the 1 MB limit of the contract.' };
  const avant = await lienSurChaine({ fi, compte, hash: s.hash, taille: octets.length, appeler });
  if (avant.ok) return { ok: true, hash: s.hash, id: avant.id, deja: true };
  const recus = [], hashes = [], TC = topic(TOPIC_CHUNK);
  for (const [i, c] of s.calls.entries()) {
    let data = c.data;
    if (c.needs === 'chunks') {
      const chunks = chunksDesRecus(recus, fi, compte, TC);
      if (!chunks || chunks.length !== Math.ceil(octets.length / 24575)) return { ok: false, pourquoi: 'The written pieces could not all be read back from your receipts. Nothing more was sent.', hashes };
      data = c.build(chunks);
    }
    dit('Step ' + (i + 1) + ' of ' + s.calls.length + ': ' + (c.kind === 'inscribe' ? 'bind the pieces into one file' : 'write the file on Base') + '. Check it in your wallet.');
    let r = null, rc = null;
    try { r = await envoyer({ to: fi, data, value: '0x0', margeGazBps: MARGE_GAZ_BPS }); }
    catch (e) { return { ok: false, pourquoi: 'Step ' + (i + 1) + ' was refused before sending: ' + String((e && e.message) || e).slice(0, 200), hashes }; }
    if (!r || r.etat !== 'CONFIRME' || !r.hash) return { ok: false, pourquoi: (r && r.pourquoi) || 'The wallet did not confirm. Nothing more was sent.', hashes };
    hashes.push(r.hash);
    try { rc = await recu(r.hash); } catch (_) { rc = null; }
    if (!rc || rc.status !== '0x1') return { ok: false, pourquoi: 'Step ' + (i + 1) + ' did not go through on Base.', hashes };
    recus.push(rc);
  }
  const apres = await lienSurChaine({ fi, compte, hash: s.hash, taille: octets.length, appeler });
  if (!apres.ok) return { ok: false, pourquoi: 'The file was sent but could not be read back as yours yet. Try again in a minute: it will not be paid twice.', hashes };
  return { ok: true, hash: s.hash, id: apres.id, deja: false, hashes };
}
