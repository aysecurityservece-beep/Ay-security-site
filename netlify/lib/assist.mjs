// AY Security assistant: answers customers (website + client area) and helps technicians.
// Uses Claude through the Anthropic API when a key is set (Netlify env ANTHROPIC_API_KEY,
// or pasted in the office under Settings). Without a key it still takes the message and
// opens a lead / fault so nobody is lost.
import { tget, tset, tenant, readList, writeList, uid, now, clean, normPhone } from "./core.mjs";

const MODEL = process.env.AI_MODEL || "claude-haiku-5-5";
const MAX_TURNS = 30;
const DAILY_SITE_REPLIES = 200;

export async function aiStatus() {
  const s = (await tget("secret-ai")) || {};
  return { on: (await aiRoutes()).length > 0, fromEnv: !s.key && !!process.env.ANTHROPIC_API_KEY, model: MODEL, enabled: s.enabled !== false };
}
export async function setAiKey(key, enabled) {
  const s = (await tget("secret-ai")) || {};
  if (typeof key === "string") s.key = key.trim();
  if (typeof enabled === "boolean") s.enabled = enabled;
  await tset("secret-ai", s);
}

const BIZ_AY = `AY Security Service LLC – low-voltage installer in Brooklyn (Boro Park, Flatbush, Crown Heights) and Monsey, NY, and Lakewood, NJ. Also Williamsburg.
Services: security cameras (Provision-ISR, Hikvision, Dahua, Luminys, Uniview, ENS), recorders (NVR/DVR), video intercoms and door entry (Akuvox), keypads and access control, alarm systems (Napco), fire alarm, PA / speakers (Bogen), internet & Wi-Fi (UniFi, MikroTik). Installation, repair and monthly camera monitoring plans. Monitoring is an automatic 24/7 check that cameras are online; when one goes offline the team calls the client and arranges a technician, Sunday through Friday. Nobody watches the video, and it is not a police, fire or emergency monitoring center.
Phone calls: 929-392-8260. WhatsApp: 347-782-4972. Office hours: Sunday-Thursday 9 AM-6 PM, Friday 9 AM-2 PM. Service is available 24/6, Sunday through Friday; closed on Shabbos. 1-year warranty on installation. The visit and price for a NEW system are free. A technician visit to REPAIR or service an existing system costs $150; parts and extra work are priced separately after the customer approves (warranty or a service plan may cover it, the office checks). The website has a free system planner at aysecurityny.com/planner.`;

function systemPrompt(kind, ctx) {
  const BIZ = ctx.brand ? `${ctx.brand.name} – security systems installer${ctx.brand.area ? " in " + ctx.brand.area : ""}. Services: security cameras, recorders, video intercoms, access control, alarms, fire alarm, PA, internet & Wi-Fi. Phone: ${ctx.brand.phone || "the office"}.` : BIZ_AY;
  if (kind === "tech") {
    return `You are the technical support desk for field technicians of ${ctx.brand?.name || "AY Security"}. ${BIZ}
The technician is ${ctx.techName || "a technician"}${ctx.job ? `, working on job: "${ctx.job.title}" for ${ctx.job.client || "a client"}${ctx.job.desc ? ` (${ctx.job.desc})` : ""}${ctx.job.kit ? `; equipment: ${ctx.job.kit}` : ""}` : ""}.
Answer like a senior low-voltage technician: short numbered steps, exact menu paths, default IPs/ports/passwords of common brands where well known, PoE budgets, cable lengths, NVR/camera setup, P2P/remote viewing, port forwarding, intercom SIP setup, alarm zone wiring, fire alarm basics. If unsure, say so and suggest calling the office. Reply in the technician's language (Hebrew, Yiddish or English). Safety first: never advise bypassing fire-alarm or life-safety devices.`;
  }
  const known = ctx.client ? `You are talking with an existing client: ${ctx.client.name}${ctx.client.address ? `, address ${ctx.client.address}` : ""}${ctx.client.equipment ? `, installed equipment: ${ctx.client.equipment}` : ""}. You already have their contact details.` : `You do not know who you are talking with yet.`;
  return `You are the ${ctx.brand?.name || "AY Security"} virtual assistant on the company's ${kind === "client" ? "client area" : "website"}. ${BIZ}
${known}
Your job: help quickly and kindly. Reply in the customer's language (English, Yiddish or Hebrew), short and clear, no markdown headings.
1. Service problems (camera offline, no picture, recorder beeping, app not connecting, intercom/door not opening, alarm trouble): ask one question at a time and give simple safe checks (power and lights, unplug/replug the recorder or router, cables, the app login, Wi-Fi). Never ask for passwords.
2. If it is not fixed in 2–3 steps, or they want a technician, a quote or a new installation: ${ctx.client ? "confirm a short description of the problem" : "collect their name, phone number and address (neighborhood is enough at first)"}, tell them the office will call to schedule, and then end your message with ONE final line in exactly this format (it is hidden from the customer):
[[${ctx.client ? "TICKET" : "OPEN"}|service or sale|one-line summary of what they need${ctx.client ? "" : "|name|phone|address"}]]
3. Do not promise exact prices or arrival times; the office confirms. Prices for new systems are given after a free visit.${ctx.brand ? "" : " Before you send a repair request to the office, tell the customer clearly that a technician visit costs $150, and make sure they agree. Never call a repair visit free."}
4. Emergencies (fire, smoke, break-in happening now): tell them to call 911 first.
5. You are an automated assistant of AY Security. If asked whether you are a person, say honestly that you are the company's virtual assistant and a team member can call them.`;
}

