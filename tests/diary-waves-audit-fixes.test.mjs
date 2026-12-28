import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('Wave A: DiarySheetModal stabilizes onClose via ref, uses shared scrollLock, and auto-dismisses toast', () => {
  const modal = read('src/components/ui/DiarySheetModal.jsx');
  assert.match(modal, /onCloseRef\.current/);
  assert.match(modal, /\}, \[isOpen\]\);/);
  assert.match(modal, /acquireBodyScrollLock/);
  assert.match(modal, /window\.setTimeout/);
});

test('Wave A: DiarySelect handles Escape in capture phase and portals with diary-portal', () => {
  const select = read('src/components/ui/DiarySelect.jsx');
  assert.match(select, /stopImmediatePropagation/);
  assert.match(select, /addEventListener\('keydown', onCaptureKeyDown, true\)/);
  assert.match(select, /diary-portal diary-select-options/);
});

test('Wave A: index.html enables viewport-fit=cover and DiaryShell syncs darkMode with diaryTheme', () => {
  const html = read('index.html');
  assert.match(html, /viewport-fit=cover/);

  const shell = read('src/components/diary/DiaryShell.jsx');
  assert.match(shell, /export function useDiaryToast/);
  assert.match(shell, /if \(darkMode !== themeMeta\.isDark\)/);
  assert.doesNotMatch(shell, /themeMeta\.isDark \|\| darkMode/);

  const settings = read('src/pages/app/SettingsPage.jsx');
  assert.match(settings, /setDarkMode\(meta\.isDark\)/);
  assert.doesNotMatch(settings, /<DiaryToast/);
});

