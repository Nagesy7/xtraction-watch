import { loadEnv } from "./env";
async function main() {
  loadEnv(); process.env.STORE_MEMORY = "1"; process.env.TG_DRY_RUN = "1";
  const { handleUpdate } = await import("../lib/bot");
  const store = await import("../lib/store");
  const QEPE = "A5uLjxNRJEJeR7gUGYGJJePXkFC6Wijq7neJnh3s5AaL", ADAM = "97FCbGhuZRr8tkAH1YK5A5rLKJXzniRA6oQWizRrETCH", TWO = "7jHGjfwer6d7eMjvPuHJdxpRxsQk7TDZ7BxVyHEFpump";
  const WALLET = "FZE77ZL6k7GhmBfwcxJSUkGAMKzCXiJ3RNcrbbRUPLJh";
  let id = 1; const log = console.log; const sent: string[] = [];
  const orig = console.log;
  console.log = (...a: any[]) => { const s = a.join(" "); if (s.startsWith("[tg:sendMessage]")) { const j = JSON.parse(s.slice(17)); sent.push(j.text); } };
  const upd = async (text: string, chat: number, type: string, from = 5, bot = false) => { await handleUpdate({ message: { message_id: id++, chat: { id: chat, type }, from: { id: from, is_bot: bot }, text } }); return sent.splice(0); };
  const show = (label: string, out: string[]) => orig("\n## " + label + " -> " + out.length + " message(s)" + out.map(t => "\n   " + t.split("\n").slice(0, 2).join(" | ").replace(/<[^>]+>/g, "")).join(""));
  // DM
  show("DM bare CA", await upd(QEPE, 1, "private"));
  show("DM same CA again (cooldown)", await upd(QEPE, 1, "private"));
  show("DM wallet address", await upd(WALLET, 1, "private", 6));
  show("DM ADAM after 6s wait", (await new Promise(r => setTimeout(r, 6500)), await upd("check this " + ADAM, 1, "private")));
  show("DM bot message", await upd(TWO, 1, "private", 9, true));
  // Group default off
  show("group default: pasted CA", await upd(QEPE, -100, "supergroup"));
  show("group /autocheck (status)", await upd("/autocheck", -100, "supergroup"));
  show("group /autocheck on (fake group, admin lookup fails)", await upd("/autocheck on", -100, "supergroup"));
  show("DM /autocheck on", await upd("/autocheck on", 1, "private"));
  // Force autocheck on in store (admin path can't be verified against fake chat)
  const c = await store.getChat(-100); c.autocheck = true; await store.saveChat(c);
  show("group autocheck on: pasted CA", await upd("anyone checked " + QEPE + "?", -100, "supergroup", 7));
  show("group autocheck on: repeat CA", await upd(QEPE, -100, "supergroup", 8));
  show("group autocheck on: wallet", await upd("send to " + WALLET, -100, "supergroup", 8));
  // setca interaction
  const c2 = await store.getChat(-200); c2.autocheck = true; c2.officialCa = ADAM; await store.saveChat(c2);
  show("group with official ADAM + autocheck: official CA", await upd(ADAM, -200, "supergroup", 11));
  show("group with official ADAM + autocheck: other CA (TWO)", await upd("new gem " + TWO, -200, "supergroup", 12));
  show("group with official ADAM, autocheck OFF: other CA", await (async () => { const c3 = await store.getChat(-300); c3.officialCa = ADAM; await store.saveChat(c3); return upd("new gem " + TWO, -300, "supergroup", 13); })());
  show("group autocheck on: two CAs in one message", await upd(QEPE + " and " + ADAM, -400, "supergroup", 14).then(async () => { return []; }));
  show("/help", await upd("/help", 1, "private"));
}
main();
