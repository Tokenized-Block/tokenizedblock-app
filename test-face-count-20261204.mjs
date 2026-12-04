// test-face-count-20261204.mjs (from the film's count-faces.mjs) — how many DIFFERENT drawings can the app's own face generator (logo.js, logoSvg) emit?
// Read-only on the app. Nothing is assumed: every factor is obtained by calling logoSvg and counting distinct SVG texts.
// Two drawings are "the same" when logoSvg returns the same SVG text; hue 360 is merged into hue 0 (same colour, different text).
// The block's letter (taken from its name, used by the 'lettre' face) is held fixed: it is not a dial of the face generator.
const { logoSvg } = await import('./logo.js');
const F = await import('./face.js');

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const distinct = (list) => new Set(list).size;
const groups = (names, fn) => { const m = new Map(); for (const n of names) { const k = fn(n); if (!m.has(k)) m.set(k, []); m.get(k).push(n); } return [...m.values()]; };
const tpl = (s) => s.replace(/hsl\(\d+ \d+%/g, 'hsl(H S%');

function count(label, S) {
  // S = { orbites, facettes, matieres, ornements, division:[a,b], eclats:[a,b], ecart:[a,b], sat:[a,b] | null }
  const sats = S.sat ? range(S.sat[0], S.sat[1]) : [undefined];
  const base = { teinte: 200, accent: 40, division: 3, eclats: 3, ecart: 2, orbite: S.orbites[0], facette: 'anneau', matiere: 'plein', ornement: 'points', lettre: 'N', photoOu: 'aucune', photo: null };
  const svg = (o) => { const p = { ...base, ...o }; if (p.saturation === undefined) { if (S.sat) p.saturation = 100; else delete p.saturation; } return logoSvg(p); };
  const out = { label };

  // 1. division (the grid): independent of everything else, carries no colour
  out.division = distinct(range(...S.division).map((v) => svg({ division: v })));

  // 2. the face glyph: names that draw the same thing are ONE class
  const gF = groups(S.facettes, (n) => svg({ facette: n }));
  const vide = gF.find((g) => g.includes('vide')) || []; const lettre = gF.find((g) => g.includes('lettre')) || [];
  out.facetteNames = S.facettes.length; out.facetteClasses = gF.length; out.facetteMerged = gF.filter((g) => g.length > 1);
  const drawnF = gF.filter((g) => g !== vide).map((g) => g[0]);

  // 3. the material
  const gM = groups(S.matieres, (n) => svg({ matiere: n }));
  out.matiereNames = S.matieres.length; out.matiereClasses = gM.length; out.matiereMerged = gM.filter((g) => g.length > 1);

  // 4. the corner ornament
  const gO = groups(S.ornements, (n) => svg({ ornement: n }));
  const aucun = gO.find((g) => g.includes('aucun')) || [];
  out.ornementNames = S.ornements.length; out.ornementClasses = gO.length; out.ornementMerged = gO.filter((g) => g.length > 1);
  const drawnO = gO.filter((g) => g !== aucun).map((g) => g[0]);

  // 5. shards x orbit x spread: counted TOGETHER (with 0 shards the orbit and the spread draw nothing; some settings coincide)
  const geo = []; for (const e of range(...S.eclats)) for (const o of S.orbites) for (const k of range(...S.ecart)) geo.push({ e, o, k, s: svg({ eclats: e, orbite: o, ecart: k }) });
  const gG = groups(geo, (g) => g.s);
  out.geometrySettings = geo.length; out.geometryClasses = gG.length;
  const zero = gG.find((g) => g.some((x) => x.e === 0)); out.geometryZeroShardSettings = zero ? zero.length : 0;
  const G = gG.length - (zero ? 1 : 0);
  out.orbitNames = S.orbites.length; out.orbitClasses = groups(S.orbites, (o) => svg({ eclats: 5, orbite: o })).length;
  out.orbitMerged = groups(S.orbites, (o) => svg({ eclats: 5, orbite: o })).filter((g) => g.length > 1);

  // 6. colour: for each (material, glyph drawn or not, ornament drawn or not, shards or not) how many distinct (hue, accent, saturation) drawings
  const hues = range(0, 359);
  const colour = (ctx) => {
    const nh = distinct(hues.map((h) => svg({ ...ctx, teinte: h })));
    const na = distinct(hues.map((h) => svg({ ...ctx, accent: h })));
    const ns = distinct(sats.map((s) => svg({ ...ctx, saturation: s })));
    if (![1, 360].includes(nh) || ![1, 360].includes(na)) throw new Error('hue count is neither 1 nor 360: ' + JSON.stringify(ctx) + ' ' + nh + ' ' + na);
    // the three must multiply: check on a grid (4 hues x 4 accents x every saturation)
    const hs = [0, 7, 123, 359], as = [0, 9, 77, 358], grid = []; for (const h of hs) for (const a of as) for (const s of sats) grid.push(svg({ ...ctx, teinte: h, accent: a, saturation: s }));
    const want = (nh > 1 ? 4 : 1) * (na > 1 ? 4 : 1) * ns; if (distinct(grid) !== want) throw new Error('colour factors do not multiply: ' + JSON.stringify(ctx) + ' got ' + distinct(grid) + ' want ' + want);
    return { nh, na, ns };
  };
  // every drawn glyph / ornament must behave like its representative (same colour slots) — checked, not assumed
  const sig = (c) => c.nh + '/' + c.na + '/' + c.ns;
  const sF = distinct(drawnF.map((f) => sig(colour({ matiere: 'plein', facette: f, ornement: 'aucun', eclats: 0 }))));
  const sO = distinct(drawnO.map((o) => sig(colour({ matiere: 'plein', facette: 'vide', ornement: o, eclats: 0 }))));
  const sG = distinct([[1, 0, 0], [12, S.orbites.length - 1, S.ecart[1]], [5, 3, 1]].map(([e, o, k]) => sig(colour({ matiere: 'plein', facette: 'vide', ornement: 'aucun', eclats: Math.min(e, S.eclats[1]), orbite: S.orbites[o], ecart: Math.min(k, S.ecart[1]) }))));
  if (sF !== 1 || sO !== 1 || sG !== 1) throw new Error('glyphs/ornaments/shards do not share one colour behaviour: ' + sF + ' ' + sO + ' ' + sG);

  let total = 0n; const rows = []; const templates = [];
  for (const m of gM.map((g) => g[0])) for (const f of [0, 1]) for (const o of [0, 1]) for (const e of [0, 1]) {
    if ((f && !drawnF.length) || (o && !drawnO.length) || (e && !G)) continue;
    if ((!f && !vide.length) || (!o && !aucun.length) || (!e && !zero)) continue;
    const ctx = { matiere: m, facette: f ? drawnF[0] : 'vide', ornement: o ? drawnO[0] : 'aucun', eclats: e ? 3 : 0 };
    const c = colour(ctx); templates.push(tpl(svg(ctx)));
    const mult = BigInt(f ? drawnF.length : 1) * BigInt(o ? drawnO.length : 1) * BigInt(e ? G : 1);
    const n = mult * BigInt(c.nh) * BigInt(c.na) * BigInt(c.ns);
    total += n; rows.push({ m, glyph: f, ornament: o, shards: e, settings: String(mult), hues: c.nh, accents: c.na, sats: c.ns, drawings: String(n) });
  }
  if (distinct(templates) !== templates.length) throw new Error('two classes share a template: a cross-class collision is possible');
  total *= BigInt(out.division);
  out.glyphsDrawn = drawnF.length; out.ornamentsDrawn = drawnO.length; out.shardGeometries = G; out.rows = rows; out.total = String(total);
  return out;
}

const create = count('Create', {
  orbites: F.ORBITES_CREATE, facettes: F.FACETTES_CREATE, matieres: F.MATIERES_CREATE, ornements: F.ORNEMENTS_CREATE,
  division: F.BORNES.division, eclats: F.BORNES.eclats, ecart: F.BORNES.ecart, sat: F.OPTIONNELS.saturation });
let ko = 0; const t = (m, c, d) => { console.log((c ? '  ok  ' : 'KO  ') + m + (c || !d ? '' : ' -- ' + d)); if (!c) ko++; };
t('the published count (face.js FACES_CREATE_DESSINS) equals the distinct drawings logoSvg returns over every Create dial', create.total === String(F.FACES_CREATE_DESSINS) && F.combinaisonsCreate() === F.FACES_CREATE_DESSINS, 'counted ' + create.total + ' vs published ' + F.FACES_CREATE_DESSINS);
/* game843: the count passed 2^53 once the 18 names were drawn, so it is a BigInt: exact, not rounded by a float */
t('the published count is stored exactly (a BigInt, since it is above 2^53)', typeof F.FACES_CREATE_DESSINS === 'bigint' && BigInt(create.total) === F.FACES_CREATE_DESSINS);
t('every orbit, material and ornament name draws its own thing (none merged: the 18 are drawn since game843)', create.orbitClasses === create.orbitNames && create.matiereClasses === create.matiereNames && create.ornementClasses === create.ornementNames,
  JSON.stringify({ o: [create.orbitNames, create.orbitClasses], m: [create.matiereNames, create.matiereClasses], n: [create.ornementNames, create.ornementClasses] }));
console.log(ko ? 'RED' : '3/3 — green'); process.exit(ko ? 1 : 0);
