import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ExternalLink,
  GitBranch,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { fetchPortfolioCitations } from '../services/api';
import type { CitationReference, PatentCitationBundle, ResearchDocument } from '../types';
import { resolveDocumentTrl } from '../utils/trlGrading';

interface CitationGraphWidgetProps {
  documents: ResearchDocument[];
  onSelectDocument: (docId: string) => void;
  onImportPatentById?: (canonicalId: string) => Promise<void>;
  externalFocusPatentId?: string | null;
  savedLibraryIds?: Set<string>;
  onSaveNodeToLibrary?: (node: {
    canonicalId: string;
    title: string;
    assignee: string;
    date: string;
    sourceUrl: string;
    portfolioDocId?: string;
  }) => Promise<void>;
}

type DirectionFilter = 'all' | 'backward' | 'forward' | 'shared';

interface CitationNode {
  id: string;
  canonicalId: string;
  role: 'portfolio' | 'backward' | 'forward';
  title: string;
  assignee: string;
  date: string;
  year: string;
  sourceUrl: string;
  portfolioDocId?: string;
  trlLevel?: number;
  x: number;
  y: number;
  portfolioLinksCount: number;
  totalBackward?: number;
  totalForward?: number;
}

interface CitationEdge {
  id: string;
  source: string;
  target: string;
  kind: 'backward' | 'forward' | 'internal';
}

function extractYear(raw?: string): string {
  if (!raw) return '';
  const m = raw.match(/(\d{4})/);
  return m ? m[1] : '';
}

function isPatentDocument(doc: ResearchDocument): boolean {
  return doc.sourceType === 'patent' || /^[A-Z]{2}\d{4,}/i.test(doc.canonicalId.trim());
}

