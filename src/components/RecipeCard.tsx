'use client';

import React from 'react';
import { Camera, CheckCircle2, Circle, Clock, Star } from 'lucide-react';
import { Recipe } from '@/types/recipe';

interface RecipeCardProps {
  recipe: Recipe;
  onSelect: (recipe: Recipe) => void;
  onToggleFavorite: (id: string) => void;
  onToggleMade: (id: string) => void;
}

export function RecipeCard({
  recipe,
  onSelect,
  onToggleFavorite,
  onToggleMade,
}: RecipeCardProps) {
  const totalMins = (recipe.prepTimeMinutes || 0) + (recipe.cookTimeMinutes || 0);
  const isMade = Boolean(recipe.isMade);
  const photoCount = recipe.madePhotos?.length || 0;

  return (
    <article
      onClick={() => onSelect(recipe)}
      className="group relative flex cursor-pointer flex-col overflow-hidden rounded-3xl border border-stone-200/75 bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-cardHover dark:border-stone-800/90 dark:bg-stone-900"
    >
      {/* Food Photography */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100 dark:bg-stone-800">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={recipe.imageUrl}
          alt={recipe.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src =
              'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=900&q=80';
          }}
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/15" />

        {/* Top-right Quick Actions */}
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          <button
            type="button"
            aria-label={isMade ? 'Unmark as made' : 'Mark as made'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleMade(recipe.id);
            }}
            className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold backdrop-blur-md transition active:scale-90 ${
              isMade
                ? 'bg-emerald-500 text-white shadow-sm'
                : 'bg-black/30 text-white/90 hover:bg-black/50'
            }`}
          >
            {isMade ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Made</span>
              </>
            ) : (
              <Circle className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            aria-label={recipe.isFavorite ? 'Remove favorite' : 'Favorite'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(recipe.id);
            }}
            className={`flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-md transition active:scale-90 ${
              recipe.isFavorite
                ? 'bg-amber-400 text-stone-950 shadow-sm'
                : 'bg-black/30 text-white hover:bg-black/50'
            }`}
          >
            <Star className={`h-4 w-4 ${recipe.isFavorite ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Bottom-left subtle time / photo indicator */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
          {totalMins > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-md">
              <Clock className="h-3 w-3" />
              {totalMins}m
            </span>
          ) : (
            <span />
          )}

          {photoCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-md">
              <Camera className="h-3 w-3" />
              {photoCount}
            </span>
          )}
        </div>
      </div>

      {/* Minimalist Content */}
      <div className="flex flex-1 flex-col px-4 py-3.5">
        <h3 className="line-clamp-2 font-serif text-[17px] font-semibold leading-snug text-stone-900 transition-colors group-hover:text-simmerly-accent dark:text-stone-100">
          {recipe.title}
        </h3>

        <p className="mt-1.5 flex items-center gap-1.5 truncate text-xs text-stone-500 dark:text-stone-400">
          {recipe.rating && recipe.rating > 0 ? (
            <>
              <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-amber-500 dark:text-amber-400">
                <Star className="h-3 w-3 fill-current" />
                <span>{recipe.rating}/5</span>
              </span>
              <span className="text-stone-300 dark:text-stone-600">·</span>
            </>
          ) : null}
          <span>{recipe.category}</span>
          {recipe.nutrition?.calories ? (
            <>
              <span className="text-stone-300 dark:text-stone-600">·</span>
              <span>{recipe.nutrition.calories} cal</span>
            </>
          ) : null}
          {recipe.author && (
            <>
              <span className="text-stone-300 dark:text-stone-600">·</span>
              <span className="truncate">{recipe.author}</span>
            </>
          )}
        </p>
      </div>
    </article>
  );
}
