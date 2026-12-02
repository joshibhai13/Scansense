import {
  areCornersInsideFrame,
  cornersToBoundingCropRect,
  formatBytes,
  getDefaultDocumentCorners,
  hasPerspectiveSkew,
  maxCornerDrift,
  orderDocumentCorners,
  rotateCornersClockwise90,
} from '@/utils/imageUtils';
import {
  computePolygonArea,
  isValidImageUri,
  sanitizeDescription,
  sanitizeScanName,
  validateCorners,
  validateScanName,
} from '@/utils/validation';

describe('validation utilities', () => {
  it('validates and sanitizes scan names', () => {
    expect(validateScanName('   ')).toEqual({
      valid: false,
      error: 'Please enter a name for this scan.',
    });
    expect(validateScanName('Passport Scan')).toEqual({ valid: true });
    expect(sanitizeScanName('   Receipt   #12  ', 'document')).toBe(
      'Receipt #12'
    );
    expect(sanitizeScanName('', 'object')).toMatch(/^Object \d{4}-\d{2}-\d{2}/);
  });

  it('validates image URIs safely', () => {
    expect(isValidImageUri('file:///tmp/photo.jpg')).toBe(true);
    expect(isValidImageUri('/var/mobile/photo.jpg')).toBe(true);
    expect(isValidImageUri('')).toBe(false);
    expect(isValidImageUri(null)).toBe(false);
    expect(isValidImageUri('https://example.com/a.jpg')).toBe(false);
  });

  it('sanitizes descriptions up to max length', () => {
    const longText = 'a'.repeat(600);
    expect(sanitizeDescription(`  ${longText}  `).length).toBe(500);
  });

  it('validates convex normalized corners and rejects degenerate/crossed quads', () => {
    const valid = getDefaultDocumentCorners(0.1);
    expect(validateCorners(valid)).toEqual({ valid: true });
    expect(computePolygonArea(valid)).toBeCloseTo(0.64, 4);

    // Out of [0, 1]
    expect(
      validateCorners({
        ...valid,
        topLeft: { x: -0.1, y: 0.1 },
      }).valid
    ).toBe(false);

    // Bow-tie crossed quadrilateral
    expect(
      validateCorners({
        topLeft: { x: 0.1, y: 0.1 },
        topRight: { x: 0.9, y: 0.9 },
        bottomRight: { x: 0.9, y: 0.1 },
        bottomLeft: { x: 0.1, y: 0.9 },
      }).valid
    ).toBe(false);

    // Tiny region
    expect(
      validateCorners({
        topLeft: { x: 0.49, y: 0.49 },
        topRight: { x: 0.51, y: 0.49 },
        bottomRight: { x: 0.51, y: 0.51 },
        bottomLeft: { x: 0.49, y: 0.51 },
      }).valid
    ).toBe(false);
  });
});

describe('image geometry utilities', () => {
  it('orders unordered points into canonical topLeft/topRight/bottomRight/bottomLeft', () => {
    const ordered = orderDocumentCorners([
      { x: 0.85, y: 0.9 },
      { x: 0.12, y: 0.15 },
      { x: 0.1, y: 0.88 },
      { x: 0.88, y: 0.12 },
    ]);
    expect(ordered.topLeft).toEqual({ x: 0.12, y: 0.15 });
    expect(ordered.topRight).toEqual({ x: 0.88, y: 0.12 });
    expect(ordered.bottomRight).toEqual({ x: 0.85, y: 0.9 });
    expect(ordered.bottomLeft).toEqual({ x: 0.1, y: 0.88 });
  });

  it('measures corner drift and frame margins accurately', () => {
    const a = getDefaultDocumentCorners(0.1);
    const b = {
      ...a,
      topRight: { x: 0.93, y: 0.14 },
    };
    expect(maxCornerDrift(a, b)).toBeCloseTo(0.05, 4);
    expect(areCornersInsideFrame(a, 0.02)).toBe(true);
    expect(
      areCornersInsideFrame({ ...a, topLeft: { x: 0.005, y: 0.1 } }, 0.02)
    ).toBe(false);
  });

  it('rotates corners 90 degrees clockwise and maps bounding crop rect', () => {
    const corners = {
      topLeft: { x: 0.1, y: 0.2 },
      topRight: { x: 0.8, y: 0.2 },
      bottomRight: { x: 0.8, y: 0.9 },
      bottomLeft: { x: 0.1, y: 0.9 },
    };
    const rotated = rotateCornersClockwise90(corners);
    expect(rotated.topLeft.x).toBeCloseTo(0.1, 4);
    expect(rotated.topLeft.y).toBeCloseTo(0.1, 4);

    const crop = cornersToBoundingCropRect(corners, 1000, 2000);
    expect(crop).toEqual({
      originX: 100,
      originY: 400,
      width: 700,
      height: 1400,
    });
    expect(hasPerspectiveSkew(corners)).toBe(false);
    expect(
      hasPerspectiveSkew({
        ...corners,
        topLeft: { x: 0.2, y: 0.25 },
      })
    ).toBe(true);
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });
});
