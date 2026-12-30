// AY Security API: catalog, photos, leads, CRM, invoices & payments,
// camera monitoring, inventory, reviews, client portal and technician app.
import seed from "./seed-products.json" with { type: "json" };
import photoMap from "./photo-map.json" with { type: "json" };
import {
  store, images, json, fail, uid, randKey, now, readList, writeList, nextNumber,
  makeToken, who, safeEq, pinHash, normPhone, clean, cleanObj, strip, r2, docTotal,
  paymentsOn, stripe, verifyStripe, runMonitor,
  loadAuth, adminReady, setupAdminPassword, checkAdminPassword, TENANT, tenant, tget, tset,
} from "../lib/core.mjs";
import { assist, aiStatus, setAiKey, aiLast } from "../lib/assist.mjs";
import { notifyLead, mailStatus, setMail, sendMail, autoReply } from "../lib/notify.mjs";
import { saveVisit, visitReport } from "../lib/visits.mjs";
import { buildReport, sendReport, morningSettings, setMorning } from "../lib/morning.mjs";

export const config = { path: "/api/*" };

const ADMIN_COLLECTIONS = ["leads", "clients", "tickets", "quotes", "invoices", "techs", "inventory", "moves", "reviews", "cameras", "alerts", "expenses", "orders", "chats", "calls", "devices"];
const PRODUCT_FIELDS = ["id", "cat", "brand", "name", "desc", "desc_en", "price", "cost", "code", "img", "hidden", "featured"];

function cleanProduct(p) {
  const o = {};
  for (const k of PRODUCT_FIELDS) if (k in p) o[k] = p[k];
  o.id = clean(String(o.id || "p" + Date.now().toString(36)), 60);
  for (const k of ["cat", "brand", "name", "code", "img"]) o[k] = clean(String(o[k] ?? ""), 300);
  for (const k of ["desc", "desc_en"]) o[k] = clean(String(o[k] ?? ""), 600);
  for (const k of ["price", "cost"]) o[k] = o[k] === "" || o[k] == null || isNaN(+o[k]) ? null : r2(o[k]);
  o.hidden = !!o.hidden;
  o.featured = !!o.featured;
  return o;
}
// official product photos found on supplier sites fill in any product that has no photo yet
const withPhotos = (list) => list.map((p) => (p.img || !photoMap[p.id] ? p : { ...p, img: photoMap[p.id] }));
const catalog = async () => withPhotos((await readList("products", null)) || seed.map(cleanProduct));
const origin = (req) => process.env.URL || new URL(req.url).origin;
const body = (req) => req.json().catch(() => ({}));
const pause = () => new Promise((r) => setTimeout(r, 700));


/* company details printed on quotes and invoices */
const CO_DEFAULT = { name: "AY Security Service LLC", address: "1711 43rd Street, Brooklyn, NY", phone: "929-392-8260", email: "", web: "aysecurityny.com", license: "", logo: "/img/logo.jpg", terms: "Quote valid for 30 days. 50% deposit to schedule installation, balance due on completion. Equipment carries the manufacturer warranty; workmanship warranty 1 year. Prices do not include sales tax unless shown." };
async function companyInfo() {
  const saved = (await tget("company").catch(() => null)) || {};
  if (tenant()) { const b = (await tget("brand").catch(() => null)) || {}; return { ...CO_DEFAULT, name: b.name || "", phone: b.phone || "", address: b.area || "", web: "", logo: b.logo || "", ...saved }; }
  return { ...CO_DEFAULT, ...saved };
}
/* invoice helpers */
function publicInvoice(inv, client) {
  return {
    id: inv.id, number: inv.number, created: inv.created, due: inv.due, status: inv.status,
    client: client ? { name: client.name, address: client.address } : null,
    items: (inv.items || []).map((i) => ({ name: i.name, qty: i.qty, price: i.price })),
    labor: inv.labor, total: docTotal(inv), notes: inv.notes, paidAt: inv.paidAt,
  };
}
async function invoiceCheckout(req, inv, client) {
  if (!paymentsOn()) throw new Error("payments are not set up yet");
  const total = docTotal(inv);
  if (total <= 0) throw new Error("nothing to pay");
  const base = origin(req);
  const s = await stripe("checkout/sessions", {
    mode: "payment",
    success_url: `${base}/pay/?i=${inv.id}&k=${inv.payKey}&paid=1`,
    cancel_url: `${base}/pay/?i=${inv.id}&k=${inv.payKey}`,
    customer_email: client?.email || undefined,
    line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(total * 100), product_data: { name: `AY Security invoice #${inv.number}` } } } },
    metadata: { kind: "invoice", invoice: inv.id },
    payment_intent_data: { metadata: { kind: "invoice", invoice: inv.id } },
  });
  return s.url;
}

const RESERVED = new Set(["admin", "tech", "portal", "pay", "api", "pro", "www", "ay", "aysecurity", "assets", "img", "icons", "t", "app", "login", "signup"]);
const AY_BRAND = { name: "AY Security", phone: "929-392-8260", logo: "/logo.jpg", area: "Brooklyn & Monsey, NY" };
const brand = () => TENANT.getStore()?.brand || null;
const base = () => (tenant() ? `/t/${tenant()}` : "");

// every request runs inside its company: AY Security (main) or /t/<slug>/
export default async (req) => {
  const url = new URL(req.url);
  const slug = String(req.headers.get("x-tenant") || url.searchParams.get("tenant") || "").toLowerCase().trim();
  if (!slug) return TENANT.run({ t: "" }, () => handle(req));
  const reg = (await store().get("tenants", { type: "json" })) || [];
  const t = reg.find((x) => x.slug === slug);
  if (!t) return fail("company not found", 404);
  if (t.disabled) return fail("this account is paused – contact AY Security", 403);
  return TENANT.run({ t: slug, brand: t }, () => handle(req));
};

