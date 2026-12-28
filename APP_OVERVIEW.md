# Ralph Dulla — Portfolio & Tactile Books/Games Diary (`APP_OVERVIEW.md`)

> A dual-surface web & Android application combining a clean **public developer portfolio & curated public shelf** with a **private, cozy, offline-first Books & Games Reading Diary** designed to feel like a physical lamp-lit study.

---

## 1. What We Are Building

This repository powers two strictly separated experiences inside a single React + Capacitor codebase:

1. **Public Portfolio & Curated Shelf** (`/`, `/portfolio`, `/library`, `/stats`)
   - Showcases Ralph's developer profile, experience, projects, certificates, live/synced Steam activity, and a **curated public shelf** of books and games that Ralph deliberately chooses to publish.
   - Private diary records, reading logs, and handwritten notes are **never** exposed to public visitors or compiled into public client bundles.

2. **Private Cozy Books & Games Diary** (`/#/app/*`, and the default root experience inside the **Capacitor Android APK**)
   - An owner-only personal sanctuary for tracking books, physical bookshelves, timed reading & gaming sessions, daily calendars, reading goals, insights, and private reflections/quotes.
   - Engineered with tactile illustrated art (real book spines, 3D hardcover shells, wood/brass bookcase planks, antique brass lamps, plants, fairy lights, a sleeping library cat) and buttery **60fps GPU-composited micro-interactions** built specifically to stay smooth on Android WebViews.

---

## 2. Visual Identity & Theme System

The Diary has a token-driven theme engine ([DiaryThemeContext.jsx](src/context/DiaryThemeContext.jsx), [diary-themes.css](src/styles/diary-themes.css)) completely isolated from the public portfolio's light/dark theme:

| Theme | Aesthetic & Palette | Typography |
|---|---|---|
| **Midnight Study** (`night`) | Lamp-lit mahogany study (`#1F1512` / `#30211B`) with warm antique brass accents (`#E8A84C`) and parchment ink (`#F6EBDA`). | `Literata` serif headings, `Figtree` UI body, `Caveat` labels |
| **Paper Journal** (`paper`) | Dotted cream stationery (`#F6EEDF` / `#FFFAF0`) with crisp ink lines (`#2E2420`) and terracotta accents (`#A4481F`). | `Literata` + `Figtree` + `Caveat` |
| **Color Pop** (`pop`) | Playful butter-yellow zine (`#FFE58A`) with white bento surfaces, berry magenta (`#B81D5B`), and pastel sticky-note tiles. | `Bricolage Grotesque` + `Figtree` |

All fonts are self-hosted offline via `@fontsource/*` Latin subsets, and all animations strictly use GPU-composited `transform` and `opacity` (zero `backdrop-blur`, full `@media (prefers-reduced-motion: reduce)` fallbacks).

---

## 3. Complete Feature Breakdown

### A. Public Portfolio & Curated Shelf
- **Portfolio Landing** (`/` & `/portfolio` — [PortfolioHomePage.jsx](src/pages/PortfolioHomePage.jsx)):
  - Hero with async Steam Online / In-Game status badge, smooth desktop scrolling via `Lenis` (disabled on native Android & reduced-motion), About, Experience, Projects, Certificates, Public Library preview carousel, and Contact form (EmailJS with timeout & anti-double-submit cooldown).
- **Public Library & Stats** (`/library` & `/stats` — [LibraryPage.jsx](src/pages/LibraryPage.jsx)):
  - Real-time subscription to `publicProfiles/{uid}/shelf` (strictly isolated from private `users/{uid}` data).
  - Book status filtering, genre chips, interactive `BookModal` with lazy-loaded synopses, Recharts rating/genre charts, and a **Steam Showcase** powered by daily GitHub Actions sync (`public/data/steam-stats.json`).

---

### B. Private Diary — Persistent 5-Tab Shell
Authenticated owner routes live inside a single persistent shell ([DiaryShell.jsx](src/components/diary/DiaryShell.jsx)) with a floating 5-tab pill navigation bar (`Home`, `Library`, `Calendar`, `Notes`, `Settings`), a sliding spring indicator, quick theme switcher, and a global **Quick Add FAB** (`+`) that opens [QuickActionModal.jsx](src/components/diary/QuickActionModal.jsx) (Add Book, Add Game, Log Reading, Log Playtime, Write Note).

---

