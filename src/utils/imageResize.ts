export interface ScaledDimensions {
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  resized: boolean;
}

export interface DownscaledImageResult extends ScaledDimensions {
  dataUrl: string;
  mimeType: string;
  byteSize: number;
}

/**
 * Pure aspect-ratio preserving dimension scaler for vision inputs.
 * Keeps images untouched when `maxEdge <= 0` or both dimensions are already `<= maxEdge`.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxEdge: number
): ScaledDimensions {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  if (!Number.isFinite(maxEdge) || maxEdge <= 0) {
    return {
      width: safeW,
      height: safeH,
      originalWidth: safeW,
      originalHeight: safeH,
      resized: false,
    };
  }
  const longest = Math.max(safeW, safeH);
  if (longest <= maxEdge) {
    return {
      width: safeW,
      height: safeH,
      originalWidth: safeW,
      originalHeight: safeH,
      resized: false,
    };
  }
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
    originalWidth: safeW,
    originalHeight: safeH,
    resized: true,
  };
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  return Math.floor((base64.length * 3) / 4);
}

/**
 * Downscales an image Data URL in the browser via Canvas so its longest edge is at most `maxEdge`.
 * Preserves aspect ratio and falls back gracefully if Canvas / Image decoding is unavailable.
 */
export async function downscaleImageDataUrl(
  dataUrl: string,
  maxEdge: number,
  quality = 0.9
): Promise<DownscaledImageResult> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return {
      dataUrl,
      mimeType: 'image/png',
      byteSize: estimateDataUrlBytes(dataUrl),
      width: 0,
      height: 0,
      originalWidth: 0,
      originalHeight: 0,
      resized: false,
    };
  }

  return new Promise<DownscaledImageResult>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const origW = img.naturalWidth || img.width || 1;
      const origH = img.naturalHeight || img.height || 1;
      const scaled = computeScaledDimensions(origW, origH, maxEdge);
      const mimeMatch = /^data:([^;]+);/i.exec(dataUrl);
      const originalMime = mimeMatch?.[1] || 'image/png';

      if (!scaled.resized) {
        resolve({
          dataUrl,
          mimeType: originalMime,
          byteSize: estimateDataUrlBytes(dataUrl),
          ...scaled,
        });
        return;
      }

      try {
        const canvas = document.createElement('canvas');
        canvas.width = scaled.width;
        canvas.height = scaled.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            dataUrl,
            mimeType: originalMime,
            byteSize: estimateDataUrlBytes(dataUrl),
            width: origW,
            height: origH,
            originalWidth: origW,
            originalHeight: origH,
            resized: false,
          });
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, scaled.width, scaled.height);

        const targetMime =
          originalMime === 'image/png' ? 'image/jpeg' : originalMime === 'image/webp' ? 'image/webp' : 'image/jpeg';
        const outUrl = canvas.toDataURL(targetMime, quality);
        resolve({
          dataUrl: outUrl,
          mimeType: targetMime,
          byteSize: estimateDataUrlBytes(outUrl),
          ...scaled,
        });
      } catch {
        resolve({
          dataUrl,
          mimeType: originalMime,
          byteSize: estimateDataUrlBytes(dataUrl),
          width: origW,
          height: origH,
          originalWidth: origW,
          originalHeight: origH,
          resized: false,
        });
      }
    };
    img.onerror = () => {
      resolve({
        dataUrl,
        mimeType: 'image/png',
        byteSize: estimateDataUrlBytes(dataUrl),
        width: 0,
        height: 0,
        originalWidth: 0,
        originalHeight: 0,
        resized: false,
      });
    };
    img.src = dataUrl;
  });
}
