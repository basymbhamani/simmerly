import { Recipe, RecipeFolder } from '@/types/recipe';

export const DEFAULT_FOLDERS: RecipeFolder[] = [
  {
    id: 'folder-weeknight',
    name: 'Weeknight Dinners',
    emoji: '⚡',
    color: '#E85D2A',
    createdAt: Date.now() - 86400000 * 5,
  },
  {
    id: 'folder-sweet',
    name: 'Sweet Cravings',
    emoji: '🍪',
    color: '#DB2777',
    createdAt: Date.now() - 86400000 * 4,
  },
  {
    id: 'folder-viral',
    name: 'Viral Social Saves',
    emoji: '🔥',
    color: '#7C3AED',
    createdAt: Date.now() - 86400000 * 3,
  },
];

export const SAMPLE_RECIPES: Recipe[] = [
  {
    id: 'sample-spicy-vodka-rigatoni',
    title: 'Creamy Spicy Vodka Rigatoni',
    description:
      'Rich caramelized tomato paste, Calabrian chili heat, silky heavy cream, and glossy pasta water coating every ridge of al dente rigatoni.',
    author: '@chefmarco',
    imageUrl:
      'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=900&q=80',
    sourceUrl: 'https://www.tiktok.com/@chefmarco/video/7349281749281',
    sourcePlatform: 'tiktok',
    category: 'Foods',
    tags: ['Pasta', 'Spicy', 'Quick (<30m)', 'Viral'],
    prepTimeMinutes: 8,
    cookTimeMinutes: 18,
    servings: 4,
    difficulty: 'Easy',
    ingredients: [
      { id: 'r1-1', name: 'Rigatoni pasta', amount: 1, unit: 'lb', aisle: 'Pantry & Spices' },
      { id: 'r1-2', name: 'Olive oil', amount: 2, unit: 'tbsp', aisle: 'Pantry & Spices' },
      { id: 'r1-3', name: 'Shallots', amount: 2, unit: 'medium', notes: 'finely diced', aisle: 'Produce' },
      { id: 'r1-4', name: 'Garlic cloves', amount: 4, unit: 'cloves', notes: 'minced', aisle: 'Produce' },
      { id: 'r1-5', name: 'Double-concentrated tomato paste', amount: 4, unit: 'tbsp', aisle: 'Pantry & Spices' },
      { id: 'r1-6', name: 'Calabrian chili paste or red pepper flakes', amount: 1.5, unit: 'tsp', aisle: 'Pantry & Spices' },
      { id: 'r1-7', name: 'Heavy cream', amount: 0.75, unit: 'cup', aisle: 'Dairy & Eggs' },
      { id: 'r1-8', name: 'Parmigiano-Reggiano', amount: 0.75, unit: 'cup', notes: 'freshly grated', aisle: 'Dairy & Eggs' },
      { id: 'r1-9', name: 'Unsalted butter', amount: 2, unit: 'tbsp', aisle: 'Dairy & Eggs' },
      { id: 'r1-10', name: 'Fresh basil leaves', amount: 0.25, unit: 'cup', notes: 'for garnish', aisle: 'Produce' },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction:
          'Bring a large pot of generously salted water to a rolling boil. Cook rigatoni for 10 minutes until just shy of al dente, reserving 1 cup of starchy pasta water before draining.',
        timerMinutes: 10,
      },
      {
        stepNumber: 2,
        instruction:
          'Warm olive oil in a wide skillet over medium heat. Add diced shallots and garlic, cooking for 3 minutes until soft and fragrant without browning.',
        timerMinutes: 3,
      },
      {
        stepNumber: 3,
        instruction:
          'Stir in the tomato paste and chili paste. Cook over medium-low heat for 4 minutes, stirring constantly, until the paste darkens to a deep brick red.',
        timerMinutes: 4,
      },
      {
        stepNumber: 4,
        instruction:
          'Lower the heat and slowly whisk in heavy cream and 1/2 cup of reserved pasta water until velvety smooth.',
        timerMinutes: null,
      },
      {
        stepNumber: 5,
        instruction:
          'Toss in the cooked rigatoni, cold butter, and grated Parmigiano-Reggiano. Stir vigorously for 1 minute, adding splashes of pasta water until glossy. Top with fresh basil and serve immediately.',
        timerMinutes: 1,
      },
    ],
    nutrition: { calories: 590, protein: 21, carbs: 74, fat: 24 },
    folderIds: ['folder-weeknight', 'folder-viral'],
    isFavorite: true,
    isMade: true,
    madeAt: Date.now() - 86400000 * 2,
    madePhotos: [],
    cookCount: 4,
    createdAt: Date.now() - 86400000 * 4,
    updatedAt: Date.now() - 86400000 * 4,
  },
  {
    id: 'sample-brown-butter-cookies',
    title: 'Chewy Brown Butter Chocolate Chip Cookies',
    description:
      'Crisp caramelized edges, gooey espresso-kissed centers, dark chocolate puddles, and flaky sea salt on top.',
    author: 'Sally Bakes',
    imageUrl:
      'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?auto=format&fit=crop&w=900&q=80',
    sourceUrl: 'https://www.instagram.com/reel/C8x9LmNoPqR/',
    sourcePlatform: 'instagram',
    category: 'Desserts',
    tags: ['Baking', 'Cookies', 'Chocolate', 'Sweet'],
    prepTimeMinutes: 15,
    cookTimeMinutes: 12,
    servings: 16,
    difficulty: 'Easy',
    ingredients: [
      { id: 'r2-1', name: 'Unsalted butter', amount: 1, unit: 'cup', aisle: 'Dairy & Eggs' },
      { id: 'r2-2', name: 'Dark brown sugar', amount: 1, unit: 'cup', notes: 'packed', aisle: 'Pantry & Spices' },
      { id: 'r2-3', name: 'Granulated white sugar', amount: 0.5, unit: 'cup', aisle: 'Pantry & Spices' },
      { id: 'r2-4', name: 'Large eggs', amount: 2, unit: 'large', notes: 'room temperature', aisle: 'Dairy & Eggs' },
      { id: 'r2-5', name: 'Pure vanilla extract', amount: 2, unit: 'tsp', aisle: 'Pantry & Spices' },
      { id: 'r2-6', name: 'All-purpose flour', amount: 2.25, unit: 'cups', aisle: 'Pantry & Spices' },
      { id: 'r2-7', name: 'Baking soda', amount: 1, unit: 'tsp', aisle: 'Pantry & Spices' },
      { id: 'r2-8', name: 'Dark chocolate bar', amount: 8, unit: 'oz', notes: 'roughly chopped', aisle: 'Pantry & Spices' },
      { id: 'r2-9', name: 'Flaky sea salt', amount: 1, unit: 'tsp', aisle: 'Pantry & Spices' },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction:
          'Melt butter in a light-colored saucepan over medium heat, swirling continuously for 5 minutes until golden brown milk solids form and it smells nutty. Pour into a mixing bowl and cool for 10 minutes.',
        timerMinutes: 5,
      },
      {
        stepNumber: 2,
        instruction:
          'Whisk brown sugar and white sugar into the cooled brown butter until glossy. Beat in eggs one at a time, then stir in vanilla extract.',
        timerMinutes: null,
      },
      {
        stepNumber: 3,
        instruction:
          'Fold in flour, baking soda, and 1/2 tsp salt until just combined. Fold in chopped dark chocolate chunks.',
        timerMinutes: null,
      },
      {
        stepNumber: 4,
        instruction:
          'Scoop 3-tablespoon dough balls onto a parchment-lined baking sheet. Chill in the fridge for 20 minutes while preheating the oven to 350°F (175°C).',
        timerMinutes: 20,
      },
      {
        stepNumber: 5,
        instruction:
          'Bake for 11 minutes until edges are golden brown and centers still look slightly soft. Sprinkle with flaky sea salt and cool on the pan for 5 minutes.',
        timerMinutes: 11,
      },
    ],
    nutrition: { calories: 285, protein: 3, carbs: 34, fat: 15 },
    folderIds: ['folder-sweet', 'folder-viral'],
    isFavorite: true,
    isMade: true,
    madeAt: Date.now() - 86400000 * 1,
    madePhotos: [],
    cookCount: 7,
    createdAt: Date.now() - 86400000 * 3,
    updatedAt: Date.now() - 86400000 * 3,
  },
  {
    id: 'sample-crispy-parmesan-potatoes',
    title: 'Crispy Smashed Garlic Parmesan Potatoes',
    description:
      'Ultra-crunchy golden smashed baby potatoes brushed with roasted garlic herb butter and dusted in salty parmesan—the ultimate snack.',
    author: 'Kitchen Shorts',
    imageUrl:
      'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=900&q=80',
    sourceUrl: 'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    sourcePlatform: 'youtube_shorts',
    category: 'Snacks',
    tags: ['Crispy', 'Vegetarian', 'Air Fryer / Oven', 'Party Snack'],
    prepTimeMinutes: 10,
    cookTimeMinutes: 30,
    servings: 4,
    difficulty: 'Easy',
    ingredients: [
      { id: 'r3-1', name: 'Baby Yukon gold potatoes', amount: 1.5, unit: 'lbs', aisle: 'Produce' },
      { id: 'r3-2', name: 'Olive oil', amount: 3, unit: 'tbsp', aisle: 'Pantry & Spices' },
      { id: 'r3-3', name: 'Unsalted butter', amount: 2, unit: 'tbsp', notes: 'melted', aisle: 'Dairy & Eggs' },
      { id: 'r3-4', name: 'Garlic powder', amount: 1, unit: 'tsp', aisle: 'Pantry & Spices' },
      { id: 'r3-5', name: 'Grated Parmesan cheese', amount: 0.5, unit: 'cup', aisle: 'Dairy & Eggs' },
      { id: 'r3-6', name: 'Fresh chives', amount: 2, unit: 'tbsp', notes: 'finely sliced', aisle: 'Produce' },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction:
          'Place baby potatoes in a pot of salted water and boil for 15 minutes until fork-tender. Drain well and let steam dry for 3 minutes.',
        timerMinutes: 15,
      },
      {
        stepNumber: 2,
        instruction:
          'Preheat oven to 425°F (220°C). Arrange potatoes on an oiled baking sheet and firmly smash each one flat with the bottom of a drinking glass.',
        timerMinutes: null,
      },
      {
        stepNumber: 3,
        instruction:
          'Brush generously with olive oil, melted butter, garlic powder, salt, and black pepper. Roast for 22 minutes until deeply golden and crispy around the edges.',
        timerMinutes: 22,
      },
      {
        stepNumber: 4,
        instruction:
          'Scatter Parmesan cheese over the potatoes and return to the oven for 3 minutes until melted and lacy. Top with fresh chives and serve hot with sour cream dip.',
        timerMinutes: 3,
      },
    ],
    nutrition: { calories: 310, protein: 9, carbs: 32, fat: 17 },
    folderIds: ['folder-viral'],
    isFavorite: false,
    isMade: false,
    madeAt: null,
    madePhotos: [],
    cookCount: 0,
    createdAt: Date.now() - 86400000 * 2,
    updatedAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'sample-honey-garlic-salmon-bowl',
    title: 'Crispy Honey Garlic Salmon Rice Bowl',
    description:
      'Seared glazed salmon bites over warm jasmine rice with crunchy cucumbers, avocado slices, spicy mayo, and toasted sesame.',
    author: 'Serious Kitchen',
    imageUrl:
      'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=900&q=80',
    sourceUrl: 'https://www.youtube.com/watch?v=9bZkp7q19f0',
    sourcePlatform: 'youtube',
    category: 'Foods',
    tags: ['High Protein', 'Quick (<30m)', 'Seafood', 'Meal Prep'],
    prepTimeMinutes: 10,
    cookTimeMinutes: 12,
    servings: 2,
    difficulty: 'Easy',
    ingredients: [
      { id: 'r4-1', name: 'Salmon fillets', amount: 12, unit: 'oz', notes: 'cut into 1-inch cubes', aisle: 'Meat & Seafood' },
      { id: 'r4-2', name: 'Cooked jasmine rice', amount: 2, unit: 'cups', aisle: 'Pantry & Spices' },
      { id: 'r4-3', name: 'Soy sauce', amount: 3, unit: 'tbsp', aisle: 'Pantry & Spices' },
      { id: 'r4-4', name: 'Honey', amount: 2, unit: 'tbsp', aisle: 'Pantry & Spices' },
      { id: 'r4-5', name: 'Garlic cloves', amount: 3, unit: 'cloves', notes: 'minced', aisle: 'Produce' },
      { id: 'r4-6', name: 'Persian cucumbers', amount: 2, unit: 'medium', notes: 'thinly sliced', aisle: 'Produce' },
      { id: 'r4-7', name: 'Ripe avocado', amount: 1, unit: 'medium', notes: 'sliced', aisle: 'Produce' },
      { id: 'r4-8', name: 'Sriracha mayo', amount: 2, unit: 'tbsp', aisle: 'Pantry & Spices' },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction:
          'Pat salmon cubes completely dry and season with salt, pepper, and paprika. Whisk soy sauce, honey, minced garlic, and a squeeze of lime in a small bowl.',
        timerMinutes: null,
      },
      {
        stepNumber: 2,
        instruction:
          'Heat 1 tablespoon oil in a nonstick skillet over medium-high heat. Sear salmon cubes for 4 minutes, turning once, until golden and crisp on the outside.',
        timerMinutes: 4,
      },
      {
        stepNumber: 3,
        instruction:
          'Pour the honey-garlic sauce into the skillet and simmer for 2 minutes until sticky and caramelized around every piece of salmon.',
        timerMinutes: 2,
      },
      {
        stepNumber: 4,
        instruction:
          'Assemble warm jasmine rice in bowls, pile on the glazed salmon, cucumbers, and avocado, and finish with a drizzle of sriracha mayo and sesame seeds.',
        timerMinutes: null,
      },
    ],
    nutrition: { calories: 640, protein: 39, carbs: 58, fat: 28 },
    folderIds: ['folder-weeknight'],
    isFavorite: true,
    isMade: true,
    madeAt: Date.now() - 86400000 * 3,
    madePhotos: [],
    cookCount: 5,
    createdAt: Date.now() - 86400000 * 1.5,
    updatedAt: Date.now() - 86400000 * 1.5,
  },
  {
    id: 'sample-strawberry-matcha-latte',
    title: 'Iced Strawberry Cloud Matcha Latte',
    description:
      'Sweet homemade strawberry jam layered under creamy cold oat milk and vibrant ceremonial whisked matcha.',
    author: 'Matcha Studio',
    imageUrl:
      'https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=900&q=80',
    sourceUrl: 'https://www.seriouseats.com/iced-strawberry-matcha-latte',
    sourcePlatform: 'website',
    category: 'Drinks',
    tags: ['Matcha', 'Refreshing', '5-Minute', 'Cafe Style'],
    prepTimeMinutes: 5,
    cookTimeMinutes: 3,
    servings: 1,
    difficulty: 'Easy',
    ingredients: [
      { id: 'r5-1', name: 'Fresh strawberries', amount: 0.5, unit: 'cup', notes: 'finely diced', aisle: 'Produce' },
      { id: 'r5-2', name: 'Maple syrup or sugar', amount: 1.5, unit: 'tsp', aisle: 'Pantry & Spices' },
      { id: 'r5-3', name: 'Ceremonial matcha powder', amount: 1.5, unit: 'tsp', aisle: 'Drinks' },
      { id: 'r5-4', name: 'Warm water (175°F)', amount: 2, unit: 'oz', aisle: 'Drinks' },
      { id: 'r5-5', name: 'Cold oat milk', amount: 0.75, unit: 'cup', aisle: 'Drinks' },
      { id: 'r5-6', name: 'Ice cubes', amount: 1, unit: 'cup', aisle: 'Frozen' },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction:
          'Mash diced strawberries with maple syrup in a small saucepan or bowl (simmer 3 minutes for jammy texture, or muddle fresh for bright flavor). Spoon into the bottom of a tall glass.',
        timerMinutes: 3,
      },
      {
        stepNumber: 2,
        instruction:
          'Fill the glass with ice cubes and slowly pour cold oat milk over the strawberry layer.',
        timerMinutes: null,
      },
      {
        stepNumber: 3,
        instruction:
          'Sift matcha powder into a bowl, add warm water, and whisk briskly in a W-motion for 1 minute until frothy with microfoam. Pour gently over the milk and enjoy.',
        timerMinutes: 1,
      },
    ],
    nutrition: { calories: 165, protein: 3, carbs: 26, fat: 5 },
    folderIds: ['folder-sweet'],
    isFavorite: false,
    isMade: false,
    madeAt: null,
    madePhotos: [],
    cookCount: 0,
    createdAt: Date.now() - 86400000,
    updatedAt: Date.now() - 86400000,
  },
  {
    id: 'sample-no-bake-tiramisu',
    title: '10-Minute Classic Mascarpone Tiramisu',
    description:
      'Espresso-soaked ladyfingers layered with cloud-like whipped mascarpone cream and a thick dusting of Dutch-process cocoa.',
    author: 'Nonna Kitchen',
    imageUrl:
      'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=900&q=80',
    sourceUrl: 'https://www.allrecipes.com/recipe/classic-tiramisu/',
    sourcePlatform: 'website',
    category: 'Desserts',
    tags: ['No-Bake', 'Italian', 'Coffee', 'Make Ahead'],
    prepTimeMinutes: 15,
    cookTimeMinutes: 0,
    servings: 6,
    difficulty: 'Easy',
    ingredients: [
      { id: 'r6-1', name: 'Mascarpone cheese', amount: 8, unit: 'oz', notes: 'cold', aisle: 'Dairy & Eggs' },
      { id: 'r6-2', name: 'Heavy whipping cream', amount: 1, unit: 'cup', notes: 'chilled', aisle: 'Dairy & Eggs' },
      { id: 'r6-3', name: 'Powdered sugar', amount: 0.33, unit: 'cup', aisle: 'Pantry & Spices' },
      { id: 'r6-4', name: 'Brewed strong espresso', amount: 1, unit: 'cup', notes: 'cooled', aisle: 'Drinks' },
      { id: 'r6-5', name: 'Ladyfinger biscuits', amount: 24, unit: 'pieces', aisle: 'Bakery' },
      { id: 'r6-6', name: 'Unsweetened cocoa powder', amount: 2, unit: 'tbsp', aisle: 'Pantry & Spices' },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction:
          'Beat cold heavy cream and powdered sugar for 3 minutes until medium-stiff peaks form. Gently fold in mascarpone cheese and a splash of vanilla until smooth.',
        timerMinutes: 3,
      },
      {
        stepNumber: 2,
        instruction:
          'Quickly dip each ladyfinger into cooled espresso for 1 second per side and arrange in a single tight layer inside an 8x8 dish.',
        timerMinutes: null,
      },
      {
        stepNumber: 3,
        instruction:
          'Spread half of the mascarpone cream evenly over the ladyfingers. Repeat with a second dipped layer and remaining cream.',
        timerMinutes: null,
      },
      {
        stepNumber: 4,
        instruction:
          'Chill in the refrigerator for at least 120 minutes (2 hours) to set. Dust generously with cocoa powder right before slicing.',
        timerMinutes: 120,
      },
    ],
    nutrition: { calories: 380, protein: 7, carbs: 35, fat: 24 },
    folderIds: ['folder-sweet'],
    isFavorite: true,
    isMade: false,
    madeAt: null,
    madePhotos: [],
    cookCount: 0,
    createdAt: Date.now() - 43200000,
    updatedAt: Date.now() - 43200000,
  },
];
