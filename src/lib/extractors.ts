import * as cheerio from 'cheerio';
import {
  ExtractionResult,
  GroceryAisle,
  Ingredient,
  NutritionInfo,
  RecipeCategory,
  RecipeStep,
  SourcePlatform,
} from '@/types/recipe';
import {
  autoCategorizeRecipe,
  detectAisle,
  detectPlatform,
  extractTimerMinutes,
  parseIngredientLine,
} from './categorizer';

const BROWSER_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

const DEFAULT_FALLBACK_IMAGES: Record<RecipeCategory, string> = {
  Foods:
    'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
  Desserts:
    'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=900&q=80',
  Snacks:
    'https://images.unsplash.com/photo-1599490659213-e2b9527bd087?auto=format&fit=crop&w=900&q=80',
  Breakfast:
    'https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?auto=format&fit=crop&w=900&q=80',
  Drinks:
    'https://images.unsplash.com/photo-1544145945-f90425340c7e?auto=format&fit=crop&w=900&q=80',
  'Salads & Sides':
    'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&w=900&q=80',
  'Soups & Stews':
    'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=900&q=80',
};

interface ScrapedSource {
  url: string;
  platform: SourcePlatform;
  title: string;
  author: string;
  imageUrl: string;
  description: string;
  transcript: string;
  rawText: string;
  structuredRecipe?: Partial<ExtractionResult['recipe']>;
  warnings: string[];
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 5500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        ...BROWSER_HEADERS,
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseIsoDuration(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return 0;
  const match = iso.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!match) {
    const num = parseInt(iso, 10);
    return Number.isNaN(num) ? 0 : num;
  }
  const days = parseInt(match[1] || '0', 10);
  const hours = parseInt(match[2] || '0', 10);
  const mins = parseInt(match[3] || '0', 10);
  return days * 1440 + hours * 60 + mins;
}

function extractImageFromSchema(img: unknown): string {
  if (!img) return '';
  if (typeof img === 'string') return img;
  if (Array.isArray(img)) {
    for (const item of img) {
      const found = extractImageFromSchema(item);
      if (found) return found;
    }
    return '';
  }
  if (typeof img === 'object') {
    const obj = img as Record<string, unknown>;
    if (typeof obj.url === 'string') return obj.url;
    if (typeof obj.contentUrl === 'string') return obj.contentUrl;
  }
  return '';
}

function extractAuthorFromSchema(author: unknown): string {
  if (!author) return '';
  if (typeof author === 'string') return author;
  if (Array.isArray(author)) return extractAuthorFromSchema(author[0]);
  if (typeof author === 'object') {
    const obj = author as Record<string, unknown>;
    if (typeof obj.name === 'string') return obj.name;
  }
  return '';
}

function extractStepsFromSchema(instructions: unknown): RecipeStep[] {
  const steps: RecipeStep[] = [];
  const pushText = (text: string) => {
    const clean = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (clean.length > 3) {
      steps.push({
        stepNumber: steps.length + 1,
        instruction: clean,
        timerMinutes: extractTimerMinutes(clean),
      });
    }
  };

  const walk = (node: unknown) => {
    if (!node) return;
    if (typeof node === 'string') {
      const parts = node.split(/\n+/).map((s) => s.trim()).filter(Boolean);
      parts.forEach(pushText);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node === 'object') {
      const obj = node as Record<string, unknown>;
      if (obj.itemListElement) {
        walk(obj.itemListElement);
      } else if (typeof obj.text === 'string') {
        pushText(obj.text);
      } else if (typeof obj.name === 'string') {
        pushText(obj.name);
      }
    }
  };

  walk(instructions);
  return steps;
}

function parseNumberFromString(val: unknown): number {
  if (typeof val === 'number') return Math.round(val);
  if (typeof val === 'string') {
    const m = val.match(/(\d+(?:\.\d+)?)/);
    if (m) return Math.round(parseFloat(m[1]));
  }
  return 0;
}

function findRecipeNodeInObject(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const res = findRecipeNodeInObject(item);
      if (res) return res;
    }
    return null;
  }
  const obj = node as Record<string, unknown>;
  const t = obj['@type'];
  const isRecipe =
    t === 'Recipe' ||
    (Array.isArray(t) && t.some((x) => typeof x === 'string' && x.toLowerCase() === 'recipe'));
  if (isRecipe) return obj;
  if (obj['@graph']) return findRecipeNodeInObject(obj['@graph']);
  return null;
}

function findRecipeJsonLd($: cheerio.CheerioAPI): Record<string, unknown> | null {
  const scripts = $('script[type="application/ld+json"]').toArray();
  for (const el of scripts) {
    const raw = $(el).contents().text();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      const found = findRecipeNodeInObject(parsed);
      if (found) return found;
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
}

function buildRecipeFromJsonLd(
  jsonLd: Record<string, unknown>,
  url: string,
  fallback: { title?: string; description?: string; imageUrl?: string; author?: string }
): Partial<ExtractionResult['recipe']> | null {
  const ldTitle =
    typeof jsonLd.name === 'string' ? decodeHtmlEntities(jsonLd.name) : fallback.title || 'Web Recipe';
  const ldDesc =
    typeof jsonLd.description === 'string'
      ? decodeHtmlEntities(jsonLd.description)
      : fallback.description || '';
  const ldImg = extractImageFromSchema(jsonLd.image) || fallback.imageUrl || '';
  const ldAuthor = extractAuthorFromSchema(jsonLd.author) || fallback.author || 'Website';

  const rawIngredients = Array.isArray(jsonLd.recipeIngredient)
    ? jsonLd.recipeIngredient.map((s) => decodeHtmlEntities(String(s)))
    : [];
  const ingredients: Ingredient[] = rawIngredients.map((line, i) =>
    parseIngredientLine(line, i)
  );
  const steps = extractStepsFromSchema(jsonLd.recipeInstructions);

  if (ingredients.length === 0 || steps.length === 0) return null;

  const prepTimeMinutes = parseIsoDuration(jsonLd.prepTime as string);
  const cookTimeMinutes =
    parseIsoDuration(jsonLd.cookTime as string) ||
    Math.max(0, parseIsoDuration(jsonLd.totalTime as string) - prepTimeMinutes);

  const yieldRaw = Array.isArray(jsonLd.recipeYield)
    ? jsonLd.recipeYield[0]
    : jsonLd.recipeYield;
  const servings = parseNumberFromString(yieldRaw) || 4;

  const rawCategories = [
    ...(Array.isArray(jsonLd.recipeCategory)
      ? jsonLd.recipeCategory
      : jsonLd.recipeCategory
      ? [String(jsonLd.recipeCategory)]
      : []),
    ...(Array.isArray(jsonLd.recipeCuisine)
      ? jsonLd.recipeCuisine
      : jsonLd.recipeCuisine
      ? [String(jsonLd.recipeCuisine)]
      : []),
  ];

  const keywords =
    typeof jsonLd.keywords === 'string'
      ? jsonLd.keywords.split(',').map((k) => k.trim()).filter(Boolean)
      : Array.isArray(jsonLd.keywords)
      ? jsonLd.keywords.map(String)
      : [];

  let nutrition: NutritionInfo | undefined;
  if (jsonLd.nutrition && typeof jsonLd.nutrition === 'object') {
    const n = jsonLd.nutrition as Record<string, unknown>;
    const calories = parseNumberFromString(n.calories);
    if (calories > 0) {
      nutrition = {
        calories,
        protein: parseNumberFromString(n.proteinContent),
        carbs: parseNumberFromString(n.carbohydrateContent),
        fat: parseNumberFromString(n.fatContent),
      };
    }
  }

  const category = autoCategorizeRecipe(
    ldTitle,
    ldDesc,
    ingredients.map((i) => i.name),
    [...rawCategories, ...keywords],
    rawCategories[0]
  );

  return {
    title: ldTitle,
    description: ldDesc,
    author: ldAuthor,
    imageUrl: ldImg || DEFAULT_FALLBACK_IMAGES[category],
    sourceUrl: url,
    sourcePlatform: 'website',
    category,
    tags: Array.from(new Set([...rawCategories, ...keywords])).slice(0, 5),
    prepTimeMinutes: prepTimeMinutes || 10,
    cookTimeMinutes: cookTimeMinutes || 15,
    servings,
    difficulty:
      steps.length <= 5 && prepTimeMinutes + cookTimeMinutes <= 30
        ? 'Easy'
        : steps.length <= 9
        ? 'Medium'
        : 'Hard',
    ingredients,
    steps,
    nutrition,
  };
}

function extractYouTubeId(url: string): string | null {
  const patterns = [
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/watch\?[^#]*v=([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
  ];
  for (const pat of patterns) {
    const m = url.match(pat);
    if (m) return m[1];
  }
  return null;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, '/');
}

async function scrapeYouTube(url: string, platform: SourcePlatform): Promise<ScrapedSource> {
  const warnings: string[] = [];
  const videoId = extractYouTubeId(url);
  let title = '';
  let author = '';
  let imageUrl = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
  let description = '';
  let transcript = '';

  // Run oEmbed and watch page fetch IN PARALLEL to cut latency in half
  const [oembedResult, pageResult] = await Promise.allSettled([
    fetchWithTimeout(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
      {},
      4000
    ).then((r) => (r.ok ? r.json() : null)),
    videoId
      ? fetchWithTimeout(`https://www.youtube.com/watch?v=${videoId}`, {}, 5500).then((r) =>
          r.ok ? r.text() : ''
        )
      : Promise.resolve(''),
  ]);

  if (oembedResult.status === 'fulfilled' && oembedResult.value) {
    const oembed = oembedResult.value;
    title = oembed.title || title;
    author = oembed.author_name || author;
    imageUrl = oembed.thumbnail_url || imageUrl;
  }

  if (pageResult.status === 'fulfilled' && pageResult.value) {
    const html = pageResult.value;
    let captionUrl = '';

    const playerMatch = html.match(/ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});/);
    if (playerMatch) {
      try {
        const player = JSON.parse(playerMatch[1]);
        const details = player?.videoDetails;
        if (details) {
          title = details.title || title;
          author = details.author || author;
          description = details.shortDescription || description;
          const thumbs = details.thumbnail?.thumbnails;
          if (Array.isArray(thumbs) && thumbs.length > 0) {
            imageUrl = thumbs[thumbs.length - 1].url || imageUrl;
          }
        }
        const tracks = player?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
        if (Array.isArray(tracks) && tracks.length > 0) {
          const enTrack =
            tracks.find((t: { languageCode?: string }) => t.languageCode?.startsWith('en')) ||
            tracks[0];
          if (enTrack?.baseUrl) captionUrl = enTrack.baseUrl;
        }
      } catch {
        // Fallback regex for description
      }
    }

    if (!description) {
      const descMatch = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
      if (descMatch) {
        try {
          description = JSON.parse(`"${descMatch[1]}"`);
        } catch {
          description = descMatch[1];
        }
      }
    }

    // Only fetch spoken captions if the description doesn't already include a full recipe
    const descHasRecipe =
      description.length > 260 &&
      /(ingredients|cup|tbsp|tsp|oz|grams?|\bg\b|instructions|directions)/i.test(description);

    if (captionUrl && !descHasRecipe) {
      try {
        const capRes = await fetchWithTimeout(captionUrl, {}, 3500);
        if (capRes.ok) {
          const xml = await capRes.text();
          const $xml = cheerio.load(xml, { xmlMode: true });
          transcript = $xml('text')
            .map((_, el) => decodeHtmlEntities($xml(el).text()))
            .get()
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();
        }
      } catch {
        // Proceed with description + title
      }
    }
  } else if (videoId) {
    warnings.push('Could not fetch full YouTube page; using available metadata.');
  }

  const rawText = [
    title ? `Title: ${title}` : '',
    author ? `Creator: ${author}` : '',
    description ? `Video Description:\n${description.slice(0, 3500)}` : '',
    transcript ? `Spoken Transcript:\n${transcript.slice(0, 4000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return {
    url,
    platform,
    title: title || 'YouTube Recipe',
    author: author || 'YouTube Creator',
    imageUrl,
    description,
    transcript,
    rawText,
    warnings,
  };
}

async function fetchSupadataTranscript(url: string): Promise<string> {
  const apiKey = (process.env.SUPADATA_API_KEY || '').trim();
  if (!apiKey) return '';
  try {
    const endpoint = `https://api.supadata.ai/v1/transcript?url=${encodeURIComponent(
      url
    )}&lang=en&mode=auto&text=true`;
    const res = await fetchWithTimeout(
      endpoint,
      {
        headers: { 'x-api-key': apiKey },
      },
      12000
    );

    const parseContent = (payload: Record<string, unknown>): string => {
      if (typeof payload.content === 'string') return payload.content.trim();
      if (Array.isArray(payload.content)) {
        return payload.content
          .map((seg) =>
            typeof seg === 'object' && seg && 'text' in seg
              ? String((seg as { text?: unknown }).text || '')
              : ''
          )
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
      }
      return '';
    };

    if (res.status === 200) {
      const data = (await res.json()) as Record<string, unknown>;
      return parseContent(data);
    }

    // Handle async speech-to-text job (HTTP 202 Accepted)
    if (res.status === 202) {
      const accepted = (await res.json()) as { jobId?: string };
      if (!accepted.jobId) return '';
      for (let attempt = 0; attempt < 12; attempt++) {
        await new Promise((r) => setTimeout(r, 1500));
        const pollRes = await fetchWithTimeout(
          `https://api.supadata.ai/v1/transcript/${encodeURIComponent(accepted.jobId)}`,
          { headers: { 'x-api-key': apiKey } },
          6000
        );
        if (!pollRes.ok) break;
        const job = (await pollRes.json()) as Record<string, unknown>;
        if (job.status === 'completed') {
          return parseContent(job);
        }
        if (job.status === 'failed') break;
      }
    }
    return '';
  } catch {
    return '';
  }
}

