// A compositor layer drawn into the window's composite with its effects (layer_effects.rs). With every effect off it
// is the plain composite of the layer: the texel at each pixel's centre, blended over what is there.
//
// The order a fragment runs: displacement (ripple, shockwaves) moves where the layer is read; a liquid bar remaps the
// read around its eased level; the read; relief and foil light the content; the liquid's meniscus and drain trail; the
// theme's edge motif and the rune trace over it; the transition's mask (dissolve, wipe); the glow under it; opacity
// and the clip's coverage.
//
// The layer's texture holds straight (unpremultiplied) RGBA8, as Vello writes it. The pass outputs straight colour
// and blends straight-alpha "over", as the window composites a plain layer.
//
// This file is the pass's whole shader with layer_motifs.wgsl and layer_materials.wgsl appended (the edge motifs, which read only the shape:
// the distance field, the noise and the palette, never the content's pixels). The pass also has a quick shader, built
// first and used for a layer with the first round's effects alone (ripple, glow, dissolve, wipe): this file without
// the lines from each `// [full]` to the next `// [/full]` and without the motifs. Both read the same uniforms and
// bindings. Every input is in the uniform block
// below, one per draw, 36 vec4s (576 bytes) at a 768-byte stride; positions are in the layer's texels unless marked.
// Effects that read the content's pixels: ripple, shockwave, liquid, relief, foil, dissolve's edge tint. Effects that
// read only its shape (alpha, or the distance field made from it): glow, theme, rune, wipe, dissolve's mask.

struct Fx {
    // 0: target width and height (px), the layer's width and height (texels).
    sizes: vec4<f32>,
    // 1: the layer's texel space to the target's pixels: x' = a x + c y + e, y' = b x + d y + f (a, b, c, d here).
    m: vec4<f32>,
    // 2: e, f, opacity, an embedder's materials are bound (1).
    t: vec4<f32>,
    // 3: how far the drawn quad reaches past the texture (texels): left, top, right, bottom.
    outset: vec4<f32>,
    // 4: ripple: centre x, y; amplitude now (0 is off); wavelength.
    ripple: vec4<f32>,
    // 5: ripple: the front's radius now; how far in from the texture's edge displacement fades. z: the second round's time
    // (held still under reduced motion).
    ripple2: vec4<f32>,
    // 6: glow: colour (straight rgb), alpha times strength now (0 is off).
    glow: vec4<f32>,
    // 7: glow: the mask's pad, its extent in texels (width, height).
    glow2: vec4<f32>,
    // 8: transition: kind (0 none, 1 dissolve, 2 wipe), threshold now, edge or softness, dissolve grain.
    trans: vec4<f32>,
    // 9: wipe direction x, y; the box's extent along it; dissolve seed.
    trans2: vec4<f32>,
    // 10: dissolve edge colour (straight rgb, alpha the tint's weight).
    edge: vec4<f32>,
    // 11: the element's border box (x0, y0, x1, y1).
    area: vec4<f32>,
    // 12: the clip in target pixels (x0, y0, x1, y1).
    clip: vec4<f32>,
    // 13: the pointer x, y; its presence (0..1); a relief's light height above the layer.
    pointer: vec4<f32>,
    // 14: liquid: on (1), the level now (0..1 along the bar), its target, axis (0 rightward, 1 upward).
    liquid: vec4<f32>,
    // 15: liquid: the drain trail's top (0..1), its strength now, the slosh's amplitude now (texels), its phase.
    liquid2: vec4<f32>,
    // 16, 17: the meniscus' highlight and the drain trail's tint (straight rgb, alpha strength).
    liquid_color: vec4<f32>,
    drain_color: vec4<f32>,
    // 18-21: shockwaves: centre x, y; amplitude now (0 is off); the front's radius now.
    hit0: vec4<f32>,
    hit1: vec4<f32>,
    hit2: vec4<f32>,
    hit3: vec4<f32>,
    // 22: shockwave wavelength; how far in from the texture's edge displacement fades; its amplitude as it starts, while one
    // runs.
    shock: vec4<f32>,
    // 23: rune: strength (0 is off), the head's place around the contour (0..1), the tail's length (0..1), the base
    // ring's strength (a continuous trace), or -1 for a one-shot trace still on its first lap.
    rune: vec4<f32>,
    // 24: rune: the line's width, its inset from the edge.
    rune2: vec4<f32>,
    // 25: rune colour.
    rune_color: vec4<f32>,
    // 26: relief: strength (0 is off), specular, the fixed light's direction x, y in the plane (toward the light).
    relief: vec4<f32>,
    // 27: relief: the fixed light's height (z of its unit vector), how much the pointer leads it (0..1), its band
    // (texels inside the silhouette; 0 is the whole element).
    relief2: vec4<f32>,
    // 28: relief light colour.
    relief_color: vec4<f32>,
    // 29: foil: strength (0 is off), palette row, the sheen's phase, sparkle density.
    foil: vec4<f32>,
    // 30: foil: the sparkle's frame.
    foil2: vec4<f32>,
    // 31: theme: motif (0 none), band width, strength times the root's intensity, activity (0..1).
    theme: vec4<f32>,
    // 32: the time again (a theme reads it here), texels per CSS px, a material's saturation, its scale.
    theme2: vec4<f32>,
    // 33, 34: theme colours: light and dark.
    theme_c1: vec4<f32>,
    theme_c2: vec4<f32>,
    // 35: the distance field: bound (1), its width and height (field texels), layer texels per field texel.
    field: vec4<f32>,
}

