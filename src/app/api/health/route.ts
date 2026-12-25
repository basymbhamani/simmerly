import { NextResponse } from 'next/server';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      status: 'ok',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      jinaConfigured: Boolean(process.env.JINA_API_KEY),
      supadataConfigured: Boolean(process.env.SUPADATA_API_KEY),
      firebaseConfigured: Boolean(
        process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
          process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
      ),
    },
    { headers: CORS_HEADERS }
  );
}
