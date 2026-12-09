import type { PatentPortfolioAnalysis, PatentRecord } from "../types/patent";

export type EntityKind = "Organisation" | "Inventor";

export interface ExtractedEntity {
  id: string;
  name: string;
  kind: EntityKind;
  patentCount: number;
  grantedCount: number;
  firstSubmissionDate: string;
  lastSubmissionDate: string;
  domains: string[];
  patentIds: string[];
  representativePatentId: string;
}

export interface ActiveEntityFilter {
  id: string;
  name: string;
  kind: EntityKind;
  patentIds: string[];
}

function cleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function splitAssignees(raw: string): string[] {
  const trimmed = cleanName(raw);
  if (
    !trimmed ||
    trimmed.toLowerCase() === "unspecified assignee" ||
    trimmed.toLowerCase() === "unknown"
  ) {
    return [];
  }
  return trimmed
    .split(/\s*;\s*/)
    .map(cleanName)
    .filter((s) => s.length > 1);
}

interface MutableBucket {
  id: string;
  kind: EntityKind;
  displayVariants: Map<string, number>;
  patentIds: Set<string>;
  grantedCount: number;
  firstSubmissionDate: string;
  lastSubmissionDate: string;
  domains: Set<string>;
  representativePatentId: string;
}

function upsertBucket(
  map: Map<string, MutableBucket>,
  kind: EntityKind,
  rawName: string,
  patent: PatentRecord
) {
  const cleaned = cleanName(rawName);
  if (!cleaned) return;

  const key = `${kind}:${cleaned.toLowerCase()}`;
  let bucket = map.get(key);
  if (!bucket) {
    bucket = {
      id: key,
      kind,
      displayVariants: new Map(),
      patentIds: new Set(),
      grantedCount: 0,
      firstSubmissionDate: patent.submissionDate,
      lastSubmissionDate: patent.submissionDate,
      domains: new Set(),
      representativePatentId: patent.patentId,
    };
    map.set(key, bucket);
  }

  bucket.displayVariants.set(
    cleaned,
    (bucket.displayVariants.get(cleaned) ?? 0) + 1
  );

  if (!bucket.patentIds.has(patent.patentId)) {
    bucket.patentIds.add(patent.patentId);
    if (patent.status === "Granted") {
      bucket.grantedCount += 1;
    }
    if (patent.submissionDate < bucket.firstSubmissionDate) {
      bucket.firstSubmissionDate = patent.submissionDate;
    }
    if (patent.submissionDate > bucket.lastSubmissionDate) {
      bucket.lastSubmissionDate = patent.submissionDate;
    }
    if (patent.technologyDomain) {
      bucket.domains.add(patent.technologyDomain);
    }
  }
}

function pickCanonicalName(variants: Map<string, number>): string {
  let best = "";
  let bestCount = -1;
  for (const [name, count] of variants.entries()) {
    if (count > bestCount) {
      best = name;
      bestCount = count;
    }
  }
  return best;
}

export function extractEntitiesFromPatents(
  patents: PatentRecord[],
  seedPatentId?: string
): ExtractedEntity[] {
  const buckets = new Map<string, MutableBucket>();

  for (const patent of patents) {
    const assignees = splitAssignees(patent.assignee);
    for (const org of assignees) {
      upsertBucket(buckets, "Organisation", org, patent);
    }
    for (const inv of patent.inventors) {
      upsertBucket(buckets, "Inventor", inv, patent);
    }
  }

  const results: ExtractedEntity[] = [];
  for (const bucket of buckets.values()) {
    const patentIds = Array.from(bucket.patentIds);
    const repId =
      seedPatentId && bucket.patentIds.has(seedPatentId)
        ? seedPatentId
        : bucket.representativePatentId;

    results.push({
      id: bucket.id,
      name: pickCanonicalName(bucket.displayVariants),
      kind: bucket.kind,
      patentCount: patentIds.length,
      grantedCount: bucket.grantedCount,
      firstSubmissionDate: bucket.firstSubmissionDate,
      lastSubmissionDate: bucket.lastSubmissionDate,
      domains: Array.from(bucket.domains),
      patentIds,
      representativePatentId: repId,
    });
  }

  return results.sort((a, b) => {
    if (b.patentCount !== a.patentCount) {
      return b.patentCount - a.patentCount;
    }
    return a.name.localeCompare(b.name);
  });
}

export function extractEntitiesAcrossPortfolios(
  portfolios: PatentPortfolioAnalysis[]
): ExtractedEntity[] {
  const seenPatents = new Map<string, PatentRecord>();
  for (const portfolio of portfolios) {
    for (const patent of portfolio.patents) {
      if (!seenPatents.has(patent.patentId)) {
        seenPatents.set(patent.patentId, patent);
      }
    }
  }
  return extractEntitiesFromPatents(Array.from(seenPatents.values()));
}

export function exportEntitiesToCsv(
  entities: ExtractedEntity[],
  label: string
): void {
  const headers = [
    "Name",
    "Type",
    "Patent Count",
    "Granted Count",
    "First Submission",
    "Latest Submission",
    "Technology Domains",
    "Patent IDs",
  ];

  const escapeCell = (val: string | number) =>
    `"${String(val).replace(/"/g, '""')}"`;

  const rows = entities.map((e) =>
    [
      e.name,
      e.kind,
      e.patentCount,
      e.grantedCount,
      e.firstSubmissionDate,
      e.lastSubmissionDate,
      e.domains.join("; "),
      e.patentIds.join("; "),
    ]
      .map(escapeCell)
      .join(",")
  );

  const csv = [headers.map(escapeCell).join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const safe = label.replace(/[^a-z0-9]+/gi, "-").toLowerCase().slice(0, 32);
  link.href = url;
  link.download = `extracted-organisations-inventors-${safe || "list"}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
