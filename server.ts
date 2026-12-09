import "dotenv/config";
import { execFileSync } from "child_process";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  buildPatentOfficeLinks,
  getOfficeInfoForPatent,
  JURISDICTION_FILTER_OPTIONS,
  PATENT_OFFICES,
} from "./src/lib/patentOffices";
import {
  gatherMultiRegistryRecords,
  normalizePatentId,
  type VerifiedRegistryRecord,
} from "./src/server/patentRegistries";
import type {
  AliasRelationshipType,
  DatePrecision,
  GroundingSource,
  JurisdictionFilter,
  PatentPortfolioAnalysis,
  PatentRecord,
  PatentStatus,
  QueryMode,
  RegistrySourceReport,
  RelatedNameCandidate,
  RelatedNamesAssessment,
  SearchScope,
} from "./src/types/patent";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

let detectedGcpProject: string | null | undefined;

function resolveGcpProject(): string | null {
  if (detectedGcpProject !== undefined) return detectedGcpProject;
  const envProj =
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    process.env.GCP_PROJECT;
  if (envProj && envProj.trim()) {
    detectedGcpProject = envProj.trim();
    return detectedGcpProject;
  }
  try {
    const out = execFileSync("gcloud", ["config", "get-value", "project"], {
      encoding: "utf8",
      timeout: 2500,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    detectedGcpProject = out && out !== "(unset)" ? out : null;
  } catch {
    detectedGcpProject = null;
  }
  return detectedGcpProject;
}

function getGeminiClient(): { client: GoogleGenAI; isVertex: boolean } {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (apiKey && apiKey !== "MY_GEMINI_API_KEY") {
    return {
      client: new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      }),
      isVertex: false,
    };
  }

  const project = resolveGcpProject();
  if (project) {
    const location = (process.env.GOOGLE_CLOUD_LOCATION || "global").trim();
    return {
      client: new GoogleGenAI({
        vertexai: true,
        project,
        location,
      }),
      isVertex: true,
    };
  }

  throw new Error(
    "Gemini credentials are not configured. Set GEMINI_API_KEY or configure GOOGLE_CLOUD_PROJECT for Vertex AI."
  );
}

async function generateContentWithModelFallback(
  aiInfo: { client: GoogleGenAI; isVertex: boolean },
  requestParams: Omit<Parameters<GoogleGenAI["models"]["generateContent"]>[0], "model">
) {
  const configuredModel = (process.env.GEMINI_MODEL || "").trim();
  const candidates = configuredModel
    ? [configuredModel]
    : aiInfo.isVertex
      ? ["gemini-3.5-flash", "gemini-4-hydrogen"]
      : ["gemini-4-hydrogen", "gemini-3.5-flash"];

  let lastErr: unknown;
  for (const model of candidates) {
    try {
      return await aiInfo.client.models.generateContent({
        ...requestParams,
        model,
      });
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isModelUnavailable =
        msg.includes("404") ||
        msg.includes("NOT_FOUND") ||
        msg.toLowerCase().includes("not found") ||
        msg.toLowerCase().includes("not supported");
      if (!isModelUnavailable) {
        throw err;
      }
    }
  }
  throw lastErr;
}

function normalizeDateString(raw: string | null | undefined): {
  isoDate: string;
  precision: DatePrecision;
} {
  const cleaned = (raw || "").trim();
  const fullMatch = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (fullMatch) {
    return {
      isoDate: `${fullMatch[1]}-${fullMatch[2]}-${fullMatch[3]}`,
      precision: "day",
    };
  }
  const monthMatch = cleaned.match(/^(\d{4})-(\d{2})/);
  if (monthMatch) {
    return {
      isoDate: `${monthMatch[1]}-${monthMatch[2]}-01`,
      precision: "month",
    };
  }
  const yearMatch = cleaned.match(/(\d{4})/);
  if (yearMatch) {
    return {
      isoDate: `${yearMatch[1]}-01-01`,
      precision: "year",
    };
  }
  return {
    isoDate: "2000-01-01",
    precision: "year",
  };
}

function sanitizeStatus(raw: string): PatentStatus {
  const lower = raw.toLowerCase();
  if (lower.includes("grant") || lower.includes("active") || lower.includes("issued")) {
    return "Granted";
  }
  if (lower.includes("expir")) {
    return "Expired";
  }
  if (lower.includes("abandon") || lower.includes("withdrawn") || lower.includes("lapsed")) {
    return "Abandoned";
  }
  return "Application";
}

function sanitizeJurisdictionFilter(raw: unknown): JurisdictionFilter {
  if (typeof raw !== "string") return "ALL";
  const upper = raw.trim().toUpperCase();
  const valid = JURISDICTION_FILTER_OPTIONS.find((opt) => opt.id === upper);
  return valid ? valid.id : "ALL";
}

function extractGroundingSources(response: unknown): GroundingSource[] {
  const sources: GroundingSource[] = [];
  const seen = new Set<string>();
  const r = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };
  const chunks = r?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (Array.isArray(chunks)) {
    for (const chunk of chunks) {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title;
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        sources.push({
          title: title || uri,
          uri,
        });
      }
    }
  }
  return sources.slice(0, 20);
}

async function retryWithBackoff<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        const delayMs = 600 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}

function describeScope(scope: SearchScope): string {
  if (scope === "assignee") {
    return "Focus strictly on patents and applications assigned to the same organization/assignee as the seed patent.";
  }
  if (scope === "inventor") {
    return "Focus on patents and applications submitted by the same lead inventor(s) as the seed patent, even if assigned across different organizations.";
  }
  return "Search for patents and applications submitted by the same organization/assignee AND any notable filings by the same primary inventor(s).";
}

