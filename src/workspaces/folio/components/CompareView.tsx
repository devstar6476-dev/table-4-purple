import { useEffect, useState } from 'react';
import { Download, Loader2, Sparkles } from 'lucide-react';
import { compareDocuments } from '../services/api';
import type { ComparisonMatrix, ComparisonRow, ResearchDocument } from '../types';

interface CompareViewProps {
  documents: ResearchDocument[];
  savedComparisons: ComparisonMatrix[];
  onSaveComparison: (input: {
    title: string;
    targetDocId: string;
    referenceDocIds: string[];
    synthesis: string;
    rows: ComparisonRow[];
  }) => Promise<void>;
}

export function CompareView({
  documents,
  savedComparisons,
  onSaveComparison,
}: CompareViewProps) {
  const [targetId, setTargetId] = useState(documents[0]?.id || '');
  const [referenceIds, setReferenceIds] = useState<string[]>(
    documents.slice(1, 3).map((d) => d.id)
  );
  const [activeMatrix, setActiveMatrix] = useState<{
    title: string;
    synthesis: string;
    rows: ComparisonRow[];
  } | null>(savedComparisons[0] || null);
  const [isComparing, setIsComparing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const validIds = new Set(documents.map((d) => d.id));
    if (!validIds.has(targetId)) {
      setTargetId(documents[0]?.id || '');
    }
    setReferenceIds((prev) => {
      const filtered = prev.filter((id) => validIds.has(id) && id !== targetId);
      if (filtered.length > 0) return filtered;
      return documents.slice(1, 3).map((d) => d.id);
    });
  }, [documents, targetId]);

  const toggleReference = (id: string) => {
    setReferenceIds((prev) =>
      prev.includes(id)
        ? prev.filter((item) => item !== id)
        : prev.length < 5
          ? [...prev, id]
          : prev
    );
  };

  const handleRunCompare = async () => {
    const targetDoc = documents.find((d) => d.id === targetId);
    const refDocs = documents.filter((d) => referenceIds.includes(d.id) && d.id !== targetId);
    if (!targetDoc || refDocs.length === 0) {
      setErrorMsg('Select one target patent/paper and at least one distinct reference document.');
      return;
    }

    setIsComparing(true);
    setErrorMsg(null);
    try {
      const res = await compareDocuments(targetDoc, refDocs);
      const title = `${targetDoc.canonicalId} vs. ${refDocs.map((r) => r.canonicalId).join(', ')}`;
      setActiveMatrix({
        title,
        synthesis: res.comparison.synthesis,
        rows: res.comparison.rows,
      });
      await onSaveComparison({
        title,
        targetDocId: targetDoc.id,
        referenceDocIds: refDocs.map((r) => r.id),
        synthesis: res.comparison.synthesis,
        rows: res.comparison.rows,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Comparison analysis failed.');
    } finally {
      setIsComparing(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!activeMatrix) return;
    const lines = [
      `# ${activeMatrix.title}`,
      '',
      `## Synthesis`,
      activeMatrix.synthesis,
      '',
      `## Claim Element Matrix`,
      '| Claim Element | Overlap | Reference | Evidence | Technical Delta |',
      '| --- | --- | --- | --- | --- |',
      ...activeMatrix.rows.map(
        (r) =>
          `| ${r.claimElement.replace(/\|/g, '/')} | ${r.overlapLevel} | ${r.matchedReferenceId} | ${r.evidence.replace(/\|/g, '/')} | ${r.delta.replace(/\|/g, '/')} |`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'prior-art-comparison.md';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Prior-Art &amp; Academic Literature Comparison Matrix
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Map target patent claim elements against prior patents and peer-reviewed papers
            </p>
          </div>

          <div className="flex items-center gap-2">
            {activeMatrix && (
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Markdown</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRunCompare}
              disabled={isComparing || documents.length < 2}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
            >
              {isComparing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{isComparing ? 'Comparing Claims…' : 'Run Comparison'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-2">
            <label htmlFor="target-doc-select" className="text-xs font-semibold text-slate-800 block">
              Target Patent / Document
            </label>
            <select
              id="target-doc-select"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="w-full px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-blue-600"
            >
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.canonicalId} — {d.title}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-8 space-y-2">
            <div className="text-xs font-semibold text-slate-800">
              Reference Prior Art (select 1–5 documents)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[150px] overflow-y-auto pr-1">
              {documents
                .filter((d) => d.id !== targetId)
                .map((doc) => {
                  const checked = referenceIds.includes(doc.id);
                  return (
                    <label
                      key={doc.id}
                      className={`flex items-start gap-2 p-2 rounded border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-blue-600 bg-blue-50/40 text-slate-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleReference(doc.id)}
                        className="mt-0.5"
                      />
                      <div className="min-w-0">
                        <div className="font-mono tabular-nums text-[11px] text-blue-700">
                          {doc.canonicalId}
                        </div>
                        <div className="line-clamp-1">{doc.title}</div>
                      </div>
                    </label>
                  );
                })}
            </div>
          </div>
        </div>

        {errorMsg && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {errorMsg}
          </p>
        )}
      </div>

      {activeMatrix && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">{activeMatrix.title}</h4>
            <p className="text-xs text-slate-600 leading-relaxed mt-1">{activeMatrix.synthesis}</p>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600">
                  <th className="py-2.5 px-3">Claim Element</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Overlap Assessment</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Matched Ref</th>
                  <th className="py-2.5 px-3">Reference Evidence</th>
                  <th className="py-2.5 px-3">Technical Delta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 align-top">
                {activeMatrix.rows.map((row, idx) => {
                  const tone = row.overlapLevel.toLowerCase().includes('strong')
                    ? 'text-red-700 bg-red-50 border-red-200'
                    : row.overlapLevel.toLowerCase().includes('partial')
                      ? 'text-amber-800 bg-amber-50 border-amber-200'
                      : 'text-emerald-700 bg-emerald-50 border-emerald-200';
                  return (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-medium text-slate-900 min-w-[200px]">
                        {row.claimElement}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 text-[11px] font-medium border rounded ${tone}`}>
                          {row.overlapLevel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-blue-700 whitespace-nowrap">
                        {row.matchedReferenceId}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 min-w-[220px]">{row.evidence}</td>
                      <td className="py-2.5 px-3 text-slate-700 min-w-[200px]">{row.delta}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {savedComparisons.length > 1 && (
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-semibold text-slate-800 mb-2">Saved Comparisons</div>
          <div className="flex flex-wrap gap-2">
            {savedComparisons.map((cmp) => (
              <button
                key={cmp.id}
                type="button"
                onClick={() =>
                  setActiveMatrix({
                    title: cmp.title,
                    synthesis: cmp.synthesis,
                    rows: cmp.rows,
                  })
                }
                className="px-3 py-1.5 text-xs bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded text-slate-800 cursor-pointer"
              >
                {cmp.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
