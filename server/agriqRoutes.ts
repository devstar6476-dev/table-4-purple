import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const agriqRouter = express.Router();

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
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

function getErrorStatus(error: unknown): number {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (typeof status === 'number' && status >= 400 && status < 600) {
      return status;
    }
  }
  return 500;
}

const NASA_TRL_PROMPT_REFERENCE = `Official NASA Technology Readiness Level (TRL 1-9) Scale (https://www.nasa.gov/directorates/somd/space-communications-navigation-program/technology-readiness-levels/):
- TRL 1: Basic principles observed (scientific research beginning)
- TRL 2: Technology concept formulated (practical applications formulated, little/no experimental proof)
- TRL 3: Experimental proof of concept (analytical & lab studies, proof-of-concept model)
- TRL 4: Component and/or breadboard validation in laboratory environment
- TRL 5: Component and/or breadboard validation in relevant/realistic simulated environment
- TRL 6: System/subsystem model or prototype demonstration in relevant environment
- TRL 7: Working prototype demonstration in operational target environment
- TRL 8: Actual system completed, qualified, and ready for commercial integration
- TRL 9: Actual system proven through successful operational/commercial deployment`;

function clampTrlInt(raw: unknown, fallback = 5): number {
  const num = typeof raw === 'number' ? Math.round(raw) : Number(raw);
  return Number.isFinite(num) && num >= 1 && num <= 9 ? Math.round(num) : fallback;
}

agriqRouter.post('/research/device-trl', async (req, res) => {
  try {
    const { equipmentType } = req.body ?? {};
    if (!equipmentType || typeof equipmentType !== 'string' || !equipmentType.trim()) {
      res.status(400).json({ error: 'equipmentType is required.' });
      return;
    }

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Assign an accurate NASA Technology Readiness Level (integer 1 to 9) to the agricultural equipment/device entered by the user: "${equipmentType.trim()}".

${NASA_TRL_PROMPT_REFERENCE}

Rules:
- Conventional commercial farm equipment (e.g., diesel utility tractor, disc mower, combine harvester, seed drill, round baler, slurry tanker) is typically TRL 9 (or TRL 8 if newly released).
- Emerging, autonomous, hydrogen/electric concept, or experimental agritech devices should receive the matching NASA TRL 1–7 based on current industry maturity.
- Format "label" as "TRL X — <Concise Stage Title>" and provide a 1-sentence engineering rationale.`,
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            level: { type: Type.INTEGER },
            label: { type: Type.STRING },
            rationale: { type: Type.STRING },
          },
          required: ['level', 'label', 'rationale'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const level = clampTrlInt(parsed.level, 8);
    res.json({
      equipmentType: equipmentType.trim(),
      level,
      label: typeof parsed.label === 'string' && parsed.label.trim() ? parsed.label.trim() : `TRL ${level}`,
      rationale:
        typeof parsed.rationale === 'string' && parsed.rationale.trim()
          ? parsed.rationale.trim()
          : 'Calibrated against the NASA Technology Readiness Level (1–9) scale.',
    });
  } catch (error) {
    console.error('Device TRL error:', error);
    const message = error instanceof Error ? error.message : 'Failed to assign NASA TRL.';
    res.status(getErrorStatus(error)).json({ error: message });
  }
});

agriqRouter.post('/research/discover', async (req, res) => {
  try {
    const {
      equipmentType,
      focusAreas,
      minYear,
      includePatents,
      includeAcademicJournals,
      customQuery,
    } = req.body ?? {};

    if (!equipmentType || typeof equipmentType !== 'string' || !equipmentType.trim()) {
      res.status(400).json({ error: 'equipmentType is required.' });
      return;
    }

    const ai = getGeminiClient();

    const sourcesRequested = [
      includePatents !== false ? 'agricultural machinery patents (EPO, UKIPO, WIPO, USPTO)' : '',
      includeAcademicJournals !== false
        ? 'peer-reviewed agricultural engineering academic journals (Biosystems Engineering, Computers and Electronics in Agriculture, Journal of Agricultural Engineering)'
        : '',
    ]
      .filter(Boolean)
      .join(' and ');

    const focusText =
      Array.isArray(focusAreas) && focusAreas.length > 0
        ? focusAreas.join(', ')
        : 'precision efficiency, reduced energy/fuel consumption, soil protection, durability, autonomous sensing';

    const searchPrompt = `Find 4 real, recent breakthrough innovations (${minYear || 2021} or newer) from ${sourcesRequested || 'patents and academic journals'} that significantly improve upon conventional "${equipmentType.trim()}" agricultural equipment.
Engineering focus priorities: ${focusText}.
${customQuery ? `Additional researcher query: ${String(customQuery).slice(0, 400)}` : ''}

For each breakthrough found, provide:
- Exact title and real patent publication number or journal/DOI identifier found in search results
- Assignee / university / research institution
- Publication year
- Technical mechanism abstract
- Operational relevance explaining how it improves efficiency, durability, or operating economics over conventional ${equipmentType.trim()}
- Direct source URLs from your search results.`;

    const groundedResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: searchPrompt,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const groundedText = groundedResponse.text ?? '';
    const groundingChunks =
      groundedResponse.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];

    const extractedLinks = groundingChunks
      .map((chunk) => ({
        uri: chunk.web?.uri ?? '',
        title: chunk.web?.title ?? '',
      }))
      .filter((item) => item.uri.startsWith('http'))
      .slice(0, 12);

    const structuredResponse = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Convert the following grounded research report into a clean JSON object containing:
1) "baselineDeviceTrl": NASA TRL (1–9) assessment for the searched baseline device "${equipmentType.trim()}".
2) "candidates": array of up to 4 candidate breakthroughs, each with a calibrated NASA TRL ("trlLevel" integer 1–9, "trlLabel" formatted as "TRL X — <Stage Title>", and 1-sentence "trlRationale").

${NASA_TRL_PROMPT_REFERENCE}

Only use URLs from the provided verified search links list (or empty array if none match a specific item). Never invent fake patent numbers or URLs.

Verified search links:
${JSON.stringify(extractedLinks, null, 2)}

Grounded research report:
${groundedText}`,
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            baselineDeviceTrl: {
              type: Type.OBJECT,
              properties: {
                level: { type: Type.INTEGER },
                label: { type: Type.STRING },
                rationale: { type: Type.STRING },
              },
              required: ['level', 'label', 'rationale'],
            },
            candidates: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  title: { type: Type.STRING },
                  identifier: { type: Type.STRING },
                  sourceType: { type: Type.STRING, enum: ['patent', 'journal'] },
                  publicationYear: { type: Type.STRING },
                  assigneeOrInstitution: { type: Type.STRING },
                  abstract: { type: Type.STRING },
                  operationalRelevance: { type: Type.STRING },
                  keyBreakthrough: { type: Type.STRING },
                  sourceUrls: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  trlLevel: { type: Type.INTEGER },
                  trlLabel: { type: Type.STRING },
                  trlRationale: { type: Type.STRING },
                },
                required: [
                  'id',
                  'title',
                  'identifier',
                  'sourceType',
                  'publicationYear',
                  'assigneeOrInstitution',
                  'abstract',
                  'operationalRelevance',
                  'keyBreakthrough',
                  'sourceUrls',
                  'trlLevel',
                  'trlLabel',
                  'trlRationale',
                ],
              },
            },
          },
          required: ['baselineDeviceTrl', 'candidates'],
        },
      },
    });

    const structured = JSON.parse((structuredResponse.text ?? '{}').trim());
    const rawCandidates = Array.isArray(structured.candidates) ? structured.candidates : [];

    const enrichedCandidates = await Promise.all(
      rawCandidates.map(async (c: Record<string, unknown>) => {
        const level = clampTrlInt(c.trlLevel, 5);
        let hasDiagrams = false;
        let diagramCount = 0;

        try {
          const media = await fetchPatentRegistryMedia(
            typeof c.identifier === 'string' ? c.identifier : undefined,
            c.sourceUrls,
          );
          diagramCount = media.figures.length;
          hasDiagrams = diagramCount > 0;
        } catch {
          // Leave default hasDiagrams=false if patent figure lookup fails
        }

        return {
          ...c,
          hasDiagrams,
          diagramCount,
          trlLevel: level,
          trlLabel: typeof c.trlLabel === 'string' && c.trlLabel.trim() ? c.trlLabel : `TRL ${level}`,
          trlRationale:
            typeof c.trlRationale === 'string' && c.trlRationale.trim()
              ? c.trlRationale
              : 'Assigned per NASA Technology Readiness Level definitions.',
        };
      }),
    );

    const baseTrlRaw = structured.baselineDeviceTrl ?? {};
    const baseLevel = clampTrlInt(baseTrlRaw.level, 9);
    const baselineDeviceTrl = {
      level: baseLevel,
      label:
        typeof baseTrlRaw.label === 'string' && baseTrlRaw.label.trim()
          ? baseTrlRaw.label
          : `TRL ${baseLevel}`,
      rationale:
        typeof baseTrlRaw.rationale === 'string' && baseTrlRaw.rationale.trim()
          ? baseTrlRaw.rationale
          : 'Calibrated against the NASA Technology Readiness Level scale.',
    };

    res.json({
      baselineDeviceTrl,
      candidates: enrichedCandidates,
      groundingLinks: extractedLinks,
    });
  } catch (error) {
    console.error('Discovery error:', error);
    const message = error instanceof Error ? error.message : 'Failed to run grounded patent discovery.';
    res.status(getErrorStatus(error)).json({ error: message });
  }
});

