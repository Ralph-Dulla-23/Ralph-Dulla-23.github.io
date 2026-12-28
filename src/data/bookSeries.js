// Canonical series & author-cluster metadata for realistic bookshelf organization.
// Pure JS so both Vite app and Node unit tests can import directly.
import { normalizeDimensionKey } from './bookDimensions.js';

const SERIES_CATALOG = Object.freeze([
  // Stephanie Garber — Caraval universe
  { id: '7990753', title: 'Caraval', series: 'Caraval', index: 1, authorGroup: 'Stephanie Garber', vibe: 'fantasy' },
  { id: '9242465', title: 'Legendary', series: 'Caraval', index: 2, authorGroup: 'Stephanie Garber', vibe: 'fantasy' },
  { id: '8802288', title: 'Finale', series: 'Caraval', index: 3, authorGroup: 'Stephanie Garber', vibe: 'fantasy' },
  { id: '15155801', title: 'Spectacular', series: 'Caraval', index: 3.5, authorGroup: 'Stephanie Garber', vibe: 'fantasy' },

  // Stephanie Garber — Once Upon a Broken Heart (companion trilogy right after Caraval)
  { id: '15174244', title: 'Once Upon a Broken Heart', series: 'Once Upon a Broken Heart', index: 1, authorGroup: 'Stephanie Garber', vibe: 'fantasy' },
  { id: '15089716', title: 'The Ballad of Never After', series: 'Once Upon a Broken Heart', index: 2, authorGroup: 'Stephanie Garber', vibe: 'fantasy' },
  { id: '15089644', title: 'A Curse for True Love', series: 'Once Upon a Broken Heart', index: 3, authorGroup: 'Stephanie Garber', vibe: 'fantasy' },

  // Rebecca Ross — Letters of Enchantment & Elements of Cadence
  { id: '13268161', title: 'Divine Rivals', series: 'Letters of Enchantment', index: 1, authorGroup: 'Rebecca Ross', vibe: 'fantasy' },
  { id: '14572083', title: 'Ruthless Vows', series: 'Letters of Enchantment', index: 2, authorGroup: 'Rebecca Ross', vibe: 'fantasy' },
  { id: '12638430', title: 'A River Enchanted', series: 'Elements of Cadence', index: 1, authorGroup: 'Rebecca Ross', vibe: 'fantasy' },
  { id: '13533959', title: 'A Fire Endless', series: 'Elements of Cadence', index: 2, authorGroup: 'Rebecca Ross', vibe: 'fantasy' },

  // Holly Black — The Folk of the Air
  { id: '8361789', title: 'The Cruel Prince', series: 'The Folk of the Air', index: 1, authorGroup: 'Holly Black', vibe: 'fantasy' },
  { id: '8361788', title: 'The Wicked King', series: 'The Folk of the Air', index: 2, authorGroup: 'Holly Black', vibe: 'fantasy' },
  { id: '9146990', title: 'The Queen of Nothing', series: 'The Folk of the Air', index: 3, authorGroup: 'Holly Black', vibe: 'fantasy' },

  // Adalyn Grace — Belladonna
  { id: '12905843', title: 'Belladonna', series: 'Belladonna', index: 1, authorGroup: 'Adalyn Grace', vibe: 'fantasy' },
  { id: '14374844', title: 'Foxglove', series: 'Belladonna', index: 2, authorGroup: 'Adalyn Grace', vibe: 'fantasy' },
  { id: '14680501', title: 'Wisteria', series: 'Belladonna', index: 3, authorGroup: 'Adalyn Grace', vibe: 'fantasy' },

  // Heather Fawcett — Emily Wilde
  { id: '13131596', title: "Emily Wilde's Encyclopaedia of Faeries", series: 'Emily Wilde', index: 1, authorGroup: 'Heather Fawcett', vibe: 'fantasy' },
  { id: '14562407', title: "Emily Wilde's Map of the Otherlands", series: 'Emily Wilde', index: 2, authorGroup: 'Heather Fawcett', vibe: 'fantasy' },
  { id: '14845203', title: "Emily Wilde's Compendium of Lost Tales", series: 'Emily Wilde', index: 3, authorGroup: 'Heather Fawcett', vibe: 'fantasy' },

  // Rachel Gillig — The Shepherd King
  { id: '12431959', title: 'One Dark Window', series: 'The Shepherd King', index: 1, authorGroup: 'Rachel Gillig', vibe: 'fantasy' },
  { id: '15166099', title: 'Two Twisted Crowns', series: 'The Shepherd King', index: 2, authorGroup: 'Rachel Gillig', vibe: 'fantasy' },

  // Kristen Ciccarelli — The Crimson Moth
  { id: '15115321', title: 'Heartless Hunter', series: 'The Crimson Moth', index: 1, authorGroup: 'Kristen Ciccarelli', vibe: 'fantasy' },
  { id: '15166152', title: 'Rebel Witch', series: 'The Crimson Moth', index: 2, authorGroup: 'Kristen Ciccarelli', vibe: 'fantasy' },

  // Leigh Bardugo — Six of Crows
  { id: '14813307', title: 'Six of Crows', series: 'Six of Crows', index: 1, authorGroup: 'Leigh Bardugo', vibe: 'fantasy' },
  { id: '12667428', title: 'Crooked Kingdom', series: 'Six of Crows', index: 2, authorGroup: 'Leigh Bardugo', vibe: 'fantasy' },

  // Lynn Painter — Better Than the Movies + YA rom-coms
  { id: '14391695', title: 'Better Than the Movies', series: 'Better Than the Movies', index: 1, authorGroup: 'Lynn Painter', vibe: 'romance' },
  { id: '15150672', title: 'Nothing Like the Movies', series: 'Better Than the Movies', index: 2, authorGroup: 'Lynn Painter', vibe: 'romance' },
  { id: '13773782', title: 'Betting on You', series: null, index: null, authorGroup: 'Lynn Painter', vibe: 'romance' },
  { id: '15139935', title: 'Fake Skating', series: null, index: null, authorGroup: 'Lynn Painter', vibe: 'romance' },

  // Jenna Evans Welch — Love & Gelato
  { id: '8074552', title: 'Love & Gelato', series: 'Love & Gelato', index: 1, authorGroup: 'Jenna Evans Welch', vibe: 'romance' },
  { id: '9227891', title: 'Love & Luck', series: 'Love & Gelato', index: 2, authorGroup: 'Jenna Evans Welch', vibe: 'romance' },

  // Sarah Adams — When in Rome
  { id: '13220855', title: 'Practice Makes Perfect', series: 'When in Rome', index: 2, authorGroup: 'Sarah Adams', vibe: 'romance' },
  { id: '14840894', title: 'Beg, Borrow, or Steal', series: 'When in Rome', index: 3, authorGroup: 'Sarah Adams', vibe: 'romance' },
  { id: '12366237', title: 'In Your Dreams', series: 'When in Rome', index: 4, authorGroup: 'Sarah Adams', vibe: 'romance' },

  // Ali Hazelwood — STEM romances
  { id: '10601402', title: 'The Love Hypothesis', series: null, index: null, authorGroup: 'Ali Hazelwood', vibe: 'romance' },
  { id: '13264824', title: 'Love, Theoretically', series: null, index: null, authorGroup: 'Ali Hazelwood', vibe: 'romance' },

  // Liana Cincotti
  { id: '15107508', title: 'Picking Daisies on Sundays', series: 'Picking Daisies on Sundays', index: 1, authorGroup: 'Liana Cincotti', vibe: 'romance' },
  { id: "don't-be-in-love", title: "Don't Be In Love", series: null, index: null, authorGroup: 'Liana Cincotti', vibe: 'romance' },

  // Fantasy standalones
  { id: '15137810', title: 'Alchemised', series: null, index: null, authorGroup: 'SenLinYu', vibe: 'fantasy' },
  { id: 'the-sword-of-kaigen', title: 'The Sword of Kaigen', series: null, index: null, authorGroup: 'M.L. Wang', vibe: 'fantasy' },
  { id: '15234911', title: 'The Sun and the Starmaker', series: null, index: null, authorGroup: 'Rachel Griffin', vibe: 'fantasy' },
  { id: '10641293', title: 'So This Is Love', series: 'A Twisted Tale', index: 9, authorGroup: 'Elizabeth Lim', vibe: 'fantasy' },
  { id: '12954164', title: 'If You Could See the Sun', series: null, index: null, authorGroup: 'Ann Liang', vibe: 'fantasy' },

  // Contemporary romance & YA standalones
  { id: '13186198', title: 'Yours Truly', series: 'Part of Your World', index: 2, authorGroup: 'Abby Jimenez', vibe: 'romance' },
  { id: '14625690', title: 'Funny Story', series: null, index: null, authorGroup: 'Emily Henry', vibe: 'romance' },
  { id: '15098632', title: 'The Seven Year Slip', series: null, index: null, authorGroup: 'Ashley Poston', vibe: 'romance' },
  { id: '15100497', title: 'Love and Other Words', series: null, index: null, authorGroup: 'Christina Lauren', vibe: 'romance' },
  { id: '9335238', title: 'You Deserve Each Other', series: null, index: null, authorGroup: 'Sarah Hogle', vibe: 'romance' },
  { id: '10326208', title: 'Luna and the Lie', series: null, index: null, authorGroup: 'Mariana Zapata', vibe: 'romance' },
  { id: '8841085', title: 'Holding Up the Universe', series: null, index: null, authorGroup: 'Jennifer Niven', vibe: 'ya' },
]);

