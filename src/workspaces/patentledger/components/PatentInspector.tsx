import { Compass, ExternalLink, ShieldCheck, X } from "lucide-react";
import { dispatchWorkspaceHandoff } from "../../../lib/workspaceBridge";
import { formatSubmissionDate, getStatusColor } from "../lib/format";
import {
  buildPatentOfficeLinks,
  getOfficeInfoForPatent,
} from "../lib/patentOffices";
import type { PatentRecord } from "../types/patent";

interface PatentInspectorProps {
  patent: PatentRecord | null;
  seedPatentId: string;
  onSelectFamilyPatent?: (patentId: string) => void;
  knownPatentIds?: Set<string>;
  onClose?: () => void;
}

export function PatentInspector({
  patent,
  seedPatentId,
  onSelectFamilyPatent,
  knownPatentIds,
  onClose,
}: PatentInspectorProps) {
  if (!patent) {
    return (
      <aside className="bg-white border border-slate-200 rounded-lg p-6">
        <p className="text-sm font-medium text-slate-900">Patent Filing Inspector</p>
        <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">
          Select any marker on the submission timeline or a row in the patent registry below to
          inspect claims, inventors, national patent office status, and filing lineage.
        </p>
      </aside>
    );
  }

  const statusStyle = getStatusColor(patent.status);
  const isSeed = patent.patentId === seedPatentId;
  const officeInfo = getOfficeInfoForPatent(patent.patentId);
  const officeLinks =
    patent.officeLinks && patent.officeLinks.length > 0
      ? patent.officeLinks
      : buildPatentOfficeLinks(patent.patentId, patent.applicationNumber);

  return (
    <aside
      className="bg-white border border-slate-200 rounded-lg p-6"
      aria-label="Selected patent filing details"
    >
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {patent.patentId}
            </span>
            <span className="px-1.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-700 rounded">
              {officeInfo.shortName}
            </span>
            <span aria-hidden="true">·</span>
            <span className={`font-medium ${statusStyle.text}`}>{patent.status}</span>
            <span aria-hidden="true">·</span>
            <span>{isSeed ? "Queried Seed Patent" : patent.relevanceToSeed}</span>
          </div>
          <h3 className="mt-2 text-base font-semibold text-slate-900 leading-snug text-balance">
            {patent.title}
          </h3>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded transition-colors cursor-pointer"
            aria-label="Close inspector"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
        <div className="sm:col-span-2">
          <dt className="text-xs text-slate-500">National / Regional Patent Office</dt>
          <dd className="mt-0.5 text-slate-900 font-medium">
            {patent.patentOfficeName || officeInfo.fullName}
            {patent.applicationNumber ? (
              <span className="ml-2 font-mono text-xs font-normal text-slate-500">
                (App: {patent.applicationNumber})
              </span>
            ) : null}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Submission Date</dt>
          <dd className="mt-0.5 font-mono text-slate-900 tabular-nums">
            {formatSubmissionDate(patent.submissionDate, patent.datePrecision)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Publication / Grant Date</dt>
          <dd className="mt-0.5 font-mono text-slate-900 tabular-nums">
            {patent.publicationDate
              ? formatSubmissionDate(patent.publicationDate, "day")
              : "Pending / Unlisted"}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Technology Domain</dt>
          <dd className="mt-0.5 text-slate-900 font-medium">{patent.technologyDomain}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Assignee / Organization</dt>
          <dd className="mt-0.5 text-slate-900">{patent.assignee}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-xs text-slate-500">Inventors</dt>
          <dd className="mt-0.5 text-slate-800">
            {patent.inventors.length > 0 ? patent.inventors.join(", ") : "Not listed"}
          </dd>
        </div>
      </dl>

      <div className="mt-4 pt-4 border-t border-slate-200">
        <p className="text-xs text-slate-500">Technical Scope & Claims Summary</p>
        <p className="mt-1.5 text-sm text-slate-700 leading-relaxed">{patent.summary}</p>
      </div>

      {patent.familyPatentIds && patent.familyPatentIds.length > 0 && (
        <div className="mt-4 pt-4 border-t border-slate-100">
          <p className="text-xs text-slate-500">
            Worldwide Family Counterparts Across Patent Offices
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {patent.familyPatentIds.slice(0, 10).map((famId) => {
              const inPortfolio = knownPatentIds?.has(famId);
              return inPortfolio && onSelectFamilyPatent ? (
                <button
                  key={famId}
                  type="button"
                  onClick={() => onSelectFamilyPatent(famId)}
                  className="px-2 py-0.5 font-mono text-[11px] bg-blue-50 text-blue-700 border border-blue-200 rounded hover:bg-blue-100 cursor-pointer"
                >
                  {famId}
                </button>
              ) : (
                <a
                  key={famId}
                  href={buildPatentOfficeLinks(famId)[0]?.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2 py-0.5 font-mono text-[11px] bg-slate-100 text-slate-700 rounded hover:bg-slate-200"
                >
                  {famId}
                </a>
              );
            })}
          </div>
        </div>
      )}

      {patent.verifiedByRegistries && patent.verifiedByRegistries.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-start gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Verified via: {patent.verifiedByRegistries.join(" · ")}</span>
        </div>
      )}

      <div className="mt-4 pt-4 border-t border-slate-200 space-y-2 no-print">
        <p className="text-xs font-medium text-slate-600">
          Deep Inspection in Connected Workspaces
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              dispatchWorkspaceHandoff({
                sourceWorkspace: "patentledger",
                targetWorkspace: "safety",
                patentId: patent.patentId,
                organisationName: patent.assignee,
                title: patent.title,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-900 text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
            title={`Open ${patent.patentId} in Safety Pattern Explorer (Original Drawings + 3D CAD Cutaway)`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-blue-300" aria-hidden="true" />
            <span>3D CAD &amp; Drawings</span>
          </button>
          <button
            type="button"
            onClick={() =>
              dispatchWorkspaceHandoff({
                sourceWorkspace: "patentledger",
                targetWorkspace: "agriq",
                patentId: patent.patentId,
                organisationName: patent.assignee,
                title: patent.title,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-purple-50 text-purple-900 border border-purple-200 hover:bg-purple-100 transition-colors cursor-pointer whitespace-nowrap"
            title={`Audit ${patent.patentId} in AgriScope R&D (NASA TRL 1–9 + PDF Spec + 3D Blueprint)`}
          >
            <Compass className="w-3.5 h-3.5 text-purple-700" aria-hidden="true" />
            <span>NASA TRL &amp; PDF Spec</span>
          </button>
        </div>
      </div>

      <div className="mt-4 pt-4 border-t border-slate-200 space-y-2">
        <p className="text-xs font-medium text-slate-600">
          Official Patent Office &amp; Public Registry Records
        </p>
        <div className="flex flex-wrap gap-2">
          {officeLinks.map((link) => (
            <a
              key={`${link.officeCode}-${link.shortLabel}`}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              title={link.label}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                link.isOfficialOffice
                  ? "bg-blue-50/70 text-blue-800 border-blue-200 hover:bg-blue-100"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              <span>{link.shortLabel}</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          ))}
        </div>
      </div>
    </aside>
  );
}
