import React, { Suspense, lazy, useState, useEffect, useRef, useCallback, useMemo, useDeferredValue } from 'react';
import PropTypes from 'prop-types';
import DiaryEditorModal from '../../components/ui/DiaryEditorModal';
import DiarySelect from '../../components/ui/DiarySelect';
import ConfirmDiscardDialog from '../../components/ui/ConfirmDiscardDialog';
import { useEditorDraftGuard } from '../../hooks/useEditorDraftGuard';
import { Link, useSearchParams } from 'react-router-dom';
import { DiaryShell, useDiaryToast } from '../../components/diary/DiaryShell';
import LibrarySegmentedSwitch from '../../components/library/LibrarySegmentedSwitch';
import { TactileShelf } from '../../components/library/TactileShelf';
import { DiaryBookCover } from '../../components/ui/DiaryBookCover';
import { DiarySheetModal, DiaryConfirmSheet } from '../../components/ui/DiarySheetModal';
import { useDiaryTheme } from '../../context/DiaryThemeContext';
import { useAuth } from '../../context/AuthContext';
import { getCurrentLocalDateKey } from '../../domain/dates';
import { getBookCoverUrl, getBookStableId } from '../../components/library/bookSpinePalette';
import { buildSeriesShelfRows, sortBooksBySeries } from '../../data/bookSeries';
import { compressImageFileToDataUrl } from '../../lib/imageTools';
import { recordClientError } from '../../lib/errorTelemetry';

const BookmoryImportPreview = lazy(() => import('../../components/diary/BookmoryImportPreview'));
const BookQuickPeekSheet = lazy(() => import('../../components/library/BookQuickPeekSheet'));
const SpineStudioSheet = lazy(() => import('../../components/library/SpineStudioSheet'));
const ShelfDecorStudioSheet = lazy(() => import('../../components/library/ShelfDecorStudioSheet'));
const ShelfPhotoSlicerSheet = lazy(() => import('../../components/library/ShelfPhotoSlicerSheet'));
import {
  saveBook,
  deleteBook,
  watchPublicBooks,
  getBookPrivateNotes,
  getDiaryRepository,
  saveJournalEntry,
  getCachedPrivateBooks,
} from '../../lib/db';
import { searchBooks, searchCoverCandidates } from '../../lib/openlibrary';
import {
  parseBookmoryMarkdown,
  parseBookmoryMarkdownPure,
  previewMigrationBatch,
  executeMigrationBatch,
} from '../../lib/bookmory';
import { useTimer } from '../../context/TimerContext';
import {
  BsPlusLg,
  BsStarFill,
  BsBook,
  BsClock,
  BsTrash3,
  BsPencilSquare,
  BsSearch,
  BsHeartFill,
  BsFileEarmarkArrowUp,
  BsPalette2,
  BsImages,
  BsUpload,
  BsStars,
  BsSliders2,
  BsX,
  BsChevronDown,
} from 'react-icons/bs';

const CANONICAL_BOOK_STATUSES = new Set(['want-to-read', 'reading', 'completed', 'dropped', 'paused']);

function normalizeCanonicalBookStatus(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'rereading') return 'reading';
  return CANONICAL_BOOK_STATUSES.has(s) ? s : 'want-to-read';
}

function wrapFlatBookCandidate(b) {
  if (!b || typeof b !== 'object') return null;
  if (b.item && b.item.title) {
    return {
      item: b.item,
      attempts: Array.isArray(b.attempts) ? b.attempts : [],
      sessions: Array.isArray(b.sessions) ? b.sessions : [],
      historicalAggregates: Array.isArray(b.historicalAggregates) ? b.historicalAggregates : [],
      journalEntries: Array.isArray(b.journalEntries) ? b.journalEntries : [],
    };
  }
  const title = String(b.title || '').trim();
  if (!title) return null;
  const totalPages = Number(b.pages) > 0 ? Number(b.pages) : null;
  const rawCurrent = Number(b.currentPage) || 0;
  const currentPage = totalPages != null ? Math.min(Math.max(0, rawCurrent), totalPages) : Math.max(0, rawCurrent);
  const status = normalizeCanonicalBookStatus(b.status);
  const creators =
    Array.isArray(b.creators) && b.creators.length
      ? b.creators.map((c) => String(c).trim()).filter(Boolean)
      : Array.isArray(b.authors) && b.authors.length
        ? b.authors.map((a) => String(a).trim()).filter(Boolean)
        : b.author
          ? String(b.author)
              .split(',')
              .map((a) => a.trim())
              .filter(Boolean)
          : ['Unknown Author'];
  const genres = Array.isArray(b.genres)
    ? b.genres.map((g) => String(g).trim()).filter(Boolean)
    : Array.isArray(b.tags)
      ? b.tags.map((t) => String(t).trim()).filter(Boolean)
      : [];
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'book';
  const id = String(b.id || `bookmory_json_${slug}`);
  const ratingNum = b.rating != null && b.rating !== '' && Number(b.rating) > 0 ? Math.min(5, Number(b.rating)) : null;

  return {
    item: {
      schemaVersion: 2,
      id,
      mediaType: 'book',
      title,
      creators: creators.length ? creators : ['Unknown Author'],
      isbn: b.isbn || null,
      status,
      rating: ratingNum,
      ratingScale: 5,
      favorite: Boolean(b.favorite),
      wishlist: Boolean(b.wishlist),
      tags: genres,
      genres,
      customShelves: Array.isArray(b.customShelves) ? b.customShelves : [],
      cover: b.cover || '',
      coverId: b.coverId ?? null,
      olKey: b.olKey || '',
      spine: b.spine || null,
      startedOn: b.startedOn || null,
      finishedOn: b.finishedOn || null,
      publisher: b.publisher || null,
      publicationDate: b.publicationDate || null,
      language: b.language || null,
      bookFormat: b.bookFormat || null,
      purchases: Array.isArray(b.purchases) ? b.purchases : [],
      bookmoryLogCount: Number(b.bookmoryLogCount) || 0,
      progress: {
        unit: 'page',
        current: status === 'completed' && totalPages != null ? totalPages : currentPage,
        total: totalPages,
      },
      visibility: 'private',
      provenance: { source: 'bookmory_json', sourceKey: `bookmory_json:${id}` },
    },
    attempts: Array.isArray(b.attempts) ? b.attempts : [],
    sessions: Array.isArray(b.sessions) ? b.sessions : [],
    historicalAggregates: Array.isArray(b.historicalAggregates) ? b.historicalAggregates : [],
    journalEntries: Array.isArray(b.journalEntries) ? b.journalEntries : [],
  };
}

function mergeExistingItemsForImport(existingLibItems = [], allBooks = []) {
  const libById = new Map();
  for (const item of existingLibItems) {
    if (!item || !item.id) continue;
    libById.set(String(item.id), item);
  }

  const bookIds = new Set();
  const mergedBookItems = [];
  for (const book of allBooks) {
    if (!book) continue;
    const id = String(getBookStableId(book));
    if (!id || bookIds.has(id)) continue;
    bookIds.add(id);
    const existingLib = libById.get(id) || {};
    const totalPages =
      Number(book.pages) > 0
        ? Number(book.pages)
        : existingLib.progress?.total ?? (Number(existingLib.pages) > 0 ? Number(existingLib.pages) : null);
    const rawCurrent = Number(book.currentPage ?? existingLib.progress?.current ?? existingLib.currentPage) || 0;
    const currentPage = totalPages != null ? Math.min(Math.max(0, rawCurrent), totalPages) : Math.max(0, rawCurrent);
    const creators =
      Array.isArray(book.authors) && book.authors.length
        ? book.authors
        : book.author
          ? [book.author]
          : Array.isArray(existingLib.creators) && existingLib.creators.length
            ? existingLib.creators
            : ['Unknown Author'];
    const genres =
      Array.isArray(book.genres) && book.genres.length
        ? book.genres
        : Array.isArray(existingLib.genres) && existingLib.genres.length
          ? existingLib.genres
          : Array.isArray(existingLib.tags)
            ? existingLib.tags
            : [];
    const ratingVal =
      book.rating != null && book.rating !== '' && Number(book.rating) > 0
        ? Math.min(5, Number(book.rating))
        : existingLib.rating ?? null;

    mergedBookItems.push({
      ...existingLib,
      ...book,
      id,
      schemaVersion: 2,
      mediaType: 'book',
      creators,
      status: normalizeCanonicalBookStatus(book.status || existingLib.status),
      rating: ratingVal,
      ratingScale: 5,
      cover: book.cover || existingLib.cover || '',
      coverId: book.coverId ?? existingLib.coverId ?? null,
      olKey: book.olKey || existingLib.olKey || '',
      spine: book.spine ?? existingLib.spine ?? null,
      favorite: book.favorite ?? existingLib.favorite ?? false,
      wishlist: book.wishlist ?? existingLib.wishlist ?? false,
      tags: genres,
      genres,
      customShelves: Array.isArray(book.customShelves)
        ? book.customShelves
        : Array.isArray(existingLib.customShelves)
          ? existingLib.customShelves
          : [],
      progress: {
        unit: 'page',
        current: currentPage,
        total: totalPages,
      },
      visibility: existingLib.visibility || book.visibility || 'private',
    });
  }

  const remainingLibItems = [];
  for (const [id, item] of libById.entries()) {
    if (!bookIds.has(id)) remainingLibItems.push(item);
  }
  return [...remainingLibItems, ...mergedBookItems];
}