@group(0) @binding(0) var<uniform> fx: Fx;
@group(0) @binding(1) var layer: texture_2d<f32>;
@group(0) @binding(2) var glow_mask: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
// The distance field: (signed distance, outward normal x, y, 1), negative inside.
@group(0) @binding(4) var field_tex: texture_2d<f32>;
@group(0) @binding(5) var noise_tex: texture_2d<f32>;
@group(0) @binding(6) var palette_tex: texture_2d<f32>;
// Repeating, linear: the noise tiles.
@group(0) @binding(7) var wrap: sampler;
@group(0) @binding(8) var glyph_tex: texture_2d<f32>;

struct Varying {
    @builtin(position) position: vec4<f32>,
    // Where this fragment is in the layer's texel space (pixel centres at .5).
    @location(0) local: vec2<f32>,
}

@vertex
fn vs(@builtin(vertex_index) index: u32) -> Varying {
    // Two triangles over the texture grown by the outset.
    var corners = array<vec2<f32>, 6>(
        vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 0.0), vec2<f32>(0.0, 1.0),
        vec2<f32>(1.0, 0.0), vec2<f32>(1.0, 1.0), vec2<f32>(0.0, 1.0),
    );
    let corner = corners[index];
    let lo = -fx.outset.xy;
    let hi = fx.sizes.zw + fx.outset.zw;
    let local = lo + (hi - lo) * corner;
    let px = vec2<f32>(
        fx.m.x * local.x + fx.m.z * local.y + fx.t.x,
        fx.m.y * local.x + fx.m.w * local.y + fx.t.y,
    );
    var out: Varying;
    out.position = vec4<f32>(px.x / fx.sizes.x * 2.0 - 1.0, 1.0 - px.y / fx.sizes.y * 2.0, 0.0, 1.0);
    out.local = local;
    return out;
}

// The layer's straight texel at `q`, bilinear; transparent outside the texture.
fn read_layer(q: vec2<f32>) -> vec4<f32> {
    let size = fx.sizes.zw;
    if (q.x < 0.0 || q.y < 0.0 || q.x > size.x || q.y > size.y) {
        return vec4<f32>(0.0);
    }
    return textureSampleLevel(layer, smp, q / size, 0.0);
}

// How strongly displacement applies at `p`: none at the texture's edge, full `pin` texels in.
fn pinned(p: vec2<f32>, pin: f32) -> f32 {
    let size = fx.sizes.zw;
    let inset = min(min(p.x, p.y), min(size.x - p.x, size.y - p.y));
    return clamp(inset / max(pin, 1.0), 0.0, 1.0);
}

// The read moved back along the ray from `centre` by a wave packet's height: `front` its radius now, `amplitude` its
// height, `wavelength` crest to crest.
fn wave_source(p: vec2<f32>, centre: vec2<f32>, amplitude: f32, wavelength: f32, front: f32, pin: f32) -> vec2<f32> {
    let to = p - centre;
    let r = length(to);
    if (r < 0.0001) {
        return p;
    }
    // Distance behind (+) or ahead of (-) the front, in wavelengths: one packet of crests that travels with it.
    let behind = (front - r) / max(wavelength, 1.0);
    let height = amplitude * sin(6.2831853 * behind) * exp(-2.0 * behind * behind);
    return p - (to / r) * height * pinned(p, pin);
}

