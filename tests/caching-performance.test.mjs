import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hasImageFailed,
  markImageFailed,
  clearFailedImage,
  resetImageCache,
} from '../src/lib/imageCache.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('imageCache records failed remote URLs, ignores data URLs, and supports clear/reset', () => {
  resetImageCache();
  const deadUrl = 'https://covers.openlibrary.org/b/id/99999999-L.jpg?default=false';
  assert.equal(hasImageFailed(deadUrl), false);

  markImageFailed(deadUrl);
  assert.equal(hasImageFailed(deadUrl), true);

  markImageFailed('data:image/webp;base64,AAAA');
  assert.equal(hasImageFailed('data:image/webp;base64,AAAA'), false);

  clearFailedImage(deadUrl);
  assert.equal(hasImageFailed(deadUrl), false);

  markImageFailed(deadUrl);
  resetImageCache();
  assert.equal(hasImageFailed(deadUrl), false);
});

test('Vite config isolates react-vendor from recharts-vendor and disables base64 spine inlining', () => {
  const viteConfig = read('vite.config.js');
  assert.match(viteConfig, /'react-vendor':\s*\['react',\s*'react-dom',\s*'react-router-dom'\]/);
  assert.match(viteConfig, /assetsInlineLimit:\s*0/);

  const mainSrc = read('src/main.jsx');
  assert.match(mainSrc, /@fontsource\/literata\/latin-600\.css/);
  assert.doesNotMatch(mainSrc, /@fontsource\/literata\/600\.css/);
  assert.match(mainSrc, /import\.meta\.env\.PROD/);
  assert.match(mainSrc, /Capacitor\?\.isNativePlatform/);
  assert.match(mainSrc, /register\(['"]\.\/sw\.js['"]\)/);
});

test('Service Worker caches immutable assets & external covers while bypassing Firebase/Auth APIs', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /firestore\.googleapis\.com/);
  assert.match(sw, /identitytoolkit\.googleapis\.com/);
  assert.match(sw, /covers\.openlibrary\.org/);
  assert.match(sw, /steam-stats\.json/);
  assert.match(sw, /res\.ok \|\| res\.type === 'opaque'|response\.ok \|\| response\.type === 'opaque'/);
  assert.match(sw, /caches\.delete/);
});

test('routePrefetch warms core Diary tabs on idle without eagerly pulling Insights/Recharts', () => {
  const prefetch = read('src/lib/routePrefetch.js');
  assert.match(prefetch, /export const routeImporters/);
  assert.match(prefetch, /export function prefetchRoute/);
  assert.match(prefetch, /export function scheduleDiaryWarmup/);
  assert.match(prefetch, /saveData/);

  const shell = read('src/components/diary/DiaryShell.jsx');
  assert.match(shell, /scheduleDiaryWarmup/);
  assert.match(shell, /prefetchRoute/);
});

test('Firestore feeds, legacy sessions, private notes, and external APIs use bounded warm caching', () => {
  const dbSrc = read('src/lib/db.js');
  assert.match(dbSrc, /PRIVATE_FEED_IDLE_MS\s*=\s*90_000/);
  assert.match(dbSrc, /export function getCachedPrivateBooks/);
  assert.match(dbSrc, /export function getCachedPrivateGames/);
  assert.match(dbSrc, /export function getCachedJournalEntries/);
  assert.match(dbSrc, /export function getCachedPublicShelf/);
  assert.match(dbSrc, /legacySessionsCache/);
  assert.match(dbSrc, /legacyOnly/);
  assert.match(dbSrc, /bookNotesCache/);
  assert.match(dbSrc, /gameNotesCache/);

  const authSrc = read('src/context/AuthContext.jsx');
  assert.match(authSrc, /clearBookmoryHistoryFeeds\(\)/);
  assert.match(authSrc, /clearPrivateMediaSubscriptions\(\)/);
  assert.match(authSrc, /clearSessionFeeds\(\)/);

  const pubSrc = read('src/services/publicShelfService.js');
  assert.match(pubSrc, /publicShelfPools/);
  assert.doesNotMatch(pubSrc, /localStorage/);

  const olSrc = read('src/lib/openlibrary.js');
  assert.match(olSrc, /export function clearOpenLibraryCache/);

  const rawgSrc = read('src/lib/rawg.js');
  assert.match(rawgSrc, /export function clearRawgCache/);

  const steamSrc = read('src/lib/steam.js');
  assert.match(steamSrc, /inFlightSteamPromise/);
});
