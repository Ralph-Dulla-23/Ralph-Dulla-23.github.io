import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { BsCheck2, BsGrid3X3Gap, BsLayoutThreeColumns, BsMagic, BsScissors } from 'react-icons/bs';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import { ShelfDecorPreview } from './TactileShelf';
import { resolveShelfPlankArt } from './shelfPlankArt';
import { getBookCoverUrl, getContrastingInk } from './bookSpinePalette';
import { extractDominantColorFromUrl } from '../../lib/imageTools';
import {
  SHELF_DECOR_PROPS,
  SHELF_PLANK_FINISHES,
  useDiaryTheme,
} from '../../context/DiaryThemeContext';

const SHELF_DECOR_COPY = Object.freeze({
  books: Object.freeze({
    title: 'Decorate your shelves',
    subtitle: 'Customize bookcase layout, wood finishes, and living shelf props.',
    styleHeading: 'Book spine covers',
    styleOptions: [
      { id: 'cover-wrap', label: 'Cover art', desc: 'Cover + title' },
      { id: 'cover-clean', label: 'Cover slice', desc: 'Art edge only' },
      { id: 'cloth', label: 'Bookcloth', desc: 'Classic cloth' },
    ],
    bookcaseLabel: 'Bookcase wrap',
    bookcaseDesc: 'Multi-plank stacked shelves with visible decor',
    carouselLabel: 'Scroll rows',
    carouselDesc: 'Compact single horizontal row per collection',
    dedupeTitle: 'Avoid duplicating Favorites in Finished',
    dedupeDesc: 'Keep your favorite books showcased once in the Favorites row.',
  }),
  games: Object.freeze({
    title: 'Game shelf decor',
    subtitle: 'Customize game cabinet layout, wood finishes, and living shelf props.',
    styleHeading: 'Game case display',
    styleOptions: [
      { id: 'cover-wrap', label: 'Case art', desc: 'Cover + title' },
      { id: 'cover-clean', label: 'Full art', desc: 'Art edge only' },
      { id: 'cloth', label: 'Minimalist case', desc: 'Clean studio case' },
    ],
    bookcaseLabel: 'Cabinet wrap',
    bookcaseDesc: 'Multi-row game shelves with visible decor',
    carouselLabel: 'Scroll rows',
    carouselDesc: 'Compact single horizontal row per collection',
    dedupeTitle: 'Keep favorite games in Favorites only',
    dedupeDesc: 'Keep your favorite games showcased once in the Favorites row.',
  }),
});

const GAME_PROP_COPY = Object.freeze({
  stack: { label: 'Case stack', description: 'Horizontal stack of your game titles' },
  clock: { label: 'Shelf counter', description: 'Matte slate desk game counter' },
  lamp: { label: 'Cabinet lamp', description: 'Antique brass pleated table lamp' },
  booktree: { label: 'Collector stack', description: 'Tiered collector case pyramid' },
  cat: { label: 'Shelf cat', description: 'Sleeping watercolor tabby cat' },
});

