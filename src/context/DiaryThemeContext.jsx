/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

export const DIARY_THEMES = Object.freeze({
  night: Object.freeze({
    id: 'night',
    name: 'Midnight Study',
    tagline: 'Lamp-lit mahogany study with warm brass accents',
    swatch: ['#1F1512', '#30211B', '#E8A84C', '#F2E7D2'],
    isDark: true,
  }),
  paper: Object.freeze({
    id: 'paper',
    name: 'Paper Journal',
    tagline: 'Dotted cream stationery with crisp ink & terracotta',
    swatch: ['#F6EEDF', '#FFFAF0', '#A4481F', '#2E2420'],
    isDark: false,
  }),
  pop: Object.freeze({
    id: 'pop',
    name: 'Color Pop',
    tagline: 'Playful butter-yellow zine with pastel bento tiles',
    swatch: ['#FFE58A', '#FFFFFF', '#B81D5B', '#1C1326'],
    isDark: false,
  }),
});

export const VALID_DIARY_THEMES = Object.freeze(['night', 'paper', 'pop']);

export const SHELF_PLANK_FINISHES = Object.freeze({
  theme: {
    id: 'theme',
    label: 'Match theme',
    preview: 'linear-gradient(180deg, #E8DCC7 0%, #D2B88C 38%, #A67E47 100%)',
    background: null,
    border: null,
    topEdge: null,
    brassTrim: false,
  },
  brass: {
    id: 'brass',
    label: 'Brass Inlay',
    preview: 'linear-gradient(180deg, #F0E6D4 0%, #DFD0B4 38%, #BC954D 42%, #8F6A2E 100%)',
    background: 'linear-gradient(180deg, #C7A059 0%, #9E7735 55%, #7D5B23 100%)',
    topEdge: 'linear-gradient(180deg, #F1E7D5 0%, #DFD1B7 100%)',
    border: '1px solid rgba(255, 232, 184, 0.42)',
    brassTrim: true,
  },
  walnut: {
    id: 'walnut',
    label: 'Warm Walnut',
    preview: 'linear-gradient(180deg, #A3704D 0%, #73492F 45%, #4A2C1B 100%)',
    background: 'linear-gradient(180deg, #7C4F33 0%, #4E2F1E 100%)',
    topEdge: 'linear-gradient(180deg, #AC7A55 0%, #8C5C3D 100%)',
    border: '1px solid rgba(255, 224, 185, 0.16)',
    brassTrim: false,
  },
  oak: {
    id: 'oak',
    label: 'Honey Oak',
    preview: 'linear-gradient(180deg, #EDD2AA 0%, #CFA26D 45%, #A67746 100%)',
    background: 'linear-gradient(180deg, #CFA26D 0%, #A67746 100%)',
    topEdge: 'linear-gradient(180deg, #F0D6B0 0%, #DEC094 100%)',
    border: '1px solid rgba(64, 40, 20, 0.25)',
    brassTrim: false,
  },
  espresso: {
    id: 'espresso',
    label: 'Dark Espresso',
    preview: 'linear-gradient(180deg, #54392E 0%, #38241C 45%, #1E130F 100%)',
    background: 'linear-gradient(180deg, #3A251D 0%, #1F1410 100%)',
    topEdge: 'linear-gradient(180deg, #593D31 0%, #432C23 100%)',
    border: '1px solid rgba(232, 168, 76, 0.28)',
    brassTrim: true,
  },
  cream: {
    id: 'cream',
    label: 'Painted Cream',
    preview: 'linear-gradient(180deg, #FFFDF7 0%, #EFE6D5 45%, #DCD0B8 100%)',
    background: 'linear-gradient(180deg, #EFE6D5 0%, #D9CCB3 100%)',
    topEdge: 'linear-gradient(180deg, #FFFDF7 0%, #F5EDE0 100%)',
    border: '1px solid rgba(46, 36, 32, 0.24)',
    brassTrim: false,
  },
});

