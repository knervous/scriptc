//! `scriptc:gpu-stream`: a page program's WebGPU calls, encoded as a word stream in its own typed arrays (the stream
//! format, gpu-stream-format), executed on the host's device by gpu-stream-wgpu's executor.
//!
//! - **Addresses.** The encoder keeps its tables (tickets, limits, the lost word and message, the layout) in a span it
//!   holds and names them, and each ticket's result region, by 32-bit addresses (`addressOf`), as a wasm encoder names
//!   its memory. A native program's arrays live at 64-bit addresses, so the host gives out addresses in a space of its
//!   own: each span the program hands to `addressOf` is held (its storage, `values::bytes_storage`, kept alive by a
//!   retained ref) and placed at a base there; `base + offset` inside it is that byte of the program's array. The
//!   executor's link ([`PageLink`]) resolves those addresses and writes a ticket's result, status and state, the
//!   limits and the lost word into the program's arrays in place, as the web executor writes the piece's memory.
//! - **Life of a span.** The tables' span lives as long as the stream. A ticket's result region is let go when its
//!   ticket settles (the encoder names a fresh one for each ticket).
//! - **attach(canvas, layout)** makes the executor once per page: on the window's device when there is a window, else
//!   on a headless device of its own (false without a GPU adapter). The surface ops draw into an executor-owned scene
//!   texture of the canvas's drawing-buffer size. Each frame it presents is converted for the document's painter
//!   ([`canvas_texture`]), which draws it in the canvas's own place in paint order.
//! - **flush(words, count, staging, stagingBytes)** runs the words in the program's own arrays, without a copy.
//! - **ticket(t)** is a promise the loop settles ([`poll`], each turn) with the ticket's status once the executor has
//!   completed it.
//!
//! - **The GPU thread** (SCRIPTC_HOST_PAGE_GPU_THREAD=1, on a window's device): the executor runs on a thread of its
//!   own, as a browser's GPU process runs a page's WebGPU calls ([`GpuThread`]). A flush copies the words and staging
//!   into a bounded queue ([`GPU_QUEUE`] streams deep: a page that records faster than the thread executes waits for
//!   room) and returns. The stream's DRAW_ELEMENT_IMAGEs read the document, which is this thread's: the flush makes
//!   each element's Vello scene here (blitz-ui `element_scene`) and hands them over with the words, and the thread
//!   renders them (`render_element_scenes`). The thread polls the device itself, completes tickets through the link
//!   (their state words are atomics the loop reads) and wakes the loop, and publishes each frame its PRESENT finished
//!   ([`SCENE_BUFFERS`] scene textures, so the document's painter converts a finished one while the next is drawn). The
//!   document shows the newest published frame: SCRIPTC_HOST_PAGE_GPU_WAIT_MS (0 by default) waits that long at the
//!   canvas's composite for the streams flushed so far to have run.
//!
//! One stream per page, as the web host's: a second attach throws.

use std::cell::RefCell;
use std::collections::{BTreeMap, HashMap};
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, SyncSender};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use blitz_dom::NodeId;
use gpu_stream_wgpu::{wgpu, CoreLink, Executor, SceneFrame, MESSAGE_BYTES, TICKET_DONE, TICKET_FAILED};

use crate::modules::Failure;
use crate::objects::{self, Value};
use crate::values;

// The element images' painter is blitz-ui's (Vello), which builds where the window does (window.rs). A host without
// one (Linux, or built without `window`) has no painter: its DRAW_ELEMENT_IMAGEs fail, as with no element.
#[cfg(all(feature = "window", any(target_os = "macos", target_os = "android", windows)))]
use blitz_ui::gpu_paint::{ElementScene, GpuUiPainter};
#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
type ElementScene = std::convert::Infallible;
#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
const NO_PAINTER: &str = "drawElementImageToTexture: this host has no element painter";

/// The first address given out (0 is "no region" to the encoder).
const FIRST: u64 = 0x100;
/// Space left between spans, so an overrun of one never lands in the next.
const GUARD: u64 = 64;

struct Span {
    len: u32,
    /// The program's storage (an address, so the space is Send).
    ptr: usize,
    /// The retained host value that keeps the storage alive.
    obj: u64,
}

/// The host's 32-bit address space over the program's spans, by base.
#[derive(Default)]
struct Space {
    spans: BTreeMap<u32, Span>,
}

impl Space {
    fn base_of(&self, ptr: usize, len: u32) -> Option<u32> {
        self.spans.iter().find(|(_, s)| s.ptr == ptr && s.len == len).map(|(b, _)| *b)
    }
    /// The lowest base with room for `len` bytes (first fit, 64-byte aligned, with a guard after each span).
    fn alloc(&self, len: u32) -> Option<u32> {
        let need = (u64::from(len.max(1)) + 63) & !63;
        let mut at = FIRST;
        for (&base, s) in &self.spans {
            if u64::from(base) >= at + need + GUARD {
                break;
            }
            at = ((u64::from(base) + u64::from(s.len) + 63) & !63) + GUARD;
        }
        (at + need <= u64::from(u32::MAX)).then_some(at as u32)
    }
    /// The program's byte at `addr`, when `n` bytes from there are inside one span.
    fn resolve(&self, addr: u32, n: usize) -> Option<*mut u8> {
        let (&base, s) = self.spans.range(..=addr).next_back()?;
        let off = (addr - base) as usize;
        (off.checked_add(n)? <= s.len as usize).then_some((s.ptr + off) as *mut u8)
    }
    fn span_at(&self, addr: u32) -> Option<u32> {
        let (&base, s) = self.spans.range(..=addr).next_back()?;
        ((addr - base) < s.len.max(1)).then_some(base)
    }
}

/// The executor's view of the encoder's tables: the layout's addresses, resolved through the space at each access.
struct PageLink {
    space: Arc<Mutex<Space>>,
    tickets: u32,
    ticket_count: u32,
    limits: u32,
    limit_count: u32,
    lost: u32,
    lost_message: u32,
    lost_message_bytes: u32,
    /// A ticket completed or the stream was lost since the GPU thread last looked: the page's loop is woken.
    changed: AtomicBool,
}

