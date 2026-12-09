import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { getNasaTrlDefinition, parseTrlFromText } from '../data/nasaTrl.ts';
import { PatentDossier, SearchGuideConfig } from '../types.ts';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100);
  return cleaned || `item-${Date.now()}`;
}

export async function loadUserDossiers(): Promise<PatentDossier[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'dossiers';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((snap) => {
      const data = snap.data();
      const strategicData = (data.strategicData ?? {}) as PatentDossier['strategicData'];
      const parsedLevel = parseTrlFromText(strategicData?.readinessLevel, 5);
      const trlDef = getNasaTrlDefinition(parsedLevel);
      return {
        id: snap.id,
        title: String(data.title ?? ''),
        patentNumber: String(data.patentNumber ?? ''),
        sourceType: (data.sourceType as PatentDossier['sourceType']) ?? 'patent',
        baselineEquipment: String(data.baselineEquipment ?? ''),
        abstract: String(data.abstract ?? ''),
        sourceUrls: Array.isArray(data.sourceUrls) ? data.sourceUrls.map(String) : [],
        trlLevel: parsedLevel,
        trlLabel: `TRL ${parsedLevel} — ${trlDef.shortTitle}`,
        baselineTrlLevel: 9,
        baselineTrlLabel: 'TRL 9 — Field Proven Operations',
        blueprintArchetype: data.blueprintArchetype ?? 'slurry_injector',
        blueprintSummary: String(data.blueprintSummary ?? ''),
        blueprintData: data.blueprintData ?? { parts: [], annotations: [] },
        strategicData,
        status: data.status === 'archived' ? 'archived' : 'active',
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : undefined,
      } satisfies PatentDossier;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveDossierToCloud(dossier: PatentDossier): Promise<PatentDossier> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in with Google to save dossiers to your research workspace.');
  }
  const docId = sanitizeId(dossier.id.startsWith('starter-') ? `${dossier.id}-${Date.now()}` : dossier.id);
  const path = `dossiers/${docId}`;

  const payload = {
    ownerId: uid,
    title: dossier.title.slice(0, 200),
    patentNumber: dossier.patentNumber.slice(0, 80),
    sourceType: dossier.sourceType,
    baselineEquipment: dossier.baselineEquipment.slice(0, 120),
    abstract: dossier.abstract.slice(0, 4000),
    sourceUrls: dossier.sourceUrls.slice(0, 8).map((u) => String(u).slice(0, 500)),
    blueprintArchetype: dossier.blueprintArchetype.slice(0, 60),
    blueprintSummary: dossier.blueprintSummary.slice(0, 1000),
    blueprintData: {
      parts: (dossier.blueprintData?.parts ?? []).slice(0, 16),
      annotations: (dossier.blueprintData?.annotations ?? []).slice(0, 12),
    },
    strategicData: {
      overallVerdict: String(dossier.strategicData?.overallVerdict ?? '').slice(0, 1000),
      readinessLevel: String(dossier.strategicData?.readinessLevel ?? '').slice(0, 120),
      baselineComparisonSummary: String(dossier.strategicData?.baselineComparisonSummary ?? '').slice(0, 1200),
      benefits: (dossier.strategicData?.benefits ?? []).slice(0, 10),
      cons: (dossier.strategicData?.cons ?? []).slice(0, 10),
      obstructions: (dossier.strategicData?.obstructions ?? []).slice(0, 10),
      competitorThreats: (dossier.strategicData?.competitorThreats ?? []).slice(0, 10),
      geopoliticalRisks: (dossier.strategicData?.geopoliticalRisks ?? []).slice(0, 10),
    },
    status: 'active' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'dossiers', docId), payload);
    return {
      ...dossier,
      id: docId,
      isStarterBenchmark: false,
      createdAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteUserDossier(dossierId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docId = sanitizeId(dossierId);
  const path = `dossiers/${docId}`;
  try {
    await deleteDoc(doc(db, 'dossiers', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadUserSearchGuides(): Promise<SearchGuideConfig[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'guides';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(25));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((snap) => {
      const data = snap.data();
      return {
        id: snap.id,
        title: String(data.title ?? 'Saved Guide'),
        equipmentType: String(data.equipmentType ?? ''),
        focusAreas: Array.isArray(data.focusAreas) ? data.focusAreas.map(String) : [],
        minYear: typeof data.minYear === 'number' ? data.minYear : 2022,
        includePatents: Boolean(data.includePatents),
        includeAcademicJournals: Boolean(data.includeAcademicJournals),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSearchGuideToCloud(guide: SearchGuideConfig): Promise<SearchGuideConfig> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in with Google to save custom Search Guides.');
  }
  const docId = sanitizeId(guide.id || `guide-${Date.now()}`);
  const path = `guides/${docId}`;
  try {
    await setDoc(doc(db, 'guides', docId), {
      ownerId: uid,
      title: guide.title.slice(0, 160),
      equipmentType: guide.equipmentType.slice(0, 120),
      focusAreas: guide.focusAreas.slice(0, 8).map((f) => f.slice(0, 80)),
      minYear: Math.max(1990, Math.min(2035, Math.round(guide.minYear))),
      includePatents: Boolean(guide.includePatents),
      includeAcademicJournals: Boolean(guide.includeAcademicJournals),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...guide, id: docId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
