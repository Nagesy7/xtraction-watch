// Auto-check: pasted contract addresses get the same report as /check.
import { B58_RE } from "./util";
export const CA_COOLDOWN_MS = 10 * 60e3;      // 1 report per CA per chat per 10 min
export const USER_MIN_GAP_MS = 6e3;           // at least 6 s between a user's auto reports
export const USER_MAX_PER_WINDOW = 5;         // at most 5 auto reports per user per 10 min
const USER_WINDOW_MS = 10 * 60e3;
const MAX_CANDIDATES = 3;

// Per-instance memory (serverless instances are reused, so this covers bursts; not shared across instances).
const caSeen = new Map<string, number>();
const userHits = new Map<number, number[]>();

export function candidates(text: string): string[] {
  const out: string[] = [];
  for (const c of text.match(B58_RE) || []) if (c.length >= 32 && !out.includes(c)) out.push(c);
  return out.slice(0, MAX_CANDIDATES);
}
export function caOnCooldown(chat: number, ca: string, now = Date.now()): boolean {
  const t = caSeen.get(chat + ":" + ca); return !!t && now - t < CA_COOLDOWN_MS;
}
export function userLimited(uid: number, now = Date.now()): boolean {
  const hits = (userHits.get(uid) || []).filter(t => now - t < USER_WINDOW_MS);
  userHits.set(uid, hits);
  if (hits.length >= USER_MAX_PER_WINDOW) return true;
  return hits.length > 0 && now - hits[hits.length - 1] < USER_MIN_GAP_MS;
}
export function markAuto(chat: number, uid: number, ca: string, now = Date.now()) {
  caSeen.set(chat + ":" + ca, now);
  userHits.set(uid, [...(userHits.get(uid) || []), now]);
  if (caSeen.size > 5000) for (const [k, t] of caSeen) if (now - t > CA_COOLDOWN_MS) caSeen.delete(k);
}
