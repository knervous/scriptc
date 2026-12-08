// `{ ...fallback, ...JSON.parse(text) }` typed as the fallback: stored keys win, the rest keep the fallback's values.
interface Brush { mode: "raise" | "lower"; radius: number; level: number | null; tags: string[]; note?: string }
function stored<T>(text: string | null, fallback: T): T {
  try { return text ? { ...fallback, ...JSON.parse(text) } : fallback; } catch { return fallback; }
}
const fallback: Brush = { mode: "raise", radius: 24, level: null, tags: ["a"] };
const show = (b: Brush): void => { console.log(b.mode, b.radius, b.level, b.tags.join(), b.note ?? "no note"); };
show(stored('{"radius":8,"level":2,"note":"kept"}', fallback));
show(stored('{"mode":"lower","tags":["b","c"]}', fallback));
show(stored("{}", fallback));
show(stored(null, fallback));
show(stored("not json", fallback));
const copy = stored("{}", fallback);
copy.radius = 1;
console.log(fallback.radius, copy === fallback, copy.tags === fallback.tags, stored(null, fallback) === fallback);
interface Panel { open: boolean; width: number }
const panel: Panel = { ...{ open: true, width: 3 }, ...JSON.parse('{"width":5}') };
console.log(panel.open, panel.width, stored('{"open":false}', panel).open);
