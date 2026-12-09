import 'dotenv/config';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';
import { Type } from '@google/genai';
import { getGeminiClient, GEMINI_MODEL } from './folioGeminiClient.ts';
import {
  extractPatentId,
  fetchGooglePatent,
  fetchPatentCitations,
  fetchPatentPdfUrl,
  fetchScholarJournalsAndCrossRef,
  inventorMatchesPatent,
  isAllowedPatentImageUrl,
  organizationMatchesPatent,
  searchArxivPapers,
  searchOpenAlexJournals,
  type ParsedJournalData,
  type ParsedPatentData,
  type PatentCitationData,
  type ScholarPatentInput,
} from './folioSources.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const folioRouter = express.Router();

// Safe image proxy strictly for patents.google.com and patentimages.storage.googleapis.com
folioRouter.get('/patents/image', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  if (!rawUrl || !isAllowedPatentImageUrl(rawUrl)) {
    res.status(400).json({ error: 'Only verified patents.google.com and patentimages.storage.googleapis.com image URLs are allowed.' });
    return;
  }

  try {
    const upstream = await fetch(rawUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; FolioAndClaimResearch/1.0)',
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!upstream.ok) {
      res.status(upstream.status).json({ error: 'Unable to fetch patent diagram asset.' });
      return;
    }

    const contentType = upstream.headers.get('content-type') || 'image/png';
    if (!contentType.startsWith('image/')) {
      res.status(415).json({ error: 'Upstream response is not an image.' });
      return;
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buffer);
  } catch (error) {
    res.status(502).json({
      error: error instanceof Error ? error.message : 'Failed to proxy patent diagram.',
    });
  }
});

// Fetch single patent directly from patents.google.com with Gemini fallback
folioRouter.post('/patents/fetch', async (req, res) => {
  try {
    const urlOrId = typeof req.body?.urlOrId === 'string' ? req.body.urlOrId.trim() : '';
    if (!urlOrId) {
      res.status(400).json({ error: 'Provide a patents.google.com URL or patent publication number.' });
      return;
    }

    const directId = extractPatentId(urlOrId) || urlOrId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const parsed = await fetchGooglePatent(directId);
    if (parsed) {
      res.json({ patent: parsed });
      return;
    }

    // Fallback via Gemini URL Context + Google Search scoped to patents.google.com
    const ai = getGeminiClient();
    const canonicalUrl = `https://patents.google.com/patent/${directId}/en`;
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Retrieve structured patent information from ${canonicalUrl} (or search site:patents.google.com for ${directId}). Return exact JSON matching the schema. Do not invent claims if not found.`,
      config: {
        tools: [{ urlContext: {} }, { googleSearch: {} }],
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            found: { type: Type.BOOLEAN },
            canonicalId: { type: Type.STRING },
            title: { type: Type.STRING },
            abstract: { type: Type.STRING },
            publicationDate: { type: Type.STRING },
            filingDate: { type: Type.STRING },
            status: { type: Type.STRING },
            creators: { type: Type.ARRAY, items: { type: Type.STRING } },
            organizations: { type: Type.ARRAY, items: { type: Type.STRING } },
            classifications: { type: Type.ARRAY, items: { type: Type.STRING } },
            claims: { type: Type.ARRAY, items: { type: Type.STRING } },
            citedIds: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['found', 'canonicalId', 'title', 'abstract'],
        },
      },
    });

    const data = JSON.parse(response.text || '{}') as Partial<ParsedPatentData> & { found?: boolean };
    if (!data.found || !data.title) {
      res.status(404).json({ error: `Could not locate patent ${directId} on patents.google.com.` });
      return;
    }

    res.json({
      patent: {
        sourceType: 'patent',
        canonicalId: data.canonicalId || directId,
        sourceUrl: canonicalUrl,
        title: data.title,
        abstract: data.abstract || '',
        publicationDate: data.publicationDate || '',
        filingDate: data.filingDate || '',
        status: data.status || 'Patent Record',
        creators: Array.isArray(data.creators) ? data.creators : [],
        organizations: Array.isArray(data.organizations) ? data.organizations : [],
        classifications: Array.isArray(data.classifications) ? data.classifications : [],
        claims: Array.isArray(data.claims) ? data.claims : [],
        figureUrls: [],
        citedIds: Array.isArray(data.citedIds) ? data.citedIds : [],
      },
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to fetch patent from patents.google.com.',
    });
  }
});

// Live Backward & Forward Citations lookup from patents.google.com for a batch of patent IDs
folioRouter.post('/patents/citations', async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.canonicalIds) ? req.body.canonicalIds : [];
    const cleanIds: string[] = Array.from(
      new Set<string>(
        rawIds
          .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length >= 5)
          .map((id: string) => extractPatentId(id) || id.replace(/[^A-Za-z0-9]/g, '').toUpperCase())
          .filter((id: string) => /^[A-Z]{2}\d{4,}/.test(id))
      )
    ).slice(0, 12);

    if (cleanIds.length === 0) {
      res.json({ citationsByPatent: {} });
      return;
    }

    const fetched = await Promise.all(cleanIds.map((id: string) => fetchPatentCitations(id)));
    const citationsByPatent: Record<string, PatentCitationData> = {};
    for (const item of fetched) {
      if (item) {
        citationsByPatent[item.canonicalId] = item;
      }
    }

    res.json({ citationsByPatent });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to fetch patent citations.',
    });
  }
});

// Live Inventor Patent History lookup on patents.google.com
folioRouter.post('/inventors/patent-history', async (req, res) => {
  try {
    const inventorName = typeof req.body?.inventorName === 'string' ? req.body.inventorName.trim() : '';
    if (!inventorName || inventorName.length > 140) {
      res.status(400).json({ error: 'Provide a valid inventor name.' });
      return;
    }

    const organizations = Array.isArray(req.body?.organizations)
      ? req.body.organizations.filter((o: unknown): o is string => typeof o === 'string' && o.trim().length > 0).slice(0, 4)
      : [];
    const knownPatentIds = Array.isArray(req.body?.knownPatentIds)
      ? req.body.knownPatentIds.filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 8)
      : [];

    const googlePatentsSearchUrl = `https://patents.google.com/?inventor=${encodeURIComponent(inventorName)}`;
    const ai = getGeminiClient();

    const orgHint = organizations.length > 0 ? ` associated with ${organizations.join(' or ')}` : '';
    const prompt = `Search site:patents.google.com/patent for patents invented by "${inventorName}"${orgHint}. Return up to 12 real patent publication numbers (e.g., US10617056B2, US9876543B2, US20190123456A1, EP..., WO...) and patents.google.com/patent URLs spanning their filing and grant history.`;

    const groundResp = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const candidateIds = new Set<string>();
    for (const kid of knownPatentIds) {
      const normalized = extractPatentId(kid) || kid.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (normalized) candidateIds.add(normalized);
    }

    const chunks = groundResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of chunks) {
      const uri = (chunk as { web?: { uri?: string; title?: string } }).web?.uri || '';
      const titleStr = (chunk as { web?: { uri?: string; title?: string } }).web?.title || '';
      const idFromUri = extractPatentId(uri);
      if (idFromUri) candidateIds.add(idFromUri);
      const titleIds = titleStr.match(/\b(?:US|EP|WO|CN|JP|KR)[0-9]{5,}[A-Z][0-9]?\b/g) || [];
      for (const tid of titleIds) candidateIds.add(tid.toUpperCase());
    }

    const textMatches = (groundResp.text || '').match(/\b(?:US|EP|WO|CN|JP|KR)[0-9]{5,}[A-Z][0-9]?\b/g) || [];
    for (const m of textMatches) {
      candidateIds.add(m.toUpperCase());
    }

    const topIds = Array.from(candidateIds).slice(0, 12);
    const fetched = await Promise.all(topIds.map((id) => fetchGooglePatent(id)));
    const verifiedPatents = fetched
      .filter((p): p is ParsedPatentData => p !== null && inventorMatchesPatent(inventorName, p))
      .sort((a, b) => {
        const da = a.filingDate || a.publicationDate || '9999';
        const db = b.filingDate || b.publicationDate || '9999';
        return da.localeCompare(db);
      });

    res.json({
      inventorName,
      googlePatentsSearchUrl,
      patents: verifiedPatents,
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to retrieve inventor patent history.',
    });
  }
});

