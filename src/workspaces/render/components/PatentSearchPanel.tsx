import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { publishGlobalSearch } from '../../../lib/workspaceBridge';
import {
  ArrowUpRight,
  Box,
  FileImage,
  Loader2,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type { PatentAssemblyModel, PatentSearchResult } from '../types/patent';

interface PatentSearchPanelProps {
  externalSearch?: { id: number; query: string } | null;
  vaultPatents: PatentAssemblyModel[];
  activePatentId: string;
  isReconstructing: boolean;
  reconstructingLabel: string | null;
  onSelectVaultPatent: (patent: PatentAssemblyModel) => void;
  onReconstructFromGooglePatent: (result: PatentSearchResult) => Promise<void>;
  onReconstructFromUploads: (
    title: string,
    drawings: Array<{ label: string; dataUrl: string }>
  ) => Promise<void>;
}

const QUICK_SEARCH_TERMS = ['planetary gearbox', 'turbofan engine', 'watch escapement', 'hydraulic valve'];

export default function PatentSearchPanel({
  externalSearch,
  vaultPatents,
  activePatentId,
  isReconstructing,
  reconstructingLabel,
  onSelectVaultPatent,
  onReconstructFromGooglePatent,
  onReconstructFromUploads,
}: PatentSearchPanelProps) {
  const [query, setQuery] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<PatentSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // Custom multi-view drawing upload state
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadedFiles, setUploadedFiles] = useState<Array<{ label: string; dataUrl: string }>>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const runSearch = async (searchTerm: string) => {
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      setValidationError('Enter a keyword, patent number (e.g. US4321892A), or patents.google.com link.');
      return;
    }
    setValidationError(null);
    setSearchError(null);
    publishGlobalSearch(trimmed, 'render');
    setIsSearching(true);
    setHasSearched(true);

    try {
      const res = await fetch(`/api/render/patents/search?q=${encodeURIComponent(trimmed)}`);
      const data = (await res.json()) as { results?: PatentSearchResult[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error || `Search failed with status ${res.status}`);
      }
      setResults(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      setResults([]);
      setSearchError(err instanceof Error ? err.message : 'Unable to reach patents.google.com.');
    } finally {
      setIsSearching(false);
    }
  };

  const lastExternalIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!externalSearch || !externalSearch.query.trim()) return;
    if (externalSearch.id === lastExternalIdRef.current) return;
    lastExternalIdRef.current = externalSearch.id;
    setQuery(externalSearch.query);
    void runSearch(externalSearch.query);
  }, [externalSearch]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(query);
  };

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 6);
    if (files.length === 0) return;
    setUploadError(null);

    const validFiles = files.filter((f) =>
      ['image/png', 'image/jpeg', 'image/webp'].includes(f.type)
    );
    if (validFiles.length === 0) {
      setUploadError('Please choose PNG, JPEG, or WebP line drawing images.');
      return;
    }

    Promise.all(
      validFiles.map(
        (file, idx) =>
          new Promise<{ label: string; dataUrl: string }>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve({
                label: file.name.replace(/\.[^.]+$/, '') || `Sheet ${idx + 1}`,
                dataUrl: String(reader.result ?? ''),
              });
            reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
            reader.readAsDataURL(file);
          })
      )
    )
      .then((loaded) => {
        setUploadedFiles((prev) => [...prev, ...loaded].slice(0, 6));
      })
      .catch((err) => {
        setUploadError(err instanceof Error ? err.message : 'Could not read image files.');
      });
    e.target.value = '';
  };

  const handleUploadConvert = async () => {
    if (uploadedFiles.length === 0) {
      setUploadError('Add at least one 2D line drawing image first.');
      return;
    }
    setUploadError(null);
    await onReconstructFromUploads(
      uploadTitle.trim() || 'Multi-View Patent Line Drawing Assembly',
      uploadedFiles
    );
  };

  return (
    <div className="flex flex-col gap-6 pb-8">
      {/* Live patents.google.com Search Form */}
      <section aria-labelledby="search-patents-heading">
        <h2
          id="search-patents-heading"
          className="font-display text-sm font-semibold text-slate-900"
        >
          Search patents.google.com
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-600">
          Enter any mechanical keyword, publication number, or Google Patents URL to pull its 2D
          drawings and build a 3D model.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-3 flex flex-col gap-2">
          <label htmlFor="patent-search-input" className="sr-only">
            Search patents.google.com by keyword or patent number
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="patent-search-input"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder="e.g. jet turbine, US2619057A..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching || isReconstructing}
              className="inline-flex items-center justify-center rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Search'}
            </button>
          </div>

          {validationError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {validationError}
            </p>
          )}
        </form>

        {/* Quick query suggestions */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>Try:</span>
          {QUICK_SEARCH_TERMS.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => {
                setQuery(term);
                void runSearch(term);
              }}
              className="text-slate-700 underline decoration-slate-300 underline-offset-2 transition-colors hover:text-blue-700 hover:decoration-blue-600"
            >
              {term}
            </button>
          ))}
        </div>

        {/* Live Search Results */}
        {searchError && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
          >
            {searchError}
          </div>
        )}

        {hasSearched && !isSearching && !searchError && results.length === 0 && (
          <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            No matching patents found on patents.google.com for that query. Try a broader mechanical
            term or exact US publication ID.
          </p>
        )}

        {results.length > 0 && (
          <div className="mt-4 flex flex-col divide-y divide-slate-200 border-t border-b border-slate-200">
            {results.map((item) => {
              const isBuildingThis =
                isReconstructing && reconstructingLabel === item.patentId;
              return (
                <article key={item.patentId} className="py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs text-slate-500 tabular-nums">
                        <span className="font-semibold text-blue-700">{item.patentId}</span>
                        {item.date && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.date}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{item.assignee}</span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-slate-900 leading-snug">
                        {item.title}
                      </h3>
                      {item.snippet && (
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {item.snippet}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <a
                      href={item.patentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <span>patents.google.com</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={isReconstructing}
                      onClick={() => void onReconstructFromGooglePatent(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isBuildingThis ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Building 3D...</span>
                        </>
                      ) : (
                        <>
                          <Box className="h-3.5 w-3.5" />
                          <span>Build 3D Model</span>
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

      {/* Curated Instant Patent Vault */}
      <section aria-labelledby="vault-patents-heading" className="border-t border-slate-200 pt-5">
        <h2 id="vault-patents-heading" className="font-display text-sm font-semibold text-slate-900">
          Curated Mechanical Assemblies
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Instant multi-view patent assemblies ready for 360° orbit, X-ray, and exploded inspection.
        </p>

        <div className="mt-3 flex flex-col gap-2.5">
          {vaultPatents.map((patent) => {
            const isActive = patent.patentId === activePatentId;
            return (
              <button
                key={patent.patentId}
                type="button"
                onClick={() => onSelectVaultPatent(patent)}
                className={`w-full rounded-lg border p-3 text-left transition-colors ${
                  isActive
                    ? 'border-blue-600 bg-blue-50/50'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                  <span className="font-mono font-semibold text-slate-800">
                    {patent.patentId}
                  </span>
                  <span>
                    {patent.drawings.length} sheets · {patent.parts.length} parts
                  </span>
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900">{patent.title}</div>
                <div className="mt-0.5 text-xs text-slate-600">
                  {patent.assignee} · {patent.filingYear}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Custom Multi-View 2D Line Drawing Upload */}
      <section aria-labelledby="upload-drawings-heading" className="border-t border-slate-200 pt-5">
        <h2
          id="upload-drawings-heading"
          className="font-display text-sm font-semibold text-slate-900"
        >
          Upload 2D Line Drawings
        </h2>
        <p className="mt-1 text-xs text-slate-600">
          Drop 1 to 6 orthographic views (front, side, top, section) and let Ms Fantastic fuse them
          into one 3D assembly.
        </p>

        <div className="mt-3 flex flex-col gap-2.5">
          <label htmlFor="upload-assembly-title" className="sr-only">
            Assembly title
          </label>
          <input
            id="upload-assembly-title"
            type="text"
            value={uploadTitle}
            onChange={(e) => setUploadTitle(e.target.value)}
            placeholder="Optional assembly name..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
          />

          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-700 transition-colors hover:border-blue-500 hover:bg-blue-50/40">
            <Upload className="h-4 w-4 text-slate-500" />
            <span>Select 2D Drawing Sheets (PNG, JPG)</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={handleFileSelect}
              className="sr-only"
            />
          </label>

          {uploadedFiles.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {uploadedFiles.map((file, idx) => (
                <div
                  key={`${file.label}-${idx}`}
                  className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                    <FileImage className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{file.label}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.label}`}
                    onClick={() =>
                      setUploadedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="ml-2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                disabled={isReconstructing}
                onClick={() => void handleUploadConvert()}
                className="mt-1 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
              >
                {isReconstructing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Converting Sheets to 3D...</span>
                  </>
                ) : (
                  <span>Convert {uploadedFiles.length} Sheet{uploadedFiles.length > 1 ? 's' : ''} to 3D</span>
                )}
              </button>
            </div>
          )}

          {uploadError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {uploadError}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
