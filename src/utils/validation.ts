import { DocumentCorners, NormalizedPoint, ScanType } from '@/types/scan';

export const MAX_SCAN_NAME_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 500;

export function sanitizeScanName(name: string, fallbackType: ScanType = 'document'): string {
  const trimmed = name.trim().replace(/\s+/g, ' ');
  if (!trimmed) {
    return generateDefaultScanName(fallbackType);
  }
  return trimmed.slice(0, MAX_SCAN_NAME_LENGTH);
}

export function validateScanName(name: string): { valid: boolean; error?: string } {
  const trimmed = name.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a name for this scan.' };
  }
  if (trimmed.length > MAX_SCAN_NAME_LENGTH) {
    return {
      valid: false,
      error: `Name must be ${MAX_SCAN_NAME_LENGTH} characters or fewer.`,
    };
  }
  return { valid: true };
}

export function sanitizeDescription(description: string): string {
  return description.trim().slice(0, MAX_DESCRIPTION_LENGTH);
}

export function generateDefaultScanName(type: ScanType, date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const timePart = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const prefix = type === 'document' ? 'Document' : 'Object';
  return `${prefix} ${datePart} ${timePart}`;
}

export function isValidImageUri(uri: string | null | undefined): uri is string {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  return (
    trimmed.startsWith('file://') ||
    trimmed.startsWith('ph://') ||
    trimmed.startsWith('assets-library://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('data:image/')
  );
}

export function clampNormalized(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function clampPoint(point: NormalizedPoint): NormalizedPoint {
  return {
    x: clampNormalized(point.x),
    y: clampNormalized(point.y),
  };
}

export function validateCorners(corners: DocumentCorners): { valid: boolean; error?: string } {
  const pts = [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft];
  for (const pt of pts) {
    if (
      typeof pt.x !== 'number' ||
      typeof pt.y !== 'number' ||
      Number.isNaN(pt.x) ||
      Number.isNaN(pt.y) ||
      pt.x < 0 ||
      pt.x > 1 ||
      pt.y < 0 ||
      pt.y > 1
    ) {
      return { valid: false, error: 'Corner coordinates must be normalized between 0 and 1.' };
    }
  }

  // Ensure polygon has meaningful non-zero area (Shoelace formula)
  const area = computePolygonArea(corners);
  if (area < 0.02) {
    return { valid: false, error: 'Selected document region is too small.' };
  }

  // Check convexity via cross product sign consistency
  if (!isConvexQuad(corners)) {
    return { valid: false, error: 'Document corners must form a non-overlapping quadrilateral.' };
  }

  return { valid: true };
}

export function computePolygonArea(corners: DocumentCorners): number {
  const pts = [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft];
  let sum = 0;
  for (let i = 0; i < 4; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % 4];
    sum += curr.x * next.y - next.x * curr.y;
  }
  return Math.abs(sum) / 2;
}

export function isConvexQuad(corners: DocumentCorners): boolean {
  const pts = [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft];
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) > 1e-6) {
      const currentSign = cross > 0 ? 1 : -1;
      if (sign === 0) {
        sign = currentSign;
      } else if (sign !== currentSign) {
        return false;
      }
    }
  }
  return sign !== 0;
}