const PATENT_ID_REGEX = /\b([A-Z]{2}\d{5,}[A-Z]?\d*)\b/i;

function normalizePatentToken(raw: string): string | null {
  const compact = raw.replace(/[\s,/-]+/g, '').toUpperCase();
  const match = compact.match(/^([A-Z]{2}\d{5,}[A-Z]?\d*)$/);
  return match ? match[1] : null;
}

async function resolvePatentIdFromInputs(
  patentNumber?: string,
  sourceUrls?: unknown,
): Promise<string | null> {
  if (Array.isArray(sourceUrls)) {
    for (const rawUrl of sourceUrls) {
      if (typeof rawUrl !== 'string' || !rawUrl.startsWith('http')) continue;
      const directMatch = rawUrl.match(/patents\.google\.com\/patent\/([A-Z0-9]+)/i);
      if (directMatch?.[1]) {
        return directMatch[1].toUpperCase();
      }
      if (rawUrl.includes('vertexaisearch.cloud.google.com')) {
        try {
          const redirected = await fetch(rawUrl, {
            method: 'GET',
            redirect: 'follow',
            signal: AbortSignal.timeout(3500),
            headers: { 'User-Agent': 'Mozilla/5.0' },
          });
          const resolvedMatch = redirected.url.match(/patents\.google\.com\/patent\/([A-Z0-9]+)/i);
          if (resolvedMatch?.[1]) {
            return resolvedMatch[1].toUpperCase();
          }
        } catch {
          // Ignore redirect resolution timeout
        }
      }
    }
  }

  if (typeof patentNumber === 'string' && patentNumber.trim()) {
    const normalized = normalizePatentToken(patentNumber.trim());
    if (normalized) return normalized;
    const partial = patentNumber.replace(/[,/]/g, '').match(PATENT_ID_REGEX);
    if (partial?.[1]) return partial[1].toUpperCase();
  }

  return null;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)));
}

function extractPatentSectionText(
  html: string,
  itemprop: 'claims' | 'description',
  maxChars: number,
): string | undefined {
  const sectionRegex = new RegExp(
    `<section[^>]*itemprop=["']${itemprop}["'][^>]*>([\\s\\S]*?)<\\/section>`,
    'i',
  );
  const match = html.match(sectionRegex)?.[1];
  if (!match) return undefined;

  const cleaned = decodeHtmlEntities(
    match
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<h[1-6][^>]*>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr|section|claim)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  if (!cleaned) return undefined;
  return cleaned.length > maxChars ? `${cleaned.slice(0, maxChars)}\n\n[Truncated for preview — open full registry link for complete specification]` : cleaned;
}

function extractMetaTagContent(html: string, metaName: string): string | undefined {
  const escaped = metaName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patternA = new RegExp(
    `<meta[^>]*name=["']${escaped}["'][^>]*content=["']([\\s\\S]*?)["'][^>]*>`,
    'i',
  );
  const patternB = new RegExp(
    `<meta[^>]*content=["']([\\s\\S]*?)["'][^>]*name=["']${escaped}["'][^>]*>`,
    'i',
  );
  const raw = html.match(patternA)?.[1] ?? html.match(patternB)?.[1];
  if (!raw) return undefined;
  const cleaned = decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim();
  return cleaned || undefined;
}

