# Deploying Sahayak AI

## Option 1: Render (free, about 5 minutes)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/alokjaiss/sahyak-ai)

1. Click the button above and sign in to Render with GitHub.
2. Render reads [`render.yaml`](../render.yaml) and asks for a few values:
   - **DEMO_SECRET_KEY** (required): your dashboard password for the demo site. Use `sk_` followed by at least 16 letters or digits, e.g. `sk_demo_7f3kq9x2m8p4w1z6`. Keep it private.
   - **ANTHROPIC_API_KEY / OPENAI_API_KEY** (optional): leave both empty to run the free offline model, or add one for real LLM answers. `DAILY_MESSAGE_LIMIT=300` caps spending.
3. Click **Apply**. The first build takes 3–5 minutes.
4. Open `https://<your-service>.onrender.com/demo` for the demo clinic website, or `https://<your-service>.onrender.com` and log in with your `DEMO_SECRET_KEY`.

**What to expect on the free plan**

| | |
|---|---|
| Sleep | The service sleeps after 15 minutes without traffic. The first visit after that takes about a minute. Open the link yourself a minute before an interview. |
| Data | Free services have no persistent disk, so the blueprint uses the embedded database and re-seeds the demo clinic on each start. Leads and chats from visitors reset when it restarts. That's fine for a demo. |
| Site creation | `ADMIN_TOKEN` is generated automatically, so strangers can't create sites on your demo. Find it under **Environment** in the Render dashboard if you need it. |

## Option 2: Render with persistent Postgres (for real customers)

1. In Render, create a **PostgreSQL** database. Render Postgres supports the `vector` extension, and Sahayak runs `create extension if not exists vector` on startup.
2. On the web service, set `DATABASE_URL` to the database's **Internal Database URL** and remove `SEED_DEMO`.
3. Create a site with `POST /v1/sites` and the `x-admin-token` header, then import its website from the dashboard.

Note: Render's free Postgres expires after 30 days, so use a paid instance or an external Postgres (Neon, Supabase) for anything long-lived.

## Option 3: Any Docker host

```bash
docker build -t sahayak-ai .
docker run -p 8787:8787 -e SEED_DEMO=true -e DEMO_SECRET_KEY=sk_demo_change_me_12345 sahayak-ai
```

Or use `docker compose up --build` for the API plus Postgres with pgvector.

## Environment variables

See [`.env.example`](../.env.example) for everything. The ones that matter in production:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres with pgvector. Without it, the embedded PGlite database is used. |
| `ADMIN_TOKEN` | Required header (`x-admin-token`) for creating sites |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `OPENAI_BASE_URL` | LLM provider (auto-detected) |
| `PUBLIC_URL` | Public base URL used in embed snippets (defaults to Render's URL on Render) |
| `RATE_LIMIT_PER_MINUTE`, `DAILY_MESSAGE_LIMIT` | Abuse and cost controls |
| `SEED_DEMO`, `DEMO_SECRET_KEY` | Auto-create the demo clinic with a fixed dashboard key |
