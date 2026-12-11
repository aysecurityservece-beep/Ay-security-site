// Runs every 10 minutes on Netlify: checks every client recorder/camera
// and opens an urgent ticket when one stops answering.
import { runMonitor, TENANT, store } from "../lib/core.mjs";

export default async () => {
  const r = { main: await TENANT.run({ t: "" }, () => runMonitor()) };
  const reg = (await store().get("tenants", { type: "json" })) || [];
  for (const t of reg) if (!t.disabled) { try { r[t.slug] = await TENANT.run({ t: t.slug }, () => runMonitor()); } catch (e) { r[t.slug] = { error: e.message }; } }
  console.log("monitor", JSON.stringify(r));
  return new Response(JSON.stringify(r));
};

export const config = { schedule: "*/10 * * * *" };
