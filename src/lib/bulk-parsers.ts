import { SourcePlatform } from '@/types/recipe';
import { detectPlatform } from './categorizer';

export interface ParsedBulkLink {
  id: string;
  url: string;
  platform: SourcePlatform;
  collection?: string;
  label?: string;
  caption?: string;
  author?: string;
  savedAt?: string;
  alreadySaved: boolean;
}

export interface BulkParseSummary {
  items: ParsedBulkLink[];
  collections: string[];
  sourceFormat: 'tiktok-json' | 'instagram-collections' | 'instagram-saved' | 'text-list';
  ignoredLikesCount: number;
  duplicateCount: number;
  preloadedCaptionsCount: number;
}

/**
 * Meta/Instagram JSON exports encode UTF-8 bytes as Latin-1 escape sequences
 * (e.g. "\u00f0\u009f\u0094\u00a5"). Decode cleanly back to proper UTF-8.
 */
function decodeMetaUtf8(str: string): string {
  if (!str) return '';
  try {
    // Only decode if string contains classic UTF-8-as-Latin-1 lead bytes (0xC2..0xF4)
    if (!/[\u00c2-\u00f4][\u0080-\u00bf]/.test(str)) return str;
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      bytes[i] = str.charCodeAt(i) & 0xff;
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return str;
  }
}

function normalizeUrlForCompare(raw: string): string {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const path = u.pathname.replace(/\/+$/, '');
    // Canonicalize TikTok video IDs across tiktok.com and tiktokv.com/share/video/<id>
    if (host.includes('tiktok')) {
      const vidMatch = path.match(/\/video\/(\d+)/);
      if (vidMatch) return `tiktok.com/video/${vidMatch[1]}`;
    }
    // Preserve YouTube ?v= query param; strip tracking params on TikTok/Instagram
    if (host.includes('youtube.com') && u.searchParams.get('v')) {
      return `${host}${path}?v=${u.searchParams.get('v')}`;
    }
    return `${host}${path}`;
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, '');
  }
}

function makeExistingSet(existingUrls: string[]): Set<string> {
  const set = new Set<string>();
  for (const u of existingUrls) {
    if (u) set.add(normalizeUrlForCompare(u));
  }
  return set;
}

/**
 * Recursively finds TikTok "Favorite Videos" lists while explicitly
 * ignoring "Like List" / "Liked Videos" so only Favorites are imported.
 */
