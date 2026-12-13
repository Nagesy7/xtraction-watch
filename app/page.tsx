export default function Home() {
  return (
    <main style={{ maxWidth: 680, margin: "0 auto", padding: "48px 20px", lineHeight: 1.55 }}>
      <h1>🛡 Xtraction Watch</h1>
      <p><b>@XtractionWatchBot</b> is a Telegram bot that surfaces extraction patterns on Solana memecoins using neutral on-chain data only: unrevoked authorities, unlocked liquidity, creator and top-holder sells, linked-wallet clusters, drip-selling through fresh wallets, and fake relaunch / send-your-tokens scams.</p>
      <ul>
        <li><code>/check &lt;CA&gt;</code> risk report with a Low / Elevated / High verdict</li>
        <li><code>/watch &lt;CA&gt;</code> alerts every 5 minutes (up to 5 tokens per chat)</li>
        <li><code>/setca &lt;CA&gt;</code> pin the official CA in a group; scam-message warnings</li>
        <li><code>/autocheck on</code> group admins: reply with a report whenever someone pastes a CA (in private chat, pasting a CA always gets a report)</li>
      </ul>
      <p style={{ opacity: 0.7 }}>Data only, not financial advice. Always buy by CA. Sources: Helius, RugCheck, DexScreener.</p>
    </main>
  );
}
