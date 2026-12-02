import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'react-native';

import {
  CropRect,
  DocumentCorners,
  DocumentFilterPreset,
} from '@/types/scan';
import {
  cornersToBoundingCropRect,
  hasPerspectiveSkew,
} from '@/utils/imageUtils';
import { isValidImageUri, validateCorners } from '@/utils/validation';
import {
  isScanSenseVisionAvailable,
  processDocumentImageNative,
} from '../../modules/scansense-vision';

export interface ProcessDocumentInput {
  imageUri: string;
  corners?: DocumentCorners | null;
  cropRect?: CropRect | null;
  rotationDegrees?: number;
  filter: DocumentFilterPreset;
  quality?: number;
}

export interface ProcessDocumentOutput {
  uri: string;
  width: number;
  height: number;
  perspectiveCorrected: boolean;
  usedNativeCoreImage: boolean;
  notice?: string;
}

export function getImageDimensions(
  uri: string
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      (error) => reject(error ?? new Error('Unable to read image dimensions.'))
    );
  });
}

export async function processDocumentImage(
  input: ProcessDocumentInput
): Promise<ProcessDocumentOutput> {
  if (!isValidImageUri(input.imageUri)) {
    throw new Error('Cannot process an invalid image URI.');
  }

  const rotation = (((input.rotationDegrees ?? 0) % 360) + 360) % 360;
  const quality = input.quality ?? 0.92;

  if (input.corners) {
    const check = validateCorners(input.corners);
    if (!check.valid) {
      throw new Error(check.error ?? 'Invalid document corner selection.');
    }
  }

  // Primary path: Native Swift Core Image CIPerspectiveCorrection + hardware filters
  if (isScanSenseVisionAvailable()) {
    const nativeResult = await processDocumentImageNative({
      imageUri: input.imageUri,
      corners: input.corners ?? null,
      cropRect: input.cropRect ?? null,
      rotationDegrees: rotation,
      filter: input.filter,
      quality,
    });

    if (nativeResult) {
      return {
        uri: nativeResult.uri,
        width: nativeResult.width,
        height: nativeResult.height,
        perspectiveCorrected: Boolean(input.corners),
        usedNativeCoreImage: true,
      };
    }
  }

  // Fallback path (Expo Go / non-native build): use SDK 58 ImageManipulator context API
  // Note: expo-image-manipulator supports orthogonal crop, rotate, and resize, NOT perspective warp.
  const dims = await getImageDimensions(input.imageUri);
  const context = ImageManipulator.manipulate(input.imageUri);

  let notice: string | undefined;

  if (input.cropRect && input.cropRect.width > 1 && input.cropRect.height > 1) {
    context.crop(input.cropRect);
  } else if (input.corners) {
    const bounding = cornersToBoundingCropRect(
      input.corners,
      dims.width,
      dims.height
    );
    context.crop(bounding);
    if (hasPerspectiveSkew(input.corners)) {
      notice =
        'Rectangular bounding crop applied. True 4-corner perspective warp and Core Image filters require the iOS EAS build.';
    }
  }

  if (rotation !== 0) {
    context.rotate(rotation);
  }

  // Safely cap massive images to prevent memory exhaustion
  if (Math.max(dims.width, dims.height) > 3200) {
    if (dims.width >= dims.height) {
      context.resize({ width: 3200 });
    } else {
      context.resize({ height: 3200 });
    }
  }

  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    format: SaveFormat.JPEG,
    compress: quality,
  });

  if (input.filter !== 'original' && !notice) {
    notice =
      'Color enhancement filters (Grayscale / B&W / Contrast) require the iOS Core Image EAS build.';
  }

  return {
    uri: saved.uri,
    width: saved.width,
    height: saved.height,
    perspectiveCorrected: false,
    usedNativeCoreImage: false,
    notice,
  };
}

export async function normalizeAndCompressCapturedImage(
  imageUri: string,
  maxDimension = 2600,
  compress = 0.9
): Promise<{ uri: string; width: number; height: number }> {
  if (!isValidImageUri(imageUri)) {
    throw new Error('Invalid captured image URI.');
  }
  const dims = await getImageDimensions(imageUri);
  const context = ImageManipulator.manipulate(imageUri);

  if (Math.max(dims.width, dims.height) > maxDimension) {
    if (dims.width >= dims.height) {
      context.resize({ width: maxDimension });
    } else {
      context.resize({ height: maxDimension });
    }
  }

  const rendered = await context.renderAsync();
  return rendered.saveAsync({
    format: SaveFormat.JPEG,
    compress,
  });
}
