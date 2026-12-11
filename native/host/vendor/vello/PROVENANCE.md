# vello 0.11.0 (vendored)

crates.io `vello` 0.11.0 as published, wired in by the host's `[patch.crates-io]`
(with `vendor/vello_shaders`, which holds the Mali shader fixes: see its PROVENANCE.md). Every change in this fork is
marked `[fork]`.

## `VELLO_GPU_FROM=<stage>` (src/wgpu_engine.rs)

A bisect tool for a driver that fails under Vello. With CPU stages on (`VELLO_CPU=1` in blitz-ui's
gpu_paint), the named stage and every stage registered after it run on the GPU instead. Vello's engine uploads
CPU-written buffers into GPU stages but never reads GPU results back, so only a CPU prefix and a GPU suffix
work. Stage names are the shader names without `vello.`, in registration order: `pathtag_reduce`,
`pathtag_reduce2`, `pathtag_scan1`, `pathtag_scan_small`, `pathtag_scan_large`, `bbox_clear`, `flatten`,
`draw_reduce`, `draw_leaf`, `clip_reduce`, `clip_leaf`, `binning`, `tile_alloc`, `path_count_setup`,
`path_count`, `backdrop_dyn`, `coarse`, `path_tiling_setup`, `path_tiling`, `fine_area`.

A lost device is silent in wgpu (the front end drops `DeviceLost` errors): the only sign is
"Buffer with 'vello.scene' label is invalid" on the next frame, and a black screen.

## `VELLO_TIMING=1` (src/wgpu_engine.rs, `stage_timing`)

Every GPU stage dispatch timed by timestamp queries (the device needs TIMESTAMP_QUERY), read back without waiting,
and every two seconds each stage's GPU ms per paint printed (a paint counted by its fine dispatch), e.g. on the
Pixel 8 on a heavy scene (2026-11-09): `11.17 ms GPU per paint: fine_area 9.54, coarse 0.47, backdrop_dyn 0.32, ...`.

## `gpu_time`: each recording's GPU time for a host (src/wgpu_engine.rs, src/lib.rs)

`vello::gpu_time::install(sink, tag)` turns the `VELLO_TIMING` timer on for every renderer made after it (on a
device with TIMESTAMP_QUERY) without printing anything, and hands each recording's GPU time (the sum of its compute
passes' spans) to `sink` with a label and a tag: the label the recording thread set with `gpu_time::label` (a guard;
`"vello"` when none was set), and the tag `tag()` answered when it was recorded. The host's
`SCRIPTC_HOST_FRAME_CPU` uses it to credit the document's paint and element images to the display refresh they were
submitted in. Results are read back without waiting, at the renderer's next recording.

## Transient images dropped, not destroyed (src/wgpu_engine.rs, `destroy_images`)

A recording's transient images (the gradient ramps, the image atlas) are dropped at its end instead of
`destroy()`ed: wgpu-core's `Texture::destroy` takes the device's snatch lock for writing, so on a device another
thread is submitting on (the Windows host's GPU executor thread) every UI paint waited for that thread's open
submit; a profile of a busy animated scene (2026-11-19) had 38% of the page's paint samples there. A dropped texture
is freed once the GPU has finished with it. `VELLO_DESTROY=1` destroys them as upstream does.

- `src/render.rs` `render_encoding_coarse` [fork]: a scene that resolves no images keeps the persistent image atlas.
  Upstream replaced it with a 1x1 atlas (freeing the texture) while the image cache kept its residents as clean, so the
  next scene's images drew from an empty atlas.

## Releasing the buffer pool (src/wgpu_engine.rs `release_pool`, src/lib.rs `Renderer::release_pool`)

Vello keeps the buffers each render allocates in a pool for the next one. Their sizes are fixed by `vello_encoding`'s
`BufferSizes` whatever the target or scene (lines and segments 48 MB each, ptcl 32 MB, tiles and seg_counts 16 MB
each, blend 4 MB, bin data 1 MB: about 165 MB), so a window that paints once holds them for as long as it lives. A
host may drop the pool, for example when its window has been still for a while; the next render allocates the buffers
again. `release_pool` answers the bytes the pool held.
