import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import books from '../src/data/books.js';
import {
  BOOK_DIMENSIONS,
  resolveBookDimensions,
} from '../src/data/bookDimensions.js';
import {
  buildSeriesShelfRows,
  formatBookSeriesTag,
  resolveBookSeries,
  sortBooksBySeries,
} from '../src/data/bookSeries.js';
import { getBookSpineStyle } from '../src/components/library/bookSpinePalette.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('bookDimensions covers all 51 catalog books with physically valid mm measurements', () => {
  assert.equal(BOOK_DIMENSIONS.length, books.length);

  for (const book of books) {
    const dims = resolveBookDimensions(book);
    assert.equal(
      dims.isEstimated,
      false,
      `Catalog book "${book.title}" (id=${book.id}) must match researched dimensions`,
    );
    assert.ok(
      dims.heightMm >= 190 && dims.heightMm <= 250,
      `${book.title} heightMm (${dims.heightMm}) out of physical range`,
    );
    assert.ok(
      dims.thicknessMm >= 15 && dims.thicknessMm <= 65,
      `${book.title} thicknessMm (${dims.thicknessMm}) out of physical range`,
    );
    assert.ok(
      dims.heightMm > dims.widthMm && dims.widthMm > dims.thicknessMm,
      `${book.title} must satisfy heightMm > widthMm > thicknessMm`,
    );
  }
});

test('series editions align in height and real-world proportions hold across formats', () => {
  const byTitle = (needle) =>
    books.find((b) => b.title.toLowerCase().startsWith(needle.toLowerCase()));

  const caraval = getBookSpineStyle(byTitle('Caraval'));
  const legendary = getBookSpineStyle(byTitle('Legendary'));
  const finale = getBookSpineStyle(byTitle('Finale'));
  assert.equal(caraval.height, legendary.height, 'Caraval & Legendary US trade PBs must match height');
  assert.equal(caraval.height, finale.height, 'Caraval & Finale US trade PBs must match height');

  const bttm = getBookSpineStyle(byTitle('Better Than the Movies'));
  const nltm = getBookSpineStyle(byTitle('Nothing Like the Movies'));
  assert.equal(bttm.height, nltm.height, 'Better Than / Nothing Like the Movies US HCs must match height');
  assert.ok(nltm.width > bttm.width, 'Nothing Like the Movies (442p) must be thicker than Better Than the Movies (356p)');

  const alchemised = getBookSpineStyle(byTitle('Alchemised'));
  const loveGelato = getBookSpineStyle(byTitle('Love & Gelato'));
  assert.ok(alchemised.height > loveGelato.height + 15, 'Alchemised HC must be visibly taller than UK B-format Love & Gelato');
  assert.ok(alchemised.width > loveGelato.width + 20, 'Alchemised (1030p) must be visibly thicker than Love & Gelato (333p)');

  const divineRivals = getBookSpineStyle(byTitle('Divine Rivals'));
  const ruthlessVows = getBookSpineStyle(byTitle('Ruthless Vows'));
  assert.ok(Math.abs(divineRivals.height - ruthlessVows.height) <= 1, 'Divine Rivals & Ruthless Vows US HCs must match height');
  assert.ok(ruthlessVows.width > divineRivals.width, 'Ruthless Vows (420p) must be thicker than Divine Rivals (368p)');
});

test('fallback estimator is deterministic (no random hash heights) and matches title even without id/isbn', () => {
  // Title-only lookup (e.g., Firestore record with custom doc id and no ISBN)
  const titleOnly = getBookSpineStyle({ title: 'Once Upon a Broken Heart: Discover the global bestselling fairytale sensation' });
  assert.equal(titleOnly.dimensions.isEstimated, false);
  assert.equal(titleOnly.dimensions.heightMm, 196);

  // Two unknown books with same page count get identical deterministic height & width
  const a = getBookSpineStyle({ title: 'Unseen Novel Alpha', pages: 340 });
  const b = getBookSpineStyle({ title: 'Unseen Novel Beta', pages: 340 });
  assert.equal(a.dimensions.isEstimated, true);
  assert.equal(a.height, b.height, 'Unknown books with same format should not get random hash heights');
  assert.equal(a.width, b.width, 'Unknown books with same page count should have identical estimated thickness');
});

test('all 51 books have curated real spine webp assets registered in realSpinesRegistry.js', () => {
  const registrySrc = fs.readFileSync(
    path.join(root, 'src/components/library/realSpinesRegistry.js'),
    'utf8',
  );
  const imports = [...registrySrc.matchAll(/from '\.\.\/\.\.\/assets\/spines\/([^']+\.webp)'/g)].map(
    (m) => m[1],
  );
  assert.equal(imports.length, books.length, `Expected ${books.length} curated spine imports`);
  for (const filename of imports) {
    const abs = path.join(root, 'src/assets/spines', filename);
    assert.ok(fs.existsSync(abs), `Missing spine asset: ${filename}`);
    assert.ok(fs.statSync(abs).size > 1000, `Spine asset looks empty/corrupt: ${filename}`);
  }
});

