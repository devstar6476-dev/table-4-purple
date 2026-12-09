import React, { useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import type { ResearchDossier, SlideDraft } from '../types/research';
import { exportDossierToPptx } from '../lib/pptxExporter';

interface SlidePreviewModalProps {
  dossier: ResearchDossier;
  onCapture3dSnapshots: () => Promise<{ assembledPng: string | null; explodedPng: string | null }>;
  onDownloadGlb: () => void;
  onClose: () => void;
}

export const SlidePreviewModal: React.FC<SlidePreviewModalProps> = ({
  dossier,
  onCapture3dSnapshots,
  onDownloadGlb,
  onClose,
}) => {
  const hasPatentDrawing = Boolean(
    dossier.originalPatentDrawings?.some((d) => d.sheets && d.sheets.length > 0),
  );

  const initialSlides: SlideDraft[] =
    dossier.slideDrafts && dossier.slideDrafts.length > 0
      ? dossier.slideDrafts
      : [
          {
            slideNumber: 1,
            title: dossier.plainTitle,
            subtitle: dossier.everydayAnalogy,
            bullets: dossier.plainSteps.slice(0, 3).map((s) => `${s.title}: ${s.plainDescription}`),
            speakerNotes: dossier.plainSummary,
            visualType: 'none',
          },
          {
            slideNumber: 2,
            title: hasPatentDrawing ? 'Original Patent Drawing & Mechanism' : 'Step-by-Step Mechanism',
            subtitle: 'Plain-language breakdown of how the pattern works',
            bullets: dossier.plainSteps.map((s) => `${s.stepNumber}. ${s.title}`),
            speakerNotes: dossier.makerSummary,
            visualType: hasPatentDrawing ? 'patent_drawing' : 'none',
          },
          {
            slideNumber: 3,
            title: '3D Structural Breakdown',
            subtitle: dossier.blueprint3d.modelDisclaimer,
            bullets: dossier.blueprint3d.parts.slice(0, 5).map((p) => `${p.plainLabel}: ${p.plainRole}`),
            speakerNotes: '',
            visualType: '3d_snapshots',
          },
          {
            slideNumber: 4,
            title: 'Missing Pieces & Open Gaps',
            subtitle: 'Omitted parameters and public-record blockers',
            bullets: dossier.missingPieces.slice(0, 4).map((m) => `${m.title}: ${m.whatIsMissing}`),
            speakerNotes: dossier.deepResearchSummary,
            visualType: 'none',
          },
          {
            slideNumber: 5,
            title: 'Verified Public Facts & Citations',
            subtitle: 'Grounded open records',
            bullets: [
              ...dossier.verifiedFacts.slice(0, 3).map((f) => `${f.claim} (${f.evidenceSource})`),
              ...dossier.citations.slice(0, 3).map((c) => `${c.sourceKind}: ${c.title}`),
            ],
            speakerNotes: '',
            visualType: 'none',
          },
        ];

  const [slides, setSlides] = useState<SlideDraft[]>(initialSlides);
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeSlide = slides[selectedSlideIdx] ?? slides[0];

  const updateSlideField = (idx: number, patch: Partial<SlideDraft>) => {
    setSlides((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleDownloadPptx = async () => {
    setExporting(true);
    setErrorMsg(null);
    try {
      const { assembledPng, explodedPng } = await onCapture3dSnapshots();
      await exportDossierToPptx(dossier, {
        assembled3dPng: assembledPng,
        exploded3dPng: explodedPng,
        customSlides: slides,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to build PowerPoint deck.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-blue-600" />
            <h3 className="text-base font-semibold text-slate-900">
              Plain-Language 3D PowerPoint Builder
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0 overflow-hidden">
          {/* Slide list */}
          <div className="md:col-span-4 border-r border-slate-200 overflow-y-auto p-3 space-y-1.5 bg-slate-50/50">
            {slides.map((s, idx) => (
              <button
                key={s.slideNumber}
                type="button"
                onClick={() => setSelectedSlideIdx(idx)}
                className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                  selectedSlideIdx === idx
                    ? 'bg-white border-blue-500 text-slate-900 shadow-xs'
                    : 'bg-transparent border-transparent text-slate-600 hover:bg-white hover:border-slate-200'
                }`}
              >
                <div className="font-mono text-[10px] text-slate-400">
                  SLIDE {s.slideNumber} · {s.visualType.replace('_', ' ').toUpperCase()}
                </div>
                <div className="font-semibold mt-0.5 truncate">{s.title}</div>
              </button>
            ))}
          </div>

          {/* Slide editor */}
          <div className="md:col-span-8 overflow-y-auto p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Slide Headline
              </label>
              <input
                type="text"
                value={activeSlide.title}
                onChange={(e) => updateSlideField(selectedSlideIdx, { title: e.target.value })}
                className="w-full px-3 py-2 text-sm font-semibold text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Subtitle / Everyday Takeaway
              </label>
              <input
                type="text"
                value={activeSlide.subtitle}
                onChange={(e) => updateSlideField(selectedSlideIdx, { subtitle: e.target.value })}
                className="w-full px-3 py-2 text-xs text-slate-700 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Plain-Language Slide Bullets (one per line)
              </label>
              <textarea
                rows={6}
                value={activeSlide.bullets.join('\n')}
                onChange={(e) =>
                  updateSlideField(selectedSlideIdx, {
                    bullets: e.target.value.split('\n').filter((l) => l.trim().length > 0),
                  })
                }
                className="w-full px-3 py-2 text-xs text-slate-800 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                Speaker Notes
              </label>
              <textarea
                rows={3}
                value={activeSlide.speakerNotes}
                onChange={(e) =>
                  updateSlideField(selectedSlideIdx, { speakerNotes: e.target.value })
                }
                className="w-full px-3 py-2 text-xs text-slate-700 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
              PowerPoint export embeds the original official patent drawing sheet (when a verified
              patent exists) plus both Assembled and Exploded 3D snapshots. For interactive
              rotation inside desktop PowerPoint, download the companion{' '}
              <span className="font-mono">.GLB</span> 3D model and use <em>Insert → 3D Models</em>.
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="px-5 py-2 bg-rose-50 border-t border-rose-200 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onDownloadGlb}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Companion .GLB 3D</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDownloadPptx}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exporting ? 'Building .PPTX Deck...' : 'Export .PPTX Deck'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
