import React, { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Box,
  Compass,
  FileSearch,
  Home,
  Layers,
  LayoutDashboard,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import UnifiedHub from './components/UnifiedHub';
import SafetyApp from './workspaces/safety/SafetyApp';
import { ErrorBoundary as SafetyErrorBoundary } from './workspaces/safety/components/ErrorBoundary';
import AgriqApp from './workspaces/agriq/AgriqApp';
import { ErrorBoundary as AgriqErrorBoundary } from './workspaces/agriq/components/ErrorBoundary';
import PatentLedgerApp from './workspaces/patentledger/PatentLedgerApp';
import { ErrorBoundary as PatentLedgerErrorBoundary } from './workspaces/patentledger/components/ErrorBoundary';
import RenderApp from './workspaces/render/RenderApp';
import FolioApp from './workspaces/folio/FolioApp';
import { ErrorBoundary as FolioErrorBoundary } from './workspaces/folio/components/ErrorBoundary';
import {
  clearGlobalSearch,
  dispatchWorkspaceHandoff,
  getLatestActivePatent,
  getLatestGlobalSearch,
  publishGlobalSearch,
  subscribeActivePatent,
  subscribeGlobalSearch,
  subscribeWorkspaceHandoff,
  type ActivePatentContext,
  type UnifiedWorkspaceId,
} from './lib/workspaceBridge';

export type ViewTabId = 'hub' | UnifiedWorkspaceId;

const WORKSPACE_STORAGE_KEY = 'team4_purple_active_workspace_v3';

const NAV_TABS: {
  id: ViewTabId;
  label: string;
  subtitle: string;
  title: string;
}[] = [
  {
    id: 'hub',
    label: 'Unified Hub',
    subtitle: 'Search all engines together & jump to any module',
    title: 'Team 4 Purple — Unified Patent Intelligence Platform',
  },
  {
    id: 'safety',
    label: 'Research & Briefings',
    subtitle: '4-Pool Discovery · Daily Watch · 3D CAD · PPTX',
    title: 'Research & Briefings — Team 4 Purple',
  },
  {
    id: 'agriq',
    label: '3D Blueprint & TRL',
    subtitle: '3D Blueprints · NASA TRL · PDF Patents · Strategy',
    title: '3D Blueprint & TRL — Team 4 Purple',
  },
  {
    id: 'patentledger',
    label: 'Patent Registry',
    subtitle: 'National & Global Patent Offices · Timeline · Entities',
    title: 'Patent Registry — Team 4 Purple',
  },
  {
    id: 'render',
    label: '2D-to-3D Studio',
    subtitle: 'Multi-Sheet 2D-to-3D CAD · X-Ray · Exploded Assembly',
    title: '2D-to-3D Studio — Team 4 Purple',
  },
  {
    id: 'folio',
    label: 'Analytics & Map',
    subtitle: 'Geospatial Map · Citation Graph · Link Analysis · Compare',
    title: 'Analytics & Map — Team 4 Purple',
  },
];

function isValidTab(value: string | null): value is ViewTabId {
  return (
    value === 'hub' ||
    value === 'safety' ||
    value === 'agriq' ||
    value === 'patentledger' ||
    value === 'render' ||
    value === 'folio'
  );
}

function getInitialTab(): ViewTabId {
  if (typeof window === 'undefined') return 'hub';
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('workspace');
  if (isValidTab(fromQuery)) {
    return fromQuery;
  }
  const stored = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
  if (isValidTab(stored)) {
    return stored;
  }
  return 'hub';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ViewTabId>(getInitialTab);
  const [handoffBanner, setHandoffBanner] = useState<string | null>(null);
  const [globalQueryInput, setGlobalQueryInput] = useState<string>(
    () => getLatestGlobalSearch()?.query ?? '',
  );
  const [syncedQuery, setSyncedQuery] = useState<string>(
    () => getLatestGlobalSearch()?.query ?? '',
  );
  const [activePatent, setActivePatent] = useState<ActivePatentContext | null>(
    () => getLatestActivePatent(),
  );
  const [mountedWorkspaces, setMountedWorkspaces] = useState<Record<UnifiedWorkspaceId, boolean>>(
    () => {
      const initial = getInitialTab();
      return {
        safety: initial === 'safety',
        agriq: initial === 'agriq',
        patentledger: initial === 'patentledger',
        render: initial === 'render',
        folio: initial === 'folio',
      };
    },
  );

  useEffect(() => {
    if (activeTab !== 'hub') {
      setMountedWorkspaces((prev) =>
        prev[activeTab] ? prev : { ...prev, [activeTab]: true },
      );
    }
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, activeTab);

    const url = new URL(window.location.href);
    url.searchParams.set('workspace', activeTab);
    window.history.replaceState({}, '', url.toString());

    const meta = NAV_TABS.find((w) => w.id === activeTab);
    if (meta) {
      document.title = meta.title;
    }
  }, [activeTab]);

  useEffect(() => {
    return subscribeActivePatent((ctx) => setActivePatent(ctx));
  }, []);

  useEffect(() => {
    return subscribeGlobalSearch((payload) => {
      const next = payload?.query ?? '';
      setSyncedQuery(next);
      setGlobalQueryInput(next);
    });
  }, []);

  useEffect(() => {
    return subscribeWorkspaceHandoff((payload) => {
      setMountedWorkspaces((prev) => ({ ...prev, [payload.targetWorkspace]: true }));
      setActiveTab(payload.targetWorkspace);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      const subject =
        payload.patentId || payload.organisationName || payload.inventorName || 'Patent';
      const targetLabel =
        NAV_TABS.find((w) => w.id === payload.targetWorkspace)?.label ??
        payload.targetWorkspace;
      setHandoffBanner(`${subject} → ${targetLabel}`);
    });
  }, []);

  useEffect(() => {
    if (!handoffBanner) return;
    const timer = window.setTimeout(() => setHandoffBanner(null), 5000);
    return () => window.clearTimeout(timer);
  }, [handoffBanner]);

  const handleTopBarSearch = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = globalQueryInput.trim();
    if (!trimmed) return;
    publishGlobalSearch(trimmed, 'topbar');
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Unified Top-Level Navigation & Global Search Bar (h-11 / 44px) */}
      <div className="sticky top-0 z-40 h-11 bg-slate-900 text-white border-b border-slate-800 px-3 sm:px-5 no-print">
        <div className="max-w-[1680px] h-full mx-auto flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setActiveTab('hub')}
            className="flex items-center gap-2 shrink-0 cursor-pointer"
            title="Return to Team 4 Purple Unified Hub"
          >
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-purple-500/20 border border-purple-400/30 text-purple-200 text-xs font-semibold tracking-tight hover:bg-purple-500/30 transition-colors">
              <Layers className="w-3.5 h-3.5 text-purple-300" />
              <span className="hidden sm:inline">Team 4 · Purple</span>
            </span>
          </button>

          <div
            role="tablist"
            aria-label="Platform modules"
            className="flex items-center gap-1 bg-slate-800/90 p-1 rounded-lg border border-slate-700/80 overflow-x-auto"
          >
            {NAV_TABS.map((ws) => {
              const isActive = activeTab === ws.id;
              const Icon =
                ws.id === 'hub'
                  ? Home
                  : ws.id === 'safety'
                    ? ShieldCheck
                    : ws.id === 'agriq'
                      ? Compass
                      : ws.id === 'patentledger'
                        ? FileSearch
                        : ws.id === 'render'
                          ? Box
                          : LayoutDashboard;
              return (
                <button
                  key={ws.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(ws.id)}
                  title={`${ws.label} — ${ws.subtitle}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{ws.label}</span>
                </button>
              );
            })}
          </div>

          {/* Unified Cross-Tab Patent Link + Global Search Input */}
          <div className="flex items-center gap-2 shrink-0">
            {activePatent && activeTab !== 'patentledger' ? (
              <a
                href={`?workspace=patentledger&patent=${encodeURIComponent(activePatent.patentId)}`}
                onClick={(e) => {
                  e.preventDefault();
                  dispatchWorkspaceHandoff({
                    sourceWorkspace: activeTab === 'hub' ? 'safety' : activeTab,
                    targetWorkspace: 'patentledger',
                    patentId: activePatent.patentId,
                    title: activePatent.title,
                  });
                }}
                title={`Trace ${activePatent.patentId} in Patent Registry`}
                className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 shadow-sm"
              >
                <FileSearch className="w-3 h-3 shrink-0" />
                <span>Registry: {activePatent.patentId}</span>
                <ArrowRight className="w-3 h-3 shrink-0" />
              </a>
            ) : null}

            {handoffBanner ? (
              <span className="hidden 2xl:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[11px] font-medium whitespace-nowrap">
                <ArrowRight className="w-3 h-3" />
                <span>{handoffBanner}</span>
              </span>
            ) : null}

            <form
              onSubmit={handleTopBarSearch}
              className="relative flex items-center"
              title="Search once here or in any module — syncs across the entire platform"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                value={globalQueryInput}
                onChange={(e) => setGlobalQueryInput(e.target.value)}
                placeholder="Search platform..."
                className="w-32 sm:w-44 lg:w-52 pl-8 pr-7 py-1 rounded-md bg-slate-800 border border-slate-700 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500/40"
              />
              {syncedQuery ? (
                <button
                  type="button"
                  onClick={() => clearGlobalSearch()}
                  title="Clear synced search"
                  className="absolute right-1.5 p-0.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              ) : null}
            </form>
          </div>
        </div>
      </div>

      {/* Unified View Containers */}
      <div className="flex-1 flex flex-col">
        <div className={activeTab === 'hub' ? 'block flex-1' : 'hidden'}>
          <UnifiedHub onSelectWorkspace={(ws) => setActiveTab(ws)} />
        </div>

        {mountedWorkspaces.safety && (
          <div
            className={
              activeTab === 'safety' ? 'workspace-safety block flex-1' : 'hidden'
            }
          >
            <SafetyErrorBoundary>
              <SafetyApp isActive={activeTab === 'safety'} />
            </SafetyErrorBoundary>
          </div>
        )}

        {mountedWorkspaces.agriq && (
          <div
            className={
              activeTab === 'agriq' ? 'workspace-agriq block flex-1' : 'hidden'
            }
          >
            <AgriqErrorBoundary>
              <AgriqApp isActive={activeTab === 'agriq'} />
            </AgriqErrorBoundary>
          </div>
        )}

        {mountedWorkspaces.patentledger && (
          <div
            className={
              activeTab === 'patentledger'
                ? 'workspace-patentledger block flex-1'
                : 'hidden'
            }
          >
            <PatentLedgerErrorBoundary>
              <PatentLedgerApp isActive={activeTab === 'patentledger'} />
            </PatentLedgerErrorBoundary>
          </div>
        )}

        {mountedWorkspaces.render && (
          <div
            className={
              activeTab === 'render'
                ? 'workspace-render h-[calc(100vh-2.75rem)] w-full overflow-hidden'
                : 'hidden'
            }
          >
            <SafetyErrorBoundary>
              <RenderApp isActive={activeTab === 'render'} />
            </SafetyErrorBoundary>
          </div>
        )}

        {mountedWorkspaces.folio && (
          <div
            className={
              activeTab === 'folio' ? 'workspace-folio block flex-1' : 'hidden'
            }
          >
            <FolioErrorBoundary>
              <FolioApp isActive={activeTab === 'folio'} />
            </FolioErrorBoundary>
          </div>
        )}
      </div>
    </div>
  );
}