async function handle(req) {
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  const [route, id, action] = parts;
  const method = req.method;

  try {
    await loadAuth();
    /* =================== PUBLIC =================== */
    if (route === "brand" && method === "GET") {
      const b = brand();
      return json(b ? { name: b.name, phone: b.phone || "", logo: b.logo || "", area: b.area || "", tenant: tenant() } : { ...AY_BRAND, tenant: "" });
    }
    if (route === "manifest" && method === "GET") {
      const app = url.searchParams.get("app") === "admin" ? "admin" : "tech";
      const b = brand() || AY_BRAND, root = `${base()}/${app}/`;
      const name = b.name + (app === "admin" ? " – Office" : " – Technicians");
      const icons = !tenant() ? [{ src: "/icons/app-512.png", sizes: "512x512", type: "image/png" }, { src: "/icons/app-192.png", sizes: "192x192", type: "image/png" }]
        : b.logo ? [{ src: b.logo, sizes: "512x512", type: "image/jpeg" }] : [{ src: `/api/icon?tenant=${tenant()}`, sizes: "any", type: "image/svg+xml" }];
      return new Response(JSON.stringify({ name, short_name: b.name.slice(0, 18), id: root, start_url: root, scope: root, display: "standalone", background_color: "#061330", theme_color: "#061330", icons }), { headers: { "content-type": "application/manifest+json", "cache-control": "no-store" } });
    }
    if (route === "icon" && method === "GET") {
      const b = brand() || AY_BRAND;
      const t = String(b.name || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase().replace(/[<&>"]/g, "") || "•";
      return new Response(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#0f2552"/><rect x="16" y="16" width="480" height="480" rx="84" fill="none" stroke="#d4b06a" stroke-width="16"/><text x="256" y="320" font-family="Arial,sans-serif" font-size="190" font-weight="700" fill="#e0c27e" text-anchor="middle">${t}</text></svg>`, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=3600" } });
    }
    if (route === "signup" && method === "POST" && !tenant()) {
      const b = await body(req);
      const slug = String(b.slug || "").toLowerCase().trim();
      const name = clean(b.name, 80), pw = String(b.password || "");
      if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(slug) || RESERVED.has(slug)) return fail("bad address");
      if (!name) return fail("company name required");
      if (pw.length < 8) return fail("password too short");
      const ip = (req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
      const reg = (await store().get("tenants", { type: "json" })) || [];
      if (reg.some((x) => x.slug === slug)) return fail("address taken", 409);
      const day = now().slice(0, 10);
      if (ip && reg.filter((x) => x.ip === ip && String(x.created).startsWith(day)).length >= 3) return fail("too many sign-ups today", 429);
      const t = { slug, name, owner: clean(b.owner, 80), phone: clean(b.phone, 40), email: clean(b.email, 120), area: clean(b.area, 120), created: now(), ip, plan: "trial", trialEnds: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) };
      reg.push(t);
      await store().setJSON("tenants", reg);
      const token = await TENANT.run({ t: slug, brand: t }, async () => { await loadAuth(); await setupAdminPassword(pw); return makeToken("admin"); });
      return json({ ok: true, url: `/t/${slug}/admin/`, token, slug });
    }
    if (route === "health") return json({ ok: true, admin: adminReady(), payments: paymentsOn(), ai: await aiStatus().then((a) => a.on && a.enabled), aiLast: tenant() ? undefined : await aiLast() });

    // AY Security assistant: website visitors, signed-in clients and technicians
    if (route === "assist" && method === "POST") {
      const b = await body(req);
      const w = who(req);
      const ip = (req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
      let kind = "site", client = null, tech = null, job = null;
      if (w?.r === "client") { client = (await readList("clients")).find((x) => x.id === w.id && !x.disabled); if (client) kind = "client"; }
      if (w?.r === "tech") {
        tech = (await readList("techs")).find((x) => x.id === w.id && !x.disabled);
        if (tech) {
          kind = "tech";
          if (b.job) { const [tk, cl] = await Promise.all([readList("tickets"), readList("clients")]); const t = tk.find((x) => x.id === b.job && x.tech === tech.id);
            if (t) job = { title: t.title, desc: t.desc, client: (cl.find((c) => c.id === t.client) || {}).name, kit: (t.kit || []).map((k) => k.qty + "x " + k.name).join(", ") }; }
        }
      }
      try { return json(await assist({ kind, chatId: b.chat, text: b.text, lang: ["en", "he", "yi"].includes(b.lang) ? b.lang : "en", client, tech, job, ip, brand: brand() })); }
      catch (e) { return fail(e.message, 400); }
    }

    if (route === "login" && method === "POST") {
      const b = await body(req);
      if (!id && !adminReady()) {
        if (!b.setup) return fail("no password yet", 409);
        const pw = String(b.password || "");
        if (pw.length < 8) return fail("password too short", 400);
        if (!(await setupAdminPassword(pw))) return fail("wrong password", 401);
        return json({ token: makeToken("admin") });
      }
      if (!id) {
        if (!checkAdminPassword(b.password || "")) { await pause(); return fail("wrong password", 401); }
        return json({ token: makeToken("admin") });
      }
      if (id === "tech" || id === "client") {
        const list = await readList(id === "tech" ? "techs" : "clients");
        const ph = normPhone(b.phone);
        const u = list.find((x) => ph && normPhone(x.phone) === ph && x.pinHash);
        if (!u || !safeEq(pinHash(u.id, b.pin || ""), u.pinHash) || u.disabled) { await pause(); return fail("wrong phone or code", 401); }
        return json({ token: makeToken(id, u.id, id === "tech" ? 24 * 30 : 24 * 90), name: u.name });
      }
    }

    if (route === "products" && method === "GET" && !id) {
      const all = await catalog();
      const w = who(req);
      if (w?.r === "admin") return json(all);
      return json(all.filter((p) => !p.hidden).map(({ cost, ...p }) => p), 200, { "cache-control": "public, max-age=60" });
    }

    if (route === "img" && method === "GET" && id) {
      const r = await images().getWithMetadata(id, { type: "arrayBuffer" });
      if (!r) return new Response("not found", { status: 404 });
      return new Response(r.data, { headers: { "content-type": r.metadata?.type || "image/jpeg", "cache-control": "public, max-age=31536000, immutable" } });
    }

    if (route === "reviews" && method === "GET" && !who(req)) {
      const list = (await readList("reviews")).filter((r) => r.status === "approved");
      return json(list.map((r) => ({ name: r.name, area: r.area, rating: r.rating, text: r.text, created: r.created })), 200, { "cache-control": "public, max-age=300" });
    }

    // anonymous visit counter (assets/visit.js)
    if (route === "visit" && method === "POST") { await saveVisit(req, await body(req)); return new Response(null, { status: 204 }); }

    if (route === "leads" && method === "POST") {
      const b = await body(req);
      if (!b || b.website) return json({ ok: true }); // honeypot
      const lead = cleanObj(b, 4000);
      if (!lead.name && !lead.phone) return fail("name or phone required");
      Object.assign(lead, { id: uid(), created: now(), status: "new", kind: lead.kind === "order" ? "order" : "quote" });
      const list = await readList("leads");
      // same request sent again within 2 minutes (double tap, retry): keep one lead and one set of emails
      const same = (x) => x.kind === lead.kind && String(x.phone || "") === String(lead.phone || "") && String(x.name || "") === String(lead.name || "") && String(x.message || "") === String(lead.message || "") && String(x.items || "") === String(lead.items || "");
      const dup = list.slice(0, 50).find((x) => same(x) && Date.now() - Date.parse(x.created) < 120000);
      if (dup) return json({ ok: true, id: dup.id });
      list.unshift(lead);
      await writeList("leads", list.slice(0, 5000));
      await notifyLead(lead, origin(req));
      return json({ ok: true, id: lead.id });
    }

    // shop checkout: prices come from the catalog, never from the browser
    if (route === "checkout" && method === "POST") {
      if (!paymentsOn()) return fail("payments are not set up yet", 503);
      const b = await body(req);
      const cat = await catalog();
      const lines = [];
      for (const it of (b.items || []).slice(0, 50)) {
        const p = cat.find((x) => x.id === it.id && !x.hidden);
        const qty = Math.max(1, Math.min(99, parseInt(it.qty) || 1));
        if (!p || p.price == null) return fail("some items need a price from us first");
        lines.push({ p, qty });
      }
      if (!lines.length) return fail("cart is empty");
      const lead = { id: uid(), created: now(), status: "new", kind: "order", payment: "pending", name: clean(b.name, 200), phone: clean(b.phone, 40), items: lines.map((l) => `${l.qty} x ${l.p.brand} ${l.p.name}`).join("\n"), total: r2(lines.reduce((s, l) => s + l.qty * l.p.price, 0)) };
      const leads = await readList("leads");
      leads.unshift(lead);
      await writeList("leads", leads);
      const base = origin(req);
      const li = {};
      lines.forEach((l, i) => (li[i] = { quantity: l.qty, price_data: { currency: "usd", unit_amount: Math.round(l.p.price * 100), product_data: { name: `${l.p.brand} ${l.p.name}` } } }));
      const s = await stripe("checkout/sessions", {
        mode: "payment", line_items: li, phone_number_collection: { enabled: true },
        success_url: `${base}/?paid=1#shop`, cancel_url: `${base}/#shop`,
        metadata: { kind: "order", lead: lead.id }, payment_intent_data: { metadata: { kind: "order", lead: lead.id } },
      });
      return json({ url: s.url });
    }

    // professional quote / invoice document (secret link): view, print to PDF, customer signs the quote
    if (route === "doc" && id) {
      const kind = url.searchParams.get("t") === "invoice" ? "invoices" : "quotes";
      const list = await readList(kind);
      const d = list.find((x) => x.id === id);
      const key = kind === "invoices" ? d?.payKey : d?.key;
      if (!d || !key || !safeEq(url.searchParams.get("k") || "", key)) return fail("not found", 404);
      const client = (await readList("clients")).find((c) => c.id === d.client) || {};
      if (method === "POST" && kind === "quotes") {
        const b = await body(req);
        if (d.signedAt) return fail("already signed");
        const name = clean(String(b.name || ""), 120);
        const sig = String(b.signature || "");
        if (!name || !/^data:image\/png;base64,[A-Za-z0-9+/=]{100,400000}$/.test(sig)) return fail("name and signature required");
        const k = uid() + ".png";
        await images().set(k, Buffer.from(sig.split(",")[1], "base64"), { metadata: { type: "image/png", from: "signature" } });
        Object.assign(d, { status: "approved", signedBy: name, signedAt: now(), signature: "/api/img/" + k, signedIp: req.headers.get("x-nf-client-connection-ip") || "" });
        await writeList("quotes", list);
        if (d.ticket) { const tk = await readList("tickets"); const t = tk.find((x) => x.id === d.ticket); if (t) { t.quoteApproved = { quote: d.id, number: d.number || "", by: name, at: now(), total: docTotal(d) }; (t.log = t.log || []).push({ at: now(), ev: "quote-approved", by: name }); await writeList("tickets", tk); } }
        try { const { sendMail } = await import("../lib/notify.mjs"); await sendMail(`Quote #${d.number || ""} approved by ${name}`, `<p><b>${name}</b> signed and approved quote #${d.number || ""} (${client.name || ""}) – total $${docTotal(d)}.</p><p>Open the office (CRM) → Quotes → "Turn into invoice".</p>`); } catch {}
      }
      const co = await companyInfo();
      // customer documents are in English: a line saved with the catalog's Hebrew text is shown with its English text
      const heb = /[\u0590-\u05FF]/, first = (s) => String(s || "").split(/[,·]/)[0].trim();
      const cat = (d.items || []).some((i) => i.pid && heb.test(i.name)) ? await catalog() : [];
      const enName = (i) => { const p = i.pid && heb.test(i.name) && cat.find((x) => x.id === i.pid); return p && p.desc_en && i.name === `${p.brand} ${p.name} – ${first(p.desc).slice(0, 40)}` ? `${p.brand} ${p.name} – ${first(p.desc_en)}` : i.name; };
      return json({
        kind: kind === "invoices" ? "invoice" : "quote", number: d.number || "", created: d.created, due: d.due || "", status: d.status,
        valid: kind === "quotes" ? new Date(new Date(d.created).getTime() + 30 * 864e5).toISOString().slice(0, 10) : "",
        client: { name: client.name || "", address: client.address || "", phone: client.phone || "", email: client.email || "" },
        items: (d.items || []).map((i) => ({ name: enName(i), qty: i.qty, price: i.price, img: typeof i.img === "string" && /^(\/api\/img\/|https:\/\/)/.test(i.img) ? i.img : "" })), labor: d.labor, total: docTotal(d), notes: d.notes || "",
        signedBy: d.signedBy || "", signedAt: d.signedAt || "", signature: d.signature || "", paidAt: d.paidAt || "",
        payUrl: kind === "invoices" && d.status !== "paid" ? `${base()}/pay/?i=${d.id}&k=${d.payKey}` : "",
        company: co,
      });
    }
    // invoice pay page (secret link)
    if (route === "pay" && id) {
      const invs = await readList("invoices");
      const inv = invs.find((x) => x.id === id);
      if (!inv || !safeEq(url.searchParams.get("k") || "", inv.payKey || "")) return fail("not found", 404);
      const client = (await readList("clients")).find((c) => c.id === inv.client);
      if (method === "GET") return json({ ...publicInvoice(inv, client), payments: paymentsOn() });
      if (method === "POST") {
        if (inv.status === "paid") return fail("already paid");
        return json({ url: await invoiceCheckout(req, inv, client) });
      }
    }

    // Stripe webhook
    if (route === "stripe-webhook" && method === "POST") {
      const raw = await req.text();
      if (!verifyStripe(raw, req.headers.get("stripe-signature"))) return fail("bad signature", 400);
      const ev = JSON.parse(raw);
      const o = ev.data?.object || {};
      const md = o.metadata || {};
      if (ev.type === "checkout.session.completed") {
        if (md.kind === "invoice") {
          const list = await readList("invoices");
          const inv = list.find((x) => x.id === md.invoice);
          if (inv) { inv.status = "paid"; inv.paidAt = now(); inv.stripe = o.id; await writeList("invoices", list); }
        } else if (md.kind === "order") {
          const list = await readList("leads");
          const l = list.find((x) => x.id === md.lead);
          if (l) { l.payment = "paid"; l.paidAt = now(); l.phone = l.phone || o.customer_details?.phone || ""; l.email = o.customer_details?.email || ""; l.name = l.name || o.customer_details?.name || ""; await writeList("leads", list); }
        } else if (md.kind === "subscription") {
          const list = await readList("clients");
          const c = list.find((x) => x.id === md.client);
          if (c) { c.subActive = true; c.subId = o.subscription; c.subSince = now(); await writeList("clients", list); }
        }
      }
      if (ev.type === "customer.subscription.deleted") {
        const list = await readList("clients");
        const c = list.find((x) => x.subId === o.id);
        if (c) { c.subActive = false; await writeList("clients", list); }
      }
      if (ev.type === "invoice.payment_failed") {
        const list = await readList("clients");
        const c = list.find((x) => x.subId === o.subscription);
        if (c) { c.subFailed = now(); await writeList("clients", list); }
      }
      return json({ received: true });
    }

    /* =================== SIGNED IN =================== */
    const me = who(req);
    if (!me) return fail("login required", 401);

    // uploads: admin and technicians
    if (route === "upload" && method === "POST" && (me.r === "admin" || me.r === "tech")) {
      const type = (req.headers.get("content-type") || "").split(";")[0];
      if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) return fail("image expected");
      const buf = await req.arrayBuffer();
      if (buf.byteLength > 6 * 1024 * 1024) return fail("image too large (max 6 MB)");
      const key = uid() + "." + type.split("/")[1].replace("jpeg", "jpg");
      await images().set(key, buf, { metadata: { type } });
      return json({ url: "/api/img/" + key });
    }

    // inventory scan: admin and technicians
    if (route === "scan" && method === "POST" && (me.r === "admin" || me.r === "tech")) {
      const b = await body(req);
      const code = clean(String(b.barcode || ""), 120);
      const inv = await readList("inventory");
      const item = inv.find((x) => x.barcode === code || x.sku === code);
      if (!item) return fail("not found", 404);
      const delta = parseInt(b.delta) || 0;
      if (delta) {
        let from = "main";
        const van = me.r === "tech" ? me.id : clean(b.van, 80);
        if (van && delta < 0 && (+(item.vans || {})[van] || 0) > 0) {
          const use = Math.min(-delta, +item.vans[van]);
          item.vans[van] = +item.vans[van] - use;
          item.qty = (+item.qty || 0) + delta + use;
          from = use === -delta ? "van" : "van+main";
        } else if (van && b.toVan && delta < 0) {
          item.qty = (+item.qty || 0) + delta;
          item.vans = item.vans || {}; item.vans[van] = (+item.vans[van] || 0) - delta;
          from = "to-van";
        } else item.qty = (+item.qty || 0) + delta;
        const moves = await readList("moves");
        moves.unshift({ id: uid(), created: now(), item: item.id, name: item.name, delta, from, reason: clean(b.reason, 300), ticket: clean(b.ticket, 80), client: clean(b.client, 80), by: me.r === "tech" ? me.id : (van || "admin") });
        await writeList("moves", moves.slice(0, 20000));
        await writeList("inventory", inv);
      }
      return json(item);
    }

    /* ---------- technician ---------- */
    if (me.r === "tech") {
      const techs = await readList("techs");
      const t = techs.find((x) => x.id === me.id);
      if (!t || t.disabled) return fail("login required", 401);
      if (route === "me" && !id && method === "GET") {
        const [tickets, clients] = await Promise.all([readList("tickets"), readList("clients")]);
        const jobs = tickets.filter((x) => x.tech === t.id && (x.status !== "done" || Date.now() - new Date(x.updated || x.created) < 3 * 864e5));
        const co = await companyInfo();
        const tname = (id) => (techs.find((x) => x.id === id) || {}).name || "";
        const history = (j) => tickets.filter((x) => x.client === j.client && x.id !== j.id && x.status === "done").sort((a, b) => String(b.finishedAt || b.updated || b.created).localeCompare(String(a.finishedAt || a.updated || a.created))).slice(0, 10)
          .map((x) => ({ title: x.title, at: x.finishedAt || x.updated || x.created, work: x.work || "", tech: tname(x.tech), photos: [...(x.photosBefore || []), ...(x.photos || [])].slice(0, 8) }));
        return json({
          co: { name: co.name, phone: co.phone, web: co.web, review: co.review || "" },
          me: { name: t.name, warehouse: !!t.warehouse, state: t.state || null },
          rates: { call: 150, hour: 150, ...((await tget("rates")) || {}) },
          van: (await readList("inventory")).filter((i) => +(i.vans || {})[t.id] > 0).map((i) => ({ id: i.id, name: i.name, barcode: i.barcode, qty: +i.vans[t.id] })),
          jobs: jobs.map((j) => {
            const c = clients.find((x) => x.id === j.client) || {};
            return { ...j, history: history(j), clientInfo: { name: c.name, phone: c.phone, address: c.address, equipment: c.equipment } };
          }),
          kits: t.warehouse
            ? tickets.filter((x) => x.status !== "done" && (x.kit || []).length && x.kitStatus !== "taken").map((j) => {
                const c = clients.find((x) => x.id === j.client) || {};
                const k = techs.find((x) => x.id === j.tech) || {};
                return { id: j.id, title: j.title, visit: j.visit, urgent: j.urgent, kit: j.kit, kitStatus: j.kitStatus || "", kitNote: j.kitNote || "", client: c.name || "", address: c.address || "", tech: k.name || "" };
              })
            : [],
        });
      }
      // storekeeper: tick items, mark ready, hand over (hand-over takes the items out of stock)
      if (route === "kit" && id && method === "PATCH") {
        if (!t.warehouse) return fail("not allowed", 403);
        const b = await body(req);
        const tickets = await readList("tickets");
        const j = tickets.find((x) => x.id === id);
        if (!j) return fail("not found", 404);
        if (j.kitStatus === "taken") return fail("already handed over");
        const kit = j.kit || [];
        if (Array.isArray(b.picked)) kit.forEach((it, i) => (it.picked = !!b.picked[i]));
        if ("kitNote" in b) j.kitNote = clean(b.kitNote, 1000);
        const st = ["", "preparing", "ready", "taken"].includes(b.kitStatus) ? b.kitStatus : j.kitStatus || "";
        if (st === "taken") {
          const inv = await readList("inventory");
          const moves = await readList("moves");
          for (const it of kit) {
            const item = it.inv && inv.find((x) => x.id === it.inv);
            const n = Math.max(1, parseInt(it.qty) || 1);
            if (!item) continue;
            item.qty = (+item.qty || 0) - n;
            const dest = j.tech || "";
            if (dest) { item.vans = item.vans || {}; item.vans[dest] = (+item.vans[dest] || 0) + n; }
            moves.unshift({ id: uid(), created: now(), item: item.id, name: item.name, delta: -n, reason: "ציוד לעבודה: " + clean(j.title, 200), ticket: j.id, client: j.client || "", by: dest || t.id, to: dest ? "van" : "" });
          }
          await writeList("inventory", inv);
          await writeList("moves", moves.slice(0, 20000));
          j.kitTakenAt = now();
        }
        j.kitStatus = st;
        j.kitBy = t.id;
        j.updated = now();
        await writeList("tickets", tickets);
        return json(j);
      }
      if (route === "me" && id === "checkin" && method === "POST") {
        const b = await body(req);
        t.last = { lat: +b.lat || null, lng: +b.lng || null, at: now(), job: clean(b.job, 80) };
        await writeList("techs", techs);
        return json({ ok: true });
      }
      if (route === "jobs" && id && method === "PATCH") {
        const b = cleanObj(await body(req), 8000);
        const tickets = await readList("tickets");
        const j = tickets.find((x) => x.id === id && x.tech === t.id);
        if (!j) return fail("not found", 404);
        for (const k of ["status", "work", "photos", "photosBefore", "installStatus", "signature", "signedBy"]) if (k in b) j[k] = b[k];
        if (Array.isArray(b.closeChecks)) j.closeChecks = b.closeChecks.slice(0, 20).map((x) => x === true || x === "true");
        if (b.reviewAsked) j.reviewAsked = now();
        if (b.signature) j.signedAt = now();
        if (Array.isArray(b.checksDone)) j.checksDone = b.checksDone.map((x) => x === true || x === "true");
        if (b.arrived && !b.event) b.event = "arrived";
        // time clock: on the way -> arrived -> started -> finished (time + location each)
        const EV = { travel: "travelAt", arrived: "arrivedAt", start: "startedAt", pause: "pausedAt", finish: "finishedAt" };
        if (EV[b.event]) {
          const at = now();
          j.log = (j.log || []).slice(-200);
          j.log.push({ ev: b.event, at, lat: +b.lat || null, lng: +b.lng || null, by: t.id });
          j[EV[b.event]] = at;
          if (b.event === "start" || b.event === "travel" || b.event === "arrived") { if (j.status === "open") j.status = "progress"; }
          if (b.event === "finish") {
            j.status = "done";
            // first installation finished: start the 1-year warranty clock for this client
            if (/התקנ|install/i.test(j.title || "")) { const cl = await readList("clients"); const c = cl.find((x) => x.id === j.client); if (c && !c.installed) { c.installed = at.slice(0, 10); await writeList("clients", cl); } }
          }
          if (b.lat && b.lng) t.last = { lat: +b.lat, lng: +b.lng, at, job: j.id, ev: b.event };
          t.state = { ev: b.event, at, job: j.id };
          await writeList("techs", techs);
        }
        if (j.status && !["open", "progress", "done"].includes(j.status)) j.status = "progress";
        j.updated = now();
        await writeList("tickets", tickets);
        return json(j);
      }
      if (route === "inventory" && method === "GET") return json(await readList("inventory"));
      // quote / invoice from the field: for a job assigned to this technician
      if ((route === "quotes" || route === "invoices") && method === "POST" && !id) {
        const b = cleanObj(await body(req), 4000);
        const tickets = await readList("tickets");
        const job = tickets.find((x) => x.id === b.job && x.tech === t.id);
        if (!job) return fail("not allowed", 403);
        const okImg = (u) => (typeof u === "string" && /^(\/api\/img\/[\w.-]+|https:\/\/[^\s"<>]{5,400})$/.test(u) ? u : "");
        const items = (b.items || []).slice(0, 60).map((i) => ({ name: clean(String(i.name || ""), 200), qty: Math.max(1, parseInt(i.qty) || 1), price: r2(i.price), ...(okImg(i.img) ? { img: okImg(i.img) } : {}) })).filter((i) => i.name);
        if (!items.length && !(+b.labor > 0)) return fail("add at least one line");
        const list = await readList(route);
        const doc = { id: uid(), created: now(), client: job.client, items, labor: r2(b.labor), notes: clean(b.notes, 1000), ticket: job.id, by: t.id, ...(b.phone ? { phone: clean(String(b.phone), 40) } : {}) };
        if (route === "quotes") Object.assign(doc, { status: "sent", key: randKey(), number: await nextNumber("quote", 101) });
        else Object.assign(doc, { number: await nextNumber("invoice"), payKey: randKey(), status: "unpaid", due: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10) });
        list.unshift(doc);
        await writeList(route, list);
        const client = (await readList("clients")).find((c) => c.id === job.client) || {};
        return json({ ...doc, total: docTotal(doc), client: { name: client.name, phone: client.phone }, link: route === "invoices" ? `${base()}/doc/?t=invoice&i=${doc.id}&k=${doc.payKey}` : `${base()}/doc/?t=quote&i=${doc.id}&k=${doc.key}` }, 201);
      }
      // equipment on site: technicians see and update it for clients they have a job with
      if (route === "devices") {
        const tickets = await readList("tickets");
        const mine = new Set(tickets.filter((x) => x.tech === t.id).map((x) => x.client));
        const list = await readList("devices");
        if (method === "GET") { const c = url.searchParams.get("client"); if (!mine.has(c)) return fail("not allowed", 403); return json(list.filter((d) => d.client === c)); }
        const b = cleanObj(await body(req), 3000);
        const FIELDS = ["kind", "location", "model", "ip", "user", "pass", "notes", "photo", "status"];
        if (method === "POST") {
          if (!mine.has(b.client)) return fail("not allowed", 403);
          const d = { id: uid(), created: now(), client: b.client, by: t.id };
          for (const k of FIELDS) if (k in b) d[k] = b[k];
          list.unshift(d); await writeList("devices", list); return json(d, 201);
        }
        if (method === "PATCH" && id) {
          const d = list.find((x) => x.id === id);
          if (!d || !mine.has(d.client)) return fail("not found", 404);
          for (const k of FIELDS) if (k in b) d[k] = b[k];
          d.updated = now(); d.updatedBy = t.id; await writeList("devices", list); return json(d);
        }
      }
      return fail("not allowed", 403);
    }

    /* ---------- client portal ---------- */
    if (me.r === "client") {
      const clients = await readList("clients");
      const c = clients.find((x) => x.id === me.id);
      if (!c || c.disabled) return fail("login required", 401);
      if (route === "me" && !id && method === "GET") {
        const [tickets, quotes, invoices, cameras] = await Promise.all([readList("tickets"), readList("quotes"), readList("invoices"), readList("cameras")]);
        return json({
          me: { name: c.name, phone: c.phone, address: c.address, equipment: c.equipment, subscription: c.subscription, subActive: !!c.subActive },
          tickets: tickets.filter((x) => x.client === c.id).map((x) => ({ id: x.id, created: x.created, status: x.status, visit: x.visit, title: x.title, clientTitle: x.clientTitle, clientNote: x.clientNote })),
          quotes: quotes.filter((x) => x.client === c.id && x.status !== "draft").map((q) => ({ id: q.id, created: q.created, status: q.status, items: q.items, labor: q.labor, notes: q.notes, total: docTotal(q) })),
          invoices: invoices.filter((x) => x.client === c.id).map((i) => ({ ...publicInvoice(i, c), payLink: `${base()}/pay/?i=${i.id}&k=${i.payKey}` })),
          cameras: cameras.filter((x) => x.client === c.id).map((x) => ({ name: x.name, status: x.status, lastSeen: x.lastSeen })),
          devices: (await readList("devices")).filter((x) => x.client === c.id).map((x) => ({ kind: x.kind, location: x.location, model: x.model, photo: x.photo })),
        });
      }
      if (route === "me" && id === "tickets" && method === "POST") {
        const b = await body(req);
        if (!clean(b.title)) return fail("title required");
        const list = await readList("tickets");
        const t = { id: uid(), created: now(), client: c.id, title: clean(b.title, 300), desc: clean(b.desc, 3000), status: "open", source: "portal" };
        list.unshift(t);
        await writeList("tickets", list);
        return json(t, 201);
      }
      if (route === "me" && id === "quotes" && action && method === "POST") {
        const qid = parts[3];
        const list = await readList("quotes");
        const q = list.find((x) => x.id === qid && x.client === c.id && x.status === "sent");
        if (!q) return fail("not found", 404);
        q.status = action === "approve" ? "approved" : "rejected";
        q.decidedAt = now();
        await writeList("quotes", list);
        return json({ ok: true });
      }
      if (route === "me" && id === "reviews" && method === "POST") {
        const b = await body(req);
        const rating = Math.max(1, Math.min(5, parseInt(b.rating) || 5));
        if (!clean(b.text)) return fail("text required");
        const list = await readList("reviews");
        list.unshift({ id: uid(), created: now(), client: c.id, name: clean(b.name, 80) || (c.name || "").split(" ")[0], area: clean(b.area, 80) || c.area || "", rating, text: clean(b.text, 1500), status: "pending" });
        await writeList("reviews", list);
        return json({ ok: true });
      }
      return fail("not allowed", 403);
    }

    /* =================== ADMIN =================== */
    if (me.r !== "admin") return fail("not allowed", 403);

    // supplier import (ENS Security): product list, then one photo per call
    if (route === "ens-list" && method === "POST") {
      const b = await body(req);
      const catId = parseInt(b.category, 10) || 846;
      const out = [];
      for (let page = 1; page <= 5; page++) {
        const r = await fetch(`https://enssecurity.com/wp-json/wc/store/v1/products?category=${catId}&per_page=100&page=${page}`, { headers: { accept: "application/json" } });
        if (!r.ok) { if (page === 1) return fail("supplier site did not answer (" + r.status + ")", 502); break; }
        const txt = await r.text();
        let arr; try { arr = JSON.parse(txt.slice(txt.indexOf("["))); } catch { return fail("supplier answer could not be read", 502); }
        for (const p of arr) {
          if ((p.categories || []).some((c) => c.slug === "discontinued-products")) continue;
          out.push({ sku: String(p.sku || "").trim(), name: String(p.name || ""), short: String(p.short_description || ""),
            src: (p.images && p.images[0] && p.images[0].src) || "", cats: (p.categories || []).map((c) => c.slug) });
        }
        if (arr.length < 100) break;
      }
      return json(out);
    }
    // Luminys official site: find the product photo for one model and keep a copy
    if (route === "lum-img" && method === "POST") {
      const b = await body(req);
      const model = String(b.model || "").trim();
      if (!/^[A-Za-z0-9][A-Za-z0-9\-\/]{1,40}$/.test(model)) return fail("bad model");
      const pr = await fetch("https://www.luminyscorp.com/products/" + encodeURIComponent(model), { headers: { "user-agent": "Mozilla/5.0 (AY Security catalog)" } });
      if (!pr.ok) return fail("product page not found", 404);
      const html = (await pr.text()).replace(/&amp;/g, "&").replace(/\\u0026/g, "&").replace(/\\\//g, "/");
      const urls = [...new Set(html.match(/https:\/\/datacenter\.luminyscorp\.com\/rails\/active_storage\/(?:representations|blobs)\/[^"'\s<>)\\]+?\.(?:png|jpe?g|webp)/gi) || [])];
      const M = model.toUpperCase().replace(/[-\/]/g, "\\$&");
      const exact = new RegExp("(^|[^A-Z0-9])" + M + "([^A-Z0-9]|$)");
      const nameOf = (u) => { try { return decodeURIComponent(u.split("/").pop()).toUpperCase(); } catch { return u.toUpperCase(); } };
      const mine = urls.filter((u) => exact.test(nameOf(u)));
      const pick = mine.find((u) => /web/i.test(u)) || mine[0];
      if (!pick) return fail("no photo on product page", 404);
      const r = await fetch(pick, { redirect: "follow" });
      if (!r.ok) return fail("photo not found", 404);
      const type = (r.headers.get("content-type") || "").split(";")[0];
      if (!/^image\/(jpeg|png|webp)$/.test(type)) return fail("not an image");
      const buf = await r.arrayBuffer();
      if (buf.byteLength > 6 * 1024 * 1024) return fail("image too large");
      const key = uid() + "." + type.split("/")[1].replace("jpeg", "jpg");
      await images().set(key, buf, { metadata: { type, from: "luminyscorp.com/products/" + model } });
      return json({ url: "/api/img/" + key });
    }
    // photo finder: image search for one product; the office picks the right picture
    if (route === "img-search" && method === "POST") {
      const b = await body(req);
      const q = String(b.q || "").replace(/\s+/g, " ").trim().slice(0, 120);
      if (q.length < 2) return fail("bad search");
      const r = await fetch("https://www.bing.com/images/search?form=HDRSC2&first=1&q=" + encodeURIComponent(q), {
        headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36", "accept-language": "en-US,en;q=0.9" },
      });
      if (!r.ok) return fail("search failed", 502);
      const html = await r.text();
      const un = (x) => x.replace(/&quot;/g, '"').replace(/&amp;/g, "&");
      const out = [];
      for (const m of html.matchAll(/\sm="(\{[^"]*?\})"/g)) {
        try {
          const o = JSON.parse(un(m[1]));
          if (o.murl && /^https?:\/\//.test(o.murl) && o.turl) out.push({ full: o.murl, thumb: o.turl, from: (o.purl || "").replace(/^https?:\/\/(www\.)?/, "").split("/")[0] });
        } catch {}
        if (out.length >= 8) break;
      }
      return json(out);
    }
    // keep our own copy of a picked picture (any public https image)
    if (route === "img-copy" && method === "POST") {
      const b = await body(req);
      const tryOne = async (src) => {
        let u;
        try { u = new URL(String(src || "")); } catch { return null; }
        if (!/^https?:$/.test(u.protocol) || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname) || /^\[/.test(u.hostname)) return null;
        try {
          const r = await fetch(u.href, { headers: { "user-agent": "Mozilla/5.0", accept: "image/*" }, signal: AbortSignal.timeout(9000) });
          if (!r.ok) return null;
          const type = (r.headers.get("content-type") || "").split(";")[0].trim();
          if (!/^image\/(jpeg|png|webp)$/.test(type)) return null;
          const buf = await r.arrayBuffer();
          if (!buf.byteLength || buf.byteLength > 6 * 1024 * 1024) return null;
          const key = uid() + "." + type.split("/")[1].replace("jpeg", "jpg");
          await images().set(key, buf, { metadata: { type, from: u.href.slice(0, 300) } });
          return "/api/img/" + key;
        } catch { return null; }
      };
      const url = (await tryOne(b.src)) || (await tryOne(b.thumb));
      if (!url) return fail("photo could not be copied", 422);
      return json({ url });
    }
    // manufacturer sites (Provision-ISR, Napco): find the product photo for one model and keep a copy
    if (route === "brand-img" && method === "POST") {
      const b = await body(req);
      const model = String(b.model || "").trim();
      if (!/^[A-Za-z0-9][A-Za-z0-9\-\/]{1,40}$/.test(model)) return fail("bad model");
      const SITES = {
        "Provision-ISR": { page: (m) => "https://provision-isr.com/products/" + m.toLowerCase().replace(/\//g, "-") + "/",
          pick: [/https:\/\/provision-isr\.com\/wp-content\/uploads\/Range_File_Images\/Product(?:%20| )Image\/[^"'<>\s)]+?\.(?:png|jpe?g|webp)/i] },
        "Napco": { page: (m) => "https://napcosecurity.com/products/" + m.toLowerCase().replace(/[^a-z0-9]/g, ""),
          pick: [/(?:https:\/\/napcosecurity\.com)?\/assets\/images\/h_[^"'<>\s)]+?\.(?:png|jpe?g|webp)/i,
            /(?:https:\/\/napcosecurity\.com)?\/assets\/images\/(?!logo|placeholder|icon)[^"'<>\s)]+?\.(?:png|jpe?g|webp)/i],
          base: "https://napcosecurity.com" },
      };
      const site = SITES[b.brand];
      if (!site) return fail("brand not supported");
      const pr = await fetch(site.page(model), { headers: { "user-agent": "Mozilla/5.0 (AY Security catalog)" } });
      if (!pr.ok) return fail("product page not found", 404);
      const html = (await pr.text()).replace(/&amp;/g, "&");
      const m = site.pick.map((re) => html.match(re)).find(Boolean);
      if (!m) return fail("no photo on product page", 404);
      let src = m[0].replace(/ /g, "%20");
      if (src.startsWith("/")) src = site.base + src;
      const r = await fetch(src, { redirect: "follow" });
      if (!r.ok) return fail("photo not found", 404);
      const type = (r.headers.get("content-type") || "").split(";")[0];
      if (!/^image\/(jpeg|png|webp)$/.test(type)) return fail("not an image");
      const buf = await r.arrayBuffer();
      if (buf.byteLength > 6 * 1024 * 1024) return fail("image too large");
      const key = uid() + "." + type.split("/")[1].replace("jpeg", "jpg");
      await images().set(key, buf, { metadata: { type, from: src } });
      return json({ url: "/api/img/" + key });
    }
    if (route === "ens-img" && method === "POST") {
      const b = await body(req);
      const src = String(b.src || "");
      if (!/^https:\/\/enssecurity\.com\/wp-content\/uploads\/[\w\-\/.%]+\.(webp|jpe?g|png)$/i.test(src)) return fail("bad image address");
      const sized = src.replace(/\.(webp|jpe?g|png)$/i, "-600x600.$1");
      let r = await fetch(sized);
      if (!r.ok) r = await fetch(src);
      if (!r.ok) return fail("photo not found", 404);
      const type = (r.headers.get("content-type") || "").split(";")[0];
      if (!/^image\/(jpeg|png|webp)$/.test(type)) return fail("not an image");
      const buf = await r.arrayBuffer();
      if (buf.byteLength > 6 * 1024 * 1024) return fail("image too large");
      const key = uid() + "." + type.split("/")[1].replace("jpeg", "jpg");
      await images().set(key, buf, { metadata: { type, from: src } });
      return json({ url: "/api/img/" + key });
    }

    if (route === "products") {
      let list = await catalog();
      if (method === "PUT" && !id) {
        const b = await req.json();
        if (!Array.isArray(b)) return fail("array expected");
        list = b.map(cleanProduct);
        await writeList("products", list);
        return json({ ok: true, count: list.length });
      }
      if (method === "POST") {
        const p = cleanProduct(await req.json());
        if (!p.name) return fail("name required");
        while (list.some((x) => x.id === p.id)) p.id += "x";
        list.unshift(p);
        await writeList("products", list);
        return json(p, 201);
      }
      if ((method === "PUT" || method === "PATCH") && id) {
        const i = list.findIndex((x) => x.id === id);
        if (i < 0) return fail("not found", 404);
        list[i] = cleanProduct({ ...list[i], ...(await req.json()), id });
        await writeList("products", list);
        return json(list[i]);
      }
      if (method === "DELETE" && id) {
        await writeList("products", list.filter((x) => x.id !== id));
        return json({ ok: true });
      }
    }

    if (route === "brand" && method === "POST") {
      if (!tenant()) return fail("main company brand is fixed", 400);
      const b = await body(req);
      const reg = (await store().get("tenants", { type: "json" })) || [];
      const t = reg.find((x) => x.slug === tenant());
      for (const k of ["name", "phone", "area", "logo", "email", "owner"]) if (typeof b[k] === "string") t[k] = clean(b[k], 300);
      await store().setJSON("tenants", reg);
      return json({ ok: true });
    }
    if (route === "tenants" && !tenant()) {
      const reg = (await store().get("tenants", { type: "json" })) || [];
      if (method === "PATCH" && id) {
        const t = reg.find((x) => x.slug === id);
        if (!t) return fail("not found", 404);
        const b = await body(req);
        if (typeof b.disabled === "boolean") t.disabled = b.disabled;
        if (typeof b.plan === "string") t.plan = clean(b.plan, 20);
        if (typeof b.trialEnds === "string") t.trialEnds = clean(b.trialEnds, 10);
        await store().setJSON("tenants", reg);
        return json(t);
      }
      const out = [];
      for (const t of reg) {
        const stats = await TENANT.run({ t: t.slug }, async () => ({ clients: (await readList("clients")).length, techs: (await readList("techs")).length, tickets: (await readList("tickets")).length }));
        out.push({ ...t, ip: undefined, ...stats });
      }
      return json(out);
    }
    if (route === "rates") {
      const cur = { call: 150, hour: 150, ...((await tget("rates")) || {}) };
      if (method === "POST") { const b = await body(req); for (const k of ["call", "hour"]) if (b[k] !== undefined && !isNaN(+b[k])) cur[k] = r2(b[k]); await tset("rates", cur); }
      return json(cur);
    }
    if (route === "phone-settings") {
      const cur = (await tget("secret-phone")) || {};
      if (method === "POST") { const b = await body(req); for (const k of ["sid", "token", "number"]) if (typeof b[k] === "string") cur[k] = clean(b[k], 120); await tset("secret-phone", cur); }
      return json({ number: cur.number || "", ready: !!(cur.sid && cur.token && cur.number) });
    }
    if (route === "company") {
      if (method === "POST") { const b = cleanObj(await body(req), 3000); const keep = {}; for (const k of ["name", "address", "phone", "email", "web", "license", "terms", "logo", "review"]) if (typeof b[k] === "string") keep[k] = clean(b[k], k === "terms" ? 1500 : 300); await tset("company", keep); }
      return json(await companyInfo());
    }
    if (route === "doc-link" && method === "POST") {
      const b = await body(req);
      const kind = b.kind === "invoice" ? "invoices" : "quotes";
      const list = await readList(kind);
      const d = list.find((x) => x.id === b.id);
      if (!d) return fail("not found", 404);
      let changed = false;
      if (kind === "quotes") { if (!d.key) { d.key = randKey(); changed = true; } if (!d.number) { d.number = await nextNumber("quote", 101); changed = true; } }
      else if (!d.payKey) { d.payKey = randKey(); changed = true; }
      if (changed) await writeList(kind, list);
      return json({ url: `${base()}/doc/?t=${kind === "invoices" ? "invoice" : "quote"}&i=${d.id}&k=${kind === "invoices" ? d.payKey : d.key}`, number: d.number });
    }
    if (route === "mail-settings") {
      if (method === "POST") {
        const b = await body(req);
        if (b.test) { const st = await mailStatus(); if (!st.on) return fail("email is not set up yet"); const r = await sendMail("Test – new inquiries will arrive here", "<p>✓ The office email works. Every new inquiry from the website and the chat will arrive here with a draft quote.</p>"); return r.sent ? json({ ok: true }) : fail(r.why || "send failed", 502); }
        if (b.testReply) { const r = await autoReply({ name: "Moshe Cohen", phone: "718-555-0101", need: "New system", service: "Cameras", area: "Boro Park", message: "Looking for 4 cameras for my house." }, origin(req), true); return r.sent ? json({ ok: true }) : fail(r.why || "send failed", 502); }
        try { return json(await setMail(b)); } catch (e) { return fail(e.message); }
      }
      return json(await mailStatus());
    }
    if (route === "ai-settings") {
      if (method === "POST") { const b = await body(req); await setAiKey(typeof b.key === "string" ? b.key : undefined, typeof b.enabled === "boolean" ? b.enabled : undefined); }
      return json(await aiStatus());
    }
    if (route === "visits" && method === "GET" && !tenant()) return json(await visitReport());
    if (route === "monitor" && id === "run" && method === "POST") return json(await runMonitor());
    // morning report: GET = today's summary + settings; POST {send:true} = email it now; POST {enabled} = on/off
    if (route === "morning") {
      if (method === "POST") {
        const b = await body(req);
        if (b.send) { const st = await mailStatus(); if (!st.on) return fail("email is not set up yet"); const r = await sendReport(origin(req), base()); return r.sent ? json({ ok: true }) : fail(r.why || "send failed", 502); }
        if (typeof b.enabled === "boolean") await setMorning(b);
      }
      return json({ report: await buildReport(), settings: await morningSettings(), mail: await mailStatus() });
    }

    // turn a quote into an invoice
    if (route === "invoices" && id === "from-quote" && method === "POST") {
      const b = await body(req);
      const q = (await readList("quotes")).find((x) => x.id === b.quote);
      if (!q) return fail("quote not found", 404);
      const list = await readList("invoices");
      const inv = { id: uid(), created: now(), number: await nextNumber("invoice"), client: q.client, items: q.items, labor: q.labor, notes: q.notes, quote: q.id, status: "unpaid", payKey: randKey(), due: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10) };
      list.unshift(inv);
      await writeList("invoices", list);
      return json(inv, 201);
    }

    // start a monthly monitoring subscription: returns a Stripe link to send the client
    if (route === "subscribe" && id && method === "POST") {
      if (!paymentsOn()) return fail("payments are not set up yet", 503);
      const c = (await readList("clients")).find((x) => x.id === id);
      if (!c) return fail("not found", 404);
      const amount = r2(c.subscription);
      if (amount <= 0) return fail("set the monthly amount first");
      const base = origin(req);
      const s = await stripe("checkout/sessions", {
        mode: "subscription", customer_email: c.email || undefined,
        line_items: { 0: { quantity: 1, price_data: { currency: "usd", unit_amount: Math.round(amount * 100), recurring: { interval: "month" }, product_data: { name: "AY Security camera monitoring & service" } } } },
        success_url: `${base}/portal/?sub=1`, cancel_url: `${base}/portal/`,
        metadata: { kind: "subscription", client: c.id }, subscription_data: { metadata: { kind: "subscription", client: c.id } },
      });
      return json({ url: s.url });
    }

    if (ADMIN_COLLECTIONS.includes(route)) {
      const list = await readList(route);
      const sensitive = route === "clients" || route === "techs";
      if (method === "GET") return json(sensitive ? list.map(strip) : list);
      if (method === "POST" || ((method === "PUT" || method === "PATCH") && id)) {
        const b = await body(req);
        const pin = b.pin;
        const data = cleanObj(b, 8000);
        delete data.pin;
        delete data.hasPin;
        let item;
        if (method === "POST") {
          item = { ...data, id: uid(), created: now() };
          if (route === "invoices") Object.assign(item, { number: await nextNumber("invoice"), payKey: randKey(), status: data.status || "unpaid" });
          list.unshift(item);
        } else {
          const i = list.findIndex((x) => x.id === id);
          if (i < 0) return fail("not found", 404);
          item = list[i] = { ...list[i], ...data, id, updated: now() };
        }
        if (sensitive && pin !== undefined && String(pin).trim()) {
          if (!/^\d{4,8}$/.test(String(pin).trim())) return fail("code must be 4-8 digits");
          item.pinHash = pinHash(item.id, pin);
        }
        if (route === "inventory" && item.barcode && list.some((x) => x.id !== item.id && x.barcode === item.barcode)) return fail("barcode already used");
        await writeList(route, list);
        return json(sensitive ? strip(item) : item, method === "POST" ? 201 : 200);
      }
      if (method === "DELETE" && id) {
        await writeList(route, list.filter((x) => x.id !== id));
        return json({ ok: true });
      }
    }

    return fail("unknown route", 404);
  } catch (e) {
    console.error(e);
    return fail(e.message && /Stripe|payments|nothing to pay/.test(e.message) ? e.message : "server error", 500);
  }
}
