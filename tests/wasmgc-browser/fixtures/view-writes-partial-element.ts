// @native-any-only: the production recipe's lane
interface Point { x: number; y: number }
const rows: Point[] = [{ x: 1, y: 1 }];
const partial: Partial<Point>[] = rows;
partial[0]!.x = 6;
console.log(rows[0]!.x, rows[0]!.y);
export {};
