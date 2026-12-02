import Foundation
import CoreImage
import Vision
import UIKit
import ExpoModulesCore

struct CornerPointRecord: Record {
  @Field
  var x: Double = 0.0

  @Field
  var y: Double = 0.0
}

struct DocumentCornersRecord: Record {
  @Field
  var topLeft: CornerPointRecord = CornerPointRecord()

  @Field
  var topRight: CornerPointRecord = CornerPointRecord()

  @Field
  var bottomRight: CornerPointRecord = CornerPointRecord()

  @Field
  var bottomLeft: CornerPointRecord = CornerPointRecord()
}

struct CropRectRecord: Record {
  @Field
  var originX: Double = 0.0

  @Field
  var originY: Double = 0.0

  @Field
  var width: Double = 0.0

  @Field
  var height: Double = 0.0
}

struct ProcessDocumentOptions: Record {
  @Field
  var imageUri: String = ""

  @Field
  var corners: DocumentCornersRecord?

  @Field
  var cropRect: CropRectRecord?

  @Field
  var rotationDegrees: Int = 0

  @Field
  var filter: String = "original"

  @Field
  var quality: Double = 0.92
}

enum ScanSenseVisionError: Error, LocalizedError {
  case invalidImageUri
  case failedToLoadImage
  case failedToRenderOutput
  case failedToEncodeJpeg

  var errorDescription: String? {
    switch self {
    case .invalidImageUri:
      return "Invalid or empty image URI."
    case .failedToLoadImage:
      return "Unable to load image data from file."
    case .failedToRenderOutput:
      return "Core Image failed to render the processed document."
    case .failedToEncodeJpeg:
      return "Failed to encode processed image to JPEG."
    }
  }
}

final class ScanSenseImageProcessor {
  static let sharedContext = CIContext(options: [.useSoftwareRenderer: false])

