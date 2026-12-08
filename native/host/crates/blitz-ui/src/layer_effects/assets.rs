//! The effect pass's shared textures, made once per device from code (no files): a tileable noise texture, a palette
//! strip and an atlas of rune glyphs. Each is small and fixed, so a web build of the same shaders makes the same
//! pixels from the same functions.
//!
//! - **Noise**, 256x256 RGBA8, tiling: r and g are smooth value-noise fbm (cells of 32 and 16 px at their base octave),
//!   b is ridged fbm (bright along thin ridges: cracks, veins), a is white noise (one hash per texel: sparkle, motes).
//! - **Palette**, 256x16 RGBA8: one gradient per row, sampled across ([`PALETTE_ROWS`]).
//! - **Glyphs**, 512x32 RGBA8: 16 rune-like glyphs of 32x32 in a row, white with coverage in alpha.

use vello::wgpu;

pub const NOISE_SIZE: u32 = 256;
pub const PALETTE_SIZE: (u32, u32) = (256, 16);
pub const GLYPH_SIZE: u32 = 32;
pub const GLYPHS: u32 = 16;

/// The palette's rows, by what reads them (the shader's `palette_row`).
pub const PALETTE_ROWS: [&str; 9] = ["foil 1: silver", "foil 2: azure", "foil 3: violet", "foil 4: spectrum", "steel", "ember", "lantern", "smoke", "water"];

/// A 32-bit integer hash (xor-shift and multiply rounds).
fn hash(mut h: u32) -> u32 {
    h ^= h >> 16;
    h = h.wrapping_mul(0x7feb_352d);
    h ^= h >> 15;
    h = h.wrapping_mul(0x846c_a68b);
    h ^= h >> 16;
    h
}

fn lattice(x: i32, y: i32, period: i32, seed: u32) -> f32 {
    let (x, y) = (x.rem_euclid(period) as u32, y.rem_euclid(period) as u32);
    (hash(x.wrapping_mul(0x9e37_79b1) ^ y.wrapping_mul(0x85eb_ca77) ^ seed.wrapping_mul(0xc2b2_ae3d)) >> 8) as f32 / 16_777_216.0
}

/// Value noise at (x, y) in cells, tiling every `period` cells.
fn value(x: f32, y: f32, period: i32, seed: u32) -> f32 {
    let (ix, iy) = (x.floor() as i32, y.floor() as i32);
    let (fx, fy) = (x - x.floor(), y - y.floor());
    let s = |t: f32| t * t * (3.0 - 2.0 * t);
    let (wx, wy) = (s(fx), s(fy));
    let a = lattice(ix, iy, period, seed);
    let b = lattice(ix + 1, iy, period, seed);
    let c = lattice(ix, iy + 1, period, seed);
    let d = lattice(ix + 1, iy + 1, period, seed);
    let top = a + (b - a) * wx;
    let bottom = c + (d - c) * wx;
    top + (bottom - top) * wy
}

/// Fractal value noise over the 256 px tile: `base` cells across at the first octave, doubling for each of `octaves`.
fn fbm(px: u32, py: u32, base: i32, octaves: u32, seed: u32) -> f32 {
    let (mut sum, mut weight, mut total) = (0.0, 1.0, 0.0);
    let mut cells = base;
    for o in 0..octaves {
        let per = NOISE_SIZE as f32 / cells as f32;
        sum += weight * value(px as f32 / per, py as f32 / per, cells, seed.wrapping_add(o * 101));
        total += weight;
        weight *= 0.5;
        cells *= 2;
    }
    sum / total
}

/// The noise texture's RGBA8 texels.
pub fn noise_texels() -> Vec<u8> {
    let mut out = Vec::with_capacity((NOISE_SIZE * NOISE_SIZE * 4) as usize);
    for y in 0..NOISE_SIZE {
        for x in 0..NOISE_SIZE {
            let r = fbm(x, y, 8, 4, 1);
            let g = fbm(x, y, 16, 3, 2);
            let ridge = 1.0 - (2.0 * fbm(x, y, 6, 4, 3) - 1.0).abs();
            let b = ridge * ridge;
            let a = (hash(x ^ (y << 8) ^ 0x51ed_270b) >> 24) as f32 / 255.0;
            for v in [r, g, b, a] {
                out.push((v.clamp(0.0, 1.0) * 255.0).round() as u8);
            }
        }
    }
    out
}

fn gradient(stops: &[(f32, [u8; 3])], t: f32) -> [u8; 3] {
    let t = t.clamp(0.0, 1.0);
    for w in stops.windows(2) {
        let ((t0, a), (t1, b)) = (w[0], w[1]);
        if t <= t1 {
            let k = if t1 > t0 { (t - t0) / (t1 - t0) } else { 0.0 };
            return [0, 1, 2].map(|i| (f32::from(a[i]) + (f32::from(b[i]) - f32::from(a[i])) * k).round() as u8);
        }
    }
    stops.last().map_or([0; 3], |s| s.1)
}

