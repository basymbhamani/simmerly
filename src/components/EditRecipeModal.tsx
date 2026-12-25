'use client';

import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ImagePlus,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_CATEGORIES,
  CATEGORY_META,
  Ingredient,
  Recipe,
  RecipeCategory,
  RecipeStep,
} from '@/types/recipe';
import { detectAisle, extractTimerMinutes } from '@/lib/categorizer';
import { compressPhotoToDataUrl } from '@/lib/image-utils';

interface EditRecipeModalProps {
  recipe: Recipe;
  onClose: () => void;
  onSave: (updated: Recipe) => Promise<void>;
}

interface EditableIngredient {
  id: string;
  amountText: string;
  unit: string;
  name: string;
  notes: string;
  aisle: Ingredient['aisle'];
}

interface EditableStep {
  id: string;
  instruction: string;
  timerText: string;
}

function parseAmountInput(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const whole = parseFloat(mixed[1]);
    const num = parseFloat(mixed[2]);
    const den = parseFloat(mixed[3]);
    if (den > 0) return whole + num / den;
  }
  const frac = s.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const num = parseFloat(frac[1]);
    const den = parseFloat(frac[2]);
    if (den > 0) return num / den;
  }
  const num = parseFloat(s);
  return Number.isFinite(num) ? num : null;
}

