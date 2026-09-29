import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestApp, parseSse } from "./helpers.js";

type TestApp = Awaited<ReturnType<typeof createTestApp>>;
let t: TestApp;
let secret: string;
let publicKey: string;

beforeAll(async () => {
  t = await createTestApp();
  const res = await request(t.app)
    .post("/v1/sites")
    .send({ name: "Chai Point Cafe", description: "Cafe in Gurugram", whatsappNumber: "919999988888" })
    .expect(201);
  secret = res.body.secretKey;
  publicKey = res.body.site.publicKey;
  await request(t.app)
    .post("/v1/knowledge/text")
    .set("authorization", `Bearer ${secret}`)
    .send({
      title: "Menu and timings",
      content: "## Timings\nWe are open from 8 am to 11 pm every day.\n\n## Menu\nMasala chai costs ₹60. Samosa costs ₹30.",
    })
    .expect(201);
}, 60_000);

afterAll(async () => {
  await t.db.close();
});

const auth = () => ({ authorization: `Bearer ${secret}` });

describe("health", () => {
  it("reports db and model", async () => {
    const res = await request(t.app).get("/health").expect(200);
    expect(res.body).toMatchObject({ ok: true, db: process.env.TEST_DATABASE_URL ? "postgres" : "pglite", model: "mock:extractive" });
  });
});

describe("sites & auth", () => {
  it("returns the secret key once and never stores it in plain text", async () => {
    const { rows } = await t.db.query<{ secret_key_hash: string }>("select secret_key_hash from sites where public_key = $1", [publicKey]);
    expect(secret).toMatch(/^sk_/);
    expect(rows.every((r) => r.secret_key_hash !== secret && r.secret_key_hash.length === 64)).toBe(true);
  });

  it("rejects missing or wrong secret keys", async () => {
    await request(t.app).get("/v1/site").expect(401);
    await request(t.app).get("/v1/site").set("authorization", "Bearer sk_wrong").expect(401);
  });

  it("validates input", async () => {
    const res = await request(t.app).post("/v1/sites").send({ name: "x" }).expect(400);
    expect(res.body.details[0].path).toBe("name");
  });

  it("requires ADMIN_TOKEN to create sites when configured", async () => {
    const locked = await createTestApp({ ADMIN_TOKEN: "s3cret" });
    await request(locked.app).post("/v1/sites").send({ name: "Blocked" }).expect(401);
    await request(locked.app).post("/v1/sites").set("x-admin-token", "s3cret").send({ name: "Allowed" }).expect(201);
    await locked.db.close();
  });
});

describe("knowledge base", () => {
  it("is idempotent for identical content", async () => {
    const res = await request(t.app)
      .post("/v1/knowledge/text")
      .set(auth())
      .send({ title: "Menu and timings", content: "## Timings\nWe are open from 8 am to 11 pm every day.\n\n## Menu\nMasala chai costs ₹60. Samosa costs ₹30." })
      .expect(201);
    expect(res.body.results[0].skipped).toBe(true);
  });

  it("lists and deletes documents", async () => {
    const add = await request(t.app).post("/v1/knowledge/text").set(auth()).send({ title: "Temp", content: "Temporary note." }).expect(201);
    const list = await request(t.app).get("/v1/knowledge").set(auth()).expect(200);
    expect(list.body.documents.map((d: { title: string }) => d.title)).toEqual(expect.arrayContaining(["Temp", "Menu and timings"]));
    await request(t.app).delete(`/v1/knowledge/${add.body.results[0].documentId}`).set(auth()).expect(204);
    await request(t.app).delete(`/v1/knowledge/${add.body.results[0].documentId}`).set(auth()).expect(404);
  });

  it("blocks URLs that resolve to private networks (SSRF)", async () => {
    const res = await request(t.app).post("/v1/knowledge/url").set(auth()).send({ url: "http://127.0.0.1:8787/health" }).expect(400);
    expect(res.body.error).toMatch(/SSRF/);
  });
});

