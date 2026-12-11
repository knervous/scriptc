// `glyphs.concat(list)` where the list's elements fit but are of another type, typed or untyped.
export {};
interface Deco { range: { a: number }; options: { glyph?: { position: number; persist?: boolean } } }
interface Model { all(): Deco[]; }
class M implements Model { all(): Deco[] { return [{ range: { a: 1 }, options: { glyph: { position: 2, persist: true } } }, { range: { a: 2 }, options: {} }]; } }
type Glyph = { range: { a: number }; lane: number; persist?: boolean };
function lanes(model: any, typed: Model): string {
  let glyphs: Glyph[] = [];
  let max = 0;
  glyphs = glyphs.concat((model as Model).all().map((d) => {
    const lane = d.options.glyph?.position ?? 1;
    max = Math.max(max, d.range.a);
    return { range: d.range, lane, persist: d.options.glyph?.persist };
  }));
  const list: any = typed.all();
  glyphs = glyphs.concat(list.map((d: Deco) => ({ range: d.range, lane: 7 })));
  glyphs = glyphs.concat(typed.all().map((d) => ({ range: d.range, lane: 8 })), { range: { a: 9 }, lane: 9 });
  glyphs.sort((a, b) => b.range.a - a.range.a);
  return max + JSON.stringify(glyphs);
}
console.log(lanes(new M(), new M()));
