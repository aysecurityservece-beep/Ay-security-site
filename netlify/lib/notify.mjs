// Email to the office for every new inquiry (website form, cart order, chat assistant).
// Uses Resend (free plan): API key + the office email, saved in the office under Settings.
import { tget, tset, tenant, readList } from "./core.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function mailSettings() {
  const s = (await tget("secret-mail").catch(() => null)) || {};
  const key = s.key || (tenant() ? "" : process.env.RESEND_API_KEY || "");
  return { key, to: s.to || (tenant() ? "" : process.env.OFFICE_EMAIL || ""), enabled: s.enabled !== false, from: s.from || "", autoReply: s.autoReply !== false };
}
const isEmail = (e) => /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(String(e || "").trim());
export async function mailStatus() {
  const s = await mailSettings();
  return { on: !!(s.key && s.to && s.enabled), to: s.to, hasKey: !!s.key, enabled: s.enabled, from: s.from, autoReply: s.autoReply, replyOn: !!(s.key && s.enabled && s.from && s.autoReply) };
}
export async function setMail(b) {
  const s = (await tget("secret-mail").catch(() => null)) || {};
  if (typeof b.key === "string" && b.key.trim()) s.key = b.key.trim();
  if (typeof b.to === "string") s.to = b.to.trim().slice(0, 200);
  if (typeof b.enabled === "boolean") s.enabled = b.enabled;
  if (typeof b.from === "string") { const f = b.from.trim().toLowerCase().slice(0, 200); if (f && !isEmail(f)) throw new Error("sender address is not a valid email"); s.from = f; }
  if (typeof b.autoReply === "boolean") s.autoReply = b.autoReply;
  await tset("secret-mail", s);
  return mailStatus();
}

export async function sendMail(subject, html, replyTo, toCustomer) {
  const s = await mailSettings();
  const to = toCustomer || s.to;
  if (!s.key || !to || !s.enabled) return { sent: false, why: "not set up" };
  const brand = tenant() ? ((await tget("brand").catch(() => null)) || {}).name || "Office" : "AY Security";
  const post = (from) => fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: "Bearer " + s.key, "content-type": "application/json" },
    body: JSON.stringify({ from: `${brand} <${from}>`, to: [to], subject: subject.slice(0, 200), html: (tenant() ? "" : `<div style="background:#0b2545;padding:14px 18px;border-radius:8px 8px 0 0;font-family:Arial"><img src="${(process.env.URL || "https://aysecurityny.com")}/img/logo.jpg" alt="AY Security" width="44" height="49" style="vertical-align:middle;border-radius:6px"> <b style="color:#fff;font-size:18px;vertical-align:middle;margin-left:8px">AY Security</b> <span style="color:#d4b06a;font-size:13px;vertical-align:middle">Service LLC</span></div>`) + html, ...(replyTo && /@/.test(replyTo) ? { reply_to: replyTo } : {}) }),
    signal: AbortSignal.timeout(8000),
  });
  let r = await post(s.from || "onboarding@resend.dev");
  // sender domain not verified yet → office mail still goes out from the Resend test address
  if (!r.ok && s.from && !toCustomer && [403, 422].includes(r.status)) r = await post("onboarding@resend.dev");
  if (!r.ok) return { sent: false, why: "mail service " + r.status + ": " + (await r.text()).slice(0, 200) };
  return { sent: true };
}

