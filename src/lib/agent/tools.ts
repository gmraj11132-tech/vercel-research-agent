import { tool } from 'ai';
import { z } from 'zod';
import { briefToMarkdown, researchBriefSchema } from './schemas';
import {
  assertPublicHttpUrl,
  computeNumericStats,
  decodeHtmlEntities,
  evaluateMathExpression,
  extractReadableHtml,
} from './text-utils';

const DEFAULT_FETCH_TIMEOUT_MS = 8000;
const MAX_PAGE_BYTES = 1_000_000;

async function fetchWithTimeout(
  url: string,
  options: { accept?: string; timeoutMs?: number } = {},
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS,
  );
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'VercelResearchAgent/1.0 (+https://vercel.com)',
        Accept: options.accept ?? 'application/json, text/html;q=0.9, */*;q=0.8',
      },
      redirect: 'follow',
    });
  } finally {
    clearTimeout(timer);
  }
}

export const searchWikipedia = tool({
  description:
    'Search Wikipedia encyclopedic articles and summaries for foundational facts, definitions, dates, and reference links.',
  inputSchema: z.object({
    query: z.string().min(2).describe('Topic or entity name to look up on Wikipedia'),
    limit: z.number().int().min(1).max(6).default(4).describe('Maximum results to return'),
  }),
  execute: async ({ query, limit }) => {
    const endpoint = new URL('https://en.wikipedia.org/w/api.php');
    endpoint.searchParams.set('action', 'query');
    endpoint.searchParams.set('list', 'search');
    endpoint.searchParams.set('format', 'json');
    endpoint.searchParams.set('utf8', '1');
    endpoint.searchParams.set('srlimit', String(limit));
    endpoint.searchParams.set('srsearch', query);

    const response = await fetchWithTimeout(endpoint.toString());
    if (!response.ok) {
      throw new Error(`Wikipedia search returned HTTP ${response.status}`);
    }

    const payload = (await response.json()) as {
      query?: {
        search?: Array<{
          title: string;
          pageid: number;
          snippet: string;
          wordcount: number;
          timestamp: string;
        }>;
      };
    };

    const hits = payload.query?.search ?? [];
    const results = await Promise.all(
      hits.map(async (item, index) => {
        const slug = encodeURIComponent(item.title.replaceAll(' ', '_'));
        const articleUrl = `https://en.wikipedia.org/wiki/${slug}`;
        const cleanSnippet = decodeHtmlEntities(item.snippet.replace(/<[^>]+>/g, ''));

        let summaryExtract = '';
        if (index === 0) {
          try {
            const summaryRes = await fetchWithTimeout(
              `https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`,
            );
            if (summaryRes.ok) {
              const summaryJson = (await summaryRes.json()) as { extract?: string };
              summaryExtract = summaryJson.extract ?? '';
            }
          } catch {
            // Fall back to search snippet when REST summary is unavailable.
          }
        }

        return {
          title: item.title,
          url: articleUrl,
          snippet: cleanSnippet,
          summary: summaryExtract || cleanSnippet,
          wordCount: item.wordcount,
          updatedAt: item.timestamp,
        };
      }),
    );

    return {
      source: 'wikipedia',
      query,
      resultCount: results.length,
      results,
    };
  },
});

