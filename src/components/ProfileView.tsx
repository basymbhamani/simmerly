'use client';

import React, { useState } from 'react';
import { Globe, LogOut, Moon, Scale, Sun, UploadCloud } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { isNativeAndroidApp } from '@/lib/firebase';
import { UnitSystem } from '@/lib/units';

export function ProfileView() {
  const {
    user,
    apiBaseUrl,
    recipes,
    folders,
    darkMode,
    unitSystem,
    toggleDarkMode,
    setUnitSystem,
    signInWithGoogle,
    signOut,
    disconnectServer,
    syncDemoRecipesToCloud,
  } = useApp();

  const isNative = isNativeAndroidApp();
  const hasBakedUrl = Boolean((process.env.NEXT_PUBLIC_API_BASE_URL || '').trim());

  const [authError, setAuthError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
    }
  };

  const handleSyncLocal = async () => {
    setSyncing(true);
    try {
      await syncDemoRecipesToCloud();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="font-serif text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
        Account
      </h1>

      {/* Profile Card */}
      <section className="rounded-3xl border border-stone-200/80 bg-white p-6 dark:border-stone-800 dark:bg-stone-900">
        {user ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {user.photoURL ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  className="h-12 w-12 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-simmerly-accent text-lg font-bold text-white">
                  {(user.displayName || user.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="truncate font-serif text-lg font-semibold text-stone-900 dark:text-white">
                  {user.displayName || 'Account'}
                </h2>
                <p className="truncate text-xs text-stone-500">{user.email}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {recipes.length === 0 && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handleSyncLocal}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
                >
                  <UploadCloud className="h-3.5 w-3.5" />
                  {syncing ? 'Importing...' : 'Starter Recipes'}
                </button>
              )}
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 px-3.5 py-2 text-xs font-medium text-stone-600 transition hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <h2 className="font-serif text-lg font-semibold text-stone-900 dark:text-white">
                Sign in to sync
              </h2>
              <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                Keep your recipes, cookbooks, and grocery list in sync across devices.
              </p>
            </div>

            {authError && (
              <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
                {authError}
              </p>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="flex w-full items-center justify-center gap-3 rounded-2xl border border-stone-200 bg-white px-5 py-3 text-sm font-semibold text-stone-800 transition hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-800 dark:text-white dark:hover:bg-stone-700"
            >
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
            </button>
          </div>
        )}

        <div className="mt-6 grid grid-cols-4 gap-3 border-t border-stone-100 pt-5 text-center dark:border-stone-800">
          <div>
            <p className="text-xl font-semibold text-stone-900 dark:text-white">{recipes.length}</p>
            <p className="mt-0.5 text-[11px] text-stone-500">Recipes</p>
          </div>
          <div>
            <p className="text-xl font-semibold text-stone-900 dark:text-white">
              {recipes.filter((r) => r.isFavorite).length}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500">Starred</p>
          </div>
          <div>
            <p className="text-xl font-semibold text-stone-900 dark:text-white">
              {recipes.filter((r) => r.isMade).length}
            </p>
            <p className="mt-0.5 text-[11px] text-stone-500">Made</p>
          </div>
          <div>
            <p className="text-xl font-semibold text-stone-900 dark:text-white">{folders.length}</p>
            <p className="mt-0.5 text-[11px] text-stone-500">Cookbooks</p>
          </div>
        </div>
      </section>

      {/* Preferences Card */}
      <section className="divide-y divide-stone-100 rounded-3xl border border-stone-200/80 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
        {/* Measurement Units */}
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300">
              <Scale className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-stone-900 dark:text-white">Units</h3>
              <p className="text-xs text-stone-500">Ingredients &amp; temperatures</p>
            </div>
          </div>

          <div className="flex items-center rounded-full bg-stone-100 p-1 dark:bg-stone-800">
            {(
              [
                { id: 'original', label: 'Original' },
                { id: 'us', label: 'US' },
                { id: 'metric', label: 'Metric' },
                { id: 'grams', label: 'Grams' },
              ] as { id: UnitSystem; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setUnitSystem(opt.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  unitSystem === opt.id
                    ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-700 dark:text-white'
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Appearance */}
        <div className="flex items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-amber-300">
              {darkMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-stone-900 dark:text-white">Dark Mode</h3>
              <p className="text-xs text-stone-500">{darkMode ? 'On' : 'Off'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label="Toggle dark mode"
            className={`relative h-7 w-12 rounded-full transition ${
              darkMode ? 'bg-simmerly-accent' : 'bg-stone-300 dark:bg-stone-700'
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                darkMode ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>

        {/* Connected Server (Universal Android APK only) */}
        {isNative && !hasBakedUrl && (
          <div className="flex items-center justify-between gap-4 p-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                <Globe className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-stone-900 dark:text-white">Server</h3>
                <p className="truncate text-xs text-stone-500">
                  {apiBaseUrl ? apiBaseUrl.replace(/^https?:\/\//, '') : 'Offline mode'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={disconnectServer}
              className="shrink-0 rounded-full border border-stone-200 px-3.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              {apiBaseUrl ? 'Change' : 'Connect'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
