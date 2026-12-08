//! SCRIPTC_HOST_GPU_TIMES=1 (a test's): the GPU time of the page's passes per window frame, on stderr. Every pass that
//! asks for no timestamps gets one at its start and one at its end; a frame's line has their span and their sum (passes
//! can overlap on the GPU). The document's own painting is not in it.
use super::*;

const QUERIES: u32 = 2048;

struct Times {
    set: wgpu::QuerySet,
    resolved: wgpu::Buffer,
    next: u32,
}

thread_local! {
    static TIMES: RefCell<Option<Times>> = const { RefCell::new(None) };
}

fn on() -> bool {
    static ON: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
    *ON.get_or_init(|| std::env::var_os("SCRIPTC_HOST_GPU_TIMES").is_some())
}

/// The query set and the first of two indices for a pass.
pub fn pass(d: &Device) -> Option<(wgpu::QuerySet, u32)> {
    if !on() || !d.device.features().contains(wgpu::Features::TIMESTAMP_QUERY) {
        return None;
    }
    TIMES.with(|t| {
        let mut t = t.borrow_mut();
        let t = t.get_or_insert_with(|| Times {
            set: d.device.create_query_set(&wgpu::QuerySetDescriptor { label: Some("gpu times"), ty: wgpu::QueryType::Timestamp, count: QUERIES }),
            resolved: d.device.create_buffer(&wgpu::BufferDescriptor { label: Some("gpu times"), size: u64::from(QUERIES) * 8, usage: wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC, mapped_at_creation: false }),
            next: 0,
        });
        let at = t.next;
        (at + 2 <= QUERIES).then(|| {
            t.next += 2;
            (t.set.clone(), at)
        })
    })
}

/// The window's frame: the passes since the last one are read back.
pub fn frame(d: &Device) {
    TIMES.with(|t| {
        let mut t = t.borrow_mut();
        let Some(t) = t.as_mut().filter(|t| t.next != 0) else { return };
        let size = u64::from(t.next) * 8;
        let read = d.device.create_buffer(&wgpu::BufferDescriptor { label: Some("gpu times"), size, usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ, mapped_at_creation: false });
        let mut encoder = d.device.create_command_encoder(&Default::default());
        encoder.resolve_query_set(&t.set, 0..t.next, &t.resolved, 0);
        encoder.copy_buffer_to_buffer(&t.resolved, 0, &read, 0, Some(size));
        d.queue.submit([encoder.finish()]);
        t.next = 0;
        let (at, period, buffer) = (crate::timers::now_ms(), f64::from(d.queue.get_timestamp_period()) / 1e6, read.clone());
        read.map_async(wgpu::MapMode::Read, .., move |r| {
            let Some(bytes) = r.ok().and_then(|_| buffer.get_mapped_range(..).ok()) else { return };
            let all: Vec<u64> = bytes.chunks_exact(8).map(|b| u64::from_le_bytes(b.try_into().unwrap())).collect();
            let passes: Vec<(u64, u64)> = all.chunks_exact(2).map(|p| (p[0], p[1])).filter(|p| p.0 != 0 && p.1 >= p.0).collect();
            let (Some(from), Some(to)) = (passes.iter().map(|p| p.0).min(), passes.iter().map(|p| p.1).max()) else { return };
            let sum: u64 = passes.iter().map(|p| p.1 - p.0).sum();
            eprintln!("gpu at {at:.2}: span {:.3} ms, sum {:.3} ms, {} passes", (to - from) as f64 * period, sum as f64 * period, passes.len());
        });
    });
}
