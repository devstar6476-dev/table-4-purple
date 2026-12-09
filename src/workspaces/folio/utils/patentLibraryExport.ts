import JSZip from 'jszip';
import type { PatentLibraryEntry } from '../types';

export type SqlDialect = 'postgresql' | 'sqlite';

export type PatentColumnGroup = 'patent_details' | 'metadata_facets' | 'key_terms';

export interface PatentSqlColumn {
  sqlName: string;
  label: string;
  group: PatentColumnGroup;
  sqlType: 'TEXT' | 'INTEGER';
  align: 'left' | 'right';
  metaKey?: string;
  termKey?: string;
  extractValue: (entry: PatentLibraryEntry, rowContext: PatentRowDerivedContext) => string | number | null;
}

export interface PatentRowDerivedContext {
  patentOffice: string;
  kindCode: string;
  primaryCpcClass: string;
  metadataMap: Map<string, string>;
  termCounts: Map<string, number>;
  topPatentTerms: string[];
}

export interface SynthesizedPatentSchema {
  columns: PatentSqlColumn[];
  detailColumns: PatentSqlColumn[];
  metadataColumns: PatentSqlColumn[];
  termColumns: PatentSqlColumn[];
  rowContexts: Map<string, PatentRowDerivedContext>;
}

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

const SQL_RESERVED_WORDS = new Set([
  'select', 'from', 'where', 'order', 'group', 'table', 'index', 'insert',
  'update', 'delete', 'create', 'drop', 'alter', 'primary', 'foreign', 'key',
  'values', 'check', 'default', 'null', 'not', 'and', 'or', 'as', 'in', 'is',
  'by', 'having', 'limit', 'offset', 'union', 'join', 'on', 'using', 'case',
  'when', 'then', 'else', 'end', 'user', 'column', 'constraint', 'references',
  'status', 'type', 'date', 'time', 'year', 'level', 'value', 'text', 'integer',
]);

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

function toIsoTimestamp(raw: unknown): string {
  if (!raw) return new Date().toISOString();
  if (typeof raw === 'string') return raw;
  if (raw instanceof Date) return raw.toISOString();
  if (typeof raw === 'object' && raw !== null) {
    const maybeTs = raw as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      try {
        return maybeTs.toDate().toISOString();
      } catch {
        return new Date().toISOString();
      }
    }
    if (typeof maybeTs.seconds === 'number') {
      return new Date(maybeTs.seconds * 1000).toISOString();
    }
  }
  return new Date().toISOString();
}

function sqlLiteral(value: string | null | undefined): string {
  if (value === null || value === undefined || value === '') return 'NULL';
  const cleaned = String(value).replace(/\0/g, '');
  return `'${cleaned.replace(/'/g, "''")}'`;
}

function sqlNonNullLiteral(value: string | null | undefined): string {
  const cleaned = String(value ?? '').replace(/\0/g, '');
  return `'${cleaned.replace(/'/g, "''")}'`;
}

function sqlInt(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'NULL';
  return String(Math.round(value));
}

function dedupeStrings(values: string[] | undefined): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of values) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function toSqlIdentifier(raw: string, prefix: string, usedNames: Set<string>): string {
  const normalized = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');

  let base = prefix ? `${prefix}_${normalized || 'col'}` : normalized || 'col';
  if (/^[0-9]/.test(base)) {
    base = `c_${base}`;
  }
  base = base.slice(0, 56).replace(/_+$/g, '');
  if (SQL_RESERVED_WORDS.has(base)) {
    base = `${base}_val`;
  }

  let candidate = base;
  let suffix = 2;
  while (usedNames.has(candidate)) {
    const tag = `_${suffix}`;
    candidate = `${base.slice(0, 56 - tag.length)}${tag}`;
    suffix += 1;
  }
  usedNames.add(candidate);
  return candidate;
}

