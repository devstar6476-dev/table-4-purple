import { BigQuery } from "@google-cloud/bigquery";
import {
  buildPatentOfficeLinks,
  getOfficeInfoForPatent,
  parsePatentIdParts,
} from "../lib/patentOffices";
import type {
  GroundingSource,
  JurisdictionFilter,
  PatentStatus,
  QueryMode,
  RegistrySourceReport,
  SearchScope,
} from "../types/patent";

export interface VerifiedRegistryRecord {
  patentId: string;
  applicationNumber?: string | null;
  jurisdictionCode: string;
  patentOfficeName: string;
  title?: string;
  abstract?: string;
  submissionDate?: string;
  publicationDate?: string;
  statusHint?: PatentStatus;
  inventors: string[];
  assignees: string[];
  familyId?: string;
  familyPatentIds: string[];
  verifiedByRegistries: string[];
  sourceUrl?: string;
}

export interface RegistryDiscoveryBundle {
  seedRecord: VerifiedRegistryRecord | null;
  records: VerifiedRegistryRecord[];
  recordsById: Map<string, VerifiedRegistryRecord>;
  registrySources: RegistrySourceReport[];
  officialGroundingSources: GroundingSource[];
  promptContextBlock: string;
}

export function normalizePatentId(raw: string): string {
  return raw.toUpperCase().replace(/[\s,.\-_/]+/g, "").trim();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMetaTags(html: string): Array<Record<string, string>> {
  const tags: Array<Record<string, string>> = [];
  const metaRegex = /<meta\s+([^>]*?)\s*\/?>/gi;
  let match: RegExpExecArray | null;
  while ((match = metaRegex.exec(html)) !== null) {
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*"([^"]*)"/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(match[1])) !== null) {
      attrs[attrMatch[1].toLowerCase()] = decodeHtmlEntities(attrMatch[2]);
    }
    if (Object.keys(attrs).length > 0) {
      tags.push(attrs);
    }
  }
  return tags;
}

function formatBqIntDate(val: unknown): string | undefined {
  if (val === null || val === undefined) return undefined;
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 18000000) return undefined;
  const s = String(Math.trunc(num));
  if (s.length !== 8) return undefined;
  const year = s.slice(0, 4);
  const month = s.slice(4, 6) === "00" ? "01" : s.slice(4, 6);
  const day = s.slice(6, 8) === "00" ? "01" : s.slice(6, 8);
  return `${year}-${month}-${day}`;
}

function inferStatusFromKindAndGrant(
  kindCode: string,
  grantDate?: string
): PatentStatus {
  if (grantDate) return "Granted";
  const upper = (kindCode || "").toUpperCase();
  if (
    upper.startsWith("B") ||
    upper.startsWith("C") ||
    upper === "E" ||
    upper === "E1"
  ) {
    return "Granted";
  }
  return "Application";
}

/**
 * 1. Direct Google Patents + DOCDB / Worldwide National Patent Family Scraper
 * Works out-of-the-box with zero API keys for US, GB (UK IPO), EP (EPO), WO (WIPO), JP, DE, CN, CA, AU, etc.
 */
async function fetchGooglePatentsDocdbSeed(
  patentId: string
): Promise<VerifiedRegistryRecord | null> {
  try {
    const url = `https://patents.google.com/patent/${encodeURIComponent(patentId)}/en`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; PatentLedgerResearch/1.0; +https://patents.google.com)",
        Accept: "text/html",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return null;
    }
    const html = await res.text();
    const metas = extractMetaTags(html);

    let title: string | undefined;
    let abstract: string | undefined;
    let submissionDate: string | undefined;
    let publicationDate: string | undefined;
    let applicationNumber: string | undefined;
    let pubDescription: string | undefined;
    const inventors: string[] = [];
    const assignees: string[] = [];

    for (const m of metas) {
      const name = (m.name || "").toLowerCase();
      const itemprop = (m.itemprop || "").toLowerCase();
      const content = m.content || "";
      const scheme = (m.scheme || "").toLowerCase();
      if (!content) continue;

      if (name === "dc.title" && !title) {
        title = content;
      } else if (name === "dc.description" && !abstract) {
        abstract = content;
      } else if (name === "citation_patent_application_number" && !applicationNumber) {
        applicationNumber = content.replace(/:/g, "");
      } else if (itemprop === "publicationdescription" && !pubDescription) {
        pubDescription = content;
      } else if (name === "dc.date") {
        if (scheme === "datesubmitted" && !submissionDate) {
          submissionDate = content;
        } else if (scheme === "issue" && !publicationDate) {
          publicationDate = content;
        } else if (!publicationDate && /^\d{4}-\d{2}-\d{2}$/.test(content)) {
          publicationDate = content;
        }
      } else if (name === "dc.contributor") {
        if (scheme === "inventor") {
          inventors.push(content);
        } else if (scheme === "assignee") {
          assignees.push(content);
        }
      }
    }

    // Extract worldwide family counterpart publication IDs across national patent offices
    const familyPatentIds: string[] = [];
    const familySet = new Set<string>();
    const pubSpanRegex = /itemprop="publicationNumber"[^>]*>([A-Z]{2}[A-Z0-9]+)</gi;
    let famMatch: RegExpExecArray | null;
    while ((famMatch = pubSpanRegex.exec(html)) !== null) {
      const candidate = normalizePatentId(famMatch[1]);
      if (
        candidate &&
        candidate !== patentId &&
        candidate.length >= 6 &&
        !familySet.has(candidate)
      ) {
        familySet.add(candidate);
        familyPatentIds.push(candidate);
      }
      if (familyPatentIds.length >= 16) break;
    }

    // Extract application number from itemprop if meta tag missed it
    if (!applicationNumber) {
      const appMatch = html.match(/itemprop="applicationNumber"[^>]*>([^<]+)</i);
      if (appMatch?.[1]) {
        applicationNumber = decodeHtmlEntities(appMatch[1]);
      }
    }

    if (!title && inventors.length === 0 && assignees.length === 0) {
      return null;
    }

    const { kindCode } = parsePatentIdParts(patentId);
    const officeInfo = getOfficeInfoForPatent(patentId);
    const statusHint: PatentStatus =
      pubDescription?.toLowerCase().includes("grant") ||
      kindCode.startsWith("B") ||
      kindCode.startsWith("C")
        ? "Granted"
        : "Application";

    return {
      patentId,
      applicationNumber: applicationNumber ?? null,
      jurisdictionCode: officeInfo.code,
      patentOfficeName: officeInfo.fullName,
      title,
      abstract,
      submissionDate,
      publicationDate,
      statusHint,
      inventors,
      assignees,
      familyPatentIds,
      verifiedByRegistries: ["DOCDB / Google Patents National Mirror"],
      sourceUrl:
        buildPatentOfficeLinks(patentId, applicationNumber)[0]?.url ?? url,
    };
  } catch {
    return null;
  }
}

