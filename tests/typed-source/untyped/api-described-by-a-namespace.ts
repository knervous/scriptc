/// <reference path="./api-helper/api.d.ts" />
// An object the program hands out, described by a `declare namespace` of the project.
class Point {
  readonly x: number;
  constructor(x: number, options?: { scale?: number }) { this.x = x * (options?.scale ?? 1); }
  twice(): number { return this.x * 2; }
  static zero(): Point { return new Point(0); }
}
function api(): typeof demo {
  return { Point, version: 3, make: (x: number) => new Point(x) as unknown as demo.Point } as typeof demo;
}
const held = api(), point = new held.Point(2, { scale: 3 });
const points: demo.Point[] = [point, held.make(5), held.Point.zero()];
console.log(held.version, Object.keys(held).join(), points.map((p) => p.twice()).join(), point instanceof Point, held.Point === (Point as unknown));