/// The palette strip's RGBA8 texels, a row per [`PALETTE_ROWS`] entry (the rest black).
pub fn palette_texels() -> Vec<u8> {
    // HSV at saturation 0.75, value 1.
    let hue = |h: f32| {
        let h6 = h.rem_euclid(1.0) * 6.0;
        let f = |n: f32| {
            let k = (n + h6).rem_euclid(6.0);
            1.0 - 0.75 * k.min(4.0 - k).clamp(0.0, 1.0)
        };
        [f(5.0), f(3.0), f(1.0)].map(|v| (v * 255.0).round() as u8)
    };
    let rows: Vec<Box<dyn Fn(f32) -> [u8; 3]>> = vec![
        Box::new(|t| gradient(&[(0.0, [150, 160, 175]), (0.35, [235, 240, 250]), (0.6, [170, 190, 215]), (1.0, [150, 160, 175])], t)),
        Box::new(|t| gradient(&[(0.0, [40, 120, 220]), (0.33, [80, 230, 240]), (0.66, [150, 110, 255]), (1.0, [40, 120, 220])], t)),
        Box::new(|t| gradient(&[(0.0, [190, 60, 220]), (0.33, [255, 120, 200]), (0.66, [90, 90, 255]), (1.0, [190, 60, 220])], t)),
        Box::new(move |t| hue(t)),
        Box::new(|t| gradient(&[(0.0, [40, 46, 56]), (0.5, [130, 140, 152]), (0.8, [210, 218, 228]), (1.0, [255, 255, 255])], t)),
        Box::new(|t| gradient(&[(0.0, [20, 4, 2]), (0.35, [140, 20, 8]), (0.65, [255, 100, 20]), (0.85, [255, 200, 60]), (1.0, [255, 250, 210])], t)),
        Box::new(|t| gradient(&[(0.0, [120, 60, 10]), (0.5, [255, 170, 60]), (1.0, [255, 245, 220])], t)),
        Box::new(|t| gradient(&[(0.0, [4, 2, 8]), (0.5, [50, 24, 80]), (1.0, [130, 90, 180])], t)),
        Box::new(|t| gradient(&[(0.0, [10, 30, 50]), (0.5, [60, 130, 160]), (1.0, [230, 248, 255])], t)),
    ];
    let (w, h) = PALETTE_SIZE;
    let mut out = vec![0u8; (w * h * 4) as usize];
    for (row, f) in rows.iter().enumerate() {
        for x in 0..w {
            let c = f(x as f32 / (w - 1) as f32);
            let at = ((row as u32 * w + x) * 4) as usize;
            out[at..at + 4].copy_from_slice(&[c[0], c[1], c[2], 255]);
        }
    }
    out
}

/// The glyph atlas' RGBA8 texels: each glyph a stem and two to four strokes from a seeded generator, drawn as
/// antialiased lines 2.2 px wide.
pub fn glyph_texels() -> Vec<u8> {
    let (w, h) = (GLYPH_SIZE * GLYPHS, GLYPH_SIZE);
    let mut cover = vec![0f32; (w * h) as usize];
    for g in 0..GLYPHS {
        let mut seed = hash(g.wrapping_mul(0x2545_f491) ^ 0x9e37_79b9);
        let mut next = || {
            seed = hash(seed.wrapping_add(0x6d2b_79f5));
            (seed >> 8) as f32 / 16_777_216.0
        };
        let ox = (g * GLYPH_SIZE) as f32;
        // The stem, then strokes from points on it.
        let mut segments = vec![((16.0, 5.0), (16.0, 27.0))];
        let strokes = 2 + (next() * 3.0) as u32;
        for _ in 0..strokes {
            let y = 6.0 + next() * 20.0;
            let side = if next() < 0.5 { -1.0 } else { 1.0 };
            let (dx, dy) = (side * (6.0 + next() * 6.0), (next() - 0.5) * 14.0);
            segments.push(((16.0, y), ((16.0 + dx).clamp(4.0, 28.0), (y + dy).clamp(4.0, 28.0))));
        }
        for y in 0..h {
            for x in 0..GLYPH_SIZE {
                let p = (x as f32 + 0.5, y as f32 + 0.5);
                let d = segments.iter().map(|&(a, b)| segment_distance(p, a, b)).fold(f32::MAX, f32::min);
                let c = (1.6 - d).clamp(0.0, 1.0);
                let at = (y * w + (ox as u32 + x)) as usize;
                cover[at] = cover[at].max(c);
            }
        }
    }
    cover.into_iter().flat_map(|c| [255, 255, 255, (c * 255.0).round() as u8]).collect()
}

