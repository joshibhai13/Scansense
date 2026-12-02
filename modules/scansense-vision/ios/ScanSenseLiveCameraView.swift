import AVFoundation
import CoreImage
import ExpoModulesCore
import UIKit
import Vision

private final class PhotoCaptureDelegateProxy: NSObject, AVCapturePhotoCaptureDelegate {
  private let completion: (Result<[String: Any], Error>) -> Void

  init(completion: @escaping (Result<[String: Any], Error>) -> Void) {
    self.completion = completion
    super.init()
  }

  func photoOutput(
    _ output: AVCapturePhotoOutput,
    didFinishProcessingPhoto photo: AVCapturePhoto,
    error: Error?
  ) {
    if let error = error {
      completion(.failure(error))
      return
    }
    guard let data = photo.fileDataRepresentation(),
          let rawImage = UIImage(data: data) else {
      completion(.failure(ScanSenseVisionError.failedToLoadImage))
      return
    }

    // Bake upright orientation into pixel buffer so React Native / Core Image coordinates align
    let uprightImage: UIImage
    if rawImage.imageOrientation == .up {
      uprightImage = rawImage
    } else {
      let renderer = UIGraphicsImageRenderer(size: rawImage.size)
      uprightImage = renderer.image { _ in
        rawImage.draw(in: CGRect(origin: .zero, size: rawImage.size))
      }
    }

    guard let jpegData = uprightImage.jpegData(compressionQuality: 0.92) else {
      completion(.failure(ScanSenseVisionError.failedToEncodeJpeg))
      return
    }

    let filename = "scansense_cap_\(UUID().uuidString).jpg"
    let outputURL = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
    do {
      try jpegData.write(to: outputURL, options: .atomic)
      completion(.success([
        "uri": outputURL.absoluteString,
        "width": Int(uprightImage.size.width),
        "height": Int(uprightImage.size.height)
      ]))
    } catch {
      completion(.failure(error))
    }
  }
}

public final class ScanSenseLiveCameraView: ExpoView, AVCaptureVideoDataOutputSampleBufferDelegate, EXAppLifecycleListener {
  let onCameraReady = EventDispatcher()
  let onMountError = EventDispatcher()
  let onDocumentDetected = EventDispatcher()

