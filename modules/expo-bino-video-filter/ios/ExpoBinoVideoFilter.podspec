Pod::Spec.new do |s|
  s.name           = 'ExpoBinoVideoFilter'
  s.version        = '1.0.0'
  s.summary        = 'Native video grading via AVFoundation + Core Image.'
  s.description    = 'Bakes BinoCamera film preset adjustments into recorded video using AVAssetReader/Writer + CIFilter.'
  s.author         = ''
  s.homepage       = 'https://example.com'
  s.license        = { :type => 'MIT' }
  s.platform       = :ios, '15.1'
  s.swift_version  = '5.4'
  s.source         = { :git => '' }
  s.source_files   = '**/*.{swift,h,m}'
  s.dependency 'ExpoModulesCore'
end
