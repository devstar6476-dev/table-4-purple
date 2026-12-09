import React, { useEffect, useState } from 'react';
import { ArrowRight, Compass, FileSearch, Layers, ShieldCheck } from 'lucide-react';
import SafetyApp from './workspaces/safety/SafetyApp';
import { ErrorBoundary as SafetyErrorBoundary } from './workspaces/safety/components/ErrorBoundary';
import AgriqApp from './workspaces/agriq/AgriqApp';
import { ErrorBoundary as AgriqErrorBoundary } from './workspaces/agriq/components/ErrorBoundary';
import PatentLedgerApp from './workspaces/patentledger/PatentLedgerApp';
import { ErrorBoundary as PatentLedgerErrorBoundary } from './workspaces/patentledger/components/ErrorBoundary';
import {
  subscribeWorkspaceHandoff,
  type UnifiedWorkspaceId,
} from './lib/workspaceBridge';

export type WorkspaceId = UnifiedWorkspaceId;

const WORKSPACE_STORAGE_KEY = 'team4_purple_active_workspace_v1';

const WORKSPACES: {
  id: WorkspaceId;
  label: string;
  subtitle: string;
  title: string;
}[] = [
  {
    id: 'safety',
    label: 'Safety Pattern Explorer',
    subtitle: '4-Pool Discovery · Daily Watch · 3D CAD · PPTX',
    title: 'Safety Pattern Explorer — Team 4 Purple',
  },
  {
    id: 'agriq',
    label: 'AgriScope R&D (CymruAgri)',
    subtitle: '3D Blueprints · NASA TRL · PDF Patents · Strategy',
    title: 'AgriScope R&D (CymruAgri) — Team 4 Purple',
  },
  {
    id: 'patentledger',
    label: 'PatentLedger',
    subtitle: 'National Offices · Coherence · Timeline · Aliases',
    title: 'PatentLedger — Team 4 Purple',
  },
];

function isValidWorkspace(value: string | null): value is WorkspaceId {
  return value === 'safety' || value === 'agriq' || value === 'patentledger';
}

function getInitialWorkspace(): WorkspaceId {
  if (typeof window === 'undefined') return 'safety';
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('workspace');
  if (isValidWorkspace(fromQuery)) {
    return fromQuery;
  }
  const stored = window.localStorage.getItem(WORKSPACE_STORAGE_KEY);
  if (isValidWorkspace(stored)) {
    return stored;
  }
  return 'safety';
}

export default function App() {
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceId>(getInitialWorkspace);
  const [handoffBanner, setHandoffBanner] = useState<string | null>(null);
  const [mountedWorkspaces, setMountedWorkspaces] = useState<Record<WorkspaceId, boolean>>(() => {
    const initial = getInitialWorkspace();
    return {
      safety: initial === 'safety',
      agriq: initial === 'agriq',
      patentledger: initial === 'patentledger',
    };
  });

  useEffect(() => {
    setMountedWorkspaces((prev) =>
      prev[activeWorkspace] ? prev : { ...prev, [activeWorkspace]: true },
    );
    window.localStorage.setItem(WORKSPACE_STORAGE_KEY, activeWorkspace);

    const url = new URL(window.location.href);
    url.searchParams.set('workspace', activeWorkspace);
    window.history.replaceState({}, '', url.toString());

    const meta = WORKSPACES.find((w) => w.id === activeWorkspace);
    if (meta) {
      document.title = meta.title;
    }
  }, [activeWorkspace]);

  useEffect(() => {
    return subscribeWorkspaceHandoff((payload) => {
      setMountedWorkspaces((prev) => ({ ...prev, [payload.targetWorkspace]: true }));
      setActiveWorkspace(payload.targetWorkspace);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      const subject =
        payload.patentId || payload.organisationName || payload.inventorName || 'Patent';
      const targetLabel =
        WORKSPACES.find((w) => w.id === payload.targetWorkspace)?.label ??
        payload.targetWorkspace;
      setHandoffBanner(`${subject} → ${targetLabel}`);
    });
  }, []);

  useEffect(() => {
    if (!handoffBanner) return;
    const timer = window.setTimeout(() => setHandoffBanner(null), 5000);
    return () => window.clearTimeout(timer);
  }, [handoffBanner]);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Unified Top-Level Workspace Switcher Bar (h-11 / 44px) */}
      <div className="sticky top-0 z-40 h-11 bg-slate-900 text-white border-b border-slate-800 px-4 sm:px-6 no-print">
        <div className="max-w-[1440px] h-full mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-purple-500/20 border border-purple-400/30 text-purple-200 text-xs font-semibold tracking-tight">
              <Layers className="w-3.5 h-3.5 text-purple-300" />
              <span>Team 4 · Purple</span>
            </span>
            <span className="hidden lg:inline text-xs text-slate-400">
              Unified Patent &amp; R&amp;D Suite
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Select application workspace"
            className="flex items-center gap-1 bg-slate-800/90 p-1 rounded-lg border border-slate-700/80 overflow-x-auto"
          >
            {WORKSPACES.map((ws) => {
              const isActive = activeWorkspace === ws.id;
              const Icon =
                ws.id === 'safety'
                  ? ShieldCheck
                  : ws.id === 'agriq'
                    ? Compass
                    : FileSearch;
              return (
                <button
                  key={ws.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveWorkspace(ws.id)}
                  title={`${ws.label} — ${ws.subtitle}`}
                  className={`inline-flex items-center gap-2 px-3 py-1 rounded-md text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{ws.label}</span>
                  <span
                    className={`hidden 2xl:inline text-[11px] ${
                      isActive ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    · {ws.subtitle}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="hidden sm:flex items-center text-[11px] text-slate-400 shrink-0">
            {handoffBanner ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 font-medium">
                <ArrowRight className="w-3 h-3" />
                <span>{handoffBanner}</span>
              </span>
            ) : (
              <span>Connected 3-workspace pipeline</span>
            )}
          </div>
        </div>
      </div>

      {/* Workspace Containers */}
      <div className="flex-1 flex flex-col">
        {mountedWorkspaces.safety && (
          <div
            className={
              activeWorkspace === 'safety' ? 'workspace-safety block flex-1' : 'hidden'
            }
          >
            <SafetyErrorBoundary>
              <SafetyApp />
            </SafetyErrorBoundary>
          </div>
        )}

        {mountedWorkspaces.agriq && (
          <div
            className={
              activeWorkspace === 'agriq' ? 'workspace-agriq block flex-1' : 'hidden'
            }
          >
            <AgriqErrorBoundary>
              <AgriqApp />
            </AgriqErrorBoundary>
          </div>
        )}

        {mountedWorkspaces.patentledger && (
          <div
            className={
              activeWorkspace === 'patentledger'
                ? 'workspace-patentledger block flex-1'
                : 'hidden'
            }
          >
            <PatentLedgerErrorBoundary>
              <PatentLedgerApp />
            </PatentLedgerErrorBoundary>
          </div>
        )}
      </div>
    </div>
  );
}
