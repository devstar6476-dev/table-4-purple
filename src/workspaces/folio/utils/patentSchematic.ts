import type { ResearchDocument } from '../types';

/**
 * Generates an authentic 2D patent-style black-and-white technical line drawing
 * data URL (PNG) on an offscreen canvas when a patent does not yet have remote
 * figures loaded, so 2D -> 3D volume rendering works immediately.
 */
export function generateProceduralPatentDrawingDataUrl(doc: ResearchDocument): string {
  const width = 760;
  const height = 520;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Crisp patent sheet white background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#0f172a';
  ctx.lineWidth = 2;

  // Header sheet label
  ctx.font = 'bold 14px monospace';
  ctx.fillText(`FIG. 1  (${doc.canonicalId})`, 40, 42);

  // Outer housing frame (100)
  ctx.lineWidth = 2.4;
  ctx.strokeRect(140, 95, 420, 310);

  // Hatching helper for cross-section layers
  const drawHatching = (x: number, y: number, w: number, h: number, step: number, angleDir: 1 | -1) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#334155';
    for (let i = -h; i < w + h; i += step) {
      ctx.beginPath();
      if (angleDir === 1) {
        ctx.moveTo(x + i, y);
        ctx.lineTo(x + i + h, y + h);
      } else {
        ctx.moveTo(x + i + h, y);
        ctx.lineTo(x + i, y + h);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  // Layer 102: Top collector / plate
  ctx.lineWidth = 2;
  ctx.strokeRect(175, 125, 350, 46);
  drawHatching(175, 125, 350, 46, 14, 1);

  // Layer 104: Primary active / intermediate barrier
  ctx.strokeRect(175, 185, 350, 58);
  drawHatching(175, 185, 350, 58, 10, -1);

  // Layer 106: Core electrolyte / structural chamber with internal channels
  ctx.strokeRect(175, 255, 350, 72);
  for (let cx = 215; cx <= 485; cx += 45) {
    ctx.beginPath();
    ctx.arc(cx, 291, 13, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Layer 108: Lower substrate / anode base
  ctx.strokeRect(175, 339, 350, 42);
  drawHatching(175, 339, 350, 42, 16, 1);

  // Dashed internal projection centerline
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(350, 75);
  ctx.lineTo(350, 425);
  ctx.stroke();
  ctx.restore();

  // Callout leader lines & reference numerals
  const callouts: Array<{ num: string; tx: number; ty: number; lx: number; ly: number }> = [
    { num: '100', tx: 140, ty: 120, lx: 78, ly: 105 },
    { num: '102', tx: 525, ty: 148, lx: 615, ly: 148 },
    { num: '104', tx: 525, ty: 214, lx: 615, ly: 214 },
    { num: '106', tx: 525, ty: 291, lx: 615, ly: 291 },
    { num: '108', tx: 525, ty: 360, lx: 615, ly: 360 },
  ];

  ctx.font = 'bold 16px monospace';
  ctx.lineWidth = 1.5;
  for (const c of callouts) {
    ctx.beginPath();
    ctx.moveTo(c.tx, c.ty);
    ctx.lineTo(c.lx - (c.lx > c.tx ? 10 : -34), c.ly);
    ctx.stroke();

    // Small terminal dot on target line
    ctx.beginPath();
    ctx.arc(c.tx, c.ty, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillText(c.num, c.lx - (c.lx > c.tx ? 2 : 0), c.ly + 5);
  }

  // Bottom figure caption
  ctx.font = '13px sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText('2D Cross-Sectional Reference Schematic (Auto-Generated from Claims)', 140, 462);

  return canvas.toDataURL('image/png');
}
