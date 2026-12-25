'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileJson,
  Loader2,
  Pause,
  Play,
  SkipForward,
  Sparkles,
  Square,
  Upload,
  XCircle,
} from 'lucide-react';
import { BulkParseSummary, parseBulkInput, ParsedBulkLink } from '@/lib/bulk-parsers';
import { ExtractionResult } from '@/types/recipe';
import { useApp } from '@/context/AppContext';
import { PlatformBadge } from './PlatformBadge';
import { fetchInstagramThumbnailDirect } from '@/lib/client-thumbnail';

type ItemStatus = 'pending' | 'running' | 'saved' | 'skipped' | 'failed';

interface QueueRow extends ParsedBulkLink {
  selected: boolean;
  status: ItemStatus;
  detail?: string;
}

export function BulkImportTab() {
  const { recipes, folders, apiBaseUrl, saveRecipe } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pauseRef = useRef(false);
  const stopRef = useRef(false);

  const [pasteInput, setPasteInput] = useState('');
  const [summary, setSummary] = useState<BulkParseSummary | null>(null);
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [activeCollection, setActiveCollection] = useState<string>('ALL');
  const [skipNonRecipes, setSkipNonRecipes] = useState(true);
  const [useSupadataAudio, setUseSupadataAudio] = useState(false);
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);

  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [finished, setFinished] = useState(false);

  const existingUrls = useMemo(
    () => recipes.map((r) => r.sourceUrl).filter(Boolean),
    [recipes]
  );

  const loadRawText = (raw: string) => {
    setParseError(null);
    setFinished(false);
    const parsed = parseBulkInput(raw, existingUrls);
    if (parsed.items.length === 0) {
      if (parsed.ignoredLikesCount > 0) {
        setParseError(
          `Found ${parsed.ignoredLikesCount} TikTok Likes (which were ignored as requested), but 0 TikTok Favorites in this file.`
        );
      } else {
        setParseError(
          'No TikTok, Instagram, YouTube, or recipe URLs were found. Make sure you upload the JSON file (not the ZIP itself) or paste links one per line.'
        );
      }
      return;
    }

    setSummary(parsed);
    setActiveCollection('ALL');
    // For huge exports (e.g. 2,700+ TikTok Favorites), pre-select the first 50 newest so users can batch comfortably
    const autoSelectCap = parsed.items.length > 150 ? 50 : Infinity;
    let selectedSoFar = 0;
    setRows(
      parsed.items.map((item) => {
        const shouldSelect = !item.alreadySaved && selectedSoFar < autoSelectCap;
        if (shouldSelect) selectedSoFar++;
        return {
          ...item,
          selected: shouldSelect,
          status: item.alreadySaved ? 'skipped' : 'pending',
          detail: item.alreadySaved ? 'Already in Recipe Box' : item.savedAt || undefined,
        };
      })
    );
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.zip')) {
      setParseError(
        'Unzip the archive first, then upload user_data_tiktok.json (TikTok) or saved_collections.json / saved_posts.json (Instagram).'
      );
      return;
    }
    try {
      const text = await file.text();
      loadRawText(text);
    } catch {
      setParseError('Could not read the selected file.');
    }
  };

  const visibleRows = useMemo(() => {
    if (activeCollection === 'ALL') return rows;
    return rows.filter((r) => r.collection === activeCollection);
  }, [rows, activeCollection]);

  const selectedToRunCount = useMemo(
    () => visibleRows.filter((r) => r.selected && r.status === 'pending').length,
    [visibleRows]
  );

  const stats = useMemo(() => {
    let saved = 0;
    let skipped = 0;
    let failed = 0;
    let pending = 0;
    for (const r of visibleRows) {
      if (r.status === 'saved') saved++;
      else if (r.status === 'skipped') skipped++;
      else if (r.status === 'failed') failed++;
      else if (r.selected) pending++;
    }
    return { saved, skipped, failed, pending };
  }, [visibleRows]);

  const toggleAllVisible = (checked: boolean) => {
    const visibleIds = new Set(visibleRows.map((r) => r.id));
    setRows((prev) =>
      prev.map((r) =>
        visibleIds.has(r.id) && r.status === 'pending' ? { ...r, selected: checked } : r
      )
    );
  };

  const selectNextBatch = (count: number) => {
    const pendingVisibleIds = visibleRows
      .filter((r) => r.status === 'pending')
      .slice(0, count)
      .map((r) => r.id);
    const batchSet = new Set(pendingVisibleIds);
    const visibleIds = new Set(visibleRows.map((r) => r.id));
    setRows((prev) =>
      prev.map((r) =>
        visibleIds.has(r.id) && r.status === 'pending'
          ? { ...r, selected: batchSet.has(r.id) }
          : r
      )
    );
  };

  const updateRow = (id: string, patch: Partial<QueueRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleStartQueue = async () => {
    const targets = visibleRows.filter((r) => r.selected && r.status === 'pending');
    if (targets.length === 0) return;

    pauseRef.current = false;
    stopRef.current = false;
    setRunning(true);
    setPaused(false);
    setFinished(false);

    const endpoint = `${apiBaseUrl || ''}/api/extract`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };

    const CONCURRENCY = 2;
    let cursor = 0;
    let rateLimitCooldownUntil = 0;

    const processOne = async (item: QueueRow) => {
      // Respect shared cooldown if another worker just hit Gemini's RPM ceiling
      const waitMs = rateLimitCooldownUntil - Date.now();
      if (waitMs > 0) {
        updateRow(item.id, { detail: `Waiting ${Math.ceil(waitMs / 1000)}s...` });
        await new Promise((r) => setTimeout(r, waitMs));
      }

      updateRow(item.id, { status: 'running', detail: 'Importing...' });

      const requestBody = JSON.stringify({
        url: item.url,
        pastedText: item.caption || '',
        preloadedAuthor: item.author || '',
        skipNonRecipes,
        allowSupadata: useSupadataAudio,
      });

      try {
        let res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: requestBody,
        });

        // Graceful 429 rate-limit backoff (retries up to 2x with shared cooldown so 100% use Gemini AI)
        for (let retry = 0; retry < 2 && res.status === 429; retry++) {
          const backoffMs = retry === 0 ? 15000 : 25000;
          rateLimitCooldownUntil = Math.max(rateLimitCooldownUntil, Date.now() + backoffMs);
          updateRow(item.id, {
            detail: `Pausing ${backoffMs / 1000}s & retrying...`,
          });
          await new Promise((r) => setTimeout(r, backoffMs));
          if (stopRef.current) return;
          res = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: requestBody,
          });
        }

        const data = (await res.json()) as ExtractionResult & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }

        if (data.skippedNonRecipe) {
          updateRow(item.id, {
            status: 'skipped',
            detail: data.skipReason || 'Not a food recipe',
          });
          await new Promise((r) => setTimeout(r, 120));
          return;
        } else if (
          data.extractionMethod === 'heuristic' &&
          data.warnings?.some((w) => /gated|restricted|login|limited/i.test(w))
        ) {
          updateRow(item.id, {
            status: 'failed',
            detail: 'Could not read link',
          });
        } else {
          if (
            data.recipe.sourcePlatform === 'instagram' &&
            (!data.recipe.imageUrl || data.recipe.imageUrl.includes('images.unsplash.com'))
          ) {
            const directThumb = await fetchInstagramThumbnailDirect(
              item.url,
              `${apiBaseUrl || ''}/api/thumbnail`
            ).catch(() => '');
            if (directThumb) data.recipe.imageUrl = directThumb;
          }
          const folderList = targetFolderId ? [targetFolderId] : [];
          await saveRecipe(data.recipe, folderList);
          updateRow(item.id, {
            status: 'saved',
            detail: `${data.recipe.title} (${data.recipe.category})`,
          });
        }
      } catch (err) {
        updateRow(item.id, {
          status: 'failed',
          detail: err instanceof Error ? err.message : 'Extraction failed',
        });
      }

      // Pace each of the 2 workers so combined Gemini throughput stays ~12–14 RPM (under free 15 RPM cap)
      if (!stopRef.current) {
        await new Promise((r) => setTimeout(r, 4200));
      }
    };

    const worker = async () => {
      while (!stopRef.current) {
        while (pauseRef.current && !stopRef.current) {
          await new Promise((r) => setTimeout(r, 300));
        }
        if (stopRef.current) break;
        const idx = cursor++;
        if (idx >= targets.length) break;
        await processOne(targets[idx]);
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, targets.length) }, () => worker())
    );

    setRunning(false);
    setPaused(false);
    setFinished(true);
  };

  const forceImportRow = async (row: QueueRow) => {
    if (running) return;
    updateRow(row.id, { status: 'running', detail: 'Force importing...' });
    try {
      const endpoint = `${apiBaseUrl || ''}/api/extract`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: row.url,
          pastedText: row.caption || '',
          preloadedAuthor: row.author || '',
          skipNonRecipes: false,
        }),
      });
      const data = (await res.json()) as ExtractionResult & { error?: string };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (
        data.recipe.sourcePlatform === 'instagram' &&
        (!data.recipe.imageUrl || data.recipe.imageUrl.includes('images.unsplash.com'))
      ) {
        const directThumb = await fetchInstagramThumbnailDirect(
          row.url,
          `${apiBaseUrl || ''}/api/thumbnail`
        ).catch(() => '');
        if (directThumb) data.recipe.imageUrl = directThumb;
      }
      const folderList = targetFolderId ? [targetFolderId] : [];
      await saveRecipe(data.recipe, folderList);
      updateRow(row.id, {
        status: 'saved',
        detail: `${data.recipe.title} (${data.recipe.category})`,
      });
    } catch (err) {
      updateRow(row.id, {
        status: 'failed',
        detail: err instanceof Error ? err.message : 'Extraction failed',
      });
    }
  };

  const resetBulk = () => {
    if (running) return;
    setSummary(null);
    setRows([]);
    setPasteInput('');
    setParseError(null);
    setFinished(false);
  };

  // STEP 1: Upload or Paste Links
  if (!summary) {
    return (
      <div className="space-y-4">
        {parseError && (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {parseError}
          </div>
        )}

        {/* Upload File Box */}
        <div className="rounded-3xl border border-dashed border-stone-300 bg-stone-50/60 p-6 text-center dark:border-stone-700 dark:bg-stone-800/35">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-simmerly-accent/15 text-simmerly-accent">
            <FileJson className="h-5 w-5" />
          </div>
          <h3 className="mt-3 font-serif text-base font-semibold text-stone-900 dark:text-stone-100">
            Import from File
          </h3>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            Upload an export file or a text list of recipe links.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.txt,.csv,application/json,text/plain"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 inline-flex items-center gap-2 rounded-full bg-stone-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-stone-800 dark:bg-simmerly-accent dark:hover:bg-simmerly-accentHover"
          >
            <Upload className="h-4 w-4" />
            <span>Choose File</span>
          </button>
        </div>

        {/* Or Paste Multiple URLs */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-stone-500">
            Or paste links (one per line)
          </label>
          <textarea
            rows={4}
            value={pasteInput}
            onChange={(e) => setPasteInput(e.target.value)}
            placeholder="https://..."
            className="w-full rounded-2xl border border-stone-200 bg-stone-50 p-3 text-xs text-stone-900 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
          />
          <button
            type="button"
            disabled={!pasteInput.trim()}
            onClick={() => loadRawText(pasteInput)}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-simmerly-accent py-3 text-xs font-semibold text-white hover:bg-simmerly-accentHover disabled:opacity-45"
          >
            <Sparkles className="h-4 w-4" />
            <span>Scan Links</span>
          </button>
        </div>
      </div>
    );
  }

  // STEP 2: Review Collections, Options & Run Queue
  const totalProcessed = stats.saved + stats.skipped + stats.failed;
  const totalInScope = totalProcessed + stats.pending;
  const progressPct = totalInScope > 0 ? Math.round((totalProcessed / totalInScope) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Summary Callout */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
        <div>
          <p className="font-semibold">
            {summary.items.length} link{summary.items.length === 1 ? '' : 's'} ready
          </p>
        </div>
        {!running && (
          <button
            type="button"
            onClick={resetBulk}
            className="rounded-full bg-white/80 px-3 py-1 text-[11px] font-semibold text-stone-700 hover:bg-white dark:bg-stone-900 dark:text-stone-200"
          >
            Change File
          </button>
        )}
      </div>

      {/* Collection Filter Pills (especially awesome for Instagram saved_collections.json!) */}
      {summary.collections.length > 1 && (
        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Filter by Collection
          </p>
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              disabled={running}
              onClick={() => setActiveCollection('ALL')}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition ${
                activeCollection === 'ALL'
                  ? 'bg-stone-900 text-white dark:bg-white dark:text-stone-900'
                  : 'border border-stone-200 bg-white text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'
              }`}
            >
              All ({rows.length})
            </button>
            {summary.collections.map((col) => {
              const count = rows.filter((r) => r.collection === col).length;
              return (
                <button
                  key={col}
                  type="button"
                  disabled={running}
                  onClick={() => setActiveCollection(col)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition ${
                    activeCollection === col
                      ? 'bg-simmerly-accent text-white'
                      : 'border border-stone-200 bg-white text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'
                  }`}
                >
                  {col} ({count})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Smart Bulk Options */}
      <div className="space-y-2.5 rounded-2xl border border-stone-200 bg-stone-50/70 p-3 text-xs dark:border-stone-800 dark:bg-stone-800/40">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex cursor-pointer items-center gap-2 font-medium text-stone-700 dark:text-stone-200">
            <input
              type="checkbox"
              disabled={running}
              checked={skipNonRecipes}
              onChange={(e) => setSkipNonRecipes(e.target.checked)}
              className="h-4 w-4 rounded accent-simmerly-accent"
            />
            <span>Skip non-recipes</span>
          </label>

          {folders.length > 0 && (
            <select
              disabled={running}
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              aria-label="Target cookbook folder"
              className="rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-stone-700 dark:bg-stone-900"
            >
              <option value="">No cookbook</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.emoji} {f.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <label className="flex cursor-pointer items-center gap-2 font-medium text-stone-700 dark:text-stone-200">
          <input
            type="checkbox"
            disabled={running}
            checked={useSupadataAudio}
            onChange={(e) => setUseSupadataAudio(e.target.checked)}
            className="h-4 w-4 rounded accent-simmerly-accent"
          />
          <span>Transcribe spoken video audio</span>
        </label>
      </div>

      {/* Live Progress Bar & Controls */}
      {(running || finished) && (
        <div className="space-y-2 rounded-2xl border border-stone-200 bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>
              {running
                ? paused
                  ? 'Paused'
                  : 'Importing recipes...'
                : 'Bulk import finished!'}
            </span>
            <span className="text-stone-500">
              Saved {stats.saved} · Skipped {stats.skipped} · Failed {stats.failed}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
            <div
              className="h-full bg-simmerly-accent transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!running && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => selectNextBatch(25)}
              className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:border-simmerly-accent hover:text-simmerly-accent dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
            >
              Next 25
            </button>
            <button
              type="button"
              onClick={() => selectNextBatch(50)}
              className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:border-simmerly-accent hover:text-simmerly-accent dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
            >
              Next 50
            </button>
            <button
              type="button"
              onClick={() => selectNextBatch(100)}
              className="rounded-lg border border-stone-200 bg-white px-2 py-1 text-[11px] font-semibold text-stone-700 hover:border-simmerly-accent hover:text-simmerly-accent dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
            >
              Next 100
            </button>
            <span className="text-stone-300">|</span>
            <button
              type="button"
              onClick={() => toggleAllVisible(true)}
              className="font-semibold text-simmerly-accent hover:underline"
            >
              All
            </button>
            <button
              type="button"
              onClick={() => toggleAllVisible(false)}
              className="font-semibold text-stone-500 hover:underline"
            >
              None
            </button>
          </div>
        )}

        <div className="ml-auto flex items-center gap-2">
          {!running ? (
            <button
              type="button"
              disabled={selectedToRunCount === 0}
              onClick={handleStartQueue}
              className="inline-flex items-center gap-2 rounded-2xl bg-simmerly-accent px-5 py-2.5 text-xs font-bold text-white shadow-md hover:bg-simmerly-accentHover disabled:opacity-45"
            >
              <Sparkles className="h-4 w-4" />
              <span>
                Import {selectedToRunCount} Selected Link{selectedToRunCount === 1 ? '' : 's'}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  pauseRef.current = !pauseRef.current;
                  setPaused(pauseRef.current);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                <span>{paused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopRef.current = true;
                  pauseRef.current = false;
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Scrollable Queue List */}
      <div className="max-h-64 divide-y divide-stone-100 overflow-y-auto rounded-2xl border border-stone-200 bg-white dark:divide-stone-800 dark:border-stone-800 dark:bg-stone-900">
        {visibleRows.map((row) => (
          <div key={row.id} className="flex items-center gap-2.5 px-3 py-2.5 text-xs">
            <input
              type="checkbox"
              disabled={running || row.status !== 'pending'}
              checked={row.selected}
              onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
              className="h-4 w-4 shrink-0 rounded accent-simmerly-accent"
            />
            <PlatformBadge platform={row.platform} compact className="shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-stone-800 dark:text-stone-200">
                {row.detail && row.status === 'saved' ? row.detail : row.label || row.url}
              </p>
              {row.detail && row.status !== 'saved' && (
                <p className="truncate text-[11px] text-stone-400">{row.detail}</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {(row.status === 'skipped' || row.status === 'failed') &&
                !row.alreadySaved &&
                !running && (
                  <button
                    type="button"
                    onClick={() => forceImportRow(row)}
                    className="rounded-lg border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10px] font-bold text-simmerly-accent hover:border-simmerly-accent dark:border-stone-700 dark:bg-stone-800"
                  >
                    Import anyway
                  </button>
                )}
              {row.status === 'running' && (
                <Loader2 className="h-4 w-4 animate-spin text-simmerly-accent" />
              )}
              {row.status === 'saved' && (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              )}
              {row.status === 'skipped' && (
                <SkipForward className="h-4 w-4 text-stone-400" />
              )}
              {row.status === 'failed' && <XCircle className="h-4 w-4 text-red-500" />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
