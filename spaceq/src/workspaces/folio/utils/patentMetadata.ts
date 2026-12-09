import type { ResearchDocument } from '../types';
import { resolveDocumentTrl } from './trlGrading';

export type MetadataFacetCategory =
  | 'Jurisdiction'
  | 'CPC Class'
  | 'Claim Type'
  | 'Subsystem'
  | 'Geography'
  | 'Lifecycle'
  | 'AI Metadata';

export interface StructuredMetadataLabel {
  id: string;
  category: MetadataFacetCategory;
  key: string;
  value: string;
  display: string;
  source: 'auto' | 'ai';
  bgHex: string;
  borderHex: string;
  textHex: string;
}

export interface MetadataFacetSummary {
  id: string;
  category: MetadataFacetCategory;
  display: string;
  count: number;
  bgHex: string;
  borderHex: string;
  textHex: string;
}

const CATEGORY_STYLES: Record<
  MetadataFacetCategory,
  { bgHex: string; borderHex: string; textHex: string }
> = {
  Jurisdiction: { bgHex: '#EFF6FF', borderHex: '#BFDBFE', textHex: '#1D4ED8' },
  'CPC Class': { bgHex: '#F0FDF4', borderHex: '#BBF7D0', textHex: '#15803D' },
  'Claim Type': { bgHex: '#F5F3FF', borderHex: '#DDD6FE', textHex: '#6D28D9' },
  Subsystem: { bgHex: '#FFF7ED', borderHex: '#FED7AA', textHex: '#C2410C' },
  Geography: { bgHex: '#ECFEFF', borderHex: '#A5F3FC', textHex: '#0E7490' },
  Lifecycle: { bgHex: '#F8FAFC', borderHex: '#CBD5E1', textHex: '#334155' },
  'AI Metadata': { bgHex: '#FEFCE8', borderHex: '#FDE68A', textHex: '#A16207' },
};

const CPC_CLASS_MAP: Record<string, string> = {
  F02K: 'Rocket Propulsion',
  B64G: 'Cosmonautics & Launch',
  B64C: 'Aerodynamic Airframes',
  B63B: 'Marine Platforms',
  A01B: 'Soil Tillage',
  A01C: 'Planting & Seeding',
  A01D: 'Harvesting Machinery',
  A01F: 'Threshing & Storage',
  A01M: 'Crop Protection',
  G05D: 'Autonomous Control',
  H01M: 'Energy Storage',
};

const JURISDICTION_MAP: Record<string, string> = {
  US: 'US USPTO',
  EP: 'EP European',
  WO: 'WO PCT',
  CN: 'CN CNIPA',
  JP: 'JP JPO',
  DE: 'DE DPMA',
  GB: 'GB UKIPO',
  FR: 'FR INPI',
  CA: 'CA CIPO',
  KR: 'KR KIPO',
};

function makeLabel(
  category: MetadataFacetCategory,
  key: string,
  value: string,
  source: 'auto' | 'ai'
): StructuredMetadataLabel {
  const style = CATEGORY_STYLES[category];
  const cleanKey = key.trim();
  const cleanVal = value.trim();
  const display = cleanKey ? `${cleanKey}: ${cleanVal}` : cleanVal;
  return {
    id: `${category.toLowerCase()}::${display.toLowerCase()}`,
    category,
    key: cleanKey,
    value: cleanVal,
    display,
    source,
    ...style,
  };
}

function classifyAiCategory(rawKey: string): MetadataFacetCategory {
  const k = rawKey.toLowerCase();
  if (k.includes('jurisdiction') || k.includes('office') || k.includes('filing')) return 'Jurisdiction';
  if (k.includes('cpc') || k.includes('ipc') || k.includes('class')) return 'CPC Class';
  if (k.includes('claim') || k.includes('protection') || k.includes('scope')) return 'Claim Type';
  if (k.includes('subsystem') || k.includes('architecture') || k.includes('mechanism') || k.includes('material') || k.includes('cooling') || k.includes('application')) {
    return 'Subsystem';
  }
  if (k.includes('origin') || k.includes('region') || k.includes('location') || k.includes('geo')) return 'Geography';
  if (k.includes('status') || k.includes('stage') || k.includes('lifecycle') || k.includes('era')) return 'Lifecycle';
  return 'AI Metadata';
}

