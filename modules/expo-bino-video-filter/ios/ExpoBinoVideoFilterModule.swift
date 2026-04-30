import ExpoModulesCore
import AVFoundation
import CoreImage
import CoreMedia
import UIKit

// ─── GradeOptions ─────────────────────────────────────────────────────────────
// JS-side payload. `matrix` is the 20-element flattened 4x5 ColorMatrix from
// buildColorMatrix() (Skia row-major: [r0..r4, g0..g4, b0..b4, a0..a4]).
// grain/vignette are 0..1; quality is 0.7..1.0.
//
// v1.3 — extended fields:
//   • toneCurveX / toneCurveY: 4 anchor points each (0..1) → mapped to a
//     5-point CIToneCurve. Identity = [(0,0),(0.33,0.33),(0.66,0.66),(1,1)].
//   • splitShadowTint    [r,g,b,a] — RGB tint + amount in alpha slot.
//   • splitHighlightTint [r,g,b,a] — same.
//
// FIDELITY VS PREVIEW (video grading):
//   ColorMatrix          → faithful (CIColorMatrix)
//   Tone Curve           → faithful (CIToneCurve, 5-pt with synthesised midpoint)
//   Split Toning         → APPROXIMATED. Two CIColorMatrix passes: one
//                          shadow-weighted (1 - luma) tint mix, one highlight-
//                          weighted (luma) tint mix; composited via
//                          CISourceOverCompositing. Visually close to preview
//                          but the smoothstep luma gate is replaced with a
//                          linear ramp.
//   HSL per-band         → SKIPPED. No built-in CI filter; would require a
//                          custom CIKernel. Deferred to v1.4. Recorded video
//                          will NOT carry HSL band tweaks; the camera live
//                          preview shows them, the saved MP4 does not.
//   Vignette / Grain     → unchanged.
struct GradeOptions: Record {
  @Field var matrix: [Double] = []
  @Field var grain: Double = 0
  @Field var vignette: Double = 0
  @Field var quality: Double = 0.85
  @Field var outputPath: String? = nil

  // v1.3 — Tone Curve. 4 anchors; identity if both arrays empty.
  @Field var toneCurveX: [Double] = []
  @Field var toneCurveY: [Double] = []

  // v1.3 — Split Toning. Tints are 4-vec [r, g, b, amount] in 0..1.
  // Empty / all-zero amount = no toning.
  @Field var splitShadowTint: [Double] = []
  @Field var splitHighlightTint: [Double] = []
}

public class ExpoBinoVideoFilterModule: Module {
  // Single CIContext re-used across frames. Default-backed (Metal under the hood
  // on supported devices). Created lazily on first grade call.
  private lazy var ciContext: CIContext = {
    return CIContext(options: [.useSoftwareRenderer: false])
  }()

  public func definition() -> ModuleDefinition {
    Name("ExpoBinoVideoFilter")
    Events("onProgress")

    AsyncFunction("gradeVideo") { (inputPath: String, options: GradeOptions, promise: Promise) in
      Task { [weak self] in
        guard let self = self else {
          promise.reject("ERR_GRADE_VIDEO", "Module deallocated")
          return
        }
        do {
          let outputUri = try await self.processVideo(inputPath: inputPath, options: options)
          promise.resolve(outputUri)
        } catch {
          promise.reject("ERR_GRADE_VIDEO", error.localizedDescription)
        }
      }
    }
  }

