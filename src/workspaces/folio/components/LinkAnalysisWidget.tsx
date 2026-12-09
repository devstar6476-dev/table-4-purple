import { useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitBranch,
  GraduationCap,
  History,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  fetchInventorPatentHistory,
  fetchInventorScholarCrossRef,
  searchOrganizationPortfolio,
} from '../services/api';
import type {
  InventorPatentHistoryPayload,
  NetworkIntelligence,
  OrganizationSearchMode,
  OrganizationSearchPayload,
  PatentJournalCrossRef,
  ResearchDocument,
  ScholarCrossRefPayload,
  ScholarJournalRecord,
  SearchResultPayload,
} from '../types';

type DiscoveredPatent = SearchResultPayload['patents'][number];
type DiscoveredJournal = SearchResultPayload['journals'][number];
type DiscoveredRecord = DiscoveredPatent | DiscoveredJournal;

interface LinkAnalysisWidgetProps {
  documents: ResearchDocument[];
  intelligence: NetworkIntelligence | null;
  isAnalyzing: boolean;
  onRunIntelligence: () => void;
  onSelectDocument: (docId: string) => void;
  onImportPatent?: (patent: DiscoveredRecord) => Promise<void>;
  onInspectPatentCitations?: (canonicalId: string) => void;
}

interface GraphNode {
  id: string;
  label: string;
  subLabel?: string;
  kind: 'org' | 'person' | 'patent' | 'journal';
  x: number;
  y: number;
  degree: number;
  docIds: string[];
  patentId?: string;
  year?: string;
  isExternalHistory?: boolean;
  discoveredPatent?: DiscoveredPatent;
  journalCanonicalId?: string;
  journalTitle?: string;
  journalVenue?: string;
  citationCount?: number;
  googleScholarUrl?: string;
  sourceUrl?: string;
  journalMatchKind?: 'authored' | 'topical_crossref';
  discoveredJournal?: ScholarJournalRecord;
}

interface GraphEdge {
  source: string;
  target: string;
  kind: 'affiliated' | 'invented' | 'history' | 'authored_journal' | 'journal_patent_crossref' | 'inferred';
  label: string;
  matchScore?: number;
}

interface PatentHistoryEntry {
  key: string;
  canonicalId: string;
  title: string;
  abstract?: string;
  filingDate: string;
  publicationDate: string;
  status: string;
  sourceUrl: string;
  creators: string[];
  organizations: string[];
  labels?: string[];
  inPortfolioDocId?: string;
  discoveredPatent?: DiscoveredPatent;
}

function getYearFromDates(filing?: string, pub?: string): string {
  const raw = filing || pub || '';
  const m = raw.match(/^(\d{4})/);
  return m ? m[1] : '';
}

function safeHref(rawUrl?: string): string {
  if (!rawUrl) return 'https://scholar.google.com/';
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback below
  }
  return 'https://scholar.google.com/';
}

function makeJournalNodeKey(canonicalId: string): string {
  return `journal:${canonicalId.trim().toLowerCase()}`;
}

