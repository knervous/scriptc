//! `navigator.gpu`: WebGPU as a page's JavaScript sees it, on wgpu. Every interface is a host object ([`Obj`]) over the
//! wgpu value it stands for; descriptors are read from the program's plain objects.
//!
//! - **One device.** The process has one wgpu device: the window's, which also paints the document, so a canvas's frames
//!   need no copy between devices (a windowless run makes one of its own). Each `requestDevice()` answers a GPUDevice of
//!   its own over it, with the features and limits it asked for; `destroy()` ends that GPUDevice and leaves the others.
//! - **Errors never end the process.** wgpu reports an error on the thread that made the call; it goes to the GPUDevice
//!   whose call is running ([`guard`]): to its innermost matching error scope, or to `uncapturederror`, fired by the
//!   loop's next turn ([`poll`]). A panic inside wgpu is reported the same way.
//! - **`writeBuffer`** copies through mapped memory kept across frames ([`Uploads`]).
//! - **Mapped ranges** are compiled ArrayBuffers over the mapped memory itself, detached by `unmap()`.
//! - **Promises** (mapAsync, onSubmittedWorkDone) settle on the loop: wgpu's callbacks leave their answer in
//!   [`DONE`], and [`poll`] settles them.

use std::cell::{Cell, RefCell};
use std::num::NonZeroU64;
use std::rc::Rc;
use std::sync::{Arc, Mutex, OnceLock};

use gpu_stream_wgpu::{map, parse, tables, wgpu};

use crate::abi::{self, HostVal};
use crate::objects::{self, Kind, Value};
use crate::values;

pub mod canvas;
mod times;

unsafe extern "C" {
    fn scr_host_alias_buffer(data: *mut u8, len: usize, out: *mut HostVal) -> i32;
    fn scr_host_alias_buffer_detach(program: u64);
}

/// The process's device (the module comment).
struct Shared {
    device: wgpu::Device,
    queue: wgpu::Queue,
}

fn shared() -> Option<&'static Shared> {
    static SHARED: OnceLock<Option<Shared>> = OnceLock::new();
    SHARED
        .get_or_init(|| {
            let (device, queue) = match crate::window::shared_device() {
                Some((device, queue, _, _)) => (device, queue),
                None => {
                    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle_from_env());
                    let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default())).ok()?;
                    let (required_features, required_limits) = gpu_stream_wgpu::web_device_asks(&adapter);
                    pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor { label: Some("scriptc-host page"), required_features, required_limits, ..Default::default() })).ok()?
                }
            };
            device.on_uncaptured_error(Arc::new(|e: wgpu::Error| {
                let (kind, message) = match e {
                    wgpu::Error::OutOfMemory { source } => (ErrorKind::OutOfMemory, source.to_string()),
                    wgpu::Error::Validation { description, .. } => (ErrorKind::Validation, description),
                    wgpu::Error::Internal { description, .. } => (ErrorKind::Internal, description),
                };
                report(kind, message);
            }));
            Some(Shared { device, queue })
        })
        .as_ref()
}

// ── errors ───────────────────────────────────────────────────────────────

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ErrorKind {
    Validation,
    OutOfMemory,
    Internal,
}

impl ErrorKind {
    fn filter(name: &str) -> Option<ErrorKind> {
        Some(match name {
            "validation" => ErrorKind::Validation,
            "out-of-memory" => ErrorKind::OutOfMemory,
            "internal" => ErrorKind::Internal,
            _ => return None,
        })
    }
    fn interface(self) -> &'static str {
        match self {
            ErrorKind::Validation => "GPUValidationError",
            ErrorKind::OutOfMemory => "GPUOutOfMemoryError",
            ErrorKind::Internal => "GPUInternalError",
        }
    }
}

thread_local! {
    /// The GPUDevice whose call is running: wgpu's errors are its errors.
    static CURRENT: RefCell<Option<Rc<Device>>> = const { RefCell::new(None) };
    /// [`captured`]'s first error while it runs.
    static CAPTURED: RefCell<Option<Option<(ErrorKind, String)>>> = const { RefCell::new(None) };
    /// The GPUDevices of this thread with uncaptured errors to fire.
    static UNCAPTURED: RefCell<Vec<(Rc<Device>, ErrorKind, String)>> = const { RefCell::new(Vec::new()) };
    /// Promises that wait for an answer in DONE: (its number, the promise, held, and what settles it).
    static WAITING: RefCell<Vec<(u64, Wait)>> = const { RefCell::new(Vec::new()) };
}

/// Answers of wgpu's callbacks (on whichever thread polled the device), by the number of the promise that waits.
static DONE: Mutex<Vec<(u64, Result<(), String>)>> = Mutex::new(Vec::new());
static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

fn answered(number: u64, answer: Result<(), String>) {
    DONE.lock().unwrap_or_else(|e| e.into_inner()).push((number, answer));
}

enum Wait {
    Map { promise: u64, buffer: Rc<Obj>, turn: u32 },
    Work { promise: u64 },
}

fn report(kind: ErrorKind, message: String) {
    let mut message = Some(message);
    if CAPTURED.with(|c| c.borrow_mut().as_mut().map(|c| c.get_or_insert_with(|| (kind, message.take().unwrap_or_default()))).is_some()) {
        return;
    }
    let message = message.unwrap_or_default();
    let device = CURRENT.try_with(|c| c.borrow().clone()).ok().flatten();
    let Some(device) = device else {
        eprintln!("scriptc-host gpu: {message}");
        return;
    };
    let mut scopes = device.scopes.borrow_mut();
    if let Some(scope) = scopes.iter_mut().rev().find(|s| s.0 == kind) {
        scope.1.get_or_insert((kind, message));
        return;
    }
    drop(scopes);
    UNCAPTURED.with(|u| u.borrow_mut().push((device, kind, message)));
}

/// Runs wgpu calls away from the page (a pool thread), answering their first error instead of reporting it.
fn captured<T>(call: impl FnOnce() -> T) -> (Option<T>, Option<(ErrorKind, String)>) {
    CAPTURED.with(|c| *c.borrow_mut() = Some(None));
    let made = std::panic::catch_unwind(std::panic::AssertUnwindSafe(call)).ok();
    (made, CAPTURED.with(|c| c.borrow_mut().take()).flatten())
}

/// Runs wgpu calls for `device`: their errors are its errors, and a panic in wgpu is a validation error.
fn guard<T>(device: &Rc<Device>, call: impl FnOnce() -> T) -> Option<T> {
    let outer = CURRENT.with(|c| c.replace(Some(device.clone())));
    let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(call));
    let out = match r {
        Ok(v) => Some(v),
        Err(panic) => {
            let text = panic.downcast_ref::<String>().cloned().or_else(|| panic.downcast_ref::<&str>().map(|s| s.to_string()));
            report(ErrorKind::Validation, text.unwrap_or_else(|| "a GPU call failed".into()));
            None
        }
    };
    CURRENT.with(|c| c.replace(outer));
    out
}

// ── objects ──────────────────────────────────────────────────────────────

