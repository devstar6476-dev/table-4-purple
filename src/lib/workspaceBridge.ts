import { useEffect, useRef } from 'react';

export type UnifiedWorkspaceId = 'safety' | 'agriq' | 'patentledger' | 'render' | 'folio';
export type GlobalSearchSource = UnifiedWorkspaceId | 'topbar';

export interface WorkspaceHandoffPayload {
  id: string;
  sourceWorkspace: UnifiedWorkspaceId;
  targetWorkspace: UnifiedWorkspaceId;
  patentId?: string;
  organisationName?: string;
  inventorName?: string;
  title?: string;
  createdAt: number;
}

export interface GlobalSearchPayload {
  id: string;
  query: string;
  sourceWorkspace: GlobalSearchSource;
  createdAt: number;
}

const HANDOFF_EVENT_NAME = 'team4:workspace-handoff';
const GLOBAL_SEARCH_EVENT_NAME = 'team4:global-search';
const GLOBAL_SEARCH_STORAGE_KEY = 'team4_purple_global_search_v1';

const pendingByTarget: Partial<Record<UnifiedWorkspaceId, WorkspaceHandoffPayload>> = {};
let latestGlobalSearch: GlobalSearchPayload | null = null;

function loadStoredGlobalSearch(): GlobalSearchPayload | null {
  if (latestGlobalSearch) return latestGlobalSearch;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(GLOBAL_SEARCH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GlobalSearchPayload;
    if (parsed && typeof parsed.query === 'string' && parsed.query.trim()) {
      latestGlobalSearch = parsed;
      return parsed;
    }
  } catch {
    // ignore storage parse error
  }
  return null;
}

export function getLatestGlobalSearch(): GlobalSearchPayload | null {
  return loadStoredGlobalSearch();
}

export function publishGlobalSearch(
  rawQuery: string,
  sourceWorkspace: GlobalSearchSource,
): GlobalSearchPayload | null {
  if (typeof window === 'undefined') return null;
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;

  const existing = loadStoredGlobalSearch();
  if (
    existing &&
    existing.query.trim().toLowerCase() === trimmed.toLowerCase() &&
    sourceWorkspace !== 'topbar'
  ) {
    return existing;
  }

  const payload: GlobalSearchPayload = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    query: trimmed,
    sourceWorkspace,
    createdAt: Date.now(),
  };
  latestGlobalSearch = payload;
  try {
    window.sessionStorage.setItem(GLOBAL_SEARCH_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota error
  }
  window.dispatchEvent(
    new CustomEvent<GlobalSearchPayload | null>(GLOBAL_SEARCH_EVENT_NAME, {
      detail: payload,
    }),
  );
  return payload;
}

export function clearGlobalSearch(): void {
  latestGlobalSearch = null;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(GLOBAL_SEARCH_STORAGE_KEY);
  } catch {
    // ignore
  }
  window.dispatchEvent(
    new CustomEvent<GlobalSearchPayload | null>(GLOBAL_SEARCH_EVENT_NAME, {
      detail: null,
    }),
  );
}

export function subscribeGlobalSearch(
  listener: (payload: GlobalSearchPayload | null) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<GlobalSearchPayload | null>;
    listener(custom.detail ?? null);
  };
  window.addEventListener(GLOBAL_SEARCH_EVENT_NAME, handler);
  return () => window.removeEventListener(GLOBAL_SEARCH_EVENT_NAME, handler);
}

/**
 * Syncs a workspace with the latest global search whenever the workspace is active.
 * Runs each unique search ID at most once per workspace and never echoes back to its own source.
 */
export function useWorkspaceGlobalSearch(
  workspaceId: UnifiedWorkspaceId,
  isActive: boolean,
  onApplySearch: (query: string) => void,
): void {
  const onApplyRef = useRef(onApplySearch);
  onApplyRef.current = onApplySearch;
  const lastAppliedIdRef = useRef<string | null>(null);

  useEffect(() => {
    const maybeApply = (payload: GlobalSearchPayload | null) => {
      if (!payload || !payload.query.trim()) return;
      if (payload.id === lastAppliedIdRef.current) return;
      if (payload.sourceWorkspace === workspaceId) {
        lastAppliedIdRef.current = payload.id;
        return;
      }
      if (!isActive) return;
      lastAppliedIdRef.current = payload.id;
      onApplyRef.current(payload.query);
    };

    if (isActive) {
      maybeApply(getLatestGlobalSearch());
    }

    return subscribeGlobalSearch((payload) => {
      if (!payload) {
        lastAppliedIdRef.current = null;
        return;
      }
      maybeApply(payload);
    });
  }, [workspaceId, isActive]);
}

export function looksLikePatentId(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const cleaned = raw.trim().toUpperCase().replace(/[\s,.\-_/]+/g, '');
  return /^(US|EP|WO|GB|JP|CN|DE|FR|KR|CA|AU|CH|NL|SE|IN)[A-Z0-9]{4,20}$/.test(cleaned);
}

export function normalizeHandoffPatentId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s,.\-_/]+/g, '');
}

export function dispatchWorkspaceHandoff(
  input: Omit<WorkspaceHandoffPayload, 'id' | 'createdAt'>,
): void {
  if (typeof window === 'undefined') return;
  const payload: WorkspaceHandoffPayload = {
    ...input,
    patentId: input.patentId ? normalizeHandoffPatentId(input.patentId) : undefined,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  pendingByTarget[payload.targetWorkspace] = payload;
  window.dispatchEvent(
    new CustomEvent<WorkspaceHandoffPayload>(HANDOFF_EVENT_NAME, {
      detail: payload,
    }),
  );
}

export function consumePendingWorkspaceHandoff(
  targetWorkspace: UnifiedWorkspaceId,
): WorkspaceHandoffPayload | null {
  const item = pendingByTarget[targetWorkspace] ?? null;
  if (item) {
    delete pendingByTarget[targetWorkspace];
  }
  return item;
}

export function subscribeWorkspaceHandoff(
  listener: (payload: WorkspaceHandoffPayload) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<WorkspaceHandoffPayload>;
    if (custom.detail) {
      listener(custom.detail);
    }
  };
  window.addEventListener(HANDOFF_EVENT_NAME, handler);
  return () => window.removeEventListener(HANDOFF_EVENT_NAME, handler);
}
