// Morning report: one summary of the day for the office, built from the CRM data.
// Shown on the office home screen and emailed every morning at 7:00 (New York time),
// Sunday–Friday (no email on Shabbos).
import { readList, tget, tset, docTotal, r2 } from "./core.mjs";
import { sendMail, mailStatus } from "./notify.mjs";

export const TZ = "America/New_York";
const DAY = 864e5;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (n) => "$" + (+n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });

// date / hour / weekday in New York for a moment in time
export function nyParts(t = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour, weekday: p.weekday };
}
const nyDate = (iso) => (iso ? nyParts(Date.parse(iso)).date : "");

export const QUOTE_WAIT_DAYS = 3;

export async function buildReport(t = Date.now()) {
  const today = nyParts(t).date, yesterday = nyParts(t - DAY).date;
  const [leads, clients, techs, tickets, quotes, invoices, cameras] = await Promise.all(
    ["leads", "clients", "techs", "tickets", "quotes", "invoices", "cameras"].map((k) => readList(k)));
  const cName = (id) => (clients.find((c) => c.id === id) || {}).name || "";
  const tName = (id) => (techs.find((c) => c.id === id) || {}).name || "";

  const newLeads = leads.filter((l) => (l.status || "new") === "new")
    .map((l) => ({ id: l.id, name: l.name || l.phone || "", phone: l.phone || "", need: [l.need, l.service].filter(Boolean).join(" · "), created: l.created }));
  const jobsToday = tickets.filter((x) => x.status !== "done" && String(x.visit || "").slice(0, 10) === today)
    .sort((a, b) => String(a.visit).localeCompare(String(b.visit)))
    .map((x) => ({ id: x.id, time: String(x.visit).slice(11, 16), title: x.title || "", client: cName(x.client), tech: tName(x.tech) }));
  const urgent = tickets.filter((x) => x.status !== "done" && x.urgent)
    .map((x) => ({ id: x.id, title: x.title || "", client: cName(x.client) }));
  const camsDown = cameras.filter((c) => c.status === "down" && !c.paused)
    .map((c) => ({ id: c.id, name: c.name || c.host || "", client: cName(c.client) }));
  const waitingQuotes = quotes.filter((q) => q.status === "sent" && q.created && t - Date.parse(q.created) >= QUOTE_WAIT_DAYS * DAY)
    .map((q) => ({ id: q.id, number: q.number, client: cName(q.client), clientId: q.client, total: docTotal(q), days: Math.floor((t - Date.parse(q.created)) / DAY), followedUp: q.followedUp || "" }));
  const approvedToBill = quotes.filter((q) => q.status === "approved" && !invoices.some((i) => i.quote === q.id))
    .map((q) => ({ id: q.id, number: q.number, client: cName(q.client), total: docTotal(q) }));
  const unpaid = invoices.filter((i) => i.status === "unpaid");
  const overdue = unpaid.filter((i) => i.due && String(i.due).slice(0, 10) < today)
    .map((i) => ({ id: i.id, number: i.number, client: cName(i.client), total: docTotal(i), due: String(i.due).slice(0, 10) }));
  const paidYesterday = invoices.filter((i) => i.status === "paid" && nyDate(i.paidAt) === yesterday);

  return {
    date: today,
    newLeads, jobsToday, urgent, camsDown, waitingQuotes, approvedToBill, overdue,
    unpaidCount: unpaid.length, unpaidTotal: r2(unpaid.reduce((a, i) => a + docTotal(i), 0)),
    paidYesterdayCount: paidYesterday.length, paidYesterdayTotal: r2(paidYesterday.reduce((a, i) => a + docTotal(i), 0)),
  };
}

