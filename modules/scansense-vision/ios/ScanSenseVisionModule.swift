import AVFoundation
import ExpoModulesCore

public final class ScanSenseVisionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ScanSenseVision")

    Property("isSupported") {
      return true
    }

    AsyncFunction("detectDocumentInImage") { (imageUri: String) -> [String: Any] in
      return try ScanSenseImageProcessor.detectDocument(in: imageUri)
    }

    AsyncFunction("processDocumentImage") { (options: ProcessDocumentOptions) -> [String: Any] in
      return try ScanSenseImageProcessor.processDocument(options: options)
    }

    View(ScanSenseLiveCameraView.self) {
      Events("onCameraReady", "onMountError", "onDocumentDetected")

      Prop("facing") { (view: ScanSenseLiveCameraView, facing: String?) in
        view.facing = (facing == "front") ? .front : .back
      }

      Prop("enableTorch") { (view: ScanSenseLiveCameraView, enableTorch: Bool?) in
        view.enableTorch = enableTorch ?? false
      }

      Prop("active") { (view: ScanSenseLiveCameraView, active: Bool?) in
        view.isActive = active ?? true
      }

      Prop("detectDocuments") { (view: ScanSenseLiveCameraView, detectDocuments: Bool?) in
        view.detectDocuments = detectDocuments ?? true
      }

      AsyncFunction("capturePhotoAsync") { (view: ScanSenseLiveCameraView, promise: Promise) in
        view.capturePhoto(promise: promise)
      }
    }
  }
}