// Live Google Scholar / Academic Journal lookup & cross-reference against an individual's patent record
folioRouter.post('/inventors/scholar-crossref', async (req, res) => {
  try {
    const personName =
      typeof req.body?.personName === 'string' ? req.body.personName.trim() : '';
    if (!personName || personName.length > 140) {
      res.status(400).json({ error: 'Provide a valid individual name.' });
      return;
    }

    const organizations = Array.isArray(req.body?.organizations)
      ? req.body.organizations
          .filter((o: unknown): o is string => typeof o === 'string' && o.trim().length > 0)
          .map((o: string) => o.trim().slice(0, 120))
          .slice(0, 6)
      : [];

    const keywords =
      typeof req.body?.keywords === 'string' ? req.body.keywords.trim().slice(0, 160) : undefined;

    const rawPatents = Array.isArray(req.body?.patents) ? req.body.patents : [];
    const patents: ScholarPatentInput[] = rawPatents
      .filter(
        (p: unknown): p is Record<string, unknown> =>
          Boolean(p && typeof p === 'object' && typeof (p as Record<string, unknown>).canonicalId === 'string')
      )
      .slice(0, 14)
      .map((p: Record<string, unknown>) => ({
        canonicalId: String(p.canonicalId).trim().slice(0, 40),
        title: typeof p.title === 'string' ? p.title.trim().slice(0, 260) : String(p.canonicalId),
        abstract: typeof p.abstract === 'string' ? p.abstract.slice(0, 1200) : '',
        filingDate: typeof p.filingDate === 'string' ? p.filingDate.slice(0, 30) : '',
        publicationDate: typeof p.publicationDate === 'string' ? p.publicationDate.slice(0, 30) : '',
        creators: Array.isArray(p.creators)
          ? p.creators.filter((c: unknown): c is string => typeof c === 'string').slice(0, 10)
          : [],
        organizations: Array.isArray(p.organizations)
          ? p.organizations.filter((o: unknown): o is string => typeof o === 'string').slice(0, 6)
          : [],
        labels: Array.isArray(p.labels)
          ? p.labels.filter((l: unknown): l is string => typeof l === 'string').slice(0, 10)
          : [],
      }));

    const payload = await fetchScholarJournalsAndCrossRef({
      personName,
      organizations,
      patents,
      keywords,
    });

    res.json(payload);
  } catch (error) {
    res.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Unable to retrieve Google Scholar academic journals and patent cross-references.',
    });
  }
});

// Expandable Organization Search across patents.google.com, co-assignees, and academic venues
folioRouter.post('/organizations/search', async (req, res) => {
  try {
    const organizationName =
      typeof req.body?.organizationName === 'string' ? req.body.organizationName.trim() : '';
    if (!organizationName || organizationName.length > 160) {
      res.status(400).json({ error: 'Provide a valid organization name.' });
      return;
    }

    const modeRaw = typeof req.body?.mode === 'string' ? req.body.mode : 'patents';
    const mode: 'patents' | 'co_assignees' | 'academic' | 'all' =
      modeRaw === 'co_assignees' || modeRaw === 'academic' || modeRaw === 'all'
        ? modeRaw
        : 'patents';

    const keywords =
      typeof req.body?.keywords === 'string' ? req.body.keywords.trim().slice(0, 160) : '';
    const cpcCode =
      typeof req.body?.cpcCode === 'string'
        ? req.body.cpcCode.trim().toUpperCase().replace(/[^A-Z0-9/]/g, '').slice(0, 16)
        : '';
    const jurisdiction =
      typeof req.body?.jurisdiction === 'string'
        ? req.body.jurisdiction.trim().toUpperCase().slice(0, 8)
        : 'ALL';
    const statusFilter =
      typeof req.body?.statusFilter === 'string' ? req.body.statusFilter : 'all';
    const yearFrom =
      typeof req.body?.yearFrom === 'number' && Number.isFinite(req.body.yearFrom)
        ? Math.min(2030, Math.max(1950, Math.round(req.body.yearFrom)))
        : undefined;
    const yearTo =
      typeof req.body?.yearTo === 'number' && Number.isFinite(req.body.yearTo)
        ? Math.min(2030, Math.max(1950, Math.round(req.body.yearTo)))
        : undefined;
    const knownPatentIds = Array.isArray(req.body?.knownPatentIds)
      ? req.body.knownPatentIds
          .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
          .slice(0, 8)
      : [];

    const gpParams = new URLSearchParams();
    gpParams.set('assignee', organizationName);
    if (keywords) gpParams.set('q', keywords);
    if (cpcCode) gpParams.set('q', `${keywords ? `${keywords} ` : ''}${cpcCode}`);
    if (jurisdiction !== 'ALL') gpParams.set('country', jurisdiction);
    if (statusFilter === 'granted') gpParams.set('status', 'GRANT');
    if (statusFilter === 'application') gpParams.set('status', 'APPLICATION');
    if (yearFrom) gpParams.set('after', `priority:${yearFrom}0101`);
    if (yearTo) gpParams.set('before', `priority:${yearTo}1231`);
    const googlePatentsSearchUrl = `https://patents.google.com/?${gpParams.toString()}`;

    const runPatentSearch = async (): Promise<ParsedPatentData[]> => {
      if (mode === 'academic') return [];
      const ai = getGeminiClient();
      const filterHints: string[] = [];
      if (keywords) filterHints.push(`related to "${keywords}"`);
      if (cpcCode) filterHints.push(`in CPC classification ${cpcCode}`);
      if (jurisdiction !== 'ALL') filterHints.push(`published in jurisdiction ${jurisdiction}`);
      if (statusFilter === 'granted') filterHints.push('focusing on granted patents (e.g., B1/B2)');
      if (statusFilter === 'application') filterHints.push('focusing on published patent applications (e.g., A1)');
      if (yearFrom || yearTo) {
        filterHints.push(`filed or published between ${yearFrom || 1990} and ${yearTo || 2026}`);
      }

      const modeClause =
        mode === 'co_assignees'
          ? `jointly assigned to "${organizationName}" with partner organizations, subsidiaries, universities, or co-assignees`
          : `assigned to "${organizationName}"`;

      const prompt = `Search site:patents.google.com/patent for real patents ${modeClause}${
        filterHints.length > 0 ? `, ${filterHints.join(', ')}` : ''
      }. Return up to 12 real patent publication numbers (e.g., US11933249B2, US10822122B2, EP..., WO...) and their patents.google.com/patent URLs.`;

      const groundResp = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const candidateIds = new Set<string>();
      const chunks = groundResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      for (const chunk of chunks) {
        const uri = (chunk as { web?: { uri?: string; title?: string } }).web?.uri || '';
        const titleStr = (chunk as { web?: { uri?: string; title?: string } }).web?.title || '';
        const idFromUri = extractPatentId(uri);
        if (idFromUri) candidateIds.add(idFromUri);
        const titleIds = titleStr.match(/\b(?:US|EP|WO|CN|JP|KR)[0-9]{5,}[A-Z][0-9]?\b/g) || [];
        for (const tid of titleIds) candidateIds.add(tid.toUpperCase());
      }

      const textMatches =
        (groundResp.text || '').match(/\b(?:US|EP|WO|CN|JP|KR)[0-9]{5,}[A-Z][0-9]?\b/g) || [];
      for (const m of textMatches) {
        candidateIds.add(m.toUpperCase());
      }

      // Exclude already-known IDs from crowding out fresh discovery if plenty of candidates exist
      const knownSet = new Set(knownPatentIds.map((id: string) => id.trim().toUpperCase()));
      const orderedCandidates = [
        ...Array.from(candidateIds).filter((id) => !knownSet.has(id)),
        ...Array.from(candidateIds).filter((id) => knownSet.has(id)),
      ].slice(0, 12);

      const fetched = await Promise.all(orderedCandidates.map((id) => fetchGooglePatent(id)));
      return fetched
        .filter((p): p is ParsedPatentData => {
          if (!p) return false;
          if (mode !== 'co_assignees' && !organizationMatchesPatent(organizationName, p)) {
            return false;
          }
          if (jurisdiction !== 'ALL' && !p.canonicalId.toUpperCase().startsWith(jurisdiction)) {
            return false;
          }
          if (statusFilter === 'granted') {
            const st = `${p.status} ${p.canonicalId}`.toLowerCase();
            if (!st.includes('grant') && !/b\d?$/.test(p.canonicalId.toLowerCase())) return false;
          } else if (statusFilter === 'application') {
            const st = `${p.status} ${p.canonicalId}`.toLowerCase();
            if (!st.includes('application') && !/a\d?$/.test(p.canonicalId.toLowerCase())) return false;
          }
          if (yearFrom || yearTo) {
            const yrMatch = (p.publicationDate || p.filingDate || '').match(/^(\d{4})/);
            if (yrMatch) {
              const yr = Number(yrMatch[1]);
              if (yearFrom && yr < yearFrom) return false;
              if (yearTo && yr > yearTo) return false;
            }
          }
          return true;
        })
        .sort((a, b) => {
          const da = b.publicationDate || b.filingDate || '';
          const db = a.publicationDate || a.filingDate || '';
          return da.localeCompare(db);
        });
    };

    const runAcademicSearch = async (): Promise<ParsedJournalData[]> => {
      if (mode !== 'academic' && mode !== 'all') return [];
      const academicQuery = [organizationName, keywords].filter(Boolean).join(' ');
      const [openAlex, arxiv] = await Promise.all([
        searchOpenAlexJournals(academicQuery, yearFrom, yearTo),
        keywords ? searchArxivPapers(academicQuery) : Promise.resolve([]),
      ]);
      return [...openAlex, ...arxiv].slice(0, 8);
    };

    const [patents, journals] = await Promise.all([runPatentSearch(), runAcademicSearch()]);

    const inventorCounts = new Map<string, number>();
    const coAssigneeSet = new Set<string>();
    const normOrg = organizationName.toLowerCase();

    for (const p of patents) {
      for (const inv of p.creators) {
        inventorCounts.set(inv, (inventorCounts.get(inv) || 0) + 1);
      }
      for (const org of p.organizations) {
        if (org.toLowerCase() !== normOrg) coAssigneeSet.add(org);
      }
    }

    const discoveredInventors = Array.from(inventorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name]) => name);

    res.json({
      organizationName,
      mode,
      googlePatentsSearchUrl,
      patents,
      journals,
      discoveredInventors,
      discoveredCoAssignees: Array.from(coAssigneeSet).slice(0, 8),
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to search organization portfolio.',
    });
  }
});

