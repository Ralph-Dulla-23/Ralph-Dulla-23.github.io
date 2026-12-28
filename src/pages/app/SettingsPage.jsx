import React, { useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  BsBarChart,
  BsBoxArrowRight,
  BsCheck2,
  BsChevronRight,
  BsCloudUpload,
  BsDownload,
  BsFileEarmarkArrowUp,
  BsPerson,
  BsShieldCheck,
  BsSpeedometer2,
} from 'react-icons/bs';
import { DiaryShell, useDiaryToast } from '../../components/diary/DiaryShell';
import { useAuth } from '../../context/AuthContext';
import { useTimer } from '../../context/TimerContext';
import { DIARY_THEMES, VALID_DIARY_THEMES, useDiaryTheme } from '../../context/DiaryThemeContext';
import { exportUserData, downloadJsonBackup, getAllSessions, getDiaryRepository } from '../../lib/db';
import { previewLegacySessionMigration } from '../../domain/legacySessionMigration';
import { buildDiaryRestorePlan, restoreDiaryBackup } from '../../services/diaryRestore';
import { db } from '../../lib/firebase';
import { measureFramePacing } from '../../lib/framePacing';
import { checkOwnerFirestoreAccess } from '../../lib/firebaseAccessCheck';
import { recordClientError } from '../../lib/errorTelemetry';
import { DiaryConfirmSheet } from '../../components/ui/DiarySheetModal';