export const searchWebTopics = tool({
  description:
    'Search live web instant answers (DuckDuckGo) and engineering/tech discussions (Hacker News Algolia) for recent announcements, benchmarks, and public links.',
  inputSchema: z.object({
    query: z.string().min(2).describe('Search query string'),
    includeTechNews: z
      .boolean()
      .default(true)
      .describe('Whether to also query Hacker News stories for developer/industry context'),
  }),
  execute: async ({ query, includeTechNews }) => {
    const ddgUrl = new URL('https://api.duckduckgo.com/');
    ddgUrl.searchParams.set('q', query);
    ddgUrl.searchParams.set('format', 'json');
    ddgUrl.searchParams.set('no_html', '1');
    ddgUrl.searchParams.set('skip_disambig', '1');

    const hnUrl = new URL('https://hn.algolia.com/api/v1/search');
    hnUrl.searchParams.set('query', query);
    hnUrl.searchParams.set('tags', 'story');
    hnUrl.searchParams.set('hitsPerPage', '5');

    const [ddgRes, hnRes] = await Promise.all([
      fetchWithTimeout(ddgUrl.toString()).catch(() => null),
      includeTechNews ? fetchWithTimeout(hnUrl.toString()).catch(() => null) : Promise.resolve(null),
    ]);

    let instantAnswer: {
      heading: string;
      abstract: string;
      abstractUrl: string;
      abstractSource: string;
      relatedTopics: Array<{ text: string; url: string }>;
    } | null = null;

    if (ddgRes?.ok) {
      const ddgData = (await ddgRes.json()) as {
        Heading?: string;
        AbstractText?: string;
        AbstractURL?: string;
        AbstractSource?: string;
        RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
      };

      const relatedTopics = (ddgData.RelatedTopics ?? [])
        .filter((t) => Boolean(t.Text && t.FirstURL))
        .slice(0, 5)
        .map((t) => ({
          text: t.Text as string,
          url: t.FirstURL as string,
        }));

      if (ddgData.AbstractText || relatedTopics.length > 0) {
        instantAnswer = {
          heading: ddgData.Heading ?? query,
          abstract: ddgData.AbstractText ?? '',
          abstractUrl: ddgData.AbstractURL ?? '',
          abstractSource: ddgData.AbstractSource ?? 'DuckDuckGo',
          relatedTopics,
        };
      }
    }

    let techStories: Array<{
      title: string;
      url: string;
      points: number;
      comments: number;
      createdAt: string;
    }> = [];

    if (hnRes?.ok) {
      const hnData = (await hnRes.json()) as {
        hits?: Array<{
          objectID: string;
          title?: string;
          url?: string;
          points?: number;
          num_comments?: number;
          created_at?: string;
        }>;
      };
      techStories = (hnData.hits ?? [])
        .filter((hit) => Boolean(hit.title))
        .map((hit) => ({
          title: hit.title as string,
          url: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`,
          points: hit.points ?? 0,
          comments: hit.num_comments ?? 0,
          createdAt: hit.created_at ?? '',
        }));
    }

    return {
      source: 'web-topics',
      query,
      instantAnswer,
      techStories,
    };
  },
});

export const fetchWebPage = tool({
  description:
    'Fetch and extract clean readable text, title, description, and headings from a specific public HTTP(S) URL.',
  inputSchema: z.object({
    url: z.string().describe('Full public HTTP or HTTPS URL to inspect'),
  }),
  execute: async ({ url }) => {
    const safeUrl = assertPublicHttpUrl(url);
    const response = await fetchWithTimeout(safeUrl.toString(), {
      accept: 'text/html, application/json, text/plain;q=0.9',
    });

    if (!response.ok) {
      throw new Error(`Target URL returned HTTP ${response.status}`);
    }

    // Re-check final redirect target against SSRF policy before reading body.
    assertPublicHttpUrl(response.url);

    const contentType = response.headers.get('content-type') ?? 'text/plain';
    const rawText = await response.text();
    const boundedRaw = rawText.slice(0, MAX_PAGE_BYTES);

    if (contentType.includes('application/json') || contentType.includes('text/plain')) {
      return {
        url: response.url,
        contentType,
        title: safeUrl.hostname,
        description: '',
        headings: [],
        excerpt: boundedRaw.slice(0, 6000),
        contentLength: boundedRaw.length,
      };
    }

    const extracted = extractReadableHtml(boundedRaw, 6000);
    return {
      url: response.url,
      contentType,
      ...extracted,
    };
  },
});

export const calculateMetrics = tool({
  description:
    'Perform exact arithmetic evaluations (including pctChange, avg, sum, min, max, sqrt) or compute summary statistics over numeric datasets.',
  inputSchema: z.object({
    expression: z
      .string()
      .optional()
      .describe('Math expression e.g. "pctChange(120, 195)" or "(450 - 320) / 320 * 100"'),
    series: z
      .array(z.number())
      .optional()
      .describe('Optional numeric series for min, max, mean, median, stdDev, and % change'),
    label: z.string().default('Metric computation').describe('Short label describing the calculation'),
  }),
  execute: async ({ expression, series, label }) => {
    if (!expression && (!series || series.length === 0)) {
      throw new Error('Provide either an arithmetic expression or a non-empty numeric series.');
    }

    const evaluatedExpression = expression
      ? {
          expression,
          result: evaluateMathExpression(expression),
        }
      : null;

    const seriesStats = series && series.length > 0 ? computeNumericStats(series) : null;

    return {
      label,
      evaluatedExpression,
      seriesStats,
    };
  },
});

export const publishResearchBrief = tool({
  description:
    'Emit a structured, citation-backed Research Brief card in the UI once findings and evidence have been gathered.',
  inputSchema: researchBriefSchema,
  execute: async (brief) => {
    return {
      brief,
      markdown: briefToMarkdown(brief),
      publishedAt: new Date().toISOString(),
    };
  },
});

export const researchTools = {
  searchWikipedia,
  searchWebTopics,
  fetchWebPage,
  calculateMetrics,
  publishResearchBrief,
};
