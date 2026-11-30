// A module namespace held by untyped code whose module exports a class: the class read, constructed and compared
// through it.
// @known-defect(engine): engine dyn has no dyn.classIs, which a class held as an untyped value needs once untyped code reads a member (dyn-class-value-engine)
// @known-defect-expect: compile: library function dyn.classIs
// @ts-ignore: an untyped helper
import { probe } from "./dyn-namespace-class-helper.js";
probe().then((lines: string[]) => { for (const l of lines) console.log(l); });
