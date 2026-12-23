# Xtraction Watch (@XtractionWatchBot)

Telegram bot that surfaces pump.fun extraction patterns from neutral on-chain data: unrevoked authorities, unlocked liquidity, creator and top-holder sells, linked-wallet clusters, drip-selling through fresh wallets, and fake "relaunch / send your tokens" scams. It never names or labels people. Data only, not financial advice.

## Commands
- `/check <CA>` compact report (RugCheck + DexScreener + Helius) ending in a Low / Elevated / High verdict
- `/watch <CA>`, `/unwatch <CA>`, `/list` polled every 5 min (max 5 per chat). Alerts: creator wallet sells, top-10 holder reduces bag by 25%+, liquidity drops 35%+, top holder -> new wallet -> sells (drip-sell)
- `/setca <CA>` (group admins) pins the official CA, `/ca` shows it. Warns on "relaunch / migrate your tokens / send your tokens / airdrop claim" + link, and on other CAs
- `/start`, `/help`

## Stack
Next.js route handlers on Vercel. Webhook `/api/telegram` (secret-token header checked), cron `/api/cron` every 5 min (Vercel Pro; `CRON_SECRET` bearer). State in a private Vercel Blob store.

## Environment (server-only, never committed)
`TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `HELIUS_API_KEY`, `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN` (auto from the linked Blob store).

## Finish setup (once the bot token exists)
```
vercel env add TELEGRAM_BOT_TOKEN production --sensitive
vercel deploy --prod
curl -s https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook -d url=https://<deployment>/api/telegram -d secret_token=$TELEGRAM_WEBHOOK_SECRET -d 'allowed_updates=["message"]'
curl -s https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setMyCommands -H 'content-type: application/json' -d '{"commands":[...]}'
```
In groups: make the bot an admin (or disable privacy mode in BotFather) so it can read messages for the scam guard.

## Local test
`npm run check -- <CA>` runs a report from `.env.local`. `npx tsx scripts/sim.ts` simulates the full command flow with an in-memory store and dry-run Telegram.

## Auto-check (pasted CAs)
- Private chat: pasting a bare CA always gets the `/check` report.
- Groups: off by default. Admins run `/autocheck on` (stored per chat in Blob) or `/autocheck off`. Needs the bot to be a group admin or privacy mode off, otherwise it can't see plain messages; `/autocheck on` replies with a hint when that is the case.
- Rules: at most 1 CA per message (first address that is a real token mint; wallets are skipped via getAccountInfo), same CA at most once per 10 min per chat, per-user limit of 6 s between reports and 5 per 10 min, bot messages ignored. Limits are kept in memory per server instance.
- With an official CA set (`/setca`) and autocheck on: a different CA gets the scam warning first, then the report, with the report headed "⚠️ Not this group's official CA". The official CA itself gets a plain report and no warning.

## Qubitstead channel integration (dry-run by default)
- `GET /api/scan?ca=<mint>` (Bearer `SCAN_API_KEY`) returns structured JSON: insider-cluster block, extraction-pattern block, market block, and grouped flags.
- `POST /api/channel {"ca":"<mint>","post":false}` (Bearer `SCAN_API_KEY`) returns the neutral channel post preview; only `"post": true` publishes to the Qubitstead channel through the Qubitstead_bot token. Output mentioning the blocked token is refused.
- Cron mirroring: set `QUBITSTEAD_CHANNEL_CAS=<ca1>,<ca2>` and watch alerts for those CAs (they must be /watch-ed by some chat) are also posted to the channel.
- Extra server env: `SCAN_API_KEY`, `QUBITSTEAD_TG_BOT_TOKEN`, `QUBITSTEAD_CHANNEL_ID`, optional `QUBITSTEAD_CHANNEL_CAS`.
- Local: `npx tsx scripts/channel-dry.ts <CA>` prints the JSON and the post preview and never posts.
