# ScanSense — Smart Document & Object Scanner

**ScanSense** is a cross-platform iOS-first mobile application built with **React Native**, **Expo (SDK 58)**, **TypeScript**, and a custom **Swift Expo Native Module (`ScanSenseVision`)** using Apple **AVFoundation**, **Vision**, and **Core Image**.

It provides real hardware camera integration, automatic document boundary detection, interactive 4-corner perspective correction, document enhancement filters, offline object cataloging, persistent SQLite + local filesystem storage, and real single-/multi-page PDF generation & export—designed to be developed on Windows and compiled for iOS via **EAS Build**.

---

## 1. Features

### Document Scanner
- **Live Camera Preview & Hardware Controls**: Real rear-camera preview with torch toggle, permission state handling (`granted`, `denied`, `restricted`, `unavailable`), and app background/foreground lifecycle management.
- **Real-Time Document Detection**: Uses Apple's `VNDetectRectanglesRequest` on live `AVCaptureVideoDataOutput` frames to detect 4 document corners and render a live vector outline (`react-native-svg`).
- **Smart Auto-Capture**: Verifies all 4 corners fit inside the frame, checks document area ratio and Core Image edge sharpness (`CIEdges` + `CIAreaAverage`), tracks corner stability across frames, and triggers capture after ~1.1s of steady framing (can be toggled to **Manual** at any time).
- **Document Editor**:
  - Interactive draggable 4-corner handles (`InteractiveCornerOverlay`).
  - True 4-point **perspective correction** via Core Image `CIPerspectiveCorrection`.
  - 90° clockwise rotation and enhancement filters (`Original`, `Enhanced`, `Grayscale`, `B&W Scan`).
  - Before-and-after preview (`Adjust Corners` / `Processed` / `Original`) and full original restoration.
- **Multi-Page Support & PDF Export**: Add additional pages to any saved document and export single- or multi-page PDFs via `expo-print` + iOS Share Sheet (`expo-sharing`).
- **Photo Library Import & VisionKit**: Import existing photos (`expo-image-picker`) or optionally invoke Apple's built-in `VNDocumentCameraViewController` (`CameraView.scanDocumentAsync`) when available.

### Object Scanner
- **Dedicated Object Camera**: Supports rear/front camera switching, torch toggle, centering reticle, and photo library import.
- **Offline Cataloging**: Name and describe physical objects with zero internet or AI API dependency.

### Library & Persistence
- **SQLite Metadata + Local File Storage**: Stores scan metadata and multi-page records in SQLite (`expo-sqlite`) and copies images into persistent `Paths.document/scansense_media/<scanId>/` storage.
- **Search, Filter, Sort & Views**: Search by name or description, filter (`All` / `Docs` / `Objects`), sort (`Newest` / `Oldest`), and toggle between `Grid` and `List` views.
- **Scan Management**: Rename scans, edit object descriptions, re-edit document pages, share images/PDFs, and delete scans with automatic file cleanup.

---

## 2. Technology Stack

| Layer | Technology |
| :--- | :--- |
| Framework | Expo SDK 58 (`~58.1.0`), React Native `0.88.1`, React `19.3.0` |
| Language | TypeScript (`strict: true`) |
| Navigation | Expo Router (`~58.0.33`) |
| Camera | Custom Swift `AVCaptureSession` (`ScanSenseVision`) + `expo-camera` (`CameraView`) |
| Document Detection | Apple `Vision` framework (`VNDetectRectanglesRequest`) |
| Image Processing | Apple `CoreImage` (`CIPerspectiveCorrection`, `CIColorControls`, `CIPhotoEffectMono`, `CIPhotoEffectNoir`, `CIUnsharpMask`) + `expo-image-manipulator` fallback |
| Local Storage | `expo-sqlite` + `expo-file-system` (`File`, `Directory`, `Paths`) |
| PDF & Sharing | `expo-print` + `expo-sharing` |
| Vector Overlays & Icons | `react-native-svg`, `@expo/vector-icons` |
| Cloud iOS Builds | EAS Build (`eas.json`) |
| Testing & Linting | `jest`, `jest-expo`, `eslint` (`eslint-config-expo`) |

---

## 3. Application Architecture

```text
Scansense/
├── app.json                         # Expo config, iOS bundle ID, Info.plist permissions, plugins
├── eas.json                         # EAS Build profiles (development, simulator, preview, production)
├── modules/scansense-vision/        # Local Expo Native iOS Module (Swift + Podspec)
│   ├── expo-module.config.json
│   ├── index.ts                     # Safe optional JS bridge (never crashes if native missing)
│   └── ios/
│       ├── ScanSenseVision.podspec
│       ├── ScanSenseVisionModule.swift
│       ├── ScanSenseLiveCameraView.swift
│       └── ScanSenseImageProcessor.swift
├── src/
│   ├── app/                         # Expo Router screens
│   │   ├── _layout.tsx              # Root Stack + SQLite init + Light/Dark ThemeProvider
│   │   ├── index.tsx                # Home Dashboard
│   │   ├── settings.tsx             # Preferences & capability diagnostics
│   │   ├── scanner/
│   │   │   ├── document.tsx         # Live Document Camera + Auto-Capture
│   │   │   ├── object.tsx           # Object Camera (rear/front + torch)
│   │   │   ├── preview.tsx          # Capture Preview + Quick Save / Object Metadata
│   │   │   └── editor.tsx           # Interactive Corners, Perspective Warp, Filters & Rotate
│   │   └── library/
│   │       ├── index.tsx            # Searchable Grid/List Library
│   │       └── details.tsx          # Scan Details, Multi-page Strip, PDF Export, Rename, Delete
│   ├── components/                  # Reusable UI components (CameraView, DocumentOutline, etc.)
│   ├── hooks/                       # useCameraPermissions, useDocumentDetection, theme hooks
│   ├── services/                    # camera, detection, imageProcessing, storage, pdf, session
│   ├── types/                       # Shared TypeScript interfaces
│   └── utils/                       # Geometry & input validation helpers
├── __tests__/                       # Jest unit & service integration tests
└── docs/TECHNICAL_ARCHITECTURE.md   # Deep-dive technical reference
```

