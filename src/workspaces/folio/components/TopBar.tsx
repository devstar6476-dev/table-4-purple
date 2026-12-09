import type { User } from 'firebase/auth';
import { LogOut, LogIn } from 'lucide-react';
import type { ViewTab } from '../types';

interface TopBarProps {
  activeView: ViewTab;
  onSelectView: (view: ViewTab) => void;
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  libraryCount?: number;
}

const NAV_ITEMS: Array<{ id: ViewTab; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'discover', label: 'Discover' },
  { id: 'reader', label: 'Reader & Diagrams' },
  { id: 'links', label: 'Link Analysis' },
  { id: 'geospatial', label: 'Geospatial Map' },
  { id: 'compare', label: 'Compare Matrix' },
  { id: 'library', label: 'Patent Library' },
];

export function TopBar({
  activeView,
  onSelectView,
  user,
  authReady,
  onSignIn,
  onSignOut,
  libraryCount = 0,
}: TopBarProps) {
  return (
    <header className="sticky top-11 z-30 bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onSelectView('dashboard')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Analytics &amp; Map
        </button>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav className="flex items-center gap-6 overflow-x-auto" aria-label="Primary Workspace Views">
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-blue-700 border-blue-700'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
                {item.id === 'library' && libraryCount > 0 ? (
                  <span className="ml-1 font-mono text-xs tabular-nums opacity-75">
                    ({libraryCount})
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary action */}
        <div className="flex items-center gap-3 shrink-0">
          {!authReady ? (
            <span className="text-xs text-slate-400 whitespace-nowrap">Checking session…</span>
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              title={`Signed in as ${user.email || 'Researcher'}`}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="max-w-[140px] truncate">{user.displayName || user.email}</span>
              <LogOut className="w-3.5 h-3.5 text-slate-500" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In to Save</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
