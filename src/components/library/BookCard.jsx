import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { Icons } from './Icons';
import fallbackBooks, { statusConfig } from '../../data/books';
import { resolveBookRealCover } from './realCoversRegistry';
import { normalizeOpenLibraryCoverUrl } from './bookSpinePalette';
import { hasImageFailed, markImageFailed } from '../../lib/imageCache';

export const Stars = ({ rating }) => {
    if (!rating) return <span className="text-xs text-gray-400">—</span>;
    return (
        <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map(i => (
                <span key={i} className={i <= Math.ceil(rating) ? 'text-amber-400' : 'text-gray-300 dark:text-gray-600'}>
                    {i <= Math.floor(rating) ? Icons.starFilled('w-3.5 h-3.5') : i - 0.5 <= rating ? Icons.starFilled('w-3.5 h-3.5') : Icons.starEmpty('w-3.5 h-3.5')}
                </span>
            ))}
        </div>
    );
};

Stars.propTypes = {
    rating: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
};

const BookCard = ({ book, onClick }) => {
    const [imageError, setImageError] = useState(false);
    const config = statusConfig[book.status] || {
        label: book.status === 'want-to-read' ? 'To Read' : (book.status || 'Book'),
        color: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
        barColor: 'bg-blue-500'
    };
    const curatedCover = resolveBookRealCover(book);
    const rawCover = curatedCover || book.cover || (book.coverId ? `https://covers.openlibrary.org/b/id/${book.coverId}-L.jpg` : '');
    const coverSrc = curatedCover || normalizeOpenLibraryCoverUrl(rawCover);
    const rawGenres = (Array.isArray(book.genres) && book.genres.length > 0)
        ? book.genres
        : (Array.isArray(book.tags) && book.tags.length > 0)
            ? book.tags
            : (fallbackBooks.find(fb => fb.id === book.id || (fb.title && fb.title.toLowerCase() === (book.title || '').toLowerCase()))?.genres || []);
    const genres = Array.isArray(rawGenres) ? rawGenres : [];
    const visibleGenres = genres.slice(0, 3);
    const remainingGenres = Math.max(0, genres.length - visibleGenres.length);

    // Reset error state if coverSrc changes
    const [prevCoverSrc, setPrevCoverSrc] = useState(coverSrc);
    if (prevCoverSrc !== coverSrc) {
        setPrevCoverSrc(coverSrc);
        setImageError(false);
    }

    const handleClick = (e) => {
        if (!onClick) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const origin = {
            x: Math.round(rect.left + rect.width / 2),
            y: Math.round(rect.top + rect.height / 2),
            width: rect.width,
            height: rect.height,
        };
        onClick(book, origin);
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleClick(e);
        }
    };

    const showCover = Boolean(coverSrc) && !imageError && !hasImageFailed(coverSrc);

    return (
        <div
            onClick={handleClick}
            onKeyDown={handleKeyDown}
            tabIndex={0}
            role="button"
            aria-label={`View details for ${book.title} by ${book.author}`}
            className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 overflow-hidden shadow-sm hover:-translate-y-1 transition-transform duration-300 motion-reduce:transition-none cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
            <div className="relative w-full aspect-[2/3] bg-gray-100 dark:bg-gray-800 overflow-hidden">
                {showCover ? (
                    <img
                        src={coverSrc}
                        alt={book.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 motion-reduce:transition-none"
                        loading="lazy"
                        onError={() => { markImageFailed(coverSrc); setImageError(true); }}
                        onLoad={(e) => {
                            if (e.currentTarget.naturalWidth <= 1 || e.currentTarget.naturalHeight <= 1) {
                                markImageFailed(coverSrc);
                                setImageError(true);
                            }
                        }}
                    />
                ) : (
                    <div className="w-full h-full flex items-center justify-center p-4">
                        <span className="text-sm text-secondary dark:text-gray-500 text-center font-medium">{book.title}</span>
                    </div>
                )}
                <span className={`absolute top-2 right-2 text-[10px] font-semibold px-2 py-0.5 rounded-full ${config.color}`}>
                    {config.label}
                </span>
                {book.favorite && (
                    <span className="absolute top-2 left-2 text-pink-500 drop-shadow-sm">{Icons.heart('w-4 h-4')}</span>
                )}
            </div>
            <div className="p-3">
                <p className="text-sm font-semibold text-primary dark:text-gray-100 truncate">{book.title}</p>
                <p className="text-xs text-secondary dark:text-gray-400 truncate mt-0.5">{book.author}</p>
                <div className="mt-1.5"><Stars rating={book.rating} /></div>
                <div className="mt-2 h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                    <div
                        className={`h-full w-full origin-left rounded-full ${config.barColor}`}
                        style={{ transform: `scaleX(${Math.min(100, Math.max(0, Number(book.progress) || 0)) / 100})` }}
                    />
                </div>
                <div className="flex flex-wrap gap-1 mt-2">
                    {visibleGenres.map(g => (
                        <span key={g} className="text-[10px] px-1.5 py-0.5 rounded-full bg-pink-50 text-pink-600 dark:bg-pink-900/20 dark:text-pink-400">{g}</span>
                    ))}
                    {remainingGenres > 0 && (
                        <span
                            className="text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                            aria-label={`${remainingGenres} more genres`}
                            title={`${remainingGenres} more genres`}
                        >
                            +{remainingGenres}
                        </span>
                    )}
                </div>
            </div>
        </div>
    );
};

BookCard.propTypes = {
    book: PropTypes.object.isRequired,
    onClick: PropTypes.func,
};

export default BookCard;