export const SHELF_DECOR_PROPS = Object.freeze([
  { id: 'plant', label: 'Urn parlor palm', description: 'Hand-painted stone urn & palm fronds' },
  { id: 'stack', label: 'Book stack', description: 'Horizontal stack of your titles' },
  { id: 'clock', label: 'Shelf counter', description: 'Matte slate desk book counter' },
  { id: 'fern', label: 'Terracotta fern', description: 'Mossy clay pot & trailing fern' },
  { id: 'candle', label: 'Brass candle', description: 'Hammered brass chamberstick candle' },
  { id: 'lamp', label: 'Library lamp', description: 'Antique brass pleated table lamp' },
  { id: 'booktree', label: 'Book tower', description: 'Stacked clothbound book pyramid' },
  { id: 'hourglass', label: 'Walnut hourglass', description: 'Turned walnut & aged brass timer' },
  { id: 'teacup', label: 'Stoneware mug', description: 'Speckled ceramic teacup & saucer' },
  { id: 'cat', label: 'Library cat', description: 'Sleeping watercolor tabby cat' },
  { id: 'owl', label: 'Tawny owl', description: 'Painted porcelain owl on walnut plinth' },
]);

export const DEFAULT_SHELF_CONFIG = Object.freeze({
  layout: 'bookcase', // 'bookcase' (multi-plank wrap) | 'carousel' (horizontal scroll)
  plankFinish: 'brass',
  props: ['plant', 'stack', 'clock', 'booktree', 'candle', 'lamp', 'fern', 'cat'],
  hangingVines: true,
  vineStyle: 'wire', // 'wire' (horizontal creeping wire vine) | 'corners' (corner cascades) | 'off'
  hangingLights: true,
  spineStyle: 'cover-wrap', // 'cover-wrap' (real cover art + readable title) | 'cover-clean' (pure cover slice) | 'cloth' (bookcloth)
  decorPlacement: 'alternating', // 'alternating' | 'left' | 'right'
  viewMode: 'spines', // 'spines' | 'covers' | 'grid'
  dedupeFavorites: true,
});

const THEME_STORAGE_KEY = 'diary_theme_v1';
const DECOR_STORAGE_KEY = 'diary_shelf_decor_v1';
const CAL_MODE_STORAGE_KEY = 'diary_calendar_mode_v1';
const SHELF_CONFIG_STORAGE_KEY = 'diary_shelf_config_v1';

const DiaryThemeContext = createContext({
  diaryTheme: 'night',
  setDiaryTheme: () => {},
  themeMeta: DIARY_THEMES.night,
  shelfDecor: true,
  setShelfDecor: () => {},
  calendarMode: 'covers',
  setCalendarMode: () => {},
  shelfConfig: DEFAULT_SHELF_CONFIG,
  updateShelfConfig: () => {},
});

