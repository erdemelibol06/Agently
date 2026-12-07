import ExpoModulesCore
import AVFoundation
import UIKit

// Agently: sahne görsellerinden dikey (9:16) video üretir ve video parçalarını tek videoda birleştirir.
// Yalnızca AVFoundation/UIKit kullanır; ağ erişimi ve kişisel veri yoktur.

struct VideoSlide: Record {
  @Field var uri: String = ""
  @Field var duration: Double = 3
  @Field var text: String = ""
  @Field var subtext: String = ""
}

struct SlideshowOptions: Record {
  @Field var output: String = ""
  @Field var width: Int = 1080
  @Field var height: Int = 1920
  @Field var fps: Int = 30
}

final class AgentlyVideoException: GenericException<String> {
  override var reason: String {
    param
  }
}

public class AgentlyVideoModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AgentlyVideo")

    AsyncFunction("renderSlideshow") { (slides: [VideoSlide], options: SlideshowOptions) throws -> String in
      let url = try SlideshowRenderer.render(slides: slides, options: options)
      return url.absoluteString
    }

    AsyncFunction("concatVideos") { (uris: [String], output: String) throws -> String in
      let url = try VideoConcatenator.concat(uris: uris, output: output)
      return url.absoluteString
    }
  }
}

func agentlyFileURL(_ value: String) -> URL {
  if let url = URL(string: value), url.isFileURL {
    return url
  }
  return URL(fileURLWithPath: value)
}

