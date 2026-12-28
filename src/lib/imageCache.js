/**
 * Shared module-level image failure tombstones and deduplicated image preloader.
 * Prevents remounting shelves and book covers from retrying dead 404 URLs.
 */

const MAX_FAILED_URLS = 400;
const MAX_PRELOADED_URLS = 200;

const failedUrls = new Set();
const preloadedUrls = new Set();
const inFlightPreloads = new Map();

function normalizeUrl(url) {
  return typeof url === 'string' ? url.trim() : '';
}

/**
 * Returns true if the given image URL has previously failed to load (or returned a 1x1 stub).
 * @param {string} url
 * @returns {boolean}
 */
export function hasImageFailed(url) {
  const key = normalizeUrl(url);
  if (!key) return false;
  return failedUrls.has(key);
}

/**
 * Records a dead image URL in the bounded failed-URL tombstone set.
 * Skips empty strings and inline data: URLs.
 * @param {string} url
 */
export function markImageFailed(url) {
  const key = normalizeUrl(url);
  if (!key || key.startsWith('data:')) return;

  if (failedUrls.has(key)) {
    failedUrls.delete(key);
    failedUrls.add(key);
    return;
  }

  if (failedUrls.size >= MAX_FAILED_URLS) {
    const oldest = failedUrls.values().next().value;
    if (oldest !== undefined) {
      failedUrls.delete(oldest);
    }
  }

  failedUrls.add(key);
  preloadedUrls.delete(key);
}

/**
 * Removes a URL from the failed tombstone set (e.g., when a user manually updates or retries).
 * @param {string} url
 */
export function clearFailedImage(url) {
  const key = normalizeUrl(url);
  if (!key) return;
  failedUrls.delete(key);
}

/**
 * Deduplicated in-memory image preloader using Image + img.decode().
 * Safe no-op on SSR / non-browser environments.
 * @param {string} url
 * @returns {Promise<boolean>}
 */
export function preloadImage(url) {
  const key = normalizeUrl(url);
  if (!key || typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(false);
  }
  if (failedUrls.has(key)) {
    return Promise.resolve(false);
  }
  if (preloadedUrls.has(key)) {
    return Promise.resolve(true);
  }
  if (inFlightPreloads.has(key)) {
    return inFlightPreloads.get(key);
  }

  const recordSuccess = () => {
    if (preloadedUrls.size >= MAX_PRELOADED_URLS) {
      const oldest = preloadedUrls.values().next().value;
      if (oldest !== undefined) {
        preloadedUrls.delete(oldest);
      }
    }
    preloadedUrls.add(key);
    return true;
  };

  const promise = new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';

    const finishLoad = () => {
      if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
        markImageFailed(key);
        resolve(false);
        return;
      }
      resolve(recordSuccess());
    };

    const finishError = () => {
      markImageFailed(key);
      resolve(false);
    };

    img.src = key;

    if (typeof img.decode === 'function') {
      img
        .decode()
        .then(finishLoad)
        .catch(finishError);
    } else if (img.complete) {
      finishLoad();
    } else {
      img.onload = finishLoad;
      img.onerror = finishError;
    }
  }).finally(() => {
    inFlightPreloads.delete(key);
  });

  inFlightPreloads.set(key, promise);
  return promise;
}

/**
 * Clears all failed tombstones, preloaded records, and in-flight entries (for unit tests).
 */
export function resetImageCache() {
  failedUrls.clear();
  preloadedUrls.clear();
  inFlightPreloads.clear();
}
