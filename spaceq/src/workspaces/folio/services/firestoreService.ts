import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ComparisonMatrix,
  InterestLevel,
  PatentLibraryEntry,
  Portfolio,
  ResearchDocument,
  WidgetId,
} from '../types';

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
}

function clampStringList(val: unknown, maxItems: number, maxItemLen = 1800): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .slice(0, maxItems)
    .map((item) => item.trim().slice(0, maxItemLen));
}

export function makeSafeId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function loadUserPortfolios(uid: string): Promise<Portfolio[]> {
  const path = 'portfolios';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Omit<Portfolio, 'id'>), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createPortfolioDoc(
  uid: string,
  input: {
    id?: string;
    title: string;
    description: string;
    domainFocus: string;
    widgetOrder: WidgetId[];
    hiddenWidgets: WidgetId[];
    wideWidgets: WidgetId[];
  }
): Promise<Portfolio> {
  const portfolioId = input.id || makeSafeId('pf');
  const path = `portfolios/${portfolioId}`;
  const payload = {
    ownerId: uid,
    title: clampString(input.title, 140) || 'Untitled Portfolio',
    description: clampString(input.description, 500),
    domainFocus: clampString(input.domainFocus, 120),
    widgetOrder: clampStringList(input.widgetOrder, 10, 40) as WidgetId[],
    hiddenWidgets: clampStringList(input.hiddenWidgets, 10, 40) as WidgetId[],
    wideWidgets: clampStringList(input.wideWidgets, 10, 40) as WidgetId[],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'portfolios', portfolioId), payload);
    return { ...payload, id: portfolioId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePortfolioLayout(
  portfolioId: string,
  layout: {
    widgetOrder: WidgetId[];
    hiddenWidgets: WidgetId[];
    wideWidgets: WidgetId[];
  }
): Promise<void> {
  const path = `portfolios/${portfolioId}`;
  try {
    await updateDoc(doc(db, 'portfolios', portfolioId), {
      widgetOrder: clampStringList(layout.widgetOrder, 10, 40),
      hiddenWidgets: clampStringList(layout.hiddenWidgets, 10, 40),
      wideWidgets: clampStringList(layout.wideWidgets, 10, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadPortfolioDocuments(
  uid: string,
  portfolioId: string
): Promise<ResearchDocument[]> {
  const path = `portfolios/${portfolioId}/documents`;
  try {
    const q = query(
      collection(db, 'portfolios', portfolioId, 'documents'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Omit<ResearchDocument, 'id'>), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveResearchDocument(
  uid: string,
  portfolioId: string,
  docInput: Omit<ResearchDocument, 'id' | 'portfolioId' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  explicitId?: string
): Promise<ResearchDocument> {
  const docId = explicitId || makeSafeId('doc');
  const path = `portfolios/${portfolioId}/documents/${docId}`;
  const payload = {
    portfolioId,
    ownerId: uid,
    sourceType: docInput.sourceType,
    canonicalId: clampString(docInput.canonicalId, 120) || docId,
    sourceUrl: clampString(docInput.sourceUrl, 500),
    title: clampString(docInput.title, 400) || 'Untitled Document',
    abstract: clampString(docInput.abstract, 8000),
    publicationDate: clampString(docInput.publicationDate, 40),
    filingDate: clampString(docInput.filingDate, 40),
    status: clampString(docInput.status, 60),
    creators: clampStringList(docInput.creators, 30, 120),
    organizations: clampStringList(docInput.organizations, 20, 160),
    classifications: clampStringList(docInput.classifications, 25, 120),
    claims: clampStringList(docInput.claims, 60, 1800),
    figureUrls: clampStringList(docInput.figureUrls, 20, 500),
    citedIds: clampStringList(docInput.citedIds, 40, 120),
    labels: clampStringList(docInput.labels, 20, 80),
    domainCategory: clampString(docInput.domainCategory, 120),
    maturityStage: clampString(docInput.maturityStage, 60),
    summaryProblem: clampString(docInput.summaryProblem, 2500),
    summaryMechanism: clampString(docInput.summaryMechanism, 2500),
    summaryClaims: clampString(docInput.summaryClaims, 2500),
    summaryLimitations: clampString(docInput.summaryLimitations, 2500),
    figureCaptions: clampStringList(docInput.figureCaptions, 20, 1200),
    notes: clampString(docInput.notes, 5000),
    ...(typeof docInput.trlLevel === 'number' && Number.isFinite(docInput.trlLevel)
      ? { trlLevel: Math.min(9, Math.max(1, Math.round(docInput.trlLevel))) }
      : {}),
    ...(typeof docInput.trlLabel === 'string' && docInput.trlLabel.trim()
      ? { trlLabel: clampString(docInput.trlLabel.trim(), 100) }
      : {}),
    ...(typeof docInput.trlConfidence === 'number' && Number.isFinite(docInput.trlConfidence)
      ? { trlConfidence: Math.min(100, Math.max(0, Math.round(docInput.trlConfidence))) }
      : {}),
    ...(typeof docInput.trlRationale === 'string' && docInput.trlRationale.trim()
      ? { trlRationale: clampString(docInput.trlRationale.trim(), 1200) }
      : {}),
    ...(typeof docInput.postalAddress === 'string' && docInput.postalAddress.trim()
      ? { postalAddress: clampString(docInput.postalAddress.trim(), 260) }
      : {}),
    ...(typeof docInput.postalAddressSource === 'string' && docInput.postalAddressSource.trim()
      ? { postalAddressSource: clampString(docInput.postalAddressSource.trim(), 120) }
      : {}),
    ...(Array.isArray(docInput.metadataLabels) && docInput.metadataLabels.length > 0
      ? { metadataLabels: clampStringList(docInput.metadataLabels, 20, 80) }
      : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'portfolios', portfolioId, 'documents', docId), payload);
    return { ...payload, id: docId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDocumentAnalysisAndLabels(
  portfolioId: string,
  docId: string,
  updates: Partial<
    Pick<
      ResearchDocument,
      | 'labels'
      | 'domainCategory'
      | 'maturityStage'
      | 'summaryProblem'
      | 'summaryMechanism'
      | 'summaryClaims'
      | 'summaryLimitations'
      | 'figureCaptions'
      | 'notes'
      | 'trlLevel'
      | 'trlLabel'
      | 'trlConfidence'
      | 'trlRationale'
      | 'postalAddress'
      | 'postalAddressSource'
      | 'metadataLabels'
    >
  >
): Promise<void> {
  const path = `portfolios/${portfolioId}/documents/${docId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.labels !== undefined) clean.labels = clampStringList(updates.labels, 20, 80);
  if (updates.metadataLabels !== undefined) clean.metadataLabels = clampStringList(updates.metadataLabels, 20, 80);
  if (updates.domainCategory !== undefined) clean.domainCategory = clampString(updates.domainCategory, 120);
  if (updates.maturityStage !== undefined) clean.maturityStage = clampString(updates.maturityStage, 60);
  if (updates.summaryProblem !== undefined) clean.summaryProblem = clampString(updates.summaryProblem, 2500);
  if (updates.summaryMechanism !== undefined) clean.summaryMechanism = clampString(updates.summaryMechanism, 2500);
  if (updates.summaryClaims !== undefined) clean.summaryClaims = clampString(updates.summaryClaims, 2500);
  if (updates.summaryLimitations !== undefined) clean.summaryLimitations = clampString(updates.summaryLimitations, 2500);
  if (updates.figureCaptions !== undefined) clean.figureCaptions = clampStringList(updates.figureCaptions, 20, 1200);
  if (updates.notes !== undefined) clean.notes = clampString(updates.notes, 5000);
  if (typeof updates.trlLevel === 'number' && Number.isFinite(updates.trlLevel)) {
    clean.trlLevel = Math.min(9, Math.max(1, Math.round(updates.trlLevel)));
  }
  if (updates.trlLabel !== undefined) clean.trlLabel = clampString(updates.trlLabel, 100);
  if (typeof updates.trlConfidence === 'number' && Number.isFinite(updates.trlConfidence)) {
    clean.trlConfidence = Math.min(100, Math.max(0, Math.round(updates.trlConfidence)));
  }
  if (updates.trlRationale !== undefined) clean.trlRationale = clampString(updates.trlRationale, 1200);
  if (updates.postalAddress !== undefined) clean.postalAddress = clampString(updates.postalAddress, 260);
  if (updates.postalAddressSource !== undefined) clean.postalAddressSource = clampString(updates.postalAddressSource, 120);

  try {
    await updateDoc(doc(db, 'portfolios', portfolioId, 'documents', docId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePortfolioDocument(portfolioId: string, docId: string): Promise<void> {
  const path = `portfolios/${portfolioId}/documents/${docId}`;
  try {
    await deleteDoc(doc(db, 'portfolios', portfolioId, 'documents', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadPortfolioComparisons(
  uid: string,
  portfolioId: string
): Promise<ComparisonMatrix[]> {
  const path = `portfolios/${portfolioId}/comparisons`;
  try {
    const q = query(
      collection(db, 'portfolios', portfolioId, 'comparisons'),
      where('ownerId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Omit<ComparisonMatrix, 'id'>), id: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveComparisonMatrix(
  uid: string,
  portfolioId: string,
  input: Omit<ComparisonMatrix, 'id' | 'portfolioId' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<ComparisonMatrix> {
  const comparisonId = makeSafeId('cmp');
  const path = `portfolios/${portfolioId}/comparisons/${comparisonId}`;
  const payload = {
    portfolioId,
    ownerId: uid,
    title: clampString(input.title, 200) || 'Prior Art Comparison',
    targetDocId: clampString(input.targetDocId, 128),
    referenceDocIds: clampStringList(input.referenceDocIds, 6, 128),
    synthesis: clampString(input.synthesis, 4000),
    rows: Array.isArray(input.rows) ? input.rows.slice(0, 30) : [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'portfolios', portfolioId, 'comparisons', comparisonId), payload);
    return { ...payload, id: comparisonId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function normalizeInterestLevel(val: unknown): InterestLevel {
  if (val === 'high' || val === 'medium' || val === 'watch') return val;
  return 'medium';
}

export async function loadPatentLibrary(uid: string): Promise<PatentLibraryEntry[]> {
  const path = 'patentLibrary';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as Omit<PatentLibraryEntry, 'id'>),
      id: d.id,
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function savePatentLibraryEntry(
  uid: string,
  input: Omit<PatentLibraryEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  explicitId?: string
): Promise<PatentLibraryEntry> {
  const entryId = explicitId || makeSafeId('lib');
  const path = `patentLibrary/${entryId}`;
  const payload = {
    ownerId: uid,
    canonicalId: clampString(input.canonicalId, 120) || entryId,
    sourceType:
      input.sourceType === 'patent' || input.sourceType === 'journal' || input.sourceType === 'uploaded'
        ? input.sourceType
        : ('patent' as const),
    sourceUrl: clampString(input.sourceUrl, 500),
    title: clampString(input.title, 400) || 'Untitled Patent',
    abstract: clampString(input.abstract, 8000),
    filingDate: clampString(input.filingDate, 40),
    publicationDate: clampString(input.publicationDate, 40),
    status: clampString(input.status, 60),
    creators: clampStringList(input.creators, 30, 120),
    organizations: clampStringList(input.organizations, 20, 160),
    classifications: clampStringList(input.classifications, 25, 120),
    labels: clampStringList(input.labels, 20, 80),
    metadataLabels: clampStringList(input.metadataLabels, 20, 80),
    domainCategory: clampString(input.domainCategory, 120),
    postalAddress: clampString(input.postalAddress, 260),
    interestLevel: normalizeInterestLevel(input.interestLevel),
    collectionTag: clampString(input.collectionTag, 80),
    notes: clampString(input.notes, 5000),
    sourcePortfolioTitle: clampString(input.sourcePortfolioTitle, 140),
    ...(typeof input.trlLevel === 'number' && Number.isFinite(input.trlLevel)
      ? { trlLevel: Math.min(9, Math.max(1, Math.round(input.trlLevel))) }
      : {}),
    ...(typeof input.trlLabel === 'string' && input.trlLabel.trim()
      ? { trlLabel: clampString(input.trlLabel.trim(), 100) }
      : {}),
    ...(typeof input.trlConfidence === 'number' && Number.isFinite(input.trlConfidence)
      ? { trlConfidence: Math.min(100, Math.max(0, Math.round(input.trlConfidence))) }
      : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'patentLibrary', entryId), payload);
    return {
      ...payload,
      id: entryId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePatentLibraryEntry(
  entryId: string,
  updates: Partial<
    Pick<
      PatentLibraryEntry,
      | 'interestLevel'
      | 'collectionTag'
      | 'notes'
      | 'labels'
      | 'metadataLabels'
      | 'trlLevel'
      | 'trlLabel'
      | 'trlConfidence'
      | 'postalAddress'
    >
  >
): Promise<void> {
  const path = `patentLibrary/${entryId}`;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.interestLevel !== undefined) {
    clean.interestLevel = normalizeInterestLevel(updates.interestLevel);
  }
  if (updates.collectionTag !== undefined) {
    clean.collectionTag = clampString(updates.collectionTag, 80);
  }
  if (updates.notes !== undefined) {
    clean.notes = clampString(updates.notes, 5000);
  }
  if (updates.labels !== undefined) {
    clean.labels = clampStringList(updates.labels, 20, 80);
  }
  if (updates.metadataLabels !== undefined) {
    clean.metadataLabels = clampStringList(updates.metadataLabels, 20, 80);
  }
  if (typeof updates.trlLevel === 'number' && Number.isFinite(updates.trlLevel)) {
    clean.trlLevel = Math.min(9, Math.max(1, Math.round(updates.trlLevel)));
  }
  if (updates.trlLabel !== undefined) {
    clean.trlLabel = clampString(updates.trlLabel, 100);
  }
  if (typeof updates.trlConfidence === 'number' && Number.isFinite(updates.trlConfidence)) {
    clean.trlConfidence = Math.min(100, Math.max(0, Math.round(updates.trlConfidence)));
  }
  if (updates.postalAddress !== undefined) {
    clean.postalAddress = clampString(updates.postalAddress, 260);
  }

  try {
    await updateDoc(doc(db, 'patentLibrary', entryId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePatentLibraryEntry(entryId: string): Promise<void> {
  const path = `patentLibrary/${entryId}`;
  try {
    await deleteDoc(doc(db, 'patentLibrary', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

