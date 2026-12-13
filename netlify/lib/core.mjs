// Shared logic for the AY Security API and the scheduled camera check.
import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual, randomUUID, randomBytes, scryptSync } from "node:crypto";
import net from "node:net";
import { AsyncLocalStorage } from "node:async_hooks";

/* ---------- companies (multi-tenant) ----------
   AY Security is the main company (no prefix). Every other company keeps its data under t/<slug>/. */
export const TENANT = new AsyncLocalStorage();
export const tenant = () => TENANT.getStore()?.t || "";
export const tkey = (k) => (tenant() ? `t/${tenant()}/${k}` : k);
export const tget = (k) => store().get(tkey(k), { type: "json" });
export const tset = (k, v) => store().setJSON(tkey(k), v);

export const store = () => getStore({ name: "ay", consistency: "strong" });
export const images = () => getStore({ name: "ay-img", consistency: "strong" });

export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
export const fail = (msg, status = 400) => json({ error: msg }, status);
export const uid = () => randomUUID();
export const randKey = () => randomBytes(18).toString("base64url");
export const now = () => new Date().toISOString();

/* ---------- lists ---------- */
export async function readList(key, fallback = []) {
  const v = await tget(key);
  return Array.isArray(v) ? v : fallback;
}
export const writeList = (key, list) => tset(key, list);
export async function nextNumber(key, start = 1001) {
  const v = (await tget("counter-" + key)) || { n: start - 1 };
  v.n += 1;
  await tset("counter-" + key, v);
  return v.n;
}

/* ---------- auth ---------- */
// Admin password: either the ADMIN_PASSWORD env var (main company only), or one created on first login (stored hashed, per company).
const AUTHS = new Map();
const cur = () => AUTHS.get(tenant());
const envPw = () => (tenant() ? "" : process.env.ADMIN_PASSWORD || "");
export async function loadAuth() {
  if (envPw()) return {};
  if (!cur()?.hash) AUTHS.set(tenant(), (await tget("auth-admin")) || {});
  return cur();
}
export const adminReady = () => !!(envPw() || cur()?.hash);
const hashPw = (pw, salt) => scryptSync(String(pw), salt, 32).toString("base64url");
export async function setupAdminPassword(pw) {
  await loadAuth();
  if (adminReady()) return false;
  const salt = randKey();
  const a = { salt, hash: hashPw(pw, salt), secret: randKey() + randKey(), created: now() };
  AUTHS.set(tenant(), a);
  await tset("auth-admin", a);
  return true;
}
export function checkAdminPassword(pw) {
  if (envPw()) return safeEq(pw || "", envPw());
  if (!cur()?.hash) return false;
  return safeEq(hashPw(pw || "", cur().salt), cur().hash);
}
const secret = () => envPw()
  ? (process.env.ADMIN_SECRET || "") + "|" + envPw()
  : (process.env.ADMIN_SECRET || "") + "|" + (cur()?.secret || "") + (tenant() ? "|" + tenant() : ""); // main company keeps its original key, so existing codes keep working
const sign = (s) => createHmac("sha256", secret()).update(s).digest("base64url");
export function makeToken(role, id = "", hours = 24 * 14) {
  const payload = Buffer.from(JSON.stringify({ r: role, id, exp: Date.now() + hours * 3600e3, ...(tenant() ? { t: tenant() } : {}) })).toString("base64url");
  return payload + "." + sign(payload);
}
export function who(req) {
  if (!adminReady()) return null;
  const h = req.headers.get("authorization") || "";
  const tok = h.startsWith("Bearer ") ? h.slice(7) : "";
  const [payload, sig] = tok.split(".");
  if (!payload || !sig) return null;
  if (!safeEq(sign(payload), sig)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload, "base64url").toString());
    return p.exp > Date.now() && (p.t || "") === tenant() ? p : null;
  } catch {
    return null;
  }
}
export function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
export const pinHash = (id, pin) => sign("pin:" + id + ":" + String(pin).trim());
export const normPhone = (p) => String(p || "").replace(/\D/g, "").replace(/^1(\d{10})$/, "$1");

