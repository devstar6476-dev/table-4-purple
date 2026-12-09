import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_ID = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractGroundingCitations(response: any) {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const citations: { title: string; url: string; sourceKind: string }[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title || uri;
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      let sourceKind = 'Public Web / Archive';
      const lower = uri.toLowerCase();
      if (lower.includes('patent') || lower.includes('uspto') || lower.includes('espacenet') || lower.includes('wipo') || lower.includes('ipo.gov.uk')) {
        sourceKind = 'Patent Registry';
      } else if (lower.includes('arxiv') || lower.includes('pubmed') || lower.includes('nih.gov') || lower.includes('doi.org') || lower.includes('ieee') || lower.includes('sciencedirect') || lower.includes('springer')) {
        sourceKind = 'Open Journal / Paper';
      } else if (lower.includes('nato.int') || lower.includes('gov.uk') || lower.includes('dstl') || lower.includes('darpa') || lower.includes('dtic') || lower.includes('.gov') || lower.includes('.mil') || lower.includes('nist')) {
        sourceKind = 'Public Gov / Defence Release';
      }
      citations.push({ title: String(title).slice(0, 140), url: String(uri), sourceKind });
    }
  }
  return citations.slice(0, 25);
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API key permission error. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'API rate limit reached. Please wait a moment and try again.',
    };
  }
  if (raw.includes('UNAVAILABLE') || raw.includes('503') || raw.includes('high demand')) {
    return {
      status: 503,
      message: 'The research service is experiencing a temporary spike in demand. Please try again in a few seconds.',
    };
  }
  return {
    status: 500,
    message: raw || 'Server error while running research pipeline.',
  };
}

async function generateWithRetry(ai: GoogleGenAI, params: any, maxAttempts = 3) {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('429');
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 900 * attempt));
    }
  }
  throw lastErr;
}

export const safetyRouter = express.Router();

function describeSearchFilters(filters: any = {}): string {
  const recencyMap: Record<string, string> = {
    any: 'Any publication date',
    '30d': 'Prioritize releases, filings, or updates from the last 30 days',
    '6m': 'Prioritize releases from the last 6 months',
    '12m': 'Prioritize releases from the last 12 months',
    '3y': 'Prioritize releases from the last 3 years',
  };
  const regionMap: Record<string, string> = {
    global: 'Global open sources (UK, NATO, US, EU, international patent & journal archives)',
    uk_nato: 'Prioritize UK MOD, Dstl, UKRI, UKIPO, NATO STO, and allied European public releases',
    us_public: 'Prioritize US USPTO, DARPA, DTIC public releases, NIST, DoD SBIR/STTR public abstracts',
  };
  const depthMap: Record<string, string> = {
    all: 'Balanced mix of patents, peer-reviewed papers, standards, and public defence/gov releases',
    patents_only: 'Focus strictly on real published patent filings (USPTO, WIPO, Espacenet, UKIPO)',
    academic_math: 'Focus on open academic papers, preprints (arXiv/IEEE), and governing physical/math models',
    standards_gov: 'Focus on public standards (DEF STAN, STANAG, ISO, NIST, NFPA) and open government reports',
  };
  const readinessMap: Record<string, string> = {
    all: 'All technology readiness stages (TRL 1 to TRL 9)',
    concept_math: 'Early concept, lab physics & mathematical modeling (TRL 1-3)',
    prototype: 'Tested prototypes, hardware demonstrators & field trials (TRL 4-6)',
    fielded_standard: 'Fielded systems, qualified equipment & published standards (TRL 7-9)',
  };

  const parts = [
    `Recency Window: ${recencyMap[filters?.recencyWindow] || recencyMap.any}`,
    `Geographic / Registry Scope: ${regionMap[filters?.regionScope] || regionMap.global}`,
    `Evidence Focus: ${depthMap[filters?.researchDepth] || depthMap.all}`,
    `Target Readiness: ${readinessMap[filters?.targetReadiness] || readinessMap.all}`,
  ];
  if (filters?.mustInclude && String(filters.mustInclude).trim()) {
    parts.push(`Must Include Terms / Standards: ${String(filters.mustInclude).trim().slice(0, 160)}`);
  }
  if (filters?.excludeTerms && String(filters.excludeTerms).trim()) {
    parts.push(`Exclude Terms / Topics: ${String(filters.excludeTerms).trim().slice(0, 160)}`);
  }
  return parts.join('\n');
}

type GlobalPoolId = 'patents' | 'academic' | 'defence_gov' | 'industry_news';
type GlobalPoolLabel =
  | 'Global Patents'
  | 'Academic & Preprints'
  | 'Defence & Gov'
  | 'Industry & News';

const GLOBAL_POOL_SPECS: Record<
  GlobalPoolId,
  { label: GlobalPoolLabel; searchDirective: string }
> = {
  patents: {
    label: 'Global Patents',
    searchDirective:
      'Search GLOBAL patent registries strictly via Google Search: USPTO, WIPO (PCT / WO), Espacenet (EP), UKIPO (GB), plus international public filings (JP/KR/CN/DE/FR/CA). Extract exact verified patent numbers ONLY when explicitly visible in search results.',
  },
  academic: {
    label: 'Academic & Preprints',
    searchDirective:
      'Search GLOBAL peer-reviewed journals, open preprints, and university labs: arXiv, IEEE Xplore, Springer, Nature, ScienceDirect, MDPI, and engineering/physics proceedings. Highlight governing equations, experimental prototypes, and omitted constants.',
  },
  defence_gov: {
    label: 'Defence & Gov',
    searchDirective:
      'Search GLOBAL public defence, standards, and government R&D releases strictly <= Official Sensitive: UK MOD, Dstl, UKRI, NATO STO, US DoD, DARPA, DTIC Public, EU EDA, NIST, DEF STAN, STANAG, ISO, NFPA, OSHA, and HSE.',
  },
  industry_news: {
    label: 'Industry & News',
    searchDirective:
      'Search GLOBAL engineering, defence, aerospace, robotics, energy, and deep-tech industry press, whitepapers, and newly announced commercial R&D products worldwide (honestly mark non-patent products with empty verifiedPatentIds []).',
  },
};

const VALID_POOL_IDS: GlobalPoolId[] = ['patents', 'academic', 'defence_gov', 'industry_news'];
const VALID_POOL_LABELS = new Set<string>([
  'Global Patents',
  'Academic & Preprints',
  'Defence & Gov',
  'Industry & News',
]);

function normalizePoolIds(raw: unknown): GlobalPoolId[] {
  if (!Array.isArray(raw) || raw.length === 0) return [...VALID_POOL_IDS];
  const filtered = raw.filter((id): id is GlobalPoolId =>
    VALID_POOL_IDS.includes(String(id) as GlobalPoolId),
  );
  return filtered.length > 0 ? Array.from(new Set(filtered)) : [...VALID_POOL_IDS];
}

function normalizePoolLabel(raw: unknown, fallback: GlobalPoolLabel = 'Defence & Gov'): GlobalPoolLabel {
  const str = String(raw || '').trim();
  if (VALID_POOL_LABELS.has(str)) return str as GlobalPoolLabel;
  const lower = str.toLowerCase();
  if (lower.includes('patent')) return 'Global Patents';
  if (lower.includes('academ') || lower.includes('journal') || lower.includes('arxiv') || lower.includes('paper')) {
    return 'Academic & Preprints';
  }
  if (lower.includes('news') || lower.includes('industry') || lower.includes('commercial') || lower.includes('product')) {
    return 'Industry & News';
  }
  if (lower.includes('defen') || lower.includes('gov') || lower.includes('stan') || lower.includes('nato')) {
    return 'Defence & Gov';
  }
  return fallback;
}

function normalizeTitleKey(title: string): string {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function runParallelGlobalSweep(
  ai: GoogleGenAI,
  poolIds: GlobalPoolId[],
  buildPoolPrompt: (poolId: GlobalPoolId, spec: { label: GlobalPoolLabel; searchDirective: string }) => string,
) {
  const results = await Promise.allSettled(
    poolIds.map(async (poolId) => {
      const spec = GLOBAL_POOL_SPECS[poolId];
      const prompt = buildPoolPrompt(poolId, spec);
      const res = await generateWithRetry(
        ai,
        {
          model: MODEL_ID,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        },
        2,
      );
      return {
        poolId,
        label: spec.label,
        text: res.text || '',
        citations: extractGroundingCitations(res),
      };
    }),
  );

  const combinedNotes: string[] = [];
  const mergedCitations: { title: string; url: string; sourceKind: string }[] = [];
  const seenUrls = new Set<string>();
  const poolWarnings: string[] = [];

  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const poolId = poolIds[i];
    const label = GLOBAL_POOL_SPECS[poolId].label;
    if (r.status === 'fulfilled') {
      if (r.value.text.trim()) {
        combinedNotes.push(`=== GLOBAL POOL: ${label} ===\n${r.value.text.trim()}`);
      }
      for (const c of r.value.citations) {
        if (c.url && !seenUrls.has(c.url)) {
          seenUrls.add(c.url);
          mergedCitations.push(c);
        }
      }
    } else {
      poolWarnings.push(`${label} pool temporarily unavailable; other global pools returned.`);
    }
  }

  if (combinedNotes.length === 0) {
    throw new Error('All global search pools encountered a temporary error. Please retry in a few seconds.');
  }

  return {
    combinedNotes: combinedNotes.join('\n\n'),
    mergedCitations: mergedCitations.slice(0, 55),
    poolWarnings,
  };
}

