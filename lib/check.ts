import { rugcheck, dexscreener } from "./sources";
import { getMint, topHolders, classifyOwners, countHolders, getAssetMutable, ownerBalance } from "./solana";
import { FOOTER, solscan, esc, short, usd, pct, num, age } from "./util";

export type Flag = { pts: number; text: string };
export type Report = { ok: boolean; text: string; level?: "Low" | "Elevated" | "High"; flags?: Flag[]; data?: any };

function ext(m: any, name: string) { return (m.extensions || []).find((e: any) => e.extension === name)?.state; }

export async function buildReport(ca: string): Promise<Report> {
  const [mint, rug, dex] = await Promise.all([getMint(ca).catch(() => null), rugcheck(ca).catch(() => null), dexscreener(ca).catch(() => null)]);
  if (!mint) return { ok: false, text: "❌ <code>" + esc(ca) + "</code> is not a Solana token mint (or the RPC is unreachable). Paste the token's CA.\n\n" + FOOTER };
  const supply = mint.supply;
  const flags: Flag[] = [];
  const add = (pts: number, text: string) => flags.push({ pts, text });

  // Pool / program-owned accounts to exclude from holder stats
  const poolSet = new Set<string>(dex?.pairAddrs || []);
  for (const m of rug?.markets || []) { poolSet.add(m.pubkey); if (m.liquidityAAccount?.owner) poolSet.add(m.liquidityAAccount.owner); }
  const holders = await topHolders(ca).catch(() => []);
  const cls = await classifyOwners(holders.map(h => h.owner), poolSet).catch(() => new Map());
  const real = holders.filter(h => cls.get(h.owner) === "wallet");
  const excluded = holders.filter(h => cls.get(h.owner) !== "wallet");
  const exclPct = excluded.reduce((s, h) => s + h.amount, 0) / supply * 100;
  const top1 = real[0] ? real[0].amount / supply * 100 : null;
  const top10 = real.length ? real.slice(0, 10).reduce((s, h) => s + h.amount, 0) / supply * 100 : null;

  // Holder count
  let holderCount: number | null = rug?.totalHolders ?? null, holderCap = false;
  if (holderCount == null) { try { const c = await countHolders(ca); holderCount = c.count; holderCap = c.capped; } catch {} }

  // Metadata mutability
  let mutable: boolean | null = null;
  if (mint.hasTokenMetadataExt) mutable = mint.metaUpdateAuthority != null;
  else if (typeof rug?.tokenMeta?.mutable === "boolean") mutable = rug.tokenMeta.mutable;
  else mutable = await getAssetMutable(ca);

  // Token-2022 extensions that can hurt holders
  const extLines: string[] = [];
  const pd = ext(mint, "permanentDelegate")?.delegate; if (pd) { extLines.push("permanent delegate set"); add(4, "token has a permanent delegate (can move any holder's tokens)"); }
  const tf = ext(mint, "transferFeeConfig")?.newerTransferFee; const tfBps = tf ? Number(tf.transferFeeBasisPoints) : 0;
  if (tfBps > 0) { extLines.push("transfer fee " + (tfBps / 100).toFixed(2) + "%"); if (tfBps >= 500) add(3, "transfer fee of " + (tfBps / 100).toFixed(1) + "% on every transfer"); else add(1, "transfer fee " + (tfBps / 100).toFixed(2) + "%"); }
  if (ext(mint, "transferHook")?.programId) { extLines.push("transfer hook"); add(2, "transfer-hook program attached"); }
  if (ext(mint, "defaultAccountState")?.accountState === "frozen") { extLines.push("accounts frozen by default"); add(3, "new token accounts are frozen by default"); }

  // Authorities
  if (mint.mintAuthority) add(3, "mint authority is still active (supply can be inflated)");
  if (mint.freezeAuthority) add(3, "freeze authority is still active (wallets can be frozen)");
  if (mutable) add(1, "metadata is mutable");

  // LP lock (RugCheck), weighted by USD across markets that report LP data
  let lpLocked: number | null = null, lpNote = "";
  const mk = (rug?.markets || []).filter((m: any) => m.lp && (m.lp.quoteUSD + m.lp.baseUSD) > 0);
  if (mk.length) {
    const tot = mk.reduce((s: number, m: any) => s + m.lp.quoteUSD + m.lp.baseUSD, 0);
    const locked = mk.reduce((s: number, m: any) => s + (m.lp.lpLockedPct / 100) * (m.lp.quoteUSD + m.lp.baseUSD), 0);
    lpLocked = tot > 0 ? locked / tot * 100 : null;
    const bad = mk.filter((m: any) => m.lp.lpLockedPct < 50 && (m.lp.quoteUSD + m.lp.baseUSD) > 0.15 * tot);
    if (bad.length) lpNote = " (" + bad.length + " pool(s) with unlocked LP)";
  }
  if (lpLocked != null && lpLocked < 50) add(3, "only " + lpLocked.toFixed(0) + "% of liquidity is locked or burned");
  else if (lpLocked != null && lpLocked < 90) add(1, "liquidity only " + lpLocked.toFixed(0) + "% locked or burned");

  // RugCheck risks
  const risks: any[] = rug?.risks || [];
  for (const r of risks) { if (/LP Unlocked/i.test(r.name) && lpLocked != null && lpLocked < 90) continue; if (r.level === "danger") add(2, "RugCheck danger: " + r.name); else if (r.level === "warn") add(1, "RugCheck warning: " + r.name); }
  if (rug?.rugged) add(6, "RugCheck marks this token as rugged");

  // Creator
  const creator: string | null = rug?.creator || null;
  let creatorPct: number | null = null;
  if (creator) {
    if (typeof rug?.creatorBalance === "number") creatorPct = rug.creatorBalance / 10 ** mint.decimals / supply * 100;
    else { try { creatorPct = (await ownerBalance(creator, ca)) / supply * 100; } catch {} }
  }
  if (creatorPct != null && creatorPct > 10) add(2, "creator wallet still holds " + creatorPct.toFixed(1) + "% of supply");
  else if (creatorPct != null && creatorPct > 5) add(1, "creator wallet holds " + creatorPct.toFixed(1) + "%");

  // Holder concentration (liquidity pools excluded)
  if (top1 != null && top1 > 20) add(3, "top holder (excl. pools) owns " + top1.toFixed(1) + "% of supply");
  else if (top1 != null && top1 > 10) add(1, "top holder (excl. pools) owns " + top1.toFixed(1) + "%");
  if (top10 != null && top10 > 50) add(3, "top 10 holders own " + top10.toFixed(0) + "% of supply");
  else if (top10 != null && top10 > 30) add(1, "top 10 holders own " + top10.toFixed(0) + "%");

  // Linked-wallet clusters (RugCheck insider networks)
  const nets: any[] = rug?.insiderNetworks || [];
  const clusterWallets = rug?.graphInsidersDetected ?? (nets.length ? nets.reduce((s, n) => s + n.size, 0) : null);
  const clusterHold = nets.length ? nets.reduce((s, n) => s + n.currentHolding, 0) / 10 ** mint.decimals / supply * 100 : null;
  if (clusterHold != null && clusterHold > 30) add(3, "linked-wallet clusters hold " + clusterHold.toFixed(0) + "% of supply");
  else if (clusterHold != null && clusterHold > 15) add(2, "linked-wallet clusters hold " + clusterHold.toFixed(0) + "% of supply");
  else if (clusterHold != null && clusterHold > 5) add(1, "linked-wallet clusters hold " + clusterHold.toFixed(0) + "%");
  if (clusterWallets != null && clusterWallets >= 50) add(1, clusterWallets + " wallets linked to each other (bundle/insider pattern)");

  // Market
  const liq = dex?.liqUsd ?? null;
  if (liq != null && dex!.pairs.length) { if (liq < 3000) add(2, "very thin liquidity (" + usd(liq) + ")"); else if (liq < 10000) add(1, "thin liquidity (" + usd(liq) + ")"); }
  if (dex && !dex.pairs.length) add(2, "no trading pair found on DexScreener");
  const ageMs = dex?.createdAt ?? null;
  if (ageMs && Date.now() - ageMs < 3600e3) add(2, "under 1 hour old"); else if (ageMs && Date.now() - ageMs < 86400e3) add(1, "under 24 hours old");
  if (holderCount != null && holderCount < 100) add(1, "only " + holderCount + " holders");

  const score = flags.reduce((s, f) => s + f.pts, 0);
  const level: "Low" | "Elevated" | "High" = score >= 5 ? "High" : score >= 2 ? "Elevated" : "Low";
  const reasons = [...flags].sort((a, b) => b.pts - a.pts).slice(0, 3).map(f => f.text);
  const partial: string[] = [];
  if (!rug) partial.push("RugCheck unavailable (LP lock, creator, linked-wallet and risk data missing)");
  if (!dex?.pairs.length) partial.push("no market data");

  const name = rug?.tokenMeta?.name || (ext(mint, "tokenMetadata")?.name) || dex?.main?.baseToken?.name || "Unknown";
  const sym = rug?.tokenMeta?.symbol || (ext(mint, "tokenMetadata")?.symbol) || dex?.main?.baseToken?.symbol || "?";
  const ok = (b: boolean) => (b ? "✅" : "⚠️");
  const L: string[] = [];
  L.push("🔍 <b>" + esc(name) + "</b> ($" + esc(sym) + ") · " + (mint.program === "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" ? "Token-2022" : "SPL"));
  L.push("<code>" + ca + "</code>");
  L.push("Age " + age(ageMs) + " · MC " + usd(dex?.mc) + " · Liq " + usd(liq) + " · Vol24h " + usd(dex?.vol24));
  L.push("");
  L.push("Mint authority: " + (mint.mintAuthority ? "ACTIVE ⚠️" : "revoked ✅") + " · Freeze: " + (mint.freezeAuthority ? "ACTIVE ⚠️" : "revoked ✅"));
  L.push("Metadata: " + (mutable == null ? "n/a" : mutable ? "mutable ⚠️" : "immutable ✅"));
  L.push("LP locked/burned: " + (lpLocked == null ? "n/a" : pct(lpLocked, 0) + " " + ok(lpLocked >= 90) + lpNote));
  L.push("Holders: " + (holderCount == null ? "n/a" : num(holderCount) + (holderCap ? "+" : "")));
  L.push("Top holder: " + pct(top1) + " · Top 10: " + pct(top10) + " (pools/program accounts excluded" + (excluded.length ? ", " + pct(exclPct) + " of supply" : "") + ")");
  L.push("Linked-wallet clusters: " + (clusterWallets == null ? "n/a" : (nets.length ? nets.length + " clusters, " : "") + num(clusterWallets) + " wallets" + (clusterHold != null ? " holding " + pct(clusterHold) : "")));
  L.push("Creator wallet: " + (creator ? "<a href=\"" + solscan(creator) + "\">" + short(creator) + "</a> holds " + pct(creatorPct, creatorPct != null && creatorPct < 0.1 ? 3 : 1) : "n/a"));
  if (extLines.length) L.push("Token-2022 extensions: " + extLines.join(", ") + " ⚠️");
  L.push("RugCheck score: " + (rug ? (rug.score_normalised ?? rug.score) + " (lower is safer)" : "n/a"));
  const dang = risks.filter(r => r.level === "danger" || r.level === "warn");
  if (dang.length) L.push("RugCheck risks: " + dang.slice(0, 5).map(r => (r.level === "danger" ? "🔴 " : "🟠 ") + esc(r.name)).join(", "));
  else if (rug) L.push("RugCheck risks: none flagged");
  if (partial.length) L.push("ℹ️ Partial data: " + partial.join("; "));
  L.push("");
  const icon = level === "High" ? "🔴" : level === "Elevated" ? "🟠" : "🟢";
  L.push(icon + " <b>Verdict: " + level + " risk</b>" + (reasons.length ? " — " + reasons.map(esc).join("; ") : " — no major red flags in the data checked"));
  L.push("<a href=\"https://dexscreener.com/solana/" + ca + "\">DexScreener</a> · <a href=\"https://rugcheck.xyz/tokens/" + ca + "\">RugCheck</a> · <a href=\"https://solscan.io/token/" + ca + "\">Solscan</a>");
  L.push("<i>" + FOOTER + "</i>");
  return { ok: true, text: L.join("\n"), level, flags, data: { name, sym, creator, supply, decimals: mint.decimals, liq, top1, top10, score, clusters: nets.length, clusterWallets, clusterHold, lpLocked, creatorPct, holderCount, mintRevoked: !mint.mintAuthority, freezeRevoked: !mint.freezeAuthority, ageMs, mc: dex?.mc ?? null } };
}
