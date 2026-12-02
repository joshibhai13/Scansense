Pod::Spec.new do |s|
  s.name           = 'ScanSenseVision'
  s.version        = '1.0.0'
  s.summary        = 'Native iOS Vision & CoreImage document detection and perspective processing for ScanSense'
  s.description    = 'Provides live AVFoundation + VNDetectRectanglesRequest document boundary detection and CIPerspectiveCorrection image enhancement.'
  s.license        = 'MIT'
  s.author         = 'ScanSense'
  s.homepage       = 'https://scansense.app'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { :path => '.' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'Vision', 'CoreImage', 'UIKit', 'ImageIO'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