let cachedBqClient: BigQuery | null | undefined;

function getBigQueryClient(): BigQuery | null {
  if (process.env.ENABLE_BIGQUERY_PATENTS === "false") {
    return null;
  }
  if (cachedBqClient !== undefined) {
    return cachedBqClient;
  }
  try {
    const projectId =
      process.env.GOOGLE_CLOUD_PROJECT ||
      process.env.GCLOUD_PROJECT ||
      undefined;
    cachedBqClient = new BigQuery(projectId ? { projectId } : {});
    return cachedBqClient;
  } catch {
    cachedBqClient = null;
    return null;
  }
}

/**
 * 2. Google Cloud BigQuery — Global Patent Offices (`patents-public-data.patents.publications`)
 * Official INPADOC/DOCDB public patent records spanning 100+ national & regional offices:
 * UK IPO (GB), USPTO (US), EPO (EP), WIPO (WO), JPO (JP), DPMA (DE), CNIPA (CN), CIPO (CA), IP Australia (AU), etc.
 */
async function queryBigQueryGlobalPatents(params: {
  queryValue: string;
  queryMode: QueryMode;
  scope: SearchScope;
  jurisdictionFilter: JurisdictionFilter;
}): Promise<{ records: VerifiedRegistryRecord[]; error?: string; skipped?: boolean }> {
  const bq = getBigQueryClient();
  if (!bq) {
    return { records: [], skipped: true };
  }

  const MAX_BYTES_BILLED = "65000000000"; // 65 GB cap (~39 GB typical single-pass scan)

  try {
    let sql = "";
    let queryParams: Record<string, unknown> = {};

    if (params.queryMode === "patent") {
      const { countryCode, numberBody, docdbNumber } = parsePatentIdParts(
        params.queryValue
      );
      const docdbPrefix = `${countryCode}-${numberBody}`;
      const filterCountry =
        params.jurisdictionFilter !== "ALL" ? params.jurisdictionFilter : "";

      sql = `
        WITH seed AS (
          SELECT
            publication_number,
            family_id,
            ARRAY(SELECT UPPER(a.name) FROM UNNEST(assignee_harmonized) a WHERE a.name IS NOT NULL LIMIT 3) AS seed_assignees,
            ARRAY(SELECT UPPER(i.name) FROM UNNEST(inventor_harmonized) i WHERE i.name IS NOT NULL LIMIT 4) AS seed_inventors
          FROM \`patents-public-data.patents.publications\`
          WHERE publication_number = @exactDocdb OR STARTS_WITH(publication_number, @docdbPrefix)
          ORDER BY CASE WHEN publication_number = @exactDocdb THEN 0 ELSE 1 END, publication_date DESC
          LIMIT 1
        )
        SELECT
          p.publication_number,
          p.application_number,
          p.country_code,
          p.kind_code,
          p.family_id,
          p.filing_date,
          p.publication_date,
          p.grant_date,
          COALESCE(
            (SELECT t.text FROM UNNEST(p.title_localized) t WHERE t.language = "en" LIMIT 1),
            (SELECT t.text FROM UNNEST(p.title_localized) t LIMIT 1)
          ) AS title,
          ARRAY(SELECT a.name FROM UNNEST(p.assignee_harmonized) a WHERE a.name IS NOT NULL LIMIT 5) AS assignees,
          ARRAY(SELECT i.name FROM UNNEST(p.inventor_harmonized) i WHERE i.name IS NOT NULL LIMIT 8) AS inventors
        FROM \`patents-public-data.patents.publications\` p
        CROSS JOIN seed s
        WHERE (
          p.family_id = s.family_id
          OR (
            @includeAssignee = TRUE
            AND ARRAY_LENGTH(s.seed_assignees) > 0
            AND EXISTS(SELECT 1 FROM UNNEST(p.assignee_harmonized) a WHERE UPPER(a.name) IN UNNEST(s.seed_assignees))
          )
          OR (
            @includeInventor = TRUE
            AND ARRAY_LENGTH(s.seed_inventors) > 0
            AND EXISTS(SELECT 1 FROM UNNEST(p.inventor_harmonized) i WHERE UPPER(i.name) IN UNNEST(s.seed_inventors))
          )
        )
        AND (@filterCountry = "" OR p.country_code = @filterCountry OR p.publication_number = s.publication_number)
        ORDER BY
          CASE WHEN p.publication_number = s.publication_number THEN 0
               WHEN p.family_id = s.family_id THEN 1
               ELSE 2 END,
          p.filing_date DESC
        LIMIT 28
      `;
      queryParams = {
        exactDocdb: docdbNumber,
        docdbPrefix,
        includeAssignee: params.scope === "both" || params.scope === "assignee",
        includeInventor: params.scope === "both" || params.scope === "inventor",
        filterCountry,
      };
    } else {
      const normalizedSearch = params.queryValue
        .toUpperCase()
        .replace(/[,.\s]+/g, " ")
        .trim();
      // Build safe prefix & substring match tokens (e.g. "DYSON TECHNOLOGY" or "STEVEN P JOBS")
      const likePattern = `%${normalizedSearch.replace(/[%_\\]/g, "")}%`;
      const filterCountry =
        params.jurisdictionFilter !== "ALL" ? params.jurisdictionFilter : "";

      if (params.queryMode === "organisation") {
        sql = `
          SELECT
            p.publication_number,
            p.application_number,
            p.country_code,
            p.kind_code,
            p.family_id,
            p.filing_date,
            p.publication_date,
            p.grant_date,
            COALESCE(
              (SELECT t.text FROM UNNEST(p.title_localized) t WHERE t.language = "en" LIMIT 1),
              (SELECT t.text FROM UNNEST(p.title_localized) t LIMIT 1)
            ) AS title,
            ARRAY(SELECT a.name FROM UNNEST(p.assignee_harmonized) a WHERE a.name IS NOT NULL LIMIT 5) AS assignees,
            ARRAY(SELECT i.name FROM UNNEST(p.inventor_harmonized) i WHERE i.name IS NOT NULL LIMIT 8) AS inventors
          FROM \`patents-public-data.patents.publications\` p
          WHERE EXISTS(
            SELECT 1 FROM UNNEST(p.assignee_harmonized) a
            WHERE UPPER(a.name) LIKE @likePattern
          )
          AND (@filterCountry = "" OR p.country_code = @filterCountry)
          AND p.filing_date > 0
          ORDER BY p.grant_date DESC, p.filing_date DESC
          LIMIT 28
        `;
      } else {
        // Inventor mode: Note INPADOC inventor_harmonized is often "LAST FIRST" or "FIRST LAST"
        const tokens = normalizedSearch
          .split(" ")
          .map((t) => t.replace(/[^A-Z0-9-]/g, ""))
          .filter((t) => t.length >= 2)
          .slice(0, 3);

        sql = `
          SELECT
            p.publication_number,
            p.application_number,
            p.country_code,
            p.kind_code,
            p.family_id,
            p.filing_date,
            p.publication_date,
            p.grant_date,
            COALESCE(
              (SELECT t.text FROM UNNEST(p.title_localized) t WHERE t.language = "en" LIMIT 1),
              (SELECT t.text FROM UNNEST(p.title_localized) t LIMIT 1)
            ) AS title,
            ARRAY(SELECT a.name FROM UNNEST(p.assignee_harmonized) a WHERE a.name IS NOT NULL LIMIT 5) AS assignees,
            ARRAY(SELECT i.name FROM UNNEST(p.inventor_harmonized) i WHERE i.name IS NOT NULL LIMIT 8) AS inventors
          FROM \`patents-public-data.patents.publications\` p
          WHERE EXISTS(
            SELECT 1 FROM UNNEST(p.inventor_harmonized) i
            WHERE UPPER(i.name) LIKE @likePattern
               OR (
                 ARRAY_LENGTH(@tokens) >= 2
                 AND (SELECT LOGICAL_AND(STRPOS(UPPER(i.name), tok) > 0) FROM UNNEST(@tokens) tok)
               )
          )
          AND (@filterCountry = "" OR p.country_code = @filterCountry)
          AND p.filing_date > 0
          ORDER BY p.grant_date DESC, p.filing_date DESC
          LIMIT 28
        `;
        queryParams.tokens = tokens;
      }

      queryParams.likePattern = likePattern;
      queryParams.filterCountry = filterCountry;
    }

    const [rows] = await Promise.race([
      bq.query({
        query: sql,
        params: queryParams,
        useLegacySql: false,
        maximumBytesBilled: MAX_BYTES_BILLED,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("BigQuery global query timed out")), 12000)
      ),
    ]);

    if (!Array.isArray(rows) || rows.length === 0) {
      return { records: [] };
    }

    // Group family IDs discovered in the result set
    const familyGroup = new Map<string, string[]>();
    for (const row of rows) {
      const famId = row.family_id ? String(row.family_id) : "";
      const pubId = normalizePatentId(String(row.publication_number || ""));
      if (famId && pubId) {
        const list = familyGroup.get(famId) ?? [];
        if (!list.includes(pubId)) list.push(pubId);
        familyGroup.set(famId, list);
      }
    }

    const records: VerifiedRegistryRecord[] = [];
    const seenFamiliesInOrgMode = new Set<string>();

    for (const row of rows) {
      const rawPub = String(row.publication_number || "");
      const patentId = normalizePatentId(rawPub);
      if (!patentId) continue;

      const famId = row.family_id ? String(row.family_id) : "";
      // In org/inventor search, avoid returning 10 national duplicates of the exact same patent family unless filtered
      if (
        params.queryMode !== "patent" &&
        params.jurisdictionFilter === "ALL" &&
        famId &&
        seenFamiliesInOrgMode.has(famId) &&
        records.length >= 8
      ) {
        continue;
      }
      if (famId) seenFamiliesInOrgMode.add(famId);

      const officeInfo = getOfficeInfoForPatent(patentId);
      const filingIso = formatBqIntDate(row.filing_date);
      const grantIso = formatBqIntDate(row.grant_date);
      const pubIso = grantIso || formatBqIntDate(row.publication_date);
      const appNum = row.application_number
        ? String(row.application_number).replace(/-/g, "")
        : null;
      const kindCode = String(row.kind_code || "");

      const siblings = famId
        ? (familyGroup.get(famId) ?? []).filter((id) => id !== patentId)
        : [];

      records.push({
        patentId,
        applicationNumber: appNum,
        jurisdictionCode: officeInfo.code,
        patentOfficeName: officeInfo.fullName,
        title: row.title ? String(row.title).trim() : undefined,
        submissionDate: filingIso,
        publicationDate: pubIso,
        statusHint: inferStatusFromKindAndGrant(kindCode, grantIso),
        inventors: Array.isArray(row.inventors)
          ? row.inventors.map((x: unknown) => String(x).trim()).filter(Boolean)
          : [],
        assignees: Array.isArray(row.assignees)
          ? row.assignees.map((x: unknown) => String(x).trim()).filter(Boolean)
          : [],
        familyId: famId || undefined,
        familyPatentIds: siblings,
        verifiedByRegistries: [
          `BigQuery Global Patent Registry (${officeInfo.shortName})`,
        ],
        sourceUrl: buildPatentOfficeLinks(patentId, appNum)[0]?.url,
      });
    }

    return { records };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "BigQuery query error";
    return { records: [], error: msg };
  }
}

