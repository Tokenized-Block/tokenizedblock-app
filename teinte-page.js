/* teinte-page.js -- the colours chosen in the app (localStorage tb.teinte, the same key as app.html, default 'd' = the app's default),
 *   set before the first paint. External and classic (not a module) on purpose: pages that hold a wallet key (fly-brain.html) have a
 *   strict CSP with no inline script, and a module would run after the first paint. Same logic as the inline line of claim.html. */
(() => { let c = 'd'; try { c = localStorage.getItem('tb.teinte') || 'd'; } catch (_) { /* private mode: the default colours */ } if (/^[bcd]$/.test(c)) document.documentElement.setAttribute('data-teinte', c); })();
