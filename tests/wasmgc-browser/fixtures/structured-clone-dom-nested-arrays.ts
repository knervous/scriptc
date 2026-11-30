// @world: dom-only
// structuredClone of nested arrays in a browser project: every level is a fresh array; holes stay holes.
const grid: number[][] = [[1, 2], [3], []];
const g = structuredClone(grid);
g[0]!.push(9); g.push([7]);
console.log(JSON.stringify(grid), JSON.stringify(g), g[0] !== grid[0], g.length, grid.length);
const words: string[][][] = [[["a"], ["b", "c"]], [[]]];
const w = structuredClone(words);
w[0]![1]!.pop();
console.log(JSON.stringify(words), JSON.stringify(w));
