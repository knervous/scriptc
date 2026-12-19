// appidle: what an app costs while it sits idle, measured from outside, the same way for any app.
//
//   appidle <executable> [args...] [--wait-s 15] [--idle-s 30] [--shot <file.png>]
//
// Spawns the executable (its own process group), waits --wait-s for it to start and settle, then samples the launched
// process and every descendant over --idle-s:
//   footprint_mb  the processes' physical footprint summed at the end (proc_pid_rusage's ri_phys_footprint: what
//                 Activity Monitor's Memory column and `footprint` report), and per process
//   cpu_percent   their CPU time over the window, as a percentage of one core
//   processes, threads
// --shot writes a PNG of the app's window (the window alone, with its frame, at the display's scale) before the quit.
// Then SIGTERM to the process group. Prints one line of JSON.
import AppKit
import CoreGraphics
import Darwin
import Foundation

let argv = Array(CommandLine.arguments.dropFirst())
func opt(_ name: String) -> String? { argv.firstIndex(of: name).flatMap { $0 + 1 < argv.count ? argv[$0 + 1] : nil } }
var rest = argv
for name in ["--wait-s", "--idle-s", "--shot"] { if let i = rest.firstIndex(of: name) { rest.removeSubrange(i...min(i + 1, rest.count - 1)) } }
guard let exe = rest.first else { FileHandle.standardError.write("usage: appidle <executable> [args...]\n".data(using: .utf8)!); exit(2) }
let waitS = Double(opt("--wait-s") ?? "") ?? 15, idleS = Double(opt("--idle-s") ?? "") ?? 30, shot = opt("--shot")

var tb = mach_timebase_info_data_t(); mach_timebase_info(&tb)
func machToNs(_ t: UInt64) -> Double { Double(t) * Double(tb.numer) / Double(tb.denom) }
func nowNs() -> UInt64 { clock_gettime_nsec_np(CLOCK_UPTIME_RAW) }

var attr: posix_spawnattr_t? = nil
posix_spawnattr_init(&attr)
posix_spawnattr_setflags(&attr, Int16(POSIX_SPAWN_SETPGROUP))
posix_spawnattr_setpgroup(&attr, 0)
var pid: pid_t = 0
let cargs = rest.map { strdup($0) } + [nil]
guard posix_spawn(&pid, exe, nil, &attr, cargs, environ) == 0 else { print("{\"error\":\"spawn failed\"}"); exit(1) }

func tree() -> [pid_t] {
  var size = 0
  var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_ALL, 0]
  sysctl(&mib, 4, nil, &size, nil, 0)
  var procs = [kinfo_proc](repeating: kinfo_proc(), count: size / MemoryLayout<kinfo_proc>.stride + 16)
  size = procs.count * MemoryLayout<kinfo_proc>.stride
  sysctl(&mib, 4, &procs, &size, nil, 0)
  var parent: [pid_t: pid_t] = [:]
  for i in 0..<(size / MemoryLayout<kinfo_proc>.stride) { parent[procs[i].kp_proc.p_pid] = procs[i].kp_eproc.e_ppid }
  var out: Set<pid_t> = [pid]
  var grew = true
  while grew { grew = false; for (p, pp) in parent where out.contains(pp) && !out.contains(p) { out.insert(p); grew = true } }
  return out.sorted()
}
struct Usage { var cpuNs: Double; var footprint: UInt64; var threads: Int32 }
func usage(_ p: pid_t) -> Usage? {
  var info = rusage_info_v4()
  let ok = withUnsafeMutablePointer(to: &info) { ptr in
    ptr.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(p, RUSAGE_INFO_V4, $0) }
  }
  guard ok == 0 else { return nil }
  var ti = proc_taskinfo()
  let n = proc_pidinfo(p, PROC_PIDTASKINFO, 0, &ti, Int32(MemoryLayout<proc_taskinfo>.size))
  return Usage(cpuNs: machToNs(info.ri_user_time + info.ri_system_time), footprint: info.ri_phys_footprint, threads: n > 0 ? ti.pti_threadnum : 0)
}
func name(_ p: pid_t) -> String {
  var buf = [CChar](repeating: 0, count: 4096)
  return proc_pidpath(p, &buf, UInt32(buf.count)) > 0 ? (String(cString: buf) as NSString).lastPathComponent : "\(p)"
}

usleep(UInt32(waitS * 1e6))
var before: [pid_t: Usage] = [:]
for p in tree() { before[p] = usage(p) }
let s0 = nowNs()
usleep(UInt32(idleS * 1e6))
let wall = Double(nowNs() - s0)
var procs: [[String: Any]] = []
var cpu = 0.0, foot: UInt64 = 0, threads: Int32 = 0
let pids = tree()
for p in pids {
  guard let u = usage(p) else { continue }
  let c = u.cpuNs - (before[p]?.cpuNs ?? 0)
  cpu += c; foot += u.footprint; threads += u.threads
  procs.append(["name": name(p), "footprint_mb": (Double(u.footprint) / 1048576 * 10).rounded() / 10, "cpu_ms": (c / 1e6).rounded(), "threads": Int(u.threads)])
}
// Whether the frontmost ordinary window on screen (window layer 0, front to back) is one of `owners`': a run whose app
// window was covered measures another app's pixels, so measure.mjs refuses it.
func frontIsOwn(_ owners: Set<Int32>) -> Bool {
  guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]],
        let top = list.first(where: { ($0[kCGWindowLayer as String] as? Int) == 0 && (($0[kCGWindowAlpha as String] as? Double) ?? 1) > 0 }),
        let owner = top[kCGWindowOwnerPID as String] as? Int32 else { return false }
  return owners.contains(owner)
}

let front = frontIsOwn(Set(pids))
if let file = shot {
  let owners = Set(pids)
  if let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]],
     let w = list.first(where: { ($0[kCGWindowLayer as String] as? Int) == 0 && owners.contains(($0[kCGWindowOwnerPID as String] as? Int32) ?? -1) }),
     let id = w[kCGWindowNumber as String] as? UInt32,
     let img = CGWindowListCreateImage(.null, .optionIncludingWindow, id, [.bestResolution]) {
    try? NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: file))
  }
}
kill(-pid, SIGTERM)
let deadline = nowNs() + 3_000_000_000
var status: Int32 = 0
while nowNs() < deadline { if waitpid(pid, &status, WNOHANG) == pid { break }; usleep(20_000) }
kill(-pid, SIGKILL)
let out: [String: Any] = ["footprint_mb": (Double(foot) / 1048576 * 10).rounded() / 10, "cpu_percent": (1000 * cpu / wall).rounded() / 10,
                          "processes": pids.count, "threads": Int(threads), "per_process": procs, "front": front]
print(String(data: try! JSONSerialization.data(withJSONObject: out, options: [.sortedKeys]), encoding: .utf8)!)
