// @world: dom-only
// @known-defect(native,native-any): a transfer list naming a value that is not transferable: the native lanes throw a TypeError checking the clone back
// @known-defect-expect(native,native-any): run: exit:1 TypeError: expected object
// structuredClone with a transfer list naming a value that is not transferable, in a browser project: a DataCloneError.
interface Item { id: number; tags: string[] }
const item: Item = { id: 1, tags: ["a"] };
const nameOf = (e: unknown): string => (e as { name?: string }).name ?? "?";
try { structuredClone(item, { transfer: [item as unknown as Transferable] }); console.log("cloned"); } catch (e) { console.log(nameOf(e)); }
