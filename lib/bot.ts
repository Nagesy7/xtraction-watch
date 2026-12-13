import { buildReport } from "./check";
import { baseline } from "./watch";
import { getChat, saveChat, addSub, removeSub, getJson, snapKey } from "./store";
import { send, typing, isAdmin, botVisibility } from "./telegram";
import { candidates, caOnCooldown, userLimited, markAuto } from "./autocheck";
import { inspect, warnText } from "./guard";
import { getMint } from "./solana";
import { FOOTER, esc, isCA, short } from "./util";

export const MAX_WATCH = 5;
const lastWarn = new Map<number, number>();
const lastCheck = new Map<number, number>();

const HELP = [
  "<b>🛡 Xtraction Watch</b>",
  "Neutral on-chain data on Solana and pump.fun style tokens: rugs, dev dumps, linked-wallet clusters, drip-selling and fake relaunch scams. No names, just wallets and numbers.",
  "",
  "<b>Commands</b>",
  "/check &lt;CA&gt; — risk report (authorities, LP lock, holders, linked wallets, creator, verdict)",
  "/watch &lt;CA&gt; — alerts on creator sells, top-10 holder sells over 25%, LP drops, drip-sell pattern (up to " + MAX_WATCH + " per chat)",
  "/unwatch &lt;CA&gt; · /list",
  "/setca &lt;CA&gt; — group admins pin the official CA · /ca shows it",
  "/autocheck on|off — group admins: reply with a report whenever someone pastes a CA (off by default). In private chat, pasting a CA always gets a report.",
  "",
  "<b>In groups</b>: make me an admin (or turn off privacy mode in BotFather → Bot Settings → Group Privacy) so I can see plain messages. That is needed for autocheck and for the scam warnings. I reply with a warning to \"relaunch / migrate / send your tokens / airdrop claim\" links and to other CAs than the pinned one.",
  "Auto-check limits: 1 CA per message, the same CA at most once per 10 minutes in a chat, and a light per-person limit. Wallet addresses are ignored.",
  "In groups, /watch, /unwatch, /setca and /autocheck are admin-only.",
  "",
  "<i>" + FOOTER + "</i>",
].join("\n");

