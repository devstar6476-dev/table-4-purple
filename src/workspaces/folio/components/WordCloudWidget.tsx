import { useMemo, useState } from 'react';
import { BookOpen, Cloud, Filter, Search, X } from 'lucide-react';
import type { ResearchDocument } from '../types';
import {
  buildPatentWordCloud,
  extractTermSnippet,
  type WordCloudCorpus,
  type WordCloudTerm,
} from '../utils/patentMetadata';
import { getNasaTrlSpec, resolveDocumentTrl } from '../utils/trlGrading';

interface WordCloudWidgetProps {
  documents: ResearchDocument[];
  onSelectDocument: (docId: string) => void;
}

type ColorMode = 'source' | 'trl' | 'frequency';

const SOURCE_COLORS: Record<WordCloudTerm['dominantSource'], string> = {
  'Title & Labels': '#1D4ED8',
  Claims: '#6D28D9',
  Metadata: '#0F766E',
  Abstract: '#334155',
};

function getTermColor(term: WordCloudTerm, mode: ColorMode): string {
  if (mode === 'trl') {
    const spec = getNasaTrlSpec(Math.round(term.avgTrl));
    return spec.textHex;
  }
  if (mode === 'frequency') {
    if (term.normalizedScore >= 0.72) return '#1D4ED8';
    if (term.normalizedScore >= 0.45) return '#0F766E';
    if (term.normalizedScore >= 0.22) return '#334155';
    return '#64748B';
  }
  return SOURCE_COLORS[term.dominantSource];
}

/**
 * Interleaves sorted terms from center outward so dominant terms anchor
 * the middle of the visual cloud while lower-frequency terms surround them.
 */
function arrangeCenterOutward(terms: WordCloudTerm[]): WordCloudTerm[] {
  const result: WordCloudTerm[] = [];
  for (let i = 0; i < terms.length; i += 1) {
    if (i % 2 === 0) {
      result.push(terms[i]);
    } else {
      result.unshift(terms[i]);
    }
  }
  return result;
}

function renderHighlightedSnippet(snippet: string, term: string) {
  if (!term) return snippet;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = snippet.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, idx) =>
    part.toLowerCase() === term.toLowerCase() ? (
      <mark
        key={`${part}-${idx}`}
        className="bg-blue-100 text-blue-900 font-medium px-0.5 rounded-xs"
      >
        {part}
      </mark>
    ) : (
      <span key={`${part}-${idx}`}>{part}</span>
    )
  );
}

