//! SCRIPTC_HOST_FRAME_CPU (the Windows window): what a frame costs on every thread, per display refresh, for a fair
//! comparison of two ways of drawing the same pixels (the main thread's on-CPU time without its waits, every other
//! thread's, the process's total, and the GPU's time from timestamp queries). Off (unset, empty or `0`) nothing is
//! started and the marks cost one relaxed load.
//!
//! `SCRIPTC_HOST_FRAME_CPU=1` prints a summary when the window closes; any other value names a JSON file that also
//! gets every refresh's row (the runner picks its own window from them). SCRIPTC_HOST_FRAME_CPU_SKIP=<ms> leaves the
//! summary's first milliseconds out (default 1000: the pipelines' creation, the first paints). SCRIPTC_HOST_FRAME_GPU=0
//! leaves the GPU timestamps out (a CPU-only run, without their resolves and readbacks).
//!
//! How it is taken:
//! - The vsync thread takes a row at each refresh ([`refresh`]): every thread's QueryThreadCycleTime since the row
//!   before, grouped by what the thread is (by its name: [`Cat`]), and the process's QueryProcessCycleTime (every
//!   thread, those that ended included; what no tracked thread accounts for is `untracked`). Threads are found by a
//!   ToolHelp snapshot at the start and then on a thread of its own (1, 3, 7 and 15 s in, then every 10 s). A DwmFlush that returns early (under half a refresh) is
//!   folded into the next row; a row that spans several refreshes counts as that many ([`Row::refreshes`]). The
//!   sampler's own cycles (the queries, the snapshot) are taken out of the vsync thread's and the total, and reported
//!   apart.
//! - The page's thread marks its stages with its own cycle counts ([`mark`], [`add`]): the frame callbacks, the paint,
//!   the composite, the present, and the two waits (the swap chain's acquire, the GPU thread's streams). `main work` is
//!   the main thread's cycles less those waits: on-CPU time a vsync or acquire wait does not inflate.
//! - Cycles become milliseconds at the TSC's rate, measured against the performance counter over the run; a short
//!   spin at the start checks that the thread cycle counter runs at that rate (`cycle check`, about 1).
//! - GPU: Vello's recordings (vello `gpu_time`: the host labels the document's paint `document` and the page's element
//!   images `elements`; an unlabelled render is `vello`) and the window's composite pass (`composite`) carry
//!   timestamp writes. Each result is credited to the row that was open when its work was recorded. The adapter must
//!   have TIMESTAMP_QUERY; without it the summary says so and reports the CPU only.

use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, INVALID_HANDLE_VALUE, LocalFree};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, TH32CS_SNAPTHREAD, THREADENTRY32, Thread32First, Thread32Next};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, GetCurrentProcessId, GetCurrentThread, GetCurrentThreadId, GetThreadDescription, OpenThread, THREAD_QUERY_LIMITED_INFORMATION};

// kernel32's cycle counters (windows-sys has them under a feature this crate does not enable).
#[link(name = "kernel32")]
unsafe extern "system" {
    fn QueryThreadCycleTime(thread: HANDLE, cycles: *mut u64) -> i32;
    fn QueryProcessCycleTime(process: HANDLE, cycles: *mut u64) -> i32;
}

/// The page thread's stages, in cycles ([`add`]).
#[derive(Clone, Copy)]
#[repr(usize)]
pub enum Span {
    /// The refresh's frame callbacks and the observers after them (window_windows.rs `turn`).
    Callbacks = 0,
    /// The document's paint (Vello's scene and its submit, or the CPU paint).
    Paint = 1,
    /// The composite pass encoded and submitted (a capture's readback included).
    Composite = 2,
    /// The present.
    Present = 3,
    /// The swap chain's next texture, under the presenter's lock: a wait for the display.
    AcquireWait = 4,
    /// The page GPU thread's streams awaited before the composite.
    GpuWait = 5,
}
const SPANS: usize = 6;
const SPAN_NAMES: [&str; SPANS] = ["callbacks", "paint", "composite", "present", "acquire wait", "gpu wait"];