function inferClaimArchitecture(claims: string[]): string | null {
  if (!claims || claims.length === 0) return null;
  const joined = claims.slice(0, 4).join(' ').toLowerCase();
  const hasMethod = /\b(a method|method for|method of|comprising:\s*[a-z]+ing)\b/.test(joined);
  const hasSystem = /\b(a system|system comprising|aerospace system|propulsion system|machine comprising|vehicle system)\b/.test(joined);
  const hasApparatus = /\b(an apparatus|assembly comprising|disc for|stage for|device comprising|cover plate|nozzle)\b/.test(joined);

  if (hasMethod && (hasSystem || hasApparatus)) return 'System & Method';
  if (hasMethod) return 'Method Claim';
  if (hasSystem) return 'System Claim';
  if (hasApparatus) return 'Apparatus Claim';
  return `${claims.length} Claim${claims.length === 1 ? '' : 's'}`;
}

function parsePrimaryCpc(classifications: string[]): { code: string; label: string } | null {
  for (const raw of classifications) {
    const match = raw.trim().toUpperCase().match(/^([A-HY]\d{2}[A-Z])/);
    if (match) {
      const code = match[1];
      const desc = CPC_CLASS_MAP[code];
      return { code, label: desc ? `${code} ${desc}` : code };
    }
  }
  return null;
}

