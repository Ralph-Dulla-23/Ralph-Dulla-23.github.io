import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { useNavigate } from 'react-router-dom';
import {
  BsBook,
  BsController,
  BsClockHistory,
  BsJournalPlus,
  BsChevronRight,
  BsPlayFill,
  BsCalendarPlus,
  BsArrowLeft,
} from 'react-icons/bs';
import { QUICK_ACTIONS } from './navigationConfig';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import { LogPastSessionSheet } from './LogPastSessionSheet';
import { useAuth } from '../../context/AuthContext';
import { useTimer } from '../../context/TimerContext';
import { watchPublicBooks, watchPublicGames } from '../../lib/db';
import { getBookCoverUrl, getBookStableId } from '../library/bookSpinePalette';

const icons = { BsBook, BsController, BsClockHistory, BsJournalPlus };

export function QuickActionModal({ isOpen, onClose }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { startTimer } = useTimer();

  const [books, setBooks] = useState([]);
  const [games, setGames] = useState([]);
  const [pickerMode, setPickerMode] = useState(null); // null | 'book' | 'game'
  const [pastSessionType, setPastSessionType] = useState(null); // null | 'book' | 'game'
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const nonceRef = useRef(0);

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (!isOpen && pickerMode !== null) {
      setPickerMode(null);
    }
  }

  useEffect(() => {
    if (!isOpen || !user?.uid) return undefined;
    const unsubBooks = watchPublicBooks(user.uid, setBooks);
    const unsubGames = watchPublicGames(user.uid, setGames);
    return () => {
      unsubBooks();
      unsubGames();
    };
  }, [isOpen, user?.uid]);

  const handleActionClick = (action) => {
    if (action.id === 'log_reading') {
      if (books.length > 0) {
        setPickerMode('book');
        return;
      }
      onClose();
      navigate(action.target);
      return;
    }
    if (action.id === 'log_playtime') {
      if (games.length > 0) {
        setPickerMode('game');
        return;
      }
      onClose();
      navigate(action.target);
      return;
    }
    onClose();
    if (action.target) {
      // Include a unique nonce so triggering the same quick action while already on that page re-fires cleanly.
      nonceRef.current += 1;
      const sep = action.target.includes('?') ? '&' : '?';
      navigate(`${action.target}${sep}t=${nonceRef.current}`);
    }
  };

  const activeItems = pickerMode === 'game'
    ? games
        .slice()
        .sort((a, b) => (a.status === 'playing' ? -1 : b.status === 'playing' ? 1 : 0))
    : books
        .slice()
        .sort((a, b) => (a.status === 'reading' ? -1 : b.status === 'reading' ? 1 : 0));

  return (
    <>
      <DiarySheetModal
        isOpen={isOpen}
        onClose={onClose}
        title={
          pickerMode === 'book'
            ? 'Log reading session'
            : pickerMode === 'game'
              ? 'Log gaming session'
              : 'What would you like to log?'
        }
        subtitle={
          pickerMode
            ? 'Start a live focus timer or backfill a past session.'
            : 'Capture a new chapter, session, or private note.'
        }
        maxWidth={440}
        zIndex={320}
      >
        {pickerMode ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPickerMode(null)}
                className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                style={{
                  background: 'var(--t-sheet-item-bg)',
                  color: 'var(--t-sheet-ink)',
                  border: '1px solid var(--t-sheet-border)',
                }}
              >
                <BsArrowLeft aria-hidden="true" /> Back
              </button>
              <button
                type="button"
                onClick={() => {
                  const chosenType = pickerMode;
                  onClose();
                  setPastSessionType(chosenType);
                }}
                className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                style={{ background: 'var(--t-sheet-accent)', color: 'var(--t-sheet-on-accent)' }}
              >
                <BsCalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                Log past session
              </button>
            </div>

            <div className="space-y-2 max-h-[52dvh] overflow-y-auto pr-0.5">
              {activeItems.slice(0, 14).map((item) => {
                const isBook = pickerMode === 'book';
                const id = isBook ? getBookStableId(item) : String(item.id || item.rawgId || item.title);
                const statusLabel = item.status || (isBook ? 'on shelf' : 'backlog');
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onClose();
                      if (isBook) {
                        startTimer({
                          mediaType: 'book',
                          itemId: id,
                          itemTitle: item.title,
                          itemAuthor: item.author || '',
                          itemCover: getBookCoverUrl(item, 'M'),
                          fromPage: item.currentPage || 0,
                          totalPages: item.pages || null,
                        });
                      } else {
                        startTimer({
                          mediaType: 'game',
                          itemId: id,
                          itemTitle: item.title,
                          itemCover: item.cover || '',
                          fromHours: item.hoursPlayed || 0,
                        });
                      }
                    }}
                    className="diary-press w-full min-h-[56px] p-3 rounded-2xl flex items-center justify-between gap-3 text-left"
                    style={{
                      background: 'var(--t-sheet-item-bg)',
                      border: '1px solid var(--t-sheet-border)',
                      color: 'var(--t-sheet-ink)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold truncate">{item.title}</p>
                      <p className="text-xs truncate" style={{ color: 'var(--t-sheet-muted)' }}>
                        {isBook ? item.author || statusLabel : item.platform || statusLabel}
                      </p>
                    </div>
                    <span
                      className="shrink-0 px-3 min-h-[34px] rounded-full text-xs font-bold inline-flex items-center gap-1"
                      style={{ background: 'var(--t-sheet-accent)', color: 'var(--t-sheet-on-accent)' }}
                    >
                      <BsPlayFill aria-hidden="true" /> Start
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid gap-2.5">
            {QUICK_ACTIONS.map((action) => {
              const Icon = icons[action.iconName] || BsJournalPlus;
              return (
                <button
                  type="button"
                  key={action.id}
                  onClick={() => handleActionClick(action)}
                  className="diary-press min-h-[64px] w-full flex items-center gap-3.5 rounded-2xl p-3 text-left"
                  style={{
                    background: 'var(--t-sheet-item-bg)',
                    border: '1px solid var(--t-sheet-border)',
                    color: 'var(--t-sheet-ink)',
                  }}
                >
                  <span
                    className="w-11 h-11 shrink-0 rounded-[14px] grid place-items-center"
                    style={{
                      background: 'var(--t-sheet-accent)',
                      color: 'var(--t-sheet-on-accent)',
                    }}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{action.title}</span>
                    <span className="block text-xs mt-0.5" style={{ color: 'var(--t-sheet-muted)' }}>
                      {action.description}
                    </span>
                  </span>
                  <BsChevronRight className="shrink-0 opacity-60" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        )}
      </DiarySheetModal>

      <LogPastSessionSheet
        isOpen={Boolean(pastSessionType)}
        onClose={() => setPastSessionType(null)}
        books={books}
        games={games}
        defaultMediaType={pastSessionType || 'book'}
      />
    </>
  );
}

QuickActionModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
};