/// What a thread is, by its name.
#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(usize)]
enum Cat {
    /// The page's thread (the window, the document, the program's loop).
    Main = 0,
    /// `page gpu-stream executor` (page_gpu.rs, SCRIPTC_HOST_PAGE_GPU_THREAD=1).
    PageGpu = 1,
    /// `scriptc-host present`.
    Present = 2,
    /// `scriptc-host vsync` (this sampler runs on it; its own cycles are taken out: [`Row::sampler`]).
    Vsync = 3,
    /// Another thread named `...executor...` (a render thread's GPU executor).
    Executor = 4,
    /// A render or world thread (named `...render...` or `...world...`).
    World = 5,
    /// Other threads named `scriptc-host...` (workers, waiters).
    HostThreads = 6,
    /// Every other named thread (the drivers', wgpu's, tokio's, audio's).
    OtherNamed = 7,
    /// Threads with no name.
    Unnamed = 8,
}
const CATS: usize = 9;
const CAT_NAMES: [&str; CATS] = ["main", "page-gpu", "present", "vsync", "executor", "world", "host-threads", "other-named", "unnamed"];

fn classify(name: &str, main: bool) -> Cat {
    let lower = name.to_ascii_lowercase();
    if main {
        Cat::Main
    } else if lower.contains("page gpu") {
        Cat::PageGpu
    } else if lower.contains("present") {
        Cat::Present
    } else if lower.contains("vsync") {
        Cat::Vsync
    } else if lower.contains("executor") {
        Cat::Executor
    } else if lower.contains("render") || lower.contains("world") {
        Cat::World
    } else if lower.starts_with("scriptc-host") {
        Cat::HostThreads
    } else if lower.is_empty() {
        Cat::Unnamed
    } else {
        Cat::OtherNamed
    }
}

