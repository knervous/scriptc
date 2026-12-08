// A union without a tag whose members both flow into its smaller one: a literal is built as the member that has its fields.
type Box = { w: number } | { w: number; h: number } | { w: number; h: number; d: number };
let total = 0;
function wide(box: { w: number }): { w: number } { total += box.w; return box; }
function size(box: Box): string {
  if ("d" in box) return `${box.w}x${box.h}x${box.d}`;
  return "h" in box ? `${box.w}x${box.h}` : `${box.w}`;
}
function each(take: (box: Box) => void, h: number): void {
  take({ w: 1 });
  take({ w: 2, h });
  take({ w: 3, h, d: 5 });
}
each((box) => console.log(size(box), wide(box) === box, JSON.stringify(box)), 4);
const boxes: Box[] = [{ w: 6, h: 7 }, { w: 8 }];
console.log(boxes.map(size).join(" "), total);
