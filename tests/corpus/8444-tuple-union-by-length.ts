// A union of number tuples narrowed by its length: the value is stored as a number array.
type V3 = readonly [number, number, number];
type V4 = readonly [number, number, number, number];
function last(v: V3 | V4): number { return v.length === 4 ? v[3] : v[2]; }
function alpha(v: V3 | V4): number {
  if (v.length === 3) return 1;
  const [r, g, b, a] = v;
  return a + (r + g + b) * 0;
}
const four = (v: V4): number => v[0] + v[3];
function pass(v: V3 | V4): number { return v.length === 4 ? four(v) : -1; }
function scaled(v: V3 | V4, by: number): V3 | V4 {
  const out = [v[0] * by, v[1] * by, v[2] * by] as const;
  return v.length === 3 ? out : [...out, v[3]];
}
for (const v of [[1, 2, 3], [1, 2, 3, 4]] as (V3 | V4)[]) console.log(last(v), alpha(v), pass(v), scaled(v, 2).join(" "));
function burst(tint: V3 | undefined): void {
  function tinted(rgb: V4): V4;
  function tinted(rgb: V3 | V4): V3 | V4;
  function tinted(rgb: V3 | V4): V3 | V4 {
    if (!tint) return rgb;
    const out: [number, number, number] = [rgb[0] * tint[0], rgb[1] * tint[1], rgb[2] * tint[2]];
    return rgb.length === 4 ? [...out, rgb[3]] : out;
  }
  const a: V4 = tinted([1, 2, 3, 4]);
  console.log(a.length, a[3], tinted([1, 2, 3] as V3 | V4).length);
}
burst(undefined);
burst([2, 2, 2]);
