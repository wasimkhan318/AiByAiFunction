/** A news source crawled on every scheduled run. */
export interface FeedSource {
  /** Display name, also stored on each article document. */
  name: string;
  /** RSS/Atom feed URL for the source's AI section. */
  url: string;
}

/**
 * The AI-focused feeds of five leading tech publications. RSS is used
 * instead of HTML scraping because it is stable, fast and explicitly
 * published for syndication.
 */
export const FEED_SOURCES: FeedSource[] = [
  {
    name: 'TechCrunch AI',
    url: 'https://techcrunch.com/category/artificial-intelligence/feed/',
  },
  {
    name: 'The Verge AI',
    url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml',
  },
  {
    name: 'VentureBeat AI',
    url: 'https://venturebeat.com/category/ai/feed/',
  },
  {
    name: 'MIT Technology Review',
    url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed',
  },
  {
    name: 'Ars Technica AI',
    url: 'https://arstechnica.com/ai/feed/',
  },
];

/** Firestore collection read by the AiByAiFrontLoad web app. */
export const ARTICLES_COLLECTION = 'articles';

/** Newest N items considered from each feed per run. */
export const MAX_ITEMS_PER_FEED = 6;

/** Default Gemini model; override with the GEMINI_MODEL env param. */
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

/** How many characters of feed content are passed to Gemini. */
export const MAX_CONTENT_CHARS = 4000;
