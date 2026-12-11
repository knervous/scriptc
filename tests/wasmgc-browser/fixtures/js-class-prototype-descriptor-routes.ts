// @known-defect(engine): engine dyn cannot list a compiled class's own members from JavaScript (Object.getOwnPropertyDescriptors on a class value throws), and its descriptor of `prototype` is the page function's; seen before this change
// A class's prototype reached through Object.getOwnPropertyDescriptor (static, untyped, a stored reference to it, a
// computed key), Reflect.getOwnPropertyDescriptor, Object.getOwnPropertyDescriptors, Reflect.get and
// Object.getPrototypeOf, then written: each reaches the prototype compiled calls run, with the descriptor a class's
// (frontend/lowering/class-dynamic-dispatch.ts ownDescriptorOf; backend/wasmgc/host.ts withStatics).
import { run } from "./js-class-prototype-descriptor-routes-helper.js";
run((line: string) => console.log(line));