// Natural-language unified search across patents.google.com + OpenAlex + arXiv
folioRouter.post('/search/nl', async (req, res) => {
  try {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    const sourceFilter = typeof req.body?.sourceFilter === 'string' ? req.body.sourceFilter : 'all';
    if (!query || query.length > 600) {
      res.status(400).json({ error: 'Enter a research query up to 600 characters.' });
      return;
    }

    // Direct patent URL or publication ID shortcut
    const directPatentId = extractPatentId(query);
    if (directPatentId) {
      const directPatent = await fetchGooglePatent(directPatentId);
      if (directPatent) {
        res.json({
          interpreted: {
            patentKeywords: directPatentId,
            academicKeywords: directPatent.title,
            interpretedSummary: `Direct lookup for patent ${directPatentId} on patents.google.com`,
          },
          patents: [directPatent],
          journals: sourceFilter === 'patent' ? [] : await searchOpenAlexJournals(directPatent.title.split(' ').slice(0, 6).join(' ')),
        });
        return;
      }
    }

    const ai = getGeminiClient();

    // 1. Parse natural-language intent into structured search parameters
    const parseResp = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Translate this user research request into structured search queries for patents.google.com and scholarly repositories (OpenAlex, arXiv). Preserve the exact technical domain requested by the user (e.g., space rockets, aerospace launch vehicles, agricultural machinery, energy systems): "${query}"`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            patentKeywords: {
              type: Type.STRING,
              description:
                'Focused technical keywords, CPC codes, and assignee names for patents.google.com',
            },
            academicKeywords: {
              type: Type.STRING,
              description: 'Concise scholarly search terms for OpenAlex and arXiv',
            },
            yearFrom: { type: Type.INTEGER, description: 'Optional earliest year mentioned, or 0 if none' },
            yearTo: { type: Type.INTEGER, description: 'Optional latest year mentioned, or 0 if none' },
            interpretedSummary: { type: Type.STRING, description: 'One concise sentence summarizing the parsed research query.' },
          },
          required: ['patentKeywords', 'academicKeywords', 'interpretedSummary'],
        },
      },
    });

    const parsedIntent = JSON.parse(parseResp.text || '{}') as {
      patentKeywords?: string;
      academicKeywords?: string;
      yearFrom?: number;
      yearTo?: number;
      interpretedSummary?: string;
    };

    const patentKeywords = parsedIntent.patentKeywords || query;
    const academicKeywords = parsedIntent.academicKeywords || query;
    const yearFrom = parsedIntent.yearFrom && parsedIntent.yearFrom > 1950 ? parsedIntent.yearFrom : undefined;
    const yearTo = parsedIntent.yearTo && parsedIntent.yearTo > 1950 ? parsedIntent.yearTo : undefined;

    // 2. Discover patents on patents.google.com via Google Search Grounding + live HTML parsing
    const discoverPatents = async (): Promise<ParsedPatentData[]> => {
      if (sourceFilter === 'journal') return [];
      const searchPrompt = `Find up to 8 real, specific patents on patents.google.com matching: ${patentKeywords}${yearFrom ? ` filed or published from ${yearFrom}` : ''}. Search site:patents.google.com/patent and list their exact publication numbers (e.g. US8678321B2, US10617056B2, EP3456789A1, WO2022...) and patents.google.com/patent/ URLs.`;

      const groundResp = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: searchPrompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const candidateIds = new Set<string>();
      const chunks = groundResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      for (const chunk of chunks) {
        const uri = (chunk as { web?: { uri?: string; title?: string } }).web?.uri || '';
        const titleStr = (chunk as { web?: { uri?: string; title?: string } }).web?.title || '';
        const idFromUri = extractPatentId(uri);
        if (idFromUri) candidateIds.add(idFromUri);
        const titleIds = titleStr.match(/\b(?:US|EP|WO|CN|JP|KR)[0-9]{5,}[A-Z][0-9]?\b/g) || [];
        for (const tid of titleIds) candidateIds.add(tid.toUpperCase());
      }

      const textMatches = (groundResp.text || '').match(/\b(?:US|EP|WO|CN|JP|KR)[0-9]{5,}[A-Z][0-9]?\b/g) || [];
      for (const m of textMatches) {
        candidateIds.add(m.toUpperCase());
      }

      const topIds = Array.from(candidateIds).slice(0, 8);
      const fetched = await Promise.all(topIds.map((id) => fetchGooglePatent(id)));
      return fetched
        .filter((item): item is ParsedPatentData => item !== null)
        .slice(0, 6);
    };

    const discoverJournals = async () => {
      if (sourceFilter === 'patent') return [];
      const [openAlex, arxiv] = await Promise.all([
        searchOpenAlexJournals(academicKeywords, yearFrom, yearTo),
        searchArxivPapers(academicKeywords),
      ]);
      const seen = new Set<string>();
      return [...openAlex, ...arxiv].filter((doc) => {
        const key = doc.title.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    };

    const [patents, journals] = await Promise.all([discoverPatents(), discoverJournals()]);

    res.json({
      interpreted: {
        patentKeywords,
        academicKeywords,
        yearFrom: yearFrom || null,
        yearTo: yearTo || null,
        interpretedSummary: parsedIntent.interpretedSummary || `Results for "${query}"`,
      },
      patents,
      journals,
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Natural language search failed.',
    });
  }
});

// Automated Data Labelling + Structured Document Summaries + NASA TRL Assessment
folioRouter.post('/documents/analyze', async (req, res) => {
  try {
    const doc = req.body?.document;
    if (!doc || typeof doc.title !== 'string') {
      res.status(400).json({ error: 'Valid document payload is required.' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = [
      `Analyze this ${doc.sourceType === 'patent' ? 'patent specification' : 'academic research document'} and produce structured automated data labels, structured patent metadata labels, a technical summary, and an official NASA Technology Readiness Level (TRL 1 to 9) assessment with a calibrated confidence score (0-100%).`,
      `For metadataLabels, emit 5 to 8 concise key-value tags using exact "Category: Value" syntax covering technical facets such as Subsystem, Mechanism, Material/Thermal, Claim Scope, Application, Operating Regime, or Architecture (e.g., "Subsystem: Aerospike Engine", "Cooling: Active Regenerative", "Claim Scope: Apparatus & Method", "Application: Orbital Reentry").`,
      `NASA TRL Scale Reference:
- TRL 1: Basic principles observed and reported
- TRL 2: Technology concept and/or application formulated
- TRL 3: Analytical and experimental critical function and/or characteristic proof-of-concept
- TRL 4: Component and/or breadboard validation in laboratory environment
- TRL 5: Component and/or breadboard validation in relevant environment
- TRL 6: System/subsystem model or prototype demonstration in a relevant environment
- TRL 7: System prototype demonstration in an operational environment
- TRL 8: Actual system completed and qualified through test and demonstration
- TRL 9: Actual system proven through successful mission operations`,
      `Evaluate confidence (0-100%) strictly from concrete evidence in the specification: grant status (${doc.status || 'Unknown'}), experimental parameters/test results in abstract/claims, hardware specificity vs purely conceptual claims, and publication/filing dates (${doc.filingDate || 'N/A'} / ${doc.publicationDate || 'N/A'}).`,
      `Title: ${doc.title}`,
      `ID: ${doc.canonicalId || 'N/A'}`,
      `Legal/Publication Status: ${doc.status || 'N/A'}`,
      `Organizations: ${Array.isArray(doc.organizations) ? doc.organizations.join(', ') : ''}`,
      `Creators: ${Array.isArray(doc.creators) ? doc.creators.join(', ') : ''}`,
      `Classifications: ${Array.isArray(doc.classifications) ? doc.classifications.join(', ') : ''}`,
      `Abstract: ${String(doc.abstract || '').slice(0, 4000)}`,
      Array.isArray(doc.claims) && doc.claims.length > 0
        ? `Claims / Key Sections:\n${doc.claims.slice(0, 10).join('\n')}`
        : '',
    ].join('\n\n');

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction:
          'You are a senior patent examiner and aerospace/systems readiness assessor using the NASA TRL 1-9 framework. Be objective, conservative where flight/operational proof is absent in the text, and cite concrete textual evidence for TRL confidence.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            labels: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '4 to 6 crisp, 2-4 word technical taxonomy labels.',
            },
            metadataLabels: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                '5 to 8 structured patent metadata labels formatted strictly as "Category: Value" (e.g. "Subsystem: Aerospike Nozzle", "Application: Vertical Landing", "Claim Scope: Apparatus").',
            },
            domainCategory: { type: Type.STRING, description: 'Primary technology or research domain.' },
            maturityStage: {
              type: Type.STRING,
              description: 'One of: Early Filing, Prototype / Lab, Commercialized, Foundational Research',
            },
            summaryProblem: { type: Type.STRING, description: '2-3 sentences on the core technical problem addressed.' },
            summaryMechanism: { type: Type.STRING, description: '2-4 sentences on the proposed invention or methodology.' },
            summaryClaims: { type: Type.STRING, description: '2-4 sentences summarizing independent claim scope or experimental results.' },
            summaryLimitations: { type: Type.STRING, description: '2-3 sentences on scope boundaries, assumptions, or limitations.' },
            trlLevel: {
              type: Type.INTEGER,
              description: 'Integer 1 to 9 corresponding to NASA Technology Readiness Level.',
            },
            trlLabel: {
              type: Type.STRING,
              description: 'Concise NASA TRL stage title (e.g. Lab Validation, Operational Demo, System Qualified).',
            },
            trlConfidence: {
              type: Type.INTEGER,
              description: 'Integer 0 to 100 representing confidence in the TRL assignment based on textual/experimental evidence.',
            },
            trlRationale: {
              type: Type.STRING,
              description: '1-2 concise sentences explaining why this TRL level and confidence % were assigned.',
            },
          },
          required: [
            'labels',
            'metadataLabels',
            'domainCategory',
            'maturityStage',
            'summaryProblem',
            'summaryMechanism',
            'summaryClaims',
            'summaryLimitations',
            'trlLevel',
            'trlLabel',
            'trlConfidence',
            'trlRationale',
          ],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as Record<string, unknown>;
    const trlLevel =
      typeof parsed.trlLevel === 'number' && Number.isFinite(parsed.trlLevel)
        ? Math.min(9, Math.max(1, Math.round(parsed.trlLevel)))
        : 4;
    const trlConfidence =
      typeof parsed.trlConfidence === 'number' && Number.isFinite(parsed.trlConfidence)
        ? Math.min(100, Math.max(1, Math.round(parsed.trlConfidence)))
        : 70;
    const metadataLabels = Array.isArray(parsed.metadataLabels)
      ? parsed.metadataLabels
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .slice(0, 16)
          .map((item) => item.trim().slice(0, 80))
      : [];

    res.json({
      analysis: {
        ...parsed,
        metadataLabels,
        trlLevel,
        trlConfidence,
      },
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to analyze document.',
    });
  }
});

// Ingest uploaded PDF manuscript or patent PDF using Gemini multimodal
folioRouter.post('/documents/ingest-pdf', async (req, res) => {
  try {
    const filename = typeof req.body?.filename === 'string' ? req.body.filename : 'uploaded.pdf';
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';
    if (!base64Data || base64Data.length > 15_000_000) {
      res.status(400).json({ error: 'PDF payload must be present and under 10 MB.' });
      return;
    }

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'application/pdf',
              data: base64Data,
            },
          },
          {
            text: `Extract structured bibliographic metadata, claims or key sections, automated taxonomy labels, any printed postal/geographic address (assignee, inventor city/state, or institution address), and a 4-part summary from this uploaded document (${filename}). Do not invent an address if none appears in the document.`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sourceType: { type: Type.STRING, description: 'patent or journal' },
            canonicalId: { type: Type.STRING },
            title: { type: Type.STRING },
            abstract: { type: Type.STRING },
            publicationDate: { type: Type.STRING },
            creators: { type: Type.ARRAY, items: { type: Type.STRING } },
            organizations: { type: Type.ARRAY, items: { type: Type.STRING } },
            classifications: { type: Type.ARRAY, items: { type: Type.STRING } },
            claims: { type: Type.ARRAY, items: { type: Type.STRING } },
            labels: { type: Type.ARRAY, items: { type: Type.STRING } },
            domainCategory: { type: Type.STRING },
            maturityStage: { type: Type.STRING },
            summaryProblem: { type: Type.STRING },
            summaryMechanism: { type: Type.STRING },
            summaryClaims: { type: Type.STRING },
            summaryLimitations: { type: Type.STRING },
            postalAddress: { type: Type.STRING, description: 'Verbatim street, city, state, postal code, or country address printed in the document, or empty string if absent.' },
            postalAddressSource: { type: Type.STRING, description: 'Origin of the postal address (e.g., Assignee Address, Author Affiliation, Correspondence Address).' },
          },
          required: ['title', 'abstract', 'labels', 'domainCategory', 'summaryProblem', 'summaryMechanism'],
        },
      },
    });

    const extracted = JSON.parse(response.text || '{}');
    res.json({
      document: {
        sourceType: extracted.sourceType === 'patent' ? 'patent' : 'uploaded',
        canonicalId: (extracted.canonicalId || filename.replace(/\.pdf$/i, '')).slice(0, 100),
        sourceUrl: '',
        title: extracted.title || filename,
        abstract: extracted.abstract || '',
        publicationDate: extracted.publicationDate || new Date().toISOString().slice(0, 10),
        filingDate: '',
        status: 'Uploaded PDF',
        creators: Array.isArray(extracted.creators) ? extracted.creators : [],
        organizations: Array.isArray(extracted.organizations) ? extracted.organizations : [],
        classifications: Array.isArray(extracted.classifications) ? extracted.classifications : [],
        claims: Array.isArray(extracted.claims) ? extracted.claims : [],
        figureUrls: [],
        citedIds: [],
        labels: Array.isArray(extracted.labels) ? extracted.labels : [],
        domainCategory: extracted.domainCategory || 'Uploaded Research',
        maturityStage: extracted.maturityStage || 'Prototype / Lab',
        summaryProblem: extracted.summaryProblem || '',
        summaryMechanism: extracted.summaryMechanism || '',
        summaryClaims: extracted.summaryClaims || '',
        summaryLimitations: extracted.summaryLimitations || '',
        figureCaptions: [],
        postalAddress: typeof extracted.postalAddress === 'string' ? extracted.postalAddress.trim().slice(0, 260) : '',
        postalAddressSource: typeof extracted.postalAddressSource === 'string' ? extracted.postalAddressSource.trim().slice(0, 120) : '',
      },
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'PDF extraction failed.',
    });
  }
});

// Automated Image Rendering Analysis of Attached Patent Diagrams / Line Drawings
folioRouter.post('/documents/analyze-diagram', async (req, res) => {
  try {
    const figureUrl = typeof req.body?.figureUrl === 'string' ? req.body.figureUrl : '';
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/png';
    const title = typeof req.body?.title === 'string' ? req.body.title : 'Patent Figure';
    const abstract = typeof req.body?.abstract === 'string' ? req.body.abstract : '';
    const claims = Array.isArray(req.body?.claims) ? req.body.claims.slice(0, 6).join('\n') : '';
    const figureIndex = typeof req.body?.figureIndex === 'number' ? req.body.figureIndex + 1 : 1;

    let base64Payload = imageBase64;
    let resolvedMime = mimeType;

    if (figureUrl) {
      if (!isAllowedPatentImageUrl(figureUrl)) {
        res.status(400).json({ error: 'Invalid patent figure URL host.' });
        return;
      }
      const imgResp = await fetch(figureUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FolioAndClaimResearch/1.0)' },
        signal: AbortSignal.timeout(12000),
      });
      if (!imgResp.ok) {
        res.status(502).json({ error: 'Could not download patent diagram for analysis.' });
        return;
      }
      resolvedMime = imgResp.headers.get('content-type') || 'image/png';
      base64Payload = Buffer.from(await imgResp.arrayBuffer()).toString('base64');
    }

    if (!base64Payload) {
      res.status(400).json({ error: 'Provide a patent diagram image URL or uploaded image.' });
      return;
    }

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: resolvedMime,
              data: base64Payload,
            },
          },
          {
            text: `Inspect this patent line drawing (Figure ${figureIndex} for "${title}"). Identify visible reference numerals (e.g., 100, 102, 204), component parts, and structural flow in relation to the specification context.\n\nAbstract: ${abstract.slice(0, 1800)}\nClaims: ${claims.slice(0, 2200)}`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            figureTitle: { type: Type.STRING, description: 'Concise figure label such as FIG. 1 — Layered Architecture' },
            caption: { type: Type.STRING, description: 'Clear 2-3 sentence explanation of the diagram mechanics.' },
            callouts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  numeral: { type: Type.STRING },
                  component: { type: Type.STRING },
                  role: { type: Type.STRING },
                },
                required: ['numeral', 'component', 'role'],
              },
            },
          },
          required: ['figureTitle', 'caption', 'callouts'],
        },
      },
    });

    res.json({ diagramAnalysis: JSON.parse(response.text || '{}') });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Diagram analysis failed.',
    });
  }
});

// Reconstruct 3D Volume & Multi-Part CAD Assembly from 2D Patent Line Drawing
folioRouter.post('/documents/reconstruct-3d', async (req, res) => {
  try {
    const figureUrl = typeof req.body?.figureUrl === 'string' ? req.body.figureUrl : '';
    const imageBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/png';
    const title = typeof req.body?.title === 'string' ? req.body.title : 'Patent Apparatus';
    const abstract = typeof req.body?.abstract === 'string' ? req.body.abstract : '';
    const claims = Array.isArray(req.body?.claims) ? req.body.claims.slice(0, 5).join('\n') : '';
    const callouts: Array<{ numeral?: string; component?: string; role?: string }> = Array.isArray(
      req.body?.callouts
    )
      ? req.body.callouts
          .slice(0, 16)
          .filter(
            (c: unknown): c is { numeral?: string; component?: string; role?: string } =>
              Boolean(c && typeof c === 'object')
          )
      : [];

    let base64Payload = imageBase64;
    let resolvedMime = mimeType;

    if (figureUrl) {
      if (!isAllowedPatentImageUrl(figureUrl)) {
        res.status(400).json({ error: 'Invalid patent figure URL host.' });
        return;
      }
      const imgResp = await fetch(figureUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FolioAndClaimResearch/1.0)' },
        signal: AbortSignal.timeout(12000),
      });
      if (!imgResp.ok) {
        res.status(502).json({ error: 'Could not download patent diagram for 3D reconstruction.' });
        return;
      }
      resolvedMime = imgResp.headers.get('content-type') || 'image/png';
      base64Payload = Buffer.from(await imgResp.arrayBuffer()).toString('base64');
    }

    if (!base64Payload) {
      res.status(400).json({ error: 'Provide a 2D patent line drawing image to reconstruct a 3D volume.' });
      return;
    }

    const calloutsContext =
      callouts.length > 0
        ? `\n\nLabelled Line-Diagram Annotations (MUST preserve and map each of these reference numerals and names onto the corresponding 3D components):\n${callouts
            .map((c) => `- #${c.numeral || '?'}: ${c.component || 'Component'} (${c.role || ''})`)
            .join('\n')}`
        : '\n\nRead all visible reference numerals and text labels directly on the 2D patent line drawing and preserve their exact numerals, names, and roles in the 3D components.';

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: resolvedMime,
              data: base64Payload,
            },
          },
          {
            text: `Convert this 2D patent line drawing for "${title}" into a complete, geometrically faithful 3D volumetric CAD assembly centered around origin (0,0,0) within a [-2.2, 2.2] bounding volume. Trace EVERY distinct mechanical sub-shape, structural frame, housing, rotating disc/drum, curved shield/concave, conduit/hose, bracket, and interior layer visible across the full 2D diagram (produce 6 to 14 distinct parts—do NOT omit peripheral or secondary shapes). Use rotX/rotY/rotZ (in degrees) to orient vertical discs, horizontal rollers/augers, or angled deflectors accurately. Use "perforated_disc" for discs with apertures, "arc_plate" for curved concave/deflector shields, "tube" with path3D for hoses/pipes/frame rails, "polygon" with contour2D for irregular profiles, and "cone" for tapered funnels/nozzles.${calloutsContext}\n\nAbstract: ${abstract.slice(0, 1500)}\nClaims: ${claims.slice(0, 1800)}`,
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            renderTitle: { type: Type.STRING },
            summary: { type: Type.STRING },
            volumeMode: {
              type: Type.STRING,
              description: 'One of: layered_stack, cylindrical_core, mechanical_housing',
            },
            components: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  numeral: { type: Type.STRING },
                  name: { type: Type.STRING },
                  role: { type: Type.STRING },
                  shape: {
                    type: Type.STRING,
                    description:
                      'One of: plate, box, cylinder, cone, ring, dome, housing, arc_plate, perforated_disc, tube, polygon',
                  },
                  width: { type: Type.NUMBER, description: 'X extent from 0.15 to 3.6' },
                  height: { type: Type.NUMBER, description: 'Y thickness/height from 0.06 to 2.4' },
                  depth: { type: Type.NUMBER, description: 'Z extent from 0.15 to 3.2' },
                  posX: { type: Type.NUMBER, description: 'Center X (-1.8 to 1.8)' },
                  posY: { type: Type.NUMBER, description: 'Center Y (-1.6 to 1.6)' },
                  posZ: { type: Type.NUMBER, description: 'Center Z (-1.6 to 1.6)' },
                  rotX: { type: Type.NUMBER, description: 'Rotation around X axis in degrees (-180 to 180)' },
                  rotY: { type: Type.NUMBER, description: 'Rotation around Y axis in degrees (-180 to 180)' },
                  rotZ: { type: Type.NUMBER, description: 'Rotation around Z axis in degrees (-180 to 180)' },
                  holeCount: { type: Type.INTEGER, description: 'Optional aperture count (4-24) for perforated_disc' },
                  arcDegrees: { type: Type.NUMBER, description: 'Optional sweep angle (30-270) for arc_plate' },
                  contour2D: {
                    type: Type.ARRAY,
                    description: 'Optional closed 2D polygon vertices normalized in [-1, 1] for shape="polygon"',
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        x: { type: Type.NUMBER },
                        y: { type: Type.NUMBER },
                      },
                      required: ['x', 'y'],
                    },
                  },
                  path3D: {
                    type: Type.ARRAY,
                    description: 'Optional 3D spline points in [-1.5, 1.5] for shape="tube"',
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        x: { type: Type.NUMBER },
                        y: { type: Type.NUMBER },
                        z: { type: Type.NUMBER },
                      },
                      required: ['x', 'y', 'z'],
                    },
                  },
                  materialKind: {
                    type: Type.STRING,
                    description: 'One of: brushed_metal, ceramic, polymer, electrolyte, copper, translucent_shell',
                  },
                  colorHex: { type: Type.STRING, description: 'Hex color like #3B82F6' },
                  opacity: { type: Type.NUMBER, description: '0.25 to 1.0' },
                },
                required: [
                  'numeral',
                  'name',
                  'role',
                  'shape',
                  'width',
                  'height',
                  'depth',
                  'posX',
                  'posY',
                  'posZ',
                  'materialKind',
                  'colorHex',
                  'opacity',
                ],
              },
            },
          },
          required: ['renderTitle', 'summary', 'volumeMode', 'components'],
        },
      },
    });

    const rawBlueprint = JSON.parse(response.text || '{}') as {
      renderTitle?: string;
      summary?: string;
      volumeMode?: string;
      components?: Array<Record<string, unknown>>;
    };
    const sanitizedComponents = Array.isArray(rawBlueprint.components)
      ? rawBlueprint.components.map((c) => {
          const rawHex = typeof c.colorHex === 'string' ? c.colorHex.trim() : '#64748b';
          const colorHex = /^#[0-9a-fA-F]{3,8}$/.test(rawHex) ? rawHex : '#64748b';
          return {
            ...c,
            colorHex,
            opacity:
              typeof c.opacity === 'number' && Number.isFinite(c.opacity)
                ? Math.min(1, Math.max(0.22, c.opacity))
                : 0.9,
          };
        })
      : [];

    res.json({
      volumeBlueprint: {
        ...rawBlueprint,
        components: sanitizedComponents,
      },
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : '3D volume reconstruction failed.',
    });
  }
});

// Automated Link Analysis + Trend / Technology Trajectory Synthesis
folioRouter.post('/portfolio/analyze-network', async (req, res) => {
  try {
    const docs = Array.isArray(req.body?.documents) ? req.body.documents : [];
    if (docs.length === 0) {
      res.status(400).json({ error: 'Add at least one document to analyze links and trends.' });
      return;
    }

    const ai = getGeminiClient();
    const compactDocs = docs.slice(0, 25).map((d: Record<string, unknown>) => ({
      id: d.id || d.canonicalId,
      canonicalId: d.canonicalId,
      sourceType: d.sourceType,
      title: d.title,
      publicationDate: d.publicationDate,
      filingDate: d.filingDate,
      creators: d.creators,
      organizations: d.organizations,
      classifications: d.classifications,
      labels: d.labels,
    }));

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Analyze this portfolio of patents and academic papers to produce: (1) a normalized technology trend & timeline narrative identifying inflection years and convergence between academic research and patent filings, and (2) inferred cross-document collaboration or technology links between individuals and organizations.\n\nDocuments:\n${JSON.stringify(compactDocs)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            trendHeadline: { type: Type.STRING },
            trendNarrative: { type: Type.STRING },
            emergingThemes: { type: Type.ARRAY, items: { type: Type.STRING } },
            keyInflections: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  year: { type: Type.STRING },
                  event: { type: Type.STRING },
                },
                required: ['year', 'event'],
              },
            },
            inferredLinks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sourceEntity: { type: Type.STRING },
                  targetEntity: { type: Type.STRING },
                  relationship: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                },
                required: ['sourceEntity', 'targetEntity', 'relationship', 'rationale'],
              },
            },
          },
          required: ['trendHeadline', 'trendNarrative', 'emergingThemes', 'keyInflections', 'inferredLinks'],
        },
      },
    });

    res.json({ intelligence: JSON.parse(response.text || '{}') });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Network and trend analysis failed.',
    });
  }
});

// Prior-Art & Academic Literature Comparison Matrix
folioRouter.post('/portfolio/compare', async (req, res) => {
  try {
    const targetDoc = req.body?.targetDoc;
    const referenceDocs = Array.isArray(req.body?.referenceDocs) ? req.body.referenceDocs : [];
    if (!targetDoc || referenceDocs.length === 0) {
      res.status(400).json({ error: 'Select one target document and at least one reference document.' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = `Compare the target patent/document against the reference prior art (patents and academic papers). Break down the target into 4-7 distinct technical claim elements and assess overlap for each element.\n\nTARGET:\n${JSON.stringify({
      canonicalId: targetDoc.canonicalId,
      title: targetDoc.title,
      abstract: String(targetDoc.abstract || '').slice(0, 2500),
      claims: Array.isArray(targetDoc.claims) ? targetDoc.claims.slice(0, 6) : [],
    })}\n\nREFERENCES:\n${JSON.stringify(
      referenceDocs.slice(0, 5).map((r: Record<string, unknown>) => ({
        canonicalId: r.canonicalId,
        sourceType: r.sourceType,
        title: r.title,
        abstract: String(r.abstract || '').slice(0, 1800),
        claims: Array.isArray(r.claims) ? r.claims.slice(0, 4) : [],
      }))
    )}`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            synthesis: { type: Type.STRING },
            rows: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  claimElement: { type: Type.STRING },
                  overlapLevel: { type: Type.STRING, description: 'Strong Overlap, Partial Overlap, or Novel Delta' },
                  matchedReferenceId: { type: Type.STRING },
                  evidence: { type: Type.STRING },
                  delta: { type: Type.STRING },
                },
                required: ['claimElement', 'overlapLevel', 'matchedReferenceId', 'evidence', 'delta'],
              },
            },
          },
          required: ['synthesis', 'rows'],
        },
      },
    });

    res.json({ comparison: JSON.parse(response.text || '{}') });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Prior-art comparison failed.',
    });
  }
});

// Grounded Q&A across active portfolio documents
folioRouter.post('/portfolio/ask', async (req, res) => {
  try {
    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const documents = Array.isArray(req.body?.documents) ? req.body.documents : [];
    if (!question) {
      res.status(400).json({ error: 'Enter a question for the analyst.' });
      return;
    }

    const ai = getGeminiClient();
    const contextDocs = documents.slice(0, 12).map((d: Record<string, unknown>) => ({
      canonicalId: d.canonicalId,
      sourceType: d.sourceType,
      title: d.title,
      organizations: d.organizations,
      publicationDate: d.publicationDate,
      abstract: String(d.abstract || '').slice(0, 1400),
      claims: Array.isArray(d.claims) ? d.claims.slice(0, 3) : [],
    }));

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Portfolio Context:\n${JSON.stringify(contextDocs)}\n\nResearcher Question: ${question}`,
      config: {
        systemInstruction: 'Answer using only the provided agricultural equipment patents and academic papers, citing canonical IDs (like US10617056B2 or DOI) inline. Keep your response concise, analytical, and structured.',
      },
    });

    res.json({ answer: response.text || 'No response generated.' });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Analyst query failed.',
    });
  }
});

