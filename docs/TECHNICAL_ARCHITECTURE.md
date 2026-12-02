# ScanSense Technical Architecture

This document explains the internal mechanics of camera hardware access, live and still document detection, perspective-corrected image processing, persistent local storage, and PDF export in **ScanSense**.

---

## 1. Camera Hardware Access & Lifecycle

ScanSense uses two complementary camera layers:

1. **Native Live Vision Camera (`ScanSenseLiveCameraView.swift`)** — used on the Document Camera screen (`src/app/scanner/document.tsx`) when compiled via EAS Build:
   - Inherits from `ExpoView` with `AVCaptureVideoPreviewLayer.self` as its backing `CALayer` (`videoGravity = .resizeAspectFill`).
   - Runs an `AVCaptureSession` (`.photo` preset) on a dedicated serial `sessionQueue` (`com.scansense.camera.session`) to prevent blocking the main UI thread.
   - Attaches both `AVCapturePhotoOutput` (high-resolution JPEG capture) and `AVCaptureVideoDataOutput` (`32BGRA` pixel buffers for real-time Vision analysis).
   - Implements `EXAppLifecycleListener` (`onAppBackgrounded` / `onAppForegrounded`) alongside React Native `AppState` listeners in `src/components/CameraView.tsx` so the camera session cleanly stops when backgrounded or when navigating away (`useFocusEffect`), and resumes when returning.
   - Prevents duplicate captures using an atomic `captureLockRef` in `ScanSenseCamera` and `capturingRef` in the scanner screens.

2. **`expo-camera` `CameraView`** — used on the Object Camera screen (`src/app/scanner/object.tsx`) for rear/front camera switching and torch control, and as the automatic fallback on the Document Camera screen if the native Swift module is absent (e.g., Expo Go).

---

## 2. Document Boundary Detection (`VNDetectRectanglesRequest`)

### Coordinate System Alignment
- Apple's **Vision** framework returns `VNRectangleObservation` corner points (`topLeft`, `topRight`, `bottomRight`, `bottomLeft`) in **normalized bottom-left origin coordinates** (`[0, 1] x [0, 1]`).
- React Native and `react-native-svg` operate in **top-left origin coordinates**.
- For still images (`ScanSenseImageProcessor.detectDocument`):
  1. The image is loaded with `CIImage(contentsOf: url, options: [.applyOrientationProperty: true])` and translated to `(0, 0)` origin so EXIF rotation is baked in.
  2. `VNImageRequestHandler(ciImage:orientation:.up)` runs `VNDetectRectanglesRequest`.
  3. Each corner is converted via `(x, 1.0 - y)`.
- For live video frames (`ScanSenseLiveCameraView.captureOutput`):
  1. Frames are throttled to ~120 ms (`~8 fps`) and dropped while `isProcessingFrame` is true to avoid memory pressure or thermal throttling.
  2. Upright normalized coordinates are projected through the exact `.resizeAspectFill` scale and offset of `previewLayer.bounds` so the SVG polygon (`src/components/DocumentOutline.tsx`) tracks physical paper edges accurately across different iPhone screen aspect ratios.

### Stability, Framing & Sharpness Checks (Auto-Capture)
`src/services/documentDetectionService.ts` evaluates each observation with `evaluateDocumentStability`:
- **Edge Clipping**: Checks `areCornersInsideFrame(corners, 0.02)` and `areaRatio <= 0.94` so captures are blocked if any corner touches or extends past the frame border.
- **Size Check**: Requires `areaRatio >= 0.12` (Shoelace polygon area) so distant tiny rectangles do not trigger capture.
- **Sharpness Score**: `ScanSenseImageProcessor.computeSharpnessScore` downscales the frame to <= 360px, runs Core Image `CIEdges` (`inputIntensity: 2.0`), computes `CIAreaAverage`, and reads the 1x1 pixel luma energy (`0..100`). Frames below `MIN_SHARPNESS_SCORE = 12` pause auto-capture until focus stabilizes.
- **Temporal Stability**: Tracks `maxCornerDrift(anchorCorners, currentCorners) <= 0.025` continuously for `AUTO_CAPTURE_STABILITY_MS = 1100` ms before invoking the capture callback once (with a 2.5s cooldown guard).

