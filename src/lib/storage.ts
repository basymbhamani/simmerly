import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { getFirestoreDb } from './firebase';
import { GroceryItem, Recipe, RecipeFolder } from '@/types/recipe';
import { DEFAULT_FOLDERS, SAMPLE_RECIPES } from './sample-recipes';

const LOCAL_RECIPES_KEY = 'simmerly_recipes_v1';
const LOCAL_FOLDERS_KEY = 'simmerly_folders_v1';
const LOCAL_GROCERY_KEY = 'simmerly_grocery_v1';

// Strip undefined fields before writing to Firestore (Firestore rejects undefined values)
function cleanForFirestore<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

export function loadLocalRecipes(): Recipe[] {
  if (typeof window === 'undefined') return SAMPLE_RECIPES;
  try {
    const raw = localStorage.getItem(LOCAL_RECIPES_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_RECIPES_KEY, JSON.stringify(SAMPLE_RECIPES));
      return SAMPLE_RECIPES;
    }
    return JSON.parse(raw);
  } catch {
    return SAMPLE_RECIPES;
  }
}

export function saveLocalRecipes(recipes: Recipe[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_RECIPES_KEY, JSON.stringify(recipes));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalFolders(): RecipeFolder[] {
  if (typeof window === 'undefined') return DEFAULT_FOLDERS;
  try {
    const raw = localStorage.getItem(LOCAL_FOLDERS_KEY);
    if (!raw) {
      localStorage.setItem(LOCAL_FOLDERS_KEY, JSON.stringify(DEFAULT_FOLDERS));
      return DEFAULT_FOLDERS;
    }
    return JSON.parse(raw);
  } catch {
    return DEFAULT_FOLDERS;
  }
}

export function saveLocalFolders(folders: RecipeFolder[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // Ignore
  }
}

export function loadLocalGrocery(): GroceryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_GROCERY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLocalGrocery(items: GroceryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_GROCERY_KEY, JSON.stringify(items));
  } catch {
    // Ignore
  }
}

// ==========================================
// Firestore Cloud Sync Helpers
// ==========================================

export function subscribeUserRecipes(
  uid: string,
  onData: (recipes: Recipe[]) => void
): () => void {
  const db = getFirestoreDb();
  if (!db) return () => {};
  const q = query(
    collection(db, 'users', uid, 'recipes'),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(q, (snap) => {
    const list: Recipe[] = snap.docs.map((d) => d.data() as Recipe);
    onData(list);
  });
}

export function subscribeUserFolders(
  uid: string,
  onData: (folders: RecipeFolder[]) => void
): () => void {
  const db = getFirestoreDb();
  if (!db) return () => {};
  const q = query(
    collection(db, 'users', uid, 'folders'),
    orderBy('createdAt', 'asc')
  );
  return onSnapshot(q, (snap) => {
    const list: RecipeFolder[] = snap.docs.map((d) => d.data() as RecipeFolder);
    onData(list);
  });
}

export function subscribeUserGrocery(
  uid: string,
  onData: (items: GroceryItem[]) => void
): () => void {
  const db = getFirestoreDb();
  if (!db) return () => {};
  const q = query(
    collection(db, 'users', uid, 'groceryItems'),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(q, (snap) => {
    const list: GroceryItem[] = snap.docs.map((d) => d.data() as GroceryItem);
    onData(list);
  });
}

export async function upsertCloudRecipe(uid: string, recipe: Recipe): Promise<void> {
  const db = getFirestoreDb();
  if (!db) return;
  await setDoc(
    doc(db, 'users', uid, 'recipes', recipe.id),
    cleanForFirestore(recipe),
    { merge: true }
  );
}

export async function deleteCloudRecipe(uid: string, recipeId: string): Promise<void> {
  const db = getFirestoreDb();
  if (!db) return;
  await deleteDoc(doc(db, 'users', uid, 'recipes', recipeId));
}

export async function upsertCloudFolder(uid: string, folder: RecipeFolder): Promise<void> {
  const db = getFirestoreDb();
  if (!db) return;
  await setDoc(
    doc(db, 'users', uid, 'folders', folder.id),
    cleanForFirestore(folder),
    { merge: true }
  );
}

export async function deleteCloudFolder(uid: string, folderId: string): Promise<void> {
  const db = getFirestoreDb();
  if (!db) return;
  await deleteDoc(doc(db, 'users', uid, 'folders', folderId));
}

export async function upsertCloudGroceryItem(uid: string, item: GroceryItem): Promise<void> {
  const db = getFirestoreDb();
  if (!db) return;
  await setDoc(
    doc(db, 'users', uid, 'groceryItems', item.id),
    cleanForFirestore(item),
    { merge: true }
  );
}

export async function upsertManyCloudGroceryItems(
  uid: string,
  items: GroceryItem[]
): Promise<void> {
  const db = getFirestoreDb();
  if (!db || items.length === 0) return;
  const batch = writeBatch(db);
  for (const item of items) {
    batch.set(
      doc(db, 'users', uid, 'groceryItems', item.id),
      cleanForFirestore(item),
      { merge: true }
    );
  }
  await batch.commit();
}

export async function deleteCloudGroceryItem(uid: string, itemId: string): Promise<void> {
  const db = getFirestoreDb();
  if (!db) return;
  await deleteDoc(doc(db, 'users', uid, 'groceryItems', itemId));
}

export async function deleteManyCloudGroceryItems(
  uid: string,
  itemIds: string[]
): Promise<void> {
  const db = getFirestoreDb();
  if (!db || itemIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of itemIds) {
    batch.delete(doc(db, 'users', uid, 'groceryItems', id));
  }
  await batch.commit();
}

export async function syncLocalToCloud(
  uid: string,
  recipes: Recipe[],
  folders: RecipeFolder[]
): Promise<void> {
  const db = getFirestoreDb();
  if (!db) return;
  const batch = writeBatch(db);
  for (const folder of folders) {
    batch.set(
      doc(db, 'users', uid, 'folders', folder.id),
      cleanForFirestore(folder),
      { merge: true }
    );
  }
  for (const recipe of recipes) {
    batch.set(
      doc(db, 'users', uid, 'recipes', recipe.id),
      cleanForFirestore(recipe),
      { merge: true }
    );
  }
  await batch.commit();
}
