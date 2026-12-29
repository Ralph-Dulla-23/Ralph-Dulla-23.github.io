import React, { useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { BsUpload, BsTrash3, BsMagic, BsCheck2, BsCrop, BsLink45Deg, BsArrowClockwise } from 'react-icons/bs';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import {
  CLOTH_SWATCHES,
  SPINE_BAND_STYLES,
  SPINE_FONTS,
  SPINE_TEXTURES,
  getBookCoverUrl,
  getBookSpineStyle,
  getContrastingInk,
} from './bookSpinePalette';
import { resolveBookRealSpine } from './realSpinesRegistry';
import {
  cropImageRegionToDataUrl,
  extractDominantColorFromUrl,
  readImageFileToSource,
} from '../../lib/imageTools';
import { hasImageFailed, markImageFailed } from '../../lib/imageCache';
import { recordClientError } from '../../lib/errorTelemetry';

export function SpineStudioSheet({ book, isOpen, onClose, onSaveSpine }) {
  const fileRef = useRef(null);
  const cropStageRef = useRef(null);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [matchingColor, setMatchingColor] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [cropSource, setCropSource] = useState(null); // { dataUrl, width, height }
  const [cropBox, setCropBox] = useState({ x: 0.38, y: 0.06, width: 0.24, height: 0.88 });
  const [cropRotate, setCropRotate] = useState(0);
  const [draggingCrop, setDraggingCrop] = useState(false);
  const [applyingCrop, setApplyingCrop] = useState(false);
  const [failedPreviewUrl, setFailedPreviewUrl] = useState('');
  const [prevKey, setPrevKey] = useState('');

  const openKey = `${isOpen}:${book?.id || book?.title || ''}`;
  if (openKey !== prevKey) {
    setPrevKey(openKey);
    if (isOpen && book) {
      const existing = book.spine && typeof book.spine === 'object' ? { ...book.spine } : {};
      setDraft(existing);
      setUrlInput(existing.imageUrl && /^https?:\/\//i.test(existing.imageUrl) ? existing.imageUrl : '');
      setCropSource(null);
      setFailedPreviewUrl('');
      setErrorMsg('');
    }
  }

  if (!book) return null;

  const previewBook = { ...book, spine: draft };
  const previewSpine = getBookSpineStyle(previewBook);
  const resolvedRealSpine = resolveBookRealSpine(previewBook);
  const activeSpinePhotoUrl = resolvedRealSpine?.imageUrl || '';
  const showSpinePhotoPreview =
    Boolean(activeSpinePhotoUrl) &&
    failedPreviewUrl !== activeSpinePhotoUrl &&
    !hasImageFailed(activeSpinePhotoUrl);
  const coverUrl = getBookCoverUrl(book, 'M');

  const handleAutoMatchCover = async () => {
    if (!coverUrl) {
      setErrorMsg('Add a book cover first to sample its color.');
      return;
    }
    setMatchingColor(true);
    setErrorMsg('');
    try {
      const hex = await extractDominantColorFromUrl(coverUrl);
      if (!hex) {
        setErrorMsg('This cover host blocks color sampling. Pick a swatch or custom color below.');
      } else {
        setDraft((prev) => ({
          ...prev,
          bg: hex,
          ink: getContrastingInk(hex),
          extractedBg: hex,
          extractedInk: getContrastingInk(hex),
        }));
      }
    } finally {
      setMatchingColor(false);
    }
  };

  const handlePickPhotoForCropper = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setErrorMsg('');
    try {
      const src = await readImageFileToSource(file);
      // Estimate ideal vertical spine strip width relative to source image aspect ratio
      const imgAspect = src.width / Math.max(1, src.height);
      const targetAspect = previewSpine.width / Math.max(1, previewSpine.height);
      const initH = 0.88;
      const initW = Math.max(0.1, Math.min(0.92, (targetAspect / Math.max(0.2, imgAspect)) * initH));
      setCropSource(src);
      setCropRotate(0);
      setCropBox({
        x: Math.max(0, (1 - initW) / 2),
        y: (1 - initH) / 2,
        width: initW,
        height: initH,
      });
    } catch (err) {
      recordClientError('SpineStudioSheet.pickPhoto', err);
      setErrorMsg(err?.message || 'Could not open the selected image.');
    }
  };

  const handleApplyDirectUrl = () => {
    const clean = urlInput.trim();
    if (!clean) return;
    if (!/^https?:\/\//i.test(clean)) {
      setErrorMsg('Please enter a valid http:// or https:// image URL.');
      return;
    }
    setErrorMsg('');
    setCropSource(null);
    setDraft((prev) => ({ ...prev, imageUrl: clean }));
  };

  const handleCropPointerMove = (e) => {
    if (!draggingCrop || !cropStageRef.current) return;
    const rect = cropStageRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    setCropBox((prev) => ({
      ...prev,
      x: Math.max(0, Math.min(1 - prev.width, nx - prev.width / 2)),
      y: Math.max(0, Math.min(1 - prev.height, ny - prev.height / 2)),
    }));
  };

  const handleApplyCrop = async () => {
    if (!cropSource) return;
    setApplyingCrop(true);
    setErrorMsg('');
    try {
      const croppedUrl = await cropImageRegionToDataUrl(cropSource.dataUrl, cropBox, {
        maxWidth: 120,
        maxHeight: 420,
        quality: 0.84,
        maxBytes: 30_000,
        rotateDegrees: cropRotate,
      });
      setDraft((prev) => ({ ...prev, imageUrl: croppedUrl, disableCuratedSpine: false }));
      setCropSource(null);
    } catch (err) {
      recordClientError('SpineStudioSheet.applyCrop', err);
      setErrorMsg(err?.message || 'Could not crop spine photo.');
    } finally {
      setApplyingCrop(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      await onSaveSpine(book, draft);
      onClose();
    } catch (err) {
      recordClientError('SpineStudioSheet.save', err);
      setErrorMsg(err?.message || 'Could not save spine style.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setDraft({});
    setUrlInput('');
    setCropSource(null);
    setErrorMsg('');
  };

  const authorLastName = (book.author || '').trim().split(/\s+/).slice(-1)[0] || '';

  return (
    <DiarySheetModal
      isOpen={isOpen}
      onClose={() => {
        if (!saving) onClose();
      }}
      title="Spine Studio"
      subtitle={book.title}
      maxWidth={500}
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={handleReset}
            className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold mr-auto"
            style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
          >
            Reset default
          </button>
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
            disabled={saving || applyingCrop}
            onClick={handleSave}
            className="diary-press min-h-[44px] px-5 rounded-full text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
          >
            <BsCheck2 className="w-4 h-4" aria-hidden="true" />
            {saving ? 'Saving...' : 'Save spine'}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Live Shelf Preview Stage */}
        <div
          className="rounded-2xl p-5 flex flex-col items-center justify-end"
          style={{ background: 'rgba(127, 110, 95, 0.12)', border: '1px solid var(--t-line-color)' }}
        >
          <div className="flex items-end justify-center gap-1 min-h-[196px]">
            <div className="w-6 h-[150px] rounded-t opacity-30" style={{ background: '#5B4B8A' }} aria-hidden="true" />
            <div
              className="relative flex flex-col items-center justify-between overflow-hidden shadow-xl transition-transform duration-200"
              style={{
                width: `${resolvedRealSpine?.width || previewSpine.width}px`,
                height: `${resolvedRealSpine?.height || previewSpine.height}px`,
                borderRadius: '4px 5px 1px 1px',
                background: showSpinePhotoPreview ? '#221710' : previewSpine.background,
                color: previewSpine.ink,
                boxShadow:
                  'inset -4px 0 0 rgba(0,0,0,0.22), inset 2px 0 3px rgba(255,255,255,0.16), 3px 2px 10px rgba(0,0,0,0.28)',
              }}
            >
              {showSpinePhotoPreview && (
                <>
                  <img
                    src={activeSpinePhotoUrl}
                    alt=""
                    aria-hidden="true"
                    decoding="async"
                    onError={() => {
                      markImageFailed(activeSpinePhotoUrl);
                      setFailedPreviewUrl(activeSpinePhotoUrl);
                    }}
                    onLoad={(e) => {
                      if (e.currentTarget.naturalWidth <= 1 || e.currentTarget.naturalHeight <= 1) {
                        markImageFailed(activeSpinePhotoUrl);
                        setFailedPreviewUrl(activeSpinePhotoUrl);
                      }
                    }}
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.16) 10%, transparent 50%, rgba(0,0,0,0.28) 100%)',
                    }}
                  />
                </>
              )}
              {!showSpinePhotoPreview && (
                <>
                  {previewSpine.bandStyle === 'classic' && (
                    <span className="w-full h-[2px] mt-2.5 opacity-60 shrink-0" style={{ background: 'currentColor' }} />
                  )}
                  <span
                    className="flex-1 min-h-0 flex items-center justify-center py-2 px-0.5 text-center font-semibold overflow-hidden"
                    style={{
                      writingMode: 'vertical-rl',
                      fontFamily: previewSpine.fontFamily,
                      fontSize: previewSpine.isThick ? '12px' : '11px',
                      lineHeight: 1.15,
                      background:
                        previewSpine.bandStyle === 'band' ? 'rgba(0,0,0,0.22)' : 'transparent',
                    }}
                  >
                    <span className="line-clamp-2">{book.title}</span>
                  </span>
                  {authorLastName && previewSpine.height >= 124 && (
                    <span className="text-[8px] font-bold uppercase tracking-wider opacity-75 pb-1.5 truncate max-w-full px-0.5">
                      {authorLastName.slice(0, 5)}
                    </span>
                  )}
                  {previewSpine.bandStyle === 'classic' && (
                    <span className="w-full h-[2px] mb-2 opacity-60 shrink-0" style={{ background: 'currentColor' }} />
                  )}
                </>
              )}
            </div>
            <div className="w-8 h-[132px] rounded-t opacity-30" style={{ background: '#3F6B5B' }} aria-hidden="true" />
          </div>
          <div className="diary-shelf-plank w-full mt-0" aria-hidden="true" />
          <p className="text-[11px] mt-2.5 text-center" style={{ color: 'var(--t-paper-muted)' }}>
            {previewSpine.dimensions
              ? `${previewSpine.bindingLabel} · ${Math.round(previewSpine.dimensions.heightMm)} × ${Math.round(previewSpine.dimensions.widthMm)} × ${Math.round(previewSpine.dimensions.thicknessMm)} mm${previewSpine.dimensions.isEstimated ? ' (est.)' : ''} · ${previewSpine.width}×${previewSpine.height}px`
              : `Estimated size: ${previewSpine.width}×${previewSpine.height}px`}
          </p>
        </div>

        {/* Real Physical Spine Photo Cropper & URL Paste */}
        <div
          className="rounded-2xl p-3.5 space-y-3"
          style={{ background: 'rgba(127, 110, 95, 0.08)', border: '1px solid var(--t-line-color)' }}
        >
          <div>
            <p className="text-xs font-bold">Real physical spine image</p>
            <p className="text-[11px]" style={{ color: 'var(--t-paper-muted)' }}>
              Snap or upload any photo and crop the vertical spine right here, or paste a spine image URL.
            </p>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handlePickPhotoForCropper}
            className="sr-only"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
              style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
            >
              <BsUpload className="w-3.5 h-3.5" aria-hidden="true" />
              {draft.imageUrl ? 'Upload & crop new photo' : 'Upload & crop photo'}
            </button>
            {activeSpinePhotoUrl && (
              <button
                type="button"
                onClick={() => {
                  setDraft((prev) => ({ ...prev, imageUrl: '', disableCuratedSpine: true }));
                  setUrlInput('');
                }}
                className="diary-press min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                style={{
                  background: 'var(--t-danger-bg)',
                  color: 'var(--t-danger-paper)',
                  border: '1px solid var(--t-danger-border)',
                }}
              >
                <BsTrash3 className="w-3.5 h-3.5" aria-hidden="true" />
                Remove photo
              </button>
            )}
          </div>

          {/* Interactive Built-in Vertical Spine Cropper */}
          {cropSource && (
            <div
              className="rounded-2xl p-3 space-y-3"
              style={{ background: 'rgba(46, 36, 32, 0.07)', border: '1px solid var(--t-line-color)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold inline-flex items-center gap-1.5">
                  <BsCrop className="w-3.5 h-3.5" aria-hidden="true" />
                  Drag box onto the book spine
                </span>
                <button
                  type="button"
                  onClick={() => setCropSource(null)}
                  className="min-h-[40px] px-2 text-[11px] font-bold underline underline-offset-2"
                  style={{ color: 'var(--t-paper-muted)' }}
                >
                  Cancel crop
                </button>
              </div>

              <div
                ref={cropStageRef}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  setDraggingCrop(true);
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
                  const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
                  setCropBox((prev) => ({
                    ...prev,
                    x: Math.max(0, Math.min(1 - prev.width, nx - prev.width / 2)),
                    y: Math.max(0, Math.min(1 - prev.height, ny - prev.height / 2)),
                  }));
                }}
                onPointerMove={handleCropPointerMove}
                onPointerUp={() => setDraggingCrop(false)}
                onPointerCancel={() => setDraggingCrop(false)}
                className="relative mx-auto overflow-hidden rounded-xl select-none touch-none cursor-crosshair"
                style={{
                  maxHeight: '240px',
                  aspectRatio: `${cropSource.width} / ${cropSource.height}`,
                  maxWidth: '100%',
                  background: '#16110E',
                }}
              >
                <img
                  src={cropSource.dataUrl}
                  alt="Spine crop source"
                  draggable={false}
                  className="w-full h-full object-contain pointer-events-none"
                />
                {/* Lightweight 4-edge scrim around crop box (avoids expensive 9999px box-shadow repaints) */}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 pointer-events-none"
                  style={{ height: `${cropBox.y * 100}%`, background: 'rgba(14, 9, 6, 0.58)' }}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 pointer-events-none"
                  style={{
                    top: `${(cropBox.y + cropBox.height) * 100}%`,
                    background: 'rgba(14, 9, 6, 0.58)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="absolute left-0 pointer-events-none"
                  style={{
                    top: `${cropBox.y * 100}%`,
                    height: `${cropBox.height * 100}%`,
                    width: `${cropBox.x * 100}%`,
                    background: 'rgba(14, 9, 6, 0.58)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="absolute right-0 pointer-events-none"
                  style={{
                    top: `${cropBox.y * 100}%`,
                    height: `${cropBox.height * 100}%`,
                    left: `${(cropBox.x + cropBox.width) * 100}%`,
                    background: 'rgba(14, 9, 6, 0.58)',
                  }}
                />
                <div
                  aria-hidden="true"
                  className="absolute pointer-events-none"
                  style={{
                    left: `${cropBox.x * 100}%`,
                    top: `${cropBox.y * 100}%`,
                    width: `${cropBox.width * 100}%`,
                    height: `${cropBox.height * 100}%`,
                    border: '2px solid #F3B85A',
                    borderRadius: '3px',
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                <label className="space-y-1">
                  <span className="font-bold block" style={{ color: 'var(--t-paper-muted)' }}>
                    Spine width ({Math.round(cropBox.width * 100)}%)
                  </span>
                  <input
                    type="range"
                    min="0.06"
                    max="0.92"
                    step="0.01"
                    value={cropBox.width}
                    onChange={(e) => {
                      const nextW = Number(e.target.value);
                      setCropBox((prev) => ({
                        ...prev,
                        width: nextW,
                        x: Math.max(0, Math.min(1 - nextW, prev.x)),
                      }));
                    }}
                    className="w-full"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold block" style={{ color: 'var(--t-paper-muted)' }}>
                    Spine height ({Math.round(cropBox.height * 100)}%)
                  </span>
                  <input
                    type="range"
                    min="0.2"
                    max="1"
                    step="0.01"
                    value={cropBox.height}
                    onChange={(e) => {
                      const nextH = Number(e.target.value);
                      setCropBox((prev) => ({
                        ...prev,
                        height: nextH,
                        y: Math.max(0, Math.min(1 - nextH, prev.y)),
                      }));
                    }}
                    className="w-full"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCropRotate((prev) => (prev + 90) % 360)}
                  className="diary-press shrink-0 min-h-[44px] px-3.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                  style={{ background: 'rgba(127, 110, 95, 0.16)', color: 'var(--t-paper-ink)' }}
                >
                  <BsArrowClockwise className="w-3.5 h-3.5" aria-hidden="true" />
                  Rotate {cropRotate}°
                </button>
                <button
                  type="button"
                  disabled={applyingCrop}
                  onClick={handleApplyCrop}
                  className="diary-press flex-1 min-h-[44px] rounded-full text-xs font-bold"
                  style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
                >
                  {applyingCrop ? 'Cropping...' : 'Apply spine crop'}
                </button>
              </div>
            </div>
          )}

          {/* Paste Spine Image URL */}
          <div className="flex items-center gap-1.5 pt-0.5">
            <div className="relative flex-1 min-w-0">
              <BsLink45Deg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-55" aria-hidden="true" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="Or paste a spine image URL..."
                aria-label="Spine image URL"
                className="diary-paper-input pl-8 pr-3 py-2 text-xs min-h-[44px]"
              />
            </div>
            <button
              type="button"
              onClick={handleApplyDirectUrl}
              disabled={!urlInput.trim()}
              className="diary-press shrink-0 min-h-[44px] px-3.5 rounded-xl text-xs font-bold disabled:opacity-45"
              style={{ background: 'rgba(127, 110, 95, 0.16)', color: 'var(--t-paper-ink)' }}
            >
              Use URL
            </button>
          </div>
        </div>

        {/* Bookcloth Color + Auto-Match Cover */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-bold" style={{ color: 'var(--t-paper-muted)' }}>
              Cloth color (Bookcloth mode)
            </span>
            <button
              type="button"
              onClick={handleAutoMatchCover}
              disabled={matchingColor}
              className="diary-press min-h-[40px] px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              <BsMagic className="w-3 h-3" aria-hidden="true" />
              {matchingColor ? 'Sampling...' : 'Match cover color'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {CLOTH_SWATCHES.map((sw) => {
              const active = previewSpine.bg.toLowerCase() === sw.bg.toLowerCase() && !draft.imageUrl;
              return (
                <button
                  key={sw.id}
                  type="button"
                  title={sw.name}
                  aria-label={sw.name}
                  aria-pressed={active}
                  onClick={() => setDraft((prev) => ({ ...prev, bg: sw.bg, ink: sw.ink, imageUrl: '' }))}
                  className="diary-press w-10 h-10 rounded-full border-2 flex items-center justify-center"
                  style={{
                    background: sw.bg,
                    borderColor: active ? 'var(--t-paper-ink)' : 'rgba(0,0,0,0.18)',
                    color: sw.ink,
                  }}
                >
                  {active && <BsCheck2 className="w-4 h-4" aria-hidden="true" />}
                </button>
              );
            })}
            <label
              className="diary-press min-h-[40px] px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              Custom
              <input
                type="color"
                value={previewSpine.bg}
                onChange={(e) => {
                  const hex = e.target.value;
                  setDraft((prev) => ({ ...prev, bg: hex, ink: getContrastingInk(hex), imageUrl: '' }));
                }}
                className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Texture & Band Style */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <span className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
              Material texture
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {SPINE_TEXTURES.map((tex) => {
                const active = previewSpine.texture === tex.id;
                return (
                  <button
                    key={tex.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, texture: tex.id }))}
                    className="diary-press min-h-[40px] px-2.5 rounded-xl text-xs font-bold"
                    style={{
                      background: active ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.12)',
                      color: active ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                    }}
                  >
                    {tex.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
              Binding trim
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {SPINE_BAND_STYLES.map((styleOpt) => {
                const active = previewSpine.bandStyle === styleOpt.id;
                return (
                  <button
                    key={styleOpt.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, bandStyle: styleOpt.id }))}
                    className="diary-press min-h-[40px] px-2.5 rounded-xl text-xs font-bold"
                    style={{
                      background: active ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.12)',
                      color: active ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                    }}
                  >
                    {styleOpt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Spine Font */}
        <div>
          <span className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }}>
            Spine lettering
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {SPINE_FONTS.map((f) => {
              const active = previewSpine.font === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, font: f.id }))}
                  className="diary-press min-h-[44px] px-2.5 rounded-xl text-xs font-bold"
                  style={{
                    fontFamily: f.family,
                    background: active ? 'var(--t-paper-accent)' : 'rgba(127, 110, 95, 0.12)',
                    color: active ? 'var(--t-paper-on-accent)' : 'var(--t-paper-ink)',
                  }}
                >
                  {f.label.split(' ')[0]}
                </button>
              );
            })}
          </div>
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
      </div>
    </DiarySheetModal>
  );
}

SpineStudioSheet.propTypes = {
  book: PropTypes.object,
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSaveSpine: PropTypes.func.isRequired,
};

export default SpineStudioSheet;
