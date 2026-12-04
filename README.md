<div align="center">

# 💬 Sahayak AI

**An open-source AI assistant any business can add to its website with one line of code.**
It answers visitors in **Hindi and English** from the business's own content, cites its sources, **captures leads**, and hands off to **WhatsApp**.

[![CI](https://github.com/alokjaiss/sahyak-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/alokjaiss/sahyak-ai/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/Postgres-pgvector-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-green)

<img src="docs/screenshots/widget-demo.png" alt="Sahayak chat widget on a demo dental clinic website: answering prices, capturing a lead and handing off to WhatsApp" width="880" />

</div>

<div align="center">

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alokjaiss/sahyak-ai)

</div>

```html
<!-- That's the whole integration: works on WordPress, Shopify, Wix, Webflow or plain HTML -->
<script src="https://your-sahayak.app/widget.js" data-site-key="pk_..." async></script>
```

### Widget attributes

| Attribute | Description |
|---|---|
| `data-site-key` | **Required.** The publishable site key from your Sahayak dashboard. |
| `data-lang` | Widget language: `en` (default) or `hi`. Custom `data-title`, `data-greeting`, and `data-suggestions` values are left unchanged. |
| `data-color` | Accent color, such as `#4f46e5`. |
| `data-title` | Custom header title. |
| `data-greeting` | Custom opening message. |
| `data-suggestions` | Suggested questions separated by `|`. |
| `data-position` | `right` (default) or `left`. |

For example, `data-lang="hi"` localizes the placeholder, assistant status, accessibility labels, lead-shared toast, and other built-in widget text.

## Why I built this

India has millions of small businesses (clinics, coaching centres, shops, agencies) whose websites get the same questions every day: *"What are your timings?"*, *"Kitna charge hai?"*, *"Do you take insurance?"*. Most of those visitors leave without asking, because nobody replies at 11 pm. Generic chatbots either make up answers or need a developer to set them up.

Sahayak is built for that gap. It answers **only from the business's own content** (and says so when it doesn't know), speaks the visitor's language, and turns conversations into **leads the owner can call back**. I run a web agency ([PixelWeb Tech](https://pixelwebtech.netlify.app)) and built this for exactly these clients.

## ✨ Features

| | |
|---|---|
| 🧠 **Grounded answers (RAG)** | Hybrid retrieval (pgvector semantic search + Postgres full-text search, fused with Reciprocal Rank Fusion). Every answer cites its source. |
| 🗣️ **Hindi, Hinglish and English** | Replies in the visitor's language and script. Unicode-aware tokenisation handles Devanagari correctly. |
| 🛠️ **Tool-calling agent** | The LLM can `capture_lead`, `whatsapp_handoff` and `search_knowledge_base`, in a bounded agent loop. |
| ⚡ **Streaming** | Token-by-token responses over Server-Sent Events, with sources, tool calls and latency as typed events. |
| 🏢 **Multi-tenant SaaS** | One deployment serves many businesses. Every row is scoped by `site_id`; tenant isolation is tested. |
| 🕸️ **One-click ingestion** | Import a website (same-origin crawl), paste an FAQ, or push content via API. Idempotent by content hash. |
| 🔌 **Any LLM provider** | Anthropic Claude, OpenAI, and any OpenAI-compatible API (Gemini, Groq, Ollama…), or a fully **offline mock** for demos and CI. |
| 📊 **Owner dashboard** | Stats, knowledge base, a playground that shows retrieval and tool traces, leads with CSV export, and conversation transcripts. |
| 🪶 **Tiny widget** | **4.4 kB gzipped**, zero dependencies, Shadow DOM so the host site's CSS can't break it (or vice versa). |
| 🔒 **Secure by default** | Hashed secret keys, publishable keys with origin allow-lists, rate limiting, SSRF protection, prompt-injection fencing, XSS-safe rendering. |
| ✅ **Tested and evaluated** | 52 tests run on both embedded PGlite and real Postgres, plus a RAG eval suite that gates CI. |

## 📸 Screenshots

| Playground: answers with retrieved sources, tool calls and latency | Owner dashboard |
|---|---|
| <img src="docs/screenshots/dashboard-playground.png" alt="Playground showing an answer with citations and the retrieved sources" /> | <img src="docs/screenshots/dashboard-overview.png" alt="Dashboard overview with conversations, leads, knowledge and latency stats" /> |
| **Leads captured by the assistant (CSV export)** | **Mobile widget** |
| <img src="docs/screenshots/dashboard-leads.png" alt="Leads table" /> | <img src="docs/screenshots/widget-mobile.png" alt="Widget on a phone" width="260" /> |

## 🚀 Quick start (no API keys, no database needed)