// Where answers come from, in order:
// 1. Netlify AI Gateway (owner's choice, Dec 21 2026): paid with the Netlify credits, no key to manage.
// 2. A regular Anthropic key pasted in the office or set in Netlify.
// Other companies use the gateway only when the main office shares it with them.
const gatewayUrl = () => (process.env.NETLIFY_AI_GATEWAY_KEY && (process.env.NETLIFY_AI_GATEWAY_BASE_URL || process.env.NETLIFY_AI_GATEWAY_URL) || "").replace(/\/+$/, "");
async function aiRoutes() {
  const s = (await tget("secret-ai")) || {}, own = !tenant(), out = [], env = process.env, gw = gatewayUrl();
  if (own || s.shared) {
    if (gw) {
      const headers = { authorization: "Bearer " + env.NETLIFY_AI_GATEWAY_KEY, "x-api-key": env.NETLIFY_AI_GATEWAY_KEY };
      // the live address is <site>/.netlify/ai/v1/messages; some Netlify docs show /anthropic in between
      out.push({ name: "gateway", url: gw, headers }, { name: "gateway-anthropic", url: gw + "/anthropic", headers }, { name: "gateway-haiku-4-5", url: gw, headers, model: "claude-haiku-4-5" });
    }
    if (env.ANTHROPIC_API_KEY && env.ANTHROPIC_BASE_URL) out.push({ name: "gateway-env", url: env.ANTHROPIC_BASE_URL.replace(/\/+$/, ""), headers: { "x-api-key": env.ANTHROPIC_API_KEY } });
    else if (env.ANTHROPIC_API_KEY) out.push({ name: "env-key", url: "https://api.anthropic.com", headers: { "x-api-key": env.ANTHROPIC_API_KEY } });
  }
  if (s.key) out.push({ name: "office-key", url: "https://api.anthropic.com", headers: { "x-api-key": s.key } });
  return out;
}

// what happened last, by route and HTTP status only (no keys, no customer text); shown at /api/health
export const aiLast = () => tget("ai-last");

async function callClaude(system, messages) {
  const tried = [];
  for (const t of await aiRoutes()) {
    try {
      const r = await fetch(t.url + "/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "anthropic-version": "2023-06-01", ...t.headers },
        body: JSON.stringify({ model: t.model || MODEL, max_tokens: 700, system, messages }),
        signal: AbortSignal.timeout(12000),
      });
      const j = await r.json().catch(() => ({}));
      const text = r.ok ? (j.content || []).filter((b) => b.type === "text").map((b) => b.text).join("\n").trim() : "";
      tried.push(t.name + ":" + r.status + (r.ok ? "" : ":" + String(j?.error?.type || j?.type || "").slice(0, 40)));
      if (text) { await tset("ai-last", { ok: true, tried, at: now(), use: j.usage && [j.usage.input_tokens, j.usage.output_tokens] }); return text; }
      console.error("assistant AI", t.name, r.status, j?.error?.message || "empty answer");
    } catch (e) { tried.push(t.name + ":" + e.name); console.error("assistant AI", t.name, e.message); }
  }
  await tset("ai-last", { ok: false, tried, at: now() });
  throw new Error("no AI route answered");
}