export function EditRecipeModal({ recipe, onClose, onSave }: EditRecipeModalProps) {
  const [title, setTitle] = useState(recipe.title);
  const [description, setDescription] = useState(recipe.description || '');
  const [author, setAuthor] = useState(recipe.author || '');
  const [category, setCategory] = useState<RecipeCategory>(recipe.category);
  const [difficulty, setDifficulty] = useState<'Easy' | 'Medium' | 'Hard'>(
    recipe.difficulty || 'Easy'
  );
  const [prepTime, setPrepTime] = useState(String(recipe.prepTimeMinutes ?? 0));
  const [cookTime, setCookTime] = useState(String(recipe.cookTimeMinutes ?? 0));
  const [servings, setServings] = useState(String(recipe.servings ?? 2));
  const [imageUrl, setImageUrl] = useState(recipe.imageUrl || '');
  const [sourceUrl, setSourceUrl] = useState(recipe.sourceUrl || '');
  const [tagsText, setTagsText] = useState((recipe.tags || []).join(', '));
  const [notes, setNotes] = useState(recipe.notes || '');
  const [rating, setRating] = useState<number | null>(recipe.rating ?? null);

  // Optional nutrition
  const [calories, setCalories] = useState(
    recipe.nutrition?.calories ? String(recipe.nutrition.calories) : ''
  );
  const [protein, setProtein] = useState(
    recipe.nutrition?.protein ? String(recipe.nutrition.protein) : ''
  );
  const [carbs, setCarbs] = useState(
    recipe.nutrition?.carbs ? String(recipe.nutrition.carbs) : ''
  );
  const [fat, setFat] = useState(
    recipe.nutrition?.fat ? String(recipe.nutrition.fat) : ''
  );

  // Editable ingredients
  const [ingredients, setIngredients] = useState<EditableIngredient[]>(
    recipe.ingredients.map((ing) => ({
      id: ing.id,
      amountText: ing.amount !== null && ing.amount !== undefined ? String(ing.amount) : '',
      unit: ing.unit || '',
      name: ing.name || '',
      notes: ing.notes || '',
      aisle: ing.aisle || detectAisle(ing.name || ''),
    }))
  );

  // Editable steps
  const [steps, setSteps] = useState<EditableStep[]>(
    recipe.steps.map((s, idx) => ({
      id: `step-${idx}-${s.stepNumber}`,
      instruction: s.instruction || '',
      timerText: s.timerMinutes ? String(s.timerMinutes) : '',
    }))
  );

  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const scrollFieldIntoView = (el: HTMLElement) => {
    setTimeout(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 280);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    setError(null);
    try {
      const dataUrl = await compressPhotoToDataUrl(file);
      setImageUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load image.');
    } finally {
      setUploadingCover(false);
    }
  };

  const addIngredient = () => {
    setIngredients((prev) => [
      ...prev,
      {
        id: `ing-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        amountText: '',
        unit: '',
        name: '',
        notes: '',
        aisle: 'Other',
      },
    ]);
  };

  const updateIngredient = (id: string, patch: Partial<EditableIngredient>) => {
    setIngredients((prev) =>
      prev.map((ing) => {
        if (ing.id !== id) return ing;
        const next = { ...ing, ...patch };
        if (patch.name !== undefined) {
          next.aisle = detectAisle(patch.name);
        }
        return next;
      })
    );
  };

  const removeIngredient = (id: string) => {
    setIngredients((prev) => prev.filter((ing) => ing.id !== id));
  };

  const addStep = () => {
    setSteps((prev) => [
      ...prev,
      {
        id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        instruction: '',
        timerText: '',
      },
    ]);
  };

  const updateStep = (id: string, patch: Partial<EditableStep>) => {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const moveStep = (index: number, delta: -1 | 1) => {
    setSteps((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeStep = (id: string) => {
    setSteps((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Please enter a recipe title.');
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const cleanedIngredients: Ingredient[] = ingredients
        .map((ing) => {
          const cleanName = ing.name.trim();
          if (!cleanName) return null;
          return {
            id: ing.id,
            name: cleanName,
            amount: parseAmountInput(ing.amountText),
            unit: ing.unit.trim(),
            notes: ing.notes.trim() || undefined,
            aisle: detectAisle(cleanName),
          } as Ingredient;
        })
        .filter((x): x is Ingredient => x !== null);

      const cleanedSteps: RecipeStep[] = steps
        .map((s) => {
          const instruction = s.instruction.trim();
          if (!instruction) return null;
          const explicitTimer = parseInt(s.timerText, 10);
          return {
            stepNumber: 0,
            instruction,
            timerMinutes:
              Number.isFinite(explicitTimer) && explicitTimer > 0
                ? explicitTimer
                : extractTimerMinutes(instruction),
          } as RecipeStep;
        })
        .filter((x): x is RecipeStep => x !== null)
        .map((s, idx) => ({ ...s, stepNumber: idx + 1 }));

      const calNum = parseInt(calories, 10);
      const protNum = parseInt(protein, 10);
      const carbNum = parseInt(carbs, 10);
      const fatNum = parseInt(fat, 10);
      const hasNutrition =
        (Number.isFinite(calNum) && calNum > 0) ||
        (Number.isFinite(protNum) && protNum > 0) ||
        (Number.isFinite(carbNum) && carbNum > 0) ||
        (Number.isFinite(fatNum) && fatNum > 0);

      const tags = tagsText
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean)
        .slice(0, 8);

      const updated: Recipe = {
        ...recipe,
        title: title.trim(),
        description: description.trim(),
        author: author.trim() || 'You',
        category,
        difficulty,
        prepTimeMinutes: Math.max(0, parseInt(prepTime, 10) || 0),
        cookTimeMinutes: Math.max(0, parseInt(cookTime, 10) || 0),
        servings: Math.max(1, parseInt(servings, 10) || 1),
        imageUrl: imageUrl.trim() || recipe.imageUrl,
        sourceUrl: sourceUrl.trim(),
        tags,
        notes: notes.trim(),
        rating,
        isMade: rating && rating > 0 ? true : recipe.isMade,
        madeAt: rating && rating > 0 ? recipe.madeAt || Date.now() : recipe.madeAt,
        ingredients:
          cleanedIngredients.length > 0 ? cleanedIngredients : recipe.ingredients,
        steps: cleanedSteps.length > 0 ? cleanedSteps : recipe.steps,
        nutrition: hasNutrition
          ? {
              calories: Number.isFinite(calNum) && calNum > 0 ? calNum : 0,
              protein: Number.isFinite(protNum) && protNum > 0 ? protNum : 0,
              carbs: Number.isFinite(carbNum) && carbNum > 0 ? carbNum : 0,
              fat: Number.isFinite(fatNum) && fatNum > 0 ? fatNum : 0,
            }
          : undefined,
      };

      await onSave(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-fade-up flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-sheet dark:bg-stone-900 sm:rounded-3xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200/80 px-5 py-4 dark:border-stone-800">
          <h2 className="font-serif text-xl font-semibold text-stone-900 dark:text-stone-100">
            Edit Recipe
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
            aria-label="Close editor"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form */}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}

          {/* Cover Photo */}
          <div className="flex items-center gap-3.5 rounded-2xl border border-stone-200/80 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-stone-800/40">
            <div className="h-16 w-20 shrink-0 overflow-hidden rounded-xl bg-stone-200 dark:bg-stone-800">
              {imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt={title} className="h-full w-full object-cover" />
              ) : null}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-2">
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCoverUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50 dark:bg-simmerly-accent dark:hover:bg-simmerly-accentHover"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{uploadingCover ? 'Loading...' : 'Change Photo'}</span>
                </button>
              </div>
              <input
                type="url"
                value={imageUrl.startsWith('data:') ? '' : imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                placeholder={
                  imageUrl.startsWith('data:') ? 'Saved photo (paste URL to replace)' : 'Or paste image URL...'
                }
                className="w-full rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
              />
            </div>
          </div>

          {/* Core Details */}
          <div className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-500">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm font-medium text-stone-900 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-500">
                Description
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                placeholder="Short summary..."
                className="w-full resize-y rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-sm text-stone-800 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as RecipeCategory)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                >
                  {ALL_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_META[c].emoji} {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">Author</label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Prep (min)
                </label>
                <input
                  type="number"
                  min={0}
                  value={prepTime}
                  onChange={(e) => setPrepTime(e.target.value)}
                  onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Cook (min)
                </label>
                <input
                  type="number"
                  min={0}
                  value={cookTime}
                  onChange={(e) => setCookTime(e.target.value)}
                  onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">Servings</label>
                <input
                  type="number"
                  min={1}
                  value={servings}
                  onChange={(e) => setServings(e.target.value)}
                  onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-900 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Difficulty
                </label>
                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-stone-100 p-1 dark:bg-stone-800">
                  {(['Easy', 'Medium', 'Hard'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setDifficulty(lvl)}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                        difficulty === lvl
                          ? 'bg-white text-stone-900 shadow-sm dark:bg-stone-900 dark:text-white'
                          : 'text-stone-500 hover:text-stone-800 dark:text-stone-400'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Your Rating
                </label>
                <div className="flex h-[38px] items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 dark:border-stone-700 dark:bg-stone-800">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = (rating || 0) >= star;
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRating(rating === star ? null : star)}
                          className={`p-0.5 transition active:scale-90 ${
                            active
                              ? 'text-amber-400'
                              : 'text-stone-300 hover:text-amber-300 dark:text-stone-600'
                          }`}
                          aria-label={`Rate ${star} out of 5`}
                        >
                          <Star className={`h-4 w-4 ${active ? 'fill-current' : ''}`} />
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs font-medium text-stone-400">
                    {rating ? `${rating}/5` : 'Unrated'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Ingredients */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-lg font-semibold text-stone-900 dark:text-stone-100">
                Ingredients
              </h3>
              <button
                type="button"
                onClick={addIngredient}
                className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            <div className="space-y-2">
              {ingredients.map((ing) => (
                <div
                  key={ing.id}
                  className="grid grid-cols-12 items-center gap-1.5 rounded-2xl border border-stone-200/80 bg-stone-50/60 p-2 dark:border-stone-800 dark:bg-stone-800/40"
                >
                  <input
                    type="text"
                    value={ing.amountText}
                    onChange={(e) => updateIngredient(ing.id, { amountText: e.target.value })}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    placeholder="Qty"
                    aria-label="Amount"
                    className="col-span-3 rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs text-stone-900 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={ing.unit}
                    onChange={(e) => updateIngredient(ing.id, { unit: e.target.value })}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    placeholder="Unit"
                    aria-label="Unit"
                    className="col-span-3 rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs text-stone-900 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 sm:col-span-2"
                  />
                  <input
                    type="text"
                    value={ing.name}
                    onChange={(e) => updateIngredient(ing.id, { name: e.target.value })}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    placeholder="Ingredient"
                    aria-label="Ingredient name"
                    className="col-span-6 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-900 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 sm:col-span-4"
                  />
                  <input
                    type="text"
                    value={ing.notes}
                    onChange={(e) => updateIngredient(ing.id, { notes: e.target.value })}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    placeholder="Notes (e.g. diced)"
                    aria-label="Ingredient notes"
                    className="col-span-10 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-700 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200 sm:col-span-3"
                  />
                  <button
                    type="button"
                    onClick={() => removeIngredient(ing.id)}
                    aria-label="Remove ingredient"
                    className="col-span-2 flex items-center justify-center rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-stone-800 sm:col-span-1"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Steps */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-lg font-semibold text-stone-900 dark:text-stone-100">
                Instructions
              </h3>
              <button
                type="button"
                onClick={addStep}
                className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Step
              </button>
            </div>

            <div className="space-y-2.5">
              {steps.map((step, idx) => (
                <div
                  key={step.id}
                  className="space-y-2 rounded-2xl border border-stone-200/80 bg-stone-50/60 p-3 dark:border-stone-800 dark:bg-stone-800/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-simmerly-accent text-[11px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        value={step.timerText}
                        onChange={(e) => updateStep(step.id, { timerText: e.target.value })}
                        onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                        placeholder="Timer (m)"
                        className="w-24 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs text-stone-800 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                      />
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveStep(idx, -1)}
                        aria-label="Move step up"
                        className="rounded-lg p-1 text-stone-400 hover:bg-stone-200/70 disabled:opacity-30 dark:hover:bg-stone-700"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === steps.length - 1}
                        onClick={() => moveStep(idx, 1)}
                        aria-label="Move step down"
                        className="rounded-lg p-1 text-stone-400 hover:bg-stone-200/70 disabled:opacity-30 dark:hover:bg-stone-700"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStep(step.id)}
                        aria-label="Remove step"
                        className="rounded-lg p-1 text-stone-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-stone-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={step.instruction}
                    onChange={(e) => updateStep(step.id, { instruction: e.target.value })}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    placeholder="Describe this step..."
                    className="w-full resize-y rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs leading-relaxed text-stone-800 outline-none focus:border-simmerly-accent dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Nutrition (per serving) */}
          <div className="space-y-2">
            <h3 className="font-serif text-base font-semibold text-stone-900 dark:text-stone-100">
              Nutrition <span className="font-sans text-xs font-normal text-stone-400">(per serving, optional)</span>
            </h3>
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Calories', val: calories, set: setCalories },
                { label: 'Protein (g)', val: protein, set: setProtein },
                { label: 'Carbs (g)', val: carbs, set: setCarbs },
                { label: 'Fat (g)', val: fat, set: setFat },
              ].map((f) => (
                <div key={f.label}>
                  <label className="mb-1 block text-[11px] font-medium text-stone-500">
                    {f.label}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={f.val}
                    onChange={(e) => f.set(e.target.value)}
                    onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                    placeholder="—"
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 px-2.5 py-2 text-xs text-stone-900 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Tags, Source Link & Personal Notes */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                  placeholder="weeknight, high-protein, crispy"
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-stone-500">
                  Source Link
                </label>
                <input
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-900 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-500">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                onFocus={(e) => scrollFieldIntoView(e.currentTarget)}
                placeholder="Personal tweaks, substitutions, or serving ideas..."
                className="w-full resize-y rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-800 outline-none focus:border-simmerly-accent focus:bg-white dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              />
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-stone-200/80 bg-white/95 px-5 py-3.5 backdrop-blur-md dark:border-stone-800 dark:bg-stone-900/95">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-200 px-4 py-2.5 text-xs font-semibold text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-simmerly-accent px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-simmerly-accentHover disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