/// A GPUDevice's state, shared by everything made from it.
pub struct Device {
    device: wgpu::Device,
    queue: wgpu::Queue,
    features: Vec<&'static str>,
    limits: Vec<(&'static str, f64)>,
    scopes: RefCell<Vec<(ErrorKind, Option<(ErrorKind, String)>)>>,
    /// The `lost` promise (held while the device's object lives).
    lost: Cell<u64>,
    destroyed: Cell<bool>,
    /// The `queue`, `features` and `limits` objects (held while the device's object lives).
    parts: Cell<[u64; 3]>,
    /// Its object, not held: the events' target.
    object: Cell<u64>,
    handler: Cell<u64>,
    listeners: RefCell<Vec<(String, u64)>>,
}

pub struct Obj {
    device: Option<Rc<Device>>,
    label: RefCell<String>,
    it: It,
}

struct Mapped {
    destroyed: bool,
    /// The map call a pending answer belongs to: unmap() while it is pending makes the answer stale.
    turn: u32,
    state: &'static str,
    offset: u64,
    size: u64,
    write: bool,
    /// Ranges given out: the compiled ArrayBuffer (held), its place, and wgpu's view, which keeps the range mapped.
    ranges: Vec<(u64, u64, u64, Range)>,
}

#[allow(dead_code)]
enum Range {
    Read(wgpu::BufferView),
    Write(wgpu::BufferViewMut),
}

/// A command a render bundle records: replayed into wgpu's bundle encoder at `finish()`.
enum BundleOp {
    Pipeline(wgpu::RenderPipeline),
    Group(u32, Option<wgpu::BindGroup>, Vec<u32>),
    Vertex(u32, Option<(wgpu::Buffer, u64, u64)>),
    Index(wgpu::Buffer, wgpu::IndexFormat, u64, u64),
    Draw([u32; 4]),
    DrawIndexed([u32; 3], i32, u32),
    DrawIndirect(wgpu::Buffer, u64, bool),
}

struct BundleState {
    colors: Vec<Option<wgpu::TextureFormat>>,
    depth: Option<wgpu::RenderBundleDepthStencil>,
    samples: u32,
    ops: Vec<BundleOp>,
}

enum It {
    Gpu,
    Adapter,
    Info,
    Limits(Vec<(&'static str, f64)>),
    Features(Vec<&'static str>),
    Device,
    Queue,
    Buffer(wgpu::Buffer, RefCell<Mapped>),
    Texture(wgpu::Texture),
    View(wgpu::TextureView),
    Sampler(wgpu::Sampler),
    GroupLayout(wgpu::BindGroupLayout),
    Group(wgpu::BindGroup),
    PipelineLayout(wgpu::PipelineLayout),
    Shader(wgpu::ShaderModule),
    RenderPipeline(wgpu::RenderPipeline),
    ComputePipeline(wgpu::ComputePipeline),
    Encoder(RefCell<Option<wgpu::CommandEncoder>>),
    Commands(RefCell<Option<wgpu::CommandBuffer>>),
    RenderPass(RefCell<Option<wgpu::RenderPass<'static>>>),
    ComputePass(RefCell<Option<wgpu::ComputePass<'static>>>),
    BundleEncoder(RefCell<Option<BundleState>>),
    Bundle(wgpu::RenderBundle),
    Queries(wgpu::QuerySet),
    Context(canvas::Context),
    Error(ErrorKind, String),
}

impl Obj {
    pub fn interface(&self) -> &'static str {
        match &self.it {
            It::Gpu => "GPU",
            It::Adapter => "GPUAdapter",
            It::Info => "GPUAdapterInfo",
            It::Limits(_) => "GPUSupportedLimits",
            It::Features(_) => "GPUSupportedFeatures",
            It::Device => "GPUDevice",
            It::Queue => "GPUQueue",
            It::Buffer(..) => "GPUBuffer",
            It::Texture(_) => "GPUTexture",
            It::View(_) => "GPUTextureView",
            It::Sampler(_) => "GPUSampler",
            It::GroupLayout(_) => "GPUBindGroupLayout",
            It::Group(_) => "GPUBindGroup",
            It::PipelineLayout(_) => "GPUPipelineLayout",
            It::Shader(_) => "GPUShaderModule",
            It::RenderPipeline(_) => "GPURenderPipeline",
            It::ComputePipeline(_) => "GPUComputePipeline",
            It::Encoder(_) => "GPUCommandEncoder",
            It::Commands(_) => "GPUCommandBuffer",
            It::RenderPass(_) => "GPURenderPassEncoder",
            It::ComputePass(_) => "GPUComputePassEncoder",
            It::BundleEncoder(_) => "GPURenderBundleEncoder",
            It::Bundle(_) => "GPURenderBundle",
            It::Queries(_) => "GPUQuerySet",
            It::Context(_) => "GPUCanvasContext",
            It::Error(kind, _) => kind.interface(),
        }
    }

    fn methods(&self) -> &'static [&'static str] {
        match &self.it {
            It::Gpu => &["requestAdapter", "getPreferredCanvasFormat"],
            It::Adapter => &["requestDevice"],
            It::Features(_) => &["has", "forEach", "keys", "values", "entries"],
            It::Device => &[
                "createBuffer", "createTexture", "createSampler", "createBindGroupLayout", "createPipelineLayout", "createBindGroup", "createShaderModule", "createRenderPipeline",
                "createComputePipeline", "createRenderPipelineAsync", "createComputePipelineAsync", "createCommandEncoder", "createRenderBundleEncoder", "createQuerySet",
                "pushErrorScope", "popErrorScope", "importExternalTexture", "destroy", "addEventListener", "removeEventListener",
            ],
            It::Queue => &["submit", "onSubmittedWorkDone", "writeBuffer", "writeTexture", "copyExternalImageToTexture"],
            It::Buffer(..) => &["mapAsync", "getMappedRange", "unmap", "destroy"],
            It::Texture(_) => &["createView", "destroy"],
            It::Shader(_) => &["getCompilationInfo"],
            It::RenderPipeline(_) | It::ComputePipeline(_) => &["getBindGroupLayout"],
            It::Queries(_) => &["destroy"],
            It::Context(_) => canvas::METHODS,
            It::Encoder(_) => &[
                "beginRenderPass", "beginComputePass", "copyBufferToBuffer", "copyBufferToTexture", "copyTextureToBuffer", "copyTextureToTexture", "clearBuffer", "resolveQuerySet",
                "finish", "pushDebugGroup", "popDebugGroup", "insertDebugMarker",
            ],
            It::RenderPass(_) => &[
                "setPipeline", "setBindGroup", "setImmediates", "setVertexBuffer", "setIndexBuffer", "draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect", "setViewport", "setScissorRect",
                "setBlendConstant", "setStencilReference", "executeBundles", "beginOcclusionQuery", "endOcclusionQuery", "end", "pushDebugGroup", "popDebugGroup", "insertDebugMarker",
            ],
            It::ComputePass(_) => &["setPipeline", "setBindGroup", "setImmediates", "dispatchWorkgroups", "dispatchWorkgroupsIndirect", "end", "pushDebugGroup", "popDebugGroup", "insertDebugMarker"],
            It::BundleEncoder(_) => &[
                "setPipeline", "setBindGroup", "setImmediates", "setVertexBuffer", "setIndexBuffer", "draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect", "finish", "pushDebugGroup", "popDebugGroup",
                "insertDebugMarker",
            ],
            _ => &[],
        }
    }

    pub fn is_error(&self) -> bool {
        matches!(self.it, It::Error(..))
    }

    fn dev(&self) -> Result<&Rc<Device>, String> {
        self.device.as_ref().ok_or_else(|| "Illegal invocation".to_string())
    }
}

fn object(device: Option<&Rc<Device>>, label: String, it: It) -> Value {
    Value::Object(objects::fresh(Kind::Gpu(Rc::new(Obj { device: device.cloned(), label: RefCell::new(label), it }))))
}

fn of(v: &Value) -> Option<Rc<Obj>> {
    let Value::Object(r) = v else { return None };
    match objects::kind_of(*r) {
        Some(Kind::Gpu(o)) => Some(o),
        _ => None,
    }
}

/// `navigator.gpu`: one object for the page's life; undefined without a GPU.
pub fn navigator_gpu() -> Value {
    thread_local!(static GPU: Cell<u64> = const { Cell::new(0) });
    if GPU.get() == 0 {
        let Value::Object(r) = object(None, String::new(), It::Gpu) else { return Value::Undefined };
        objects::retain(r);
        GPU.set(r);
    }
    Value::Object(GPU.get())
}

pub fn freed(o: &Rc<Obj>) {
    match (&o.it, &o.device) {
        (It::Device, Some(d)) => {
            d.object.set(0);
            for r in d.parts.replace([0; 3]).into_iter().chain([d.lost.replace(0)]).filter(|r| *r != 0) {
                objects::release(r);
            }
            for c in std::mem::take(&mut *d.listeners.borrow_mut()).into_iter().map(|(_, c)| c).chain([d.handler.replace(0)]).filter(|c| *c != 0) {
                abi::closure_release(c);
            }
        }
        (It::Buffer(buffer, mapped), _) => unmap_ranges(buffer, mapped, false),
        _ => {}
    }
}

const INTERFACES: &[&str] = &[
    "GPU", "GPUAdapter", "GPUAdapterInfo", "GPUSupportedLimits", "GPUSupportedFeatures", "GPUDevice", "GPUQueue", "GPUBuffer", "GPUTexture", "GPUTextureView", "GPUSampler",
    "GPUBindGroupLayout", "GPUBindGroup", "GPUPipelineLayout", "GPUShaderModule", "GPURenderPipeline", "GPUComputePipeline", "GPUCommandEncoder", "GPUCommandBuffer",
    "GPURenderPassEncoder", "GPUComputePassEncoder", "GPURenderBundleEncoder", "GPURenderBundle", "GPUQuerySet", "GPUCanvasContext", "GPUError", "GPUValidationError", "GPUOutOfMemoryError",
    "GPUInternalError", "GPUBufferUsage", "GPUTextureUsage", "GPUShaderStage", "GPUMapMode", "GPUColorWrite",
];

/// The window's WebGPU names: the interfaces (instanceof targets) and the tables of flags.
pub fn global(name: &str) -> Option<&'static str> {
    INTERFACES.iter().copied().find(|i| *i == name)
}

/// `GPUBufferUsage.VERTEX` and the other flags.
pub fn constant(table: &str, name: &str) -> Option<Value> {
    let names: &[&str] = match table {
        "GPUBufferUsage" => &["MAP_READ", "MAP_WRITE", "COPY_SRC", "COPY_DST", "INDEX", "VERTEX", "UNIFORM", "STORAGE", "INDIRECT", "QUERY_RESOLVE"],
        "GPUTextureUsage" => &["COPY_SRC", "COPY_DST", "TEXTURE_BINDING", "STORAGE_BINDING", "RENDER_ATTACHMENT", "TRANSIENT_ATTACHMENT"],
        "GPUShaderStage" => &["VERTEX", "FRAGMENT", "COMPUTE"],
        "GPUMapMode" => &["READ", "WRITE"],
        "GPUColorWrite" => &["RED", "GREEN", "BLUE", "ALPHA", "ALL"],
        _ => return None,
    };
    let at = names.iter().position(|n| *n == name)?;
    Some(Value::Number(if name == "ALL" { 15.0 } else { f64::from(1u32 << at) }))
}

// ── descriptors ──────────────────────────────────────────────────────────

/// A descriptor: the program's plain object, or nothing (every member absent).
#[derive(Clone, Copy)]
struct Dict(Option<u64>);

/// An instance of one of the program's classes where a dictionary is read (`new TextureDescriptor()`, also inside another
/// descriptor): its own fields, as a plain object dropped once the call's result is out. Any other value is itself.
fn plain(v: Value) -> Value {
    match v {
        Value::Program(id) if values::program_bytes(id).is_none() => crate::channels::program_fields(id).map_or(v, |fields| {
            objects::release_value_after_return(Value::Object(fields));
            Value::Object(fields)
        }),
        v => v,
    }
}

impl Dict {
    fn of(v: Option<&Value>) -> Dict {
        Dict(match v {
            Some(Value::Object(r)) => Some(*r),
            Some(Value::Program(id)) => match plain(Value::Program(*id)) {
                Value::Object(r) => Some(r),
                _ => None,
            },
            _ => None,
        })
    }
    /// (A page object serves as a dictionary too: `size: canvas`.)
    fn get(self, name: &str) -> Value {
        let Some(r) = self.0 else { return Value::Undefined };
        plain(values::get(r, name).unwrap_or_else(|_| objects::get(r, name).ok()).unwrap_or(Value::Undefined))
    }
    fn has(self, name: &str) -> bool {
        !matches!(self.get(name), Value::Undefined)
    }
    fn dict(self, name: &str) -> Option<Dict> {
        match self.get(name) {
            Value::Object(r) => Some(Dict(Some(r))),
            _ => None,
        }
    }
    fn num(self, name: &str) -> Option<f64> {
        match self.get(name) {
            Value::Undefined => None,
            v => Some(values::to_number(&v)),
        }
    }
    fn u32(self, name: &str, or: u32) -> u32 {
        self.num(name).map_or(or, |n| n as u32)
    }
    fn u64(self, name: &str, or: u64) -> u64 {
        self.num(name).map_or(or, |n| n as u64)
    }
    fn f32(self, name: &str, or: f32) -> f32 {
        self.num(name).map_or(or, |n| n as f32)
    }
    fn flag(self, name: &str) -> bool {
        values::truthy(&self.get(name))
    }
    fn str(self, name: &str) -> Option<String> {
        match self.get(name) {
            Value::Undefined => None,
            Value::Str(s) => Some(s),
            v => Some(objects::to_display(&v)),
        }
    }
    fn label(self) -> String {
        self.str("label").unwrap_or_default()
    }
    fn list(self, name: &str) -> Vec<Value> {
        match self.get(name) {
            Value::Object(r) => values::items_of(r).into_iter().map(plain).collect(),
            _ => Vec::new(),
        }
    }
    fn gpu(self, name: &str) -> Option<Rc<Obj>> {
        of(&self.get(name))
    }
}

/// An enum member by its WebGPU name: absent is `or`, and a name WebGPU does not have is a TypeError, as in a browser.
fn word<T: gpu_stream_wgpu::Named>(d: Dict, name: &str, or: T) -> Result<T, String> {
    Ok(word_opt(d, name)?.unwrap_or(or))
}

fn word_opt<T: gpu_stream_wgpu::Named>(d: Dict, name: &str) -> Result<Option<T>, String> {
    let Some(s) = d.str(name) else { return Ok(None) };
    parse(&s).map(Some).ok_or_else(|| unknown(name, &s))
}

fn unknown(name: &str, s: &str) -> String {
    format!("Failed to read the '{name}' property: The provided value '{s}' is not a valid enum value.")
}

fn needs(name: &str, interface: &str) -> String {
    format!("Failed to read the '{name}' property: The provided value is not of type '{interface}'.")
}

fn extent(v: &Value) -> wgpu::Extent3d {
    let v = &plain(v.clone());
    let Value::Object(r) = v else { return wgpu::Extent3d::default() };
    if values::is_array(*r) || values::bytes_view(*r).is_some() {
        let at = numbers(v);
        let n = |i: usize| at.get(i).map_or(1, |n| *n as u32);
        return wgpu::Extent3d { width: n(0), height: n(1), depth_or_array_layers: n(2) };
    }
    let d = Dict(Some(*r));
    wgpu::Extent3d { width: d.u32("width", 1), height: d.u32("height", 1), depth_or_array_layers: d.u32("depthOrArrayLayers", 1) }
}

fn origin(v: &Value) -> wgpu::Origin3d {
    let v = &plain(v.clone());
    let Value::Object(r) = v else { return wgpu::Origin3d::ZERO };
    if values::is_array(*r) {
        let at = numbers(v);
        let n = |i: usize| at.get(i).map_or(0, |n| *n as u32);
        return wgpu::Origin3d { x: n(0), y: n(1), z: n(2) };
    }
    let d = Dict(Some(*r));
    wgpu::Origin3d { x: d.u32("x", 0), y: d.u32("y", 0), z: d.u32("z", 0) }
}

fn color(v: &Value) -> wgpu::Color {
    let v = &plain(v.clone());
    let Value::Object(r) = v else { return wgpu::Color::TRANSPARENT };
    if values::is_array(*r) || values::bytes_view(*r).is_some() {
        let at = numbers(v);
        let n = |i: usize| at.get(i).copied().unwrap_or(0.0);
        return wgpu::Color { r: n(0), g: n(1), b: n(2), a: n(3) };
    }
    let d = Dict(Some(*r));
    let n = |name| d.num(name).unwrap_or(0.0);
    wgpu::Color { r: n("r"), g: n("g"), b: n("b"), a: n("a") }
}

/// A sequence of numbers: an array, or a typed array.
fn numbers(v: &Value) -> Vec<f64> {
    let Value::Object(r) = v else { return Vec::new() };
    match values::bytes_of(*r) {
        Some((elem, data)) => values::typed_array_numbers(elem, &data),
        None => values::items_of(*r).iter().map(values::to_number).collect(),
    }
}

/// A BufferSource's bytes in place (valid until the program runs again), and its element's size.
fn source(v: Option<&Value>) -> Option<(*const u8, usize, usize)> {
    match v {
        Some(Value::Object(r)) => match values::bytes_storage(*r) {
            Some((data, len)) => Some((data.cast_const(), len, values::elem_of(*r).map_or(1, values::elem_size))),
            None => values::bytes_view(*r).map(|(elem, data, len)| (data, len, values::elem_size(elem))),
        },
        Some(Value::Program(r)) => values::program_bytes(*r).map(|(data, len)| (data, len, 1)),
        _ => None,
    }
}

fn arg_num(args: &[Value], i: usize, or: f64) -> f64 {
    match args.get(i) {
        None | Some(Value::Undefined) => or,
        Some(Value::Number(n)) => *n,
        Some(v) => values::to_number(v),
    }
}
fn arg_u32(args: &[Value], i: usize, or: u32) -> u32 {
    arg_num(args, i, f64::from(or)) as u32
}
fn arg_u64(args: &[Value], i: usize, or: u64) -> u64 {
    arg_num(args, i, or as f64) as u64
}

// ── members ──────────────────────────────────────────────────────────────

pub fn get(o: &Rc<Obj>, name: &str) -> Option<Value> {
    if name == "label" {
        return matches!(o.device, Some(_)).then(|| Value::Str(o.label.borrow().clone()));
    }
    let n = |v: u32| Some(Value::Number(f64::from(v)));
    match (&o.it, name) {
        (It::Gpu, "wgslLanguageFeatures") => {
            thread_local!(static WGSL: Cell<u64> = const { Cell::new(0) });
            if WGSL.get() == 0 {
                let Value::Object(r) = object(None, String::new(), It::Features(WGSL_FEATURES.to_vec())) else { return None };
                objects::retain(r);
                WGSL.set(r);
            }
            Some(Value::Object(WGSL.get()))
        }
        (It::Adapter, "features") => Some(object(None, String::new(), It::Features(adapter_features()))),
        (It::Adapter, "limits") => Some(object(None, String::new(), It::Limits(adapter_limits()))),
        (It::Adapter, "info") => Some(object(None, String::new(), It::Info)),
        (It::Adapter, "isFallbackAdapter") | (It::Info, "isFallbackAdapter") => Some(Value::Bool(false)),
        (It::Info, _) => info(name),
        (It::Limits(l), _) => l.iter().find(|(k, _)| *k == name).map(|(_, v)| Value::Number(*v)),
        (It::Features(f), "size") => Some(Value::Number(f.len() as f64)),
        (It::Error(_, m), "message") => Some(Value::Str(m.clone())),
        (It::Device, _) => {
            let d = o.device.as_ref()?;
            let parts = d.parts.get();
            match name {
                "queue" => Some(Value::Object(parts[0])),
                "features" => Some(Value::Object(parts[1])),
                "limits" => Some(Value::Object(parts[2])),
                "adapterInfo" => Some(object(None, String::new(), It::Info)),
                "lost" => Some(Value::Object(d.lost.get())),
                "onuncapturederror" => Some(if d.handler.get() == 0 { Value::Null } else { Value::Closure(d.handler.get()) }),
                _ => None,
            }
        }
        (It::Buffer(b, _), "size") => Some(Value::Number(b.size() as f64)),
        (It::Buffer(b, _), "usage") => n(b.usage().bits()),
        (It::Buffer(_, m), "mapState") => Some(Value::Str(m.borrow().state.into())),
        (It::Texture(t), _) => match name {
            "width" => n(t.width()),
            "height" => n(t.height()),
            "depthOrArrayLayers" => n(t.depth_or_array_layers()),
            "mipLevelCount" => n(t.mip_level_count()),
            "sampleCount" => n(t.sample_count()),
            "dimension" => Some(Value::Str(match t.dimension() {
                wgpu::TextureDimension::D1 => "1d",
                wgpu::TextureDimension::D2 => "2d",
                wgpu::TextureDimension::D3 => "3d",
            }.into())),
            "format" => Some(Value::Str(format_name(t.format()))),
            "usage" => n(t.usage().bits()),
            _ => None,
        },
        (It::Context(c), _) => canvas::get(c, name),
        _ => None,
    }
}

/// A texture format's WebGPU name.
fn format_name(f: wgpu::TextureFormat) -> String {
    tables::TEXTURE_FORMATS.iter().find(|n| parse::<wgpu::TextureFormat>(n) == Some(f)).map_or_else(|| format!("{f:?}").to_lowercase(), |n| n.to_string())
}

/// WGSL's language extensions that naga has.
const WGSL_FEATURES: &[&str] = &["readonly_and_readwrite_storage_textures", "packed_4x8_integer_dot_product", "pointer_composite_access"];

fn adapter_features() -> Vec<&'static str> {
    let Some(s) = shared() else { return Vec::new() };
    let have = s.device.features();
    std::iter::once("core-features-and-limits").chain(tables::FEATURES.iter().copied().filter(|n| map::feature(n).is_some_and(|f| have.contains(f)))).collect()
}

fn adapter_limits() -> Vec<(&'static str, f64)> {
    let Some(s) = shared() else { return Vec::new() };
    limits_of(&s.device.limits())
}

/// GPUSupportedLimits' members. No immediates (maxImmediateSize 0, and no WGSL `immediate_address_space`): they are a
/// wgpu feature outside WebGPU's, which the window's device does not ask for.
fn limits_of(l: &wgpu::Limits) -> Vec<(&'static str, f64)> {
    let (buffers, textures) = (f64::from(l.max_storage_buffers_per_shader_stage), f64::from(l.max_storage_textures_per_shader_stage));
    gpu_stream_wgpu::LIMITS
        .iter()
        .copied()
        .zip(gpu_stream_wgpu::limit_values(l))
        .chain([
            ("maxBindGroupsPlusVertexBuffers", f64::from(l.max_bind_groups_plus_vertex_buffers)),
            ("maxImmediateSize", 0.0),
            ("maxStorageBuffersInVertexStage", buffers),
            ("maxStorageBuffersInFragmentStage", buffers),
            ("maxStorageTexturesInVertexStage", textures),
            ("maxStorageTexturesInFragmentStage", textures),
        ])
        .collect()
}

/// The limits a device has when it asks for none (WebGPU's defaults).
fn default_limits() -> Vec<(&'static str, f64)> {
    limits_of(&wgpu::Limits::default())
}

fn info(name: &str) -> Option<Value> {
    let i = shared()?.device.adapter_info();
    Some(Value::Str(match name {
        "vendor" => match i.vendor {
            0x1002 => "amd".into(),
            0x10de => "nvidia".into(),
            0x8086 => "intel".into(),
            0x13b5 => "arm".into(),
            0x5143 => "qualcomm".into(),
            _ if i.name.to_lowercase().contains("apple") => "apple".into(),
            _ => i.driver.to_lowercase(),
        },
        "architecture" => if i.name.to_lowercase().contains("apple") { "metal-3".into() } else { String::new() },
        "device" | "description" => String::new(),
        "subgroupMinSize" => return Some(Value::Number(f64::from(i.subgroup_min_size))),
        "subgroupMaxSize" => return Some(Value::Number(f64::from(i.subgroup_max_size))),
        _ => return None,
    }))
}

pub fn set(o: &Rc<Obj>, name: &str, value: &Value) -> Result<(), String> {
    match (&o.it, name) {
        (_, "label") => *o.label.borrow_mut() = objects::to_display(value),
        (It::Device, "onuncapturederror") => {
            let d = o.dev()?;
            let new = match value {
                Value::Closure(c) => {
                    abi::closure_retain(*c);
                    *c
                }
                _ => 0,
            };
            let old = d.handler.replace(new);
            if old != 0 {
                abi::closure_release(old);
            }
        }
        _ => {}
    }
    Ok(())
}

pub fn has_method(o: &Obj, name: &str) -> bool {
    o.methods().contains(&name)
}

fn resolved(v: &Value) -> Value {
    let p = values::new_promise();
    if let Value::Object(r) = p {
        values::settle(r, false, v);
    }
    p
}

fn rejected(name: &str, message: &str) -> Value {
    let p = values::new_promise();
    if let Value::Object(r) = p {
        values::settle(r, true, &values::new_error(name, message));
    }
    p
}

pub fn call(o: &Rc<Obj>, name: &str, args: &[Value]) -> Result<Value, String> {
    let done = Ok(Value::Undefined);
    match &o.it {
        // The calls a frame makes by the thousand come first.
        It::RenderPass(p) => return render_pass(o, p, name, args),
        It::BundleEncoder(b) => return bundle_encoder(o, b, name, args),
        It::ComputePass(p) => return compute_pass(o, p, name, args),
        It::Queue => return queue(o.dev()?, name, args),
        It::Encoder(e) => return encoder(o, e, name, args),
        It::Device => return device(o, name, args),
        It::Context(c) => return canvas::call(c, name, args),
        It::Gpu => match name {
            "requestAdapter" => return Ok(resolved(&if shared().is_some() { object(None, String::new(), It::Adapter) } else { Value::Null })),
            "getPreferredCanvasFormat" => return Ok(Value::Str("bgra8unorm".into())),
            _ => {}
        },
        It::Adapter if name == "requestDevice" => return Ok(request_device(Dict::of(args.first()))),
        It::Features(f) => {
            let all = || f.iter().map(|n| Value::Str(n.to_string())).collect::<Vec<_>>();
            match name {
                "has" => return Ok(Value::Bool(matches!(args.first(), Some(Value::Str(s)) if f.contains(&s.as_str())))),
                "forEach" => {
                    for v in all() {
                        values::call_value(args.first().unwrap_or(&Value::Undefined), None, &[v.clone(), v])?;
                    }
                    return done;
                }
                "keys" | "values" => return Ok(values::new_snapshot_iterator(all())),
                "entries" => return Ok(values::new_snapshot_iterator(all().into_iter().map(|v| values::new_array(&[v.clone(), v])).collect())),
                _ => {}
            }
        }
        It::Buffer(b, m) => match name {
            "mapAsync" => return Ok(map_async(o, b, m, args)),
            "getMappedRange" => return mapped_range(b, m, args),
            "unmap" => {
                unmap_ranges(b, m, true);
                return done;
            }
            "destroy" => {
                unmap_ranges(b, m, false);
                m.borrow_mut().destroyed = true;
                flush_uploads();
                b.destroy();
                return done;
            }
            _ => {}
        },
        It::Texture(t) => match name {
            "createView" => return create_view(o, t, Dict::of(args.first())),
            "destroy" => {
                canvas::destroyed(t);
                t.destroy();
                return done;
            }
            _ => {}
        },
        It::Shader(_) if name == "getCompilationInfo" => {
            let i = values::new_object();
            if let Value::Object(r) = i {
                values::set(r, "messages", values::new_array(&[]))?;
            }
            return Ok(resolved(&i));
        }
        It::RenderPipeline(_) | It::ComputePipeline(_) if name == "getBindGroupLayout" => {
            let d = o.dev()?;
            let i = arg_u32(args, 0, 0);
            let l = guard(d, || match &o.it {
                It::RenderPipeline(p) => p.get_bind_group_layout(i),
                It::ComputePipeline(p) => p.get_bind_group_layout(i),
                _ => unreachable!(),
            });
            return l.map(|l| object(Some(d), String::new(), It::GroupLayout(l))).ok_or_else(|| format!("Failed to execute 'getBindGroupLayout': no group {i}"));
        }
        It::Queries(_) if name == "destroy" => return done,
        _ => {}
    }
    Err(format!("{}.{name} is not a function", o.interface()))
}

fn request_device(desc: Dict) -> Value {
    let Some(s) = shared() else { return rejected("OperationError", "no GPU device") };
    let have = adapter_features();
    let mut features = vec!["core-features-and-limits"];
    for f in desc.list("requiredFeatures") {
        let f = objects::to_display(&f);
        match have.iter().find(|h| **h == f) {
            Some(h) if !features.contains(h) => features.push(h),
            Some(_) => {}
            None => return rejected("TypeError", &format!("Failed to execute 'requestDevice' on 'GPUAdapter': Unsupported feature: {f}")),
        }
    }
    let most = adapter_limits();
    let mut limits = default_limits();
    if let Some(Dict(Some(r))) = desc.dict("requiredLimits") {
        for name in values::own_keys(r) {
            let Some(v) = Dict(Some(r)).num(&name) else { continue };
            let Some(l) = limits.iter_mut().find(|(k, _)| *k == name) else {
                return rejected("OperationError", &format!("Failed to execute 'requestDevice' on 'GPUAdapter': The limit \"{name}\" with a non-undefined value is not recognized."));
            };
            let best = most.iter().find(|(k, _)| *k == name).map_or(0.0, |(_, v)| *v);
            let least = name.starts_with("min");
            if if least { v < best } else { v > best } {
                return rejected("OperationError", &format!("Failed to execute 'requestDevice' on 'GPUAdapter': Required {name} limit ({v}) is {} than the supported limit ({best}).", if least { "less" } else { "greater" }));
            }
            l.1 = if least { l.1.min(v) } else { l.1.max(v) };
        }
    }
    let d = Rc::new(Device {
        device: s.device.clone(),
        queue: s.queue.clone(),
        features,
        limits,
        scopes: RefCell::default(),
        lost: Cell::new(0),
        destroyed: Cell::new(false),
        parts: Cell::new([0; 3]),
        object: Cell::new(0),
        handler: Cell::new(0),
        listeners: RefCell::default(),
    });
    let held = |v: Value| {
        values::retain_value(&v);
        if let Value::Object(r) = v { r } else { 0 }
    };
    let queue_label = desc.dict("defaultQueue").map(Dict::label).unwrap_or_default();
    d.parts.set([
        held(object(Some(&d), queue_label, It::Queue)),
        held(object(None, String::new(), It::Features(d.features.clone()))),
        held(object(None, String::new(), It::Limits(d.limits.clone()))),
    ]);
    d.lost.set(held(values::new_promise()));
    let made = object(Some(&d), desc.label(), It::Device);
    if let Value::Object(r) = made {
        d.object.set(r);
    }
    resolved(&made)
}

fn device(o: &Rc<Obj>, name: &str, args: &[Value]) -> Result<Value, String> {
    let d = o.dev()?;
    let desc = Dict::of(args.first());
    let label = desc.label();
    let wl = (!label.is_empty()).then_some(label.as_str());
    let failed = || format!("Failed to execute '{name}' on 'GPUDevice'");
    Ok(match name {
        "createBuffer" => {
            let size = desc.u64("size", 0);
            let mapped = desc.flag("mappedAtCreation");
            if mapped && size % 4 != 0 {
                return Err(abi::throw(values::new_error("RangeError", &format!("{}: createBuffer failed, size ({size}) is not a multiple of 4", failed()))));
            }
            let usage = wgpu::BufferUsages::from_bits_truncate(desc.u32("usage", 0));
            let b = guard(d, || d.device.create_buffer(&wgpu::BufferDescriptor { label: wl, size, usage, mapped_at_creation: mapped })).ok_or_else(failed)?;
            let m = Mapped { destroyed: false, turn: 0, state: if mapped { "mapped" } else { "unmapped" }, offset: 0, size: if mapped { size } else { 0 }, write: true, ranges: Vec::new() };
            object(Some(d), label, It::Buffer(b, RefCell::new(m)))
        }
        "createTexture" => {
            let format = word::<wgpu::TextureFormat>(desc, "format", wgpu::TextureFormat::Rgba8Unorm)?;
            let dimension = match desc.str("dimension") {
                Some(s) => map::texture_dimension(&s).map_err(|_| unknown("dimension", &s))?,
                None => wgpu::TextureDimension::D2,
            };
            let view_formats = desc.list("viewFormats").iter().map(|f| { let f = objects::to_display(f); parse(&f).ok_or_else(|| unknown("viewFormats", &f)) }).collect::<Result<Vec<wgpu::TextureFormat>, _>>()?;
            let t = guard(d, || d.device.create_texture(&wgpu::TextureDescriptor {
                label: wl,
                size: extent(&desc.get("size")),
                mip_level_count: desc.u32("mipLevelCount", 1),
                sample_count: desc.u32("sampleCount", 1),
                dimension,
                format,
                usage: wgpu::TextureUsages::from_bits_truncate(desc.u32("usage", 0)),
                view_formats: &view_formats,
            }))
            .ok_or_else(failed)?;
            object(Some(d), label, It::Texture(t))
        }
        "createSampler" => {
            let clamp = wgpu::AddressMode::ClampToEdge;
            let desc = wgpu::SamplerDescriptor {
                label: wl,
                address_mode_u: word(desc, "addressModeU", clamp)?,
                address_mode_v: word(desc, "addressModeV", clamp)?,
                address_mode_w: word(desc, "addressModeW", clamp)?,
                mag_filter: word(desc, "magFilter", wgpu::FilterMode::Nearest)?,
                min_filter: word(desc, "minFilter", wgpu::FilterMode::Nearest)?,
                mipmap_filter: word(desc, "mipmapFilter", wgpu::MipmapFilterMode::Nearest)?,
                lod_min_clamp: desc.f32("lodMinClamp", 0.0),
                lod_max_clamp: desc.f32("lodMaxClamp", 32.0),
                compare: word_opt(desc, "compare")?,
                anisotropy_clamp: desc.u32("maxAnisotropy", 1) as u16,
                border_color: None,
            };
            let s = guard(d, || d.device.create_sampler(&desc)).ok_or_else(failed)?;
            object(Some(d), label, It::Sampler(s))
        }
        "createBindGroupLayout" => {
            let entries = desc.list("entries").iter().map(|e| layout_entry(Dict::of(Some(e)))).collect::<Result<Vec<_>, _>>()?;
            let l = guard(d, || d.device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor { label: wl, entries: &entries })).ok_or_else(failed)?;
            object(Some(d), label, It::GroupLayout(l))
        }
        "createPipelineLayout" => {
            let held: Vec<Option<Rc<Obj>>> = desc.list("bindGroupLayouts").iter().map(of).collect();
            let layouts: Vec<Option<&wgpu::BindGroupLayout>> = held.iter().map(|l| match l.as_deref() { Some(Obj { it: It::GroupLayout(l), .. }) => Some(l), _ => None }).collect();
            let l = guard(d, || d.device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: wl, bind_group_layouts: &layouts, ..Default::default() })).ok_or_else(failed)?;
            object(Some(d), label, It::PipelineLayout(l))
        }
        "createBindGroup" => {
            let layout = desc.gpu("layout");
            let Some(Obj { it: It::GroupLayout(layout), .. }) = layout.as_deref() else { return Err(needs("layout", "GPUBindGroupLayout")) };
            // (binding, the object, a buffer binding's offset and size); a texture as a resource is its default view.
            let held = desc
                .list("entries")
                .iter()
                .map(|e| {
                    let e = Dict::of(Some(e));
                    let r = e.get("resource");
                    let (o, offset, size) = match of(&r) {
                        Some(o) => (o, 0, None),
                        None => {
                            let b = Dict::of(Some(&r));
                            (b.gpu("buffer").ok_or_else(|| needs("resource", "GPUBindingResource"))?, b.u64("offset", 0), b.num("size").map(|n| n as u64))
                        }
                    };
                    let view = if let It::Texture(t) = &o.it { Some(t.create_view(&wgpu::TextureViewDescriptor::default())) } else { None };
                    Ok((e.u32("binding", 0), o, offset, size, view))
                })
                .collect::<Result<Vec<_>, String>>()?;
            let entries = held
                .iter()
                .map(|(binding, o, offset, size, view)| {
                    let resource = match (&o.it, view) {
                        (It::Buffer(b, _), _) => wgpu::BindingResource::Buffer(wgpu::BufferBinding { buffer: b, offset: *offset, size: size.and_then(NonZeroU64::new) }),
                        (It::Sampler(s), _) => wgpu::BindingResource::Sampler(s),
                        (It::View(v), _) | (It::Texture(_), Some(v)) => wgpu::BindingResource::TextureView(v),
                        _ => return Err(needs("resource", "GPUBindingResource")),
                    };
                    Ok(wgpu::BindGroupEntry { binding: *binding, resource })
                })
                .collect::<Result<Vec<_>, String>>()?;
            let g = guard(d, || d.device.create_bind_group(&wgpu::BindGroupDescriptor { label: wl, layout, entries: &entries })).ok_or_else(failed)?;
            object(Some(d), label, It::Group(g))
        }
        "createShaderModule" => {
            let code = desc.str("code").unwrap_or_default();
            let m = guard(d, || d.device.create_shader_module(wgpu::ShaderModuleDescriptor { label: wl, source: wgpu::ShaderSource::Wgsl(code.into()) })).ok_or_else(failed)?;
            object(Some(d), label, It::Shader(m))
        }
        "createRenderPipeline" | "createComputePipeline" => {
            let parts = if name == "createRenderPipeline" { render_pipeline(desc) } else { compute_pipeline(desc) }.map_err(|e| format!("{}: {e}", failed()))?;
            object(Some(d), label.clone(), guard(d, || parts.make(&d.device, &label)).ok_or_else(failed)?.it())
        }
        "createRenderPipelineAsync" | "createComputePipelineAsync" => match if name == "createRenderPipelineAsync" { render_pipeline(desc) } else { compute_pipeline(desc) } {
            Ok(parts) => pipeline_async(d, parts, label),
            Err(e) => rejected("TypeError", &format!("{}: {e}", failed())),
        },
        "createCommandEncoder" => {
            let e = guard(d, || d.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: wl })).ok_or_else(failed)?;
            object(Some(d), label, It::Encoder(RefCell::new(Some(e))))
        }
        "createRenderBundleEncoder" => {
            let colors = desc
                .list("colorFormats")
                .iter()
                .map(|f| match f {
                    Value::Null | Value::Undefined => Ok(None),
                    f => { let f = objects::to_display(f); parse(&f).map(Some).ok_or_else(|| unknown("colorFormats", &f)) }
                })
                .collect::<Result<Vec<Option<wgpu::TextureFormat>>, _>>()?;
            let depth = word_opt::<wgpu::TextureFormat>(desc, "depthStencilFormat")?.map(|format| wgpu::RenderBundleDepthStencil { format, depth_read_only: desc.flag("depthReadOnly"), stencil_read_only: desc.flag("stencilReadOnly") });
            object(Some(d), label, It::BundleEncoder(RefCell::new(Some(BundleState { colors, depth, samples: desc.u32("sampleCount", 1), ops: Vec::new() }))))
        }
        "createQuerySet" => {
            let ty = match desc.str("type").as_deref() {
                Some("occlusion") => wgpu::QueryType::Occlusion,
                Some("timestamp") => wgpu::QueryType::Timestamp,
                s => return Err(unknown("type", s.unwrap_or("undefined"))),
            };
            let q = guard(d, || d.device.create_query_set(&wgpu::QuerySetDescriptor { label: wl, ty, count: desc.u32("count", 0) })).ok_or_else(failed)?;
            object(Some(d), label, It::Queries(q))
        }
        "pushErrorScope" => {
            let filter = args.first().map(objects::to_display).unwrap_or_default();
            d.scopes.borrow_mut().push((ErrorKind::filter(&filter).ok_or_else(|| format!("{}: The provided value '{filter}' is not a valid enum value of type GPUErrorFilter.", failed()))?, None));
            Value::Undefined
        }
        "popErrorScope" => match d.scopes.borrow_mut().pop() {
            Some((_, Some((kind, message)))) => resolved(&object(None, String::new(), It::Error(kind, message))),
            Some(_) => resolved(&Value::Null),
            None => rejected("OperationError", "Failed to execute 'popErrorScope' on 'GPUDevice': No error scopes to pop"),
        },
        "destroy" => {
            if !d.destroyed.replace(true) {
                let info = values::new_object();
                if let Value::Object(r) = info {
                    values::set(r, "reason", Value::Str("destroyed".into()))?;
                    values::set(r, "message", Value::Str("Device was destroyed.".into()))?;
                }
                values::settle(d.lost.get(), false, &info);
            }
            Value::Undefined
        }
        "addEventListener" | "removeEventListener" => {
            if let Some(Value::Closure(c)) = args.get(1) {
                let kind = args.first().map(objects::to_display).unwrap_or_default();
                let mut listeners = d.listeners.borrow_mut();
                let at = listeners.iter().position(|(k, l)| *k == kind && l == c);
                match (name == "addEventListener", at) {
                    (true, None) => {
                        abi::closure_retain(*c);
                        listeners.push((kind, *c));
                    }
                    (false, Some(i)) => {
                        listeners.remove(i);
                        abi::closure_release(*c);
                    }
                    _ => {}
                }
            }
            Value::Undefined
        }
        _ => return Err(format!("GPUDevice.{name} is not a function")),
    })
}

