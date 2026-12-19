// @world: dom-only
// The page's FormData from TypeScript and from untyped JavaScript (a UI library's form action builds one with
// `new FormData(target, submitter)`): the WasmGC build constructs the page's own class. The native lane's list of
// Node globals it has no class for (FormData, Navigator, Performance, WebSocket) does not apply on WasmGC, where
// the page (or the JS host) has them.
import { entriesOf, formDataType, isFormData, makeFormData } from "./page-formdata-helper.js";

const typed = new FormData();
typed.append("who", "ada");
typed.append("n", "2");
console.log("typed", typed.get("who"), typed.get("n"), typed.has("missing"), typed instanceof FormData, typeof FormData);

const untyped = makeFormData(undefined, undefined);
untyped.append("k", "v");
untyped.append("k", "w");
console.log("untyped", entriesOf(untyped), isFormData(untyped), isFormData({}), formDataType());