enum SlideshowRenderer {
  static func render(slides: [VideoSlide], options: SlideshowOptions) throws -> URL {
    if slides.isEmpty {
      throw AgentlyVideoException("Videoda sahne yok.")
    }
    let width = max(options.width, 16)
    let height = max(options.height, 16)
    let fps = Int32(max(options.fps, 1))
    let outURL = agentlyFileURL(options.output)
    try? FileManager.default.removeItem(at: outURL)

    let writer = try AVAssetWriter(outputURL: outURL, fileType: .mp4)
    let compression: [String: Any] = [AVVideoAverageBitRateKey: 6_000_000]
    let settings: [String: Any] = [
      AVVideoCodecKey: AVVideoCodecType.h264,
      AVVideoWidthKey: width,
      AVVideoHeightKey: height,
      AVVideoCompressionPropertiesKey: compression,
    ]
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
    input.expectsMediaDataInRealTime = false
    let attributes: [String: Any] = [
      kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_32ARGB),
      kCVPixelBufferWidthKey as String: width,
      kCVPixelBufferHeightKey as String: height,
      kCVPixelBufferCGImageCompatibilityKey as String: true,
      kCVPixelBufferCGBitmapContextCompatibilityKey as String: true,
    ]
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: attributes)
    if !writer.canAdd(input) {
      throw AgentlyVideoException("Video yazıcı hazırlanamadı.")
    }
    writer.add(input)
    if !writer.startWriting() {
      throw AgentlyVideoException(writer.error?.localizedDescription ?? "Video yazılamadı.")
    }
    writer.startSession(atSourceTime: CMTime.zero)

    let canvas = CGSize(width: CGFloat(width), height: CGFloat(height))
    var frameIndex: Int64 = 0

    for (index, slide) in slides.enumerated() {
      guard let source = UIImage(contentsOfFile: agentlyFileURL(slide.uri).path) else {
        writer.cancelWriting()
        throw AgentlyVideoException("Sahne görseli açılamadı.")
      }
      let maxZoom: CGFloat = 1.12
      let prepared = prepareImage(source, canvas: canvas, zoom: maxZoom)
      let frameCount = max(Int(slide.duration * Double(fps)), 1)
      let zoomIn = index % 2 == 0

      for frame in 0..<frameCount {
        let progress = CGFloat(frame) / CGFloat(max(frameCount - 1, 1))
        let zoom = zoomIn ? 1.0 + (maxZoom - 1.0) * progress : maxZoom - (maxZoom - 1.0) * progress
        let seconds = Double(frame) / Double(fps)
        let textAlpha = CGFloat(min(1.0, max(0.0, (seconds - 0.2) / 0.5)))

        var waited = 0
        while !input.isReadyForMoreMediaData {
          Thread.sleep(forTimeInterval: 0.005)
          waited += 1
          if waited > 4000 {
            writer.cancelWriting()
            throw AgentlyVideoException("Video yazımı zaman aşımına uğradı.")
          }
        }
        guard let pool = adaptor.pixelBufferPool else {
          writer.cancelWriting()
          throw AgentlyVideoException("Video belleği ayrılamadı.")
        }
        var bufferOut: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(nil, pool, &bufferOut)
        guard let buffer = bufferOut else {
          writer.cancelWriting()
          throw AgentlyVideoException("Video karesi oluşturulamadı.")
        }

        CVPixelBufferLockBaseAddress(buffer, [])
        if let context = CGContext(
          data: CVPixelBufferGetBaseAddress(buffer),
          width: width,
          height: height,
          bitsPerComponent: 8,
          bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
          space: CGColorSpaceCreateDeviceRGB(),
          bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue
        ) {
          // UIKit koordinatları (sol üst köşe başlangıç).
          context.translateBy(x: 0, y: CGFloat(height))
          context.scaleBy(x: 1, y: -1)
          UIGraphicsPushContext(context)
          drawFrame(
            context: context,
            canvas: canvas,
            image: prepared,
            zoom: zoom,
            maxZoom: maxZoom,
            pan: zoomIn ? progress : 1 - progress,
            text: slide.text,
            subtext: slide.subtext,
            textAlpha: textAlpha
          )
          UIGraphicsPopContext()
        }
        CVPixelBufferUnlockBaseAddress(buffer, [])

        if !adaptor.append(buffer, withPresentationTime: CMTime(value: frameIndex, timescale: fps)) {
          let message = writer.error?.localizedDescription ?? "Video karesi yazılamadı."
          writer.cancelWriting()
          throw AgentlyVideoException(message)
        }
        frameIndex += 1
      }
    }

    input.markAsFinished()
    let semaphore = DispatchSemaphore(value: 0)
    writer.finishWriting {
      semaphore.signal()
    }
    semaphore.wait()
    if writer.status != .completed {
      throw AgentlyVideoException(writer.error?.localizedDescription ?? "Video tamamlanamadı.")
    }
    return outURL
  }

  /// Görseli tuvali en büyük yakınlaştırmada da dolduracak boyutta bir kez çizer (her karede yeniden çözülmesin).
  static func prepareImage(_ image: UIImage, canvas: CGSize, zoom: CGFloat) -> UIImage {
    let target = CGSize(width: canvas.width * zoom, height: canvas.height * zoom)
    let size = image.size
    let scale = max(target.width / max(size.width, 1), target.height / max(size.height, 1))
    let drawSize = CGSize(width: size.width * scale, height: size.height * scale)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    let renderer = UIGraphicsImageRenderer(size: target, format: format)
    return renderer.image { _ in
      UIColor.black.setFill()
      UIRectFill(CGRect(origin: .zero, size: target))
      image.draw(in: CGRect(
        x: (target.width - drawSize.width) / 2,
        y: (target.height - drawSize.height) / 2,
        width: drawSize.width,
        height: drawSize.height
      ))
    }
  }

  static func drawFrame(
    context: CGContext,
    canvas: CGSize,
    image: UIImage,
    zoom: CGFloat,
    maxZoom: CGFloat,
    pan: CGFloat,
    text: String,
    subtext: String,
    textAlpha: CGFloat
  ) {
    UIColor.black.setFill()
    UIRectFill(CGRect(origin: .zero, size: canvas))

    // Yavaş yakınlaşma/uzaklaşma ve hafif yatay kayma.
    let drawWidth = canvas.width * zoom
    let drawHeight = canvas.height * zoom
    let extraX = drawWidth - canvas.width
    let x = -extraX * (0.35 + 0.3 * pan)
    let y = -(drawHeight - canvas.height) / 2
    image.draw(in: CGRect(x: x, y: y, width: drawWidth, height: drawHeight))

    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    let trimmedSub = subtext.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty && trimmedSub.isEmpty {
      return
    }

    // Yazının okunması için alttan karartma.
    let colors = [UIColor.black.withAlphaComponent(0).cgColor, UIColor.black.withAlphaComponent(0.72).cgColor] as CFArray
    if let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 1]) {
      context.drawLinearGradient(
        gradient,
        start: CGPoint(x: 0, y: canvas.height * 0.45),
        end: CGPoint(x: 0, y: canvas.height),
        options: []
      )
    }

    let margin = canvas.width * 0.08
    let textWidth = canvas.width - margin * 2
    let paragraph = NSMutableParagraphStyle()
    paragraph.alignment = .center
    paragraph.lineBreakMode = .byWordWrapping
    let shadow = NSShadow()
    shadow.shadowColor = UIColor.black.withAlphaComponent(0.6)
    shadow.shadowBlurRadius = 12
    shadow.shadowOffset = CGSize(width: 0, height: 3)

    var bottom = canvas.height * 0.86
    if !trimmedSub.isEmpty {
      let subAttributes: [NSAttributedString.Key: Any] = [
        .font: UIFont.systemFont(ofSize: canvas.width * 0.036, weight: .semibold),
        .foregroundColor: UIColor.white.withAlphaComponent(0.9 * textAlpha),
        .paragraphStyle: paragraph,
        .shadow: shadow,
      ]
      let sub = NSAttributedString(string: trimmedSub, attributes: subAttributes)
      let subBox = sub.boundingRect(with: CGSize(width: textWidth, height: canvas.height), options: [.usesLineFragmentOrigin, .usesFontLeading], context: nil)
      let subRect = CGRect(x: margin, y: bottom - ceil(subBox.height), width: textWidth, height: ceil(subBox.height))
      sub.draw(with: subRect, options: [.usesLineFragmentOrigin, .usesFontLeading], context: nil)
      bottom = subRect.minY - canvas.height * 0.02
    }

    if !trimmed.isEmpty {
      let attributes: [NSAttributedString.Key: Any] = [
        .font: UIFont.systemFont(ofSize: canvas.width * 0.068, weight: .bold),
        .foregroundColor: UIColor.white.withAlphaComponent(textAlpha),
        .paragraphStyle: paragraph,
        .shadow: shadow,
      ]
      let main = NSAttributedString(string: trimmed, attributes: attributes)
      let box = main.boundingRect(with: CGSize(width: textWidth, height: canvas.height), options: [.usesLineFragmentOrigin, .usesFontLeading], context: nil)
      let rect = CGRect(x: margin, y: bottom - ceil(box.height), width: textWidth, height: ceil(box.height))
      main.draw(with: rect, options: [.usesLineFragmentOrigin, .usesFontLeading], context: nil)
    }
  }
}