fn layout_entry(e: Dict) -> Result<wgpu::BindGroupLayoutEntry, String> {
    let dimension = |d: Dict| match d.str("viewDimension") {
        Some(s) => map::view_dimension(&s).map_err(|_| unknown("viewDimension", &s)),
        None => Ok(wgpu::TextureViewDimension::D2),
    };
    let ty = if let Some(b) = e.dict("buffer") {
        let s = b.str("type").unwrap_or_else(|| "uniform".into());
        wgpu::BindingType::Buffer { ty: map::buffer_binding(&s).map_err(|_| unknown("type", &s))?, has_dynamic_offset: b.flag("hasDynamicOffset"), min_binding_size: NonZeroU64::new(b.u64("minBindingSize", 0)) }
    } else if let Some(s) = e.dict("sampler") {
        wgpu::BindingType::Sampler(word(s, "type", wgpu::SamplerBindingType::Filtering)?)
    } else if let Some(t) = e.dict("texture") {
        let s = t.str("sampleType").unwrap_or_else(|| "float".into());
        wgpu::BindingType::Texture { sample_type: map::sample_type(&s).map_err(|_| unknown("sampleType", &s))?, view_dimension: dimension(t)?, multisampled: t.flag("multisampled") }
    } else if let Some(t) = e.dict("storageTexture") {
        wgpu::BindingType::StorageTexture { access: word(t, "access", wgpu::StorageTextureAccess::WriteOnly)?, format: word(t, "format", wgpu::TextureFormat::Rgba8Unorm)?, view_dimension: dimension(t)? }
    } else {
        return Err("Failed to execute 'createBindGroupLayout' on 'GPUDevice': an entry names no binding layout".into());
    };
    Ok(wgpu::BindGroupLayoutEntry { binding: e.u32("binding", 0), visibility: wgpu::ShaderStages::from_bits_truncate(e.u32("visibility", 0)), ty, count: None })
}

