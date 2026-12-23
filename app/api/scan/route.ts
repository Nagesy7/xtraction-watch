import { NextRequest, NextResponse } from "next/server";
import { scanToken } from "@/lib/scan";
import { isCA } from "@/lib/util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
// GET /api/scan?ca=<mint>  (Authorization: Bearer <SCAN_API_KEY>) -> structured JSON: insider-cluster + extraction-pattern flags.
export async function GET(req: NextRequest) {
  const key = process.env.SCAN_API_KEY;
  if (!key || req.headers.get("authorization") !== "Bearer " + key) return NextResponse.json({ ok: false }, { status: 401 });
  const ca = (req.nextUrl.searchParams.get("ca") || "").trim();
  if (!isCA(ca)) return NextResponse.json({ ok: false, error: "ca must be a Solana address" }, { status: 400 });
  return NextResponse.json(await scanToken(ca));
}
