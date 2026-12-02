import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import {
  buildDetectionResultFromNative,
  createStabilityTrackerState,
  evaluateDocumentStability,
  isLiveDetectionSupported,
  StabilityTrackerState,
} from '@/services/documentDetectionService';
import {
  DocumentDetectionResult,
  DocumentStabilityState,
} from '@/types/scan';
import { NativeDocumentDetectionEvent } from '../../modules/scansense-vision';

interface UseDocumentDetectionOptions {
  enabled: boolean;
  autoCaptureEnabled: boolean;
  isCapturing: boolean;
  onAutoCapture: () => void;
}

const DEFAULT_DETECTION: DocumentDetectionResult = {
  detected: false,
  corners: null,
  confidence: 0,
  areaRatio: 0,
  isPartiallyOutOfFrame: false,
  sharpnessScore: 0,
  isBlurry: false,
  engine: isLiveDetectionSupported() ? 'apple-vision' : 'unavailable',
  statusMessage: isLiveDetectionSupported()
    ? 'Align document within the frame'
    : Platform.OS === 'ios'
      ? 'Manual capture mode — live corner detection requires EAS iOS build'
      : 'Manual capture mode — tap shutter to scan document',
};

const DEFAULT_STABILITY: DocumentStabilityState = {
  status: isLiveDetectionSupported() ? 'searching' : 'manual-only',
  progress: 0,
  label: isLiveDetectionSupported()
    ? 'Looking for document...'
    : 'Manual capture ready',
  canAutoCapture: false,
};

export function useDocumentDetection({
  enabled,
  autoCaptureEnabled,
  isCapturing,
  onAutoCapture,
}: UseDocumentDetectionOptions) {
  const [detection, setDetection] =
    useState<DocumentDetectionResult>(DEFAULT_DETECTION);
  const [stability, setStability] =
    useState<DocumentStabilityState>(DEFAULT_STABILITY);

  const trackerRef = useRef<StabilityTrackerState>(
    createStabilityTrackerState()
  );
  const lastCaptureTriggeredAtRef = useRef<number>(0);

  const reset = useCallback(() => {
    trackerRef.current = createStabilityTrackerState();
    setDetection(DEFAULT_DETECTION);
    setStability(DEFAULT_STABILITY);
  }, []);

  useEffect(() => {
    if (!enabled) {
      trackerRef.current = createStabilityTrackerState();
    }
  }, [enabled]);

  const handleNativeDetection = useCallback(
    (event: NativeDocumentDetectionEvent) => {
      if (!enabled || isCapturing) return;

      const now = Date.now();
      const nextDetection = buildDetectionResultFromNative(event);
      setDetection(nextDetection);

      const evaluated = evaluateDocumentStability(
        nextDetection,
        trackerRef.current,
        now,
        autoCaptureEnabled
      );

      trackerRef.current = evaluated.nextTracker;
      setStability(evaluated.stability);

      if (
        evaluated.stability.canAutoCapture &&
        now - lastCaptureTriggeredAtRef.current > 2500
      ) {
        lastCaptureTriggeredAtRef.current = now;
        trackerRef.current = createStabilityTrackerState();
        onAutoCapture();
      }
    },
    [autoCaptureEnabled, enabled, isCapturing, onAutoCapture]
  );

  return {
    liveSupported: isLiveDetectionSupported(),
    detection: enabled ? detection : DEFAULT_DETECTION,
    stability: enabled ? stability : DEFAULT_STABILITY,
    handleNativeDetection,
    reset,
  };
}
