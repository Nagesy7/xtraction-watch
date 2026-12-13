// Tiny JSON store on Vercel Blob (private store). Each key is its own blob so webhook writes and cron writes never share a file.
import { put, get, list, del } from "@vercel/blob";
const PREFIX = process.env.STORE_PREFIX || "";
const mem = new Map<string, any>(); // used only when STORE_MEMORY=1 (local tests)
const useMem = () => process.env.STORE_MEMORY === "1";
export async function getJson<T>(key: string): Promise<T | null> {
  if (useMem()) return mem.has(key) ? structuredClone(mem.get(key)) : null;
  try {
    const r = await get(PREFIX + key, { access: "private", useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return JSON.parse(await new Response(r.stream).text()) as T;
  } catch { return null; }
}
export async function putJson(key: string, value: unknown): Promise<void> {
  if (useMem()) { mem.set(key, structuredClone(value)); return; }
  await put(PREFIX + key, JSON.stringify(value), { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
}
export async function delKey(key: string): Promise<void> {
  if (useMem()) { mem.delete(key); return; }
  try { await del(PREFIX + key); } catch {}
}
export async function listKeys(prefix: string): Promise<string[]> {
  if (useMem()) return [...mem.keys()].filter(k => k.startsWith(prefix));
  const out: string[] = []; let cursor: string | undefined;
  do { const r: any = await list({ prefix: PREFIX + prefix, cursor, limit: 1000 }); for (const b of r.blobs) out.push(b.pathname.slice(PREFIX.length)); cursor = r.hasMore ? r.cursor : undefined; } while (cursor);
  return out;
}
// Per-chat settings and watch subscriptions
export type ChatCfg = { id: number; officialCa?: string; watches: string[]; autocheck?: boolean };
export const chatKey = (id: number) => "chat/" + id + ".json";
export const subsKey = (ca: string) => "subs/" + ca + ".json";
export const snapKey = (ca: string) => "snap/" + ca + ".json";
export async function getChat(id: number): Promise<ChatCfg> { return (await getJson<ChatCfg>(chatKey(id))) || { id, watches: [] }; }
export const saveChat = (c: ChatCfg) => putJson(chatKey(c.id), c);
export async function getSubs(ca: string): Promise<number[]> { return (await getJson<number[]>(subsKey(ca))) || []; }
export async function addSub(ca: string, chat: number) { const s = await getSubs(ca); if (!s.includes(chat)) await putJson(subsKey(ca), [...s, chat]); }
export async function removeSub(ca: string, chat: number) {
  const s = (await getSubs(ca)).filter(c => c !== chat);
  if (s.length) await putJson(subsKey(ca), s); else { await delKey(subsKey(ca)); await delKey(snapKey(ca)); }
}