/* ---------- cleaning ---------- */
export const clean = (v, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : v);
export function cleanObj(o, max = 4000, depth = 0) {
  const out = {};
  for (const [k, v] of Object.entries(o || {})) {
    if (k.startsWith("_") || k === "pinHash" || k === "payKey") continue;
    if (typeof v === "string") out[k] = clean(v, max);
    else if (typeof v === "number" || typeof v === "boolean" || v === null) out[k] = v;
    else if (Array.isArray(v)) out[k] = v.slice(0, 300).map((x) => (x && typeof x === "object" ? (depth < 3 ? cleanObj(x, max, depth + 1) : {}) : clean(x, max)));
    else if (v && typeof v === "object" && depth < 3) out[k] = cleanObj(v, max, depth + 1);
  }
  return out;
}
export const strip = (o) => {
  if (!o) return o;
  const { pinHash, ...rest } = o;
  return { ...rest, hasPin: !!pinHash };
};

/* ---------- money ---------- */
export const r2 = (n) => Math.round((+n || 0) * 100) / 100;
export const docTotal = (d) => r2((d.items || []).reduce((s, i) => s + (+i.qty || 0) * (+i.price || 0), 0) + (+d.labor || 0));

/* ---------- Stripe (plain REST, no SDK) ---------- */
export const paymentsOn = () => !tenant() && !!process.env.STRIPE_SECRET_KEY;
function form(obj, prefix = "", out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") form(v, key, out);
    else out.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(v)));
  }
  return out.join("&");
}
export async function stripe(path, params) {
  const r = await fetch("https://api.stripe.com/v1/" + path, {
    method: "POST",
    headers: { authorization: "Bearer " + process.env.STRIPE_SECRET_KEY, "content-type": "application/x-www-form-urlencoded" },
    body: form(params),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message || "Stripe error");
  return j;
}
export function verifyStripe(raw, header) {
  const sec = process.env.STRIPE_WEBHOOK_SECRET;
  if (!sec || !header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  const t = parts.t, v1 = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !v1.length || Math.abs(Date.now() / 1000 - +t) > 600) return false;
  const exp = createHmac("sha256", sec).update(t + "." + raw).digest("hex");
  return v1.some((s) => safeEq(s, exp));
}

/* ---------- camera monitoring ---------- */
export function probe(host, port, ms = 5000) {
  return new Promise((resolve) => {
    if (!host || !port) return resolve(false);
    const s = net.connect({ host, port: +port });
    const done = (ok) => { s.destroy(); resolve(ok); };
    s.setTimeout(ms, () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}
export async function runMonitor() {
  const cams = await readList("cameras");
  if (!cams.length) return { checked: 0, changed: 0 };
  const results = await Promise.all(cams.map((c) => (c.paused ? null : probe(c.host, c.port))));
  const tickets = await readList("tickets");
  const alerts = await readList("alerts");
  let changed = 0;
  cams.forEach((c, i) => {
    const ok = results[i];
    if (ok === null) return;
    c.lastCheck = now();
    if (ok) c.lastSeen = c.lastCheck;
    const prev = c.status;
    // two failed checks in a row before calling it down, to avoid false alarms
    c.fails = ok ? 0 : (c.fails || 0) + 1;
    const status = ok ? "up" : c.fails >= 2 ? "down" : prev || "unknown";
    if (status !== prev) {
      c.status = status;
      changed++;
      alerts.unshift({ id: uid(), created: now(), camera: c.id, client: c.client, name: c.name, status });
      if (status === "down") {
        tickets.unshift({ id: uid(), created: now(), client: c.client, title: "Offline: " + (c.name || c.host), desc: `No answer from ${c.host}:${c.port}${c.lastSeen ? " since " + c.lastSeen.slice(0, 16).replace("T", " ") + " UTC" : ""}`, status: "open", urgent: true, source: "monitor", camera: c.id });
      }
    }
  });
  await writeList("cameras", cams);
  if (changed) {
    await writeList("tickets", tickets.slice(0, 5000));
    await writeList("alerts", alerts.slice(0, 1000));
  }
  return { checked: cams.length, changed };
}