static ON: AtomicBool = AtomicBool::new(false);
/// The GPU timestamps asked for and possible (SCRIPTC_HOST_FRAME_GPU not `0`, TIMESTAMP_QUERY).
static GPU_ON: AtomicBool = AtomicBool::new(false);
/// The row being accumulated (the tag GPU results are credited to).
static TAG: AtomicU64 = AtomicU64::new(0);
static PAGE_FRAMES: AtomicU64 = AtomicU64::new(0);
static SPAN_CYCLES: [AtomicU64; SPANS] = [const { AtomicU64::new(0) }; SPANS];
static MAIN_TID: AtomicU32 = AtomicU32::new(0);
static STATE: Mutex<Option<State>> = Mutex::new(None);
/// GPU results: (row, label index, ms), and the labels.
static GPU: Mutex<(Vec<(u64, u8, f32)>, Vec<&'static str>)> = Mutex::new((Vec::new(), Vec::new()));

struct Tracked {
    tid: u32,
    handle: HANDLE,
    name: String,
    cat: Cat,
    last: u64,
    /// Cycles over the summary's window (for the busiest-threads list).
    sum: u64,
    /// This module's own scan thread: its cycles count as the sampler's, in no category.
    sampler: bool,
}

// SAFETY: the handles are only queried, under STATE's lock.
unsafe impl Send for Tracked {}

/// One refresh's row, in cycles.
struct Row {
    /// When it closed, ms since the page's clock began (performance.now()'s origin).
    t_ms: f64,
    /// The refreshes it spans (a late DwmFlush: more than one).
    refreshes: u32,
    /// Frames the page had run by its close (rAF turns).
    page_frames: u64,
    cats: [u64; CATS],
    spans: [u64; SPANS],
    /// The process's cycles, less the sampler's.
    total: u64,
    /// This sampler's own cycles on the vsync thread (taken out of `vsync` and `total`).
    sampler: u64,
}

struct State {
    threads: Vec<Tracked>,
    rows: Vec<Row>,
    last_total: u64,
    last_spans: [u64; SPANS],
    last_at: Instant,
    /// The host's page clock's origin on the page thread (timers::now_ms: rAF timestamps).
    origin: Instant,
    /// `origin` as Unix ms (a runner lines the rows up with a page's Date.now() through it).
    origin_unix_ms: f64,
    /// The sampler's cycles after the last row's counts were read (they land in the next row).
    tail: u64,
    tsc_start: (u64, Instant),
    refresh_ms: f64,
    out: Option<std::path::PathBuf>,
    skip_ms: f64,
    gpu_note: &'static str,
    cycle_check: f64,
}

#[cfg(target_arch = "x86_64")]
fn tsc() -> u64 {
    // SAFETY: rdtsc reads the time-stamp counter; it has no preconditions.
    unsafe { core::arch::x86_64::_rdtsc() }
}
#[cfg(not(target_arch = "x86_64"))]
fn tsc() -> u64 {
    0
}

fn thread_cycles() -> u64 {
    let mut c = 0u64;
    // SAFETY: the pseudo handle of the calling thread, queried.
    unsafe { QueryThreadCycleTime(GetCurrentThread(), &mut c) };
    c
}

/// Whether the switch is on (one relaxed load).
#[inline(always)]
pub fn on() -> bool {
    ON.load(Ordering::Relaxed)
}

/// The page thread's cycle count now, for [`add`]; 0 when off.
#[inline]
pub fn mark() -> u64 {
    if on() { thread_cycles() } else { 0 }
}

/// The page thread's cycles since `from` ([`mark`]) added to `span`.
#[inline]
pub fn add(span: Span, from: u64) {
    if from != 0 && on() {
        SPAN_CYCLES[span as usize].fetch_add(thread_cycles().saturating_sub(from), Ordering::Relaxed);
    }
}

/// The page ran a frame (its callbacks): counted in each row, for a runner's window by frames.
#[inline]
pub fn page_frame() {
    if on() {
        PAGE_FRAMES.fetch_add(1, Ordering::Relaxed);
    }
}

/// The row being accumulated now (a GPU result's tag).
pub fn tag() -> u64 {
    TAG.load(Ordering::Relaxed)
}

/// A GPU time for the row `tag`, under `label`.
pub fn record_gpu(label: &'static str, tag: u64, ms: f64) {
    if !on() {
        return;
    }
    let mut g = GPU.lock().unwrap_or_else(|e| e.into_inner());
    let index = match g.1.iter().position(|l| *l == label) {
        Some(i) => i,
        None => {
            g.1.push(label);
            g.1.len() - 1
        }
    };
    if g.0.len() < 4_000_000 {
        g.0.push((tag, index as u8, ms as f32));
    }
}

/// From the page's thread, once its window is open (before the vsync thread starts): turns the switch on when
/// SCRIPTC_HOST_FRAME_CPU asks. `timestamps`: the window's device has TIMESTAMP_QUERY.
pub fn start(refresh_ms: f64, timestamps: bool) {
    let Ok(value) = std::env::var("SCRIPTC_HOST_FRAME_CPU") else { return };
    if value.is_empty() || value == "0" || ON.load(Ordering::Acquire) {
        return;
    }
    if cfg!(not(target_arch = "x86_64")) {
        eprintln!("scriptc-host frame cpu: x86_64 only (the TSC's rate converts the cycle counts)");
        return;
    }
    // SAFETY: a plain query of the calling thread.
    MAIN_TID.store(unsafe { GetCurrentThreadId() }, Ordering::Release);
    // The thread cycle counter against the TSC over a short spin (about 1 when it counts TSC ticks, as on Windows 10+
    // with an invariant TSC; a preemption during the spin reads low).
    let (c0, t0, w0) = (thread_cycles(), tsc(), Instant::now());
    while w0.elapsed() < Duration::from_millis(3) {
        std::hint::spin_loop();
    }
    let cycle_check = (thread_cycles() - c0) as f64 / (tsc() - t0).max(1) as f64;
    let gpu_off = std::env::var("SCRIPTC_HOST_FRAME_GPU").as_deref() == Ok("0");
    let gpu_note = if gpu_off {
        "off (SCRIPTC_HOST_FRAME_GPU=0)"
    } else if !timestamps {
        "unavailable (the adapter has no TIMESTAMP_QUERY): CPU only"
    } else {
        "on"
    };
    let skip_ms = std::env::var("SCRIPTC_HOST_FRAME_CPU_SKIP").ok().and_then(|v| v.parse::<f64>().ok()).unwrap_or(1000.0);
    let origin = Instant::now().checked_sub(Duration::from_secs_f64(crate::timers::now_ms().max(0.0) / 1000.0)).unwrap_or_else(Instant::now);
    let unix_now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64() * 1e3);
    let origin_unix_ms = unix_now - origin.elapsed().as_secs_f64() * 1e3;
    let mut total = 0u64;
    // SAFETY: the pseudo handle of this process, queried.
    unsafe { QueryProcessCycleTime(GetCurrentProcess(), &mut total) };
    let mut state = State {
        threads: Vec::new(),
        rows: Vec::new(),
        last_total: total,
        last_spans: [0; SPANS],
        last_at: Instant::now(),
        origin,
        origin_unix_ms,
        tail: 0,
        tsc_start: (tsc(), Instant::now()),
        refresh_ms,
        out: (value != "1").then(|| std::path::PathBuf::from(&value)),
        skip_ms,
        gpu_note,
        cycle_check,
    };
    state.threads = scan(&[]);
    *STATE.lock().unwrap_or_else(|e| e.into_inner()) = Some(state);
    if !gpu_off && timestamps {
        blitz_ui::gpu_time::install(record_gpu, tag);
        GPU_ON.store(true, Ordering::Release);
    }
    ON.store(true, Ordering::Release);
    // New threads found off the vsync thread (a system-wide thread snapshot takes tens of ms, which on the vsync
    // thread delayed the page's frames), 1, 3, 7 and 15 s in, then every 10 s: a program makes its threads as it starts,
    // and a scan a second cost about 1 ms of CPU a refresh (left out of the totals, but taken from the machine).
    let _ = std::thread::Builder::new().name("scriptc-host frame-cpu scan".into()).spawn(|| {
        let mut wait = 1;
        while on() {
            std::thread::sleep(Duration::from_secs(wait));
            wait = if wait < 8 { wait * 2 } else { 10 };
            let known: Vec<u32> = STATE.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map_or_else(Vec::new, |s| s.threads.iter().map(|t| t.tid).collect());
            let found = scan(&known);
            let mut guard = STATE.lock().unwrap_or_else(|e| e.into_inner());
            match guard.as_mut() {
                Some(state) => state.threads.extend(found),
                None => {
                    for t in found {
                        // SAFETY: a handle scan opened, never shared.
                        unsafe { CloseHandle(t.handle) };
                    }
                    break;
                }
            }
        }
    });
}

