import * as cheerio from 'cheerio';

export interface ParsedPatentData {
  sourceType: 'patent';
  canonicalId: string;
  sourceUrl: string;
  title: string;
  abstract: string;
  publicationDate: string;
  filingDate: string;
  status: string;
  creators: string[];
  organizations: string[];
  classifications: string[];
  claims: string[];
  figureUrls: string[];
  citedIds: string[];
  postalAddress?: string;
  postalAddressSource?: string;
  pdfUrl?: string;
}

export interface ParsedJournalData {
  sourceType: 'journal';
  canonicalId: string;
  sourceUrl: string;
  title: string;
  abstract: string;
  publicationDate: string;
  filingDate: string;
  status: string;
  creators: string[];
  organizations: string[];
  classifications: string[];
  claims: string[];
  figureUrls: string[];
  citedIds: string[];
  citationCount?: number;
  venue?: string;
}

const ALLOWED_IMAGE_HOSTS = new Set([
  'patentimages.storage.googleapis.com',
  'patents.google.com',
]);

export function extractPatentId(input: string): string | null {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/patents\.google\.com\/patent\/([A-Z0-9]+)(?:\/|$|\?)/i);
  if (urlMatch?.[1]) {
    return urlMatch[1].toUpperCase();
  }
  const idMatch = trimmed.match(/^([A-Z]{2}[0-9]{4,}[A-Z0-9]*)$/i);
  if (idMatch?.[1]) {
    return idMatch[1].toUpperCase();
  }
  return null;
}

export function isAllowedPatentImageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && ALLOWED_IMAGE_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

export function isAgriculturalEquipmentPatent(patent: ParsedPatentData): boolean {
  const hasAgCpc = patent.classifications.some((code) => /^A01[BCDFGHJKLMNP]?/i.test(code.trim()));
  if (hasAgCpc) return true;
  const corpus = `${patent.title} ${patent.abstract}`.toLowerCase();
  return /\b(agricultur\w*|tractor\w*|harvester\w*|combine\b|planter\w*|seeder\w*|seed meter\w*|tillage|plough\w*|plow\w*|cultivator\w*|sprayer\w*|mower\w*|baler\w*|forage|furrow\w*|thresher\w*|threshing|weeder\w*|crop\b|irrigation|fertilizer\w*|implement\b|header\b)\b/.test(
    corpus
  );
}

