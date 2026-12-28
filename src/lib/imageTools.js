// Client-side offline image compression & optional cover dominant-color extraction.
// Keeps custom uploaded book covers & physical spine photos compact (<=32KB WebP/JPEG)
// so they work offline on Web + Capacitor Android without exceeding Firestore or localStorage quotas.

export function readImageFileToSource(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No image selected.'));
      return;
    }
    if (!/^image\/(jpeg|png|webp|gif|avif)/i.test(file.type)) {
      reject(new Error('Please choose a JPG, PNG, or WebP image.'));
      return;
    }
    if (file.size > 16 * 1024 * 1024) {
      reject(new Error('Image is larger than 16 MB. Please choose a smaller photo.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the selected image.'));
      img.onload = () => {
        resolve({ dataUrl, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Crops a normalized rectangle ({ x, y, width, height } in 0..1) from a data URL or CORS-enabled image URL
 * and compresses it cleanly to a compact offline WebP/JPEG data URL.
 */
export function cropImageRegionToDataUrl(
  sourceUrl,
  region,
  { maxWidth = 120, maxHeight = 380, quality = 0.8, maxBytes = 28_000, rotateDegrees = 0 } = {},
) {
  return new Promise((resolve, reject) => {
    if (!sourceUrl || typeof document === 'undefined') {
      reject(new Error('No source image available to crop.'));
      return;
    }
    const img = new Image();
    if (!sourceUrl.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onerror = () => reject(new Error('Could not load image for cropping (host may block cross-origin cropping).'));
    img.onload = () => {
      try {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const rx = Math.max(0, Math.min(1, Number(region?.x) || 0));
        const ry = Math.max(0, Math.min(1, Number(region?.y) || 0));
        const rw = Math.max(0.01, Math.min(1 - rx, Number(region?.width) || 1));
        const rh = Math.max(0.01, Math.min(1 - ry, Number(region?.height) || 1));

        const sx = Math.round(rx * iw);
        const sy = Math.round(ry * ih);
        const sw = Math.max(4, Math.round(rw * iw));
        const sh = Math.max(4, Math.round(rh * ih));

        const deg = ((Number(rotateDegrees) || 0) % 360 + 360) % 360;
        const swapped = deg === 90 || deg === 270;
        const rotSrcW = swapped ? sh : sw;
        const rotSrcH = swapped ? sw : sh;

        const scale = Math.min(1, maxWidth / rotSrcW, maxHeight / rotSrcH);
        const targetW = Math.max(16, Math.round(rotSrcW * scale));
        const targetH = Math.max(24, Math.round(rotSrcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');

        if (deg === 0) {
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
        } else {
          ctx.save();
          ctx.translate(targetW / 2, targetH / 2);
          ctx.rotate((deg * Math.PI) / 180);
          const drawW = swapped ? targetH : targetW;
          const drawH = swapped ? targetW : targetH;
          ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();
        }

        let q = quality;
        let output = canvas.toDataURL('image/webp', q);
        if (!output.startsWith('data:image/webp')) {
          output = canvas.toDataURL('image/jpeg', q);
        }
        while (output.length * 0.75 > maxBytes && q > 0.35) {
          q -= 0.1;
          const candidate = canvas.toDataURL(output.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg', q);
          if (candidate.length >= output.length) break;
          output = candidate;
        }
        resolve(output);
      } catch {
        reject(new Error('This image host blocks canvas cropping. Use Direct URL or upload the photo locally.'));
      }
    };
    img.src = sourceUrl;
  });
}

export function compressImageFileToDataUrl(
  file,
  { maxWidth = 280, maxHeight = 420, quality = 0.78, maxBytes = 42_000 } = {},
) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No image selected.'));
      return;
    }
    if (!/^image\/(jpeg|png|webp|gif|avif)/i.test(file.type)) {
      reject(new Error('Please choose a JPG, PNG, or WebP image.'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('Image is larger than 12 MB. Please choose a smaller photo.'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the selected image.'));
      img.onload = () => {
        try {
          const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, targetW, targetH);

          const mime = 'image/webp';
          let q = quality;
          let output = canvas.toDataURL(mime, q);
          if (!output.startsWith('data:image/webp')) {
            output = canvas.toDataURL('image/jpeg', q);
          }

          // Step down quality if larger than target byte budget
          while (output.length * 0.75 > maxBytes && q > 0.35) {
            q -= 0.1;
            const candidate = canvas.toDataURL(output.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg', q);
            if (candidate.length >= output.length) break;
            output = candidate;
          }
          resolve(output);
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Extracts a rich bookcloth-friendly dominant color from a cover image URL.
 * Gracefully returns null if CORS blocks pixel reads.
 */
export function extractDominantColorFromUrl(imageUrl) {
  return new Promise((resolve) => {
    if (!imageUrl || typeof document === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const w = 24;
        const h = 36;
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 200) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          // Prefer rich mid-tone bookcloth pixels over pure white/black borders
          const midWeight = 1 - Math.abs(lum - 0.45);
          const weight = Math.max(0.15, sat * 2.2 + midWeight);
          rSum += r * weight;
          gSum += g * weight;
          bSum += b * weight;
          weightSum += weight;
        }

        if (weightSum <= 0) {
          resolve(null);
          return;
        }
        resolve(rgbToHex(rSum / weightSum, gSum / weightSum, bSum / weightSum));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}