### C. Home Dashboard (`/app/home`)
- **Continue Reading Carousel** ([HomeHighlights.jsx](src/components/home/HomeHighlights.jsx)): Horizontal snap cards featuring tactile 3D `<DiaryBookCover>` artwork, live page progress bar, and one-tap **Resume reading** timer launch.
- **Your Library Mini-Shelf Preview**: Live wooden bookcase preview with real book spines, hanging wire vines, Edison fairy lights, urn palm, cabinet dust motes, and tap-to-peek book pulls.
- **Continue Playing Rail**: Compact rail for currently active games with quick timer launch.
- **Daily / Weekly Reading Rhythm**: Active-day streak strip, today's minutes/pages/sessions, yearly finished count, and estimated finish date (ETA) based on real logged reading pace.
- **Recent Activity**: Last 3 logged reading/gaming sessions linking directly to item details.

---

### D. Tactile Library — Books & Games (`/app/library/books`, `/app/library/games`)

#### Bookshelf & Real-World Proportions
- **Physical Book Dimensions** ([bookDimensions.js](src/data/bookDimensions.js)): Catalog books use real-world millimeter height/thickness measurements so trade paperbacks, hardcovers, and thick epics sit at authentic physical proportions on the shelf.
- **Series-Aware Grouping** ([bookSeries.js](src/data/bookSeries.js)): Automatically sorts trilogies and companion series in reading order (`#1 → #2 → #3`) with an optional **"By series (own rows)"** shelf view.
- **Curated Real Spines & Covers** ([realSpinesRegistry.js](src/components/library/realSpinesRegistry.js), [realCoversRegistry.js](src/components/library/realCoversRegistry.js)): 51 real illustrated/photographed book spines + curated offline front covers + 3D painted hardcover shell (`book-hardcover-shell.webp` + matte paper grain texture).
- **View Modes & Layouts**: Switch between **Spines**, **Covers**, and **Grid** views, **Bookcase** (multi-plank cabinet) vs. **Carousel** (horizontal scroll), status tabs (`All`, `Reading`, `Up Next`, `Finished`, `Favorites`, `Paused`, `Dropped`, `Rereading`), genre filter, and instant search.

#### Shelf Decor Studio ([ShelfDecorStudioSheet.jsx](src/components/library/ShelfDecorStudioSheet.jsx))
- **5 Illustrated Plank & Pillar Finishes**: Brass Inlay, Warm Walnut, Honey Oak, Dark Espresso, Painted Cream (plus theme-matched default).
- **11 Hand-Painted Props**: Urn parlor palm, horizontal book stack, brass desk shelf counter, terracotta fern, hammered brass candle, vintage library lamp, clothbound book tower, walnut hourglass, stoneware teacup, sleeping library cat, and tawny owl.
- **Overhead Atmosphere**: Horizontal creeping wire vines, corner cascading ivy/pothos vines, and draped Edison fairy lights.

#### Living & Whimsical Micro-Interactions
- **Sleeping Library Cat**: Soft ambient breathing + occasional floating `z`; tap to pet for a squish-rebound, purr micro-rumble, and floating theme-accent hearts.
- **Interactive Shelf Lighting**: Tap the shelf's vintage lamp to pull its chain and toggle its warm downward cone ON/OFF; tap the brass candle to snuff it with a curling SVG smoke wisp and tap again to relight.
- **Staggered Edison Fairy Lights & Swaying Vines**: Out-of-phase glowing bulb halos (tap the light strand to ripple a sparkle wave across the bulbs), gentle breath on wire vines, brushable corner vines, and sparse drifting cabinet dust motes.
- **Tactile Book Pull & Neighbor Lean**: Tapping any spine lifts and tilts it off the plank while its immediate left and right neighbors lean gently inward.
- **Candlelight Jacket Sheen & Wax Seal Milestone**: Opening a book in [BookQuickPeekSheet.jsx](src/components/library/BookQuickPeekSheet.jsx) sweeps a diagonal candlelight sheen across the matte cover, allows a subtle left-hinge crack-open press, reveals the progress bar smoothly, and stamps a gold-foil wax seal + rising candlelight motes when a book is marked **Completed**.

#### Customization, Import & Discovery Tools
- **Spine Studio** ([SpineStudioSheet.jsx](src/components/library/SpineStudioSheet.jsx)): Customize spine cloth color, ribbed/linen texture, gold bands, typography, or upload/crop a custom spine photo.
- **Shelf Photo Slicer** ([ShelfPhotoSlicerSheet.jsx](src/components/library/ShelfPhotoSlicerSheet.jsx)): Upload a real photo of your physical bookshelf, slice out individual book spines (including 90° rotation for horizontal stacks), and compress them cleanly offline (≤28 KB WebP).
- **Multi-Source Book & Game Search**:
  - Books ([openlibrary.js](src/lib/openlibrary.js)): Searches Google Books, Open Library, and Apple iTunes Books in parallel (title, author, or ISBN-10/13) plus a dedicated **Cover Finder** across editions.
  - Games ([rawg.js](src/lib/rawg.js)): Searches RAWG (or Wikipedia + CheapShark fallback) and enriches playtime from synced Steam stats.