/// The process's threads not in `known`, with their names and current counts.
fn scan(known: &[u32]) -> Vec<Tracked> {
    let mut found = Vec::new();
    // SAFETY: plain queries; THREADENTRY32 is written whole (dwSize set); every handle opened is answered in `found`
    // (the caller keeps or closes it).
    unsafe {
        let pid = GetCurrentProcessId();
        let main = MAIN_TID.load(Ordering::Acquire);
        let me = GetCurrentThreadId();
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
        if snap == INVALID_HANDLE_VALUE {
            return found;
        }
        let mut entry: THREADENTRY32 = std::mem::zeroed();
        entry.dwSize = size_of::<THREADENTRY32>() as u32;
        let mut more = Thread32First(snap, &mut entry) != 0;
        while more {
            let tid = entry.th32ThreadID;
            if entry.th32OwnerProcessID == pid && !known.contains(&tid) {
                let handle = OpenThread(THREAD_QUERY_LIMITED_INFORMATION, 0, tid);
                if !handle.is_null() {
                    let mut name = String::new();
                    let mut wide: *mut u16 = std::ptr::null_mut();
                    if GetThreadDescription(handle, &mut wide) >= 0 && !wide.is_null() {
                        let len = (0..).take_while(|&i| *wide.add(i) != 0).count();
                        name = String::from_utf16_lossy(std::slice::from_raw_parts(wide, len));
                        LocalFree(wide as _);
                    }
                    let mut last = 0u64;
                    QueryThreadCycleTime(handle, &mut last);
                    let cat = classify(&name, tid == main);
                    let sampler = tid == me && name.contains("frame-cpu scan");
                    found.push(Tracked { tid, handle, name, cat, last, sum: 0, sampler });
                }
            }
            more = Thread32Next(snap, &mut entry) != 0;
        }
        CloseHandle(snap);
    }
    found
}

