// Scheduled poll: creator sells, top-10 holder sells, LP drops, and the drip-sell pattern (top holder -> fresh wallet -> sells).
import { dexscreener, rugcheck } from "./sources";
import { getMint, topHolders, classifyOwners, ownerBalance, rpc, enhancedHistory, sigCount } from "./solana";
import { getJson, putJson, snapKey, getSubs } from "./store";
import { FOOTER, esc, short, pct, usd, solscan, solscanTx } from "./util";

export const HOLDER_DROP = 0.25;   // top-10 holder reduces bag by >= 25%
export const RECEIVER_DROP = 0.5;  // receiving fresh wallet sells >= 50% of what it holds
export const LP_DROP = 0.35;       // liquidity falls >= 35% inside the reference window
const WINDOW_MS = 6 * 3600e3;
const MAX_TRACK = 15, MAX_RECEIVERS = 15, RECEIVER_TTL = 7 * 86400e3;

type Tracked = { owner: string; ta: string; bal: number; ref: number; refAt: number };
type Receiver = { wallet: string; from: string; amt: number; ref: number; refAt: number; since: number };
export type Snap = { ca: string; sym: string; supply: number; decimals: number; creator: string | null; creatorRef: number | null; creatorRefAt: number; liqRef: number; liqRefAt: number; pools: string[]; tracked: Record<string, Tracked>; receivers: Record<string, Receiver>; t: number };

export async function baseline(ca: string): Promise<Snap | null> {
  const [mint, dex, rug] = await Promise.all([getMint(ca).catch(() => null), dexscreener(ca).catch(() => null), rugcheck(ca).catch(() => null)]);
  if (!mint) return null;
  const pools = new Set<string>(dex?.pairAddrs || []);
  for (const m of rug?.markets || []) { pools.add(m.pubkey); if (m.liquidityAAccount?.owner) pools.add(m.liquidityAAccount.owner); }
  const hs = await topHolders(ca);
  const cls = await classifyOwners(hs.map(h => h.owner), pools);
  const now = Date.now();
  const tracked: Record<string, Tracked> = {};
  for (const h of hs.filter(h => cls.get(h.owner) === "wallet").slice(0, 10)) tracked[h.owner] = { owner: h.owner, ta: h.ta, bal: h.amount, ref: h.amount, refAt: now };
  const creator: string | null = rug?.creator || null;
  let cb: number | null = null; if (creator) { try { cb = await ownerBalance(creator, ca); } catch {} }
  return { ca, sym: rug?.tokenMeta?.symbol || dex?.main?.baseToken?.symbol || "token", supply: mint.supply, decimals: mint.decimals, creator, creatorRef: cb, creatorRefAt: now, liqRef: dex?.liqUsd || 0, liqRefAt: now, pools: [...pools], tracked, receivers: {}, t: now };
}

async function trace(snap: Snap, t: Tracked, since: number): Promise<{ lines: string[]; newReceivers: Receiver[] }> {
  const hist = await enhancedHistory(t.ta, 15);
  const out = new Map<string, { amt: number; sig: string; swap: boolean }>();
  for (const tx of hist) {
    if ((tx.timestamp || 0) * 1000 < since - 120e3) continue;
    for (const tr of tx.tokenTransfers || []) {
      if (tr.mint !== snap.ca || tr.fromUserAccount !== t.owner || !tr.toUserAccount) continue;
      const k = tr.toUserAccount, c = out.get(k) || { amt: 0, sig: tx.signature, swap: false };
      c.amt += Number(tr.tokenAmount) || 0; c.swap = c.swap || tx.type === "SWAP"; out.set(k, c);
    }
  }
  const dests = [...out.keys()];
  const cls = dests.length ? await classifyOwners(dests, new Set(snap.pools)) : new Map();
  const lines: string[] = []; const newReceivers: Receiver[] = [];
  for (const [d, v] of [...out.entries()].sort((a, b) => b[1].amt - a[1].amt).slice(0, 3)) {
    const c = cls.get(d);
    if (c === "pool" || c === "program" || v.swap) lines.push("→ sold into a liquidity pool / program (<a href=\"" + solscanTx(v.sig) + "\">tx</a>)");
    else {
      let fresh = false; try { fresh = (await sigCount(d, 20)) < 20; } catch {}
      lines.push("→ sent " + pct(v.amt / snap.supply * 100, 2) + " of supply to " + (fresh ? "a <b>new wallet</b> " : "wallet ") + "<a href=\"" + solscan(d) + "\">" + short(d) + "</a> (<a href=\"" + solscanTx(v.sig) + "\">tx</a>)");
      if (fresh && !(d in snap.receivers)) newReceivers.push({ wallet: d, from: t.owner, amt: v.amt, ref: v.amt, refAt: Date.now(), since: Date.now() });
    }
  }
  return { lines, newReceivers };
}

