export type UnifiedWorkspaceId = 'safety' | 'agriq' | 'patentledger' | 'render' | 'folio';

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

const HANDOFF_EVENT_NAME = 'team4:workspace-handoff';

const pendingByTarget: Partial<Record<UnifiedWorkspaceId, WorkspaceHandoffPayload>> = {};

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
