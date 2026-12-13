import { loadEnv } from "./env";
async function main(){ loadEnv(); const { list } = await import("@vercel/blob"); const r = await list({}); console.log(r.blobs.map(b=>b.pathname+" "+b.size)); }
main();
