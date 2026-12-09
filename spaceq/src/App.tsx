import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { LogIn, LogOut, Plus } from 'lucide-react';
import { BlueprintLabView } from './components/BlueprintLabView.tsx';
import { DeviceTrlState, DiscoveryView } from './components/DiscoveryView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { GoingDarkView } from './components/GoingDarkView.tsx';
import { IntelBriefView } from './components/IntelBriefView.tsx';
import { NewAuditModal } from './components/NewAuditModal.tsx';
import { PatentBriefView } from './components/PatentBriefView.tsx';
import { SavedRecentView } from './components/SavedRecentView.tsx';
import FolioApp from './workspaces/folio/FolioApp.tsx';
import RenderStudioApp from './workspaces/render/RenderApp.tsx';
import {
  DEFAULT_SEARCH_GUIDE,
  EQUIPMENT_PRESETS,
  STARTER_DOSSIERS,
} from './data/equipmentPresets.ts';
import { getNasaTrlDefinition } from './data/nasaTrl.ts';
import { auth, googleProvider, testConnection } from './lib/firebase.ts';
import {
  loadUserDossiers,
  loadUserSearchGuides,
  saveDossierToCloud,
  saveSearchGuideToCloud,
} from './services/dossierStore.ts';
import {
  loadGoingDarkWatchlist,
  saveGoingDarkWatchlist,
} from './services/goingDarkStore.ts';
import {
  loadIntelBriefs,
  saveIntelBriefs,
} from './services/intelBriefStore.ts';
import {
  candidateToHistoryEntry,
  dossierToHistoryEntry,
  loadBookmarkedPatents,
  loadRecentPatents,
  normalizePatentKey,
  saveBookmarkedPatents,
  saveRecentPatents,
} from './services/patentHistoryStore.ts';
import {
  DiscoveryCandidate,
  GoingDarkEntityType,
  GoingDarkTarget,
  IntelBriefReport,
  PatentDossier,
  SavedPatentEntry,
  SearchGuideConfig,
} from './types.ts';

type WorkspaceTab =
  | 'discovery'
  | 'going-dark'
  | 'intel-brief'
  | 'patent'
  | 'blueprint'
  | 'render-studio'
  | 'folio'
  | 'saved';

