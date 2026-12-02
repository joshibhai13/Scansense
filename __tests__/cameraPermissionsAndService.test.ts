import { CameraView } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';

import {
  checkCameraAvailability,
  launchAppleDocumentScanner,
  mapPermissionResponseToState,
  pickImageFromLibrary,
} from '@/services/cameraService';

jest.mock('expo-camera', () => ({
  PermissionStatus: {
    GRANTED: 'granted',
    DENIED: 'denied',
    UNDETERMINED: 'undetermined',
  },
  CameraView: {
    isDocumentScannerAvailable: true,
    isAvailableAsync: jest.fn().mockResolvedValue(true),
    scanDocumentAsync: jest.fn(),
  },
}));

jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.mock('../modules/scansense-vision', () => ({
  isScanSenseVisionAvailable: () => false,
}));

describe('cameraService & permissions', () => {
  it('maps camera permission states accurately', () => {
    expect(mapPermissionResponseToState(true, 'granted', true, true)).toBe(
      'granted'
    );
    expect(mapPermissionResponseToState(false, 'undetermined', true, true)).toBe(
      'denied-can-ask'
    );
    expect(mapPermissionResponseToState(false, 'denied', false, true)).toBe(
      'denied-permanent'
    );
    expect(mapPermissionResponseToState(true, 'granted', true, false)).toBe(
      'unavailable'
    );
  });

  it('handles gallery import permission denial, cancellation, and success', async () => {
    (
      ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock
    ).mockResolvedValueOnce({ granted: false });

    const denied = await pickImageFromLibrary();
    expect(denied.canceled).toBe(true);
    expect(denied.error).toMatch(/denied/i);

    (
      ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock
    ).mockResolvedValueOnce({ granted: true });
    (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///picked.jpg', width: 800, height: 1200 }],
    });

    const ok = await pickImageFromLibrary();
    expect(ok.canceled).toBe(false);
    expect(ok.uri).toBe('file:///picked.jpg');
  });

  it('reports camera available on native platforms even when web-only isAvailableAsync is absent', async () => {
    (CameraView.isAvailableAsync as jest.Mock).mockRejectedValueOnce(
      new Error('UnavailabilityError: isAvailableAsync')
    );
    await expect(checkCameraAvailability()).resolves.toBe(true);
  });

  it('handles Apple VisionKit / ML Kit scanner results cleanly', async () => {
    (CameraView.scanDocumentAsync as jest.Mock).mockResolvedValueOnce({
      pages: ['file:///scan_p1.jpg'],
    });
    const res = await launchAppleDocumentScanner();
    expect(res.canceled).toBe(false);
    expect(res.pages).toEqual(['file:///scan_p1.jpg']);
  });
});
