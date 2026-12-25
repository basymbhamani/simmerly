import { NextRequest, NextResponse } from 'next/server';
import { extractRecipeFromInput, GeminiRateLimitError } from '@/lib/extractors';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    const pastedText = typeof body.pastedText === 'string' ? body.pastedText.trim() : '';

    if (!url && !pastedText) {
      return NextResponse.json(
        { error: 'Please provide a recipe URL (TikTok, YouTube, Instagram, or website) or paste recipe text.' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    if (url) {
      try {
        const parsed = new URL(url);
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          return NextResponse.json(
            { error: 'URL must start with http:// or https://' },
            { status: 400, headers: CORS_HEADERS }
          );
        }
      } catch {
        return NextResponse.json(
          { error: 'Invalid URL format. Please paste a complete link starting with https://' },
          { status: 400, headers: CORS_HEADERS }
        );
      }
    }

    const preloadedAuthor =
      typeof body.preloadedAuthor === 'string' ? body.preloadedAuthor.trim() : '';
    const preloadedImageUrl =
      typeof body.preloadedImageUrl === 'string' ? body.preloadedImageUrl.trim() : '';
    const preloadedTitle =
      typeof body.preloadedTitle === 'string' ? body.preloadedTitle.trim() : '';
    const preloadedJsonLd =
      typeof body.preloadedJsonLd === 'string' ? body.preloadedJsonLd.trim() : '';

    const result = await extractRecipeFromInput({
      url,
      pastedText,
      preloadedAuthor,
      preloadedImageUrl,
      preloadedTitle,
      preloadedJsonLd,
      skipNonRecipes: Boolean(body.skipNonRecipes),
      allowSupadata: body.allowSupadata !== false,
      fastOnly: Boolean(body.fastOnly),
    });

    return NextResponse.json(result, { status: 200, headers: CORS_HEADERS });
  } catch (err) {
    if (err instanceof GeminiRateLimitError) {
      console.warn(`[extract] 429 transient error: ${err.message}`);
      return NextResponse.json(
        { error: err.message, rateLimited: true },
        { status: 429, headers: CORS_HEADERS }
      );
    }
    console.error('Recipe extraction error:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to extract recipe. Try pasting the caption or text manually.',
      },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
