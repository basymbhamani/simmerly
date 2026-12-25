'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Timer,
  X,
} from 'lucide-react';
import { Recipe } from '@/types/recipe';
import {
  convertIngredientMeasurement,
  convertStepTemperatures,
  UnitSystem,
} from '@/lib/units';

interface CookingModeProps {
  recipe: Recipe;
  scale: number;
  unitSystem: UnitSystem;
  onChangeUnitSystem: (system: UnitSystem) => void;
  onClose: () => void;
  onFinishedCooking: () => void;
}

interface PersistedTimer {
  endTimeMs: number | null;
  pausedRemaining: number | null;
}

function getNativeTimerBridge() {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SimmerlyNative?: {
      scheduleTimer?: (durationMs: number, label: string) => void;
      cancelTimer?: () => void;
    };
  };
  return win.SimmerlyNative || null;
}

function playTimerChime() {
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([250, 120, 250, 120, 400]);
    }
  } catch {
    // Ignore
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + i * 0.16 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.16 + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.16);
      osc.stop(ctx.currentTime + i * 0.16 + 0.55);
    });
  } catch {
    // Ignore audio context blocks
  }
}

export function CookingMode({
  recipe,
  scale,
  unitSystem,
  onChangeUnitSystem,
  onClose,
  onFinishedCooking,
}: CookingModeProps) {
  const storageKey = `simmerly_timer_${recipe.id}`;

  const [stepIndex, setStepIndex] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);
  const [checkedIngs, setCheckedIngs] = useState<Record<string, boolean>>({});

  // Wall-clock timer state so countdown never pauses when leaving the app or locking the screen
  const [endTimeMs, setEndTimeMs] = useState<number | null>(null);
  const [pausedRemaining, setPausedRemaining] = useState<number | null>(null);
  const [displaySeconds, setDisplaySeconds] = useState<number | null>(null);
  const [timerDone, setTimerDone] = useState(false);

  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const chimeFiredRef = useRef(false);

  const currentStep = recipe.steps[stepIndex];
  const totalSteps = recipe.steps.length;
  const progressPct = totalSteps > 0 ? ((stepIndex + 1) / totalSteps) * 100 : 100;
  const timerRunning = endTimeMs !== null;

  // Restore any active/paused timer for this recipe on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as PersistedTimer;
      if (saved.endTimeMs) {
        const rem = Math.max(0, Math.ceil((saved.endTimeMs - Date.now()) / 1000));
        if (rem > 0) {
          setEndTimeMs(saved.endTimeMs);
          setDisplaySeconds(rem);
          setTimerDone(false);
        } else {
          setEndTimeMs(null);
          setDisplaySeconds(0);
          setTimerDone(true);
          localStorage.removeItem(storageKey);
        }
      } else if (typeof saved.pausedRemaining === 'number' && saved.pausedRemaining > 0) {
        setPausedRemaining(saved.pausedRemaining);
        setDisplaySeconds(saved.pausedRemaining);
      }
    } catch {
      // Ignore storage errors
    }
  }, [storageKey]);

  // Persist timer changes
  useEffect(() => {
    try {
      if (endTimeMs !== null || pausedRemaining !== null) {
        localStorage.setItem(storageKey, JSON.stringify({ endTimeMs, pausedRemaining }));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // Ignore
    }
  }, [storageKey, endTimeMs, pausedRemaining]);

  // Keep screen awake on kitchen counter (and re-acquire when returning to app)
  useEffect(() => {
    let active = true;
    const requestWakeLock = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock) {
          const sentinel = await nav.wakeLock.request('screen');
          if (active) wakeLockRef.current = sentinel;
        }
      } catch {
        // Ignore unsupported browsers
      }
    };
    requestWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      wakeLockRef.current?.release().catch(() => {});
    };
  }, []);

  // Wall-clock sync: recompute remaining time from Date.now() on tick + whenever app returns to foreground
  const syncTimer = useCallback(() => {
    if (endTimeMs === null) return;
    const rem = Math.max(0, Math.ceil((endTimeMs - Date.now()) / 1000));
    setDisplaySeconds(rem);
    if (rem <= 0) {
      setEndTimeMs(null);
      setPausedRemaining(null);
      setTimerDone(true);
      if (!chimeFiredRef.current) {
        chimeFiredRef.current = true;
        playTimerChime();
        if (
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          document.visibilityState !== 'visible'
        ) {
          try {
            new Notification('Timer Done', { body: recipe.title });
          } catch {
            // Ignore
          }
        }
      }
    }
  }, [endTimeMs, recipe.title]);

  useEffect(() => {
    if (endTimeMs === null) return;
    syncTimer();
    const id = setInterval(syncTimer, 250);
    const onWake = () => syncTimer();
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('pageshow', onWake);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('pageshow', onWake);
    };
  }, [endTimeMs, syncTimer]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setStepIndex((i) => Math.min(totalSteps - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [totalSteps, onClose]);

  const scheduleBackgroundAlert = (seconds: number) => {
    const native = getNativeTimerBridge();
    if (native?.scheduleTimer) {
      try {
        native.scheduleTimer(seconds * 1000, recipe.title);
      } catch {
        // Ignore
      }
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  };

  const cancelBackgroundAlert = () => {
    const native = getNativeTimerBridge();
    if (native?.cancelTimer) {
      try {
        native.cancelTimer();
      } catch {
        // Ignore
      }
    }
  };

  const startStepTimer = (minutes: number) => {
    const secs = Math.max(1, Math.round(minutes * 60));
    chimeFiredRef.current = false;
    setTimerDone(false);
    setPausedRemaining(null);
    setDisplaySeconds(secs);
    setEndTimeMs(Date.now() + secs * 1000);
    scheduleBackgroundAlert(secs);
  };

  const togglePauseTimer = () => {
    if (endTimeMs !== null) {
      const rem = Math.max(1, Math.ceil((endTimeMs - Date.now()) / 1000));
      setEndTimeMs(null);
      setPausedRemaining(rem);
      setDisplaySeconds(rem);
      cancelBackgroundAlert();
    } else if (pausedRemaining !== null && pausedRemaining > 0) {
      chimeFiredRef.current = false;
      setTimerDone(false);
      setEndTimeMs(Date.now() + pausedRemaining * 1000);
      scheduleBackgroundAlert(pausedRemaining);
      setPausedRemaining(null);
    }
  };

  const adjustTimer = (deltaSec: number) => {
    if (endTimeMs !== null) {
      const nextRem = Math.max(10, Math.ceil((endTimeMs - Date.now()) / 1000) + deltaSec);
      chimeFiredRef.current = false;
      setTimerDone(false);
      setDisplaySeconds(nextRem);
      setEndTimeMs(Date.now() + nextRem * 1000);
      scheduleBackgroundAlert(nextRem);
    } else if (pausedRemaining !== null) {
      const nextRem = Math.max(10, pausedRemaining + deltaSec);
      setPausedRemaining(nextRem);
      setDisplaySeconds(nextRem);
    }
  };

  const clearTimer = () => {
    setEndTimeMs(null);
    setPausedRemaining(null);
    setDisplaySeconds(null);
    setTimerDone(false);
    chimeFiredRef.current = false;
    cancelBackgroundAlert();
  };

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#141210] text-stone-100">
      {/* Top Bar */}
      <header className="flex items-center justify-between border-b border-stone-800/80 px-5 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-simmerly-accent text-white">
            <ChefHat className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-serif text-base font-semibold sm:text-lg">
              {recipe.title}
            </h2>
            <p className="text-xs text-stone-400">
              Step {stepIndex + 1} of {totalSteps}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center rounded-full bg-stone-800/90 p-0.5 sm:flex">
            {(
              [
                { id: 'original', label: 'Orig' },
                { id: 'us', label: 'US' },
                { id: 'metric', label: 'Metric' },
                { id: 'grams', label: 'Grams' },
              ] as { id: UnitSystem; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeUnitSystem(opt.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  unitSystem === opt.id
                    ? 'bg-simmerly-accent text-white'
                    : 'text-stone-400 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowIngredients((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
              showIngredients
                ? 'bg-simmerly-accent text-white'
                : 'bg-stone-800 text-stone-200 hover:bg-stone-700'
            }`}
          >
            <ListChecks className="h-4 w-4" />
            <span>Ingredients</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-stone-800 p-2 text-stone-300 hover:bg-stone-700"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Progress Bar */}
      <div className="h-1 w-full bg-stone-800">
        <div
          className="h-full bg-simmerly-accent transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Step Area */}
      <div className="relative flex flex-1 overflow-hidden">
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-10 sm:px-14">
          <div className="w-full max-w-2xl">
            <span className="inline-flex items-center rounded-full bg-simmerly-accent/15 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-orange-300">
              Step {stepIndex + 1}
            </span>

            <p className="mt-6 font-serif text-2xl leading-[1.55] text-white sm:text-4xl sm:leading-[1.4]">
              {currentStep ? convertStepTemperatures(currentStep.instruction, unitSystem) : ''}
            </p>

            {/* Step Timer Button */}
            {currentStep?.timerMinutes ? (
              <div className="mt-8">
                <button
                  type="button"
                  onClick={() => startStepTimer(currentStep.timerMinutes!)}
                  className="inline-flex items-center gap-2.5 rounded-2xl border border-orange-500/35 bg-orange-500/15 px-5 py-3 text-sm font-semibold text-orange-200 transition hover:bg-orange-500/25"
                >
                  <Timer className="h-4 w-4 text-orange-400" />
                  <span>Start {currentStep.timerMinutes} min timer</span>
                </button>
              </div>
            ) : null}

            {/* Active Wall-Clock Timer Widget */}
            {displaySeconds !== null && (
              <div
                className={`mt-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border p-5 ${
                  timerDone
                    ? 'animate-pulse border-emerald-400 bg-emerald-950/60'
                    : 'border-stone-800 bg-stone-900/90'
                }`}
              >
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    {timerDone ? 'Timer Done' : timerRunning ? 'Timer' : 'Paused'}
                  </p>
                  <p className="mt-0.5 font-mono text-4xl font-bold tracking-tight text-white">
                    {formatTimer(displaySeconds)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!timerDone && (
                    <>
                      <button
                        type="button"
                        onClick={() => adjustTimer(-60)}
                        className="flex h-10 items-center gap-0.5 rounded-full bg-stone-800 px-3 text-xs font-semibold text-stone-300 hover:bg-stone-700"
                        aria-label="Subtract 1 minute"
                      >
                        <Minus className="h-3.5 w-3.5" />
                        <span>1m</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustTimer(60)}
                        className="flex h-10 items-center gap-0.5 rounded-full bg-stone-800 px-3 text-xs font-semibold text-stone-300 hover:bg-stone-700"
                        aria-label="Add 1 minute"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>1m</span>
                      </button>
                      <button
                        type="button"
                        onClick={togglePauseTimer}
                        className="flex h-11 w-11 items-center justify-center rounded-full bg-simmerly-accent text-white hover:bg-simmerly-accentHover"
                        aria-label={timerRunning ? 'Pause timer' : 'Resume timer'}
                      >
                        {timerRunning ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={clearTimer}
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-stone-800 text-stone-300 hover:bg-stone-700"
                    aria-label="Clear timer"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Ingredients Slide-over */}
        {showIngredients && (
          <aside className="absolute inset-y-0 right-0 z-10 w-full max-w-sm overflow-y-auto border-l border-stone-800 bg-stone-950 p-5 shadow-2xl sm:static">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-400">
                Ingredients · {scale}×
              </h3>
              <div className="flex items-center gap-1 rounded-full bg-stone-800 p-0.5 sm:hidden">
                {(['original', 'us', 'metric', 'grams'] as UnitSystem[]).map((sys) => (
                  <button
                    key={sys}
                    type="button"
                    onClick={() => onChangeUnitSystem(sys)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      unitSystem === sys ? 'bg-simmerly-accent text-white' : 'text-stone-400'
                    }`}
                  >
                    {sys === 'original' ? 'Orig' : sys === 'grams' ? 'g' : sys}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setShowIngredients(false)}
                className="text-xs text-stone-400 hover:text-white sm:hidden"
              >
                Done
              </button>
            </div>
            <ul className="space-y-2.5">
              {recipe.ingredients.map((ing) => {
                const checked = Boolean(checkedIngs[ing.id]);
                const measured = convertIngredientMeasurement(
                  ing.amount,
                  ing.unit,
                  ing.name,
                  scale,
                  unitSystem
                );
                return (
                  <li key={ing.id}>
                    <button
                      type="button"
                      onClick={() =>
                        setCheckedIngs((prev) => ({ ...prev, [ing.id]: !prev[ing.id] }))
                      }
                      className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left transition ${
                        checked ? 'bg-stone-900/50 opacity-45' : 'bg-stone-900 hover:bg-stone-800'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          checked
                            ? 'border-simmerly-accent bg-simmerly-accent text-white'
                            : 'border-stone-600'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span className={`text-sm leading-snug ${checked ? 'line-through' : ''}`}>
                        {measured.amountText || measured.unit ? (
                          <strong className="font-semibold text-orange-300">
                            {measured.amountText} {measured.unit}{' '}
                          </strong>
                        ) : null}
                        {ing.name}
                        {ing.notes ? (
                          <span className="text-stone-400">, {ing.notes}</span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}
      </div>

      {/* Bottom Controls */}
      <footer className="flex items-center justify-between gap-4 border-t border-stone-800/80 bg-stone-950 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={stepIndex === 0}
          onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          className="inline-flex items-center gap-2 rounded-2xl bg-stone-800 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:opacity-35"
        >
          <ChevronLeft className="h-5 w-5" />
          <span>Back</span>
        </button>

        <div className="hidden items-center gap-1.5 sm:flex">
          {recipe.steps.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-label={`Step ${idx + 1}`}
              className={`h-2 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-7 bg-simmerly-accent'
                  : idx < stepIndex
                  ? 'w-2 bg-orange-400/50'
                  : 'w-2 bg-stone-700'
              }`}
            />
          ))}
        </div>

        {stepIndex < totalSteps - 1 ? (
          <button
            type="button"
            onClick={() => setStepIndex((i) => Math.min(totalSteps - 1, i + 1))}
            className="inline-flex items-center gap-2 rounded-2xl bg-simmerly-accent px-6 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:bg-simmerly-accentHover"
          >
            <span>Next</span>
            <ChevronRight className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              clearTimer();
              onFinishedCooking();
              onClose();
            }}
            className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg transition hover:bg-emerald-500"
          >
            <Check className="h-5 w-5" />
            <span>Done</span>
          </button>
        )}
      </footer>
    </div>
  );
}
