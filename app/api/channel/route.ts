import { NextRequest, NextResponse } from "next/server";
import { scanToken } from "@/lib/scan";
import { renderScanPost, publishToChannel } from "@/lib/channel";
import { isCA } from "@/lib/util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
// POST /api/channel {"ca":"<mint>","post":false}  (Bearer SCAN_API_KEY). Preview only unless "post": true.
export async function POST(req: NextRequest) {
  const key = process.env.SCAN_API_KEY;
  if (!key || req.headers.get("authorization") !== "Bearer " + key) return NextResponse.json({ ok: false }, { status: 401 });
  let body: any = {}; try { body = await req.json(); } catch {}
  const ca = String(body.ca || "").trim();
  if (!isCA(ca)) return NextResponse.json({ ok: false, error: "ca must be a Solana address" }, { status: 400 });
  const scan = await scanToken(ca);
  if (!scan.ok) return NextResponse.json({ ok: false, error: scan.error }, { status: 422 });
  const html = renderScanPost(scan);
  const res = await publishToChannel(html, { dryRun: body.post !== true });
  return NextResponse.json({ ...res, preview: res.dryRun ? html : undefined, level: scan.level });
}
