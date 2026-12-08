// The edge motifs drawn from materials (layer_effects/materials.rs: an embedder's texture tiles), appended to
// layer_effects.wgsl and layer_motifs.wgsl. With no materials bound (fx.t.w is 0) the procedural motifs draw instead.
//
// A motif here is a strip of its material set into the element's edge: a lip of the element's own surface outside it, a
// groove whose walls take the light from the top left, the material in the groove. All lengths are CSS px: `q` is the
// place in the element, `e` the depth inside the silhouette, `s` the place along the edge (around), `b` the band.
//
// Tiles 0-8 are materials, colour in rgb and a mask in alpha (steel, ember, lantern, water, iron, glass, moss, amber,
// rift); 9 and 10 hold a mask in each channel (smoke, caustics, leaves, wind; song, curtains, lines, foam); 11 single
// images (cracks from a blow, a 4x4 sheet of sparks, a 4x4 sheet of marks).

@group(0) @binding(9) var materials: texture_2d_array<f32>;

const TO_LIGHT: vec2<f32> = vec2<f32>(-0.6, -0.8);
const LIP: f32 = 1.6;

// Tile `i` at `uv` (tiles), where a tile spans `span` CSS px, `soft` mip levels blurrier. Alpha is kept from 1/255 up.
fn tile_soft(i: i32, uv: vec2<f32>, span: f32, soft: f32) -> vec4<f32> {
    let per_px = f32(textureDimensions(materials).x) / max(span * max(fx.theme2.y, 0.25) * max(fx.theme2.w, 0.05), 1.0);
    let v = textureSampleLevel(materials, wrap, uv, i, max(log2(per_px), 0.0) + soft);
    return vec4<f32>(v.rgb, clamp((v.a * 255.0 - 1.0) / 254.0, 0.0, 1.0));
}

fn tile(i: i32, q: vec2<f32>, span: f32) -> vec4<f32> {
    return tile_soft(i, q / span, span, 0.0);
}

// The surface normal of tile `i`'s mask read as a height, `k` how steep.
fn tile_normal(i: i32, q: vec2<f32>, span: f32, k: f32) -> vec3<f32> {
    let d = 0.8;
    let x = tile(i, q + vec2<f32>(d, 0.0), span).a - tile(i, q - vec2<f32>(d, 0.0), span).a;
    let y = tile(i, q + vec2<f32>(0.0, d), span).a - tile(i, q - vec2<f32>(0.0, d), span).a;
    return normalize(vec3<f32>(-x * k, -y * k, 1.0));
}

// One picture of the 4x4 sheet in tile 11's channel `c`, in a grid of `cell` px over `q`: each cell of the grid holds one
// with chance `chance`, drawn anew for each `turn`. `among` is the eight it picks among (4 bits each, the first lowest).
const STARS: u32 = 0xE940E910u;
const MOTES: u32 = 0xD2E2D272u;
const FIRST: u32 = 0x76543210u;
fn sheet(q: vec2<f32>, cell: f32, c: i32, chance: f32, turn: f32, among: u32) -> f32 {
    let g = floor(q / cell);
    let pick = noise_at((g + vec2<f32>(turn * 13.0 + 0.5, turn * 5.0 + 0.5)) / 256.0).a;
    if (pick < 1.0 - chance) {
        return 0.0;
    }
    let which = f32((among >> (4u * u32(noise_at((g + vec2<f32>(turn * 7.0 + 31.5, 77.5)) / 256.0).a * 7.99))) & 15u);
    let at = (vec2<f32>(which % 4.0, floor(which / 4.0)) + vec2<f32>(0.1) + fract(q / cell) * 0.8) / 4.0;
    return tile_soft(11, at, cell * 5.0, 0.0)[c];
}

fn over_light(base: vec4<f32>, light: vec3<f32>) -> vec4<f32> {
    let l = clamp(light, vec3<f32>(0.0), vec3<f32>(1.0));
    let a = max(l.r, max(l.g, l.b));
    return vec4<f32>(l + base.rgb * (1.0 - a), a + base.a * (1.0 - a));
}