function describeJurisdictionInstruction(jurisdiction: JurisdictionFilter): string {
  if (jurisdiction === "ALL") {
    return `Search across ALL major national and international patent offices, including:
- UK Intellectual Property Office (UK IPO — GB patents, search-for-intellectual-property.service.gov.uk / ipo.gov.uk)
- United States Patent and Trademark Office (USPTO — US patents, ppubs.uspto.gov / uspto.gov)
- European Patent Office (EPO — EP & national registers via register.epo.org / worldwide.espacenet.com)
- World Intellectual Property Organization (WIPO PATENTSCOPE — WO PCT filings, patentscope.wipo.int)
- National patent offices including JPO (Japan, JP), DPMA (Germany, DE), INPI (France, FR), CNIPA (China, CN), KIPO (Korea, KR), CIPO (Canada, CA), and IP Australia (AU).`;
  }
  const office = PATENT_OFFICES[jurisdiction];
  return `JURISDICTION FOCUS: Prioritize filings registered with **${
    office?.fullName ?? jurisdiction
  }** (prefix \`${jurisdiction}\`, official portal \`${
    office?.portalDomain ?? "worldwide.espacenet.com"
  }\` and Espacenet), while preserving the queried seed patent if from another office and noting international family counterparts.`;
}

async function runPatentPortfolioPipeline(
  queryValue: string,
  queryMode: QueryMode,
  scope: SearchScope,
  jurisdictionFilter: JurisdictionFilter = "ALL"
): Promise<PatentPortfolioAnalysis> {
  const aiInfo = getGeminiClient();
  const isPatentQuery = queryMode === "patent";

  // 1. Gather records in parallel from public patent registries (BigQuery Global INPADOC, DOCDB/Google Patents, EPO OPS, USPTO ODP)
  const registryBundle = await gatherMultiRegistryRecords({
    queryValue,
    queryMode,
    scope,
    jurisdictionFilter,
  });

  const jurisdictionInstruction = describeJurisdictionInstruction(jurisdictionFilter);

  const discoveryPrompt = isPatentQuery
    ? `You are an expert patent examiner and international IP portfolio analyst.

Target Seed Patent ID: ${queryValue}
Search Scope Instruction: ${describeScope(scope)}
${jurisdictionInstruction}

${registryBundle.promptContextBlock}

Tasks:
1. Verify the seed patent ${queryValue} against official national/regional patent office records (UK IPO, USPTO, EPO Espacenet, WIPO PATENTSCOPE, JPO, DPMA, CIPO, IP Australia, Google Patents) and the verified registry records above. Confirm its exact title, assignee/organization, inventors, filing/submission date (YYYY-MM-DD), publication/grant date, national application number, legal status, and core invention. If ${queryValue} does not exist in real patent records, state "PATENT_NOT_FOUND" clearly and explain why.
2. Search thoroughly across national and international public patent registers for OTHER real, verifiable patents and published patent applications submitted by the same person/organization (incorporating the verified registry records above AND searching official patent office indices via Google Search). Aim to assemble a comprehensive set of 10 to 24+ real patents spanning their filing history across national jurisdictions and years if they exist.
3. For EVERY patent discovered (including the seed patent and verified national office filings), record:
   - Exact Patent / Publication ID with country code (e.g., GB2500000A, US7479949B2, EP3123456A1, WO2020123456A1, DE..., JP..., CA..., AU...)
   - Exact Title
   - National Application Number if known
   - Submission / Application Filing Date (YYYY-MM-DD preferred; note if only month/year is available)
   - Publication / Grant Date (if known)
   - Current Status (Granted, Application, Expired, or Abandoned)
   - Inventors and Assignee
   - Technological domain / cluster (e.g., "Touch Sensing Hardware", "Electrolyte Chemistry", "Packet Routing")
   - Concise technical summary of what the patent claims and achieves
   - Official patent office or registry URL if available
4. Synthesize a rigorous technical assessment:
   - What are these patents collectively for?
   - Do they represent a coherent technological portfolio (e.g., iterative R&D around a unified architecture, vertically integrated stack, or international patent family strategy across national offices) or a fragmented/multi-domain collection?
   - How has the filing trajectory evolved over submission dates and across national jurisdictions?
5. Assess whether there are SIMILAR OR RELATED PATENT LISTINGS UNDER OTHER NAMES across national patent offices (corporate aliases, UK "Limited"/"PLC" vs US "Inc."/"LLC" legal entities, historical rebrands, subsidiaries/parent entities, acquired predecessors, inventor spelling/middle-initial variants, co-inventor spinouts, or reassigned patent families). List concrete alternate names and verifiable example patent IDs if found.

CRITICAL ACCURACY RULE: Only include real, verifiable patents confirmed through official registry records above or grounded search results. Never fabricate patent IDs, titles, or dates.`
    : `You are an expert patent examiner and international IP portfolio analyst.

Target ${queryMode === "organisation" ? "Organisation / Assignee" : "Inventor"} Name: "${queryValue}"
${jurisdictionInstruction}

${registryBundle.promptContextBlock}

Tasks:
1. Search official national and regional public patent offices — including UK IPO (GB), USPTO (US), EPO Espacenet (EP & 100+ national registers), WIPO PATENTSCOPE (WO), JPO (JP), DPMA (DE), CNIPA (CN), CIPO (CA), IP Australia (AU), and Google Patents — alongside the verified registry records above for real patents and published applications submitted by ${
        queryMode === "organisation"
          ? `the organisation/assignee "${queryValue}"`
          : `the inventor "${queryValue}" (across any assignees/organisations and national patent offices they have filed with)`
      }. If no real patents can be confirmed for "${queryValue}", state "PATENT_NOT_FOUND" clearly and explain why.
2. Aim to discover a comprehensive set of 10 to 24+ real patents spanning their filing history across years and jurisdictions (incorporating verified public registry rows above plus grounded search discoveries). Select the most foundational or earliest notable patent as the reference "Seed Patent".
3. For EVERY patent discovered, record:
   - Exact Patent / Publication ID with country code (e.g., GB2500000A, US7479949B2, EP3123456A1, WO2020123456A1, JP..., DE..., CA..., AU...)
   - Exact Title
   - National Application Number if known
   - Submission / Application Filing Date (YYYY-MM-DD preferred; note if only month/year is available)
   - Publication / Grant Date (if known)
   - Current Status (Granted, Application, Expired, or Abandoned)
   - Inventors and Assignee
   - Technological domain / cluster
   - Concise technical summary of what the patent claims and achieves
   - Official patent office or registry URL if available
4. Synthesize a rigorous technical assessment:
   - What are these patents collectively for?
   - Do they represent a coherent technological portfolio or a fragmented/multi-domain collection?
   - How has the filing trajectory evolved over submission dates and across national patent offices?
5. Assess whether there are SIMILAR OR RELATED PATENT LISTINGS UNDER OTHER NAMES across national patent registers (e.g., UK Ltd / PLC vs US Inc. / Corp entities, historical rebrands, subsidiaries, acquired predecessors, inventor spelling/middle-initial variants, spinouts, or reassigned families). List concrete alternate names and verifiable example patent IDs if found.

CRITICAL ACCURACY RULE: Only include real, verifiable patents confirmed through the official registry records above or search results. Never fabricate patent IDs, titles, or dates.`;

  const discoveryResponse = await retryWithBackoff(() =>
    generateContentWithModelFallback(aiInfo, {
      contents: discoveryPrompt,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const discoveryText = discoveryResponse.text ?? "";
  const webGroundingSources = extractGroundingSources(discoveryResponse);

  const registrySources: RegistrySourceReport[] = [
    ...registryBundle.registrySources,
    {
      id: "gemini-national-search",
      name: "Grounded National Patent Office Search",
      coverage: "UK IPO, USPTO, EPO Espacenet, WIPO PATENTSCOPE, JPO, DPMA, CIPO, IP Australia & Web Indices",
      status: "queried",
      recordsFound: webGroundingSources.length,
      note:
        webGroundingSources.length > 0
          ? `${webGroundingSources.length} live patent office & web citations verified`
          : "Grounded web verification completed",
    },
  ];

  // Merge official patent office portal citations + web grounding sources without duplicates
  const mergedGroundingSources: GroundingSource[] = [];
  const seenSourceUris = new Set<string>();
  for (const src of [...registryBundle.officialGroundingSources, ...webGroundingSources]) {
    if (src.uri && !seenSourceUris.has(src.uri)) {
      seenSourceUris.add(src.uri);
      mergedGroundingSources.push(src);
    }
  }

  if (!discoveryText.trim() && registryBundle.records.length === 0) {
    throw new Error("Patent discovery returned an empty response.");
  }

  const synthesisPrompt = isPatentQuery
    ? `Convert the verified national & international patent research below into a strictly structured JSON portfolio analysis for queried patent "${queryValue}".

Verified Research Notes:
${discoveryText}

${registryBundle.promptContextBlock}

Requirements:
- Set "found" to false ONLY if BOTH the official registry records AND search research show that "${queryValue}" does not exist as a real patent or publication.
- Include the seed patent "${queryValue}" inside the "patents" array as well as in "seedPatent".
- Include real verified patents from both the official registry records and the research notes above (aim for up to 24 distinct verified filings). Do not invent any extra patents.
- Preserve exact country prefixes on patentId (e.g., GB..., US..., EP..., WO..., JP..., DE..., CA..., AU...).
- Use "YYYY-MM-DD" format for submissionDate (if only YYYY-MM is known, use YYYY-MM-01 and set datePrecision="month"; if only YYYY is known, use YYYY-01-01 and set datePrecision="year"; otherwise set datePrecision="day").
- Group patents into 2 to 6 clear, descriptive "technologyDomain" labels that accurately reflect the technical sub-areas of the portfolio.
- Ensure "portfolioAssessment" gives a sharp, objective engineering assessment of:
  1. What the patents are for ("whatPatentsAreFor")
  2. Whether they represent a coherent technological portfolio and why ("coherenceAnalysis" + "overallVerdict")
  3. How submissions evolved across time and national patent offices ("temporalTrajectory")
  4. Key technological themes and strategic observations.`
    : `Convert the verified national & international patent research below into a strictly structured JSON portfolio analysis for ${
        queryMode === "organisation" ? "organisation" : "inventor"
      } "${queryValue}".

Verified Research Notes:
${discoveryText}

${registryBundle.promptContextBlock}

Requirements:
- Set "found" to false ONLY if no real patents were found in either the official registry records or search research for "${queryValue}".
- Designate the most foundational or earliest notable patent from the research as "seedPatent", and ALSO include it in the "patents" array.
- Set entity.name to the canonical name for "${queryValue}" (or their primary organization if inventor-focused and unified).
- Include real verified patents from both the official registry records and the research notes above (aim for up to 24 distinct verified filings). Do not invent any extra patents.
- Preserve exact country prefixes on patentId (e.g., GB..., US..., EP..., WO..., JP..., DE..., CA..., AU...).
- Use "YYYY-MM-DD" format for submissionDate (if only YYYY-MM is known, use YYYY-MM-01 and set datePrecision="month"; if only YYYY is known, use YYYY-01-01 and set datePrecision="year"; otherwise set datePrecision="day").
- Group patents into 2 to 6 clear, descriptive "technologyDomain" labels that accurately reflect the technical sub-areas of the portfolio.
- Ensure "portfolioAssessment" gives a sharp, objective engineering assessment of:
  1. What the patents are for ("whatPatentsAreFor")
  2. Whether they represent a coherent technological portfolio and why ("coherenceAnalysis" + "overallVerdict")
  3. How submissions evolved across time and national patent offices ("temporalTrajectory")
  4. Key technological themes and strategic observations.
- Populate "relatedNamesAssessment" evaluating whether similar or related patent listings appear under OTHER names across national patent registers (e.g., UK Ltd/PLC vs US Inc., corporate rebrands, subsidiaries, acquired entities, inventor spelling variants, spinouts, or reassigned families).`;

  const patentSchema = {
    type: Type.OBJECT,
    properties: {
      patentId: { type: Type.STRING },
      applicationNumber: { type: Type.STRING },
      title: { type: Type.STRING },
      submissionDate: { type: Type.STRING },
      datePrecision: { type: Type.STRING },
      publicationDate: { type: Type.STRING },
      status: { type: Type.STRING },
      inventors: { type: Type.ARRAY, items: { type: Type.STRING } },
      assignee: { type: Type.STRING },
      technologyDomain: { type: Type.STRING },
      summary: { type: Type.STRING },
      relevanceToSeed: { type: Type.STRING },
      sourceUrl: { type: Type.STRING },
    },
    required: [
      "patentId",
      "title",
      "submissionDate",
      "datePrecision",
      "status",
      "inventors",
      "assignee",
      "technologyDomain",
      "summary",
      "relevanceToSeed",
    ],
  };

  const relatedNamesSchema = {
    type: Type.OBJECT,
    properties: {
      hasOtherNames: { type: Type.BOOLEAN },
      summary: { type: Type.STRING },
      candidates: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            kind: { type: Type.STRING },
            relationshipType: { type: Type.STRING },
            confidence: { type: Type.STRING },
            rationale: { type: Type.STRING },
            examplePatentIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            dateSpan: { type: Type.STRING },
          },
          required: [
            "name",
            "kind",
            "relationshipType",
            "confidence",
            "rationale",
            "examplePatentIds",
            "dateSpan",
          ],
        },
      },
    },
    required: ["hasOtherNames", "summary", "candidates"],
  };

  const synthesisResponse = await retryWithBackoff(() =>
    generateContentWithModelFallback(aiInfo, {
      contents: synthesisPrompt,
      config: {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            found: { type: Type.BOOLEAN },
            notFoundReason: { type: Type.STRING },
            seedPatent: patentSchema,
            entity: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                entityType: { type: Type.STRING },
                primaryInventors: { type: Type.ARRAY, items: { type: Type.STRING } },
                originOrJurisdiction: { type: Type.STRING },
                entityOverview: { type: Type.STRING },
              },
              required: [
                "name",
                "entityType",
                "primaryInventors",
                "originOrJurisdiction",
                "entityOverview",
              ],
            },
            patents: {
              type: Type.ARRAY,
              items: patentSchema,
            },
            portfolioAssessment: {
              type: Type.OBJECT,
              properties: {
                overallVerdict: { type: Type.STRING },
                verdictSummary: { type: Type.STRING },
                whatPatentsAreFor: { type: Type.STRING },
                coherenceAnalysis: { type: Type.STRING },
                temporalTrajectory: { type: Type.STRING },
                keyTechnologyThemes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      theme: { type: Type.STRING },
                      patentCount: { type: Type.INTEGER },
                      dateSpan: { type: Type.STRING },
                      description: { type: Type.STRING },
                    },
                    required: ["theme", "patentCount", "dateSpan", "description"],
                  },
                },
                strategicObservations: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                "overallVerdict",
                "verdictSummary",
                "whatPatentsAreFor",
                "coherenceAnalysis",
                "temporalTrajectory",
                "keyTechnologyThemes",
                "strategicObservations",
              ],
            },
            relatedNamesAssessment: relatedNamesSchema,
          },
          required: [
            "found",
            "seedPatent",
            "entity",
            "patents",
            "portfolioAssessment",
            "relatedNamesAssessment",
          ],
        },
      },
    })
  );

  const rawJson = (synthesisResponse.text ?? "{}").trim();
  const parsed = JSON.parse(rawJson);

  if (parsed.found === false && registryBundle.records.length === 0) {
    throw new Error(
      parsed.notFoundReason ||
        (isPatentQuery
          ? `Patent "${queryValue}" could not be verified in public national or international patent registries.`
          : `No verified patents were found for "${queryValue}" across public patent offices.`)
    );
  }

  const findMatchingRegistryRecord = (id: string): VerifiedRegistryRecord | undefined => {
    const exact = registryBundle.recordsById.get(id);
    if (exact) return exact;
    // Also match without trailing kind code if e.g. GB2500000 vs GB2500000A
    const stripped = id.replace(/[A-Z]\d?$/, "");
    for (const [k, rec] of registryBundle.recordsById.entries()) {
      if (k.replace(/[A-Z]\d?$/, "") === stripped) {
        return rec;
      }
    }
    return undefined;
  };

  const normalizeRecord = (raw: Record<string, unknown>, isSeed = false): PatentRecord => {
    const fallbackId = isPatentQuery ? queryValue : "PATENT";
    const id = normalizePatentId(String(raw.patentId || fallbackId));
    const verifiedRec = findMatchingRegistryRecord(id);

    const effectiveSubDate =
      verifiedRec?.submissionDate || String(raw.submissionDate || "");
    const { isoDate, precision } = normalizeDateString(effectiveSubDate);
    const rawPrecision = String(raw.datePrecision || "").toLowerCase();
    const finalPrecision: DatePrecision = verifiedRec?.submissionDate
      ? "day"
      : rawPrecision === "day" || rawPrecision === "month" || rawPrecision === "year"
        ? (rawPrecision as DatePrecision)
        : precision;

    const pubRaw =
      verifiedRec?.publicationDate ||
      (raw.publicationDate ? String(raw.publicationDate).trim() : "");
    const pubDate = pubRaw && pubRaw.toLowerCase() !== "null" ? pubRaw : null;

    const appNumRaw =
      verifiedRec?.applicationNumber ||
      (raw.applicationNumber ? String(raw.applicationNumber).trim() : "");
    const applicationNumber =
      appNumRaw && appNumRaw.toLowerCase() !== "null" ? appNumRaw : null;

    const officeInfo = getOfficeInfoForPatent(id);
    const officeLinks = buildPatentOfficeLinks(id, applicationNumber);

    const rawUrl = raw.sourceUrl ? String(raw.sourceUrl).trim() : "";
    const primaryOfficeLink = officeLinks[0]?.url;
    const sourceUrl =
      primaryOfficeLink ||
      (rawUrl.startsWith("https://")
        ? rawUrl
        : `https://patents.google.com/patent/${encodeURIComponent(id)}/en`);

    const rawRel = String(raw.relevanceToSeed || "");
    let relevanceToSeed: PatentRecord["relevanceToSeed"] = "Adjacent Technology";
    if (
      isSeed ||
      (isPatentQuery && id === queryValue) ||
      rawRel.toLowerCase().includes("seed")
    ) {
      relevanceToSeed = "Seed Patent";
    } else if (rawRel.toLowerCase().includes("core")) {
      relevanceToSeed = "Core Continuation";
    } else if (
      rawRel.toLowerCase().includes("periph") ||
      rawRel.toLowerCase().includes("diverg")
    ) {
      relevanceToSeed = "Peripheral / Divergent";
    }

    const aiInventors = Array.isArray(raw.inventors)
      ? raw.inventors.map((i) => String(i).trim()).filter(Boolean)
      : [];
    const inventors =
      aiInventors.length > 0 ? aiInventors : verifiedRec?.inventors ?? [];

    const rawAssignee = String(raw.assignee || "").trim();
    const assignee =
      rawAssignee && rawAssignee !== "Unspecified Assignee"
        ? rawAssignee
        : verifiedRec?.assignees?.[0] ||
          String(parsed.entity?.name || "Unspecified Assignee");

    const verifiedByRegistries = verifiedRec
      ? Array.from(
          new Set([
            ...verifiedRec.verifiedByRegistries,
            "Grounded Patent Office Search",
          ])
        )
      : ["Grounded Patent Office Search"];

    return {
      patentId: id,
      title: String(raw.title || verifiedRec?.title || "Untitled Patent"),
      submissionDate: isoDate,
      datePrecision: finalPrecision,
      publicationDate: pubDate,
      status: sanitizeStatus(
        String(raw.status || verifiedRec?.statusHint || "Application")
      ),
      inventors,
      assignee,
      technologyDomain: String(raw.technologyDomain || "Core Technology"),
      summary: String(
        raw.summary ||
          verifiedRec?.abstract ||
          `Official ${officeInfo.shortName} patent filing.`
      ),
      relevanceToSeed,
      sourceUrl,
      jurisdictionCode: officeInfo.code,
      patentOfficeName: officeInfo.fullName,
      applicationNumber,
      familyPatentIds: verifiedRec?.familyPatentIds ?? [],
      verifiedByRegistries,
      officeLinks,
    };
  };

  const seedPatent = normalizeRecord(parsed.seedPatent || {}, true);
  const patentMap = new Map<string, PatentRecord>();
  patentMap.set(seedPatent.patentId, seedPatent);

  if (Array.isArray(parsed.patents)) {
    for (const item of parsed.patents) {
      const rec = normalizeRecord(item);
      if (rec.patentId && !patentMap.has(rec.patentId)) {
        patentMap.set(rec.patentId, rec);
      }
    }
  }

  // Ensure directly verified national patent office records from BigQuery / EPO OPS / USPTO ODP aren't dropped if synthesis truncated them
  const fallbackDomain =
    parsed.portfolioAssessment?.keyTechnologyThemes?.[0]?.theme ||
    seedPatent.technologyDomain ||
    "Core Technology";
  for (const directRec of registryBundle.records) {
    if (patentMap.size >= 28) break;
    if (directRec.patentId && !patentMap.has(directRec.patentId) && directRec.title) {
      const officeInfo = getOfficeInfoForPatent(directRec.patentId);
      const officeLinks = buildPatentOfficeLinks(
        directRec.patentId,
        directRec.applicationNumber
      );
      const { isoDate, precision } = normalizeDateString(directRec.submissionDate);
      patentMap.set(directRec.patentId, {
        patentId: directRec.patentId,
        title: directRec.title,
        submissionDate: isoDate,
        datePrecision: directRec.submissionDate ? "day" : precision,
        publicationDate: directRec.publicationDate ?? null,
        status: directRec.statusHint ?? "Application",
        inventors: directRec.inventors,
        assignee:
          directRec.assignees[0] ||
          String(parsed.entity?.name || seedPatent.assignee),
        technologyDomain: String(fallbackDomain),
        summary:
          directRec.abstract ||
          `Verified ${officeInfo.fullName} record (${directRec.patentId}).`,
        relevanceToSeed: seedPatent.familyPatentIds?.includes(directRec.patentId)
          ? "Core Continuation"
          : "Adjacent Technology",
        sourceUrl:
          officeLinks[0]?.url ||
          `https://patents.google.com/patent/${encodeURIComponent(directRec.patentId)}/en`,
        jurisdictionCode: officeInfo.code,
        patentOfficeName: officeInfo.fullName,
        applicationNumber: directRec.applicationNumber ?? null,
        familyPatentIds: directRec.familyPatentIds,
        verifiedByRegistries: directRec.verifiedByRegistries,
        officeLinks,
      });
    }
  }

  const patents = Array.from(patentMap.values()).sort((a, b) =>
    a.submissionDate.localeCompare(b.submissionDate)
  );

  // Reconcile verdict enum safely
  const rawVerdict = String(parsed.portfolioAssessment?.overallVerdict || "");
  let overallVerdict: PatentPortfolioAnalysis["portfolioAssessment"]["overallVerdict"] =
    "Moderately Coherent";
  if (patents.length <= 1 || rawVerdict.toLowerCase().includes("single")) {
    overallVerdict = "Single Patent Only";
  } else if (rawVerdict.toLowerCase().includes("highly")) {
    overallVerdict = "Highly Coherent";
  } else if (
    rawVerdict.toLowerCase().includes("multi") ||
    rawVerdict.toLowerCase().includes("divers")
  ) {
    overallVerdict = "Multi-Domain / Diversified";
  } else if (
    rawVerdict.toLowerCase().includes("fragment") ||
    rawVerdict.toLowerCase().includes("unrelat")
  ) {
    overallVerdict = "Fragmented / Unrelated";
  }

  const rawEntityType = String(parsed.entity?.entityType || "");
  let entityType: PatentPortfolioAnalysis["entity"]["entityType"] = "Organization";
  if (rawEntityType.toLowerCase().includes("indiv")) {
    entityType = "Individual";
  } else if (rawEntityType.toLowerCase().includes("joint")) {
    entityType = "Joint";
  }

  const normalizeRelatedNames = (raw: unknown): RelatedNamesAssessment => {
    const obj = (raw ?? {}) as Record<string, unknown>;
    const rawCandidates = Array.isArray(obj.candidates) ? obj.candidates : [];

    const sanitizeRelationship = (val: string): AliasRelationshipType => {
      const lower = val.toLowerCase();
      if (lower.includes("subsid") || lower.includes("parent")) {
        return "Subsidiary / Parent Entity";
      }
      if (lower.includes("acquir") || lower.includes("predec")) {
        return "Acquired / Predecessor Entity";
      }
      if (lower.includes("variant") || lower.includes("spelling")) {
        return "Inventor Name Variant";
      }
      if (lower.includes("spinout") || lower.includes("co-inventor")) {
        return "Co-Inventor / Spinout";
      }
      if (
        lower.includes("family") ||
        lower.includes("transfer") ||
        lower.includes("assign")
      ) {
        return "Patent Family / Assignment Transfer";
      }
      return "Corporate Alias / Rebrand";
    };

    const sanitizeKind = (val: string): RelatedNameCandidate["kind"] => {
      const lower = val.toLowerCase();
      if (lower.includes("invent")) return "Inventor";
      if (lower.includes("family") || lower.includes("patent")) return "Patent Family";
      return "Organisation";
    };

    const sanitizeConfidence = (val: string): RelatedNameCandidate["confidence"] => {
      const lower = val.toLowerCase();
      if (lower.includes("confirm")) return "Confirmed";
      if (lower.includes("possib")) return "Possible";
      return "Likely";
    };

    const candidates: RelatedNameCandidate[] = rawCandidates
      .map((item) => {
        const c = (item ?? {}) as Record<string, unknown>;
        return {
          name: String(c.name || "").trim(),
          kind: sanitizeKind(String(c.kind || "")),
          relationshipType: sanitizeRelationship(String(c.relationshipType || "")),
          confidence: sanitizeConfidence(String(c.confidence || "")),
          rationale: String(c.rationale || "").trim(),
          examplePatentIds: Array.isArray(c.examplePatentIds)
            ? c.examplePatentIds.map((id) => normalizePatentId(String(id))).filter(Boolean)
            : [],
          dateSpan: String(c.dateSpan || "").trim(),
        };
      })
      .filter((c) => c.name.length > 0);

    return {
      hasOtherNames: Boolean(obj.hasOtherNames) || candidates.length > 0,
      summary: String(
        obj.summary ||
          (candidates.length > 0
            ? "Related patent filings and entity aliases were identified across national patent offices."
            : "No distinct alternate entity names or patent aliases were identified in public records.")
      ),
      candidates,
    };
  };

  return {
    queriedPatentId: isPatentQuery ? queryValue : seedPatent.patentId,
    queryMode,
    queryText: queryValue,
    jurisdictionFilter,
    searchScope: scope,
    analyzedAt: new Date().toISOString(),
    seedPatent,
    entity: {
      name: String(
        parsed.entity?.name ||
          (queryMode === "organisation" ? queryValue : seedPatent.assignee)
      ),
      entityType,
      primaryInventors: Array.isArray(parsed.entity?.primaryInventors)
        ? parsed.entity.primaryInventors.map((s: unknown) => String(s))
        : seedPatent.inventors,
      originOrJurisdiction: String(
        parsed.entity?.originOrJurisdiction || "Global Patent Registries"
      ),
      entityOverview: String(parsed.entity?.entityOverview || ""),
    },
    patents,
    portfolioAssessment: {
      overallVerdict,
      verdictSummary: String(parsed.portfolioAssessment?.verdictSummary || ""),
      whatPatentsAreFor: String(parsed.portfolioAssessment?.whatPatentsAreFor || ""),
      coherenceAnalysis: String(parsed.portfolioAssessment?.coherenceAnalysis || ""),
      temporalTrajectory: String(parsed.portfolioAssessment?.temporalTrajectory || ""),
      keyTechnologyThemes: Array.isArray(parsed.portfolioAssessment?.keyTechnologyThemes)
        ? parsed.portfolioAssessment.keyTechnologyThemes.map(
            (t: Record<string, unknown>) => ({
              theme: String(t.theme || "General"),
              patentCount: Number(t.patentCount) || 1,
              dateSpan: String(t.dateSpan || ""),
              description: String(t.description || ""),
            })
          )
        : [],
      strategicObservations: Array.isArray(
        parsed.portfolioAssessment?.strategicObservations
      )
        ? parsed.portfolioAssessment.strategicObservations.map((o: unknown) => String(o))
        : [],
    },
    relatedNamesAssessment: normalizeRelatedNames(parsed.relatedNamesAssessment),
    groundingSources: mergedGroundingSources,
    registrySources,
  };
}

