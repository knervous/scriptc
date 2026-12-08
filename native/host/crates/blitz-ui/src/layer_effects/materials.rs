//! An embedder's materials for the edge motifs (layer_materials.wgsl): square RGBA tiles, one texture array. Without
//! them the motifs are procedural (layer_motifs.wgsl).
//!
//! The tiles, in order ([`TILES`]): nine materials, colour in rgb and a mask in alpha (steel and its height, a crust and
//! its cracks, a pane and a flame, a water bed and ripples, plates and their seams, glass and its lead, moss and how it
//! grows, a brew and bubbles, a void and its breaks); two tiles of four masks (smoke, caustics, leaves, wind; song,
//! curtains, lines, foam); one of single images (cracks from a blow, a 4x4 sheet of sparks, a 4x4 sheet of marks).
//! Alpha holds a mask as 1..255, not 0..255: some encoders drop the colour of a texel whose alpha is 0.

use std::borrow::Cow;

use vello::wgpu;

/// How many tiles a set has.
pub const TILES: u32 = 12;

/// A set of material tiles with their smaller sizes, ready to upload.
#[derive(Clone)]
pub struct Materials {
    size: u32,
    /// BC7 blocks, else RGBA8 texels.
    bc7: bool,
    /// Every mip level, the largest first: each the tiles one after another.
    levels: Vec<Cow<'static, [u8]>>,
}

impl Materials {
    /// The tiles from one image: a column of [`TILES`] squares, RGBA8 straight. Their mip levels are made here (some tens
    /// of milliseconds: not on a window's thread).
    pub fn from_column(width: u32, height: u32, rgba: Vec<u8>) -> Result<Materials, String> {
        if !width.is_power_of_two() || height != width * TILES || rgba.len() != width as usize * height as usize * 4 {
            return Err(format!("materials are a column of {TILES} squares with a power-of-two side, got {width}x{height}"));
        }
        let mut levels: Vec<Cow<'static, [u8]>> = vec![Cow::Owned(rgba)];
        let mut side = width as usize;
        while side > 1 {
            let above = levels.last().expect("the first level");
            let half = side / 2;
            let mut next = vec![0u8; half * half * 4 * TILES as usize];
            for tile in 0..TILES as usize {
                let (from, to) = (tile * side * side * 4, tile * half * half * 4);
                for y in 0..half {
                    for x in 0..half {
                        for c in 0..4 {
                            let at = |dx: usize, dy: usize| u32::from(above[from + ((2 * y + dy) * side + 2 * x + dx) * 4 + c]);
                            next[to + (y * half + x) * 4 + c] = ((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1) + 2) / 4) as u8;
                        }
                    }
                }
            }
            levels.push(Cow::Owned(next));
            side = half;
        }
        Ok(Materials { size: width, bc7: false, levels })
    }

    /// The tiles baked for the GPU: a KTX2 file of BC7 blocks (UNORM, not supercompressed), an array of [`TILES`] layers
    /// with its mip levels. Nothing is decoded: the blocks are uploaded from `file` as they are.
    pub fn from_ktx2(file: &'static [u8]) -> Result<Materials, String> {
        const BC7_UNORM: u32 = 145;
        let u32_at = |at: usize| file.get(at..at + 4).map(|b| u32::from_le_bytes(b.try_into().expect("four bytes")));
        let u64_at = |at: usize| file.get(at..at + 8).map(|b| u64::from_le_bytes(b.try_into().expect("eight bytes")) as usize);
        let short = || "the KTX2 file is cut short".to_string();
        if !is_ktx2(file) {
            return Err("not a KTX2 file".into());
        }
        let [format, width, height, layers, count, scheme] = [12, 20, 24, 32, 40, 44].map(|at| u32_at(at).unwrap_or(0));
        if format != BC7_UNORM || scheme != 0 || width != height || !width.is_power_of_two() || layers != TILES || count == 0 || count > width.ilog2() + 1 {
            return Err(format!("materials are BC7 UNORM, {TILES} square layers, not supercompressed; got vkFormat {format}, {width}x{height}, {layers} layers, {count} levels, scheme {scheme}"));
        }
        let levels = (0..count as usize).map(|level| {
            let (offset, length) = (u64_at(80 + 24 * level).ok_or_else(short)?, u64_at(88 + 24 * level).ok_or_else(short)?);
            let blocks = (width >> level).div_ceil(4) as usize;
            let data = offset.checked_add(length).and_then(|end| file.get(offset..end)).ok_or_else(short)?;
            if length != blocks * blocks * 16 * TILES as usize {
                return Err(format!("level {level} holds {length} bytes"));
            }
            Ok(Cow::Borrowed(data))
        });
        Ok(Materials { size: width, bc7: true, levels: levels.collect::<Result<_, String>>()? })
    }

    /// The tiles from a file of either kind: baked ([`Self::from_ktx2`]), or an image `decode` reads into a column's width,
    /// height and RGBA8 texels ([`Self::from_column`]).
    pub fn from_file(file: &'static [u8], decode: impl FnOnce(&[u8]) -> Result<(u32, u32, Vec<u8>), String>) -> Result<Materials, String> {
        if is_ktx2(file) {
            return Materials::from_ktx2(file);
        }
        let (width, height, rgba) = decode(file)?;
        Materials::from_column(width, height, rgba)
    }

    /// The tiles on `device`; None where it samples no BC blocks and that is what they are.
    pub(super) fn upload(&self, device: &wgpu::Device, queue: &wgpu::Queue) -> Option<wgpu::TextureView> {
        if self.bc7 && !device.features().contains(wgpu::Features::TEXTURE_COMPRESSION_BC) {
            return None;
        }
        let texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("layer effects materials"),
            size: wgpu::Extent3d { width: self.size, height: self.size, depth_or_array_layers: TILES },
            mip_level_count: self.levels.len() as u32,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: if self.bc7 { wgpu::TextureFormat::Bc7RgbaUnorm } else { wgpu::TextureFormat::Rgba8Unorm },
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        for (level, texels) in self.levels.iter().enumerate() {
            // A level under a block's size is written as the whole block.
            let side = if self.bc7 { (self.size >> level).next_multiple_of(4) } else { self.size >> level };
            let (bytes_per_row, rows) = if self.bc7 { (side * 4, side / 4) } else { (side * 4, side) };
            queue.write_texture(
                wgpu::TexelCopyTextureInfo { texture: &texture, mip_level: level as u32, origin: wgpu::Origin3d::ZERO, aspect: wgpu::TextureAspect::All },
                texels,
                wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(bytes_per_row), rows_per_image: Some(rows) },
                wgpu::Extent3d { width: side, height: side, depth_or_array_layers: TILES },
            );
        }
        Some(array_view(&texture))
    }
}

