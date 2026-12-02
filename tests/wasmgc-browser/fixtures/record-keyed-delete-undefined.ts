// Deleting a record's undefined fields through a key typed as the union of its field names (a UI renderer's style compiler:
// `for (const key of Object.keys(style) as (keyof CompiledStyle)[]) if (style[key] === undefined) delete style[key]`).
// Optional fields drop as `delete r.f` drops them; the required ones are never undefined, so never deleted.
interface CompiledStyle {
  boxSizing: "border-box";
  width?: string;
  height?: string;
  overflow: "visible" | "auto";
  color?: string;
}
function compileStyle(width: number | undefined, color?: string): CompiledStyle {
  const style: CompiledStyle = { boxSizing: "border-box", width: width === undefined ? undefined : `${width}px`, overflow: "auto", color };
  for (const key of Object.keys(style) as (keyof CompiledStyle)[]) if (style[key] === undefined) delete style[key];
  return style;
}
const a = compileStyle(10), b = compileStyle(undefined, "red");
console.log(JSON.stringify(a), JSON.stringify(b), Object.keys(b).join(","), "width" in b, "color" in a);
