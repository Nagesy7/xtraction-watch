import { fetchJson, sleep } from "./util";
export type Rug = any;
// RugCheck is flaky on Token-2022 and busy tokens, so retry once and fail soft (null).
export async function rugcheck(ca: string): Promise<Rug | null> {
  for (let i = 0; i < 2; i++) {
    const r = await fetchJson("https://api.rugcheck.xyz/v1/tokens/" + ca + "/report", {}, 25000);
    if (r.ok && r.json && (r.json as any).mint) return r.json;
    await sleep(1500);
  }
  return null;
}
export type Dex = { pairs: any[]; main: any | null; liqUsd: number; vol24: number; mc: number | null; createdAt: number | null; priceUsd: number | null; ch24: number | null; ch1: number | null; pairAddrs: string[] };
export async function dexscreener(ca: string): Promise<Dex> {
  const r = await fetchJson<any>("https://api.dexscreener.com/latest/dex/tokens/" + ca, {}, 15000);
  const pairs: any[] = ((r.json as any)?.pairs || []).filter((p: any) => p.chainId === "solana" && p.baseToken?.address === ca);
  pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
  const main = pairs[0] || null;
  const created = pairs.map(p => p.pairCreatedAt).filter(Boolean);
  return {
    pairs, main,
    liqUsd: pairs.reduce((s, p) => s + (p.liquidity?.usd || 0), 0),
    vol24: pairs.reduce((s, p) => s + (p.volume?.h24 || 0), 0),
    mc: main ? (main.marketCap ?? main.fdv ?? null) : null,
    createdAt: created.length ? Math.min(...created) : null,
    priceUsd: main?.priceUsd ? Number(main.priceUsd) : null,
    ch24: main?.priceChange?.h24 ?? null, ch1: main?.priceChange?.h1 ?? null,
    pairAddrs: pairs.map(p => p.pairAddress),
  };
}
