//
// NitroPoseExercises.swift
//
// Pose detection only (docs/adr/0003-ts-core-on-js-thread.md): Apple Vision
// runs on the camera frame and the joints are returned in MediaPipe order.
// Rep counting and form rules live in the TypeScript core (packages/core).
// Frames are processed in memory and never stored or sent anywhere.
//

import AVFoundation
import Foundation
import NitroModules
import Vision
import VisionCamera

class NitroPoseExercises: HybridNitroPoseExercisesSpec {

  private static let landmarkCount = 33

  // Apple Vision joint → MediaPipe Pose index. Must equal
  // APPLE_VISION_TO_MEDIAPIPE in packages/core/src/appleVision.ts
  // (checked by packages/core/src/__tests__/appleVisionSwift.test.ts).
  // `neck` and `root` have no MediaPipe equivalent and are not exported.
  // BEGIN APPLE_VISION_TO_MEDIAPIPE
  private static let visionToMediaPipe: [(VNHumanBodyPoseObservation.JointName, Int)] = [
    (.nose, 0),
    (.leftEye, 2),
    (.rightEye, 5),
    (.leftEar, 7),
    (.rightEar, 8),
    (.leftShoulder, 11),
    (.rightShoulder, 12),
    (.leftElbow, 13),
    (.rightElbow, 14),
    (.leftWrist, 15),
    (.rightWrist, 16),
    (.leftHip, 23),
    (.rightHip, 24),
    (.leftKnee, 25),
    (.rightKnee, 26),
    (.leftAnkle, 27),
    (.rightAnkle, 28),
  ]
  // END APPLE_VISION_TO_MEDIAPIPE

  private var ready = false
  private var currentModel: PoseModel = .fast

  var model: PoseModel { currentModel }

  func initialize(model: PoseModel) throws -> Promise<Void> {
    // Apple Vision ships with iOS and has a single body pose model, so the
    // "accurate" option only records the choice.
    return Promise.async { [weak self] in
      self?.currentModel = model
      self?.ready = true
    }
  }

  /// Apple Vision only; the model passed to initialize() is ignored (ADR-0007).
  func availableModels() throws -> [PoseModel] { [.fast] }

  func release() throws {
    ready = false
  }

  func isReady() throws -> Bool {
    return ready
  }

  func detectPoseAndroid(frame: any HybridFrameSpec) throws -> NativePose? {
    return nil
  }

  // Android camera pipeline (R10); iOS keeps its own path.
  func setCameraPipeline(worker: Bool, fakeBusyMs: Double) throws {}

  func cameraPoseTimestampNs() throws -> Double {
    return -1
  }

  // Frame source (docs/adr/0005-device-lab.md). Replay of an MP4 through the
  // same detector is Android-only for now; the contract is shared so iOS can
  // add an AVAssetReader-based source later.
  var frameSource: FrameSourceKind { .camera }

  func openReplay(path: String) throws -> Promise<ReplayInfo> {
    return Promise.rejected(withError: RuntimeError.error(withMessage: "Replay is not supported on iOS yet"))
  }

  func nextReplayFrame() throws -> Promise<ReplayFrame?> {
    return Promise.resolved(withResult: nil)
  }

  func skipReplayFrame() throws -> Promise<ReplayFrame?> {
    return Promise.resolved(withResult: nil)
  }

  func closeReplay() throws {}

  /// MediaPipe options are Android only (ADR-0006); Apple Vision ignores them.
  func setMediaPipeOptions(options: MediaPipeOptions) throws {}

  /// Step timings are measured on Android only (R08).
  func drainTimings() throws -> String { "{}" }

  private static func cgOrientation(_ orientation: CameraOrientation, mirrored: Bool) -> CGImagePropertyOrientation {
    switch orientation {
    case .up: return mirrored ? .upMirrored : .up
    case .down: return mirrored ? .downMirrored : .down
    case .left: return mirrored ? .leftMirrored : .left
    case .right: return mirrored ? .rightMirrored : .right
    @unknown default: return .up
    }
  }

  func detectPoseIOS(frame: any HybridFrameSpec) throws -> NativePose? {
    guard ready,
          let nativeFrame = frame as? any NativeFrame,
          let sampleBuffer = nativeFrame.sampleBuffer,
          let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer) else {
      return nil
    }

    let orientation = Self.cgOrientation(frame.orientation, mirrored: frame.isMirrored)
    let request = VNDetectHumanBodyPoseRequest()
    let handler = VNImageRequestHandler(cvPixelBuffer: pixelBuffer, orientation: orientation, options: [:])

    let start = CFAbsoluteTimeGetCurrent()
    do {
      try handler.perform([request])
    } catch {
      return nil
    }
    let inferenceMs = (CFAbsoluteTimeGetCurrent() - start) * 1000.0
    guard let observation = request.results?.first else { return nil }

    var landmarks = [NativeLandmark](
      repeating: NativeLandmark(x: 0, y: 0, z: 0, v: 0),
      count: Self.landmarkCount
    )
    for (joint, index) in Self.visionToMediaPipe {
      guard let point = try? observation.recognizedPoint(joint), point.confidence > 0 else {
        continue
      }
      // Vision: origin bottom-left; MediaPipe: origin top-left.
      landmarks[index] = NativeLandmark(
        x: Double(point.location.x),
        y: 1.0 - Double(point.location.y),
        z: 0,
        v: Double(point.confidence)
      )
    }

    // Size of the upright image the coordinates refer to.
    let w = Double(CVPixelBufferGetWidth(pixelBuffer))
    let h = Double(CVPixelBufferGetHeight(pixelBuffer))
    let sideways = frame.orientation == .left || frame.orientation == .right
    return NativePose(
      landmarks: landmarks,
      width: sideways ? h : w,
      height: sideways ? w : h,
      mirrored: frame.isMirrored,
      inferenceMs: inferenceMs
    )
  }
}
