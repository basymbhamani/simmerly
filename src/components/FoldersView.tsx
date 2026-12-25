'use client';

import React, { useState } from 'react';
import { FolderPlus, Trash2 } from 'lucide-react';
import { useApp } from '@/context/AppContext';

interface FoldersViewProps {
  onOpenFolder: (folderId: string) => void;
}

const EMOJI_CHOICES = ['⚡', '🍪', '🔥', '🥗', '🍝', '🌮', '🥐', '🍜', '🎉', '💪', '❤️', '🥑'];
const COLOR_CHOICES = ['#E85D2A', '#DB2777', '#7C3AED', '#059669', '#D97706', '#2563EB'];

export function FoldersView({ onOpenFolder }: FoldersViewProps) {
  const { folders, recipes, createFolder, deleteFolder } = useApp();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🍳');
  const [color, setColor] = useState('#E85D2A');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await createFolder(name, emoji, color);
    setName('');
    setCreating(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
          Cookbooks
        </h1>

        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-full bg-simmerly-accent px-4 py-2 text-xs font-semibold text-white hover:bg-simmerly-accentHover"
        >
          <FolderPlus className="h-4 w-4" />
          <span>New</span>
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleCreate}
          className="animate-fade-up space-y-4 rounded-3xl border border-stone-200 bg-white p-5 shadow-card dark:border-stone-800 dark:bg-stone-900"
        >
          <h3 className="font-serif text-lg font-semibold">Create New Folder</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-500">
                Folder Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. High-Protein Meal Prep"
                className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-sm dark:border-stone-700 dark:bg-stone-800"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-500">Icon</label>
              <div className="flex flex-wrap gap-1.5">
                {EMOJI_CHOICES.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setEmoji(em)}
                    className={`flex h-9 w-9 items-center justify-center rounded-xl border text-lg transition ${
                      emoji === em
                        ? 'border-simmerly-accent bg-orange-50 dark:bg-orange-950/40'
                        : 'border-stone-200 dark:border-stone-700'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-stone-500">Accent:</span>
              {COLOR_CHOICES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  style={{ backgroundColor: c }}
                  className={`h-6 w-6 rounded-full transition ${
                    color === c ? 'ring-2 ring-stone-900 ring-offset-2 dark:ring-white' : ''
                  }`}
                />
              ))}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100 dark:text-stone-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-simmerly-accent px-5 py-2 text-xs font-semibold text-white hover:bg-simmerly-accentHover"
              >
                Create Folder
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {folders.map((folder) => {
          const folderRecipes = recipes.filter((r) => r.folderIds.includes(folder.id));
          const previews = folderRecipes.slice(0, 3);

          return (
            <div
              key={folder.id}
              onClick={() => onOpenFolder(folder.id)}
              className="group relative cursor-pointer overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-card transition hover:-translate-y-0.5 hover:shadow-cardHover dark:border-stone-800 dark:bg-stone-900"
            >
              {/* Photo Collage */}
              <div className="grid h-40 grid-cols-3 gap-0.5 bg-stone-100 dark:bg-stone-800">
                {previews.length > 0 ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previews[0].imageUrl}
                      alt={previews[0].title}
                      className={`h-full w-full object-cover ${
                        previews.length === 1 ? 'col-span-3' : 'col-span-2'
                      }`}
                    />
                    {previews.length > 1 && (
                      <div className="grid grid-rows-2 gap-0.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={previews[1].imageUrl}
                          alt={previews[1].title}
                          className="h-full w-full object-cover"
                        />
                        {previews[2] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={previews[2].imageUrl}
                            alt={previews[2].title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex items-center justify-center bg-stone-200 text-2xl dark:bg-stone-700">
                            {folder.emoji}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div
                    className="col-span-3 flex items-center justify-center text-4xl"
                    style={{ backgroundColor: `${folder.color}18` }}
                  >
                    {folder.emoji}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between p-4">
                <div className="min-w-0">
                  <h3 className="flex items-center gap-2 truncate font-serif text-lg font-semibold text-stone-900 group-hover:text-simmerly-accent dark:text-stone-100">
                    <span>{folder.emoji}</span>
                    <span className="truncate">{folder.name}</span>
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {folderRecipes.length} recipe{folderRecipes.length === 1 ? '' : 's'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteFolder(folder.id);
                  }}
                  className="rounded-xl p-2 text-stone-400 opacity-0 transition hover:bg-red-50 hover:text-red-500 group-hover:opacity-100 dark:hover:bg-stone-800"
                  aria-label="Delete folder"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