- **Bookmory Markdown Import** ([bookmory.js](src/lib/bookmory.js), [BookmoryImportPreview.jsx](src/components/diary/BookmoryImportPreview.jsx)): Parses Bookmory exports with a staged preview diff before committing, preserving historical range aggregates separately from daily sessions.
- **Detail Pages** (`/app/books/:id`, `/app/games/:id`): Full progress/playtime tracking, session history, private notes, linked journal entries, reading attempts/playthroughs, and **opt-in Publish to Public Shelf** toggles.

---

### E. Immersive Reading & Gaming Timer
- **Unified Timer Engine** ([TimerContext.jsx](src/context/TimerContext.jsx)): Single persistent active timer across both books and games, backed by real epoch timestamps (`Date.now()`) rather than tick counts, persisted across refreshes/route transitions, with conflict guards and stable `sessionId` idempotency.
- **Full-Screen Focus Timer** ([ImmersiveReadingTimer.jsx](src/components/reading/ImmersiveReadingTimer.jsx)):
  - Centered monumental rolling `OdometerClock` scaled with responsive `em`-based digit cells.
  - **Pullable Antique Brass Pendant Lamp**: Tap the overhead lamp to tug the beaded pull-chain (damped pendulum swing + optional haptic pulse) and cycle **Warm → Candlelight → Moonlight/Calm**.
  - **Peripheral Firefly Field**: `React.memo`-isolated field of 9 mobile / 12 desktop fireflies orbiting the outer flanks and lamp cone (never crossing the clock), with theme-adaptive visuals (amber/chartreuse fireflies in *Midnight Study*, sunlit sepia dust motes in *Paper Journal*, pastel sparks in *Color Pop*).
  - **Pause Settle & Goal Celebration**: Pausing gently settles and dims the fireflies into resting embers; hitting a time goal triggers a one-shot lamp halo bloom + 8 rising fireflies.
- **Minimized Timer Tray** ([ActiveTimerTray.jsx](src/components/timer/ActiveTimerTray.jsx)): Floating themed pill docked above the bottom nav with a 3D `<DiaryBookCover>`, breathing lantern beacon, hairline bottom goal-progress thread, Pause/Resume, and Finish controls.
- **Review & Results Flow** ([ActivityTimerReviewModal.jsx](src/components/timer/ActivityTimerReviewModal.jsx), [ReadingSessionResult.jsx](src/components/reading/ReadingSessionResult.jsx)): Stepper or keyboard page entry (`-10 / -1 / +1 / +10`), optional private session note, automatic book page sync, and a saved-session summary showing pages/hour pace and estimated remaining reading time.

---

### F. Calendar, Notes & Insights
- **Calendar** (`/app/calendar` — [CalendarPage.jsx](src/pages/app/CalendarPage.jsx)):
  - Phone-fit monthly calendar switching between **Activity Bars** and **Book/Game Covers** mode, categorized trackers (`Reading`, `Books`, `Notes`, `Games`), portalled Day Detail sheet, **Log Past Session** ([LogPastSessionSheet.jsx](src/components/diary/LogPastSessionSheet.jsx)), and **PNG Calendar Export** ([calendarExport.js](src/domain/calendarExport.js)) for social sharing (with Capacitor native Filesystem + Share support).
- **Notes & Journal Wall** (`/app/journal` — [JournalPage.jsx](src/pages/app/JournalPage.jsx)):
  - Writing-first editorial note canvas with optional metadata drawers (date, linked book/game, tags), 2-column colored sticky-note masonry wall, entry types (`Reflection`, `Quote`, `Game Moment`, `Session Note`, `Review`), and **Shareable Highlight Card** generator ([ShareableHighlightModal.jsx](src/components/highlights/ShareableHighlightModal.jsx)) with opt-in public highlight publishing.
- **Insights & Reading Goals** (`/app/insights` — [InsightsPage.jsx](src/pages/app/InsightsPage.jsx)):
  - Combined, Books-only, and Games-only analytics across `Month`, `Year`, `All Time`, and `Custom` date ranges.
  - Daily reading timeline, Recharts visualizations, Bookmory historical aggregate view, and owner-only **Reading & Gaming Goals** ([ReadingGoals.jsx](src/components/diary/ReadingGoals.jsx)) with target progress bars and goal change history.

---