function extractTikTokFavorites(root: unknown): {
  entries: { url: string; collection?: string; savedAt?: string }[];
  ignoredLikesCount: number;
} {
  const entries: { url: string; collection?: string; savedAt?: string }[] = [];
  let ignoredLikesCount = 0;

  const extractList = (arr: unknown[], collectionName?: string) => {
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const link =
        (typeof obj.Link === 'string' && obj.Link) ||
        (typeof obj.link === 'string' && obj.link) ||
        (typeof obj.URL === 'string' && obj.URL) ||
        (typeof obj.url === 'string' && obj.url) ||
        '';
      if (link && /^https?:\/\//i.test(link)) {
        const savedAt =
          (typeof obj.Date === 'string' && obj.Date) ||
          (typeof obj.date === 'string' && obj.date) ||
          undefined;
        entries.push({ url: link.trim(), collection: collectionName, savedAt });
      }
    }
  };

  const walk = (node: unknown, parentKey = '') => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      if (/favoritevideo|favorite_video/i.test(parentKey)) {
        extractList(node, 'TikTok Favorites');
      }
      return;
    }

    for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
      // Explicitly ignore TikTok Likes!
      if (/^like\s*list$|^liked\s*videos?$/i.test(key.trim())) {
        if (val && typeof val === 'object') {
          for (const sub of Object.values(val as Record<string, unknown>)) {
            if (Array.isArray(sub)) ignoredLikesCount += sub.length;
          }
        }
        continue;
      }

      if (/^favorite\s*videos?$/i.test(key.trim()) && val && typeof val === 'object') {
        const favObj = val as Record<string, unknown>;
        for (const sub of Object.values(favObj)) {
          if (Array.isArray(sub)) {
            extractList(sub, 'TikTok Favorites');
          }
        }
        continue;
      }

      if (/^favoritevideolist$/i.test(key.trim()) && Array.isArray(val)) {
        extractList(val, 'TikTok Favorites');
        continue;
      }

      // TikTok Saved Collections (if present in export)
      if (/^favorite\s*collections?$/i.test(key.trim()) && val && typeof val === 'object') {
        for (const sub of Object.values(val as Record<string, unknown>)) {
          if (Array.isArray(sub)) {
            for (const colItem of sub) {
              if (!colItem || typeof colItem !== 'object') continue;
              const cObj = colItem as Record<string, unknown>;
              const colName =
                (typeof cObj.CollectionName === 'string' && cObj.CollectionName) ||
                (typeof cObj.Name === 'string' && cObj.Name) ||
                'TikTok Collection';
              const link =
                (typeof cObj.Link === 'string' && cObj.Link) ||
                (typeof cObj.URL === 'string' && cObj.URL) ||
                '';
              if (link && /^https?:\/\//i.test(link)) {
                entries.push({ url: link.trim(), collection: colName });
              }
              if (Array.isArray(cObj.Videos)) {
                extractList(cObj.Videos, colName);
              }
            }
          }
        }
        continue;
      }

      if (val && typeof val === 'object') {
        walk(val, key);
      }
    }
  };

  walk(root);
  return { entries, ignoredLikesCount };
}

interface RawBulkEntry {
  url: string;
  collection?: string;
  label?: string;
  caption?: string;
  author?: string;
  savedAt?: string;
}

function parseMetaLabelValuesPost(
  nodes: unknown[],
  collectionName?: string
): RawBulkEntry | null {
  let url = '';
  let caption = '';
  let title = '';
  let author = '';

  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const obj = node as Record<string, unknown>;
    const label = typeof obj.label === 'string' ? obj.label : '';
    const nodeTitle = typeof obj.title === 'string' ? obj.title : '';

    if (label === 'URL') {
      const candidate =
        (typeof obj.href === 'string' && obj.href) ||
        (typeof obj.value === 'string' && obj.value) ||
        '';
      if (candidate && /^https?:\/\//i.test(candidate)) url = candidate.trim();
    } else if (label === 'Caption' && typeof obj.value === 'string') {
      caption = decodeMetaUtf8(obj.value).trim();
    } else if (label === 'Title' && typeof obj.value === 'string') {
      title = decodeMetaUtf8(obj.value).trim();
    } else if (nodeTitle === 'Owner' && Array.isArray(obj.dict)) {
      for (const ownerWrap of obj.dict) {
        if (!ownerWrap || typeof ownerWrap !== 'object') continue;
        const inner = (ownerWrap as Record<string, unknown>).dict;
        if (!Array.isArray(inner)) continue;
        let ownerName = '';
        let ownerUser = '';
        for (const field of inner) {
          if (!field || typeof field !== 'object') continue;
          const f = field as Record<string, unknown>;
          if (f.label === 'Username' && typeof f.value === 'string' && f.value.trim()) {
            ownerUser = `@${decodeMetaUtf8(f.value.trim()).replace(/^@/, '')}`;
          } else if (f.label === 'Name' && typeof f.value === 'string' && f.value.trim()) {
            ownerName = decodeMetaUtf8(f.value.trim());
          }
        }
        author = ownerUser || ownerName || author;
      }
    }
  }

  if (!url) return null;
  const firstCaptionLine = caption.split(/\r?\n/).find((l) => l.trim().length > 2)?.trim();
  const displayLabel = title || (firstCaptionLine ? firstCaptionLine.slice(0, 75) : undefined) || author;

  return {
    url,
    collection: collectionName,
    label: displayLabel,
    caption: caption || undefined,
    author: author || undefined,
  };
}

