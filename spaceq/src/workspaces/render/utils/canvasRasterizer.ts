/**
 * Converts a 2D patent sheet URL (including inline SVG data URIs from the vault)
 * into a crisp PNG data URL on a solid white drafting background so Gemini Vision
 * can inspect every technical line accurately during a Re-Render pass.
 */
export async function rasterizeDrawingSheetToPng(
  imageUrl: string,
  targetWidth = 720,
  targetHeight = 520
): Promise<string | null> {
  if (!imageUrl) return null;

  // Already a supported raster data URL — pass straight through
  if (/^data:image\/(?:png|jpeg|webp);base64,/i.test(imageUrl)) {
    return imageUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = Math.min(targetWidth, Math.max(360, img.naturalWidth || targetWidth));
        const h = Math.min(targetHeight, Math.max(260, img.naturalHeight || targetHeight));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}
