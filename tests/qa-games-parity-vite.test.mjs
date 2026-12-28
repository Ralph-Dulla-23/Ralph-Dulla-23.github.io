import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('P1 #4: vite.config.js pre-bundles recharts for dev server while preserving production chunk isolation', () => {
  const viteConfig = read('vite.config.js');
  assert.match(viteConfig, /optimizeDeps:\s*\{[\s\S]*include:\s*\[[^\]]*['"]recharts['"]/, 'recharts must be pre-bundled via optimizeDeps.include');
  assert.match(viteConfig, /'react-vendor':\s*\['react',\s*'react-dom',\s*'react-router-dom'\]/);
  assert.match(viteConfig, /'recharts-vendor':\s*\['recharts'\]/);
  assert.match(viteConfig, /assetsInlineLimit:\s*0/);
});

test('P1 #4: PublicGamesAnalytics guards non-array games, non-string dates, and sets ResponsiveContainer min bounds', () => {
  const src = read('src/components/library/PublicGamesAnalytics.jsx');
  assert.match(src, /Array\.isArray\(games\)/);
  assert.match(src, /minWidth=\{0\}\s+minHeight=\{220\}/);
  assert.doesNotMatch(src, /backdrop-blur/);
  assert.doesNotMatch(src, /transition-all/);
});

test('P2 #10: ShelfDecorStudioSheet supports mediaType="games" with game-specific copy while keeping books default unchanged', () => {
  const studio = read('src/components/library/ShelfDecorStudioSheet.jsx');
  assert.match(studio, /mediaType\s*=\s*['"]books['"]/);
  assert.match(studio, /mediaType:\s*PropTypes\.oneOf\(\['books',\s*'games'\]\)/);

  // Books default copy remains intact
  assert.match(studio, /title:\s*['"]Decorate your shelves['"]/);
  assert.match(studio, /styleHeading:\s*['"]Book spine covers['"]/);
  assert.match(studio, /label:\s*['"]Cover art['"]/);
  assert.match(studio, /label:\s*['"]Bookcloth['"]/);
  assert.match(studio, /dedupeTitle:\s*['"]Avoid duplicating Favorites in Finished['"]/);

  // Games copy overrides book-specific phrasing
  assert.match(studio, /title:\s*['"]Game shelf decor['"]/);
  assert.match(studio, /styleHeading:\s*['"]Game case display['"]/);
  assert.match(studio, /label:\s*['"]Case art['"]/);
  assert.match(studio, /label:\s*['"]Minimalist case['"]/);
  assert.match(studio, /label:\s*['"]Case stack['"]/);
  assert.match(studio, /label:\s*['"]Collector stack['"]/);
  assert.match(studio, /Keep your favorite games showcased once in the Favorites row\./);
  assert.doesNotMatch(studio, /backdrop-blur/);
  assert.doesNotMatch(studio, /transition-all/);
});

test('P2 #10: GamesPage passes mediaType="games", supports Platform (A–Z) sort, and wires Show covers + shelf decor styles', () => {
  const games = read('src/pages/app/GamesPage.jsx');
  assert.match(games, /<ShelfDecorStudioSheet[\s\S]*mediaType="games"/);
  assert.match(games, /\{\s*value:\s*['"]platform['"],\s*label:\s*['"]Platform \(A–Z\)['"]\s*\}/);
  assert.match(games, /if\s*\(sortBy === 'platform'\)/);
  assert.match(games, /\{\s*id:\s*['"]covers['"],\s*label:\s*['"]Show covers['"]\s*\}/);
  assert.match(games, /viewMode !== 'grid'/);
  assert.match(games, /ShelfHorizontalWireVine/);
  assert.match(games, /ShelfHangingLights/);
  assert.doesNotMatch(games, /backdrop-blur/);
  assert.doesNotMatch(games, /transition-all/);
});
