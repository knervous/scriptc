// @native-only: page-class bases are a native dyn lowering (the engine model keeps the refusal)
// A JavaScript class over a page constructor whose constructor holds an arrow function that returns early
// (@dnd-kit/dom's ResizeNotifier): its instances are the base's own objects with the class's prototype and fields.
import { run } from "./js-page-class-base-callback-helper.js";
run((line: string) => console.log(line));
