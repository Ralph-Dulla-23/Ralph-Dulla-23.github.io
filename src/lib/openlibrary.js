import { fetchWithTimeout } from './fetchWithTimeout.js';

const OL_BASE_URL = 'https://openlibrary.org';
const COVERS_BASE_URL = 'https://covers.openlibrary.org/b/id';
const COVERS_ISBN_URL = 'https://covers.openlibrary.org/b/isbn';
const ITUNES_BOOKS_URL = 'https://itunes.apple.com/search';
const GOOGLE_BOOKS_URL = 'https://www.googleapis.com/books/v1/volumes';

const MAX_CACHE_ENTRIES = 60;
const CACHE_TTL_MS = 10 * 60 * 1000;

const responseCache = new Map();
const inFlightRequests = new Map();

function createAbortError() {
    if (typeof DOMException !== 'undefined') {
        return new DOMException('The operation was aborted.', 'AbortError');
    }
    const err = new Error('The operation was aborted.');
    err.name = 'AbortError';
    return err;
}

function getCachedValue(key) {
    const entry = responseCache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
        responseCache.delete(key);
        return undefined;
    }
    responseCache.delete(key);
    responseCache.set(key, entry);
    return entry.value;
}

function setCachedValue(key, value) {
    if (responseCache.has(key)) {
        responseCache.delete(key);
    } else if (responseCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = responseCache.keys().next().value;
        if (oldestKey !== undefined) responseCache.delete(oldestKey);
    }
    responseCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function raceWithSignal(promise, signal) {
    if (!signal) return promise;
    if (signal.aborted) {
        return Promise.reject(signal.reason || createAbortError());
    }
    return new Promise((resolve, reject) => {
        const onAbort = () => {
            reject(signal.reason || createAbortError());
        };
        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(
            (value) => {
                signal.removeEventListener('abort', onAbort);
                resolve(value);
            },
            (err) => {
                signal.removeEventListener('abort', onAbort);
                reject(err);
            }
        );
    });
}

function runCachedRequest(cacheKey, fetcher, options = {}) {
    const signal = options?.signal;
    if (signal?.aborted) {
        return Promise.reject(signal.reason || createAbortError());
    }

    const cached = getCachedValue(cacheKey);
    if (cached !== undefined) {
        return Promise.resolve(cached);
    }

    if (inFlightRequests.has(cacheKey)) {
        return raceWithSignal(inFlightRequests.get(cacheKey), signal);
    }

    if (signal) {
        return fetcher(signal).then((result) => {
            if (!signal.aborted && result?.cacheable !== false) {
                setCachedValue(cacheKey, result.value);
            }
            return result.value;
        });
    }

    const requestPromise = fetcher(undefined)
        .then((result) => {
            if (result?.cacheable !== false) {
                setCachedValue(cacheKey, result.value);
            }
            return result.value;
        })
        .finally(() => {
            if (inFlightRequests.get(cacheKey) === requestPromise) {
                inFlightRequests.delete(cacheKey);
            }
        });

    inFlightRequests.set(cacheKey, requestPromise);
    return requestPromise;
}

export function clearOpenLibraryCache() {
    responseCache.clear();
    inFlightRequests.clear();
}

const BOOK_GENRE_RULES = [
    { pattern: /fantasy|magic|dragons|fae|wizards|witches/i, name: 'Fantasy' },
    { pattern: /romance|love stories|contemporary romance/i, name: 'Romance' },
    { pattern: /science fiction|sci-fi|dystopia|cyberpunk|space opera/i, name: 'Sci-Fi' },
    { pattern: /mystery|detective|crime/i, name: 'Mystery' },
    { pattern: /thriller|suspense/i, name: 'Thriller' },
    { pattern: /young adult|ya fiction|juvenile|teen/i, name: 'Young Adult' },
    { pattern: /horror|ghost|supernatural|vampires|gothic/i, name: 'Horror' },
    { pattern: /historical|history/i, name: 'Historical' },
    { pattern: /biography|autobiography|memoir/i, name: 'Biography' },
    { pattern: /self-help|personal growth|productivity/i, name: 'Self-Help' },
    { pattern: /psychology|mental health/i, name: 'Psychology' },
    { pattern: /philosophy|stoicism/i, name: 'Philosophy' },
    { pattern: /business|economics|finance|leadership/i, name: 'Business' },
    { pattern: /nonfiction|non-fiction/i, name: 'Non-Fiction' },
    { pattern: /adventure|action/i, name: 'Adventure' },
    { pattern: /classic/i, name: 'Classics' },
    { pattern: /drama/i, name: 'Drama' },
    { pattern: /poetry|poems/i, name: 'Poetry' },
    { pattern: /fiction/i, name: 'Fiction' },
];

export function extractCleanBookGenres(rawSubjects = []) {
    if (!Array.isArray(rawSubjects) || rawSubjects.length === 0) return [];
    const combined = rawSubjects.join(' | ');
    const matched = new Set();

    for (const rule of BOOK_GENRE_RULES) {
        if (rule.pattern.test(combined)) {
            matched.add(rule.name);
        }
        if (matched.size >= 4) break;
    }

    if (matched.size > 0) {
        return Array.from(matched);
    }

    // Fallback: filter out noisy system tags from Open Library
    return rawSubjects
        .filter(
            (s) =>
                typeof s === 'string' &&
                s.length <= 28 &&
                !/[:_0-9]/.test(s) &&
                !/accessible book|protected daisy|in library|overdrive|new york times|large type|open syllabus|translations/i.test(s)
        )
        .slice(0, 3);
}

function normalizeBookKey(title) {
    return (title || '')
        .toLowerCase()
        .replace(/\(.*?\)/g, '')
        .split(':')[0]
        .replace(/[^a-z0-9]/g, '');
}

export function cleanIsbn(raw) {
    return String(raw || '').replace(/[^0-9X]/gi, '').toUpperCase();
}

export function isLikelyIsbn(query) {
    const cleaned = cleanIsbn(query);
    return (cleaned.length === 10 || cleaned.length === 13) && /^[0-9]{9,12}[0-9X]$/.test(cleaned);
}

/**
 * Builds an Open Library cover image URL with ?default=false so missing covers
 * fail cleanly instead of returning an invisible 1x1 blank GIF.
 */
export function getBookCoverUrl(coverId, size = 'L') {
    if (!coverId) return '';
    return `${COVERS_BASE_URL}/${coverId}-${size}.jpg?default=false`;
}

export function getIsbnCoverUrl(isbn, size = 'L') {
    const cleaned = cleanIsbn(isbn);
    if (cleaned.length !== 10 && cleaned.length !== 13) return '';
    return `${COVERS_ISBN_URL}/${cleaned}-${size}.jpg?default=false`;
}

function upgradeGoogleCover(imageLinks = {}) {
    const raw =
        imageLinks.extraLarge ||
        imageLinks.large ||
        imageLinks.medium ||
        imageLinks.thumbnail ||
        imageLinks.smallThumbnail ||
        '';
    if (!raw) return '';
    return raw.replace(/^http:\/\//i, 'https://').replace(/&edge=curl/gi, '');
}

async function fetchGoogleBooks(query, limit = 10, signal) {
    const cleaned = isLikelyIsbn(query) ? `isbn:${cleanIsbn(query)}` : query.trim();
    const url = `${GOOGLE_BOOKS_URL}?q=${encodeURIComponent(cleaned)}&maxResults=${limit}`;
    const res = await fetchWithTimeout(url, { signal, timeoutMs: 8000 });
    if (!res.ok) return [];
    const data = await res.json();
    const items = data.items || [];

    return items.map((item) => {
        const info = item.volumeInfo || {};
        const authors = info.authors || [];
        const identifiers = info.industryIdentifiers || [];
        const isbn13 = identifiers.find((x) => x.type === 'ISBN_13')?.identifier;
        const isbn10 = identifiers.find((x) => x.type === 'ISBN_10')?.identifier;
        const isbn = isbn13 || isbn10 || '';
        const cover = upgradeGoogleCover(info.imageLinks);
        return {
            olKey: '',
            googleId: item.id || '',
            source: 'google',
            title: info.title || 'Untitled',
            authors,
            author: authors.join(', ') || 'Unknown Author',
            isbn,
            coverId: null,
            cover,
            pages: Number(info.pageCount) > 0 ? Number(info.pageCount) : null,
            firstPublishYear: info.publishedDate ? Number(String(info.publishedDate).slice(0, 4)) || null : null,
            publisher: typeof info.publisher === 'string' && info.publisher.trim() ? info.publisher.trim() : null,
            publicationDate: info.publishedDate ? String(info.publishedDate).trim() || null : null,
            genres: extractCleanBookGenres(info.categories || []),
        };
    });
}

async function fetchOpenLibraryBooks(query, limit = 15, signal) {
    const url = new URL(`${OL_BASE_URL}/search.json`);
    if (isLikelyIsbn(query)) {
        url.searchParams.set('isbn', cleanIsbn(query));
    } else {
        url.searchParams.set('q', query.trim());
    }
    url.searchParams.set('limit', String(limit));
    url.searchParams.set(
        'fields',
        'key,title,author_name,cover_i,isbn,number_of_pages_median,first_publish_year,subject,publisher,publish_date'
    );

    const res = await fetchWithTimeout(url.toString(), { signal, timeoutMs: 8000 });
    if (!res.ok) {
        throw new Error(`Open Library search failed (${res.status}): ${res.statusText}`);
    }

    const data = await res.json();
    const docs = data.docs || [];

    return docs.map((doc) => {
        const coverId = doc.cover_i || null;
        const authors = doc.author_name || [];
        const isbn = Array.isArray(doc.isbn) && doc.isbn.length > 0 ? doc.isbn[0] : '';
        const rawPublisher = Array.isArray(doc.publisher)
            ? doc.publisher.find((p) => typeof p === 'string' && p.trim()) || null
            : typeof doc.publisher === 'string' && doc.publisher.trim()
                ? doc.publisher
                : null;
        const rawPublishDate = Array.isArray(doc.publish_date)
            ? doc.publish_date.find((d) => typeof d === 'string' && d.trim()) || null
            : typeof doc.publish_date === 'string' && doc.publish_date.trim()
                ? doc.publish_date
                : doc.first_publish_year
                    ? String(doc.first_publish_year)
                    : null;
        return {
            olKey: doc.key || '',
            source: 'openlibrary',
            title: doc.title || 'Untitled',
            authors,
            author: authors.join(', ') || 'Unknown Author',
            isbn,
            coverId,
            cover: coverId ? getBookCoverUrl(coverId, 'L') : isbn ? getIsbnCoverUrl(isbn, 'L') : '',
            pages: doc.number_of_pages_median || null,
            firstPublishYear: doc.first_publish_year || null,
            publisher: rawPublisher ? rawPublisher.trim() : null,
            publicationDate: rawPublishDate ? String(rawPublishDate).trim() : null,
            genres: extractCleanBookGenres(doc.subject || []),
        };
    });
}

async function fetchITunesBooks(query, limit = 10, signal) {
    if (isLikelyIsbn(query)) return [];
    const url = `${ITUNES_BOOKS_URL}?term=${encodeURIComponent(query.trim())}&entity=ebook&limit=${limit}`;
    const res = await fetchWithTimeout(url, { signal, timeoutMs: 8000 });
    if (!res.ok) return [];

    const data = await res.json();
    const results = data.results || [];

    return results.map((b) => {
        const author = b.artistName || 'Unknown Author';
        const highResCover = b.artworkUrl100
            ? b.artworkUrl100.replace('100x100bb', '600x600bb')
            : '';
        const rawPublisher =
            (typeof b.publisher === 'string' && b.publisher.trim()) ||
            (typeof b.sellerName === 'string' &&
                b.sellerName.trim() &&
                b.sellerName.trim().toLowerCase() !== author.trim().toLowerCase()
                ? b.sellerName.trim()
                : '') ||
            null;
        return {
            olKey: b.trackId ? `itunes-${b.trackId}` : '',
            source: 'itunes',
            title: b.trackName || 'Untitled',
            authors: [author],
            author,
            isbn: '',
            coverId: null,
            cover: highResCover,
            pages: null,
            firstPublishYear: b.releaseDate ? new Date(b.releaseDate).getFullYear() : null,
            publisher: rawPublisher,
            publicationDate: b.releaseDate ? String(b.releaseDate).slice(0, 10) : null,
            genres: extractCleanBookGenres(b.genres || []),
        };
    });
}

/**
 * Searches Google Books, Open Library, and Apple iTunes Books in parallel (no API key required).
 * Supports title, author, keyword, or ISBN-10/ISBN-13 lookup.
 */
export async function searchBooks(query, limit = 15, options = {}) {
    if (!query || !query.trim()) return [];

    const normalizedQuery = query.trim().toLowerCase();
    const cacheKey = `search:${normalizedQuery}:${limit}`;

    return runCachedRequest(
        cacheKey,
        async (signal) => {
            const [googleSettled, olSettled, itunesSettled] = await Promise.allSettled([
                fetchGoogleBooks(query, 10, signal),
                fetchOpenLibraryBooks(query, limit, signal),
                fetchITunesBooks(query, 10, signal),
            ]);

            if (signal?.aborted) {
                throw signal.reason || createAbortError();
            }

            const allRejected =
                googleSettled.status === 'rejected' &&
                olSettled.status === 'rejected' &&
                itunesSettled.status === 'rejected';

            const googleResults = googleSettled.status === 'fulfilled' ? googleSettled.value : [];
            const olResults = olSettled.status === 'fulfilled' ? olSettled.value : [];
            const itunesResults = itunesSettled.status === 'fulfilled' ? itunesSettled.value : [];

            const mergedMap = new Map();

            const mergeInto = (book) => {
                const key = normalizeBookKey(book.title);
                if (!key) return;
                if (!mergedMap.has(key)) {
                    mergedMap.set(key, { ...book, alternateCovers: book.cover ? [book.cover] : [] });
                    return;
                }
                const existing = mergedMap.get(key);
                if (book.cover && !existing.alternateCovers.includes(book.cover)) {
                    existing.alternateCovers.push(book.cover);
                }
                if (!existing.cover && book.cover) {
                    existing.cover = book.cover;
                    existing.coverId = book.coverId || existing.coverId;
                }
                if (!existing.olKey && book.olKey && book.olKey.startsWith('/works/')) {
                    existing.olKey = book.olKey;
                }
                if (!existing.coverId && book.coverId) existing.coverId = book.coverId;
                if (!existing.isbn && book.isbn) existing.isbn = book.isbn;
                if (!existing.pages && book.pages) existing.pages = book.pages;
                if (!existing.publisher && book.publisher) existing.publisher = book.publisher;
                if (
                    book.publicationDate &&
                    (!existing.publicationDate ||
                        (existing.publicationDate.length <= 4 && book.publicationDate.length > existing.publicationDate.length))
                ) {
                    existing.publicationDate = book.publicationDate;
                }
                if (!existing.firstPublishYear && book.firstPublishYear) {
                    existing.firstPublishYear = book.firstPublishYear;
                }
                if (existing.author === 'Unknown Author' && book.author !== 'Unknown Author') {
                    existing.author = book.author;
                    existing.authors = book.authors;
                }
                if (book.genres?.length) {
                    existing.genres = Array.from(new Set([...(existing.genres || []), ...book.genres])).slice(0, 4);
                }
            };

            // Prefer Open Library for work keys/pages, Google Books for crisp covers/ISBNs, iTunes for high-res ebook art
            olResults.forEach(mergeInto);
            googleResults.forEach(mergeInto);
            itunesResults.forEach(mergeInto);

            const merged = Array.from(mergedMap.values());
            merged.sort((a, b) => {
                const scoreA = (a.cover ? 2 : 0) + (a.pages ? 1 : 0) + (a.isbn ? 0.5 : 0);
                const scoreB = (b.cover ? 2 : 0) + (b.pages ? 1 : 0) + (b.isbn ? 0.5 : 0);
                return scoreB - scoreA;
            });

            return {
                value: merged.slice(0, limit),
                cacheable: !allRejected,
            };
        },
        options
    );
}

/**
 * Fetches additional work/book details from Open Library including alternate edition cover IDs.
 */
export async function getBookDetails(workKey, options = {}) {
    if (!workKey) throw new Error('Work key is required');
    const path = workKey.startsWith('/') ? workKey : `/works/${workKey}`;
    const cacheKey = `details:${path}`;

    return runCachedRequest(
        cacheKey,
        async (signal) => {
            const url = `${OL_BASE_URL}${path}.json`;

            const res = await fetchWithTimeout(url, { signal, timeoutMs: 8000 });
            if (!res.ok) {
                throw new Error(`Failed to fetch Open Library details (${res.status}): ${res.statusText}`);
            }

            const data = await res.json();
            let description = '';
            if (typeof data.description === 'string') {
                description = data.description;
            } else if (data.description && typeof data.description.value === 'string') {
                description = data.description.value;
            }

            return {
                value: {
                    olKey: data.key,
                    title: data.title,
                    description,
                    subjects: data.subjects || [],
                    covers: (data.covers || []).filter((c) => c > 0),
                },
                cacheable: true,
            };
        },
        options
    );
}

/**
 * Collects unique cover candidates across Google Books, Open Library alternate editions,
 * ISBN direct covers, and Apple iTunes Books without clobbering book metadata.
 */
export async function searchCoverCandidates({ title = '', author = '', isbn = '', olKey = '' } = {}, options = {}) {
    const cleanedIsbn = cleanIsbn(isbn);
    const cacheKey = `covers:${cleanedIsbn}|${String(olKey || '').trim()}|${String(title || '').trim().toLowerCase()}|${String(author || '').trim().toLowerCase()}`;

    return runCachedRequest(
        cacheKey,
        async (signal) => {
            const query = cleanedIsbn || [title, author].filter(Boolean).join(' ').trim();
            const candidates = [];
            const seen = new Set();
            const addCandidate = (url, label) => {
                if (!url || seen.has(url)) return;
                seen.add(url);
                candidates.push({ url, label });
            };

            const isbnUrl = getIsbnCoverUrl(isbn, 'L');
            if (isbnUrl) addCandidate(isbnUrl, 'ISBN Edition');

            const childOptions = signal ? { signal } : undefined;
            const tasks = [];
            if (olKey && String(olKey).startsWith('/works/')) {
                tasks.push(
                    getBookDetails(olKey, childOptions)
                        .then((details) => {
                            (details.covers || []).slice(0, 8).forEach((cid, idx) => {
                                addCandidate(getBookCoverUrl(cid, 'L'), `Edition ${idx + 1}`);
                            });
                        })
                        .catch((err) => {
                            if (signal?.aborted || err?.name === 'AbortError') throw err;
                        })
                );
            }
            if (query) {
                tasks.push(
                    searchBooks(query, 10, childOptions)
                        .then((results) => {
                            results.forEach((book) => {
                                if (book.cover) addCandidate(book.cover, book.title);
                                (book.alternateCovers || []).forEach((alt) => addCandidate(alt, book.title));
                            });
                        })
                        .catch((err) => {
                            if (signal?.aborted || err?.name === 'AbortError') throw err;
                        })
                );
            }

            await Promise.allSettled(tasks);
            if (signal?.aborted) {
                throw signal.reason || createAbortError();
            }

            return {
                value: candidates.slice(0, 16),
                cacheable: true,
            };
        },
        options
    );
}