fn ripple_source(p: vec2<f32>) -> vec2<f32> {
    if (fx.ripple.z == 0.0) {
        return p;
    }
    return wave_source(p, fx.ripple.xy, fx.ripple.z, fx.ripple.w, fx.ripple2.x, fx.ripple2.y);
}

// [full] The second round's functions (shockwaves, the liquid bar, relief, foil, the distance field and the rune trace):
// the quick pass's shader leaves out everything from here to [/full] (layer_effects.rs `quick_shader`).
fn shock_source(p: vec2<f32>) -> vec2<f32> {
    var q = p;
    if (fx.hit0.z != 0.0) {
        q = wave_source(q, fx.hit0.xy, fx.hit0.z, fx.shock.x, fx.hit0.w, fx.shock.y);
    }
    if (fx.hit1.z != 0.0) {
        q = wave_source(q, fx.hit1.xy, fx.hit1.z, fx.shock.x, fx.hit1.w, fx.shock.y);
    }
    if (fx.hit2.z != 0.0) {
        q = wave_source(q, fx.hit2.xy, fx.hit2.z, fx.shock.x, fx.hit2.w, fx.shock.y);
    }
    if (fx.hit3.z != 0.0) {
        q = wave_source(q, fx.hit3.xy, fx.hit3.z, fx.shock.x, fx.hit3.w, fx.shock.y);
    }
    return q;
}

// A liquid bar's position along its axis (0..1 from the start of the fill) and across it (0..1), at `q`.
fn bar_coords(q: vec2<f32>) -> vec2<f32> {
    let lo = fx.area.xy;
    let size = max(fx.area.zw - fx.area.xy, vec2<f32>(1.0));
    let u = (q - lo) / size;
    if (fx.liquid.w > 0.5) {
        return vec2<f32>(1.0 - u.y, u.x);
    }
    return u;
}

// The texel position of bar coordinates `b` (the inverse of bar_coords).
fn bar_point(b: vec2<f32>) -> vec2<f32> {
    let lo = fx.area.xy;
    let size = max(fx.area.zw - fx.area.xy, vec2<f32>(1.0));
    if (fx.liquid.w > 0.5) {
        return lo + vec2<f32>(b.y, 1.0 - b.x) * size;
    }
    return lo + b * size;
}

// The bar's length along its axis (texels).
fn bar_length() -> f32 {
    let size = fx.area.zw - fx.area.xy;
    return max(select(size.x, size.y, fx.liquid.w > 0.5), 1.0);
}

// The surface's place along the bar at cross position `c`: the level, swaying with the slosh.
fn bar_surface(c: f32) -> f32 {
    let sway = fx.liquid2.z * sin(3.14159 * c + fx.liquid2.w) / bar_length();
    return fx.liquid.y + sway;
}

// Where a liquid bar reads `q` from: its texture shows the bar at its target (the page's plain fill); between the
// eased surface and the target the read moves to the fill's last column (the level is above the target, draining) or
// to the track's far end (below it, filling).
fn liquid_source(q: vec2<f32>) -> vec2<f32> {
    let b = bar_coords(q);
    if (b.x < 0.0 || b.x > 1.0 || b.y < 0.0 || b.y > 1.0) {
        return q;
    }
    let surface = bar_surface(b.y);
    let goal = fx.liquid.z;
    let texel = 1.5 / bar_length();
    if (b.x < surface && b.x >= goal && goal > 2.0 * texel) {
        return bar_point(vec2<f32>(goal - texel, b.y));
    }
    if (b.x >= surface && b.x < goal && goal < 1.0 - 2.0 * texel) {
        return bar_point(vec2<f32>(1.0 - texel, b.y));
    }
    return q;
}

// The meniscus' highlight and the drain trail over a liquid bar, on straight `rgb`.
fn liquid_overlay(q: vec2<f32>, rgb: vec3<f32>) -> vec3<f32> {
    let b = bar_coords(q);
    if (b.x < 0.0 || b.x > 1.0 || b.y < 0.0 || b.y > 1.0) {
        return rgb;
    }
    var out = rgb;
    let surface = bar_surface(b.y);
    // The amount just lost: from the surface up to where the level was.
    if (b.x >= surface && b.x < fx.liquid2.x) {
        out = mix(out, fx.drain_color.rgb, clamp(fx.drain_color.a * fx.liquid2.y, 0.0, 1.0));
    }
    if (fx.t.w > 0.5 && fx.liquid_color.a > 0.0) {
        out = liquid_material(q, b, surface, out);
    }
    let off = abs(b.x - surface) * bar_length();
    if (off < 1.5) {
        out = mix(out, fx.liquid_color.rgb, clamp(fx.liquid_color.a * (1.0 - off / 1.5), 0.0, 1.0));
    }
    return out;
}