function isGenericLoginBoilerplate(s: string): boolean {
  return (
    !s ||
    /^(instagram|login\s*[•·-]\s*instagram)$/i.test(s.trim()) ||
    /create an account or log in to instagram/i.test(s)
  );
}

/**
 * Downloads an expiring CDN thumbnail (Instagram/TikTok) server-side and encodes it
 * as a permanent data URL (only ~25–80 KB JPEG) so it never expires or gets CORP-blocked.
 */
export async function inlineImageAsDataUrl(rawUrl: string): Promise<string> {
  if (!rawUrl || rawUrl.startsWith('data:')) return rawUrl;
  try {
    const res = await fetchWithTimeout(
      rawUrl,
      {
        headers: {
          'User-Agent': BROWSER_HEADERS['User-Agent'],
          Accept: 'image/jpeg,image/webp,image/png,image/*;q=0.8',
        },
      },
      7000
    );
    if (!res.ok) return rawUrl;
    const contentType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    if (!contentType.startsWith('image/')) return rawUrl;
    const buf = Buffer.from(await res.arrayBuffer());
    // Stay safely inside Firestore 1 MiB document limits (~560 KB base64 max)
    if (buf.byteLength === 0 || buf.byteLength > 420_000) return rawUrl;
    return `data:${contentType};base64,${buf.toString('base64')}`;
  } catch {
    return rawUrl;
  }
}

export class ThumbnailRateLimitError extends Error {
  constructor(message = 'Thumbnail service rate-limited (429). Retrying shortly...') {
    super(message);
    this.name = 'ThumbnailRateLimitError';
  }
}

let jinaKeyDepleted = false;

async function fetchJinaText(
  targetUrl: string,
  extraHeaders: Record<string, string>,
  timeoutMs: number,
  preferKeyless = false
): Promise<{ ok: boolean; status: number; text: string }> {
  const jinaKey = (process.env.JINA_API_KEY || '').trim();
  const tryOrder: boolean[] = preferKeyless
    ? jinaKey && !jinaKeyDepleted
      ? [false, true]
      : [false]
    : jinaKey && !jinaKeyDepleted
    ? [true, false]
    : [false];

  let lastStatus = 0;
  for (const useKey of tryOrder) {
    const headers: Record<string, string> = {
      Accept: 'text/plain',
      ...extraHeaders,
    };
    if (useKey && jinaKey) {
      headers.Authorization = `Bearer ${jinaKey}`;
    }
    try {
      const res = await fetchWithTimeout(`https://r.jina.ai/${targetUrl}`, { headers }, timeoutMs);
      lastStatus = res.status;
      if (res.ok) {
        return { ok: true, status: res.status, text: await res.text() };
      }
      if (useKey && (res.status === 401 || res.status === 402)) {
        // Key balance exhausted or invalid — fall back to free keyless Jina immediately
        jinaKeyDepleted = true;
        continue;
      }
      if (!useKey && res.status === 429) {
        continue;
      }
      // Non-retryable HTTP status (403, 451, 404, etc.) — fail fast instead of burning another timeout
      break;
    } catch {
      // Timeout / network abort — don't burn a second full timeout on the same host
      break;
    }
  }
  return { ok: false, status: lastStatus, text: '' };
}

/**
 * Fetches the exact cover thumbnail for an Instagram Reel/Post via Jina HTML head og:image
 * (100% accurate to the post itself, uses keyless Jina first so it never burns token balance),
 * with Microlink OpenGraph fallback.
 */