  private let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "com.scansense.camera.session")
  private let visionQueue = DispatchQueue(label: "com.scansense.camera.vision")
  private let photoOutput = AVCapturePhotoOutput()
  private let videoDataOutput = AVCaptureVideoDataOutput()

  private var currentInput: AVCaptureDeviceInput?
  private var currentDevice: AVCaptureDevice?
  private var lifecycleManager: EXAppLifecycleService?
  private var activeCaptureDelegate: PhotoCaptureDelegateProxy?

  private var isConfigured = false
  private var isProcessingFrame = false
  private var lastAnalysisTimestamp: TimeInterval = 0
  private let analysisInterval: TimeInterval = 0.12

  var facing: AVCaptureDevice.Position = .back {
    didSet {
      if oldValue != facing {
        sessionQueue.async { [weak self] in
          self?.reconfigureInput()
        }
      }
    }
  }

  var enableTorch: Bool = false {
    didSet {
      sessionQueue.async { [weak self] in
        self?.applyTorch()
      }
    }
  }

  var isActive: Bool = true {
    didSet {
      sessionQueue.async { [weak self] in
        self?.syncSessionRunningState()
      }
    }
  }

  var detectDocuments: Bool = true

  public override class var layerClass: AnyClass {
    AVCaptureVideoPreviewLayer.self
  }

  private var previewLayer: AVCaptureVideoPreviewLayer {
    // swiftlint:disable:next force_cast
    layer as! AVCaptureVideoPreviewLayer
  }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = .black
    previewLayer.session = session
    previewLayer.videoGravity = .resizeAspectFill
    previewLayer.needsDisplayOnBoundsChange = true

    lifecycleManager = appContext?.legacyModule(implementing: EXAppLifecycleService.self)
    lifecycleManager?.register(self)

    sessionQueue.async { [weak self] in
      self?.configureSession()
    }
  }

  deinit {
    lifecycleManager?.unregister(self)
    sessionQueue.async { [session] in
      if session.isRunning {
        session.stopRunning()
      }
    }
  }

  public func onAppForegrounded() {
    sessionQueue.async { [weak self] in
      self?.syncSessionRunningState()
    }
  }

  public func onAppBackgrounded() {
    sessionQueue.async { [weak self] in
      guard let self else { return }
      if self.session.isRunning {
        self.session.stopRunning()
      }
    }
  }

  private func configureSession() {
    #if targetEnvironment(simulator)
    if AVCaptureDevice.default(for: .video) == nil {
      DispatchQueue.main.async {
        self.onMountError([
          "message": "Camera hardware is unavailable on iOS Simulator. Use Gallery Import or test on a physical iOS device."
        ])
      }
      return
    }
    #endif

    let status = AVCaptureDevice.authorizationStatus(for: .video)
    guard status == .authorized else {
      DispatchQueue.main.async {
        self.onMountError([
          "message": "Camera permission has not been granted."
        ])
      }
      return
    }

    session.beginConfiguration()
    session.sessionPreset = .photo

    guard let device = findCamera(for: facing) else {
      session.commitConfiguration()
      DispatchQueue.main.async {
        self.onMountError([
          "message": "No compatible camera device found."
        ])
      }
      return
    }

    do {
      let input = try AVCaptureDeviceInput(device: device)
      if session.canAddInput(input) {
        session.addInput(input)
        currentInput = input
        currentDevice = device
      }
    } catch {
      session.commitConfiguration()
      DispatchQueue.main.async {
        self.onMountError([
          "message": "Failed to initialize camera input: \(error.localizedDescription)"
        ])
      }
      return
    }

    if session.canAddOutput(photoOutput) {
      session.addOutput(photoOutput)
      if #available(iOS 16.0, *) {
        photoOutput.maxPhotoDimensions = photoOutput.maxPhotoDimensions
      }
    }

    videoDataOutput.alwaysDiscardsLateVideoFrames = true
    videoDataOutput.videoSettings = [
      kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32BGRA)
    ]
    videoDataOutput.setSampleBufferDelegate(self, queue: visionQueue)
    if session.canAddOutput(videoDataOutput) {
      session.addOutput(videoDataOutput)
    }

    applyPortraitOrientation(to: videoDataOutput.connection(with: .video))
    applyPortraitOrientation(to: photoOutput.connection(with: .video))

    session.commitConfiguration()
    isConfigured = true
    syncSessionRunningState()

    DispatchQueue.main.async {
      self.onCameraReady()
    }
  }

  private func reconfigureInput() {
    guard isConfigured else { return }
    guard let newDevice = findCamera(for: facing) else { return }

    session.beginConfiguration()
    if let existing = currentInput {
      session.removeInput(existing)
    }
    do {
      let newInput = try AVCaptureDeviceInput(device: newDevice)
      if session.canAddInput(newInput) {
        session.addInput(newInput)
        currentInput = newInput
        currentDevice = newDevice
      }
    } catch {
      if let existing = currentInput, session.canAddInput(existing) {
        session.addInput(existing)
      }
    }
    applyPortraitOrientation(to: videoDataOutput.connection(with: .video))
    applyPortraitOrientation(to: photoOutput.connection(with: .video))
    session.commitConfiguration()
    applyTorch()
  }

  private func findCamera(for position: AVCaptureDevice.Position) -> AVCaptureDevice? {
    let discovery = AVCaptureDevice.DiscoverySession(
      deviceTypes: [.builtInWideAngleCamera, .builtInDualCamera, .builtInTripleCamera],
      mediaType: .video,
      position: position
    )
    return discovery.devices.first ?? AVCaptureDevice.default(for: .video)
  }

  private func applyPortraitOrientation(to connection: AVCaptureConnection?) {
    guard let connection else { return }
    if #available(iOS 17.0, *) {
      if connection.isVideoRotationAngleSupported(90) {
        connection.videoRotationAngle = 90
      }
    } else {
      if connection.isVideoOrientationSupported {
        connection.videoOrientation = .portrait
      }
    }
    if connection.isVideoMirroringSupported {
      connection.isVideoMirrored = (facing == .front)
    }
  }

  private func applyTorch() {
    guard let device = currentDevice, device.hasTorch else { return }
    do {
      try device.lockForConfiguration()
      if enableTorch && isActive && facing == .back {
        try device.setTorchModeOn(level: AVCaptureDevice.maxAvailableTorchLevel)
      } else {
        device.torchMode = .off
      }
      device.unlockForConfiguration()
    } catch {
      // Ignore transient torch lock errors
    }
  }

  private func syncSessionRunningState() {
    guard isConfigured else { return }
    if isActive {
      if !session.isRunning {
        session.startRunning()
      }
      applyTorch()
    } else {
      if session.isRunning {
        session.stopRunning()
      }
    }
  }

  func capturePhoto(promise: Promise) {
    sessionQueue.async { [weak self] in
      guard let self else {
        promise.reject(ScanSenseVisionError.failedToLoadImage)
        return
      }
      guard self.isConfigured, self.session.isRunning else {
        promise.reject(ScanSenseVisionError.failedToLoadImage)
        return
      }

      self.applyPortraitOrientation(to: self.photoOutput.connection(with: .video))
      let settings = AVCapturePhotoSettings()
      if self.photoOutput.supportedFlashModes.contains(.off) {
        settings.flashMode = .off
      }

      let proxy = PhotoCaptureDelegateProxy { [weak self] result in
        self?.activeCaptureDelegate = nil
        switch result {
        case .success(let payload):
          promise.resolve(payload)
        case .failure(let error):
          promise.reject(error)
        }
      }
      self.activeCaptureDelegate = proxy
      self.photoOutput.capturePhoto(with: settings, delegate: proxy)
    }
  }

  // MARK: - AVCaptureVideoDataOutputSampleBufferDelegate

  public func captureOutput(
    _ output: AVCaptureOutput,
    didOutput sampleBuffer: CMSampleBuffer,
    from connection: AVCaptureConnection
  ) {
    guard detectDocuments, !isProcessingFrame else { return }
    let now = CACurrentMediaTime()
    guard now - lastAnalysisTimestamp >= analysisInterval else { return }
    guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }

    lastAnalysisTimestamp = now
    isProcessingFrame = true

    let bufferWidth = CGFloat(CVPixelBufferGetWidth(pixelBuffer))
    let bufferHeight = CGFloat(CVPixelBufferGetHeight(pixelBuffer))
    let ciImage = CIImage(cvPixelBuffer: pixelBuffer)
    let sharpness = ScanSenseImageProcessor.computeSharpnessScore(ciImage: ciImage)

    let request = VNDetectRectanglesRequest()
    request.maximumObservations = 1
    request.minimumAspectRatio = 0.25
    request.maximumAspectRatio = 1.0
    request.minimumSize = 0.18
    request.quadratureTolerance = 30.0
    request.minimumConfidence = 0.55

    let handler = VNImageRequestHandler(cvPixelBuffer: pixelBuffer, orientation: .up, options: [:])
    do {
      try handler.perform([request])
    } catch {
      isProcessingFrame = false
      return
    }

    let observation = request.results?.first as? VNRectangleObservation
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      defer { self.isProcessingFrame = false }

      guard let obs = observation else {
        self.onDocumentDetected([
          "detected": false,
          "confidence": 0.0,
          "areaRatio": 0.0,
          "isPartiallyOutOfFrame": false,
          "sharpnessScore": sharpness
        ])
        return
      }

      let viewSize = self.bounds.size
      let mapPoint = { (visionPt: CGPoint) -> CGPoint in
        // Vision bottom-left -> upright top-left
        let nx = visionPt.x
        let ny = 1.0 - visionPt.y
        guard viewSize.width > 0, viewSize.height > 0, bufferWidth > 0, bufferHeight > 0 else {
          return CGPoint(x: nx, y: ny)
        }
        // Match AVCaptureVideoPreviewLayer .resizeAspectFill projection
        let scale = max(viewSize.width / bufferWidth, viewSize.height / bufferHeight)
        let scaledW = bufferWidth * scale
        let scaledH = bufferHeight * scale
        let offsetX = (viewSize.width - scaledW) / 2.0
        let offsetY = (viewSize.height - scaledH) / 2.0
        let vx = (nx * scaledW + offsetX) / viewSize.width
        let vy = (ny * scaledH + offsetY) / viewSize.height
        return CGPoint(x: vx, y: vy)
      }

      let tl = mapPoint(obs.topLeft)
      let tr = mapPoint(obs.topRight)
      let br = mapPoint(obs.bottomRight)
      let bl = mapPoint(obs.bottomLeft)
      let pts = [tl, tr, br, bl]

      let areaRatio = ScanSenseImageProcessor.polygonArea(pts)
      let margin: CGFloat = 0.02
      let outOfFrame = pts.contains {
        $0.x < margin || $0.x > (1.0 - margin) || $0.y < margin || $0.y > (1.0 - margin)
      }

      self.onDocumentDetected([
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
        "sharpnessScore": sharpness
      ])
    }
  }
}
