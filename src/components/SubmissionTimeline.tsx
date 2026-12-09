import { useEffect, useMemo, useRef, useState } from "react";
import { formatSubmissionDate, getStatusColor } from "../lib/format";
import type { ActiveEntityFilter } from "../lib/extractEntities";
import type { PatentRecord } from "../types/patent";

type ChartMode = "tracks" | "cumulative";

interface SubmissionTimelineProps {
  patents: PatentRecord[];
  seedPatentId: string;
  selectedPatentId: string | null;
  onSelectPatent: (patentId: string) => void;
  activeDomainFilter: string | null;
  activeEntityFilter: ActiveEntityFilter | null;
  onClearEntityFilter?: () => void;
}

interface PositionedNode {
  patent: PatentRecord;
  x: number;
  y: number;
  timestamp: number;
  isSeed: boolean;
}

function parseDateMs(iso: string): number {
  const ms = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : Date.UTC(2015, 0, 1);
}

export function SubmissionTimeline({
  patents,
  seedPatentId,
  selectedPatentId,
  onSelectPatent,
  activeDomainFilter,
  activeEntityFilter,
  onClearEntityFilter,
}: SubmissionTimelineProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(900);
  const [chartMode, setChartMode] = useState<ChartMode>("tracks");
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const next = Math.max(480, Math.floor(el.clientWidth));
      setContainerWidth(next);
    };
    update();

    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const visiblePatents = useMemo(() => {
    const entitySet = activeEntityFilter
      ? new Set(activeEntityFilter.patentIds)
      : null;
    const list = patents.filter((p) => {
      if (activeDomainFilter && p.technologyDomain !== activeDomainFilter) {
        return false;
      }
      if (entitySet && !entitySet.has(p.patentId)) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => a.submissionDate.localeCompare(b.submissionDate));
  }, [patents, activeDomainFilter, activeEntityFilter]);

  const domains = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of visiblePatents) {
      counts.set(p.technologyDomain, (counts.get(p.technologyDomain) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [visiblePatents]);

  const leftPad = chartMode === "tracks" ? Math.min(210, Math.max(140, containerWidth * 0.22)) : 56;
  const rightPad = 32;
  const topPad = 28;
  const bottomPad = 42;
  const trackHeight = 68;
  const svgHeight =
    chartMode === "tracks"
      ? Math.max(250, topPad + bottomPad + Math.max(1, domains.length) * trackHeight)
      : 320;
  const plotWidth = Math.max(220, containerWidth - leftPad - rightPad);

  const timeBounds = useMemo(() => {
    if (visiblePatents.length === 0) {
      const now = Date.now();
      return { minMs: now - 365 * 86400000, maxMs: now };
    }
    const timestamps = visiblePatents.map((p) => parseDateMs(p.submissionDate));
    const rawMin = Math.min(...timestamps);
    const rawMax = Math.max(...timestamps);
    const span = rawMax - rawMin;
    const padMs = span > 0 ? Math.max(span * 0.07, 60 * 86400000) : 180 * 86400000;
    return {
      minMs: rawMin - padMs,
      maxMs: rawMax + padMs,
    };
  }, [visiblePatents]);

  const xForMs = (ms: number) => {
    const span = Math.max(1, timeBounds.maxMs - timeBounds.minMs);
    return leftPad + ((ms - timeBounds.minMs) / span) * plotWidth;
  };

  const yearTicks = useMemo(() => {
    const startYear = new Date(timeBounds.minMs).getUTCFullYear();
    const endYear = new Date(timeBounds.maxMs).getUTCFullYear();
    const totalYears = Math.max(1, endYear - startYear);
    const step = totalYears > 18 ? 4 : totalYears > 10 ? 2 : 1;
    const ticks: Array<{ year: number; x: number }> = [];

    for (let y = startYear; y <= endYear + 1; y++) {
      if ((y - startYear) % step !== 0 && y !== endYear) continue;
      const ms = Date.UTC(y, 0, 1);
      if (ms >= timeBounds.minMs && ms <= timeBounds.maxMs) {
        ticks.push({ year: y, x: xForMs(ms) });
      }
    }
    return ticks;
  }, [timeBounds, leftPad, plotWidth]);

  const trackNodes = useMemo<PositionedNode[]>(() => {
    if (chartMode !== "tracks") return [];
    const domainIndex = new Map<string, number>();
    domains.forEach((d, idx) => domainIndex.set(d.name, idx));

    const nodesByTrack = new Map<number, Array<{ patent: PatentRecord; x: number; ms: number }>>();
    for (const patent of visiblePatents) {
      const idx = domainIndex.get(patent.technologyDomain) ?? 0;
      const ms = parseDateMs(patent.submissionDate);
      const x = xForMs(ms);
      const arr = nodesByTrack.get(idx) ?? [];
      arr.push({ patent, x, ms });
      nodesByTrack.set(idx, arr);
    }

    const placed: PositionedNode[] = [];
    for (const [trackIdx, items] of nodesByTrack.entries()) {
      const baseY = topPad + trackIdx * trackHeight + trackHeight / 2;
      // Spread close-together dates vertically within the swimlane
      const offsets: number[] = new Array(items.length).fill(0);
      for (let i = 0; i < items.length; i++) {
        let clusterIdx = 0;
        for (let j = 0; j < i; j++) {
          if (Math.abs(items[i].x - items[j].x) < 16) {
            clusterIdx++;
          }
        }
        const pattern = [0, -14, 14, -22, 22, -8, 8];
        offsets[i] = pattern[clusterIdx % pattern.length];
      }

      items.forEach((item, i) => {
        placed.push({
          patent: item.patent,
          x: item.x,
          y: baseY + offsets[i],
          timestamp: item.ms,
          isSeed: item.patent.patentId === seedPatentId,
        });
      });
    }
    return placed;
  }, [chartMode, domains, visiblePatents, seedPatentId, leftPad, plotWidth, timeBounds]);

  const cumulativeData = useMemo(() => {
    if (chartMode !== "cumulative") {
      return { nodes: [] as PositionedNode[], linePath: "", areaPath: "", maxCount: 1 };
    }
    const maxCount = Math.max(1, visiblePatents.length);
    const chartBottom = svgHeight - bottomPad;
    const chartTop = topPad + 10;
    const usableH = chartBottom - chartTop;

    const nodes: PositionedNode[] = visiblePatents.map((patent, idx) => {
      const ms = parseDateMs(patent.submissionDate);
      const x = xForMs(ms);
      const count = idx + 1;
      const y = chartBottom - (count / maxCount) * usableH;
      return {
        patent,
        x,
        y,
        timestamp: ms,
        isSeed: patent.patentId === seedPatentId,
      };
    });

    if (nodes.length === 0) {
      return { nodes, linePath: "", areaPath: "", maxCount };
    }

    // Build step-area path for cumulative submission count
    let linePath = `M ${nodes[0].x} ${chartBottom} L ${nodes[0].x} ${nodes[0].y}`;
    for (let i = 1; i < nodes.length; i++) {
      linePath += ` L ${nodes[i].x} ${nodes[i - 1].y} L ${nodes[i].x} ${nodes[i].y}`;
    }
    const last = nodes[nodes.length - 1];
    const areaPath = `${linePath} L ${last.x} ${chartBottom} Z`;

    return { nodes, linePath, areaPath, maxCount };
  }, [chartMode, visiblePatents, seedPatentId, svgHeight, leftPad, plotWidth, timeBounds]);

  const activeNodes = chartMode === "tracks" ? trackNodes : cumulativeData.nodes;
  const hoveredNode = activeNodes.find((n) => n.patent.patentId === hoveredId) ?? null;

  return (
    <section
      id="timeline"
      className="bg-white border border-slate-200 rounded-lg"
      aria-labelledby="timeline-heading"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-6 py-4 border-b border-slate-200">
        <div>
          <h2 id="timeline-heading" className="text-base font-semibold text-slate-900">
            Patent Submission Timeline
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Chronological filing distribution by submission date{" "}
            <span aria-hidden="true">·</span>{" "}
            <span className="tabular-nums">{visiblePatents.length}</span>{" "}
            {visiblePatents.length === 1 ? "patent" : "patents"} plotted
            {activeEntityFilter ? (
              <>
                {" "}
                <span aria-hidden="true">·</span>{" "}
                <span className="text-slate-700 font-medium">
                  {activeEntityFilter.kind}: {activeEntityFilter.name}
                </span>
                {onClearEntityFilter && (
                  <>
                    {" "}
                    <button
                      type="button"
                      onClick={onClearEntityFilter}
                      className="text-blue-700 hover:underline font-medium cursor-pointer"
                    >
                      (Clear)
                    </button>
                  </>
                )}
              </>
            ) : null}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-md"
            role="tablist"
            aria-label="Timeline visualization mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={chartMode === "tracks"}
              onClick={() => setChartMode("tracks")}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartMode === "tracks"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              By Technology Track
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={chartMode === "cumulative"}
              onClick={() => setChartMode("cumulative")}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                chartMode === "cumulative"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Cumulative Filings
            </button>
          </div>
        </div>
      </div>

      <div ref={containerRef} className="relative px-4 pt-3 pb-2 overflow-x-auto">
        {visiblePatents.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            No patents match the active technology filter.
          </div>
        ) : (
          <svg
            width={containerWidth}
            height={svgHeight}
            viewBox={`0 0 ${containerWidth} ${svgHeight}`}
            className="block select-none"
            role="img"
            aria-label="Interactive scatter and timeline plot of patent submissions over time"
          >
            {/* Vertical year grid lines */}
            {yearTicks.map((tick) => (
              <g key={tick.year}>
                <line
                  x1={tick.x}
                  y1={topPad - 6}
                  x2={tick.x}
                  y2={svgHeight - bottomPad}
                  stroke="#E2E8F0"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <text
                  x={tick.x}
                  y={svgHeight - 16}
                  textAnchor="middle"
                  className="fill-slate-500 font-mono text-[11px] tabular-nums"
                >
                  {tick.year}
                </text>
              </g>
            ))}

            {/* Baseline axis */}
            <line
              x1={leftPad}
              y1={svgHeight - bottomPad}
              x2={containerWidth - rightPad}
              y2={svgHeight - bottomPad}
              stroke="#CBD5E1"
              strokeWidth={1}
            />

            {chartMode === "tracks" ? (
              <>
                {domains.map((domain, idx) => {
                  const rowTop = topPad + idx * trackHeight;
                  const cy = rowTop + trackHeight / 2;
                  return (
                    <g key={domain.name}>
                      {idx % 2 === 1 && (
                        <rect
                          x={0}
                          y={rowTop}
                          width={containerWidth - rightPad}
                          height={trackHeight}
                          fill="#F8FAFC"
                        />
                      )}
                      <line
                        x1={leftPad}
                        y1={cy}
                        x2={containerWidth - rightPad}
                        y2={cy}
                        stroke="#E2E8F0"
                        strokeWidth={1}
                      />
                      <text
                        x={12}
                        y={cy - 4}
                        className="fill-slate-800 text-[12px] font-medium"
                      >
                        {domain.name.length > 24
                          ? `${domain.name.slice(0, 22)}…`
                          : domain.name}
                      </text>
                      <text
                        x={12}
                        y={cy + 13}
                        className="fill-slate-400 font-mono text-[11px] tabular-nums"
                      >
                        {domain.count} {domain.count === 1 ? "filing" : "filings"}
                      </text>
                    </g>
                  );
                })}
              </>
            ) : (
              <>
                {/* Y-axis ticks for cumulative count */}
                {[0.25, 0.5, 0.75, 1].map((frac) => {
                  const countVal = Math.round(cumulativeData.maxCount * frac);
                  const chartBottom = svgHeight - bottomPad;
                  const chartTop = topPad + 10;
                  const y = chartBottom - frac * (chartBottom - chartTop);
                  return (
                    <g key={frac}>
                      <line
                        x1={leftPad}
                        y1={y}
                        x2={containerWidth - rightPad}
                        y2={y}
                        stroke="#F1F5F9"
                        strokeWidth={1}
                      />
                      <text
                        x={leftPad - 10}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 font-mono text-[11px] tabular-nums"
                      >
                        {countVal}
                      </text>
                    </g>
                  );
                })}
                {cumulativeData.areaPath && (
                  <path d={cumulativeData.areaPath} fill="#1D4ED8" fillOpacity={0.07} />
                )}
                {cumulativeData.linePath && (
                  <path
                    d={cumulativeData.linePath}
                    fill="none"
                    stroke="#1D4ED8"
                    strokeWidth={2}
                  />
                )}
              </>
            )}

            {/* Data nodes */}
            {activeNodes.map((node) => {
              const isSelected = selectedPatentId === node.patent.patentId;
              const isHovered = hoveredId === node.patent.patentId;
              const statusStyle = getStatusColor(node.patent.status);
              const radius = node.isSeed ? 7 : isSelected || isHovered ? 6.5 : 5;

              return (
                <g
                  key={node.patent.patentId}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(node.patent.patentId)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onSelectPatent(node.patent.patentId)}
                  role="button"
                  tabIndex={0}
                  aria-label={`${node.patent.patentId}: ${node.patent.title}, filed ${formatSubmissionDate(
                    node.patent.submissionDate,
                    node.patent.datePrecision
                  )}`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectPatent(node.patent.patentId);
                    }
                  }}
                >
                  {/* Larger invisible hit target for easy hovering */}
                  <circle cx={node.x} cy={node.y} r={13} fill="transparent" />

                  {(isSelected || node.isSeed) && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius + 4}
                      fill="none"
                      stroke={node.isSeed ? "#1D4ED8" : "#0F172A"}
                      strokeWidth={node.isSeed ? 1.75 : 1.5}
                      strokeDasharray={node.isSeed ? undefined : "2 2"}
                    />
                  )}

                  {node.patent.status === "Application" ? (
                    <rect
                      x={node.x - radius}
                      y={node.y - radius}
                      width={radius * 2}
                      height={radius * 2}
                      transform={`rotate(45 ${node.x} ${node.y})`}
                      fill={node.isSeed ? "#1D4ED8" : "#FFFFFF"}
                      stroke={node.isSeed ? "#1D4ED8" : statusStyle.stroke}
                      strokeWidth={2}
                    />
                  ) : (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius}
                      fill={node.isSeed ? "#1D4ED8" : statusStyle.fill}
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                    />
                  )}
                </g>
              );
            })}
          </svg>
        )}

        {/* Interactive Hover Tooltip */}
        {hoveredNode && (
          <div
            className="pointer-events-none absolute z-20 w-72 bg-slate-900 text-white rounded-md px-3.5 py-2.5 shadow-lg border border-slate-700"
            style={{
              left: `${Math.min(
                Math.max(16, hoveredNode.x - 130),
                Math.max(16, containerWidth - 300)
              )}px`,
              top: `${Math.max(8, hoveredNode.y - 98)}px`,
            }}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300 tabular-nums">
              <span className="font-semibold text-white">
                {hoveredNode.patent.patentId}
                {hoveredNode.isSeed ? " · Seed" : ""}
              </span>
              <span>
                {formatSubmissionDate(
                  hoveredNode.patent.submissionDate,
                  hoveredNode.patent.datePrecision
                )}
              </span>
            </div>
            <p className="mt-1 text-xs font-medium text-slate-100 line-clamp-2 leading-snug">
              {hoveredNode.patent.title}
            </p>
            <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
              <span>{hoveredNode.patent.status}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{hoveredNode.patent.technologyDomain}</span>
            </div>
          </div>
        )}
      </div>

      {/* Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-3 border-t border-slate-200 bg-slate-50/60 text-xs text-slate-600 rounded-b-lg">
        <div className="flex flex-wrap items-center gap-5">
          <span className="inline-flex items-center gap-2">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-700" aria-hidden="true" />
            <span>Granted</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span
              className="inline-block w-2.5 h-2.5 rotate-45 border-2 border-amber-700 bg-white"
              aria-hidden="true"
            />
            <span>Pending Application</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-slate-400" aria-hidden="true" />
            <span>Expired / Abandoned</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <span
              className="inline-block w-3 h-3 rounded-full bg-blue-700 ring-2 ring-blue-700 ring-offset-2"
              aria-hidden="true"
            />
            <span>Queried Seed Patent</span>
          </span>
        </div>
        <span className="text-slate-500">Click any marker to inspect filing details</span>
      </div>
    </section>
  );
}
