function createAbortError() {
    if (typeof DOMException !== 'undefined') {
        return new DOMException('The operation was aborted.', 'AbortError');
    }
    const err = new Error('The operation was aborted.');
    err.name = 'AbortError';
    return err;
}

function createTimeoutError(timeoutMs) {
    const err = new Error(`Request timed out after ${timeoutMs}ms`);
    err.name = 'AbortError';
    err.code = 'ETIMEDOUT';
    return err;
}

/**
 * Wraps `fetch` with a bounded timeout and forwards any external AbortSignal.
 * Always cleans up timers and abort listeners in `finally`.
 *
 * @param {string | URL | Request} url
 * @param {RequestInit & { timeoutMs?: number }} [options={}]
 * @returns {Promise<Response>}
 */
export async function fetchWithTimeout(url, options = {}) {
    const { timeoutMs = 8000, signal, ...fetchInit } = options || {};

    if (signal?.aborted) {
        throw signal.reason || createAbortError();
    }

    const controller = new AbortController();
    let timedOut = false;
    let timeoutId = null;
    let onExternalAbort = null;

    if (signal) {
        onExternalAbort = () => {
            controller.abort(signal.reason || createAbortError());
        };
        signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        timeoutId = setTimeout(() => {
            timedOut = true;
            controller.abort(createTimeoutError(timeoutMs));
        }, timeoutMs);
    }

    try {
        return await fetch(url, { ...fetchInit, signal: controller.signal });
    } catch (err) {
        if (timedOut) {
            throw createTimeoutError(timeoutMs);
        }
        throw err;
    } finally {
        if (timeoutId !== null) {
            clearTimeout(timeoutId);
        }
        if (signal && onExternalAbort) {
            signal.removeEventListener('abort', onExternalAbort);
        }
    }
}
