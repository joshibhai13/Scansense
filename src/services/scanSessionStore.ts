import {
  DocumentCorners,
  DocumentDetectionResult,
  DocumentFilterPreset,
  ScanType,
} from '@/types/scan';

export interface ActiveScanDraft {
  mode: ScanType;
  originalUri: string;
  processedUri: string;
  width?: number;
  height?: number;
  corners: DocumentCorners | null;
  detection?: DocumentDetectionResult | null;
  filter: DocumentFilterPreset;
  rotation: number;
  /** Optional scan ID when adding a page to an existing multi-page document or re-editing a saved scan */
  targetScanId?: string;
  targetPageIndex?: number;
}

let currentDraft: ActiveScanDraft | null = null;

export function setActiveScanDraft(draft: ActiveScanDraft): void {
  currentDraft = draft;
}

export function getActiveScanDraft(): ActiveScanDraft | null {
  return currentDraft;
}

export function updateActiveScanDraft(
  patch: Partial<ActiveScanDraft>
): ActiveScanDraft | null {
  if (!currentDraft) return null;
  currentDraft = { ...currentDraft, ...patch };
  return currentDraft;
}

export function clearActiveScanDraft(): void {
  currentDraft = null;
}