fn segment_distance(p: (f32, f32), a: (f32, f32), b: (f32, f32)) -> f32 {
    let (abx, aby) = (b.0 - a.0, b.1 - a.1);
    let (apx, apy) = (p.0 - a.0, p.1 - a.1);
    let len = abx * abx + aby * aby;
    let t = if len > 0.0 { ((apx * abx + apy * aby) / len).clamp(0.0, 1.0) } else { 0.0 };
    let (cx, cy) = (a.0 + abx * t - p.0, a.1 + aby * t - p.1);
    (cx * cx + cy * cy).sqrt()
}

/// The three textures on a device, uploaded through `queue`.
pub struct Assets {
    pub noise: wgpu::TextureView,
    pub palette: wgpu::TextureView,
    pub glyphs: wgpu::TextureView,
    /// An embedder's materials, when it has any.
    pub materials: Option<wgpu::TextureView>,
}

impl Assets {
    pub fn new(device: &wgpu::Device, queue: &wgpu::Queue) -> Assets {
        AssetData::generate(None).upload(device, queue)
    }
}

/// The three textures' texels, made on the CPU on any thread (about 20 ms): [`AssetData::upload`] puts them on a
/// device.
pub struct AssetData {
    noise: Vec<u8>,
    palette: Vec<u8>,
    glyphs: Vec<u8>,
    materials: Option<super::Materials>,
}

impl AssetData {
    pub fn generate(materials: Option<super::Materials>) -> AssetData {
        AssetData { noise: noise_texels(), palette: palette_texels(), glyphs: glyph_texels(), materials }
    }

    /// The textures on `device`, written through `queue`.
    pub fn upload(&self, device: &wgpu::Device, queue: &wgpu::Queue) -> Assets {
        let make = |label: &str, (w, h): (u32, u32), texels: &[u8]| {
            let texture = device.create_texture(&wgpu::TextureDescriptor {
                label: Some(label),
                size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: wgpu::TextureFormat::Rgba8Unorm,
                usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
                view_formats: &[],
            });
            queue.write_texture(
                texture.as_image_copy(),
                texels,
                wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(w * 4), rows_per_image: Some(h) },
                wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
            );
            texture.create_view(&Default::default())
        };
        Assets {
            noise: make("layer effects noise", (NOISE_SIZE, NOISE_SIZE), &self.noise),
            palette: make("layer effects palette", PALETTE_SIZE, &self.palette),
            glyphs: make("layer effects glyphs", (GLYPH_SIZE * GLYPHS, GLYPH_SIZE), &self.glyphs),
            materials: self.materials.as_ref().and_then(|m| m.upload(device, queue)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn noise_tiles_and_spans() {
        let n = noise_texels();
        let at = |x: u32, y: u32, c: usize| n[((y * NOISE_SIZE + x) * 4) as usize + c];
        // Each channel uses most of its range.
        for c in 0..4 {
            let (lo, hi) = (0..NOISE_SIZE * NOISE_SIZE).map(|i| n[i as usize * 4 + c]).fold((255u8, 0u8), |(l, h), v| (l.min(v), h.max(v)));
            assert!(hi - lo > 120, "channel {c}: {lo}..{hi}");
        }
        // The smooth channels tile: the last column runs into the first as neighbours do.
        for c in 0..3 {
            let seam = (0..NOISE_SIZE).map(|y| at(NOISE_SIZE - 1, y, c).abs_diff(at(0, y, c))).max().unwrap();
            assert!(seam < 24, "channel {c} seam {seam}");
        }
    }

    #[test]
    fn palette_rows_and_glyphs() {
        let p = palette_texels();
        assert_eq!(p.len(), (PALETTE_SIZE.0 * PALETTE_SIZE.1 * 4) as usize);
        // The ember row runs dark to bright.
        let row = 5usize;
        let px = |x: usize| &p[(row * PALETTE_SIZE.0 as usize + x) * 4..][..3];
        assert!(px(0).iter().map(|&v| u32::from(v)).sum::<u32>() < 60 && px(255).iter().map(|&v| u32::from(v)).sum::<u32>() > 650);
        let g = glyph_texels();
        // Every glyph has ink, and its stem.
        for k in 0..GLYPHS {
            let ink = (0..GLYPH_SIZE).flat_map(|y| (0..GLYPH_SIZE).map(move |x| (x, y))).filter(|&(x, y)| g[((y * GLYPH_SIZE * GLYPHS + k * GLYPH_SIZE + x) * 4 + 3) as usize] > 128).count();
            assert!(ink > 60, "glyph {k}: {ink}");
        }
    }
}
