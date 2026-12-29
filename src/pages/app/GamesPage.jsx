import React, { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react';
import PropTypes from 'prop-types';
import DiaryEditorModal from '../../components/ui/DiaryEditorModal';
import DiarySelect from '../../components/ui/DiarySelect';
import ConfirmDiscardDialog from '../../components/ui/ConfirmDiscardDialog';
import { DiaryConfirmSheet } from '../../components/ui/DiarySheetModal';
import { DiaryGameCover } from '../../components/ui/DiaryGameCover';
import { useEditorDraftGuard } from '../../hooks/useEditorDraftGuard';
import { Link, useSearchParams } from 'react-router-dom';
import { DiaryShell, useDiaryToast } from '../../components/diary/DiaryShell';
import LibrarySegmentedSwitch from '../../components/library/LibrarySegmentedSwitch';
import {
  ShelfPlankBar,
  ShelfAmbientMotes,
  ShelfHorizontalWireVine,
  ShelfHangingVineDecor,
  ShelfHangingLights,
} from '../../components/library/TactileShelf';
import { resolveShelfPlankArt } from '../../components/library/shelfPlankArt';
import { useAuth } from '../../context/AuthContext';
import { useTimer } from '../../context/TimerContext';
import { useDiaryTheme, SHELF_PLANK_FINISHES } from '../../context/DiaryThemeContext';
import { getCurrentLocalDateKey } from '../../domain/dates';
import { compressImageFileToDataUrl } from '../../lib/imageTools';
import { recordClientError } from '../../lib/errorTelemetry';
import {
  saveGame,
  deleteGame,
  watchPublicGames,
  getGamePrivateNotes,
  calculateGameStats,
  getCachedPrivateGames,
} from '../../lib/db';
import { searchGames } from '../../lib/rawg';
import { loadSteamStats, findSteamGameHours } from '../../lib/steam';
import {
  BsPlusLg,
  BsStarFill,
  BsHeartFill,
  BsClock,
  BsController,
  BsTrash3,
  BsPencilSquare,
  BsSearch,
  BsLockFill,
  BsSteam,
  BsPlayFill,
  BsStars,
  BsSliders2,
  BsUpload,
  BsX,
} from 'react-icons/bs';

const GameQuickPeekSheet = lazy(() => import('../../components/library/GameQuickPeekSheet'));
const ShelfDecorStudioSheet = lazy(() => import('../../components/library/ShelfDecorStudioSheet'));

const statusTabs = [
  { key: 'all', label: 'All', primary: true },
  { key: 'playing', label: 'Playing', primary: true },
  { key: 'backlog', label: 'Backlog', primary: true },
  { key: 'finished', label: 'Finished', primary: true },
  { key: 'favorites', label: 'Favorites', primary: true },
  { key: 'paused', label: 'Paused', primary: false },
  { key: 'dropped', label: 'Dropped', primary: false },
  { key: 'replaying', label: 'Replaying', primary: false },
];

const SORT_OPTIONS = [
  { value: 'default', label: 'Default' },
  { value: 'finished', label: 'Recently finished' },
  { value: 'title', label: 'Title (A–Z)' },
  { value: 'platform', label: 'Platform (A–Z)' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'hours', label: 'Most hours' },
];

function getGameStableId(game) {
  return String(game.id || game.rawgId || game.title);
}

function getGameStatus(game) {
  return game.status || (game.finishedOn ? 'finished' : 'playing');
}

const GamesPage = ({ darkMode, setDarkMode }) => {
  const { user } = useAuth();
  const { startTimer } = useTimer();
  const { diaryTheme, shelfDecor, shelfConfig } = useDiaryTheme();
  const notify = useDiaryToast();

  const initialCachedGames = user?.uid ? getCachedPrivateGames(user.uid) : null;
  const [games, setGames] = useState(() => initialCachedGames || []);
  const [loading, setLoading] = useState(() => !initialCachedGames);
  const [filter, setFilter] = useState('all');
  const [genreFilter, setGenreFilter] = useState('all');
  const [platformFilter, setPlatformFilter] = useState('all');
  const [sortBy, setSortBy] = useState('default');
  const [gameSearch, setGameSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchInputRef = useRef(null);
  const [viewMode, setViewMode] = useState('shelf'); // 'shelf' | 'covers' | 'grid'
  const [quickPeekGame, setQuickPeekGame] = useState(null);
  const [decorStudioOpen, setDecorStudioOpen] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGame, setEditingGame] = useState(null);
  const [notesReady, setNotesReady] = useState(true);
  const [title, setTitle] = useState('');
  const [platform, setPlatform] = useState('PC');
  const [status, setStatus] = useState('finished');
  const [genres, setGenres] = useState('');
  const [customShelves, setCustomShelves] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [rawgId, setRawgId] = useState(null);
  const [released, setReleased] = useState('');
  const [platforms, setPlatforms] = useState([]);
  const [hoursPlayed, setHoursPlayed] = useState('');
  const [rating, setRating] = useState('8');
  const [finishedOn, setFinishedOn] = useState(() => getCurrentLocalDateKey());
  const [cover, setCover] = useState('');
  const [coverError, setCoverError] = useState('');
  const [privateReview, setPrivateReview] = useState('');
  const [saving, setSaving] = useState(false);
  const [steamSyncMsg, setSteamSyncMsg] = useState('');
  const [syncingSteam, setSyncingSteam] = useState(false);
  const coverFileRef = useRef(null);

  const editSignature = JSON.stringify([
    title,
    platform,
    status,
    genres,
    customShelves,
    favorite,
    hoursPlayed,
    rating,
    finishedOn,
    cover,
    privateReview,
  ]);
  const closeEditorNow = useCallback(() => setIsModalOpen(false), []);
  const draftGuard = useEditorDraftGuard(isModalOpen, editSignature, closeEditorNow, notesReady);

  // Auto-Search in Modal
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  useEffect(() => {
    if (!user) return undefined;
    const unsubscribe = watchPublicGames(user.uid, (data) => {
      setGames(data);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!isModalOpen) return undefined;
    const q = searchQuery.trim();
    if (q.length < 2) return undefined;

    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const results = await searchGames(q, { signal: controller.signal });
        if (!cancelled) {
          setSearchResults(results);
          setHasSearched(true);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        recordClientError('GamesPage.autoSearch', err);
        if (!cancelled) {
          setSearchResults([]);
          setHasSearched(true);
        }
      } finally {
        if (!cancelled) setSearching(false);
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

  const stats = calculateGameStats(games);

  const handleStartPlaying = useCallback(
    (game) => {
      if (!game) return;
      const gId = getGameStableId(game);
      startTimer({
        mediaType: 'game',
        itemId: gId,
        itemTitle: game.title,
        itemCover: game.cover || '',
        fromHours: game.hoursPlayed || 0,
      });
    },
    [startTimer],
  );

  const openAddModal = useCallback(() => {
    setEditingGame(null);
    setTitle('');
    setPlatform('PC');
    setStatus('playing');
    setGenres('');
    setCustomShelves('');
    setFavorite(false);
    setRawgId(null);
    setReleased('');
    setPlatforms([]);
    setHoursPlayed('');
    setRating('8');
    setFinishedOn(getCurrentLocalDateKey());
    setCover('');
    setCoverError('');
    setPrivateReview('');
    setSteamSyncMsg('');
    setSearchQuery('');
    setSearchResults([]);
    setHasSearched(false);
    setNotesReady(true);
    setIsModalOpen(true);
  }, []);

  const openEditModal = useCallback(
    async (game) => {
      const safeGameId = getGameStableId(game);
      setEditingGame({ ...game, id: safeGameId });
      setTitle(game.title || '');
      setPlatform(game.platform || 'PC');
      setStatus(getGameStatus(game));
      setGenres(Array.isArray(game.genres) ? game.genres.join(', ') : game.genres || '');
      setCustomShelves(Array.isArray(game.customShelves) ? game.customShelves.join(', ') : '');
      setFavorite(Boolean(game.favorite));
      setRawgId(game.rawgId || null);
      setReleased(game.released || '');
      setPlatforms(Array.isArray(game.platforms) ? game.platforms : game.platform ? [game.platform] : []);
      setHoursPlayed(String(game.hoursPlayed || ''));
      setRating(String(game.rating || '8'));
      setFinishedOn(game.finishedOn || '');
      setCover(game.cover || '');
      setCoverError('');
      setPrivateReview('');
      setSteamSyncMsg('');
      setSearchQuery('');
      setSearchResults([]);
      setHasSearched(false);
      setNotesReady(false);
      setIsModalOpen(true);

      if (user) {
        try {
          const review = await getGamePrivateNotes(user.uid, safeGameId);
          setPrivateReview(review || '');
        } catch (err) {
          recordClientError('GamesPage.getGamePrivateNotes', err, { gameId: safeGameId });
          setPrivateReview('');
        } finally {
          setNotesReady(true);
        }
      } else {
        setNotesReady(true);
      }
    },
    [user],
  );

  // Query-based quick action & deep-edit consumption (UX-01)
  useEffect(() => {
    const action = searchParams.get('action');
    const editId = searchParams.get('edit');
    if (!action && !editId) return undefined;
    if ((action === 'log' || editId) && loading) return undefined;

    const timer = setTimeout(() => {
      if (action === 'add') {
        openAddModal();
      } else if (action === 'log') {
        const playingGame = games.find((g) => {
          const st = getGameStatus(g);
          return st === 'playing' || st === 'replaying';
        }) || games[0];
        if (playingGame) {
          handleStartPlaying(playingGame);
        } else {
          openAddModal();
        }
      } else if (editId) {
        const match = games.find((g) => getGameStableId(g) === editId || String(g.id) === editId);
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
  }, [searchParams, setSearchParams, games, loading, openAddModal, openEditModal, handleStartPlaying]);

  const handleSearchRAWG = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const results = await searchGames(searchQuery.trim());
      setSearchResults(results);
      setHasSearched(true);
    } catch (err) {
      recordClientError('GamesPage.searchRAWG', err);
      setHasSearched(true);
    } finally {
      setSearching(false);
    }
  };

  const selectRAWGGame = (game) => {
    setTitle(game.title || '');
    if (game.cover) setCover(game.cover);
    if (game.platforms?.length) {
      setPlatform(game.platforms[0]);
      setPlatforms(game.platforms);
    } else {
      setPlatform('PC');
      setPlatforms(['PC']);
    }
    if (game.rawgId) setRawgId(game.rawgId);
    if (game.released) setReleased(game.released);
    loadSteamStats()
      .then((steamStats) => {
        const match = findSteamGameHours(game.title, steamStats);
        if (match && typeof match.hours === 'number') {
          setHoursPlayed(String(match.hours));
          setSteamSyncMsg(`Auto-filled from Steam: ${match.hours} hrs`);
        }
      })
      .catch((err) => {
        recordClientError('GamesPage.autoFillSteamStats', err);
      });
    if (game.genres?.length) {
      setGenres(game.genres.join(', '));
    }
    setSearchQuery('');
    setSearchResults([]);
    setHasSearched(false);
  };

  const handleSyncSteamHours = useCallback(async () => {
    if (!title.trim()) {
      setSteamSyncMsg('Enter game title first');
      return;
    }
    setSyncingSteam(true);
    try {
      const steamStats = await loadSteamStats(true);
      const match = findSteamGameHours(title, steamStats);
      if (match && typeof match.hours === 'number') {
        setHoursPlayed(String(match.hours));
        setSteamSyncMsg(`Steam match: ${match.hours} hrs (${match.name})`);
      } else {
        setSteamSyncMsg('No match found in synced Steam activity');
      }
    } catch (err) {
      recordClientError('GamesPage.syncSteamHours', err);
      setSteamSyncMsg('Unable to load Steam stats');
    } finally {
      setSyncingSteam(false);
    }
  }, [title]);

  const handleUploadCoverPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setCoverError('');
    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 420,
        maxHeight: 280,
        quality: 0.78,
        maxBytes: 42_000,
      });
      setCover(dataUrl);
      notify('Custom cover photo ready.');
    } catch (err) {
      recordClientError('GamesPage.uploadCoverPhoto', err);
      setCoverError(err?.message || 'Could not process cover image.');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);

    try {
      const genresArray =
        typeof genres === 'string'
          ? genres.split(',').map((s) => s.trim()).filter(Boolean)
          : Array.isArray(genres)
            ? genres
            : [];
      const shelvesArray = customShelves.split(',').map((s) => s.trim()).filter(Boolean);
      const platformsArray = platforms.length > 0 ? platforms : platform ? [platform] : [];

      await saveGame(
        user.uid,
        {
          ...(editingGame || {}),
          id: editingGame?.id,
          mediaType: 'game',
          title: title.trim(),
          platform,
          status,
          hoursPlayed: Number(hoursPlayed) || 0,
          rating: Number(rating) || 0,
          finishedOn: status === 'finished' ? finishedOn || getCurrentLocalDateKey() : '',
          cover: cover.trim(),
          favorite,
          customShelves: shelvesArray,
          rawgId: rawgId || editingGame?.rawgId || null,
          released: released || editingGame?.released || '',
          genres: genresArray.length > 0 ? genresArray : editingGame?.genres || [],
          platforms: platformsArray.length > 0 ? platformsArray : editingGame?.platforms || [],
        },
        privateReview,
      );
      setIsModalOpen(false);
      notify(editingGame ? 'Game updated.' : 'Game added to your shelf.');
    } catch (err) {
      recordClientError('GamesPage.saveGame', err);
      notify(`Failed to save game: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDeleteId) return;
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    try {
      await deleteGame(user.uid, String(id));
      notify('Game removed.');
    } catch (err) {
      recordClientError('GamesPage.deleteGame', err, { gameId: id });
      notify(`Failed to delete game: ${err.message}`);
    }
  };

  const availableGenres = useMemo(() => {
    const counts = new Map();
    games.forEach((g) => {
      const list = Array.isArray(g.genres) ? g.genres : [];
      list.forEach((item) => {
        const clean = String(item || '').trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([name]) => name);
  }, [games]);

  const availablePlatforms = useMemo(() => {
    const counts = new Map();
    games.forEach((g) => {
      const candidates = new Set();
      if (g.platform) candidates.add(String(g.platform).trim());
      if (Array.isArray(g.platforms)) {
        g.platforms.forEach((p) => {
          const clean = String(p || '').trim();
          if (clean) candidates.add(clean);
        });
      }
      candidates.forEach((plat) => {
        if (plat) counts.set(plat, (counts.get(plat) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([name]) => name);
  }, [games]);

  const filteredGames = useMemo(() => {
    return games
      .filter((g) => {
        const gameStatus = getGameStatus(g);
        if (filter === 'favorites') {
          if (!g.favorite) return false;
        } else if (filter !== 'all' && gameStatus !== filter) {
          return false;
        }
        if (genreFilter !== 'all') {
          const list = Array.isArray(g.genres) ? g.genres : [];
          if (!list.includes(genreFilter)) return false;
        }
        if (platformFilter !== 'all') {
          const matchesPrimary = String(g.platform || '').trim() === platformFilter;
          const matchesList = Array.isArray(g.platforms) && g.platforms.includes(platformFilter);
          if (!matchesPrimary && !matchesList) return false;
        }
        if (gameSearch.trim()) {
          const q = gameSearch.toLowerCase().trim();
          const tMatch = (g.title || '').toLowerCase().includes(q);
          const pMatch = (g.platform || '').toLowerCase().includes(q);
          const plMatch = Array.isArray(g.platforms) && g.platforms.some((p) => String(p).toLowerCase().includes(q));
          const gMatch = Array.isArray(g.genres) && g.genres.some((x) => String(x).toLowerCase().includes(q));
          const sMatch =
            Array.isArray(g.customShelves) && g.customShelves.some((s) => String(s).toLowerCase().includes(q));
          if (!tMatch && !pMatch && !plMatch && !gMatch && !sMatch) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'title') return String(a.title || '').localeCompare(String(b.title || ''));
        if (sortBy === 'platform') {
          const platA = String(a.platform || (Array.isArray(a.platforms) ? a.platforms[0] : '') || '').trim();
          const platB = String(b.platform || (Array.isArray(b.platforms) ? b.platforms[0] : '') || '').trim();
          if (!platA && platB) return 1;
          if (platA && !platB) return -1;
          const platDiff = platA.localeCompare(platB);
          if (platDiff !== 0) return platDiff;
          return String(a.title || '').localeCompare(String(b.title || ''));
        }
        if (sortBy === 'rating') return (Number(b.rating) || 0) - (Number(a.rating) || 0);
        if (sortBy === 'hours') return (Number(b.hoursPlayed) || 0) - (Number(a.hoursPlayed) || 0);
        if (sortBy === 'finished') {
          const timeA = a.finishedOn ? new Date(a.finishedOn).getTime() : 0;
          const timeB = b.finishedOn ? new Date(b.finishedOn).getTime() : 0;
          if (timeA !== timeB) return timeB - timeA;
        }
        if (filter === 'all') {
          const rank = (s) =>
            s === 'playing' || s === 'replaying'
              ? 0
              : s === 'finished'
                ? 1
                : s === 'backlog' || s === 'paused'
                  ? 2
                  : 3;
          const diff = rank(getGameStatus(a)) - rank(getGameStatus(b));
          if (diff !== 0) return diff;
          if (getGameStatus(a) === 'finished' && getGameStatus(b) === 'finished') {
            const timeA = a.finishedOn ? new Date(a.finishedOn).getTime() : 0;
            const timeB = b.finishedOn ? new Date(b.finishedOn).getTime() : 0;
            if (timeA !== timeB) return timeB - timeA;
          }
        }
        return 0;
      });
  }, [games, filter, genreFilter, platformFilter, gameSearch, sortBy]);

  const primaryStatusTabs = statusTabs.filter((t) => t.primary);
  const secondaryStatusTabs = statusTabs.filter((t) => !t.primary);
  const isSecondaryStatusActive = secondaryStatusTabs.some((t) => t.key === filter);
  const activeFilterCount =
    (genreFilter !== 'all' ? 1 : 0) +
    (platformFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'default' ? 1 : 0) +
    (isSecondaryStatusActive ? 1 : 0);

  const gameShelfRows = useMemo(() => {
    if (filter !== 'all' || genreFilter !== 'all' || platformFilter !== 'all' || gameSearch.trim()) {
      const label = gameSearch.trim()
        ? `Matches for "${gameSearch.trim()}"`
        : genreFilter !== 'all'
          ? genreFilter
          : platformFilter !== 'all'
            ? platformFilter
            : statusTabs.find((t) => t.key === filter)?.label || 'Games';
      return [{ id: 'filtered', label, items: filteredGames }];
    }

    const playing = filteredGames.filter((g) => {
      const st = getGameStatus(g);
      return st === 'playing' || st === 'replaying';
    });
    const backlog = filteredGames.filter((g) => {
      const st = getGameStatus(g);
      return st === 'backlog' || st === 'paused';
    });
    const favorites = filteredGames.filter((g) => g.favorite);
    const favIds = new Set(favorites.map((g) => getGameStableId(g)));
    const finished = filteredGames.filter(
      (g) => getGameStatus(g) === 'finished' && (!shelfConfig.dedupeFavorites || !favIds.has(getGameStableId(g))),
    );
    const dropped = filteredGames.filter((g) => getGameStatus(g) === 'dropped');

    const customMap = new Map();
    filteredGames.forEach((g) => {
      if (!Array.isArray(g.customShelves)) return;
      g.customShelves.forEach((name) => {
        const clean = String(name || '').trim();
        if (!clean) return;
        const arr = customMap.get(clean) || [];
        arr.push(g);
        customMap.set(clean, arr);
      });
    });
    const customRows = Array.from(customMap.entries()).map(([name, list]) => ({
      id: `custom-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      label: name,
      badge: 'Custom shelf',
      items: list,
    }));

    return [
      { id: 'playing', label: 'Playing now', items: playing },
      ...customRows,
      { id: 'backlog', label: 'Backlog', items: backlog },
      ...(favorites.length > 0 ? [{ id: 'favorites', label: 'Favorites', items: favorites }] : []),
      { id: 'finished', label: 'Finished', items: finished },
      ...(dropped.length > 0 ? [{ id: 'dropped', label: 'Dropped', items: dropped }] : []),
    ].filter((r) => r.items.length > 0);
  }, [filteredGames, filter, genreFilter, platformFilter, gameSearch, shelfConfig.dedupeFavorites]);

  const playingCount = games.filter((g) => {
    const st = getGameStatus(g);
    return st === 'playing' || st === 'replaying';
  }).length;
  const finish = SHELF_PLANK_FINISHES[shelfConfig.plankFinish] || SHELF_PLANK_FINISHES.brass;
  const cabinetArt = resolveShelfPlankArt(finish.id, diaryTheme);
  const plankStyle = finish.background
    ? { background: finish.background, border: finish.border || undefined }
    : undefined;
  const caseDisplayStyle = shelfConfig.spineStyle || 'cover-wrap';
  const isCabinetWrap = shelfConfig.layout !== 'carousel';
  const resolvedVineStyle = !shelfDecor ? 'off' : shelfConfig.vineStyle || (shelfConfig.hangingVines ? 'wire' : 'off');
  const showWireVine = resolvedVineStyle === 'wire';
  const showCornerVines = resolvedVineStyle === 'corners';
  const showHangingLights = Boolean(shelfDecor && shelfConfig.hangingLights);
  const shelfRowGapClass =
    showWireVine || showHangingLights
      ? 'space-y-16 sm:space-y-20'
      : showCornerVines
        ? 'space-y-14 sm:space-y-16'
        : 'space-y-6';

  const clearAllFilters = () => {
    setFilter('all');
    setGenreFilter('all');
    setPlatformFilter('all');
    setSortBy('default');
    setGameSearch('');
  };

  return (
    <DiaryShell title="Library" darkMode={darkMode} setDarkMode={setDarkMode}>
      {/* Row 1: Calm Editorial Header + Compact Controls (Mirrors BooksPage) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3.5">
        <div className="min-w-0">
          <h1 className="diary-font-head text-[30px] leading-tight font-semibold">Library</h1>
          <p className="text-xs mt-0.5 diary-tabular" style={{ color: 'var(--t-muted)' }}>
            {games.length} {games.length === 1 ? 'game' : 'games'}
            {playingCount > 0 ? ` · ${playingCount} playing` : ''}
            {stats.totalFinished > 0 ? ` · ${stats.totalFinished} finished` : ''}
            {stats.totalHours > 0 ? ` · ${stats.totalHours}h` : ''}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <LibrarySegmentedSwitch />
          {viewMode !== 'grid' && (
            <button
              type="button"
              onClick={() => setDecorStudioOpen(true)}
              className="diary-press min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center"
              style={{
                background: 'var(--t-surface)',
                color: 'var(--t-ink)',
                border: 'var(--t-line)',
              }}
              aria-label="Decorate game shelves"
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
            aria-label="Add Game"
          >
            <BsPlusLg className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>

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
              } else if (gameSearch) {
                setGameSearch('');
              }
            }}
            aria-expanded={searchOpen}
            aria-label="Search games library"
            title="Search games"
            className="diary-press shrink-0 min-w-[44px] min-h-[44px] rounded-full inline-flex items-center justify-center"
            style={{
              background: searchOpen || gameSearch ? 'var(--t-accent)' : 'var(--t-surface)',
              color: searchOpen || gameSearch ? 'var(--t-on-accent)' : 'var(--t-ink)',
              border: searchOpen || gameSearch ? '1px solid transparent' : 'var(--t-line)',
            }}
          >
            <BsSearch className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <div
            className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto py-0.5"
            style={{ scrollbarWidth: 'none' }}
          >
            {primaryStatusTabs.map((tab) => {
              const active = filter === tab.key;
              return (
                <button
                  type="button"
                  key={tab.key}
                  onClick={() => setFilter(tab.key)}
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
            aria-label="Filters, sort, and view mode"
            title="Filters, sort & view"
            className="diary-press shrink-0 min-h-[44px] px-3 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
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
        {(searchOpen || gameSearch) && (
          <div className="relative">
            <BsSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 opacity-60" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search title, platform, genre, or shelf..."
              value={gameSearch}
              onChange={(e) => setGameSearch(e.target.value)}
              className="w-full pl-9 pr-11 min-h-[44px] rounded-full text-xs focus:outline-none"
              style={{
                background: 'var(--t-surface)',
                color: 'var(--t-ink)',
                border: 'var(--t-line)',
              }}
            />
            {gameSearch && (
              <button
                type="button"
                onClick={() => setGameSearch('')}
                aria-label="Clear games search"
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
                onClick={() => setFilter('all')}
                className="diary-press px-3 min-h-[36px] rounded-full text-[11px] font-bold inline-flex items-center gap-1"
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
                className="diary-press px-3 min-h-[36px] rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
              >
                {genreFilter}
                <BsX className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {platformFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setPlatformFilter('all')}
                className="diary-press px-3 min-h-[36px] rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
              >
                {platformFilter}
                <BsX className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {sortBy !== 'default' && (
              <button
                type="button"
                onClick={() => setSortBy('default')}
                className="diary-press px-3 min-h-[36px] rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
              >
                {SORT_OPTIONS.find((o) => o.value === sortBy)?.label}
                <BsX className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Expandable Shelf Tools Drawer (View mode, Sort, Genres, Platforms, Secondary statuses) */}
        {filtersOpen && (
          <div className="diary-surface p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--t-muted)' }}>
                  Display style
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'shelf', label: 'Shelf' },
                    { id: 'covers', label: 'Show covers' },
                    { id: 'grid', label: 'Card grid' },
                  ].map((mode) => {
                    const active = viewMode === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => setViewMode(mode.id)}
                        className="diary-press min-h-[44px] px-2 rounded-xl text-[11px] font-bold"
                        style={{
                          background: active ? 'var(--t-accent)' : 'var(--t-chip-bg)',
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
                <DiarySelect label="Sort games" value={sortBy} onChange={setSortBy} options={SORT_OPTIONS} />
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
                    className="diary-press px-3 min-h-[36px] rounded-full text-[11px] font-bold"
                    style={{
                      background: genreFilter === 'all' ? 'var(--t-ink)' : 'var(--t-chip-bg)',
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
                      className="diary-press px-3 min-h-[36px] rounded-full text-[11px] font-bold"
                      style={{
                        background: genreFilter === g ? 'var(--t-ink)' : 'var(--t-chip-bg)',
                        color: genreFilter === g ? 'var(--t-bg)' : 'var(--t-muted)',
                      }}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {availablePlatforms.length > 0 && (
              <div>
                <span className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--t-muted)' }}>
                  Platforms
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlatformFilter('all')}
                    className="diary-press px-3 min-h-[36px] rounded-full text-[11px] font-bold"
                    style={{
                      background: platformFilter === 'all' ? 'var(--t-ink)' : 'var(--t-chip-bg)',
                      color: platformFilter === 'all' ? 'var(--t-bg)' : 'var(--t-muted)',
                    }}
                  >
                    All platforms
                  </button>
                  {availablePlatforms.map((plat) => (
                    <button
                      key={plat}
                      type="button"
                      onClick={() => setPlatformFilter(platformFilter === plat ? 'all' : plat)}
                      className="diary-press px-3 min-h-[36px] rounded-full text-[11px] font-bold"
                      style={{
                        background: platformFilter === plat ? 'var(--t-ink)' : 'var(--t-chip-bg)',
                        color: platformFilter === plat ? 'var(--t-bg)' : 'var(--t-muted)',
                      }}
                    >
                      {plat}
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
                      onClick={() => setFilter(active ? 'all' : tab.key)}
                      className="diary-press px-3 min-h-[36px] rounded-full text-[11px] font-bold"
                      style={{
                        background: active ? 'var(--t-accent)' : 'var(--t-chip-bg)',
                        color: active ? 'var(--t-on-accent)' : 'var(--t-muted)',
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Games Shelf Cabinet OR Card Grid */}
      {loading ? (
        <div className="py-20 text-center">
          <div
            className="w-8 h-8 border-2 rounded-full animate-spin mx-auto"
            style={{ borderColor: 'var(--t-line-color)', borderTopColor: 'var(--t-accent)' }}
          />
        </div>
      ) : filteredGames.length === 0 ? (
        <div className="diary-surface text-center py-14 p-8">
          <BsController className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--t-accent)' }} />
          <h3 className="diary-font-head text-lg font-semibold">
            {games.length === 0 ? 'No games logged yet' : 'No games match these filters'}
          </h3>
          <p className="text-xs max-w-sm mx-auto mt-1 mb-5" style={{ color: 'var(--t-muted)' }}>
            {games.length === 0
              ? 'Log your first game to track playtime, ratings, and sessions.'
              : 'Try another filter or clear your search.'}
          </p>
          <button
            type="button"
            onClick={games.length === 0 ? openAddModal : clearAllFilters}
            className="diary-press min-h-[44px] px-5 rounded-full text-xs font-bold"
            style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
          >
            {games.length === 0 ? '+ Add Game' : 'Clear filters'}
          </button>
        </div>
      ) : viewMode !== 'grid' ? (
        <div className="relative -mx-4 sm:-mx-6 overflow-hidden rounded-[6px]">
          {/* Recessed cabinet back-panel planking & alcove shadow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: cabinetArt?.isLightWood
                ? 'repeating-linear-gradient(90deg, rgba(60, 40, 20, 0.05) 0 1px, transparent 1px 44px)'
                : 'repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.22) 0 1px, rgba(255, 224, 175, 0.025) 1px 2px, transparent 2px 46px)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20"
            style={{
              boxShadow: cabinetArt?.isLightWood
                ? 'inset 16px 0 22px -8px rgba(45, 28, 14, 0.34), inset -16px 0 22px -8px rgba(45, 28, 14, 0.34), inset 0 16px 22px -10px rgba(45, 28, 14, 0.3), inset 0 -16px 22px -10px rgba(45, 28, 14, 0.28)'
                : 'inset 18px 0 26px -6px rgba(0, 0, 0, 0.72), inset -18px 0 26px -6px rgba(0, 0, 0, 0.72), inset 0 18px 24px -10px rgba(0, 0, 0, 0.72), inset 0 -18px 24px -10px rgba(0, 0, 0, 0.68)',
            }}
          />

          {/* Top carved wooden cabinet crown cornice */}
          <div
            aria-hidden="true"
            className="relative z-30 h-[15px] sm:h-[18px] w-full overflow-hidden"
            style={{
              boxShadow: '0 8px 18px rgba(0, 0, 0, 0.56), inset 0 1px 0 rgba(255, 240, 206, 0.32)',
            }}
          >
            {cabinetArt?.src && (
              <img
                src={cabinetArt.src}
                alt=""
                loading="eager"
                decoding="async"
                className="block w-full h-full object-cover object-top"
              />
            )}
          </div>

          {/* Left & Right wooden cabinet side pillars */}
          {cabinetArt?.pillar && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[14px] sm:top-[17px] bottom-0 left-0 w-[15px] sm:w-[22px] z-30"
                style={{
                  backgroundImage: `url(${cabinetArt.pillar})`,
                  backgroundSize: '100% 340px',
                  backgroundRepeat: 'repeat-y',
                  boxShadow: '4px 0 14px rgba(0, 0, 0, 0.58), inset -1px 0 0 rgba(255, 236, 198, 0.2)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[14px] sm:top-[17px] bottom-0 right-0 w-[15px] sm:w-[22px] z-30"
                style={{
                  backgroundImage: `url(${cabinetArt.pillar})`,
                  backgroundSize: '100% 340px',
                  backgroundRepeat: 'repeat-y',
                  transform: 'scaleX(-1)',
                  boxShadow: '4px 0 14px rgba(0, 0, 0, 0.58), inset -1px 0 0 rgba(255, 236, 198, 0.2)',
                }}
              />
            </>
          )}

          <div className={`relative z-10 mx-[15px] sm:mx-[22px] pt-2.5 ${shelfRowGapClass}`}>
            {shelfDecor && <ShelfAmbientMotes count={5} />}
            {gameShelfRows.map((row, rowIdx) => {
              const isLastRow = rowIdx === gameShelfRows.length - 1;
              const vineSide =
                shelfConfig.decorPlacement === 'left'
                  ? 'right'
                  : shelfConfig.decorPlacement === 'right'
                    ? 'left'
                    : rowIdx % 2 === 0
                      ? 'right'
                      : 'left';
              return (
              <section key={row.id} aria-labelledby={`game-row-${row.id}`}>
                <div className="flex items-baseline justify-between gap-2 mb-1 px-3 sm:px-4">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 id={`game-row-${row.id}`} className="diary-font-label text-[25px] leading-snug py-0.5 pr-1.5">
                      {row.label}
                    </h2>
                    {row.badge && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                        style={{ background: 'var(--t-surface)', color: 'var(--t-muted)', border: 'var(--t-line)' }}
                      >
                        {row.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-semibold diary-tabular shrink-0" style={{ color: 'var(--t-muted)' }}>
                    {row.items.length} {row.items.length === 1 ? 'game' : 'games'}
                  </span>
                </div>

                <div
                  className={`flex items-end gap-3 px-3 pt-2.5 ${
                    isCabinetWrap ? 'flex-wrap' : 'overflow-x-auto'
                  }`}
                  style={{
                    minHeight: viewMode === 'covers' ? '156px' : '144px',
                    scrollbarWidth: 'none',
                    overscrollBehaviorX: 'contain',
                  }}
                >
                  {row.items.map((game) => {
                    const gameId = getGameStableId(game);
                    const isActive = quickPeekGame && getGameStableId(quickPeekGame) === gameId;
                    if (viewMode === 'covers') {
                      return (
                        <button
                          type="button"
                          key={gameId}
                          onClick={() => setQuickPeekGame(game)}
                          aria-label={`Quick peek ${game.title}`}
                          className={`diary-book-tactile shrink-0 w-[164px] sm:w-[176px] rounded-[12px] overflow-hidden relative text-left cursor-pointer flex flex-col ${
                            isActive ? 'diary-book-pulled' : ''
                          }`}
                          style={{
                            background: 'var(--t-surface)',
                            border: '1.5px solid rgba(255,255,255,0.14)',
                            boxShadow: 'inset 5px 0 0 rgba(0,0,0,0.26), 0 10px 16px rgba(0,0,0,0.32)',
                          }}
                        >
                          <div className="relative w-full aspect-[16/10] overflow-hidden">
                            <DiaryGameCover game={game} width={176} height={110} className="w-full h-full" />
                            {game.favorite && (
                              <span
                                className="absolute top-1.5 left-2 w-5 h-5 rounded-full flex items-center justify-center"
                                style={{ background: 'var(--t-badge-bg)', color: 'var(--t-favorite)' }}
                                aria-label="Favorite"
                              >
                                <BsHeartFill className="w-2.5 h-2.5" aria-hidden="true" />
                              </span>
                            )}
                            {Number(game.rating) > 0 && (
                              <span
                                className="absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-0.5 diary-tabular"
                                style={{ background: 'var(--t-badge-bg)', color: 'var(--t-badge-ink)' }}
                              >
                                <BsStarFill className="w-2 h-2" style={{ color: 'var(--t-star)' }} aria-hidden="true" />
                                {game.rating}
                              </span>
                            )}
                          </div>
                          <div className="px-2.5 py-1.5 min-w-0">
                            <p className="text-[11px] font-bold truncate" style={{ color: 'var(--t-ink)' }}>
                              {game.title}
                            </p>
                            <p className="text-[10px] truncate" style={{ color: 'var(--t-muted)' }}>
                              {game.platform || 'General'}
                              {game.hoursPlayed > 0 ? ` · ${game.hoursPlayed}h` : ''}
                            </p>
                          </div>
                        </button>
                      );
                    }
                    const isMinimalistCase = caseDisplayStyle === 'cloth';
                    const isCleanArt = caseDisplayStyle === 'cover-clean';
                    return (
                      <button
                        type="button"
                        key={gameId}
                        onClick={() => setQuickPeekGame(game)}
                        aria-label={`Quick peek ${game.title}`}
                        className={`diary-book-tactile shrink-0 w-[132px] h-[116px] rounded-[10px] overflow-hidden relative text-left cursor-pointer ${
                          isActive ? 'diary-book-pulled' : ''
                        }`}
                        style={{
                          background: isMinimalistCase ? 'var(--t-surface)' : undefined,
                          border: '1.5px solid rgba(255,255,255,0.12)',
                          boxShadow: 'inset 5px 0 0 rgba(0,0,0,0.28), 0 8px 14px rgba(0,0,0,0.3)',
                        }}
                      >
                        {isMinimalistCase ? (
                          <div
                            className="w-full h-full px-3 py-2.5 flex flex-col justify-between"
                            style={{
                              background:
                                'linear-gradient(155deg, var(--t-surface) 0%, rgba(127, 110, 95, 0.2) 100%)',
                              color: 'var(--t-ink)',
                            }}
                          >
                            <div className="flex items-center gap-1.5 pr-7">
                              <BsController className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
                              <span className="text-[9px] font-bold uppercase tracking-wider truncate opacity-75">
                                {game.platform || 'Game'}
                              </span>
                            </div>
                            <p className="diary-font-head text-xs font-semibold leading-snug line-clamp-3">
                              {game.title}
                            </p>
                          </div>
                        ) : (
                          <DiaryGameCover game={game} width={132} height={116} className="w-full h-full" />
                        )}
                        {game.favorite && (
                          <span
                            className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full flex items-center justify-center"
                            style={{ background: 'var(--t-badge-bg)', color: 'var(--t-favorite)' }}
                            aria-label="Favorite"
                          >
                            <BsHeartFill className="w-2.5 h-2.5" aria-hidden="true" />
                          </span>
                        )}
                        {Number(game.rating) > 0 && (
                          <span
                            className="absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full flex items-center gap-0.5 diary-tabular"
                            style={{ background: 'var(--t-badge-bg)', color: 'var(--t-badge-ink)' }}
                          >
                            <BsStarFill className="w-2 h-2" style={{ color: 'var(--t-star)' }} aria-hidden="true" />
                            {game.rating}
                          </span>
                        )}
                        {!isCleanArt && !isMinimalistCase && (
                          <span
                            className="absolute bottom-1.5 left-2 right-2 text-[10px] font-bold px-1.5 py-0.5 rounded-md truncate"
                            style={{ background: 'var(--t-badge-bg)', color: 'var(--t-badge-ink)' }}
                          >
                            {game.title}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <ShelfPlankBar finish={finish} plankStyle={plankStyle} fullBleed />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-3 z-10"
                    style={{ background: 'linear-gradient(90deg, rgba(0,0,0,0.45), transparent)' }}
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 w-3 z-10"
                    style={{ background: 'linear-gradient(270deg, rgba(0,0,0,0.45), transparent)' }}
                  />
                  {!isLastRow && showWireVine && <ShelfHorizontalWireVine variant={rowIdx} />}
                  {!isLastRow && showCornerVines && <ShelfHangingVineDecor side={vineSide} variant={rowIdx} />}
                  {!isLastRow && showHangingLights && <ShelfHangingLights variant={rowIdx} />}
                </div>
              </section>
              );
            })}
          </div>

          {/* Solid closing wooden baseboard lip */}
          <div
            aria-hidden="true"
            className="relative z-30 h-[10px] sm:h-[12px] w-full overflow-hidden"
            style={{
              boxShadow: '0 8px 18px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 240, 206, 0.22)',
            }}
          >
            {cabinetArt?.src && (
              <img
                src={cabinetArt.src}
                alt=""
                loading="lazy"
                decoding="async"
                className="block w-full h-full object-cover object-bottom"
              />
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {filteredGames.map((game) => {
            const gameId = getGameStableId(game);
            const gameStatus = getGameStatus(game);
            return (
              <div key={gameId} className="diary-surface overflow-hidden flex flex-col justify-between group">
                <Link to={`/app/games/${encodeURIComponent(gameId)}`} className="block flex-1 cursor-pointer">
                  <div className="relative aspect-[16/9] overflow-hidden">
                    <DiaryGameCover
                      game={game}
                      className="w-full h-full group-hover:scale-[1.025] transition-transform duration-300"
                    />
                    <div className="absolute top-2 left-2 flex items-center gap-1.5">
                      {game.favorite && (
                        <span
                          className="w-6 h-6 rounded-full inline-flex items-center justify-center"
                          style={{ background: 'var(--t-badge-bg)', color: 'var(--t-favorite)' }}
                          aria-label="Favorite"
                        >
                          <BsHeartFill className="w-3 h-3" aria-hidden="true" />
                        </span>
                      )}
                      {gameStatus && gameStatus !== 'finished' && (
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                          style={{ background: 'var(--t-badge-bg)', color: 'var(--t-badge-ink)' }}
                        >
                          {gameStatus}
                        </span>
                      )}
                    </div>
                    {Number(game.rating) > 0 && (
                      <span
                        className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-xs font-bold shadow-sm flex items-center gap-1 diary-tabular"
                        style={{ background: 'var(--t-badge-bg)', color: 'var(--t-badge-ink)' }}
                      >
                        <BsStarFill className="w-3 h-3" style={{ color: 'var(--t-star)' }} aria-hidden="true" />
                        {game.rating}
                      </span>
                    )}
                  </div>

                  <div className="p-4">
                    <h3 className="diary-font-head font-semibold text-sm line-clamp-2 min-h-[2.5rem]">
                      {game.title}
                    </h3>
                    <div className="flex items-center gap-2 text-xs mt-1" style={{ color: 'var(--t-muted)' }}>
                      <span>{game.platform || 'General'}</span>
                      {game.hoursPlayed > 0 && (
                        <>
                          <span>&middot;</span>
                          <span className="flex items-center gap-1 diary-tabular">
                            <BsClock className="w-3 h-3" />
                            {game.hoursPlayed}h
                          </span>
                        </>
                      )}
                    </div>
                    {game.genres && game.genres.length > 0 && (
                      <p className="text-[11px] mt-1 truncate" style={{ color: 'var(--t-muted)' }}>
                        {Array.isArray(game.genres) ? game.genres.slice(0, 3).join(', ') : game.genres}
                      </p>
                    )}
                    {game.finishedOn && (
                      <p className="text-[11px] mt-1" style={{ color: 'var(--t-muted)' }}>
                        Finished: {game.finishedOn}
                      </p>
                    )}
                  </div>
                </Link>

                <div
                  className="px-3 pb-2 pt-1 flex items-center justify-end gap-1"
                  style={{ borderTop: '1px solid var(--t-line-color)' }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartPlaying(game);
                    }}
                    className="diary-press min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--t-accent)' }}
                    title="Start Play Timer"
                    aria-label={`Play timer for ${game.title}`}
                  >
                    <BsPlayFill className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditModal({ ...game, id: gameId });
                    }}
                    className="diary-press min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--t-muted)' }}
                    title="Edit Game"
                    aria-label={`Edit ${game.title}`}
                  >
                    <BsPencilSquare className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPendingDeleteId(gameId);
                    }}
                    className="diary-press min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer"
                    style={{ color: 'var(--t-danger)' }}
                    title="Delete Game"
                    aria-label={`Delete ${game.title}`}
                  >
                    <BsTrash3 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Game Modal — Fully Theme-Aligned */}
      {isModalOpen && (
        <DiaryEditorModal
          title={editingGame ? 'Edit Game' : 'Add Game'}
          onClose={draftGuard.requestClose}
          busy={saving}
          footer={
            <>
              <button
                type="button"
                onClick={draftGuard.requestClose}
                disabled={saving}
                className="diary-press min-h-[44px] rounded-full px-5 text-sm font-semibold"
                style={{ background: 'var(--t-chip-bg)', color: 'var(--t-paper-ink)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="game-editor-form"
                disabled={saving}
                className="diary-press min-h-[44px] rounded-full px-6 text-sm font-bold disabled:opacity-60"
                style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
              >
                {saving ? 'Saving…' : 'Save Game'}
              </button>
            </>
          }
        >
          <form onSubmit={handleSearchRAWG} className="mb-4">
            <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
              Auto-Fill Game Info (Type to search games automatically)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchQueryChange}
                placeholder="Type game title (e.g. Elden Ring, Hollow Knight)..."
                className="diary-paper-input flex-1 px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={searching}
                className="diary-press px-3.5 min-h-[44px] rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 shrink-0"
                style={{ background: 'var(--t-chip-bg)', color: 'var(--t-paper-ink)' }}
              >
                <BsSearch className="w-3 h-3" />
                {searching ? 'Searching...' : 'Search'}
              </button>
            </div>

            {searching && (
              <div
                className="mt-2 p-2.5 text-xs rounded-xl flex items-center gap-2"
                style={{ background: 'var(--t-chip-bg)', color: 'var(--t-paper-muted)' }}
              >
                <div
                  className="w-3.5 h-3.5 border-2 rounded-full animate-spin"
                  style={{ borderColor: 'var(--t-line-color)', borderTopColor: 'var(--t-paper-accent)' }}
                />
                Searching game database...
              </div>
            )}

            {!searching && searchResults.length > 0 && (
              <div
                className="mt-2 max-h-48 overflow-y-auto rounded-2xl p-1.5 space-y-1 shadow-inner"
                style={{ background: 'var(--t-paper)', border: '1px solid var(--t-line-color)' }}
              >
                {searchResults.map((r, idx) => (
                  <button
                    type="button"
                    key={r.rawgId || idx}
                    onClick={() => selectRAWGGame(r)}
                    className="w-full p-2 min-h-[44px] rounded-xl cursor-pointer flex items-center gap-2.5 text-xs text-left"
                    style={{ color: 'var(--t-paper-ink)' }}
                  >
                    <DiaryGameCover
                      game={r}
                      width={40}
                      height={40}
                      compact
                      showCaseEdge={false}
                      className="rounded shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold truncate">
                        {r.title}
                        {r.released && (
                          <span className="ml-1.5 font-normal" style={{ color: 'var(--t-paper-muted)' }}>
                            ({r.released.slice(0, 4)})
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] truncate" style={{ color: 'var(--t-paper-muted)' }}>
                        {[r.platforms?.slice(0, 3).join(', '), r.genres?.slice(0, 3).join(', ')]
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
                No matches found for &ldquo;{searchQuery.trim()}&rdquo; — enter details manually below.
              </p>
            )}
          </form>

          <form id="game-editor-form" onSubmit={handleSave} className="space-y-3.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold" style={{ color: 'var(--t-paper-muted)' }}>
                  Game Title *
                </label>
                {released && (
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                    style={{ background: 'var(--t-chip-bg)', color: 'var(--t-paper-muted)' }}
                  >
                    Released: {released.slice(0, 4)}
                  </span>
                )}
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="e.g. Elden Ring"
                className="diary-paper-input px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Status
                </label>
                <DiarySelect
                  label="Game status"
                  value={status}
                  onChange={setStatus}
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
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Platform
                </label>
                <input
                  type="text"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  placeholder="PC, PS5, Switch..."
                  className="diary-paper-input px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Rating (0 – 10)
                </label>
                <input
                  type="number"
                  min="0"
                  max="10"
                  step="0.5"
                  value={rating}
                  onChange={(e) => setRating(e.target.value)}
                  className="diary-paper-input px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                  Hours Played
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={hoursPlayed}
                  onChange={(e) => setHoursPlayed(e.target.value)}
                  placeholder="e.g. 45"
                  className="diary-paper-input px-3 py-2"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSyncSteamHours}
                disabled={syncingSteam}
                className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
                style={{ background: 'var(--t-chip-bg)', color: 'var(--t-paper-accent)' }}
                title="Auto-fill hours from your synced Steam stats"
              >
                <BsSteam className="w-3.5 h-3.5" aria-hidden="true" />
                {syncingSteam ? 'Syncing Steam…' : 'Sync Steam Hours'}
              </button>
              {steamSyncMsg && (
                <span className="text-[11px] font-semibold" style={{ color: 'var(--t-paper-accent)' }}>
                  {steamSyncMsg}
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                Date Finished {status !== 'finished' && '(Optional)'}
              </label>
              <input
                type="date"
                value={finishedOn}
                onChange={(e) => setFinishedOn(e.target.value)}
                className="diary-paper-input px-3 py-2"
              />
            </div>

            {/* Cover URL + Local Photo Upload */}
            <div
              className="rounded-2xl p-3 space-y-2.5"
              style={{ background: 'rgba(127, 110, 95, 0.07)', border: '1px solid var(--t-line-color)' }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-bold" style={{ color: 'var(--t-paper-muted)' }}>
                  Game Cover
                </label>
                <button
                  type="button"
                  onClick={() => coverFileRef.current?.click()}
                  className="diary-press min-h-[44px] px-3.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5"
                  style={{ background: 'var(--t-chip-bg)', color: 'var(--t-paper-ink)' }}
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

              <div className="flex items-center gap-3">
                <input
                  type="url"
                  value={cover}
                  onChange={(e) => setCover(e.target.value)}
                  placeholder="https://... or upload photo"
                  className="diary-paper-input flex-1 px-3 py-2 text-xs"
                />
                <DiaryGameCover
                  game={{ title: title || 'Preview', cover, id: editingGame?.id }}
                  src={cover}
                  width={48}
                  height={40}
                  compact
                  showCaseEdge={false}
                  className="rounded-lg shrink-0"
                />
              </div>

              {coverError && (
                <p className="text-[11px] font-semibold" style={{ color: 'var(--t-danger-paper)' }}>
                  {coverError}
                </p>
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
                  placeholder="Action, RPG, Open World..."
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
                  placeholder="Cozy Indie, Co-op Favorites"
                  className="diary-paper-input px-3 py-2"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                id="game-fav"
                type="checkbox"
                checked={favorite}
                onChange={(e) => setFavorite(e.target.checked)}
                className="w-4 h-4 rounded cursor-pointer"
              />
              <label htmlFor="game-fav" className="text-xs font-bold cursor-pointer" style={{ color: 'var(--t-paper-ink)' }}>
                Mark as Favorite Game
              </label>
            </div>

            <div className="pt-2.5" style={{ borderTop: '1px solid var(--t-line-color)' }}>
              <label className="flex items-center gap-1.5 text-xs font-bold mb-1" style={{ color: 'var(--t-paper-muted)' }}>
                <BsLockFill className="w-3 h-3" style={{ color: 'var(--t-paper-accent)' }} />
                Private Review / Personal Notes (Hidden from Public Website)
              </label>
              <textarea
                rows="3"
                value={privateReview}
                onChange={(e) => setPrivateReview(e.target.value)}
                placeholder="Write your honest review or thoughts..."
                className="diary-paper-input px-3 py-2 text-xs resize-none"
              />
            </div>
          </form>
        </DiaryEditorModal>
      )}

      {draftGuard.confirmDiscard && <ConfirmDiscardDialog onStay={draftGuard.keepEditing} onDiscard={draftGuard.discard} />}

      {quickPeekGame && (
        <Suspense fallback={null}>
          <GameQuickPeekSheet
            game={quickPeekGame}
            isOpen={Boolean(quickPeekGame)}
            onClose={() => setQuickPeekGame(null)}
            onStartPlaying={handleStartPlaying}
            onEdit={openEditModal}
            onDelete={(id) => setPendingDeleteId(String(id))}
          />
        </Suspense>
      )}

      {decorStudioOpen && (
        <Suspense fallback={null}>
          <ShelfDecorStudioSheet
            isOpen={decorStudioOpen}
            onClose={() => setDecorStudioOpen(false)}
            mediaType="games"
          />
        </Suspense>
      )}

      <DiaryConfirmSheet
        isOpen={Boolean(pendingDeleteId)}
        title="Delete this game?"
        message="This removes the game from your library. Play session logs remain intact."
        confirmLabel="Delete game"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeleteId(null)}
      />
    </DiaryShell>
  );
};

GamesPage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};

export default GamesPage;