// ---- plans sent from /planner/ ("System planner: 3 x Camera, … Estimated: …") ----
const PLAN = { "Wi-Fi": { en: ["Wi-Fi access point", "Wi-Fi access points"], he: ["נקודת Wi-Fi", "נקודות Wi-Fi"], yi: ["Wi-Fi פוינט", "Wi-Fi פוינטס"] },
  "Camera": { en: ["camera", "cameras"], he: ["מצלמה", "מצלמות"], yi: ["קאמערע", "קאמערעס"] },
  "Door intercom": { en: ["door intercom", "door intercoms"], he: ["אינטרקום לדלת", "אינטרקומים לדלת"], yi: ["טיר אינטערקאם", "טיר אינטערקאמס"] },
  "Indoor screen": { en: ["indoor screen", "indoor screens"], he: ["מסך פנים", "מסכי פנים"], yi: ["אינעווייניגער סקרין", "אינעווייניגע סקרינס"] },
  "Keypad / card": { en: ["keypad / card reader", "keypads / card readers"], he: ["קודן / קורא כרטיסים", "קודנים / קוראי כרטיסים"], yi: ["קיפעד / קארטל", "קיפעדס / קארטל"] },
  "Door sensor": { en: ["door sensor", "door sensors"], he: ["חיישן דלת", "חיישני דלת"], yi: ["טיר סענסאר", "טיר סענסארס"] },
  "Motion sensor": { en: ["motion sensor", "motion sensors"], he: ["גלאי תנועה", "גלאי תנועה"], yi: ["באוועגונג סענסאר", "באוועגונג סענסארס"] },
  "Smoke detector": { en: ["smoke detector", "smoke detectors"], he: ["גלאי עשן", "גלאי עשן"], yi: ["רויך דעטעקטאר", "רויך דעטעקטארס"] },
  "Speaker": { en: ["speaker", "speakers"], he: ["רמקול", "רמקולים"], yi: ["ספיקער", "ספיקערס"] },
  "Network jack": { en: ["network jack", "network jacks"], he: ["נקודת רשת", "נקודות רשת"], yi: ["נעטווארק דזשעק", "נעטווארק דזשעקס"] },
  "Network cabinet": { en: ["network cabinet", "network cabinets"], he: ["ארון תקשורת", "ארונות תקשורת"], yi: ["נעטווארק קאבינעט", "נעטווארק קאבינעטן"] } };
const PLAN_T = { en: { h: "Your system plan", rec: (c, d) => `Recorder: ${c} channels, ${d} TB`, ft: (f) => `Cable, about ${f} ft`, note: "This is an estimate. We confirm everything on the free visit." },
  he: { h: "תוכנית המערכת שלכם", rec: (c, d) => `מקליט: ${c} ערוצים, ${d} TB`, ft: (f) => `כבלים, בערך ${f} פיט`, note: "זו הערכה. נאשר הכול בביקור החינם." },
  yi: { h: "אייער סיסטעם פלאן", rec: (c, d) => `רעקארדער: ${c} טשענעלס, ${d} TB`, ft: (f) => `קאבלען, בערך ${f} פיס`, note: "דאס איז אן אפשאצונג. מיר באשטעטיגן אלעס ביי די פרייע וויזיט." } };
export function parsePlan(message) {
  const m = String(message || ""); if (!/^System planner:/.test(m)) return null;
  const items = [...m.slice(15).split(". Estimated")[0].matchAll(/(\d+) x ([^,]+)/g)].map((x) => ({ qty: +x[1], name: x[2].trim() }));
  const rec = m.match(/(\d+)-channel recorder, ([\d.]+) TB/), sw = m.match(/(\d+)-port switch/), ft = m.match(/(\d+) ft cable/);
  return { items, rec: rec && [rec[1], rec[2]], sw: sw && sw[1], ft: ft && ft[1] };
}
// names the visitor picked on the site, in the visitor's language
const WORDS = { he: { "Cameras": "מצלמות", "Intercom": "אינטרקום", "Alarm": "אזעקה", "Access control / keypad": "בקרת כניסה / קודן", "Fire alarm": "גילוי אש", "Sound / PA": "הגברה / כריזה", "Wi-Fi / Network": "Wi-Fi / רשת", "Other": "אחר", "Boro Park": "בורו פארק", "Flatbush": "פלטבוש", "Monsey": "מונסי", "Williamsburg": "וויליאמסבורג", "Crown Heights": "קראון הייטס", "Lakewood": "לייקווד" },
  yi: { "Cameras": "קאמערעס", "Intercom": "אינטערקאם", "Alarm": "אלארם", "Access control / keypad": "אריינגאנג קאנטראל / קאוד", "Fire alarm": "פייער אלארם", "Sound / PA": "סאונד / PA", "Wi-Fi / Network": "Wi-Fi / נעטווארק", "Other": "אנדערש", "Boro Park": "בארא פארק", "Flatbush": "פלעטבוש", "Monsey": "מאנסי", "Williamsburg": "וויליאמסבורג", "Crown Heights": "קראון הייטס", "Lakewood": "לייקוואוד" } };