function extractPatentIdsFromQuery(rawQuery: string): string[] {
  const text = String(rawQuery || '').trim();
  if (!text) return [];
  const found = new Set<string>();

  // 1. Direct Google Patents URLs
  for (const m of text.matchAll(/patents\.google\.com\/patent\/([A-Za-z]{2}[A-Za-z0-9]+)/gi)) {
    const norm = normalizePatentId(m[1]);
    if (norm) found.add(norm);
  }

  // 2. Standard international patent numbers with optional spaces, commas, hyphens, or slashes
  // e.g. US10717534B2, US 10,717,534 B2, GB 2 581 234 A, EP3456789A1, WO 2021/123456 A1, UK2581234
  const patentRegex =
    /\b(US|GB|UK|EP|WO|DE|FR|JP|CN|KR|CA|AU|IT|ES|NL|SE|CH|IN|RU|BR|TW)[\s\-_/]*(\d[\d,\s\-/]{4,14}\d)(?:[\s\-]*([A-Z]\d?))?\b/gi;
  for (const m of text.matchAll(patentRegex)) {
    const prefix = m[1].toUpperCase() === 'UK' ? 'GB' : m[1].toUpperCase();
    const digits = m[2].replace(/[^0-9]/g, '');
    const kind = (m[3] || '').toUpperCase();
    if (digits.length >= 5 && digits.length <= 13) {
      const candidate = `${prefix}${digits}${kind}`;
      const norm = normalizePatentId(candidate);
      if (norm) found.add(norm);
    }
  }

  // 3. Bare 7-11 digit number if query is purely a patent number or explicitly mentions "patent"
  if (found.size === 0) {
    const stripped = text.replace(/^(patent|pat\.?|no\.?|#)\s*/i, '').replace(/[,\s]/g, '');
    if (/^\d{7,11}$/.test(stripped)) {
      found.add(`US${stripped}`);
      found.add(`GB${stripped}`);
      found.add(`EP${stripped}`);
    }
  }

  return Array.from(found).slice(0, 4);
}

// Fast Direct Patent Number Lookup (<1s straight from official Google Patents records)
safetyRouter.post('/research/patent-lookup', async (req: Request, res: Response) => {
  try {
    const { query = '' } = req.body ?? {};
    const patentIds = extractPatentIdsFromQuery(String(query || ''));
    if (patentIds.length === 0) {
      res.status(400).json({
        error:
          'No valid patent number detected. Try a format like US10717534B2, GB2581234, EP3456789A1, or WO2021123456.',
      });
      return;
    }

    const settled = await Promise.allSettled(patentIds.map((pid) => fetchSinglePatentDrawings(pid)));
    const docs = settled
      .filter(
        (
          r,
        ): r is PromiseFulfilledResult<
          NonNullable<Awaited<ReturnType<typeof fetchSinglePatentDrawings>>>
        > => r.status === 'fulfilled' && Boolean(r.value),
      )
      .map((r) => r.value);

    const seen = new Set<string>();
    const candidates = docs
      .filter((d) => {
        if (seen.has(d.patentId)) return false;
        seen.add(d.patentId);
        return true;
      })
      .map((d, idx) => {
        const officePrefix = d.patentId.slice(0, 2);
        const officeLabel =
          officePrefix === 'US'
            ? 'USPTO'
            : officePrefix === 'GB'
              ? 'UKIPO'
              : officePrefix === 'EP'
                ? 'EPO / Espacenet'
                : officePrefix === 'WO'
                  ? 'WIPO PCT'
                  : officePrefix;
        const citations = [
          {
            title: `${d.patentId} — ${d.patentTitle}`,
            url: d.patentUrl,
            sourceKind: `${officeLabel} Official Patent`,
          },
          ...(d.pdfUrl
            ? [
                {
                  title: `${d.patentId} Official Patent PDF`,
                  url: d.pdfUrl,
                  sourceKind: 'Official Patent PDF',
                },
              ]
            : []),
        ];
        return {
          id: `direct_pat_${d.patentId}_${idx}`,
          plainTitle: `${d.patentTitle} (${d.patentId})`,
          category: 'Direct Patent Lookup',
          sourceBadge: `${officeLabel} · ${d.sheets.length} Plate${d.sheets.length === 1 ? '' : 's'}`,
          sourcePool: 'Global Patents' as GlobalPoolLabel,
          patentStatus: 'Verified Public Patent Found',
          verifiedPatentIds: [d.patentId],
          oneLineHook:
            d.abstractText ||
            `Verified public patent filing ${d.patentId}${d.assignee ? ` (${d.assignee})` : ''} with ${d.sheets.length} official drawing sheet(s) ready for 3D reconstruction.`,
          everydayAnalogy:
            'Click to decode this patent into plain English, view every official drawing sheet, and reconstruct its 3D CAD assembly.',
          keyBlockerHint:
            'Open the full dossier to inspect omitted tolerances, manufacturing specs, and testable safety upgrades.',
          citations,
        };
      });

    res.json({
      candidates,
      detectedPatentIds: patentIds,
      matchedCount: candidates.length,
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Stage 1: Deep 4-Pool Parallel Global Discovery (MOD-Wide Domains <= Official Sensitive + Direct Patent Fast-Path + Load More)
safetyRouter.post('/research/discover', async (req: Request, res: Response) => {
  try {
    const {
      query = '',
      categories = [],
      sourceTypes = ['Patents', 'Open Journals', 'Public Gov Filings', 'Standards & Defence Pubs'],
      sourcePools,
      sensitivityCap = 'OFFICIAL_SENSITIVE_MAX',
      filters = {},
      excludeTitles = [],
      excludeUrls = [],
      isLoadMore = false,
    } = req.body ?? {};

    const cleanQuery = String(query || '').trim();
    const effectiveCategories =
      Array.isArray(categories) && categories.length > 0
        ? categories
        : cleanQuery
          ? ['MOD-Wide Open Research']
          : [];

    if (effectiveCategories.length === 0) {
      res.status(400).json({ error: 'Enter a search query/patent number or select at least one research domain.' });
      return;
    }

    const activePools = normalizePoolIds(sourcePools);
    const ai = getAiClient();
    const filterSummary = describeSearchFilters(filters);
    const cleanExcludeTitles = (Array.isArray(excludeTitles) ? excludeTitles : [])
      .map((t: any) => String(t || '').trim())
      .filter(Boolean)
      .slice(0, 40);
    const cleanExcludeUrls = (Array.isArray(excludeUrls) ? excludeUrls : [])
      .map((u: any) => String(u || '').trim())
      .filter(Boolean)
      .slice(0, 40);

    // Detect & resolve any explicit patent numbers directly from Google Patents FIRST so exact hits never miss!
    const detectedPatentIds = !isLoadMore ? extractPatentIdsFromQuery(cleanQuery) : [];
    const directPatentDocs: NonNullable<Awaited<ReturnType<typeof fetchSinglePatentDrawings>>>[] = [];
    if (detectedPatentIds.length > 0) {
      const directSettled = await Promise.allSettled(
        detectedPatentIds.map((pid) => fetchSinglePatentDrawings(pid)),
      );
      const seenPid = new Set<string>();
      for (const r of directSettled) {
        if (r.status === 'fulfilled' && r.value && !seenPid.has(r.value.patentId)) {
          seenPid.add(r.value.patentId);
          directPatentDocs.push(r.value);
        }
      }
    }

    const directPatentCandidates = directPatentDocs.map((d, idx) => {
      const officePrefix = d.patentId.slice(0, 2);
      const officeLabel =
        officePrefix === 'US'
          ? 'USPTO'
          : officePrefix === 'GB'
            ? 'UKIPO'
            : officePrefix === 'EP'
              ? 'EPO / Espacenet'
              : officePrefix === 'WO'
                ? 'WIPO PCT'
                : officePrefix;
      return {
        id: `direct_pat_${d.patentId}_${idx}`,
        plainTitle: `${d.patentTitle} (${d.patentId})`,
        category: effectiveCategories[0] || 'Direct Patent Match',
        sourceBadge: `${officeLabel} Exact Match · ${d.sheets.length} Sheet${d.sheets.length === 1 ? '' : 's'}`,
        sourcePool: 'Global Patents' as GlobalPoolLabel,
        patentStatus: 'Verified Public Patent Found',
        verifiedPatentIds: [d.patentId],
        oneLineHook:
          d.abstractText ||
          `Direct verified patent record ${d.patentId}${d.assignee ? ` (${d.assignee})` : ''} with ${d.sheets.length} official drawing plate(s).`,
        everydayAnalogy:
          'Exact patent match retrieved directly from official patent registries — open to inspect original plates and 3D CAD reconstruction.',
        keyBlockerHint:
          'Open the dossier to inspect withheld tolerances, material specs, and suggested improvements.',
        citations: [
          {
            title: `${d.patentId} — ${d.patentTitle}`,
            url: d.patentUrl,
            sourceKind: `${officeLabel} Official Patent`,
          },
          ...(d.pdfUrl
            ? [{ title: `${d.patentId} Official PDF`, url: d.pdfUrl, sourceKind: 'Official Patent PDF' }]
            : []),
        ],
      };
    });

    // Enrich global sweep query with resolved patent title so academic/defence/news pools find related R&D too!
    const enrichedQuery =
      directPatentDocs.length > 0
        ? `${cleanQuery} (${directPatentDocs.map((d) => `${d.patentId}: ${d.patentTitle}`).join('; ')})`
        : cleanQuery || 'emerging defence engineering, survivability, autonomy, or resilience patterns';

    const perPoolTarget = isLoadMore
      ? Math.max(3, Math.ceil(10 / activePools.length))
      : Math.max(4, Math.ceil(18 / activePools.length));
    const totalTargetRange = isLoadMore ? '8 to 12' : '12 to 20';

    const exclusionClause =
      cleanExcludeTitles.length > 0
        ? `\nALREADY SHOWN (DO NOT REPEAT ANY OF THESE TITLES OR URLS — FIND COMPLETELY DIFFERENT GLOBAL ITEMS):\n- Titles: ${cleanExcludeTitles.join(' | ')}\n- URLs: ${cleanExcludeUrls.slice(0, 15).join(' | ')}`
        : '';

    let combinedNotes = '';
    let mergedCitations: { title: string; url: string; sourceKind: string }[] = [];
    let poolWarnings: string[] = [];

    try {
      const sweep = await runParallelGlobalSweep(
        ai,
        activePools,
        (_poolId, spec) => `
You are a global open-source defence, science, engineering, and safety research scout searching the worldwide internet for UK MOD / allied R&D teams.
ASSIGNED GLOBAL POOL: ${spec.label}
POOL DIRECTIVE: ${spec.searchDirective}
STRICT BOUNDARY: Only search publicly available, unclassified, or open Official-tier public releases (never classified or above Official Sensitive).
CRITICAL PATENT HONESTY RULE: Only cite exact patent numbers explicitly visible in search results. If no patent exists, state "NO VERIFIED PATENT" and never fabricate one.

Research Query: "${enrichedQuery.slice(0, 320)}"
MOD Research Domains: ${effectiveCategories.join(', ')}
Preferred Sources: ${sourceTypes.join(', ')}
Sensitivity Ceiling: ${sensitivityCap === 'PUBLIC_UNCLASSIFIED' ? 'Strictly Public / Unclassified Only' : 'Public & Open Records up to Official Sensitive Ceiling'}
Precision Constraints:
${filterSummary}${exclusionClause}

Find ${perPoolTarget} distinct, real global findings specifically from the "${spec.label}" pool (diverse countries/institutions/companies where available).
For each finding include: plain-English title, domain, source badge (e.g. USPTO, arXiv, UK MOD/Dstl, NATO STO, Industry R&D), exact verified patent IDs if genuinely present (else NONE), 1-sentence operational hook, everyday analogy, 1 specific missing parameter/blocker, and exact URL/reference. Keep notes crisp and fact-dense.
`.trim(),
      );
      combinedNotes = sweep.combinedNotes;
      mergedCitations = sweep.mergedCitations;
      poolWarnings = sweep.poolWarnings;
    } catch (sweepErr) {
      if (directPatentCandidates.length === 0) {
        throw sweepErr;
      }
      poolWarnings = [
        'Broad global web pools timed out, showing your exact direct patent match(es) immediately.',
      ];
    }

    let parsedCandidates: any[] = [];
    if (combinedNotes.trim()) {
      const structuredRes = await generateWithRetry(ai, {
        model: MODEL_ID,
        contents: `Synthesize and deduplicate these multi-pool global web search findings into ${totalTargetRange} distinct structured JSON candidates spanning ALL pools present in FINDINGS.\n\nCRITICAL RULES:\n1. Preserve genuine diversity across all pools ("Global Patents", "Academic & Preprints", "Defence & Gov", "Industry & News") and tag each item's 'sourcePool' accurately.\n2. NEVER repeat any excluded title: ${cleanExcludeTitles.join(' | ') || 'None'}.\n3. Only place real patent numbers explicitly stated in FINDINGS into verifiedPatentIds. If no patent number exists, set verifiedPatentIds to [] and patentStatus to "No Patent Found (Non-Patent Product / Standard / Paper)".\n4. Attach matching real URLs from AVAILABLE_CITATIONS where relevant.\n\nFINDINGS:\n${combinedNotes}\n\nAVAILABLE_CITATIONS:\n${JSON.stringify(mergedCitations)}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              candidates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    plainTitle: { type: Type.STRING },
                    category: { type: Type.STRING },
                    sourceBadge: { type: Type.STRING },
                    sourcePool: { type: Type.STRING },
                    patentStatus: { type: Type.STRING },
                    verifiedPatentIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                    oneLineHook: { type: Type.STRING },
                    everydayAnalogy: { type: Type.STRING },
                    keyBlockerHint: { type: Type.STRING },
                    citations: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          title: { type: Type.STRING },
                          url: { type: Type.STRING },
                          sourceKind: { type: Type.STRING },
                        },
                        required: ['title', 'url', 'sourceKind'],
                      },
                    },
                  },
                  required: [
                    'id',
                    'plainTitle',
                    'category',
                    'sourceBadge',
                    'sourcePool',
                    'patentStatus',
                    'verifiedPatentIds',
                    'oneLineHook',
                    'everydayAnalogy',
                    'keyBlockerHint',
                    'citations',
                  ],
                },
              },
            },
            required: ['candidates'],
          },
        },
      });
      const parsed = JSON.parse((structuredRes.text ?? '{"candidates":[]}').trim());
      parsedCandidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
    }

    const excludedKeys = new Set(cleanExcludeTitles.map(normalizeTitleKey));
    const seenKeys = new Set<string>();
    const seenDirectPatentIds = new Set(directPatentDocs.map((d) => d.patentId));
    const poolCoverageCounts: Record<string, number> = {};

    const finalCandidates: any[] = [];
    for (const dc of directPatentCandidates) {
      const k = normalizeTitleKey(dc.plainTitle);
      seenKeys.add(k);
      poolCoverageCounts[dc.sourcePool] = (poolCoverageCounts[dc.sourcePool] || 0) + 1;
      finalCandidates.push(dc);
    }

    const normalizedWebCandidates = parsedCandidates
      .map((c: any, idx: number) => {
        const cleanIds = Array.isArray(c.verifiedPatentIds)
          ? c.verifiedPatentIds
              .map((id: any) => String(id || '').trim())
              .filter((id: string) => id.length >= 4 && !/none|n\/a|unknown|fabricated/i.test(id))
          : [];
        const poolLabel = normalizePoolLabel(
          c.sourcePool || c.sourceBadge,
          GLOBAL_POOL_SPECS[activePools[idx % activePools.length]].label,
        );
        return {
          ...c,
          id: String(c.id || `cand_${Date.now()}_${idx}`),
          sourcePool: poolLabel,
          verifiedPatentIds: cleanIds,
          patentStatus:
            cleanIds.length > 0
              ? 'Verified Public Patent Found'
              : 'No Patent Found (Non-Patent Product / Standard / Paper)',
          citations:
            Array.isArray(c.citations) && c.citations.length > 0
              ? c.citations
              : mergedCitations.slice(0, 3),
        };
      })
      .filter((c: any) => {
        const key = normalizeTitleKey(c.plainTitle);
        if (!key || excludedKeys.has(key) || seenKeys.has(key)) return false;
        // Skip duplicate if exact patent ID is already pinned #1 from direct lookup
        if (
          seenDirectPatentIds.size > 0 &&
          c.verifiedPatentIds.length === 1 &&
          seenDirectPatentIds.has(normalizePatentId(c.verifiedPatentIds[0]))
        ) {
          return false;
        }
        seenKeys.add(key);
        poolCoverageCounts[c.sourcePool] = (poolCoverageCounts[c.sourcePool] || 0) + 1;
        return true;
      });

    finalCandidates.push(...normalizedWebCandidates);

    res.json({
      candidates: finalCandidates.slice(0, 22),
      allCitations: mergedCitations,
      poolCoverageCounts,
      poolWarnings,
      directPatentMatches: directPatentDocs.map((d) => d.patentId),
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const CORE_DOSSIER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    plainTitle: { type: Type.STRING },
    everydayAnalogy: { type: Type.STRING },
    plainSummary: { type: Type.STRING },
    makerSummary: { type: Type.STRING },
    deepResearchSummary: { type: Type.STRING },
    plainSteps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          stepNumber: { type: Type.INTEGER },
          title: { type: Type.STRING },
          plainDescription: { type: Type.STRING },
          physicalInput: { type: Type.STRING },
          physicalOutput: { type: Type.STRING },
        },
        required: ['stepNumber', 'title', 'plainDescription', 'physicalInput', 'physicalOutput'],
      },
    },
    equations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          title: { type: Type.STRING },
          formulaDisplay: { type: Type.STRING },
          evaluableFormula: { type: Type.STRING },
          outputName: { type: Type.STRING },
          outputUnits: { type: Type.STRING },
          safeThreshold: { type: Type.NUMBER },
          thresholdDirection: { type: Type.STRING },
          everydayExplanation: { type: Type.STRING },
          whyItMatters: { type: Type.STRING },
          missingConstantWarning: { type: Type.STRING },
          variables: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                symbol: { type: Type.STRING },
                plainName: { type: Type.STRING },
                units: { type: Type.STRING },
                defaultValue: { type: Type.NUMBER },
                minValue: { type: Type.NUMBER },
                maxValue: { type: Type.NUMBER },
                isMissingConstant: { type: Type.BOOLEAN },
                roleNote: { type: Type.STRING },
              },
              required: [
                'symbol',
                'plainName',
                'units',
                'defaultValue',
                'minValue',
                'maxValue',
                'isMissingConstant',
                'roleNote',
              ],
            },
          },
        },
        required: [
          'id',
          'title',
          'formulaDisplay',
          'evaluableFormula',
          'outputName',
          'outputUnits',
          'everydayExplanation',
          'whyItMatters',
          'variables',
        ],
      },
    },
    verifiedFacts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          claim: { type: Type.STRING },
          evidenceSource: { type: Type.STRING },
          url: { type: Type.STRING },
        },
        required: ['claim', 'evidenceSource', 'url'],
      },
    },
    missingPieces: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          whatIsKnown: { type: Type.STRING },
          whatIsMissing: { type: Type.STRING },
          blockerType: { type: Type.STRING },
          impactNote: { type: Type.STRING },
        },
        required: ['title', 'whatIsKnown', 'whatIsMissing', 'blockerType', 'impactNote'],
      },
    },
    crossReferences: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          clueTitle: { type: Type.STRING },
          sourceHint: { type: Type.STRING },
          howItHelps: { type: Type.STRING },
          url: { type: Type.STRING },
        },
        required: ['clueTitle', 'sourceHint', 'howItHelps', 'url'],
      },
    },
    patentStatus: { type: Type.STRING },
    verifiedPatentIds: { type: Type.ARRAY, items: { type: Type.STRING } },
    patentImprovements: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          basedOn: { type: Type.STRING },
          currentLimitation: { type: Type.STRING },
          proposedImprovement: { type: Type.STRING },
          safetyBenefit: { type: Type.STRING },
          verificationNeeded: { type: Type.STRING },
        },
        required: [
          'title',
          'basedOn',
          'currentLimitation',
          'proposedImprovement',
          'safetyBenefit',
          'verificationNeeded',
        ],
      },
    },
    slideDrafts: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          slideNumber: { type: Type.INTEGER },
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
          speakerNotes: { type: Type.STRING },
          visualType: { type: Type.STRING },
        },
        required: ['slideNumber', 'title', 'subtitle', 'bullets', 'speakerNotes', 'visualType'],
      },
    },
  },
  required: [
    'plainTitle',
    'everydayAnalogy',
    'plainSummary',
    'makerSummary',
    'deepResearchSummary',
    'plainSteps',
    'equations',
    'patentStatus',
    'verifiedPatentIds',
    'patentImprovements',
    'verifiedFacts',
    'missingPieces',
    'crossReferences',
    'slideDrafts',
  ],
};

const VISUAL_BLUEPRINT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    blueprint3d: {
      type: Type.OBJECT,
      properties: {
        modelFidelity: { type: Type.STRING },
        modelKind: { type: Type.STRING },
        modelDisclaimer: { type: Type.STRING },
        reconstructedFromSheet: { type: Type.STRING },
        matchingSummary: { type: Type.STRING },
        mathSurface: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            xLabel: { type: Type.STRING },
            xVar: { type: Type.STRING },
            xRange: { type: Type.ARRAY, items: { type: Type.NUMBER } },
            yLabel: { type: Type.STRING },
            yVar: { type: Type.STRING },
            yRange: { type: Type.ARRAY, items: { type: Type.NUMBER } },
            zLabel: { type: Type.STRING },
            evaluableFormula: { type: Type.STRING },
            safeThresholdZ: { type: Type.NUMBER },
            thresholdLabel: { type: Type.STRING },
            missingZoneDescription: { type: Type.STRING },
          },
          required: [
            'title',
            'xLabel',
            'xVar',
            'xRange',
            'yLabel',
            'yVar',
            'yRange',
            'zLabel',
            'evaluableFormula',
          ],
        },
        parts: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              plainLabel: { type: Type.STRING },
              plainRole: { type: Type.STRING },
              shape: { type: Type.STRING },
              dimensions: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              position: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              rotation: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              explodeOffset: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              materialStyle: { type: Type.STRING },
              colorHex: { type: Type.STRING },
              isMissingPiece: { type: Type.BOOLEAN },
              calloutNumber: { type: Type.INTEGER },
              patentRefNumeral: { type: Type.STRING },
              assemblyGroup: { type: Type.STRING },
              parentPartId: { type: Type.STRING },
              jointType: { type: Type.STRING },
              detailNote: { type: Type.STRING },
              profile2d: {
                type: Type.ARRAY,
                items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              },
              extrudeAxis: { type: Type.STRING },
              latheProfile: {
                type: Type.ARRAY,
                items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              },
              tubePath: {
                type: Type.ARRAY,
                items: { type: Type.ARRAY, items: { type: Type.NUMBER } },
              },
              tubeRadius: { type: Type.NUMBER },
              mirrorX: { type: Type.BOOLEAN },
              radialCount: { type: Type.INTEGER },
              radialRadius: { type: Type.NUMBER },
            },
            required: [
              'id',
              'plainLabel',
              'plainRole',
              'shape',
              'dimensions',
              'position',
              'rotation',
              'explodeOffset',
              'materialStyle',
              'colorHex',
              'isMissingPiece',
            ],
          },
        },
        flowPaths: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              fromPartId: { type: Type.STRING },
              toPartId: { type: Type.STRING },
              label: { type: Type.STRING },
              colorHex: { type: Type.STRING },
            },
            required: ['fromPartId', 'toPartId', 'label', 'colorHex'],
          },
        },
      },
      required: ['modelFidelity', 'modelDisclaimer', 'parts', 'flowPaths'],
    },
  },
  required: ['blueprint3d'],
};

function normalizePatentId(raw: string): string {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/^(PATENT|NO\.?|PUB\.?|APP\.?)\s*/i, '')
    .replace(/[\s,/\-_.]+/g, '')
    .trim();
  // Standard international patent number pattern: 2-letter country/office code + digits + optional kind code
  if (/^[A-Z]{2}\d{5,14}[A-Z]?\d?$/.test(cleaned)) {
    return cleaned;
  }
  return '';
}

function collectVerifiedPatentIds(verifiedPatentIds: string[], citations: any[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of verifiedPatentIds || []) {
    const norm = normalizePatentId(raw);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }

  // Also check if any grounded citation is a direct Google Patents link
  for (const cit of citations || []) {
    const url = String(cit?.url || '');
    const m = url.match(/patents\.google\.com\/patent\/([A-Za-z]{2}[A-Za-z0-9]+)/i);
    if (m?.[1]) {
      const norm = normalizePatentId(m[1]);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        out.push(norm);
      }
    }
  }

  return out.slice(0, 3);
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchSinglePatentDrawings(patentId: string): Promise<{
  patentId: string;
  patentTitle: string;
  abstractText: string;
  assignee: string;
  patentUrl: string;
  pdfUrl: string;
  sheets: Array<{ sheetNumber: number; label: string; imageUrl: string; proxyUrl: string }>;
} | null> {
  const candidatesToTry = [patentId];
  const withoutKind = patentId.replace(/[A-Z]\d?$/, '');
  if (withoutKind !== patentId && withoutKind.length >= 7) {
    candidatesToTry.push(withoutKind);
  }

  for (const pid of candidatesToTry) {
    const patentUrl = `https://patents.google.com/patent/${pid}/en`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const resp = await fetch(patentUrl, {
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; SafetyPatternExplorer/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      if (!resp.ok) continue;
      const html = await resp.text();

      const resolvedUrl = resp.url || patentUrl;
      const urlPidMatch = resolvedUrl.match(/patents\.google\.com\/patent\/([A-Za-z]{2}[A-Za-z0-9]+)/i);
      const canonicalPid = urlPidMatch?.[1] ? urlPidMatch[1].toUpperCase() : pid;

      const titleMatch = html.match(/<meta[^>]+name="DC\.title"[^>]+content="([^"]+)"/i);
      const patentTitle = titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : canonicalPid;

      const descMatch = html.match(/<meta[^>]+name="DC\.description"[^>]+content="([^"]+)"/i);
      const abstractText = descMatch?.[1]
        ? decodeHtmlEntities(descMatch[1]).slice(0, 320)
        : '';

      const assigneeMatch = html.match(/<dd[^>]+itemprop="assigneeOriginal"[^>]*>([^<]+)<\/dd>/i);
      const assignee = assigneeMatch?.[1] ? decodeHtmlEntities(assigneeMatch[1]) : '';

      const pdfMatch = html.match(
        /https:\/\/patentimages\.storage\.googleapis\.com\/[^"'\s<>]+?\.pdf/i,
      );
      const pdfUrl = pdfMatch?.[0] || '';

      // Extract full-resolution official drawing sheet URLs first
      const fullMatches = Array.from(
        html.matchAll(
          /itemprop="full"[^>]+content="(https:\/\/patentimages\.storage\.googleapis\.com\/[^"]+?\.(?:png|jpg|jpeg))"/gi,
        ),
      ).map((m) => m[1]);

      const rawImages =
        fullMatches.length > 0
          ? fullMatches
          : Array.from(
              html.matchAll(
                /https:\/\/patentimages\.storage\.googleapis\.com\/[^"'\s<>]+?\.(?:png|jpg|jpeg)/gi,
              ),
            ).map((m) => m[0]);

      const uniqueUrls: string[] = [];
      const seenUrl = new Set<string>();
      for (const u of rawImages) {
        if (!seenUrl.has(u)) {
          seenUrl.add(u);
          uniqueUrls.push(u);
        }
      }

      const sheets = uniqueUrls.slice(0, 16).map((imageUrl, idx) => ({
        sheetNumber: idx + 1,
        label: `Sheet ${idx + 1}`,
        imageUrl,
        proxyUrl: `/api/safety/research/patent-image?url=${encodeURIComponent(imageUrl)}`,
      }));

      return {
        patentId: canonicalPid,
        patentTitle,
        abstractText,
        assignee,
        patentUrl: resolvedUrl,
        pdfUrl,
        sheets,
      };
    } catch {
      // Try fallback candidate or skip gracefully
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchOriginalPatentDrawings(verifiedPatentIds: string[], citations: any[]) {
  const ids = collectVerifiedPatentIds(verifiedPatentIds, citations);
  if (ids.length === 0) return [];
  const settled = await Promise.allSettled(ids.map((pid) => fetchSinglePatentDrawings(pid)));
  return settled
    .filter(
      (r): r is PromiseFulfilledResult<NonNullable<Awaited<ReturnType<typeof fetchSinglePatentDrawings>>>> =>
        r.status === 'fulfilled' && Boolean(r.value),
    )
    .map((r) => r.value);
}

async function runGroundedSearch(
  ai: GoogleGenAI,
  candidate: any,
  query: string,
  sourceTypes: string[],
  filters: any = {},
) {
  const filterSummary = describeSearchFilters(filters);
  const deepPrompt = `
You are an investigative defence & engineering research analyst and plain-language technical communicator.
STRICT SENSITIVITY RULE: Operate strictly on publicly released records (Public / Unclassified up to Official Sensitive public summaries; NEVER fabricate or attempt to bypass restricted/classified data).
STRICT NO-FABRICATED-PATENTS RULE: Check whether a real patent number exists in public patent records for this product/mechanism. If NO patent exists (e.g., it is an open journal model, public standard, or non-patented commercial product), explicitly state "NO VERIFIED PATENT FOUND" and NEVER invent a patent number!

Research this capability/engineering pattern concisely using Google Search:
Title: ${candidate.plainTitle}
Domain: ${candidate.category}
Initial Hook: ${candidate.oneLineHook}
Initial Analogy: ${candidate.everydayAnalogy}
User Query Context: ${query}
Sources to prioritize: ${sourceTypes.join(', ')}
Precision Scope:
${filterSummary}

Gather real public patent filings (only if they genuinely exist), defence/engineering standards (DEF STAN, STANAG, NFPA, OSHA, ISO, UL, NIST), and academic findings, plus where public documentation stops (omitted parameters, redactions, or unverified claims) and practical engineering weaknesses that could be improved upon. Keep notes crisp and under 500 words.
`.trim();

  const groundedRes = await generateWithRetry(ai, {
    model: MODEL_ID,
    contents: deepPrompt,
    config: {
      tools: [{ googleSearch: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const citations = extractGroundingCitations(groundedRes);
  const mergedCitations = [...(candidate.citations ?? []), ...citations]
    .filter((c, i, arr) => c?.url && arr.findIndex((x) => x.url === c.url) === i)
    .slice(0, 20);

  return {
    groundedNotes: groundedRes.text || '',
    mergedCitations,
  };
}

async function synthesizeCoreDossier(
  ai: GoogleGenAI,
  candidate: any,
  groundedNotes: string,
  mergedCitations: any[],
) {
  const corePrompt = `
Based STRICTLY on the grounded research below, produce a plain-language engineering/MOD research dossier, patent verification status, improvements on visible patents & simplified patterns, missing-piece blocker analysis, and 6 slide drafts.

PATTERN: ${candidate.plainTitle} (${candidate.category})
GROUNDED RESEARCH:
${groundedNotes}

CITATIONS:
${JSON.stringify(mergedCitations)}

INSTRUCTIONS:
1. STRICT NO-FABRICATED-PATENTS RULE:
   - Only include exact patent numbers explicitly confirmed in GROUNDED RESEARCH or CITATIONS inside 'verifiedPatentIds'.
   - If this product or method does NOT have a real patent filing, set 'verifiedPatentIds' to [] and 'patentStatus' to "No Patent Found (Non-Patent Product / Standard / Paper)" — NEVER make up a patent!
   - If real patent numbers exist, set 'patentStatus' to "Verified Public Patent Found".
2. IMPROVEMENTS ON VISIBLE PATENTS & SIMPLIFIED PATTERNS ('patentImprovements'):
   - Provide 2 to 4 concrete, plain-language engineering, operational, or safety improvements building directly on the real patents we can see (or on the simplified mechanism if non-patent).
   - Reference the exact verified patent ID (or simplified real-world mechanism) in 'basedOn' — never cite a fake patent!
   - Explain 'currentLimitation', 'proposedImprovement' (in simple everyday words), 'safetyBenefit' (operational/capability or safety value for an MOD team), and 'verificationNeeded' (what real-world testing or trial is still required).
3. Reading levels:
   - plainSummary: 2 crisp paragraphs at an accessible everyday reading level.
   - makerSummary: Practical materials, sensors/mechanics, physical forces, triggers, and real-world constraints.
   - deepResearchSummary: Verified patent claims (if any), governing equations, test standards, failure modes, and literature context.
4. plainSteps: 4 to 5 clear sequential physical or signal/processing steps.
5. equations: Whenever the source material (especially non-patent journal papers, signal/navigation/radar/thermal/structural models, or physical laws) explains the mechanism with equations or quantitative rules, extract 1 to 2 governing equations!
   - Translate every equation into everyday English ('everydayExplanation' + 'whyItMatters').
   - Provide clean ASCII 'evaluableFormula' using only variable symbols, numbers, +, -, *, /, ^, (), sqrt(), exp(), ln(), log(), abs(), pi (e.g. "k * A * (T1 - T2) / d").
   - Flag any omitted/empirical constant with 'isMissingConstant: true' and explain what the paper withheld in 'missingConstantWarning'.
   - Provide sensible slider ranges ('defaultValue', 'minValue', 'maxValue') for each variable.
6. missingPieces: Mark unknown/withheld specs honestly. blockerType must be one of: 'Omitted Parameter' | 'Redacted / Official Sensitive Boundary' | 'Paywall / Restricted' | 'Unverified Claim'.
7. slideDrafts: 5 to 6 crisp PowerPoint slides in plain English (each bullet <= 12 words; visualType strictly in 'none' | 'patent_drawing' | '3d_snapshots' covering: Slide 1 Executive Overview, Slide 2 Original Patent Drawing & Mechanism ('patent_drawing' if verified patent exists else 'none'), Slide 3 3D Structural Breakdown ('3d_snapshots'), Slide 4 Open Gaps & Improvements ('none'), Slide 5 Verified Public Facts & Citations ('none')).
`.trim();

  const res = await generateWithRetry(ai, {
    model: MODEL_ID,
    contents: corePrompt,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: CORE_DOSSIER_SCHEMA,
    },
  });
  const parsed = JSON.parse((res.text ?? '{}').trim());
  const cleanIds = Array.isArray(parsed.verifiedPatentIds)
    ? parsed.verifiedPatentIds
        .map((id: any) => String(id || '').trim())
        .filter((id: string) => id.length >= 4 && !/none|n\/a|unknown|fabricated/i.test(id))
    : [];
  return {
    ...parsed,
    verifiedPatentIds: cleanIds,
    patentStatus:
      cleanIds.length > 0
        ? 'Verified Public Patent Found'
        : 'No Patent Found (Non-Patent Product / Standard / Paper)',
  };
}

async function fetchPatentImagesForVision(
  sheetUrls: string[],
): Promise<Array<{ inlineData: { mimeType: string; data: string } }>> {
  const validUrls = (Array.isArray(sheetUrls) ? sheetUrls : [])
    .map((u) => String(u || '').trim())
    .filter((u) => {
      try {
        const parsed = new URL(u);
        return (
          parsed.protocol === 'https:' &&
          parsed.hostname === 'patentimages.storage.googleapis.com'
        );
      } catch {
        return false;
      }
    })
    .slice(0, 3);

  if (validUrls.length === 0) return [];

  const settled = await Promise.allSettled(
    validUrls.map(async (u) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      try {
        const resp = await fetch(u, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SafetyPatternExplorer/1.0)' },
        });
        if (!resp.ok) return null;
        const mimeType = (resp.headers.get('content-type') || 'image/png').split(';')[0].trim();
        if (!mimeType.startsWith('image/')) return null;
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.byteLength === 0 || buf.byteLength > 4 * 1024 * 1024) return null;
        return {
          inlineData: {
            mimeType,
            data: buf.toString('base64'),
          },
        };
      } finally {
        clearTimeout(timer);
      }
    }),
  );

  return settled
    .filter(
      (
        r,
      ): r is PromiseFulfilledResult<{ inlineData: { mimeType: string; data: string } } | null> =>
        r.status === 'fulfilled' && Boolean(r.value),
    )
    .map((r) => r.value!);
}

async function synthesizeVisualBlueprints(
  ai: GoogleGenAI,
  candidate: any,
  groundedNotes: string,
  missingPiecesHint: any[] = [],
  equationsHint: any[] = [],
  patentSheetUrls: string[] = [],
  focusSheetLabel = '',
) {
  const visionParts = await fetchPatentImagesForVision(patentSheetUrls);
  const hasPatentImages = visionParts.length > 0;

  const visualPrompt = `
You are a senior mechanical CAD design engineer reconstructing an accurate, flush-mated, engineering-grade 3D CAD assembly${
    hasPatentImages
      ? ' DIRECTLY FROM THE ATTACHED OFFICIAL PATENT DRAWING SHEET(S)'
      : ' from the grounded technical specification'
  }.

PATTERN TITLE: ${candidate.plainTitle}
HOOK: ${candidate.oneLineHook}
ANALOGY: ${candidate.everydayAnalogy}
RESEARCH SUMMARY: ${String(groundedNotes || '').slice(0, 2400)}
MISSING PIECES: ${JSON.stringify(missingPiecesHint).slice(0, 750)}
EQUATIONS: ${JSON.stringify(equationsHint).slice(0, 900)}
${focusSheetLabel ? `TARGET PATENT SHEET FOCUS: ${focusSheetLabel}` : ''}

${
  hasPatentImages
    ? `CRITICAL VISION-GROUNDED PATENT RECONSTRUCTION PROTOCOL (${visionParts.length} official patent plate(s) attached):
1. STUDY THE ATTACHED PATENT DRAWING(S) FIRST before choosing any shapes or coordinates!
   - Match the EXACT overall silhouette, proportions (width : height : depth), orientation, symmetry axis, and structural connections visible in the drawing.
   - Read the REAL patent reference numerals printed on the diagram (e.g. "10", "12", "14", "20", "24a") and put each part's exact printed numeral into 'patentRefNumeral' (e.g. "10")!
   - Set 'reconstructedFromSheet' to "${focusSheetLabel || `Official Patent Plate (${visionParts.length} sheet${visionParts.length > 1 ? 's' : ''}) · Vision-Matched`}".
   - Set 'matchingSummary' to a crisp 1-2 sentence explanation of how the 3D CAD assembly matches the patent drawing's silhouette and key reference numerals.
   - Set 'modelFidelity' to "dimension_referenced" and explain in 'modelDisclaimer' that proportions and sub-assemblies are visually reconstructed from the attached official patent plate(s), while omitted internal tolerances remain highlighted in amber.
`
    : `CONCEPTUAL ENGINEERING RECONSTRUCTION PROTOCOL (no official patent drawing sheets available):
1. Reconstruct a realistic, tightly-mated mechanical CAD assembly based strictly on the verified physical architecture in RESEARCH SUMMARY—never scatter disconnected floating blocks!
   - Set 'reconstructedFromSheet' to "Technical Specification (No Patent Plate Attached)".
   - Set 'matchingSummary' to a 1-2 sentence explanation of the mechanical layout.
`
}
PARAMETRIC CAD GEOMETRY RULES (NO BASIC MIX-AND-MATCH PRIMITIVES!):
2. Build 10 to 16 tightly mated, flush-contact CAD parts ('parts', max 18) centered around X=0, Z=0, resting cleanly above the ground plane (lowest bottom face at y = 0.05..0.15, total bounding envelope roughly [-2.8..2.8] in X/Z and [0.05..3.6] in Y):
   - PREFER custom parametric geometry whenever the drawing shows contoured profiles, housings, arms, nozzles, domes, frames, shafts, or curved conduits:
     * 'custom_extrude': MANDATORY — whenever you choose 'custom_extrude', you MUST populate 'profile2d' with 5 to 14 ordered 2D polygon vertices [[x, y], ...] (e.g. [[-1.1,-0.6],[1.1,-0.6],[0.95,0.4],[0.35,0.4],[0.35,0.9],[-0.35,0.9],[-0.35,0.4],[-0.95,0.4]]) + 'extrudeAxis' ('x' | 'y' | 'z', default 'z') + 'dimensions'. Never emit 'custom_extrude' without a non-empty 'profile2d'!
     * 'custom_lathe': MANDATORY — whenever you choose 'custom_lathe', you MUST populate 'latheProfile' with 5 to 12 ordered [[radius, y], ...] pairs with radius >= 0 from bottom y to top y (e.g. [[0,-0.8],[0.55,-0.8],[0.62,-0.5],[0.32,0.1],[0.48,0.65],[0.25,0.8],[0,0.8]]). Never emit 'custom_lathe' without 'latheProfile'!
     * 'custom_tube': MANDATORY — whenever you choose 'custom_tube', you MUST populate 'tubePath' with 3 to 8 3D control points [[x,y,z], ...] + 'tubeRadius' (0.04..0.28). Never emit 'custom_tube' without 'tubePath'!
     * Additional clean industrial CAD shapes: 'gear_wheel', 'slotted_rail', 'bracket_l', 'curved_arch', 'parabolic_dish', 'stepped_shaft', 'hex_bolt', 'cutaway_shell', 'hollow_pipe', 'flanged_collar', 'finned_heatsink', 'layered_panel', 'nozzle_valve', 'spring_coil', 'sensor_module', 'mesh_grid', 'plate', 'box', 'cylinder', 'torus', 'cone', 'sphere'.
   - USE SYMMETRY & ARRAYS to mirror real CAD precision:
     * Set 'mirrorX: true' on any off-center left/right symmetric pair (position.x > 0.15) so the CAD engine builds an exact twin at -x!
     * Set 'radialCount' (3..12) + 'radialRadius' (0.25..2.2) for circular patterns of bolts, fins, blades, legs, or antenna elements around the part center!
3. EXACT FLUSH MATING & ZERO FLOATING PARTS:
   - Every part (except the root base/chassis) MUST physically touch or nest inside its mating 'parentPartId' with accurate contact math!
   - Example: If Base Chassis ('base') has dimensions [2.4, 0.3, 1.6] centered at [0, 0.2, 0], its top face is y = 0.35. A Housing of height 1.0 sitting flush on top MUST be centered at y = 0.35 + 0.5 = 0.85!
   - Populate 'assemblyGroup' (e.g., "Primary Frame", "Drive & Linkage", "Sensor & Optics", "Safety Barrier"), 'parentPartId', and 'jointType' ("base_datum" | "mounted_on" | "coaxial_shaft" | "bolted_flange" | "nested_inside" | "hinged_pivot" | "sliding_fit").
   - Set clean directional 'explodeOffset' vectors pointing outward from the core so the Exploded View separates layers without collisions!
   - Include 1 explicit amber wireframe part ('isMissingPiece: true', 'materialStyle: "wireframe_missing"') positioned precisely where the omitted parameter/internal spec sits in the assembly.
4. COHESIVE INDUSTRIAL PALETTE & MATERIALS:
   - Use realistic engineering finishes ('metal' | 'polymer' | 'glass' | 'ceramic' | 'safety_accent' | 'wireframe_missing') and a disciplined neutral + technical accent palette ('#334155', '#475569', '#64748b', '#94a3b8', '#cbd5e1', '#1e3a5f', '#2563eb', '#0284c7', '#059669', '#d97706'). Do NOT use garish rainbow colors.
5. MODEL KIND & MATH SURFACE:
   - Set 'modelKind' to 'hardware_cad' for physical apparatus, 'hybrid' if it has both physical apparatus and governing equations, or 'math_surface' if purely equation-driven without physical hardware.
   - Populate 'mathSurface' whenever equations exist or 'modelKind' is 'math_surface' or 'hybrid'.
`.trim();

  const contentsPayload: any = hasPatentImages
    ? [...visionParts, { text: visualPrompt }]
    : visualPrompt;

  const res = await generateWithRetry(ai, {
    model: MODEL_ID,
    contents: contentsPayload,
    config: {
      thinkingConfig: {
        thinkingLevel: hasPatentImages ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
      },
      responseMimeType: 'application/json',
      responseSchema: VISUAL_BLUEPRINT_SCHEMA,
    },
  });

  const parsed = JSON.parse((res.text ?? '{}').trim());
  if (parsed?.blueprint3d && Array.isArray(parsed.blueprint3d.parts)) {
    parsed.blueprint3d.parts = parsed.blueprint3d.parts.slice(0, 20).map((p: any, idx: number) => ({
      ...p,
      calloutNumber: typeof p.calloutNumber === 'number' ? p.calloutNumber : idx + 1,
      profile2d: Array.isArray(p.profile2d) ? p.profile2d.slice(0, 24) : undefined,
      latheProfile: Array.isArray(p.latheProfile) ? p.latheProfile.slice(0, 24) : undefined,
      tubePath: Array.isArray(p.tubePath) ? p.tubePath.slice(0, 16) : undefined,
    }));
  }
  return parsed;
}

// Strict allowlisted proxy for official Google Patents drawing sheet images (avoids browser CORS issues & enables PPTX embedding)
safetyRouter.get('/research/patent-image', async (req: Request, res: Response) => {
  try {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing image url parameter.' });
      return;
    }
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid image URL.' });
      return;
    }
    if (
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.hostname !== 'patentimages.storage.googleapis.com'
    ) {
      res.status(403).json({ error: 'Only official patentimages.storage.googleapis.com URLs are permitted.' });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const upstream = await fetch(parsedUrl.toString(), {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SafetyPatternExplorer/1.0)' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'Upstream patent image unavailable.' });
        return;
      }
      const contentType = upstream.headers.get('content-type') || 'image/png';
      if (!contentType.startsWith('image/')) {
        res.status(415).json({ error: 'Upstream response is not an image.' });
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.byteLength > 10 * 1024 * 1024) {
        res.status(413).json({ error: 'Patent image exceeds size limit.' });
        return;
      }
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buf);
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Fast Stage 2A: Grounded Plain-Language Dossier + Official Original Patent Drawings + Gaps + Slides
safetyRouter.post('/research/analyze-core', async (req: Request, res: Response) => {
  try {
    const {
      candidate,
      query = '',
      categories = [],
      sourceTypes = ['Patents', 'Open Journals', 'Public Gov Filings', 'Standards & Defence Pubs'],
      sensitivityCap = 'OFFICIAL_SENSITIVE_MAX',
      filters = {},
    } = req.body ?? {};

    if (!candidate?.plainTitle) {
      res.status(400).json({ error: 'A valid pattern candidate is required for deep analysis.' });
      return;
    }

    const ai = getAiClient();
    const { groundedNotes, mergedCitations } = await runGroundedSearch(
      ai,
      candidate,
      query,
      sourceTypes,
      filters,
    );
    const coreParsed = await synthesizeCoreDossier(
      ai,
      candidate,
      groundedNotes,
      mergedCitations,
    );

    const combinedVerifiedIds = Array.from(
      new Set([
        ...(Array.isArray(coreParsed.verifiedPatentIds) ? coreParsed.verifiedPatentIds : []),
        ...(Array.isArray(candidate.verifiedPatentIds) ? candidate.verifiedPatentIds : []),
      ]),
    );
    const originalPatentDrawings = await fetchOriginalPatentDrawings(
      combinedVerifiedIds,
      mergedCitations,
    );

    // If direct patent links in citations yielded verified patents, reflect them honestly
    const finalPatentIds = Array.from(
      new Set([
        ...combinedVerifiedIds,
        ...originalPatentDrawings.map((d) => d.patentId),
      ]),
    );

    res.json({
      ...coreParsed,
      verifiedPatentIds: finalPatentIds,
      patentStatus:
        finalPatentIds.length > 0
          ? 'Verified Public Patent Found'
          : 'No Patent Found (Non-Patent Product / Standard / Paper)',
      originalPatentDrawings,
      groundedNotes,
      citations: mergedCitations,
      sensitivityCap,
      categories,
      sourceTypes,
      query,
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Fast Stage 2B: Vision-Grounded 3D Studio Assembly / Math Surface Blueprint
safetyRouter.post('/research/render-visuals', async (req: Request, res: Response) => {
  try {
    const {
      candidate,
      groundedNotes = '',
      missingPieces = [],
      equations = [],
      patentSheetUrls = [],
      focusSheetLabel = '',
    } = req.body ?? {};
    if (!candidate?.plainTitle) {
      res.status(400).json({ error: 'A valid pattern candidate is required for 3D rendering.' });
      return;
    }

    const ai = getAiClient();
    const visuals = await synthesizeVisualBlueprints(
      ai,
      candidate,
      groundedNotes,
      missingPieces,
      equations,
      Array.isArray(patentSheetUrls) ? patentSheetUrls : [],
      String(focusSheetLabel || '').trim(),
    );
    res.json(visuals);
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Combined Stage 2 Endpoint (parallel synthesis after grounding)
safetyRouter.post('/research/analyze-pattern', async (req: Request, res: Response) => {
  try {
    const {
      candidate,
      query = '',
      categories = [],
      sourceTypes = ['Patents', 'Open Journals', 'Public Gov Filings', 'Standards & Defence Pubs'],
      sensitivityCap = 'OFFICIAL_SENSITIVE_MAX',
      filters = {},
    } = req.body ?? {};

    if (!candidate?.plainTitle) {
      res.status(400).json({ error: 'A valid pattern candidate is required for deep analysis.' });
      return;
    }

    const ai = getAiClient();
    const { groundedNotes, mergedCitations } = await runGroundedSearch(
      ai,
      candidate,
      query,
      sourceTypes,
      filters,
    );

    const [coreParsed, visualsParsed] = await Promise.all([
      synthesizeCoreDossier(ai, candidate, groundedNotes, mergedCitations),
      synthesizeVisualBlueprints(ai, candidate, groundedNotes, []),
    ]);

    const originalPatentDrawings = await fetchOriginalPatentDrawings(
      coreParsed.verifiedPatentIds || [],
      mergedCitations,
    );

    res.json({
      ...coreParsed,
      ...visualsParsed,
      originalPatentDrawings,
      citations: mergedCitations,
      sensitivityCap,
      categories,
      sourceTypes,
      query,
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Optional deep URL inspection for public patent/paper links
safetyRouter.post('/research/deepen-url', async (req: Request, res: Response) => {
  try {
    const { url, question } = req.body ?? {};
    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'A valid public URL is required.' });
      return;
    }

    const ai = getAiClient();
    const response = await generateWithRetry(ai, {
      model: MODEL_ID,
      contents: `Read this public patent or research page (${url}) and explain in plain everyday English what concrete mechanism it reveals and what critical details or tolerances appear to be omitted. Question: ${question || 'What is confirmed and what is missing?'}`,
      config: {
        tools: [{ urlContext: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    res.json({ analysis: response.text ?? 'No readable public summary extracted from this URL.' });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Stage 4: Autonomous Morning Intelligence Desk — 4-Pool Parallel Global Internet Sweep per Channel
safetyRouter.post('/research/daily-briefing', async (req: Request, res: Response) => {
  try {
    const {
      channelId = '',
      channelName = '',
      dailyCategories = [],
      organizationRole = 'Dstl / Defence R&D Analyst',
      focusKeywords = '',
      regionScope = 'global',
      sourceFocus = 'all',
      sourcePools,
      sensitivityCap = 'OFFICIAL_SENSITIVE_MAX',
      gappedPatterns = [],
      excludeTitles = [],
      excludeUrls = [],
      isLoadMore = false,
    } = req.body ?? {};

    if (!Array.isArray(dailyCategories) || dailyCategories.length === 0) {
      res.status(400).json({ error: 'Select at least one research domain to monitor daily.' });
      return;
    }

    const activePools = normalizePoolIds(sourcePools);
    const todayIso = new Date().toISOString().slice(0, 10);
    const ai = getAiClient();
    const filterSummary = describeSearchFilters({
      recencyWindow: '30d',
      regionScope,
      researchDepth: sourceFocus,
      targetReadiness: 'all',
    });

    const formattedGaps = (Array.isArray(gappedPatterns) ? gappedPatterns : [])
      .slice(0, 10)
      .map(
        (g: any, idx: number) =>
          `${idx + 1}. Pattern: "${String(g.patternTitle || '').slice(0, 120)}" | Missing Piece: "${String(g.missingPieceTitle || '').slice(0, 120)}" (${String(g.blockerType || 'Omitted Parameter')}) — Gap: ${String(g.whatIsMissing || '').slice(0, 200)}`,
      )
      .join('\n');

    const cleanExcludeTitles = (Array.isArray(excludeTitles) ? excludeTitles : [])
      .map((t: any) => String(t || '').trim())
      .filter(Boolean)
      .slice(0, 40);
    const cleanExcludeUrls = (Array.isArray(excludeUrls) ? excludeUrls : [])
      .map((u: any) => String(u || '').trim())
      .filter(Boolean)
      .slice(0, 40);

    const perPoolTarget = isLoadMore
      ? Math.max(3, Math.ceil(10 / activePools.length))
      : Math.max(4, Math.ceil(18 / activePools.length));
    const totalTargetRange = isLoadMore ? '8 to 12' : '12 to 20';

    const exclusionClause =
      cleanExcludeTitles.length > 0
        ? `\nALREADY IN BRIEFING (DO NOT REPEAT — FIND NEW GLOBAL DEVELOPMENTS):\n- Titles: ${cleanExcludeTitles.join(' | ')}\n- URLs: ${cleanExcludeUrls.slice(0, 15).join(' | ')}`
        : '';

    const { combinedNotes, mergedCitations, poolWarnings } = await runParallelGlobalSweep(
      ai,
      activePools,
      (_poolId, spec) => `
You are an autonomous MOD & engineering Morning Intelligence Desk agent running on ${todayIso}.
ASSIGNED GLOBAL POOL: ${spec.label}
POOL DIRECTIVE: ${spec.searchDirective}
STRICT SENSITIVITY RULE: Only search publicly released open records (never classified or above Official Sensitive).
CRITICAL NO-FABRICATED-PATENTS RULE: Only list verified patent numbers explicitly seen in search results; otherwise leave verifiedPatentIds empty ([]).

BRIEFING CHANNEL MISSION:
- Channel: ${String(channelName || 'MOD Daily Watch').slice(0, 100)}
- MOD / Organisational Role: ${String(organizationRole || 'Dstl / Defence R&D Analyst').slice(0, 160)}
- Chosen Daily Domains: ${dailyCategories.join(', ')}
- Standing Watch Keywords: ${String(focusKeywords || 'None specified').slice(0, 300)}
- Sensitivity Ceiling: ${sensitivityCap === 'PUBLIC_UNCLASSIFIED' ? 'Strictly Public / Unclassified Only' : 'Public & Open Releases up to Official Sensitive Ceiling'}
${filterSummary}${exclusionClause}

USER'S OPEN PATTERN GAPS TO CROSS-CHECK:
${formattedGaps || 'No specific saved pattern gaps logged yet.'}

TASKS:
1. Find ${perPoolTarget} distinct, recent global developments specifically from the "${spec.label}" pool relevant to this channel's domains and MOD role.
2. Check if any finding helps clarify or cross-reference the open pattern gaps above.
3. For each item note: plain-English title, domain, source badge, priority ('Immediate Review' | 'Monitor' | 'Background'), exact verified patent IDs ONLY if explicitly found (else NONE), published/updated date hint, operational hook, recommended next action for the team, everyday analogy, likely withheld gap, and real URL.
`.trim(),
    );

    const structuredRes = await generateWithRetry(ai, {
      model: MODEL_ID,
      contents: `Synthesize and deduplicate these 4-pool global web sweep findings into a prioritized Morning Intelligence Briefing JSON with ${totalTargetRange} distinct newDevelopments across ALL pools present in FINDINGS.\n\nCRITICAL RULES:\n1. Tag every item's 'sourcePool' accurately ("Global Patents" | "Academic & Preprints" | "Defence & Gov" | "Industry & News").\n2. NEVER repeat any excluded title: ${cleanExcludeTitles.join(' | ') || 'None'}.\n3. Only put verified patent IDs explicitly found in FINDINGS into verifiedPatentIds; otherwise [].\n4. Only cite URLs from AVAILABLE_CITATIONS or grounded findings.\n\nTODAY: ${todayIso}\nCHANNEL: ${channelName || 'MOD Daily Watch'}\nROLE: ${organizationRole}\nDOMAINS: ${dailyCategories.join(', ')}\nUSER GAPPED PATTERNS:\n${formattedGaps || 'None'}\n\nFINDINGS:\n${combinedNotes}\n\nAVAILABLE_CITATIONS:\n${JSON.stringify(mergedCitations)}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveBrief: { type: Type.STRING },
            gapFillAlerts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  gapPatternTitle: { type: Type.STRING },
                  missingPieceTitle: { type: Type.STRING },
                  statusTag: { type: Type.STRING },
                  whatChangedOrUpdated: { type: Type.STRING },
                  howItHelpsYourGap: { type: Type.STRING },
                  organizationUsefulness: { type: Type.STRING },
                  sourceTitle: { type: Type.STRING },
                  sourceUrl: { type: Type.STRING },
                },
                required: [
                  'gapPatternTitle',
                  'missingPieceTitle',
                  'statusTag',
                  'whatChangedOrUpdated',
                  'howItHelpsYourGap',
                  'organizationUsefulness',
                  'sourceTitle',
                  'sourceUrl',
                ],
              },
            },
            newDevelopments: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  plainTitle: { type: Type.STRING },
                  category: { type: Type.STRING },
                  sourceBadge: { type: Type.STRING },
                  sourcePool: { type: Type.STRING },
                  priority: { type: Type.STRING },
                  actionSummary: { type: Type.STRING },
                  patentStatus: { type: Type.STRING },
                  verifiedPatentIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  publishedOrUpdatedHint: { type: Type.STRING },
                  oneLineHook: { type: Type.STRING },
                  whyUsefulForSafetyRole: { type: Type.STRING },
                  everydayAnalogy: { type: Type.STRING },
                  keyBlockerHint: { type: Type.STRING },
                  sourceUrl: { type: Type.STRING },
                },
                required: [
                  'id',
                  'plainTitle',
                  'category',
                  'sourceBadge',
                  'sourcePool',
                  'priority',
                  'actionSummary',
                  'patentStatus',
                  'verifiedPatentIds',
                  'publishedOrUpdatedHint',
                  'oneLineHook',
                  'whyUsefulForSafetyRole',
                  'everydayAnalogy',
                  'keyBlockerHint',
                  'sourceUrl',
                ],
              },
            },
          },
          required: ['executiveBrief', 'gapFillAlerts', 'newDevelopments'],
        },
      },
    });

    const parsed = JSON.parse((structuredRes.text ?? '{}').trim());
    const allowedStatus = new Set([
      'Partial Gap Closure',
      'New Cross-Reference',
      'Still Restricted',
      'Standard Update',
    ]);
    const allowedPriorities = new Set(['Immediate Review', 'Monitor', 'Background']);

    const normalizedGapAlerts = (Array.isArray(parsed.gapFillAlerts) ? parsed.gapFillAlerts : [])
      .slice(0, 18)
      .map((a: any) => ({
        gapPatternTitle: String(a.gapPatternTitle || 'Saved Pattern'),
        missingPieceTitle: String(a.missingPieceTitle || 'Documented Gap'),
        statusTag: allowedStatus.has(a.statusTag) ? a.statusTag : 'New Cross-Reference',
        whatChangedOrUpdated: String(a.whatChangedOrUpdated || ''),
        howItHelpsYourGap: String(a.howItHelpsYourGap || ''),
        organizationUsefulness: String(a.organizationUsefulness || ''),
        sourceTitle: String(a.sourceTitle || 'Public Record'),
        sourceUrl: String(a.sourceUrl || mergedCitations[0]?.url || ''),
      }));

    const excludedKeys = new Set(cleanExcludeTitles.map(normalizeTitleKey));
    const seenKeys = new Set<string>();
    const poolCoverageCounts: Record<string, number> = {};

    const normalizedDevelopments = (
      Array.isArray(parsed.newDevelopments) ? parsed.newDevelopments : []
    )
      .map((d: any, idx: number) => {
        const cleanIds = Array.isArray(d.verifiedPatentIds)
          ? d.verifiedPatentIds
              .map((id: any) => String(id || '').trim())
              .filter((id: string) => id.length >= 4 && !/none|n\/a|unknown|fabricated/i.test(id))
          : [];
        const rawPriority = String(d.priority || 'Monitor');
        const poolLabel = normalizePoolLabel(
          d.sourcePool || d.sourceBadge,
          GLOBAL_POOL_SPECS[activePools[idx % activePools.length]].label,
        );
        return {
          id: String(d.id || `daily_dev_${Date.now()}_${idx}`),
          plainTitle: String(d.plainTitle || 'Research Intelligence Update'),
          category: String(d.category || dailyCategories[0] || 'MOD Research'),
          sourceBadge: String(d.sourceBadge || 'Public Update'),
          sourcePool: poolLabel,
          priority: allowedPriorities.has(rawPriority) ? rawPriority : 'Monitor',
          actionSummary: String(
            d.actionSummary ||
              d.whyUsefulForSafetyRole ||
              'Review public source for relevance to team baseline.',
          ),
          verifiedPatentIds: cleanIds,
          patentStatus:
            cleanIds.length > 0
              ? 'Verified Public Patent Found'
              : 'No Patent Found (Non-Patent Product / Standard / Paper)',
          publishedOrUpdatedHint: String(d.publishedOrUpdatedHint || `Checked ${todayIso}`),
          oneLineHook: String(d.oneLineHook || ''),
          whyUsefulForSafetyRole: String(d.whyUsefulForSafetyRole || ''),
          everydayAnalogy: String(d.everydayAnalogy || ''),
          keyBlockerHint: String(d.keyBlockerHint || 'Inspect full dossier for omitted parameters.'),
          sourceUrl: String(d.sourceUrl || mergedCitations[0]?.url || ''),
        };
      })
      .filter((d: any) => {
        const key = normalizeTitleKey(d.plainTitle);
        if (!key || excludedKeys.has(key) || seenKeys.has(key)) return false;
        seenKeys.add(key);
        poolCoverageCounts[d.sourcePool] = (poolCoverageCounts[d.sourcePool] || 0) + 1;
        return true;
      })
      .slice(0, 22);

    res.json({
      channelId: String(channelId || '').slice(0, 128),
      channelName: String(channelName || '').slice(0, 100),
      runDate: todayIso,
      organizationRole: String(organizationRole || 'Dstl / Defence R&D Analyst').slice(0, 160),
      categoriesSearched: dailyCategories.slice(0, 12),
      sourcePoolsUsed: activePools,
      poolCoverageCounts,
      poolWarnings,
      sensitivityCap,
      executiveBrief:
        String(parsed.executiveBrief || '').trim() ||
        'Daily 4-pool global intelligence sweep completed across your chosen MOD domains.',
      gapFillAlerts: normalizedGapAlerts,
      newDevelopments: normalizedDevelopments,
      citations: mergedCitations,
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

