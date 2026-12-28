#!/usr/bin/env node
/**
 * Bundle budget gate for production dist/ output.
 * Fails (exit code 1) if any regression violates eager JS, CSS, font count,
 * realSpinesRegistry size, or recharts isolation budgets.
 */
import fs from 'node:fs';
import path from 'node:path';

const BUDGETS = {
  eagerJsMaxKb: 1350,
  mainCssMaxKb: 130,
  fontCountMax: 55,
  realSpinesMaxKb: 20,
};

const distDir = path.resolve(process.cwd(), 'dist');
const indexPath = path.join(distDir, 'index.html');
const assetsDir = path.join(distDir, 'assets');

if (!fs.existsSync(indexPath) || !fs.existsSync(assetsDir)) {
  console.error('FAIL check-bundle-budget: dist/index.html or dist/assets/ missing. Run `npm run build` first.');
  process.exit(1);
}

const indexHtml = fs.readFileSync(indexPath, 'utf8');
const assetFiles = fs.readdirSync(assetsDir);

// 1. Check that recharts-vendor is NOT eagerly referenced in dist/index.html <link>/<script>
const tagMatches = indexHtml.match(/<(?:link|script)\b[^>]*>/gi) || [];
const hasEagerRecharts = tagMatches.some((tag) => /recharts-vendor/i.test(tag));

// 2. Compute total eager preloaded JS raw size from <script src> and <link rel="modulepreload" href>
const eagerJsRelPaths = new Set();
for (const tag of tagMatches) {
  if (/^<script\b/i.test(tag)) {
    const srcMatch = tag.match(/\bsrc=["']([^"']+\.js)["']/i);
    if (srcMatch) eagerJsRelPaths.add(srcMatch[1]);
  } else if (/^<link\b/i.test(tag) && /\brel=["']modulepreload["']/i.test(tag)) {
    const hrefMatch = tag.match(/\bhref=["']([^"']+\.js)["']/i);
    if (hrefMatch) eagerJsRelPaths.add(hrefMatch[1]);
  }
}

let eagerJsBytes = 0;
for (const rel of eagerJsRelPaths) {
  const cleanRel = rel.replace(/^\.?\//, '');
  const fullPath = path.join(distDir, cleanRel);
  if (fs.existsSync(fullPath)) {
    eagerJsBytes += fs.statSync(fullPath).size;
  }
}
const eagerJsKb = eagerJsBytes / 1024;

// 3. Main CSS raw size (sum of stylesheet <link> files in index.html, fallback to largest .css in dist/assets)
const eagerCssRelPaths = new Set();
for (const tag of tagMatches) {
  if (/^<link\b/i.test(tag) && /\brel=["']stylesheet["']/i.test(tag)) {
    const hrefMatch = tag.match(/\bhref=["']([^"']+\.css)["']/i);
    if (hrefMatch) eagerCssRelPaths.add(hrefMatch[1]);
  }
}

let mainCssBytes = 0;
if (eagerCssRelPaths.size > 0) {
  for (const rel of eagerCssRelPaths) {
    const cleanRel = rel.replace(/^\.?\//, '');
    const fullPath = path.join(distDir, cleanRel);
    if (fs.existsSync(fullPath)) {
      mainCssBytes += fs.statSync(fullPath).size;
    }
  }
} else {
  const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));
  for (const f of cssFiles) {
    const size = fs.statSync(path.join(assetsDir, f)).size;
    if (size > mainCssBytes) mainCssBytes = size;
  }
}
const mainCssKb = mainCssBytes / 1024;

// 4. Font file count in dist/assets/
const fontExtensions = new Set(['.woff2', '.woff', '.ttf', '.otf']);
const fontCount = assetFiles.filter((f) => fontExtensions.has(path.extname(f).toLowerCase())).length;

// 5. realSpinesRegistry JS chunk size
const realSpinesFiles = assetFiles.filter((f) => /^realSpinesRegistry.*\.js$/i.test(f));
let realSpinesBytes = 0;
for (const f of realSpinesFiles) {
  realSpinesBytes += fs.statSync(path.join(assetsDir, f)).size;
}
const realSpinesKb = realSpinesBytes / 1024;

const rows = [
  {
    metric: 'No eager recharts-vendor in index.html',
    actual: hasEagerRecharts ? 'FOUND' : 'absent',
    budget: 'absent',
    pass: !hasEagerRecharts,
  },
  {
    metric: 'Eager preloaded JS (raw)',
    actual: `${eagerJsKb.toFixed(1)} KB`,
    budget: `<= ${BUDGETS.eagerJsMaxKb} KB`,
    pass: eagerJsKb <= BUDGETS.eagerJsMaxKb,
  },
  {
    metric: 'Main CSS (raw)',
    actual: `${mainCssKb.toFixed(1)} KB`,
    budget: `<= ${BUDGETS.mainCssMaxKb} KB`,
    pass: mainCssKb <= BUDGETS.mainCssMaxKb,
  },
  {
    metric: 'Bundled font files',
    actual: `${fontCount}`,
    budget: `<= ${BUDGETS.fontCountMax}`,
    pass: fontCount <= BUDGETS.fontCountMax,
  },
  {
    metric: 'realSpinesRegistry JS (raw)',
    actual: `${realSpinesKb.toFixed(1)} KB`,
    budget: `<= ${BUDGETS.realSpinesMaxKb} KB`,
    pass: realSpinesKb <= BUDGETS.realSpinesMaxKb,
  },
];

const pad = (val, width) => String(val).padEnd(width);
console.log('\nBundle Budget Report');
console.log('--------------------------------------------------------------------------');
console.log(`${pad('Metric', 40)} ${pad('Actual', 12)} ${pad('Budget', 14)} Status`);
console.log('--------------------------------------------------------------------------');
for (const row of rows) {
  console.log(
    `${pad(row.metric, 40)} ${pad(row.actual, 12)} ${pad(row.budget, 14)} ${row.pass ? 'PASS' : 'FAIL'}`,
  );
}
console.log('--------------------------------------------------------------------------\n');

const failed = rows.filter((r) => !r.pass);
if (failed.length > 0) {
  console.error(`FAIL check-bundle-budget: ${failed.length} budget check(s) failed.`);
  process.exit(1);
}
console.log('PASS check-bundle-budget: All bundle budgets satisfied.');
