'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  CheckCircle2,
  Circle,
  Clock,
  FolderHeart,
  Plus,
  Search,
  ShoppingBasket,
  SlidersHorizontal,
  Star,
  UserCircle2,
  X,
} from 'lucide-react';
import {
  ALL_CATEGORIES,
  CATEGORY_META,
  ClippedPagePayload,
  PLATFORM_META,
  Recipe,
  RecipeCategory,
  SourcePlatform,
} from '@/types/recipe';
import { useApp } from '@/context/AppContext';
import { RecipeCard } from './RecipeCard';
import { ImportModal } from './ImportModal';
import { RecipeDetailModal } from './RecipeDetailModal';
import { GroceryView } from './GroceryView';
import { FoldersView } from './FoldersView';
import { ProfileView } from './ProfileView';
import { SimmerlyLogo } from './SimmerlyLogo';

type TabKey = 'recipes' | 'folders' | 'grocery' | 'profile';
type SortMode = 'newest' | 'rated' | 'quickest' | 'popular' | 'alpha';

export function SimmerlyApp() {
  const {
    user,
    recipesLoading,
    needsServerSetup,
    connectServer,
    useOfflineMode,
    recipes,
    folders,
    groceryItems,
    toggleFavorite,
    toggleMade,
    incomingSharedUrl,
    clearIncomingSharedUrl,
    incomingClippedPage,
    clearIncomingClippedPage,
  } = useApp();

  const [activeTab, setActiveTab] = useState<TabKey>('recipes');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<RecipeCategory | 'All'>('All');
  const [selectedPlatform, setSelectedPlatform] = useState<SourcePlatform | 'all'>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [madeFilter, setMadeFilter] = useState<'all' | 'made' | 'not_made'>('all');
  const [onlyQuick, setOnlyQuick] = useState(false);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortMode>('newest');

  const [importOpen, setImportOpen] = useState(false);
  const [importInitialUrl, setImportInitialUrl] = useState<string | null>(null);
  const [importAutoExtract, setImportAutoExtract] = useState(false);
  const [importClippedPage, setImportClippedPage] = useState<ClippedPagePayload | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [serverUrlInput, setServerUrlInput] = useState('');
  const [connectingServer, setConnectingServer] = useState(false);
  const [serverConnectError, setServerConnectError] = useState<string | null>(null);

  // Auto-open Smart Import & start extracting immediately when Android Share Sheet passes a link!
  useEffect(() => {
    if (incomingSharedUrl) {
      setImportClippedPage(null);
      setImportInitialUrl(incomingSharedUrl);
      setImportAutoExtract(true);
      setImportOpen(true);
      clearIncomingSharedUrl();
    }
  }, [incomingSharedUrl, clearIncomingSharedUrl]);

  // Auto-open Import & extract immediately when Chrome Clipper or Android In-App Browser clips a page!
  useEffect(() => {
    if (incomingClippedPage) {
      setImportInitialUrl(incomingClippedPage.url || null);
      setImportAutoExtract(false);
      setImportClippedPage(incomingClippedPage);
      setImportOpen(true);
      clearIncomingClippedPage();
    }
  }, [incomingClippedPage, clearIncomingClippedPage]);

  const selectedRecipe: Recipe | null = useMemo(
    () => recipes.find((r) => r.id === selectedRecipeId) || null,
    [recipes, selectedRecipeId]
  );

  const activeFolder = useMemo(
    () => folders.find((f) => f.id === activeFolderId) || null,
    [folders, activeFolderId]
  );

  // Automatic category counts (computed live across the user's recipe box)
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: recipes.length };
    for (const c of ALL_CATEGORIES) counts[c] = 0;
    for (const r of recipes) {
      counts[r.category] = (counts[r.category] || 0) + 1;
    }
    return counts;
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = recipes.filter((r) => {
      if (activeFolderId && !r.folderIds.includes(activeFolderId)) return false;
      if (selectedCategory !== 'All' && r.category !== selectedCategory) return false;
      if (selectedPlatform !== 'all' && r.sourcePlatform !== selectedPlatform) return false;
      if (onlyFavorites && !r.isFavorite) return false;
      if (madeFilter === 'made' && !r.isMade) return false;
      if (madeFilter === 'not_made' && r.isMade) return false;
      if (onlyQuick && (r.prepTimeMinutes || 0) + (r.cookTimeMinutes || 0) > 30) return false;

      if (q) {
        const hay = [
          r.title,
          r.description,
          r.author,
          r.category,
          r.sourcePlatform,
          ...r.tags,
          ...r.ingredients.map((i) => i.name),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'rated') {
        const diff = (b.rating || 0) - (a.rating || 0);
        return diff !== 0 ? diff : b.createdAt - a.createdAt;
      }
      if (sortBy === 'quickest') {
        return (
          a.prepTimeMinutes + a.cookTimeMinutes - (b.prepTimeMinutes + b.cookTimeMinutes)
        );
      }
      if (sortBy === 'popular') {
        return (b.cookCount || 0) - (a.cookCount || 0);
      }
      if (sortBy === 'alpha') {
        return a.title.localeCompare(b.title);
      }
      return b.createdAt - a.createdAt;
    });
  }, [
    recipes,
    activeFolderId,
    selectedCategory,
    selectedPlatform,
    onlyFavorites,
    madeFilter,
    onlyQuick,
    searchQuery,
    sortBy,
  ]);

  const remainingGroceryCount = groceryItems.filter((i) => !i.checked).length;

  const hasActiveFilters =
    selectedCategory !== 'All' ||
    selectedPlatform !== 'all' ||
    onlyFavorites ||
    madeFilter !== 'all' ||
    onlyQuick ||
    Boolean(searchQuery.trim());

  const clearAllFilters = () => {
    setSelectedCategory('All');
    setSelectedPlatform('all');
    setOnlyFavorites(false);
    setMadeFilter('all');
    setOnlyQuick(false);
    setSearchQuery('');
  };

  if (needsServerSetup) {
    const handleConnect = async (e: React.FormEvent) => {
      e.preventDefault();
      setServerConnectError(null);
      setConnectingServer(true);
      try {
        await connectServer(serverUrlInput);
        setActiveTab('profile');
      } catch (err) {
        setServerConnectError(
          err instanceof Error ? err.message : 'Could not connect to that server.'
        );
      } finally {
        setConnectingServer(false);
      }
    };

    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#FAF8F5] p-6 text-stone-900 dark:bg-[#131110] dark:text-stone-100">
        <div className="w-full max-w-md rounded-3xl border border-stone-200/80 bg-white p-7 shadow-card dark:border-stone-800 dark:bg-stone-900">
          <div className="flex flex-col items-center text-center">
            <SimmerlyLogo className="h-16 w-16" />
            <h1 className="mt-4 font-serif text-2xl font-bold tracking-tight">
              Connect to Simmerly
            </h1>
            <p className="mt-1.5 text-sm text-stone-500 dark:text-stone-400">
              Enter your self-hosted Simmerly web URL to sync your recipes and sign in with Google.
            </p>
          </div>

          <form onSubmit={handleConnect} className="mt-6 space-y-3.5">
            <div>
              <label
                htmlFor="simmerly-server-url"
                className="mb-1.5 block text-xs font-semibold text-stone-500"
              >
                Your Simmerly URL
              </label>
              <input
                id="simmerly-server-url"
                type="url"
                required
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="https://your-simmerly.vercel.app"
                className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-900 outline-none transition focus:border-simmerly-accent focus:bg-white focus:ring-2 focus:ring-simmerly-accent/15 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
              />
            </div>

            {serverConnectError && (
              <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
                {serverConnectError}
              </p>
            )}

            <button
              type="submit"
              disabled={connectingServer}
              className="flex w-full items-center justify-center rounded-2xl bg-simmerly-accent px-5 py-3.5 text-sm font-semibold text-white shadow-md shadow-simmerly-accent/20 transition hover:bg-simmerly-accentHover disabled:opacity-60"
            >
              {connectingServer ? 'Connecting...' : 'Connect'}
            </button>
          </form>

          <button
            type="button"
            onClick={useOfflineMode}
            className="mt-4 block w-full text-center text-xs font-medium text-stone-400 hover:text-stone-600 dark:hover:text-stone-300"
          >
            Continue offline on this device
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col pb-24 sm:pb-10">
      {/* Desktop / Mobile Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-[#FAF8F5]/90 backdrop-blur-md dark:border-stone-800 dark:bg-[#131110]/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('recipes');
              setActiveFolderId(null);
            }}
            className="flex items-center gap-2.5 text-left"
          >
            <SimmerlyLogo className="h-10 w-10" />
            <div>
              <span className="block font-serif text-xl font-bold leading-none tracking-tight text-stone-900 dark:text-white">
                Simmerly
              </span>
            </div>
          </button>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden items-center gap-1 rounded-full border border-stone-200/80 bg-white p-1 dark:border-stone-800 dark:bg-stone-900 md:flex">
            {[
              { id: 'recipes' as TabKey, label: 'Recipes', icon: BookMarked },
              { id: 'folders' as TabKey, label: 'Cookbooks', icon: FolderHeart },
              {
                id: 'grocery' as TabKey,
                label: 'Grocery',
                icon: ShoppingBasket,
                badge: remainingGroceryCount,
              },
              { id: 'profile' as TabKey, label: user ? 'Account' : 'Sign In', icon: UserCircle2 },
            ].map(({ id, label, icon: Icon, badge }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  if (id !== 'recipes') setActiveFolderId(null);
                }}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                  activeTab === id
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
                {badge ? (
                  <span className="rounded-full bg-simmerly-accent px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {badge}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>

          {/* Right Action: Smart Import Button + Avatar */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setImportInitialUrl(null);
                setImportOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-simmerly-accent px-4 py-2 text-xs font-semibold text-white transition hover:bg-simmerly-accentHover active:scale-95 sm:text-sm"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Add</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="hidden h-10 w-10 overflow-hidden rounded-full border border-stone-200 bg-white transition hover:border-simmerly-accent dark:border-stone-700 dark:bg-stone-800 sm:flex sm:items-center sm:justify-center"
              aria-label="Profile & Google Sign-In"
            >
              {user?.photoURL ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <UserCircle2 className="h-5 w-5 text-stone-500" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {activeTab === 'recipes' && (
          <div className="space-y-5">
            {/* Editorial Header or Cookbook Breadcrumb */}
            {activeFolder ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveFolderId(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200"
                  aria-label="Back to all recipes"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div>
                  <h1 className="flex items-center gap-2 font-serif text-2xl font-bold tracking-tight text-stone-900 dark:text-white">
                    <span>{activeFolder.emoji}</span>
                    <span>{activeFolder.name}</span>
                  </h1>
                  <p className="text-xs text-stone-500">
                    {filteredRecipes.length} recipe{filteredRecipes.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-baseline justify-between gap-4">
                <h1 className="font-serif text-3xl font-bold tracking-tight text-stone-900 dark:text-white">
                  Recipes
                </h1>
                {!recipesLoading && (
                  <span className="text-xs font-medium text-stone-400">
                    {filteredRecipes.length} {filteredRecipes.length === 1 ? 'recipe' : 'recipes'}
                  </span>
                )}
              </div>
            )}

            {/* Search & Sort Bar */}
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search recipes or ingredients..."
                  className="w-full rounded-2xl border border-stone-200/90 bg-white py-2.5 pl-11 pr-10 text-sm text-stone-900 outline-none transition focus:border-simmerly-accent focus:ring-2 focus:ring-simmerly-accent/15 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 rounded-2xl border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-600 shadow-sm dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-stone-400" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortMode)}
                    aria-label="Sort recipes"
                    className="bg-transparent outline-none"
                  >
                    <option value="newest">Newest</option>
                    <option value="rated">Highest Rated</option>
                    <option value="quickest">Quickest</option>
                    <option value="popular">Most Cooked</option>
                    <option value="alpha">A – Z</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Automatic Category Filter Pills (Foods, Desserts, Snacks, etc.) */}
            <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-0">
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                  selectedCategory === 'All'
                    ? 'bg-stone-900 text-white shadow-sm dark:bg-white dark:text-stone-900'
                    : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
                }`}
              >
                <span>All Recipes</span>
                {!recipesLoading && (
                  <span className="rounded-full bg-black/15 px-1.5 py-0.5 text-[10px] dark:bg-white/20">
                    {categoryCounts.All || 0}
                  </span>
                )}
              </button>

              {ALL_CATEGORIES.map((category) => {
                const count = categoryCounts[category] || 0;
                const active = selectedCategory === category;
                const meta = CATEGORY_META[category];
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(active ? 'All' : category)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                      active
                        ? 'bg-simmerly-accent text-white shadow-sm shadow-simmerly-accent/30'
                        : 'border border-stone-200 bg-white text-stone-700 hover:border-simmerly-accent/40 hover:bg-orange-50/40 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
                    }`}
                  >
                    <span>{meta.emoji}</span>
                    <span>{category}</span>
                    {!recipesLoading && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          active
                            ? 'bg-white/25 text-white'
                            : 'bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Secondary Filters: Starred + Made/Not Made + Quick + Source Platform */}
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setOnlyFavorites((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  onlyFavorites
                    ? 'border-amber-400 bg-amber-400 text-stone-950'
                    : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
                }`}
              >
                <Star className={`h-3.5 w-3.5 ${onlyFavorites ? 'fill-current' : ''}`} />
                Starred
              </button>

              <button
                type="button"
                onClick={() => setMadeFilter((v) => (v === 'made' ? 'all' : 'made'))}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  madeFilter === 'made'
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Made
              </button>

              <button
                type="button"
                onClick={() => setMadeFilter((v) => (v === 'not_made' ? 'all' : 'not_made'))}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  madeFilter === 'not_made'
                    ? 'border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900'
                    : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
                }`}
              >
                <Circle className="h-3.5 w-3.5" />
                To Try
              </button>

              <button
                type="button"
                onClick={() => setOnlyQuick((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  onlyQuick
                    ? 'border-simmerly-sage bg-simmerly-sage text-white'
                    : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                Under 30m
              </button>

              <span className="mx-1 h-4 w-px shrink-0 bg-stone-200 dark:bg-stone-800" />

              {(['tiktok', 'youtube', 'youtube_shorts', 'instagram', 'website'] as SourcePlatform[]).map(
                (plat) => {
                  const active = selectedPlatform === plat;
                  return (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => setSelectedPlatform(active ? 'all' : plat)}
                      className={`inline-flex shrink-0 items-center rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'border-stone-900 bg-stone-900 text-white dark:border-white dark:bg-white dark:text-stone-900'
                          : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
                      }`}
                    >
                      {PLATFORM_META[plat].shortLabel}
                    </button>
                  );
                }
              )}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="ml-auto shrink-0 text-xs font-semibold text-simmerly-accent hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>

            {/* Recipe Grid */}
            {recipesLoading && recipes.length === 0 ? (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="overflow-hidden rounded-3xl border border-stone-200/70 bg-white dark:border-stone-800 dark:bg-stone-900"
                  >
                    <div className="aspect-[16/10] w-full animate-pulse bg-stone-200/70 dark:bg-stone-800" />
                    <div className="space-y-2.5 p-4">
                      <div className="h-5 w-3/4 animate-pulse rounded-lg bg-stone-200/80 dark:bg-stone-800" />
                      <div className="h-3.5 w-1/2 animate-pulse rounded-lg bg-stone-100 dark:bg-stone-800/70" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredRecipes.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-stone-300/80 bg-white/60 px-6 py-16 text-center dark:border-stone-800 dark:bg-stone-900/40">
                <span className="text-3xl">🍽️</span>
                <h3 className="mt-3 font-serif text-lg font-semibold text-stone-800 dark:text-stone-100">
                  {hasActiveFilters ? 'No matching recipes' : 'No recipes yet'}
                </h3>
                <div className="mt-5 flex gap-3">
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="rounded-full border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-700 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                    >
                      Clear Filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-simmerly-accent px-5 py-2 text-xs font-semibold text-white hover:bg-simmerly-accentHover"
                  >
                    <Plus className="h-4 w-4" /> Add Recipe
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredRecipes.map((recipe) => (
                  <RecipeCard
                    key={recipe.id}
                    recipe={recipe}
                    onSelect={(r) => setSelectedRecipeId(r.id)}
                    onToggleFavorite={toggleFavorite}
                    onToggleMade={toggleMade}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'folders' && (
          <FoldersView
            onOpenFolder={(folderId) => {
              setActiveFolderId(folderId);
              setActiveTab('recipes');
            }}
          />
        )}

        {activeTab === 'grocery' && <GroceryView />}

        {activeTab === 'profile' && <ProfileView />}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-stone-200 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-lg dark:border-stone-800 dark:bg-stone-950/95 md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => {
              setActiveTab('recipes');
              setActiveFolderId(null);
            }}
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${
              activeTab === 'recipes' ? 'text-simmerly-accent' : 'text-stone-500'
            }`}
          >
            <BookMarked className="h-5 w-5" />
            <span>Recipes</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('folders')}
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${
              activeTab === 'folders' ? 'text-simmerly-accent' : 'text-stone-500'
            }`}
          >
            <FolderHeart className="h-5 w-5" />
            <span>Folders</span>
          </button>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                setImportInitialUrl(null);
                setImportOpen(true);
              }}
              aria-label="Import new recipe"
              className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-simmerly-accent text-white shadow-lg shadow-simmerly-accent/40 transition active:scale-90"
            >
              <Plus className="h-7 w-7 stroke-[2.5]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('grocery')}
            className={`relative flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${
              activeTab === 'grocery' ? 'text-simmerly-accent' : 'text-stone-500'
            }`}
          >
            <ShoppingBasket className="h-5 w-5" />
            <span>Grocery</span>
            {remainingGroceryCount > 0 && (
              <span className="absolute right-3 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-simmerly-accent px-1 text-[9px] font-bold text-white">
                {remainingGroceryCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${
              activeTab === 'profile' ? 'text-simmerly-accent' : 'text-stone-500'
            }`}
          >
            <UserCircle2 className="h-5 w-5" />
            <span>{user ? 'Profile' : 'Sign In'}</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      <ImportModal
        open={importOpen}
        initialUrl={importInitialUrl}
        autoExtract={importAutoExtract}
        clippedPage={importClippedPage}
        onClose={() => {
          setImportOpen(false);
          setImportInitialUrl(null);
          setImportAutoExtract(false);
          setImportClippedPage(null);
        }}
        onSaved={(recipeId) => {
          setActiveTab('recipes');
          setActiveFolderId(null);
          setSelectedCategory('All');
          setSelectedPlatform('all');
          setOnlyFavorites(false);
          setMadeFilter('all');
          setOnlyQuick(false);
          setSearchQuery('');
          setSelectedRecipeId(recipeId);
        }}
      />

      <RecipeDetailModal
        key={selectedRecipe?.id || 'closed'}
        recipe={selectedRecipe}
        onClose={() => setSelectedRecipeId(null)}
      />
    </div>
  );
}