/// A programmable stage: its module, entry point and constants.
struct Stage(wgpu::ShaderModule, Option<String>, Vec<(String, f64)>);

impl Stage {
    fn constants(&self) -> Vec<(&str, f64)> {
        self.2.iter().map(|(k, v)| (k.as_str(), *v)).collect()
    }
}

fn stage(s: Dict) -> Result<Stage, String> {
    let module = match s.gpu("module").as_deref() {
        Some(Obj { it: It::Shader(m), .. }) => m.clone(),
        _ => return Err(needs("module", "GPUShaderModule")),
    };
    let constants = s.dict("constants").and_then(|c| c.0).map_or_else(Vec::new, |r| values::own_keys(r).into_iter().filter_map(|k| Dict(Some(r)).num(&k).map(|v| (k, v))).collect());
    Ok(Stage(module, s.str("entryPoint"), constants))
}

/// `layout: "auto"` is None.
fn pipeline_layout(desc: Dict) -> Result<Option<wgpu::PipelineLayout>, String> {
    match desc.get("layout") {
        Value::Str(s) if s == "auto" => Ok(None),
        v => match of(&v).as_deref() {
            Some(Obj { it: It::PipelineLayout(l), .. }) => Ok(Some(l.clone())),
            _ => Err(needs("layout", "GPUPipelineLayout")),
        },
    }
}