function readStoredTheme() {
  if (typeof window === 'undefined') return 'night';
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && VALID_DIARY_THEMES.includes(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'night';
}

function readStoredBool(key, fallback) {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function readStoredCalendarMode() {
  if (typeof window === 'undefined') return 'covers';
  try {
    const raw = localStorage.getItem(CAL_MODE_STORAGE_KEY);
    if (raw === 'bars' || raw === 'covers') return raw;
  } catch {
    // ignore storage errors
  }
  return 'covers';
}

function readStoredShelfConfig() {
  if (typeof window === 'undefined') return { ...DEFAULT_SHELF_CONFIG };
  try {
    const raw = localStorage.getItem(SHELF_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SHELF_CONFIG };
    const parsed = JSON.parse(raw);
    const validProps = Array.isArray(parsed?.props)
      ? parsed.props.filter((p) => SHELF_DECOR_PROPS.some((item) => item.id === p))
      : null;
    const resolvedHangingVines = typeof parsed?.hangingVines === 'boolean' ? parsed.hangingVines : true;
    const resolvedVineStyle = ['wire', 'corners', 'off'].includes(parsed?.vineStyle)
      ? parsed.vineStyle
      : resolvedHangingVines
        ? 'wire'
        : 'off';
    return {
      layout: parsed?.layout === 'carousel' ? 'carousel' : 'bookcase',
      plankFinish: SHELF_PLANK_FINISHES[parsed?.plankFinish] ? parsed.plankFinish : 'brass',
      props: validProps && validProps.length > 0 ? validProps : [...DEFAULT_SHELF_CONFIG.props],
      hangingVines: resolvedVineStyle !== 'off',
      vineStyle: resolvedVineStyle,
      hangingLights: typeof parsed?.hangingLights === 'boolean' ? parsed.hangingLights : true,
      spineStyle: ['cover-wrap', 'cover-clean', 'cloth'].includes(parsed?.spineStyle)
        ? parsed.spineStyle
        : 'cover-wrap',
      decorPlacement: ['alternating', 'left', 'right'].includes(parsed?.decorPlacement)
        ? parsed.decorPlacement
        : 'alternating',
      viewMode: ['spines', 'covers', 'grid'].includes(parsed?.viewMode) ? parsed.viewMode : 'spines',
      dedupeFavorites: typeof parsed?.dedupeFavorites === 'boolean' ? parsed.dedupeFavorites : true,
    };
  } catch {
    return { ...DEFAULT_SHELF_CONFIG };
  }
}

export function getDiaryPreferencesSnapshot() {
  return {
    diaryTheme: readStoredTheme(),
    shelfDecor: readStoredBool(DECOR_STORAGE_KEY, true),
    calendarMode: readStoredCalendarMode(),
    shelfConfig: readStoredShelfConfig(),
  };
}

export function DiaryThemeProvider({ children }) {
  const [diaryTheme, setDiaryThemeState] = useState(readStoredTheme);
  const [shelfDecor, setShelfDecorState] = useState(() => readStoredBool(DECOR_STORAGE_KEY, true));
  const [calendarMode, setCalendarModeState] = useState(readStoredCalendarMode);
  const [shelfConfig, setShelfConfigState] = useState(readStoredShelfConfig);

  const setDiaryTheme = (next) => {
    if (!VALID_DIARY_THEMES.includes(next)) return;
    setDiaryThemeState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const setShelfDecor = (next) => {
    const val = Boolean(next);
    setShelfDecorState(val);
    try {
      localStorage.setItem(DECOR_STORAGE_KEY, String(val));
    } catch {
      // ignore storage errors
    }
  };

  const setCalendarMode = (next) => {
    if (next !== 'bars' && next !== 'covers') return;
    setCalendarModeState(next);
    try {
      localStorage.setItem(CAL_MODE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const updateShelfConfig = (patch) => {
    setShelfConfigState((prev) => {
      const merged = typeof patch === 'function' ? patch(prev) : { ...prev, ...patch };
      try {
        localStorage.setItem(SHELF_CONFIG_STORAGE_KEY, JSON.stringify(merged));
      } catch {
        // ignore storage errors
      }
      return merged;
    });
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.diaryTheme = diaryTheme;
  }, [diaryTheme]);

  const value = useMemo(
    () => ({
      diaryTheme,
      setDiaryTheme,
      themeMeta: DIARY_THEMES[diaryTheme] ?? DIARY_THEMES.night,
      shelfDecor,
      setShelfDecor,
      calendarMode,
      setCalendarMode,
      shelfConfig,
      updateShelfConfig,
    }),
    [diaryTheme, shelfDecor, calendarMode, shelfConfig],
  );

  return (
    <DiaryThemeContext.Provider value={value}>
      {children}
    </DiaryThemeContext.Provider>
  );
}

export function useDiaryTheme() {
  return useContext(DiaryThemeContext);
}
