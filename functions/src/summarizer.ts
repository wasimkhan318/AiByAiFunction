import { GoogleGenAI, Type } from '@google/genai';
import * as logger from 'firebase-functions/logger';

import { MAX_CONTENT_CHARS } from './config';
import { CrawledItem } from './crawler';

/** Gemini Flash output for one article. */
export interface Summary {
  summary: string;
  tags: string[];
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Neutral 2-3 sentence summary of the article.',
    },
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '2 to 4 short topic tags, e.g. "OpenAI", "Regulation".',
    },
  },
  required: ['summary', 'tags'],
};

/**
 * Asks Gemini Flash for a concise summary and topic tags for one article.
 * Falls back to the feed excerpt if the model call fails, so a Gemini
 * outage never blocks ingestion.
 */
export async function summarize(
  ai: GoogleGenAI,
  model: string,
  item: CrawledItem,
): Promise<Summary> {
  const content = item.content.slice(0, MAX_CONTENT_CHARS);
  const prompt = [
    'You are the summarizer for an AI news portal. Summarize the article',
    'below in 2-3 neutral, information-dense sentences for a technical',
    'audience, and provide 2-4 short topic tags.',
    '',
    `Source: ${item.source}`,
    `Title: ${item.title}`,
    `Content: ${content || '(no excerpt available; summarize from the title)'}`,
  ].join('\n');

  try {
    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        temperature: 0.3,
      },
    });

    const parsed = JSON.parse(response.text ?? '{}') as Partial<Summary>;
    if (parsed.summary) {
      return {
        summary: parsed.summary,
        tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 4) : [],
      };
    }
    logger.warn('Gemini returned no summary, falling back to excerpt', { url: item.url });
  } catch (err) {
    logger.error('Gemini summarization failed, falling back to excerpt', {
      url: item.url,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return { summary: fallbackSummary(item), tags: [] };
}

function fallbackSummary(item: CrawledItem): string {
  const excerpt = item.content.slice(0, 300).trim();
  return excerpt ? `${excerpt}…` : item.title;
}
