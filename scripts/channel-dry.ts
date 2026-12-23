// Dry-run: scan a CA and print the structured JSON + the channel post preview. Never posts.
import { loadEnv } from "./env";
async function main() {
  loadEnv(); process.env.TG_DRY_RUN = "1";
  const { scanToken } = await import("../lib/scan");
  const { renderScanPost, publishToChannel } = await import("../lib/channel");
  for (const ca of process.argv.slice(2)) {
    const s = await scanToken(ca);
    console.log(JSON.stringify({ ...s, flags: s.flags }, null, 1));
    const html = renderScanPost(s);
    console.log(html.replace(/<[^>]+>/g, ""));
    console.log(await publishToChannel(html, { dryRun: false }));
  }
}
main();
