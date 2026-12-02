import { CropRect, DocumentCorners, NormalizedPoint } from '@/types/scan';
import { clampPoint } from '@/utils/validation';

export function getDefaultDocumentCorners(inset = 0.08): DocumentCorners {
  const min = inset;
  const max = 1 - inset;
  return {
    topLeft: { x: min, y: min },
    topRight: { x: max, y: min },
    bottomRight: { x: max, y: max },
    bottomLeft: { x: min, y: max },
  };
}

export function normalizeCorners(corners: DocumentCorners): DocumentCorners {
  return {
    topLeft: clampPoint(corners.topLeft),
    topRight: clampPoint(corners.topRight),
    bottomRight: clampPoint(corners.bottomRight),
    bottomLeft: clampPoint(corners.bottomLeft),
  };
}

/**
 * Orders four arbitrary points into canonical [topLeft, topRight, bottomRight, bottomLeft].
 */
export function orderDocumentCorners(points: NormalizedPoint[]): DocumentCorners {
  if (points.length !== 4) {
    return getDefaultDocumentCorners();
  }

  const sortedBySum = [...points].sort((a, b) => a.x + a.y - (b.x + b.y));
  const topLeft = sortedBySum[0];
  const bottomRight = sortedBySum[3];

  const remaining = [sortedBySum[1], sortedBySum[2]];
  const sortedByDiff = remaining.sort((a, b) => a.y - a.x - (b.y - b.x));
  const topRight = sortedByDiff[0];
  const bottomLeft = sortedByDiff[1];

  return normalizeCorners({ topLeft, topRight, bottomRight, bottomLeft });
}

/**
 * Computes maximum Euclidean corner displacement between two frames.
 */
export function maxCornerDrift(a: DocumentCorners, b: DocumentCorners): number {
  const pairs: [NormalizedPoint, NormalizedPoint][] = [
    [a.topLeft, b.topLeft],
    [a.topRight, b.topRight],
    [a.bottomRight, b.bottomRight],
    [a.bottomLeft, b.bottomLeft],
  ];
  let maxDist = 0;
  for (const [p1, p2] of pairs) {
    const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    if (dist > maxDist) {
      maxDist = dist;
    }
  }
  return maxDist;
}

/**
 * Checks if any corner sits within `margin` of the frame boundary,
 * indicating the document may be partially clipped outside the frame.
 */
export function areCornersInsideFrame(corners: DocumentCorners, margin = 0.02): boolean {
  const pts = [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft];
  return pts.every(
    (p) => p.x >= margin && p.x <= 1 - margin && p.y >= margin && p.y <= 1 - margin
  );
}

/**
 * Rotates normalized corners clockwise by 90 degrees around image center.
 */
export function rotateCornersClockwise90(corners: DocumentCorners): DocumentCorners {
  const rotatePt = (p: NormalizedPoint): NormalizedPoint => ({
    x: 1 - p.y,
    y: p.x,
  });

  return normalizeCorners({
    topLeft: rotatePt(corners.bottomLeft),
    topRight: rotatePt(corners.topLeft),
    bottomRight: rotatePt(corners.topRight),
    bottomLeft: rotatePt(corners.bottomRight),
  });
}

/**
 * Computes an orthogonal bounding crop rect in pixel coordinates from normalized corners.
 * Used when performing fallback rectangular cropping without perspective warping.
 */
export function cornersToBoundingCropRect(
  corners: DocumentCorners,
  imageWidth: number,
  imageHeight: number
): CropRect {
  const xs = [
    corners.topLeft.x,
    corners.topRight.x,
    corners.bottomRight.x,
    corners.bottomLeft.x,
  ];
  const ys = [
    corners.topLeft.y,
    corners.topRight.y,
    corners.bottomRight.y,
    corners.bottomLeft.y,
  ];

  const minX = Math.max(0, Math.floor(Math.min(...xs) * imageWidth));
  const maxX = Math.min(imageWidth, Math.ceil(Math.max(...xs) * imageWidth));
  const minY = Math.max(0, Math.floor(Math.min(...ys) * imageHeight));
  const maxY = Math.min(imageHeight, Math.ceil(Math.max(...ys) * imageHeight));

  return {
    originX: minX,
    originY: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

/**
 * Checks whether corners significantly deviate from an axis-aligned rectangle,
 * meaning true perspective correction is warranted.
 */
export function hasPerspectiveSkew(corners: DocumentCorners, threshold = 0.015): boolean {
  const topDiff = Math.abs(corners.topLeft.y - corners.topRight.y);
  const bottomDiff = Math.abs(corners.bottomLeft.y - corners.bottomRight.y);
  const leftDiff = Math.abs(corners.topLeft.x - corners.bottomLeft.x);
  const rightDiff = Math.abs(corners.topRight.x - corners.bottomRight.x);
  return Math.max(topDiff, bottomDiff, leftDiff, rightDiff) > threshold;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

export function formatScanDate(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
