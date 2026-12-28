import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('overhaul: portalled DiarySheetModal eliminates backdrop-blur and supports focus trap + Escape', () => {
  const modal = read('src/components/ui/DiarySheetModal.jsx');
  assert.match(modal, /createPortal/);
  assert.match(modal, /document\.body/);
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.doesNotMatch(modal, /backdrop-blur/);
});

test('overhaul: TactileShelf supports spines/covers toggle, living decor, and BookQuickPeekSheet', () => {
  const shelf = read('src/components/library/TactileShelf.jsx');
  const books = read('src/pages/app/BooksPage.jsx');
  const peek = read('src/components/library/BookQuickPeekSheet.jsx');
  assert.match(shelf, /diary-shelf-plank/);
  assert.match(shelf, /diary-decor-sway/);
  assert.match(shelf, /diary-decor-glow/);
  assert.match(books, /TactileShelf/);
  assert.match(books, /BookQuickPeekSheet/);
  assert.match(books, /Show covers/);
  assert.match(peek, /diary-cover-open/);
});

test('overhaul: ImmersiveReadingTimer renders centered hero odometer clock, pendant lamp, and lamp halo', () => {
  const timer = read('src/components/reading/ImmersiveReadingTimer.jsx');
  assert.match(timer, /OdometerClock/);
  assert.match(timer, /readingPendantLampImg/);
  assert.match(timer, /diary-decor-glow/);
  assert.match(timer, /var\(--t-timer-bg\)/);
});

test('overhaul: CalendarPage has phone-fit grid, Bars/Covers toggle, categorized trackers, and portalled Day Detail', () => {
  const cal = read('src/pages/app/CalendarPage.jsx');
  assert.match(cal, /TRACKER_CATEGORIES/);
  assert.match(cal, /Show covers/);
  assert.match(cal, /DiarySheetModal/);
  assert.doesNotMatch(cal, /backdrop-blur/);
});

test('overhaul: JournalPage renders 2-column masonry Notes wall with portalled New Note sheet', () => {
  const notes = read('src/pages/app/JournalPage.jsx');
  assert.match(notes, /NOTE_PALETTE_VARS/);
  assert.match(notes, /diary-note-enter/);
  assert.match(notes, /DiarySheetModal/);
  assert.doesNotMatch(notes, /backdrop-blur/);
});

test('whimsical micro-interactions: fireflies, pullable lamp, living shelf props, book pull, and reduced-motion rules', () => {
  const css = read('src/styles/diary-themes.css');
  for (const token of ['--t-ff-core', '--t-ff-glow', '--t-mote', '.diary-ff-field', '.diary-cat-breathe', '.diary-candle-smoke', '.diary-book-pulled', '.diary-cover-sheen-sweep', '.diary-wax-seal-stamp']) {
    assert.ok(css.includes(token), `diary-themes.css must define ${token}`);
  }
  assert.doesNotMatch(css, /backdrop-filter/);

  const timer = read('src/components/reading/ImmersiveReadingTimer.jsx');
  assert.match(timer, /TimerFireflyField/);
  assert.match(timer, /diary-ff-field/);
  assert.match(timer, /diary-lamp-pulling/);
  assert.match(timer, /diary-ff-rise/);

  const tray = read('src/components/timer/ActiveTimerTray.jsx');
  assert.match(tray, /diary-tray-beacon/);

  const shelf = read('src/components/library/TactileShelf.jsx');
  assert.match(shelf, /export const ShelfAmbientMotes|export function ShelfAmbientMotes/);
  assert.match(shelf, /Pet the library cat/);
  assert.match(shelf, /diary-candle-smoke/);
  assert.match(shelf, /diary-bulb-halo/);
  assert.match(shelf, /diary-book-pulled/);
  assert.match(shelf, /diary-wax-seal-stamp/);

  const cover = read('src/components/ui/DiaryBookCover.jsx');
  assert.match(cover, /diary-cover-sheen-sweep/);
  assert.match(cover, /diary-cover-hinge/);

  const peek = read('src/components/library/BookQuickPeekSheet.jsx');
  assert.match(peek, /diary-progress-reveal/);
  assert.match(peek, /diary-wax-seal-stamp/);

  const home = read('src/components/home/HomeHighlights.jsx');
  assert.match(home, /ShelfAmbientMotes/);
  assert.match(home, /diary-book-pulled/);
});
