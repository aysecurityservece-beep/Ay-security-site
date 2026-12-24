/* AY Security assistant chat – one widget for the website, the client area and the technician app.
   Page sets window.AY_ASSIST = { tokenKey, lang: () => "en"|"he"|"yi", job: () => id, bottom: px, title } before loading. */
(function () {
  const TEN = (location.pathname.match(/^\/t\/([a-z0-9-]+)\//) || [])[1] || "";
  const C = Object.assign({ tokenKey: "", lang: () => "en", job: () => "", bottom: 16, side: "start" }, window.AY_ASSIST || {});
  const T = {
    en: { btn: "Automatic help 24/7", title: "AY Security", sub: "Automatic assistant · our team calls back in office hours", ph: "Type your message…", send: "Send", hi: "Hi! I'm AY Security's automatic assistant. Is something not working (cameras, intercom, alarm, internet), or are you looking for a new system?", err: "I can't answer right this second, but our team can. Send us a WhatsApp or leave your number in the form and we will call you.", opened: "✓ Sent to the AY Security team", q: ["Cameras not working", "Intercom / door problem", "I want a quote"] },
    he: { btn: "עזרה אוטומטית 24/7", title: "AY Security", sub: "מענה אוטומטי · הצוות חוזר בשעות המשרד", ph: "כתבו הודעה…", send: "שליחה", hi: "שלום! אני העוזר האוטומטי של AY Security. משהו לא עובד (מצלמות, אינטרקום, אזעקה, אינטרנט), או שאתם מחפשים מערכת חדשה?", err: "אני לא מצליח לענות ברגע זה, אבל הצוות שלנו כן. שלחו לנו וואטסאפ או השאירו מספר בטופס ונחזור אליכם.", opened: "✓ הועבר לצוות AY Security", q: ["המצלמות לא עובדות", "בעיה באינטרקום / בדלת", "אני רוצה הצעת מחיר"] },
    yi: { btn: "אויטאמאטישע הילף 24/7", title: "AY Security", sub: "אויטאמאטישער ענטפער · מיר רופן צוריק אין אפיס שעות", ph: "שרייבט אייער מעסעדזש…", send: "שיקן", hi: "שלום! איך בין דער אויטאמאטישער AY Security אסיסטענט. ארבעט עפעס נישט (קאמערעס, אינטערקאם, אלארם, אינטערנעט), אדער זוכט איר א נייע סיסטעם?", err: "איך קען נישט ענטפערן די מינוט, אבער אונזער טיעם קען. שיקט אונז א וואטסאפ אדער לאזט איבער אייער נומער אין דער פארעם און מיר וועלן אייך רופן.", opened: "✓ איבערגעגעבן צום AY Security טיעם", q: ["די קאמערעס ארבעטן נישט", "פראבלעם מיט'ן אינטערקאם / טיר", "איך וויל א פרייז"] },
  };
  if (C.tech) Object.assign(T.he, { btn: "🛠️ עזרה טכנית", sub: "תמיכה טכנית לטכנאים", hi: "שלום! אני התמיכה הטכנית של AY Security. על מה אתה עובד? דגם, מה קורה, ומה כבר בדקת.", q: ["מקליט לא רואה מצלמות", "הגדרת צפייה מרחוק", "אינטרקום Akuvox לא מתחבר"] });
  const st = document.createElement("style");
  st.textContent = `.ayc-b{position:fixed;z-index:40;inset-inline-start:max(16px,env(safe-area-inset-left,0px));bottom:calc(${C.bottom}px + env(safe-area-inset-bottom,0px));display:flex;align-items:center;gap:8px;font:700 15px/1 system-ui,-apple-system,"Heebo",sans-serif;color:#071430;background:linear-gradient(100deg,#b38a42,#e9d08f 50%,#c39a50);border:0;border-radius:999px;padding:12px 16px;box-shadow:0 10px 30px rgba(0,0,0,.45);cursor:pointer}
.ayc-b i{width:9px;height:9px;border-radius:50%;background:#16a34a;box-shadow:0 0 0 3px rgba(22,163,74,.25)}
.ayc-p{position:fixed;z-index:41;inset:auto max(12px,env(safe-area-inset-right,0px)) calc(12px + env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));max-width:420px;margin-inline-start:auto;height:min(620px,calc(100dvh - 24px));display:flex;flex-direction:column;background:#0b1a38;color:#e9eefb;border:1px solid rgba(212,176,106,.45);border-radius:18px;box-shadow:0 24px 70px rgba(0,0,0,.6);overflow:hidden;font:15px/1.5 system-ui,-apple-system,"Heebo",sans-serif}
.ayc-p[hidden],.ayc-b[hidden]{display:none}.ayc-h{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#061330;border-bottom:1px solid rgba(212,176,106,.3)}
.ayc-h img{width:36px;height:36px;border-radius:8px}.ayc-h b{display:block;font-size:16px}.ayc-h small{color:#9fb0d4;font-size:12px}.ayc-x{margin-inline-start:auto;background:none;border:0;color:#9fb0d4;font-size:24px;cursor:pointer;padding:4px 8px}
.ayc-m{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:8px}.ayc-m div{max-width:85%;padding:9px 12px;border-radius:14px;white-space:pre-wrap;overflow-wrap:anywhere}
.ayc-m .a{background:#14306e;align-self:flex-start;border-start-start-radius:4px}.ayc-m .u{background:#c9a24a;color:#071430;align-self:flex-end;border-start-end-radius:4px}.ayc-m .s{align-self:center;background:none;color:#2fc27a;font-size:13px;font-weight:700}
.ayc-m .t{background:#14306e;align-self:flex-start;color:#9fb0d4}.ayc-q{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 8px}.ayc-q button{font:inherit;font-size:13px;color:#e0c27e;background:none;border:1px solid rgba(212,176,106,.5);border-radius:999px;padding:6px 10px;cursor:pointer}
.ayc-w{display:flex;flex-wrap:wrap;gap:8px;margin:0}.ayc-w a{background:#117a3c;color:#fff;font-weight:700;text-decoration:none;border-radius:999px;padding:9px 16px}.ayc-w a+a{background:#e0c27e;color:#071430}.ayc-f{display:flex;gap:8px;padding:10px;border-top:1px solid rgba(140,170,230,.22)}.ayc-f textarea{flex:1;resize:none;font:inherit;color:#e9eefb;background:rgba(255,255,255,.06);border:1px solid rgba(140,170,230,.3);border-radius:12px;padding:9px 11px;height:44px;max-height:120px}
.ayc-f button{font:inherit;font-weight:700;color:#071430;background:#e0c27e;border:0;border-radius:12px;padding:0 16px;cursor:pointer}.ayc-f button:disabled{opacity:.5}`;
  document.head.appendChild(st);
  const L = () => T[C.lang()] || T.en;
  const key = "ayc-chat-" + (C.tech ? "t" : C.tokenKey || "s");
  let chat = ""; try { chat = sessionStorage.getItem(key) || ""; } catch (e) {}
  const b = document.createElement("button"); b.className = "ayc-b"; b.type = "button";
  const p = document.createElement("div"); p.className = "ayc-p"; p.hidden = true; p.setAttribute("role", "dialog");
  const live = document.createElement("div"); live.setAttribute("aria-live", "polite"); live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
  document.body.append(b, p, live);
  let opener = null;
  const close = () => { p.hidden = true; b.hidden = false; const o = opener && opener.isConnected && opener.offsetParent ? opener : b; o.focus(); };
  p.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let log = []; try { log = JSON.parse(sessionStorage.getItem(key + "-log") || "[]"); } catch (e) {}
  const save = () => { try { sessionStorage.setItem(key, chat); sessionStorage.setItem(key + "-log", JSON.stringify(log.slice(-60))); } catch (e) {} };
  let BN = "AY Security";
  if (TEN) fetch("/api/brand", { headers: { "x-tenant": TEN } }).then((r) => r.json()).then((b) => { if (b && b.name) { BN = b.name; draw(); } }).catch(() => {});
  function draw() {
    const l0 = L(), rtl = C.lang() !== "en";
    const l = TEN ? Object.fromEntries(Object.entries(l0).map(([k, v]) => [k, Array.isArray(v) ? v : String(v).replaceAll("AY Security", BN).replaceAll("929-392-8260", "")])) : l0;
    b.innerHTML = `<i></i>💬 ${esc(l.btn)}`;
    p.dir = rtl ? "rtl" : "ltr"; p.setAttribute("aria-label", l.btn);
    p.innerHTML = `<div class="ayc-h"><img src="${TEN ? (window.UI && UI.BRAND && UI.BRAND.logo) || "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='12' fill='%230f2552'/%3E%3C/svg%3E" : "/logo.jpg"}" alt=""><div><b>${esc(l.title)}</b><small>${esc(l.sub)}</small></div><button class="ayc-x" type="button" aria-label="${{ en: "Close", he: "סגירה", yi: "פארמאכן" }[C.lang()] || "Close"}">×</button></div>
      <div class="ayc-m">${[{ r: "a", t: l.hi }, ...log].map((m) => `<div class="${m.r}" dir="auto">${esc(m.t)}</div>${m.w ? `<p class="ayc-w"><a href="https://wa.me/13477824972" target="_blank" rel="noopener">WhatsApp</a>${C.tokenKey ? "" : `<a href="/#contact">${{ en: "Leave my number", he: "להשאיר מספר", yi: "לאז איבער א נומער" }[C.lang()] || "Leave my number"}</a>`}</p>` : ""}`).join("")}</div>
      ${log.length ? "" : `<div class="ayc-q">${l.q.map((q) => `<button type="button">${esc(q)}</button>`).join("")}</div>`}
      <form class="ayc-f"><textarea rows="1" placeholder="${esc(l.ph)}" aria-label="${esc(l.ph)}"></textarea><button type="submit">${esc(l.send)}</button></form>`;
    const m = p.querySelector(".ayc-m"); m.scrollTop = m.scrollHeight;
    p.querySelector(".ayc-x").onclick = close;
    p.querySelectorAll('.ayc-w a[href="/#contact"]').forEach((a) => a.addEventListener("click", () => { p.hidden = true; b.hidden = false; }));
    p.querySelectorAll(".ayc-q button").forEach((q) => (q.onclick = () => send(q.textContent)));
    const ta = p.querySelector("textarea");
    ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(ta.value); } };
    p.querySelector("form").onsubmit = (e) => { e.preventDefault(); send(ta.value); };
  }
  let busy = false;
  async function send(text) {
    text = String(text || "").trim(); if (!text || busy) return; busy = true;
    log.push({ r: "u", t: text }); draw();
    const m = p.querySelector(".ayc-m"); m.insertAdjacentHTML("beforeend", '<div class="t">…</div>'); m.scrollTop = m.scrollHeight;
    p.querySelector(".ayc-f button").disabled = true;
    try {
      let tok = ""; try { tok = C.tokenKey ? localStorage.getItem(C.tokenKey + (TEN ? ":" + TEN : "")) || "" : ""; } catch (e) {}
      const r = await fetch("/api/assist", { method: "POST", headers: { "content-type": "application/json", ...(TEN ? { "x-tenant": TEN } : {}), ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: JSON.stringify({ chat, text, lang: C.lang(), job: C.job() }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "");
      chat = j.chat; log.push({ r: "a", t: j.reply }); live.textContent = j.reply; if (j.opened) log.push({ r: "s", t: L().opened });
    } catch (e) { log.push({ r: "a", t: L().err, w: !TEN }); live.textContent = L().err; }
    busy = false; save(); draw(); setTimeout(() => { const ta = p.querySelector("textarea"); ta && ta.focus(); }, 50);
  }
  b.onclick = () => { if (p.hidden) opener = document.activeElement; p.hidden = false; b.hidden = true; draw(); setTimeout(() => p.querySelector("textarea").focus(), 50); };
  draw();
  window.AYAssist = { open: (q) => { b.click(); if (q) send(q); }, redraw: draw };
})();
