/* eslint-disable react-refresh/only-export-components */
import React, { Suspense, createContext, lazy, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BsHouse,
  BsBook,
  BsCalendar3,
  BsJournalText,
  BsSliders,
  BsPlusLg,
  BsPalette,
  BsPerson,
  BsBoxArrowRight,
} from 'react-icons/bs';
import { useAuth } from '../../context/AuthContext';
import { useTimer } from '../../context/TimerContext';
import { DIARY_THEMES, VALID_DIARY_THEMES, useDiaryTheme } from '../../context/DiaryThemeContext';
import { PRIMARY_DIARY_TABS, getActiveTab } from './navigationConfig';
import { prefetchRoute, scheduleDiaryWarmup } from '../../lib/routePrefetch';
import { recordClientError } from '../../lib/errorTelemetry';
import { DiaryToast } from '../ui/DiarySheetModal';
import ActiveTimerTray from '../timer/ActiveTimerTray';

const QuickActionModal = lazy(() =>
  import('./QuickActionModal').then((m) => ({ default: m.QuickActionModal })),
);
const ActivityTimerReviewModal = lazy(() => import('../timer/ActivityTimerReviewModal'));
const ImmersiveReadingTimer = lazy(() => import('../reading/ImmersiveReadingTimer'));
const ReadingSessionResult = lazy(() => import('../reading/ReadingSessionResult'));

const icons = { BsHouse, BsBook, BsCalendar3, BsJournalText, BsSliders };
const TAB_ORDER = PRIMARY_DIARY_TABS.map((t) => t.id);
const DiaryFrameContext = createContext(null);

export function useDiaryToast() {
  const frame = useContext(DiaryFrameContext);
  return frame?.notify || (() => {});
}

function DiaryScreen({ title, children }) {
  const frame = useContext(DiaryFrameContext);
  useEffect(() => {
    frame?.setTitle(title || 'My Diary');
  }, [frame, title]);
  const animClass = frame?.transitionClass || 'diary-screen-enter';
  return (
    <div key={frame?.routeKey || 'screen'} className={`${animClass} min-w-0`}>
      {children}
    </div>
  );
}

DiaryScreen.propTypes = { title: PropTypes.string, children: PropTypes.node };

