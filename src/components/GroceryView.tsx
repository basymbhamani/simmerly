'use client';

import React, { useMemo, useState } from 'react';
import { Check, Plus, ShoppingBasket, Trash2 } from 'lucide-react';
import { ALL_AISLES, GroceryAisle, GroceryItem } from '@/types/recipe';
import { formatScaledAmount, parseIngredientLine } from '@/lib/categorizer';
import { useApp } from '@/context/AppContext';

const AISLE_EMOJI: Record<GroceryAisle, string> = {
  Produce: '🥬',
  'Meat & Seafood': '🥩',
  'Dairy & Eggs': '🧀',
  Bakery: '🥖',
  'Pantry & Spices': '🫙',
  Frozen: '🧊',
  Drinks: '🥤',
  Other: '🛒',
};

export function GroceryView() {
  const {
    groceryItems,
    addManualGroceryItem,
    toggleGroceryItem,
    deleteGroceryItem,
    clearCheckedGrocery,
  } = useApp();

  const [newItemText, setNewItemText] = useState('');

  const grouped = useMemo(() => {
    const map: Record<GroceryAisle, GroceryItem[]> = {
      Produce: [],
      'Meat & Seafood': [],
      'Dairy & Eggs': [],
      Bakery: [],
      'Pantry & Spices': [],
      Frozen: [],
      Drinks: [],
      Other: [],
    };
    for (const item of groceryItems) {
      const aisle = map[item.aisle] ? item.aisle : 'Other';
      map[aisle].push(item);
    }
    return ALL_AISLES.map((aisle) => ({
      aisle,
      items: map[aisle].sort((a, b) => Number(a.checked) - Number(b.checked)),
    })).filter((g) => g.items.length > 0);
  }, [groceryItems]);

  const checkedCount = groceryItems.filter((i) => i.checked).length;
  const remainingCount = groceryItems.length - checkedCount;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemText.trim()) return;
    const parsed = parseIngredientLine(newItemText.trim(), 0);
    await addManualGroceryItem(parsed.name, parsed.amount, parsed.unit, parsed.aisle);
    setNewItemText('');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Grocery List
          </h1>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
            {remainingCount} remaining
          </p>
        </div>

        {checkedCount > 0 && (
          <button
            type="button"
            onClick={clearCheckedGrocery}
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear {checkedCount} Checked
          </button>
        )}
      </div>

      {/* Quick Add Input */}
      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          type="text"
          value={newItemText}
          onChange={(e) => setNewItemText(e.target.value)}
          placeholder="Add an item..."
          className="flex-1 rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition focus:border-simmerly-accent focus:ring-2 focus:ring-simmerly-accent/20 dark:border-stone-800 dark:bg-stone-900"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-2xl bg-simmerly-accent px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-simmerly-accentHover"
        >
          <Plus className="h-4 w-4" />
          <span>Add</span>
        </button>
      </form>

      {/* Empty State */}
      {groceryItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-stone-300 bg-white/70 px-6 py-16 text-center dark:border-stone-700 dark:bg-stone-900/50">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-simmerly-sage/15 text-simmerly-sage">
            <ShoppingBasket className="h-7 w-7" />
          </div>
          <h3 className="font-serif text-lg font-semibold text-stone-800 dark:text-stone-200">
            Your list is empty
          </h3>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Add ingredients from any recipe or type an item above.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(({ aisle, items }) => (
            <section
              key={aisle}
              className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-card dark:border-stone-800 dark:bg-stone-900"
            >
              <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50/80 px-5 py-3 dark:border-stone-800 dark:bg-stone-800/40">
                <h2 className="flex items-center gap-2 text-sm font-bold text-stone-800 dark:text-stone-100">
                  <span>{AISLE_EMOJI[aisle]}</span>
                  <span>{aisle}</span>
                </h2>
                <span className="rounded-full bg-stone-200/80 px-2.5 py-0.5 text-xs font-semibold text-stone-600 dark:bg-stone-700 dark:text-stone-300">
                  {items.filter((i) => !i.checked).length}/{items.length}
                </span>
              </div>

              <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                {items.map((item) => {
                  const qty = formatScaledAmount(item.amount, 1);
                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-stone-50/70 dark:hover:bg-stone-800/40"
                    >
                      <button
                        type="button"
                        onClick={() => toggleGroceryItem(item.id)}
                        className="flex flex-1 items-center gap-3 text-left"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                            item.checked
                              ? 'border-simmerly-sage bg-simmerly-sage text-white'
                              : 'border-stone-300 dark:border-stone-600'
                          }`}
                        >
                          {item.checked && <Check className="h-3.5 w-3.5" />}
                        </span>
                        <div className={item.checked ? 'opacity-45 line-through' : ''}>
                          <p className="text-sm font-medium text-stone-900 dark:text-stone-100">
                            {qty || item.unit ? (
                              <strong className="font-semibold text-simmerly-accent">
                                {qty} {item.unit}{' '}
                              </strong>
                            ) : null}
                            {item.name}
                          </p>
                          {item.recipeTitle && (
                            <p className="text-[11px] text-stone-400">From {item.recipeTitle}</p>
                          )}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => deleteGroceryItem(item.id)}
                        className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-red-500 dark:hover:bg-stone-800"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
