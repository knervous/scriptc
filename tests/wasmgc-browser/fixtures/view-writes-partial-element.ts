// @known-defect(native-any): a value seen as another type is copied, so a write to an element of T[] seen as Partial<T>[] is lost
// @known-defect-expect: stdout: 1 1
// @native-any-only: the production recipe's lane
interface Point { x: number; y: number }
const rows: Point[] = [{ x: 1, y: 1 }];
const partial: Partial<Point>[] = rows;
partial[0]!.x = 6;
console.log(rows[0]!.x, rows[0]!.y);
export {};
