// Server-only. Helius first (HELIUS_API_KEY from env), public RPC as fallback. The key is redacted from any error text.
import { sleep } from "./util";
const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";
const redact = (m: string) => {
  const k = process.env.HELIUS_API_KEY;
  return (k ? m.split(k).join("***") : m).replace(/api-key=[^&\s"]+/g, "api-key=***");
};
export const heliusUrl = () => (process.env.HELIUS_API_KEY ? "https://mainnet.helius-rpc.com/?api-key=" + encodeURIComponent(process.env.HELIUS_API_KEY) : null);
export async function rpc<T = any>(method: string, params: unknown, timeoutMs = 20000): Promise<T> {
  const urls = [heliusUrl(), PUBLIC_RPC].filter(Boolean) as string[];
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const url = urls[Math.min(attempt, urls.length - 1)];
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: ctl.signal, cache: "no-store" });
      const j = await r.json();
      if (j.error) throw new Error(method + ": " + JSON.stringify(j.error));
      return j.result as T;
    } catch (e: any) { last = new Error(redact(String(e?.message || e))); await sleep(700 * (attempt + 1)); }
    finally { clearTimeout(t); }
  }
  throw last;
}
export const SYSTEM = "11111111111111111111111111111111";
export const TOKEN_PROGS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
// Non-wallet owners that hold liquidity or are burn sinks (exclusion list for holder stats)
export const KNOWN_POOL_AUTH = new Set([
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1", // Raydium AMM v4 authority
  "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL", // Raydium CPMM authority
  "1nc1nerator11111111111111111111111111111111", SYSTEM,
]);
export type MintInfo = { exists: boolean; program?: string; supply: number; decimals: number; mintAuthority: string | null; freezeAuthority: string | null; extensions: any[]; metaUpdateAuthority?: string | null; hasTokenMetadataExt: boolean };
export async function getMint(ca: string): Promise<MintInfo | null> {
  const res = await rpc<any>("getAccountInfo", [ca, { encoding: "jsonParsed" }]);
  const v = res?.value;
  if (!v || !TOKEN_PROGS.includes(v.owner) || v.data?.parsed?.type !== "mint") return null;
  const info = v.data.parsed.info;
  const exts: any[] = info.extensions || [];
  const tm = exts.find(e => e.extension === "tokenMetadata");
  const dec = Number(info.decimals);
  return { exists: true, program: v.owner, supply: Number(info.supply) / 10 ** dec, decimals: dec, mintAuthority: info.mintAuthority ?? null, freezeAuthority: info.freezeAuthority ?? null, extensions: exts, hasTokenMetadataExt: !!tm, metaUpdateAuthority: tm ? tm.state?.updateAuthority ?? null : undefined };
}
export type Holder = { owner: string; ta: string; amount: number };
// Top token accounts (largest 20), aggregated by owner.
export async function topHolders(ca: string): Promise<Holder[]> {
  const big = await rpc<any>("getTokenLargestAccounts", [ca]);
  const accts: { address: string; uiAmountString: string }[] = big?.value || [];
  if (!accts.length) return [];
  const infos = await rpc<any>("getMultipleAccounts", [accts.map(a => a.address), { encoding: "jsonParsed" }]);
  const by = new Map<string, Holder>();
  (infos?.value || []).forEach((v: any, i: number) => {
    const owner = v?.data?.parsed?.info?.owner;
    if (!owner) return;
    const amt = Number(accts[i].uiAmountString);
    const cur = by.get(owner);
    if (cur) cur.amount += amt; else by.set(owner, { owner, ta: accts[i].address, amount: amt });
  });
  return [...by.values()].sort((a, b) => b.amount - a.amount);
}
export type OwnerClass = "wallet" | "pool" | "program" | "burn";
export async function classifyOwners(owners: string[], poolSet: Set<string>): Promise<Map<string, OwnerClass>> {
  const out = new Map<string, OwnerClass>();
  const need: string[] = [];
  for (const o of owners) {
    if (o.startsWith("1nc1nerator") || o === SYSTEM) out.set(o, "burn");
    else if (poolSet.has(o) || KNOWN_POOL_AUTH.has(o)) out.set(o, "pool");
    else need.push(o);
  }
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    const r = await rpc<any>("getMultipleAccounts", [chunk, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
    (r?.value || []).forEach((v: any, j: number) => out.set(chunk[j], v && v.owner !== SYSTEM ? "program" : "wallet"));
  }
  return out;
}
// Total token balance of an owner for a mint (all its token accounts)
export async function ownerBalance(owner: string, mint: string): Promise<number> {
  const r = await rpc<any>("getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed" }]);
  let t = 0;
  for (const a of r?.value || []) t += Number(a.account?.data?.parsed?.info?.tokenAmount?.uiAmountString || 0);
  return t;
}
// Holder count: RugCheck gives it when up; otherwise page Helius DAS getTokenAccounts (capped).
export async function countHolders(ca: string, maxPages = 5): Promise<{ count: number; capped: boolean }> {
  const owners = new Set<string>();
  let cursor: string | undefined;
  for (let p = 0; p < maxPages; p++) {
    const r = await rpc<any>("getTokenAccounts", { mint: ca, limit: 1000, ...(cursor ? { cursor } : {}) }, 25000);
    for (const a of r?.token_accounts || []) if (Number(a.amount) > 0) owners.add(a.owner);
    cursor = r?.cursor;
    if (!cursor || (r?.token_accounts || []).length < 1000) return { count: owners.size, capped: false };
  }
  return { count: owners.size, capped: true };
}
export async function getAssetMutable(ca: string): Promise<boolean | null> {
  try { const r = await rpc<any>("getAsset", { id: ca }); return typeof r?.mutable === "boolean" ? r.mutable : null; } catch { return null; }
}
export async function sigCount(addr: string, cap = 20): Promise<number> {
  const r = await rpc<any[]>("getSignaturesForAddress", [addr, { limit: cap }]);
  return r?.length ?? 0;
}
// Helius enhanced transaction history for an address (token account or wallet)
export async function enhancedHistory(addr: string, limit = 15): Promise<any[]> {
  const key = process.env.HELIUS_API_KEY; if (!key) return [];
  try {
    const r = await fetch("https://api.helius.xyz/v0/addresses/" + addr + "/transactions?api-key=" + encodeURIComponent(key) + "&limit=" + limit, { cache: "no-store" });
    const j = await r.json(); return Array.isArray(j) ? j : [];
  } catch { return []; }
}
