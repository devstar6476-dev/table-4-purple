import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Maximize2,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type RenderTask,
} from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface CanvasPdfViewerProps {
  pdfSrc: string;
  title: string;
}

function decodePdfDataUri(dataUri: string): Uint8Array {
  const commaIdx = dataUri.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const CanvasPdfViewer: React.FC<CanvasPdfViewerProps> = ({ pdfSrc, title }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomMultiplier, setZoomMultiplier] = useState(1);
  const [containerWidth, setContainerWidth] = useState(720);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isRenderingPage, setIsRenderingPage] = useState(false);

  // Track available container width for Fit Width scaling
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setContainerWidth(el.clientWidth);
      }
    };
    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => updateWidth());
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Load PDF bytes from same-origin proxy or local data URI (never via <iframe>)
  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();
    let loadingTask: ReturnType<typeof getDocument> | null = null;
    let loadedDoc: PDFDocumentProxy | null = null;

    setStatus('loading');
    setErrorMessage(null);
    setPdfDoc(null);
    setTotalPages(0);
    setCurrentPage(1);

    (async () => {
      try {
        let bytes: Uint8Array;
        if (pdfSrc.startsWith('data:')) {
          bytes = decodePdfDataUri(pdfSrc);
        } else {
          const response = await fetch(pdfSrc, { signal: abortController.signal });
          if (!response.ok) {
            throw new Error(`Unable to fetch PDF (${response.status}).`);
          }
          const buffer = await response.arrayBuffer();
          bytes = new Uint8Array(buffer);
        }

        if (cancelled) return;
        loadingTask = getDocument({ data: bytes });
        loadedDoc = await loadingTask.promise;

        if (cancelled) {
          void loadingTask.destroy();
          return;
        }

        setPdfDoc(loadedDoc);
        setTotalPages(loadedDoc.numPages);
        setCurrentPage(1);
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : 'Unable to decode patent PDF document.';
        setErrorMessage(message);
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      abortController.abort();
      if (loadedDoc) {
        void loadedDoc.cleanup();
      }
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [pdfSrc, reloadNonce]);

  // Render active page onto high-DPI canvas
  useEffect(() => {
    if (!pdfDoc || status !== 'ready') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    setIsRenderingPage(true);

    (async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }

        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = Math.max(320, containerWidth - 32);
        const fitScale = Math.max(0.5, Math.min(2.2, targetWidth / baseViewport.width));
        const effectiveScale = fitScale * zoomMultiplier;
        const viewport = page.getViewport({ scale: effectiveScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('2D canvas context unavailable.');
        }

        const task = page.render({
          canvasContext: ctx,
          canvas,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          renderTaskRef.current = null;
          setIsRenderingPage(false);
        }
      } catch (err) {
        if (cancelled) return;
        const name = typeof err === 'object' && err !== null && 'name' in err ? String((err as { name: unknown }).name) : '';
        if (name === 'RenderingCancelledException') return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to render this PDF page.',
        );
        setStatus('error');
        setIsRenderingPage(false);
      }
    })();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [pdfDoc, status, currentPage, zoomMultiplier, containerWidth]);

  const handleZoomOut = () => setZoomMultiplier((prev) => Math.max(0.75, Number((prev - 0.25).toFixed(2))));
  const handleZoomIn = () => setZoomMultiplier((prev) => Math.min(2.0, Number((prev + 0.25).toFixed(2))));
  const handleFitWidth = () => setZoomMultiplier(1);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
      {/* Page & Zoom Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={status !== 'ready' || currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>

          <span className="px-2 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
            {totalPages > 0 ? `Page ${currentPage} of ${totalPages}` : 'Loading...'}
          </span>

          <button
            type="button"
            disabled={status !== 'ready' || currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={status !== 'ready' || zoomMultiplier <= 0.75}
            onClick={handleZoomOut}
            aria-label="Zoom out PDF"
            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>

          <span className="min-w-[3.2rem] text-center font-mono text-xs tabular-nums text-slate-700">
            {Math.round(zoomMultiplier * 100)}%
          </span>

          <button
            type="button"
            disabled={status !== 'ready' || zoomMultiplier >= 2.0}
            onClick={handleZoomIn}
            aria-label="Zoom in PDF"
            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={status !== 'ready' || zoomMultiplier === 1}
            onClick={handleFitWidth}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <Maximize2 className="h-3 w-3" />
            Fit Width
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div
        ref={containerRef}
        aria-label={title}
        className="relative h-[620px] w-full overflow-auto bg-slate-100 p-4"
      >
        {status === 'loading' && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
            <p className="mt-2.5 text-xs font-medium text-slate-700">
              Rendering patent PDF specification...
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <AlertCircle className="h-7 w-7 text-amber-600" />
            <p className="mt-2.5 text-sm font-semibold text-slate-800">
              Unable to Render Patent PDF Preview
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-600">
              {errorMessage || 'Use the Download PDF button above to open the file locally.'}
            </p>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Preview
            </button>
          </div>
        )}

        <div className={status === 'ready' ? 'relative flex justify-center' : 'hidden'}>
          {isRenderingPage && (
            <div className="pointer-events-none absolute right-2 top-2 rounded-md border border-slate-200 bg-white/90 px-2 py-1 text-[11px] font-medium text-slate-600">
              Rendering page...
            </div>
          )}
          <canvas
            ref={canvasRef}
            className="block rounded border border-slate-200 bg-white shadow-sm"
          />
        </div>
      </div>
    </div>
  );
};
