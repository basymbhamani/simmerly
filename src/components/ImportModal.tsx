'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Globe,
  Link2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_CATEGORIES,
  CATEGORY_META,
  ClippedPagePayload,
  ExtractionResult,
  Ingredient,
  RecipeCategory,
  RecipeStep,
} from '@/types/recipe';
import {
  autoCategorizeRecipe,
  detectAisle,
  detectPlatform,
  extractTimerMinutes,
  parseIngredientLine,
} from '@/lib/categorizer';
import {
  fetchInstagramPostDirect,
  fetchInstagramThumbnailDirect,
  fetchWebsiteViaJinaDirect,
} from '@/lib/client-thumbnail';
import { useApp } from '@/context/AppContext';
import { PlatformBadge } from './PlatformBadge';
import { BulkImportTab } from './BulkImportTab';

interface ImportModalProps {
  open: boolean;
  initialUrl?: string | null;
  autoExtract?: boolean;
  clippedPage?: ClippedPagePayload | null;
  onClose: () => void;
  onSaved: (recipeId: string) => void;
}

export function ImportModal({
  open,
  initialUrl,
  autoExtract = false,
  clippedPage = null,
  onClose,
  onSaved,
}: ImportModalProps) {
  const { apiBaseUrl, authLoading, folders, saveRecipe } = useApp();

  const [tab, setTab] = useState<'link' | 'bulk' | 'manual'>('link');
  const [url, setUrl] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [showNotesField, setShowNotesField] = useState(false);
  const [blockedSiteUrl, setBlockedSiteUrl] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingStage, setLoadingStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  // Editable draft (used for both Preview after AI extract AND Manual mode)
  const [draft, setDraft] = useState<ExtractionResult['recipe'] | null>(null);
  const [pendingAutoSaveDraft, setPendingAutoSaveDraft] = useState<
    ExtractionResult['recipe'] | null
  >(null);
  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);

  // Manual form state
  const [manualTitle, setManualTitle] = useState('');
  const [manualDescription, setManualDescription] = useState('');
  const [manualCategory, setManualCategory] = useState<RecipeCategory>('Foods');
  const [manualServings, setManualServings] = useState(2);
  const [manualPrep, setManualPrep] = useState(10);
  const [manualCook, setManualCook] = useState(15);
  const [manualImage, setManualImage] = useState('');
  const [manualIngredientsText, setManualIngredientsText] = useState('');
  const [manualStepsText, setManualStepsText] = useState('');

  const getNativeClipBrowser = () => {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      SimmerlyNative?: { openClipBrowser?: (targetUrl: string) => void };
    };
    return win.SimmerlyNative?.openClipBrowser || null;
  };

  const runSilentNativeWebExtract = (
    targetUrl: string
  ): Promise<{
    status: string;
    url: string;
    title: string;
    imageUrl: string;
    jsonLd: string;
    text: string;
  } | null> => {
    if (typeof window === 'undefined') return Promise.resolve(null);
    const win = window as unknown as {
      SimmerlyNative?: { silentExtractPage?: (url: string, reqId: string) => void };
    };
    if (!win.SimmerlyNative?.silentExtractPage) return Promise.resolve(null);

    const reqId = `se-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    return new Promise((resolve) => {
      let settled = false;
      const done = (
        val: {
          status: string;
          url: string;
          title: string;
          imageUrl: string;
          jsonLd: string;
          text: string;
        } | null
      ) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener('simmerly:silent-extract', onEvent);
        resolve(val);
      };

      const onEvent = (e: Event) => {
        try {
          const detail = (e as CustomEvent<string>).detail;
          const parsed = typeof detail === 'string' ? JSON.parse(detail) : detail;
          if (parsed && parsed.reqId === reqId) {
            done(parsed);
          }
        } catch {
          // Ignore malformed event
        }
      };

      const timer = setTimeout(() => done(null), 5000);
      window.addEventListener('simmerly:silent-extract', onEvent);
      try {
        win.SimmerlyNative?.silentExtractPage?.(targetUrl, reqId);
      } catch {
        done(null);
      }
    });
  };

  const runExtraction = async (
    targetUrl: string,
    targetNotes: string,
    clipped?: ClippedPagePayload | null
  ) => {
    if (!targetUrl.trim() && !targetNotes.trim() && !clipped?.jsonLd && !clipped?.text) {
      setError('Paste a recipe or video link first.');
      return;
    }

    setError(null);
    setBlockedSiteUrl(null);
    setWarnings([]);
    setLoading(true);
    setLoadingStage('Reading recipe...');

    const stageTimer1 = setTimeout(() => {
      setLoadingStage('Reading recipe details...');
    }, 1000);
    const stageTimer2 = setTimeout(() => {
      setLoadingStage('Formatting ingredients & steps...');
    }, 2500);

    try {
      const endpoint = `${apiBaseUrl || ''}/api/extract`;
      const thumbEndpoint = `${apiBaseUrl || ''}/api/thumbnail`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };

      let finalUrl = (clipped?.url || targetUrl).trim();
      let combinedNotes = (clipped?.text || targetNotes).trim();
      let preloadedAuthor = '';
      let preloadedImageUrl = (clipped?.imageUrl || '').trim();
      const preloadedTitle = (clipped?.title || '').trim();
      const preloadedJsonLd = (clipped?.jsonLd || '').trim();

      if (!clipped && finalUrl && detectPlatform(finalUrl) === 'instagram') {
        setLoadingStage('Reading post...');
        const directPost = await fetchInstagramPostDirect(finalUrl, thumbEndpoint).catch(() => null);
        if (directPost) {
          finalUrl = directPost.resolvedUrl || finalUrl;
          preloadedAuthor = directPost.author || '';
          preloadedImageUrl = directPost.imageUrl || '';
          if (directPost.caption) {
            combinedNotes = combinedNotes
              ? `${directPost.caption}\n\n${combinedNotes}`
              : directPost.caption;
          }
        }
      }

      setLoadingStage('Formatting recipe...');
      const isWebsiteImport = !clipped && Boolean(finalUrl) && detectPlatform(finalUrl) === 'website';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: finalUrl,
          pastedText: combinedNotes,
          preloadedAuthor,
          preloadedImageUrl,
          preloadedTitle,
          preloadedJsonLd,
          fastOnly: isWebsiteImport,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not import this recipe right now.');
      }

      let result = data as ExtractionResult;

      const isBlockedWebsite =
        !clipped &&
        finalUrl &&
        detectPlatform(finalUrl) === 'website' &&
        ((result.extractionMethod === 'heuristic' &&
          result.warnings?.some((w) => /403|451|blocked|could not download/i.test(w))) ||
          (result.recipe.ingredients.length === 0 && result.recipe.steps.length === 0));

      if (isBlockedWebsite) {
        const resolvedLink = result.recipe.sourceUrl || finalUrl;
        const knownPhoto =
          result.recipe.imageUrl && !result.recipe.imageUrl.includes('images.unsplash.com')
            ? result.recipe.imageUrl
            : '';
        const knownAuthor = result.recipe.author || '';
        let recovered = false;

        // Fast Path A (Android): silently read Schema.org Recipe JSON-LD directly from Chromium WebView (~1s, 0 AI!)
        // Immediately aborts if the site presents a CAPTCHA/anti-bot challenge (never waits out or bypasses challenges).
        setLoadingStage('Reading recipe page...');
        const nativeRes = await runSilentNativeWebExtract(resolvedLink);
        if (nativeRes && nativeRes.status === 'ok' && (nativeRes.jsonLd || nativeRes.text.length > 250)) {
          setLoadingStage('Formatting recipe...');
          const clipRes = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              url: nativeRes.url || resolvedLink,
              pastedText: nativeRes.text || combinedNotes,
              preloadedTitle: nativeRes.title || result.recipe.title,
              preloadedAuthor: knownAuthor,
              preloadedImageUrl: nativeRes.imageUrl || knownPhoto,
              preloadedJsonLd: nativeRes.jsonLd || '',
            }),
          });
          const clipData = await clipRes.json().catch(() => null);
          if (
            clipRes.ok &&
            clipData?.recipe &&
            clipData.extractionMethod !== 'heuristic' &&
            clipData.recipe.ingredients?.length > 0 &&
            clipData.recipe.steps?.length > 0
          ) {
            result = clipData as ExtractionResult;
            if (knownPhoto && result.recipe.imageUrl.includes('images.unsplash.com')) {
              result.recipe.imageUrl = knownPhoto;
            }
            recovered = true;
          }
        }

        // Fast Path B: If not recovered (e.g. Desktop web or site presented an anti-bot challenge on direct load),
        // try direct Jina Reader from user's own IP (now starts immediately at ~0.6s instead of after a 6s server hang!)
        if (!recovered) {
          setLoadingStage('Reading webpage...');
          const directWeb = await fetchWebsiteViaJinaDirect(finalUrl);
          if (directWeb && directWeb.text.length > 200) {
            setLoadingStage('Formatting recipe...');
            const recoveredPhoto = directWeb.imageUrl || knownPhoto;
            const retryRes = await fetch(endpoint, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                url: directWeb.resolvedUrl || resolvedLink,
                pastedText: combinedNotes
                  ? `${directWeb.text}\n\n${combinedNotes}`
                  : directWeb.text,
                preloadedTitle: directWeb.title,
                preloadedAuthor: directWeb.author || knownAuthor,
                preloadedImageUrl: recoveredPhoto,
              }),
            });
            const retryData = await retryRes.json().catch(() => null);
            if (
              retryRes.ok &&
              retryData?.recipe &&
              retryData.extractionMethod !== 'heuristic' &&
              retryData.recipe.ingredients?.length > 0 &&
              retryData.recipe.steps?.length > 0
            ) {
              result = retryData as ExtractionResult;
              if (recoveredPhoto && result.recipe.imageUrl.includes('images.unsplash.com')) {
                result.recipe.imageUrl = recoveredPhoto;
              }
              recovered = true;
            }
          }
        }

        if (!recovered) {
          // Site blocks automated fetches -> offer built-in visible browser on Android or Chrome Clipper on Web!
          setBlockedSiteUrl(resolvedLink);
          if (!getNativeClipBrowser()) {
            setShowNotesField(true);
          }
          setError(
            getNativeClipBrowser()
              ? 'This website blocks direct import. Open it below and tap "Save This Recipe" once it loads.'
              : 'This website blocks automatic import. Use the Chrome Clipper or paste the recipe text below.'
          );
          return;
        }
      }

      if (preloadedImageUrl && !result.recipe.imageUrl.startsWith('data:')) {
        result.recipe.imageUrl = preloadedImageUrl;
      }

      setDraft(result.recipe);
      setWarnings(result.warnings || []);

      // If a fallback placeholder photo came back, upgrade it asynchronously in the background
      // instead of blocking the user for extra seconds!
      if (
        (!result.recipe.imageUrl || result.recipe.imageUrl.includes('images.unsplash.com')) &&
        (result.recipe.sourceUrl || finalUrl)
      ) {
        const photoLink = result.recipe.sourceUrl || finalUrl;
        const platformForThumb = result.recipe.sourcePlatform;
        void (async () => {
          try {
            let found = '';
            if (platformForThumb === 'instagram') {
              found = await fetchInstagramThumbnailDirect(photoLink, thumbEndpoint).catch(() => '');
            } else if (photoLink.startsWith('http')) {
              const thumbRes = await fetch(thumbEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: photoLink }),
              }).catch(() => null);
              const thumbData =
                thumbRes && thumbRes.ok ? await thumbRes.json().catch(() => null) : null;
              if (thumbData?.imageUrl) found = thumbData.imageUrl;
            }
            if (found && !found.includes('images.unsplash.com')) {
              setDraft((prev) => (prev ? { ...prev, imageUrl: found } : prev));
            }
          } catch {
            // Silent background upgrade
          }
        })();
      }

      // When clipped from the Chrome Extension or Android In-App Browser with full details,
      // auto-save immediately so "Save This Recipe" truly saves in 1 click!
      if (
        clipped &&
        result.recipe.ingredients.length > 0 &&
        result.recipe.steps.length > 0
      ) {
        setPendingAutoSaveDraft(result.recipe);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not import this recipe. Try again or paste the recipe text.'
      );
    } finally {
      clearTimeout(stageTimer1);
      clearTimeout(stageTimer2);
      setLoading(false);
      setLoadingStage('');
    }
  };

  useEffect(() => {
    if (open && clippedPage) {
      setTab('link');
      setUrl(clippedPage.url || '');
      setDraft(null);
      setError(null);
      setBlockedSiteUrl(null);
      runExtraction(clippedPage.url || '', clippedPage.text || '', clippedPage);
      return;
    }
    if (open && initialUrl) {
      setTab('link');
      setUrl(initialUrl);
      setDraft(null);
      setError(null);
      setBlockedSiteUrl(null);
      if (autoExtract) {
        runExtraction(initialUrl, '');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialUrl, autoExtract, clippedPage]);

  // Complete 1-click auto-save for clipped recipes once Firebase auth state is settled
  useEffect(() => {
    if (!pendingAutoSaveDraft || authLoading || saving) return;
    const toSave = pendingAutoSaveDraft;
    setPendingAutoSaveDraft(null);
    setSaving(true);
    setLoadingStage('Saving to your recipe box...');
    saveRecipe(toSave, [])
      .then((saved) => {
        resetAll();
        onSaved(saved.id);
        onClose();
      })
      .catch((err) => {
        setError(
          err instanceof Error ? err.message : 'Could not save recipe. Tap Save to try again.'
        );
      })
      .finally(() => {
        setSaving(false);
        setLoadingStage('');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoSaveDraft, authLoading]);

  if (!open) return null;

  const detectedPlatform = url.trim() ? detectPlatform(url) : null;

  const resetAll = () => {
    setUrl('');
    setPastedText('');
    setDraft(null);
    setError(null);
    setWarnings([]);
    setSelectedFolders([]);
    setManualTitle('');
    setManualDescription('');
    setManualIngredientsText('');
    setManualStepsText('');
  };

  const handleClose = () => {
    if (!loading) {
      resetAll();
      onClose();
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        const match = text.match(/https?:\/\/[^\s]+/);
        if (match) {
          setUrl(match[0]);
        } else {
          setPastedText(text);
          setShowNotesField(true);
        }
      }
    } catch {
      setError('Clipboard access denied—paste directly with Ctrl+V or long-press.');
    }
  };

  const handleExtract = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await runExtraction(url, pastedText);
  };

  const handleSaveDraft = async () => {
    if (!draft || saving) return;
    setError(null);
    setSaving(true);
    try {
      const saved = await saveRecipe(draft, selectedFolders);
      resetAll();
      onSaved(saved.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save recipe. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTitle.trim()) {
      setError('Please enter a recipe title.');
      return;
    }
    if (saving) return;
    setError(null);
    setSaving(true);

    const ingredients: Ingredient[] = manualIngredientsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => parseIngredientLine(line, i));

    const steps: RecipeStep[] = manualStepsText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => ({
        stepNumber: i + 1,
        instruction: line.replace(/^\d+[.)]\s*/, ''),
        timerMinutes: extractTimerMinutes(line),
      }));

    const autoCat =
      manualCategory ||
      autoCategorizeRecipe(
        manualTitle,
        manualDescription,
        ingredients.map((i) => i.name)
      );

    try {
      const saved = await saveRecipe(
        {
          title: manualTitle.trim(),
          description: manualDescription.trim() || 'Homemade recipe added to your Simmerly box.',
          author: 'You',
          imageUrl:
            manualImage.trim() ||
            'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80',
          sourceUrl: '',
          sourcePlatform: 'manual',
          category: autoCat,
          tags: [autoCat],
          prepTimeMinutes: manualPrep,
          cookTimeMinutes: manualCook,
          servings: manualServings,
          difficulty: 'Easy',
          ingredients:
            ingredients.length > 0
              ? ingredients
              : [{ id: 'm-1', name: 'Main ingredient', amount: 1, unit: 'cup', aisle: 'Other' }],
          steps:
            steps.length > 0
              ? steps
              : [{ stepNumber: 1, instruction: 'Prepare and cook to taste.', timerMinutes: null }],
        },
        selectedFolders
      );

      resetAll();
      onSaved(saved.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save recipe. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const toggleFolder = (id: string) => {
    setSelectedFolders((prev) =>
      prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={handleClose}
    >
      <div
        className="animate-fade-up flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-sheet dark:bg-stone-900 sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200/80 px-5 py-4 dark:border-stone-800">
          <h2 className="font-serif text-xl font-semibold text-stone-900 dark:text-stone-100">
            {draft ? 'Review Recipe' : 'Add Recipe'}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-full p-2 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {!draft && (
            <div className="mb-5 flex rounded-2xl bg-stone-100 p-1 dark:bg-stone-800">
              <button
                type="button"
                onClick={() => setTab('link')}
                className={`flex-1 rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
                  tab === 'link'
                    ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-900 dark:text-white'
                    : 'text-stone-500 hover:text-stone-800 dark:text-stone-400'
                }`}
              >
                Link
              </button>
              <button
                type="button"
                onClick={() => setTab('bulk')}
                className={`flex-1 rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
                  tab === 'bulk'
                    ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-900 dark:text-white'
                    : 'text-stone-500 hover:text-stone-800 dark:text-stone-400'
                }`}
              >
                Import File
              </button>
              <button
                type="button"
                onClick={() => setTab('manual')}
                className={`flex-1 rounded-xl py-2 text-xs font-semibold transition sm:text-sm ${
                  tab === 'manual'
                    ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-900 dark:text-white'
                    : 'text-stone-500 hover:text-stone-800 dark:text-stone-400'
                }`}
              >
                Manual
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 space-y-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
              {blockedSiteUrl && getNativeClipBrowser() && (
                <button
                  type="button"
                  onClick={() => getNativeClipBrowser()?.(blockedSiteUrl)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-stone-800 dark:bg-simmerly-accent dark:hover:bg-simmerly-accentHover"
                >
                  <Globe className="h-4 w-4" />
                  <span>Open Page to Save</span>
                </button>
              )}
            </div>
          )}

          {/* STEP 1: Link Import Form */}
          {!draft && tab === 'link' && (
            <form onSubmit={handleExtract} className="space-y-4">
              <div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                    <input
                      type="url"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      placeholder="Paste a recipe or video link..."
                      className="w-full rounded-2xl border border-stone-200 bg-stone-50 py-3 pl-10 pr-4 text-sm text-stone-900 outline-none transition focus:border-simmerly-accent focus:bg-white focus:ring-2 focus:ring-simmerly-accent/15 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-2xl border border-stone-200 bg-white px-3.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                  >
                    <ClipboardPaste className="h-4 w-4" />
                    <span className="hidden sm:inline">Paste</span>
                  </button>
                </div>

                {detectedPlatform && (
                  <div className="mt-2.5">
                    <PlatformBadge platform={detectedPlatform} compact />
                  </div>
                )}
              </div>

              {/* Optional caption/notes toggle */}
              <div className="rounded-2xl border border-stone-200/80 bg-stone-50/60 dark:border-stone-800 dark:bg-stone-800/35">
                <button
                  type="button"
                  onClick={() => setShowNotesField((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-stone-600 dark:text-stone-300"
                >
                  <span>Paste recipe text (optional)</span>
                  {showNotesField ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {showNotesField && (
                  <div className="px-4 pb-4">
                    <textarea
                      rows={4}
                      value={pastedText}
                      onChange={(e) => setPastedText(e.target.value)}
                      placeholder="Paste a caption or ingredients..."
                      className="w-full rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-900 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-simmerly-accent py-3.5 text-sm font-semibold text-white shadow-md shadow-simmerly-accent/20 transition hover:bg-simmerly-accentHover active:scale-[0.99] disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{loadingStage || 'Importing recipe...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Import Recipe</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* STEP 1B: Bulk Import Tab */}
          {!draft && tab === 'bulk' && <BulkImportTab />}

          {/* STEP 1C: Manual Recipe Form */}
          {!draft && tab === 'manual' && (
            <form onSubmit={handleSaveManual} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Recipe Title *
                </label>
                <input
                  type="text"
                  required
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="e.g. Crispy Honey Butter Chicken"
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-stone-500">
                    Category
                  </label>
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value as RecipeCategory)}
                    className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-800"
                  >
                    {ALL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_META[c].emoji} {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-500">
                    Prep (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={manualPrep}
                    onChange={(e) => setManualPrep(Number(e.target.value))}
                    className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-500">
                    Cook (min)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={manualCook}
                    onChange={(e) => setManualCook(Number(e.target.value))}
                    className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-500">
                    Servings
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={manualServings}
                    onChange={(e) => setManualServings(Number(e.target.value) || 1)}
                    className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-800"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-stone-500">
                    Cover Photo URL (optional)
                  </label>
                  <input
                    type="url"
                    value={manualImage}
                    onChange={(e) => setManualImage(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Short Description
                </label>
                <input
                  type="text"
                  value={manualDescription}
                  onChange={(e) => setManualDescription(e.target.value)}
                  placeholder="A quick summary of the dish..."
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-800"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Ingredients (one per line)
                </label>
                <textarea
                  rows={4}
                  value={manualIngredientsText}
                  onChange={(e) => setManualIngredientsText(e.target.value)}
                  placeholder={'2 cups all-purpose flour\n1/2 cup brown sugar\n2 tbsp unsalted butter'}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 p-3 text-sm dark:border-stone-700 dark:bg-stone-800"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Steps (one per line)
                </label>
                <textarea
                  rows={4}
                  value={manualStepsText}
                  onChange={(e) => setManualStepsText(e.target.value)}
                  placeholder={'1. Preheat oven to 375°F.\n2. Bake for 15 minutes until golden.'}
                  className="w-full rounded-xl border border-stone-300 bg-stone-50 p-3 text-sm dark:border-stone-700 dark:bg-stone-800"
                />
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-simmerly-accent py-3.5 text-sm font-semibold text-white shadow-md hover:bg-simmerly-accentHover"
              >
                <Check className="h-4 w-4" />
                <span>Save Recipe</span>
              </button>
            </form>
          )}

          {/* STEP 2: Preview & Tweak Extracted Recipe */}
          {draft && (
            <div className="space-y-5">
              {warnings.length > 0 && (
                <div className="space-y-1 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  {warnings.map((w, i) => (
                    <p key={i}>• {w}</p>
                  ))}
                </div>
              )}

              {/* Cover + Core info */}
              <div className="flex flex-col gap-4 sm:flex-row">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={draft.imageUrl}
                  alt={draft.title}
                  className="h-36 w-full rounded-2xl object-cover sm:w-44"
                />
                <div className="flex-1 space-y-3">
                  <div>
                    <label className="text-[11px] font-semibold uppercase text-stone-400">
                      Title
                    </label>
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      className="mt-0.5 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-serif text-base font-semibold dark:border-stone-700 dark:bg-stone-800"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold uppercase text-stone-400">
                        Category
                      </label>
                      <select
                        value={draft.category}
                        onChange={(e) =>
                          setDraft({ ...draft, category: e.target.value as RecipeCategory })
                        }
                        className="mt-0.5 w-full rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-800"
                      >
                        {ALL_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {CATEGORY_META[c].emoji} {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold uppercase text-stone-400">
                        Servings
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={draft.servings}
                        onChange={(e) =>
                          setDraft({ ...draft, servings: Math.max(1, Number(e.target.value)) })
                        }
                        className="mt-0.5 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-800"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Assign to folders */}
              {folders.length > 0 && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-stone-500">
                    Add to Cookbooks / Folders (optional)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {folders.map((folder) => {
                      const active = selectedFolders.includes(folder.id);
                      return (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => toggleFolder(folder.id)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                            active
                              ? 'border-simmerly-accent bg-simmerly-accent text-white'
                              : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'
                          }`}
                        >
                          <span>{folder.emoji}</span>
                          <span>{folder.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Editable Ingredients */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                    Ingredients ({draft.ingredients.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        ingredients: [
                          ...draft.ingredients,
                          {
                            id: `new-ing-${Date.now()}`,
                            name: '',
                            amount: 1,
                            unit: '',
                            aisle: 'Other',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-simmerly-accent hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
                <div className="space-y-1.5">
                  {draft.ingredients.map((ing, idx) => (
                    <div key={ing.id} className="flex items-center gap-1.5">
                      <input
                        type="number"
                        step="any"
                        placeholder="Qty"
                        value={ing.amount ?? ''}
                        onChange={(e) => {
                          const next = [...draft.ingredients];
                          next[idx] = {
                            ...ing,
                            amount: e.target.value === '' ? null : Number(e.target.value),
                          };
                          setDraft({ ...draft, ingredients: next });
                        }}
                        className="w-16 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                      />
                      <input
                        type="text"
                        placeholder="Unit"
                        value={ing.unit}
                        onChange={(e) => {
                          const next = [...draft.ingredients];
                          next[idx] = { ...ing, unit: e.target.value };
                          setDraft({ ...draft, ingredients: next });
                        }}
                        className="w-20 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                      />
                      <input
                        type="text"
                        placeholder="Ingredient name"
                        value={ing.name}
                        onChange={(e) => {
                          const next = [...draft.ingredients];
                          next[idx] = {
                            ...ing,
                            name: e.target.value,
                            aisle: detectAisle(e.target.value),
                          };
                          setDraft({ ...draft, ingredients: next });
                        }}
                        className="flex-1 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-stone-800"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            ingredients: draft.ingredients.filter((_, i) => i !== idx),
                          })
                        }
                        className="p-1.5 text-stone-400 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Editable Steps */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-500">
                    Instructions ({draft.steps.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        steps: [
                          ...draft.steps,
                          {
                            stepNumber: draft.steps.length + 1,
                            instruction: '',
                            timerMinutes: null,
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-simmerly-accent hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Step
                  </button>
                </div>
                <div className="space-y-2">
                  {draft.steps.map((step, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <span className="mt-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-stone-200 text-[11px] font-bold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                        {idx + 1}
                      </span>
                      <textarea
                        rows={2}
                        value={step.instruction}
                        onChange={(e) => {
                          const next = [...draft.steps];
                          next[idx] = {
                            ...step,
                            instruction: e.target.value,
                            timerMinutes: extractTimerMinutes(e.target.value),
                          };
                          setDraft({ ...draft, steps: next });
                        }}
                        className="flex-1 rounded-xl border border-stone-200 bg-stone-50 p-2 text-xs leading-relaxed dark:border-stone-700 dark:bg-stone-800"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            steps: draft.steps
                              .filter((_, i) => i !== idx)
                              .map((s, i) => ({ ...s, stepNumber: i + 1 })),
                          })
                        }
                        className="mt-1.5 p-1 text-stone-400 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer for Draft Save */}
        {draft && (
          <div className="flex items-center justify-between gap-3 border-t border-stone-200 bg-stone-50 px-5 py-3.5 dark:border-stone-800 dark:bg-stone-950">
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="rounded-xl px-4 py-2.5 text-sm font-semibold text-stone-600 hover:bg-stone-200/70 dark:text-stone-300 dark:hover:bg-stone-800"
            >
              Back
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveDraft}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-simmerly-accent px-6 py-3 text-sm font-semibold text-white shadow-md hover:bg-simmerly-accentHover disabled:opacity-60 sm:flex-initial"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  <span>Save Recipe</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
