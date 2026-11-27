/* ux-motion.js -- the shared motion + polish layer (2026-11-27, UX batch 1). ONE stylesheet text, injected once by installMotion(), used by app.html
 *   and prediction.html. Rules this file keeps (test-ux-batch1-20261127.mjs checks them on the text itself):
 *   - NO colour literal: every colour is a theme variable (the glow reads --accent in the app, --acc on the prediction page) mixed with
 *     `transparent` through color-mix, so all four themes (data-teinte a / b / c / d) get their own glow and nothing new is painted;
 *   - the Map is untouched: no rule here matches #v-map or anything inside it (the tab fade is `.volet.on:not(#v-map)`);
 *   - plain CSS only (no library); every animation is switched off under prefers-reduced-motion, as a rule and as a JS check;
 *   - motion explains cause and effect and lasts 120 to 420 ms (skeleton shimmer 1.2 s, the confirming bar 1.4 s: both loops, both off when reduced). */
export const UX_CSS = `
:root{--uxGlow:var(--accent,var(--acc,currentColor));--uxGlowA:30%;--uxDur:240ms;--uxEase:cubic-bezier(.2,.7,.2,1)}
:root[data-teinte="d"]{--uxGlowA:22%}
@keyframes uxShimmer{from{background-position:200% 0}to{background-position:-200% 0}}
@keyframes uxRise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes uxCheck{to{stroke-dashoffset:0}}
@keyframes uxRing{0%,100%{box-shadow:0 0 0 2px color-mix(in srgb,var(--uxGlow) 55%,transparent),0 0 10px color-mix(in srgb,var(--uxGlow) calc(var(--uxGlowA) * .5),transparent)}50%{box-shadow:0 0 0 3px color-mix(in srgb,var(--uxGlow) 80%,transparent),0 0 22px color-mix(in srgb,var(--uxGlow) var(--uxGlowA),transparent)}}
@keyframes uxBar{from{transform:translateX(-100%)}to{transform:translateX(260%)}}
@keyframes uxShake{0%,100%{transform:none}25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
@keyframes uxFlash{from{box-shadow:0 0 0 2px color-mix(in srgb,var(--uxGlow) 70%,transparent),0 0 26px color-mix(in srgb,var(--uxGlow) var(--uxGlowA),transparent)}to{box-shadow:0 0 0 0 transparent,0 0 0 transparent}}
.ux-skel{display:inline-block;vertical-align:middle;min-width:6ch;height:1em;border-radius:6px;background:linear-gradient(90deg,color-mix(in srgb,var(--uxGlow) 7%,transparent) 25%,color-mix(in srgb,var(--uxGlow) 20%,transparent) 50%,color-mix(in srgb,var(--uxGlow) 7%,transparent) 75%);background-size:200% 100%;animation:uxShimmer 1.2s linear infinite}
.ux-skel.blk{display:block;width:100%;height:56px;border-radius:12px;margin:8px 0}
.ux-skel.line{display:block;width:100%;height:14px;margin:8px 0}
.ux-skel.short{width:55%}
.uxRise{animation:uxRise var(--uxDur) var(--uxEase) backwards}
.uxStagger>*{animation:uxRise var(--uxDur) var(--uxEase) backwards}
.uxStagger>*:nth-child(2){animation-delay:40ms}.uxStagger>*:nth-child(3){animation-delay:80ms}.uxStagger>*:nth-child(4){animation-delay:120ms}.uxStagger>*:nth-child(n+5){animation-delay:160ms}
/* a text that still says "Reading ... on chain" is drawn as a shimmering block the size of that text (the text stays for screen readers); never a made-up number */
[data-ux-busy]{color:transparent!important;-webkit-text-fill-color:transparent;background:linear-gradient(90deg,color-mix(in srgb,var(--uxGlow) 7%,transparent) 25%,color-mix(in srgb,var(--uxGlow) 20%,transparent) 50%,color-mix(in srgb,var(--uxGlow) 7%,transparent) 75%);background-size:200% 100%;border-radius:6px;width:fit-content;max-width:100%;user-select:none;animation:uxShimmer 1.2s linear infinite}
.uxFlash{animation:uxFlash 1.1s var(--uxEase) 1}
.uxPress:active:not(:disabled),.uxRail button:active:not(:disabled){transform:scale(.98)}
.uxRail button,.uxPress{transition:transform 120ms var(--uxEase),box-shadow var(--uxDur) var(--uxEase),opacity var(--uxDur) var(--uxEase)}
/* the Flow Rail: numbered steps, the current one lit by the theme accent, a finished one folded to one line */
.uxRail{margin:0 0 12px;padding:0;list-style:none;display:flex;flex-wrap:wrap;gap:8px}
.uxRail li{display:inline-flex;align-items:center;gap:8px;padding:6px 12px 6px 6px;border:1px solid color-mix(in srgb,var(--uxGlow) 22%,transparent);border-radius:999px;font-size:13px;opacity:.62;transition:opacity var(--uxDur) var(--uxEase),border-color var(--uxDur) var(--uxEase)}
.uxRail li b{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;border:1px solid currentColor;font-size:12px;font-variant-numeric:tabular-nums}
.uxRail li[data-s="cur"]{opacity:1;border-color:color-mix(in srgb,var(--uxGlow) 70%,transparent);animation:uxRing 1.8s ease-in-out infinite}
.uxRail li[data-s="done"]{opacity:.9}
.uxRail li[data-s="done"] b{background:color-mix(in srgb,var(--uxGlow) 30%,transparent);border-color:transparent}
.uxRail li[data-s="done"] svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:20;stroke-dashoffset:20;animation:uxCheck 320ms var(--uxEase) forwards}
.uxRail li[data-s="fail"]{opacity:1;border-style:dashed}
.uxStep{border:1px solid color-mix(in srgb,var(--uxGlow) 22%,transparent);border-radius:12px;padding:12px;margin:8px 0;transition:border-color var(--uxDur) var(--uxEase),box-shadow var(--uxDur) var(--uxEase)}
.uxStep[data-s="cur"]{border-color:color-mix(in srgb,var(--uxGlow) 65%,transparent);box-shadow:0 0 22px color-mix(in srgb,var(--uxGlow) var(--uxGlowA),transparent)}
.uxStep[data-s="todo"]{opacity:.55}
.uxStep[data-s="done"]>.uxBody{display:none}
.uxStep .uxSum{display:none;font-size:13px}
.uxStep[data-s="done"] .uxSum{display:block}
[data-rail]{position:relative;overflow:hidden}
[data-rail="sign"]{animation:uxRing 1.6s ease-in-out infinite}
[data-rail="blocked"]{animation:uxShake 320ms var(--uxEase) 1}
[data-rail="wait"]::after{content:"";position:absolute;left:0;bottom:0;height:3px;width:40%;background:color-mix(in srgb,var(--uxGlow) 85%,transparent);animation:uxBar 1.4s var(--uxEase) infinite}
.uxRailMsg{font-size:13px;min-height:1.5em;margin:6px 0 0}
.uxRailMsg a{text-decoration:underline}
.uxBurst{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483000}
@media (prefers-reduced-motion:reduce){
  .ux-skel,.uxRise,.uxStagger>*,[data-ux-busy],.uxFlash,.uxRail li,.uxRail li svg,.uxStep,[data-rail],[data-rail]::after{animation:none!important;transition:none!important}
  .volet.on:not(#v-map),.volet.on:not(#v-map) .carte{animation:none!important} /* the app's own tab entrance (voletEntre) and card stagger (carteEntre) follow the same switch */
  .uxRail li[data-s="done"] svg{stroke-dashoffset:0}
}
`;
export function installMotion(doc) {
  const d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || !d.head || (d.getElementById && d.getElementById('uxMotion'))) return false;
  const s = d.createElement('style'); s.id = 'uxMotion'; s.textContent = UX_CSS; d.head.appendChild(s);
  return true;
}
export function prefersReducedMotion(win) {
  const w = win || (typeof window !== 'undefined' ? window : null);
  try { return !!(w && w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (_) { return false; }
}
/** where the page should be scrolled so `el` sits in the top third of the screen (pure, for tests) */
export function topThirdY(rectTop, scrollY, innerHeight) { return Math.max(0, Math.round(rectTop + scrollY - innerHeight / 3)); }
export function scrollStepIntoView(el, win) {
  const w = win || window;
  if (!el || !w || typeof w.scrollTo !== 'function') return;
  const y = topThirdY(el.getBoundingClientRect().top, w.scrollY || 0, w.innerHeight || 0);
  w.scrollTo({ top: y, behavior: prefersReducedMotion(w) ? 'auto' : 'smooth' });
}
/** fill `el` with `n` skeleton lines (or one inline block when n is 0): a placeholder the size of the text, never a made-up number */
/** the birth celebration (batch 2, Phil's plan: "cube settle plus a short canvas burst, 800 ms, once, capped particle count"): shown ONLY after
 *  a confirmed receipt, on the line that says it is alive. Colours = the theme's own --accent / --accent2 read from the page (no literal);
 *  under prefers-reduced-motion there is no burst, only the line's one-time glow. Returns the particle count drawn (0 = none). Read-only: it
 *  never touches a transaction. */
export const BURST_MAX = 42, BURST_MS = 800;
export function celebrate(el, win) {
  const w = win || window;
  if (!el || !w || !w.document) return 0;
  el.classList.add('uxRise'); flashOnce(el); scrollStepIntoView(el, w);
  if (prefersReducedMotion(w) || typeof w.requestAnimationFrame !== 'function') return 0;
  const doc = w.document, c = doc.createElement('canvas');
  const ctx = c.getContext && c.getContext('2d'); if (!ctx) return 0;
  const W = w.innerWidth || 0, H = w.innerHeight || 0, dpr = Math.min(2, w.devicePixelRatio || 1);
  c.className = 'uxBurst'; c.setAttribute('aria-hidden', 'true'); c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
  const cs = w.getComputedStyle(doc.documentElement), col = [cs.getPropertyValue('--accent').trim(), cs.getPropertyValue('--accent2').trim()].filter(Boolean);
  if (!col.length) col.push(w.getComputedStyle(el).color);
  const r = el.getBoundingClientRect(), ox = r.left + Math.min(r.width, 320) / 2, oy = r.top + Math.min(r.height, 48) / 2;
  const P = Array.from({ length: BURST_MAX }, (_, i) => { const a = (i / BURST_MAX) * Math.PI * 2 + Math.random() * 0.4, v = 2.2 + Math.random() * 4.6;
    return { x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2.2, s: 3 + Math.random() * 4, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3, c: col[i % col.length] }; });
  doc.body.append(c);
  const t0 = w.performance ? w.performance.now() : Date.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / BURST_MS);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.globalAlpha = 1 - k * k;
    for (const p of P) { p.vy += 0.16; p.x += p.vx; p.y += p.vy; p.rot += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s); ctx.restore(); }
    if (k < 1) w.requestAnimationFrame(step); else c.remove();
  };
  w.requestAnimationFrame(step);
  return P.length;
}
export function skeleton(el, n = 0) {
  if (!el) return;
  el.setAttribute('aria-busy', 'true');
  el.replaceChildren();
  const k = n > 0 ? n : 1;
  for (let i = 0; i < k; i++) { const s = el.ownerDocument.createElement('span'); s.className = 'ux-skel' + (n > 0 ? ' line' + (i === k - 1 && k > 1 ? ' short' : '') : ''); s.setAttribute('aria-hidden', 'true'); el.appendChild(s); }
}
export function unskeleton(el) { if (el) el.removeAttribute('aria-busy'); }
export function flashOnce(el) { if (!el) return; el.classList.remove('uxFlash'); void el.offsetWidth; el.classList.add('uxFlash'); setTimeout(() => el.classList.remove('uxFlash'), 1200); }
/** a text that says "Reading ..." is still being read (true for those, false for any real value) */
export const BUSY_RE = /^Reading\b[\s\S]*(?:\u2026|\.\.\.)\s*$/;
/** mark each element while its text still says "Reading ..."; it follows the element's own text, so the real value replaces the shimmer by itself */
export function watchBusy(els) {
  for (const el of els || []) {
    if (!el) continue;
    const sync = () => { if (BUSY_RE.test(String(el.textContent || '').trim())) el.setAttribute('data-ux-busy', ''); else el.removeAttribute('data-ux-busy'); };
    sync();
    if (typeof MutationObserver === 'function') new MutationObserver(sync).observe(el, { childList: true, characterData: true, subtree: true });
  }
}