function WorkspaceApp() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('intel-brief');
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [guide, setGuide] = useState<SearchGuideConfig>(DEFAULT_SEARCH_GUIDE);
  const [savedGuides, setSavedGuides] = useState<SearchGuideConfig[]>([]);

  const [dossiers, setDossiers] = useState<PatentDossier[]>(STARTER_DOSSIERS);
  const [activeDossierId, setActiveDossierId] = useState<string>(STARTER_DOSSIERS[0].id);

  const [candidates, setCandidates] = useState<DiscoveryCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [analyzingCandidateId, setAnalyzingCandidateId] = useState<string | null>(null);

  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [requirePatentDiagrams, setRequirePatentDiagrams] = useState(true);
  const [isSynthesizing3D, setIsSynthesizing3D] = useState(false);

  const [deviceTrl, setDeviceTrl] = useState<DeviceTrlState>({
    equipmentName: DEFAULT_SEARCH_GUIDE.equipmentType,
    ...EQUIPMENT_PRESETS[0].baselineTrl,
  });
  const [isAssessingDeviceTrl, setIsAssessingDeviceTrl] = useState(false);

  const [bookmarkedPatents, setBookmarkedPatents] = useState<SavedPatentEntry[]>(() =>
    loadBookmarkedPatents(),
  );
  const [recentPatents, setRecentPatents] = useState<SavedPatentEntry[]>(() =>
    loadRecentPatents(),
  );
  const [openingEntryKey, setOpeningEntryKey] = useState<string | null>(null);
  const [isLookingUpPatent, setIsLookingUpPatent] = useState(false);

  const [goingDarkWatchlist, setGoingDarkWatchlist] = useState<GoingDarkTarget[]>(() =>
    loadGoingDarkWatchlist(),
  );
  const [isScanningGoingDark, setIsScanningGoingDark] = useState(false);
  const [scanningGoingDarkId, setScanningGoingDarkId] = useState<string | null>(null);
  const [goingDarkError, setGoingDarkError] = useState<string | null>(null);

  const goingDarkAlertCount = goingDarkWatchlist.filter(
    (t) => t.status === 'Going Dark' || t.status === 'Elevated',
  ).length;

  const handleScanGoingDark = async (input: {
    entityName: string;
    entityType: GoingDarkEntityType;
    domainFocus: string;
    region: string;
    replaceId?: string;
  }) => {
    setIsScanningGoingDark(true);
    setScanningGoingDarkId(input.replaceId ?? null);
    setGoingDarkError(null);
    try {
      const response = await fetch('/api/research/going-dark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entityName: input.entityName,
          entityType: input.entityType,
          domainFocus: input.domainFocus,
          region: input.region,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.target) {
        throw new Error(data.error || 'Going Dark scan failed.');
      }
      const scanned: GoingDarkTarget = data.target;
      setGoingDarkWatchlist((prev) => {
        const filtered = input.replaceId
          ? prev.filter((item) => item.id !== input.replaceId)
          : prev;
        const next = [scanned, ...filtered];
        saveGoingDarkWatchlist(next);
        return next;
      });
    } catch (err) {
      setGoingDarkError(err instanceof Error ? err.message : 'Failed to run Going Dark scan.');
    } finally {
      setIsScanningGoingDark(false);
      setScanningGoingDarkId(null);
    }
  };

  const handleRemoveGoingDarkTarget = (id: string) => {
    setGoingDarkWatchlist((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveGoingDarkWatchlist(next);
      return next;
    });
  };

  const handlePivotGoingDarkToDiscovery = (target: GoingDarkTarget) => {
    setGuide((prev) => ({
      ...prev,
      title: `${target.entityName} — Follow-Up Patent Sweep`,
      equipmentType: target.domainFocus || prev.equipmentType,
      includePatents: true,
      includeAcademicJournals: true,
    }));
    setActiveTab('discovery');
  };

  const [intelBriefs, setIntelBriefs] = useState<IntelBriefReport[]>(() => loadIntelBriefs());
  const [isGeneratingBrief, setIsGeneratingBrief] = useState(false);
  const [briefError, setBriefError] = useState<string | null>(null);

  const handleGenerateIntelBrief = async (input: {
    missionTopic: string;
    regionScope: string;
    includeWatchlist: boolean;
    includeDossiers: boolean;
  }) => {
    setIsGeneratingBrief(true);
    setBriefError(null);
    try {
      const response = await fetch('/api/agent/intel-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          missionTopic: input.missionTopic,
          regionScope: input.regionScope,
          watchedEntities: input.includeWatchlist ? goingDarkWatchlist : [],
          workspaceDossiers: input.includeDossiers ? dossiers : [],
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.report) {
        throw new Error(data.error || 'Intelligence Brief generation failed.');
      }
      const nextReport: IntelBriefReport = data.report;
      setIntelBriefs((prev) => {
        const next = [nextReport, ...prev];
        saveIntelBriefs(next);
        return next;
      });
    } catch (err) {
      setBriefError(
        err instanceof Error ? err.message : 'Failed to generate Intelligence Brief.',
      );
    } finally {
      setIsGeneratingBrief(false);
    }
  };

  const handleDeleteIntelBrief = (id: string) => {
    setIntelBriefs((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveIntelBriefs(next);
      return next;
    });
  };

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) {
      setDossiers(STARTER_DOSSIERS);
      setSavedGuides([]);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const [cloudDossiers, cloudGuides] = await Promise.all([
          loadUserDossiers(),
          loadUserSearchGuides(),
        ]);
        if (cancelled) return;
        setDossiers([...cloudDossiers, ...STARTER_DOSSIERS]);
        setSavedGuides(cloudGuides);
        if (cloudDossiers.length > 0) {
          setBookmarkedPatents((prev) => {
            const existingKeys = new Set(prev.map((item) => item.key));
            const additions = cloudDossiers
              .map((d) => ({
                ...dossierToHistoryEntry(d),
                savedAt: d.createdAt || new Date().toISOString(),
              }))
              .filter((item) => !existingKeys.has(item.key));
            if (additions.length === 0) return prev;
            const next = [...additions, ...prev];
            saveBookmarkedPatents(next);
            return next;
          });
        }
      } catch (err) {
        console.error('Failed loading cloud workspace:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user]);

  const checkedFiguresRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unchecked = dossiers.filter(
      (d) =>
        !d.figuresFetchedAttempted &&
        !checkedFiguresRef.current.has(d.id) &&
        Boolean(d.patentNumber || d.sourceUrls.length > 0),
    );
    if (unchecked.length === 0) return;

    unchecked.forEach((dos) => {
      checkedFiguresRef.current.add(dos.id);
      fetch('/api/patent/figures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patentNumber: dos.patentNumber,
          sourceUrls: dos.sourceUrls,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          setDossiers((prev) =>
            prev.map((d) =>
              d.id === dos.id
                ? {
                    ...d,
                    fetchedFigures: Array.isArray(data?.figures) ? data.figures : [],
                    fetchedPdfUrl: data?.pdfUrl || d.fetchedPdfUrl,
                    fetchedPatentPageUrl: data?.patentPageUrl || d.fetchedPatentPageUrl,
                    fetchedClaimsText: data?.claimsText || d.fetchedClaimsText,
                    fetchedDescriptionText: data?.descriptionText || d.fetchedDescriptionText,
                    figuresFetchedAttempted: true,
                  }
                : d,
            ),
          );
        })
        .catch(() => {
          setDossiers((prev) =>
            prev.map((d) =>
              d.id === dos.id ? { ...d, figuresFetchedAttempted: true } : d,
            ),
          );
        });
    });
  }, [dossiers]);

  const activeDossier = dossiers.find((d) => d.id === activeDossierId) ?? dossiers[0];
  const bookmarkedKeys = new Set(bookmarkedPatents.map((item) => item.key));

  const recordRecentEntry = (entry: SavedPatentEntry) => {
    const stamped: SavedPatentEntry = {
      ...entry,
      clickedAt: new Date().toISOString(),
    };
    setRecentPatents((prev) => {
      const next = [stamped, ...prev.filter((item) => item.key !== stamped.key)].slice(0, 20);
      saveRecentPatents(next);
      return next;
    });
  };

  const toggleBookmarkEntry = (entry: SavedPatentEntry) => {
    setBookmarkedPatents((prev) => {
      const exists = prev.some((item) => item.key === entry.key);
      const next = exists
        ? prev.filter((item) => item.key !== entry.key)
        : [{ ...entry, savedAt: new Date().toISOString() }, ...prev];
      saveBookmarkedPatents(next);
      return next;
    });
  };

  const handleSelectDossier = (id: string, switchToPatentBrief = false) => {
    setActiveDossierId(id);
    const matched = dossiers.find((d) => d.id === id);
    if (matched) {
      recordRecentEntry(dossierToHistoryEntry(matched));
    }
    if (switchToPatentBrief) {
      setActiveTab('patent');
    }
  };

  const handleClearRecent = () => {
    setRecentPatents([]);
    saveRecentPatents([]);
  };

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const assessDeviceTrl = async (equipmentName: string) => {
    const trimmed = equipmentName.trim();
    if (!trimmed) return;

    const preset = EQUIPMENT_PRESETS.find(
      (p) => p.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (preset) {
      setDeviceTrl({
        equipmentName: preset.name,
        ...preset.baselineTrl,
      });
      return;
    }

    setIsAssessingDeviceTrl(true);
    try {
      const response = await fetch('/api/research/device-trl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ equipmentType: trimmed }),
      });
      if (!response.ok) return;
      const data = await response.json();
      setDeviceTrl({
        equipmentName: trimmed,
        level: data.level,
        label: data.label,
        rationale: data.rationale,
      });
    } catch {
      // Keep previous TRL if network request fails transiently
    } finally {
      setIsAssessingDeviceTrl(false);
    }
  };

  useEffect(() => {
    const trimmed = guide.equipmentType.trim();
    if (!trimmed) return;

    const preset = EQUIPMENT_PRESETS.find(
      (p) => p.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (preset) {
      setDeviceTrl({
        equipmentName: preset.name,
        ...preset.baselineTrl,
      });
      return;
    }

    if (trimmed.length < 3 || trimmed.toLowerCase() === deviceTrl.equipmentName.trim().toLowerCase()) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsAssessingDeviceTrl(true);
      try {
        const response = await fetch('/api/research/device-trl', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ equipmentType: trimmed }),
        });
        if (!response.ok || cancelled) return;
        const data = await response.json();
        if (!cancelled) {
          setDeviceTrl({
            equipmentName: trimmed,
            level: data.level,
            label: data.label,
            rationale: data.rationale,
          });
        }
      } catch {
        // Ignore transient assessment failure
      } finally {
        if (!cancelled) setIsAssessingDeviceTrl(false);
      }
    }, 800);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [guide.equipmentType, deviceTrl.equipmentName]);

  const handleRunDiscovery = async (customQuery: string) => {
    setIsSearching(true);
    setSearchError(null);
    try {
      const response = await fetch('/api/research/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...guide,
          customQuery,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Discovery request failed.');
      }
      if (payload.baselineDeviceTrl) {
        setDeviceTrl({
          equipmentName: guide.equipmentType.trim(),
          level: payload.baselineDeviceTrl.level,
          label: payload.baselineDeviceTrl.label,
          rationale: payload.baselineDeviceTrl.rationale,
        });
      }
      setCandidates(Array.isArray(payload.candidates) ? payload.candidates : []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to execute grounded search.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleAnalyzeCandidate = async (candidate: DiscoveryCandidate) => {
    setAnalyzingCandidateId(candidate.id);
    setSearchError(null);
    try {
      const response = await fetch('/api/patent/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: candidate.title,
          patentNumber: candidate.identifier,
          sourceType: candidate.sourceType,
          baselineEquipment: guide.equipmentType,
          abstract: `${candidate.abstract}\n\nKey Breakthrough: ${candidate.keyBreakthrough}\nOperational Relevance: ${candidate.operationalRelevance}`,
          sourceUrls: candidate.sourceUrls,
          requirePatentDiagrams,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Patent analysis failed.');
      }
      const rawDossier = payload.dossier as PatentDossier;
      const fallbackDef = getNasaTrlDefinition(rawDossier.trlLevel ?? candidate.trlLevel ?? 5);
      const nextDossier: PatentDossier = {
        ...rawDossier,
        trlLevel: rawDossier.trlLevel ?? candidate.trlLevel ?? 5,
        trlLabel:
          rawDossier.trlLabel ||
          candidate.trlLabel ||
          `TRL ${rawDossier.trlLevel ?? candidate.trlLevel ?? 5} — ${fallbackDef.shortTitle}`,
        trlRationale: rawDossier.trlRationale || candidate.trlRationale,
        baselineTrlLevel: rawDossier.baselineTrlLevel ?? deviceTrl.level,
        baselineTrlLabel: rawDossier.baselineTrlLabel || deviceTrl.label,
      };
      setDossiers((prev) => [nextDossier, ...prev]);
      setActiveDossierId(nextDossier.id);
      recordRecentEntry(dossierToHistoryEntry(nextDossier));
      setActiveTab('patent');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Failed to build 3D blueprint.');
    } finally {
      setAnalyzingCandidateId(null);
    }
  };

  const handleOpenSavedOrRecentEntry = async (entry: SavedPatentEntry) => {
    const existing =
      (entry.dossierId ? dossiers.find((d) => d.id === entry.dossierId) : undefined) ??
      dossiers.find((d) => normalizePatentKey(d.patentNumber, d.id) === entry.key);

    if (existing) {
      setActiveDossierId(existing.id);
      recordRecentEntry(dossierToHistoryEntry(existing));
      setActiveTab('patent');
      return;
    }

    if (entry.candidateSnapshot) {
      setOpeningEntryKey(entry.key);
      try {
        await handleAnalyzeCandidate(entry.candidateSnapshot);
      } finally {
        setOpeningEntryKey(null);
      }
      return;
    }

    recordRecentEntry(entry);
  };

  const handleLookupPatentByNumber = async (rawPatentNumber: string) => {
    const trimmed = rawPatentNumber.trim();
    const lookupKey = normalizePatentKey(trimmed, '');
    const existing = lookupKey
      ? dossiers.find((d) => normalizePatentKey(d.patentNumber, d.id) === lookupKey)
      : undefined;

    if (existing) {
      setActiveDossierId(existing.id);
      recordRecentEntry(dossierToHistoryEntry(existing));
      return;
    }

    setIsLookingUpPatent(true);
    try {
      const response = await fetch('/api/patent/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patentNumber: trimmed,
          baselineEquipment: guide.equipmentType,
          requirePatentDiagrams,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Exact patent lookup failed.');
      }

      const rawDossier = payload.dossier as PatentDossier;
      const fallbackDef = getNasaTrlDefinition(rawDossier.trlLevel ?? 5);
      const created: PatentDossier = {
        ...rawDossier,
        trlLevel: rawDossier.trlLevel ?? 5,
        trlLabel:
          rawDossier.trlLabel ||
          `TRL ${rawDossier.trlLevel ?? 5} — ${fallbackDef.shortTitle}`,
        baselineTrlLevel: rawDossier.baselineTrlLevel ?? deviceTrl.level,
        baselineTrlLabel: rawDossier.baselineTrlLabel || deviceTrl.label,
      };

      setDossiers((prev) => [created, ...prev]);
      setActiveDossierId(created.id);
      recordRecentEntry(dossierToHistoryEntry(created));
    } finally {
      setIsLookingUpPatent(false);
    }
  };

  const handleSubmitNewAudit = async (input: {
    title: string;
    patentNumber: string;
    baselineEquipment: string;
    abstract: string;
    imageBase64?: string;
    imageMimeType?: string;
    pdfBase64?: string;
    pdfName?: string;
    diagrams?: Array<{ name: string; dataUri: string }>;
    requirePatentDiagrams: boolean;
  }) => {
    const response = await fetch('/api/patent/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: input.title,
        patentNumber: input.patentNumber,
        baselineEquipment: input.baselineEquipment,
        abstract: input.abstract,
        imageBase64: input.imageBase64,
        imageMimeType: input.imageMimeType,
        pdfBase64: input.pdfBase64,
        requirePatentDiagrams: input.requirePatentDiagrams,
        sourceType: input.imageBase64 || input.pdfBase64 ? 'uploaded' : 'patent',
      }),
    });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error || 'Patent audit failed.');
    }
    const created: PatentDossier = {
      ...payload.dossier,
      uploadedFigureDataUri: input.imageBase64,
      uploadedPdfDataUri: input.pdfBase64,
      uploadedPdfName: input.pdfName,
      uploadedDiagrams: input.diagrams,
    };
    setDossiers((prev) => [created, ...prev]);
    setActiveDossierId(created.id);
    recordRecentEntry(dossierToHistoryEntry(created));
    setActiveTab('patent');
  };

  const handleAttachPdf = (dossierId: string, pdfDataUri: string, pdfName: string) => {
    setDossiers((prev) =>
      prev.map((d) =>
        d.id === dossierId
          ? { ...d, uploadedPdfDataUri: pdfDataUri, uploadedPdfName: pdfName }
          : d,
      ),
    );
  };

  const handleAttachDiagram = (dossierId: string, name: string, dataUri: string) => {
    setDossiers((prev) =>
      prev.map((d) => {
        if (d.id !== dossierId) return d;
        const existing = d.uploadedDiagrams ?? [];
        return {
          ...d,
          uploadedFigureDataUri: d.uploadedFigureDataUri ?? dataUri,
          uploadedDiagrams: [...existing, { name, dataUri }],
        };
      }),
    );
  };

  const handleFetchFigures = async (dossierId: string, overridePatentNumber?: string) => {
    const target = dossiers.find((d) => d.id === dossierId);
    if (!target) return;

    const patentQuery = overridePatentNumber?.trim() || target.patentNumber;
    const response = await fetch('/api/patent/figures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patentNumber: patentQuery,
        sourceUrls: overridePatentNumber?.trim() ? [] : target.sourceUrls,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Failed to pull patent figures.');
    }

    setDossiers((prev) =>
      prev.map((d) => {
        if (d.id !== dossierId) return d;
        return {
          ...d,
          patentNumber: overridePatentNumber?.trim()
            ? data.resolvedPatentId || overridePatentNumber.trim()
            : d.patentNumber,
          fetchedFigures: Array.isArray(data.figures) ? data.figures : [],
          fetchedPdfUrl: data.pdfUrl || d.fetchedPdfUrl,
          fetchedPatentPageUrl: data.patentPageUrl || d.fetchedPatentPageUrl,
          fetchedClaimsText: data.claimsText || d.fetchedClaimsText,
          fetchedDescriptionText: data.descriptionText || d.fetchedDescriptionText,
          figuresFetchedAttempted: true,
        };
      }),
    );
  };

  const handlePrototypeGenerated = (dossierId: string, imageDataUri: string) => {
    setDossiers((prev) =>
      prev.map((d) =>
        d.id === dossierId ? { ...d, prototypeImageDataUri: imageDataUri } : d,
      ),
    );
  };

  const handleSynthesize3DFromFigures = async (dossierId: string) => {
    const target = dossiers.find((d) => d.id === dossierId);
    if (!target) return;
    setIsSynthesizing3D(true);
    try {
      const primaryUploaded = target.uploadedDiagrams?.[0]?.dataUri || target.uploadedFigureDataUri;
      const response = await fetch('/api/patent/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: target.title,
          patentNumber: target.patentNumber,
          sourceType: target.sourceType,
          baselineEquipment: target.baselineEquipment,
          abstract: target.abstract,
          sourceUrls: target.sourceUrls,
          imageBase64: primaryUploaded,
          pdfBase64: target.uploadedPdfDataUri,
          requirePatentDiagrams,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Unable to generate 3D render from patent figures.');
      }
      const updated = payload.dossier as PatentDossier;
      setDossiers((prev) =>
        prev.map((d) =>
          d.id === dossierId
            ? {
                ...d,
                blueprintArchetype: updated.blueprintArchetype,
                blueprintSummary: updated.blueprintSummary,
                blueprintData: updated.blueprintData,
                renderBlocked: updated.renderBlocked,
                renderBlockedReason: updated.renderBlockedReason,
                fetchedFigures:
                  (updated.fetchedFigures?.length ?? 0) > 0
                    ? updated.fetchedFigures
                    : d.fetchedFigures,
                fetchedPdfUrl: updated.fetchedPdfUrl || d.fetchedPdfUrl,
                fetchedPatentPageUrl: updated.fetchedPatentPageUrl || d.fetchedPatentPageUrl,
                fetchedClaimsText: updated.fetchedClaimsText || d.fetchedClaimsText,
                fetchedDescriptionText: updated.fetchedDescriptionText || d.fetchedDescriptionText,
              }
            : d,
        ),
      );
      setActiveTab('blueprint');
    } catch (err) {
      console.error('3D figure synthesis error:', err);
    } finally {
      setIsSynthesizing3D(false);
    }
  };

  const handleRegenerate3D = async (dossierId: string, feedbackNote?: string) => {
    const target = dossiers.find((d) => d.id === dossierId);
    if (!target) return;
    setIsSynthesizing3D(true);
    try {
      const uploadedImages: string[] = [];
      if (target.uploadedDiagrams && target.uploadedDiagrams.length > 0) {
        uploadedImages.push(...target.uploadedDiagrams.map((d) => d.dataUri));
      } else if (target.uploadedFigureDataUri) {
        uploadedImages.push(target.uploadedFigureDataUri);
      }

      const figureSourceUrls = (target.fetchedFigures ?? [])
        .map((f) => f.sourceUrl)
        .filter((u): u is string => Boolean(u));

      const previousPartsSummary = (target.blueprintData?.parts ?? [])
        .map((p) => `${p.name} [${p.geometry}]`)
        .join(', ');

      const response = await fetch('/api/patent/regenerate-3d', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: target.title,
          patentNumber: target.patentNumber,
          baselineEquipment: target.baselineEquipment,
          abstract: target.abstract,
          claimsText: target.fetchedClaimsText,
          sourceUrls: target.sourceUrls,
          figureSourceUrls,
          uploadedImages,
          pdfBase64: target.uploadedPdfDataUri,
          requirePatentDiagrams,
          userFeedback: feedbackNote?.trim() || undefined,
          previousPartsSummary,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Failed to regenerate 3D render from patent drawings.');
      }

      setDossiers((prev) =>
        prev.map((d) =>
          d.id === dossierId
            ? {
                ...d,
                blueprintArchetype: payload.blueprintArchetype || d.blueprintArchetype,
                blueprintSummary: payload.blueprintSummary || d.blueprintSummary,
                blueprintData: payload.blueprintData,
                renderBlocked: false,
                renderBlockedReason: undefined,
                prototypeImageDataUri: undefined,
                fetchedFigures:
                  Array.isArray(payload.fetchedFigures) && payload.fetchedFigures.length > 0
                    ? payload.fetchedFigures
                    : d.fetchedFigures,
                fetchedPdfUrl: payload.fetchedPdfUrl || d.fetchedPdfUrl,
                fetchedPatentPageUrl: payload.fetchedPatentPageUrl || d.fetchedPatentPageUrl,
                fetchedClaimsText: payload.fetchedClaimsText || d.fetchedClaimsText,
                fetchedDescriptionText: payload.fetchedDescriptionText || d.fetchedDescriptionText,
              }
            : d,
        ),
      );
    } finally {
      setIsSynthesizing3D(false);
    }
  };

  const handleSaveDossier = async (dossier: PatentDossier) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const saved = await saveDossierToCloud(dossier);
    setDossiers((prev) => {
      const filtered = prev.filter((d) => d.id !== saved.id);
      return [saved, ...filtered];
    });
    setActiveDossierId(saved.id);
    const savedEntry = dossierToHistoryEntry(saved);
    setBookmarkedPatents((prev) => {
      const next = [
        { ...savedEntry, savedAt: new Date().toISOString() },
        ...prev.filter((item) => item.key !== savedEntry.key),
      ];
      saveBookmarkedPatents(next);
      return next;
    });
  };

  const handleSaveGuide = async (targetGuide: SearchGuideConfig) => {
    if (!user) {
      await handleSignIn();
      return;
    }
    const saved = await saveSearchGuideToCloud(targetGuide);
    setSavedGuides((prev) => [saved, ...prev.filter((g) => g.id !== saved.id)]);
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('intel-brief')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            SpaceQ
          </button>

          {/* Zone 2: Primary Navigation Links */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Primary sections">
            {(
              [
                ['intel-brief', 'Intel Brief'],
                ['going-dark', 'Going Dark'],
                ['discovery', 'Discovery'],
                ['patent', 'Patent'],
                ['blueprint', '3D Blueprint Lab'],
                ['render-studio', '2D-to-3D Studio'],
                ['folio', 'Folio & Claim'],
                ['saved', 'Saved & Recent'],
              ] as const
            ).map(([tabId, label]) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`inline-flex items-center gap-1.5 border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-600 text-slate-900'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {label}
                  {tabId === 'going-dark' && goingDarkAlertCount > 0 && (
                    <span className="rounded-full bg-red-600 px-1.5 py-0.2 text-[10px] font-bold text-white">
                      {goingDarkAlertCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setAuditModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-600 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              New Patent Audit
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <div className="flex items-center gap-4 overflow-x-auto border-t border-slate-100 px-6 py-2 md:hidden">
          {(
            [
              ['intel-brief', 'Intel Brief'],
              ['going-dark', 'Going Dark'],
              ['discovery', 'Discovery'],
              ['patent', 'Patent'],
              ['blueprint', '3D Blueprint Lab'],
              ['render-studio', '2D-to-3D Studio'],
              ['folio', 'Folio & Claim'],
              ['saved', 'Saved & Recent'],
            ] as const
          ).map(([tabId, label]) => (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTab === tabId ? 'text-blue-600' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Compact Workspace Account & Context Sub-Bar */}
      <div className="border-b border-slate-200 bg-slate-50/80">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-6 py-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            <span>SpaceQ Rocket Science &amp; Aerospace OSINT Workbench</span>
            <span aria-hidden="true">·</span>
            <span>Active Baseline: {activeDossier.baselineEquipment}</span>
          </div>

          <div className="flex items-center gap-3">
            {authError && <span className="text-red-700">{authError}</span>}
            {user ? (
              <div className="flex items-center gap-3">
                <span className="text-slate-700">
                  Signed in as <span className="font-medium text-slate-900">{user.email}</span>
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-1.5 font-medium text-blue-700 hover:underline whitespace-nowrap"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign in with Google to sync saved dossiers
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 blueprint-grid">
        {activeTab === 'discovery' && (
          <DiscoveryView
            guide={guide}
            onUpdateGuide={setGuide}
            onSaveGuide={handleSaveGuide}
            savedGuides={savedGuides}
            deviceTrl={deviceTrl}
            isAssessingDeviceTrl={isAssessingDeviceTrl}
            onAssessDeviceTrl={assessDeviceTrl}
            candidates={candidates}
            onRunDiscovery={handleRunDiscovery}
            isSearching={isSearching}
            searchError={searchError}
            analyzingCandidateId={analyzingCandidateId}
            onAnalyzeCandidate={handleAnalyzeCandidate}
            bookmarkedKeys={bookmarkedKeys}
            onToggleBookmarkCandidate={(candidate) =>
              toggleBookmarkEntry(candidateToHistoryEntry(candidate, guide.equipmentType))
            }
            onRecordCandidateClick={(candidate) =>
              recordRecentEntry(candidateToHistoryEntry(candidate, guide.equipmentType))
            }
            isSignedIn={Boolean(user)}
            requirePatentDiagrams={requirePatentDiagrams}
            onToggleRequirePatentDiagrams={setRequirePatentDiagrams}
          />
        )}

        {activeTab === 'going-dark' && (
          <GoingDarkView
            watchlist={goingDarkWatchlist}
            isScanning={isScanningGoingDark}
            scanningEntityId={scanningGoingDarkId}
            scanError={goingDarkError}
            onScanEntity={handleScanGoingDark}
            onRemoveTarget={handleRemoveGoingDarkTarget}
            onPivotToDiscovery={handlePivotGoingDarkToDiscovery}
          />
        )}

        {activeTab === 'intel-brief' && (
          <IntelBriefView
            briefs={intelBriefs}
            watchlist={goingDarkWatchlist}
            dossiers={dossiers}
            isGenerating={isGeneratingBrief}
            generationError={briefError}
            onGenerateBrief={handleGenerateIntelBrief}
            onDeleteBrief={handleDeleteIntelBrief}
          />
        )}

        {activeTab === 'patent' && (
          <PatentBriefView
            dossier={activeDossier}
            dossiers={dossiers}
            isBookmarked={bookmarkedKeys.has(
              normalizePatentKey(activeDossier.patentNumber, activeDossier.id),
            )}
            onToggleBookmark={() => toggleBookmarkEntry(dossierToHistoryEntry(activeDossier))}
            onSelectDossier={(id) => handleSelectDossier(id)}
            onLookupPatentByNumber={handleLookupPatentByNumber}
            isLookingUpPatent={isLookingUpPatent}
            onFetchFigures={handleFetchFigures}
            onAttachPdf={handleAttachPdf}
            onAttachDiagram={handleAttachDiagram}
            onSynthesize3DFromFigures={handleSynthesize3DFromFigures}
            isSynthesizing3D={isSynthesizing3D}
            onOpen3DLab={() => setActiveTab('blueprint')}
          />
        )}

        {activeTab === 'blueprint' && (
          <BlueprintLabView
            dossier={activeDossier}
            dossiers={dossiers}
            onSelectDossier={(id) => handleSelectDossier(id)}
            onOpenUploadModal={() => setAuditModalOpen(true)}
            onOpenPatentBrief={() => setActiveTab('patent')}
            onPrototypeGenerated={handlePrototypeGenerated}
            requirePatentDiagrams={requirePatentDiagrams}
            onToggleRequirePatentDiagrams={setRequirePatentDiagrams}
            onSynthesize3DFromFigures={handleSynthesize3DFromFigures}
            onRegenerate3D={handleRegenerate3D}
            isSynthesizing3D={isSynthesizing3D}
          />
        )}

        {activeTab === 'render-studio' && (
          <div className="h-[calc(100vh-110px)] w-full">
            <RenderStudioApp />
          </div>
        )}

        {activeTab === 'folio' && (
          <div className="min-h-[calc(100vh-110px)] w-full">
            <FolioApp isActive={true} />
          </div>
        )}

        {activeTab === 'saved' && (
          <SavedRecentView
            bookmarkedPatents={bookmarkedPatents}
            recentPatents={recentPatents}
            dossiers={dossiers}
            openingEntryKey={openingEntryKey}
            onToggleBookmark={toggleBookmarkEntry}
            onOpenEntry={handleOpenSavedOrRecentEntry}
            onClearRecent={handleClearRecent}
          />
        )}
      </main>

      <NewAuditModal
        open={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
        defaultBaseline={guide.equipmentType}
        defaultRequireDiagrams={requirePatentDiagrams}
        onSubmitAudit={handleSubmitNewAudit}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