```bash
git clone https://github.com/alokjaiss/sahyak-ai.git && cd sahyak-ai
npm install
npm run build && npm run seed   # builds everything, seeds a demo clinic and prints your keys
npm start                       # → http://localhost:8787
```

- **Demo website with the widget:** http://localhost:8787/demo
- **Dashboard:** http://localhost:8787 (log in with the `sk_…` key printed by `npm run seed`)

With no configuration it runs **fully offline**: Postgres runs embedded via [PGlite](https://pglite.dev) (Postgres compiled to WebAssembly, with pgvector), and a deterministic extractive model answers from your documents. Add one key to use a real LLM:

```bash
cp .env.example .env
# ANTHROPIC_API_KEY=sk-ant-...   (or OPENAI_API_KEY=..., or any OpenAI-compatible endpoint)
```

### Deploy for free on Render

Click **Deploy to Render** above: it runs the demo clinic with a fixed dashboard key, rate limits and a daily message cap. Step-by-step instructions are in [docs/DEPLOY.md](docs/DEPLOY.md).

### With Docker (Postgres + pgvector)

```bash
docker compose up --build
docker compose exec api node apps/api/dist/scripts/seed.js
```

## 🏗️ Architecture

```mermaid
flowchart LR
  subgraph Browser["Business website"]
    W["widget.js<br/>(Shadow DOM, 4.4 kB)"]
  end
  subgraph Owner["Business owner"]
    D["React dashboard"]
  end
  subgraph API["Node.js + Express (TypeScript)"]
    C["POST /v1/chat<br/>SSE stream"]
    A["Agent loop<br/>(max N steps)"]
    R["Hybrid retriever<br/>vector + FTS → RRF"]
    T["Tools<br/>capture_lead · whatsapp_handoff<br/>search_knowledge_base"]
    I["Ingestion<br/>fetch → extract → chunk → embed"]
    M["LLM adapter<br/>Claude · OpenAI-compatible · mock"]
  end
  DB[("PostgreSQL + pgvector<br/>(or embedded PGlite)")]

  W -- "pk_ key + Origin check" --> C --> A
  A --> R --> DB
  A <--> M
  A --> T --> DB
  D -- "sk_ key" --> I --> DB
  D --> DB
```

**What happens when a visitor asks a question:**

1. **Auth and limits.** The publishable `pk_` key identifies the tenant, the `Origin` header is checked against the site's allow-list, and a per-site, per-IP rate limit is applied.
2. **Hybrid retrieval.** The question is embedded and searched with pgvector (cosine distance, HNSW index) *and* Postgres full-text search in a single SQL query. The two rankings are merged with **Reciprocal Rank Fusion**: keywords catch exact terms (prices, phone numbers), vectors catch paraphrases.
3. **Grounded prompt.** The top chunks are fenced in `<documents>` as *untrusted data*, with rules to answer only from them, cite them, reply in the visitor's language, and say "I don't know" rather than guess.
4. **Agent loop.** The model streams its answer. If it calls a tool (e.g. `capture_lead` after the visitor shares a phone number), the server validates the input with Zod, runs the tool, feeds the result back, and continues, up to `MAX_AGENT_STEPS`. On the last step tools are withheld, so the loop always ends.
5. **Streaming and persistence.** `conversation → sources → text… → tool → done` events stream to the widget. The turn is stored with its sources, tool calls, token usage and latency for the dashboard.

## 📏 Evaluation

`npm run eval` seeds the demo clinic into an in-memory database and runs [19 test questions](evals/dataset.json) (English, Hindi, lead capture, WhatsApp handoff, and a question it should refuse) through the **real agent pipeline**. It scores:

| Metric | What it checks |
|---|---|
| Retrieval hit@5 | The right document is among the top 5 retrieved chunks |
| Answer accuracy | The answer contains the expected facts, or declines when it should |
| Citation rate | Factual answers cite a source `[n]` |
| Tool-call accuracy | Leads and handoffs trigger the right tool |

Current results are in [`evals/results.md`](evals/results.md). CI fails if the pass rate drops below 85%, so a change to chunking or retrieval that hurts quality can't be merged unnoticed. Set `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` and run the same command to benchmark a real model.

> The eval harness earned its place: its first run scored **63%** and exposed real bugs. Hindi vowel signs were being split out of words, there was no stemming, and sentences broke on "Dr.". Each fix is covered by a regression test.

## 🧪 Testing

```bash
npm test                                                   # 52 tests on embedded PGlite (~10 s)
TEST_DATABASE_URL=postgres://… npm test                    # the same suite on real Postgres + pgvector
```

The tests cover streaming order, tool calling, lead capture, conversation memory, "I don't know" behaviour, **tenant isolation**, origin allow-lists, rate limiting (429 + `Retry-After`), **SSRF blocking**, prompt-injection fencing, the chunker, Hindi tokenisation, and the provider message-format mapping. CI runs lint → typecheck → tests (PGlite) → tests (Postgres 16 + pgvector) → evals → build → Docker image.

## 🔒 Security

- **Keys:** secret `sk_` keys are shown once and stored only as SHA-256 hashes. Publishable `pk_` keys are safe in HTML and are locked to the site's allowed origins.
- **SSRF:** URL ingestion resolves DNS and rejects private, loopback, link-local and CGNAT ranges (including IPv4-mapped IPv6) on *every redirect hop*. It also caps responses at 2 MB and times out after 10 s.
- **Prompt injection:** retrieved content is fenced as untrusted data and `</document>` tags inside it are neutralised. Lead data from tool calls is validated with Zod before anything is written.
- **XSS:** the widget renders model output with `textContent` only; links and citations are built as DOM nodes.
- **Abuse:** per-site, per-IP rate limiting, a 2,000-character message cap, 1 MB request bodies, and PII redaction in logs.

## 📚 API

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/v1/sites` | `x-admin-token` (if set) | Create a tenant → returns `pk_`, `sk_` and the embed snippet |
| `GET` / `PATCH` | `/v1/site` | `sk_` | Read / update name, description, WhatsApp number, allowed origins |
| `POST` | `/v1/knowledge/url` | `sk_` | Import a page, optionally crawling same-origin links (`crawl`, `maxPages`) |
| `POST` | `/v1/knowledge/text` | `sk_` | Add text or Markdown |
| `GET` / `DELETE` | `/v1/knowledge[/:id]` | `sk_` | List / remove documents |
| `POST` | `/v1/chat` | `pk_` | Chat. SSE stream by default, or JSON with `"stream": false` |
| `GET` | `/v1/leads`, `/v1/conversations[/:id]`, `/v1/stats` | `sk_` | Owner data |

```bash
curl -N localhost:8787/v1/chat -H "x-site-key: pk_..." -H "content-type: application/json" \
  -d '{"message": "रूट कैनाल की कीमत कितनी है?"}'
```

## 🧭 Design decisions and trade-offs

- **Postgres for everything (vectors, full-text and relational data)** rather than a separate vector database. Fewer moving parts, transactional ingestion, and hybrid search in one SQL query. At millions of chunks per tenant I'd look at partitioning by `site_id` or a dedicated ANN service.
- **PGlite for development and tests.** The same SQL and pgvector operators run in-process, so `npm install && npm start` works with no Docker. CI still runs the full suite against real Postgres to catch any gap between the two.
- **A provider-agnostic `ChatModel` interface.** Adding a provider means implementing one async generator. The offline mock follows the same streaming and tool-calling protocol, which keeps tests and evals deterministic and free.
- **SSE instead of WebSockets.** Chat is request → streamed response, and SSE works through proxies and CDNs with no connection state.
- **In-memory rate limiter.** Correct for a single instance. For horizontal scaling it moves to Redis (`INCR` + `EXPIRE`) behind the same middleware.
- **Local hashing embedder by default.** It captures lexical similarity with no API key. Set `EMBEDDING_PROVIDER=openai` for true semantic embeddings (the vector dimension is configurable).

## 🗺️ Roadmap

- [ ] Background ingestion queue with re-crawl schedules
- [ ] Answer-feedback buttons (👍/👎) feeding back into the eval set
- [ ] WhatsApp Business API channel (the same agent, answering on WhatsApp)
- [ ] Voice input for Hindi speakers
- [ ] Per-tenant usage metering and billing

## 🛠️ Tech stack

**Backend:** Node.js 22, TypeScript (strict), Express 5, Zod, Pino · **AI:** Anthropic SDK, OpenAI SDK, RAG, tool calling, SSE streaming · **Data:** PostgreSQL 16, pgvector (HNSW), full-text search, PGlite · **Frontend:** React 19, Vite, vanilla-TS widget with Shadow DOM · **Quality:** Vitest, Supertest, ESLint, eval harness · **DevOps:** Docker (multi-stage), Docker Compose, GitHub Actions

## Project structure

```
apps/api        Express API: agent, RAG pipeline, LLM adapters, routes, tests, eval + seed scripts
apps/web        React dashboard (served by the API in production)
packages/widget Embeddable chat widget (IIFE bundle)
data/demo       Knowledge base for the fictional demo clinic
evals           Eval dataset and latest results
```

---

Built by **[Alok Jaiswal](https://github.com/alokjaiss)**, a full-stack developer in Gurugram · [LinkedIn](https://www.linkedin.com/in/alokjais/) · Open to full-stack and AI engineering roles.

<sub>“Muskaan Dental Care” is a fictional business created for the demo. MIT licensed.</sub>
