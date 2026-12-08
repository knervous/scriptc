// The theme's edge motifs (layer_effects.rs `theme(...)`), appended to layer_effects.wgsl. Each reads only the
// element's shape and time: the signed distance `d` to its silhouette (texels, negative inside) and the outward normal
// `n` there, the band's width, the effect's time `t`, its activity `act` (0 calm .. 1 roused: the value `level` and
// recent triggers), two colours, and the shared noise and palette. None reads the content's pixels, so the same
// functions can draw a band-only overlay over an element they cannot see.
//
// A motif draws only in the band (0 < -d < band), strongest at the edge and fading out by its inner side, and returns
// premultiplied colour. With `t` held still (reduced motion) every motif is a still frame of the same look.

fn noise_at(uv: vec2<f32>) -> vec4<f32> {
    return textureSampleLevel(noise_tex, wrap, uv, 0.0);
}

// The band's weight at depth `u` (0 at the edge, 1 at the band's inner side) and distance `d`.
fn band_weight(u: f32, d: f32) -> f32 {
    return (1.0 - smoothstep(0.6, 1.0, u)) * clamp(0.5 - d, 0.0, 1.0);
}

// Brushed steel: a bevel lit from the top left, streaks along the edge, a glint sweeping round, sparks when roused.
fn motif_steel(p: vec2<f32>, d: f32, n: vec2<f32>, u: f32, t: f32, act: f32, c1: vec4<f32>, c2: vec4<f32>) -> vec4<f32> {
    let tangent = vec2<f32>(-n.y, n.x);
    let lit = 0.5 + 0.5 * dot(n, normalize(vec2<f32>(-0.6, -0.8)));
    let bevel = mix(lit, 0.5, u);
    let streak = noise_at(vec2<f32>(dot(p, tangent) * 0.004, dot(p, n) * 0.05)).g;
    var rgb = mix(c2.rgb, c1.rgb, clamp(bevel * 0.9 + (streak - 0.5) * 0.5, 0.0, 1.0));
    let sweep = fract(dot(p, vec2<f32>(0.0021, 0.0013)) - t * 0.18);
    let glint = exp(-pow((sweep - 0.5) * 14.0, 2.0)) * (0.35 + 0.65 * act);
    // Sparks: a soft round point with a hot core in a few cells, a new set twelve times a second.
    let cell = floor(p / 6.0);
    let off = length(fract(p / 6.0) - vec2<f32>(0.5));
    let spark_n = noise_at((cell + vec2<f32>(floor(t * 12.0) * 13.0 + 0.5, 0.5)) / 256.0).a;
    let spark = step(1.0 - 0.06 * act * act, spark_n) * (1.0 - u) * (0.6 * smoothstep(0.5, 0.0, off) + 0.7 * smoothstep(0.22, 0.08, off));
    rgb = rgb + vec3<f32>(glint * 0.55 + spark);
    let a = band_weight(u, d) * 0.85;
    return vec4<f32>(clamp(rgb, vec3<f32>(0.0), vec3<f32>(1.0)) * a, a);
}

// Ember: glowing cracks along ridges of the noise, pulsing, hotter when roused, over a dark band.
fn motif_ember(p: vec2<f32>, d: f32, u: f32, t: f32, act: f32, c1: vec4<f32>, c2: vec4<f32>) -> vec4<f32> {
    let ridge = noise_at(p / 180.0).b;
    let crack = smoothstep(0.72, 0.93, ridge);
    let pulse = 0.55 + 0.45 * sin(t * 2.6 + noise_at(p / 300.0 + vec2<f32>(0.31, 0.77)).r * 6.2831853);
    let heat = clamp(crack * pulse * (0.6 + 0.6 * act), 0.0, 1.0);
    let hot = palette(5.0, 0.35 + 0.65 * heat);
    let rgb = mix(c2.rgb, hot, crack) + c1.rgb * crack * act * 0.3;
    let a = band_weight(u, d) * max(0.55, crack);
    return vec4<f32>(clamp(rgb, vec3<f32>(0.0), vec3<f32>(1.0)) * a, a);
}