/**
 * Parses Instagram 2026 top-level array exports:
 * - saved_collections.json: [ { label_values: [{label:"Name", value:"Recipes"}, {dict:[{dict:[...post fields...]}]}] } ]
 * - saved_posts.json:       [ { label_values: [{label:"URL",...}, {label:"Caption",...}, ...] } ]
 */
function extractInstagramArrayExport(rootArr: unknown[]): {
  entries: RawBulkEntry[];
  format: 'instagram-collections' | 'instagram-saved';
} | null {
  if (rootArr.length === 0) return null;
  const first = rootArr[0];
  if (!first || typeof first !== 'object' || !Array.isArray((first as Record<string, unknown>).label_values)) {
    return null;
  }

  const firstLv = (first as { label_values: Record<string, unknown>[] }).label_values;
  const isCollections = firstLv.some((x) => x && x.label === 'Name' && typeof x.value === 'string');

  const entries: RawBulkEntry[] = [];

  if (isCollections) {
    for (const colObj of rootArr) {
      if (!colObj || typeof colObj !== 'object') continue;
      const lv = (colObj as Record<string, unknown>).label_values;
      if (!Array.isArray(lv)) continue;

      const nameField = lv.find(
        (x) => x && typeof x === 'object' && (x as Record<string, unknown>).label === 'Name'
      ) as Record<string, unknown> | undefined;
      const collectionName =
        typeof nameField?.value === 'string' && nameField.value.trim()
          ? decodeMetaUtf8(nameField.value.trim())
          : 'Instagram Collection';

      for (const item of lv) {
        if (!item || typeof item !== 'object') continue;
        const arr = (item as Record<string, unknown>).dict;
        if (!Array.isArray(arr)) continue;
        for (const postWrap of arr) {
          if (!postWrap || typeof postWrap !== 'object') continue;
          const postFields = (postWrap as Record<string, unknown>).dict;
          if (!Array.isArray(postFields)) continue;
          const parsedPost = parseMetaLabelValuesPost(postFields, collectionName);
          if (parsedPost) entries.push(parsedPost);
        }
      }
    }
    return { entries, format: 'instagram-collections' };
  }

  // Otherwise it's saved_posts.json (each array element's label_values is one saved post)
  for (const postObj of rootArr) {
    if (!postObj || typeof postObj !== 'object') continue;
    const lv = (postObj as Record<string, unknown>).label_values;
    if (!Array.isArray(lv)) continue;
    const parsedPost = parseMetaLabelValuesPost(lv, 'Instagram Saved');
    if (parsedPost) entries.push(parsedPost);
  }
  return { entries, format: 'instagram-saved' };
}

/**
 * Parses Instagram legacy object JSON exports:
 * - saved_collections.json (saved_saved_collections)
 * - saved_posts.json (saved_saved_media)
 */
