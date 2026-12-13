import { loadEnv } from "./env";
async function main() {
  loadEnv();
  const { buildReport } = await import("../lib/check");
  for (const ca of process.argv.slice(2)) { const t = Date.now(); const r = await buildReport(ca); console.log(r.text.replace(/<[^>]+>/g, "")); console.log("[" + (Date.now() - t) + "ms]\n"); }
}
main();
