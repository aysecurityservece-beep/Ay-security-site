// 1) Meta Pixel for Facebook/Instagram ads. 2) Google Analytics (GA4). 3) Our own anonymous visit counter (no cookies, no IP address), shown in /admin/ → כניסות לאתר.
// Public pages only: never loaded in /admin/, /tech/, /portal/, /pay/ or /doc/. All respect the browser's Global Privacy Control and Do Not Track.
(() => {
  try {
    const onFetch = (note) => {
      const f = window.fetch;
      window.fetch = function (u, o) {
        const r = f.apply(this, arguments), s = String((u && u.url) || u);
        if (o && o.method === "POST") r.then((x) => { if (x.ok) { if (/\/api\/leads$/.test(s)) note("lead"); else if (/\/api\/checkout$/.test(s)) note("order"); else if (/\/api\/assist$/.test(s)) note("chat"); } }).catch(() => {});
        return r;
      };
    };
    if (self !== top) { onFetch((a) => { try { top.AYVisit && top.AYVisit(a); } catch (e) {} }); return; } // planner inside the home page
    if (/^\/t\//.test(location.pathname) || navigator.globalPrivacyControl || navigator.doNotTrack === "1") return;
    /* ---------- Meta Pixel ---------- */
    const PIXEL = "1487917946822398";
    if (!window.fbq) {
      const n = (window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); });
      window._fbq = n; n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
      const s = document.createElement("script"); s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js"; const go = () => setTimeout(() => document.head.appendChild(s), 1500); // after the page is up; events wait in the queue
      document.readyState === "complete" ? go() : addEventListener("load", go);
    }
    fbq("set", "autoConfig", false, PIXEL); // send only the events below, not every button and form field
    fbq("init", PIXEL); fbq("track", "PageView");
    const FB = { lead: "Lead", order: "InitiateCheckout", call: "Contact", whatsapp: "Contact" }, told = {};
    /* ---------- Google Analytics: loaded after the page, not on the owner's own phone ---------- */
    const GA = "G-G62CGYF0F9", GE = { lead: "generate_lead", order: "begin_checkout", call: "click_to_call", whatsapp: "click_whatsapp", chat: "chat_message", save: "save_contact" }, gtold = {};
    let ga = () => {};
    if (!localStorage.getItem("ay-own")) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { dataLayer.push(arguments); };
      gtag("js", new Date());
      gtag("config", GA, { allow_google_signals: false, allow_ad_personalization_signals: false });
      ga = (a) => { if (GE[a] && !gtold[a]) { gtold[a] = 1; gtag("event", GE[a], { transport_type: "beacon" }); } };
      const load = () => { const g = document.createElement("script"); g.async = true; g.src = "https://www.googletagmanager.com/gtag/js?id=" + GA; document.head.appendChild(g); };
      document.readyState === "complete" ? load() : addEventListener("load", load);
    }
    let count = () => {};
    const note = (a) => { if (FB[a] && !told[a]) { told[a] = 1; fbq("track", FB[a]); } ga(a); count(a); };
    window.AYVisit = note; onFetch(note);
    addEventListener("click", (e) => { const a = e.target.closest && e.target.closest("a[href]"); if (!a) return; if (/^tel:/.test(a.href)) note("call"); else if (/wa\.me|whatsapp/.test(a.href)) note("whatsapp"); else if (/\.vcf$/.test(a.href)) ga("save"); }, true);

    /* ---------- our counter: not for robots or the owner's own phone ---------- */
    if (navigator.webdriver || localStorage.getItem("ay-own")) return;
    const KEY = "ay-visit";
    let v = null; try { v = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
    if (!v || !v.id) {
      const q = new URLSearchParams(location.search);
      let ref = ""; try { ref = document.referrer ? new URL(document.referrer).hostname : ""; } catch (e) {}
      if (ref === location.hostname) ref = "";
      v = { id: Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, "0")).join(""), t: Date.now(), s: 0, pages: [], acts: [], src: q.get("utm_source") || (q.has("fbclid") ? "facebook" : q.has("gclid") ? "google-ads" : ref) };
    }
    let since = document.visibilityState === "visible" ? Date.now() : 0, sent = "";
    const page = () => { const p = location.pathname.replace(/index\.html$/, ""), h = location.hash.replace(/^#\/?/, "").split(/[/?=&]/)[0]; return p + (h ? "#" + h : ""); };
    const tick = () => { if (since) { v.s += (Date.now() - since) / 1000; since = Date.now(); } try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} };
    const send = () => { tick(); const b = JSON.stringify({ ...v, s: Math.round(v.s), lang: document.documentElement.lang, w: innerWidth }); if (b === sent) return; sent = b; navigator.sendBeacon ? navigator.sendBeacon("/api/visit", b) : fetch("/api/visit", { method: "POST", body: b, keepalive: true }); };
    const see = () => { const p = page(); if (v.pages[v.pages.length - 1] !== p && v.pages.length < 30) v.pages.push(p); tick(); };
    count = (a) => { if (!v.acts.includes(a)) { v.acts.push(a); send(); } };
    see(); setTimeout(send, 3000);
    addEventListener("hashchange", see);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { send(); since = 0; } else since = Date.now(); });
    addEventListener("pagehide", send);
  } catch (e) {}
})();