  // ─── Pipeline ───────────────────────────────────────────────────────────────
  // 1. Open input via AVAsset, get video + (optional) audio tracks.
  // 2. Set up AVAssetReader → BGRA pixel buffers from video; pass-through audio.
  // 3. Set up AVAssetWriter → H.264 video + audio.
  // 4. For each video frame: BGRA buffer → CIImage → CIColorMatrix → CIVignette
  //    → optional grain → render back into a pool-allocated BGRA buffer →
  //    append to writer with original presentation time.
  // 5. Audio frames pass through untouched.
  // 6. Finish writing; return file:// URI.
  //
  // The video track's preferredTransform is preserved on the writer input so
  // portrait/landscape orientation matches the source.
  private func processVideo(inputPath: String, options: GradeOptions) async throws -> String {
    let inUrl = URL(fileURLWithPath: inputPath.replacingOccurrences(of: "file://", with: ""))
    let asset = AVAsset(url: inUrl)

    // Resolve output URL.
    let outUrl: URL
    if let provided = options.outputPath, !provided.isEmpty {
      outUrl = URL(fileURLWithPath: provided.replacingOccurrences(of: "file://", with: ""))
    } else {
      let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      outUrl = caches.appendingPathComponent("binocamera_graded_\(UUID().uuidString).mp4")
    }
    try? FileManager.default.removeItem(at: outUrl)

    // Load tracks (iOS 16 async API — Expo SDK 54 is iOS 15.1+, but Swift 5.4
    // on iOS 15 should still resolve `loadTracks` fine; the API exists since 16.0
    // — fall back to the synchronous accessor on 15).
    let videoTrack: AVAssetTrack
    let audioTrack: AVAssetTrack?
    if #available(iOS 16.0, *) {
      guard let v = try await asset.loadTracks(withMediaType: .video).first else {
        throw NSError(domain: "ExpoBinoVideoFilter", code: 1,
                      userInfo: [NSLocalizedDescriptionKey: "No video track in source."])
      }
      videoTrack = v
      audioTrack = (try? await asset.loadTracks(withMediaType: .audio))?.first
    } else {
      guard let v = asset.tracks(withMediaType: .video).first else {
        throw NSError(domain: "ExpoBinoVideoFilter", code: 1,
                      userInfo: [NSLocalizedDescriptionKey: "No video track in source."])
      }
      videoTrack = v
      audioTrack = asset.tracks(withMediaType: .audio).first
    }

