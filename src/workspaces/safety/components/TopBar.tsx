import React from 'react';
import { Download } from 'lucide-react';
import type { User } from 'firebase/auth';

export type AppView = 'explore' | 'daily' | 'library' | 'gaps';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onNavigate,
  user,
  authReady,
  onSignIn,
  onSignOut,
}) => {
  const navItems: { id: AppView; label: string }[] = [
    { id: 'explore', label: 'Research Workbench' },
    { id: 'daily', label: 'Daily Briefings' },
    { id: 'library', label: 'Saved Library' },
    { id: 'gaps', label: 'Gap Index' },
  ];

  return (
    <header className="sticky top-11 z-30 bg-white border-b border-slate-200 px-6 py-3.5">
      <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onNavigate('explore')}
          className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Safety Pattern Explorer
        </button>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`whitespace-nowrap shrink-0 pb-0.5 transition-colors cursor-pointer border-b-2 ${
                  active
                    ? 'text-blue-600 border-blue-600'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <a
            href="/Team_4_Purple_Hackathon_Completed.pptx"
            download="Team_4_Purple_Hackathon_Completed.pptx"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-purple-800 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Team 4 Form (.pptx)</span>
          </a>
          {!authReady ? (
            <span className="text-xs text-slate-400 whitespace-nowrap">Connecting...</span>
          ) : user ? (
            <button
              type="button"
              onClick={onSignOut}
              title={`Signed in as ${user.email || 'Google User'} — Click to sign out`}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user.displayName ? `${user.displayName.split(' ')[0]} · Sign Out` : 'Sign Out'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign in with Google
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile navigation row */}
      <nav className="flex md:hidden items-center gap-4 mt-2.5 pt-2.5 border-t border-slate-100 overflow-x-auto text-xs font-medium">
        {navItems.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`whitespace-nowrap shrink-0 pb-0.5 cursor-pointer ${
                active ? 'text-blue-600 font-semibold' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
