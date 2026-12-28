import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BsBook, BsController } from 'react-icons/bs';

/**
 * Compact segmented control switching between Books and Games library views.
 * Synchronizes deterministically with location.pathname.
 */
export default function LibrarySegmentedSwitch() {
  const location = useLocation();
  const isGames = location.pathname.includes('/library/games') || location.pathname.includes('/app/games');
  const isBooks = !isGames;

  return (
    <div
      className="inline-flex items-center p-1 rounded-full shrink-0"
      role="tablist"
      aria-label="Library media type switch"
      style={{
        background: 'var(--t-surface)',
        border: 'var(--t-line)',
      }}
    >
      <Link
        to="/app/library/books"
        role="tab"
        aria-selected={isBooks}
        className="diary-press min-h-[44px] px-3 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
        style={{
          background: isBooks ? 'var(--t-accent)' : 'transparent',
          color: isBooks ? 'var(--t-on-accent)' : 'var(--t-muted)',
        }}
      >
        <BsBook className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Books</span>
      </Link>

      <Link
        to="/app/library/games"
        role="tab"
        aria-selected={isGames}
        className="diary-press min-h-[44px] px-3 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
        style={{
          background: isGames ? 'var(--t-accent)' : 'transparent',
          color: isGames ? 'var(--t-on-accent)' : 'var(--t-muted)',
        }}
      >
        <BsController className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Games</span>
      </Link>
    </div>
  );
}
