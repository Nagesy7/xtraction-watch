import { readFileSync } from "node:fs";
// Local test helper: loads .env.local (never committed) without printing it.
export function loadEnv() { try { for (const l of readFileSync(process.cwd() + "/.env.local", "utf8").split("\n")) { const m = l.match(/^([A-Z_0-9]+)="?(.*?)"?$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; } } catch {} }
