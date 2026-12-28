import DiarySelect from '../../components/ui/DiarySelect';
import { DiarySheetModal, DiaryConfirmSheet } from '../../components/ui/DiarySheetModal';
import { DiaryBookCover } from '../../components/ui/DiaryBookCover';
import { getBookCoverUrl, getBookStableId } from '../../components/library/bookSpinePalette';
import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import PropTypes from 'prop-types';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { DiaryShell, useDiaryToast } from '../../components/diary/DiaryShell';
import { useAuth } from '../../context/AuthContext';
import { useTimer } from '../../context/TimerContext';
import { getCurrentLocalDateKey } from '../../domain/dates';
import { generateId } from '../../domain/id';
import { recordClientError } from '../../lib/errorTelemetry';
import {
  watchPublicBooks,
  watchJournalEntries,
  saveBook,
  getDiaryRepository,
  deleteBook,
  deleteSession,
  filterDeletedSessions,
  getBookPrivateNotes,
  getReadingSessions,
  publishLibraryItem,
  unpublishLibraryItem,
  watchPublicShelf,
  getCachedPrivateBooks,
  getCachedJournalEntries,
  getCachedPublicShelf,
} from '../../lib/db';

const SpineStudioSheet = lazy(() => import('../../components/library/SpineStudioSheet'));

const BOOK_FORMAT_LABELS = Object.freeze({
  paperbook: 'Paperback',
  paperback: 'Paperback',
  hardcover: 'Hardcover',
  hardback: 'Hardcover',
  ebook: 'E-book',
  audiobook: 'Audiobook',
});

const CURRENCY_SYMBOLS = Object.freeze({
  PHP: '₱',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  KRW: '₩',
});

function isSyntheticBookmorySession(s) {
  if (!s) return true;
  return (
    s.isDailySession === false ||
    s.source === 'bookmory' ||
    s.source === 'import_aggregate' ||
    /^bookmory_/i.test(String(s.id || ''))
  );
}

function formatSessionDuration(sess) {
  const seconds = Number(sess?.activeSeconds) || Number(sess?.durationSeconds) || 0;
  const fallbackMinutes = Number(sess?.minutes) || 0;
  const totalMinutes = seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : Math.round(fallbackMinutes);
  if (totalMinutes <= 0) return null;
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60);
    const rem = totalMinutes % 60;
    return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
  }
  return `${totalMinutes} min`;
}

function formatBookFormat(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  const key = cleaned.toLowerCase().replace(/[\s_-]+/g, '');
  if (BOOK_FORMAT_LABELS[key]) return BOOK_FORMAT_LABELS[key];
  return cleaned
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatPurchaseAmount(amount, currency) {
  if (amount === null || amount === undefined || amount === '') return '';
  const num = Number(amount);
  if (!Number.isFinite(num)) return '';
  const hasDecimals = Math.abs(num % 1) > 0.0001;
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
  const code = String(currency || '').trim();
  if (!code) return formatted;
  const symbol = CURRENCY_SYMBOLS[code.toUpperCase()];
  if (symbol) return `${symbol}${formatted}`;
  if (code.length === 1) return `${code}${formatted}`;
  return `${code.toUpperCase()} ${formatted}`;
}

function getAttemptStatusMeta(status) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'completed' || normalized === 'finished') {
    return {
      label: 'Completed',
      style: { background: 'var(--t-accent)', color: 'var(--t-on-accent)' },
    };
  }
  if (normalized === 'abandoned' || normalized === 'dropped') {
    return {
      label: 'Dropped',
      style: {
        background: 'var(--t-danger-bg)',
        color: 'var(--t-danger)',
        border: '1px solid var(--t-danger-border)',
      },
    };
  }
  if (normalized === 'paused') {
    return {
      label: 'Paused',
      style: { background: 'rgba(127, 110, 95, 0.18)', color: 'var(--t-ink)' },
    };
  }
  return {
    label: 'In Progress',
    style: { background: 'rgba(127, 110, 95, 0.18)', color: 'var(--t-ink)' },
  };
}
import { useDiarySessions } from '../../hooks/useDiarySessions';
// Retained temporarily as deprecated adapter reference for backwards compatibility (DIARY_STABILIZATION_IMPLEMENTATION.md Section 6):
// ReadingTimerModal is superseded by unified useTimer().startTimer() and ActivityTimerReviewModal.
import {
  BsArrowLeft,
  BsStarFill,
  BsHeartFill,
  BsClock,
  BsPencilSquare,
  BsTrash3,
  BsBook,
  BsJournalText,
  BsInfoCircle,
  BsGlobe,
  BsPalette2,
  BsPlusLg,
} from 'react-icons/bs';

