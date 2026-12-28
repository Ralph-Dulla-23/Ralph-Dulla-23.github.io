import React, { Suspense, lazy, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { Link, useSearchParams } from 'react-router-dom';
import DiarySelect from '../../components/ui/DiarySelect';
import ConfirmDiscardDialog from '../../components/ui/ConfirmDiscardDialog';
import { useEditorDraftGuard } from '../../hooks/useEditorDraftGuard';
import { DiarySheetModal, DiaryConfirmSheet } from '../../components/ui/DiarySheetModal';
import { DiaryShell, useDiaryToast } from '../../components/diary/DiaryShell';
import { useAuth } from '../../context/AuthContext';
import { getCurrentLocalDateKey } from '../../domain/dates';
import { getBookCoverUrl } from '../../components/library/bookSpinePalette';
import { observePublicHighlights } from '../../services/publicShelfService';
import { recordClientError } from '../../lib/errorTelemetry';
import {
  watchPublicBooks,
  watchPublicGames,
  watchJournalEntries,
  saveJournalEntry,
  deleteJournalEntry,
  publishHighlight,
  unpublishHighlight,
  isHighlightPublished,
  getCachedPrivateBooks,
  getCachedPrivateGames,
  getCachedJournalEntries,
} from '../../lib/db';
import {
  BsJournalText,
  BsPlusLg,
  BsSearch,
  BsTrash3,
  BsPencilSquare,
  BsQuote,
  BsLightbulb,
  BsController,
  BsBook,
  BsStarFill,
  BsCalendar3,
  BsX,
  BsLink45Deg,
  BsShare,
  BsCloudArrowUp,
  BsTag,
  BsWifiOff,
  BsLock,
  BsGlobe,
} from 'react-icons/bs';

const ShareableHighlightModal = lazy(() => import('../../components/highlights/ShareableHighlightModal'));

const ENTRY_TYPES = [
  { id: 'reflection', label: 'Reflection', shortLabel: 'Reflection', icon: BsLightbulb },
  { id: 'book_quote', label: 'Quote', shortLabel: 'Quote', icon: BsQuote },
  { id: 'game_moment', label: 'Game Moment', shortLabel: 'Game', icon: BsController },
  { id: 'session_note', label: 'Session Note', shortLabel: 'Session', icon: BsCalendar3 },
  { id: 'review', label: 'Review', shortLabel: 'Review', icon: BsStarFill },
];

function formatShortNoteDate(dateKey) {
  if (!dateKey) return 'Today';
  if (dateKey === getCurrentLocalDateKey()) return 'Today';
  const parsed = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateKey;
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(parsed);
}

const NOTE_PALETTE_VARS = [
  'var(--t-note-1)',
  'var(--t-note-2)',
  'var(--t-note-3)',
  'var(--t-note-4)',
  'var(--t-note-5)',
];

function mediaKey(type, id) {
  return `${type || 'book'}:${String(id)}`;
}

export default function JournalPage({ darkMode, setDarkMode }) {
  const { user } = useAuth();
  const notify = useDiaryToast();
  const [entries, setEntries] = useState(() => (user?.uid ? getCachedJournalEntries(user.uid) : null) || []);
  const [books, setBooks] = useState(() => (user?.uid ? getCachedPrivateBooks(user.uid) : null) || []);
  const [games, setGames] = useState(() => (user?.uid ? getCachedPrivateGames(user.uid) : null) || []);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const [isWriteModalOpen, setIsWriteModalOpen] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [entryTitle, setEntryTitle] = useState('');
  const [entryBody, setEntryBody] = useState('');
  const [entryType, setEntryType] = useState('reflection');
  const [entryDate, setEntryDate] = useState(() => getCurrentLocalDateKey());
  const [entryTags, setEntryTags] = useState('');
  const [linkedMediaKey, setLinkedMediaKey] = useState('');
  const [openMetaPanel, setOpenMetaPanel] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const noteBodyRef = useRef(null);

  const [selectedHighlight, setSelectedHighlight] = useState(null);
  const [publishedHighlightIds, setPublishedHighlightIds] = useState(new Set());
  const [cloudHighlightsReady, setCloudHighlightsReady] = useState(false);
  const [syncMetadata, setSyncMetadata] = useState({ hasPendingWrites: false, fromCache: false });
  const [searchParams, setSearchParams] = useSearchParams();

  const noteDraftSignature = JSON.stringify([
    entryTitle,
    entryBody,
    entryType,
    entryDate,
    entryTags,
    linkedMediaKey,
  ]);
  const closeWriteModalNow = useCallback(() => setIsWriteModalOpen(false), []);
  const draftGuard = useEditorDraftGuard(isWriteModalOpen, noteDraftSignature, closeWriteModalNow, true);

  useEffect(() => {
    if (!user) return undefined;
    const unsubBooks = watchPublicBooks(user.uid, setBooks);
    const unsubGames = watchPublicGames(user.uid, setGames);
    const unsubJournal = watchJournalEntries(user.uid, (data, meta) => {
      setEntries(data);
      if (meta) setSyncMetadata(meta);
    });
    return () => {
      unsubBooks();
      unsubGames();
      unsubJournal();
    };
  }, [user]);

  useEffect(() => {
    if (!user?.uid) return undefined;
    let active = true;
    const unsub = observePublicHighlights(
      user.uid,
      (items) => {
        if (!active) return;
        setPublishedHighlightIds(new Set((items || []).map((item) => String(item.id))));
        setCloudHighlightsReady(true);
      },
      (err) => {
        if (!active) return;
        recordClientError('JournalPage.observePublicHighlights', err);
        setCloudHighlightsReady(false);
      },
    );
    return () => {
      active = false;
      unsub?.();
    };
  }, [user?.uid]);

  const isEntryPublished = useCallback(
    (entryId) => {
      if (!entryId) return false;
      const key = String(entryId);
      if (cloudHighlightsReady) return publishedHighlightIds.has(key);
      return publishedHighlightIds.has(key) || isHighlightPublished(user?.uid, entryId);
    },
    [cloudHighlightsReady, publishedHighlightIds, user?.uid],
  );

  const openWriteModal = (presetMediaKey = '') => {
    setEditingEntryId(null);
    setEntryTitle('');
    setEntryBody('');
    setEntryType('reflection');
    setEntryDate(getCurrentLocalDateKey());
    setEntryTags('');
    setLinkedMediaKey(presetMediaKey);
    setOpenMetaPanel(null);
    setFormError('');
    setIsWriteModalOpen(true);
  };

  const openEditModal = (entry) => {
    setEditingEntryId(entry.id);
    setEntryTitle(entry.title || '');
    setEntryBody(entry.body || '');
    setEntryType(entry.type || 'reflection');
    setEntryDate(entry.date || entry.createdAt?.split('T')[0] || getCurrentLocalDateKey());
    setEntryTags(Array.isArray(entry.tags) ? entry.tags.join(', ') : '');
    if (entry.linkedMediaId) {
      const mType = entry.linkedMediaType || 'book';
      setLinkedMediaKey(mediaKey(mType, entry.linkedMediaId));
    } else {
      setLinkedMediaKey('');
    }
    setOpenMetaPanel(null);
    setFormError('');
    setIsWriteModalOpen(true);
  };

  useEffect(() => {
    const action = searchParams.get('action');
    if (action === 'new') {
      const linkId = searchParams.get('mediaId');
      const linkType = searchParams.get('mediaType') || 'book';
      queueMicrotask(() => openWriteModal(linkId ? mediaKey(linkType, linkId) : ''));
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      next.delete('mediaId');
      next.delete('mediaType');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const mediaMap = useMemo(() => {
    const map = new Map();
    books.forEach((b) => {
      if (b && b.id) {
        const entry = { ...b, mediaType: 'book' };
        map.set(mediaKey('book', b.id), entry);
        map.set(String(b.id), entry);
      }
    });
    games.forEach((g) => {
      if (g && g.id) {
        const entry = { ...g, mediaType: 'game' };
        map.set(mediaKey('game', g.id), entry);
        if (!map.has(String(g.id))) map.set(String(g.id), entry);
      }
    });
    return map;
  }, [books, games]);

  const resolveLinkedMedia = useCallback(
    (entry) => {
      if (!entry?.linkedMediaId) return null;
      if (entry.linkedMediaType) {
        const typed = mediaMap.get(mediaKey(entry.linkedMediaType, entry.linkedMediaId));
        if (typed) return typed;
      }
      return mediaMap.get(String(entry.linkedMediaId)) || null;
    },
    [mediaMap],
  );

  const filteredEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (typeFilter !== 'all' && entry.type !== typeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const titleMatch = (entry.title || '').toLowerCase().includes(q);
        const bodyMatch = (entry.body || '').toLowerCase().includes(q);
        const tagMatch = Array.isArray(entry.tags) && entry.tags.some((t) => String(t).toLowerCase().includes(q));
        const linked = resolveLinkedMedia(entry);
        const mediaMatch = Boolean(linked && (linked.title || '').toLowerCase().includes(q));
        return titleMatch || bodyMatch || tagMatch || mediaMatch;
      }
      return true;
    });
  }, [entries, typeFilter, searchQuery, resolveLinkedMedia]);

  // Split into 2 balanced visual columns for zero-JS-thrash aesthetic masonry
  const columns = useMemo(() => {
    const cols = [[], []];
    filteredEntries.forEach((entry, idx) => {
      cols[idx % 2].push({ entry, idx });
    });
    return cols;
  }, [filteredEntries]);

  const handleSaveEntry = async (e) => {
    e.preventDefault();
    if (!entryBody.trim() || !user) return;
    setSaving(true);
    setFormError('');
    try {
      const linked = linkedMediaKey ? mediaMap.get(linkedMediaKey) : null;
      const existing = editingEntryId ? entries.find((item) => item.id === editingEntryId) : null;
      const parsedTags = entryTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const linkedMediaId = linked ? String(linked.id) : null;
      await saveJournalEntry(user.uid, {
        id: editingEntryId || undefined,
        createdAt: existing?.createdAt,
        title: entryTitle.trim(),
        body: entryBody.trim(),
        type: entryType,
        entryType,
        tags: parsedTags,
        date: entryDate || getCurrentLocalDateKey(),
        linkedMediaId,
        linkedMediaType: linked ? linked.mediaType : null,
      });
      setIsWriteModalOpen(false);
      notify(editingEntryId ? 'Note updated.' : 'Private note saved.');
    } catch (err) {
      recordClientError('JournalPage.saveEntry', err);
      setFormError(err?.message || 'Could not save this note. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (entryId) => {
    setPendingDeleteId(entryId);
  };

  const confirmDeleteEntry = async () => {
    if (!pendingDeleteId || !user) return;
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    try {
      await deleteJournalEntry(user.uid, id);
      notify('Note deleted.');
    } catch (err) {
      recordClientError('JournalPage.deleteEntry', err);
      notify(`Could not delete note: ${err?.message || 'Please try again.'}`);
    }
  };

  const handleOpenShareHighlight = (entry, linkedItem) => {
    const resolvedCover = linkedItem
      ? linkedItem.mediaType === 'book'
        ? getBookCoverUrl(linkedItem)
        : linkedItem.cover || ''
      : '';
    setSelectedHighlight({
      id: entry.id,
      type: entry.type,
      title: entry.title,
      body: entry.body,
      date: entry.date || entry.createdAt?.split('T')[0],
      mediaTitle: linkedItem?.title || '',
      linkedMediaTitle: linkedItem?.title || '',
      mediaCover: resolvedCover,
      mediaType: linkedItem?.mediaType || '',
      linkedMediaType: linkedItem?.mediaType || '',
    });
  };

  const handlePublishHighlight = async (highlight, shouldPublish) => {
    if (!user?.uid || !highlight?.id) return;
    if (shouldPublish) {
      await publishHighlight(user.uid, highlight);
      setPublishedHighlightIds((prev) => new Set(prev).add(String(highlight.id)));
      notify('Published to public highlights.');
    } else {
      await unpublishHighlight(user.uid, highlight.id);
      setPublishedHighlightIds((prev) => {
        const next = new Set(prev);
        next.delete(String(highlight.id));
        return next;
      });
      notify('Removed from public highlights.');
    }
  };

  const parsedDraftTags = useMemo(
    () =>
      entryTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    [entryTags],
  );

  const draftLinkedItem = useMemo(
    () => (linkedMediaKey ? mediaMap.get(linkedMediaKey) || null : null),
    [linkedMediaKey, mediaMap],
  );

  const draftWordCount = useMemo(() => {
    const trimmed = entryBody.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [entryBody]);

  return (
    <DiaryShell title="Notes" darkMode={darkMode} setDarkMode={setDarkMode}>
      {/* Calm Header */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="diary-font-head text-3xl font-semibold tracking-tight">Notes</h1>
            {syncMetadata.hasPendingWrites && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                style={{ background: 'var(--t-surface)', color: 'var(--t-accent)', border: 'var(--t-line)' }}
              >
                <BsCloudArrowUp className="w-3 h-3" aria-hidden="true" />
                Pending sync
              </span>
            )}
            {syncMetadata.fromCache && !syncMetadata.hasPendingWrites && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                style={{ background: 'var(--t-surface)', color: 'var(--t-muted)', border: 'var(--t-line)' }}
              >
                <BsWifiOff className="w-3 h-3" aria-hidden="true" />
                Offline copy
              </span>
            )}
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--t-muted)' }}>
            Private reflections, quotes &amp; passages · {entries.length} {entries.length === 1 ? 'note' : 'notes'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => openWriteModal()}
          className="diary-press shrink-0 min-h-[44px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
          style={{
            background: 'var(--t-accent)',
            color: 'var(--t-on-accent)',
          }}
        >
          <BsPlusLg className="w-3.5 h-3.5" aria-hidden="true" />
          New note
        </button>
      </div>

      {/* Search & Category Pills */}
      <div className="space-y-2.5 mb-5">
        <div className="relative">
          <BsSearch className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60" aria-hidden="true" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes, quotes, tags, or books..."
            aria-label="Search private notes"
            className="w-full pl-9 pr-11 py-2.5 rounded-full text-sm outline-none"
            style={{
              background: 'var(--t-surface)',
              color: 'var(--t-ink)',
              border: 'var(--t-line)',
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear note search"
              className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center opacity-70 hover:opacity-100"
            >
              <BsX className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
          <button
            type="button"
            onClick={() => setTypeFilter('all')}
            className="diary-press shrink-0 min-h-[44px] px-3.5 rounded-full text-xs font-bold"
            style={{
              background: typeFilter === 'all' ? 'var(--t-accent)' : 'var(--t-surface)',
              color: typeFilter === 'all' ? 'var(--t-on-accent)' : 'var(--t-ink)',
              border: typeFilter === 'all' ? '1px solid transparent' : 'var(--t-line)',
            }}
          >
            All ({entries.length})
          </button>
          {ENTRY_TYPES.map((t) => {
            const Icon = t.icon;
            const active = typeFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className="diary-press shrink-0 min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                style={{
                  background: active ? 'var(--t-accent)' : 'var(--t-surface)',
                  color: active ? 'var(--t-on-accent)' : 'var(--t-ink)',
                  border: active ? '1px solid transparent' : 'var(--t-line)',
                }}
              >
                <Icon className="w-3 h-3" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2-Column Aesthetic Pastel Masonry Wall */}
      {filteredEntries.length === 0 ? (
        <div className="diary-surface p-10 text-center">
          <BsJournalText className="w-8 h-8 mx-auto mb-2.5 opacity-45" aria-hidden="true" />
          <h3 className="diary-font-head text-lg font-semibold">
            {entries.length === 0 ? 'Your quiet notes wall' : 'No matching notes'}
          </h3>
          <p className="text-xs mt-1 max-w-xs mx-auto" style={{ color: 'var(--t-muted)' }}>
            {entries.length === 0
              ? 'Save book quotes, passing thoughts, and reflections privately.'
              : 'Try a different keyword or filter pill.'}
          </p>
          {entries.length === 0 && (
            <button
              type="button"
              onClick={() => openWriteModal()}
              className="diary-press mt-4 min-h-[44px] px-5 rounded-full text-xs font-bold"
              style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
            >
              Write your first note
            </button>
          )}
        </div>
      ) : (
        <div className="flex gap-2.5 sm:gap-3.5 items-start">
          {columns.map((col, colIdx) => (
            <div key={colIdx} className="flex-1 min-w-0 flex flex-col gap-2.5 sm:gap-3.5">
              {col.map(({ entry, idx }) => {
                const typeInfo = ENTRY_TYPES.find((t) => t.id === entry.type) || ENTRY_TYPES[0];
                const linkedItem = resolveLinkedMedia(entry);
                const cardBg = NOTE_PALETTE_VARS[idx % NOTE_PALETTE_VARS.length];
                const delay = idx < 10 ? idx * 45 : 0;
                const published = isEntryPublished(entry.id);

                return (
                  <article
                    key={entry.id}
                    className="diary-journal-card diary-note-enter p-3 sm:p-4 rounded-[20px] shadow-sm relative min-w-0 overflow-hidden"
                    style={{
                      background: cardBg,
                      color: 'var(--t-note-ink)',
                      animationDelay: `${delay}ms`,
                    }}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-1.5 mb-2 sm:mb-1.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0 pt-0.5 sm:pt-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider opacity-65">
                          {typeInfo.label}
                        </span>
                        {published && (
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider"
                            style={{ background: 'rgba(46, 36, 32, 0.14)' }}
                            title="Published to public highlights"
                          >
                            <BsGlobe className="w-2.5 h-2.5" aria-hidden="true" />
                            Public
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-end gap-0.5 sm:gap-0 w-full sm:w-auto min-w-0 sm:shrink-0 sm:-mr-2 sm:-mt-2">
                        <button
                          type="button"
                          aria-label="Edit entry"
                          onClick={() => openEditModal(entry)}
                          className="w-11 h-11 min-w-0 shrink sm:shrink-0 sm:min-w-[44px] sm:min-h-[44px] rounded-full inline-flex items-center justify-center opacity-75 hover:opacity-100"
                          title="Edit note"
                        >
                          <BsPencilSquare className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {(entry.type === 'book_quote' || entry.type === 'game_moment' || entry.type === 'reflection') && (
                          <button
                            type="button"
                            aria-label="Share highlight"
                            onClick={() => handleOpenShareHighlight(entry, linkedItem)}
                            className="w-11 h-11 min-w-0 shrink sm:shrink-0 sm:min-w-[44px] sm:min-h-[44px] rounded-full inline-flex items-center justify-center opacity-75 hover:opacity-100"
                            title="Share highlight"
                          >
                            <BsShare className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="Delete entry"
                          onClick={() => handleDelete(entry.id)}
                          className="w-11 h-11 min-w-0 shrink sm:shrink-0 sm:min-w-[44px] sm:min-h-[44px] rounded-full inline-flex items-center justify-center opacity-75 hover:opacity-100"
                          title="Delete note"
                        >
                          <BsTrash3 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {entry.title && (
                      <h3 className="diary-font-head font-semibold text-base leading-snug mb-1.5 break-words">
                        {entry.title}
                      </h3>
                    )}

                    <p
                      className={`text-[13px] leading-relaxed whitespace-pre-line break-words ${entry.type === 'book_quote' ? 'italic' : ''}`}
                      style={{ maxWidth: '65ch' }}
                    >
                      {entry.type === 'book_quote' ? `“${entry.body}”` : entry.body}
                    </p>

                    {Array.isArray(entry.tags) && entry.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2.5">
                        {entry.tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                            style={{ background: 'rgba(46, 36, 32, 0.1)' }}
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}

                    <div
                      className="mt-3 pt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] opacity-75 min-w-0"
                      style={{ borderTop: '1px solid rgba(46, 36, 32, 0.12)' }}
                    >
                      <span className="shrink-0">{entry.date || entry.createdAt?.split('T')[0]}</span>
                      {linkedItem && (
                        <Link
                          to={
                            linkedItem.mediaType === 'book'
                              ? `/app/books/${encodeURIComponent(linkedItem.id)}`
                              : `/app/games/${encodeURIComponent(linkedItem.id)}`
                          }
                          className="inline-flex items-center gap-1 font-bold min-w-0 max-w-full sm:max-w-[125px] underline-offset-2 hover:underline"
                        >
                          {linkedItem.mediaType === 'book' ? (
                            <BsBook className="w-2.5 h-2.5 shrink-0" />
                          ) : (
                            <BsController className="w-2.5 h-2.5 shrink-0" />
                          )}
                          <span className="truncate">{linkedItem.title}</span>
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Unified Writing-First Portalled New / Edit Note Sheet */}
      <DiarySheetModal
        isOpen={isWriteModalOpen}
        onClose={() => {
          if (!saving) draftGuard.requestClose();
        }}
        title={editingEntryId ? 'Edit note' : 'New note'}
        initialFocusRef={noteBodyRef}
        maxWidth={560}
        footer={
          <div className="w-full flex items-center justify-between gap-3">
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-medium min-w-0 truncate"
              style={{ color: 'var(--t-paper-muted)' }}
            >
              <BsLock className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
              <span className="truncate">Private to your diary</span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={draftGuard.requestClose}
                className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold"
                style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
              >
                Cancel
              </button>
              <button
                form="diary-new-note-form"
                type="submit"
                disabled={saving || !entryBody.trim()}
                className="diary-press min-h-[44px] px-5 rounded-full text-xs font-bold disabled:opacity-45"
                style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
              >
                {saving ? 'Saving...' : editingEntryId ? 'Save changes' : 'Save note'}
              </button>
            </div>
          </div>
        }
      >
        <form id="diary-new-note-form" onSubmit={handleSaveEntry} className="space-y-3.5">
          {formError && (
            <p
              role="alert"
              className="p-3 rounded-xl text-xs font-semibold"
              style={{
                background: 'var(--t-danger-bg)',
                color: 'var(--t-danger-paper)',
                border: '1px solid var(--t-danger-border)',
              }}
            >
              {formError}
            </p>
          )}

          {/* Tier 1: Single-row Note Type Selector (no orphan wrapping) */}
          <div
            role="radiogroup"
            aria-label="Note type"
            className="flex items-center gap-1.5 overflow-x-auto flex-nowrap pb-0.5"
            style={{ scrollbarWidth: 'none' }}
          >
            {ENTRY_TYPES.map((t) => {
              const Icon = t.icon;
              const isSelected = entryType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => setEntryType(t.id)}
                  className="diary-press shrink-0 min-h-[36px] px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                  style={{
                    background: isSelected ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.12)',
                    color: isSelected ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                  }}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Tier 2: Primary Stationery Writing Canvas (Title + Note first) */}
          <div className="diary-note-canvas overflow-hidden">
            <input
              type="text"
              value={entryTitle}
              onChange={(e) => setEntryTitle(e.target.value)}
              aria-label="Note title"
              placeholder={
                entryType === 'book_quote'
                  ? 'Quote heading or chapter...'
                  : entryType === 'game_moment'
                    ? 'Quest, scene, or moment...'
                    : entryType === 'review'
                      ? 'Review headline...'
                      : 'Give it a title...'
              }
              className="diary-font-head w-full bg-transparent px-4 pt-3.5 pb-2.5 text-lg font-semibold outline-none"
              style={{
                color: 'var(--t-paper-ink)',
                borderBottom: '1px solid var(--t-line-color)',
              }}
            />
            <textarea
              ref={noteBodyRef}
              required
              rows={5}
              value={entryBody}
              onChange={(e) => setEntryBody(e.target.value)}
              aria-label={entryType === 'book_quote' ? 'Quote passage' : 'Your note'}
              placeholder={
                entryType === 'book_quote'
                  ? 'Write the passage you want to keep...'
                  : entryType === 'game_moment'
                    ? 'Capture what stood out during this session...'
                    : entryType === 'review'
                      ? 'Share your verdict and favorite takeaways...'
                      : 'Write your thoughts...'
              }
              className={`w-full bg-transparent px-4 pt-3 pb-2 text-[15px] leading-relaxed outline-none resize-y min-h-[138px] ${
                entryType === 'book_quote' ? 'italic' : ''
              }`}
              style={{ color: 'var(--t-paper-ink)' }}
            />
            <div className="px-4 pb-2.5 flex items-center justify-between text-[11px] diary-tabular" style={{ color: 'var(--t-paper-muted)' }}>
              <span>{entryType === 'book_quote' ? 'Rendered as a styled quote card' : ''}</span>
              <span>{draftWordCount > 0 ? `${draftWordCount} ${draftWordCount === 1 ? 'word' : 'words'}` : ''}</span>
            </div>
          </div>

          {/* Tier 3: Progressive Disclosure Metadata Dock (Date, Book/Game Link, Tags) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOpenMetaPanel((prev) => (prev === 'date' ? null : 'date'))}
                aria-expanded={openMetaPanel === 'date'}
                className="diary-press min-h-[36px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
                style={{
                  background:
                    openMetaPanel === 'date' || entryDate !== getCurrentLocalDateKey()
                      ? 'rgba(127, 110, 95, 0.18)'
                      : 'rgba(127, 110, 95, 0.11)',
                  color:
                    openMetaPanel === 'date' || entryDate !== getCurrentLocalDateKey()
                      ? 'var(--t-paper-accent)'
                      : 'var(--t-paper-ink)',
                  border:
                    openMetaPanel === 'date'
                      ? '1px solid var(--t-paper-accent)'
                      : '1px solid transparent',
                }}
              >
                <BsCalendar3 className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{formatShortNoteDate(entryDate)}</span>
              </button>

              <button
                type="button"
                onClick={() => setOpenMetaPanel((prev) => (prev === 'link' ? null : 'link'))}
                aria-expanded={openMetaPanel === 'link'}
                className="diary-press min-h-[36px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 max-w-[230px]"
                style={{
                  background:
                    openMetaPanel === 'link' || draftLinkedItem
                      ? 'rgba(127, 110, 95, 0.18)'
                      : 'rgba(127, 110, 95, 0.11)',
                  color:
                    openMetaPanel === 'link' || draftLinkedItem
                      ? 'var(--t-paper-accent)'
                      : 'var(--t-paper-ink)',
                  border:
                    openMetaPanel === 'link'
                      ? '1px solid var(--t-paper-accent)'
                      : '1px solid transparent',
                }}
              >
                <BsLink45Deg className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {draftLinkedItem ? draftLinkedItem.title : 'Link book or game'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setOpenMetaPanel((prev) => (prev === 'tags' ? null : 'tags'))}
                aria-expanded={openMetaPanel === 'tags'}
                className="diary-press min-h-[36px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5"
                style={{
                  background:
                    openMetaPanel === 'tags' || parsedDraftTags.length > 0
                      ? 'rgba(127, 110, 95, 0.18)'
                      : 'rgba(127, 110, 95, 0.11)',
                  color:
                    openMetaPanel === 'tags' || parsedDraftTags.length > 0
                      ? 'var(--t-paper-accent)'
                      : 'var(--t-paper-ink)',
                  border:
                    openMetaPanel === 'tags'
                      ? '1px solid var(--t-paper-accent)'
                      : '1px solid transparent',
                }}
              >
                <BsTag className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{parsedDraftTags.length > 0 ? `Tags (${parsedDraftTags.length})` : 'Add tags'}</span>
              </button>
            </div>

            {openMetaPanel === 'date' && (
              <div
                className="p-3 rounded-2xl flex items-center justify-between gap-2.5"
                style={{ background: 'rgba(127, 110, 95, 0.08)', border: '1px solid var(--t-line-color)' }}
              >
                <input
                  type="date"
                  aria-label="Note date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="diary-paper-input px-3 py-2 flex-1"
                />
                {entryDate !== getCurrentLocalDateKey() && (
                  <button
                    type="button"
                    onClick={() => setEntryDate(getCurrentLocalDateKey())}
                    className="diary-press shrink-0 min-h-[38px] px-3 rounded-xl text-xs font-bold"
                    style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
                  >
                    Today
                  </button>
                )}
              </div>
            )}

            {openMetaPanel === 'link' && (
              <div
                className="p-3 rounded-2xl space-y-2"
                style={{ background: 'rgba(127, 110, 95, 0.08)', border: '1px solid var(--t-line-color)' }}
              >
                <DiarySelect
                  label="Link to book or game"
                  value={linkedMediaKey}
                  onChange={(val) => {
                    setLinkedMediaKey(val);
                    setOpenMetaPanel(null);
                  }}
                  options={[
                    { value: '', label: 'None (General Note)' },
                    ...books.map((b) => ({
                      value: mediaKey('book', b.id),
                      label: `📖 ${b.title}${b.author ? ` · ${b.author}` : ''}`,
                    })),
                    ...games.map((g) => ({
                      value: mediaKey('game', g.id),
                      label: `🎮 ${g.title}${g.platform ? ` (${g.platform})` : ''}`,
                    })),
                  ]}
                />
              </div>
            )}

            {openMetaPanel === 'tags' && (
              <div
                className="p-3 rounded-2xl space-y-2"
                style={{ background: 'rgba(127, 110, 95, 0.08)', border: '1px solid var(--t-line-color)' }}
              >
                <input
                  type="text"
                  aria-label="Tags (comma-separated)"
                  value={entryTags}
                  onChange={(e) => setEntryTags(e.target.value)}
                  placeholder="character, worldbuilding, favorite"
                  className="diary-paper-input px-3 py-2"
                />
                {parsedDraftTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {parsedDraftTags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
                        style={{ background: 'rgba(127, 110, 95, 0.16)', color: 'var(--t-paper-accent)' }}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {openMetaPanel !== 'tags' && parsedDraftTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {parsedDraftTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setOpenMetaPanel('tags')}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
                    style={{ background: 'rgba(127, 110, 95, 0.12)', color: 'var(--t-paper-muted)' }}
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}
          </div>
        </form>
      </DiarySheetModal>

      {draftGuard.confirmDiscard && (
        <ConfirmDiscardDialog onStay={draftGuard.keepEditing} onDiscard={draftGuard.discard} />
      )}

      <DiaryConfirmSheet
        isOpen={Boolean(pendingDeleteId)}
        title="Delete this note?"
        message="This private note will be permanently removed from your diary."
        confirmLabel="Delete note"
        destructive
        onConfirm={confirmDeleteEntry}
        onCancel={() => setPendingDeleteId(null)}
      />

      <Suspense fallback={null}>
        {selectedHighlight && (
          <ShareableHighlightModal
            isOpen={Boolean(selectedHighlight)}
            onClose={() => setSelectedHighlight(null)}
            highlight={selectedHighlight}
            isPublished={isEntryPublished(selectedHighlight.id)}
            onTogglePublish={handlePublishHighlight}
          />
        )}
      </Suspense>
    </DiaryShell>
  );
}

JournalPage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};
