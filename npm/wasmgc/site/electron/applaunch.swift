// applaunch: time an app's launch from outside, the same way for any app.
//
//   applaunch <executable> [args...] [--settle-s 4] [--timeout-s 30]
//
// Before the launch it streams the main display with ScreenCaptureKit (up to 120 frames a second, at 1x), so every
// change on screen arrives as a frame stamped on the clock the launch is timed by (mach uptime). It then spawns the
// executable (its own process group) and polls the window list for the first on-screen window of the app's processes.
// For each frame after that it looks only at the window's content area (below its 32 pt title bar):
//   window_ms   spawn -> the window first listed on screen
//   content_ms  spawn -> the first frame in which more than 1% of the content area is away from its most common color
//               (todometer's page first drawn; a blank window is all background)
//   settled_ms  spawn -> the first frame after which every frame matches the last one (at --settle-s) on a 64x48 grid
//               within a small tolerance: the page as it stays
// Then SIGTERM to the process group. Prints one line of JSON.
// APPMETER_DUMP=<dir> writes timeline.csv (frame ms, content share, grid cells differing from the last frame).
import AppKit
import CoreMedia
import CoreVideo
import Foundation
import ScreenCaptureKit

let argv = Array(CommandLine.arguments.dropFirst())
func opt(_ name: String, _ fallback: Double) -> Double {
  if let i = argv.firstIndex(of: name), i + 1 < argv.count, let v = Double(argv[i + 1]) { return v }
  return fallback
}
var rest = argv
for name in ["--settle-s", "--timeout-s"] { if let i = rest.firstIndex(of: name) { rest.removeSubrange(i...min(i + 1, rest.count - 1)) } }
guard let exe = rest.first else { FileHandle.standardError.write("usage: applaunch <executable> [args...]\n".data(using: .utf8)!); exit(2) }
let settleS = opt("--settle-s", 4), timeoutS = opt("--timeout-s", 30)

func nowNs() -> UInt64 { clock_gettime_nsec_np(CLOCK_UPTIME_RAW) }

/// The launched process and all of its descendants.
func tree(_ root: pid_t) -> Set<pid_t> {
  var size = 0
  var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_ALL, 0]
  sysctl(&mib, 4, nil, &size, nil, 0)
  var procs = [kinfo_proc](repeating: kinfo_proc(), count: size / MemoryLayout<kinfo_proc>.stride + 16)
  size = procs.count * MemoryLayout<kinfo_proc>.stride
  sysctl(&mib, 4, &procs, &size, nil, 0)
  var parent: [pid_t: pid_t] = [:]
  for i in 0..<(size / MemoryLayout<kinfo_proc>.stride) { parent[procs[i].kp_proc.p_pid] = procs[i].kp_eproc.e_ppid }
  var out: Set<pid_t> = [root]
  var grew = true
  while grew { grew = false; for (p, pp) in parent where out.contains(pp) && !out.contains(p) { out.insert(p); grew = true } }
  return out
}

/// What the frame handler needs: the window's content rect in display pixels (1x), set once the window is listed.
final class Shared: @unchecked Sendable {
  let lock = NSLock()
  var rect: CGRect? = nil
  var timeline: [(ns: UInt64, content: Double, grid: [UInt8])] = []
}
let shared = Shared()

final class Output: NSObject, SCStreamOutput, @unchecked Sendable {
  let origin: CGPoint
  init(origin: CGPoint) { self.origin = origin }
  func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, let attachments = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
          let raw = attachments.first?[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete,
          let pb = CMSampleBufferGetImageBuffer(sb) else { return }
    shared.lock.lock(); let rect = shared.rect; shared.lock.unlock()
    guard let r = rect else { return }
    let ns = UInt64(CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sb)) * 1e9)
    CVPixelBufferLockBaseAddress(pb, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
    let base = CVPixelBufferGetBaseAddress(pb)!.assumingMemoryBound(to: UInt8.self)
    let bpr = CVPixelBufferGetBytesPerRow(pb), w = CVPixelBufferGetWidth(pb), h = CVPixelBufferGetHeight(pb)
    let x0 = max(0, Int(r.minX - origin.x)), y0 = max(0, Int(r.minY - origin.y))
    let x1 = min(w, Int(r.maxX - origin.x)), y1 = min(h, Int(r.maxY - origin.y))
    guard x1 - x0 > 20, y1 - y0 > 20 else { return }
    // BGRA. Most common color (5 bits a channel) over a sparse sample, then the share away from it.
    var counts = [Int: Int]()
    var y = y0
    while y < y1 { var x = x0; while x < x1 { let p = base + y * bpr + x * 4; counts[(Int(p[2]) >> 3) << 10 | (Int(p[1]) >> 3) << 5 | (Int(p[0]) >> 3), default: 0] += 1; x += 5 }; y += 5 }
    let mode = counts.max { $0.value < $1.value }!.key
    let mr = ((mode >> 10) & 31) << 3 | 4, mg = ((mode >> 5) & 31) << 3 | 4, mb = (mode & 31) << 3 | 4
    var off = 0, total = 0
    y = y0
    while y < y1 {
      var x = x0
      while x < x1 {
        let p = base + y * bpr + x * 4
        if abs(Int(p[2]) - mr) > 16 || abs(Int(p[1]) - mg) > 16 || abs(Int(p[0]) - mb) > 16 { off += 1 }
        total += 1; x += 2
      }
      y += 2
    }
    // A 64x48 grid of the content area: each cell's center pixel, as a gray level.
    var grid = [UInt8](repeating: 0, count: 64 * 48)
    for gy in 0..<48 { for gx in 0..<64 {
      let px = x0 + (x1 - x0) * (2 * gx + 1) / 128, py = y0 + (y1 - y0) * (2 * gy + 1) / 96
      let p = base + py * bpr + px * 4
      grid[gy * 64 + gx] = UInt8((Int(p[0]) + Int(p[1]) * 2 + Int(p[2])) / 4)
    } }
    shared.lock.lock(); shared.timeline.append((ns, Double(off) / Double(max(total, 1)), grid)); shared.lock.unlock()
  }
}