function toDateInputValue(raw) {
  if (!raw) return '';
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  return '';
}

const statusTabs = [
  { key: 'all', label: 'All', primary: true },
  { key: 'reading', label: 'Reading', primary: true },
  { key: 'want-to-read', label: 'Up Next', primary: true },
  { key: 'completed', label: 'Finished', primary: true },
  { key: 'favorites', label: 'Favorites', primary: true },
  { key: 'wishlist', label: 'Wishlist', primary: false },
  { key: 'paused', label: 'Paused', primary: false },
  { key: 'dropped', label: 'Dropped', primary: false },
  { key: 'rereading', label: 'Rereading', primary: false },
];

const SORT_OPTIONS = [
  { value: 'default', label: 'Series & shelf' },
  { value: 'series-rows', label: 'By series (own rows)' },
  { value: 'finished', label: 'Recently finished' },
  { value: 'title', label: 'Title (A–Z)' },
  { value: 'author', label: 'Author (A–Z)' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'pages', label: 'Longest first' },
];

const VALID_FILTER_KEYS = new Set(statusTabs.map((t) => t.key));
const VALID_SORT_VALUES = new Set(SORT_OPTIONS.map((o) => o.value));

function resolveQueryFilter(params) {
  const raw = (params.get('filter') || params.get('status') || '').trim().toLowerCase();
  if (!raw) return null;
  return VALID_FILTER_KEYS.has(raw) ? raw : null;
}

function resolveQuerySort(params) {
  const raw = (params.get('sort') || '').trim().toLowerCase();
  if (!raw) return null;
  return VALID_SORT_VALUES.has(raw) ? raw : null;
}