export function inventorMatchesPatent(inventorName: string, patent: ParsedPatentData): boolean {
  const normalizeTokens = (raw: string) =>
    raw
      .toLowerCase()
      .replace(/[.,]/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

  const targetTokens = normalizeTokens(inventorName);
  if (targetTokens.length === 0) return false;
  const targetLast = targetTokens[targetTokens.length - 1];
  const targetFirst = targetTokens[0];

  return patent.creators.some((creator) => {
    const cTokens = normalizeTokens(creator);
    if (cTokens.length === 0) return false;
    const hasLast = cTokens.includes(targetLast);
    if (!hasLast) return false;
    if (targetTokens.length === 1) return true;
    return cTokens.some((tok) => tok === targetFirst || (targetFirst.length >= 2 && tok[0] === targetFirst[0] && tok.length <= 2) || (tok.length >= 2 && targetFirst.length <= 2 && tok[0] === targetFirst[0]));
  });
}

const ORG_LEGAL_SUFFIXES = new Set([
  'llc', 'inc', 'corp', 'corporation', 'company', 'co', 'ltd', 'limited',
  'gmbh', 'ag', 'sa', 'bv', 'plc', 'lp', 'llp', 'holdings', 'holding',
  'group', 'technologies', 'technology', 'industries', 'manufacturing',
]);

export function organizationMatchesPatent(orgName: string, patent: ParsedPatentData): boolean {
  const coreTokens = (raw: string) =>
    raw
      .toLowerCase()
      .replace(/[.,&\-/()]/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 1 && !ORG_LEGAL_SUFFIXES.has(t));

  const target = coreTokens(orgName);
  if (target.length === 0) return true;

  return patent.organizations.some((assignee) => {
    const aTokens = coreTokens(assignee);
    if (aTokens.length === 0) return false;
    const matches = target.filter((t) => aTokens.includes(t));
    return matches.length >= Math.min(target.length, 2) || (target.length === 1 && matches.length === 1);
  });
}

function dedupeStrings(items: string[], maxItems: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.replace(/\s+/g, ' ').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

export async function fetchGooglePatent(patentIdRaw: string): Promise<ParsedPatentData | null> {
  const cleanId = extractPatentId(patentIdRaw) || patentIdRaw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!cleanId || cleanId.length < 5 || cleanId.length > 32) {
    return null;
  }

  const targetUrl = `https://patents.google.com/patent/${encodeURIComponent(cleanId)}/en`;
  try {
    const response = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; FolioAndClaimResearch/1.0)',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(12000),
    });

    if (!response.ok) {
      return null;
    }

    const html = await response.text();
    const $ = cheerio.load(html);

    const dcTitle = $('meta[name="DC.title"]').attr('content')?.trim();
    const itempropTitle = $('[itemprop="title"]').first().text().trim();
    const h1Title = $('span[itemprop="title"]').first().text().trim() || $('h1').first().text().trim();
    const title = (dcTitle || itempropTitle || h1Title || cleanId).replace(/\s+/g, ' ').trim();

    const abstractSection =
      $('section[itemprop="abstract"] .abstract').text().trim() ||
      $('section[itemprop="abstract"]').text().replace(/^Abstract\s*/i, '').trim() ||
      $('meta[name="DC.description"]').attr('content')?.trim() ||
      '';

    const creatorsRaw: string[] = [];
    $('meta[name="DC.contributor"][scheme="inventor"]').each((_, el) => {
      const val = $(el).attr('content');
      if (val) creatorsRaw.push(val);
    });
    $('[itemprop="inventor"]').each((_, el) => {
      creatorsRaw.push($(el).text());
    });

    const orgsRaw: string[] = [];
    $('meta[name="DC.contributor"][scheme="assignee"]').each((_, el) => {
      const val = $(el).attr('content');
      if (val) orgsRaw.push(val);
    });
    $('dd[itemprop="assigneeCurrent"], dd[itemprop="assigneeOriginal"]').each((_, el) => {
      orgsRaw.push($(el).text());
    });

    const publicationDate =
      $('meta[name="DC.date"][scheme="issue"]').attr('content')?.trim() ||
      $('[itemprop="publicationDate"]').first().text().trim() ||
      $('time[itemprop="publicationDate"]').first().attr('datetime')?.trim() ||
      '';

    const filingDate =
      $('meta[name="DC.date"][scheme="dateSubmitted"]').attr('content')?.trim() ||
      $('[itemprop="filingDate"]').first().text().trim() ||
      $('time[itemprop="filingDate"]').first().attr('datetime')?.trim() ||
      '';

    const cpcRaw: string[] = [];
    $('[itemprop="classifications"] [itemprop="Code"], span[itemprop="Code"]').each((_, el) => {
      cpcRaw.push($(el).text());
    });

    const claimsRaw: string[] = [];
    $('section[itemprop="claims"] .claim-text, section[itemprop="claims"] [itemprop="content"] .claim').each((_, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text && text.length > 10) {
        claimsRaw.push(text.slice(0, 1800));
      }
    });
    if (claimsRaw.length === 0) {
      $('div.claim-text').each((_, el) => {
        const text = $(el).text().replace(/\s+/g, ' ').trim();
        if (text && text.length > 10) {
          claimsRaw.push(text.slice(0, 1800));
        }
      });
    }

    const figureUrlsRaw: string[] = [];
    $('meta[itemprop="full"]').each((_, el) => {
      const content = $(el).attr('content');
      if (content && isAllowedPatentImageUrl(content)) {
        figureUrlsRaw.push(content);
      }
    });
    $('img[itemprop="thumbnail"], figure img, section[itemprop="images"] img').each((_, el) => {
      const src = $(el).attr('src');
      if (src) {
        const normalized = src.startsWith('//') ? `https:${src}` : src;
        if (isAllowedPatentImageUrl(normalized)) {
          figureUrlsRaw.push(normalized);
        }
      }
    });
    const regexMatches = html.match(/https:\/\/patentimages\.storage\.googleapis\.com\/[^\s"'<>]+\.(?:png|jpg|jpeg)/gi) || [];
    for (const matchUrl of regexMatches) {
      if (isAllowedPatentImageUrl(matchUrl)) {
        figureUrlsRaw.push(matchUrl);
      }
    }

    const citedRaw: string[] = [];
    $('tr[itemprop="backwardReferences"] [itemprop="publicationNumber"], tr[itemprop="backwardReferencesOrig"] [itemprop="publicationNumber"]').each((_, el) => {
      citedRaw.push($(el).text());
    });

    const rawPdfUrl =
      $('meta[name="citation_pdf_url"]').attr('content')?.trim() ||
      $('a[href*="patentimages.storage.googleapis.com"][href$=".pdf"]').first().attr('href')?.trim() ||
      '';
    const pdfUrl = rawPdfUrl && isAllowedPatentImageUrl(rawPdfUrl) ? rawPdfUrl : undefined;

    const legalStatus =
      $('[itemprop="ifiStatus"]').first().text().trim() ||
      (cleanId.includes('B') ? 'Granted Patent' : cleanId.includes('A') ? 'Published Application' : 'Patent Record');

    if (!title || (title === cleanId && !abstractSection && claimsRaw.length === 0)) {
      return null;
    }

    return {
      sourceType: 'patent',
      canonicalId: cleanId,
      sourceUrl: targetUrl,
      title: title.slice(0, 380),
      abstract: abstractSection.replace(/\s+/g, ' ').trim().slice(0, 7500),
      publicationDate: publicationDate.slice(0, 40),
      filingDate: filingDate.slice(0, 40),
      status: legalStatus.slice(0, 60),
      creators: dedupeStrings(creatorsRaw, 20),
      organizations: dedupeStrings(orgsRaw, 15),
      classifications: dedupeStrings(cpcRaw, 20),
      claims: dedupeStrings(claimsRaw, 40),
      figureUrls: dedupeStrings(figureUrlsRaw, 16),
      citedIds: dedupeStrings(citedRaw, 30),
      ...(pdfUrl ? { pdfUrl } : {}),
    };
  } catch {
    return null;
  }
}