// Stream the main display before the launch.
let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
let mainID = CGMainDisplayID()
guard let display = content.displays.first(where: { $0.displayID == mainID }) else { print("{\"error\":\"no main display\"}"); exit(1) }
let config = SCStreamConfiguration()
config.width = display.width; config.height = display.height  // points: 1x
config.minimumFrameInterval = CMTime(value: 1, timescale: 120)
config.pixelFormat = kCVPixelFormatType_32BGRA
config.showsCursor = false
config.queueDepth = 8
let stream = SCStream(filter: SCContentFilter(display: display, excludingWindows: []), configuration: config, delegate: nil)
let output = Output(origin: display.frame.origin)
try stream.addStreamOutput(output, type: .screen, sampleHandlerQueue: DispatchQueue(label: "frames", qos: .userInteractive))
try await stream.startCapture()
try await Task.sleep(nanoseconds: 300_000_000)

// Launch.
var attr: posix_spawnattr_t? = nil
posix_spawnattr_init(&attr)
posix_spawnattr_setflags(&attr, Int16(POSIX_SPAWN_SETPGROUP))
posix_spawnattr_setpgroup(&attr, 0)
var pid: pid_t = 0
let cargs = rest.map { strdup($0) } + [nil]
let t0 = nowNs()
guard posix_spawn(&pid, exe, nil, &attr, cargs, environ) == 0 else { print("{\"error\":\"spawn failed\"}"); exit(1) }
let ms = { (t: UInt64) -> Double in t > t0 ? Double(t - t0) / 1e6 : 0 }

// Whether the frontmost ordinary window on screen (window layer 0, front to back) is one of `owners`': a run whose app
// window was covered measures another app's pixels, so measure.mjs refuses it.
func frontIsOwn(_ owners: Set<Int32>) -> Bool {
  guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]],
        let top = list.first(where: { ($0[kCGWindowLayer as String] as? Int) == 0 && (($0[kCGWindowAlpha as String] as? Double) ?? 1) > 0 }),
        let owner = top[kCGWindowOwnerPID as String] as? Int32 else { return false }
  return owners.contains(owner)
}

var windowMs: Double? = nil
var moves: [[String: Double]] = []
var lastRect: CGRect? = nil
// Poll the window list until the settle time: the first listing, and every later move or resize of the window (the
// frame handler follows its current rect).
while nowNs() < t0 + UInt64(max(settleS, 0.5) * 1e9) && (windowMs != nil || nowNs() < t0 + UInt64(timeoutS * 1e9)) {
  let pids = tree(pid)
  if let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] {
    for w in list {
      guard let owner = w[kCGWindowOwnerPID as String] as? Int32, pids.contains(owner), (w[kCGWindowLayer as String] as? Int) == 0,
            let b = w[kCGWindowBounds as String] as? [String: CGFloat], let bw = b["Width"], let bh = b["Height"], bw > 100, bh > 100 else { continue }
      let rect = CGRect(x: b["X"]!, y: b["Y"]! + 32, width: bw, height: bh - 32)
      if rect != lastRect {
        shared.lock.lock(); shared.rect = rect; shared.lock.unlock()
        if windowMs == nil { windowMs = ms(nowNs()) } else { moves.append(["ms": ms(nowNs()), "x": rect.minX, "y": rect.minY, "w": rect.width, "h": rect.height]) }
        lastRect = rect
      }
      break
    }
  }
  usleep(windowMs == nil ? 1_000 : 5_000)
}
let front = frontIsOwn(Set(tree(pid)))
try? await stream.stopCapture()
kill(-pid, SIGTERM)
let deadline = nowNs() + 3_000_000_000
var status: Int32 = 0
while nowNs() < deadline { if waitpid(pid, &status, WNOHANG) == pid { break }; usleep(20_000) }
kill(-pid, SIGKILL)

shared.lock.lock(); let timeline = shared.timeline; shared.lock.unlock()
let contentMs = timeline.first { $0.content > 0.01 }.map { ms($0.ns) }
var settledMs: Double? = nil
if let last = timeline.last?.grid {
  func cellsOff(_ g: [UInt8]) -> Int { zip(g, last).filter { abs(Int($0) - Int($1)) > 10 }.count }
  // The first frame within 2 cells (a text caret's blink) of the last one.
  if let f = timeline.first(where: { cellsOff($0.grid) <= 2 }) { settledMs = ms(f.ns) }
  if let dir = ProcessInfo.processInfo.environment["APPMETER_DUMP"] {
    var csv = "ms,content,cells_off_last\n"
    for f in timeline { csv += "\(ms(f.ns)),\(f.content),\(cellsOff(f.grid))\n" }
    try? csv.write(toFile: dir + "/timeline.csv", atomically: true, encoding: .utf8)
  }
}
let out: [String: Any] = ["window_ms": windowMs ?? NSNull(), "content_ms": contentMs ?? NSNull(), "settled_ms": settledMs ?? NSNull(),
                          "frames": timeline.count, "moves": moves, "front": front]
print(String(data: try JSONSerialization.data(withJSONObject: out, options: [.sortedKeys]), encoding: .utf8)!)
exit(0)
