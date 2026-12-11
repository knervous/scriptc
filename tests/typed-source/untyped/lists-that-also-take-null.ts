// A `T[]` given where a `(T | null)[]` is expected: the writes arrive in the list itself.
export {};
class Data { id: number; constructor(id: number) { this.id = id; } }
interface Entry { name: string; dead?: boolean }
interface Line { fill(needed: boolean[], at: number, result: Array<Data | null>): void }
class One implements Line {
  fill(needed: boolean[], at: number, result: Array<Data | null>): void { result[at] = needed[at] ? new Data(at) : null; }
}
class Lines {
  private readonly lines: Line[] = [new One(), new One(), new One()];
  all(needed: boolean[]): Data[] {
    const result: Data[] = [];
    this.lines.forEach((line, i) => line.fill(needed, i, result));
    return result;
  }
}
function dropMissing<T>(list: Array<T | undefined | null>): void {
  let to = 0;
  for (let i = 0; i < list.length; i++) if (list[i]) list[to++] = list[i];
  list.length = to;
}
class Cache {
  private entries: Entry[] = [{ name: "a" }, { name: "b", dead: true }, { name: "c" }];
  validate(): string {
    const tmp: Array<Entry | null> = this.entries;
    for (let i = 0; i < tmp.length; i++) if (tmp[i]!.dead) tmp[i] = null;
    const kept: Entry[] = [];
    for (const entry of tmp) if (entry !== null) kept.push(entry);
    this.entries = kept;
    return kept.map((entry) => entry.name).join();
  }
}
const all: Array<Data | null> = new Lines().all([true, false, true]);
console.log(all.map((data) => data ? data.id : "none").join(), all.length);
const list: Data[] = [new Data(1), new Data(2)], wide: Array<Data | null | undefined> = list;
wide.push(undefined, new Data(3), null);
console.log(list.length, wide === list, wide[2] === undefined, wide[4] === null);
dropMissing(list);
console.log(list.map((data) => data.id).join(), new Cache().validate());
