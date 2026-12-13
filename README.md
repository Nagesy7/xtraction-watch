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
