import { ArrowDown, ArrowUp, Compass, ExternalLink, Search, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { dispatchWorkspaceHandoff } from "../../../lib/workspaceBridge";
import { formatSubmissionDate, getStatusColor } from "../lib/format";
import type { ActiveEntityFilter } from "../lib/extractEntities";
import {
  buildPatentOfficeLinks,
  getOfficeInfoForPatent,
} from "../lib/patentOffices";
import type { PatentRecord, PatentStatus } from "../types/patent";

interface PatentRegistryTableProps {
  patents: PatentRecord[];
  seedPatentId: string;
  selectedPatentId: string | null;
  onSelectPatent: (patentId: string) => void;
  activeDomainFilter: string | null;
  onClearDomainFilter: () => void;
  activeEntityFilter: ActiveEntityFilter | null;
  onClearEntityFilter: () => void;
}

type SortKey = "submissionDate" | "patentId" | "status" | "technologyDomain";

export function PatentRegistryTable({
  patents,
  seedPatentId,
  selectedPatentId,
  onSelectPatent,
  activeDomainFilter,
  onClearDomainFilter,
  activeEntityFilter,
  onClearEntityFilter,
}: PatentRegistryTableProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | PatentStatus>("ALL");
  const [officeFilter, setOfficeFilter] = useState<string>("ALL");
  const [sortKey, setSortKey] = useState<SortKey>("submissionDate");
  const [sortAsc, setSortAsc] = useState(true);

  const availableOffices = useMemo(() => {
    const counts = new Map<string, { code: string; shortName: string; count: number }>();
    for (const p of patents) {
      const info = getOfficeInfoForPatent(p.patentId);
      const prev = counts.get(info.code);
      if (prev) {
        prev.count += 1;
      } else {
        counts.set(info.code, {
          code: info.code,
          shortName: info.shortName,
          count: 1,
        });
      }
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count);
  }, [patents]);

  const filteredPatents = useMemo(() => {
    const q = query.trim().toLowerCase();
    const entitySet = activeEntityFilter
      ? new Set(activeEntityFilter.patentIds)
      : null;
    return patents
      .filter((p) => {
        if (activeDomainFilter && p.technologyDomain !== activeDomainFilter) {
          return false;
        }
        if (entitySet && !entitySet.has(p.patentId)) {
          return false;
        }
        if (statusFilter !== "ALL" && p.status !== statusFilter) {
          return false;
        }
        if (officeFilter !== "ALL") {
          const code = p.jurisdictionCode || getOfficeInfoForPatent(p.patentId).code;
          if (code !== officeFilter) return false;
        }
        if (!q) return true;
        const officeInfo = getOfficeInfoForPatent(p.patentId);
        return (
          p.patentId.toLowerCase().includes(q) ||
          p.title.toLowerCase().includes(q) ||
          p.technologyDomain.toLowerCase().includes(q) ||
          officeInfo.shortName.toLowerCase().includes(q) ||
          officeInfo.fullName.toLowerCase().includes(q) ||
          (p.applicationNumber ?? "").toLowerCase().includes(q) ||
          p.inventors.some((inv) => inv.toLowerCase().includes(q)) ||
          p.summary.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const cmp = a[sortKey].localeCompare(b[sortKey]);
        return sortAsc ? cmp : -cmp;
      });
  }, [
    patents,
    activeDomainFilter,
    activeEntityFilter,
    statusFilter,
    officeFilter,
    query,
    sortKey,
    sortAsc,
  ]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortAsc ? (
      <ArrowUp className="w-3 h-3 inline ml-1" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 inline ml-1" aria-hidden="true" />
    );
  };

  return (
    <section
      id="registry"
      className="bg-white border border-slate-200 rounded-lg"
      aria-labelledby="registry-heading"
    >
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 id="registry-heading" className="text-base font-semibold text-slate-900">
            Discovered Patent Office Registry
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Showing {filteredPatents.length} of {patents.length} verified filings
            {officeFilter !== "ALL" ? ` · Office: ${officeFilter}` : ""}
            {activeDomainFilter ? ` · Domain: ${activeDomainFilter}` : ""}
            {activeEntityFilter
              ? ` · ${activeEntityFilter.kind}: ${activeEntityFilter.name}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeEntityFilter && (
            <button
              type="button"
              onClick={onClearEntityFilter}
              className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset Entity Filter
            </button>
          )}
          {activeDomainFilter && (
            <button
              type="button"
              onClick={onClearDomainFilter}
              className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset Domain Filter
            </button>
          )}

          {availableOffices.length > 1 && (
            <select
              value={officeFilter}
              onChange={(e) => setOfficeFilter(e.target.value)}
              aria-label="Filter by national patent office"
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 cursor-pointer"
            >
              <option value="ALL">All Offices ({patents.length})</option>
              {availableOffices.map((off) => (
                <option key={off.code} value={off.code}>
                  {off.shortName} ({off.count})
                </option>
              ))}
            </select>
          )}

          {/* Status segmented control */}
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-md"
            role="group"
            aria-label="Filter by legal status"
          >
            {(["ALL", "Granted", "Application", "Expired"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === st
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {st === "ALL" ? "All" : st}
              </button>
            ))}
          </div>

          {/* Search filter */}
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter ID, office, inventor..."
              aria-label="Filter patents by keyword"
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700 w-56"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
              <th className="py-3 px-4 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleSort("patentId")}
                  className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  Patent ID & Office {renderSortIcon("patentId")}
                </button>
              </th>
              <th className="py-3 px-4">Title & Technical Focus</th>
              <th className="py-3 px-4 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleSort("submissionDate")}
                  className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  Submission Date {renderSortIcon("submissionDate")}
                </button>
              </th>
              <th className="py-3 px-4 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleSort("technologyDomain")}
                  className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  Domain {renderSortIcon("technologyDomain")}
                </button>
              </th>
              <th className="py-3 px-4 whitespace-nowrap">
                <button
                  type="button"
                  onClick={() => handleSort("status")}
                  className="hover:text-slate-900 cursor-pointer whitespace-nowrap"
                >
                  Status {renderSortIcon("status")}
                </button>
              </th>
              <th className="py-3 px-4 text-right whitespace-nowrap">Official Records</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {filteredPatents.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-sm text-slate-500">
                  No patents match your current search or filter criteria.
                </td>
              </tr>
            ) : (
              filteredPatents.map((patent) => {
                const isSelected = selectedPatentId === patent.patentId;
                const isSeed = patent.patentId === seedPatentId;
                const statusStyle = getStatusColor(patent.status);
                const officeInfo = getOfficeInfoForPatent(patent.patentId);
                const officeLinks =
                  patent.officeLinks && patent.officeLinks.length > 0
                    ? patent.officeLinks
                    : buildPatentOfficeLinks(patent.patentId, patent.applicationNumber);
                const primaryOfficeLink = officeLinks[0];
                const espacenetLink = officeLinks.find(
                  (l) => l.shortLabel === "Espacenet" && l !== primaryOfficeLink
                );

                return (
                  <tr
                    key={patent.patentId}
                    onClick={() => onSelectPatent(patent.patentId)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? "bg-blue-50/70" : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                          {patent.patentId}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span className="inline-block px-1.5 py-0.5 text-[10px] font-medium bg-slate-100 text-slate-600 rounded">
                          {officeInfo.shortName}
                        </span>
                        {isSeed && (
                          <span className="text-[11px] font-medium text-blue-700">
                            Seed
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top max-w-md">
                      <div className="font-medium text-slate-900 leading-snug">
                        {patent.title}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                        {patent.summary}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top whitespace-nowrap font-mono text-xs text-slate-700 tabular-nums">
                      {formatSubmissionDate(patent.submissionDate, patent.datePrecision)}
                    </td>
                    <td className="py-3 px-4 align-top text-xs text-slate-700 whitespace-nowrap">
                      {patent.technologyDomain}
                    </td>
                    <td className="py-3 px-4 align-top whitespace-nowrap text-xs font-medium">
                      <span className={statusStyle.text}>{patent.status}</span>
                    </td>
                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex flex-col items-end gap-1">
                        {primaryOfficeLink && (
                          <a
                            href={primaryOfficeLink.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                            title={primaryOfficeLink.label}
                          >
                            <span>{primaryOfficeLink.shortLabel}</span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                        {espacenetLink && (
                          <a
                            href={espacenetLink.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-blue-700 hover:underline"
                            title={espacenetLink.label}
                          >
                            <span>Espacenet</span>
                            <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                          </a>
                        )}
                        <div className="mt-0.5 inline-flex items-center gap-1.5 pt-1 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              dispatchWorkspaceHandoff({
                                sourceWorkspace: "patentledger",
                                targetWorkspace: "safety",
                                patentId: patent.patentId,
                                organisationName: patent.assignee,
                                title: patent.title,
                              });
                            }}
                            title={`Inspect ${patent.patentId} in Safety 3D CAD Studio`}
                            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
                          >
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            <span>3D CAD</span>
                          </button>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              dispatchWorkspaceHandoff({
                                sourceWorkspace: "patentledger",
                                targetWorkspace: "agriq",
                                patentId: patent.patentId,
                                organisationName: patent.assignee,
                                title: patent.title,
                              });
                            }}
                            title={`Audit ${patent.patentId} NASA TRL & PDF in AgriScope`}
                            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-600 hover:text-purple-700 cursor-pointer"
                          >
                            <Compass className="w-3 h-3" aria-hidden="true" />
                            <span>TRL</span>
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