// Lantern: a warm light at the edge that flickers, and motes drifting up through the band.
fn motif_lantern(p: vec2<f32>, d: f32, u: f32, t: f32, act: f32, c1: vec4<f32>, c2: vec4<f32>) -> vec4<f32> {
    let flicker = noise_at(vec2<f32>(t * 0.9, 0.37)).r;
    let light = (1.0 - u) * (0.3 + 0.35 * flicker + 0.4 * act);
    let rising = p + vec2<f32>(0.0, t * 14.0);
    let cell = floor(rising / 9.0);
    let local = fract(rising / 9.0) - vec2<f32>(0.5);
    let pick = noise_at((cell + vec2<f32>(0.5)) / 256.0).a;
    let mote = smoothstep(0.2, 0.0, length(local)) * step(0.88 - 0.1 * act, pick);
    let a = band_weight(u, d) * clamp(light + mote, 0.0, 1.0);
    let rgb = (c1.rgb * light + c2.rgb * mote) / max(light + mote, 0.0001);
    return vec4<f32>(clamp(rgb, vec3<f32>(0.0), vec3<f32>(1.0)) * a, a);
}

// Smoke: a haze at the edge and dark wisps drifting along the band, with a shade that flickers through when roused.
fn motif_smoke(p: vec2<f32>, d: f32, u: f32, t: f32, act: f32, c1: vec4<f32>, c2: vec4<f32>) -> vec4<f32> {
    let f = noise_at(p / 220.0 + vec2<f32>(t * 0.02, -t * 0.035)).r * 0.6 + noise_at(p / 90.0 + vec2<f32>(-t * 0.05, t * 0.02)).g * 0.4;
    let wisp = smoothstep(0.42, 0.72, f);
    let shade = step(0.8, noise_at(vec2<f32>(t * 1.1, 0.71)).r) * (0.4 + 0.6 * act);
    let rgb = mix(c1.rgb, c2.rgb, shade);
    // A haze at the edge under the wisps, so the band always reads.
    let a = band_weight(u, d) * clamp(0.25 * (1.0 - u) + wisp * (0.7 + 0.3 * act) + shade * 0.35 * (1.0 - u), 0.0, 0.92);
    return vec4<f32>(rgb * a, a);
}

// Still water: slow rings from three points near the element's middle, a sheen on their crests.
fn motif_water(p: vec2<f32>, d: f32, u: f32, t: f32, act: f32, c1: vec4<f32>, c2: vec4<f32>, centre: vec2<f32>, size: vec2<f32>) -> vec4<f32> {
    var w = 0.0;
    let seeds = array<vec2<f32>, 3>(vec2<f32>(-0.3, -0.2), vec2<f32>(0.25, 0.1), vec2<f32>(-0.05, 0.3));
    for (var k = 0; k < 3; k = k + 1) {
        let r = length(p - (centre + seeds[k] * size));
        w = w + sin(r * 0.12 - t * (1.4 + 0.6 * act) + f32(k) * 2.1) * exp(-r * 0.004);
    }
    let sheen = smoothstep(0.55, 1.0, w * 0.5 + 0.5);
    let rgb = mix(c1.rgb, c2.rgb, sheen * (0.5 + 0.5 * act));
    let a = band_weight(u, d) * (0.3 + 0.45 * sheen);
    return vec4<f32>(rgb * a, a);
}

// The theme's motif `id` (1 steel, 2 ember, 3 lantern, 4 smoke, 5 water) at `p`, premultiplied; outside the band, or
// for another id, nothing.
fn motif(id: u32, p: vec2<f32>, d: f32, n: vec2<f32>, band: f32, t: f32, act: f32, c1: vec4<f32>, c2: vec4<f32>, centre: vec2<f32>, size: vec2<f32>) -> vec4<f32> {
    let u = clamp(-d / max(band, 1.0), 0.0, 1.0);
    if (d >= 0.5 || u >= 1.0) {
        return vec4<f32>(0.0);
    }
    // The motifs that are materials first take the nearest of the five here.
    var near = array<u32, 16>(0u, 1u, 2u, 3u, 4u, 5u, 2u, 1u, 3u, 5u, 1u, 5u, 4u, 3u, 2u, 5u);
    switch near[min(id, 15u)] {
        case 1u: {
            return motif_steel(p, d, n, u, t, act, c1, c2);
        }
        case 2u: {
            return motif_ember(p, d, u, t, act, c1, c2);
        }
        case 3u: {
            return motif_lantern(p, d, u, t, act, c1, c2);
        }
        case 4u: {
            return motif_smoke(p, d, u, t, act, c1, c2);
        }
        case 5u: {
            return motif_water(p, d, u, t, act, c1, c2, centre, size);
        }
        default: {
            return vec4<f32>(0.0);
        }
    }
}
