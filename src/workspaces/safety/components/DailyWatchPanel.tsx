import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import {
  ALL_GLOBAL_POOL_IDS,
  GLOBAL_SOURCE_POOLS,
  MOD_ROLE_SUGGESTIONS,
  REGION_SCOPE_OPTIONS,
  SOURCE_DEPTH_OPTIONS,
} from '../lib/safetyPresets';
import type {
  BriefingPriority,
  CandidatePattern,
  DailyBriefing,
  DailyDevelopmentItem,
  GlobalSourcePoolId,
  GlobalSourcePoolLabel,
  RegionScope,
  ResearchDepth,
  SensitivityCap,
  WatchChannel,
} from '../types/research';

export interface MonitoredGapItem {
  patternTitle: string;
  missingPieceTitle: string;
  whatIsMissing: string;
  blockerType: string;
}

interface DailyWatchPanelProps {
  channels: WatchChannel[];
  activeChannelId: string;
  allCategoryNames: string[];
  monitoredGaps: MonitoredGapItem[];
  briefings: DailyBriefing[];
  activeBriefingId: string | null;
  isRunningScrape: boolean;
  isLoadingMore: boolean;
  isSavingChannel: boolean;
  isSignedIn: boolean;
  poolWarnings: string[];
  onSelectChannel: (channelId: string) => void;
  onCreateChannel: () => string;
  onUpdateChannel: (channelId: string, patch: Partial<WatchChannel>) => void;
  onSaveChannel: (channelId: string) => Promise<void> | void;
  onDeleteChannel: (channelId: string) => Promise<void> | void;
  onAddCustomCategory: (label: string) => void;
  onRunChannelSweep: (channelId: string) => Promise<void> | void;
  onLoadMoreBriefing: (briefingId: string) => Promise<void> | void;
  onSelectBriefing: (id: string) => void;
  onDeleteBriefing: (id: string) => Promise<void> | void;
  onOpenDevelopmentIn3D: (candidate: CandidatePattern) => void;
}

const PRIORITY_ORDER: Record<BriefingPriority, number> = {
  'Immediate Review': 0,
  Monitor: 1,
  Background: 2,
};

const POOL_TABS: Array<{ key: 'all' | GlobalSourcePoolLabel; label: string }> = [
  { key: 'all', label: 'All Pools' },
  { key: 'Global Patents', label: 'Global Patents' },
  { key: 'Academic & Preprints', label: 'Academic & Preprints' },
  { key: 'Defence & Gov', label: 'Defence & Gov' },
  { key: 'Industry & News', label: 'Industry & News' },
];

