import { useRef, useState } from 'react';
import { GitBranch, Layers, Users } from 'lucide-react';
import type { NetworkIntelligence, ResearchDocument, SearchResultPayload } from '../types';
import { CitationGraphWidget } from './CitationGraphWidget';
import { LinkAnalysisWidget } from './LinkAnalysisWidget';

type DiscoveredRecord =
  | SearchResultPayload['patents'][number]
  | SearchResultPayload['journals'][number];

type LinkAnalysisSubView = 'combined' | 'entities' | 'citations';

interface LinkAnalysisHubViewProps {
  documents: ResearchDocument[];
  intelligence: NetworkIntelligence | null;
  isAnalyzing: boolean;
  onRunIntelligence: () => void;
  onSelectDocument: (docId: string) => void;
  onImportPatent: (patent: DiscoveredRecord) => Promise<void>;
  onImportPatentById: (canonicalId: string) => Promise<void>;
  savedLibraryIds?: Set<string>;
  onSaveCitationNodeToLibrary?: (node: {
    canonicalId: string;
    title: string;
    assignee: string;
    date: string;
    sourceUrl: string;
    portfolioDocId?: string;
  }) => Promise<void>;
}

export function LinkAnalysisHubView({
  documents,
  intelligence,
  isAnalyzing,
  onRunIntelligence,
  onSelectDocument,
  onImportPatent,
  onImportPatentById,
  savedLibraryIds,
  onSaveCitationNodeToLibrary,
}: LinkAnalysisHubViewProps) {
  const [subView, setSubView] = useState<LinkAnalysisSubView>('combined');
  const [focusedCitationPatentId, setFocusedCitationPatentId] = useState<string | null>(null);
  const citationSectionRef = useRef<HTMLDivElement | null>(null);

  const patentCount = documents.filter(
    (d) => d.sourceType === 'patent' || /^[A-Z]{2}\d{4,}/i.test(d.canonicalId)
  ).length;
  const orgCount = new Set(documents.flatMap((d) => d.organizations)).size;
  const inventorCount = new Set(documents.flatMap((d) => d.creators)).size;

  const handleInspectPatentCitations = (canonicalId: string) => {
    setFocusedCitationPatentId(canonicalId);
    if (subView === 'entities') {
      setSubView('citations');
    } else {
      requestAnimationFrame(() => {
        citationSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Unified Link Analysis Sub-Navigation Strip */}
      <div className="bg-white border border-slate-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">
            Link &amp; Citation Network Workspace
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {orgCount} organizations · {inventorCount} individuals · {patentCount} portfolio patents with live backward &amp; forward citation mapping
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Link Analysis Views"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-md shrink-0"
        >
          {(
            [
              { id: 'combined', label: 'Combined Networks', Icon: Layers },
              { id: 'entities', label: 'Individuals & Organizations', Icon: Users },
              { id: 'citations', label: 'Patent Citation Network', Icon: GitBranch },
            ] as const
          ).map(({ id, label, Icon }) => {
            const isActive = subView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSubView(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Individual & Organization Link Analysis */}
      {(subView === 'combined' || subView === 'entities') && (
        <LinkAnalysisWidget
          documents={documents}
          intelligence={intelligence}
          isAnalyzing={isAnalyzing}
          onRunIntelligence={onRunIntelligence}
          onSelectDocument={onSelectDocument}
          onImportPatent={onImportPatent}
          onInspectPatentCitations={handleInspectPatentCitations}
        />
      )}

      {/* Patent Citation Network Graph */}
      {(subView === 'combined' || subView === 'citations') && (
        <div ref={citationSectionRef}>
          <CitationGraphWidget
            documents={documents}
            onSelectDocument={onSelectDocument}
            onImportPatentById={onImportPatentById}
            externalFocusPatentId={focusedCitationPatentId}
            savedLibraryIds={savedLibraryIds}
            onSaveNodeToLibrary={onSaveCitationNodeToLibrary}
          />
        </div>
      )}
    </div>
  );
}