impl PageLink {
    fn word(&self, addr: u32) -> Option<&AtomicU32> {
        let p = self.space.lock().unwrap().resolve(addr, 4)?;
        // SAFETY: four bytes of a span the space holds alive (its storage is retained), aligned (checked).
        (p as usize % 4 == 0).then(|| unsafe { &*(p as *const AtomicU32) })
    }
    fn write(&self, addr: u32, bytes: &[u8]) -> bool {
        let Some(p) = self.space.lock().unwrap().resolve(addr, bytes.len()) else { return false };
        // SAFETY: inside a span the space holds alive (checked by resolve).
        unsafe { std::ptr::copy_nonoverlapping(bytes.as_ptr(), p, bytes.len()) };
        true
    }
    fn slot(&self, t: u32) -> Option<u32> {
        (t < self.ticket_count).then(|| self.tickets + t * 16)
    }
    fn state(&self, t: u32) -> u32 {
        self.slot(t).and_then(|s| self.word(s)).map_or(0, |w| w.load(Ordering::SeqCst))
    }
    fn write_limits(&self, limits: &[f64]) {
        for (k, v) in limits.iter().enumerate().take(self.limit_count as usize) {
            self.write(self.limits + 8 * k as u32, &v.to_le_bytes());
        }
    }
}

impl CoreLink for PageLink {
    fn ticket_cap(&self, t: u32) -> usize {
        self.slot(t).and_then(|s| self.word(s + 12)).map_or(0, |w| w.load(Ordering::Relaxed) as usize)
    }
    fn complete(&self, t: u32, status: u32, data: &[u8]) {
        // As a browser executor completes one: the data in the ticket's region, the status, the length (over the
        // capacity word), then the state.
        let Some(slot) = self.slot(t) else { return };
        let data_at = self.word(slot + 8).map_or(0, |w| w.load(Ordering::Relaxed));
        let n = if data_at == 0 { 0 } else { data.len().min(self.ticket_cap(t)) };
        if n > 0 && !self.write(data_at, &data[..n]) {
            return;
        }
        if let (Some(status_word), Some(len), Some(state)) = (self.word(slot + 4), self.word(slot + 12), self.word(slot)) {
            status_word.store(status, Ordering::Relaxed);
            len.store(n as u32, Ordering::Relaxed);
            state.store(if status == 0 { TICKET_DONE } else { TICKET_FAILED }, Ordering::SeqCst);
            self.changed.store(true, Ordering::Release);
        }
    }
    fn is_lost(&self) -> bool {
        self.word(self.lost).is_some_and(|w| w.load(Ordering::SeqCst) != 0)
    }
    fn mark_lost(&self, message: &[u8]) {
        if self.is_lost() {
            return;
        }
        let n = message.len().min(self.lost_message_bytes as usize).min(MESSAGE_BYTES);
        self.write(self.lost_message, &message[..n]);
        if let Some(w) = self.word(self.lost) {
            w.store(1, Ordering::SeqCst);
        }
        self.changed.store(true, Ordering::Release);
    }
}

/// Streams the GPU thread may hold before a flush waits for room. A frame flushes several (at each submit, at
/// `onSubmittedWorkDone`, at its present), so this is not what bounds the lag: [`FRAMES_AHEAD`] is.
const GPU_QUEUE: usize = 8;
/// Frames (streams with a PRESENT) handed over and not yet run when the next frame's PRESENT is handed over: that flush
/// waits for room. One: the page records frame N+1 while the GPU thread runs frame N.
const FRAMES_AHEAD: u64 = 1;
/// The longest a frame's flush waits for room before it is handed over anyway (a GPU thread stuck in one stream).
const FRAME_WAIT: Duration = Duration::from_millis(250);
/// Scene textures the GPU thread's executor keeps: at least the frames ahead plus two, so the frame the window
/// converts (the newest published) is not drawn into again before it has been converted.
const SCENE_BUFFERS: usize = 3;
const _: () = assert!(SCENE_BUFFERS as u64 >= FRAMES_AHEAD + 2);
/// A waited-on ticket's message when the GPU thread has ended (it panicked).
const THREAD_ENDED: &[u8] = b"executor: the page GPU thread ended";
/// How often the GPU thread polls the device while work waits on it.
const POLL_EVERY: Duration = Duration::from_millis(1);
/// A stream's copy kept for the next flush only up to this size (a load's large staging is let go).
const SPARE_BYTES: usize = 16 << 20;

/// SCRIPTC_HOST_PAGE_GPU_THREAD=1: the stream's executor on a GPU thread of its own (off by default).
fn thread_on() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| std::env::var("SCRIPTC_HOST_PAGE_GPU_THREAD").as_deref() == Ok("1"))
}

/// SCRIPTC_HOST_PAGE_GPU_WAIT_MS: how long the canvas's composite waits for the streams flushed so far (0 by default:
/// the newest frame published).
fn wait_ms() -> u64 {
    static MS: std::sync::OnceLock<u64> = std::sync::OnceLock::new();
    *MS.get_or_init(|| std::env::var("SCRIPTC_HOST_PAGE_GPU_WAIT_MS").ok().and_then(|v| v.parse().ok()).unwrap_or(0))
}

/// The executor: in the call, or on a GPU thread of its own.
enum Exec {
    Here(Box<Executor>),
    Thread(GpuThread),
}

/// An element image's scene for the GPU thread, or why the element has none (the stream fails there, as in the call).
type ElementScenes = HashMap<u32, Result<ElementScene, String>>;

/// What the GPU thread is handed, in order.
enum Job {
    /// `presents`: the stream's PRESENTs (the frames it ends).
    Flush { words: Vec<u32>, staging: Vec<u8>, elements: ElementScenes, presents: u64 },
    Resize(u32, u32),
}