/**
 * 3. EPO Open Patent Services (OPS v3.2) Official REST API Connector
 * Covers EPO + 100+ national patent registers (UK IPO, USPTO, WIPO, JPO, DPMA, CNIPA, etc.).
 * Active automatically when EPO_OPS_KEY and EPO_OPS_SECRET are configured.
 */
let epoAccessTokenCache: { token: string; expiresAt: number } | null = null;

async function getEpoOpsToken(
  consumerKey: string,
  consumerSecret: string
): Promise<string> {
  if (epoAccessTokenCache && Date.now() < epoAccessTokenCache.expiresAt - 30000) {
    return epoAccessTokenCache.token;
  }
  const credentials = Buffer.from(`${consumerKey}:${consumerSecret}`).toString(
    "base64"
  );
  const res = await fetch("https://ops.epo.org/3.2/auth/accesstoken", {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`EPO OPS auth returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: string | number;
  };
  if (!data.access_token) {
    throw new Error("EPO OPS auth did not return an access_token");
  }
  const ttlSec = Number(data.expires_in) || 1100;
  epoAccessTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + ttlSec * 1000,
  };
  return data.access_token;
}

function parseEpoExchangeDocs(payload: unknown): VerifiedRegistryRecord[] {
  const out: VerifiedRegistryRecord[] = [];
  const jsonStr = JSON.stringify(payload ?? {});
  if (!jsonStr || jsonStr === "{}") return out;

  // Traverse exchange-document nodes safely regardless of single vs array nesting in OPS JSON
  const docs: Array<Record<string, unknown>> = [];
  const collectDocs = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(collectDocs);
      return;
    }
    const obj = node as Record<string, unknown>;
    if ("bibliographic-data" in obj) {
      docs.push(obj);
      return;
    }
    for (const val of Object.values(obj)) {
      collectDocs(val);
    }
  };
  collectDocs(payload);

  for (const doc of docs) {
    const country = String(doc["@country"] || "");
    const docNum = String(doc["@doc-number"] || "");
    const kind = String(doc["@kind"] || "");
    const patentId = normalizePatentId(`${country}${docNum}${kind}`);
    if (!patentId || patentId.length < 4) continue;

    const bib = (doc["bibliographic-data"] ?? {}) as Record<string, unknown>;

    // Extract English or first title
    let title: string | undefined;
    const rawTitles = bib["invention-title"];
    const titleList = Array.isArray(rawTitles)
      ? rawTitles
      : rawTitles
        ? [rawTitles]
        : [];
    for (const t of titleList) {
      if (t && typeof t === "object") {
        const tObj = t as Record<string, unknown>;
        const text = String(tObj["$"] || "").trim();
        const lang = String(tObj["@lang"] || "").toLowerCase();
        if (text && (lang === "en" || !title)) {
          title = text;
          if (lang === "en") break;
        }
      }
    }

    // Extract filing date from application-reference
    let submissionDate: string | undefined;
    let applicationNumber: string | undefined;
    const appRef = bib["application-reference"] as Record<string, unknown> | undefined;
    const appDocIds = appRef?.["document-id"];
    const appDocList = Array.isArray(appDocIds)
      ? appDocIds
      : appDocIds
        ? [appDocIds]
        : [];
    for (const d of appDocList) {
      if (d && typeof d === "object") {
        const dObj = d as Record<string, unknown>;
        const dateVal = (dObj.date as Record<string, unknown> | undefined)?.["$"];
        const formatted = formatBqIntDate(dateVal);
        if (formatted && !submissionDate) submissionDate = formatted;
        const epodocApp = (dObj["doc-number"] as Record<string, unknown> | undefined)?.["$"];
        if (epodocApp && !applicationNumber) {
          applicationNumber = String(epodocApp);
        }
      }
    }

    // Extract publication date
    let publicationDate: string | undefined;
    const pubRef = bib["publication-reference"] as Record<string, unknown> | undefined;
    const pubDocIds = pubRef?.["document-id"];
    const pubDocList = Array.isArray(pubDocIds)
      ? pubDocIds
      : pubDocIds
        ? [pubDocIds]
        : [];
    for (const d of pubDocList) {
      if (d && typeof d === "object") {
        const dateVal = (
          (d as Record<string, unknown>).date as Record<string, unknown> | undefined
        )?.["$"];
        const formatted = formatBqIntDate(dateVal);
        if (formatted && !publicationDate) publicationDate = formatted;
      }
    }

    // Extract applicants & inventors
    const assignees: string[] = [];
    const inventors: string[] = [];
    const parties = (bib.parties ?? {}) as Record<string, unknown>;
    const rawApps = (parties.applicants as Record<string, unknown> | undefined)?.applicant;
    const appList = Array.isArray(rawApps) ? rawApps : rawApps ? [rawApps] : [];
    for (const a of appList) {
      const name = (
        ((a as Record<string, unknown>)?.["applicant-name"] as Record<string, unknown>)
          ?.name as Record<string, unknown>
      )?.["$"];
      if (name) {
        const cleaned = String(name).trim();
        if (cleaned && !assignees.includes(cleaned)) assignees.push(cleaned);
      }
    }

    const rawInvs = (parties.inventors as Record<string, unknown> | undefined)?.inventor;
    const invList = Array.isArray(rawInvs) ? rawInvs : rawInvs ? [rawInvs] : [];
    for (const inv of invList) {
      const name = (
        ((inv as Record<string, unknown>)?.["inventor-name"] as Record<string, unknown>)
          ?.name as Record<string, unknown>
      )?.["$"];
      if (name) {
        const cleaned = String(name).trim();
        if (cleaned && !inventors.includes(cleaned)) inventors.push(cleaned);
      }
    }

    const officeInfo = getOfficeInfoForPatent(patentId);
    out.push({
      patentId,
      applicationNumber: applicationNumber ?? null,
      jurisdictionCode: officeInfo.code,
      patentOfficeName: officeInfo.fullName,
      title,
      submissionDate,
      publicationDate,
      statusHint: inferStatusFromKindAndGrant(kind),
      inventors,
      assignees,
      familyPatentIds: [],
      verifiedByRegistries: ["EPO Open Patent Services (OPS API)"],
      sourceUrl: buildPatentOfficeLinks(patentId, applicationNumber)[0]?.url,
    });
  }

  return out;
}

async function queryEpoOpsApi(params: {
  queryValue: string;
  queryMode: QueryMode;
  jurisdictionFilter: JurisdictionFilter;
}): Promise<{
  records: VerifiedRegistryRecord[];
  unconfigured?: boolean;
  error?: string;
}> {
  const key = (process.env.EPO_OPS_KEY || "").trim();
  const secret = (process.env.EPO_OPS_SECRET || "").trim();
  if (!key || !secret) {
    return { records: [], unconfigured: true };
  }

  try {
    const token = await getEpoOpsToken(key, secret);
    let endpoint = "";
    if (params.queryMode === "patent") {
      const { countryCode, numberBody } = parsePatentIdParts(params.queryValue);
      endpoint = `https://ops.epo.org/3.2/rest-services/published-data/publication/epodoc/${encodeURIComponent(`${countryCode}${numberBody}`)}/biblio`;
    } else {
      const field = params.queryMode === "organisation" ? "pa" : "in";
      const safeVal = params.queryValue.replace(/"/g, "");
      const countryClause =
        params.jurisdictionFilter !== "ALL"
          ? ` and pn=${params.jurisdictionFilter}`
          : "";
      const cql = `${field}="${safeVal}"${countryClause}`;
      endpoint = `https://ops.epo.org/3.2/rest-services/published-data/search/biblio?q=${encodeURIComponent(cql)}&Range=1-20`;
    }

    const res = await fetch(endpoint, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6500),
    });

    if (res.status === 404) {
      return { records: [] };
    }
    if (!res.ok) {
      return { records: [], error: `EPO OPS returned HTTP ${res.status}` };
    }

    const data = await res.json();
    return { records: parseEpoExchangeDocs(data) };
  } catch (err) {
    return {
      records: [],
      error: err instanceof Error ? err.message : "EPO OPS request failed",
    };
  }
}

