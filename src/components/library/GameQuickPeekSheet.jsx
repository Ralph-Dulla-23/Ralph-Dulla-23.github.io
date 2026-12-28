import React from 'react';
import PropTypes from 'prop-types';
import { Link } from 'react-router-dom';
import {
  BsPlayFill,
  BsPencil,
  BsTrash,
  BsArrowUpRight,
  BsStarFill,
  BsHeartFill,
  BsClock,
  BsX,
} from 'react-icons/bs';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import { DiaryGameCover } from '../ui/DiaryGameCover';
import { useTimer } from '../../context/TimerContext';

function getGameStableId(game) {
  return String(game.id || game.rawgId || game.title);
}

export function GameQuickPeekSheet({ game, isOpen, onClose, onStartPlaying, onEdit, onDelete }) {
  const { activeTimer } = useTimer();
  if (!game) return null;

  const id = getGameStableId(game);
  const gameStatus = game.status || (game.finishedOn ? 'finished' : 'playing');
  const hoursPlayed = Number(game.hoursPlayed) || 0;
  const isCurrentTimer = Boolean(
    activeTimer &&
      activeTimer.mediaType === 'game' &&
      String(activeTimer.itemId) === String(id) &&
      ['running', 'paused'].includes(activeTimer.state),
  );

  const statusText =
    gameStatus === 'finished'
      ? `Finished${game.finishedOn ? ` · ${game.finishedOn}` : ''}`
      : gameStatus === 'playing'
        ? 'Currently playing'
        : gameStatus === 'replaying'
          ? 'Replaying'
          : gameStatus === 'paused'
            ? 'Paused'
            : gameStatus === 'dropped'
              ? 'Dropped'
              : 'In backlog';

  return (
    <DiarySheetModal
      isOpen={isOpen}
      onClose={onClose}
      hideHeader
      ariaLabel={game.title}
      maxWidth={460}
      zIndex={320}
    >
      <div className="pt-1 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${game.title} quick peek`}
          className="diary-press absolute top-0 right-0 min-w-[44px] min-h-[44px] rounded-2xl inline-flex items-center justify-center"
          style={{
            background: 'var(--t-sheet-item-bg)',
            color: 'var(--t-sheet-ink)',
            border: '1px solid var(--t-sheet-border)',
          }}
        >
          <BsX className="w-6 h-6" aria-hidden="true" />
        </button>

        <div className="flex gap-4 pr-12">
          <div className="diary-cover-open shrink-0">
            <DiaryGameCover
              game={game}
              width={112}
              height={152}
              loading="eager"
              className="rounded-xl shadow-md"
            />
          </div>

          <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
            <div>
              <h2 className="diary-font-head font-semibold text-xl leading-snug line-clamp-3">
                {game.title}
              </h2>
              <p className="text-sm mt-1 truncate flex items-center gap-1.5" style={{ color: 'var(--t-paper-muted)' }}>
                <span className="truncate">{game.platform || 'General'}</span>
                {hoursPlayed > 0 && (
                  <>
                    <span aria-hidden="true">&middot;</span>
                    <span className="inline-flex items-center gap-1 shrink-0 diary-tabular">
                      <BsClock className="w-3 h-3" aria-hidden="true" />
                      {hoursPlayed}h
                    </span>
                  </>
                )}
              </p>

              <p
                className="text-xs font-semibold mt-3 diary-tabular flex items-center gap-1.5"
                style={{ color: 'var(--t-paper-ink)' }}
              >
                {gameStatus === 'finished' && (
                  <span
                    aria-hidden="true"
                    className="diary-wax-seal-stamp inline-flex items-center justify-center w-[18px] h-[18px] rounded-full shrink-0"
                    style={{
                      background:
                        'radial-gradient(circle at 35% 30%, #e7b865 0%, #c17c3a 58%, #8f4722 100%)',
                      color: '#fff6e3',
                      boxShadow:
                        'inset 0 1px 1px rgba(255, 245, 215, 0.55), inset 0 -1px 2px rgba(66, 26, 10, 0.55), 0 1px 2px rgba(0, 0, 0, 0.28)',
                      border: '1px solid rgba(255, 234, 188, 0.35)',
                    }}
                  >
                    <BsStarFill className="w-2.5 h-2.5" />
                  </span>
                )}
                <span>{statusText}</span>
              </p>

              <div className="flex flex-wrap items-center gap-2 mt-1.5">
                {Number(game.rating) > 0 && (
                  <span
                    className="text-xs font-bold inline-flex items-center gap-1 diary-tabular"
                    style={{ color: 'var(--t-paper-accent)' }}
                  >
                    <BsStarFill className="w-3 h-3" style={{ color: 'var(--t-star)' }} aria-hidden="true" />
                    Rated {game.rating} / 10
                  </span>
                )}
                {game.favorite && (
                  <span
                    className="text-xs font-bold inline-flex items-center gap-1"
                    style={{ color: 'var(--t-favorite)' }}
                  >
                    <BsHeartFill className="w-3 h-3" aria-hidden="true" />
                    Favorite
                  </span>
                )}
              </div>

              {Array.isArray(game.customShelves) && game.customShelves.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {game.customShelves.slice(0, 3).map((shelf) => (
                    <span
                      key={shelf}
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                      style={{ background: 'var(--t-chip-bg)', color: 'var(--t-paper-ink)' }}
                    >
                      {shelf}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onClose();
            onStartPlaying(game);
          }}
          className="diary-press mt-5 w-full min-h-[50px] rounded-full font-bold text-base inline-flex items-center justify-center gap-2"
          style={{
            background: 'var(--t-paper-accent)',
            color: 'var(--t-paper-on-accent)',
          }}
        >
          <BsPlayFill className="w-5 h-5" aria-hidden="true" />
          {isCurrentTimer
            ? activeTimer.state === 'paused'
              ? 'Resume play timer'
              : 'Open active timer'
            : 'Start playing'}
        </button>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <Link
            to={`/app/games/${encodeURIComponent(id)}`}
            onClick={onClose}
            className="diary-press min-h-[44px] rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1"
            style={{
              background: 'var(--t-sheet-item-bg)',
              color: 'var(--t-sheet-ink)',
              border: '1px solid var(--t-sheet-border)',
            }}
          >
            Details <BsArrowUpRight aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(game);
            }}
            className="diary-press min-h-[44px] rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style={{
              background: 'var(--t-sheet-item-bg)',
              color: 'var(--t-sheet-ink)',
              border: '1px solid var(--t-sheet-border)',
            }}
          >
            <BsPencil className="w-3.5 h-3.5" aria-hidden="true" /> Edit
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onDelete(id);
            }}
            className="diary-press min-h-[44px] rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
            style={{
              background: 'var(--t-danger-bg)',
              color: 'var(--t-danger-paper)',
              border: '1px solid var(--t-danger-border)',
            }}
          >
            <BsTrash className="w-3.5 h-3.5" aria-hidden="true" /> Delete
          </button>
        </div>
      </div>
    </DiarySheetModal>
  );
}

GameQuickPeekSheet.propTypes = {
  game: PropTypes.object,
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onStartPlaying: PropTypes.func.isRequired,
  onEdit: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
};

export default GameQuickPeekSheet;