test('sortBooksBySeries groups series in #1 -> #2 -> #3 reading order and keeps companion series adjacent', () => {
  const ordered = sortBooksBySeries(books);
  assert.equal(ordered.length, books.length);

  const indexOf = (prefix) =>
    ordered.findIndex((b) => b.title.toLowerCase().startsWith(prefix.toLowerCase()));

  // Caraval #1 -> #2 -> #3 -> #3.5, immediately followed by OUABH #1 -> #2 -> #3 (same author!)
  assert.equal(indexOf('legendary'), indexOf('caraval') + 1);
  assert.equal(indexOf('finale'), indexOf('legendary') + 1);
  assert.equal(indexOf('spectacular'), indexOf('finale') + 1);
  assert.equal(indexOf('once upon a broken heart'), indexOf('spectacular') + 1);
  assert.equal(indexOf('the ballad of never after'), indexOf('once upon a broken heart') + 1);
  assert.equal(indexOf('a curse for true love'), indexOf('the ballad of never after') + 1);

  // Other series in exact reading order
  assert.equal(indexOf('ruthless vows'), indexOf('divine rivals') + 1);
  assert.equal(indexOf('a fire endless'), indexOf('a river enchanted') + 1);
  assert.equal(indexOf('the wicked king'), indexOf('the cruel prince') + 1);
  assert.equal(indexOf('the queen of nothing'), indexOf('the wicked king') + 1);
  assert.equal(indexOf('foxglove'), indexOf('belladonna') + 1);
  assert.equal(indexOf('wisteria'), indexOf('foxglove') + 1);
  assert.equal(indexOf('two twisted crowns'), indexOf('one dark window') + 1);
  assert.equal(indexOf('rebel witch'), indexOf('heartless hunter') + 1);
  assert.equal(indexOf('crooked kingdom'), indexOf('six of crows') + 1);
  assert.equal(indexOf('nothing like the movies'), indexOf('better than the movies') + 1);
  assert.equal(indexOf('love & luck'), indexOf('love & gelato') + 1);

  // Parenthetical fallback works on newly added books
  const parsed = resolveBookSeries({ title: 'Iron Flame (The Empyrean, #2)', author: 'Rebecca Yarros' });
  assert.equal(parsed.series, 'The Empyrean');
  assert.equal(parsed.index, 2);
  assert.equal(formatBookSeriesTag({ title: 'Caraval' }), 'Caraval · Book 1');

  // Dedicated series rows cover all 51 books with zero drops
  const rows = buildSeriesShelfRows(books);
  const totalInRows = rows.reduce((sum, r) => sum + r.books.length, 0);
  assert.equal(totalInRows, books.length);
  assert.ok(rows.some((r) => r.label === 'Caraval' && r.books.length === 4));
  assert.ok(rows.some((r) => r.label === 'Emily Wilde' && r.books.length === 3));
});

test('detailed shelf plank textures and missing curated book covers are bundled on disk', () => {
  const shelfFiles = [
    'shelf-brass.webp',
    'shelf-walnut.webp',
    'shelf-oak.webp',
    'shelf-espresso.webp',
    'shelf-cream.webp',
    'pillar-brass.webp',
    'pillar-walnut.webp',
    'pillar-oak.webp',
    'pillar-espresso.webp',
    'pillar-cream.webp',
  ];
  for (const f of shelfFiles) {
    const abs = path.join(root, 'src/assets/decor/shelves', f);
    assert.ok(fs.existsSync(abs), `Missing shelf/pillar texture: ${f}`);
    assert.ok(fs.statSync(abs).size > 2000, `Shelf/pillar texture unexpectedly tiny: ${f}`);
  }

  for (const f of [
    'book-hardcover-shell.webp',
    'book-cover-texture.webp',
    'reading-pendant-lamp.webp',
    'reading-open-book.webp',
  ]) {
    const abs = path.join(root, 'src/assets/decor', f);
    assert.ok(fs.existsSync(abs), `Missing illustrated decor asset: ${f}`);
    assert.ok(fs.statSync(abs).size > 4000, `Decor asset unexpectedly tiny: ${f}`);
  }

  const coverFiles = [
    'belladonna.webp',
    'heartless-hunter.webp',
    'in-your-dreams.webp',
    'love-and-other-words.webp',
    'holding-up-the-universe.webp',
  ];
  for (const f of coverFiles) {
    const abs = path.join(root, 'src/assets/covers', f);
    assert.ok(fs.existsSync(abs), `Missing curated book cover: ${f}`);
    assert.ok(fs.statSync(abs).size > 5000, `Curated cover unexpectedly tiny: ${f}`);
  }

  const shelfSrc = fs.readFileSync(path.join(root, 'src/components/library/TactileShelf.jsx'), 'utf8');
  assert.match(shelfSrc, /-mx-4 sm:-mx-6/);
  assert.match(shelfSrc, /resolveShelfPlankArt/);
});