// Extract verbatim postal/geographic address printed on a patent's official PDF or patents.google.com page
folioRouter.post('/patents/extract-address', async (req, res) => {
  try {
    const canonicalId = typeof req.body?.canonicalId === 'string' ? req.body.canonicalId.trim() : '';
    const sourceUrl = typeof req.body?.sourceUrl === 'string' ? req.body.sourceUrl.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    if (!canonicalId && !sourceUrl) {
      res.status(400).json({ error: 'Provide a patent publication number or URL.' });
      return;
    }

    const cleanId = extractPatentId(sourceUrl || canonicalId) || canonicalId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    const pdfUrl = await fetchPatentPdfUrl(cleanId);
    const ai = getGeminiClient();

    const extractPrompt = `Inspect the front page / bibliographic header of patent ${cleanId}${title ? ` ("${title}")` : ''} and extract ONLY postal or geographic addresses explicitly printed in the patent document itself (Field (73) Assignee city/state/postal address, Field (71) Applicant address, Field (72) Inventor residence city/state/country, or Field (74) Attorney/Agent correspondence address if printed).
Rules:
1. NEVER guess, extrapolate, or retrieve an address from memory. If a street number is not printed, return the exact city, state/province, postal code, and country printed on the patent.
2. Prefer the Assignee / Applicant postal address for primaryPostalAddress when available; otherwise use the primary Inventor residence city/state/country printed on the patent.
3. Format primaryPostalAddress cleanly for geocoding (e.g., "Kent, WA, USA" or "21218 76th Ave S, Kent, WA 98032, USA").`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        found: { type: Type.BOOLEAN },
        primaryPostalAddress: { type: Type.STRING },
        postalAddressSource: { type: Type.STRING },
        listedLocations: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              role: { type: Type.STRING, description: 'Assignee, Applicant, Inventor, or Correspondence' },
              entity: { type: Type.STRING },
              address: { type: Type.STRING },
            },
            required: ['role', 'entity', 'address'],
          },
        },
      },
      required: ['found', 'primaryPostalAddress', 'postalAddressSource'],
    };

    let rawJson = '{}';

    if (pdfUrl) {
      const pdfResp = await fetch(pdfUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FolioAndClaimResearch/1.0)' },
        signal: AbortSignal.timeout(15000),
      });
      if (pdfResp.ok) {
        const pdfBuf = Buffer.from(await pdfResp.arrayBuffer());
        if (pdfBuf.length > 0 && pdfBuf.length <= 12 * 1024 * 1024) {
          const resp = await ai.models.generateContent({
            model: GEMINI_MODEL,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: pdfBuf.toString('base64'),
                  },
                },
                { text: extractPrompt },
              ],
            },
            config: {
              responseMimeType: 'application/json',
              responseSchema,
            },
          });
          rawJson = resp.text || '{}';
        }
      }
    }

    if (rawJson === '{}') {
      const canonicalUrl = `https://patents.google.com/patent/${encodeURIComponent(cleanId)}/en`;
      const resp = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: `${extractPrompt}\n\nPatent URL: ${canonicalUrl}`,
        config: {
          tools: [{ urlContext: {} }],
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
      rawJson = resp.text || '{}';
    }

    const parsed = JSON.parse(rawJson) as {
      found?: boolean;
      primaryPostalAddress?: string;
      postalAddressSource?: string;
      listedLocations?: Array<{ role: string; entity: string; address: string }>;
    };

    res.json({
      canonicalId: cleanId,
      pdfUrl: pdfUrl || '',
      found: Boolean(parsed.found && parsed.primaryPostalAddress?.trim()),
      primaryPostalAddress: (parsed.primaryPostalAddress || '').trim().slice(0, 260),
      postalAddressSource: (parsed.postalAddressSource || `Patent ${cleanId} Front Page`).trim().slice(0, 120),
      listedLocations: Array.isArray(parsed.listedLocations) ? parsed.listedLocations.slice(0, 6) : [],
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to extract postal address from patent.',
    });
  }
});

