import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
import {
  getDossierDiagramSummary,
  normalizePatentKey,
} from '../services/patentHistoryStore.ts';
import { PatentDossier, SavedPatentEntry } from '../types.ts';

interface SavedRecentViewProps {
  bookmarkedPatents: SavedPatentEntry[];
  recentPatents: SavedPatentEntry[];
  dossiers: PatentDossier[];
  openingEntryKey: string | null;
  onToggleBookmark: (entry: SavedPatentEntry) => void;
  onOpenEntry: (entry: SavedPatentEntry) => Promise<void>;
  onClearRecent: () => void;
}

function formatTimestamp(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderDiagramMarker(
  hasDiagrams?: boolean,
  diagramCount?: number,
  checking?: boolean,
) {
  if (checking) {
    return (
      <span className="inline-flex items-center gap-1 text-slate-500">
        <Loader2 className="h-3 w-3 animate-spin" />
        Checking Diagrams
      </span>
    );
  }
  if ((diagramCount ?? 0) > 0) {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
        <ImageIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="font-mono tabular-nums">{diagramCount}</span>{' '}
        {diagramCount === 1 ? 'Diagram' : 'Diagrams'}
      </span>
    );
  }
  if (hasDiagrams) {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
        <ImageIcon className="h-3.5 w-3.5 shrink-0" />
        Diagrams in PDF
      </span>
    );
  }
  if (hasDiagrams === false) {
    return (
      <span className="inline-flex items-center gap-1 font-medium text-amber-700">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        No Diagrams
      </span>
    );
  }
  return null;
}

