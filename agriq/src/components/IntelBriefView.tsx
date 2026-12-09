import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Radar,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  GoingDarkStatus,
  GoingDarkTarget,
  IntelBriefReport,
  PatentDossier,
  RiskSeverity,
} from '../types.ts';

interface IntelBriefViewProps {
  briefs: IntelBriefReport[];
  watchlist: GoingDarkTarget[];
  dossiers: PatentDossier[];
  isGenerating: boolean;
  generationError: string | null;
  onGenerateBrief: (input: {
    missionTopic: string;
    regionScope: string;
    includeWatchlist: boolean;
    includeDossiers: boolean;
  }) => Promise<void>;
  onDeleteBrief: (id: string) => void;
}

const PRESET_MISSIONS = [
  {
    label: 'Rotating Detonation Rocket Engines (RDRE)',
    topic: 'Rotating detonation rocket engines, pressure-gain combustion, and additive-manufactured copper-alloy chambers',
    region: 'Global / Peer & Adversary Territories',
  },
  {
    label: 'Reusable Methalox Turbopumps & Nozzles',
    topic: 'Full-flow staged combustion methalox turbopumps, aerospike nozzles, and rapid booster reusability',
    region: 'North America, Europe & Asia-Pacific',
  },
  {
    label: 'Hypersonic TPS & Autonomous GNC',
    topic: 'Ultra-high-temperature ceramic matrix thermal protection systems and GNSS-denied hypersonic GNC',
    region: 'Global / Dual-Use Aerospace Labs',
  },
];