    // Track properties.
    let duration: Double
    let naturalSize: CGSize
    let transform: CGAffineTransform
    let frameRate: Float
    if #available(iOS 16.0, *) {
      duration = try await asset.load(.duration).seconds
      naturalSize = try await videoTrack.load(.naturalSize)
      transform = try await videoTrack.load(.preferredTransform)
      frameRate = try await videoTrack.load(.nominalFrameRate)
    } else {
      duration = asset.duration.seconds
      naturalSize = videoTrack.naturalSize
      transform = videoTrack.preferredTransform
      frameRate = videoTrack.nominalFrameRate
    }
    let safeFrameRate = frameRate > 0 ? Double(frameRate) : 30.0

    // Build CI filter chain.
    let colorMatrix = makeColorMatrixFilter(matrix: options.matrix)
    let toneCurve = makeToneCurveFilter(
      xs: options.toneCurveX, ys: options.toneCurveY
    )
    let vignetteFilter: CIFilter? = options.vignette > 0
      ? makeVignetteFilter(intensity: options.vignette)
      : nil
    let grainEnabled = options.grain > 0
    let grainBase: CIImage? = grainEnabled
      ? CIFilter(name: "CIRandomGenerator")?.outputImage
      : nil
    let shadowTint = parseTint(options.splitShadowTint)
    let highlightTint = parseTint(options.splitHighlightTint)

    // Reader.
    let reader = try AVAssetReader(asset: asset)
    let readerVideoOutput = AVAssetReaderTrackOutput(
      track: videoTrack,
      outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    )
    reader.add(readerVideoOutput)

    var readerAudioOutput: AVAssetReaderTrackOutput? = nil
    if let aTrack = audioTrack {
      let aOut = AVAssetReaderTrackOutput(track: aTrack, outputSettings: nil)
      if reader.canAdd(aOut) {
        reader.add(aOut)
        readerAudioOutput = aOut
      }
    }

    // Writer. Bitrate heuristic: width * height * fps * 0.15 bits/pixel,
    // scaled by quality 0.7..1.0. ~6Mbps for 1080p30 @ 0.85.
    let writer = try AVAssetWriter(outputURL: outUrl, fileType: .mp4)
    writer.shouldOptimizeForNetworkUse = true
    let bitrate = Int(
      Double(naturalSize.width) * Double(naturalSize.height)
      * safeFrameRate * 0.15 * options.quality
    )
    let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: naturalSize.width,
      AVVideoHeightKey: naturalSize.height,
      AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: bitrate,
      ],
    ])
    videoInput.transform = transform
    videoInput.expectsMediaDataInRealTime = false

    let pixelAdaptor = AVAssetWriterInputPixelBufferAdaptor(
      assetWriterInput: videoInput,
      sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: naturalSize.width,
        kCVPixelBufferHeightKey as String: naturalSize.height,
      ]
    )
    if writer.canAdd(videoInput) {
      writer.add(videoInput)
    } else {
      throw NSError(domain: "ExpoBinoVideoFilter", code: 2,
                    userInfo: [NSLocalizedDescriptionKey: "Cannot add video input to writer."])
    }

    var audioInput: AVAssetWriterInput? = nil
    if readerAudioOutput != nil {
      let aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: nil)
      aIn.expectsMediaDataInRealTime = false
      if writer.canAdd(aIn) {
        writer.add(aIn)
        audioInput = aIn
      }
    }

    writer.startWriting()
    writer.startSession(atSourceTime: .zero)
    reader.startReading()

    // ─── Video pass ───────────────────────────────────────────────────────────
    let videoQueue = DispatchQueue(label: "com.binocamera.videofilter.video")
    let safeDuration = duration > 0 ? duration : 1.0

    await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
      var didResume = false
      videoInput.requestMediaDataWhenReady(on: videoQueue) { [weak self] in
        guard let self = self else {
          if !didResume { didResume = true; continuation.resume() }
          return
        }
        while videoInput.isReadyForMoreMediaData {
          guard let sampleBuffer = readerVideoOutput.copyNextSampleBuffer() else {
            videoInput.markAsFinished()
            if !didResume { didResume = true; continuation.resume() }
            return
          }
          guard let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { continue }
          let pts = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)

          var ciImage = CIImage(cvPixelBuffer: pixelBuffer)
          let extent = ciImage.extent

          if let cf = colorMatrix {
            cf.setValue(ciImage, forKey: kCIInputImageKey)
            ciImage = cf.outputImage ?? ciImage
          }
          if let tc = toneCurve {
            tc.setValue(ciImage, forKey: kCIInputImageKey)
            ciImage = tc.outputImage ?? ciImage
          }
          if shadowTint != nil || highlightTint != nil {
            ciImage = self.applySplitTone(
              image: ciImage,
              shadow: shadowTint,
              highlight: highlightTint
            )
          }
          if let vf = vignetteFilter {
            vf.setValue(ciImage, forKey: kCIInputImageKey)
            ciImage = vf.outputImage ?? ciImage
          }
          if grainEnabled, let base = grainBase {
            ciImage = self.applyGrain(
              image: ciImage, base: base, extent: extent,
              intensity: options.grain, time: pts.seconds
            )
          }

          // Get destination buffer from adaptor pool. Fall back to raw create
          // if the pool isn't ready yet (rare on first frame).
          var outputBuffer: CVPixelBuffer?
          if let pool = pixelAdaptor.pixelBufferPool {
            CVPixelBufferPoolCreatePixelBuffer(nil, pool, &outputBuffer)
          }
          if outputBuffer == nil {
            CVPixelBufferCreate(
              kCFAllocatorDefault,
              Int(naturalSize.width), Int(naturalSize.height),
              kCVPixelFormatType_32BGRA,
              [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary,
              &outputBuffer
            )
          }
          guard let outBuf = outputBuffer else { continue }

          self.ciContext.render(ciImage, to: outBuf)
          pixelAdaptor.append(outBuf, withPresentationTime: pts)

          let progress = max(0.0, min(1.0, pts.seconds / safeDuration))
          self.sendEvent("onProgress", ["progress": progress])
        }
      }
    }

    // ─── Audio pass-through ───────────────────────────────────────────────────
    if let aIn = audioInput, let aOut = readerAudioOutput {
      let audioQueue = DispatchQueue(label: "com.binocamera.videofilter.audio")
      await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
        var didResume = false
        aIn.requestMediaDataWhenReady(on: audioQueue) {
          while aIn.isReadyForMoreMediaData {
            guard let buf = aOut.copyNextSampleBuffer() else {
              aIn.markAsFinished()
              if !didResume { didResume = true; continuation.resume() }
              return
            }
            aIn.append(buf)
          }
        }
      }
    }

    // Finalize.
    if reader.status == .reading {
      reader.cancelReading()
    }
    await writer.finishWriting()

    if writer.status != .completed {
      let err = writer.error?.localizedDescription ?? "Writer did not complete."
      throw NSError(domain: "ExpoBinoVideoFilter", code: 3,
                    userInfo: [NSLocalizedDescriptionKey: err])
    }

    // Return as file:// URI for JS-side consumers.
    return outUrl.absoluteString
  }

  // ─── CIFilter builders ──────────────────────────────────────────────────────
  // Skia ColorMatrix layout (row-major 4x5):
  //   [r0 r1 r2 r3 r4   g0 g1 g2 g3 g4   b0 b1 b2 b3 b4   a0 a1 a2 a3 a4]
  //
  // CIColorMatrix takes per-channel 4-vectors (RGBA in -> output channel) plus
  // a separate bias 4-vector. We map:
  //   inputRVector = (r0, r1, r2, r3),  bias.r = r4
  //   inputGVector = (g0, g1, g2, g3),  bias.g = g4
  //   inputBVector = (b0, b1, b2, b3),  bias.b = b4
  //   inputAVector = (a0, a1, a2, a3),  bias.a = a4
  private func makeColorMatrixFilter(matrix: [Double]) -> CIFilter? {
    guard matrix.count == 20 else { return nil }
    let f = CIFilter(name: "CIColorMatrix")
    f?.setValue(CIVector(x: CGFloat(matrix[0]), y: CGFloat(matrix[1]),
                         z: CGFloat(matrix[2]), w: CGFloat(matrix[3])), forKey: "inputRVector")
    f?.setValue(CIVector(x: CGFloat(matrix[5]), y: CGFloat(matrix[6]),
                         z: CGFloat(matrix[7]), w: CGFloat(matrix[8])), forKey: "inputGVector")
    f?.setValue(CIVector(x: CGFloat(matrix[10]), y: CGFloat(matrix[11]),
                         z: CGFloat(matrix[12]), w: CGFloat(matrix[13])), forKey: "inputBVector")
    f?.setValue(CIVector(x: CGFloat(matrix[15]), y: CGFloat(matrix[16]),
                         z: CGFloat(matrix[17]), w: CGFloat(matrix[18])), forKey: "inputAVector")
    f?.setValue(CIVector(x: CGFloat(matrix[4]), y: CGFloat(matrix[9]),
                         z: CGFloat(matrix[14]), w: CGFloat(matrix[19])), forKey: "inputBiasVector")
    return f
  }

  // ─── Tone Curve (v1.3) ──────────────────────────────────────────────────────
  // CIToneCurve takes 5 anchor points (inputPoint0..4). We accept 4 anchor
  // points from JS and interpolate a synthetic midpoint between #1 and #2 (the
  // most-used "shoulder" region). Identity 4-pt curve maps to identity 5-pt.
  // Returns nil for the identity curve so the chain skips it cheaply.
  private func makeToneCurveFilter(xs: [Double], ys: [Double]) -> CIFilter? {
    guard xs.count == 4, ys.count == 4 else { return nil }
    // Identity check — if very close to y=x at the four anchors, skip.
    let idx: [Double] = [0.0, 0.33, 0.66, 1.0]
    var isIdentity = true
    for i in 0..<4 {
      if abs(xs[i] - idx[i]) > 0.001 || abs(ys[i] - idx[i]) > 0.001 {
        isIdentity = false; break
      }
    }
    if isIdentity { return nil }
    // Synthesise mid anchor — linear interp between #1 and #2 in input space,
    // sample the output by linear interp at the same fraction. Cheap +
    // continuous; CIToneCurve smooths it further internally.
    let midX = (xs[1] + xs[2]) * 0.5
    let midY = (ys[1] + ys[2]) * 0.5
    let f = CIFilter(name: "CIToneCurve")
    f?.setValue(CIVector(x: CGFloat(xs[0]), y: CGFloat(ys[0])), forKey: "inputPoint0")
    f?.setValue(CIVector(x: CGFloat(xs[1]), y: CGFloat(ys[1])), forKey: "inputPoint1")
    f?.setValue(CIVector(x: CGFloat(midX), y: CGFloat(midY)), forKey: "inputPoint2")
    f?.setValue(CIVector(x: CGFloat(xs[2]), y: CGFloat(ys[2])), forKey: "inputPoint3")
    f?.setValue(CIVector(x: CGFloat(xs[3]), y: CGFloat(ys[3])), forKey: "inputPoint4")
    return f
  }

  // ─── Split Toning (v1.3) ────────────────────────────────────────────────────
  // Decode a [r,g,b,amount] vector. Returns nil if amount<=0 or vector empty.
  private func parseTint(_ v: [Double]) -> CIVector? {
    guard v.count == 4, v[3] > 0.001 else { return nil }
    return CIVector(x: CGFloat(v[0]), y: CGFloat(v[1]), z: CGFloat(v[2]), w: CGFloat(v[3]))
  }

  // Apply split toning by mixing the source with two solid colour passes
  // gated by linear luma masks. Cheap (no kernels), close to preview but the
  // smoothstep gate is a linear ramp here — caveat documented at GradeOptions.
  private func applySplitTone(
    image: CIImage,
    shadow: CIVector?,
    highlight: CIVector?
  ) -> CIImage {
    var img = image
    if let s = shadow {
      img = mixTint(image: img, tint: s, isShadow: true)
    }
    if let h = highlight {
      img = mixTint(image: img, tint: h, isShadow: false)
    }
    return img
  }

  // tint.w in [0..1] is the mix amount. ColorMatrix scales RGB toward zero
  // (preserving luma channel via grayscale weights), then bias adds the tint
  // colour weighted by amount * mask. This is a per-pixel `mix(rgb, tint, m)`
  // where m = (isShadow ? 1-luma : luma) * amount, baked into a single matrix
  // with a luma-derived bias would be exact — instead we emit two passes:
  // first a tinted variant, then composite it over the source with the
  // appropriate luma mask via CIBlendWithMask.
  private func mixTint(image: CIImage, tint: CIVector, isShadow: Bool) -> CIImage {
    // Solid tint of the source's extent.
    let amount = tint.w
    guard let solid = CIFilter(name: "CIConstantColorGenerator") else { return image }
    let color = CIColor(red: tint.x, green: tint.y, blue: tint.z)
    solid.setValue(color, forKey: kCIInputColorKey)
    guard let solidImg = solid.outputImage?.cropped(to: image.extent) else { return image }

    // Luma mask: shadows = 1-luma, highlights = luma. Use CIColorMatrix with
    // luminance weights to produce a grayscale image, then optionally invert.
    guard let lumaFilter = CIFilter(name: "CIColorMatrix") else { return image }
    lumaFilter.setValue(image, forKey: kCIInputImageKey)
    let w: CGFloat = 0.0
    lumaFilter.setValue(CIVector(x: 0.299, y: 0.587, z: 0.114, w: w), forKey: "inputRVector")
    lumaFilter.setValue(CIVector(x: 0.299, y: 0.587, z: 0.114, w: w), forKey: "inputGVector")
    lumaFilter.setValue(CIVector(x: 0.299, y: 0.587, z: 0.114, w: w), forKey: "inputBVector")
    // Alpha = mix amount × luma (or 1-luma for shadows).
    let aWeight = isShadow ? -amount : amount
    let aBias = isShadow ? amount : 0
    lumaFilter.setValue(CIVector(x: 0, y: 0, z: 0, w: 0), forKey: "inputAVector")
    lumaFilter.setValue(CIVector(x: aWeight * 0.299, y: aWeight * 0.587,
                                 z: aWeight * 0.114, w: aBias), forKey: "inputBiasVector")
    guard let mask = lumaFilter.outputImage else { return image }

    // Composite tint over source through the mask.
    guard let blend = CIFilter(name: "CIBlendWithMask") else { return image }
    blend.setValue(solidImg, forKey: kCIInputImageKey)
    blend.setValue(image, forKey: kCIInputBackgroundImageKey)
    blend.setValue(mask, forKey: "inputMaskImage")
    return blend.outputImage ?? image
  }

  private func makeVignetteFilter(intensity: Double) -> CIFilter? {
    let f = CIFilter(name: "CIVignette")
    // CIVignette intensity ~0..2 useful range; scale to taste.
    f?.setValue(intensity * 2.0, forKey: "inputIntensity")
    f?.setValue(1.5, forKey: "inputRadius")
    return f
  }

  // Procedural grain via CIRandomGenerator (infinite extent), cropped to image,
  // shifted per-frame by presentation time for temporal variation, then
  // alpha-attenuated and composited over the source.
  private func applyGrain(
    image: CIImage, base: CIImage, extent: CGRect,
    intensity: Double, time: Double
  ) -> CIImage {
    let translated = base.transformed(
      by: CGAffineTransform(translationX: time * 30, y: time * 30)
    )
    let cropped = translated.cropped(to: extent)
    guard let alphaMatrix = CIFilter(name: "CIColorMatrix") else { return image }
    alphaMatrix.setValue(cropped, forKey: kCIInputImageKey)
    alphaMatrix.setValue(
      CIVector(x: 0, y: 0, z: 0, w: CGFloat(intensity * 0.3)),
      forKey: "inputAVector"
    )
    guard let alphaNoise = alphaMatrix.outputImage,
          let blend = CIFilter(name: "CISourceOverCompositing")
    else { return image }
    blend.setValue(alphaNoise, forKey: kCIInputImageKey)
    blend.setValue(image, forKey: kCIInputBackgroundImageKey)
    return blend.outputImage ?? image
  }
}
