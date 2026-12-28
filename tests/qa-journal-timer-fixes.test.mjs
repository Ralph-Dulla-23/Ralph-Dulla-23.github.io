import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function extractComputeSteppedEndPage(source) {
  const match = source.match(/function computeSteppedEndPage\([\s\S]*?\n\}/);
  assert.ok(match, 'ActivityTimerReviewModal must define computeSteppedEndPage');
  return new Function(`${match[0]}; return computeSteppedEndPage;`)();
}

test('P1 #2: JournalPage mobile masonry card stacks badge above action bar and fits all 3 buttons inside 174px card bounds', () => {
  const journal = read('src/pages/app/JournalPage.jsx');
  assert.doesNotMatch(journal, /backdrop-blur/);
  assert.doesNotMatch(journal, /transition-all/);

  // Card container protects against horizontal overflow on 2-column mobile masonry
  assert.match(journal, /diary-journal-card[^"]*min-w-0\s+overflow-hidden/);

  // Header stacks vertically on narrow mobile (<sm) and stays single-row on desktop (sm:)
  assert.match(journal, /flex flex-col sm:flex-row sm:items-start sm:justify-between/);

  // Action bar keeps all 3 buttons inside mobile card bounds (negative right margin only on sm:)
  assert.match(journal, /flex items-center justify-end gap-0\.5 sm:gap-0 w-full sm:w-auto min-w-0 sm:shrink-0 sm:-mr-2 sm:-mt-2/);
  assert.doesNotMatch(journal, /flex items-center gap-0 -mr-2 -mt-2/);

  // All 3 action buttons retain accessible labels and 44px targets while allowing safe narrow shrink
  for (const label of ['Edit entry', 'Share highlight', 'Delete entry']) {
    assert.ok(journal.includes(`aria-label="${label}"`), `Missing action button: ${label}`);
  }
  assert.match(journal, /w-11 h-11 min-w-0 shrink sm:shrink-0 sm:min-w-\[44px\] sm:min-h-\[44px\]/);

  // Verify mathematical fit on 390px viewport (174px card - 24px p-3 padding = 150px inner width)
  const cardWidth = 174;
  const mobilePaddingX = 12 * 2;
  const innerWidth = cardWidth - mobilePaddingX; // 150px
  const threeButtonsPlusGaps = 3 * 44 + 2 * 2; // 136px
  assert.ok(threeButtonsPlusGaps <= innerWidth, `3 action buttons (${threeButtonsPlusGaps}px) must fit inside ${innerWidth}px inner card width`);
});

test('P2 #8: ActivityTimerReviewModal uses pure functional setEndPage updater for lossless rapid clicks', () => {
  const modal = read('src/components/timer/ActivityTimerReviewModal.jsx');
  assert.doesNotMatch(modal, /backdrop-blur/);
  assert.doesNotMatch(modal, /transition-all/);

  // Must use functional state updater rather than stale closure reading endPage directly
  assert.match(modal, /setEndPage\(\(prev\)\s*=>\s*computeSteppedEndPage\(prev,\s*step,\s*startPage,\s*totalPages\)\)/);
  assert.doesNotMatch(modal, /changeEnd\(Math\.max\(/);

  // Stepper buttons disable double-tap zoom / text selection for rapid mobile taps
  assert.match(modal, /aria-label="One page less"[\s\S]{0,160}touch-manipulation/);
  assert.match(modal, /aria-label="One page more"[\s\S]{0,160}touch-manipulation/);

  // Simulate rapid batched sequential clicks through React's functional updater queue
  const computeSteppedEndPage = extractComputeSteppedEndPage(modal);
  const runBatch = (initial, steps, minStart, totalPages) =>
    steps.reduce((prev, step) => computeSteppedEndPage(prev, step, minStart, totalPages), initial);

  // QA repro: starting at page 5, two rapid +10 clicks must land on 25 (not 15)
  assert.equal(runBatch(5, [10, 10], 5, 300), 25);
  // Rapid mixed sequence: +10, +10, +1, +1, -1, -10 => 5 + 11 = 16
  assert.equal(runBatch(5, [10, 10, 1, 1, -1, -10], 5, 300), 16);
  // Upper clamping to totalPages
  assert.equal(runBatch(290, [10, 10, 1], 5, 300), 300);
  // Lower clamping to startPage (never drops below startPage or 0)
  assert.equal(runBatch(12, [-10, -10, -1], 5, 300), 5);
  assert.equal(runBatch(2, [-10, -1], 0, 100), 0);
  // Unbounded totalPages (null / 0)
  assert.equal(runBatch(10, [10, 10, 10], 10, null), 40);
  // Empty string input from keyboard mode recovers cleanly from startPage
  assert.equal(runBatch('', [10, 10], 5, 300), 25);
  // Numeric string from keyboard mode increments cleanly without string concatenation
  assert.equal(runBatch('15', [10, 1], 5, 300), 26);
});

test('P3 #11: ImmersiveReadingTimer pendant lamp mode pill clears lampshade rim and pull-cord on mobile and desktop', () => {
  const timer = read('src/components/reading/ImmersiveReadingTimer.jsx');
  assert.doesNotMatch(timer, /backdrop-blur/);
  assert.doesNotMatch(timer, /transition-all/);

  // Extract lamp widths and natural dimensions + pill top offsets
  const lampWidthMatch = timer.match(/w-\[(\d+)px\]\s+sm:w-\[(\d+)px\]/);
  assert.ok(lampWidthMatch, 'Pendant lamp button must declare explicit mobile and desktop widths');
  const mobileLampWidth = Number(lampWidthMatch[1]);
  const desktopLampWidth = Number(lampWidthMatch[2]);

  // Verify natural WebP dimensions (172x230) and rendered height including +6px pull animation
  const webp = fs.readFileSync(path.join(root, 'src/assets/decor/reading-pendant-lamp.webp'));
  assert.equal(webp.toString('ascii', 12, 16), 'VP8X');
  const natWidth = 1 + (webp[24] | (webp[25] << 8) | (webp[26] << 16));
  const natHeight = 1 + (webp[27] | (webp[28] << 8) | (webp[29] << 16));
  const aspect = natHeight / natWidth;

  const pullTravelPx = 6;
  const mobileLampBottomMax = mobileLampWidth * aspect + pullTravelPx;
  const desktopLampBottomMax = desktopLampWidth * aspect + pullTravelPx;

  const pillTopMatch = timer.match(/top-\[(\d+)px\]\s+sm:top-\[(\d+)px\][^"]*whitespace-nowrap/);
  assert.ok(pillTopMatch, 'Lamp mode pill must declare explicit mobile/desktop top offsets and whitespace-nowrap');
  const mobilePillTop = Number(pillTopMatch[1]);
  const desktopPillTop = Number(pillTopMatch[2]);

  assert.ok(
    mobilePillTop >= Math.ceil(mobileLampBottomMax) + 4,
    `Mobile pill top (${mobilePillTop}px) must sit cleanly below pendant lamp bottom (${mobileLampBottomMax.toFixed(1)}px)`,
  );
  assert.ok(
    desktopPillTop >= Math.ceil(desktopLampBottomMax) + 4,
    `Desktop pill top (${desktopPillTop}px) must sit cleanly below pendant lamp bottom (${desktopLampBottomMax.toFixed(1)}px)`,
  );

  // Confirm OdometerClock remains mounted and lamp pill stays GPU-composited (opacity transition only)
  assert.match(timer, /<OdometerClock\s+clockText=\{clockText\}\s*\/>/);
  assert.match(timer, /transition-opacity duration-300/);
});