function parsePatentOffice(entry: PatentLibraryEntry): string {
  if (entry.sourceType !== 'patent') {
    return entry.sourceType === 'uploaded' ? 'Uploaded PDF' : 'Academic Journal';
  }
  const match = entry.canonicalId.trim().toUpperCase().match(/^([A-Z]{2})/);
  if (!match) return 'International';
  return JURISDICTION_MAP[match[1]] || `${match[1]} Patent Office`;
}

function parseKindCode(entry: PatentLibraryEntry): string {
  if (entry.sourceType !== 'patent') return '';
  const match = entry.canonicalId.trim().toUpperCase().match(/[0-9]([A-Z][0-9]?)$/);
  return match ? match[1] : '';
}

function parsePrimaryCpcClass(classifications: string[]): string {
  for (const raw of classifications || []) {
    const match = raw.trim().toUpperCase().match(/^([A-HY]\d{2}[A-Z])/);
    if (match) {
      const code = match[1];
      const desc = CPC_CLASS_MAP[code];
      return desc ? `${code} ${desc}` : code;
    }
  }
  return (classifications && classifications[0]) || '';
}

function parseMetadataPairs(metadataLabels: string[] | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(metadataLabels)) return map;
  for (const raw of metadataLabels) {
    if (typeof raw !== 'string') continue;
    const colonIdx = raw.indexOf(':');
    if (colonIdx <= 0 || colonIdx > 32) continue;
    const key = raw.slice(0, colonIdx).trim();
    const val = raw.slice(colonIdx + 1).trim();
    if (!key || !val) continue;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, val);
    } else if (!existing.toLowerCase().includes(val.toLowerCase())) {
      map.set(key, `${existing}; ${val}`);
    }
  }
  return map;
}

function tokenizePatentText(raw: string): string[] {
  const cleaned = raw
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\-\s]/g, ' ');
  const tokens: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    const word = part.replace(/^-+|-+$/g, '');
    if (word.length < 3 || /^\d+$/.test(word)) continue;
    if (STANDARD_STOPWORDS.has(word) || PATENT_BOILERPLATE_STOPWORDS.has(word)) continue;
    tokens.push(word);
  }
  return tokens;
}

function extractEntryTermCounts(entry: PatentLibraryEntry): {
  counts: Map<string, number>;
  weights: Map<string, number>;
} {
  const counts = new Map<string, number>();
  const weights = new Map<string, number>();

  const addPool = (text: string, weightMult: number) => {
    if (!text) return;
    const tokens = tokenizePatentText(text);
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      counts.set(token, (counts.get(token) || 0) + 1);
      weights.set(token, (weights.get(token) || 0) + weightMult);

      if (i < tokens.length - 1) {
        const next = tokens[i + 1];
        if (next !== token && token.length >= 3 && next.length >= 3) {
          const phrase = `${token} ${next}`;
          counts.set(phrase, (counts.get(phrase) || 0) + 1);
          weights.set(phrase, (weights.get(phrase) || 0) + weightMult * 1.45);
        }
      }
    }
  };

  addPool(entry.title, 3.0);
  addPool((entry.labels || []).join(' '), 2.6);
  addPool((entry.metadataLabels || []).map((m) => m.split(':').slice(1).join(' ') || m).join(' '), 2.0);
  addPool(entry.domainCategory || '', 1.8);
  addPool(entry.abstract || '', 1.2);

  return { counts, weights };
}

