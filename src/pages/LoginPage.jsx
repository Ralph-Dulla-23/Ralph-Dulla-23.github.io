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
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const { user, isOwner, login, loginWithGoogle } = useAuth();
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

  const handleGoogleSignIn = async () => {
    setError('');
    setIsGoogleSubmitting(true);
    try {
      const cred = await loginWithGoogle();
      if (cred?.user) {
        navigate(from, { replace: true });
      }
    } catch (err) {
      recordClientError('auth.googleLogin', err, { code: err?.code || 'unknown' });
      let message = 'Google sign-in failed. Please try again.';
      const errMsg = String(err?.message || '');
      if (
        err?.code === 'auth/popup-closed-by-user' ||
        err?.code === 'auth/cancelled-popup-request' ||
        /cancel/i.test(errMsg)
      ) {
        message = 'Google sign-in was cancelled.';
      } else if (err?.code === 'auth/not-owner') {
        message = 'That Google account does not match your diary owner account. Sign in with your owner email first, then link Google in Settings.';
      } else if (err?.code === 'auth/operation-not-allowed') {
        message = 'Google Sign-In is not enabled in Firebase Console yet (Authentication > Sign-in method > Google).';
      } else if (err?.code === 'auth/unauthorized-domain') {
        message = 'This domain is not authorized for Google Sign-In in Firebase Console.';
      } else if (err?.code === 'auth/account-exists-with-different-credential') {
        message = 'This email already uses password sign-in. Sign in with your password once, then link Google in Settings.';
      } else if (err?.code === 'auth/network-request-failed') {
        message = 'Network error. Please check your internet connection.';
      } else if (isNative && errMsg) {
        message = `Google sign-in failed: ${errMsg}`;
      }
      setError(message);
    } finally {
      setIsGoogleSubmitting(false);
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

          <div className="mb-5">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isSubmitting || isGoogleSubmitting}
              className="diary-press w-full min-h-[48px] px-4 rounded-full text-sm font-bold disabled:opacity-60 cursor-pointer flex items-center justify-center gap-2.5"
              style={{
                background: 'var(--t-paper-input-bg)',
                color: 'var(--t-paper-ink)',
                border: '1px solid var(--t-line-color)',
              }}
            >
              {isGoogleSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-current/25 border-t-current rounded-full animate-spin" />
                  Connecting Google...
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.65Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24Z" />
                    <path fill="#FBBC05" d="M5.25 14.27A7.2 7.2 0 0 1 4.87 12c0-.79.14-1.56.38-2.27v-3.1H1.25a12 12 0 0 0 0 10.74l4-3.1Z" />
                    <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.25 6.63l4 3.1C6.2 6.88 8.86 4.76 12 4.76Z" />
                  </svg>
                  Continue with Google
                </>
              )}
            </button>

            <div className="flex items-center gap-3 mt-5">
              <span className="h-px flex-1" style={{ background: 'var(--t-line-color)' }} />
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: 'var(--t-paper-muted)' }}>
                or email
              </span>
              <span className="h-px flex-1" style={{ background: 'var(--t-line-color)' }} />
            </div>
          </div>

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