/// What the GPU thread publishes for the page's thread.
#[derive(Default)]
struct Shared {
    /// The frame its last PRESENT finished.
    scene: Mutex<Option<SceneFrame>>,
    /// Jobs run so far (`GpuThread::sent` counts those handed over), and its signal.
    executed: Mutex<u64>,
    executed_signal: Condvar,
    /// PRESENTs run so far (`GpuThread::presents` counts those handed over).
    presents: AtomicU64,
    /// The newest published frame converted for the document's painter (the thread's [`Blit`] target) and its PRESENT
    /// count, set with `scene` (converted first): the page's thread paints it without converting.
    converted: Mutex<Option<(wgpu::Texture, u64)>>,
}

/// The page's end of the GPU thread.
struct GpuThread {
    jobs: SyncSender<Job>,
    /// Copies the thread is done with, filled again by the next flush.
    spare: Receiver<(Vec<u32>, Vec<u8>)>,
    shared: Arc<Shared>,
    device: wgpu::Device,
    queue: wgpu::Queue,
    /// The device's largest texture side: what an element's scene records.
    extent: u32,
    sent: u64,
    presents: u64,
    /// The thread is gone (it panicked): the stream is lost.
    gone: bool,
    link: Arc<PageLink>,
    handle: std::thread::JoinHandle<()>,
}

impl GpuThread {
    /// The executor made on a thread of its own on the window's device; answers it and the device's limits.
    fn spawn(link: Arc<PageLink>, device: wgpu::Device, queue: wgpu::Queue, width: u32, height: u32) -> Result<(GpuThread, Vec<f64>), String> {
        let (jobs, receive) = std::sync::mpsc::sync_channel::<Job>(GPU_QUEUE);
        let (spare_back, spare) = std::sync::mpsc::channel();
        let (ready, readied) = std::sync::mpsc::sync_channel(1);
        let shared = Arc::new(Shared::default());
        let thread_shared = shared.clone();
        let (d, q) = (device.clone(), queue.clone());
        let page_link = link.clone();
        let handle = std::thread::Builder::new()
            .name("page gpu-stream executor".into())
            .spawn(move || {
                let dyn_link: Arc<dyn CoreLink> = link.clone();
                let mut exec = Executor::from_device(d.clone(), q.clone(), dyn_link);
                exec.set_scene_buffers(SCENE_BUFFERS);
                exec.set_scene(width, height);
                let scenes: Rc<RefCell<ElementScenes>> = Rc::new(RefCell::new(HashMap::new()));
                exec.set_element_painter(thread_painter(d, q, scenes.clone()));
                let _ = ready.send(exec.device_limits());
                gpu_thread(exec, link, thread_shared, scenes, receive, spare_back);
            })
            .map_err(|e| format!("page GPU thread: {e}"))?;
        let limits = readied.recv().map_err(|_| "page GPU thread ended at its start".to_string())?;
        let extent = device.limits().max_texture_dimension_2d;
        Ok((GpuThread { jobs, spare, shared, device, queue, extent, sent: 0, presents: 0, gone: false, link: page_link, handle }, limits))
    }

    fn send(&mut self, job: Job) {
        if self.gone {
            return;
        }
        if self.jobs.send(job).is_err() {
            self.thread_ended();
        } else {
            self.sent += 1;
        }
    }

    /// Whether the thread has ended (it panicked; it runs for the stream's life otherwise): the stream is then lost,
    /// as an executor's failure leaves it, so the encoder refuses from now on.
    fn ended(&mut self) -> bool {
        if !self.gone && self.handle.is_finished() {
            self.thread_ended();
        }
        self.gone
    }

    fn thread_ended(&mut self) {
        self.gone = true;
        self.link.mark_lost(THREAD_ENDED);
    }

    /// A frame's flush waits while FRAMES_AHEAD frames handed over have not run (at most FRAME_WAIT).
    fn await_frame_room(&mut self) {
        let deadline = Instant::now() + FRAME_WAIT;
        let mut executed = self.shared.executed.lock().unwrap_or_else(|e| e.into_inner());
        while self.presents.saturating_sub(self.shared.presents.load(Ordering::Acquire)) >= FRAMES_AHEAD && !self.gone {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                break;
            }
            executed = self.shared.executed_signal.wait_timeout(executed, left.min(POLL_EVERY * 4)).unwrap_or_else(|e| e.into_inner()).0;
            if self.handle.is_finished() {
                drop(executed);
                self.thread_ended();
                return;
            }
        }
    }

    /// Waits up to `ms` for every stream handed over so far to have run.
    fn await_streams(&self, ms: u64) {
        let deadline = Instant::now() + Duration::from_millis(ms);
        let mut executed = self.shared.executed.lock().unwrap_or_else(|e| e.into_inner());
        while *executed < self.sent && !self.gone {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                break;
            }
            executed = self.shared.executed_signal.wait_timeout(executed, left).unwrap_or_else(|e| e.into_inner()).0;
        }
    }
}

/// The GPU thread's element painter: renders the scenes each flush made from the document ([`element_scenes`]).
#[cfg(all(feature = "window", any(target_os = "macos", target_os = "android", windows)))]
fn thread_painter(d: wgpu::Device, q: wgpu::Queue, scenes: Rc<RefCell<ElementScenes>>) -> gpu_stream_wgpu::ElementPainter {
    let mut painter: Option<GpuUiPainter> = None;
    Box::new(move |run| {
        let map = scenes.borrow();
        let mut items = Vec::with_capacity(run.len());
        for (element, texture) in run {
            match map.get(element) {
                Some(Ok(scene)) => items.push((scene, texture)),
                Some(Err(e)) => return Err(e.clone()),
                None => return Err(format!("drawElementImageToTexture: no element {element}")),
            }
        }
        if painter.is_none() {
            painter = Some(GpuUiPainter::new(&d, &q)?);
        }
        let painter = painter.as_mut().unwrap();
        let started = Instant::now();
        // SCRIPTC_HOST_FRAME_CPU: Vello's GPU time for these renders, as element images'.
        let _gpu = blitz_ui::gpu_time::label("elements");
        let r = painter.render_element_scenes(&items);
        element_profile(painter, started.elapsed());
        r
    })
}