function extractInstagramSaved(root: Record<string, unknown>): {
  entries: RawBulkEntry[];
  format: 'instagram-collections' | 'instagram-saved';
} | null {
  // 1. saved_collections.json
  if (Array.isArray(root.saved_saved_collections)) {
    const entries: { url: string; collection?: string; label?: string }[] = [];
    let currentCollection = 'Instagram Saved';

    for (const row of root.saved_saved_collections) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title : '';
      const smd = (obj.string_map_data || {}) as Record<
        string,
        { value?: string; href?: string; timestamp?: number }
      >;

      // Collection header row: { title: "Collection", string_map_data: { Name: { value: "Recipes" } } }
      if (title === 'Collection' && smd.Name?.value && !smd.Name?.href) {
        currentCollection = smd.Name.value;
        continue;
      }

      // Media item row inside a collection
      const href =
        smd.Name?.href ||
        smd['Saved on']?.href ||
        Object.values(smd).find((v) => typeof v?.href === 'string')?.href ||
        '';
      if (href && /^https?:\/\//i.test(href)) {
        const label = smd.Name?.value || title || undefined;
        entries.push({
          url: href.trim(),
          collection: currentCollection,
          label,
        });
      }
    }

    if (entries.length > 0) {
      return { entries, format: 'instagram-collections' };
    }
  }

  // 2. saved_posts.json
  if (Array.isArray(root.saved_saved_media)) {
    const entries: { url: string; collection?: string; label?: string }[] = [];
    for (const row of root.saved_saved_media) {
      if (!row || typeof row !== 'object') continue;
      const obj = row as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title : undefined;
      const smd = (obj.string_map_data || {}) as Record<
        string,
        { value?: string; href?: string }
      >;
      const href =
        smd['Saved on']?.href ||
        smd.Name?.href ||
        Object.values(smd).find((v) => typeof v?.href === 'string')?.href ||
        '';
      if (href && /^https?:\/\//i.test(href)) {
        entries.push({
          url: href.trim(),
          collection: 'Instagram Saved',
          label: title,
        });
      }
    }
    return { entries, format: 'instagram-saved' };
  }

  return null;
}

export function parseBulkInput(
  rawText: string,
  existingRecipeUrls: string[]
): BulkParseSummary {
  const existingSet = makeExistingSet(existingRecipeUrls);
  const seenInUpload = new Set<string>();
  let duplicateCount = 0;
  let ignoredLikesCount = 0;
  let preloadedCaptionsCount = 0;
  let sourceFormat: BulkParseSummary['sourceFormat'] = 'text-list';
  let rawEntries: RawBulkEntry[] = [];

  const trimmed = rawText.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const igArr = extractInstagramArrayExport(parsed);
        if (igArr) {
          rawEntries = igArr.entries;
          sourceFormat = igArr.format;
        }
      } else if (parsed && typeof parsed === 'object') {
        const ig = extractInstagramSaved(parsed as Record<string, unknown>);
        if (ig) {
          rawEntries = ig.entries;
          sourceFormat = ig.format;
        } else {
          const tt = extractTikTokFavorites(parsed);
          if (tt.entries.length > 0 || tt.ignoredLikesCount > 0) {
            rawEntries = tt.entries;
            ignoredLikesCount = tt.ignoredLikesCount;
            sourceFormat = 'tiktok-json';
          }
        }
      }
    } catch {
      // Fall through to plain-text URL extraction
    }
  }

  // Fallback: extract URLs line-by-line from plain text / CSV / pasted list
  if (rawEntries.length === 0 && sourceFormat === 'text-list') {
    const matches = trimmed.match(/https?:\/\/[^\s"'<>,)]+/gi) || [];
    rawEntries = matches.map((url) => ({ url: url.trim() }));
  }

  const items: ParsedBulkLink[] = [];
  const collectionSet = new Set<string>();

  for (let i = 0; i < rawEntries.length; i++) {
    const entry = rawEntries[i];
    const norm = normalizeUrlForCompare(entry.url);
    if (!norm || seenInUpload.has(norm)) {
      duplicateCount++;
      continue;
    }
    seenInUpload.add(norm);

    const alreadySaved = existingSet.has(norm);
    if (entry.collection) collectionSet.add(entry.collection);
    if (entry.caption && entry.caption.length > 20) preloadedCaptionsCount++;

    items.push({
      id: `bulk-${i}-${Math.random().toString(36).slice(2, 6)}`,
      url: entry.url,
      platform: detectPlatform(entry.url),
      collection: entry.collection,
      label: entry.label,
      caption: entry.caption,
      author: entry.author,
      savedAt: entry.savedAt,
      alreadySaved,
    });
  }

  return {
    items,
    collections: Array.from(collectionSet),
    sourceFormat,
    ignoredLikesCount,
    duplicateCount,
    preloadedCaptionsCount,
  };
}
