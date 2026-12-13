import { NextRequest, NextResponse } from "next/server";
import { listKeys, getSubs } from "@/lib/store";
import { poll, alertFooter } from "@/lib/watch";
import { send } from "@/lib/telegram";
export const maxDuration = 300;
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== "Bearer " + secret) return NextResponse.json({ ok: false }, { status: 401 });
  const cas = (await listKeys("subs/")).map(k => k.replace(/^subs\//, "").replace(/\.json$/, ""));
  const stats = { watched: cas.length, alerts: 0, errors: 0 };
  const queue = [...cas];
  const worker = async () => {
    for (let ca = queue.shift(); ca; ca = queue.shift()) {
      try {
        const { alerts } = await poll(ca);
        if (alerts.length) { const chats = await getSubs(ca); for (const a of alerts) for (const c of chats) await send(c, a + alertFooter); stats.alerts += alerts.length; }
      } catch (e: any) { stats.errors++; console.error("poll failed", ca, String(e?.message || e).slice(0, 200)); }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return NextResponse.json({ ok: true, ...stats });
}
