// Curated offline real book front covers for books whose remote OpenLibrary cover URLs
// are missing, blank, or stale in Firestore records.
import belladonnaCover from '../../assets/covers/belladonna.webp';
import heartlessHunterCover from '../../assets/covers/heartless-hunter.webp';
import inYourDreamsCover from '../../assets/covers/in-your-dreams.webp';
import loveAndOtherWordsCover from '../../assets/covers/love-and-other-words.webp';
import holdingUpTheUniverseCover from '../../assets/covers/holding-up-the-universe.webp';

function normalizeCoverTitle(raw = '') {
  return String(raw)
    .toLowerCase()
    .replace(/[’‘`']/g, '')
    .replace(/&/g, ' and ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/:.*$/, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CURATED_COVERS = [
  {
    ids: ['12905843'],
    match: ['belladonna'],
    coverUrl: belladonnaCover,
  },
  {
    ids: ['15115321'],
    match: ['heartless hunter'],
    coverUrl: heartlessHunterCover,
  },
  {
    ids: ['12366237'],
    match: ['in your dreams'],
    coverUrl: inYourDreamsCover,
  },
  {
    ids: ['15100497'],
    match: ['love and other words'],
    coverUrl: loveAndOtherWordsCover,
  },
  {
    ids: ['8841085'],
    match: ['holding up the universe'],
    coverUrl: holdingUpTheUniverseCover,
  },
];

export function resolveBookRealCover(book) {
  if (!book || typeof book !== 'object') return '';
  // Respect an explicit user-uploaded data URL cover if saved locally
  if (typeof book.cover === 'string' && book.cover.startsWith('data:')) {
    return '';
  }

  const bookId = String(book.id || '').trim().toLowerCase();
  const norm = normalizeCoverTitle(book.title);

  for (const entry of CURATED_COVERS) {
    if (bookId && entry.ids.some((id) => String(id).toLowerCase() === bookId)) {
      return entry.coverUrl;
    }
    if (norm && entry.match.some((key) => norm === key || norm.startsWith(`${key} `))) {
      return entry.coverUrl;
    }
  }
  return '';
}
