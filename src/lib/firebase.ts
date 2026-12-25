import { initializeApp, getApps, deleteApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signInWithCredential,
  getRedirectResult,
  signOut,
  Auth,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  Firestore,
} from 'firebase/firestore';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

const envFirebaseConfig: FirebaseWebConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '',
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
};

export function hasValidFirebaseConfig(cfg?: Partial<FirebaseWebConfig> | null): cfg is FirebaseWebConfig {
  return Boolean(cfg && cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId);
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let googleProvider: GoogleAuthProvider | null = null;
let activeProjectId = '';

export let isFirebaseConfigured = false;

function bootstrapFirebase(cfg: FirebaseWebConfig): boolean {
  if (!hasValidFirebaseConfig(cfg)) return false;
  if (app && activeProjectId === cfg.projectId) {
    isFirebaseConfigured = true;
    return true;
  }

  try {
    app = getApps().length > 0 ? getApps()[0] : initializeApp(cfg);
    activeProjectId = cfg.projectId;
    auth = getAuth(app);
    try {
      db = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
        experimentalAutoDetectLongPolling: true,
      });
    } catch {
      try {
        db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
      } catch {
        db = getFirestore(app);
      }
    }
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });
    isFirebaseConfigured = true;
    return true;
  } catch {
    return false;
  }
}

export async function initFirebaseClient(cfg: FirebaseWebConfig): Promise<boolean> {
  if (!hasValidFirebaseConfig(cfg)) return false;
  if (app && activeProjectId && activeProjectId !== cfg.projectId) {
    try {
      await deleteApp(app);
    } catch {
      // Ignore cleanup error
    }
    app = null;
    auth = null;
    db = null;
    googleProvider = null;
    activeProjectId = '';
    isFirebaseConfigured = false;
  }
  return bootstrapFirebase(cfg);
}

// Initialize immediately on boot from build-time env vars (Web) or cached runtime config (Universal APK)
if (hasValidFirebaseConfig(envFirebaseConfig)) {
  bootstrapFirebase(envFirebaseConfig);
} else if (typeof window !== 'undefined') {
  try {
    const raw = localStorage.getItem('simmerly_firebase_config');
    if (raw) {
      const parsed = JSON.parse(raw) as FirebaseWebConfig;
      if (hasValidFirebaseConfig(parsed)) {
        bootstrapFirebase(parsed);
      }
    }
  } catch {
    // Ignore malformed cache
  }
}

export function getFirebaseAuth(): Auth | null {
  return auth;
}

export function getFirestoreDb(): Firestore | null {
  return db;
}

export { app, auth, db, googleProvider };

export function isNativeAndroidApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
    SimmerlyNative?: { openExternalUrl?: (url: string) => void };
  };
  return Boolean(win.SimmerlyNative?.openExternalUrl || win.Capacitor?.isNativePlatform?.());
}

export async function signInWithGoogleAccount(apiBaseUrl?: string): Promise<User | null> {
  if (!auth || !googleProvider) {
    throw new Error(
      'Connect your Simmerly server first (or configure Firebase on your server) to enable Google Sign-In.'
    );
  }

  // On Android Capacitor WebView, Google blocks WebView OAuth popups.
  // Open our deployed mobile-auth page in Chrome, which deep-links back to simmerly://auth.
  if (isNativeAndroidApp()) {
    const base = (apiBaseUrl || process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/+$/, '');
    if (!base) {
      throw new Error('Connect your Simmerly server URL first to sign in on Android.');
    }
    const authUrl = `${base}/mobile-auth`;
    const win = window as unknown as {
      SimmerlyNative?: { openExternalUrl?: (url: string) => void };
    };
    if (win.SimmerlyNative?.openExternalUrl) {
      win.SimmerlyNative.openExternalUrl(authUrl);
    } else {
      window.open(authUrl, '_blank', 'noopener,noreferrer');
    }
    return null;
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `Domain "${window.location.hostname}" is not authorized in Firebase yet. Add it under Firebase Console → Authentication → Settings → Authorized domains.`
      );
    }
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signInWithGoogleTokens(
  idToken?: string | null,
  accessToken?: string | null
): Promise<User | null> {
  if (!auth) return null;
  if (!idToken && !accessToken) {
    throw new Error('Missing Google sign-in token from browser callback.');
  }
  const credential = GoogleAuthProvider.credential(idToken || null, accessToken || null);
  const result = await signInWithCredential(auth, credential);
  return result.user;
}

export async function checkGoogleRedirectResult(): Promise<User | null> {
  if (!auth) return null;
  try {
    const result = await getRedirectResult(auth);
    return result?.user || null;
  } catch {
    return null;
  }
}

export async function signOutGoogleAccount(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}
