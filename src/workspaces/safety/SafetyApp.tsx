import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Globe,
  Layers,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  consumePendingWorkspaceHandoff,
  dispatchWorkspaceHandoff,
  looksLikePatentId,
  publishGlobalSearch,
  subscribeWorkspaceHandoff,
  useWorkspaceGlobalSearch,
  type WorkspaceHandoffPayload,
} from '../../lib/workspaceBridge';
import { TopBar, type AppView } from './components/TopBar';
import { OriginalPatentDiagramViewer } from './components/OriginalPatentDiagramViewer';
import { Pattern3DViewer, type Pattern3DHandle } from './components/Pattern3DViewer';
import { EquationExplorer } from './components/EquationExplorer';
import { DailyWatchPanel } from './components/DailyWatchPanel';
import { SlidePreviewModal } from './components/SlidePreviewModal';
import {
  ALL_GLOBAL_POOL_IDS,
  GLOBAL_SOURCE_POOLS,
  MOD_QUICK_EXAMPLES,
  READINESS_OPTIONS,
  RECENCY_OPTIONS,
  REGION_SCOPE_OPTIONS,
  RESEARCH_DOMAIN_PRESETS,
  SOURCE_DEPTH_OPTIONS,
  buildStarterWatchChannels,
} from './lib/safetyPresets';
import {
  deleteCloudDailyBriefing,
  deleteCloudDossier,
  deleteWatchChannel,
  listDailyBriefings,
  listUserDossiers,
  listWatchChannels,
  loadDailyWatchProfile,
  saveDailyBriefingToCloud,
  saveDossierToCloud,
  saveWatchChannel,
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  testConnection,
} from './lib/firebase';
import type {
  CandidatePattern,
  DailyBriefing,
  DailyWatchProfile,
  GlobalSourcePoolId,
  GlobalSourcePoolLabel,
  ReadingLevel,
  RecencyWindow,
  RegionScope,
  ResearchDepth,
  ResearchDossier,
  SearchFilters,
  SensitivityCap,
  SourceType,
  TargetReadiness,
  WatchChannel,
} from './types/research';

const LOCAL_DOSSIERS_KEY = 'safety_pattern_local_dossiers_v1';
const LOCAL_WATCH_PROFILE_KEY = 'safety_pattern_daily_watch_profile_v1';
const LOCAL_WATCH_CHANNELS_KEY = 'safety_pattern_watch_channels_v2';
const LOCAL_BRIEFINGS_KEY = 'safety_pattern_daily_briefings_v1';

const EXPLORE_POOL_TABS: Array<{ key: 'all' | GlobalSourcePoolLabel; label: string }> = [
  { key: 'all', label: 'All Pools' },
  { key: 'Global Patents', label: 'Global Patents' },
  { key: 'Academic & Preprints', label: 'Academic & Preprints' },
  { key: 'Defence & Gov', label: 'Defence & Gov' },
  { key: 'Industry & News', label: 'Industry & News' },
];

function poolsToSourceTypes(pools: GlobalSourcePoolId[]): SourceType[] {
  const out = new Set<SourceType>();
  if (pools.includes('patents')) out.add('Patents');
  if (pools.includes('academic')) out.add('Open Journals');
  if (pools.includes('defence_gov')) {
    out.add('Public Gov Filings');
    out.add('Standards & Defence Pubs');
  }
  if (pools.includes('industry_news')) {
    out.add('Public Gov Filings');
  }
  return out.size > 0
    ? Array.from(out)
    : ['Patents', 'Open Journals', 'Public Gov Filings', 'Standards & Defence Pubs'];
}

function migrateProfileToChannels(
  profile: DailyWatchProfile | null,
  ownerId: string,
): WatchChannel[] {
  const starters = buildStarterWatchChannels(ownerId);
  if (!profile || !Array.isArray(profile.dailyCategories) || profile.dailyCategories.length === 0) {
    return starters;
  }
  const now = Date.now();
  const migrated: WatchChannel = {
    id: 'ch_primary_desk',
    ownerId,
    name: profile.organizationRole
      ? `${profile.organizationRole} Brief`
      : 'Primary MOD Daily Brief',
    organizationRole: profile.organizationRole || 'Dstl / Defence R&D Analyst',
    dailyCategories: profile.dailyCategories,
    focusKeywords: profile.focusKeywords || '',
    regionScope: profile.regionScope || 'global',
    sourceFocus: profile.sourceFocus || 'all',
    sourcePools:
      Array.isArray(profile.sourcePools) && profile.sourcePools.length > 0
        ? profile.sourcePools
        : [...ALL_GLOBAL_POOL_IDS],
    sensitivityCap: profile.sensitivityCap || 'OFFICIAL_SENSITIVE_MAX',
    autoDailyCheck: Boolean(profile.autoDailyCheck),
    lastRunDate: profile.lastRunDate || '',
    createdAtMs: now,
    updatedAtMs: profile.updatedAtMs || now,
  };
  return [migrated, starters[1]];
}

function loadInitialWatchChannels(): WatchChannel[] {
  try {
    const rawChannels = localStorage.getItem(LOCAL_WATCH_CHANNELS_KEY);
    if (rawChannels) {
      const parsed = JSON.parse(rawChannels);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((c: WatchChannel) => ({
          ...c,
          sourcePools:
            Array.isArray(c.sourcePools) && c.sourcePools.length > 0
              ? c.sourcePools
              : [...ALL_GLOBAL_POOL_IDS],
        }));
      }
    }
    const rawLegacy = localStorage.getItem(LOCAL_WATCH_PROFILE_KEY);
    if (rawLegacy) {
      const parsedLegacy = JSON.parse(rawLegacy) as DailyWatchProfile;
      return migrateProfileToChannels(parsedLegacy, 'local_draft');
    }
  } catch {
    // ignore storage errors
  }
  return buildStarterWatchChannels('local_draft');
}

