import React, { useCallback, useEffect, useState, lazy, Suspense } from 'react';
import PropTypes from 'prop-types';
import { HashRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ActivityTimerProvider } from './context/TimerContext';
import { DiaryThemeProvider } from './context/DiaryThemeContext';
import RequireAuth from './components/auth/RequireAuth';
import DiaryErrorBoundary from './components/ui/DiaryErrorBoundary';
import { routeImporters } from './lib/routePrefetch';

const DiaryShell = lazy(() => import('./components/diary/DiaryShell'));

const PortfolioPage = lazy(routeImporters.portfolio);
const LibraryPage = lazy(routeImporters.library);
const LoginPage = lazy(routeImporters.login);
const GamesPage = lazy(routeImporters.games);
const BooksPage = lazy(routeImporters.books);
const DiaryHomePage = lazy(routeImporters.home);
const CalendarPage = lazy(routeImporters.calendar);
const JournalPage = lazy(routeImporters.journal);
const InsightsPage = lazy(routeImporters.insights);
const SettingsPage = lazy(routeImporters.settings);
const BookDetailPage = lazy(routeImporters.bookDetail);
const GameDetailPage = lazy(routeImporters.gameDetail);

function readPortfolioThemePreference() {
  if (typeof window === 'undefined') return false;
  try {
    const stored = window.localStorage.getItem('theme');
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
  } catch {
    // localStorage unavailable (restricted webview or private browsing)
  }
  return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
}

function ScrollToTop() {
  const location = useLocation();
  useEffect(() => {
    if (!location.pathname.startsWith('/app')) window.scrollTo(0, 0);
  }, [location.pathname]);
  return null;
}

function DocumentThemeSync({ portfolioDarkMode, diaryDarkMode }) {
  const location = useLocation();
  const isDiaryRoute = location.pathname.startsWith('/app') || location.pathname.startsWith('/login');
  const effectiveDark = isDiaryRoute ? diaryDarkMode : portfolioDarkMode;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', effectiveDark);
    document.documentElement.style.backgroundColor = effectiveDark ? '#030712' : '#f9f9f9';
  }, [effectiveDark]);

  return null;
}

DocumentThemeSync.propTypes = {
  portfolioDarkMode: PropTypes.bool.isRequired,
  diaryDarkMode: PropTypes.bool.isRequired,
};

function PageLoader() {
  const isDiary =
    typeof window !== 'undefined' &&
    (window.location.hash.startsWith('#/app') ||
      window.location.hash.startsWith('#/login') ||
      window.location.pathname.startsWith('/app'));
  return (
    <div
      className={
        isDiary
          ? 'diary-app min-h-screen w-full flex items-center justify-center'
          : 'min-h-screen w-full bg-[#f9f9f9] dark:bg-[#030712] flex items-center justify-center'
      }
      aria-label="Loading..."
    >
      <div
        className="w-8 h-8 border-2 rounded-full animate-spin"
        style={
          isDiary
            ? { borderColor: 'var(--t-line-color)', borderTopColor: 'var(--t-accent)' }
            : { borderColor: 'rgba(156,163,175,0.35)', borderTopColor: '#111827' }
        }
      />
    </div>
  );
}

function RootRoute({ darkMode, setDarkMode }) {
  // If running inside Capacitor native Android wrapper, redirect root to /app/home
  if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
    return <Navigate to="/app/home" replace />;
  }
  return <PortfolioPage darkMode={darkMode} setDarkMode={setDarkMode} />;
}

RootRoute.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};

function App() {
  const [portfolioDarkMode, setPortfolioDarkModeState] = useState(readPortfolioThemePreference);
  const [diaryDarkMode, setDiaryDarkMode] = useState(false);

  const setPortfolioDarkMode = useCallback((nextOrUpdater) => {
    setPortfolioDarkModeState((prev) => {
      const next = typeof nextOrUpdater === 'function' ? Boolean(nextOrUpdater(prev)) : Boolean(nextOrUpdater);
      try {
        window.localStorage.setItem('theme', next ? 'dark' : 'light');
      } catch {
        // Ignore storage quota or restricted-mode errors
      }
      return next;
    });
  }, []);

  return (
    <AuthProvider>
      <DiaryThemeProvider>
        <ActivityTimerProvider>
        <HashRouter>
          <ScrollToTop />
          <DocumentThemeSync portfolioDarkMode={portfolioDarkMode} diaryDarkMode={diaryDarkMode} />
          <DiaryErrorBoundary>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              {/* Public Portfolio */}
              <Route path="/" element={<RootRoute darkMode={portfolioDarkMode} setDarkMode={setPortfolioDarkMode} />} />
              <Route path="/portfolio" element={<PortfolioPage darkMode={portfolioDarkMode} setDarkMode={setPortfolioDarkMode} />} />

              {/* Public Stats & Shelf */}
              <Route path="/library" element={<LibraryPage darkMode={portfolioDarkMode} setDarkMode={setPortfolioDarkMode} initialTab="books" />} />
              <Route path="/stats" element={<LibraryPage darkMode={portfolioDarkMode} setDarkMode={setPortfolioDarkMode} initialTab="games" />} />

              {/* Owner Sign In */}
              <Route path="/login" element={<LoginPage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />

              {/* One persistent shell and one set of timer overlays across diary routes. */}
              <Route
                path="/app"
                element={
                  <RequireAuth>
                    <DiaryShell darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode}>
                      <Outlet />
                    </DiaryShell>
                  </RequireAuth>
                }
              >
                <Route index element={<Navigate to="home" replace />} />
                <Route path="home" element={<DiaryHomePage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />
                <Route path="library" element={<Navigate to="/app/library/books" replace />} />
                <Route path="library/books" element={<BooksPage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />
                <Route path="library/games" element={<GamesPage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />
                <Route path="calendar" element={<CalendarPage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />
                <Route path="journal" element={<JournalPage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />
                <Route path="notes" element={<Navigate to="/app/journal" replace />} />
                <Route path="insights" element={<InsightsPage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />
                <Route path="settings" element={<SettingsPage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />
                <Route path="books/:id" element={<BookDetailPage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />
                <Route path="games/:id" element={<GameDetailPage darkMode={diaryDarkMode} setDarkMode={setDiaryDarkMode} />} />
                <Route path="books" element={<Navigate to="/app/library/books" replace />} />
                <Route path="games" element={<Navigate to="/app/library/games" replace />} />
              </Route>

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          </DiaryErrorBoundary>
        </HashRouter>
        </ActivityTimerProvider>
      </DiaryThemeProvider>
    </AuthProvider>
  );
}

export default App;