/**
 * 4. USPTO Open Data Portal (ODP) Official REST API Connector
 * Active automatically when USPTO_API_KEY is configured (`https://api.uspto.gov`).
 */
async function queryUsptoOdpApi(params: {
  queryValue: string;
  queryMode: QueryMode;
  jurisdictionFilter: JurisdictionFilter;
}): Promise<{
  records: VerifiedRegistryRecord[];
  unconfigured?: boolean;
  skipped?: boolean;
  error?: string;
}> {
  const apiKey = (process.env.USPTO_API_KEY || "").trim();
  if (!apiKey) {
    return { records: [], unconfigured: true };
  }
  if (
    params.jurisdictionFilter !== "ALL" &&
    params.jurisdictionFilter !== "US"
  ) {
    return { records: [], skipped: true };
  }

  try {
    let qParam = "";
    if (params.queryMode === "patent") {
      const { countryCode, numberBody } = parsePatentIdParts(params.queryValue);
      if (countryCode !== "US") {
        return { records: [], skipped: true };
      }
      qParam = numberBody;
    } else {
      qParam = params.queryValue;
    }

    const url = `https://api.uspto.gov/api/v1/patent/applications/search?q=${encodeURIComponent(qParam)}&limit=20`;
    const res = await fetch(url, {
      headers: {
        "X-API-Key": apiKey,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6500),
    });

    if (res.status === 404) {
      return { records: [] };
    }
    if (!res.ok) {
      return { records: [], error: `USPTO ODP returned HTTP ${res.status}` };
    }

    const payload = (await res.json()) as {
      patentFileWrapperDataBag?: Array<Record<string, unknown>>;
    };
    const bag = Array.isArray(payload?.patentFileWrapperDataBag)
      ? payload.patentFileWrapperDataBag
      : [];

    const records: VerifiedRegistryRecord[] = [];
    for (const item of bag) {
      const meta = (item.applicationMetaData ?? {}) as Record<string, unknown>;
      const patentNum = meta.patentNumber ? String(meta.patentNumber).trim() : "";
      const pubNum = meta.earliestPublicationNumber
        ? String(meta.earliestPublicationNumber).trim()
        : "";
      const appNum = item.applicationNumberText
        ? String(item.applicationNumberText).trim()
        : "";

      const rawId = patentNum ? `US${patentNum}B2` : pubNum || (appNum ? `US${appNum}` : "");
      const patentId = normalizePatentId(rawId);
      if (!patentId) continue;

      const title = meta.inventionTitle ? String(meta.inventionTitle).trim() : undefined;
      const filingDate = meta.filingDate ? String(meta.filingDate).slice(0, 10) : undefined;
      const grantDate = meta.grantDate ? String(meta.grantDate).slice(0, 10) : undefined;
      const applicantName = meta.firstApplicantName
        ? String(meta.firstApplicantName).trim()
        : "";
      const inventorBag = Array.isArray(meta.inventorBag) ? meta.inventorBag : [];
      const inventors = inventorBag
        .map((inv) => {
          const iObj = (inv ?? {}) as Record<string, unknown>;
          return String(
            iObj.inventorNameText ||
              `${iObj.firstName || ""} ${iObj.lastName || ""}`
          ).trim();
        })
        .filter(Boolean);

      records.push({
        patentId,
        applicationNumber: appNum || null,
        jurisdictionCode: "US",
        patentOfficeName: "United States Patent and Trademark Office (USPTO)",
        title,
        submissionDate: filingDate,
        publicationDate: grantDate,
        statusHint: patentNum || grantDate ? "Granted" : "Application",
        inventors,
        assignees: applicantName ? [applicantName] : [],
        familyPatentIds: [],
        verifiedByRegistries: ["USPTO Open Data Portal API"],
        sourceUrl: buildPatentOfficeLinks(patentId, appNum)[0]?.url,
      });
    }

    return { records };
  } catch (err) {
    return {
      records: [],
      error: err instanceof Error ? err.message : "USPTO ODP request failed",
    };
  }
}

