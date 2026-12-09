import { useState } from 'react';
import { ArrowUpRight, Compass, Maximize2, X } from 'lucide-react';
import type {
  CameraPreset,
  PatentAssemblyModel,
  PatentDrawingSheet,
} from '../types/patent';
import { drawingOrientationToCameraPreset } from '../utils/assemblyMath';

interface DrawingSheetsPanelProps {
  assembly: PatentAssemblyModel;
  onAlignCameraToSheet: (preset: CameraPreset, enableXray?: boolean) => void;
}

const ORIENTATION_LABELS: Record<PatentDrawingSheet['orientation'], string> = {
  isometric: 'Isometric Perspective',
  front: 'Front Elevation',
  side: 'Side Elevation',
  top: 'Top Plan View',
  section: 'Cross-Section Cutaway',
  exploded: 'Exploded View',
  detail: 'Detail View',
};

export default function DrawingSheetsPanel({
  assembly,
  onAlignCameraToSheet,
}: DrawingSheetsPanelProps) {
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [lightboxSheet, setLightboxSheet] = useState<PatentDrawingSheet | null>(null);

  const handleImageError = (id: string) => {
    setFailedImages((prev) => new Set(prev).add(id));
  };

  return (
    <div className="flex flex-col gap-5 pb-8">
      {/* Multi-View Orientation Correlation Summary */}
      <section aria-labelledby="multiview-correlation-heading">
        <h2
          id="multiview-correlation-heading"
          className="font-display text-sm font-semibold text-slate-900"
        >
          Multi-Orientation Synthesis
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
          {assembly.multiViewSummary}
        </p>
        <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
          <span className="tabular-nums">
            {assembly.drawings.length} sheets correlated · {assembly.parts.length} parts
          </span>
          {assembly.patentUrl && assembly.source !== 'upload' && (
            <a
              href={assembly.patentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline"
            >
              <span>View on Google Patents</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </section>

      {/* Extracted 2D Patent Line Drawing Plates */}
      <section aria-label="Extracted 2D patent drawings" className="flex flex-col gap-4">
        {assembly.drawings.map((sheet) => {
          const isFailed = failedImages.has(sheet.id);
          const targetPreset = drawingOrientationToCameraPreset(sheet.orientation);
          const isSection = sheet.orientation === 'section';

          return (
            <article
              key={sheet.id}
              className="overflow-hidden rounded-lg border border-slate-200 bg-white"
            >
              <div className="relative aspect-[4/3] w-full bg-[#FAF9F5] border-b border-slate-200">
                {!isFailed ? (
                  <img
                    src={sheet.imageUrl}
                    alt={`${assembly.title} — ${sheet.label} (${ORIENTATION_LABELS[sheet.orientation]})`}
                    referrerPolicy="no-referrer"
                    onError={() => handleImageError(sheet.id)}
                    className="h-full w-full object-contain p-2"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-slate-100 p-4 text-center">
                    <Compass className="h-6 w-6 text-slate-400" />
                    <span className="mt-2 text-xs font-medium text-slate-700">{sheet.label}</span>
                    <span className="mt-0.5 text-xs text-slate-500">
                      {ORIENTATION_LABELS[sheet.orientation]}
                    </span>
                  </div>
                )}

                {!isFailed && (
                  <button
                    type="button"
                    onClick={() => setLightboxSheet(sheet)}
                    aria-label={`Inspect ${sheet.label} full size`}
                    className="absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white/95 text-slate-700 shadow-xs transition-colors hover:bg-slate-900 hover:text-white"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">{sheet.label}</h3>
                  <span className="text-[11px] font-medium text-slate-500">
                    {ORIENTATION_LABELS[sheet.orientation]}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{sheet.caption}</p>

                {sheet.revealedFeatures.length > 0 && (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Features: {sheet.revealedFeatures.join(' · ')}
                  </p>
                )}

                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => onAlignCameraToSheet(targetPreset, isSection)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-blue-600 hover:text-blue-700 whitespace-nowrap"
                  >
                    <Compass className="h-3.5 w-3.5" />
                    <span>
                      {isSection ? 'Align 3D & X-Ray Cutaway' : 'Align 3D Camera to Sheet'}
                    </span>
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {/* Clean Full-Size 2D Plate Lightbox */}
      {lightboxSheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Full-size drawing plate: ${lightboxSheet.label}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setLightboxSheet(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">{lightboxSheet.label}</h3>
                <p className="text-xs text-slate-500">
                  {ORIENTATION_LABELS[lightboxSheet.orientation]}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxSheet(null)}
                aria-label="Close drawing plate preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#FAF9F5] p-4">
              <img
                src={lightboxSheet.imageUrl}
                alt={lightboxSheet.label}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[72vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