function extractInlineItempropText(html: string, itemprop: string): string | undefined {
  const escaped = itemprop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(
    `<(?:span|dd|h1|div)[^>]*itemprop=["']${escaped}["'][^>]*>([\\s\\S]*?)<\\/(?:span|dd|h1|div)>`,
    'i',
  );
  const raw = html.match(regex)?.[1];
  if (!raw) return undefined;
  const cleaned = decodeHtmlEntities(raw.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || undefined;
}

interface PatentRegistryMedia {
  found: boolean;
  resolvedPatentId: string | null;
  patentPageUrl?: string;
  title?: string;
  abstract?: string;
  assignee?: string;
  pdfUrl?: string;
  rawPdfUrl?: string;
  claimsText?: string;
  descriptionText?: string;
  figures: Array<{
    figureNumber: number;
    label: string;
    imageUrl: string;
    sourceUrl: string;
  }>;
}

async function fetchPatentRegistryMedia(
  patentNumber?: string,
  sourceUrls?: unknown,
): Promise<PatentRegistryMedia> {
  const patentId = await resolvePatentIdFromInputs(patentNumber, sourceUrls);
  if (!patentId) {
    return { found: false, resolvedPatentId: null, figures: [] };
  }

  const candidatePages = [
    `https://patents.google.com/patent/${patentId}/en`,
    `https://patents.google.com/patent/${patentId}`,
  ];

  for (const pageUrl of candidatePages) {
    try {
      const response = await fetch(pageUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AgriScopeResearch/1.0)' },
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) continue;
      const html = await response.text();

      const imgSection = html.match(/<section>\s*<h2>Images<\/h2>[\s\S]*?<\/section>/i)?.[0] ?? '';
      const rawFullUrls = [
        ...imgSection.matchAll(/<meta\s+itemprop="full"\s+content="(https:\/\/patentimages\.storage\.googleapis\.com\/[^"]+)"/gi),
      ].map((m) => m[1]);

      const fallbackUrls =
        rawFullUrls.length > 0
          ? rawFullUrls
          : [
              ...html.matchAll(/<meta\s+itemprop="full"\s+content="(https:\/\/patentimages\.storage\.googleapis\.com\/[^"]+)"/gi),
            ].map((m) => m[1]);

      const seen = new Set<string>();
      const uniqueFigureUrls: string[] = [];
      for (const u of fallbackUrls) {
        if (!seen.has(u)) {
          seen.add(u);
          uniqueFigureUrls.push(u);
        }
      }

      const rawPdfUrl =
        html.match(/href="(https:\/\/patentimages\.storage\.googleapis\.com\/[^"]+\.pdf)"/i)?.[1] ??
        html.match(/<meta\s+name="citation_pdf_url"\s+content="(https:\/\/patentimages\.storage\.googleapis\.com\/[^"]+\.pdf)"/i)?.[1];

      const title =
        extractInlineItempropText(html, 'title') ??
        extractMetaTagContent(html, 'DC.title');
      const abstractSectionMatch = html.match(
        /<section[^>]*itemprop=["']abstract["'][^>]*>([\s\S]*?)<\/section>/i,
      )?.[1];
      const abstractFromSection = abstractSectionMatch
        ? decodeHtmlEntities(
            abstractSectionMatch
              .replace(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/gi, ' ')
              .replace(/<[^>]+>/g, ' '),
          )
            .replace(/\s+/g, ' ')
            .trim()
        : undefined;
      const abstract =
        (abstractFromSection && abstractFromSection.length > 20 ? abstractFromSection : undefined) ??
        extractMetaTagContent(html, 'DC.description');
      const assignee =
        extractInlineItempropText(html, 'assigneeOriginal') ??
        extractInlineItempropText(html, 'assigneeCurrent');

      const claimsText = extractPatentSectionText(html, 'claims', 10000);
      const descriptionText = extractPatentSectionText(html, 'description', 14000);

      const hasValidPatentContent = Boolean(
        title || abstract || claimsText || descriptionText || rawPdfUrl || uniqueFigureUrls.length > 0,
      );
      if (!hasValidPatentContent) continue;

      return {
        found: true,
        resolvedPatentId: patentId,
        patentPageUrl: pageUrl,
        title,
        abstract,
        assignee,
        rawPdfUrl,
        pdfUrl: rawPdfUrl ? `/api/agriq/patent/asset?url=${encodeURIComponent(rawPdfUrl)}` : undefined,
        claimsText,
        descriptionText,
        figures: uniqueFigureUrls.map((sourceUrl, idx) => ({
          figureNumber: idx + 1,
          label: `Figure ${idx + 1}`,
          imageUrl: `/api/agriq/patent/asset?url=${encodeURIComponent(sourceUrl)}`,
          sourceUrl,
        })),
      };
    } catch {
      // Try next candidate URL
    }
  }

  return {
    found: false,
    resolvedPatentId: patentId,
    patentPageUrl: candidatePages[0],
    figures: [],
  };
}

agriqRouter.get('/patent/asset', async (req, res) => {
  try {
    const rawUrl = req.query.url;
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      res.status(400).json({ error: 'Missing asset url parameter.' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid asset URL.' });
      return;
    }

    if (parsed.origin !== 'https://patentimages.storage.googleapis.com') {
      res.status(403).json({ error: 'Asset origin not permitted.' });
      return;
    }

    const upstream = await fetch(parsed.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(12000),
    });

    if (!upstream.ok) {
      res.status(upstream.status).send('Unable to fetch patent asset.');
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const allowedType =
      contentType.startsWith('image/png') ||
      contentType.startsWith('image/jpeg') ||
      contentType.startsWith('image/webp') ||
      contentType.startsWith('application/pdf');

    if (!allowedType) {
      res.status(415).send('Unsupported patent asset content type.');
      return;
    }

    const arrayBuffer = await upstream.arrayBuffer();
    const isDownload = req.query.download === '1';
    const rawName = typeof req.query.filename === 'string' ? req.query.filename : 'patent.pdf';
    const safeFilename = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'patent.pdf';
    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Content-Disposition',
      isDownload ? `attachment; filename="${safeFilename}"` : 'inline',
    );
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(Buffer.from(arrayBuffer));
  } catch (error) {
    console.error('Patent asset proxy error:', error);
    res.status(502).send('Failed to proxy patent asset.');
  }
});

agriqRouter.post('/patent/figures', async (req, res) => {
  try {
    const { patentNumber, sourceUrls } = req.body ?? {};
    const media = await fetchPatentRegistryMedia(patentNumber, sourceUrls);
    res.json(media);
  } catch (error) {
    console.error('Patent figures lookup error:', error);
    res.status(500).json({
      found: false,
      resolvedPatentId: null,
      figures: [],
      error: 'Unable to fetch patent figures.',
    });
  }
});

interface AnalyzePatentInput {
  title?: string;
  patentNumber?: string;
  sourceType?: string;
  baselineEquipment: string;
  abstract?: string;
  sourceUrls?: string[];
  imageBase64?: string;
  imageMimeType?: string;
  pdfBase64?: string;
  requirePatentDiagrams?: boolean;
  preloadedRegistryMedia?: PatentRegistryMedia;
}