// Server-side Geocoding API v4 Proxy (avoids browser CORS and enforces 12h bounded cache <= 30-day ToS limit)
interface CachedGeocodeResult {
  expiresAt: number;
  data: {
    lat: number;
    lng: number;
    formattedAddress: string;
    placeId: string;
    granularity: string;
  };
}
const geocodeCache = new Map<string, CachedGeocodeResult>();
const GEOCODE_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

folioRouter.post('/maps/geocode', async (req, res) => {
  try {
    const address = typeof req.body?.address === 'string' ? req.body.address.trim() : '';
    const regionCode = typeof req.body?.regionCode === 'string' ? req.body.regionCode.trim() : '';
    if (!address || address.length > 300) {
      res.status(400).json({ error: 'Provide a valid postal address (1-300 characters).' });
      return;
    }

    const mapsApiKey = process.env.VITE_GOOGLE_MAPS_API_KEY;
    if (!mapsApiKey) {
      res.status(503).json({ error: 'Google Maps API key is not configured on the server.' });
      return;
    }

    const cacheKey = `${address.toLowerCase()}::${regionCode.toLowerCase()}`;
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ result: cached.data, cached: true });
      return;
    }

    const params = new URLSearchParams({ languageCode: 'en' });
    if (regionCode && /^[a-zA-Z]{2}$/.test(regionCode)) {
      params.set('regionCode', regionCode.toLowerCase());
    }

    const endpoint = `https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(address)}?${params.toString()}`;
    const gmpRes = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': mapsApiKey,
        'X-Goog-FieldMask':
          'results.placeId,results.location,results.formattedAddress,results.granularity',
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
      },
      signal: AbortSignal.timeout(10000),
    });

    const payload = (await gmpRes.json().catch(() => ({}))) as {
      results?: Array<{
        placeId?: string;
        formattedAddress?: string;
        granularity?: string;
        location?: { latitude?: number; longitude?: number };
      }>;
      error?: { code?: number; message?: string; status?: string };
    };

    if (!gmpRes.ok) {
      const statusCode = gmpRes.status === 429 ? 429 : gmpRes.status === 403 ? 403 : 502;
      res.status(statusCode).json({
        error: payload.error?.message || `Geocoding request failed (${gmpRes.status}).`,
        status: payload.error?.status || 'GEOCODE_ERROR',
      });
      return;
    }

    const first = payload.results?.[0];
    if (
      !first ||
      typeof first.location?.latitude !== 'number' ||
      typeof first.location?.longitude !== 'number'
    ) {
      res.status(404).json({ error: `No geographic coordinates found for "${address}".` });
      return;
    }

    const resultData = {
      lat: first.location.latitude,
      lng: first.location.longitude,
      formattedAddress: first.formattedAddress || address,
      placeId: first.placeId || '',
      granularity: first.granularity || 'APPROXIMATE',
    };

    if (geocodeCache.size > 250) {
      const oldestKey = geocodeCache.keys().next().value;
      if (oldestKey) geocodeCache.delete(oldestKey);
    }
    geocodeCache.set(cacheKey, {
      expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS,
      data: resultData,
    });

    res.json({ result: resultData, cached: false });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to geocode patent postal address.',
    });
  }
});

