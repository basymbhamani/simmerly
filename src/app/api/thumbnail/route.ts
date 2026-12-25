import { NextRequest, NextResponse } from 'next/server';
import {
  fetchPermanentThumbnail,
  inlineImageAsDataUrl,
  ThumbnailRateLimitError,
} from '@/lib/extractors';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  const t0 = Date.now();
  let reqUrl = '';
  try {
    const body = await req.json();
    const rawImageUrl = typeof body.rawImageUrl === 'string' ? body.rawImageUrl.trim() : '';
    if (rawImageUrl && rawImageUrl.startsWith('http')) {
      const inlined = await inlineImageAsDataUrl(rawImageUrl);
      const ok = inlined.startsWith('data:image/');
      return NextResponse.json(
        { imageUrl: ok ? inlined : '', found: ok },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const url = typeof body.url === 'string' ? body.url.trim() : '';
    reqUrl = url;
    if (!url) {
      return NextResponse.json({ error: 'Missing url' }, { status: 400, headers: CORS_HEADERS });
    }

    if (body.resolveOnly) {
      let current = url;
      const scRegex = /instagram\.com\/(?:[^/?#]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]+)/i;
      try {
        for (let hop = 0; hop < 4; hop++) {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 4500);
          const r = await fetch(current, {
            redirect: 'manual',
            signal: controller.signal,
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
          });
          clearTimeout(timer);
          const loc = r.headers.get('location');
          if (!loc) break;
          current = new URL(loc, current).toString();
          const decoded = (() => {
            try {
              return decodeURIComponent(current);
            } catch {
              return current;
            }
          })();
          const m = current.match(scRegex) || decoded.match(scRegex);
          if (m?.[1]) {
            current = `https://www.instagram.com/p/${m[1]}/`;
            break;
          }
        }
      } catch {
        // Return best resolved URL so far
      }
      console.log(`[thumbnail] resolveOnly in=${url.slice(0, 55)} out=${current.slice(0, 55)}`);
      return NextResponse.json(
        { resolvedUrl: current },
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const imageUrl = await fetchPermanentThumbnail(url, { throwOnRateLimit: true });
    console.log(
      `[thumbnail] url=${url.slice(0, 65)} found=${Boolean(imageUrl)} dataUrl=${imageUrl.startsWith('data:')} len=${imageUrl.length} ms=${Date.now() - t0}`
    );
    return NextResponse.json(
      { imageUrl, found: Boolean(imageUrl) },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    if (err instanceof ThumbnailRateLimitError) {
      console.log(`[thumbnail] rate_limited=429 url=${reqUrl.slice(0, 65)} ms=${Date.now() - t0}`);
      return NextResponse.json(
        { error: err.message, imageUrl: '', found: false, retryAfterMs: 12000 },
        { status: 429, headers: CORS_HEADERS }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Thumbnail fetch failed', imageUrl: '', found: false },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