export async function fetchPatentPdfUrl(patentIdRaw: string): Promise<string | null> {
  const cleanId = extractPatentId(patentIdRaw) || patentIdRaw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!cleanId || cleanId.length < 5 || cleanId.length > 32) return null;
  try {
    const response = await fetch(`https://patents.google.com/patent/${encodeURIComponent(cleanId)}/en`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; FolioAndClaimResearch/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return null;
    const html = await response.text();
    const $ = cheerio.load(html);
    const rawPdfUrl =
      $('meta[name="citation_pdf_url"]').attr('content')?.trim() ||
      $('a[href*="patentimages.storage.googleapis.com"][href$=".pdf"]').first().attr('href')?.trim() ||
      '';
    return rawPdfUrl && isAllowedPatentImageUrl(rawPdfUrl) ? rawPdfUrl : null;
  } catch {
    return null;
  }
}

export interface CitationReference {
  canonicalId: string;
  title: string;
  assignee: string;
  priorityDate: string;
  publicationDate: string;
  sourceUrl: string;
}

export interface PatentCitationData {
  canonicalId: string;
  backward: CitationReference[];
  forward: CitationReference[];
  totalBackward: number;
  totalForward: number;
}

const CITATION_CACHE = new Map<string, { data: PatentCitationData; expiresAt: number }>();
const CITATION_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export async function fetchPatentCitations(patentIdRaw: string): Promise<PatentCitationData | null> {
  const cleanId = extractPatentId(patentIdRaw) || patentIdRaw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!cleanId || cleanId.length < 5 || cleanId.length > 32) return null;

  const cached = CITATION_CACHE.get(cleanId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const response = await fetch(`https://patents.google.com/patent/${encodeURIComponent(cleanId)}/en`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; FolioAndClaimResearch/1.0)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) return null;

    const html = await response.text();
    const $ = cheerio.load(html);

    const parseRows = (selectors: string, maxItems: number): { items: CitationReference[]; total: number } => {
      const seen = new Set<string>();
      const all: CitationReference[] = [];

      $(selectors).each((_, el) => {
        const row = $(el);
        const pubRaw = row.find('[itemprop="publicationNumber"]').first().text().replace(/\s+/g, '').toUpperCase();
        if (!pubRaw || pubRaw === cleanId || seen.has(pubRaw)) return;
        seen.add(pubRaw);

        const title = row.find('[itemprop="title"]').first().text().replace(/\s+/g, ' ').trim();
        const assignee = row.find('[itemprop="assigneeOriginal"]').first().text().replace(/\s+/g, ' ').trim();
        const priorityDate = row.find('[itemprop="priorityDate"]').first().text().trim();
        const publicationDate = row.find('[itemprop="publicationDate"]').first().text().trim();

        all.push({
          canonicalId: pubRaw.slice(0, 40),
          title: title.slice(0, 240),
          assignee: assignee.slice(0, 120),
          priorityDate: priorityDate.slice(0, 20),
          publicationDate: publicationDate.slice(0, 20),
          sourceUrl: `https://patents.google.com/patent/${encodeURIComponent(pubRaw)}/en`,
        });
      });

      return { items: all.slice(0, maxItems), total: all.length };
    };

    const backwardParsed = parseRows(
      'tr[itemprop="backwardReferencesOrig"], tr[itemprop="backwardReferences"]',
      16
    );
    const forwardParsed = parseRows(
      'tr[itemprop="forwardReferencesOrig"], tr[itemprop="forwardReferences"]',
      16
    );

    const result: PatentCitationData = {
      canonicalId: cleanId,
      backward: backwardParsed.items,
      forward: forwardParsed.items,
      totalBackward: backwardParsed.total,
      totalForward: forwardParsed.total,
    };

    if (CITATION_CACHE.size >= 150) {
      const firstKey = CITATION_CACHE.keys().next().value;
      if (firstKey) CITATION_CACHE.delete(firstKey);
    }
    CITATION_CACHE.set(cleanId, { data: result, expiresAt: Date.now() + CITATION_CACHE_TTL_MS });

    return result;
  } catch {
    return null;
  }
}

