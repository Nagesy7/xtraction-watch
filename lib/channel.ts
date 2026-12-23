// Publishes Xtraction Watch output to the Qubitstead announcements channel using the Qubitstead_bot token.
// Server-only env: QUBITSTEAD_TG_BOT_TOKEN, QUBITSTEAD_CHANNEL_ID. Nothing here ever logs the token.
import { Scan } from "./scan";
import { esc, pct, usd, num, age, FOOTER } from "./util";

const token = () => process.env.QUBITSTEAD_TG_BOT_TOKEN || "";
export const channelId = () => process.env.QUBITSTEAD_CHANNEL_ID || "";
const BLOCK = /kibble/i; // never publish output that mentions this token

export function renderScanPost(s: Scan): string {
  if (!s.ok) return "";
  const icon = s.level === "High" ? "🔴" : s.level === "Elevated" ? "🟠" : "🟢";
  const ic = s.insiderCluster!, ex = s.extraction!, m = s.market!;
  const fl = (k: string) => (s.flags || []).filter(f => f.kind === k).slice(0, 3).map(f => "• " + esc(f.text));
  const L: string[] = [];
  L.push("🛡 <b>Xtraction Watch scan</b> · " + esc(s.name || "Unknown") + " ($" + esc(s.symbol || "?") + ")");
  L.push("<code>" + s.ca + "</code>");
  L.push("Age " + age(m.ageMs) + " · MC " + usd(m.mc) + " · Liq " + usd(m.liqUsd) + " · Holders " + num(m.holders));
  L.push("");
  L.push("<b>Insider-cluster flags</b>");
  L.push("Linked wallets: " + (ic.linkedWallets == null ? "n/a" : num(ic.linkedWallets) + " in " + (ic.clusters ?? 0) + " clusters, holding " + pct(ic.linkedHoldingPct)) + " · Top holder " + pct(ic.topHolderPct) + " · Top 10 " + pct(ic.top10Pct));
  L.push(...(fl("insider-cluster").length ? fl("insider-cluster") : ["• none flagged"]));
  L.push("");
  L.push("<b>Extraction-pattern flags</b>");
  L.push("Mint " + (ex.mintRevoked ? "revoked ✅" : "ACTIVE ⚠️") + " · Freeze " + (ex.freezeRevoked ? "revoked ✅" : "ACTIVE ⚠️") + " · LP locked/burned " + pct(ex.lpLockedPct, 0) + " · Creator holds " + pct(ex.creatorHoldingPct));
  L.push(...(fl("extraction-pattern").length ? fl("extraction-pattern") : ["• none flagged"]));
  L.push("");
  L.push(icon + " <b>" + s.level + " risk</b> · <a href=\"https://dexscreener.com/solana/" + s.ca + "\">DexScreener</a> · <a href=\"https://rugcheck.xyz/tokens/" + s.ca + "\">RugCheck</a>");
  L.push("<i>" + FOOTER + " Unofficial scan of public on-chain data.</i>");
  return L.join("\n");
}

export type PublishResult = { ok: boolean; dryRun: boolean; reason?: string; messageId?: number };
// Dry-run unless explicitly told otherwise AND TG_DRY_RUN is not "1".
export async function publishToChannel(html: string, opts: { dryRun?: boolean } = {}): Promise<PublishResult> {
  const dry = opts.dryRun !== false || process.env.TG_DRY_RUN === "1";
  if (BLOCK.test(html)) return { ok: false, dryRun: dry, reason: "blocked by content rule" };
  if (dry) return { ok: true, dryRun: true };
  const t = token(), chat = channelId();
  if (!t || !chat) return { ok: false, dryRun: false, reason: "QUBITSTEAD_TG_BOT_TOKEN or QUBITSTEAD_CHANNEL_ID not set" };
  try {
    const r = await fetch("https://api.telegram.org/bot" + t + "/sendMessage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text: html.slice(0, 4000), parse_mode: "HTML", link_preview_options: { is_disabled: true } }) });
    const j: any = await r.json();
    return j.ok ? { ok: true, dryRun: false, messageId: j.result?.message_id } : { ok: false, dryRun: false, reason: String(j.description || r.status).split(t).join("***") };
  } catch (e: any) { return { ok: false, dryRun: false, reason: String(e?.message || e).split(t).join("***") }; }
}
