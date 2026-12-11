// @native-only: page-class bases are a native dyn lowering (the engine model keeps the refusal)
// Classes over Map and Set (@radix-ui/react-collection's OrderedDict, with a private field): instances are real
// collections that take the class's prototype, so the constructor's adder calls the overridden `set` or `add`,
// `super.keys()` reads the collection's own keys, Map's own methods called on an instance are Map's, and a private
// field read or written on any other object is JavaScript's brand-check TypeError.
import { run } from "./js-page-class-base-map-helper.js";
run((line: string) => console.log(line));
