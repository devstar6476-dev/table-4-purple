import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Maximize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CitationItem, OriginalPatentDocument } from '../types/research';

interface OriginalPatentDiagramViewerProps {
  patentDocuments?: OriginalPatentDocument[];
  verifiedPatentIds?: string[];
  citations?: CitationItem[];
}

export const OriginalPatentDiagramViewer: React.FC<OriginalPatentDiagramViewerProps> = ({
  patentDocuments = [],
  verifiedPatentIds = [],
  citations = [],
}) => {
  const [selectedDocIdx, setSelectedDocIdx] = useState(0);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [imgErrorKey, setImgErrorKey] = useState<string | null>(null);

  useEffect(() => {
    setSelectedDocIdx(0);
    setSelectedSheetIdx(0);
    setZoom(1);
    setImgErrorKey(null);
  }, [patentDocuments]);

  const activeDoc = patentDocuments[selectedDocIdx] ?? patentDocuments[0] ?? null;
  const sheets = activeDoc?.sheets ?? [];
  const activeSheet = sheets[selectedSheetIdx] ?? sheets[0] ?? null;
  const activeSheetKey = activeDoc && activeSheet ? `${activeDoc.patentId}-${activeSheet.sheetNumber}` : '';

  const handleSelectDoc = (idx: number) => {
    setSelectedDocIdx(idx);
    setSelectedSheetIdx(0);
    setZoom(1);
    setImgErrorKey(null);
  };

  const handleStepSheet = (delta: number) => {
    if (sheets.length === 0) return;
    setSelectedSheetIdx((prev) => (prev + delta + sheets.length) % sheets.length);
    setZoom(1);
    setImgErrorKey(null);
  };

  // Case 1: Non-patent product, standard, or academic paper (strictly no fabricated patents/diagrams)
  if (patentDocuments.length === 0 && verifiedPatentIds.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Original Patent Drawings
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              No public patent filing exists for this record — it is a non-patent product, defence
              standard, or academic paper, so no patent diagram is fabricated.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500">Non-Patent Source</span>
        </div>

        {citations.length > 0 && (
          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <span className="text-slate-500 font-medium">Inspect original public figures:</span>
            {citations.slice(0, 4).map((cit, idx) => (
              <a
                key={idx}
                href={cit.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 hover:underline max-w-[260px] truncate"
              >
                <span className="truncate">{cit.title}</span>
                <ExternalLink className="h-3 w-3 shrink-0" />
              </a>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Case 2: Verified patent IDs exist, but registry served PDF / page without split PNG plates
  if (!activeDoc || sheets.length === 0) {
    const fallbackIds =
      patentDocuments.length > 0
        ? patentDocuments.map((d) => ({
            id: d.patentId,
            title: d.patentTitle,
            patentUrl: d.patentUrl,
            pdfUrl: d.pdfUrl,
          }))
        : verifiedPatentIds.map((id) => ({
            id,
            title: id,
            patentUrl: `https://patents.google.com/patent/${id.replace(/[\s,/\-_.]+/g, '')}/en`,
            pdfUrl: '',
          }));

    return (
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Original Patent Drawings
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified patent filing located, though this patent office did not publish separate web
              image plates. Open the official patent document or drawing PDF directly below.
            </p>
          </div>
          <span className="font-mono text-xs text-blue-700 font-medium">
            {fallbackIds.map((f) => f.id).join(', ')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {fallbackIds.map((item) => (
            <div
              key={item.id}
              className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0">
                <div className="font-mono font-semibold text-slate-900">{item.id}</div>
                {item.title && item.title !== item.id && (
                  <div className="text-slate-600 truncate mt-0.5">{item.title}</div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {item.pdfUrl && (
                  <a
                    href={item.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Official PDF</span>
                  </a>
                )}
                <a
                  href={item.patentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  <span>Google Patents</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Case 3: Genuine original official patent drawing sheets loaded
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-semibold text-blue-700">{activeDoc.patentId}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {sheets.length} official drawing sheet{sheets.length === 1 ? '' : 's'}
            </span>
          </div>
          <h3 className="text-base font-semibold text-slate-900 leading-snug">
            Original Patent Drawings
          </h3>
          {activeDoc.patentTitle && activeDoc.patentTitle !== activeDoc.patentId && (
            <p className="text-xs text-slate-600 truncate">{activeDoc.patentTitle}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {patentDocuments.length > 1 && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              {patentDocuments.map((docItem, idx) => (
                <button
                  key={docItem.patentId}
                  type="button"
                  onClick={() => handleSelectDoc(idx)}
                  className={`px-2.5 py-1 rounded-md font-mono font-medium transition-colors cursor-pointer ${
                    idx === selectedDocIdx
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {docItem.patentId}
                </button>
              ))}
            </div>
          )}

          {activeDoc.pdfUrl && (
            <a
              href={activeDoc.pdfUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5 text-blue-600" />
              <span>Official Patent PDF</span>
            </a>
          )}

          <a
            href={activeDoc.patentUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <span>Patent Record</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Interactive Sheet Toolbar */}
      <div className="px-5 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleStepSheet(-1)}
            disabled={sheets.length <= 1}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            title="Previous drawing sheet"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono text-slate-700 tabular-nums min-w-[110px] text-center">
            Sheet {selectedSheetIdx + 1} of {sheets.length}
          </span>
          <button
            type="button"
            onClick={() => handleStepSheet(1)}
            disabled={sheets.length <= 1}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            title="Next drawing sheet"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.25).toFixed(2)))}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono text-slate-600 tabular-nums w-12 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            title="Reset zoom"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer ml-1"
            title="Inspect full-screen drawing"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>Full View</span>
          </button>
        </div>
      </div>

      {/* Main Archival Patent Drawing Plate */}
      <div className="p-4 sm:p-6 bg-slate-100/70">
        <div className="bg-white border border-slate-200 rounded-lg overflow-auto max-h-[540px] flex items-center justify-center p-4">
          {imgErrorKey === activeSheetKey ? (
            <div className="py-12 text-center space-y-2 text-xs text-slate-600">
              <p>This drawing plate could not be previewed inline.</p>
              <a
                href={activeDoc.pdfUrl || activeDoc.patentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 font-semibold hover:underline"
              >
                <span>Open official patent document</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ) : (
            <img
              key={activeSheetKey}
              src={activeSheet.proxyUrl || activeSheet.imageUrl}
              alt={`Original patent drawing ${activeDoc.patentId} ${activeSheet.label}`}
              onError={() => setImgErrorKey(activeSheetKey)}
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top center',
              }}
              className="max-h-[490px] w-auto object-contain transition-transform duration-150 select-none"
            />
          )}
        </div>
      </div>

      {/* Clickable Thumbnail Sheet Strip */}
      {sheets.length > 1 && (
        <div className="px-5 sm:px-6 py-3 bg-white border-t border-slate-200 flex items-center gap-2.5 overflow-x-auto">
          {sheets.map((sheet, idx) => {
            const isSelected = idx === selectedSheetIdx;
            return (
              <button
                key={sheet.sheetNumber}
                type="button"
                onClick={() => {
                  setSelectedSheetIdx(idx);
                  setZoom(1);
                  setImgErrorKey(null);
                }}
                className={`shrink-0 w-20 rounded-lg border p-1.5 bg-white transition-colors cursor-pointer text-center ${
                  isSelected
                    ? 'border-blue-600 ring-1 ring-blue-600/30'
                    : 'border-slate-200 hover:border-slate-400'
                }`}
              >
                <div className="h-16 w-full flex items-center justify-center overflow-hidden bg-slate-50 rounded">
                  <img
                    src={sheet.proxyUrl || sheet.imageUrl}
                    alt={sheet.label}
                    loading="lazy"
                    className="max-h-16 max-w-full object-contain"
                  />
                </div>
                <div className="text-[10px] font-mono text-slate-600 mt-1 tabular-nums">
                  {sheet.label}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Full-Screen Lightbox Modal */}
      {lightboxOpen && activeSheet && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex flex-col p-4 sm:p-6"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="flex items-center justify-between text-white pb-3 max-w-6xl w-full mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-xs sm:text-sm font-mono">
              {activeDoc.patentId} · Sheet {selectedSheetIdx + 1} of {sheets.length}
            </div>
            <div className="flex items-center gap-2">
              {sheets.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => handleStepSheet(-1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepSheet(1)}
                    className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
                  >
                    Next
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 bg-white rounded-xl overflow-auto max-w-6xl w-full mx-auto flex items-center justify-center p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={activeSheet.proxyUrl || activeSheet.imageUrl}
              alt={`Original patent drawing ${activeDoc.patentId} ${activeSheet.label}`}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