export function WordCloudWidget({ documents, onSelectDocument }: WordCloudWidgetProps) {
  const [scopeDocId, setScopeDocId] = useState<string>('all');
  const [corpus, setCorpus] = useState<WordCloudCorpus>('all');
  const [colorMode, setColorMode] = useState<ColorMode>('source');
  const [filterBoilerplate, setFilterBoilerplate] = useState(true);
  const [includeBigrams, setIncludeBigrams] = useState(true);
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedTerm, setSelectedTerm] = useState<string | null>(null);
  const [hoveredTerm, setHoveredTerm] = useState<WordCloudTerm | null>(null);

  const scopedDocs = useMemo(() => {
    if (scopeDocId === 'all') return documents;
    return documents.filter((d) => d.id === scopeDocId);
  }, [documents, scopeDocId]);

  const rankedTerms = useMemo(
    () =>
      buildPatentWordCloud(scopedDocs, {
        corpus,
        filterPatentBoilerplate: filterBoilerplate,
        includeBigrams,
        maxTerms: 50,
      }),
    [scopedDocs, corpus, filterBoilerplate, includeBigrams]
  );

  const visibleTerms = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return rankedTerms;
    return rankedTerms.filter((t) => t.term.toLowerCase().includes(q));
  }, [rankedTerms, searchFilter]);

  const cloudTerms = useMemo(() => arrangeCenterOutward(visibleTerms), [visibleTerms]);

  const activeTermObj = useMemo(
    () => rankedTerms.find((t) => t.term === selectedTerm) || null,
    [rankedTerms, selectedTerm]
  );

  const matchingDocs = useMemo(() => {
    if (!activeTermObj) return [];
    const idSet = new Set(activeTermObj.docIds);
    return scopedDocs.filter((d) => idSet.has(d.id));
  }, [activeTermObj, scopedDocs]);

  const topTenTerms = useMemo(() => rankedTerms.slice(0, 8), [rankedTerms]);
  const maxTermCount = topTenTerms[0]?.count || 1;

  const inspectTerm = hoveredTerm || activeTermObj;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-blue-700" />
            <h3 className="text-base font-semibold text-slate-900">
              Patent Terminology Word Cloud &amp; Frequency Explorer
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Weighted TF term and phrase cloud across patent claims, abstracts, and automated metadata labels — click any term to inspect matching patents
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={scopeDocId}
            onChange={(e) => {
              setScopeDocId(e.target.value);
              setSelectedTerm(null);
            }}
            aria-label="Word cloud document scope"
            className="max-w-[220px] px-2.5 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          >
            <option value="all">Entire Portfolio ({documents.length} docs)</option>
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.canonicalId} — {doc.title.slice(0, 34)}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'All Fields' },
                { id: 'claims', label: 'Claims' },
                { id: 'abstract', label: 'Abstracts' },
                { id: 'metadata', label: 'Metadata' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setCorpus(opt.id);
                  setSelectedTerm(null);
                }}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  corpus === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Filter & Coloring Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-2 px-3 bg-slate-50 border border-slate-200/80 rounded-md text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeBigrams}
              onChange={(e) => setIncludeBigrams(e.target.checked)}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>Technical Phrases</span>
          </label>

          <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={filterBoilerplate}
              onChange={(e) => setFilterBoilerplate(e.target.checked)}
              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
            />
            <span>Filter Patent Boilerplate</span>
          </label>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Highlight term…"
              className="pl-7 pr-2.5 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600 w-36"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-[11px] text-slate-500">Color:</span>
          {(
            [
              { id: 'source', label: 'Source' },
              { id: 'trl', label: 'NASA TRL' },
              { id: 'frequency', label: 'Frequency' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setColorMode(mode.id)}
              className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                colorMode === mode.id
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {cloudTerms.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md">
          No patent terms match the current scope or filter. Try switching corpus to &ldquo;All Fields&rdquo; or clearing the search box.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Interactive Word Cloud Canvas */}
          <div className="lg:col-span-8 flex flex-col gap-3">
            <div className="min-h-[260px] p-5 bg-slate-50/70 border border-slate-200 rounded-md flex flex-wrap items-center justify-center content-center gap-x-3.5 gap-y-2.5">
              {cloudTerms.map((item) => {
                const isSelected = selectedTerm === item.term;
                const color = getTermColor(item, colorMode);
                const fontWeight =
                  item.normalizedScore >= 0.65 ? 700 : item.normalizedScore >= 0.3 ? 600 : 500;

                return (
                  <button
                    key={item.term}
                    type="button"
                    onClick={() =>
                      setSelectedTerm((prev) => (prev === item.term ? null : item.term))
                    }
                    onMouseEnter={() => setHoveredTerm(item)}
                    onMouseLeave={() => setHoveredTerm((cur) => (cur?.term === item.term ? null : cur))}
                    style={{
                      fontSize: `${item.fontSizePx}px`,
                      fontWeight,
                      color: isSelected ? '#FFFFFF' : color,
                      backgroundColor: isSelected ? '#1D4ED8' : 'transparent',
                      lineHeight: 1.15,
                    }}
                    className={`px-2 py-0.5 rounded transition-all cursor-pointer select-none ${
                      isSelected
                        ? 'shadow-xs ring-2 ring-blue-300'
                        : 'hover:bg-white hover:shadow-xs'
                    }`}
                    title={`${item.term} — ${item.count} occurrences across ${item.docCount} document(s)`}
                  >
                    {item.term}
                  </button>
                );
              })}
            </div>

            {/* Live Term Telemetry Readout & Legend */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 px-1">
              {inspectTerm ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">&ldquo;{inspectTerm.term}&rdquo;</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {inspectTerm.count} hit{inspectTerm.count === 1 ? '' : 's'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {inspectTerm.docCount} / {scopedDocs.length} doc{scopedDocs.length === 1 ? '' : 's'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Dominant: {inspectTerm.dominantSource}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">Avg TRL {inspectTerm.avgTrl}</span>
                </div>
              ) : (
                <span className="text-slate-500">
                  Showing {cloudTerms.length} weighted terms across {scopedDocs.length} document
                  {scopedDocs.length === 1 ? '' : 's'}. Hover or click any term to inspect source patents.
                </span>
              )}

              {colorMode === 'source' && (
                <div className="flex flex-wrap items-center gap-3">
                  {(Object.entries(SOURCE_COLORS) as Array<[WordCloudTerm['dominantSource'], string]>).map(
                    ([label, hex]) => (
                      <span key={label} className="inline-flex items-center gap-1">
                        <span
                          className="w-2 h-2 rounded-xs inline-block"
                          style={{ backgroundColor: hex }}
                        />
                        <span>{label}</span>
                      </span>
                    )
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Selected Term Patent Matches OR Top Ranked Terms */}
          <div className="lg:col-span-4 border border-slate-200 rounded-md bg-white p-3.5 space-y-3">
            {activeTermObj ? (
              <>
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                  <div>
                    <div className="text-[11px] font-medium text-blue-700">Selected Term Matches</div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">
                      &ldquo;{activeTermObj.term}&rdquo;
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      {activeTermObj.count} mentions · {matchingDocs.length} patent
                      {matchingDocs.length === 1 ? '' : 's'} · Avg TRL {activeTermObj.avgTrl}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTerm(null)}
                    aria-label="Clear selected term"
                    className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                  {matchingDocs.map((doc) => {
                    const trl = resolveDocumentTrl(doc);
                    const snippet = extractTermSnippet(activeTermObj.term, doc);
                    return (
                      <div
                        key={doc.id}
                        className="p-2.5 bg-slate-50 border border-slate-200/80 rounded-md space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-blue-700">
                            {doc.canonicalId}
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold tabular-nums"
                            style={{
                              backgroundColor: trl.spec.bgHex,
                              borderColor: trl.spec.borderHex,
                              color: trl.spec.textHex,
                            }}
                          >
                            TRL {trl.level}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-slate-900 line-clamp-1">
                          {doc.title}
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          {renderHighlightedSnippet(snippet, activeTermObj.term)}
                        </p>
                        <button
                          type="button"
                          onClick={() => onSelectDocument(doc.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Open in Reader</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="pb-2 border-b border-slate-100">
                  <div className="text-xs font-semibold text-slate-900">Top Weighted Terms</div>
                  <div className="text-[11px] text-slate-500">
                    Click any term to view matching patent snippets
                  </div>
                </div>
                <div className="space-y-2">
                  {topTenTerms.map((item) => {
                    const pct = Math.max(10, Math.round((item.count / maxTermCount) * 100));
                    return (
                      <button
                        key={item.term}
                        type="button"
                        onClick={() => setSelectedTerm(item.term)}
                        className="w-full text-left group cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="font-medium text-slate-800 group-hover:text-blue-700 truncate">
                            {item.term}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                            {item.count}× · {item.docCount} doc{item.docCount === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: getTermColor(item, colorMode),
                            }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
