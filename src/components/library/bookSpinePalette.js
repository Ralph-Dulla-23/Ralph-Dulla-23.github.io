// Deterministic bookcloth palette, realistic spine proportions & 3-tier spine customizer helpers.
import {
  dimensionsToSpinePixels,
  formatBindingLabel,
  resolveBookDimensions,
} from '../../data/bookDimensions.js';

export const CLOTH_SWATCHES = Object.freeze([
  { id: 'terracotta', name: 'Terracotta', bg: '#A9492F', ink: '#FFF6E8' },
  { id: 'pine', name: 'Pine Cloth', bg: '#3F6B5B', ink: '#FFF6E8' },
  { id: 'ochre', name: 'Ochre', bg: '#D9A441', ink: '#221710' },
  { id: 'burgundy', name: 'Burgundy', bg: '#7A2E3A', ink: '#FFF6E8' },
  { id: 'slate', name: 'Midnight Slate', bg: '#2F4858', ink: '#FFF6E8' },
  { id: 'plum', name: 'Mulberry', bg: '#5B4B8A', ink: '#FFF6E8' },
  { id: 'teal', name: 'Deep Teal', bg: '#24505C', ink: '#FFF6E8' },
  { id: 'coral', name: 'Coral Linen', bg: '#E07A5F', ink: '#221710' },
  { id: 'sage', name: 'Olive Sage', bg: '#8A9A5B', ink: '#221710' },
  { id: 'chestnut', name: 'Chestnut', bg: '#8C4F27', ink: '#FFF6E8' },
  { id: 'indigo', name: 'Velvet Indigo', bg: '#4B3A63', ink: '#FFF6E8' },
  { id: 'parchment', name: 'Parchment', bg: '#C9B79C', ink: '#221710' },
]);

export const SPINE_TEXTURES = Object.freeze([
  { id: 'cloth', label: 'Cloth linen' },
  { id: 'leather', label: 'Leather' },
  { id: 'ribbed', label: 'Ribbed bands' },
  { id: 'matte', label: 'Matte paper' },
]);

export const SPINE_BAND_STYLES = Object.freeze([
  { id: 'classic', label: 'Gold rules' },
  { id: 'band', label: 'Title band' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'modern', label: 'Editorial' },
]);

export const SPINE_FONTS = Object.freeze([
  { id: 'serif', label: 'Literata Serif', family: '"Literata", Georgia, serif' },
  { id: 'sans', label: 'Figtree Sans', family: '"Figtree", "DM Sans", system-ui, sans-serif' },
  { id: 'script', label: 'Caveat Handwritten', family: '"Caveat", cursive' },
]);

function hashString(str = '') {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getContrastingInk(hexColor) {
  if (typeof hexColor !== 'string') return '#FFF6E8';
  const clean = hexColor.replace('#', '').trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) return '#FFF6E8';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
  return lum > 0.42 ? '#221710' : '#FFF6E8';
}

export function normalizeOpenLibraryCoverUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.includes('covers.openlibrary.org') && !trimmed.includes('default=')) {
    return `${trimmed}${trimmed.includes('?') ? '&' : '?'}default=false`;
  }
  return trimmed;
}

export function getBookCoverUrl(book, size = 'M') {
  if (!book) return '';
  if (book.cover) return normalizeOpenLibraryCoverUrl(book.cover);
  if (book.coverId) return `https://covers.openlibrary.org/b/id/${book.coverId}-${size}.jpg?default=false`;
  if (book.isbn) {
    const cleanIsbn = String(book.isbn).replace(/[^0-9X]/gi, '');
    if (cleanIsbn.length === 10 || cleanIsbn.length === 13) {
      return `https://covers.openlibrary.org/b/isbn/${cleanIsbn}-${size}.jpg?default=false`;
    }
  }
  return '';
}

export function getBookStableId(book) {
  return String(book?.id || book?.coverId || (book?.title || 'book').replace(/\s+/g, '-').toLowerCase());
}

export function getSpineTextureBackground(texture, bg) {
  switch (texture) {
    case 'leather':
      return `radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.09) 18%, transparent 45%, rgba(0,0,0,0.28) 100%), ${bg}`;
    case 'ribbed':
      return `repeating-linear-gradient(180deg, transparent 0 18px, rgba(0,0,0,0.18) 18px 20px, rgba(255,255,255,0.12) 20px 21px), linear-gradient(90deg, rgba(0,0,0,0.18), rgba(255,255,255,0.1) 20%, transparent 50%, rgba(0,0,0,0.24)), ${bg}`;
    case 'matte':
      return `linear-gradient(90deg, rgba(0,0,0,0.12) 0%, transparent 18%, transparent 82%, rgba(0,0,0,0.18) 100%), ${bg}`;
    case 'cloth':
    default:
      return `repeating-linear-gradient(45deg, rgba(255,255,255,0.04) 0 2px, transparent 2px 4px), linear-gradient(90deg, rgba(0,0,0,0.16) 0%, rgba(255,255,255,0.12) 14%, transparent 38%, rgba(0,0,0,0.22) 100%), ${bg}`;
  }
}

export function getBookSpineStyle(book) {
  const key = `${book?.title || ''}|${book?.author || ''}|${book?.id || ''}`;
  const h = hashString(key);
  const swatch = CLOTH_SWATCHES[h % CLOTH_SWATCHES.length];
  const custom = book?.spine && typeof book.spine === 'object' ? book.spine : null;

  const bg = custom?.bg || custom?.extractedBg || swatch.bg;
  const ink = custom?.ink || (custom?.bg ? getContrastingInk(custom.bg) : custom?.extractedInk || swatch.ink);
  const texture = custom?.texture || (h % 3 === 0 ? 'leather' : 'cloth');
  const bandStyle = custom?.bandStyle || (h % 4 === 0 ? 'band' : 'classic');
  const fontId = custom?.font || 'serif';
  const fontMeta = SPINE_FONTS.find((f) => f.id === fontId) || SPINE_FONTS[0];

  // Real physical dimensions (researched mm for catalog books, deterministic page-based estimate for new books)
  const dimensions = resolveBookDimensions(book);
  const { width, height } = dimensionsToSpinePixels(dimensions);

  return {
    bg,
    ink,
    width,
    height,
    dimensions,
    bindingLabel: formatBindingLabel(dimensions.binding),
    texture,
    bandStyle,
    font: fontId,
    fontFamily: fontMeta.family,
    imageUrl: custom?.imageUrl || '',
    isThick: width >= 28,
    background: getSpineTextureBackground(texture, bg),
  };
}