function toDisplayTitle(raw: string): string {
  return raw
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

/**
 * Unified Patent Schema Synthesizer:
 * Deterministically builds patent-detail, metadata-facet (`meta_*`), and
 * key-patent-term (`term_*`) SQL columns shared identically by the Patent Library
 * table view, PostgreSQL/SQLite SQL exports, and CSV exports.
 */
export function synthesizePatentLibrarySchema(
  entries: PatentLibraryEntry[],
  options?: { maxMetadataColumns?: number; maxTermColumns?: number }
): SynthesizedPatentSchema {
  const maxMetadataColumns = options?.maxMetadataColumns ?? 8;
  const maxTermColumns = options?.maxTermColumns ?? 8;

  const usedNames = new Set<string>(['entry_id', 'saved_at', 'updated_at']);
  const rowContexts = new Map<string, PatentRowDerivedContext>();

  // Track metadata key coverage and corpus-wide term prominence
  const metaKeyCoverage = new Map<string, { displayKey: string; docCount: number }>();
  const corpusTermBuckets = new Map<
    string,
    { term: string; totalCount: number; totalWeight: number; docCount: number; isBigram: boolean }
  >();

  for (const entry of entries) {
    const metadataMap = parseMetadataPairs(entry.metadataLabels);
    const { counts, weights } = extractEntryTermCounts(entry);

    // Track metadata keys across entries (case-insensitive canonical grouping)
    for (const [k] of metadataMap.entries()) {
      const norm = k.toLowerCase();
      const bucket = metaKeyCoverage.get(norm);
      if (bucket) {
        bucket.docCount += 1;
      } else {
        metaKeyCoverage.set(norm, { displayKey: k, docCount: 1 });
      }
    }

    // Track corpus terms
    for (const [term, cnt] of counts.entries()) {
      const w = weights.get(term) || cnt;
      const existing = corpusTermBuckets.get(term);
      if (existing) {
        existing.totalCount += cnt;
        existing.totalWeight += w;
        existing.docCount += 1;
      } else {
        corpusTermBuckets.set(term, {
          term,
          totalCount: cnt,
          totalWeight: w,
          docCount: 1,
          isBigram: term.includes(' '),
        });
      }
    }

    // Rank top 6 terms for this individual patent
    const entryTopTerms = Array.from(weights.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([t]) => t)
      .filter((t, idx, arr) => {
        if (t.includes(' ')) return true;
        // Skip single word if already covered by an earlier bigram in top results
        return !arr.slice(0, idx).some((prev) => prev.includes(' ') && prev.split(' ').includes(t));
      })
      .slice(0, 6);

    rowContexts.set(entry.id, {
      patentOffice: parsePatentOffice(entry),
      kindCode: parseKindCode(entry),
      primaryCpcClass: parsePrimaryCpcClass(entry.classifications),
      metadataMap,
      termCounts: counts,
      topPatentTerms: entryTopTerms,
    });
  }

  // 1. Core Patent Detail Columns
  const detailColumns: PatentSqlColumn[] = [
    {
      sqlName: 'publication_number',
      label: 'Publication Number',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.canonicalId,
    },
    {
      sqlName: 'patent_office',
      label: 'Patent Office',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (_e, ctx) => ctx.patentOffice,
    },
    {
      sqlName: 'kind_code',
      label: 'Kind Code',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (_e, ctx) => ctx.kindCode || null,
    },
    {
      sqlName: 'patent_title',
      label: 'Patent Title',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.title,
    },
    {
      sqlName: 'assignee_organization',
      label: 'Assignee',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => dedupeStrings(e.organizations).join('; ') || null,
    },
    {
      sqlName: 'inventor_names',
      label: 'Inventors',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => dedupeStrings(e.creators).join('; ') || null,
    },
    {
      sqlName: 'filing_date',
      label: 'Filing Date',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.filingDate || null,
    },
    {
      sqlName: 'publication_date',
      label: 'Publication Date',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.publicationDate || null,
    },
    {
      sqlName: 'legal_status',
      label: 'Legal Status',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.status || null,
    },
    {
      sqlName: 'primary_cpc_class',
      label: 'Primary CPC Class',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (_e, ctx) => ctx.primaryCpcClass || null,
    },
    {
      sqlName: 'all_cpc_codes',
      label: 'CPC Classifications',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => dedupeStrings(e.classifications).join('; ') || null,
    },
    {
      sqlName: 'domain_category',
      label: 'Domain Category',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.domainCategory || null,
    },
    {
      sqlName: 'nasa_trl_level',
      label: 'NASA TRL',
      group: 'patent_details',
      sqlType: 'INTEGER',
      align: 'right',
      extractValue: (e) => (typeof e.trlLevel === 'number' ? Math.round(e.trlLevel) : null),
    },
    {
      sqlName: 'nasa_trl_stage',
      label: 'TRL Stage',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.trlLabel || null,
    },
    {
      sqlName: 'origin_postal_address',
      label: 'Origin Address',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.postalAddress || null,
    },
    {
      sqlName: 'interest_priority',
      label: 'Interest Priority',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.interestLevel,
    },
    {
      sqlName: 'collection_folder',
      label: 'Collection',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.collectionTag || null,
    },
    {
      sqlName: 'key_patent_terms',
      label: 'Key Patent Terms',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (_e, ctx) => ctx.topPatentTerms.join('; ') || null,
    },
    {
      sqlName: 'analyst_notes',
      label: 'Analyst Notes',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.notes || null,
    },
    {
      sqlName: 'source_url',
      label: 'Source URL',
      group: 'patent_details',
      sqlType: 'TEXT',
      align: 'left',
      extractValue: (e) => e.sourceUrl || null,
    },
  ];

  for (const col of detailColumns) {
    usedNames.add(col.sqlName);
  }

  // 2. Dynamic Metadata Facet Columns (`meta_*`)
  const rankedMetaKeys = Array.from(metaKeyCoverage.entries())
    .sort((a, b) => b[1].docCount - a[1].docCount || a[1].displayKey.localeCompare(b[1].displayKey))
    .slice(0, maxMetadataColumns);

  const metadataColumns: PatentSqlColumn[] = rankedMetaKeys.map(([normKey, info]) => {
    const sqlName = toSqlIdentifier(info.displayKey, 'meta', usedNames);
    return {
      sqlName,
      label: info.displayKey,
      group: 'metadata_facets',
      sqlType: 'TEXT',
      align: 'left',
      metaKey: normKey,
      extractValue: (_e, ctx) => {
        for (const [k, v] of ctx.metadataMap.entries()) {
          if (k.toLowerCase() === normKey) return v;
        }
        return null;
      },
    };
  });

  // 3. Dynamic Key Patent Term Columns (`term_*`)
  const rankedCandidates = Array.from(corpusTermBuckets.values())
    .filter((b) => (b.isBigram ? b.totalCount >= 2 || b.totalWeight >= 4.0 : b.totalCount >= 2 || entries.length <= 2))
    .sort((a, b) => {
      const scoreA = a.totalWeight * (1 + Math.min(a.docCount - 1, 5) * 0.3);
      const scoreB = b.totalWeight * (1 + Math.min(b.docCount - 1, 5) * 0.3);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.totalCount - a.totalCount;
    });

  const chosenTerms: typeof rankedCandidates = [];
  const chosenBigrams = new Set<string>();
  for (const cand of rankedCandidates) {
    if (chosenTerms.length >= maxTermColumns) break;
    if (!cand.isBigram) {
      let subsumed = false;
      for (const bi of chosenBigrams) {
        if (bi.split(' ').includes(cand.term)) {
          subsumed = true;
          break;
        }
      }
      if (subsumed) continue;
    } else {
      chosenBigrams.add(cand.term);
    }
    chosenTerms.push(cand);
  }

  const termColumns: PatentSqlColumn[] = chosenTerms.map((bucket) => {
    const sqlName = toSqlIdentifier(bucket.term, 'term', usedNames);
    return {
      sqlName,
      label: toDisplayTitle(bucket.term),
      group: 'key_terms',
      sqlType: 'INTEGER',
      align: 'right',
      termKey: bucket.term,
      extractValue: (_e, ctx) => ctx.termCounts.get(bucket.term) || 0,
    };
  });

  return {
    columns: [...detailColumns, ...metadataColumns, ...termColumns],
    detailColumns,
    metadataColumns,
    termColumns,
    rowContexts,
  };
}

export function generatePatentLibrarySql(
  entries: PatentLibraryEntry[],
  dialect: SqlDialect = 'postgresql',
  precomputedSchema?: SynthesizedPatentSchema
): string {
  const schema = precomputedSchema || synthesizePatentLibrarySchema(entries);
  const exportedAt = new Date().toISOString();

  const lines: string[] = [
    `-- Folio & Claim Patent Library SQL Export`,
    `-- Dialect: ${dialect === 'postgresql' ? 'PostgreSQL' : 'SQLite 3'}`,
    `-- Exported At: ${exportedAt}`,
    `-- Total Records: ${entries.length}`,
    `-- Synthesized Columns: ${schema.columns.length} (${schema.detailColumns.length} patent details, ${schema.metadataColumns.length} metadata facets, ${schema.termColumns.length} key patent terms)`,
    '',
  ];

  if (dialect === 'sqlite') {
    lines.push('PRAGMA foreign_keys = ON;', '');
  }

  lines.push('BEGIN;', '', 'CREATE TABLE IF NOT EXISTS patent_library (');
  lines.push('  entry_id TEXT PRIMARY KEY,');
  for (const col of schema.columns) {
    const notNull =
      col.sqlName === 'publication_number' ||
      col.sqlName === 'patent_title' ||
      col.sqlName === 'interest_priority'
        ? ' NOT NULL'
        : col.group === 'key_terms'
          ? ' NOT NULL DEFAULT 0'
          : '';
    lines.push(`  ${col.sqlName} ${col.sqlType}${notNull},`);
  }
  lines.push('  saved_at TEXT NOT NULL,');
  lines.push('  updated_at TEXT NOT NULL');
  lines.push(');', '');

  lines.push(
    'CREATE INDEX IF NOT EXISTS idx_patent_library_pub_number ON patent_library (publication_number);',
    'CREATE INDEX IF NOT EXISTS idx_patent_library_priority ON patent_library (interest_priority);',
    'CREATE INDEX IF NOT EXISTS idx_patent_library_collection ON patent_library (collection_folder);',
    'CREATE INDEX IF NOT EXISTS idx_patent_library_office ON patent_library (patent_office);',
    '',
    'CREATE TABLE IF NOT EXISTS patent_library_inventors (',
    '  entry_id TEXT NOT NULL REFERENCES patent_library(entry_id) ON DELETE CASCADE,',
    '  inventor_name TEXT NOT NULL,',
    '  PRIMARY KEY (entry_id, inventor_name)',
    ');',
    '',
    'CREATE TABLE IF NOT EXISTS patent_library_organizations (',
    '  entry_id TEXT NOT NULL REFERENCES patent_library(entry_id) ON DELETE CASCADE,',
    '  organization_name TEXT NOT NULL,',
    '  PRIMARY KEY (entry_id, organization_name)',
    ');',
    '',
    'CREATE TABLE IF NOT EXISTS patent_library_classifications (',
    '  entry_id TEXT NOT NULL REFERENCES patent_library(entry_id) ON DELETE CASCADE,',
    '  classification_code TEXT NOT NULL,',
    '  PRIMARY KEY (entry_id, classification_code)',
    ');',
    '',
    'CREATE TABLE IF NOT EXISTS patent_library_tags (',
    '  entry_id TEXT NOT NULL REFERENCES patent_library(entry_id) ON DELETE CASCADE,',
    '  tag_kind TEXT NOT NULL,',
    '  tag_value TEXT NOT NULL,',
    '  PRIMARY KEY (entry_id, tag_kind, tag_value)',
    ');',
    '',
    'CREATE TABLE IF NOT EXISTS patent_library_key_terms (',
    '  entry_id TEXT NOT NULL REFERENCES patent_library(entry_id) ON DELETE CASCADE,',
    '  patent_term TEXT NOT NULL,',
    '  occurrence_count INTEGER NOT NULL,',
    '  PRIMARY KEY (entry_id, patent_term)',
    ');',
    ''
  );

  const insertColNames = ['entry_id', ...schema.columns.map((c) => c.sqlName), 'saved_at', 'updated_at'];

  for (const entry of entries) {
    const ctx = schema.rowContexts.get(entry.id) || {
      patentOffice: parsePatentOffice(entry),
      kindCode: parseKindCode(entry),
      primaryCpcClass: parsePrimaryCpcClass(entry.classifications),
      metadataMap: parseMetadataPairs(entry.metadataLabels),
      termCounts: new Map<string, number>(),
      topPatentTerms: [],
    };

    const inventors = dedupeStrings(entry.creators);
    const orgs = dedupeStrings(entry.organizations);
    const codes = dedupeStrings(entry.classifications);
    const labels = dedupeStrings(entry.labels);
    const metaLabels = dedupeStrings(entry.metadataLabels);
    const savedAt = toIsoTimestamp(entry.createdAt);
    const updatedAt = toIsoTimestamp(entry.updatedAt);

    const values: string[] = [sqlNonNullLiteral(entry.id)];
    for (const col of schema.columns) {
      const rawVal = col.extractValue(entry, ctx);
      if (col.sqlType === 'INTEGER') {
        values.push(sqlInt(typeof rawVal === 'number' ? rawVal : null));
      } else if (
        col.sqlName === 'publication_number' ||
        col.sqlName === 'patent_title' ||
        col.sqlName === 'interest_priority'
      ) {
        values.push(sqlNonNullLiteral(rawVal === null ? '' : String(rawVal)));
      } else {
        values.push(sqlLiteral(rawVal === null ? null : String(rawVal)));
      }
    }
    values.push(sqlNonNullLiteral(savedAt), sqlNonNullLiteral(updatedAt));

    lines.push(
      `INSERT INTO patent_library (${insertColNames.join(', ')})`,
      `VALUES (${values.join(', ')})`,
      `ON CONFLICT (entry_id) DO NOTHING;`
    );

    for (const inv of inventors) {
      lines.push(
        `INSERT INTO patent_library_inventors (entry_id, inventor_name) VALUES (${sqlNonNullLiteral(entry.id)}, ${sqlNonNullLiteral(inv)}) ON CONFLICT (entry_id, inventor_name) DO NOTHING;`
      );
    }
    for (const org of orgs) {
      lines.push(
        `INSERT INTO patent_library_organizations (entry_id, organization_name) VALUES (${sqlNonNullLiteral(entry.id)}, ${sqlNonNullLiteral(org)}) ON CONFLICT (entry_id, organization_name) DO NOTHING;`
      );
    }
    for (const code of codes) {
      lines.push(
        `INSERT INTO patent_library_classifications (entry_id, classification_code) VALUES (${sqlNonNullLiteral(entry.id)}, ${sqlNonNullLiteral(code)}) ON CONFLICT (entry_id, classification_code) DO NOTHING;`
      );
    }
    for (const lbl of labels) {
      lines.push(
        `INSERT INTO patent_library_tags (entry_id, tag_kind, tag_value) VALUES (${sqlNonNullLiteral(entry.id)}, 'taxonomy', ${sqlNonNullLiteral(lbl)}) ON CONFLICT (entry_id, tag_kind, tag_value) DO NOTHING;`
      );
    }
    for (const ml of metaLabels) {
      lines.push(
        `INSERT INTO patent_library_tags (entry_id, tag_kind, tag_value) VALUES (${sqlNonNullLiteral(entry.id)}, 'metadata', ${sqlNonNullLiteral(ml)}) ON CONFLICT (entry_id, tag_kind, tag_value) DO NOTHING;`
      );
    }
    for (const term of ctx.topPatentTerms) {
      const cnt = ctx.termCounts.get(term) || 1;
      lines.push(
        `INSERT INTO patent_library_key_terms (entry_id, patent_term, occurrence_count) VALUES (${sqlNonNullLiteral(entry.id)}, ${sqlNonNullLiteral(term)}, ${sqlInt(cnt)}) ON CONFLICT (entry_id, patent_term) DO NOTHING;`
      );
    }
    lines.push('');
  }

  lines.push('COMMIT;', '');
  return lines.join('\n');
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '""';
  let str = String(raw).replace(/\0/g, '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function generatePatentLibraryCsv(
  entries: PatentLibraryEntry[],
  precomputedSchema?: SynthesizedPatentSchema
): string {
  const schema = precomputedSchema || synthesizePatentLibrarySchema(entries);
  const headers = [...schema.columns.map((c) => c.sqlName), 'saved_at', 'updated_at'];

  const rows = entries.map((entry) => {
    const ctx = schema.rowContexts.get(entry.id) || {
      patentOffice: parsePatentOffice(entry),
      kindCode: parseKindCode(entry),
      primaryCpcClass: parsePrimaryCpcClass(entry.classifications),
      metadataMap: parseMetadataPairs(entry.metadataLabels),
      termCounts: new Map<string, number>(),
      topPatentTerms: [],
    };

    const cells: Array<string | number | null> = schema.columns.map((col) =>
      col.extractValue(entry, ctx)
    );
    cells.push(toIsoTimestamp(entry.createdAt), toIsoTimestamp(entry.updatedAt));
    return cells.map(escapeCsvCell).join(',');
  });

  return [headers.join(','), ...rows].join('\r\n');
}

export function generatePatentLibraryJson(
  entries: PatentLibraryEntry[],
  precomputedSchema?: SynthesizedPatentSchema
): string {
  const schema = precomputedSchema || synthesizePatentLibrarySchema(entries);

  const payload = {
    schemaVersion: '2.0',
    exportedAt: new Date().toISOString(),
    recordCount: entries.length,
    sqlColumns: schema.columns.map((col) => ({
      sqlName: col.sqlName,
      label: col.label,
      group: col.group,
      sqlType: col.sqlType,
    })),
    records: entries.map((entry) => {
      const ctx = schema.rowContexts.get(entry.id) || {
        patentOffice: parsePatentOffice(entry),
        kindCode: parseKindCode(entry),
        primaryCpcClass: parsePrimaryCpcClass(entry.classifications),
        metadataMap: parseMetadataPairs(entry.metadataLabels),
        termCounts: new Map<string, number>(),
        topPatentTerms: [],
      };
      const rowObject: Record<string, string | number | null> = {
        entry_id: entry.id,
      };
      for (const col of schema.columns) {
        rowObject[col.sqlName] = col.extractValue(entry, ctx);
      }
      rowObject.saved_at = toIsoTimestamp(entry.createdAt);
      rowObject.updated_at = toIsoTimestamp(entry.updatedAt);
      return rowObject;
    }),
  };

  return JSON.stringify(payload, null, 2);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  triggerBlobDownload(blob, filename);
}

function sanitizeZipFileName(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export async function generatePatentLibraryZipBlob(
  entries: PatentLibraryEntry[],
  precomputedSchema?: SynthesizedPatentSchema
): Promise<Blob> {
  const schema = precomputedSchema || synthesizePatentLibrarySchema(entries);
  const zip = new JSZip();
  const exportedAt = new Date().toISOString();

  const postgresSql = generatePatentLibrarySql(entries, 'postgresql', schema);
  const sqliteSql = generatePatentLibrarySql(entries, 'sqlite', schema);
  const csvContent = generatePatentLibraryCsv(entries, schema);
  const jsonContent = generatePatentLibraryJson(entries, schema);

  const readmeLines = [
    'Folio & Claim — Patent Library Export Bundle',
    '============================================',
    `Exported At: ${exportedAt}`,
    `Total Records: ${entries.length}`,
    `Auto-Generated SQL Columns: ${schema.columns.length}`,
    `  - Patent Details (${schema.detailColumns.length}): ${schema.detailColumns.map((c) => c.sqlName).join(', ')}`,
    `  - Metadata Facets (${schema.metadataColumns.length}): ${schema.metadataColumns.length > 0 ? schema.metadataColumns.map((c) => c.sqlName).join(', ') : 'None detected'}`,
    `  - Key Patent Terms (${schema.termColumns.length}): ${schema.termColumns.length > 0 ? schema.termColumns.map((c) => c.sqlName).join(', ') : 'None detected'}`,
    '',
    'Archive Contents',
    '----------------',
    '1. sql/patent-library-postgresql.sql  — PostgreSQL schema, normalized tables, and INSERT statements',
    '2. sql/patent-library-sqlite.sql      — SQLite 3 schema, PRAGMA foreign_keys, and INSERT statements',
    '3. csv/patent-library.csv             — RFC 4180 CSV synchronized 1:1 with the SQL column headers',
    '4. json/patent-library.json           — Structured JSON dataset including sqlColumns metadata',
    '5. patents/<PUBLICATION_ID>.txt       — Individual plain-text patent dossiers for offline reading',
    '',
    'Quick SQL Import Examples',
    '-------------------------',
    'PostgreSQL: psql -d your_database -f sql/patent-library-postgresql.sql',
    'SQLite 3:   sqlite3 patent_library.db < sql/patent-library-sqlite.sql',
    '',
  ];

  zip.file('README.txt', readmeLines.join('\n'));
  zip.file('sql/patent-library-postgresql.sql', postgresSql);
  zip.file('sql/patent-library-sqlite.sql', sqliteSql);
  zip.file('csv/patent-library.csv', csvContent);
  zip.file('json/patent-library.json', jsonContent);

  const usedDossierNames = new Set<string>();
  entries.forEach((entry, idx) => {
    const ctx = schema.rowContexts.get(entry.id);
    let baseName = sanitizeZipFileName(entry.canonicalId, `patent_${idx + 1}`);
    let fileName = `${baseName}.txt`;
    let dup = 2;
    while (usedDossierNames.has(fileName.toLowerCase())) {
      fileName = `${baseName}_${dup}.txt`;
      dup += 1;
    }
    usedDossierNames.add(fileName.toLowerCase());

    const dossierLines = [
      `Publication Number: ${entry.canonicalId}`,
      `Patent Office:      ${ctx?.patentOffice || entry.sourceType}`,
      `Kind Code:          ${ctx?.kindCode || 'N/A'}`,
      `Title:              ${entry.title}`,
      `Status:             ${entry.status || 'N/A'}`,
      `Filing Date:        ${entry.filingDate || 'N/A'}`,
      `Publication Date:   ${entry.publicationDate || 'N/A'}`,
      `Priority:           ${entry.interestLevel}`,
      `Collection:         ${entry.collectionTag || 'Uncategorized'}`,
      `Domain Category:    ${entry.domainCategory || 'N/A'}`,
      `NASA TRL:           ${typeof entry.trlLevel === 'number' ? `TRL ${entry.trlLevel}${entry.trlLabel ? ` (${entry.trlLabel})` : ''}` : 'N/A'}`,
      `Assignees:          ${dedupeStrings(entry.organizations).join('; ') || 'N/A'}`,
      `Inventors:          ${dedupeStrings(entry.creators).join('; ') || 'N/A'}`,
      `Primary CPC Class:  ${ctx?.primaryCpcClass || 'N/A'}`,
      `All CPC Codes:      ${dedupeStrings(entry.classifications).join('; ') || 'N/A'}`,
      `Postal Address:     ${entry.postalAddress || 'N/A'}`,
      `Source URL:         ${entry.sourceUrl || 'N/A'}`,
      `Key Patent Terms:   ${ctx?.topPatentTerms.join('; ') || 'N/A'}`,
      `Taxonomy Tags:      ${dedupeStrings(entry.labels).join('; ') || 'N/A'}`,
      `Metadata Facets:    ${dedupeStrings(entry.metadataLabels).join('; ') || 'N/A'}`,
      '',
      'Analyst Notes',
      '-------------',
      entry.notes || '(No notes recorded)',
      '',
      'Abstract',
      '--------',
      entry.abstract || '(No abstract recorded)',
      '',
    ];

    zip.file(`patents/${fileName}`, dossierLines.join('\n'));
  });

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
