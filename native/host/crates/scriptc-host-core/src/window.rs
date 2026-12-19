//! A real window on macOS (opt-in: SCRIPTC_HOST_WINDOW=1, or =<w>x<h> in points): an NSWindow whose content view is
//! backed by a CAMetalLayer, the GPU device made for that layer's surface, the document laid out and painted on the
//! CPU (blitz-paint on anyrender_vello_cpu) and composited over the program's GPU
//! scene, input dispatched into the document, and requestAnimationFrame paced by the display (CVDisplayLink).
//!
//! The program's event loop stays the owner: NSApplication never runs. The loop's sleep (timers::sleep, from io_poll)
//! drains AppKit events here (nextEventMatchingMask with the loop's deadline) and returns as soon as there is work:
//! input to dispatch, or a display refresh (the display link's thread posts an application-defined event, so the sleep
//! wakes on the vsync itself). The loop turn (timers::run_due -> [`turn`]) then dispatches the input, runs the frame
//! callbacks with the vsync's time, and composites and presents when anything may have changed.
//!
//! The executor draws the program's surface into a scene texture (the layer's scene) on this window's
//! device; the frame is: the scene (or white when the program never acquired one; in the attached canvas's box when
//! a layer's scene attach gave one, its drawing buffer sizing the scene), the document over it
//! (premultiplied alpha), presented. Closing the window (or `window.close()`) ends the page: its timers and frames are
//! dropped, so the program's loop ends. SCRIPTC_HOST_CAPTURE=<path.png> writes the last frame before `window.close()`
//! closes it; SCRIPTC_HOST_INJECT=click:<x>,<y>@<frame> posts a left click (an NSEvent down + up) at CSS px (x, y) (`ctrlclick:` holds Control)
//! when that many frames have been presented (a probe's synthetic click through the real input path); `key:<c>@<frame>`
//! and `resize:<w>x<h>@<frame>` likewise; `clicktext:<text>@<frame>` clicks the element showing that text (case-insensitive); `ldown:<x>,<y>`,
//! `move:<x>,<y>` (a drag while the button is down) and `lup:<x>,<y>`; `rdown:<x>,<y>` and `rup:<x>,<y>` (the right button); `wheel:<x>,<y>,<notches>` (positive: toward the user);
//! `chord:<mods>+<key>` (`chord:Cmd+z`, `chord:Shift+ArrowRight`); `key:` and `chord:` take named keys (`Backspace`, `F12`); `@<n>ms` instead of `@<frame>` fires after n milliseconds (a page that presents only when it changes never advances its frame count), counted from the window's opening or, with SCRIPTC_HOST_INJECT_FROM=<selector>, from the first frame in which an element matches the selector (a page's ready marker); `down:<c>@<frame>` and `up:<c>@<frame>` hold and release a key (a letter, a digit, or Escape/Tab/Space/Enter); `capture@<frame>` writes SCRIPTC_HOST_CAPTURE then, the window left open; `front@<frame>` and `back@<frame>` order the window before or behind every other app's, the focus left alone (what a covered window does). `reopen@<frame>` is a click on the app's Dock icon (Electron's app `activate`), `closebutton@<frame>` one on the window's close button. SCRIPTC_HOST_BACKGROUND=1 opens the window behind every other, without a Dock icon (a test beside someone's work), takes its frames from a 60 Hz host clock rather than the display's (SCRIPTC_HOST_FRAMES=display keeps the display's), and hands its injected input straight to the page rather than to AppKit's queue (`deliver`: whatever app is in front, the window gets it, and nothing is activated). SCRIPTC_HOST_FRAMES=timer draws sixty frames a second from that clock in any window, also a covered one; SCRIPTC_HOST_GPU_TIMES=1 prints the GPU time of the page's WebGPU passes per frame (web_gpu/times.rs). SCRIPTC_HOST_CANVAS_LAYER=0 has the document paint every WebGPU canvas (for comparing). SCRIPTC_HOST_TRACE=1 prints each frame's callback, paint and acquire times, and whether it presented. SCRIPTC_HOST_TRACE_PAINT=1|<selectors> prints, on the wall clock, the window's opening, each frame, each input and injection, and how many elements match each selector per frame (paint_trace.rs: startup and input latency against another runtime).

/// The window's composite, on every platform with a window: the program's scene opaque, the document over it
/// (premultiplied alpha), each a full-target triangle sampling its texture; and the PNG a capture writes.
#[cfg(all(feature = "window", any(target_os = "macos", target_os = "android", windows)))]
mod compose {
    use gpu_stream_wgpu::wgpu;

    pub struct Compositor {
        pub layout: wgpu::BindGroupLayout,
        pub opaque: wgpu::RenderPipeline,
        pub over: wgpu::RenderPipeline,
        /// The document as Vello paints it on the GPU: straight (unpremultiplied) alpha.
        #[cfg_attr(target_os = "android", allow(dead_code))]
        pub over_straight: wgpu::RenderPipeline,
        /// The scene upscaled with contrast-adaptive sharpening (`fs_sharp`), where it is drawn larger than it was
        /// rendered (a phone's performance mode renders at a fraction of the screen). None: <PREFIX>SHARPEN=0.
        #[cfg_attr(target_os = "macos", allow(dead_code))]
        pub scene_sharp: Option<wgpu::RenderPipeline>,
        pub sampler: wgpu::Sampler,
    }

    /// How hard the upscaled scene is sharpened, 0 (off) to 1: <PREFIX>SHARPEN, else 0.6.
    fn sharpness() -> f32 {
        crate::config::var("SHARPEN").ok().and_then(|v| v.parse::<f32>().ok()).map_or(0.6, |v| v.clamp(0.0, 1.0))
    }

    /// A contrast-adaptive sharpen of the bilinear upscale (after AMD FidelityFX CAS's idea, written here): the cross of
    /// neighbours one source texel away bounds how much the centre may be pushed from them, so edges sharpen and flat
    /// or already-contrasty areas do not ring. Gamma-space, as the scene arrives.
    fn sharp_source(sharpness: f32) -> String {
        // CAS's lobe: from 1/8 (soft) to 1/5 (hard), as a typed literal (naga refuses mix() over abstract floats).
        let divisor = 8.0 - 3.0 * sharpness;
        format!(
            "@group(0) @binding(0) var t: texture_2d<f32>;\n\
             @group(0) @binding(1) var s: sampler;\n\
             struct V {{ @builtin(position) p: vec4<f32>, @location(0) uv: vec2<f32> }};\n\
             @vertex fn vs(@builtin(vertex_index) i: u32) -> V {{\n\
               let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));\n\
               var o: V; o.p = vec4<f32>(uv * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0), 0.0, 1.0); o.uv = uv; return o;\n\
             }}\n\
             @fragment fn fs(v: V) -> @location(0) vec4<f32> {{\n\
               let texel = 1.0 / vec2<f32>(textureDimensions(t));\n\
               let c = textureSample(t, s, v.uv).rgb;\n\
               let n = textureSample(t, s, v.uv + vec2<f32>(0.0, -texel.y)).rgb;\n\
               let so = textureSample(t, s, v.uv + vec2<f32>(0.0, texel.y)).rgb;\n\
               let e = textureSample(t, s, v.uv + vec2<f32>(texel.x, 0.0)).rgb;\n\
               let w = textureSample(t, s, v.uv + vec2<f32>(-texel.x, 0.0)).rgb;\n\
               let mn = min(c, min(min(n, so), min(e, w)));\n\
               let mx = max(c, max(max(n, so), max(e, w)));\n\
               let amp = sqrt(clamp(min(mn, vec3<f32>(1.0) - mx) / max(mx, vec3<f32>(1e-4)), vec3<f32>(0.0), vec3<f32>(1.0)));\n\
               let k = -amp / {divisor:.4}f;\n\
               let o = (c + k * (n + so + e + w)) / (vec3<f32>(1.0) + 4.0 * k);\n\
               return vec4<f32>(clamp(o, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);\n\
             }}\n"
        )
    }

    pub fn compositor(device: &wgpu::Device, format: wgpu::TextureFormat) -> Compositor {
        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("scriptc-host composite"),
            source: wgpu::ShaderSource::Wgsl(
                "@group(0) @binding(0) var t: texture_2d<f32>;\n\
                 @group(0) @binding(1) var s: sampler;\n\
                 struct V { @builtin(position) p: vec4<f32>, @location(0) uv: vec2<f32> };\n\
                 @vertex fn vs(@builtin(vertex_index) i: u32) -> V {\n\
                   let uv = vec2<f32>(f32((i << 1u) & 2u), f32(i & 2u));\n\
                   var o: V; o.p = vec4<f32>(uv * vec2<f32>(2.0, -2.0) + vec2<f32>(-1.0, 1.0), 0.0, 1.0); o.uv = uv; return o;\n\
                 }\n\
                 @fragment fn fs(v: V) -> @location(0) vec4<f32> { return textureSample(t, s, v.uv); }\n"
                    .into(),
            ),
        });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: None,
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: true }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry { binding: 1, visibility: wgpu::ShaderStages::FRAGMENT, ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering), count: None },
            ],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(&layout)], ..Default::default() });
        let pipeline = |blend: Option<wgpu::BlendState>| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some("scriptc-host composite"),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState { module: &shader, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
                fragment: Some(wgpu::FragmentState {
                    module: &shader,
                    entry_point: Some("fs"),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState { format, blend, write_mask: wgpu::ColorWrites::ALL })],
                }),
                primitive: Default::default(),
                depth_stencil: None,
                multisample: Default::default(),
                multiview_mask: None,
                cache: None,
            })
        };
        let sharpness = sharpness();
        // Made under its own validation scope: a pipeline the driver or naga refuses is dropped (the plain composite
        // draws), not bound every frame (an invalid pipeline fails each submit: a black window).
        let scene_sharp = (sharpness > 0.0).then(|| device.push_error_scope(wgpu::ErrorFilter::Validation)).and_then(|scope| {
            let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
                label: Some("scriptc-host composite sharpen"),
                source: wgpu::ShaderSource::Wgsl(sharp_source(sharpness).into()),
            });
            let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some("scriptc-host composite sharpen"),
                layout: Some(&pipeline_layout),
                vertex: wgpu::VertexState { module: &module, entry_point: Some("vs"), compilation_options: Default::default(), buffers: &[] },
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some("fs"),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState { format, blend: None, write_mask: wgpu::ColorWrites::ALL })],
                }),
                primitive: Default::default(),
                depth_stencil: None,
                multisample: Default::default(),
                multiview_mask: None,
                cache: None,
            });
            match pollster::block_on(scope.pop()) {
                None => Some(pipeline),
                Some(e) => {
                    eprintln!("scriptc-host window: no sharpened upscale ({e})");
                    None
                }
            }
        });
        Compositor {
            scene_sharp,
            opaque: pipeline(None),
            over: pipeline(Some(wgpu::BlendState::PREMULTIPLIED_ALPHA_BLENDING)),
            over_straight: pipeline(Some(wgpu::BlendState::ALPHA_BLENDING)),
            layout,
            sampler: device.create_sampler(&wgpu::SamplerDescriptor { mag_filter: wgpu::FilterMode::Linear, min_filter: wgpu::FilterMode::Linear, ..Default::default() }),
        }
    }

    #[cfg_attr(target_os = "android", allow(dead_code))]
    pub fn write_png(path: &str, w: u32, h: u32, rgba: &[u8]) -> Result<(), String> {
        let file = std::fs::File::create(path).map_err(|e| e.to_string())?;
        let mut enc = png::Encoder::new(std::io::BufWriter::new(file), w, h);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        let mut writer = enc.write_header().map_err(|e| e.to_string())?;
        writer.write_image_data(rgba).map_err(|e| e.to_string())
    }

    /// The document's pixels (style, layout and paint; premultiplied RGBA8 at the window's pixels) when they may have
    /// changed since the last paint: `changed` (a mutation or a load, input, a resize, a capture), or a CSS animation
    /// or transition running. None keeps the last paint on the GPU: the document is
    /// painted on the CPU, a frame's largest cost when the page stands still under a moving scene.
    pub fn document_pixels(changed: bool, scale: f64, pw: u32, ph: u32) -> Option<Vec<u8>> {
        use anyrender::render_to_buffer;
        use anyrender_vello_cpu::VelloCpuImageRenderer;
        let now = crate::timers::now_ms() / 1000.0;
        let rgba = crate::dom::with_document_quiet(|doc| {
            if !changed && !doc.is_animating() {
                return None;
            }
            doc.resolve(now);
            Some(render_to_buffer::<VelloCpuImageRenderer, _>(|scene| blitz_paint::paint_scene(scene, doc, scale, pw, ph, 0, 0), pw, ph))
        });
        // What painting itself marked (layout's own reads) is in this paint.
        crate::dom::take_dirty();
        rgba
    }
}

#[cfg(all(feature = "window", target_os = "macos"))]
pub use mac::*;

/// Whether the window may drop the document painter's Vello pool after a long still stretch (macOS: `mac` "The
/// document painter's Vello pool"). Off: SCRIPTC_HOST_GPU_POOL_IDLE_RELEASE=0, the process argument
/// `--scriptw-gpu-pool-idle-release=0`, or an Electron app's `app.commandLine.appendSwitch("scriptw-gpu-pool-idle-release",
/// "0")` (electron-host).
static GPU_POOL_RELEASE_OFF: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// The app's own setting (electron-host's `app.commandLine.appendSwitch`): false turns the release off for good.
pub fn set_gpu_pool_idle_release(on: bool) {
    GPU_POOL_RELEASE_OFF.store(!on, std::sync::atomic::Ordering::Relaxed);
}

