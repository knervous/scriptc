/// <reference path="./assets.d.ts" />
// Reaches a bundler raw-text import, which resolves to no program file.
import text from "./shade.wgsl?raw";
import { tint } from "./tint.js";
export function shaded(): string { return tint(text); }
