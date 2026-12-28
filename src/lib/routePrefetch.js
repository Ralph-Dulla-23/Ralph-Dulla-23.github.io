export const routeImporters = {
  portfolio: () => import('../pages/PortfolioHomePage'),
  library: () => import('../pages/LibraryPage'),
  login: () => import('../pages/LoginPage'),
  games: () => import('../pages/app/GamesPage'),
  books: () => import('../pages/app/BooksPage'),
  home: () => import('../pages/app/HomePage'),
  calendar: () => import('../pages/app/CalendarPage'),
  journal: () => import('../pages/app/JournalPage'),
  insights: () => import('../pages/app/InsightsPage'),
  settings: () => import('../pages/app/SettingsPage'),
  bookDetail: () => import('../pages/app/BookDetailPage'),
  gameDetail: () => import('../pages/app/GameDetailPage'),
};

const prefetched = new Set();
let warmupCompleted = false;

function resolveRouteKey(path) {
  if (!path || typeof path !== 'string') return null;
  if (Object.prototype.hasOwnProperty.call(routeImporters, path)) return path;

  const clean = path.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';

  if (clean === '/' || clean === '/portfolio') return 'portfolio';
  if (clean === '/library' || clean === '/stats') return 'library';
  if (clean === '/login') return 'login';
  if (clean === '/app' || clean === '/app/home') return 'home';
  if (clean === '/app/library' || clean === '/app/library/books' || clean === '/app/books') return 'books';
  if (clean === '/app/library/games' || clean === '/app/games') return 'games';
  if (clean === '/app/calendar') return 'calendar';
  if (clean === '/app/journal' || clean === '/app/notes') return 'journal';
  if (clean === '/app/insights') return 'insights';
  if (clean === '/app/settings') return 'settings';
  if (/^\/app\/books\/[^/]+$/.test(clean)) return 'bookDetail';
  if (/^\/app\/games\/[^/]+$/.test(clean)) return 'gameDetail';

  return null;
}

export function prefetchRoute(path) {
  const key = resolveRouteKey(path);
  if (!key || prefetched.has(key)) return;

  const importer = routeImporters[key];
  if (!importer) return;

  prefetched.add(key);
  Promise.resolve()
    .then(() => importer())
    .catch(() => {
      prefetched.delete(key);
    });
}

const DIARY_WARMUP_KEYS = ['home', 'books', 'games', 'calendar', 'journal'];

export function scheduleDiaryWarmup() {
  if (warmupCompleted || typeof window === 'undefined') return () => {};
  if (typeof navigator !== 'undefined' && navigator.connection?.saveData) {
    return () => {};
  }

  const runWarmup = () => {
    if (warmupCompleted) return;
    warmupCompleted = true;
    for (const key of DIARY_WARMUP_KEYS) {
      prefetchRoute(key);
    }
  };

  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(runWarmup, { timeout: 1500 });
    return () => {
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(id);
      }
    };
  }

  const timerId = window.setTimeout(runWarmup, 1200);
  return () => window.clearTimeout(timerId);
}
