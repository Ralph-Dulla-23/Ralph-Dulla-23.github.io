import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { DiarySheetModal } from '../ui/DiarySheetModal';
import { DiaryBookCover } from '../ui/DiaryBookCover';
import { DiaryGameCover } from '../ui/DiaryGameCover';
import { recordClientError } from '../../lib/errorTelemetry';
import {
  BsQuote,
  BsCheck2,
  BsClipboard,
  BsGlobe,
  BsJournalText,
  BsShare,
} from 'react-icons/bs';

// DiarySheetModal supplies accessible role="dialog" and aria-modal="true" semantics.
export default function ShareableHighlightModal({
  isOpen,
  onClose,
  highlight,
  isPublished = false,
  onTogglePublish,
}) {
  const [copied, setCopied] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [prevKey, setPrevKey] = useState('');
  const copyTimerRef = useRef(null);

  const currentKey = `${highlight?.id || ''}:${isOpen ? 'open' : 'closed'}`;
  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    if (copied) setCopied(false);
    if (actionError) setActionError('');
  }

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, [currentKey]);

  if (!isOpen || !highlight) return null;

  const quoteText = highlight.body || highlight.quote || '';
  const itemTitle =
    highlight.mediaTitle ||
    highlight.itemTitle ||
    highlight.linkedMediaTitle ||
    highlight.title ||
    'Personal Note';
  const itemCover = highlight.mediaCover || highlight.itemCover || highlight.cover || '';
  const mediaType = highlight.mediaType || highlight.linkedMediaType || (highlight.type === 'game_moment' ? 'game' : highlight.type === 'book_quote' ? 'book' : 'note');

  const typeBadge =
    mediaType === 'game' ? 'Game Moment' : mediaType === 'book' ? 'Book Quote' : 'Diary Reflection';

  const isNative = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());
  const canShare = isNative || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

  const handleCopy = async () => {
    const textToCopy = `“${quoteText}”\n— ${itemTitle}`;
    setActionError('');
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      recordClientError('ShareableHighlightModal.copy', err);
      setActionError('Could not access clipboard on this device.');
    }
  };

  const handleShare = async () => {
    const textToShare = `“${quoteText}”\n— ${itemTitle}`;
    setActionError('');
    try {
      if (isNative) {
        const { Share } = await import('@capacitor/share');
        await Share.share({
          title: itemTitle,
          text: textToShare,
          dialogTitle: 'Share highlight',
        });
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: itemTitle,
          text: textToShare,
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError' || /cancel|dismiss/i.test(String(err?.message || err))) {
        return;
      }
      recordClientError('ShareableHighlightModal.share', err);
      setActionError('Could not open the share sheet on this device.');
    }
  };

  const handlePublishToggle = async () => {
    if (!onTogglePublish) return;
    setActionLoading(true);
    setActionError('');
    try {
      await onTogglePublish(highlight, !isPublished);
    } catch (err) {
      recordClientError('ShareableHighlightModal.togglePublish', err);
      setActionError(err?.message || 'Could not update published status.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <DiarySheetModal
      isOpen={isOpen}
      onClose={onClose}
      title="Shareable Highlight"
      subtitle="Copy or optionally publish this quote to your public highlights."
      maxWidth={460}
      zIndex={320}
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
              style={{
                background: 'var(--t-sheet-item-bg)',
                color: 'var(--t-sheet-ink)',
                border: '1px solid var(--t-sheet-border)',
              }}
            >
              {copied ? (
                <>
                  <BsCheck2 className="w-4 h-4" aria-hidden="true" /> Copied!
                </>
              ) : (
                <>
                  <BsClipboard className="w-3.5 h-3.5" aria-hidden="true" /> Copy
                </>
              )}
            </button>

            {canShare && (
              <button
                type="button"
                onClick={handleShare}
                className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5"
                style={{
                  background: 'var(--t-sheet-item-bg)',
                  color: 'var(--t-sheet-ink)',
                  border: '1px solid var(--t-sheet-border)',
                }}
              >
                <BsShare className="w-3.5 h-3.5" aria-hidden="true" /> Share
              </button>
            )}
          </div>

          {onTogglePublish && (
            <button
              type="button"
              disabled={actionLoading}
              onClick={handlePublishToggle}
              className="diary-press min-h-[44px] px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              style={{
                background: isPublished ? 'var(--t-danger-bg)' : 'var(--t-sheet-accent)',
                color: isPublished ? 'var(--t-sheet-danger)' : 'var(--t-sheet-on-accent)',
                border: isPublished ? '1px solid var(--t-danger-border)' : 'none',
              }}
            >
              <BsGlobe className="w-3.5 h-3.5" aria-hidden="true" />
              {isPublished ? 'Unpublish from Public' : 'Publish to Highlights'}
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        <div
          className="p-5 rounded-2xl relative"
          style={{
            background: 'var(--t-sheet-item-bg)',
            border: '1px solid var(--t-sheet-border)',
            color: 'var(--t-sheet-ink)',
          }}
        >
          <BsQuote className="w-9 h-9 opacity-25 absolute top-3 left-3 -scale-x-100" aria-hidden="true" />
          <div className="relative z-10 pt-4">
            <blockquote className="diary-font-head italic text-base sm:text-lg leading-relaxed mb-4">
              &ldquo;{quoteText}&rdquo;
            </blockquote>
            <div
              className="flex items-center gap-3 pt-3"
              style={{ borderTop: '1px solid var(--t-sheet-border)' }}
            >
              {mediaType === 'book' ? (
                <DiaryBookCover
                  book={{ title: itemTitle, cover: itemCover }}
                  src={itemCover}
                  width={36}
                  height={52}
                  compact
                  showCrease={false}
                />
              ) : mediaType === 'game' ? (
                <DiaryGameCover
                  src={itemCover}
                  alt={itemTitle}
                  width={36}
                  height={52}
                  compact
                  className="rounded-md shrink-0"
                />
              ) : (
                <div
                  className="w-9 h-[52px] rounded-md overflow-hidden shrink-0 flex items-center justify-center"
                  style={{
                    background: 'var(--t-sheet-bg)',
                    border: '1px solid var(--t-sheet-border)',
                  }}
                >
                  <BsJournalText className="w-4 h-4" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold truncate">{itemTitle}</p>
                <span className="text-[10px] uppercase font-bold tracking-wider" style={{ color: 'var(--t-sheet-muted)' }}>
                  {typeBadge}
                </span>
              </div>
            </div>
          </div>
        </div>

        {actionError && (
          <p
            role="alert"
            className="text-xs font-semibold px-3 py-2 rounded-xl"
            style={{
              background: 'var(--t-danger-bg)',
              color: 'var(--t-sheet-danger)',
              border: '1px solid var(--t-danger-border)',
            }}
          >
            {actionError}
          </p>
        )}
      </div>
    </DiarySheetModal>
  );
}

ShareableHighlightModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  highlight: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    type: PropTypes.string,
    body: PropTypes.string,
    quote: PropTypes.string,
    mediaTitle: PropTypes.string,
    itemTitle: PropTypes.string,
    linkedMediaTitle: PropTypes.string,
    title: PropTypes.string,
    mediaCover: PropTypes.string,
    itemCover: PropTypes.string,
    cover: PropTypes.string,
    mediaType: PropTypes.string,
    linkedMediaType: PropTypes.string,
  }),
  isPublished: PropTypes.bool,
  onTogglePublish: PropTypes.func,
};