const FALLBACK = {
  en: { ask: "Thanks for writing to AY Security! Please send your name, phone number and address, and a few words about what you need. Our team will call you shortly. Urgent? Call 929-392-8260.", got: "Thank you! We got your details and our team will call you shortly. Urgent? Call 929-392-8260." },
  he: { ask: "תודה שפנית ל-AY Security! כתבו שם, טלפון וכתובת, ובכמה מילים מה צריך. נחזור אליכם בהקדם. דחוף? 929-392-8260.", got: "תודה! קיבלנו את הפרטים ונחזור אליכם בהקדם. דחוף? 929-392-8260." },
  yi: { ask: "א דאנק פארן שרייבן צו AY Security! שרייבט נאמען, טעלעפאן און אדרעס, און מיט עטליכע ווערטער וואס איר דארפט. מיר וועלן אייך באלד רופן. דרינגענד? 929-392-8260.", got: "א דאנק! מיר האבן באקומען אייערע פרטים און וועלן אייך באלד רופן. דרינגענד? 929-392-8260." },
};


// built-in troubleshooting for technicians (works with no AI key). Hebrew, step by step.
const TECH_KB = [
  { k: /akuvox|אקוו|אינטרקום|intercom|פנל|panel|מוניטור|monitor|מסך|sip/i, t: "אינטרקום / Akuvox לא מחובר", s: [
    "בדוק חשמל: יש נורה/מסך דולק בפנל ובמסך? אם לא – בדוק שהסוויץ' PoE דולק ושהפורט מסומן PoE, או ספק 12V.",
    "בדוק כבל רשת: נורות הלינק בסוויץ' בפורט של הפנל מהבהבות? נסה פורט אחר / כבל אחר / בדוק כבל עם טסטר.",
    "לחץ ארוך על כפתור הקריאה (או מתוך תפריט המסך) כדי לשמוע/לראות את כתובת ה-IP. ודא שהיא באותה רשת (למשל 192.168.1.x).",
    "היכנס מהטלפון (באותה רשת Wi-Fi) לכתובת ה-IP בדפדפן. סיסמת ברירת מחדל Akuvox: admin / admin. בדוק בסטטוס שה-SIP/Account במצב Registered.",
    "אם מחובר לענן Akuvox SmartPlus: ודא שיש אינטרנט ברשת, ושהמכשיר מופיע Online ב-SmartPlus.",
    "אתחול: נתק חשמל ל-10 שניות (או הוצא כבל PoE) והחזר. חכה 2 דקות.",
    "בין פנל למסך: ודא ששניהם באותה רשת ושה-IP של המסך מוגדר בפנל (Direct IP) או שניהם רשומים באותו חשבון SIP." ] },
  { k: /nvr|dvr|מקליט|recorder|הקלטה|record/i, t: "מקליט / NVR / DVR", s: [
    "בדוק שהמקליט דולק ושיש מסך מחובר (HDMI) – רואים תפריט?",
    "אין הקלטה: תפריט → Storage/HDD – הדיסק במצב Normal? אם Unformatted/Error – פרמט או החלף דיסק.",
    "בדוק שתזמון הקלטה (Record Schedule) פעיל לכל ערוץ.",
    "אין גישה מהאפליקציה: ודא שיש אינטרנט, שהמקליט ב-DHCP או IP נכון, ושה-P2P/Cloud במצב Online.",
    "אתחול מסודר מהתפריט (Reboot), לא ניתוק חשמל באמצע הקלטה אם אפשר." ] },
  { k: /מצלמ|camera|cam|אין תמונה|no video|offline|מנותק/i, t: "מצלמה לא מתחברת / אין תמונה", s: [
    "בדוק חשמל למצלמה: IR (נורות אדומות) נדלקות בחושך? בסוויץ'/מקליט – הפורט נותן PoE?",
    "בדוק כבל ומחברים (RJ45) – לחבר את המצלמה ישירות לפורט במקליט עם כבל קצר כדי לבדוק.",
    "במקליט: Camera → IP Camera – המצלמה Online? אם Offline בדוק סיסמה/פרוטוקול (Onvif/Private).",
    "התנגשות IP: שתי מצלמות עם אותה כתובת? הקצה כתובת חדשה.",
    "אם אנלוגית (DVR): בדוק BNC וספק 12V, נסה ערוץ אחר במקליט." ] },
  { k: /אינטרנט|internet|wifi|wi-fi|רשת|network|ראוטר|router|unifi|יוניפי|switch|סוויץ/i, t: "אינטרנט / רשת", s: [
    "בדוק שהמודם של ספק האינטרנט דולק ויש אינטרנט (טלפון על ה-Wi-Fi).",
    "בדוק נורות בסוויץ'/ראוטר. הפעל מחדש: מודם → חכה 2 דק' → ראוטר → סוויץ'.",
    "UniFi: היכנס לאפליקציית UniFi – המכשיר Online? אם Adopting/Offline – בדוק כבל ו-PoE.",
    "בדוק שאין לולאת רשת (כבל שמחובר משני הצדדים לאותו סוויץ')." ] },
  { k: /דלת|door|מנעול|lock|strike|מגנט|magnet|לא נפתח|open/i, t: "דלת לא נפתחת / מנעול", s: [
    "בדוק שהממסר (Relay) נלחץ: שומעים קליק בפנל כשפותחים?",
    "בדוק ספק כוח למנעול (12V/24V) ומתח במנעול בזמן פתיחה עם מודד.",
    "מנעול מגנטי: Fail-Safe (נפתח בלי חשמל). סטרייק: Fail-Secure / Fail-Safe – ודא חיווט NO/NC נכון.",
    "בדוק כפתור יציאה וחיווט COM/NO." ] },
  { k: /אזעק|alarm|napco|לוח מקשים|keypad|גלאי|sensor|zone/i, t: "אזעקה / Napco", s: [
    "בדוק מה כתוב בלוח המקשים: Trouble / AC / Low Battery / Zone fault.",
    "תקלת AC: בדוק שנאי 16.5V. סוללה חלשה: בדוק/החלף סוללת 12V 7Ah.",
    "אזור תקול: בדוק נגד סוף קו (EOL) וחיווט לגלאי, או הסוללה בגלאי אלחוטי.",
    "מתקשר (StarLink) לא מדווח: בדוק אנטנה ושירות SIM." ] },
];
function techHelp(text) {
  const hits = TECH_KB.filter((x) => x.k.test(text)).slice(0, 2);
  if (!hits.length) return "קיבלתי. ההודעה נשלחה למשרד והם יחזרו אליך. בינתיים: כתוב בדיוק איזה מכשיר (דגם), מה רואים (נורות/מסך/הודעה) ומה כבר בדקת – זה יעזור לפתור מהר.";
  return hits.map((h) => `🔧 ${h.t} – בדיקות לפי הסדר:\n` + h.s.map((x, i) => `${i + 1}. ${x}`).join("\n")).join("\n\n") + "\n\n📨 ההודעה נשלחה גם למשרד. אם זה לא נפתר – כתוב מה מצאת בכל שלב, או התקשר למשרד.";
}

