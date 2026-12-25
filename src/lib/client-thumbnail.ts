/**
 * Client-side permanent thumbnail fetcher for Instagram Reels & Posts.
 * Runs directly from the user's own browser/phone IP (r.jina.ai allows CORS +
 * Instagram CDN allows Access-Control-Allow-Origin: *), completely avoiding
 * shared Vercel datacenter IP rate limits (429s) and burning 0 API tokens.
 */

export class ClientRateLimitError extends Error {
  constructor(message = 'Rate limit reached (429)') {
    super(message);
    this.name = 'ClientRateLimitError';
  }
}

export interface DirectThumbResult {
  imageUrl: string;
  reason?: string;
}

export function extractInstagramShortcode(sourceUrl: string): string | null {
  if (!sourceUrl) return null;
  const matchFrom = (s: string) =>
    s.match(/instagram\.com\/(?:[^/?#]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]+)/i)?.[1] || null;
  const direct = matchFrom(sourceUrl);
  if (direct) return direct;
  try {
    const decoded = decodeURIComponent(sourceUrl);
    return matchFrom(decoded);
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Read failed'));
    reader.onerror = () => reject(new Error('Read error'));
    reader.readAsDataURL(blob);
  });
}

async function compressImageBlobToJpegDataUrl(blob: Blob, maxWidth = 720): Promise<string> {
  if (blob.size <= 160_000 && (blob.type === 'image/jpeg' || blob.type === 'image/webp')) {
    return blobToDataUrl(blob);
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    const scale = Math.min(1, maxWidth / (img.naturalWidth || maxWidth));
    const w = Math.max(1, Math.round((img.naturalWidth || maxWidth) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || maxWidth) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blobToDataUrl(blob);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function fetchInstagramThumbnailDirectDetailed(
  sourceUrl: string,
  serverThumbnailEndpoint?: string
): Promise<DirectThumbResult> {
  const shortcode = extractInstagramShortcode(sourceUrl);
  if (!shortcode) return { imageUrl: '', reason: 'no_shortcode' };

  // Prefer /p/<shortcode>/ first because Instagram redirects /reel/<shortcode>/ to login (?is_from_rle) on some Reels
  const candidateUrls = [
    `https://www.instagram.com/p/${shortcode}/`,
    `https://www.instagram.com/reel/${shortcode}/`,
  ];

  let rawImgUrl = '';
  let lastReason = 'no_og_image';

  for (const candidateUrl of candidateUrls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    let html = '';
    try {
      const res = await fetch(`https://r.jina.ai/${candidateUrl}`, {
        signal: controller.signal,
        headers: {
          Accept: 'text/plain',
          'X-Return-Format': 'html',
          'X-Target-Selector': 'head',
        },
      });
      if (res.status === 429) {
        throw new ClientRateLimitError('Direct Jina 429');
      }
      if (!res.ok) {
        lastReason = `jina_http_${res.status}`;
        continue;
      }
      html = await res.text();
    } catch (err) {
      if (err instanceof ClientRateLimitError) throw err;
      lastReason = `jina_fetch_err:${err instanceof Error ? err.message : 'network'}`;
      continue;
    } finally {
      clearTimeout(timer);
    }

    const ogMatch =
      html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i) ||
      html.match(/content=["']([^"']+)["'][^>]*property=["']og:image["']/i);
    const posterMatch = html.match(/poster=["']([^"']+)["']/i);
    const found = (ogMatch?.[1] || posterMatch?.[1] || '').replace(/&amp;/g, '&').trim();
    if (found && found.startsWith('http')) {
      rawImgUrl = found;
      break;
    }
    lastReason = `no_og_image(len=${html.length})`;
  }

  if (!rawImgUrl) {
    return { imageUrl: '', reason: lastReason };
  }

  // Download directly in browser (Instagram CDN sends Access-Control-Allow-Origin: *)
  try {
    const imgRes = await fetch(rawImgUrl);
    if (imgRes.ok) {
      const blob = await imgRes.blob();
      if (blob.size > 0 && blob.type.startsWith('image/')) {
        const dataUrl = await compressImageBlobToJpegDataUrl(blob);
        if (dataUrl.startsWith('data:image/')) return { imageUrl: dataUrl };
      }
    }
  } catch {
    // Fall back to server-side image inliner (does NOT call Jina)
  }

  if (serverThumbnailEndpoint) {
    try {
      const proxyRes = await fetch(serverThumbnailEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawImageUrl: rawImgUrl }),
      });
      if (proxyRes.ok) {
        const data = (await proxyRes.json()) as { imageUrl?: string; found?: boolean };
        if (data.found && data.imageUrl) return { imageUrl: data.imageUrl };
      }
    } catch {
      // Ignore
    }
  }

  return { imageUrl: '', reason: 'img_download_failed' };
}

export async function fetchInstagramThumbnailDirect(
  sourceUrl: string,
  serverThumbnailEndpoint?: string
): Promise<string> {
  const res = await fetchInstagramThumbnailDirectDetailed(sourceUrl, serverThumbnailEndpoint);
  return res.imageUrl;
}

export interface DirectInstagramPost {
  resolvedUrl: string;
  author: string;
  caption: string;
  imageUrl: string;
}

function isLoginBoilerplate(s: string): boolean {
  return (
    !s ||
    /^(instagram|login\s*[•·-]\s*instagram)$/i.test(s.trim()) ||
    /create an account or log in to instagram/i.test(s)
  );
}

/**
 * Fetches an Instagram Reel/Post caption, creator, and permanent JPEG cover directly from the
 * user's own browser/phone IP (using CORS-enabled r.jina.ai), completely bypassing Vercel
 * shared-IP 429 limits and needing 0 Jina API key tokens.
 */
export async function fetchInstagramPostDirect(
  sourceUrl: string,
  serverThumbnailEndpoint?: string
): Promise<DirectInstagramPost | null> {
  let targetUrl = sourceUrl.trim();
  let shortcode = extractInstagramShortcode(targetUrl);

  // Resolve Instagram Android Share Sheet /share/... redirect URLs first if needed
  if (!shortcode && serverThumbnailEndpoint && /instagram\.com\/share\//i.test(targetUrl)) {
    try {
      const r = await fetch(serverThumbnailEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl, resolveOnly: true }),
      });
      if (r.ok) {
        const data = (await r.json()) as { resolvedUrl?: string };
        if (data.resolvedUrl) {
          targetUrl = data.resolvedUrl;
          shortcode = extractInstagramShortcode(targetUrl);
        }
      }
    } catch {
      // Continue — Jina can also follow /share/ redirects directly below
    }
  }

  // Prefer /p/<shortcode>/ first (avoids Instagram's /reel/ -> /accounts/login/?is_from_rle redirect!)
  const canonicalUrl = shortcode
    ? `https://www.instagram.com/p/${shortcode}/`
    : targetUrl;

  // Fetch markdown (for caption + author + resolved URL Source) directly from user's own IP
  const fetchMarkdown = async (u: string): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    try {
      const res = await fetch(`https://r.jina.ai/${u}`, {
        signal: controller.signal,
        headers: { Accept: 'text/plain' },
      });
      if (!res.ok) return '';
      return await res.text();
    } catch {
      return '';
    } finally {
      clearTimeout(timer);
    }
  };

  const parseMd = (rawMd: string): { author: string; caption: string } => {
    if (!rawMd.trim() || /warning:.*captcha/i.test(rawMd)) return { author: '', caption: '' };
    const titleBlock = rawMd
      .match(/^Title:\s*([\s\S]*?)(?:\n\nURL Source:|\n\nMarkdown Content:|$)/)?.[1]
      ?.trim();
    if (!titleBlock) return { author: '', caption: '' };
    const igMatch = titleBlock.match(/^([\s\S]*?)\s+on Instagram:\s*"([\s\S]*)"$/);
    const parsedAuthor = igMatch ? igMatch[1].trim() : '';
    const parsedCaption = igMatch ? igMatch[2].trim() : titleBlock;
    if (isLoginBoilerplate(parsedCaption)) return { author: '', caption: '' };
    return { author: parsedAuthor, caption: parsedCaption };
  };

  let [md, initialThumb] = await Promise.all([
    fetchMarkdown(canonicalUrl),
    shortcode
      ? fetchInstagramThumbnailDirectDetailed(canonicalUrl, serverThumbnailEndpoint).catch(() => ({
          imageUrl: '',
        }))
      : Promise.resolve({ imageUrl: '' }),
  ]);

  let parsed = parseMd(md);
  // If /p/<shortcode>/ returned login boilerplate, retry /reel/<shortcode>/ once
  if (shortcode && !parsed.caption) {
    const altMd = await fetchMarkdown(`https://www.instagram.com/reel/${shortcode}/`);
    const altParsed = parseMd(altMd);
    if (altParsed.caption) {
      md = altMd;
      parsed = altParsed;
    }
  }

  // If we started from an unresolved /share/... URL, extract the real shortcode from Jina's URL Source
  let finalCanonicalUrl = shortcode ? `https://www.instagram.com/reel/${shortcode}/` : canonicalUrl;
  let finalImageUrl = initialThumb.imageUrl;
  if (!shortcode && md) {
    const urlSource = md.match(/^URL Source:\s*(\S+)/m)?.[1] || '';
    const resolvedSc = extractInstagramShortcode(urlSource) || extractInstagramShortcode(md);
    if (resolvedSc) {
      shortcode = resolvedSc;
      finalCanonicalUrl = `https://www.instagram.com/reel/${resolvedSc}/`;
      const [pMd, thumbRes] = await Promise.all([
        !parsed.caption ? fetchMarkdown(`https://www.instagram.com/p/${resolvedSc}/`) : Promise.resolve(''),
        fetchInstagramThumbnailDirectDetailed(
          `https://www.instagram.com/p/${resolvedSc}/`,
          serverThumbnailEndpoint
        ).catch(() => ({ imageUrl: '' })),
      ]);
      if (!parsed.caption && pMd) parsed = parseMd(pMd);
      finalImageUrl = thumbRes.imageUrl;
    }
  }

  const { author, caption } = parsed;
  if (!caption && !finalImageUrl) return null;

  return {
    resolvedUrl: finalCanonicalUrl,
    author,
    caption,
    imageUrl: finalImageUrl,
  };
}