function mergeRegistryRecord(
  existing: VerifiedRegistryRecord,
  incoming: VerifiedRegistryRecord
): VerifiedRegistryRecord {
  const mergedRegistries = Array.from(
    new Set([...existing.verifiedByRegistries, ...incoming.verifiedByRegistries])
  );
  const mergedFamily = Array.from(
    new Set([...existing.familyPatentIds, ...incoming.familyPatentIds])
  );
  const mergedInventors =
    existing.inventors.length >= incoming.inventors.length
      ? existing.inventors
      : incoming.inventors;
  const mergedAssignees =
    existing.assignees.length >= incoming.assignees.length
      ? existing.assignees
      : incoming.assignees;

  return {
    patentId: existing.patentId,
    applicationNumber: existing.applicationNumber || incoming.applicationNumber || null,
    jurisdictionCode: existing.jurisdictionCode || incoming.jurisdictionCode,
    patentOfficeName: existing.patentOfficeName || incoming.patentOfficeName,
    title: existing.title || incoming.title,
    abstract: existing.abstract || incoming.abstract,
    submissionDate: existing.submissionDate || incoming.submissionDate,
    publicationDate: existing.publicationDate || incoming.publicationDate,
    statusHint:
      existing.statusHint === "Granted" || incoming.statusHint === "Granted"
        ? "Granted"
        : existing.statusHint || incoming.statusHint,
    inventors: mergedInventors,
    assignees: mergedAssignees,
    familyId: existing.familyId || incoming.familyId,
    familyPatentIds: mergedFamily,
    verifiedByRegistries: mergedRegistries,
    sourceUrl: existing.sourceUrl || incoming.sourceUrl,
  };
}

