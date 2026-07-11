# AIbyAI — Function

Firebase Cloud Functions backend for the **AIbyAI news portal**. A scheduled
crawler ingests the AI feeds of five leading tech publications, summarizes
every new story with **Gemini Flash**, and stores the results in Firestore,
where the companion
[AiByAiFrontLoad](https://github.com/wasimkhan318/AiByAiFrontLoad) Angular app
reads them.

## How it works

```
 every 6 hours (Cloud Scheduler)
        │
        ▼
  crawlNews (Cloud Function v2)
        │  1. fetch RSS feeds        TechCrunch AI · The Verge AI · VentureBeat AI
        │                            MIT Technology Review · Ars Technica AI
        │  2. dedupe by URL hash     (skips stories already in Firestore)
        │  3. summarize + tag        Gemini Flash (structured JSON output)
        ▼
  Firestore `articles` collection  ──►  AiByAiFrontLoad web app
```

Key design points:

- **RSS, not HTML scraping** — stable, fast, and explicitly published for
  syndication. Sources live in `functions/src/config.ts`.
- **Idempotent** — each document id is a SHA-256 hash of the article URL, so
  re-runs never create duplicates.
- **Fault-tolerant** — a failing feed or a Gemini error never aborts the run;
  articles fall back to the feed excerpt if summarization fails.
- **Secure by default** — Firestore rules allow public *reads* of `articles`
  only; all writes go through the Admin SDK. The manual HTTP trigger is inert
  until you configure its secret.

## Project layout

```
firebase.json            Functions + Firestore deployment config
firestore.rules          Public read of articles, everything else locked
functions/src/
  config.ts              Feed list, collection name, model default
  crawler.ts             RSS fetching + normalization
  summarizer.ts          Gemini Flash summaries and tags (JSON schema output)
  store.ts               Dedupe + Firestore writes
  index.ts               crawlNews (scheduled) and crawlNewsNow (manual HTTP)
```

## Setup & deploy

1. **Create a Firebase project** (Blaze plan — required for outbound network
   and Cloud Scheduler) and enable **Firestore**.
2. Put your project id in `.firebaserc`.
3. **Get a Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey)
   and store it as a secret:

   ```bash
   firebase functions:secrets:set GEMINI_API_KEY
   ```

4. Install and deploy:

   ```bash
   cd functions && npm install && cd ..
   firebase deploy --only functions,firestore
   ```

The `crawlNews` function then runs automatically every 6 hours.

### Manual runs (optional)

To enable the on-demand HTTP trigger, set a shared key and redeploy:

```bash
firebase functions:secrets:set CRAWL_TRIGGER_KEY
firebase deploy --only functions
curl -H "x-crawl-key: <your key>" https://<region>-<project>.cloudfunctions.net/crawlNewsNow
```

Without the secret the endpoint always answers `403`.

### Configuration knobs

| Where                        | Setting             | Default            |
| ---------------------------- | ------------------- | ------------------ |
| `functions/src/config.ts`    | feed list           | 5 AI news feeds    |
| `functions/src/config.ts`    | items per feed/run  | 6                  |
| env param `GEMINI_MODEL`     | Gemini model id     | `gemini-2.5-flash` |
| `index.ts` schedule          | crawl frequency     | every 6 hours      |

## Article document shape

Written to `articles/{sha256(url)}`:

| Field         | Type      | Description                          |
| ------------- | --------- | ------------------------------------ |
| `title`       | string    | Original headline                     |
| `url`         | string    | Link to the original story            |
| `source`      | string    | Publication name                      |
| `summary`     | string    | Gemini Flash generated summary        |
| `tags`        | string[]  | 2–4 short topic tags                  |
| `publishedAt` | Timestamp | Source publication time               |
| `crawledAt`   | Timestamp | Ingestion time                        |
| `imageUrl`    | string?   | Lead image, when the feed provides it |
