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

## Buffers sized to the scene (src/render.rs `SceneSizes`, src/lib.rs `Renderer::render_to_texture_sized`)

Upstream sizes the bump-allocated scratch buffers (lines, segments, segment counts, tiles, binning, per-tile command
lists, blend spill) with constants "hand picked to accommodate the vello test scenes as well as paris-30k": about
165 MB for any target and any scene, held in the pool between renders. A native Electron app's focused window (a
caret blinking, so it never goes still and the pool is never released) idled at 224 MB, 165 of them these buffers.

`render_to_texture` now starts from small sizes for the target (`SceneSizes::initial`: about 4 MB for 800x600), runs
the coarse stages with the bump buffer downloaded (upstream's "robust" path, whose readback it left as a TODO), and
reads the counters back at once. The stages count what they needed even past their buffers' end (flatten counts every
line; coarse keeps counting each workgroup's command list allocations after one fails, "we still want to know this
workgroup's memory requirement"); a stage that ran out flags `failed`, and the stages after it are skipped, so their
counters say nothing yet. A render that ran out frees what the fine stage would have used (`Render::discard_fine`),
grows each buffer whose counter passed its size to half again the count (a failed stage with no counter past its size
doubles its buffers), empties the pool of the old sizes, and runs the coarse stages again: the first frame of a busier
page takes a few passes; the sizes carry to the next render, so the frames after it take one. Each size is capped at
the device's storage binding limit; after eight passes it draws with what it has, as upstream always does.
`release_pool` forgets the sizes, so the next render starts small again.

The cost is one wait for the coarse pass per render (the fine stage is recorded after the counters are read).
`VELLO_FIXED_BUFFERS=1` renders with upstream's fixed sizes and no readback; `VELLO_SIZES=1` prints the first sizing
and every growth.
