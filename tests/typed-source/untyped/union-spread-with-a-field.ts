// `{ ...union, f1: true }` where the copy is no member of the union it came from, with text intersected with a title.
export {};
interface Title { value: string; original: string }
interface Title2 extends Title { mnemonic?: string }
interface Command { id: string; title: string | Title2; when?: string }
interface Common extends Command { f1?: boolean; menu?: { id: string; when?: string } | { id: string; when?: string }[] }
interface Base extends Common { f1?: false }
interface Palette extends Common { title: string | Title2; category?: string | Title; f1: true }
interface Required { title: Title2; category?: Title }
type Options = Palette | Base;

function patch(options: Options & Required): Options {
  const result = { ...options, f1: true };
  if (result.menu) for (const item of Array.isArray(result.menu) ? result.menu : [result.menu]) item.when = `${options.when} && ${item.when}`;
  return result as typeof options;
}
const show = (options: Options): string =>
  `${options.id} ${options.f1} ${JSON.stringify(options.title)} ${Array.isArray(options.menu) ? options.menu.map((m) => m.when).join("|") : options.menu?.when}`;

const menu = [{ id: "context" }, { id: "bar", when: "b" }];
const given = { id: "go", title: { value: "Go", original: "Go", mnemonic: "&&Go" }, when: "ready", menu };
console.log(show(patch(given)), menu[1].when);
console.log(show(patch({ id: "one", title: { value: "One", original: "One" }, f1: true, menu: { id: "m", when: "x" } })));