const words = (v, L) => String(v || "").split(", ").map((x) => WORDS[L]?.[x] || x).join(", ");

// a ready draft quote: service call + labor estimate + any items the customer put in the cart
async function draftQuote(lead) {
  const rates = (await tget("rates").catch(() => null)) || { call: 150, hour: 150 };
  const lines = [], plan = parsePlan(lead.message);
  // a planner request is a new system: equipment to price, a free visit, and no repair fee or guessed hours
  if (plan) {
    for (const it of plan.items) lines.push({ name: it.name, qty: it.qty, price: 0 });
    if (plan.rec) lines.push({ name: `Recorder, ${plan.rec[0]} channels, ${plan.rec[1]} TB`, qty: 1, price: 0 });
    if (plan.sw) lines.push({ name: `Network switch, ${plan.sw} ports`, qty: 1, price: 0 });
    if (plan.ft) lines.push({ name: "Cable (ft, estimate)", qty: +plan.ft, price: 0 });
    lines.push({ name: "Installation labor", qty: 1, price: 0, note: "set after the visit" }, { name: "Site visit", qty: 1, price: 0, note: "free" });
    return lines;
  }
  const items = Array.isArray(lead.items) ? lead.items : typeof lead.items === "string" ? lead.items.split("\n").map((t) => { const m = t.match(/^\s*(\d+)\s*x\s*(.+)$/i); return m ? { qty: +m[1], name: m[2].trim() } : { qty: 1, name: t.trim() }; }).filter((x) => x.name) : [];
  if (items.length) {
    const prods = await readList("products", []);
    for (const it of items.slice(0, 40)) {
      const p = prods.find((x) => x.id === it.id || (it.name && `${x.brand} ${x.name}` === it.name)) || {};
      lines.push({ name: p.name ? `${p.brand} ${p.name}` : String(it.name || it.id || ""), qty: Number(it.qty || it.q || 1), price: Number(p.price || it.price || 0) });
    }
  }
  lines.push({ name: "Service call / site visit", qty: 1, price: Number(rates.call) || 150 });
  lines.push({ name: "Installation labor (estimate, per hour)", qty: items.length ? Math.max(2, Math.ceil(items.length * 1.5)) : 2, price: Number(rates.hour) || 150 });
  return lines;
}

