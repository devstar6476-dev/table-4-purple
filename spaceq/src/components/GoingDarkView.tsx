import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  ExternalLink,
  Eye,
  FlaskConical,
  Loader2,
  Radar,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  User,
} from 'lucide-react';
import {
  GoingDarkEntityType,
  GoingDarkStatus,
  GoingDarkTarget,
} from '../types.ts';

interface GoingDarkViewProps {
  watchlist: GoingDarkTarget[];
  isScanning: boolean;
  scanningEntityId: string | null;
  scanError: string | null;
  onScanEntity: (input: {
    entityName: string;
    entityType: GoingDarkEntityType;
    domainFocus: string;
    region: string;
    replaceId?: string;
  }) => Promise<void>;
  onRemoveTarget: (id: string) => void;
  onPivotToDiscovery: (target: GoingDarkTarget) => void;
}

function statusBadgeClasses(status: GoingDarkStatus): string {
  switch (status) {
    case 'Going Dark':
      return 'border-red-200 bg-red-50 text-red-700';
    case 'Elevated':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'Watch':
      return 'border-blue-200 bg-blue-50 text-blue-700';
    default:
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
}

function scoreBarColor(score: number): string {
  if (score >= 75) return 'bg-red-600';
  if (score >= 50) return 'bg-amber-500';
  if (score >= 25) return 'bg-blue-500';
  return 'bg-emerald-500';
}

function EntityIcon({ type }: { type: GoingDarkEntityType }) {
  if (type === 'researcher') return <User className="h-3.5 w-3.5" />;
  if (type === 'lab') return <FlaskConical className="h-3.5 w-3.5" />;
  return <Building2 className="h-3.5 w-3.5" />;
}

export function GoingDarkView({
  watchlist,
  isScanning,
  scanningEntityId,
  scanError,
  onScanEntity,
  onRemoveTarget,
  onPivotToDiscovery,
}: GoingDarkViewProps) {
  const [entityName, setEntityName] = useState('');
  const [entityType, setEntityType] = useState<GoingDarkEntityType>('researcher');
  const [domainFocus, setDomainFocus] = useState('');
  const [region, setRegion] = useState('Global');
  const [selectedId, setSelectedId] = useState<string>(watchlist[0]?.id ?? '');

  const sortedWatchlist = useMemo(
    () => [...watchlist].sort((a, b) => b.goingDarkScore - a.goingDarkScore),
    [watchlist],
  );

  const selectedTarget =
    sortedWatchlist.find((item) => item.id === selectedId) ?? sortedWatchlist[0] ?? null;

  const stats = useMemo(() => {
    const goingDark = watchlist.filter((w) => w.status === 'Going Dark').length;
    const elevated = watchlist.filter((w) => w.status === 'Elevated').length;
    const normal = watchlist.filter((w) => w.status === 'Normal' || w.status === 'Watch').length;
    return { total: watchlist.length, goingDark, elevated, normal };
  }, [watchlist]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entityName.trim() || isScanning) return;
    await onScanEntity({
      entityName: entityName.trim(),
      entityType,
      domainFocus: domainFocus.trim() || 'rocket propulsion, rotating detonation engines & aerospace GNC',
      region: region.trim() || 'Global',
    });
    setEntityName('');
    setDomainFocus('');
  };

  const maxTimelineVal = useMemo(() => {
    if (!selectedTarget || selectedTarget.timeline.length === 0) return 1;
    return Math.max(
      1,
      ...selectedTarget.timeline.map((pt) => Math.max(pt.papers, pt.patents)),
    );
  }, [selectedTarget]);

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
            <Radar className="h-3.5 w-3.5 text-red-600" />
            OSINT Silence &amp; Shift Detector
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900">
            Going Dark Signal Radar
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Monitor key researchers, university labs, and R&amp;D organizations. Detect when open
            academic publishing abruptly drops, shifts into closed patent filings, or moves toward
            stealth commercialization or defense/government pickup.
          </p>
        </div>

        {/* Summary KPI Pills */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
            <span className="text-slate-500">Tracked</span>
            <div className="font-mono text-base font-bold text-slate-900">{stats.total}</div>
          </div>
          <div className="rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs">
            <span className="text-red-700">Going Dark</span>
            <div className="font-mono text-base font-bold text-red-700">{stats.goingDark}</div>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs">
            <span className="text-amber-800">Elevated</span>
            <div className="font-mono text-base font-bold text-amber-800">{stats.elevated}</div>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs">
            <span className="text-emerald-700">Open / Watch</span>
            <div className="font-mono text-base font-bold text-emerald-700">{stats.normal}</div>
          </div>
        </div>
      </div>

      {/* Add & Scan Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Scan a Researcher, Lab, or Organization
          </h2>
          <span className="text-xs text-slate-500">
            Uses live Google Search grounding across journals, patent offices &amp; news
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Name *
            </label>
            <input
              type="text"
              value={entityName}
              onChange={(e) => setEntityName(e.target.value)}
              placeholder="e.g. Purdue Zucrow Labs, Reaction Engines, Relativity Space, Prof. Venkat Raman..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              required
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Entity Type</label>
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value as GoingDarkEntityType)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="researcher">Researcher</option>
              <option value="lab">University Lab</option>
              <option value="organization">Company / Org</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Technology / Research Domain
            </label>
            <input
              type="text"
              value={domainFocus}
              onChange={(e) => setDomainFocus(e.target.value)}
              placeholder="e.g. rotating detonation engines, methalox turbopumps, ceramic matrix TPS..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Region</label>
            <input
              type="text"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder="Global"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {scanError ? (
            <p className="text-xs font-medium text-red-700 flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {scanError}
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              Tip: Try scanning a prolific university lab or deep-tech founder to compare their
              open paper cadence vs. patent filings.
            </p>
          )}

          <button
            type="submit"
            disabled={isScanning || !entityName.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isScanning && !scanningEntityId ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Scanning OSINT Signals...
              </>
            ) : (
              <>
                <Search className="h-3.5 w-3.5" />
                Scan for Going Dark Signal
              </>
            )}
          </button>
        </div>
      </form>

      {/* Main Split: Watchlist (Left) + Signal Dossier (Right) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Watchlist */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Monitored Entities (Sorted by Anomaly Score)
            </h2>
          </div>

          {sortedWatchlist.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
              No researchers or labs monitored yet. Run your first scan above.
            </div>
          ) : (
            sortedWatchlist.map((target) => {
              const isSelected = selectedTarget?.id === target.id;
              const isRescanning = scanningEntityId === target.id;

              return (
                <div
                  key={target.id}
                  onClick={() => setSelectedId(target.id)}
                  className={`cursor-pointer rounded-xl border p-4 transition-all ${
                    isSelected
                      ? 'border-blue-500 bg-white ring-2 ring-blue-500/15 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">
                        <EntityIcon type={target.entityType} />
                        <span>{target.entityType}</span>
                        {target.region && (
                          <>
                            <span>·</span>
                            <span>{target.region}</span>
                          </>
                        )}
                        {target.isStarterExample && (
                          <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                            Example
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 truncate text-sm font-semibold text-slate-900">
                        {target.entityName}
                      </h3>
                      <p className="mt-0.5 line-clamp-1 text-xs text-slate-600">
                        {target.domainFocus}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                        target.status,
                      )}`}
                    >
                      {target.status}
                    </span>
                  </div>

                  {/* Score bar */}
                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${scoreBarColor(
                          target.goingDarkScore,
                        )}`}
                        style={{ width: `${target.goingDarkScore}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-700">
                      {target.goingDarkScore}/100
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-medium text-slate-700">{target.signalType}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onScanEntity({
                            entityName: target.entityName,
                            entityType: target.entityType,
                            domainFocus: target.domainFocus,
                            region: target.region || 'Global',
                            replaceId: target.id,
                          });
                        }}
                        disabled={isScanning}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                        title="Re-scan live"
                      >
                        <RefreshCw
                          className={`h-3 w-3 ${isRescanning ? 'animate-spin text-blue-600' : ''}`}
                        />
                        Re-scan
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveTarget(target.id);
                        }}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        title="Remove from watchlist"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Detailed Signal Dossier */}
        <div className="lg:col-span-7">
          {selectedTarget ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-6">
              {/* Top Dossier Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadgeClasses(
                        selectedTarget.status,
                      )}`}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {selectedTarget.status} · {selectedTarget.goingDarkScore}/100
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {selectedTarget.signalType}
                    </span>
                  </div>
                  <h2 className="mt-2 font-display text-xl font-bold text-slate-900">
                    {selectedTarget.entityName}
                  </h2>
                  <p className="mt-1 text-xs text-slate-600">
                    Domain: <span className="font-medium text-slate-800">{selectedTarget.domainFocus}</span>
                    {' · '}Last open paper: <span className="font-mono font-medium">{selectedTarget.lastOpenPublicationYear}</span>
                    {' · '}Est. silence: <span className="font-mono font-medium">{selectedTarget.silenceMonthsEstimate} mo</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onPivotToDiscovery(selectedTarget)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Pivot to Patent Discovery
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* 6-Year Open Papers vs Patents Timeline */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Open Papers vs. Patent Filings Cadence
                  </h3>
                  <div className="flex items-center gap-4 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" />
                      Open Papers
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-xs bg-amber-500" />
                      Patent Filings
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-4">
                  <div className="grid grid-cols-6 gap-3 items-end h-36">
                    {selectedTarget.timeline.map((pt) => {
                      const paperPct = Math.round((pt.papers / maxTimelineVal) * 100);
                      const patentPct = Math.round((pt.patents / maxTimelineVal) * 100);
                      return (
                        <div key={pt.year} className="flex flex-col items-center h-full justify-end">
                          <div className="flex items-end gap-1.5 w-full justify-center h-28">
                            <div className="flex flex-col items-center justify-end h-full w-5">
                              <span className="text-[10px] font-mono text-slate-500 mb-0.5">
                                {pt.papers}
                              </span>
                              <div
                                className="w-full rounded-t bg-blue-500 transition-all"
                                style={{ height: `${Math.max(pt.papers > 0 ? 10 : 2, paperPct)}%` }}
                              />
                            </div>
                            <div className="flex flex-col items-center justify-end h-full w-5">
                              <span className="text-[10px] font-mono text-slate-500 mb-0.5">
                                {pt.patents}
                              </span>
                              <div
                                className="w-full rounded-t bg-amber-500 transition-all"
                                style={{ height: `${Math.max(pt.patents > 0 ? 10 : 2, patentPct)}%` }}
                              />
                            </div>
                          </div>
                          <span className="mt-2 font-mono text-[11px] font-medium text-slate-600">
                            {pt.year}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Analyst Assessment Grid */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Signal Summary
                  </h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                    {selectedTarget.summary}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Likely Driver
                  </h4>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                    {selectedTarget.likelyReason}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-blue-800">
                  Recommended Analyst Action
                </h4>
                <p className="mt-1 text-sm text-blue-950">{selectedTarget.recommendedAction}</p>
              </div>

              {/* Verified Evidence */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Evidence Trail
                </h3>
                <div className="space-y-2">
                  {selectedTarget.evidence.length === 0 ? (
                    <p className="text-xs text-slate-500">No external evidence links returned.</p>
                  ) : (
                    selectedTarget.evidence.map((ev, idx) => (
                      <div
                        key={`${ev.title}-${idx}`}
                        className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-slate-900">
                            {ev.url ? (
                              <a
                                href={ev.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                              >
                                {ev.title}
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            ) : (
                              ev.title
                            )}
                          </div>
                          <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-600">
                            {ev.sourceType} {ev.year ? `· ${ev.year}` : ''}
                          </span>
                        </div>
                        {ev.takeaway && <p className="mt-1 text-slate-600">{ev.takeaway}</p>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
              Select a monitored entity to inspect its publication cadence and Going Dark signals.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
