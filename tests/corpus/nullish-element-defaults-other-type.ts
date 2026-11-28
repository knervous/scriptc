// `arr[i] ?? fallback` where the fallback has another primitive type than
// the elements: the checker types the read as present, but a missing
// element (past the end, a hole, a non-index key) takes the fallback, so
// the expression holds either type. The fallback evaluates only when used.

const nums = [10, 20, 30];
const words = ["a", "b"];
const flags = [true];
const keys = [0, 2, 3, -1, 1.5];
for (const i of keys) {
  console.log(`${nums[i] ?? "none"}|${words[i] ?? 0}|${flags[i] ?? "no"}`, String(nums[i] ?? "missing"), typeof (nums[i] ?? "s"));
}
let evaluations = 0;
const fallback = (): string => {
  evaluations++;
  return "d";
};
console.log(nums[1] ?? fallback(), nums[7] ?? fallback(), evaluations);
const sparse: number[] = [1];
sparse[2] = 3;
console.log(String(sparse[1] ?? "hole"), String(sparse[2] ?? "hole"));
const labels = keys.map((i) => `${words[i] ?? -1}`);
console.log(labels.join(","));
