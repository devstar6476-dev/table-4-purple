import { useMemo, useState } from 'react';
import { Bookmark, BookmarkCheck, Loader2, Plus, Sparkles, Tag, Trash2, X } from 'lucide-react';
import type { ResearchDocument } from '../types';
import {
  deriveAutomatedMetadataLabels,
  summarizeMetadataFacets,
} from '../utils/patentMetadata';
import {
  getConfidenceBand,
  NASA_TRL_LEVELS,
  resolveDocumentTrl,
} from '../utils/trlGrading';

interface AutoLabelTableWidgetProps {
  documents: ResearchDocument[];
  analyzingDocId: string | null;
  isBatchLabelling: boolean;
  onAutoLabelOne: (doc: ResearchDocument) => void;
  onAutoLabelAll: () => void;
  onUpdateLabels: (docId: string, nextLabels: string[]) => void;
  onSelectDocument: (docId: string) => void;
  onDeleteDocument: (docId: string) => void;
  savedLibraryIds?: Set<string>;
  onSaveToLibrary?: (doc: ResearchDocument) => void;
}

export function AutoLabelTableWidget({
  documents,
  analyzingDocId,
  isBatchLabelling,
  onAutoLabelOne,
  onAutoLabelAll,
  onUpdateLabels,
  onSelectDocument,
  onDeleteDocument,
  savedLibraryIds,
  onSaveToLibrary,
}: AutoLabelTableWidgetProps) {
  const [filterText, setFilterText] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'patent' | 'journal'>('all');
  const [trlBandFilter, setTrlBandFilter] = useState<'all' | '1-3' | '4-6' | '7-9'>('all');
  const [activeFacetId, setActiveFacetId] = useState<string | null>(null);
  const [addingForId, setAddingForId] = useState<string | null>(null);
  const [newLabelValue, setNewLabelValue] = useState('');

  const trlCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const doc of documents) {
      const { level } = resolveDocumentTrl(doc);
      counts.set(level, (counts.get(level) || 0) + 1);
    }
    return counts;
  }, [documents]);

  const docMetadataMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof deriveAutomatedMetadataLabels>>();
    for (const doc of documents) {
      map.set(doc.id, deriveAutomatedMetadataLabels(doc));
    }
    return map;
  }, [documents]);

  const topMetadataFacets = useMemo(
    () => summarizeMetadataFacets(documents).slice(0, 12),
    [documents]
  );

  const filteredDocs = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return documents.filter((doc) => {
      if (sourceFilter === 'patent' && doc.sourceType !== 'patent') return false;
      if (sourceFilter === 'journal' && doc.sourceType === 'patent') return false;

      const { level, label } = resolveDocumentTrl(doc);
      if (trlBandFilter === '1-3' && level > 3) return false;
      if (trlBandFilter === '4-6' && (level < 4 || level > 6)) return false;
      if (trlBandFilter === '7-9' && level < 7) return false;

      const metaLabels = docMetadataMap.get(doc.id) || [];
      if (activeFacetId && !metaLabels.some((m) => m.id === activeFacetId)) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        doc.canonicalId,
        doc.title,
        doc.domainCategory,
        doc.maturityStage,
        `trl ${level}`,
        label,
        ...doc.labels,
        ...metaLabels.map((m) => m.display),
        ...doc.organizations,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [documents, filterText, sourceFilter, trlBandFilter, activeFacetId, docMetadataMap]);

  const handleAddLabel = (doc: ResearchDocument) => {
    const clean = newLabelValue.trim();
    if (!clean) return;
    if (!doc.labels.includes(clean)) {
      onUpdateLabels(doc.id, [...doc.labels, clean].slice(0, 12));
    }
    setNewLabelValue('');
    setAddingForId(null);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Automated Patent Metadata Labels, NASA TRL &amp; Taxonomy Matrix
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically derived patent metadata labels (jurisdiction, CPC class, claim architecture, origin, AI subsystem facets) paired with NASA TRL 1–9 grading
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter by metadata, CPC, TRL, ID…"
            className="px-3 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
          />

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'All TRL' },
                { id: '1-3', label: 'TRL 1–3' },
                { id: '4-6', label: 'TRL 4–6' },
                { id: '7-9', label: 'TRL 7–9' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTrlBandFilter(opt.id)}
                className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  trlBandFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'patent', label: 'Patents' },
                { id: 'journal', label: 'Journals' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSourceFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sourceFilter === opt.id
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
            onClick={onAutoLabelAll}
            disabled={isBatchLabelling || documents.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isBatchLabelling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{isBatchLabelling ? 'Labelling Portfolio…' : 'Auto-Label & Grade All'}</span>
          </button>
        </div>
      </div>

      {/* Automated Metadata Facet Filter Strip */}
      {topMetadataFacets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 p-2.5 bg-slate-50 border border-slate-200/80 rounded-md">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 mr-1">
            <Tag className="w-3 h-3 text-slate-400" />
            <span>Auto Metadata Facets:</span>
          </span>
          {topMetadataFacets.map((facet) => {
            const isActive = activeFacetId === facet.id;
            return (
              <button
                key={facet.id}
                type="button"
                onClick={() => setActiveFacetId((cur) => (cur === facet.id ? null : facet.id))}
                style={
                  isActive
                    ? { backgroundColor: '#1D4ED8', borderColor: '#1D4ED8', color: '#FFFFFF' }
                    : {
                        backgroundColor: facet.bgHex,
                        borderColor: facet.borderHex,
                        color: facet.textHex,
                      }
                }
                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium border rounded transition-colors cursor-pointer"
              >
                <span>{facet.display}</span>
                <span className="font-mono tabular-nums opacity-80">({facet.count})</span>
              </button>
            );
          })}
          {activeFacetId && (
            <button
              type="button"
              onClick={() => setActiveFacetId(null)}
              className="inline-flex items-center gap-0.5 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
            >
              Clear facet
            </button>
          )}
        </div>
      )}

      {/* NASA TRL 1-9 Color Legend */}
      <div className="grid grid-cols-3 sm:grid-cols-9 gap-1.5">
        {NASA_TRL_LEVELS.map((spec) => {
          const count = trlCounts.get(spec.level) || 0;
          return (
            <div
              key={spec.level}
              title={spec.title}
              className="px-2 py-1.5 rounded border text-[11px] flex flex-col justify-between"
              style={{
                backgroundColor: count > 0 ? spec.bgHex : '#F8FAFC',
                borderColor: count > 0 ? spec.borderHex : '#E2E8F0',
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums" style={{ color: spec.textHex }}>
                  <span
                    className="w-2 h-2 rounded-xs inline-block shrink-0"
                    style={{ backgroundColor: spec.hex }}
                  />
                  TRL {spec.level}
                </span>
                {count > 0 && (
                  <span className="font-mono text-[10px] font-semibold tabular-nums text-slate-700">
                    {count}
                  </span>
                )}
              </div>
              <span className="text-[10px] text-slate-600 truncate mt-0.5">{spec.shortLabel}</span>
            </div>
          );
        })}
      </div>

      {filteredDocs.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md">
          No documents match the current metadata facet, TRL, or keyword filter.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600">
                <th className="py-2.5 px-3 whitespace-nowrap">Document &amp; ID</th>
                <th className="py-2.5 px-3 whitespace-nowrap">NASA TRL &amp; Confidence</th>
                <th className="py-2.5 px-3">Automated Metadata Labels</th>
                <th className="py-2.5 px-3">Taxonomy Tags</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredDocs.map((doc) => {
                const isRowBusy = analyzingDocId === doc.id;
                const trl = resolveDocumentTrl(doc);
                const conf = getConfidenceBand(trl.confidence);
                const autoMeta = docMetadataMap.get(doc.id) || [];

                return (
                  <tr key={doc.id} className="hover:bg-slate-50/80 transition-colors align-top">
                    <td className="py-2.5 px-3 min-w-[200px] max-w-[250px]">
                      <div className="flex items-center gap-2 font-mono tabular-nums text-[11px] text-slate-500">
                        <span
                          className={
                            doc.sourceType === 'patent'
                              ? 'text-blue-700 font-semibold'
                              : 'text-emerald-700 font-semibold'
                          }
                        >
                          {doc.canonicalId}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{doc.publicationDate || 'Undated'}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectDocument(doc.id)}
                        className="text-left font-medium text-slate-900 hover:text-blue-700 mt-0.5 line-clamp-2 cursor-pointer"
                      >
                        {doc.title}
                      </button>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        {doc.domainCategory || 'Unclassified'}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 min-w-[205px] max-w-[240px]">
                      <div
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap"
                        style={{
                          backgroundColor: trl.spec.bgHex,
                          borderColor: trl.spec.borderHex,
                          color: trl.spec.textHex,
                        }}
                      >
                        <span
                          className="w-2 h-2 rounded-xs inline-block shrink-0"
                          style={{ backgroundColor: trl.spec.hex }}
                        />
                        <span className="font-mono font-semibold tabular-nums">TRL {trl.level}</span>
                        <span aria-hidden="true">·</span>
                        <span>{trl.label}</span>
                      </div>

                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden shrink-0">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${conf.percent}%`,
                              backgroundColor: conf.barColor,
                            }}
                          />
                        </div>
                        <span
                          className="text-[11px] font-mono tabular-nums font-medium whitespace-nowrap"
                          style={{ color: conf.textColor }}
                        >
                          {conf.percent}% · {conf.label.replace(' Confidence', '')}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-snug">
                        {trl.rationale}
                      </p>
                    </td>

                    <td className="py-2.5 px-3 min-w-[240px] max-w-[320px]">
                      <div className="flex flex-wrap gap-1">
                        {autoMeta.map((meta) => (
                          <button
                            key={meta.id}
                            type="button"
                            onClick={() =>
                              setActiveFacetId((cur) => (cur === meta.id ? null : meta.id))
                            }
                            style={{
                              backgroundColor: meta.bgHex,
                              borderColor: meta.borderHex,
                              color: meta.textHex,
                            }}
                            title={`Filter by ${meta.display} (${meta.source === 'ai' ? 'AI metadata' : 'Bibliographic metadata'})`}
                            className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium border rounded hover:opacity-85 transition-opacity cursor-pointer"
                          >
                            {meta.display}
                          </button>
                        ))}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 min-w-[190px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {doc.labels.map((label) => (
                          <span
                            key={label}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-slate-700 bg-slate-100 border border-slate-200 rounded"
                          >
                            <span>{label}</span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateLabels(
                                  doc.id,
                                  doc.labels.filter((l) => l !== label)
                                )
                              }
                              aria-label={`Remove ${label}`}
                              className="text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}

                        {addingForId === doc.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleAddLabel(doc);
                            }}
                            className="inline-flex items-center gap-1"
                          >
                            <input
                              type="text"
                              autoFocus
                              value={newLabelValue}
                              onChange={(e) => setNewLabelValue(e.target.value)}
                              placeholder="New label"
                              className="w-28 px-2 py-0.5 text-[11px] border border-blue-400 rounded focus:outline-none"
                            />
                            <button
                              type="submit"
                              className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setAddingForId(null)}
                              className="text-[11px] text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setAddingForId(doc.id);
                              setNewLabelValue('');
                            }}
                            className="inline-flex items-center gap-0.5 text-[11px] text-slate-500 hover:text-blue-700 px-1.5 py-0.5 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Tag</span>
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {onSaveToLibrary && (() => {
                          const isSaved = savedLibraryIds?.has(doc.canonicalId.trim().toUpperCase()) ?? false;
                          return (
                            <button
                              type="button"
                              onClick={() => onSaveToLibrary(doc)}
                              title={isSaved ? 'Saved in Patent Library' : 'Save to Patent Library'}
                              aria-label={isSaved ? `${doc.canonicalId} saved in Patent Library` : `Save ${doc.canonicalId} to Patent Library`}
                              className={`p-1 rounded transition-colors cursor-pointer ${
                                isSaved
                                  ? 'text-blue-700 bg-blue-50'
                                  : 'text-slate-400 hover:text-blue-700 hover:bg-blue-50'
                              }`}
                            >
                              {isSaved ? (
                                <BookmarkCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Bookmark className="w-3.5 h-3.5" />
                              )}
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => onAutoLabelOne(doc)}
                          disabled={isRowBusy}
                          className="px-2.5 py-1 text-[11px] font-medium text-blue-700 hover:bg-blue-50 border border-slate-200 rounded transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          {isRowBusy ? 'Labelling…' : 'Auto-Label'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDocument(doc.id)}
                          aria-label={`Remove ${doc.canonicalId}`}
                          className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