/**
 * Orchestrates all configured national & international patent office sources in parallel.
 */
export async function gatherMultiRegistryRecords(params: {
  queryValue: string;
  queryMode: QueryMode;
  scope: SearchScope;
  jurisdictionFilter: JurisdictionFilter;
}): Promise<RegistryDiscoveryBundle> {
  const isPatentQuery = params.queryMode === "patent";

  const [docdbSeedRes, bqGlobalRes, epoOpsRes, usptoOdpRes] = await Promise.all([
    isPatentQuery
      ? fetchGooglePatentsDocdbSeed(params.queryValue)
      : Promise.resolve(null),
    queryBigQueryGlobalPatents(params),
    queryEpoOpsApi(params),
    queryUsptoOdpApi(params),
  ]);

  const registrySources: RegistrySourceReport[] = [];

  // 1. DOCDB / Google Patents National Mirror
  if (isPatentQuery) {
    registrySources.push({
      id: "docdb-mirror",
      name: "DOCDB / Google Patents National Mirror",
      coverage: "Direct Patent & Worldwide Family Lookup (GB, US, EP, WO, JP, DE, CN, CA, AU)",
      status: "queried",
      recordsFound: docdbSeedRes ? 1 + docdbSeedRes.familyPatentIds.length : 0,
      note: docdbSeedRes
        ? `Resolved ${docdbSeedRes.patentOfficeName} record${
            docdbSeedRes.familyPatentIds.length > 0
              ? ` + ${docdbSeedRes.familyPatentIds.length} national family counterparts`
              : ""
          }`
        : "No direct HTML mirror match; deferring to BigQuery & national search",
    });
  }

  // 2. BigQuery Global Patent Registry (`patents-public-data`)
  if (bqGlobalRes.skipped) {
    registrySources.push({
      id: "bigquery-global",
      name: "Google Cloud BigQuery (patents-public-data)",
      coverage: "100+ National Patent Offices (UK IPO, USPTO, EPO, WIPO, JPO, DPMA, CNIPA, CIPO, IP Australia)",
      status: "skipped",
      recordsFound: 0,
      note: "Disabled via ENABLE_BIGQUERY_PATENTS=false",
    });
  } else if (bqGlobalRes.error) {
    registrySources.push({
      id: "bigquery-global",
      name: "Google Cloud BigQuery (patents-public-data)",
      coverage: "100+ National Patent Offices (UK IPO, USPTO, EPO, WIPO, JPO, DPMA, CNIPA, CIPO, IP Australia)",
      status: "error",
      recordsFound: 0,
      note: bqGlobalRes.error,
    });
  } else {
    const officesHit = Array.from(
      new Set(bqGlobalRes.records.map((r) => r.jurisdictionCode))
    );
    registrySources.push({
      id: "bigquery-global",
      name: "Google Cloud BigQuery (patents-public-data)",
      coverage: "100+ National Patent Offices (UK IPO, USPTO, EPO, WIPO, JPO, DPMA, CNIPA, CIPO, IP Australia)",
      status: "queried",
      recordsFound: bqGlobalRes.records.length,
      note:
        bqGlobalRes.records.length > 0
          ? `Verified filings across jurisdictions: ${officesHit.join(", ")}`
          : "Queried INPADOC/DOCDB public patent table",
    });
  }

  // 3. EPO Open Patent Services (OPS API)
  if (epoOpsRes.unconfigured) {
    registrySources.push({
      id: "epo-ops",
      name: "EPO Open Patent Services (OPS REST API)",
      coverage: "European Patent Register, UK IPO (GB), WIPO & Espacenet National Offices",
      status: "unconfigured",
      recordsFound: 0,
      note: "Optional: set EPO_OPS_KEY & EPO_OPS_SECRET for direct OPS API queries (covered via BigQuery & Espacenet search)",
    });
  } else if (epoOpsRes.error) {
    registrySources.push({
      id: "epo-ops",
      name: "EPO Open Patent Services (OPS REST API)",
      coverage: "European Patent Register, UK IPO (GB), WIPO & Espacenet National Offices",
      status: "error",
      recordsFound: 0,
      note: epoOpsRes.error,
    });
  } else {
    registrySources.push({
      id: "epo-ops",
      name: "EPO Open Patent Services (OPS REST API)",
      coverage: "European Patent Register, UK IPO (GB), WIPO & Espacenet National Offices",
      status: "queried",
      recordsFound: epoOpsRes.records.length,
    });
  }

  // 4. USPTO Open Data Portal API
  if (usptoOdpRes.unconfigured) {
    registrySources.push({
      id: "uspto-odp",
      name: "USPTO Open Data Portal (ODP REST API)",
      coverage: "United States Patent & Trademark Office Applications & Grants",
      status: "unconfigured",
      recordsFound: 0,
      note: "Optional: set USPTO_API_KEY for direct ODP API queries (covered via BigQuery & USPTO public search)",
    });
  } else if (usptoOdpRes.skipped) {
    registrySources.push({
      id: "uspto-odp",
      name: "USPTO Open Data Portal (ODP REST API)",
      coverage: "United States Patent & Trademark Office Applications & Grants",
      status: "skipped",
      recordsFound: 0,
      note: "Skipped for non-US jurisdiction filter",
    });
  } else if (usptoOdpRes.error) {
    registrySources.push({
      id: "uspto-odp",
      name: "USPTO Open Data Portal (ODP REST API)",
      coverage: "United States Patent & Trademark Office Applications & Grants",
      status: "error",
      recordsFound: 0,
      note: usptoOdpRes.error,
    });
  } else {
    registrySources.push({
      id: "uspto-odp",
      name: "USPTO Open Data Portal (ODP REST API)",
      coverage: "United States Patent & Trademark Office Applications & Grants",
      status: "queried",
      recordsFound: usptoOdpRes.records.length,
    });
  }

  // Merge all discovered records by normalized patentId
  const recordsById = new Map<string, VerifiedRegistryRecord>();
  const addRecord = (rec: VerifiedRegistryRecord | null) => {
    if (!rec || !rec.patentId) return;
    const prev = recordsById.get(rec.patentId);
    recordsById.set(rec.patentId, prev ? mergeRegistryRecord(prev, rec) : rec);
  };

  if (docdbSeedRes) addRecord(docdbSeedRes);
  for (const r of epoOpsRes.records) addRecord(r);
  for (const r of usptoOdpRes.records) addRecord(r);
  for (const r of bqGlobalRes.records) addRecord(r);

  const records = Array.from(recordsById.values());
  const seedRecord = isPatentQuery
    ? recordsById.get(params.queryValue) ?? docdbSeedRes ?? records[0] ?? null
    : records[0] ?? null;

  // Build official patent office portal citations for groundingSources
  const officialGroundingSources: GroundingSource[] = [];
  const seenUris = new Set<string>();
  const pushSource = (title: string, uri: string) => {
    if (!uri || seenUris.has(uri)) return;
    seenUris.add(uri);
    officialGroundingSources.push({ title, uri });
  };

  if (seedRecord) {
    const links = buildPatentOfficeLinks(
      seedRecord.patentId,
      seedRecord.applicationNumber
    );
    for (const link of links) {
      pushSource(`${link.label} — ${seedRecord.patentId}`, link.url);
    }
  }
  if (bqGlobalRes.records.length > 0) {
    pushSource(
      "Google Cloud BigQuery — Official Public Patent Datasets (INPADOC / DOCDB)",
      "https://console.cloud.google.com/marketplace/product/google_patents_public_datasets/google-patents-public-data"
    );
  }

  // Format concise, high-signal registry context block for Gemini
  const lines: string[] = [];
  if (seedRecord && isPatentQuery) {
    lines.push(
      `VERIFIED SEED RECORD FROM OFFICIAL PATENT REGISTRIES (${seedRecord.verifiedByRegistries.join(", ")}):`,
      `- Patent / Publication ID: ${seedRecord.patentId}`,
      `- Patent Office: ${seedRecord.patentOfficeName} (${seedRecord.jurisdictionCode})`,
      `- Application Number: ${seedRecord.applicationNumber ?? "Unlisted"}`,
      `- Title: ${seedRecord.title ?? "Unknown"}`,
      `- Submission / Filing Date: ${seedRecord.submissionDate ?? "Unknown"}`,
      `- Publication / Grant Date: ${seedRecord.publicationDate ?? "Unknown"}`,
      `- Legal Status Hint: ${seedRecord.statusHint ?? "Unknown"}`,
      `- Assignees: ${seedRecord.assignees.join("; ") || "Unknown"}`,
      `- Inventors: ${seedRecord.inventors.join("; ") || "Unknown"}`
    );
    if (seedRecord.abstract) {
      lines.push(`- Abstract: ${seedRecord.abstract}`);
    }
    if (seedRecord.familyPatentIds.length > 0) {
      lines.push(
        `- Worldwide National Patent Office Family Counterparts: ${seedRecord.familyPatentIds.join(", ")}`
      );
    }
    lines.push("");
  }

  const additionalRecords = records
    .filter((r) => !isPatentQuery || r.patentId !== params.queryValue)
    .slice(0, 24);

  if (additionalRecords.length > 0) {
    lines.push(
      `DIRECTLY VERIFIED PATENT OFFICE RECORDS (${additionalRecords.length} filings retrieved from public registries):`
    );
    for (const rec of additionalRecords) {
      lines.push(
        `- ${rec.patentId} [${rec.jurisdictionCode} · ${rec.statusHint ?? "Filing"}] | Filed: ${
          rec.submissionDate ?? "Unknown"
        } | Pub/Grant: ${rec.publicationDate ?? "N/A"} | Title: "${
          rec.title ?? "Untitled"
        }" | Assignee: ${rec.assignees.join("; ") || "Unlisted"} | Inventors: ${
          rec.inventors.slice(0, 4).join(", ") || "Unlisted"
        }`
      );
    }
  } else if (!seedRecord) {
    lines.push(
      "No pre-fetched database rows matched directly; rely on grounded Google Search across official national patent office portals (UK IPO, USPTO, EPO Espacenet, WIPO PATENTSCOPE, JPO, DPMA, CNIPA, CIPO, IP Australia)."
    );
  }

  return {
    seedRecord,
    records,
    recordsById,
    registrySources,
    officialGroundingSources,
    promptContextBlock: lines.join("\n"),
  };
}