export const SavedRecentView: React.FC<SavedRecentViewProps> = ({
  bookmarkedPatents,
  recentPatents,
  dossiers,
  openingEntryKey,
  onToggleBookmark,
  onOpenEntry,
  onClearRecent,
}) => {
  const [filterText, setFilterText] = useState('');

  const bookmarkedKeySet = useMemo(
    () => new Set(bookmarkedPatents.map((item) => item.key)),
    [bookmarkedPatents],
  );

  const dossierByKey = useMemo(() => {
    const map = new Map<string, PatentDossier>();
    for (const dos of dossiers) {
      map.set(normalizePatentKey(dos.patentNumber, dos.id), dos);
    }
    return map;
  }, [dossiers]);

  const query = filterText.trim().toLowerCase();
  const matchesFilter = (item: { patentNumber: string; title: string; baselineEquipment: string }) => {
    if (!query) return true;
    return (
      item.patentNumber.toLowerCase().includes(query) ||
      item.title.toLowerCase().includes(query) ||
      item.baselineEquipment.toLowerCase().includes(query)
    );
  };

  const filteredBookmarks = bookmarkedPatents.filter(matchesFilter);
  const filteredRecents = recentPatents.filter(matchesFilter);

  const enrichEntryFromDossier = (entry: SavedPatentEntry): SavedPatentEntry => {
    const live = entry.dossierId
      ? dossiers.find((d) => d.id === entry.dossierId)
      : dossierByKey.get(entry.key);
    if (!live) return entry;
    const { hasDiagrams, diagramCount } = getDossierDiagramSummary(live);
    return {
      ...entry,
      dossierId: live.id,
      hasDiagrams:
        live.figuresFetchedAttempted || live.renderBlocked ? hasDiagrams : entry.hasDiagrams,
      diagramCount: diagramCount > 0 ? diagramCount : entry.diagramCount,
      trlLevel: live.trlLevel ?? entry.trlLevel,
    };
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8 space-y-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-blue-600">
            05. Saved &amp; Recent Patents
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-slate-900 text-balance">
            Saved &amp; Recent Patents
          </h1>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-600">
            Revisit patents you have bookmarked and patents you recently clicked into across Discovery and the Patent view.
          </p>
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter by patent ID, title, or equipment..."
            aria-label="Filter saved and recent patents"
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Primary Two-Column Split: Saved/Bookmarked & Recently Clicked */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        {/* Saved / Bookmarked Patents */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <BookmarkCheck className="h-4 w-4 text-blue-600" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Saved &amp; Bookmarked Patents
                </h2>
                <p className="text-xs text-slate-500">
                  Shortlisted patents marked from search results or the Patent view
                </p>
              </div>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {filteredBookmarks.length} saved
            </span>
          </div>

          {filteredBookmarks.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-5 py-8 text-center">
              <Bookmark className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-800">
                No Bookmarked Patents Yet
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-600">
                Click the Bookmark button on any search result or Patent view to pin it here.
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {filteredBookmarks.map((rawItem) => {
                const item = enrichEntryFromDossier(rawItem);
                const isOpening = openingEntryKey === item.key;
                const trl = item.trlLevel ?? 5;
                return (
                  <article key={item.key} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-medium text-blue-700">
                        {item.patentNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-slate-800">
                        TRL {trl}/9
                      </span>
                      {item.hasDiagrams !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          {renderDiagramMarker(item.hasDiagrams, item.diagramCount)}
                        </>
                      )}
                      {item.savedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Saved {formatTimestamp(item.savedAt)}</span>
                        </>
                      )}
                    </div>

                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      {item.title}
                    </h3>

                    <p className="text-xs text-slate-500">
                      Baseline: {item.baselineEquipment}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(item)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap"
                        >
                          <BookmarkCheck className="h-3.5 w-3.5" />
                          Saved
                        </button>
                        {item.sourceUrls[0] && (
                          <a
                            href={item.sourceUrls[0]}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-blue-600 whitespace-nowrap"
                          >
                            Source
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(openingEntryKey)}
                        onClick={() => void onOpenEntry(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-600 disabled:opacity-60 whitespace-nowrap"
                      >
                        {isOpening ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Opening Patent...
                          </>
                        ) : (
                          <>
                            Open Patent
                            <ArrowRight className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Recently Clicked Patents */}
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-600" />
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Recently Clicked Patents
                </h2>
                <p className="text-xs text-slate-500">
                  Patents you opened or clicked from search results and lookups
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {filteredRecents.length} recent
              </span>
              {recentPatents.length > 0 && (
                <button
                  type="button"
                  onClick={onClearRecent}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-red-700 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {filteredRecents.length === 0 ? (
            <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-5 py-8 text-center">
              <Clock className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2.5 text-sm font-semibold text-slate-800">
                No Recently Clicked Patents
              </p>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-600">
                Whenever you click a patent from Discovery search results or open one in the Patent tab, it will automatically appear here.
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {filteredRecents.map((rawItem) => {
                const item = enrichEntryFromDossier(rawItem);
                const isSaved = bookmarkedKeySet.has(item.key);
                const isOpening = openingEntryKey === item.key;
                const trl = item.trlLevel ?? 5;
                return (
                  <article key={item.key} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-medium text-blue-700">
                        {item.patentNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-slate-800">
                        TRL {trl}/9
                      </span>
                      {item.hasDiagrams !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          {renderDiagramMarker(item.hasDiagrams, item.diagramCount)}
                        </>
                      )}
                      {item.clickedAt && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Viewed {formatTimestamp(item.clickedAt)}</span>
                        </>
                      )}
                    </div>

                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      {item.title}
                    </h3>

                    <p className="text-xs text-slate-500">
                      Baseline: {item.baselineEquipment}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onToggleBookmark(item)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                          isSaved
                            ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isSaved ? (
                          <>
                            <BookmarkCheck className="h-3.5 w-3.5" />
                            Saved
                          </>
                        ) : (
                          <>
                            <Bookmark className="h-3.5 w-3.5" />
                            Bookmark
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(openingEntryKey)}
                        onClick={() => void onOpenEntry(item)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
                      >
                        {isOpening ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Opening Patent...
                          </>
                        ) : (
                          <>
                            Open Patent
                            <ArrowRight className="h-3.5 w-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