function DiaryFrame({ children, darkMode, setDarkMode }) {
  const { logout } = useAuth();
  const { activeTimer } = useTimer();
  const { diaryTheme, setDiaryTheme, themeMeta } = useDiaryTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const isNative = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());

  const [title, setTitle] = useState('My Diary');
  const [quickActionOpen, setQuickActionOpen] = useState(false);
  const [firestoreError, setFirestoreError] = useState(null);
  const [toast, setToast] = useState('');

  const scrollPositions = useRef(new Map());
  const currentRouteRef = useRef(location.pathname);
  const inAppDepthRef = useRef(0);
  const [lastLibraryPath, setLastLibraryPath] = useState('/app/library/books');

  // Track previous route/tab in state (React's adjusting-state-during-render pattern)
  // so transitionClass is ready on frame 1 with zero ref reads during render or post-commit swap.
  const [navState, setNavState] = useState(() => ({
    route: location.pathname,
    tab: getActiveTab(location.pathname),
    transitionClass: 'diary-screen-enter',
  }));
  if (navState.route !== location.pathname) {
    const toTab = getActiveTab(location.pathname);
    const fromTab = navState.tab;
    let nextTransition = 'diary-screen-enter';
    if (fromTab === 'home' && toTab === 'library') {
      nextTransition = 'diary-anim-in-zoom';
    } else if (fromTab && toTab && fromTab !== toTab) {
      const fromIdx = TAB_ORDER.indexOf(fromTab);
      const toIdx = TAB_ORDER.indexOf(toTab);
      nextTransition = toIdx > fromIdx ? 'diary-anim-in-r' : 'diary-anim-in-l';
    }
    setNavState({ route: location.pathname, tab: toTab, transitionClass: nextTransition });
    if (
      (location.pathname === '/app/library/books' || location.pathname === '/app/library/games') &&
      lastLibraryPath !== location.pathname
    ) {
      setLastLibraryPath(location.pathname);
    }
  }
  const transitionClass = navState.transitionClass;

  const notify = useCallback((msg) => setToast(msg), []);

  // Keep App-level darkMode strictly synchronized with the active Diary theme so
  // switching themes in Settings or Header never leaves html.dark stuck ON/OFF.
  useEffect(() => {
    if (darkMode !== themeMeta.isDark) {
      setDarkMode(themeMeta.isDark);
    }
  }, [themeMeta.isDark, darkMode, setDarkMode]);

  const activeTabId = useMemo(() => {
    if (location.pathname.startsWith('/app/insights') && location.state?.from === '/app/settings') {
      return 'settings';
    }
    return getActiveTab(location.pathname);
  }, [location.pathname, location.state]);

  const activeTabIndex = Math.max(0, TAB_ORDER.indexOf(activeTabId));
  const isDetail = /^\/app\/(books|games)\/[^/]+/.test(location.pathname) || location.pathname.startsWith('/app/insights');

  const frameContext = useMemo(
    () => ({
      setTitle,
      transitionClass,
      routeKey: location.pathname,
      notify,
    }),
    [transitionClass, location.pathname, notify],
  );

  useEffect(() => {
    const onError = (event) => setFirestoreError(event.detail?.message || 'Firestore access denied.');
    window.addEventListener('diary:firestore-access-error', onError);
    return () => window.removeEventListener('diary:firestore-access-error', onError);
  }, []);

  useEffect(() => scheduleDiaryWarmup(), []);

  useEffect(() => {
    const previousRoute = currentRouteRef.current;
    if (previousRoute !== location.pathname) {
      inAppDepthRef.current += 1;
      scrollPositions.current.set(previousRoute, window.scrollY);
      currentRouteRef.current = location.pathname;
      window.scrollTo({ top: scrollPositions.current.get(location.pathname) || 0, behavior: 'instant' });
      setQuickActionOpen(false);
    }
  }, [location.pathname]);

  const handleBack = () => {
    if (location.state?.from && typeof location.state.from === 'string') {
      navigate(location.state.from);
      return;
    }
    if (inAppDepthRef.current > 0) {
      inAppDepthRef.current = Math.max(0, inAppDepthRef.current - 1);
      navigate(-1);
      return;
    }
    if (location.pathname.startsWith('/app/insights')) {
      navigate('/app/home');
      return;
    }
    const fallback = location.pathname.includes('/games/')
      ? '/app/library/games'
      : '/app/library/books';
    navigate(fallback);
  };

  const cycleTheme = () => {
    const idx = VALID_DIARY_THEMES.indexOf(diaryTheme);
    const next = VALID_DIARY_THEMES[(idx + 1) % VALID_DIARY_THEMES.length];
    setDiaryTheme(next);
    setDarkMode(DIARY_THEMES[next].isDark);
    setToast(`Theme: ${DIARY_THEMES[next].name}`);
  };

  const handleQuickLogout = async () => {
    if (activeTimer) {
      setToast('Finish and save (or discard) your active timer before signing out.');
      return;
    }
    try {
      await logout();
      navigate(isNative ? '/login' : '/portfolio');
    } catch (error) {
      recordClientError('diary_shell.logout', error);
      setToast(`Sign out failed: ${error.message}`);
    }
  };

  return (
    <DiaryFrameContext.Provider value={frameContext}>
      <div
        data-diary-theme={diaryTheme}
        className={`diary-app min-h-screen overflow-x-clip flex flex-col ${themeMeta.isDark ? 'dark' : ''}`}
      >
        {/* Minimal themed top bar */}
        <header
          className="diary-header sticky top-0 z-40"
          style={{
            paddingTop: 'env(safe-area-inset-top, 0px)',
            backgroundColor: 'var(--t-bg)',
            borderBottom: '1px solid var(--t-line-color)',
          }}
        >
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {isDetail ? (
                <button
                  type="button"
                  className="diary-icon-button diary-press shrink-0"
                  style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
                  onClick={handleBack}
                  aria-label="Go back"
                >
                  <span aria-hidden="true">←</span>
                </button>
              ) : null}
              <NavLink
                to="/app/home"
                className="diary-font-head font-semibold tracking-tight text-[17px] sm:text-lg truncate"
                aria-label="Diary Home"
              >
                {title}
              </NavLink>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={cycleTheme}
                className="diary-press shrink-0 min-w-[44px] min-h-[44px] px-3 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-bold"
                style={{
                  background: 'var(--t-surface)',
                  color: 'var(--t-ink)',
                  border: 'var(--t-line)',
                }}
                aria-label={`Switch diary theme (current: ${themeMeta.name})`}
                title={`Theme: ${themeMeta.name}`}
              >
                <BsPalette className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
                <span className="hidden sm:inline">{themeMeta.name}</span>
              </button>

              {!isNative && (
                <NavLink
                  to="/portfolio"
                  className="diary-icon-button diary-press min-w-[44px] min-h-[44px]"
                  style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
                  aria-label="View public portfolio"
                  title="Public portfolio"
                >
                  <BsPerson className="w-4 h-4" aria-hidden="true" />
                </NavLink>
              )}

              <button
                type="button"
                onClick={handleQuickLogout}
                className="diary-icon-button diary-press min-w-[44px] min-h-[44px] hidden sm:inline-flex"
                style={{ background: 'var(--t-surface)', color: 'var(--t-ink)', border: 'var(--t-line)' }}
                aria-label="Sign out"
                title="Sign out"
              >
                <BsBoxArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </header>

        {firestoreError && (
          <div role="alert" className="max-w-4xl w-full mx-auto px-4 sm:px-6 pt-3">
            <div
              className="flex items-start gap-3 p-3 rounded-2xl text-sm"
              style={{
                background: 'var(--t-surface)',
                color: 'var(--t-ink)',
                border: '1.5px solid var(--t-accent)',
              }}
            >
              <p className="flex-1">{firestoreError}</p>
              <button
                type="button"
                onClick={() => setFirestoreError(null)}
                aria-label="Dismiss database error"
                className="min-w-10 min-h-10 font-bold"
              >
                ×
              </button>
            </div>
          </div>
        )}

        <main
          id="diary-main"
          className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6"
          style={{
            paddingBottom: activeTimer
              ? 'var(--t-shell-bottom-clearance-timer, calc(13rem + env(safe-area-inset-bottom, 0px)))'
              : 'var(--t-shell-bottom-clearance, calc(8.5rem + env(safe-area-inset-bottom, 0px)))',
          }}
        >
          {children}
        </main>

        {/* Global Quick Add FAB (elevates above ActiveTimerTray so it stays reachable mid-session) */}
        <button
          type="button"
          onClick={() => setQuickActionOpen(true)}
          className="diary-fab diary-press fixed z-40 right-4 md:right-[max(1rem,calc((100vw-52rem)/2))] w-[52px] h-[52px] rounded-full inline-flex items-center justify-center shadow-xl"
          style={{
            bottom: activeTimer
              ? 'calc(10.65rem + env(safe-area-inset-bottom, 0px))'
              : 'calc(6.2rem + env(safe-area-inset-bottom, 0px))',
            background: 'var(--t-accent)',
            color: 'var(--t-on-accent)',
          }}
          aria-label="Quick add a book, game, session or note"
          title="Quick add"
        >
          <BsPlusLg className="w-5 h-5" aria-hidden="true" />
        </button>

        {/* Floating 5-Tab Pill Bottom Navigation with GPU Sliding Indicator */}
        <nav
          aria-label="Primary Diary Navigation"
          className="diary-bottom-nav fixed z-40 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(440px,calc(100vw-2rem))]"
          style={{ bottom: 'max(0.85rem, env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="diary-pill-nav relative p-1.5 h-[66px]">
            {/* Sliding active capsule */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-1.5 bottom-1.5 left-1.5"
              style={{ width: 'calc((100% - 12px) / 5)' }}
            >
              <div
                className="diary-pill-indicator w-full h-full"
                style={{ transform: `translate3d(${activeTabIndex * 100}%, 0, 0)` }}
              />
            </div>

            <div className="relative grid grid-cols-5 h-full">
              {PRIMARY_DIARY_TABS.map((tab) => {
                const IconComponent = icons[tab.iconName] || BsBook;
                const selected = activeTabId === tab.id;
                const targetPath = tab.id === 'library' ? lastLibraryPath : tab.path;
                return (
                  <NavLink
                    key={tab.id}
                    to={targetPath}
                    aria-current={selected ? 'page' : undefined}
                    aria-label={tab.label}
                    onPointerEnter={() => prefetchRoute(targetPath)}
                    onFocus={() => prefetchRoute(targetPath)}
                    onTouchStart={() => prefetchRoute(targetPath)}
                    className="diary-press min-h-[44px] min-w-[44px] flex flex-col items-center justify-center gap-0.5 rounded-[26px] transition-colors duration-200"
                    style={{
                      color: selected ? 'var(--t-nav-on-ink)' : 'var(--t-nav-ink)',
                    }}
                  >
                    <IconComponent className="w-[19px] h-[19px]" aria-hidden="true" />
                    <span className="text-[10px] font-bold leading-none mt-0.5">{tab.label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        </nav>

        <ActiveTimerTray />
        <Suspense fallback={null}>
          <ActivityTimerReviewModal />
          <ImmersiveReadingTimer />
          <ReadingSessionResult />
          {quickActionOpen && (
            <QuickActionModal isOpen={quickActionOpen} onClose={() => setQuickActionOpen(false)} />
          )}
        </Suspense>
        <DiaryToast message={toast} onDismiss={() => setToast('')} />
      </div>
    </DiaryFrameContext.Provider>
  );
}

DiaryFrame.propTypes = {
  children: PropTypes.node,
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};

export function DiaryShell({ children, title = 'My Diary', darkMode, setDarkMode }) {
  const existingFrame = useContext(DiaryFrameContext);
  if (existingFrame) return <DiaryScreen title={title}>{children}</DiaryScreen>;
  return (
    <DiaryFrame darkMode={darkMode} setDarkMode={setDarkMode}>
      <DiaryScreen title={title}>{children}</DiaryScreen>
    </DiaryFrame>
  );
}

DiaryShell.propTypes = {
  children: PropTypes.node,
  title: PropTypes.string,
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};

export default DiaryShell;
