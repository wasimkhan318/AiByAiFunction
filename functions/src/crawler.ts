import Parser from 'rss-parser';

import { FeedSource, MAX_ITEMS_PER_FEED } from './config';

/** A normalized feed entry, before summarization. */
export interface CrawledItem {
  title: string;
  url: string;
  source: string;
  publishedAt: Date;
  /** Plain-text article excerpt from the feed, used as the LLM input. */
  content: string;
  imageUrl?: string;
}

type RawItem = {
  title?: string;
  link?: string;
  isoDate?: string;
  pubDate?: string;
  contentSnippet?: string;
  content?: string;
  'content:encoded'?: string;
  enclosure?: { url?: string; type?: string };
  mediaContent?: { $?: { url?: string } } | Array<{ $?: { url?: string } }>;
  mediaThumbnail?: { $?: { url?: string } };
};

const parser: Parser<Record<string, never>, RawItem> = new Parser({
  timeout: 15_000,
  headers: { 'User-Agent': 'AiByAiCrawler/1.0 (+https://github.com/wasimkhan318/AiByAiFunction)' },
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'content:encoded'],
    ],
  },
});

/** Strips HTML tags and collapses whitespace from feed-provided markup. */
function toPlainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#\d+;|&\w+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractImage(item: RawItem): string | undefined {
  if (item.enclosure?.url && (item.enclosure.type ?? '').startsWith('image/')) {
    return item.enclosure.url;
  }
  const media = Array.isArray(item.mediaContent) ? item.mediaContent[0] : item.mediaContent;
  if (media?.$?.url) return media.$.url;
  if (item.mediaThumbnail?.$?.url) return item.mediaThumbnail.$.url;
  const html = item['content:encoded'] ?? item.content ?? '';
  const match = /<img[^>]+src=["']([^"']+)["']/i.exec(html);
  return match?.[1];
}

/**
 * Fetches one RSS feed and returns its newest items normalized into
 * {@link CrawledItem}s. Entries without a title or link are skipped.
 */
export async function crawlFeed(source: FeedSource): Promise<CrawledItem[]> {
  const feed = await parser.parseURL(source.url);

  return (feed.items ?? [])
    .filter((item) => item.title && item.link)
    .slice(0, MAX_ITEMS_PER_FEED)
    .map((item) => ({
      title: toPlainText(item.title as string),
      url: (item.link as string).trim(),
      source: source.name,
      publishedAt: new Date(item.isoDate ?? item.pubDate ?? Date.now()),
      content: toPlainText(item['content:encoded'] ?? item.content ?? item.contentSnippet ?? ''),
      imageUrl: extractImage(item),
    }));
}
