# Simmerly

A self-hosted, minimalist recipe box for Web and Android. Save recipes from **TikTok, YouTube, YouTube Shorts, Instagram Reels, and recipe websites** with instant structured extraction, unit conversion, 5-star dish ratings, distraction-free cooking mode, and real-time cloud sync.

https://github.com/user-attachments/assets/52d18577-e075-4aed-bc03-d79e48504628

## Features
- **1-Tap Recipe Importing:** Paste or share links from websites, TikTok, YouTube, and Instagram Reels. Reads Schema.org Recipe JSON-LD directly (zero AI wait when available) with fast AI fallback for social videos and articles.
- **Desktop Chrome Clipper & Android In-App Browser:** Save recipes from websites that block server scrapers directly from your own browser.
- **Bulk Import:** Import saved collections from Instagram and TikTok exports with duplicate detection.
- **Smart Organization:** Automatic categories (`Foods`, `Desserts`, `Snacks`, `Breakfast`, `Drinks`, `Salads & Sides`, `Soups & Stews`), custom cookbooks, Starred favorites, Made / To Try tracking, and **5-star dish ratings**.
- **Full Recipe Editor & Dish Photos:** Edit any saved recipe's ingredients, steps, timings, nutrition, notes, and cover photo, or attach photos of dishes you've cooked.
- **Unit & Temperature Conversion:** Switch any recipe between `Original`, `US`, `Metric`, and `Grams` (plus automatic `°F` / `°C` step temperatures) and scale servings smoothly.
- **Smart Grocery List:** Auto-grouped by supermarket aisle with one-tap add from any recipe.
- **Distraction-Free Cooking Mode:** Step-by-step view with wall-clock kitchen timers that keep running in the background (with native Android alarm notifications).
- **Private Cloud Sync:** Syncs in real time across Web and Android using your own free **Firebase** project and **Google Sign-In**.

---

## Self-Hosting Setup (Free Tier)

Everything runs on free tiers: **Vercel Hobby**, **Firebase Spark (\$0)**, and **Google Gemini API (free tier)**. Your database and account stay completely private to your own Firebase project.

### 1. Clone & Install
```bash
git clone <your-repo-url> simmerly
cd simmerly
npm install
cp .env.example .env.local
```

### 2. Set Up Firebase (Auth + Firestore)
1. Create a project at [console.firebase.google.com](https://console.firebase.google.com) on the free **Spark** plan.
2. Enable **Authentication → Sign-in method → Google**.
3. Enable **Firestore Database** in **production mode**, then paste the rules from [`firestore.rules`](./firestore.rules) under **Firestore → Rules**:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{userId}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == userId;
       }
     }
   }
   ```
4. Under **Project Settings → Your apps → Web**, copy your Firebase config values into `.env.local` (`NEXT_PUBLIC_FIREBASE_*`).

### 3. Add a Free Gemini API Key
1. Create a free API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Add it to `.env.local`:
   ```env
   GEMINI_API_KEY=your_key_here
   ```
3. *(Optional)* Add a free [Supadata](https://supadata.ai) API key (`SUPADATA_API_KEY`) for spoken-audio transcription on TikTok/Instagram videos that don't include a written caption.

### 4. Run Locally or Deploy to Vercel
```bash
npm run dev
```
To deploy your own live instance on Vercel:
1. Push your fork/repo to GitHub and import it at [vercel.com/new](https://vercel.com/new).
2. Add all environment variables from `.env.local` in **Vercel → Project Settings → Environment Variables**.
3. Add your Vercel domain (e.g. `your-app.vercel.app`) under **Firebase Console → Authentication → Settings → Authorized domains**.

---

## Desktop Chrome Recipe Clipper
Use the included Chrome extension in [`chrome-extension/`](./chrome-extension) for 1-click saving from any open recipe webpage:
1. Open `chrome://extensions` in Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select the `chrome-extension` folder.
3. Click the **Simmerly** icon, enter your deployed Simmerly URL once (e.g. `https://your-app.vercel.app`), and click **Save This Recipe** on any recipe page.

---

## Android App (1-Tap Install)
You don't need Android Studio or Java to use Simmerly on Android:

1. Download **`simmerly-v1.0.0.apk`** from the [Releases](https://github.com/basymbhamani/simmerly/releases) page and install it on your phone.
2. Open **Simmerly**, enter your deployed Vercel URL once (e.g. `https://your-app.vercel.app`), and tap **Connect**.
3. Tap **Continue with Google** to sync your recipes in real time.

*(Prefer to build from source? Run `npm run android:universal-apk` with Node.js 18+, JDK 17, and the Android SDK.)*

---

## Tech Stack
- **Frontend & API:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Database & Auth:** Firebase Authentication (Google) + Cloud Firestore (with persistent IndexedDB offline caching)
- **Mobile:** Capacitor 7 (Android Share Sheet, native background WebView JSON-LD extractor, native `AlarmManager` cooking timers)
- **AI Extraction:** Google Gemini Flash-Lite + Schema.org JSON-LD + WordPress oEmbed
