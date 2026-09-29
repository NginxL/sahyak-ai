import { loadConfig } from "../config.js";
import { createDb } from "../db/index.js";
import { embedSnippet } from "../http/routes/admin.js";
import { createEmbedder } from "../rag/embeddings.js";
import { seedDemo } from "./demo-data.js";

const config = loadConfig();
const db = await createDb(config);
const { site, secretKey, results } = await seedDemo(db, createEmbedder(config));
await db.close();

const chunks = results.reduce((n, r) => n + r.chunks, 0);
console.log(`
✅ Seeded "${site.name}": ${results.length} documents, ${chunks} chunks

  Public key (widget):   ${site.publicKey}
  Secret key (dashboard): ${secretKey}   ← shown once, save it

  Dashboard: ${config.publicUrl}/          (log in with the secret key)
  Demo site: ${config.publicUrl}/demo

  Embed snippet:
  ${embedSnippet(config.publicUrl, site.publicKey)}
`);
