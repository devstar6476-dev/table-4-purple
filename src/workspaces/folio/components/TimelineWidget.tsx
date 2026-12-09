import { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CalendarRange,
  GitCommitHorizontal,
  Layers,
  Loader2,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { NetworkIntelligence, ResearchDocument } from '../types';

interface TimelineWidgetProps {
  documents: ResearchDocument[];
  intelligence: NetworkIntelligence | null;
  isAnalyzing: boolean;
  onRunIntelligence: () => void;
  onSelectDocument: (docId: string) => void;
}

type ChartType = 'timeline' | 'bar' | 'area' | 'line' | 'domain';
type DateBasis = 'publication' | 'filing';

interface TimelinePoint {
  doc: ResearchDocument;
  primaryMs: number;
  filingMs: number | null;
  pubMs: number | null;
  primaryDateStr: string;
  year: string;
  lane: string;
}

function parseDateMs(raw?: string): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}$/.test(trimmed)) {
    return Date.UTC(Number(trimmed), 5, 15);
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatShortDate(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function TimelineWidget({
  documents,
  intelligence,
  isAnalyzing,
  onRunIntelligence,
  onSelectDocument,
}: TimelineWidgetProps) {
  const [chartType, setChartType] = useState<ChartType>('timeline');
  const [seriesMode, setSeriesMode] = useState<'all' | 'patent' | 'journal'>('all');
  const [dateBasis, setDateBasis] = useState<DateBasis>('publication');
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const [hoveredYear, setHoveredYear] = useState<string | null>(null);
  const [hoveredDocId, setHoveredDocId] = useState<string | null>(null);

  const filteredDocs = useMemo(() => {
    return documents.filter((doc) => {
      if (seriesMode === 'patent') return doc.sourceType === 'patent';
      if (seriesMode === 'journal') return doc.sourceType !== 'patent';
      return true;
    });
  }, [documents, seriesMode]);

  const timelineBuckets = useMemo(() => {
    const bucketMap = new Map<
      string,
      { year: string; patents: ResearchDocument[]; journals: ResearchDocument[] }
    >();

    for (const doc of filteredDocs) {
      const dateStr =
        dateBasis === 'filing'
          ? doc.filingDate || doc.publicationDate || ''
          : doc.publicationDate || doc.filingDate || '';
      const yearMatch = dateStr.match(/\b(19|20)\d{2}\b/);
      const year = yearMatch ? yearMatch[0] : 'Undated';
      if (!bucketMap.has(year)) {
        bucketMap.set(year, { year, patents: [], journals: [] });
      }
      const bucket = bucketMap.get(year)!;
      if (doc.sourceType === 'patent') {
        bucket.patents.push(doc);
      } else {
        bucket.journals.push(doc);
      }
    }

    const sorted = Array.from(bucketMap.values()).sort((a, b) => a.year.localeCompare(b.year));
    let runningTotal = 0;
    return sorted.map((b) => {
      const total = b.patents.length + b.journals.length;
      runningTotal += total;
      return {
        ...b,
        total,
        cumulative: runningTotal,
      };
    });
  }, [filteredDocs, dateBasis]);

  const timelinePoints = useMemo(() => {
    const points: TimelinePoint[] = [];
    for (const doc of filteredDocs) {
      const pubMs = parseDateMs(doc.publicationDate);
      const filingMs = parseDateMs(doc.filingDate);
      const primaryMs =
        dateBasis === 'filing' ? (filingMs ?? pubMs) : (pubMs ?? filingMs);
      if (primaryMs === null) continue;
      const primaryDateStr =
        dateBasis === 'filing'
          ? doc.filingDate || doc.publicationDate
          : doc.publicationDate || doc.filingDate;
      const yearMatch = primaryDateStr.match(/\b(19|20)\d{2}\b/);
      points.push({
        doc,
        primaryMs,
        filingMs,
        pubMs,
        primaryDateStr,
        year: yearMatch ? yearMatch[0] : String(new Date(primaryMs).getUTCFullYear()),
        lane: doc.domainCategory || doc.classifications[0] || 'Agricultural Machinery',
      });
    }
    return points.sort((a, b) => a.primaryMs - b.primaryMs);
  }, [filteredDocs, dateBasis]);

  const timeRange = useMemo(() => {
    if (timelinePoints.length === 0) {
      const now = Date.now();
      return { minMs: now - 365 * 86400_000, maxMs: now, ticks: [] as Array<{ year: number; pct: number }> };
    }
    let minMs = Infinity;
    let maxMs = -Infinity;
    for (const pt of timelinePoints) {
      const candidates = [pt.primaryMs, pt.filingMs, pt.pubMs].filter(
        (v): v is number => v !== null
      );
      for (const c of candidates) {
        if (c < minMs) minMs = c;
        if (c > maxMs) maxMs = c;
      }
    }
    const pad = Math.max(90 * 86400_000, (maxMs - minMs) * 0.08);
    const paddedMin = minMs - pad;
    const paddedMax = maxMs + pad;
    const span = Math.max(1, paddedMax - paddedMin);

    const startYear = new Date(paddedMin).getUTCFullYear();
    const endYear = new Date(paddedMax).getUTCFullYear();
    const ticks: Array<{ year: number; pct: number }> = [];
    for (let y = startYear; y <= endYear + 1; y++) {
      const ms = Date.UTC(y, 0, 1);
      const pct = ((ms - paddedMin) / span) * 100;
      if (pct >= 0 && pct <= 100) {
        ticks.push({ year: y, pct });
      }
    }
    return { minMs: paddedMin, maxMs: paddedMax, ticks };
  }, [timelinePoints]);

  const lanes = useMemo(() => {
    const grouped = new Map<string, TimelinePoint[]>();
    for (const pt of timelinePoints) {
      if (!grouped.has(pt.lane)) grouped.set(pt.lane, []);
      grouped.get(pt.lane)!.push(pt);
    }
    return Array.from(grouped.entries());
  }, [timelinePoints]);

  const domainBreakdown = useMemo(() => {
    const counts = new Map<string, { patents: number; journals: number; total: number }>();
    for (const doc of filteredDocs) {
      const key = doc.domainCategory || doc.classifications[0] || 'Uncategorized';
      const cur = counts.get(key) || { patents: 0, journals: 0, total: 0 };
      if (doc.sourceType === 'patent') cur.patents += 1;
      else cur.journals += 1;
      cur.total += 1;
      counts.set(key, cur);
    }
    return Array.from(counts.entries())
      .map(([domain, stats]) => ({ domain, ...stats }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [filteredDocs]);

  const maxBucketCount = useMemo(() => {
    return Math.max(1, ...timelineBuckets.map((b) => b.total));
  }, [timelineBuckets]);

  const maxDomainCount = useMemo(() => {
    return Math.max(1, ...domainBreakdown.map((d) => d.total));
  }, [domainBreakdown]);

  const activeMilestones = useMemo(() => {
    return filteredDocs
      .filter((doc) => {
        if (selectedYear) {
          const dateStr =
            dateBasis === 'filing'
              ? doc.filingDate || doc.publicationDate || ''
              : doc.publicationDate || doc.filingDate || '';
          const match = dateStr.match(/\b(19|20)\d{2}\b/);
          const docYear = match ? match[0] : 'Undated';
          if (docYear !== selectedYear) return false;
        }
        if (selectedDomain) {
          const dom = doc.domainCategory || doc.classifications[0] || 'Uncategorized';
          if (dom !== selectedDomain) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da =
          dateBasis === 'filing'
            ? a.filingDate || a.publicationDate || ''
            : a.publicationDate || a.filingDate || '';
        const db =
          dateBasis === 'filing'
            ? b.filingDate || b.publicationDate || ''
            : b.publicationDate || b.filingDate || '';
        return db.localeCompare(da);
      });
  }, [filteredDocs, selectedYear, selectedDomain, dateBasis]);

  const hoveredPoint = useMemo(
    () => timelinePoints.find((p) => p.doc.id === hoveredDocId) || null,
    [timelinePoints, hoveredDocId]
  );

  // Shared SVG Geometry helpers for Area & Line charts
  const svgChart = useMemo(() => {
    const w = 580;
    const h = 195;
    const padL = 32;
    const padR = 20;
    const padT = 18;
    const padB = 28;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const count = timelineBuckets.length;
    const maxY = Math.max(1, ...timelineBuckets.map((b) => b.total));
    const maxCum = Math.max(1, ...timelineBuckets.map((b) => b.cumulative));

    const pts = timelineBuckets.map((b, idx) => {
      const x = count <= 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
      const yTotal = padT + plotH - (b.total / maxY) * plotH;
      const yPatent = padT + plotH - (b.patents.length / maxY) * plotH;
      const yJournal = padT + plotH - (b.journals.length / maxY) * plotH;
      const yCum = padT + plotH - (b.cumulative / maxCum) * plotH;
      return { ...b, x, yTotal, yPatent, yJournal, yCum };
    });

    const toPolyline = (coords: Array<{ x: number; y: number }>) =>
      coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

    const toAreaPath = (coords: Array<{ x: number; y: number }>) => {
      if (coords.length === 0) return '';
      if (coords.length === 1) {
        const c = coords[0];
        return `M ${c.x - 18} ${padT + plotH} L ${c.x - 18} ${c.y} L ${c.x + 18} ${c.y} L ${c.x + 18} ${padT + plotH} Z`;
      }
      const linePart = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
      const last = coords[coords.length - 1];
      const first = coords[0];
      return `${linePart} L ${last.x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${first.x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    };

    return { w, h, padL, padR, padT, padB, plotW, plotH, maxY, pts, toPolyline, toAreaPath };
  }, [timelineBuckets]);

  const toPct = (ms: number) => {
    const span = Math.max(1, timeRange.maxMs - timeRange.minMs);
    return Math.max(1.5, Math.min(98.5, ((ms - timeRange.minMs) / span) * 100));
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Trend &amp; Technology Timeline
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Interactive filing-to-publication timeline and multi-chart activity across {filteredDocs.length} agricultural records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Chart Type Switcher */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
            {(
              [
                { id: 'timeline', label: 'Timeline', icon: CalendarRange },
                { id: 'bar', label: 'Stacked Bar', icon: BarChart3 },
                { id: 'area', label: 'Area', icon: TrendingUp },
                { id: 'line', label: 'Line', icon: Activity },
                { id: 'domain', label: 'Domain Mix', icon: Layers },
              ] as const
            ).map((ct) => {
              const Icon = ct.icon;
              return (
                <button
                  key={ct.id}
                  type="button"
                  onClick={() => setChartType(ct.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    chartType === ct.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-slate-500" />
                  <span>{ct.label}</span>
                </button>
              );
            })}
          </div>

          {/* Series Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'Combined' },
                { id: 'patent', label: 'Patents' },
                { id: 'journal', label: 'Journals' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => setSeriesMode(mode.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  seriesMode === mode.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRunIntelligence}
            disabled={isAnalyzing || documents.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAnalyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{isAnalyzing ? 'Synthesizing…' : 'Synthesize Trends'}</span>
          </button>
        </div>
      </div>

      {filteredDocs.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-md">
          Import agricultural equipment patents or academic papers to visualize timeline trends.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 cols: Chart Stage + Always-Viewable Chronological Timeline */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            <div className="border border-slate-200 rounded-md p-4 bg-slate-50/60 space-y-3">
              {/* Chart Legend & Date Basis Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 bg-blue-700 rounded-xs inline-block" />
                    <span>Google Patents</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 bg-emerald-600 rounded-xs inline-block" />
                    <span>Academic Journals</span>
                  </span>
                  {chartType === 'timeline' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 h-1 bg-blue-300 rounded-xs inline-block" />
                      <span>Filing → Publication Span</span>
                    </span>
                  )}
                  {chartType === 'area' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 border-t-2 border-dashed border-slate-600 inline-block" />
                      <span>Cumulative Total</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 text-[11px]">
                    <span className="text-slate-400">Axis:</span>
                    <button
                      type="button"
                      onClick={() => setDateBasis('publication')}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        dateBasis === 'publication'
                          ? 'bg-slate-200 text-slate-900 font-medium'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Published
                    </button>
                    <button
                      type="button"
                      onClick={() => setDateBasis('filing')}
                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                        dateBasis === 'filing'
                          ? 'bg-slate-200 text-slate-900 font-medium'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Filed
                    </button>
                  </div>

                  {(selectedYear || selectedDomain) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedYear(null);
                        setSelectedDomain(null);
                      }}
                      className="text-blue-700 hover:underline font-medium cursor-pointer whitespace-nowrap"
                    >
                      Clear filter ({[selectedYear, selectedDomain].filter(Boolean).join(' · ')})
                    </button>
                  )}
                </div>
              </div>

              {/* VIEW 1: Interactive Multi-Lane Chronological Swimlane Timeline */}
              {chartType === 'timeline' && (
                <div className="space-y-2">
                  <div className="overflow-x-auto pb-1">
                    <div className="min-w-[540px] bg-white border border-slate-200 rounded-md p-3">
                      {/* Time Axis Ruler */}
                      <div className="relative h-6 border-b border-slate-200 ml-[148px]">
                        {timeRange.ticks.map((tick) => (
                          <button
                            key={tick.year}
                            type="button"
                            onClick={() =>
                              setSelectedYear(
                                selectedYear === String(tick.year) ? null : String(tick.year)
                              )
                            }
                            style={{ left: `${tick.pct}%` }}
                            className={`absolute -translate-x-1/2 top-0 text-[10px] font-mono tabular-nums cursor-pointer px-1 rounded ${
                              selectedYear === String(tick.year)
                                ? 'bg-blue-700 text-white font-semibold'
                                : 'text-slate-500 hover:text-blue-700'
                            }`}
                          >
                            {tick.year}
                          </button>
                        ))}
                      </div>

                      {/* Domain Swimlanes */}
                      <div className="divide-y divide-slate-100">
                        {lanes.map(([laneName, pts]) => (
                          <div key={laneName} className="flex items-stretch min-h-[44px] py-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedDomain(selectedDomain === laneName ? null : laneName)
                              }
                              title={`Filter by ${laneName}`}
                              className={`w-[148px] pr-3 text-left text-[11px] font-medium truncate shrink-0 flex items-center cursor-pointer ${
                                selectedDomain === laneName
                                  ? 'text-blue-700 font-semibold'
                                  : 'text-slate-700 hover:text-blue-700'
                              }`}
                            >
                              <span className="truncate">{laneName}</span>
                            </button>

                            <div className="relative flex-1">
                              {/* Vertical year gridlines */}
                              {timeRange.ticks.map((tick) => (
                                <div
                                  key={tick.year}
                                  style={{ left: `${tick.pct}%` }}
                                  className="absolute inset-y-0 border-l border-slate-100 pointer-events-none"
                                />
                              ))}

                              {/* Document span bars + milestone markers */}
                              {pts.map((pt, idx) => {
                                const isPatent = pt.doc.sourceType === 'patent';
                                const primaryPct = toPct(pt.primaryMs);
                                const hasSpan =
                                  isPatent &&
                                  pt.filingMs !== null &&
                                  pt.pubMs !== null &&
                                  pt.pubMs > pt.filingMs;
                                const startPct = hasSpan ? toPct(pt.filingMs!) : primaryPct;
                                const endPct = hasSpan ? toPct(pt.pubMs!) : primaryPct;
                                const rowTop = 6 + (idx % 2) * 16;
                                const isHovered = hoveredDocId === pt.doc.id;
                                const isDimmed =
                                  (selectedYear && pt.year !== selectedYear) ||
                                  (selectedDomain && pt.lane !== selectedDomain);

                                return (
                                  <div
                                    key={pt.doc.id}
                                    style={{ top: `${rowTop}px` }}
                                    className={`absolute left-0 right-0 h-4 transition-opacity ${
                                      isDimmed ? 'opacity-25' : 'opacity-100'
                                    }`}
                                  >
                                    {hasSpan && (
                                      <div
                                        style={{
                                          left: `${startPct}%`,
                                          width: `${Math.max(1.5, endPct - startPct)}%`,
                                        }}
                                        className="absolute top-1.5 h-1.5 rounded-full bg-blue-200 border border-blue-400/70"
                                      />
                                    )}

                                    {hasSpan && (
                                      <div
                                        style={{ left: `${startPct}%` }}
                                        title={`Filed ${pt.doc.filingDate}`}
                                        className="absolute top-1 -translate-x-1/2 w-2 h-2 rounded-full bg-white border-2 border-blue-500"
                                      />
                                    )}

                                    <button
                                      type="button"
                                      onMouseEnter={() => setHoveredDocId(pt.doc.id)}
                                      onMouseLeave={() => setHoveredDocId(null)}
                                      onClick={() => onSelectDocument(pt.doc.id)}
                                      style={{ left: `${primaryPct}%` }}
                                      className="absolute top-0 -translate-x-1/2 inline-flex items-center gap-1 group cursor-pointer"
                                    >
                                      <span
                                        className={`w-3 h-3 transition-transform ${
                                          isHovered ? 'scale-125' : ''
                                        } ${
                                          isPatent
                                            ? 'rounded-xs bg-blue-700 ring-2 ring-white'
                                            : 'rounded-full bg-emerald-600 ring-2 ring-white'
                                        }`}
                                      />
                                      <span className="font-mono tabular-nums text-[10px] font-semibold text-slate-700 bg-white/95 px-1 rounded border border-slate-200 group-hover:border-blue-600 group-hover:text-blue-700 whitespace-nowrap">
                                        {pt.doc.canonicalId}
                                      </span>
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Hover / Focus Inspection Readout */}
                  <div className="px-3 py-2 bg-white border border-slate-200 rounded text-xs flex flex-wrap items-center justify-between gap-2 min-h-[36px]">
                    {hoveredPoint ? (
                      <>
                        <div className="min-w-0 flex-1 truncate">
                          <span className="font-mono font-semibold text-blue-700 mr-2">
                            {hoveredPoint.doc.canonicalId}
                          </span>
                          <span className="font-medium text-slate-900">
                            {hoveredPoint.doc.title}
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                          {hoveredPoint.doc.filingDate
                            ? `Filed ${hoveredPoint.doc.filingDate} → Pub ${hoveredPoint.doc.publicationDate}`
                            : `Published ${hoveredPoint.doc.publicationDate}`}
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Hover any timeline node for filing-to-grant dates or click to open in the Reader; click a year or domain lane to filter milestones.
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* VIEW 2: Stacked Column Bar Chart */}
              {chartType === 'bar' && (
                <div className="h-48 flex items-end gap-3 pt-4 border-b border-slate-200 pb-2 overflow-x-auto bg-white rounded-md px-3">
                  {timelineBuckets.map((bucket) => {
                    const patentH = Math.round((bucket.patents.length / maxBucketCount) * 124);
                    const journalH = Math.round((bucket.journals.length / maxBucketCount) * 124);
                    const isSelected = selectedYear === bucket.year;

                    return (
                      <button
                        key={bucket.year}
                        type="button"
                        onMouseEnter={() => setHoveredYear(bucket.year)}
                        onMouseLeave={() => setHoveredYear(null)}
                        onClick={() => setSelectedYear(isSelected ? null : bucket.year)}
                        className={`flex-1 min-w-[60px] flex flex-col items-center gap-1.5 cursor-pointer rounded-md p-1 transition-colors ${
                          isSelected ? 'bg-blue-50 ring-1 ring-blue-300' : 'hover:bg-slate-50'
                        }`}
                      >
                        <span className="text-[11px] font-mono tabular-nums text-slate-500">
                          {bucket.total}
                        </span>
                        <div className="w-full max-w-[36px] flex flex-col justify-end gap-0.5 h-[124px]">
                          {journalH > 0 && (
                            <div
                              style={{ height: `${Math.max(journalH, 8)}px` }}
                              className="w-full bg-emerald-600 rounded-t-xs transition-all"
                              title={`${bucket.journals.length} journal paper(s)`}
                            />
                          )}
                          {patentH > 0 && (
                            <div
                              style={{ height: `${Math.max(patentH, 8)}px` }}
                              className={`w-full bg-blue-700 transition-all ${
                                journalH === 0 ? 'rounded-t-xs' : ''
                              }`}
                              title={`${bucket.patents.length} patent(s)`}
                            />
                          )}
                        </div>
                        <span className="text-xs font-mono tabular-nums font-medium text-slate-700">
                          {bucket.year}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* VIEW 3 & 4: Area Trend Chart & Dual-Series Line Chart */}
              {(chartType === 'area' || chartType === 'line') && (
                <div className="bg-white border border-slate-200 rounded-md p-2">
                  <svg
                    viewBox={`0 0 ${svgChart.w} ${svgChart.h}`}
                    className="w-full h-48 overflow-visible"
                    role="img"
                    aria-label={
                      chartType === 'area'
                        ? 'Technology velocity and cumulative area trend chart'
                        : 'Patents versus academic journals line chart'
                    }
                  >
                    <defs>
                      <linearGradient id="patentAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.02" />
                      </linearGradient>
                      <linearGradient id="journalAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#059669" stopOpacity="0.24" />
                        <stop offset="100%" stopColor="#059669" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {/* Horizontal Gridlines & Y-Axis Ticks */}
                    {[0, 0.5, 1].map((frac) => {
                      const y = svgChart.padT + svgChart.plotH * (1 - frac);
                      const val = Math.round(svgChart.maxY * frac);
                      return (
                        <g key={frac}>
                          <line
                            x1={svgChart.padL}
                            x2={svgChart.w - svgChart.padR}
                            y1={y}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeWidth="1"
                          />
                          <text
                            x={svgChart.padL - 8}
                            y={y + 3.5}
                            textAnchor="end"
                            className="fill-slate-400 text-[10px] font-mono"
                          >
                            {val}
                          </text>
                        </g>
                      );
                    })}

                    {/* Area fills when in Area mode */}
                    {chartType === 'area' && (
                      <>
                        {seriesMode !== 'journal' && (
                          <path
                            d={svgChart.toAreaPath(
                              svgChart.pts.map((p) => ({ x: p.x, y: p.yPatent }))
                            )}
                            fill="url(#patentAreaGrad)"
                          />
                        )}
                        {seriesMode !== 'patent' && (
                          <path
                            d={svgChart.toAreaPath(
                              svgChart.pts.map((p) => ({ x: p.x, y: p.yJournal }))
                            )}
                            fill="url(#journalAreaGrad)"
                          />
                        )}
                        {svgChart.pts.length > 1 && (
                          <polyline
                            fill="none"
                            stroke="#475569"
                            strokeWidth="1.75"
                            strokeDasharray="4 4"
                            points={svgChart.toPolyline(
                              svgChart.pts.map((p) => ({ x: p.x, y: p.yCum }))
                            )}
                          />
                        )}
                      </>
                    )}

                    {/* Patent & Journal Lines */}
                    {seriesMode !== 'journal' && svgChart.pts.length > 1 && (
                      <polyline
                        fill="none"
                        stroke="#1d4ed8"
                        strokeWidth="2.4"
                        strokeLinejoin="round"
                        points={svgChart.toPolyline(
                          svgChart.pts.map((p) => ({ x: p.x, y: p.yPatent }))
                        )}
                      />
                    )}
                    {seriesMode !== 'patent' && svgChart.pts.length > 1 && (
                      <polyline
                        fill="none"
                        stroke="#059669"
                        strokeWidth="2.4"
                        strokeLinejoin="round"
                        points={svgChart.toPolyline(
                          svgChart.pts.map((p) => ({ x: p.x, y: p.yJournal }))
                        )}
                      />
                    )}

                    {/* Interactive Year Nodes & X-Axis Labels */}
                    {svgChart.pts.map((pt) => {
                      const isSel = selectedYear === pt.year || hoveredYear === pt.year;
                      return (
                        <g
                          key={pt.year}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredYear(pt.year)}
                          onMouseLeave={() => setHoveredYear(null)}
                          onClick={() =>
                            setSelectedYear(selectedYear === pt.year ? null : pt.year)
                          }
                        >
                          {isSel && (
                            <line
                              x1={pt.x}
                              x2={pt.x}
                              y1={svgChart.padT}
                              y2={svgChart.padT + svgChart.plotH}
                              stroke="#94a3b8"
                              strokeDasharray="2 2"
                            />
                          )}
                          {seriesMode !== 'journal' && (
                            <circle
                              cx={pt.x}
                              cy={pt.yPatent}
                              r={isSel ? 5.5 : 4}
                              fill="#1d4ed8"
                              stroke="#ffffff"
                              strokeWidth="1.5"
                            />
                          )}
                          {seriesMode !== 'patent' && (
                            <circle
                              cx={pt.x}
                              cy={pt.yJournal}
                              r={isSel ? 5.5 : 4}
                              fill="#059669"
                              stroke="#ffffff"
                              strokeWidth="1.5"
                            />
                          )}
                          {chartType === 'area' && (
                            <circle
                              cx={pt.x}
                              cy={pt.yCum}
                              r={3}
                              fill="#475569"
                              stroke="#ffffff"
                              strokeWidth="1"
                            />
                          )}
                          <text
                            x={pt.x}
                            y={svgChart.h - 6}
                            textAnchor="middle"
                            className={`text-[11px] font-mono ${
                              selectedYear === pt.year
                                ? 'fill-blue-700 font-bold'
                                : 'fill-slate-600'
                            }`}
                          >
                            {pt.year}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}

              {/* VIEW 5: Domain Mix Horizontal Stacked Chart */}
              {chartType === 'domain' && (
                <div className="bg-white border border-slate-200 rounded-md p-3.5 space-y-2.5">
                  {domainBreakdown.map((item) => {
                    const pPct = (item.patents / maxDomainCount) * 100;
                    const jPct = (item.journals / maxDomainCount) * 100;
                    const isSelected = selectedDomain === item.domain;
                    return (
                      <button
                        key={item.domain}
                        type="button"
                        onClick={() =>
                          setSelectedDomain(isSelected ? null : item.domain)
                        }
                        className={`w-full text-left p-1.5 rounded transition-colors cursor-pointer ${
                          isSelected ? 'bg-blue-50 ring-1 ring-blue-300' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium text-slate-800 truncate">{item.domain}</span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                            {item.patents}P · {item.journals}J
                          </span>
                        </div>
                        <div className="w-full h-3 bg-slate-100 rounded-xs overflow-hidden flex gap-0.5">
                          {item.patents > 0 && (
                            <div
                              style={{ width: `${pPct}%` }}
                              className="h-full bg-blue-700 transition-all"
                              title={`${item.patents} patents`}
                            />
                          )}
                          {item.journals > 0 && (
                            <div
                              style={{ width: `${jPct}%` }}
                              className="h-full bg-emerald-600 transition-all"
                              title={`${item.journals} journals`}
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Always-Viewable Chronological Timeline Rail (shown beneath Bar/Area/Line/Domain charts) */}
              {chartType !== 'timeline' && timelinePoints.length > 0 && (
                <div className="pt-2 border-t border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                      <GitCommitHorizontal className="w-3.5 h-3.5 text-blue-700" />
                      <span>Chronological Timeline Rail</span>
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatShortDate(timeRange.minMs)} — {formatShortDate(timeRange.maxMs)}
                    </span>
                  </div>

                  <div className="relative h-11 bg-white border border-slate-200 rounded px-3 flex items-center">
                    <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-0.5 bg-slate-200" />
                    <div className="relative w-full h-full">
                      {timelinePoints.map((pt) => {
                        const pct = toPct(pt.primaryMs);
                        const isPatent = pt.doc.sourceType === 'patent';
                        const isSelected = selectedYear === pt.year;
                        return (
                          <button
                            key={pt.doc.id}
                            type="button"
                            onClick={() => onSelectDocument(pt.doc.id)}
                            style={{ left: `${pct}%` }}
                            title={`${pt.primaryDateStr} · ${pt.doc.canonicalId}: ${pt.doc.title}`}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group cursor-pointer"
                          >
                            <span
                              className={`w-2.5 h-2.5 transition-transform group-hover:scale-125 ${
                                isPatent
                                  ? 'rounded-xs bg-blue-700 ring-2 ring-white'
                                  : 'rounded-full bg-emerald-600 ring-2 ring-white'
                              } ${isSelected ? 'ring-amber-300 scale-125' : ''}`}
                            />
                            <span className="mt-1 font-mono tabular-nums text-[9px] text-slate-500 group-hover:text-blue-700 whitespace-nowrap">
                              {pt.year}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {intelligence && (
              <div className="border border-slate-200 rounded-md p-4 bg-white">
                <h4 className="text-sm font-semibold text-slate-900">
                  {intelligence.trendHeadline}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed mt-1.5">
                  {intelligence.trendNarrative}
                </p>
                {intelligence.keyInflections.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                    {intelligence.keyInflections.slice(0, 4).map((inf, idx) => (
                      <div key={idx} className="flex items-baseline gap-2.5 text-xs">
                        <span className="font-mono tabular-nums font-semibold text-blue-700 shrink-0">
                          {inf.year}
                        </span>
                        <span className="text-slate-700">{inf.event}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right 5 cols: Clickable Chronological Milestone Feed */}
          <div className="lg:col-span-5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium text-slate-700">
                {selectedYear
                  ? `Milestones in ${selectedYear}`
                  : selectedDomain
                    ? selectedDomain
                    : 'Chronological Milestones'}
              </span>
              <span className="font-mono tabular-nums">{activeMilestones.length} shown</span>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-md max-h-[380px] overflow-y-auto">
              {activeMilestones.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onMouseEnter={() => setHoveredDocId(doc.id)}
                  onMouseLeave={() => setHoveredDocId(null)}
                  onClick={() => onSelectDocument(doc.id)}
                  className={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer block ${
                    hoveredDocId === doc.id ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-500">
                    <span
                      className={
                        doc.sourceType === 'patent'
                          ? 'text-blue-700 font-semibold'
                          : 'text-emerald-700 font-semibold'
                      }
                    >
                      {doc.sourceType === 'patent' ? 'PATENT' : 'JOURNAL'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {doc.filingDate
                        ? `Filed ${doc.filingDate} → ${doc.publicationDate || 'Pending'}`
                        : doc.publicationDate || 'Undated'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{doc.canonicalId}</span>
                  </div>
                  <p className="text-xs font-medium text-slate-900 mt-1 line-clamp-2">
                    {doc.title}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {doc.organizations[0] || doc.creators[0] || 'Independent'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