/// The process made content that lives on the GPU: a GPU device shared with the page or the program (WebGPU, a GPU
/// stream, a render thread's), a program scene or canvas layer, or an animation that ran for seconds without a
/// break. Once set it stays: such a page keeps every GPU resource, the document painter's pool too (a game paused in
/// a menu must not pay for it on resume).
static GPU_RESIDENT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Marks the process GPU-resident (`why` for SCRIPTC_HOST_TRACE_PAINT's `gpu-resident` line, once).
pub fn mark_gpu_resident(why: &str) {
    if !GPU_RESIDENT.swap(true, std::sync::atomic::Ordering::AcqRel) {
        crate::paint_trace::gpu_resident(why);
    }
}

/// Whether the process made content that lives on the GPU ([`mark_gpu_resident`]).
pub fn gpu_resident() -> bool {
    GPU_RESIDENT.load(std::sync::atomic::Ordering::Acquire)
}

/// The loop's wait while the window idles (macOS: `mac::idle_wait`); elsewhere there is no idle state.
#[cfg(not(all(feature = "window", target_os = "macos")))]
pub fn idle_wait(_wait_ms: f64) -> bool {
    false
}

/// A completion was posted to a loop's pool (modules.rs): the main thread's idle wait, if it is in one, ends.
#[cfg(not(all(feature = "window", target_os = "macos")))]
pub fn wake_if_idle() {}

// Android: libmatoya's window (window_android.rs).
#[cfg(all(feature = "window", target_os = "android"))]
#[path = "window_android.rs"]
mod android;
#[cfg(all(feature = "window", target_os = "android"))]
pub use android::*;

// Windows: a Win32 window (window_windows.rs).
#[cfg(all(feature = "window", windows))]
#[path = "window_windows.rs"]
mod win32;
#[cfg(all(feature = "window", windows))]
pub use win32::*;

/// navigator.wakeLock (page.rs): macOS keeps its own power policy for now (Android and Windows hold the display, in
/// their own modules), and a host built without the window has no display to hold.
#[cfg(not(all(feature = "window", any(target_os = "android", windows))))]
pub fn stay_awake(_on: bool) {}

/// Elsewhere a close is not asked about, and a window is not hidden: [`request_close`] closes, and `hide`/`show` change
/// nothing (macOS's are in `mac`).
#[cfg(not(all(feature = "window", target_os = "macos")))]
mod close_and_hide {
    pub fn close_now() {
        super::request_close();
    }
    pub fn hide() {}
    pub fn show() {}
    pub fn is_hidden() -> bool {
        false
    }
}
#[cfg(not(all(feature = "window", target_os = "macos")))]
pub use close_and_hide::*;

#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
mod none {
    pub fn ensure() {}
    /// No window: nothing to keep paced.
    pub fn frame_wait_ms() -> Option<f64> {
        None
    }
    pub fn is_open() -> bool {
        false
    }
    pub fn viewport() -> Option<(u32, u32, f32)> {
        None
    }
    #[cfg(feature = "gpu")]
    pub fn shared_device() -> Option<(gpu_stream_wgpu::wgpu::Device, gpu_stream_wgpu::wgpu::Queue, u32, u32)> {
        None
    }
    pub fn work_ready() -> bool {
        false
    }
    pub fn sleep(_ms: f64) {}
    #[allow(dead_code)]
    pub fn wake() {}
    pub fn init_main_waker() {}
    pub fn turn() -> bool {
        false
    }
    pub fn request_close() {}
    pub fn reload() {}
}
#[cfg(not(all(feature = "window", any(target_os = "macos", target_os = "android", windows))))]
pub use none::*;

#[cfg(all(feature = "window", target_os = "macos"))]
mod mac {
    use std::cell::{Cell, RefCell};
    use std::collections::VecDeque;
    use std::ffi::{CStr, c_char, c_void};
    use std::sync::Mutex;
    use std::sync::atomic::{AtomicBool, AtomicPtr, AtomicUsize, Ordering};
    use std::time::Instant;

    use gpu_stream_wgpu::wgpu;
    use objc2::runtime::AnyObject;
    use objc2::{class, msg_send};
    use objc2_foundation::{NSPoint, NSRect, NSSize, NSString};

    use crate::dom::{self, Input, Mods, PointerKind};
    use crate::timers;
    use super::compose::{Compositor, compositor, write_png};

    #[link(name = "AppKit", kind = "framework")]
    unsafe extern "C" {}

    #[link(name = "CoreVideo", kind = "framework")]
    unsafe extern "C" {
        fn CVDisplayLinkCreateWithActiveCGDisplays(out: *mut *mut c_void) -> i32;
        fn CVDisplayLinkSetOutputCallback(link: *mut c_void, callback: Option<DisplayLinkCallback>, context: *mut c_void) -> i32;
        fn CVDisplayLinkStart(link: *mut c_void) -> i32;
        fn CVDisplayLinkStop(link: *mut c_void) -> i32;
        fn CVDisplayLinkRelease(link: *mut c_void);
        fn CVDisplayLinkGetActualOutputVideoRefreshPeriod(link: *mut c_void) -> f64;
    }

    type DisplayLinkCallback = unsafe extern "C" fn(*mut c_void, *const c_void, *const c_void, u64, *mut u64, *mut c_void) -> i32;

    type Id = *mut AnyObject;

    // NSEvent types and masks.
    const LEFT_DOWN: usize = 1;
    const LEFT_UP: usize = 2;
    const RIGHT_DOWN: usize = 3;
    const RIGHT_UP: usize = 4;
    const MOVED: usize = 5;
    const LEFT_DRAGGED: usize = 6;
    const RIGHT_DRAGGED: usize = 7;
    const KEY_DOWN: usize = 10;
    const KEY_UP: usize = 11;
    const FLAGS_CHANGED: usize = 12;
    const APP_DEFINED: usize = 15;
    const SCROLL: usize = 22;
    const OTHER_DOWN: usize = 25;
    const OTHER_UP: usize = 26;
    const OTHER_DRAGGED: usize = 27;
    /// The application-defined event's subtype the display link posts.
    const VSYNC_SUBTYPE: i16 = 0x5c5c;

    /// The application-defined event's subtype a wake() posts (another thread asks the main loop to turn).
    const WAKE_SUBTYPE: i16 = 0x5c5d;

    /// The left button is down by injection (`ldown:`), as posted: what an injected move is (a drag or a move).
    static INJECTED_DOWN: AtomicUsize = AtomicUsize::new(0);

    /// The buttons the window's own event stream holds (the DOM's bits: 1 left, 2 right, 4 middle): each press and
    /// release it dispatched, in order. A pointer event's `buttons` reads this, not `NSEvent.pressedMouseButtons`, the
    /// real mouse's state now (a press of the real mouse in another app, while a background run's injected input plays,
    /// showed in the run's events), and not INJECTED_DOWN, which runs ahead of the dispatch (a release posted while a busy
    /// page had not yet taken the drags posted before it made them moves with no button).
    static DISPATCHED_DOWN: AtomicUsize = AtomicUsize::new(0);

    /// The display link's last refresh, and whether its wake-up event is still in the queue.
    static VSYNC: Mutex<Option<Instant>> = Mutex::new(None);
    static VSYNC_POSTED: AtomicBool = AtomicBool::new(false);
    /// The main thread's instance's waker (set when the window opens there), and a wake() not yet seen by its sleep.
    static MAIN_WAKER: Mutex<Option<crate::modules::Waker>> = Mutex::new(None);
    static WOKEN: AtomicBool = AtomicBool::new(false);

    /// Turns the main thread's loop from any thread: its sleep in AppKit's queue (an application event) and its wait
    /// on the pool (its waker) both end, and its next turn runs what was posted to it (the runtime's remote inbox, a
    /// seam call).
    /// The main thread's waker, from the main thread (its first host call, before any window).
    pub fn init_main_waker() {
        *MAIN_WAKER.lock().unwrap_or_else(|e| e.into_inner()) = Some(crate::modules::waker());
    }

    #[allow(dead_code)]
    pub fn wake() {
        WOKEN.store(true, Ordering::Release);
        if let Some(waker) = MAIN_WAKER.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
            waker.wake();
        }
        let app = APP.load(Ordering::Acquire);
        if !app.is_null() {
            objc2::rc::autoreleasepool(|_| unsafe {
                let event: Id = msg_send![class!(NSEvent), otherEventWithType: APP_DEFINED, location: NSPoint::new(0.0, 0.0), modifierFlags: 0usize, timestamp: 0.0f64, windowNumber: 0isize, context: std::ptr::null_mut::<AnyObject>(), subtype: WAKE_SUBTYPE, data1: 0isize, data2: 0isize];
                if !event.is_null() {
                    let _: () = msg_send![app, postEvent: event, atStart: false];
                }
            });
        }
    }
    /// The display link's callback intervals (ms), for the close report.
    static VSYNC_INTERVALS: Mutex<(Option<Instant>, Vec<f64>)> = Mutex::new((None, Vec::new()));
    static APP: AtomicPtr<AnyObject> = AtomicPtr::new(std::ptr::null_mut());

    #[derive(Clone, Debug)]
    enum Injected {
        Click(f64, f64),
        /// The same with Control held, which asks for the context menu.
        ControlClick(f64, f64),
        /// A click at the centre of the smallest element whose text contains this (case-insensitive), when it shows.
        ClickText(String),
        /// The answer to the next drop-down's menu (select_element.rs).
        Choose(usize),
        /// A key press (down and up): its characters and macOS virtual key code.
        Key(String, u16),
        /// A key pressed with modifiers held: its characters, key code and NSEvent's modifier flags.
        Chord(String, u16, usize),
        /// A mouse event of this NSEvent type at (x, y): the left or right button down or up, or a move.
        Mouse(usize, f64, f64),
        /// The wheel turned at (x, y) by notches, handed to the page directly (AppKit makes no scroll event for a window).
        Wheel(f64, f64, f64),
        /// A key held (`down:<c>`) or released (`up:<c>`): its characters, key code and whether it goes down.
        KeyHeld(String, u16, bool),
        /// The content resized to (w, h) points (as a user's drag would).
        Resize(f64, f64),
        /// The next frame written to SCRIPTC_HOST_CAPTURE (a timed run's screenshot, without closing the window).
        Capture,
        /// The document's markup written beside SCRIPTC_HOST_CAPTURE (`<capture>.html`): which layers are up.
        Dump,
        /// The window ordered before every other app's (true) or behind them, the focus left where it is.
        Order(bool),
        /// A click on the app's Dock icon (`reopen`), as AppKit reports one: Electron's app `activate`.
        Reopen,
        /// A click on the window's close button (`closebutton`): AppKit's performClose:, which asks the window's delegate.
        CloseButton,
    }

    struct Win {
        window: Id,
        view: Id,
        layer: Id,
        surface: wgpu::Surface<'static>,
        device: wgpu::Device,
        queue: wgpu::Queue,
        config: wgpu::SurfaceConfiguration,
        /// The content size in points (CSS px) and the backing scale.
        points: (f64, f64),
        scale: f64,
        display_link: *mut c_void,
        /// The process's activity while the window is open (`beginActivityWithOptions:`), ended on close.
        activity: Id,
        /// When the surface was last configured.
        configured: Instant,
        refresh_ms: f64,
        input: VecDeque<Input>,
        compositor: Compositor,
        overlay: Option<(wgpu::Texture, u32, u32)>,
        /// What the document paints over the canvas the window composites (web_gpu/canvas.rs), while there is one.
        over_canvas: Option<wgpu::Texture>,
        /// The document's painter on this window's device (blitz-ui gpu_paint), until it fails or <PREFIX>UI_CPU=1;
        /// taken out while it paints.
        ui_gpu: Option<blitz_ui::gpu_paint::GpuUiPainter>,
        /// The GPU painter is not used: <PREFIX>UI_CPU=1, or it could not be made.
        ui_cpu: bool,
        /// Where a frame composites while the layer has no drawable (the display asleep or off): captures and the
        /// injected input's frame count go on, nothing is shown.
        offscreen: Option<wgpu::Texture>,
        /// When the last composite went offscreen: the screen is owed a frame, tried again ([`owed`]) though nothing
        /// changes, or the window would show its old picture (at a start behind another window, none) until something did.
        unpresented: Option<Instant>,
        /// Since when there has been no surface texture, and whether the log says so: a window that is just coming up has
        /// none for its first frame, which is not worth a line.
        hidden: Option<(Instant, bool)>,
        /// Something may have changed since the last composite.
        dirty: bool,
        scene_presented: u64,
        frames: u64,
        /// The frame callbacks' time for a refresh that arrived (performance.now() ms), until the turn runs them.
        frame_due: Option<f64>,
        /// When the last frame was made due, and whether by the window's own tick: with no refresh for a refresh and a
        /// half (the display asleep or off stops CVDisplayLink; an occluded window's is throttled to a few hertz), the
        /// window paces itself at the display's rate, as Android's window does.
        last_due: Instant,
        ticking: bool,
        close_requested: bool,
        /// The close asked for is the program's own (its layer already agreed, or nothing may stop it): no asking.
        close_forced: bool,
        /// The program hid the window ([`hide`]): out of sight, not closed.
        put_away: bool,
        /// Synthetic input to post at a frame count (SCRIPTC_HOST_INJECT).
        inject: Vec<(Injected, u64)>,
        /// Synthetic input at a time (`@<n>ms`: milliseconds after `inject_origin`), for a page that presents only
        /// when it changes (a threaded program's front page), whose frame count would not advance.
        timed: Vec<(Injected, u64)>,
        /// Where `@<n>ms` counts from: the window's opening, or with SCRIPTC_HOST_INJECT_FROM=<selector> the first frame
        /// in which an element matches it (None until then).
        inject_origin: Option<Instant>,
        /// The pressed mouse button's target (a click is a down and an up on the same element).
        paint_ms: Vec<f64>,
    }

    thread_local! {
        static WIN: RefCell<Option<Win>> = const { RefCell::new(None) };
        /// Opened (or tried) once per process; closed once closed.
        static TRIED: Cell<bool> = const { Cell::new(false) };
        static CLOSED: Cell<bool> = const { Cell::new(false) };
    }

    fn requested_size() -> Option<(f64, f64)> {
        let v = std::env::var("SCRIPTC_HOST_WINDOW").ok()?;
        let v = v.trim();
        if v.is_empty() || v == "0" {
            return None;
        }
        if let Some((w, h)) = v.split_once('x') {
            if let (Ok(w), Ok(h)) = (w.trim().parse::<f64>(), h.trim().parse::<f64>()) {
                if w >= 1.0 && h >= 1.0 {
                    return Some((w, h));
                }
            }
        }
        Some((960.0, 600.0))
    }

    /// Opens the window if SCRIPTC_HOST_WINDOW asks for one (once; before the GPU and the document are made, they
    /// call this first).
    pub fn ensure() {
        // AppKit's windows are the main thread's: a render thread (a threaded program) never opens one.
        if !crate::render_thread::is_main_thread() {
            return;
        }
        if TRIED.with(|t| t.replace(true)) {
            return;
        }
        let Some((w, h)) = requested_size() else { return };
        match unsafe { open(w, h) } {
            Ok(win) => WIN.with(|s| *s.borrow_mut() = Some(win)),
            Err(e) => eprintln!("scriptc-host window: {e}"),
        }
    }

    /// While the window is open, the longest the loop may wait on anything else: until its next self-paced frame, and
    /// a refresh at most (the display link's refresh is an AppKit event, which only the window's own sleep wakes for).
    pub fn frame_wait_ms() -> Option<f64> {
        let refresh = WIN.with(|w| w.borrow().as_ref().map(|w| w.refresh_ms))?;
        let tick = silent_tick().map_or(refresh, |t| t.saturating_duration_since(Instant::now()).as_secs_f64() * 1000.0);
        Some(tick.min(refresh))
    }

    pub fn is_open() -> bool {
        WIN.with(|w| w.borrow().is_some())
    }

    /// The document's viewport: physical size and scale.
    pub fn viewport() -> Option<(u32, u32, f32)> {
        ensure();
        WIN.with(|w| w.borrow().as_ref().map(|w| (w.config.width, w.config.height, w.scale as f32)))
    }

    /// The window's device and the scene size (physical pixels), for the GPU (a layer opens its GPU stream on it).
    pub fn shared_device() -> Option<(wgpu::Device, wgpu::Queue, u32, u32)> {
        ensure();
        // Whoever asks puts content of its own on the GPU (WebGPU, a GPU stream).
        super::mark_gpu_resident("a GPU device shared with the page or the program");
        WIN.with(|w| w.borrow().as_ref().map(|w| (w.device.clone(), w.queue.clone(), w.config.width, w.config.height)))
    }

    /// Input to dispatch or a refresh to run: the loop turns now.
    pub fn work_ready() -> bool {
        TIMER_TICK.load(Ordering::Acquire) || WIN.with(|w| w.borrow().as_ref().is_some_and(|w| !w.input.is_empty() || w.frame_due.is_some() || w.close_requested))
    }

    /// A close the user or the page asked for (the window's close button, Command-W, the page's `window.close()`): at
    /// the next turn the layer is asked ([`crate::layer::Layer::close_requested`]; an Electron window's `close` listener
    /// may keep it open), then the capture is written (when asked) and the window closes.
    pub fn request_close() {
        WIN.with(|w| {
            if let Some(w) = w.borrow_mut().as_mut() {
                w.close_requested = true;
            }
        })
    }

    /// A close nothing asks about (the program's own `win.close()`, already agreed, or `destroy()`): the next turn closes.
    pub fn close_now() {
        WIN.with(|w| {
            if let Some(w) = w.borrow_mut().as_mut() {
                w.close_requested = true;
                w.close_forced = true;
            }
        })
    }

    /// The program hides the window (Electron's `win.hide()`): out of sight, still open, until [`show`].
    pub fn hide() {
        WIN.with(|w| {
            if let Some(w) = w.borrow_mut().as_mut() {
                w.put_away = true;
                unsafe {
                    let _: () = msg_send![w.window, orderOut: std::ptr::null_mut::<AnyObject>()];
                }
            }
        })
    }

    /// The program shows a window it hid (or one minimized): in front, as a shown app's window is; behind every other
    /// in a background run (SCRIPTC_HOST_BACKGROUND=1).
    pub fn show() {
        WIN.with(|w| {
            if let Some(w) = w.borrow_mut().as_mut() {
                w.put_away = false;
                unsafe {
                    let minimized: bool = msg_send![w.window, isMiniaturized];
                    if minimized {
                        let _: () = msg_send![w.window, deminiaturize: std::ptr::null_mut::<AnyObject>()];
                    }
                    if std::env::var("SCRIPTC_HOST_BACKGROUND").is_ok_and(|v| v == "1") {
                        let _: () = msg_send![w.window, orderBack: std::ptr::null_mut::<AnyObject>()];
                    } else {
                        let _: () = msg_send![w.window, makeKeyAndOrderFront: std::ptr::null_mut::<AnyObject>()];
                        let app: Id = msg_send![class!(NSApplication), sharedApplication];
                        let _: () = msg_send![app, activateIgnoringOtherApps: true];
                    }
                }
            }
        })
    }

    /// Whether the program hid the window ([`hide`]).
    pub fn is_hidden() -> bool {
        WIN.with(|w| w.borrow().as_ref().is_some_and(|w| w.put_away))
    }

    /// The window's close button: the window stays, and the next turn asks the layer whether it closes
    /// ([`request_close`]).
    /// The window came on screen or went off it (covered, minimized, the display asleep): an idle loop wakes to look
    /// (`need`: a frame owed while it was off screen is presented now).
    extern "C-unwind" fn did_change_occlusion(_this: &AnyObject, _cmd: objc2::runtime::Sel, _notification: Id) {
        wake();
    }

    extern "C-unwind" fn window_should_close(_this: &AnyObject, _cmd: objc2::runtime::Sel, _window: Id) -> objc2::runtime::Bool {
        request_close();
        objc2::runtime::Bool::NO
    }

    /// A click on the app's Dock icon (applicationShouldHandleReopen:hasVisibleWindows:): the next turn tells the layer
    /// (Electron's app `activate`).
    extern "C-unwind" fn should_handle_reopen(_this: &AnyObject, _cmd: objc2::runtime::Sel, _app: Id, visible: objc2::runtime::Bool) -> objc2::runtime::Bool {
        REOPEN.with(|r| r.set(Some(visible.as_bool())));
        objc2::runtime::Bool::YES
    }

    thread_local! {
        /// A Dock click not yet told to the layer, and whether a window showed then.
        static REOPEN: std::cell::Cell<Option<bool>> = const { std::cell::Cell::new(None) };
    }

    /// The window's and the app's delegate: the close button's question and the Dock click.
    fn delegate() -> Id {
        static DELEGATE: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
        *DELEGATE.get_or_init(|| unsafe {
            let mut class = objc2::runtime::ClassBuilder::new(c"ScriptcWindowDelegate", class!(NSObject)).expect("the window's delegate class");
            class.add_method(objc2::sel!(windowShouldClose:), window_should_close as extern "C-unwind" fn(_, _, _) -> _);
            class.add_method(objc2::sel!(windowDidChangeOcclusionState:), did_change_occlusion as extern "C-unwind" fn(_, _, _));
            class.add_method(objc2::sel!(applicationShouldHandleReopen:hasVisibleWindows:), should_handle_reopen as extern "C-unwind" fn(_, _, _, _) -> _);
            let d: Id = msg_send![class.register(), new];
            d as usize
        }) as Id
    }

    /// A reload (page.rs `location`): nothing here yet (Windows starts the program again: window_windows.rs).
    pub fn reload() {}

    unsafe fn ns_string(s: &str) -> objc2::rc::Retained<NSString> {
        NSString::from_str(s)
    }

    unsafe fn open(w: f64, h: f64) -> Result<Win, String> {
        unsafe {
            let app: Id = msg_send![class!(NSApplication), sharedApplication];
            // Regular: a Dock icon and a key window (keyboard input), as an app. SCRIPTC_HOST_BACKGROUND=1, a test run beside
            // someone's work: no Dock icon, and the window opens behind every other.
            let background = std::env::var("SCRIPTC_HOST_BACKGROUND").is_ok_and(|v| v == "1");
            BACKGROUND_RUN.store(background, Ordering::Relaxed);
            let _: bool = msg_send![app, setActivationPolicy: isize::from(background)];
            let _: () = msg_send![app, finishLaunching];
            APP.store(app, Ordering::Release);
            *MAIN_WAKER.lock().unwrap_or_else(|e| e.into_inner()) = Some(crate::modules::waker());
            let rect = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(w, h));
            let window: Id = msg_send![class!(NSWindow), alloc];
            // Titled | closable | miniaturizable | resizable; buffered.
            let window: Id = msg_send![window, initWithContentRect: rect, styleMask: 15usize, backing: 2usize, defer: false];
            if window.is_null() {
                return Err("NSWindow did not open".into());
            }
            let _: () = msg_send![window, setReleasedWhenClosed: false];
            let _: () = msg_send![window, setAcceptsMouseMovedEvents: true];
            // The close button asks the program first (an Electron window's `close` listener may keep it), and a Dock click
            // reaches it (app `activate`).
            let d = delegate();
            let _: () = msg_send![window, setDelegate: d];
            let _: () = msg_send![app, setDelegate: d];
            // The page's `<title>`, as on Windows (window_windows.rs) and as Electron titles a window; the host's name
            // only for a page with none.
            let title = ns_string(&crate::dom::page_title().unwrap_or_else(|| crate::config::get().window_title.into()));
            let _: () = msg_send![window, setTitle: &*title];
            let _: () = msg_send![window, center];
            let view: Id = msg_send![window, contentView];
            let layer: Id = msg_send![class!(CAMetalLayer), new];
            let _: () = msg_send![view, setLayer: layer];
            let _: () = msg_send![view, setWantsLayer: true];
            if background {
                let _: () = msg_send![window, orderBack: std::ptr::null_mut::<AnyObject>()];
            } else {
                let _: () = msg_send![window, makeKeyAndOrderFront: std::ptr::null_mut::<AnyObject>()];
                let _: () = msg_send![window, orderFrontRegardless];
                // The app comes to the front with its window, as Electron's BrowserWindow shows one. Ordering the window
                // alone left it behind the frontmost app's when the app was started by a process, not from the Dock
                // or Finder: a covered window gets no drawables, so the page never showed.
                let _: () = msg_send![app, activateIgnoringOtherApps: true];
            }
            // The scale of the screen the window is on, now that it is on one.
            let scale: f64 = msg_send![window, backingScaleFactor];
            let _: () = msg_send![layer, setContentsScale: scale];

            let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle_from_env());
            let surface = instance.create_surface_unsafe(wgpu::SurfaceTargetUnsafe::CoreAnimationLayer(layer as *mut c_void)).map_err(|e| format!("create surface: {e}"))?;
            let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions { compatible_surface: Some(&surface), ..Default::default() }))
                .map_err(|e| format!("no adapter for the window: {e}"))?;
            let (mut features, limits) = gpu_stream_wgpu::web_device_asks(&adapter);
            // The driver's pipeline cache, kept across runs where wgpu has one (the layer's; Metal).
            if let Some(caches) = crate::config::caches_dir() {
                features |= crate::layer::get().pipeline_cache_features(&adapter, &caches.join("pipeline-cache"));
            }
            let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
                label: Some("scriptc-host window"),
                required_features: features,
                required_limits: limits,
                ..Default::default()
            }))
            .map_err(|e| format!("no device: {e}"))?;
            // Its errors are the page's console's, never the process's end (the layer's scene).
            crate::layer::get().watch_window_device(&device);
            let caps = surface.get_capabilities(&adapter);
            let format = [wgpu::TextureFormat::Bgra8Unorm, wgpu::TextureFormat::Rgba8Unorm]
                .into_iter()
                .find(|f| caps.formats.contains(f))
                .unwrap_or(caps.formats[0]);
            let mut usage = wgpu::TextureUsages::RENDER_ATTACHMENT;
            if caps.usages.contains(wgpu::TextureUsages::COPY_SRC) {
                usage |= wgpu::TextureUsages::COPY_SRC;
            }
            let (pw, ph) = ((w * scale).round() as u32, (h * scale).round() as u32);
            let config = wgpu::SurfaceConfiguration {
                usage,
                format,
                width: pw.max(1),
                height: ph.max(1),
                present_mode: if std::env::var("SCRIPTC_HOST_PRESENT").as_deref() == Ok("immediate") { wgpu::PresentMode::Immediate } else { wgpu::PresentMode::Fifo },
                desired_maximum_frame_latency: 2,
                alpha_mode: caps.alpha_modes[0],
                view_formats: vec![],
                color_space: Default::default(),
            };
            surface.configure(&device, &config);
            let compositor = compositor(&device, format);
            // A render thread's GPU stream (a threaded program) draws on this device; the window composites its scene.
            crate::relay::publish_device(device.clone(), queue.clone(), config.width, config.height);

            let mut display_link: *mut c_void = std::ptr::null_mut();
            let mut refresh_ms = 1000.0 / 60.0;
            // A window behind every other (SCRIPTC_HOST_BACKGROUND=1: a test's or the sentinel's) takes its frames from
            // the host's own 60 Hz clock, as Electron's offscreen rendering does, unless SCRIPTC_HOST_FRAMES=display:
            // covered, its display link was throttled by the system to about 5 Hz (frame intervals p50 188 ms measured
            // with the window under others), and its frame-timed output with it. A shown window keeps the display's.
            let frames = std::env::var("SCRIPTC_HOST_FRAMES").ok();
            let timer = frames.as_deref() == Some("timer") || (background && frames.as_deref() != Some("display"));
            if timer {
                TIMER_FRAMES.store(true, Ordering::Release);
                // The loop's own thread asks for the user-interactive QoS it would have as a shown app's: with its
                // window covered the system put the app in the background role (sched pri 4, background QoS, about 80%
                // of its instructions on efficiency cores), which ran a hidden test's page and its timers seconds late.
                // A thread's own QoS request is honoured there (the clock's thread keeps 60 Hz with it).
                if background {
                    unsafe extern "C" {
                        fn pthread_set_qos_class_self_np(class: u32, relative: i32) -> i32;
                    }
                    const USER_INTERACTIVE: u32 = 0x21;
                    pthread_set_qos_class_self_np(USER_INTERACTIVE, 0);
                }
                crate::timers::REFRESH_US.store((refresh_ms * 1000.0) as u64, std::sync::atomic::Ordering::Relaxed);
                std::thread::spawn(frames_by_timer);
            } else if CVDisplayLinkCreateWithActiveCGDisplays(&mut display_link) == 0 && !display_link.is_null() {
                CVDisplayLinkSetOutputCallback(display_link, Some(on_vsync), std::ptr::null_mut());
                CVDisplayLinkStart(display_link);
                let period = CVDisplayLinkGetActualOutputVideoRefreshPeriod(display_link);
                if period > 0.0 {
                    refresh_ms = period * 1000.0;
                    crate::timers::REFRESH_US.store((refresh_ms * 1000.0) as u64, std::sync::atomic::Ordering::Relaxed);
                }
            } else {
                display_link = std::ptr::null_mut();
            }
            // Out of App Nap, and timers uncoalesced, while the window is open: otherwise (the window occluded or not
            // frontmost, the display asleep) the loop's timed waits for a refresh came back after a fifth of a second
            // and more, so the self-paced frames and the program's timers stalled to a few hertz. The system may still
            // sleep when idle.
            let activity: Id = {
                const USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP: u64 = 0x00FF_FFFF & !(1 << 20);
                const LATENCY_CRITICAL: u64 = 0xFF_0000_0000;
                let info: Id = msg_send![class!(NSProcessInfo), processInfo];
                let reason = ns_string(&format!("{} window", crate::config::get().app_name));
                let options = USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP | LATENCY_CRITICAL;
                let token: Id = msg_send![info, beginActivityWithOptions: options, reason: &*reason];
                let _: Id = msg_send![token, retain];
                token
            };
            // `click:<x>,<y>@<frame>`, `key:<char>@<frame>` (a letter or digit), `resize:<w>x<h>@<frame>`,
            // `capture@<frame>` and `dump@<frame>`, separated by ';'.
            let parsed: Vec<(Injected, u64)> = std::env::var("SCRIPTC_HOST_INJECT")
                .unwrap_or_default()
                .split(';')
                .filter_map(|item| {
                    let (what, frame) = item.trim().rsplit_once('@')?;
                    let (frame, timed) = match frame.trim().strip_suffix("ms") {
                        Some(ms) => (ms, true),
                        None => (frame.trim(), false),
                    };
                    let frame: u64 = frame.parse::<u64>().ok()? | if timed { 1 << 63 } else { 0 };
                    if what.trim() == "capture" {
                        return Some((Injected::Capture, frame));
                    }
                    if what.trim() == "dump" {
                        return Some((Injected::Dump, frame));
                    }
                    if what.trim() == "reopen" {
                        return Some((Injected::Reopen, frame));
                    }
                    if what.trim() == "closebutton" {
                        return Some((Injected::CloseButton, frame));
                    }
                    if matches!(what.trim(), "front" | "back") {
                        return Some((Injected::Order(what.trim() == "front"), frame));
                    }
                    if let Some(text) = what.strip_prefix("clicktext:") {
                        return Some((Injected::ClickText(text.trim().to_string()), frame));
                    }
                    if let Some(index) = what.strip_prefix("choose:") {
                        return Some((Injected::Choose(index.trim().parse().ok()?), frame));
                    }
                    for (prefix, click) in [("click:", Injected::Click as fn(f64, f64) -> Injected), ("ctrlclick:", Injected::ControlClick)] {
                        if let Some(xy) = what.strip_prefix(prefix) {
                            let (x, y) = xy.split_once(',')?;
                            return Some((click(x.trim().parse().ok()?, y.trim().parse().ok()?), frame));
                        }
                    }
                    for (prefix, kind) in [("ldown:", LEFT_DOWN), ("lup:", LEFT_UP), ("rdown:", RIGHT_DOWN), ("rup:", RIGHT_UP), ("move:", MOVED)] {
                        if let Some((x, y)) = what.strip_prefix(prefix).and_then(|xy| xy.split_once(',')) {
                            return Some((Injected::Mouse(kind, x.trim().parse().ok()?, y.trim().parse().ok()?), frame));
                        }
                    }
                    if let Some(rest) = what.strip_prefix("wheel:") {
                        let n: Vec<f64> = rest.split(',').filter_map(|n| n.trim().parse().ok()).collect();
                        let [x, y, notches] = n[..] else { return None };
                        return Some((Injected::Wheel(x, y, notches), frame));
                    }
                    if let Some(chord) = what.strip_prefix("chord:") {
                        let (held, key) = chord.trim().rsplit_once('+')?;
                        let flags = held.split('+').try_fold(0usize, |flags, m| match m.to_ascii_lowercase().as_str() {
                            "shift" => Some(flags | 1 << 17),
                            "ctrl" | "control" => Some(flags | 1 << 18),
                            "alt" | "option" => Some(flags | 1 << 19),
                            "cmd" | "meta" => Some(flags | 1 << 20),
                            _ => None,
                        })?;
                        let (chars, code) = named_key(key).or_else(|| {
                            let c = key.chars().next()?;
                            Some((c.to_string(), key_code_of(c)?))
                        })?;
                        return Some((Injected::Chord(chars, code, flags), frame));
                    }
                    if let Some(size) = what.strip_prefix("resize:") {
                        let (w, h) = size.split_once('x')?;
                        return Some((Injected::Resize(w.trim().parse().ok()?, h.trim().parse().ok()?), frame));
                    }
                    for (prefix, down) in [("down:", true), ("up:", false)] {
                        if let Some(key) = what.strip_prefix(prefix) {
                            let (chars, code) = named_key(key.trim()).or_else(|| {
                                let c = key.trim().chars().next()?;
                                Some((c.to_string(), key_code_of(c)?))
                            })?;
                            return Some((Injected::KeyHeld(chars, code, down), frame));
                        }
                    }
                    let key = what.strip_prefix("key:")?;
                    if let Some((chars, code)) = named_key(key.trim()) {
                        return Some((Injected::Key(chars, code), frame));
                    }
                    let c = key.chars().next()?;
                    let code = key_code_of(c)?;
                    Some((Injected::Key(c.to_string(), code), frame))
                })
                .collect();
            let inject: Vec<(Injected, u64)> = parsed.iter().filter(|(_, f)| f >> 63 == 0).cloned().collect();
            let timed: Vec<(Injected, u64)> = parsed.iter().filter(|(_, f)| f >> 63 == 1).map(|(i, f)| (i.clone(), f & !(1 << 63))).collect();
            let number: isize = msg_send![window, windowNumber];
            let screen: Id = msg_send![window, screen];
            let main: Id = msg_send![class!(NSScreen), mainScreen];
            let screen_scale: f64 = if screen.is_null() { 0.0 } else { msg_send![screen, backingScaleFactor] };
            let main_scale: f64 = if main.is_null() { 0.0 } else { msg_send![main, backingScaleFactor] };
            eprintln!("scriptc-host window: screen scale {screen_scale}, main screen scale {main_scale}");
            eprintln!("scriptc-host window: {w}x{h} pt at scale {scale}, {}x{} px {format:?}, refresh {refresh_ms:.2} ms, window number {number}", config.width, config.height);
            crate::paint_trace::window_opened();
            Ok(Win {
                window,
                view,
                layer,
                surface,
                device,
                queue,
                config,
                points: (w, h),
                scale,
                display_link,
                activity,
                configured: Instant::now(),
                refresh_ms,
                input: VecDeque::new(),
                compositor,
                overlay: None,
                over_canvas: None,
                ui_gpu: None,
                ui_cpu: crate::config::var("UI_CPU").as_deref() == Ok("1"),
                offscreen: None,
                unpresented: None,
                hidden: None,
                dirty: true,
                scene_presented: 0,
                frames: 0,
                frame_due: None,
                last_due: Instant::now(),
                ticking: false,
                close_requested: false,
                close_forced: false,
                put_away: false,
                inject,
                timed,
                inject_origin: inject_from().is_none().then(Instant::now),
                paint_ms: Vec::new(),
            })
        }
    }

    /// SCRIPTC_HOST_FRAMES=timer (a test's): sixty refreshes a second from a thread of our own, so a window that is
    /// covered, whose display link the system slows to a few hertz, draws its frames as one in view does.
    fn frames_by_timer() {
        unsafe extern "C" {
            fn pthread_set_qos_class_self_np(class: u32, relative: i32) -> i32;
        }
        const USER_INTERACTIVE: u32 = 0x21;
        let _ = TIMER_THREAD.set(std::thread::current());
        let (mut start, mut n) = (Instant::now(), 0u32);
        unsafe { pthread_set_qos_class_self_np(USER_INTERACTIVE, 0) };
        while !APP.load(Ordering::Acquire).is_null() {
            // Idle (the window's display link would be stopped): parked until `set_idle(false)` unparks it, then the
            // ticks start over from then (no burst to catch up).
            if IDLE.load(Ordering::Acquire) {
                // The loop's alarm (`set_alarm`): woken at its deadline, or by a new one.
                let due = ALARM.lock().unwrap_or_else(|e| e.into_inner()).filter(|_| IDLE.load(Ordering::Acquire));
                match due {
                    Some(at) if at <= Instant::now() => {
                        *ALARM.lock().unwrap_or_else(|e| e.into_inner()) = None;
                        wake();
                    }
                    Some(at) => std::thread::park_timeout(at.saturating_duration_since(Instant::now()).min(std::time::Duration::from_secs(1))),
                    None => std::thread::park_timeout(std::time::Duration::from_secs(1)),
                }
                (start, n) = (Instant::now(), 0);
                continue;
            }
            n += 1;
            std::thread::sleep((start + std::time::Duration::from_secs(1) * n / 60).saturating_duration_since(Instant::now()));
            if IDLE.load(Ordering::Acquire) {
                continue;
            }
            // The tick reaches the loop through its pool's channel (`turn` reads TIMER_TICK), not as an AppKit event: a
            // window behind every other in an app the system has put in the background role had its application events
            // delivered about every 100 ms.
            *VSYNC.lock().unwrap() = Some(Instant::now());
            if !TIMER_TICK.swap(true, Ordering::AcqRel) {
                // The loop's wait on its pool, and its sleep in AppKit's queue, both end.
                wake();
            }
        }
    }

    /// SCRIPTC_HOST_INJECT_FROM=<selector>: `@<n>ms` injections count from the first frame in which an element matches
    /// it (a page's ready marker), not from the window's opening, so a test's input timeline follows the page however
    /// long it takes to start (a hidden run on a machine that throttles it took 3 s instead of 0.13).
    fn inject_from() -> Option<&'static str> {
        static FROM: std::sync::OnceLock<Option<String>> = std::sync::OnceLock::new();
        FROM.get_or_init(|| std::env::var("SCRIPTC_HOST_INJECT_FROM").ok().filter(|s| !s.trim().is_empty())).as_deref()
    }

    /// SCRIPTC_HOST_BACKGROUND=1: the window was opened behind every other, for a test beside someone's work.
    static BACKGROUND_RUN: AtomicBool = AtomicBool::new(false);

    /// The window's frames come from `frames_by_timer`, not a display link.
    static TIMER_FRAMES: AtomicBool = AtomicBool::new(false);
    /// `frames_by_timer` ticked since the loop last looked (`turn`).
    static TIMER_TICK: AtomicBool = AtomicBool::new(false);
    /// `frames_by_timer`'s thread, to unpark when the window stops idling.
    static TIMER_THREAD: std::sync::OnceLock<std::thread::Thread> = std::sync::OnceLock::new();
    /// When the idle loop's wait is to end (its next timer, a deadline of the window's): the clock's thread wakes it.
    static ALARM: std::sync::Mutex<Option<Instant>> = std::sync::Mutex::new(None);

    /// The idle loop waits `ms` at most (infinite: no deadline): the clock's thread wakes it then.
    fn set_alarm(ms: f64) {
        let at = (ms.is_finite() && ms >= 0.0).then(|| Instant::now() + std::time::Duration::from_secs_f64(ms / 1000.0));
        *ALARM.lock().unwrap_or_else(|e| e.into_inner()) = at;
        if at.is_some() && let Some(t) = TIMER_THREAD.get() {
            t.unpark();
        }
    }

    /// The display link's thread: note the refresh and wake the loop's sleep with an application-defined event (one
    /// in the queue at a time).
    unsafe extern "C" fn on_vsync(_link: *mut c_void, _now: *const c_void, _out: *const c_void, _flags: u64, _flags_out: *mut u64, _ctx: *mut c_void) -> i32 {
        let now = Instant::now();
        *VSYNC.lock().unwrap() = Some(now);
        {
            let mut iv = VSYNC_INTERVALS.lock().unwrap();
            if let Some(last) = iv.0.replace(now) {
                if iv.1.len() < 100_000 {
                    iv.1.push(now.duration_since(last).as_secs_f64() * 1000.0);
                }
            }
        }
        if !VSYNC_POSTED.swap(true, Ordering::AcqRel) {
            let app = APP.load(Ordering::Acquire);
            if !app.is_null() {
                objc2::rc::autoreleasepool(|_| unsafe {
                    let event: Id = msg_send![class!(NSEvent), otherEventWithType: APP_DEFINED, location: NSPoint::new(0.0, 0.0), modifierFlags: 0usize, timestamp: 0.0f64, windowNumber: 0isize, context: std::ptr::null_mut::<AnyObject>(), subtype: VSYNC_SUBTYPE, data1: 0isize, data2: 0isize];
                    if !event.is_null() {
                        // NSApplication's postEvent may be called from other threads.
                        let _: () = msg_send![app, postEvent: event, atStart: false];
                    }
                });
                // The loop may be waiting on the workers rather than on AppKit's events.
                if let Some(waker) = MAIN_WAKER.lock().unwrap_or_else(|e| e.into_inner()).as_ref() {
                    waker.wake();
                }
            }
        }
        0
    }

    /// Drains AppKit events until `ms` from now (infinite: until one arrives) or until there is work.
    pub fn sleep(ms: f64) {
        if !is_open() {
            return;
        }
        let deadline = if ms.is_finite() { Some(Instant::now() + std::time::Duration::from_secs_f64(ms.max(0.0) / 1000.0)) } else { None };
        loop {
            if work_ready() || !is_open() || WOKEN.swap(false, Ordering::AcqRel) {
                return;
            }
            // The window's own tick (the display link silent) is a deadline too.
            let tick = silent_tick();
            let until = match (deadline, tick) {
                (Some(d), Some(t)) => Some(d.min(t)),
                (d, t) => d.or(t),
            };
            let wait = until.map(|d| d.saturating_duration_since(Instant::now()).as_secs_f64());
            if !pump_one(wait) {
                if tick_if_silent() || deadline.is_some_and(|d| Instant::now() >= d) {
                    return;
                }
            }
        }
    }

    // ---- Idle: the display link stopped while nothing is due ----
    //
    // A window showing a still page (no input, no change, no CSS or script animation, no frame callback, no canvas
    // context or program scene) stops its display link after a few refreshes, as a browser stops its begin-frames,
    // and the loop sleeps in AppKit's queue: input wakes it there, and so do a timer's deadline, a completion another
    // thread posts to the loop's pool (modules.rs calls `wake_if_idle`), and the window's own deadlines (the caret's
    // next blink, a timed injection). A change while idle is painted in the turn that made it, without waiting for a
    // refresh; continuous frames (an animation starts, a frame callback is requested) start the display link again.
    // Before, the display link woke the loop at every refresh to pump AppKit, about 1% of a core with nothing to do.
    // SCRIPTC_HOST_IDLE=0 keeps the display link running.

    /// The display link is stopped: the window idles.
    static IDLE: AtomicBool = AtomicBool::new(false);
    /// The main thread's loop waits in AppKit's queue, idle: a completion posted to a pool wakes it there.
    static IDLE_WAITING: AtomicBool = AtomicBool::new(false);
    /// Refreshes with nothing due before the window idles.
    const IDLE_AFTER_REFRESHES: f64 = 4.0;

    thread_local! {
        /// Since when nothing has been due (None: something is).
        static QUIET_SINCE: std::cell::Cell<Option<Instant>> = const { std::cell::Cell::new(None) };
    }

    fn idle_enabled() -> bool {
        static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
        *ON.get_or_init(|| std::env::var("SCRIPTC_HOST_IDLE").as_deref() != Ok("0"))
    }

    /// What the window needs from the loop.
    enum Need {
        /// Frames at every refresh: the display link runs.
        Continuous,
        /// One frame, now.
        Once,
        /// Nothing until the deadline (ms from now), if any.
        Later(Option<f64>),
    }

    fn need() -> Need {
        let state = WIN.with(|w| {
            let w = w.borrow();
            let w = w.as_ref()?;
            let elapsed = w.inject_origin.map(|o| o.elapsed().as_secs_f64() * 1000.0);
            // Injections counted in frames need the frames; those timed in ms are deadlines. A frame that could not be
            // presented is retried at each refresh while the window is on screen; off screen (covered, the display
            // asleep) the loop may idle, and the window's occlusion change wakes it (`did_change_occlusion`).
            const VISIBLE: usize = 1 << 1; // NSWindowOcclusionStateVisible
            let on_screen = || {
                let state: usize = unsafe { msg_send![w.window, occlusionState] };
                state & VISIBLE != 0
            };
            let no_frames = w.display_link.is_null() && !TIMER_FRAMES.load(Ordering::Acquire);
            let continuous = no_frames || (w.unpresented.is_some() && on_screen()) || w.inject.iter().any(|(_, at)| *at > w.frames);
            let once = !w.input.is_empty() || w.dirty || w.frame_due.is_some() || w.close_requested;
            // Before the timeline's origin (SCRIPTC_HOST_INJECT_FROM) nothing is due: the marker's change makes a frame.
            let timed = elapsed.and_then(|elapsed| w.timed.iter().map(|(_, at)| *at as f64 - elapsed).reduce(f64::min));
            Some((continuous, once, timed))
        });
        let Some((continuous, once, timed)) = state else { return Need::Continuous };
        if continuous || timers::frames_waiting() {
            return Need::Continuous;
        }
        if crate::web_gpu::canvas::any() {
            super::mark_gpu_resident("a WebGPU canvas context");
            return Need::Continuous;
        }
        let layer = crate::layer::get();
        if layer.scene().is_some() || layer.canvas_frame().is_some() {
            super::mark_gpu_resident("a program scene");
            return Need::Continuous;
        }
        if dom::with_document_quiet(|doc| doc.is_animating()) {
            return Need::Continuous;
        }
        if once || dom::changes_pending() {
            return Need::Once;
        }
        Need::Later([timed, dom::caret_next_toggle_ms()].into_iter().flatten().reduce(f64::min))
    }

    /// A frame due now (the turn paints it), unless one already is.
    fn make_due() {
        WIN.with(|w| {
            if let Some(w) = w.borrow_mut().as_mut()
                && w.frame_due.is_none()
            {
                w.frame_due = Some(timers::now_ms());
                w.last_due = Instant::now();
            }
        });
    }

    /// Stops the display link (idle) or starts it again with a frame due now.
    fn set_idle(on: bool) {
        if IDLE.load(Ordering::Relaxed) == on {
            return;
        }
        let link = WIN.with(|w| w.borrow().as_ref().map_or(std::ptr::null_mut(), |w| w.display_link));
        let timer = TIMER_FRAMES.load(Ordering::Acquire);
        if link.is_null() && !timer {
            return;
        }
        IDLE.store(on, Ordering::Release);
        crate::paint_trace::idle(on);
        if timer {
            if !on && let Some(t) = TIMER_THREAD.get() {
                t.unpark();
            }
        } else {
            unsafe {
                if on {
                    CVDisplayLinkStop(link);
                } else {
                    CVDisplayLinkStart(link);
                }
            }
        }
        if !on {
            QUIET_SINCE.with(|q| q.set(None));
            make_due();
        }
    }

    /// The loop's wait (abi.rs `op_io_poll`, `wait_ms` at most) when the window idles or may: false when the window
    /// is busy, and the loop waits as it would without a window idle (the display link paces it).
    pub fn idle_wait(wait_ms: f64) -> bool {
        if !idle_enabled() || !is_open() {
            return false;
        }
        let next = match need() {
            Need::Continuous => {
                QUIET_SINCE.with(|q| q.set(None));
                set_idle(false);
                return false;
            }
            Need::Once => {
                QUIET_SINCE.with(|q| q.set(None));
                if !IDLE.load(Ordering::Relaxed) {
                    return false;
                }
                make_due();
                return true;
            }
            Need::Later(next) => next,
        };
        if !IDLE.load(Ordering::Relaxed) {
            let refresh = WIN.with(|w| w.borrow().as_ref().map_or(1000.0 / 60.0, |w| w.refresh_ms));
            let since = QUIET_SINCE.with(|q| *q.get().get_or_insert_with(Instant::now));
            QUIET_SINCE.with(|q| q.set(Some(since)));
            if since.elapsed().as_secs_f64() * 1000.0 < refresh * IDLE_AFTER_REFRESHES {
                return false;
            }
            set_idle(true);
        }
        // The document painter's Vello pool goes after a long still stretch (`pool_release_in`).
        if pool_release_in().is_some_and(|r| r <= 0.0) {
            release_pool();
        }
        if next.is_some_and(|n| n <= 0.0) {
            make_due();
            return true;
        }
        let ms = next.map_or(wait_ms, |n| n.min(wait_ms));
        let ms = pool_release_in().map_or(ms, |r| ms.min(r.max(0.0)));
        // The window's own deadline (a blink, a timed injection), which makes a frame due when it comes.
        let own = next.filter(|n| n.is_finite() && *n <= wait_ms).map(|n| Instant::now() + std::time::Duration::from_secs_f64(n.max(0.0) / 1000.0));
        IDLE_WAITING.store(true, Ordering::Release);
        // A completion posted before the flag was set did not wake AppKit's queue: settled here, without a wait.
        if crate::modules::pending() && crate::modules::wait(0.0) {
            IDLE_WAITING.store(false, Ordering::Release);
            return true;
        }
        if TIMER_FRAMES.load(Ordering::Acquire) {
            // On the host clock (a hidden run): the wait is on the loop's pool, and the clock's thread ends it at the
            // deadline (`set_alarm`). A timed wait of the loop's own came back up to seconds late once the system had
            // put the app in the background role (a page's setTimeout(1800) ran at 3.8 s); the clock's thread keeps
            // its own QoS and wakes on time. Input in such a run is the injections', which this thread posts itself.
            // What this thread posted itself (an injection's events) is already in AppKit's queue: handled first.
            if pump_one(Some(0.0)) {
                IDLE_WAITING.store(false, Ordering::Release);
                return true;
            }
            set_alarm(ms);
            crate::modules::sleep(ms);
            set_alarm(f64::INFINITY);
        } else {
            sleep(ms);
        }
        IDLE_WAITING.store(false, Ordering::Release);
        if crate::modules::pending() {
            crate::modules::wait(0.0);
        }
        if own.is_some_and(|u| Instant::now() >= u) {
            make_due();
        }
        if pool_release_in().is_some_and(|r| r <= 0.0) && !WIN.with(|w| w.borrow().as_ref().is_some_and(|w| w.frame_due.is_some() || !w.input.is_empty())) {
            release_pool();
        }
        true
    }

    // ---- The document painter's Vello pool, released after a long still stretch ----
    //
    // Vello keeps the buffers each render allocates for the next one. Upstream sizes them whatever the window or the
    // page (about 165 MB); the fork sizes them to the scene (vendor/vello/PROVENANCE.md "Buffers sized to the scene":
    // about 3 MB for todometer's window), so a focused window that never goes still costs that much. The window drops
    // that pool, and nothing else (blitz-ui `release_vello_pool`: no texture, atlas, pipeline or resource of the
    // page's, the program's or the compositor's), when all of these hold:
    // - the process never put content of its own on the GPU (`gpu_resident`: a WebGPU device or canvas context, a GPU
    //   stream, a program scene, an animation that ran for ANIMATION_RESIDENT_MS without a break). "Ever", not "now": a
    //   game paused in a menu keeps everything;
    // - the window idles (its display link stopped) and has not painted for POOL_RELEASE_AFTER_MS;
    // - it is not both visible and focused (someone looking at it is about to use it; a test's window behind every
    //   other, SCRIPTC_HOST_BACKGROUND=1, is nobody's: `watched`);
    // - the release is not turned off (SCRIPTC_HOST_GPU_POOL_IDLE_RELEASE=0, `--scriptw-gpu-pool-idle-release=0`, or
    //   an Electron app's `app.commandLine.appendSwitch("scriptw-gpu-pool-idle-release", "0")`).
    // The next paint allocates the pool again. todometer standing still with upstream's sizes: 228 MB, 63 MB after the
    // release (62 MB with the fork's, released or not); the first paint after it took no measurable longer (5 runs
    // each way), and the peak is unchanged. SCRIPTC_HOST_TRACE_PAINT prints `released <ms> <bytes>` and
    // `gpu-resident <ms> <why>`.

    /// Thirty seconds with no paint: far beyond any pause in use (an animation's frames, a caret's blinks, a typist's
    /// keys, a reader's scroll all paint within seconds), so a page in use never drops and reallocates its pool; what
    /// is left is a window someone has walked away from, whose next paint pays the allocation once.
    const POOL_RELEASE_AFTER_MS: f64 = 30_000.0;
    /// An animation (frame callbacks or a CSS or script animation) running this long without a break marks the process
    /// GPU-resident: a game's loop or a looping animation, not a UI transition (todometer's longest runs one second).
    const ANIMATION_RESIDENT_MS: f64 = 5_000.0;

    /// The stretch after which the pool goes: POOL_RELEASE_AFTER_MS, None when the release is off. A number other than
    /// 0 or 1 in SCRIPTC_HOST_GPU_POOL_IDLE_RELEASE is the stretch in ms instead (a test's, which cannot wait 30 s).
    fn pool_release_after_ms() -> Option<f64> {
        static MS: std::sync::OnceLock<Option<f64>> = std::sync::OnceLock::new();
        let after = *MS.get_or_init(|| {
            let arg = std::env::args().any(|a| a == "--scriptw-gpu-pool-idle-release=0");
            match std::env::var("SCRIPTC_HOST_GPU_POOL_IDLE_RELEASE").ok().and_then(|v| v.parse::<f64>().ok()) {
                _ if arg => None,
                Some(v) if v <= 0.0 => None,
                Some(v) if v > 1.0 => Some(v),
                _ => Some(POOL_RELEASE_AFTER_MS),
            }
        });
        after.filter(|_| !super::GPU_POOL_RELEASE_OFF.load(Ordering::Relaxed))
    }

    thread_local! {
        /// When the document last painted (None: not since the pool was released, or never).
        static LAST_PAINT: std::cell::Cell<Option<Instant>> = const { std::cell::Cell::new(None) };
        /// Since when frames have run an animation without a break (ANIMATION_RESIDENT_MS), and the last such frame.
        static ANIMATING: std::cell::Cell<Option<(Instant, Instant)>> = const { std::cell::Cell::new(None) };
    }

    /// A frame ran (`animating`: frame callbacks were due or an animation runs): a long unbroken run marks the
    /// process GPU-resident.
    fn note_frame(animating: bool) {
        let now = Instant::now();
        let since = ANIMATING.with(|a| {
            // A break: a frame without the animation, or none for a quarter second.
            let run = if animating { Some(a.get().filter(|(_, last)| last.elapsed().as_millis() < 250).map_or((now, now), |(start, _)| (start, now))) } else { None };
            a.set(run);
            run.map(|(start, _)| start)
        });
        if since.is_some_and(|s| s.elapsed().as_secs_f64() * 1000.0 >= ANIMATION_RESIDENT_MS) {
            super::mark_gpu_resident("an animation that ran for seconds without a break");
        }
    }

    /// Whether someone is looking at the window: it is the key window and on screen. A window opened behind every other
    /// for a test (SCRIPTC_HOST_BACKGROUND=1) is nobody's: with nothing in front of it and no other app active it was
    /// the key window of an active app, on screen, and untyped-page's release check passed or failed with the desk.
    fn watched() -> bool {
        const VISIBLE: usize = 1 << 1; // NSWindowOcclusionStateVisible
        if BACKGROUND_RUN.load(Ordering::Relaxed) {
            return false;
        }
        WIN.with(|w| {
            w.borrow().as_ref().is_some_and(|w| unsafe {
                let key: bool = msg_send![w.window, isKeyWindow];
                let state: usize = msg_send![w.window, occlusionState];
                key && state & VISIBLE != 0
            })
        })
    }

    /// Milliseconds until the pool is due to go (0 or less: now); None when it is not to go (nothing to drop, the
    /// release off, a GPU-resident process, a watched window).
    fn pool_release_in() -> Option<f64> {
        let after = pool_release_after_ms()?;
        let at = LAST_PAINT.with(|l| l.get())?;
        if super::gpu_resident() || watched() {
            return None;
        }
        Some(after - at.elapsed().as_secs_f64() * 1000.0)
    }

    fn release_pool() {
        LAST_PAINT.with(|l| l.set(None));
        let bytes = WIN.with(|w| {
            let mut w = w.borrow_mut();
            let w = w.as_mut()?;
            let bytes = w.ui_gpu.as_mut()?.release_vello_pool();
            // The buffers' memory goes back once wgpu sees the GPU is done with them (it is: the window is still).
            let _ = w.device.poll(wgpu::PollType::Poll);
            Some(bytes)
        });
        if let Some(bytes) = bytes {
            crate::paint_trace::released(bytes);
        }
    }

    /// A completion was posted to a loop's pool (modules.rs): if the main thread's loop waits in AppKit's queue
    /// (idle), an application event ends that wait.
    pub fn wake_if_idle() {
        if IDLE_WAITING.swap(false, Ordering::AcqRel) {
            WOKEN.store(true, Ordering::Release);
            let app = APP.load(Ordering::Acquire);
            if !app.is_null() {
                objc2::rc::autoreleasepool(|_| unsafe {
                    let event: Id = msg_send![class!(NSEvent), otherEventWithType: APP_DEFINED, location: NSPoint::new(0.0, 0.0), modifierFlags: 0usize, timestamp: 0.0f64, windowNumber: 0isize, context: std::ptr::null_mut::<AnyObject>(), subtype: WAKE_SUBTYPE, data1: 0isize, data2: 0isize];
                    if !event.is_null() {
                        let _: () = msg_send![app, postEvent: event, atStart: false];
                    }
                });
            }
        }
    }

    /// The self-paced frame when it is due (no refresh for a refresh and a half): true when one was made due.
    fn tick_if_silent() -> bool {
        if !silent_tick().is_some_and(|t| Instant::now() >= t) {
            return false;
        }
        WIN.with(|w| {
            if let Some(w) = w.borrow_mut().as_mut() {
                w.frame_due = Some(timers::now_ms());
                w.last_due = Instant::now();
                w.ticking = true;
            }
        });
        true
    }

    /// The window's next self-paced frame: a refresh and a half after the display link's last, a refresh after its own.
    fn silent_tick() -> Option<Instant> {
        // An idle window's display link is stopped on purpose: no self-paced frames either.
        if IDLE.load(Ordering::Relaxed) {
            return None;
        }
        WIN.with(|w| {
            let w = w.borrow();
            let w = w.as_ref()?;
            let periods = if w.ticking { 1.0 } else { 1.5 };
            Some(w.last_due + std::time::Duration::from_secs_f64(w.refresh_ms * periods / 1000.0))
        })
    }

    /// One event (waiting up to `wait` seconds; None: until one arrives): handled; false when none came.
    fn pump_one(wait: Option<f64>) -> bool {
        let app = APP.load(Ordering::Acquire);
        objc2::rc::autoreleasepool(|_| unsafe {
            let until: Id = match wait {
                Some(s) => msg_send![class!(NSDate), dateWithTimeIntervalSinceNow: s],
                None => msg_send![class!(NSDate), distantFuture],
            };
            let mode = ns_string("kCFRunLoopDefaultMode");
            let event: Id = msg_send![app, nextEventMatchingMask: usize::MAX, untilDate: until, inMode: &*mode, dequeue: true];
            if event.is_null() {
                return false;
            }
            handle(app, event);
            true
        })
    }

    fn mods(flags: usize) -> Mods {
        Mods { shift: flags & (1 << 17) != 0, ctrl: flags & (1 << 18) != 0, alt: flags & (1 << 19) != 0, meta: flags & (1 << 20) != 0 }
    }

    unsafe fn rust_string(s: Id) -> String {
        if s.is_null() {
            return String::new();
        }
        let p: *const c_char = unsafe { msg_send![s, UTF8String] };
        if p.is_null() { String::new() } else { unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned() }
    }

    unsafe fn handle(app: Id, event: Id) {
        unsafe {
            let kind: usize = msg_send![event, type];
            if kind == APP_DEFINED {
                let subtype: i16 = msg_send![event, subtype];
                if subtype == WAKE_SUBTYPE {
                    return;
                }
                if subtype == VSYNC_SUBTYPE {
                    VSYNC_POSTED.store(false, Ordering::Release);
                    let at = VSYNC.lock().unwrap().take();
                    if let Some(at) = at {
                        let ts = timers::now_ms() - at.elapsed().as_secs_f64() * 1000.0;
                        WIN.with(|w| {
                            if let Some(w) = w.borrow_mut().as_mut() {
                                w.frame_due = Some(ts);
                                w.last_due = Instant::now();
                                w.ticking = false;
                            }
                        });
                    }
                    return;
                }
            }
            let ours = WIN.with(|w| w.borrow().as_ref().map(|w| (w.window, w.view, w.points.1)));
            let Some((window, view, height)) = ours else {
                let _: () = msg_send![app, sendEvent: event];
                return;
            };
            let event_window: Id = msg_send![event, window];
            if event_window == window && take_input(app, event, view, height) {
                return;
            }
            let _: () = msg_send![app, sendEvent: event];
        }
    }

    /// The page's input from an event of the window (`view` its content view, `height` its height in points): pushed
    /// for the next turn's dispatch. True when the event is the page's alone and AppKit is not to see it (a key: no
    /// responder takes it, and AppKit would beep; a menu shortcut the menu took; a modifier key the page has no name
    /// for).
    unsafe fn take_input(app: Id, event: Id, view: Id, height: f64) -> bool {
        unsafe {
            let kind: usize = msg_send![event, type];
            let flags: usize = msg_send![event, modifierFlags];
            match kind {
                // A modifier key alone: its press or release is a change of the flags.
                FLAGS_CHANGED => {
                    let key_code: u16 = msg_send![event, keyCode];
                    let bit = match key_code {
                        56 | 60 => 17,
                        59 | 62 => 18,
                        58 | 61 => 19,
                        55 | 54 => 20,
                        _ => return true,
                    };
                    let (key, code) = key_names(key_code, "");
                    push(Input::Key { down: flags & (1 << bit) != 0, key, code, mods: mods(flags), repeat: false });
                    false
                }
                KEY_DOWN | KEY_UP => {
                    // The menu bar's shortcuts first (Command or Control held).
                    if kind == KEY_DOWN && flags & ((1 << 20) | (1 << 18)) != 0 && menu_takes(app, event) {
                        return true;
                    }
                    let key_code: u16 = msg_send![event, keyCode];
                    let m = mods(flags);
                    let chars: Id = if m.ctrl || m.meta { msg_send![event, charactersIgnoringModifiers] } else { msg_send![event, characters] };
                    let chars = rust_string(chars);
                    let repeat: bool = if kind == KEY_DOWN { msg_send![event, isARepeat] } else { false };
                    let (key, code) = key_names(key_code, &chars);
                    push(Input::Key { down: kind == KEY_DOWN, key, code, mods: m, repeat });
                    // Not sent on: no responder takes it (AppKit would beep).
                    true
                }
                LEFT_DOWN | LEFT_UP | RIGHT_DOWN | RIGHT_UP | MOVED | LEFT_DRAGGED | RIGHT_DRAGGED | OTHER_DOWN | OTHER_UP | OTHER_DRAGGED | SCROLL => {
                    let at: NSPoint = msg_send![event, locationInWindow];
                    let p: NSPoint = msg_send![view, convertPoint: at, fromView: std::ptr::null_mut::<AnyObject>()];
                    let (x, y) = (p.x, height - p.y);
                    let inside = x >= 0.0 && y >= 0.0 && y <= height;
                    let number: isize = msg_send![event, buttonNumber];
                    // AppKit's 0 left, 1 right, 2 middle; the DOM's 0 main, 1 auxiliary, 2 secondary. An injected right
                    // press has no number.
                    let button = match number {
                        _ if matches!(kind, RIGHT_DOWN | RIGHT_UP) => 2,
                        1 => 2,
                        2 => 1,
                        n => n as i16,
                    };
                    // The buttons held after this event, as the window's events say (DISPATCHED_DOWN); a drag holds its own.
                    let bit = match button {
                        0 => 1,
                        2 => 2,
                        1 => 4,
                        _ => 0,
                    };
                    let pressed = match kind {
                        LEFT_DOWN | RIGHT_DOWN | OTHER_DOWN => DISPATCHED_DOWN.fetch_or(bit, Ordering::Relaxed) | bit,
                        LEFT_UP | RIGHT_UP | OTHER_UP => DISPATCHED_DOWN.fetch_and(!bit, Ordering::Relaxed) & !bit,
                        LEFT_DRAGGED => DISPATCHED_DOWN.load(Ordering::Relaxed) | 1,
                        RIGHT_DRAGGED => DISPATCHED_DOWN.load(Ordering::Relaxed) | 2,
                        OTHER_DRAGGED => DISPATCHED_DOWN.load(Ordering::Relaxed) | 4,
                        _ => DISPATCHED_DOWN.load(Ordering::Relaxed),
                    };
                    let buttons = (pressed & 7) as u16;
                    let m = mods(flags);
                    let kind = match kind {
                        LEFT_DOWN | RIGHT_DOWN | OTHER_DOWN => Some(PointerKind::Down),
                        LEFT_UP | RIGHT_UP | OTHER_UP => Some(PointerKind::Up),
                        SCROLL => {
                            let dx: f64 = msg_send![event, scrollingDeltaX];
                            let dy: f64 = msg_send![event, scrollingDeltaY];
                            let precise: bool = msg_send![event, hasPreciseScrollingDeltas];
                            let k = if precise { 1.0 } else { 16.0 };
                            Some(PointerKind::Wheel { dx: -dx * k, dy: -dy * k })
                        }
                        _ => Some(PointerKind::Move),
                    };
                    if let Some(kind) = kind.filter(|k| inside || matches!(k, PointerKind::Up)) {
                        push(Input::Pointer { kind, x, y, button, buttons, mods: m, touch: None });
                    }
                    false
                }
                _ => false,
            }
        }
    }

    fn push(input: Input) {
        WIN.with(|w| {
            if let Some(w) = w.borrow_mut().as_mut() {
                w.input.push_back(input);
            }
        })
    }

    /// The DOM's `key` and `code` for a macOS virtual key code (a US layout's physical keys) and its characters.
    fn key_names(code: u16, chars: &str) -> (String, String) {
        let named = |k: &str| Some(k.to_string());
        let key = match code {
            36 | 76 => named("Enter"),
            48 => named("Tab"),
            49 => named(" "),
            51 => named("Backspace"),
            53 => named("Escape"),
            117 => named("Delete"),
            123 => named("ArrowLeft"),
            124 => named("ArrowRight"),
            125 => named("ArrowDown"),
            126 => named("ArrowUp"),
            115 => named("Home"),
            119 => named("End"),
            116 => named("PageUp"),
            121 => named("PageDown"),
            56 | 60 => named("Shift"),
            59 | 62 => named("Control"),
            58 | 61 => named("Alt"),
            55 | 54 => named("Meta"),
            57 => named("CapsLock"),
            122 => named("F1"),
            120 => named("F2"),
            99 => named("F3"),
            118 => named("F4"),
            96 => named("F5"),
            97 => named("F6"),
            98 => named("F7"),
            100 => named("F8"),
            101 => named("F9"),
            109 => named("F10"),
            103 => named("F11"),
            111 => named("F12"),
            _ => None,
        }
        // AppKit's characters for the keys without any (F13, Help) are private ones: no text.
        .unwrap_or_else(|| if chars.is_empty() || chars.starts_with(|c| ('\u{f700}'..='\u{f8ff}').contains(&c)) { "Unidentified".into() } else { chars.to_string() });
        const LETTERS: &[(u16, &str)] = &[
            (0, "KeyA"), (11, "KeyB"), (8, "KeyC"), (2, "KeyD"), (14, "KeyE"), (3, "KeyF"), (5, "KeyG"), (4, "KeyH"), (34, "KeyI"),
            (38, "KeyJ"), (40, "KeyK"), (37, "KeyL"), (46, "KeyM"), (45, "KeyN"), (31, "KeyO"), (35, "KeyP"), (12, "KeyQ"), (15, "KeyR"),
            (1, "KeyS"), (17, "KeyT"), (32, "KeyU"), (9, "KeyV"), (13, "KeyW"), (7, "KeyX"), (16, "KeyY"), (6, "KeyZ"),
            (29, "Digit0"), (18, "Digit1"), (19, "Digit2"), (20, "Digit3"), (21, "Digit4"), (23, "Digit5"), (22, "Digit6"), (26, "Digit7"),
            (28, "Digit8"), (25, "Digit9"), (36, "Enter"), (76, "NumpadEnter"), (48, "Tab"), (49, "Space"), (51, "Backspace"), (53, "Escape"),
            (117, "Delete"), (123, "ArrowLeft"), (124, "ArrowRight"), (125, "ArrowDown"), (126, "ArrowUp"), (115, "Home"), (119, "End"),
            (116, "PageUp"), (121, "PageDown"), (56, "ShiftLeft"), (60, "ShiftRight"), (59, "ControlLeft"), (62, "ControlRight"),
            (58, "AltLeft"), (61, "AltRight"), (55, "MetaLeft"), (54, "MetaRight"), (57, "CapsLock"), (27, "Minus"), (24, "Equal"),
            (33, "BracketLeft"), (30, "BracketRight"), (42, "Backslash"), (41, "Semicolon"), (39, "Quote"), (50, "Backquote"),
            (43, "Comma"), (47, "Period"), (44, "Slash"), (122, "F1"), (120, "F2"), (99, "F3"), (118, "F4"),
            (96, "F5"), (97, "F6"), (98, "F7"), (100, "F8"), (101, "F9"), (109, "F10"), (103, "F11"), (111, "F12"),
        ];
        let code = LETTERS.iter().find(|(c, _)| *c == code).map_or("Unidentified", |(_, n)| n).to_string();
        (key, code)
    }

    /// The loop turn's share (timers::run_due): pending events drained, input dispatched, the refresh's frame
    /// callbacks run and the frame composited. Callbacks that throw are reported there and the page goes on, so this
    /// answers false (the signature keeps run_due's "threw" contract).
    /// SCRIPTC_HOST_TRACE=1, read once (each frame asks).
    fn frame_trace() -> bool {
        static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
        *ON.get_or_init(|| std::env::var_os("SCRIPTC_HOST_TRACE").is_some())
    }

    pub fn turn() -> bool {
        if !is_open() {
            return false;
        }
        while pump_one(Some(0.0)) {}
        // The host clock's tick (frames_by_timer): a frame due at its time.
        if TIMER_TICK.swap(false, Ordering::AcqRel) {
            let at = VSYNC.lock().unwrap().take();
            if let Some(at) = at {
                let ts = timers::now_ms() - at.elapsed().as_secs_f64() * 1000.0;
                WIN.with(|w| {
                    if let Some(w) = w.borrow_mut().as_mut() {
                        w.frame_due = Some(ts);
                        w.last_due = Instant::now();
                        w.ticking = false;
                    }
                });
            }
        }
        // A busy loop never sleeps: a silent display link's frames are made due here too.
        tick_if_silent();
        // The window closed (its close button) or was resized.
        if !watch() {
            return false;
        }
        // Input in order, each event with its own microtask checkpoint (the dispatch's). Rendering gets its turn between
        // input tasks, as a browser's event loop gives it one: after three refreshes' worth of dispatch with more input
        // waiting, a frame comes first and the rest waits for the next turn. Before, a burst of queued input (a
        // hundred items typed and entered at once) ran to its end with no frame between, the window frozen meanwhile.
        // Three refreshes, not one: a frame here (the page's observers, style, layout and paint of a growing list, the
        // collector's turn) cost about 10-16 ms in todometer's burst, so yielding every refresh made the burst half
        // again as long (1.2 s to 1.8 s); every three it is within a few percent and still paints about 20 frames.
        let (started, budget) = (Instant::now(), 3.0 * WIN.with(|w| w.borrow().as_ref().map_or(1000.0 / 60.0, |w| w.refresh_ms)));
        loop {
            let next = WIN.with(|w| w.borrow_mut().as_mut().and_then(|w| w.input.pop_front()));
            let Some(input) = next else { break };
            WIN.with(|w| {
                if let Some(w) = w.borrow_mut().as_mut() {
                    w.dirty = true;
                }
            });
            crate::paint_trace::input(&input);
            // Listeners that throw are reported by the dispatch; an Err here is the host's own.
            if let Err(e) = dom::input(&input) {
                eprintln!("scriptc-host window: input dispatch: {e}");
            }
            crate::paint_trace::handled();
            if started.elapsed().as_secs_f64() * 1000.0 >= budget && WIN.with(|w| w.borrow().as_ref().is_some_and(|w| !w.input.is_empty())) {
                make_due();
                break;
            }
        }
        if let Some(visible) = REOPEN.with(|r| r.take()) {
            crate::layer::get().reopen(visible);
        }
        if let Some(forced) = WIN.with(|w| w.borrow().as_ref().filter(|w| w.close_requested).map(|w| w.close_forced)) {
            // A close the user or the page asked for: the layer may keep the window (it stays, as it was).
            if forced || crate::layer::get().close_requested() {
                close(true);
                return false;
            }
            WIN.with(|w| {
                if let Some(w) = w.borrow_mut().as_mut() {
                    w.close_requested = false;
                }
            });
        }
        // Idle (the display link stopped): what this turn changed is painted now, and continuous frames start the
        // display link again.
        if IDLE.load(Ordering::Relaxed) {
            match need() {
                Need::Continuous => set_idle(false),
                Need::Once => make_due(),
                Need::Later(_) => {}
            }
        }
        let due = WIN.with(|w| w.borrow_mut().as_mut().and_then(|w| w.frame_due.take()));
        if let Some(ts) = due {
            let ran = timers::frames_waiting();
            note_frame(ran || dom::with_document_quiet(|doc| doc.css_animating() || doc.script_animating));
            let t0 = Instant::now();
            timers::run_frames(ts);
            // Resize and mutation observers, after the frame's callbacks and a layout pass.
            crate::observers::deliver();
            let t1 = Instant::now();
            render(ran);
            // SCRIPTC_HOST_INJECT_FROM: the timeline starts at the first frame showing the page's marker.
            if let Some(selector) = inject_from()
                && WIN.with(|w| w.borrow().as_ref().is_some_and(|w| w.inject_origin.is_none()))
                && dom::with_document_quiet(|doc| doc.query_selector(selector).ok().flatten().is_some())
            {
                WIN.with(|w| {
                    if let Some(w) = w.borrow_mut().as_mut() {
                        w.inject_origin = Some(Instant::now());
                    }
                });
                crate::paint_trace::inject_from();
            }
            // Injections timed in milliseconds (`@<n>ms`), for a page that presents only when it changes.
            let timed = WIN.with(|w| {
                let mut w = w.borrow_mut();
                let w = w.as_mut()?;
                let elapsed = w.inject_origin?.elapsed().as_millis() as u64;
                let (due, rest): (Vec<_>, Vec<_>) = std::mem::take(&mut w.timed).into_iter().partition(|(_, at)| *at <= elapsed);
                w.timed = rest;
                (!due.is_empty()).then(|| (w.window, w.view, w.points.1, due.into_iter().map(|(i, _)| i).collect::<Vec<_>>()))
            });
            if let Some((window, view, height, due)) = timed {
                run_due(window, view, height, due);
            }
            if frame_trace() {
                let frames = WIN.with(|w| w.borrow().as_ref().map_or(0, |w| w.frames));
                if frames % 600 == 0 && let Some(report) = crate::layer::get().trace_report() {
                    eprintln!("gpu at frame {frames}: {report}");
                    if frames % 3000 == 0 {
                        eprintln!("gpu formats: {}", gpu_stream_wgpu::census::by_format());
                        for kind in [gpu_stream_wgpu::census::Kind::TexCompressed, gpu_stream_wgpu::census::Kind::TexTarget, gpu_stream_wgpu::census::Kind::TexDepth] {
                            for e in gpu_stream_wgpu::census::largest_of(kind, 8) {
                                eprintln!("  {:?} {:.1} MB {}", e.kind, e.bytes as f64 / 1048576.0, e.what);
                            }
                        }
                    }
                }
                eprintln!("frame at {ts:.2}: callbacks {:.2} ms, composite {:.2} ms, late {:.2} ms, scene {}", (t1 - t0).as_secs_f64() * 1e3, t1.elapsed().as_secs_f64() * 1e3, timers::now_ms() - ts, crate::relay::scenes());
            }
        }
        false
    }

    /// Notices a close (the window is no longer visible) and a resize. False once closed. A window minimized to the Dock
    /// (Window > Minimize, Command-M) or hidden with its app (Command-H) is not visible either, and is not closed: it
    /// comes back as it was.
    fn watch() -> bool {
        let state = WIN.with(|w| w.borrow().as_ref().map(|w| (w.window, w.view, w.points)));
        let Some((window, view, points)) = state else { return false };
        unsafe {
            let visible: bool = msg_send![window, isVisible];
            if !visible {
                let minimized: bool = msg_send![window, isMiniaturized];
                let app: Id = msg_send![class!(NSApplication), sharedApplication];
                let hidden: bool = msg_send![app, isHidden];
                if minimized || hidden || is_hidden() {
                    return true;
                }
                close(false);
                return false;
            }
            let frame: NSRect = msg_send![view, frame];
            let scale: f64 = msg_send![window, backingScaleFactor];
            let size = (frame.size.width, frame.size.height);
            let current = WIN.with(|w| w.borrow().as_ref().map_or(scale, |w| w.scale));
            if size != points || scale != current {
                let (pw, ph) = (((size.0 * scale).round() as u32).max(1), ((size.1 * scale).round() as u32).max(1));
                WIN.with(|w| {
                    if let Some(w) = w.borrow_mut().as_mut() {
                        w.points = size;
                        w.scale = scale;
                        w.config.width = pw;
                        w.config.height = ph;
                        let _: () = msg_send![w.layer, setContentsScale: scale];
                        w.surface.configure(&w.device, &w.config);
                        w.dirty = true;
                    }
                });
                crate::layer::get().resize(pw, ph);
                dom::set_viewport(pw, ph, scale as f32);
                // The window's resize event (it does not bubble; listeners on the window hear it).
                dom::fire_window_event("resize");
            }
        }
        true
    }

    /// The page ends: the capture (for `window.close()`), the window and the display link gone, the timers dropped.
    fn close(capture: bool) {
        if capture {
            if let Ok(path) = std::env::var("SCRIPTC_HOST_CAPTURE") {
                render_into(true, Some(path));
            }
        }
        let Some(win) = WIN.with(|w| w.borrow_mut().take()) else { return };
        CLOSED.with(|c| c.set(true));
        unsafe {
            if !win.display_link.is_null() {
                CVDisplayLinkStop(win.display_link);
                CVDisplayLinkRelease(win.display_link);
            }
            if !win.activity.is_null() {
                let info: Id = msg_send![class!(NSProcessInfo), processInfo];
                let _: () = msg_send![info, endActivity: win.activity];
                let _: () = msg_send![win.activity, release];
            }
            let _: () = msg_send![win.window, orderOut: std::ptr::null_mut::<AnyObject>()];
            let _: () = msg_send![win.window, close];
        }
        let n = win.paint_ms.len();
        if n > 0 {
            let mut p = win.paint_ms.clone();
            p.sort_by(|a, b| a.total_cmp(b));
            let mut v = VSYNC_INTERVALS.lock().unwrap().1.clone();
            v.sort_by(|a, b| a.total_cmp(b));
            let q = |v: &[f64], f: f64| if v.is_empty() { 0.0 } else { v[((v.len() as f64 * f) as usize).min(v.len() - 1)] };
            eprintln!(
                "scriptc-host window: closed after {} frames; document paint p50 {:.2} ms p95 {:.2} ms ({} paints); display link {} callbacks, interval p50 {:.2} p95 {:.2} ms (refresh {:.2} ms)",
                win.frames, p[n / 2], p[(n * 95 / 100).min(n - 1)], n, v.len() + 1, q(&v, 0.5), q(&v, 0.95), win.refresh_ms
            );
        }
        timers::clear_all();
        // The layer hears the window close, as on Windows (window_windows.rs).
        crate::layer::get().closed();
    }

    /// A frame that could not be presented is due another try: the window shows on the screen again (a covered window,
    /// or any while the display sleeps, does not), ten times a second at most.
    fn owed(w: &Win) -> bool {
        const VISIBLE: usize = 1 << 1; // NSWindowOcclusionStateVisible
        w.unpresented.is_some_and(|at| at.elapsed().as_millis() >= 100) && {
            let state: usize = unsafe { msg_send![w.window, occlusionState] };
            state & VISIBLE != 0
        }
    }

    fn render(callbacks_ran: bool) {
        render_into(callbacks_ran, None);
    }

    /// Composites and presents when anything may have changed: the document repainted, the scene over it.
    /// The document's GPU painter and the overlay it paints (Vello's storage format, sized to the window), taken out of
    /// the window for the paint, and whether the overlay is new (painted whole). None paints on the CPU: <PREFIX>UI_CPU=1,
    /// or a painter that could not be made (reported once).
    fn gpu_ui(pw: u32, ph: u32) -> Option<(blitz_ui::gpu_paint::GpuUiPainter, wgpu::Texture, bool)> {
        WIN.with(|w| {
            let mut w = w.borrow_mut();
            let w = w.as_mut()?;
            if w.ui_cpu {
                return None;
            }
            let painter = match w.ui_gpu.take() {
                Some(p) => p,
                None => match blitz_ui::gpu_paint::GpuUiPainter::new(&w.device, &w.queue) {
                    Ok(p) => p,
                    Err(e) => {
                        eprintln!("scriptc-host window: the document paints on the CPU ({e})");
                        w.ui_cpu = true;
                        return None;
                    }
                },
            };
            let fits = w.overlay.as_ref().is_some_and(|(t, ow, oh)| *ow == pw && *oh == ph && t.usage().contains(blitz_ui::gpu_paint::TARGET_USAGE));
            if !fits {
                let t = w.device.create_texture(&wgpu::TextureDescriptor {
                    label: Some("scriptc-host document"),
                    size: wgpu::Extent3d { width: pw, height: ph, depth_or_array_layers: 1 },
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format: blitz_ui::gpu_paint::TARGET_FORMAT,
                    usage: wgpu::TextureUsages::TEXTURE_BINDING | blitz_ui::gpu_paint::TARGET_USAGE,
                    view_formats: &[],
                });
                w.overlay = Some((t, pw, ph));
            }
            let overlay = w.overlay.as_ref().map(|(t, _, _)| t.clone())?;
            Some((painter, overlay, !fits))
        })
    }

    /// The texture for what the document paints over the window's canvas, like `overlay`, and whether it is new.
    fn over_canvas(overlay: &wgpu::Texture) -> (Option<wgpu::Texture>, bool) {
        WIN.with(|w| {
            let mut w = w.borrow_mut();
            let Some(w) = w.as_mut() else { return (None, false) };
            let new = w.over_canvas.as_ref().is_none_or(|t| t.size() != overlay.size());
            if new {
                w.over_canvas = Some(w.device.create_texture(&wgpu::TextureDescriptor {
                    label: Some("scriptc-host document over the canvas"),
                    size: overlay.size(),
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format: overlay.format(),
                    usage: overlay.usage(),
                    view_formats: &[],
                }));
            }
            (w.over_canvas.clone(), new)
        })
    }

    fn render_into(callbacks_ran: bool, capture: Option<String>) {
        // The attached canvas sizes the layer's scene (its drawing buffer) and places it (its box),
        // composites it.
        let canvas = crate::layer::get().canvas_frame();
        let scene = crate::layer::get().scene();
        if crate::relay::trace() {
            thread_local! { static TURNS: std::cell::Cell<u64> = const { std::cell::Cell::new(0) }; }
            let n = TURNS.with(|t| { t.set(t.get() + 1); t.get() });
            if n % 600 == 1 {
                eprintln!("relay: composite {n}: canvas {:?}, scene {:?}", canvas, scene.as_ref().map(|s| (s.presented, s.width, s.height)));
            }
        }
        crate::modules::deliver_loads();
        let canvases = crate::web_gpu::canvas::present();
        let document_changed = dom::take_dirty() || canvases.document;
        // A CSS animation or transition runs: every frame repaints until it ends (as Android's window does). Was: a
        // transition started by a click painted its first frame, then its end only when something else changed.
        let animating = dom::with_document_quiet(|doc| doc.css_animating());
        let go = WIN.with(|w| {
            let mut w = w.borrow_mut();
            let Some(w) = w.as_mut() else { return false };
            let scene_new = scene.as_ref().is_some_and(|s| s.presented != w.scene_presented);
            w.dirty || document_changed || animating || canvases.layer || scene_new || callbacks_ran || capture.is_some() || owed(w)
        });
        if !go {
            return;
        }
        let (pw, ph, scale, changed) = WIN.with(|w| {
            let w = w.borrow();
            let Some(w) = w.as_ref() else { return (1, 1, 1.0, true) };
            let (pw, ph) = (w.config.width, w.config.height);
            let fits = w.overlay.as_ref().is_some_and(|(_, ow, oh)| *ow == pw && *oh == ph);
            // The document paints at the window's scale times the page's zoom (webContents' zoom level), as it lays out
            // in CSS pixels that many points wide: painted at the window's scale alone, a zoomed page drew at its old
            // size into its new, narrower layout.
            (pw, ph, w.scale * f64::from(crate::dom::page_zoom()), w.dirty || document_changed || capture.is_some() || !fits)
        });
        let t = Instant::now();
        // On the GPU the document paints straight into the overlay (only what changed); on the CPU it comes back as
        // pixels to upload.
        let mut canvas_layer = None;
        let (rgba, gpu_painted) = match gpu_ui(pw, ph) {
            Some((mut painter, overlay, fresh)) => {
                crate::web_gpu::canvas::register(&mut painter);
                let (layer, other) = crate::web_gpu::canvas::layer(scene.is_none());
                let (over, new_over) = if layer.is_some() { over_canvas(&overlay) } else { (None, false) };
                canvas_layer = layer.zip(over);
                let now = crate::timers::now_ms() / 1000.0;
                let painted = crate::dom::with_document_quiet(|doc| {
                    if fresh {
                        doc.track_paint_damage(true);
                    }
                    if !(changed || fresh || other || doc.is_animating()) {
                        return false;
                    }
                    let full = fresh || other || new_over;
                    let (damage, _) = match &mut canvas_layer {
                        Some((l, over)) => painter.paint_damage_around(doc, &overlay, over, &l.image, l.opaque, &mut l.layer, scale as f32, now, full),
                        None => painter.paint_damage(doc, &overlay, scale as f32, now, full),
                    };
                    !matches!(damage, blitz_ui::PaintDamage::None)
                });
                // What painting itself marked (layout's own reads) is in this paint.
                dom::take_dirty();
                if let Some((l, _)) = &canvas_layer {
                    crate::web_gpu::canvas::placed(l.layer);
                }
                WIN.with(|w| {
                    if let Some(w) = w.borrow_mut().as_mut() {
                        if canvas_layer.is_none() {
                            w.over_canvas = None;
                        }
                        w.ui_gpu = Some(painter);
                    }
                });
                (None, Some(painted))
            }
            None => (super::compose::document_pixels(changed, scale, pw, ph), None),
        };
        let paint_ms = t.elapsed().as_secs_f64() * 1000.0;
        let inject = WIN.with(|w| {
            let mut w = w.borrow_mut();
            let w = w.as_mut()?;
            if rgba.is_some() || gpu_painted == Some(true) {
                w.paint_ms.push(paint_ms);
            }
            if gpu_painted == Some(true) {
                LAST_PAINT.with(|l| l.set(Some(Instant::now())));
            }
            w.dirty = false;
            if let Some(s) = &scene {
                w.scene_presented = s.presented;
            }
            let t_acquire = Instant::now();
            let frame = match w.surface.get_current_texture() {
                wgpu::CurrentSurfaceTexture::Success(f) | wgpu::CurrentSurfaceTexture::Suboptimal(f) => {
                    if w.unpresented.take().is_some() {
                        if matches!(w.hidden.take(), Some((_, true))) {
                            eprintln!("scriptc-host window: the surface is back: presenting again");
                        }
                        w.offscreen = None;
                    }
                    Some(f)
                }
                other => {
                    w.unpresented = Some(Instant::now());
                    let (since, said) = *w.hidden.get_or_insert((Instant::now(), false));
                    if !said && since.elapsed().as_secs_f64() >= 1.0 {
                        eprintln!("scriptc-host window: no surface texture for a second (the display asleep, or the window covered?): composing offscreen until there is");
                        w.hidden = Some((since, true));
                    }
                    // A stale surface is configured again at once; an occluded one (the display asleep, the window
                    // covered) comes back as it was, so it is configured once a second at most: each frame cost 14 ms.
                    let stale = matches!(other, wgpu::CurrentSurfaceTexture::Outdated | wgpu::CurrentSurfaceTexture::Lost);
                    if stale || w.configured.elapsed().as_secs_f64() >= 1.0 {
                        w.surface.configure(&w.device, &w.config);
                        w.configured = Instant::now();
                    }
                    None
                }
            };
            let texture = match &frame {
                Some(f) => f.texture.clone(),
                None => {
                    let fits = w.offscreen.as_ref().is_some_and(|t| t.width() == pw && t.height() == ph);
                    if !fits {
                        w.offscreen = Some(w.device.create_texture(&wgpu::TextureDescriptor {
                            label: Some("scriptc-host offscreen frame"),
                            size: wgpu::Extent3d { width: pw, height: ph, depth_or_array_layers: 1 },
                            mip_level_count: 1,
                            sample_count: 1,
                            dimension: wgpu::TextureDimension::D2,
                            format: w.config.format,
                            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
                            view_formats: &[],
                        }));
                    }
                    w.offscreen.clone().unwrap()
                }
            };
            if frame_trace() {
                let painted = if rgba.is_some() || gpu_painted == Some(true) { format!("paint {paint_ms:.2} ms") } else { "paint kept".to_string() };
                let to = if frame.is_some() { "presented" } else { "offscreen" };
                eprintln!("  {painted}, acquire {:.2} ms, {to}", t_acquire.elapsed().as_secs_f64() * 1e3);
            }
            let overlay = match &w.overlay {
                Some((t, ow, oh)) if *ow == pw && *oh == ph => t.clone(),
                _ => {
                    let t = w.device.create_texture(&wgpu::TextureDescriptor {
                        label: Some("scriptc-host document"),
                        size: wgpu::Extent3d { width: pw, height: ph, depth_or_array_layers: 1 },
                        mip_level_count: 1,
                        sample_count: 1,
                        dimension: wgpu::TextureDimension::D2,
                        format: wgpu::TextureFormat::Rgba8Unorm,
                        usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
                        view_formats: &[],
                    });
                    w.overlay = Some((t.clone(), pw, ph));
                    t
                }
            };
            if let Some(rgba) = &rgba {
                w.queue.write_texture(
                    wgpu::TexelCopyTextureInfo { texture: &overlay, mip_level: 0, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
                    rgba,
                    wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(pw * 4), rows_per_image: Some(ph) },
                    wgpu::Extent3d { width: pw, height: ph, depth_or_array_layers: 1 },
                );
            }
            let target = texture.create_view(&Default::default());
            let bind = |view: &wgpu::TextureView| {
                w.device.create_bind_group(&wgpu::BindGroupDescriptor {
                    label: None,
                    layout: &w.compositor.layout,
                    entries: &[wgpu::BindGroupEntry { binding: 0, resource: wgpu::BindingResource::TextureView(view) }, wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::Sampler(&w.compositor.sampler) }],
                })
            };
            let scene_group = scene.as_ref().map(|s| bind(&s.texture.create_view(&wgpu::TextureViewDescriptor { format: Some(s.format.remove_srgb_suffix()), ..Default::default() })));
            let overlay_group = bind(&overlay.create_view(&Default::default()));
            let layered = canvas_layer.as_ref().and_then(|(l, over)| Some((l.layer.place?, l.opaque, bind(&l.texture.create_view(&Default::default())), bind(&over.create_view(&Default::default())))));
            let mut encoder = w.device.create_command_encoder(&Default::default());
            {
                let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some("scriptc-host composite"),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &target,
                        depth_slice: None,
                        resolve_target: None,
                        ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::WHITE), store: wgpu::StoreOp::Store },
                    })],
                    depth_stencil_attachment: None,
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                if let Some(g) = &scene_group {
                    // In the canvas's box (clipped to the frame), else the whole frame.
                    let placed = canvas.map(|(_, [x, y, cw, ch])| {
                        let (x0, y0) = (x.clamp(0.0, pw as f32), y.clamp(0.0, ph as f32));
                        (x0, y0, (x + cw).min(pw as f32) - x0, (y + ch).min(ph as f32) - y0)
                    });
                    if let Some((x, y, vw, vh)) = placed.filter(|&(_, _, vw, vh)| vw > 0.0 && vh > 0.0) {
                        pass.set_viewport(x, y, vw, vh, 0.0, 1.0);
                    }
                    pass.set_pipeline(&w.compositor.opaque);
                    pass.set_bind_group(0, g, &[]);
                    pass.draw(0..3, 0..1);
                    pass.set_viewport(0.0, 0.0, pw as f32, ph as f32, 0.0, 1.0);
                }
                pass.set_pipeline(if gpu_painted.is_some() { &w.compositor.over_straight } else { &w.compositor.over });
                pass.set_bind_group(0, &overlay_group, &[]);
                pass.draw(0..3, 0..1);
                if let Some((place, opaque, canvas, over)) = &layered {
                    let (rect, cut) = (place.rect, place.cut);
                    pass.set_scissor_rect(cut.x0 as u32, cut.y0 as u32, cut.width() as u32, cut.height() as u32);
                    pass.set_viewport(rect.x0 as f32, rect.y0 as f32, rect.width() as f32, rect.height() as f32, 0.0, 1.0);
                    pass.set_pipeline(if *opaque { &w.compositor.opaque } else { &w.compositor.over_straight });
                    pass.set_bind_group(0, canvas, &[]);
                    pass.draw(0..3, 0..1);
                    pass.set_viewport(0.0, 0.0, pw as f32, ph as f32, 0.0, 1.0);
                    pass.set_pipeline(&w.compositor.over_straight);
                    pass.set_bind_group(0, over, &[]);
                    pass.draw(0..3, 0..1);
                }
            }
            let readback = capture.as_ref().filter(|_| texture.usage().contains(wgpu::TextureUsages::COPY_SRC)).map(|_| {
                let row = (pw * 4).div_ceil(256) * 256;
                let buffer = w.device.create_buffer(&wgpu::BufferDescriptor { label: None, size: (row * ph) as u64, usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ, mapped_at_creation: false });
                encoder.copy_texture_to_buffer(
                    texture.as_image_copy(),
                    wgpu::TexelCopyBufferInfo { buffer: &buffer, layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(row), rows_per_image: Some(ph) } },
                    wgpu::Extent3d { width: pw, height: ph, depth_or_array_layers: 1 },
                );
                (buffer, row)
            });
            w.queue.submit([encoder.finish()]);
            if let (Some((buffer, row)), Some(path)) = (readback, capture.as_ref()) {
                let slice = buffer.slice(..);
                slice.map_async(wgpu::MapMode::Read, |_| {});
                let _ = w.device.poll(wgpu::PollType::wait_indefinitely());
                let bgra = w.config.format == wgpu::TextureFormat::Bgra8Unorm;
                if let Ok(data) = slice.get_mapped_range() {
                    let mut out = Vec::with_capacity((pw * ph * 4) as usize);
                    for y in 0..ph as usize {
                        let r = &data[y * row as usize..y * row as usize + pw as usize * 4];
                        for px in r.chunks_exact(4) {
                            if bgra { out.extend_from_slice(&[px[2], px[1], px[0], 255]) } else { out.extend_from_slice(&[px[0], px[1], px[2], 255]) }
                        }
                    }
                    match write_png(path, pw, ph, &out) {
                        Ok(()) => eprintln!("scriptc-host window: captured {pw}x{ph} to {path}"),
                        Err(e) => eprintln!("scriptc-host window: capture failed: {e}"),
                    }
                }
            }
            let presented = frame.is_some();
            if let Some(frame) = frame {
                w.queue.present(frame);
            }
            w.frames += 1;
            let frames = w.frames;
            let due: Vec<Injected> = w.inject.iter().filter(|(_, at)| frames == *at).map(|(i, _)| i.clone()).collect();
            Some((w.window, w.view, w.points.1, due, (frames, rgba.is_some() || gpu_painted == Some(true), presented)))
        });
        if let Some((window, view, height, due, (frames, painted, presented))) = inject {
            // SCRIPTC_HOST_TRACE_PAINT: the frame on the wall clock, with the document's matches for its selectors.
            crate::paint_trace::frame(frames, painted, paint_ms, presented, |selector| {
                crate::dom::with_document_quiet(|doc| doc.query_selector_all(selector).map_or(0, |found| found.len()))
            });
            run_due(window, view, height, due);
        }
    }

    /// Does what an injection is due to do (`SCRIPTC_HOST_INJECT`): input through the real event queue (a background
    /// run's straight to the page: [`deliver`]), captures, dumps.
    fn run_due(window: Id, view: Id, height: f64, due: Vec<Injected>) {
        for i in due {
            if crate::paint_trace::on() {
                crate::paint_trace::posted(&format!("{i:?}"));
            }
            match i {
                Injected::Click(x, y) => unsafe { post_click(window, view, height, 0, x, y) },
                Injected::ControlClick(x, y) => unsafe { post_click(window, view, height, 1 << 18, x, y) },
                Injected::ClickText(text) => match dom::text_center(&text) {
                    Some((x, y)) => unsafe { post_click(window, view, height, 0, x, y) },
                    None => eprintln!("scriptc-host window: no element with the text {text:?} to click"),
                },
                Injected::Choose(index) => dom::select_element::choose_next(index),
                Injected::Mouse(kind, x, y) => unsafe {
                    let down = INJECTED_DOWN.load(Ordering::Relaxed);
                    post_mouse(window, view, height, if kind == MOVED && down & 1 != 0 { LEFT_DRAGGED } else { kind }, 0, x, y);
                    match kind {
                        LEFT_DOWN => INJECTED_DOWN.fetch_or(1, Ordering::Relaxed),
                        LEFT_UP => INJECTED_DOWN.fetch_and(!1, Ordering::Relaxed),
                        RIGHT_DOWN => INJECTED_DOWN.fetch_or(2, Ordering::Relaxed),
                        RIGHT_UP => INJECTED_DOWN.fetch_and(!2, Ordering::Relaxed),
                        _ => 0,
                    };
                },
                Injected::Wheel(x, y, notches) => {
                    push(Input::Pointer { kind: PointerKind::Wheel { dx: 0.0, dy: notches * 100.0 }, x, y, button: 0, buttons: 0, mods: mods(0), touch: None });
                    eprintln!("scriptc-host window: a wheel of {notches} notches at ({x}, {y})");
                }
                Injected::Chord(chars, code, flags) => unsafe { post_key(window, view, height, &chars, code, flags) },
                Injected::Key(chars, code) => unsafe { post_key(window, view, height, &chars, code, 0) },
                Injected::KeyHeld(chars, code, down) => unsafe { post_key_edge(window, view, height, &chars, code, down) },
                Injected::Resize(w, h) => unsafe {
                    let _: () = msg_send![window, setContentSize: NSSize::new(w, h)];
                    eprintln!("scriptc-host window: resized the content to {w}x{h}");
                },
                Injected::Capture => {
                    if let Ok(path) = std::env::var("SCRIPTC_HOST_CAPTURE") {
                        render_into(true, Some(path));
                    }
                }
                Injected::Reopen => {
                    let visible = !is_hidden();
                    REOPEN.with(|r| r.set(Some(visible)));
                }
                Injected::CloseButton => unsafe {
                    let _: () = msg_send![window, performClose: std::ptr::null_mut::<AnyObject>()];
                },
                Injected::Order(front) => unsafe {
                    if front {
                        let _: () = msg_send![window, orderFrontRegardless];
                    } else {
                        let _: () = msg_send![window, orderBack: std::ptr::null_mut::<AnyObject>()];
                    }
                },
                Injected::Dump => {
                    if let Ok(path) = std::env::var("SCRIPTC_HOST_CAPTURE") {
                        let path = format!("{path}.html");
                        match std::fs::write(&path, dom::document_html()) {
                            Ok(()) => eprintln!("scriptc-host window: dumped the document to {path}"),
                            Err(e) => eprintln!("scriptc-host window: dump {path}: {e}"),
                        }
                    }
                }
            }
        }
    }

    /// The option the user chose in a menu, by its place.
    static CHOSEN: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(-1);

    extern "C-unwind" fn chose(_this: &AnyObject, _cmd: objc2::runtime::Sel, item: Id) {
        let tag: isize = unsafe { msg_send![item, tag] };
        CHOSEN.store(tag, Ordering::Relaxed);
    }

    /// The system's menu over a drop-down at `[x, y, width, height]` (CSS px), the selected option's line on it: the
    /// option chosen, once the menu is closed.
    pub fn choose_from_menu(lines: &[dom::select_element::Line], selected: Option<usize>, [x, y, width, height]: [f64; 4]) -> Option<usize> {
        let (view, below) = WIN.with(|w| w.borrow().as_ref().map(|w| (w.view, w.points.1 - y)))?;
        objc2::rc::autoreleasepool(|_| unsafe {
            static TARGET: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
            let target = *TARGET.get_or_init(|| {
                let mut class = objc2::runtime::ClassBuilder::new(c"ScriptcMenuTarget", class!(NSObject)).expect("the menu's target class");
                class.add_method(objc2::sel!(choose:), chose as extern "C-unwind" fn(_, _, _));
                let target: Id = msg_send![class.register(), new];
                target as usize
            }) as Id;
            let menu: Id = msg_send![class!(NSMenu), new];
            let _: () = msg_send![menu, setAutoenablesItems: false];
            let _: () = msg_send![menu, setMinimumWidth: width];
            let mut over: Id = std::ptr::null_mut();
            for line in lines {
                let (title, none) = (ns_string(&line.label), ns_string(""));
                let item: Id = msg_send![class!(NSMenuItem), alloc];
                let item: Id = msg_send![item, initWithTitle: &*title, action: objc2::sel!(choose:), keyEquivalent: &*none];
                let _: () = msg_send![item, setTarget: target];
                let _: () = msg_send![item, setEnabled: line.enabled];
                let _: () = msg_send![item, setTag: isize::try_from(line.index).unwrap_or(-1)];
                if !line.heading && Some(line.index) == selected {
                    let _: () = msg_send![item, setState: 1isize];
                    over = item;
                }
                let _: () = msg_send![menu, addItem: item];
                let _: () = msg_send![item, release];
            }
            CHOSEN.store(-1, Ordering::Relaxed);
            // The line's middle on the control's.
            let location = NSPoint::new(x, below - (height - 22.0) / 2.0);
            let _: bool = msg_send![menu, popUpMenuPositioningItem: over, atLocation: location, inView: view];
            let _: () = msg_send![menu, release];
            usize::try_from(CHOSEN.load(Ordering::Relaxed)).ok()
        })
    }

    // ---- the application's menu bar (app_menu.rs) ------------------------------------------------------------------

    thread_local! {
        /// The menu bar's actions, by item tag, and its items with an id (for their check marks).
        static MENU_ACTIONS: RefCell<Vec<crate::app_menu::Action>> = const { RefCell::new(Vec::new()) };
        static MENU_ITEMS: RefCell<Vec<(u64, usize)>> = const { RefCell::new(Vec::new()) };
    }
    /// The app set a menu bar; a shortcut is being matched against it; an edit item matched it (the page takes the key).
    static MENU_SET: AtomicBool = AtomicBool::new(false);
    static MENU_BY_KEY: AtomicBool = AtomicBool::new(false);
    static MENU_PASS: AtomicBool = AtomicBool::new(false);

    extern "C-unwind" fn menu_item(_this: &AnyObject, _cmd: objc2::runtime::Sel, item: Id) {
        use crate::app_menu::Action;
        let tag: isize = unsafe { msg_send![item, tag] };
        let Some(action) = MENU_ACTIONS.with(|a| usize::try_from(tag).ok().and_then(|t| a.borrow().get(t).cloned())) else { return };
        let by_key = MENU_BY_KEY.load(Ordering::Relaxed);
        match action {
            Action::None => {}
            Action::Handler(id) => {
                crate::app_menu::chosen(id, by_key);
                wake();
            }
            // A shortcut goes on to the page as pressed; a choice in the menu presses it.
            Action::Keys { key, mods } => {
                if by_key {
                    MENU_PASS.store(true, Ordering::Relaxed);
                } else {
                    press(&key, mods);
                }
            }
            Action::App(selector) => unsafe {
                let app: Id = msg_send![class!(NSApplication), sharedApplication];
                perform(app, selector);
            },
            Action::Window(selector) => {
                if let Some(window) = WIN.with(|w| w.borrow().as_ref().map(|w| w.window)) {
                    unsafe { perform(window, selector) };
                }
            }
        }
    }

    unsafe fn perform(target: Id, selector: &str) {
        let Ok(name) = std::ffi::CString::new(selector) else { return };
        let sel = objc2::runtime::Sel::register(&name);
        let _: Id = unsafe { msg_send![target, performSelector: sel, withObject: std::ptr::null_mut::<AnyObject>()] };
    }

    /// A key press for the page (down, then up): a character or a named key, with modifiers held.
    fn press(key: &str, mods: Mods) {
        let (chars, code) = match named_key(key) {
            Some(k) => k,
            None => {
                let Some(c) = key.chars().next() else { return };
                let Some(code) = key_code_of(c) else { return };
                (if mods.shift { c.to_ascii_uppercase() } else { c }.to_string(), code)
            }
        };
        let (key, code) = key_names(code, &chars);
        for down in [true, false] {
            push(Input::Key { down, key: key.clone(), code: code.clone(), mods, repeat: false });
        }
    }

    /// A shortcut's key equivalent: the character AppKit matches (a named key's function-key character).
    fn key_equivalent(key: &str) -> String {
        let f = |n: u32| char::from_u32(n).map(String::from).unwrap_or_default();
        match key {
            "Up" | "ArrowUp" => f(0xF700),
            "Down" | "ArrowDown" => f(0xF701),
            "Left" | "ArrowLeft" => f(0xF702),
            "Right" | "ArrowRight" => f(0xF703),
            "Home" => f(0xF729),
            "End" => f(0xF72B),
            "PageUp" => f(0xF72C),
            "PageDown" => f(0xF72D),
            "Delete" => f(0xF728),
            "Backspace" => "\u{8}".into(),
            "Enter" | "Return" => "\r".into(),
            "Escape" | "Esc" => "\u{1b}".into(),
            "Tab" => "\t".into(),
            "Space" => " ".into(),
            k if k.len() > 1 && k.starts_with('F') && k[1..].parse::<u32>().is_ok_and(|n| (1..=24).contains(&n)) => f(0xF703 + k[1..].parse::<u32>().unwrap_or(1)),
            k => k.to_lowercase(),
        }
    }

    unsafe fn build_menu(title: &str, items: &[crate::app_menu::Item], target: Id, app: Id, actions: &mut Vec<crate::app_menu::Action>, ids: &mut Vec<(u64, usize)>) -> Id {
        use crate::app_menu::{Kind, Special};
        unsafe {
            let menu: Id = msg_send![class!(NSMenu), alloc];
            let menu: Id = msg_send![menu, initWithTitle: &*ns_string(title)];
            let _: () = msg_send![menu, setAutoenablesItems: false];
            for item in items {
                let entry: Id = match &item.kind {
                    Kind::Separator => {
                        let s: Id = msg_send![class!(NSMenuItem), separatorItem];
                        let _: () = msg_send![menu, addItem: s];
                        continue;
                    }
                    Kind::Submenu(children, special) => {
                        let sub = build_menu(&item.label, children, target, app, actions, ids);
                        let entry: Id = msg_send![class!(NSMenuItem), alloc];
                        let entry: Id = msg_send![entry, initWithTitle: &*ns_string(&item.label), action: None::<objc2::runtime::Sel>, keyEquivalent: &*ns_string("")];
                        let _: () = msg_send![entry, setSubmenu: sub];
                        match special {
                            Special::Window => { let _: () = msg_send![app, setWindowsMenu: sub]; }
                            Special::Services => { let _: () = msg_send![app, setServicesMenu: sub]; }
                            Special::Help => { let _: () = msg_send![app, setHelpMenu: sub]; }
                            Special::None => {}
                        }
                        let _: () = msg_send![sub, release];
                        entry
                    }
                    Kind::Normal | Kind::Checkbox | Kind::Radio => {
                        let entry: Id = msg_send![class!(NSMenuItem), alloc];
                        let entry: Id = msg_send![entry, initWithTitle: &*ns_string(&item.label), action: objc2::sel!(menuItem:), keyEquivalent: &*ns_string(&key_equivalent(&item.key))];
                        let m = item.mods;
                        let mask = (usize::from(m.shift) << 17) | (usize::from(m.ctrl) << 18) | (usize::from(m.alt) << 19) | (usize::from(m.meta) << 20);
                        let _: () = msg_send![entry, setKeyEquivalentModifierMask: mask];
                        let _: () = msg_send![entry, setTarget: target];
                        let _: () = msg_send![entry, setTag: actions.len() as isize];
                        actions.push(item.action.clone());
                        if item.checked {
                            let _: () = msg_send![entry, setState: 1isize];
                        }
                        entry
                    }
                };
                let _: () = msg_send![entry, setEnabled: item.enabled];
                if !item.visible {
                    let _: () = msg_send![entry, setHidden: true];
                }
                if item.id != 0 {
                    ids.push((item.id, entry as usize));
                }
                let _: () = msg_send![menu, addItem: entry];
                let _: () = msg_send![entry, release];
            }
            menu
        }
    }

    /// The menu bar (app_menu.rs): `items`, or none.
    pub fn set_app_menu(items: Option<&[crate::app_menu::Item]>) {
        objc2::rc::autoreleasepool(|_| unsafe {
            static TARGET: std::sync::OnceLock<usize> = std::sync::OnceLock::new();
            let target = *TARGET.get_or_init(|| {
                let mut class = objc2::runtime::ClassBuilder::new(c"ScriptcAppMenuTarget", class!(NSObject)).expect("the menu bar's target class");
                class.add_method(objc2::sel!(menuItem:), menu_item as extern "C-unwind" fn(_, _, _));
                let target: Id = msg_send![class.register(), new];
                target as usize
            }) as Id;
            let app: Id = msg_send![class!(NSApplication), sharedApplication];
            let Some(items) = items else {
                let _: () = msg_send![app, setMainMenu: std::ptr::null_mut::<AnyObject>()];
                MENU_SET.store(false, Ordering::Relaxed);
                MENU_ACTIONS.with(|a| a.borrow_mut().clear());
                MENU_ITEMS.with(|i| i.borrow_mut().clear());
                return;
            };
            let (mut actions, mut ids) = (Vec::new(), Vec::new());
            let menu = build_menu("", items, target, app, &mut actions, &mut ids);
            let _: () = msg_send![app, setMainMenu: menu];
            let _: () = msg_send![menu, release];
            MENU_ACTIONS.with(|a| *a.borrow_mut() = actions);
            MENU_ITEMS.with(|i| *i.borrow_mut() = ids);
            MENU_SET.store(true, Ordering::Relaxed);
        });
    }

    pub fn set_app_menu_checked(id: u64, checked: bool) {
        let entries: Vec<usize> = MENU_ITEMS.with(|i| i.borrow().iter().filter(|(i, _)| *i == id).map(|(_, e)| *e).collect());
        for entry in entries {
            let _: () = unsafe { msg_send![entry as Id, setState: isize::from(checked)] };
        }
    }

    /// A key press with Command or Control held, matched against the menu bar first: true when an item took it (an
    /// edit item's shortcut goes on to the page).
    unsafe fn menu_takes(app: Id, event: Id) -> bool {
        if !MENU_SET.load(Ordering::Relaxed) {
            return false;
        }
        unsafe {
            let menu: Id = msg_send![app, mainMenu];
            if menu.is_null() {
                return false;
            }
            MENU_BY_KEY.store(true, Ordering::Relaxed);
            MENU_PASS.store(false, Ordering::Relaxed);
            let taken: bool = msg_send![menu, performKeyEquivalent: event];
            MENU_BY_KEY.store(false, Ordering::Relaxed);
            taken && !MENU_PASS.swap(false, Ordering::Relaxed)
        }
    }

    /// The virtual key code of a letter or digit (a US layout), the reverse of [`key_names`]' table.
    fn key_code_of(c: char) -> Option<u16> {
        const KEYS: &str = "asdfhgzxcv bqweryt123465=97-80]ou[ip lj'k;\\,/nm.";
        let c = c.to_ascii_lowercase();
        KEYS.chars().position(|k| k == c && k != ' ').map(|i| i as u16)
    }

    /// The named keys the injector knows (`key:Escape`, `down:Space`): characters and macOS virtual key code.
    fn named_key(name: &str) -> Option<(String, u16)> {
        let (chars, code) = match name {
            "Escape" => ("\u{1b}", 53),
            "Tab" => ("\t", 48),
            "Space" => (" ", 49),
            "Enter" => ("\r", 36),
            "Backspace" => ("\u{7f}", 51),
            "Delete" => ("", 117),
            "ArrowLeft" => ("", 123),
            "ArrowRight" => ("", 124),
            "ArrowDown" => ("", 125),
            "ArrowUp" => ("", 126),
            "Home" => ("", 115),
            "End" => ("", 119),
            "PageUp" => ("", 116),
            "PageDown" => ("", 121),
            "F1" => ("", 122),
            "F2" => ("", 120),
            "F8" => ("", 100),
            "F12" => ("", 111),
            _ => return None,
        };
        Some((chars.to_string(), code))
    }

    /// An injected event's way to the page. A shown window's goes through AppKit's queue, as real input does. A
    /// background run's (SCRIPTC_HOST_BACKGROUND=1) goes straight to the page's input, through the queue's own handling
    /// ([`take_input`]): its window is opened behind every other, and while another app is in front (a remote desktop
    /// session, a call) it is not the key window of an active app, so AppKit hands the page none of the events posted to
    /// it (12-11: the todometer scenarios that click or type got nothing). Nothing is activated or ordered forward
    /// either way. Real input is not injected and keeps its way.
    unsafe fn deliver(view: Id, height: f64, event: Id) {
        unsafe {
            if event.is_null() {
                return;
            }
            let app = APP.load(Ordering::Acquire);
            if BACKGROUND_RUN.load(Ordering::Relaxed) {
                take_input(app, event, view, height);
            } else {
                let _: () = msg_send![app, postEvent: event, atStart: false];
            }
        }
    }

    /// One edge of a held key (`down:` or `up:`), delivered to the window ([`deliver`]).
    unsafe fn post_key_edge(window: Id, view: Id, height: f64, chars: &str, code: u16, down: bool) {
        unsafe {
            let number: isize = msg_send![window, windowNumber];
            let s = ns_string(chars);
            let kind = if down { KEY_DOWN } else { KEY_UP };
            let event: Id = msg_send![class!(NSEvent), keyEventWithType: kind, location: NSPoint::new(0.0, 0.0), modifierFlags: 0usize, timestamp: 0.0f64, windowNumber: number, context: std::ptr::null_mut::<AnyObject>(), characters: &*s, charactersIgnoringModifiers: &*s, isARepeat: false, keyCode: code];
            deliver(view, height, event);
            eprintln!("scriptc-host window: key {chars:?} (key code {code}) {}", if down { "down" } else { "up" });
        }
    }

    /// A key press delivered to the window (down, then up; [`deliver`]).
    unsafe fn post_key(window: Id, view: Id, height: f64, chars: &str, code: u16, flags: usize) {
        unsafe {
            let number: isize = msg_send![window, windowNumber];
            let s = ns_string(chars);
            for kind in [KEY_DOWN, KEY_UP] {
                let event: Id = msg_send![class!(NSEvent), keyEventWithType: kind, location: NSPoint::new(0.0, 0.0), modifierFlags: flags, timestamp: 0.0f64, windowNumber: number, context: std::ptr::null_mut::<AnyObject>(), characters: &*s, charactersIgnoringModifiers: &*s, isARepeat: false, keyCode: code];
                deliver(view, height, event);
            }
            eprintln!("scriptc-host window: posted key {chars:?} (key code {code})");
        }
    }

    /// A left click at CSS px (x, y): a mouse down and up delivered to the window ([`deliver`]: the real input path in a
    /// shown window).
    unsafe fn post_click(window: Id, view: Id, height: f64, flags: usize, x: f64, y: f64) {
        unsafe {
            post_mouse(window, view, height, LEFT_DOWN, flags, x, y);
            post_mouse(window, view, height, LEFT_UP, flags, x, y);
        }
    }

    /// One mouse event at CSS px (x, y), delivered to the window ([`deliver`]).
    unsafe fn post_mouse(window: Id, view: Id, height: f64, kind: usize, flags: usize, x: f64, y: f64) {
        unsafe {
            let in_view = NSPoint::new(x, height - y);
            let at: NSPoint = msg_send![view, convertPoint: in_view, toView: std::ptr::null_mut::<AnyObject>()];
            let number: isize = msg_send![window, windowNumber];
            let event: Id = msg_send![class!(NSEvent), mouseEventWithType: kind, location: at, modifierFlags: flags, timestamp: 0.0f64, windowNumber: number, context: std::ptr::null_mut::<AnyObject>(), eventNumber: 0isize, clickCount: 1isize, pressure: 1.0f32];
            deliver(view, height, event);
            let what = match kind {
                LEFT_DOWN => "press",
                LEFT_UP => "release",
                RIGHT_DOWN => "right press",
                RIGHT_UP => "right release",
                _ => "move",
            };
            eprintln!("scriptc-host window: posted a {what} at ({x}, {y})");
        }
    }

    #[allow(dead_code)]
    pub fn closed() -> bool {
        CLOSED.with(|c| c.get())
    }
}
