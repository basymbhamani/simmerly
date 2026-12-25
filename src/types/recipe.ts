export type SourcePlatform =
  | 'tiktok'
  | 'youtube'
  | 'youtube_shorts'
  | 'instagram'
  | 'website'
  | 'manual';

export type RecipeCategory =
  | 'Foods'
  | 'Desserts'
  | 'Snacks'
  | 'Breakfast'
  | 'Drinks'
  | 'Salads & Sides'
  | 'Soups & Stews';

export type GroceryAisle =
  | 'Produce'
  | 'Meat & Seafood'
  | 'Dairy & Eggs'
  | 'Bakery'
  | 'Pantry & Spices'
  | 'Frozen'
  | 'Drinks'
  | 'Other';

export interface Ingredient {
  id: string;
  name: string;
  amount: number | null;
  unit: string;
  notes?: string;
  raw?: string;
  aisle: GroceryAisle;
}

export interface RecipeStep {
  stepNumber: number;
  instruction: string;
  timerMinutes?: number | null;
}

export interface NutritionInfo {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MadePhoto {
  id: string;
  dataUrl: string;
  caption?: string;
  takenAt: number;
}

export interface Recipe {
  id: string;
  title: string;
  description: string;
  author: string;
  imageUrl: string;
  sourceUrl: string;
  sourcePlatform: SourcePlatform;
  category: RecipeCategory;
  tags: string[];
  prepTimeMinutes: number;
  cookTimeMinutes: number;
  servings: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  ingredients: Ingredient[];
  steps: RecipeStep[];
  nutrition?: NutritionInfo;
  folderIds: string[];
  isFavorite: boolean;
  isMade?: boolean;
  madeAt?: number | null;
  madePhotos?: MadePhoto[];
  rating?: number | null;
  cookCount: number;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface RecipeFolder {
  id: string;
  name: string;
  emoji: string;
  color: string;
  createdAt: number;
}

export interface GroceryItem {
  id: string;
  name: string;
  amount: number | null;
  unit: string;
  aisle: GroceryAisle;
  checked: boolean;
  recipeId?: string;
  recipeTitle?: string;
  createdAt: number;
}

export interface ExtractionResult {
  recipe: Omit<
    Recipe,
    | 'id'
    | 'folderIds'
    | 'isFavorite'
    | 'isMade'
    | 'madeAt'
    | 'madePhotos'
    | 'rating'
    | 'cookCount'
    | 'createdAt'
    | 'updatedAt'
  >;
  extractionMethod: 'gemini-ai' | 'json-ld' | 'heuristic';
  skippedNonRecipe?: boolean;
  skipReason?: string;
  warnings?: string[];
}

export interface ClippedPagePayload {
  url: string;
  title?: string;
  imageUrl?: string;
  jsonLd?: string;
  text?: string;
}

export const ALL_CATEGORIES: RecipeCategory[] = [
  'Foods',
  'Desserts',
  'Snacks',
  'Breakfast',
  'Drinks',
  'Salads & Sides',
  'Soups & Stews',
];

export const ALL_AISLES: GroceryAisle[] = [
  'Produce',
  'Meat & Seafood',
  'Dairy & Eggs',
  'Bakery',
  'Pantry & Spices',
  'Frozen',
  'Drinks',
  'Other',
];

export const CATEGORY_META: Record<
  RecipeCategory,
  { emoji: string; description: string; badgeClass: string }
> = {
  Foods: {
    emoji: '🍽️',
    description: 'Mains, dinners, pasta, bowls & savory meals',
    badgeClass: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  },
  Desserts: {
    emoji: '🍰',
    description: 'Cakes, cookies, brownies, pastries & sweet treats',
    badgeClass: 'bg-pink-100 text-pink-800 dark:bg-pink-950/60 dark:text-pink-300',
  },
  Snacks: {
    emoji: '🍿',
    description: 'Bites, dips, crispy snacks & appetizers',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
  Breakfast: {
    emoji: '🥞',
    description: 'Pancakes, eggs, oats, toast & brunch favorites',
    badgeClass: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300',
  },
  Drinks: {
    emoji: '🧋',
    description: 'Smoothies, matcha, coffee, mocktails & teas',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  },
  'Salads & Sides': {
    emoji: '🥗',
    description: 'Fresh salads, roasted veggies & side dishes',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  'Soups & Stews': {
    emoji: '🍜',
    description: 'Ramen, broths, curries, chili & cozy bowls',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  },
};

export const PLATFORM_META: Record<
  SourcePlatform,
  { label: string; shortLabel: string; colorClass: string }
> = {
  tiktok: {
    label: 'TikTok',
    shortLabel: 'TikTok',
    colorClass: 'bg-neutral-900 text-white dark:bg-neutral-800',
  },
  youtube: {
    label: 'YouTube',
    shortLabel: 'YouTube',
    colorClass: 'bg-red-600 text-white',
  },
  youtube_shorts: {
    label: 'YouTube Shorts',
    shortLabel: 'Shorts',
    colorClass: 'bg-red-500 text-white',
  },
  instagram: {
    label: 'Instagram Reels',
    shortLabel: 'Instagram',
    colorClass: 'bg-gradient-to-r from-fuchsia-600 to-orange-500 text-white',
  },
  website: {
    label: 'Website',
    shortLabel: 'Web',
    colorClass: 'bg-emerald-700 text-white',
  },
  manual: {
    label: 'Custom Recipe',
    shortLabel: 'Custom',
    colorClass: 'bg-stone-600 text-white',
  },
};
