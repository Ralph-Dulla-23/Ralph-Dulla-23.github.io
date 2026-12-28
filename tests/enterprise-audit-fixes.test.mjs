import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  recordClientError,
  getRecordedClientErrors,
  clearRecordedClientErrors,
  isChunkLoadError,
} from '../src/lib/errorTelemetry.js';
import { fetchWithTimeout } from '../src/lib/fetchWithTimeout.js';
import { getBookDescriptionAsync } from '../src/data/bookDescriptionsLoader.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('PERF-01: books.js does not statically import bookDescriptions.js and lazy loader resolves synopses', async () => {
  const booksSrc = read('src/data/books.js');
  assert.doesNotMatch(booksSrc, /import\s+bookDescriptions\s+from/);

  const desc = await getBookDescriptionAsync('Crooked Kingdom');
  assert.equal(typeof desc, 'string');
  assert.ok(desc.length > 20, 'Lazy description loader must resolve catalog book synopsis');
});

test('OBS-01: errorTelemetry keeps a bounded sanitized ring buffer and detects chunk load errors', () => {
  clearRecordedClientErrors();
  for (let i = 0; i < 40; i += 1) {
    recordClientError('unit-test', new Error(`Failure #${i} user@example.com`));
  }
  const entries = getRecordedClientErrors();
  assert.equal(entries.length, 30, 'Ring buffer must cap at 30 entries');
  assert.doesNotMatch(entries[0].message, /user@example\.com/, 'Emails must be redacted from error logs');
  assert.equal(isChunkLoadError(new Error('Failed to fetch dynamically imported module: /assets/foo.js')), true);
  assert.equal(isChunkLoadError(new Error('Normal validation error')), false);
  clearRecordedClientErrors();
});

test('NET-01: fetchWithTimeout aborts hung requests with ETIMEDOUT and cleans up', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (_url, { signal }) =>
    new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason || new Error('Aborted')), { once: true });
    });

  try {
    await assert.rejects(
      () => fetchWithTimeout('https://example.invalid/slow', { timeoutMs: 25 }),
      (err) => err && (err.code === 'ETIMEDOUT' || err.name === 'AbortError'),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('PERF-02, MOB-01, CI-01, DB-01, DB-02, FIN-01, FIN-02 structural audit contracts hold', () => {
  const appSrc = read('src/App.jsx');
  assert.match(appSrc, /DiaryErrorBoundary/);
  assert.match(appSrc, /const DiaryShell = lazy\(/);

  const mainSrc = read('src/main.jsx');
  assert.match(mainSrc, /installGlobalErrorHandlers/);
  assert.match(mainSrc, /DiaryErrorBoundary/);

  const dbSrc = read('src/lib/db.js');
  assert.match(dbSrc, /writeBatch/);
  assert.match(dbSrc, /runWithConcurrency/);
  assert.match(dbSrc, /stripOversizedInlineMedia/);

  const repoSrc = read('src/domain/repository/diaryRepository.js');
  assert.match(repoSrc, /where\b/);
  assert.match(repoSrc, /limit\b/);

  const firebaseJson = JSON.parse(read('firebase.json'));
  assert.equal(firebaseJson.firestore.indexes, 'firestore.indexes.json');
  const indexesJson = JSON.parse(read('firestore.indexes.json'));
  assert.ok(Array.isArray(indexesJson.indexes) && indexesJson.indexes.length >= 3);

  const verifyYml = read('.github/workflows/verify.yml');
  assert.match(verifyYml, /npm run build/);
  assert.match(verifyYml, /verify:budget/);
  assert.match(verifyYml, /release:gates/);

  const steamYml = read('.github/workflows/steam-sync.yml');
  assert.match(steamYml, /timeout-minutes:\s*5/);

  const syncSteam = read('scripts/sync-steam.mjs');
  assert.match(syncSteam, /No stat changes detected/);
  assert.match(syncSteam, /AbortSignal\.timeout/);

  const goalsSrc = read('src/components/diary/ReadingGoals.jsx');
  assert.match(goalsSrc, /goalsCache/);
  assert.match(goalsSrc, /clearReadingGoalsCache/);
});