export function reportHtml(r, crmUrl) {
  const sec = (title, items, row, empty) => `<h3 style="color:#0b2545;margin:20px 0 6px">${title}</h3>` +
    (items.length ? `<table style="border-collapse:collapse;width:100%">${items.map((x) => `<tr><td style="padding:5px 4px;border-bottom:1px solid #eee">${row(x)}</td></tr>`).join("")}</table>` : `<p style="color:#888;margin:0">${empty}</p>`);
  const box = (n, label, color) => `<td style="padding:10px;text-align:center;background:#f4f6fb;border-radius:8px"><div style="font-size:22px;font-weight:bold;color:${color}">${n}</div><div style="font-size:12px;color:#555">${label}</div></td>`;
  return `<div style="font-family:Arial,sans-serif;max-width:620px">
<h2 style="color:#0b2545;margin-bottom:4px">☀️ Good morning – ${esc(r.date)}</h2>
<table style="width:100%;border-spacing:6px"><tr>${box(r.newLeads.length, "new inquiries", "#0b2545")}${box(r.jobsToday.length, "jobs today", "#0b2545")}${box(r.urgent.length + r.camsDown.length, "urgent / cameras down", r.urgent.length + r.camsDown.length ? "#c0392b" : "#0b2545")}${box(money(r.unpaidTotal), r.unpaidCount + " unpaid invoices", "#0b2545")}</tr></table>
${sec("📅 Today's jobs", r.jobsToday, (j) => `<b>${esc(j.time)}</b> ${esc(j.title)} · ${esc(j.client)}${j.tech ? " · " + esc(j.tech) : ""}`, "No visits scheduled today.")}
${sec("📥 New inquiries", r.newLeads, (l) => `<b>${esc(l.name)}</b>${l.phone ? " · " + esc(l.phone) : ""}${l.need ? " · " + esc(l.need) : ""}`, "No new inquiries.")}
${r.urgent.length || r.camsDown.length ? sec("🚨 Urgent", [...r.camsDown.map((c) => ({ t: `Camera offline: ${c.name} · ${c.client}` })), ...r.urgent.map((u) => ({ t: `${u.title} · ${u.client}` }))], (x) => esc(x.t), "") : ""}
${sec(`⏳ Quotes waiting ${QUOTE_WAIT_DAYS}+ days – follow up`, r.waitingQuotes, (q) => `#${esc(q.number)} · ${esc(q.client)} · ${money(q.total)} · ${q.days} days${q.followedUp ? " · followed up" : ""}`, "No quotes waiting.")}
${r.approvedToBill.length ? sec("✅ Approved quotes – turn into invoice", r.approvedToBill, (q) => `#${esc(q.number)} · ${esc(q.client)} · ${money(q.total)}`, "") : ""}
${r.overdue.length ? sec("⚠️ Overdue invoices", r.overdue, (i) => `#${esc(i.number)} · ${esc(i.client)} · ${money(i.total)} · due ${esc(i.due)}`, "") : ""}
<p style="margin-top:18px">💵 Paid yesterday: <b>${money(r.paidYesterdayTotal)}</b> (${r.paidYesterdayCount})</p>
<p><a href="${esc(crmUrl)}" style="background:#d4a017;color:#000;padding:10px 16px;border-radius:6px;text-decoration:none"><b>Open the office</b></a></p></div>`;
}

export async function morningSettings() {
  return { enabled: true, lastSent: "", ...((await tget("morning").catch(() => null)) || {}) };
}
export async function setMorning(b) {
  const s = await morningSettings();
  if (typeof b.enabled === "boolean") s.enabled = b.enabled;
  await tset("morning", s);
  return s;
}

export async function sendReport(origin, prefix = "", t = Date.now()) {
  const r = await buildReport(t);
  const res = await sendMail(`☀️ Morning report ${r.date}: ${r.jobsToday.length} jobs, ${r.newLeads.length} new inquiries`, reportHtml(r, (origin || "https://aysecurityny.com") + prefix + "/admin/"));
  return res;
}

// called every hour by the scheduler: sends once a day at 7:00 New York time, not on Shabbos
export async function morningTick(origin, prefix = "", t = Date.now()) {
  const { date, hour, weekday } = nyParts(t);
  if (hour !== 7 || weekday === "Sat") return { skipped: "not time" };
  const s = await morningSettings();
  if (!s.enabled) return { skipped: "off" };
  if (s.lastSent === date) return { skipped: "already sent" };
  if (!(await mailStatus()).on) return { skipped: "email not set up" };
  const res = await sendReport(origin, prefix, t);
  if (res.sent) { s.lastSent = date; await tset("morning", s); }
  return res;
}
