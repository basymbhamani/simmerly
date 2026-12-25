'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChefHat,
  Circle,
  Clock,
  ExternalLink,
  Flame,
  FolderPlus,
  ImagePlus,
  Minus,
  NotebookPen,
  Pencil,
  Plus,
  ShoppingBasket,
  Star,
  Timer,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ALL_CATEGORIES, CATEGORY_META, MadePhoto, Recipe, RecipeCategory } from '@/types/recipe';
import {
  convertIngredientMeasurement,
  convertStepTemperatures,
  UnitSystem,
} from '@/lib/units';
import { compressPhotoToDataUrl } from '@/lib/image-utils';
import {
  fetchInstagramThumbnailDirect,
  fetchWebsiteViaJinaDirect,
} from '@/lib/client-thumbnail';
import { useApp } from '@/context/AppContext';
import { PlatformBadge } from './PlatformBadge';
import { CookingMode } from './CookingMode';
import { EditRecipeModal } from './EditRecipeModal';

interface RecipeDetailModalProps {
  recipe: Recipe | null;
  onClose: () => void;
}

export function RecipeDetailModal({ recipe, onClose }: RecipeDetailModalProps) {
  const {
    apiBaseUrl,
    folders,
    unitSystem,
    setUnitSystem,
    toggleFavorite,
    toggleMade,
    addMadePhoto,
    removeMadePhoto,
    deleteRecipe,
    updateRecipe,
    toggleRecipeInFolder,
    addIngredientsToGrocery,
    incrementCookCount,
  } = useApp();

  const [scale, setScale] = useState(1);
  const [nutritionMode, setNutritionMode] = useState<'serving' | 'total'>('serving');
  const [metricUnitOverrides, setMetricUnitOverrides] = useState<Record<string, 'g' | 'ml'>>({});
  const [checkedIngs, setCheckedIngs] = useState<Record<string, boolean>>({});
  const [cookingModeOpen, setCookingModeOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [addedGroceryToast, setAddedGroceryToast] = useState<string | null>(null);
  const [groceryAddedCount, setGroceryAddedCount] = useState<number | null>(null);
  const [showFolderPicker, setShowFolderPicker] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Personal per-recipe notes state
  const [personalNotes, setPersonalNotes] = useState(recipe?.notes || '');
  const [savingNotes, setSavingNotes] = useState(false);

  // Made dish photo tagging state
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<MadePhoto | null>(null);
  const autoHealedPhotoIdsRef = useRef<Set<string>>(new Set());

  // Reset all per-recipe UI state whenever the user opens a different recipe
  useEffect(() => {
    setScale(1);
    setMetricUnitOverrides({});
    setCheckedIngs({});
    setShowFolderPicker(false);
    setConfirmDelete(false);
    setEditOpen(false);
    setPhotoCaption('');
    setPhotoError(null);
    setLightboxPhoto(null);
    setPersonalNotes(recipe?.notes || '');
  }, [recipe?.id, recipe?.notes]);

  // Automatically replace default placeholder photos with the real cover photo in the background
  useEffect(() => {
    if (!recipe || !recipe.sourceUrl || !recipe.sourceUrl.startsWith('http')) return;
    if (!recipe.imageUrl || !recipe.imageUrl.includes('images.unsplash.com')) return;
    if (autoHealedPhotoIdsRef.current.has(recipe.id)) return;
    autoHealedPhotoIdsRef.current.add(recipe.id);

    let cancelled = false;
    (async () => {
      try {
        const thumbEndpoint = `${apiBaseUrl || ''}/api/thumbnail`;
        let found = '';
        if (recipe.sourcePlatform === 'instagram') {
          found = await fetchInstagramThumbnailDirect(recipe.sourceUrl, thumbEndpoint).catch(() => '');
        } else {
          const res = await fetch(thumbEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: recipe.sourceUrl }),
          }).catch(() => null);
          const data = res && res.ok ? await res.json().catch(() => null) : null;
          if (data?.imageUrl) {
            found = data.imageUrl;
          } else if (recipe.sourcePlatform === 'website') {
            const directWeb = await fetchWebsiteViaJinaDirect(recipe.sourceUrl).catch(() => null);
            if (directWeb?.imageUrl) found = directWeb.imageUrl;
          }
        }
        if (!cancelled && found && !found.includes('images.unsplash.com')) {
          await updateRecipe({ ...recipe, imageUrl: found });
        }
      } catch {
        // Silent background heal
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipe?.id]);

  if (!recipe) return null;

  const scrollFieldIntoView = (el: HTMLElement) => {
    setTimeout(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 280);
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      await updateRecipe({ ...recipe, notes: personalNotes.trim() });
      setAddedGroceryToast('Note saved to this recipe!');
      setTimeout(() => setAddedGroceryToast(null), 2400);
    } finally {
      setSavingNotes(false);
    }
  };

  const totalMins = (recipe.prepTimeMinutes || 0) + (recipe.cookTimeMinutes || 0);
  const catMeta = CATEGORY_META[recipe.category] || CATEGORY_META.Foods;
  const scaledServings = Math.max(1, Math.round(recipe.servings * scale * 10) / 10);

  const handleAddToGrocery = async () => {
    const unchecked = recipe.ingredients.filter((ing) => !checkedIngs[ing.id]);
    const listToAdd = unchecked.length > 0 ? unchecked : recipe.ingredients;
    const count = await addIngredientsToGrocery(
      listToAdd,
      scale,
      recipe.id,
      recipe.title,
      unitSystem
    );
    setGroceryAddedCount(count);
    setAddedGroceryToast(`Added ${count} item${count === 1 ? '' : 's'} to Smart Grocery List`);
    setTimeout(() => {
      setAddedGroceryToast(null);
      setGroceryAddedCount(null);
    }, 3000);
  };

  const handleCategoryChange = async (nextCategory: RecipeCategory) => {
    await updateRecipe({ ...recipe, category: nextCategory });
  };

  const handleSetRating = async (star: number) => {
    const nextRating = recipe.rating === star ? null : star;
    await updateRecipe({
      ...recipe,
      rating: nextRating,
      isMade: nextRating ? true : recipe.isMade,
      madeAt: nextRating ? recipe.madeAt || Date.now() : recipe.madeAt,
    });
    setAddedGroceryToast(nextRating ? `Rated ${nextRating}/5 ★` : 'Rating cleared');
    setTimeout(() => setAddedGroceryToast(null), 2000);
  };

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressPhotoToDataUrl(file);
      await addMadePhoto(recipe.id, dataUrl, photoCaption);
      setPhotoCaption('');
      setAddedGroceryToast('Photo tagged to this recipe & marked as Made!');
      setTimeout(() => setAddedGroceryToast(null), 2600);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not process photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleUsePhotoAsCover = async (photo: MadePhoto) => {
    await updateRecipe({ ...recipe, imageUrl: photo.dataUrl });
    setAddedGroceryToast('Updated recipe cover photo!');
    setTimeout(() => setAddedGroceryToast(null), 2400);
  };

  const isMade = Boolean(recipe.isMade);
  const madePhotos = recipe.madePhotos || [];

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          className="animate-fade-up flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-sheet dark:bg-stone-900 sm:rounded-3xl"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto">
            {/* Hero Image */}
            <div className="relative h-64 w-full bg-stone-200 dark:bg-stone-800 sm:h-80">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={recipe.imageUrl}
                alt={recipe.title}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/30" />

              {/* Top Controls */}
              <div className="absolute left-4 right-4 top-4 flex items-center justify-between">
                <PlatformBadge platform={recipe.sourcePlatform} />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleMade(recipe.id)}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold backdrop-blur-md transition ${
                      isMade
                        ? 'bg-emerald-500 text-white shadow'
                        : 'bg-black/45 text-white hover:bg-black/65'
                    }`}
                  >
                    {isMade ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Made</span>
                      </>
                    ) : (
                      <>
                        <Circle className="h-4 w-4" />
                        <span>Mark Made</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(recipe.id)}
                    className={`flex h-10 w-10 items-center justify-center rounded-full backdrop-blur-md transition ${
                      recipe.isFavorite
                        ? 'bg-amber-400 text-stone-950 shadow'
                        : 'bg-black/45 text-white hover:bg-black/65'
                    }`}
                    aria-label={recipe.isFavorite ? 'Unstar favorite' : 'Star favorite'}
                    title={recipe.isFavorite ? 'Starred favorite' : 'Star as favorite'}
                  >
                    <Star className={`h-4 w-4 ${recipe.isFavorite ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-black/65"
                    aria-label="Close"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {/* Hero Title Overlay */}
              <div className="absolute bottom-4 left-5 right-5 text-white">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <select
                    value={recipe.category}
                    onChange={(e) => handleCategoryChange(e.target.value as RecipeCategory)}
                    aria-label="Recipe category"
                    className="cursor-pointer rounded-full bg-white/90 px-3 py-0.5 text-xs font-semibold text-stone-900 backdrop-blur-md outline-none"
                  >
                    {ALL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_META[c].emoji} {c}
                      </option>
                    ))}
                  </select>
                  {recipe.tags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-medium backdrop-blur-md"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
                <h2 className="font-serif text-2xl font-bold leading-tight sm:text-3xl">
                  {recipe.title}
                </h2>
                <p className="mt-1 text-xs text-stone-200">
                  By {recipe.author}
                  {recipe.cookCount > 0 ? ` · Cooked ${recipe.cookCount}×` : ''}
                </p>
              </div>
            </div>

            <div className="space-y-6 p-5 sm:p-7">
              {/* Quick Stats & Actions Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-stone-800/50">
                <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-stone-700 dark:text-stone-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-simmerly-accent" />
                    {totalMins} min total
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-simmerly-accent" />
                    {scaledServings} servings
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 ${catMeta.badgeClass}`}>
                      {recipe.difficulty}
                    </span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  {recipe.sourceUrl && (
                    <a
                      href={recipe.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Original
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowFolderPicker((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    Folders
                  </button>
                </div>
              </div>

              {/* 5-Star Dish Rating Bar */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white px-4 py-2.5 dark:border-stone-800 dark:bg-stone-900/70">
                <span className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                  Your Rating
                </span>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1" role="radiogroup" aria-label="Dish rating">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = (recipe.rating || 0) >= star;
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => handleSetRating(star)}
                          aria-label={`Rate ${star} out of 5 stars`}
                          className={`rounded-full p-1 transition active:scale-90 ${
                            active
                              ? 'text-amber-400'
                              : 'text-stone-300 hover:text-amber-300 dark:text-stone-600'
                          }`}
                        >
                          <Star className={`h-5 w-5 ${active ? 'fill-current' : ''}`} />
                        </button>
                      );
                    })}
                  </div>
                  <span className="min-w-[44px] text-right text-xs font-semibold text-stone-400">
                    {recipe.rating ? `${recipe.rating} / 5` : 'Rate'}
                  </span>
                </div>
              </div>

              {/* Folder Assignment Popover */}
              {showFolderPicker && (
                <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-700 dark:bg-stone-800/70">
                  <p className="mb-2 text-xs font-semibold text-stone-500">
                    Organize in Cookbooks / Folders:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {folders.map((folder) => {
                      const inFolder = recipe.folderIds.includes(folder.id);
                      return (
                        <button
                          key={folder.id}
                          type="button"
                          onClick={() => toggleRecipeInFolder(recipe.id, folder.id)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                            inFolder
                              ? 'border-simmerly-accent bg-simmerly-accent text-white'
                              : 'border-stone-300 bg-white text-stone-700 dark:border-stone-600 dark:bg-stone-900 dark:text-stone-200'
                          }`}
                        >
                          <span>{folder.emoji}</span>
                          <span>{folder.name}</span>
                          {inFolder && <Check className="h-3 w-3" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Description */}
              {recipe.description && (
                <p className="text-sm leading-relaxed text-stone-600 dark:text-stone-300">
                  {recipe.description}
                </p>
              )}

              {/* Nutrition Macros Card with Per Serving / Whole Batch Toggle */}
              {recipe.nutrition && recipe.nutrition.calories > 0 && (() => {
                const multiplier = nutritionMode === 'total' ? scaledServings : 1;
                const cals = Math.round(recipe.nutrition.calories * multiplier);
                const prot = Math.round(recipe.nutrition.protein * multiplier);
                const carbs = Math.round(recipe.nutrition.carbs * multiplier);
                const fat = Math.round(recipe.nutrition.fat * multiplier);
                return (
                  <div className="rounded-2xl border border-stone-200 bg-orange-50/50 p-3.5 dark:border-stone-800 dark:bg-stone-800/40">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-700 dark:text-stone-200">
                        Nutrition{' '}
                        <span className="font-normal text-stone-500 dark:text-stone-400">
                          {nutritionMode === 'serving'
                            ? '(per serving)'
                            : `(whole batch · ${scaledServings} servings)`}
                        </span>
                      </span>
                      <div className="flex items-center rounded-full border border-stone-200 bg-white p-0.5 dark:border-stone-700 dark:bg-stone-900">
                        <button
                          type="button"
                          onClick={() => setNutritionMode('serving')}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                            nutritionMode === 'serving'
                              ? 'bg-simmerly-accent text-white'
                              : 'text-stone-600 dark:text-stone-300'
                          }`}
                        >
                          Per Serving
                        </button>
                        <button
                          type="button"
                          onClick={() => setNutritionMode('total')}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${
                            nutritionMode === 'total'
                              ? 'bg-simmerly-accent text-white'
                              : 'text-stone-600 dark:text-stone-300'
                          }`}
                        >
                          Whole Batch
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div>
                        <p className="flex items-center justify-center gap-1 text-xs text-stone-500">
                          <Flame className="h-3.5 w-3.5 text-simmerly-accent" /> Calories
                        </p>
                        <p className="mt-0.5 text-base font-bold text-stone-900 dark:text-white">
                          {cals}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-stone-500">Protein</p>
                        <p className="mt-0.5 text-base font-bold text-stone-900 dark:text-white">
                          {prot}g
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-stone-500">Carbs</p>
                        <p className="mt-0.5 text-base font-bold text-stone-900 dark:text-white">
                          {carbs}g
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-stone-500">Fat</p>
                        <p className="mt-0.5 text-base font-bold text-stone-900 dark:text-white">
                          {fat}g
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Ingredients Section with Serving Scaler & Unit Converter */}
              <section>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-serif text-xl font-semibold text-stone-900 dark:text-stone-100">
                    Ingredients
                  </h3>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Unit Conversion Segmented Control */}
                    <div
                      role="group"
                      aria-label="Measurement units"
                      className="flex items-center rounded-full border border-stone-200 bg-stone-50 p-1 dark:border-stone-700 dark:bg-stone-800"
                    >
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
                          onClick={() => setUnitSystem(opt.id)}
                          className={`rounded-full px-2.5 py-1 text-xs font-bold transition ${
                            unitSystem === opt.id
                              ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                              : 'text-stone-600 hover:bg-stone-200/70 dark:text-stone-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {/* Serving Scaler Controls */}
                    <div className="flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 p-1 dark:border-stone-700 dark:bg-stone-800">
                      <button
                        type="button"
                        onClick={() => setScale((s) => Math.max(0.5, Math.round((s - 0.5) * 10) / 10))}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-stone-700 shadow-sm hover:bg-stone-100 dark:bg-stone-700 dark:text-stone-200"
                        aria-label="Decrease scale"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      {[0.5, 1, 2, 3].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setScale(preset)}
                          className={`rounded-full px-2.5 py-1 text-xs font-bold transition ${
                            scale === preset
                              ? 'bg-simmerly-accent text-white'
                              : 'text-stone-600 hover:bg-stone-200/70 dark:text-stone-300'
                          }`}
                        >
                          {preset}×
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setScale((s) => Math.min(10, Math.round((s + 0.5) * 10) / 10))}
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-stone-700 shadow-sm hover:bg-stone-100 dark:bg-stone-700 dark:text-stone-200"
                        aria-label="Increase scale"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                <ul className="space-y-2">
                  {recipe.ingredients.map((ing) => {
                    const checked = Boolean(checkedIngs[ing.id]);
                    const override = metricUnitOverrides[ing.id];
                    const measured = convertIngredientMeasurement(
                      ing.amount,
                      ing.unit,
                      ing.name,
                      scale,
                      unitSystem,
                      override
                    );
                    const isMetricWeight = measured.unit === 'g' || measured.unit === 'kg';
                    const isMetricVol = measured.unit === 'ml' || measured.unit === 'L';
                    const canFlipMetric =
                      unitSystem === 'metric' &&
                      measured.amount !== null &&
                      (isMetricWeight || isMetricVol);

                    return (
                      <li key={ing.id}>
                        <div
                          className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition ${
                            checked
                              ? 'border-stone-200/60 bg-stone-50/70 opacity-60 dark:border-stone-800 dark:bg-stone-800/30'
                              : 'border-stone-200 bg-white hover:border-simmerly-accent/40 dark:border-stone-800 dark:bg-stone-800/50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setCheckedIngs((prev) => ({ ...prev, [ing.id]: !prev[ing.id] }))
                            }
                            className="flex flex-1 items-center gap-3 text-left"
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                                checked
                                  ? 'border-simmerly-sage bg-simmerly-sage text-white'
                                  : 'border-stone-300 dark:border-stone-600'
                              }`}
                            >
                              {checked && <Check className="h-3.5 w-3.5" />}
                            </span>
                            <span className={`text-sm ${checked ? 'line-through' : ''}`}>
                              {measured.amountText || measured.unit ? (
                                <strong className="font-semibold text-simmerly-accent">
                                  {measured.amountText} {measured.unit}{' '}
                                </strong>
                              ) : null}
                              <span className="font-medium text-stone-800 dark:text-stone-100">
                                {ing.name}
                              </span>
                              {ing.notes ? (
                                <span className="text-stone-500 dark:text-stone-400">
                                  , {ing.notes}
                                </span>
                              ) : null}
                            </span>
                          </button>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {canFlipMetric && (
                              <button
                                type="button"
                                title={isMetricVol ? 'Convert to grams' : 'Convert to ml'}
                                onClick={() =>
                                  setMetricUnitOverrides((prev) => ({
                                    ...prev,
                                    [ing.id]: isMetricVol ? 'g' : 'ml',
                                  }))
                                }
                                className="rounded-full border border-stone-200 bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-600 transition hover:border-simmerly-accent hover:text-simmerly-accent dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                              >
                                {isMetricVol ? '→ g' : '→ ml'}
                              </button>
                            )}
                            <span className="hidden rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-500 dark:bg-stone-800 dark:text-stone-400 sm:inline">
                              {ing.aisle}
                            </span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <button
                  type="button"
                  onClick={handleAddToGrocery}
                  className={`mt-3 inline-flex w-full items-center justify-center gap-2 rounded-2xl border py-2.5 text-sm font-semibold transition active:scale-[0.99] ${
                    groceryAddedCount !== null
                      ? 'border-emerald-600 bg-emerald-600 text-white shadow-md'
                      : 'border-simmerly-sage/30 bg-simmerly-sage/10 text-simmerly-sage hover:bg-simmerly-sage/20 dark:text-emerald-300'
                  }`}
                >
                  {groceryAddedCount !== null ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>
                        Added {groceryAddedCount} item{groceryAddedCount === 1 ? '' : 's'} to Grocery List!
                      </span>
                    </>
                  ) : (
                    <>
                      <ShoppingBasket className="h-4 w-4" />
                      <span>Add to Grocery List</span>
                    </>
                  )}
                </button>
              </section>

              {/* Instructions Section */}
              <section>
                <h3 className="mb-3 font-serif text-xl font-semibold text-stone-900 dark:text-stone-100">
                  Instructions
                </h3>
                <ol className="space-y-3.5">
                  {recipe.steps.map((step) => (
                    <li
                      key={step.stepNumber}
                      className="flex gap-3.5 rounded-2xl border border-stone-200/80 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-stone-800/40"
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-simmerly-accent text-xs font-bold text-white">
                        {step.stepNumber}
                      </span>
                      <div className="flex-1">
                        <p className="text-[15px] leading-relaxed text-stone-800 dark:text-stone-200">
                          {convertStepTemperatures(step.instruction, unitSystem)}
                        </p>
                        {step.timerMinutes ? (
                          <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-orange-100/80 px-2.5 py-0.5 text-[11px] font-medium text-orange-800 dark:bg-orange-950/60 dark:text-orange-300">
                            <Timer className="h-3 w-3" />
                            {step.timerMinutes} min
                          </span>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>

              {/* Personal Recipe Notes Section */}
              <section className="rounded-3xl border border-stone-200/80 bg-stone-50/60 p-4 dark:border-stone-800 dark:bg-stone-800/35 sm:p-5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-serif text-lg font-semibold text-stone-900 dark:text-stone-100">
                    <NotebookPen className="h-4 w-4 text-simmerly-accent" />
                    <span>Notes</span>
                  </h3>
                  <button
                    type="button"
                    disabled={savingNotes || personalNotes.trim() === (recipe.notes || '').trim()}
                    onClick={handleSaveNotes}
                    className="inline-flex items-center gap-1.5 rounded-full bg-simmerly-accent px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-simmerly-accentHover disabled:opacity-35"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{savingNotes ? 'Saving...' : 'Save'}</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={personalNotes}
                  onChange={(e) => setPersonalNotes(e.target.value)}
                  onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                  placeholder="Add notes or tweaks..."
                  className="w-full resize-y rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm text-stone-800 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                />
              </section>

              {/* Dish Photos & Made Status */}
              <section className="rounded-3xl border border-stone-200/80 bg-stone-50/60 p-4 dark:border-stone-800 dark:bg-stone-800/35 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-2 font-serif text-lg font-semibold text-stone-900 dark:text-stone-100">
                      <Camera className="h-4 w-4 text-simmerly-accent" />
                      <span>Dish Photos</span>
                    </h3>
                    {isMade && recipe.madeAt ? (
                      <p className="text-xs text-stone-500 dark:text-stone-400">
                        Made {new Date(recipe.madeAt).toLocaleDateString()}
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleMade(recipe.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                      isMade
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200'
                    }`}
                  >
                    {isMade ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Made</span>
                      </>
                    ) : (
                      <>
                        <Circle className="h-4 w-4" />
                        <span>Mark Made</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Add Made Photo Bar */}
                <div className="mt-3.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={photoCaption}
                    onChange={(e) => setPhotoCaption(e.target.value)}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    placeholder="Caption (optional)..."
                    className="flex-1 rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs text-stone-800 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  />
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-stone-800 disabled:opacity-50 dark:bg-simmerly-accent dark:hover:bg-simmerly-accentHover"
                  >
                    <ImagePlus className="h-4 w-4" />
                    <span>{uploadingPhoto ? 'Saving...' : 'Add Photo'}</span>
                  </button>
                </div>

                {photoError && (
                  <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-400">
                    {photoError}
                  </p>
                )}

                {/* Tagged Photos Gallery */}
                {madePhotos.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {madePhotos.map((photo) => (
                      <div
                        key={photo.id}
                        className="group relative overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-700 dark:bg-stone-900"
                      >
                        <button
                          type="button"
                          onClick={() => setLightboxPhoto(photo)}
                          className="block aspect-square w-full overflow-hidden"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={photo.dataUrl}
                            alt={photo.caption || 'My made dish'}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        </button>
                        <div className="flex items-center justify-between gap-1 px-2.5 py-2">
                          <div className="min-w-0">
                            <p className="truncate text-[11px] font-semibold text-stone-800 dark:text-stone-200">
                              {photo.caption || 'My Cook'}
                            </p>
                            <p className="text-[10px] text-stone-400">
                              {new Date(photo.takenAt).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              title="Use as recipe cover"
                              onClick={() => handleUsePhotoAsCover(photo)}
                              className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-simmerly-accent hover:bg-orange-50 dark:hover:bg-stone-800"
                            >
                              Cover
                            </button>
                            <button
                              type="button"
                              title="Remove photo"
                              onClick={() => removeMadePhoto(recipe.id, photo.id)}
                              className="rounded-md p-1 text-stone-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-stone-800"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Delete Row */}
              <div className="flex items-center justify-end border-t border-stone-200 pt-4 dark:border-stone-800">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-400 hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Recipe
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-stone-500">Delete permanently?</span>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-lg px-2.5 py-1 text-xs font-semibold text-stone-600 hover:bg-stone-100 dark:text-stone-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteRecipe(recipe.id);
                        onClose();
                      }}
                      className="rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      Confirm Delete
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Floating Toast (always visible regardless of scroll position) */}
          {addedGroceryToast && (
            <div className="pointer-events-none fixed bottom-24 left-1/2 z-[65] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xl animate-fade-up">
              <Check className="h-4 w-4" />
              <span>{addedGroceryToast}</span>
            </div>
          )}

          {/* Sticky Bottom CTA */}
          <div className="border-t border-stone-200 bg-white/95 p-4 backdrop-blur-md dark:border-stone-800 dark:bg-stone-900/95">
            <button
              type="button"
              onClick={() => setCookingModeOpen(true)}
              className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-simmerly-accent py-3.5 text-sm font-semibold text-white shadow-md shadow-simmerly-accent/20 transition hover:bg-simmerly-accentHover active:scale-[0.99]"
            >
              <ChefHat className="h-5 w-5" />
              <span>Start Cooking</span>
            </button>
          </div>
        </div>
      </div>

      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="relative max-h-[90dvh] max-w-3xl overflow-hidden rounded-3xl bg-stone-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
              aria-label="Close photo preview"
            >
              <X className="h-5 w-5" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxPhoto.dataUrl}
              alt={lightboxPhoto.caption || 'My made dish'}
              className="max-h-[78dvh] w-auto object-contain"
            />
            <div className="flex items-center justify-between gap-4 px-5 py-3 text-white">
              <div>
                <p className="text-sm font-semibold">
                  {lightboxPhoto.caption || recipe.title}
                </p>
                <p className="text-xs text-stone-400">
                  Made on {new Date(lightboxPhoto.takenAt).toLocaleDateString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  handleUsePhotoAsCover(lightboxPhoto);
                  setLightboxPhoto(null);
                }}
                className="rounded-xl bg-simmerly-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-simmerly-accentHover"
              >
                Use as Recipe Cover
              </button>
            </div>
          </div>
        </div>
      )}

      {editOpen && (
        <EditRecipeModal
          recipe={recipe}
          onClose={() => setEditOpen(false)}
          onSave={async (updated) => {
            await updateRecipe(updated);
            setAddedGroceryToast('Recipe updated!');
            setTimeout(() => setAddedGroceryToast(null), 2400);
          }}
        />
      )}

      {cookingModeOpen && (
        <CookingMode
          recipe={recipe}
          scale={scale}
          unitSystem={unitSystem}
          onChangeUnitSystem={setUnitSystem}
          onClose={() => setCookingModeOpen(false)}
          onFinishedCooking={() => incrementCookCount(recipe.id)}
        />
      )}
    </>
  );
}
