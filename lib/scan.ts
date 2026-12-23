// Structured scan: the same neutral on-chain checks as /check, returned as JSON with flags grouped into
// insider-cluster flags and extraction-pattern flags. Reused by /api/scan and the Qubitstead channel poster.
import { buildReport, Flag } from "./check";

export type FlagKind = "insider-cluster" | "extraction-pattern" | "market";
export type ScanFlag = { kind: FlagKind; pts: number; text: string };
export type Scan = {
  ok: boolean; error?: string; ca: string; name?: string; symbol?: string;
  level?: "Low" | "Elevated" | "High"; score?: number;
  insiderCluster?: { clusters: number | null; linkedWallets: number | null; linkedHoldingPct: number | null; topHolderPct: number | null; top10Pct: number | null };
  extraction?: { mintRevoked: boolean; freezeRevoked: boolean; lpLockedPct: number | null; creatorHoldingPct: number | null };
  market?: { mc: number | null; liqUsd: number | null; holders: number | null; ageMs: number | null };
  flags?: ScanFlag[]; at: string;
};

// Insider-cluster = linked/bundled wallets and holder concentration. Market = size/age/liquidity depth.
// Everything else (authorities, LP lock, creator holdings, token-extension tricks, RugCheck risks) = extraction-pattern.
export function kindOf(text: string): FlagKind {
  if (/linked|bundle|insider|top holder|top 10 holders/i.test(text) && !/RugCheck/i.test(text)) return "insider-cluster";
  if (/liquidity is thin|thin liquidity|no trading pair|hours? old|only \d+ holders/i.test(text)) return "market";
  return "extraction-pattern";
}
export const classify = (f: Flag): ScanFlag => ({ kind: kindOf(f.text), pts: f.pts, text: f.text });

export async function scanToken(ca: string): Promise<Scan> {
  const at = new Date().toISOString();
  const r = await buildReport(ca);
  if (!r.ok || !r.data) return { ok: false, ca, error: "not a Solana token mint, or RPC unreachable", at };
  const d = r.data;
  return {
    ok: true, ca, name: d.name, symbol: d.sym, level: r.level, score: d.score,
    insiderCluster: { clusters: d.clusters ?? null, linkedWallets: d.clusterWallets ?? null, linkedHoldingPct: d.clusterHold ?? null, topHolderPct: d.top1, top10Pct: d.top10 },
    extraction: { mintRevoked: d.mintRevoked, freezeRevoked: d.freezeRevoked, lpLockedPct: d.lpLocked ?? null, creatorHoldingPct: d.creatorPct ?? null },
    market: { mc: d.mc ?? null, liqUsd: d.liq ?? null, holders: d.holderCount ?? null, ageMs: d.ageMs ?? null },
    flags: (r.flags || []).map(classify).sort((a, b) => b.pts - a.pts), at,
  };
}