function severityBadge(severity: RiskSeverity): string {
  switch (severity) {
    case 'Critical':
      return 'border-red-300 bg-red-100 text-red-800';
    case 'High':
      return 'border-orange-200 bg-orange-50 text-orange-800';
    case 'Moderate':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    default:
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
}

function goingDarkBadge(status: GoingDarkStatus): string {
  switch (status) {
    case 'Going Dark':
      return 'border-red-200 bg-red-50 text-red-700';
    case 'Elevated':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    case 'Watch':
      return 'border-blue-200 bg-blue-50 text-blue-700';
    default:
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
}

export function IntelBriefView({
  briefs,
  watchlist,
  dossiers,
  isGenerating,
  generationError,
  onGenerateBrief,
  onDeleteBrief,
}: IntelBriefViewProps) {
  const [missionTopic, setMissionTopic] = useState(PRESET_MISSIONS[0].topic);
  const [regionScope, setRegionScope] = useState(PRESET_MISSIONS[0].region);
  const [includeWatchlist, setIncludeWatchlist] = useState(true);
  const [includeDossiers, setIncludeDossiers] = useState(true);
  const [selectedBriefId, setSelectedBriefId] = useState<string>(briefs[0]?.id ?? '');
  const [copied, setCopied] = useState(false);

  const activeBrief =
    briefs.find((b) => b.id === selectedBriefId) ?? briefs[0] ?? null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!missionTopic.trim() || isGenerating) return;
    await onGenerateBrief({
      missionTopic: missionTopic.trim(),
      regionScope: regionScope.trim() || 'Global / Adversary & Peer Territories',
      includeWatchlist,
      includeDossiers,
    });
  };

  const handleCopyMarkdown = async () => {
    if (!activeBrief) return;
    try {
      await navigator.clipboard.writeText(activeBrief.markdownReport);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadMarkdown = () => {
    if (!activeBrief) return;
    const blob = new Blob([activeBrief.markdownReport], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = activeBrief.missionTopic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 42);
    a.href = url;
    a.download = `osint-intel-brief-${slug || 'report'}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
            <Bot className="h-3.5 w-3.5 text-blue-600" />
            Autonomous Defense / OSINT Report Agent
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900">
            Executive Intelligence Briefs
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Dispatch a multi-step agent to sweep global patents, academic journals, and Going Dark
            researcher anomalies, then synthesize a human-ready OSINT brief with full audit trace
            and Markdown export.
          </p>
        </div>
      </div>

      {/* Mission Console */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Agent Mission Console</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500 mr-1">Quick Missions:</span>
            {PRESET_MISSIONS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setMissionTopic(preset.topic);
                  setRegionScope(preset.region);
                }}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-8">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Intelligence Mission Topic / Dual-Use Capability *
            </label>
            <input
              type="text"
              value={missionTopic}
              onChange={(e) => setMissionTopic(e.target.value)}
              placeholder="e.g. Rotating detonation engines, reusable methalox turbopumps, hypersonic ceramic TPS..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              required
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Region / Actor Scope
            </label>
            <input
              type="text"
              value={regionScope}
              onChange={(e) => setRegionScope(e.target.value)}
              placeholder="Global / Adversary & Peer Territories"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeWatchlist}
                onChange={(e) => setIncludeWatchlist(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                Include Going Dark Watchlist ({watchlist.length} monitored)
              </span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDossiers}
                onChange={(e) => setIncludeDossiers(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>
                Cross-reference Workspace Dossiers ({dossiers.length} loaded)
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isGenerating || !missionTopic.trim()}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Running 4-Stage OSINT Agent...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Generate Executive Intel Brief
              </>
            )}
          </button>
        </div>

        {generationError && (
          <p className="text-xs font-medium text-red-700 flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {generationError}
          </p>
        )}
      </form>

      {/* Main Content: Saved Briefs List + Active Brief */}
      {briefs.length === 0 && !isGenerating ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Bot className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-sm font-semibold text-slate-900">
            No Intelligence Briefs Generated Yet
          </h3>
          <p className="mt-1 mx-auto max-w-md text-xs text-slate-500">
            Configure a mission topic above and click <strong>Generate Executive Intel Brief</strong>.
            The agent will plan the sweep, query patents &amp; academic journals, check Going Dark
            signals, and compile a downloadable Markdown brief.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Brief History */}
          <div className="lg:col-span-3 space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Generated Briefs ({briefs.length})
            </h2>
            {briefs.map((brief) => {
              const selected = activeBrief?.id === brief.id;
              return (
                <div
                  key={brief.id}
                  onClick={() => setSelectedBriefId(brief.id)}
                  className={`cursor-pointer rounded-xl border p-3.5 transition-all ${
                    selected
                      ? 'border-blue-500 bg-white ring-2 ring-blue-500/15 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${severityBadge(
                        brief.overallThreatLevel,
                      )}`}
                    >
                      {brief.overallThreatLevel} Threat
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteBrief(brief.id);
                      }}
                      className="text-slate-400 hover:text-red-600 p-0.5"
                      title="Delete brief"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <h3 className="mt-2 line-clamp-2 text-xs font-semibold text-slate-900">
                    {brief.headline}
                  </h3>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {new Date(brief.generatedAt).toLocaleString()}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Right: Active Brief Document */}
          <div className="lg:col-span-9 space-y-5">
            {activeBrief && (
              <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
                {/* Classification Banner */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-6 py-2.5 text-[11px] font-mono tracking-wider text-slate-200">
                  <span>{activeBrief.classificationBanner}</span>
                  <span>GENERATED: {new Date(activeBrief.generatedAt).toUTCString()}</span>
                </div>

                <div className="p-6 space-y-6">
                  {/* Title + Export Bar */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                    <div className="space-y-1.5 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${severityBadge(
                            activeBrief.overallThreatLevel,
                          )}`}
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                          Overall Assessment: {activeBrief.overallThreatLevel}
                        </span>
                        <span className="text-xs text-slate-500">
                          Scope: {activeBrief.regionScope}
                        </span>
                      </div>
                      <h2 className="font-display text-xl font-bold text-slate-900">
                        {activeBrief.headline}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyMarkdown}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {copied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy MD
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadMarkdown}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download .md
                      </button>
                    </div>
                  </div>

                  {/* Agent Execution Trace */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 mb-3">
                      <Clock className="h-3.5 w-3.5 text-blue-600" />
                      Auditable Agent Execution Trace
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-4">
                      {activeBrief.agentTrace.map((step) => (
                        <div
                          key={step.stepNumber}
                          className="rounded-lg border border-slate-200 bg-white p-3 text-xs"
                        >
                          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-900">
                            <span className="inline-flex items-center gap-1">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              {step.stepNumber}. {step.stage}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400">
                              {(step.durationMs / 1000).toFixed(1)}s
                            </span>
                          </div>
                          <div className="mt-1 text-[10px] font-medium text-blue-700">
                            {step.toolUsed}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 leading-snug">
                            {step.summary}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* BLUF */}
                  <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900">
                      Bottom Line Up Front (BLUF)
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-900">
                      {activeBrief.bluf}
                    </p>
                    {activeBrief.keyFindings.length > 0 && (
                      <ul className="mt-3 space-y-1.5 border-t border-blue-200/70 pt-3 text-xs text-slate-800 list-disc pl-4">
                        {activeBrief.keyFindings.map((finding, idx) => (
                          <li key={idx}>{finding}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Priority Breakthroughs Table */}
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                      <FileText className="h-3.5 w-3.5" />
                      Priority Breakthroughs &amp; TRL Assessment
                    </h3>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-4 py-2.5">Innovation &amp; ID</th>
                            <th className="px-4 py-2.5">Assignee / Lab</th>
                            <th className="px-4 py-2.5">TRL</th>
                            <th className="px-4 py-2.5">Dual-Use / Operational Significance</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeBrief.topBreakthroughs.map((item, idx) => (
                            <tr key={idx} className="align-top">
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-900">{item.title}</div>
                                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-slate-500">
                                  <span>{item.identifier}</span>
                                  {item.sourceUrl && (
                                    <a
                                      href={item.sourceUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-0.5 text-blue-600 hover:underline"
                                    >
                                      Source <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-slate-700">
                                {item.assigneeOrInstitution}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className="rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-800">
                                  TRL {item.trlLevel}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-slate-700 leading-relaxed">
                                {item.dualUseSignificance}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Going Dark Alerts */}
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                      <Radar className="h-3.5 w-3.5 text-red-600" />
                      Going Dark &amp; Publication Shift Alerts
                    </h3>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {activeBrief.goingDarkAlerts.map((alert, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-slate-200 bg-slate-50/40 p-4 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-sm font-semibold text-slate-900">
                              {alert.entityName}
                            </h4>
                            <span
                              className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${goingDarkBadge(
                                alert.status,
                              )}`}
                            >
                              {alert.status} · {alert.goingDarkScore}/100
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-slate-500">
                            Signal: <span className="text-slate-800">{alert.signalType}</span>
                          </div>
                          <p className="text-xs text-slate-700">
                            <strong>Likely Driver:</strong> {alert.likelyDriver}
                          </p>
                          <p className="text-xs text-slate-700">
                            <strong>Implication:</strong> {alert.analystImplication}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Strategic & Geopolitical Risk Matrix */}
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                      Strategic &amp; Geopolitical Risk Matrix
                    </h3>
                    <div className="space-y-2.5">
                      {activeBrief.riskMatrix.map((risk, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-slate-200 bg-white p-4 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-semibold text-slate-900">
                              {risk.domain}{' '}
                              <span className="font-normal text-slate-500">
                                · {risk.regionOrActor}
                              </span>
                            </div>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${severityBadge(
                                risk.severity,
                              )}`}
                            >
                              {risk.severity}
                            </span>
                          </div>
                          <p className="mt-1.5 text-slate-700">{risk.assessment}</p>
                          <p className="mt-1 text-slate-600">
                            <strong className="text-slate-800">Countermeasure:</strong>{' '}
                            {risk.countermeasure}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Recommended Analyst Actions */}
                  <div className="rounded-xl border border-slate-200 bg-slate-900 p-5 text-slate-100">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-blue-300">
                      Prioritized Human Analyst Collection Actions
                    </h3>
                    <ol className="mt-3 space-y-2 text-xs leading-relaxed list-decimal pl-4">
                      {activeBrief.recommendedActions.map((action, idx) => (
                        <li key={idx}>{action}</li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
