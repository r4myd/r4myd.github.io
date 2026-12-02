// Visit count for my admin page: which page this is, how long it stays on screen and which site sent you.
// No cookies and nothing saved in your browser; the details are on /privacy.html.
(() => {
  if (!/(^|\.)r4myd\.com$/.test(location.hostname) || !window.crypto?.randomUUID) return;
  const API = 'https://api.r4myd.com/visit';
  const pv = crypto.randomUUID();

  const send = data => {
    const body = JSON.stringify({ pv, ...data });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(API, body)) return;
    } catch {}
    fetch(API, { method: 'POST', body, keepalive: true, credentials: 'omit' }).catch(() => {});
  };

  // time counts only while the page is visible; it is sent when the page is hidden or closed
  let shownAt = 0;
  let shownMs = 0;
  let sentSecs = -1;
  const resume = () => { if (!shownAt && document.visibilityState === 'visible') shownAt = Date.now(); };
  const pause = () => {
    if (shownAt) shownMs += Date.now() - shownAt;
    shownAt = 0;
    const secs = Math.round(shownMs / 1000);
    if (secs > sentSecs) {
      sentSecs = secs;
      send({ event: 'time', secs });
    }
  };

  const start = () => {
    let ref = '';
    try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch {}
    send({ event: 'view', page: location.pathname, ref });
    resume();
    document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? pause() : resume()));
    addEventListener('pagehide', pause);
    addEventListener('pageshow', e => { if (e.persisted) resume(); }); // back to this page from the browser's cache
  };

  // a page the browser loads ahead of time counts only once it is actually opened
  if (document.prerendering) document.addEventListener('prerenderingchange', start, { once: true });
  else start();
})();
