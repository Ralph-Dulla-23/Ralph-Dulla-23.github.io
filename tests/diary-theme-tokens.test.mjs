import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('diary theme token stylesheet defines night, paper, and pop themes with GPU-safe keyframes and reduced-motion guard', () => {
  const css = fs.readFileSync(path.join(root, 'src/styles/diary-themes.css'), 'utf8');
  for (const theme of ['night', 'paper', 'pop']) {
    assert.match(css, new RegExp(`\\[data-diary-theme="${theme}"\\]`), `Missing ${theme} theme block`);
  }
  for (const token of ['--t-bg', '--t-surface', '--t-ink', '--t-accent', '--t-head', '--t-body', '--t-label', '--t-shelf', '--t-nav', '--t-paper', '--t-timer-bg', '--t-lamp']) {
    assert.ok(css.includes(token), `Missing required token ${token}`);
  }
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(css, /backdrop-filter:\s*blur/i, 'Diary overhaul CSS must not introduce backdrop-blur on Android WebView');
});

test('offline @fontsource families are imported in src/main.jsx including DM Sans 700 bold', () => {
  const main = fs.readFileSync(path.join(root, 'src/main.jsx'), 'utf8');
  for (const pkg of [
    '@fontsource/dm-sans/latin-700.css',
    '@fontsource/literata/latin-600.css',
    '@fontsource/figtree/latin-400.css',
    '@fontsource/figtree/latin-700.css',
    '@fontsource/caveat/latin-600.css',
    '@fontsource/bricolage-grotesque/latin-700.css',
  ]) {
    assert.ok(main.includes(pkg), `Missing offline font import ${pkg}`);
  }
});