// Straight `rgb` at `a`, premultiplied.
fn solid_at(rgb: vec3<f32>, a: f32) -> vec4<f32> {
    return vec4<f32>(clamp(rgb, vec3<f32>(0.0), vec3<f32>(1.0)) * a, a);
}

// A hot colour for `heat` (0 dark .. 1 white hot), leaning to `c`.
fn hot_color(heat: f32, c: vec3<f32>) -> vec3<f32> {
    return mix(palette(5.0, 0.16 + 0.84 * clamp(heat, 0.0, 1.0)), c * (0.35 + 1.1 * heat), 0.32);
}

// The material of motif `id` in its groove, premultiplied.
fn material(id: u32, q: vec2<f32>, e: f32, side: vec2<f32>, b: f32, t: f32, act: f32, c1: vec3<f32>, c2: vec3<f32>) -> vec4<f32> {
    let light3 = normalize(vec3<f32>(TO_LIGHT * 0.9, 0.75));
    let halfway = normalize(light3 + vec3<f32>(0.0, 0.0, 1.0));
    // From the groove's outer wall (0) to its inner one (1).
    let w = clamp((e - LIP) / max(b - 2.0 * LIP, 1.0), 0.0, 1.0);
    let flicker = noise_at(vec2<f32>(t * 0.9, 0.37)).r;
    let s = side.x;
    switch id {
        case 1u: {
            // Steel: hammered plate in the theme's two metals, a glint running round it, sparks off a blow.
            let m = tile(0, q, 150.0);
            let n = tile_normal(0, q, 150.0, 2.2);
            let tone = clamp((luminance(m.rgb) - 0.22) * 2.1, 0.0, 1.0);
            let metal = mix(m.rgb * 1.1, mix(c2, c1, tone), 0.7);
            let sweep = fract(dot(q, vec2<f32>(0.0021, 0.0013)) - t * 0.16);
            let glint = exp(-pow((sweep - 0.5) * 12.0, 2.0)) * (0.35 + 0.65 * act);
            let shine = pow(max(dot(n, halfway), 0.0), 18.0);
            let lit = metal * (0.42 + 0.62 * max(dot(n, light3), 0.0)) + c1 * shine * (0.10 + 0.75 * glint) + vec3<f32>(glint * 0.12);
            let spark = sheet(q, 13.0, 1, 0.26 * act * act * act, floor(t * 11.0), STARS);
            return over_light(solid_at(lit, 0.97), vec3<f32>(1.0, 0.93, 0.78) * spark);
        }
        case 2u: {
            // Ember: a cooled crust, its cracks breathing heat.
            let m = tile(1, q, 120.0);
            let pulse = 0.5 + 0.5 * sin(t * 2.1 + noise_at(q / 190.0).r * 12.0);
            let heat = (0.6 + 0.4 * pulse) * (0.65 + 0.5 * act);
            let halo = tile_soft(1, q / 120.0, 120.0, 2.6).a;
            let crust = m.rgb * (0.75 + 0.3 * tile_normal(1, q, 120.0, 1.5).y) + c2 * 0.12;
            let glow = hot_color(m.a * heat, c1) * smoothstep(0.08, 0.5, m.a) + c1 * halo * heat * 0.9;
            return over_light(solid_at(crust, 0.97), glow);
        }
        case 3u: {
            // Lantern: a horn pane with a flame behind it, motes loose in the light.
            let m = tile(2, q, 170.0);
            let sway = (noise_at(vec2<f32>(s / 60.0, t * 0.35)).r - 0.5) * 0.28;
            let flame = tile_soft(2, vec2<f32>(s / 52.0 + sway, 0.90 - 0.60 * w), 52.0, 0.0).a;
            let lamp = 0.42 + 0.22 * flicker + 0.35 * act;
            let pane = m.rgb * mix(vec3<f32>(1.0), c1 * 1.15, 0.5) * lamp * 0.82;
            let rise = q + vec2<f32>(sin(t * 0.8 + q.y * 0.05) * 2.0, t * 9.0);
            let mote = sheet(rise, 15.0, 1, 0.07 + 0.1 * act, 2.0, MOTES);
            return over_light(solid_at(pane, 0.95), mix(c1, c2, flame * 0.7) * flame * (0.34 + 0.5 * lamp) + c2 * mote * 0.9);
        }
        case 4u: {
            // Smoke: ribbons turning over themselves in a dark groove, a shade passing through.
            let a = tile_soft(9, q / 130.0 + vec2<f32>(t * 0.030, -t * 0.018), 130.0, 0.0).r;
            let c = tile_soft(9, q.yx / 95.0 + vec2<f32>(-t * 0.022, t * 0.034) + vec2<f32>(a * 0.04), 95.0, 0.0).r;
            let dense = 1.0 - exp(-1.5 * (a + c * 0.8));
            let shade = smoothstep(0.62, 0.9, noise_at(vec2<f32>(t * 0.23 + s / 700.0, 0.71)).r) * (0.35 + 0.65 * act);
            let smoke = mix(c1 * 1.5 + vec3<f32>(0.05), vec3<f32>(0.75, 0.7, 0.85), dense * 0.35) * dense * (0.6 + 0.45 * act);
            return over_light(solid_at(c2, 0.88), smoke * (1.0 - 0.65 * shade));
        }
        case 5u: {
            // Still water: a slate bed under slow rings, light moving on the stones.
            let n = tile_normal(3, q * vec2<f32>(1.0, -1.0) + vec2<f32>(t * 1.6, t * 1.1), 88.0, 1.4) + tile_normal(3, q.yx - vec2<f32>(t * 1.2, t * 0.5), 128.0, 1.4);
            let bed = tile(3, q + n.xy * 7.0, 120.0).rgb;
            let net = min(tile(9, q + n.xy * 4.0 + vec2<f32>(t * 2.5, 0.0), 90.0).g, tile(9, q.yx - vec2<f32>(0.0, t * 2.1), 110.0).g);
            let shine = pow(max(dot(normalize(n), halfway), 0.0), 22.0);
            let water = bed * mix(vec3<f32>(1.15), c1 * 1.9, 0.5);
            return over_light(solid_at(water, 0.95), c2 * (shine * (0.22 + 0.3 * act) + net * (0.4 + 0.4 * act)));
        }
        case 6u: {
            // Iron: riveted plates, their seams hot.
            let m = tile(4, q, 130.0);
            let pulse = 0.5 + 0.5 * sin(t * 1.7 + noise_at(q / 260.0).r * 9.0);
            let heat = (0.5 + 0.25 * pulse) * (0.5 + 0.75 * act);
            let halo = tile_soft(4, q / 130.0, 130.0, 2.4).a;
            let spark = sheet(q + vec2<f32>(0.0, t * 22.0), 13.0, 1, 0.22 * act * act * act, floor(t * 7.0), STARS);
            return over_light(solid_at(m.rgb * 1.25 + c2 * 0.1, 0.97), hot_color(m.a * heat * 1.1, c1) * smoothstep(0.1, 0.6, m.a) + c1 * halo * heat * 0.95 + vec3<f32>(1.0, 0.8, 0.5) * spark);
        }
        case 7u: {
            // Stained glass: leaded panes, a beam passing behind them.
            let m = tile(5, q, 110.0);
            let sweep = fract(dot(q, vec2<f32>(0.0024, 0.0018)) - t * 0.07);
            let beam = exp(-pow((sweep - 0.5) * 5.0, 2.0));
            let pane = m.rgb * mix(vec3<f32>(1.0), c1, 0.25) * (0.5 + 0.55 * beam + 0.35 * act);
            let lead = vec3<f32>(0.09, 0.085, 0.1) * (1.0 + 1.6 * max(dot(tile_normal(5, q, 110.0, 1.5), light3), 0.0));
            return over_light(solid_at(mix(pane, lead, smoothstep(0.35, 0.7, m.a)), 0.96), c1 * beam * (1.0 - m.a) * 0.14);
        }
        case 8u: {
            // Leaf light: sun through a canopy, moving as the branches do.
            let a = tile(9, q + vec2<f32>(sin(t * 0.7) * 5.0, cos(t * 0.5) * 3.0), 130.0).b;
            let c = tile(9, q.yx + vec2<f32>(cos(t * 0.45) * 6.0, sin(t * 0.6) * 4.0), 180.0).b;
            let sun = clamp(a * 0.85 + c * 0.45, 0.0, 1.0);
            return over_light(solid_at(c1 * 0.10, 0.6), mix(c1, c2, sun * 0.6) * sun * (0.6 + 0.4 * act));
        }
        case 9u: {
            // Moss: grown out from the cracks and roots, farther as the element is roused, dew on it.
            let m = tile(6, q, 120.0);
            let cover = 0.62 + 0.36 * act + 0.03 * sin(t * 0.6 + q.x * 0.02);
            let grown = smoothstep(1.0 - cover - 0.08, 1.0 - cover + 0.14, m.a + 0.12);
            let moss = m.rgb * mix(vec3<f32>(1.5), c1 * 3.0, 0.3) * (0.8 + 0.4 * m.a);
            let dew = sheet(q, 17.0, 1, 0.10, 5.0, MOTES) * (0.5 + 0.5 * sin(t * 1.9 + q.x * 0.4));
            return over_light(solid_at(mix(m.rgb * 0.45, moss, grown), 0.55 + 0.41 * grown), c2 * max(dew, 0.0) * 0.8 * grown);
        }
        case 10u: {
            // Wind: streaks driven along the edge.
            let a = tile_soft(9, vec2<f32>(s / 240.0 - t * 0.42, side.y / 30.0), 120.0, 0.0).a;
            let c = tile_soft(9, vec2<f32>(s / 330.0 - t * 0.27 + 0.4, side.y / 40.0 + 0.37), 120.0, 0.0).a;
            let gust = 0.55 + 0.45 * sin(s / 70.0 - t * 1.9);
            return over_light(solid_at(c2 * (0.5 + 0.35 * gust), 0.88), c1 * clamp(a * 1.5 + c * 1.1, 0.0, 1.0) * (0.8 + 0.4 * act));
        }
        case 11u: {
            // Song: standing waves that ring and travel.
            let m = tile(10, q, 84.0).r;
            let ring = 0.5 + 0.5 * sin(m * 9.0 - t * (1.6 + 2.2 * act));
            let line = smoothstep(0.35, 0.95, m);
            return over_light(solid_at(c1 * 0.16, 0.86), mix(c1, c2, line * ring * 0.8) * (line * 0.8 + ring * ring * m * 0.45) * (0.8 + 0.35 * act));
        }
        case 12u: {
            // Aurora: curtains standing on the groove's outer wall, marks glimmering in them.
            let drift = (noise_at(vec2<f32>(s / 240.0, t * 0.10)).r - 0.5) * 0.35;
            let a = tile_soft(10, vec2<f32>(s / 190.0 + drift + t * 0.010, 0.80 - 0.62 * w), 190.0, 0.0).g;
            let c = tile_soft(10, vec2<f32>(s / 120.0 - drift - t * 0.016, 0.78 - 0.50 * w), 120.0, 0.0).g;
            let hue = 0.5 + 0.5 * sin(s / 90.0 + t * 0.35);
            let tint = mix(c1, mix(c1.brg, c2 * 2.2, 0.35), hue * 0.55 + 0.25 * w);
            let mark = sheet(q, 15.0, 2, 0.3, floor(t * 0.25), FIRST) * sin(fract(t * 0.25) * 3.14159);
            return over_light(solid_at(c2 * 0.55, 0.88), tint * clamp(a * 0.9 + c * 0.55, 0.0, 1.0) * (0.7 + 0.45 * act) + c1 * mark * (0.35 + 0.4 * act));
        }
        case 13u: {
            // Amber: thick brew turning slowly, bubbles going up through it.
            let turn = vec2<f32>(noise_at(q / 210.0 + vec2<f32>(t * 0.02, 0.0)).r, noise_at(q / 210.0 + vec2<f32>(0.4, t * 0.02)).g) * 34.0;
            let m = tile(7, q + turn + vec2<f32>(t * 1.5, 0.0), 150.0).rgb;
            let up = vec2<f32>(sin(t + q.y * 0.07) * 1.2, t * (7.0 + 9.0 * act));
            let bubble = max(tile(7, q + up, 74.0).a, tile(7, q + up * 0.6 + vec2<f32>(31.0, 0.0), 50.0).a * 0.8);
            return over_light(solid_at(m * mix(vec3<f32>(0.85), c1 * 1.1, 0.4) * (0.72 + 0.35 * act), 0.96), c2 * bubble * 0.75);
        }
        case 14u: {
            // Rift: a break into somewhere dark, its light split at the edges.
            let shake = (step(0.82, noise_at(vec2<f32>(t * 1.9, 0.17)).r) * 1.5 + 0.9) * (0.7 + 0.9 * act);
            let o = vec2<f32>(shake, shake * 0.4);
            let split = vec3<f32>(tile(8, q + o, 110.0).a, tile(8, q, 110.0).a, tile(8, q - o, 110.0).a);
            let halo = tile_soft(8, q / 110.0, 110.0, 2.6).a;
            let breath = 0.6 + 0.4 * sin(t * 1.3 + noise_at(q / 230.0).r * 10.0);
            let deep = tile(8, q + vec2<f32>(t * 1.2, -t * 0.7), 160.0).rgb * 2.2 + c2 * 0.4;
            return over_light(solid_at(deep, 0.97), (split * mix(vec3<f32>(0.9), c1, 0.35) + c1 * halo * 0.9) * breath * (0.7 + 0.5 * act));
        }
        case 15u: {
            // Ley lines: a surveyor's lines, a pulse going down them, marks where they were taken.
            let m = tile(10, q, 130.0).b;
            let halo = tile_soft(10, q / 130.0, 130.0, 2.4).b;
            let pulse = pow(0.5 + 0.5 * sin(dot(q, vec2<f32>(0.035, 0.022)) - t * (1.4 + 1.6 * act)), 3.0);
            let mark = sheet(q, 16.0, 2, 0.16, floor(t * 0.2), FIRST) * sin(fract(t * 0.2) * 3.14159);
            return over_light(solid_at(c1 * 0.16, 0.85), mix(c1, c2, pulse) * m * (0.45 + 0.75 * pulse) + c1 * (halo * (0.35 + 0.7 * pulse) + mark * 0.4));
        }
        default: {
            return vec4<f32>(0.0);
        }
    }
}

