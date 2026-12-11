// @native-only: page-class bases are a native dyn lowering (the engine model keeps the refusal)
// A class over a page constructor with methods of its own, one overriding the base's and calling it through `super`
// (@dnd-kit/abstract's ActivationController over AbortController): instances are the page's own controllers, so the
// signal is a real one whose listeners hear the abort the override passes on.
import { run } from "./js-page-class-base-methods-helper.js";
run((line: string) => console.log(line));
