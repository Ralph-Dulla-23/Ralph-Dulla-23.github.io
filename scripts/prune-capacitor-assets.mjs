#!/usr/bin/env node
/**
 * Prunes portfolio-only heavy static files from dist/ when preparing an Android
 * Capacitor bundle so the APK doesn't ship PDF certificates, resume PDFs, or
 * standalone HTML portfolio demo pages.
 */
import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');

if (!fs.existsSync(distDir)) {
  console.error('prune-capacitor-assets: dist/ directory not found. Run `vite build` first.');
  process.exit(1);
}

let removedBytes = 0;
let removedFiles = 0;

function measurePath(targetPath) {
  if (!fs.existsSync(targetPath)) return { bytes: 0, files: 0 };
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) return { bytes: stat.size, files: 1 };
  if (stat.isDirectory()) {
    let bytes = 0;
    let files = 0;
    for (const entry of fs.readdirSync(targetPath)) {
      const sub = measurePath(path.join(targetPath, entry));
      bytes += sub.bytes;
      files += sub.files;
    }
    return { bytes, files };
  }
  return { bytes: 0, files: 0 };
}

function pruneTarget(targetPath, label) {
  if (!fs.existsSync(targetPath)) return;
  const { bytes, files } = measurePath(targetPath);
  fs.rmSync(targetPath, { recursive: true, force: true });
  removedBytes += bytes;
  removedFiles += files;
  const mb = (bytes / (1024 * 1024)).toFixed(2);
  console.log(`  - Pruned ${label} (${files} file${files === 1 ? '' : 's'}, ${mb} MB)`);
}

// 1. dist/assets/certificates/* (PDFs, uxph-participation.png, and any leftover certificate files)
const certsDir = path.join(distDir, 'assets', 'certificates');
if (fs.existsSync(certsDir)) {
  for (const entry of fs.readdirSync(certsDir)) {
    pruneTarget(path.join(certsDir, entry), `dist/assets/certificates/${entry}`);
  }
  try {
    fs.rmSync(certsDir, { recursive: true, force: true });
  } catch {
    // Ignore if already removed
  }
}

// 2. dist/assets/RalphDulla_Resume.pdf
pruneTarget(
  path.join(distDir, 'assets', 'RalphDulla_Resume.pdf'),
  'dist/assets/RalphDulla_Resume.pdf',
);

// 3. dist/pages
pruneTarget(path.join(distDir, 'pages'), 'dist/pages');

const totalMb = (removedBytes / (1024 * 1024)).toFixed(2);
console.log(
  `prune-capacitor-assets: Removed ${removedFiles} portfolio-only file(s) totaling ${totalMb} MB.`,
);
