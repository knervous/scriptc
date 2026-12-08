// `{ ...settings, [key]: value }` in a generic whose key is one of the record's: each literal key the calls pass is written
// to its own field, also where two of the fields have one type.
interface Settings { tint?: [number, number, number]; scale?: number; offset?: number; name?: string }
interface Doc { settings?: Settings }
const doc: Doc = {};
const mutate = (change: (doc: Doc) => void): void => change(doc);
function edit(): void {
  const set = <K extends keyof Settings>(key: K, value: Settings[K]): void =>
    mutate((next) => { next.settings = { ...next.settings, [key]: value }; });
  set("scale", 4);
  set("offset", 5);
  set("tint", [1, 2, 3]);
  set("name", "a");
  set("scale", 6);
}
edit();
console.log(doc.settings?.scale, doc.settings?.offset, doc.settings?.tint?.join(), doc.settings?.name);
function withKey<K extends "scale" | "offset">(settings: Settings, key: K, value: number): Settings {
  return { ...settings, [key]: value };
}
console.log(JSON.stringify([withKey({}, "scale", 1), withKey({}, "offset", 2), withKey({ scale: 8 }, "scale", 3)]));