/// A pipeline's descriptor, read: what making it needs, on this thread or another.
enum Pipeline {
    Render {
        layout: Option<wgpu::PipelineLayout>,
        vertex: Stage,
        buffers: Vec<Option<(u64, wgpu::VertexStepMode, Vec<wgpu::VertexAttribute>)>>,
        primitive: wgpu::PrimitiveState,
        depth_stencil: Option<wgpu::DepthStencilState>,
        multisample: wgpu::MultisampleState,
        fragment: Option<(Stage, Vec<Option<wgpu::ColorTargetState>>)>,
    },
    Compute { layout: Option<wgpu::PipelineLayout>, stage: Stage },
}

impl Pipeline {
    fn make(&self, device: &wgpu::Device, label: &str) -> Made {
        let label = (!label.is_empty()).then_some(label);
        match self {
            Pipeline::Render { layout, vertex, buffers, primitive, depth_stencil, multisample, fragment } => {
                let buffers: Vec<Option<wgpu::VertexBufferLayout>> =
                    buffers.iter().map(|b| b.as_ref().map(|(stride, step, a)| wgpu::VertexBufferLayout { array_stride: *stride, step_mode: *step, attributes: a })).collect();
                let given = fragment.as_ref().map(|(s, _)| s.constants()).unwrap_or_default();
                Made::Render(device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                    label,
                    layout: layout.as_ref(),
                    vertex: wgpu::VertexState {
                        module: &vertex.0,
                        entry_point: vertex.1.as_deref(),
                        compilation_options: wgpu::PipelineCompilationOptions { constants: &vertex.constants(), ..Default::default() },
                        buffers: &buffers,
                    },
                    primitive: *primitive,
                    depth_stencil: depth_stencil.clone(),
                    multisample: *multisample,
                    fragment: fragment.as_ref().map(|(s, targets)| wgpu::FragmentState {
                        module: &s.0,
                        entry_point: s.1.as_deref(),
                        compilation_options: wgpu::PipelineCompilationOptions { constants: &given, ..Default::default() },
                        targets,
                    }),
                    multiview_mask: None,
                    cache: None,
                }))
            }
            Pipeline::Compute { layout, stage } => Made::Compute(device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                label,
                layout: layout.as_ref(),
                module: &stage.0,
                entry_point: stage.1.as_deref(),
                compilation_options: wgpu::PipelineCompilationOptions { constants: &stage.constants(), ..Default::default() },
                cache: None,
            })),
        }
    }
}

enum Made {
    Render(wgpu::RenderPipeline),
    Compute(wgpu::ComputePipeline),
}

impl Made {
    fn it(self) -> It {
        match self {
            Made::Render(p) => It::RenderPipeline(p),
            Made::Compute(p) => It::ComputePipeline(p),
        }
    }
}

/// A `create...PipelineAsync` call: the pipeline is made on the pool, and the promise settles on the loop.
fn pipeline_async(d: &Rc<Device>, parts: Pipeline, label: String) -> Value {
    thread_local!(static MAKING: RefCell<Vec<(u64, u64, Rc<Device>, String)>> = const { RefCell::new(Vec::new()) });
    let promise = values::new_promise();
    let Value::Object(p) = promise else { return promise };
    objects::retain(p);
    let number = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    MAKING.with(|m| m.borrow_mut().push((number, p, d.clone(), label.clone())));
    let device = d.device.clone();
    crate::modules::submit_then(Box::new(move || {
        let (made, error) = captured(|| parts.make(&device, &label));
        Box::new(move || {
            let Some((_, p, d, label)) = MAKING.with(|m| { let mut m = m.borrow_mut(); m.iter().position(|w| w.0 == number).map(|i| m.swap_remove(i)) }) else { return };
            match (made, error) {
                (Some(made), None) => values::settle(p, false, &object(Some(&d), label, made.it())),
                (_, error) => {
                    let (kind, message) = error.unwrap_or((ErrorKind::Internal, "the pipeline was not made".into()));
                    let error = values::new_error("GPUPipelineError", &message);
                    if let Value::Object(r) = error {
                        let _ = values::set(r, "reason", Value::Str(if kind == ErrorKind::Validation { "validation" } else { "internal" }.into()));
                    }
                    values::settle(p, true, &error)
                }
            };
            objects::release(p);
        })
    }));
    promise
}

fn render_pipeline(desc: Dict) -> Result<Pipeline, String> {
    let layout = pipeline_layout(desc)?;
    let vertex = desc.dict("vertex").ok_or("required member vertex is undefined.")?;
    let vertex_stage = stage(vertex)?;
    let buffers = vertex
        .list("buffers")
        .iter()
        .map(|b| {
            if matches!(b, Value::Null | Value::Undefined) {
                return Ok(None);
            }
            let b = Dict::of(Some(b));
            let attributes = b
                .list("attributes")
                .iter()
                .map(|a| {
                    let a = Dict::of(Some(a));
                    Ok(wgpu::VertexAttribute { format: word(a, "format", wgpu::VertexFormat::Float32)?, offset: a.u64("offset", 0), shader_location: a.u32("shaderLocation", 0) })
                })
                .collect::<Result<Vec<_>, String>>()?;
            Ok(Some((b.u64("arrayStride", 0), word(b, "stepMode", wgpu::VertexStepMode::Vertex)?, attributes)))
        })
        .collect::<Result<Vec<_>, String>>()?;
    let p = desc.dict("primitive").unwrap_or(Dict(None));
    let cull = p.str("cullMode").unwrap_or_else(|| "none".into());
    let primitive = wgpu::PrimitiveState {
        topology: word(p, "topology", wgpu::PrimitiveTopology::TriangleList)?,
        strip_index_format: word_opt(p, "stripIndexFormat")?,
        front_face: word(p, "frontFace", wgpu::FrontFace::Ccw)?,
        cull_mode: map::cull(&cull).map_err(|_| unknown("cullMode", &cull))?,
        unclipped_depth: p.flag("unclippedDepth"),
        ..Default::default()
    };
    let depth_stencil = match desc.dict("depthStencil") {
        None => None,
        Some(s) => {
            let face = |name: &str| -> Result<wgpu::StencilFaceState, String> {
                let Some(f) = s.dict(name) else { return Ok(wgpu::StencilFaceState::IGNORE) };
                let keep = wgpu::StencilOperation::Keep;
                Ok(wgpu::StencilFaceState { compare: word(f, "compare", wgpu::CompareFunction::Always)?, fail_op: word(f, "failOp", keep)?, depth_fail_op: word(f, "depthFailOp", keep)?, pass_op: word(f, "passOp", keep)? })
            };
            Some(wgpu::DepthStencilState {
                format: word(s, "format", wgpu::TextureFormat::Depth24Plus)?,
                depth_write_enabled: s.has("depthWriteEnabled").then(|| s.flag("depthWriteEnabled")),
                depth_compare: word_opt(s, "depthCompare")?,
                stencil: wgpu::StencilState { front: face("stencilFront")?, back: face("stencilBack")?, read_mask: s.u32("stencilReadMask", u32::MAX), write_mask: s.u32("stencilWriteMask", u32::MAX) },
                bias: wgpu::DepthBiasState { constant: s.num("depthBias").unwrap_or(0.0) as i32, slope_scale: s.f32("depthBiasSlopeScale", 0.0), clamp: s.f32("depthBiasClamp", 0.0) },
            })
        }
    };
    let m = desc.dict("multisample").unwrap_or(Dict(None));
    let multisample = wgpu::MultisampleState { count: m.u32("count", 1), mask: u64::from(m.u32("mask", u32::MAX)), alpha_to_coverage_enabled: m.flag("alphaToCoverageEnabled") };
    let fragment = match desc.dict("fragment") {
        None => None,
        Some(f) => {
            let targets = f
                .list("targets")
                .iter()
                .map(|t| {
                    if matches!(t, Value::Null | Value::Undefined) {
                        return Ok(None);
                    }
                    let t = Dict::of(Some(t));
                    let part = |b: Dict, name: &str| -> Result<wgpu::BlendComponent, String> {
                        let c = b.dict(name).unwrap_or(Dict(None));
                        Ok(wgpu::BlendComponent { src_factor: word(c, "srcFactor", wgpu::BlendFactor::One)?, dst_factor: word(c, "dstFactor", wgpu::BlendFactor::Zero)?, operation: word(c, "operation", wgpu::BlendOperation::Add)? })
                    };
                    let blend = match t.dict("blend") {
                        Some(b) => Some(wgpu::BlendState { color: part(b, "color")?, alpha: part(b, "alpha")? }),
                        None => None,
                    };
                    Ok(Some(wgpu::ColorTargetState { format: word(t, "format", wgpu::TextureFormat::Bgra8Unorm)?, blend, write_mask: wgpu::ColorWrites::from_bits_truncate(t.u32("writeMask", 15)) }))
                })
                .collect::<Result<Vec<_>, String>>()?;
            Some((stage(f)?, targets))
        }
    };
    Ok(Pipeline::Render { layout, vertex: vertex_stage, buffers, primitive, depth_stencil, multisample, fragment })
}

fn compute_pipeline(desc: Dict) -> Result<Pipeline, String> {
    let layout = pipeline_layout(desc)?;
    Ok(Pipeline::Compute { layout, stage: stage(desc.dict("compute").ok_or("required member compute is undefined.")?)? })
}

fn create_view(o: &Rc<Obj>, t: &wgpu::Texture, desc: Dict) -> Result<Value, String> {
    let d = o.dev()?;
    let label = desc.label();
    let view = wgpu::TextureViewDescriptor {
        label: (!label.is_empty()).then_some(label.as_str()),
        format: word_opt(desc, "format")?,
        dimension: match desc.str("dimension") {
            Some(s) => Some(map::view_dimension(&s).map_err(|_| unknown("dimension", &s))?),
            None => None,
        },
        usage: desc.num("usage").filter(|n| *n != 0.0).map(|n| wgpu::TextureUsages::from_bits_truncate(n as u32)),
        aspect: word(desc, "aspect", wgpu::TextureAspect::All)?,
        base_mip_level: desc.u32("baseMipLevel", 0),
        mip_level_count: desc.num("mipLevelCount").map(|n| n as u32),
        base_array_layer: desc.u32("baseArrayLayer", 0),
        array_layer_count: desc.num("arrayLayerCount").map(|n| n as u32),
    };
    let v = guard(d, || t.create_view(&view)).ok_or("Failed to execute 'createView' on 'GPUTexture'")?;
    Ok(object(Some(d), label, It::View(v)))
}

// ── mapping ──────────────────────────────────────────────────────────────

fn unmap_ranges(b: &wgpu::Buffer, m: &RefCell<Mapped>, unmap: bool) {
    let (ranges, state) = {
        let mut m = m.borrow_mut();
        m.turn += 1;
        (std::mem::take(&mut m.ranges), std::mem::replace(&mut m.state, "unmapped"))
    };
    for (program, _, _, view) in ranges {
        // SAFETY: the ArrayBuffer this module made over the range, held until now.
        unsafe { scr_host_alias_buffer_detach(program) };
        abi::closure_release(program);
        drop(view);
    }
    if unmap && state != "unmapped" {
        b.unmap();
    }
}