describe("chat", () => {
  it("answers from the knowledge base with sources and citations (JSON mode)", async () => {
    const res = await request(t.app).post("/v1/chat").set("x-site-key", publicKey).send({ message: "How much is masala chai?", stream: false }).expect(200);
    expect(res.body.answer).toContain("₹60");
    expect(res.body.answer).toMatch(/\[1\]/);
    expect(res.body.sources[0].title).toBe("Menu and timings");
    expect(res.body.conversationId).toMatch(/[0-9a-f-]{36}/);
  });

  it("streams Server-Sent Events in order", async () => {
    const res = await request(t.app).post("/v1/chat").set("x-site-key", publicKey).send({ message: "What are your timings?" }).expect(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    const events = parseSse(res.text);
    expect(events[0]!.event).toBe("conversation");
    expect(events[1]!.event).toBe("sources");
    expect(events.at(-1)!.event).toBe("done");
    const text = events.filter((e) => e.event === "text").map((e) => e.data.delta).join("");
    expect(text).toContain("8 am to 11 pm");
  });

  it("captures leads through tool calling and shows them to the owner", async () => {
    const res = await request(t.app)
      .post("/v1/chat")
      .set("x-site-key", publicKey)
      .send({ message: "I want to book a table for 10, my name is Rahul, call me on 98765 43210", stream: false })
      .expect(200);
    expect(res.body.tools).toEqual([expect.objectContaining({ name: "capture_lead", ok: true })]);
    const leads = await request(t.app).get("/v1/leads").set(auth()).expect(200);
    expect(leads.body.leads[0]).toMatchObject({ name: "Rahul", phone: "9876543210" });
  });

  it("hands off to WhatsApp with a prefilled link", async () => {
    const res = await request(t.app).post("/v1/chat").set("x-site-key", publicKey).send({ message: "Can I talk to a human on WhatsApp?", stream: false }).expect(200);
    expect(res.body.tools[0].data.link).toMatch(/^https:\/\/wa\.me\/919999988888\?text=/);
  });

  it("keeps conversation history", async () => {
    const first = await request(t.app).post("/v1/chat").set("x-site-key", publicKey).send({ message: "Samosa price?", stream: false });
    const id = first.body.conversationId;
    await request(t.app).post("/v1/chat").set("x-site-key", publicKey).send({ message: "And chai?", conversationId: id, stream: false }).expect(200);
    const convo = await request(t.app).get(`/v1/conversations/${id}`).set(auth()).expect(200);
    expect(convo.body.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
  });

  it("says it doesn't know instead of hallucinating", async () => {
    const res = await request(t.app).post("/v1/chat").set("x-site-key", publicKey).send({ message: "Do you repair laptops?", stream: false });
    expect(res.body.answer).toMatch(/don't have that information/);
  });

  it("rejects unknown keys and disallowed origins", async () => {
    await request(t.app).post("/v1/chat").set("x-site-key", "pk_nope").send({ message: "hi" }).expect(401);
    await request(t.app).patch("/v1/site").set(auth()).send({ allowedOrigins: ["https://chaipoint.example"] }).expect(200);
    await request(t.app).post("/v1/chat").set("x-site-key", publicKey).set("origin", "https://evil.example").send({ message: "hi", stream: false }).expect(403);
    await request(t.app).post("/v1/chat").set("x-site-key", publicKey).set("origin", "https://chaipoint.example").send({ message: "hi", stream: false }).expect(200);
    await request(t.app).patch("/v1/site").set(auth()).send({ allowedOrigins: [] }).expect(200);
  });

  it("isolates tenants: another site cannot see this site's data", async () => {
    const other = await request(t.app).post("/v1/sites").send({ name: "Other Business" }).expect(201);
    const res = await request(t.app).post("/v1/chat").set("x-site-key", other.body.site.publicKey).send({ message: "How much is masala chai?", stream: false });
    expect(res.body.sources).toEqual([]);
    const leads = await request(t.app).get("/v1/leads").set("authorization", `Bearer ${other.body.secretKey}`).expect(200);
    expect(leads.body.leads).toEqual([]);
  });

  it("reports stats", async () => {
    const res = await request(t.app).get("/v1/stats").set(auth()).expect(200);
    expect(res.body.conversations).toBeGreaterThan(3);
    expect(res.body.leads).toBe(1);
    expect(res.body.unanswered).toBeGreaterThanOrEqual(1);
  });
});

describe("rate limiting", () => {
  it("returns 429 after the per-minute limit", async () => {
    const limited = await createTestApp({ RATE_LIMIT_PER_MINUTE: "2" });
    const site = await request(limited.app).post("/v1/sites").send({ name: "Tiny" });
    const send = () => request(limited.app).post("/v1/chat").set("x-site-key", site.body.site.publicKey).send({ message: "hello", stream: false });
    await send().expect(200);
    await send().expect(200);
    const res = await send().expect(429);
    expect(res.headers["retry-after"]).toBeDefined();
    await limited.db.close();
  });
});

describe("public demo safeguards", () => {
  it("enforces the per-site daily message cap", async () => {
    const capped = await createTestApp({ DAILY_MESSAGE_LIMIT: "2" });
    const site = await request(capped.app).post("/v1/sites").send({ name: "Capped" });
    const send = () => request(capped.app).post("/v1/chat").set("x-site-key", site.body.site.publicKey).send({ message: "hello", stream: false });
    await send().expect(200);
    await send().expect(200);
    const res = await send().expect(429);
    expect(res.body.error).toMatch(/daily message limit/);
    await capped.db.close();
  });
});
