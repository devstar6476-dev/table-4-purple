import { consumePendingWorkspaceHandoff, publishActivePatent, subscribeWorkspaceHandoff, useWorkspaceGlobalSearch, type WorkspaceHandoffPayload } from '../../lib/workspaceBridge';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Undo2, X } from 'lucide-react';
import BottomControlDock from './components/BottomControlDock';
import ComponentsPanel from './components/ComponentsPanel';
import DrawingSheetsPanel from './components/DrawingSheetsPanel';
import MaterialsLegend from './components/MaterialsLegend';
import PatentSearchPanel from './components/PatentSearchPanel';
import PatentViewport3D, { type PatentViewport3DHandle } from './components/PatentViewport3D';
import { CURATED_PATENT_VAULT } from './data/patentVault';
import type {
  CameraPreset,
  MaterialFinish,
  PatentAssemblyModel,
  PatentSearchResult,
  ReconstructResponse,
  RenderViewMode,
  RerenderFocusArea,
} from './types/patent';
import { rasterizeDrawingSheetToPng } from './utils/canvasRasterizer';

type DrawerTab = 'search' | 'sheets' | 'components';

export default function App({ isActive = true }: { isActive?: boolean } = {}) {
  const viewportRef = useRef<PatentViewport3DHandle | null>(null);
  const [assembly, setAssembly] = useState<PatentAssemblyModel>(CURATED_PATENT_VAULT[0]);
  const [previousAssemblyStack, setPreviousAssemblyStack] = useState<PatentAssemblyModel[]>([]);
  const [lastChangeSummary, setLastChangeSummary] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<RenderViewMode>('materials');
  const [xrayOpacity, setXrayOpacity] = useState<number>(0.16);
  const [explodeAmount, setExplodeAmount] = useState<number>(0);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [isolatedMaterial, setIsolatedMaterial] = useState<MaterialFinish | null>(null);
  const [hiddenPartIds, setHiddenPartIds] = useState<Set<string>>(new Set());
  const [darkBackdrop, setDarkBackdrop] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [cameraPresetRequest, setCameraPresetRequest] = useState<{
    preset: CameraPreset;
    seq: number;
  } | null>(null);

  // Slide-over studio drawer (closed by default so 3D viewport is 100% unobstructed)
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('search');
  const [externalSearch, setExternalSearch] = useState<{ id: number; query: string } | null>(null);

  useEffect(() => {
    if (isActive && assembly?.patentId) {
      publishActivePatent(assembly.patentId, 'render', assembly.title);
    }
  }, [isActive, assembly?.patentId, assembly?.title]);

  useWorkspaceGlobalSearch('render', isActive, (syncedQuery) => {
    setDrawerOpen(true);
    setDrawerTab('search');
    setExternalSearch({ id: Date.now(), query: syncedQuery });
  });

  useEffect(() => {
    const applyHandoff = (payload: WorkspaceHandoffPayload) => {
      if (payload.targetWorkspace !== 'render') return;
      const term = payload.patentId || payload.title;
      if (!term) return;
      setDrawerOpen(true);
      setDrawerTab('search');
      setExternalSearch({ id: Date.now(), query: term });
    };
    const pending = consumePendingWorkspaceHandoff('render');
    if (pending) applyHandoff(pending);
    return subscribeWorkspaceHandoff(applyHandoff);
  }, []);

  // Ms Fantastic commentary banner & live reconstruction status
  const [showQuoteBanner, setShowQuoteBanner] = useState<boolean>(true);
  const [isReconstructing, setIsReconstructing] = useState<boolean>(false);
  const [reconstructingLabel, setReconstructingLabel] = useState<string | null>(null);
  const [reconstructingMode, setReconstructingMode] = useState<'initial' | 'rerender'>('initial');
  const [reconstructError, setReconstructError] = useState<string | null>(null);

  const triggerCameraPreset = useCallback((preset: CameraPreset) => {
    setCameraPresetRequest((prev) => ({ preset, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const handleChangeViewMode = useCallback((nextMode: RenderViewMode) => {
    setViewMode(nextMode);
    if (nextMode !== 'materials') {
      setIsolatedMaterial(null);
    }
  }, []);

  const handleIsolateMaterial = useCallback((finish: MaterialFinish | null) => {
    setIsolatedMaterial(finish);
    if (finish !== null) {
      setViewMode('materials');
    }
  }, []);

  // Keyboard shortcuts: H hides dock, M toggles Materials view, X toggles X-Ray, E toggles Explode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'm' || e.key === 'M') {
        setViewMode((prev) => {
          const next = prev === 'materials' ? 'solid' : 'materials';
          if (next !== 'materials') setIsolatedMaterial(null);
          return next;
        });
      } else if (e.key === 'x' || e.key === 'X') {
        setViewMode((prev) => {
          const next = prev === 'xray' ? 'materials' : 'xray';
          if (next !== 'materials') setIsolatedMaterial(null);
          return next;
        });
      } else if (e.key === 'e' || e.key === 'E') {
        setExplodeAmount((prev) => (prev > 0.5 ? 0 : 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadAssembly = useCallback(
    (nextModel: PatentAssemblyModel, preserveHistory = false) => {
      setAssembly(nextModel);
      if (!preserveHistory) {
        setPreviousAssemblyStack([]);
        setLastChangeSummary(null);
      }
      setSelectedPartId(null);
      setIsolatedMaterial(null);
      setHiddenPartIds(new Set());
      setExplodeAmount(0);
      setViewMode('materials');
      setReconstructError(null);
      setShowQuoteBanner(true);
      triggerCameraPreset('isometric');
    },
    [triggerCameraPreset]
  );

  const handleSelectVaultPatent = useCallback(
    (patent: PatentAssemblyModel) => {
      loadAssembly(patent);
      setDrawerOpen(false);
    },
    [loadAssembly]
  );

  const handleReconstructFromGooglePatent = useCallback(
    async (result: PatentSearchResult) => {
      setIsReconstructing(true);
      setReconstructingMode('initial');
      setReconstructingLabel(result.patentId);
      setReconstructError(null);

      try {
        const res = await fetch('/api/render/reconstruct', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: 'google_patents',
            patentId: result.patentId,
            title: result.title,
            assignee: result.assignee,
            filingYear: result.date,
            abstract: result.snippet,
          }),
        });
        const data = (await res.json()) as ReconstructResponse & { error?: string };
        if (!res.ok || !data.assembly) {
          throw new Error(data.error || `Reconstruction failed (HTTP ${res.status})`);
        }
        loadAssembly(data.assembly);
        setDrawerTab('sheets');
      } catch (err) {
        setReconstructError(
          err instanceof Error
            ? err.message
            : 'Could not convert patent drawings into a 3D model.'
        );
      } finally {
        setIsReconstructing(false);
        setReconstructingLabel(null);
      }
    },
    [loadAssembly]
  );

  const handleReconstructFromUploads = useCallback(
    async (title: string, uploadedDrawings: Array<{ label: string; dataUrl: string }>) => {
      setIsReconstructing(true);
      setReconstructingMode('initial');
      setReconstructingLabel(title);
      setReconstructError(null);

      try {
        const res = await fetch('/api/render/reconstruct', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: 'upload',
            title,
            uploadedDrawings,
          }),
        });
        const data = (await res.json()) as ReconstructResponse & { error?: string };
        if (!res.ok || !data.assembly) {
          throw new Error(data.error || `Reconstruction failed (HTTP ${res.status})`);
        }
        loadAssembly(data.assembly);
        setDrawerTab('sheets');
      } catch (err) {
        setReconstructError(
          err instanceof Error
            ? err.message
            : 'Could not convert uploaded 2D drawings into a 3D model.'
        );
      } finally {
        setIsReconstructing(false);
        setReconstructingLabel(null);
      }
    },
    [loadAssembly]
  );

  const handleRerenderAssembly = useCallback(
    async (correctionNotes: string, focusAreas: RerenderFocusArea[]) => {
      if (isReconstructing) return;
      const currentAssembly = assembly;
      const nextRevision = (currentAssembly.revision ?? 1) + 1;

      setIsReconstructing(true);
      setReconstructingMode('rerender');
      setReconstructingLabel(currentAssembly.patentId);
      setReconstructError(null);

      try {
        // Capture the live 3D WebGL viewport so Gemini Vision can visually audit what looks wrong
        const currentRenderDataUrl = viewportRef.current?.captureSnapshot() ?? undefined;

        const payload: Record<string, unknown> = {
          patentId: currentAssembly.patentId,
          title: currentAssembly.title,
          abstract: currentAssembly.abstract,
          assignee: currentAssembly.assignee,
          inventors: currentAssembly.inventors,
          filingYear: currentAssembly.filingYear,
          patentUrl: currentAssembly.patentUrl,
          source: currentAssembly.source,
          revision: nextRevision,
          correctionNotes,
          focusAreas,
          previousParts: currentAssembly.parts,
          currentRenderDataUrl,
        };

        if (currentAssembly.source === 'google_patents') {
          payload.drawingUrls = currentAssembly.drawings
            .map((d) => d.sourceUrl)
            .filter((u): u is string => Boolean(u));
        } else {
          // Rasterize vault SVGs or pass through uploaded PNG/JPEG sheets for Gemini Vision
          const rasterized = await Promise.all(
            currentAssembly.drawings.slice(0, 6).map(async (sheet) => {
              const dataUrl = await rasterizeDrawingSheetToPng(sheet.imageUrl);
              return dataUrl
                ? {
                    label: sheet.label,
                    dataUrl,
                    displayUrl: sheet.imageUrl,
                  }
                : null;
            })
          );
          payload.rasterizedDrawings = rasterized.filter(Boolean);
        }

        const res = await fetch('/api/render/reconstruct/rerender', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as ReconstructResponse & { error?: string };
        if (!res.ok || !data.assembly) {
          throw new Error(data.error || `Re-render failed (HTTP ${res.status})`);
        }

        // Preserve crisp original drawing sheet previews while adopting newly corrected 3D parts & metadata
        const mergedAssembly: PatentAssemblyModel = {
          ...data.assembly,
          revision: nextRevision,
          drawings:
            currentAssembly.source === 'vault'
              ? currentAssembly.drawings
              : data.assembly.drawings,
        };

        setPreviousAssemblyStack((prev) => [...prev.slice(-4), currentAssembly]);
        setLastChangeSummary(data.changeSummary ?? null);
        loadAssembly(mergedAssembly, true);
      } catch (err) {
        setReconstructError(
          err instanceof Error
            ? err.message
            : 'Could not re-render this 3D assembly. Please try again.'
        );
      } finally {
        setIsReconstructing(false);
        setReconstructingLabel(null);
      }
    },
    [assembly, isReconstructing, loadAssembly]
  );

  const handleRevertRender = useCallback(() => {
    setPreviousAssemblyStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setAssembly(previous);
      setSelectedPartId(null);
      setIsolatedMaterial(null);
      setHiddenPartIds(new Set());
      setLastChangeSummary(null);
      setShowQuoteBanner(true);
      return prev.slice(0, -1);
    });
  }, []);

  const handleSelectPartFrom3D = useCallback((partId: string | null) => {
    setSelectedPartId(partId);
    if (partId) {
      setDrawerTab('components');
    }
  }, []);

  const handleTogglePartVisibility = useCallback((partId: string) => {
    setHiddenPartIds((prev) => {
      const next = new Set(prev);
      if (next.has(partId)) next.delete(partId);
      else next.add(partId);
      return next;
    });
  }, []);

  const handleAlignCameraToSheet = useCallback(
    (preset: CameraPreset, enableXray?: boolean) => {
      triggerCameraPreset(preset);
      if (enableXray) {
        setViewMode('xray');
      }
    },
    [triggerCameraPreset]
  );

  const openDrawer = (tab: DrawerTab) => {
    setDrawerTab(tab);
    setDrawerOpen(true);
  };

  const selectedPart = assembly.parts.find((p) => p.id === selectedPartId) ?? null;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#F1F3F6] text-slate-900">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-200 bg-white px-5 sm:px-6">
        {/* Zone 1: Single text wordmark */}
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            setDrawerOpen(false);
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          Ms Fantastic
        </a>

        {/* Zone 2: Concise single-line nav links */}
        <nav aria-label="Workspace views" className="hidden items-center gap-6 md:flex">
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              !drawerOpen
                ? 'border-b-2 border-blue-700 text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            3D Studio
          </button>
          <button
            type="button"
            onClick={() => openDrawer('search')}
            className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              drawerOpen && drawerTab === 'search'
                ? 'border-b-2 border-blue-700 text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Patent Search
          </button>
          <button
            type="button"
            onClick={() => openDrawer('sheets')}
            className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              drawerOpen && drawerTab === 'sheets'
                ? 'border-b-2 border-blue-700 text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            2D Sheets
          </button>
          <button
            type="button"
            onClick={() => openDrawer('components')}
            className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              drawerOpen && drawerTab === 'components'
                ? 'border-b-2 border-blue-700 text-slate-900'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Components
          </button>
        </nav>

        {/* Zone 3: Single primary CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => openDrawer('search')}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Search Patents
          </button>
        </div>
      </header>

      {/* Main Full-Bleed 3D Stage */}
      <main className="relative flex-1 overflow-hidden">
        <PatentViewport3D
          ref={viewportRef}
          isActive={isActive}
          assembly={assembly}
          viewMode={viewMode}
          xrayOpacity={xrayOpacity}
          explodeAmount={explodeAmount}
          selectedPartId={selectedPartId}
          isolatedMaterial={isolatedMaterial}
          hiddenPartIds={hiddenPartIds}
          darkBackdrop={darkBackdrop}
          cameraPresetRequest={cameraPresetRequest}
          onSelectPart={handleSelectPartFrom3D}
        />

        {/* Top-Left Minimal Spec Header (unboxed typography, zero viewport clutter) */}
        <div className="pointer-events-none absolute top-3 right-4 left-4 z-10 max-w-md sm:top-4 sm:right-auto sm:left-6">
          <div
            className={`flex flex-wrap items-center gap-1.5 font-mono text-xs tabular-nums ${
              darkBackdrop ? 'text-slate-400' : 'text-slate-600'
            }`}
          >
            <span className={`font-semibold ${darkBackdrop ? 'text-blue-400' : 'text-blue-700'}`}>
              {assembly.patentId}
            </span>
            <span aria-hidden="true">·</span>
            <span>{assembly.drawings.length} sheets</span>
            <span aria-hidden="true">·</span>
            <span>{assembly.parts.length} parts</span>
            {assembly.filingYear && assembly.filingYear !== 'N/A' && (
              <>
                <span aria-hidden="true">·</span>
                <span>{assembly.filingYear}</span>
              </>
            )}
            {(assembly.revision ?? 1) > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span className={darkBackdrop ? 'text-blue-300' : 'text-blue-700'}>
                  Rev {assembly.revision}
                </span>
                {previousAssemblyStack.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRevertRender}
                    className={`pointer-events-auto ml-1 inline-flex items-center gap-1 font-sans font-medium hover:underline ${
                      darkBackdrop ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    <Undo2 className="h-3 w-3" />
                    <span>Revert</span>
                  </button>
                )}
              </>
            )}
          </div>
          <h1
            className={`mt-1 font-display text-xl font-semibold tracking-tight leading-snug sm:text-2xl ${
              darkBackdrop ? 'text-white' : 'text-slate-900'
            }`}
            style={{ textWrap: 'balance' }}
          >
            {assembly.title}
          </h1>

          {/* Stage-level error banner when drawer is closed */}
          {reconstructError && !drawerOpen && (
            <div
              role="alert"
              className="pointer-events-auto mt-2 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 shadow-xs"
            >
              <span>{reconstructError}</span>
              <button
                type="button"
                onClick={() => setReconstructError(null)}
                aria-label="Dismiss error"
                className="shrink-0 text-red-600 hover:text-red-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Selected Part Quick Readout when user clicks a 3D mesh */}
          {selectedPart && (
            <div
              className={`pointer-events-auto mt-2 inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                darkBackdrop
                  ? 'border-slate-700 bg-[#161C27]/95 text-slate-200'
                  : 'border-slate-200 bg-white/95 text-slate-800'
              }`}
            >
              <span className="font-mono font-semibold text-blue-600">
                Ref. {selectedPart.refNumeral}
              </span>
              <span className="font-medium">{selectedPart.name}</span>
              <button
                type="button"
                onClick={() => openDrawer('components')}
                className="ml-1 font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                Inspect
              </button>
              <button
                type="button"
                onClick={() => setSelectedPartId(null)}
                aria-label="Clear part selection"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Ms Fantastic Signature Commentary */}
          {showQuoteBanner && (
            <div
              className={`pointer-events-auto mt-2.5 flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs shadow-xs ${
                darkBackdrop
                  ? 'border-slate-700/90 bg-[#161C27]/95 text-slate-200'
                  : 'border-slate-200 bg-white/95 text-slate-700'
              }`}
            >
              <div className="leading-relaxed">
                <p>
                  <span
                    className={`font-semibold ${
                      darkBackdrop ? 'text-blue-400' : 'text-blue-700'
                    }`}
                  >
                    Ms Fantastic:{' '}
                  </span>
                  {assembly.msFantasticQuote}
                </p>
                {lastChangeSummary && (
                  <p
                    className={`mt-1 font-mono text-[11px] tabular-nums ${
                      darkBackdrop ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    Rev {assembly.revision ?? 2}: {lastChangeSummary}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowQuoteBanner(false)}
                aria-label="Dismiss Ms Fantastic note"
                className="shrink-0 rounded p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Mobile quick access buttons for Sheets / Parts */}
          <div className="pointer-events-auto mt-2.5 flex items-center gap-2 md:hidden">
            <button
              type="button"
              onClick={() => openDrawer('sheets')}
              className="rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800"
            >
              2D Sheets ({assembly.drawings.length})
            </button>
            <button
              type="button"
              onClick={() => openDrawer('components')}
              className="rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800"
            >
              Components ({assembly.parts.length})
            </button>
          </div>
        </div>

        {/* Live Reconstruction / Re-Render Progress Overlay */}
        {isReconstructing && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/40 p-6"
          >
            <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center shadow-lg">
              <Loader2 className="mx-auto h-7 w-7 animate-spin text-blue-700" />
              <h2 className="mt-3 font-display text-base font-semibold text-slate-900">
                {reconstructingMode === 'rerender'
                  ? 'Auditing & Re-Rendering 3D Model'
                  : 'Analyzing 2D Patent Line Drawings'}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                {reconstructingMode === 'rerender' ? (
                  <>
                    Ms Fantastic is comparing the current 3D render of{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {reconstructingLabel}
                    </span>{' '}
                    against every 2D patent drawing to correct mismatched shapes, alignment, and
                    materials...
                  </>
                ) : (
                  <>
                    Ms Fantastic is correlating multi-orientation sheets for{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {reconstructingLabel}
                    </span>{' '}
                    to synthesize outer housings and internal mechanisms...
                  </>
                )}
              </p>
            </div>
          </div>
        )}

        {/* Interactive Fabrication Materials Breakdown Legend (Materials View) */}
        {viewMode === 'materials' && (
          <MaterialsLegend
            assembly={assembly}
            isolatedMaterial={isolatedMaterial}
            onToggleIsolateMaterial={handleIsolateMaterial}
            darkBackdrop={darkBackdrop}
            dockCollapsed={dockCollapsed}
          />
        )}

        {/* Unified Collapsible Bottom Control Dock */}
        <BottomControlDock
          collapsed={dockCollapsed}
          onToggleCollapsed={() => setDockCollapsed((prev) => !prev)}
          viewMode={viewMode}
          onChangeViewMode={handleChangeViewMode}
          xrayOpacity={xrayOpacity}
          onChangeXrayOpacity={setXrayOpacity}
          explodeAmount={explodeAmount}
          onChangeExplodeAmount={(val) => {
            setExplodeAmount(val);
            if (val === 1 || val === 0) {
              triggerCameraPreset('isometric');
            }
          }}
          onCameraPreset={triggerCameraPreset}
          darkBackdrop={darkBackdrop}
          onToggleBackdrop={() => setDarkBackdrop((prev) => !prev)}
          drawerOpen={drawerOpen}
          isReconstructing={isReconstructing}
          canRevert={previousAssemblyStack.length > 0}
          revision={assembly.revision ?? 1}
          onRerender={handleRerenderAssembly}
          onRevertRender={handleRevertRender}
        />

        {/* Collapsible Right Studio Drawer (Patent Search, 2D Sheets, Components) */}
        {drawerOpen && (
          <aside
            aria-label="Patent studio panel"
            className="absolute top-0 right-0 bottom-0 z-30 flex w-full max-w-[420px] flex-col border-l border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div role="tablist" aria-label="Studio drawer tabs" className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    ['search', 'Search'],
                    ['sheets', `2D Sheets (${assembly.drawings.length})`],
                    ['components', `Parts (${assembly.parts.length})`],
                  ] as const
                ).map(([tabKey, label]) => (
                  <button
                    key={tabKey}
                    type="button"
                    role="tab"
                    aria-selected={drawerTab === tabKey}
                    onClick={() => setDrawerTab(tabKey)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      drawerTab === tabKey
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close studio panel"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {reconstructError && (
              <div
                role="alert"
                className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
              >
                <span>{reconstructError}</span>
                <button
                  type="button"
                  onClick={() => setReconstructError(null)}
                  aria-label="Dismiss error"
                  className="shrink-0 text-red-600 hover:text-red-900"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-4 pt-4">
              {drawerTab === 'search' && (
                <PatentSearchPanel
                  externalSearch={externalSearch}
                  vaultPatents={CURATED_PATENT_VAULT}
                  activePatentId={assembly.patentId}
                  isReconstructing={isReconstructing}
                  reconstructingLabel={reconstructingLabel}
                  onSelectVaultPatent={handleSelectVaultPatent}
                  onReconstructFromGooglePatent={handleReconstructFromGooglePatent}
                  onReconstructFromUploads={handleReconstructFromUploads}
                />
              )}

              {drawerTab === 'sheets' && (
                <DrawingSheetsPanel
                  assembly={assembly}
                  onAlignCameraToSheet={handleAlignCameraToSheet}
                />
              )}

              {drawerTab === 'components' && (
                <ComponentsPanel
                  assembly={assembly}
                  selectedPartId={selectedPartId}
                  isolatedMaterial={isolatedMaterial}
                  hiddenPartIds={hiddenPartIds}
                  onSelectPart={setSelectedPartId}
                  onIsolateMaterial={handleIsolateMaterial}
                  onTogglePartVisibility={handleTogglePartVisibility}
                  onShowAllParts={() => setHiddenPartIds(new Set())}
                />
              )}
            </div>
          </aside>
        )}
      </main>
    </div>
  );
}
