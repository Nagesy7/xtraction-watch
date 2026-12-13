// Group guard: flags common token-scam message patterns. Neutral wording, never labels a person.
import { B58_RE, esc } from "./util";
import { getMint } from "./solana";
const PHRASES_ALWAYS = /\b(migrat(e|ing)\s+(all\s+)?(your|ur)\s+(tokens?|coins?)|send\s+(all\s+)?(your|ur)\s+(tokens?|coins?))\b/i;
const PHRASES_WITH_LINK = /\b(re-?launch(ed|ing)?|airdrop\s+claim|claim\s+(your\s+)?airdrop|claim\s+(your\s+)?(new\s+)?tokens?)\b/i;
const LINK = /(https?:\/\/|www\.|t\.me\/|\b[a-z0-9-]+\.(com|io|xyz|app|fun|pro|org|net|site|live|claims?)\b)/i;
export const warnText = (official?: string) => official
  ? "⚠️ The only official CA is <code>" + esc(official) + "</code>. Teams never ask you to send tokens or connect to claim."
  : "⚠️ Heads up: messages asking you to send tokens, migrate, or connect a wallet to claim are a common scam pattern. Teams never ask you to send tokens or connect to claim. Ask the admins for the official CA.";
export async function inspect(text: string, official?: string): Promise<{ warn: boolean; why?: string }> {
  const hasLink = LINK.test(text);
  if (PHRASES_ALWAYS.test(text) || (hasLink && PHRASES_WITH_LINK.test(text))) return { warn: true, why: "phrase" };
  if (official) {
    const cands = [...new Set((text.match(B58_RE) || []).filter(c => c !== official && !c.includes(official)))];
    for (const c of cands.slice(0, 3)) {
      if (c.length >= 40 && c.toLowerCase().endsWith("pump")) return { warn: true, why: "other-ca" };
      if (c.length >= 43) { try { if (await getMint(c)) return { warn: true, why: "other-ca" }; } catch {} }
    }
  }
  return { warn: false };
}