fn luminance(c: vec3<f32>) -> f32 {
    return dot(c, vec3<f32>(0.299, 0.587, 0.114));
}

// Relief: the content's brightness (times its alpha) as height, its normal lit; flat regions keep their colour.
fn relief(q: vec2<f32>, rgb: vec3<f32>) -> vec3<f32> {
    let r = read_layer(q + vec2<f32>(1.0, 0.0));
    let l = read_layer(q - vec2<f32>(1.0, 0.0));
    let d = read_layer(q + vec2<f32>(0.0, 1.0));
    let u = read_layer(q - vec2<f32>(0.0, 1.0));
    let gx = (luminance(r.rgb) * r.a - luminance(l.rgb) * l.a) * 0.5;
    let gy = (luminance(d.rgb) * d.a - luminance(u.rgb) * u.a) * 0.5;
    let k = fx.relief.x * 6.0;
    let n = normalize(vec3<f32>(-gx * k, -gy * k, 1.0));
    // The fixed light, led toward the pointer by its presence.
    let fixed_light = vec3<f32>(fx.relief.z, fx.relief.w, fx.relief2.x);
    let toward = vec3<f32>(fx.pointer.xy - q, fx.pointer.w);
    let pointer_light = normalize(select(vec3<f32>(0.0, 0.0, 1.0), toward, length(toward) > 0.0001));
    let light = normalize(mix(fixed_light, pointer_light, fx.relief2.y * fx.pointer.z));
    let diffuse = dot(n, light) - light.z;
    let halfway = normalize(light + vec3<f32>(0.0, 0.0, 1.0));
    let spec = pow(max(dot(n, halfway), 0.0), 32.0) - pow(halfway.z, 32.0);
    return clamp(rgb * (1.0 + diffuse) + fx.relief_color.rgb * fx.relief.y * max(spec, 0.0), vec3<f32>(0.0), vec3<f32>(1.0));
}

fn palette(row: f32, x: f32) -> vec3<f32> {
    return textureSampleLevel(palette_tex, smp, vec2<f32>(fract(x) * (255.0 / 256.0) + 0.5 / 256.0, (row + 0.5) / 16.0), 0.0).rgb;
}

// Foil: iridescence and sparkle on the content's bright parts.
fn foil(p: vec2<f32>, rgb: vec3<f32>, alpha: f32) -> vec3<f32> {
    let mask = smoothstep(0.5, 0.85, luminance(rgb)) * alpha;
    let size = max(fx.area.zw - fx.area.xy, vec2<f32>(1.0));
    let u = (p - fx.area.xy) / max(size.x, size.y);
    let phase = dot(u, vec2<f32>(0.8, 0.6)) * 1.6 + fx.foil.z;
    let sheen = palette(fx.foil.y, phase);
    // Sparkle: one texel in a few hundred lights for a frame.
    let cell = floor(p / 2.0) + vec2<f32>(fx.foil2.x * 37.0, fx.foil2.x * 17.0);
    let n = textureSampleLevel(noise_tex, wrap, (cell + vec2<f32>(0.5)) / 256.0, 0.0).a;
    let sparkle = smoothstep(1.0 - fx.foil.w, 1.0, n);
    let k = clamp(fx.foil.x * mask, 0.0, 1.0);
    return clamp(mix(rgb, rgb * 0.55 + sheen * 0.6, k * 0.8) + vec3<f32>(sparkle * k), vec3<f32>(0.0), vec3<f32>(1.0));
}

// The distance field at `p`: signed distance (texels, negative inside) and the outward normal.
fn field_at(p: vec2<f32>) -> vec3<f32> {
    let ratio = max(fx.field.w, 1.0);
    let at = (p / ratio) / max(fx.field.yz, vec2<f32>(1.0));
    return textureSampleLevel(field_tex, smp, at, 0.0).xyz;
}

