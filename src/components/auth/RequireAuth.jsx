import React from 'react';
import PropTypes from 'prop-types';
import { Navigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useDiaryTheme } from '../../context/DiaryThemeContext';

/**
 * Route protection wrapper.
 * Ensures the user is signed in and is the designated owner.
 */
export const RequireAuth = ({ children }) => {
  const { user, loading, isOwner, ownerUid, logout } = useAuth();
  const { diaryTheme, themeMeta } = useDiaryTheme();
  const location = useLocation();
  const isNative = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());
  const safeAreaStyle = {
    paddingTop: 'env(safe-area-inset-top, 0px)',
    paddingBottom: 'env(safe-area-inset-bottom, 0px)',
  };

  if (loading) {
    return (
      <div
        data-diary-theme={diaryTheme}
        className={`diary-app min-h-screen flex items-center justify-center ${themeMeta.isDark ? 'dark' : ''}`}
        style={safeAreaStyle}
      >
        <div
          className="w-8 h-8 border-2 rounded-full animate-spin"
          style={{ borderColor: 'var(--t-line-color)', borderTopColor: 'var(--t-accent)' }}
        />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!isOwner) {
    if (!ownerUid) {
      return (
        <div
          data-diary-theme={diaryTheme}
          className={`diary-app min-h-screen flex items-center justify-center px-6 py-12 ${themeMeta.isDark ? 'dark' : ''}`}
          style={safeAreaStyle}
        >
          <div className="diary-paper-card max-w-md w-full p-6 text-center">
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 font-bold text-xl"
              style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
            >
              !
            </div>
            <h2 className="diary-font-head text-xl font-bold mb-2">Owner UID Not Configured</h2>
            <p className="text-sm mb-6 leading-relaxed" style={{ color: 'var(--t-paper-muted)' }}>
              Diary write access is fail-closed. Please set{' '}
              <code
                className="px-1.5 py-0.5 rounded text-xs font-mono"
                style={{ background: 'var(--t-paper-input-bg)', border: '1px solid var(--t-line-color)' }}
              >
                VITE_OWNER_UID
              </code>{' '}
              in your environment configuration to enable owner access.
            </p>
            <div className="flex gap-3 justify-center">
              <button
                type="button"
                onClick={logout}
                className="diary-press min-h-[44px] px-4 rounded-full text-sm font-bold cursor-pointer"
                style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
              >
                Sign Out
              </button>
              {!isNative && (
                <Link
                  to="/portfolio"
                  className="diary-press min-h-[44px] px-5 rounded-full text-sm font-bold inline-flex items-center"
                  style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
                >
                  Back to Portfolio
                </Link>
              )}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        data-diary-theme={diaryTheme}
        className={`diary-app min-h-screen flex items-center justify-center px-6 py-12 ${themeMeta.isDark ? 'dark' : ''}`}
        style={safeAreaStyle}
      >
        <div className="diary-paper-card max-w-md w-full p-6 text-center">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 font-bold text-xl"
            style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
          >
            !
          </div>
          <h2 className="diary-font-head text-xl font-bold mb-2">Owner Access Only</h2>
          <p className="text-sm mb-6 leading-relaxed" style={{ color: 'var(--t-paper-muted)' }}>
            You are signed in as <span className="font-mono text-xs">{user.email}</span>, but write access to this diary is reserved for the owner account.
          </p>
          <div className="flex gap-3 justify-center">
            <button
              type="button"
              onClick={logout}
              className="diary-press min-h-[44px] px-4 rounded-full text-sm font-bold cursor-pointer"
              style={{ background: 'rgba(127, 110, 95, 0.14)', color: 'var(--t-paper-ink)' }}
            >
              Sign Out
            </button>
            {!isNative && (
              <Link
                to="/portfolio"
                className="diary-press min-h-[44px] px-5 rounded-full text-sm font-bold inline-flex items-center"
                style={{ background: 'var(--t-paper-accent)', color: 'var(--t-paper-on-accent)' }}
              >
                Back to Portfolio
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  return children;
};

RequireAuth.propTypes = {
  children: PropTypes.node.isRequired,
};

export default RequireAuth;
