import { GoogleGenAI } from '@google/genai';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import * as logger from 'firebase-functions/logger';
import { defineSecret, defineString } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

import { DEFAULT_GEMINI_MODEL, FEED_SOURCES } from './config';
import { crawlFeed } from './crawler';
import { summarize } from './summarizer';
import { filterNewItems, saveArticle } from './store';

initializeApp();

/** Set with: firebase functions:secrets:set GEMINI_API_KEY */
const geminiApiKey = defineSecret('GEMINI_API_KEY');

/** Optional override for the Gemini model id. */
const geminiModel = defineString('GEMINI_MODEL', { default: DEFAULT_GEMINI_MODEL });

/**
 * Shared secret guarding the manual HTTP trigger. Leave unset to keep the
 * endpoint disabled. Set with: firebase functions:secrets:set CRAWL_TRIGGER_KEY
 */
const crawlTriggerKey = defineSecret('CRAWL_TRIGGER_KEY');

interface CrawlStats {
  source: string;
  fetched: number;
  stored: number;
  error?: string;
}

/**
 * One full ingestion pass: fetch every feed, drop already-stored URLs,
 * summarize the new stories with Gemini Flash and write them to Firestore.
 * A failure in one feed or one article never aborts the whole run.
 */
async function runCrawl(): Promise<CrawlStats[]> {
  const db = getFirestore();
  const ai = new GoogleGenAI({ apiKey: geminiApiKey.value() });
  const model = geminiModel.value();
  const stats: CrawlStats[] = [];

  for (const source of FEED_SOURCES) {
    try {
      const items = await crawlFeed(source);
      const newItems = await filterNewItems(db, items);
      let stored = 0;

      for (const item of newItems) {
        try {
          const summary = await summarize(ai, model, item);
          await saveArticle(db, item, summary);
          stored++;
        } catch (err) {
          logger.error('Failed to store article', {
            url: item.url,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      stats.push({ source: source.name, fetched: items.length, stored });
      logger.info(`Crawled ${source.name}`, { fetched: items.length, new: newItems.length, stored });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      stats.push({ source: source.name, fetched: 0, stored: 0, error: message });
      logger.error(`Feed crawl failed for ${source.name}`, { error: message });
    }
  }

  return stats;
}

/**
 * Scheduled crawler — runs every 6 hours and keeps the `articles`
 * collection topped up with freshly summarized AI news.
 */
export const crawlNews = onSchedule(
  {
    schedule: 'every 6 hours',
    timeZone: 'Etc/UTC',
    timeoutSeconds: 540,
    memory: '512MiB',
    secrets: [geminiApiKey],
    retryCount: 2,
  },
  async () => {
    const stats = await runCrawl();
    const stored = stats.reduce((n, s) => n + s.stored, 0);
    logger.info(`Scheduled crawl finished: ${stored} new articles`, { stats });
  },
);

/**
 * Manual trigger for testing and backfills:
 *   curl -H "x-crawl-key: <CRAWL_TRIGGER_KEY>" https://<region>-<project>.cloudfunctions.net/crawlNewsNow
 *
 * Responds 403 unless the CRAWL_TRIGGER_KEY secret is configured and the
 * caller presents it, so the endpoint is inert by default.
 */
export const crawlNewsNow = onRequest(
  {
    timeoutSeconds: 540,
    memory: '512MiB',
    secrets: [geminiApiKey, crawlTriggerKey],
  },
  async (req, res) => {
    const expected = crawlTriggerKey.value();
    if (!expected || req.get('x-crawl-key') !== expected) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const stats = await runCrawl();
    res.json({
      storedTotal: stats.reduce((n, s) => n + s.stored, 0),
      stats,
    });
  },
);