async function analyzePatentIntoDossier(input: AnalyzePatentInput) {
  const {
    title,
    patentNumber,
    sourceType,
    baselineEquipment,
    abstract,
    sourceUrls,
    imageBase64,
    imageMimeType,
    pdfBase64,
    requirePatentDiagrams,
    preloadedRegistryMedia,
  } = input;

  const guardrailActive = requirePatentDiagrams !== false;
  const ai = getGeminiClient();

  const registryMedia =
    preloadedRegistryMedia ??
    (await fetchPatentRegistryMedia(patentNumber, sourceUrls).catch(
      (): PatentRegistryMedia => ({ found: false, resolvedPatentId: null, figures: [] }),
    ));

  const hasUploadedImage = Boolean(imageBase64 && typeof imageBase64 === 'string');
  const hasRegistryFigures = registryMedia.figures.length > 0;
  const hasPdf = Boolean(pdfBase64 && typeof pdfBase64 === 'string');

  // Pre-fetch up to 4 patent registry figures when no manual image was uploaded
  const fetchedImageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
  if (!hasUploadedImage && hasRegistryFigures) {
    for (const fig of registryMedia.figures.slice(0, 4)) {
      try {
        const figRes = await fetch(fig.sourceUrl, {
          signal: AbortSignal.timeout(5000),
        });
        if (figRes.ok) {
          const figMime = figRes.headers.get('content-type') || 'image/png';
          const figBuf = Buffer.from(await figRes.arrayBuffer());
          fetchedImageParts.push({
            inlineData: {
              mimeType: figMime.split(';')[0],
              data: figBuf.toString('base64'),
            },
          });
        }
      } catch {
        // Continue even if a figure sheet times out
      }
    }
  }

  const visualImagesAvailable = hasUploadedImage || fetchedImageParts.length > 0;
  const guardrailBlockedWithoutPdf = guardrailActive && !visualImagesAvailable && !hasPdf;

  const analysisPrompt = `You are a Principal Agricultural Mechanical Engineer & Strategic Geopolitical Risk Analyst.
Analyze the following agricultural innovation and compare it against conventional "${baselineEquipment}" agricultural equipment.

Input Metadata:
- Title: ${title || registryMedia.title || 'Uploaded Patent Technical Concept'}
- Patent / DOI Identifier: ${patentNumber || registryMedia.resolvedPatentId || 'Uploaded Figure / Draft'}
- Assignee / Owner: ${registryMedia.assignee || 'Not specified'}
- Source Type: ${sourceType || 'uploaded'}
- Description / Claims / Abstract: ${abstract || registryMedia.abstract || 'Analyze directly from the attached patent technical diagram or PDF document.'}
- Attached Diagram Images Count: ${(hasUploadedImage ? 1 : 0) + fetchedImageParts.length}
- Attached PDF Document: ${hasPdf ? 'Yes (inspect every page for patent drawings/figures)' : 'No'}

DIAGRAM INSPECTION & 3D GUARDRAIL RULES:
- Inspect all attached media carefully. Set "pdfContainsDiagrams" to true ONLY if an attached diagram image exists OR if the attached PDF visibly contains actual patent drawings, technical schematics, or mechanical figures (e.g., FIG. 1, FIG. 2).
- If the attached PDF contains ONLY prose/claims/tables and NO patent diagrams/figures (or if no visual figures were provided at all), set "pdfContainsDiagrams" to false and explain clearly in "diagramAssessment" (for example: "No diagrams found in the patent PDF — only text claims and specification were present.").
- ${
    guardrailBlockedWithoutPdf
      ? 'NO patent diagrams were provided or found in the patent registry. Return empty arrays for blueprintData.parts and blueprintData.annotations.'
      : 'STRICT VISUAL FIDELITY RULE: Model ONLY the exact mechanical component or assembly visibly depicted in the attached patent drawings! If the figures depict a single sub-component (e.g., a trailing shoe, nozzle, valve, clamp, wear blade, linkage, or sensor head), DO NOT invent wheels, tanks, chassis frames, or an entire tractor/tanker around it. Match the exact silhouette, part count, orientation, proportions, and exploded-view layout shown in the figures.'
  }

Deliver outputs in one structured JSON response:

1. **Diagram Check ("pdfContainsDiagrams", "diagramAssessment")**:
   - Report whether actual patent diagrams/drawings are present and which figure numbers were observed.

2. **3D Blueprint Model ("blueprintData")**:
   - Select the closest mechanical "archetype" from: "slurry_injector", "slope_harvester", "sheep_handler", "utility_tractor", "soil_aerator".
   - Unless blocked by missing diagrams, define 6 to 11 distinct mechanical sub-parts ("parts") forming a coherent 3D reconstruction centered near X=0, Z=0, Y between 0.15 and 2.2 that closely matches the attached patent figures.
     - Use the most accurate geometry kind for each part from:
       "curved_runner" (J-curved soil-engaging shoe/runner wear blade),
       "clamping_cheek" (curved split cast body/clamp cheek plate),
       "curved_hood_nozzle" (sweeping arched hooded outlet duct/pipe with top collar),
       "leaf_spring_arm" (thin tapered flat steel support arm/spring bar),
       "fastener_bolt" (hex-head bolt + shank + washers + hex nut along Z),
       "bracket_plate" (L-shaped flanged mounting bracket),
       "pipe_elbow" (90-degree bent elbow pipe),
       "cone_funnel" (tapered hopper/nozzle funnel),
       "chassis_box", "cylinder", "wheel", "tine_blade", "tank_drum", "hydraulic_arm", "sensor_pod", "manifold_tube".
     - Use material finishes: "painted_cobalt", "brushed_steel", "galvanized_iron", "hydraulic_brass", "matte_rubber", "optical_glass", "anodized_dark".
     - Provide realistic [x,y,z] position, rotation (radians), scale, and an explodedOffset [dx,dy,dz] that separates the parts cleanly without overlapping.
   - Define 4 to 6 clickable 3D annotations ("annotations") anchored to specific partIds and [x,y,z] coordinates matching those parts, citing the exact Figure / reference numerals / claim numbers from the patent.

3. **NASA TRL Calibration ("patentTrlLevel", "patentTrlLabel", "patentTrlRationale", "baselineTrlLevel", "baselineTrlLabel")**:
   ${NASA_TRL_PROMPT_REFERENCE}
   - Assign an accurate NASA TRL integer (1–9) to BOTH the patent/innovation and the baseline device ("${baselineEquipment}").
   - Format "patentTrlLabel" and "baselineTrlLabel" as "TRL X — <Stage Title>" and match "strategicData.readinessLevel" to "patentTrlLabel".

4. **Strategic & Geopolitical Risk Assessment ("strategicData")**:
   - Compare against conventional "${baselineEquipment}" equipment.
   - Include concrete "benefits" (with metric estimates), engineering/operational "cons", "obstructions" across IP & Licensing (FTO/EPO/USPTO/WIPO), Regulatory & Standards, Operational & Field Fit, and CAPEX & Supply Lead.
   - Include "competitorThreats" and "geopoliticalRisks" with realistic severity and actionable contingencies.`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (imageBase64 && typeof imageBase64 === 'string') {
    const cleanedBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
    parts.push({
      inlineData: {
        mimeType: typeof imageMimeType === 'string' ? imageMimeType : 'image/png',
        data: cleanedBase64,
      },
    });
  } else {
    parts.push(...fetchedImageParts);
  }

  if (pdfBase64 && typeof pdfBase64 === 'string') {
    const cleanedPdf = pdfBase64.includes(',') ? pdfBase64.split(',')[1] : pdfBase64;
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: cleanedPdf,
      },
    });
  }
  parts.push({ text: analysisPrompt });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          resolvedTitle: { type: Type.STRING },
          resolvedPatentNumber: { type: Type.STRING },
          resolvedAbstract: { type: Type.STRING },
          pdfContainsDiagrams: { type: Type.BOOLEAN },
          diagramAssessment: { type: Type.STRING },
          patentTrlLevel: { type: Type.INTEGER },
          patentTrlLabel: { type: Type.STRING },
          patentTrlRationale: { type: Type.STRING },
          baselineTrlLevel: { type: Type.INTEGER },
          baselineTrlLabel: { type: Type.STRING },
          blueprintArchetype: {
            type: Type.STRING,
            enum: [
              'slurry_injector',
              'slope_harvester',
              'sheep_handler',
              'utility_tractor',
              'soil_aerator',
            ],
          },
          blueprintSummary: { type: Type.STRING },
          blueprintData: {
            type: Type.OBJECT,
            properties: {
              parts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    name: { type: Type.STRING },
                    subsystem: { type: Type.STRING },
                    geometry: {
                      type: Type.STRING,
                      enum: [
                        'chassis_box',
                        'cylinder',
                        'wheel',
                        'tine_blade',
                        'tank_drum',
                        'hydraulic_arm',
                        'sensor_pod',
                        'manifold_tube',
                        'curved_runner',
                        'clamping_cheek',
                        'curved_hood_nozzle',
                        'leaf_spring_arm',
                        'fastener_bolt',
                        'bracket_plate',
                        'pipe_elbow',
                        'cone_funnel',
                      ],
                    },
                    material: {
                      type: Type.STRING,
                      enum: [
                        'painted_cobalt',
                        'brushed_steel',
                        'galvanized_iron',
                        'hydraulic_brass',
                        'matte_rubber',
                        'optical_glass',
                        'anodized_dark',
                      ],
                    },
                    position: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                    rotation: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                    scale: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                    explodedOffset: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                  },
                  required: [
                    'id',
                    'name',
                    'subsystem',
                    'geometry',
                    'material',
                    'position',
                    'rotation',
                    'scale',
                    'explodedOffset',
                  ],
                },
              },
              annotations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    pinNumber: { type: Type.INTEGER },
                    partId: { type: Type.STRING },
                    claimRef: { type: Type.STRING },
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    practicalFieldImpact: { type: Type.STRING },
                    anchor: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                  },
                  required: [
                    'id',
                    'pinNumber',
                    'partId',
                    'claimRef',
                    'title',
                    'description',
                    'practicalFieldImpact',
                    'anchor',
                  ],
                },
              },
            },
            required: ['parts', 'annotations'],
          },
          strategicData: {
            type: Type.OBJECT,
            properties: {
              overallVerdict: { type: Type.STRING },
              readinessLevel: { type: Type.STRING },
              baselineComparisonSummary: { type: Type.STRING },
              benefits: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    metricEstimate: { type: Type.STRING },
                  },
                  required: ['title', 'detail', 'metricEstimate'],
                },
              },
              cons: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    metricEstimate: { type: Type.STRING },
                  },
                  required: ['title', 'detail', 'metricEstimate'],
                },
              },
              obstructions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: {
                      type: Type.STRING,
                      enum: [
                        'IP & Licensing',
                        'Regulatory & Standards',
                        'Operational & Field Fit',
                        'CAPEX & Supply Lead',
                      ],
                    },
                    severity: {
                      type: Type.STRING,
                      enum: ['Low', 'Moderate', 'High', 'Critical'],
                    },
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    mitigation: { type: Type.STRING },
                  },
                  required: ['category', 'severity', 'title', 'detail', 'mitigation'],
                },
              },
              competitorThreats: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    competitorOrRegion: { type: Type.STRING },
                    urgency: {
                      type: Type.STRING,
                      enum: ['Low', 'Moderate', 'High', 'Critical'],
                    },
                    adoptionStatus: { type: Type.STRING },
                    strategicImpact: { type: Type.STRING },
                  },
                  required: ['competitorOrRegion', 'urgency', 'adoptionStatus', 'strategicImpact'],
                },
              },
              geopoliticalRisks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    domain: { type: Type.STRING },
                    severity: {
                      type: Type.STRING,
                      enum: ['Low', 'Moderate', 'High', 'Critical'],
                    },
                    exposureRegion: { type: Type.STRING },
                    riskSummary: { type: Type.STRING },
                    contingency: { type: Type.STRING },
                  },
                  required: ['domain', 'severity', 'exposureRegion', 'riskSummary', 'contingency'],
                },
              },
            },
            required: [
              'overallVerdict',
              'readinessLevel',
              'baselineComparisonSummary',
              'benefits',
              'cons',
              'obstructions',
              'competitorThreats',
              'geopoliticalRisks',
            ],
          },
        },
        required: [
          'resolvedTitle',
          'resolvedPatentNumber',
          'resolvedAbstract',
          'pdfContainsDiagrams',
          'diagramAssessment',
          'patentTrlLevel',
          'patentTrlLabel',
          'patentTrlRationale',
          'baselineTrlLevel',
          'baselineTrlLabel',
          'blueprintArchetype',
          'blueprintSummary',
          'blueprintData',
          'strategicData',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim());

  const hasDiagramsVerified =
    visualImagesAvailable || (hasPdf && Boolean(parsed.pdfContainsDiagrams));
  const renderBlocked = guardrailActive && !hasDiagramsVerified;

  let renderBlockedReason: string | undefined;
  if (renderBlocked) {
    if (hasPdf && !visualImagesAvailable) {
      renderBlockedReason =
        parsed.diagramAssessment ||
        'No diagrams found in the patent PDF. 3D rendering was not created because the figure-grounding guardrail requires technical drawings.';
    } else {
      renderBlockedReason =
        'No diagrams found in this patent or source entry. 3D rendering was not created because the figure-grounding guardrail requires actual patent figures.';
    }
  }

  const finalBlueprintData = renderBlocked
    ? { parts: [], annotations: [] }
    : parsed.blueprintData;
  const finalBlueprintSummary = renderBlocked
    ? `3D rendering skipped: ${renderBlockedReason}`
    : parsed.blueprintSummary;

  const patentTrlLevel = clampTrlInt(parsed.patentTrlLevel, 5);
  const baselineTrlLevel = clampTrlInt(parsed.baselineTrlLevel, 9);
  const patentTrlLabel =
    typeof parsed.patentTrlLabel === 'string' && parsed.patentTrlLabel.trim()
      ? parsed.patentTrlLabel.trim()
      : `TRL ${patentTrlLevel}`;
  const baselineTrlLabel =
    typeof parsed.baselineTrlLabel === 'string' && parsed.baselineTrlLabel.trim()
      ? parsed.baselineTrlLabel.trim()
      : `TRL ${baselineTrlLevel}`;

  const resolvedSourceUrls = Array.isArray(sourceUrls) && sourceUrls.length > 0
    ? sourceUrls.slice(0, 8)
    : registryMedia.patentPageUrl
    ? [registryMedia.patentPageUrl]
    : [];

  return {
    id: `dossier-${Date.now()}`,
    title: title || registryMedia.title || parsed.resolvedTitle || 'Analyzed Patent Innovation',
    patentNumber: patentNumber || registryMedia.resolvedPatentId || parsed.resolvedPatentNumber || 'Draft Audit',
    sourceType: imageBase64 ? 'uploaded' : sourceType || 'patent',
    baselineEquipment,
    abstract: registryMedia.abstract || parsed.resolvedAbstract || abstract || '',
    sourceUrls: resolvedSourceUrls,
    fetchedFigures: registryMedia.figures,
    fetchedPdfUrl: registryMedia.pdfUrl,
    fetchedPatentPageUrl: registryMedia.patentPageUrl,
    fetchedClaimsText: registryMedia.claimsText,
    fetchedDescriptionText: registryMedia.descriptionText,
    figuresFetchedAttempted: true,
    renderBlocked,
    renderBlockedReason,
    trlLevel: patentTrlLevel,
    trlLabel: patentTrlLabel,
    trlRationale:
      typeof parsed.patentTrlRationale === 'string' && parsed.patentTrlRationale.trim()
        ? parsed.patentTrlRationale.trim()
        : 'Calibrated against the NASA Technology Readiness Level (1–9) scale.',
    baselineTrlLevel,
    baselineTrlLabel,
    blueprintArchetype: parsed.blueprintArchetype,
    blueprintSummary: finalBlueprintSummary,
    blueprintData: finalBlueprintData,
    strategicData: {
      ...parsed.strategicData,
      readinessLevel: parsed.strategicData?.readinessLevel || patentTrlLabel,
    },
    status: 'active',
    createdAt: new Date().toISOString(),
  };
}

