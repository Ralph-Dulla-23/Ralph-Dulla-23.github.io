import React, { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import DiarySelect from '../ui/DiarySelect';
import { useAuth } from '../../context/AuthContext';
import { getDiaryRepository, updateBookProgress } from '../../lib/db';
import { generateId } from '../../domain/id';
import { getCurrentLocalDateKey } from '../../domain/dates';
import { getBookCoverUrl, getBookStableId } from '../library/bookSpinePalette';
import { recordClientError } from '../../lib/errorTelemetry';

const PRESET_MINUTES = [15, 30, 45, 60];

export function LogPastSessionSheet({
  isOpen,
  onClose,
  books = [],
  games = [],
  defaultDate,
  defaultMediaType = 'book',
  defaultItemId = '',
  onSaved,
}) {
  const { user } = useAuth();
  const [mediaType, setMediaType] = useState(defaultMediaType);
  const [selectedId, setSelectedId] = useState(defaultItemId);
  const [date, setDate] = useState(defaultDate || getCurrentLocalDateKey());
  const [minutes, setMinutes] = useState(30);
  const [startPage, setStartPage] = useState('');
  const [endPage, setEndPage] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [prevOpenKey, setPrevOpenKey] = useState('');

  const openKey = `${isOpen}:${defaultDate || ''}:${defaultMediaType}:${defaultItemId}`;
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    if (isOpen) {
      setMediaType(defaultMediaType);
      const list = defaultMediaType === 'game' ? games : books;
      const initial =
        defaultItemId ||
        (defaultMediaType === 'book'
          ? getBookStableId(books.find((b) => b.status === 'reading') || books[0] || {})
          : String((games.find((g) => g.status === 'playing') || games[0])?.id || ''));
      setSelectedId(initial && list.length ? initial : '');
      setDate(defaultDate || getCurrentLocalDateKey());
      setMinutes(30);
      if (defaultMediaType === 'book') {
        const chosen = books.find((b) => getBookStableId(b) === initial);
        const cur = Number(chosen?.currentPage) || 0;
        setStartPage(String(cur));
        setEndPage(String(cur));
      } else {
        setStartPage('');
        setEndPage('');
      }
      setNotes('');
      setErrorMsg('');
    }
  }

  const options = useMemo(() => {
    if (mediaType === 'game') {
      return games.map((g) => ({
        value: String(g.id || g.rawgId || g.title),
        label: g.title,
      }));
    }
    return books.map((b) => ({
      value: getBookStableId(b),
      label: `${b.title}${b.author ? ` — ${b.author}` : ''}`,
    }));
  }, [mediaType, books, games]);

  const activeItem = useMemo(() => {
    if (!selectedId) return null;
    if (mediaType === 'game') {
      return games.find((g) => String(g.id || g.rawgId || g.title) === String(selectedId)) || null;
    }
    return books.find((b) => getBookStableId(b) === String(selectedId)) || null;
  }, [mediaType, selectedId, books, games]);

  const handleMediaTypeChange = (nextType) => {
    setMediaType(nextType);
    const nextList = nextType === 'game' ? games : books;
    const first = nextType === 'book'
      ? books.find((b) => b.status === 'reading') || books[0]
      : games.find((g) => g.status === 'playing') || games[0];
    const nextId = first ? (nextType === 'book' ? getBookStableId(first) : String(first.id || first.rawgId || first.title)) : '';
    setSelectedId(nextList.length ? nextId : '');
    if (nextType === 'book' && first) {
      const cur = Number(first.currentPage) || 0;
      setStartPage(String(cur));
      setEndPage(String(cur));
    }
  };

  const handleItemChange = (nextId) => {
    setSelectedId(nextId);
    if (mediaType === 'book') {
      const b = books.find((item) => getBookStableId(item) === String(nextId));
      const cur = Number(b?.currentPage) || 0;
      setStartPage(String(cur));
      setEndPage(String(cur));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || !user?.uid) return;
    if (!activeItem) {
      setErrorMsg(`Choose a ${mediaType} first.`);
      return;
    }
    const mins = Math.max(1, Math.round(Number(minutes) || 0));
    if (!Number.isFinite(mins) || mins <= 0) {
      setErrorMsg('Enter at least 1 minute.');
      return;
    }

    const sessionId = generateId('sess');
    const cleanDate = date || getCurrentLocalDateKey();
    const sessionData = {
      schemaVersion: 2,
      id: sessionId,
      libraryItemId: String(selectedId),
      mediaType,
      itemTitle: activeItem.title || (mediaType === 'book' ? 'Reading session' : 'Gaming session'),
      itemCover: mediaType === 'book' ? getBookCoverUrl(activeItem, 'M') : activeItem.cover || '',
      source: 'manual',
      startedAt: `${cleanDate}T12:00:00.000Z`,
      date: cleanDate,
      activeSeconds: mins * 60,
      notes: notes.trim() || null,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila',
      createdAt: new Date().toISOString(),
    };

    if (mediaType === 'book') {
      const sp = Number(startPage) || 0;
      const ep = Number(endPage) || sp;
      if (!Number.isInteger(sp) || !Number.isInteger(ep) || sp < 0 || ep < sp) {
        setErrorMsg('Ending page must be greater than or equal to starting page.');
        return;
      }
      if (Number(activeItem.pages) > 0 && ep > Number(activeItem.pages)) {
        setErrorMsg(`Ending page cannot exceed ${activeItem.pages}.`);
        return;
      }
      sessionData.startPage = sp;
      sessionData.endPage = ep;
      sessionData.pagesRead = Math.max(0, ep - sp);
    }

    setSaving(true);
    setErrorMsg('');
    try {
      const repo = getDiaryRepository(user.uid);
      await repo.createSession(sessionData);
      let progressWarning = '';
      if (mediaType === 'book' && sessionData.endPage > (Number(activeItem.currentPage) || 0)) {
        try {
          await updateBookProgress(user.uid, selectedId, sessionData.endPage);
        } catch (progressErr) {
          recordClientError('LogPastSessionSheet.updateBookProgress', progressErr);
          progressWarning = 'Session saved, but book page progress could not be updated.';
        }
      }
      onSaved?.(sessionData, progressWarning);
      onClose();
    } catch (err) {
      recordClientError('LogPastSessionSheet.createSession', err);
      setErrorMsg(err?.message || 'Could not save session. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DiarySheetModal
      isOpen={isOpen}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Log a past session"
      subtitle="Backfill reading or gaming time for any calendar date."
      maxWidth={460}
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold"
            style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
          >
            Cancel
          </button>
          <button
            form="diary-past-session-form"
            type="submit"
            disabled={saving || !activeItem}
            className="diary-press min-h-[44px] px-5 rounded-full text-xs font-bold disabled:opacity-50"
            style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
          >
            {saving ? 'Saving...' : 'Save session'}
          </button>
        </>
      }
    >
      <form id="diary-past-session-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          {[
            { id: 'book', label: 'Reading' },
            { id: 'game', label: 'Gaming' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleMediaTypeChange(opt.id)}
              className="diary-press min-h-[44px] rounded-full text-xs font-bold"
              style={{
                background: mediaType === opt.id ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.14)',
                color: mediaType === opt.id ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div>
          <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
            {mediaType === 'book' ? 'Book' : 'Game'}
          </label>
          {options.length > 0 ? (
            <DiarySelect
              label={mediaType === 'book' ? 'Choose book' : 'Choose game'}
              value={selectedId}
              onChange={handleItemChange}
              options={options}
            />
          ) : (
            <p className="text-xs py-2" style={{ color: 'var(--t-paper-muted)' }}>
              Add a {mediaType} to your library first.
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="past-session-date" className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
              Date
            </label>
            <input
              id="past-session-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="diary-paper-input px-3 py-2.5"
              required
            />
          </div>
          <div>
            <label htmlFor="past-session-mins" className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
              Minutes
            </label>
            <input
              id="past-session-mins"
              type="number"
              min="1"
              max="1440"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className="diary-paper-input px-3 py-2.5"
              required
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESET_MINUTES.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setMinutes(preset)}
              className="diary-press min-h-[40px] px-3.5 rounded-full text-xs font-bold"
              style={{
                background: Number(minutes) === preset ? 'var(--t-paper-ink)' : 'rgba(127, 110, 95, 0.14)',
                color: Number(minutes) === preset ? 'var(--t-paper)' : 'var(--t-paper-ink)',
              }}
            >
              {preset}m
            </button>
          ))}
        </div>

        {mediaType === 'book' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="past-start-page" className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                Start page
              </label>
              <input
                id="past-start-page"
                type="number"
                min="0"
                max={activeItem?.pages || undefined}
                value={startPage}
                onChange={(e) => setStartPage(e.target.value)}
                className="diary-paper-input px-3 py-2.5"
              />
            </div>
            <div>
              <label htmlFor="past-end-page" className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                End page {activeItem?.pages ? `(of ${activeItem.pages})` : ''}
              </label>
              <input
                id="past-end-page"
                type="number"
                min={startPage || 0}
                max={activeItem?.pages || undefined}
                value={endPage}
                onChange={(e) => setEndPage(e.target.value)}
                className="diary-paper-input px-3 py-2.5"
              />
            </div>
          </div>
        )}

        <div>
          <label htmlFor="past-session-note" className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
            Note (optional)
          </label>
          <textarea
            id="past-session-note"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Chapter thoughts or highlights..."
            className="diary-paper-input px-3 py-2.5 rounded-2xl"
          />
        </div>

        {errorMsg && (
          <p
            role="alert"
            className="p-3 rounded-xl text-xs font-semibold"
            style={{
              background: 'var(--t-danger-bg)',
              color: 'var(--t-danger-paper)',
              border: '1px solid var(--t-danger-border)',
            }}
          >
            {errorMsg}
          </p>
        )}
      </form>
    </DiarySheetModal>
  );
}

LogPastSessionSheet.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  books: PropTypes.array,
  games: PropTypes.array,
  defaultDate: PropTypes.string,
  defaultMediaType: PropTypes.oneOf(['book', 'game']),
  defaultItemId: PropTypes.string,
  onSaved: PropTypes.func,
};

export default LogPastSessionSheet;
