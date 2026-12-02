export function run(text) {
  const t = /^(.*)$/.exec(text);
  const nums = t ? t[1].split(",").map(Number) : [0, 0, 1, 1];
  const strs = [1, 2.5, -0].map(String);
  const kept = ["", "a", 0, 1].filter(Boolean);
  return `${nums.join(" ")} | ${strs.join(" ")} | ${kept.join(" ")}`;
}
