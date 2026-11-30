// Sloppy-mode writes to frozen arrays the compiler types (number and string elements, a nested array), next to a
// strict-mode function in the same file: sloppy element and length writes are ignored, strict ones throw, methods
// throw in both, and an unfrozen array still takes every write.
function attempt(label, write) {
  try { write(); console.log(label + ": ok"); } catch (error) { console.log(label + ": " + error.name); }
}
const nums = [1, 2, 3];
const words = ["a", "b"];
const inner = [1];
const grid = [inner, [2]];
Object.freeze(nums);
Object.freeze(words);
Object.freeze(inner);
attempt("num write", () => { nums[1] = 7; });
attempt("num grow", () => { nums[5] = 7; });
attempt("num length", () => { nums.length = 0; });
attempt("word write", () => { words[0] = "z"; });
attempt("nested", () => { grid[0][0] = 9; grid[1][0] = 8; });
attempt("pop", () => { nums.pop(); });
attempt("strict write", function () { "use strict"; nums[0] = 4; });
console.log(JSON.stringify(nums), JSON.stringify(words), JSON.stringify(grid), nums.length);
const open = [1, 2];
open[0] = 5; open.length = 3;
console.log(JSON.stringify(open), open.length);