async function fetchExactInstagramThumbnailUrl(
  url: string,
  throwOnRateLimit = false
): Promise<string> {
  const scMatch = url.match(
    /instagram\.com\/(?:[^/?#]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]+)/i
  );
  // Prefer /p/<shortcode>/ first — avoids Instagram's /reel/ -> login (?is_from_rle) redirect
  const canonicalUrl = scMatch ? `https://www.instagram.com/p/${scMatch[1]}/` : url;
  let sawRateLimit = false;

  // 1. Keyless Jina Reader with X-Target-Selector: head (6x smaller, ~450ms, 0 token cost)
  const jinaRes = await fetchJinaText(
    canonicalUrl,
    { 'X-Return-Format': 'html', 'X-Target-Selector': 'head' },
    9000,
    true
  );
  if (jinaRes.status === 429) sawRateLimit = true;

  if (jinaRes.ok && jinaRes.text) {
    const html = jinaRes.text;
    const ogMatch =
      html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i) ||
      html.match(/content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
    const posterMatch = html.match(/poster=["']([^"']+)["']/i);
    const rawUrl = (ogMatch?.[1] || posterMatch?.[1] || '').replace(/&amp;/g, '&').trim();
    if (rawUrl && rawUrl.startsWith('http')) return rawUrl;
  }

  // 2. Microlink public OpenGraph fallback (only real http(s) CDN thumbnails, never Instagram logo PNGs)
  try {
    const mr = await fetchWithTimeout(
      `https://api.microlink.io/?url=${encodeURIComponent(canonicalUrl)}`,
      {},
      7000
    );
    if (mr.status === 429) sawRateLimit = true;
    if (mr.ok) {
      const mj = (await mr.json()) as { data?: { image?: { url?: string } } };
      const img = (mj?.data?.image?.url || '').trim();
      if (img.startsWith('http') && !img.includes('static.cdninstagram.com')) {
        return img;
      }
    }
  } catch {
    // Ignore
  }

  if (sawRateLimit && throwOnRateLimit) {
    throw new ThumbnailRateLimitError();
  }
  return '';
}

async function fetchWordPressOEmbed(
  targetUrl: string,
  timeoutMs = 2500
): Promise<{ title: string; author: string; imageUrl: string; providerName: string } | null> {
  try {
    const parsed = new URL(targetUrl);
    if (isRedirectShortenerHost(parsed.hostname)) return null;
    const oembedUrl = `${parsed.origin}/wp-json/oembed/1.0/embed?url=${encodeURIComponent(
      targetUrl
    )}`;
    const res = await fetchWithTimeout(
      oembedUrl,
      { headers: { Accept: 'application/json' } },
      timeoutMs
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      provider_name?: string;
      thumbnail_url?: string;
    };
    const imageUrl =
      typeof data.thumbnail_url === 'string' && data.thumbnail_url.startsWith('http')
        ? data.thumbnail_url
        : '';
    const author =
      typeof data.author_name === 'string' && !isPlaceholderAuthor(data.author_name)
        ? data.author_name.trim()
        : typeof data.provider_name === 'string' && !isPlaceholderAuthor(data.provider_name)
        ? data.provider_name.trim()
        : '';
    const title = typeof data.title === 'string' ? decodeHtmlEntities(data.title).trim() : '';
    const providerName =
      typeof data.provider_name === 'string' ? data.provider_name.trim() : '';
    if (!imageUrl && !author && !title) return null;
    return { title, author, imageUrl, providerName };
  } catch {
    return null;
  }
}

async function fetchMicrolinkImage(targetUrl: string, timeoutMs = 3500): Promise<string> {
  try {
    const res = await fetchWithTimeout(
      `https://api.microlink.io/?url=${encodeURIComponent(targetUrl)}`,
      { headers: { Accept: 'application/json' } },
      timeoutMs
    );
    if (!res.ok) return '';
    const data = (await res.json()) as {
      status?: string;
      data?: { image?: { url?: string } };
    };
    const img = data?.data?.image?.url || '';
    if (img && img.startsWith('http') && !/favicon|logo|icon|avatar/i.test(img)) {
      return img;
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Fetches and permanently inlines the real thumbnail for any recipe URL (Instagram, TikTok, YouTube, Website).
 * Used both in parallel during Bulk Import fast-path and by /api/thumbnail for backfilling existing recipes.
 */
export async function fetchPermanentThumbnail(
  url: string,
  options?: { throwOnRateLimit?: boolean }
): Promise<string> {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) return '';
  const platform = detectPlatform(cleanUrl);

  if (platform === 'youtube' || platform === 'youtube_shorts') {
    const vid = extractYouTubeId(cleanUrl);
    return vid ? `https://i.ytimg.com/vi/${vid}/hqdefault.jpg` : '';
  }

  if (platform === 'instagram') {
    let target = cleanUrl;
    if (!/instagram\.com\/(?:reels?|p|tv)\/[A-Za-z0-9_-]+/i.test(target)) {
      try {
        const r = await fetchWithTimeout(target, {}, 4500);
        if (r.url) target = r.url;
      } catch {
        // Keep original
      }
    }
    const rawThumb = await fetchExactInstagramThumbnailUrl(
      target,
      Boolean(options?.throwOnRateLimit)
    );
    if (!rawThumb) return '';
    return inlineImageAsDataUrl(rawThumb);
  }

  if (platform === 'tiktok') {
    try {
      const res = await fetchWithTimeout(cleanUrl, {}, 6000);
      if (res.ok) {
        const html = await res.text();
        const $ = cheerio.load(html);
        let cover = $('meta[property="og:image"]').attr('content') || '';
        const rehydration = $('#__UNIVERSAL_DATA_FOR_REHYDRATION__').text();
        if (rehydration) {
          try {
            const data = JSON.parse(rehydration);
            const item =
              data?.['__DEFAULT_SCOPE__']?.['webapp.video-detail']?.itemInfo?.itemStruct;
            cover = item?.video?.originCover || item?.video?.cover || cover;
          } catch {
            // Ignore
          }
        }
        if (cover) return inlineImageAsDataUrl(cover);
      }
    } catch {
      // Ignore
    }
    return '';
  }

  // Standard recipe website: race Direct HTML + WordPress oEmbed in parallel (~250ms on WP food blogs!)
  let resolvedWebUrl = cleanUrl;
  const [directImgResult, oembedResult] = await Promise.allSettled([
    (async () => {
      const res = await fetchWithTimeout(cleanUrl, {}, 3500);
      if (res.url) resolvedWebUrl = res.url;
      if (!res.ok) return '';
      const html = await res.text();
      const $ = cheerio.load(html);
      const jsonLd = findRecipeJsonLd($);
      const rawImg =
        (jsonLd ? extractImageFromSchema(jsonLd.image) : '') ||
        $('meta[property="og:image:secure_url"]').attr('content') ||
        $('meta[property="og:image"]').attr('content') ||
        $('meta[name="twitter:image"]').attr('content') ||
        $('meta[name="twitter:image:src"]').attr('content') ||
        '';
      if (!rawImg) return '';
      try {
        return new URL(rawImg, resolvedWebUrl).href;
      } catch {
        return rawImg;
      }
    })(),
    fetchWordPressOEmbed(cleanUrl, 2500),
  ]);

  if (directImgResult.status === 'fulfilled' && directImgResult.value) {
    return directImgResult.value;
  }
  if (oembedResult.status === 'fulfilled' && oembedResult.value?.imageUrl) {
    return oembedResult.value.imageUrl;
  }

  // If redirect shortlink resolved to a real host (e.g. share.google -> blog), try WP oEmbed + Microlink + Jina in parallel
  const [resolvedOembed, microlinkImg, jinaImg] = await Promise.all([
    resolvedWebUrl !== cleanUrl ? fetchWordPressOEmbed(resolvedWebUrl, 2000) : Promise.resolve(null),
    fetchMicrolinkImage(resolvedWebUrl, 3500),
    fetchJinaText(cleanUrl, {}, 4500, true)
      .then((r) =>
        r.ok && r.text && !isBlockedWebPageText(r.text) ? extractMarkdownHeroImage(r.text) : ''
      )
      .catch(() => ''),
  ]);

  return resolvedOembed?.imageUrl || microlinkImg || jinaImg || '';
}

/**
 * Instagram-block workaround: fetch a Reel through Jina Reader (r.jina.ai).
 *
 * Instagram blocks direct server-side fetches (login wall + datacenter-IP
 * blocks) and its embed pages no longer ship parseable caption markup, so the
 * old scraping path returns nothing. Jina renders the page from its own
 * infrastructure and returns the full caption as markdown, which we parse
 * here. Works without an API key (rate-limited); set JINA_API_KEY for more.
 */
async function fetchJinaInstagram(url: string): Promise<{
  author: string;
  caption: string;
  imageUrl: string;
} | null> {
  const [mdRes, ogThumbUrl] = await Promise.all([
    fetchJinaText(url, {}, 8000, false),
    fetchExactInstagramThumbnailUrl(url, false),
  ]);
  const md = mdRes.ok ? mdRes.text : '';

  // Private/deleted/blocked posts come back with a CAPTCHA warning and no content
  if (!md.trim() || /warning:.*captcha/i.test(md)) return null;

  // Expected shape: Title: {author} on Instagram: "{caption}"\n\nURL Source: ...
  const titleBlock = md
    .match(/^Title:\s*([\s\S]*?)(?:\n\nURL Source:|\n\nMarkdown Content:|$)/)?.[1]
    ?.trim();
  if (!titleBlock) return null;

  let author = '';
  let caption = '';
  const igMatch = titleBlock.match(/^([\s\S]*?)\s+on Instagram:\s*"([\s\S]*)"$/);
  if (igMatch) {
    author = igMatch[1].trim();
    caption = igMatch[2].trim();
  } else {
    caption = titleBlock;
  }
  if (isGenericLoginBoilerplate(caption)) return null;

  // Prefer the exact og:image from HTML; fall back to non-avatar CDN image in markdown, then inline permanently
  let rawImageUrl = ogThumbUrl;
  if (!rawImageUrl) {
    const imgUrls =
      md
        .match(/https:\/\/[^\s)"']*/g)
        ?.filter((u) => u.includes('cdninstagram.com') || u.includes('fbcdn.net')) || [];
    const isProfilePic = (u: string) =>
      u.includes('s150x150') || u.includes('s320x320') || /\/v\/t51\.(2885|82787)-19\//.test(u);
    const contentImgs = imgUrls.filter((u) => !isProfilePic(u));
    rawImageUrl = contentImgs.find((u) => u.includes('t51.71878-15')) || contentImgs[0] || '';
  }
  const imageUrl = rawImageUrl ? await inlineImageAsDataUrl(rawImageUrl) : '';

  return { author, caption, imageUrl };
}

function looksLikeWrittenRecipe(text: string): boolean {
  if (!text || text.trim().length < 80) return false;
  return (
    /(?:\d+\s*(?:g|kg|ml|l|oz|lb|lbs|tbsp|tsp|cups?)\b|[¼½¾⅓⅔]|\b\d+\/\d+\b|\b(?:ingredients|instructions|directions|method|recipe:|step\s*1|tbsp|tsp|tablespoons?|teaspoons?|cups?|grams?|ounces?|cloves?|pinch|preheat|air\s*fry|bake\s+for|simmer\s+for)\b)/i.test(
      text
    )
  );
}

/**
 * Checks whether a post's title/caption/hashtags actually relate to food, cooking,
 * baking, drinks, or recipes so we NEVER waste Supadata audio credits on non-recipe videos.
 */
function looksLikeFoodOrRecipePost(title: string, description: string): boolean {
  const hay = `${title || ''} ${description || ''}`.toLowerCase();
  if (!hay.trim()) return false;
  return /\b(recipe|recipes|cook|cooking|bake|baking|baked|food|foodie|meal|meals|mealprep|dinner|lunch|breakfast|brunch|snack|snacks|dessert|desserts|sweet|savory|dish|kitchen|chef|homemade|delicious|yummy|tasty|eat|eating|eats|protein|macro|macros|calories|kcal|airfryer|air fryer|oven|skillet|pan|fry|fried|roast|roasted|grill|grilled|boil|simmer|whisk|dough|batter|sauce|dip|dressing|marinade|glaze|pasta|noodle|noodles|ramen|rice|chicken|beef|steak|pork|salmon|shrimp|fish|tofu|egg|eggs|cheese|butter|garlic|onion|avocado|potato|tomato|salad|soup|stew|curry|taco|tacos|burger|pizza|sandwich|wrap|bowl|cake|cookie|cookies|brownie|brownies|pie|tart|muffin|pancake|waffle|oats|oatmeal|bread|toast|smoothie|latte|matcha|coffee|tea|drink|cocktail|mocktail|chocolate|vanilla|cinnamon|honey|sugar|flour|cream|yogurt|ingredients|servings|prep time|cook time|tbsp|tsp|cups?)\b|#(?:food|recipe|cook|bak|dinner|lunch|breakfast|dessert|snack|mealprep|highprotein|easyrecipe|cooking|foodie|eat|chef|kitchen|yummy|tasty)/i.test(
    hay
  );
}

async function scrapeTikTok(
  url: string,
  skipNonRecipes = false,
  allowSupadata = true
): Promise<ScrapedSource> {
  const warnings: string[] = [];
  let finalUrl = url;
  let title = '';
  let author = '';
  let imageUrl = '';
  let description = '';
  let canonicalVideoId = '';

  const vidFromInput = url.match(/\/video\/(\d+)/);
  if (vidFromInput) canonicalVideoId = vidFromInput[1];
  const isTikTokV = /tiktokv\.com/i.test(url);

  // Run direct fetch (resolves tiktokv.com -> tiktok.com & gets full rehydration JSON)
  // and official TikTok oEmbed (only when already a standard tiktok.com URL) IN PARALLEL
  const [pageResult, oembedResult] = await Promise.allSettled([
    fetchWithTimeout(url, {}, 5500).then(async (res) => ({
      finalUrl: res.url || url,
      html: res.ok ? await res.text() : '',
    })),
    !isTikTokV
      ? fetchWithTimeout(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
          {},
          4000
        ).then((r) => (r.ok ? r.json() : null))
      : Promise.resolve(null),
  ]);

  if (pageResult.status === 'fulfilled' && pageResult.value.html) {
    finalUrl = pageResult.value.finalUrl;
    const $ = cheerio.load(pageResult.value.html);
    title = $('meta[property="og:title"]').attr('content') || '';
    description = $('meta[property="og:description"]').attr('content') || '';
    imageUrl = $('meta[property="og:image"]').attr('content') || '';

    const rehydration = $('#__UNIVERSAL_DATA_FOR_REHYDRATION__').text();
    if (rehydration) {
      try {
        const data = JSON.parse(rehydration);
        const itemStruct =
          data?.['__DEFAULT_SCOPE__']?.['webapp.video-detail']?.itemInfo?.itemStruct;
        if (itemStruct) {
          description = itemStruct.desc || description;
          const uniqueId = itemStruct.author?.uniqueId || '';
          const videoId = itemStruct.id || canonicalVideoId;
          if (uniqueId && videoId) {
            finalUrl = `https://www.tiktok.com/@${uniqueId}/video/${videoId}`;
          }
          author =
            itemStruct.author?.nickname ||
            (uniqueId ? `@${uniqueId}` : author);
          imageUrl =
            itemStruct.video?.originCover ||
            itemStruct.video?.cover ||
            imageUrl;
        }
      } catch {
        // Ignore parse errors
      }
    }
  }

  if (oembedResult.status === 'fulfilled' && oembedResult.value) {
    const oembed = oembedResult.value;
    if (!description && oembed.title) description = oembed.title;
    title = oembed.title || title;
    author = oembed.author_name || oembed.author_unique_id || author;
    imageUrl = imageUrl || oembed.thumbnail_url || '';
  } else if (finalUrl !== url && !description) {
    // If short vm.tiktok.com redirected to full URL, try oEmbed once on the resolved URL
    try {
      const r = await fetchWithTimeout(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(finalUrl)}`,
        {},
        3500
      );
      if (r.ok) {
        const oembed = await r.json();
        if (!description && oembed.title) description = oembed.title;
        title = oembed.title || title;
        author = oembed.author_name || oembed.author_unique_id || author;
        imageUrl = imageUrl || oembed.thumbnail_url || '';
      }
    } catch {
      // Ignore
    }
  }

  let transcript = '';
  // Only call Supadata for spoken audio if:
  // 1) allowSupadata is enabled,
  // 2) Recipe is NOT already written in the caption, AND
  // 3) Either it's a single manual import, OR (in Bulk Import) the caption/title actually looks like a food/recipe post!
  const shouldUseSupadata =
    allowSupadata &&
    !looksLikeWrittenRecipe(description) &&
    (!skipNonRecipes || looksLikeFoodOrRecipePost(title, description));

  if (shouldUseSupadata) {
    transcript = await fetchSupadataTranscript(finalUrl);
  }

  if (!description && !title && !transcript) {
    warnings.push(
      'TikTok limited public metadata for this link. Paste the video caption or recipe notes below for best results.'
    );
  }

  const rawText = [
    title ? `TikTok Title: ${title}` : '',
    author ? `Creator: ${author}` : '',
    description ? `Caption & Hashtags:\n${description}` : '',
    transcript ? `Spoken Transcript:\n${transcript.slice(0, 4000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  // Inline expiring TikTok CDN cover thumbnails permanently so they never break after 24h
  if (imageUrl && imageUrl.includes('tiktokcdn')) {
    imageUrl = await inlineImageAsDataUrl(imageUrl);
  }

  return {
    url: finalUrl,
    platform: 'tiktok',
    title: title || 'TikTok Recipe',
    author: author || 'TikTok Creator',
    imageUrl,
    description,
    transcript,
    rawText,
    warnings,
  };
}

async function scrapeInstagram(
  url: string,
  skipNonRecipes = false,
  allowSupadata = true
): Promise<ScrapedSource> {
  const warnings: string[] = [];
  let resolvedUrl = url;
  let title = '';
  let author = '';
  let imageUrl = '';
  let description = '';

  const extractShortcode = (u: string) => {
    const direct = u.match(
      /instagram\.com\/(?:[^/?#]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]+)/i
    )?.[1];
    if (direct) return direct;
    try {
      return (
        decodeURIComponent(u).match(
          /instagram\.com\/(?:[^/?#]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]+)/i
        )?.[1] || null
      );
    } catch {
      return null;
    }
  };

  let shortcode = extractShortcode(url);

  // If Instagram Android shared a /share/... redirect link, resolve it first to get the shortcode
  let directHtml = '';
  if (!shortcode) {
    try {
      const res = await fetchWithTimeout(url, {}, 4500);
      resolvedUrl = res.url || url;
      shortcode = extractShortcode(resolvedUrl);
      if (res.ok) directHtml = await res.text();
    } catch {
      // Continue
    }
  }

  // Stage 1 (Instagram-block workaround): Jina Reader renders the Reel from its
  // own infrastructure and returns the caption as markdown. If Instagram ever
  // blocks or changes this route, the stages below automatically take over.
  const canonicalUrl = shortcode
    ? `https://www.instagram.com/p/${shortcode}/`
    : resolvedUrl;
  const jina = await fetchJinaInstagram(canonicalUrl);
  if (jina) {
    if (jina.caption) description = jina.caption;
    if (jina.author && !author) author = jina.author;
    if (jina.imageUrl && !imageUrl) imageUrl = jina.imageUrl;
  }

  // Stage 2 (auto-fallback): official public captioned embed page + direct
  // OpenGraph page, in parallel
  if (!description) {
    const [embedResult, directResult] = await Promise.allSettled([
      shortcode
        ? fetchWithTimeout(
            `https://www.instagram.com/p/${shortcode}/embed/captioned/`,
            {},
            4500
          ).then((r) => (r.ok ? r.text() : ''))
        : Promise.resolve(''),
      directHtml
        ? Promise.resolve(directHtml)
        : fetchWithTimeout(resolvedUrl, {}, 4500).then((r) => (r.ok ? r.text() : '')),
    ]);

    if (embedResult.status === 'fulfilled' && embedResult.value) {
      const html = embedResult.value;
      const $ = cheerio.load(html);

      // 1. Try embedded JSON payload inside official embed page (often holds full untruncated caption)
      const captionJsonMatch = html.match(
        /"edge_media_to_caption"\s*:\s*\{\s*"edges"\s*:\s*\[\s*\{\s*"node"\s*:\s*\{\s*"text"\s*:\s*"((?:[^"\\]|\\.)*)"/
      );
      if (captionJsonMatch) {
        try {
          description = JSON.parse(`"${captionJsonMatch[1]}"`);
        } catch {
          // Fallback to DOM
        }
      }

      const userJsonMatch = html.match(/"owner"\s*:\s*\{[^}]*"username"\s*:\s*"([^"]+)"/);
      if (userJsonMatch) {
        author = `@${userJsonMatch[1]}`;
      }

      const imgJsonMatch = html.match(/"display_url"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (imgJsonMatch) {
        try {
          imageUrl = JSON.parse(`"${imgJsonMatch[1]}"`);
        } catch {
          // Fallback to DOM
        }
      }

      // 2. Fallback to DOM selectors on the captioned embed page
      if (!description) {
        $('.CaptionComments, .CaptionUsername').remove();
        const caption = $('.Caption').text().replace(/\s+/g, ' ').trim();
        if (caption && !isGenericLoginBoilerplate(caption)) description = caption;
      }
      if (!author) {
        const username = $('.UsernameText').first().text().trim();
        if (username) author = username.startsWith('@') ? username : `@${username}`;
      }
      if (!imageUrl) {
        imageUrl =
          $('.EmbeddedMediaImage').attr('src') ||
          $('img.EmbeddedMediaImage').attr('src') ||
          $('meta[property="og:image"]').attr('content') ||
          '';
      }
    }

    if ((!description || !imageUrl) && directResult.status === 'fulfilled' && directResult.value) {
      const $ = cheerio.load(directResult.value);
      const ogTitle = $('meta[property="og:title"]').attr('content') || '';
      const ogDesc =
        $('meta[property="og:description"]').attr('content') ||
        $('meta[name="description"]').attr('content') ||
        '';
      const ogImg = $('meta[property="og:image"]').attr('content') || '';

      if (!title && !isGenericLoginBoilerplate(ogTitle)) title = ogTitle;
      if (!description && !isGenericLoginBoilerplate(ogDesc)) description = ogDesc;
      if (!imageUrl && ogImg) imageUrl = ogImg;
    }
  }

  // Stage 3: If caption/comments still don't contain the written recipe, fall back to Supadata audio transcription
  // ONLY if allowSupadata is enabled AND (it's a single manual import OR the post looks like a food/recipe post)!
  let transcript = '';
  const shouldUseSupadata =
    allowSupadata &&
    !looksLikeWrittenRecipe(description) &&
    (!skipNonRecipes || looksLikeFoodOrRecipePost(title, description));

  if (shouldUseSupadata) {
    transcript = await fetchSupadataTranscript(resolvedUrl);
  }

  if (!description && !title && !transcript) {
    warnings.push(
      'Instagram blocked automatic access for this Reel (it may be private, deleted, or rate-limited). Paste the caption below and Simmerly will extract the recipe automatically.'
    );
  }

  const rawText = [
    title ? `Instagram Title: ${title}` : '',
    author ? `Creator: ${author}` : '',
    description ? `Instagram Caption:\n${description}` : '',
    transcript ? `Spoken Transcript:\n${transcript.slice(0, 4000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (imageUrl && !imageUrl.startsWith('data:')) {
    imageUrl = await inlineImageAsDataUrl(imageUrl);
  }

  return {
    url: resolvedUrl,
    platform: 'instagram',
    title: title || 'Instagram Recipe',
    author: author || 'Instagram Creator',
    imageUrl,
    description,
    transcript,
    rawText,
    warnings,
  };
}

const REDIRECT_SHORTENER_HOSTS = new Set([
  'share.google',
  'goo.gl',
  'bit.ly',
  'tinyurl.com',
  't.co',
  'pin.it',
  'l.instagram.com',
  'lm.facebook.com',
  'ow.ly',
  'buff.ly',
  'rb.gy',
]);

function isRedirectShortenerHost(host: string): boolean {
  const clean = host.trim().toLowerCase().replace(/^www\./, '');
  return REDIRECT_SHORTENER_HOSTS.has(clean);
}

function isPlaceholderAuthor(val: string): boolean {
  const clean = val.trim().toLowerCase().replace(/^www\./, '');
  if (!clean) return true;
  if (REDIRECT_SHORTENER_HOSTS.has(clean)) return true;
  return /^(website|creator|unknown|anonymous|admin|editor|share\.google)$/i.test(clean);
}

function formatHostAsAuthor(targetUrl: string): string {
  try {
    const host = new URL(targetUrl).hostname.replace(/^www\./, '');
    if (!host || isRedirectShortenerHost(host)) return '';
    return host;
  } catch {
    return '';
  }
}

function extractFinalUrlFromJina(md: string, fallbackUrl: string): string {
  const finalMatch = md.match(/^Final URL:\s*(https?:\/\/\S+)/m);
  if (finalMatch?.[1]) return finalMatch[1].trim();
  const sourceMatch = md.match(/^URL Source:\s*(https?:\/\/\S+)/m);
  if (sourceMatch?.[1]) {
    const candidate = sourceMatch[1].trim();
    try {
      const host = new URL(candidate).hostname.replace(/^www\./, '');
      if (!isRedirectShortenerHost(host)) return candidate;
    } catch {
      // Ignore
    }
  }
  return fallbackUrl;
}

function extractBalancedMarkdownImages(md: string): string[] {
  const urls: string[] = [];
  let idx = 0;
  while (idx < md.length) {
    const start = md.indexOf('![', idx);
    if (start === -1) break;
    const altEnd = md.indexOf('](', start + 2);
    if (altEnd === -1) break;
    const urlStart = altEnd + 2;
    if (!md.slice(urlStart, urlStart + 8).toLowerCase().startsWith('http')) {
      idx = urlStart;
      continue;
    }
    let depth = 1;
    let pos = urlStart;
    while (pos < md.length && depth > 0) {
      const ch = md[pos];
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      else if (ch === '\n' || ch === '\r') break;
      if (depth > 0) pos += 1;
    }
    if (depth === 0) {
      const rawUrl = md.slice(urlStart, pos).trim().split(/\s+/)[0];
      if (rawUrl.startsWith('http')) urls.push(rawUrl);
      idx = pos + 1;
    } else {
      idx = urlStart;
    }
  }
  return urls;
}

function extractMarkdownHeroImage(md: string): string {
  const candidates = extractBalancedMarkdownImages(md).filter(
    (u) =>
      !/logo|icon|avatar|sprite|badge|1x1|pixel|spacer|gravatar|author|profile|pinterest|facebook|twitter|instagram\.com\/static|svg(\?|$)/i.test(
        u
      ) && !/\/(?:16|24|32|48|64|72|96)x(?:16|24|32|48|64|72|96)\b/i.test(u)
  );
  if (candidates.length === 0) return '';

  // Prefer explicit high-res image extensions first, then fall back to extensionless CDN images
  // (e.g. Squarespace ?format=1500w, Substack, Bon Appetit, Cloudinary, Next.js image URLs)
  const withExt = candidates.find((u) => /\.(?:jpe?g|png|webp|avif)(?:\?|$)/i.test(u));
  return withExt || candidates[0] || '';
}

function extractRecipeFocusedText(text: string, maxChars = 7500): string {
  const raw = (text || '').trim();
  if (raw.length <= maxChars) return raw;

  // Keep top title/metadata snippet
  const header = raw.slice(0, 450);

  // Prefer locating "## Directions" / "## Instructions" / "## Method" / "## Ingredients" headings
  // (avoids top-of-page nav mega-menus that contain "[Ingredients](...)" links!)
  const dirMatch = raw.match(
    /(?:^|\n)\s*#{1,4}\s*(?:directions|instructions|method|preparation|steps)\b|(?:^|\n)\s*(?:directions|instructions)\s*\r?\n\s*[-=]{3,}/i
  );
  if (dirMatch && typeof dirMatch.index === 'number') {
    const start = Math.max(0, dirMatch.index - 2800);
    const slice = raw.slice(start, start + maxChars - 500);
    return start > 450 ? `${header}\n\n...\n\n${slice}` : raw.slice(0, maxChars);
  }

  const ingMatches = Array.from(
    raw.matchAll(/(?:^|\n)\s*#{1,4}\s*ingredients\b|(?:^|\n)\s*ingredients\s*\r?\n\s*[-=]{3,}/gi)
  );
  const lastIng = ingMatches[ingMatches.length - 1];
  if (lastIng && typeof lastIng.index === 'number') {
    const start = Math.max(0, lastIng.index - 1000);
    const slice = raw.slice(start, start + maxChars - 500);
    return start > 450 ? `${header}\n\n...\n\n${slice}` : raw.slice(0, maxChars);
  }

  return raw.slice(0, maxChars);
}

function isBlockedWebPageText(text: string): boolean {
  if (!text) return true;
  const trimmed = text.trim();
  if (trimmed.length < 120) return true;
  if (
    /warning:\s*target url returned error\s*(?:401|403|429|451|500|503)/i.test(trimmed) ||
    /anonymous access to domain .* blocked/i.test(trimmed) ||
    /warning:.*captcha/i.test(trimmed)
  ) {
    return true;
  }
  if (
    trimmed.length < 3000 &&
    /\b(access denied|403 forbidden|just a moment\.\.\.|attention required!|checking your browser|enable javascript and cookies|verify you are human|pardon our interruption|request blocked|cloudflare ray id)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

async function scrapeWebsite(url: string, fastOnly = false): Promise<ScrapedSource> {
  const warnings: string[] = [];
  let resolvedUrl = url;
  let title = '';
  let author = '';
  let imageUrl = '';
  let description = '';
  let rawText = '';
  let structuredRecipe: Partial<ExtractionResult['recipe']> | undefined;

  const resolveImg = (raw: string | undefined, base: string): string => {
    const val = (raw || '').trim();
    if (!val) return '';
    try {
      return new URL(val, base).href;
    } catch {
      return val;
    }
  };

  // Start WordPress oEmbed in parallel with direct HTML fetch (~250ms, gives real hero photo + author even behind Cloudflare!)
  const wpOembedPromise = fetchWordPressOEmbed(url, 2000);

  try {
    const res = await fetchWithTimeout(url, {}, fastOnly ? 2800 : 3500);
    if (res.url) resolvedUrl = res.url;
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const html = await res.text();
    const $ = cheerio.load(html);

    title =
      $('meta[property="og:title"]').attr('content') ||
      $('title').text().trim() ||
      'Web Recipe';
    imageUrl =
      resolveImg($('meta[property="og:image:secure_url"]').attr('content'), resolvedUrl) ||
      resolveImg($('meta[property="og:image"]').attr('content'), resolvedUrl) ||
      resolveImg($('meta[name="twitter:image"]').attr('content'), resolvedUrl) ||
      resolveImg($('meta[name="twitter:image:src"]').attr('content'), resolvedUrl) ||
      '';
    description =
      $('meta[property="og:description"]').attr('content') ||
      $('meta[name="description"]').attr('content') ||
      '';

    const metaAuthor =
      $('meta[name="author"]').attr('content')?.trim() ||
      $('meta[property="article:author"]').attr('content')?.trim() ||
      $('meta[property="og:site_name"]').attr('content')?.trim() ||
      '';
    author =
      (metaAuthor && !metaAuthor.startsWith('http') && !isPlaceholderAuthor(metaAuthor)
        ? metaAuthor
        : '') || formatHostAsAuthor(resolvedUrl);

    // 1. Parse schema.org Recipe JSON-LD (works on most major food blogs)
    const jsonLd = findRecipeJsonLd($);
    if (jsonLd) {
      const ldTitle = typeof jsonLd.name === 'string' ? decodeHtmlEntities(jsonLd.name) : title;
      const ldDesc =
        typeof jsonLd.description === 'string'
          ? decodeHtmlEntities(jsonLd.description)
          : description;
      const ldImg = resolveImg(extractImageFromSchema(jsonLd.image), resolvedUrl) || imageUrl;
      const rawLdAuthor = extractAuthorFromSchema(jsonLd.author);
      const ldAuthor =
        (rawLdAuthor && !isPlaceholderAuthor(rawLdAuthor) ? rawLdAuthor : '') ||
        author ||
        formatHostAsAuthor(resolvedUrl);

      const rawIngredients = Array.isArray(jsonLd.recipeIngredient)
        ? jsonLd.recipeIngredient.map((s) => decodeHtmlEntities(String(s)))
        : [];
      const ingredients: Ingredient[] = rawIngredients.map((line, i) =>
        parseIngredientLine(line, i)
      );
      const steps = extractStepsFromSchema(jsonLd.recipeInstructions);

      const prepTimeMinutes = parseIsoDuration(jsonLd.prepTime as string);
      const cookTimeMinutes =
        parseIsoDuration(jsonLd.cookTime as string) ||
        Math.max(0, parseIsoDuration(jsonLd.totalTime as string) - prepTimeMinutes);

      const yieldRaw = Array.isArray(jsonLd.recipeYield)
        ? jsonLd.recipeYield[0]
        : jsonLd.recipeYield;
      const servings = parseNumberFromString(yieldRaw) || 4;

      const rawCategories = [
        ...(Array.isArray(jsonLd.recipeCategory)
          ? jsonLd.recipeCategory
          : jsonLd.recipeCategory
          ? [String(jsonLd.recipeCategory)]
          : []),
        ...(Array.isArray(jsonLd.recipeCuisine)
          ? jsonLd.recipeCuisine
          : jsonLd.recipeCuisine
          ? [String(jsonLd.recipeCuisine)]
          : []),
      ];

      const keywords =
        typeof jsonLd.keywords === 'string'
          ? jsonLd.keywords.split(',').map((k) => k.trim()).filter(Boolean)
          : Array.isArray(jsonLd.keywords)
          ? jsonLd.keywords.map(String)
          : [];

      let nutrition: NutritionInfo | undefined;
      if (jsonLd.nutrition && typeof jsonLd.nutrition === 'object') {
        const n = jsonLd.nutrition as Record<string, unknown>;
        const calories = parseNumberFromString(n.calories);
        if (calories > 0) {
          nutrition = {
            calories,
            protein: parseNumberFromString(n.proteinContent),
            carbs: parseNumberFromString(n.carbohydrateContent),
            fat: parseNumberFromString(n.fatContent),
          };
        }
      }

      const category = autoCategorizeRecipe(
        ldTitle,
        ldDesc,
        ingredients.map((i) => i.name),
        [...rawCategories, ...keywords],
        rawCategories[0]
      );

      title = ldTitle;
      description = ldDesc;
      imageUrl = ldImg;
      author = ldAuthor;

      if (ingredients.length > 0 && steps.length > 0) {
        structuredRecipe = {
          title: ldTitle,
          description: ldDesc,
          author: ldAuthor || 'Website',
          imageUrl: ldImg || DEFAULT_FALLBACK_IMAGES[category],
          sourceUrl: resolvedUrl,
          sourcePlatform: 'website',
          category,
          tags: Array.from(new Set([...rawCategories, ...keywords])).slice(0, 5),
          prepTimeMinutes: prepTimeMinutes || 10,
          cookTimeMinutes: cookTimeMinutes || 15,
          servings,
          difficulty:
            steps.length <= 5 && prepTimeMinutes + cookTimeMinutes <= 30
              ? 'Easy'
              : steps.length <= 9
              ? 'Medium'
              : 'Hard',
          ingredients,
          steps,
          nutrition,
        };
      }
    }

    // 2. Clean visible text for Gemini fallback if JSON-LD was missing or incomplete
    $('script, style, nav, footer, header, aside, iframe, noscript').remove();
    const candidateText = $('main, article, .recipe, body')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 12000);
    if (!structuredRecipe && isBlockedWebPageText(candidateText)) {
      rawText = '';
      warnings.push('Could not download webpage directly (blocked).');
    } else {
      rawText = candidateText;
    }
  } catch (err) {
    warnings.push(
      `Could not download webpage directly (${err instanceof Error ? err.message : 'blocked'}).`
    );
  }

  // Apply WordPress oEmbed metadata immediately if available (0ms extra wait!)
  const wpMeta = await wpOembedPromise;
  if (wpMeta) {
    if (wpMeta.imageUrl && !imageUrl) imageUrl = wpMeta.imageUrl;
    if (wpMeta.author && (!author || isPlaceholderAuthor(author))) author = wpMeta.author;
    if (wpMeta.title && (!title || title === 'Web Recipe')) title = wpMeta.title;
  }

  // If a redirect shortlink (e.g. share.google) resolved to a real host, grab its fast WP oEmbed (~250ms)
  if (!imageUrl && resolvedUrl !== url) {
    const redirectedWp = await fetchWordPressOEmbed(resolvedUrl, 1800);
    if (redirectedWp) {
      if (redirectedWp.imageUrl && !imageUrl) imageUrl = redirectedWp.imageUrl;
      if (redirectedWp.author && (!author || isPlaceholderAuthor(author))) {
        author = redirectedWp.author;
      }
      if (redirectedWp.title && (!title || title === 'Web Recipe')) {
        title = redirectedWp.title;
      }
    }
  }

  // Fallback for Cloudflare / WAF-protected food blogs (HTTP 403 / empty body):
  // When fastOnly=true (interactive app import), skip slow 6s Vercel-IP Jina hang so the client
  // can immediately run native Android JSON-LD extraction or user-IP fallback in <2s!
  if (!fastOnly && !structuredRecipe && rawText.length < 200) {
    const [jinaRes, microlinkImg] = await Promise.all([
      fetchJinaText(url, {}, 5500, true),
      !imageUrl ? fetchMicrolinkImage(resolvedUrl, 3200) : Promise.resolve(''),
    ]);
    if (microlinkImg && !imageUrl) {
      imageUrl = microlinkImg;
    }
    if (
      jinaRes.ok &&
      jinaRes.text &&
      jinaRes.text.length > 200 &&
      !isBlockedWebPageText(jinaRes.text)
    ) {
      const md = jinaRes.text;
      resolvedUrl = extractFinalUrlFromJina(md, resolvedUrl);
      const mdTitle = md.match(/^Title:\s*(.+)$/m)?.[1]?.trim();
      if (mdTitle && (!title || title === 'Web Recipe')) title = mdTitle;
      if (!author || isPlaceholderAuthor(author)) {
        author = formatHostAsAuthor(resolvedUrl);
      }
      if (!imageUrl) {
        imageUrl = extractMarkdownHeroImage(md);
      }
      rawText = extractRecipeFocusedText(md, 9000);
      warnings.length = 0; // Clear direct-fetch 403 warning since Jina succeeded!
    }
  }

  return {
    url: resolvedUrl,
    platform: 'website',
    title: title || 'Web Recipe',
    author: (!isPlaceholderAuthor(author) ? author : formatHostAsAuthor(resolvedUrl)) || 'Website',
    imageUrl,
    description,
    transcript: '',
    rawText,
    structuredRecipe,
    warnings,
  };
}

export class GeminiRateLimitError extends Error {
  constructor(message = 'Gemini API rate limit reached (429). Retrying shortly...') {
    super(message);
    this.name = 'GeminiRateLimitError';
  }
}

async function structureWithGemini(
  source: ScrapedSource,
  extraText: string,
  apiKey: string,
  skipNonRecipes = false
): Promise<
  | { recipe: ExtractionResult['recipe']; model: string; skippedNonRecipe?: false }
  | { skippedNonRecipe: true; reason: string; model: string }
  | null
> {
  // Prefer live-verified ultra-fast Flash-Lite models first; skip retired 404 models
  const configuredModel = (process.env.GEMINI_MODEL || '').trim();
  const retiredModels = new Set(['gemini-2.5-flash-lite', 'gemini-2.5-flash']);
  const candidateModels = Array.from(
    new Set(
      [
        'gemini-3.5-flash-lite',
        'gemini-flash-lite-latest',
        'gemini-3.1-flash-lite',
        configuredModel && !retiredModels.has(configuredModel) ? configuredModel : '',
        'gemini-flash-latest',
      ].filter(Boolean)
    )
  );

  // Skip AI if we got zero real content (e.g. login-gated Reel with no pasted caption)
  const substantiveText = `${source.rawText || ''} ${extraText || ''}`.trim();
  if (substantiveText.length < 25) return null;

  const focusedRaw = extractRecipeFocusedText(source.rawText || '', 6500);
  const focusedExtra = extractRecipeFocusedText(extraText || '', 4500);
  const safePromptAuthor =
    source.author && !isPlaceholderAuthor(source.author) ? source.author : '';
  const combinedInput = [
    source.title ? `Title: ${source.title}` : '',
    safePromptAuthor ? `Author: ${safePromptAuthor}` : '',
    focusedRaw,
    focusedExtra && focusedExtra !== focusedRaw ? `Notes:\n${focusedExtra}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 8000);

  const nonRecipeRule = skipNonRecipes
    ? '\nReturn {"isRecipe":false,"reason":"Not a food/drink post"} ONLY if the topic is clearly unrelated to food, cooking, baking, or drinks (e.g. coding, tech, comedy, fitness workout, fashion, gaming). If the post IS about a specific dish, snack, dessert, or drink (even if the caption only teases the dish name or says "comment for recipe"), set "isRecipe":true and provide a sensible classic recipe for that dish while noting in description that exact measurements were estimated from the post.'
    : '';

  const prompt = `Extract a clean cooking recipe as JSON from this text.${nonRecipeRule}
For "author", use the real recipe creator, chef, blog, or publication name from the text (NEVER use a redirect domain like "share.google", "bit.ly", or "t.co").
Category MUST be one of: "Foods","Desserts","Snacks","Breakfast","Drinks","Salads & Sides","Soups & Stews".
Aisle MUST be one of: "Produce","Meat & Seafood","Dairy & Eggs","Bakery","Pantry & Spices","Frozen","Drinks","Other".
Nutrition MUST be realistic estimates PER SINGLE SERVING (calories, protein/carbs/fat in grams).
JSON schema:
{"isRecipe":true,"title":"","description":"1-2 sentences","author":"","category":"Foods","tags":["short"],"prepTimeMinutes":10,"cookTimeMinutes":15,"servings":2,"difficulty":"Easy","ingredients":[{"name":"","amount":1,"unit":"cup","notes":"","aisle":"Produce"}],"steps":[{"stepNumber":1,"instruction":"","timerMinutes":null}],"nutrition":{"calories":400,"protein":20,"carbs":40,"fat":15}}

TEXT:
${combinedInput}`;

  let anyTransientError = false;
  const attemptNotes: string[] = [];
  for (const model of candidateModels) {
    const supportsThinking = !model.includes('flash-lite');
    const callGemini = async (disableThinking: boolean) => {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const generationConfig: Record<string, unknown> = {
        temperature: 0.15,
        maxOutputTokens: 3200,
        responseMimeType: 'application/json',
      };
      if (disableThinking) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      return fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig,
          }),
        },
        14000
      );
    };

    try {
      let res = await callGemini(supportsThinking);
      // If a model doesn't support thinkingConfig, immediately retry once without it
      if (supportsThinking && res.status === 400) {
        res = await callGemini(false);
      }

      if (res.status === 429 || res.status === 503 || res.status === 500 || res.status === 504) {
        anyTransientError = true;
        attemptNotes.push(`${model}:http-${res.status}`);
        continue;
      }

      if (!res.ok) {
        attemptNotes.push(`${model}:http-${res.status}`);
        continue;
      }

      const data = await res.json();
      const rawJsonText =
        data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawJsonText) {
        attemptNotes.push(`${model}:empty`);
        continue;
      }

      const cleaned = rawJsonText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      const parsed = JSON.parse(cleaned);
      if (skipNonRecipes && parsed.isRecipe === false) {
        return {
          skippedNonRecipe: true,
          reason: String(parsed.reason || 'Not a food or drink recipe'),
          model,
        };
      }
      const validAisles: GroceryAisle[] = [
        'Produce',
        'Meat & Seafood',
        'Dairy & Eggs',
        'Bakery',
        'Pantry & Spices',
        'Frozen',
        'Drinks',
        'Other',
      ];

      const ingredients: Ingredient[] = Array.isArray(parsed.ingredients)
        ? parsed.ingredients.map(
            (
              ing: {
                name?: string;
                amount?: number | null;
                unit?: string;
                notes?: string;
                aisle?: string;
              },
              i: number
            ) => ({
              id: `ai-ing-${i}-${Math.random().toString(36).slice(2, 6)}`,
              name: String(ing.name || '').trim() || 'Ingredient',
              amount:
                typeof ing.amount === 'number' && !Number.isNaN(ing.amount)
                  ? ing.amount
                  : null,
              unit: String(ing.unit || '').trim(),
              notes: ing.notes ? String(ing.notes).trim() : undefined,
              aisle: validAisles.includes(ing.aisle as GroceryAisle)
                ? (ing.aisle as GroceryAisle)
                : detectAisle(String(ing.name || '')),
            })
          )
        : [];

      const steps: RecipeStep[] = Array.isArray(parsed.steps)
        ? parsed.steps.map(
            (
              s: { stepNumber?: number; instruction?: string; timerMinutes?: number | null },
              i: number
            ) => {
              const instruction = String(s.instruction || '').trim();
              return {
                stepNumber: i + 1,
                instruction,
                timerMinutes:
                  typeof s.timerMinutes === 'number' && s.timerMinutes > 0
                    ? Math.round(s.timerMinutes)
                    : extractTimerMinutes(instruction),
              };
            }
          )
        : [];

      const category = autoCategorizeRecipe(
        String(parsed.title || source.title),
        String(parsed.description || source.description),
        ingredients.map((i) => i.name),
        Array.isArray(parsed.tags) ? parsed.tags.map(String) : [],
        parsed.category
      );

      const difficulty: 'Easy' | 'Medium' | 'Hard' =
        parsed.difficulty === 'Hard'
          ? 'Hard'
          : parsed.difficulty === 'Medium'
          ? 'Medium'
          : 'Easy';

      const rawAiAuthor = String(parsed.author || '').trim();
      const resolvedAuthor =
        (rawAiAuthor && !isPlaceholderAuthor(rawAiAuthor) ? rawAiAuthor : '') ||
        (source.author && !isPlaceholderAuthor(source.author) ? source.author : '') ||
        formatHostAsAuthor(source.url) ||
        'Creator';

      return {
        model,
        recipe: {
          title: String(parsed.title || source.title || 'Untitled Recipe').trim(),
          description: String(parsed.description || source.description || '').trim(),
          author: resolvedAuthor,
          imageUrl: source.imageUrl || DEFAULT_FALLBACK_IMAGES[category],
          sourceUrl: source.url,
          sourcePlatform: source.platform,
          category,
          tags: Array.isArray(parsed.tags)
            ? parsed.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 6)
            : [],
          prepTimeMinutes: Math.max(0, parseNumberFromString(parsed.prepTimeMinutes) || 10),
          cookTimeMinutes: Math.max(0, parseNumberFromString(parsed.cookTimeMinutes) || 15),
          servings: Math.max(1, parseNumberFromString(parsed.servings) || 2),
          difficulty,
          ingredients,
          steps,
          nutrition: parsed.nutrition
            ? {
                calories: parseNumberFromString(parsed.nutrition.calories),
                protein: parseNumberFromString(parsed.nutrition.protein),
                carbs: parseNumberFromString(parsed.nutrition.carbs),
                fat: parseNumberFromString(parsed.nutrition.fat),
              }
            : undefined,
        },
      };
    } catch (err) {
      anyTransientError = true;
      const errName = err instanceof Error ? err.name : 'err';
      attemptNotes.push(`${model}:${errName}`);
      continue;
    }
  }

  if (attemptNotes.length > 0) {
    console.warn(`[gemini] all models failed: ${attemptNotes.join(', ')}`);
  }

  if (anyTransientError) {
    throw new GeminiRateLimitError(
      'AI recipe parser is momentarily busy. Please tap again in a few seconds.'
    );
  }

  return null;
}

function heuristicExtract(
  source: ScrapedSource,
  extraText: string
): ExtractionResult['recipe'] {
  const parts: string[] = [];
  if (source.description) parts.push(source.description);
  if (extraText && !source.description?.includes(extraText)) parts.push(extraText);
  if (source.transcript) parts.push(source.transcript);
  const combined = parts.join('\n').trim();
  const lines = combined
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 1 && !l.startsWith('#'));

  const ingredients: Ingredient[] = [];
  const steps: RecipeStep[] = [];
  let mode: 'auto' | 'ingredients' | 'steps' = 'auto';

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (/^(ingredients|what you need|you'?ll need)\b/i.test(lower)) {
      mode = 'ingredients';
      continue;
    }
    if (/^(instructions|directions|method|steps|how to make|prep)\b/i.test(lower)) {
      mode = 'steps';
      continue;
    }

    if (mode === 'ingredients') {
      ingredients.push(parseIngredientLine(line, ingredients.length));
    } else if (mode === 'steps') {
      const clean = line.replace(/^\d+[.)]\s*/, '');
      steps.push({
        stepNumber: steps.length + 1,
        instruction: clean,
        timerMinutes: extractTimerMinutes(clean),
      });
    } else {
      // Auto-classify line
      if (/^[-•*]|^\d+\s*(\/\d+)?\s*(cup|tbsp|tsp|oz|lb|g|kg|ml|clove|slice|can|pinch)/i.test(line)) {
        ingredients.push(parseIngredientLine(line, ingredients.length));
      } else if (/^\d+[.)]\s+/.test(line) || line.length > 55) {
        const clean = line.replace(/^\d+[.)]\s*/, '');
        steps.push({
          stepNumber: steps.length + 1,
          instruction: clean,
          timerMinutes: extractTimerMinutes(clean),
        });
      }
    }
  }

  const hashtags = Array.from(combined.matchAll(/#([a-zA-Z0-9_]+)/g))
    .map((m) => m[1])
    .filter((t) => t.length > 2 && !/fyp|viral|foryou|reels|shorts/i.test(t))
    .slice(0, 5);

  const cleanTitle =
    source.title
      .replace(/\s*\|\s*TikTok.*$/i, '')
      .replace(/\s*-\s*YouTube.*$/i, '')
      .replace(/\s*on Instagram.*$/i, '')
      .trim() ||
    lines[0]?.slice(0, 70) ||
    'Saved Recipe';

  const category = autoCategorizeRecipe(
    cleanTitle,
    combined,
    ingredients.map((i) => i.name),
    hashtags
  );

  if (ingredients.length === 0) {
    ingredients.push({
      id: 'placeholder-ing-1',
      name: 'Add or edit ingredients from the original post',
      amount: null,
      unit: '',
      aisle: 'Other',
    });
  }

  if (steps.length === 0) {
    steps.push({
      stepNumber: 1,
      instruction:
        combined.slice(0, 400) ||
        'Open the source link or add a Gemini API key in .env.local for automatic AI extraction from video captions and transcripts.',
      timerMinutes: null,
    });
  }

  return {
    title: cleanTitle,
    description:
      source.description?.slice(0, 200) ||
      `Imported from ${source.platform.replace('_', ' ')}.`,
    author: source.author || 'Creator',
    imageUrl: source.imageUrl || DEFAULT_FALLBACK_IMAGES[category],
    sourceUrl: source.url,
    sourcePlatform: source.platform,
    category,
    tags: hashtags.length > 0 ? hashtags : [category],
    prepTimeMinutes: 10,
    cookTimeMinutes: 15,
    servings: 2,
    difficulty: 'Easy',
    ingredients,
    steps,
  };
}

export async function extractRecipeFromInput(params: {
  url?: string;
  pastedText?: string;
  preloadedAuthor?: string;
  preloadedImageUrl?: string;
  preloadedTitle?: string;
  preloadedJsonLd?: string;
  skipNonRecipes?: boolean;
  allowSupadata?: boolean;
  fastOnly?: boolean;
}): Promise<ExtractionResult> {
  const tStart = Date.now();
  const url = (params.url || '').trim();
  const pastedText = (params.pastedText || '').trim();
  const preloadedAuthor = (params.preloadedAuthor || '').trim();
  const preloadedImageUrl = (params.preloadedImageUrl || '').trim();
  const preloadedTitle = (params.preloadedTitle || '').trim();
  const preloadedJsonLd = (params.preloadedJsonLd || '').trim();
  const allowSupadata = params.allowSupadata !== false;
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const platform = url ? detectPlatform(url) : 'manual';

  // Instant fast path: Browser clipper or Android in-app WebView provided Schema.org Recipe JSON-LD directly!
  if (preloadedJsonLd) {
    try {
      const parsedLd = JSON.parse(preloadedJsonLd);
      const node = findRecipeNodeInObject(parsedLd);
      if (node) {
        let hostAuthor = preloadedAuthor;
        if (!hostAuthor && url) {
          try {
            hostAuthor = new URL(url).hostname.replace(/^www\./, '');
          } catch {
            hostAuthor = 'Website';
          }
        }
        const built = buildRecipeFromJsonLd(node, url, {
          title: preloadedTitle,
          imageUrl: preloadedImageUrl,
          author: hostAuthor,
        });
        if (built && built.title && built.ingredients && built.steps && built.category) {
          console.log(
            `[extract] platform=website method=json-ld source=clipped scrape=0ms ai=0ms total=${Date.now() - tStart}ms`
          );
          return {
            recipe: {
              title: built.title,
              description: built.description || '',
              author: built.author || hostAuthor || 'Website',
              imageUrl: built.imageUrl || preloadedImageUrl || DEFAULT_FALLBACK_IMAGES[built.category],
              sourceUrl: url,
              sourcePlatform: 'website',
              category: built.category,
              tags: built.tags || [],
              prepTimeMinutes: built.prepTimeMinutes ?? 10,
              cookTimeMinutes: built.cookTimeMinutes ?? 15,
              servings: built.servings ?? 4,
              difficulty: built.difficulty || 'Easy',
              ingredients: built.ingredients,
              steps: built.steps,
              nutrition: built.nutrition,
            },
            extractionMethod: 'json-ld',
          };
        }
      }
    } catch {
      // Fall through to pastedText / Gemini extraction
    }
  }

  let scraped: ScrapedSource;
  // When using the JSON caption fast path, fetch the real permanent Reel/TikTok thumbnail in parallel with Gemini!
  let parallelThumbnailPromise: Promise<string> | null = null;

  if (!url) {
    scraped = {
      url: '',
      platform: 'manual',
      title: pastedText.split('\n')[0]?.slice(0, 70) || 'Custom Recipe',
      author: preloadedAuthor || 'You',
      imageUrl: '',
      description: '',
      transcript: '',
      rawText: pastedText,
      warnings: [],
    };
  } else if (
    (platform === 'instagram' || platform === 'tiktok') &&
    looksLikeWrittenRecipe(pastedText)
  ) {
    // Fast path for Bulk Import & Direct Client-Fetched Instagram Reels:
    // Use preloadedImageUrl if already fetched on client; otherwise fetch thumbnail in parallel with Gemini!
    if (!preloadedImageUrl) {
      parallelThumbnailPromise = fetchPermanentThumbnail(url).catch(() => '');
    }
    scraped = {
      url,
      platform,
      title: pastedText.split('\n')[0]?.slice(0, 75) || 'Saved Recipe',
      author: preloadedAuthor || (platform === 'instagram' ? 'Instagram Creator' : 'TikTok Creator'),
      imageUrl: preloadedImageUrl,
      description: pastedText,
      transcript: '',
      rawText: pastedText,
      warnings: [],
    };
  } else if (platform === 'instagram' && pastedText && (preloadedAuthor || preloadedImageUrl)) {
    // Caption came from Instagram JSON export, but doesn't contain the full written recipe.
    // 1. In Bulk Import with skipNonRecipes, immediately skip clearly non-food posts (0 Jina, 0 Supadata, 0 Gemini credits!)
    if (params.skipNonRecipes && !looksLikeFoodOrRecipePost('', pastedText)) {
      console.log(
        `[extract] platform=instagram skipped=non-recipe-prefilter scrape=0ms ai=0ms total=${Date.now() - tStart}ms`
      );
      return {
        recipe: heuristicExtract(
          {
            url,
            platform: 'instagram',
            title: pastedText.split('\n')[0]?.slice(0, 70) || 'Instagram Post',
            author: preloadedAuthor,
            imageUrl: '',
            description: pastedText,
            transcript: '',
            rawText: pastedText,
            warnings: [],
          },
          ''
        ),
        extractionMethod: 'heuristic',
        skippedNonRecipe: true,
        skipReason: 'Not a food or drink recipe (skipped before audio/AI)',
      };
    }

    // 2. Try Jina Reader only if client did not already fetch the post directly
    let combinedDesc = pastedText;
    let imageUrl = preloadedImageUrl;
    const shortcodeMatch = url.match(/instagram\.com\/(?:[^/?#]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]+)/i);
    const canonicalUrl = shortcodeMatch
      ? `https://www.instagram.com/reel/${shortcodeMatch[1]}/`
      : url;
    if (!preloadedImageUrl) {
      const jina = await fetchJinaInstagram(canonicalUrl);
      if (jina) {
        if (jina.caption && jina.caption.length > combinedDesc.length) {
          combinedDesc = `${pastedText}\n\n${jina.caption}`;
        }
        if (jina.imageUrl) imageUrl = jina.imageUrl;
      }
    }

    // 3. Only fall back to Supadata spoken audio if allowSupadata is enabled AND the recipe STILL isn't in description/comments
    //    AND it looks like a food/recipe post (never wastes Supadata credits on non-recipes!)
    let transcript = '';
    if (
      allowSupadata &&
      !looksLikeWrittenRecipe(combinedDesc) &&
      (!params.skipNonRecipes || looksLikeFoodOrRecipePost('', combinedDesc))
    ) {
      transcript = await fetchSupadataTranscript(canonicalUrl);
    }

    scraped = {
      url: canonicalUrl,
      platform: 'instagram',
      title: pastedText.split('\n')[0]?.slice(0, 75) || 'Instagram Recipe',
      author: preloadedAuthor,
      imageUrl,
      description: combinedDesc,
      transcript,
      rawText: [
        `Instagram Caption & Comments:\n${combinedDesc}`,
        transcript ? `Spoken Transcript:\n${transcript.slice(0, 4000)}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      warnings:
        looksLikeWrittenRecipe(combinedDesc) || transcript
          ? []
          : [
              'Short Instagram caption had no written ingredients and no spoken transcript was available.',
            ],
    };
  } else if (platform === 'youtube' || platform === 'youtube_shorts') {
    scraped = await scrapeYouTube(url, platform);
  } else if (platform === 'tiktok') {
    scraped = await scrapeTikTok(url, Boolean(params.skipNonRecipes), allowSupadata);
    // Zero-cost pre-filter for Bulk Import of TikTok Favorites:
    // If we got a caption/title and it has zero food/recipe keywords, skip BEFORE calling Gemini!
    if (
      params.skipNonRecipes &&
      !scraped.transcript &&
      (scraped.description || scraped.title) &&
      !looksLikeFoodOrRecipePost(scraped.title, scraped.description)
    ) {
      console.log(
        `[extract] platform=tiktok skipped=non-recipe-prefilter scrape=${Date.now() - tStart}ms ai=0ms`
      );
      return {
        recipe: heuristicExtract(scraped, pastedText),
        extractionMethod: 'heuristic',
        skippedNonRecipe: true,
        skipReason: 'Not a food or drink recipe (skipped before AI/audio)',
      };
    }
  } else if (platform === 'instagram') {
    scraped = await scrapeInstagram(url, Boolean(params.skipNonRecipes), allowSupadata);
  } else if (platform === 'website' && pastedText.length > 120 && (preloadedAuthor || preloadedImageUrl || preloadedTitle)) {
    // Client clipped a webpage directly from the user's browser or Android in-app WebView
    const resolvedWebUrl = extractFinalUrlFromJina(pastedText, url);
    const hostAuthor =
      (preloadedAuthor && !isPlaceholderAuthor(preloadedAuthor) ? preloadedAuthor : '') ||
      formatHostAsAuthor(resolvedWebUrl) ||
      'Website';
    const resolvedImage =
      preloadedImageUrl || extractMarkdownHeroImage(pastedText) || '';
    scraped = {
      url: resolvedWebUrl,
      platform: 'website',
      title: preloadedTitle || pastedText.split('\n')[0]?.replace(/^Title:\s*/i, '').slice(0, 80) || 'Web Recipe',
      author: hostAuthor,
      imageUrl: resolvedImage,
      description: '',
      transcript: '',
      rawText: extractRecipeFocusedText(pastedText, 9000),
      warnings: [],
    };
  } else {
    scraped = await scrapeWebsite(url, Boolean(params.fastOnly));
  }

  const scrapeMs = Date.now() - tStart;

  // Fast path: Website already gave complete structured JSON-LD recipe!
  // We use it directly (saves Gemini API quota & runs in <1s!) unless user also pasted extra notes.
  if (scraped.structuredRecipe && !pastedText) {
    const r = scraped.structuredRecipe;
    if (r.title && r.ingredients && r.steps && r.category) {
      console.log(
        `[extract] platform=${platform} method=json-ld scrape=${scrapeMs}ms ai=0ms total=${Date.now() - tStart}ms`
      );
      return {
        recipe: {
          title: r.title,
          description: r.description || '',
          author: r.author || scraped.author,
          imageUrl: r.imageUrl || DEFAULT_FALLBACK_IMAGES[r.category],
          sourceUrl: scraped.url || url,
          sourcePlatform: 'website',
          category: r.category,
          tags: r.tags || [],
          prepTimeMinutes: r.prepTimeMinutes ?? 10,
          cookTimeMinutes: r.cookTimeMinutes ?? 15,
          servings: r.servings ?? 4,
          difficulty: r.difficulty || 'Easy',
          ingredients: r.ingredients,
          steps: r.steps,
          nutrition: r.nutrition,
        },
        extractionMethod: 'json-ld',
        warnings: scraped.warnings.length > 0 ? scraped.warnings : undefined,
      };
    }
  }

  // AI Path: Use Gemini Flash-Lite / non-thinking Flash to structure captions/transcripts fast
  if (apiKey) {
    const tAi = Date.now();
    const [aiResult, parallelThumb] = await Promise.all([
      structureWithGemini(scraped, pastedText, apiKey, Boolean(params.skipNonRecipes)),
      parallelThumbnailPromise ?? Promise.resolve(''),
    ]);
    if (parallelThumb && !scraped.imageUrl) {
      scraped.imageUrl = parallelThumb;
    }
    const aiMs = Date.now() - tAi;
    if (aiResult && aiResult.skippedNonRecipe) {
      console.log(
        `[extract] platform=${platform} method=gemini-ai skipped=non-recipe model=${aiResult.model} scrape=${scrapeMs}ms ai=${aiMs}ms total=${Date.now() - tStart}ms`
      );
      return {
        recipe: heuristicExtract(scraped, pastedText),
        extractionMethod: 'gemini-ai',
        skippedNonRecipe: true,
        skipReason: aiResult.reason,
      };
    }
    if (aiResult && !aiResult.skippedNonRecipe) {
      if (parallelThumb) {
        aiResult.recipe.imageUrl = parallelThumb;
      }
      if (
        aiResult.recipe.ingredients.length === 0 &&
        aiResult.recipe.steps.length === 0
      ) {
        if (platform === 'website' && !pastedText) {
          console.log(
            `[extract] platform=website blocked-empty-ai scrape=${scrapeMs}ms ai=${aiMs}ms total=${Date.now() - tStart}ms`
          );
          return {
            recipe: aiResult.recipe,
            extractionMethod: 'heuristic',
            warnings: ['Could not download webpage directly (blocked).'],
          };
        }
        scraped.warnings.push(
          'No recipe ingredients or steps were detected in this post (it may be music-only or login-gated). Paste the caption below and tap Extract again.'
        );
      }
      console.log(
        `[extract] platform=${platform} method=gemini-ai model=${aiResult.model} scrape=${scrapeMs}ms ai=${aiMs}ms thumb=${parallelThumb ? 'real' : scraped.imageUrl ? 'scraped' : 'fallback'} total=${Date.now() - tStart}ms`
      );
      return {
        recipe: aiResult.recipe,
        extractionMethod: 'gemini-ai',
        warnings: scraped.warnings.length > 0 ? scraped.warnings : undefined,
      };
    }
    if (`${scraped.rawText || ''} ${pastedText || ''}`.trim().length >= 25) {
      scraped.warnings.push('Gemini API could not parse this input; fell back to local parser.');
    }
  } else {
    if (parallelThumbnailPromise) {
      const parallelThumb = await parallelThumbnailPromise;
      if (parallelThumb && !scraped.imageUrl) scraped.imageUrl = parallelThumb;
    }
    scraped.warnings.push(
      'GEMINI_API_KEY is not configured yet—using local parser. Add your free Gemini key in .env.local or Settings for full AI extraction.'
    );
  }

  console.log(
    `[extract] platform=${platform} method=heuristic url=${url.slice(0, 60)} pastedLen=${pastedText.length} descLen=${scraped.description.length} transcriptLen=${scraped.transcript.length} hasKey=${Boolean(apiKey)} scrape=${scrapeMs}ms total=${Date.now() - tStart}ms`
  );
  return {
    recipe: heuristicExtract(scraped, pastedText),
    extractionMethod: 'heuristic',
    warnings: scraped.warnings.length > 0 ? scraped.warnings : undefined,
  };
}
