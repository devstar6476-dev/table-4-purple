import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, ExternalLink, Loader2, Save, Sparkles } from 'lucide-react';
import type { ResearchDocument } from '../types';
import { deriveAutomatedMetadataLabels } from '../utils/patentMetadata';
import {
  getConfidenceBand,
  NASA_TRL_LEVELS,
  resolveDocumentTrl,
} from '../utils/trlGrading';

interface DocumentSummaryWidgetProps {
  documents: ResearchDocument[];
  selectedDoc: ResearchDocument | null;
  onSelectDocId: (id: string) => void;
  analyzingDocId: string | null;
  onAnalyzeDocument: (doc: ResearchDocument) => void;
  onSaveNotes: (docId: string, notes: string) => void;
  savedLibraryIds?: Set<string>;
  onSaveToLibrary?: (doc: ResearchDocument) => void;
}

export function DocumentSummaryWidget({
  documents,
  selectedDoc,
  onSelectDocId,
  analyzingDocId,
  onAnalyzeDocument,
  onSaveNotes,
  savedLibraryIds,
  onSaveToLibrary,
}: DocumentSummaryWidgetProps) {
  const [notesDraft, setNotesDraft] = useState(selectedDoc?.notes || '');
  const [notesSavedToast, setNotesSavedToast] = useState(false);

  useEffect(() => {
    setNotesDraft(selectedDoc?.notes || '');
  }, [selectedDoc?.id, selectedDoc?.notes]);

  const handleSaveNotes = () => {
    if (!selectedDoc) return;
    onSaveNotes(selectedDoc.id, notesDraft);
    setNotesSavedToast(true);
    setTimeout(() => setNotesSavedToast(false), 1800);
  };

  const trl = selectedDoc ? resolveDocumentTrl(selectedDoc) : null;
  const conf = trl ? getConfidenceBand(trl.confidence) : null;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Document Summaries &amp; NASA TRL Assessment
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Four-part technical synthesis, NASA Technology Readiness Level grade with confidence rating, and claims
          </p>
        </div>

        <div className="flex items-center gap-2">
          {documents.length > 0 && (
            <select
              value={selectedDoc?.id || ''}
              onChange={(e) => onSelectDocId(e.target.value)}
              className="max-w-[220px] px-2.5 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
            >
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.canonicalId} — {doc.title.slice(0, 42)}
                </option>
              ))}
            </select>
          )}

          {selectedDoc && onSaveToLibrary && (() => {
            const isSaved = savedLibraryIds?.has(selectedDoc.canonicalId.trim().toUpperCase()) ?? false;
            return (
              <button
                type="button"
                onClick={() => onSaveToLibrary(selectedDoc)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isSaved
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {isSaved ? (
                  <BookmarkCheck className="w-3.5 h-3.5" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" />
                )}
                <span>{isSaved ? 'In Library' : 'Save to Library'}</span>
              </button>
            );
          })()}

          {selectedDoc && (
            <button
              type="button"
              onClick={() => onAnalyzeDocument(selectedDoc)}
              disabled={analyzingDocId === selectedDoc.id}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {analyzingDocId === selectedDoc.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{analyzingDocId === selectedDoc.id ? 'Grading TRL…' : 'Grade TRL & Summarize'}</span>
            </button>
          )}
        </div>
      </div>

      {!selectedDoc ? (
        <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-md">
          Select or import a document to view its structured summary, NASA TRL grade, and claims.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono tabular-nums font-semibold text-blue-700">
                {selectedDoc.canonicalId}
              </span>
              <span aria-hidden="true">·</span>
              <span>{selectedDoc.status}</span>
              {selectedDoc.publicationDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{selectedDoc.publicationDate}</span>
                </>
              )}
              {selectedDoc.sourceUrl && /^https?:\/\//i.test(selectedDoc.sourceUrl) && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={selectedDoc.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                  >
                    <span>Source</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </>
              )}
            </div>
            <h4 className="text-sm font-semibold text-slate-900 mt-1 leading-snug">
              {selectedDoc.title}
            </h4>
            <p className="text-xs text-slate-500 mt-1">
              {[...selectedDoc.organizations, ...selectedDoc.creators.slice(0, 3)].join(' · ')}
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2.5">
              {deriveAutomatedMetadataLabels(selectedDoc).map((meta) => (
                <span
                  key={meta.id}
                  style={{
                    backgroundColor: meta.bgHex,
                    borderColor: meta.borderHex,
                    color: meta.textHex,
                  }}
                  className="inline-flex items-center px-2 py-0.5 text-[10px] font-medium border rounded"
                >
                  {meta.display}
                </span>
              ))}
            </div>
          </div>

          {/* NASA TRL 1-9 Scale Meter & Confidence Readout */}
          {trl && conf && (
            <div className="p-3.5 rounded-md border border-slate-200 bg-slate-50/70 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border text-xs font-semibold"
                    style={{
                      backgroundColor: trl.spec.bgHex,
                      borderColor: trl.spec.borderHex,
                      color: trl.spec.textHex,
                    }}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-xs inline-block"
                      style={{ backgroundColor: trl.spec.hex }}
                    />
                    <span className="font-mono tabular-nums">TRL {trl.level}</span>
                    <span aria-hidden="true">·</span>
                    <span>{trl.label}</span>
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {trl.isAiGraded ? 'AI Specification Grade' : 'Baseline Estimate'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div className="w-24 h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${conf.percent}%`, backgroundColor: conf.barColor }}
                    />
                  </div>
                  <span
                    className="text-xs font-mono tabular-nums font-semibold"
                    style={{ color: conf.textColor }}
                  >
                    {conf.percent}% Confidence
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-9 gap-1">
                {NASA_TRL_LEVELS.map((step) => {
                  const isActive = step.level === trl.level;
                  const isReached = step.level <= trl.level;
                  return (
                    <div
                      key={step.level}
                      title={step.title}
                      className="h-5 rounded-xs flex items-center justify-center font-mono text-[10px] font-semibold tabular-nums border transition-colors"
                      style={{
                        backgroundColor: isActive
                          ? step.hex
                          : isReached
                            ? step.bgHex
                            : '#FFFFFF',
                        borderColor: isActive || isReached ? step.hex : '#CBD5E1',
                        color: isActive ? '#FFFFFF' : isReached ? step.textHex : '#94A3B8',
                      }}
                    >
                      {step.level}
                    </div>
                  );
                })}
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">{trl.rationale}</p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <div className="font-semibold text-slate-800 mb-1">Technical Problem</div>
              <p className="text-slate-600 leading-relaxed">
                {selectedDoc.summaryProblem || 'Click Grade TRL & Summarize to generate the problem statement.'}
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-800 mb-1">Core Mechanism</div>
              <p className="text-slate-600 leading-relaxed">
                {selectedDoc.summaryMechanism || 'Click Grade TRL & Summarize to extract the core technical mechanism.'}
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-800 mb-1">
                {selectedDoc.sourceType === 'patent' ? 'Claim Scope' : 'Methodology & Findings'}
              </div>
              <p className="text-slate-600 leading-relaxed">
                {selectedDoc.summaryClaims || 'Click Grade TRL & Summarize to inspect claim scope or experimental results.'}
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-800 mb-1">Limitations &amp; Boundaries</div>
              <p className="text-slate-600 leading-relaxed">
                {selectedDoc.summaryLimitations || 'Click Grade TRL & Summarize to identify scope limitations.'}
              </p>
            </div>
          </div>

          {selectedDoc.claims.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-xs font-semibold text-slate-800 mb-2">
                Parsed Claims ({selectedDoc.claims.length})
              </div>
              <div className="space-y-2 max-h-[180px] overflow-y-auto pr-1">
                {selectedDoc.claims.slice(0, 8).map((claim, idx) => (
                  <p key={idx} className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-2.5 rounded border border-slate-200/80">
                    {claim}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="doc-notes-input" className="text-xs font-semibold text-slate-800">
                Researcher Notes
              </label>
              <button
                type="button"
                onClick={handleSaveNotes}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                <Save className="w-3 h-3" />
                <span>{notesSavedToast ? 'Saved' : 'Save Notes'}</span>
              </button>
            </div>
            <textarea
              id="doc-notes-input"
              rows={2}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="Record validity observations, examiner notes, or experimental deltas…"
              className="w-full px-3 py-2 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-600"
            />
          </div>
        </div>
      )}
    </div>
  );
}
