'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  checkGoogleRedirectResult,
  FirebaseWebConfig,
  getFirebaseAuth,
  hasValidFirebaseConfig,
  initFirebaseClient,
  isFirebaseConfigured,
  isNativeAndroidApp,
  signInWithGoogleAccount,
  signInWithGoogleTokens,
  signOutGoogleAccount,
} from '@/lib/firebase';
import {
  deleteCloudFolder,
  deleteCloudGroceryItem,
  deleteCloudRecipe,
  deleteManyCloudGroceryItems,
  loadLocalFolders,
  loadLocalGrocery,
  loadLocalRecipes,
  saveLocalFolders,
  saveLocalGrocery,
  saveLocalRecipes,
  subscribeUserFolders,
  subscribeUserGrocery,
  subscribeUserRecipes,
  syncLocalToCloud,
  upsertCloudFolder,
  upsertCloudGroceryItem,
  upsertCloudRecipe,
  upsertManyCloudGroceryItems,
} from '@/lib/storage';
import {
  ClippedPagePayload,
  GroceryAisle,
  GroceryItem,
  Ingredient,
  MadePhoto,
  Recipe,
  RecipeFolder,
} from '@/types/recipe';
import { detectAisle } from '@/lib/categorizer';
import { convertIngredientMeasurement, UnitSystem } from '@/lib/units';