#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
fn thread_painter(_: wgpu::Device, _: wgpu::Queue, _: Rc<RefCell<ElementScenes>>) -> gpu_stream_wgpu::ElementPainter {
    Box::new(|_| Err(NO_PAINTER.into()))
}

/// The GPU thread: each job in order, the device polled after each and every POLL_EVERY while work waits on it, the
/// newest finished frame published, and the page's loop woken when a waited-on ticket may have completed.
fn gpu_thread(mut exec: Executor, link: Arc<PageLink>, shared: Arc<Shared>, scenes: Rc<RefCell<ElementScenes>>, jobs: Receiver<Job>, spare: Sender<(Vec<u32>, Vec<u8>)>) {
    let mut published = 0u64;
    // The conversion for the document's painter, here where the frame was drawn: the page's thread's own submits cost
    // more while this thread keeps work in flight, and it has nothing to convert then. One target, as the page's
    // thread kept it: the queue orders this thread's conversion and the document's read, so a paint reads a whole
    // frame (at worst a newer one than the count it was given), and the window registers the target once.
    let mut blit: Option<Blit> = None;
    loop {
        let job = if exec.waiting() {
            match jobs.recv_timeout(POLL_EVERY) {
                Ok(job) => Some(job),
                Err(RecvTimeoutError::Timeout) => None,
                Err(RecvTimeoutError::Disconnected) => return,
            }
        } else {
            match jobs.recv() {
                Ok(job) => Some(job),
                Err(_) => return,
            }
        };
        let ran = job.is_some();
        let mut presents = 0;
        match job {
            Some(Job::Flush { words, staging, elements, presents: p }) => {
                *scenes.borrow_mut() = elements;
                // Run after a failure too, as the call runs it: the executor settles the stream's tickets (failed, the
                // stream being lost) where dropping it would leave their promises waiting for good.
                let _ = exec.execute(&words, &staging);
                scenes.borrow_mut().clear();
                presents = p;
                if staging.capacity() <= SPARE_BYTES && words.capacity() * 4 <= SPARE_BYTES {
                    let _ = spare.send((words, staging));
                }
            }
            Some(Job::Resize(w, h)) => exec.resize_surface(w, h),
            None => {}
        }
        exec.poll();
        // Published only as a PRESENT finished it: the scene before the first PRESENT, or after a resize before the
        // next, is a texture still being drawn.
        let mut new_frame = false;
        if let Some(frame) = exec.scene().filter(|f| f.presented != 0 && f.presented != published) {
            published = frame.presented;
            let (device, queue) = (exec.device().clone(), exec.queue().clone());
            let b = blit.get_or_insert_with(|| Blit::new(&device, frame.width, frame.height));
            b.convert(&device, &queue, &frame);
            *shared.converted.lock().unwrap_or_else(|e| e.into_inner()) = Some((b.target.clone(), frame.presented));
            *shared.scene.lock().unwrap_or_else(|e| e.into_inner()) = Some(frame);
            new_frame = true;
        }
        if ran {
            shared.presents.fetch_add(presents, Ordering::Release);
            *shared.executed.lock().unwrap_or_else(|e| e.into_inner()) += 1;
            shared.executed_signal.notify_all();
        }
        // A ticket completed (or the stream was lost), or a frame is there to composite: the page's loop looks at once.
        if link.changed.swap(false, Ordering::AcqRel) || new_frame {
            crate::window::wake();
        }
    }
}

impl Exec {
    fn resize(&mut self, w: u32, h: u32) {
        match self {
            Exec::Here(exec) => exec.resize_surface(w, h),
            Exec::Thread(t) => t.send(Job::Resize(w, h)),
        }
    }
    fn scene(&self) -> Option<SceneFrame> {
        match self {
            Exec::Here(exec) => exec.scene(),
            Exec::Thread(t) => {
                if wait_ms() > 0 {
                    t.await_streams(wait_ms());
                }
                t.shared.scene.lock().unwrap_or_else(|e| e.into_inner()).clone()
            }
        }
    }
    fn device_queue(&self) -> (wgpu::Device, wgpu::Queue) {
        match self {
            Exec::Here(exec) => (exec.device().clone(), exec.queue().clone()),
            Exec::Thread(t) => (t.device.clone(), t.queue.clone()),
        }
    }
    /// The device polled where the executor runs here (on its own thread, the thread polls).
    fn poll(&self) {
        if let Exec::Here(exec) = self {
            exec.poll();
        }
    }
    /// Runs the program's words against its staging: here in the call, or copied for the GPU thread with the scenes of
    /// the elements its DRAW_ELEMENT_IMAGEs name.
    fn execute(&mut self, words: &[u32], staging: &[u8]) {
        match self {
            Exec::Here(exec) => {
                // A failed stream marked the encoder lost (its lost word): the encoder sees it, as on the web.
                let _ = exec.execute(words, staging);
            }
            Exec::Thread(t) => {
                let presents = count_op(words, gpu_stream_wgpu::op::PRESENT);
                if presents > 0 {
                    t.await_frame_room();
                }
                let elements = element_scenes(words, t.extent);
                let (mut w, mut st) = t.spare.try_recv().unwrap_or_default();
                w.clear();
                w.extend_from_slice(words);
                st.clear();
                st.extend_from_slice(staging);
                t.send(Job::Flush { words: w, staging: st, elements, presents });
                t.presents += presents;
            }
        }
    }
}

/// How many of a stream's ops are `op` (the stream's framing: each op, its argument count, its arguments).
fn count_op(words: &[u32], op: u32) -> u64 {
    let (mut i, mut n) = (0usize, 0u64);
    while i + 1 < words.len() {
        if words[i] == op {
            n += 1;
        }
        i += 2 + words[i + 1] as usize;
    }
    n
}