// The rune trace's coverage at `p` (0..1): a line along the contour `inset` inside the edge, lit behind its head.
fn rune_cover(p: vec2<f32>, d: f32) -> f32 {
    let width = max(fx.rune2.x, 0.5);
    let line = 1.0 - smoothstep(width * 0.5 - 0.6, width * 0.5 + 0.6, abs(d + fx.rune2.y));
    if (line <= 0.0) {
        return 0.0;
    }
    let centre = (fx.area.xy + fx.area.zw) * 0.5;
    let to = p - centre;
    // Around the contour from the top, clockwise.
    let around = fract(atan2(to.x, -to.y) / 6.2831853 + 1.0);
    var behind = fx.rune.y - around;
    if (fx.rune.w >= 0.0) {
        behind = fract(behind);
    }
    var lit = 0.0;
    if (behind >= 0.0 && behind < fx.rune.z) {
        lit = 1.0 - behind / max(fx.rune.z, 0.0001);
    }
    return line * max(lit, max(fx.rune.w, 0.0));
}

// Straight `rgb` at `alpha` under premultiplied `top`: the result, straight.
fn over(top: vec4<f32>, rgb: vec3<f32>, alpha: f32) -> vec4<f32> {
    let a = top.a + alpha * (1.0 - top.a);
    if (a <= 0.0) {
        return vec4<f32>(0.0);
    }
    return vec4<f32>((top.rgb + rgb * alpha * (1.0 - top.a)) / a, a);
}
// [/full]

// A hash of an integer cell to [0, 1): a few rounds of multiply and xor-shift.
fn cell_hash(c: vec2<i32>, seed: u32) -> f32 {
    var h = (bitcast<u32>(c.x) * 0x9e3779b1u) ^ (bitcast<u32>(c.y) * 0x85ebca77u) ^ (seed * 0xc2b2ae3du);
    h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
    h = (h ^ (h >> 12u)) * 0x297a2d39u;
    h = h ^ (h >> 15u);
    return f32(h >> 8u) * (1.0 / 16777216.0);
}

// Smooth value noise at `x` (cells), in [0, 1).
fn value_noise(x: vec2<f32>, seed: u32) -> f32 {
    let i = vec2<i32>(floor(x));
    let f = fract(x);
    let w = f * f * (3.0 - 2.0 * f);
    let a = cell_hash(i, seed);
    let b = cell_hash(i + vec2<i32>(1, 0), seed);
    let c = cell_hash(i + vec2<i32>(0, 1), seed);
    let d = cell_hash(i + vec2<i32>(1, 1), seed);
    return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}

// The dissolve's field at `p`: a coarse and a fine layer of noise, in [0, 1).
fn dissolve_field(p: vec2<f32>) -> f32 {
    let grain = max(fx.trans.w, 1.0);
    let seed = u32(fx.trans2.w);
    let coarse = value_noise(p / grain, seed);
    let fine = value_noise(p / (grain * 0.37) + vec2<f32>(17.3, 41.9), seed + 1u);
    return clamp(0.7 * coarse + 0.3 * fine, 0.0, 0.99999);
}