fn is_ktx2(file: &[u8]) -> bool {
    file.starts_with(&[0xab, b'K', b'T', b'X', b' ', b'2', b'0', 0xbb, b'\r', b'\n', 0x1a, b'\n'])
}

/// `texture` as the array the shader binds, whatever its count of layers.
pub(super) fn array_view(texture: &wgpu::Texture) -> wgpu::TextureView {
    texture.create_view(&wgpu::TextureViewDescriptor { dimension: Some(wgpu::TextureViewDimension::D2Array), ..Default::default() })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_column_makes_every_level() {
        let m = Materials::from_column(8, 8 * TILES, vec![40; 8 * 8 * 4 * TILES as usize]).unwrap();
        assert_eq!(m.levels.iter().map(|l| l.len()).collect::<Vec<_>>(), [64, 16, 4, 1].map(|n| n * 4 * TILES as usize));
        assert!(m.levels.iter().all(|l| l.iter().all(|&v| v == 40)));
        assert!(Materials::from_column(8, 8, vec![0; 256]).is_err());
        assert!(Materials::from_column(6, 6 * TILES, vec![0; 36 * 4 * TILES as usize]).is_err());
    }

    /// A KTX2 of `side` px BC7 tiles and two levels, every byte of a level its number.
    fn ktx2(side: u32, format: u32) -> &'static [u8] {
        let sizes = [side, side / 2].map(|s| (s.div_ceil(4) * s.div_ceil(4) * 16 * TILES) as usize);
        let mut f = vec![0u8; 128];
        f[..12].copy_from_slice(&[0xab, b'K', b'T', b'X', b' ', b'2', b'0', 0xbb, b'\r', b'\n', 0x1a, b'\n']);
        for (at, v) in [(12, format), (16, 1), (20, side), (24, side), (32, TILES), (36, 1), (40, 2)] {
            f[at..at + 4].copy_from_slice(&v.to_le_bytes());
        }
        for (level, (offset, length)) in [(128, sizes[0]), (128 + sizes[0], sizes[1])].into_iter().enumerate() {
            f[80 + 24 * level..][..8].copy_from_slice(&(offset as u64).to_le_bytes());
            f[88 + 24 * level..][..8].copy_from_slice(&(length as u64).to_le_bytes());
        }
        f.extend(std::iter::repeat_n(1, sizes[0]).chain(std::iter::repeat_n(2, sizes[1])));
        f.leak()
    }

    #[test]
    fn a_baked_file_is_read_in_place() {
        let m = Materials::from_ktx2(ktx2(8, 145)).unwrap();
        assert!(m.bc7 && m.levels.len() == 2 && m.levels.iter().all(|l| matches!(l, Cow::Borrowed(_))));
        assert!(m.levels[0].iter().all(|&v| v == 1) && m.levels[1].iter().all(|&v| v == 2));
        assert_eq!((m.levels[0].len(), m.levels[1].len()), (64 * TILES as usize, 16 * TILES as usize));
        // Another format, a file cut short, and not a KTX2 at all.
        assert!(Materials::from_ktx2(ktx2(8, 146)).is_err());
        let whole = ktx2(8, 145);
        assert!(Materials::from_ktx2(&whole[..whole.len() - 1]).is_err());
        assert!(Materials::from_file(b"nothing", |_| Err("no image".into())).is_err());
    }
}