const BooksPage = ({ darkMode, setDarkMode }) => {
  const { user } = useAuth();
  const notify = useDiaryToast();
  const { shelfDecor, shelfConfig, updateShelfConfig } = useDiaryTheme();
  const [searchParams, setSearchParams] = useSearchParams();
  const uid = user?.uid || null;
  const [books, setBooks] = useState(() => (uid ? getCachedPrivateBooks(uid) || [] : []));
  const [loading, setLoading] = useState(() => !(uid && getCachedPrivateBooks(uid)));
  const [filter, setFilter] = useState(() => resolveQueryFilter(searchParams) || 'all');
  const [genreFilter, setGenreFilter] = useState('all');
  const [sortBy, setSortBy] = useState(() => resolveQuerySort(searchParams) || 'default');
  const [librarySearch, setLibrarySearch] = useState('');
  const deferredSearch = useDeferredValue(librarySearch);
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchInputRef = useRef(null);
  const shelfView = shelfConfig.viewMode || 'spines';
  const setShelfView = (next) => {
    const resolved = typeof next === 'function' ? next(shelfView) : next;
    updateShelfConfig({ viewMode: resolved });
  };

  const [quickPeekBook, setQuickPeekBook] = useState(null);
  const handlePickShelfBook = useCallback((book) => setQuickPeekBook(book), []);
  const [recentlyFinishedId, setRecentlyFinishedId] = useState(null);
  const recentlyFinishedTimerRef = useRef(null);
  const [spineBook, setSpineBook] = useState(null);
  const [decorStudioOpen, setDecorStudioOpen] = useState(false);
  const [shelfSlicerOpen, setShelfSlicerOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);

  useEffect(() => {
    return () => {
      if (recentlyFinishedTimerRef.current) {
        clearTimeout(recentlyFinishedTimerRef.current);
      }
    };
  }, []);

  // Add / Edit Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState(null);
  const [notesReady, setNotesReady] = useState(true);
  const { startTimer } = useTimer();

  const handleStartReading = useCallback(
    (book) => {
      if (!book) return;
      const id = getBookStableId(book);
      startTimer({
        mediaType: 'book',
        itemId: id,
        itemTitle: book.title,
        itemAuthor: book.author || '',
        itemCover: getBookCoverUrl(book, 'M'),
        fromPage: book.currentPage || 0,
        totalPages: book.pages || null,
      });
    },
    [startTimer],
  );

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [isbn, setIsbn] = useState('');
  const [pages, setPages] = useState('');
  const [currentPage, setCurrentPage] = useState('0');
  const [status, setStatus] = useState('reading');
  const [rating, setRating] = useState('5');
  const [cover, setCover] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [genres, setGenres] = useState('');
  const [customShelves, setCustomShelves] = useState('');
  const [publisher, setPublisher] = useState('');
  const [publicationDate, setPublicationDate] = useState('');
  const [startedOn, setStartedOn] = useState('');
  const [finishedOn, setFinishedOn] = useState('');
  const [wishlist, setWishlist] = useState(false);
  const [editionDrawerOpen, setEditionDrawerOpen] = useState(false);
  const [privateNotes, setPrivateNotes] = useState('');
  const [currentOlKey, setCurrentOlKey] = useState('');
  const [currentCoverId, setCurrentCoverId] = useState(null);
  const [saving, setSaving] = useState(false);

  // Cover Finder Gallery & Local Photo Upload
  const coverFileRef = useRef(null);
  const [coverCandidates, setCoverCandidates] = useState([]);
  const [findingCovers, setFindingCovers] = useState(false);
  const [coverError, setCoverError] = useState('');

  const editSignature = isModalOpen
    ? JSON.stringify([
        title,
        author,
        isbn,
        pages,
        currentPage,
        status,
        rating,
        cover,
        favorite,
        genres,
        customShelves,
        publisher,
        publicationDate,
        startedOn,
        finishedOn,
        wishlist,
        privateNotes,
      ])
    : '';
  const closeEditorNow = useCallback(() => setIsModalOpen(false), []);
  const draftGuard = useEditorDraftGuard(isModalOpen, editSignature, closeEditorNow, notesReady);

  // Google Books + Open Library + iTunes Books Auto-Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  // Bookmory import + cloud sync state
  const importInputRef = useRef(null);
  const [importSheetOpen, setImportSheetOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importPreview, setImportPreview] = useState(null);
  const [executingImport, setExecutingImport] = useState(false);
  const [importProgress, setImportProgress] = useState(null);
  const [importMsg, setImportMsg] = useState(null);

  const queryFilter = resolveQueryFilter(searchParams);
  const querySort = resolveQuerySort(searchParams);

  // Sync URL query shelf links (?filter= / ?status= and ?sort=) on in-app navigation
  useEffect(() => {
    if (!queryFilter && !querySort) return undefined;
    const timer = setTimeout(() => {
      if (queryFilter) setFilter(queryFilter);
      if (querySort) setSortBy(querySort);
    }, 0);
    return () => clearTimeout(timer);
  }, [queryFilter, querySort]);

  const handleFilterChange = useCallback(
    (nextFilter) => {
      setFilter(nextFilter);
      if (searchParams.has('filter') || searchParams.has('status')) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete('filter');
            next.delete('status');
            return next;
          },
          { replace: true },
        );
      }
    },
    [searchParams, setSearchParams],
  );

  const handleSortChange = useCallback(
    (nextSort) => {
      setSortBy(nextSort);
      if (searchParams.has('sort')) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete('sort');
            return next;
          },
          { replace: true },
        );
      }
    },
    [searchParams, setSearchParams],
  );

  useEffect(() => {
    if (!uid) return undefined;
    const unsubscribe = watchPublicBooks(uid, (data) => {
      setBooks((prev) => (prev === data ? prev : data));
      setLoading(false);
    });
    return () => unsubscribe();
  }, [uid]);

  // Live debounced auto-search (350ms)
  useEffect(() => {
    if (!isModalOpen) return undefined;
    const q = searchQuery.trim();
    if (q.length < 2) return undefined;

    let cancelled = false;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const results = await searchBooks(q, 15, { signal: controller.signal });
        if (!cancelled) {
          setSearchResults(results);
          setHasSearched(true);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        recordClientError('BooksPage.autoSearch', err);
        if (!cancelled) {
          setSearchResults([]);
          setHasSearched(true);
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [searchQuery, isModalOpen]);

  const handleSearchQueryChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (val.trim().length < 2) {
      setSearchResults([]);
      setSearching(false);
      setHasSearched(false);
    } else {
      setSearching(true);
    }
  };

  const openAddModal = useCallback(() => {
    setEditingBook(null);
    setTitle('');
    setAuthor('');
    setIsbn('');
    setPages('');
    setCurrentPage('0');
    setStatus('reading');
    setRating('5');
    setCover('');
    setFavorite(false);
    setGenres('');
    setCustomShelves('');
    setPublisher('');
    setPublicationDate('');
    setStartedOn('');
    setFinishedOn('');
    setWishlist(false);
    setEditionDrawerOpen(false);
    setPrivateNotes('');
    setCurrentOlKey('');
    setCurrentCoverId(null);
    setSearchQuery('');
    setSearchResults([]);
    setHasSearched(false);
    setCoverCandidates([]);
    setCoverError('');
    setNotesReady(true);
    setIsModalOpen(true);
  }, []);

  const openEditModal = useCallback(
    async (book) => {
      const safeBookId = getBookStableId(book);
      setEditingBook({ ...book, id: safeBookId });
      setTitle(book.title || '');
      setAuthor(book.author || '');
      setIsbn(book.isbn || '');
      setPages(String(book.pages || ''));
      setCurrentPage(String(book.currentPage || '0'));
      setStatus(book.status || 'reading');
      setRating(String(book.rating || '5'));
      setCover(getBookCoverUrl(book, 'L'));
      setFavorite(Boolean(book.favorite));
      setGenres(Array.isArray(book.genres) ? book.genres.join(', ') : book.genres || '');
      setCustomShelves(Array.isArray(book.customShelves) ? book.customShelves.join(', ') : '');
      setPublisher(book.publisher || '');
      setPublicationDate(book.publicationDate || '');
      setStartedOn(toDateInputValue(book.startedOn));
      setFinishedOn(toDateInputValue(book.finishedOn));
      setWishlist(Boolean(book.wishlist));
      setEditionDrawerOpen(false);
      setPrivateNotes('');
      setCurrentOlKey(book.olKey || '');
      setCurrentCoverId(book.coverId || null);
      setSearchQuery('');
      setSearchResults([]);
      setHasSearched(false);
      setCoverCandidates([]);
      setCoverError('');
      setNotesReady(false);
      setIsModalOpen(true);

      if (user && safeBookId) {
        try {
          const notes = await getBookPrivateNotes(user.uid, safeBookId);
          setPrivateNotes(notes || '');
        } catch (err) {
          recordClientError('BooksPage.fetchPrivateNotes', err);
        } finally {
          setNotesReady(true);
        }
      } else {
        setNotesReady(true);
      }
    },
    [user],
  );

  // Query-based quick action & deep-edit consumption (UX-01).
  // Waits for Firestore books hydration before acting on ?action=log or ?edit=.
  useEffect(() => {
    const action = searchParams.get('action');
    const editId = searchParams.get('edit');
    if (!action && !editId) return undefined;
    if ((action === 'log' || editId) && loading) return undefined;

    const timer = setTimeout(() => {
      if (action === 'add') {
        openAddModal();
      } else if (action === 'import') {
        setImportSheetOpen(true);
      } else if (action === 'log') {
        const readingBook = books.find((b) => b.status === 'reading' || b.status === 'rereading') || books[0];
        if (readingBook) {
          handleStartReading(readingBook);
        } else {
          openAddModal();
        }
      } else if (editId) {
        const match = books.find((b) => getBookStableId(b) === editId || String(b.id) === editId);
        if (match) openEditModal(match);
      }

      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('action');
          next.delete('edit');
          next.delete('t');
          return next;
        },
        { replace: true },
      );
    }, 0);

    return () => clearTimeout(timer);
  }, [searchParams, setSearchParams, books, loading, handleStartReading, openAddModal, openEditModal]);

  const handleSearchOL = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const results = await searchBooks(searchQuery.trim());
      setSearchResults(results);
      setHasSearched(true);
    } catch (err) {
      recordClientError('BooksPage.searchBooks', err);
      setHasSearched(true);
    } finally {
      setSearching(false);
    }
  };

  const selectOLBook = (book) => {
    setTitle(book.title || '');
    setAuthor(book.author || (Array.isArray(book.authors) ? book.authors.join(', ') : '') || 'Unknown Author');
    if (book.isbn) setIsbn(book.isbn);
    setPages(book.pages != null ? String(book.pages) : '');
    if (book.cover) setCover(book.cover);
    if (book.genres?.length) setGenres(book.genres.join(', '));
    if (book.olKey) setCurrentOlKey(book.olKey);
    if (book.coverId) setCurrentCoverId(book.coverId);
    if (book.publisher) setPublisher(book.publisher);
    if (book.publicationDate) setPublicationDate(book.publicationDate);
    setSearchQuery('');
    setSearchResults([]);
    setHasSearched(false);
  };

  const handleFindCoversOnly = async () => {
    if (!title.trim() && !isbn.trim()) {
      setCoverError('Enter a book title or ISBN first to find edition covers.');
      return;
    }
    setFindingCovers(true);
    setCoverError('');
    try {
      const results = await searchCoverCandidates({
        title: title.trim(),
        author: author.trim(),
        isbn: isbn.trim(),
        olKey: currentOlKey,
      });
      setCoverCandidates(results);
      if (results.length === 0) {
        setCoverError('No edition covers found. You can paste a URL or upload your own photo below.');
      }
    } catch (err) {
      setCoverError(err?.message || 'Cover search failed.');
    } finally {
      setFindingCovers(false);
    }
  };

  const handleUploadCoverPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setCoverError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 280,
        maxHeight: 420,
        quality: 0.78,
        maxBytes: 42_000,
      });
      setCover(dataUrl);
      notify('Custom cover photo ready.');
    } catch (err) {
      setCoverError(err?.message || 'Could not process cover image.');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);

    try {
      const genresArray = genres.split(',').map((s) => s.trim()).filter(Boolean);
      const shelvesArray = customShelves.split(',').map((s) => s.trim()).filter(Boolean);
      const savedId = await saveBook(
        user.uid,
        {
          ...(editingBook || {}),
          id: editingBook?.id,
          olKey: editingBook?.olKey || currentOlKey,
          coverId: editingBook?.coverId || currentCoverId,
          isbn: isbn.trim() || null,
          title: title.trim(),
          author: author.trim(),
          authors: [author.trim()],
          pages: Number(pages) || 0,
          currentPage: Number(currentPage) || 0,
          status,
          rating: Number(rating) || 0,
          cover: cover.trim(),
          favorite,
          genres: genresArray,
          customShelves: shelvesArray,
          publisher: publisher.trim() || null,
          publicationDate: publicationDate.trim() || null,
          startedOn: startedOn || '',
          finishedOn: finishedOn || (status === 'completed' ? getCurrentLocalDateKey() : ''),
          wishlist: Boolean(wishlist),
        },
        privateNotes,
      );
      if (status === 'completed' && editingBook?.status !== 'completed') {
        const resolvedId = savedId || (editingBook ? getBookStableId(editingBook) : null);
        if (resolvedId) {
          if (recentlyFinishedTimerRef.current) {
            clearTimeout(recentlyFinishedTimerRef.current);
          }
          setRecentlyFinishedId(String(resolvedId));
          recentlyFinishedTimerRef.current = setTimeout(() => {
            setRecentlyFinishedId(null);
            recentlyFinishedTimerRef.current = null;
          }, 2400);
        }
      }
      setIsModalOpen(false);
      notify(editingBook ? 'Book updated.' : 'Book added to your shelf.');
    } catch (err) {
      recordClientError('BooksPage.saveBook', err);
      notify(`Failed to save book: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSpine = async (book, spineStyle) => {
    if (!user?.uid || !book) return;
    const safeId = getBookStableId(book);
    await saveBook(user.uid, {
      ...book,
      id: safeId,
      spine: Object.keys(spineStyle || {}).length > 0 ? spineStyle : null,
    });
    notify('Spine style saved.');
  };

  const handleBatchUpdateSpines = async (updates) => {
    if (!user?.uid || !Array.isArray(updates) || updates.length === 0) return;
    for (const item of updates) {
      if (!item?.book) continue;
      const safeId = getBookStableId(item.book);
      await saveBook(user.uid, {
        ...item.book,
        id: safeId,
        spine: item.spine && Object.keys(item.spine).length > 0 ? item.spine : null,
      });
    }
    notify(`Updated ${updates.length} book ${updates.length === 1 ? 'spine' : 'spines'}.`);
  };

  const handleDelete = (bookId) => {
    setPendingDeleteId(String(bookId));
  };

  const confirmDeleteBook = async () => {
    if (!pendingDeleteId) return;
    const targetId = pendingDeleteId;
    setPendingDeleteId(null);
    try {
      await deleteBook(user.uid, targetId);
      notify('Book removed from your library.');
    } catch (err) {
      setImportMsg({ type: 'error', text: `Failed to delete book: ${err.message}` });
    }
  };

  const handleImportFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setImportSheetOpen(false);
    setImporting(true);
    setImportMsg({ type: 'ok', text: `Analyzing ${files.length} file(s)...` });
    try {
      const candidates = [];
      for (const f of files) {
        const text = await f.text();
        if (f.name.toLowerCase().endsWith('.json')) {
          const rawJson = JSON.parse(text);
          if (rawJson && Array.isArray(rawJson.entries)) {
            for (const entry of rawJson.entries) {
              if (entry && entry.item && entry.item.title) {
                candidates.push({
                  item: entry.item,
                  attempts: Array.isArray(entry.attempts) ? entry.attempts : [],
                  sessions: Array.isArray(entry.sessions) ? entry.sessions : [],
                  historicalAggregates: Array.isArray(entry.historicalAggregates) ? entry.historicalAggregates : [],
                  journalEntries: Array.isArray(entry.journalEntries) ? entry.journalEntries : [],
                });
              }
            }
            continue;
          }
          const list = Array.isArray(rawJson) ? rawJson : Array.isArray(rawJson?.books) ? rawJson.books : [];
          if (list.length > 0) {
            for (const b of list) {
              const wrapped = wrapFlatBookCandidate(b);
              if (wrapped) candidates.push(wrapped);
            }
            continue;
          }
        }
        const parsedPure = parseBookmoryMarkdownPure(text);
        if (parsedPure) {
          candidates.push(parsedPure);
        } else {
          const legacy = parseBookmoryMarkdown(text);
          const wrapped = wrapFlatBookCandidate(legacy);
          if (wrapped) candidates.push(wrapped);
        }
      }
      if (!candidates.length) {
        setImportMsg({ type: 'error', text: 'No valid Bookmory books were found in the selected file(s).' });
        return;
      }
      const repo = getDiaryRepository(user.uid);
      const existingState = await repo.getImportState();
      const mergedExistingState = {
        ...existingState,
        items: mergeExistingItemsForImport(existingState.items || [], books),
      };
      const previewReport = previewMigrationBatch(candidates, mergedExistingState);
      setImportPreview({ filesCount: files.length, candidates, previewReport });
      setImportMsg(null);
    } catch (err) {
      recordClientError('BooksPage.importPreview', err);
      setImportMsg({ type: 'error', text: `Preview failed: ${err.message}` });
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview || executingImport) return;
    setExecutingImport(true);
    setImportProgress(null);
    try {
      const baseRepo = getDiaryRepository(user.uid);
      const importRepo = {
        ...baseRepo,
        saveLegacyBook: async (item) => {
          const authors =
            Array.isArray(item.creators) && item.creators.length
              ? item.creators
              : Array.isArray(item.authors) && item.authors.length
                ? item.authors
                : item.author
                  ? [item.author]
                  : [];
          const pages = item.progress?.total ?? item.pages ?? null;
          const currentPage = item.progress?.current ?? item.currentPage ?? 0;
          const progress =
            pages > 0
              ? Math.min(100, Math.round((currentPage / pages) * 100))
              : item.status === 'completed'
                ? 100
                : 0;
          const legacyPayload = {
            id: item.id,
            title: item.title,
            authors,
            author: authors.join(', '),
            pages,
            currentPage,
            progress,
            status: item.status,
            rating: item.rating ?? null,
            favorite: Boolean(item.favorite),
            wishlist: Boolean(item.wishlist),
            genres: Array.isArray(item.genres) && item.genres.length ? item.genres : item.tags || [],
            customShelves: Array.isArray(item.customShelves) ? item.customShelves : [],
            startedOn: item.startedOn || '',
            finishedOn: item.finishedOn || '',
            isbn: item.isbn || null,
            publisher: item.publisher || null,
            publicationDate: item.publicationDate || null,
            language: item.language || null,
            bookFormat: item.bookFormat || null,
            purchases: Array.isArray(item.purchases) ? item.purchases : [],
            bookmoryLogCount: Number(item.bookmoryLogCount) || 0,
            cover: item.cover || '',
            coverId: item.coverId ?? null,
            olKey: item.olKey || '',
            spine: item.spine || null,
          };
          return saveBook(user.uid, legacyPayload);
        },
        createJournalEntry: async (entry) =>
          saveJournalEntry(user.uid, {
            ...entry,
            linkedMediaType: entry.linkedMediaType || entry.mediaType || 'book',
          }),
      };

      const stagedAttemptsCount = importPreview.previewReport?.stagedEntities?.attempts?.length || 0;
      const result = await executeMigrationBatch({
        uid: user.uid,
        previewReport: importPreview.previewReport,
        repository: importRepo,
        onProgress: (p) => setImportProgress(p),
      });

      const booksCount = Number(result.importedCount) || 0;
      const sessionsCount = Number(result.sessionsCount) || 0;
      const attemptsCount = Number(result.attemptsCount ?? stagedAttemptsCount) || 0;
      const notesCount = Number(result.journalEntriesCount) || 0;
      const parts = [];
      if (booksCount > 0) parts.push(`${booksCount} ${booksCount === 1 ? 'book' : 'books'}`);
      if (sessionsCount > 0) parts.push(`${sessionsCount} timed ${sessionsCount === 1 ? 'session' : 'sessions'}`);
      if (attemptsCount > 0) parts.push(`${attemptsCount} reading ${attemptsCount === 1 ? 'log' : 'logs'}`);
      if (notesCount > 0) parts.push(`${notesCount} ${notesCount === 1 ? 'note' : 'notes'}`);
      const summaryText =
        parts.length > 0
          ? `Bookmory import complete: ${parts.join(', ')}.`
          : 'Bookmory import complete: library is already up to date.';

      setImportPreview(null);
      setImportProgress(null);
      setImportMsg({ type: 'ok', text: summaryText });
      notify(summaryText);
    } catch (err) {
      recordClientError('BooksPage.confirmImport', err);
      setImportMsg({ type: 'error', text: `Import failed: ${err.message}` });
      notify(`Import failed: ${err.message}`);
    } finally {
      setExecutingImport(false);
      setImportProgress(null);
    }
  };

  const availableGenres = useMemo(() => {
    const counts = new Map();
    books.forEach((b) => {
      const list = Array.isArray(b.genres) ? b.genres : [];
      list.forEach((g) => {
        const clean = String(g || '').trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([name]) => name);
  }, [books]);

  const filtered = useMemo(() => {
    return books
      .filter((b) => {
        if (filter === 'favorites') {
          if (!b.favorite) return false;
        } else if (filter === 'wishlist') {
          if (!b.wishlist) return false;
        } else if (filter !== 'all' && b.status !== filter) {
          return false;
        }
        if (genreFilter !== 'all') {
          const list = Array.isArray(b.genres) ? b.genres : [];
          if (!list.includes(genreFilter)) return false;
        }
        if (deferredSearch.trim()) {
          const q = deferredSearch.toLowerCase().trim();
          const titleMatch = (b.title || '').toLowerCase().includes(q);
          const authorMatch = (b.author || '').toLowerCase().includes(q);
          const genreMatch = Array.isArray(b.genres) && b.genres.some((g) => String(g).toLowerCase().includes(q));
          const shelfMatch =
            Array.isArray(b.customShelves) && b.customShelves.some((s) => String(s).toLowerCase().includes(q));
          const isbnMatch = String(b.isbn || '').toLowerCase().includes(q);
          if (!titleMatch && !authorMatch && !genreMatch && !shelfMatch && !isbnMatch) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'title') return String(a.title || '').localeCompare(String(b.title || ''));
        if (sortBy === 'author') return String(a.author || '').localeCompare(String(b.author || ''));
        if (sortBy === 'rating') return (Number(b.rating) || 0) - (Number(a.rating) || 0);
        if (sortBy === 'pages') return (Number(b.pages) || 0) - (Number(a.pages) || 0);
        if (sortBy === 'finished') {
          const timeA = a.finishedOn ? new Date(a.finishedOn).getTime() : 0;
          const timeB = b.finishedOn ? new Date(b.finishedOn).getTime() : 0;
          if (timeA !== timeB) return timeB - timeA;
        }
        if (filter === 'all') {
          const rank = (s) =>
            s === 'reading' || s === 'rereading'
              ? 0
              : s === 'completed'
                ? 1
                : s === 'want-to-read' || s === 'paused'
                  ? 2
                  : 3;
          const diff = rank(a.status) - rank(b.status);
          if (diff !== 0) return diff;
          if (a.status === 'completed' && b.status === 'completed') {
            const timeA = a.finishedOn ? new Date(a.finishedOn).getTime() : 0;
            const timeB = b.finishedOn ? new Date(b.finishedOn).getTime() : 0;
            if (timeA !== timeB) return timeB - timeA;
          }
        }
        return 0;
      });
  }, [books, filter, genreFilter, deferredSearch, sortBy]);

  const { readingCount, completedCount } = useMemo(() => {
    let reading = 0;
    let completed = 0;
    for (const b of books) {
      if (b.status === 'reading' || b.status === 'rereading') reading += 1;
      else if (b.status === 'completed') completed += 1;
    }
    return { readingCount: reading, completedCount: completed };
  }, [books]);
  const primaryStatusTabs = statusTabs.filter((t) => t.primary);
  const secondaryStatusTabs = statusTabs.filter((t) => !t.primary);
  const isSecondaryStatusActive = secondaryStatusTabs.some((t) => t.key === filter);
  const activeFilterCount =
    (genreFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'default' ? 1 : 0) +
    (isSecondaryStatusActive ? 1 : 0);

  const shelfRows = useMemo(() => {
    const organizeRow = (list) => (sortBy === 'default' ? sortBooksBySeries(list) : list);

    if (sortBy === 'series-rows') {
      return buildSeriesShelfRows(filtered);
    }

    if (filter !== 'all' || genreFilter !== 'all' || deferredSearch.trim()) {
      const label = deferredSearch.trim()
        ? `Matches for "${deferredSearch.trim()}"`
        : genreFilter !== 'all'
          ? genreFilter
          : statusTabs.find((t) => t.key === filter)?.label || 'Books';
      return [{ id: 'filtered', label, books: organizeRow(filtered) }];
    }

    const reading = organizeRow(filtered.filter((b) => b.status === 'reading' || b.status === 'rereading'));
    const upNext = organizeRow(filtered.filter((b) => b.status === 'want-to-read' || b.status === 'paused'));
    const favorites = organizeRow(filtered.filter((b) => b.favorite));
    const favIds = new Set(favorites.map((b) => getBookStableId(b)));
    const finished = organizeRow(
      filtered.filter(
        (b) => b.status === 'completed' && (!shelfConfig.dedupeFavorites || !favIds.has(getBookStableId(b))),
      ),
    );
    const other = organizeRow(
      filtered.filter(
        (b) => !['reading', 'rereading', 'want-to-read', 'paused', 'completed'].includes(b.status),
      ),
    );

    // Build custom named shelves (e.g., "Train Reads", "Comfort Re-reads")
    const customMap = new Map();
    filtered.forEach((b) => {
      if (!Array.isArray(b.customShelves)) return;
      b.customShelves.forEach((name) => {
        const clean = String(name || '').trim();
        if (!clean) return;
        const arr = customMap.get(clean) || [];
        arr.push(b);
        customMap.set(clean, arr);
      });
    });
    const customRows = Array.from(customMap.entries()).map(([name, list]) => ({
      id: `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      label: name,
      badge: 'Custom shelf',
      books: organizeRow(list),
    }));

    return [
      { id: 'reading', label: 'Reading now', books: reading },
      ...customRows,
      { id: 'next', label: 'Up next', books: upNext },
      ...(favorites.length > 0 ? [{ id: 'favorites', label: 'Favorites', books: favorites }] : []),
      { id: 'done', label: 'Finished', books: finished },
      ...(other.length > 0 ? [{ id: 'other', label: 'Other shelves', books: other }] : []),
    ].filter((r) => r.books.length > 0);
  }, [filtered, filter, genreFilter, deferredSearch, shelfConfig.dedupeFavorites, sortBy]);

  return (
    <DiaryShell title="Library" darkMode={darkMode} setDarkMode={setDarkMode}>
      <input
        ref={importInputRef}
        type="file"
        accept=".md,.txt,.json,text/markdown,text/plain,application/json"
        multiple
        className="hidden"
        onChange={handleImportFiles}
      />

      {/* Row 1: Calm Editorial Header + Compact Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3.5">
        <div className="min-w-0">
          <h1 className="diary-font-head text-[30px] leading-tight font-semibold">Library</h1>
          <p className="text-xs mt-0.5 diary-tabular" style={{ color: 'var(--t-muted)' }}>
            {books.length} {books.length === 1 ? 'book' : 'books'}
            {readingCount > 0 ? ` · ${readingCount} reading` : ''}
            {completedCount > 0 ? ` · ${completedCount} finished` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <LibrarySegmentedSwitch />
          {shelfView !== 'grid' && (
            <button
              type="button"
              onClick={() => setDecorStudioOpen(true)}
              className="diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center"
              style={{
                background: 'var(--t-surface)',
                color: 'var(--t-ink)',
                border: 'var(--t-line)',
              }}
              aria-label="Decorate bookshelves"
              title="Decorate shelves"
            >
              <BsStars className="w-4 h-4" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={openAddModal}
            className="diary-press inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-full font-bold text-xs shadow-sm"
            style={{
              background: 'var(--t-accent)',
              color: 'var(--t-on-accent)',
            }}
            aria-label="Add Book"
          >
            <BsPlusLg className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {importMsg && (
        <div
          className="mb-3.5 p-3 rounded-2xl text-xs whitespace-pre-line"
          style={{
            background: 'var(--t-surface)',
            color: 'var(--t-ink)',
            border: '1.5px solid var(--t-accent)',
          }}
        >
          {importMsg.text}
        </div>
      )}

      {/* Row 2: Single Calm Filter & Search Strip (Progressive Disclosure) */}
      <div className="space-y-2.5 mb-5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = !searchOpen;
              setSearchOpen(next);
              if (next) {
                requestAnimationFrame(() => searchInputRef.current?.focus());
              } else if (librarySearch) {
                setLibrarySearch('');
              }
            }}
            aria-expanded={searchOpen}
            aria-label="Search library"
            title="Search books"
            className="diary-press shrink-0 min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center"
            style={{
              background: searchOpen || librarySearch ? 'var(--t-accent)' : 'var(--t-surface)',
              color: searchOpen || librarySearch ? 'var(--t-on-accent)' : 'var(--t-ink)',
              border: searchOpen || librarySearch ? '1px solid transparent' : 'var(--t-line)',
            }}
          >
            <BsSearch className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto py-0.5" style={{ scrollbarWidth: 'none' }}>
            {primaryStatusTabs.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  type="button"
                  key={tab.key}
                  onClick={() => handleFilterChange(tab.key)}
                  className="diary-press shrink-0 text-xs px-3.5 min-h-[44px] rounded-full font-bold whitespace-nowrap"
                  style={{
                    background: active ? 'var(--t-accent)' : 'var(--t-surface)',
                    color: active ? 'var(--t-on-accent)' : 'var(--t-ink)',
                    border: active ? '1px solid transparent' : 'var(--t-line)',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            aria-expanded={filtersOpen}
            aria-label="Filters, sort, view, and import"
            title="Filters, sort & view"
            className="diary-press shrink-0 min-h-[44px] min-w-[44px] px-3 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style={{
              background: filtersOpen || activeFilterCount > 0 ? 'var(--t-accent)' : 'var(--t-surface)',
              color: filtersOpen || activeFilterCount > 0 ? 'var(--t-on-accent)' : 'var(--t-ink)',
              border: filtersOpen || activeFilterCount > 0 ? '1px solid transparent' : 'var(--t-line)',
            }}
          >
            <BsSliders2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Filters</span>
            {activeFilterCount > 0 && (
              <span className="text-[10px] font-extrabold diary-tabular">{activeFilterCount}</span>
            )}
          </button>
        </div>

        {/* Expandable Search Input */}
        {(searchOpen || librarySearch) && (
          <div className="relative">
            <BsSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-60" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search title, author, genre, shelf, or ISBN..."
              value={librarySearch}
              onChange={(e) => setLibrarySearch(e.target.value)}
              className="w-full pl-9 pr-11 min-h-[44px] rounded-full text-xs focus:outline-none"
              style={{
                background: 'var(--t-surface)',
                color: 'var(--t-ink)',
                border: 'var(--t-line)',
              }}
            />
            {librarySearch && (
              <button
                type="button"
                onClick={() => setLibrarySearch('')}
                aria-label="Clear library search"
                className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center opacity-70 hover:opacity-100"
              >
                <BsX className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {/* Active Secondary Filter Summary Chips (when drawer is closed) */}
        {!filtersOpen && activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {isSecondaryStatusActive && (
              <button
                type="button"
                onClick={() => handleFilterChange('all')}
                className="diary-press px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
              >
                {statusTabs.find((t) => t.key === filter)?.label}
                <BsX className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {genreFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setGenreFilter('all')}
                className="diary-press px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
              >
                {genreFilter}
                <BsX className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {sortBy !== 'default' && (
              <button
                type="button"
                onClick={() => handleSortChange('default')}
                className="diary-press px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
              >
                {SORT_OPTIONS.find((o) => o.value === sortBy)?.label}
                <BsX className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Expandable Shelf Tools Drawer (View mode, Sort, Genres, More statuses, Import) */}
        {filtersOpen && (
          <div className="diary-surface p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--t-muted)' }}>
                  Display style
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'spines', label: 'Spines' },
                    { id: 'covers', label: 'Show covers' },
                    { id: 'grid', label: 'Card grid' },
                  ].map((mode) => {
                    const active = shelfView === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setShelfView(mode.id)}
                        className="diary-press min-h-[36px] px-2 rounded-xl text-[11px] font-bold"
                        style={{
                          background: active ? 'var(--t-accent)' : 'rgba(127, 110, 95, 0.14)',
                          color: active ? 'var(--t-on-accent)' : 'var(--t-ink)',
                        }}
                      >
                        {mode.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--t-muted)' }}>
                  Sort order
                </span>
                <DiarySelect label="Sort books" value={sortBy} onChange={handleSortChange} options={SORT_OPTIONS} />
              </div>
            </div>

            {availableGenres.length > 0 && (
              <div>
                <span className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--t-muted)' }}>
                  Genres
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGenreFilter('all')}
                    className="diary-press px-2.5 min-h-[30px] rounded-full text-[11px] font-bold"
                    style={{
                      background: genreFilter === 'all' ? 'var(--t-ink)' : 'rgba(127, 110, 95, 0.14)',
                      color: genreFilter === 'all' ? 'var(--t-bg)' : 'var(--t-muted)',
                    }}
                  >
                    All genres
                  </button>
                  {availableGenres.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGenreFilter(genreFilter === g ? 'all' : g)}
                      className="diary-press px-2.5 min-h-[30px] rounded-full text-[11px] font-bold"
                      style={{
                        background: genreFilter === g ? 'var(--t-ink)' : 'rgba(127, 110, 95, 0.14)',
                        color: genreFilter === g ? 'var(--t-bg)' : 'var(--t-muted)',
                      }}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div
              className="pt-2.5 flex flex-wrap items-center justify-between gap-2"
              style={{ borderTop: '1px solid var(--t-line-color)' }}
            >
              <div className="flex items-center gap-1.5 flex-wrap">
                {secondaryStatusTabs.map((tab) => {
                  const active = filter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => handleFilterChange(active ? 'all' : tab.key)}
                      className="diary-press px-2.5 min-h-[32px] rounded-full text-[11px] font-bold"
                      style={{
                        background: active ? 'var(--t-accent)' : 'rgba(127, 110, 95, 0.14)',
                        color: active ? 'var(--t-on-accent)' : 'var(--t-muted)',
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                disabled={importing}
                className="diary-press inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-full text-[11px] font-bold disabled:opacity-60"
                style={{
                  background: 'rgba(127, 110, 95, 0.16)',
                  color: 'var(--t-ink)',
                }}
                title="Choose Bookmory JSON or exported .md files"
              >
                <BsFileEarmarkArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                {importing ? 'Importing...' : 'Import Bookmory'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Tactile Shelves (Spines / Covers) OR Themed Card Grid */}
      {loading ? (
        <div className="py-20 text-center">
          <div
            className="w-8 h-8 border-2 rounded-full animate-spin mx-auto"
            style={{ borderColor: 'var(--t-line-color)', borderTopColor: 'var(--t-accent)' }}
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="diary-surface text-center py-14 p-8">
          <BsBook className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--t-accent)' }} />
          <p className="diary-font-head text-lg font-semibold">
            {books.length === 0 ? 'Your bookshelf is waiting' : 'No books match these filters'}
          </p>
          {books.length > 0 && (
            <button
              type="button"
              onClick={() => {
                handleFilterChange('all');
                setGenreFilter('all');
                setLibrarySearch('');
              }}
              className="diary-press mt-4 min-h-[44px] px-5 rounded-full text-sm font-bold"
              style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : shelfView !== 'grid' ? (
        <TactileShelf
          rows={shelfRows}
          viewMode={shelfView}
          showDecor={shelfDecor}
          layout={shelfConfig.layout}
          plankFinish={shelfConfig.plankFinish}
          decorProps={shelfConfig.props}
          hangingVines={shelfConfig.hangingVines}
          vineStyle={shelfConfig.vineStyle}
          hangingLights={shelfConfig.hangingLights}
          spineStyle={shelfConfig.spineStyle}
          decorPlacement={shelfConfig.decorPlacement}
          totalBookCount={books.length}
          activeBookId={quickPeekBook ? getBookStableId(quickPeekBook) : null}
          recentlyFinishedId={recentlyFinishedId}
          onPickBook={handlePickShelfBook}
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          {filtered.map((book) => {
            const safeBookId = getBookStableId(book);
            const bookWithId = { ...book, id: safeBookId };
            const progressRatio = Math.max(0, Math.min(1, (Number(book.progress) || 0) / 100));
            return (
              <div key={safeBookId} className="diary-surface overflow-hidden flex flex-col justify-between group">
                <Link to={`/app/books/${encodeURIComponent(safeBookId)}`} className="block flex-1 cursor-pointer">
                  <div className="relative aspect-[2/3] overflow-hidden">
                    <DiaryBookCover book={bookWithId} className="w-full h-full" style={{ borderRadius: 0 }} />
                    {book.favorite && (
                      <span
                        className="absolute top-2 left-2 drop-shadow-sm"
                        style={{ color: 'var(--t-favorite)' }}
                      >
                        <BsHeartFill className="w-3.5 h-3.5" />
                      </span>
                    )}
                    {Number(book.rating) > 0 && (
                      <span
                        className="absolute top-2 right-2 text-[10px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-1"
                        style={{ background: 'var(--t-badge-bg)', color: 'var(--t-badge-ink)' }}
                      >
                        <BsStarFill className="w-2.5 h-2.5" style={{ color: 'var(--t-star)' }} />
                        {book.rating}
                      </span>
                    )}
                  </div>

                  <div className="p-3">
                    <h3 className="diary-font-head font-semibold text-xs line-clamp-2 min-h-[2rem]" style={{ color: 'var(--t-ink)' }}>
                      {book.title}
                    </h3>
                    <p className="text-[11px] truncate mt-0.5" style={{ color: 'var(--t-muted)' }}>
                      {book.author}
                    </p>

                    <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(127, 110, 95, 0.25)' }}>
                      <div
                        className="w-full h-full rounded-full motion-safe:transition-transform motion-safe:duration-300"
                        style={{
                          transform: `scaleX(${progressRatio})`,
                          transformOrigin: 'left',
                          background: 'var(--t-accent)',
                        }}
                      />
                    </div>
                    <p className="text-[10px] mt-1 diary-tabular" style={{ color: 'var(--t-muted)' }}>
                      {book.status === 'completed'
                        ? 'Completed'
                        : book.pages
                          ? `${book.currentPage || 0} / ${book.pages} p. (${book.progress || 0}%)`
                          : `${book.currentPage || 0} pages read`}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {(Array.isArray(book.genres) && book.genres.length > 0 ? book.genres : Array.isArray(book.tags) ? book.tags : [])
                        .slice(0, 2)
                        .map((g) => (
                          <span
                            key={g}
                            className="text-[9px] px-2 py-0.5 rounded-full font-bold"
                            style={{ background: 'rgba(127, 110, 95, 0.16)', color: 'var(--t-ink)' }}
                          >
                            {g}
                          </span>
                        ))}
                    </div>
                  </div>
                </Link>

                <div
                  className="px-1.5 pb-1.5 pt-1 flex items-center justify-end gap-0.5"
                  style={{ borderTop: '1px solid var(--t-line-color)' }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartReading(bookWithId);
                    }}
                    className="diary-press min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--t-muted)' }}
                    title="Reading Timer"
                    aria-label={`Reading timer for ${book.title}`}
                  >
                    <BsClock className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSpineBook(bookWithId);
                    }}
                    className="diary-press min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--t-muted)' }}
                    title="Customize Spine"
                    aria-label={`Customize spine for ${book.title}`}
                  >
                    <BsPalette2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditModal(bookWithId);
                    }}
                    className="diary-press min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--t-muted)' }}
                    title="Edit Book"
                    aria-label={`Edit ${book.title}`}
                  >
                    <BsPencilSquare className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(safeBookId);
                    }}
                    className="diary-press min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--t-danger)' }}
                    title="Delete Book"
                    aria-label={`Delete ${book.title}`}
                  >
                    <BsTrash3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Book Modal — Fully Theme-Aligned + Cover Finder + Upload */}
      {isModalOpen && (
        <DiaryEditorModal
          title={editingBook ? 'Edit Book' : 'Add Book to Shelf'}
          onClose={draftGuard.requestClose}
          busy={saving}
          footer={
            <>
              {editingBook && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setSpineBook(editingBook)}
                  className="diary-press min-h-11 rounded-full px-3.5 text-xs font-bold mr-auto inline-flex items-center gap-1.5"
                  style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
                >
                  <BsPalette2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Spine
                </button>
              )}
              <button
                type="button"
                onClick={draftGuard.requestClose}
                disabled={saving}
                className="diary-press min-h-11 rounded-full px-5 text-sm font-semibold"
                style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="book-editor-form"
                disabled={saving}
                className="diary-press min-h-11 rounded-full px-6 text-sm font-bold disabled:opacity-60"
                style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
              >
                {saving ? 'Saving…' : 'Save Book'}
              </button>
            </>
          }
        >
          {/* Multi-Source Auto-Search (Google Books + Open Library + iTunes + ISBN) */}
          <form onSubmit={handleSearchOL} className="mb-4">
            <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
              Auto-Fill Book Info (Title, Author, or ISBN)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchQueryChange}
                placeholder="Search title, author, or ISBN-13..."
                className="diary-paper-input flex-1 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={searching}
                className="diary-press px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 shrink-0"
                style={{ background: 'rgba(127, 110, 95, 0.16)', color: 'var(--t-paper-ink)' }}
              >
                <BsSearch className="w-3 h-3" />
                {searching ? 'Searching...' : 'Search'}
              </button>
            </div>

            {searching && (
              <div
                className="mt-2 p-2.5 text-xs rounded-xl flex items-center gap-2"
                style={{ background: 'rgba(127, 110, 95, 0.08)', color: 'var(--t-paper-muted)' }}
              >
                <div
                  className="w-3.5 h-3.5 border-2 rounded-full animate-spin"
                  style={{ borderColor: 'var(--t-line-color)', borderTopColor: 'var(--t-paper-accent)' }}
                />
                Searching Google Books, Open Library &amp; iTunes...
              </div>
            )}

            {!searching && searchResults.length > 0 && (
              <div
                className="mt-2 max-h-52 overflow-y-auto rounded-2xl p-1.5 space-y-1 shadow-inner"
                style={{ background: 'var(--t-paper)', border: '1px solid var(--t-line-color)' }}
              >
                {searchResults.map((r, i) => (
                  <button
                    type="button"
                    key={r.olKey || r.googleId || i}
                    onClick={() => selectOLBook(r)}
                    className="w-full p-2 rounded-xl cursor-pointer flex items-center gap-2.5 text-xs text-left transition-colors"
                    style={{ color: 'var(--t-paper-ink)' }}
                  >
                    <DiaryBookCover book={r} src={r.cover} width={28} height={40} compact showCrease={false} />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold truncate">{r.title}</p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--t-paper-muted)' }}>
                        {[r.author, r.pages ? `${r.pages} pages` : null, r.genres?.slice(0, 2).join(', ')]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {!searching && hasSearched && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
              <p className="mt-2 text-xs italic px-1" style={{ color: 'var(--t-paper-muted)' }}>
                No matches found for &ldquo;{searchQuery.trim()}&rdquo; — you can enter details manually below.
              </p>
            )}
          </form>

          <form id="book-editor-form" onSubmit={handleSave} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                Book Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="diary-paper-input px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Author(s)
                </label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Author name"
                  className="diary-paper-input px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  ISBN (optional)
                </label>
                <input
                  type="text"
                  value={isbn}
                  onChange={(e) => setIsbn(e.target.value)}
                  placeholder="9780..."
                  className="diary-paper-input px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Shelf Status
                </label>
                <DiarySelect
                  label="Shelf status"
                  value={status}
                  onChange={setStatus}
                  options={[
                    { value: 'reading', label: 'Reading' },
                    { value: 'completed', label: 'Completed' },
                    { value: 'want-to-read', label: 'Want to Read' },
                    { value: 'paused', label: 'Paused' },
                    { value: 'dropped', label: 'Dropped' },
                    { value: 'rereading', label: 'Rereading' },
                  ]}
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Rating (0 – 5)
                </label>
                <input
                  type="number"
                  min="0"
                  max="5"
                  step="0.5"
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                  className="diary-paper-input px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Current Page
                </label>
                <input
                  type="number"
                  min="0"
                  value={currentPage}
                  onChange={(e) => setCurrentPage(e.target.value)}
                  className="diary-paper-input px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Total Pages
                </label>
                <input
                  type="number"
                  min="0"
                  value={pages}
                  onChange={(e) => setPages(e.target.value)}
                  className="diary-paper-input px-3 py-2"
                />
              </div>
            </div>

            {/* Cover URL + Edition Gallery Finder + Local Photo Upload */}
            <div
              className="rounded-2xl p-3 space-y-2.5"
              style={{ background: 'rgba(127, 110, 95, 0.07)', border: '1px solid var(--t-line-color)' }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-bold" style={{ color: 'var(--t-paper-muted)' }}>
                  Book Cover
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleFindCoversOnly}
                    disabled={findingCovers}
                    className="diary-press min-h-[34px] px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5"
                    style={{ background: 'rgba(127, 110, 95, 0.16)', color: 'var(--t-paper-ink)' }}
                  >
                    <BsImages className="w-3 h-3" aria-hidden="true" />
                    {findingCovers ? 'Finding...' : 'Find covers'}
                  </button>
                  <button
                    type="button"
                    onClick={() => coverFileRef.current?.click()}
                    className="diary-press min-h-[34px] px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5"
                    style={{ background: 'rgba(127, 110, 95, 0.16)', color: 'var(--t-paper-ink)' }}
                  >
                    <BsUpload className="w-3 h-3" aria-hidden="true" />
                    Upload photo
                  </button>
                  <input
                    ref={coverFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadCoverPhoto}
                    className="sr-only"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="url"
                  value={cover}
                  onChange={(e) => setCover(e.target.value)}
                  placeholder="https://... or upload photo"
                  className="diary-paper-input flex-1 px-3 py-2 text-xs"
                />
                <DiaryBookCover
                  book={{ title: title || 'Preview', author, cover, id: editingBook?.id }}
                  src={cover}
                  width={36}
                  height={52}
                  compact
                  showCrease={false}
                />
              </div>

              {coverError && (
                <p className="text-[11px] font-semibold" style={{ color: 'var(--t-danger-paper)' }}>
                  {coverError}
                </p>
              )}

              {coverCandidates.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
                    Tap an edition cover to apply (keeps your title &amp; notes untouched):
                  </p>
                  <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
                    {coverCandidates.map((cand, idx) => (
                      <button
                        key={`${cand.url}-${idx}`}
                        type="button"
                        onClick={() => {
                          setCover(cand.url);
                          setCoverCandidates([]);
                        }}
                        className="diary-press shrink-0 rounded-lg overflow-hidden border-2"
                        style={{
                          borderColor: cover === cand.url ? 'var(--t-paper-accent)' : 'transparent',
                        }}
                        title={cand.label}
                      >
                        <DiaryBookCover book={{ title: cand.label }} src={cand.url} width={54} height={80} compact showCrease={false} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Genres (comma separated)
                </label>
                <input
                  type="text"
                  value={genres}
                  onChange={(e) => setGenres(e.target.value)}
                  placeholder="Fantasy, Romance, Sci-Fi"
                  className="diary-paper-input px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Custom Shelves (comma separated)
                </label>
                <input
                  type="text"
                  value={customShelves}
                  onChange={(e) => setCustomShelves(e.target.value)}
                  placeholder="Train Reads, Comfort Re-reads"
                  className="diary-paper-input px-3 py-2"
                />
              </div>
            </div>

            <div
              className="rounded-2xl overflow-hidden"
              style={{
                background: 'var(--t-paper-input-bg)',
                border: '1px solid var(--t-line-color)',
              }}
            >
              <button
                type="button"
                onClick={() => setEditionDrawerOpen((prev) => !prev)}
                aria-expanded={editionDrawerOpen}
                className="diary-press w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
              >
                <span className="text-xs font-bold shrink-0" style={{ color: 'var(--t-paper-ink)' }}>
                  Edition &amp; dates (optional)
                </span>
                <span className="flex items-center gap-2 min-w-0">
                  {!editionDrawerOpen && (publisher.trim() || startedOn || finishedOn || wishlist) && (
                    <span className="text-[11px] truncate" style={{ color: 'var(--t-paper-muted)' }}>
                      {[
                        publisher.trim() || null,
                        startedOn || finishedOn ? 'Dates set' : null,
                        wishlist ? 'Wishlist' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  )}
                  <BsChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                      editionDrawerOpen ? 'rotate-180' : ''
                    }`}
                    style={{ color: 'var(--t-paper-muted)' }}
                    aria-hidden="true"
                  />
                </span>
              </button>

              {editionDrawerOpen && (
                <div
                  className="px-3.5 pb-3.5 pt-3 space-y-3"
                  style={{ borderTop: '1px solid var(--t-line-color)' }}
                >
                  <div>
                    <label
                      htmlFor="book-publisher"
                      className="block text-xs font-bold mb-1"
                      style={{ color: 'var(--t-paper-muted)' }}
                    >
                      Publisher
                    </label>
                    <input
                      id="book-publisher"
                      type="text"
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                      placeholder="e.g. Tor Books, Penguin Classics"
                      className="diary-paper-input px-3 py-2"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="book-started-on"
                        className="block text-xs font-bold mb-1"
                        style={{ color: 'var(--t-paper-muted)' }}
                      >
                        Started on
                      </label>
                      <input
                        id="book-started-on"
                        type="date"
                        value={startedOn}
                        onChange={(e) => setStartedOn(e.target.value)}
                        className="diary-paper-input px-3 py-2"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="book-finished-on"
                        className="block text-xs font-bold mb-1"
                        style={{ color: 'var(--t-paper-muted)' }}
                      >
                        Finished on
                      </label>
                      <input
                        id="book-finished-on"
                        type="date"
                        value={finishedOn}
                        onChange={(e) => setFinishedOn(e.target.value)}
                        className="diary-paper-input px-3 py-2"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div>
                      <span className="block text-xs font-bold" style={{ color: 'var(--t-paper-ink)' }}>
                        On wishlist
                      </span>
                      <span className="text-[11px]" style={{ color: 'var(--t-paper-muted)' }}>
                        Mark to buy or borrow later
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={wishlist}
                      aria-label="On wishlist"
                      onClick={() => setWishlist((prev) => !prev)}
                      className="diary-press shrink-0 h-8 w-12 rounded-full p-1 inline-flex items-center transition-colors"
                      style={{
                        background: wishlist ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.28)',
                      }}
                    >
                      <span
                        className="block w-6 h-6 rounded-full transition-transform"
                        style={{
                          background: wishlist ? 'var(--t-paper-on-accent)' : 'var(--t-paper)',
                          transform: wishlist ? 'translateX(16px)' : 'translateX(0)',
                        }}
                      />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="book-fav"
                type="checkbox"
                checked={favorite}
                onChange={(e) => setFavorite(e.target.checked)}
                className="w-4 h-4 rounded cursor-pointer"
              />
              <label htmlFor="book-fav" className="text-xs font-bold cursor-pointer" style={{ color: 'var(--t-paper-ink)' }}>
                Mark as Favorite Book
              </label>
            </div>

            <div className="pt-2.5" style={{ borderTop: '1px solid var(--t-line-color)' }}>
              <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                Private Reading Notes (Hidden from Public Website)
              </label>
              <textarea
                rows="3"
                value={privateNotes}
                onChange={(e) => setPrivateNotes(e.target.value)}
                placeholder="Thoughts, quotes, or notes stored in your private subcollection..."
                className="diary-paper-input px-3 py-2 text-xs resize-none"
              />
            </div>
          </form>
        </DiaryEditorModal>
      )}

      {draftGuard.confirmDiscard && <ConfirmDiscardDialog onStay={draftGuard.keepEditing} onDiscard={draftGuard.discard} />}

      <Suspense fallback={null}>
        {importPreview && (
          <BookmoryImportPreview
            preview={importPreview}
            busy={executingImport}
            progress={importProgress}
            onClose={() => setImportPreview(null)}
            onConfirm={handleConfirmImport}
          />
        )}

        {quickPeekBook && (
          <BookQuickPeekSheet
            book={quickPeekBook}
            isOpen={!!quickPeekBook}
            onClose={() => setQuickPeekBook(null)}
            onStartReading={handleStartReading}
            onEdit={openEditModal}
            onDelete={handleDelete}
            onCustomizeSpine={(book) => setSpineBook(book)}
          />
        )}

        {spineBook && (
          <SpineStudioSheet
            book={spineBook}
            isOpen={Boolean(spineBook)}
            onClose={() => setSpineBook(null)}
            onSaveSpine={handleSaveSpine}
          />
        )}

        {decorStudioOpen && (
          <ShelfDecorStudioSheet
            isOpen={decorStudioOpen}
            onClose={() => setDecorStudioOpen(false)}
            books={books}
            onBatchUpdateSpines={handleBatchUpdateSpines}
            onOpenShelfSlicer={() => {
              setDecorStudioOpen(false);
              setShelfSlicerOpen(true);
            }}
          />
        )}

        {shelfSlicerOpen && (
          <ShelfPhotoSlicerSheet
            isOpen={shelfSlicerOpen}
            onClose={() => setShelfSlicerOpen(false)}
            books={books}
            onApplyBatchSpines={handleBatchUpdateSpines}
          />
        )}
      </Suspense>

      <DiarySheetModal
        isOpen={importSheetOpen}
        onClose={() => setImportSheetOpen(false)}
        title="Import Bookmory Backup"
        subtitle="Preview every change before saving to your diary"
        maxWidth={480}
        footer={
          <>
            <button
              type="button"
              onClick={() => setImportSheetOpen(false)}
              className="diary-press min-h-[44px] px-4 rounded-full font-semibold text-sm"
              style={{
                background: 'var(--t-sheet-item-bg)',
                color: 'var(--t-sheet-ink)',
                border: '1px solid var(--t-sheet-border)',
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importing || loading}
              onClick={() => importInputRef.current?.click()}
              className="diary-press min-h-[44px] px-5 rounded-full font-bold text-sm inline-flex items-center gap-2 disabled:opacity-60"
              style={{
                background: 'var(--t-sheet-accent)',
                color: 'var(--t-sheet-on-accent)',
              }}
            >
              <BsFileEarmarkArrowUp className="w-4 h-4" aria-hidden="true" />
              {loading ? 'Loading shelf...' : importing ? 'Analyzing...' : 'Choose Bookmory file (.json / .md)'}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm leading-relaxed" style={{ color: 'var(--t-sheet-muted)' }}>
          <p style={{ color: 'var(--t-sheet-ink)' }}>
            Select your converted Bookmory <code className="font-mono text-xs">.json</code> backup or exported{' '}
            <code className="font-mono text-xs">.md</code> book files to bring in timed sessions, reading logs, and private notes.
          </p>
          <ul className="space-y-1.5 text-xs list-disc pl-4">
            <li>Matches books already on your shelf automatically to prevent duplicates.</li>
            <li>Preserves your curated covers, custom spines, and existing handwritten notes.</li>
            <li>Runs a non-destructive dry-run preview first — nothing is written until you confirm.</li>
          </ul>
        </div>
      </DiarySheetModal>

      <DiaryConfirmSheet
        isOpen={!!pendingDeleteId}
        title="Delete this book?"
        message="This removes the book from your library shelf. Reading session logs remain intact."
        confirmLabel="Delete book"
        destructive
        onConfirm={confirmDeleteBook}
        onCancel={() => setPendingDeleteId(null)}
      />
    </DiaryShell>
  );
};

BooksPage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};

export default BooksPage;
