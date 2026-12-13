// Local simulation: in-memory store, Telegram calls printed instead of sent.
import { loadEnv } from "./env";
async function main() {
  loadEnv(); process.env.STORE_MEMORY = "1"; process.env.TG_DRY_RUN = "1";
  const { handleUpdate } = await import("../lib/bot");
  const store = await import("../lib/store");
  const { poll } = await import("../lib/watch");
  const ADAM = "97FCbGhuZRr8tkAH1YK5A5rLKJXzniRA6oQWizRrETCH", OTHER = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
  let id = 1;
  const say = async (text: string, chat = 100, type = "private") => { console.log("\n>>> " + text); await handleUpdate({ message: { message_id: id++, chat: { id: chat, type }, from: { id: 5, is_bot: false }, text } }); };
  await say("/start"); await say("/ca");
  await say("/watch not-a-ca"); await say("/watch " + ADAM); await say("/list"); await say("/watch " + ADAM);
  await say("/setca " + ADAM); await say("/ca");
  await say("🔥 TOKEN RELAUNCH! claim now at https://claim-site.xyz", 100, "supergroup");
  await say("buy 7jHGjfwer6d7eMjvPuHJdxpRxsQkpump now", 100, "supergroup");
  await say("normal chat about price", 100, "supergroup");
  await say("please send your tokens to this wallet to migrate", 100, "supergroup");
  console.log("\n--- poll 1 (no change) ---"); let r = await poll(ADAM); console.log("alerts:", r.alerts.length);
  console.log("\n--- tamper baseline to simulate a holder sell, creator sell, LP drop, drip-sell ---");
  const snap: any = await store.getJson(store.snapKey(ADAM));
  const first: any = Object.values(snap.tracked)[0]; first.ref = first.bal * 2.1;
  snap.creator = snap.creator || "HE57XjTnWMmorjgJpx6PNpGnWFYvg1eRVYRheDyKoBbu"; snap.creatorRef = (snap.supply) * 0.02;
  snap.liqRef = snap.liqRef * 2;
  snap.receivers["Fz6pQZ1kqM7WfXQhj5X9xVwUZCmZxQ4fKQnpU9vGJ7gX"] = { wallet: "Fz6pQZ1kqM7WfXQhj5X9xVwUZCmZxQ4fKQnpU9vGJ7gX", from: first.owner, amt: 1e7, ref: 1e7, refAt: Date.now(), since: Date.now() };
  await store.putJson(store.snapKey(ADAM), snap);
  r = await poll(ADAM); for (const a of r.alerts) console.log("ALERT:", a.replace(/<a href="([^"]+)">([^<]+)<\/a>/g, "$2 <$1>"), "\n");
  r = await poll(ADAM); console.log("poll 3 alerts (should be 0):", r.alerts.length);
  await say("/unwatch " + ADAM); await say("/list");
}
main();