/// The scenes of the elements a stream's DRAW_ELEMENT_IMAGEs name (each once), made from the document as it stands:
/// the half of [`paint_element_images`] that reads it, for the GPU thread.
fn element_scenes(words: &[u32], extent: u32) -> ElementScenes {
    let mut ids: Vec<u32> = Vec::new();
    let mut i = 0usize;
    while i + 1 < words.len() {
        let (op, n) = (words[i], words[i + 1] as usize);
        if op == gpu_stream_wgpu::op::DRAW_ELEMENT_IMAGE && n >= 2 && let Some(&element) = words.get(i + 3) && !ids.contains(&element) {
            ids.push(element);
        }
        i += 2 + n;
    }
    let mut out = HashMap::new();
    if ids.is_empty() {
        return out;
    }
    let nodes: Vec<(u32, Option<NodeId>)> = ELEMENTS.with(|e| {
        let e = e.borrow();
        ids.iter().map(|id| (*id, e.1.get(*id as usize).copied())).collect()
    });
    crate::dom::with_document_quiet(|doc| {
        crate::dom::resolve_doc(doc, "drawElementImageToTexture");
        let v = doc.viewport();
        let scale = v.hidpi_scale * v.zoom;
        for (id, node) in nodes {
            let scene = match node {
                None => Err(format!("drawElementImageToTexture: no element {id}")),
                Some(n) if doc.get_node(n).is_none() => Err(format!("drawElementImageToTexture: element {id} is not in the document")),
                Some(n) => element_scene(doc, n, scale, extent),
            };
            out.insert(id, scene);
        }
    });
    out
}

#[cfg(all(feature = "window", any(target_os = "macos", target_os = "android", windows)))]
fn element_scene(doc: &blitz_dom::BaseDocument, node: NodeId, scale: f32, extent: u32) -> Result<ElementScene, String> {
    Ok(blitz_ui::gpu_paint::element_scene(doc, node, scale, extent))
}

#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
fn element_scene(_: &blitz_dom::BaseDocument, _: NodeId, _: f32, _: u32) -> Result<ElementScene, String> {
    Err(NO_PAINTER.into())
}

struct Stream {
    exec: Exec,
    link: Arc<PageLink>,
    /// The tables' span (kept for the stream's life).
    tables: u32,
    canvas: Option<NodeId>,
    /// The scene's size (the canvas's drawing buffer when it was last composited).
    size: (u32, u32),
    /// The canvas's frame converted for the document's painter (canvas_texture).
    blit: Option<Blit>,
    /// Tickets the program waits on, with their promises (retained).
    waits: Vec<(u32, u64)>,
}

thread_local! {
    static SPACE: Arc<Mutex<Space>> = Arc::new(Mutex::new(Space::default()));
    static STREAM: RefCell<Option<Stream>> = const { RefCell::new(None) };
}

fn type_error(message: String) -> Failure {
    Failure::Message(message)
}

fn bytes_arg(args: &[Value], i: usize, what: &str) -> Result<(u64, *mut u8, usize), Failure> {
    match args.get(i) {
        Some(Value::Object(r)) => values::bytes_storage(*r)
            .map(|(p, n)| (*r, p, n))
            .ok_or_else(|| type_error(format!("scriptc:gpu-stream: {what} is not a typed array the program holds"))),
        _ => Err(type_error(format!("scriptc:gpu-stream: {what} is not a typed array"))),
    }
}

fn number_arg(args: &[Value], i: usize) -> f64 {
    match args.get(i) {
        Some(Value::Number(n)) => *n,
        _ => 0.0,
    }
}

