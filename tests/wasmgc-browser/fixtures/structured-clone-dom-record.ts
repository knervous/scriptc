// @world: dom-only
// structuredClone of a typed record in a browser project (DOM library only, no Node types): a deep copy built from the
// type, independent of the original, with an absent optional field still absent.
interface Pad { mode: "auto" | "kbm"; enabled: boolean; deadzone: number; glyph?: string; tags: string[] }
const pad: Pad = { mode: "auto", enabled: true, deadzone: 0.2, tags: ["a"] };
const copy = structuredClone(pad);
copy.mode = "kbm"; copy.tags.push("b");
console.log(pad.mode, pad.tags.join(), pad.glyph, copy === pad, copy.tags === pad.tags);
console.log(copy.mode, copy.tags.join(), copy.glyph, "glyph" in copy, copy.enabled, copy.deadzone, JSON.stringify(copy));
