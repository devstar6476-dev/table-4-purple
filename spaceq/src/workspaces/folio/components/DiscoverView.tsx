import React, { useState } from 'react';
import { Bookmark, BookmarkCheck, Check, ExternalLink, Loader2, Plus } from 'lucide-react';
import { fetchPatentFromGoogle, getPatentImageProxyUrl } from '../services/api';
import type { SearchResultPayload } from '../types';

interface DiscoverViewProps {
  searchResults: SearchResultPayload | null;
  isSearching: boolean;
  existingIds: Set<string>;
  onImportDocument: (
    item: SearchResultPayload['patents'][number] | SearchResultPayload['journals'][number]
  ) => Promise<void>;
  savedLibraryIds?: Set<string>;
  onSaveToLibrary?: (
    item: SearchResultPayload['patents'][number] | SearchResultPayload['journals'][number]
  ) => Promise<void>;
}

export function DiscoverView({
  searchResults,
  isSearching,
  existingIds,
  onImportDocument,
  savedLibraryIds,
  onSaveToLibrary,
}: DiscoverViewProps) {
  const [directUrl, setDirectUrl] = useState('');
  const [isFetchingDirect, setIsFetchingDirect] = useState(false);
  const [directError, setDirectError] = useState<string | null>(null);
  const [importingId, setImportingId] = useState<string | null>(null);

  const handleDirectFetch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directUrl.trim()) return;
    setIsFetchingDirect(true);
    setDirectError(null);
    try {
      const res = await fetchPatentFromGoogle(directUrl.trim());
      await onImportDocument(res.patent);
      setDirectUrl('');
    } catch (err) {
      setDirectError(
        err instanceof Error ? err.message : 'Could not retrieve patent from patents.google.com.'
      );
    } finally {
      setIsFetchingDirect(false);
    }
  };

  const handleImport = async (
    item: SearchResultPayload['patents'][number] | SearchResultPayload['journals'][number]
  ) => {
    setImportingId(item.canonicalId);
    try {
      await onImportDocument(item);
    } finally {
      setImportingId(null);
    }
  };

  const renderCard = (
    item: SearchResultPayload['patents'][number] | SearchResultPayload['journals'][number]
  ) => {
    const alreadyAdded = existingIds.has(item.canonicalId.toUpperCase());
    const isBusy = importingId === item.canonicalId;

    return (
      <div
        key={`${item.sourceType}-${item.canonicalId}`}
        className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3"
      >
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
              <span
                className={
                  item.sourceType === 'patent'
                    ? 'text-blue-700 font-semibold'
                    : 'text-emerald-700 font-semibold'
                }
              >
                {item.sourceType === 'patent' ? 'GOOGLE PATENTS' : 'ACADEMIC JOURNAL'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{item.canonicalId}</span>
              {item.publicationDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.publicationDate}</span>
                </>
              )}
            </div>

            {item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) && (
              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-blue-700 hover:underline text-xs"
              >
                <span>Open</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          <h4 className="text-sm font-semibold text-slate-900 leading-snug">{item.title}</h4>

          <p className="text-xs text-slate-600 line-clamp-3 leading-relaxed">
            {item.abstract || 'No abstract excerpt available.'}
          </p>

          {(item.organizations.length > 0 || item.creators.length > 0) && (
            <p className="text-[11px] text-slate-500">
              {[...item.organizations.slice(0, 2), ...item.creators.slice(0, 3)].join(' · ')}
            </p>
          )}

          {item.figureUrls.length > 0 && (
            <div className="flex items-center gap-2 pt-1">
              {item.figureUrls.slice(0, 3).map((url, idx) => (
                <img
                  key={idx}
                  src={getPatentImageProxyUrl(url)}
                  alt={`${item.canonicalId} diagram ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 object-contain border border-slate-200 rounded bg-white p-0.5"
                />
              ))}
              <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                {item.figureUrls.length} attached {item.figureUrls.length === 1 ? 'figure' : 'figures'}
              </span>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 truncate">{item.status}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            {onSaveToLibrary && (() => {
              const isSavedLib = savedLibraryIds?.has(item.canonicalId.trim().toUpperCase()) ?? false;
              return (
                <button
                  type="button"
                  onClick={() => void onSaveToLibrary(item)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSavedLib
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {isSavedLib ? (
                    <BookmarkCheck className="w-3.5 h-3.5" />
                  ) : (
                    <Bookmark className="w-3.5 h-3.5" />
                  )}
                  <span>{isSavedLib ? 'In Library' : 'Library'}</span>
                </button>
              );
            })()}
            <button
              type="button"
              disabled={alreadyAdded || isBusy}
              onClick={() => handleImport(item)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                alreadyAdded
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50'
              }`}
            >
              {alreadyAdded ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>In Portfolio</span>
                </>
              ) : isBusy ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Importing…</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add to Portfolio</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Direct patents.google.com URL / Publication Number Importer */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h3 className="text-sm font-semibold text-slate-900">
          Direct Import from patents.google.com
        </h3>
          <p className="text-xs text-slate-500 mt-0.5">
          Paste any patents.google.com link or agricultural equipment publication number (for example US10617056B2, US10806081B2, or US11116136B2) to pull full claims, assignees, and attached diagrams.
        </p>

        <form onSubmit={handleDirectFetch} className="mt-3 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={directUrl}
            onChange={(e) => setDirectUrl(e.target.value)}
            placeholder="https://patents.google.com/patent/US10617056B2/en or US10617056B2"
            className="flex-1 px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={isFetchingDirect || !directUrl.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            {isFetchingDirect ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Fetching Patent…</span>
              </>
            ) : (
              <span>Import Patent</span>
            )}
          </button>
        </form>

        {directError && (
          <p className="mt-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
            {directError}
          </p>
        )}
      </div>

      {/* Live Search Results */}
      {isSearching ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3 animate-pulse">
              <div className="h-3 w-40 bg-slate-200 rounded" />
              <div className="h-4 w-full bg-slate-200 rounded" />
              <div className="h-12 w-full bg-slate-100 rounded" />
            </div>
          ))}
        </div>
      ) : !searchResults ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-lg p-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            Run a natural-language search above to discover patents on patents.google.com and peer-reviewed papers
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Search queries automatically parse technology keywords, assignees, and year bounds across Google Patents, OpenAlex, and arXiv.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="text-xs text-slate-600 bg-white border border-slate-200 rounded-md px-4 py-2.5">
            <span className="font-medium text-slate-900">Parsed Query: </span>
            {searchResults.interpreted.interpretedSummary}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  patents.google.com — Patent Results
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {searchResults.patents.length} found
                </span>
              </div>
              {searchResults.patents.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-500">
                  No direct patents matched this query. Try broadening keywords or pasting a publication number directly above.
                </div>
              ) : (
                <div className="space-y-3">{searchResults.patents.map(renderCard)}</div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Academic Journal &amp; Preprint Results
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {searchResults.journals.length} found
                </span>
              </div>
              {searchResults.journals.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-500">
                  No academic papers matched this query.
                </div>
              ) : (
                <div className="space-y-3">{searchResults.journals.map(renderCard)}</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