function parse(msg: any): { cmd: string | null; arg: string } {
  const text: string = msg.text || "";
  const m = text.match(/^\/([a-zA-Z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/);
  if (!m) return { cmd: null, arg: "" };
  return { cmd: m[1].toLowerCase(), arg: (m[2] || "").trim().split(/\s+/)[0] || "" };
}

export async function handleUpdate(u: any): Promise<void> {
  const msg = u.message;
  if (!msg || !msg.chat || msg.from?.is_bot) return;
  const chat = msg.chat.id as number, isGroup = msg.chat.type !== "private";
  const reply = (t: string) => send(chat, t, { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true } });
  const { cmd, arg } = parse(msg);

  if (!cmd) { await plainMessage(msg, chat, isGroup, reply); return; }
  const needAdmin = async () => { if (!isGroup) return true; if (msg.from && await isAdmin(chat, msg.from.id)) return true; await reply("Only group admins can do that."); return false; };

  switch (cmd) {
    case "start": case "help": await reply(HELP); return;
    case "check": {
      if (!isCA(arg)) { await reply("Usage: /check &lt;token CA&gt;\n\n<i>" + FOOTER + "</i>"); return; }
      const uid = msg.from?.id || chat;
      if (Date.now() - (lastCheck.get(uid) || 0) < 8000) { await reply("One check at a time, give me a few seconds."); return; }
      lastCheck.set(uid, Date.now());
      await typing(chat);
      const rep = await buildReport(arg);
      await reply(rep.text); return;
    }
    case "watch": {
      if (!isCA(arg)) { await reply("Usage: /watch &lt;token CA&gt;"); return; }
      if (!(await needAdmin())) return;
      const cfg = await getChat(chat);
      if (cfg.watches.includes(arg)) { await reply("Already watching <code>" + arg + "</code>."); return; }
      if (cfg.watches.length >= MAX_WATCH) { await reply("This chat is watching " + MAX_WATCH + " tokens already (the limit). /unwatch one first."); return; }
      if (!(await getMint(arg).catch(() => null))) { await reply("That doesn't look like a Solana token mint."); return; }
      await typing(chat);
      const existing = await getJson(snapKey(arg));
      let sym = (existing as any)?.sym, hasCreator = !!(existing as any)?.creator;
      if (!existing) {
        const b = await baseline(arg);
        if (!b) { await reply("Couldn't read that token right now, try again in a minute."); return; }
        const { putJson } = await import("./store"); await putJson(snapKey(arg), b); sym = b.sym; hasCreator = !!b.creator;
      }
      cfg.watches.push(arg); await saveChat(cfg); await addSub(arg, chat);
      await reply("👁 Watching <b>$" + esc(sym || "token") + "</b> (<code>" + arg + "</code>). Polled every 5 minutes. I'll alert on: creator wallet sells, a top-10 holder selling 25%+, liquidity dropping 35%+, and top-holder → new-wallet → sell patterns." + (hasCreator ? "" : "\nℹ️ Creator wallet not found yet, so creator-sell alerts are off for now.") + "\n\n<i>" + FOOTER + "</i>"); return;
    }
    case "unwatch": {
      if (!isCA(arg)) { await reply("Usage: /unwatch &lt;token CA&gt;"); return; }
      if (!(await needAdmin())) return;
      const cfg = await getChat(chat);
      if (!cfg.watches.includes(arg)) { await reply("Not watching that token."); return; }
      cfg.watches = cfg.watches.filter(c => c !== arg); await saveChat(cfg); await removeSub(arg, chat);
      await reply("Stopped watching <code>" + arg + "</code>."); return;
    }
    case "list": {
      const cfg = await getChat(chat);
      if (!cfg.watches.length) { await reply("No tokens watched here yet. Use /watch &lt;CA&gt;."); return; }
      const rows: string[] = [];
      for (const ca of cfg.watches) { const s: any = await getJson(snapKey(ca)); rows.push("• <b>$" + esc(s?.sym || "?") + "</b> <code>" + ca + "</code>"); }
      await reply("<b>Watching (" + cfg.watches.length + "/" + MAX_WATCH + ")</b>\n" + rows.join("\n")); return;
    }
    case "setca": {
      if (!isCA(arg)) { await reply("Usage: /setca &lt;official CA&gt;"); return; }
      if (!(await needAdmin())) return;
      if (!(await getMint(arg).catch(() => null))) { await reply("That isn't a Solana token mint, so I didn't pin it."); return; }
      const cfg = await getChat(chat); cfg.officialCa = arg; await saveChat(cfg);
      await reply("📌 Official CA pinned:\n<code>" + arg + "</code>\nI'll answer /ca with it and warn on other CAs or send-your-tokens style messages."); return;
    }
    case "clearca": {
      if (!(await needAdmin())) return;
      const cfg = await getChat(chat); delete cfg.officialCa; await saveChat(cfg); await reply("Official CA cleared."); return;
    }
    case "autocheck": {
      if (!isGroup) { await reply("In private chat, pasting a CA already gets a report automatically. /autocheck is a group setting."); return; }
      if (!(await needAdmin())) return;
      const cfg = await getChat(chat);
      const want = arg.toLowerCase();
      if (want !== "on" && want !== "off") { await reply("Auto-check is <b>" + (cfg.autocheck ? "on" : "off") + "</b>. Usage: /autocheck on · /autocheck off"); return; }
      cfg.autocheck = want === "on"; await saveChat(cfg);
      let hint = "";
      if (cfg.autocheck) {
        const v = await botVisibility(chat);
        if (!v.readsAll && !v.isAdmin) hint = "\n\n⚠️ I can't see plain messages here yet. Make me a group admin, or turn off privacy mode in BotFather (Bot Settings → Group Privacy) and re-add me.";
      }
      await reply((cfg.autocheck ? "✅ Auto-check is <b>on</b>. Pasted CAs get a report (1 CA per message, same CA at most once per 10 min)." : "Auto-check is <b>off</b>. Use /check &lt;CA&gt; for reports.") + hint); return;
    }
    case "ca": {
      const cfg = await getChat(chat);
      await reply(cfg.officialCa ? "✅ Official CA:\n<code>" + cfg.officialCa + "</code>\nTeams never ask you to send tokens or connect to claim.\n<i>Always buy by CA.</i>" : "No official CA pinned here yet. Admins: /setca &lt;CA&gt;."); return;
    }
    default: return;
  }
}

// Plain (non-command) messages: group scam guard + auto-check of pasted CAs.
async function plainMessage(msg: any, chat: number, isGroup: boolean, reply: (t: string) => Promise<any>) {
  const text: string = typeof msg.text === "string" ? msg.text : typeof msg.caption === "string" ? msg.caption : "";
  if (!text) return;
  const cfg = await getChat(chat);
  if (isGroup) {
    const r = await inspect(text, cfg.officialCa);
    if (r.warn && Date.now() - (lastWarn.get(chat) || 0) > 15000) { lastWarn.set(chat, Date.now()); await reply(warnText(cfg.officialCa)); }
    if (!cfg.autocheck) return; // groups: auto-check is opt-in
  }
  // First candidate that is really a token mint (wallet addresses and other accounts are skipped). One report per message.
  let ca: string | null = null;
  for (const c of candidates(text)) { if (await getMint(c).catch(() => null)) { ca = c; break; } }
  if (!ca) return;
  const uid = msg.from?.id || chat;
  if (caOnCooldown(chat, ca) || userLimited(uid)) return;
  markAuto(chat, uid, ca);
  await typing(chat);
  const rep = await buildReport(ca);
  const notOfficial = isGroup && cfg.officialCa && cfg.officialCa !== ca;
  await reply((notOfficial ? "⚠️ <b>Not this group's official CA</b> (official: <code>" + esc(cfg.officialCa!) + "</code>)\n\n" : "") + rep.text);
}
