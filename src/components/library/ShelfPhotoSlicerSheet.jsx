import React, { useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { BsUpload, BsPlusLg, BsDashLg, BsCheck2, BsScissors } from 'react-icons/bs';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import DiarySelect from '../ui/DiarySelect';
import { getBookStableId } from './bookSpinePalette';
import { cropImageRegionToDataUrl, readImageFileToSource } from '../../lib/imageTools';
import { recordClientError } from '../../lib/errorTelemetry';

function buildEvenDividers(bookCount, start = 0.04, end = 0.96) {
  const count = Math.max(2, Math.min(12, bookCount));
  const step = (end - start) / count;
  return Array.from({ length: count + 1 }, (_, i) => Number((start + i * step).toFixed(4)));
}

export function ShelfPhotoSlicerSheet({ isOpen, onClose, books = [], onApplyBatchSpines }) {
  const fileInputRef = useRef(null);
  const stageRef = useRef(null);

  const [photo, setPhoto] = useState(null); // { dataUrl, width, height }
  const [orientation, setOrientation] = useState('vertical'); // 'vertical' (standing shelf) | 'horizontal' (stacked pile -> auto rotate 90° CW)
  const [dividers, setDividers] = useState(() => buildEvenDividers(5));
  const [edgeStart, setEdgeStart] = useState(0.06); // topTrim (vertical) or leftTrim (horizontal)
  const [edgeEnd, setEdgeEnd] = useState(0.94); // bottomTrim (vertical) or rightTrim (horizontal)
  const [activeHandle, setActiveHandle] = useState(null);
  const [assignments, setAssignments] = useState({}); // { sliceIndex: bookId }
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isHorizontalStack = orientation === 'horizontal';

  const slices = useMemo(() => {
    const out = [];
    for (let i = 0; i < dividers.length - 1; i += 1) {
      const a = dividers[i];
      const span = Math.max(0.02, dividers[i + 1] - a);
      const trimSpan = Math.max(0.1, edgeEnd - edgeStart);
      if (isHorizontalStack) {
        out.push({
          index: i,
          x: edgeStart,
          y: a,
          width: trimSpan,
          height: span,
        });
      } else {
        out.push({
          index: i,
          x: a,
          y: edgeStart,
          width: span,
          height: trimSpan,
        });
      }
    }
    return out;
  }, [dividers, edgeStart, edgeEnd, isHorizontalStack]);

  const bookOptions = useMemo(() => {
    const sorted = books
      .slice()
      .sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
    return [
      { value: '', label: 'Skip this slice' },
      ...sorted.map((b) => ({
        value: getBookStableId(b),
        label: `${b.title}${b.author ? ` · ${b.author}` : ''}`,
      })),
    ];
  }, [books]);

  const assignedCount = useMemo(
    () => slices.filter((s) => Boolean(assignments[s.index])).length,
    [slices, assignments],
  );

  const handleUploadShelfPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setErrorMsg('');
    try {
      const loaded = await readImageFileToSource(file);
      setPhoto(loaded);
      setDividers(buildEvenDividers(5, isHorizontalStack ? 0.16 : 0.04, isHorizontalStack ? 0.88 : 0.96));
      setEdgeStart(0.04);
      setEdgeEnd(0.96);
      setAssignments({});
    } catch (err) {
      recordClientError('ShelfPhotoSlicerSheet.uploadPhoto', err);
      setErrorMsg(err?.message || 'Could not load shelf photo.');
    }
  };

  const handleSwitchOrientation = (nextMode) => {
    if (nextMode === orientation) return;
    setOrientation(nextMode);
    const count = Math.max(2, dividers.length - 1);
    setDividers(buildEvenDividers(count, nextMode === 'horizontal' ? 0.16 : 0.04, nextMode === 'horizontal' ? 0.88 : 0.96));
    setEdgeStart(0.04);
    setEdgeEnd(0.96);
  };

  const handleDividerMove = (e) => {
    if (activeHandle === null || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rawPos = isHorizontalStack
      ? (e.clientY - rect.top) / rect.height
      : (e.clientX - rect.left) / rect.width;
    const clamped = Math.max(0.01, Math.min(0.99, rawPos));
    setDividers((prev) => {
      const next = [...prev];
      const minV = activeHandle === 0 ? 0.01 : prev[activeHandle - 1] + 0.03;
      const maxV = activeHandle === prev.length - 1 ? 0.99 : prev[activeHandle + 1] - 0.03;
      next[activeHandle] = Math.max(minV, Math.min(maxV, clamped));
      return next;
    });
  };

  const handleSetSliceCount = (delta) => {
    const currentCount = dividers.length - 1;
    const nextCount = Math.max(2, Math.min(12, currentCount + delta));
    setDividers(buildEvenDividers(nextCount, dividers[0], dividers[dividers.length - 1]));
    setAssignments((prev) => {
      const cleaned = {};
      for (let i = 0; i < nextCount; i += 1) {
        if (prev[i]) cleaned[i] = prev[i];
      }
      return cleaned;
    });
  };

  const handleSaveSlices = async () => {
    if (!photo || assignedCount === 0 || saving) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const bookLookup = new Map(books.map((b) => [getBookStableId(b), b]));
      const updates = [];
      for (const slice of slices) {
        const targetId = assignments[slice.index];
        if (!targetId) continue;
        const book = bookLookup.get(targetId);
        if (!book) continue;
        const dataUrl = await cropImageRegionToDataUrl(photo.dataUrl, slice, {
          maxWidth: 120,
          maxHeight: 420,
          quality: 0.84,
          maxBytes: 30_000,
          rotateDegrees: isHorizontalStack ? 90 : 0,
        });
        updates.push({
          book,
          spine: {
            ...(book.spine && typeof book.spine === 'object' ? book.spine : {}),
            imageUrl: dataUrl,
            disableCuratedSpine: false,
          },
        });
      }
      if (updates.length > 0) {
        await onApplyBatchSpines(updates);
      }
      onClose();
    } catch (err) {
      recordClientError('ShelfPhotoSlicerSheet.saveSlices', err);
      setErrorMsg(err?.message || 'Could not save sliced spines.');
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
      title="Slice spines from shelf photo"
      subtitle="Upload one photo of standing books or a horizontal book stack, drag the dividers, and assign multiple books at once."
      maxWidth={640}
      zIndex={340}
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
            type="button"
            disabled={saving || !photo || assignedCount === 0}
            onClick={handleSaveSlices}
            className="diary-press min-h-[44px] px-5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
            style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
          >
            <BsCheck2 className="w-4 h-4" aria-hidden="true" />
            {saving
              ? 'Saving spines...'
              : assignedCount > 0
                ? `Save ${assignedCount} ${assignedCount === 1 ? 'spine' : 'spines'}`
                : 'Assign a slice to save'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleUploadShelfPhoto}
          className="sr-only"
        />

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

        {!photo ? (
          <div
            className="rounded-2xl p-8 text-center space-y-3"
            style={{ background: 'rgba(127, 110, 95, 0.08)', border: '1.5px dashed var(--t-line-color)' }}
          >
            <BsScissors className="w-8 h-8 mx-auto opacity-55" aria-hidden="true" />
            <div className="space-y-1">
              <p className="diary-font-head text-base font-semibold">Pick a shelf or stacked-books photo</p>
              <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--t-paper-muted)' }}>
                Works with both upright shelf rows and horizontal book-stack product photos (auto-rotated 90° onto your shelves).
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="diary-press min-h-[44px] px-5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
              style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
            >
              <BsUpload className="w-3.5 h-3.5" aria-hidden="true" />
              Choose photo
            </button>
          </div>
        ) : (
          <>
            {/* Orientation + Count Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 rounded-full" style={{ background: 'rgba(127, 110, 95, 0.12)' }}>
                {[
                  { id: 'vertical', label: 'Standing upright' },
                  { id: 'horizontal', label: 'Horizontal stack (90°)' },
                ].map((opt) => {
                  const active = orientation === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSwitchOrientation(opt.id)}
                      className="diary-press min-h-[40px] px-3 rounded-full text-[11px] font-bold"
                      style={{
                        background: active ? 'var(--t-paper-accent)' : 'transparent',
                        color: active ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSetSliceCount(-1)}
                  disabled={slices.length <= 2}
                  aria-label="Remove book divider"
                  className="diary-press w-10 h-10 rounded-full inline-flex items-center justify-center disabled:opacity-40"
                  style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
                >
                  <BsDashLg className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-bold diary-tabular px-1">{slices.length} books</span>
                <button
                  type="button"
                  onClick={() => handleSetSliceCount(1)}
                  disabled={slices.length >= 12}
                  aria-label="Add book divider"
                  className="diary-press w-10 h-10 rounded-full inline-flex items-center justify-center disabled:opacity-40"
                  style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
                >
                  <BsPlusLg className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="diary-press min-h-[40px] px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1"
                  style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
                >
                  <BsUpload className="w-3 h-3" aria-hidden="true" />
                  Replace
                </button>
              </div>
            </div>

            {/* Interactive Divider Stage */}
            <div
              ref={stageRef}
              onPointerMove={handleDividerMove}
              onPointerUp={() => setActiveHandle(null)}
              onPointerCancel={() => setActiveHandle(null)}
              className="relative mx-auto overflow-hidden rounded-2xl select-none touch-none"
              style={{
                maxHeight: '280px',
                maxWidth: '100%',
                aspectRatio: `${photo.width} / ${photo.height}`,
                background: '#16110E',
              }}
            >
              <img
                src={photo.dataUrl}
                alt="Shelf row to slice"
                draggable={false}
                className="w-full h-full object-fill pointer-events-none"
              />

              {/* Edge Trim Masks */}
              {isHorizontalStack ? (
                <>
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 pointer-events-none"
                    style={{ width: `${edgeStart * 100}%`, background: 'rgba(14, 9, 6, 0.62)', borderRight: '1.5px dashed #F3B85A' }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 right-0 pointer-events-none"
                    style={{ width: `${(1 - edgeEnd) * 100}%`, background: 'rgba(14, 9, 6, 0.62)', borderLeft: '1.5px dashed #F3B85A' }}
                  />
                </>
              ) : (
                <>
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 pointer-events-none"
                    style={{ height: `${edgeStart * 100}%`, background: 'rgba(14, 9, 6, 0.62)', borderBottom: '1.5px dashed #F3B85A' }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 pointer-events-none"
                    style={{ height: `${(1 - edgeEnd) * 100}%`, background: 'rgba(14, 9, 6, 0.62)', borderTop: '1.5px dashed #F3B85A' }}
                  />
                </>
              )}

              {/* Slice Number Badges */}
              {slices.map((s) => (
                <span
                  key={`badge-${s.index}`}
                  aria-hidden="true"
                  className="absolute pointer-events-none px-1.5 py-0.5 rounded-full text-[10px] font-bold -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: isHorizontalStack ? `${Math.min(86, edgeStart * 100 + 8)}%` : `${(s.x + s.width / 2) * 100}%`,
                    top: isHorizontalStack ? `${(s.y + s.height / 2) * 100}%` : `${Math.min(82, edgeStart * 100 + 8)}%`,
                    background: assignments[s.index] ? '#E8A84C' : 'rgba(20, 13, 9, 0.78)',
                    color: assignments[s.index] ? '#22140A' : '#FFF6E8',
                  }}
                >
                  {s.index + 1}
                </span>
              ))}

              {/* Draggable Divider Handles */}
              {dividers.map((pos, idx) =>
                isHorizontalStack ? (
                  <button
                    key={`div-${idx}`}
                    type="button"
                    aria-label={`Drag horizontal divider ${idx + 1}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      setActiveHandle(idx);
                    }}
                    className="absolute left-0 right-0 h-10 -translate-y-1/2 flex items-center justify-center cursor-ns-resize"
                    style={{ top: `${pos * 100}%` }}
                  >
                    <span className="block h-[2px] w-full" style={{ background: '#F3B85A', boxShadow: '0 0 4px rgba(0,0,0,0.85)' }} />
                    <span
                      className="absolute left-1/2 -translate-x-1/2 h-3.5 w-7 rounded-full border border-black/40"
                      style={{ background: activeHandle === idx ? '#FFF6E8' : '#E8A84C' }}
                    />
                  </button>
                ) : (
                  <button
                    key={`div-${idx}`}
                    type="button"
                    aria-label={`Drag vertical divider ${idx + 1}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      setActiveHandle(idx);
                    }}
                    className="absolute top-0 bottom-0 w-10 -translate-x-1/2 flex items-center justify-center cursor-ew-resize"
                    style={{ left: `${pos * 100}%` }}
                  >
                    <span className="block w-[2px] h-full" style={{ background: '#F3B85A', boxShadow: '0 0 4px rgba(0,0,0,0.85)' }} />
                    <span
                      className="absolute top-1/2 -translate-y-1/2 w-3.5 h-7 rounded-full border border-black/40"
                      style={{ background: activeHandle === idx ? '#FFF6E8' : '#E8A84C' }}
                    />
                  </button>
                ),
              )}
            </div>

            {/* Edge Trim Sliders */}
            <div className="grid grid-cols-2 gap-3 text-[11px]">
              <label className="space-y-1">
                <span className="font-bold block" style={{ color: 'var(--t-paper-muted)' }}>
                  {isHorizontalStack ? 'Left edge trim' : 'Top trim'} ({Math.round(edgeStart * 100)}%)
                </span>
                <input
                  type="range"
                  min="0"
                  max={Math.max(0.05, edgeEnd - 0.15)}
                  step="0.01"
                  value={edgeStart}
                  onChange={(e) => setEdgeStart(Number(e.target.value))}
                  className="w-full"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold block" style={{ color: 'var(--t-paper-muted)' }}>
                  {isHorizontalStack ? 'Right edge trim' : 'Bottom trim'} ({Math.round(edgeEnd * 100)}%)
                </span>
                <input
                  type="range"
                  min={Math.min(0.95, edgeStart + 0.15)}
                  max="1"
                  step="0.01"
                  value={edgeEnd}
                  onChange={(e) => setEdgeEnd(Number(e.target.value))}
                  className="w-full"
                />
              </label>
            </div>

            {/* Live Sliced Spine Strip + Book Assignments */}
            <div className="space-y-2">
              <span className="block text-xs font-bold" style={{ color: 'var(--t-paper-muted)' }}>
                Assign sliced spines to your books
              </span>
              <div className="space-y-2">
                {slices.map((s) => (
                  <div
                    key={s.index}
                    className="p-2.5 rounded-2xl flex items-center gap-3"
                    style={{
                      background: assignments[s.index] ? 'rgba(127, 110, 95, 0.15)' : 'rgba(127, 110, 95, 0.06)',
                      border: assignments[s.index]
                        ? '1px solid var(--t-paper-accent)'
                        : '1px solid var(--t-line-color)',
                    }}
                  >
                    {/* Live preview thumbnail */}
                    <div
                      className={`relative rounded-[3px] overflow-hidden shrink-0 shadow ${
                        isHorizontalStack ? 'w-24 h-8' : 'w-8 h-20'
                      }`}
                      style={{ background: '#16110E' }}
                      aria-hidden="true"
                    >
                      <img
                        src={photo.dataUrl}
                        alt=""
                        style={{
                          position: 'absolute',
                          maxWidth: 'none',
                          width: `${100 / s.width}%`,
                          height: `${100 / s.height}%`,
                          left: `${-(s.x / s.width) * 100}%`,
                          top: `${-(s.y / s.height) * 100}%`,
                        }}
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <span className="text-[11px] font-bold block" style={{ color: 'var(--t-paper-muted)' }}>
                        Slice #{s.index + 1} {isHorizontalStack ? '(auto-rotates upright)' : ''}
                      </span>
                      <DiarySelect
                        label={`Assign slice ${s.index + 1} to book`}
                        value={assignments[s.index] || ''}
                        onChange={(val) => setAssignments((prev) => ({ ...prev, [s.index]: val }))}
                        options={bookOptions}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </DiarySheetModal>
  );
}

ShelfPhotoSlicerSheet.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  books: PropTypes.array,
  onApplyBatchSpines: PropTypes.func.isRequired,
};

export default ShelfPhotoSlicerSheet;