### G. Settings, Backup & Device Diagnostics (`/app/settings`)
- Theme, shelf decor, and calendar mode controls.
- **Full JSON Backup & Safe Restore** ([db.js](src/lib/db.js), [diaryRestore.js](src/services/diaryRestore.js)): Exports all canonical collections, legacy nested subcollections, public projections, and preferences; restores missing records non-destructively without overwriting existing cloud data (supports Web download and Android native Documents/Share).
- **Legacy Session Migration**: Previews and migrates legacy per-book reading sessions into canonical `users/{uid}/sessions`.
- **Diagnostics**: Live Firestore rules owner-access verifier ([firebaseAccessCheck.js](src/lib/firebaseAccessCheck.js)) and on-device **Frame Pacing** profiler (`requestAnimationFrame` + `PerformanceObserver` `longtask` monitor in [framePacing.js](src/lib/framePacing.js)).

---

## 4. Architecture, Privacy & Reliability

### Data & Security Model ([firestore.rules](firestore.rules), [firestore.indexes.json](firestore.indexes.json))
- **Strict Owner Isolation**: All private collections under `users/{uid}/*` (`books`, `games`, `sessions`, `libraryItems`, `attempts`, `historicalAggregates`, `journalEntries`, `goals`, and `private/notes`) require `request.auth != null && request.auth.uid == uid` matching the verified owner UID.
- **Public Projections Only**: `publicProfiles/{uid}/shelf` and `publicProfiles/{uid}/highlights` are readable publicly and written only by explicit opt-in via sanitized projection mappers ([publicProjection.js](src/domain/publicProjection.js)).
- **Offline-First & Tombstones**: Firestore IndexedDB persistence (`persistentLocalCache` + `persistentMultipleTabManager`), quota-resilient `localStorage` mirror, tombstone deletion tracking (`diary_deleted_ids_v1`) so offline deletes never resurrect, and complete private cache/storage purge on sign-out.
- **Crash Resilience**: Top-level and route-level [DiaryErrorBoundary.jsx](src/components/ui/DiaryErrorBoundary.jsx) with automatic one-time recovery on stale deploy `ChunkLoadError` plus a bounded, PII-redacted error ring buffer ([errorTelemetry.js](src/lib/errorTelemetry.js)).

### Caching & Performance Engineering
- **Code Splitting & Bundle Budgets**: `react-vendor` isolated from `recharts-vendor`, `DiaryShell` and heavy overlays lazy-loaded, `bookDescriptions.js` (138.9 KB) loaded on demand, `assetsInlineLimit: 0` keeping `realSpinesRegistry` at 7 KB, and Latin-subset `@fontsource` pruning (~634 KB saved).
- **Web Service Worker & Route Prefetching**: Production web-only [public/sw.js](public/sw.js) (disabled on Capacitor native) caching immutable `/assets/*`, stale-while-revalidate Steam stats, and a 150-entry external cover CDN cache while bypassing Firebase/Auth/search APIs. [routePrefetch.js](src/lib/routePrefetch.js) warms core Diary tabs on nav hover/focus/idle.
- **Runtime Data & API Caching**: 90s ref-counted warm Firestore listener pools (`books`, `games`, `sessions`, `journalEntries`, `publicShelf`, `historicalAggregates`, `goals`) with synchronous frame-0 page hydration, per-UID legacy session caching with surgical invalidation, bounded 10-min LRU caches + 8s `fetchWithTimeout` across external APIs, shared failed-image URL tombstones ([imageCache.js](src/lib/imageCache.js)), and parallelized backup/cloud-pull pipelines (`writeBatch` + bounded worker pool).

---

## 5. Tech Stack, Scripts & Deployment

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router 7 (`HashRouter`), Tailwind CSS 3.4, Vite 7, Recharts 3, React Icons |
| Mobile | Capacitor 8 (Android WebView, `@capacitor/filesystem`, `@capacitor/share`) |
| Cloud / DB | Firebase 13 (Auth + Cloud Firestore with IndexedDB persistence) |
| Testing & QA | Native `node:test` (**284 automated tests**), ESLint 9 (React Compiler hooks rules), custom bundle-budget & Phase 12 release gates |
| Hosting / CI | GitHub Pages (manual `DEPLOY_APPROVED` workflow), automated PR `verify.yml` (`lint`, `test`, `build`, `release:gates`, `verify:budget`), daily `steam-sync.yml` (skips no-op commits) |

### Key Commands (`package.json`)
- `npm run dev` — Local Vite dev server
- `npm run check` — Run lint + all 284 tests + production build
- `npm run verify:budget` — Enforce JS/CSS/font/chunk budgets against `dist/`
- `npm run release:gates` — Run Phase 12 source release readiness gates
- `npm run build:android` — Build `dist/` and prune ~5.2 MB of web-only portfolio PDFs/pages before `npx cap sync android`
- `npm run sync:steam` — Refresh `public/data/steam-stats.json` (only writes when stats change)