function normalizeDedupKey(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export default function App({ isActive = true }: { isActive?: boolean } = {}) {
  const [activeView, setActiveView] = useState<AppView>('explore');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Search parameters (MOD-Wide Domains, <= Official Sensitive)
  const [sensitivityCap, setSensitivityCap] = useState<SensitivityCap>('OFFICIAL_SENSITIVE_MAX');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([
    RESEARCH_DOMAIN_PRESETS[0].label,
    RESEARCH_DOMAIN_PRESETS[1].label,
  ]);
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [searchSourcePools, setSearchSourcePools] = useState<GlobalSourcePoolId[]>([
    ...ALL_GLOBAL_POOL_IDS,
  ]);
  const sourceTypes = useMemo(
    () => poolsToSourceTypes(searchSourcePools),
    [searchSourcePools],
  );
  const [searchFilters, setSearchFilters] = useState<SearchFilters>({
    recencyWindow: 'any',
    regionScope: 'global',
    researchDepth: 'all',
    targetReadiness: 'all',
    mustInclude: '',
    excludeTerms: '',
  });
  const [showPrecisionControls, setShowPrecisionControls] = useState(true);
  const [query, setQuery] = useState('');
  const [lastDiscoverQuery, setLastDiscoverQuery] = useState('');

  // Discovery & Dossier State
  const [candidates, setCandidates] = useState<CandidatePattern[]>([]);
  const [candidatePoolFilter, setCandidatePoolFilter] = useState<'all' | GlobalSourcePoolLabel>(
    'all',
  );
  const [discoverPoolWarnings, setDiscoverPoolWarnings] = useState<string[]>([]);
  const [activeDossier, setActiveDossier] = useState<ResearchDossier | null>(null);
  const [savedDossiers, setSavedDossiers] = useState<ResearchDossier[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_DOSSIERS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // UI & Loading States
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [isLookingUpPatent, setIsLookingUpPatent] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoadingMoreDiscover, setIsLoadingMoreDiscover] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [isRenderingVisuals, setIsRenderingVisuals] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Dossier Inspection Controls
  const [readingLevel, setReadingLevel] = useState<ReadingLevel>('everyday');
  const [showSlideModal, setShowSlideModal] = useState(false);
  const [candidatesCollapsed, setCandidatesCollapsed] = useState(false);
  const [urlDeepenResult, setUrlDeepenResult] = useState<{ url: string; text: string } | null>(
    null,
  );
  const [deepeningUrl, setDeepeningUrl] = useState<string | null>(null);

  // Daily Briefings Multi-Channel State
  const [watchChannels, setWatchChannels] = useState<WatchChannel[]>(loadInitialWatchChannels);
  const [activeChannelId, setActiveChannelId] = useState<string>(
    () => loadInitialWatchChannels()[0]?.id || 'ch_autonomy_cuas',
  );
  const [dailyBriefings, setDailyBriefings] = useState<DailyBriefing[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_BRIEFINGS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [activeBriefingId, setActiveBriefingId] = useState<string | null>(null);
  const [isRunningDailyScrape, setIsRunningDailyScrape] = useState(false);
  const [isLoadingMoreBriefing, setIsLoadingMoreBriefing] = useState(false);
  const [isSavingChannel, setIsSavingChannel] = useState(false);
  const [briefingPoolWarnings, setBriefingPoolWarnings] = useState<string[]>([]);
  const [watchSynced, setWatchSynced] = useState(false);

  // Library Filters
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryCategoryFilter, setLibraryCategoryFilter] = useState('all');

  const viewer3DRef = useRef<Pattern3DHandle | null>(null);
  const dossierStageRef = useRef<HTMLDivElement | null>(null);
  const autoCheckedDayRef = useRef<string | null>(null);

  const parseJsonSafe = async (resp: Response) => {
    const raw = await resp.text();
    try {
      return JSON.parse(raw);
    } catch {
      throw new Error(
        resp.ok
          ? 'Server returned unexpected response format.'
          : `Request failed (HTTP ${resp.status}). Please try again.`,
      );
    }
  };

  useEffect(() => {
    void testConnection();
    const unsub = subscribeAuth(async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          const [cloudDossiers, cloudChannels, cloudProfile, cloudBriefings] = await Promise.all([
            listUserDossiers(),
            listWatchChannels(),
            loadDailyWatchProfile(),
            listDailyBriefings(),
          ]);
          if (cloudDossiers.length > 0) {
            setSavedDossiers(cloudDossiers);
          }

          let resolvedChannels: WatchChannel[];
          if (cloudChannels.length > 0) {
            resolvedChannels = cloudChannels;
          } else {
            resolvedChannels = migrateProfileToChannels(cloudProfile, nextUser.uid);
          }

          setWatchChannels(resolvedChannels);
          setActiveChannelId((prev) =>
            resolvedChannels.some((c) => c.id === prev) ? prev : resolvedChannels[0].id,
          );

          const presetLabels = RESEARCH_DOMAIN_PRESETS.map((p) => p.label);
          const extras = resolvedChannels
            .flatMap((c) => c.dailyCategories)
            .filter((cat) => !presetLabels.includes(cat));
          if (extras.length > 0) {
            setCustomCategories((prev) => Array.from(new Set([...prev, ...extras])));
          }

          if (cloudBriefings.length > 0) {
            setDailyBriefings(cloudBriefings);
            setActiveBriefingId(cloudBriefings[0].id);
          }
        } catch (err) {
          console.error('Failed to sync cloud library:', err);
        } finally {
          setWatchSynced(true);
        }
      } else {
        setWatchSynced(true);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LOCAL_DOSSIERS_KEY, JSON.stringify(savedDossiers.slice(0, 20)));
      } catch {
        // ignore
      }
    }
  }, [savedDossiers, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LOCAL_WATCH_CHANNELS_KEY, JSON.stringify(watchChannels));
      } catch {
        // ignore
      }
    }
  }, [watchChannels, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(LOCAL_BRIEFINGS_KEY, JSON.stringify(dailyBriefings.slice(0, 30)));
      } catch {
        // ignore
      }
    }
  }, [dailyBriefings, user]);

  const allCategoryNames = useMemo(
    () => [...RESEARCH_DOMAIN_PRESETS.map((c) => c.label), ...customCategories],
    [customCategories],
  );

  const toggleCategory = (label: string) => {
    setSelectedCategories((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label],
    );
  };

  const handleAddCustomCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customCategoryInput.trim();
    if (!trimmed) return;
    if (!allCategoryNames.includes(trimmed)) {
      setCustomCategories((prev) => [...prev, trimmed]);
    }
    if (!selectedCategories.includes(trimmed)) {
      setSelectedCategories((prev) => [...prev, trimmed]);
    }
    setCustomCategoryInput('');
  };

  const toggleSearchSourcePool = (poolId: GlobalSourcePoolId) => {
    setSearchSourcePools((prev) => {
      if (prev.includes(poolId)) {
        if (prev.length === 1) return prev; // keep at least 1 global pool active
        return prev.filter((p) => p !== poolId);
      }
      return [...prev, poolId];
    });
  };

  const detectedPatentIdsInQuery = useMemo(() => {
    const text = query.trim();
    if (!text) return [];
    const ids = new Set<string>();
    for (const m of text.matchAll(/patents\.google\.com\/patent\/([A-Za-z]{2}[A-Za-z0-9]+)/gi)) {
      if (m[1]) ids.add(m[1].toUpperCase());
    }
    const regex =
      /\b(US|GB|UK|EP|WO|DE|FR|JP|CN|KR|CA|AU|IT|ES|NL|SE|CH|IN|RU|BR|TW)[\s\-_/]*(\d[\d,\s\-/]{4,14}\d)(?:[\s\-]*([A-Z]\d?))?\b/gi;
    for (const m of text.matchAll(regex)) {
      const prefix = m[1].toUpperCase() === 'UK' ? 'GB' : m[1].toUpperCase();
      const digits = m[2].replace(/[^0-9]/g, '');
      const kind = (m[3] || '').toUpperCase();
      if (digits.length >= 5 && digits.length <= 13) {
        ids.add(`${prefix}${digits}${kind}`);
      }
    }
    if (ids.size === 0) {
      const bare = text.replace(/^(patent|pat\.?|no\.?|#)\s*/i, '').replace(/[,\s]/g, '');
      if (/^\d{7,11}$/.test(bare)) {
        ids.add(`US${bare}`);
      }
    }
    return Array.from(ids).slice(0, 4);
  }, [query]);

  const handleDirectPatentLookup = async (overrideQuery?: string, autoOpenDossier = false) => {
    const activeQuery = (overrideQuery ?? query).trim();
    if (!activeQuery) return;
    setErrorMessage(null);
    setSaveNotice(null);
    setDiscoverPoolWarnings([]);
    setCandidatePoolFilter('all');
    setIsLookingUpPatent(true);
    setHasSearched(true);
    setCandidatesCollapsed(false);
    setActiveView('explore');
    setLastDiscoverQuery(activeQuery);
    publishGlobalSearch(activeQuery, 'safety');

    try {
      const resp = await fetch('/api/safety/research/patent-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: activeQuery }),
      });
      const data = await parseJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(data?.error || 'Direct patent lookup failed.');
      }
      const found: CandidatePattern[] = Array.isArray(data.candidates) ? data.candidates : [];
      if (found.length === 0) {
        setErrorMessage(
          `No public patent record matched "${activeQuery}". Check the country prefix/number (e.g. US10717534B2, GB2581234, EP3456789) or run Global Search instead.`,
        );
        setCandidates([]);
        return;
      }
      setCandidates(found);
      setActiveDossier(null);
      setSaveNotice(`Found ${found.length} verified official patent record${found.length > 1 ? 's' : ''} directly from patent registries.`);
      if (autoOpenDossier && found[0]) {
        void handleAnalyzeCandidate(found[0]);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Direct patent lookup failed.');
    } finally {
      setIsLookingUpPatent(false);
    }
  };

  const handleDiscover = async (overrideQuery?: string) => {
    const activeQuery = (overrideQuery ?? query).trim();
    const effectiveCategories =
      selectedCategories.length > 0
        ? selectedCategories
        : activeQuery
          ? ['MOD-Wide Open Research']
          : [];

    if (effectiveCategories.length === 0) {
      setErrorMessage('Enter a patent number or search term, or select at least one MOD research domain.');
      return;
    }
    if (searchSourcePools.length === 0) {
      setErrorMessage('Please select at least one global internet source pool.');
      return;
    }

    const effectiveQuery = activeQuery || effectiveCategories.join(', ');
    setErrorMessage(null);
    setSaveNotice(null);
    setDiscoverPoolWarnings([]);
    setCandidatePoolFilter('all');
    setIsDiscovering(true);
    setHasSearched(true);
    setCandidatesCollapsed(false);
    setActiveView('explore');
    setLastDiscoverQuery(effectiveQuery);
    if (activeQuery) publishGlobalSearch(activeQuery, 'safety');

    try {
      const resp = await fetch('/api/safety/research/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: effectiveQuery,
          categories: effectiveCategories,
          sourceTypes,
          sourcePools: searchSourcePools,
          sensitivityCap,
          filters: searchFilters,
          isLoadMore: false,
        }),
      });
      const data = await parseJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(data?.error || 'Global search discovery failed.');
      }
      const returned: CandidatePattern[] = data.candidates ?? [];
      setCandidates(returned);
      setDiscoverPoolWarnings(Array.isArray(data.poolWarnings) ? data.poolWarnings : []);
      setActiveDossier(null);
      if (Array.isArray(data.directPatentMatches) && data.directPatentMatches.length > 0) {
        setSaveNotice(
          `Direct patent match found (${data.directPatentMatches.join(', ')}) — pinned at #1 alongside ${Math.max(0, returned.length - data.directPatentMatches.length)} related global outcomes.`,
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Search request failed.');
    } finally {
      setIsDiscovering(false);
    }
  };

  const directLookupRef = useRef(handleDirectPatentLookup);
  directLookupRef.current = handleDirectPatentLookup;
  const discoverRef = useRef(handleDiscover);
  discoverRef.current = handleDiscover;

  useEffect(() => {
    const applyHandoff = (payload: WorkspaceHandoffPayload) => {
      if (payload.targetWorkspace !== 'safety') return;
      if (payload.patentId && looksLikePatentId(payload.patentId)) {
        setQuery(payload.patentId);
        void directLookupRef.current(payload.patentId, true);
      } else if (payload.title) {
        setQuery(payload.title);
        void discoverRef.current(payload.title);
      }
    };
    const pending = consumePendingWorkspaceHandoff('safety');
    if (pending) {
      applyHandoff(pending);
    }
    return subscribeWorkspaceHandoff(applyHandoff);
  }, []);

  useWorkspaceGlobalSearch('safety', isActive, (syncedQuery) => {
    setQuery(syncedQuery);
    if (looksLikePatentId(syncedQuery)) {
      void directLookupRef.current(syncedQuery, false);
    } else {
      void discoverRef.current(syncedQuery);
    }
  });

  const handleLoadMoreDiscover = async () => {
    if (isDiscovering || isLoadingMoreDiscover || candidates.length === 0) return;
    setErrorMessage(null);
    setIsLoadingMoreDiscover(true);

    try {
      const excludeTitles = candidates.map((c) => c.plainTitle);
      const excludeUrls = Array.from(
        new Set(
          candidates.flatMap((c) => (c.citations ?? []).map((ci) => ci.url).filter(Boolean)),
        ),
      );

      const resp = await fetch('/api/safety/research/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: lastDiscoverQuery || query.trim() || selectedCategories.join(', '),
          categories: selectedCategories,
          sourceTypes,
          sourcePools: searchSourcePools,
          sensitivityCap,
          filters: searchFilters,
          excludeTitles,
          excludeUrls,
          isLoadMore: true,
        }),
      });
      const data = await parseJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not load more global results.');
      }

      const incoming: CandidatePattern[] = Array.isArray(data.candidates) ? data.candidates : [];
      const existingKeys = new Set(candidates.map((c) => normalizeDedupKey(c.plainTitle)));
      const uniqueNew = incoming.filter((c) => {
        const key = normalizeDedupKey(c.plainTitle);
        if (!key || existingKeys.has(key)) return false;
        existingKeys.add(key);
        return true;
      });

      setCandidates((prev) => [...prev, ...uniqueNew]);
      if (Array.isArray(data.poolWarnings) && data.poolWarnings.length > 0) {
        setDiscoverPoolWarnings(data.poolWarnings);
      }
      if (uniqueNew.length > 0) {
        setSaveNotice(`Loaded ${uniqueNew.length} additional global results.`);
      } else {
        setSaveNotice('Global pools returned no further distinct results for this query.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to load more global results.');
    } finally {
      setIsLoadingMoreDiscover(false);
    }
  };

  const candidatePoolCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: candidates.length,
      'Global Patents': 0,
      'Academic & Preprints': 0,
      'Defence & Gov': 0,
      'Industry & News': 0,
    };
    for (const c of candidates) {
      const label = c.sourcePool || 'Industry & News';
      counts[label] = (counts[label] || 0) + 1;
    }
    return counts;
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    if (candidatePoolFilter === 'all') return candidates;
    return candidates.filter((c) => (c.sourcePool || 'Industry & News') === candidatePoolFilter);
  }, [candidates, candidatePoolFilter]);

  const handleAnalyzeCandidate = async (candidate: CandidatePattern) => {
    setErrorMessage(null);
    setSaveNotice(null);
    setUrlDeepenResult(null);
    setAnalyzingId(candidate.id);
    setIsRenderingVisuals(false);
    setTimeout(() => {
      dossierStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);

    try {
      const resp = await fetch('/api/safety/research/analyze-core', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidate,
          query: query.trim() || candidate.plainTitle,
          categories: selectedCategories,
          sourceTypes,
          sensitivityCap,
          filters: searchFilters,
        }),
      });
      const data = await parseJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(data?.error || 'Deep pattern analysis failed.');
      }

      const dossierId = `dos_${Date.now()}`;
      const baseDossier: ResearchDossier = {
        id: dossierId,
        ownerId: user?.uid || 'local_draft',
        query: query.trim() || candidate.plainTitle,
        sensitivityCap,
        categories: selectedCategories,
        sourceTypes,
        plainTitle: data.plainTitle || candidate.plainTitle,
        everydayAnalogy: data.everydayAnalogy || candidate.everydayAnalogy,
        plainSummary: data.plainSummary || '',
        makerSummary: data.makerSummary || '',
        deepResearchSummary: data.deepResearchSummary || '',
        plainSteps: data.plainSteps ?? [],
        equations: data.equations ?? [],
        patentStatus: data.patentStatus ?? candidate.patentStatus,
        verifiedPatentIds: data.verifiedPatentIds ?? candidate.verifiedPatentIds ?? [],
        originalPatentDrawings: data.originalPatentDrawings ?? [],
        patentImprovements: data.patentImprovements ?? [],
        verifiedFacts: data.verifiedFacts ?? [],
        missingPieces: data.missingPieces ?? [],
        crossReferences: data.crossReferences ?? [],
        citations: data.citations ?? candidate.citations ?? [],
        blueprint3d: {
          modelFidelity: 'conceptual',
          modelDisclaimer: 'Building 3D assembly from grounded research findings...',
          parts: [],
          flowPaths: [],
        },
        slideDrafts: data.slideDrafts ?? [],
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };

      setActiveDossier(baseDossier);
      setCandidatesCollapsed(true);
      setReadingLevel('everyday');
      setAnalyzingId(null);
      setIsRenderingVisuals(true);
      setTimeout(() => {
        dossierStageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);

      const primaryDoc = Array.isArray(data.originalPatentDrawings)
        ? data.originalPatentDrawings.find((d: any) => Array.isArray(d?.sheets) && d.sheets.length > 0)
        : null;
      const initialSheetUrls: string[] = primaryDoc
        ? primaryDoc.sheets.slice(0, 3).map((s: any) => s.imageUrl).filter(Boolean)
        : [];
      const initialFocusLabel = primaryDoc
        ? `${primaryDoc.patentId} · Sheet${initialSheetUrls.length > 1 ? `s 1–${initialSheetUrls.length}` : ' 1'} (Vision-Matched)`
        : '';

      try {
        const visResp = await fetch('/api/safety/research/render-visuals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            candidate,
            groundedNotes: data.groundedNotes || data.plainSummary || '',
            missingPieces: data.missingPieces ?? [],
            equations: data.equations ?? [],
            patentSheetUrls: initialSheetUrls,
            focusSheetLabel: initialFocusLabel,
          }),
        });
        const visData = await parseJsonSafe(visResp);
        if (!visResp.ok) {
          throw new Error(visData?.error || '3D model rendering failed.');
        }
        setActiveDossier((prev) =>
          prev && prev.id === dossierId
            ? {
                ...prev,
                blueprint3d: visData.blueprint3d ?? prev.blueprint3d,
                updatedAtMs: Date.now(),
              }
            : prev,
        );
      } catch (visErr) {
        setErrorMessage(
          visErr instanceof Error
            ? visErr.message
            : '3D model generation encountered an error.',
        );
      } finally {
        setIsRenderingVisuals(false);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Pattern analysis failed.');
      setAnalyzingId(null);
      setIsRenderingVisuals(false);
    }
  };

  const handleRebuild3dFromSheet = async (sheetUrls: string[], focusSheetLabel: string) => {
    if (!activeDossier || isRenderingVisuals) return;
    setErrorMessage(null);
    setSaveNotice(null);
    setIsRenderingVisuals(true);
    const targetDossierId = activeDossier.id;
    try {
      const visResp = await fetch('/api/safety/research/render-visuals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidate: {
            plainTitle: activeDossier.plainTitle,
            oneLineHook: activeDossier.plainSummary.slice(0, 220),
            everydayAnalogy: activeDossier.everydayAnalogy,
          },
          groundedNotes: `${activeDossier.plainSummary}\n\n${activeDossier.makerSummary}\n\n${activeDossier.deepResearchSummary}`,
          missingPieces: activeDossier.missingPieces ?? [],
          equations: activeDossier.equations ?? [],
          patentSheetUrls: sheetUrls,
          focusSheetLabel,
        }),
      });
      const visData = await parseJsonSafe(visResp);
      if (!visResp.ok) {
        throw new Error(visData?.error || '3D reconstruction from patent sheet failed.');
      }
      setActiveDossier((prev) =>
        prev && prev.id === targetDossierId
          ? {
              ...prev,
              blueprint3d: visData.blueprint3d ?? prev.blueprint3d,
              updatedAtMs: Date.now(),
            }
          : prev,
      );
      setSaveNotice(`Rebuilt 3D CAD assembly matched to ${focusSheetLabel}.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : '3D reconstruction from patent sheet failed.',
      );
    } finally {
      setIsRenderingVisuals(false);
    }
  };

  const handleSaveDossier = async () => {
    if (!activeDossier) return;
    setIsSaving(true);
    setErrorMessage(null);
    setSaveNotice(null);

    try {
      const updated = { ...activeDossier, updatedAtMs: Date.now() };
      if (user) {
        await saveDossierToCloud({ ...updated, ownerId: user.uid });
        const refreshed = await listUserDossiers();
        setSavedDossiers(refreshed);
        setSaveNotice('Saved to your cloud library.');
      } else {
        setSavedDossiers((prev) => {
          const without = prev.filter((d) => d.id !== updated.id);
          return [updated, ...without];
        });
        setSaveNotice('Saved locally in this browser. Sign in with Google anytime to sync to cloud.');
      }
      setActiveDossier(updated);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save dossier.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeepenUrl = async (url: string) => {
    setDeepeningUrl(url);
    setErrorMessage(null);
    try {
      const resp = await fetch('/api/safety/research/deepen-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url,
          question: `What does this source confirm about ${activeDossier?.plainTitle || 'this safety mechanism'}, and what parameters appear omitted?`,
        }),
      });
      const data = await parseJsonSafe(resp);
      if (!resp.ok) throw new Error(data?.error || 'URL inspection failed.');
      setUrlDeepenResult({ url, text: data.analysis });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not inspect URL.');
    } finally {
      setDeepeningUrl(null);
    }
  };

  const handleDeleteDossier = async (id: string) => {
    try {
      if (user) {
        await deleteCloudDossier(id);
      }
      setSavedDossiers((prev) => prev.filter((d) => d.id !== id));
      if (activeDossier?.id === id) {
        setActiveDossier(null);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not delete dossier.');
    }
  };

  const filteredLibrary = useMemo(() => {
    return savedDossiers.filter((d) => {
      const matchesText =
        !librarySearch.trim() ||
        d.plainTitle.toLowerCase().includes(librarySearch.toLowerCase()) ||
        d.everydayAnalogy.toLowerCase().includes(librarySearch.toLowerCase());
      const matchesCat =
        libraryCategoryFilter === 'all' || d.categories.includes(libraryCategoryFilter);
      return matchesText && matchesCat;
    });
  }, [savedDossiers, librarySearch, libraryCategoryFilter]);

  const allGapEntries = useMemo(() => {
    const combined = [...savedDossiers];
    if (activeDossier && !combined.some((d) => d.id === activeDossier.id)) {
      combined.unshift(activeDossier);
    }
    return combined.flatMap((d) =>
      (d.missingPieces ?? []).map((gap) => ({
        dossierId: d.id,
        dossierTitle: d.plainTitle,
        categories: d.categories,
        ...gap,
      })),
    );
  }, [savedDossiers, activeDossier]);

  const monitoredGaps = useMemo(
    () =>
      allGapEntries.map((g) => ({
        patternTitle: g.dossierTitle,
        missingPieceTitle: g.title,
        whatIsMissing: g.whatIsMissing,
        blockerType: g.blockerType,
      })),
    [allGapEntries],
  );

  const handleCreateChannel = (): string => {
    const now = Date.now();
    const newChannel: WatchChannel = {
      id: `ch_${now}`,
      ownerId: user?.uid || 'local_draft',
      name: `New MOD Briefing Channel ${watchChannels.length + 1}`,
      organizationRole: 'Dstl / Defence R&D Analyst',
      dailyCategories: [RESEARCH_DOMAIN_PRESETS[0].label],
      focusKeywords: '',
      regionScope: 'global',
      sourceFocus: 'all',
      sourcePools: [...ALL_GLOBAL_POOL_IDS],
      sensitivityCap: 'OFFICIAL_SENSITIVE_MAX',
      autoDailyCheck: false,
      lastRunDate: '',
      createdAtMs: now,
      updatedAtMs: now,
    };
    setWatchChannels((prev) => [newChannel, ...prev]);
    setActiveChannelId(newChannel.id);
    setActiveBriefingId(null);
    setBriefingPoolWarnings([]);
    return newChannel.id;
  };

  const handleUpdateChannel = (channelId: string, patch: Partial<WatchChannel>) => {
    setWatchChannels((prev) =>
      prev.map((c) => (c.id === channelId ? { ...c, ...patch, updatedAtMs: Date.now() } : c)),
    );
  };

  const handleSaveChannel = async (channelId: string) => {
    const channel = watchChannels.find((c) => c.id === channelId);
    if (!channel) return;
    if (channel.dailyCategories.length === 0) {
      setErrorMessage('Select at least one MOD domain for this briefing channel.');
      return;
    }
    setIsSavingChannel(true);
    setErrorMessage(null);
    setSaveNotice(null);
    try {
      const updated: WatchChannel = {
        ...channel,
        name: channel.name.trim() || 'MOD Daily Briefing Channel',
        ownerId: user?.uid || 'local_draft',
        sourcePools:
          channel.sourcePools && channel.sourcePools.length > 0
            ? channel.sourcePools
            : [...ALL_GLOBAL_POOL_IDS],
        updatedAtMs: Date.now(),
      };
      setWatchChannels((prev) => prev.map((c) => (c.id === channelId ? updated : c)));
      if (user) {
        await saveWatchChannel(updated);
        setSaveNotice(`Saved "${updated.name}" to your account.`);
      } else {
        setSaveNotice(`Saved "${updated.name}" in this browser.`);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save briefing channel.');
    } finally {
      setIsSavingChannel(false);
    }
  };

  const handleDeleteChannel = async (channelId: string) => {
    if (watchChannels.length <= 1) return;
    try {
      if (user) {
        await deleteWatchChannel(channelId);
      }
      const remaining = watchChannels.filter((c) => c.id !== channelId);
      setWatchChannels(remaining);
      if (activeChannelId === channelId && remaining[0]) {
        setActiveChannelId(remaining[0].id);
        setActiveBriefingId(null);
      }
      setSaveNotice('Briefing channel removed.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not delete briefing channel.');
    }
  };

  const handleRunChannelSweep = async (channelId: string, silentAuto = false) => {
    const channel = watchChannels.find((c) => c.id === channelId);
    if (!channel || channel.dailyCategories.length === 0 || isRunningDailyScrape) return;

    if (!silentAuto) {
      setErrorMessage(null);
      setSaveNotice(null);
      setBriefingPoolWarnings([]);
    }
    setIsRunningDailyScrape(true);

    const poolsToUse =
      channel.sourcePools && channel.sourcePools.length > 0
        ? channel.sourcePools
        : [...ALL_GLOBAL_POOL_IDS];

    try {
      const resp = await fetch('/api/safety/research/daily-briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: channel.id,
          channelName: channel.name,
          dailyCategories: channel.dailyCategories,
          organizationRole: channel.organizationRole,
          focusKeywords: channel.focusKeywords,
          regionScope: channel.regionScope || 'global',
          sourceFocus: channel.sourceFocus || 'all',
          sourcePools: poolsToUse,
          sensitivityCap: channel.sensitivityCap,
          gappedPatterns: monitoredGaps.slice(0, 10),
          isLoadMore: false,
        }),
      });
      const data = await parseJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(data?.error || 'Global daily sweep failed.');
      }

      const todayIso = data.runDate || new Date().toISOString().slice(0, 10);
      const newBriefing: DailyBriefing = {
        id: `brief_${Date.now()}`,
        ownerId: user?.uid || 'local_draft',
        channelId: channel.id,
        channelName: channel.name,
        runDate: todayIso,
        organizationRole: data.organizationRole || channel.organizationRole,
        categoriesSearched: data.categoriesSearched ?? channel.dailyCategories,
        sourcePoolsUsed: data.sourcePoolsUsed ?? poolsToUse,
        poolCoverageCounts: data.poolCoverageCounts ?? {},
        sensitivityCap: data.sensitivityCap || channel.sensitivityCap,
        executiveBrief: data.executiveBrief || '',
        gapFillAlerts: data.gapFillAlerts ?? [],
        newDevelopments: data.newDevelopments ?? [],
        citations: data.citations ?? [],
        createdAtMs: Date.now(),
      };

      const updatedChannel: WatchChannel = {
        ...channel,
        ownerId: user?.uid || 'local_draft',
        lastRunDate: todayIso,
        updatedAtMs: Date.now(),
      };

      setDailyBriefings((prev) => [newBriefing, ...prev.slice(0, 29)]);
      setActiveChannelId(channel.id);
      setActiveBriefingId(newBriefing.id);
      setWatchChannels((prev) => prev.map((c) => (c.id === channel.id ? updatedChannel : c)));
      setBriefingPoolWarnings(Array.isArray(data.poolWarnings) ? data.poolWarnings : []);

      if (user) {
        await Promise.all([
          saveDailyBriefingToCloud(newBriefing),
          saveWatchChannel(updatedChannel),
        ]);
      }

      if (!silentAuto) {
        setSaveNotice(
          `Global sweep for "${channel.name}" found ${newBriefing.newDevelopments.length} outcomes across ${poolsToUse.length} pools.`,
        );
      }
    } catch (err) {
      if (!silentAuto) {
        setErrorMessage(err instanceof Error ? err.message : 'Global daily sweep failed.');
      }
    } finally {
      setIsRunningDailyScrape(false);
    }
  };

  const handleLoadMoreBriefing = async (briefingId: string) => {
    const targetBriefing = dailyBriefings.find((b) => b.id === briefingId);
    if (!targetBriefing || isLoadingMoreBriefing || isRunningDailyScrape) return;

    const channel =
      watchChannels.find((c) => c.id === targetBriefing.channelId) ??
      watchChannels.find((c) => c.id === activeChannelId) ??
      watchChannels[0];
    if (!channel) return;

    setErrorMessage(null);
    setIsLoadingMoreBriefing(true);

    const poolsToUse =
      targetBriefing.sourcePoolsUsed?.length
        ? targetBriefing.sourcePoolsUsed
        : channel.sourcePools?.length
          ? channel.sourcePools
          : [...ALL_GLOBAL_POOL_IDS];

    try {
      const excludeTitles = targetBriefing.newDevelopments.map((d) => d.plainTitle);
      const excludeUrls = Array.from(
        new Set([
          ...targetBriefing.newDevelopments.map((d) => d.sourceUrl).filter(Boolean),
          ...(targetBriefing.citations ?? []).map((c) => c.url).filter(Boolean),
        ]),
      );

      const resp = await fetch('/api/safety/research/daily-briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channelId: channel.id,
          channelName: channel.name,
          dailyCategories: targetBriefing.categoriesSearched?.length
            ? targetBriefing.categoriesSearched
            : channel.dailyCategories,
          organizationRole: targetBriefing.organizationRole || channel.organizationRole,
          focusKeywords: channel.focusKeywords,
          regionScope: channel.regionScope || 'global',
          sourceFocus: channel.sourceFocus || 'all',
          sourcePools: poolsToUse,
          sensitivityCap: targetBriefing.sensitivityCap || channel.sensitivityCap,
          gappedPatterns: monitoredGaps.slice(0, 10),
          excludeTitles,
          excludeUrls,
          isLoadMore: true,
        }),
      });
      const data = await parseJsonSafe(resp);
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not load additional global briefing findings.');
      }

      const incomingDevs = Array.isArray(data.newDevelopments) ? data.newDevelopments : [];
      const existingTitleKeys = new Set(
        targetBriefing.newDevelopments.map((d) => normalizeDedupKey(d.plainTitle)),
      );
      const uniqueDevs = incomingDevs.filter((d: { plainTitle: string }) => {
        const key = normalizeDedupKey(d.plainTitle);
        if (!key || existingTitleKeys.has(key)) return false;
        existingTitleKeys.add(key);
        return true;
      });

      const mergedDevelopments = [...targetBriefing.newDevelopments, ...uniqueDevs].slice(0, 40);

      const existingCitUrls = new Set((targetBriefing.citations ?? []).map((c) => c.url));
      const incomingCits = Array.isArray(data.citations) ? data.citations : [];
      const uniqueCits = incomingCits.filter((c: { url: string }) => {
        if (!c?.url || existingCitUrls.has(c.url)) return false;
        existingCitUrls.add(c.url);
        return true;
      });
      const mergedCitations = [...(targetBriefing.citations ?? []), ...uniqueCits].slice(0, 60);

      const nextCoverage: Record<string, number> = {
        'Global Patents': 0,
        'Academic & Preprints': 0,
        'Defence & Gov': 0,
        'Industry & News': 0,
      };
      for (const dev of mergedDevelopments) {
        const lbl = dev.sourcePool || 'Industry & News';
        nextCoverage[lbl] = (nextCoverage[lbl] || 0) + 1;
      }

      const updatedBriefing: DailyBriefing = {
        ...targetBriefing,
        channelId: targetBriefing.channelId || channel.id,
        channelName: targetBriefing.channelName || channel.name,
        sourcePoolsUsed: poolsToUse,
        poolCoverageCounts: nextCoverage,
        newDevelopments: mergedDevelopments,
        citations: mergedCitations,
      };

      setDailyBriefings((prev) =>
        prev.map((b) => (b.id === updatedBriefing.id ? updatedBriefing : b)),
      );
      if (Array.isArray(data.poolWarnings) && data.poolWarnings.length > 0) {
        setBriefingPoolWarnings(data.poolWarnings);
      }

      if (user) {
        await saveDailyBriefingToCloud(updatedBriefing);
      }

      if (uniqueDevs.length > 0) {
        setSaveNotice(
          `Added ${uniqueDevs.length} more global findings (${mergedDevelopments.length} total in this briefing).`,
        );
      } else {
        setSaveNotice('No additional distinct global findings were returned for this channel.');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load more global briefing findings.',
      );
    } finally {
      setIsLoadingMoreBriefing(false);
    }
  };

  const handleDeleteBriefing = async (briefingId: string) => {
    try {
      if (user) {
        await deleteCloudDailyBriefing(briefingId);
      }
      setDailyBriefings((prev) => prev.filter((b) => b.id !== briefingId));
      if (activeBriefingId === briefingId) {
        setActiveBriefingId(null);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not delete daily briefing.');
    }
  };

  // Automatic once-per-day sweep for the first auto-enabled channel due today
  useEffect(() => {
    if (!authReady || !watchSynced) return;
    const todayIso = new Date().toISOString().slice(0, 10);
    if (autoCheckedDayRef.current === todayIso) return;
    const dueChannel = watchChannels.find(
      (c) => c.autoDailyCheck && c.dailyCategories.length > 0 && c.lastRunDate !== todayIso,
    );
    if (!dueChannel) return;
    autoCheckedDayRef.current = todayIso;
    void handleRunChannelSweep(dueChannel.id, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, watchSynced, watchChannels]);

  const quickExamples = MOD_QUICK_EXAMPLES;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeView={activeView}
        onNavigate={setActiveView}
        user={user}
        authReady={authReady}
        onSignIn={() => {
          void signInWithGoogle().catch((e) =>
            setErrorMessage(e instanceof Error ? e.message : 'Google Sign-In cancelled.'),
          );
        }}
        onSignOut={() => {
          void signOutUser();
        }}
      />

      {errorMessage && (
        <div className="bg-rose-50 border-b border-rose-200 px-6 py-2.5 text-xs text-rose-800 flex items-center justify-between gap-4">
          <div className="max-w-[1440px] mx-auto w-full flex items-center justify-between gap-4">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="font-semibold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {saveNotice && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2.5 text-xs text-emerald-800">
          <div className="max-w-[1440px] mx-auto w-full flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saveNotice}
            </span>
            <button
              type="button"
              onClick={() => setSaveNotice(null)}
              className="font-semibold underline cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {activeView === 'explore' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Control Rail */}
            <aside className="lg:col-span-4 xl:col-span-3 space-y-5 bg-white border border-slate-200 rounded-xl p-5">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <ShieldCheck className="h-4 w-4 text-blue-600" />
                  <span>Sensitivity Ceiling</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Strictly capped at Official Sensitive open records—never classified or restricted material.
                </p>
                <div className="grid grid-cols-1 gap-1.5 mt-2.5">
                  <button
                    type="button"
                    onClick={() => setSensitivityCap('PUBLIC_UNCLASSIFIED')}
                    className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                      sensitivityCap === 'PUBLIC_UNCLASSIFIED'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-medium'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Public / Unclassified Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setSensitivityCap('OFFICIAL_SENSITIVE_MAX')}
                    className={`text-left px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                      sensitivityCap === 'OFFICIAL_SENSITIVE_MAX'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-medium'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Up to Official Sensitive (Public Releases)
                  </button>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900">
                    MOD Research Domains
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCategories(
                        selectedCategories.length === allCategoryNames.length
                          ? [allCategoryNames[0]]
                          : allCategoryNames,
                      )
                    }
                    className="text-[11px] font-medium text-blue-600 hover:underline cursor-pointer"
                  >
                    {selectedCategories.length === allCategoryNames.length ? 'Reset' : 'Select All'}
                  </button>
                </div>
                <div className="mt-2.5 space-y-2 max-h-72 overflow-y-auto pr-1">
                  {allCategoryNames.map((catName) => {
                    const preset = RESEARCH_DOMAIN_PRESETS.find((p) => p.label === catName);
                    const checked = selectedCategories.includes(catName);
                    return (
                      <label
                        key={catName}
                        className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'border-blue-500 bg-blue-50/40 text-slate-900'
                            : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCategory(catName)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        <div className="leading-snug">
                          <div className="font-medium">{catName}</div>
                          {preset && (
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {preset.shortDesc}
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>

                <form onSubmit={handleAddCustomCategory} className="mt-2.5 flex gap-1.5">
                  <input
                    type="text"
                    value={customCategoryInput}
                    onChange={(e) => setCustomCategoryInput(e.target.value)}
                    placeholder="Add any custom MOD domain..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 cursor-pointer shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </form>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Globe className="h-3.5 w-3.5 text-blue-600" />
                    <span>Global Internet Source Pools</span>
                  </h3>
                  <span className="font-mono text-[11px] text-slate-500">
                    {searchSourcePools.length}/4
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  Searched in parallel to return 12–20 global outcomes per sweep.
                </p>
                <div className="flex flex-col gap-1.5 pt-0.5">
                  {GLOBAL_SOURCE_POOLS.map((pool) => {
                    const checked = searchSourcePools.includes(pool.id);
                    return (
                      <label
                        key={pool.id}
                        className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'border-blue-500 bg-blue-50/40 text-slate-900'
                            : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSearchSourcePool(pool.id)}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        <div className="leading-snug">
                          <div className="font-medium">{pool.label}</div>
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            {pool.shortDesc}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Precision Search Controls */}
              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowPrecisionControls((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-slate-900 cursor-pointer"
                >
                  <span>Precision Search Filters</span>
                  <span className="text-[11px] font-medium text-blue-600">
                    {showPrecisionControls ? 'Hide' : 'Expand'}
                  </span>
                </button>

                {showPrecisionControls && (
                  <div className="space-y-2.5 pt-1">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">
                        Geographic / Registry Scope
                      </label>
                      <select
                        value={searchFilters.regionScope}
                        onChange={(e) =>
                          setSearchFilters((prev) => ({
                            ...prev,
                            regionScope: e.target.value as RegionScope,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      >
                        {REGION_SCOPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-600">
                          Recency
                        </label>
                        <select
                          value={searchFilters.recencyWindow}
                          onChange={(e) =>
                            setSearchFilters((prev) => ({
                              ...prev,
                              recencyWindow: e.target.value as RecencyWindow,
                            }))
                          }
                          className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                        >
                          {RECENCY_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-600">
                          Evidence Depth
                        </label>
                        <select
                          value={searchFilters.researchDepth}
                          onChange={(e) =>
                            setSearchFilters((prev) => ({
                              ...prev,
                              researchDepth: e.target.value as ResearchDepth,
                            }))
                          }
                          className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                        >
                          {SOURCE_DEPTH_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600">
                        Technology Readiness Stage
                      </label>
                      <select
                        value={searchFilters.targetReadiness}
                        onChange={(e) =>
                          setSearchFilters((prev) => ({
                            ...prev,
                            targetReadiness: e.target.value as TargetReadiness,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                      >
                        {READINESS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={searchFilters.mustInclude}
                        onChange={(e) =>
                          setSearchFilters((prev) => ({ ...prev, mustInclude: e.target.value }))
                        }
                        placeholder="Must include..."
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                      />
                      <input
                        type="text"
                        value={searchFilters.excludeTerms}
                        onChange={(e) =>
                          setSearchFilters((prev) => ({ ...prev, excludeTerms: e.target.value }))
                        }
                        placeholder="Exclude terms..."
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2.5">
                <label className="block text-xs font-semibold text-slate-900">
                  Patent Number, Keyword, or Technical Problem
                </label>
                <textarea
                  rows={2}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleDiscover();
                    }
                  }}
                  placeholder="e.g., US10717534B2, GB2581234, EP3456789, passive RF counter-UAS..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => void handleDiscover()}
                  disabled={isDiscovering || isLookingUpPatent}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isDiscovering ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Sweeping {searchSourcePools.length} Global Pools...</span>
                    </>
                  ) : (
                    <>
                      <Search className="h-3.5 w-3.5" />
                      <span>Run Deep Global Sweep</span>
                    </>
                  )}
                </button>
              </div>
            </aside>

            {/* Right Main Workspace Stage */}
            <section className="lg:col-span-8 xl:col-span-9 space-y-6">
              {/* Prominent Universal Search & Direct Patent Number Lookup Bar */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleDiscover();
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search any patent number (US10717534B2, GB2581234, EP3456789, WO...), standard, or topic..."
                      className="w-full pl-10 pr-8 py-2.5 text-sm border border-slate-300 rounded-lg bg-slate-50/60 focus:bg-white focus:outline-none focus:border-blue-600 transition-colors"
                    />
                    {query && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuery('');
                          setHasSearched(false);
                        }}
                        title="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-semibold px-1 cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={isDiscovering || isLookingUpPatent}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {isDiscovering ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Searching...</span>
                        </>
                      ) : (
                        <>
                          <Search className="h-4 w-4" />
                          <span>Search</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {detectedPatentIdsInQuery.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-50/70 border border-blue-200 text-xs">
                    <div className="text-blue-900">
                      <span className="font-semibold">Patent number detected:</span>{' '}
                      <span className="font-mono font-bold">
                        {detectedPatentIdsInQuery.join(', ')}
                      </span>{' '}
                      — press Enter for exact match + related global findings, or jump straight to the patent:
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isLookingUpPatent || isDiscovering}
                        onClick={() => void handleDirectPatentLookup(query, false)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-blue-300 text-blue-800 font-semibold hover:bg-blue-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {isLookingUpPatent ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileText className="h-3.5 w-3.5" />
                        )}
                        <span>Instant Patent Lookup</span>
                      </button>
                      <button
                        type="button"
                        disabled={isLookingUpPatent || isDiscovering}
                        onClick={() => void handleDirectPatentLookup(query, true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <span>Open Patent Dossier</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Zero State (Before First Search) */}
              {!isDiscovering && !isLookingUpPatent && candidates.length === 0 && !activeDossier && !hasSearched && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
                  <div className="max-w-2xl space-y-2">
                    <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                      Turn MOD research, patents, and equations into plain-language 3D dossiers
                    </h1>
                    <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                      Search by exact patent number (US, GB, EP, WO) or any technical topic across autonomy,
                      resilient PNT, survivability, materials, logistics, and cyber resilience (capped strictly
                      at Official Sensitive open releases).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
                    <div className="space-y-1">
                      <div className="font-mono text-xs text-blue-600 font-semibold">01. DIRECT &amp; GLOBAL SEARCH</div>
                      <h3 className="text-sm font-semibold text-slate-900">Patent Numbers &amp; MOD Discovery</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Look up exact patent IDs (US, GB, EP, WO) instantly or sweep 4 global pools for patents, DEF STAN/STANAG standards, and academic papers.
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="font-mono text-xs text-blue-600 font-semibold">02. PATENT PLATES &amp; 3D</div>
                      <h3 className="text-sm font-semibold text-slate-900">Original Drawings &amp; 3D Studio</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Displays the original official patent drawing sheets alongside a vision-matched parametric 3D CAD studio and a .PPTX deck.
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="font-mono text-xs text-blue-600 font-semibold">03. GAPS &amp; DAILY BRIEF</div>
                      <h3 className="text-sm font-semibold text-slate-900">Missing-Piece &amp; Daily Watch</h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Logs withheld constants and feeds them into Daily Briefings so agents sweep for updates automatically overnight.
                      </p>
                    </div>
                  </div>

                  <div className="pt-2">
                    <div className="text-xs font-medium text-slate-500 mb-2">
                      Try an MOD-wide research search or patent number:
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {quickExamples.map((ex) => (
                        <button
                          key={ex}
                          type="button"
                          onClick={() => {
                            setQuery(ex);
                            void handleDiscover(ex);
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                        >
                          {ex}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Explicit Empty Results Card (Never silently snap back to welcome state!) */}
              {!isDiscovering && !isLookingUpPatent && candidates.length === 0 && !activeDossier && hasSearched && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-center">
                  <div className="text-sm font-semibold text-slate-900">
                    No matching public outcomes found for &ldquo;{lastDiscoverQuery || query}&rdquo;
                  </div>
                  <p className="text-xs text-slate-600 max-w-lg mx-auto">
                    If you searched a patent number, double-check the country code and digits (for example{' '}
                    <span className="font-mono">US10717534B2</span>, <span className="font-mono">GB2581234</span>, or{' '}
                    <span className="font-mono">EP3456789A1</span>). For broader topics, try clearing precision filters and retrying.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchFilters({
                          recencyWindow: 'any',
                          regionScope: 'global',
                          researchDepth: 'all',
                          targetReadiness: 'all',
                          mustInclude: '',
                          excludeTerms: '',
                        });
                        void handleDiscover();
                      }}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
                    >
                      Reset Filters &amp; Search Again
                    </button>
                    <button
                      type="button"
                      onClick={() => setHasSearched(false)}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                    >
                      Back to Start
                    </button>
                  </div>
                </div>
              )}

              {/* Loading Discovery Skeleton */}
              {(isDiscovering || isLookingUpPatent) && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                    <span>
                      {isLookingUpPatent
                        ? `Fetching exact official patent record for "${lastDiscoverQuery || query}"...`
                        : `Sweeping ${searchSourcePools.length} global internet pools in parallel for "${lastDiscoverQuery || query}"...`}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <div
                        key={i}
                        className="h-36 rounded-lg border border-slate-200 bg-slate-50 animate-pulse"
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Stage 1 Candidate Results */}
              {!isDiscovering && !isLookingUpPatent && candidates.length > 0 && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 tabular-nums">
                        Global Research Outcomes ({filteredCandidates.length}
                        {filteredCandidates.length !== candidates.length
                          ? ` of ${candidates.length}`
                          : ''}
                        )
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Pick any outcome to inspect original patent drawings, 3D CAD/math viewport,
                        and PowerPoint deck.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {activeDossier && (
                        <button
                          type="button"
                          onClick={() => setCandidatesCollapsed((v) => !v)}
                          className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                        >
                          {candidatesCollapsed
                            ? `Show All Outcomes (${candidates.length})`
                            : 'Collapse Outcomes'}
                        </button>
                      )}
                    </div>
                  </div>

                  {discoverPoolWarnings.length > 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Partial pool notice:</strong> {discoverPoolWarnings.join(' · ')}
                      </span>
                    </div>
                  )}

                  {!candidatesCollapsed && (
                    <>
                      {/* Interactive Global Source Pool Filter Tabs */}
                      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full">
                        {EXPLORE_POOL_TABS.map((tab) => {
                          const isActive = candidatePoolFilter === tab.key;
                          const count = candidatePoolCounts[tab.key] ?? 0;
                          return (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() => setCandidatePoolFilter(tab.key)}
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

                      {filteredCandidates.length === 0 ? (
                        <div className="bg-white border border-slate-200 rounded-xl p-6 text-xs text-slate-500">
                          No outcomes in this pool tab. Switch to All Pools or click Load More
                          Global Results below.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {filteredCandidates.map((cand) => {
                            const isAnalyzingThis = analyzingId === cand.id;
                            const isCurrent = activeDossier?.plainTitle === cand.plainTitle;
                            return (
                              <div
                                key={cand.id}
                                className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                                  isCurrent ? 'border-blue-500' : 'border-slate-200'
                                }`}
                              >
                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                    {cand.sourcePool && (
                                      <>
                                        <span className="font-mono text-[11px] font-semibold text-slate-700">
                                          {cand.sourcePool}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                      </>
                                    )}
                                    <span className="font-medium text-blue-700">
                                      {cand.category}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>{cand.sourceBadge}</span>
                                  </div>
                                  <h3 className="text-base font-semibold text-slate-900 leading-snug">
                                    {cand.plainTitle}
                                  </h3>
                                  <div className="text-[11px] font-mono text-slate-500">
                                    {cand.verifiedPatentIds && cand.verifiedPatentIds.length > 0
                                      ? `Verified Patent: ${cand.verifiedPatentIds.join(', ')}`
                                      : 'Non-Patent Product / Standard / Paper (No patent cited)'}
                                  </div>
                                  <p className="text-xs text-slate-600 leading-relaxed">
                                    {cand.oneLineHook}
                                  </p>
                                  <div className="rounded-lg bg-slate-50 border border-slate-100 p-2.5 text-xs text-slate-700">
                                    <span className="font-semibold text-slate-900">
                                      Everyday analogy:{' '}
                                    </span>
                                    {cand.everydayAnalogy}
                                  </div>
                                  <div className="text-xs text-amber-800 flex items-start gap-1.5">
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                                    <span>
                                      <strong>Likely gap:</strong> {cand.keyBlockerHint}
                                    </span>
                                  </div>
                                </div>

                                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-mono text-[11px] text-slate-400">
                                    {cand.citations?.length || 0} public sources
                                  </span>
                                  <div className="flex flex-wrap items-center gap-2">
                                    {cand.verifiedPatentIds && cand.verifiedPatentIds.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          dispatchWorkspaceHandoff({
                                            sourceWorkspace: 'safety',
                                            targetWorkspace: 'patentledger',
                                            patentId: cand.verifiedPatentIds![0],
                                            title: cand.plainTitle,
                                          })
                                        }
                                        title={`Trace ${cand.verifiedPatentIds[0]} portfolio in PatentLedger`}
                                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-colors cursor-pointer whitespace-nowrap"
                                      >
                                        <FileSearch className="h-3.5 w-3.5 text-blue-600" />
                                        <span>Trace Portfolio</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => void handleAnalyzeCandidate(cand)}
                                      disabled={Boolean(analyzingId)}
                                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      {isAnalyzingThis ? (
                                        <>
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          <span>Loading Patent &amp; 3D...</span>
                                        </>
                                      ) : (
                                        <>
                                          <span>Analyze &amp; Render 3D</span>
                                          <ArrowRight className="h-3.5 w-3.5" />
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Load More Global Results Bar */}
                      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-slate-600 tabular-nums">
                          Showing {candidates.length} deduplicated outcomes across{' '}
                          {searchSourcePools.length} global source pools.
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleLoadMoreDiscover()}
                          disabled={isLoadingMoreDiscover || candidates.length >= 45}
                          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-blue-700 bg-white border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {isLoadingMoreDiscover ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Fetching more global results...</span>
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" />
                              <span>Load More Global Results</span>
                            </>
                          )}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Stage 2 Anchor & Loading Skeleton */}
              <div ref={dossierStageRef} id="active-dossier-stage" className="scroll-mt-20">
                {analyzingId && (
                  <div className="bg-white border border-blue-200 rounded-xl p-6 space-y-4">
                    <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-900">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                      <span>
                        Fetching original patent drawings, plain-language overview, and interactive 3D model...
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" />
                      <div className="h-64 rounded-lg border border-slate-200 bg-slate-50 animate-pulse" />
                    </div>
                  </div>
                )}

                {/* Stage 2 Active Dossier Workspace */}
                {!analyzingId && activeDossier && (
                  <div className="space-y-6 pt-2">
                  {/* Dossier Header Card */}
                  <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span>{activeDossier.categories.join(' / ')}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {activeDossier.sensitivityCap === 'PUBLIC_UNCLASSIFIED'
                              ? 'Public / Unclassified'
                              : 'Official Sensitive Ceiling (Public Releases)'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-700">
                            {activeDossier.verifiedPatentIds &&
                            activeDossier.verifiedPatentIds.length > 0
                              ? `Verified Patent: ${activeDossier.verifiedPatentIds.join(', ')}`
                              : 'No Patent Found (Non-Patent Product / Standard / Paper)'}
                          </span>
                        </div>
                        <h2 className="text-2xl font-bold text-slate-900">
                          {activeDossier.plainTitle}
                        </h2>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        {activeDossier.verifiedPatentIds &&
                          activeDossier.verifiedPatentIds.length > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  dispatchWorkspaceHandoff({
                                    sourceWorkspace: 'safety',
                                    targetWorkspace: 'patentledger',
                                    patentId: activeDossier.verifiedPatentIds![0],
                                    title: activeDossier.plainTitle,
                                  })
                                }
                                title={`Trace ${activeDossier.verifiedPatentIds[0]} assignee & inventor portfolio in PatentLedger`}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                              >
                                <FileSearch className="h-3.5 w-3.5 text-blue-700" />
                                <span>Trace Portfolio</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  dispatchWorkspaceHandoff({
                                    sourceWorkspace: 'safety',
                                    targetWorkspace: 'agriq',
                                    patentId: activeDossier.verifiedPatentIds![0],
                                    title: activeDossier.plainTitle,
                                  })
                                }
                                title={`Audit ${activeDossier.verifiedPatentIds[0]} NASA TRL & PDF in AgriScope`}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-purple-900 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 cursor-pointer whitespace-nowrap"
                              >
                                <Compass className="h-3.5 w-3.5 text-purple-700" />
                                <span>NASA TRL &amp; PDF</span>
                              </button>
                            </>
                          )}
                        <button
                          type="button"
                          onClick={() => void handleSaveDossier()}
                          disabled={isSaving}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                        >
                          <BookmarkCheck className="h-3.5 w-3.5 text-blue-600" />
                          <span>{isSaving ? 'Saving...' : user ? 'Save to Cloud' : 'Save Draft'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowSlideModal(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer whitespace-nowrap"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5" />
                          <span>Build 3D PowerPoint (.PPTX)</span>
                        </button>
                      </div>
                    </div>

                    {/* Everyday Analogy */}
                    <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-4 text-sm text-slate-800">
                      <div className="font-mono text-[11px] font-semibold text-blue-700 mb-1">
                        EVERYDAY ANALOGY
                      </div>
                      <p className="leading-relaxed">{activeDossier.everydayAnalogy}</p>
                    </div>

                    {/* Reading Level Switcher */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="text-sm font-semibold text-slate-900">
                          Plain-Language Pattern Overview
                        </h3>
                        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                          {(
                            [
                              { key: 'everyday', label: 'Everyday Reader' },
                              { key: 'maker', label: 'Maker & Materials' },
                              { key: 'deep', label: 'Deep Research' },
                            ] as { key: ReadingLevel; label: string }[]
                          ).map((tab) => (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() => setReadingLevel(tab.key)}
                              className={`px-3 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                readingLevel === tab.key
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <p className="text-sm sm:text-[15px] text-slate-700 leading-relaxed whitespace-pre-line">
                        {readingLevel === 'everyday'
                          ? activeDossier.plainSummary
                          : readingLevel === 'maker'
                            ? activeDossier.makerSummary
                            : activeDossier.deepResearchSummary}
                      </p>
                    </div>

                    {/* Step-by-Step Plain Steps */}
                    {activeDossier.plainSteps.length > 0 && (
                      <div className="pt-4 border-t border-slate-100">
                        <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                          How the Pattern Works Step by Step
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {activeDossier.plainSteps.map((step) => (
                            <div
                              key={step.stepNumber}
                              className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5"
                            >
                              <div className="text-xs font-semibold text-slate-900">
                                {step.stepNumber}. {step.title}
                              </div>
                              <p className="text-xs text-slate-600 leading-relaxed">
                                {step.plainDescription}
                              </p>
                              <div className="text-[11px] font-mono text-slate-500 pt-1">
                                {step.physicalInput} → {step.physicalOutput}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Original Official Patent Drawing Sheets */}
                  <OriginalPatentDiagramViewer
                    patentDocuments={activeDossier.originalPatentDrawings}
                    verifiedPatentIds={activeDossier.verifiedPatentIds}
                    citations={activeDossier.citations}
                  />

                  {/* Interactive 3D Model / Math Surface Viewer */}
                  <Pattern3DViewer
                    ref={viewer3DRef}
                    blueprint={activeDossier.blueprint3d}
                    title={activeDossier.plainTitle}
                    isLoading={isRenderingVisuals}
                    patentDocuments={activeDossier.originalPatentDrawings}
                    onRebuildFromSheet={handleRebuild3dFromSheet}
                    isRebuilding3d={isRenderingVisuals}
                  />

                  {/* Equation & Math Decoder (for math-driven & non-patent papers) */}
                  <EquationExplorer equations={activeDossier.equations} />

                  {/* Improvements on Visible Patents & Simplified Patterns */}
                  {activeDossier.patentImprovements && activeDossier.patentImprovements.length > 0 && (
                    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-base font-semibold text-slate-900">
                            Suggested Improvements on Verified Patents &amp; Simplified Patterns
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Practical safety and reliability upgrades built strictly on verified real patents or simplified mechanisms—never fabricated filings.
                          </p>
                        </div>
                        <span className="font-mono text-xs text-blue-700 font-medium">
                          {activeDossier.patentImprovements.length} concepts
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {activeDossier.patentImprovements.map((imp, idx) => (
                          <div
                            key={idx}
                            className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 space-y-2 text-xs"
                          >
                            <div className="space-y-0.5">
                              <div className="font-mono text-[11px] text-blue-700">
                                Based on: {imp.basedOn}
                              </div>
                              <h4 className="text-sm font-semibold text-slate-900">{imp.title}</h4>
                            </div>
                            <p className="text-slate-600 leading-relaxed">
                              <strong className="text-slate-800">Current limitation:</strong>{' '}
                              {imp.currentLimitation}
                            </p>
                            <p className="text-slate-700 leading-relaxed">
                              <strong className="text-slate-900">Plain-language improvement:</strong>{' '}
                              {imp.proposedImprovement}
                            </p>
                            <p className="text-emerald-900 leading-relaxed">
                              <strong>Organisation safety benefit:</strong> {imp.safetyBenefit}
                            </p>
                            <p className="text-amber-800 leading-relaxed">
                              <strong>Testing needed:</strong> {imp.verificationNeeded}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Missing Pieces & Blocker Radar */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-base font-semibold text-slate-900">
                          Missing Pieces & Blockers
                        </h3>
                        <span className="font-mono text-xs text-amber-700 font-medium">
                          {activeDossier.missingPieces.length} flagged
                        </span>
                      </div>

                      <div className="space-y-3">
                        {activeDossier.missingPieces.map((gap, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-lg border border-amber-200 bg-amber-50/40 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-900">{gap.title}</span>
                              <span className="font-mono text-[10px] font-semibold text-amber-800">
                                {gap.blockerType}
                              </span>
                            </div>
                            <p className="text-slate-700">
                              <strong>Known:</strong> {gap.whatIsKnown}
                            </p>
                            <p className="text-amber-900">
                              <strong>Missing / Blocked:</strong> {gap.whatIsMissing}
                            </p>
                            <p className="text-slate-500">{gap.impactNote}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                      <h3 className="text-base font-semibold text-slate-900">
                        Verified Public Facts & Grounded Sources
                      </h3>

                      <div className="space-y-2.5">
                        {activeDossier.verifiedFacts.map((fact, idx) => (
                          <div
                            key={idx}
                            className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 text-xs space-y-1"
                          >
                            <p className="text-slate-800 leading-relaxed">{fact.claim}</p>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                              <span>{fact.evidenceSource}</span>
                              {fact.url && (
                                <a
                                  href={fact.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-blue-600 hover:underline shrink-0"
                                >
                                  <span>Source</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {activeDossier.citations.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 space-y-2">
                          <div className="text-xs font-semibold text-slate-700">
                            Public Citations ({activeDossier.citations.length})
                          </div>
                          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                            {activeDossier.citations.map((cit, idx) => (
                              <div
                                key={idx}
                                className="flex items-center justify-between gap-2 text-xs py-1 border-b border-slate-100 last:border-0"
                              >
                                <a
                                  href={cit.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-blue-700 hover:underline truncate flex-1"
                                >
                                  {cit.title}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => void handleDeepenUrl(cit.url)}
                                  disabled={deepeningUrl === cit.url}
                                  className="text-[11px] font-medium text-slate-600 hover:text-blue-700 whitespace-nowrap cursor-pointer shrink-0"
                                >
                                  {deepeningUrl === cit.url ? 'Reading...' : 'Inspect Gaps'}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {urlDeepenResult && (
                        <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-blue-900">
                              Public URL Inspection
                            </span>
                            <button
                              type="button"
                              onClick={() => setUrlDeepenResult(null)}
                              className="text-blue-700 underline cursor-pointer"
                            >
                              Close
                            </button>
                          </div>
                          <p className="text-slate-700 whitespace-pre-line leading-relaxed">
                            {urlDeepenResult.text}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
              </div>
            </section>
          </div>
        )}

        {/* Saved Library View */}
        {activeView === 'library' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
              <div>
                <h2 className="text-xl font-bold text-slate-900">Saved Research Dossier Library</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {user
                    ? 'Synced to your private Firestore cloud archive.'
                    : 'Stored locally in your browser. Sign in with Google to sync across devices.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={librarySearch}
                  onChange={(e) => setLibrarySearch(e.target.value)}
                  placeholder="Filter saved dossiers..."
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:border-blue-500"
                />
                <select
                  value={libraryCategoryFilter}
                  onChange={(e) => setLibraryCategoryFilter(e.target.value)}
                  className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"
                >
                  <option value="all">All MOD Domains</option>
                  {allCategoryNames.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredLibrary.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                <FolderOpen className="h-8 w-8 text-slate-400 mx-auto" />
                <h3 className="text-sm font-semibold text-slate-900">No saved dossiers yet</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Run a pattern search in Research Workbench, open a result to view its
                  original patent drawings and 3D model, and click Save.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('explore')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
                >
                  Go to Research Workbench
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredLibrary.map((dos) => (
                  <div
                    key={dos.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate">{dos.categories.join(', ')}</span>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0">
                          {dos.citations?.length ?? 0} sources
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900">{dos.plainTitle}</h3>
                      <p className="text-xs text-slate-600 line-clamp-3">{dos.everydayAnalogy}</p>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDossier(dos);
                          setActiveView('explore');
                        }}
                        className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        Open Dossier & 3D View
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDossier(dos.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Delete dossier"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Daily Briefings Multi-Channel View */}
        {activeView === 'daily' && (
          <DailyWatchPanel
            channels={watchChannels}
            activeChannelId={activeChannelId}
            allCategoryNames={allCategoryNames}
            monitoredGaps={monitoredGaps}
            briefings={dailyBriefings}
            activeBriefingId={activeBriefingId}
            isRunningScrape={isRunningDailyScrape}
            isLoadingMore={isLoadingMoreBriefing}
            isSavingChannel={isSavingChannel}
            isSignedIn={Boolean(user)}
            poolWarnings={briefingPoolWarnings}
            onSelectChannel={(id) => {
              setActiveChannelId(id);
              setActiveBriefingId(null);
              setBriefingPoolWarnings([]);
            }}
            onCreateChannel={handleCreateChannel}
            onUpdateChannel={handleUpdateChannel}
            onSaveChannel={(id) => handleSaveChannel(id)}
            onDeleteChannel={(id) => handleDeleteChannel(id)}
            onAddCustomCategory={(label) => {
              if (!allCategoryNames.includes(label)) {
                setCustomCategories((prev) => [...prev, label]);
              }
            }}
            onRunChannelSweep={(id) => handleRunChannelSweep(id, false)}
            onLoadMoreBriefing={(briefId) => handleLoadMoreBriefing(briefId)}
            onSelectBriefing={setActiveBriefingId}
            onDeleteBriefing={(id) => handleDeleteBriefing(id)}
            onOpenDevelopmentIn3D={(cand) => {
              setActiveView('explore');
              void handleAnalyzeCandidate(cand);
            }}
          />
        )}

        {/* Gap Index View */}
        {activeView === 'gaps' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-xl font-bold text-slate-900">
                Missing Pieces & Public Blocker Index
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Consolidated log of omitted tolerances, restricted follow-on references, and Official Sensitive boundaries across your analyzed safety patterns.
              </p>
            </div>

            {allGapEntries.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                <Layers className="h-8 w-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-900">No gaps logged yet</p>
                <p className="text-xs text-slate-500">
                  Analyze any safety pattern in Explore to populate its missing pieces and blockers here.
                </p>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="py-3 px-4 font-semibold">Pattern</th>
                      <th className="py-3 px-4 font-semibold">Gap / Blocker</th>
                      <th className="py-3 px-4 font-semibold">Type</th>
                      <th className="py-3 px-4 font-semibold">What Is Missing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allGapEntries.map((item, i) => (
                      <tr key={i} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {item.dossierTitle}
                        </td>
                        <td className="py-3 px-4 text-slate-800">{item.title}</td>
                        <td className="py-3 px-4 font-mono text-[11px] text-amber-800">
                          {item.blockerType}
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-md">
                          {item.whatIsMissing}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {showSlideModal && activeDossier && (
        <SlidePreviewModal
          dossier={activeDossier}
          onCapture3dSnapshots={async () => {
            if (!viewer3DRef.current) {
              return { assembledPng: null, explodedPng: null };
            }
            return viewer3DRef.current.captureSnapshots();
          }}
          onDownloadGlb={() => viewer3DRef.current?.exportGlb(activeDossier.plainTitle)}
          onClose={() => setShowSlideModal(false)}
        />
      )}
    </div>
  );
}
