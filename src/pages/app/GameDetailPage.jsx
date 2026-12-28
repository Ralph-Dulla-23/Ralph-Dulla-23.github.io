import DiarySelect from '../../components/ui/DiarySelect';
import { DiarySheetModal, DiaryConfirmSheet } from '../../components/ui/DiarySheetModal';
import { DiaryGameCover } from '../../components/ui/DiaryGameCover';
import React, { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import PropTypes from 'prop-types';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { DiaryShell, useDiaryToast } from '../../components/diary/DiaryShell';
import { useAuth } from '../../context/AuthContext';
import { useTimer } from '../../context/TimerContext';
import { getCurrentLocalDateKey } from '../../domain/dates';
import { recordClientError } from '../../lib/errorTelemetry';
import {
  watchPublicGames,
  watchJournalEntries,
  saveGame,
  deleteGame,
  deleteSession,
  getGamePrivateNotes,
  publishLibraryItem,
  unpublishLibraryItem,
  watchPublicShelf,
  getCachedPrivateGames,
  getCachedJournalEntries,
  getCachedPublicShelf,
} from '../../lib/db';
import { useDiarySessions } from '../../hooks/useDiarySessions';
import {
  BsArrowLeft,
  BsStarFill,
  BsHeartFill,
  BsClock,
  BsController,
  BsTrash3,
  BsPencilSquare,
  BsJournalText,
  BsInfoCircle,
  BsGlobe,
  BsPlusLg,
  BsCalendarPlus,
} from 'react-icons/bs';

const LogPastSessionSheet = lazy(() => import('../../components/diary/LogPastSessionSheet'));

export default function GameDetailPage({ darkMode, setDarkMode }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { startTimer, activeTimer } = useTimer();
  const notify = useDiaryToast();

  const initialCachedGame = (() => {
    if (!user?.uid || !id) return null;
    const list = getCachedPrivateGames(user.uid);
    if (!list) return null;
    const found = list.find((g) => String(g.id || g.rawgId || g.title) === id || String(g.id) === id);
    return found ? { ...found, id: String(found.id || found.rawgId || found.title) } : null;
  })();

  const [game, setGame] = useState(() => initialCachedGame);
  const [loading, setLoading] = useState(() => !initialCachedGame);
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'sessions' | 'notes' | 'playthroughs'

  const [privateNotes, setPrivateNotes] = useState('');
  const [journalEntries, setJournalEntries] = useState(
    () => (user?.uid ? getCachedJournalEntries(user.uid) : null) || [],
  );
  const [loadingNotes, setLoadingNotes] = useState(true);

  const { sessions: gameSessions, loading: loadingGameSessions } = useDiarySessions({
    libraryItemId: id,
    mediaType: 'game',
  });

  // Update baseline playtime modal & Log Past Session sheet
  const [isPlaytimeModalOpen, setIsPlaytimeModalOpen] = useState(false);
  const [isPastSessionOpen, setIsPastSessionOpen] = useState(false);
  const [newHours, setNewHours] = useState('');
  const [newStatus, setNewStatus] = useState('finished');
  const [savingPlaytime, setSavingPlaytime] = useState(false);
  const [playtimeError, setPlaytimeError] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [pendingDeleteSession, setPendingDeleteSession] = useState(null);

  const gameId = game?.id;
  const linkedJournalNotes = useMemo(() => {
    if (!gameId) return [];
    const targetIds = new Set([String(gameId), String(id || '')]);
    return (journalEntries || []).filter(
      (entry) =>
        entry.linkedMediaId &&
        targetIds.has(String(entry.linkedMediaId)) &&
        (!entry.linkedMediaType || entry.linkedMediaType === 'game'),
    );
  }, [journalEntries, gameId, id]);

  const timedSessionHours = useMemo(() => {
    const totalSeconds = (gameSessions || []).reduce(
      (sum, s) => sum + (Number(s.activeSeconds) || (Number(s.minutes) || 0) * 60),
      0,
    );
    return totalSeconds / 3600;
  }, [gameSessions]);

  useEffect(() => {
    if (!user || !id) return undefined;
    const unsubscribe = watchPublicGames(user.uid, (data) => {
      const found = data.find((g) => {
        const gameId = String(g.id || g.rawgId || g.title);
        return gameId === id || String(g.id) === id;
      });
      if (found) {
        const safeId = String(found.id || found.rawgId || found.title);
        setGame({ ...found, id: safeId });
      } else {
        setGame(null);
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
    if (!user || !game?.id) return undefined;
    let active = true;
    (async () => {
      try {
        const notes = await getGamePrivateNotes(user.uid, game.id);
        if (active) setPrivateNotes(notes || '');
      } catch (err) {
        recordClientError('GameDetailPage.getGamePrivateNotes', err, { gameId: game.id });
      } finally {
        if (active) setLoadingNotes(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [user, game?.id]);

  const initialShelf = user?.uid ? getCachedPublicShelf(user.uid) : null;
  const [isPublished, setIsPublished] = useState(() =>
    Boolean(initialShelf && initialCachedGame?.id && initialShelf.some((item) => String(item.id) === String(initialCachedGame.id))),
  );
  const [checkedGameId, setCheckedGameId] = useState(() =>
    initialShelf && initialCachedGame?.id ? initialCachedGame.id : null,
  );
  const publicationChecked = checkedGameId === game?.id;

  useEffect(() => {
    if (!user || !game?.id) return undefined;
    const unsub = watchPublicShelf(user.uid, (shelf) => {
      setIsPublished(shelf.some((item) => String(item.id) === String(game.id)));
      setCheckedGameId(game.id);
    });
    return () => unsub();
  }, [user, game?.id]);

  const handleToggleFavorite = async () => {
    if (!user || !game) return;
    try {
      const updated = { ...game, favorite: !game.favorite };
      await saveGame(user.uid, updated, privateNotes);
      setGame(updated);
      notify(updated.favorite ? 'Added to favorites.' : 'Removed from favorites.');
    } catch (err) {
      recordClientError('GameDetailPage.toggleFavorite', err, { gameId: game.id });
      notify(`Failed to update favorite: ${err.message}`);
    }
  };

  const openPlaytimeModal = () => {
    if (!game) return;
    setNewHours(String(game.hoursPlayed || '0'));
    setNewStatus(game.status || (game.finishedOn ? 'finished' : 'playing'));
    setPlaytimeError('');
    setIsPlaytimeModalOpen(true);
  };

  const handleTogglePublish = async () => {
    if (!user || !game) return;
    try {
      if (isPublished) {
        await unpublishLibraryItem(user.uid, game.id);
        setIsPublished(false);
        notify('Removed from public shelf.');
      } else {
        await publishLibraryItem(user.uid, { ...game, mediaType: 'game' });
        setIsPublished(true);
        notify('Published to public shelf.');
      }
    } catch (err) {
      notify(`Failed to update publication: ${err.message}`);
    }
  };

  const confirmDelete = async () => {
    setConfirmDeleteOpen(false);
    try {
      await deleteGame(user.uid, game.id);
      notify('Game removed from your library.');
      navigate('/app/library/games');
    } catch (err) {
      notify(`Failed to delete game: ${err.message}`);
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!user || !pendingDeleteSession?.id) return;
    const target = pendingDeleteSession;
    setPendingDeleteSession(null);
    try {
      await deleteSession(user.uid, String(target.id), {
        itemId: game?.id || id,
        mediaType: 'game',
      });
      notify('Play session deleted.');
    } catch (err) {
      recordClientError('GameDetailPage.deleteSession', err, { sessionId: target.id, gameId: game?.id });
      notify(`Failed to delete session: ${err?.message || 'Try again.'}`);
    }
  };

  const handleSavePlaytime = async (e) => {
    e.preventDefault();
    if (!user || !game) return;
    setSavingPlaytime(true);
    setPlaytimeError('');

    try {
      const hours = Math.max(0, parseFloat(newHours) || 0);
      const isFinished = newStatus === 'finished';

      const updated = {
        ...game,
        hoursPlayed: hours,
        status: newStatus,
        finishedOn: isFinished ? game.finishedOn || getCurrentLocalDateKey() : '',
      };

      await saveGame(user.uid, updated, privateNotes);

      // Cumulative corrections are baseline edits, not dated play sessions.
      // Creating a synthetic session here double-counts time in Insights.

      setIsPlaytimeModalOpen(false);
      notify('Playtime updated.');
    } catch (err) {
      setPlaytimeError(err?.message || 'Failed to update playtime.');
    } finally {
      setSavingPlaytime(false);
    }
  };

  if (loading) {
    return (
      <DiaryShell title="Game Detail" darkMode={darkMode} setDarkMode={setDarkMode}>
        <div className="py-24 text-center">
          <div
            className="w-8 h-8 border-2 rounded-full animate-spin mx-auto"
            style={{ borderColor: 'var(--t-line-color)', borderTopColor: 'var(--t-accent)' }}
          />
          <p className="text-xs mt-3" style={{ color: 'var(--t-muted)' }}>
            Loading game details...
          </p>
        </div>
      </DiaryShell>
    );
  }

  if (!game) {
    return (
      <DiaryShell title="Game Not Found" darkMode={darkMode} setDarkMode={setDarkMode}>
        <div className="diary-surface py-16 px-6 text-center max-w-md mx-auto">
          <BsController className="w-12 h-12 mx-auto mb-4 opacity-50" style={{ color: 'var(--t-accent)' }} />
          <h2 className="diary-font-head text-lg font-bold">Game Not Found</h2>
          <p className="text-xs mt-1 mb-6" style={{ color: 'var(--t-muted)' }}>
            The requested game does not exist or has been removed.
          </p>
          <Link
            to="/app/library/games"
            className="diary-press inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full text-xs font-bold"
            style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
          >
            <BsArrowLeft className="w-3.5 h-3.5" /> Back to Games
          </Link>
        </div>
      </DiaryShell>
    );
  }

  const gameStatus = game.status || (game.finishedOn ? 'finished' : 'playing');
  const baselineHours = Number(game.hoursPlayed) || 0;
  const displayTotalHours = Number((baselineHours + timedSessionHours).toFixed(1));
  const isCurrentTimer = Boolean(
    activeTimer?.mediaType === 'game' &&
      String(activeTimer?.itemId) === String(game.id) &&
      ['running', 'paused'].includes(activeTimer?.state),
  );

  return (
    <DiaryShell title={game.title} darkMode={darkMode} setDarkMode={setDarkMode}>
      {/* Action Bar */}
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <Link
          to={`/app/library/games?edit=${encodeURIComponent(game.id)}`}
          className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
          style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
        >
          <BsPencilSquare className="w-3.5 h-3.5" aria-hidden="true" />
          Edit
        </Link>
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
        >
          <BsGlobe className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isPublished ? 'Published' : 'Publish'}</span>
        </button>
        <button
          type="button"
          onClick={handleToggleFavorite}
          aria-label={game.favorite ? 'Remove from favorites' : 'Mark as favorite'}
          aria-pressed={Boolean(game.favorite)}
          className="diary-heart diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center cursor-pointer"
          style={{
            background: 'var(--t-surface)',
            color: game.favorite ? 'var(--t-favorite)' : 'var(--t-muted)',
            border: 'var(--t-line)',
          }}
          title={game.favorite ? 'Remove from favorites' : 'Mark as favorite'}
        >
          <BsHeartFill className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setConfirmDeleteOpen(true)}
          aria-label="Delete game"
          className="diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center cursor-pointer"
          style={{
            background: 'var(--t-danger-bg)',
            color: 'var(--t-danger)',
            border: '1px solid var(--t-danger-border)',
          }}
          title="Delete game"
        >
          <BsTrash3 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {publicationChecked && !isPublished && (
        <p className="mb-4 flex items-start gap-2 text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
          <BsInfoCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>This game is private and won&apos;t appear on your public library until you publish it.</span>
        </p>
      )}

      {/* Game Header Card */}
      <div className="diary-feature-card p-5 sm:p-8 mb-6">
        <div className="flex flex-col sm:flex-row gap-6 sm:gap-8 items-start">
          <div
            className="diary-detail-cover w-full sm:w-56 shrink-0 aspect-[16/9] rounded-2xl overflow-hidden shadow-md"
            style={{ border: '1px solid var(--t-line-color)' }}
          >
            <DiaryGameCover game={game} loading="eager" className="w-full h-full" />
          </div>

          <div className="flex-1 w-full text-center sm:text-left min-w-0">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-2">
              <span
                className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider"
                style={{ background: 'rgba(127, 110, 95, 0.18)', color: 'var(--t-ink)' }}
              >
                {gameStatus}
              </span>
              {Number(game.rating) > 0 && (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold"
                  style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
                >
                  <BsStarFill className="w-2.5 h-2.5" aria-hidden="true" />
                  {game.rating} / 10
                </span>
              )}
            </div>

            <h1 className="diary-font-head text-2xl sm:text-3xl font-semibold leading-snug">{game.title}</h1>
            <p className="text-sm font-medium mt-1" style={{ color: 'var(--t-muted)' }}>
              {game.platform || 'General Platform'}
            </p>

            {/* Playtime Section */}
            <div
              className="mt-5 p-4 rounded-2xl text-left"
              style={{ background: 'rgba(127, 110, 95, 0.12)', border: '1px solid var(--t-line-color)' }}
            >
              <div className="flex items-center justify-between text-xs font-semibold mb-1.5 gap-2">
                <span>Tracked Playtime</span>
                <span className="diary-tabular font-bold" style={{ color: 'var(--t-accent)' }}>
                  {displayTotalHours > 0 ? `${displayTotalHours} hours` : '0 hours'}
                </span>
              </div>
              {timedSessionHours > 0 && baselineHours > 0 && (
                <p className="text-[11px] mb-3" style={{ color: 'var(--t-muted)' }}>
                  {baselineHours}h baseline + {timedSessionHours.toFixed(1)}h timed sessions
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5 mt-3">
                <button
                  type="button"
                  onClick={() => {
                    startTimer({
                      mediaType: 'game',
                      itemId: game.id,
                      itemTitle: game.title,
                      itemCover: game.cover || '',
                      fromHours: game.hoursPlayed || 0,
                    });
                  }}
                  className="diary-press inline-flex items-center gap-2 min-h-[44px] px-5 rounded-full text-xs font-bold cursor-pointer"
                  style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
                >
                  <BsClock className="w-3.5 h-3.5" aria-hidden="true" />
                  {isCurrentTimer ? 'Resume Play Timer' : 'Start Play Timer'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsPastSessionOpen(true)}
                  className="diary-press inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full text-xs font-bold cursor-pointer"
                  style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
                >
                  <BsCalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  Log Past Session
                </button>
                <button
                  type="button"
                  onClick={openPlaytimeModal}
                  className="diary-press inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full text-xs font-bold cursor-pointer"
                  style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
                >
                  Edit Baseline Hours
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
          { id: 'overview', label: 'Overview' },
          { id: 'sessions', label: `Play Sessions (${gameSessions.length})` },
          { id: 'notes', label: `Notes & Review (${linkedJournalNotes.length + (privateNotes ? 1 : 0)})` },
          { id: 'playthroughs', label: 'Playthroughs' },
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

      {activeTab === 'overview' && (
        <div className="diary-surface p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>Started</p>
              <p className="text-xs font-semibold mt-0.5">{game.startedOn || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>Finished</p>
              <p className="text-xs font-semibold mt-0.5">{game.finishedOn || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>Released</p>
              <p className="text-xs font-semibold mt-0.5">{game.released || '—'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>Platform</p>
              <p className="text-xs font-semibold mt-0.5">{game.platform || 'General'}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--t-muted)' }}>Database ID</p>
              <p className="text-xs font-semibold mt-0.5 truncate">{game.rawgId ? `RAWG #${game.rawgId}` : 'Manual'}</p>
            </div>
          </div>

          {Array.isArray(game.platforms) && game.platforms.length > 0 && (
            <div className="pt-4" style={{ borderTop: '1px solid var(--t-line-color)' }}>
              <p className="text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--t-muted)' }}>Platforms</p>
              <div className="flex flex-wrap gap-1.5">
                {game.platforms.map((plat, idx) => (
                  <span
                    key={`${plat}-${idx}`}
                    className="text-[11px] px-2.5 py-1 rounded-full font-semibold"
                    style={{ background: 'var(--t-chip-bg)', color: 'var(--t-ink)' }}
                  >
                    {plat}
                  </span>
                ))}
              </div>
            </div>
          )}

          {Array.isArray(game.customShelves) && game.customShelves.length > 0 && (
            <div className="pt-4" style={{ borderTop: '1px solid var(--t-line-color)' }}>
              <p className="text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--t-muted)' }}>Custom Shelves</p>
              <div className="flex flex-wrap gap-1.5">
                {game.customShelves.map((shelf) => (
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

          {game.genres && (Array.isArray(game.genres) ? game.genres.length > 0 : Boolean(game.genres)) && (
            <div className="pt-4" style={{ borderTop: '1px solid var(--t-line-color)' }}>
              <p className="text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--t-muted)' }}>Genres</p>
              <div className="flex flex-wrap gap-1.5">
                {(Array.isArray(game.genres) ? game.genres : [game.genres]).map((g, idx) => (
                  <span
                    key={idx}
                    className="text-[11px] px-2.5 py-1 rounded-full font-semibold"
                    style={{ background: 'var(--t-chip-bg)', color: 'var(--t-ink)' }}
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
          {loadingGameSessions ? (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--t-muted)' }}>
              Loading play sessions...
            </div>
          ) : gameSessions.length === 0 ? (
            <div className="py-10 text-center">
              <BsClock className="w-8 h-8 mx-auto mb-2 opacity-50" />
              <p className="text-xs font-bold">No play sessions recorded yet</p>
              <p className="text-[11px] mt-1" style={{ color: 'var(--t-muted)' }}>
                Use Start Play Timer or Log Past Session to record dated play sessions.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {gameSessions.map((sess, idx) => {
                const sessionDate = sess.date || sess.startedAt?.split('T')[0] || 'Unknown Date';
                return (
                  <div
                    key={sess.id || idx}
                    className="p-3.5 rounded-2xl flex items-center justify-between gap-3 text-xs"
                    style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{sessionDate}</p>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--t-muted)' }}>
                        Playtime: {sess.activeSeconds ? `${Math.max(1, Math.round(sess.activeSeconds / 60))} mins` : `${sess.minutes || 0} mins`}
                        {sess.notes || sess.note ? ` · ${sess.notes || sess.note}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold diary-tabular" style={{ color: 'var(--t-accent)' }}>
                        {sess.activeSeconds ? `${(sess.activeSeconds / 3600).toFixed(1)} hrs` : `${((sess.minutes || 0) / 60).toFixed(1)} hrs`}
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
            <h2 className="diary-font-head text-base font-semibold">Game Review &amp; Notes</h2>
            <Link
              to={`/app/journal?action=new&mediaId=${encodeURIComponent(game.id)}&mediaType=game`}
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
              <p className="text-xs font-bold">No private review or notes yet</p>
              <p className="text-[11px] mt-1" style={{ color: 'var(--t-muted)' }}>
                Private notes and playthrough thoughts remain completely private.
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
                    Game Review &amp; Notes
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
                  <p className="text-xs leading-relaxed whitespace-pre-line">{entry.body}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'playthroughs' && (
        <div className="diary-surface p-5 sm:p-6">
          <div
            className="p-4 rounded-2xl flex items-center justify-between text-xs"
            style={{ background: 'rgba(127, 110, 95, 0.1)', border: '1px solid var(--t-line-color)' }}
          >
            <div>
              <span className="font-bold">Playthrough #1 ({gameStatus})</span>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--t-muted)' }}>
                Finished: {game.finishedOn || 'In progress'} &bull; Hours: {displayTotalHours}h
              </p>
            </div>
            <span
              className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full"
              style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
            >
              {gameStatus}
            </span>
          </div>
        </div>
      )}

      {/* Baseline Hours Modal */}
      <DiarySheetModal
        isOpen={isPlaytimeModalOpen}
        onClose={() => setIsPlaytimeModalOpen(false)}
        title="Update Baseline Hours"
        subtitle={game.title}
        maxWidth={400}
      >
        <form onSubmit={handleSavePlaytime} className="space-y-4">
          <div>
            <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
              Total Hours Played (Baseline)
            </label>
            <input
              type="number"
              min="0"
              step="0.5"
              value={newHours}
              onChange={(e) => setNewHours(e.target.value)}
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
                { value: 'finished', label: 'Finished' },
                { value: 'playing', label: 'Playing' },
                { value: 'backlog', label: 'Backlog' },
                { value: 'paused', label: 'Paused' },
                { value: 'dropped', label: 'Dropped' },
                { value: 'replaying', label: 'Replaying' },
              ]}
            />
          </div>

          {playtimeError && (
            <p
              role="alert"
              className="p-3 rounded-xl text-xs font-semibold"
              style={{
                background: 'var(--t-danger-bg)',
                color: 'var(--t-danger-paper)',
                border: '1px solid var(--t-danger-border)',
              }}
            >
              {playtimeError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsPlaytimeModalOpen(false)}
              className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold cursor-pointer"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPlaytime}
              className="diary-press min-h-[44px] px-5 rounded-full text-xs font-bold cursor-pointer disabled:opacity-60"
              style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
            >
              {savingPlaytime ? 'Saving...' : 'Save Playtime'}
            </button>
          </div>
        </form>
      </DiarySheetModal>

      {isPastSessionOpen && (
        <Suspense fallback={null}>
          <LogPastSessionSheet
            isOpen={isPastSessionOpen}
            onClose={() => setIsPastSessionOpen(false)}
            defaultMediaType="game"
            defaultItemId={game.id}
            games={[game]}
            onSaved={() => notify('Play session logged.')}
          />
        </Suspense>
      )}

      <DiaryConfirmSheet
        isOpen={confirmDeleteOpen}
        title="Delete this game?"
        message={`Are you sure you want to delete "${game.title}"? Play session logs remain intact.`}
        confirmLabel="Delete game"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <DiaryConfirmSheet
        isOpen={Boolean(pendingDeleteSession)}
        title="Delete this session?"
        message={`Delete the play session from ${pendingDeleteSession?.date || pendingDeleteSession?.startedAt?.split('T')[0] || 'this date'}? It will be removed from your calendar and insights.`}
        confirmLabel="Delete session"
        destructive
        onConfirm={handleConfirmDeleteSession}
        onCancel={() => setPendingDeleteSession(null)}
      />
    </DiaryShell>
  );
}

GameDetailPage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};
