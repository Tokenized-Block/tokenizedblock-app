// test-family-since-20261208.mjs -- family.html's "latest decision" says WHEN it was, and that none came since when it is old.
// On 8 Dec the panel showed a 5 Dec decision with no date, read as current. Bound: the pure line only; the page render is checked live.
const stub = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : stub()), apply: () => stub(), construct: () => stub() });
globalThis.document = stub(); globalThis.window = stub(); globalThis.matchMedia = () => ({ matches: false }); globalThis.addEventListener = () => {};
globalThis.fetch = () => new Promise(() => {}); globalThis.localStorage = { getItem: () => null, setItem: () => {} }; globalThis.location = { search: '' };
const { sinceLine } = await import('./family.js');
let ok = 0, ko = 0; const t = (m, c, d) => { if (c) ok++; else { ko++; console.log('KO ' + m + ' ' + String(d ?? '')); } };
const now = Date.parse('2026-12-08T12:00:00Z');
const old = sinceLine('2026-12-05T17:09:59.000Z', now), fresh = sinceLine('2026-12-08T09:00:00.000Z', now);
t('an old decision says none since', /none logged since$/.test(old), old);
t('an old decision carries its date', /Dec/.test(old) && /5/.test(old), old);
t('a fresh one does not say none since', !/none/.test(fresh), fresh);
t('a broken date gives nothing', sinceLine('nope', now) === '' && sinceLine(undefined, now) === '');
console.log(`family-since: ${ok}/${ok + ko}`); process.exit(ko ? 1 : 0);
