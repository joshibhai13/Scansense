import {
  AUTO_CAPTURE_STABILITY_MS,
  buildDetectionResultFromNative,
  createStabilityTrackerState,
  evaluateDocumentStability,
} from '@/services/documentDetectionService';
import { getDefaultDocumentCorners } from '@/utils/imageUtils';

const mockNativeAvailable = jest.fn(() => true);

jest.mock('../modules/scansense-vision', () => ({
  isScanSenseVisionAvailable: () => mockNativeAvailable(),
  detectDocumentInImageNative: jest.fn(),
  processDocumentImageNative: jest.fn(),
  getScanSenseLiveCameraView: () => null,
}));

describe('documentDetectionService', () => {
  beforeEach(() => {
    mockNativeAvailable.mockReturnValue(true);
  });

  it('detects clipped, small, blurry, and valid frames properly', () => {
    const cleanCorners = getDefaultDocumentCorners(0.12);
    const clean = buildDetectionResultFromNative({
      detected: true,
      corners: cleanCorners,
      confidence: 0.94,
      areaRatio: 0.57,
      isPartiallyOutOfFrame: false,
      sharpnessScore: 42,
    });

    expect(clean.detected).toBe(true);
    expect(clean.isPartiallyOutOfFrame).toBe(false);
    expect(clean.isBlurry).toBe(false);

    const clipped = buildDetectionResultFromNative({
      detected: true,
      corners: { ...cleanCorners, topLeft: { x: 0.005, y: 0.1 } },
      confidence: 0.9,
      areaRatio: 0.6,
      isPartiallyOutOfFrame: false,
      sharpnessScore: 40,
    });
    expect(clipped.isPartiallyOutOfFrame).toBe(true);

    const blurry = buildDetectionResultFromNative({
      detected: true,
      corners: cleanCorners,
      confidence: 0.85,
      areaRatio: 0.5,
      isPartiallyOutOfFrame: false,
      sharpnessScore: 5,
    });
    expect(blurry.isBlurry).toBe(true);
  });

  it('requires sustained stability across frames before triggering auto-capture', () => {
    const corners = getDefaultDocumentCorners(0.12);
    const detection = buildDetectionResultFromNative({
      detected: true,
      corners,
      confidence: 0.95,
      areaRatio: 0.55,
      isPartiallyOutOfFrame: false,
      sharpnessScore: 38,
    });

    let tracker = createStabilityTrackerState();

    // Frame 1 at t = 1000ms -> starts stabilizing
    const step1 = evaluateDocumentStability(detection, tracker, 1000, true);
    expect(step1.stability.status).toBe('stabilizing');
    expect(step1.stability.canAutoCapture).toBe(false);
    tracker = step1.nextTracker;

    // Frame 2 at t = 1500ms -> still stabilizing
    const step2 = evaluateDocumentStability(detection, tracker, 1500, true);
    expect(step2.stability.status).toBe('stabilizing');
    expect(step2.stability.canAutoCapture).toBe(false);
    tracker = step2.nextTracker;

    // Frame 3 after hold interval -> ready to auto-capture
    const step3 = evaluateDocumentStability(
      detection,
      tracker,
      1000 + AUTO_CAPTURE_STABILITY_MS + 50,
      true
    );
    expect(step3.stability.status).toBe('ready');
    expect(step3.stability.canAutoCapture).toBe(true);

    // Same frame with autoCapture disabled -> ready, but does NOT auto-capture
    const manualStep = evaluateDocumentStability(
      detection,
      tracker,
      1000 + AUTO_CAPTURE_STABILITY_MS + 50,
      false
    );
    expect(manualStep.stability.canAutoCapture).toBe(false);
  });

  it('resets stability timer if corners drift significantly', () => {
    const c1 = getDefaultDocumentCorners(0.12);
    const c2 = { ...c1, topLeft: { x: 0.25, y: 0.25 } };

    const d1 = buildDetectionResultFromNative({
      detected: true,
      corners: c1,
      confidence: 0.9,
      areaRatio: 0.5,
      isPartiallyOutOfFrame: false,
      sharpnessScore: 30,
    });
    const d2 = buildDetectionResultFromNative({
      detected: true,
      corners: c2,
      confidence: 0.9,
      areaRatio: 0.45,
      isPartiallyOutOfFrame: false,
      sharpnessScore: 30,
    });

    const step1 = evaluateDocumentStability(
      d1,
      createStabilityTrackerState(),
      1000,
      true
    );
    const step2 = evaluateDocumentStability(d2, step1.nextTracker, 2500, true);
    expect(step2.stability.canAutoCapture).toBe(false);
    expect(step2.nextTracker.stableSinceMs).toBe(2500);
  });
});
