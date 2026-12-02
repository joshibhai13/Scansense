export type ScanType = 'document' | 'object';

export type DocumentFilterPreset = 'original' | 'enhanced' | 'grayscale' | 'bw';

export interface NormalizedPoint {
  /** Normalized horizontal coordinate in [0, 1] from left edge of upright image. */
  x: number;
  /** Normalized vertical coordinate in [0, 1] from top edge of upright image. */
  y: number;
}

export interface DocumentCorners {
  topLeft: NormalizedPoint;
  topRight: NormalizedPoint;
  bottomRight: NormalizedPoint;
  bottomLeft: NormalizedPoint;
}

export interface DocumentDetectionResult {
  detected: boolean;
  corners: DocumentCorners | null;
  confidence: number;
  areaRatio: number;
  isPartiallyOutOfFrame: boolean;
  sharpnessScore: number;
  isBlurry: boolean;
  width?: number;
  height?: number;
  engine: 'apple-vision' | 'unavailable';
  statusMessage: string;
}

export type DocumentStabilityStatus =
  | 'searching'
  | 'too-small'
  | 'too-close-or-clipped'
  | 'blurry'
  | 'stabilizing'
  | 'ready'
  | 'manual-only';

export interface DocumentStabilityState {
  status: DocumentStabilityStatus;
  progress: number;
  label: string;
  canAutoCapture: boolean;
}

export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

export interface ScanPage {
  id: string;
  scanId: string;
  pageIndex: number;
  originalUri: string;
  processedUri: string;
  corners: DocumentCorners | null;
  filter: DocumentFilterPreset;
  rotation: number;
  width?: number;
  height?: number;
}

export interface ScanItem {
  id: string;
  name: string;
  type: ScanType;
  originalImagePath: string;
  processedImagePath: string;
  createdAt: number;
  updatedAt: number;
  pageCount: number;
  description: string;
  filter: DocumentFilterPreset;
  corners: DocumentCorners | null;
  pages?: ScanPage[];
}

export interface CreateScanInput {
  name: string;
  type: ScanType;
  originalImagePath: string;
  processedImagePath: string;
  description?: string;
  filter?: DocumentFilterPreset;
  corners?: DocumentCorners | null;
  pages?: {
    originalUri: string;
    processedUri: string;
    corners?: DocumentCorners | null;
    filter?: DocumentFilterPreset;
    rotation?: number;
    width?: number;
    height?: number;
  }[];
}

export interface AppSettings {
  autoCaptureEnabled: boolean;
  defaultFilter: DocumentFilterPreset;
  hapticsEnabled: boolean;
}

export type LibraryFilter = 'all' | 'document' | 'object';
export type LibrarySortOrder = 'newest' | 'oldest';
export type LibraryViewMode = 'grid' | 'list';
