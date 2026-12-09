import React, { useRef, useState } from 'react';
import { FileUp, Loader2, Search } from 'lucide-react';

interface SearchBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  sourceFilter: 'all' | 'patent' | 'journal';
  onSourceFilterChange: (f: 'all' | 'patent' | 'journal') => void;
  onSubmitSearch: (overrideQuery?: string) => void;
  onUploadPdf: (file: File) => void;
  isSearching: boolean;
  isUploading: boolean;
}

const EXAMPLE_QUERIES = [
  'Reusable upper stage space rocket and aerospike propulsion patents',
  'US11933249B2',
  'Precision air seed meter and agricultural machinery papers since 2020',
];

export function SearchBar({
  query,
  onQueryChange,
  sourceFilter,
  onSourceFilterChange,
  onSubmitSearch,
  onUploadPdf,
  isSearching,
  isUploading,
}: SearchBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      onSubmitSearch();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadPdf(file);
      e.target.value = '';
    }
  };

  return (
    <section
      aria-label="Natural Language Patent and Journal Search"
      className={`bg-white border rounded-lg p-4 transition-colors ${
        dragActive ? 'border-blue-600 bg-blue-50/40' : 'border-slate-200'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type === 'application/pdf') {
          onUploadPdf(file);
        }
      }}
    >
      <form onSubmit={handleFormSubmit} className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
        <div className="relative flex-1 flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search agricultural equipment patents (e.g. air seed meter, combine header, US10617056B2), paste a patents.google.com URL, or query journals…"
            className="w-full pl-10 pr-4 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'All Sources' },
                { id: 'patent', label: 'Google Patents' },
                { id: 'journal', label: 'Journals' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSourceFilterChange(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
            type="submit"
            disabled={isSearching || !query.trim()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSearching ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Searching…</span>
              </>
            ) : (
              <span>Search</span>
            )}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isUploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileUp className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>{isUploading ? 'Extracting PDF…' : 'Upload PDF'}</span>
          </button>
        </div>
      </form>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span className="font-medium text-slate-600">Try:</span>
        {EXAMPLE_QUERIES.map((example, idx) => (
          <span key={example} className="inline-flex items-center gap-3">
            {idx > 0 && <span aria-hidden="true">·</span>}
            <button
              type="button"
              onClick={() => {
                onQueryChange(example);
                onSubmitSearch(example);
              }}
              className="text-left text-slate-600 hover:text-blue-700 underline decoration-slate-300 underline-offset-2 transition-colors cursor-pointer"
            >
              {example}
            </button>
          </span>
        ))}
      </div>
    </section>
  );
}
