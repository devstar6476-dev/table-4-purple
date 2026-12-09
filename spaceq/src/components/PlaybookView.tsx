import React, { useState } from 'react';
import { Check, Copy, Map, ShieldCheck, Sparkles, Terminal } from 'lucide-react';
import { HACKATHON_PLAYBOOK } from '../data/equipmentPresets.ts';
import { SearchGuideConfig } from '../types.ts';

interface PlaybookViewProps {
  guide: SearchGuideConfig;
}

export const PlaybookView: React.FC<PlaybookViewProps> = ({ guide }) => {
  const [activeTab, setActiveTab] = useState<'prompts' | 'guardrails' | 'ux' | 'roadmap'>('prompts');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const renderInterpolated = (template: string) =>
    template
      .replace(/\{\{BASELINE_EQUIPMENT\}\}/g, guide.equipmentType || 'Rocket Propulsion System')
      .replace(
        /\{\{FOCUS_AREAS\}\}/g,
        guide.focusAreas.join('; ') || 'Precision efficiency, durability, and operating economics',
      )
      .replace(/\{\{PATENT_TITLE\}\}/g, 'Active-Contouring Trailing-Shoe Applicator')
      .replace(/\{\{PATENT_TEXT\}\}/g, '[Paste patent abstract or claim 1–8 here]');

  const copyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard blocked in some headless contexts; ignore silently
    }
  };

  const tabs = [
    { id: 'prompts' as const, label: 'Optimal Prompts', icon: Terminal },
    { id: 'guardrails' as const, label: 'Guardrails', icon: ShieldCheck },
    { id: 'ux' as const, label: 'UX & Functionality', icon: Sparkles },
    { id: 'roadmap' as const, label: 'Build Roadmap', icon: Map },
  ];

  const currentSection =
    activeTab === 'prompts'
      ? HACKATHON_PLAYBOOK.prompts
      : activeTab === 'guardrails'
      ? HACKATHON_PLAYBOOK.guardrails
      : activeTab === 'ux'
      ? HACKATHON_PLAYBOOK.uxAndFunctionality
      : HACKATHON_PLAYBOOK.roadmap;

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8">
      <div className="mb-8 flex flex-col gap-4 border-b border-slate-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-blue-600">
            04. Hackathon Playbook &amp; Prompt Engineering Guide
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-slate-900 text-balance">
            Step-by-Step Guide, Prompt Templates &amp; Guardrails
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
            Production blueprint for building and pitching this SpaceQ rocket science intelligence platform—including live-interpolated prompts synced to your active Search Guide ({guide.equipmentType || 'Rocket Propulsion System'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="font-display text-xl font-semibold text-slate-900">
            {currentSection.title}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{currentSection.summary}</p>
        </div>

        <div className="mt-6 space-y-6">
          {currentSection.items.map((item, idx) => {
            const interpolated = item.promptTemplate
              ? renderInterpolated(item.promptTemplate)
              : null;
            const key = `${currentSection.id}-${idx}`;
            const isCopied = copiedId === key;

            return (
              <div
                key={key}
                className="rounded-lg border border-slate-200 bg-slate-50/50 p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    {item.label}
                  </h3>
                  {interpolated && (
                    <button
                      type="button"
                      onClick={() => copyPrompt(key, interpolated)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Prompt
                        </>
                      )}
                    </button>
                  )}
                </div>

                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.detail}</p>

                {interpolated && (
                  <pre className="mt-4 overflow-x-auto rounded-lg border border-slate-200 bg-white p-4 font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
                    {interpolated}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