fn map_async(o: &Rc<Obj>, b: &wgpu::Buffer, m: &RefCell<Mapped>, args: &[Value]) -> Value {
    let Ok(d) = o.dev() else { return Value::Undefined };
    let write = arg_u32(args, 0, 0) & 2 != 0;
    let offset = arg_u64(args, 1, 0);
    let size = arg_u64(args, 2, b.size().saturating_sub(offset));
    let promise = values::new_promise();
    let Value::Object(p) = promise else { return promise };
    if m.borrow().state != "unmapped" {
        let what = if m.borrow().state == "pending" { "Buffer already has an outstanding map pending." } else { "Buffer is already mapped." };
        guard(d, || report(ErrorKind::Validation, what.into()));
        values::settle(p, true, &values::new_error("OperationError", what));
        return promise;
    }
    let turn = {
        let mut m = m.borrow_mut();
        m.turn += 1;
        (m.state, m.offset, m.size, m.write) = ("pending", offset, size, write);
        m.turn
    };
    objects::retain(p);
    let number = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    WAITING.with(|w| w.borrow_mut().push((number, Wait::Map { promise: p, buffer: o.clone(), turn })));
    let mode = if write { wgpu::MapMode::Write } else { wgpu::MapMode::Read };
    flush_uploads();
    guard(d, || b.map_async(mode, offset..offset + size, move |r| answered(number, r.map_err(|e| e.to_string()))));
    promise
}

fn mapped_range(b: &wgpu::Buffer, m: &RefCell<Mapped>, args: &[Value]) -> Result<Value, String> {
    let fail = |why: &str| Err(abi::throw(values::new_error("OperationError", &format!("Failed to execute 'getMappedRange' on 'GPUBuffer': {why}"))));
    let mut m = m.borrow_mut();
    if m.state != "mapped" {
        return fail("getMappedRange failed, buffer is not mapped");
    }
    let offset = arg_u64(args, 0, 0);
    let size = arg_u64(args, 1, b.size().saturating_sub(offset));
    if offset % 8 != 0 || size % 4 != 0 || offset < m.offset || offset + size > m.offset + m.size {
        return fail("getMappedRange failed: the range is not aligned or lies outside the mapped range");
    }
    if m.ranges.iter().any(|(_, o, s, _)| offset < o + s && *o < offset + size) {
        return fail("getMappedRange failed: the range overlaps one given out before");
    }
    let (data, view) = if size == 0 {
        (std::ptr::NonNull::<u8>::dangling().as_ptr(), None)
    } else if m.write {
        let Ok(mut v) = b.get_mapped_range_mut(offset..offset + size) else { return fail("getMappedRange failed") };
        let data = v.slice(..).as_raw_element_ptr().as_ptr();
        (data, Some(Range::Write(v)))
    } else {
        let Ok(v) = b.get_mapped_range(offset..offset + size) else { return fail("getMappedRange failed") };
        (v.as_ptr().cast_mut(), Some(Range::Read(v)))
    };
    let mut out = HostVal::UNDEFINED;
    // SAFETY: wgpu keeps the range mapped while its view lives, and the view goes after the ArrayBuffer is detached.
    unsafe { scr_host_alias_buffer(data, size as usize, &mut out) };
    match view {
        Some(view) => m.ranges.push((out.r#ref, offset, size, view)),
        None => objects::release_value_after_return(Value::Program(out.r#ref)),
    }
    Ok(Value::Program(out.r#ref))
}

// ── the queue and the encoders ───────────────────────────────────────────

/// `writeBuffer`'s copies not yet submitted. wgpu's own `write_buffer` makes and frees a staging buffer for every write
/// (77% of a 64-byte write on Metal); these go through mapped chunks that are used again. A submit, and whatever else
/// orders itself after the writes, sends them first ([`flush_uploads`]).
#[derive(Default)]
struct Uploads {
    belt: Option<wgpu::util::StagingBelt>,
    encoder: Option<wgpu::CommandEncoder>,
}

thread_local!(static UPLOADS: RefCell<Uploads> = RefCell::default());

/// `free`: the buffer is neither mapped nor destroyed. Only a write that is sure to succeed takes the belt: an invalid
/// copy would take the others down with it, and its error would come late.
fn write_buffer(d: &Rc<Device>, b: &wgpu::Buffer, offset: u64, bytes: &[u8], free: bool) {
    let size = NonZeroU64::new(bytes.len() as u64).filter(|n| free && gpu_stream_wgpu::belt_on() && gpu_stream_wgpu::belt_takes(b, offset, n.get()));
    let Some(size) = size else {
        flush_uploads();
        return d.queue.write_buffer(b, offset, bytes);
    };
    UPLOADS.with(|u| {
        let u = &mut *u.borrow_mut();
        let encoder = u.encoder.get_or_insert_with(|| d.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("writeBuffer") }));
        let belt = u.belt.get_or_insert_with(|| wgpu::util::StagingBelt::new(d.device.clone(), gpu_stream_wgpu::BELT_CHUNK));
        belt.write_buffer(encoder, b, offset, size).copy_from_slice(bytes);
    });
}

fn flush_uploads() {
    UPLOADS.with(|u| {
        let u = &mut *u.borrow_mut();
        let (Some(encoder), Some(belt), Some(s)) = (u.encoder.take(), &mut u.belt, shared()) else { return };
        belt.finish();
        s.queue.submit([encoder.finish()]);
        belt.recall();
    });
}

fn queue(d: &Rc<Device>, name: &str, args: &[Value]) -> Result<Value, String> {
    let failed = |why: &str| format!("Failed to execute '{name}' on 'GPUQueue': {why}");
    match name {
        "writeBuffer" => {
            let o = args.first().and_then(of);
            let Some(Obj { it: It::Buffer(b, m), .. }) = o.as_deref() else { return Err(failed("parameter 1 is not of type 'GPUBuffer'.")) };
            let Some((data, len, elem)) = source(args.get(2)) else { return Err(failed("parameter 3 is not of type 'BufferSource'.")) };
            let from = arg_u64(args, 3, 0) as usize * elem;
            let size = match args.get(4) {
                None | Some(Value::Undefined) => len.checked_sub(from),
                Some(v) => Some(values::to_number(v) as usize * elem),
            };
            let Some(size) = size.filter(|s| from + s <= len) else {
                return Err(abi::throw(values::new_error("OperationError", &failed("the data range lies outside the data."))));
            };
            if size % 4 != 0 {
                return Err(abi::throw(values::new_error("OperationError", &failed("Number of bytes to write must be a multiple of 4."))));
            }
            if size > 0 {
                // SAFETY: the program's bytes, which nothing else touches during this call.
                let bytes = unsafe { std::slice::from_raw_parts(data.add(from), size) };
                let free = { let m = m.borrow(); m.state == "unmapped" && !m.destroyed };
                guard(d, || write_buffer(d, b, arg_u64(args, 1, 0), bytes, free));
            }
        }
        "writeTexture" => {
            let to = Dict::of(args.first());
            let t = to.gpu("texture");
            let Some(copy) = texture_copy(to, &t)? else { return Err(failed(&needs("texture", "GPUTexture"))) };
            let Some((data, len, _)) = source(args.get(1)) else { return Err(failed("parameter 2 is not of type 'BufferSource'.")) };
            // SAFETY: as above.
            let bytes = if len == 0 { &[][..] } else { unsafe { std::slice::from_raw_parts(data, len) } };
            let layout = buffer_layout(Dict::of(args.get(2)));
            let size = extent(args.get(3).unwrap_or(&Value::Undefined));
            guard(d, || d.queue.write_texture(copy, bytes, layout, size));
        }
        "copyExternalImageToTexture" => {
            let (from, to) = (Dict::of(args.first()), Dict::of(args.get(1)));
            let t = to.gpu("texture");
            let Some(copy) = texture_copy(to, &t)? else { return Err(failed(&needs("texture", "GPUTexture"))) };
            let image = match crate::images::pixels(&from.get("source")) {
                Some(Some(p)) => p,
                Some(None) => return Err(abi::throw(values::new_error("InvalidStateError", &failed("the source has no pixels")))),
                None => return Err(failed("Failed to read the 'source' property: the provided value is not an image source.")),
            };
            let (at, size) = (origin(&from.get("origin")), extent(args.get(2).unwrap_or(&Value::Undefined)));
            let rect = [at.x, at.y, size.width, size.height].map(f64::from);
            let mut bytes = crate::bitmap::rect_pixels(&image, rect, from.flag("flipY"), to.flag("premultipliedAlpha")).map_err(|(name, why)| abi::throw(values::new_error(name, &failed(&why))))?;
            let texel = match copy.texture.format() {
                wgpu::TextureFormat::Rgba8Unorm | wgpu::TextureFormat::Rgba8UnormSrgb => 4,
                wgpu::TextureFormat::Bgra8Unorm | wgpu::TextureFormat::Bgra8UnormSrgb => {
                    bytes.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
                    4
                }
                wgpu::TextureFormat::Rg8Unorm => {
                    bytes = bytes.chunks_exact(4).flat_map(|p| [p[0], p[1]]).collect();
                    2
                }
                wgpu::TextureFormat::R8Unorm => {
                    bytes = bytes.chunks_exact(4).map(|p| p[0]).collect();
                    1
                }
                f => {
                    guard(d, || report(ErrorKind::Validation, failed(&format!("this host does not convert an image to '{}'.", format_name(f)))));
                    return Ok(Value::Undefined);
                }
            };
            let layout = wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(size.width * texel), rows_per_image: Some(size.height) };
            if size.width > 0 && size.height > 0 {
                guard(d, || d.queue.write_texture(copy, &bytes, layout, size));
            }
        }
        "submit" => {
            let Some(Value::Object(list)) = args.first() else { return Err(failed("parameter 1 is not of type 'sequence'.")) };
            let list: Vec<wgpu::CommandBuffer> = values::items_of(*list).iter().filter_map(|v| match of(v).as_deref() { Some(Obj { it: It::Commands(c), .. }) => c.borrow_mut().take(), _ => None }).collect();
            guard(d, || {
                flush_uploads();
                d.queue.submit(list)
            });
        }
        "onSubmittedWorkDone" => {
            flush_uploads();
            let promise = values::new_promise();
            if let Value::Object(p) = promise {
                objects::retain(p);
                let number = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                WAITING.with(|w| w.borrow_mut().push((number, Wait::Work { promise: p })));
                d.queue.on_submitted_work_done(move || answered(number, Ok(())));
            }
            return Ok(promise);
        }
        _ => return Err(format!("GPUQueue.{name} is not a function")),
    }
    Ok(Value::Undefined)
}

fn buffer_layout(d: Dict) -> wgpu::TexelCopyBufferLayout {
    wgpu::TexelCopyBufferLayout { offset: d.u64("offset", 0), bytes_per_row: d.num("bytesPerRow").map(|n| n as u32), rows_per_image: d.num("rowsPerImage").map(|n| n as u32) }
}

fn texture_copy(d: Dict, t: &Option<Rc<Obj>>) -> Result<Option<wgpu::TexelCopyTextureInfo<'_>>, String> {
    let Some(Obj { it: It::Texture(texture), .. }) = t.as_deref() else { return Ok(None) };
    Ok(Some(wgpu::TexelCopyTextureInfo { texture, mip_level: d.u32("mipLevel", 0), origin: origin(&d.get("origin")), aspect: word(d, "aspect", wgpu::TextureAspect::All)? }))
}

fn buffer_copy(d: Dict, b: &Option<Rc<Obj>>) -> Option<wgpu::TexelCopyBufferInfo<'_>> {
    let Some(Obj { it: It::Buffer(buffer, _), .. }) = b.as_deref() else { return None };
    Some(wgpu::TexelCopyBufferInfo { buffer, layout: buffer_layout(d) })
}

fn encoder(o: &Rc<Obj>, e: &RefCell<Option<wgpu::CommandEncoder>>, name: &str, args: &[Value]) -> Result<Value, String> {
    let d = o.dev()?;
    let failed = |why: &str| format!("Failed to execute '{name}' on 'GPUCommandEncoder': {why}");
    let mut slot = e.borrow_mut();
    if name == "finish" {
        let label = Dict::of(args.first()).label();
        let made = slot.take().and_then(|e| guard(d, || e.finish()));
        if made.is_none() {
            guard(d, || report(ErrorKind::Validation, "the command encoder is finished already or invalid".into()));
        }
        return Ok(object(Some(d), label, It::Commands(RefCell::new(made))));
    }
    let Some(e) = slot.as_mut() else {
        guard(d, || report(ErrorKind::Validation, format!("'{name}' on a command encoder that is finished")));
        return Ok(match name {
            "beginRenderPass" => object(Some(d), String::new(), It::RenderPass(RefCell::new(None))),
            "beginComputePass" => object(Some(d), String::new(), It::ComputePass(RefCell::new(None))),
            _ => Value::Undefined,
        });
    };
    let buffer = |i: usize| args.get(i).and_then(of).filter(|o| matches!(o.it, It::Buffer(..))).ok_or_else(|| failed(&format!("parameter {} is not of type 'GPUBuffer'.", i + 1)));
    match name {
        "beginRenderPass" => return begin_render_pass(d, e, Dict::of(args.first())),
        "beginComputePass" => {
            let desc = Dict::of(args.first());
            let label = desc.label();
            let writes = desc.dict("timestampWrites");
            let set = writes.and_then(|w| w.gpu("querySet"));
            let timestamp_writes = match set.as_deref() {
                Some(Obj { it: It::Queries(q), .. }) => writes.map(|w| wgpu::ComputePassTimestampWrites { query_set: q, beginning_of_pass_write_index: w.num("beginningOfPassWriteIndex").map(|n| n as u32), end_of_pass_write_index: w.num("endOfPassWriteIndex").map(|n| n as u32) }),
                _ => None,
            };
            let timed = if timestamp_writes.is_none() { times::pass(d) } else { None };
            let timestamp_writes = timestamp_writes.or(timed.as_ref().map(|(q, at)| wgpu::ComputePassTimestampWrites { query_set: q, beginning_of_pass_write_index: Some(*at), end_of_pass_write_index: Some(at + 1) }));
            let pass = guard(d, || e.begin_compute_pass(&wgpu::ComputePassDescriptor { label: (!label.is_empty()).then_some(label.as_str()), timestamp_writes }).forget_lifetime());
            return Ok(object(Some(d), label, It::ComputePass(RefCell::new(pass))));
        }
        "copyBufferToBuffer" => {
            // (source, destination, size?) or (source, sourceOffset, destination, destinationOffset, size?).
            let from = buffer(0)?;
            let short = args.get(1).and_then(of).is_some();
            let (to, from_at, to_at, size) = if short { (buffer(1)?, 0, 0, 2) } else { (buffer(2)?, arg_u64(args, 1, 0), arg_u64(args, 3, 0), 4) };
            let (It::Buffer(a, _), It::Buffer(b, _)) = (&from.it, &to.it) else { unreachable!() };
            let size = args.get(size).filter(|v| !matches!(v, Value::Undefined)).map(|v| values::to_number(v) as u64);
            guard(d, || e.copy_buffer_to_buffer(a, from_at, b, to_at, size));
        }
        "copyBufferToTexture" => {
            let (from, to) = (Dict::of(args.first()), Dict::of(args.get(1)));
            let (b, t) = (from.gpu("buffer"), to.gpu("texture"));
            let (Some(b), Some(t)) = (buffer_copy(from, &b), texture_copy(to, &t)?) else { return Err(failed("the source or destination is missing.")) };
            let size = extent(args.get(2).unwrap_or(&Value::Undefined));
            guard(d, || e.copy_buffer_to_texture(b, t, size));
        }
        "copyTextureToBuffer" => {
            let (from, to) = (Dict::of(args.first()), Dict::of(args.get(1)));
            let (t, b) = (from.gpu("texture"), to.gpu("buffer"));
            let (Some(t), Some(b)) = (texture_copy(from, &t)?, buffer_copy(to, &b)) else { return Err(failed("the source or destination is missing.")) };
            let size = extent(args.get(2).unwrap_or(&Value::Undefined));
            guard(d, || e.copy_texture_to_buffer(t, b, size));
        }
        "copyTextureToTexture" => {
            let (from, to) = (Dict::of(args.first()), Dict::of(args.get(1)));
            let (a, b) = (from.gpu("texture"), to.gpu("texture"));
            let (Some(a), Some(b)) = (texture_copy(from, &a)?, texture_copy(to, &b)?) else { return Err(failed("the source or destination is missing.")) };
            let size = extent(args.get(2).unwrap_or(&Value::Undefined));
            guard(d, || e.copy_texture_to_texture(a, b, size));
        }
        "clearBuffer" => {
            let b = buffer(0)?;
            let It::Buffer(b, _) = &b.it else { unreachable!() };
            let size = args.get(2).filter(|v| !matches!(v, Value::Undefined)).map(|v| values::to_number(v) as u64);
            guard(d, || e.clear_buffer(b, arg_u64(args, 1, 0), size));
        }
        "resolveQuerySet" => {
            let q = args.first().and_then(of);
            let Some(Obj { it: It::Queries(q), .. }) = q.as_deref() else { return Err(failed("parameter 1 is not of type 'GPUQuerySet'.")) };
            let b = buffer(3)?;
            let It::Buffer(b, _) = &b.it else { unreachable!() };
            let first = arg_u32(args, 1, 0);
            guard(d, || e.resolve_query_set(q, first..first + arg_u32(args, 2, 0), b, arg_u64(args, 4, 0)));
        }
        "pushDebugGroup" => drop(guard(d, || e.push_debug_group(&args.first().map(objects::to_display).unwrap_or_default()))),
        "popDebugGroup" => drop(guard(d, || e.pop_debug_group())),
        "insertDebugMarker" => drop(guard(d, || e.insert_debug_marker(&args.first().map(objects::to_display).unwrap_or_default()))),
        _ => return Err(format!("GPUCommandEncoder.{name} is not a function")),
    }
    Ok(Value::Undefined)
}

/// An attachment's view: a GPUTextureView, or a GPUTexture, which is its default view.
fn attachment(v: &Value) -> Option<wgpu::TextureView> {
    match &of(v)?.it {
        It::View(v) => Some(v.clone()),
        It::Texture(t) => Some(t.create_view(&wgpu::TextureViewDescriptor::default())),
        _ => None,
    }
}

fn begin_render_pass(d: &Rc<Device>, e: &mut wgpu::CommandEncoder, desc: Dict) -> Result<Value, String> {
    let label = desc.label();
    let store = |s: Dict, name: &str| -> Result<wgpu::StoreOp, String> { word(s, name, wgpu::StoreOp::Store) };
    let colors = desc
        .list("colorAttachments")
        .iter()
        .map(|c| {
            if matches!(c, Value::Null | Value::Undefined) {
                return Ok(None);
            }
            let c = Dict::of(Some(c));
            let view = attachment(&c.get("view")).ok_or_else(|| needs("view", "GPUTextureView"))?;
            let load = if c.str("loadOp").as_deref() == Some("load") { wgpu::LoadOp::Load } else { wgpu::LoadOp::Clear(color(&c.get("clearValue"))) };
            Ok(Some((view, attachment(&c.get("resolveTarget")), c.num("depthSlice").map(|n| n as u32), wgpu::Operations { load, store: store(c, "storeOp")? })))
        })
        .collect::<Result<Vec<_>, String>>()?;
    let depth = match desc.dict("depthStencilAttachment") {
        None => None,
        Some(a) => {
            let view = attachment(&a.get("view")).ok_or_else(|| needs("view", "GPUTextureView"))?;
            let depth_ops = match a.str("depthLoadOp").as_deref() {
                _ if a.flag("depthReadOnly") => None,
                None => None,
                Some(l) => Some(wgpu::Operations { load: if l == "load" { wgpu::LoadOp::Load } else { wgpu::LoadOp::Clear(a.f32("depthClearValue", 0.0)) }, store: store(a, "depthStoreOp")? }),
            };
            let stencil_ops = match a.str("stencilLoadOp").as_deref() {
                _ if a.flag("stencilReadOnly") => None,
                None => None,
                Some(l) => Some(wgpu::Operations { load: if l == "load" { wgpu::LoadOp::Load } else { wgpu::LoadOp::Clear(a.u32("stencilClearValue", 0)) }, store: store(a, "stencilStoreOp")? }),
            };
            Some((view, depth_ops, stencil_ops))
        }
    };
    let writes = desc.dict("timestampWrites");
    let (set, occlusion) = (writes.and_then(|w| w.gpu("querySet")), desc.gpu("occlusionQuerySet"));
    let timed = if writes.is_none() { times::pass(d) } else { None };
    let pass = guard(d, || {
        let colors: Vec<Option<wgpu::RenderPassColorAttachment>> =
            colors.iter().map(|c| c.as_ref().map(|(view, resolve, depth_slice, ops)| wgpu::RenderPassColorAttachment { view, resolve_target: resolve.as_ref(), depth_slice: *depth_slice, ops: *ops })).collect();
        e.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: (!label.is_empty()).then_some(label.as_str()),
            color_attachments: &colors,
            depth_stencil_attachment: depth.as_ref().map(|(view, depth_ops, stencil_ops)| wgpu::RenderPassDepthStencilAttachment { view, depth_ops: *depth_ops, stencil_ops: *stencil_ops }),
            timestamp_writes: match set.as_deref() {
                Some(Obj { it: It::Queries(q), .. }) => writes.map(|w| wgpu::RenderPassTimestampWrites { query_set: q, beginning_of_pass_write_index: w.num("beginningOfPassWriteIndex").map(|n| n as u32), end_of_pass_write_index: w.num("endOfPassWriteIndex").map(|n| n as u32) }),
                _ => timed.as_ref().map(|(q, at)| wgpu::RenderPassTimestampWrites { query_set: q, beginning_of_pass_write_index: Some(*at), end_of_pass_write_index: Some(at + 1) }),
            },
            occlusion_query_set: match occlusion.as_deref() { Some(Obj { it: It::Queries(q), .. }) => Some(q), _ => None },
            multiview_mask: None,
        })
        .forget_lifetime()
    });
    Ok(object(Some(d), label, It::RenderPass(RefCell::new(pass))))
}

