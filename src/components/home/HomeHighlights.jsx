import React, { useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import { BsBook, BsController, BsPlayFill, BsArrowUpRight, BsClockHistory } from 'react-icons/bs';
import { toLocalDateKey, formatDurationMinutes } from '../../domain/dates';
import { resolveSessionMediaLink } from '../../domain/repository/diaryRepository';
import { getBookCoverUrl, getBookSpineStyle, getBookStableId } from '../library/bookSpinePalette';
import { resolveBookRealSpine } from '../library/realSpinesRegistry';
import { resolveBookRealCover } from '../library/realCoversRegistry';
import { sortBooksBySeries } from '../../data/bookSeries';
import { DiaryBookCover } from '../ui/DiaryBookCover';
import { DiaryGameCover } from '../ui/DiaryGameCover';
import { hasImageFailed, markImageFailed } from '../../lib/imageCache';
import {
  ShelfPlantDecor,
  ShelfHangingVineDecor,
  ShelfHorizontalWireVine,
  ShelfHangingLights,
  ShelfPlankBar,
  ShelfAmbientMotes,
} from '../library/TactileShelf';
import { resolveShelfPlankArt } from '../library/shelfPlankArt';
import { SHELF_PLANK_FINISHES, useDiaryTheme } from '../../context/DiaryThemeContext';

function getGameId(item) {
  return String(item.id || item.rawgId || item.title);
}

export function HomeRecentActivity({
  books = [],
  games = [],
  sessions = [],
  loading = false,
}) {
  const { bookMap, gameMap } = useMemo(() => {
    const bMap = new Map();
    const gMap = new Map();
    (books || []).forEach((b) => {
      if (!b) return;
      const stableId = getBookStableId(b);
      if (stableId) bMap.set(String(stableId), b);
      if (b.id) bMap.set(String(b.id), b);
    });
    (games || []).forEach((g) => {
      if (!g) return;
      const gId = getGameId(g);
      if (gId) gMap.set(String(gId), g);
      if (g.id) gMap.set(String(g.id), g);
      if (g.rawgId) gMap.set(String(g.rawgId), g);
    });
    return { bookMap: bMap, gameMap: gMap };
  }, [books, games]);

  const recentItems = useMemo(() => {
    const daily = (sessions || [])
      .filter(
        (session) =>
          session.isDailySession !== false &&
          !/^bookmory_/i.test(session.id || '') &&
          session.source !== 'bookmory' &&
          Boolean(session.date || session.startedAt),
      )
      .slice()
      .sort((a, b) => Date.parse(b.startedAt || b.date) - Date.parse(a.startedAt || a.date));

    const live = [];
    const orphaned = [];
    for (const session of daily) {
      const resolved = resolveSessionMediaLink(session, {
        bookMap,
        gameMap,
        libraryLoaded: !loading,
      });
      if (resolved.isOrphan) {
        if (orphaned.length < 3) orphaned.push({ session, resolved });
      } else {
        live.push({ session, resolved });
        if (live.length >= 3) break;
      }
    }
    if (live.length >= 3) return live;
    return [...live, ...orphaned.slice(0, 3 - live.length)];
  }, [sessions, bookMap, gameMap, loading]);

  if (recentItems.length === 0) return null;

  return (
    <section className="mb-2" aria-labelledby="recent-heading">
      <div className="flex items-center justify-between mb-2.5">
        <h2 id="recent-heading" className="diary-font-head text-lg font-semibold">
          Recent activity
        </h2>
        <Link to="/app/calendar" className="text-xs font-bold min-h-[44px] inline-flex items-center" style={{ color: 'var(--t-accent)' }}>
          Calendar
        </Link>
      </div>
      <div className="diary-surface overflow-hidden">
        {recentItems.map(({ session, resolved }, index) => {
          const isBook = resolved.mediaType === 'book';
          const seconds = Number(session.activeSeconds ?? 0);
          const minutes = Number(session.durationMinutes ?? session.minutes ?? seconds / 60);
          const rowStyle = index > 0 ? { borderTop: '1px solid var(--t-line-color)' } : undefined;
          const rowContent = (
            <>
              <span
                className="w-10 h-10 rounded-xl grid place-items-center shrink-0"
                style={{ background: 'rgba(127, 110, 95, 0.16)', color: 'var(--t-accent)' }}
              >
                {isBook ? <BsBook aria-hidden="true" /> : <BsController aria-hidden="true" />}
              </span>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm font-semibold truncate">{resolved.title}</span>
                  {resolved.isOrphan && (
                    <span className="text-xs font-normal shrink-0" style={{ color: 'var(--t-muted)' }}>
                      (deleted)
                    </span>
                  )}
                </span>
                <span className="text-xs flex gap-1.5 items-center mt-0.5" style={{ color: 'var(--t-muted)' }}>
                  <BsClockHistory aria-hidden="true" />
                  {toLocalDateKey(session.date || session.startedAt)} ·{' '}
                  {Number.isFinite(minutes) && minutes > 0 ? formatDurationMinutes(minutes) : 'Logged'}
                </span>
              </span>
              {resolved.detailUrl && <BsArrowUpRight className="shrink-0 opacity-50" aria-hidden="true" />}
            </>
          );

          if (resolved.detailUrl) {
            return (
              <Link
                key={String(session.id || index)}
                to={resolved.detailUrl}
                className="diary-press flex items-center gap-3 p-3.5"
                style={rowStyle}
              >
                {rowContent}
              </Link>
            );
          }

          return (
            <div
              key={String(session.id || index)}
              className={`flex items-center gap-3 p-3.5${resolved.isOrphan ? ' opacity-65' : ''}`}
              style={rowStyle}
            >
              {rowContent}
            </div>
          );
        })}
      </div>
    </section>
  );
}

HomeRecentActivity.propTypes = {
  books: PropTypes.array,
  games: PropTypes.array,
  sessions: PropTypes.array,
  loading: PropTypes.bool,
};

export default function HomeHighlights({
  books,
  allBooks = [],
  allGames = [],
  games,
  sessions,
  loading,
  onRead,
  onPlay,
  onPeekBook,
  activeBookId = null,
  showRecentActivity = true,
}) {
  const { diaryTheme, shelfDecor, shelfConfig } = useDiaryTheme();
  const homeFinish = SHELF_PLANK_FINISHES[shelfConfig?.plankFinish] || SHELF_PLANK_FINISHES.brass;
  const homePlankArt = resolveShelfPlankArt(homeFinish.id, diaryTheme);
  const homePlankStyle = homeFinish.background
    ? { background: homeFinish.background, border: homeFinish.border || undefined }
    : undefined;
  const showHomePlant = Boolean(
    shelfDecor &&
      shelfConfig?.decorPlacement !== 'right' &&
      (!Array.isArray(shelfConfig?.props) || shelfConfig.props.includes('plant')),
  );
  const homeVineStyle = !shelfDecor
    ? 'off'
    : shelfConfig?.vineStyle || (shelfConfig?.hangingVines !== false ? 'wire' : 'off');
  const showHomeLights = Boolean(shelfDecor && shelfConfig?.hangingLights !== false);
  const homeSpineStyle = shelfConfig?.spineStyle || 'cover-wrap';
  const [failedHomeCovers, setFailedHomeCovers] = useState({});

  const previewSpines = useMemo(() => {
    const source = allBooks.length > 0 ? sortBooksBySeries(allBooks) : books;
    return source.slice(0, 10);
  }, [allBooks, books]);

  const activeIdx = useMemo(() => {
    if (!activeBookId) return -1;
    return previewSpines.findIndex((b) => String(getBookStableId(b)) === String(activeBookId));
  }, [previewSpines, activeBookId]);

  return (
    <>
      {/* 1. Continue Reading Horizontal Snap Carousel */}
      <section className="mb-7" aria-labelledby="reading-heading">
        <h2 id="reading-heading" className="sr-only">Continue reading</h2>
        {loading ? (
          <div className="diary-surface h-[176px] animate-pulse" aria-label="Loading your reading list" />
        ) : books.length > 0 ? (
          <div
            className={
              books.length === 1
                ? 'w-full'
                : 'flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0'
            }
            style={books.length > 1 ? { scrollSnapType: 'x mandatory', scrollbarWidth: 'none' } : undefined}
          >
            {books.map((book, idx) => {
              const id = getBookStableId(book);
              const total = Number(book.pages) || 0;
              const current = Math.max(0, Number(book.currentPage) || 0);
              const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : 0;
              return (
                <article
                  key={id}
                  className={`diary-surface diary-feature-entrance p-4 sm:p-5 flex gap-4 sm:gap-5 items-stretch ${
                    books.length === 1
                      ? 'w-full'
                      : 'shrink-0 w-[calc(100%-24px)] sm:w-[min(460px,88%)]'
                  }`}
                  style={books.length > 1 ? { scrollSnapAlign: 'start' } : undefined}
                >
                  <Link
                    to={`/app/books/${encodeURIComponent(id)}`}
                    className="diary-press shrink-0"
                    aria-label={`Open ${book.title}`}
                  >
                    <DiaryBookCover
                      book={book}
                      width={104}
                      height={154}
                      loading={idx === 0 ? 'eager' : 'lazy'}
                      fetchPriority={idx === 0 ? 'high' : undefined}
                      interactive
                    />
                  </Link>
                  <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                    <div>
                      <Link
                        to={`/app/books/${encodeURIComponent(id)}`}
                        className="diary-font-head font-semibold text-lg sm:text-xl leading-snug line-clamp-2"
                        style={{ color: 'var(--t-ink)' }}
                      >
                        {book.title}
                      </Link>
                      <p className="text-xs sm:text-sm mt-1 truncate" style={{ color: 'var(--t-muted)' }}>
                        {book.author || 'Unknown author'}
                      </p>
                    </div>
                    <div className="mt-3">
                      <div
                        className="h-2 rounded-full overflow-hidden"
                        style={{ background: 'rgba(127, 110, 95, 0.28)' }}
                        role="progressbar"
                        aria-label={`${book.title} reading progress`}
                        aria-valuenow={Math.round(ratio * 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            background: 'var(--t-accent)',
                            transformOrigin: 'left',
                            transform: `scaleX(${ratio})`,
                            transition: 'transform 700ms var(--t-ease-expo)',
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs diary-tabular mt-1.5 mb-3" style={{ color: 'var(--t-muted)' }}>
                        <span>{total > 0 ? `Page ${current} of ${total}` : `Page ${current}`}</span>
                        {total > 0 && <span className="font-semibold">{Math.round(ratio * 100)}%</span>}
                      </div>
                      <button
                        type="button"
                        onClick={() => onRead(book)}
                        className="diary-press w-full min-h-[44px] rounded-full font-bold text-sm inline-flex items-center justify-center gap-1.5"
                        style={{
                          background: 'var(--t-accent)',
                          color: 'var(--t-on-accent)',
                        }}
                      >
                        <BsPlayFill className="w-4 h-4" aria-hidden="true" />
                        Resume reading
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="diary-surface px-5 py-7 text-center">
            <BsBook className="w-7 h-7 mx-auto mb-2" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
            <p className="diary-font-head font-semibold text-base">Your next chapter starts here.</p>
            <p className="text-xs mt-1" style={{ color: 'var(--t-muted)' }}>
              Choose a book and mark it as Reading to see it right here.
            </p>
            <Link
              className="diary-press inline-flex items-center justify-center mt-4 min-h-[44px] px-5 rounded-full text-sm font-bold"
              style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
              to="/app/library/books?action=add"
            >
              Add a book
            </Link>
          </div>
        )}
      </section>

      {/* 2. Your Library Mini-Shelf Preview (tap spine to peek; link zooms into full Library) */}
      <section className="mb-8" aria-labelledby="home-shelf-heading">
        <div className="flex items-center justify-between gap-3 mb-2">
          <h2 id="home-shelf-heading" className="diary-font-head text-xl font-semibold">
            Your library
          </h2>
          <Link
            to="/app/library/books"
            className="diary-press text-sm font-bold min-h-[44px] inline-flex items-center gap-1 underline underline-offset-4"
            style={{ color: 'var(--t-ink)' }}
          >
            See all shelves
            <BsArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="relative -mx-4 sm:-mx-6 overflow-hidden rounded-[6px]">
          {/* Top cabinet crown cap */}
          <div
            aria-hidden="true"
            className="relative z-30 h-[12px] sm:h-[14px] w-full overflow-hidden"
            style={{ boxShadow: '0 6px 14px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,240,206,0.28)' }}
          >
            {homePlankArt?.src && (
              <img src={homePlankArt.src} alt="" decoding="async" className="block w-full h-full object-cover object-top" />
            )}
          </div>
          {/* Hanging vine & warm lights drape cleanly from the top cabinet crown */}
          <div className="relative z-20 mx-[14px] sm:mx-[18px]">
            {homeVineStyle === 'wire' && <ShelfHorizontalWireVine variant={0} />}
            {homeVineStyle === 'corners' && <ShelfHangingVineDecor side="right" variant={0} />}
            {showHomeLights && <ShelfHangingLights variant={0} />}
          </div>
          {/* Subtle recessed bookcase cabinet cavity & left/right wood side stiles */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0.08) 12%, transparent 28%, transparent 72%, rgba(0,0,0,0.08) 88%, rgba(0,0,0,0.48) 100%)',
            }}
          />
          {shelfDecor && <ShelfAmbientMotes count={5} />}
          {homePlankArt?.pillar && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[11px] sm:top-[13px] bottom-0 left-0 w-[14px] sm:w-[18px] z-30"
                style={{
                  backgroundImage: `url(${homePlankArt.pillar})`,
                  backgroundSize: '100% 320px',
                  backgroundRepeat: 'repeat-y',
                  boxShadow: '4px 0 12px rgba(0,0,0,0.55)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[11px] sm:top-[13px] bottom-0 right-0 w-[14px] sm:w-[18px] z-30"
                style={{
                  backgroundImage: `url(${homePlankArt.pillar})`,
                  backgroundSize: '100% 320px',
                  backgroundRepeat: 'repeat-y',
                  transform: 'scaleX(-1)',
                  boxShadow: '4px 0 12px rgba(0,0,0,0.55)',
                }}
              />
            </>
          )}
          <div>
          <div className="relative z-10 px-[18px] sm:px-[24px] pt-14 min-h-[224px] flex items-end gap-[2px] overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
            {showHomePlant && previewSpines.length > 0 && (
              <div className="pr-1 shrink-0 flex items-end">
                <ShelfPlantDecor compact />
              </div>
            )}
            {previewSpines.length > 0 ? (
              previewSpines.map((book, idx) => {
                const spine = getBookSpineStyle(book);
                const realSpine = resolveBookRealSpine(book);
                const coverUrl = resolveBookRealCover(book) || getBookCoverUrl(book, 'M');
                const hasRealSpine = Boolean(realSpine?.imageUrl);
                const useCoverArt =
                  !hasRealSpine &&
                  homeSpineStyle !== 'cloth' &&
                  Boolean(coverUrl) &&
                  !failedHomeCovers[coverUrl] &&
                  !hasImageFailed(coverUrl);
                const showTitle = !hasRealSpine && !(useCoverArt && homeSpineStyle === 'cover-clean');
                const content = (
                  <>
                    {hasRealSpine && (
                      <img
                        src={realSpine.imageUrl}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
                      />
                    )}
                    {useCoverArt && (
                      <>
                        <img
                          src={coverUrl}
                          alt=""
                          aria-hidden="true"
                          loading="lazy"
                          decoding="async"
                          onError={() => {
                            markImageFailed(coverUrl);
                            setFailedHomeCovers((prev) => ({ ...prev, [coverUrl]: true }));
                          }}
                          onLoad={(e) => {
                            if (e.currentTarget.naturalWidth <= 1 || e.currentTarget.naturalHeight <= 1) {
                              markImageFailed(coverUrl);
                              setFailedHomeCovers((prev) => ({ ...prev, [coverUrl]: true }));
                            }
                          }}
                          className="absolute inset-0 w-full h-full object-cover object-left pointer-events-none select-none"
                          style={
                            homeSpineStyle === 'cover-wrap'
                              ? { opacity: 0.34, transform: 'scale(1.22)' }
                              : undefined
                          }
                        />
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            background:
                              homeSpineStyle === 'cover-wrap'
                                ? 'linear-gradient(180deg, rgba(16,11,8,0.52) 0%, rgba(16,11,8,0.34) 30%, rgba(16,11,8,0.38) 72%, rgba(16,11,8,0.6) 100%)'
                                : 'linear-gradient(180deg, rgba(16,11,8,0.22) 0%, rgba(16,11,8,0.06) 50%, rgba(16,11,8,0.3) 100%)',
                          }}
                        />
                      </>
                    )}
                    {(hasRealSpine || useCoverArt) && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background: hasRealSpine
                            ? 'linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.16) 10%, rgba(0,0,0,0.06) 20%, transparent 50%, rgba(0,0,0,0.28) 100%)'
                            : 'linear-gradient(90deg, rgba(0,0,0,0.34) 0%, rgba(255,255,255,0.2) 10%, rgba(0,0,0,0.12) 22%, transparent 45%, rgba(0,0,0,0.08) 78%, rgba(0,0,0,0.4) 100%)',
                        }}
                      />
                    )}
                    {showTitle && (
                      <span
                        className="relative z-10 text-[11px] font-semibold whitespace-nowrap overflow-hidden text-ellipsis py-1.5"
                        style={{
                          writingMode: 'vertical-rl',
                          maxHeight: '100%',
                          fontFamily: spine.fontFamily,
                          textShadow: useCoverArt ? '0 1px 3px rgba(0,0,0,0.85)' : undefined,
                        }}
                      >
                        {book.title}
                      </span>
                    )}
                  </>
                );
                const sharedStyle = {
                  width: `${realSpine?.width || spine.width}px`,
                  height: `${realSpine?.height || spine.height}px`,
                  borderRadius: hasRealSpine ? '2px 2px 1px 1px' : '4px 4px 1px 1px',
                  background: hasRealSpine ? '#221710' : spine.background,
                  color: useCoverArt ? '#FFF8EC' : spine.ink,
                  boxShadow: hasRealSpine
                    ? 'inset -1.5px 0 2px rgba(0,0,0,0.3), inset 1px 0 1.5px rgba(255,255,255,0.16), 1px 0 3px rgba(0,0,0,0.34)'
                    : 'inset -4px 0 0 rgba(0,0,0,0.18), 2px 0 5px rgba(0,0,0,0.22)',
                  animationDelay: `${idx * 40}ms`,
                };
                const pullClass =
                  activeIdx >= 0
                    ? idx === activeIdx
                      ? ' diary-book-pulled'
                      : idx === activeIdx - 1
                        ? ' diary-book-neighbor-left'
                        : idx === activeIdx + 1
                          ? ' diary-book-neighbor-right'
                          : ''
                    : '';
                if (onPeekBook) {
                  return (
                    <button
                      type="button"
                      key={getBookStableId(book)}
                      onClick={() => onPeekBook(book)}
                      aria-label={`Quick peek ${book.title}`}
                      className={`diary-book-tactile diary-spine-enter${pullClass} relative shrink-0 flex items-center justify-center overflow-hidden`}
                      style={sharedStyle}
                    >
                      {content}
                    </button>
                  );
                }
                return (
                  <Link
                    key={getBookStableId(book)}
                    to="/app/library/books"
                    aria-label={`${book.title} — open full library shelves`}
                    className={`diary-book-tactile diary-spine-enter${pullClass} relative shrink-0 flex items-center justify-center overflow-hidden`}
                    style={sharedStyle}
                  >
                    {content}
                  </Link>
                );
              })
            ) : (
              <div className="w-full pb-4 text-center text-xs" style={{ color: 'var(--t-muted)' }}>
                Add books to watch your wooden shelf fill up.
              </div>
            )}
          </div>
          <div className="relative z-20 mx-[14px] sm:mx-[18px]">
            <ShelfPlankBar finish={homeFinish} plankStyle={homePlankStyle} fullBleed />
          </div>
          </div>
          {/* Solid bottom cabinet closing baseboard flush under the shelf */}
          <div
            aria-hidden="true"
            className="relative z-30 h-[8px] sm:h-[10px] w-full overflow-hidden"
            style={{ boxShadow: '0 6px 14px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,240,206,0.2)' }}
          >
            {homePlankArt?.src && (
              <img src={homePlankArt.src} alt="" decoding="async" className="block w-full h-full object-cover object-bottom" />
            )}
          </div>
        </div>
      </section>

      {/* 3. Continue Playing (Compact themed rail when active games exist) */}
      {games.length > 0 && (
        <section className="mb-8" aria-labelledby="playing-heading">
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <h2 id="playing-heading" className="diary-font-head text-lg font-semibold">
              Continue playing
            </h2>
            <Link
              to="/app/library/games"
              className="text-xs font-bold min-h-[44px] inline-flex items-center gap-1"
              style={{ color: 'var(--t-accent)' }}
            >
              My games <BsArrowUpRight aria-hidden="true" />
            </Link>
          </div>
          <div className="diary-game-rail">
            {games.map((game) => {
              const gId = getGameId(game);
              return (
                <div
                  key={gId}
                  className="diary-surface diary-card-interactive flex items-center gap-3 p-3 flex-[0_0_84%] sm:flex-[0_0_300px] max-w-[340px] min-w-0"
                >
                  <Link
                    to={`/app/games/${encodeURIComponent(gId)}`}
                    className="diary-press shrink-0 rounded-xl overflow-hidden block"
                  >
                    <DiaryGameCover game={game} width={56} height={78} compact className="rounded-xl" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/app/games/${encodeURIComponent(gId)}`}
                      className="diary-font-head font-semibold text-sm line-clamp-1"
                    >
                      {game.title}
                    </Link>
                    <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--t-muted)' }}>
                      {game.platform || 'Playing'}
                    </p>
                    <button
                      type="button"
                      onClick={() => onPlay(game)}
                      className="diary-press mt-2 min-h-[44px] inline-flex items-center gap-1.5 px-4 rounded-full font-bold text-xs"
                      style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
                    >
                      <BsPlayFill aria-hidden="true" /> Continue
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Compact Recent Activity */}
      {showRecentActivity && (
        <HomeRecentActivity
          books={allBooks.length > 0 ? allBooks : books}
          games={allGames.length > 0 ? allGames : games}
          sessions={sessions}
          loading={loading}
        />
      )}
    </>
  );
}

HomeHighlights.propTypes = {
  books: PropTypes.array.isRequired,
  allBooks: PropTypes.array,
  allGames: PropTypes.array,
  games: PropTypes.array.isRequired,
  sessions: PropTypes.array,
  loading: PropTypes.bool,
  onRead: PropTypes.func.isRequired,
  onPlay: PropTypes.func.isRequired,
  onPeekBook: PropTypes.func,
  activeBookId: PropTypes.string,
  showRecentActivity: PropTypes.bool,
};