export function LinkAnalysisWidget({
  documents,
  intelligence,
  isAnalyzing,
  onRunIntelligence,
  onSelectDocument,
  onImportPatent,
  onInspectPatentCitations,
}: LinkAnalysisWidgetProps) {
  const [filterKind, setFilterKind] = useState<
    'all' | 'scholar_crossref' | 'patent_history' | 'org' | 'person'
  >('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const [historyCache, setHistoryCache] = useState<Record<string, InventorPatentHistoryPayload>>({});
  const [loadingInventorKey, setLoadingInventorKey] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [importingPatentId, setImportingPatentId] = useState<string | null>(null);

  // Google Scholar academic journals & patent cross-reference state
  const [scholarCache, setScholarCache] = useState<Record<string, ScholarCrossRefPayload>>({});
  const [loadingScholarKey, setLoadingScholarKey] = useState<string | null>(null);
  const [scholarError, setScholarError] = useState<string | null>(null);
  const [scholarKeywordInput, setScholarKeywordInput] = useState('');
  const [personInspectorTab, setPersonInspectorTab] = useState<'patents' | 'scholar'>('patents');

  // Expandable Organization Search state
  const [orgSearchExpanded, setOrgSearchExpanded] = useState(true);
  const [orgAdvancedOpen, setOrgAdvancedOpen] = useState(false);
  const [orgSearchMode, setOrgSearchMode] = useState<OrganizationSearchMode>('patents');
  const [orgKeywords, setOrgKeywords] = useState('');
  const [orgCpcCode, setOrgCpcCode] = useState('');
  const [orgJurisdiction, setOrgJurisdiction] = useState('ALL');
  const [orgStatusFilter, setOrgStatusFilter] = useState<'all' | 'granted' | 'application'>('all');
  const [orgYearFrom, setOrgYearFrom] = useState('');
  const [orgYearTo, setOrgYearTo] = useState('');
  const [orgSearchCache, setOrgSearchCache] = useState<Record<string, OrganizationSearchPayload>>({});
  const [loadingOrgKey, setLoadingOrgKey] = useState<string | null>(null);
  const [orgSearchError, setOrgSearchError] = useState<string | null>(null);

  // Build lookup of portfolio documents by normalized canonicalId
  const portfolioByCanonical = useMemo(() => {
    const map = new Map<string, ResearchDocument>();
    for (const d of documents) {
      map.set(d.canonicalId.trim().toUpperCase(), d);
    }
    return map;
  }, [documents]);

  const { nodes, edges, personPatentMap, allCrossRefs } = useMemo(() => {
    const orgMap = new Map<string, { label: string; docIds: Set<string>; people: Set<string> }>();
    const personMap = new Map<
      string,
      { label: string; docIds: Set<string>; orgs: Set<string>; patentKeys: Set<string>; journalKeys: Set<string> }
    >();
    const patentMap = new Map<
      string,
      {
        canonicalId: string;
        label: string;
        year: string;
        sortDate: string;
        docId?: string;
        inventors: Set<string>;
        isExternalHistory: boolean;
        discoveredPatent?: DiscoveredPatent;
      }
    >();
    const journalMap = new Map<
      string,
      {
        canonicalId: string;
        title: string;
        shortLabel: string;
        venue: string;
        year: string;
        sortDate: string;
        citationCount?: number;
        docId?: string;
        sourceUrl: string;
        googleScholarUrl: string;
        authors: Set<string>;
        linkedPatents: Set<string>;
        anchorPerson?: string;
        isExternal: boolean;
        matchKind: 'authored' | 'topical_crossref';
        discoveredJournal?: ScholarJournalRecord;
      }
    >();

    const edgeList: GraphEdge[] = [];
    const seenEdges = new Set<string>();
    const collectedCrossRefs: PatentJournalCrossRef[] = [];
    const seenCrossRefKeys = new Set<string>();

    const addEdge = (
      source: string,
      target: string,
      kind: GraphEdge['kind'],
      label: string,
      matchScore?: number
    ) => {
      const key = `${source}__${target}__${kind}`;
      if (!seenEdges.has(key)) {
        seenEdges.add(key);
        edgeList.push({ source, target, kind, label, matchScore });
      }
    };

    const pushCrossRef = (xr: PatentJournalCrossRef) => {
      const key = `${xr.patentCanonicalId.toUpperCase()}__${xr.journalCanonicalId.toLowerCase()}`;
      if (!seenCrossRefKeys.has(key)) {
        seenCrossRefKeys.add(key);
        collectedCrossRefs.push(xr);
      }
    };

    // 1. Index portfolio documents (patents + academic journals), organizations, individuals
    for (const doc of documents) {
      const orgs = doc.organizations.slice(0, 4);
      const people = doc.creators.slice(0, 6);
      const isPatentLike = doc.sourceType === 'patent' || /^[A-Z]{2}\d{4,}/.test(doc.canonicalId);
      const isJournalLike = doc.sourceType === 'journal';
      const patNodeKey = `patent:${doc.canonicalId.trim().toUpperCase()}`;
      const jNodeKey = makeJournalNodeKey(doc.canonicalId);

      if (isPatentLike && !patentMap.has(patNodeKey)) {
        const year = getYearFromDates(doc.filingDate, doc.publicationDate);
        patentMap.set(patNodeKey, {
          canonicalId: doc.canonicalId,
          label: doc.canonicalId,
          year,
          sortDate: doc.filingDate || doc.publicationDate || '9999',
          docId: doc.id,
          inventors: new Set(),
          isExternalHistory: false,
        });
      }

      if (isJournalLike && !journalMap.has(jNodeKey)) {
        const year = getYearFromDates('', doc.publicationDate);
        const shortWords = doc.title.split(/\s+/).slice(0, 3).join(' ');
        journalMap.set(jNodeKey, {
          canonicalId: doc.canonicalId,
          title: doc.title,
          shortLabel: shortWords.length > 18 ? `${shortWords.slice(0, 16)}…` : shortWords,
          venue: doc.status || 'Academic Journal',
          year,
          sortDate: doc.publicationDate || '9999',
          docId: doc.id,
          sourceUrl: doc.sourceUrl || `https://scholar.google.com/scholar?q=${encodeURIComponent(`"${doc.title}"`)}`,
          googleScholarUrl: `https://scholar.google.com/scholar?q=${encodeURIComponent(`"${doc.title}"`)}`,
          authors: new Set(),
          linkedPatents: new Set(),
          isExternal: false,
          matchKind: 'authored',
        });
      }

      for (const org of orgs) {
        const key = `org:${org.toLowerCase()}`;
        if (!orgMap.has(key)) {
          orgMap.set(key, { label: org, docIds: new Set(), people: new Set() });
        }
        orgMap.get(key)!.docIds.add(doc.id);
        for (const p of people) {
          orgMap.get(key)!.people.add(`person:${p.toLowerCase()}`);
        }
      }

      for (const person of people) {
        const pKey = `person:${person.toLowerCase()}`;
        if (!personMap.has(pKey)) {
          personMap.set(pKey, {
            label: person,
            docIds: new Set(),
            orgs: new Set(),
            patentKeys: new Set(),
            journalKeys: new Set(),
          });
        }
        personMap.get(pKey)!.docIds.add(doc.id);

        if (isPatentLike) {
          personMap.get(pKey)!.patentKeys.add(patNodeKey);
          patentMap.get(patNodeKey)?.inventors.add(pKey);
          addEdge(pKey, patNodeKey, 'invented', doc.filingDate || doc.publicationDate || 'Inventor');
        }

        if (isJournalLike) {
          personMap.get(pKey)!.journalKeys.add(jNodeKey);
          const jEntry = journalMap.get(jNodeKey);
          if (jEntry) {
            jEntry.authors.add(pKey);
            if (!jEntry.anchorPerson) jEntry.anchorPerson = pKey;
          }
          addEdge(pKey, jNodeKey, 'authored_journal', doc.publicationDate || 'Scholar Paper');
        }

        for (const org of orgs) {
          const oKey = `org:${org.toLowerCase()}`;
          personMap.get(pKey)!.orgs.add(oKey);
          addEdge(pKey, oKey, 'affiliated', doc.canonicalId);
        }
      }
    }

    // 2. Merge live patents.google.com inventor histories loaded by the user into the graph
    for (const [pKey, payload] of Object.entries(historyCache)) {
      const personEntry = personMap.get(pKey);
      if (!personEntry) continue;
      for (const pat of payload.patents) {
        const normId = pat.canonicalId.trim().toUpperCase();
        const patNodeKey = `patent:${normId}`;
        const existingPortfolioDoc = portfolioByCanonical.get(normId);

        if (!patentMap.has(patNodeKey)) {
          patentMap.set(patNodeKey, {
            canonicalId: pat.canonicalId,
            label: pat.canonicalId,
            year: getYearFromDates(pat.filingDate, pat.publicationDate),
            sortDate: pat.filingDate || pat.publicationDate || '9999',
            docId: existingPortfolioDoc?.id,
            inventors: new Set([pKey]),
            isExternalHistory: !existingPortfolioDoc,
            discoveredPatent: pat,
          });
        } else {
          patentMap.get(patNodeKey)!.inventors.add(pKey);
        }

        personEntry.patentKeys.add(patNodeKey);
        addEdge(
          pKey,
          patNodeKey,
          existingPortfolioDoc ? 'invented' : 'history',
          pat.filingDate || pat.publicationDate || 'Patent History'
        );

        for (const coInv of pat.creators) {
          const coKey = `person:${coInv.toLowerCase()}`;
          if (coKey !== pKey && personMap.has(coKey)) {
            personMap.get(coKey)!.patentKeys.add(patNodeKey);
            patentMap.get(patNodeKey)!.inventors.add(coKey);
            addEdge(coKey, patNodeKey, 'history', pat.filingDate || 'Co-inventor');
          }
        }
      }
    }

    // 2b. Merge live organization search discoveries into the network graph
    for (const [oKey, payload] of Object.entries(orgSearchCache)) {
      const orgEntry = orgMap.get(oKey);
      if (!orgEntry) continue;
      for (const pat of payload.patents.slice(0, 6)) {
        const normId = pat.canonicalId.trim().toUpperCase();
        const patNodeKey = `patent:${normId}`;
        const existingPortfolioDoc = portfolioByCanonical.get(normId);

        if (!patentMap.has(patNodeKey)) {
          patentMap.set(patNodeKey, {
            canonicalId: pat.canonicalId,
            label: pat.canonicalId,
            year: getYearFromDates(pat.filingDate, pat.publicationDate),
            sortDate: pat.filingDate || pat.publicationDate || '9999',
            docId: existingPortfolioDoc?.id,
            inventors: new Set(),
            isExternalHistory: !existingPortfolioDoc,
            discoveredPatent: pat,
          });
        }

        addEdge(
          oKey,
          patNodeKey,
          existingPortfolioDoc ? 'affiliated' : 'history',
          pat.filingDate || pat.publicationDate || 'Assignee Filing'
        );

        for (const inv of pat.creators) {
          const invKey = `person:${inv.toLowerCase()}`;
          if (personMap.has(invKey)) {
            personMap.get(invKey)!.patentKeys.add(patNodeKey);
            patentMap.get(patNodeKey)!.inventors.add(invKey);
            addEdge(invKey, patNodeKey, 'history', pat.filingDate || 'Inventor');
          }
        }
      }
    }

    // 2c. Merge live Google Scholar academic journals & patent cross-references into the graph
    for (const [pKey, payload] of Object.entries(scholarCache)) {
      const personEntry = personMap.get(pKey);
      if (!personEntry) continue;

      for (const paper of payload.journals.slice(0, 6)) {
        const jNodeKey = makeJournalNodeKey(paper.canonicalId);
        const existingPortfolioDoc = portfolioByCanonical.get(paper.canonicalId.trim().toUpperCase());
        const year = getYearFromDates('', paper.publicationDate);
        const shortWords = paper.title.split(/\s+/).slice(0, 3).join(' ');

        if (!journalMap.has(jNodeKey)) {
          journalMap.set(jNodeKey, {
            canonicalId: paper.canonicalId,
            title: paper.title,
            shortLabel: shortWords.length > 18 ? `${shortWords.slice(0, 16)}…` : shortWords,
            venue: paper.venue || paper.status || 'Google Scholar Journal',
            year,
            sortDate: paper.publicationDate || '9999',
            citationCount: paper.citationCount,
            docId: existingPortfolioDoc?.id,
            sourceUrl: paper.sourceUrl || paper.googleScholarUrl,
            googleScholarUrl: paper.googleScholarUrl,
            authors: new Set(paper.matchKind === 'authored' ? [pKey] : []),
            linkedPatents: new Set(),
            anchorPerson: pKey,
            isExternal: !existingPortfolioDoc,
            matchKind: paper.matchKind,
            discoveredJournal: paper,
          });
        }

        const jEntry = journalMap.get(jNodeKey)!;
        if (paper.matchKind === 'authored') {
          jEntry.authors.add(pKey);
          personEntry.journalKeys.add(jNodeKey);
          addEdge(pKey, jNodeKey, 'authored_journal', paper.venue || 'Google Scholar');
        } else {
          personEntry.journalKeys.add(jNodeKey);
        }

        for (const xr of paper.crossReferences) {
          pushCrossRef(xr);
          const patKey = `patent:${xr.patentCanonicalId.trim().toUpperCase()}`;
          if (patentMap.has(patKey)) {
            jEntry.linkedPatents.add(patKey);
            addEdge(jNodeKey, patKey, 'journal_patent_crossref', xr.relationshipLabel, xr.matchScore);
          }
        }
      }
    }

    // 3. Add AI-inferred cross-document links if available
    if (intelligence?.inferredLinks) {
      for (const link of intelligence.inferredLinks) {
        const sOrg = `org:${link.sourceEntity.toLowerCase()}`;
        const sPer = `person:${link.sourceEntity.toLowerCase()}`;
        const tOrg = `org:${link.targetEntity.toLowerCase()}`;
        const tPer = `person:${link.targetEntity.toLowerCase()}`;
        const sourceId = orgMap.has(sOrg) ? sOrg : personMap.has(sPer) ? sPer : null;
        const targetId = orgMap.has(tOrg) ? tOrg : personMap.has(tPer) ? tPer : null;
        if (sourceId && targetId && sourceId !== targetId) {
          addEdge(sourceId, targetId, 'inferred', link.relationship);
        }
      }
    }

    const orgList = Array.from(orgMap.entries()).slice(0, 10);
    const personList = Array.from(personMap.entries())
      .sort(
        (a, b) =>
          b[1].patentKeys.size + b[1].journalKeys.size - (a[1].patentKeys.size + a[1].journalKeys.size) ||
          b[1].docIds.size - a[1].docIds.size
      )
      .slice(0, 14);

    const width = 820;
    const height = 430;
    const cx = width / 2;
    const cy = height / 2;

    const computedNodes: GraphNode[] = [];
    const personAngleMap = new Map<string, number>();

    // Inner ring: Organizations
    orgList.forEach(([id, entry], idx) => {
      const angle = (idx / Math.max(orgList.length, 1)) * Math.PI * 2 - Math.PI / 2;
      const rx = 100;
      const ry = 68;
      computedNodes.push({
        id,
        label: entry.label,
        kind: 'org',
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
        degree: entry.docIds.size,
        docIds: Array.from(entry.docIds),
      });
    });

    // Middle ring: Individuals (Inventors / Authors)
    const compactMiddle = filterKind === 'patent_history' || filterKind === 'scholar_crossref';
    personList.forEach(([id, entry], idx) => {
      const angle = (idx / Math.max(personList.length, 1)) * Math.PI * 2 - Math.PI / 2.4;
      personAngleMap.set(id, angle);
      const rx = compactMiddle ? 142 : 216;
      const ry = compactMiddle ? 98 : 124;
      computedNodes.push({
        id,
        label: entry.label,
        kind: 'person',
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
        degree: Math.max(entry.docIds.size, entry.patentKeys.size + entry.journalKeys.size),
        docIds: Array.from(entry.docIds),
      });
    });

    // Outer orbital ring: Patents & Academic Journals positioned adjacent to their primary inventor/author
    const placedOuter: Array<{
      key: string;
      itemKind: 'patent' | 'journal';
      baseAngle: number;
      sortDate: string;
    }> = [];
    const includedPeople = new Set(personList.map(([id]) => id));
    const orgAngleMap = new Map<string, number>();
    orgList.forEach(([id], idx) => {
      orgAngleMap.set(id, (idx / Math.max(orgList.length, 1)) * Math.PI * 2 - Math.PI / 2);
    });

    for (const [patKey, patEntry] of patentMap.entries()) {
      const primaryInv = Array.from(patEntry.inventors).find((inv) => includedPeople.has(inv));
      if (primaryInv) {
        placedOuter.push({
          key: patKey,
          itemKind: 'patent',
          baseAngle: personAngleMap.get(primaryInv) ?? 0,
          sortDate: patEntry.sortDate,
        });
      } else {
        const linkedOrgEdge = edgeList.find(
          (e) => e.target === patKey && e.source.startsWith('org:') && orgAngleMap.has(e.source)
        );
        if (linkedOrgEdge) {
          placedOuter.push({
            key: patKey,
            itemKind: 'patent',
            baseAngle: orgAngleMap.get(linkedOrgEdge.source) ?? 0,
            sortDate: patEntry.sortDate,
          });
        }
      }
    }

    for (const [jKey, jEntry] of journalMap.entries()) {
      const anchorPerson =
        (jEntry.anchorPerson && includedPeople.has(jEntry.anchorPerson)
          ? jEntry.anchorPerson
          : Array.from(jEntry.authors).find((a) => includedPeople.has(a))) || null;
      if (anchorPerson) {
        placedOuter.push({
          key: jKey,
          itemKind: 'journal',
          baseAngle: (personAngleMap.get(anchorPerson) ?? 0) + 0.12,
          sortDate: jEntry.sortDate,
        });
      } else {
        // Fallback angle from a linked patent's inventor
        const firstPat = Array.from(jEntry.linkedPatents)[0];
        const patObj = firstPat ? patentMap.get(firstPat) : undefined;
        const patInv = patObj
          ? Array.from(patObj.inventors).find((inv) => includedPeople.has(inv))
          : undefined;
        placedOuter.push({
          key: jKey,
          itemKind: 'journal',
          baseAngle: (patInv ? personAngleMap.get(patInv) ?? 0 : 0) + 0.16,
          sortDate: jEntry.sortDate,
        });
      }
    }

    // Group outer items by angle bucket to fan them cleanly without node collisions
    const byAngleBucket = new Map<string, typeof placedOuter>();
    for (const item of placedOuter) {
      const bucket = (Math.round(item.baseAngle * 4) / 4).toFixed(2);
      if (!byAngleBucket.has(bucket)) byAngleBucket.set(bucket, []);
      byAngleBucket.get(bucket)!.push(item);
    }

    for (const group of byAngleBucket.values()) {
      group.sort((a, b) => a.itemKind.localeCompare(b.itemKind) || a.sortDate.localeCompare(b.sortDate));
      const count = group.length;
      group.forEach((item, idx) => {
        const spread = Math.min(0.68, 0.16 * count);
        const offset = count === 1 ? 0 : (idx / (count - 1) - 0.5) * spread;
        const theta = item.baseAngle + offset;
        const tierBump = (idx % 2) * 20;
        const rx = (compactMiddle ? 316 : 348) + tierBump;
        const ry = (compactMiddle ? 170 : 184) + tierBump * 0.45;

        if (item.itemKind === 'patent') {
          const patEntry = patentMap.get(item.key)!;
          const docIds = patEntry.docId ? [patEntry.docId] : [];
          computedNodes.push({
            id: item.key,
            label: patEntry.canonicalId,
            subLabel: patEntry.year || undefined,
            kind: 'patent',
            x: Math.max(54, Math.min(width - 54, cx + Math.cos(theta) * rx)),
            y: Math.max(28, Math.min(height - 34, cy + Math.sin(theta) * ry)),
            degree: patEntry.inventors.size,
            docIds,
            patentId: patEntry.canonicalId,
            year: patEntry.year,
            isExternalHistory: patEntry.isExternalHistory,
            discoveredPatent: patEntry.discoveredPatent,
          });
        } else {
          const jEntry = journalMap.get(item.key)!;
          const docIds = jEntry.docId ? [jEntry.docId] : [];
          computedNodes.push({
            id: item.key,
            label: jEntry.shortLabel,
            subLabel: jEntry.year || 'Scholar',
            kind: 'journal',
            x: Math.max(58, Math.min(width - 58, cx + Math.cos(theta) * rx)),
            y: Math.max(28, Math.min(height - 34, cy + Math.sin(theta) * ry)),
            degree: Math.max(1, jEntry.authors.size + jEntry.linkedPatents.size),
            docIds,
            year: jEntry.year,
            isExternalHistory: jEntry.isExternal,
            journalCanonicalId: jEntry.canonicalId,
            journalTitle: jEntry.title,
            journalVenue: jEntry.venue,
            citationCount: jEntry.citationCount,
            googleScholarUrl: jEntry.googleScholarUrl,
            sourceUrl: jEntry.sourceUrl,
            journalMatchKind: jEntry.matchKind,
            discoveredJournal: jEntry.discoveredJournal,
          });
        }
      });
    }

    const filteredNodes = computedNodes.filter((n) => {
      if (filterKind === 'all') return true;
      if (filterKind === 'scholar_crossref') {
        return n.kind === 'person' || n.kind === 'patent' || n.kind === 'journal';
      }
      if (filterKind === 'patent_history') return n.kind === 'person' || n.kind === 'patent';
      return n.kind === filterKind;
    });

    const filteredIds = new Set(filteredNodes.map((n) => n.id));
    const validEdges = edgeList.filter(
      (e) => filteredIds.has(e.source) && filteredIds.has(e.target)
    );

    const pMap = new Map<string, string[]>();
    for (const [pk, entry] of personMap.entries()) {
      pMap.set(pk, Array.from(entry.patentKeys));
    }

    return {
      nodes: filteredNodes,
      edges: validEdges,
      personPatentMap: pMap,
      allCrossRefs: collectedCrossRefs,
    };
  }, [documents, intelligence, filterKind, historyCache, orgSearchCache, scholarCache, portfolioByCanonical]);

  const nodeLookup = useMemo(() => {
    const map = new Map<string, GraphNode>();
    for (const n of nodes) map.set(n.id, n);
    return map;
  }, [nodes]);

  const defaultSelectedNode = useMemo(() => {
    const firstInventorWithPatents = nodes.find(
      (n) => n.kind === 'person' && (personPatentMap.get(n.id)?.length || 0) > 0
    );
    return firstInventorWithPatents || nodes.find((n) => n.kind === 'person') || nodes[0] || null;
  }, [nodes, personPatentMap]);

  const selectedNode = selectedNodeId
    ? nodeLookup.get(selectedNodeId) || defaultSelectedNode
    : defaultSelectedNode;

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
  }, [edges, selectedNode]);

  const selectedDocs = useMemo(() => {
    if (!selectedNode) return [];
    const ids = new Set(selectedNode.docIds);
    return documents.filter((d) => ids.has(d.id));
  }, [documents, selectedNode]);

  // Chronological Patent History for a selected Individual
  const selectedIndividualHistory = useMemo((): PatentHistoryEntry[] => {
    if (!selectedNode || selectedNode.kind !== 'person') return [];
    const map = new Map<string, PatentHistoryEntry>();

    // Add portfolio patents for this individual
    for (const doc of selectedDocs) {
      if (doc.sourceType !== 'patent' && !/^[A-Z]{2}\d{4,}/.test(doc.canonicalId)) continue;
      const key = doc.canonicalId.trim().toUpperCase();
      map.set(key, {
        key,
        canonicalId: doc.canonicalId,
        title: doc.title,
        abstract: doc.abstract,
        filingDate: doc.filingDate,
        publicationDate: doc.publicationDate,
        status: doc.status || 'Patent Record',
        sourceUrl: doc.sourceUrl || `https://patents.google.com/patent/${doc.canonicalId}/en`,
        creators: doc.creators,
        organizations: doc.organizations,
        labels: doc.labels,
        inPortfolioDocId: doc.id,
      });
    }

    // Merge live patents.google.com history if fetched
    const cached = historyCache[selectedNode.id];
    if (cached) {
      for (const pat of cached.patents) {
        const key = pat.canonicalId.trim().toUpperCase();
        const portfolioDoc = portfolioByCanonical.get(key);
        if (!map.has(key)) {
          map.set(key, {
            key,
            canonicalId: pat.canonicalId,
            title: pat.title,
            abstract: pat.abstract,
            filingDate: pat.filingDate,
            publicationDate: pat.publicationDate,
            status: pat.status || 'Patent Record',
            sourceUrl: pat.sourceUrl || `https://patents.google.com/patent/${pat.canonicalId}/en`,
            creators: pat.creators,
            organizations: pat.organizations,
            inPortfolioDocId: portfolioDoc?.id,
            discoveredPatent: pat,
          });
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      const da = a.filingDate || a.publicationDate || '9999';
      const db = b.filingDate || b.publicationDate || '9999';
      return da.localeCompare(db);
    });
  }, [selectedNode, selectedDocs, historyCache, portfolioByCanonical]);

  const handleLoadInventorHistory = async (personNode: GraphNode) => {
    if (personNode.kind !== 'person') return;
    setLoadingInventorKey(personNode.id);
    setHistoryError(null);
    try {
      const linkedOrgs = Array.from(
        new Set(
          documents
            .filter((d) => personNode.docIds.includes(d.id))
            .flatMap((d) => d.organizations)
        )
      );
      const knownPatents = documents
        .filter((d) => personNode.docIds.includes(d.id) && d.sourceType === 'patent')
        .map((d) => d.canonicalId);

      const result = await fetchInventorPatentHistory({
        inventorName: personNode.label,
        organizations: linkedOrgs,
        knownPatentIds: knownPatents,
      });

      setHistoryCache((prev) => ({
        ...prev,
        [personNode.id]: result,
      }));
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to fetch inventor patent history.');
    } finally {
      setLoadingInventorKey(null);
    }
  };

  const handleLoadScholarCrossRef = async (personNode: GraphNode, overrideKeywords?: string) => {
    if (personNode.kind !== 'person') return;
    setLoadingScholarKey(personNode.id);
    setScholarError(null);
    setPersonInspectorTab('scholar');
    try {
      const personDocs = documents.filter((d) => personNode.docIds.includes(d.id));
      const linkedOrgs = Array.from(new Set(personDocs.flatMap((d) => d.organizations)));

      const patentPayloadMap = new Map<
        string,
        {
          canonicalId: string;
          title: string;
          abstract?: string;
          filingDate?: string;
          publicationDate?: string;
          creators?: string[];
          organizations?: string[];
          labels?: string[];
        }
      >();

      for (const doc of personDocs) {
        if (doc.sourceType === 'patent' || /^[A-Z]{2}\d{4,}/.test(doc.canonicalId)) {
          patentPayloadMap.set(doc.canonicalId.trim().toUpperCase(), {
            canonicalId: doc.canonicalId,
            title: doc.title,
            abstract: doc.abstract,
            filingDate: doc.filingDate,
            publicationDate: doc.publicationDate,
            creators: doc.creators,
            organizations: doc.organizations,
            labels: doc.labels,
          });
        }
      }

      const hist = historyCache[personNode.id];
      if (hist) {
        for (const p of hist.patents) {
          const key = p.canonicalId.trim().toUpperCase();
          if (!patentPayloadMap.has(key)) {
            patentPayloadMap.set(key, {
              canonicalId: p.canonicalId,
              title: p.title,
              abstract: p.abstract,
              filingDate: p.filingDate,
              publicationDate: p.publicationDate,
              creators: p.creators,
              organizations: p.organizations,
            });
          }
        }
      }

      // If this individual is an academic author with no local patents yet, cross-reference against portfolio patents
      if (patentPayloadMap.size === 0) {
        for (const doc of documents) {
          if (doc.sourceType === 'patent' || /^[A-Z]{2}\d{4,}/.test(doc.canonicalId)) {
            patentPayloadMap.set(doc.canonicalId.trim().toUpperCase(), {
              canonicalId: doc.canonicalId,
              title: doc.title,
              abstract: doc.abstract,
              filingDate: doc.filingDate,
              publicationDate: doc.publicationDate,
              creators: doc.creators,
              organizations: doc.organizations,
              labels: doc.labels,
            });
          }
        }
      }

      const result = await fetchInventorScholarCrossRef({
        personName: personNode.label,
        organizations: linkedOrgs,
        keywords: (overrideKeywords ?? scholarKeywordInput).trim() || undefined,
        patents: Array.from(patentPayloadMap.values()),
      });

      setScholarCache((prev) => ({
        ...prev,
        [personNode.id]: result,
      }));
    } catch (err) {
      setScholarError(
        err instanceof Error ? err.message : 'Unable to fetch Google Scholar academic journals.'
      );
    } finally {
      setLoadingScholarKey(null);
    }
  };

  const handleImportHistoricalPatent = async (patent: DiscoveredRecord) => {
    if (!onImportPatent) return;
    setImportingPatentId(patent.canonicalId);
    try {
      await onImportPatent(patent);
    } finally {
      setImportingPatentId(null);
    }
  };

  // Cross-references indexed by patent ID and by journal ID for instant lookup in inspectors
  const crossRefsByPatentId = useMemo(() => {
    const map = new Map<string, PatentJournalCrossRef[]>();
    for (const xr of allCrossRefs) {
      const key = xr.patentCanonicalId.trim().toUpperCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(xr);
    }
    return map;
  }, [allCrossRefs]);

  const crossRefsByJournalId = useMemo(() => {
    const map = new Map<string, PatentJournalCrossRef[]>();
    for (const xr of allCrossRefs) {
      const key = xr.journalCanonicalId.trim().toLowerCase();
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(xr);
    }
    return map;
  }, [allCrossRefs]);

  // Derive suggested CPC prefixes from an organization's local documents
  const selectedOrgCpcSuggestions = useMemo(() => {
    if (!selectedNode || selectedNode.kind !== 'org') return [];
    const set = new Set<string>();
    for (const doc of selectedDocs) {
      for (const code of doc.classifications || []) {
        const m = code.trim().toUpperCase().match(/^([A-HY]\d{2}[A-Z])/);
        if (m) set.add(m[1]);
      }
    }
    return Array.from(set).slice(0, 6);
  }, [selectedNode, selectedDocs]);

  const buildDynamicOrgPatentsUrl = (orgName: string) => {
    const params = new URLSearchParams();
    params.set('assignee', orgName);
    const qParts = [orgKeywords.trim(), orgCpcCode.trim()].filter(Boolean);
    if (qParts.length > 0) params.set('q', qParts.join(' '));
    if (orgJurisdiction !== 'ALL') params.set('country', orgJurisdiction);
    if (orgStatusFilter === 'granted') params.set('status', 'GRANT');
    if (orgStatusFilter === 'application') params.set('status', 'APPLICATION');
    if (/^\d{4}$/.test(orgYearFrom.trim())) params.set('after', `priority:${orgYearFrom.trim()}0101`);
    if (/^\d{4}$/.test(orgYearTo.trim())) params.set('before', `priority:${orgYearTo.trim()}1231`);
    return `https://patents.google.com/?${params.toString()}`;
  };

  const handleRunOrgSearch = async (
    orgNode: GraphNode,
    overrides?: {
      mode?: OrganizationSearchMode;
      keywords?: string;
      cpcCode?: string;
      jurisdiction?: string;
      statusFilter?: 'all' | 'granted' | 'application';
      yearFrom?: string;
      yearTo?: string;
    }
  ) => {
    if (orgNode.kind !== 'org') return;
    const activeMode = overrides?.mode ?? orgSearchMode;
    const activeKeywords = overrides?.keywords ?? orgKeywords;
    const activeCpc = overrides?.cpcCode ?? orgCpcCode;
    const activeJurisdiction = overrides?.jurisdiction ?? orgJurisdiction;
    const activeStatus = overrides?.statusFilter ?? orgStatusFilter;
    const activeYearFrom = overrides?.yearFrom ?? orgYearFrom;
    const activeYearTo = overrides?.yearTo ?? orgYearTo;

    if (overrides?.mode !== undefined) setOrgSearchMode(overrides.mode);
    if (overrides?.keywords !== undefined) setOrgKeywords(overrides.keywords);
    if (overrides?.cpcCode !== undefined) setOrgCpcCode(overrides.cpcCode);
    if (overrides?.jurisdiction !== undefined) setOrgJurisdiction(overrides.jurisdiction);
    if (overrides?.statusFilter !== undefined) setOrgStatusFilter(overrides.statusFilter);
    if (overrides?.yearFrom !== undefined) setOrgYearFrom(overrides.yearFrom);
    if (overrides?.yearTo !== undefined) setOrgYearTo(overrides.yearTo);

    setLoadingOrgKey(orgNode.id);
    setOrgSearchError(null);
    setOrgSearchExpanded(true);

    try {
      const knownPatents = documents
        .filter((d) => orgNode.docIds.includes(d.id) && d.sourceType === 'patent')
        .map((d) => d.canonicalId);

      const parsedFrom = /^\d{4}$/.test(activeYearFrom.trim()) ? Number(activeYearFrom.trim()) : undefined;
      const parsedTo = /^\d{4}$/.test(activeYearTo.trim()) ? Number(activeYearTo.trim()) : undefined;

      const result = await searchOrganizationPortfolio({
        organizationName: orgNode.label,
        mode: activeMode,
        keywords: activeKeywords.trim() || undefined,
        cpcCode: activeCpc.trim() || undefined,
        jurisdiction: activeJurisdiction,
        statusFilter: activeStatus,
        yearFrom: parsedFrom,
        yearTo: parsedTo,
        knownPatentIds: knownPatents,
      });

      setOrgSearchCache((prev) => ({
        ...prev,
        [orgNode.id]: result,
      }));
    } catch (err) {
      setOrgSearchError(
        err instanceof Error ? err.message : 'Unable to execute organization search.'
      );
    } finally {
      setLoadingOrgKey(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Automated Individual &amp; Organization Link Analysis
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Maps inventors, assignees, chronological patent histories, and cross-referenced Google Scholar academic journals
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                { id: 'all', label: 'All Links' },
                { id: 'scholar_crossref', label: 'Scholar & Patents' },
                { id: 'patent_history', label: 'Individuals & Patents' },
                { id: 'org', label: 'Organizations' },
                { id: 'person', label: 'Individuals' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterKind(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filterKind === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRunIntelligence}
            disabled={isAnalyzing || documents.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAnalyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{isAnalyzing ? 'Mapping Links…' : 'Resolve Cross-Links'}</span>
          </button>
        </div>
      </div>

      {documents.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-md">
          Add patents or academic journal articles to map individual patent histories, Google Scholar cross-references, and organization links.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Interactive SVG Network Canvas */}
          <div className="lg:col-span-7 border border-slate-200 rounded-md bg-slate-50/70 relative overflow-hidden min-h-[430px] flex flex-col">
            <div className="px-3.5 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-700 inline-block" />
                  <span>Organization</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
                  <span>Individual</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rotate-45 bg-amber-600 inline-block" />
                  <span>Patent</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-violet-700 inline-block" />
                  <span>Scholar Journal</span>
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.15).toFixed(2)))}
                  aria-label="Zoom out graph"
                  className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono tabular-nums text-[11px] text-slate-500 w-10 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}
                  aria-label="Zoom in graph"
                  className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  aria-label="Reset graph zoom"
                  className="p-1 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto flex items-center justify-center">
              <svg
                viewBox="0 0 820 430"
                className="w-full h-[390px] select-none transition-transform duration-150"
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }}
              >
                {/* Edges */}
                {edges.map((edge, idx) => {
                  const s = nodeLookup.get(edge.source);
                  const t = nodeLookup.get(edge.target);
                  if (!s || !t) return null;
                  const isHighlighted =
                    selectedNode && (edge.source === selectedNode.id || edge.target === selectedNode.id);

                  if (edge.kind === 'journal_patent_crossref') {
                    const mx = (s.x + t.x) / 2;
                    const my = (s.y + t.y) / 2;
                    const dx = t.x - s.x;
                    const dy = t.y - s.y;
                    const ctrlX = mx - dy * 0.18;
                    const ctrlY = my + dx * 0.18;
                    return (
                      <path
                        key={`${edge.source}-${edge.target}-${idx}`}
                        d={`M ${s.x} ${s.y} Q ${ctrlX} ${ctrlY} ${t.x} ${t.y}`}
                        fill="none"
                        stroke={isHighlighted ? '#6D28D9' : '#8B5CF6'}
                        strokeWidth={isHighlighted ? 2.4 : 1.35}
                        strokeDasharray="4 2"
                        opacity={selectedNode && !isHighlighted ? 0.2 : 0.92}
                      />
                    );
                  }

                  let strokeColor = '#CBD5E1';
                  if (edge.kind === 'invented') {
                    strokeColor = isHighlighted ? '#B45309' : '#D97706';
                  } else if (edge.kind === 'history') {
                    strokeColor = isHighlighted ? '#047857' : '#10B981';
                  } else if (edge.kind === 'authored_journal') {
                    strokeColor = isHighlighted ? '#5B21B6' : '#7C3AED';
                  } else if (edge.kind === 'inferred') {
                    strokeColor = '#7C3AED';
                  } else if (isHighlighted) {
                    strokeColor = '#1D4ED8';
                  }

                  return (
                    <line
                      key={`${edge.source}-${edge.target}-${idx}`}
                      x1={s.x}
                      y1={s.y}
                      x2={t.x}
                      y2={t.y}
                      stroke={strokeColor}
                      strokeWidth={isHighlighted ? 2.1 : 1.15}
                      strokeDasharray={
                        edge.kind === 'inferred'
                          ? '4 3'
                          : edge.kind === 'history'
                            ? '3 2'
                            : undefined
                      }
                      opacity={selectedNode && !isHighlighted ? 0.24 : 0.88}
                    />
                  );
                })}

                {/* Nodes */}
                {nodes.map((node) => {
                  const isSelected = selectedNode?.id === node.id;
                  const isConnected = connectedEdges.some(
                    (e) => e.source === node.id || e.target === node.id
                  );
                  const dimmed = Boolean(selectedNode && !isSelected && !isConnected);
                  const shortLabel =
                    node.label.length > 20 ? `${node.label.slice(0, 18)}…` : node.label;

                  return (
                    <g
                      key={node.id}
                      transform={`translate(${node.x}, ${node.y})`}
                      onClick={() => setSelectedNodeId(node.id)}
                      className="cursor-pointer"
                      opacity={dimmed ? 0.28 : 1}
                    >
                      {node.kind === 'org' ? (
                        <rect
                          x={-11}
                          y={-11}
                          width={22}
                          height={22}
                          rx={4}
                          fill={isSelected ? '#1D4ED8' : '#EFF6FF'}
                          stroke="#1D4ED8"
                          strokeWidth={isSelected ? 2.5 : 1.5}
                        />
                      ) : node.kind === 'patent' ? (
                        <g transform="rotate(45)">
                          <rect
                            x={-8}
                            y={-8}
                            width={16}
                            height={16}
                            rx={2}
                            fill={
                              isSelected
                                ? '#B45309'
                                : node.isExternalHistory
                                  ? '#FFFFFF'
                                  : '#FEF3C7'
                            }
                            stroke="#B45309"
                            strokeDasharray={node.isExternalHistory ? '3 2' : undefined}
                            strokeWidth={isSelected ? 2.5 : 1.5}
                          />
                        </g>
                      ) : node.kind === 'journal' ? (
                        <polygon
                          points="0,-11 10,-5.5 10,5.5 0,11 -10,5.5 -10,-5.5"
                          fill={
                            isSelected
                              ? '#6D28D9'
                              : node.journalMatchKind === 'authored'
                                ? '#F5F3FF'
                                : '#FFFFFF'
                          }
                          stroke="#6D28D9"
                          strokeDasharray={node.isExternalHistory ? '3 2' : undefined}
                          strokeWidth={isSelected ? 2.5 : 1.6}
                        />
                      ) : (
                        <circle
                          r={9 + Math.min(node.degree, 3) * 1.4}
                          fill={isSelected ? '#059669' : '#ECFDF5'}
                          stroke="#059669"
                          strokeWidth={isSelected ? 2.5 : 1.5}
                        />
                      )}
                      <text
                        y={node.kind === 'patent' || node.kind === 'journal' ? 21 : 23}
                        textAnchor="middle"
                        className={`text-[10px] ${
                          node.kind === 'patent'
                            ? 'fill-amber-900 font-mono font-medium'
                            : node.kind === 'journal'
                              ? 'fill-violet-900 font-medium'
                              : 'fill-slate-800 font-medium'
                        }`}
                      >
                        {shortLabel}
                      </text>
                      {(node.kind === 'patent' || node.kind === 'journal') && node.subLabel && (
                        <text
                          y={31}
                          textAnchor="middle"
                          className="fill-slate-500 font-mono text-[9px]"
                        >
                          {node.subLabel}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Entity, Patent History & Google Scholar Cross-Reference Inspector */}
          <div className="lg:col-span-5 border border-slate-200 rounded-md p-4 flex flex-col justify-between gap-4 bg-white">
            {selectedNode ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-xs font-medium text-slate-500">
                      {selectedNode.kind === 'org'
                        ? 'Organization / Assignee'
                        : selectedNode.kind === 'patent'
                          ? selectedNode.isExternalHistory
                            ? 'Discovered Historical Patent'
                            : 'Portfolio Patent Record'
                          : selectedNode.kind === 'journal'
                            ? selectedNode.journalMatchKind === 'authored'
                              ? 'Google Scholar Journal · Authored'
                              : 'Google Scholar Journal · Cross-Reference'
                            : 'Individual Inventor / Researcher'}
                    </span>
                    <h4 className="text-sm font-semibold text-slate-900 mt-0.5 leading-snug">
                      {selectedNode.kind === 'journal'
                        ? selectedNode.journalTitle || selectedNode.label
                        : selectedNode.label}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {selectedNode.kind === 'person'
                        ? `${selectedIndividualHistory.length} patent ${
                            selectedIndividualHistory.length === 1 ? 'record' : 'records'
                          } · ${scholarCache[selectedNode.id]?.journals.length ?? 0} Scholar journals · ${
                            connectedEdges.length
                          } links`
                        : selectedNode.kind === 'journal'
                          ? [
                              selectedNode.journalVenue,
                              selectedNode.year,
                              selectedNode.citationCount !== undefined
                                ? `${selectedNode.citationCount} citations`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : `${selectedDocs.length} linked ${
                              selectedDocs.length === 1 ? 'document' : 'documents'
                            } · ${connectedEdges.length} graph links`}
                    </p>
                  </div>

                  {selectedNode.kind === 'person' ? (
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadInventorHistory(selectedNode)}
                        disabled={loadingInventorKey === selectedNode.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {loadingInventorKey === selectedNode.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <History className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {loadingInventorKey === selectedNode.id
                            ? 'Patents…'
                            : historyCache[selectedNode.id]
                              ? 'Refresh Patents'
                              : 'Patent History'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleLoadScholarCrossRef(selectedNode)}
                        disabled={loadingScholarKey === selectedNode.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-violet-800 bg-violet-50 hover:bg-violet-100 border border-violet-200 disabled:opacity-50 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {loadingScholarKey === selectedNode.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <GraduationCap className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {loadingScholarKey === selectedNode.id
                            ? 'Cross-Ref…'
                            : scholarCache[selectedNode.id]
                              ? 'Refresh Scholar'
                              : 'Cross-Ref Scholar'}
                        </span>
                      </button>
                    </div>
                  ) : selectedNode.kind === 'org' ? (
                    <button
                      type="button"
                      onClick={() => setOrgSearchExpanded((v) => !v)}
                      aria-expanded={orgSearchExpanded}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Search Options</span>
                      {orgSearchExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  ) : null}
                </div>

                {/* Linked Entities Switcher */}
                <div className="border-t border-slate-100 pt-2.5">
                  <div className="text-xs font-medium text-slate-700 mb-1.5">
                    {selectedNode.kind === 'patent'
                      ? 'Inventors & Cross-Referenced Journals'
                      : selectedNode.kind === 'journal'
                        ? 'Linked Individuals & Cross-Referenced Patents'
                        : 'Linked Entities'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {connectedEdges
                      .filter((edge) => {
                        const otherId =
                          edge.source === selectedNode.id ? edge.target : edge.source;
                        const other = nodeLookup.get(otherId);
                        return Boolean(other);
                      })
                      .slice(0, 8)
                      .map((edge, idx) => {
                        const otherId =
                          edge.source === selectedNode.id ? edge.target : edge.source;
                        const other = nodeLookup.get(otherId)!;
                        return (
                          <button
                            key={`${otherId}-${idx}`}
                            type="button"
                            onClick={() => setSelectedNodeId(other.id)}
                            className={`text-xs px-2 py-1 border rounded transition-colors cursor-pointer ${
                              other.kind === 'journal'
                                ? 'bg-violet-50 hover:bg-violet-100 border-violet-200 text-violet-800'
                                : other.kind === 'patent'
                                  ? 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-900 font-mono'
                                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                            }`}
                          >
                            {other.label}
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Individual's Chronological Patent History + Google Scholar Cross-Reference */}
                {selectedNode.kind === 'person' ? (
                  <div className="border-t border-slate-100 pt-2.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                        <button
                          type="button"
                          onClick={() => setPersonInspectorTab('patents')}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                            personInspectorTab === 'patents'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Patent Record ({selectedIndividualHistory.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setPersonInspectorTab('scholar')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                            personInspectorTab === 'scholar'
                              ? 'bg-white text-violet-800 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <GraduationCap className="w-3 h-3" />
                          <span>
                            Google Scholar ({scholarCache[selectedNode.id]?.journals.length ?? 0})
                          </span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2.5 text-[11px]">
                        <a
                          href={safeHref(
                            historyCache[selectedNode.id]?.googlePatentsSearchUrl ||
                              `https://patents.google.com/?inventor=${encodeURIComponent(selectedNode.label)}`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          <span>Patents</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        <a
                          href={safeHref(
                            scholarCache[selectedNode.id]?.googleScholarAuthorUrl ||
                              `https://scholar.google.com/scholar?q=${encodeURIComponent(`author:"${selectedNode.label}"`)}`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-violet-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          <span>Scholar</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    {personInspectorTab === 'patents' ? (
                      <>
                        {historyError && (
                          <div className="px-2.5 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
                            {historyError}
                          </div>
                        )}

                        {selectedIndividualHistory.length === 0 ? (
                          <div className="text-xs text-slate-500 py-3">
                            No patent filings linked locally for this researcher. Click{' '}
                            <button
                              type="button"
                              onClick={() => handleLoadInventorHistory(selectedNode)}
                              className="text-blue-700 hover:underline font-medium cursor-pointer"
                            >
                              Patent History
                            </button>{' '}
                            to query patents.google.com, or{' '}
                            <button
                              type="button"
                              onClick={() => void handleLoadScholarCrossRef(selectedNode)}
                              className="text-violet-700 hover:underline font-medium cursor-pointer"
                            >
                              Cross-Ref Scholar
                            </button>{' '}
                            to map academic journals.
                          </div>
                        ) : (
                          <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
                            {selectedIndividualHistory.map((item) => {
                              const timelineText = [
                                item.filingDate ? `Filed ${item.filingDate}` : '',
                                item.publicationDate ? `Pub ${item.publicationDate}` : '',
                                item.status,
                              ]
                                .filter(Boolean)
                                .join(' · ');
                              const patCrossRefs = crossRefsByPatentId.get(item.key) || [];

                              return (
                                <div
                                  key={item.key}
                                  className="p-2.5 rounded border border-slate-200 hover:border-slate-300 transition-colors"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedNodeId(`patent:${item.key}`)}
                                      className="font-mono text-xs font-semibold text-amber-800 hover:underline tabular-nums cursor-pointer"
                                    >
                                      {item.canonicalId}
                                    </button>
                                    {item.inPortfolioDocId ? (
                                      <button
                                        type="button"
                                        onClick={() => onSelectDocument(item.inPortfolioDocId!)}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
                                        <span>Open Record</span>
                                      </button>
                                    ) : item.discoveredPatent && onImportPatent ? (
                                      <button
                                        type="button"
                                        onClick={() => handleImportHistoricalPatent(item.discoveredPatent!)}
                                        disabled={importingPatentId === item.canonicalId}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                                      >
                                        {importingPatentId === item.canonicalId ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Plus className="w-3 h-3" />
                                        )}
                                        <span>
                                          {importingPatentId === item.canonicalId
                                            ? 'Importing…'
                                            : 'Import'}
                                        </span>
                                      </button>
                                    ) : null}
                                  </div>

                                  <div className="text-xs font-medium text-slate-900 line-clamp-2 mt-0.5">
                                    {item.title}
                                  </div>

                                  <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                                    {timelineText}
                                    {item.organizations.length > 0
                                      ? ` · ${item.organizations[0]}`
                                      : ''}
                                  </div>

                                  {patCrossRefs.length > 0 && (
                                    <div className="mt-1.5 pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700">
                                        <Link2 className="w-3 h-3" />
                                        <span>
                                          {patCrossRefs.length} Scholar cross-ref
                                          {patCrossRefs.length === 1 ? '' : 's'}:
                                        </span>
                                      </span>
                                      {patCrossRefs.slice(0, 2).map((xr) => (
                                        <button
                                          key={`${xr.patentCanonicalId}-${xr.journalCanonicalId}`}
                                          type="button"
                                          onClick={() =>
                                            setSelectedNodeId(
                                              makeJournalNodeKey(xr.journalCanonicalId)
                                            )
                                          }
                                          className="text-[11px] text-violet-800 hover:underline truncate max-w-[200px] cursor-pointer"
                                          title={`${xr.journalTitle} (${xr.matchScore}% match)`}
                                        >
                                          {xr.journalTitle.slice(0, 34)}… ({xr.matchScore}%)
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="space-y-2.5">
                        {/* Topic refinement search bar for Google Scholar */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleLoadScholarCrossRef(selectedNode, scholarKeywordInput);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={scholarKeywordInput}
                            onChange={(e) => setScholarKeywordInput(e.target.value)}
                            placeholder="Refine Scholar topic (e.g. nozzle, reentry, seeding)…"
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded focus:outline-none focus:border-violet-600"
                          />
                          <button
                            type="submit"
                            disabled={loadingScholarKey === selectedNode.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {loadingScholarKey === selectedNode.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Search className="w-3 h-3" />
                            )}
                            <span>Cross-Ref</span>
                          </button>
                        </form>

                        {scholarError && (
                          <div className="px-2.5 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
                            {scholarError}
                          </div>
                        )}

                        {!scholarCache[selectedNode.id] ? (
                          <div className="p-3 rounded border border-dashed border-violet-200 bg-violet-50/40 text-xs text-slate-600 space-y-2">
                            <p>
                              Fetch peer-reviewed academic journals indexed for{' '}
                              <span className="font-medium text-slate-900">{selectedNode.label}</span>{' '}
                              and cross-reference technical concepts, co-authors, and prior-art timelines directly against their patent record.
                            </p>
                            <button
                              type="button"
                              onClick={() => void handleLoadScholarCrossRef(selectedNode)}
                              disabled={loadingScholarKey === selectedNode.id}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded transition-colors cursor-pointer"
                            >
                              {loadingScholarKey === selectedNode.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <GraduationCap className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {loadingScholarKey === selectedNode.id
                                  ? 'Cross-Referencing Google Scholar…'
                                  : 'Run Google Scholar Cross-Reference'}
                              </span>
                            </button>
                          </div>
                        ) : (
                          <>
                            {scholarCache[selectedNode.id].openAlexWorksCount !== undefined && (
                              <div className="text-[11px] text-slate-600 tabular-nums flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 bg-violet-50/60 border border-violet-100 rounded">
                                <span>
                                  Author Scholar Profile:{' '}
                                  <strong className="font-mono text-violet-900">
                                    {scholarCache[selectedNode.id].openAlexWorksCount}
                                  </strong>{' '}
                                  indexed works ·{' '}
                                  <strong className="font-mono text-violet-900">
                                    {scholarCache[selectedNode.id].openAlexCitedByCount ?? 0}
                                  </strong>{' '}
                                  citations
                                </span>
                                <a
                                  href={safeHref(scholarCache[selectedNode.id].googleScholarTopicUrl)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-violet-700 font-medium hover:underline whitespace-nowrap"
                                >
                                  <span>Google Scholar</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            )}

                            {scholarCache[selectedNode.id].journals.length === 0 ? (
                              <p className="text-xs text-slate-500 py-2">
                                No matching academic journals returned for this query. Try broadening the topic keywords above or opening Google Scholar directly.
                              </p>
                            ) : (
                              <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
                                {scholarCache[selectedNode.id].journals.map((journal) => {
                                  const jNodeKey = makeJournalNodeKey(journal.canonicalId);
                                  const inPortfolio = portfolioByCanonical.get(
                                    journal.canonicalId.trim().toUpperCase()
                                  );
                                  const topXref = journal.crossReferences[0];

                                  return (
                                    <div
                                      key={journal.canonicalId}
                                      className="p-2.5 rounded border border-slate-200 hover:border-violet-300 transition-colors space-y-1.5"
                                    >
                                      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                                        <span
                                          className={
                                            journal.matchKind === 'authored'
                                              ? 'font-semibold text-violet-800'
                                              : 'font-medium text-slate-600'
                                          }
                                        >
                                          {journal.matchKind === 'authored'
                                            ? 'Authored Journal'
                                            : 'Related Academic Journal'}
                                          {journal.publicationDate
                                            ? ` · ${journal.publicationDate.slice(0, 4)}`
                                            : ''}
                                          {journal.citationCount !== undefined
                                            ? ` · ${journal.citationCount} cites`
                                            : ''}
                                        </span>
                                        {topXref && (
                                          <span className="font-mono font-semibold text-violet-700">
                                            {topXref.matchScore}% match
                                          </span>
                                        )}
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => setSelectedNodeId(jNodeKey)}
                                        className="text-left text-xs font-medium text-slate-900 hover:text-violet-800 line-clamp-2 cursor-pointer"
                                      >
                                        {journal.title}
                                      </button>

                                      <div className="text-[11px] text-slate-500 truncate">
                                        {journal.venue || journal.status}
                                      </div>

                                      {journal.crossReferences.length > 0 && (
                                        <div className="pt-1 border-t border-slate-100 space-y-1">
                                          {journal.crossReferences.slice(0, 2).map((xr) => (
                                            <div
                                              key={`${xr.patentCanonicalId}-${xr.journalCanonicalId}`}
                                              className="text-[11px] text-slate-600 leading-snug"
                                            >
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setSelectedNodeId(
                                                    `patent:${xr.patentCanonicalId.trim().toUpperCase()}`
                                                  )
                                                }
                                                className="font-mono font-semibold text-amber-800 hover:underline mr-1 cursor-pointer"
                                              >
                                                {xr.patentCanonicalId}
                                              </button>
                                              <span>· {xr.temporalRelation}</span>
                                              {xr.sharedTerms.length > 0 && (
                                                <div className="text-[10px] text-slate-500 mt-0.5">
                                                  Shared concepts: {xr.sharedTerms.slice(0, 4).join(' · ')}
                                                </div>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      )}

                                      <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedNodeId(jNodeKey)}
                                          className="font-medium text-violet-700 hover:underline cursor-pointer"
                                        >
                                          Highlight on Map
                                        </button>

                                        {inPortfolio ? (
                                          <button
                                            type="button"
                                            onClick={() => onSelectDocument(inPortfolio.id)}
                                            className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline cursor-pointer"
                                          >
                                            <Check className="w-3 h-3" />
                                            <span>Open in Reader</span>
                                          </button>
                                        ) : onImportPatent ? (
                                          <button
                                            type="button"
                                            onClick={() => handleImportHistoricalPatent(journal)}
                                            disabled={importingPatentId === journal.canonicalId}
                                            className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline disabled:opacity-50 cursor-pointer"
                                          >
                                            {importingPatentId === journal.canonicalId ? (
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                              <Plus className="w-3 h-3" />
                                            )}
                                            <span>
                                              {importingPatentId === journal.canonicalId
                                                ? 'Importing…'
                                                : 'Import to Portfolio'}
                                            </span>
                                          </button>
                                        ) : null}

                                        <a
                                          href={safeHref(journal.googleScholarUrl)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 hover:underline"
                                        >
                                          <span>Google Scholar</span>
                                          <ExternalLink className="w-3 h-3" />
                                        </a>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ) : selectedNode.kind === 'org' ? (
                  <div className="border-t border-slate-100 pt-2.5 space-y-3">
                    {/* Expandable Organization Search Options Panel */}
                    <div className="border border-slate-200 rounded-md bg-slate-50/70 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setOrgSearchExpanded((v) => !v)}
                        aria-expanded={orgSearchExpanded}
                        className="w-full px-3 py-2 bg-white border-b border-slate-200/80 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          <Building2 className="w-3.5 h-3.5 text-blue-700" />
                          <span>Organization Search Options</span>
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <span>{orgSearchExpanded ? 'Collapse' : 'Expand'}</span>
                          {orgSearchExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </span>
                      </button>

                      {orgSearchExpanded && (
                        <div className="p-3 space-y-2.5">
                          {/* Quick One-Click Search Presets */}
                          <div className="space-y-1">
                            <div className="text-[11px] font-medium text-slate-600">
                              Quick Organization Queries
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={loadingOrgKey === selectedNode.id}
                                onClick={() =>
                                  handleRunOrgSearch(selectedNode, {
                                    mode: 'patents',
                                    yearFrom: '',
                                    yearTo: '',
                                  })
                                }
                                className="px-2 py-1 text-[11px] font-medium text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded transition-colors cursor-pointer disabled:opacity-50"
                              >
                                All Assignee Patents
                              </button>
                              <button
                                type="button"
                                disabled={loadingOrgKey === selectedNode.id}
                                onClick={() =>
                                  handleRunOrgSearch(selectedNode, {
                                    mode: 'patents',
                                    yearFrom: '2020',
                                    yearTo: '',
                                  })
                                }
                                className="px-2 py-1 text-[11px] font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Recent Filings (2020+)
                              </button>
                              <button
                                type="button"
                                disabled={loadingOrgKey === selectedNode.id}
                                onClick={() =>
                                  handleRunOrgSearch(selectedNode, {
                                    mode: 'co_assignees',
                                  })
                                }
                                className="px-2 py-1 text-[11px] font-medium text-violet-700 bg-white hover:bg-violet-50 border border-violet-200 rounded transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Co-Assignees &amp; Partners
                              </button>
                              <button
                                type="button"
                                disabled={loadingOrgKey === selectedNode.id}
                                onClick={() =>
                                  handleRunOrgSearch(selectedNode, {
                                    mode: 'academic',
                                  })
                                }
                                className="px-2 py-1 text-[11px] font-medium text-emerald-700 bg-white hover:bg-emerald-50 border border-emerald-200 rounded transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Academic Papers
                              </button>
                            </div>
                          </div>

                          {/* Keyword & Scope Row */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Search Scope
                              </label>
                              <select
                                value={orgSearchMode}
                                onChange={(e) =>
                                  setOrgSearchMode(e.target.value as OrganizationSearchMode)
                                }
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                              >
                                <option value="patents">Assignee Patents</option>
                                <option value="co_assignees">Co-Assignees &amp; Subsidiaries</option>
                                <option value="academic">Academic Publications</option>
                                <option value="all">Patents + Academic</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                Technical Keyword Filter
                              </label>
                              <input
                                type="text"
                                value={orgKeywords}
                                onChange={(e) => setOrgKeywords(e.target.value)}
                                placeholder="e.g. nozzle, heat shield, planter…"
                                className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                              />
                            </div>
                          </div>

                          {/* Expandable Advanced Filters Toggle */}
                          <div>
                            <button
                              type="button"
                              onClick={() => setOrgAdvancedOpen((v) => !v)}
                              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              <span>
                                {orgAdvancedOpen
                                  ? 'Hide Advanced Filters'
                                  : 'Advanced Filters (CPC, Jurisdiction, Status, Years)'}
                              </span>
                              {orgAdvancedOpen ? (
                                <ChevronUp className="w-3 h-3" />
                              ) : (
                                <ChevronDown className="w-3 h-3" />
                              )}
                            </button>

                            {orgAdvancedOpen && (
                              <div className="mt-2 pt-2 border-t border-slate-200/80 space-y-2">
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                      CPC Class
                                    </label>
                                    <input
                                      type="text"
                                      value={orgCpcCode}
                                      onChange={(e) => setOrgCpcCode(e.target.value)}
                                      placeholder="e.g. F02K, B64G"
                                      className="w-full px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                      Jurisdiction
                                    </label>
                                    <select
                                      value={orgJurisdiction}
                                      onChange={(e) => setOrgJurisdiction(e.target.value)}
                                      className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                                    >
                                      <option value="ALL">All Offices</option>
                                      <option value="US">US (USPTO)</option>
                                      <option value="EP">EP (European)</option>
                                      <option value="WO">WO (PCT)</option>
                                      <option value="CN">CN (CNIPA)</option>
                                      <option value="JP">JP (JPO)</option>
                                      <option value="KR">KR (KIPO)</option>
                                    </select>
                                  </div>
                                </div>

                                {selectedOrgCpcSuggestions.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className="text-[10px] text-slate-500">Portfolio CPCs:</span>
                                    {selectedOrgCpcSuggestions.map((code) => (
                                      <button
                                        key={code}
                                        type="button"
                                        onClick={() =>
                                          setOrgCpcCode((cur) => (cur === code ? '' : code))
                                        }
                                        className={`px-1.5 py-0.5 text-[10px] font-mono rounded border cursor-pointer ${
                                          orgCpcCode === code
                                            ? 'bg-blue-700 text-white border-blue-700'
                                            : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                                        }`}
                                      >
                                        {code}
                                      </button>
                                    ))}
                                  </div>
                                )}

                                <div className="grid grid-cols-3 gap-2">
                                  <div>
                                    <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                      Legal Status
                                    </label>
                                    <select
                                      value={orgStatusFilter}
                                      onChange={(e) =>
                                        setOrgStatusFilter(
                                          e.target.value as 'all' | 'granted' | 'application'
                                        )
                                      }
                                      className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                                    >
                                      <option value="all">All</option>
                                      <option value="granted">Granted</option>
                                      <option value="application">Application</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                      Year From
                                    </label>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      maxLength={4}
                                      value={orgYearFrom}
                                      onChange={(e) =>
                                        setOrgYearFrom(e.target.value.replace(/[^0-9]/g, ''))
                                      }
                                      placeholder="2015"
                                      className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-medium text-slate-500 mb-0.5">
                                      Year To
                                    </label>
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      maxLength={4}
                                      value={orgYearTo}
                                      onChange={(e) =>
                                        setOrgYearTo(e.target.value.replace(/[^0-9]/g, ''))
                                      }
                                      placeholder="2026"
                                      className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-white border border-slate-200 rounded focus:outline-none focus:border-blue-600"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Execute & Direct Google Patents Deep Link */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleRunOrgSearch(selectedNode)}
                              disabled={loadingOrgKey === selectedNode.id}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded transition-colors cursor-pointer"
                            >
                              {loadingOrgKey === selectedNode.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Search className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {loadingOrgKey === selectedNode.id
                                  ? 'Searching…'
                                  : 'Run Organization Search'}
                              </span>
                            </button>

                            <a
                              href={
                                orgSearchCache[selectedNode.id]?.googlePatentsSearchUrl ||
                                buildDynamicOrgPatentsUrl(selectedNode.label)
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline whitespace-nowrap"
                            >
                              <span>patents.google.com</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      )}
                    </div>

                    {orgSearchError && (
                      <div className="px-2.5 py-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
                        {orgSearchError}
                      </div>
                    )}

                    {/* Live Organization Search Results */}
                    {orgSearchCache[selectedNode.id] && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800">
                            Discovered Results (
                            {orgSearchCache[selectedNode.id].patents.length +
                              orgSearchCache[selectedNode.id].journals.length}
                            )
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Mode: {orgSearchCache[selectedNode.id].mode.replace('_', ' ')}
                          </span>
                        </div>

                        {orgSearchCache[selectedNode.id].discoveredCoAssignees.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] font-medium text-slate-500">
                              Partner / Co-Assignees:
                            </span>
                            {orgSearchCache[selectedNode.id].discoveredCoAssignees.map((co) => (
                              <span
                                key={co}
                                className="px-1.5 py-0.5 text-[10px] bg-violet-50 text-violet-800 border border-violet-200 rounded"
                              >
                                {co}
                              </span>
                            ))}
                          </div>
                        )}

                        {orgSearchCache[selectedNode.id].patents.length === 0 &&
                        orgSearchCache[selectedNode.id].journals.length === 0 ? (
                          <div className="text-xs text-slate-500 py-2">
                            No external records matched the current filters. Try clearing keywords or broadening the year range.
                          </div>
                        ) : (
                          <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
                            {orgSearchCache[selectedNode.id].patents.map((pat) => {
                              const existingDoc = portfolioByCanonical.get(
                                pat.canonicalId.trim().toUpperCase()
                              );
                              return (
                                <div
                                  key={pat.canonicalId}
                                  className="p-2 rounded border border-slate-200 bg-white space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-mono text-[11px] font-semibold text-amber-800 tabular-nums">
                                      {pat.canonicalId}
                                    </span>
                                    {existingDoc ? (
                                      <button
                                        type="button"
                                        onClick={() => onSelectDocument(existingDoc.id)}
                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
                                        <span>In Portfolio</span>
                                      </button>
                                    ) : onImportPatent ? (
                                      <button
                                        type="button"
                                        onClick={() => handleImportHistoricalPatent(pat)}
                                        disabled={importingPatentId === pat.canonicalId}
                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-900 disabled:opacity-50 cursor-pointer"
                                      >
                                        {importingPatentId === pat.canonicalId ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Plus className="w-3 h-3" />
                                        )}
                                        <span>
                                          {importingPatentId === pat.canonicalId
                                            ? 'Importing…'
                                            : 'Import'}
                                        </span>
                                      </button>
                                    ) : null}
                                  </div>
                                  <div className="text-xs font-medium text-slate-900 line-clamp-2">
                                    {pat.title}
                                  </div>
                                  <div className="text-[10px] text-slate-500 tabular-nums">
                                    {[
                                      pat.filingDate ? `Filed ${pat.filingDate}` : '',
                                      pat.publicationDate ? `Pub ${pat.publicationDate}` : '',
                                      pat.status,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                </div>
                              );
                            })}

                            {orgSearchCache[selectedNode.id].journals.map((paper) => {
                              const existingDoc = portfolioByCanonical.get(
                                paper.canonicalId.trim().toUpperCase()
                              );
                              return (
                                <div
                                  key={paper.canonicalId}
                                  className="p-2 rounded border border-emerald-200/80 bg-emerald-50/30 space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-emerald-800 truncate">
                                      <BookOpen className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{paper.canonicalId}</span>
                                    </span>
                                    {existingDoc ? (
                                      <button
                                        type="button"
                                        onClick={() => onSelectDocument(existingDoc.id)}
                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline shrink-0 cursor-pointer"
                                      >
                                        <Check className="w-3 h-3" />
                                        <span>Open</span>
                                      </button>
                                    ) : onImportPatent ? (
                                      <button
                                        type="button"
                                        onClick={() => handleImportHistoricalPatent(paper)}
                                        disabled={importingPatentId === paper.canonicalId}
                                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-900 disabled:opacity-50 shrink-0 cursor-pointer"
                                      >
                                        {importingPatentId === paper.canonicalId ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Plus className="w-3 h-3" />
                                        )}
                                        <span>
                                          {importingPatentId === paper.canonicalId
                                            ? 'Importing…'
                                            : 'Import'}
                                        </span>
                                      </button>
                                    ) : null}
                                  </div>
                                  <div className="text-xs font-medium text-slate-900 line-clamp-2">
                                    {paper.title}
                                  </div>
                                  <div className="text-[10px] text-slate-500 tabular-nums">
                                    {[paper.publicationDate, paper.status]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Local Portfolio Records for this Organization */}
                    <div>
                      <div className="text-xs font-medium text-slate-700 mb-1.5">
                        Portfolio Records ({selectedDocs.length})
                      </div>
                      <div className="space-y-1.5 max-h-[150px] overflow-y-auto">
                        {selectedDocs.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => onSelectDocument(doc.id)}
                            className="w-full text-left p-2 rounded border border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 transition-colors cursor-pointer"
                          >
                            <div className="text-[11px] font-mono text-blue-700 tabular-nums">
                              {doc.canonicalId} ·{' '}
                              {doc.filingDate
                                ? `Filed ${doc.filingDate}`
                                : doc.publicationDate || 'Undated'}
                            </div>
                            <div className="text-xs text-slate-800 line-clamp-1 mt-0.5">
                              {doc.title}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : selectedNode.kind === 'journal' ? (
                  <div className="border-t border-slate-100 pt-2.5 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedDocs[0] ? (
                        <button
                          type="button"
                          onClick={() => onSelectDocument(selectedDocs[0].id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded transition-colors cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Open in Reader</span>
                        </button>
                      ) : selectedNode.discoveredJournal && onImportPatent ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleImportHistoricalPatent(selectedNode.discoveredJournal!)
                          }
                          disabled={importingPatentId === selectedNode.journalCanonicalId}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-violet-700 hover:bg-violet-800 disabled:opacity-50 rounded transition-colors cursor-pointer"
                        >
                          {importingPatentId === selectedNode.journalCanonicalId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {importingPatentId === selectedNode.journalCanonicalId
                              ? 'Importing…'
                              : 'Import Journal to Portfolio'}
                          </span>
                        </button>
                      ) : null}

                      <a
                        href={safeHref(selectedNode.googleScholarUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-violet-700 bg-violet-50 hover:bg-violet-100 border border-violet-200 rounded transition-colors"
                      >
                        <span>Google Scholar</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>

                      {selectedNode.sourceUrl &&
                        selectedNode.sourceUrl !== selectedNode.googleScholarUrl && (
                          <a
                            href={safeHref(selectedNode.sourceUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded transition-colors"
                          >
                            <span>DOI / Publisher</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                    </div>

                    {selectedNode.discoveredJournal?.creators &&
                      selectedNode.discoveredJournal.creators.length > 0 && (
                        <div className="text-[11px] text-slate-600">
                          <span className="font-medium text-slate-700">Authors: </span>
                          {selectedNode.discoveredJournal.creators.slice(0, 6).join(', ')}
                        </div>
                      )}

                    {/* Cross-Referenced Patent Records */}
                    <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                      <div className="text-xs font-medium text-slate-700">
                        Cross-Referenced Patent Records
                      </div>
                      {(() => {
                        const xrefs =
                          crossRefsByJournalId.get(
                            (selectedNode.journalCanonicalId || '').toLowerCase()
                          ) || [];
                        if (xrefs.length === 0) {
                          return (
                            <p className="text-xs text-slate-500">
                              Select an individual node and run Google Scholar Cross-Ref to compute patent overlap scores for this publication.
                            </p>
                          );
                        }
                        return (
                          <div className="space-y-1.5 max-h-[190px] overflow-y-auto pr-1">
                            {xrefs.map((xr) => (
                              <div
                                key={`${xr.patentCanonicalId}-${xr.journalCanonicalId}`}
                                className="p-2 rounded border border-slate-200 hover:border-amber-300 transition-colors space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedNodeId(
                                        `patent:${xr.patentCanonicalId.trim().toUpperCase()}`
                                      )
                                    }
                                    className="font-semibold text-amber-800 hover:underline cursor-pointer"
                                  >
                                    {xr.patentCanonicalId}
                                  </button>
                                  <span className="text-violet-700 font-semibold">
                                    {xr.matchScore}% match
                                  </span>
                                </div>
                                <div className="text-xs text-slate-800 line-clamp-1">
                                  {xr.patentTitle}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {xr.relationshipLabel} · {xr.temporalRelation}
                                </div>
                                {xr.sharedTerms.length > 0 && (
                                  <div className="text-[10px] text-slate-500">
                                    Shared concepts: {xr.sharedTerms.join(' · ')}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                ) : (
                  <div className="border-t border-slate-100 pt-2.5 space-y-3">
                    <div>
                      <div className="text-xs font-medium text-slate-700 mb-1.5">
                        Patent Summary &amp; Action
                      </div>
                      {selectedNode.kind === 'patent' &&
                      selectedNode.isExternalHistory &&
                      selectedNode.discoveredPatent ? (
                        <div className="p-2.5 rounded border border-slate-200 space-y-2">
                          <div className="text-xs font-medium text-slate-900">
                            {selectedNode.discoveredPatent.title}
                          </div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {selectedNode.discoveredPatent.filingDate
                              ? `Filed ${selectedNode.discoveredPatent.filingDate}`
                              : 'Filing undated'}
                            {selectedNode.discoveredPatent.publicationDate
                              ? ` · Pub ${selectedNode.discoveredPatent.publicationDate}`
                              : ''}
                            {selectedNode.discoveredPatent.organizations[0]
                              ? ` · ${selectedNode.discoveredPatent.organizations[0]}`
                              : ''}
                          </div>
                          <div className="flex items-center gap-3 pt-1">
                            {onImportPatent && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleImportHistoricalPatent(selectedNode.discoveredPatent!)
                                }
                                disabled={importingPatentId === selectedNode.discoveredPatent.canonicalId}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded disabled:opacity-50 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>
                                  {importingPatentId === selectedNode.discoveredPatent.canonicalId
                                    ? 'Importing…'
                                    : 'Import to Portfolio'}
                                </span>
                              </button>
                            )}
                            <a
                              href={safeHref(selectedNode.discoveredPatent.sourceUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
                            >
                              <span>View Patent</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                          {selectedDocs.map((doc) => (
                            <div
                              key={doc.id}
                              className="p-2 rounded border border-slate-200 hover:border-blue-300 hover:bg-blue-50/20 transition-colors space-y-1.5"
                            >
                              <button
                                type="button"
                                onClick={() => onSelectDocument(doc.id)}
                                className="w-full text-left cursor-pointer"
                              >
                                <div className="text-[11px] font-mono text-blue-700 tabular-nums">
                                  {doc.canonicalId} ·{' '}
                                  {doc.filingDate
                                    ? `Filed ${doc.filingDate}`
                                    : doc.publicationDate || 'Undated'}
                                </div>
                                <div className="text-xs text-slate-800 line-clamp-1 mt-0.5">
                                  {doc.title}
                                </div>
                              </button>
                              <div className="flex flex-wrap items-center gap-3">
                                {onInspectPatentCitations &&
                                  (doc.sourceType === 'patent' ||
                                    /^[A-Z]{2}\d{4,}/i.test(doc.canonicalId)) && (
                                    <button
                                      type="button"
                                      onClick={() => onInspectPatentCitations(doc.canonicalId)}
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                                    >
                                      <GitBranch className="w-3 h-3" />
                                      <span>Focus in Citation Network</span>
                                    </button>
                                  )}
                                <a
                                  href={safeHref(
                                    `https://scholar.google.com/scholar?q=${encodeURIComponent(doc.title)}`
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 hover:underline"
                                >
                                  <GraduationCap className="w-3 h-3" />
                                  <span>Search Google Scholar</span>
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Cross-Referenced Google Scholar Journals for this Patent */}
                    {selectedNode.patentId && (
                      <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-700">
                            Cross-Referenced Scholar Journals
                          </span>
                          {(() => {
                            const primaryInventorEdge = connectedEdges.find(
                              (e) => e.source.startsWith('person:') || e.target.startsWith('person:')
                            );
                            const inventorId = primaryInventorEdge
                              ? primaryInventorEdge.source.startsWith('person:')
                                ? primaryInventorEdge.source
                                : primaryInventorEdge.target
                              : null;
                            const inventorNode = inventorId ? nodeLookup.get(inventorId) : null;
                            if (!inventorNode) return null;
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedNodeId(inventorNode.id);
                                  void handleLoadScholarCrossRef(inventorNode);
                                }}
                                className="text-[11px] font-medium text-violet-700 hover:underline cursor-pointer"
                              >
                                Cross-Ref via {inventorNode.label.split(' ')[0]}
                              </button>
                            );
                          })()}
                        </div>
                        {(() => {
                          const xrefs =
                            crossRefsByPatentId.get(selectedNode.patentId.trim().toUpperCase()) || [];
                          if (xrefs.length === 0) {
                            return (
                              <p className="text-[11px] text-slate-500">
                                No Google Scholar journals cross-referenced yet for this patent. Click an inventor or use the Cross-Ref action above to map related papers onto the graph.
                              </p>
                            );
                          }
                          return (
                            <div className="space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
                              {xrefs.map((xr) => (
                                <button
                                  key={`${xr.patentCanonicalId}-${xr.journalCanonicalId}`}
                                  type="button"
                                  onClick={() =>
                                    setSelectedNodeId(makeJournalNodeKey(xr.journalCanonicalId))
                                  }
                                  className="w-full text-left p-2 rounded border border-slate-200 hover:border-violet-300 hover:bg-violet-50/30 transition-colors cursor-pointer"
                                >
                                  <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                                    <span className="font-medium text-violet-800">
                                      {xr.relationshipLabel}
                                    </span>
                                    <span className="font-mono font-semibold text-violet-700">
                                      {xr.matchScore}%
                                    </span>
                                  </div>
                                  <div className="text-xs text-slate-800 line-clamp-1 mt-0.5">
                                    {xr.journalTitle}
                                  </div>
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    {xr.temporalRelation}
                                  </div>
                                </button>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Click any individual, organization, patent, or Scholar journal node in the network graph to inspect links and cross-references.
              </p>
            )}

            {intelligence && intelligence.inferredLinks.length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <div className="text-xs font-medium text-slate-700 mb-1">
                  AI-Inferred Cross-Document Links
                </div>
                <div className="space-y-1.5 max-h-[96px] overflow-y-auto">
                  {intelligence.inferredLinks.slice(0, 3).map((link, i) => (
                    <div key={i} className="text-[11px] text-slate-600 leading-snug">
                      <span className="font-medium text-slate-800">{link.sourceEntity}</span>
                      {' → '}
                      <span className="font-medium text-slate-800">{link.targetEntity}</span>
                      <span className="text-slate-500"> ({link.relationship})</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
