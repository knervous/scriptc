// A layer's distance field (layer_effects.rs), made when its texture changes: at half the layer's resolution, by jump
// flooding from the silhouette's edge (where the layer's alpha crosses one half).
//
//   seed     each field texel: whether its 2x2 block of the layer is inside (alpha >= 0.5), and itself as a seed when
//            a neighbour is on the other side;
//   flood    each texel takes the nearest seed among its own and its eight neighbours `k` texels away (k halving from
//            half the field's side down to 1);
//   resolve  the signed distance to the nearest seed in layer texels (negative inside) and the outward normal (from the
//            inside toward the edge, from the outside away from it), into the field the composite samples.
//
// Seeds hold (x, y, inside, valid) in rgba32float; the field holds (distance, normal x, normal y, 1) in rgba16float.

struct Field {
    // Pass (0 seed, 1 step, 2 resolve), step size k, the layer's width and height.
    mode: vec4<i32>,
    // The field's width and height.
    sizes: vec4<i32>,
}

@group(0) @binding(0) var layer: texture_2d<f32>;
@group(0) @binding(1) var seeds_in: texture_2d<f32>;
@group(0) @binding(2) var seeds_out: texture_storage_2d<rgba32float, write>;
@group(0) @binding(3) var field_out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<uniform> f: Field;

fn layer_alpha(q: vec2<i32>) -> f32 {
    if (q.x < 0 || q.y < 0 || q.x >= f.mode.z || q.y >= f.mode.w) {
        return 0.0;
    }
    return textureLoad(layer, q, 0).a;
}

// Whether field texel `m` is inside the silhouette (its 2x2 block of the layer at least half covered).
fn inside_at(m: vec2<i32>) -> bool {
    let o = m * 2;
    let a = layer_alpha(o) + layer_alpha(o + vec2<i32>(1, 0)) + layer_alpha(o + vec2<i32>(0, 1)) + layer_alpha(o + vec2<i32>(1, 1));
    return a >= 2.0;
}

fn in_field(m: vec2<i32>) -> bool {
    return m.x >= 0 && m.y >= 0 && m.x < f.sizes.x && m.y < f.sizes.y;
}

@compute @workgroup_size(8, 8)
fn seed(@builtin(global_invocation_id) id: vec3<u32>) {
    let m = vec2<i32>(id.xy);
    if (!in_field(m)) {
        return;
    }
    let inside = inside_at(m);
    var edge = false;
    let around = array<vec2<i32>, 4>(vec2<i32>(1, 0), vec2<i32>(-1, 0), vec2<i32>(0, 1), vec2<i32>(0, -1));
    for (var i = 0; i < 4; i = i + 1) {
        let n = m + around[i];
        // Past the field's edge is outside.
        let other = in_field(n) && inside_at(n);
        if (other != inside) {
            edge = true;
        }
    }
    let flag = select(0.0, 1.0, inside);
    if (edge) {
        textureStore(seeds_out, m, vec4<f32>(vec2<f32>(m), flag, 1.0));
    } else {
        textureStore(seeds_out, m, vec4<f32>(-1.0, -1.0, flag, 0.0));
    }
}

@compute @workgroup_size(8, 8)
fn flood(@builtin(global_invocation_id) id: vec3<u32>) {
    let m = vec2<i32>(id.xy);
    if (!in_field(m)) {
        return;
    }
    let own = textureLoad(seeds_in, m, 0);
    var best = own;
    var best_d = 1e30;
    if (own.w > 0.0) {
        let dd = vec2<f32>(m) - own.xy;
        best_d = dot(dd, dd);
    }
    let k = f.mode.y;
    for (var y = -1; y <= 1; y = y + 1) {
        for (var x = -1; x <= 1; x = x + 1) {
            let n = m + vec2<i32>(x, y) * k;
            if (!in_field(n) || (x == 0 && y == 0)) {
                continue;
            }
            let s = textureLoad(seeds_in, n, 0);
            if (s.w > 0.0) {
                let dd = vec2<f32>(m) - s.xy;
                let d2 = dot(dd, dd);
                if (d2 < best_d) {
                    best_d = d2;
                    best = s;
                }
            }
        }
    }
    textureStore(seeds_out, m, vec4<f32>(best.xy, own.z, best.w));
}

@compute @workgroup_size(8, 8)
fn resolve(@builtin(global_invocation_id) id: vec3<u32>) {
    let m = vec2<i32>(id.xy);
    if (!in_field(m)) {
        return;
    }
    let s = textureLoad(seeds_in, m, 0);
    let inside = s.z > 0.5;
    if (s.w <= 0.0) {
        // No edge anywhere: all inside or all outside.
        let far = select(4096.0, -4096.0, inside);
        textureStore(field_out, m, vec4<f32>(far, 0.0, 0.0, 1.0));
        return;
    }
    let to_seed = s.xy - vec2<f32>(m);
    let d = length(to_seed);
    var normal = vec2<f32>(0.0);
    if (d > 0.0001) {
        normal = to_seed / d;
        if (!inside) {
            normal = -normal;
        }
    }
    // Field texels to layer texels; a boundary texel's centre is half a field texel from the edge it marks.
    let layer_d = (d + 0.5) * 2.0;
    textureStore(field_out, m, vec4<f32>(select(layer_d, -layer_d, inside), normal, 1.0));
}
