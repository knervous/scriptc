// @options: {"experimentalJsxLowering": true}
// @native-only: the engine lane refuses a component whose props hold a function crossing into page code (SC1090), with the JSX rewrite too
// JSX lowered (experimentalJsxLowering): the checker reads jsx-page-lowered-lib/view.tsx as tsc does, so a callback
// attribute's parameters take their types from the component's props, and each element becomes a call of its page
// runtime (pagejsx, kept as JavaScript as React is). Attributes, a spread, keys, an entity, a comment child, React's
// whitespace rules, a fragment, an element as an attribute's value, a boolean attribute, and a generic component with its
// type argument inferred and written: same markup as Node.
import { show } from "./jsx-page-lowered-lib/view.tsx";
console.log(show([{ id: 1, label: "one", done: true }, { id: 2, label: "two", done: false }], "Items", { title: "list" }));
console.log(show([], "Empty", {}));