// Safe, allowlist-based application source ZIP download endpoint
const APP_EXPORT_ALLOWED_ROOT_FILES = [
  'index.html',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'server.ts',
  'eslint.config.mjs',
  'firestore.rules',
  'firebase-blueprint.json',
  'firebase-applet-config.json',
  'metadata.json',
  '.env.example',
  '.gitignore',
] as const;

const APP_EXPORT_ALLOWED_DIRS = ['src', 'server'] as const;
const APP_EXPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;
const APP_EXPORT_MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const APP_EXPORT_MAX_FILES = 500;
const APP_EXPORT_WINDOW_MS = 60 * 1000;
const APP_EXPORT_MAX_REQ_PER_WINDOW = 12;
const appExportRateBuckets = new Map<string, number[]>();

function isExcludedExportName(name: string): boolean {
  const lower = name.toLowerCase();
  if (
    lower === 'node_modules' ||
    lower === 'dist' ||
    lower === '.git' ||
    lower === '.aistudio' ||
    lower === '.gmp_cache' ||
    lower === '.ds_store' ||
    lower === 'thumbs.db'
  ) {
    return true;
  }
  if (/^\.env(\.|$)/i.test(name) && lower !== '.env.example') {
    return true;
  }
  if (/\.(pem|key|p12|pfx|zip|log)$/i.test(name)) {
    return true;
  }
  return false;
}

