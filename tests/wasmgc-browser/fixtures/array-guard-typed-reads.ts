// Reads through an `Array.isArray` guard over an already-typed array (a UI renderer's compiled-animation and effect
// validators: `!Array.isArray(animation.frames) || animation.frames.length < 2`, `for (const [index, frame] of
// animation.frames.entries())`, `values[0]?.interaction` after `Array.isArray(values)`), where the guard narrows the
// array to `readonly T[] & any[]` and its reads to `any`. Same output as Node.
interface Frame { offset: number; opacity: number }
interface Animation { id: string; frames: readonly Frame[] }
type Effect = { kind: "ripple"; interaction: "decorative" | "inert"; amplitude: number } | { kind: "fade"; interaction: "decorative" | "inert"; amount: number };
function validate(animation: Animation): string {
  if (!Array.isArray(animation.frames) || animation.frames.length < 2 || animation.frames.length > 32) throw new Error("Invalid frames");
  const offsets: string[] = [];
  for (const [index, frame] of animation.frames.entries()) {
    if (!frame || !Number.isFinite(frame.offset) || index === 0 && frame.offset !== 0) throw new Error("Invalid frame");
    offsets.push(`${index}@${frame.offset}`);
  }
  return `${animation.id}: ${offsets.join(" ")}`;
}
function validateEffects(values: readonly Effect[]): string {
  if (!Array.isArray(values) || values.length < 1 || values.length > 3) throw new Error("Effect chain requires 1..3 operations");
  const interaction = values[0]?.interaction;
  return values.map((value) => (value.interaction === interaction ? value.kind : "mixed")).join(",") + ` (${interaction})`;
}
console.log(validate({ id: "spin", frames: [{ offset: 0, opacity: 1 }, { offset: 0.5, opacity: 0.5 }, { offset: 1, opacity: 0 }] }));
console.log(validateEffects([{ kind: "ripple", interaction: "inert", amplitude: 2 }, { kind: "fade", interaction: "decorative", amount: 1 }]));
try { validate({ id: "short", frames: [{ offset: 0, opacity: 1 }] }); } catch (error) { console.log((error as Error).message); }
