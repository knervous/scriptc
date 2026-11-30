// A dynamic import's module namespace held in an untyped local (`const m = await import(...)`, then `m.twice(x)`), as
// the material builders in Babylon Lite do.
// @ts-ignore: an untyped helper
import { twiceLater } from "./dyn-namespace-local-helper.js";
twiceLater(21).then((v: number) => console.log("twice", v));
