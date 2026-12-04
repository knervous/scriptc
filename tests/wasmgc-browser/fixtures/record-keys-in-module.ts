// Object.keys and for-in over records the program builds (interface-typed literals with optional fields, a nested
// record, a record spread) answer from the module: the declared fields that hold a value, in declaration order, with
// no trip through the record's page form (a UI renderer validates every motion descriptor this way, many times per
// frame). The literals are written in declaration order: a literal in another order is the record model's own
// key-order question, apart from this one. A record that stands for a page value (JSON.parse checked into a record
// type) keeps answering through its page object, undeclared keys included.
// @hits: ^_25obj\.keys\.
interface Transform { x?: number; y?: number; rotation?: number; scaleX?: number; opacity?: number }
interface Keyframe extends Transform { offset: number; easing?: string }
interface Timing { duration: number; delay?: number; direction?: "normal" | "alternate"; easing?: string }
interface Descriptor { keyframes: readonly Keyframe[]; timing: Timing }

const allowed = ["offset", "easing", "x", "y", "rotation", "scaleX", "opacity"];
function validate(descriptor: Descriptor): string {
  const top = Object.keys(descriptor).join(",");
  const timing = Object.keys(descriptor.timing).join(",");
  const frames = descriptor.keyframes.map((frame) => {
    const keys = Object.keys(frame);
    return `${keys.join("+")}${keys.some((key) => !allowed.includes(key)) ? "!" : ""}`;
  }).join(" ");
  return `${top} | ${timing} | ${frames}`;
}

let checksum = 0;
for (let i = 0; i < 3; i++) {
  const keyframes: Keyframe[] = [{ offset: 0, x: i }, { offset: 0.5, easing: "ease-in", rotation: 45, scaleX: 0.8 }, { offset: 1, y: 6, opacity: 0.5 }];
  const timing: Timing = i === 1 ? { duration: 300, delay: 20 } : { duration: 850, direction: "alternate" };
  const line = validate({ keyframes, timing });
  checksum += line.length;
  console.log(line);
}

// for-in visits the same keys.
const t: Transform = { x: 1, y: 2 };
const seen: string[] = [];
for (const key in t) seen.push(key);
console.log(`for-in ${seen.join(",")}`);

// A spread copy and a record whose optional field is set later.
const copy: Timing = { ...{ duration: 5, easing: "linear" } };
const later: Transform = {};
later.opacity = 0.25;
console.log(`spread ${Object.keys(copy).join(",")} later ${Object.keys(later).join(",")}`);

// A record standing for a page value: the parsed object's own keys, the undeclared one too. Its own interface: Timing
// above is a union of record arms, and the engine lane's checked cast into a union copies the fields (no page object).
interface Settings { duration: number; easing?: string }
const parsed = JSON.parse('{"duration":1,"easing":"step","extra":true}') as Settings;
console.log(`parsed ${Object.keys(parsed).join(",")} ${parsed.duration}`);
console.log(`checksum ${checksum}`);
