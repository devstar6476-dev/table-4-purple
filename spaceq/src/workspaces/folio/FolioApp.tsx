import { publishActivePatent, publishGlobalSearch, useWorkspaceGlobalSearch } from '../../lib/workspaceBridge';
import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  FileArchive,
  FolderPlus,
  LayoutGrid,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
} from 'lucide-react';
import { AnalystWidget } from './components/AnalystWidget';
import { AutoLabelTableWidget } from './components/AutoLabelTableWidget';
import { CompareView } from './components/CompareView';
import { DashboardCustomizer } from './components/DashboardCustomizer';
import { DiagramStudioWidget } from './components/DiagramStudioWidget';
import { DiscoverView } from './components/DiscoverView';
import { DocumentSummaryWidget } from './components/DocumentSummaryWidget';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GeospatialMapView } from './components/GeospatialMapView';
import { LinkAnalysisHubView } from './components/LinkAnalysisHubView';
import { PatentLibraryView } from './components/PatentLibraryView';
import { SearchBar } from './components/SearchBar';
import { TimelineWidget } from './components/TimelineWidget';
import { TopBar } from './components/TopBar';
import { WordCloudWidget } from './components/WordCloudWidget';
import {
  DEFAULT_WIDGET_ORDER,
  DEFAULT_WIDE_WIDGETS,
  ROCKET_DOCUMENTS,
  ROCKET_PORTFOLIO,
  SAMPLE_DOCUMENTS,
  SAMPLE_PORTFOLIO,
} from './data/samplePortfolio';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  analyzeDocumentWithAI,
  analyzePortfolioNetwork,
  extractPatentPostalAddress,
  fetchPatentFromGoogle,
  ingestPdfDocument,
  searchNaturalLanguage,
} from './services/api';
import {
  createPortfolioDoc,
  deletePatentLibraryEntry,
  deletePortfolioDocument,
  loadPatentLibrary,
  loadPortfolioComparisons,
  loadPortfolioDocuments,
  loadUserPortfolios,
  makeSafeId,
  saveComparisonMatrix,
  savePatentLibraryEntry,
  saveResearchDocument,
  updateDocumentAnalysisAndLabels,
  updatePatentLibraryEntry,
  updatePortfolioLayout,
} from './services/firestoreService';
import type {
  ComparisonMatrix,
  ComparisonRow,
  InterestLevel,
  NetworkIntelligence,
  PatentLibraryEntry,
  Portfolio,
  ResearchDocument,
  SearchResultPayload,
  ViewTab,
  WidgetId,
} from './types';
import { triggerBlobDownload } from './utils/patentLibraryExport';
import { resolveDocumentTrl } from './utils/trlGrading';

const GUEST_LIBRARY_STORAGE_KEY = 'folio_claim_guest_patent_library_v1';

function readGuestLibrary(): PatentLibraryEntry[] {
  try {
    const raw = window.localStorage.getItem(GUEST_LIBRARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PatentLibraryEntry[]) : [];
  } catch {
    return [];
  }
}

