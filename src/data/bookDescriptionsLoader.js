let descriptionsPromise = null;

/**
 * Lazily loads the ~139 KB bookDescriptions module once and caches the promise.
 * Resets the cached promise on rejection so transient network failures can retry.
 */
export function loadBookDescriptions() {
  if (!descriptionsPromise) {
    descriptionsPromise = import('./bookDescriptions.js').catch((err) => {
      descriptionsPromise = null;
      throw err;
    });
  }
  return descriptionsPromise;
}

/**
 * Resolves a book synopsis lazily by title (or book object).
 * Avoids eagerly bundling bookDescriptions.js into the initial public chunk.
 */
export async function getBookDescriptionAsync(titleOrBook) {
  if (!titleOrBook) return '';

  if (typeof titleOrBook === 'object') {
    if (typeof titleOrBook.description === 'string' && titleOrBook.description.trim().length > 10) {
      return titleOrBook.description;
    }
    if (typeof titleOrBook.summary === 'string' && titleOrBook.summary.trim().length > 10) {
      return titleOrBook.summary;
    }
    const mod = await loadBookDescriptions();
    return mod.getBookSynopsis(titleOrBook) || '';
  }

  const title = String(titleOrBook).trim();
  if (!title) return '';

  const mod = await loadBookDescriptions();
  if (mod.default && mod.default[title]) {
    return mod.default[title];
  }
  return mod.getBookSynopsis({ title }) || '';
}