---

## 4. Installation & Development Setup on Windows

> **Note:** Developing on Windows means Xcode is not available locally. You author and test TypeScript/UI/unit tests on Windows, and compile iOS `.ipa` binaries in the cloud using **EAS Build**.

### Prerequisites
1. **Node.js 20+** (verified on `v24.10.0`) and **npm**
2. **Git**
3. **Expo Account** (free) + **Apple Developer Account** (required for physical iPhone Ad Hoc / TestFlight distribution via EAS Build; Simulator builds do not require a paid Apple Developer account)

### Install Dependencies
```bash
npm install
```

### Verify Locally on Windows
```bash
npm run typecheck   # npx tsc --noEmit
npm run lint        # npx expo lint
npm test            # npx jest
```

---

## 5. Running the Application & EAS Cloud Builds (iOS from Windows)

### Option A: Build an iOS Development Build via EAS (Recommended — Enables Full Native Vision & Core Image)
Because `ScanSenseVision` uses native Swift (`AVFoundation`, `Vision`, `CoreImage`), it is **not** bundled inside the generic Expo Go app. Build a custom Development Client in the cloud from Windows:

```bash
# 1. Authenticate with Expo
npx eas-cli@latest login

# 2. Initialize / link EAS project (first time only)
npx eas-cli@latest init

# 3. Build Development Client for physical iPhone (requires Apple Developer account)
npx eas-cli@latest build --platform ios --profile development

# OR build a Preview IPA for internal testing
npx eas-cli@latest build --platform ios --profile preview
```

Once EAS finishes building, scan the QR code on your iPhone to install the Development Build, then start Metro from Windows:
```bash
npx expo start --dev-client
```

### Option B: Expo Go (UI & Fallback Inspection Only)
```bash
npx expo start
```
When opened in Expo Go, ScanSense detects that `ScanSenseVision` is absent and gracefully switches to **Manual Capture Mode** (`expo-camera` `CameraView` + `expo-image-manipulator` bounding crop/rotate) without crashing. Live 4-corner tracking, `CIPerspectiveCorrection`, and Core Image filters require Option A (EAS Build).

---

## 6. Camera Permission Configuration

Configured in [`app.json`](app.json):
- `NSCameraUsageDescription`: Explains document scanning and object capture usage.
- `NSPhotoLibraryUsageDescription` / `NSPhotoLibraryAddUsageDescription`: Enables gallery import and saving exports.
- Config plugins `expo-camera` and `expo-image-picker` inject native permission strings during EAS Prebuild.
- Runtime permissions are managed by `useCameraPermissions()` in `src/hooks/useCameraPermissions.ts`, handling `denied-can-ask`, `denied-permanent` (deep-linking to iOS Settings via `Linking.openSettings()`), `restricted`, and `unavailable` states.

---

## 7. Document Detection, Image Processing, Storage & PDF Summary

- **Document Detection**: `ScanSenseLiveCameraView.swift` runs `VNDetectRectanglesRequest` at ~8 fps on `AVCaptureVideoDataOutput` buffers and projects Vision bottom-left coordinates into `.resizeAspectFill` UI coordinates. `src/services/documentDetectionService.ts` evaluates frame boundaries, area ratio, sharpness, and temporal corner stability before triggering auto-capture.
- **Image Processing**: `ScanSenseImageProcessor.swift` applies `CIPerspectiveCorrection` from the 4 normalized corner points, 90° rotations, and Core Image document filters (`enhanced`, `grayscale`, `bw`).
- **Local Storage**: `src/services/storageService.ts` persists scan and page metadata in `scansense.db` (SQLite WAL mode with foreign key cascade) and stores JPEGs under `Paths.document/scansense_media/<scanId>/`. Deleting a scan removes both DB records and disk files.
- **PDF Export**: `src/services/pdfService.ts` embeds local page images as base64 data URIs inside paginated HTML (`page-break-after: always`) and renders a true `.pdf` document using `expo-print`, then exposes iOS Share Sheet export via `expo-sharing`.

---

## 8. Known Limitations

1. **No Physical iOS Hardware Execution on Windows**: Swift compilation (`ScanSenseVision`) and real iPhone camera/Vision testing require running an EAS iOS Build on a physical iOS device; only TypeScript, ESLint, Expo Autolinking resolution, and mocked Jest service suites were executed on Windows.
2. **Perspective Correction in Expo Go**: `expo-image-manipulator` supports orthogonal crop/rotate/resize only. True 4-corner homography (`CIPerspectiveCorrection`) and Core Image filters require the EAS iOS native build.
3. **iOS Simulator Camera**: Apple's iOS Simulator does not emulate camera hardware; `ScanSenseLiveCameraView` and `useCameraPermissions` detect this and offer Photo Library import fallback.
4. **Module Scope**: `ScanSenseVision` targets iOS (`"platforms": ["apple"]`). Android native Vision/OpenCV support is not included in this iOS-focused MVP.

---

## 9. Future Improvements

- Batch multi-page scanning mode directly inside the camera before entering preview.
- On-device OCR text extraction using Apple Vision `VNRecognizeTextRequest` to make scanned documents full-text searchable.
- iCloud Drive / Files folder sync and PDF password protection.
- Automatic shadow removal and adaptive local thresholding in Core Image (`CICoreImage` custom `CIKernel`).
