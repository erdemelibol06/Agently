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
  /// Sahne geçişi: "fade" (yumuşak), "slide" (kaydırma), "zoom" (yakınlaşma), "none".
  @Field var transition: String = "fade"
  /// Marka rengi (#RRGGBB): yazının üstündeki vurgu çizgisi ve ilerleme çubuğu.
  @Field var accent: String = ""
  /// Logo dosyası (file://); sağ üst köşeye küçük çizilir.
  @Field var logo: String = ""
  /// Üstte sahne ilerleme çubuğu (Reels/hikâye gibi).
  @Field var progress: Bool = false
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
  static let maxZoom: CGFloat = 1.12

  struct LayerState {
    var zoom: CGFloat
    var pan: CGFloat
    var textAlpha: CGFloat
  }

  /// Sahnenin belirli bir karedeki hâli: yavaş yakınlaşma/uzaklaşma, kayma ve yazının belirmesi.
  static func state(index: Int, frame: Int, frameCount: Int, fps: Int32) -> LayerState {
    let progress = CGFloat(frame) / CGFloat(max(frameCount - 1, 1))
    let zoomIn = index % 2 == 0
    let zoom = zoomIn ? 1.0 + (maxZoom - 1.0) * progress : maxZoom - (maxZoom - 1.0) * progress
    let seconds = Double(frame) / Double(fps)
    let textAlpha = CGFloat(min(1.0, max(0.0, (seconds - 0.2) / 0.5)))
    return LayerState(zoom: zoom, pan: zoomIn ? progress : 1 - progress, textAlpha: textAlpha)
  }

  static func render(slides: [VideoSlide], options: SlideshowOptions) throws -> URL {
    if slides.isEmpty {
      throw AgentlyVideoException("Videoda sahne yok.")
    }
    let width = max(options.width, 16)
    let height = max(options.height, 16)
    let fps = Int32(max(options.fps, 1))
    let outURL = agentlyFileURL(options.output)
    try? FileManager.default.removeItem(at: outURL)

    let canvas = CGSize(width: CGFloat(width), height: CGFloat(height))
    // Görseller bir kez hazırlanır (aynı görsel birden çok sahnede kullanılabilir).
    var cache: [String: UIImage] = [:]
    var prepared: [UIImage] = []
    for slide in slides {
      if let hit = cache[slide.uri] {
        prepared.append(hit)
        continue
      }
      guard let source = UIImage(contentsOfFile: agentlyFileURL(slide.uri).path) else {
        throw AgentlyVideoException("Sahne görseli açılamadı.")
      }
      let image = prepareImage(source, canvas: canvas, zoom: maxZoom)
      cache[slide.uri] = image
      prepared.append(image)
    }
    let accent = agentlyColor(options.accent)
    let logo: UIImage? = options.logo.isEmpty ? nil : UIImage(contentsOfFile: agentlyFileURL(options.logo).path)
    let transition = options.transition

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

    var frameIndex: Int64 = 0
    let count = slides.count

    for (index, slide) in slides.enumerated() {
      let frameCount = max(Int(slide.duration * Double(fps)), 1)
      // Sonraki sahneye geçiş bu sahnenin son ~0,5 saniyesinde yapılır (toplam süre değişmez).
      let transitionFrames = (index < count - 1 && transition != "none") ? min(Int(0.5 * Double(fps)), frameCount / 3) : 0

      for frame in 0..<frameCount {
        let current = state(index: index, frame: frame, frameCount: frameCount, fps: fps)
        var t: CGFloat = 0
        if transitionFrames > 0 && frame >= frameCount - transitionFrames {
          let raw = CGFloat(frame - (frameCount - transitionFrames) + 1) / CGFloat(transitionFrames + 1)
          t = raw * raw * (3 - 2 * raw)
        }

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
          UIColor.black.setFill()
          UIRectFill(CGRect(origin: .zero, size: canvas))

          let drawCurrent = { (alpha: CGFloat, offsetX: CGFloat, scale: CGFloat) in
            SlideshowRenderer.drawLayer(context: context, canvas: canvas, image: prepared[index], state: current, text: slide.text, subtext: slide.subtext, accent: accent, alpha: alpha, offsetX: offsetX, scale: scale)
          }
          if t > 0 {
            let next = slides[index + 1]
            let nextFrames = max(Int(next.duration * Double(fps)), 1)
            let nextState = state(index: index + 1, frame: 0, frameCount: nextFrames, fps: fps)
            let drawNext = { (alpha: CGFloat, offsetX: CGFloat) in
              SlideshowRenderer.drawLayer(context: context, canvas: canvas, image: prepared[index + 1], state: nextState, text: next.text, subtext: next.subtext, accent: accent, alpha: alpha, offsetX: offsetX, scale: 1)
            }
            switch transition {
            case "slide":
              drawCurrent(1, -t * canvas.width, 1)
              drawNext(1, (1 - t) * canvas.width)
            case "zoom":
              drawCurrent(1 - t, 0, 1 + 0.25 * t)
              drawNext(t, 0)
            default:
              drawCurrent(1, 0, 1)
              drawNext(t, 0)
            }
          } else {
            drawCurrent(1, 0, 1)
          }

          if options.progress {
            let slideProgress = CGFloat(frame) / CGFloat(max(frameCount - 1, 1))
            drawProgress(canvas: canvas, count: count, index: index, progress: slideProgress, color: accent ?? UIColor.white)
          }
          if let logo = logo {
            drawLogo(logo, canvas: canvas, top: options.progress)
          }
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

  /// Bir sahne katmanı: görsel (yakınlaşma ve kayma), alttan karartma, aşağıdan yükselerek beliren yazı.
  static func drawLayer(
    context: CGContext,
    canvas: CGSize,
    image: UIImage,
    state: LayerState,
    text: String,
    subtext: String,
    accent: UIColor?,
    alpha: CGFloat,
    offsetX: CGFloat,
    scale: CGFloat
  ) {
    if alpha <= 0 {
      return
    }
    context.saveGState()
    context.setAlpha(alpha)
    if scale != 1 {
      context.translateBy(x: canvas.width / 2, y: canvas.height / 2)
      context.scaleBy(x: scale, y: scale)
      context.translateBy(x: -canvas.width / 2, y: -canvas.height / 2)
    }
    if offsetX != 0 {
      context.translateBy(x: offsetX, y: 0)
    }

    let drawWidth = canvas.width * state.zoom
    let drawHeight = canvas.height * state.zoom
    let extraX = drawWidth - canvas.width
    let x = -extraX * (0.35 + 0.3 * state.pan)
    let y = -(drawHeight - canvas.height) / 2
    image.draw(in: CGRect(x: x, y: y, width: drawWidth, height: drawHeight))

    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    let trimmedSub = subtext.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed.isEmpty && trimmedSub.isEmpty {
      context.restoreGState()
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

    let textAlpha = state.textAlpha
    // Aşağıdan yükselerek belirme (yumuşak yavaşlama).
    let eased = 1 - (1 - textAlpha) * (1 - textAlpha)
    let rise = (1 - eased) * canvas.height * 0.03

    let margin = canvas.width * 0.08
    let textWidth = canvas.width - margin * 2
    let paragraph = NSMutableParagraphStyle()
    paragraph.alignment = .center
    paragraph.lineBreakMode = .byWordWrapping
    let shadow = NSShadow()
    shadow.shadowColor = UIColor.black.withAlphaComponent(0.6)
    shadow.shadowBlurRadius = 12
    shadow.shadowOffset = CGSize(width: 0, height: 3)

    var bottom = canvas.height * 0.86 + rise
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
      if let accent = accent {
        // Marka rengiyle kısa vurgu çizgisi; soldan sağa uzayarak belirir.
        let fullWidth = canvas.width * 0.14
        let barWidth = fullWidth * eased
        let barHeight = canvas.width * 0.012
        let bar = CGRect(x: (canvas.width - barWidth) / 2, y: rect.minY - canvas.height * 0.018 - barHeight, width: barWidth, height: barHeight)
        accent.withAlphaComponent(textAlpha).setFill()
        UIBezierPath(roundedRect: bar, cornerRadius: barHeight / 2).fill()
      }
    }
    context.restoreGState()
  }

  /// Üstte sahne sayısı kadar parça: geçmiş sahneler dolu, mevcut sahne ilerledikçe dolar.
  static func drawProgress(canvas: CGSize, count: Int, index: Int, progress: CGFloat, color: UIColor) {
    let margin = canvas.width * 0.04
    let gap = canvas.width * 0.012
    let height = canvas.width * 0.006
    let top = canvas.height * 0.035
    let segment = (canvas.width - margin * 2 - gap * CGFloat(max(count - 1, 0))) / CGFloat(max(count, 1))
    for i in 0..<count {
      let rect = CGRect(x: margin + CGFloat(i) * (segment + gap), y: top, width: segment, height: height)
      UIColor.white.withAlphaComponent(0.35).setFill()
      UIBezierPath(roundedRect: rect, cornerRadius: height / 2).fill()
      let fill: CGFloat = i < index ? 1 : (i == index ? progress : 0)
      if fill > 0 {
        color.setFill()
        UIBezierPath(roundedRect: CGRect(x: rect.minX, y: rect.minY, width: rect.width * fill, height: height), cornerRadius: height / 2).fill()
      }
    }
  }

  /// Logo sağ üst köşede, oranı korunarak (en fazla tuval genişliğinin %18'i).
  static func drawLogo(_ logo: UIImage, canvas: CGSize, top: Bool) {
    let size = logo.size
    if size.width <= 0 || size.height <= 0 {
      return
    }
    let maxWidth = canvas.width * 0.18
    let maxHeight = canvas.width * 0.09
    let scale = min(maxWidth / size.width, maxHeight / size.height)
    let w = size.width * scale
    let h = size.height * scale
    let margin = canvas.width * 0.05
    let y = top ? canvas.height * 0.055 : margin
    logo.draw(in: CGRect(x: canvas.width - margin - w, y: y, width: w, height: h), blendMode: .normal, alpha: 0.92)
  }
}

/// "#2B59C3" → UIColor; geçersizse nil.
func agentlyColor(_ hex: String) -> UIColor? {
  var s = hex.trimmingCharacters(in: .whitespacesAndNewlines)
  if s.hasPrefix("#") {
    s.removeFirst()
  }
  guard s.count == 6, let v = UInt32(s, radix: 16) else {
    return nil
  }
  return UIColor(
    red: CGFloat((v >> 16) & 0xFF) / 255,
    green: CGFloat((v >> 8) & 0xFF) / 255,
    blue: CGFloat(v & 0xFF) / 255,
    alpha: 1
  )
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
