import {
  GroceryAisle,
  Ingredient,
  RecipeCategory,
  SourcePlatform,
} from '@/types/recipe';

export function detectPlatform(url: string): SourcePlatform {
  const lower = url.toLowerCase().trim();
  if (!lower) return 'manual';
  if (
    lower.includes('tiktok.com') ||
    lower.includes('tiktokv.com') ||
    lower.includes('vm.tiktok') ||
    lower.includes('vt.tiktok')
  ) {
    return 'tiktok';
  }
  if (lower.includes('youtube.com/shorts/') || lower.includes('youtu.be/shorts/')) {
    return 'youtube_shorts';
  }
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) {
    return 'youtube';
  }
  if (lower.includes('instagram.com') || lower.includes('instagr.am')) {
    return 'instagram';
  }
  return 'website';
}

const CATEGORY_KEYWORDS: Record<RecipeCategory, string[]> = {
  Desserts: [
    'cake', 'cookie', 'cookies', 'brownie', 'brownies', 'tiramisu', 'cheesecake',
    'cupcake', 'muffin', 'pastry', 'pie', 'tart', 'pudding', 'mousse', 'ice cream',
    'gelato', 'sorbet', 'fudge', 'macaron', 'donut', 'doughnut', 'churro', 'creme brulee',
    'dessert', 'sweet', 'chocolate chip', 'cinnamon roll', 'baklava', 'truffle', 'cobbler',
    'crumble', 'panna cotta', 'flan', 'cannoli', 'shortcake', 'blondie', 'scone', 'ganache',
  ],
  Snacks: [
    'snack', 'dip', 'hummus', 'guacamole', 'salsa', 'nachos', 'popcorn', 'chips',
    'bites', 'energy ball', 'protein ball', 'crackers', 'pretzel', 'trail mix',
    'fries', 'mozzarella stick', 'wings', 'appetizer', 'finger food', 'bruschetta',
    'spring roll', 'dumpling', 'gyoza', 'empanada', 'crostini', 'quesadilla',
    'stuffed mushroom', 'deviled egg', 'crispy', 'crunchy', 'bite-sized', 'skewer',
  ],
  Breakfast: [
    'breakfast', 'brunch', 'pancake', 'waffle', 'french toast', 'omelette', 'omelet',
    'scrambled egg', 'eggs benedict', 'oatmeal', 'overnight oats', 'granola', 'chia pudding',
    'avocado toast', 'bagel', 'crepe', 'shakshuka', 'frittata', 'hash brown', 'breakfast burrito',
    'acai bowl', 'smoothie bowl', 'porridge',
  ],
  Drinks: [
    'drink', 'smoothie', 'latte', 'matcha', 'coffee', 'espresso', 'tea', 'boba',
    'milkshake', 'shake', 'lemonade', 'mocktail', 'cocktail', 'juice', 'agua fresca',
    'hot chocolate', 'cocoa', 'chai', 'frappe', 'refresher', 'sangria', 'margarita', 'mojito',
  ],
  'Salads & Sides': [
    'salad', 'coleslaw', 'slaw', 'side dish', 'roasted vegetables', 'garlic bread',
    'mashed potato', 'cornbread', 'tabbouleh', 'caprese', 'caesar', 'vinaigrette',
    'cucumber salad', 'pasta salad', 'potato salad', 'kimchi', 'pickled',
  ],
  'Soups & Stews': [
    'soup', 'stew', 'chili', 'ramen', 'pho', 'chowder', 'bisque', 'broth', 'gumbo',
    'minestrone', 'gazpacho', 'congee', 'laksa', 'tom yum', 'udon', 'noodle soup',
  ],
  Foods: [
    'chicken', 'beef', 'steak', 'salmon', 'shrimp', 'pork', 'tofu', 'pasta', 'spaghetti',
    'lasagna', 'risotto', 'curry', 'taco', 'tacos', 'burger', 'pizza', 'stir fry',
    'fried rice', 'biryani', 'bowl', 'sandwich', 'wrap', 'noodles', 'dinner', 'lunch',
    'main', 'entree', 'casserole', 'roast', 'grill', 'baked', 'alfredo', 'bolognese',
    'teriyaki', 'shawarma', 'kebab', 'gnocchi', 'ravioli', 'paella', 'mac and cheese',
  ],
};

