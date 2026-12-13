// Telegram Bot API wrapper. TELEGRAM_BOT_TOKEN is read from the server env only.
const base = () => { const t = process.env.TELEGRAM_BOT_TOKEN; if (!t) throw new Error("TELEGRAM_BOT_TOKEN missing"); return "https://api.telegram.org/bot" + t + "/"; };
const redact = (m: string) => { const t = process.env.TELEGRAM_BOT_TOKEN; return t ? m.split(t).join("***") : m; };
export async function tg<T = any>(method: string, body: Record<string, unknown> = {}): Promise<T> {
  if (process.env.TG_DRY_RUN === "1") { console.log("[tg:" + method + "]", JSON.stringify(body).slice(0, 3000)); return { ok: true } as any; }
  try {
    const r = await fetch(base() + method, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j: any = await r.json();
    if (!j.ok) throw new Error(method + ": " + (j.description || r.status));
    return j.result as T;
  } catch (e: any) { throw new Error(redact(String(e?.message || e))); }
}
export async function send(chat_id: number, text: string, extra: Record<string, unknown> = {}) {
  const t = text.length > 4000 ? text.slice(0, 3990) + "…" : text;
  try { return await tg("sendMessage", { chat_id, text: t, parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...extra }); }
  catch (e) { console.error("send failed", chat_id, String((e as Error).message)); return null; }
}
export const typing = (chat_id: number) => tg("sendChatAction", { chat_id, action: "typing" }).catch(() => null);
export async function isAdmin(chat_id: number, user_id: number): Promise<boolean> {
  try { const m: any = await tg("getChatMember", { chat_id, user_id }); return m.status === "creator" || m.status === "administrator"; } catch { return false; }
}
export async function botVisibility(chat_id: number): Promise<{ readsAll: boolean; isAdmin: boolean }> {
  let readsAll = false, adm = false;
  try { const me: any = await tg("getMe"); readsAll = !!me.can_read_all_group_messages; const m: any = await tg("getChatMember", { chat_id, user_id: me.id }); adm = m.status === "administrator" || m.status === "creator"; } catch {}
  return { readsAll, isAdmin: adm };
}
export const COMMANDS = [
  { command: "check", description: "Risk report for a token: /check <CA>" },
  { command: "watch", description: "Watch a token for dumps: /watch <CA>" },
  { command: "unwatch", description: "Stop watching: /unwatch <CA>" },
  { command: "list", description: "List watched tokens" },
  { command: "autocheck", description: "Group admins: /autocheck on|off, report pasted CAs" },
  { command: "ca", description: "Show the pinned official CA" },
  { command: "setca", description: "Admins: pin the official CA: /setca <CA>" },
  { command: "help", description: "How to use this bot" },
];