export function CitationGraphWidget({
  documents,
  onSelectDocument,
  onImportPatentById,
  externalFocusPatentId,
  savedLibraryIds,
  onSaveNodeToLibrary,
}: CitationGraphWidgetProps) {
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>('all');
  const [focusPatentId, setFocusPatentId] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const [citationBundles, setCitationBundles] = useState<Record<string, PatentCitationBundle>>({});
  const [isLoadingCitations, setIsLoadingCitations] = useState(false);
  const [citationError, setCitationError] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);
  const fetchedIdsRef = useRef<Set<string>>(new Set());

  const patentDocs = useMemo(() => documents.filter(isPatentDocument), [documents]);

  const patentKeySignature = useMemo(
    () =>
      patentDocs
        .map((d) => d.canonicalId.trim().toUpperCase())
        .sort()
        .join(','),
    [patentDocs]
  );

  const loadCitationsForPatents = async (forceRefresh = false) => {
    const ids = patentDocs
      .map((d) => d.canonicalId.trim().toUpperCase())
      .filter((id) => forceRefresh || !fetchedIdsRef.current.has(id));

    if (ids.length === 0) return;
    setIsLoadingCitations(true);
    setCitationError(null);
    try {
      const res = await fetchPortfolioCitations(ids);
      for (const id of ids) fetchedIdsRef.current.add(id);
      setCitationBundles((prev) => ({ ...prev, ...res.citationsByPatent }));
    } catch (err) {
      setCitationError(
        err instanceof Error ? err.message : 'Unable to fetch live citation network from patents.google.com.'
      );
    } finally {
      setIsLoadingCitations(false);
    }
  };

  useEffect(() => {
    if (patentDocs.length === 0) return;
    void loadCitationsForPatents(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patentKeySignature]);

  // Sync external focus requests from the Individual & Organization link graph
  useEffect(() => {
    if (!externalFocusPatentId) return;
    const normalized = externalFocusPatentId.trim().toUpperCase();
    if (patentDocs.some((d) => d.canonicalId.trim().toUpperCase() === normalized)) {
      setFocusPatentId(normalized);
      setSelectedNodeId(normalized);
    }
  }, [externalFocusPatentId, patentDocs]);

  // Reset focus filter if the focused patent is no longer in the portfolio
  useEffect(() => {
    if (
      focusPatentId !== 'all' &&
      !patentDocs.some((d) => d.canonicalId.trim().toUpperCase() === focusPatentId)
    ) {
      setFocusPatentId('all');
    }
  }, [patentDocs, focusPatentId]);

  const { nodes, edges, stats } = useMemo(() => {
    const portfolioByCanon = new Map<string, ResearchDocument>();
    for (const doc of patentDocs) {
      portfolioByCanon.set(doc.canonicalId.trim().toUpperCase(), doc);
    }

    const activePortfolioDocs =
      focusPatentId === 'all'
        ? patentDocs
        : patentDocs.filter((d) => d.canonicalId.trim().toUpperCase() === focusPatentId);

    const activePortfolioIds = new Set(
      activePortfolioDocs.map((d) => d.canonicalId.trim().toUpperCase())
    );

    const backwardMap = new Map<
      string,
      { ref: CitationReference; linkedPortfolio: Set<string> }
    >();
    const forwardMap = new Map<
      string,
      { ref: CitationReference; linkedPortfolio: Set<string> }
    >();
    const rawEdges: CitationEdge[] = [];
    const seenEdges = new Set<string>();

    const pushEdge = (source: string, target: string, kind: CitationEdge['kind']) => {
      if (source === target) return;
      const key = `${source}->${target}:${kind}`;
      if (seenEdges.has(key)) return;
      seenEdges.add(key);
      rawEdges.push({ id: key, source, target, kind });
    };

    for (const doc of activePortfolioDocs) {
      const pId = doc.canonicalId.trim().toUpperCase();
      const bundle = citationBundles[pId];

      // Backward citations (Prior art cited by this portfolio patent)
      const backwardRefs: CitationReference[] = [];
      const seenBack = new Set<string>();

      if (bundle?.backward) {
        for (const ref of bundle.backward) {
          const cid = ref.canonicalId.trim().toUpperCase();
          if (cid === pId || seenBack.has(cid)) continue;
          seenBack.add(cid);
          backwardRefs.push(ref);
        }
      }
      for (const localCited of doc.citedIds || []) {
        const cid = localCited.trim().toUpperCase();
        if (!cid || cid === pId || seenBack.has(cid)) continue;
        seenBack.add(cid);
        backwardRefs.push({
          canonicalId: cid,
          title: '',
          assignee: '',
          priorityDate: '',
          publicationDate: '',
          sourceUrl: `https://patents.google.com/patent/${encodeURIComponent(cid)}/en`,
        });
      }

      for (const ref of backwardRefs) {
        const cid = ref.canonicalId.trim().toUpperCase();
        if (portfolioByCanon.has(cid)) {
          if (activePortfolioIds.has(cid)) {
            pushEdge(pId, cid, 'internal');
          }
          continue;
        }
        const entry = backwardMap.get(cid);
        if (entry) {
          entry.linkedPortfolio.add(pId);
          if (!entry.ref.title && ref.title) entry.ref = ref;
        } else {
          backwardMap.set(cid, { ref, linkedPortfolio: new Set([pId]) });
        }
        pushEdge(pId, cid, 'backward');
      }

      // Forward citations (Newer patents citing this portfolio patent)
      if (bundle?.forward) {
        for (const ref of bundle.forward) {
          const cid = ref.canonicalId.trim().toUpperCase();
          if (!cid || cid === pId) continue;
          if (portfolioByCanon.has(cid)) {
            if (activePortfolioIds.has(cid)) {
              pushEdge(cid, pId, 'internal');
            }
            continue;
          }
          const entry = forwardMap.get(cid);
          if (entry) {
            entry.linkedPortfolio.add(pId);
            if (!entry.ref.title && ref.title) entry.ref = ref;
          } else {
            forwardMap.set(cid, { ref, linkedPortfolio: new Set([pId]) });
          }
          pushEdge(cid, pId, 'forward');
        }
      }
    }

    const q = searchTerm.trim().toLowerCase();
    const matchesSearch = (id: string, title: string, assignee: string) => {
      if (!q) return true;
      return `${id} ${title} ${assignee}`.toLowerCase().includes(q);
    };

    // Rank backward & forward citations: shared multi-patent hubs first, then titled records
    let backwardList = Array.from(backwardMap.entries())
      .filter(([cid, entry]) =>
        matchesSearch(cid, entry.ref.title, entry.ref.assignee)
      )
      .sort(
        (a, b) =>
          b[1].linkedPortfolio.size - a[1].linkedPortfolio.size ||
          (b[1].ref.title ? 1 : 0) - (a[1].ref.title ? 1 : 0) ||
          (b[1].ref.publicationDate || '').localeCompare(a[1].ref.publicationDate || '')
      );

    let forwardList = Array.from(forwardMap.entries())
      .filter(([cid, entry]) =>
        matchesSearch(cid, entry.ref.title, entry.ref.assignee)
      )
      .sort(
        (a, b) =>
          b[1].linkedPortfolio.size - a[1].linkedPortfolio.size ||
          (b[1].ref.publicationDate || '').localeCompare(a[1].ref.publicationDate || '')
      );

    const sharedHubCount =
      backwardList.filter(([, e]) => e.linkedPortfolio.size >= 2).length +
      forwardList.filter(([, e]) => e.linkedPortfolio.size >= 2).length;
    const internalLinkCount = rawEdges.filter((e) => e.kind === 'internal').length;

    if (directionFilter === 'backward') {
      forwardList = [];
    } else if (directionFilter === 'forward') {
      backwardList = [];
    } else if (directionFilter === 'shared') {
      backwardList = backwardList.filter(([, e]) => e.linkedPortfolio.size >= 2);
      forwardList = forwardList.filter(([, e]) => e.linkedPortfolio.size >= 2);
    }

    // Cap rendered peripheral nodes per column for crisp SVG legibility
    const maxPerSide = focusPatentId === 'all' ? 12 : 14;
    const visibleBackward = backwardList.slice(0, maxPerSide);
    const visibleForward = forwardList.slice(0, maxPerSide);

    const canvasHeight = 460;
    const topPad = 58;
    const bottomPad = 32;
    const usableH = canvasHeight - topPad - bottomPad;

    const distributeY = (idx: number, count: number) => {
      if (count <= 1) return topPad + usableH / 2;
      return topPad + (idx / (count - 1)) * usableH;
    };

    const computedNodes: CitationNode[] = [];

    // Left column: Backward prior art
    visibleBackward.forEach(([cid, entry], idx) => {
      const colJitter = visibleBackward.length > 7 && idx % 2 === 1 ? 56 : 0;
      computedNodes.push({
        id: cid,
        canonicalId: cid,
        role: 'backward',
        title: entry.ref.title || `Prior Art Patent ${cid}`,
        assignee: entry.ref.assignee,
        date: entry.ref.publicationDate || entry.ref.priorityDate || '',
        year: extractYear(entry.ref.publicationDate || entry.ref.priorityDate),
        sourceUrl: entry.ref.sourceUrl,
        x: 108 + colJitter,
        y: distributeY(idx, visibleBackward.length),
        portfolioLinksCount: entry.linkedPortfolio.size,
      });
    });

    // Center column: Portfolio patents
    const visiblePortfolio = activePortfolioDocs.filter((d) =>
      matchesSearch(d.canonicalId, d.title, d.organizations.join(' ')) ||
      visibleBackward.some(([, e]) => e.linkedPortfolio.has(d.canonicalId.trim().toUpperCase())) ||
      visibleForward.some(([, e]) => e.linkedPortfolio.has(d.canonicalId.trim().toUpperCase()))
    );

    visiblePortfolio.forEach((doc, idx) => {
      const cid = doc.canonicalId.trim().toUpperCase();
      const bundle = citationBundles[cid];
      const trl = resolveDocumentTrl(doc);
      computedNodes.push({
        id: cid,
        canonicalId: doc.canonicalId,
        role: 'portfolio',
        title: doc.title,
        assignee: doc.organizations[0] || '',
        date: doc.publicationDate || doc.filingDate || '',
        year: extractYear(doc.publicationDate || doc.filingDate),
        sourceUrl: doc.sourceUrl || `https://patents.google.com/patent/${cid}/en`,
        portfolioDocId: doc.id,
        trlLevel: trl.level,
        x: 440,
        y: distributeY(idx, visiblePortfolio.length),
        portfolioLinksCount:
          (bundle?.totalBackward ?? doc.citedIds.length) + (bundle?.totalForward ?? 0),
        totalBackward: bundle?.totalBackward ?? doc.citedIds.length,
        totalForward: bundle?.totalForward ?? 0,
      });
    });

    // Right column: Forward citing patents
    visibleForward.forEach(([cid, entry], idx) => {
      const colJitter = visibleForward.length > 7 && idx % 2 === 1 ? -56 : 0;
      computedNodes.push({
        id: cid,
        canonicalId: cid,
        role: 'forward',
        title: entry.ref.title || `Citing Patent ${cid}`,
        assignee: entry.ref.assignee,
        date: entry.ref.publicationDate || entry.ref.priorityDate || '',
        year: extractYear(entry.ref.publicationDate || entry.ref.priorityDate),
        sourceUrl: entry.ref.sourceUrl,
        x: 772 + colJitter,
        y: distributeY(idx, visibleForward.length),
        portfolioLinksCount: entry.linkedPortfolio.size,
      });
    });

    const nodeIdSet = new Set(computedNodes.map((n) => n.id));
    const visibleEdges = rawEdges.filter((e) => {
      if (!nodeIdSet.has(e.source) || !nodeIdSet.has(e.target)) return false;
      if (directionFilter === 'backward' && e.kind === 'forward') return false;
      if (directionFilter === 'forward' && e.kind === 'backward') return false;
      return true;
    });

    return {
      nodes: computedNodes,
      edges: visibleEdges,
      stats: {
        portfolioCount: activePortfolioDocs.length,
        totalBackwardUnique: backwardMap.size,
        totalForwardUnique: forwardMap.size,
        sharedAndInternal: sharedHubCount + internalLinkCount,
        sharedHubCount,
        internalLinkCount,
      },
    };
  }, [patentDocs, citationBundles, focusPatentId, directionFilter, searchTerm]);

  const nodeLookup = useMemo(() => {
    const map = new Map<string, CitationNode>();
    for (const n of nodes) map.set(n.id, n);
    return map;
  }, [nodes]);

  const defaultNode = useMemo(
    () => nodes.find((n) => n.role === 'portfolio') || nodes[0] || null,
    [nodes]
  );

  const selectedNode = selectedNodeId
    ? nodeLookup.get(selectedNodeId) || defaultNode
    : defaultNode;

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
  }, [edges, selectedNode]);

  const { citedBySelected, citingSelected } = useMemo(() => {
    if (!selectedNode) return { citedBySelected: [] as CitationNode[], citingSelected: [] as CitationNode[] };
    const backwardTargets: CitationNode[] = [];
    const forwardSources: CitationNode[] = [];

    for (const edge of connectedEdges) {
      if (edge.source === selectedNode.id) {
        const target = nodeLookup.get(edge.target);
        if (target) backwardTargets.push(target);
      } else if (edge.target === selectedNode.id) {
        const source = nodeLookup.get(edge.source);
        if (source) forwardSources.push(source);
      }
    }
    return { citedBySelected: backwardTargets, citingSelected: forwardSources };
  }, [selectedNode, connectedEdges, nodeLookup]);

  const handleImportExternal = async (canonicalId: string) => {
    if (!onImportPatentById) return;
    setImportingId(canonicalId);
    try {
      await onImportPatentById(canonicalId);
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-blue-700" />
            <h3 className="text-base font-semibold text-slate-900">
              Patent Citation Network Graph
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Directional network of backward prior art cited by your portfolio and newer forward patents citing it from patents.google.com
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={focusPatentId}
            onChange={(e) => {
              setFocusPatentId(e.target.value);
              setSelectedNodeId(e.target.value === 'all' ? null : e.target.value);
            }}
            aria-label="Filter citation graph by patent"
            className="max-w-[210px] px-2.5 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          >
            <option value="all">All Portfolio Patents ({patentDocs.length})</option>
            {patentDocs.map((doc) => {
              const cid = doc.canonicalId.trim().toUpperCase();
              return (
                <option key={doc.id} value={cid}>
                  {doc.canonicalId} — {doc.title.slice(0, 28)}
                </option>
              );
            })}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'All Citations' },
                { id: 'backward', label: 'Cited By Portfolio' },
                { id: 'forward', label: 'Citing Portfolio' },
                { id: 'shared', label: 'Shared Hubs' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDirectionFilter(opt.id)}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  directionFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void loadCitationsForPatents(true)}
            disabled={isLoadingCitations || patentDocs.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isLoadingCitations ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{isLoadingCitations ? 'Loading Citations…' : 'Refresh Citations'}</span>
          </button>
        </div>
      </div>

      {/* Quantitative Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border border-slate-200 rounded-md bg-slate-50/60">
        <div className="px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500">Portfolio Patents</div>
          <div className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
            {stats.portfolioCount}
          </div>
        </div>
        <div className="px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500">Backward Prior Art Cited</div>
          <div className="text-sm font-mono tabular-nums font-semibold text-amber-800 mt-0.5">
            {stats.totalBackwardUnique}
          </div>
        </div>
        <div className="px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500">Forward Citing Patents</div>
          <div className="text-sm font-mono tabular-nums font-semibold text-emerald-700 mt-0.5">
            {isLoadingCitations && stats.totalForwardUnique === 0 ? '…' : stats.totalForwardUnique}
          </div>
        </div>
        <div className="px-3.5 py-2.5">
          <div className="text-[11px] text-slate-500">Shared Hubs &amp; Internal Links</div>
          <div className="text-sm font-mono tabular-nums font-semibold text-blue-700 mt-0.5">
            {stats.sharedHubCount} hubs · {stats.internalLinkCount} internal
          </div>
        </div>
      </div>

      {citationError && (
        <div className="px-3 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
          {citationError}
        </div>
      )}

      {patentDocs.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-md">
          Import at least one patent from patents.google.com to visualize backward prior art and forward citing patents.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Interactive Directional SVG Citation Graph */}
          <div className="lg:col-span-8 border border-slate-200 rounded-md bg-slate-50/70 relative overflow-hidden min-h-[460px] flex flex-col">
            <div className="px-3.5 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3.5 text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block" />
                  <span>Cited Prior Art</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" />
                  <span>Portfolio Patent</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                  <span>Citing Patent</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Filter ID, assignee…"
                    className="pl-6 pr-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded focus:outline-none focus:border-blue-600 w-36"
                  />
                </div>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
                    aria-label="Zoom out citation graph"
                    className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 w-10 text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(1.5, +(z + 0.15).toFixed(2)))}
                    aria-label="Zoom in citation graph"
                    className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    aria-label="Reset citation graph zoom"
                    className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-auto flex items-center justify-center">
              <svg
                viewBox="0 0 880 460"
                className="w-full h-[420px] select-none transition-transform duration-150"
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }}
              >
                <defs>
                  <marker
                    id="cite-arrow-back"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#D97706" />
                  </marker>
                  <marker
                    id="cite-arrow-fwd"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#059669" />
                  </marker>
                  <marker
                    id="cite-arrow-int"
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="6"
                    markerHeight="6"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#1D4ED8" />
                  </marker>
                </defs>

                {/* Column Guide Hairlines & Labels */}
                <line x1="278" y1="36" x2="278" y2="444" stroke="#E2E8F0" strokeDasharray="4 4" />
                <line x1="602" y1="36" x2="602" y2="444" stroke="#E2E8F0" strokeDasharray="4 4" />

                <text x="136" y="24" textAnchor="middle" className="fill-slate-500 text-[11px] font-medium">
                  ← Backward Prior Art (Cited By)
                </text>
                <text x="440" y="24" textAnchor="middle" className="fill-slate-800 text-[11px] font-semibold">
                  Current Portfolio Patents
                </text>
                <text x="744" y="24" textAnchor="middle" className="fill-slate-500 text-[11px] font-medium">
                  Forward Citing Patents ←
                </text>

                {/* Directional Citation Edges */}
                {edges.map((edge) => {
                  const s = nodeLookup.get(edge.source);
                  const t = nodeLookup.get(edge.target);
                  if (!s || !t) return null;

                  const isHighlighted =
                    selectedNode &&
                    (edge.source === selectedNode.id || edge.target === selectedNode.id);

                  let pathD = '';
                  if (edge.kind === 'internal') {
                    const midY = (s.y + t.y) / 2;
                    const curveOffset = Math.max(55, Math.abs(t.y - s.y) * 0.45);
                    pathD = `M ${s.x} ${s.y} Q ${s.x + curveOffset} ${midY} ${t.x} ${t.y}`;
                  } else {
                    const startX = s.x + (t.x < s.x ? -16 : 16);
                    const endX = t.x + (t.x < s.x ? 14 : -14);
                    const cpx = (startX + endX) / 2;
                    pathD = `M ${startX} ${s.y} C ${cpx} ${s.y}, ${cpx} ${t.y}, ${endX} ${t.y}`;
                  }

                  const stroke =
                    edge.kind === 'internal'
                      ? '#1D4ED8'
                      : edge.kind === 'forward'
                        ? '#059669'
                        : '#D97706';

                  const markerEnd =
                    edge.kind === 'internal'
                      ? 'url(#cite-arrow-int)'
                      : edge.kind === 'forward'
                        ? 'url(#cite-arrow-fwd)'
                        : 'url(#cite-arrow-back)';

                  return (
                    <path
                      key={edge.id}
                      d={pathD}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isHighlighted ? 2.1 : 1.15}
                      strokeOpacity={selectedNode && !isHighlighted ? 0.16 : isHighlighted ? 0.92 : 0.55}
                      markerEnd={markerEnd}
                    />
                  );
                })}

                {/* Citation Nodes */}
                {nodes.map((node) => {
                  const isSelected = selectedNode?.id === node.id;
                  const isConnected = connectedEdges.some(
                    (e) => e.source === node.id || e.target === node.id
                  );
                  const dimmed = Boolean(selectedNode && !isSelected && !isConnected);
                  const isSharedHub = node.role !== 'portfolio' && node.portfolioLinksCount >= 2;

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      onClick={() => setSelectedNodeId(node.id)}
                      className="cursor-pointer"
                      opacity={dimmed ? 0.24 : 1}
                    >
                      {node.role === 'portfolio' ? (
                        <>
                          <rect
                            x={-54}
                            y={-15}
                            width={108}
                            height={30}
                            rx={5}
                            fill={isSelected ? '#1D4ED8' : '#EFF6FF'}
                            stroke="#1D4ED8"
                            strokeWidth={isSelected ? 2.2 : 1.4}
                          />
                          <text
                            y={-1}
                            textAnchor="middle"
                            className={`font-mono text-[10px] font-semibold ${
                              isSelected ? 'fill-white' : 'fill-blue-900'
                            }`}
                          >
                            {node.canonicalId}
                          </text>
                          <text
                            y={10}
                            textAnchor="middle"
                            className={`font-mono text-[9px] ${
                              isSelected ? 'fill-blue-100' : 'fill-slate-600'
                            }`}
                          >
                            {node.year ? `${node.year} · ` : ''}
                            {node.totalBackward ?? 0}← / {node.totalForward ?? 0}→
                          </text>
                        </>
                      ) : (
                        <>
                          {isSharedHub && (
                            <circle
                              r={13}
                              fill="none"
                              stroke={node.role === 'forward' ? '#059669' : '#D97706'}
                              strokeWidth={1.2}
                              strokeDasharray="3 2"
                            />
                          )}
                          <circle
                            r={isSharedHub ? 9 : 7}
                            fill={
                              isSelected
                                ? node.role === 'forward'
                                  ? '#059669'
                                  : '#B45309'
                                : node.role === 'forward'
                                  ? '#ECFDF5'
                                  : '#FEF3C7'
                            }
                            stroke={node.role === 'forward' ? '#059669' : '#B45309'}
                            strokeWidth={isSelected ? 2.2 : 1.5}
                          />
                          <text
                            x={node.role === 'backward' ? -13 : 13}
                            y={3}
                            textAnchor={node.role === 'backward' ? 'end' : 'start'}
                            className="font-mono text-[9.5px] font-medium fill-slate-800"
                          >
                            {node.canonicalId}
                            {node.year ? ` (${node.year})` : ''}
                          </text>
                        </>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Right-Hand Citation Node Inspector */}
          <div className="lg:col-span-4 border border-slate-200 rounded-md p-4 bg-white flex flex-col justify-between gap-4">
            {selectedNode ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <span
                      className={
                        selectedNode.role === 'portfolio'
                          ? 'font-medium text-blue-700'
                          : selectedNode.role === 'forward'
                            ? 'font-medium text-emerald-700'
                            : 'font-medium text-amber-800'
                      }
                    >
                      {selectedNode.role === 'portfolio'
                        ? 'Portfolio Patent'
                        : selectedNode.role === 'forward'
                          ? 'Forward Citing Patent'
                          : 'Backward Prior Art'}
                    </span>
                    {selectedNode.year && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{selectedNode.year}</span>
                      </>
                    )}
                    {selectedNode.trlLevel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">TRL {selectedNode.trlLevel}</span>
                      </>
                    )}
                  </div>

                  <h4 className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                    {selectedNode.canonicalId}
                  </h4>

                  <p className="text-xs font-medium text-slate-800 leading-snug">
                    {selectedNode.title}
                  </p>

                  {(selectedNode.assignee || selectedNode.date) && (
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {[selectedNode.assignee, selectedNode.date].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {selectedNode.portfolioDocId ? (
                    <button
                      type="button"
                      onClick={() => onSelectDocument(selectedNode.portfolioDocId!)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Open in Reader</span>
                    </button>
                  ) : onImportPatentById ? (
                    <button
                      type="button"
                      onClick={() => void handleImportExternal(selectedNode.canonicalId)}
                      disabled={importingId === selectedNode.canonicalId}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {importingId === selectedNode.canonicalId ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {importingId === selectedNode.canonicalId
                          ? 'Importing…'
                          : 'Import to Portfolio'}
                      </span>
                    </button>
                  ) : null}

                  {onSaveNodeToLibrary && (() => {
                    const isSavedLib =
                      savedLibraryIds?.has(selectedNode.canonicalId.trim().toUpperCase()) ?? false;
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          void onSaveNodeToLibrary({
                            canonicalId: selectedNode.canonicalId,
                            title: selectedNode.title,
                            assignee: selectedNode.assignee,
                            date: selectedNode.date,
                            sourceUrl: selectedNode.sourceUrl,
                            portfolioDocId: selectedNode.portfolioDocId,
                          })
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap cursor-pointer ${
                          isSavedLib
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {isSavedLib ? (
                          <BookmarkCheck className="w-3.5 h-3.5" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        <span>{isSavedLib ? 'In Library' : 'Save to Library'}</span>
                      </button>
                    );
                  })()}

                  <a
                    href={selectedNode.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded transition-colors whitespace-nowrap"
                  >
                    <span>patents.google.com</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                {/* Upstream / Backward Citations from Selected */}
                <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span className="inline-flex items-center gap-1">
                      <ArrowLeft className="w-3.5 h-3.5 text-amber-700" />
                      <span>Cites Prior Art ({citedBySelected.length})</span>
                    </span>
                  </div>
                  {citedBySelected.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      No backward citation edges visible in current filter.
                    </p>
                  ) : (
                    <div className="space-y-1 max-h-[115px] overflow-y-auto pr-1">
                      {citedBySelected.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedNodeId(item.id)}
                          className="w-full text-left px-2 py-1.5 rounded border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                            <span className="font-semibold text-amber-800">{item.canonicalId}</span>
                            <span className="text-slate-500">{item.year || '—'}</span>
                          </div>
                          <div className="text-[11px] text-slate-700 truncate mt-0.5">
                            {item.title}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Downstream / Forward Citing Patents */}
                <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                    <span className="inline-flex items-center gap-1">
                      <ArrowRight className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Cited By ({citingSelected.length})</span>
                    </span>
                  </div>
                  {citingSelected.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      {isLoadingCitations
                        ? 'Fetching forward citations from patents.google.com…'
                        : 'No forward citing patents visible in current filter.'}
                    </p>
                  ) : (
                    <div className="space-y-1 max-h-[115px] overflow-y-auto pr-1">
                      {citingSelected.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedNodeId(item.id)}
                          className="w-full text-left px-2 py-1.5 rounded border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                            <span className="font-semibold text-emerald-800">{item.canonicalId}</span>
                            <span className="text-slate-500">{item.year || '—'}</span>
                          </div>
                          <div className="text-[11px] text-slate-700 truncate mt-0.5">
                            {item.title}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Select any patent node to inspect its backward prior art and forward citing patents.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
