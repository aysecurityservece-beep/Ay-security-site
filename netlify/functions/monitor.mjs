// Runs every 10 minutes on Netlify: checks every client recorder/camera
// and opens an urgent ticket when one stops answering.
import { runMonitor } from "../lib/core.mjs";

export default async () => {
  const r = await runMonitor();
  console.log("monitor", r);
  return new Response(JSON.stringify(r));
};

export const config = { schedule: "*/10 * * * *" };