agriqRouter.post('/patent/analyze', async (req, res) => {
  try {
    const {
      title,
      patentNumber,
      sourceType,
      baselineEquipment,
      abstract,
      sourceUrls,
      imageBase64,
      imageMimeType,
      pdfBase64,
      requirePatentDiagrams,
    } = req.body ?? {};

    if (!baselineEquipment || (!abstract && !imageBase64 && !pdfBase64)) {
      res.status(400).json({
        error: 'Provide baselineEquipment and either patent text/abstract, a patent diagram image, or a patent PDF.',
      });
      return;
    }

    const dossier = await analyzePatentIntoDossier({
      title,
      patentNumber,
      sourceType,
      baselineEquipment,
      abstract,
      sourceUrls,
      imageBase64,
      imageMimeType,
      pdfBase64,
      requirePatentDiagrams,
    });

    res.json({ dossier });
  } catch (error) {
    console.error('Patent analysis error:', error);
    const message = error instanceof Error ? error.message : 'Failed to analyze patent for 3D and strategic risk.';
    res.status(getErrorStatus(error)).json({ error: message });
  }
});

agriqRouter.post('/patent/lookup', async (req, res) => {
  try {
    const { patentNumber, baselineEquipment, requirePatentDiagrams } = req.body ?? {};
    if (typeof patentNumber !== 'string' || !patentNumber.trim()) {
      res.status(400).json({
        error: 'Enter an exact patent publication number (for example, EP4215033A1 or US10980168B2).',
      });
      return;
    }

    const normalizedId = normalizePatentToken(patentNumber.trim());
    if (!normalizedId) {
      res.status(400).json({
        error: `"${patentNumber.trim()}" is not a valid exact patent publication number. Use a country code + number format such as EP4215033A1, US10980168B2, or WO2022101234A1.`,
      });
      return;
    }

    const registryMedia = await fetchPatentRegistryMedia(normalizedId, []);
    if (!registryMedia.found) {
      res.status(404).json({
        error: `Patent "${normalizedId}" was not found in the patent registry. Verify the exact publication number and kind code.`,
      });
      return;
    }

    const textParts: string[] = [];
    if (registryMedia.abstract) textParts.push(registryMedia.abstract);
    if (registryMedia.claimsText) {
      textParts.push(`Key Patent Claims:\n${registryMedia.claimsText.slice(0, 3200)}`);
    }
    if (!registryMedia.abstract && registryMedia.descriptionText) {
      textParts.push(registryMedia.descriptionText.slice(0, 2400));
    }

    const combinedAbstract =
      textParts.join('\n\n') ||
      `${registryMedia.title || normalizedId} — Official patent specification retrieved from Google Patents.`;

    const dossier = await analyzePatentIntoDossier({
      title: registryMedia.title,
      patentNumber: normalizedId,
      sourceType: 'patent',
      baselineEquipment:
        typeof baselineEquipment === 'string' && baselineEquipment.trim()
          ? baselineEquipment.trim()
          : 'Agricultural Equipment',
      abstract: combinedAbstract,
      sourceUrls: registryMedia.patentPageUrl ? [registryMedia.patentPageUrl] : [],
      requirePatentDiagrams,
      preloadedRegistryMedia: registryMedia,
    });

    res.json({ dossier });
  } catch (error) {
    console.error('Exact patent lookup error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to look up patent by exact number.';
    res.status(getErrorStatus(error)).json({ error: message });
  }
});

agriqRouter.post('/patent/regenerate-3d', async (req, res) => {
  try {
    const {
      title,
      patentNumber,
      baselineEquipment,
      abstract,
      claimsText,
      sourceUrls,
      figureSourceUrls,
      uploadedImages,
      pdfBase64,
      requirePatentDiagrams,
      userFeedback,
      previousPartsSummary,
    } = req.body ?? {};

    const guardrailActive = requirePatentDiagrams !== false;
    const ai = getGeminiClient();

    const imageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];

    // 1. Prioritize any manually uploaded diagram images
    if (Array.isArray(uploadedImages)) {
      for (const rawDataUri of uploadedImages.slice(0, 4)) {
        if (typeof rawDataUri !== 'string' || !rawDataUri.trim()) continue;
        const mimeMatch = rawDataUri.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/);
        const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
        const data = rawDataUri.includes(',') ? rawDataUri.split(',')[1] : rawDataUri;
        if (data) {
          imageParts.push({ inlineData: { mimeType, data } });
        }
      }
    }

    // 2. Fetch up to 4 official patent drawings from provided URLs or fresh Google Patents lookup
    let resolvedMedia: PatentRegistryMedia | null = null;
    const candidateFigureUrls: string[] = Array.isArray(figureSourceUrls)
      ? figureSourceUrls.filter(
          (u: unknown): u is string =>
            typeof u === 'string' && u.startsWith('https://patentimages.storage.googleapis.com/'),
        )
      : [];

    if (imageParts.length === 0 && candidateFigureUrls.length === 0) {
      resolvedMedia = await fetchPatentRegistryMedia(patentNumber, sourceUrls).catch(
        (): PatentRegistryMedia => ({ found: false, resolvedPatentId: null, figures: [] }),
      );
      candidateFigureUrls.push(...resolvedMedia.figures.map((f) => f.sourceUrl));
    }

    if (imageParts.length < 4 && candidateFigureUrls.length > 0) {
      const remaining = 4 - imageParts.length;
      for (const figUrl of candidateFigureUrls.slice(0, remaining)) {
        try {
          const figRes = await fetch(figUrl, { signal: AbortSignal.timeout(6000) });
          if (figRes.ok) {
            const figMime = (figRes.headers.get('content-type') || 'image/png').split(';')[0];
            const figBuf = Buffer.from(await figRes.arrayBuffer());
            imageParts.push({
              inlineData: {
                mimeType: figMime,
                data: figBuf.toString('base64'),
              },
            });
          }
        } catch {
          // Continue with remaining figures
        }
      }
    }

    const hasPdf = Boolean(pdfBase64 && typeof pdfBase64 === 'string');
    if (guardrailActive && imageParts.length === 0 && !hasPdf) {
      res.status(400).json({
        error:
          'No patent figures or PDF are available to ground 3D regeneration. Pull patent figures or attach a diagram first.',
      });
      return;
    }

    const effectiveClaims =
      (typeof claimsText === 'string' && claimsText.trim()) ||
      resolvedMedia?.claimsText?.slice(0, 3500) ||
      '';
    const effectiveAbstract =
      (typeof abstract === 'string' && abstract.trim()) || resolvedMedia?.abstract || '';

    const regenPrompt = `You are a Principal Mechanical CAD Reconstruction Engineer.
The user reported that the previous 3D render did NOT accurately resemble the attached patent drawings and asked to REGENERATE the 3D mechanical assembly from scratch.

Patent Context:
- Patent Number: ${patentNumber || resolvedMedia?.resolvedPatentId || 'Patent Dossier'}
- Official Title: ${title || resolvedMedia?.title || 'Mechanical Patent Assembly'}
- Baseline Equipment Context (for reference only — DO NOT model the entire baseline machine unless shown in the drawings!): ${baselineEquipment || 'Agricultural Equipment'}
- Abstract: ${effectiveAbstract}
${effectiveClaims ? `- Key Claims & Reference Numerals:\n${effectiveClaims.slice(0, 3500)}` : ''}
${previousPartsSummary ? `- Previous Inaccurate Parts (AVOID repeating mistakes): ${previousPartsSummary}` : ''}
${userFeedback ? `- User Correction Note: ${userFeedback}` : ''}
- Attached Patent Drawing Sheets: ${imageParts.length}

CRITICAL 3D RECONSTRUCTION RULES:
1. LOOK CLOSELY AT THE ATTACHED PATENT DRAWINGS FIRST. Identify EVERY distinct physical part shown in the drawings (along with its reference numeral, e.g., 20, 30I, 30II, 40, 60I, 60II, 80, 90).
2. MODEL ONLY WHAT IS ACTUALLY DRAWN IN THE FIGURES. Never add wheels, tanks, cabs, booms, or unrelated machinery that are NOT drawn in the attached patent sheets.
3. Build a clean, tightly fitted 3D mechanical assembly of 6 to 12 sub-parts centered near X=0, Z=0, with the lowest part resting near Y=0.05..0.25 and total assembly span roughly 2.0–3.2 units so parts connect cleanly with NO floating disconnected blocks.
4. Choose the closest geometry shape for EVERY part from:
   - "curved_runner": J-shaped curved wear blade / trailing-shoe runner (lies in XY plane, thin along Z)
   - "clamping_cheek": curved cast clamping housing half-plate (lies in XY plane, pair at +Z and -Z)
   - "curved_hood_nozzle": sweeping arched hooded outlet pipe/duct with upper-right circular collar (lies in XY plane)
   - "leaf_spring_arm": thin tapered flat steel bar/leaf-spring arm along X (rotate Z for diagonal angle)
   - "fastener_bolt": hex bolt + shank + washers + hex nut oriented along Z axis
   - "bracket_plate": L-shaped flanged mounting bracket
   - "pipe_elbow": 90-degree bent elbow pipe
   - "cone_funnel": tapered funnel / nozzle cone
   - "chassis_box", "cylinder", "wheel", "tine_blade", "tank_drum", "hydraulic_arm", "sensor_pod", "manifold_tube"
5. Set realistic explodedOffset [dx,dy,dz] vectors matching the patent's exploded diagram (if present) so dragging the Explode slider cleanly separates mating halves, fasteners, and wear elements along their true assembly axes.
6. Create 4 to 6 clickable 3D annotations anchored directly onto the corresponding part positions, citing the exact patent reference numerals and figure numbers visible in the attached drawings.`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      ...imageParts,
    ];
    if (hasPdf) {
      const cleanedPdf = (pdfBase64 as string).includes(',')
        ? (pdfBase64 as string).split(',')[1]
        : (pdfBase64 as string);
      parts.push({ inlineData: { mimeType: 'application/pdf', data: cleanedPdf } });
    }
    parts.push({ text: regenPrompt });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            blueprintArchetype: {
              type: Type.STRING,
              enum: [
                'slurry_injector',
                'slope_harvester',
                'sheep_handler',
                'utility_tractor',
                'soil_aerator',
              ],
            },
            blueprintSummary: { type: Type.STRING },
            blueprintData: {
              type: Type.OBJECT,
              properties: {
                parts: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      name: { type: Type.STRING },
                      subsystem: { type: Type.STRING },
                      geometry: {
                        type: Type.STRING,
                        enum: [
                          'chassis_box',
                          'cylinder',
                          'wheel',
                          'tine_blade',
                          'tank_drum',
                          'hydraulic_arm',
                          'sensor_pod',
                          'manifold_tube',
                          'curved_runner',
                          'clamping_cheek',
                          'curved_hood_nozzle',
                          'leaf_spring_arm',
                          'fastener_bolt',
                          'bracket_plate',
                          'pipe_elbow',
                          'cone_funnel',
                        ],
                      },
                      material: {
                        type: Type.STRING,
                        enum: [
                          'painted_cobalt',
                          'brushed_steel',
                          'galvanized_iron',
                          'hydraulic_brass',
                          'matte_rubber',
                          'optical_glass',
                          'anodized_dark',
                        ],
                      },
                      position: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                      rotation: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                      scale: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                      explodedOffset: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                    },
                    required: [
                      'id',
                      'name',
                      'subsystem',
                      'geometry',
                      'material',
                      'position',
                      'rotation',
                      'scale',
                      'explodedOffset',
                    ],
                  },
                },
                annotations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      pinNumber: { type: Type.INTEGER },
                      partId: { type: Type.STRING },
                      claimRef: { type: Type.STRING },
                      title: { type: Type.STRING },
                      description: { type: Type.STRING },
                      practicalFieldImpact: { type: Type.STRING },
                      anchor: { type: Type.ARRAY, items: { type: Type.NUMBER } },
                    },
                    required: [
                      'id',
                      'pinNumber',
                      'partId',
                      'claimRef',
                      'title',
                      'description',
                      'practicalFieldImpact',
                      'anchor',
                    ],
                  },
                },
              },
              required: ['parts', 'annotations'],
            },
          },
          required: ['blueprintArchetype', 'blueprintSummary', 'blueprintData'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const regeneratedParts = Array.isArray(parsed.blueprintData?.parts)
      ? parsed.blueprintData.parts
      : [];
    if (regeneratedParts.length === 0) {
      res.status(502).json({
        error: '3D regeneration returned an empty assembly. Please try again.',
      });
      return;
    }

    res.json({
      blueprintArchetype: parsed.blueprintArchetype,
      blueprintSummary: parsed.blueprintSummary,
      blueprintData: parsed.blueprintData,
      fetchedFigures: resolvedMedia?.figures,
      fetchedPdfUrl: resolvedMedia?.pdfUrl,
      fetchedPatentPageUrl: resolvedMedia?.patentPageUrl,
      fetchedClaimsText: resolvedMedia?.claimsText,
      fetchedDescriptionText: resolvedMedia?.descriptionText,
    });
  } catch (error) {
    console.error('3D blueprint regeneration error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to regenerate 3D render from patent drawings.';
    res.status(getErrorStatus(error)).json({ error: message });
  }
});