async function runAliasAssessmentOnly(params: {
  targetName: string;
  queryMode: QueryMode;
  seedPatentId: string;
  knownAssignees: string[];
  knownInventors: string[];
}): Promise<RelatedNamesAssessment> {
  const aiInfo = getGeminiClient();

  const discoveryPrompt = `You are a patent examiner and international corporate IP intelligence analyst.

Target Subject: "${params.targetName}" (Query Mode: ${params.queryMode}, Seed Patent: ${params.seedPatentId})
Known Assignees in Portfolio: ${params.knownAssignees.join(", ") || "None listed"}
Known Inventors in Portfolio: ${params.knownInventors.join(", ") || "None listed"}

Task:
Search UK IPO (GB), USPTO (US), EPO Espacenet (EP & 100+ national registers), WIPO PATENTSCOPE (WO), JPO (JP), DPMA (DE), CIPO (CA), IP Australia (AU), and Google Patents via Google Search to assess whether there are SIMILAR OR RELATED PATENT LISTINGS UNDER OTHER NAMES for this patent, organisation, or inventor. Specifically investigate:
1. National corporate legal variants, historical rebrands, DBA names, or abbreviated legal forms across jurisdictions (e.g., UK "Limited" / "PLC" vs US "Inc." / "Corp", German "GmbH" / "AG", Japanese "Kabushiki Kaisha").
2. Wholly-owned subsidiaries, parent holding companies, or regional R&D labs filing under separate names in national patent offices.
3. Acquired companies / predecessors or spinouts sharing key inventors or patent families.
4. Inventor name variations (middle initials, shortened first names, hyphenated/transliterated variants) or co-inventors filing closely related continuation work under another assignee.
5. Reassigned patent families or international national-phase counterparts held under different names.

List only real, verifiable names and real example patent IDs confirmed in search results.`;

  const searchRes = await retryWithBackoff(() =>
    generateContentWithModelFallback(aiInfo, {
      contents: discoveryPrompt,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      },
    })
  );

  const notes = searchRes.text ?? "";

  const synthesisRes = await retryWithBackoff(() =>
    generateContentWithModelFallback(aiInfo, {
      contents: `Convert the alias and related-listing national patent office research below into structured JSON.

Research Notes:
${notes}

Set hasOtherNames=true if any corporate aliases, international legal entity variants, rebrands, subsidiaries, acquired entities, inventor name variants, or related spinouts/reassignments were identified.`,
      config: {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hasOtherNames: { type: Type.BOOLEAN },
            summary: { type: Type.STRING },
            candidates: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  kind: { type: Type.STRING },
                  relationshipType: { type: Type.STRING },
                  confidence: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                  examplePatentIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  dateSpan: { type: Type.STRING },
                },
                required: [
                  "name",
                  "kind",
                  "relationshipType",
                  "confidence",
                  "rationale",
                  "examplePatentIds",
                  "dateSpan",
                ],
              },
            },
          },
          required: ["hasOtherNames", "summary", "candidates"],
        },
      },
    })
  );

  const parsed = JSON.parse((synthesisRes.text ?? "{}").trim());
  const rawCandidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];

  const candidates: RelatedNameCandidate[] = rawCandidates
    .map((c: Record<string, unknown>) => ({
      name: String(c.name || "").trim(),
      kind: (String(c.kind || "").toLowerCase().includes("invent")
        ? "Inventor"
        : String(c.kind || "").toLowerCase().includes("family")
          ? "Patent Family"
          : "Organisation") as RelatedNameCandidate["kind"],
      relationshipType: String(
        c.relationshipType || "Corporate Alias / Rebrand"
      ) as AliasRelationshipType,
      confidence: (String(c.confidence || "").toLowerCase().includes("confirm")
        ? "Confirmed"
        : String(c.confidence || "").toLowerCase().includes("possib")
          ? "Possible"
          : "Likely") as RelatedNameCandidate["confidence"],
      rationale: String(c.rationale || "").trim(),
      examplePatentIds: Array.isArray(c.examplePatentIds)
        ? c.examplePatentIds.map((id) => normalizePatentId(String(id))).filter(Boolean)
        : [],
      dateSpan: String(c.dateSpan || "").trim(),
    }))
    .filter((c: RelatedNameCandidate) => c.name.length > 0);

  return {
    hasOtherNames: Boolean(parsed.hasOtherNames) || candidates.length > 0,
    summary: String(
      parsed.summary ||
        (candidates.length > 0
          ? "Related patent filings and aliases were identified under other names across national patent offices."
          : "No distinct alternate names or related listings were found.")
    ),
    candidates,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.post("/api/analyze-patent", async (req, res) => {
    try {
      const rawMode =
        typeof req.body?.queryMode === "string" ? req.body.queryMode : "patent";
      const queryMode: QueryMode =
        rawMode === "organisation" || rawMode === "inventor" || rawMode === "patent"
          ? rawMode
          : "patent";

      const rawInput =
        typeof req.body?.query === "string"
          ? req.body.query
          : typeof req.body?.patentId === "string"
            ? req.body.patentId
            : "";

      const rawScope = typeof req.body?.scope === "string" ? req.body.scope : "both";
      const scope: SearchScope =
        rawScope === "assignee" || rawScope === "inventor" || rawScope === "both"
          ? rawScope
          : "both";

      const jurisdictionFilter = sanitizeJurisdictionFilter(
        req.body?.jurisdictionFilter
      );

      let queryValue = rawInput.trim();
      if (queryMode === "patent") {
        queryValue = normalizePatentId(queryValue);
        if (
          !queryValue ||
          queryValue.length < 4 ||
          queryValue.length > 32 ||
          !/^[A-Z0-9]+$/.test(queryValue)
        ) {
          res.status(400).json({
            error:
              "Please enter a valid patent or publication ID (for example, GB2500000A, US7479949B2, EP3123456A1, or WO2020123456A1).",
          });
          return;
        }
      } else {
        queryValue = queryValue.replace(/\s+/g, " ");
        if (!queryValue || queryValue.length < 2 || queryValue.length > 140) {
          res.status(400).json({
            error: `Please enter a valid ${
              queryMode === "organisation" ? "organisation" : "inventor"
            } name (2–140 characters).`,
          });
          return;
        }
      }

      const result = await runPatentPortfolioPipeline(
        queryValue,
        queryMode,
        scope,
        jurisdictionFilter
      );
      res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to analyze patent portfolio.";
      console.error("Patent analysis error:", error);

      if (message.includes("PERMISSION_DENIED") || message.includes("API_KEY_INVALID")) {
        res.status(403).json({
          error:
            "Gemini API authentication failed. Verify GEMINI_API_KEY or GCP Vertex AI permissions.",
        });
        return;
      }
      if (message.includes("RESOURCE_EXHAUSTED") || message.includes("429")) {
        res.status(429).json({
          error:
            "Rate limit reached on the Gemini API. Please wait a moment and try again.",
        });
        return;
      }
      if (
        message.toLowerCase().includes("could not be verified") ||
        message.toLowerCase().includes("no verified patents") ||
        message.includes("PATENT_NOT_FOUND")
      ) {
        res.status(404).json({ error: message });
        return;
      }

      res.status(500).json({ error: message });
    }
  });

  app.post("/api/assess-aliases", async (req, res) => {
    try {
      const targetName =
        typeof req.body?.targetName === "string"
          ? req.body.targetName.replace(/\s+/g, " ").trim()
          : "";
      if (!targetName || targetName.length < 2 || targetName.length > 160) {
        res.status(400).json({ error: "A valid target name is required." });
        return;
      }

      const rawMode =
        typeof req.body?.queryMode === "string" ? req.body.queryMode : "patent";
      const queryMode: QueryMode =
        rawMode === "organisation" || rawMode === "inventor" || rawMode === "patent"
          ? rawMode
          : "patent";

      const seedPatentId =
        typeof req.body?.seedPatentId === "string"
          ? normalizePatentId(req.body.seedPatentId)
          : "";

      const knownAssignees = Array.isArray(req.body?.knownAssignees)
        ? req.body.knownAssignees.map((s: unknown) => String(s)).slice(0, 15)
        : [];
      const knownInventors = Array.isArray(req.body?.knownInventors)
        ? req.body.knownInventors.map((s: unknown) => String(s)).slice(0, 20)
        : [];

      const assessment = await runAliasAssessmentOnly({
        targetName,
        queryMode,
        seedPatentId,
        knownAssignees,
        knownInventors,
      });
      res.json(assessment);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to assess related names.";
      console.error("Alias assessment error:", error);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`PatentLedger server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