export async function poll(ca: string): Promise<{ alerts: string[]; snap: Snap | null }> {
  const alerts: string[] = [];
  let snap = await getJson<Snap>(snapKey(ca));
  if (!snap) { snap = await baseline(ca); if (snap) await putJson(snapKey(ca), snap); return { alerts, snap }; }
  const now = Date.now();
  const tag = "<b>$" + esc(snap.sym) + "</b>";
  const head = (s: string) => "🚨 " + tag + " — " + s;

  // 1. Top-10 holders: current balances (top-20 lookup first, token-account lookup for anyone who left the top 20)
  const hs = await topHolders(ca);
  const cur = new Map(hs.map(h => [h.owner, h]));
  const missing = Object.values(snap.tracked).filter(t => !cur.has(t.owner));
  const missBal = new Map<string, number>();
  if (missing.length) {
    const r = await rpc<any>("getMultipleAccounts", [missing.map(m => m.ta), { encoding: "jsonParsed" }]);
    missing.forEach((m, i) => missBal.set(m.owner, Number(r?.value?.[i]?.data?.parsed?.info?.tokenAmount?.uiAmountString || 0)));
  }
  const pools = new Set(snap.pools);
  for (const t of Object.values(snap.tracked)) {
    const bal = cur.has(t.owner) ? cur.get(t.owner)!.amount : (missBal.get(t.owner) ?? t.bal);
    if (now - t.refAt > WINDOW_MS) { t.ref = bal; t.refAt = now; }
    if (bal > t.ref) { t.ref = bal; }
    if (t.ref > 0 && (t.ref - bal) / t.ref >= HOLDER_DROP) {
      const dropPct = (t.ref - bal) / t.ref * 100;
      const tr = await trace(snap, t, snap.t).catch(() => ({ lines: [] as string[], newReceivers: [] as Receiver[] }));
      alerts.push(head("a top-10 holder (<a href=\"" + solscan(t.owner) + "\">" + short(t.owner) + "</a>) reduced its bag by <b>" + dropPct.toFixed(0) + "%</b> (" + pct(t.ref / snap.supply * 100, 2) + " → " + pct(bal / snap.supply * 100, 2) + " of supply)." + (tr.lines.length ? "\n" + tr.lines.join("\n") : "")));
      for (const r of tr.newReceivers) if (Object.keys(snap.receivers).length < MAX_RECEIVERS) snap.receivers[r.wallet] = r;
      t.ref = bal; t.refAt = now;
    }
    t.bal = bal;
  }
  // refresh membership: add new top-10 wallets, drop ones that are now zero or pushed far out
  const cls = await classifyOwners(hs.slice(0, 15).map(h => h.owner), pools);
  for (const h of hs.filter(h => cls.get(h.owner) === "wallet").slice(0, 10)) if (!snap.tracked[h.owner] && Object.keys(snap.tracked).length < MAX_TRACK) snap.tracked[h.owner] = { owner: h.owner, ta: h.ta, bal: h.amount, ref: h.amount, refAt: now };
  for (const t of Object.values(snap.tracked)) if (t.bal <= 0 && t.ref <= 0) delete snap.tracked[t.owner];

  // 2. Drip-sell: fresh wallet that received tokens from a top-10 holder and has now sold
  for (const r of Object.values(snap.receivers)) {
    if (now - r.since > RECEIVER_TTL) { delete snap.receivers[r.wallet]; continue; }
    let bal: number; try { bal = await ownerBalance(r.wallet, ca); } catch { continue; }
    if (bal > r.ref) { r.ref = bal; }
    if (r.ref > 0 && (r.ref - bal) / r.ref >= RECEIVER_DROP) {
      alerts.push(head("<b>drip-sell pattern</b>: a new wallet (<a href=\"" + solscan(r.wallet) + "\">" + short(r.wallet) + "</a>) that received tokens from a top-10 holder (<a href=\"" + solscan(r.from) + "\">" + short(r.from) + "</a>) has now sold <b>" + ((r.ref - bal) / r.ref * 100).toFixed(0) + "%</b> (" + pct(r.ref / snap.supply * 100, 2) + " → " + pct(bal / snap.supply * 100, 2) + " of supply)."));
      r.ref = bal; r.refAt = now; if (bal <= 0) delete snap.receivers[r.wallet];
    }
  }

  // 3. Creator wallet
  if (snap.creator) {
    let cb: number | null = null; try { cb = await ownerBalance(snap.creator, ca); } catch {}
    if (cb != null) {
      if (snap.creatorRef == null) { snap.creatorRef = cb; snap.creatorRefAt = now; }
      if (now - snap.creatorRefAt > WINDOW_MS) { snap.creatorRef = cb; snap.creatorRefAt = now; }
      if (cb > snap.creatorRef) snap.creatorRef = cb;
      if (snap.creatorRef > 0 && (snap.creatorRef - cb) / snap.creatorRef >= 0.01) {
        alerts.push(head("the creator wallet (<a href=\"" + solscan(snap.creator) + "\">" + short(snap.creator) + "</a>) <b>sold or moved " + ((snap.creatorRef - cb) / snap.creatorRef * 100).toFixed(0) + "%</b> of its holding (" + pct(snap.creatorRef / snap.supply * 100, 3) + " → " + pct(cb / snap.supply * 100, 3) + " of supply)."));
        snap.creatorRef = cb; snap.creatorRefAt = now;
      }
    }
  }

  // 4. Liquidity
  const dex = await dexscreener(ca).catch(() => null);
  if (dex && dex.pairs.length) {
    if (now - snap.liqRefAt > WINDOW_MS) { snap.liqRef = dex.liqUsd; snap.liqRefAt = now; }
    if (dex.liqUsd > snap.liqRef) snap.liqRef = dex.liqUsd;
    if (snap.liqRef > 0 && (snap.liqRef - dex.liqUsd) / snap.liqRef >= LP_DROP) {
      alerts.push(head("liquidity dropped <b>" + ((snap.liqRef - dex.liqUsd) / snap.liqRef * 100).toFixed(0) + "%</b> (" + usd(snap.liqRef) + " → " + usd(dex.liqUsd) + ")" + (dex.ch1 != null ? ", price 1h " + dex.ch1.toFixed(1) + "%" : "") + ". Part of this can be price movement, check the pool."));
      snap.liqRef = dex.liqUsd; snap.liqRefAt = now;
    }
  }
  snap.t = now;
  await putJson(snapKey(ca), snap);
  return { alerts, snap };
}

export const alertFooter = "\n<i>" + FOOTER + "</i>";
export async function subscribers(ca: string) { return getSubs(ca); }
