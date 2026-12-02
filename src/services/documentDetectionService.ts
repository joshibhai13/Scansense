import {
  DocumentCorners,
  DocumentDetectionResult,
  DocumentStabilityState,
} from '@/types/scan';
import {
  areCornersInsideFrame,
  maxCornerDrift,
} from '@/utils/imageUtils';
import {
  detectDocumentInImageNative,
  isScanSenseVisionAvailable,
  NativeDocumentDetectionEvent,
} from '../../modules/scansense-vision';

export const MIN_DOCUMENT_AREA_RATIO = 0.12;
export const MAX_DOCUMENT_AREA_RATIO = 0.94;
export const MIN_SHARPNESS_SCORE = 12;
export const MAX_CORNER_DRIFT_FOR_STABILITY = 0.025;
export const AUTO_CAPTURE_STABILITY_MS = 1100;

export function isLiveDetectionSupported(): boolean {
  return isScanSenseVisionAvailable();
}

export function buildDetectionResultFromNative(
  event: NativeDocumentDetectionEvent
): DocumentDetectionResult {
  if (!event.detected || !event.corners) {
    return {
      detected: false,
      corners: null,
      confidence: 0,
      areaRatio: 0,
      isPartiallyOutOfFrame: false,
      sharpnessScore: event.sharpnessScore ?? 0,
      isBlurry: (event.sharpnessScore ?? 0) < MIN_SHARPNESS_SCORE,
      width: event.width,
      height: event.height,
      engine: 'apple-vision',
      statusMessage: 'No document detected — align document inside frame',
    };
  }

  const cornersInside = areCornersInsideFrame(event.corners, 0.02);
  const isPartiallyOut = Boolean(event.isPartiallyOutOfFrame) || !cornersInside;
  const sharpness = event.sharpnessScore ?? 0;
  const isBlurry = sharpness < MIN_SHARPNESS_SCORE;

  let statusMessage = 'Document detected';
  if (isPartiallyOut) {
    statusMessage = 'Move back slightly so all 4 corners fit inside the frame';
  } else if (event.areaRatio < MIN_DOCUMENT_AREA_RATIO) {
    statusMessage = 'Move closer to the document';
  } else if (isBlurry) {
    statusMessage = 'Hold steady — image appears blurry';
  }

  return {
    detected: true,
    corners: event.corners,
    confidence: event.confidence,
    areaRatio: event.areaRatio,
    isPartiallyOutOfFrame: isPartiallyOut,
    sharpnessScore: sharpness,
    isBlurry,
    width: event.width,
    height: event.height,
    engine: 'apple-vision',
    statusMessage,
  };
}

export async function detectDocumentInStillImage(
  imageUri: string
): Promise<DocumentDetectionResult> {
  if (!isScanSenseVisionAvailable()) {
    return {
      detected: false,
      corners: null,
      confidence: 0,
      areaRatio: 0,
      isPartiallyOutOfFrame: false,
      sharpnessScore: 0,
      isBlurry: false,
      engine: 'unavailable',
      statusMessage:
        'Automatic Vision detection requires the iOS native EAS build. Adjust corners manually.',
    };
  }

  try {
    const result = await detectDocumentInImageNative(imageUri);
    if (!result) {
      return {
        detected: false,
        corners: null,
        confidence: 0,
        areaRatio: 0,
        isPartiallyOutOfFrame: false,
        sharpnessScore: 0,
        isBlurry: false,
        engine: 'unavailable',
        statusMessage: 'Document detection module unavailable.',
      };
    }
    return buildDetectionResultFromNative(result);
  } catch (error) {
    return {
      detected: false,
      corners: null,
      confidence: 0,
      areaRatio: 0,
      isPartiallyOutOfFrame: false,
      sharpnessScore: 0,
      isBlurry: false,
      engine: 'apple-vision',
      statusMessage:
        error instanceof Error
          ? `Detection error: ${error.message}`
          : 'Could not detect document boundaries.',
    };
  }
}

export interface StabilityTrackerState {
  anchorCorners: DocumentCorners | null;
  stableSinceMs: number | null;
}

export function createStabilityTrackerState(): StabilityTrackerState {
  return {
    anchorCorners: null,
    stableSinceMs: null,
  };
}

export function evaluateDocumentStability(
  detection: DocumentDetectionResult,
  tracker: StabilityTrackerState,
  nowMs: number,
  autoCaptureEnabled: boolean
): { stability: DocumentStabilityState; nextTracker: StabilityTrackerState } {
  if (!isLiveDetectionSupported()) {
    return {
      stability: {
        status: 'manual-only',
        progress: 0,
        label: 'Manual capture mode (live Vision requires EAS iOS build)',
        canAutoCapture: false,
      },
      nextTracker: createStabilityTrackerState(),
    };
  }

  if (!detection.detected || !detection.corners) {
    return {
      stability: {
        status: 'searching',
        progress: 0,
        label: 'Looking for document...',
        canAutoCapture: false,
      },
      nextTracker: createStabilityTrackerState(),
    };
  }

  if (detection.isPartiallyOutOfFrame || detection.areaRatio > MAX_DOCUMENT_AREA_RATIO) {
    return {
      stability: {
        status: 'too-close-or-clipped',
        progress: 0,
        label: 'Keep all 4 corners inside frame',
        canAutoCapture: false,
      },
      nextTracker: createStabilityTrackerState(),
    };
  }

  if (detection.areaRatio < MIN_DOCUMENT_AREA_RATIO) {
    return {
      stability: {
        status: 'too-small',
        progress: 0,
        label: 'Move closer to document',
        canAutoCapture: false,
      },
      nextTracker: createStabilityTrackerState(),
    };
  }

  if (detection.isBlurry) {
    return {
      stability: {
        status: 'blurry',
        progress: 0,
        label: 'Hold steady to sharpen focus',
        canAutoCapture: false,
      },
      nextTracker: createStabilityTrackerState(),
    };
  }

  // Evaluate corner stability relative to anchor
  const anchor = tracker.anchorCorners;
  if (!anchor || maxCornerDrift(anchor, detection.corners) > MAX_CORNER_DRIFT_FOR_STABILITY) {
    return {
      stability: {
        status: 'stabilizing',
        progress: 0.08,
        label: autoCaptureEnabled ? 'Hold steady...' : 'Document aligned',
        canAutoCapture: false,
      },
      nextTracker: {
        anchorCorners: detection.corners,
        stableSinceMs: nowMs,
      },
    };
  }

  const elapsed = nowMs - (tracker.stableSinceMs ?? nowMs);
  const progress = Math.min(1, Math.max(0.08, elapsed / AUTO_CAPTURE_STABILITY_MS));
  const ready = elapsed >= AUTO_CAPTURE_STABILITY_MS;

  return {
    stability: {
      status: ready ? 'ready' : 'stabilizing',
      progress,
      label: ready
        ? autoCaptureEnabled
          ? 'Capturing...'
          : 'Ready to capture'
        : autoCaptureEnabled
          ? 'Hold steady — auto-capturing...'
          : 'Document aligned',
      canAutoCapture: ready && autoCaptureEnabled,
    },
    nextTracker: {
      anchorCorners: anchor,
      stableSinceMs: tracker.stableSinceMs ?? nowMs,
    },
  };
}