@fragment
fn fs(v: Varying) -> @location(0) vec4<f32> {
    let p = v.local;
    // How much of this pixel the clip covers (the window's plain layer composite antialiases a fractional clip edge so).
    let cover_x = clamp(min(v.position.x + 0.5, fx.clip.z) - max(v.position.x - 0.5, fx.clip.x), 0.0, 1.0);
    let cover_y = clamp(min(v.position.y + 0.5, fx.clip.w) - max(v.position.y - 0.5, fx.clip.y), 0.0, 1.0);
    var q = ripple_source(p);
    // [full]
    q = shock_source(q);
    if (fx.liquid.x > 0.0) {
        q = liquid_source(q);
    }
    // [/full]
    let straight = read_layer(q);
    var rgb = straight.rgb;
    var alpha = straight.a;
    // The element's own coverage before a transition takes it away: a glow is outside it, motifs inside.
    let solid = straight.a;

    // [full]
    if (fx.relief.x > 0.0) {
        let lit = relief(q, rgb);
        var keep = 1.0;
        if (fx.relief2.z > 0.0 && fx.field.x > 0.0) {
            // Only the band along the silhouette (the field's distance, negative inside), fading out by its inner side.
            let d = field_at(p).x;
            keep = 1.0 - smoothstep(0.6, 1.0, clamp(-d / fx.relief2.z, 0.0, 1.0));
        }
        rgb = mix(rgb, lit, keep);
    }
    if (fx.foil.x > 0.0) {
        rgb = foil(p, rgb, alpha);
    }
    if (fx.liquid.x > 0.0) {
        rgb = liquid_overlay(p, rgb);
    }
    if (fx.field.x > 0.0 && (fx.theme.x > 0.0 || fx.rune.x > 0.0)) {
        let f = field_at(p);
        if (fx.theme.x > 0.0 && fx.theme.z > 0.0 && f.x < 0.0) {
            var m = vec4<f32>(0.0);
            if (fx.t.w > 0.5) {
                m = inlay(u32(fx.theme.x), p, f.x, f.yz, fx.theme.y, fx.theme2.x, fx.theme.w, fx.theme_c1, fx.theme_c2) * clamp(fx.theme.z, 0.0, 1.0) * solid;
            } else {
                m = motif(u32(fx.theme.x), p, f.x, f.yz, fx.theme.y, fx.theme2.x, fx.theme.w, fx.theme_c1, fx.theme_c2, (fx.area.xy + fx.area.zw) * 0.5, fx.area.zw - fx.area.xy) * clamp(fx.theme.z, 0.0, 4.0) * solid;
            }
            let top = vec4<f32>(m.rgb, clamp(m.a, 0.0, 1.0));
            let o = over(vec4<f32>(min(top.rgb, vec3<f32>(top.a)), top.a), rgb, alpha);
            rgb = o.rgb;
            alpha = o.a;
        }
        if (fx.t.w > 0.5 && fx.theme.x > 0.0 && f.x < 0.0) {
            let k = impact(p) * min(fx.theme.z, 1.0) * solid * 0.6;
            let o = over(vec4<f32>(mix(fx.theme_c1.rgb, vec3<f32>(1.0), 0.5) * k, k), rgb, alpha);
            rgb = o.rgb;
            alpha = o.a;
        }
        if (fx.rune.x > 0.0) {
            let k = clamp(rune_cover(p, f.x) * fx.rune.x * fx.rune_color.a, 0.0, 1.0) * solid;
            let o = over(vec4<f32>(fx.rune_color.rgb * k, k), rgb, alpha);
            rgb = o.rgb;
            alpha = o.a;
        }
    }
    // [/full]

    // Transition: what is gone below the threshold, an edge band just above it.
    let kind = fx.trans.x;
    if (kind == 1.0) {
        let n = dissolve_field(p);
        let threshold = fx.trans.y;
        let band = max(fx.trans.z, 0.0001);
        let aa = max(fwidth(n), 0.0001);
        let keep = clamp((n - threshold) / aa, 0.0, 1.0);
        let edge = 1.0 - clamp((n - threshold) / band, 0.0, 1.0);
        rgb = mix(rgb, fx.edge.rgb, edge * fx.edge.a);
        alpha = alpha * keep;
    } else if (kind == 2.0) {
        // Across the border box; what the texture holds before or past it (a shadow) goes with the box's first or last
        // edge.
        let centre = (fx.area.xy + fx.area.zw) * 0.5;
        let s = clamp(dot(p - centre, fx.trans2.xy) / max(fx.trans2.z, 1.0) + 0.5, 0.0, 1.0);
        let soft = fx.trans.z;
        var keep = select(0.0, 1.0, s >= fx.trans.y);
        if (soft > 0.0) {
            keep = clamp((s - fx.trans.y) / soft, 0.0, 1.0);
        }
        alpha = alpha * keep;
    }

    // Glow: the blurred alpha, tinted, outside the element (where a transition took the element away, the page shows),
    // under the layer (composed premultiplied, then straight again).
    if (fx.glow.a > 0.0) {
        let pad = fx.glow2.x;
        let at = (p + vec2<f32>(pad)) / fx.glow2.yz;
        let m = textureSampleLevel(glow_mask, smp, at, 0.0).r;
        let g = clamp(m * fx.glow.a, 0.0, 1.0) * (1.0 - solid);
        let under = 1.0 - alpha;
        let a = alpha + g * under;
        if (a > 0.0) {
            rgb = (rgb * alpha + fx.glow.rgb * g * under) / a;
        }
        alpha = a;
    }

    // Straight colour, blended straight-alpha "over" as the plain composite is: with no effect, the same values go to
    // the same blend, so the pixels are the plain layer's.
    return vec4<f32>(rgb, alpha * fx.t.z * cover_x * cover_y);
}