/// From the vsync thread, at each refresh: the row since the last one.
pub fn refresh() {
    if !on() {
        return;
    }
    let entry = thread_cycles();
    let mut guard = STATE.lock().unwrap_or_else(|e| e.into_inner());
    let Some(state) = guard.as_mut() else { return };
    let now = Instant::now();
    let elapsed_ms = now.duration_since(state.last_at).as_secs_f64() * 1e3;
    // A DwmFlush that came back early: folded into the next row.
    if elapsed_ms < state.refresh_ms * 0.5 {
        return;
    }
    let t_ms = now.duration_since(state.origin).as_secs_f64() * 1e3;
    let skip = t_ms < state.skip_ms;
    let mut cats = [0u64; CATS];
    let mut scanner = 0u64;
    // SAFETY: a plain query of the calling thread.
    let me = unsafe { GetCurrentThreadId() };
    for t in &mut state.threads {
        let mut c = 0u64;
        // SAFETY: a handle this module opened and still holds.
        if unsafe { QueryThreadCycleTime(t.handle, &mut c) } != 0 {
            let d = c.saturating_sub(t.last);
            t.last = c;
            if t.sampler {
                scanner += d;
                continue;
            }
            cats[t.cat as usize] += d;
            if !skip {
                // The vsync thread's own share less this sampler's (taken out below).
                t.sum += if t.tid == me { d.saturating_sub(state.tail) } else { d };
            }
        }
    }
    let mut total = 0u64;
    // SAFETY: the pseudo handle of this process, queried.
    unsafe { QueryProcessCycleTime(GetCurrentProcess(), &mut total) };
    // The sampler's own cycles in this row: the last call's after its reads, this one's before them (the scan's too).
    let mid = thread_cycles();
    let own = state.tail + mid.saturating_sub(entry);
    cats[Cat::Vsync as usize] = cats[Cat::Vsync as usize].saturating_sub(own);
    let sampler = own + scanner;
    let mut spans = [0u64; SPANS];
    for (i, s) in SPAN_CYCLES.iter().enumerate() {
        let v = s.load(Ordering::Relaxed);
        spans[i] = v.saturating_sub(state.last_spans[i]);
        state.last_spans[i] = v;
    }
    let refreshes = ((elapsed_ms / state.refresh_ms).round() as u32).max(1);
    state.rows.push(Row { t_ms, refreshes, page_frames: PAGE_FRAMES.load(Ordering::Relaxed), cats, spans, total: total.saturating_sub(state.last_total).saturating_sub(sampler), sampler });
    state.last_total = total;
    state.last_at = now;
    TAG.store(state.rows.len() as u64, Ordering::Relaxed);
    state.tail = thread_cycles().saturating_sub(mid);
}

fn quantile(sorted: &[f64], q: f64) -> f64 {
    if sorted.is_empty() {
        return 0.0;
    }
    sorted[((sorted.len() as f64 * q).ceil() as usize).clamp(1, sorted.len()) - 1]
}

/// p50, p95, mean of per-refresh values.
fn stats(mut v: Vec<f64>) -> (f64, f64, f64) {
    if v.is_empty() {
        return (0.0, 0.0, 0.0);
    }
    let mean = v.iter().sum::<f64>() / v.len() as f64;
    v.sort_by(|a, b| a.total_cmp(b));
    (quantile(&v, 0.5), quantile(&v, 0.95), mean)
}

