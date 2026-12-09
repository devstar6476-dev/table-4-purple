import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-config.json';
import type {
  DailyBriefing,
  DailyWatchProfile,
  ResearchDossier,
  WatchChannel,
} from '../types/research';

const app = initializeApp(firebaseConfig, 'safety-pattern-explorer');
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration (client offline).');
      return false;
    }
    return true;
  }
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `item_${Date.now()}`;
}

export async function saveDossierToCloud(dossier: ResearchDossier): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google to save dossiers to your cloud library.');

  const dossierId = sanitizeId(dossier.id);
  const path = `users/${user.uid}/dossiers/${dossierId}`;

  const payload = {
    ownerId: user.uid,
    query: (dossier.query || 'Safety safety pattern').slice(0, 240),
    sensitivityCap: dossier.sensitivityCap,
    categories: (dossier.categories.length > 0 ? dossier.categories : ['Safety']).slice(0, 10).map((s) => String(s).slice(0, 100)),
    sourceTypes: (dossier.sourceTypes.length > 0 ? dossier.sourceTypes : ['Patents']).slice(0, 5).map((s) => String(s).slice(0, 60)),
    plainTitle: String(dossier.plainTitle).slice(0, 200),
    everydayAnalogy: String(dossier.everydayAnalogy).slice(0, 1000),
    plainSummary: String(dossier.plainSummary).slice(0, 3500),
    makerSummary: String(dossier.makerSummary).slice(0, 3500),
    deepResearchSummary: String(dossier.deepResearchSummary).slice(0, 5000),
    plainSteps: (dossier.plainSteps ?? []).slice(0, 12),
    verifiedFacts: (dossier.verifiedFacts ?? []).slice(0, 20),
    missingPieces: (dossier.missingPieces ?? []).slice(0, 20),
    crossReferences: (dossier.crossReferences ?? []).slice(0, 15),
    citations: (dossier.citations ?? []).slice(0, 25),
    visualDiagrams: dossier.visualDiagrams ?? {},
    blueprint3d: dossier.blueprint3d,
    ...(dossier.patentStatus ? { patentStatus: String(dossier.patentStatus).slice(0, 120) } : {}),
    ...(dossier.verifiedPatentIds
      ? {
          verifiedPatentIds: dossier.verifiedPatentIds
            .slice(0, 15)
            .map((p) => String(p).slice(0, 80)),
        }
      : {}),
    ...(dossier.originalPatentDrawings
      ? {
          originalPatentDrawings: dossier.originalPatentDrawings.slice(0, 5),
        }
      : {}),
    ...(dossier.patentImprovements
      ? { patentImprovements: dossier.patentImprovements.slice(0, 10) }
      : {}),
    ...(dossier.rubricSnapshot ? { rubricSnapshot: dossier.rubricSnapshot } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', user.uid, 'dossiers', dossierId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listUserDossiers(): Promise<ResearchDossier[]> {
  const user = auth.currentUser;
  if (!user) return [];

  const path = `users/${user.uid}/dossiers`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'dossiers'),
      where('ownerId', '==', user.uid),
      orderBy('updatedAt', 'desc'),
      limit(40),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      const createdAtMs = data.createdAt?.toMillis?.() ?? Date.now();
      const updatedAtMs = data.updatedAt?.toMillis?.() ?? Date.now();
      return {
        id: d.id,
        ownerId: data.ownerId,
        query: data.query,
        sensitivityCap: data.sensitivityCap,
        categories: data.categories ?? [],
        sourceTypes: data.sourceTypes ?? [],
        plainTitle: data.plainTitle,
        everydayAnalogy: data.everydayAnalogy,
        plainSummary: data.plainSummary,
        makerSummary: data.makerSummary,
        deepResearchSummary: data.deepResearchSummary,
        plainSteps: data.plainSteps ?? [],
        verifiedFacts: data.verifiedFacts ?? [],
        missingPieces: data.missingPieces ?? [],
        crossReferences: data.crossReferences ?? [],
        citations: data.citations ?? [],
        visualDiagrams: data.visualDiagrams,
        blueprint3d: data.blueprint3d,
        patentStatus: data.patentStatus,
        verifiedPatentIds: data.verifiedPatentIds ?? [],
        originalPatentDrawings: data.originalPatentDrawings ?? [],
        patentImprovements: data.patentImprovements ?? [],
        rubricSnapshot: data.rubricSnapshot,
        createdAtMs,
        updatedAtMs,
      } as ResearchDossier;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudDossier(dossierId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = sanitizeId(dossierId);
  const path = `users/${user.uid}/dossiers/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'dossiers', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveDailyWatchProfile(profile: DailyWatchProfile): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const profileId = 'default';
  const path = `users/${user.uid}/watchProfiles/${profileId}`;
  const ref = doc(db, 'users', user.uid, 'watchProfiles', profileId);

  try {
    const existingSnap = await getDoc(ref);
    const categories = (
      profile.dailyCategories.length > 0
        ? profile.dailyCategories
        : ['Autonomous Systems, Robotics & Counter-UAS']
    )
      .slice(0, 12)
      .map((s) => String(s).slice(0, 100));

    const baseFields = {
      ownerId: user.uid,
      organizationRole: String(profile.organizationRole || 'Dstl / Defence R&D Analyst').slice(0, 160),
      dailyCategories: categories,
      focusKeywords: String(profile.focusKeywords || '').slice(0, 300),
      regionScope: String(profile.regionScope || 'global').slice(0, 40),
      sourceFocus: String(profile.sourceFocus || 'all').slice(0, 40),
      sensitivityCap: profile.sensitivityCap,
      autoDailyCheck: Boolean(profile.autoDailyCheck),
      lastRunDate: String(profile.lastRunDate || '').slice(0, 20),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await setDoc(ref, { ...baseFields, createdAt: existingSnap.data().createdAt }, { merge: false });
    } else {
      await setDoc(ref, { ...baseFields, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadDailyWatchProfile(): Promise<DailyWatchProfile | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const path = `users/${user.uid}/watchProfiles/default`;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'watchProfiles', 'default'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, any>;
    return {
      id: snap.id,
      ownerId: data.ownerId,
      organizationRole: data.organizationRole || 'Dstl / Defence R&D Analyst',
      dailyCategories: Array.isArray(data.dailyCategories) ? data.dailyCategories : [],
      focusKeywords: data.focusKeywords || '',
      regionScope: data.regionScope || 'global',
      sourceFocus: data.sourceFocus || 'all',
      sensitivityCap: data.sensitivityCap || 'OFFICIAL_SENSITIVE_MAX',
      autoDailyCheck: Boolean(data.autoDailyCheck),
      lastRunDate: data.lastRunDate || '',
      updatedAtMs: data.updatedAt?.toMillis?.() ?? Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveWatchChannel(channel: WatchChannel): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = sanitizeId(channel.id);
  const path = `users/${user.uid}/watchChannels/${safeId}`;
  const ref = doc(db, 'users', user.uid, 'watchChannels', safeId);

  try {
    const existingSnap = await getDoc(ref);
    const categories = (
      channel.dailyCategories.length > 0
        ? channel.dailyCategories
        : ['Autonomous Systems, Robotics & Counter-UAS']
    )
      .slice(0, 12)
      .map((s) => String(s).slice(0, 100));

    const pools = (
      channel.sourcePools && channel.sourcePools.length > 0
        ? channel.sourcePools
        : ['patents', 'academic', 'defence_gov', 'industry_news']
    )
      .slice(0, 4)
      .map((p) => String(p).slice(0, 40));

    const baseFields = {
      ownerId: user.uid,
      name: String(channel.name || 'MOD Research Channel').slice(0, 100),
      organizationRole: String(channel.organizationRole || 'Dstl / Defence R&D Analyst').slice(0, 160),
      dailyCategories: categories,
      focusKeywords: String(channel.focusKeywords || '').slice(0, 300),
      regionScope: String(channel.regionScope || 'global').slice(0, 40),
      sourceFocus: String(channel.sourceFocus || 'all').slice(0, 40),
      sourcePools: pools,
      sensitivityCap: channel.sensitivityCap,
      autoDailyCheck: Boolean(channel.autoDailyCheck),
      lastRunDate: String(channel.lastRunDate || '').slice(0, 20),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await setDoc(ref, { ...baseFields, createdAt: existingSnap.data().createdAt }, { merge: false });
    } else {
      await setDoc(ref, { ...baseFields, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listWatchChannels(): Promise<WatchChannel[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = `users/${user.uid}/watchChannels`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'watchChannels'),
      where('ownerId', '==', user.uid),
      orderBy('updatedAt', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        ownerId: data.ownerId,
        name: data.name || 'MOD Research Channel',
        organizationRole: data.organizationRole || 'Dstl / Defence R&D Analyst',
        dailyCategories: Array.isArray(data.dailyCategories) ? data.dailyCategories : [],
        focusKeywords: data.focusKeywords || '',
        regionScope: data.regionScope || 'global',
        sourceFocus: data.sourceFocus || 'all',
        sourcePools:
          Array.isArray(data.sourcePools) && data.sourcePools.length > 0
            ? data.sourcePools
            : ['patents', 'academic', 'defence_gov', 'industry_news'],
        sensitivityCap: data.sensitivityCap || 'OFFICIAL_SENSITIVE_MAX',
        autoDailyCheck: Boolean(data.autoDailyCheck),
        lastRunDate: data.lastRunDate || '',
        createdAtMs: data.createdAt?.toMillis?.() ?? Date.now(),
        updatedAtMs: data.updatedAt?.toMillis?.() ?? Date.now(),
      } as WatchChannel;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteWatchChannel(channelId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = sanitizeId(channelId);
  const path = `users/${user.uid}/watchChannels/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'watchChannels', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveDailyBriefingToCloud(briefing: DailyBriefing): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = sanitizeId(briefing.id);
  const path = `users/${user.uid}/dailyBriefings/${safeId}`;
  const ref = doc(db, 'users', user.uid, 'dailyBriefings', safeId);

  try {
    const existingSnap = await getDoc(ref);
    const payload = {
      ownerId: user.uid,
      ...(briefing.channelId ? { channelId: sanitizeId(briefing.channelId) } : {}),
      ...(briefing.channelName
        ? { channelName: String(briefing.channelName).slice(0, 100) }
        : {}),
      runDate: String(briefing.runDate || new Date().toISOString().slice(0, 10)).slice(0, 20),
      organizationRole: String(briefing.organizationRole || 'Dstl / Defence R&D Analyst').slice(0, 160),
      categoriesSearched: (
        briefing.categoriesSearched.length > 0
          ? briefing.categoriesSearched
          : ['Autonomous Systems, Robotics & Counter-UAS']
      )
        .slice(0, 12)
        .map((s) => String(s).slice(0, 100)),
      ...(briefing.sourcePoolsUsed && briefing.sourcePoolsUsed.length > 0
        ? {
            sourcePoolsUsed: briefing.sourcePoolsUsed
              .slice(0, 4)
              .map((p) => String(p).slice(0, 40)),
          }
        : {}),
      ...(briefing.poolCoverageCounts ? { poolCoverageCounts: briefing.poolCoverageCounts } : {}),
      sensitivityCap: briefing.sensitivityCap,
      executiveBrief: String(briefing.executiveBrief || 'Daily global intelligence briefing.').slice(
        0,
        4500,
      ),
      gapFillAlerts: (briefing.gapFillAlerts ?? []).slice(0, 20),
      newDevelopments: (briefing.newDevelopments ?? []).slice(0, 40),
      citations: (briefing.citations ?? []).slice(0, 60),
      updatedAt: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      await setDoc(ref, { ...payload, createdAt: existingSnap.data().createdAt }, { merge: false });
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listDailyBriefings(): Promise<DailyBriefing[]> {
  const user = auth.currentUser;
  if (!user) return [];
  const path = `users/${user.uid}/dailyBriefings`;
  try {
    const q = query(
      collection(db, 'users', user.uid, 'dailyBriefings'),
      where('ownerId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, any>;
      return {
        id: d.id,
        ownerId: data.ownerId,
        channelId: data.channelId,
        channelName: data.channelName,
        runDate: data.runDate || '',
        organizationRole: data.organizationRole || '',
        categoriesSearched: data.categoriesSearched ?? [],
        sourcePoolsUsed: data.sourcePoolsUsed,
        poolCoverageCounts: data.poolCoverageCounts,
        sensitivityCap: data.sensitivityCap || 'OFFICIAL_SENSITIVE_MAX',
        executiveBrief: data.executiveBrief || '',
        gapFillAlerts: data.gapFillAlerts ?? [],
        newDevelopments: data.newDevelopments ?? [],
        citations: data.citations ?? [],
        createdAtMs: data.createdAt?.toMillis?.() ?? Date.now(),
      } as DailyBriefing;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudDailyBriefing(briefingId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeId = sanitizeId(briefingId);
  const path = `users/${user.uid}/dailyBriefings/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'dailyBriefings', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
