import { createHash } from 'node:crypto';

import { Firestore, Timestamp } from 'firebase-admin/firestore';

import { ARTICLES_COLLECTION } from './config';
import { CrawledItem } from './crawler';
import { Summary } from './summarizer';

/** Deterministic document id derived from the article URL, for dedupe. */
export function articleId(url: string): string {
  return createHash('sha256').update(url).digest('hex').slice(0, 32);
}

/** Returns the subset of items whose URL is not yet stored in Firestore. */
export async function filterNewItems(
  db: Firestore,
  items: CrawledItem[],
): Promise<CrawledItem[]> {
  if (items.length === 0) return [];

  const refs = items.map((item) => db.collection(ARTICLES_COLLECTION).doc(articleId(item.url)));
  const snapshots = await db.getAll(...refs);
  return items.filter((_, i) => !snapshots[i].exists);
}

/** Persists one summarized article using the shared portal document shape. */
export async function saveArticle(
  db: Firestore,
  item: CrawledItem,
  summary: Summary,
): Promise<void> {
  await db
    .collection(ARTICLES_COLLECTION)
    .doc(articleId(item.url))
    .set({
      title: item.title,
      url: item.url,
      source: item.source,
      summary: summary.summary,
      tags: summary.tags,
      publishedAt: Timestamp.fromDate(item.publishedAt),
      crawledAt: Timestamp.now(),
      ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
    });
}
