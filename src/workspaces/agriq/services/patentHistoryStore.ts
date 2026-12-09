import { parseTrlFromText } from '../data/nasaTrl.ts';
import { DiscoveryCandidate, PatentDossier, SavedPatentEntry } from '../types.ts';

const BOOKMARKS_KEY = 'agriscope_bookmarked_patents_v1';
const RECENTS_KEY = 'agriscope_recent_patents_v1';
const MAX_RECENT_ITEMS = 20;

export function normalizePatentKey(patentNumber?: string, fallbackId?: string): string {
  const raw = (patentNumber || fallbackId || '').trim();
  const compact = raw.replace(/[\s,/-]+/g, '').toUpperCase();
  if (compact && compact !== 'DRAFTAUDIT' && compact !== 'UPLOADEDFIGUREDRAFT') {
    return compact;
  }
  return (fallbackId || `patent-${Date.now()}`).trim();
}

export function getDossierDiagramSummary(dossier: PatentDossier): {
  hasDiagrams: boolean;
  diagramCount: number;
} {
  const uploadedCount =
    dossier.uploadedDiagrams?.length ?? (dossier.uploadedFigureDataUri ? 1 : 0);
  const fetchedCount = dossier.fetchedFigures?.length ?? 0;
  const total = uploadedCount + fetchedCount;
  const hasPdfDiagrams =
    Boolean(dossier.uploadedPdfDataUri) &&
    !dossier.renderBlocked &&
    Boolean(dossier.figuresFetchedAttempted);
  return {
    hasDiagrams: total > 0 || hasPdfDiagrams,
    diagramCount: total,
  };
}

export function dossierToHistoryEntry(dossier: PatentDossier): SavedPatentEntry {
  const { hasDiagrams, diagramCount } = getDossierDiagramSummary(dossier);
  return {
    key: normalizePatentKey(dossier.patentNumber, dossier.id),
    dossierId: dossier.id,
    patentNumber: dossier.patentNumber,
    title: dossier.title,
    sourceType: dossier.sourceType,
    baselineEquipment: dossier.baselineEquipment,
    abstract: dossier.abstract,
    sourceUrls: dossier.sourceUrls,
    hasDiagrams: dossier.figuresFetchedAttempted || dossier.renderBlocked ? hasDiagrams : undefined,
    diagramCount,
    trlLevel: dossier.trlLevel ?? parseTrlFromText(dossier.strategicData?.readinessLevel, 5),
    trlLabel: dossier.trlLabel || dossier.strategicData?.readinessLevel,
    trlRationale: dossier.trlRationale,
  };
}

export function candidateToHistoryEntry(
  candidate: DiscoveryCandidate,
  baselineEquipment: string,
): SavedPatentEntry {
  return {
    key: normalizePatentKey(candidate.identifier, candidate.id),
    patentNumber: candidate.identifier,
    title: candidate.title,
    sourceType: candidate.sourceType,
    baselineEquipment,
    abstract: candidate.abstract,
    sourceUrls: candidate.sourceUrls,
    hasDiagrams: candidate.hasDiagrams,
    diagramCount: candidate.diagramCount,
    trlLevel: candidate.trlLevel,
    trlLabel: candidate.trlLabel,
    trlRationale: candidate.trlRationale,
    candidateSnapshot: candidate,
  };
}

function readStoredList(storageKey: string): SavedPatentEntry[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedPatentEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.key === 'string' &&
        typeof item.title === 'string',
    );
  } catch {
    return [];
  }
}

function writeStoredList(storageKey: string, items: SavedPatentEntry[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(items));
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

export function loadBookmarkedPatents(): SavedPatentEntry[] {
  return readStoredList(BOOKMARKS_KEY);
}

export function saveBookmarkedPatents(items: SavedPatentEntry[]): void {
  writeStoredList(BOOKMARKS_KEY, items);
}

export function loadRecentPatents(): SavedPatentEntry[] {
  return readStoredList(RECENTS_KEY).slice(0, MAX_RECENT_ITEMS);
}

export function saveRecentPatents(items: SavedPatentEntry[]): void {
  writeStoredList(RECENTS_KEY, items.slice(0, MAX_RECENT_ITEMS));
}
