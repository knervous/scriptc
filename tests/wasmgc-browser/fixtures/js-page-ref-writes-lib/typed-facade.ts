import * as hooks from "pagehooks";
const page: any = hooks;
// The same facade from TypeScript over an `any` page call: the array pattern binds dyn values (native any).
export function typedFacade(log: (line: string) => void): void {
  const [ref] = page.useState(() => ({ value: "typed", facade: { get current() { return ref.value; }, set current(v: string) { ref.value = v; } } }));
  const facade = ref.facade;
  log("typed " + page.attachRef(facade, "typed-node") + " " + facade.current);
}