agriqRouter.post('/patent/prototype-render', async (req, res) => {
  try {
    const {
      renderImageBase64,
      patentFigureBase64,
      patentFigureSourceUrl,
      title,
      patentNumber,
      baselineEquipment,
      blueprintSummary,
      partNames,
    } = req.body ?? {};

    if (!renderImageBase64 || typeof renderImageBase64 !== 'string') {
      res.status(400).json({ error: 'renderImageBase64 snapshot from the 3D viewport is required.' });
      return;
    }

    const ai = getGeminiClient();
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    const cleanedRender = renderImageBase64.includes(',')
      ? renderImageBase64.split(',')[1]
      : renderImageBase64;
    parts.push({
      inlineData: {
        mimeType: 'image/png',
        data: cleanedRender,
      },
    });

    if (patentFigureBase64 && typeof patentFigureBase64 === 'string') {
      const cleanedFig = patentFigureBase64.includes(',')
        ? patentFigureBase64.split(',')[1]
        : patentFigureBase64;
      parts.push({
        inlineData: {
          mimeType: 'image/png',
          data: cleanedFig,
        },
      });
    } else if (
      patentFigureSourceUrl &&
      typeof patentFigureSourceUrl === 'string' &&
      patentFigureSourceUrl.startsWith('https://patentimages.storage.googleapis.com/')
    ) {
      try {
        const figRes = await fetch(patentFigureSourceUrl, { signal: AbortSignal.timeout(4000) });
        if (figRes.ok) {
          const figMime = figRes.headers.get('content-type') || 'image/png';
          const figBuf = Buffer.from(await figRes.arrayBuffer());
          parts.push({
            inlineData: {
              mimeType: figMime.split(';')[0],
              data: figBuf.toString('base64'),
            },
          });
        }
      } catch {
        // Proceed with the 3D viewport render alone if figure fetch fails
      }
    }

    const partsListText =
      Array.isArray(partNames) && partNames.length > 0
        ? partNames.slice(0, 10).join(', ')
        : 'industrial agricultural chassis, hydraulic actuators, and field-working attachments';

    const prototypePrompt = `Transform the first attached 3D CAD blueprint render into a photorealistic, real-world physical engineering prototype photograph of this agricultural equipment (${title || 'Agricultural Machinery Prototype'}, Patent ${patentNumber || 'R&D Concept'}, evolved from ${baselineEquipment || 'conventional agricultural equipment'}).

CRITICAL SPATIAL & COMPOSITIONAL RULES:
- Match the EXACT camera angle, horizon height, scale, orientation, and 3D silhouette placement of the machine in the first reference image so this image lines up 1:1 in a split-screen wipe over the 3D CAD render.
- Replace the simplified CAD blocks with realistic physical agricultural engineering details matching ${blueprintSummary || title || 'the patented mechanism'}: heavy-duty powder-coated cobalt blue & galvanized steel tubing, welded gussets, braided hydraulic hoses with brass quick-couplers, bolted flange bearings, rugged agricultural rubber tyres, stainless optical sensor housings, hydraulic cylinders, and realistic wear-resistant steel tines/blades (${partsListText}).
- Place the real-world prototype on a clean outdoor agricultural R&D test pad / bright engineering proving ground with natural daylight, crisp contact shadows under the machine, and realistic metallic/painted reflections.
- Keep the framing unobstructed with zero text labels, zero watermarks, and zero callout numbers.`;

    parts.push({ text: prototypePrompt });

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: { parts },
      config: {
        imageConfig: {
          aspectRatio: '4:3',
        },
      },
    });

    let imageDataUri: string | null = null;
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType ?? 'image/png';
        imageDataUri = `data:${mime};base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!imageDataUri) {
      res.status(502).json({ error: 'Image model did not return a prototype image.' });
      return;
    }

    res.json({ imageDataUri });
  } catch (error) {
    console.error('Prototype image render error:', error);
    const message =
      error instanceof Error ? error.message : 'Failed to generate real-world prototype image.';
    res.status(getErrorStatus(error)).json({ error: message });
  }
});

