// JavaScript constructors returning values typed only at run time (upstream 11c97074e2 corpus
// constructor-returns-instance.js): an instance of the class or another object is what `new` answers, so a strict
// release compiles it (constructions of such a class answer dyn).
import "./upstream-constructor-returns-instance-js-helper.js";
