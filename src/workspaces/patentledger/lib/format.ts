import { getOfficeInfoForPatent } from "./patentOffices";
import type { DatePrecision, PatentRecord, PatentStatus } from "../types/patent";

export function formatSubmissionDate(
  isoDate: string,
  precision: DatePrecision = "day"
): string {
  const parts = isoDate.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1] || 1);
  const day = Number(parts[2] || 1);

  if (!Number.isFinite(year)) return isoDate;

  if (precision === "year") {
    return `${year} (est.)`;
  }

  const dateObj = new Date(Date.UTC(year, Math.max(0, month - 1), Math.max(1, day)));
  if (precision === "month") {
    return dateObj.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  }

  return dateObj.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function getStatusColor(status: PatentStatus): {
  text: string;
  fill: string;
  stroke: string;
  dot: string;
} {
  switch (status) {
    case "Granted":
      return {
        text: "text-emerald-700",
        fill: "#15803D",
        stroke: "#15803D",
        dot: "bg-emerald-700",
      };
    case "Application":
      return {
        text: "text-amber-700",
        fill: "#FFFFFF",
        stroke: "#B45309",
        dot: "bg-amber-600",
      };
    case "Expired":
    case "Abandoned":
      return {
        text: "text-slate-500",
        fill: "#94A3B8",
        stroke: "#64748B",
        dot: "bg-slate-400",
      };
  }
}

export function exportPatentsToCsv(
  entityName: string,
  queriedPatentId: string,
  patents: PatentRecord[]
): void {
  const headers = [
    "Patent ID",
    "Jurisdiction",
    "Patent Office",
    "Application Number",
    "Title",
    "Submission Date",
    "Date Precision",
    "Publication Date",
    "Status",
    "Technology Domain",
    "Relevance to Seed",
    "Assignee",
    "Inventors",
    "Summary",
    "Official Record URL",
  ];

  const escapeCell = (val: string | null | undefined) => {
    const str = (val ?? "").replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = patents.map((p) => {
    const office = getOfficeInfoForPatent(p.patentId);
    return [
      p.patentId,
      p.jurisdictionCode || office.code,
      p.patentOfficeName || office.fullName,
      p.applicationNumber ?? "",
      p.title,
      p.submissionDate,
      p.datePrecision,
      p.publicationDate ?? "",
      p.status,
      p.technologyDomain,
      p.relevanceToSeed,
      p.assignee,
      p.inventors.join("; "),
      p.summary,
      p.sourceUrl,
    ]
      .map(escapeCell)
      .join(",");
  });

  const csvContent = [headers.map(escapeCell).join(","), ...rows].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const safeEntity = entityName
    .replace(/[^a-z0-9]+/gi, "-")
    .toLowerCase()
    .slice(0, 32);
  link.href = url;
  link.download = `patent-portfolio-${queriedPatentId}-${safeEntity || "export"}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