---

## 3. Document Image Processing & Perspective Correction

1. **Perspective Warping (`CIPerspectiveCorrection`)**:
   - In `ScanSenseImageProcessor.processDocument`, UI-normalized corners `(x, y)` (top-left origin) are mapped to Core Image pixel coordinates `(x * W, (1 - y) * H)` (bottom-left origin).
   - Core Image's `CIPerspectiveCorrection` applies a projective homography transforming the user-adjusted quadrilateral into a rectified rectangle.
2. **Rotation & Downscaling**:
   - Rotates in 90° clockwise increments (`CGAffineTransform(rotationAngle:)`), normalizing `extent.origin` back to `(0, 0)` after every transform.
   - Caps output dimensions to `3200px` max side to keep memory usage bounded on high-megapixel iPhones.
3. **Enhancement Filters**:
   - `original`: Rectified color image without tone filters.
   - `enhanced`: `CIColorControls` (contrast `1.22`, brightness `0.04`, saturation `1.05`) + `CIUnsharpMask`.
   - `grayscale`: `CIPhotoEffectMono` + `CIColorControls` contrast boost.
   - `bw`: `CIPhotoEffectNoir` + high-contrast `CIColorControls` (`1.75`) + `CIUnsharpMask` for crisp black-and-white document legibility.
4. **Honest Fallback**:
   - If running without the native module, `src/services/imageProcessingService.ts` uses `expo-image-manipulator` (`ImageManipulator.manipulate`) for orthogonal bounding crop and rotation, sets `perspectiveCorrected: false`, and surfaces an explicit notice rather than mislabeling an orthogonal crop as perspective correction.

---

## 4. Persistent Local Storage (SQLite + FileSystem)

- **Metadata (`expo-sqlite`)**: `scansense.db` runs in `WAL` mode with `PRAGMA foreign_keys = ON`.
  - `scans`: stores scan ID, name, `type` (`'document' | 'object'`), primary original & processed paths, timestamps, `page_count`, `description`, `filter`, and serialized `corners_json`.
  - `scan_pages`: stores ordered multi-page entries referencing `scans(id) ON DELETE CASCADE`.
  - `app_settings`: persists user preferences (`autoCaptureEnabled`, `defaultFilter`, `hapticsEnabled`).
- **Binary Media (`expo-file-system`)**:
  - Transient camera/cache files are copied into `Paths.document/scansense_media/<scanId>/` inside `createScan`, `appendPageToScan`, and `updateScanProcessedImage`.
  - Transactions roll back copied directories if SQLite insertion fails, and `deleteScan` removes both the SQLite row and the scan's directory on disk.
  - `doesLocalFileExist` checks `new File(uri).exists` before rendering so missing files degrade gracefully to an informative placeholder rather than crashing.

---

## 5. PDF Generation (`expo-print` + `expo-sharing`)

- `src/services/pdfService.ts` reads each page image from disk via `await new File(uri).base64()` and embeds it as a `data:image/jpeg;base64,...` URI inside an HTML document with `@page { margin: 0; }` and `.page { page-break-after: always; break-after: page; }`.
- Embedding base64 data URIs avoids iOS WKWebView sandboxing quirks with local `file://` image paths inside `Print.printToFileAsync`.
- `Print.printToFileAsync` produces a genuine multi-page PDF rendered by iOS UIKit/WebKit print engines, which is copied to `Paths.cache/scansense_exports/<sanitized_title>.pdf` and shared via `Sharing.shareAsync` (`UTI: 'com.adobe.pdf'`, `mimeType: 'application/pdf'`).
