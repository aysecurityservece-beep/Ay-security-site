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

// a ready draft quote: service call + labor estimate + any items the customer put in the cart
async function draftQuote(lead) {
  const rates = (await tget("rates").catch(() => null)) || { call: 150, hour: 150 };
  const lines = [];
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
    const src = lead.source === "assistant" ? "Website chat" : lead.kind === "order" ? "Website cart order" : "Website quote form";
    const crm = (origin || "") + (tenant() ? `/t/${tenant()}` : "") + "/admin/";
    const row = (k, v) => (v ? `<tr><td style="padding:4px 10px;color:#666">${k}</td><td style="padding:4px 10px"><b>${esc(v)}</b></td></tr>` : "");
    const tel = String(lead.phone || "").replace(/[^\d+]/g, "");
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px">
<h2 style="color:#0b2545">New inquiry – ${esc(src)}</h2>
<table style="border-collapse:collapse">${row("Name", lead.name)}${row("Phone", lead.phone)}${row("Email", lead.email)}${row("Request", lead.need)}${row("Area", lead.area)}${row("Service", lead.service)}</table>
${lead.message ? `<p style="white-space:pre-wrap;background:#f4f6fb;padding:10px;border-radius:6px">${esc(lead.message)}</p>` : ""}
${tel ? `<p><a href="tel:${esc(tel)}" style="background:#d4a017;color:#000;padding:10px 16px;border-radius:6px;text-decoration:none"><b>Call ${esc(lead.phone)}</b></a> &nbsp; <a href="https://wa.me/${esc(tel.replace(/^\+?1?/, "1"))}" style="background:#1fa855;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none"><b>WhatsApp</b></a></p>` : ""}
<h3 style="color:#0b2545;margin-top:24px">Draft quote (edit before sending)</h3>
<table style="border-collapse:collapse;width:100%">${q.map((l) => `<tr><td style="padding:4px;border-bottom:1px solid #eee">${esc(l.name)}</td><td style="padding:4px;border-bottom:1px solid #eee">× ${l.qty}</td><td style="padding:4px;border-bottom:1px solid #eee;text-align:right">${money(l.price * l.qty)}</td></tr>`).join("")}
<tr><td colspan="2" style="padding:6px 4px"><b>Estimated total</b></td><td style="padding:6px 4px;text-align:right"><b>${money(total)}</b></td></tr></table>
<p><a href="${esc(crm)}">Open the office (CRM) → Inquiries</a> to turn this into a quote and send it.</p></div>`;
    await autoReply(lead, origin).catch(() => {});
    await sendMail(`New inquiry: ${lead.name || lead.phone || "customer"}${lead.need ? " – " + lead.need : ""}${lead.service ? " – " + lead.service : ""}`, html, lead.email);
  } catch {}
}

/* ---------- automatic "we got your request" email to the customer ----------
   Goes out only when a sender address on the company's own domain is saved (verified in Resend),
   auto-reply is on, and the customer left an email. AY Security only (other companies later). */
const SERVICES = ["Security cameras & recorders", "Video intercoms & door entry", "Keypads & access control", "Fire alarms", "Speakers & PA systems", "Wi-Fi & networking"];
export function customerReplyHtml(lead, co, origin) {
  const site = (origin || "https://aysecurityny.com").replace(/\/$/, "");
  const phone = co.phone || "929-392-8260", tel = phone.replace(/[^\d]/g, "").replace(/^1?(\d{10})$/, "1$1");
  const email = co.email || "info@aysecurityny.com", web = co.web || "aysecurityny.com";
  const first = String(lead.name || "").trim().split(/\s+/)[0];
  const req = [lead.need, lead.service, lead.area].filter(Boolean).join(" · ");
  const btn = (href, label, bg, fg) => `<a href="${esc(href)}" style="display:inline-block;background:${bg};color:${fg};padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold;margin:4px 6px 4px 0">${label}</a>`;
  return `<div style="background:#eef1f7;padding:18px 0;font-family:Arial,Helvetica,sans-serif"><div style="max-width:600px;margin:0 auto;background:#fff;border-radius:10px;overflow:hidden">
<div style="background:#061330;padding:18px 22px"><img src="${site}/icons/app-192.png" alt="AY Security" width="52" height="52" style="vertical-align:middle;border-radius:10px"> <span style="color:#fff;font-size:22px;font-weight:bold;vertical-align:middle;margin-left:10px;letter-spacing:.5px">AY <span style="color:#d4b06a">SECURITY</span></span></div>
<div style="padding:24px 22px;color:#14213d;font-size:15px;line-height:1.6">
<h2 style="margin:0 0 10px;color:#061330">Thank you${first ? ", " + esc(first) : ""} – we got your request ✔</h2>
<p style="margin:0 0 12px">Your message reached our team. A specialist will call you back <b>within one business hour</b> to understand what you need and set up a free site visit.</p>
${req || lead.message ? `<div style="background:#f4f6fb;border-left:4px solid #d4b06a;border-radius:6px;padding:10px 14px;margin:14px 0"><b>Your request:</b> ${esc(req)}${lead.message ? `<div style="white-space:pre-wrap;color:#444;margin-top:4px">${esc(String(lead.message).slice(0, 600))}</div>` : ""}</div>` : ""}
<p style="margin:0 0 6px">Need us sooner? Call or message us right now:</p>
<div>${btn("tel:+" + tel, "📞 Call " + esc(phone), "#d4b06a", "#061330")}${btn("https://wa.me/" + (tel === "19293928260" ? "13477824972" : tel), "💬 WhatsApp", "#1fa855", "#fff")}</div>
<h3 style="color:#061330;margin:22px 0 6px">Who we are</h3>
<p style="margin:0 0 8px">AY Security Service LLC is a Brooklyn company for everything low-voltage, for homes, buildings, shuls and businesses in Boro Park, Flatbush, Crown Heights, Williamsburg, Monsey and Lakewood. One company sells, installs and services your system, with 20 years of hands-on experience.</p>
<p style="margin:0 0 4px">${SERVICES.map((x) => "✓ " + esc(x)).join("<br>")}</p>
<p style="margin:12px 0 0;color:#444">Free site visit and quote · 1-year warranty on installation · Service 24/6, Sunday–Friday · We speak English, Yiddish and Hebrew.</p>
</div>
<div style="border-top:3px solid #d4b06a;background:#061330;color:#cfd6e4;padding:18px 22px;font-size:13px;line-height:1.7">
<table role="presentation" style="border-collapse:collapse"><tr><td style="vertical-align:top;padding-right:14px"><img src="${site}/icons/app-192.png" alt="" width="56" height="56" style="border-radius:10px"></td><td style="color:#cfd6e4;font-size:13px;line-height:1.8">
<b style="color:#fff;font-size:15px">AY Security Service LLC</b><br>
📞 <a href="tel:+${tel}" style="color:#d4b06a;text-decoration:none">${esc(phone)}</a><br>
✉️ <a href="mailto:${esc(email)}" style="color:#d4b06a;text-decoration:none">${esc(email)}</a><br>
🌐 <a href="https://${esc(web.replace(/^https?:\/\//, ""))}" style="color:#d4b06a;text-decoration:none">${esc(web.replace(/^https?:\/\//, ""))}</a><br>
📍 Brooklyn, New York<br>
<span style="color:#8f9bb3">Sun–Thu 9am–6pm · Fri 9am–2pm · Closed Shabbos</span></td></tr></table>
<p style="margin:10px 0 0;color:#8f9bb3;font-size:11px">You received this because you contacted AY Security through our website. Just reply to this email to reach us.</p>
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
    body: JSON.stringify({ from: `AY Security <${s.from || "onboarding@resend.dev"}>`, to: [to], reply_to: co.email, subject: "We got your request – AY Security", html: customerReplyHtml(lead, co, origin) }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) return { sent: false, why: "mail service " + r.status + ": " + (await r.text()).slice(0, 200) };
  return { sent: true };
}