export function autoCategorizeRecipe(
  title: string,
  description = '',
  ingredients: string[] = [],
  tags: string[] = [],
  rawCategory?: string
): RecipeCategory {
  const validCategories: RecipeCategory[] = [
    'Foods',
    'Desserts',
    'Snacks',
    'Breakfast',
    'Drinks',
    'Salads & Sides',
    'Soups & Stews',
  ];

  if (rawCategory) {
    const exact = validCategories.find(
      (c) => c.toLowerCase() === rawCategory.trim().toLowerCase()
    );
    if (exact) return exact;
  }

  const haystack = `${title} ${title} ${rawCategory || ''} ${tags.join(' ')} ${description} ${ingredients.join(' ')}`.toLowerCase();

  const scores: Record<RecipeCategory, number> = {
    Foods: 0,
    Desserts: 0,
    Snacks: 0,
    Breakfast: 0,
    Drinks: 0,
    'Salads & Sides': 0,
    'Soups & Stews': 0,
  };

  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS) as [RecipeCategory, string[]][]) {
    for (const word of words) {
      if (haystack.includes(word)) {
        // Higher weight if keyword appears directly in title
        scores[cat] += title.toLowerCase().includes(word) ? 3 : 1;
      }
    }
  }

  // Prioritize specific categories over generic "Foods" when tied or clearly indicated
  const priorityOrder: RecipeCategory[] = [
    'Desserts',
    'Drinks',
    'Breakfast',
    'Soups & Stews',
    'Salads & Sides',
    'Snacks',
    'Foods',
  ];

  let bestCategory: RecipeCategory = 'Foods';
  let bestScore = 0;

  for (const cat of priorityOrder) {
    if (scores[cat] > bestScore) {
      bestScore = scores[cat];
      bestCategory = cat;
    }
  }

  return bestCategory;
}