interface AppContextValue {
  user: User | null;
  authLoading: boolean;
  recipesLoading: boolean;
  firebaseReady: boolean;
  recipes: Recipe[];
  folders: RecipeFolder[];
  groceryItems: GroceryItem[];
  darkMode: boolean;
  unitSystem: UnitSystem;
  apiBaseUrl: string;
  needsServerSetup: boolean;
  connectServer: (serverUrl: string) => Promise<void>;
  disconnectServer: () => Promise<void>;
  useOfflineMode: () => void;
  incomingSharedUrl: string | null;
  clearIncomingSharedUrl: () => void;
  incomingClippedPage: ClippedPagePayload | null;
  clearIncomingClippedPage: () => void;
  toggleDarkMode: () => void;
  setUnitSystem: (system: UnitSystem) => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  saveRecipe: (
    recipeData: Omit<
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
    >,
    folderIds?: string[]
  ) => Promise<Recipe>;
  updateRecipe: (recipe: Recipe) => Promise<void>;
  deleteRecipe: (recipeId: string) => Promise<void>;
  toggleFavorite: (recipeId: string) => Promise<void>;
  toggleMade: (recipeId: string) => Promise<void>;
  addMadePhoto: (recipeId: string, dataUrl: string, caption?: string) => Promise<void>;
  removeMadePhoto: (recipeId: string, photoId: string) => Promise<void>;
  incrementCookCount: (recipeId: string) => Promise<void>;
  toggleRecipeInFolder: (recipeId: string, folderId: string) => Promise<void>;
  createFolder: (name: string, emoji: string, color: string) => Promise<RecipeFolder>;
  deleteFolder: (folderId: string) => Promise<void>;
  addIngredientsToGrocery: (
    ingredients: Ingredient[],
    scale: number,
    recipeId: string,
    recipeTitle: string,
    targetUnitSystem?: UnitSystem
  ) => Promise<number>;
  addManualGroceryItem: (name: string, amount: number | null, unit: string, aisle?: GroceryAisle) => Promise<void>;
  toggleGroceryItem: (itemId: string) => Promise<void>;
  deleteGroceryItem: (itemId: string) => Promise<void>;
  clearCheckedGrocery: () => Promise<void>;
  syncDemoRecipesToCloud: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isFirebaseConfigured);
  const [firebaseReady, setFirebaseReady] = useState<boolean>(isFirebaseConfigured);
  const [firebaseVersion, setFirebaseVersion] = useState<number>(0);
  const [recipesLoading, setRecipesLoading] = useState<boolean>(true);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [folders, setFolders] = useState<RecipeFolder[]>([]);
  const [groceryItems, setGroceryItems] = useState<GroceryItem[]>([]);
  const [darkMode, setDarkMode] = useState(false);
  const [unitSystem, setUnitSystemState] = useState<UnitSystem>('original');
  const [apiBaseUrl, setApiBaseUrlState] = useState<string>(
    (process.env.NEXT_PUBLIC_API_BASE_URL || '').trim().replace(/\/+$/, '')
  );
  const [needsServerSetup, setNeedsServerSetup] = useState<boolean>(false);
  const [incomingSharedUrl, setIncomingSharedUrl] = useState<string | null>(null);
  const [incomingClippedPage, setIncomingClippedPage] = useState<ClippedPagePayload | null>(null);

  // Hydrate theme, universal APK server connection, & native event listeners
  useEffect(() => {
    const savedTheme = localStorage.getItem('simmerly_theme');
    if (savedTheme === 'dark') {
      setDarkMode(true);
      document.documentElement.classList.add('dark');
    }
    const savedUnits = localStorage.getItem('simmerly_unit_system');
    if (
      savedUnits === 'original' ||
      savedUnits === 'us' ||
      savedUnits === 'metric' ||
      savedUnits === 'grams'
    ) {
      setUnitSystemState(savedUnits);
    }

    const bakedBase = (process.env.NEXT_PUBLIC_API_BASE_URL || '').trim().replace(/\/+$/, '');
    const savedServerUrl = (localStorage.getItem('simmerly_server_url') || '')
      .trim()
      .replace(/\/+$/, '');
    const offlineChosen = localStorage.getItem('simmerly_offline_mode') === '1';

    if (!bakedBase && savedServerUrl) {
      setApiBaseUrlState(savedServerUrl);
      // Silently refresh Firebase web config from the connected Simmerly server
      fetch(`${savedServerUrl}/api/config`)
        .then((r) => (r.ok ? r.json() : null))
        .then(async (data) => {
          if (data?.firebase && hasValidFirebaseConfig(data.firebase)) {
            localStorage.setItem('simmerly_firebase_config', JSON.stringify(data.firebase));
            const ok = await initFirebaseClient(data.firebase);
            if (ok) {
              setFirebaseReady(true);
              setFirebaseVersion((v) => v + 1);
            }
          }
        })
        .catch(() => {
          // Offline — cached Firebase config already loaded on boot
        });
    } else if (isNativeAndroidApp() && !bakedBase && !savedServerUrl && !offlineChosen) {
      setNeedsServerSetup(true);
      setAuthLoading(false);
      setRecipesLoading(false);
    }

    // Check URL query parameter (?importUrl=...) from Android Share Sheet or deep links
    const params = new URLSearchParams(window.location.search);
    const shared = params.get('importUrl') || params.get('url') || params.get('text');
    if (shared) {
      const urlMatch = shared.match(/https?:\/\/[^\s]+/);
      if (urlMatch) {
        setIncomingSharedUrl(urlMatch[0]);
        window.history.replaceState({}, '', window.location.pathname);
      }
    }

    // Listen for Android Capacitor Share Intent custom event injected by MainActivity.java
    const acceptSharedPayload = (raw: string) => {
      if (!raw || !raw.trim()) return;
      const match = raw.match(/https?:\/\/[^\s]+/);
      setIncomingSharedUrl(match ? match[0] : raw.trim());
    };

    const onNativeShare = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (typeof detail === 'string') acceptSharedPayload(detail);
    };
    window.addEventListener('simmerly:share-url', onNativeShare);

    // Pull any pending share stored natively in MainActivity (handles cold starts reliably)
    const nativeBridge = (
      window as unknown as {
        SimmerlyNative?: {
          consumePendingShare?: () => string;
          consumePendingAuth?: () => string;
          consumePendingClip?: () => string;
        };
      }
    ).SimmerlyNative;

    // Listen for clipped webpage payloads from Desktop Chrome Clipper or Android In-App Browser
    const acceptClippedPayload = (raw: unknown) => {
      try {
        const parsed =
          typeof raw === 'string'
            ? (JSON.parse(raw) as ClippedPagePayload)
            : (raw as ClippedPagePayload);
        if (parsed && (parsed.url || parsed.text || parsed.jsonLd)) {
          delete (window as unknown as { __SIMMERLY_PENDING_CLIP__?: unknown })
            .__SIMMERLY_PENDING_CLIP__;
          try {
            sessionStorage.removeItem('simmerly_pending_clip');
          } catch {
            // Ignore storage errors
          }
          setIncomingClippedPage(parsed);
        }
      } catch {
        // Ignore invalid payload
      }
    };

    const onClipPage = (e: Event) => {
      acceptClippedPayload((e as CustomEvent).detail);
    };
    window.addEventListener('simmerly:clip-page', onClipPage);

    const onClipMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data && typeof e.data === 'object' && e.data.type === 'SIMMERLY_CLIP_PAGE') {
        acceptClippedPayload(e.data.payload);
      }
    };
    window.addEventListener('message', onClipMessage);

    (window as unknown as { __SIMMERLY_READY__?: boolean }).__SIMMERLY_READY__ = true;

    try {
      const storedClip = sessionStorage.getItem('simmerly_pending_clip');
      if (storedClip) {
        sessionStorage.removeItem('simmerly_pending_clip');
        acceptClippedPayload(storedClip);
      }
    } catch {
      // Ignore storage errors
    }

    if (nativeBridge?.consumePendingClip) {
      try {
        const queuedClip = nativeBridge.consumePendingClip();
        if (queuedClip) acceptClippedPayload(queuedClip);
      } catch {
        // Ignore
      }
    }

    const pendingClip = (window as unknown as { __SIMMERLY_PENDING_CLIP__?: unknown })
      .__SIMMERLY_PENDING_CLIP__;
    if (pendingClip) {
      acceptClippedPayload(pendingClip);
      delete (window as unknown as { __SIMMERLY_PENDING_CLIP__?: unknown })
        .__SIMMERLY_PENDING_CLIP__;
    }

    if (nativeBridge?.consumePendingShare) {
      try {
        const queuedShare = nativeBridge.consumePendingShare();
        if (queuedShare) acceptSharedPayload(queuedShare);
      } catch {
        // Ignore bridge read error
      }
    }

    const pending = (window as unknown as { __SIMMERLY_PENDING_SHARE__?: string })
      .__SIMMERLY_PENDING_SHARE__;
    if (pending) {
      acceptSharedPayload(pending);
      delete (window as unknown as { __SIMMERLY_PENDING_SHARE__?: string })
        .__SIMMERLY_PENDING_SHARE__;
    }

    // Listen for Android deep-link Google OAuth callback (simmerly://auth#idToken=...&accessToken=...)
    const processAuthDeepLink = (rawUri: string) => {
      if (!rawUri || !rawUri.startsWith('simmerly://auth')) return;
      const hashIdx = rawUri.indexOf('#');
      const queryIdx = rawUri.indexOf('?');
      const paramStr =
        hashIdx >= 0
          ? rawUri.slice(hashIdx + 1)
          : queryIdx >= 0
          ? rawUri.slice(queryIdx + 1)
          : '';
      if (!paramStr) return;
      const p = new URLSearchParams(paramStr);
      const idToken = p.get('idToken');
      const accessToken = p.get('accessToken');
      if (idToken || accessToken) {
        signInWithGoogleTokens(idToken, accessToken).catch((err) => {
          console.error('Android Google sign-in token error:', err);
        });
      }
    };

    const onNativeAuth = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (typeof detail === 'string') processAuthDeepLink(detail);
    };
    window.addEventListener('simmerly:auth-callback', onNativeAuth);

    if (nativeBridge?.consumePendingAuth) {
      try {
        const queuedAuth = nativeBridge.consumePendingAuth();
        if (queuedAuth) processAuthDeepLink(queuedAuth);
      } catch {
        // Ignore
      }
    }

    const pendingAuth = (window as unknown as { __SIMMERLY_PENDING_AUTH__?: string })
      .__SIMMERLY_PENDING_AUTH__;
    if (pendingAuth) {
      processAuthDeepLink(pendingAuth);
      delete (window as unknown as { __SIMMERLY_PENDING_AUTH__?: string })
        .__SIMMERLY_PENDING_AUTH__;
    }

    return () => {
      window.removeEventListener('simmerly:share-url', onNativeShare);
      window.removeEventListener('simmerly:auth-callback', onNativeAuth);
      window.removeEventListener('simmerly:clip-page', onClipPage);
      window.removeEventListener('message', onClipMessage);
    };
  }, []);

  // Auth listener (re-subscribes if Universal APK dynamically connects to a Firebase server)
  useEffect(() => {
    const activeAuth = getFirebaseAuth();
    if (!firebaseReady || !activeAuth) {
      setAuthLoading(false);
      return;
    }
    setAuthLoading(true);
    checkGoogleRedirectResult();
    const unsub = onAuthStateChanged(activeAuth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthLoading(false);
    });
    return () => unsub();
  }, [firebaseReady, firebaseVersion]);

  // Data sync: Cloud Firestore when signed in, LocalStorage otherwise
  useEffect(() => {
    if (authLoading) return;

    if (user && firebaseReady) {
      setRecipesLoading(true);
      const unsubRecipes = subscribeUserRecipes(user.uid, (cloudRecipes) => {
        setRecipes(cloudRecipes);
        setRecipesLoading(false);
      });
      const unsubFolders = subscribeUserFolders(user.uid, (cloudFolders) => {
        setFolders(cloudFolders);
      });
      const unsubGrocery = subscribeUserGrocery(user.uid, (cloudGrocery) => {
        setGroceryItems(cloudGrocery);
      });
      return () => {
        unsubRecipes();
        unsubFolders();
        unsubGrocery();
      };
    } else {
      setRecipes(loadLocalRecipes());
      setFolders(loadLocalFolders());
      setGroceryItems(loadLocalGrocery());
      setRecipesLoading(false);
    }
  }, [user, authLoading, firebaseReady]);

  const connectServer = useCallback(async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      throw new Error('Enter your Simmerly URL (for example, https://your-app.vercel.app).');
    }
    let normalized = '';
    try {
      const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      normalized = new URL(withProto).origin;
    } catch {
      throw new Error('Invalid URL. Enter a full web address like https://your-app.vercel.app.');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let data: { appName?: string; firebaseConfigured?: boolean; firebase?: FirebaseWebConfig | null } | null =
      null;
    try {
      const res = await fetch(`${normalized}/api/config`, { signal: controller.signal });
      if (!res.ok) {
        throw new Error(`Could not reach Simmerly at ${normalized} (HTTP ${res.status}).`);
      }
      data = await res.json();
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Timed out connecting to that server. Check the URL and try again.');
      }
      throw err instanceof Error
        ? err
        : new Error('Could not connect to that server. Make sure it is running Simmerly.');
    } finally {
      clearTimeout(timer);
    }

    if (!data || data.appName !== 'Simmerly') {
      throw new Error('That URL does not appear to be running Simmerly.');
    }

    localStorage.setItem('simmerly_server_url', normalized);
    localStorage.removeItem('simmerly_offline_mode');
    setApiBaseUrlState(normalized);

    if (data.firebase && hasValidFirebaseConfig(data.firebase)) {
      localStorage.setItem('simmerly_firebase_config', JSON.stringify(data.firebase));
      const ok = await initFirebaseClient(data.firebase);
      setFirebaseReady(ok);
      setFirebaseVersion((v) => v + 1);
    } else {
      localStorage.removeItem('simmerly_firebase_config');
      setFirebaseReady(false);
    }

    setNeedsServerSetup(false);
  }, []);

  const disconnectServer = useCallback(async () => {
    try {
      await signOutGoogleAccount();
    } catch {
      // Ignore
    }
    localStorage.removeItem('simmerly_server_url');
    localStorage.removeItem('simmerly_firebase_config');
    localStorage.removeItem('simmerly_offline_mode');
    setUser(null);
    setApiBaseUrlState('');
    setFirebaseReady(false);
    setNeedsServerSetup(true);
  }, []);

  const useOfflineMode = useCallback(() => {
    localStorage.setItem('simmerly_offline_mode', '1');
    setNeedsServerSetup(false);
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      localStorage.setItem('simmerly_theme', next ? 'dark' : 'light');
      return next;
    });
  }, []);

  const setUnitSystem = useCallback((system: UnitSystem) => {
    setUnitSystemState(system);
    localStorage.setItem('simmerly_unit_system', system);
  }, []);

  const clearIncomingSharedUrl = useCallback(() => {
    setIncomingSharedUrl(null);
  }, []);

  const clearIncomingClippedPage = useCallback(() => {
    setIncomingClippedPage(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await signInWithGoogleAccount(apiBaseUrl);
  }, [apiBaseUrl]);

  const signOut = useCallback(async () => {
    await signOutGoogleAccount();
  }, []);

  const saveRecipe = useCallback(
    async (
      recipeData: Omit<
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
      >,
      folderIds: string[] = []
    ): Promise<Recipe> => {
      const now = Date.now();
      const newRecipe: Recipe = {
        ...recipeData,
        id: `rec-${now}-${Math.random().toString(36).slice(2, 7)}`,
        folderIds,
        isFavorite: false,
        isMade: false,
        madeAt: null,
        madePhotos: [],
        rating: null,
        cookCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      // Optimistically add immediately so it appears in All Recipes with 0ms delay (even if mobile Firestore socket is reconnecting)
      setRecipes((prev) => {
        const next = [newRecipe, ...prev.filter((r) => r.id !== newRecipe.id)];
        if (!user || !isFirebaseConfigured) saveLocalRecipes(next);
        return next;
      });
      if (user && isFirebaseConfigured) {
        try {
          await upsertCloudRecipe(user.uid, newRecipe);
        } catch (err) {
          // Roll back optimistic insert if cloud write failed
          setRecipes((prev) => prev.filter((r) => r.id !== newRecipe.id));
          throw err;
        }
      }
      return newRecipe;
    },
    [user]
  );

  const updateRecipe = useCallback(
    async (updated: Recipe) => {
      const stamped = { ...updated, updatedAt: Date.now() };
      setRecipes((prev) => {
        const next = prev.map((r) => (r.id === stamped.id ? stamped : r));
        if (!user || !isFirebaseConfigured) saveLocalRecipes(next);
        return next;
      });
      if (user && isFirebaseConfigured) {
        await upsertCloudRecipe(user.uid, stamped);
      }
    },
    [user]
  );

  const deleteRecipe = useCallback(
    async (recipeId: string) => {
      setRecipes((prev) => {
        const next = prev.filter((r) => r.id !== recipeId);
        if (!user || !isFirebaseConfigured) saveLocalRecipes(next);
        return next;
      });
      if (user && isFirebaseConfigured) {
        await deleteCloudRecipe(user.uid, recipeId);
      }
    },
    [user]
  );

  const toggleFavorite = useCallback(
    async (recipeId: string) => {
      const target = recipes.find((r) => r.id === recipeId);
      if (!target) return;
      await updateRecipe({ ...target, isFavorite: !target.isFavorite });
    },
    [recipes, updateRecipe]
  );

  const toggleMade = useCallback(
    async (recipeId: string) => {
      const target = recipes.find((r) => r.id === recipeId);
      if (!target) return;
      const nextMade = !Boolean(target.isMade);
      await updateRecipe({
        ...target,
        isMade: nextMade,
        madeAt: nextMade ? Date.now() : null,
        cookCount: nextMade ? Math.max(1, target.cookCount || 0) : target.cookCount || 0,
      });
    },
    [recipes, updateRecipe]
  );

  const addMadePhoto = useCallback(
    async (recipeId: string, dataUrl: string, caption?: string) => {
      const target = recipes.find((r) => r.id === recipeId);
      if (!target) return;
      const newPhoto: MadePhoto = {
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dataUrl,
        caption: caption?.trim() || undefined,
        takenAt: Date.now(),
      };
      // Keep up to 5 compressed photos per recipe to stay well inside Firestore Spark 1 MiB doc limit
      const existing = target.madePhotos || [];
      const madePhotos = [newPhoto, ...existing].slice(0, 5);
      await updateRecipe({
        ...target,
        isMade: true,
        madeAt: target.madeAt || Date.now(),
        cookCount: Math.max(1, target.cookCount || 0),
        madePhotos,
      });
    },
    [recipes, updateRecipe]
  );

  const removeMadePhoto = useCallback(
    async (recipeId: string, photoId: string) => {
      const target = recipes.find((r) => r.id === recipeId);
      if (!target) return;
      const madePhotos = (target.madePhotos || []).filter((p) => p.id !== photoId);
      await updateRecipe({ ...target, madePhotos });
    },
    [recipes, updateRecipe]
  );

  const incrementCookCount = useCallback(
    async (recipeId: string) => {
      const target = recipes.find((r) => r.id === recipeId);
      if (!target) return;
      await updateRecipe({
        ...target,
        isMade: true,
        madeAt: Date.now(),
        cookCount: (target.cookCount || 0) + 1,
      });
    },
    [recipes, updateRecipe]
  );

  const toggleRecipeInFolder = useCallback(
    async (recipeId: string, folderId: string) => {
      const target = recipes.find((r) => r.id === recipeId);
      if (!target) return;
      const exists = target.folderIds.includes(folderId);
      const folderIds = exists
        ? target.folderIds.filter((id) => id !== folderId)
        : [...target.folderIds, folderId];
      await updateRecipe({ ...target, folderIds });
    },
    [recipes, updateRecipe]
  );

  const createFolder = useCallback(
    async (name: string, emoji: string, color: string): Promise<RecipeFolder> => {
      const folder: RecipeFolder = {
        id: `fld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim(),
        emoji: emoji || '📁',
        color: color || '#E85D2A',
        createdAt: Date.now(),
      };
      if (user && isFirebaseConfigured) {
        await upsertCloudFolder(user.uid, folder);
      } else {
        setFolders((prev) => {
          const next = [...prev, folder];
          saveLocalFolders(next);
          return next;
        });
      }
      return folder;
    },
    [user]
  );

  const deleteFolder = useCallback(
    async (folderId: string) => {
      if (user && isFirebaseConfigured) {
        await deleteCloudFolder(user.uid, folderId);
      } else {
        setFolders((prev) => {
          const next = prev.filter((f) => f.id !== folderId);
          saveLocalFolders(next);
          return next;
        });
      }
    },
    [user]
  );

  const addIngredientsToGrocery = useCallback(
    async (
      ingredients: Ingredient[],
      scale: number,
      recipeId: string,
      recipeTitle: string,
      targetUnitSystem: UnitSystem = unitSystem
    ): Promise<number> => {
      const now = Date.now();
      const newItems: GroceryItem[] = ingredients.map((ing, idx) => {
        const converted = convertIngredientMeasurement(
          ing.amount,
          ing.unit,
          ing.name,
          scale,
          targetUnitSystem
        );
        return {
          id: `groc-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          name: ing.name,
          amount: converted.amount,
          unit: converted.unit,
          aisle: ing.aisle || detectAisle(ing.name),
          checked: false,
          recipeId,
          recipeTitle,
          createdAt: now + idx,
        };
      });

      if (user && isFirebaseConfigured) {
        await upsertManyCloudGroceryItems(user.uid, newItems);
      } else {
        setGroceryItems((prev) => {
          const next = [...newItems, ...prev];
          saveLocalGrocery(next);
          return next;
        });
      }
      return newItems.length;
    },
    [user, unitSystem]
  );

  const addManualGroceryItem = useCallback(
    async (name: string, amount: number | null, unit: string, aisle?: GroceryAisle) => {
      const item: GroceryItem = {
        id: `groc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim(),
        amount,
        unit: unit.trim(),
        aisle: aisle || detectAisle(name),
        checked: false,
        createdAt: Date.now(),
      };
      if (user && isFirebaseConfigured) {
        await upsertCloudGroceryItem(user.uid, item);
      } else {
        setGroceryItems((prev) => {
          const next = [item, ...prev];
          saveLocalGrocery(next);
          return next;
        });
      }
    },
    [user]
  );

  const toggleGroceryItem = useCallback(
    async (itemId: string) => {
      const target = groceryItems.find((i) => i.id === itemId);
      if (!target) return;
      const updated = { ...target, checked: !target.checked };
      if (user && isFirebaseConfigured) {
        await upsertCloudGroceryItem(user.uid, updated);
      } else {
        setGroceryItems((prev) => {
          const next = prev.map((i) => (i.id === itemId ? updated : i));
          saveLocalGrocery(next);
          return next;
        });
      }
    },
    [groceryItems, user]
  );

  const deleteGroceryItem = useCallback(
    async (itemId: string) => {
      if (user && isFirebaseConfigured) {
        await deleteCloudGroceryItem(user.uid, itemId);
      } else {
        setGroceryItems((prev) => {
          const next = prev.filter((i) => i.id !== itemId);
          saveLocalGrocery(next);
          return next;
        });
      }
    },
    [user]
  );

  const clearCheckedGrocery = useCallback(async () => {
    const checkedIds = groceryItems.filter((i) => i.checked).map((i) => i.id);
    if (checkedIds.length === 0) return;
    if (user && isFirebaseConfigured) {
      await deleteManyCloudGroceryItems(user.uid, checkedIds);
    } else {
      setGroceryItems((prev) => {
        const next = prev.filter((i) => !i.checked);
        saveLocalGrocery(next);
        return next;
      });
    }
  }, [groceryItems, user]);

  const syncDemoRecipesToCloud = useCallback(async () => {
    if (!user || !isFirebaseConfigured) return;
    const localRecipes = loadLocalRecipes();
    const localFolders = loadLocalFolders();
    await syncLocalToCloud(user.uid, localRecipes, localFolders);
  }, [user]);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        recipesLoading,
        firebaseReady,
        recipes,
        folders,
        groceryItems,
        darkMode,
        unitSystem,
        apiBaseUrl,
        needsServerSetup,
        connectServer,
        disconnectServer,
        useOfflineMode,
        incomingSharedUrl,
        clearIncomingSharedUrl,
        incomingClippedPage,
        clearIncomingClippedPage,
        toggleDarkMode,
        setUnitSystem,
        signInWithGoogle,
        signOut,
        saveRecipe,
        updateRecipe,
        deleteRecipe,
        toggleFavorite,
        toggleMade,
        addMadePhoto,
        removeMadePhoto,
        incrementCookCount,
        toggleRecipeInFolder,
        createFolder,
        deleteFolder,
        addIngredientsToGrocery,
        addManualGroceryItem,
        toggleGroceryItem,
        deleteGroceryItem,
        clearCheckedGrocery,
        syncDemoRecipesToCloud,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
