// `item.rules! & Rule.Keep` where rules is missing, `JSON.stringify(memory)` whose toJSON answers undefined, and an API's records.
export {};
interface Item { rules?: number; weight?: number }
function keeps(item: Item): string { return `${!(item.rules! & 1)} ${item.rules! | 4} ${item.weight! > 2} ${item.weight! * 2}`; }
console.log(keeps({}), keeps({ rules: 1, weight: 3 }));

abstract class Memory { readonly name: string; constructor(name: string) { this.name = name; } abstract toJSON(): object | undefined }
class None extends Memory { toJSON(): undefined { return undefined; } }
class Recent extends Memory { private readonly words: string[] = ["a"]; toJSON(): object { return this.words; } }
const stored = new Map<string, string | undefined>();
function store(key: string, value: string | undefined): void { stored.set(key, value); }
function save(memory: Memory): void { const raw = JSON.stringify(memory); store(memory.name, raw); }
for (const memory of [new None("none"), new Recent("recent")]) save(memory);
console.log(stored.get("none") === undefined, stored.size, stored.get("recent"));

interface MarkerData { message: string; line: number; tags?: number[] }
interface Marker extends MarkerData { owner: string }
class Markers {
  private readonly all: Marker[] = [];
  change(owner: string, markers: MarkerData[]): void { for (const marker of markers) this.all.push({ ...marker, owner }); }
  copy(): void { const data: MarkerData[] = this.all; this.change("copy", data.slice()); data[0]!.line = 9; }
  read(): string { return this.all.map((marker) => `${marker.owner} ${marker.message} ${marker.line} ${marker.tags?.length}`).join(", "); }
}
const service = new Markers();
function setMarkers(owner: string, markers: MarkerData[]): void { service.change(owner, markers); }
interface ApiMarker { message: string; line: number; tags?: number[]; code?: string }
interface Api { setMarkers(owner: string, markers: ApiMarker[]): void }
const api: Api = { setMarkers: setMarkers as any };
api.setMarkers("own", [{ message: "bad", line: 2 }, { message: "worse", line: 3, tags: [1], code: "c" }]);
service.copy();
console.log(service.read());