const SERIES_BY_ID = new Map();
const SERIES_BY_TITLE = new Map();

for (const entry of SERIES_CATALOG) {
  SERIES_BY_ID.set(String(entry.id).trim().toLowerCase(), entry);
  const titleKey = normalizeDimensionKey(entry.title);
  if (titleKey) SERIES_BY_TITLE.set(titleKey, entry);
}

// Parse parenthetical series tags on newly added books, e.g. "Book Title (Series Name, #2)"
function parseParentheticalSeries(title = '') {
  const match = String(title).match(/\(([^()]+?)(?:,\s*|\s+)#(\d+(?:\.\d+)?)\)\s*$/);
  if (!match) return null;
  return {
    series: match[1].trim(),
    index: Number(match[2]),
  };
}

function inferVibe(book) {
  const genres = Array.isArray(book?.genres) ? book.genres.map((g) => String(g).toLowerCase()) : [];
  if (genres.some((g) => g.includes('fantasy') || g.includes('romantasy') || g.includes('fae') || g.includes('sci-fi'))) {
    return 'fantasy';
  }
  if (genres.some((g) => g.includes('romance') || g.includes('rom com') || g.includes('chick lit'))) {
    return 'romance';
  }
  return 'ya';
}

function primaryAuthorName(book) {
  const raw = Array.isArray(book?.authors) && book.authors[0] ? book.authors[0] : book?.author || '';
  return String(raw).split(',')[0].trim();
}

export function resolveBookSeries(book) {
  if (!book || typeof book !== 'object') {
    return { series: null, index: null, authorGroup: '', vibe: 'fantasy' };
  }

  // Respect explicit user/record metadata if ever provided
  if (book.series && typeof book.series === 'string') {
    return {
      series: book.series.trim(),
      index: Number.isFinite(Number(book.seriesIndex)) ? Number(book.seriesIndex) : null,
      authorGroup: primaryAuthorName(book),
      vibe: inferVibe(book),
    };
  }

  const idKey = String(book.id || '').trim().toLowerCase();
  const titleKey = normalizeDimensionKey(book.title || '');
  const match = (idKey && SERIES_BY_ID.get(idKey)) || (titleKey && SERIES_BY_TITLE.get(titleKey)) || null;
  if (match) {
    return {
      series: match.series,
      index: match.index,
      authorGroup: match.authorGroup,
      vibe: match.vibe,
    };
  }

  const parsed = parseParentheticalSeries(book.title);
  return {
    series: parsed?.series || null,
    index: parsed?.index ?? null,
    authorGroup: primaryAuthorName(book),
    vibe: inferVibe(book),
  };
}

/**
 * Returns a stable cluster key for books that belong shoulder-to-shoulder on the shelf
 * (same series first; otherwise same author when that author has multiple books in the list).
 */
export function getBookClusterKey(book, authorCounts = null) {
  const info = resolveBookSeries(book);
  if (info.series) return `series:${info.series.toLowerCase()}`;
  const authorKey = info.authorGroup.toLowerCase();
  if (authorKey && authorCounts && (authorCounts.get(authorKey) || 0) >= 2) {
    return `author:${authorKey}`;
  }
  return null;
}

const VIBE_ORDER = { fantasy: 0, romance: 1, ya: 2 };

/**
 * Sorts a list of books into realistic bookshelf order:
 * 1. Multi-book series grouped tightly in #1 -> #2 -> #3 reading order
 *    (keeping companion series by the same author right next to each other, e.g. Caraval -> OUABH)
 * 2. Multi-book same-author clusters grouped together (e.g. Lynn Painter, Ali Hazelwood, Liana Cincotti)
 * 3. Standalones grouped neatly by genre vibe (Fantasy -> Romance -> YA)
 */
export function sortBooksBySeries(list) {
  if (!Array.isArray(list) || list.length <= 1) return Array.isArray(list) ? [...list] : [];

  const decorated = list.map((book, originalIndex) => ({
    book,
    originalIndex,
    info: resolveBookSeries(book),
  }));

  // Count how many books belong to each series & each author in THIS shelf subset
  const seriesCounts = new Map();
  const authorCounts = new Map();
  for (const item of decorated) {
    if (item.info.series) {
      const sk = item.info.series.toLowerCase();
      seriesCounts.set(sk, (seriesCounts.get(sk) || 0) + 1);
    }
    if (item.info.authorGroup) {
      const ak = item.info.authorGroup.toLowerCase();
      authorCounts.set(ak, (authorCounts.get(ak) || 0) + 1);
    }
  }

  // Group into cohesive author/series blocks so companion series by the same author stay adjacent
  const blocks = new Map();
  for (const item of decorated) {
    const sk = item.info.series ? item.info.series.toLowerCase() : null;
    const ak = item.info.authorGroup ? item.info.authorGroup.toLowerCase() : '';
    const isMultiSeries = Boolean(sk && (seriesCounts.get(sk) || 0) >= 2);
    const isMultiAuthor = Boolean(ak && (authorCounts.get(ak) || 0) >= 2);

    const blockKey = isMultiAuthor
      ? `author:${ak}`
      : isMultiSeries
        ? `series:${sk}`
        : `single:${item.originalIndex}`;

    let block = blocks.get(blockKey);
    if (!block) {
      block = {
        key: blockKey,
        vibe: item.info.vibe,
        hasMultiSeries: false,
        items: [],
        earliestOrder: item.originalIndex,
      };
      blocks.set(blockKey, block);
    }
    if (isMultiSeries) block.hasMultiSeries = true;
    block.items.push(item);
    block.earliestOrder = Math.min(block.earliestOrder, item.originalIndex);
  }

  // Sort items INSIDE each block: multi-book series first (in series #1->#2->#3 order), then standalones by that author
  const seriesOrderByName = new Map();
  for (const entry of SERIES_CATALOG) {
    if (entry.series && !seriesOrderByName.has(entry.series.toLowerCase())) {
      seriesOrderByName.set(entry.series.toLowerCase(), seriesOrderByName.size);
    }
  }

  for (const block of blocks.values()) {
    block.items.sort((a, b) => {
      const sa = a.info.series ? a.info.series.toLowerCase() : null;
      const sb = b.info.series ? b.info.series.toLowerCase() : null;
      const aInSeries = Boolean(sa && (seriesCounts.get(sa) || 0) >= 2);
      const bInSeries = Boolean(sb && (seriesCounts.get(sb) || 0) >= 2);
      if (aInSeries !== bInSeries) return aInSeries ? -1 : 1;
      if (sa && sb && sa !== sb) {
        const oa = seriesOrderByName.has(sa) ? seriesOrderByName.get(sa) : 999;
        const ob = seriesOrderByName.has(sb) ? seriesOrderByName.get(sb) : 999;
        if (oa !== ob) return oa - ob;
        return sa.localeCompare(sb);
      }
      if (sa && sa === sb) {
        const ia = a.info.index ?? 999;
        const ib = b.info.index ?? 999;
        if (ia !== ib) return ia - ib;
      }
      return String(a.book.title || '').localeCompare(String(b.book.title || ''));
    });
  }

  // Order blocks: multi-book series / author collections first (Fantasy -> Romance -> YA), then standalones (Fantasy -> Romance -> YA)
  const orderedBlocks = Array.from(blocks.values()).sort((a, b) => {
    const aTier = a.hasMultiSeries ? 0 : a.items.length >= 2 ? 1 : 2;
    const bTier = b.hasMultiSeries ? 0 : b.items.length >= 2 ? 1 : 2;
    if (aTier !== bTier) return aTier - bTier;

    const va = VIBE_ORDER[a.vibe] ?? 2;
    const vb = VIBE_ORDER[b.vibe] ?? 2;
    if (va !== vb) return va - vb;

    if (b.items.length !== a.items.length) return b.items.length - a.items.length;
    return a.earliestOrder - b.earliestOrder;
  });

  return orderedBlocks.flatMap((block) => block.items.map((x) => x.book));
}

/**
 * Builds dedicated per-series shelf rows (for the "By series" view in BooksPage).
 * Every multi-book series gets its own labeled shelf; multi-book authors get an author shelf;
 * remaining standalones group cleanly into Fantasy Standalones & Romance / Contemporary Standalones.
 */
export function buildSeriesShelfRows(list) {
  if (!Array.isArray(list) || !list.length) return [];

  const seriesMap = new Map();
  const leftovers = [];

  for (const book of list) {
    const info = resolveBookSeries(book);
    if (info.series) {
      const key = info.series.toLowerCase();
      if (!seriesMap.has(key)) seriesMap.set(key, { label: info.series, vibe: info.vibe, books: [] });
      seriesMap.get(key).books.push({ book, index: info.index ?? 999 });
    } else {
      leftovers.push({ book, info });
    }
  }

  const rows = [];
  // Keep multi-book series as dedicated shelves; move 1-book series entries into standalones/author shelves
  for (const [key, group] of seriesMap.entries()) {
    if (group.books.length >= 2) {
      group.books.sort((a, b) => a.index - b.index);
      rows.push({
        id: `series-${key.replace(/[^a-z0-9]+/g, '-')}`,
        label: group.label,
        badge: 'Series',
        vibe: group.vibe,
        books: group.books.map((x) => x.book),
      });
    } else {
      const only = group.books[0].book;
      leftovers.push({ book: only, info: resolveBookSeries(only) });
    }
  }

  // Sort series rows nicely: Fantasy series first, then Romance series, largest first
  rows.sort((a, b) => {
    const va = VIBE_ORDER[a.vibe] ?? 2;
    const vb = VIBE_ORDER[b.vibe] ?? 2;
    if (va !== vb) return va - vb;
    if (b.books.length !== a.books.length) return b.books.length - a.books.length;
    return a.label.localeCompare(b.label);
  });

  // Group remaining standalones cleanly by vibe (and keep same-author books together inside each!)
  const fantasyStandalones = sortBooksBySeries(
    leftovers.filter((x) => x.info.vibe === 'fantasy').map((x) => x.book),
  );
  const romanceStandalones = sortBooksBySeries(
    leftovers.filter((x) => x.info.vibe !== 'fantasy').map((x) => x.book),
  );

  if (fantasyStandalones.length) {
    rows.push({
      id: 'standalones-fantasy',
      label: 'Fantasy Standalones',
      books: fantasyStandalones,
    });
  }
  if (romanceStandalones.length) {
    rows.push({
      id: 'standalones-romance',
      label: 'Romance & Contemporary',
      books: romanceStandalones,
    });
  }

  return rows.map(({ id, label, badge, books }) => ({ id, label, ...(badge ? { badge } : {}), books }));
}

export function formatBookSeriesTag(book) {
  const info = resolveBookSeries(book);
  if (!info.series) return '';
  return info.index != null ? `${info.series} · Book ${info.index}` : info.series;
}