// The place along the element's edge (CSS px, clockwise from its top left), by the nearest side of its box: the
// silhouette's own normal turns with every notch in it. And the depth in from that side.
fn around(q: vec2<f32>) -> vec2<f32> {
    let size = (fx.area.zw - fx.area.xy) / max(fx.theme2.y, 0.25);
    let far = size - q;
    // A round element: the angle about its middle.
    if (abs(size.x - size.y) < 2.0 && field_at(fx.area.xy + vec2<f32>(2.0)).x > 1.0) {
        let to = q - size * 0.5;
        return vec2<f32>(fract(atan2(to.x, -to.y) / 6.2831853 + 1.0) * 3.1415927 * size.x, size.x * 0.5 - length(to));
    }
    let near = min(min(q.x, far.x), min(q.y, far.y));
    if (near == q.y) {
        return vec2<f32>(q.x, near);
    }
    if (near == far.x) {
        return vec2<f32>(size.x + q.y, near);
    }
    if (near == far.y) {
        return vec2<f32>(size.x + size.y + far.x, near);
    }
    return vec2<f32>(2.0 * size.x + size.y + far.y, near);
}

// Motif `id` as a material inlaid in the band, premultiplied; nothing outside the band.
fn inlay(id: u32, p: vec2<f32>, d: f32, n: vec2<f32>, band: f32, t: f32, act: f32, c1: vec4<f32>, c2: vec4<f32>) -> vec4<f32> {
    let px = max(fx.theme2.y, 0.25);
    let b = band / px;
    let e = -d / px;
    if (e <= 0.0 || e >= b) {
        return vec4<f32>(0.0);
    }
    let q = (p - fx.area.xy) / px;
    // The material at its scale; the groove, its depth and its width stay in CSS px.
    let k = max(fx.theme2.w, 0.05);
    var m = material(id, q / k, e, around(q) / k, b, t, act, c1.rgb, c2.rgb);
    m = vec4<f32>(mix(vec3<f32>(luminance(m.rgb)), m.rgb, clamp(fx.theme2.z, 0.0, 1.0)), m.a);
    let inside = smoothstep(LIP - 0.5, LIP + 0.5, e) * (1.0 - smoothstep(b - LIP - 0.5, b - LIP + 0.5, e));
    // The groove's walls: the outer one leans in over the material, the inner one faces back out. Each is dark turned
    // from the light and catches it turned toward it.
    let faces = dot(n, TO_LIGHT);
    let outer = 1.0 - smoothstep(0.0, 2.6, e - LIP);
    let inner = smoothstep(b - LIP - 2.0, b - LIP, e);
    let dark = outer * (0.42 + 0.38 * max(faces, 0.0)) + inner * (0.30 + 0.35 * max(-faces, 0.0));
    let catching = outer * max(-faces, 0.0) * 0.10 + inner * max(faces, 0.0) * 0.16;
    let a = m.a * inside;
    return vec4<f32>(m.rgb * inside * (1.0 - clamp(dark, 0.0, 0.85)) + vec3<f32>(catching) * a, a);
}

