const MAX_BUFFER_ENTRIES = 30;
const MAX_MESSAGE_LENGTH = 200;

const recordedErrors = [];
let globalHandlersInstalled = false;

const CHUNK_ERROR_PATTERN =
  /ChunkLoadError|Loading chunk \d+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

function sanitizeText(raw, maxLength = MAX_MESSAGE_LENGTH) {
  const str = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/(token|key|secret|password|auth)=([^&\s]+)/gi, '$1=[redacted]')
    .trim();

  if (str.length <= maxLength) return str;
  return `${str.slice(0, maxLength - 1)}…`;
}

function sanitizeExtra(extra) {
  if (!extra || typeof extra !== 'object') return undefined;
  const safe = {};
  let count = 0;
  for (const [key, value] of Object.entries(extra)) {
    if (count >= 6) break;
    if (/token|key|secret|password|email|auth|cookie/i.test(key)) continue;
    if (typeof value === 'boolean' || typeof value === 'number') {
      safe[key] = value;
      count += 1;
    } else if (typeof value === 'string') {
      safe[key] = sanitizeText(value, 80);
      count += 1;
    }
  }
  return count > 0 ? safe : undefined;
}

/**
 * Detects stale Vite / ES module dynamic-import or chunk-load failures.
 */
export function isChunkLoadError(error) {
  if (!error) return false;
  const name = typeof error === 'object' ? String(error.name || '') : '';
  const message =
    typeof error === 'string'
      ? error
      : typeof error === 'object'
        ? String(error.message || '')
        : '';
  return CHUNK_ERROR_PATTERN.test(name) || CHUNK_ERROR_PATTERN.test(message);
}

/**
 * Records a sanitized client error into a bounded 30-entry ring buffer.
 * Strips secrets and PII and truncates messages to 200 characters.
 */
export function recordClientError(source, error, extra = {}) {
  const rawMessage =
    typeof error === 'string'
      ? error
      : error && typeof error === 'object' && 'message' in error
        ? error.message
        : error != null
          ? String(error)
          : 'Unknown error';

  const entry = {
    timestamp: new Date().toISOString(),
    source: sanitizeText(source || 'unknown', 64),
    message: sanitizeText(rawMessage || 'Unknown error', MAX_MESSAGE_LENGTH),
  };

  if (error && typeof error === 'object' && error.name && error.name !== 'Error') {
    entry.name = sanitizeText(error.name, 48);
  }

  const safeExtra = sanitizeExtra(extra);
  if (safeExtra) {
    entry.extra = safeExtra;
  }

  recordedErrors.push(entry);
  while (recordedErrors.length > MAX_BUFFER_ENTRIES) {
    recordedErrors.shift();
  }

  return entry;
}

/**
 * Returns a snapshot copy of the bounded client error ring buffer.
 */
export function getRecordedClientErrors() {
  return [...recordedErrors];
}

/**
 * Clears recorded client errors (primarily for tests).
 */
export function clearRecordedClientErrors() {
  recordedErrors.length = 0;
}

/**
 * Idempotently installs window error and unhandledrejection listeners.
 */
export function installGlobalErrorHandlers() {
  if (globalHandlersInstalled || typeof window === 'undefined') {
    return globalHandlersInstalled;
  }

  window.addEventListener('error', (event) => {
    const err = event?.error || event?.message || 'Unhandled window error';
    recordClientError('window.error', err, {
      lineno: typeof event?.lineno === 'number' ? event.lineno : undefined,
      colno: typeof event?.colno === 'number' ? event.colno : undefined,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    recordClientError('window.unhandledrejection', event?.reason || 'Unhandled promise rejection');
  });

  globalHandlersInstalled = true;
  return true;
}