const AISLE_KEYWORDS: Record<GroceryAisle, string[]> = {
  Produce: [
    'onion', 'garlic', 'tomato', 'lettuce', 'spinach', 'kale', 'carrot', 'celery',
    'pepper', 'jalapeno', 'chili', 'cucumber', 'avocado', 'lemon', 'lime', 'orange',
    'apple', 'banana', 'berry', 'strawberry', 'blueberry', 'mango', 'herb', 'cilantro',
    'parsley', 'basil', 'mint', 'thyme', 'rosemary', 'ginger', 'potato', 'sweet potato',
    'broccoli', 'cauliflower', 'mushroom', 'zucchini', 'scallion', 'green onion', 'chive',
    'cabbage', 'corn', 'shallot', 'asparagus', 'eggplant', 'peach', 'pear', 'grape',
  ],
  'Meat & Seafood': [
    'chicken', 'beef', 'steak', 'pork', 'bacon', 'sausage', 'ham', 'turkey', 'lamb',
    'ground', 'salmon', 'shrimp', 'prawn', 'tuna', 'cod', 'tilapia', 'crab', 'lobster',
    'fish', 'scallop', 'prosciutto', 'chorizo', 'pepperoni', 'thigh', 'breast', 'ribeye',
  ],
  'Dairy & Eggs': [
    'milk', 'cream', 'heavy cream', 'half and half', 'butter', 'cheese', 'parmesan',
    'mozzarella', 'cheddar', 'feta', 'ricotta', 'mascarpone', 'cream cheese', 'yogurt',
    'greek yogurt', 'sour cream', 'egg', 'eggs', 'buttermilk', 'ghee', 'kefir', 'brie',
  ],
  Bakery: [
    'bread', 'baguette', 'sourdough', 'brioche', 'bun', 'roll', 'tortilla', 'pita',
    'naan', 'bagel', 'croissant', 'ladyfinger', 'biscuit', 'ciabatta', 'pizza dough',
    'puff pastry', 'pie crust', 'focaccia',
  ],
  Frozen: [
    'frozen', 'ice cream', 'sorbet', 'edamame', 'ice cube', 'peas',
  ],
  Drinks: [
    'coffee', 'espresso', 'matcha', 'tea', 'juice', 'soda', 'sparkling water', 'wine',
    'beer', 'oat milk', 'almond milk', 'coconut water', 'kombucha', 'syrup',
  ],
  'Pantry & Spices': [
    'flour', 'sugar', 'brown sugar', 'powdered sugar', 'salt', 'pepper', 'oil', 'olive oil',
    'sesame oil', 'vinegar', 'soy sauce', 'tamari', 'sriracha', 'gochujang', 'miso',
    'honey', 'maple syrup', 'vanilla', 'baking powder', 'baking soda', 'yeast', 'cocoa',
    'chocolate', 'pasta', 'spaghetti', 'noodle', 'rice', 'quinoa', 'oats', 'beans',
    'chickpea', 'lentil', 'broth', 'stock', 'tomato paste', 'marinara', 'coconut milk',
    'peanut butter', 'tahini', 'mustard', 'ketchup', 'mayo', 'mayonnaise', 'cumin',
    'paprika', 'cinnamon', 'nutmeg', 'oregano', 'chili flake', 'cayenne', 'turmeric',
    'garam masala', 'curry powder', 'cornstarch', 'breadcrumb', 'panko', 'nut', 'almond',
    'walnut', 'pecan', 'sesame', 'chia', 'raisin', 'caper', 'olive',
  ],
  Other: [],
};

export function detectAisle(ingredientName: string): GroceryAisle {
  const lower = ingredientName.toLowerCase();
  for (const [aisle, words] of Object.entries(AISLE_KEYWORDS) as [GroceryAisle, string[]][]) {
    if (aisle === 'Other') continue;
    if (words.some((w) => lower.includes(w))) {
      return aisle;
    }
  }
  return 'Other';
}