/// setBindGroup's dynamic offsets: an array, or a Uint32Array with a start and a length.
fn offsets(args: &[Value]) -> Vec<u32> {
    let Some(v) = args.get(2) else { return Vec::new() };
    let all = numbers(v).into_iter().map(|n| n as u32).collect::<Vec<_>>();
    match args.len() {
        0..=3 => all,
        _ => all.into_iter().skip(arg_u32(args, 3, 0) as usize).take(arg_u32(args, 4, 0) as usize).collect(),
    }
}

/// A buffer argument with its offset and size (the rest of the buffer by default).
fn buffer_span(v: Option<&Value>, args: &[Value], at: usize) -> Option<(wgpu::Buffer, u64, u64)> {
    let o = v.and_then(of)?;
    let It::Buffer(b, _) = &o.it else { return None };
    let offset = arg_u64(args, at, 0);
    let size = arg_u64(args, at + 1, b.size().saturating_sub(offset));
    Some((b.clone(), offset, offset + size))
}

fn render_pass(o: &Rc<Obj>, p: &RefCell<Option<wgpu::RenderPass<'static>>>, name: &str, args: &[Value]) -> Result<Value, String> {
    let d = o.dev()?;
    let mut slot = p.borrow_mut();
    let wrong = |what: &str| Err(format!("Failed to execute '{name}' on 'GPURenderPassEncoder': parameter is not of type '{what}'."));
    if name == "end" {
        let pass = slot.take();
        guard(d, || drop(pass));
        return Ok(Value::Undefined);
    }
    let Some(p) = slot.as_mut() else {
        guard(d, || report(ErrorKind::Validation, format!("'{name}' on a render pass that has ended")));
        return Ok(Value::Undefined);
    };
    let n = |i: usize, or: u32| arg_u32(args, i, or);
    match name {
        "setPipeline" => match args.first().and_then(of).as_deref() {
            Some(Obj { it: It::RenderPipeline(r), .. }) => drop(guard(d, || p.set_pipeline(r))),
            _ => return wrong("GPURenderPipeline"),
        },
        "setBindGroup" => {
            let g = args.get(1).and_then(of);
            let g = match g.as_deref() { Some(Obj { it: It::Group(g), .. }) => Some(g), _ => None };
            guard(d, || if args.len() > 2 { p.set_bind_group(n(0, 0), g, &offsets(args)) } else { p.set_bind_group(n(0, 0), g, &[]) });
        }
        "setVertexBuffer" => {
            let b = buffer_span(args.get(1), args, 2);
            guard(d, || match &b { Some((b, from, to)) => p.set_vertex_buffer(n(0, 0), b.slice(*from..*to)), None => p.set_vertex_buffer(n(0, 0), None) });
        }
        "setIndexBuffer" => {
            let Some((b, from, to)) = buffer_span(args.first(), args, 2) else { return wrong("GPUBuffer") };
            guard(d, || p.set_index_buffer(b.slice(from..to), index_format(args.get(1))));
        }
        "draw" => drop(guard(d, || p.draw(n(2, 0)..n(2, 0) + n(0, 0), n(3, 0)..n(3, 0) + n(1, 1)))),
        "drawIndexed" => drop(guard(d, || p.draw_indexed(n(2, 0)..n(2, 0) + n(0, 0), arg_num(args, 3, 0.0) as i32, n(4, 0)..n(4, 0) + n(1, 1)))),
        "drawIndirect" | "drawIndexedIndirect" => {
            let Some((b, _, _)) = buffer_span(args.first(), &[], 0) else { return wrong("GPUBuffer") };
            let at = arg_u64(args, 1, 0);
            guard(d, || if name == "drawIndirect" { p.draw_indirect(&b, at) } else { p.draw_indexed_indirect(&b, at) });
        }
        "setViewport" => {
            let f = |i| arg_num(args, i, 0.0) as f32;
            guard(d, || p.set_viewport(f(0), f(1), f(2), f(3), f(4), f(5)));
        }
        "setScissorRect" => drop(guard(d, || p.set_scissor_rect(n(0, 0), n(1, 0), n(2, 0), n(3, 0)))),
        "setBlendConstant" => drop(guard(d, || p.set_blend_constant(color(args.first().unwrap_or(&Value::Undefined))))),
        "setStencilReference" => drop(guard(d, || p.set_stencil_reference(n(0, 0)))),
        "executeBundles" => {
            let Some(Value::Object(list)) = args.first() else { return wrong("sequence") };
            let held: Vec<Rc<Obj>> = values::items_of(*list).iter().filter_map(of).collect();
            guard(d, || p.execute_bundles(held.iter().filter_map(|o| match &o.it { It::Bundle(b) => Some(b), _ => None })));
        }
        "beginOcclusionQuery" => drop(guard(d, || p.begin_occlusion_query(n(0, 0)))),
        "endOcclusionQuery" => drop(guard(d, || p.end_occlusion_query())),
        "pushDebugGroup" => drop(guard(d, || p.push_debug_group(&args.first().map(objects::to_display).unwrap_or_default()))),
        "popDebugGroup" => drop(guard(d, || p.pop_debug_group())),
        "insertDebugMarker" => drop(guard(d, || p.insert_debug_marker(&args.first().map(objects::to_display).unwrap_or_default()))),
        _ => return Err(format!("GPURenderPassEncoder.{name} is not a function")),
    }
    Ok(Value::Undefined)
}