/**
 * Fallback for Cloudflare / HTTP 403 recipe websites: fetches clean markdown directly
 * from the user's own browser/phone IP via CORS-enabled r.jina.ai.
 */
export async function fetchWebsiteViaJinaDirect(
  url: string
): Promise<{
  title: string;
  author: string;
  resolvedUrl: string;
  text: string;
  imageUrl: string;
} | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(`https://r.jina.ai/${url.trim()}`, {
      signal: controller.signal,
      headers: { Accept: 'text/plain' },
    });
    if (!res.ok) return null;
    const md = await res.text();
    if (
      !md ||
      md.length < 200 ||
      /warning:.*captcha/i.test(md) ||
      /warning:\s*target url returned error\s*(?:401|403|429|451|500|503)/i.test(md) ||
      /anonymous access to domain .* blocked/i.test(md)
    ) {
      return null;
    }
    const title = md.match(/^Title:\s*(.+)$/m)?.[1]?.trim() || 'Web Recipe';
    const finalUrlMatch = md.match(/^Final URL:\s*(https?:\/\/\S+)/m);
    const sourceUrlMatch = md.match(/^URL Source:\s*(https?:\/\/\S+)/m);
    const resolvedUrl = (finalUrlMatch?.[1] || sourceUrlMatch?.[1] || url).trim();

    let author = '';
    try {
      const host = new URL(resolvedUrl).hostname.replace(/^www\./, '');
      if (host && !/^(share\.google|goo\.gl|bit\.ly|tinyurl\.com|t\.co|pin\.it)$/i.test(host)) {
        author = host;
      }
    } catch {
      // Keep empty so server/AI fills it in
    }

    // Parse balanced-parenthesis markdown images so both AllRecipes (filters:no_upscale())
    // and extensionless CDN photos (Squarespace, Substack, Bon Appetit, etc.) work cleanly
    const imageCandidates: string[] = [];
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
        if (
          rawUrl.startsWith('http') &&
          !/logo|icon|avatar|sprite|badge|1x1|pixel|spacer|gravatar|author|profile|svg(\?|$)/i.test(
            rawUrl
          )
        ) {
          imageCandidates.push(rawUrl);
        }
        idx = pos + 1;
      } else {
        idx = urlStart;
      }
    }
    const imageUrl =
      imageCandidates.find((u) => /\.(?:jpe?g|png|webp|avif)(?:\?|$)/i.test(u)) ||
      imageCandidates[0] ||
      '';

    // Focus around the real recipe section (Ingredients + Directions) so mega-menus don't crowd it out
    let focusedText = md;
    if (md.length > 9000) {
      const header = md.slice(0, 450);
      const dirMatch = md.match(
        /(?:^|\n)\s*#{1,4}\s*(?:directions|instructions|method|preparation|steps)\b/i
      );
      if (dirMatch && typeof dirMatch.index === 'number') {
        const start = Math.max(0, dirMatch.index - 2800);
        focusedText = `${header}\n\n...\n\n${md.slice(start, start + 8500)}`;
      } else {
        const ingMatches = Array.from(md.matchAll(/(?:^|\n)\s*#{1,4}\s*ingredients\b/gi));
        const lastIng = ingMatches[ingMatches.length - 1];
        if (lastIng && typeof lastIng.index === 'number') {
          const start = Math.max(0, lastIng.index - 1000);
          focusedText = `${header}\n\n...\n\n${md.slice(start, start + 8500)}`;
        } else {
          focusedText = md.slice(0, 9000);
        }
      }
    }

    return {
      title,
      author,
      resolvedUrl,
      text: focusedText,
      imageUrl,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
