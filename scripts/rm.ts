import { loadEnv } from "./env";
async function main(){ loadEnv(); const { list, del } = await import("@vercel/blob"); const r = await list({ prefix: process.argv[2] }); for (const b of r.blobs) { await del(b.url); console.log("deleted", b.pathname); } }
main();
