// Anonymous visit counter. One blob per visit (v/<day>/<id>), written again as the visit goes on, so visits never overwrite each other.
// Finished days are summed once into vd/<day>.
import { store, clean, tenant } from "./core.mjs";

const TZ = "America/New_York";
export const dayOf = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
const BOT = /bot|crawl|spider|slurp|lighthouse|headless|preview|facebookexternalhit|monitor|curl|python|node|claude|gpt|scan|wget|axios|http-client/i;
const ACTS = ["lead", "order", "chat", "call", "whatsapp"];
const MAX_NEW = 3000; // per server instance, against flooding
let made = 0;

export function source(s) {
  s = String(s || "").toLowerCase().replace(/^www\./, "");
  if (!s) return "direct";
  if (/facebook|^fb|\bfb\./.test(s)) return "facebook";
  if (/google-ads/.test(s)) return "google-ads";
  if (/^mail\./.test(s) || /email/.test(s)) return "email";
  if (/google/.test(s)) return "google";
  for (const k of ["instagram", "bing", "whatsapp", "tiktok", "yelp", "thumbtack", "youtube", "linkedin", "duckduckgo", "yahoo"]) if (s.includes(k)) return k;
  if (s === "wa.me") return "whatsapp";
  return clean(s, 60);
}
function city(req) {
  try { const g = JSON.parse(Buffer.from(req.headers.get("x-nf-geo") || "", "base64").toString("utf8")); return clean([g.city, g.subdivision?.code || g.country?.code].filter(Boolean).join(", "), 60); } catch { return ""; }
}
export async function saveVisit(req, b) {
  if (tenant() || !b || !/^[a-f0-9]{24}$/.test(b.id || "") || BOT.test(req.headers.get("user-agent") || "bot")) return;
  const t = +b.t; if (!(t > Date.now() - 864e5 && t < Date.now() + 6e5)) return;
  if (++made > MAX_NEW) return;
  const pages = (Array.isArray(b.pages) ? b.pages : []).slice(0, 30).map((p) => clean(String(p), 60)).filter((p) => /^\/[\w\-/#.]*$/.test(p));
  if (!pages.length) return;
  await store().setJSON(`v/${dayOf(t)}/${b.id}`, {
    t, s: Math.max(0, Math.min(7200, Math.round(+b.s || 0))), pages, src: source(clean(String(b.src || ""), 100)),
    acts: ACTS.filter((a) => (b.acts || []).includes?.(a)), lang: ["en", "he", "yi"].includes(b.lang) ? b.lang : "", phone: +b.w > 0 && +b.w < 800, city: city(req),
  });
}
const add = (o, k) => { if (k) o[k] = (o[k] || 0) + 1; };
function sum(day, list) {
  const r = { day, n: list.length, secs: 0, phone: 0, src: {}, pages: {}, exits: {}, acts: {}, city: {}, lang: {} };
  for (const v of list) {
    r.secs += v.s; if (v.phone) r.phone++;
    add(r.src, v.src); add(r.city, v.city); add(r.lang, v.lang); add(r.exits, v.pages[v.pages.length - 1]);
    new Set(v.pages).forEach((p) => add(r.pages, p)); v.acts.forEach((a) => add(r.acts, a));
  }
  return r;
}
async function readDay(day) {
  const { blobs } = await store().list({ prefix: `v/${day}/` });
  return (await Promise.all(blobs.map((x) => store().get(x.key, { type: "json" }).catch(() => null)))).filter(Boolean);
}
export async function visitReport(n = 14) {
  const days = [...new Set(Array.from({ length: n }, (_, i) => dayOf(Date.now() - i * 864e5)))];
  let last = [];
  const out = await Promise.all(days.map(async (d, i) => {
    if (i > 1) { const c = await store().get(`vd/${d}`, { type: "json" }); if (c) return c; }
    const l = await readDay(d), s = sum(d, l);
    if (i < 2) last.push(...l); else await store().setJSON(`vd/${d}`, s);
    return s;
  }));
  return { days: out, last: last.sort((a, b) => b.t - a.t).slice(0, 20) };
}