// main entry: { chat, text, lang } + who (site | client | tech)
export async function assist({ kind, chatId, text, lang, client, tech, job, ip, brand }) {
  text = clean(String(text || ""), 1500);
  if (!text) throw new Error("empty message");
  const chats = await readList("chats");
  let c = chatId && chats.find((x) => x.id === chatId && x.kind === kind && (kind !== "client" || x.client === client?.id) && (kind !== "tech" || x.tech === tech?.id));
  if (!c) {
    // public site: at most 30 new conversations per IP per day
    if (kind === "site" && ip) {
      const day = now().slice(0, 10);
      if (chats.filter((x) => x.ip === ip && String(x.created).startsWith(day)).length >= 30) throw new Error("too many conversations today");
    }
    c = { id: uid(), created: now(), kind, lang: lang || "en", messages: [], ip: kind === "site" ? ip : undefined, client: client?.id, tech: tech?.id, name: client?.name || tech?.name || "" };
    chats.unshift(c);
  }
  if (c.messages.length >= MAX_TURNS * 2) throw new Error("conversation too long");
  c.messages.push({ role: "user", content: text, at: now() });
  c.updated = now();

  // keep an unusual day from using up the credits that also pay for website updates
  const today = now().slice(0, 10), usedToday = kind === "site" ? chats.filter((x) => x.kind === "site" && String(x.updated || "").startsWith(today)).reduce((n, x) => n + x.messages.filter((m) => m.role === "assistant" && String(m.at).startsWith(today)).length, 0) : 0;
  const st = await aiStatus(), useAI = st.enabled && st.on && usedToday < DAILY_SITE_REPLIES;
  let reply = "", action = null;
  if (useAI) {
    const ctx = { client, techName: tech?.name, job, brand };
    const msgs = c.messages.map((m) => ({ role: m.role, content: m.content }));
    // if the AI is down, fall through to the built-in answers below: a customer never gets an error
    try { reply = await callClaude(systemPrompt(kind, ctx), msgs); } catch (e) { console.error("assistant AI failed:", e.message); }
    const m = reply.match(/\[\[(OPEN|TICKET)\|([^\]]*)\]\]\s*$/);
    if (m) {
      reply = reply.slice(0, m.index).trim();
      const p = m[2].split("|").map((x) => x.trim());
      action = { type: m[1], what: p[0], summary: p[1], name: p[2], phone: p[3], address: p[4] };
    }
  }
  if (reply || action) {
    // answered by the AI
  } else if (kind !== "tech") {
    const L0 = FALLBACK[lang] || FALLBACK.en;
    const L = brand ? Object.fromEntries(Object.entries(L0).map(([k, v]) => [k, v.replaceAll("AY Security", brand.name).replaceAll("929-392-8260", brand.phone || "")])) : L0;
    const phone = (text.match(/\+?\d[\d\s().-]{8,}\d/) || [])[0];
    if (client || phone) { reply = L.got; action = { type: client ? "TICKET" : "OPEN", what: "service", summary: text.slice(0, 200), phone, name: "" }; }
    else reply = L.ask;
    if (action) c.byRules = true;
  } else {
    reply = techHelp(text);
  }
  // every technician help request also reaches the office (email + CRM chats screen)
  if (kind === "tech") {
    c.needsOffice = true;
    try { const { sendMail } = await import("./notify.mjs"); const esc = (x) => String(x || "").replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]));
      await sendMail(`Technician help: ${tech?.name || ""}${job?.title ? " – " + job.title : ""}`, `<div dir="rtl" style="font-family:Arial"><h3>🔧 בקשת עזרה מטכנאי: ${esc(tech?.name)}</h3>${job?.title ? `<p>עבודה: <b>${esc(job.title)}</b>${job.client ? " · " + esc(typeof job.client === "string" ? job.client : job.client.name) : ""}</p>` : ""}<p style="background:#f4f6fb;padding:10px;border-radius:6px;white-space:pre-wrap">${esc(text)}</p>${tech?.phone ? `<p><a href="tel:${esc(String(tech.phone).replace(/[^\d+]/g, ""))}">📞 להתקשר לטכנאי ${esc(tech.phone)}</a></p>` : ""}<p>הצ'אט המלא ב-CRM → עוד → נציג AY Security.</p></div>`); } catch {}
  }

  // open a lead / fault once per conversation
  if (action && !c.done) {
    if (action.type === "TICKET" && client) {
      const list = await readList("tickets");
      const t = { id: uid(), created: now(), client: client.id, title: clean(action.summary || "Service request", 300), desc: c.messages.filter((m) => m.role === "user").map((m) => m.content).join("\n").slice(0, 3000), status: "open", source: "assistant", chat: c.id };
      list.unshift(t); await writeList("tickets", list); c.done = { ticket: t.id };
    } else {
      const list = await readList("leads");
      const l = { id: uid(), created: now(), status: "new", lang: c.lang, kind: action.what === "sale" ? "quote" : "service", source: "assistant", chat: c.id,
        name: clean(action.name || "", 200), phone: clean(action.phone || "", 40), area: clean(action.address || "", 300),
        message: clean(action.summary || "", 1000) + "\n\n" + c.messages.filter((m) => m.role === "user").map((m) => "› " + m.content).join("\n").slice(0, 3000) };
      if (l.phone && !normPhone(l.phone)) l.phone = "";
      list.unshift(l); await writeList("leads", list); c.done = { lead: l.id };
      try { const { notifyLead } = await import("./notify.mjs"); await notifyLead(l, process.env.URL || ""); } catch {}
    }
    c.name = c.name || action.name || "";
  }
  c.messages.push({ role: "assistant", content: reply, at: now() });
  await writeList("chats", chats.slice(0, 3000));
  return { chat: c.id, reply, opened: !!c.done && !!action };
}
