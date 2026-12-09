import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  BookOpen,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FolderArchive,
  FolderOpen,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { fetchPatentFromGoogle } from '../services/api';
import type { InterestLevel, PatentLibraryEntry, ResearchDocument } from '../types';
import {
  generatePatentLibraryCsv,
  generatePatentLibraryJson,
  generatePatentLibrarySql,
  generatePatentLibraryZipBlob,
  synthesizePatentLibrarySchema,
  triggerBlobDownload,
  triggerFileDownload,
  type PatentColumnGroup,
  type PatentSqlColumn,
  type SqlDialect,
} from '../utils/patentLibraryExport';
import { NASA_TRL_LEVELS } from '../utils/trlGrading';

interface PatentLibraryViewProps {
  entries: PatentLibraryEntry[];
  portfolioDocuments: ResearchDocument[];
  activePortfolioTitle: string;
  isSignedIn: boolean;
  isLoading: boolean;
  onSaveDocumentToLibrary: (
    doc: Partial<ResearchDocument> & {
      canonicalId: string;
      title: string;
      sourceType: 'patent' | 'journal' | 'uploaded';
    },
    options?: {
      interestLevel?: InterestLevel;
      collectionTag?: string;
      notes?: string;
    }
  ) => Promise<void>;
  onUpdateEntry: (
    entryId: string,
    updates: Partial<
      Pick<PatentLibraryEntry, 'interestLevel' | 'collectionTag' | 'notes' | 'labels'>
    >
  ) => Promise<void>;
  onDeleteEntry: (entryId: string) => Promise<void>;
  onOpenInReader?: (canonicalId: string) => void;
}

const INTEREST_OPTIONS: Array<{
  id: InterestLevel;
  label: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
}> = [
  {
    id: 'high',
    label: 'High Priority',
    textClass: 'text-rose-800',
    bgClass: 'bg-rose-50',
    borderClass: 'border-rose-200',
  },
  {
    id: 'medium',
    label: 'Medium',
    textClass: 'text-amber-800',
    bgClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
  },
  {
    id: 'watch',
    label: 'Watchlist',
    textClass: 'text-slate-700',
    bgClass: 'bg-slate-100',
    borderClass: 'border-slate-200',
  },
];

const GROUP_LABELS: Record<PatentColumnGroup, { title: string; accentClass: string }> = {
  patent_details: {
    title: 'Patent Details',
    accentClass: 'text-slate-700 bg-slate-100/80',
  },
  metadata_facets: {
    title: 'Metadata Facets',
    accentClass: 'text-blue-800 bg-blue-50/70',
  },
  key_terms: {
    title: 'Key Patent Terms (Occurrences)',
    accentClass: 'text-emerald-800 bg-emerald-50/70',
  },
};

function formatDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function PatentLibraryView({
  entries,
  portfolioDocuments,
  activePortfolioTitle,
  isSignedIn,
  isLoading,
  onSaveDocumentToLibrary,
  onUpdateEntry,
  onDeleteEntry,
  onOpenInReader,
}: PatentLibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [interestFilter, setInterestFilter] = useState<'all' | InterestLevel>('all');
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [columnGroupFilter, setColumnGroupFilter] = useState<'all' | PatentColumnGroup>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeEntryId, setActiveEntryId] = useState<string | null>(null);

  // Quick-add patent by publication number or patents.google.com URL
  const [quickPatentInput, setQuickPatentInput] = useState('');
  const [quickCollection, setQuickCollection] = useState('Core Prior Art');
  const [quickInterest, setQuickInterest] = useState<InterestLevel>('high');
  const [isAddingPatent, setIsAddingPatent] = useState(false);
  const [quickAddError, setQuickAddError] = useState<string | null>(null);
  const [isSavingAllPortfolio, setIsSavingAllPortfolio] = useState(false);

  // SQL Export & preview state
  const [sqlDialect, setSqlDialect] = useState<SqlDialect>('postgresql');
  const [showSqlPreview, setShowSqlPreview] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);

  // Active inspector draft fields (saved explicitly on click, never on keystroke)
  const [draftCollection, setDraftCollection] = useState('');
  const [draftInterest, setDraftInterest] = useState<InterestLevel>('medium');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftTagInput, setDraftTagInput] = useState('');
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftSavedNotice, setDraftSavedNotice] = useState(false);

  const savedCanonSet = useMemo(
    () => new Set(entries.map((e) => e.canonicalId.trim().toUpperCase())),
    [entries]
  );

  const portfolioCanonSet = useMemo(
    () => new Set(portfolioDocuments.map((d) => d.canonicalId.trim().toUpperCase())),
    [portfolioDocuments]
  );

  const unsavedPortfolioPatents = useMemo(
    () =>
      portfolioDocuments.filter(
        (d) =>
          (d.sourceType === 'patent' || /^[A-Z]{2}\d{4,}/i.test(d.canonicalId)) &&
          !savedCanonSet.has(d.canonicalId.trim().toUpperCase())
      ),
    [portfolioDocuments, savedCanonSet]
  );

  const collections = useMemo(() => {
    const set = new Set<string>();
    for (const entry of entries) {
      const tag = entry.collectionTag.trim();
      if (tag) set.add(tag);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  // Unified auto-generated SQL schema across all saved library entries (drives table view)
  const librarySchema = useMemo(
    () => synthesizePatentLibrarySchema(entries),
    [entries]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (interestFilter !== 'all' && entry.interestLevel !== interestFilter) return false;
      if (
        collectionFilter !== 'all' &&
        (entry.collectionTag.trim() || 'Uncategorized') !== collectionFilter
      ) {
        return false;
      }
      if (!q) return true;
      const ctx = librarySchema.rowContexts.get(entry.id);
      const haystack = [
        entry.canonicalId,
        entry.title,
        entry.abstract,
        entry.collectionTag,
        entry.domainCategory,
        entry.notes,
        entry.postalAddress,
        ctx?.patentOffice || '',
        ctx?.kindCode || '',
        ctx?.primaryCpcClass || '',
        ...(ctx?.topPatentTerms || []),
        ...entry.organizations,
        ...entry.creators,
        ...entry.classifications,
        ...entry.labels,
        ...entry.metadataLabels,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, searchQuery, interestFilter, collectionFilter, librarySchema]);

  const activeEntry = useMemo(
    () => entries.find((e) => e.id === activeEntryId) || filteredEntries[0] || null,
    [entries, activeEntryId, filteredEntries]
  );

  useEffect(() => {
    if (!activeEntry) return;
    setDraftCollection(activeEntry.collectionTag || '');
    setDraftInterest(activeEntry.interestLevel);
    setDraftNotes(activeEntry.notes || '');
    setDraftTagInput('');
  }, [activeEntry?.id, activeEntry?.collectionTag, activeEntry?.interestLevel, activeEntry?.notes]);

  const exportTargetEntries = useMemo(() => {
    if (selectedIds.size > 0) {
      return entries.filter((e) => selectedIds.has(e.id));
    }
    return filteredEntries;
  }, [entries, filteredEntries, selectedIds]);

  // Synthesize export schema from exact export target (reuses librarySchema when exporting all)
  const exportSchema = useMemo(() => {
    if (exportTargetEntries.length === entries.length) return librarySchema;
    return synthesizePatentLibrarySchema(exportTargetEntries);
  }, [exportTargetEntries, entries.length, librarySchema]);

  // Scrollable columns displayed after sticky `publication_number`
  const scrollableTableColumns = useMemo(() => {
    const nonPrimary = librarySchema.columns.filter((c) => c.sqlName !== 'publication_number');
    if (columnGroupFilter === 'all') return nonPrimary;
    return nonPrimary.filter((c) => c.group === columnGroupFilter);
  }, [librarySchema.columns, columnGroupFilter]);

  const groupedColumnSpans = useMemo(() => {
    const spans: Array<{ group: PatentColumnGroup; count: number }> = [];
    for (const col of scrollableTableColumns) {
      const last = spans[spans.length - 1];
      if (last && last.group === col.group) {
        last.count += 1;
      } else {
        spans.push({ group: col.group, count: 1 });
      }
    }
    return spans;
  }, [scrollableTableColumns]);

  const sqlPreviewText = useMemo(
    () =>
      showSqlPreview
        ? generatePatentLibrarySql(exportTargetEntries, sqlDialect, exportSchema)
        : '',
    [showSqlPreview, exportTargetEntries, sqlDialect, exportSchema]
  );

  const metrics = useMemo(() => {
    const highCount = entries.filter((e) => e.interestLevel === 'high').length;
    const trlValues = entries
      .map((e) => e.trlLevel)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const avgTrl =
      trlValues.length > 0
        ? (trlValues.reduce((sum, v) => sum + v, 0) / trlValues.length).toFixed(1)
        : '—';
    return {
      total: entries.length,
      highCount,
      avgTrl,
      totalColumns: librarySchema.columns.length,
      detailColCount: librarySchema.detailColumns.length,
      metaColCount: librarySchema.metadataColumns.length,
      termColCount: librarySchema.termColumns.length,
    };
  }, [entries, librarySchema]);

  const allFilteredSelected =
    filteredEntries.length > 0 && filteredEntries.every((e) => selectedIds.has(e.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredEntries.map((e) => e.id)));
    }
  };

  const toggleRowSelect = (entryId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  };

  const handleQuickAddPatent = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawInput = quickPatentInput.trim();
    if (!rawInput) return;
    setIsAddingPatent(true);
    setQuickAddError(null);
    try {
      const res = await fetchPatentFromGoogle(rawInput);
      await onSaveDocumentToLibrary(res.patent, {
        interestLevel: quickInterest,
        collectionTag: quickCollection.trim() || 'General Library',
      });
      setQuickPatentInput('');
    } catch (err) {
      setQuickAddError(
        err instanceof Error
          ? err.message
          : 'Could not retrieve patent from patents.google.com.'
      );
    } finally {
      setIsAddingPatent(false);
    }
  };

  const handleSaveAllPortfolioPatents = async () => {
    if (unsavedPortfolioPatents.length === 0) return;
    setIsSavingAllPortfolio(true);
    try {
      for (const doc of unsavedPortfolioPatents) {
        await onSaveDocumentToLibrary(doc, {
          interestLevel: 'medium',
          collectionTag: activePortfolioTitle.slice(0, 60) || 'Portfolio',
        });
      }
    } finally {
      setIsSavingAllPortfolio(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!activeEntry) return;
    setIsSavingDraft(true);
    try {
      await onUpdateEntry(activeEntry.id, {
        interestLevel: draftInterest,
        collectionTag: draftCollection.trim(),
        notes: draftNotes,
      });
      setDraftSavedNotice(true);
      setTimeout(() => setDraftSavedNotice(false), 1800);
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleAddEntryTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry) return;
    const clean = draftTagInput.trim();
    if (!clean || activeEntry.labels.includes(clean)) {
      setDraftTagInput('');
      return;
    }
    const nextLabels = [...activeEntry.labels, clean].slice(0, 20);
    await onUpdateEntry(activeEntry.id, { labels: nextLabels });
    setDraftTagInput('');
  };

  const handleRemoveEntryTag = async (tagToRemove: string) => {
    if (!activeEntry) return;
    await onUpdateEntry(activeEntry.id, {
      labels: activeEntry.labels.filter((t) => t !== tagToRemove),
    });
  };

  const handleExportSql = () => {
    const sql = generatePatentLibrarySql(exportTargetEntries, sqlDialect, exportSchema);
    const suffix = sqlDialect === 'postgresql' ? 'postgres' : 'sqlite';
    triggerFileDownload(
      sql,
      `patent-library-${suffix}-${formatDateStamp()}.sql`,
      'application/sql;charset=utf-8'
    );
  };

  const handleExportCsv = () => {
    const csv = generatePatentLibraryCsv(exportTargetEntries, exportSchema);
    triggerFileDownload(
      csv,
      `patent-library-${formatDateStamp()}.csv`,
      'text/csv;charset=utf-8'
    );
  };

  const handleExportJson = () => {
    const json = generatePatentLibraryJson(exportTargetEntries, exportSchema);
    triggerFileDownload(
      json,
      `patent-library-${formatDateStamp()}.json`,
      'application/json;charset=utf-8'
    );
  };

  const handleExportZip = async () => {
    if (exportTargetEntries.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    try {
      const zipBlob = await generatePatentLibraryZipBlob(exportTargetEntries, exportSchema);
      triggerBlobDownload(zipBlob, `patent-library-bundle-${formatDateStamp()}.zip`);
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleCopySql = async () => {
    const sql = generatePatentLibrarySql(exportTargetEntries, sqlDialect, exportSchema);
    try {
      await navigator.clipboard.writeText(sql);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 1800);
    } catch {
      // Clipboard write unavailable in restricted context
    }
  };

  const exportScopeLabel =
    selectedIds.size > 0
      ? `${exportTargetEntries.length} selected`
      : filteredEntries.length !== entries.length
        ? `${exportTargetEntries.length} filtered`
        : `${exportTargetEntries.length} total`;

  const renderDynamicCell = (
    entry: PatentLibraryEntry,
    col: PatentSqlColumn
  ): React.ReactNode => {
    const ctx = librarySchema.rowContexts.get(entry.id);
    if (!ctx) return <span className="text-slate-300">—</span>;

    const rawVal = col.extractValue(entry, ctx);

    if (col.sqlName === 'interest_priority') {
      const interestMeta =
        INTEREST_OPTIONS.find((o) => o.id === entry.interestLevel) || INTEREST_OPTIONS[1];
      return (
        <div onClick={(e) => e.stopPropagation()}>
          <select
            value={entry.interestLevel}
            onChange={(e) =>
              void onUpdateEntry(entry.id, {
                interestLevel: e.target.value as InterestLevel,
              })
            }
            aria-label={`Priority for ${entry.canonicalId}`}
            className={`px-2 py-0.5 text-[11px] font-medium border rounded cursor-pointer focus:outline-none ${interestMeta.bgClass} ${interestMeta.borderClass} ${interestMeta.textClass}`}
          >
            {INTEREST_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (col.sqlName === 'nasa_trl_level') {
      if (typeof rawVal !== 'number') {
        return <span className="font-mono tabular-nums text-slate-300">—</span>;
      }
      const trlSpec = NASA_TRL_LEVELS.find((s) => s.level === rawVal);
      return (
        <span
          className="font-mono tabular-nums font-semibold"
          style={trlSpec ? { color: trlSpec.textHex } : undefined}
        >
          TRL {rawVal}
        </span>
      );
    }

    if (col.sqlName === 'source_url') {
      const url = typeof rawVal === 'string' ? rawVal : '';
      if (!url || !/^https?:\/\//i.test(url)) {
        return <span className="text-slate-300">—</span>;
      }
      return (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-blue-700 hover:underline whitespace-nowrap"
        >
          <span>Open</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      );
    }

    if (col.group === 'key_terms') {
      const count = typeof rawVal === 'number' ? rawVal : 0;
      return (
        <span
          className={`font-mono tabular-nums ${
            count > 0 ? 'font-semibold text-emerald-800' : 'text-slate-300'
          }`}
        >
          {count}
        </span>
      );
    }

    if (rawVal === null || rawVal === '') {
      return <span className="text-slate-300">—</span>;
    }

    const str = String(rawVal);

    if (col.sqlName === 'patent_title') {
      return (
        <div className="font-medium text-slate-900 min-w-[220px] max-w-[280px] line-clamp-2 leading-snug">
          {str}
        </div>
      );
    }

    if (col.sqlName === 'filing_date' || col.sqlName === 'publication_date' || col.sqlName === 'kind_code') {
      return <span className="font-mono tabular-nums text-slate-700 whitespace-nowrap">{str}</span>;
    }

    if (col.sqlName === 'key_patent_terms' || col.sqlName === 'all_cpc_codes' || col.sqlName === 'inventor_names' || col.sqlName === 'assignee_organization' || col.sqlName === 'analyst_notes' || col.sqlName === 'origin_postal_address') {
      return (
        <div title={str} className="text-slate-700 min-w-[140px] max-w-[220px] truncate">
          {str}
        </div>
      );
    }

    return (
      <div title={str} className="text-slate-700 max-w-[180px] truncate">
        {str}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Database Export Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-700 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900">
                Patent Library &amp; Auto-Generated SQL Schema
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              SQL column headers are automatically derived from your saved patent details, metadata facets, and top key terms — synchronized across the table view, SQL dump, and CSV export
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md"
              role="group"
              aria-label="SQL Export Dialect"
            >
              {(
                [
                  { id: 'postgresql', label: 'PostgreSQL' },
                  { id: 'sqlite', label: 'SQLite' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSqlDialect(opt.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    sqlDialect === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleExportSql}
              disabled={exportTargetEntries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export SQL ({exportScopeLabel})</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportZip()}
              disabled={exportTargetEntries.length === 0 || isExportingZip}
              title="Download a .zip archive containing PostgreSQL SQL, SQLite SQL, CSV, JSON, schema README, and individual patent dossiers"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {isExportingZip ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderArchive className="w-3.5 h-3.5" />
              )}
              <span>{isExportingZip ? 'Zipping…' : 'Download ZIP'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exportTargetEntries.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              disabled={exportTargetEntries.length === 0}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5 text-amber-700" />
              <span>JSON</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSqlPreview((v) => !v)}
              disabled={exportTargetEntries.length === 0}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                showSqlPreview
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>{showSqlPreview ? 'Hide SQL' : 'Inspect SQL'}</span>
            </button>
          </div>
        </div>

        {/* 4-Metric Quantitative Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border border-slate-200 rounded-md bg-slate-50/60">
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">Saved Library Records</div>
            <div className="text-sm font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {metrics.total}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">Auto SQL Columns</div>
            <div className="text-sm font-mono tabular-nums font-semibold text-blue-700 mt-0.5">
              {metrics.totalColumns}
              <span className="ml-1.5 text-[11px] font-normal text-slate-500">
                ({metrics.detailColCount} detail · {metrics.metaColCount} facet · {metrics.termColCount} term)
              </span>
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">High Priority Patents</div>
            <div className="text-sm font-mono tabular-nums font-semibold text-rose-700 mt-0.5">
              {metrics.highCount}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500">Average NASA TRL</div>
            <div className="text-sm font-mono tabular-nums font-semibold text-emerald-700 mt-0.5">
              {metrics.avgTrl === '—' ? '—' : `TRL ${metrics.avgTrl}`}
            </div>
          </div>
        </div>

        {/* Direct Save by Patent ID / URL + Quick Portfolio Import */}
        <form
          onSubmit={handleQuickAddPatent}
          className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2 pt-1"
        >
          <input
            type="text"
            value={quickPatentInput}
            onChange={(e) => setQuickPatentInput(e.target.value)}
            placeholder="Save patent by ID or URL (e.g. US10617056B2 or https://patents.google.com/patent/US10806081B2/en)"
            className="flex-1 px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-600"
          />
          <input
            type="text"
            value={quickCollection}
            onChange={(e) => setQuickCollection(e.target.value)}
            placeholder="Collection name"
            className="w-full lg:w-44 px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-600"
          />
          <select
            value={quickInterest}
            onChange={(e) => setQuickInterest(e.target.value as InterestLevel)}
            aria-label="Interest priority for new patent"
            className="w-full lg:w-36 px-2.5 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          >
            {INTEREST_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={isAddingPatent || !quickPatentInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            {isAddingPatent ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BookmarkPlus className="w-3.5 h-3.5" />
            )}
            <span>{isAddingPatent ? 'Fetching…' : 'Save Patent'}</span>
          </button>

          {unsavedPortfolioPatents.length > 0 && (
            <button
              type="button"
              onClick={handleSaveAllPortfolioPatents}
              disabled={isSavingAllPortfolio}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              {isSavingAllPortfolio ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>Save {unsavedPortfolioPatents.length} from Portfolio</span>
            </button>
          )}
        </form>

        {quickAddError && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-3 py-2">
            {quickAddError}
          </p>
        )}

        {!isSignedIn && (
          <p className="text-[11px] text-slate-500">
            Saved records are stored in your browser right now. Sign in from the top bar to sync your Patent Library across devices.
          </p>
        )}

        {/* Collapsible Live SQL Schema & INSERT Preview */}
        {showSqlPreview && exportTargetEntries.length > 0 && (
          <div className="border border-slate-200 rounded-md overflow-hidden bg-slate-950 text-slate-100">
            <div className="px-3.5 py-2 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-mono text-slate-300">
                <Code2 className="w-3.5 h-3.5 text-blue-400" />
                <span>
                  patent-library-{sqlDialect === 'postgresql' ? 'postgres' : 'sqlite'}-{formatDateStamp()}.sql
                </span>
                <span className="text-slate-500">·</span>
                <span className="text-slate-400 tabular-nums">
                  {exportSchema.columns.length} SQL columns · 6 relational tables · {exportTargetEntries.length}{' '}
                  {exportTargetEntries.length === 1 ? 'record' : 'records'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded transition-colors cursor-pointer"
                >
                  {copiedSql ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportSql}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-600 rounded transition-colors cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Download .sql</span>
                </button>
              </div>
            </div>
            <pre className="p-3.5 text-[11px] font-mono leading-relaxed overflow-auto max-h-[300px] text-slate-200">
              {sqlPreviewText}
            </pre>
          </div>
        )}
      </div>

      {/* Main Synchronized SQL Table + Right-Hand Curation Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4 min-w-0">
          {/* Search, Priority & Collection Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by publication number, office, CPC, key terms, assignee, or notes…"
                className="w-full pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-md">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'high', label: 'High' },
                    { id: 'medium', label: 'Medium' },
                    { id: 'watch', label: 'Watch' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setInterestFilter(opt.id)}
                    className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      interestFilter === opt.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <select
                value={collectionFilter}
                onChange={(e) => setCollectionFilter(e.target.value)}
                aria-label="Filter library by collection"
                className="max-w-[170px] px-2.5 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
              >
                <option value="all">All Collections</option>
                {collections.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>

              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-xs text-slate-500 hover:text-slate-900 underline cursor-pointer whitespace-nowrap"
                >
                  Clear ({selectedIds.size})
                </button>
              )}
            </div>
          </div>

          {/* Synchronized SQL Column Group View Switcher */}
          {entries.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100">
              <div
                className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md"
                role="tablist"
                aria-label="SQL Column Groups"
              >
                {(
                  [
                    { id: 'all', label: `All SQL Columns (${metrics.totalColumns})` },
                    { id: 'patent_details', label: `Patent Details (${metrics.detailColCount})` },
                    { id: 'metadata_facets', label: `Metadata Facets (${metrics.metaColCount})` },
                    { id: 'key_terms', label: `Key Patent Terms (${metrics.termColCount})` },
                  ] as const
                ).map((tab) => {
                  const isActive = columnGroupFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setColumnGroupFilter(tab.id)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <span className="text-[11px] text-slate-500">
                Headers synced 1:1 with SQL &amp; CSV exports
              </span>
            </div>
          )}

          {isLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading Patent Library…</span>
            </div>
          ) : entries.length === 0 ? (
            <div className="py-12 px-6 text-center border border-dashed border-slate-200 rounded-md space-y-3">
              <FolderOpen className="w-7 h-7 text-slate-300 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-800">
                  Your Patent Library is empty
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Save patents of interest from the Dashboard, Discover search, Reader, or Citation Graph — SQL column headers for patent details, metadata facets, and key terms will generate automatically.
                </p>
              </div>
              {unsavedPortfolioPatents.length > 0 && (
                <button
                  type="button"
                  onClick={handleSaveAllPortfolioPatents}
                  disabled={isSavingAllPortfolio}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors cursor-pointer"
                >
                  {isSavingAllPortfolio ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <BookmarkPlus className="w-3.5 h-3.5" />
                  )}
                  <span>
                    Save {unsavedPortfolioPatents.length} Portfolio{' '}
                    {unsavedPortfolioPatents.length === 1 ? 'Patent' : 'Patents'} to Library
                  </span>
                </button>
              )}
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md">
              No saved library records match the current search or filter.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse">
                <thead>
                  {/* Tier 1: Column Group Headers */}
                  <tr className="border-b border-slate-200 text-[10px] font-semibold tracking-wide">
                    <th
                      colSpan={2}
                      className="sticky left-0 z-20 bg-slate-100 px-3 py-1.5 text-slate-700 border-r border-slate-200 whitespace-nowrap"
                    >
                      Primary Key
                    </th>
                    {groupedColumnSpans.map((span, idx) => (
                      <th
                        key={`${span.group}-${idx}`}
                        colSpan={span.count}
                        className={`px-3 py-1.5 border-r border-slate-200 whitespace-nowrap ${GROUP_LABELS[span.group].accentClass}`}
                      >
                        {GROUP_LABELS[span.group].title}
                      </th>
                    ))}
                    <th className="bg-slate-100 px-3 py-1.5 text-right text-slate-600 whitespace-nowrap">
                      Actions
                    </th>
                  </tr>

                  {/* Tier 2: Auto-Generated SQL Column Headers */}
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-700">
                    <th className="sticky left-0 z-20 bg-slate-50 py-2 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAll}
                        aria-label="Select all visible library entries"
                        className="rounded border-slate-300 cursor-pointer"
                      />
                    </th>
                    <th
                      title="Primary publication number (SQL column: publication_number · TEXT)"
                      className="sticky left-8 z-20 bg-slate-50 py-2 px-3 border-r border-slate-200 whitespace-nowrap"
                    >
                      <div className="font-mono text-[11px] font-semibold text-slate-900">
                        publication_number
                      </div>
                      <div className="text-[10px] font-normal text-slate-500">TEXT</div>
                    </th>
                    {scrollableTableColumns.map((col) => (
                      <th
                        key={col.sqlName}
                        title={`${col.label} (SQL column: ${col.sqlName} · ${col.sqlType})`}
                        className={`py-2 px-3 whitespace-nowrap border-r border-slate-100 ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        }`}
                      >
                        <div className="font-mono text-[11px] font-semibold text-slate-800">
                          {col.sqlName}
                        </div>
                        <div className="text-[10px] font-normal text-slate-500">
                          {col.label} · {col.sqlType}
                        </div>
                      </th>
                    ))}
                    <th className="py-2 px-3 text-right whitespace-nowrap text-slate-500">
                      Remove
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredEntries.map((entry) => {
                    const isSelected = selectedIds.has(entry.id);
                    const isActive = activeEntry?.id === entry.id;
                    const rowBg = isActive ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50';
                    const stickyBg = isActive ? 'bg-blue-50' : 'bg-white';

                    return (
                      <tr
                        key={entry.id}
                        onClick={() => setActiveEntryId(entry.id)}
                        className={`transition-colors align-middle cursor-pointer ${rowBg}`}
                      >
                        <td
                          className={`sticky left-0 z-10 py-2.5 px-3 ${stickyBg}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleRowSelect(entry.id)}
                            aria-label={`Select ${entry.canonicalId}`}
                            className="rounded border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td
                          className={`sticky left-8 z-10 py-2.5 px-3 border-r border-slate-200 whitespace-nowrap font-mono tabular-nums text-[11px] font-semibold ${stickyBg} ${
                            entry.sourceType === 'patent' ? 'text-blue-700' : 'text-emerald-700'
                          }`}
                        >
                          {entry.canonicalId}
                        </td>
                        {scrollableTableColumns.map((col) => (
                          <td
                            key={col.sqlName}
                            className={`py-2.5 px-3 border-r border-slate-100/80 ${
                              col.align === 'right' ? 'text-right' : 'text-left'
                            }`}
                          >
                            {renderDynamicCell(entry, col)}
                          </td>
                        ))}
                        <td
                          className="py-2.5 px-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                next.delete(entry.id);
                                return next;
                              });
                              void onDeleteEntry(entry.id);
                            }}
                            aria-label={`Remove ${entry.canonicalId} from Patent Library`}
                            className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right-Hand Curation & Record Inspector */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          {!activeEntry ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Select a saved patent row to inspect its extracted terms and edit priority, collection, tags, and review notes.
            </div>
          ) : (
            <>
              <div className="pb-3 border-b border-slate-100 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono tabular-nums font-semibold text-blue-700">
                    {activeEntry.canonicalId}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {activeEntry.status || 'Saved'}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                  {activeEntry.title}
                </h3>
                <div className="text-[11px] text-slate-500 tabular-nums">
                  {[
                    librarySchema.rowContexts.get(activeEntry.id)?.patentOffice || '',
                    activeEntry.filingDate ? `Filed ${activeEntry.filingDate}` : '',
                    activeEntry.publicationDate ? `Pub ${activeEntry.publicationDate}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1.5">
                  {onOpenInReader &&
                    portfolioCanonSet.has(activeEntry.canonicalId.trim().toUpperCase()) && (
                      <button
                        type="button"
                        onClick={() => onOpenInReader(activeEntry.canonicalId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors cursor-pointer"
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>Open in Reader</span>
                      </button>
                    )}
                  {activeEntry.sourceUrl && /^https?:\/\//i.test(activeEntry.sourceUrl) && (
                    <a
                      href={activeEntry.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded transition-colors"
                    >
                      <span>View Source</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              {/* Curation Fields */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="lib-entry-priority"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Priority
                    </label>
                    <select
                      id="lib-entry-priority"
                      value={draftInterest}
                      onChange={(e) => setDraftInterest(e.target.value as InterestLevel)}
                      className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded focus:outline-none focus:bg-white focus:border-blue-600"
                    >
                      {INTEREST_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="lib-entry-collection"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Collection
                    </label>
                    <input
                      id="lib-entry-collection"
                      type="text"
                      value={draftCollection}
                      onChange={(e) => setDraftCollection(e.target.value)}
                      placeholder="e.g. Core Prior Art"
                      maxLength={80}
                      className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded focus:outline-none focus:bg-white focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="lib-entry-notes"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Analyst Review Notes
                  </label>
                  <textarea
                    id="lib-entry-notes"
                    rows={3}
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    maxLength={5000}
                    placeholder="Document claim relevance, FTO risk, licensing value, or prior-art overlap…"
                    className="w-full px-2.5 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={isSavingDraft}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded transition-colors cursor-pointer"
                >
                  {isSavingDraft ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : draftSavedNotice ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isSavingDraft
                      ? 'Saving…'
                      : draftSavedNotice
                        ? 'Changes Saved'
                        : 'Save Curation Changes'}
                  </span>
                </button>
              </div>

              {/* Extracted Key Patent Terms for Selected Record */}
              {(() => {
                const ctx = librarySchema.rowContexts.get(activeEntry.id);
                if (!ctx || ctx.topPatentTerms.length === 0) return null;
                return (
                  <div className="pt-3 border-t border-slate-100 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-700">
                      Extracted Key Patent Terms
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {ctx.topPatentTerms
                        .map((t) => `${t} (${ctx.termCounts.get(t) || 1})`)
                        .join(' · ')}
                    </p>
                  </div>
                );
              })()}

              {/* Tags */}
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <div className="text-[11px] font-semibold text-slate-700">Library Tags</div>
                <div className="flex flex-wrap gap-1.5">
                  {activeEntry.labels.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-slate-700 bg-slate-100 border border-slate-200 rounded"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() => void handleRemoveEntryTag(tag)}
                        aria-label={`Remove tag ${tag}`}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <form onSubmit={handleAddEntryTag} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={draftTagInput}
                    onChange={(e) => setDraftTagInput(e.target.value)}
                    placeholder="Add custom tag…"
                    maxLength={60}
                    className="flex-1 px-2.5 py-1 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded focus:outline-none focus:bg-white focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    disabled={!draftTagInput.trim()}
                    className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded cursor-pointer"
                  >
                    Add
                  </button>
                </form>
              </div>

              {/* Bibliographic Metadata */}
              <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                {activeEntry.organizations.length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-700">Assignees</div>
                    <p className="text-slate-600 mt-0.5">{activeEntry.organizations.join(', ')}</p>
                  </div>
                )}
                {activeEntry.creators.length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-700">Inventors</div>
                    <p className="text-slate-600 mt-0.5">{activeEntry.creators.join(', ')}</p>
                  </div>
                )}
                {activeEntry.classifications.length > 0 && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-700">Classifications</div>
                    <p className="font-mono text-[11px] text-slate-600 mt-0.5">
                      {activeEntry.classifications.slice(0, 8).join(', ')}
                    </p>
                  </div>
                )}
                {activeEntry.postalAddress && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-700">Postal Address</div>
                    <p className="text-slate-600 mt-0.5">{activeEntry.postalAddress}</p>
                  </div>
                )}
                {activeEntry.abstract && (
                  <div>
                    <div className="text-[11px] font-semibold text-slate-700">Abstract</div>
                    <p className="text-slate-600 mt-0.5 leading-relaxed line-clamp-5">
                      {activeEntry.abstract}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