export async function notifyLead(lead, origin) {
  try {
    const st = await mailStatus();
    if (!st.on) { await autoReply(lead, origin).catch(() => {}); return; }
    const q = await draftQuote(lead);
    const total = q.reduce((a, l) => a + l.qty * l.price, 0);
    const money = (n) => (n ? "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : "price on request");
    const src = lead.source === "assistant" ? "Website chat" : lead.kind === "order" ? "Website quote request (shop)" : /^System planner:/.test(lead.message || "") ? "System planner" : "Website quote form";
    const crm = (origin || "") + (tenant() ? `/t/${tenant()}` : "") + "/admin/";
    const row = (k, v) => (v ? `<tr><td style="padding:4px 10px;color:#666">${k}</td><td style="padding:4px 10px"><b>${esc(v)}</b></td></tr>` : "");
    const tel = String(lead.phone || "").replace(/[^\d+]/g, "");
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px">
<h2 style="color:#0b2545">New inquiry – ${esc(src)}</h2>
<table style="border-collapse:collapse">${row("Name", lead.name)}${row("Phone", lead.phone)}${row("Email", lead.email)}${row("Request", lead.need)}${row("Area", lead.area)}${row("Service", lead.service)}</table>
${lead.message ? `<p style="white-space:pre-wrap;background:#f4f6fb;padding:10px;border-radius:6px">${esc(lead.message)}</p>` : ""}
${tel ? `<p><a href="tel:${esc(tel)}" style="background:#d4a017;color:#000;padding:10px 16px;border-radius:6px;text-decoration:none"><b>Call ${esc(lead.phone)}</b></a> &nbsp; <a href="https://wa.me/${esc(waNumber(tel))}" style="background:#1fa855;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none"><b>WhatsApp</b></a></p>` : ""}
<h3 style="color:#0b2545;margin-top:24px">Draft quote (edit before sending)</h3>
<table style="border-collapse:collapse;width:100%">${q.map((l) => `<tr><td style="padding:4px;border-bottom:1px solid #eee">${esc(l.name)}</td><td style="padding:4px;border-bottom:1px solid #eee">× ${l.qty}</td><td style="padding:4px;border-bottom:1px solid #eee;text-align:right">${l.note || (l.price ? money(l.price * l.qty) : "add price")}</td></tr>`).join("")}
<tr><td colspan="2" style="padding:6px 4px"><b>Estimated total</b></td><td style="padding:6px 4px;text-align:right"><b>${total ? money(total) : "add prices"}</b></td></tr></table>
<p><a href="${esc(crm)}">Open the office (CRM) → Inquiries</a> to turn this into a quote and send it.</p></div>`;
    await autoReply(lead, origin).catch(() => {});
    await sendMail(`New inquiry: ${lead.name || lead.phone || "customer"}${lead.need ? " – " + lead.need : ""}${src === "System planner" ? " – System planner" : lead.service ? " – " + lead.service : ""}`, html, lead.email);
  } catch {}
}

/* ---------- automatic "we got your request" email to the customer ----------
   Goes out only when a sender address on the company's own domain is saved (verified in Resend),
   auto-reply is on, and the customer left an email. AY Security only (other companies later). */
export const REPAIR_VISIT = 150; // technician visit for a repair, in dollars (owner, Dec 23 2026); also written in public/index.html, terms and assist.mjs
const REPLY = {
  en: { subj: "We got your request – AY Security", thanks: "Thank you", got: "we got your request ✔",
    fresh: "Your message reached our team. We will call you back <b>during office hours</b> to understand what you need and set up a free site visit.",
    repair: "Your message reached our team. We will call you back <b>during office hours</b> to arrange a technician.",
    ask: "Your message reached our team. We will call you back <b>during office hours</b>.",
    order: "Your list reached our team. We will call you back <b>during office hours</b> with a price. Nothing has been charged.",
    feeH: `A technician visit costs $${REPAIR_VISIT}`, fee: "Parts and extra work are priced separately, and we only do them after you approve. Is the system under our warranty or a service plan? Tell us when we call.",
    req: "Your request:", sooner: "Need us sooner? Call or message us:", call: "Call", who: "Who we are",
    about: "AY Security Service LLC is a Brooklyn company for everything low-voltage, for homes, buildings, shuls and businesses in Boro Park, Flatbush, Crown Heights, Williamsburg, Monsey and Lakewood. One company sells, installs and services your system, with 20 years of hands-on experience.",
    svc: ["Security cameras & recorders", "Video intercoms & door entry", "Keypads & access control", "Fire alarms", "Speakers & PA systems", "Wi-Fi & networking"],
    line: "Free visit and quote for a new system · 1-year warranty on installation · Service 24/6, Sunday–Friday · We speak English, Yiddish and Hebrew.",
    hours: "Office hours: Sun–Thu 9am–6pm · Fri 9am–2pm · Closed Shabbos", why: "You received this because you contacted AY Security through our website. Just reply to this email to reach us.", need: {} },
  he: { subj: "קיבלנו את הפנייה שלכם – AY Security", thanks: "תודה", got: "קיבלנו את הפנייה ✔",
    fresh: "ההודעה הגיעה לצוות שלנו. נתקשר אליכם <b>בשעות המשרד</b> כדי להבין מה אתם צריכים ולתאם ביקור חינם.",
    repair: "ההודעה הגיעה לצוות שלנו. נתקשר אליכם <b>בשעות המשרד</b> כדי לתאם טכנאי.",
    ask: "ההודעה הגיעה לצוות שלנו. נתקשר אליכם <b>בשעות המשרד</b>.",
    order: "הרשימה הגיעה לצוות שלנו. נתקשר אליכם <b>בשעות המשרד</b> עם מחיר. לא חויבתם בשום תשלום.",
    feeH: `ביקור טכנאי עולה $${REPAIR_VISIT}`, fee: "חלקים ועבודה נוספת מתומחרים בנפרד, ונעשים רק אחרי אישור שלכם. המערכת באחריות שלנו או במסלול שירות? ספרו לנו כשנתקשר.",
    req: "הפנייה שלכם:", sooner: "צריכים אותנו מהר יותר? התקשרו או כתבו לנו:", call: "התקשרו", who: "מי אנחנו",
    about: "AY Security Service LLC היא חברה מברוקלין לכל מערכות המתח הנמוך, לבתים, בניינים, בתי כנסת ועסקים בבורו פארק, פלטבוש, קראון הייטס, וויליאמסבורג, מונסי ולייקווד. חברה אחת מוכרת, מתקינה ונותנת שירות, עם 20 שנות ניסיון בשטח.",
    svc: ["מצלמות אבטחה ומקליטים", "אינטרקום וידאו וכניסה", "קודנים ובקרת כניסה", "גילוי אש", "רמקולים וכריזה", "Wi-Fi ורשתות"],
    line: "ביקור והצעת מחיר חינם למערכת חדשה · שנת אחריות על ההתקנה · שירות 24/6, ראשון עד שישי · מדברים אנגלית, יידיש ועברית.",
    hours: "שעות משרד: ראשון עד חמישי מ-9:00 עד 18:00 · שישי מ-9:00 עד 14:00 · סגור בשבת", why: "קיבלתם את המייל הזה כי פניתם ל-AY Security דרך האתר. אפשר פשוט להשיב למייל הזה.", need: { new: "מערכת חדשה / קנייה", repair: "תיקון / קריאת שירות", ask: "תמיכה / שאלה" } },
  yi: { subj: "מיר האבן באקומען אייער בקשה – AY Security", thanks: "א דאנק", got: "מיר האבן באקומען אייער בקשה ✔",
    fresh: "אייער מעסעדזש איז אנגעקומען צו אונז. מיר וועלן אייך צוריקרופן <b>אין די אפיס שעות</b> צו הערן וואס איר דארפט און אפשטעלן א פרייע וויזיט.",
    repair: "אייער מעסעדזש איז אנגעקומען צו אונז. מיר וועלן אייך צוריקרופן <b>אין די אפיס שעות</b> אפצושטעלן א טעכניקער.",
    ask: "אייער מעסעדזש איז אנגעקומען צו אונז. מיר וועלן אייך צוריקרופן <b>אין די אפיס שעות</b>.",
    order: "אייער ליסטע איז אנגעקומען צו אונז. מיר וועלן אייך צוריקרופן <b>אין די אפיס שעות</b> מיט א פרייז. מען האט אייך גארנישט געטשארדזשט.",
    feeH: `א וויזיט פון א טעכניקער קאסט $${REPAIR_VISIT}`, fee: "טיילן און עקסטערע ארבעט ווערן געפרייזט באזונדער, און מיר טוען עס נאר ווען איר זאגט יא. איז די סיסטעם אונטער אונזער גאראנטיע אדער א סערוויס פלאן? זאגט אונז ווען מיר רופן.",
    req: "אייער בקשה:", sooner: "דארפט איר אונז שנעלער? רופט אדער שרייבט אונז:", call: "רופט", who: "ווער מיר זענען",
    about: "AY Security Service LLC איז א ברוקלינער פירמע פאר אלע לאו-וואלטעדזש סיסטעמס, פאר שטובער, בילדינגס, שולן און ביזנעסער אין בארא פארק, פלעטבוש, קראון הייטס, וויליאמסבורג, מאנסי און לייקוואוד. איין פירמע פארקויפט, אינסטאלירט און גיט סערוויס, מיט 20 יאר עקספיריענס.",
    svc: ["זיכערהייט קאמערעס און רעקארדערס", "ווידעא אינטערקאמס", "קיפעדס און אריינגאנג קאנטראל", "פייער אלארמס", "ספיקערס און PA", "Wi-Fi און נעטווערקס"],
    line: "פרייע וויזיט און פרייז פאר א נייע סיסטעם · 1 יאר גאראנטיע אויף אינסטאלאציע · סערוויס 24/6, זונטאג ביז פרייטאג · מיר רעדן ענגליש, אידיש און העברעאיש.",
    hours: "אפיס שעות: זונטאג ביז דאנערשטאג פון 9:00 ביז 18:00 · פרייטאג פון 9:00 ביז 14:00 · פארמאכט שבת", why: "איר האט באקומען דעם אימעיל ווייל איר האט זיך געווענדט צו AY Security דורך די וועבזייטל. איר קענט פשוט ענטפערן אויף דעם אימעיל.", need: { new: "נייע סיסטעם / קויפן", repair: "פארריכטן / סערוויס", ask: "הילף / שאלה" } },
};
const kindOf = (l) => (l.kind === "order" ? "order" : l.kind === "service" || /repair/i.test(l.need || "") ? "repair" : /support/i.test(l.need || "") ? "ask" : "fresh");
// WhatsApp number: US numbers get a 1, Israeli numbers (05x…) get 972
export const waNumber = (p) => { const d = String(p || "").replace(/\D/g, "").replace(/^00/, ""); return /^05\d{8}$/.test(d) ? "972" + d.slice(1) : /^\d{10}$/.test(d) ? "1" + d : d; };
export function customerReplyHtml(lead, co, origin) {
  const site = (origin || "https://aysecurityny.com").replace(/\/$/, "");
  const phone = co.phone || "929-392-8260", tel = phone.replace(/[^\d]/g, "").replace(/^1?(\d{10})$/, "1$1");
  const email = co.email || "info@aysecurityny.com", web = co.web || "aysecurityny.com";
  const L = REPLY[lead.lang] ? lead.lang : "en", t = REPLY[L], k = kindOf(lead);
  const first = String(lead.name || "").trim().split(/\s+/)[0];
  const plan = parsePlan(lead.message), P = PLAN_T[L];
  const req = plan ? "" : [t.need[k === "fresh" ? "new" : k] && lead.need ? t.need[k === "fresh" ? "new" : k] : lead.need, words(lead.service, L), words(lead.area, L)].filter(Boolean).join(" · ");
  const btn = (href, label, bg, fg) => `<a href="${esc(href)}" style="display:inline-block;background:${bg};color:${fg};padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold;margin:4px 6px 4px 0">${label}</a>`;
  return `<div dir="${L === "en" ? "ltr" : "rtl"}" lang="${L}" style="background:#eef1f7;padding:18px 0;font-family:Arial,Helvetica,sans-serif"><div style="max-width:600px;margin:0 auto;background:#fff;border-radius:10px;overflow:hidden">
<div style="background:#061330;padding:18px 22px"><img src="${site}/icons/app-192.png" alt="AY Security" width="52" height="52" style="vertical-align:middle;border-radius:10px"> <span style="color:#fff;font-size:22px;font-weight:bold;vertical-align:middle;margin-left:10px;letter-spacing:.5px">AY <span style="color:#d4b06a">SECURITY</span></span></div>
<div style="padding:24px 22px;color:#14213d;font-size:15px;line-height:1.6">
<h2 style="margin:0 0 10px;color:#061330">${t.thanks}${first ? ", " + esc(first) : ""} – ${t.got}</h2>
<p style="margin:0 0 12px">${t[k]}</p>
${k === "repair" ? `<div style="background:#e6c983;color:#061330;border-radius:10px;padding:16px;margin:16px 0"><b style="display:block;font-size:24px;line-height:1.3;color:#061330">${t.feeH}</b><div style="margin-top:4px">${t.fee}</div></div>` : ""}
${plan ? `<div style="background:#f4f6fb;border-${L === "en" ? "left" : "right"}:4px solid #d4b06a;border-radius:6px;padding:10px 14px;margin:14px 0"><b>${P.h}</b><ul style="margin:6px 0;padding-${L === "en" ? "left" : "right"}:20px">${plan.items.map((x) => `<li>${x.qty} ${esc(PLAN[x.name]?.[L][x.qty === 1 ? 0 : 1] || x.name)}</li>`).join("")}${plan.rec ? `<li>${esc(P.rec(...plan.rec))}</li>` : ""}${plan.ft ? `<li>${esc(P.ft(plan.ft))}</li>` : ""}</ul><div style="color:#555">${P.note}</div></div>` : ""}
${!plan && (req || lead.message) ? `<div style="background:#f4f6fb;border-${L === "en" ? "left" : "right"}:4px solid #d4b06a;border-radius:6px;padding:10px 14px;margin:14px 0"><b>${t.req}</b> ${esc(req)}${lead.message ? `<div style="white-space:pre-wrap;color:#444;margin-top:4px">${esc(String(lead.message).slice(0, 600))}</div>` : ""}</div>` : ""}
<p style="margin:0 0 6px">${t.sooner}</p>
<div>${btn("tel:+" + tel, "📞 " + t.call + ' <bdi dir="ltr">' + esc(phone) + "</bdi>", "#d4b06a", "#061330")}${btn("https://wa.me/" + (tel === "19293928260" ? "13477824972" : tel), "💬 WhatsApp", "#1fa855", "#fff")}</div>
<h3 style="color:#061330;margin:22px 0 6px">${t.who}</h3>
<p style="margin:0 0 8px">${t.about}</p>
<p style="margin:0 0 4px">${t.svc.map((x) => "✓ " + esc(x)).join("<br>")}</p>
<p style="margin:12px 0 0;color:#444">${t.line}</p>
</div>
<div style="border-top:3px solid #d4b06a;background:#061330;color:#cfd6e4;padding:18px 22px;font-size:13px;line-height:1.7">
<table role="presentation" style="border-collapse:collapse"><tr><td style="vertical-align:top;padding-${L === "en" ? "right" : "left"}:14px"><img src="${site}/icons/app-192.png" alt="" width="56" height="56" style="border-radius:10px"></td><td style="color:#cfd6e4;font-size:13px;line-height:1.8">
<b style="color:#fff;font-size:15px">AY Security Service LLC</b><br>
📞 <a href="tel:+${tel}" style="color:#d4b06a;text-decoration:none">${esc(phone)}</a><br>
✉️ <a href="mailto:${esc(email)}" style="color:#d4b06a;text-decoration:none">${esc(email)}</a><br>
🌐 <a href="https://${esc(web.replace(/^https?:\/\//, ""))}" style="color:#d4b06a;text-decoration:none">${esc(web.replace(/^https?:\/\//, ""))}</a><br>
📍 Brooklyn, New York<br>
<span style="color:#8f9bb3">${t.hours}</span></td></tr></table>
<p style="margin:10px 0 0;color:#8f9bb3;font-size:11px">${t.why}</p>
</div></div></div>`;
}
export async function autoReply(lead, origin, force) {
  if (tenant()) return { sent: false, why: "main company only" };
  const s = await mailSettings();
  if (!force && !(s.key && s.enabled && s.from && s.autoReply)) return { sent: false, why: "auto-reply off" };
  const to = force ? s.to : String(lead.email || "").trim();
  if (!isEmail(to)) return { sent: false, why: "no customer email" };
  const co = { phone: "929-392-8260", email: s.from || "info@aysecurityny.com", web: "aysecurityny.com", ...((await tget("company").catch(() => null)) || {}) };
  if (!co.email) co.email = s.from || "info@aysecurityny.com";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: "Bearer " + s.key, "content-type": "application/json" },
    body: JSON.stringify({ from: `AY Security <${s.from || "onboarding@resend.dev"}>`, to: [to], reply_to: co.email, subject: (REPLY[lead.lang] || REPLY.en).subj, html: customerReplyHtml(lead, co, origin) }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) return { sent: false, why: "mail service " + r.status + ": " + (await r.text()).slice(0, 200) };
  return { sent: true };
}