folioRouter.get('/export/app-source-zip', async (req, res) => {
  try {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (appExportRateBuckets.get(clientIp) || []).filter(
      (ts) => now - ts < APP_EXPORT_WINDOW_MS
    );
    if (recent.length >= APP_EXPORT_MAX_REQ_PER_WINDOW) {
      res.status(429).json({ error: 'Too many archive export requests. Please wait a minute and try again.' });
      return;
    }
    recent.push(now);
    appExportRateBuckets.set(clientIp, recent);
    if (appExportRateBuckets.size > 200) {
      const oldestIp = appExportRateBuckets.keys().next().value;
      if (oldestIp) appExportRateBuckets.delete(oldestIp);
    }

    const projectRoot = path.resolve(__dirname);
    const rootPrefix = projectRoot.endsWith(path.sep) ? projectRoot : `${projectRoot}${path.sep}`;
    const zip = new JSZip();

    let totalBytes = 0;
    let fileCount = 0;

    const addSafeFile = async (absPath: string, zipRelPath: string) => {
      if (fileCount >= APP_EXPORT_MAX_FILES) {
        return;
      }
      const resolved = path.resolve(absPath);
      if (!resolved.startsWith(rootPrefix)) {
        return;
      }
      let stat;
      try {
        stat = await fs.lstat(resolved);
      } catch {
        return;
      }
      if (stat.isSymbolicLink() || !stat.isFile()) {
        return;
      }
      if (stat.size > APP_EXPORT_MAX_FILE_BYTES || totalBytes + stat.size > APP_EXPORT_MAX_TOTAL_BYTES) {
        return;
      }
      const content = await fs.readFile(resolved);
      zip.file(zipRelPath.split(path.sep).join('/'), content);
      totalBytes += content.length;
      fileCount += 1;
    };

    const walkAllowedDir = async (relDir: string) => {
      const absDir = path.resolve(projectRoot, relDir);
      if (!absDir.startsWith(rootPrefix)) {
        return;
      }
      let dirStat;
      try {
        dirStat = await fs.lstat(absDir);
      } catch {
        return;
      }
      if (dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
        return;
      }
      const entries = await fs.readdir(absDir, { withFileTypes: true });
      for (const entry of entries) {
        if (isExcludedExportName(entry.name) || entry.isSymbolicLink()) {
          continue;
        }
        const childRel = path.join(relDir, entry.name);
        const childAbs = path.resolve(projectRoot, childRel);
        if (!childAbs.startsWith(rootPrefix)) {
          continue;
        }
        if (entry.isDirectory()) {
          await walkAllowedDir(childRel);
        } else if (entry.isFile()) {
          await addSafeFile(childAbs, childRel);
        }
      }
    };

    for (const rootFile of APP_EXPORT_ALLOWED_ROOT_FILES) {
      await addSafeFile(path.resolve(projectRoot, rootFile), rootFile);
    }
    for (const allowedDir of APP_EXPORT_ALLOWED_DIRS) {
      await walkAllowedDir(allowedDir);
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    const readmeText = [
      '# Folio & Claim — Patent & Academic Literature Workspace',
      '',
      `Exported: ${new Date().toISOString()}`,
      `Included source files: ${fileCount}`,
      '',
      '## Local Setup',
      '1. Copy `.env.example` to `.env` and set your own keys:',
      '   - `GEMINI_API_KEY` (required for AI synthesis, TRL grading, and PDF extraction)',
      '   - `VITE_GOOGLE_MAPS_API_KEY` (optional, required for the Geospatial Patent Map tab)',
      '2. Install dependencies:',
      '   ```bash',
      '   npm install',
      '   ```',
      '3. Start the full-stack dev server (Express + Vite on http://localhost:3000):',
      '   ```bash',
      '   npm run dev',
      '   ```',
      '',
      '## Production Build',
      '```bash',
      'npm run build',
      'npm start',
      '```',
      '',
      'Note: Local `.env` files, secrets, `node_modules`, and build artifacts are excluded from this archive.',
      '',
    ].join('\n');
    zip.file('README.md', readmeText);

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    const filename = `folio-and-claim-app-${dateStamp}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.send(zipBuffer);
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Unable to generate application ZIP archive.',
    });
  }
});