/// A host module function of `scriptc:gpu-stream`.
pub fn call(name: &str, args: &[Value]) -> Result<Value, Failure> {
    match name {
        "addressOf" => {
            let (r, ptr, len) = bytes_arg(args, 0, "addressOf's argument")?;
            let len = u32::try_from(len).map_err(|_| type_error("scriptc:gpu-stream: a span over 4 GiB".into()))?;
            SPACE.with(|space| {
                let mut space = space.lock().unwrap();
                if let Some(base) = space.base_of(ptr as usize, len) {
                    return Ok(Value::Number(f64::from(base)));
                }
                let base = space.alloc(len).ok_or_else(|| type_error("scriptc:gpu-stream: the address space is full".into()))?;
                objects::retain(r);
                space.spans.insert(base, Span { len, ptr: ptr as usize, obj: r });
                Ok(Value::Number(f64::from(base)))
            })
        }
        "attach" => attach(args),
        // The element's id for the stream (DRAW_ELEMENT_IMAGE: drawElementImageToTexture's source).
        "elementId" => match args.first() {
            Some(Value::Object(r)) => objects::node_id(*r)
                .filter(|n| crate::dom::is_connected(*n))
                .map(|n| Value::Number(f64::from(element_id(n))))
                .ok_or_else(|| type_error("scriptc:gpu-stream: elementId's argument is not an element in the document".into())),
            _ => Err(type_error("scriptc:gpu-stream: elementId's argument is not an element".into())),
        },
        "flush" => {
            let (_, words, words_len) = bytes_arg(args, 0, "flush's words")?;
            let count = number_arg(args, 1) as usize;
            let (_, staging, staging_len) = bytes_arg(args, 2, "flush's staging")?;
            let staging_bytes = number_arg(args, 3) as usize;
            if count.checked_mul(4).is_none_or(|b| b > words_len) || staging_bytes > staging_len {
                return Err(type_error(format!("scriptc:gpu-stream: flush of {count} words or {staging_bytes} staging bytes past its arrays")));
            }
            STREAM.with(|s| {
                let mut s = s.borrow_mut();
                let stream = s.as_mut().ok_or_else(|| type_error("scriptc:gpu-stream: the stream ran before attach".into()))?;
                // The scene follows the canvas's drawing buffer before the stream acquires a texture: a page that
                // resized its canvas (Lite to its box) draws this frame at the new size.
                if let Some(canvas) = stream.canvas {
                    let size = canvas_size(canvas);
                    if size != stream.size {
                        stream.size = size;
                        stream.exec.resize(size.0, size.1);
                    }
                }
                // SAFETY: the program's own arrays, alive for the call, in bounds (checked above). The words are read
                // in place when aligned, else copied.
                let staging = unsafe { std::slice::from_raw_parts(staging as *const u8, staging_bytes) };
                if words as usize % 4 == 0 {
                    let words = unsafe { std::slice::from_raw_parts(words as *const u32, count) };
                    stream.exec.execute(words, staging);
                } else {
                    let bytes = unsafe { std::slice::from_raw_parts(words as *const u8, count * 4) };
                    let copied: Vec<u32> = bytes.chunks_exact(4).map(|c| u32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect();
                    stream.exec.execute(&copied, staging);
                }
                Ok(Value::Undefined)
            })
        }
        "ticket" => {
            let t = number_arg(args, 0) as u32;
            STREAM.with(|s| {
                let mut s = s.borrow_mut();
                let stream = s.as_mut().ok_or_else(|| type_error("scriptc:gpu-stream: the stream ran before attach".into()))?;
                let promise = values::new_promise();
                let Value::Object(r) = promise else { unreachable!() };
                objects::retain(r);
                stream.waits.push((t, r));
                Ok(promise)
            })
        }
        _ => Err(type_error(format!("scriptc:gpu-stream: '{name}' has no native implementation in the host island"))),
    }
}

fn attach(args: &[Value]) -> Result<Value, Failure> {
    if STREAM.with(|s| s.borrow().is_some()) {
        return Err(type_error("scriptc:gpu-stream: attach is once per page".into()));
    }
    let canvas = match args.first() {
        Some(Value::Object(r)) => objects::node_id(*r),
        _ => None,
    };
    let (_, layout, layout_len) = bytes_arg(args, 1, "attach's layout")?;
    if layout_len < 32 {
        return Err(type_error("scriptc:gpu-stream: the layout is 8 u32 words".into()));
    }
    // SAFETY: 32 bytes of the program's array (checked), read unaligned.
    let w = |k: usize| unsafe { std::ptr::read_unaligned((layout as *const u32).add(k)) };
    let space = SPACE.with(Arc::clone);
    let link = Arc::new(PageLink {
        space,
        tickets: w(0),
        ticket_count: w(1),
        limits: w(2),
        limit_count: w(3),
        lost: w(4),
        lost_message: w(5),
        lost_message_bytes: w(6),
        changed: AtomicBool::new(false),
    });
    let tables = link.space.lock().unwrap().span_at(link.tickets);
    let Some(tables) = tables else {
        return Err(type_error("scriptc:gpu-stream: the layout names tables outside every span addressOf gave".into()));
    };
    let (width, height) = canvas.map_or((300, 150), canvas_size);
    let shared_device = crate::window::shared_device();
    let exec = match shared_device {
        Some((device, queue, _, _)) if thread_on() => match GpuThread::spawn(link.clone(), device, queue, width, height) {
            Ok((thread, limits)) => {
                link.write_limits(&limits);
                Exec::Thread(thread)
            }
            Err(e) => return Err(type_error(format!("scriptc:gpu-stream: {e}"))),
        },
        shared_device => {
            let dyn_link: Arc<dyn CoreLink> = link.clone();
            let exec = match shared_device {
                Some((device, queue, _, _)) => Executor::from_device(device, queue, dyn_link),
                None => match Executor::headless(dyn_link) {
                    Ok(exec) => exec,
                    Err(_) => return Ok(crate::modules::resolved(Value::Bool(false))),
                },
            };
            let mut exec = exec;
            let (device, queue) = (exec.device().clone(), exec.queue().clone());
            exec.set_element_painter(Box::new(move |run| paint_element_images(&device, &queue, run)));
            exec.set_scene(width, height);
            link.write_limits(&exec.device_limits());
            Exec::Here(Box::new(exec))
        }
    };
    STREAM.with(|s| *s.borrow_mut() = Some(Stream { exec, link, tables, canvas, size: (width, height), blit: None, waits: Vec::new() }));
    Ok(crate::modules::resolved(Value::Bool(true)))
}

/// The stream's id for an element (u32 stream words; the host's node ids are wider): given out once per node.
fn element_id(node: NodeId) -> u32 {
    ELEMENTS.with(|e| {
        let mut e = e.borrow_mut();
        if let Some(id) = e.0.get(&node) {
            return *id;
        }
        let id = e.1.len() as u32;
        e.1.push(node);
        e.0.insert(node, id);
        id
    })
}

thread_local! {
    /// Elements by stream id, and their ids.
    static ELEMENTS: RefCell<(std::collections::HashMap<NodeId, u32>, Vec<NodeId>)> = RefCell::new((std::collections::HashMap::new(), Vec::new()));
    /// The element images' painter (DRAW_ELEMENT_IMAGE), on the stream's device: Vello, apart from the window's.
    #[cfg(all(feature = "window", any(target_os = "macos", target_os = "android", windows)))]
    static ELEMENT_PAINTER: RefCell<Option<GpuUiPainter>> = const { RefCell::new(None) };
}

/// DRAW_ELEMENT_IMAGE's painter: a run of element images (each element's stream id and its texture), painted with one
/// style resolve. One alone is painted as before (blitz-ui `paint_element`); several share one Vello render
/// (`paint_elements`, an atlas). GPU_ELEMENT_PROFILE=1 prints, every 120 element images, where their time went.
#[cfg(all(feature = "window", any(target_os = "macos", target_os = "android", windows)))]
fn paint_element_images(device: &wgpu::Device, queue: &wgpu::Queue, run: &[(u32, wgpu::Texture)]) -> Result<(), String> {
    let nodes = ELEMENTS.with(|e| {
        let e = e.borrow();
        run.iter().map(|(element, _)| e.1.get(*element as usize).copied().ok_or_else(|| format!("drawElementImageToTexture: no element {element}"))).collect::<Result<Vec<_>, _>>()
    })?;
    ELEMENT_PAINTER.with(|p| {
        let mut p = p.borrow_mut();
        if p.is_none() {
            *p = Some(GpuUiPainter::new(device, queue)?);
        }
        let painter = p.as_mut().unwrap();
        let started = std::time::Instant::now();
        let _gpu = blitz_ui::gpu_time::label("elements");
        let r = crate::dom::with_document_quiet(|doc| {
            crate::dom::resolve_doc(doc, "drawElementImageToTexture");
            if let Some((i, _)) = nodes.iter().enumerate().find(|(_, n)| doc.get_node(**n).is_none()) {
                return Err(format!("drawElementImageToTexture: element {} is not in the document", run[i].0));
            }
            let v = doc.viewport();
            let scale = v.hidpi_scale * v.zoom;
            if run.len() == 1 {
                return painter.paint_element(doc, nodes[0], scale, &run[0].1);
            }
            let items: Vec<(NodeId, &wgpu::Texture)> = nodes.iter().zip(run).map(|(n, (_, t))| (*n, t)).collect();
            painter.paint_elements(doc, &items, scale)
        });
        element_profile(painter, started.elapsed());
        r
    })
}

#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
fn paint_element_images(_: &wgpu::Device, _: &wgpu::Queue, _: &[(u32, wgpu::Texture)]) -> Result<(), String> {
    Err(NO_PAINTER.into())
}

/// GPU_ELEMENT_PROFILE=1: every 120 element images, their count, the Vello renders they took, and the mean time per
/// image (all of it, then the scene encoding, the render and an atlas's copies) on stderr.
#[cfg(all(feature = "window", any(target_os = "macos", target_os = "android", windows)))]
fn element_profile(painter: &mut GpuUiPainter, took: std::time::Duration) {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    if !*ON.get_or_init(|| std::env::var_os("GPU_ELEMENT_PROFILE").is_some()) {
        return;
    }
    thread_local! { static TOTAL: std::cell::Cell<u64> = const { std::cell::Cell::new(0) }; }
    let total = TOTAL.with(|t| { t.set(t.get() + took.as_nanos() as u64); t.get() });
    let e = painter.elements;
    if e.elements >= 120 {
        let per = |ns: u64| ns as f64 / e.elements as f64 / 1e6;
        eprintln!("gpu-element: {} images in {} renders; per image {:.3} ms (scene {:.3}, render {:.3}, copy {:.3})",
            e.elements, e.renders, per(total), per(e.scene_ns), per(e.render_ns), per(e.copy_ns));
        painter.elements = Default::default();
        TOTAL.with(|t| t.set(0));
    }
}

/// A canvas's drawing-buffer size: its width and height attributes (300x150 by default).
fn canvas_size(canvas: NodeId) -> (u32, u32) {
    let read = |name: &str, default: u32| match crate::dom::get(canvas, name) {
        Ok(Some(Value::Number(n))) if n >= 0.0 => n as u32,
        _ => default,
    };
    (read("width", 300).max(1), read("height", 150).max(1))
}

/// Whether a ticket is waited on (the loop keeps turning and polls the device).
pub fn pending() -> bool {
    STREAM.with(|s| s.borrow().as_ref().is_some_and(|s| !s.waits.is_empty()))
}

/// One turn's look at the device: completed tickets settle their promises, and their result regions are let go.
pub fn poll() {
    let settled: Vec<(u64, u32)> = STREAM.with(|s| {
        let mut s = s.borrow_mut();
        let Some(stream) = s.as_mut() else { return Vec::new() };
        if stream.waits.is_empty() {
            return Vec::new();
        }
        stream.exec.poll();
        let link = stream.link.clone();
        if let Exec::Thread(t) = &mut stream.exec
            && t.ended()
        {
            for &(t, _) in &stream.waits {
                if !matches!(link.state(t), TICKET_DONE | TICKET_FAILED) {
                    link.complete(t, 1, &THREAD_ENDED[..THREAD_ENDED.len().min(link.ticket_cap(t))]);
                }
            }
        }
        let tables = stream.tables;
        let mut settled = Vec::new();
        stream.waits.retain(|&(t, promise)| {
            let state = link.state(t);
            if state != TICKET_DONE && state != TICKET_FAILED {
                return true;
            }
            let status = link.slot(t).and_then(|slot| link.word(slot + 4)).map_or(1, |w| w.load(Ordering::Relaxed));
            // The ticket's result region is the program's again (it is named afresh for the next ticket).
            if let Some(data_at) = link.slot(t).and_then(|slot| link.word(slot + 8)).map(|w| w.load(Ordering::Relaxed)) {
                let mut space = link.space.lock().unwrap();
                if data_at != 0 && let Some(base) = space.span_at(data_at) && base != tables {
                    if let Some(span) = space.spans.remove(&base) {
                        drop(space);
                        objects::release(span.obj);
                    }
                }
            }
            settled.push((promise, status));
            false
        });
        settled
    });
    for (promise, status) in settled {
        values::settle(promise, false, &Value::Number(f64::from(status)));
        objects::release(promise);
    }
}

/// The conversion of the canvas's frame for the document's painter: Vello draws an embedder's texture only as
/// `Rgba8Unorm` with straight alpha, and the page's frame is in its own format (`bgra8unorm` for Babylon Lite) and alpha mode.
pub(crate) struct Blit {
    layout: wgpu::BindGroupLayout,
    /// By alpha mode: 0 opaque (alpha 1), 1 premultiplied (divided out), 2 straight (as is).
    pipelines: [Option<wgpu::RenderPipeline>; 3],
    target: wgpu::Texture,
    /// The frame (its PRESENT count) last converted.
    converted: Option<u64>,
}

const BLIT_WGSL: &str = "
@group(0) @binding(0) var src: texture_2d<f32>;
struct V { @builtin(position) p: vec4<f32> };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
    var o: V;
    let x = f32((i << 1u) & 2u);
    let y = f32(i & 2u);
    o.p = vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
    return o;
}
@fragment fn opaque(v: V) -> @location(0) vec4<f32> {
    let c = textureLoad(src, vec2<i32>(v.p.xy), 0);
    return vec4<f32>(c.rgb, 1.0);
}
@fragment fn premultiplied(v: V) -> @location(0) vec4<f32> {
    let c = textureLoad(src, vec2<i32>(v.p.xy), 0);
    if (c.a <= 0.0) { return vec4<f32>(0.0); }
    return vec4<f32>(min(c.rgb / c.a, vec3<f32>(1.0)), c.a);
}
@fragment fn straight(v: V) -> @location(0) vec4<f32> {
    return textureLoad(src, vec2<i32>(v.p.xy), 0);
}
";