function writeGuestLibrary(entries: PatentLibraryEntry[]): void {
  try {
    window.localStorage.setItem(GUEST_LIBRARY_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore quota or storage restriction errors in guest mode
  }
}

export interface DashboardDataSnapshot {
  portfolioTitle: string;
  portfolioFocus: string;
  documents: ResearchDocument[];
  selectedDoc: ResearchDocument | null;
}

function WorkspaceApp({
  isActive,
  externalMode = 'folio',
  onDashboardDataChange,
}: {
  isActive: boolean;
  externalMode?: 'folio' | 'dashboard' | 'links';
  onDashboardDataChange?: (snapshot: DashboardDataSnapshot) => void;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [activeView, setActiveView] = useState<ViewTab>(
    externalMode === 'dashboard'
      ? 'dashboard'
      : externalMode === 'links'
        ? 'links'
        : 'discover'
  );

  useEffect(() => {
    if (externalMode === 'dashboard') {
      setActiveView('dashboard');
    } else if (externalMode === 'links') {
      setActiveView('links');
    } else if (activeView === 'dashboard' || activeView === 'links') {
      setActiveView('discover');
    }
  }, [externalMode]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [customizerOpen, setCustomizerOpen] = useState(false);

  const [portfolios, setPortfolios] = useState<Portfolio[]>([ROCKET_PORTFOLIO, SAMPLE_PORTFOLIO]);
  const [activePortfolioId, setActivePortfolioId] = useState<string>(ROCKET_PORTFOLIO.id);
  const [documents, setDocuments] = useState<ResearchDocument[]>(ROCKET_DOCUMENTS);
  const [guestPortfolioDocs, setGuestPortfolioDocs] = useState<Record<string, ResearchDocument[]>>({
    [ROCKET_PORTFOLIO.id]: ROCKET_DOCUMENTS,
    [SAMPLE_PORTFOLIO.id]: SAMPLE_DOCUMENTS,
  });
  const [comparisons, setComparisons] = useState<ComparisonMatrix[]>([]);
  const [libraryEntries, setLibraryEntries] = useState<PatentLibraryEntry[]>(() => readGuestLibrary());
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<string>(ROCKET_DOCUMENTS[0]?.id || '');

  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);
  const [showNewPortfolioForm, setShowNewPortfolioForm] = useState(false);
  const [newPortfolioTitle, setNewPortfolioTitle] = useState('');
  const [newPortfolioFocus, setNewPortfolioFocus] = useState('');

  // Search & upload state
  const [nlQuery, setNlQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'patent' | 'journal'>('all');
  const [isSearching, setIsSearching] = useState(false);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResultPayload | null>(null);

  // AI & fetching state
  const [analyzingDocId, setAnalyzingDocId] = useState<string | null>(null);
  const [isBatchLabelling, setIsBatchLabelling] = useState(false);
  const [isAnalyzingNetwork, setIsAnalyzingNetwork] = useState(false);
  const [isRefreshingPatent, setIsRefreshingPatent] = useState(false);
  const [isDownloadingAppZip, setIsDownloadingAppZip] = useState(false);
  const [networkIntelligence, setNetworkIntelligence] = useState<NetworkIntelligence | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((cur) => (cur === msg ? null : cur)), 3200);
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setPortfolios([ROCKET_PORTFOLIO, SAMPLE_PORTFOLIO]);
        setActivePortfolioId(ROCKET_PORTFOLIO.id);
        setDocuments(ROCKET_DOCUMENTS);
        setGuestPortfolioDocs({
          [ROCKET_PORTFOLIO.id]: ROCKET_DOCUMENTS,
          [SAMPLE_PORTFOLIO.id]: SAMPLE_DOCUMENTS,
        });
        setComparisons([]);
        setLibraryEntries(readGuestLibrary());
        setSelectedDocId(ROCKET_DOCUMENTS[0]?.id || '');
        return;
      }

      setIsLoadingWorkspace(true);
      setIsLoadingLibrary(true);
      try {
        const [userPortfolios, userLibrary] = await Promise.all([
          loadUserPortfolios(nextUser.uid),
          loadPatentLibrary(nextUser.uid),
        ]);
        setLibraryEntries(userLibrary);

        if (userPortfolios.length === 0) {
          setPortfolios([]);
          setActivePortfolioId('');
          setDocuments([]);
          setComparisons([]);
        } else {
          setPortfolios(userPortfolios);
          const first = userPortfolios[0];
          setActivePortfolioId(first.id);
          const [docs, cmps] = await Promise.all([
            loadPortfolioDocuments(nextUser.uid, first.id),
            loadPortfolioComparisons(nextUser.uid, first.id),
          ]);
          setDocuments(docs);
          setComparisons(cmps);
          setSelectedDocId(docs[0]?.id || '');
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to load saved portfolios.');
      } finally {
        setIsLoadingWorkspace(false);
        setIsLoadingLibrary(false);
      }
    });
    return unsub;
  }, []);

  const activePortfolio = useMemo(
    () => portfolios.find((p) => p.id === activePortfolioId) || ROCKET_PORTFOLIO,
    [portfolios, activePortfolioId]
  );

  const selectedDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) || documents[0] || null,
    [documents, selectedDocId]
  );

  const existingCanonicalIds = useMemo(
    () => new Set(documents.map((d) => d.canonicalId.toUpperCase())),
    [documents]
  );

  const savedLibraryCanonicalIds = useMemo(
    () => new Set(libraryEntries.map((e) => e.canonicalId.trim().toUpperCase())),
    [libraryEntries]
  );

  const isGuestSamplePortfolio = (id: string) =>
    id === SAMPLE_PORTFOLIO.id || id === ROCKET_PORTFOLIO.id || !user;

  const handleSelectPortfolio = async (portfolioId: string) => {
    if (!user) {
      setGuestPortfolioDocs((prev) => ({
        ...prev,
        [activePortfolioId]: documents,
      }));
      const nextDocs = guestPortfolioDocs[portfolioId] || [];
      setActivePortfolioId(portfolioId);
      setDocuments(nextDocs);
      setSelectedDocId(nextDocs[0]?.id || '');
      setNetworkIntelligence(null);
      return;
    }
    setActivePortfolioId(portfolioId);
    setNetworkIntelligence(null);
    setIsLoadingWorkspace(true);
    try {
      const [docs, cmps] = await Promise.all([
        loadPortfolioDocuments(user.uid, portfolioId),
        loadPortfolioComparisons(user.uid, portfolioId),
      ]);
      setDocuments(docs);
      setComparisons(cmps);
      setSelectedDocId(docs[0]?.id || '');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load portfolio documents.');
    } finally {
      setIsLoadingWorkspace(false);
    }
  };

  const handleCreatePortfolio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPortfolioTitle.trim()) return;
    const title = newPortfolioTitle.trim();
    const domainFocus = newPortfolioFocus.trim() || 'Agricultural Equipment & Machinery';

    if (!user) {
      const guestPf: Portfolio = {
        id: makeSafeId('pf'),
        ownerId: 'guest',
        title,
        description: 'Session portfolio',
        domainFocus,
        widgetOrder: DEFAULT_WIDGET_ORDER,
        hiddenWidgets: [],
        wideWidgets: DEFAULT_WIDE_WIDGETS,
      };
      setPortfolios((prev) => [...prev, guestPf]);
      setActivePortfolioId(guestPf.id);
      setDocuments([]);
      setComparisons([]);
      setShowNewPortfolioForm(false);
      setNewPortfolioTitle('');
      setNewPortfolioFocus('');
      return;
    }

    const created = await createPortfolioDoc(user.uid, {
      title,
      description: 'Saved research portfolio',
      domainFocus,
      widgetOrder: DEFAULT_WIDGET_ORDER,
      hiddenWidgets: [],
      wideWidgets: DEFAULT_WIDE_WIDGETS,
    });
    setPortfolios((prev) => [...prev, created]);
    setActivePortfolioId(created.id);
    setDocuments([]);
    setComparisons([]);
    setShowNewPortfolioForm(false);
    setNewPortfolioTitle('');
    setNewPortfolioFocus('');
    showToast(`Created portfolio "${title}"`);
  };

  const handleSeedSamplePortfolio = async () => {
    if (!user) return;
    setIsLoadingWorkspace(true);
    try {
      const createdPf = await createPortfolioDoc(user.uid, {
        title: SAMPLE_PORTFOLIO.title,
        description: SAMPLE_PORTFOLIO.description,
        domainFocus: SAMPLE_PORTFOLIO.domainFocus,
        widgetOrder: DEFAULT_WIDGET_ORDER,
        hiddenWidgets: [],
        wideWidgets: DEFAULT_WIDE_WIDGETS,
      });
      const savedDocs: ResearchDocument[] = [];
      for (const sample of SAMPLE_DOCUMENTS) {
        const { id: _id, portfolioId: _p, ownerId: _o, ...rest } = sample;
        const saved = await saveResearchDocument(user.uid, createdPf.id, rest);
        savedDocs.push(saved);
      }
      setPortfolios((prev) => [...prev, createdPf]);
      setActivePortfolioId(createdPf.id);
      setDocuments(savedDocs);
      setSelectedDocId(savedDocs[0]?.id || '');
      showToast('Sample agricultural equipment portfolio saved to your account.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to save sample portfolio.');
    } finally {
      setIsLoadingWorkspace(false);
    }
  };

  const handleUpdateLayout = async (nextLayout: {
    widgetOrder: WidgetId[];
    hiddenWidgets: WidgetId[];
    wideWidgets: WidgetId[];
  }) => {
    setPortfolios((prev) =>
      prev.map((p) => (p.id === activePortfolio.id ? { ...p, ...nextLayout } : p))
    );
    if (user && !isGuestSamplePortfolio(activePortfolio.id)) {
      await updatePortfolioLayout(activePortfolio.id, nextLayout);
    }
  };

  const handleSearchSubmit = async (overrideQuery?: string) => {
    const activeQ = (overrideQuery ?? nlQuery).trim();
    if (!activeQ) return;
    publishGlobalSearch(activeQ, 'folio');
    setIsSearching(true);
    setErrorBanner(null);
    setActiveView('discover');
    try {
      const results = await searchNaturalLanguage(activeQ, sourceFilter);
      setSearchResults(results);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const searchSubmitRef = React.useRef(handleSearchSubmit);
  searchSubmitRef.current = handleSearchSubmit;

  React.useEffect(() => {
    if (isActive && selectedDoc?.canonicalId) {
      publishActivePatent(selectedDoc.canonicalId, 'folio', selectedDoc.title);
    }
  }, [isActive, selectedDoc?.canonicalId, selectedDoc?.title]);

  useWorkspaceGlobalSearch('folio', isActive, (syncedQuery) => {
    setNlQuery(syncedQuery);
    void searchSubmitRef.current(syncedQuery);
  });

  const handleUploadPdf = (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      setErrorBanner('Please choose a PDF file smaller than 10 MB.');
      return;
    }
    setIsUploadingPdf(true);
    setErrorBanner(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = String(reader.result || '').split(',')[1] || '';
        const res = await ingestPdfDocument(file.name, base64);
        await handleImportDocument(res.document, true);
        showToast(`Extracted "${res.document.title}" from PDF`);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'PDF extraction failed.');
      } finally {
        setIsUploadingPdf(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImportDocument = async (
    raw: Partial<ResearchDocument> & { canonicalId: string; title: string; sourceType: 'patent' | 'journal' | 'uploaded' },
    alreadyAnalyzed = false
  ) => {
    let aiData: {
      labels: string[];
      metadataLabels?: string[];
      domainCategory: string;
      maturityStage: string;
      summaryProblem: string;
      summaryMechanism: string;
      summaryClaims: string;
      summaryLimitations: string;
      trlLevel?: number;
      trlLabel?: string;
      trlConfidence?: number;
      trlRationale?: string;
    } = {
      labels: raw.labels || [],
      metadataLabels: raw.metadataLabels || [],
      domainCategory: raw.domainCategory || (raw.sourceType === 'patent' ? 'Patent Specification' : 'Academic Literature'),
      maturityStage: raw.maturityStage || 'Prototype / Lab',
      summaryProblem: raw.summaryProblem || '',
      summaryMechanism: raw.summaryMechanism || '',
      summaryClaims: raw.summaryClaims || '',
      summaryLimitations: raw.summaryLimitations || '',
      trlLevel: raw.trlLevel,
      trlLabel: raw.trlLabel,
      trlConfidence: raw.trlConfidence,
      trlRationale: raw.trlRationale,
    };

    if (!alreadyAnalyzed && (!aiData.labels.length || !aiData.summaryProblem || !aiData.trlLevel)) {
      try {
        const analyzed = await analyzeDocumentWithAI(raw);
        aiData = analyzed.analysis;
      } catch {
        // Proceed with bibliographic metadata if AI summary fails transiently
      }
    }

    const docPayload: Omit<ResearchDocument, 'id' | 'portfolioId' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
      sourceType: raw.sourceType,
      canonicalId: raw.canonicalId,
      sourceUrl: raw.sourceUrl || '',
      title: raw.title,
      abstract: raw.abstract || '',
      publicationDate: raw.publicationDate || '',
      filingDate: raw.filingDate || '',
      status: raw.status || 'Imported',
      creators: raw.creators || [],
      organizations: raw.organizations || [],
      classifications: raw.classifications || [],
      claims: raw.claims || [],
      figureUrls: raw.figureUrls || [],
      citedIds: raw.citedIds || [],
      labels: aiData.labels,
      metadataLabels: aiData.metadataLabels || [],
      domainCategory: aiData.domainCategory,
      maturityStage: aiData.maturityStage,
      summaryProblem: aiData.summaryProblem,
      summaryMechanism: aiData.summaryMechanism,
      summaryClaims: aiData.summaryClaims,
      summaryLimitations: aiData.summaryLimitations,
      figureCaptions: raw.figureCaptions || [],
      notes: raw.notes || '',
      trlLevel: aiData.trlLevel,
      trlLabel: aiData.trlLabel,
      trlConfidence: aiData.trlConfidence,
      trlRationale: aiData.trlRationale,
      postalAddress: raw.postalAddress || '',
      postalAddressSource: raw.postalAddressSource || '',
      listedLocations: raw.listedLocations || [],
    };

    let createdDocId = '';
    if (user && !isGuestSamplePortfolio(activePortfolio.id)) {
      const saved = await saveResearchDocument(user.uid, activePortfolio.id, docPayload);
      createdDocId = saved.id;
      setDocuments((prev) => [saved, ...prev]);
      setSelectedDocId(saved.id);
    } else {
      const localDoc: ResearchDocument = {
        ...docPayload,
        id: makeSafeId('doc'),
        portfolioId: activePortfolio.id,
        ownerId: 'guest',
      };
      createdDocId = localDoc.id;
      setDocuments((prev) => [localDoc, ...prev]);
      setSelectedDocId(localDoc.id);
    }
    showToast(`Added ${raw.canonicalId} to portfolio`);

    if (raw.sourceType === 'patent' && !docPayload.postalAddress && createdDocId) {
      extractPatentPostalAddress({
        canonicalId: raw.canonicalId,
        sourceUrl: raw.sourceUrl,
        title: raw.title,
      })
        .then((addrRes) => {
          if (addrRes.found && addrRes.primaryPostalAddress) {
            void handleUpdateDocumentAddress(createdDocId, {
              postalAddress: addrRes.primaryPostalAddress,
              postalAddressSource: addrRes.postalAddressSource,
              listedLocations: addrRes.listedLocations,
            });
          }
        })
        .catch(() => {
          // Non-blocking best-effort background postal address extraction
        });
    }
  };

  const handleAnalyzeOne = async (doc: ResearchDocument) => {
    setAnalyzingDocId(doc.id);
    setErrorBanner(null);
    try {
      const res = await analyzeDocumentWithAI(doc);
      const updates = res.analysis;
      setDocuments((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, ...updates } : d))
      );
      if (user && !isGuestSamplePortfolio(activePortfolio.id)) {
        await updateDocumentAnalysisAndLabels(activePortfolio.id, doc.id, updates);
      }
      showToast(`Graded NASA TRL ${updates.trlLevel} & labels for ${doc.canonicalId}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setAnalyzingDocId(null);
    }
  };

  const handleBatchAutoLabel = async () => {
    setIsBatchLabelling(true);
    setErrorBanner(null);
    try {
      for (const doc of documents) {
        const res = await analyzeDocumentWithAI(doc);
        const updates = res.analysis;
        setDocuments((prev) =>
          prev.map((d) => (d.id === doc.id ? { ...d, ...updates } : d))
        );
        if (user && !isGuestSamplePortfolio(activePortfolio.id)) {
          await updateDocumentAnalysisAndLabels(activePortfolio.id, doc.id, updates);
        }
      }
      showToast('Completed NASA TRL grading and taxonomy labelling for portfolio.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Batch labelling interrupted.');
    } finally {
      setIsBatchLabelling(false);
    }
  };

  const handleUpdateLabels = async (docId: string, nextLabels: string[]) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === docId ? { ...d, labels: nextLabels } : d))
    );
    if (user && !isGuestSamplePortfolio(activePortfolio.id)) {
      await updateDocumentAnalysisAndLabels(activePortfolio.id, docId, { labels: nextLabels });
    }
  };

  const handleSaveNotes = async (docId: string, notes: string) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === docId ? { ...d, notes } : d))
    );
    if (user && !isGuestSamplePortfolio(activePortfolio.id)) {
      await updateDocumentAnalysisAndLabels(activePortfolio.id, docId, { notes });
    }
  };

  const handleUpdateDocumentAddress = async (
    docId: string,
    payload: {
      postalAddress: string;
      postalAddressSource: string;
      listedLocations?: Array<{ role: string; entity: string; address: string }>;
    }
  ) => {
    setDocuments((prev) =>
      prev.map((d) =>
        d.id === docId
          ? {
              ...d,
              postalAddress: payload.postalAddress,
              postalAddressSource: payload.postalAddressSource,
              listedLocations: payload.listedLocations ?? d.listedLocations,
            }
          : d
      )
    );
    if (user && !isGuestSamplePortfolio(activePortfolio.id)) {
      await updateDocumentAnalysisAndLabels(activePortfolio.id, docId, {
        postalAddress: payload.postalAddress,
        postalAddressSource: payload.postalAddressSource,
      });
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    if (user && !isGuestSamplePortfolio(activePortfolio.id)) {
      await deletePortfolioDocument(activePortfolio.id, docId);
    }
    showToast('Removed document from portfolio');
  };

  const handleRunNetworkIntelligence = async () => {
    setIsAnalyzingNetwork(true);
    setErrorBanner(null);
    try {
      const res = await analyzePortfolioNetwork(documents);
      setNetworkIntelligence(res.intelligence);
      showToast('Updated technology trajectory and entity links');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Intelligence synthesis failed.');
    } finally {
      setIsAnalyzingNetwork(false);
    }
  };

  const handleRefreshPatentFromGoogle = async (doc: ResearchDocument) => {
    setIsRefreshingPatent(true);
    setErrorBanner(null);
    try {
      const res = await fetchPatentFromGoogle(doc.sourceUrl || doc.canonicalId);
      const fresh = res.patent;
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === doc.id
            ? {
                ...d,
                figureUrls: fresh.figureUrls.length > 0 ? fresh.figureUrls : d.figureUrls,
                claims: fresh.claims.length > 0 ? fresh.claims : d.claims,
                abstract: fresh.abstract || d.abstract,
              }
            : d
        )
      );
      showToast(
        fresh.figureUrls.length > 0
          ? `Loaded ${fresh.figureUrls.length} figure(s) from patents.google.com`
          : `Refreshed specification for ${doc.canonicalId}`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to refresh patent from patents.google.com.');
    } finally {
      setIsRefreshingPatent(false);
    }
  };

  const handleSaveComparison = async (input: {
    title: string;
    targetDocId: string;
    referenceDocIds: string[];
    synthesis: string;
    rows: ComparisonRow[];
  }) => {
    if (user && activePortfolio.id !== SAMPLE_PORTFOLIO.id) {
      const saved = await saveComparisonMatrix(user.uid, activePortfolio.id, input);
      setComparisons((prev) => [saved, ...prev]);
    } else {
      const localCmp: ComparisonMatrix = {
        ...input,
        id: makeSafeId('cmp'),
        portfolioId: activePortfolio.id,
        ownerId: 'guest',
      };
      setComparisons((prev) => [localCmp, ...prev]);
    }
  };

  const handleSaveToLibrary = async (
    raw: Partial<ResearchDocument> & {
      canonicalId: string;
      title: string;
      sourceType: 'patent' | 'journal' | 'uploaded';
    },
    options?: {
      interestLevel?: InterestLevel;
      collectionTag?: string;
      notes?: string;
    }
  ) => {
    const normalizedId = raw.canonicalId.trim().toUpperCase();
    if (savedLibraryCanonicalIds.has(normalizedId)) {
      showToast(`${raw.canonicalId} is already in your Patent Library`);
      return;
    }

    let trlLevel = raw.trlLevel;
    let trlLabel = raw.trlLabel;
    let trlConfidence = raw.trlConfidence;

    if (typeof trlLevel !== 'number' && raw.id) {
      const resolved = resolveDocumentTrl(raw as ResearchDocument);
      trlLevel = resolved.level;
      trlLabel = resolved.label;
      trlConfidence = resolved.confidence;
    }

    const entryInput: Omit<PatentLibraryEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
      canonicalId: raw.canonicalId.trim(),
      sourceType: raw.sourceType,
      sourceUrl: raw.sourceUrl || '',
      title: raw.title,
      abstract: raw.abstract || '',
      filingDate: raw.filingDate || '',
      publicationDate: raw.publicationDate || '',
      status: raw.status || 'Saved',
      creators: raw.creators || [],
      organizations: raw.organizations || [],
      classifications: raw.classifications || [],
      labels: raw.labels || [],
      metadataLabels: raw.metadataLabels || [],
      domainCategory:
        raw.domainCategory || (raw.sourceType === 'patent' ? 'Patent Specification' : 'Academic Literature'),
      postalAddress: raw.postalAddress || '',
      interestLevel: options?.interestLevel || 'medium',
      collectionTag: options?.collectionTag ?? (activePortfolio.title.slice(0, 60) || 'General Library'),
      notes: options?.notes ?? raw.notes ?? '',
      sourcePortfolioTitle: activePortfolio.title || '',
      ...(typeof trlLevel === 'number' ? { trlLevel } : {}),
      ...(trlLabel ? { trlLabel } : {}),
      ...(typeof trlConfidence === 'number' ? { trlConfidence } : {}),
    };

    try {
      if (user) {
        const saved = await savePatentLibraryEntry(user.uid, entryInput);
        setLibraryEntries((prev) => [saved, ...prev]);
      } else {
        const nowIso = new Date().toISOString();
        const localEntry: PatentLibraryEntry = {
          ...entryInput,
          id: makeSafeId('lib'),
          ownerId: 'guest',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setLibraryEntries((prev) => {
          const next = [localEntry, ...prev];
          writeGuestLibrary(next);
          return next;
        });
      }
      showToast(`Saved ${raw.canonicalId} to Patent Library`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to save patent to library.');
    }
  };

  const handleUpdateLibraryEntry = async (
    entryId: string,
    updates: Partial<
      Pick<PatentLibraryEntry, 'interestLevel' | 'collectionTag' | 'notes' | 'labels'>
    >
  ) => {
    const nowIso = new Date().toISOString();
    setLibraryEntries((prev) => {
      const next = prev.map((entry) =>
        entry.id === entryId ? { ...entry, ...updates, updatedAt: nowIso } : entry
      );
      if (!user) writeGuestLibrary(next);
      return next;
    });

    if (user) {
      try {
        await updatePatentLibraryEntry(entryId, updates);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to update library entry.');
      }
    }
  };

  const handleDeleteLibraryEntry = async (entryId: string) => {
    setLibraryEntries((prev) => {
      const next = prev.filter((e) => e.id !== entryId);
      if (!user) writeGuestLibrary(next);
      return next;
    });
    if (user) {
      try {
        await deletePatentLibraryEntry(entryId);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to remove library entry.');
      }
    }
    showToast('Removed record from Patent Library');
  };

  const handleSaveCitationNodeToLibrary = async (node: {
    canonicalId: string;
    title: string;
    assignee: string;
    date: string;
    sourceUrl: string;
    portfolioDocId?: string;
  }) => {
    const portfolioMatch = node.portfolioDocId
      ? documents.find((d) => d.id === node.portfolioDocId)
      : documents.find(
          (d) => d.canonicalId.trim().toUpperCase() === node.canonicalId.trim().toUpperCase()
        );
    if (portfolioMatch) {
      await handleSaveToLibrary(portfolioMatch);
      return;
    }

    try {
      const fetched = await fetchPatentFromGoogle(node.canonicalId);
      await handleSaveToLibrary(fetched.patent, {
        interestLevel: 'medium',
        collectionTag: 'Citation Network',
      });
    } catch {
      await handleSaveToLibrary(
        {
          canonicalId: node.canonicalId,
          title: node.title || node.canonicalId,
          sourceType: 'patent',
          sourceUrl: node.sourceUrl,
          publicationDate: node.date,
          organizations: node.assignee ? [node.assignee] : [],
          status: 'Referenced Patent',
        },
        {
          interestLevel: 'medium',
          collectionTag: 'Citation Network',
        }
      );
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  const handleDownloadAppZip = async () => {
    if (isDownloadingAppZip) return;
    setIsDownloadingAppZip(true);
    setErrorBanner(null);
    try {
      const response = await fetch('/api/folio/export/app-source-zip', {
        method: 'GET',
        cache: 'no-store',
      });
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `Archive download failed (${response.status}).`);
      }
      const disposition = response.headers.get('Content-Disposition') || '';
      const matchedName = disposition.match(/filename="([a-zA-Z0-9._-]+)"/)?.[1];
      const dateStamp = new Date().toISOString().slice(0, 10);
      const filename = matchedName || `folio-and-claim-app-${dateStamp}.zip`;
      const blob = await response.blob();
      triggerBlobDownload(blob, filename);
      showToast(`Downloaded ${filename}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to generate app ZIP archive.');
    } finally {
      setIsDownloadingAppZip(false);
    }
  };

  const renderWidget = (id: WidgetId) => {
    switch (id) {
      case 'timeline':
        return (
          <TimelineWidget
            documents={documents}
            intelligence={networkIntelligence}
            isAnalyzing={isAnalyzingNetwork}
            onRunIntelligence={handleRunNetworkIntelligence}
            onSelectDocument={(docId) => {
              setSelectedDocId(docId);
              setActiveView('reader');
            }}
          />
        );
      case 'linkGraph':
      case 'citationGraph':
        return null;
      case 'autoLabels':
        return (
          <AutoLabelTableWidget
            documents={documents}
            analyzingDocId={analyzingDocId}
            isBatchLabelling={isBatchLabelling}
            onAutoLabelOne={handleAnalyzeOne}
            onAutoLabelAll={handleBatchAutoLabel}
            onUpdateLabels={handleUpdateLabels}
            onSelectDocument={(docId) => {
              setSelectedDocId(docId);
              setActiveView('reader');
            }}
            onDeleteDocument={handleDeleteDocument}
            savedLibraryIds={savedLibraryCanonicalIds}
            onSaveToLibrary={(doc) => void handleSaveToLibrary(doc)}
          />
        );
      case 'wordCloud':
        return (
          <WordCloudWidget
            documents={documents}
            onSelectDocument={(docId) => {
              setSelectedDocId(docId);
              setActiveView('reader');
            }}
          />
        );
      case 'summaries':
        return (
          <DocumentSummaryWidget
            documents={documents}
            selectedDoc={selectedDoc}
            onSelectDocId={setSelectedDocId}
            analyzingDocId={analyzingDocId}
            onAnalyzeDocument={handleAnalyzeOne}
            onSaveNotes={handleSaveNotes}
            savedLibraryIds={savedLibraryCanonicalIds}
            onSaveToLibrary={(doc) => void handleSaveToLibrary(doc)}
          />
        );
      case 'diagrams':
        return (
          <DiagramStudioWidget
            documents={documents}
            selectedDoc={selectedDoc}
            onSelectDocId={setSelectedDocId}
            onRefreshPatentFromGoogle={handleRefreshPatentFromGoogle}
            isRefreshingPatent={isRefreshingPatent}
          />
        );
      case 'analyst':
        return <AnalystWidget documents={documents} />;
    }
  };

  const effectiveWidgetOrder = useMemo(() => {
    const base: WidgetId[] = (activePortfolio.widgetOrder || []).filter(
      (id) => id !== 'linkGraph' && id !== 'citationGraph'
    );
    const missing = DEFAULT_WIDGET_ORDER.filter((id) => !base.includes(id));
    return [...base, ...missing];
  }, [activePortfolio.widgetOrder]);

  const effectiveWideWidgets = useMemo(() => {
    const base = activePortfolio.wideWidgets || [];
    const baseOrder = activePortfolio.widgetOrder || [];
    const extraWide = DEFAULT_WIDE_WIDGETS.filter(
      (id) => !baseOrder.includes(id) && !base.includes(id)
    );
    return [...base, ...extraWide];
  }, [activePortfolio.wideWidgets, activePortfolio.widgetOrder]);

  const visibleWidgets = effectiveWidgetOrder.filter(
    (id) => !activePortfolio.hiddenWidgets.includes(id)
  );

  const patentCount = documents.filter((d) => d.sourceType === 'patent').length;
  const journalCount = documents.filter((d) => d.sourceType !== 'patent').length;
  const orgCount = new Set(documents.flatMap((d) => d.organizations)).size;

  useEffect(() => {
    onDashboardDataChange?.({
      portfolioTitle: activePortfolio.title,
      portfolioFocus: activePortfolio.domainFocus || activePortfolio.title,
      documents,
      selectedDoc: selectedDoc ?? null,
    });
  }, [activePortfolio.title, activePortfolio.domainFocus, documents, selectedDoc, onDashboardDataChange]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {externalMode === 'folio' && (
        <TopBar
          activeView={activeView}
          onSelectView={setActiveView}
          user={user}
          authReady={authReady}
          onSignIn={handleSignIn}
          onSignOut={signOutUser}
          libraryCount={libraryEntries.length}
        />
      )}

      <div className="flex-1 max-w-[1440px] w-full mx-auto flex">
        {/* Collapsible Portfolio Sidebar */}
        {sidebarOpen && (
          <aside className="w-[260px] shrink-0 border-r border-slate-200 bg-white p-4 hidden md:flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">Research Portfolios</span>
              <button
                type="button"
                onClick={() => setShowNewPortfolioForm((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>

            {showNewPortfolioForm && (
              <form onSubmit={handleCreatePortfolio} className="space-y-2 p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                <input
                  type="text"
                  value={newPortfolioTitle}
                  onChange={(e) => setNewPortfolioTitle(e.target.value)}
                  placeholder="Portfolio name"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  value={newPortfolioFocus}
                  onChange={(e) => setNewPortfolioFocus(e.target.value)}
                  placeholder="Domain focus"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 rounded cursor-pointer"
                  >
                    Create
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewPortfolioForm(false)}
                    className="px-2 py-1 text-xs text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-1">
              {portfolios.map((pf) => {
                const isActive = pf.id === activePortfolio.id;
                return (
                  <button
                    key={pf.id}
                    type="button"
                    onClick={() => handleSelectPortfolio(pf.id)}
                    className={`w-full text-left px-3 py-2 rounded-md text-xs transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 text-blue-800 font-semibold border border-blue-200'
                        : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <div className="truncate">{pf.title}</div>
                    <div className="text-[11px] font-normal text-slate-500 truncate mt-0.5">
                      {pf.domainFocus}
                    </div>
                  </button>
                );
              })}

              {user && portfolios.length === 0 && (
                <div className="p-3 border border-dashed border-slate-200 rounded-md space-y-2 text-xs text-slate-600">
                  <p>No saved portfolios in your account yet.</p>
                  <button
                    type="button"
                    onClick={handleSeedSamplePortfolio}
                    className="w-full px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded cursor-pointer"
                  >
                    Load Sample Portfolio
                  </button>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="text-xs font-semibold text-slate-800">Portfolio Snapshot</div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2 bg-slate-50 border border-slate-200/80 rounded">
                  <div className="text-[11px] text-slate-500">Patents</div>
                  <div className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                    {patentCount}
                  </div>
                </div>
                <div className="p-2 bg-slate-50 border border-slate-200/80 rounded">
                  <div className="text-[11px] text-slate-500">Journals</div>
                  <div className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                    {journalCount}
                  </div>
                </div>
                <div className="p-2 bg-slate-50 border border-slate-200/80 rounded col-span-2">
                  <div className="text-[11px] text-slate-500">Organizations Tracked</div>
                  <div className="text-sm font-mono tabular-nums font-semibold text-slate-900">
                    {orgCount}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex-1 overflow-y-auto">
              <div className="text-xs font-semibold text-slate-800 mb-2">
                Documents ({documents.length})
              </div>
              <div className="space-y-1">
                {documents.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      setSelectedDocId(doc.id);
                      setActiveView('reader');
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-colors cursor-pointer ${
                      selectedDoc?.id === doc.id
                        ? 'bg-slate-100 text-slate-900 font-medium'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-mono tabular-nums text-[10px] text-blue-700">
                      {doc.canonicalId}
                    </div>
                    <div className="truncate">{doc.title}</div>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}

        {/* Main Workspace Viewport */}
        <main className="flex-1 min-w-0 p-6 space-y-5">
          <SearchBar
            query={nlQuery}
            onQueryChange={setNlQuery}
            sourceFilter={sourceFilter}
            onSourceFilterChange={setSourceFilter}
            onSubmitSearch={handleSearchSubmit}
            onUploadPdf={handleUploadPdf}
            isSearching={isSearching}
            isUploading={isUploadingPdf}
          />

          {/* Workspace Control Strip */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                aria-label="Toggle portfolio sidebar"
                className="hidden md:inline-flex p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-200 rounded-md cursor-pointer"
              >
                {sidebarOpen ? (
                  <PanelLeftClose className="w-4 h-4" />
                ) : (
                  <PanelLeftOpen className="w-4 h-4" />
                )}
              </button>
              <div className="min-w-0">
                <h1 className="text-lg font-semibold text-slate-900 truncate">
                  {activePortfolio.title}
                </h1>
                <p className="text-xs text-slate-500 truncate">
                  {activePortfolio.domainFocus} · {documents.length} records ·{' '}
                  {user ? 'Cloud Synced' : 'Sample Workspace (Sign in to save)'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {activeView === 'dashboard' && (
                <>
                  <button
                    type="button"
                    onClick={handleBatchAutoLabel}
                    disabled={isBatchLabelling || documents.length === 0}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {isBatchLabelling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                    )}
                    <span>{isBatchLabelling ? 'Analyzing…' : 'Auto-Analyze All'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCustomizerOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                      customizerOpen
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Customize Dashboard</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => void handleDownloadAppZip()}
                disabled={isDownloadingAppZip}
                title="Download the complete source code of this app as a ZIP archive"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                {isDownloadingAppZip ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                ) : (
                  <FileArchive className="w-3.5 h-3.5 text-blue-700" />
                )}
                <span>{isDownloadingAppZip ? 'Packaging ZIP…' : 'Download App ZIP'}</span>
              </button>
            </div>
          </div>

          {errorBanner && (
            <div className="flex items-center justify-between gap-3 bg-red-50 border border-red-200 text-red-700 rounded-md px-4 py-2.5 text-xs">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="font-medium underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {customizerOpen && activeView === 'dashboard' && (
            <DashboardCustomizer
              widgetOrder={effectiveWidgetOrder}
              hiddenWidgets={activePortfolio.hiddenWidgets}
              wideWidgets={effectiveWideWidgets}
              onChangeLayout={handleUpdateLayout}
              onClose={() => setCustomizerOpen(false)}
            />
          )}

          {isLoadingWorkspace ? (
            <div className="py-16 flex items-center justify-center text-sm text-slate-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading research portfolio…</span>
            </div>
          ) : activeView === 'dashboard' ? (
            visibleWidgets.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-200 rounded-lg p-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">All dashboard tools are currently hidden.</p>
                <button
                  type="button"
                  onClick={() => setCustomizerOpen(true)}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md cursor-pointer"
                >
                  Customize Dashboard
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
                {visibleWidgets.map((widgetId) => {
                  const isWide = effectiveWideWidgets.includes(widgetId);
                  return (
                    <div
                      key={widgetId}
                      className={isWide ? 'xl:col-span-2' : 'xl:col-span-1'}
                    >
                      {renderWidget(widgetId)}
                    </div>
                  );
                })}
              </div>
            )
          ) : activeView === 'discover' ? (
            <DiscoverView
              searchResults={searchResults}
              isSearching={isSearching}
              existingIds={existingCanonicalIds}
              onImportDocument={handleImportDocument}
              savedLibraryIds={savedLibraryCanonicalIds}
              onSaveToLibrary={handleSaveToLibrary}
            />
          ) : activeView === 'reader' ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
              <DocumentSummaryWidget
                documents={documents}
                selectedDoc={selectedDoc}
                onSelectDocId={setSelectedDocId}
                analyzingDocId={analyzingDocId}
                onAnalyzeDocument={handleAnalyzeOne}
                onSaveNotes={handleSaveNotes}
                savedLibraryIds={savedLibraryCanonicalIds}
                onSaveToLibrary={(doc) => void handleSaveToLibrary(doc)}
              />
              <DiagramStudioWidget
                documents={documents}
                selectedDoc={selectedDoc}
                onSelectDocId={setSelectedDocId}
                onRefreshPatentFromGoogle={handleRefreshPatentFromGoogle}
                isRefreshingPatent={isRefreshingPatent}
              />
            </div>
          ) : activeView === 'links' ? (
            <LinkAnalysisHubView
              documents={documents}
              intelligence={networkIntelligence}
              isAnalyzing={isAnalyzingNetwork}
              onRunIntelligence={handleRunNetworkIntelligence}
              onSelectDocument={(docId) => {
                setSelectedDocId(docId);
                setActiveView('reader');
              }}
              onImportPatent={async (patent) => {
                await handleImportDocument(patent);
              }}
              onImportPatentById={async (canonicalId) => {
                try {
                  const res = await fetchPatentFromGoogle(canonicalId);
                  await handleImportDocument(res.patent);
                } catch (err) {
                  setErrorBanner(
                    err instanceof Error
                      ? err.message
                      : `Unable to import patent ${canonicalId} from patents.google.com.`
                  );
                }
              }}
              savedLibraryIds={savedLibraryCanonicalIds}
              onSaveCitationNodeToLibrary={handleSaveCitationNodeToLibrary}
            />
          ) : activeView === 'geospatial' ? (
            <GeospatialMapView
              documents={documents}
              selectedDoc={selectedDoc}
              onSelectDocId={setSelectedDocId}
              onOpenReader={(docId) => {
                setSelectedDocId(docId);
                setActiveView('reader');
              }}
              onUpdateDocumentAddress={handleUpdateDocumentAddress}
            />
          ) : activeView === 'library' ? (
            <PatentLibraryView
              entries={libraryEntries}
              portfolioDocuments={documents}
              activePortfolioTitle={activePortfolio.title}
              isSignedIn={Boolean(user)}
              isLoading={isLoadingLibrary}
              onSaveDocumentToLibrary={handleSaveToLibrary}
              onUpdateEntry={handleUpdateLibraryEntry}
              onDeleteEntry={handleDeleteLibraryEntry}
              onOpenInReader={(canonicalId) => {
                const match = documents.find(
                  (d) => d.canonicalId.trim().toUpperCase() === canonicalId.trim().toUpperCase()
                );
                if (match) {
                  setSelectedDocId(match.id);
                  setActiveView('reader');
                }
              }}
            />
          ) : (
            <CompareView
              documents={documents}
              savedComparisons={comparisons}
              onSaveComparison={handleSaveComparison}
            />
          )}
        </main>
      </div>

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-md shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App({
  isActive = true,
  externalMode = 'folio',
  onDashboardDataChange,
}: {
  isActive?: boolean;
  externalMode?: 'folio' | 'dashboard' | 'links';
  onDashboardDataChange?: (snapshot: DashboardDataSnapshot) => void;
} = {}) {
  return (
    <ErrorBoundary>
      <WorkspaceApp
        isActive={isActive}
        externalMode={externalMode}
        onDashboardDataChange={onDashboardDataChange}
      />
    </ErrorBoundary>
  );
}
