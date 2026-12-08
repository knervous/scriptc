// `+=`, `++` and `--` on a variable that may hold null, after a check proved it a number or a string.
let editing: number | null = null;
let selected: number | null = null;
let label: string | null = null;
let mixed: number | string = 1;
const points: { x: number }[] = [{ x: 1 }, { x: 3 }];
const tool = {
  start(index: number): void { editing = 1; selected = index; label = "at"; },
  insert(): void {
    if (editing === null || selected === null || label === null || points.length === 0) return;
    const current = points[selected]!, next = points[(selected + 1) % points.length]!;
    points.splice(selected + 1, 0, { x: (current.x + next.x) / 2 });
    selected += 1;
    label += ` ${selected}`;
  },
  step(): string {
    if (selected === null) return "none";
    selected++;
    const before = selected--;
    return `${before} ${++selected} ${selected}`;
  },
  clear(): void { selected = null; },
};
tool.insert();
console.log(selected, label);
tool.start(0);
tool.insert();
console.log(selected, label, points.map((p) => p.x).join());
console.log(tool.step());
tool.clear();
console.log(tool.step(), selected);
if (typeof mixed === "number") mixed *= 4;
console.log(mixed);