export default function SettingsPage({ darkMode, setDarkMode }) {
  const { user, logout, hasGoogleLinked, linkGoogleAccount } = useAuth();
  const { activeTimer } = useTimer();
  const navigate = useNavigate();
  const isNative = typeof window !== 'undefined' && Boolean(window.Capacitor?.isNativePlatform?.());
  const {
    diaryTheme,
    setDiaryTheme,
    shelfDecor,
    setShelfDecor,
    calendarMode,
    setCalendarMode,
  } = useDiaryTheme();

  const restoreInputRef = useRef(null);
  const [busyAction, setBusyAction] = useState(null);
  const [restoreProgress, setRestoreProgress] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const notify = useDiaryToast();

  const askConfirm = ({ title, message, confirmLabel, destructive = false }) =>
    new Promise((resolve) => {
      setConfirmDialog({
        title,
        message,
        confirmLabel,
        destructive,
        onConfirm: () => {
          setConfirmDialog(null);
          resolve(true);
        },
        onCancel: () => {
          setConfirmDialog(null);
          resolve(false);
        },
      });
    });

  const handleBackup = async () => {
    if (!user || busyAction) return;
    setBusyAction('backup');
    try {
      const data = await exportUserData(user.uid);
      if (!data.isCloudComplete) {
        const proceed = await askConfirm({
          title: 'Partial backup warning',
          message: 'Cloud data could not be fully verified. Partial backups are for archive inspection only and cannot be imported via Restore backup. Download anyway?',
          confirmLabel: 'Download partial',
        });
        if (!proceed) return;
      }
      await downloadJsonBackup(data);
      notify('Diary JSON backup downloaded.');
    } catch (error) {
      recordClientError('settings.backup', error);
      notify(`Export failed: ${error.message}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestoreFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !user || busyAction) return;
    setBusyAction('restore');
    try {
      if (file.size > 25_000_000) throw new Error('Backup exceeds the 25 MB import limit.');
      const backup = JSON.parse(await file.text());
      const plan = buildDiaryRestorePlan(backup, user.uid);
      if (!plan.documentCount) throw new Error('No diary documents found.');
      const proceed = await askConfirm({
        title: 'Restore missing records?',
        message: `Preview found ${plan.documentCount} records. Existing cloud records will be skipped and never overwritten. Published shelf records will not be restored.`,
        confirmLabel: 'Restore records',
      });
      if (!proceed) return;
      const result = await restoreDiaryBackup(db, plan, (progress) => {
        setRestoreProgress(progress);
      });
      notify(`Restored ${result.restored} missing records (${result.skipped} existing preserved).`);
    } catch (error) {
      recordClientError('settings.restore', error);
      notify(`Restore stopped: ${error.message}`);
    } finally {
      setRestoreProgress(null);
      setBusyAction(null);
    }
  };

  const handleLegacyMigration = async () => {
    if (!user?.uid || busyAction) return;
    setBusyAction('migrate');
    try {
      const repo = getDiaryRepository(user.uid);
      const [sessions, state] = await Promise.all([getAllSessions(user.uid), repo.getImportState()]);
      const preview = previewLegacySessionMigration(sessions, state.sessions || []);
      if (!preview.eligible.length) {
        notify(`No legacy sessions need copying (${preview.skipped.length} already canonical).`);
        return;
      }
      const proceed = await askConfirm({
        title: 'Migrate legacy reading sessions?',
        message: `Copy ${preview.eligible.length} valid legacy sessions into the canonical collection without deleting originals. Ensure you have a backup first.`,
        confirmLabel: 'Copy sessions',
      });
      if (!proceed) return;
      let copied = 0;
      for (const session of preview.eligible) {
        await repo.createSession(session);
        copied += 1;
      }
      notify(`Copied ${copied} legacy reading sessions cleanly.`);
    } catch (error) {
      recordClientError('settings.legacy_migration', error);
      notify(`Migration stopped: ${error.message}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleMeasureFrames = async () => {
    if (busyAction) return;
    setBusyAction('frames');
    notify('Measuring 8s of frame pacing — switch tabs or scroll now...');
    try {
      const v = await measureFramePacing({ durationMs: 8000 });
      notify(
        v.hidden
          ? 'Measurement stopped when the app went to background.'
          : `Pacing: ${v.averageFps.toFixed(1)} FPS avg, ${v.p95FrameMs.toFixed(1)}ms p95, ${v.slowFrames60Hz}/${v.frames} slow frames.`,
      );
    } catch (err) {
      recordClientError('settings.frame_pacing', err);
      notify(`Frame measurement failed: ${err.message}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCheckFirebase = async () => {
    if (busyAction) return;
    setBusyAction('firebase');
    try {
      const rows = await checkOwnerFirestoreAccess();
      const summary = rows.map((r) => `${r.collection}: ${r.allowed ? 'OK' : r.code || 'DENIED'}`).join(' · ');
      notify(summary);
    } catch (err) {
      recordClientError('settings.firebase_check', err);
      notify(`Permission check failed: ${err.message}`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleLinkGoogle = async () => {
    if (!user || busyAction || hasGoogleLinked) return;
    setBusyAction('link-google');
    try {
      await linkGoogleAccount();
      notify('Google Sign-In linked to your diary account.');
    } catch (error) {
      recordClientError('settings.linkGoogle', error, { code: error?.code || 'unknown' });
      let message = error?.message || 'Could not link Google account.';
      if (error?.code === 'auth/provider-already-linked') {
        message = 'Google Sign-In is already linked to this account.';
      } else if (error?.code === 'auth/credential-already-in-use') {
        message = 'That Google account is already attached to another Firebase user.';
      } else if (error?.code === 'auth/operation-not-allowed') {
        message = 'Enable Google in Firebase Console (Authentication > Sign-in method) first.';
      } else if (error?.code === 'auth/popup-closed-by-user') {
        message = 'Google linking was cancelled.';
      }
      notify(message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleLogout = async () => {
    if (activeTimer) {
      notify('Finish and save (or discard) your active timer session before signing out.');
      return;
    }
    const proceed = await askConfirm({
      title: 'Sign out of Diary?',
      message: isNative ? 'You will return to the sign-in screen.' : 'You will return to your public portfolio.',
      confirmLabel: 'Sign out',
      destructive: true,
    });
    if (!proceed) return;
    try {
      await logout();
      navigate(isNative ? '/login' : '/portfolio');
    } catch (error) {
      recordClientError('settings.logout', error);
      notify(`Sign out failed: ${error.message}`);
    }
  };

  return (
    <DiaryShell title="Settings" darkMode={darkMode} setDarkMode={setDarkMode}>
      <div className="space-y-6 pb-8">
        <div>
          <h1 className="diary-font-head text-3xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--t-muted)' }}>
            {user?.email || 'Personal Diary Preferences'}
          </p>
        </div>

        {/* Theme Switcher */}
        <section aria-labelledby="settings-theme-heading" className="space-y-3">
          <h2 id="settings-theme-heading" className="diary-font-head text-lg font-semibold">
            Diary theme
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {VALID_DIARY_THEMES.map((id) => {
              const meta = DIARY_THEMES[id];
              const selected = diaryTheme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setDiaryTheme(id);
                    setDarkMode(meta.isDark);
                  }}
                  aria-pressed={selected}
                  className="diary-press diary-surface p-4 text-left flex flex-col justify-between gap-3 relative"
                  style={{
                    borderColor: selected ? 'var(--t-accent)' : 'var(--t-line-color)',
                    borderWidth: selected ? '2px' : undefined,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {meta.swatch.map((hex) => (
                        <span
                          key={hex}
                          className="w-5 h-5 rounded-full"
                          style={{ background: hex, border: '1px solid var(--t-line-color)' }}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    {selected && (
                      <span
                        className="w-6 h-6 rounded-full inline-flex items-center justify-center"
                        style={{ background: 'var(--t-accent)', color: 'var(--t-on-accent)' }}
                        aria-hidden="true"
                      >
                        <BsCheck2 className="w-4 h-4" />
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="diary-font-head font-semibold text-base">{meta.name}</div>
                    <div className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--t-muted)' }}>
                      {meta.tagline}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Shelf & Calendar Preferences */}
        <section aria-labelledby="settings-prefs-heading" className="diary-surface divide-y" style={{ borderColor: 'var(--t-line-color)' }}>
          <div className="p-4 flex items-center justify-between gap-4">
            <div>
              <div id="settings-prefs-heading" className="font-semibold text-sm">Living shelf decor</div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--t-muted)' }}>
                Show living shelf props, hanging vines, and fairy lights on your bookshelves.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={shelfDecor}
              onClick={() => setShelfDecor(!shelfDecor)}
              className="diary-press shrink-0 h-11 w-16 rounded-full p-1.5 transition-colors inline-flex items-center"
              style={{
                background: shelfDecor ? 'var(--t-accent)' : 'rgba(127, 110, 95, 0.28)',
              }}
            >
              <span
                className="block w-8 h-8 rounded-full transition-transform"
                style={{
                  background: shelfDecor ? 'var(--t-on-accent)' : 'var(--t-surface)',
                  transform: shelfDecor ? 'translateX(20px)' : 'translateX(0)',
                }}
              />
            </button>
          </div>

          <div className="p-4 flex items-center justify-between gap-4" style={{ borderColor: 'var(--t-line-color)' }}>
            <div>
              <div className="font-semibold text-sm">Calendar cell display</div>
              <div className="text-xs mt-0.5" style={{ color: 'var(--t-muted)' }}>
                Choose compact activity bars or mini book covers on calendar days.
              </div>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-full" style={{ background: 'rgba(127, 110, 95, 0.16)' }}>
              {['bars', 'covers'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setCalendarMode(mode)}
                  className="diary-press px-3.5 min-h-[44px] rounded-full text-xs font-bold capitalize"
                  style={{
                    background: calendarMode === mode ? 'var(--t-accent)' : 'transparent',
                    color: calendarMode === mode ? 'var(--t-on-accent)' : 'var(--t-ink)',
                  }}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Insights & Public Portfolio */}
        <section className="diary-surface overflow-hidden">
          <NavLink
            to="/app/insights"
            state={{ from: '/app/settings' }}
            className="diary-press flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px]"
            style={isNative ? undefined : { borderBottom: '1px solid var(--t-line-color)' }}
          >
            <span className="flex items-center gap-3 text-sm font-semibold">
              <BsBarChart className="w-4 h-4" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
              Reading insights &amp; yearly goals
            </span>
            <BsChevronRight className="opacity-50" aria-hidden="true" />
          </NavLink>
          {!isNative && (
            <NavLink
              to="/portfolio"
              className="diary-press flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px]"
            >
              <span className="flex items-center gap-3 text-sm font-semibold">
                <BsPerson className="w-4 h-4" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
                View public portfolio &amp; shelf
              </span>
              <BsChevronRight className="opacity-50" aria-hidden="true" />
            </NavLink>
          )}
        </section>

        {/* Data, Backup & Diagnostics */}
        <section className="diary-surface overflow-hidden">
          <button
            type="button"
            onClick={handleBackup}
            disabled={!!busyAction}
            className="diary-press w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left disabled:opacity-50"
            style={{ borderBottom: '1px solid var(--t-line-color)' }}
          >
            <span className="flex items-center gap-3 text-sm font-semibold">
              <BsDownload className="w-4 h-4" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
              {busyAction === 'backup' ? 'Preparing backup...' : 'Export JSON backup'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            disabled={!!busyAction}
            className="diary-press w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left disabled:opacity-50"
            style={{ borderBottom: '1px solid var(--t-line-color)' }}
          >
            <span className="flex items-center gap-3 text-sm font-semibold">
              <BsCloudUpload className="w-4 h-4" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
              {busyAction === 'restore'
                ? restoreProgress?.total
                  ? `Restoring (${restoreProgress.completed}/${restoreProgress.total})...`
                  : 'Restoring...'
                : 'Restore backup (missing records only)'}
            </span>
          </button>

          <NavLink
            to="/app/library/books?action=import"
            className="diary-press flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px]"
            style={{ borderBottom: '1px solid var(--t-line-color)' }}
          >
            <span className="flex items-center gap-3 min-w-0">
              <BsFileEarmarkArrowUp className="w-4 h-4 shrink-0" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">Import Bookmory backup</span>
                <span className="block text-xs mt-0.5" style={{ color: 'var(--t-muted)' }}>
                  Import converted .json or .md stats &amp; reading sessions
                </span>
              </span>
            </span>
            <BsChevronRight className="opacity-50 shrink-0" aria-hidden="true" />
          </NavLink>

          <button
            type="button"
            onClick={handleLegacyMigration}
            disabled={!!busyAction}
            className="diary-press w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left disabled:opacity-50"
            style={{ borderBottom: '1px solid var(--t-line-color)' }}
          >
            <span className="flex items-center gap-3 text-sm font-semibold">
              <BsDownload className="w-4 h-4" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
              {busyAction === 'migrate' ? 'Migrating...' : 'Migrate legacy reading sessions'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleMeasureFrames}
            disabled={!!busyAction}
            className="diary-press w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left disabled:opacity-50"
            style={{ borderBottom: '1px solid var(--t-line-color)' }}
          >
            <span className="flex items-center gap-3 text-sm font-semibold">
              <BsSpeedometer2 className="w-4 h-4" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
              Measure interaction frame pacing (8s)
            </span>
          </button>

          <button
            type="button"
            onClick={handleCheckFirebase}
            disabled={!!busyAction}
            className="diary-press w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left disabled:opacity-50"
            style={!isNative ? { borderBottom: '1px solid var(--t-line-color)' } : undefined}
          >
            <span className="flex items-center gap-3 text-sm font-semibold">
              <BsShieldCheck className="w-4 h-4" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
              Check Firebase permissions
            </span>
          </button>

          {!isNative && (
            <button
              type="button"
              onClick={handleLinkGoogle}
              disabled={!!busyAction || hasGoogleLinked}
              className="diary-press w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[52px] text-left disabled:opacity-70"
            >
              <span className="flex items-center gap-3 text-sm font-semibold">
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.65Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.45 1.15-4.08 1.15-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24Z" />
                  <path fill="#FBBC05" d="M5.25 14.27A7.2 7.2 0 0 1 4.87 12c0-.79.14-1.56.38-2.27v-3.1H1.25a12 12 0 0 0 0 10.74l4-3.1Z" />
                  <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.25 6.63l4 3.1C6.2 6.88 8.86 4.76 12 4.76Z" />
                </svg>
                {hasGoogleLinked
                  ? 'Google Sign-In linked'
                  : busyAction === 'link-google'
                    ? 'Linking Google...'
                    : 'Link Google Sign-In'}
              </span>
              {hasGoogleLinked ? (
                <BsCheck2 className="w-4 h-4 shrink-0" style={{ color: 'var(--t-accent)' }} aria-hidden="true" />
              ) : (
                <BsChevronRight className="opacity-50" aria-hidden="true" />
              )}
            </button>
          )}
        </section>

        {/* Sign Out */}
        <button
          type="button"
          onClick={handleLogout}
          className="diary-press w-full min-h-[52px] rounded-full font-bold text-sm flex items-center justify-center gap-2"
          style={{
            background: 'var(--t-danger-bg)',
            color: 'var(--t-danger)',
            border: '1px solid var(--t-danger-border)',
          }}
        >
          <BsBoxArrowRight className="w-4 h-4" aria-hidden="true" />
          Sign out
        </button>

        <input
          ref={restoreInputRef}
          type="file"
          accept="application/json,.json"
          aria-label="Select full diary backup to restore"
          onChange={handleRestoreFile}
          className="sr-only"
        />
      </div>

      {confirmDialog && (
        <DiaryConfirmSheet
          isOpen
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          destructive={confirmDialog.destructive}
          onConfirm={confirmDialog.onConfirm}
          onCancel={confirmDialog.onCancel}
        />
      )}
    </DiaryShell>
  );
}

SettingsPage.propTypes = {
  darkMode: PropTypes.bool.isRequired,
  setDarkMode: PropTypes.func.isRequired,
};