export function extractTimerMinutes(instruction: string): number | null {
  // Match patterns like "15 minutes", "10-12 mins", "1 hour", "1.5 hrs", "30 min"
  const hourMatch = instruction.match(/(\d+(?:\.\d+)?)\s*(?:-\s*\d+(?:\.\d+)?)?\s*(?:hours?|hrs?)\b/i);
  if (hourMatch) {
    const hrs = parseFloat(hourMatch[1]);
    if (!Number.isNaN(hrs) && hrs > 0 && hrs <= 24) {
      return Math.round(hrs * 60);
    }
  }
  const minMatch = instruction.match(/(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*(?:minutes?|mins?)\b/i);
  if (minMatch) {
    const low = parseFloat(minMatch[1]);
    const high = minMatch[2] ? parseFloat(minMatch[2]) : low;
    const val = Math.round((low + high) / 2);
    if (!Number.isNaN(val) && val > 0 && val <= 600) {
      return val;
    }
  }
  return null;
}

const FRACTION_MAP: Record<string, number> = {
  '¼': 0.25,
  '½': 0.5,
  '¾': 0.75,
  '⅓': 0.333,
  '⅔': 0.667,
  '⅛': 0.125,
  '⅜': 0.375,
  '⅝': 0.625,
  '⅞': 0.875,
};

const KNOWN_UNITS = new Set([
  'cup', 'cups', 'tbsp', 'tablespoon', 'tablespoons', 'tsp', 'teaspoon', 'teaspoons',
  'oz', 'ounce', 'ounces', 'lb', 'lbs', 'pound', 'pounds', 'g', 'gram', 'grams',
  'kg', 'kilogram', 'ml', 'milliliter', 'milliliters', 'l', 'liter', 'liters',
  'clove', 'cloves', 'slice', 'slices', 'piece', 'pieces', 'can', 'cans',
  'pinch', 'dash', 'bunch', 'sprig', 'sprigs', 'stalk', 'stalks', 'head', 'package',
  'pkg', 'stick', 'sticks', 'large', 'medium', 'small', 'scoop', 'scoops', 'handful',
]);

export function parseIngredientLine(rawLine: string, idx: number): Ingredient {
  let line = rawLine.replace(/^[\s•\-*–—·]+/, '').trim();
  for (const [glyph, num] of Object.entries(FRACTION_MAP)) {
    line = line.replace(new RegExp(`(\\d+)\\s*${glyph}`, 'g'), (_, whole) =>
      String(parseFloat(whole) + num)
    );
    line = line.replace(new RegExp(glyph, 'g'), String(num));
  }

  let amount: number | null = null;
  let unit = '';
  let name = line;

  // Match leading mixed number "1 1/2", fraction "3/4", range "1-2", or decimal "2.5"
  const qtyRegex = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?)\s+(.*)$/;
  const qtyMatch = line.match(qtyRegex);

  if (qtyMatch) {
    const rawQty = qtyMatch[1].trim();
    const rest = qtyMatch[2].trim();

    if (rawQty.includes(' ') && rawQty.includes('/')) {
      const [whole, frac] = rawQty.split(/\s+/);
      const [n, d] = frac.split('/').map(Number);
      amount = Number(whole) + (d ? n / d : 0);
    } else if (rawQty.includes('/')) {
      const [n, d] = rawQty.split('/').map(Number);
      amount = d ? n / d : null;
    } else if (/[-–]/.test(rawQty)) {
      const parts = rawQty.split(/[-–]/).map((p) => parseFloat(p.trim()));
      amount = parts[0] || null;
    } else {
      amount = parseFloat(rawQty);
    }

    const tokens = rest.split(/\s+/);
    const firstWord = tokens[0]?.replace(/[.,]/g, '').toLowerCase() || '';
    if (KNOWN_UNITS.has(firstWord) && tokens.length > 1) {
      unit = tokens[0].replace(/\.$/, '');
      name = tokens.slice(1).join(' ');
    } else {
      name = rest;
    }
  }

  // Extract parenthetical or comma notes
  let notes: string | undefined;
  const commaIdx = name.indexOf(',');
  if (commaIdx > 2 && commaIdx < name.length - 1) {
    notes = name.slice(commaIdx + 1).trim();
    name = name.slice(0, commaIdx).trim();
  }

  return {
    id: `ing-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    name: name || rawLine.trim(),
    amount: amount !== null && !Number.isNaN(amount) ? Math.round(amount * 100) / 100 : null,
    unit,
    notes,
    raw: rawLine.trim(),
    aisle: detectAisle(name || rawLine),
  };
}

export function formatScaledAmount(amount: number | null, scale = 1): string {
  if (amount === null || Number.isNaN(amount)) return '';
  const scaled = amount * scale;
  if (scaled <= 0) return '';

  const whole = Math.floor(scaled);
  const frac = scaled - whole;

  const fractions: [number, string][] = [
    [0, ''],
    [0.125, '⅛'],
    [0.25, '¼'],
    [0.333, '⅓'],
    [0.5, '½'],
    [0.667, '⅔'],
    [0.75, '¾'],
    [1, ''],
  ];

  let closest = fractions[0];
  let minDiff = Infinity;
  for (const f of fractions) {
    const diff = Math.abs(frac - f[0]);
    if (diff < minDiff) {
      minDiff = diff;
      closest = f;
    }
  }

  if (minDiff < 0.06) {
    if (closest[0] === 1) return String(whole + 1);
    if (closest[0] === 0) return whole > 0 ? String(whole) : String(Math.round(scaled * 10) / 10);
    return whole > 0 ? `${whole} ${closest[1]}` : closest[1];
  }

  return String(Math.round(scaled * 10) / 10);
}