export function ShelfDecorStudioSheet({
  isOpen,
  onClose,
  mediaType = 'books',
  books = [],
  onBatchUpdateSpines,
  onOpenShelfSlicer,
}) {
  const { diaryTheme, shelfDecor, setShelfDecor, shelfConfig, updateShelfConfig } = useDiaryTheme();
  const [matchingAll, setMatchingAll] = useState(false);
  const [matchStatus, setMatchStatus] = useState('');
  const isGames = mediaType === 'games';
  const copy = isGames ? SHELF_DECOR_COPY.games : SHELF_DECOR_COPY.books;

  const handleBatchMatchCovers = async () => {
    if (matchingAll || !onBatchUpdateSpines || !books.length) return;
    setMatchingAll(true);
    setMatchStatus('');
    try {
      const candidates = books.filter((b) => Boolean(getBookCoverUrl(b, 'M')) && !b?.spine?.imageUrl);
      if (candidates.length === 0) {
        setMatchStatus('No books with covers found to sample.');
        return;
      }
      const updates = [];
      let blocked = 0;
      for (let i = 0; i < candidates.length; i += 1) {
        const book = candidates[i];
        setMatchStatus(`Sampling ${i + 1} / ${candidates.length}...`);
        const hex = await extractDominantColorFromUrl(getBookCoverUrl(book, 'M'));
        if (hex) {
          const ink = getContrastingInk(hex);
          updates.push({
            book,
            spine: {
              ...(book.spine && typeof book.spine === 'object' ? book.spine : {}),
              bg: hex,
              ink,
              extractedBg: hex,
              extractedInk: ink,
            },
          });
        } else {
          blocked += 1;
        }
      }
      if (updates.length > 0) {
        await onBatchUpdateSpines(updates);
        setMatchStatus(
          `Matched ${updates.length} ${updates.length === 1 ? 'book' : 'books'} to cover colors.${blocked > 0 ? ` (${blocked} host-restricted)` : ''}`,
        );
      } else {
        setMatchStatus('External cover hosts blocked color sampling. Use Cover art spines above to display real covers directly.');
      }
    } catch (err) {
      setMatchStatus(err?.message || 'Batch color matching failed.');
    } finally {
      setMatchingAll(false);
    }
  };

  const toggleProp = (propId) => {
    const exists = shelfConfig.props.includes(propId);
    const nextProps = exists
      ? shelfConfig.props.filter((p) => p !== propId)
      : [...shelfConfig.props, propId];
    updateShelfConfig({ props: nextProps });
    if (nextProps.length > 0 && !shelfDecor) setShelfDecor(true);
  };

  return (
    <DiarySheetModal
      isOpen={isOpen}
      onClose={onClose}
      title={copy.title}
      subtitle={copy.subtitle}
      maxWidth={480}
    >
      <div className="space-y-5">
        {/* Book Spine / Game Case Display & Batch Spine Tools */}
        <div className="space-y-2.5">
          <span className="block text-xs font-bold" style={{ color: 'var(--t-paper-muted)' }}>
            {copy.styleHeading}
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {copy.styleOptions.map((opt) => {
              const active = (shelfConfig.spineStyle || 'cover-wrap') === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateShelfConfig({ spineStyle: opt.id })}
                  className="diary-press p-2.5 rounded-2xl text-left flex flex-col gap-0.5"
                  style={{
                    background: active ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.1)',
                    color: active ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                    border: active ? '1.5px solid transparent' : '1px solid var(--t-line-color)',
                  }}
                >
                  <span className="text-xs font-bold leading-tight">{opt.label}</span>
                  <span className="text-[10px] opacity-80 leading-tight">{opt.desc}</span>
                </button>
              );
            })}
          </div>

          {(onOpenShelfSlicer || onBatchUpdateSpines) && (
            <div className="flex flex-wrap gap-2 pt-0.5">
              {onOpenShelfSlicer && (
                <button
                  type="button"
                  onClick={onOpenShelfSlicer}
                  className="diary-press flex-1 min-w-[165px] min-h-[40px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  style={{
                    background: 'rgba(127, 110, 95, 0.14)',
                    color: 'var(--t-paper-ink)',
                    border: '1px solid var(--t-line-color)',
                  }}
                >
                  <BsScissors className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Slice shelf photo
                </button>
              )}
              {onBatchUpdateSpines && (
                <button
                  type="button"
                  disabled={matchingAll || books.length === 0}
                  onClick={handleBatchMatchCovers}
                  className="diary-press flex-1 min-w-[165px] min-h-[40px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45"
                  style={{
                    background: 'rgba(127, 110, 95, 0.14)',
                    color: 'var(--t-paper-ink)',
                    border: '1px solid var(--t-line-color)',
                  }}
                >
                  <BsMagic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {matchingAll ? 'Matching...' : 'Match cloth colors'}
                </button>
              )}
            </div>
          )}

          {matchStatus && (
            <p className="text-[11px] font-medium px-1" style={{ color: 'var(--t-paper-muted)' }}>
              {matchStatus}
            </p>
          )}
        </div>

        {/* Bookcase Layout */}
        <div>
          <span className="block text-xs font-bold mb-2" style={{ color: 'var(--t-paper-muted)' }}>
            Shelf layout
          </span>
          <div className="grid grid-cols-2 gap-2">
            {[
              {
                id: 'bookcase',
                label: copy.bookcaseLabel,
                desc: copy.bookcaseDesc,
                Icon: BsGrid3X3Gap,
              },
              {
                id: 'carousel',
                label: copy.carouselLabel,
                desc: copy.carouselDesc,
                Icon: BsLayoutThreeColumns,
              },
            ].map((option) => {
              const { id, label, desc } = option;
              const LayoutIcon = option.Icon;
              const active = shelfConfig.layout === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => updateShelfConfig({ layout: id })}
                  className="diary-press p-3 rounded-2xl text-left flex flex-col gap-1"
                  style={{
                    background: active ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.1)',
                    color: active ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                    border: active ? '1.5px solid transparent' : '1px solid var(--t-line-color)',
                  }}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                    <LayoutIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    {label}
                  </span>
                  <span className="text-[11px] opacity-80 leading-snug">{desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Wood / Plank Finish */}
        <div>
          <span className="block text-xs font-bold mb-2" style={{ color: 'var(--t-paper-muted)' }}>
            Shelf plank finish
          </span>
          <div className="grid grid-cols-3 gap-2">
            {Object.values(SHELF_PLANK_FINISHES).map((finish) => {
              const active = shelfConfig.plankFinish === finish.id;
              const plankArt = resolveShelfPlankArt(finish.id, diaryTheme);
              return (
                <button
                  key={finish.id}
                  type="button"
                  onClick={() => updateShelfConfig({ plankFinish: finish.id })}
                  className="diary-press p-2.5 rounded-2xl text-left space-y-2"
                  style={{
                    background: 'rgba(127, 110, 95, 0.08)',
                    border: active ? '2px solid var(--t-paper-accent)' : '1px solid var(--t-line-color)',
                    color: 'var(--t-paper-ink)',
                  }}
                >
                  <div
                    className="h-5 w-full rounded overflow-hidden shadow-sm"
                    style={{ background: finish.preview, border: finish.border || '1px solid rgba(0,0,0,0.16)' }}
                  >
                    {plankArt?.src && (
                      <img
                        src={plankArt.src}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        decoding="async"
                        className={`block w-full h-full ${plankArt.fit === 'fill' ? 'object-fill' : 'object-cover'}`}
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold truncate">{finish.label}</span>
                    {active && <BsCheck2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-paper-accent)' }} />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Master Decor Switch + Props Catalog */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="block text-xs font-bold" style={{ color: 'var(--t-paper-ink)' }}>
                Living shelf props
              </span>
              <span className="text-[11px]" style={{ color: 'var(--t-paper-muted)' }}>
                Anchored cleanly on your shelves so they never vanish off-screen.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={shelfDecor}
              aria-label="Toggle living shelf props"
              onClick={() => setShelfDecor(!shelfDecor)}
              className="diary-press shrink-0 h-9 w-14 rounded-full p-1 inline-flex items-center transition-colors"
              style={{ background: shelfDecor ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.28)' }}
            >
              <span
                className="block w-7 h-7 rounded-full transition-transform"
                style={{
                  background: shelfDecor ? 'var(--t-paper-on-accent)' : 'var(--t-paper)',
                  transform: shelfDecor ? 'translateX(20px)' : 'translateX(0)',
                }}
              />
            </button>
          </div>

          {/* Hanging Shelf Vines Style */}
          <div
            className={`p-3 rounded-2xl space-y-2 transition-opacity ${
              shelfDecor ? 'opacity-100' : 'opacity-45'
            }`}
            style={{ background: 'rgba(127, 110, 95, 0.08)', border: '1px solid var(--t-line-color)' }}
          >
            <div className="min-w-0">
              <span className="block text-xs font-bold" style={{ color: 'var(--t-paper-ink)' }}>
                Hanging shelf vines
              </span>
              <span className="text-[11px]" style={{ color: 'var(--t-paper-muted)' }}>
                Choose creeping horizontal wire vines or corner cascades beneath each plank.
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'wire', label: 'Wire vine' },
                { id: 'corners', label: 'Corners' },
                { id: 'off', label: 'Off' },
              ].map((opt) => {
                const currentStyle = shelfConfig.vineStyle || (shelfConfig.hangingVines ? 'wire' : 'off');
                const active = currentStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      updateShelfConfig({ vineStyle: opt.id, hangingVines: opt.id !== 'off' });
                      if (opt.id !== 'off' && !shelfDecor) setShelfDecor(true);
                    }}
                    className="diary-press min-h-[36px] px-2.5 rounded-xl text-xs font-bold"
                    style={{
                      background: active ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.12)',
                      color: active ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hanging Shelf Lights Toggle */}
          <div
            className={`flex items-center justify-between gap-3 p-3 rounded-2xl transition-opacity ${
              shelfDecor ? 'opacity-100' : 'opacity-45'
            }`}
            style={{ background: 'rgba(127, 110, 95, 0.08)', border: '1px solid var(--t-line-color)' }}
          >
            <div className="min-w-0">
              <span className="block text-xs font-bold" style={{ color: 'var(--t-paper-ink)' }}>
                Hanging shelf lights
              </span>
              <span className="text-[11px]" style={{ color: 'var(--t-paper-muted)' }}>
                Warm draped Edison fairy bulbs glowing beneath your shelves.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(shelfConfig.hangingLights)}
              aria-label="Toggle hanging shelf lights"
              onClick={() => {
                const next = !shelfConfig.hangingLights;
                updateShelfConfig({ hangingLights: next });
                if (next && !shelfDecor) setShelfDecor(true);
              }}
              className="diary-press shrink-0 h-8 w-12 rounded-full p-1 inline-flex items-center transition-colors"
              style={{
                background: shelfConfig.hangingLights ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.28)',
              }}
            >
              <span
                className="block w-6 h-6 rounded-full transition-transform"
                style={{
                  background: shelfConfig.hangingLights ? 'var(--t-paper-on-accent)' : 'var(--t-paper)',
                  transform: shelfConfig.hangingLights ? 'translateX(16px)' : 'translateX(0)',
                }}
              />
            </button>
          </div>

          {/* Prop Placement Balance (Left / Right / Balanced) */}
          <div className={`space-y-1.5 transition-opacity ${shelfDecor ? 'opacity-100' : 'opacity-45'}`}>
            <span className="block text-[11px] font-bold" style={{ color: 'var(--t-paper-muted)' }}>
              Decor placement
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'alternating', label: 'Balanced L/R' },
                { id: 'left', label: 'Left edge' },
                { id: 'right', label: 'Right edge' },
              ].map((pos) => {
                const active = (shelfConfig.decorPlacement || 'alternating') === pos.id;
                return (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => updateShelfConfig({ decorPlacement: pos.id })}
                    aria-pressed={active}
                    className="diary-press min-h-[36px] px-2.5 rounded-xl text-xs font-bold"
                    style={{
                      background: active ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.1)',
                      color: active ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                    }}
                  >
                    {pos.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className={`grid grid-cols-2 gap-2 transition-opacity ${shelfDecor ? 'opacity-100' : 'opacity-45'}`}>
            {SHELF_DECOR_PROPS.map((prop) => {
              const enabled = shelfConfig.props.includes(prop.id);
              const propCopy = isGames && GAME_PROP_COPY[prop.id] ? GAME_PROP_COPY[prop.id] : prop;
              return (
                <button
                  key={prop.id}
                  type="button"
                  onClick={() => toggleProp(prop.id)}
                  aria-pressed={enabled}
                  className="diary-press min-h-[54px] px-2.5 py-2 rounded-2xl flex items-center gap-2.5 text-left"
                  style={{
                    background: enabled ? 'rgba(127, 110, 95, 0.16)' : 'rgba(127, 110, 95, 0.06)',
                    border: enabled ? '1.5px solid var(--t-paper-accent)' : '1px solid var(--t-line-color)',
                    color: 'var(--t-paper-ink)',
                  }}
                >
                  <span
                    className="w-9 h-9 rounded-xl shrink-0 inline-flex items-center justify-center"
                    style={{ background: 'rgba(127, 110, 95, 0.1)' }}
                  >
                    <ShelfDecorPreview propId={prop.id} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold leading-tight truncate">{propCopy.label}</p>
                    <p className="text-[10px] leading-snug line-clamp-1 mt-0.5" style={{ color: 'var(--t-paper-muted)' }}>
                      {propCopy.description}
                    </p>
                  </div>
                  <span
                    className="w-5 h-5 rounded-full shrink-0 inline-flex items-center justify-center"
                    style={{
                      background: enabled ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.2)',
                      color: enabled ? 'var(--t-paper-on-accent)' : 'transparent',
                    }}
                  >
                    <BsCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Favorites Row Deduplication */}
        <label
          className="flex items-center justify-between gap-3 p-3.5 rounded-2xl cursor-pointer"
          style={{ background: 'rgba(127, 110, 95, 0.08)', border: '1px solid var(--t-line-color)' }}
        >
          <span className="min-w-0">
            <span className="block text-xs font-bold">{copy.dedupeTitle}</span>
            <span className="block text-[11px]" style={{ color: 'var(--t-paper-muted)' }}>
              {copy.dedupeDesc}
            </span>
          </span>
          <input
            type="checkbox"
            checked={shelfConfig.dedupeFavorites}
            onChange={(e) => updateShelfConfig({ dedupeFavorites: e.target.checked })}
            className="w-4 h-4 shrink-0"
          />
        </label>
      </div>
    </DiarySheetModal>
  );
}

ShelfDecorStudioSheet.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  mediaType: PropTypes.oneOf(['books', 'games']),
  books: PropTypes.array,
  onBatchUpdateSpines: PropTypes.func,
  onOpenShelfSlicer: PropTypes.func,
};

export default ShelfDecorStudioSheet;
