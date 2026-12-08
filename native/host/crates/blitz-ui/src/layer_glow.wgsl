// A layer's glow mask (layer_effects.rs): its alpha blurred with a Gaussian, on a texture grown by the glow's pad on
// every side, at full resolution or half (each mask texel the average of a 2x2 block of the layer's). Two dispatches:
// across, from the layer (read `offset` layer texels up and left of the mask texel's block, so the layer sits in the
// middle), into a scratch texture; then down, from the scratch into the mask. The mask is made once per repaint of the
// layer; the composite samples it every frame.

struct Glow {
    // Layer texels per mask texel (1 or 2), horizontal (1) or vertical (0), source offset (layer texels), taps each side.
    mode: vec4<i32>,
    // The mask's width and height, the source's width and height.
    sizes: vec4<i32>,
    // sigma (mask texels), unused.
    blur: vec4<f32>,
}

@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<uniform> g: Glow;

// The layer's alpha at `q` (layer texels), 0 outside it.
fn alpha_at(q: vec2<i32>) -> f32 {
    if (q.x < 0 || q.y < 0 || q.x >= g.sizes.z || q.y >= g.sizes.w) {
        return 0.0;
    }
    return textureLoad(src, q, 0).a;
}

// The layer's alpha over the block of mask texel `m`, averaged.
fn block_at(m: vec2<i32>) -> f32 {
    let down = g.mode.x;
    let origin = m * down - vec2<i32>(g.mode.z);
    if (down == 1) {
        return alpha_at(origin);
    }
    return 0.25 * (alpha_at(origin) + alpha_at(origin + vec2<i32>(1, 0)) + alpha_at(origin + vec2<i32>(0, 1)) + alpha_at(origin + vec2<i32>(1, 1)));
}

// The scratch's value at `q`, 0 outside it.
fn scratch_at(q: vec2<i32>) -> f32 {
    if (q.x < 0 || q.y < 0 || q.x >= g.sizes.z || q.y >= g.sizes.w) {
        return 0.0;
    }
    return textureLoad(src, q, 0).r;
}

@compute @workgroup_size(8, 8)
fn blur(@builtin(global_invocation_id) id: vec3<u32>) {
    let p = vec2<i32>(id.xy);
    if (p.x >= g.sizes.x || p.y >= g.sizes.y) {
        return;
    }
    let taps = g.mode.w;
    let sigma = max(g.blur.x, 0.5);
    let across = g.mode.y == 1;
    var step = vec2<i32>(0, 1);
    if (across) {
        step = vec2<i32>(1, 0);
    }
    var sum = 0.0;
    var weights = 0.0;
    for (var i = -taps; i <= taps; i = i + 1) {
        let w = exp(-f32(i * i) / (2.0 * sigma * sigma));
        var v = 0.0;
        if (across) {
            v = block_at(p + step * i);
        } else {
            v = scratch_at(p + step * i);
        }
        sum = sum + v * w;
        weights = weights + w;
    }
    let m = sum / weights;
    textureStore(dst, p, vec4<f32>(m, m, m, 1.0));
}