fn index_format(v: Option<&Value>) -> wgpu::IndexFormat {
    if matches!(v, Some(Value::Str(s)) if s == "uint32") { wgpu::IndexFormat::Uint32 } else { wgpu::IndexFormat::Uint16 }
}

fn compute_pass(o: &Rc<Obj>, p: &RefCell<Option<wgpu::ComputePass<'static>>>, name: &str, args: &[Value]) -> Result<Value, String> {
    let d = o.dev()?;
    let mut slot = p.borrow_mut();
    if name == "end" {
        let pass = slot.take();
        guard(d, || drop(pass));
        return Ok(Value::Undefined);
    }
    let Some(p) = slot.as_mut() else {
        guard(d, || report(ErrorKind::Validation, format!("'{name}' on a compute pass that has ended")));
        return Ok(Value::Undefined);
    };
    let n = |i: usize, or: u32| arg_u32(args, i, or);
    match name {
        "setPipeline" => match args.first().and_then(of).as_deref() {
            Some(Obj { it: It::ComputePipeline(c), .. }) => drop(guard(d, || p.set_pipeline(c))),
            _ => return Err("Failed to execute 'setPipeline' on 'GPUComputePassEncoder': parameter 1 is not of type 'GPUComputePipeline'.".into()),
        },
        "setBindGroup" => {
            let g = args.get(1).and_then(of);
            let g = match g.as_deref() { Some(Obj { it: It::Group(g), .. }) => Some(g), _ => None };
            guard(d, || if args.len() > 2 { p.set_bind_group(n(0, 0), g, &offsets(args)) } else { p.set_bind_group(n(0, 0), g, &[]) });
        }
        "dispatchWorkgroups" => drop(guard(d, || p.dispatch_workgroups(n(0, 0), n(1, 1), n(2, 1)))),
        "dispatchWorkgroupsIndirect" => {
            let Some((b, _, _)) = buffer_span(args.first(), &[], 0) else { return Err("Failed to execute 'dispatchWorkgroupsIndirect': parameter 1 is not of type 'GPUBuffer'.".into()) };
            guard(d, || p.dispatch_workgroups_indirect(&b, arg_u64(args, 1, 0)));
        }
        "pushDebugGroup" => drop(guard(d, || p.push_debug_group(&args.first().map(objects::to_display).unwrap_or_default()))),
        "popDebugGroup" => drop(guard(d, || p.pop_debug_group())),
        "insertDebugMarker" => drop(guard(d, || p.insert_debug_marker(&args.first().map(objects::to_display).unwrap_or_default()))),
        _ => return Err(format!("GPUComputePassEncoder.{name} is not a function")),
    }
    Ok(Value::Undefined)
}

fn bundle_encoder(o: &Rc<Obj>, b: &RefCell<Option<BundleState>>, name: &str, args: &[Value]) -> Result<Value, String> {
    let d = o.dev()?;
    let mut slot = b.borrow_mut();
    if name == "finish" {
        let label = Dict::of(args.first()).label();
        let Some(state) = slot.take() else { return Err("Failed to execute 'finish' on 'GPURenderBundleEncoder': it is finished already".into()) };
        let made = guard(d, || finish_bundle(d, &state, &label)).or_else(|| guard(d, || finish_bundle(d, &BundleState { ops: Vec::new(), ..state }, &label)));
        return made.map(|b| object(Some(d), label, It::Bundle(b))).ok_or_else(|| "Failed to execute 'finish' on 'GPURenderBundleEncoder'".into());
    }
    let Some(s) = slot.as_mut() else {
        guard(d, || report(ErrorKind::Validation, format!("'{name}' on a render bundle encoder that is finished")));
        return Ok(Value::Undefined);
    };
    let n = |i: usize, or: u32| arg_u32(args, i, or);
    let wrong = |what: &str| Err(format!("Failed to execute '{name}' on 'GPURenderBundleEncoder': parameter is not of type '{what}'."));
    let op = match name {
        "setPipeline" => match args.first().and_then(of).as_deref() {
            Some(Obj { it: It::RenderPipeline(r), .. }) => BundleOp::Pipeline(r.clone()),
            _ => return wrong("GPURenderPipeline"),
        },
        "setBindGroup" => {
            let g = match args.get(1).and_then(of).as_deref() { Some(Obj { it: It::Group(g), .. }) => Some(g.clone()), _ => None };
            BundleOp::Group(n(0, 0), g, offsets(args))
        }
        "setVertexBuffer" => BundleOp::Vertex(n(0, 0), buffer_span(args.get(1), args, 2)),
        "setIndexBuffer" => {
            let Some((b, from, to)) = buffer_span(args.first(), args, 2) else { return wrong("GPUBuffer") };
            BundleOp::Index(b, index_format(args.get(1)), from, to)
        }
        "draw" => BundleOp::Draw([n(0, 0), n(1, 1), n(2, 0), n(3, 0)]),
        "drawIndexed" => BundleOp::DrawIndexed([n(0, 0), n(1, 1), n(2, 0)], arg_num(args, 3, 0.0) as i32, n(4, 0)),
        "drawIndirect" | "drawIndexedIndirect" => {
            let Some((b, _, _)) = buffer_span(args.first(), &[], 0) else { return wrong("GPUBuffer") };
            BundleOp::DrawIndirect(b, arg_u64(args, 1, 0), name == "drawIndexedIndirect")
        }
        "pushDebugGroup" | "popDebugGroup" | "insertDebugMarker" => return Ok(Value::Undefined),
        _ => return Err(format!("GPURenderBundleEncoder.{name} is not a function")),
    };
    s.ops.push(op);
    Ok(Value::Undefined)
}

fn finish_bundle(d: &Rc<Device>, s: &BundleState, label: &str) -> wgpu::RenderBundle {
    let mut e = d.device.create_render_bundle_encoder(&wgpu::RenderBundleEncoderDescriptor { label: None, color_formats: &s.colors, depth_stencil: s.depth, sample_count: s.samples, multiview: None });
    for op in &s.ops {
        match op {
            BundleOp::Pipeline(p) => e.set_pipeline(p),
            BundleOp::Group(i, g, offsets) => e.set_bind_group(*i, g.as_ref(), offsets),
            BundleOp::Vertex(i, Some((b, from, to))) => e.set_vertex_buffer(*i, b.slice(*from..*to)),
            BundleOp::Vertex(i, None) => e.set_vertex_buffer(*i, None),
            BundleOp::Index(b, format, from, to) => e.set_index_buffer(b.slice(*from..*to), *format),
            BundleOp::Draw([count, instances, first, first_instance]) => e.draw(*first..first + count, *first_instance..first_instance + instances),
            BundleOp::DrawIndexed([count, instances, first], base, first_instance) => e.draw_indexed(*first..first + count, *base, *first_instance..first_instance + instances),
            BundleOp::DrawIndirect(b, at, false) => e.draw_indirect(b, *at),
            BundleOp::DrawIndirect(b, at, true) => e.draw_indexed_indirect(b, *at),
        }
    }
    e.finish(&wgpu::RenderBundleDescriptor { label: (!label.is_empty()).then_some(label) })
}

// ── the loop ─────────────────────────────────────────────────────────────

/// A promise waits for the GPU, or an error for its event.
pub fn pending() -> bool {
    WAITING.with(|w| !w.borrow().is_empty()) || UNCAPTURED.with(|u| !u.borrow().is_empty())
}

/// Each turn of the loop: the device polled, the answered promises settled, the uncaptured errors fired.
pub fn poll() {
    if WAITING.with(|w| !w.borrow().is_empty()) {
        if let Some(s) = shared() {
            let _ = s.device.poll(wgpu::PollType::Poll);
        }
        let mut answers = Vec::new();
        {
            let mut done = DONE.lock().unwrap_or_else(|e| e.into_inner());
            WAITING.with(|w| {
                let mut w = w.borrow_mut();
                let mut i = 0;
                while i < done.len() {
                    match w.iter().position(|(n, _)| *n == done[i].0) {
                        Some(at) => answers.push((w.remove(at).1, done.remove(i).1)),
                        // Another thread's.
                        None => i += 1,
                    }
                }
            });
        }
        for (wait, answer) in answers {
            settle(wait, answer);
        }
    }
    for (d, kind, message) in UNCAPTURED.with(|u| std::mem::take(&mut *u.borrow_mut())) {
        fire(&d, kind, message);
    }
}

fn settle(wait: Wait, answer: Result<(), String>) {
    match wait {
        Wait::Work { promise } => {
            values::settle(promise, false, &Value::Undefined);
            objects::release(promise);
        }
        Wait::Map { promise, buffer, turn } => {
            let It::Buffer(_, m) = &buffer.it else { return };
            let current = m.borrow().turn == turn;
            if current {
                m.borrow_mut().state = if answer.is_ok() { "mapped" } else { "unmapped" };
            }
            match answer {
                Ok(()) if current => values::settle(promise, false, &Value::Undefined),
                answer => {
                    let (name, why) = if current { ("OperationError", answer.err().unwrap_or_default()) } else { ("AbortError", "A valid external Instance reference no longer exists.".into()) };
                    values::settle(promise, true, &values::new_error(name, &format!("Failed to execute 'mapAsync' on 'GPUBuffer': {why}")));
                }
            }
            objects::release(promise);
        }
    }
}

/// `uncapturederror`: to the handler and the listeners; one that nothing prevents is printed, as a browser's console does.
fn fire(d: &Rc<Device>, kind: ErrorKind, message: String) {
    eprintln!("WebGPU: {message}");
    let calls: Vec<u64> = [d.handler.get()].into_iter().filter(|c| *c != 0).chain(d.listeners.borrow().iter().filter(|(k, _)| k == "uncapturederror").map(|(_, c)| *c)).collect();
    if calls.is_empty() {
        return;
    }
    let event = values::new_object();
    if let Value::Object(e) = event {
        let _ = values::set(e, "type", Value::Str("uncapturederror".into()));
        let _ = values::set(e, "error", object(None, String::new(), It::Error(kind, message)));
        if d.object.get() != 0 {
            let _ = values::set(e, "target", Value::Object(d.object.get()));
        }
    }
    for c in calls {
        abi::closure_retain(c);
        let threw = abi::call_closure(c, std::slice::from_ref(&event)).is_err();
        abi::closure_release(c);
        if threw {
            crate::dom::report_exception("an uncapturederror listener");
        }
    }
}