impl Blit {
    pub(crate) fn new(device: &wgpu::Device, width: u32, height: u32) -> Blit {
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("page canvas conversion"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: false }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
                count: None,
            }],
        });
        Blit { layout, pipelines: [None, None, None], target: Self::texture(device, width, height), converted: None }
    }

    fn texture(device: &wgpu::Device, width: u32, height: u32) -> wgpu::Texture {
        device.create_texture(&wgpu::TextureDescriptor {
            label: Some("page canvas for the document"),
            size: wgpu::Extent3d { width: width.max(1), height: height.max(1), depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC | wgpu::TextureUsages::TEXTURE_BINDING,
            view_formats: &[],
        })
    }

    fn pipeline(&mut self, device: &wgpu::Device, mode: usize) -> &wgpu::RenderPipeline {
        let layout = &self.layout;
        self.pipelines[mode].get_or_insert_with(|| {
            let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some("page canvas conversion"), source: wgpu::ShaderSource::Wgsl(BLIT_WGSL.into()) });
            let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(layout)], immediate_size: 0 });
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some("page canvas conversion"),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState { module: &module, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some(["opaque", "premultiplied", "straight"][mode]),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState { format: wgpu::TextureFormat::Rgba8Unorm, blend: None, write_mask: wgpu::ColorWrites::ALL })],
                }),
                primitive: wgpu::PrimitiveState::default(),
                depth_stencil: None,
                multisample: wgpu::MultisampleState::default(),
                multiview_mask: None,
                cache: None,
            })
        })
    }

    pub(crate) fn target(&self) -> &wgpu::Texture {
        &self.target
    }

    /// Converts `frame` into the target (remade at its size): one draw, submitted.
    fn convert(&mut self, device: &wgpu::Device, queue: &wgpu::Queue, frame: &SceneFrame) {
        let mode = match frame.alpha_mode {
            wgpu::CompositeAlphaMode::PreMultiplied => 1,
            wgpu::CompositeAlphaMode::PostMultiplied | wgpu::CompositeAlphaMode::Inherit => 2,
            _ => 0,
        };
        let mut encoder = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("page canvas conversion") });
        self.record(device, &mut encoder, &frame.texture, mode);
        queue.submit([encoder.finish()]);
        self.converted = Some(frame.presented);
    }

    /// Records the conversion of `texture` by alpha mode (`pipelines`).
    pub(crate) fn record(&mut self, device: &wgpu::Device, encoder: &mut wgpu::CommandEncoder, texture: &wgpu::Texture, mode: usize) {
        if (self.target.width(), self.target.height()) != (texture.width(), texture.height()) {
            self.target = Self::texture(device, texture.width(), texture.height());
        }
        let source = texture.create_view(&wgpu::TextureViewDescriptor::default());
        let target = self.target.create_view(&wgpu::TextureViewDescriptor::default());
        let group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &self.layout,
            entries: &[wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(&source) }],
        });
        let pipeline = self.pipeline(device, mode).clone();
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("page canvas conversion"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &target,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT), store: wgpu::StoreOp::Store },
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.draw(0..3, 0..1);
    }
}