function extractShortRegion(postalAddress?: string): string | null {
  if (!postalAddress) return null;
  const clean = postalAddress.trim();
  if (!clean) return null;
  const parts = clean.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]}, ${parts[1].replace(/\s+\d{5}(-\d{4})?$/, '')}`.slice(0, 34);
  }
  return clean.slice(0, 34);
}

/**
 * Combines deterministic bibliographic/patent-structure metadata extractors
 * with AI-generated structured metadata labels stored on the document.
 */
export function deriveAutomatedMetadataLabels(doc: ResearchDocument): StructuredMetadataLabel[] {
  const results: StructuredMetadataLabel[] = [];
  const seen = new Set<string>();

  const pushUnique = (label: StructuredMetadataLabel) => {
    const sig = `${label.key.toLowerCase()}::${label.value.toLowerCase()}`;
    if (!label.value || seen.has(sig)) return;
    seen.add(sig);
    results.push(label);
  };

  // 1. Jurisdiction / Source Office
  if (doc.sourceType === 'patent') {
    const prefix = doc.canonicalId.trim().toUpperCase().slice(0, 2);
    const jur = JURISDICTION_MAP[prefix] || `${prefix || 'INTL'} Patent`;
    pushUnique(makeLabel('Jurisdiction', 'Office', jur, 'auto'));
  } else {
    pushUnique(makeLabel('Jurisdiction', 'Source', doc.sourceType === 'uploaded' ? 'Uploaded PDF' : 'Peer-Reviewed DOI', 'auto'));
  }

  // 2. Primary CPC / IPC Class
  const cpc = parsePrimaryCpc(doc.classifications || []);
  if (cpc) {
    pushUnique(makeLabel('CPC Class', 'CPC', cpc.label, 'auto'));
  }

  // 3. Legal / Publication Status & Kind Code
  if (doc.status) {
    const compactStatus = doc.status.length > 26 ? `${doc.status.slice(0, 24)}…` : doc.status;
    pushUnique(makeLabel('Lifecycle', 'Status', compactStatus, 'auto'));
  }

  // 4. Claim Architecture
  const claimArch = inferClaimArchitecture(doc.claims || []);
  if (claimArch) {
    pushUnique(makeLabel('Claim Type', 'Claims', claimArch, 'auto'));
  }

  // 5. Geographic Origin (from extracted patent postal address)
  const region = extractShortRegion(doc.postalAddress);
  if (region) {
    pushUnique(makeLabel('Geography', 'Origin', region, 'auto'));
  }

  // 6. Publication Year / Filing Vintage
  const pubYear = (doc.publicationDate || doc.filingDate || '').match(/\d{4}/)?.[0];
  if (pubYear) {
    pushUnique(makeLabel('Lifecycle', 'Year', pubYear, 'auto'));
  }

  // 7. Figures & Citations structural badges
  if (doc.figureUrls && doc.figureUrls.length > 0) {
    pushUnique(
      makeLabel('Lifecycle', 'Drawings', `${doc.figureUrls.length} Fig${doc.figureUrls.length === 1 ? '' : 's'}`, 'auto')
    );
  }

  // 8. AI-generated structured metadata labels ("Category: Value")
  if (Array.isArray(doc.metadataLabels)) {
    for (const raw of doc.metadataLabels) {
      if (typeof raw !== 'string' || !raw.trim()) continue;
      const colonIdx = raw.indexOf(':');
      if (colonIdx > 0 && colonIdx < 28) {
        const key = raw.slice(0, colonIdx).trim();
        const value = raw.slice(colonIdx + 1).trim();
        if (value) {
          pushUnique(makeLabel(classifyAiCategory(key), key, value, 'ai'));
        }
      } else {
        pushUnique(makeLabel('AI Metadata', 'Meta', raw.trim(), 'ai'));
      }
    }
  }

  return results;
}

export function summarizeMetadataFacets(documents: ResearchDocument[]): MetadataFacetSummary[] {
  const facetMap = new Map<string, MetadataFacetSummary>();

  for (const doc of documents) {
    const labels = deriveAutomatedMetadataLabels(doc);
    const seenInDoc = new Set<string>();
    for (const label of labels) {
      if (seenInDoc.has(label.id)) continue;
      seenInDoc.add(label.id);
      const existing = facetMap.get(label.id);
      if (existing) {
        existing.count += 1;
      } else {
        facetMap.set(label.id, {
          id: label.id,
          category: label.category,
          display: label.display,
          count: 1,
          bgHex: label.bgHex,
          borderHex: label.borderHex,
          textHex: label.textHex,
        });
      }
    }
  }

  return Array.from(facetMap.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.display.localeCompare(b.display);
  });
}

// ============================================================================
// PATENT WORD CLOUD ENGINE
// ============================================================================

export type WordCloudCorpus = 'all' | 'claims' | 'abstract' | 'metadata';

export interface WordCloudOptions {
  corpus: WordCloudCorpus;
  filterPatentBoilerplate: boolean;
  includeBigrams: boolean;
  maxTerms?: number;
}

export interface WordCloudTerm {
  term: string;
  count: number;
  weight: number;
  docCount: number;
  docIds: string[];
  isBigram: boolean;
  dominantSource: 'Title & Labels' | 'Claims' | 'Metadata' | 'Abstract';
  avgTrl: number;
  normalizedScore: number;
  fontSizePx: number;
}

const STANDARD_STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'by', 'for', 'from',
  'has', 'have', 'had', 'in', 'into', 'is', 'it', 'its', 'of', 'on', 'or', 'that',
  'the', 'their', 'them', 'then', 'there', 'these', 'they', 'this', 'those', 'to',
  'was', 'were', 'which', 'while', 'with', 'without', 'about', 'across', 'after',
  'all', 'also', 'any', 'both', 'but', 'can', 'could', 'each', 'either', 'more',
  'most', 'much', 'must', 'not', 'only', 'other', 'our', 'out', 'over', 'same',
  'should', 'some', 'such', 'than', 'through', 'under', 'up', 'upon', 'very',
  'when', 'where', 'who', 'will', 'would', 'between', 'during', 'before', 'above',
  'below', 'within', 'toward', 'towards', 'around', 'along', 'against', 'per',
  'via', 'one', 'two', 'three', 'four', 'five', 'new', 'high', 'low', 'use', 'used',
  'using', 'may', 'well', 'non', 'pro', 'pre', 'sub',
]);

const PATENT_BOILERPLATE_STOPWORDS = new Set([
  'comprising', 'comprises', 'comprise', 'wherein', 'whereby', 'thereof', 'therein',
  'thereto', 'thereon', 'herein', 'hereof', 'said', 'plurality', 'configured',
  'adapted', 'associated', 'disclosed', 'provided', 'described', 'present',
  'invention', 'embodiment', 'embodiments', 'claim', 'claims', 'system', 'systems',
  'method', 'methods', 'apparatus', 'device', 'devices', 'assembly', 'assemblies',
  'structure', 'structures', 'member', 'members', 'element', 'elements', 'portion',
  'portions', 'section', 'sections', 'part', 'parts', 'least', 'first', 'second',
  'third', 'having', 'including', 'includes', 'include', 'defined', 'defining',
  'define', 'adjacent', 'relative', 'coupled', 'mounted', 'positioned', 'arranged',
  'located', 'formed', 'extending', 'respect', 'respective', 'another', 'certain',
  'particular', 'various', 'selected', 'based', 'means', 'step', 'steps', 'end',
  'ends', 'side', 'sides', 'surface', 'surfaces', 'body', 'number', 'region',
  'area', 'direction', 'generally', 'substantially', 'approximately', 'operable',
  'patent', 'granted', 'status', 'office', 'year', 'drawings', 'fig', 'figs',
  'usa', 'llc', 'inc', 'corp', 'corporation', 'company',
]);

function tokenizeText(raw: string, filterBoilerplate: boolean): string[] {
  const cleaned = raw
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\-\s]/g, ' ');

  const tokens: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    const word = part.replace(/^-+|-+$/g, '');
    if (word.length < 3 || /^\d+$/.test(word)) continue;
    if (STANDARD_STOPWORDS.has(word)) continue;
    if (filterBoilerplate && PATENT_BOILERPLATE_STOPWORDS.has(word)) continue;
    tokens.push(word);
  }
  return tokens;
}

interface TermBucket {
  term: string;
  count: number;
  weight: number;
  docIds: Set<string>;
  isBigram: boolean;
  sourceWeights: Record<WordCloudTerm['dominantSource'], number>;
}

export function buildPatentWordCloud(
  documents: ResearchDocument[],
  options: WordCloudOptions
): WordCloudTerm[] {
  const { corpus, filterPatentBoilerplate, includeBigrams, maxTerms = 48 } = options;
  const buckets = new Map<string, TermBucket>();
  const docTrlMap = new Map<string, number>();

  for (const doc of documents) {
    docTrlMap.set(doc.id, resolveDocumentTrl(doc).level);
  }

  const addTokens = (
    text: string,
    docId: string,
    baseWeight: number,
    source: WordCloudTerm['dominantSource']
  ) => {
    if (!text) return;
    const tokens = tokenizeText(text, filterPatentBoilerplate);
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      let bucket = buckets.get(token);
      if (!bucket) {
        bucket = {
          term: token,
          count: 0,
          weight: 0,
          docIds: new Set<string>(),
          isBigram: false,
          sourceWeights: { 'Title & Labels': 0, Claims: 0, Metadata: 0, Abstract: 0 },
        };
        buckets.set(token, bucket);
      }
      bucket.count += 1;
      bucket.weight += baseWeight;
      bucket.docIds.add(docId);
      bucket.sourceWeights[source] += baseWeight;

      if (includeBigrams && i < tokens.length - 1) {
        const nextToken = tokens[i + 1];
        if (nextToken !== token && token.length >= 3 && nextToken.length >= 3) {
          const phrase = `${token} ${nextToken}`;
          let biBucket = buckets.get(phrase);
          if (!biBucket) {
            biBucket = {
              term: phrase,
              count: 0,
              weight: 0,
              docIds: new Set<string>(),
              isBigram: true,
              sourceWeights: { 'Title & Labels': 0, Claims: 0, Metadata: 0, Abstract: 0 },
            };
            buckets.set(phrase, biBucket);
          }
          biBucket.count += 1;
          biBucket.weight += baseWeight * 1.45;
          biBucket.docIds.add(docId);
          biBucket.sourceWeights[source] += baseWeight * 1.45;
        }
      }
    }
  };

  for (const doc of documents) {
    const autoMeta = deriveAutomatedMetadataLabels(doc);
    const metaText = autoMeta
      .filter((m) => m.category !== 'Lifecycle' && m.category !== 'Jurisdiction')
      .map((m) => m.value)
      .join(' ');

    if (corpus === 'all' || corpus === 'abstract') {
      addTokens(doc.title, doc.id, 3.0, 'Title & Labels');
      addTokens(doc.abstract, doc.id, 1.2, 'Abstract');
    }

    if (corpus === 'all' || corpus === 'claims') {
      addTokens((doc.claims || []).join(' '), doc.id, 1.6, 'Claims');
      if (corpus === 'claims' && (!doc.claims || doc.claims.length === 0)) {
        addTokens(doc.summaryClaims || '', doc.id, 1.4, 'Claims');
      }
    }

    if (corpus === 'all' || corpus === 'metadata') {
      addTokens((doc.labels || []).join(' '), doc.id, 2.8, 'Title & Labels');
      addTokens(doc.domainCategory || '', doc.id, 2.2, 'Metadata');
      addTokens(metaText, doc.id, 2.2, 'Metadata');
    }
  }

  // Keep bigrams only if they occur >= 2 times OR appear in curated labels/titles
  const filtered = Array.from(buckets.values()).filter((b) => {
    if (b.isBigram) {
      return b.count >= 2 || b.sourceWeights['Title & Labels'] >= 3.5;
    }
    return b.count >= 1;
  });

  // Sort by combined weight + cross-document spread bonus
  filtered.sort((a, b) => {
    const scoreA = a.weight * (1 + Math.min(a.docIds.size - 1, 4) * 0.2);
    const scoreB = b.weight * (1 + Math.min(b.docIds.size - 1, 4) * 0.2);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.count - a.count;
  });

  // Prune redundant single words when their bigram completely accounts for them at low count
  const selected: TermBucket[] = [];
  const topBigrams = new Set(
    filtered
      .filter((b) => b.isBigram)
      .slice(0, 14)
      .map((b) => b.term)
  );

  for (const item of filtered) {
    if (selected.length >= maxTerms) break;
    if (!item.isBigram && item.count <= 2) {
      let subsumed = false;
      for (const bi of topBigrams) {
        if (bi.split(' ').includes(item.term)) {
          subsumed = true;
          break;
        }
      }
      if (subsumed) continue;
    }
    selected.push(item);
  }

  if (selected.length === 0) return [];

  const maxWeight = Math.max(...selected.map((s) => s.weight));
  const minWeight = Math.min(...selected.map((s) => s.weight));
  const span = Math.max(0.001, maxWeight - minWeight);

  return selected.map((b) => {
    const normalizedScore = (b.weight - minWeight) / span;
    const fontSizePx = Math.round(12 + Math.pow(normalizedScore, 0.72) * 20);
    const docIds = Array.from(b.docIds);
    const avgTrl =
      docIds.length > 0
        ? Math.round(
            (docIds.reduce((sum, id) => sum + (docTrlMap.get(id) || 5), 0) / docIds.length) * 10
          ) / 10
        : 5;

    const entries = Object.entries(b.sourceWeights) as Array<
      [WordCloudTerm['dominantSource'], number]
    >;
    entries.sort((x, y) => y[1] - x[1]);
    const dominantSource = entries[0]?.[0] || 'Abstract';

    return {
      term: b.term,
      count: b.count,
      weight: Math.round(b.weight * 10) / 10,
      docCount: docIds.length,
      docIds,
      isBigram: b.isBigram,
      dominantSource,
      avgTrl,
      normalizedScore,
      fontSizePx,
    };
  });
}

export function extractTermSnippet(term: string, doc: ResearchDocument): string {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, 'i');
  const pools = [
    doc.title,
    ...(doc.claims || []),
    doc.abstract,
    ...(doc.labels || []),
    ...(doc.metadataLabels || []),
  ];

  for (const text of pools) {
    if (!text) continue;
    const match = regex.exec(text);
    if (match && match.index !== undefined) {
      const start = Math.max(0, match.index - 55);
      const end = Math.min(text.length, match.index + term.length + 85);
      const prefix = start > 0 ? '…' : '';
      const suffix = end < text.length ? '…' : '';
      return `${prefix}${text.slice(start, end).trim()}${suffix}`;
    }
  }
  return doc.abstract.slice(0, 140) || doc.title;
}