  static func resolveFileURL(from uriString: String) -> URL? {
    let trimmed = uriString.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return nil }
    if trimmed.hasPrefix("file://") {
      return URL(string: trimmed)
    }
    if trimmed.hasPrefix("/") {
      return URL(fileURLWithPath: trimmed)
    }
    return URL(string: trimmed)
  }

  static func loadOrientedCIImage(from uriString: String) throws -> CIImage {
    guard let url = resolveFileURL(from: uriString) else {
      throw ScanSenseVisionError.invalidImageUri
    }
    guard let raw = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]) else {
      throw ScanSenseVisionError.failedToLoadImage
    }
    // Normalize extent origin to (0, 0)
    if raw.extent.origin != .zero {
      return raw.transformed(
        by: CGAffineTransform(translationX: -raw.extent.origin.x, y: -raw.extent.origin.y)
      )
    }
    return raw
  }

  static func computeSharpnessScore(ciImage: CIImage) -> Double {
    let width = ciImage.extent.width
    let height = ciImage.extent.height
    guard width > 0, height > 0 else { return 0 }

    let targetMaxDim: CGFloat = 360.0
    let scale = min(1.0, targetMaxDim / max(width, height))
    let scaled = ciImage.transformed(by: CGAffineTransform(scaleX: scale, y: scale))

    guard let edgeFilter = CIFilter(name: "CIEdges") else { return 50.0 }
    edgeFilter.setValue(scaled, forKey: kCIInputImageKey)
    edgeFilter.setValue(2.0, forKey: kCIInputIntensityKey)
    guard let edges = edgeFilter.outputImage else { return 50.0 }

    guard let avgFilter = CIFilter(name: "CIAreaAverage") else { return 50.0 }
    avgFilter.setValue(edges, forKey: kCIInputImageKey)
    avgFilter.setValue(CIVector(cgRect: scaled.extent), forKey: kCIInputExtentKey)
    guard let avgImage = avgFilter.outputImage else { return 50.0 }

    var bitmap = [UInt8](repeating: 0, count: 4)
    sharedContext.render(
      avgImage,
      toBitmap: &bitmap,
      rowBytes: 4,
      bounds: CGRect(x: 0, y: 0, width: 1, height: 1),
      format: .RGBA8,
      colorSpace: CGColorSpaceCreateDeviceRGB()
    )

    let luma = (0.299 * Double(bitmap[0]) + 0.587 * Double(bitmap[1]) + 0.114 * Double(bitmap[2])) / 255.0
    // Typical sharp document edges yield ~0.04..0.25 average edge energy
    return min(100.0, max(0.0, luma * 500.0))
  }

  static func polygonArea(_ pts: [CGPoint]) -> Double {
    guard pts.count == 4 else { return 0.0 }
    var sum = 0.0
    for i in 0..<4 {
      let a = pts[i]
      let b = pts[(i + 1) % 4]
      sum += Double(a.x * b.y - b.x * a.y)
    }
    return abs(sum) / 2.0
  }

  static func detectDocument(in imageUri: String) throws -> [String: Any] {
    let ciImage = try loadOrientedCIImage(from: imageUri)
    let sharpness = computeSharpnessScore(ciImage: ciImage)
    let width = Int(ciImage.extent.width)
    let height = Int(ciImage.extent.height)

    let request = VNDetectRectanglesRequest()
    request.maximumObservations = 1
    request.minimumAspectRatio = 0.2
    request.maximumAspectRatio = 1.0
    request.minimumSize = 0.15
    request.quadratureTolerance = 35.0
    request.minimumConfidence = 0.45

    let handler = VNImageRequestHandler(ciImage: ciImage, orientation: .up, options: [:])
    try handler.perform([request])

    guard let obs = request.results?.first as? VNRectangleObservation else {
      return [
        "detected": false,
        "confidence": 0.0,
        "areaRatio": 0.0,
        "isPartiallyOutOfFrame": false,
        "sharpnessScore": sharpness,
        "width": width,
        "height": height
      ]
    }

    // Convert Vision bottom-left normalized coordinates to UI top-left normalized coordinates
    let tl = CGPoint(x: obs.topLeft.x, y: 1.0 - obs.topLeft.y)
    let tr = CGPoint(x: obs.topRight.x, y: 1.0 - obs.topRight.y)
    let br = CGPoint(x: obs.bottomRight.x, y: 1.0 - obs.bottomRight.y)
    let bl = CGPoint(x: obs.bottomLeft.x, y: 1.0 - obs.bottomLeft.y)

    let pts = [tl, tr, br, bl]
    let areaRatio = polygonArea(pts)
    let margin: CGFloat = 0.015
    let outOfFrame = pts.contains {
      $0.x < margin || $0.x > (1.0 - margin) || $0.y < margin || $0.y > (1.0 - margin)
    }

    return [
      "detected": true,
      "corners": [
        "topLeft": ["x": tl.x, "y": tl.y],
        "topRight": ["x": tr.x, "y": tr.y],
        "bottomRight": ["x": br.x, "y": br.y],
        "bottomLeft": ["x": bl.x, "y": bl.y]
      ],
      "confidence": Double(obs.confidence),
      "areaRatio": areaRatio,
      "isPartiallyOutOfFrame": outOfFrame,
      "sharpnessScore": sharpness,
      "width": width,
      "height": height
    ]
  }

  static func processDocument(options: ProcessDocumentOptions) throws -> [String: Any] {
    var workingImage = try loadOrientedCIImage(from: options.imageUri)

    // 1. Perspective correction using actual 4 corner coordinates (CIPerspectiveCorrection)
    if let corners = options.corners {
      let w = workingImage.extent.width
      let h = workingImage.extent.height
      // Map UI top-left normalized points to Core Image bottom-left pixel coordinates
      let topLeft = CGPoint(x: corners.topLeft.x * w, y: (1.0 - corners.topLeft.y) * h)
      let topRight = CGPoint(x: corners.topRight.x * w, y: (1.0 - corners.topRight.y) * h)
      let bottomRight = CGPoint(x: corners.bottomRight.x * w, y: (1.0 - corners.bottomRight.y) * h)
      let bottomLeft = CGPoint(x: corners.bottomLeft.x * w, y: (1.0 - corners.bottomLeft.y) * h)

      if let perspective = CIFilter(name: "CIPerspectiveCorrection") {
        perspective.setValue(workingImage, forKey: kCIInputImageKey)
        perspective.setValue(CIVector(cgPoint: topLeft), forKey: "inputTopLeft")
        perspective.setValue(CIVector(cgPoint: topRight), forKey: "inputTopRight")
        perspective.setValue(CIVector(cgPoint: bottomRight), forKey: "inputBottomRight")
        perspective.setValue(CIVector(cgPoint: bottomLeft), forKey: "inputBottomLeft")
        if let warped = perspective.outputImage {
          workingImage = normalizeOrigin(warped)
        }
      }
    } else if let crop = options.cropRect, crop.width > 1, crop.height > 1 {
      // Optional orthogonal crop when explicit corner warp is omitted
      let h = workingImage.extent.height
      let rect = CGRect(
        x: max(0, crop.originX),
        y: max(0, h - crop.originY - crop.height),
        width: min(workingImage.extent.width - max(0, crop.originX), crop.width),
        height: min(h, crop.height)
      )
      workingImage = normalizeOrigin(workingImage.cropped(to: rect))
    }

    // 2. Clockwise rotation in 90-degree increments
    let normalizedRotation = ((options.rotationDegrees % 360) + 360) % 360
    if normalizedRotation != 0 {
      let radians = -CGFloat(normalizedRotation) * (.pi / 180.0)
      workingImage = normalizeOrigin(workingImage.transformed(by: CGAffineTransform(rotationAngle: radians)))
    }

    // 3. Document enhancement filters
    workingImage = applyDocumentFilter(options.filter, to: workingImage)

    // 4. Downscale ultra-huge images safely to max 3200px to avoid memory spikes
    let maxDimension: CGFloat = 3200.0
    let maxSide = max(workingImage.extent.width, workingImage.extent.height)
    if maxSide > maxDimension {
      let scale = maxDimension / maxSide
      workingImage = normalizeOrigin(workingImage.transformed(by: CGAffineTransform(scaleX: scale, y: scale)))
    }

    guard let cgImage = sharedContext.createCGImage(workingImage, from: workingImage.extent) else {
      throw ScanSenseVisionError.failedToRenderOutput
    }

    let uiImage = UIImage(cgImage: cgImage)
    let clampedQuality = min(1.0, max(0.3, options.quality))
    guard let jpegData = uiImage.jpegData(compressionQuality: clampedQuality) else {
      throw ScanSenseVisionError.failedToEncodeJpeg
    }

    let filename = "scansense_proc_\(UUID().uuidString).jpg"
    let outputURL = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
    try jpegData.write(to: outputURL, options: .atomic)

    return [
      "uri": outputURL.absoluteString,
      "width": Int(workingImage.extent.width),
      "height": Int(workingImage.extent.height)
    ]
  }

  private static func normalizeOrigin(_ image: CIImage) -> CIImage {
    if image.extent.origin == .zero {
      return image
    }
    return image.transformed(
      by: CGAffineTransform(translationX: -image.extent.origin.x, y: -image.extent.origin.y)
    )
  }

  private static func applyDocumentFilter(_ filter: String, to image: CIImage) -> CIImage {
    switch filter {
    case "enhanced":
      var output = image
      if let controls = CIFilter(name: "CIColorControls") {
        controls.setValue(output, forKey: kCIInputImageKey)
        controls.setValue(1.22, forKey: kCIInputContrastKey)
        controls.setValue(0.04, forKey: kCIInputBrightnessKey)
        controls.setValue(1.05, forKey: kCIInputSaturationKey)
        output = controls.outputImage ?? output
      }
      if let sharpen = CIFilter(name: "CIUnsharpMask") {
        sharpen.setValue(output, forKey: kCIInputImageKey)
        sharpen.setValue(1.5, forKey: kCIInputRadiusKey)
        sharpen.setValue(0.45, forKey: kCIInputIntensityKey)
        output = sharpen.outputImage ?? output
      }
      return output

    case "grayscale":
      var output = image
      if let mono = CIFilter(name: "CIPhotoEffectMono") {
        mono.setValue(output, forKey: kCIInputImageKey)
        output = mono.outputImage ?? output
      }
      if let controls = CIFilter(name: "CIColorControls") {
        controls.setValue(output, forKey: kCIInputImageKey)
        controls.setValue(1.16, forKey: kCIInputContrastKey)
        controls.setValue(0.03, forKey: kCIInputBrightnessKey)
        output = controls.outputImage ?? output
      }
      return output

    case "bw":
      var output = image
      if let noir = CIFilter(name: "CIPhotoEffectNoir") {
        noir.setValue(output, forKey: kCIInputImageKey)
        output = noir.outputImage ?? output
      }
      if let controls = CIFilter(name: "CIColorControls") {
        controls.setValue(output, forKey: kCIInputImageKey)
        controls.setValue(1.75, forKey: kCIInputContrastKey)
        controls.setValue(0.10, forKey: kCIInputBrightnessKey)
        output = controls.outputImage ?? output
      }
      if let sharpen = CIFilter(name: "CIUnsharpMask") {
        sharpen.setValue(output, forKey: kCIInputImageKey)
        sharpen.setValue(1.6, forKey: kCIInputRadiusKey)
        sharpen.setValue(0.65, forKey: kCIInputIntensityKey)
        output = sharpen.outputImage ?? output
      }
      return output

    default:
      return image
    }
  }
}