export const DailyWatchPanel: React.FC<DailyWatchPanelProps> = ({
  channels,
  activeChannelId,
  allCategoryNames,
  monitoredGaps,
  briefings,
  activeBriefingId,
  isRunningScrape,
  isLoadingMore,
  isSavingChannel,
  isSignedIn,
  poolWarnings,
  onSelectChannel,
  onCreateChannel,
  onUpdateChannel,
  onSaveChannel,
  onDeleteChannel,
  onAddCustomCategory,
  onRunChannelSweep,
  onLoadMoreBriefing,
  onSelectBriefing,
  onDeleteBriefing,
  onOpenDevelopmentIn3D,
}) => {
  const [customDailyCat, setCustomDailyCat] = useState('');
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [watchlistOpen, setWatchlistOpen] = useState(false);
  const [poolFilter, setPoolFilter] = useState<'all' | GlobalSourcePoolLabel>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | BriefingPriority>('all');
  const [keywordFilter, setKeywordFilter] = useState('');
  const [reviewedIds, setReviewedIds] = useState<Record<string, boolean>>({});

  const activeChannel =
    channels.find((c) => c.id === activeChannelId) ?? channels[0] ?? null;

  const isFirstChannel = Boolean(activeChannel && channels[0]?.id === activeChannel.id);

  const channelBriefings = useMemo(() => {
    if (!activeChannel) return [];
    return briefings.filter((b) => {
      if (b.channelId) {
        return b.channelId === activeChannel.id;
      }
      // Preserve legacy unlinked briefings on the first channel
      return isFirstChannel;
    });
  }, [briefings, activeChannel, isFirstChannel]);

  const activeBriefing = useMemo(() => {
    if (channelBriefings.length === 0) return null;
    return (
      channelBriefings.find((b) => b.id === activeBriefingId) ?? channelBriefings[0] ?? null
    );
  }, [channelBriefings, activeBriefingId]);

  useEffect(() => {
    // Reset local list filters when switching channels
    setPoolFilter('all');
    setPriorityFilter('all');
    setKeywordFilter('');
  }, [activeChannelId]);

  const isEditingCurrent = Boolean(activeChannel && editingChannelId === activeChannel.id);

  const handleNewChannelClick = () => {
    const createdId = onCreateChannel();
    setEditingChannelId(createdId);
  };

  const toggleDailyCategory = (catName: string) => {
    if (!activeChannel) return;
    const exists = activeChannel.dailyCategories.includes(catName);
    const next = exists
      ? activeChannel.dailyCategories.filter((c) => c !== catName)
      : [...activeChannel.dailyCategories, catName];
    onUpdateChannel(activeChannel.id, { dailyCategories: next });
  };

  const toggleSourcePool = (poolId: GlobalSourcePoolId) => {
    if (!activeChannel) return;
    const current = activeChannel.sourcePools?.length
      ? activeChannel.sourcePools
      : [...ALL_GLOBAL_POOL_IDS];
    const exists = current.includes(poolId);
    if (exists && current.length === 1) return; // keep at least 1 pool active
    const next = exists ? current.filter((p) => p !== poolId) : [...current, poolId];
    onUpdateChannel(activeChannel.id, { sourcePools: next });
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel) return;
    const trimmed = customDailyCat.trim();
    if (!trimmed) return;
    onAddCustomCategory(trimmed);
    if (!activeChannel.dailyCategories.includes(trimmed)) {
      onUpdateChannel(activeChannel.id, {
        dailyCategories: [...activeChannel.dailyCategories, trimmed],
      });
    }
    setCustomDailyCat('');
  };

  const toggleReviewed = (id: string) => {
    setReviewedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toCandidate = (item: DailyDevelopmentItem): CandidatePattern => ({
    id: item.id,
    plainTitle: item.plainTitle,
    category: item.category,
    sourceBadge: item.sourceBadge,
    sourcePool: item.sourcePool,
    patentStatus: item.patentStatus,
    verifiedPatentIds: item.verifiedPatentIds,
    oneLineHook: item.oneLineHook,
    everydayAnalogy: item.everydayAnalogy,
    keyBlockerHint: item.keyBlockerHint,
    citations: item.sourceUrl
      ? [
          {
            title: `${item.plainTitle} (${item.sourceBadge})`,
            url: item.sourceUrl,
            sourceKind: item.sourceBadge,
          },
        ]
      : [],
  });

  const sortedDevelopments = useMemo(() => {
    const items = [...(activeBriefing?.newDevelopments ?? [])];
    items.sort((a, b) => {
      const pa = PRIORITY_ORDER[a.priority || 'Monitor'] ?? 1;
      const pb = PRIORITY_ORDER[b.priority || 'Monitor'] ?? 1;
      return pa - pb;
    });
    return items;
  }, [activeBriefing]);

  const poolCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: sortedDevelopments.length,
      'Global Patents': 0,
      'Academic & Preprints': 0,
      'Defence & Gov': 0,
      'Industry & News': 0,
    };
    for (const item of sortedDevelopments) {
      const label = item.sourcePool || 'Industry & News';
      counts[label] = (counts[label] || 0) + 1;
    }
    return counts;
  }, [sortedDevelopments]);

  const filteredDevelopments = useMemo(() => {
    const q = keywordFilter.trim().toLowerCase();
    return sortedDevelopments.filter((item) => {
      const itemPriority = item.priority || 'Monitor';
      const itemPool = item.sourcePool || 'Industry & News';
      const matchesPool = poolFilter === 'all' || itemPool === poolFilter;
      const matchesPriority = priorityFilter === 'all' || itemPriority === priorityFilter;
      const matchesKeyword =
        !q ||
        item.plainTitle.toLowerCase().includes(q) ||
        item.oneLineHook.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.sourceBadge.toLowerCase().includes(q) ||
        (item.actionSummary || '').toLowerCase().includes(q);
      return matchesPool && matchesPriority && matchesKeyword;
    });
  }, [sortedDevelopments, poolFilter, priorityFilter, keywordFilter]);

  const immediateCount = sortedDevelopments.filter(
    (d) => d.priority === 'Immediate Review',
  ).length;
  const reviewedCount = sortedDevelopments.filter((d) => Boolean(reviewedIds[d.id])).length;

  if (!activeChannel) {
    return null;
  }

  const activePools = activeChannel.sourcePools?.length
    ? activeChannel.sourcePools
    : ALL_GLOBAL_POOL_IDS;

  const regionLabel =
    REGION_SCOPE_OPTIONS.find((r) => r.value === (activeChannel.regionScope || 'global'))
      ?.label || 'Global Open Sources';

  const canLoadMore =
    Boolean(activeBriefing) &&
    !isRunningScrape &&
    !isLoadingMore &&
    (activeBriefing?.newDevelopments.length ?? 0) < 38;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Permanent Briefing Channels Picker Rail */}
      <aside className="lg:col-span-4 xl:col-span-3 space-y-5">
        {/* Channels Picker Card */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div>
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                Briefing Channels
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Pick or create dedicated daily briefs
              </p>
            </div>
            <button
              type="button"
              onClick={handleNewChannelClick}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {channels.map((ch, idx) => {
              const isSelected = ch.id === activeChannel.id;
              const chPoolsCount = ch.sourcePools?.length || ALL_GLOBAL_POOL_IDS.length;
              const chBriefingsCount = briefings.filter((b) =>
                b.channelId ? b.channelId === ch.id : idx === 0,
              ).length;

              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    onSelectChannel(ch.id);
                    if (editingChannelId && editingChannelId !== ch.id) {
                      setEditingChannelId(null);
                    }
                  }}
                  className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                    isSelected
                      ? 'border-blue-600 bg-blue-50/50 text-slate-900'
                      : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold leading-snug line-clamp-2">
                      {ch.name || 'Untitled Briefing Channel'}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
                      {chBriefingsCount} run{chBriefingsCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span>{ch.dailyCategories.length} domains</span>
                    <span aria-hidden="true">·</span>
                    <span>{chPoolsCount} global pools</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 pt-0.5">
                    <span className={ch.autoDailyCheck ? 'text-blue-700 font-semibold' : ''}>
                      {ch.autoDailyCheck ? 'AUTO DAILY' : 'MANUAL'}
                    </span>
                    <span>{ch.lastRunDate ? `Last ${ch.lastRunDate}` : 'Not run yet'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Saved Briefing Dates for Active Channel */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Saved Dates
            </h3>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {channelBriefings.length}
            </span>
          </div>

          {channelBriefings.length === 0 ? (
            <p className="text-xs text-slate-500 leading-relaxed">
              No saved global sweeps for this channel yet. Run a sweep to populate your dated
              archive.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-0.5">
              {channelBriefings.map((b) => {
                const isSelected = activeBriefing?.id === b.id;
                return (
                  <div
                    key={b.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/40 text-slate-900 font-medium'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectBriefing(b.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="font-mono text-[11px] font-semibold text-slate-900">
                        {b.runDate}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {b.newDevelopments.length} outcomes · {b.gapFillAlerts.length} gap alerts
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteBriefing(b.id)}
                      title="Delete archived briefing"
                      className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Right Main Active Channel Desk */}
      <section className="lg:col-span-8 xl:col-span-9 space-y-6">
        {/* Top Active Channel Desk Header */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-blue-700">
                  DAILY BRIEFING CHANNEL
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeChannel.organizationRole || 'MOD Research Team'}</span>
                <span aria-hidden="true">·</span>
                <span>{regionLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{activePools.length} global pools</span>
                <span aria-hidden="true">·</span>
                <span>{activeChannel.autoDailyCheck ? 'Auto daily' : 'Manual sweep'}</span>
              </div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {activeChannel.name || 'Untitled Briefing Channel'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Parallel global internet sweep across USPTO/WIPO/Espacenet/UKIPO patents, arXiv &amp;
                IEEE preprints, MOD/Dstl/NATO/DARPA releases, and global industry R&amp;D—strictly
                capped at Official Sensitive open records.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setEditingChannelId(isEditingCurrent ? null : activeChannel.id)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Settings2 className="h-3.5 w-3.5 text-slate-600" />
                <span>{isEditingCurrent ? 'Close Editor' : 'Edit Channel'}</span>
                {isEditingCurrent ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {channels.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingChannelId(null);
                    void onDeleteChannel(activeChannel.id);
                  }}
                  title="Delete this briefing channel"
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-lg hover:text-rose-700 hover:border-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => void onRunChannelSweep(activeChannel.id)}
                disabled={isRunningScrape || activeChannel.dailyCategories.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isRunningScrape ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Sweeping 4 Global Pools...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Run Global Sweep</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 4-Metric Horizontal KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] font-medium text-slate-500">Outcomes Found</div>
              <div className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                {sortedDevelopments.length}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {activeBriefing ? `Briefing ${activeBriefing.runDate}` : 'Ready to run sweep'}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] font-medium text-slate-500">Immediate Review</div>
              <div className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                {immediateCount}
                <span className="text-xs font-normal text-slate-500 ml-1.5">
                  / {sortedDevelopments.length}
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                {reviewedCount} checked reviewed
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] font-medium text-slate-500">Global Pools Active</div>
              <div className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                {activePools.length} / 4
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {activeChannel.dailyCategories.length} MOD domains watched
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] font-medium text-slate-500">Open Gaps Monitored</div>
              <div className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
                {monitoredGaps.length}
              </div>
              <button
                type="button"
                onClick={() => setWatchlistOpen((v) => !v)}
                className="text-[11px] text-blue-600 hover:underline cursor-pointer"
              >
                {watchlistOpen ? 'Hide watched specs' : 'Inspect watched specs'}
              </button>
            </div>
          </div>

          {/* Collapsible Monitored Gaps Preview */}
          {watchlistOpen && (
            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-800">
                Saved Dossier Gaps Automatically Monitored ({monitoredGaps.length})
              </div>
              {monitoredGaps.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No missing parameters logged yet. Any pattern analyzed or saved in Research
                  Workbench is automatically tracked here for fresh public disclosures.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {monitoredGaps.slice(0, 9).map((gap, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/40 text-xs space-y-1"
                    >
                      <div className="font-semibold text-slate-900 truncate">
                        {gap.patternTitle}
                      </div>
                      <div className="font-mono text-[10px] text-amber-800">{gap.blockerType}</div>
                      <p className="text-slate-600 line-clamp-2">
                        {gap.missingPieceTitle} — {gap.whatIsMissing}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Inline Channel Configuration Editor */}
        {isEditingCurrent && (
          <div className="bg-white border border-blue-200 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Configure Briefing Channel Settings
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isSignedIn
                    ? 'Synced privately to your account—configure separate channels for different teams, domains, or missions.'
                    : 'Saved locally in this browser. Sign in with Google anytime to sync channels across devices.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveChannel(activeChannel.id);
                    setEditingChannelId(null);
                  }}
                  disabled={isSavingChannel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{isSavingChannel ? 'Saving...' : 'Save Channel'}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onSaveChannel(activeChannel.id);
                    setEditingChannelId(null);
                    await onRunChannelSweep(activeChannel.id);
                  }}
                  disabled={
                    isSavingChannel ||
                    isRunningScrape ||
                    activeChannel.dailyCategories.length === 0
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Save &amp; Run Sweep</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left Config Column: Identity, Role, Global Pools, Scope */}
              <div className="lg:col-span-6 space-y-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-900">
                    Channel Name
                  </label>
                  <input
                    type="text"
                    value={activeChannel.name}
                    onChange={(e) =>
                      onUpdateChannel(activeChannel.id, { name: e.target.value })
                    }
                    placeholder="e.g., Autonomy, Counter-UAS & Resilient PNT"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-900">
                    MOD / Organisational Desk Role
                  </label>
                  <input
                    type="text"
                    value={activeChannel.organizationRole}
                    onChange={(e) =>
                      onUpdateChannel(activeChannel.id, { organizationRole: e.target.value })
                    }
                    placeholder="e.g., Dstl / Defence R&D Analyst"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {MOD_ROLE_SUGGESTIONS.map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() =>
                          onUpdateChannel(activeChannel.id, { organizationRole: role })
                        }
                        className="text-left px-2 py-1 text-[11px] text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer transition-colors"
                      >
                        {role}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4 Parallel Global Source Pools */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <Globe className="h-3.5 w-3.5 text-blue-600" />
                      <span>Global Internet Source Pools (Searched in Parallel)</span>
                    </label>
                    <span className="font-mono text-[11px] text-slate-500">
                      {activePools.length}/4 active
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {GLOBAL_SOURCE_POOLS.map((pool) => {
                      const checked = activePools.includes(pool.id);
                      return (
                        <label
                          key={pool.id}
                          className={`flex items-start gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'border-blue-500 bg-blue-50/40 text-slate-900'
                              : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSourcePool(pool.id)}
                            className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                          />
                          <div className="leading-snug">
                            <div className="font-semibold">{pool.label}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {pool.shortDesc}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-900">
                      Region / Registry Scope
                    </label>
                    <select
                      value={activeChannel.regionScope || 'global'}
                      onChange={(e) =>
                        onUpdateChannel(activeChannel.id, {
                          regionScope: e.target.value as RegionScope,
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
                    >
                      {REGION_SCOPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-900">
                      Evidence Focus
                    </label>
                    <select
                      value={activeChannel.sourceFocus || 'all'}
                      onChange={(e) =>
                        onUpdateChannel(activeChannel.id, {
                          sourceFocus: e.target.value as ResearchDepth,
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
                    >
                      {SOURCE_DEPTH_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                      <span>Sensitivity Ceiling</span>
                    </label>
                    <select
                      value={activeChannel.sensitivityCap}
                      onChange={(e) =>
                        onUpdateChannel(activeChannel.id, {
                          sensitivityCap: e.target.value as SensitivityCap,
                        })
                      }
                      className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
                    >
                      <option value="OFFICIAL_SENSITIVE_MAX">
                        Up to Official Sensitive (Public Releases)
                      </option>
                      <option value="PUBLIC_UNCLASSIFIED">Public / Unclassified Only</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-900">
                      Standing Watch Keywords
                    </label>
                    <input
                      type="text"
                      value={activeChannel.focusKeywords}
                      onChange={(e) =>
                        onUpdateChannel(activeChannel.id, { focusKeywords: e.target.value })
                      }
                      placeholder="e.g., DEF STAN, counter-UAS, resilient PNT"
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 pt-1 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeChannel.autoDailyCheck}
                    onChange={(e) =>
                      onUpdateChannel(activeChannel.id, { autoDailyCheck: e.target.checked })
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>Auto-run this channel&apos;s global sweep once per day on opening</span>
                </label>
              </div>

              {/* Right Config Column: MOD Research Domains */}
              <div className="lg:col-span-6 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-900">
                    Monitored MOD Research Domains
                  </label>
                  <span className="text-[11px] text-slate-500">
                    {activeChannel.dailyCategories.length} selected
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 max-h-80 overflow-y-auto pr-1">
                  {allCategoryNames.map((catName) => {
                    const checked = activeChannel.dailyCategories.includes(catName);
                    return (
                      <label
                        key={catName}
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'border-blue-500 bg-blue-50/40 text-slate-900 font-medium'
                            : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDailyCategory(catName)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        <span className="leading-snug">{catName}</span>
                      </label>
                    );
                  })}
                </div>

                <form onSubmit={handleCustomSubmit} className="pt-1 flex gap-2">
                  <input
                    type="text"
                    value={customDailyCat}
                    onChange={(e) => setCustomDailyCat(e.target.value)}
                    placeholder="Add custom MOD topic (e.g., Maritime Sonar, Hypersonic TPS)..."
                    className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Domain</span>
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Partial Pool Degradation Notice */}
        {poolWarnings.length > 0 && !isRunningScrape && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">Partial pool notice:</strong>{' '}
              {poolWarnings.join(' · ')}
            </div>
          </div>
        )}

        {/* Loading State */}
        {isRunningScrape && (
          <div className="bg-white border border-blue-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>
                Running parallel global sweep across {activePools.length} source pools (Patents,
                Academic Preprints, Defence &amp; Gov, Industry R&amp;D)...
              </span>
            </div>
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-20 rounded-lg border border-slate-200 bg-slate-50 animate-pulse"
                />
              ))}
            </div>
          </div>
        )}

        {/* Empty State for this channel */}
        {!isRunningScrape && !activeBriefing && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <CalendarClock className="h-8 w-8 text-blue-600 mx-auto" />
            <h2 className="text-base font-semibold text-slate-900">
              Ready to run &ldquo;{activeChannel.name || 'this channel'}&rdquo;
            </h2>
            <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
              This channel searches {activePools.length} global internet pools in parallel across{' '}
              <strong>
                {activeChannel.dailyCategories.slice(0, 2).join(', ') || 'your chosen domains'}
              </strong>{' '}
              and returns 12–20 ranked outcomes with Load More expansion.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingChannelId(activeChannel.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>Edit Channel Topics</span>
              </button>
              <button
                type="button"
                onClick={() => void onRunChannelSweep(activeChannel.id)}
                disabled={activeChannel.dailyCategories.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Run Global Sweep (12–20 Outcomes)</span>
              </button>
            </div>
          </div>
        )}

        {/* Active Briefing Workspace */}
        {!isRunningScrape && activeBriefing && (
          <div className="space-y-6">
            {/* Executive Summary Strip */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono font-semibold text-blue-700">
                  BRIEFING · {activeBriefing.runDate}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeBriefing.channelName || activeChannel.name}</span>
                <span aria-hidden="true">·</span>
                <span>{activeBriefing.organizationRole}</span>
                <span aria-hidden="true">·</span>
                <span>{activeBriefing.categoriesSearched.join(' / ')}</span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">Morning Executive Digest</h2>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {activeBriefing.executiveBrief}
              </p>
            </div>

            {/* Stream 1: Gapped-Pattern Delta Tracker */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Stream 1 · Gapped-Pattern Delta Tracker
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Status check against missing tolerances, omitted constants, and open blockers
                    from your saved dossiers.
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {activeBriefing.gapFillAlerts.length} tracked deltas
                </span>
              </div>

              {activeBriefing.gapFillAlerts.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">
                  No new gap-closing disclosures matched your watchlist in this sweep.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <th className="py-3 px-4 font-semibold">Pattern &amp; Open Gap</th>
                        <th className="py-3 px-4 font-semibold whitespace-nowrap">Delta Status</th>
                        <th className="py-3 px-4 font-semibold">What Changed</th>
                        <th className="py-3 px-4 font-semibold">Team Impact</th>
                        <th className="py-3 px-4 font-semibold">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeBriefing.gapFillAlerts.map((alert, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/70 align-top">
                          <td className="py-3.5 px-4 max-w-[220px]">
                            <div className="font-semibold text-slate-900">
                              {alert.gapPatternTitle}
                            </div>
                            <div className="text-slate-500 mt-0.5">{alert.missingPieceTitle}</div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap font-mono text-[11px] font-semibold">
                            <span
                              className={
                                alert.statusTag === 'Partial Gap Closure'
                                  ? 'text-emerald-700'
                                  : alert.statusTag === 'Still Restricted'
                                    ? 'text-amber-700'
                                    : 'text-blue-700'
                              }
                            >
                              {alert.statusTag}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-700 max-w-md leading-relaxed">
                            <div>{alert.whatChangedOrUpdated}</div>
                            <div className="text-slate-500 mt-1">
                              <strong>Gap relevance:</strong> {alert.howItHelpsYourGap}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 max-w-xs leading-relaxed">
                            {alert.organizationUsefulness}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {alert.sourceUrl ? (
                              <a
                                href={alert.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-blue-600 font-medium hover:underline"
                              >
                                <span>{alert.sourceTitle || 'Open Source'}</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : (
                              <span className="text-slate-400">Logged</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Stream 2: Prioritized Global Intelligence Digest */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Stream 2 · Prioritized Global Intelligence Digest ({filteredDevelopments.length}
                      {filteredDevelopments.length !== sortedDevelopments.length
                        ? ` of ${sortedDevelopments.length}`
                        : ''}
                      )
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Deduplicated global findings across patents, academic preprints, defence
                      releases, and industry R&amp;D. Escalate any item to Explore for original
                      patent drawings, 3D CAD &amp; PowerPoint export.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={keywordFilter}
                        onChange={(e) => setKeywordFilter(e.target.value)}
                        placeholder="Filter outcomes..."
                        className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-blue-500 w-44"
                      />
                    </div>
                    <select
                      value={priorityFilter}
                      onChange={(e) =>
                        setPriorityFilter(e.target.value as 'all' | BriefingPriority)
                      }
                      className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                    >
                      <option value="all">All Priorities</option>
                      <option value="Immediate Review">Immediate Review Only</option>
                      <option value="Monitor">Monitor</option>
                      <option value="Background">Background</option>
                    </select>
                  </div>
                </div>

                {/* Interactive Global Source Pool Filter Tabs */}
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full">
                  {POOL_TABS.map((tab) => {
                    const isActive = poolFilter === tab.key;
                    const count = poolCounts[tab.key] ?? 0;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setPoolFilter(tab.key)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                          isActive
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredDevelopments.length === 0 ? (
                <div className="p-6 text-xs text-slate-500">
                  No findings match your active pool, priority, or keyword filter. Clear filters to
                  view all {sortedDevelopments.length} outcomes.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {filteredDevelopments.map((item) => {
                    const priority = item.priority || 'Monitor';
                    const isReviewed = Boolean(reviewedIds[item.id]);
                    const priorityColor =
                      priority === 'Immediate Review'
                        ? 'text-rose-700'
                        : priority === 'Monitor'
                          ? 'text-blue-700'
                          : 'text-slate-500';

                    return (
                      <div
                        key={item.id}
                        className={`p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-4 transition-colors ${
                          isReviewed ? 'bg-slate-50/70 opacity-75' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-start gap-3.5 flex-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleReviewed(item.id)}
                            title={isReviewed ? 'Mark unread' : 'Mark reviewed'}
                            className="mt-0.5 text-slate-400 hover:text-blue-600 cursor-pointer shrink-0"
                          >
                            {isReviewed ? (
                              <CheckSquare className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <Square className="h-4 w-4" />
                            )}
                          </button>

                          <div className="space-y-2 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className={`font-mono font-semibold uppercase ${priorityColor}`}>
                                {priority}
                              </span>
                              {item.sourcePool && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-[11px] font-medium text-slate-700">
                                    {item.sourcePool}
                                  </span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-slate-800">{item.category}</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.sourceBadge}</span>
                              <span aria-hidden="true">·</span>
                              <span>{item.publishedOrUpdatedHint}</span>
                            </div>

                            <h4 className="text-base font-semibold text-slate-900 leading-snug">
                              {item.plainTitle}
                            </h4>

                            <div className="text-[11px] font-mono text-slate-500">
                              {item.verifiedPatentIds && item.verifiedPatentIds.length > 0
                                ? `Verified Patent: ${item.verifiedPatentIds.join(', ')}`
                                : 'Non-Patent Product / Standard / Paper (No patent cited)'}
                            </div>

                            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                              {item.oneLineHook}
                            </p>

                            <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 text-xs text-slate-700 space-y-1">
                              <div>
                                <strong className="text-slate-900">Recommended action: </strong>
                                {item.actionSummary || item.whyUsefulForSafetyRole}
                              </div>
                              {item.actionSummary &&
                                item.whyUsefulForSafetyRole &&
                                item.actionSummary !== item.whyUsefulForSafetyRole && (
                                  <div className="text-slate-600">
                                    <strong className="text-slate-800">Role relevance: </strong>
                                    {item.whyUsefulForSafetyRole}
                                  </div>
                                )}
                            </div>

                            <div className="text-xs text-amber-800 flex items-start gap-1.5">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                              <span>
                                <strong>Open gap:</strong> {item.keyBlockerHint}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-2.5 shrink-0 pl-7 lg:pl-0">
                          <button
                            type="button"
                            onClick={() => onOpenDevelopmentIn3D(toCandidate(item))}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>Send to Explore 3D</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>

                          {item.sourceUrl && (
                            <a
                              href={item.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline whitespace-nowrap"
                            >
                              <span>View Public Source</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Load More Global Findings Footer */}
              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600 tabular-nums">
                  Showing {sortedDevelopments.length} deduplicated global findings across{' '}
                  {activePools.length} source pools
                  {sortedDevelopments.length >= 38 ? ' (maximum briefing depth reached)' : ''}.
                </div>

                <button
                  type="button"
                  onClick={() => activeBriefing && void onLoadMoreBriefing(activeBriefing.id)}
                  disabled={!canLoadMore}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-blue-700 bg-white border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Scanning 4 global pools for more findings...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Load More Global Findings</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
