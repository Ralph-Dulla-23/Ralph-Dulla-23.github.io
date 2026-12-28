import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { isChunkLoadError, recordClientError } from '../../lib/errorTelemetry';

const CHUNK_RELOAD_KEY = 'diary:chunk-reload-ts';
const CHUNK_RELOAD_WINDOW_MS = 30_000;

function tryOneTimeChunkReload() {
  if (typeof window === 'undefined') return false;
  try {
    const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || 0);
    const now = Date.now();
    if (!Number.isFinite(lastReload) || now - lastReload > CHUNK_RELOAD_WINDOW_MS) {
      window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // sessionStorage unavailable (e.g., strict privacy mode) — fall back to recovery UI
  }
  return false;
}

function isDiaryLocation() {
  if (typeof window === 'undefined') return false;
  const hash = window.location.hash || '';
  const pathname = window.location.pathname || '';
  return hash.startsWith('#/app') || hash.startsWith('#/login') || pathname.startsWith('/app');
}

export class DiaryErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    recordClientError('react.error_boundary', error, {
      hasComponentStack: Boolean(errorInfo?.componentStack),
    });

    if (isChunkLoadError(error)) {
      tryOneTimeChunkReload();
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (isDiaryLocation()) {
      return (
        <div
          role="alert"
          className="diary-app min-h-screen w-full flex items-center justify-center p-6"
          style={{
            backgroundColor: 'var(--t-bg)',
            color: 'var(--t-ink)',
            paddingTop: 'calc(1.5rem + env(safe-area-inset-top, 0px))',
            paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div
            className="max-w-md w-full rounded-3xl p-7 shadow-lg text-center space-y-4"
            style={{
              backgroundColor: 'var(--t-surface)',
              border: 'var(--t-line)',
            }}
          >
            <div
              aria-hidden="true"
              className="mx-auto w-12 h-12 rounded-2xl flex items-center justify-center text-xl font-semibold"
              style={{
                backgroundColor: 'var(--t-chip-bg)',
                color: 'var(--t-accent)',
              }}
            >
              !
            </div>

            <div className="space-y-1.5">
              <h1 className="diary-font-head text-xl font-bold tracking-tight">
                Something interrupted this view
              </h1>
              <p
                className="text-sm leading-relaxed"
                style={{ color: 'var(--t-muted)' }}
              >
                Your saved diary entries and library progress are safe. Try restoring this screen or reloading the app.
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleReset}
                className="diary-press w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-full text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
                style={{
                  backgroundColor: 'var(--t-accent)',
                  color: 'var(--t-on-accent)',
                }}
              >
                Try again
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="diary-press w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-full text-sm font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--t-chip-bg)',
                  border: 'var(--t-line)',
                  color: 'var(--t-ink)',
                }}
              >
                Reload app
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="min-h-screen w-full flex items-center justify-center p-6 bg-[#f9f9f9] dark:bg-[#030712] text-gray-900 dark:text-gray-100"
      >
        <div className="max-w-md w-full rounded-3xl p-7 shadow-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-center space-y-4">
          <div
            aria-hidden="true"
            className="mx-auto w-12 h-12 rounded-2xl flex items-center justify-center text-xl font-semibold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300"
          >
            !
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-display font-bold tracking-tight">
              Something interrupted this view
            </h1>
            <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
              Try restoring this screen or reloading the page.
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={this.handleReset}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-full text-sm font-semibold bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-full text-sm font-semibold border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer"
            >
              Reload page
            </button>
          </div>
        </div>
      </div>
    );
  }
}

DiaryErrorBoundary.propTypes = {
  children: PropTypes.node,
};

export default DiaryErrorBoundary;
