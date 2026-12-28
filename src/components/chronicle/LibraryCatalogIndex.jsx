import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { getBookSpineStyle } from '../library/bookSpinePalette';

const INDEX_TABS = [
  {
    id: 'authors',
    label: 'Top Authors',
    empty: 'Add author names to books in your library to build your author index.',
  },
  {
    id: 'genres',
    label: 'Top Genres',
    empty: 'Add genres or tags to your books to map out your reading neighborhoods.',
  },
  {
    id: 'publishers',
    label: 'Top Publishers',
    empty: "Add publisher details in any book's Edition & dates drawer or import from Bookmory.",
  },
];

/**
 * Hairline-ruled editorial catalog index (Top Authors, Top Genres, Top Publishers).
 * Each entry shows an italic serif rank (01, 02...), name, miniature vertical cloth book-spine pips,
 * and right-aligned tabular counts.
 */
export function LibraryCatalogIndex({
  topAuthors = [],
  topGenres = [],
  topPublishers = [],
  defaultTab = 'authors',
  title = 'Library catalog index',
}) {
  const [activeTab, setActiveTab] = useState(defaultTab);

  const rowsByTab = {
    authors: topAuthors,
    genres: topGenres,
    publishers: topPublishers,
  };

  const currentTabMeta = INDEX_TABS.find((t) => t.id === activeTab) || INDEX_TABS[0];
  const rows = rowsByTab[currentTabMeta.id] || [];

  return (
    <section className="diary-surface p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 mb-3">
        <h3 className="diary-font-head text-base font-semibold">{title}</h3>

        {/* Clean underline tabs */}
        <div
          className="flex gap-4 overflow-x-auto"
          role="tablist"
          aria-label="Library catalog categories"
          style={{ borderBottom: '1px solid var(--t-line-color)', scrollbarWidth: 'none' }}
        >
          {INDEX_TABS.map((tab) => {
            const selected = tab.id === currentTabMeta.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className="pb-2 min-h-[40px] text-xs font-bold shrink-0 transition-colors"
                style={{
                  borderBottom: selected ? '2px solid var(--t-accent)' : '2px solid transparent',
                  color: selected ? 'var(--t-ink)' : 'var(--t-muted)',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="py-3 text-xs leading-5" style={{ color: 'var(--t-muted)' }}>
          {currentTabMeta.empty}
        </p>
      ) : (
        <ol className="divide-y" style={{ borderColor: 'var(--t-line-color)' }}>
          {rows.map((row, idx) => {
            const rankStr = String(idx + 1).padStart(2, '0');
            const samples = Array.isArray(row.sampleBooks) ? row.sampleBooks : [];
            const pipCount = Math.min(8, Math.max(1, Number(row.count) || samples.length));
            const pipColors = Array.from({ length: pipCount }, (_, pIdx) => {
              const sampleBook = samples[pIdx % Math.max(1, samples.length)] || { title: `${row.name}-${pIdx}` };
              return getBookSpineStyle(sampleBook).bg;
            });
            const bookWord = row.count === 1 ? 'book' : 'books';
            const pagesText = row.totalPages > 0 ? ` · ${Number(row.totalPages).toLocaleString()}p` : '';

            return (
              <li
                key={row.name}
                className="py-2.5 flex items-center justify-between gap-3"
                style={{ borderColor: 'var(--t-line-color)' }}
              >
                <div className="min-w-0 flex items-center gap-2.5 flex-1">
                  <span
                    className="diary-font-head italic text-xs w-5 shrink-0 diary-tabular"
                    style={{ color: 'var(--t-muted)' }}
                  >
                    {rankStr}
                  </span>
                  <span className="text-sm font-semibold truncate">{row.name}</span>
                  {/* Miniature vertical book-spine pips */}
                  <span className="hidden xs:inline-flex sm:inline-flex items-center gap-[2px] shrink-0" aria-hidden="true">
                    {pipColors.map((bg, pIdx) => (
                      <span
                        key={pIdx}
                        className="inline-block w-[4px] h-[14px] rounded-[1px]"
                        style={{
                          background: bg,
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
                        }}
                      />
                    ))}
                  </span>
                </div>

                <span
                  className="shrink-0 text-xs font-semibold diary-tabular"
                  style={{ color: 'var(--t-muted)' }}
                >
                  {row.count} {bookWord}{pagesText}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

LibraryCatalogIndex.propTypes = {
  topAuthors: PropTypes.arrayOf(
    PropTypes.shape({
      name: PropTypes.string.isRequired,
      count: PropTypes.number.isRequired,
      finishedCount: PropTypes.number,
      totalPages: PropTypes.number,
      sampleBooks: PropTypes.array,
    }),
  ),
  topGenres: PropTypes.array,
  topPublishers: PropTypes.array,
  defaultTab: PropTypes.oneOf(['authors', 'genres', 'publishers']),
  title: PropTypes.string,
};

export default LibraryCatalogIndex;
