'use client';

import React, { useState } from 'react';
import { GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { auth, googleProvider, isFirebaseConfigured } from '@/lib/firebase';
import { SimmerlyLogo } from '@/components/SimmerlyLogo';

export default function MobileAuthPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  const handleSignIn = async () => {
    setError(null);
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setError('Firebase is not configured on this server yet.');
      return;
    }

    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const cred = GoogleAuthProvider.credentialFromResult(result);
      const idToken = cred?.idToken || '';
      const accessToken = cred?.accessToken || '';

      if (!idToken && !accessToken) {
        throw new Error('Google did not return a sign-in token. Please try again.');
      }

      const params = new URLSearchParams();
      if (idToken) params.set('idToken', idToken);
      if (accessToken) params.set('accessToken', accessToken);

      const url = `simmerly://auth#${params.toString()}`;
      setSignedInEmail(result.user.email || result.user.displayName || 'your Google account');
      setDeepLink(url);

      // Immediately hand back to the Android app
      window.location.href = url;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setError(
          `Add "${window.location.hostname}" under Firebase Console → Authentication → Settings → Authorized domains, then retry.`
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setError('Sign-in was canceled. Tap below to try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#FAF8F5] p-6 text-stone-900 dark:bg-[#131110] dark:text-stone-100">
      <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-7 text-center shadow-card dark:border-stone-800 dark:bg-stone-900">
        <div className="mx-auto flex justify-center">
          <SimmerlyLogo className="h-14 w-14" />
        </div>

        <h1 className="mt-4 font-serif text-2xl font-bold">Sign in to Simmerly</h1>
        <p className="mt-1.5 text-sm text-stone-500 dark:text-stone-400">
          {deepLink
            ? `Signed in as ${signedInEmail}. Returning you to the Simmerly app...`
            : 'Complete Google Sign-In in Chrome to sync your recipes to your Android app.'}
        </p>

        {error && (
          <div className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-left text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </div>
        )}

        {deepLink ? (
          <div className="mt-6 space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3.5 py-1.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Google account verified!
            </div>
            <a
              href={deepLink}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-simmerly-accent px-5 py-3.5 text-sm font-bold text-white shadow-md hover:bg-simmerly-accentHover"
            >
              <span>Return to Simmerly</span>
              <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={handleSignIn}
            className="mt-6 flex w-full items-center justify-center gap-3 rounded-2xl border border-stone-300 bg-white px-5 py-3.5 text-sm font-semibold text-stone-900 shadow-sm transition hover:bg-stone-50 disabled:opacity-60 dark:border-stone-700 dark:bg-stone-800 dark:text-white"
          >
            {loading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin text-simmerly-accent" />
                <span>Opening Google Sign-In...</span>
              </>
            ) : (
              <>
                <svg className="h-5 w-5" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                  />
                  <path
                    fill="#34A853"
                    d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                  />
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>
        )}
      </div>
    </main>
  );
}
