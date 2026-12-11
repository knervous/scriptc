// A function value whose type keeps its type parameters: as a result, as a class's type argument, and written for such a type.
type TagFn<M extends Record<string, any>> = <T extends keyof M>(tag: T, attrs: { x: number }, children?: string[]) => string;
function nodeNs<M extends Record<string, any>>(ns: string | undefined = undefined): TagFn<M> {
  return (tag, attrs, children) => `${ns}:${String(tag)}:${attrs.x}:${children?.join("+")}`;
}
const elem = nodeNs<{ span: number; div: string }>(undefined), svg = nodeNs<{ svg: number; path: string }>("svg");
console.log(elem("span", { x: 3 }, ["c", "d"]), svg("path", { x: 4 }));

class Link<E> { readonly element: E; next: Link<E> | undefined; constructor(element: E) { this.element = element; } }
class List<E> {
  private first: Link<E> | undefined; size = 0;
  unshift(element: E): () => void { const link = new Link(element); link.next = this.first; this.first = link; this.size++; return () => { this.size--; }; }
  *[Symbol.iterator](): Iterator<E> { for (let at = this.first; at; at = at.next) yield at.element; }
}
interface Doc { id: string }
interface Selector { <T extends Doc>(list: T[], kind: number): Promise<T | undefined> }
abstract class Conflicts {
  private static readonly selectors = new List<Selector>();
  static set(selector: Selector): () => void { return this.selectors.unshift(selector); }
  static async select<T extends Doc>(list: T[], kind: number): Promise<T | undefined> {
    for (const selector of this.selectors) return await selector(list, kind);
    return undefined;
  }
}
const docs = [{ id: "a", x: 1 }, { id: "b", x: 2 }];
console.log(await Conflicts.select(docs, 0));
Conflicts.set(async (list, kind) => list[kind]);
const got = await Conflicts.select(docs, 1);
console.log(got === docs[1], got!.x);
Conflicts.set((list, kind) => Promise.resolve(list[kind - 1]));
console.log((await Conflicts.select(docs, 1))!.id);
export {};