test('Wave A: zero window.alert / window.confirm and zero backdrop-blur across all Diary pages', () => {
  const diaryFiles = [
    'src/pages/app/HomePage.jsx',
    'src/pages/app/BooksPage.jsx',
    'src/pages/app/GamesPage.jsx',
    'src/pages/app/BookDetailPage.jsx',
    'src/pages/app/GameDetailPage.jsx',
    'src/pages/app/CalendarPage.jsx',
    'src/pages/app/JournalPage.jsx',
    'src/pages/app/SettingsPage.jsx',
    'src/pages/app/InsightsPage.jsx',
    'src/components/diary/AdvancedInsights.jsx',
    'src/components/diary/PremiumInsights.jsx',
    'src/components/diary/ReadingGoals.jsx',
    'src/components/diary/DailyReadingTimeline.jsx',
  ];

  for (const rel of diaryFiles) {
    const src = read(rel);
    assert.doesNotMatch(src, /\bwindow\.(alert|confirm)\s*\(/, `${rel} must not use native window.alert/confirm`);
    assert.doesNotMatch(src, /(^|[^.\w])alert\s*\(/m, `${rel} must not use bare alert()`);
    assert.doesNotMatch(src, /backdrop-blur/, `${rel} must not use backdrop-blur for 60fps Android WebView`);
  }
});

test('Wave A: public LibraryPage tab switcher clears/updates ?tab and BookModal portals to document.body', () => {
  const lib = read('src/pages/LibraryPage.jsx');
  assert.match(lib, /setSearchParams\(next, \{ replace: true \}\)/);

  const modal = read('src/components/library/BookModal.jsx');
  assert.match(modal, /createPortal\(/);
  assert.match(modal, /acquireBodyScrollLock/);
});

test('Wave A/B: offline saves do not hang and Timer/Calendar/Journal field bugs are fixed', () => {
  const repo = read('src/domain/repository/diaryRepository.js');
  assert.match(repo, /navigator\.onLine === false/);

  const db = read('src/lib/db.js');
  assert.match(db, /getDeletedIdsSet\(\)/);
  assert.match(db, /customShelves/);
  assert.match(db, /spine:/);

  const timer = read('src/context/TimerContext.jsx');
  assert.match(timer, /itemTitle: currentTimer\.itemTitle/);
  assert.match(timer, /setTimerGoalMinutes/);

  const cal = read('src/pages/app/CalendarPage.jsx');
  assert.match(cal, /session\.notes \|\| session\.note/);
  assert.match(cal, /LogPastSessionSheet/);
  assert.match(cal, /selectedDayNotes/);

  const journal = read('src/pages/app/JournalPage.jsx');
  assert.match(journal, /openEditModal/);
  assert.match(journal, /mediaTitle:/);
  assert.match(journal, /mediaCover:/);
  assert.match(journal, /getCurrentLocalDateKey/);
});

test('Wave C: bookSpinePalette supports ?default=false, luminance contrast, sqrt thickness, and custom spine overrides', async () => {
  const mod = await import(pathToFileURL(path.join(root, 'src/components/library/bookSpinePalette.js')).href);
  const olUrl = mod.getBookCoverUrl({ coverId: 12345 }, 'M');
  assert.match(olUrl, /default=false/);

  const isbnUrl = mod.getBookCoverUrl({ isbn: '978-0-385-53322-5' }, 'L');
  assert.match(isbnUrl, /covers\.openlibrary\.org\/b\/isbn\/9780385533225-L\.jpg\?default=false/);

  const thin = mod.getBookSpineStyle({ title: 'Short', pages: 90 });
  const epic = mod.getBookSpineStyle({ title: 'Epic', pages: 1100 });
  assert.ok(epic.width > thin.width + 12, '1100p book spine must be visibly wider than 90p novella');

  const custom = mod.getBookSpineStyle({
    title: 'Custom',
    spine: { bg: '#FFF6E8', texture: 'ribbed', bandStyle: 'band', font: 'script' },
  });
  assert.equal(custom.bg, '#FFF6E8');
  assert.equal(custom.ink, '#221710', 'light custom cloth must automatically receive dark ink');
  assert.equal(custom.texture, 'ribbed');
  assert.equal(custom.bandStyle, 'band');
  assert.equal(custom.font, 'script');
});

test('Wave C/D/E: Cover Finder, Spine Studio, Shelf Decor Studio, and migrated Detail/Games pages are wired', () => {
  const ol = read('src/lib/openlibrary.js');
  assert.match(ol, /googleapis\.com\/books\/v1\/volumes/);
  assert.match(ol, /export async function searchCoverCandidates/);

  const cover = read('src/components/ui/DiaryBookCover.jsx');
  assert.match(cover, /naturalWidth <= 1/);
  assert.match(cover, /onError/);

  const books = read('src/pages/app/BooksPage.jsx');
  assert.match(books, /SpineStudioSheet/);
  assert.match(books, /ShelfDecorStudioSheet/);
  assert.match(books, /searchCoverCandidates/);
  assert.match(books, /compressImageFileToDataUrl/);

  const shelf = read('src/components/library/TactileShelf.jsx');
  assert.match(shelf, /ShelfReadingClockDecor/);
  assert.match(shelf, /ShelfCatDecor/);
  assert.match(shelf, /ShelfBookStackDecor/);

  const bookDetail = read('src/pages/app/BookDetailPage.jsx');
  assert.match(bookDetail, /watchJournalEntries/);
  assert.match(bookDetail, /SpineStudioSheet/);
  assert.doesNotMatch(bookDetail, /bg-white dark:bg-gray-900/);

  const gameDetail = read('src/pages/app/GameDetailPage.jsx');
  assert.match(gameDetail, /timedSessionHours/);
  assert.doesNotMatch(gameDetail, /bg-white dark:bg-gray-900/);

  const games = read('src/pages/app/GamesPage.jsx');
  assert.match(games, /useTimer/);
  assert.match(games, /ShelfPlankBar/);
  assert.match(games, /GameQuickPeekSheet/);
  assert.match(games, /DiaryGameCover/);
  assert.doesNotMatch(games, /bg-white dark:bg-gray-900/);
});

test('UX polish: writing-first note composer hierarchy and left/right shelf decor with hanging vines', () => {
  const journal = read('src/pages/app/JournalPage.jsx');
  assert.match(journal, /diary-note-canvas/);
  assert.match(journal, /openMetaPanel/);
  assert.match(journal, /initialFocusRef=\{noteBodyRef\}/);
  // Ensure the primary writing canvas comes BEFORE the optional metadata link/tag panels
  assert.ok(
    journal.indexOf('diary-note-canvas') < journal.indexOf('openMetaPanel === \'link\''),
    'Note writing canvas must appear above secondary metadata controls',
  );

  const modal = read('src/components/ui/DiarySheetModal.jsx');
  assert.match(modal, /diary-sheet-scroll/);
  assert.match(modal, /initialFocusRefRef/);

  const css = read('src/styles/diary-themes.css');
  assert.match(css, /\.diary-sheet-scroll/);
  assert.match(css, /@keyframes diary-vine-sway/);
  assert.match(css, /\.diary-vine-sway/);

  const shelf = read('src/components/library/TactileShelf.jsx');
  assert.match(shelf, /export function ShelfHangingVineDecor/);
  assert.match(shelf, /export function ShelfHorizontalWireVine/);
  assert.match(shelf, /export function ShelfHangingLights/);
  assert.match(shelf, /ShelfBookTreeDecor/);
  assert.match(shelf, /ShelfPlankBar/);
  assert.match(shelf, /decorPlacement/);
  assert.match(shelf, /hangingVines/);
  assert.match(shelf, /hangingLights/);
  assert.match(shelf, /leftProp/);
  assert.match(shelf, /urn-palm\.webp/);
  assert.match(shelf, /hanging-vine-pothos\.webp/);
  assert.match(shelf, /horizontal-wire-vine\.webp/);
  assert.match(shelf, /hanging-shelf-lights\.webp/);

  const studio = read('src/components/library/ShelfDecorStudioSheet.jsx');
  assert.match(studio, /Hanging shelf vines/);
  assert.match(studio, /Hanging shelf lights/);
  assert.match(studio, /decorPlacement/);
  assert.match(studio, /ShelfDecorPreview/);

  const home = read('src/components/home/HomeHighlights.jsx');
  assert.match(home, /ShelfHangingVineDecor/);
  assert.match(home, /ShelfPlantDecor/);
  assert.match(home, /homeSpineStyle/);

  const imgTools = read('src/lib/imageTools.js');
  assert.match(imgTools, /export function readImageFileToSource/);
  assert.match(imgTools, /export function cropImageRegionToDataUrl/);

  const spineStudio = read('src/components/library/SpineStudioSheet.jsx');
  assert.match(spineStudio, /cropImageRegionToDataUrl/);
  assert.match(spineStudio, /Spine image URL/);

  const slicer = read('src/components/library/ShelfPhotoSlicerSheet.jsx');
  assert.match(slicer, /Slice spines from shelf photo/);
  assert.match(slicer, /Horizontal stack \(90°\)/);
  assert.match(slicer, /rotateDegrees:/);
  assert.match(slicer, /<DiarySelect/);
  assert.doesNotMatch(slicer, /backdrop-blur/);
  assert.doesNotMatch(slicer, /<select\b/);

  const registry = read('src/components/library/realSpinesRegistry.js');
  assert.match(registry, /fake-skating\.webp/);
  assert.match(registry, /nothing-like-the-movies\.webp/);
  assert.match(registry, /better-than-the-movies\.webp/);
});
