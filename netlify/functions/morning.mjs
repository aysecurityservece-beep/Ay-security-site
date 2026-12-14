// Runs every hour on Netlify; sends the morning report email at 7:00 New York time (Sun–Fri).
import { TENANT, store } from "../lib/core.mjs";
import { morningTick } from "../lib/morning.mjs";

export default async () => {
  const origin = process.env.URL || "https://aysecurityny.com";
  const r = { main: await TENANT.run({ t: "" }, () => morningTick(origin)).catch((e) => ({ error: e.message })) };
  const reg = (await store().get("tenants", { type: "json" })) || [];
  for (const t of reg) if (!t.disabled) { try { r[t.slug] = await TENANT.run({ t: t.slug }, () => morningTick(origin, `/t/${t.slug}`)); } catch (e) { r[t.slug] = { error: e.message }; } }
  console.log("morning", JSON.stringify(r));
  return new Response(JSON.stringify(r));
};

export const config = { schedule: "0 * * * *" };