enum VideoConcatenator {
  static func concat(uris: [String], output: String) throws -> URL {
    if uris.isEmpty {
      throw AgentlyVideoException("Birleştirilecek video yok.")
    }
    let composition = AVMutableComposition()
    guard let videoTrack = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else {
      throw AgentlyVideoException("Video izi oluşturulamadı.")
    }
    let audioTrack = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid)
    var cursor = CMTime.zero
    var transform: CGAffineTransform?

    for value in uris {
      let asset = AVURLAsset(url: agentlyFileURL(value))
      guard let source = asset.tracks(withMediaType: .video).first else {
        continue
      }
      let range = CMTimeRange(start: CMTime.zero, duration: asset.duration)
      try videoTrack.insertTimeRange(range, of: source, at: cursor)
      if transform == nil {
        transform = source.preferredTransform
      }
      if let audio = asset.tracks(withMediaType: .audio).first, let target = audioTrack {
        try? target.insertTimeRange(range, of: audio, at: cursor)
      }
      cursor = CMTimeAdd(cursor, asset.duration)
    }
    if cursor == CMTime.zero {
      throw AgentlyVideoException("Video parçaları okunamadı.")
    }
    if let transform = transform {
      videoTrack.preferredTransform = transform
    }

    let outURL = agentlyFileURL(output)
    try? FileManager.default.removeItem(at: outURL)
    guard let session = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality) else {
      throw AgentlyVideoException("Video dışa aktarılamadı.")
    }
    session.outputURL = outURL
    session.outputFileType = .mp4
    session.shouldOptimizeForNetworkUse = true
    let semaphore = DispatchSemaphore(value: 0)
    session.exportAsynchronously {
      semaphore.signal()
    }
    semaphore.wait()
    if session.status != .completed {
      throw AgentlyVideoException(session.error?.localizedDescription ?? "Video birleştirilemedi.")
    }
    return outURL
  }
}
