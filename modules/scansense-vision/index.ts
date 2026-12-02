import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

import type {
  CropRect,
  DocumentCorners,
  DocumentFilterPreset,
} from '@/types/scan';

export interface NativeDocumentDetectionEvent {
  detected: boolean;
  corners?: DocumentCorners;
  confidence: number;
  areaRatio: number;
  isPartiallyOutOfFrame: boolean;
  sharpnessScore: number;
  width?: number;
  height?: number;
}

export interface NativeProcessDocumentOptions {
  imageUri: string;
  corners?: DocumentCorners | null;
  cropRect?: CropRect | null;
  rotationDegrees?: number;
  filter: DocumentFilterPreset;
  quality?: number;
}

export interface NativeProcessDocumentResult {
  uri: string;
  width: number;
  height: number;
}

export interface NativeCameraCaptureResult {
  uri: string;
  width: number;
  height: number;
}

export interface ScanSenseLiveCameraViewProps extends ViewProps {
  facing?: 'front' | 'back';
  enableTorch?: boolean;
  active?: boolean;
  detectDocuments?: boolean;
  onCameraReady?: () => void;
  onMountError?: (event: { nativeEvent: { message: string } }) => void;
  onDocumentDetected?: (event: { nativeEvent: NativeDocumentDetectionEvent }) => void;
}

export interface ScanSenseLiveCameraViewRef {
  capturePhotoAsync: () => Promise<NativeCameraCaptureResult>;
}

interface ScanSenseVisionNativeModule {
  isSupported: boolean;
  detectDocumentInImage: (imageUri: string) => Promise<NativeDocumentDetectionEvent>;
  processDocumentImage: (
    options: NativeProcessDocumentOptions
  ) => Promise<NativeProcessDocumentResult>;
}

const nativeModule = requireOptionalNativeModule<ScanSenseVisionNativeModule>('ScanSenseVision');

let cachedLiveCameraView: ComponentType<
  ScanSenseLiveCameraViewProps & { ref?: React.Ref<ScanSenseLiveCameraViewRef> }
> | null = null;

export function isScanSenseVisionAvailable(): boolean {
  return nativeModule !== null;
}

export function getScanSenseLiveCameraView(): ComponentType<
  ScanSenseLiveCameraViewProps & { ref?: React.Ref<ScanSenseLiveCameraViewRef> }
> | null {
  if (!nativeModule) return null;
  if (!cachedLiveCameraView) {
    cachedLiveCameraView = requireNativeView('ScanSenseVision');
  }
  return cachedLiveCameraView;
}

export async function detectDocumentInImageNative(
  imageUri: string
): Promise<NativeDocumentDetectionEvent | null> {
  if (!nativeModule) return null;
  return nativeModule.detectDocumentInImage(imageUri);
}

export async function processDocumentImageNative(
  options: NativeProcessDocumentOptions
): Promise<NativeProcessDocumentResult | null> {
  if (!nativeModule) return null;
  return nativeModule.processDocumentImage(options);
}