function reconstructOpenAlexAbstract(invertedIndex: Record<string, number[]> | null | undefined): string {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words: string[] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && pos >= 0 && pos < 2000) {
        words[pos] = word;
      }
    }
  }
  return words.filter(Boolean).join(' ').slice(0, 7500);
}

export async function searchOpenAlexJournals(query: string, yearFrom?: number, yearTo?: number): Promise<ParsedJournalData[]> {
  try {
    const params = new URLSearchParams({
      search: query,
      'per-page': '6',
      mailto: 'research@folioandclaim.app',
    });
    const filters: string[] = [];
    if (yearFrom) filters.push(`from_publication_date:${yearFrom}-01-01`);
    if (yearTo) filters.push(`to_publication_date:${yearTo}-12-31`);
    if (filters.length > 0) {
      params.set('filter', filters.join(','));
    }

    const url = `https://api.openalex.org/works?${params.toString()}`;
    const res = await fetch(url, {
      headers: { 'Accept': 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const data = await res.json() as { results?: Array<Record<string, unknown>> };
    const results = Array.isArray(data.results) ? data.results : [];

    return results.map((work) => {
      const doiRaw = typeof work.doi === 'string' ? work.doi : '';
      const cleanDoi = doiRaw.replace(/^https?:\/\/doi\.org\//i, '');
      const openAlexId = typeof work.id === 'string' ? work.id.split('/').pop() || 'WORK' : 'WORK';
      const canonicalId = cleanDoi || openAlexId;
      const primaryLoc = (work.primary_location as Record<string, unknown> | undefined) || {};
      const sourceObj = (primaryLoc.source as Record<string, unknown> | undefined) || {};
      const venue = typeof sourceObj.display_name === 'string' ? sourceObj.display_name : 'Academic Journal';
      const landingUrl =
        (typeof primaryLoc.landing_page_url === 'string' && primaryLoc.landing_page_url) ||
        (doiRaw || (typeof work.id === 'string' ? work.id : 'https://openalex.org'));

      const authorships = Array.isArray(work.authorships) ? work.authorships : [];
      const creators: string[] = [];
      const orgs: string[] = [];
      for (const a of authorships) {
        const authObj = a as Record<string, unknown>;
        const author = authObj.author as Record<string, unknown> | undefined;
        if (author && typeof author.display_name === 'string') {
          creators.push(author.display_name);
        }
        const insts = Array.isArray(authObj.institutions) ? authObj.institutions : [];
        for (const inst of insts) {
          const instObj = inst as Record<string, unknown>;
          if (typeof instObj.display_name === 'string') {
            orgs.push(instObj.display_name);
          }
        }
      }

      const concepts = Array.isArray(work.concepts) ? work.concepts : [];
      const classifications = concepts
        .slice(0, 6)
        .map((c) => (c as Record<string, unknown>).display_name)
        .filter((v): v is string => typeof v === 'string');

      const pubDate = typeof work.publication_date === 'string'
        ? work.publication_date
        : typeof work.publication_year === 'number'
          ? String(work.publication_year)
          : '';

      const citedCount = typeof work.cited_by_count === 'number' ? work.cited_by_count : 0;
      const abstract = reconstructOpenAlexAbstract(
        work.abstract_inverted_index as Record<string, number[]> | undefined
      );

      const referencedWorks = Array.isArray(work.referenced_works)
        ? work.referenced_works.slice(0, 12).map((r) => String(r).split('/').pop() || String(r))
        : [];

      return {
        sourceType: 'journal' as const,
        canonicalId: canonicalId.slice(0, 120),
        sourceUrl: String(landingUrl).slice(0, 500),
        title: String(work.title || 'Untitled Paper').slice(0, 380),
        abstract: abstract || `Published in ${venue}. Citation count: ${citedCount}.`,
        publicationDate: pubDate.slice(0, 40),
        filingDate: '',
        status: `${venue} (${citedCount} citations)`.slice(0, 60),
        creators: dedupeStrings(creators, 20),
        organizations: dedupeStrings(orgs, 15),
        classifications: dedupeStrings(classifications, 15),
        claims: [],
        figureUrls: [],
        citedIds: dedupeStrings(referencedWorks, 25),
        citationCount: citedCount,
        venue,
      };
    });
  } catch {
    return [];
  }
}

export async function searchArxivPapers(query: string): Promise<ParsedJournalData[]> {
  try {
    const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&start=0&max_results=4`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const $ = cheerio.load(xml, { xmlMode: true });
    const items: ParsedJournalData[] = [];

    $('entry').each((_, el) => {
      const entry = $(el);
      const idUrl = entry.find('id').first().text().trim();
      const arxivId = idUrl.split('/abs/').pop()?.trim() || idUrl;
      const title = entry.find('title').first().text().replace(/\s+/g, ' ').trim();
      const summary = entry.find('summary').first().text().replace(/\s+/g, ' ').trim();
      const published = entry.find('published').first().text().slice(0, 10);
      const authors: string[] = [];
      entry.find('author > name').each((__, a) => {
        authors.push($(a).text().trim());
      });
      const categories: string[] = [];
      entry.find('category').each((__, c) => {
        const term = $(c).attr('term');
        if (term) categories.push(term);
      });

      if (title) {
        items.push({
          sourceType: 'journal',
          canonicalId: `arXiv:${arxivId}`.slice(0, 120),
          sourceUrl: idUrl.slice(0, 500),
          title: title.slice(0, 380),
          abstract: summary.slice(0, 7500),
          publicationDate: published,
          filingDate: '',
          status: 'arXiv Preprint',
          creators: dedupeStrings(authors, 20),
          organizations: ['arXiv Preprint Archive'],
          classifications: dedupeStrings(categories, 10),
          claims: [],
          figureUrls: [],
          citedIds: [],
          venue: 'arXiv',
        });
      }
    });

    return items;
  } catch {
    return [];
  }
}

export interface ScholarPatentInput {
  canonicalId: string;
  title: string;
  abstract?: string;
  filingDate?: string;
  publicationDate?: string;
  creators?: string[];
  organizations?: string[];
  labels?: string[];
}

export interface PatentJournalCrossRef {
  patentCanonicalId: string;
  patentTitle: string;
  journalCanonicalId: string;
  journalTitle: string;
  matchScore: number;
  relationshipLabel: string;
  temporalRelation: string;
  sharedTerms: string[];
  sharedCollaborators: string[];
  isAuthoredByIndividual: boolean;
}

export interface ScholarJournalRecord extends ParsedJournalData {
  googleScholarUrl: string;
  matchKind: 'authored' | 'topical_crossref';
  authorMatchScore: number;
  crossReferences: PatentJournalCrossRef[];
}

export interface ScholarCrossRefPayload {
  personName: string;
  googleScholarAuthorUrl: string;
  googleScholarTopicUrl: string;
  openAlexAuthorId?: string;
  openAlexWorksCount?: number;
  openAlexCitedByCount?: number;
  journals: ScholarJournalRecord[];
  crossReferences: PatentJournalCrossRef[];
}

const SCHOLAR_STOP_WORDS = new Set([
  'about', 'above', 'after', 'again', 'against', 'also', 'among', 'analysis', 'apparatus',
  'application', 'applications', 'approach', 'associated', 'based', 'between', 'comprising',
  'configured', 'control', 'data', 'design', 'device', 'devices', 'during', 'effect', 'effects',
  'element', 'elements', 'end', 'first', 'from', 'have', 'having', 'high', 'improved', 'includes',
  'including', 'into', 'least', 'lower', 'machine', 'method', 'methods', 'model', 'more', 'most',
  'multi', 'new', 'novel', 'one', 'operating', 'order', 'other', 'over', 'part', 'parts', 'patent',
  'performance', 'plurality', 'portion', 'portions', 'present', 'process', 'provided', 'related',
  'relative', 'research', 'review', 'said', 'second', 'section', 'sections', 'shape', 'single',
  'some', 'structure', 'study', 'studies', 'surface', 'surfaces', 'system', 'systems', 'than',
  'that', 'their', 'them', 'there', 'thereof', 'these', 'this', 'through', 'toward', 'towards',
  'type', 'under', 'unit', 'units', 'upper', 'used', 'using', 'various', 'vehicle', 'vehicles',
  'where', 'wherein', 'which', 'while', 'with', 'within', 'without',
]);

function extractTechnicalTerms(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter((w) => w.length >= 4 && !/^\d+$/.test(w) && !SCHOLAR_STOP_WORDS.has(w));
  return new Set(words);
}

function parseYearNum(raw?: string): number | null {
  if (!raw) return null;
  const m = raw.match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

function authorMatchesPerson(personName: string, creators: string[]): boolean {
  const normalize = (raw: string) =>
    raw
      .toLowerCase()
      .replace(/[.,]/g, ' ')
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);

  const target = normalize(personName);
  if (target.length === 0) return false;
  const last = target[target.length - 1];
  const first = target[0];

  return creators.some((creator) => {
    const tokens = normalize(creator);
    if (tokens.length === 0 || !tokens.includes(last)) return false;
    if (target.length === 1) return true;
    return tokens.some(
      (tok) =>
        tok === first ||
        (first.length >= 2 && tok.length <= 2 && tok[0] === first[0]) ||
        (tok.length >= 2 && first.length <= 2 && tok[0] === first[0])
    );
  });
}

function mapOpenAlexWorkToJournal(work: Record<string, unknown>): ParsedJournalData {
  const doiRaw = typeof work.doi === 'string' ? work.doi : '';
  const cleanDoi = doiRaw.replace(/^https?:\/\/doi\.org\//i, '');
  const openAlexId = typeof work.id === 'string' ? work.id.split('/').pop() || 'WORK' : 'WORK';
  const canonicalId = cleanDoi || openAlexId;
  const primaryLoc = (work.primary_location as Record<string, unknown> | undefined) || {};
  const sourceObj = (primaryLoc.source as Record<string, unknown> | undefined) || {};
  const venue = typeof sourceObj.display_name === 'string' ? sourceObj.display_name : 'Academic Journal';
  const landingUrl =
    (typeof primaryLoc.landing_page_url === 'string' && primaryLoc.landing_page_url) ||
    doiRaw ||
    (typeof work.id === 'string' ? work.id : 'https://openalex.org');

  const authorships = Array.isArray(work.authorships) ? work.authorships : [];
  const creators: string[] = [];
  const orgs: string[] = [];
  for (const a of authorships) {
    const authObj = a as Record<string, unknown>;
    const author = authObj.author as Record<string, unknown> | undefined;
    if (author && typeof author.display_name === 'string') {
      creators.push(author.display_name);
    }
    const insts = Array.isArray(authObj.institutions) ? authObj.institutions : [];
    for (const inst of insts) {
      const instObj = inst as Record<string, unknown>;
      if (typeof instObj.display_name === 'string') {
        orgs.push(instObj.display_name);
      }
    }
  }

  const concepts = Array.isArray(work.concepts) ? work.concepts : [];
  const classifications = concepts
    .slice(0, 6)
    .map((c) => (c as Record<string, unknown>).display_name)
    .filter((v): v is string => typeof v === 'string');

  const pubDate =
    typeof work.publication_date === 'string'
      ? work.publication_date
      : typeof work.publication_year === 'number'
        ? String(work.publication_year)
        : '';

  const citedCount = typeof work.cited_by_count === 'number' ? work.cited_by_count : 0;
  const abstract = reconstructOpenAlexAbstract(
    work.abstract_inverted_index as Record<string, number[]> | undefined
  );

  const referencedWorks = Array.isArray(work.referenced_works)
    ? work.referenced_works.slice(0, 12).map((r) => String(r).split('/').pop() || String(r))
    : [];

  return {
    sourceType: 'journal',
    canonicalId: canonicalId.slice(0, 120),
    sourceUrl: String(landingUrl).slice(0, 500),
    title: String(work.title || 'Untitled Paper').slice(0, 380),
    abstract: abstract || `Published in ${venue}. Citation count: ${citedCount}.`,
    publicationDate: pubDate.slice(0, 40),
    filingDate: '',
    status: `${venue} (${citedCount} citations)`.slice(0, 60),
    creators: dedupeStrings(creators, 20),
    organizations: dedupeStrings(orgs, 15),
    classifications: dedupeStrings(classifications, 15),
    claims: [],
    figureUrls: [],
    citedIds: dedupeStrings(referencedWorks, 25),
    citationCount: citedCount,
    venue,
  };
}

const SCHOLAR_CROSSREF_CACHE = new Map<string, { data: ScholarCrossRefPayload; expiresAt: number }>();
const SCHOLAR_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export async function fetchScholarJournalsAndCrossRef(params: {
  personName: string;
  organizations: string[];
  patents: ScholarPatentInput[];
  keywords?: string;
}): Promise<ScholarCrossRefPayload> {
  const { personName, organizations, patents, keywords } = params;
  const normalizedKey = `${personName.toLowerCase()}__${(keywords || '').toLowerCase()}__${patents
    .map((p) => p.canonicalId.toUpperCase())
    .sort()
    .join(',')}`;

  const cached = SCHOLAR_CROSSREF_CACHE.get(normalizedKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Extract concise domain keywords from the individual's patent titles/labels
  const keywordCounts = new Map<string, number>();
  for (const pat of patents) {
    const terms = extractTechnicalTerms(`${pat.title} ${(pat.labels || []).join(' ')}`);
    for (const t of terms) {
      keywordCounts.set(t, (keywordCounts.get(t) || 0) + 1);
    }
  }
  const topDomainTerms = Array.from(keywordCounts.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, 4)
    .map(([t]) => t);

  const topicPhrase = (keywords?.trim() || topDomainTerms.join(' ')).trim();
  const googleScholarAuthorUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(
    `author:"${personName}"`
  )}`;
  const googleScholarTopicUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(
    topicPhrase ? `author:"${personName}" ${topicPhrase}` : `author:"${personName}"`
  )}`;

  // 1. Query OpenAlex Authors API for exact author profile match
  let openAlexAuthorId: string | undefined;
  let openAlexWorksCount: number | undefined;
  let openAlexCitedByCount: number | undefined;
  let authorWorks: ParsedJournalData[] = [];

  try {
    const authUrl = `https://api.openalex.org/authors?search=${encodeURIComponent(
      personName
    )}&per-page=5&mailto=research@folioandclaim.app`;
    const authRes = await fetch(authUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(9000),
    });
    if (authRes.ok) {
      const authJson = (await authRes.json()) as { results?: Array<Record<string, unknown>> };
      const candidates = Array.isArray(authJson.results) ? authJson.results : [];
      const domainTermSet = new Set(topDomainTerms);
      const orgLower = organizations.map((o) => o.toLowerCase());

      let bestCandidate: Record<string, unknown> | null = null;
      let bestScore = -1;

      for (const cand of candidates) {
        const displayName = typeof cand.display_name === 'string' ? cand.display_name : '';
        if (!authorMatchesPerson(personName, [displayName])) continue;

        let score = 10;
        const worksCount = typeof cand.works_count === 'number' ? cand.works_count : 0;
        if (worksCount > 0 && worksCount < 500) score += 8;

        const affiliations = Array.isArray(cand.affiliations) ? cand.affiliations : [];
        const affText = affiliations
          .map((a) => {
            const inst = (a as Record<string, unknown>).institution as Record<string, unknown> | undefined;
            return typeof inst?.display_name === 'string' ? inst.display_name.toLowerCase() : '';
          })
          .join(' ');
        if (orgLower.some((o) => o.length > 3 && affText.includes(o.split(' ')[0]))) {
          score += 25;
        }

        const xConcepts = Array.isArray(cand.x_concepts) ? cand.x_concepts : [];
        const conceptText = xConcepts
          .map((c) => String((c as Record<string, unknown>).display_name || '').toLowerCase())
          .join(' ');
        for (const dt of domainTermSet) {
          if (conceptText.includes(dt)) score += 6;
        }

        if (score > bestScore) {
          bestScore = score;
          bestCandidate = cand;
        }
      }

      if (bestCandidate && typeof bestCandidate.id === 'string') {
        const shortAuthorId = bestCandidate.id.split('/').pop() || '';
        openAlexAuthorId = shortAuthorId;
        openAlexWorksCount =
          typeof bestCandidate.works_count === 'number' ? bestCandidate.works_count : undefined;
        openAlexCitedByCount =
          typeof bestCandidate.cited_by_count === 'number' ? bestCandidate.cited_by_count : undefined;

        if (shortAuthorId) {
          const worksParams = new URLSearchParams({
            filter: `author.id:${shortAuthorId}`,
            sort: 'cited_by_count:desc',
            'per-page': '8',
            mailto: 'research@folioandclaim.app',
          });
          if (keywords?.trim()) {
            worksParams.set('search', keywords.trim());
          }
          const worksRes = await fetch(`https://api.openalex.org/works?${worksParams.toString()}`, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(9000),
          });
          if (worksRes.ok) {
            const worksJson = (await worksRes.json()) as { results?: Array<Record<string, unknown>> };
            authorWorks = (Array.isArray(worksJson.results) ? worksJson.results : [])
              .map(mapOpenAlexWorkToJournal)
              .filter((w) => Boolean(w.title));
          }
        }
      }
    }
  } catch {
    // Continue with topical & direct works queries if OpenAlex author endpoint is slow
  }

  // 2. Parallel query: person + topic works, plus pure topic prior-art journals for cross-reference coverage
  const [personTopicWorks, topicalWorks, arxivWorks] = await Promise.all([
    searchOpenAlexJournals([personName, topicPhrase].filter(Boolean).join(' ')),
    topicPhrase ? searchOpenAlexJournals(topicPhrase) : Promise.resolve([]),
    topicPhrase ? searchArxivPapers(topicPhrase) : Promise.resolve([]),
  ]);

  // Deduplicate candidate journals, prioritizing direct author matches first
  const seenTitles = new Set<string>();
  const combinedRaw: ParsedJournalData[] = [];
  for (const list of [authorWorks, personTopicWorks, topicalWorks, arxivWorks]) {
    for (const item of list) {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 72);
      if (!key || seenTitles.has(key)) continue;
      seenTitles.add(key);
      combinedRaw.push(item);
    }
  }

  // 3. Cross-reference every journal paper against the individual's patent records
  const journalRecords: ScholarJournalRecord[] = [];
  const allCrossRefs: PatentJournalCrossRef[] = [];

  for (const paper of combinedRaw) {
    const isAuthored = authorMatchesPerson(personName, paper.creators);
    const paperTerms = extractTechnicalTerms(
      `${paper.title} ${paper.abstract} ${paper.classifications.join(' ')}`
    );
    const paperYear = parseYearNum(paper.publicationDate);
    const paperCreatorsLower = paper.creators.map((c) => c.toLowerCase());
    const paperCrossRefs: PatentJournalCrossRef[] = [];

    for (const pat of patents) {
      const patTerms = extractTechnicalTerms(
        `${pat.title} ${pat.abstract || ''} ${(pat.labels || []).join(' ')}`
      );
      const sharedTerms = Array.from(patTerms).filter((t) => paperTerms.has(t)).slice(0, 6);

      const sharedCollaborators = (pat.creators || []).filter((inv) => {
        const invLower = inv.toLowerCase();
        if (invLower === personName.toLowerCase()) return false;
        const last = invLower.split(/\s+/).pop() || '';
        return last.length >= 3 && paperCreatorsLower.some((pc) => pc.includes(last));
      });

      const patFilingYear = parseYearNum(pat.filingDate) ?? parseYearNum(pat.publicationDate);
      let temporalRelation = 'Timeline comparable';
      let temporalScore = 4;
      let relationshipLabel = isAuthored
        ? 'Authored Academic Paper'
        : 'Topical Journal Cross-Reference';

      if (paperYear && patFilingYear) {
        const delta = patFilingYear - paperYear;
        if (delta > 0) {
          temporalRelation = `Published ${delta} yr${delta === 1 ? '' : 's'} before ${pat.canonicalId} filing (Prior Art)`;
          temporalScore = delta <= 10 ? 12 : 7;
          relationshipLabel = isAuthored ? 'Authored Prior-Art Paper' : 'Prior-Art Academic Journal';
        } else if (delta === 0) {
          temporalRelation = `Published same year as ${pat.canonicalId} (${paperYear})`;
          temporalScore = 14;
          relationshipLabel = isAuthored
            ? 'Authored Concurrent Research'
            : 'Concurrent Academic Publication';
        } else {
          const after = Math.abs(delta);
          temporalRelation = `Published ${after} yr${after === 1 ? '' : 's'} after ${pat.canonicalId} filing`;
          temporalScore = after <= 6 ? 10 : 5;
          relationshipLabel = isAuthored ? 'Authored Follow-on Paper' : 'Follow-on Academic Study';
        }
      }

      const termScore = Math.min(38, sharedTerms.length * 10);
      const collabScore = Math.min(20, sharedCollaborators.length * 15);
      const authorBonus = isAuthored ? 32 : 0;
      const matchScore = Math.min(99, authorBonus + termScore + collabScore + temporalScore);

      // Keep meaningful cross-references (either directly authored or strong topical overlap)
      if (isAuthored || sharedTerms.length >= 2 || sharedCollaborators.length > 0) {
        const xref: PatentJournalCrossRef = {
          patentCanonicalId: pat.canonicalId,
          patentTitle: pat.title,
          journalCanonicalId: paper.canonicalId,
          journalTitle: paper.title,
          matchScore,
          relationshipLabel,
          temporalRelation,
          sharedTerms,
          sharedCollaborators,
          isAuthoredByIndividual: isAuthored,
        };
        paperCrossRefs.push(xref);
      }
    }

    paperCrossRefs.sort((a, b) => b.matchScore - a.matchScore);
    const topMatchScore = paperCrossRefs[0]?.matchScore ?? (isAuthored ? 55 : 0);

    if (isAuthored || paperCrossRefs.length > 0) {
      const googleScholarUrl = `https://scholar.google.com/scholar?q=${encodeURIComponent(
        `"${paper.title}"`
      )}`;
      journalRecords.push({
        ...paper,
        googleScholarUrl,
        matchKind: isAuthored ? 'authored' : 'topical_crossref',
        authorMatchScore: topMatchScore,
        crossReferences: paperCrossRefs.slice(0, 4),
      });
    }
  }

  journalRecords.sort((a, b) => {
    if (a.matchKind !== b.matchKind) {
      return a.matchKind === 'authored' ? -1 : 1;
    }
    return b.authorMatchScore - a.authorMatchScore || (b.citationCount || 0) - (a.citationCount || 0);
  });

  const topJournals = journalRecords.slice(0, 8);
  for (const j of topJournals) {
    for (const xr of j.crossReferences) {
      allCrossRefs.push(xr);
    }
  }
  allCrossRefs.sort((a, b) => b.matchScore - a.matchScore);

  const payload: ScholarCrossRefPayload = {
    personName,
    googleScholarAuthorUrl,
    googleScholarTopicUrl,
    ...(openAlexAuthorId ? { openAlexAuthorId } : {}),
    ...(openAlexWorksCount !== undefined ? { openAlexWorksCount } : {}),
    ...(openAlexCitedByCount !== undefined ? { openAlexCitedByCount } : {}),
    journals: topJournals,
    crossReferences: allCrossRefs.slice(0, 20),
  };

  if (SCHOLAR_CROSSREF_CACHE.size >= 120) {
    const firstKey = SCHOLAR_CROSSREF_CACHE.keys().next().value;
    if (firstKey) SCHOLAR_CROSSREF_CACHE.delete(firstKey);
  }
  SCHOLAR_CROSSREF_CACHE.set(normalizedKey, {
    data: payload,
    expiresAt: Date.now() + SCHOLAR_CACHE_TTL_MS,
  });

  return payload;
}