fn json_str(s: &str) -> String {
    let mut out = String::from("\"");
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// The window closed (after the vsync thread ended): the summary on stderr, and the rows to the file if one was named.
pub fn finish() {
    if !ON.swap(false, Ordering::AcqRel) {
        return;
    }
    let Some(state) = STATE.lock().unwrap_or_else(|e| e.into_inner()).take() else { return };
    let (gpu_rows, labels) = std::mem::take(&mut *GPU.lock().unwrap_or_else(|e| e.into_inner()));
    // Cycles per ms: the TSC over the run, against the clock.
    let ms = state.tsc_start.1.elapsed().as_secs_f64() * 1e3;
    let per_ms = (tsc().saturating_sub(state.tsc_start.0)) as f64 / ms.max(1e-9);
    let to_ms = |c: u64| c as f64 / per_ms.max(1.0);
    // The GPU's ms per row and label.
    let mut gpu = vec![vec![0.0f64; labels.len()]; state.rows.len() + 1];
    for (tag, label, ms) in &gpu_rows {
        if let Some(row) = gpu.get_mut(*tag as usize) {
            row[*label as usize] += f64::from(*ms);
        }
    }
    // The summary's window: after the skip, the closing row left out.
    let last = state.rows.len().saturating_sub(1);
    let picked: Vec<usize> = (0..last).filter(|&i| state.rows[i].t_ms >= state.skip_ms).collect();
    let per = |i: usize, c: u64| to_ms(c) / f64::from(state.rows[i].refreshes);
    let series = |f: &dyn Fn(usize) -> f64| stats(picked.iter().map(|&i| f(i)).collect());
    let main = series(&|i| per(i, state.rows[i].cats[Cat::Main as usize]));
    let waits = |i: usize| state.rows[i].spans[Span::AcquireWait as usize] + state.rows[i].spans[Span::GpuWait as usize];
    let work = series(&|i| per(i, state.rows[i].cats[Cat::Main as usize].saturating_sub(waits(i))));
    let tracked = |i: usize| state.rows[i].cats.iter().sum::<u64>();
    let total = series(&|i| per(i, state.rows[i].total));
    let untracked = series(&|i| per(i, state.rows[i].total.saturating_sub(tracked(i))));
    let total_work = series(&|i| per(i, state.rows[i].total.saturating_sub(waits(i))));
    let fmt = |(a, b, c): (f64, f64, f64)| format!("{a:.3} / {b:.3} / {c:.3}");
    let spans: Vec<String> = (0..SPANS).map(|s| format!("{} {}", SPAN_NAMES[s], fmt(series(&|i| per(i, state.rows[i].spans[s]))))).collect();
    let cats: Vec<String> = (1..CATS).map(|c| format!("{} {}", CAT_NAMES[c], fmt(series(&|i| per(i, state.rows[i].cats[c]))))).collect();
    let gpu_line: Vec<String> = (0..labels.len())
        .map(|l| format!("{} {}", labels[l], fmt(series(&|i| gpu[i][l] / f64::from(state.rows[i].refreshes)))))
        .chain((!labels.is_empty()).then(|| format!("all {}", fmt(series(&|i| gpu[i].iter().sum::<f64>() / f64::from(state.rows[i].refreshes))))))
        .collect();
    let refreshes: u32 = picked.iter().map(|&i| state.rows[i].refreshes).sum();
    let long = picked.iter().filter(|&&i| state.rows[i].refreshes > 1).count();
    eprintln!(
        "scriptc-host frame cpu: {} rows ({refreshes} refreshes of {:.2} ms, {long} rows over one) after the first {:.0} ms; TSC {:.3} GHz, cycle check {:.3}; ms per refresh p50 / p95 / mean",
        picked.len(),
        state.refresh_ms,
        state.skip_ms,
        per_ms / 1e6,
        state.cycle_check
    );
    eprintln!("  main {}; main work (less its waits) {}", fmt(main), fmt(work));
    eprintln!("  main's stages: {}", spans.join("; "));
    eprintln!("  threads: {}; untracked {}", cats.join("; "), fmt(untracked));
    let sampler = series(&|i| per(i, state.rows[i].sampler));
    eprintln!("  total {}; total less main's waits {}; this sampler (left out) {}", fmt(total), fmt(total_work), fmt(sampler));
    eprintln!("  gpu: {}{}", state.gpu_note, if gpu_line.is_empty() { String::new() } else { format!("; {}", gpu_line.join("; ")) });
    // The busiest threads over the window, by name.
    let mut busiest: Vec<&Tracked> = state.threads.iter().filter(|t| t.sum > 0 && !t.sampler).collect();
    busiest.sort_by(|a, b| b.sum.cmp(&a.sum));
    let per_refresh = |c: u64| to_ms(c) / f64::from(refreshes.max(1));
    let list: Vec<String> = busiest
        .iter()
        .take(8)
        .map(|t| format!("{} {:.3}", if t.cat == Cat::Main { "main".to_string() } else if t.name.is_empty() { format!("tid {}", t.tid) } else { t.name.clone() }, per_refresh(t.sum)))
        .collect();
    eprintln!("  busiest threads (mean ms per refresh): {}", list.join(", "));
    if let Some(path) = &state.out {
        let mut s = String::new();
        s.push_str(&format!(
            "{{\"schema\":\"scriptc-host.frame-cpu.v1\",\"originUnixMs\":{:.3},\"refreshMs\":{},\"tscHz\":{},\"cycleCheck\":{},\"skipMs\":{},\"gpu\":{},",
            state.origin_unix_ms,
            state.refresh_ms,
            per_ms * 1e3,
            state.cycle_check,
            state.skip_ms,
            json_str(state.gpu_note)
        ));
        let names = |v: &[&str]| v.iter().map(|n| json_str(n)).collect::<Vec<_>>().join(",");
        s.push_str(&format!("\"cats\":[{}],\"spans\":[{}],\"gpuLabels\":[{}],", names(&CAT_NAMES), names(&SPAN_NAMES), names(&labels)));
        s.push_str("\"columns\":\"t_ms, refreshes, page_frames, total ms (the sampler's left out), sampler ms, cats ms..., spans ms..., gpu ms...\",\"rows\":[");
        for (i, r) in state.rows.iter().enumerate() {
            if i > 0 {
                s.push(',');
            }
            let mut cols = vec![format!("{:.3}", r.t_ms), r.refreshes.to_string(), r.page_frames.to_string(), format!("{:.4}", to_ms(r.total)), format!("{:.4}", to_ms(r.sampler))];
            cols.extend(r.cats.iter().map(|c| format!("{:.4}", to_ms(*c))));
            cols.extend(r.spans.iter().map(|c| format!("{:.4}", to_ms(*c))));
            cols.extend(gpu[i].iter().map(|g| format!("{g:.4}")));
            s.push('[');
            s.push_str(&cols.join(","));
            s.push(']');
        }
        s.push_str("],\"threads\":[");
        let all: Vec<String> = state
            .threads
            .iter()
            .map(|t| format!("{{\"tid\":{},\"name\":{},\"cat\":{},\"ms\":{:.3}}}", t.tid, json_str(&t.name), json_str(CAT_NAMES[t.cat as usize]), to_ms(t.sum)))
            .collect();
        s.push_str(&all.join(","));
        s.push_str("]}\n");
        if let Err(e) = std::fs::write(path, s) {
            eprintln!("scriptc-host frame cpu: could not write {}: {e}", path.display());
        }
    }
    for t in &state.threads {
        // SAFETY: handles this module opened.
        unsafe { CloseHandle(t.handle) };
    }
}

/// The window's composite pass timed by timestamp queries (the page's thread: [`composite_begin`]).
pub mod composite {
    use gpu_stream_wgpu::wgpu;
    use std::cell::RefCell;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicU8, Ordering};

    const SLOTS: usize = 8;
    const FREE: u8 = 0;
    const MAPPING: u8 = 1;
    const READY: u8 = 2;

    struct Slot {
        readback: wgpu::Buffer,
        state: Arc<AtomicU8>,
        tag: u64,
    }

    struct Timer {
        set: wgpu::QuerySet,
        resolve: wgpu::Buffer,
        slots: Vec<Slot>,
        period_ns: f64,
    }

    thread_local! {
        /// None until the first composite asks; Some(None) when timing is off or unavailable.
        static TIMER: RefCell<Option<Option<Timer>>> = const { RefCell::new(None) };
    }

    fn collect(t: &mut Timer) {
        for slot in &mut t.slots {
            if slot.state.load(Ordering::Acquire) != READY {
                continue;
            }
            let stamps: Vec<u64> = slot
                .readback
                .slice(..16)
                .get_mapped_range()
                .map(|view| view.chunks_exact(8).map(|c| u64::from_le_bytes(c.try_into().unwrap())).collect())
                .unwrap_or_default();
            slot.readback.unmap();
            if stamps.len() == 2 && stamps[0] != 0 && stamps[1] >= stamps[0] {
                super::record_gpu("composite", slot.tag, (stamps[1] - stamps[0]) as f64 * t.period_ns / 1e6);
            }
            slot.state.store(FREE, Ordering::Release);
        }
    }

    /// The timestamp writes for this composite's pass (its query set and first index) and the slot, or None (off,
    /// no TIMESTAMP_QUERY, or every slot still waiting for its readback).
    pub fn begin(device: &wgpu::Device, queue: &wgpu::Queue) -> Option<(wgpu::QuerySet, u32, usize)> {
        if !super::on() || !super::GPU_ON.load(Ordering::Relaxed) {
            return None;
        }
        TIMER.with(|t| {
            let mut t = t.borrow_mut();
            let timer = t
                .get_or_insert_with(|| {
                    if !device.features().contains(wgpu::Features::TIMESTAMP_QUERY) {
                        return None;
                    }
                    let count = SLOTS as u32 * 2;
                    let set = device.create_query_set(&wgpu::QuerySetDescriptor { label: Some("frame cpu composite timing"), ty: wgpu::QueryType::Timestamp, count });
                    let resolve = device.create_buffer(&wgpu::BufferDescriptor {
                        label: Some("frame cpu composite resolve"),
                        size: SLOTS as u64 * wgpu::QUERY_RESOLVE_BUFFER_ALIGNMENT,
                        usage: wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC,
                        mapped_at_creation: false,
                    });
                    let slots = (0..SLOTS)
                        .map(|_| Slot {
                            readback: device.create_buffer(&wgpu::BufferDescriptor {
                                label: Some("frame cpu composite readback"),
                                size: 16,
                                usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST,
                                mapped_at_creation: false,
                            }),
                            state: Arc::new(AtomicU8::new(FREE)),
                            tag: 0,
                        })
                        .collect();
                    Some(Timer { set, resolve, slots, period_ns: f64::from(queue.get_timestamp_period()) })
                })
                .as_mut()?;
            collect(timer);
            let slot = timer.slots.iter().position(|s| s.state.load(Ordering::Acquire) == FREE)?;
            timer.slots[slot].tag = super::tag();
            Some((timer.set.clone(), slot as u32 * 2, slot))
        })
    }

    /// The pass's two timestamps resolved and copied toward the slot's readback (before the submit).
    pub fn resolve(encoder: &mut wgpu::CommandEncoder, slot: usize) {
        TIMER.with(|t| {
            if let Some(Some(timer)) = t.borrow().as_ref() {
                // Each slot's pair resolved at its own aligned offset (QUERY_RESOLVE_BUFFER_ALIGNMENT).
                let base = slot as u32 * 2;
                let at = slot as u64 * wgpu::QUERY_RESOLVE_BUFFER_ALIGNMENT;
                encoder.resolve_query_set(&timer.set, base..base + 2, &timer.resolve, at);
                encoder.copy_buffer_to_buffer(&timer.resolve, at, &timer.slots[slot].readback, 0, 16);
            }
        });
    }

    /// After the submit: the slot's readback mapped once the GPU is done (read at a later [`begin`]).
    pub fn submitted(slot: usize) {
        TIMER.with(|t| {
            if let Some(Some(timer)) = t.borrow().as_ref() {
                let state = timer.slots[slot].state.clone();
                state.store(MAPPING, Ordering::Release);
                timer.slots[slot].readback.slice(..16).map_async(wgpu::MapMode::Read, move |r| {
                    state.store(if r.is_ok() { READY } else { FREE }, Ordering::Release);
                });
            }
        });
    }
}
