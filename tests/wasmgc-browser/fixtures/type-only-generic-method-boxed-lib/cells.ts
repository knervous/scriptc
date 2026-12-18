// Reached only through grid.ts: never runs.
console.log("cells ran");
export function mirrorCells(from: number[], to: number[]): boolean {
  for (let i = 0; i < from.length; i++) to[i] = from[from.length - 1 - i]!;
  return from.length > 0;
}
