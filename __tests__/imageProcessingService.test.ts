import { Image } from 'react-native';

import { processDocumentImage } from '@/services/imageProcessingService';
import { getDefaultDocumentCorners } from '@/utils/imageUtils';

const mockContext = {
  crop: jest.fn().mockReturnThis(),
  rotate: jest.fn().mockReturnThis(),
  resize: jest.fn().mockReturnThis(),
  renderAsync: jest.fn().mockResolvedValue({
    saveAsync: jest.fn().mockResolvedValue({
      uri: 'file:///fallback_out.jpg',
      width: 700,
      height: 1000,
    }),
  }),
};

jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: {
    manipulate: jest.fn(() => mockContext),
  },
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
}));

const mockNativeAvailable = jest.fn(() => true);
const mockProcessNative = jest.fn();

jest.mock('../modules/scansense-vision', () => ({
  isScanSenseVisionAvailable: () => mockNativeAvailable(),
  processDocumentImageNative: (opts: unknown) => mockProcessNative(opts),
  detectDocumentInImageNative: jest.fn(),
  getScanSenseLiveCameraView: () => null,
}));

describe('imageProcessingService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(Image, 'getSize')
      .mockImplementation((_uri, success) => success(1000, 1400));
  });

  it('uses native Core Image CIPerspectiveCorrection when ScanSenseVision is active', async () => {
    mockNativeAvailable.mockReturnValue(true);
    mockProcessNative.mockResolvedValueOnce({
      uri: 'file:///native_warped.jpg',
      width: 900,
      height: 1300,
    });

    const corners = getDefaultDocumentCorners(0.1);
    const result = await processDocumentImage({
      imageUri: 'file:///source.jpg',
      corners,
      filter: 'bw',
      rotationDegrees: 90,
    });

    expect(result.perspectiveCorrected).toBe(true);
    expect(result.usedNativeCoreImage).toBe(true);
    expect(result.uri).toBe('file:///native_warped.jpg');
    expect(mockProcessNative).toHaveBeenCalledWith(
      expect.objectContaining({
        imageUri: 'file:///source.jpg',
        filter: 'bw',
        rotationDegrees: 90,
        corners,
      })
    );
  });

  it('uses fallback crop without falsely claiming perspective correction when native module is absent', async () => {
    mockNativeAvailable.mockReturnValue(false);

    const skewedCorners = {
      topLeft: { x: 0.15, y: 0.2 },
      topRight: { x: 0.85, y: 0.12 },
      bottomRight: { x: 0.9, y: 0.88 },
      bottomLeft: { x: 0.1, y: 0.9 },
    };

    const result = await processDocumentImage({
      imageUri: 'file:///source.jpg',
      corners: skewedCorners,
      filter: 'enhanced',
      rotationDegrees: 0,
    });

    expect(result.perspectiveCorrected).toBe(false);
    expect(result.usedNativeCoreImage).toBe(false);
    expect(result.notice).toMatch(/perspective warp/i);
    expect(mockContext.crop).toHaveBeenCalled();
  });

  it('rejects invalid image URIs', async () => {
    await expect(
      processDocumentImage({
        imageUri: '',
        filter: 'original',
      })
    ).rejects.toThrow(/invalid image uri/i);
  });
});
