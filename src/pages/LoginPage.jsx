import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { DIARY_THEMES, VALID_DIARY_THEMES, useDiaryTheme } from '../context/DiaryThemeContext';
import { recordClientError } from '../lib/errorTelemetry';
import { BsArrowLeft, BsPalette } from 'react-icons/bs';

const LoginPage = ({ darkMode, setDarkMode }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const { user, isOwner, login } = useAuth();
  const { diaryTheme, setDiaryTheme, themeMeta } = useDiaryTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const isNative = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());

  const fromState = location.state?.from;
  const from = fromState?.pathname
    ? `${fromState.pathname}${fromState.search || ''}${fromState.hash || ''}`
    : '/app/home';

  React.useEffect(() => {
    if (darkMode !== themeMeta.isDark) {
      setDarkMode(themeMeta.isDark);
    }
  }, [themeMeta.isDark, darkMode, setDarkMode]);

  React.useEffect(() => {
    if (user && isOwner) {
      navigate(from, { replace: true });
    }
  }, [user, isOwner, navigate, from]);

  const cycleTheme = () => {
    const idx = VALID_DIARY_THEMES.indexOf(diaryTheme);
    const next = VALID_DIARY_THEMES[(idx + 1) % VALID_DIARY_THEMES.length];
    setDiaryTheme(next);
    setDarkMode(DIARY_THEMES[next].isDark);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      recordClientError('auth.login', err, { code: err?.code || 'unknown' });
      let message = 'Failed to sign in. Please check your email and password.';
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password') {
        message = 'Invalid email or password.';
      } else if (err.code === 'auth/too-many-requests') {
        message = 'Too many failed login attempts. Please try again later.';
      } else if (err.code === 'auth/network-request-failed') {
        message = 'Network error. Please check your internet connection.';
      }
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      data-diary-theme={diaryTheme}
      className={`diary-app min-h-screen flex flex-col justify-between ${themeMeta.isDark ? 'dark' : ''}`}
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      {/* Top Bar */}
      <header className="max-w-md w-full mx-auto px-6 pt-6 flex items-center justify-between gap-2">
        {!isNative ? (
          <Link
            to="/portfolio"
            className="diary-press min-h-[44px] inline-flex items-center gap-2 text-sm font-semibold"
            style={{ color: 'var(--t-muted)' }}
          >
            <BsArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Portfolio
          </Link>
        ) : (
          <span className="diary-font-label text-xl" style={{ color: 'var(--t-accent)' }}>
            Reading Room
          </span>
        )}

        <button
          type="button"
          onClick={cycleTheme}
          className="diary-press min-h-[44px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer"
          style={{
            background: 'var(--t-surface)',
            color: 'var(--t-ink)',
            border: 'var(--t-line)',
          }}
          aria-label={`Switch theme (current: ${themeMeta.name})`}
        >
          <BsPalette className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
          <span>{themeMeta.name}</span>
        </button>
      </header>

      {/* Login Card */}
      <main className="max-w-md w-full mx-auto px-6 py-10">
        <div className="diary-paper-card p-7 sm:p-8">
          <div className="text-center mb-7">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3 text-lg font-bold diary-font-head"
              style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
            >
              RD
            </div>
            <h1 className="diary-font-head text-2xl font-semibold" style={{ color: 'var(--t-paper-ink)' }}>
              Diary Sign In
            </h1>
            <p className="text-xs mt-1" style={{ color: 'var(--t-paper-muted)' }}>
              Private reading room for books, games &amp; notes
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 p-3 rounded-xl text-xs font-semibold"
              style={{
                background: 'var(--t-danger-bg)',
                color: 'var(--t-danger-paper)',
                border: '1px solid var(--t-danger-border)',
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }} htmlFor="login-email">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="you@example.com"
                className="diary-paper-input px-3.5 py-2.5"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--t-paper-muted)' }} htmlFor="login-password">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••"
                className="diary-paper-input px-3.5 py-2.5"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="diary-press w-full mt-2 min-h-[48px] px-4 rounded-full text-sm font-bold disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2 shadow-sm"
              style={{
                background: 'var(--t-paper-accent)',
                color: 'var(--t-paper-on-accent)',
              }}
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-current/25 border-t-current rounded-full animate-spin" />
                  Signing in...
                </>
              ) : (
                'Sign In'
              )}
            </button>
          </form>
        </div>
      </main>

      {/* Footer */}
      <footer className="text-center py-6 text-xs" style={{ color: 'var(--t-muted)' }}>
        Ralph Dulla &middot; Private Diary
      </footer>
    </div>
  );
};

LoginPage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};

export default LoginPage;
