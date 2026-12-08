// Numbers around the ends of the shared integer boxes (-128, 0, 255, 65,535), where a fraction or -0 must keep its own.
const values = [-129, -128, -0, 0, 0.5, 254, 255, 255.5, 256, 257, 65534, 65535, 65535.5, 65536, 65537, 2 ** 31, NaN];
const held = values.map((value) => ({ value, next: value + 1, half: value / 2 }));
console.log(JSON.stringify(held));
console.log(values.map((value) => Object.is(value, -0)).join(" "), 1 / held[2].value, 1 / held[3].value);
const maybe = (i) => (i < values.length ? values[i] : undefined);
let sum = 0;
for (let i = 0; i < 20; i++) { const value = maybe(i); if (value !== undefined && value === value) sum += value; }
console.log(sum, maybe(99));
const counts = new Map();
for (let i = 250; i < 70_000; i += 131) counts.set(i, (counts.get(i) ?? 0) + i);
let total = 0, same = true;
for (const [key, count] of counts) { total += count; same = same && key === count; }
console.log(counts.size, total, same);
const list = [];
for (let i = 65_530; i < 65_542; i++) list.push(i);
list[0]++;
list[5] += 1;
console.log(list.join(" "), list.indexOf(65_535), list.includes(65_541));