export default function BookDetailPage({ darkMode, setDarkMode }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { startTimer, activeTimer } = useTimer();
  const notify = useDiaryToast();

  const initialCachedBook = (() => {
    if (!user?.uid || !id) return null;
    const list = getCachedPrivateBooks(user.uid);
    if (!list) return null;
    const found = list.find((b) => getBookStableId(b) === id || String(b.id) === id);
    return found ? { ...found, id: getBookStableId(found) } : null;
  })();

  const [book, setBook] = useState(() => initialCachedBook);
  const [loading, setLoading] = useState(() => !initialCachedBook);
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'sessions' | 'notes' | 'attempts'

  // Update Progress modal state
  const [isProgressModalOpen, setIsProgressModalOpen] = useState(false);
  const [newCurrentPage, setNewCurrentPage] = useState('');
  const [newStatus, setNewStatus] = useState('reading');
  const [savingProgress, setSavingProgress] = useState(false);
  const [logPageActivity, setLogPageActivity] = useState(false);
  const [progressError, setProgressError] = useState('');

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [pendingDeleteSession, setPendingDeleteSession] = useState(null);
  const [spineStudioOpen, setSpineStudioOpen] = useState(false);

  // Private notes, linked journal entries & sessions
  const [privateNotes, setPrivateNotes] = useState('');
  const [journalEntries, setJournalEntries] = useState(
    () => (user?.uid ? getCachedJournalEntries(user.uid) : null) || [],
  );
  const [sessions, setSessions] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [loadedAttemptsBookId, setLoadedAttemptsBookId] = useState(null);
  const [loadingNotes, setLoadingNotes] = useState(true);
  const [loadingSessions, setLoadingSessions] = useState(true);

  const { sessions: canonicalSessions, loading: loadingCanonicalSessions } = useDiarySessions({
    libraryItemId: id,
    mediaType: 'book',
  });

  const displaySessions = useMemo(() => {
    const map = new Map();
    (sessions || []).forEach((s) => {
      if (s && s.id && !isSyntheticBookmorySession(s)) map.set(String(s.id), s);
    });
    (canonicalSessions || []).forEach((s) => {
      if (s && s.id && !isSyntheticBookmorySession(s)) map.set(String(s.id), s);
    });
    return filterDeletedSessions(Array.from(map.values())).sort((a, b) =>
      String(b.startedAt || b.date || '').localeCompare(String(a.startedAt || a.date || '')),
    );
  }, [sessions, canonicalSessions]);

  const bookId = book?.id;
  const loadingAttempts = Boolean(user && bookId && loadedAttemptsBookId !== bookId);
  const sortedAttempts = useMemo(() => {
    const list = loadedAttemptsBookId === bookId ? attempts : [];
    return [...list].sort((a, b) => {
      const ordDiff = (Number(a?.ordinal) || 0) - (Number(b?.ordinal) || 0);
      if (ordDiff !== 0) return ordDiff;
      return String(a?.startedOn || a?.completedOn || '').localeCompare(
        String(b?.startedOn || b?.completedOn || ''),
      );
    });
  }, [attempts, loadedAttemptsBookId, bookId]);
  const linkedJournalNotes = useMemo(() => {
    if (!bookId) return [];
    const targetIds = new Set([String(bookId), String(id || '')]);
    return (journalEntries || []).filter(
      (entry) =>
        entry.linkedMediaId &&
        targetIds.has(String(entry.linkedMediaId)) &&
        (!entry.linkedMediaType || entry.linkedMediaType === 'book'),
    );
  }, [journalEntries, bookId, id]);

  useEffect(() => {
    if (!user || !id) return undefined;
    const unsubscribe = watchPublicBooks(user.uid, (data) => {
      const found = data.find((b) => {
        const safeId = getBookStableId(b);
        return safeId === id || String(b.id) === id;
      });
      if (found) {
        const safeId = getBookStableId(found);
        setBook({ ...found, id: safeId });
      } else {
        setBook(null);
      }
      setLoading(false);
    });

    const unsubJournal = watchJournalEntries(user.uid, (entries) => {
      setJournalEntries(Array.isArray(entries) ? entries : []);
    });

    return () => {
      unsubscribe();
      unsubJournal();
    };
  }, [user, id]);

  useEffect(() => {
    if (!user || !book?.id) return undefined;

    let active = true;
    (async () => {
      try {
        const [notes, sess] = await Promise.all([
          getBookPrivateNotes(user.uid, book.id),
          getReadingSessions(user.uid, book.id),
        ]);
        if (active) {
          setPrivateNotes(notes || '');
          setSessions(Array.isArray(sess) ? sess : []);
        }
      } catch (err) {
        recordClientError('BookDetailPage.loadBookDetails', err, { bookId: book.id });
      } finally {
        if (active) {
          setLoadingNotes(false);
          setLoadingSessions(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [user, book?.id]);

  useEffect(() => {
    if (!user || !bookId) return undefined;

    let active = true;
    (async () => {
      try {
        const repo = getDiaryRepository(user.uid);
        const fetched =
          repo && typeof repo.getAttemptsForItem === 'function'
            ? await repo.getAttemptsForItem(bookId)
            : [];
        if (active) {
          setAttempts(Array.isArray(fetched) ? fetched : []);
          setLoadedAttemptsBookId(bookId);
        }
      } catch (err) {
        recordClientError('BookDetailPage.loadAttempts', err, { bookId });
        if (active) {
          setAttempts([]);
          setLoadedAttemptsBookId(bookId);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [user, bookId]);

  const initialShelf = user?.uid ? getCachedPublicShelf(user.uid) : null;
  const [isPublished, setIsPublished] = useState(() =>
    Boolean(initialShelf && initialCachedBook?.id && initialShelf.some((item) => String(item.id) === String(initialCachedBook.id))),
  );
  const [checkedBookId, setCheckedBookId] = useState(() => (initialShelf && initialCachedBook?.id ? initialCachedBook.id : null));
  const publicationChecked = checkedBookId === book?.id;

  useEffect(() => {
    if (!user || !book?.id) return undefined;
    const unsub = watchPublicShelf(user.uid, (shelf) => {
      setIsPublished(shelf.some((item) => String(item.id) === String(book.id)));
      setCheckedBookId(book.id);
    });
    return () => unsub();
  }, [user, book?.id]);

  const openProgressModal = () => {
    if (!book) return;
    setNewCurrentPage(String(book.currentPage || 0));
    setNewStatus(book.status || 'reading');
    setLogPageActivity(false);
    setProgressError('');
    setIsProgressModalOpen(true);
  };

  const handleTogglePublish = async () => {
    if (!user || !book) return;
    try {
      if (isPublished) {
        await unpublishLibraryItem(user.uid, book.id);
        setIsPublished(false);
        notify('Removed from public library.');
      } else {
        await publishLibraryItem(user.uid, book);
        setIsPublished(true);
        notify('Published to your public library.');
      }
    } catch (err) {
      notify(`Failed to update publication: ${err.message}`);
    }
  };

  const handleToggleFavorite = async () => {
    if (!user || !book) return;
    try {
      const updated = { ...book, favorite: !book.favorite };
      await saveBook(user.uid, updated, privateNotes);
      setBook(updated);
      notify(updated.favorite ? 'Added to favorites.' : 'Removed from favorites.');
    } catch (err) {
      notify(`Failed to update favorite: ${err.message}`);
    }
  };

  const handleSaveSpine = async (targetBook, spineStyle) => {
    if (!user || !targetBook) return;
    await saveBook(user.uid, {
      ...targetBook,
      spine: Object.keys(spineStyle || {}).length > 0 ? spineStyle : null,
    });
    notify('Spine style saved.');
  };

  const confirmDelete = async () => {
    setConfirmDeleteOpen(false);
    try {
      await deleteBook(user.uid, book.id);
      notify('Book removed from your shelves.');
      navigate('/app/library/books');
    } catch (err) {
      notify(`Failed to delete book: ${err.message}`);
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!user || !pendingDeleteSession?.id) return;
    const target = pendingDeleteSession;
    setPendingDeleteSession(null);
    try {
      await deleteSession(user.uid, String(target.id), {
        bookId: book?.id || id,
        mediaId: target.mediaId || target.libraryItemId || book?.id || id,
        mediaType: 'book',
      });
      setSessions((prev) => prev.filter((s) => String(s.id) !== String(target.id)));
      notify('Reading session deleted.');
    } catch (err) {
      recordClientError('BookDetailPage.deleteSession', err, { sessionId: target.id, bookId: book?.id });
      notify(`Failed to delete session: ${err?.message || 'Try again.'}`);
    }
  };

  const handleSaveProgress = async (e) => {
    e.preventDefault();
    if (!user || !book) return;
    setSavingProgress(true);
    setProgressError('');

    try {
      const pageNum = Math.max(0, parseInt(newCurrentPage, 10) || 0);
      const isCompleted = newStatus === 'completed' || (book.pages && pageNum >= book.pages);
      const statusToSet = isCompleted ? 'completed' : newStatus;

      if (logPageActivity && pageNum < (Number(book.currentPage) || 0)) {
        throw new Error('To log pages read, the ending page must exceed the previous page. Uncheck activity logging for corrections.');
      }

      const updated = {
        ...book,
        currentPage: pageNum,
        status: statusToSet,
        finishedOn: isCompleted ? book.finishedOn || getCurrentLocalDateKey() : '',
      };

      await saveBook(user.uid, updated, privateNotes);
      const startPage = Number(book.currentPage) || 0;
      if (logPageActivity && pageNum > startPage) {
        const nowIso = new Date().toISOString();
        const dateKey = getCurrentLocalDateKey();
        const repo = getDiaryRepository(user.uid);
        await repo.createSession({
          schemaVersion: 2,
          id: generateId('sess'),
          libraryItemId: String(book.id),
          mediaType: 'book',
          itemTitle: book.title || 'Reading session',
          itemCover: getBookCoverUrl(book, 'M'),
          source: 'manual',
          activeSeconds: 0,
          startPage,
          endPage: pageNum,
          pagesRead: Math.max(0, pageNum - startPage),
          date: dateKey,
          startedAt: nowIso,
          createdAt: nowIso,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila',
        });
      }
      setLogPageActivity(false);
      setIsProgressModalOpen(false);
      notify('Reading progress updated.');
    } catch (err) {
      setProgressError(err?.message || 'Failed to update progress.');
    } finally {
      setSavingProgress(false);
    }
  };

  if (loading) {
    return (
      <DiaryShell title="Book Detail" darkMode={darkMode} setDarkMode={setDarkMode}>
        <div className="py-24 text-center">
          <div
            className="w-8 h-8 border-2 rounded-full animate-spin mx-auto"
            style={{ borderColor: 'var(--t-line-color)', borderTopColor: 'var(--t-accent)' }}
          />
          <p className="text-xs mt-3" style={{ color: 'var(--t-muted)' }}>
            Loading book details...
          </p>
        </div>
      </DiaryShell>
    );
  }

  if (!book) {
    return (
      <DiaryShell title="Book Not Found" darkMode={darkMode} setDarkMode={setDarkMode}>
        <div className="diary-surface py-16 px-6 text-center max-w-md mx-auto">
          <BsBook className="w-12 h-12 mx-auto mb-4 opacity-50" style={{ color: 'var(--t-accent)' }} />
          <h2 className="diary-font-head text-lg font-bold">Book Not Found</h2>
          <p className="text-xs mt-1 mb-6" style={{ color: 'var(--t-muted)' }}>
            The requested book does not exist or has been removed.
          </p>
          <Link
            to="/app/library/books"
            className="diary-press inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full text-xs font-bold"
            style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
          >
            <BsArrowLeft className="w-3.5 h-3.5" /> Back to Books
          </Link>
        </div>
      </DiaryShell>
    );
  }

  const hasTotalPages = Boolean(book.pages && Number(book.pages) > 0);
  const progressPercent = hasTotalPages
    ? Math.min(100, Math.round(((book.currentPage || 0) / Number(book.pages)) * 100))
    : 0;
  const isCurrentTimer = Boolean(
    activeTimer?.mediaType === 'book' &&
      String(activeTimer?.itemId) === String(book.id) &&
      ['running', 'paused'].includes(activeTimer?.state),
  );

  const publisherText = String(book.publisher || '').trim();
  const publicationDateText = String(book.publicationDate || '').trim();
  const formattedBookFormat = formatBookFormat(book.bookFormat);
  const isWishlist = book.wishlist === true;
  const editionFields = [
    publisherText ? { label: 'Publisher', value: publisherText } : null,
    publicationDateText ? { label: 'Published', value: publicationDateText } : null,
    formattedBookFormat ? { label: 'Format', value: formattedBookFormat } : null,
  ].filter(Boolean);
  const validPurchases = (Array.isArray(book.purchases) ? book.purchases : []).filter(
    (p) =>
      p &&
      (String(p.store || '').trim() ||
        (p.amount !== null && p.amount !== undefined && p.amount !== '') ||
        String(p.date || '').trim() ||
        String(p.memo || '').trim()),
  );
  const hasEditionMetadata = editionFields.length > 0 || isWishlist;

  return (
    <DiaryShell title={book.title} darkMode={darkMode} setDarkMode={setDarkMode}>
      {/* Action Bar (DiaryShell header provides the unified Back button) */}
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <Link
          to={`/app/library/books?edit=${encodeURIComponent(book.id)}`}
          className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
          style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
        >
          <BsPencilSquare className="w-3.5 h-3.5" aria-hidden="true" />
          Edit
        </Link>
        <button
          type="button"
          onClick={() => setSpineStudioOpen(true)}
          className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
          style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
          aria-label="Customize book spine"
        >
          <BsPalette2 className="w-3.5 h-3.5" aria-hidden="true" />
          Spine
        </button>
        <button
          type="button"
          onClick={handleTogglePublish}
          aria-label={isPublished ? 'Unpublish from public shelf' : 'Publish to public shelf'}
          className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          style={{
            background: isPublished ? 'var(--t-accent)' : 'var(--t-surface)',
            color: isPublished ? 'var(--t-on-accent)' : 'var(--t-ink)',
            border: isPublished ? '1px solid transparent' : 'var(--t-line)',
          }}
          title={isPublished ? 'Published to Public Shelf (Click to unpublish)' : 'Publish to Public Shelf'}
        >
          <BsGlobe className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isPublished ? 'Published' : 'Publish'}</span>
        </button>
        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-label={book.favorite ? 'Remove from favorites' : 'Mark as favorite'}
          aria-pressed={Boolean(book.favorite)}
          className="diary-heart diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center cursor-pointer"
          style={{
            background: 'var(--t-surface)',
            color: book.favorite ? 'var(--t-favorite)' : 'var(--t-muted)',
            border: 'var(--t-line)',
          }}
          title={book.favorite ? 'Remove from favorites' : 'Mark as favorite'}
        >
          <BsHeartFill className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setConfirmDeleteOpen(true)}
          aria-label="Delete book"
          className="diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center cursor-pointer"
          style={{
            background: 'var(--t-danger-bg)',
            color: 'var(--t-danger)',
            border: '1px solid var(--t-danger-border)',
          }}
          title="Delete book"
        >
          <BsTrash3 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {publicationChecked && !isPublished && (
        <p className="mb-4 flex items-start gap-2 text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
          <BsInfoCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>This book is private and won&apos;t appear on your public library until you publish it.</span>
        </p>
      )}

      {/* Book Header Card */}
      <div className="diary-feature-card p-5 sm:p-8 mb-6">
        <div className="flex flex-col sm:flex-row gap-6 sm:gap-8 items-start">
          {/* Tactile Cover Art */}
          <div className="diary-detail-cover shrink-0 mx-auto sm:mx-0">
            <DiaryBookCover book={book} size="L" width={160} height={240} loading="eager" />
          </div>

          {/* Book Metadata */}
          <div className="flex-1 w-full text-center sm:text-left min-w-0">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-2">
              <span
                className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider"
                style={{ background: 'rgba(127, 110, 95, 0.18)', color: 'var(--t-ink)' }}
              >
                {book.status || 'reading'}
              </span>
              {Number(book.rating) > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold"
                  style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
                >
                  <BsStarFill className="w-2.5 h-2.5" aria-hidden="true" />
                  {book.rating} / 5
                </span>
              )}
            </div>

            <h1 className="diary-font-head text-2xl sm:text-3xl font-semibold leading-snug">{book.title}</h1>
            <p className="text-sm font-medium mt-1" style={{ color: 'var(--t-muted)' }}>
              {book.author || 'Unknown Author'}
            </p>

            {/* Progress Section */}
            <div
              className="mt-5 p-4 rounded-2xl text-left"
              style={{ background: 'rgba(127, 110, 95, 0.12)', border: '1px solid var(--t-line-color)' }}
            >
              <div className="flex items-center justify-between text-xs font-semibold mb-2 gap-2">
                <span>Reading Progress</span>
                <span className="diary-tabular" style={{ color: 'var(--t-muted)' }}>
                  {hasTotalPages
                    ? `${book.currentPage || 0} / ${book.pages} pages (${progressPercent}%)`
                    : `${book.currentPage || 0} pages read`}
                </span>
              </div>

              <div className="h-2 rounded-full overflow-hidden mb-4" style={{ background: 'rgba(127, 110, 95, 0.25)' }}>
                <div
                  className="h-full w-full rounded-full"
                  style={{
                    background: 'var(--t-accent)',
                    transformOrigin: 'left',
                    transform: `scaleX(${progressPercent / 100})`,
                    transition: 'transform 500ms var(--t-ease-expo)',
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    startTimer({
                      mediaType: 'book',
                      itemId: book.id || book.coverId,
                      itemTitle: book.title,
                      itemAuthor: book.author || '',
                      itemCover: getBookCoverUrl(book, 'M'),
                      fromPage: book.currentPage || 0,
                      totalPages: book.pages || null,
                    });
                  }}
                  className="diary-press inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-full text-sm font-bold cursor-pointer"
                  style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
                >
                  <BsClock className="w-3.5 h-3.5" aria-hidden="true" />
                  {isCurrentTimer ? 'Resume Reading' : 'Start Reading'}
                </button>
                <button
                  type="button"
                  onClick={openProgressModal}
                  className="diary-press inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full text-xs font-bold cursor-pointer"
                  style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
                >
                  <BsPencilSquare className="w-3.5 h-3.5" aria-hidden="true" /> Update Progress
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Section Tabs (Scroll-safe on 360-390px screens) */}
      <div
        className="flex overflow-x-auto whitespace-nowrap mb-5 gap-5 text-xs font-bold"
        style={{ borderBottom: '1px solid var(--t-line-color)', scrollbarWidth: 'none' }}
      >
        {[
          { id: 'overview', label: <>Overview</> },
          { id: 'sessions', label: <>Sessions ({displaySessions.length})</> },
          { id: 'notes', label: <>Notes &amp; Quotes ({linkedJournalNotes.length + (privateNotes ? 1 : 0)})</> },
          { id: 'attempts', label: <>Attempts{sortedAttempts.length > 0 ? ` (${sortedAttempts.length})` : ''}</> },
        ].map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="pb-3 min-h-[44px] cursor-pointer transition-colors shrink-0"
              style={{
                borderBottom: selected ? '2.5px solid var(--t-accent)' : '2.5px solid transparent',
                color: selected ? 'var(--t-ink)' : 'var(--t-muted)',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Contents */}
      {activeTab === 'overview' && (
        <div className="diary-surface p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>Started</p>
              <p className="text-xs font-semibold mt-0.5">{book.startedOn || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>Finished</p>
              <p className="text-xs font-semibold mt-0.5">{book.finishedOn || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>Total Pages</p>
              <p className="text-xs font-semibold mt-0.5">{book.pages ? `${book.pages} pages` : 'Unknown'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>Edition / ISBN</p>
              <p className="text-xs font-semibold mt-0.5 truncate">{book.isbn || book.olKey || 'Standard'}</p>
            </div>
          </div>

          {hasEditionMetadata && (
            <div className="pt-4 space-y-3" style={{ borderTop: '1px solid var(--t-line-color)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>
                  Edition &amp; Ownership
                </p>
                {isWishlist && (
                  <span
                    className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                    style={{
                      background: 'var(--t-surface)',
                      color: 'var(--t-accent)',
                      border: '1px solid var(--t-line-color)',
                    }}
                  >
                    Wishlist
                  </span>
                )}
              </div>
              {editionFields.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {editionFields.map((item) => (
                    <div key={item.label} className="min-w-0">
                      <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>
                        {item.label}
                      </p>
                      <p className="text-xs font-semibold mt-0.5 truncate" style={{ color: 'var(--t-ink)' }}>
                        {item.value}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {validPurchases.length > 0 && (
            <div className="pt-4" style={{ borderTop: '1px solid var(--t-line-color)' }}>
              <p className="text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--t-muted)' }}>
                Purchases
              </p>
              <div className="space-y-2">
                {validPurchases.map((purchase, idx) => {
                  const amountLabel = formatPurchaseAmount(purchase.amount, purchase.currency);
                  const storeLabel = String(purchase.store || '').trim() || 'Purchase';
                  const subParts = [
                    String(purchase.date || '').trim(),
                    String(purchase.memo || '').trim(),
                  ].filter(Boolean);
                  return (
                    <div
                      key={purchase.id || `purchase-${idx}`}
                      className="px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-xs"
                      style={{ background: 'var(--t-surface)', border: '1px solid var(--t-line-color)' }}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold truncate" style={{ color: 'var(--t-ink)' }}>
                          {storeLabel}
                        </p>
                        {subParts.length > 0 && (
                          <p className="text-[11px] mt-0.5 diary-tabular truncate" style={{ color: 'var(--t-muted)' }}>
                            {subParts.join(' · ')}
                          </p>
                        )}
                      </div>
                      {amountLabel && (
                        <span className="font-bold diary-tabular shrink-0" style={{ color: 'var(--t-accent)' }}>
                          {amountLabel}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {Array.isArray(book.customShelves) && book.customShelves.length > 0 && (
            <div className="pt-4" style={{ borderTop: '1px solid var(--t-line-color)' }}>
              <p className="text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--t-muted)' }}>Custom Shelves</p>
              <div className="flex flex-wrap gap-1.5">
                {book.customShelves.map((shelf) => (
                  <span
                    key={shelf}
                    className="text-[11px] px-3 py-1 rounded-full font-bold"
                    style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
                  >
                    {shelf}
                  </span>
                ))}
              </div>
            </div>
          )}

          {book.genres && (Array.isArray(book.genres) ? book.genres.length > 0 : Boolean(book.genres)) && (
            <div className="pt-4" style={{ borderTop: '1px solid var(--t-line-color)' }}>
              <p className="text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--t-muted)' }}>Genres &amp; Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {(Array.isArray(book.genres) ? book.genres : [book.genres]).map((g, idx) => (
                  <span
                    key={idx}
                    className="text-[11px] px-2.5 py-1 rounded-full font-semibold"
                    style={{ background: 'rgba(127, 110, 95, 0.16)', color: 'var(--t-ink)' }}
                  >
                    {g}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'sessions' && (
        <div className="diary-surface p-5 sm:p-6">
          {loadingSessions && loadingCanonicalSessions ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--t-muted)' }}>
              Loading sessions...
            </div>
          ) : displaySessions.length === 0 ? (
            <div className="py-10 text-center">
              <BsClock className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-xs font-bold">No reading sessions recorded yet</p>
              <p className="text-[11px] mt-1" style={{ color: 'var(--t-muted)' }}>
                Use Start Reading or Update Progress to record your reading sessions.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displaySessions.map((sess, idx) => {
                const sessionDate = sess.date || sess.startedAt?.split('T')[0] || 'Unknown Date';
                const rawStart = sess.startPage ?? sess.fromPage;
                const rawEnd = sess.endPage ?? sess.toPage;
                const hasStart = rawStart !== null && rawStart !== undefined && rawStart !== '';
                const hasEnd = rawEnd !== null && rawEnd !== undefined && rawEnd !== '';
                const startNum = hasStart ? Number(rawStart) : null;
                const endNum = hasEnd ? Number(rawEnd) : null;
                const explicitPages = Number(sess.pagesRead);
                const pagesReadCount =
                  Number.isFinite(explicitPages) && explicitPages > 0
                    ? explicitPages
                    : hasStart && hasEnd && Number.isFinite(startNum) && Number.isFinite(endNum) && endNum > startNum
                      ? endNum - startNum
                      : 0;
                const durationLabel = formatSessionDuration(sess);
                const sessionNote = sess.notes || sess.note || '';

                const pageSummary =
                  hasStart && hasEnd
                    ? `Pages ${rawStart} \u2192 ${rawEnd}${pagesReadCount > 0 ? ` (${pagesReadCount} ${pagesReadCount === 1 ? 'page' : 'pages'})` : ''}`
                    : hasEnd
                      ? `Reached p. ${rawEnd}${pagesReadCount > 0 ? ` (${pagesReadCount} ${pagesReadCount === 1 ? 'page' : 'pages'})` : ''}`
                      : pagesReadCount > 0
                        ? `${pagesReadCount} ${pagesReadCount === 1 ? 'page' : 'pages'} read`
                        : '';

                const detailParts = [pageSummary, sessionNote].filter(Boolean);

                return (
                  <div
                    key={sess.id || idx}
                    className="p-3.5 rounded-2xl flex items-center justify-between gap-3 text-xs"
                    style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold diary-tabular">{sessionDate}</p>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--t-muted)' }}>
                        {detailParts.length > 0 ? detailParts.join(' · ') : 'Timed reading session'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold diary-tabular" style={{ color: 'var(--t-accent)' }}>
                        {durationLabel || 'Progress log'}
                      </span>
                      {sess.id && (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteSession(sess)}
                          aria-label={`Delete session from ${sessionDate}`}
                          title="Delete session"
                          className="diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center cursor-pointer shrink-0"
                          style={{
                            background: 'var(--t-danger-bg)',
                            color: 'var(--t-danger)',
                            border: '1px solid var(--t-danger-border)',
                          }}
                        >
                          <BsTrash3 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'notes' && (
        <div className="diary-surface p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="diary-font-head text-base font-semibold">Private Notes &amp; Quotes</h2>
            <Link
              to={`/app/journal?action=new&mediaId=${encodeURIComponent(book.id)}&mediaType=book`}
              className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
              style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
            >
              <BsPlusLg className="w-3 h-3" aria-hidden="true" /> Write note
            </Link>
          </div>

          {loadingNotes ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--t-muted)' }}>
              Loading notes...
            </div>
          ) : !privateNotes && linkedJournalNotes.length === 0 ? (
            <div className="py-10 text-center">
              <BsJournalText className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-xs font-bold">No private notes or quotes yet</p>
              <p className="text-[11px] mt-1" style={{ color: 'var(--t-muted)' }}>
                Notes linked to this book from your Notes wall or Edit Book appear here privately.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {privateNotes && (
                <div
                  className="whitespace-pre-wrap text-xs leading-relaxed p-4 rounded-2xl"
                  style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}
                >
                  <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: 'var(--t-muted)' }}>
                    Book Margin Notes
                  </p>
                  {privateNotes}
                </div>
              )}

              {linkedJournalNotes.map((entry) => (
                <article
                  key={entry.id}
                  className="p-4 rounded-2xl"
                  style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--t-accent)' }}>
                      {entry.title || entry.type || 'Note'}
                    </span>
                    <span className="text-[10px]" style={{ color: 'var(--t-muted)' }}>
                      {entry.date || entry.createdAt?.split('T')[0]}
                    </span>
                  </div>
                  <p className={`text-xs leading-relaxed whitespace-pre-line ${entry.type === 'book_quote' ? 'italic' : ''}`}>
                    {entry.type === 'book_quote' ? `“${entry.body}”` : entry.body}
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'attempts' && (
        <div className="diary-surface p-5 sm:p-6">
          {loadingAttempts ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--t-muted)' }}>
              Loading reading attempts...
            </div>
          ) : sortedAttempts.length > 0 ? (
            <div className="space-y-3">
              {sortedAttempts.map((attempt, idx) => {
                const ordinal = Number(attempt.ordinal) > 0 ? Number(attempt.ordinal) : idx + 1;
                const statusMeta = getAttemptStatusMeta(attempt.status);
                const attemptRating = Number(attempt.rating);
                const hasRating = Number.isFinite(attemptRating) && attemptRating > 0;
                const progressTotal = attempt.progress?.total ?? (hasTotalPages ? Number(book.pages) : null);
                const rawCurrent = attempt.progress?.current;
                const hasCurrent =
                  rawCurrent !== null && rawCurrent !== undefined && Number.isFinite(Number(rawCurrent));
                const currentPages = hasCurrent
                  ? Number(rawCurrent)
                  : attempt.status === 'completed' && progressTotal
                    ? Number(progressTotal)
                    : null;
                const progressPct =
                  currentPages !== null && progressTotal && Number(progressTotal) > 0
                    ? Math.min(100, Math.round((currentPages / Number(progressTotal)) * 100))
                    : null;

                let dateRangeLabel = 'Dates not recorded';
                if (attempt.startedOn && attempt.completedOn) {
                  dateRangeLabel = `${attempt.startedOn} \u2192 ${attempt.completedOn}`;
                } else if (attempt.startedOn) {
                  dateRangeLabel = `${attempt.startedOn} \u2192 ${statusMeta.label}`;
                } else if (attempt.completedOn) {
                  dateRangeLabel = `Completed ${attempt.completedOn}`;
                }

                return (
                  <div
                    key={attempt.id || `attempt-${ordinal}`}
                    className="p-4 rounded-2xl text-xs space-y-2.5"
                    style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold">Read #{ordinal}</p>
                        <p className="text-[11px] mt-0.5 diary-tabular" style={{ color: 'var(--t-muted)' }}>
                          {dateRangeLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {hasRating && (
                          <span
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold diary-tabular"
                            style={{
                              background: 'var(--t-surface)',
                              color: 'var(--t-ink)',
                              border: '1px solid var(--t-line-color)',
                            }}
                            aria-label={`Rated ${attemptRating} out of 5`}
                          >
                            <span aria-hidden="true" style={{ color: 'var(--t-accent)' }}>&#9733;</span>
                            {attemptRating}
                          </span>
                        )}
                        <span
                          className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full"
                          style={statusMeta.style}
                        >
                          {statusMeta.label}
                        </span>
                      </div>
                    </div>

                    {currentPages !== null && (progressTotal || currentPages > 0) && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--t-muted)' }}>
                          <span>Page progress</span>
                          <span className="diary-tabular font-semibold" style={{ color: 'var(--t-ink)' }}>
                            {progressTotal
                              ? `${currentPages} / ${progressTotal} pages${progressPct !== null ? ` (${progressPct}%)` : ''}`
                              : `${currentPages} pages`}
                          </span>
                        </div>
                        {progressPct !== null && (
                          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(127, 110, 95, 0.2)' }}>
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${progressPct}%`, background: 'var(--t-accent)' }}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className="p-4 rounded-2xl flex items-center justify-between text-xs"
              style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}
            >
              <div>
                <span className="font-bold">Attempt #1 ({book.status === 'completed' ? 'Completed' : 'Current'})</span>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--t-muted)' }}>
                  Started: {book.startedOn || 'Initial'} &bull; Completed: {book.finishedOn || 'In progress'}
                </p>
              </div>
              <span
                className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full"
                style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
              >
                {book.status || 'reading'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Update Progress Modal */}
      <DiarySheetModal
        isOpen={isProgressModalOpen}
        onClose={() => setIsProgressModalOpen(false)}
        title="Update Reading Progress"
        subtitle={book.title}
        maxWidth={400}
      >
        <form onSubmit={handleSaveProgress} className="space-y-4">
          <div>
            <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
              Current Page {book.pages ? `(out of ${book.pages})` : ''}
            </label>
            <input
              type="number"
              min="0"
              max={book.pages || undefined}
              value={newCurrentPage}
              onChange={(e) => setNewCurrentPage(e.target.value)}
              className="diary-paper-input px-3.5 py-2.5"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
              Status
            </label>
            <DiarySelect
              label="Status"
              value={newStatus}
              onChange={setNewStatus}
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

          <label
            className="flex items-start gap-2.5 rounded-xl p-3 text-xs leading-5"
            style={{ background: 'rgba(127, 110, 95, 0.1)', color: 'var(--t-paper-ink)' }}
          >
            <input
              type="checkbox"
              checked={logPageActivity}
              onChange={(e) => setLogPageActivity(e.target.checked)}
              className="mt-1"
            />
            <span>
              <strong>Log pages as reading activity today</strong>
              <br />
              Only enable for pages genuinely read today. Leave off for corrections and imported progress. This records page activity without inventing reading minutes.
            </span>
          </label>

          {progressError && (
            <p
              role="alert"
              className="p-3 rounded-xl text-xs font-semibold"
              style={{
                background: 'var(--t-danger-bg)',
                color: 'var(--t-danger-paper)',
                border: '1px solid var(--t-danger-border)',
              }}
            >
              {progressError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsProgressModalOpen(false)}
              className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold cursor-pointer"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingProgress}
              className="diary-press min-h-[44px] px-5 rounded-full text-xs font-bold cursor-pointer disabled:opacity-60"
              style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
            >
              {savingProgress ? 'Saving...' : 'Save Progress'}
            </button>
          </div>
        </form>
      </DiarySheetModal>

      {spineStudioOpen && (
        <Suspense fallback={null}>
          <SpineStudioSheet
            book={book}
            isOpen={spineStudioOpen}
            onClose={() => setSpineStudioOpen(false)}
            onSaveSpine={handleSaveSpine}
          />
        </Suspense>
      )}

      <DiaryConfirmSheet
        isOpen={confirmDeleteOpen}
        title="Delete this book?"
        message={`Are you sure you want to delete "${book.title}"? Reading session logs remain intact.`}
        confirmLabel="Delete book"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <DiaryConfirmSheet
        isOpen={Boolean(pendingDeleteSession)}
        title="Delete this session?"
        message={`Delete the reading session from ${pendingDeleteSession?.date || pendingDeleteSession?.startedAt?.split('T')[0] || 'this date'}? It will be removed from your calendar and insights.`}
        confirmLabel="Delete session"
        destructive
        onConfirm={handleConfirmDeleteSession}
        onCancel={() => setPendingDeleteSession(null)}
      />
    </DiaryShell>
  );
}

BookDetailPage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};
