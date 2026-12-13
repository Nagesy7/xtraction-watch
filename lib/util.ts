export const BRAND = "Xtraction Watch";
export const FOOTER = "Xtraction Watch · Data only, not financial advice. Always buy by CA.";
export const B58_RE = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;
export const isCA = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
export const esc = (s: string) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const short = (a: string, n = 4) => (a.length > 2 * n + 1 ? a.slice(0, n) + "…" + a.slice(-n) : a);
export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
export function usd(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return "n/a";
  const a = Math.abs(n);
  if (a >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return "$" + (n / 1e3).toFixed(1) + "k";
  return "$" + n.toFixed(0);
}
export const pct = (n: number | null | undefined, d = 1) => (n == null || !isFinite(n) ? "n/a" : n.toFixed(d) + "%");
export const num = (n: number | null | undefined) => (n == null ? "n/a" : Math.round(n).toLocaleString("en-US"));
export function age(ms: number | null | undefined): string {
  if (!ms) return "n/a";
  const s = Math.max(0, (Date.now() - ms) / 1000);
  if (s < 3600) return Math.round(s / 60) + "m";
  if (s < 86400) return Math.floor(s / 3600) + "h " + Math.round((s % 3600) / 60) + "m";
  return Math.floor(s / 86400) + "d " + Math.floor((s % 86400) / 3600) + "h";
}
export const solscan = (a: string) => "https://solscan.io/account/" + a;
export const solscanTx = (s: string) => "https://solscan.io/tx/" + s;
export async function fetchJson<T = any>(url: string, init: RequestInit = {}, timeoutMs = 20000): Promise<{ ok: boolean; status: number; json: T | null }> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal, cache: "no-store" });
    let json: any = null;
    try { json = await r.json(); } catch {}
    return { ok: r.ok, status: r.status, json };
  } catch { return { ok: false, status: 0, json: null }; }
  finally { clearTimeout(t); }
}
