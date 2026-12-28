import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function walkSourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'assets') continue;
      walkSourceFiles(full, out);
    } else if (/\.(js|jsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test('Revamp Parity: zero backdrop-blur and zero transition-all across all active src files', () => {
  const files = walkSourceFiles(path.join(root, 'src'));
  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /backdrop-blur/, `${rel} must not use backdrop-blur`);
    assert.doesNotMatch(content, /transition-all/, `${rel} must not use transition-all`);
  }
});

test('Revamp Parity: rewindCard passes string destination and renders all 3 Diary themes', async () => {
  const src = read('src/domain/rewindCard.js');
  assert.match(src, /saveCalendarPng\(blob,\s*`diary-rewind-\$\{rewind\.year\}\.png`,\s*'downloads'\)/);

  const mod = await import(pathToFileURL(path.join(root, 'src/domain/rewindCard.js')).href);
  const sample = { year: 2026, booksCompleted: 12, gamesCompleted: 5, pages: 3200, bookMinutes: 1800, gameMinutes: 900 };
  const nightSvg = mod.buildRewindSvg(sample, 'night');
  const paperSvg = mod.buildRewindSvg(sample, 'paper');
  const popSvg = mod.buildRewindSvg(sample, 'pop');

  assert.match(nightSvg, /#1F1512/);
  assert.match(paperSvg, /#F6EEDF/);
  assert.match(popSvg, /#FFE58A/);
  assert.notEqual(nightSvg, paperSvg);
  assert.notEqual(paperSvg, popSvg);
});

test('Revamp Parity: DiaryErrorBoundary removes invalid CSS undefined fallbacks and isolates public vs diary routes', () => {
  const boundary = read('src/components/ui/DiaryErrorBoundary.jsx');
  assert.doesNotMatch(boundary, /var\(--t-[^)]*undefined\)/);
  assert.doesNotMatch(boundary, /--t-accent-soft/);
  assert.match(boundary, /isDiaryLocation/);
  assert.match(boundary, /diary-font-head/);
});

test('Revamp Parity: Games library/detail, Journal draft guard, and BookDetail canonical sessions are wired', () => {
  const gamesPage = read('src/pages/app/GamesPage.jsx');
  assert.match(gamesPage, /DiaryShell/);
  assert.doesNotMatch(gamesPage, /BottomTabs/);
  assert.match(gamesPage, /ShelfDecorStudioSheet/);
  assert.match(gamesPage, /compressImageFileToDataUrl/);

  const gameDetail = read('src/pages/app/GameDetailPage.jsx');
  assert.match(gameDetail, /DiaryGameCover/);
  assert.match(gameDetail, /LogPastSessionSheet/);
  assert.match(gameDetail, /handleToggleFavorite/);

  const bookDetail = read('src/pages/app/BookDetailPage.jsx');
  assert.match(bookDetail, /getDiaryRepository/);
  assert.doesNotMatch(bookDetail, /addReadingSession\(/);

  const journal = read('src/pages/app/JournalPage.jsx');
  assert.match(journal, /useEditorDraftGuard/);
  assert.match(journal, /ConfirmDiscardDialog/);
  assert.match(journal, /observePublicHighlights/);

  const db = read('src/lib/db.js');
  assert.match(db, /favorite:\s*Boolean\(gameData\?\.favorite\)/);
  assert.match(db, /customShelves:\s*Array\.isArray\(gameData\?\.customShelves\)/);
  assert.match(db, /PUBLIC_REFRESH_QUEUE_KEY/);

  const auth = read('src/context/AuthContext.jsx');
  assert.match(auth, /clearReadingGoalsCache/);
});

test('Revamp Parity: Public LibraryPage lazy-loads Recharts analytics and BookModal', () => {
  const lib = read('src/pages/LibraryPage.jsx');
  assert.doesNotMatch(lib, /from ['"]recharts['"]/);
  assert.match(lib, /PublicGamesAnalytics/);
  assert.match(lib, /lazy\(/);
});
