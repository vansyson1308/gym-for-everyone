//
// GfeDevice.swift
//
// Diagnostics helpers (docs/adr/0005-device-lab.md, MT-6). iOS keeps the same
// rotating local log as Android; sharing and the device-lab files are
// Android-only for now (the device lab runs on Android first).
// Nothing is sent anywhere and no images are written.
//

import Foundation
import QuartzCore
import NitroModules

class GfeDevice: HybridGfeDeviceSpec {

  private static let maxPartBytes = 512 * 1024
  private let lock = NSLock()

  private var logDir: URL {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    return base.appendingPathComponent("gfe-diagnostics", isDirectory: true)
  }

  private var current: URL { logDir.appendingPathComponent("log.txt") }
  private var previous: URL { logDir.appendingPathComponent("log.1.txt") }

  // Camera sample buffers are timed on the host clock; CACurrentMediaTime
  // reads it (R09, sensor -> event latency). One clock for both fields.
  func sensorClocksMs() throws -> SensorClocks {
    let now = CACurrentMediaTime() * 1000
    return SensorClocks(monotonicMs: now, realtimeMs: now)
  }

  func deviceInfo() throws -> DeviceInfo {
    var sys = utsname()
    uname(&sys)
    let machine = withUnsafePointer(to: &sys.machine) {
      $0.withMemoryRebound(to: CChar.self, capacity: 1) { String(cString: $0) }
    }
    return DeviceInfo(
      manufacturer: "Apple",
      model: machine,
      hardware: machine,
      osVersion: ProcessInfo.processInfo.operatingSystemVersionString,
      sdkInt: 0,
      testBuild: false
    )
  }

  func appendLog(line: String) throws {
    lock.lock()
    defer { lock.unlock() }
    let fm = FileManager.default
    try? fm.createDirectory(at: logDir, withIntermediateDirectories: true)
    let size = (try? fm.attributesOfItem(atPath: current.path)[.size] as? Int) ?? 0
    if size > Self.maxPartBytes {
      try? fm.removeItem(at: previous)
      try? fm.moveItem(at: current, to: previous)
    }
    let data = Data((line + "\n").utf8)
    if let handle = try? FileHandle(forWritingTo: current) {
      handle.seekToEndOfFile()
      handle.write(data)
      handle.closeFile()
    } else {
      try? data.write(to: current)
    }
  }

  func readLog() throws -> String {
    lock.lock()
    defer { lock.unlock() }
    let old = (try? String(contentsOf: previous, encoding: .utf8)) ?? ""
    let now = (try? String(contentsOf: current, encoding: .utf8)) ?? ""
    return old + now
  }

  func clearLog() throws {
    lock.lock()
    defer { lock.unlock() }
    try? FileManager.default.removeItem(at: previous)
    try? FileManager.default.removeItem(at: current)
  }

  func shareLog(subject: String) throws -> Bool {
    return false
  }

  func labDir() throws -> String {
    return logDir.path
  }

  func writeLabFile(name: String, content: String) throws -> String {
    throw RuntimeError.error(withMessage: "Device-lab files are Android-only for now")
  }

  func readLabFile(name: String) throws -> String? {
    return nil
  }
}
