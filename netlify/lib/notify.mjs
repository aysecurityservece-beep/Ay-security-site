// Email to the office for every new inquiry (website form, cart order, chat assistant).
// Uses Resend (free plan): API key + the office email, saved in the office under Settings.
import { tget, tset, tenant, readList } from "./core.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function mailSettings() {
  const s = (await tget("secret-mail").catch(() => null)) || {};
  const key = s.key || (tenant() ? "" : process.env.RESEND_API_KEY || "");
  return { key, to: s.to || (tenant() ? "" : process.env.OFFICE_EMAIL || ""), enabled: s.enabled !== false };
}
export async function mailStatus() {
  const s = await mailSettings();
  return { on: !!(s.key && s.to && s.enabled), to: s.to, hasKey: !!s.key, enabled: s.enabled };
}
export async function setMail(b) {
  const s = (await tget("secret-mail").catch(() => null)) || {};
  if (typeof b.key === "string" && b.key.trim()) s.key = b.key.trim();
  if (typeof b.to === "string") s.to = b.to.trim().slice(0, 200);
  if (typeof b.enabled === "boolean") s.enabled = b.enabled;
  await tset("secret-mail", s);
  return mailStatus();
}

export async function sendMail(subject, html, replyTo) {
  const s = await mailSettings();
  if (!s.key || !s.to || !s.enabled) return { sent: false, why: "not set up" };
  const brand = tenant() ? ((await tget("brand").catch(() => null)) || {}).name || "Office" : "AY Security";
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: "Bearer " + s.key, "content-type": "application/json" },
    body: JSON.stringify({ from: `${brand} <onboarding@resend.dev>`, to: [s.to], subject: subject.slice(0, 200), html: (tenant() ? "" : `<div style="background:#0b2545;padding:14px 18px;border-radius:8px 8px 0 0;font-family:Arial"><img src="${(process.env.URL || "https://aysecurityny.com")}/img/logo.jpg" alt="AY Security" width="44" height="49" style="vertical-align:middle;border-radius:6px"> <b style="color:#fff;font-size:18px;vertical-align:middle;margin-left:8px">AY Security</b> <span style="color:#d4b06a;font-size:13px;vertical-align:middle">Service LLC</span></div>`) + html, ...(replyTo && /@/.test(replyTo) ? { reply_to: replyTo } : {}) }),
    signal: AbortSignal.timeout(8000),
  });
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
    if (!st.on) return;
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
    await sendMail(`New inquiry: ${lead.name || lead.phone || "customer"}${lead.need ? " – " + lead.need : ""}${lead.service ? " – " + lead.service : ""}`, html, lead.email);
  } catch {}
}
