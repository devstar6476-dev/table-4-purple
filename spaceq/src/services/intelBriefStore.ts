import { IntelBriefReport } from '../types.ts';

const STORAGE_KEY = 'agriscope_intel_briefs_v1';

export function loadIntelBriefs(): IntelBriefReport[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as IntelBriefReport[]) : [];
  } catch {
    return [];
  }
}

export function saveIntelBriefs(briefs: IntelBriefReport[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(briefs.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}
