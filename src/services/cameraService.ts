import { CameraView, PermissionStatus } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { isScanSenseVisionAvailable } from '../../modules/scansense-vision';

export type CameraPermissionState =
  | 'loading'
  | 'granted'
  | 'denied-can-ask'
  | 'denied-permanent'
  | 'restricted'
  | 'unavailable';

export interface CameraCapabilityInfo {
  nativeVisionAvailable: boolean;
  systemDocumentScannerAvailable: boolean;
}

export function getCameraCapabilities(): CameraCapabilityInfo {
  return {
    nativeVisionAvailable: isScanSenseVisionAvailable(),
    systemDocumentScannerAvailable: Boolean(CameraView.isDocumentScannerAvailable),
  };
}

export async function checkCameraAvailability(): Promise<boolean> {
  // CameraView.isAvailableAsync() is web-only in expo-camera and throws UnavailabilityError on Android/iOS.
  if (Platform.OS !== 'web') {
    return true;
  }
  try {
    return await CameraView.isAvailableAsync();
  } catch {
    return false;
  }
}

export function mapPermissionResponseToState(
  granted: boolean,
  status: PermissionStatus | string,
  canAskAgain: boolean,
  hardwareAvailable = true
): CameraPermissionState {
  if (!hardwareAvailable) {
    return 'unavailable';
  }
  if (granted || status === PermissionStatus.GRANTED) {
    return 'granted';
  }
  if (status === PermissionStatus.UNDETERMINED) {
    return 'denied-can-ask';
  }
  if (!canAskAgain) {
    return 'denied-permanent';
  }
  return 'denied-can-ask';
}

export interface ImportedImageResult {
  canceled: boolean;
  uri?: string;
  width?: number;
  height?: number;
  error?: string;
}

export async function pickImageFromLibrary(): Promise<ImportedImageResult> {
  try {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      return {
        canceled: true,
        error:
          'Photo library access was denied. Enable photo permissions in iOS Settings to import images.',
      };
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 1,
      exif: false,
    });

    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { canceled: true };
    }

    const asset = result.assets[0];
    if (!asset.uri) {
      return { canceled: true, error: 'Selected image has no readable URI.' };
    }

    return {
      canceled: false,
      uri: asset.uri,
      width: asset.width,
      height: asset.height,
    };
  } catch (error) {
    return {
      canceled: true,
      error:
        error instanceof Error
          ? error.message
          : 'Failed to open the photo library.',
    };
  }
}

export async function launchAppleDocumentScanner(): Promise<{
  canceled: boolean;
  pages: string[];
  error?: string;
}> {
  try {
    if (!CameraView.isDocumentScannerAvailable) {
      return {
        canceled: true,
        pages: [],
        error: 'System Document Scanner is unavailable on this device.',
      };
    }

    const result = await CameraView.scanDocumentAsync({
      quality: 0.92,
      requestPdf: false,
    });

    if (!result || result.pages.length === 0) {
      return { canceled: true, pages: [] };
    }

    return {
      canceled: false,
      pages: result.pages,
    };
  } catch (error) {
    return {
      canceled: true,
      pages: [],
      error:
        error instanceof Error
          ? error.message
          : 'Native document scanner could not be launched.',
    };
  }
}
