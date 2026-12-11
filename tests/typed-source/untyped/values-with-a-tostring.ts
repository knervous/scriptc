// `{ toString(): string }` says nothing about a value: strings, numbers, instances and lists are all one, each kept as it is.
interface ILabels<T> { getLabel(element: T): { toString(): string | undefined } | { toString(): string | undefined }[] | undefined }
class Uri { readonly path: string; constructor(path: string) { this.path = path; } toString(): string { return "uri:" + this.path; } }
class Plain { readonly n: number; constructor(n: number) { this.n = n; } }
class Names implements ILabels<Uri | Plain | string> { getLabel(element: Uri | Plain | string): { toString(): string } { return element instanceof Uri ? element : typeof element === "string" ? element : element.n; } }
class Lists implements ILabels<Uri> { getLabel(element: Uri) { return [element, "x" + element.path]; } }
class None implements ILabels<Uri> { getLabel(_: Uri): { toString(): string | undefined } | undefined { return undefined; } }
function show<T>(labels: ILabels<T>, element: T): string {
  const label = labels.getLabel(element);
  if (label === undefined) return "none";
  if (Array.isArray(label)) return label.map((l) => l.toString()).join("+");
  return label.toString() + "|" + typeof label;
}
const names: ILabels<Uri | Plain | string> = new Names();
console.log(show(names, new Uri("a")), show(names, new Plain(4)), show(names, "text"), show(new Lists(), new Uri("b")), show(new None(), new Uri("c")));
function text(x: { toString(): string }): string { return x.toString() + `${x}`; }
console.log(text(5), text("s"), text(new Uri("q")), text({ toString: () => "own" }), text([1, 2]), text(true));
export {};
