import { NextRequest, NextResponse, after } from "next/server";
import { handleUpdate } from "@/lib/bot";
export const maxDuration = 120;
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return NextResponse.json({ ok: false }, { status: 401 });
  let update: any; try { update = await req.json(); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  // Answer Telegram immediately; do the slow data work after the response.
  after(async () => { try { await handleUpdate(update); } catch (e: any) { console.error("handleUpdate failed:", String(e?.message || e).slice(0, 300)); } });
  return NextResponse.json({ ok: true });
}
export async function GET() { return NextResponse.json({ ok: true, service: "pump-scam-alert-bot webhook" }); }