// The cracks a blow leaves in the element's surface: the single image about each shockwave's centre, opened by its front
// and fading with it.
fn impact(p: vec2<f32>) -> f32 {
    if (fx.shock.z <= 0.0) {
        return 0.0;
    }
    let span = 150.0 * max(fx.theme2.y, 0.25);
    let hits = array<vec4<f32>, 4>(fx.hit0, fx.hit1, fx.hit2, fx.hit3);
    var sum = 0.0;
    for (var i = 0; i < 4; i = i + 1) {
        let h = hits[i];
        let to = p - h.xy;
        let uv = to / span + vec2<f32>(0.5);
        if (h.z > 0.0 && all(uv > vec2<f32>(0.0)) && all(uv < vec2<f32>(1.0))) {
            let life = clamp(h.z / fx.shock.z, 0.0, 1.0);
            sum = sum + textureSampleLevel(materials, wrap, uv, 11, 1.0).r * smoothstep(0.0, 18.0, h.w - length(to)) * sqrt(life);
        }
    }
    return clamp(sum, 0.0, 1.0);
}

// Light in a liquid bar's fill and the froth at its surface, on straight `rgb`: `b` the place in the bar, `surface` its
// level there.
fn liquid_material(q: vec2<f32>, b: vec2<f32>, surface: f32, rgb: vec3<f32>) -> vec3<f32> {
    let px = max(fx.theme2.y, 0.25);
    let behind = (surface - b.x) * bar_length() / px;
    if (behind < 0.0) {
        return rgb;
    }
    let t = fx.ripple2.z;
    let c = (q - fx.area.xy) / px;
    let net = min(tile(9, c + vec2<f32>(t * 7.0, t * 2.0), 70.0).g, tile(9, c.yx + vec2<f32>(t * 3.0, t * 5.0), 92.0).g);
    var out = rgb * (0.86 + 1.5 * net) + fx.liquid_color.rgb * net * 0.16 * luminance(rgb) * 2.0;
    // Froth while it sloshes, deepest at the surface.
    let churn = clamp(fx.liquid2.z / (1.6 * px), 0.0, 1.0);
    if (churn > 0.0 && behind < 13.0) {
        let foam = tile_soft(10, vec2<f32>(c.y / 46.0 + t * 0.6, 1.0 - behind / 15.0), 46.0, 0.0).a;
        out = mix(out, fx.liquid_color.rgb, foam * churn * 0.7);
    }
    return clamp(out, vec3<f32>(0.0), vec3<f32>(1.0));
}