/// The PRESENT count of the canvas's newest frame (none before one), without waiting or converting: the window
/// composites when it changed (a frame the GPU thread finished after the window's last look).
pub fn canvas_presented() -> Option<u64> {
    STREAM.with(|s| {
        let s = s.borrow();
        let stream = s.as_ref()?;
        stream.canvas?;
        match &stream.exec {
            Exec::Here(exec) => exec.scene().map(|f| f.presented),
            Exec::Thread(t) => t.shared.scene.lock().unwrap_or_else(|e| e.into_inner()).as_ref().map(|f| f.presented),
        }
    })
}

/// The page's GPU canvas for the document's painter, when it is shown and its stream has drawn a frame: the canvas,
/// its frame as straight-alpha `Rgba8Unorm` (converted when the stream presented since the last call; the same texture
/// until the canvas's drawing buffer changes size), and the PRESENT count of that frame. The window registers the
/// texture with its painter and draws it in the canvas's place in paint order (blitz-paint `set_canvas_image`). The
/// stream's scene follows the canvas's drawing buffer.
pub fn canvas_texture() -> Option<(NodeId, wgpu::Texture, u64)> {
    STREAM.with(|s| {
        let mut s = s.borrow_mut();
        let stream = s.as_mut()?;
        let canvas = stream.canvas?;
        if !crate::dom::canvas_shown(canvas) {
            return None;
        }
        let (buffer, _) = crate::dom::canvas_frame(canvas)?;
        if buffer != stream.size {
            stream.size = buffer;
            stream.exec.resize(buffer.0, buffer.1);
        }
        if let Exec::Thread(t) = &stream.exec {
            // Converted where it was drawn ([`gpu_thread`]).
            if wait_ms() > 0 {
                t.await_streams(wait_ms());
            }
            let (texture, presented) = t.shared.converted.lock().unwrap_or_else(|e| e.into_inner()).clone()?;
            return Some((canvas, texture, presented));
        }
        let frame = stream.exec.scene()?;
        let (device, queue) = stream.exec.device_queue();
        let blit = stream.blit.get_or_insert_with(|| Blit::new(&device, frame.width, frame.height));
        if blit.converted != Some(frame.presented) || (blit.target.width(), blit.target.height()) != (frame.width.max(1), frame.height.max(1)) {
            blit.convert(&device, &queue, &frame);
        }
        Some((canvas, blit.target.clone(), frame.presented))
    })
}
