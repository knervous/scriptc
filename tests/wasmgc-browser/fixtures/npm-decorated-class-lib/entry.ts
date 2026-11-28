import { log, metadataChains, Shape, shapeTags, Square, squareTags, stored } from "decoshape";
export function run(): void {
  const s = new Shape();
  console.log(s.name, s.size, s.plain, s.describe("a"), s.area, Shape.make(2), Shape.zero, Shape.count);
  s.width = 50;
  console.log(s.width);
  s.color = "red";
  s.color = "blue";
  console.log(s.color, stored(s, "_color"), s.changes, s.depth);
  s.depth = 9;
  console.log(s.depth);
  const q = new Square();
  console.log(q.side, q.size, q.label, q.corners(2), q.describe("b"), q.area, q instanceof Shape);
  console.log(squareTags());
  console.log(shapeTags(), metadataChains());
  console.log(log.join("\n"));
}
